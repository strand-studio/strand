# Strand 功能状态清单（对照实现）

> 对照日期：2026-12-26（本轮更新：控制台 Telegram 设置页、网格可无 AI 启动、AI 决策回放、Trade 只规划）  
> 依据：`web/src/router/paths.ts`、`internal/api/router.go`、控制台页面与相关 handler。  
> 图例：✅ 可用 · 🔶 部分可用 / 体验或链路不全 · ❌ 未做或表面有、实质不可用 · 🐛 标为完成但实现有缺陷

**路径对照（旧清单 → 现行顶栏）**

| 旧称呼 | 现行路径 | 顶栏名 |
|--------|----------|--------|
| `/frontier` | `/trade` | Trade |
| `/traders` | `/autopilot` | Autopilot |
| `/dashboard` | `/portfolio` | Portfolio |
| `/competition` | `/leaderboard` | Leaderboard |
| `/data` · `/markets` | `/trade` | Trade |
| `/faq` | `/help` | Help |

---

## 管理总览

| 桶 | 含义 | 建议动作 |
|----|------|----------|
| **A. 已完成** | 主路径可用，可对外讲 | 维护回归 |
| **B. 部分完成** | 有 UI/API，但缺半边、体验差或未验实盘 | 排期补齐 |
| **C. 表面有 / 实质坏** | 文档或页面在，链路断或硬编码关闭 | **优先修** |
| **D. 未做 / 刻意不做** | 缺口或产品边界 | 排期或写清不做理由 |
| **E. 清单遗漏的大块** | 你表里几乎没记、代码里已有 | 纳入版本管理 |

---

# A. 已完成（主路径可用）

## A1. 基础平台

| # | 功能点 | 证据要点 |
|---|--------|----------|
| 1.1 | Setup（管理员/首用户） | `/setup` + 后端 bootstrap |
| 1.2 | 注册 / 登录 / 登出 / JWT | `/api/register` `/login` `/logout`；登录页可注册，CLI `strand register` |
| 1.3 | 重置密码 | `/reset-password` + `POST /api/password/forgot` / `reset`；CLI `strand reset-password` |
| 1.5 | 传输加密 WebCrypto/RSA | `GET /api/crypto/public-key`；`PUT /models`、`POST/PUT /exchanges` 服务端解 RSA-OAEP+AES-GCM 信封；密钥 `~/.strand/transport_rsa.pem`；`api.transport_encryption=false` 可关 |
| 1.11 | 管理员边界 | 管理员 = API Token / admin 登录 / 最早注册账户；`/admin-login` 只认 token 或管理员密码哈希 |
| 1.6 | 统一顶栏 + 顶距 | `HeaderBar` 紧凑顶栏（Trade 优先、无 Markets）+ 市场搜索 + `WEB_TOP_NAV.md` |
| 1.7 | 落地页 / FAQ→Help / Pricing | `/` `/help` `/pricing` |
| 1.9 | 全局错误 / 401 不误清登录态 | httpClient 行为 |
| 1.10 | 健康检查 / config bootstrap | `/api/health` `/api/config` |

## A2. AI 连接

| # | 功能点 | 证据要点 |
|---|--------|----------|
| 2.1 | 模型目录（BYOK 主流服务商） | `/api/supported-models` + Resources |
| 2.2 | 添加/编辑/删除 AI 模型 | `/api/models` CRUD |
| 2.3 | BYOK：自带 API Key（DeepSeek / OpenAI / Claude / Qwen / Gemini / Grok / Kimi / MiniMax） | `/api/models` + Resources |
| 2.4 | 确认前连通性测试，失败不落库 | `POST /api/models/test` |
| 2.5 | `has_api_key` 回显 | 列表脱敏字段 |

## A3. 交易所连接

| # | 功能点 | 证据要点 |
|---|--------|----------|
| 3.1 | CEX 目录 | `/api/supported-exchanges` |
| 3.2 | CEX Key CRUD | exchanges create/update/delete |
| 3.3 | 确认前测连通 | `POST /api/exchanges/test` |
| 3.4 | Hyperliquid：钱包授权 + Agent + Builder Fee | connect-config / agent / submit；**仍建议再实盘验** |
| 3.6 | Exchange account-state 聚合 | `GET /api/exchanges/account-state` **已实探余额**（原清单标「软桩」过时） |
| 3.9 | 交易所权限探测 | 单次测试与 Resources 对照表都返回读取 / 交易 / 提现。Binance 正式网可读 apiRestrictions |

