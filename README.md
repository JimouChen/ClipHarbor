# ClipHarbor

私人跨设备文本剪藏服务：密码登录、标题与正文管理、全文搜索、分页、一键复制。后端使用 Fastify + SQLite（WAL），前端使用 React + TypeScript。

## 配置

复制 `.env.example` 为 `.env` 并填写（`.env` 已被 Git 忽略）：

- `ACCESS_PASSWORD`：登录密码
- `SESSION_SECRET`：会话哈希密钥（随机 64 位十六进制字符串）
- `PORT` / `HOST`：监听端口与地址，默认 `2333` / `0.0.0.0`
- `DB_PATH`：SQLite 数据库路径，默认 `./data/clipharbor.db`

## 本地开发与生产运行

```bash
npm install
npm run dev        # 后端开发模式（tsx watch）
npm run dev:web    # 另开终端运行前端 Vite 热更新（端口 5173）

npm run typecheck
npm test
npm run build
npm start
```

## 本服务器部署

当前通过 `systemd` 服务 `clipharbor.service` 运行，开机自启并监听 `0.0.0.0:2333`：

```bash
sudo systemctl status clipharbor
sudo systemctl restart clipharbor   # 代码更新并 npm run build 后重启
sudo journalctl -u clipharbor -f    # 查看日志
```

数据文件保存在 `data/clipharbor.db`，重启服务不会丢失。建表脚本位于 `migrations/001_init.sql`（包含表和索引定义），服务每次启动会自动执行 `IF NOT EXISTS` 初始化，因此在新机器克隆代码后无需手动导库即可直接启动空库；如需手动初始化也可运行 `sqlite3 data/clipharbor.db < migrations/001_init.sql`。数据库文件和 `.env` 均已被 Git 忽略，不会上传数据或密码。

删除操作会在 7 秒内提供“撤销”入口。快捷键：`Ctrl/Cmd + S` 保存，`Ctrl/Cmd + K` 或 `/` 聚焦搜索。
