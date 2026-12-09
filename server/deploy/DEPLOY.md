# 部署清单（仅清单，未执行）

1. 放置代码：`app/server/`（index.mjs、prompt.md、nodes.json、safety-words.json）→ `/opt/lms/server/`
2. 环境文件：`/etc/lms/lms-api.env`（见 lms-api.env.example，chmod 600）
3. systemd：复制 `lms-api.service` → `/etc/systemd/system/`，然后
   `systemctl daemon-reload && systemctl enable --now lms-api`
   手动启动等价：`cd /opt/lms/server && node --env-file=/etc/lms/lms-api.env index.mjs`
4. Caddy：在该域名站点块中、静态 `/lms/` 之前加入 Caddyfile.snippet 的 `handle /lms/api/*`
5. 健康检查：`curl -s http://127.0.0.1:8787/lms/api/health`（本机）/ `curl -s https://<域名>/lms/api/health`，期望 `ai:true`
6. 前端：release-h5 默认请求 `/lms/api/chat`（站点根路径），与 `/lms/` 同域，无需改前端配置。
