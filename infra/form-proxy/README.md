# form.tianding.asia 表单代理

用途：浏览器只连本 Worker，由它转发到 Apps Script，避免内地访客直连 `script.google.com`。

## 为何需要把 tianding.asia 放到 Cloudflare

Workers 的自定义域只能绑定在 Cloudflare 托管的 zone 上。当前 `tianding.asia` 的 NS 在 GoDaddy（ns59/ns60.domaincontrol.com），**且没有 MX / TXT 记录**，只有 4 条 A 与 1 条 www CNAME，迁 NS 风险低。

## 部署顺序

1. Cloudflare → Add site → `tianding.asia`（Free 计划）
2. 自动扫描后核对记录：4 条 A（185.199.108–111.153）、`www` CNAME（tiandingtr.github.io），其余为空
3. GoDaddy 把 NS 改成 Cloudflare 给的两条
4. 等生效（dig NS tianding.asia 能看到 Cloudflare）
5. `wrangler secret put APPS_SCRIPT_URL`、`wrangler secret put SHARED_SECRET`
6. `wrangler deploy`，再在 CF 控制台为该 Worker 添加自定义域 `form.tianding.asia`
7. 真机提交一次，确认 Sheet 新增一行、收到邮件

## 回滚

删除 Worker 的自定义域即可；DNS 侧把 A/CNAME 改回 GitHub Pages 不变（迁 NS 不影响 A 记录内容）。
