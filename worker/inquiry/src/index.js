/**
 * 询盘代理。浏览器只连 form.tianding.asia。
 * 本文件随仓库提交，不部署。DNS 见 docs/form-tianding-asia-pending.md，状态为待批。
 * 计数与蜜罐在这里。Apps Script 不按 IP 计数。
 */

export const RATE_LIMIT = 5;
export const RATE_WINDOW_MS = 60 * 60 * 1000;
export const SECRET_HEADER = "X-Tianding-Shared-Secret";
export const ALLOWED_ORIGIN = "https://tianding.asia";

export const LANGS = { "zh-Hant": true, "zh-Hans": true, en: true };

export const CATEGORIES = {
  "技術諮詢服務": true,
  "營銷策劃": true,
  "大健康產品海外市場運營及諮詢": true,
  "花青素系列產品研發與海外銷售": true,
  "電子商務運營": true,
  "技术咨询服务": true,
  "营销策划": true,
  "大健康产品海外市场运营及咨询": true,
  "花青素系列产品研发与海外销售": true,
  "电子商务运营": true,
  "Technical consulting": true,
  "Marketing planning": true,
  "Health-product overseas market operations and consulting": true,
  "Anthocyanin series development and overseas sales": true,
  "E-commerce operations": true
};

export function clientIp(request) {
  var cf = request.headers.get("CF-Connecting-IP");
  if (cf && cf.trim()) return cf.trim();
  var xff = request.headers.get("X-Forwarded-For");
  if (xff && xff.split(",")[0].trim()) return xff.split(",")[0].trim();
  return "";
}

export function validate(data, now) {
  if (!data || typeof data !== "object") return "body";
  if (String(data.extra_field || "").trim()) return "extra";
  var loaded = Number(data.loadedAt);
  if (!isFinite(loaded) || now - loaded < 3000) return "fast";
  if (!LANGS[String(data.lang || "")]) return "lang";
  if (!required(data.company, 200)) return "company";
  if (!required(data.contact, 100)) return "contact";
  if (!required(data.country, 100)) return "country";
  if (!emailOk(required(data.email, 200))) return "email";
  if (!CATEGORIES[required(data.category, 160)]) return "category";
  if (!required(data.quantity, 120)) return "quantity";
  if (!required(data.market, 200)) return "market";
  return "";
}

function required(value, maxLen) {
  var s = String(value || "").replace(/\s+/g, " ").trim();
  if (!s || s.length > maxLen) return "";
  return s;
}

function emailOk(s) {
  if (!s) return "";
  var at = s.indexOf("@");
  if (at < 1) return "";
  var dot = s.indexOf(".", at + 2);
  if (dot < 0 || dot >= s.length - 1) return "";
  if (s.indexOf(" ") >= 0) return "";
  return s;
}

export async function enforceRate(kv, ip, now) {
  if (!kv || typeof kv.get !== "function") return { ok: false, error: "no_kv" };
  var key = "rl:" + ip;
  var raw = await kv.get(key);
  var stamps = [];
  if (raw) {
    try { stamps = JSON.parse(raw); } catch (err) { stamps = []; }
  }
  var kept = [];
  for (var i = 0; i < stamps.length; i++) {
    var t = Number(stamps[i]);
    if (now - t < RATE_WINDOW_MS) kept.push(t);
  }
  if (kept.length >= RATE_LIMIT) {
    await kv.put(key, JSON.stringify(kept), { expirationTtl: 3600 });
    return { ok: false, error: "rate" };
  }
  kept.push(now);
  await kv.put(key, JSON.stringify(kept), { expirationTtl: 3600 });
  return { ok: true };
}

function allowOrigin(request) {
  var origin = request.headers.get("Origin");
  if (!origin) return "";
  if (origin === ALLOWED_ORIGIN) return origin;
  return null;
}

function respond(body, status, origin) {
  var headers = {
    "content-type": "application/json; charset=utf-8",
    "cache-control": "no-store"
  };
  if (origin) {
    headers["access-control-allow-origin"] = origin;
    headers.vary = "Origin";
  }
  return new Response(JSON.stringify(body), { status: status, headers: headers });
}

export async function handle(request, env, deps) {
  var now = deps && deps.now ? deps.now : Date.now();
  var fetchImpl = deps && deps.fetch ? deps.fetch : fetch;
  var log = deps && deps.log ? deps.log : function (entry) { console.log(JSON.stringify(entry)); };
  var origin = allowOrigin(request);
  if (origin === null) {
    log({ result: "origin" });
    return respond({ ok: false, error: "origin" }, 403, "");
  }
  if (request.method === "OPTIONS") {
    var headers = {
      "access-control-allow-methods": "POST, OPTIONS",
      "access-control-allow-headers": "Content-Type",
      "access-control-max-age": "86400"
    };
    if (origin) {
      headers["access-control-allow-origin"] = origin;
      headers.vary = "Origin";
    }
    return new Response(null, { status: 204, headers: headers });
  }
  if (request.method !== "POST") {
    return respond({ ok: false, error: "method" }, 405, origin);
  }
  var data = null;
  try { data = await request.json(); } catch (err) { data = null; }
  var problem = validate(data, now);
  if (problem) {
    log({ result: problem });
    return respond({ ok: false, error: problem }, 400, origin);
  }
  var ip = clientIp(request);
  if (!ip) {
    log({ result: "no_ip" });
    return respond({ ok: false, error: "no_ip" }, 503, origin);
  }
  var limited = await enforceRate(env && env.INQUIRY_RATE, ip, now);
  if (!limited.ok) {
    log({ result: limited.error });
    var status = limited.error === "rate" ? 429 : 503;
    return respond({ ok: false, error: limited.error }, status, origin);
  }
  var upstream = env && String(env.APPS_SCRIPT_URL || "").trim();
  var secret = env && String(env.INQUIRY_SHARED_SECRET || "").trim();
  if (!upstream || !secret || upstream.indexOf("script.google.com") < 0) {
    log({ result: "not_configured" });
    return respond({ ok: false, error: "not_configured" }, 503, origin);
  }
  var forwarded = Object.assign({}, data, { sharedSecret: secret });
  var upstreamRes;
  try {
    upstreamRes = await fetchImpl(upstream, {
      method: "POST",
      headers: {
        "Content-Type": "text/plain;charset=UTF-8",
        "X-Tianding-Shared-Secret": secret
      },
      body: JSON.stringify(forwarded)
    });
  } catch (err) {
    log({ result: "upstream_network" });
    return respond({ ok: false, error: "upstream" }, 502, origin);
  }
  var text = "";
  try { text = await upstreamRes.text(); } catch (err) { text = ""; }
  var parsed = null;
  try { parsed = JSON.parse(text); } catch (err) { parsed = null; }
  if (!upstreamRes.ok || !parsed || parsed.ok !== true) {
    log({ result: "upstream", status: upstreamRes.status });
    return respond({ ok: false, error: "upstream" }, 502, origin);
  }
  log({ result: "ok", status: upstreamRes.status });
  return respond({ ok: true }, 200, origin);
}

export default {
  fetch: function (request, env) {
    return handle(request, env);
  }
};
