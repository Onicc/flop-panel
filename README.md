# FLOP Miner Panel

**English** | [简体中文](README.zh-CN.md)

[![CI](https://github.com/Onicc/flop-panel/actions/workflows/ci.yml/badge.svg?branch=main)](https://github.com/Onicc/flop-panel/actions/workflows/ci.yml)
[![Release](https://github.com/Onicc/flop-panel/actions/workflows/release.yml/badge.svg)](https://github.com/Onicc/flop-panel/actions/workflows/release.yml)
[![Docker Image](https://img.shields.io/docker/v/onicc/flop-panel?sort=semver)](https://hub.docker.com/r/onicc/flop-panel)

Self-hosted monitoring for multiple FLOP Testnet miners: availability, calibrated capacity, H100e, stake, balance, GPUs, worker version, calibration lease, and local history charts. One password, one container, one port.

> Not an official FLOP product. The panel reads the public `testnet.flopscan.io` JSON API at low frequency and caches everything locally.

## Features

- Multi-miner overview, alerts, sorting and filtering.
- Aggregate history: capacity (total or stacked), online count, stake, balance, network share, calibration backfill.
- Miner detail: calibration, GPU inventory, work sessions, sponsor positions, raw JSON.
- Add/disable/remove miners in the UI; removal keeps history.
- Cache-first collector with backoff, circuit breaker, and last-known-good values.
- Docker image, GitHub Actions CI/CD, English/Chinese UI and docs.
- Settings: fixed 1h/24h/7d/30d chart windows; mouse-wheel zoom is off by default.

## Quick start

### Production: Compose + Docker Hub image

```bash
git clone git@github.com:Onicc/flop-panel.git
cd flop-panel/deploy
cp .env.example .env
```

Edit `deploy/.env`:

```dotenv
PANEL_IMAGE=onicc/flop-panel:1.0.2
PANEL_BIND=127.0.0.1
PANEL_PORT=18099
PANEL_PASSWORD_HASH=...      # or PANEL_PASSWORD=...
SESSION_SECRET=...           # openssl rand -hex 32
COOKIE_SECURE=true           # behind HTTPS
TRUST_PROXY=true             # behind Caddy/Nginx
```

```bash
docker compose pull
docker compose up -d
docker compose ps
```

Put Caddy/Nginx in front of `127.0.0.1:18099`; examples are in `deploy/`.
Running from the repository root? Use `docker compose --env-file deploy/.env -f deploy/compose.yml up -d`.

### Local build

```bash
cp .env.example .env
# set PANEL_PASSWORD and SESSION_SECRET
docker compose up -d --build
```

### Local development

Requires Node.js 24+.

```bash
npm ci
cp .env.example .env
# NODE_ENV=development, DATA_DIR=./data
npm run dev
```

Frontend: http://127.0.0.1:5173 · API: http://127.0.0.1:8080

## Configuration

| Variable | Default | Description |
|---|---|---|
| `PANEL_IMAGE` | `flop-panel:local` | Image for Compose; use `onicc/flop-panel:<tag>` in production |
| `PANEL_BIND` | `127.0.0.1` | Publish address; `0.0.0.0` only for LAN tests |
| `PANEL_PORT` | `18099` | Host port |
| `PANEL_PASSWORD_HASH` | empty | scrypt hash, preferred |
| `PANEL_PASSWORD` | empty | Plain fallback; keep `.env` at mode 600 |
| `SESSION_SECRET` | empty | Required in production, at least 32 chars |
| `COOKIE_SECURE` | false | `true` behind HTTPS |
| `TRUST_PROXY` | false | `true` behind a reverse proxy |
| `DATA_DIR` | `/data` | SQLite directory in the container |
| `POLL_INTERVAL_SECONDS` | 300 | Miner polling interval, minimum 60 |
| `MAX_REQUESTS_PER_MINUTE` | 6 | Global upstream rate limit |
| `SEED_MINERS` | empty | `address\|label;address\|label` for an empty database |

Full list: [`.env.example`](.env.example) and [`deploy/.env.example`](deploy/.env.example). Generate a password hash with `npm run hash-password -- '...'`.

## CI/CD

| Workflow | Trigger | Result |
|---|---|---|
| `ci.yml` | push/PR to `main` | typecheck, 41 tests, build, Docker smoke test, Compose validation |
| `release.yml` | `v*` tag or manual | tests, then Docker Hub push |

Required Actions secrets: `DOCKERHUB_USERNAME`, `DOCKERHUB_TOKEN`. The image is published as `<DOCKERHUB_USERNAME>/flop-panel`; the current image is [`onicc/flop-panel`](https://hub.docker.com/r/onicc/flop-panel).

```bash
git tag v1.0.2
git push origin v1.0.2
```

Release tags: semver (`1.0.2`, `1.0`, `1`), `v1.0.2`, `latest`, `sha-<short>`. Default platform is `linux/amd64`.

## Data source and resilience

The panel only calls public JSON endpoints. It does not scrape HTML, run a headless browser, rotate proxies, or bypass Cloudflare.

| Upstream | Panel |
|---|---|
| `200` + `{"error":...}` | Treat as failure; keep last good values |
| `404` / `Miner Not Found` | Mark “temporarily invisible”; never delete |
| Empty array | Treat as transient |
| `5xx` / timeout | Retry, then exponential backoff |
| `403` / `429` / challenge | Open circuit; serve cache |
| Partial fields | Merge last good values and flag it |

History starts at the first collection. Capacity also shows a calibration-event backfill. Testnet miner rewards are currently `0`.

## Testing

```bash
npm run typecheck
npm test
npm run build
```

41 unit/API tests cover upstream failure modes, last-known-good behavior, history aggregation, auth/CSRF, miner CRUD, and refresh cooldown.

## Operations

- Backup: stop the container and archive `flop-panel_flop-panel-data` (or `flop-panel_panel-data` for the root `compose.yml`).
- Upgrade: change `PANEL_IMAGE` to the new tag, then `docker compose pull && docker compose up -d`.
- Security: HTTPS, strong password, bind `127.0.0.1`, firewall/IP allowlist; the panel never touches wallet keys.
- If the upstream operator asks you to stop, disable the collector.

## Docs

- [`deploy/compose.yml`](deploy/compose.yml) — minimal production Compose.
- [`deploy/.env.example`](deploy/.env.example) — production env template.
- [`deploy/Caddyfile.example`](deploy/Caddyfile.example) / [`deploy/nginx.conf.example`](deploy/nginx.conf.example) — TLS reverse proxy.
- [`compose.yml`](compose.yml) — local build/all-in-one Compose.

## License

Private/internal project. Add a license before public distribution.
