# Strand 功能状态清单（对照实现）

> 对照日期：2026-12-25（本轮更新：2.7 / 3.7 / 6.9 / 6.10 完成，1.4 / 5.5 / 5.6 / 7.7 / 9.3 / 11.2 移入 A）  
> 依据：`web/src/router/paths.ts`、`internal/api/router.go`、控制台页面与相关 handler。  
> 图例：✅ 可用 · 🔶 部分可用 / 体验或链路不全 · ❌ 未做或表面有、实质不可用 · 🐛 标为完成但实现有缺陷

**路径对照（旧清单 → 现行顶栏）**

| 旧称呼 | 现行路径 | 顶栏名 |
|--------|----------|--------|
| `/frontier` | `/trade` | Trade |
| `/traders` | `/autopilot` | Autopilot |
| `/dashboard` | `/portfolio` | Portfolio |
| `/competition` | `/leaderboard` | Leaderboard |
| `/data` | `/markets` | Markets |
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
| 1.6 | 统一顶栏 + 顶距 | `HeaderBar` + `WEB_TOP_NAV.md` |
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

## A4. Chat / Markets / Autopilot 主路径

| # | 功能点 | 证据要点 |
|---|--------|----------|
| 4.1–4.5 | SSE Chat、绑 AI、只读工具、工具测试、引导卡 | `/chat` + chat APIs |
| Markets 5.x 核心 | 多所行情板、K 线、标的详情 | `/markets` `/markets/:ex/:sym` |
| 6.1–6.4 | Trader CRUD / 启停 / Prompt / 竞赛可见 | traders APIs + Autopilot UI |
| 6.5–6.6 | Launch / Trader preflight | `POST /launch/preflight`、`GET /traders/:id/preflight` + LaunchPanel（原「软桩」过时） |
| 7.1–7.3 | Portfolio 账户/持仓/决策、统计、切换 | TerminalDashboard |
| 8.1 | 策略 CRUD / 激活 / 复制 / 默认配置 | strategies APIs + Studio |
| 9.1 | 排行榜数据 | `/api/competition` 公开 |

## A4b. Chat 上下文 / 回测 / Portfolio 可观测（2026-12-24 补齐）

| # | 功能点 | 证据要点 |
|---|--------|----------|
| 4.8 | Chat 多会话 | 会话按今天/昨天/更早分组，显示消息数、末条预览、上下文标的；✎ 重命名（Esc 取消）、× 删除（二次确认）；Stop 中断流式回复；切换模型写回会话（`PUT /chat/sessions/:id` 支持 `title` / `model_id`）；用户提问先落库，中断或报错时保留问题与已生成部分 |
| 4.10 | K 线注入对话 | Markets → Chat 带 `symbol/exchange/interval`；每轮请求携带 `market_context`，后端拉 96 根 K 线算出 EMA20/50、RSI14、ATR14、区间位置、量比等写入提示词，并以 SSE `context` 事件推送上下文卡（指标 + 走势图）；15m/1h/4h/1d 可切换、可解除；同一焦点每会话只存一张卡，恢复会话时一并还原 |
| 8.3 | 策略规则回放回测 | `POST /strategies/:id/backtest` 改为整账户逐 K 回放：杠杆、单仓比例、保证金上限、最大持仓、ATR 止损 + 策略盈亏比止盈、手续费、滑点、日亏与回撤硬闸；多标的共用账户（最多 5 个），输出收益、基准、超额、胜率、盈亏因子、最大回撤、敞口、逐笔成交、硬闸触发记录；入场信号以 EMA 交叉 + RSI 过滤代替 AI 信号（页面已注明） |
| 7.5 | 历史仓位回放 | Portfolio「最近平仓」与「完整平仓历史」每行 ▶ 打开回放：持仓期 K 线（自动选 5m–1d）、开/平/止损/止盈价线、MFE/MAE 及利润捕获率、持仓期间权益、相关 AI 决策周期（可展开完整决策卡）；`GET /positions/replay` |
| 7.6 | 决策详情 | 执行日志每个周期「详情」打开右侧抽屉：账户快照、每个动作的入场/止损/止盈/杠杆/置信度/盈亏比、提示词、思维链、执行日志；←/→ 切换相邻周期，Esc 关闭 |
| 6.8 | 运行中参数热更新 | Portfolio 风控雷达下「运行参数」面板：扫描间隔、BTC/ETH 与山寨杠杆、最大持仓、保证金上限、单仓比例、最低置信度、最低盈亏比、日亏/回撤闸门；改动高亮 + 确认弹窗，写入绑定策略后共用该策略的 Autopilot 一并在下一周期生效（`PUT /traders/:id/runtime`，返回 `applied_live` / `shared_traders`） |

## A4c. 2026-12-25 补齐（本轮）

