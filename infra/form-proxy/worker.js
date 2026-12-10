/**
 * form.tianding.asia 表单代理
 * 浏览器 → 本 Worker → Google Apps Script（写天鼎名下 Sheet + 发通知）
 * 目的：内地访客不直连 script.google.com。
 *
 * 环境变量（wrangler secret / vars）：
 *   APPS_SCRIPT_URL   Apps Script Web App 的 /exec 地址
 *   SHARED_SECRET     与 Apps Script 校验一致的共享密钥
 *   ALLOWED_ORIGINS   逗号分隔，如 https://tianding.asia,https://www.tianding.asia
 * 可选绑定：
 *   RATE (KV)         有则按 IP 5 次/小时限流；无则跳过
 */

const MAX_BODY = 8 * 1024;
const FIELDS = ["company", "contact", "country", "email", "category", "quantity", "market"];

function cors(origin, allowed) {
  const ok = allowed.includes(origin);
  return {
    "Access-Control-Allow-Origin": ok ? origin : allowed[0] || "",
    "Access-Control-Allow-Methods": "POST, OPTIONS",
    "Access-Control-Allow-Headers": "Content-Type",
    "Access-Control-Max-Age": "86400",
  };
}

async function limited(env, ip) {
  if (!env.RATE || !ip) return false;
  const key = `rl:${ip}`;
  const now = Date.now();
  const raw = await env.RATE.get(key);
  const list = raw ? JSON.parse(raw) : [];
  const kept = list.filter((t) => now - t < 3600_000);
  if (kept.length >= 5) { await env.RATE.put(key, JSON.stringify(kept), { expirationTtl: 3600 }); return true; }
  kept.push(now);
  await env.RATE.put(key, JSON.stringify(kept), { expirationTtl: 3600 });
  return false;
}

export default {
  async fetch(request, env) {
    const allowed = (env.ALLOWED_ORIGINS || "https://tianding.asia").split(",").map((s) => s.trim());
    const origin = request.headers.get("Origin") || "";
    const H = cors(origin, allowed);

    if (request.method === "OPTIONS") return new Response(null, { status: 204, headers: H });
    if (request.method !== "POST") return new Response("POST only", { status: 405, headers: H });
    if (Number(request.headers.get("content-length") || 0) > MAX_BODY) {
      return Response.json({ ok: false, error: "too_large" }, { status: 413, headers: H });
    }

    let data;
    try { data = await request.json(); } catch { return Response.json({ ok: false, error: "bad_json" }, { status: 400, headers: H }); }

    // 蜜罐 + 时间戳（与前端一致）
    if (String(data.extra_field || "").trim()) return Response.json({ ok: true }, { headers: H });
    const loadedAt = Number(data.loadedAt || 0);
    if (!loadedAt || Date.now() - loadedAt < 3000) {
      return Response.json({ ok: false, error: "too_fast" }, { status: 429, headers: H });
    }

    for (const f of FIELDS) {
      if (!String(data[f] || "").trim()) return Response.json({ ok: false, error: `missing_${f}` }, { status: 400, headers: H });
    }
    if (!/^[^\s@]+@[^\s@]+\.[^\s@]{2,}$/.test(String(data.email))) {
      return Response.json({ ok: false, error: "bad_email" }, { status: 400, headers: H });
    }

    const ip = request.headers.get("CF-Connecting-IP") || "";
    if (await limited(env, ip)) return Response.json({ ok: false, error: "rate" }, { status: 429, headers: H });

    const payload = {
      lang: data.lang || "zh-Hant",
      company: data.company, contact: data.contact, country: data.country,
      email: data.email, category: data.category, quantity: data.quantity,
      market: data.market,
      whatsapp: data.whatsapp || "", wechat: data.wechat || "",
      certification: data.certification || "", leadTime: data.leadTime || "",
      notes: data.notes || "", extra_field: "", loadedAt: loadedAt,
    };

    const upstream = await fetch(env.APPS_SCRIPT_URL, {
      method: "POST",
      headers: { "Content-Type": "application/json", "X-Shared-Secret": env.SHARED_SECRET || "" },
      body: JSON.stringify(payload),
    }).catch(() => null);

    if (!upstream || !upstream.ok) {
      return Response.json({ ok: false, error: "upstream" }, { status: 502, headers: H });
    }
    let j = null;
    try { j = await upstream.json(); } catch { /* Apps Script 有时返回文本 */ }
    if (j && j.ok !== true) return Response.json({ ok: false, error: "rejected" }, { status: 502, headers: H });
    return Response.json({ ok: true }, { headers: H });
  },
};
