const WATCH_KEY = 'strand.markets.watchlist'
const LAYOUT_KEY = 'strand.markets.layout'

export type MarketsLayout = {
  exchange?: string
  category?: string
  sortKey?: string
  sortDir?: 'asc' | 'desc'
  watchOnly?: boolean
}

export function watchKey(exchange: string, symbol: string) {
  return `${exchange}:${symbol}`
}

export function readWatchlist(): string[] {
  try {
    const raw = localStorage.getItem(WATCH_KEY)
    const parsed = raw ? JSON.parse(raw) : []
    return Array.isArray(parsed)
      ? parsed.filter((item) => typeof item === 'string')
      : []
  } catch {
    return []
  }
}

export function writeWatchlist(keys: string[]) {
  try {
    localStorage.setItem(WATCH_KEY, JSON.stringify(keys))
  } catch {
    /* ignore quota */
  }
}

export function toggleWatch(exchange: string, symbol: string): string[] {
  const key = watchKey(exchange, symbol)
  const current = readWatchlist()
  const next = current.includes(key)
    ? current.filter((item) => item !== key)
    : [...current, key]
  writeWatchlist(next)
  return next
}

export function readMarketsLayout(): MarketsLayout {
  try {
    const raw = localStorage.getItem(LAYOUT_KEY)
    const parsed = raw ? JSON.parse(raw) : {}
    return parsed && typeof parsed === 'object' ? parsed : {}
  } catch {
    return {}
  }
}

export function writeMarketsLayout(layout: MarketsLayout) {
  try {
    localStorage.setItem(LAYOUT_KEY, JSON.stringify(layout))
  } catch {
    /* ignore quota */
  }
}