## A4. Chat / Trade / Autopilot 主路径

| # | 功能点 | 证据要点 |
|---|--------|----------|
| 4.1–4.5 | SSE Chat、绑 AI、只读工具、工具测试、引导卡 | `/chat` + chat APIs |
| Trade 市场切换 | 多所行情、K 线、订单簿、右侧下单栏、币对搜索 | `/trade?venue=&symbol=`；旧 `/markets` 重定向 |
| 6.1–6.4 | Trader CRUD / 启停 / Prompt / 竞赛可见 | traders APIs + Autopilot UI |
| 6.5–6.6 | Launch / Trader preflight | `POST /launch/preflight`、`GET /traders/:id/preflight` + LaunchPanel（原「软桩」过时） |
| 7.1–7.3 | Portfolio 账户/持仓/决策、统计、切换 | TerminalDashboard |
| 8.1 | 策略 CRUD / 激活 / 复制 / 默认配置 | strategies APIs + Studio |
| 9.1 | 排行榜数据 | `/api/competition` 公开 |

## A4b. Chat 上下文 / 回测 / Portfolio 可观测（2026-12-24 补齐）

| # | 功能点 | 证据要点 |
|---|--------|----------|
| 4.8 | Chat 多会话 | 会话按今天/昨天/更早分组，显示消息数、末条预览、上下文标的；✎ 重命名（Esc 取消）、× 删除（二次确认）；Stop 中断流式回复；切换模型写回会话（`PUT /chat/sessions/:id` 支持 `title` / `model_id`）；用户提问先落库，中断或报错时保留问题与已生成部分 |
| 4.10 | K 线注入对话 | Trade / Chat 带 `symbol/exchange/interval`；每轮请求携带 `market_context`，后端拉 96 根 K 线算出 EMA20/50、RSI14、ATR14、区间位置、量比等写入提示词，并以 SSE `context` 事件推送上下文卡（指标 + 走势图）；15m/1h/4h/1d 可切换、可解除；同一焦点每会话只存一张卡，恢复会话时一并还原 |
| 8.3 | 策略规则回放回测 | `POST /strategies/:id/backtest` 改为整账户逐 K 回放：杠杆、单仓比例、保证金上限、最大持仓、ATR 止损 + 策略盈亏比止盈、手续费、滑点、日亏与回撤硬闸；多标的共用账户（最多 5 个），输出收益、基准、超额、胜率、盈亏因子、最大回撤、敞口、逐笔成交、硬闸触发记录；默认入场信号仍是 EMA 交叉 + RSI 过滤 |
| P2 | AI 信号历史回放 | Strategy 回测可选「AI 决策回放」：按 Autopilot 已保存的成功决策开平仓，沿用决策止损止盈（缺省回退 ATR）；`mode=ai` + `trader_id` |
| 7.5 | 历史仓位回放 | Portfolio「最近平仓」与「完整平仓历史」每行 ▶ 打开回放：持仓期 K 线（自动选 5m–1d）、开/平/止损/止盈价线、MFE/MAE 及利润捕获率、持仓期间权益、相关 AI 决策周期（可展开完整决策卡）；`GET /positions/replay` |
| 7.6 | 决策详情 | 执行日志每个周期「详情」打开右侧抽屉：账户快照、每个动作的入场/止损/止盈/杠杆/置信度/盈亏比、提示词、思维链、执行日志；←/→ 切换相邻周期，Esc 关闭 |
| 6.8 | 运行中参数热更新 | Portfolio 风控雷达下「运行参数」面板：扫描间隔、BTC/ETH 与山寨杠杆、最大持仓、保证金上限、单仓比例、最低置信度、最低盈亏比、日亏/回撤闸门；改动高亮 + 确认弹窗，写入绑定策略后共用该策略的 Autopilot 一并在下一周期生效（`PUT /traders/:id/runtime`，返回 `applied_live` / `shared_traders`） |

## A4c. 2026-12-25 补齐（本轮）

