import { useEffect, useMemo, useRef, useState } from 'react'
import { createPortal } from 'react-dom'
import { useNavigate } from 'react-router'
import { Search, X } from 'lucide-react'
import { t, type Language } from '../../i18n/translations'
import { useNetwork } from '../../contexts/NetworkContext'
import { buildTradePath } from '../../router/paths'
import type { MarketSymbol, SymbolListResponse } from '../../lib/api/data'
import { useDismissable } from '../../hooks/useDismissable'

const VENUES = [
  'hyperliquid',
  'binance',
  'okx',
  'bybit',
  'bitget',
  'gate',
] as const

type Hit = MarketSymbol & { venue: string }

export function MarketSearch({
  language,
  open,
  onClose,
}: {
  language: Language
  open: boolean
  onClose: () => void
}) {
  const navigate = useNavigate()
  const { isTestnet } = useNetwork()
  const inputRef = useRef<HTMLInputElement>(null)
  const [query, setQuery] = useState('')
  const [venue, setVenue] = useState<(typeof VENUES)[number]>('hyperliquid')
  const [rows, setRows] = useState<Hit[]>([])
  const [loading, setLoading] = useState(false)

  useDismissable(open, onClose)

  useEffect(() => {
    if (!open) return
    setQuery('')
    const id = window.setTimeout(() => inputRef.current?.focus(), 20)
    return () => window.clearTimeout(id)
  }, [open])

  useEffect(() => {
    if (!open) return
    let active = true
    setLoading(true)
    const q = new URLSearchParams({
      exchange: venue,
      limit: '400',
    })
    if (isTestnet) q.set('testnet', 'true')
    fetch(`/api/symbols?${q.toString()}`)
      .then(async (res) => {
        if (!res.ok) throw new Error('symbols')
        return (await res.json()) as SymbolListResponse
      })
      .then((data) => {
        if (!active) return
        setRows(
          (data.symbols || []).map((row) => ({
            ...row,
            venue,
          }))
        )
      })
      .catch(() => {
        if (active) setRows([])
      })
      .finally(() => {
        if (active) setLoading(false)
      })
    return () => {
      active = false
    }
  }, [open, venue, isTestnet])

  const filtered = useMemo(() => {
    const term = query.trim().toLowerCase()
    const list = term
      ? rows.filter((row) =>
          `${row.symbol} ${row.display || ''} ${row.name || ''}`
            .toLowerCase()
            .includes(term)
        )
      : rows
    return list.slice(0, 40)
  }, [query, rows])

  if (!open) return null

  const go = (hit: Hit) => {
    const path = buildTradePath({ venue: hit.venue, symbol: hit.symbol })
    navigate(path)
    onClose()
  }

  return createPortal(
    <div
      className="strand-market-search-backdrop"
      role="presentation"
      onClick={onClose}
    >
      <div
        className="strand-market-search"
        role="dialog"
        aria-modal="true"
        aria-label={t('searchMarketsAria', language)}
        onClick={(event) => event.stopPropagation()}
      >
        <header>
          <Search size={16} />
          <input
            ref={inputRef}
            value={query}
            onChange={(event) => setQuery(event.target.value)}
            placeholder={t('searchMarketsPlaceholder', language)}
            aria-label={t('searchMarketsAria', language)}
          />
          <button type="button" onClick={onClose} aria-label="Close">
            <X size={16} />
          </button>
        </header>
        <div className="strand-market-search-venues">
          {VENUES.map((id) => (
            <button
              key={id}
              type="button"
              aria-pressed={venue === id}
              onClick={() => setVenue(id)}
            >
              {id}
            </button>
          ))}
        </div>
        <ul>
          {loading ? (
            <li className="strand-market-search-empty">
              {t('searchMarketsLoading', language)}
            </li>
          ) : null}
          {!loading && filtered.length === 0 ? (
            <li className="strand-market-search-empty">
              {t('searchMarketsEmpty', language)}
            </li>
          ) : null}
          {filtered.map((hit) => {
            const title = hit.display || hit.symbol
            const subtitle =
              hit.name && hit.name !== title && hit.name !== hit.symbol
                ? hit.name
                : hit.symbol !== title
                  ? hit.symbol
                  : ''
            return (
              <li key={`${hit.venue}-${hit.symbol}`}>
                <button type="button" onClick={() => go(hit)}>
                  <b>{title}</b>
                  {subtitle ? <span>{subtitle}</span> : null}
                  <small>
                    {hit.mark_price != null
                      ? hit.mark_price.toLocaleString(undefined, {
                          maximumFractionDigits: 4,
                        })
                      : '—'}
                  </small>
                </button>
              </li>
            )
          })}
        </ul>
      </div>
    </div>,
    document.body
  )
}
