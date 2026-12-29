# ClipHarbor

> 你的私人停靠收纳处 —— 跨设备自用的文本剪藏与快速复制工具。

ClipHarbor 是一个密码保护的个人文本收纳网站。你可以在机器 A 上记录命令、配置、笔记或任意文本片段，随后在机器 B 打开同一个网址搜索并一键复制。数据集中保存在服务器本地的 SQLite 数据库中，不依赖第三方云存储。

- 前后端全栈 **TypeScript**，单一 Node 进程同时提供 API 与前端静态资源
- 苹果风圆角毛玻璃界面，桌面双栏、移动端单栏自适应
- 零外部数据库依赖：SQLite 开箱即用，首次启动自动建表

## 界面预览

| 登录页 | 主工作区 |
| :---: | :---: |
| ![ClipHarbor 登录页](docs/screenshots/login.jpg) | ![ClipHarbor 主工作区](docs/screenshots/home.jpg) |

> 截图使用独立的临时演示数据库生成，内容为虚构示例，不包含任何真实用户数据。

## 功能特性

### 登录与会话安全
- 单一访问密码登录，密码只从服务器本地 `.env` 读取，不入库、不进 Git。
- 会话令牌为 `crypto.randomBytes` 生成的随机值，数据库仅保存其 **HMAC-SHA256 哈希**，泄露数据库也无法直接冒充会话。
- Cookie 设置 `HttpOnly`、`SameSite=Lax`、`Path=/`，有效期 30 天；退出登录立即销毁服务端会话。
- 登录接口按 IP 限流（每分钟最多 10 次尝试），密码比较使用定长哈希后的 `timingSafeEqual`。
- Helmet 安全响应头与 CSP（关闭 `upgrade-insecure-requests`，兼容纯 HTTP 访问）、`X-Robots-Tag`/页面 `noindex` 防搜索引擎收录。

### 文本剪藏体验
- **增删改查**：新建、编辑、保存、删除，小标题最长 120 字，单篇正文最多 200,000 字符。
- **自动命名**：小标题留空时，保存自动提取正文首个非空行前 32 个字符作为标题。
- **全文搜索**：同时匹配标题和正文，支持中文子串搜索，转义 `%`、`_`、`\` 通配符，前端 260ms 防抖。
- **分页与排序**：默认每页 **10 篇**（接口支持 `1–50` 条），提供“上一页 / 下一页”文字按钮、页码跳转，以及“当前页 / 总页数 · 总篇数 · 每页条数”信息；支持最近更新、最近创建、小标题排序。
- **一键复制**：列表卡片可快速复制整篇内容，编辑器可一键复制当前草稿。内置非 HTTPS（`http://IP:端口`）环境下的 `execCommand` 降级复制方案。
- **删除可撤销**：删除后 7 秒内点击提示条的“撤销”即可恢复标题与正文内容。
- **编辑体验**：等宽/正文双字体切换并记忆偏好、`Tab` 插入 2 空格缩进、实时字数与行数统计、未保存更改拦截提示、离开页面前浏览器保护。
- **跨设备同步**：保存即写入服务器 SQLite；页面重新切回前台时自动刷新列表，也可手动点击刷新按钮。

## 技术栈

| 层级 | 技术选型 | 说明 |
| --- | --- | --- |
| 语言与运行时 | TypeScript 5.7、Node.js（建议 20+/22+） | 开启 `strict` 严格类型检查，前后端共享 `src/shared/types.ts` 类型 |
| 前端框架 | React 19、Vite 6 | 组件化单页应用，Vite 构建静态产物到 `dist/public` |
| UI 与样式 | 原生 CSS（CSS Variables + Media Queries）、Lucide React | 自研设计令牌、圆角毛玻璃卡片、过渡动画、无障碍焦点环与 `prefers-reduced-motion` 支持，无重型 UI 框架 |
| 后端框架 | Fastify 5 | 轻量高性能 HTTP 服务，`@fastify/static` 托管前端构建产物与 SPA 路由回退 |
| 数据库 | SQLite（`better-sqlite3` 11） | 同步预编译语句、WAL 模式、`busy_timeout`、启动自动初始化表结构 |
| 参数校验 | Zod 4 | 请求体与查询参数统一校验，限制标题、正文、搜索词与分页参数边界 |
| 安全与中间件 | `@fastify/cookie`、`@fastify/helmet`、`@fastify/rate-limit` | Cookie 会话、安全响应头、登录限流 |
| 测试与工具链 | Vitest 5、`tsx`、TypeScript Compiler | 接口集成测试使用 Fastify `inject()`，无需占用真实端口 |

## 项目结构

