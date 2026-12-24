# Strand Web Console API

Web (`strand-web`) talks to the Go server under **`/api/*`**.  
The CLI/operator surface remains at **`/api/v1/*`**.

## Ready for the main path

| Area | Endpoints |
|------|-----------|
| Bootstrap | `GET /api/config`, `GET /api/crypto/config`, `GET /api/crypto/public-key` (RSA-OAEP; `PUT /models` and `POST/PUT /exchanges` accept the encrypted envelope or plain JSON) |
| Auth | `POST /api/register`, `/login`, `/admin-login`, `/logout`, `/password/forgot`, `/password/reset`, `PUT /api/user/password`. CLI: `strand register --email … --password …`, `strand reset-password --email … [--password …]` |
| Traders | `GET /my-traders`, CRUD `/traders`, `start`/`stop`/`pause`/`resume`, `POST /traders/:id/close-position` (`{symbol, side}` market-close + verify flat), `PUT /traders/:id/runtime` (any of `scan_interval_minutes`, `btc_eth_leverage`, `altcoin_leverage`, `max_positions`, `max_margin_usage` (0–1, or percent), `btc_eth_position_ratio`, `altcoin_position_ratio`, `min_confidence`, `min_risk_reward_ratio`, `daily_loss_limit_pct`, `max_drawdown_pct`; clamped, written to the bound strategy and hot-reloaded on every loaded trader sharing it; returns `applied_live`, `is_running`, `shared_traders[]`, `risk_control`), `GET /traders/:id/config` (strategy lev + hard-gate limits), `competition`, `prompt` |
| Leaderboard | Public `GET /competition`, `/top-traders` (PnL %, positions, margin % only), `GET /competition/rules`; `PUT /competition/rules` **admin only** (API token / admin login / first registered account) |
| Portfolio (console APIs) | `GET /status` (incl. `peak_equity` / `day_start_equity` / gate limits / `last_ai_error` / `last_order_error`), `/account`, `/positions`, `/decisions`, `/statistics`, `/equity-history`, `POST /equity-history-batch`, `/positions/history`, `GET /positions/replay?trader_id=&position_id=` (hold-window candles with auto interval, `excursion` MFE/MAE/captured, related decision `cycles[]` with full records, `equity[]`) |
| Models / Exchanges | `GET/PUT /models`, `POST /models/test`, `GET/POST/PUT/DELETE /exchanges`, `POST /exchanges/test`, `GET /exchanges/account-state`, supported lists |
| Backup | `GET /backup/export` (`?include_secrets=1`), `POST /backup/import` — see [OPS_RUNBOOK.md](./OPS_RUNBOOK.md) |
| Launch readiness | `POST /launch/preflight`, `GET /traders/:id/preflight` — AI API key + exchange balance + trade-auth (HL agent) checks; start rejects with `error_key=trader.start.preflight_failed` |
| Risk hard gates | Strategy `risk_control.daily_loss_limit_pct` / `max_drawdown_pct` pause Autopilot (keep positions); Portfolio `POST /traders/:id/pause|resume`; Telegram alerts on pause / safe mode / trading blocked / crash |
| Strategies | full CRUD + `active` / `activate` / `duplicate` / `default-config` |
| Markets (public) | `GET /chains`, `/symbols`, `/klines` — no JWT; powers `/markets` page |
| AI Chat | `GET /chat/tools`, `POST /chat/tools/test`, `POST /chat/completions`, `POST /chat/stream` |

## Multi-chain / venues

Supported exchange catalog includes Hyperliquid, Binance, Bybit, OKX, Gate, Bitget, KuCoin, Lighter, Aster.  
`GET /api/chains` returns chain/venue metadata (Hyperliquid, Base, Ethereum, CEX venues) plus sample coins (crypto majors + HIP-3).

## AI Market Chat

- Page: `/chat`
- Stream protocol: SSE frames `data: {"type":"...","data":{...}}`
  - `start` · `tool_start` · `tool_result` · `delta` · `error` · `done`
- Tools (read-only): `list_supported_chains`, `list_markets`, `get_klines`, `get_account_snapshot`, `market_brief`
- Manual tool test: `POST /api/chat/tools/test` with `{ "name", "args" }`
- Unit tests: `go test ./internal/api/ -run 'Chat|Normalize|CoinCategory|Arg|Tool'`

## Wallet / Hyperliquid

| Endpoint | Behavior |
|----------|----------|
| `POST /wallet/generate` | Create EVM keypair (Hyperliquid agent wallet) |
| `GET /hyperliquid/connect-config` | Strand builder fee config |
| `GET /hyperliquid/account` | Live clearinghouse + spot USDC |
| `GET /hyperliquid/agent` | Agent list + builder fee approval |
| `POST /hyperliquid/submit-exchange` | Proxies signed exchange actions |

FE must send `Authorization: Bearer <jwt>` on all wallet calls.
Preflight exchange checks include `exchange_id` / `exchange_type`. UI maps HL failures to `?setup=hyperliquid` (or `hyperliquid-funds`), and CEX failures to `?setup=exchange&exchange_id=…` (credentials + server IP whitelist). Autopilot launch prefers a ready Hyperliquid account, otherwise the first enabled CEX with credentials.

## Telegram console bot

