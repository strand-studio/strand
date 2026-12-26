import { useState } from 'react'
import { isGuest } from '../../lib/guest'
import { t, type Language } from '../../i18n/translations'
import { translateText } from '../../i18n/runtime'

export function TradeOrderTicket({
  language,
  venue,
  symbol,
  price,
  leverage,
  accountReady,
  busy,
  onLeverage,
  onReview,
  onConnect,
}: {
  language: Language
  venue: string
  symbol: string
  price: string
  leverage: number
  accountReady: boolean
  busy: boolean
  onLeverage: (value: number) => void
  onReview: (side: 'long' | 'short', size: string) => void
  onConnect: () => void
}) {
  const [side, setSide] = useState<'long' | 'short'>('long')
  const [kind, setKind] = useState<'market' | 'limit'>('market')
  const [size, setSize] = useState('')
  const [reduceOnly, setReduceOnly] = useState(false)
  const quote = venue === 'hyperliquid' ? 'USDC' : 'USDT'
  const mark = price === '—' ? '—' : Number(price).toLocaleString('en-US')

  return (
    <div className="trade-ticket">
      <div className="trade-ticket-sides">
        <button
          type="button"
          className={side === 'long' ? 'is-long' : ''}
          aria-pressed={side === 'long'}
          onClick={() => setSide('long')}
        >
          {t('tradeBuyLong', language)}
        </button>
        <button
          type="button"
          className={side === 'short' ? 'is-short' : ''}
          aria-pressed={side === 'short'}
          onClick={() => setSide('short')}
        >
          {t('tradeSellShort', language)}
        </button>
      </div>
      <div className="trade-ticket-kinds">
        <button
          type="button"
          aria-pressed={kind === 'market'}
          onClick={() => setKind('market')}
        >
          <span translate="no">
            {language === 'en'
              ? t('tradeMarket', language)
              : translateText('Market order', language)}
          </span>
        </button>
        <button
          type="button"
          aria-pressed={kind === 'limit'}
          onClick={() => setKind('limit')}
        >
          <span translate="no">
            {language === 'en'
              ? t('tradeLimit', language)
              : translateText('Limit order', language)}
          </span>
        </button>
      </div>
      <label>
        <span>{t('tradeLeverage', language)}</span>
        <select
          aria-label={t('tradeLeverage', language)}
          value={leverage}
          disabled={busy}
          onChange={(e) => onLeverage(Number(e.target.value))}
        >
          {[1, 2, 3, 5, 10, 20].map((value) => (
            <option key={value} value={value}>
              {value}x
            </option>
          ))}
        </select>
      </label>
      <label>
        <span>
          {t('tradeSize', language)} · {symbol}
        </span>
        <input
          aria-label={t('tradeSize', language)}
          inputMode="decimal"
          value={size}
          disabled={busy}
          placeholder="0.00"
          onChange={(e) => setSize(e.target.value)}
        />
      </label>
      <label className="trade-ticket-check">
        <input
          type="checkbox"
          checked={reduceOnly}
          onChange={(e) => setReduceOnly(e.target.checked)}
        />
        {t('tradeReduceOnly', language)}
      </label>
      <dl className="trade-ticket-meta">
        <div>
          <dt>{t('tradeMark', language)}</dt>
          <dd>{mark}</dd>
        </div>
        <div>
          <dt>{t('tradeQuote', language)}</dt>
          <dd>{quote}</dd>
        </div>
      </dl>
      {accountReady ? (
        <button
          type="button"
          className={side === 'long' ? 'trade-ticket-submit is-long' : 'trade-ticket-submit is-short'}
          disabled={busy}
          onClick={() => onReview(side, size)}
        >
          {t('tradeReviewDraft', language)}
        </button>
      ) : (
        <button
          type="button"
          className="trade-ticket-submit"
          disabled={busy}
          onClick={onConnect}
        >
          {isGuest() ? t('signIn', language) : t('tradeConnectAccount', language)}
        </button>
      )}
      <p className="trade-ticket-note">{t('pageTradeLiveNotice', language)}</p>
    </div>
  )
}