```text
ClipHarbor/
├── docs/screenshots/            # README 预览图
├── migrations/
│   └── 001_init.sql             # 独立建表与索引 SQL 脚本（启动时自动执行）
├── public/
│   └── favicon.svg              # 站点图标
├── src/
│   ├── client/                  # React 前端
│   │   ├── components/          # 登录页、分页、确认弹窗、品牌图标等组件
│   │   ├── api.ts               # 前端请求封装与 401 会话失效广播
│   │   ├── App.tsx              # 工作区主逻辑（状态、快捷键、CRUD、撤销）
│   │   ├── styles.css           # 设计令牌、布局、响应式与动画样式
│   │   ├── utils.ts             # 剪贴板降级复制、标题生成与日期格式化
│   │   └── main.tsx             # 前端入口
│   ├── server/                  # Fastify 后端
│   │   ├── app.ts               # 应用构建、安全插件与全部 API 路由
│   │   ├── auth.ts              # 密码定长比较、会话签发/校验/注销
│   │   ├── config.ts            # dotenv 环境配置加载
│   │   ├── db.ts                # SQLite 初始化、迁移与预编译数据访问
│   │   ├── index.ts             # 服务启动与优雅停机（SIGINT/SIGTERM）
│   │   └── app.test.ts          # 认证、CRUD、搜索、分页、限流测试
│   └── shared/types.ts          # 前后端共享接口类型
├── index.html                   # Vite HTML 入口
├── .env.example                 # 环境变量模板（不含真实密码）
├── package.json
├── tsconfig.json                # 前端 TypeScript 配置
├── tsconfig.server.json         # 后端 TypeScript 构建配置（输出到 dist/）
├── vite.config.ts               # 前端构建与开发代理配置
└── vitest.config.ts
```

## 数据库与表结构

- 建表脚本文件：[migrations/001_init.sql](migrations/001_init.sql)。
- 服务启动时会读取该文件并执行，所有语句均为 `CREATE TABLE/INDEX IF NOT EXISTS`，因此：
  - **新机器部署**：克隆完整仓库后直接启动，即可自动创建空数据库、表和索引，无需手动导库。
  - **已有数据重启**：不会清空或覆盖现有数据。
  - **手动初始化**（可选）：

    ```bash
    mkdir -p data
    sqlite3 data/clipharbor.db < migrations/001_init.sql
    ```

### 表说明

| 表名 | 字段 | 用途 |
| --- | --- | --- |
| `snippets` | `id` (UUID 主键)、`title`、`content`、`created_at`、`updated_at`（毫秒时间戳） | 保存文本标题、正文和时间信息 |
| `sessions` | `token_hash` (HMAC 哈希主键)、`created_at`、`expires_at` | 保存登录会话摘要与过期时间，签发新会话时会顺带清理过期会话 |

索引：`idx_snippets_updated_at`、`idx_snippets_created_at`、`idx_sessions_expires_at`。

> 数据库文件（`/data/`、`*.db`、`*.db-wal`、`*.db-shm`、`*.sqlite*`）和 `.env` 均已在 `.gitignore` 中忽略，不会被提交或推送。多机部署各自生成空库；如需迁移你的数据，请在原机器单独备份 `data/clipharbor.db` 后拷贝到新机器。

### 数据备份

在 WAL 模式下推荐使用 SQLite 在线备份命令，避免直接复制正在写入的文件导致不一致：

```bash
sqlite3 data/clipharbor.db ".backup '/path/to/clipharbor-backup.db'"
```

## 环境变量配置

复制模板：

```bash
cp .env.example .env
```

| 变量 | 必填 | 默认值 | 说明 |
| --- | :---: | --- | --- |
| `ACCESS_PASSWORD` | 是 | 无 | 网站登录密码，只保存在本地 `.env` |
| `SESSION_SECRET` | 建议填写 | 由密码派生 | 会话令牌哈希密钥，建议用 `openssl rand -hex 32` 生成 64 位随机十六进制串 |
| `PORT` | 否 | `2333` | HTTP 监听端口 |
| `HOST` | 否 | `0.0.0.0` | 监听地址；`0.0.0.0` 允许局域网/公网访问，`127.0.0.1` 仅本机或反向代理访问 |
| `DB_PATH` | 否 | `./data/clipharbor.db` | SQLite 数据库文件路径（相对路径基于进程工作目录） |
| `COOKIE_SECURE` | 否 | `false` | 使用 HTTPS 访问时设为 `true`（Cookie 加 `Secure`）；纯 HTTP 访问必须保持 `false` |

`.env` 权限建议设为仅所有者可读写：

```bash
chmod 600 .env
```

## 快速开始

### 环境准备
- Node.js 20 或更高版本（推荐 Node.js 22 LTS）
- npm 10+

### 本地开发（前后端热更新）
```bash
npm ci

# 终端 1：启动后端 API（监听 .env 中的 PORT，默认 2333，tsx watch 自动重启）
npm run dev

# 终端 2：启动 Vite 前端开发服务器（访问 http://localhost:5173，/api 自动代理到 2333）
npm run dev:web
```

### 生产构建与启动
```bash
npm ci
npm run build     # Vite 构建前端到 dist/public，tsc 编译后端到 dist/server
npm start         # 启动单个 Node 进程，同时提供 API 和前端页面
```

