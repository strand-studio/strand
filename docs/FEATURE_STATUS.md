# Strand 功能状态清单（对照实现）

> 对照日期：2026-03-17  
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
| 1.2 | 注册 / 登录 / 登出 / JWT | `/api/register` `/login` `/logout` |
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
| 1.4 | Account Settings（改密等） | `PUT /user/password` 有 | 改密校验/无旧密路径需收紧；设置页体验不完整 |
| 1.8 | 多语言 en/zh/id | 核心导航有 | 错误提示、边缘文案参差 |
| 2.6 | 默认模型 / 多模型切换 | Resources defaults 有 | Autopilot 场景策略切换体验不足 |
| 2.7 | 自定义 Base URL / Model Name | 部分供应商可配 | 非全供应商默认端点统一 |
| 3.5 | Aster / Lighter 绑定 | 后端字段与 trader 装配有 | Web 绑定/校验体验弱 |
| 3.7 | 服务器 IP 白名单引导 | `GET /api/server-ip` 有 | 文案/引导散落，未做成固定 checklist UI |
| 3.8 | Testnet / Mainnet | UI 与 store 有 `testnet` | CEX 侧是否全链路生效需逐所验；HL/Lighter 部分接了 |
| 4.6 | Telegram Token 保存与引导 | `/api/telegram` + Messaging 通道 | 与「控制台 Bot `/start` 真绑定」未打通 |
| 5.4 | Vergex 方向/热力等 | API + Markets/Trade 有消费 | 付费数据网关已移除，当前降级为空/不可用 |
| 6.8 | 运行中参数热更新 | `PUT /traders/:id/runtime` | 暴露字段与 UI 覆盖不全 |
| 6.9 | 风控硬闸 | 内核日亏/回撤/Safe Mode 有 | Web 暴露与可读性不足 |
| 6.10 | 启停失败可读错误 | preflight 失败文案已改善 | 密钥失效/保证金等归因仍不齐 |
| 7.6 | 决策详情可读 | 列表 + 部分详情 | 工具调用/下单结果展示不完整；`DecisionCard` 未充分接入 |
| 8.2 | Autopilot ↔ Vergex direction board | 策略规则 + 引擎联动 | 「板状态→出场」可解释性不足 |
| 8.3 | 策略回测 | UI + `POST /strategies/:id/backtest` | **轻量 SMA/RSI smoke**，非完整 Autopilot 回放；文案写 EMA 易误导 |
| 8.4 | Strategy Market | `/strategy-market` iframe → vergex.trade/explore | 非自有模板市场；沙箱嵌入 |
| 9.2 | 公开只读展示 | 可匿名浏览 | **暴露 equity / prompt 模板，无匿名化**（见风险） |
| 10.1–10.2 | Data / 安全提示 | `/data`→Markets；server-ip 有 | Data 独立页已废弃，文档需统一 |
| 11.1 | WEB_API 与路由一致 | 有文档 | 易落后于 `router.go` |
| 11.4–11.6 | 日志可观测 / 备份恢复 / 部署说明 | 有骨架与 OPS 文档 | 归因面板、密钥导出流程、部署说明仍需打磨 |
| 6.7 | 新手 onboarding | `BeginnerOnboardingPage` + `/onboarding/beginner` | 与主启动路径并行，完成度/留存未验证 |

## B2. Chat 会话

| # | 功能点 | 现状 | 缺口 |
|---|--------|------|------|
| 4.8 | Chat 历史 / 多会话 | **后端 sessions CRUD + AIChatPage 已有会话列表**（原 ❌ 过时） | 持久化稳定性、跨端、空态/重命名体验需验 |

---

# C. 表面有 / 实质坏（优先修）

| # | 功能点 | 原状态 | 校正 | 问题 |
|---|--------|--------|------|------|
| 1.3 | 重置密码 | 🔶 | 🐛/❌ | 页面引导 `strand reset-password`，**CLI 无此命令、无 HTTP 重置路由** |
| 1.5 | 传输加密 WebCrypto/RSA | ✅ | 🐛 | 前端有能力；`consoleCryptoConfig` **硬编码** `transport_encryption: false` |
| — | Portfolio 手动平仓 | （未记） | 🐛 | UI 调 `/api/traders/:id/close-position`，**router 未注册**；真实平仓在 `/api/planning/close-position` |
| 3.8 部分 | CEX Testnet 开关 | 🔶 | 🔶/🐛 | 存了 flag，部分 CEX 执行路径可能忽略 |
| 9.3 / 规则写 | 竞赛规则 PUT | ❌/未记 | 🐛 安全 | `PUT /competition/rules` **任意登录用户可改全局规则**（缺 admin） |
| 9.2 隐私 | Leaderboard 字段 | 🔶 | 🐛 | 公开接口带回 `total_equity`、`system_prompt_template` |

---

# D. 未做 / 刻意不做

