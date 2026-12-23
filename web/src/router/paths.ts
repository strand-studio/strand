export type Page =
  | 'planning'
  | 'competition'
  | 'traders'
  | 'trader'
  | 'strategy'
  | 'markets'
  | 'chat'
  | 'faq'
  | 'pricing'
  | 'login'
  | 'register'

/**
 * Canonical paths match top-nav English labels:
 * Trade · Markets · Portfolio · Autopilot · Strategy · Leaderboard · Chat · Help
 * Legacy paths remain as redirect targets only.
 */
export const ROUTES = {
  planning: '/trade',
  markets: '/markets',
  portfolio: '/portfolio',
  autopilot: '/autopilot',
  strategy: '/strategy',
  leaderboard: '/leaderboard',
  chat: '/chat',
  help: '/help',
  pricing: '/pricing',
  settings: '/settings',
  home: '/',
  login: '/login',
  register: '/register',
  setup: '/setup',
  welcome: '/welcome',
  resetPassword: '/reset-password',

  /** Settings → Resources hub (configure / test / scene defaults). */
  resources: '/settings?tab=resources',
  /** Platform bindings live under Resources (legacy alias). */
  channels: '/settings?tab=resources',

  /** @deprecated aliases → canonical paths above */
  frontier: '/frontier',
  dashboard: '/portfolio',
  traders: '/autopilot',
  competition: '/leaderboard',
  faq: '/help',
  /** @deprecated use ROUTES.markets */
  data: '/data',

  /** literal legacy URLs used only for <Navigate> redirects */
  legacyDashboard: '/dashboard',
  legacyTraders: '/traders',
  legacyCompetition: '/competition',
  legacyFaq: '/faq',
} as const

export const PAGE_PATHS: Record<Page, string> = {
  planning: ROUTES.planning,
  competition: ROUTES.leaderboard,
  traders: ROUTES.autopilot,
  trader: ROUTES.portfolio,
  strategy: ROUTES.strategy,
  markets: ROUTES.markets,
  chat: ROUTES.chat,
  faq: ROUTES.help,
  pricing: ROUTES.pricing,
  login: ROUTES.login,
  register: ROUTES.register,
}

export const LEGACY_HASH_ROUTES: Record<string, string> = {
  competition: ROUTES.leaderboard,
  traders: ROUTES.autopilot,
  trader: ROUTES.portfolio,
  details: ROUTES.portfolio,
  strategy: ROUTES.strategy,
  data: ROUTES.markets,
  markets: ROUTES.markets,
  frontier: ROUTES.planning,
  planning: ROUTES.planning,
  dashboard: ROUTES.portfolio,
  faq: ROUTES.help,
}

export function buildDashboardPath(traderSlug?: string): string {
  if (!traderSlug) {
    return ROUTES.portfolio
  }

  return `${ROUTES.portfolio}?trader=${encodeURIComponent(traderSlug)}`
}

/** Deep-link into Resources to add/edit a model or exchange. */
export function buildResourcesConfigurePath(opts: {
  kind: 'model' | 'exchange'
  id?: string | null
  type?: string | null
}): string {
  const q = new URLSearchParams({ tab: 'resources', configure: opts.kind })
  if (opts.id) q.set('id', opts.id)
  if (opts.type) q.set('type', opts.type)
  return `${ROUTES.settings}?${q.toString()}`
}

/** Trade with a symbol/venue preselected; `compile` asks the AI for a plan. */
export function buildTradePath(opts: {
  symbol?: string | null
  venue?: string | null
  side?: 'long' | 'short'
  notional?: string | null
  compile?: boolean
  chartOrder?: boolean
}): string {
  const q = new URLSearchParams()
  if (opts.symbol) q.set('symbol', opts.symbol)
  if (opts.venue) q.set('venue', opts.venue)
  if (opts.side) q.set('side', opts.side)
  if (opts.notional) q.set('notional', opts.notional)
  if (opts.compile) q.set('compile', '1')
  if (opts.chartOrder) q.set('chart_order', '1')
  const s = q.toString()
  return s ? `${ROUTES.planning}?${s}` : ROUTES.planning
}

/** Chat with a draft question (and optional market context) prefilled. */
export function buildChatPath(opts: {
  q?: string | null
  symbol?: string | null
  exchange?: string | null
  interval?: string | null
}): string {
  const q = new URLSearchParams()
  if (opts.q) q.set('q', opts.q)
  if (opts.symbol) q.set('symbol', opts.symbol)
  if (opts.exchange) q.set('exchange', opts.exchange)
  if (opts.interval) q.set('interval', opts.interval)
  const s = q.toString()
  return s ? `${ROUTES.chat}?${s}` : ROUTES.chat
}

/** Strategy Studio; `focus: 'risk'` scrolls to the hard-gate controls. */
export function buildStrategyPath(opts: {
  id?: string | null
  focus?: 'risk'
} = {}): string {
  const q = new URLSearchParams()
  if (opts.id) q.set('id', opts.id)
  if (opts.focus) q.set('focus', opts.focus)
  const s = q.toString()
  return s ? `${ROUTES.strategy}?${s}` : ROUTES.strategy
}

/** Markets detail: /markets/:exchange/:symbol */
export function buildMarketSymbolPath(exchange: string, symbol: string): string {
  return `${ROUTES.markets}/${encodeURIComponent(exchange || 'hyperliquid')}/${encodeURIComponent(symbol)}`
}

export function getCurrentPageForPath(pathname: string): Page | undefined {
  if (
    pathname === ROUTES.markets ||
    pathname === ROUTES.data ||
    pathname.startsWith(`${ROUTES.markets}/`)
  ) {
    return 'markets'
  }
  return getCurrentPageForPathExact(pathname)
}

function getCurrentPageForPathExact(pathname: string): Page | undefined {
  switch (pathname) {
    case ROUTES.planning:
    case ROUTES.frontier:
    case '/planning':
    case '/planning/':
      return 'planning'
    case ROUTES.welcome:
    case ROUTES.autopilot:
    case ROUTES.legacyTraders:
      return 'traders'
    case ROUTES.portfolio:
    case ROUTES.legacyDashboard:
      return 'trader'
    case ROUTES.strategy:
      return 'strategy'
    case ROUTES.chat:
      return 'chat'
    case ROUTES.pricing:
      return 'pricing'
    case ROUTES.help:
    case ROUTES.legacyFaq:
      return 'faq'
    case ROUTES.login:
      return 'login'
    case ROUTES.register:
      return 'register'
    case ROUTES.leaderboard:
    case ROUTES.legacyCompetition:
      return 'competition'
    default:
      return undefined
  }
}