浏览器访问 `http://服务器IP:2333`（或你配置的域名/端口）。

## 部署方式

### 方式一：直接运行 / PM2
```bash
npm ci
npm run build
npm start

# 或使用 PM2（需自行安装 pm2）
pm2 start npm --name clipharbor -- start
```

### 方式二：systemd（Linux 服务器推荐）
项目当前服务器使用 `clipharbor.service` 托管，具备开机自启、崩溃自动拉起能力。其他机器可参考下面的模板：

```ini
[Unit]
Description=ClipHarbor personal clipboard service
After=network.target

[Service]
Type=simple
User=root
WorkingDirectory=/opt/ClipHarbor
Environment=NODE_ENV=production
EnvironmentFile=/opt/ClipHarbor/.env
ExecStart=/usr/bin/node /opt/ClipHarbor/dist/server/index.js
Restart=on-failure
RestartSec=3
NoNewPrivileges=true
PrivateTmp=true
LimitNOFILE=65536

[Install]
WantedBy=multi-user.target
```

使用前注意：
1. 将 `WorkingDirectory` 和 `ExecStart` 路径改为实际部署路径；用 `command -v node` 确认 Node 可执行文件路径（例如 `/usr/local/bin/node`）。
2. 确保完整的 `migrations/` 目录随源码一起存在（不要只拷贝 `dist/`），否则自动建表找不到 SQL 文件。
3. 代码更新后重新发布：

   ```bash
   git pull
   npm ci
   npm run build
   sudo systemctl restart clipharbor
   ```

常用运维命令：

```bash
sudo systemctl status clipharbor
sudo journalctl -u clipharbor -f
```

### 云服务器公网访问检查清单
1. 服务监听 `HOST=0.0.0.0` 与正确端口。
2. 云平台安全组入方向放行对应 `TCP` 端口（例如 `2333`）。
3. 服务器本机防火墙（如 `ufw` / `firewalld`）放行对应端口。

### 可选：HTTPS 反向代理
直接用 `http://公网IP:端口` 时密码在网络上是明文传输的。长期公网使用建议绑定域名并配置 HTTPS（如 Caddy）：

```caddyfile
notes.example.com {
    reverse_proxy 127.0.0.1:2333
}
```

启用 HTTPS 后，将 `.env` 中的 `COOKIE_SECURE=true` 并重启服务。

## 快捷键与交互技巧

| 快捷键 / 操作 | 作用 |
| --- | --- |
| `Ctrl / Cmd + S` | 保存当前编辑的文本 |
| `Ctrl / Cmd + K` | 聚焦搜索框并选中已有关键词 |
| `/` | 不在输入框时聚焦搜索框 |
| `Esc`（搜索框内） | 清空搜索并取消焦点 |
| `Tab`（正文编辑框内） | 插入 2 个空格缩进 |

## API 概览

除标注“公开”外，其余接口均需携带登录后下发的会话 Cookie。所有请求与响应均为 JSON。

| 方法 | 路径 | 权限 | 说明 |
| --- | --- | :---: | --- |
| `GET` | `/api/health` | 公开 | 健康检查，返回 `{"status":"ok"}` |
| `POST` | `/api/auth/login` | 公开（限流 10 次/分钟） | 请求体 `{"password":"..."}`，成功设置会话 Cookie |
| `GET` | `/api/auth/me` | Cookie | 校验当前会话是否有效 |
| `POST` | `/api/auth/logout` | Cookie | 注销并清除会话 Cookie |
| `GET` | `/api/snippets` | Cookie | 列表查询：`q`、`page`（默认 1）、`pageSize`（默认 10，最大 50）、`sort` |
| `GET` | `/api/snippets/:id` | Cookie | 获取单篇完整正文 |
| `POST` | `/api/snippets` | Cookie | 新建文本：`{"title":"...","content":"..."}` |
| `PUT` | `/api/snippets/:id` | Cookie | 更新文本标题与正文 |
| `DELETE` | `/api/snippets/:id` | Cookie | 删除指定文本 |

`sort` 可选值：`updatedAt_desc`（默认）、`createdAt_desc`、`title_asc`。

## 测试与质量检查

```bash
npm run typecheck      # 前后端 TypeScript 严格类型检查
npm test               # Vitest 接口集成测试（认证、CRUD、分页、搜索转义、限流）
npm audit --omit=dev   # 生产依赖安全审计
```

## 设计取舍与限制
- 面向**单人自用**，因此采用单密码而不是多用户体系；密码无法找回但可直接改 `.env` 后重启服务。
- 搜索基于 SQLite `LIKE` 子串匹配并转义通配符，对中文友好、无需额外分词器，在个人剪藏规模下响应为毫秒级。
- 列表接口只读取每篇前 12,000 字符用于生成摘要，点击条目时再按需获取完整正文，减少列表页传输量。
- 搜索和分页在服务端执行 SQL，配合 `LIMIT/OFFSET` 与索引保证数据量增大时的效率。

## License

[MIT](LICENSE)
