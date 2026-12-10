# form.tianding.asia 待批方案

状态：待 Kevin 书面批准。本文件不是批准记录。仓库内没有改 DNS、没有改 CNAME、没有部署 Worker、没有部署 Apps Script、没有新建试算表。

## 为什么要这个子域

浏览器不直连 `script.google.com`。内地访问该主机名不可达。询盘固定为：

浏览器 → `https://form.tianding.asia/`（Cloudflare Worker）→ Apps Script → 天鼎名下的 Google 试算表。

Worker 做字段校验、蜜罐、三秒内拒收，以及按来源 IP 的计数。Apps Script 只核对接头用的共享密、写表、发信。Apps Script 的 `doPost` 读不到自定义 HTTP 头，所以 Worker 同时送出标头 `X-Tianding-Shared-Secret`，并在 JSON 里放同值的 `sharedSecret`。该栏不写入试算表，也不出现在邮件正文。

计数只在 Worker。Apps Script 内没有按 IP 的计数。

## 请求 Kevin 批准的 DNS

批准前不要添加。建议记录（批准后由持有 Cloudflare 区域的人添加，本仓库不代做）：

| 类型 | 名称 | 目标 | 代理 |
| --- | --- | --- | --- |
| 由 Cloudflare 自定义域绑定 Worker，而不是另写一条指向 Google 的记录 | `form` | Worker `tianding-inquiry` | 橙色云（必须，否则拿不到来源 IP） |

现有 `tianding.asia` 的 CNAME 与 GitHub Pages 设置不动。

## 批准之后的部署顺序

1. 天鼎自建试算表，并把编辑权共享给将要部署 Apps Script 的 Google 账号。
2. 在 Apps Script 脚本属性写入 `INQUIRY_SPREADSHEET_ID` 与 `INQUIRY_SHARED_SECRET`。两个值都不进仓库。
3. 部署 Apps Script 网页应用（执行身份为部署者，访问为任何人）。把网页应用网址只放进 Worker 的 secret `APPS_SCRIPT_URL`。
4. 创建 KV，绑定名 `INQUIRY_RATE`。部署 Worker 到已批准的 `form.tianding.asia`。Worker secret：`APPS_SCRIPT_URL`、`INQUIRY_SHARED_SECRET`（与脚本属性相同）。
5. 前端已只连 `https://form.tianding.asia/`。子域未生效时，表单会停在原页并显示失败，不会显示已收到。
6. 真机三语各提交 1 次。验收：试算表新增 3 行、14 列齐全；`tiandingtr@gmail.com` 收到 3 封；三语分别进入 `/thanks/?status=sent`、`/zh-hans/thanks/?status=sent`、`/en/thanks/?status=sent`。同一 IP 在 60 分钟内第 6 次被 Worker 拒绝。

## 现在做不到、也不能用替代品充数的部分

- 没有天鼎的试算表链接，不能写 `INQUIRY_SPREADSHEET_ID`，不能造表。
- 没有书面批准，不能加 `form` 记录，不能部署 Worker。
- 因此没有 Worker 生产日志，没有内地节点提交记录，没有试算表新行，没有询盘邮件。
