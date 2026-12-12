# FLOP Miner Panel

[简体中文](README.md) | **English**

[![CI](https://github.com/Onicc/flop-panel/actions/workflows/ci.yml/badge.svg?branch=main)](https://github.com/Onicc/flop-panel/actions/workflows/ci.yml)
[![Release](https://github.com/Onicc/flop-panel/actions/workflows/release.yml/badge.svg)](https://github.com/Onicc/flop-panel/actions/workflows/release.yml)
[![Docker Image](https://img.shields.io/docker/v/onicc/flop-panel?sort=semver)](https://hub.docker.com/r/onicc/flop-panel)

A self-hosted monitoring panel for multiple FLOP Testnet miners: availability, calibrated capacity, H100e, stake, balance, GPUs, worker version, calibration lease, and locally accumulated aggregate history charts. Single-password protection, frontend and backend packaged into one Docker image exposing one port.

> This is a personal operations dashboard, not an official FLOP product. Data comes from the public `testnet.flopscan.io` JSON API, read at low frequency, cached first.

## Features

- Overview: online/offline/unknown, total calibrated capacity, H100e, total stake, total balance, GPU count, 24h uptime, network share.
- Aggregate charts: total capacity (total / stacked by miner), online miner count, total stake, total balance, network share, calibration backfill.
- Miner detail: capacity history, online intervals, balance/stake, calibration and lease, GPU inventory, Work sessions, sponsor positions, raw JSON.
- Miner management: add/disable/remove in the panel, edit labels; removing only disables and keeps history.
- Collector status: last success, circuit state, request rate, recent upstream requests, database size.
- Security: scrypt/plain password fallback, signed HttpOnly cookie, CSRF, login rate limit, CSP, optional secure cookies.
- Delivery: single container, one port, Docker Hub image, GitHub Actions CI/CD.

## Architecture

```
Public JSON API
   │ low frequency, rate limits, backoff, validation
   ▼
Collector (Node.js background task)
   │ writes last known good values + time-series snapshots
   ▼
SQLite (WAL)
   │
   ▼
Fastify API + React static assets (same port)
   │ password session
   ▼
Browser
```

The browser never calls the upstream API directly. When upstream fails, the panel keeps showing the last known good values with data age and error markers.

## Stack

- Frontend: React 19, TypeScript, Vite, Tailwind CSS 4, TanStack Query, ECharts.
- Backend: Node.js 24, Fastify 5, TypeScript, built-in `node:sqlite` (WAL).
- Deployment: multi-stage Docker, single container and single port; Caddy/Nginx reverse-proxy examples.
- CI/CD: GitHub Actions → Docker Hub.

## Quick start (local development)

Requires Node.js 24+.

```bash
git clone git@github.com:Onicc/flop-panel.git
cd flop-panel
npm ci
cp .env.example .env
```

Edit `.env`: set at least `PANEL_PASSWORD` (or `PANEL_PASSWORD_HASH`) and `SESSION_SECRET`; change `NODE_ENV` to `development` and `DATA_DIR` to `./data` (do not use `/data` locally). Then:

```bash
npm run dev
```

- Frontend: http://127.0.0.1:5173
- API: http://127.0.0.1:8080
- In development Vite proxies `/api` to 8080.

Open “Miner management” to add an SS58 address, or seed miners with `SEED_MINERS` in `.env`.

## Docker Compose deployment

Two Compose options are included:

- `deploy/compose.yml`: minimal single-file + `.env`, intended for production servers pulling a prebuilt image.
- Root `compose.yml`: supports local builds and Docker Hub images, intended for development/testing.

### Minimal single file (`deploy/compose.yml`, recommended for production)

`deploy/compose.yml` follows the common “pinned image + `.env` interpolation + `environment`” pattern:

```bash
cd deploy
cp .env.example .env
# edit .env:
#   PANEL_IMAGE=onicc/flop-panel:1.0.0
#   PANEL_BIND=127.0.0.1
#   PANEL_PASSWORD_HASH=... or PANEL_PASSWORD=...
#   SESSION_SECRET=...
#   COOKIE_SECURE=true
#   TRUST_PROXY=true
docker compose pull
docker compose up -d
docker compose ps
```

Key excerpt:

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

> Running `docker compose` inside `deploy/` automatically loads `deploy/.env`. From the repository root, pass it explicitly:
> `docker compose --env-file deploy/.env -f deploy/compose.yml up -d`.

### Option A: Docker Hub image (root compose.yml)

```bash
git clone git@github.com:Onicc/flop-panel.git
cd flop-panel
cp .env.example .env
```

Edit `.env`:

```dotenv
PANEL_IMAGE=onicc/flop-panel:latest
PANEL_BIND=127.0.0.1
PANEL_PORT=18099
PANEL_PASSWORD_HASH=...          # or PANEL_PASSWORD
SESSION_SECRET=...               # openssl rand -hex 32
COOKIE_SECURE=true
TRUST_PROXY=true
```

Then:

```bash
docker compose pull
docker compose up -d --no-build
docker compose ps
```

The app listens only on `127.0.0.1:18099`; Caddy/Nginx terminates TLS and proxies to it. To update:

```bash
docker compose pull
docker compose up -d --no-build
```

### Option B: Build locally (development/testing)

```bash
cp .env.example .env
# PANEL_IMAGE=flop-panel:local (default)
# PANEL_BIND=0.0.0.0 (for LAN testing)
docker compose up -d --build
```

Clean up the test deployment:

```bash
docker compose -p flop-panel-test down -v --rmi local
```

> `down -v` deletes the test data volume. Do not add `-v` casually in production.

### Generate a password hash

```bash
# From the source tree
npm run hash-password -- 'your-strong-password'

# Or with the built image CLI
docker compose run --rm --no-deps panel node dist/server/cli/hash-password.js 'your-strong-password'
```

### Reverse proxy and TLS

Caddy:

```caddyfile
panel.example.com {
    encode zstd gzip
    reverse_proxy 127.0.0.1:18099
}
```

An Nginx example is in `deploy/nginx.conf.example`. Behind a proxy, set `TRUST_PROXY=true` and `COOKIE_SECURE=true`.

## CI/CD (GitHub Actions)

Two workflows are included:

| Workflow | Trigger | What it does |
|---|---|---|
| `.github/workflows/ci.yml` | push/PR to `main`, manual | typecheck, 41 tests, build, Docker build and container smoke test |
| `.github/workflows/release.yml` | `v*` tag push, manual | run tests, then build and push the Docker Hub image |

### Required secrets

In GitHub → Settings → Secrets and variables → Actions:

- `DOCKERHUB_USERNAME`: Docker Hub username
- `DOCKERHUB_TOKEN`: Docker Hub access token with read/write permission

The image is pushed as:

```
<DOCKERHUB_USERNAME>/flop-panel
```

The current published image is [`onicc/flop-panel`](https://hub.docker.com/r/onicc/flop-panel). Replace `PANEL_IMAGE` if you use your own Docker Hub namespace.

### Publish a release

```bash
git tag v1.0.0
git push origin v1.0.0
```

`release.yml` publishes these tags:

- `1.0.0`, `1.0`, `1`
- `latest`
- `v1.0.0`
- `sha-<short-sha>`

You can also run Release manually from the Actions page. The default target is `linux/amd64`; add `linux/arm64` to `platforms` in `release.yml` if your server needs ARM.

### Deploy a release

```bash
# .env: PANEL_IMAGE=onicc/flop-panel:1.0.0
docker compose pull
docker compose up -d --no-build
```

> The sample uses the published `onicc/flop-panel`. With your own namespace, create the `flop-panel` repository on Docker Hub first and ensure the token has write access.

## Environment variables

| Variable | Default | Description |
|---|---|---|
| `NODE_ENV` | development | Use `production` in production; requires `SESSION_SECRET` |
| `PANEL_IMAGE` | `flop-panel:local` | Image used by `compose.yml`; set a Docker Hub image in production |
| `PANEL_BIND` | `127.0.0.1` | Docker publish address; use `0.0.0.0` for LAN tests |
| `PANEL_PORT` | `18099` | Host port |
| `PANEL_PASSWORD_HASH` | empty | scrypt hash, preferred |
| `PANEL_PASSWORD` | empty | Plain password fallback; set `.env` mode to 600 |
| `SESSION_SECRET` | empty | At least 32 characters; required in production |
| `COOKIE_SECURE` | false | Set true behind HTTPS; keep false for local HTTP |
| `TRUST_PROXY` | false | Set true behind a reverse proxy for real client IPs |
| `DATA_DIR` | `/data` | SQLite directory; `/data` inside the container |
| `POLL_INTERVAL_SECONDS` | 300 | Miner detail polling; minimum 60 |
| `BALANCE_INTERVAL_SECONDS` | 900 | Account balance polling |
| `NETWORK_INTERVAL_SECONDS` | 300 | `/api/stats` polling |
| `CAPACITY_INTERVAL_SECONDS` | 3600 | 7d capacity window polling |
| `MAX_REQUESTS_PER_MINUTE` | 6 | Global token bucket |
| `MAX_REQUESTS_PER_HOUR` | 300 | Global token bucket |
| `UPSTREAM_BASE_URL` | `https://testnet.flopscan.io` | Upstream base URL |
| `SEED_MINERS` | empty | `address\|label;address\|label`, written only into an empty database |
| `TZ` | container default | Log timezone; the UI uses the browser timezone |

## Data sources and stability

### Public JSON API only

- `/api/miners/{addr}`: miner detail (calibration, GPU, worker, work, sponsor, staking, calibration events).
- `/api/accounts/{addr}`: balance.
- `/api/miners?q={addr}`: “still indexed?” probe when detail fails; not the primary source.
- `/api/stats`: network statistics.
- `/api/mining-capacity?window=7d`: network capacity; also used as a fallback for the network-share chart when stats is unavailable.
- `/api/operator-releases`: minimum/latest worker versions.

### What this project does not do

- No HTML scraping, no headless browser, no page parsing.
- No browser UA spoofing, no proxy rotation, no Cloudflare/CAPTCHA bypass.
- No full 10k+ miner crawl; only configured addresses.
- Never deletes a miner or clears history because of a single 404 / `Miner Not Found`.
- Never binds the app directly to `0.0.0.0` for public deployment; use a reverse proxy and TLS.

### Failure handling

| Upstream condition | Panel behavior |
|---|---|
| HTTP 200 + `{"error":...}` | Treat as failure, keep last known good values |
| 404 / `Miner Not Found` | Mark “upstream temporarily invisible”; switch to unknown only after 3 failures and ≥15 minutes; never delete |
| Empty array | Treat as transient; do not conclude “no miners” |
| Timeout / 5xx | Retry 2s→10s→60s, then back off by failure count (60s→30min) |
| 403 / 429 / challenge | Open circuit for 15 minutes; serve cache only |
| 8 consecutive failures | Open circuit for 5 minutes |
| Partial fields | Merge last known good values and mark “upstream returned partial fields” |
| Entire upstream unavailable | Page still opens with a warning banner and local history |

### History semantics

- Online, balance, stake and capacity snapshots accumulate from the first collection.
- Capacity charts also reconstruct “calibration capacity backfill” from `calibrationReport.events` (purple dashed line; not live data).
- Aggregate charts forward-fill missing final buckets: capacity 6h, stake/balance 24h, online status 15min.
- 5-minute snapshots are kept for 2 years; upstream request metadata for 7 days; audit logs for 90 days.
- Miner rewards are currently 0 on Testnet; the panel does not invent a yield curve.

## API summary

| Method | Path | Description |
|---|---|---|
| GET | `/healthz` | Unauthenticated health check |
| GET | `/api/auth/session` | Session state + CSRF |
| POST | `/api/auth/login` | Password login (rate limited) |
| POST | `/api/auth/logout` | Invalidate all sessions |
| GET | `/api/overview?range=24h` | Summary + miners + charts |
| GET | `/api/history?range=7d&metric=cap&address=...` | History series |
| GET | `/api/miners?includeDisabled=1` | Miner list |
| POST | `/api/miners` | Add miner |
| PATCH | `/api/miners/:address` | Label/enable/order |
| DELETE | `/api/miners/:address` | Disable (history retained) |
| GET | `/api/miners/:address?range=7d` | Detail + history + events |
| GET | `/api/status` | Collector/upstream/database status |
| POST | `/api/refresh` | Manual refresh (60s cooldown) |

## Testing

```bash
npm run typecheck
npm test
npm run build
```

- 41 unit/API tests: SS58 validation, FLOP/H100e formatting, upstream 200+error/404/429/503/HTML/timeout/bad JSON, collector last-known-good and circuit breaker, history aggregation/forward-fill/network share, login/CSRF/session invalidation, miner CRUD, refresh cooldown.
- Live API smoke test (a few requests):

```bash
npm run smoke -- 5EcftwcUExTmYBB7F7JF2tqiTXhaxmcq6HKogjMRd42S5cvx
```

- Visual check (requires Chrome):

```bash
PANEL_URL=http://127.0.0.1:8080 PANEL_PASSWORD=... node scripts/visual-check.mjs
```

## Backup and upgrade

```bash
# Back up the deploy/compose.yml volume (stop the container first for a consistent SQLite copy)
# If you use the root compose.yml, the volume is flop-panel_panel-data
docker compose stop panel
docker run --rm \
  -v flop-panel_flop-panel-data:/data:ro \
  -v "$PWD/backups:/backup" \
  alpine tar czf /backup/panel-$(date +%F).tgz -C /data .
docker compose start panel
```

Upgrade: set `PANEL_IMAGE` in `.env` to the new tag, then `docker compose pull && docker compose up -d --no-build`. SQLite migrations run at startup; the data volume is preserved.

## Troubleshooting

**Immediate 401 after login / blank page**  
Check that `COOKIE_SECURE` matches the scheme: `false` for HTTP tests, `true` for HTTPS production. Set `TRUST_PROXY=true` behind a reverse proxy.

**Blank page over LAN HTTP, SSL errors in the console**  
Older CSP configuration forced HTTPS. This project removes `upgrade-insecure-requests` when `COOKIE_SECURE=false`; if it still happens, make sure the image is updated and the container restarted.

**Official page shows Miner Not Found**  
This is a transient upstream state, not a deletion. The panel keeps the last known good values; see “Miner management / Collector status” for recent errors and circuit state.

**Many upstream 503 / 429 responses**  
This is common with the current public API. The collector backs off and opens a circuit; do not raise `MAX_REQUESTS_PER_MINUTE` and do not attempt to bypass protections.

**Charts show only one or two points**  
History starts at the first collection. One point is shown as a dot; wait 2–3 polling cycles for a line.

**Forgot the password**  
Change `PANEL_PASSWORD` or `PANEL_PASSWORD_HASH` in `.env` and restart the container; old sessions are invalidated by the restart/logout.

## Security boundaries

- Single shared password; no multi-user accounts, admin audit UI, or MFA.
- The panel only reads public on-chain data; it never touches wallet private keys, seed phrases, or signatures.
- Public deployment requires HTTPS, a strong password, and preferably an IP allowlist at the firewall/security-group layer.
- Passwords, cookies and Authorization headers are not logged; logs keep request status and error summaries only.
- If the upstream operator asks you to stop, disable the collector immediately.

## License

Private/internal project. Add a license before public distribution.
