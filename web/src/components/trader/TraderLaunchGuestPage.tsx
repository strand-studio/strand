import { Link } from 'react-router'
import {
  ArrowRight,
  CheckCircle2,
  CircleDollarSign,
  Download,
  ExternalLink,
  KeyRound,
  ShieldCheck,
  Wallet,
  Zap,
} from 'lucide-react'
import { ROUTES } from '../../router/paths'

const setupSteps = [
  {
    title: 'Create your Strand account',
    detail:
      'Your account keeps the Autopilot configuration, wallet authorization state, and trading dashboard in one place.',
    icon: KeyRound,
    action: 'Create account',
    to: ROUTES.register,
  },
  {
    title: 'Add your AI API key',
    detail:
      'Bring your own key from DeepSeek, OpenAI, Claude, Qwen, Gemini, Grok, Kimi or MiniMax. The provider bills you directly.',
    icon: CircleDollarSign,
    action: 'Add API key',
    to: ROUTES.login,
    returnUrl: `${ROUTES.traders}?setup=ai-model`,
  },
  {
    title: 'Authorize Hyperliquid',
    detail:
      'Connect your trading wallet, approve the Strand Agent, and approve the builder fee. Funds remain in your Hyperliquid account.',
    icon: Wallet,
    action: 'Connect exchange',
    to: ROUTES.login,
    returnUrl: `${ROUTES.traders}?setup=hyperliquid`,
  },
  {
    title: 'Deposit trading USDC',
    detail:
      'Add USDC on Hyperliquid, then start Strand Autopilot. The strategy is created and launched automatically.',
    icon: Zap,
    action: 'Open Hyperliquid',
    href: 'https://app.hyperliquid.xyz/',
  },
]

const pipeline = [
  'Read the live Vergex direction board (when available), with US stocks prioritized before crypto.',
  'Load current direction, direction history, and cost/liquidation structure for each candidate.',
  'Confirm with raw OHLCV candles, then trade full-size 10x only when the setup is strong enough.',
]