| # | 功能点 | 证据要点 |
|---|--------|----------|
| 1.4 | Account 改密 | 设置页改密：实时强度条、规则提示（长度、与当前密码不同、两次一致）、新旧密码相同时拦截、各字段显隐切换、成功后清空；仍需提供当前密码 |
| 2.7 | 自定义 Base URL / Model Name | `mcp.ResolveEndpoint` 统一 8 家默认端点（Claude 补齐 `https://api.anthropic.com/v1`）；`GET /supported-models` 返回 `default_base_url` / `default_model`，前端以服务端为准 |
| 3.7 | 服务器 IP 白名单 checklist | 共享 `IpAllowlistChecklist`：复制 IP → 加入白名单（按交易所给出入口，可勾选）→ 重测；Settings 账户页与交易所表单共用；复制失败有明确提示 |
| 5.5 | 图表一键到 Trader/计划 | Markets 详情页「图到单」可编译到 Trade；实盘提交仍关闭 |
| 5.6 | 自选列表 / 布局记忆 | Markets 星标自选，交易所/分类/排序/自选过滤写入 localStorage |
| 6.9 | 风控触发历史 | 硬闸 / 手动暂停 / Safe Mode / 交易阻断 / 恢复写入 `risk_events`；`GET /risk-events`；Strategy 页「当前状态 + 历史记录」 |
| 6.10 | 启停与测试报错归因 | `error_attribution.go` 14 类原因（密钥失效、Key/IP/权限、IP 未白名单、缺交易权限、保证金不足、限频、时钟偏差、网络、超时、测试网不匹配、AI 额度、模型名不存在）；交易所/模型测试、Preflight、启动失败、运行错误返回 `error_code` + `hint`，前端显示原因与处理（中英） |
| 7.7 | 告警汇总 | Portfolio 顶部汇总 Safe Mode、硬闸、交易受阻、API 错误和停机 |
| 9.3 | 公平性规则（初始资金、时间窗） | 排行榜展示规则；管理员可改初始资金、计分方式和时间窗 |
| 11.2 | 关键路径集成测试 | `go test ./internal/api -run E2E`：注册 → 加密保存模型 → 交易所 → trader → preflight → 平仓路由 → 规则权限 → 管理员登录 |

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
| 2.6 | 默认模型 / 多模型切换 | Resources defaults 有 | Autopilot 场景策略切换体验不足 |
| 3.5 | Aster / Lighter 绑定 | 表单内置绑定步骤与官网入口；地址 / 私钥长度 / Index / Signer≠主钱包 / 仅 Mainnet 即时校验，不合规禁用保存；服务端 `credential_format.go` 同规则兜底 | 待用真实 Aster / Lighter 账户实测一次 |
| 3.8 | Testnet / Mainnet | Binance（合约测试网）/ Bybit（api-testnet）/ OKX（模拟交易）/ Hyperliquid 在凭证测试、Preflight、Autopilot、平仓全链路按账户切换；其余所勾测试网即拒绝。Autopilot 读该账户所在网络的公开 K 线（Binance/Bybit/Hyperliquid 测试网；OKX 模拟盘仍用正式网公开行情） | 待用各所测试网 Key 实测一次 |
| 4.6 | Telegram Token 保存与引导 | `/api/telegram` + Messaging 通道 | 与「控制台 Bot `/start` 真绑定」未打通 |
| 8.2 | Autopilot ↔ 策略候选标的 | Strategy 页说明固定名单与市场排行的选币规则 | 出场理由仍主要在决策详情里 |
| 9.2 | 公开只读展示 | 排行榜可用昵称或匿名短 ID | 已做 |
| 10.1–10.2 | Data / 安全提示 | `/data`→Markets；server-ip 有 | Data 独立页已废弃，文档需统一 |
| 11.1 | WEB_API 与路由一致 | 有文档 | 易落后于 `router.go` |
| 11.4–11.6 | 日志可观测 / 备份恢复 / 部署说明 | 有骨架与 OPS 文档 | 归因面板、密钥导出流程、部署说明仍需打磨 |
| 6.7 | 新手 onboarding | `BeginnerOnboardingPage` + `/onboarding/beginner`；Preflight/引导修复跳转统一走 `setupPathFor`（凭证 → Settings → Resources） | 完成度/留存未验证 |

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
| 3.9 | 交易所权限探测（只读/交易/提现风险） | 🔶 | 测试交易所时返回 read/trade/withdraw；Binance 正式网可读 apiRestrictions，提现权限会提示风险。其他所多数只能确认可读 |
| 4.7 | Telegram `/start` 真绑定 + 双向消息（控制台 Bot） | ❌ | Messaging 另线；控制台 Bot 双向未闭环 |
| 4.9 | Chat 工具写下单 | ❌ | **刻意只读**；实盘下单走 Autopilot |
| 11.3 | 实盘 checklist 执行闭环 | 🔶 | `LAUNCH_CHECKLIST.md` 新增安全项与签收记录表；**待用真实账户签收** |

### Portfolio 历史（原标软桩，校正）

