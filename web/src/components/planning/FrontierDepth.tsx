import { useEffect, useMemo, useState } from 'react'

type Depth = {
  bids: string[][]
  asks: string[][]
  source?: string
}

function withTotal(rows: string[][]) {
  let total = 0
  return rows.map((row) => {
    total += Number(row[1]) || 0
    return { px: row[0], sz: row[1], total }
  })
}

export function FrontierDepth({
  venue,
  symbol,
  testnet,
  onLive,
}: {
  venue: string
  symbol: string
  testnet: boolean
  onLive?: (live: boolean) => void
}) {
  const [book, setBook] = useState<Depth | null>(null)
  const [error, setError] = useState('')
  const [tab, setTab] = useState<'book' | 'trades'>('book')

  useEffect(() => {
    let active = true
    const load = () => {
      const q = new URLSearchParams({
        exchange: venue,
        symbol,
        limit: '16',
      })
      if (testnet) q.set('testnet', 'true')
      fetch(`/api/depth?${q.toString()}`)
        .then(async (res) => {
          if (!res.ok) throw new Error('depth')
          return (await res.json()) as Depth
        })
        .then((next) => {
          if (!active) return
          setBook({
            bids: Array.isArray(next.bids) ? next.bids : [],
            asks: Array.isArray(next.asks) ? next.asks : [],
            source: next.source,
          })
          setError('')
          onLive?.(true)
        })
        .catch(() => {
          if (!active) return
          setError('Order book unavailable')
          onLive?.(false)
        })
    }
    load()
    const id = window.setInterval(load, 2500)
    return () => {
      active = false
      window.clearInterval(id)
    }
  }, [venue, symbol, testnet, onLive])

  const asks = useMemo(
    () => withTotal((book?.asks || []).slice(0, 12)),
    [book]
  )
  const bids = useMemo(
    () => withTotal((book?.bids || []).slice(0, 12)),
    [book]
  )
  const maxSize = Math.max(
    0.0000001,
    ...asks.map((row) => Number(row.sz) || 0),
    ...bids.map((row) => Number(row.sz) || 0)
  )
  const spread =
    bids[0] && asks[0]
      ? (Number(asks[0].px) - Number(bids[0].px)).toPrecision(6)
      : '—'

  return (
    <aside className="frontier-depth" aria-label="Order book">
      <header className="frontier-depth-tabs">
        <button
          type="button"
          aria-pressed={tab === 'book'}
          onClick={() => setTab('book')}
        >
          Order Book
        </button>
        <button
          type="button"
          aria-pressed={tab === 'trades'}
          onClick={() => setTab('trades')}
        >
          Trades
        </button>
      </header>
      {tab === 'trades' ? (
        <p className="frontier-depth-empty">
          Recent trades stay on the venue feed. The book refreshes here.
        </p>
      ) : (
        <>
          <div className="frontier-depth-head">
            <span>Price</span>
            <span>Size</span>
            <span>Total</span>
          </div>
          {error && !book?.bids.length ? (
            <p className="frontier-depth-empty">{error}</p>
          ) : null}
          <ol className="frontier-depth-asks">
            {[...asks].reverse().map((row) => (
              <li key={`a-${row.px}-${row.sz}`}>
                <i
                  style={{
                    width: `${Math.min(100, ((Number(row.sz) || 0) / maxSize) * 100)}%`,
                  }}
                />
                <b>{row.px}</b>
                <span>{row.sz}</span>
                <span>{row.total.toLocaleString('en-US', { maximumFractionDigits: 4 })}</span>
              </li>
            ))}
          </ol>
          <div className="frontier-depth-spread">
            <span>
              {bids[0]
                ? Number(bids[0].px).toLocaleString('en-US', { maximumFractionDigits: 8 })
                : '—'}
            </span>
            <small>Spread {spread}</small>
          </div>
          <ol className="frontier-depth-bids">
            {bids.map((row) => (
              <li key={`b-${row.px}-${row.sz}`}>
                <i
                  style={{
                    width: `${Math.min(100, ((Number(row.sz) || 0) / maxSize) * 100)}%`,
                  }}
                />
                <b>{row.px}</b>
                <span>{row.sz}</span>
                <span>{row.total.toLocaleString('en-US', { maximumFractionDigits: 4 })}</span>
              </li>
            ))}
          </ol>
        </>
      )}
    </aside>
  )
}