export function TraderLaunchGuestPage() {
  return (
    <div className="min-h-[calc(100vh-4rem)] overflow-hidden bg-strand-bg px-4 py-10 md:px-8">
      <div className="mx-auto flex w-full max-w-7xl flex-col gap-8">
        <section className="grid gap-8 rounded-2xl border border-strand-gold/20 bg-strand-bg-lighter p-6 md:p-8 xl:grid-cols-[1.02fr_0.98fr]">
          <div className="flex flex-col justify-center">
            <div className="mb-5 inline-flex w-fit items-center gap-2 rounded-full border border-strand-gold/25 bg-strand-gold/10 px-3 py-1 text-[11px] font-semibold uppercase tracking-[0.2em] text-strand-gold">
              <ShieldCheck className="h-3.5 w-3.5" />
              Strand Autopilot
            </div>
            <h1 className="max-w-3xl text-4xl font-bold tracking-tight text-strand-text md:text-5xl">
              One strategy. Four setup steps. Then it trades.
            </h1>
            <p className="mt-5 max-w-2xl text-base leading-7 text-strand-text-muted">
              Strand runs a single direction-board strategy: board, per-market
              details, liquidation structure, candles, execution. No strategy
              picker, no manual symbol picking required.
            </p>
            <div className="mt-7 flex flex-col gap-3 sm:flex-row">
              <Link
                to={ROUTES.login}
                onClick={() =>
                  sessionStorage.setItem(
                    'returnUrl',
                    `${ROUTES.traders}?setup=ai-model`
                  )
                }
                className="inline-flex items-center justify-center gap-2 rounded-xl bg-strand-gold px-5 py-3 text-sm font-bold text-white transition hover:bg-strand-gold/90"
              >
                Start setup
                <ArrowRight className="h-4 w-4" />
              </Link>
              <Link
                to={ROUTES.register}
                className="inline-flex items-center justify-center rounded-xl border border-strand-gold/20 bg-strand-bg-deeper px-5 py-3 text-sm font-semibold text-strand-text transition hover:border-strand-gold/40 hover:bg-strand-bg-deeper"
              >
                Create account
              </Link>
            </div>
          </div>

          <div className="grid gap-3 sm:grid-cols-2">
            {setupSteps.map((step, index) => {
              const Icon = step.icon
              const cardClass =
                'group rounded-xl border border-strand-gold/20 bg-strand-bg-deeper p-4 text-left transition hover:border-strand-gold/35 hover:bg-strand-gold/6'
              const content = (
                <>
                  <div className="mb-4 flex items-center justify-between">
                    <div className="flex h-10 w-10 items-center justify-center rounded-xl border border-strand-gold/20 bg-strand-gold/10 text-strand-gold">
                      <Icon className="h-4 w-4" />
                    </div>
                    <span className="font-mono text-xs text-strand-text-muted">
                      0{index + 1}
                    </span>
                  </div>
                  <h2 className="text-base font-semibold text-strand-text">
                    {step.title}
                  </h2>
                  <p className="mt-2 text-sm leading-6 text-strand-text-muted">
                    {step.detail}
                  </p>
                  <div className="mt-4 inline-flex items-center gap-2 text-xs font-bold text-strand-gold transition group-hover:text-strand-gold/80">
                    {step.action}
                    {step.href ? (
                      <ExternalLink className="h-3.5 w-3.5" />
                    ) : (
                      <ArrowRight className="h-3.5 w-3.5" />
                    )}
                  </div>
                </>
              )

              if (step.href) {
                return (
                  <a
                    key={step.title}
                    href={step.href}
                    target="_blank"
                    rel="noreferrer"
                    className={cardClass}
                  >
                    {content}
                  </a>
                )
              }

              return (
                <Link
                  key={step.title}
                  to={step.to || ROUTES.login}
                  onClick={() => {
                    if (step.returnUrl) {
                      sessionStorage.setItem('returnUrl', step.returnUrl)
                    }
                  }}
                  className={cardClass}
                >
                  {content}
                </Link>
              )
            })}
          </div>
        </section>

        <section className="grid gap-5 rounded-2xl border border-strand-gold/20 bg-strand-bg-lighter p-5 md:grid-cols-[0.78fr_1.22fr] md:p-6">
          <div>
            <div className="text-sm font-semibold uppercase tracking-[0.18em] text-strand-gold">
              No trading wallet yet?
            </div>
            <p className="mt-3 text-sm leading-6 text-strand-text-muted">
              Strand does not need your main-wallet private key. Install or unlock
              an EVM wallet, fund Hyperliquid with USDC, then authorize the Strand
              Agent after sign-in.
            </p>
          </div>
          <div className="grid gap-3 lg:grid-cols-3">
            <a
              href="https://rabby.io/"
              target="_blank"
              rel="noreferrer"
              className="group rounded-xl border border-strand-gold/20 bg-strand-bg-deeper p-4 transition hover:border-strand-gold/30 hover:bg-strand-gold/6"
            >
              <Download className="mb-3 h-4 w-4 text-strand-gold" />
              <div className="font-semibold text-strand-text">Install Rabby</div>
              <p className="mt-2 text-sm leading-6 text-strand-text-muted">
                Create or import an EVM wallet before connecting to Hyperliquid.
              </p>
            </a>
            <a
              href="https://metamask.io/download/"
              target="_blank"
              rel="noreferrer"
              className="group rounded-xl border border-strand-gold/20 bg-strand-bg-deeper p-4 transition hover:border-strand-gold/30 hover:bg-strand-gold/6"
            >
              <ExternalLink className="mb-3 h-4 w-4 text-strand-gold" />
              <div className="font-semibold text-strand-text">MetaMask</div>
              <p className="mt-2 text-sm leading-6 text-strand-text-muted">
                Already use MetaMask? Unlock it, then continue setup inside
                Strand.
              </p>
            </a>
            <a
              href="https://app.hyperliquid.xyz/"
              target="_blank"
              rel="noreferrer"
              className="group rounded-xl border border-strand-gold/20 bg-strand-gold/10 p-4 transition hover:bg-strand-gold/15"
            >
              <ExternalLink className="mb-3 h-4 w-4 text-strand-gold" />
              <div className="font-semibold text-strand-text">
                Open Hyperliquid
              </div>
              <p className="mt-2 text-sm leading-6 text-strand-text-muted">
                Deposit USDC there. Trading funds stay in your Hyperliquid
                account.
              </p>
            </a>
          </div>
        </section>

        <section className="grid gap-4 rounded-2xl border border-strand-gold/20 bg-strand-bg-lighter p-5 md:grid-cols-[0.72fr_1.28fr] md:p-6">
          <div>
            <div className="text-sm font-semibold uppercase tracking-[0.18em] text-strand-gold">
              What runs after launch
            </div>
            <p className="mt-3 text-sm leading-6 text-strand-text-muted">
              The same production path runs every cycle. The interface only asks
              you to fund, authorize, and start.
            </p>
          </div>
          <div className="grid gap-3 lg:grid-cols-3">
            {pipeline.map((item) => (
              <div
                key={item}
                className="flex gap-3 rounded-xl border border-strand-gold/20 bg-strand-bg-deeper p-4"
              >
                <CheckCircle2 className="mt-0.5 h-4 w-4 shrink-0 text-strand-success" />
                <p className="text-sm leading-6 text-strand-text">{item}</p>
              </div>
            ))}
          </div>
        </section>
      </div>
    </div>
  )
}
