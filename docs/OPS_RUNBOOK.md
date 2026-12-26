# Strand operations runbook

Short ops guide for self-hosted Strand (API + web console).

## Deploy

### Quick start (single host, Docker Compose)

```bash
cp .env.example .env          # compose-level overrides (ports / proxy); optional
docker compose up -d --build  # api :8080 (loopback only) + web :3000 (nginx → /api)
docker compose logs -f api    # first boot runs `strand config init` into the volume
```

First boot writes `/data/config.toml` and `/data/.env` (random `JWT_SECRET` + `STRAND_API_TOKEN`) inside the `strand-data` volume.

### Prebuilt images

Build both images locally for the target server architecture:

```bash
docker buildx build --platform linux/amd64 --load -f docker/Dockerfile.backend -t strand-api:release .
docker buildx build --platform linux/amd64 --load -f docker/Dockerfile.frontend -t strand-web:release .
docker save strand-api:release strand-web:release | gzip > strand-images.tar.gz
```

Load the archive on the server with `docker load -i strand-images.tar.gz`. Before exposing a new instance, create its first administrator through a private connection or the `strand register` CLI.

### Production checklist

| Item | What to do |
|------|------------|
| HTTPS | Put a TLS reverse proxy in front of the web container (example below). Do not expose `:3000` or `:8080` directly to the internet. |
| API port | Compose publishes the API on `127.0.0.1:8080` only; the web container reaches it over the compose network. Keep it that way unless the CLI must reach it remotely. |
| Secrets | `JWT_SECRET` ≥ 32 bytes (startup refuses the insecure default), `STRAND_API_TOKEN` random. Both live in `<data.dir>/.env`. |
| Credential encryption | Stored API keys, secrets, wallet private keys, messaging credentials, the Telegram bot token, and Discord/Slack tokens/webhooks are AES-256-GCM encrypted (`ENC:v1:` prefix). The key comes from `DATA_ENCRYPTION_KEY`, or else `<data.dir>/data_key` (generated with mode 0600 on first start). Older plaintext rows are encrypted automatically on startup. |
| Gin mode | `[api] mode = "release"` (default for new configs) or `STRAND_GIN_MODE=release`. |
| Admin | The API token, `/admin-login` with that token, or the first registered account. Admin-only: competition rules, Telegram / Discord / Slack alert channels (they are deployment-wide). |
| Rate limiting | 20 req/s per client IP (burst 40). `X-Forwarded-For` is honored only from loopback / private-network proxies, so put the TLS proxy on the same host or private network. |
| Database | SQLite (default) is fine for one host and a handful of users. Use Postgres (`DB_TYPE=postgres` + `DB_*`) for multiple API instances; then set `DATA_ENCRYPTION_KEY` explicitly so every instance shares the same key. |
| Outbound | AI providers / some exchanges may need `HTTPS_PROXY` (see below). Exchange allowlists need the server's egress IP: Settings → Account → Server IP. |