| # | 功能点 | 证据要点 |
|---|--------|----------|
| 1.4 | Account 改密 | 设置页改密：实时强度条、规则提示（长度、与当前密码不同、两次一致）、新旧密码相同时拦截、各字段显隐切换、成功后清空；仍需提供当前密码 |
| 2.7 | 自定义 Base URL / Model Name | `mcp.ResolveEndpoint` 统一 8 家默认端点（Claude 补齐 `https://api.anthropic.com/v1`）；`GET /supported-models` 返回 `default_base_url` / `default_model`，前端以服务端为准 |
| 3.7 | 服务器 IP 白名单 checklist | 共享 `IpAllowlistChecklist`：复制 IP → 加入白名单（按交易所给出入口，可勾选）→ 重测；Settings 账户页与交易所表单共用；复制失败有明确提示 |
| 5.5 | 图表一键到计划 | 旧 Markets 详情链到 Trade；实盘提交仍关闭 |
| 5.6 | 自选列表 | Trade 市场选择器保留星标自选（localStorage） |
| 6.9 | 风控触发历史 | 硬闸 / 手动暂停 / Safe Mode / 交易阻断 / 恢复写入 `risk_events`；`GET /risk-events`；Strategy 页「当前状态 + 历史记录」 |
| 6.10 | 启停与测试报错归因 | `error_attribution.go` 14 类原因（密钥失效、Key/IP/权限、IP 未白名单、缺交易权限、保证金不足、限频、时钟偏差、网络、超时、测试网不匹配、AI 额度、模型名不存在）；交易所/模型测试、Preflight、启动失败、运行错误返回 `error_code` + `hint`，前端显示原因与处理（中英） |
| 7.7 | 告警汇总 | Portfolio 顶部汇总 Safe Mode、硬闸、交易受阻、API 错误和停机 |
| 9.3 | 公平性规则（初始资金、时间窗） | 排行榜展示规则；管理员可改初始资金、计分方式和时间窗 |
| 11.2 | 关键路径集成测试 | `go test ./internal/api -run E2E`：注册 → 加密保存模型 → 交易所 → trader → preflight → 平仓路由 → 规则权限 → 管理员登录 |
| 2.6 | Autopilot 策略切换 | Autopilot 列表卡片内联策略下拉（运行中锁定，停止后可切换）；`PUT /api/traders/:id` 改为按字段部分更新，未传的提示词、交易对、AI500/OI 开关不再被清空（原编辑弹窗也受益） |
| 8.2 | Autopilot 列表出场理由 | `GET /api/traders` 从决策记录取最近一次成功的 `close_long` / `close_short`，返回 `last_exit_action` / `last_exit_symbol` / `last_exit_reason`（AI 理由）/ `last_exit_at`；卡片展示「最近出场：BTCUSDT 平多 · 理由」 |

## A4d. 2026-12-25 安全与运维补齐

| # | 功能点 | 证据要点 |
|---|--------|----------|
| S1 | 凭证落盘加密 | 原先 `SetGlobalCryptoService` 从未调用，Key / Secret / 私钥明文入库。现 `store.OpenWithEncryption`：`DATA_ENCRYPTION_KEY` 或自动生成 `<data.dir>/data_key`（0600），AES-256-GCM；启动时把旧明文一次性加密；密钥不匹配拒绝启动。覆盖模型 Key、交易所全部凭证、消息通道凭证、Telegram Token、Discord/Slack Token 与 Webhook |
| S2 | 全局告警通道权限 | `/api/telegram*`、`/api/notify/*` 仅管理员（原先任何登录用户可改，进而收走所有人的告警） |
| S3 | 日志脱敏 | Telegram 轮询错误不再把 Bot Token 写进日志 |
| S4 | 限流防伪造 | `SetTrustedProxies` 仅信任回环 / 内网代理，客户端伪造 `X-Forwarded-For` 无法绕过按 IP 限流 |
| S5 | Compose 默认收口 | API 端口默认只发布到 `127.0.0.1:8080` |
| 11.1 | WEB_API 与路由一致 | 141 条路由逐条核对，补齐 Trade 规划、Messaging、Resources、Portfolio 参数、Telegram/通知权限、`/data` 旧路径说明 |
| 10.1–10.2 | Data 页 / 安全提示 | `/data` 重定向 `/markets` 写入文档；服务器 IP 与白名单步骤统一在 Settings → 账户 |
| 11.4–11.6 | 可观测 / 备份 / 部署 | 归因面板（E5.3）、含密钥导出、OPS_RUNBOOK 生产清单（HTTPS、密钥、备份清单、恢复演练、升级、Postgres 多实例） |

