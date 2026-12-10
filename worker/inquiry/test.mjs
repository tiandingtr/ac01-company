import { handle, SECRET_HEADER } from "./src/index.js";

const SECRET = "test-secret-not-a-real-credential";
const UPSTREAM = "https://script.google.com/macros/s/TEST_NOT_DEPLOYED/exec";
const now = 1_700_000_000_000;

function memoryKv() {
  const store = new Map();
  return {
    async get(key) { return store.has(key) ? store.get(key) : null; },
    async put(key, value) { store.set(key, String(value)); }
  };
}

function payload(over) {
  return Object.assign({
    lang: "zh-Hant",
    company: "示例公司",
    contact: "陳大文",
    country: "香港",
    email: "buyer@example.com",
    category: "技術諮詢服務",
    quantity: "由詢盤人自填",
    market: "由詢盤人自填",
    extra_field: "",
    loadedAt: now - 5000
  }, over || {});
}

function request(body, ip) {
  return new Request("https://form.tianding.asia/", {
    method: "POST",
    headers: {
      "Content-Type": "application/json",
      Origin: "https://tianding.asia",
      "CF-Connecting-IP": ip || "203.0.113.10"
    },
    body: JSON.stringify(body)
  });
}

const logs = [];
const forwarded = [];
const kv = memoryKv();
const env = {
  INQUIRY_RATE: kv,
  APPS_SCRIPT_URL: UPSTREAM,
  INQUIRY_SHARED_SECRET: SECRET
};

async function run(name, req, envOverride) {
  const res = await handle(req, envOverride || env, {
    now: now,
    log: function (entry) { logs.push(Object.assign({ name: name }, entry)); },
    fetch: async function (url, init) {
      forwarded.push({ url: url, headers: init.headers, body: init.body });
      return new Response(JSON.stringify({ ok: true }), { status: 200 });
    }
  });
  const text = await res.text();
  return { name: name, status: res.status, body: text };
}

const results = [];
results.push(await run("ok-1", request(payload(), "203.0.113.10")));
results.push(await run("honeypot", request(payload({ extra_field: "bot" }), "203.0.113.10")));
results.push(await run("fast", request(payload({ loadedAt: now - 1000 }), "203.0.113.11")));
results.push(await run("bad-category", request(payload({ category: "未申报业务" }), "203.0.113.12")));
for (let i = 1; i <= 6; i++) {
  results.push(await run("rate-" + i, request(payload(), "203.0.113.20")));
}
results.push(await run("no-config", request(payload(), "203.0.113.30"), { INQUIRY_RATE: kv }));
results.push(await run("bad-origin", new Request("https://form.tianding.asia/", {
  method: "POST",
  headers: { Origin: "https://evil.example", "Content-Type": "application/json", "CF-Connecting-IP": "203.0.113.40" },
  body: JSON.stringify(payload())
})));

const headerOk = forwarded.length > 0
  && forwarded[0].headers[SECRET_HEADER] === SECRET
  && JSON.parse(forwarded[0].body).sharedSecret === SECRET
  && forwarded[0].url === UPSTREAM;
const logLeak = JSON.stringify(logs).indexOf(SECRET) !== -1;
const rate6 = results.find((item) => item.name === "rate-6");

console.log("LOCAL_WORKER_TEST not production, not a mainland node, not a Sheet write");
console.log(JSON.stringify({
  results: results,
  forwarded_count: forwarded.length,
  secret_header_and_body: headerOk,
  log_contains_secret: logLeak,
  sixth_status: rate6 && rate6.status,
  sixth_body: rate6 && rate6.body
}, null, 2));
console.log("LOG_LINES");
for (const line of logs) console.log(JSON.stringify(line));

if (!headerOk || logLeak || !rate6 || rate6.status !== 429) {
  process.exitCode = 1;
}
const ok1 = results.find((item) => item.name === "ok-1");
if (!ok1 || ok1.status !== 200 || ok1.body !== '{"ok":true}') process.exitCode = 1;
