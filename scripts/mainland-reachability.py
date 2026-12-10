#!/usr/bin/env python3
"""内地可达性月测。

每月跑一次。检查 3 个页面 URL，并向 form.tianding.asia 提交 1 次。
输出每次耗时，以及成功率。

本脚本使用运行它的那台机器的出口。只有出口在内地时，结果才是内地节点记录。
在其他地区跑出来的结果不要写成内地节点提交。

默认的表单正文填了蜜罐栏。已部署的 Worker 必须拒绝它，不得写表、不得发信。
这样月测不会变成一笔真实询盘。真实三语询盘仍要等天鼎试算表和已批准的 form 子域。
"""

from __future__ import annotations

import json
import socket
import time
import urllib.error
import urllib.request
from datetime import datetime, timezone

PAGE_URLS = [
    "https://tianding.asia/",
    "https://tianding.asia/zh-hans/",
    "https://tianding.asia/en/",
]
FORM_URL = "https://form.tianding.asia/"
TIMEOUT = 20


def probe_page(url: str) -> dict:
    started = time.perf_counter()
    status = None
    error = ""
    try:
        req = urllib.request.Request(url, method="GET", headers={"User-Agent": "tianding-reachability/1"})
        with urllib.request.urlopen(req, timeout=TIMEOUT) as res:
            status = res.status
            res.read(64)
    except urllib.error.HTTPError as exc:
        status = exc.code
        error = "http"
    except Exception as exc:
        error = type(exc).__name__ + ": " + str(exc)
    elapsed_ms = round((time.perf_counter() - started) * 1000, 1)
    return {
        "kind": "page",
        "url": url,
        "ok": status == 200,
        "status": status,
        "error": error,
        "elapsed_ms": elapsed_ms,
    }


def probe_form() -> dict:
    body = json.dumps({
        "lang": "zh-Hant",
        "company": "REACHABILITY-PROBE",
        "contact": "probe",
        "country": "probe",
        "email": "probe@example.com",
        "category": "技術諮詢服務",
        "quantity": "probe",
        "market": "probe",
        "extra_field": "honeypot-reachability-probe",
        "loadedAt": int(time.time() * 1000) - 10000,
    }).encode("utf-8")
    started = time.perf_counter()
    status = None
    error = ""
    text = ""
    try:
        req = urllib.request.Request(
            FORM_URL,
            data=body,
            method="POST",
            headers={
                "Content-Type": "application/json",
                "Origin": "https://tianding.asia",
                "User-Agent": "tianding-reachability/1",
            },
        )
        with urllib.request.urlopen(req, timeout=TIMEOUT) as res:
            status = res.status
            text = res.read(400).decode("utf-8", "replace")
    except urllib.error.HTTPError as exc:
        status = exc.code
        error = "http"
        try:
            text = exc.read(400).decode("utf-8", "replace")
        except Exception:
            text = ""
    except Exception as exc:
        error = type(exc).__name__ + ": " + str(exc)
    elapsed_ms = round((time.perf_counter() - started) * 1000, 1)
    accepted = False
    try:
        accepted = json.loads(text).get("ok") is True
    except Exception:
        accepted = False
    return {
        "kind": "form",
        "url": FORM_URL,
        "ok": status is not None,
        "http_response": status is not None,
        "status": status,
        "accepted": accepted,
        "error": error,
        "elapsed_ms": elapsed_ms,
        "body_prefix": text[:180],
    }


def main() -> None:
    checks = [probe_page(url) for url in PAGE_URLS]
    form = probe_form()
    checks.append(form)
    ok = sum(1 for item in checks if item["ok"])
    report = {
        "ran_at": datetime.now(timezone.utc).strftime("%Y-%m-%dT%H:%M:%SZ"),
        "host": socket.gethostname(),
        "egress_mainland_verified": False,
        "note": "成功率按本机出口计算。egress_mainland_verified 为 false 时，不得把这次结果当作内地节点记录。表单默认带蜜罐，成功到达也不应写入试算表。",
        "success_count": ok,
        "check_count": len(checks),
        "success_rate": f"{ok}/{len(checks)}",
        "checks": checks,
    }
    print(json.dumps(report, ensure_ascii=False, indent=2))


if __name__ == "__main__":
    main()