## A4e. 2026-12-25 继续补齐（不依赖真实账户）

| # | 功能点 | 证据要点 |
|---|--------|----------|
| 6.7 | 新手引导闭环 | `/welcome` 与未完成的 `/autopilot` 显示两步引导：先加 AI Key，再绑交易所。点服务商只跳到 Settings，不再提前结束；两步都就绪或用户跳过后才结束 |
| E6.2 | 网格策略可编辑 | Strategy 页「新建网格」；非法 `grid_count` 返回 400。网格启动不再强制 AI Key。没有 AI Key 时，每个周期按网格档位挂买卖限价单，不调用模型。模拟盘支持挂单与成交。Portfolio 通过 `GET /traders/:id/grid-risk` 加载网格风险面板 |
| E6.5 | 备份与落盘加密 | 导出解密、导入再加密，明文不落库 |
| 7.4 | 权益曲线 | 重复快照去重；跨天横轴显示日期。实盘曲线页面未用那个账户打开 |

## A4f. 2026-12-25 模拟盘与权限矩阵

| # | 功能点 | 证据要点 |
|---|--------|----------|
| P1 | 模拟盘（Paper）账户 | 交易所类型 `paper`，无需 API Key。默认起始资金 10000 USDT，账本写入 `paper_books`。成交用 Binance 公开合约价（ticker 失败时回退 1 分钟 K 线），手续费约 0.04%。Mainnet / Testnet 视图都显示。设置页可创建并测试。模拟盘支持限价挂单，网格档位可以真正挂上。AI 策略启动仍需自有模型 Key；网格策略可不带 AI Key 启动，周期按档位挂单 |
| 3.9 | 交易所权限探测矩阵 | `GET /api/exchanges/permissions` 按账户列出读取 / 交易 / 提现；Settings → Resources 展示对照表。模拟账户为可读、可交易、不可提现 |
| E1.6 | Setup wallet（规划侧钱包） | Trade 设置里已嵌入 `HyperliquidWalletConnect`，语言跟随当前界面，不再写死英文 |

## A5. 工程表面（已有、可跟）

| # | 功能点 | 证据要点 |
|---|--------|----------|
| — | CLI：`config init/show`、`start/stop/status`、messaging、resource test | `cmd/strand` |
| — | Docker Compose（api + web） | `docker-compose.yml` |
| — | 产品/运维文档 | `PRODUCT_INTRO` `LAUNCH_CHECKLIST` `OPS_RUNBOOK` `WEB_API` |

---

# B. 部分完成（有代码，未闭环或体验不足）

## B1. 基础 / 配置

| # | 功能点 | 现状 | 缺口 |
|---|--------|------|------|
| 1.8 | 多语言 en/zh/id | 核心导航有 | 错误提示、边缘文案参差 |
| 3.5 | Aster / Lighter 绑定 | 表单内置绑定步骤与官网入口；地址 / 私钥长度 / Index / Signer≠主钱包 / 仅 Mainnet 即时校验，不合规禁用保存；服务端 `credential_format.go` 同规则兜底 | 待用真实 Aster / Lighter 账户实测一次 |
| 3.8 | Testnet / Mainnet | Binance（合约测试网）/ Bybit（api-testnet）/ OKX（模拟交易）/ Hyperliquid 在凭证测试、Preflight、Autopilot、平仓全链路按账户切换；其余所勾测试网即拒绝。Autopilot 读该账户所在网络的公开 K 线（Binance/Bybit/Hyperliquid 测试网；OKX 模拟盘仍用正式网公开行情） | 待用各所测试网 Key 实测一次 |
| 4.6 | Telegram Token 保存与引导 | Settings 账户页管理员卡片：保存 Token、轮询 `/start` 绑定、解绑 | 真 Bot `/start` 仍待用真实 Telegram 签收 |

---

# C. 表面有 / 实质坏（优先修）

