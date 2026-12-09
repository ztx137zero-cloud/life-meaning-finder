# 人生意义寻找器 · AI 代理服务（app/server）

零依赖 Node 18+（内置 `http` + `fetch`）。H5 前端把「某个对话节点的回应文本」交给它生成；阶段 / 门控 / 邀请卡 / 微动作 / 知识气泡 / 危机检测仍全部由前端本地规则决定。

## 路由
| 方法 | 路径 | 说明 |
|---|---|---|
| GET | `/lms/api/health` | `{"ok":true,"ai":是否可用,"mock":..,"model":..,"promptLoaded":..}` |
| POST | `/lms/api/chat` | 生成回应文本（≤80 字，含标点，不计空白） |

`POST /lms/api/chat` 请求体（只接受这些字段，不含任何身份信息）：
```json
{ "node": "affirm", "stage": 2, "phase": "notice_affirm",
  "intent": "脚本原句（意图参考 + 兜底）",
  "history": [{ "role": "assistant", "text": "..." }, { "role": "user", "text": "..." }],
  "observed": ["用户说过的小事"],
  "knowledgeEnabled": true, "fatigue": false, "firstSession": true, "inviteAllowed": false, "crisisDay": false }
```
响应：成功 `{"ok":true,"text":"...","source":"ai"|"mock"}`；需要回落 `{"ok":false,"fallback":true,"reason":"no_key|crisis|unsafe|timeout|upstream_xxx|empty|too_long|rate_limited|..."}`（HTTP 多为 200，前端只看 `ok`）。

## 启动
```bash
cd app/server
HOST=127.0.0.1 PORT=8787 node index.mjs
# 联调 mock（不调上游、无需 key）：
LMS_MOCK=1 HOST=127.0.0.1 PORT=8787 node index.mjs
```
key 读取顺序：`DEEPSEEK_API_KEY` 环境变量 → `DEEPSEEK_API_KEY_FILE` 指定的文件。也可把 `DEEPSEEK_API_KEY` 放进 `server/.env`（已被 .gitignore 忽略）。

## 环境变量
见 `.env.example`：`DEEPSEEK_API_KEY`、`DEEPSEEK_API_KEY_FILE`、`LMS_MODEL`(deepseek-chat)、`LMS_BASE_URL`(https://api.deepseek.com)、`PORT`(8787)、`HOST`、`LMS_ALLOW_ORIGIN`、`LMS_RATE_PER_MIN`(30)、`LMS_TRUST_PROXY`、`LMS_UPSTREAM_TIMEOUT_MS`(7000)、`LMS_MAX_BODY`(16KB)、`LMS_MOCK`、`LMS_MOCK_DELAY_MS`、`LMS_MOCK_TEXT`。

## 文件
- `prompt.md` 系统提示词（22 §1.1 定稿；按文件修改时间自动重读，无需重启）。花括号变量由服务端填入。
- `nodes.json` 各节点一句话任务提示。
- `safety-words.json` 危机词 / 禁词 / 否定用法白名单（服务端与前端 H5 共用；改后需重启服务端并重新 build:h5）。

## 安全与隐私
- 不落盘对话；日志只记 时间 / 方法 / 路径 / 状态码 / 耗时 / 原因码，不记 IP、请求体、回复内容。
- 请求体里若出现危机词（intent / history / observed）或 `crisisDay=true` → 不调上游，返回 `reason:"crisis"`。
- AI 输出再过危机词 + 禁词；命中 → `reason:"unsafe"`。超 80 字按 22 §3.5 在句末标点截断。
- 请求体大小限制、按 IP 轻量限流、可选 CORS 白名单。

## 前端联调
Vite dev 已配 proxy：`/lms/api` → `http://localhost:8787`。`npm run dev:h5` 后浏览器里 H5 直接用相对路径 `/lms/api/chat`。