| # | 功能点 | 状态 | 说明 |
|---|--------|------|------|
| 2.8 | BYOK 服务商配额/余额展示 | ❌ | 未做 |
| 3.9 | 交易所权限探测（只读/交易/提现风险） | ❌ | account-state 有错误码推断，无正式权限矩阵 |
| 4.7 | Telegram `/start` 真绑定 + 双向消息（控制台 Bot） | ❌ | Messaging 另线；控制台 Bot 双向未闭环 |
| 4.9 | Chat 工具写下单 | ❌ | **刻意只读**；下单走 Trade |
| 4.10 | 引用行情/图表进对话 | ❌ | Markets `?q=` 等深链未完全消费 |
| 5.5 | 图表一键到 Trader/计划 | ❌ | Chart-to-order / 进 Trade 未闭环 |
| 5.6 | 自选列表 / 布局记忆 | ❌ | 未做 |
| 7.7 | Dashboard 级告警中心（爆仓/API/停机） | ❌ | 有 Notify/Messaging 推送，无 Portfolio 内告警中心 |
| 9.3 | 公平性规则（初始资金、时间窗） | ❌ | 规则读写弱且缺公平性产品化 |
| 11.2 | 关键路径集成测试 | ❌ | 缺 e2e：注册→绑 AI→绑所→启 trader |
| 11.3 | 实盘 checklist 执行闭环 | 🔶 文档有 | `LAUNCH_CHECKLIST.md` 在，**CI/人工签收未产品化** |

### Portfolio 历史（原标软桩，校正）

| # | 功能点 | 校正 | 说明 |
|---|--------|------|------|
| 7.4 | 权益曲线 | ✅→🔶 | `EquityChart` + `/equity-history` **已接**；数据密度/空仓表现待验 |
| 7.5 | 历史仓位 / 成交回放 | 🔶 | `/positions/history` 有；回放 UI 弱 |

---

# E. 清单遗漏的大块（建议立刻纳入管理）

以下在代码/顶栏已是一等公民，原表几乎未覆盖：

## E1. Trade（原 Frontier / Planning）— `/trade`

| # | 功能点 | 状态 |
|---|--------|------|
| E1.1 | 人机共策：compile / approve / execute / stop / reconcile | ✅ 主路径 |
| E1.2 | 市价 / 限价 / Ladder / TWAP 计划对比 | ✅/🔶 |
| E1.3 | Planning chat（SSE）与会话偏好 | ✅/🔶 |
| E1.4 | 账户/行情/插件（entry/data plugins、AI500） | ✅/🔶 |
| E1.5 | Live 平仓 `/planning/close-position` | ✅（Portfolio 误调另一路由见 C） |
| E1.6 | Setup wallet（规划侧钱包） | 🔶 |

## E2. Markets — `/markets`

| # | 功能点 | 状态 |
|---|--------|------|
| E2.1 | 多所 USDT 永续板（公开） | ✅ |
| E2.2 | 标的详情页 K 线 / 表现 / 同所热门 | ✅ |
| E2.3 | 跳转 Trade / Chat 深链 | 🔶 |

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

## E5. 风控与运行态（跨 Portfolio / Autopilot）

| # | 功能点 | 状态 |
|---|--------|------|
| E5.1 | Pause / Resume | ✅ |
| E5.2 | Safe Mode（挡新开、留仓） | ✅/🔶 |
| E5.3 | Failure attribution 面板 | 🔶 |

## E6. 其他产品/工程面

| # | 功能点 | 状态 |
|---|--------|------|
| E6.1 | Pricing 分档页 | ✅ 营销面 |
| E6.2 | Grid 网格交易（store + 文案） | 🔶 存储/文案有，产品化不明 |
| E6.3 | 按次付费链路 | 已移除（BYOK only） |
| E6.4 | Vergex 系列公开数据 API | ✅ |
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

1. 重置密码：实现 CLI 或改文案为「管理员改密 / Settings 改密」  
2. 打开或删除传输加密承诺（不要硬编码 false 却宣传 WebCrypto）  
3. Portfolio `closePosition` 改走已有 planning 路由或补 traders 路由  
4. 竞赛规则 PUT 加 admin；公开排行榜脱敏  

### 建议 P1（0→1 体验）

1. Preflight / Onboarding 与 Settings Resources 深链统一  
2. 风控硬闸与 Safe Mode 在 Portfolio/Strategy 完整暴露  
3. Chat 多会话打磨；Markets→Chat/Trade 深链  
4. 关键路径 e2e + 按 `LAUNCH_CHECKLIST` 做一次 HL/Binance + BYOK 模型实盘签收  

### 建议 P2（差异化）

1. Trade 执行类型与 Chart-to-order  
2. Messaging 告警一致性 + 控制台 TG 真绑定（若仍要）  
3. 真·策略回放 / 竞赛公平性  
4. BYOK 服务商配额展示、权限探测矩阵  

---

# 与你原表的主要校正一览

| 原判断 | 校正 | 项 |
|--------|------|----|
| ❌ 软桩 | ✅ 已实现 | 3.6 account-state；6.5/6.6 preflight |
| ❌ | 🔶/✅ 已有 UI+API | 4.8 chat sessions；7.4 equity；8.3 backtest（轻量） |
| ❌ 软桩 | 🔶 有页+API | 6.7 beginner onboarding |
| ✅ | 🐛 无效 | 1.5 传输加密服务端关闭 |
| 🔶 | ❌/🐛 | 1.3 重置密码命令不存在 |
| 未记录 | 整块遗漏 | **Trade `/trade`、Messaging、Resources、Markets 详情、Safe Mode、Pricing、CLI/Docker** |
| 路由名 | 已更名 | frontier→trade，traders→autopilot，dashboard→portfolio，competition→leaderboard，data→markets |

---

# 统计（按校正后，约数）

| 桶 | 约计 |
|----|------|
| A 已完成 | ~40 |
| B 部分完成 | ~30 |
| C 实质坏 / 安全 | ~5 |
| D 未做（含刻意） | ~12 |
| E 原清单未覆盖的能力面 | ~20+ 子项 |

> 加密与杠杆交易有本金损失风险；本清单描述软件能力，不构成收益承诺。
