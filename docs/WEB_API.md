# Strand Web Console API

Web (`strand-web`) talks to the Go server under **`/api/*`**.  
The CLI/operator surface remains at **`/api/v1/*`**.

## Ready for the main path

| Area | Endpoints |
|------|-----------|
| Bootstrap | `GET /api/config`, `GET /api/crypto/config`, `GET /api/crypto/public-key` (RSA-OAEP; `PUT /models` and `POST/PUT /exchanges` accept the encrypted envelope or plain JSON) |
| Health | `GET /api/health` (public, no JWT) |
| Auth | `POST /api/register`, `/login`, `/admin-login`, `/logout`, `/password/forgot`, `/password/reset`, `PUT /api/user/password`, `GET /api/me` → `{user_id, is_admin}`. CLI: `strand register --email … --password …`, `strand reset-password --email … [--password …]` |
| Traders | `GET /my-traders` (`GET /traders` is the same list on self-host), `POST /traders`, `PUT /traders/:id` (partial), `DELETE /traders/:id`, `POST /traders/:id/start` · `/stop` · `/pause` · `/resume`, `PUT /traders/:id/competition` (leaderboard opt-in / alias), `PUT /traders/:id/prompt`, `GET /traders/:id/config` (alias `/public-config`, owner only), `GET /traders/:id/grid-risk` (grid leverage / position / box / breakout snapshot), `POST /traders/:id/close-position` (`{symbol, side}` market-close + verify flat), `PUT /traders/:id/runtime` (any of `scan_interval_minutes`, `btc_eth_leverage`, `altcoin_leverage`, `max_positions`, `max_margin_usage` (0–1, or percent), `btc_eth_position_ratio`, `altcoin_position_ratio`, `min_confidence`, `min_risk_reward_ratio`, `daily_loss_limit_pct`, `max_drawdown_pct`; clamped, written to the bound strategy and hot-reloaded on every loaded trader sharing it; returns `applied_live`, `is_running`, `shared_traders[]`, `risk_control`); config includes strategy leverage + hard-gate limits |
| Leaderboard | Public `GET /competition`, `/top-traders` (PnL %, positions, margin % only), `GET /competition/rules`; `PUT /competition/rules` **admin only** (API token / admin login / first registered account) |
| Portfolio (console APIs) | All take optional `?trader_id=` (owner-checked; defaults to the caller's first trader). `GET /status` (incl. `peak_equity` / `day_start_equity` / gate limits / `last_ai_error` / `last_order_error`), `/account`, `/positions`, `/decisions` (`?limit=`, alias `/decisions/latest`), `/statistics`, `/statistics/full` (adds initial balance / PnL), `GET /open-orders?exchange_id=|trader_id=&symbol=`, `/equity-history` (drops duplicate snapshots within 2s when equity and position count match), `POST /equity-history-batch`, `/positions/history`, `GET /positions/replay?trader_id=&position_id=` (hold-window candles with auto interval, `excursion` MFE/MAE/captured, related decision `cycles[]` with full records, `equity[]`) |
| Models / Exchanges | `GET/PUT /models`, `DELETE /models/:id`, `POST /models/test`, `GET /exchanges`, `POST/PUT /exchanges`, `DELETE /exchanges/:id`, `POST /exchanges/test`, `GET /exchanges/account-state`, `GET /exchanges/:id/permissions` (read/trade/withdraw probe; withdraw readable on Binance mainnet only), `GET /supported-models`, `GET /supported-exchanges`, `GET /prompt-templates`, `GET /server-ip` (public egress IP for exchange allowlists) |
| Backup | `GET /backup/export` (`?include_secrets=1`), `POST /backup/import` — secrets export as decrypted plaintext and are re-encrypted at rest on import. See [OPS_RUNBOOK.md](./OPS_RUNBOOK.md) |
| Launch readiness | `POST /launch/preflight`, `GET /traders/:id/preflight` — AI API key + exchange balance + trade-auth (HL agent) checks; grid strategies skip the AI check and, without an AI key, place limit orders from grid levels each cycle; start rejects with `error_key=trader.start.preflight_failed` |
| Risk hard gates | Strategy `risk_control.daily_loss_limit_pct` / `max_drawdown_pct` pause Autopilot (keep positions); Portfolio `POST /traders/:id/pause|resume`; Telegram alerts on pause / safe mode / trading blocked / crash |
| Strategies | `GET/POST /strategies`, `GET/PUT/DELETE /strategies/:id`, `GET /strategies/active`, `GET /strategies/default-config`, `POST /strategies/:id/activate`, `POST /strategies/:id/duplicate`, `POST /strategies/:id/backtest`. `strategy_type=grid_trading` requires `grid_config` (`symbol`, `grid_count` 5–50, `total_investment` > 0, `leverage` 1–20); invalid grid config returns 400 |
| Markets (public) | `GET /chains`, `/symbols`, `/klines`, `/depth`, `/planning/markets`, `/planning/instrument`, `/planning/candles`, `/planning/feed`, `/strategies/default-config` — no JWT; powers guest browsing and `/trade` |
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

## Trade planning (`/trade`)

All routes are per-user. The web Trade page compiles and reviews plans; its live submit button is intentionally off (Autopilot is the live path). The server endpoints still exist for CLI/API use and are guarded by plan hash plus "no running Autopilot on this exchange".

| Endpoint | Behavior |
|----------|----------|
| `GET /planning/state` · `/conversations` | Current plans, approvals, live views; chat history |
| `GET/PUT /planning/preferences` | `{text}` free-form planning preferences (≤1600 chars) fed to the planner; held in memory, so they reset on server restart |
| `GET /planning/markets?venue=` · `/ai500` · `/instrument?venue=&symbol=` · `/candles` | Market catalog, AI500 list, instrument rules (tick/lot/min notional + mark price), candles |
| `GET /planning/feed` | SSE stream; currently only keepalive comments (placeholder for live plan events) |
| `GET /planning/account?exchange_id=` | Balance + positions for the chosen account |
| `POST /planning/chat` | AI planning conversation turn |
| `POST /planning/compile` | `{exchange_id, venue, symbol, idea, constraints, auto_size}` → hashed plan |
| `POST /planning/approve` | `{plan_id, hash, confirmed, exchange_id}` → approval record |
| `POST /planning/execute` · `/check-status` · `/stop` · `/reconcile` | Live lifecycle for an approved plan (`{id, hash}`) |
| `POST /planning/close-position` | `{exchange_id, request_id, symbol, side, quantity}` idempotent market close |
| `GET/POST /planning/entry-plugins` · `/data-plugins`, `GET /planning/plugin-data` | Plan entry/data plugins and their data |

## Messaging channels & resources

Per-user (scoped by `user_id`):

| Endpoint | Behavior |
|----------|----------|
| `GET /messaging/supported` | Platform schemas + agent types |
| `GET/PUT /messaging/workspace` | Agent type / model / workdir / language for chat bridges |
| `GET/POST /messaging/channels`, `PUT/DELETE /messaging/channels/:id` | Chat + alert channels (credentials masked on read); `POST /messaging/reload` restarts bridges |
| `GET /resources` | Health overview of models / agents / platforms / exchanges |
| `GET/PUT /resources/defaults` | Scene defaults (`default_model_id`, `default_agent_id`, `default_exchange_id`, `alert_platform_ids[]`) |
| `PUT /resources/usage-budget` | `{ai_budget_usd}` |
| `POST /resources/:kind/:id/test`, `GET /resources/:kind/:id/detail`, `POST /resources/:kind/:id/reveal` (`{field}`; secret fields only) | Per-resource test / masked detail / reveal |
| `PUT /resources/agent/:id/enabled` | `{enabled}` for known agents |

Operator API (`/api/v1`, `Authorization: Bearer <api token>`): `GET /health`, `/status`, `/agents`, `/platforms`, `/traders`, `/traders/:id`, `POST /traders/:id/start|stop`.

## Telegram console bot

Admin only — one bot per deployment, and it receives every trader's alerts.

| Endpoint | Behavior |
|----------|----------|
| `GET /telegram` | Masked token + bind status（Settings 账户页管理员卡片） |
| `POST /telegram` | Save bot token; starts long-poll binder |
| `DELETE /telegram/binding` | Clear chat binding |
| `POST /telegram/model` | Preferred model id for future replies |

After saving a token, open the bot in Telegram and send `/start` to bind. Bound chats receive Autopilot start/stop alerts. Commands: `/status`, `/help`, `/unbind`.

## AI models (BYOK)

AI models are bring-your-own-key only: DeepSeek, OpenAI, Claude, Qwen, Gemini, Grok, Kimi, MiniMax. Configure them via `PUT /api/models`; provider billing is direct. Beginner onboarding links to **Settings → Models** to add an API key. Launch preflight `ai_model` fails until an enabled model has an API key, except for `grid_trading` strategies which skip the AI check.

## M5 extras (shipped)

| Area | Endpoints / UI |
|------|----------------|
| Chat sessions | `GET/POST /api/chat/sessions` (list rows add `message_count`, `preview`, `context_symbol`, `context_exchange`), `GET/PUT/DELETE /api/chat/sessions/:id` (PUT takes `title` and/or `model_id`); stream accepts `session_id`, stores the user turn first, then context/tool rows and the (possibly partial) answer |
| Chat market context | `POST /chat/stream` and `/chat/completions` accept `market_context: {symbol, exchange, interval}`; the server fetches 96 bars, adds an indicator summary to the prompt, and streams SSE `context` (`symbol`, `exchange`, `interval`, `summary`, `candles`, `announce`) or `context_error`; completions return `market_context` / `market_context_error` |
| Discord / Slack | `GET/POST/DELETE /api/notify/:type`, `DELETE /api/notify/:type/binding` (**admin only**: channels are deployment-wide) + **runtime alert fan-out** (webhook or bot+channel) aligned with Telegram |
| Trader update | `PUT /api/traders/:id` is a partial update: `trading_symbols`, `custom_prompt`, `override_base_prompt`, `system_prompt_template`, `use_ai500`, `use_oi_top` change only when the key is present |
| Trader list extras | `GET /api/traders` items may include `last_exit_action` (`close_long`/`close_short`), `last_exit_symbol`, `last_exit_reason` (AI reasoning), `last_exit_at`; status maps also carry `last_order_error_code/hint`, `last_ai_error_code/hint`, `trading_error_code/hint` |
| Strategy backtest | `POST /api/strategies/:id/backtest` — body `symbols[]` (≤5, default strategy coins), `exchange`, `interval`, `lookback_bars` (120–1000), `initial_balance`, `fee_bps`, `slippage_bps`, optional `mode` (`rule` default / `ai`) and `trader_id` (required when `mode=ai`); shared-account replay with leverage, sizing, margin cap, max positions, fees, slippage, daily-loss and drawdown gates. Rule mode uses EMA/RSI entries (`method: strategy_rule_replay`). AI mode replays stored successful decisions (`method: ai_decision_replay`) and returns `decision_cycles`. Both return `stats`, `per_symbol`, `benchmark_pct`, `exposure_pct`, `fees_total`, `trade_log`, `gate_events`, `assumptions`, `equity_curve` |
| Competition rules | `GET/PUT /api/competition/rules`; scoring: `pnl_pct` \| `normalized_initial` \| **`window_equity`** |
| Chart-to-order | Portfolio panel → Autopilot seed **or** Trade `compile=1` plan path |
| Trade watchlist | Local prefs (`strand.frontier.prefs.v1`) + star filter on Markets · route `/trade` |
| Console routes | `/markets` · `/trade` · `/portfolio` · `/autopilot` · `/strategy` · `/leaderboard` · `/chat` · `/help` · `/settings` (legacy `/frontier` `/dashboard` `/traders` `/competition` `/faq` `/data` redirect; the standalone Data page is retired — market data lives on `/markets`, server IP + allowlist steps live in Settings → Account) |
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