| # | 功能点 | 原状态 | 校正 | 问题 |
|---|--------|--------|------|------|
（暂无）

**已修复（2026-12-24）**

| # | 功能点 | 修复 |
|---|--------|------|
| 3.8 | CEX Testnet 开关 | 原先 Binance/Bybit/OKX 勾选测试网后 Autopilot 仍走正式网（真钱）。现按账户切到测试环境；Gate/Bitget/KuCoin/Aster/Lighter/Indodax 勾测试网时测试、Preflight、启动一律拒绝（`trader.CheckTestnet`）；`/api/chains` 中 Lighter 改为仅 mainnet；表单只对支持的所显示切换 |
| 1.5 | 传输加密 | 服务端真正启用并解密（见 A1） |
| — | Portfolio 手动平仓 | 新增 `POST /api/traders/:id/close-position`：校验归属 → 市价全平 → 确认已平 + 清理止盈止损 |
| 9.3 | 竞赛规则 PUT | 仅管理员（`403 auth.admin_only`） |
| 9.2 | Leaderboard 字段 | 公开接口去掉 `total_equity`、`total_pnl`、`system_prompt_template`、窗口权益 |
| — | `/admin-login` | 原先管理员无密码时任意非空密码可登录；现只认 API Token 或管理员密码哈希 |
| 4.3 | Gemini 工具调用 | Gemini（OpenAI 兼容接口）第二轮工具调用报 `missing thought_signature`；`mcp.ToolCall` 现原样回传 `extra_content`，Chat 工具链可完整跑通 |
| — | Autopilot AI 超时 | Gemini 偶发超过 120s 后直接失败且不重试（错误文案是 `context deadline exceeded`，旧重试表只匹配 `timeout`）。现默认 180s，并把 deadline / Client.Timeout 视为可重试 |
| — | Autopilot 回复截断 | Gemini thinking 在默认 2000 completion tokens 下把 `<reasoning>` / `<decision>` 截断，解析器落入 SafeFallback wait。现默认 8192，并把 `finish_reason=length` 与未闭合标签视为可重试的 truncated completion |
| — | Autopilot 重启双循环 | `LoadTradersFromStore` 与 `AutoStartRunningTraders` 各拉起一次 `Run()`。现只由后者恢复；`Run()` 对已在跑的实例直接返回 |
| 3.8 | 测试网行情 | Autopilot 决策与下单校验改读账户所在网络的公开 K 线；Binance 测试网同时读该网 OI 与资金费率，不再打正式网 OI |
| — | 默认风控 | 新策略默认 4 仓、BTC/ETH 5×、山寨 3×、单仓名义 1× / 0.5× 权益、保证金上限 70% |

---

# D. 未做 / 刻意不做

| # | 功能点 | 状态 | 说明 |
|---|--------|------|------|
| 2.8 | BYOK 服务商配额/余额展示 | 🔶 | Resources 显示近 30 日花费、可设月度预算进度与剩余；DeepSeek / Kimi 读取服务商余额。Gemini / OpenAI / Claude 不公开剩余配额 |
| 4.7 | Telegram `/start` 真绑定 + 双向消息（控制台 Bot） | 🔶 | 设置页已能保存 Token 并等待 `/start`；真绑定待签收。Bot 只处理 `/start` `/status` `/help` `/unbind`，非命令消息忽略 |
| 4.9 | Chat 工具写下单 | ❌ | **刻意只读**；实盘下单走 Autopilot |
| 11.3 | 实盘 checklist 执行闭环 | 🔶 | `LAUNCH_CHECKLIST.md` 新增安全项与签收记录表；**待用真实账户签收** |
| P2 | AI 信号历史回放 | ✅ | 回测可切换规则回放 / AI 决策回放；无历史决策时返回明确错误 |

### Portfolio 历史（原标软桩，校正）

| # | 功能点 | 校正 | 说明 |
|---|--------|------|------|
| 7.4 | 权益曲线 | 🔶 | 无 Autopilot 时 Portfolio 显示「还没有自动驾驶」。`/equity-history` 丢掉 2 秒内的重复点，跨天横轴带日期。本机测试网实例库里已有空仓和持仓快照，但该曲线属于另一个账户，本轮没有在页面上打开 |
---

