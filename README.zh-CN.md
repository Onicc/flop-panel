# FLOP 矿机监控台

[English](README.md) | **简体中文**

[![CI](https://github.com/Onicc/flop-panel/actions/workflows/ci.yml/badge.svg?branch=main)](https://github.com/Onicc/flop-panel/actions/workflows/ci.yml)
[![Release](https://github.com/Onicc/flop-panel/actions/workflows/release.yml/badge.svg)](https://github.com/Onicc/flop-panel/actions/workflows/release.yml)
[![Docker Image](https://img.shields.io/docker/v/onicc/flop-panel?sort=semver)](https://hub.docker.com/r/onicc/flop-panel)

多台 FLOP Testnet 矿机的自助监控：状态、校准算力、H100e、质押、余额、GPU、worker 版本、校准租约和本地历史图表。单密码、单容器、单端口。

> 非 FLOP 官方产品。只低频读取公开的 `testnet.flopscan.io` JSON API，并将数据缓存在本地。

## 功能

- 多矿机总览、告警、排序与筛选。
- 汇总历史：总算力（汇总/按矿机）、在线数、质押、余额、网络占比、校准回溯。
- 单矿机详情：校准、GPU 清单、Work sessions、Sponsor positions、原始 JSON。
- 面板内添加/停用/移除矿机；移除保留历史。
- 缓存优先采集器：退避、熔断、最后好值保护。
- Docker 镜像、GitHub Actions CI/CD、中英文 UI 与文档。
- 设置：图表固定按 1 小时/24 小时/7 天/30 天时间窗显示；鼠标滚轮缩放默认关闭。

## 快速开始

### 生产：Compose + Docker Hub 镜像

```bash
git clone git@github.com:Onicc/flop-panel.git
cd flop-panel/deploy
cp .env.example .env
```

编辑 `deploy/.env`：

```dotenv
PANEL_IMAGE=onicc/flop-panel:1.0.2
PANEL_BIND=127.0.0.1
PANEL_PORT=18099
PANEL_PASSWORD_HASH=...      # 或 PANEL_PASSWORD=...
SESSION_SECRET=...           # openssl rand -hex 32
COOKIE_SECURE=true           # HTTPS 部署
TRUST_PROXY=true             # Caddy/Nginx 后面
```

```bash
docker compose pull
docker compose up -d
docker compose ps
```

在 `127.0.0.1:18099` 前面放 Caddy/Nginx；示例见 `deploy/`。  
从仓库根目录执行时用：`docker compose --env-file deploy/.env -f deploy/compose.yml up -d`。

### 本地构建

```bash
cp .env.example .env
# 设置 PANEL_PASSWORD 和 SESSION_SECRET
docker compose up -d --build
```

### 本地开发

需要 Node.js 24+。

```bash
npm ci
cp .env.example .env
# NODE_ENV=development，DATA_DIR=./data
npm run dev
```

前端：http://127.0.0.1:5173 · API：http://127.0.0.1:8080

## 配置

| 变量 | 默认 | 说明 |
|---|---|---|
| `PANEL_IMAGE` | `flop-panel:local` | Compose 使用的镜像；生产填 `onicc/flop-panel:<tag>` |
| `PANEL_BIND` | `127.0.0.1` | 发布地址；仅局域网测试用 `0.0.0.0` |
| `PANEL_PORT` | `18099` | 宿主机端口 |
| `PANEL_PASSWORD_HASH` | 空 | scrypt hash，优先 |
| `PANEL_PASSWORD` | 空 | 明文回退；`.env` 权限保持 600 |
| `SESSION_SECRET` | 空 | 生产必填，至少 32 字符 |
| `COOKIE_SECURE` | false | HTTPS 后面设为 true |
| `TRUST_PROXY` | false | 反代后面设为 true |
| `DATA_DIR` | `/data` | 容器内 SQLite 目录 |
| `POLL_INTERVAL_SECONDS` | 300 | 矿机轮询间隔，最小 60 |
| `MAX_REQUESTS_PER_MINUTE` | 6 | 全局上游限速 |
| `SEED_MINERS` | 空 | `地址\|备注;地址\|备注`，仅空库首次写入 |

完整列表见 [`.env.example`](.env.example) 和 [`deploy/.env.example`](deploy/.env.example)。生成 hash：

```bash
npm run hash-password -- '你的密码'
```

## CI/CD

| Workflow | 触发 | 内容 |
|---|---|---|
| `ci.yml` | push/PR 到 `main` | typecheck、41 个测试、构建、Docker smoke test、Compose 校验 |
| `release.yml` | `v*` tag 或手动 | 测试后推送 Docker Hub 镜像 |

需要的 Actions Secrets：`DOCKERHUB_USERNAME`、`DOCKERHUB_TOKEN`。镜像发布为 `<DOCKERHUB_USERNAME>/flop-panel`；当前镜像：[`onicc/flop-panel`](https://hub.docker.com/r/onicc/flop-panel)。

```bash
git tag v1.0.2
git push origin v1.0.2
```

发布标签：semver（`1.0.2`、`1.0`、`1`）、`v1.0.2`、`latest`、`sha-<short>`。默认平台 `linux/amd64`。

## 数据源与稳定性

只调用公开 JSON 接口；不抓 HTML、不跑 headless browser、不换代理、不绕过 Cloudflare。

| 上游 | 面板 |
|---|---|
| `200` + `{"error":...}` | 视为失败，保留最后好值 |
| `404` / `Miner Not Found` | 标记“暂时不可见”，不删除 |
| 空数组 | 视为瞬时异常 |
| `5xx` / 超时 | 重试后指数退避 |
| `403` / `429` / challenge | 熔断，只读缓存 |
| 字段缺失 | 合并最后好值并标记 |

历史从首次采集开始；算力额外展示校准事件回溯。当前 Testnet 的 miner reward 为 `0`。

## 测试

```bash
npm run typecheck
npm test
npm run build
```

41 个单元/API 测试覆盖上游失败模式、最后好值、历史聚合、登录/CSRF、矿机 CRUD、刷新冷却。

## 运维

- 备份：停容器后归档 `flop-panel_flop-panel-data`（根目录 `compose.yml` 为 `flop-panel_panel-data`）。
- 升级：修改 `PANEL_IMAGE` 到新 tag，然后 `docker compose pull && docker compose up -d`。
- 安全：HTTPS、强密码、绑定 `127.0.0.1`、防火墙/IP 白名单；面板不接触钱包私钥。
- 如上游运营方要求停止访问，请立即停用采集器。

## 文档

- [`deploy/compose.yml`](deploy/compose.yml) — 极简生产 Compose。
- [`deploy/.env.example`](deploy/.env.example) — 生产环境模板。
- [`deploy/Caddyfile.example`](deploy/Caddyfile.example) / [`deploy/nginx.conf.example`](deploy/nginx.conf.example) — TLS 反代示例。
- [`compose.yml`](compose.yml) — 本地构建/一体化 Compose。

## License

Private/internal project. Add a license before public distribution.
