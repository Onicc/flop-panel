# FLOP 矿机监控台

**简体中文** | [English](README.en.md)

[![CI](https://github.com/Onicc/flop-panel/actions/workflows/ci.yml/badge.svg?branch=main)](https://github.com/Onicc/flop-panel/actions/workflows/ci.yml)
[![Release](https://github.com/Onicc/flop-panel/actions/workflows/release.yml/badge.svg)](https://github.com/Onicc/flop-panel/actions/workflows/release.yml)
[![Docker Image](https://img.shields.io/docker/v/onicc/flop-panel?sort=semver)](https://hub.docker.com/r/onicc/flop-panel)

多台 FLOP Testnet 矿机的自助监控面板：状态、校准算力、H100e、质押、余额、GPU、版本、校准租约，以及本地累积的汇总历史图表。单密码保护，前后端打包成一个 Docker 镜像，只暴露一个端口。

> 这是一个个人运维看板，不是 FLOP 官方产品。数据来自公开的 `testnet.flopscan.io` JSON API，低频、只读、缓存优先。

## 功能

- 总览：在线/离线/未知、总校准算力、H100e、总质押、总余额、GPU 数、24h 在线率、网络占比。
- 汇总图表：总算力（汇总 / 按矿机堆叠切换）、在线矿机数、总质押、总余额、网络占比、校准容量回溯。
- 单矿机详情：算力历史、在线区间、余额/质押、校准与租约、GPU 清单、Work sessions、Sponsor positions、原始 JSON。
- 矿机管理：面板内添加/停用/移除，备注名编辑；移除只停用，历史保留。
- 采集器状态：最近成功、熔断状态、请求频率、最近上游请求、数据库大小。
- 安全：scrypt/明文密码、签名 HttpOnly Cookie、CSRF、登录限流、CSP、可选 HTTPS Cookie。
- 交付：单容器、单端口、Docker Hub 镜像、GitHub Actions CI/CD。

## 架构

```
公开 JSON API
   │ 低频、限速、退避、校验
   ▼
采集器（Node.js 后台任务）
   │ 只写“最后好值” + 时序快照
   ▼
SQLite（WAL）
   │
   ▼
Fastify API + React 静态页面（同一端口）
   │ 密码会话
   ▼
浏览器
```

浏览器永远不直接请求上游；上游失败时继续展示最后好值，并标注数据年龄和错误。

## 技术栈

- 前端：React 19、TypeScript、Vite、Tailwind CSS 4、TanStack Query、ECharts。
- 后端：Node.js 24、Fastify 5、TypeScript、内置 `node:sqlite`（WAL）。
- 部署：多阶段 Docker，单容器、单端口；Caddy/Nginx 反代示例。
- CI/CD：GitHub Actions → Docker Hub。

## 快速开始（本地开发）

要求 Node.js 24+。

```bash
git clone git@github.com:Onicc/flop-panel.git
cd flop-panel
npm ci
cp .env.example .env
```

编辑 `.env`：至少设置 `PANEL_PASSWORD`（或 `PANEL_PASSWORD_HASH`）和 `SESSION_SECRET`，并把 `NODE_ENV` 改成 `development`、`DATA_DIR` 改成 `./data`（不要用 `/data`）。然后：

```bash
npm run dev
```

- 前端：http://127.0.0.1:5173
- API：http://127.0.0.1:8080
- 开发模式下 Vite 把 `/api` 代理到 8080。

首次启动后进入「矿机管理」添加 SS58 地址，或在 `.env` 中用 `SEED_MINERS` 预置。

## Docker Compose 部署

仓库提供两种 Compose 方式：

- `deploy/compose.yml`：极简单文件 + `.env`，适合生产服务器直接拉取镜像。
- 根目录 `compose.yml`：支持本地构建和 Docker Hub 镜像，适合开发/测试。

### 极简单文件（`deploy/compose.yml`，推荐生产）

`deploy/compose.yml` 与常见的 “固定镜像 + `.env` 插值 + `environment`” 部署方式一致：

```bash
cd deploy
cp .env.example .env
# 编辑 .env：
#   PANEL_IMAGE=onicc/flop-panel:1.0.0
#   PANEL_BIND=127.0.0.1
#   PANEL_PASSWORD_HASH=... 或 PANEL_PASSWORD=...
#   SESSION_SECRET=...
#   COOKIE_SECURE=true
#   TRUST_PROXY=true
docker compose pull
docker compose up -d
docker compose ps
```

关键片段：

```yaml
name: flop-panel
services:
  flop-panel:
    image: ${PANEL_IMAGE:-onicc/flop-panel:1.0.0}
    restart: unless-stopped
    ports:
      - "${PANEL_BIND:-127.0.0.1}:${PANEL_PORT:-18099}:8080"
    environment:
      SESSION_SECRET: ${SESSION_SECRET:?SESSION_SECRET is required}
      PANEL_PASSWORD_HASH: ${PANEL_PASSWORD_HASH:-}
      # ...
    volumes:
      - flop-panel-data:/data
volumes:
  flop-panel-data:
```

> 在 `deploy/` 目录下执行 `docker compose` 会自动读取 `deploy/.env`。如果从仓库根目录执行，请显式传入：
> `docker compose --env-file deploy/.env -f deploy/compose.yml up -d`。

### 方式 A：使用 Docker Hub 镜像（根 compose.yml）

```bash
git clone git@github.com:Onicc/flop-panel.git
cd flop-panel
cp .env.example .env
```

编辑 `.env`：

```dotenv
PANEL_IMAGE=onicc/flop-panel:latest
PANEL_BIND=127.0.0.1
PANEL_PORT=18099
PANEL_PASSWORD_HASH=...          # 或 PANEL_PASSWORD
SESSION_SECRET=...               # openssl rand -hex 32
COOKIE_SECURE=true
TRUST_PROXY=true
```

然后：

```bash
docker compose pull
docker compose up -d --no-build
docker compose ps
```

应用只监听 `127.0.0.1:18099`，由 Caddy/Nginx 终止 TLS 并反代。更新镜像：

```bash
docker compose pull
docker compose up -d --no-build
```

### 方式 B：本机构建（开发/测试）

```bash
cp .env.example .env
# PANEL_IMAGE=flop-panel:local（默认）
# PANEL_BIND=0.0.0.0（局域网测试时）
docker compose up -d --build
```

测试完清理：

```bash
docker compose -p flop-panel-test down -v --rmi local
```

> `down -v` 会删除测试数据卷；生产环境不要随手加 `-v`。

### 生成密码 hash

```bash
# 本机源码目录
npm run hash-password -- '你的强密码'

# 或构建后使用镜像内 CLI
docker compose run --rm --no-deps panel node dist/server/cli/hash-password.js '你的强密码'
```

### 反向代理与 TLS

Caddy：

```caddyfile
panel.example.com {
    encode zstd gzip
    reverse_proxy 127.0.0.1:18099
}
```

Nginx 示例见 `deploy/nginx.conf.example`。在反代后设置 `TRUST_PROXY=true`、`COOKIE_SECURE=true`。

## CI/CD（GitHub Actions）

仓库包含两个 workflow：

| Workflow | 触发 | 内容 |
|---|---|---|
| `.github/workflows/ci.yml` | push/PR 到 `main`、手动 | typecheck、41 个测试、构建、Docker 构建与容器 smoke test |
| `.github/workflows/release.yml` | 推送 `v*` tag、手动 | 先跑测试，再构建并推送 Docker Hub 镜像 |

### 需要的 Secrets

在 GitHub → Settings → Secrets and variables → Actions 中设置：

- `DOCKERHUB_USERNAME`：Docker Hub 用户名
- `DOCKERHUB_TOKEN`：Docker Hub Access Token（需要 read/write 权限）

工作流会推送：

```
<DOCKERHUB_USERNAME>/flop-panel
```

当前已发布的镜像：[`onicc/flop-panel`](https://hub.docker.com/r/onicc/flop-panel)。如果你使用自己的 Docker Hub namespace，请替换 `PANEL_IMAGE`。

### 发布版本

```bash
git tag v1.0.0
git push origin v1.0.0
```

推送 tag 后，`release.yml` 会构建并推送以下标签：

- `1.0.0`、`1.0`、`1`
- `latest`
- `v1.0.0`
- `sha-<short-sha>`

也可以在 Actions 页面手动运行 Release。默认构建 `linux/amd64`；如需要 ARM64，在 `release.yml` 的 `platforms` 中加入 `linux/arm64`。

### 部署新版本

```bash
# .env: PANEL_IMAGE=onicc/flop-panel:1.0.0
docker compose pull
docker compose up -d --no-build
```

> 官方示例使用已发布的 `onicc/flop-panel`；使用自己的 namespace 时，请先在 Docker Hub 创建 `flop-panel` 仓库，并确认 token 有写入权限。

## 环境变量

| 变量 | 默认 | 说明 |
|---|---|---|
| `NODE_ENV` | development | 生产用 `production`；会要求 `SESSION_SECRET` |
| `PANEL_IMAGE` | `flop-panel:local` | `compose.yml` 使用的镜像；生产填 Docker Hub 镜像 |
| `PANEL_BIND` | `127.0.0.1` | Docker 发布地址；局域网测试改 `0.0.0.0` |
| `PANEL_PORT` | `18099` | 宿主机端口 |
| `PANEL_PASSWORD_HASH` | 空 | scrypt hash，优先 |
| `PANEL_PASSWORD` | 空 | 明文密码，简单回退；`.env` 权限设为 600 |
| `SESSION_SECRET` | 空 | 至少 32 字符；生产必填 |
| `COOKIE_SECURE` | false | HTTPS 部署设为 true；本地 HTTP 测试保持 false |
| `TRUST_PROXY` | false | 反代后设为 true，才能拿到真实 IP |
| `DATA_DIR` | `/data` | SQLite 目录；容器内默认 `/data` |
| `POLL_INTERVAL_SECONDS` | 300 | 矿机详情轮询；最小 60 |
| `BALANCE_INTERVAL_SECONDS` | 900 | 账户余额轮询 |
| `NETWORK_INTERVAL_SECONDS` | 300 | `/api/stats` 轮询 |
| `CAPACITY_INTERVAL_SECONDS` | 3600 | 7d 容量窗口轮询 |
| `MAX_REQUESTS_PER_MINUTE` | 6 | 全局令牌桶 |
| `MAX_REQUESTS_PER_HOUR` | 300 | 全局令牌桶 |
| `UPSTREAM_BASE_URL` | `https://testnet.flopscan.io` | 上游地址 |
| `SEED_MINERS` | 空 | `地址\|备注;地址\|备注`，仅空库首次启动写入 |
| `TZ` | 容器默认 | 日志时区；页面时间使用浏览器本地时区 |

## 数据来源与稳定性

### 只使用公开 JSON API

- `/api/miners/{addr}`：矿机详情（校准、GPU、worker、work、sponsor、staking、校准事件）。
- `/api/accounts/{addr}`：余额。
- `/api/miners?q={addr}`：详情失败时的“是否仍被索引”探测，不作为主数据源。
- `/api/stats`：全网统计。
- `/api/mining-capacity?window=7d`：全网容量；网络占比图在 stats 不可用时会用它兜底。
- `/api/operator-releases`：最低/最新 worker 版本。

### 不做什么

- 不抓 HTML、不跑 headless browser、不解析页面。
- 不伪装浏览器 UA、不换代理、不绕过 Cloudflare / CAPTCHA。
- 不拉全量 10k+ 矿工；只跟踪你配置的地址。
- 不因一次 404 / `Miner Not Found` 删除矿机或清空历史。
- 不在公网部署时把应用直接绑 `0.0.0.0`；请用反代 + TLS。

### 失败处理

| 上游情况 | 面板行为 |
|---|---|
| HTTP 200 + `{"error":...}` | 视为失败，保留最后好值 |
| 404 / `Miner Not Found` | 标记“上游暂不可见”；连续 3 次且 ≥15 分钟才转 unknown；不删除 |
| 空数组 | 视为瞬时异常，不判定“没有矿机” |
| 超时 / 5xx | 2s→10s→60s 重试；之后按失败次数退避（60s→30min） |
| 403 / 429 / challenge | 熔断 15 分钟；只展示缓存 |
| 连续 8 次失败 | 熔断 5 分钟 |
| 部分字段缺失 | 合并最后好值，并标注“上游本次返回部分字段” |
| 全部上游不可用 | 页面正常打开，红色/黄色横幅 + 本地历史 |

### 历史口径

- 在线、余额、质押、算力快照从面板首次采集开始累积。
- 算力图额外用 `calibrationReport.events` 重建“校准容量回溯”，紫色虚线，标注“不是实时采集”。
- 聚合图对缺失的最后一个分桶做有限前向填充：算力 6 小时、质押/余额 24 小时、在线状态 15 分钟。
- 5 分钟快照保留 2 年；上游请求元数据保留 7 天，审计日志保留 90 天。
- 当前 Testnet 的 miner reward 为 0，收益图不会凭空产生斜率。

## API 摘要

| 方法 | 路径 | 说明 |
|---|---|---|
| GET | `/healthz` | 无鉴权健康检查 |
| GET | `/api/auth/session` | 会话状态 + CSRF |
| POST | `/api/auth/login` | 密码登录（限流） |
| POST | `/api/auth/logout` | 失效所有会话 |
| GET | `/api/overview?range=24h` | 汇总 + 矿机 + 图表 |
| GET | `/api/history?range=7d&metric=cap&address=...` | 历史序列 |
| GET | `/api/miners?includeDisabled=1` | 矿机列表 |
| POST | `/api/miners` | 添加矿机 |
| PATCH | `/api/miners/:address` | 备注/启用/排序 |
| DELETE | `/api/miners/:address` | 停用（保留历史） |
| GET | `/api/miners/:address?range=7d` | 详情 + 历史 + 事件 |
| GET | `/api/status` | 采集器/上游/数据库状态 |
| POST | `/api/refresh` | 手动刷新（60 秒冷却） |

## 测试

```bash
npm run typecheck
npm test
npm run build
```

- 41 个单元/API 测试：SS58 校验、金额/H100e、上游 200+error/404/429/503/HTML/超时/坏 JSON、采集器“最后好值”与熔断、历史聚合/前向填充/网络占比、登录/CSRF/会话失效、矿机 CRUD、刷新冷却。
- 真实 API 冒烟（少量请求）：

```bash
npm run smoke -- 5EcftwcUExTmYBB7F7JF2tqiTXhaxmcq6HKogjMRd42S5cvx
```

- 视觉检查（需要 Chrome）：

```bash
PANEL_URL=http://127.0.0.1:8080 PANEL_PASSWORD=... node scripts/visual-check.mjs
```

## 备份与升级

```bash
# 备份 deploy/compose.yml 的命名卷（先停容器，保证 SQLite 一致）
# 若使用根目录 compose.yml，卷名为 flop-panel_panel-data
docker compose stop panel
docker run --rm \
  -v flop-panel_flop-panel-data:/data:ro \
  -v "$PWD/backups:/backup" \
  alpine tar czf /backup/panel-$(date +%F).tgz -C /data .
docker compose start panel
```

升级：修改 `.env` 的 `PANEL_IMAGE` 到新 tag，然后 `docker compose pull && docker compose up -d --no-build`。SQLite 迁移在启动时自动执行，数据卷保留。

## 常见问题

**登录后立刻 401 / 页面空白**  
检查 `COOKIE_SECURE` 是否与访问协议一致：HTTP 测试必须为 `false`；HTTPS 生产必须为 `true`。反代后设置 `TRUST_PROXY=true`。

**局域网 HTTP 页面空白、控制台出现 SSL 错误**  
旧版本 CSP 会强制升级 HTTPS。本项目在 `COOKIE_SECURE=false` 时已移除 `upgrade-insecure-requests`；如果仍出现，确认镜像已更新并重启容器。

**官方页面显示 Miner Not Found**  
这是上游的瞬时状态，不是删除。面板会保留最后好值；在「矿机管理 / 采集器状态」查看最近错误和熔断状态。

**上游 503 / 429 很多**  
这是当前公共 API 的常态。采集器会退避和熔断；不要调高 `MAX_REQUESTS_PER_MINUTE`，也不要尝试绕过防护。

**图表只有一两个点**  
历史从首次采集开始；一个采集点时显示为圆点，两个点后才成线。等待 2–3 个轮询周期。

**忘记密码**  
修改 `.env` 的 `PANEL_PASSWORD` 或 `PANEL_PASSWORD_HASH`，重启容器；旧会话会因进程重启/登出失效。

## 安全边界

- 单用户共享密码，没有多用户、审计后台或 MFA。
- 面板只读公开链上数据，不接触钱包私钥、助记词或签名。
- 公网部署必须使用 HTTPS、强密码，建议限制来源 IP（防火墙/安全组）。
- 不记录密码、Cookie、Authorization；日志只保留请求状态和错误摘要。
- 如上游运营方要求停止访问，请立即停用采集器。

## License

Private/internal project. Add a license before public distribution.
