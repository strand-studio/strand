import { ChatKlineSpark } from '../charts/ChatKlineSpark'
import { useLanguage } from '../../contexts/LanguageContext'
import { t } from '../../i18n/translations'
import type { ChatMarketContextPayload } from '../../lib/api/chat'

function num(v: unknown): number | null {
  const n = typeof v === 'number' ? v : Number(v)
  return Number.isFinite(n) ? n : null
}

function fmtPx(v: number): string {
  const abs = Math.abs(v)
  if (abs >= 1000) return v.toLocaleString('en-US', { maximumFractionDigits: 2 })
  if (abs >= 1) return v.toFixed(4).replace(/0+$/, '').replace(/\.$/, '')
  return v.toPrecision(4)
}

/** Kline snapshot the server injected into the conversation. */
export function ChatContextCard({ ctx }: { ctx: ChatMarketContextPayload }) {
  const { language } = useLanguage()
  const s = ctx.summary || {}
  const last = num(s.last_close)
  const change = num(s.window_change_pct)
  const rsi = num(s.rsi14)
  const atrPct = num(s.atr14_pct)
  const rangePos = num(s.range_position_pct)
  const trend = typeof s.trend === 'string' ? s.trend : ''
  const chips: Array<{ label: string; value: string; tone?: 'up' | 'down' }> = []
  if (last != null) chips.push({ label: 'last', value: fmtPx(last) })
  if (change != null)
    chips.push({
      label: `${num(s.bars) ?? ''} bars`,
      value: `${change >= 0 ? '+' : ''}${change.toFixed(2)}%`,
      tone: change >= 0 ? 'up' : 'down',
    })
  if (trend)
    chips.push({
      label: 'trend',
      value: trend,
      tone: trend === 'up' ? 'up' : trend === 'down' ? 'down' : undefined,
    })
  if (rsi != null) chips.push({ label: 'RSI14', value: rsi.toFixed(1) })
  if (atrPct != null) chips.push({ label: 'ATR', value: `${atrPct.toFixed(2)}%` })
  if (rangePos != null)
    chips.push({ label: 'range pos', value: `${rangePos.toFixed(0)}%` })

  return (
    <div className="ai-chat-context-card">
      <div className="ai-chat-context-card-head">
        <span className="ai-chat-context-dot" aria-hidden />
        {t('aiChatContextCard', language, {
          symbol: ctx.symbol,
          exchange: ctx.exchange,
          interval: ctx.interval,
        })}
        {ctx.as_of ? (
          <small>{new Date(ctx.as_of).toLocaleTimeString()}</small>
        ) : null}
      </div>
      {chips.length > 0 ? (
        <div className="ai-chat-context-chips">
          {chips.map((c) => (
            <span key={c.label} className={c.tone ? `is-${c.tone}` : ''}>
              <em>{c.label}</em>
              {c.value}
            </span>
          ))}
        </div>
      ) : null}
      {ctx.candles && ctx.candles.length > 1 ? (
        <ChatKlineSpark symbol="" bars={ctx.candles} height={120} />
      ) : null}
    </div>
  )
}
