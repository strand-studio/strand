import { useEffect, useState } from 'react'
import { t, type Language } from '../../i18n/translations'

type Health = 'checking' | 'online' | 'offline'

export function TradeStatusBar({
  language,
  venue,
  symbol,
  testnet,
  feedLive,
  bookLive,
}: {
  language: Language
  venue: string
  symbol: string
  testnet: boolean
  feedLive: boolean
  bookLive: boolean
}) {
  const [health, setHealth] = useState<Health>('checking')

  useEffect(() => {
    let active = true
    const ping = () => {
      fetch('/api/health')
        .then((res) => {
          if (!active) return
          setHealth(res.ok ? 'online' : 'offline')
        })
        .catch(() => {
          if (active) setHealth('offline')
        })
    }
    ping()
    const id = window.setInterval(ping, 15000)
    return () => {
      active = false
      window.clearInterval(id)
    }
  }, [])

  const tone =
    health === 'online' && feedLive ? 'is-ok' : health === 'offline' ? 'is-bad' : 'is-warn'

  return (
    <footer className="trade-status-bar" role="status">
      <span className={`trade-status-dot ${tone}`} aria-hidden="true" />
      <b>
        {health === 'online'
          ? t('tradeStatusOnline', language)
          : health === 'offline'
            ? t('tradeStatusOffline', language)
            : t('tradeStatusChecking', language)}
      </b>
      <span>
        {t('tradeStatusApi', language)}{' '}
        {health === 'online'
          ? t('tradeStatusOk', language)
          : health === 'offline'
            ? t('tradeStatusDown', language)
            : '…'}
      </span>
      <span>
        {t('tradeStatusFeed', language)}{' '}
        {feedLive ? t('tradeStatusLive', language) : t('tradeStatusStale', language)}
      </span>
      <span>
        {t('tradeStatusBook', language)}{' '}
        {bookLive ? t('tradeStatusLive', language) : t('tradeStatusStale', language)}
      </span>
      <span className="trade-status-right">
        {testnet ? t('tradeStatusTestnet', language) : t('tradeStatusMainnet', language)}
        {' · '}
        {venue} · {symbol}
      </span>
    </footer>
  )
}
