import {
  ArrowRight,
  ArrowUpRight,
  BarChart3,
  Check,
  FlaskConical,
  MessageSquare,
  Settings,
  ShieldCheck,
  SlidersHorizontal,
  Terminal,
  Trophy,
  Wallet,
} from 'lucide-react'
import { Link } from 'react-router'
import { ROUTES } from '../../router/paths'
import { OFFICIAL_LINKS } from '../../constants/branding'
import { BrandLogo } from '../common/BrandLogo'
import { useAuth } from '../../contexts/AuthContext'
import { useLanguage } from '../../contexts/LanguageContext'
import { t } from '../../i18n/translations'

const VENUES = [
  'Hyperliquid',
  'Binance',
  'Bybit',
  'OKX',
  'Gate',
  'Bitget',
  'KuCoin',
  'Lighter',
  'Aster',
] as const

const ZH: Record<string, string> = {
  "Open source · Self-hosted · AI and grid trading": "开源 · 自托管 · AI 与网格交易",
  "Plan your trades.": "先规划交易，",
  "Strand is a self-hosted trading terminal. Analyze markets and build trade plans with AI, create and backtest AI or grid strategies, then run them with Autopilot on a paper account, a testnet, or your exchange.": "Strand 是自托管的交易终端。你可以分析行情并与 AI 一起制定交易计划，创建和回测 AI 策略或网格策略，再通过 Autopilot 在模拟账户、测试网或交易所上运行。",
  "Browse markets as a guest": "免登录浏览行情",
  "Open Trade": "打开 Trade",
  "Explore strategies": "探索策略与回测",
  "No sign-in needed to browse": "访客可直接浏览",
  "Paper trading and testnets": "支持模拟盘与测试网",
  "Six languages and dark mode": "六种语言与深色模式",
  "Trading workspace preview": "交易工作区示意图",
  "Illustrative preview": "功能示意图",
  "Charts · Order book · Trade plans": "图表 · 订单簿 · 交易计划",
  "Arrange your workspace your way.": "按你的习惯安排交易工作区。",
  "Chart": "图表",
  "Order book": "订单簿",
  "Trade plans": "交易计划",
  "Account": "账户",
  "Candles": "K 线",
  "Depth": "深度",
  "Review": "复核",
  "Positions": "持仓",
  "Illustrative price curve": "示意价格曲线",
  "Market order": "市价单",
  "Limit order": "限价单",
  "Price ladder": "分批挂单",
  "TWAP": "TWAP",
  "Single entry": "一次入场",
  "Set a price": "指定价格",
  "Multiple prices": "多个价位",
  "Over time": "分时执行",
  "Move and resize every panel": "每个面板都可移动和调整大小",
  "Market data sources": "行情数据来源",
  "View perpetual markets across exchanges.": "查看多个交易所的永续合约行情。",
  "Getting started": "开始使用",
  "From market view to running strategy": "从查看行情到运行策略",
  "Start by browsing. Sign in when you want to save your work, use AI, or connect an account.": "先直接浏览，需要保存内容、使用 AI 或连接账户时再登录。",
  "Analyze and plan": "分析行情，制定计划",
  "Open Trade to view candles and the order book. Create a plan yourself or ask AI to compare entry, stop-loss, and take-profit options.": "打开 Trade 查看 K 线和订单簿。你可以手动创建计划，也可以让 AI 生成并比较不同的入场、止损和止盈方案。",
  "Build and test a strategy": "创建策略，先行验证",
  "Choose an AI or grid strategy and set your risk limits. Backtest it, then try it with a paper account or a supported testnet.": "选择 AI 策略或网格策略，设置风险限制。先进行回测，再用模拟账户或受支持的测试网试运行。",
  "Run and monitor": "启动运行，持续监控",
  "Complete the pre-launch checks and start Autopilot. Follow positions, decisions, and risk alerts in Portfolio.": "完成启动前检查后开启 Autopilot，在 Portfolio 中跟踪持仓、决策和风险告警。",
  "One workspace": "一个工作区",
  "Every step of your trading workflow": "覆盖交易流程的每一步",
  "Plan in Trade, automate with Autopilot, and review the results in Portfolio.": "在 Trade 中规划，用 Autopilot 自动运行，在 Portfolio 中复盘结果。",
  "A customizable planning workspace": "可自定义的行情与规划工作区",
  "View charts, order books, and watchlists across exchanges, and arrange the panels as you like. Manually create or use AI to compare market, limit, ladder, and TWAP plans. Trade is for planning and review; automated execution runs through Autopilot.": "查看多个交易所的图表、订单簿和自选市场，并自由排列面板。手动创建或使用 AI 比较市价、限价、分批和 TWAP 计划。Trade 用于规划与复核，自动执行由 Autopilot 负责。",
  "AI and grid strategies": "AI 策略与网格策略",
  "Create AI strategies that analyze selected markets, or grid strategies that place orders across a price range without AI. Backtest rules on historical candles or replay saved AI decisions, including fees and slippage.": "创建由 AI 分析所选市场的策略，或在价格区间内自动挂单、无需 AI 的网格策略。可使用历史 K 线回测规则，或回放已保存的 AI 决策，并计入手续费和滑点。",
  "Automated trading within your limits": "在你的限制内自动交易",
  "Run strategies on paper, testnet, or exchange accounts. Autopilot checks your setup before starting, and independent risk limits control leverage, daily loss, and drawdown. Safe Mode blocks new positions while keeping existing ones.": "在模拟账户、测试网或交易所账户上运行策略。Autopilot 启动前会检查配置，独立的风控规则会限制杠杆、每日亏损和回撤。安全模式会阻止开新仓并保留现有持仓。",
  "Monitor and review every decision": "监控运行，复盘每次决策",
  "Track equity, positions, and risk alerts in one place. Pause or resume Autopilot, inspect the details behind each decision, and replay closed trades against historical price charts.": "集中查看权益、持仓和风险告警。可暂停或恢复 Autopilot，查看每次决策的详情，并结合历史价格图表回放已平仓交易。",
  "Ask AI about the market": "结合行情向 AI 提问",
  "Use your own AI model to discuss markets and review account information across saved conversations. Attach a market to include its candles and technical indicators. Chat provides read-only analysis.": "使用自己的 AI 模型讨论行情、查看账户信息，并保存多个对话。附加指定市场后，对话会结合该市场的 K 线和技术指标。Chat 提供只读分析。",
  "Connections, usage, and alerts": "统一管理连接、用量与告警",
  "Manage AI models and exchange accounts in one place, check exchange permissions, and track AI spending. Back up your workspace and configure alerts for Telegram, Discord, Slack, and other messaging channels.": "集中管理 AI 模型和交易所账户，检查交易所权限并跟踪 AI 费用。可备份工作区，并配置 Telegram、Discord、Slack 等消息通道接收告警。",
  "Paper trading": "模拟交易",
  "Create a paper account with 10,000 virtual USDT and no exchange API key.": "创建拥有 10,000 虚拟 USDT 的模拟账户，无需交易所 API Key。",
  "Compare traders who choose to share their performance.": "比较自愿公开表现的交易者。",
  "Guides for setup, connections, strategies, and self-hosting.": "查看安装、连接、策略和自托管指南。",
  "Free self-hosting and available plans.": "免费自托管及可用方案。",
  "Your server, your control": "你的服务器，由你掌控",
  "Run Strand on your own machine.": "在你自己的机器上运行 Strand。",
  "Deploy Strand locally or with Docker Compose. API credentials are stored encrypted on your server, and your funds remain in your own exchange or wallet accounts. Bring your own AI provider key; your provider bills AI usage separately from trading margin.": "可在本地部署 Strand，或使用 Docker Compose 部署。API 凭证加密保存在你的服务器上，资金始终留在你自己的交易所或钱包账户中。使用你自己的 AI 服务商密钥，AI 费用由服务商单独计费，与交易保证金分开。",
  "View source": "查看源码",
  "Read the getting started guide": "阅读入门指南",
  "How Strand works": "Strand 的使用流程",
  "More ways to explore Strand": "更多 Strand 功能",
  "Run your strategies.": "再运行你的策略。",
}