| # | 功能点 | 校正 | 说明 |
|---|--------|------|------|
| 7.4 | 权益曲线 | ✅→🔶 | `EquityChart` + `/equity-history` **已接**；数据密度/空仓表现待验 |
---

# E. 清单遗漏的大块（建议立刻纳入管理）

以下在代码/顶栏已是一等公民，原表几乎未覆盖：

## E1. Trade（原 Frontier / Planning）— `/trade`

| # | 功能点 | 状态 |
|---|--------|------|
| E1.1 | 人机共策：compile / 对比 / 复核 | ✅ 主路径 |
| E1.1b | Trade 页实盘提交（approve + execute） | 🔒 **刻意关闭**（2026-12-24 决定）：页面文案为「仅规划，实盘走 Autopilot」；后端 `/planning/approve`、`/execute` 路由保留 |
| E1.2 | 市价 / 限价 / Ladder / TWAP 计划对比 | ✅/🔶 |
| E1.3 | Planning chat（SSE）与会话偏好 | ✅/🔶 |
| E1.4 | 账户/行情/插件（entry/data plugins、AI500） | ✅/🔶 |
| E1.5 | Live 平仓 `/planning/close-position` | ✅（Portfolio 走 `/traders/:id/close-position`） |
| E1.6 | Setup wallet（规划侧钱包） | 🔶 |

## E2. Markets — `/markets`

| # | 功能点 | 状态 |
|---|--------|------|
| E2.1 | 多所 USDT 永续板（公开） | ✅ |
| E2.2 | 标的详情页 K 线 / 表现 / 同所热门 | ✅ |
| E2.3 | 跳转 Trade / Chat 深链 | ✅ `buildTradePath` / `buildChatPath` |

## E3. Messaging & 通知

| # | 功能点 | 状态 |
|---|--------|------|
| E3.1 | Messaging 多平台绑定（TG/飞书/钉钉/企微/微信/…） | ✅/🔶 Settings→Resources |
| E3.2 | Conversation Agent（Claude Code / Codex / …） | ✅/🔶 |
| E3.3 | Notify：Discord / Slack 告警通道 | 🔶 后端有，UI 覆盖不一 |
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
| E5.3 | Failure attribution 面板 | 🔶 归因数据与处理提示已在测试、预检、启动失败、运行错误中返回（6.10）；独立的归因面板 UI 未做 |

## E6. 其他产品/工程面

| # | 功能点 | 状态 |
|---|--------|------|
| E6.1 | Pricing 分档页 | ✅ 营销面 |
| E6.2 | Grid 网格交易（store + 文案） | 🔶 存储/文案有，产品化不明 |
| E6.3 | 按次付费链路 | 已移除（BYOK only） |
| E6.5 | 备份导入导出 | 🔶 |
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
3. 模拟盘（Paper）账户：无需第三方账户体验完整流程  

### 建议 P2（差异化）

1. Trade 执行类型与 Chart-to-order  
2. Messaging 告警一致性 + 控制台 TG 真绑定（若仍要）  
3. ~~策略规则回放~~ ✅（入场信号用 EMA/RSI 代替 AI；AI 信号历史回放待做）· 竞赛公平性  
4. ~~BYOK 服务商配额展示~~ 🔶 预算进度与 DeepSeek/Kimi 余额已上；Gemini/OpenAI/Claude 仍无公开剩余配额 · 权限探测矩阵  

---

# 与你原表的主要校正一览

| 原判断 | 校正 | 项 |
|--------|------|----|
| ❌ 软桩 | ✅ 已实现 | 3.6 account-state；6.5/6.6 preflight |
| ❌ | 🔶/✅ 已有 UI+API | 4.8 chat sessions；7.4 equity；8.3 backtest（轻量） |
| ❌ 软桩 | 🔶 有页+API | 6.7 beginner onboarding |
| ✅ | 🐛 → ✅ | 1.5 传输加密（服务端已启用） |
| 🔶 | ✅ | 1.3 重置密码（网页重置码 + CLI） |
| 未记录 | 整块遗漏 | **Trade `/trade`、Messaging、Resources、Markets 详情、Safe Mode、Pricing、CLI/Docker** |
| 路由名 | 已更名 | frontier→trade，traders→autopilot，dashboard→portfolio，competition→leaderboard，data→markets |

---

# 统计（按校正后，约数）

计数不再手动维护（以各表的状态列为准）。当前情况：
- A 新增「A4c 2026-12-25 补齐」一组，共 10 项。
- B 剩余 3.5、3.8（待测试网 Key 实测）、4.6、6.7、8.2、10.x、11.x 等需实测或闭环的项；9.2 已做，仅保留在表内备注。
- C 实质坏：0 项。
- D 只保留 ❌ / 🔶 与刻意不做的项。
- E 以各子表状态为准。

> 加密与杠杆交易有本金损失风险；本清单描述软件能力，不构成收益承诺。