Example Caddyfile (automatic Let's Encrypt):

```caddyfile
strand.example.com {
    reverse_proxy 127.0.0.1:3000
}
```

### Must back up together

Everything is in the data dir (`/data` in Docker, `~/.strand` locally):

| File | Why |
|------|-----|
| `data.db` | Accounts, strategies, traders, encrypted credentials, history |
| `data_key` (or your `DATA_ENCRYPTION_KEY`) | **Without it every stored API key / private key is unreadable.** Startup refuses to run if the key does not match the database. |
| `transport_rsa.pem` | Browser → server credential envelope key (regenerated if lost; clients just refetch the public key) |
| `.env`, `config.toml` | Secrets and settings |

```bash
# consistent SQLite snapshot while running
sqlite3 /data/data.db ".backup '/backup/data-$(date +%F).db'"
cp -p /data/data_key /data/.env /data/config.toml /data/transport_rsa.pem /backup/
```

Restore drill: stop the API, put the files back, start it, then check the log for `secrets_at_rest` errors and run `POST /api/launch/preflight`.

### Upgrade

```bash
git pull && docker compose up -d --build
```

Schema changes run via GORM AutoMigrate on startup. Take a backup first.

### First account / password reset

1. Create the first account from `/login` → Sign up, or `strand register --email … --password …`. The first account is admin.
2. Forgot password: request a code on `/reset-password` (printed in the Strand log / `strand daemon logs`), or run `strand reset-password --email … [--password …]` on the host.
3. Confirm `GET /api/config` and `GET /api/crypto/config` respond (`transport_encryption: true` by default).

### OpenAI / overseas AI endpoints

Strand’s HTTP client honors `HTTPS_PROXY` / `HTTP_PROXY` / `ALL_PROXY` (and lowercase variants).  
If `api.openai.com` times out from your network, start the API process with a working outbound proxy, **or** set a reachable Custom Base URL (OpenAI-compatible relay) in Settings → AI models.

```bash
export HTTPS_PROXY=http://127.0.0.1:7890
export HTTP_PROXY=http://127.0.0.1:7890
go run ./cmd/strand start
```

Credential tests use `GET /v1/models` for OpenAI-compatible providers (auth check, no chat spend).

## First live check

Follow [LAUNCH_CHECKLIST.md](./LAUNCH_CHECKLIST.md):

- An enabled AI model with your own provider API key
- Hyperliquid Agent + builder fee (or CEX API + IP whitelist)
- Strategy risk gates saved
- `POST /api/launch/preflight` green → start Autopilot

## Backup / restore

| Action | API | UI |
|--------|-----|----|
| Export (metadata only) | `GET /api/backup/export` | Settings → Account → Export (no secrets) |
| Export with secrets | `GET /api/backup/export?include_secrets=1` | Settings → Export (with secrets) |
| Import | `POST /api/backup/import` | Settings → Import backup |

- Default export **omits** API keys and wallet private keys.
- Secret exports contain the **decrypted** keys (portable to another install without `data_key`). Keep them offline; treat like a password vault dump.
- Import always recreates strategies as `"(restored)"` copies. Credential restore requires `restore_secrets: true` and a secrets-capable backup.

## Runtime hot updates

While Autopilot is running you can change without full restart:

| Field | How |
|-------|-----|
| Scan interval | `PUT /api/traders/:id/runtime` `{ "scan_interval_minutes": N }` |
| BTC/ETH & alt leverage | same endpoint `{ "btc_eth_leverage", "altcoin_leverage" }` — patches linked strategy `risk_control` and reloads live |
| Strategy risk / coin source | Save on Strategy → running traders with that `strategy_id` force-reload |

Structural changes (exchange, AI model, prompt template) still reload the trader instance.

## Failure attribution

Portfolio (`/portfolio`) shows a **Failure attribution** panel (each item carries a cause badge such as invalid key / IP not allowlisted / insufficient margin / AI quota, plus a fix step) when:

- Runtime crash / stop (`last_runtime_error`)
- Trading auth blocked
- Latest AI cycle error / order action error
- Safe mode / pause (daily loss / drawdown)

Use it before digging through server logs.

## Alerts

Telegram / Discord / Slack notify channels fan out start/stop/pause/safe-mode/crash when bound. They are deployment-wide and admin-only: Settings → Account shows the Discord / Slack webhook card to admins. Per-user channels live under Settings → Resources (messaging).

## Useful smoke curls

```bash
# after login JWT
curl -s -H "Authorization: Bearer $TOKEN" \
  http://127.0.0.1:8080/api/backup/export | jq .exported_at,.include_secrets

curl -s -H "Authorization: Bearer $TOKEN" \
  -H 'Content-Type: application/json' \
  -d '{"ai_model_id":"","exchange_id":""}' \
  http://127.0.0.1:8080/api/launch/preflight | jq .
```

See also: [WEB_API.md](./WEB_API.md), [LAUNCH_CHECKLIST.md](./LAUNCH_CHECKLIST.md).