| Endpoint | Behavior |
|----------|----------|
| `GET /telegram` | Masked token + bind status |
| `POST /telegram` | Save bot token; starts long-poll binder |
| `DELETE /telegram/binding` | Clear chat binding |
| `POST /telegram/model` | Preferred model id for future replies |

After saving a token, open the bot in Telegram and send `/start` to bind. Bound chats receive Autopilot start/stop alerts. Commands: `/status`, `/help`, `/unbind`.

## AI models (BYOK)

AI models are bring-your-own-key only: DeepSeek, OpenAI, Claude, Qwen, Gemini, Grok, Kimi, MiniMax. Configure them via `PUT /api/models`; provider billing is direct. Beginner onboarding links to **Settings → Models** to add an API key. Launch preflight `ai_model` fails until an enabled model has an API key.

## M5 extras (shipped)

| Area | Endpoints / UI |
|------|----------------|
| Chat sessions | `GET/POST /api/chat/sessions` (list rows add `message_count`, `preview`, `context_symbol`, `context_exchange`), `GET/PUT/DELETE /api/chat/sessions/:id` (PUT takes `title` and/or `model_id`); stream accepts `session_id`, stores the user turn first, then context/tool rows and the (possibly partial) answer |
| Chat market context | `POST /chat/stream` and `/chat/completions` accept `market_context: {symbol, exchange, interval}`; the server fetches 96 bars, adds an indicator summary to the prompt, and streams SSE `context` (`symbol`, `exchange`, `interval`, `summary`, `candles`, `announce`) or `context_error`; completions return `market_context` / `market_context_error` |
| Discord / Slack | `GET/POST/DELETE /api/notify/:type` + **runtime alert fan-out** (webhook or bot+channel) aligned with Telegram |
| Strategy backtest | `POST /api/strategies/:id/backtest` — body `symbols[]` (≤5, default strategy coins), `exchange`, `interval`, `lookback_bars` (120–1000), `initial_balance`, `fee_bps`, `slippage_bps`; shared-account rule replay (`method: strategy_rule_replay`) with leverage, sizing, margin cap, max positions, ATR stop + reward:risk target, fees, slippage, daily-loss and drawdown gates; returns `stats`, `per_symbol`, `benchmark_pct`, `exposure_pct`, `fees_total`, `trade_log`, `gate_events`, `assumptions`, `equity_curve` |
| Competition rules | `GET/PUT /api/competition/rules`; scoring: `pnl_pct` \| `normalized_initial` \| **`window_equity`** |
| Chart-to-order | Portfolio panel → Autopilot seed **or** Trade `compile=1` plan path |
| Trade watchlist | Local prefs (`strand.frontier.prefs.v1`) + star filter on Markets · route `/trade` |
| Console routes | `/markets` · `/trade` · `/portfolio` · `/autopilot` · `/strategy` · `/leaderboard` · `/chat` · `/help` · `/settings` (legacy `/frontier` `/dashboard` `/traders` `/competition` `/faq` redirect) |
| Chat sessions | rename / search (`?q=`), tool turns persisted (`role=tool`) |
| Chat inline chart | `get_klines` tool_result renders `ChatKlineSpark` |
| Risk events | `GET /api/risk-events?strategy_id=&trader_id=&limit=` → `{events:[{id,trader_id,trader_name,strategy_id,kind,reason,created_at}]}` newest first (limit ≤500, default 100). `kind`: `hard_gate` · `manual_pause` · `safe_mode` · `trading_block` · `resume` · `safe_mode_clear`. `strategy_id` alone also matches traders currently bound to that strategy |
| Error attribution | `POST /exchanges/test`, `POST /models/test`, `POST /traders/:id/start` failures add `error_code` + English `hint`; preflight checks add `hint`; `GET /my-traders` rows add `last_runtime_error_code` / `_hint` / `_source` (`ai`\|`exchange`). Codes: `invalid_credentials` · `invalid_key_or_ip` · `ip_not_allowed` · `permission_denied` · `insufficient_margin` · `rate_limited` · `clock_skew` · `network` · `timeout` · `testnet_mismatch` · `agent_not_approved` · `ai_quota` · `ai_model_not_found` · `unavailable` |
| Model defaults | `GET /supported-models` rows include `default_base_url` / `default_model` (from `mcp.ResolveEndpoint`) |
| BYOK usage | Resources shows recorded AI spend (`usage.spend`), optional Strand budget remaining (`usage.quota`), and provider wallet balances when published (`usage.balances`). `PUT /resources/usage-budget` `{ai_budget_usd}` sets the cap. Gemini / OpenAI / Claude keys do not publish remaining quota |
| Live checklist | [LAUNCH_CHECKLIST.md](./LAUNCH_CHECKLIST.md) |

## Local verify

```bash
# terminal 1
strand start   # listens :8080 by default

# terminal 2
pnpm --dir web run dev   # :3000, proxies /api → :8080

# main-path API smoke
go test ./internal/api/ -count=1 -run MainPath

# tool smoke (after login token)
curl -s -H "Authorization: Bearer $TOKEN" http://127.0.0.1:8080/api/chat/tools
curl -s -H "Authorization: Bearer $TOKEN" -H 'Content-Type: application/json' \
  -d '{"name":"list_supported_chains","args":{}}' \
  http://127.0.0.1:8080/api/chat/tools/test
```

Flow: open `/` → Setup/register → Settings / Autopilot enable AI model → `/chat` → ask market questions → `/autopilot` → `/portfolio`.