# E. 清单遗漏的大块（建议立刻纳入管理）

以下在代码/顶栏已是一等公民，原表几乎未覆盖：

## E1. Trade（原 Frontier / Planning）— `/trade`

| # | 功能点 | 状态 |
|---|--------|------|
| E1.1 | 人机共策：compile / 对比 / 复核 | ✅ 主路径 |
| E1.1b | Trade 页实盘提交（approve + execute） | 🔒 **刻意关闭**（2026-12-24 决定）：页面文案为「仅规划，实盘走 Autopilot」；后端 `/planning/approve`、`/execute` 路由保留 |
| E1.2 | 市价 / 限价 / Ladder / TWAP 计划对比 | ✅ 不足两个可对比计划时按钮禁用并提示先一起编译 |
| E1.3 | Planning chat（SSE）与会话偏好 | ✅ 无模型时提示去 Settings 添加；Trade 页保持只复核 |
| E1.4 | 账户/行情/插件（entry/data plugins、AI500） | ✅ 插件列表为空时给出明确说明 |
| E1.5 | Live 平仓 `/planning/close-position` | ✅（Portfolio 走 `/traders/:id/close-position`） |
| E1.6 | Setup wallet（规划侧钱包） | ✅ Trade 设置嵌入 Hyperliquid 钱包连接，并跟随界面语言 |

## E2. 市场浏览已并入 Trade — `/trade`

| # | 功能点 | 状态 |
|---|--------|------|
| E2.1 | 多所 USDT 永续与币对切换 | ✅ Trade 顶栏切换交易所 / 币对；顶栏搜索直达 |
| E2.2 | K 线与订单簿 | ✅ Trade 图 + `GET /api/depth` |
| E2.3 | 旧 Markets 深链 | ✅ `/markets` 与 `/markets/:ex/:sym` 重定向到 Trade |

## E3. Messaging & 通知

| # | 功能点 | 状态 |
|---|--------|------|
| E3.1 | Messaging 多平台绑定（TG/飞书/钉钉/企微/微信/…） | ✅ 绑定后探测连通；非 TG/Discord/Slack 开启告警时提示当前推送通道 |
| E3.2 | Conversation Agent（Claude Code / Codex / …） | ✅ 确认保存前探测，失败原因留在面板上 |
| E3.3 | Notify：Discord / Slack 告警通道 | ✅ 设置页 `NotifyChannelsCard`（保存 / 清除 Webhook、状态展示）；通道为全部署共享，`/api/notify/*` 已改为仅管理员可用，卡片也只对管理员显示 |
| E3.4 | 控制台 Telegram `/status` 运维行 | 🔶 后端 ops 行有，Bot 绑定未闭环 |

## E4. Resources Hub — `/settings?tab=resources`

| # | 功能点 | 状态 |
|---|--------|------|
| E4.1 | 模型 / 交易所 / Agent / 通道健康总览 | ✅ |
| E4.2 | 单资源 test、场景默认值 | ✅ |
| E4.3 | AI 用量进度 / 剩余 | ✅ 月度预算进度条 + 剩余额度；DeepSeek / Kimi 显示服务商余额 |

## E5. 风控与运行态（跨 Portfolio / Autopilot）

| # | 功能点 | 状态 |
|---|--------|------|
| E5.1 | Pause / Resume | ✅ |
| E5.2 | Safe Mode（挡新开、留仓） | ✅ 启动前护栏卡 + 风控雷达状态行 + 触发横幅 |
| E5.3 | Failure attribution 面板 | ✅ `enrichStatusAttribution` 为运行时/下单/AI/授权错误附带 `*_code` 与 `*_hint`；`FailureAttributionPanel` 与 Autopilot 卡片展示原因徽章与处理建议 |

## E6. 其他产品/工程面