export default function FlowLanding() {
  const { language } = useLanguage()
  const { user, token } = useAuth()
  const isLoggedIn = Boolean(user && token)
  const c = (en: string) => (language === 'zh' ? ZH[en] || en : en)

  const features = [
    {
      icon: BarChart3,
      title: c("A customizable planning workspace"),
      body: c("View charts, order books, and watchlists across exchanges, and arrange the panels as you like. Manually create or use AI to compare market, limit, ladder, and TWAP plans. Trade is for planning and review; automated execution runs through Autopilot."),
      label: t('tradeNav', language),
      to: ROUTES.planning,
    },
    {
      icon: SlidersHorizontal,
      title: c("AI and grid strategies"),
      body: c("Create AI strategies that analyze selected markets, or grid strategies that place orders across a price range without AI. Backtest rules on historical candles or replay saved AI decisions, including fees and slippage."),
      label: t('strategyNav', language),
      to: ROUTES.strategy,
    },
    {
      icon: ShieldCheck,
      title: c("Automated trading within your limits"),
      body: c("Run strategies on paper, testnet, or exchange accounts. Autopilot checks your setup before starting, and independent risk limits control leverage, daily loss, and drawdown. Safe Mode blocks new positions while keeping existing ones."),
      label: t('autopilotNav', language),
      to: ROUTES.autopilot,
    },
    {
      icon: Wallet,
      title: c("Monitor and review every decision"),
      body: c("Track equity, positions, and risk alerts in one place. Pause or resume Autopilot, inspect the details behind each decision, and replay closed trades against historical price charts."),
      label: t('portfolioNav', language),
      to: ROUTES.portfolio,
    },
    {
      icon: MessageSquare,
      title: c("Ask AI about the market"),
      body: c("Use your own AI model to discuss markets and review account information across saved conversations. Attach a market to include its candles and technical indicators. Chat provides read-only analysis."),
      label: t('chatNav', language),
      to: ROUTES.chat,
    },
    {
      icon: Settings,
      title: c("Connections, usage, and alerts"),
      body: c("Manage AI models and exchange accounts in one place, check exchange permissions, and track AI spending. Back up your workspace and configure alerts for Telegram, Discord, Slack, and other messaging channels."),
      label: t('settingsTitle', language),
      to: ROUTES.resources,
    },
  ]

  const steps = [
    {
      title: c("Analyze and plan"),
      body: c("Open Trade to view candles and the order book. Create a plan yourself or ask AI to compare entry, stop-loss, and take-profit options."),
    },
    {
      title: c("Build and test a strategy"),
      body: c("Choose an AI or grid strategy and set your risk limits. Backtest it, then try it with a paper account or a supported testnet."),
    },
    {
      title: c("Run and monitor"),
      body: c("Complete the pre-launch checks and start Autopilot. Follow positions, decisions, and risk alerts in Portfolio."),
    },
  ]

  const paths = [
    {
      icon: FlaskConical,
      to: ROUTES.resources,
      title: c("Paper trading"),
      body: c("Create a paper account with 10,000 virtual USDT and no exchange API key."),
    },
    {
      icon: Trophy,
      to: ROUTES.leaderboard,
      title: t('leaderboardNav', language),
      body: c("Compare traders who choose to share their performance."),
    },
    {
      icon: Terminal,
      to: ROUTES.help,
      title: t('helpNav', language),
      body: c("Guides for setup, connections, strategies, and self-hosting."),
    },
    {
      icon: Wallet,
      to: ROUTES.pricing,
      title: t('pricingNav', language),
      body: c("Free self-hosting and available plans."),
    },
  ]

  return (
    <div className="strand-flow-landing">
      <section className="flow-hero">
        <div className="flow-hero-copy">
          <p className="flow-brand" aria-label="Strand">
            Strand
          </p>
          <span className="flow-eyebrow">
            <span />
            {c("Open source · Self-hosted · AI and grid trading")}
          </span>
          <h1>
            {c("Plan your trades.")}
            <br />
            <em>{c("Run your strategies.")}</em>
          </h1>
          <p>
            {c("Strand is a self-hosted trading terminal. Analyze markets and build trade plans with AI, create and backtest AI or grid strategies, then run them with Autopilot on a paper account, a testnet, or your exchange.")}
          </p>
          <div className="flow-hero-actions">
            <Link to={ROUTES.planning} className="flow-primary">
              {isLoggedIn ? c("Open Trade") : c("Browse markets as a guest")}{' '}
              <ArrowRight size={18} />
            </Link>
            <Link to={ROUTES.strategy}>
              {c("Explore strategies")} <ArrowUpRight size={16} />
            </Link>
          </div>
          <div className="flow-hero-trust">
            {[
              c("No sign-in needed to browse"),
              c("Paper trading and testnets"),
              c("Six languages and dark mode"),
            ].map((item) => (
              <span key={item}>
                <Check size={14} /> {item}
              </span>
            ))}
          </div>
        </div>

        <div
          className="flow-product-preview"
          aria-label={c("Trading workspace preview")}
        >
          <div className="flow-preview-header">
            <BrandLogo />
            <span>{t('tradeNav', language)}</span>
            <small>{c("Illustrative preview")}</small>
          </div>
          <div className="flow-preview-content">
            <div className="flow-preview-market">
              <span>{c("Charts · Order book · Trade plans")}</span>
              <b>{c("Arrange your workspace your way.")}</b>
            </div>
            <div className="flow-preview-board" aria-hidden>
              {[
                [c("Chart"), c("Candles")],
                [c("Order book"), c("Depth")],
                [c("Trade plans"), c("Review")],
                [c("Account"), c("Positions")],
              ].map(([title, detail]) => (
                <div key={title}>
                  <strong>{title}</strong>
                  <span>{detail}</span>
                </div>
              ))}
            </div>
            <svg
              className="flow-preview-chart"
              viewBox="0 0 600 180"
              role="img"
              aria-label={c("Illustrative price curve")}
            >
              <defs>
                <linearGradient
                  id="flow-chart-fill"
                  x1="0"
                  y1="0"
                  x2="0"
                  y2="1"
                >
                  <stop stopColor="#295be8" stopOpacity=".13" />
                  <stop offset="1" stopColor="#295be8" stopOpacity="0" />
                </linearGradient>
              </defs>
              {[40, 80, 120].map((y) => (
                <path key={y} d={`M0 ${y}H600`} stroke="var(--panel-border)" />
              ))}
              <path
                d="M0 140 40 128 70 134 110 112 150 118 190 92 230 98 270 74 310 86 360 58 410 70 460 48 510 56 560 42V180H0Z"
                fill="url(#flow-chart-fill)"
              />
              <path
                d="m0 140 40-12 30 6 40-22 40 6 40-26 40 6 40-24 40 12 50-28 50 12 50-22 50 8 50-14"
                fill="none"
                stroke="#295be8"
                strokeWidth="2.5"
                strokeLinejoin="round"
              />
            </svg>
            <div className="flow-preview-plans">
              {[
                [c("Market order"), c("Single entry")],
                [c("Limit order"), c("Set a price")],
                [c("Price ladder"), c("Multiple prices")],
                [c("TWAP"), c("Over time")],
              ].map(([title, tip], i) => (
                <div key={title} data-selected={i === 1}>
                  <span>0{i + 1}</span>
                  <strong>{title}</strong>
                  <small>{tip}</small>
                </div>
              ))}
            </div>
            <div className="flow-preview-bottom">
              <span>
                <Check size={14} /> {c("Move and resize every panel")}
              </span>
              <Link to={ROUTES.planning}>
                {c("Open Trade")} <ArrowUpRight size={14} />
              </Link>
            </div>
          </div>
        </div>
      </section>

      <section className="flow-exchanges" aria-label={c("Market data sources")}>
        <span>{c("View perpetual markets across exchanges.")}</span>
        {VENUES.map((name) => (
          <b key={name} translate="no">
            {name}
          </b>
        ))}
      </section>

      <section className="flow-steps" aria-label={c("How Strand works")}>
        <div className="flow-section-heading">
          <span className="flow-eyebrow">{c("Getting started")}</span>
          <h2>{c("From market view to running strategy")}</h2>
          <p>
            {c("Start by browsing. Sign in when you want to save your work, use AI, or connect an account.")}
          </p>
        </div>
        {steps.map((step, i) => (
          <article key={step.title} className="flow-step">
            <span>0{i + 1}</span>
            <h3>{step.title}</h3>
            <p>{step.body}</p>
          </article>
        ))}
      </section>

      <section className="flow-features">
        <div className="flow-section-heading">
          <span className="flow-eyebrow">{c("One workspace")}</span>
          <h2>{c("Every step of your trading workflow")}</h2>
          <p>
            {c("Plan in Trade, automate with Autopilot, and review the results in Portfolio.")}
          </p>
        </div>
        {features.map((item) => (
          <article key={item.title}>
            <item.icon size={23} />
            <h3>{item.title}</h3>
            <p>{item.body}</p>
            <Link to={item.to}>
              {item.label}
              <ArrowUpRight size={16} />
            </Link>
          </article>
        ))}
      </section>

      <section
        className="flow-paths"
        aria-label={c("More ways to explore Strand")}
      >
        {paths.map((item) => (
          <Link key={item.to} to={item.to} className="flow-path">
            <item.icon size={18} />
            <div>
              <strong>{item.title}</strong>
              <span>{item.body}</span>
            </div>
            <ArrowUpRight size={16} />
          </Link>
        ))}
      </section>

      <section className="flow-local">
        <div>
          <span className="flow-eyebrow">
            <Terminal size={14} /> {c("Your server, your control")}
          </span>
          <h2>{c("Run Strand on your own machine.")}</h2>
          <p>
            {c("Deploy Strand locally or with Docker Compose. API credentials are stored encrypted on your server, and your funds remain in your own exchange or wallet accounts. Bring your own AI provider key; your provider bills AI usage separately from trading margin.")}
          </p>
        </div>
        <div className="flow-local-actions">
          {OFFICIAL_LINKS.github ? (
            <a
              href={OFFICIAL_LINKS.github}
              target="_blank"
              rel="noopener noreferrer"
            >
              {c("View source")} <ArrowUpRight size={18} />
            </a>
          ) : null}
          <Link to={ROUTES.help}>
            {c("Read the getting started guide")} <ArrowUpRight size={18} />
          </Link>
        </div>
      </section>
    </div>
  )
}
