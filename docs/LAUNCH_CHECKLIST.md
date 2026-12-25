# Strand live launch checklist

Use this before giving Strand to someone else (or before your own first live run).
Each item maps to console APIs / UI already in the main path.

## 1. AI model (your own API key)

- [ ] Open **Autopilot → Connections** (or **Settings → Models**) and add a provider (DeepSeek, OpenAI, Claude, Qwen, Gemini, Grok, Kimi or MiniMax) with your own API key
- [ ] Enable the model; `POST /api/launch/preflight` shows `ai_model` green
- [ ] Optional smoke: `POST /api/models/test` for that model row
- [ ] Autopilot decision records show a closed `<decision>` JSON block (thinking models need the 8192-token completion budget; a truncated reply is retried)

## 2. Hyperliquid (wallet authorize)

- [ ] Connect wallet in Autopilot / Hyperliquid setup (approve Agent + builder fee)
- [ ] Deposit trading USDC on Arbitrum into Hyperliquid (≥ **$12** recommended)
- [ ] `POST /api/launch/preflight` shows `exchange_account` + `exchange_trade_auth` green
- [ ] Failures deep-link to **Settings → Resources** (credentials) or the Autopilot panel (`hyperliquid-funds`)

## 3. Binance / other CEX

- [ ] Add API key with **futures trade** permission (no withdrawal)
- [ ] Whitelist Strand server IP (`GET /api/server-ip`)
- [ ] `POST /api/exchanges/test` succeeds; account-state shows equity
- [ ] Preflight annotates checks with `exchange_id` / `exchange_type`

## 3b. Testnet rehearsal (no real funds)

Run sections 4–5 on a test environment first:

| Venue | Where to get keys / funds | In Strand |
|---|---|---|
| Binance | [testnet.binancefuture.com](https://testnet.binancefuture.com) — API key + test USDT | Exchange → Network **Testnet** |
| Bybit | [testnet.bybit.com](https://testnet.bybit.com) — API key + test USDT | Network **Testnet** |
| OKX | OKX → Demo Trading → create a demo API key | Network **Testnet** (sends `x-simulated-trading: 1`) |
| Hyperliquid | app.hyperliquid-testnet.xyz | Testnet wallet flow |

- [ ] Testnet keys pass `POST /api/exchanges/test`; mainnet keys on a Testnet account fail (wrong environment)
- [ ] Gate / Bitget / KuCoin / Aster / Lighter / Indodax have no Testnet toggle; an old account still marked Testnet is rejected with `trader.load.testnet_unsupported`
- [ ] Autopilot reads public candles from the same network as the account (Binance / Bybit / Hyperliquid testnet; OKX demo still uses mainnet public candles)
- [ ] Binance testnet Autopilot reads open interest and funding from `testnet.binancefuture.com`, so the OI liquidity filter can run

## 4. Strategy & risk gates

- [ ] Activate a strategy on **Strategy**
- [ ] Set daily loss / max drawdown hard gates (saved on next scan)
- [ ] Autopilot launch panel **Safety rails** card shows the same limits
- [ ] Optional: run **Backtest** on the strategy page (rule replay)

## 5. Start Autopilot

- [ ] AutopilotLaunchPanel steps 1–3 green → Start
- [ ] **Portfolio** shows equity curve, decisions, pause/resume
- [ ] **Portfolio → Risk radar** shows Safe Mode `Armed`, day-loss and drawdown gates
- [ ] Close one small position from **Portfolio** (row close button) → position flat on the venue, no leftover SL/TP orders
- [ ] Telegram bound (`/start`) receives pause / safe-mode alerts

## 5b. Security (before sharing the instance)

- [ ] Serve over HTTPS; `GET /api/crypto/config` → `transport_encryption: true`
- [ ] Back up `~/.strand/data_key` (or your `DATA_ENCRYPTION_KEY`) with `data.db` — without it stored API keys / private keys cannot be decrypted
- [ ] `sqlite3 ~/.strand/data.db "select substr(api_key,1,7) from exchanges where api_key<>''"` shows only `ENC:v1:`
- [ ] Back up `~/.strand/transport_rsa.pem` with the database (new key = clients just refetch it)
- [ ] Set `STRAND_API_TOKEN`; admin login only accepts that token (or an admin password hash)
- [ ] `PUT /api/competition/rules` as a non-owner account → `403`
- [ ] `GET /api/competition` shows PnL % only (no equity / PnL $ / prompts)

## 6. Optional channels

- [ ] **Chat** → Discord bot token saved (`/api/notify/discord`)
- [ ] **Chat** → Slack webhook saved (`/api/notify/slack`)

## Quick API smoke

```bash
# after login JWT
curl -s -H "Authorization: Bearer $TOKEN" \
  -H 'Content-Type: application/json' \
  -d '{"ai_model_id":"","exchange_id":""}' \
  http://127.0.0.1:8080/api/launch/preflight | jq .
```

Automated main path (no live funds): `go test ./internal/api -run E2E`.

## Sign-off record

| Field | Value |
|---|---|
| Date | 2026-12-24 (testnet rehearsal) |
| Operator | you@example.com |
| Venue / account | Hyperliquid ☐ · Binance ☑ · network: testnet ☑ / mainnet ☐ (`testnet`, 5,000.00 USDT) |
| AI model | Gemini (`gemini-3.6-flash`) |
| Strategy + gates | Strand Claw402 Auto Strategy · daily loss 10% · drawdown 25% · leverage 10× |
| First decision at | 2026-12-24 01:41:15 (cycle #1, 27.77s, SafeFallback wait — 0 positions) |
| Test order (symbol / size / fill) | BTCUSDT long 0.002 @ 46,946.60 (order `28745953014`, trade `573090521`) |
| Manual close from Portfolio | ok ☑ (row `close` → confirm → `0 open`, verified flat on Binance testnet) |
| Pause → Resume | ok ☑ (SAFE MODE: `Armed` → `Paused` → `Armed`) |
| Result | testnet rehearsal pass ☑ · mainnet sign-off pending (also verify 1 real fill + manual close) |

See also: [WEB_API.md](./WEB_API.md), [OPS_RUNBOOK.md](./OPS_RUNBOOK.md).