| # | 功能点 | 状态 |
|---|--------|------|
| E6.1 | Pricing 分档页 | ✅ 营销面 |
| E6.2 | Grid 网格交易 | ✅/🔶 Strategy 页可新建、编辑、保存网格策略；网格启动不再强制 AI Key。可用模拟盘启动。真实账户启动仍待签收 |
| E6.3 | 按次付费链路 | 已移除（BYOK only） |
| E6.5 | 备份导入导出 | ✅ Settings 导出（无密钥 / 含密钥）+ 导入。落盘加密开启时，含密钥导出返回解密后的明文，导入后再次以 `ENC:v1:` 写回（`TestBackupRoundTripKeepsSecretsEncrypted`）。策略以 "(restored)" 副本恢复 |
| E6.6 | Hyperliquid 顶栏钱包连接 | ✅ |
| E6.7 | 主题（浅/深/跟随系统） | ✅ |

---

# 建议的分类管理方式

按 **产品面 × 完成桶** 维护（本文件即源）：

```
A 已完成     → 只加回归用例，不进迭代板
B 部分完成   → 迭代板「补齐体验 / 实盘验」
C 实质坏     → P0 缺陷板（本周）
D 未做       → 按是否 0→1 必需拆 Epic
E 遗漏大块   → 先补进本表，再标 A/B/C/D
```

### 建议 P0（先修再宣传）

1. ~~传输加密~~ ✅ · ~~Portfolio 平仓~~ ✅ · ~~规则 admin + 排行榜脱敏~~ ✅  
2. 按 `LAUNCH_CHECKLIST` 用 HL 或 Binance + BYOK 模型做一次实盘签收（需真实账户）  
3. ~~逐所验证 CEX testnet 开关（3.8）~~ ✅ 代码链路已通；可先用 Binance 合约测试网预演签收  

### 建议 P1（0→1 体验）

1. ~~Preflight / Onboarding 深链统一~~ ✅ · ~~风控硬闸 / Safe Mode 暴露~~ ✅ · ~~Markets→Chat/Trade~~ ✅  
2. ~~Chat 多会话打磨 / K 线注入对话~~ ✅  
3. ~~模拟盘（Paper）账户~~ ✅ 无需第三方交易所账户即可创建并测试；AI Autopilot 启动仍需自有 AI Key，网格策略可跳过  

### 建议 P2（差异化）

1. Trade 执行类型与 Chart-to-order  
2. Messaging 告警一致性 + 控制台 TG 真绑定（若仍要）  
3. ~~策略规则回放~~ ✅ · ~~AI 信号历史回放~~ ✅ · 竞赛公平性  
4. ~~BYOK 服务商配额展示~~ 🔶 预算进度与 DeepSeek/Kimi 余额已上；Gemini/OpenAI/Claude 仍无公开剩余配额 · ~~权限探测矩阵~~ ✅  

---

# 与你原表的主要校正一览

| 原判断 | 校正 | 项 |
|--------|------|----|
| ❌ 软桩 | ✅ 已实现 | 3.6 account-state；6.5/6.6 preflight |
| ❌ | 🔶/✅ 已有 UI+API | 4.8 chat sessions；7.4 equity；8.3 backtest（轻量） |
| ❌ 软桩 | ✅ 两步引导已闭环 | 6.7 beginner onboarding |
| ✅ | 🐛 → ✅ | 1.5 传输加密（服务端已启用） |
| 🔶 | ✅ | 1.3 重置密码（网页重置码 + CLI） |
| 未记录 | 整块遗漏 | **Trade `/trade`、Messaging、Resources、Markets 详情、Safe Mode、Pricing、CLI/Docker** |
| 路由名 | 已更名 | frontier→trade，traders→autopilot，dashboard→portfolio，competition→leaderboard，data→markets |

---

# 统计（按校正后，约数）

计数不再手动维护（以各表的状态列为准）。当前情况：
- B 剩余 1.8、3.5、3.8、4.6。其中 3.5、3.8 待真实账户或测试网 Key 实测；4.6 设置页已补，真 `/start` 待签收。
- C 实质坏：0 项。
- D 仍开放：2.8、4.7、11.3、7.4。4.9 与 Trade 实盘提交为刻意不做。P2 AI 决策回放已完成。模拟盘与权限探测矩阵已完成。
- E 仍为 🔶 / ❌ 的有：E3.4（控制台 TG `/status` 真绑定待签收）。E1.2–E1.4、E3.1、E3.2、E6.2 本轮已收口。E1.6 已校正为完成。多语言与真实交易所签收按计划后置。

> 加密与杠杆交易有本金损失风险；本清单描述软件能力，不构成收益承诺。
