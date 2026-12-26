import { useEffect, useMemo, useRef, useState } from 'react'
import { createPortal } from 'react-dom'
import useSWR from 'swr'
import {
  CandlestickSeries,
  createChart,
  createSeriesMarkers,
  LineStyle,
  type IChartApi,
  type SeriesMarker,
  type UTCTimestamp,
} from 'lightweight-charts'
import { api } from '../../lib/api'
import { chartSurfaceColors, cssVar, observeChartTheme } from '../../lib/themeColors'
import { useLanguage } from '../../contexts/LanguageContext'
import type { DecisionAction, PositionReplayResponse } from '../../types'
import { DecisionCard } from '../trader/DecisionCard'

const UP = '#2E8B57'
const DN = '#D6433A'
const ACCENT = '#295be8'
const AMBER = '#c8860b'

const L = (lang: string, zh: string, en: string) => (lang === 'zh' ? zh : en)

function baseOf(sym: string) {
  return sym
    .toUpperCase()
    .replace(/^XYZ:/, '')
    .replace(/(-USDT-SWAP|_USDT|USDTM|USDT|USDC|USD)$/, '')
}

function fmtPx(v?: number) {
  if (v == null || !Number.isFinite(v) || v === 0) return '—'
  const a = Math.abs(v)
  if (a >= 1000) return v.toLocaleString('en-US', { maximumFractionDigits: 2 })
  if (a >= 1) return v.toFixed(4)
  return v.toPrecision(4)
}

function fmtWhen(ms: number) {
  const d = new Date(ms)
  const p = (n: number) => String(n).padStart(2, '0')
  return `${p(d.getMonth() + 1)}-${p(d.getDate())} ${p(d.getHours())}:${p(d.getMinutes())}`
}

function fmtHold(ms: number) {
  if (ms <= 0) return '—'
  const m = Math.round(ms / 60_000)
  if (m < 60) return `${m}m`
  const h = Math.floor(m / 60)
  if (h < 48) return `${h}h ${m % 60}m`
  return `${Math.floor(h / 24)}d ${h % 24}h`
}

function signed(v: number | undefined | null, suffix = '') {
  if (v == null || !Number.isFinite(v)) return '—'
  return `${v >= 0 ? '+' : ''}${v.toFixed(2)}${suffix}`
}

function ReplayChart({
  data,
  openAction,
}: {
  data: PositionReplayResponse
  openAction?: DecisionAction
}) {
  const ref = useRef<HTMLDivElement>(null)
  const chartRef = useRef<IChartApi | null>(null)
  const pos = data.position
  const long = !/short|sell/i.test(pos.side)

  useEffect(() => {
    const el = ref.current
    if (!el || data.candles.length < 2) return
    const surface = chartSurfaceColors()
    const chart = createChart(el, {
      width: el.clientWidth,
      height: 300,
      layout: { background: { color: 'transparent' }, textColor: surface.text },
      grid: {
        vertLines: { color: surface.grid },
        horzLines: { color: surface.grid },
      },
      rightPriceScale: { borderColor: surface.border },
      timeScale: { borderColor: surface.border, timeVisible: true, secondsVisible: false },
    })
    chartRef.current = chart
    const series = chart.addSeries(CandlestickSeries, {
      upColor: UP,
      downColor: DN,
      borderUpColor: UP,
      borderDownColor: DN,
      wickUpColor: UP,
      wickDownColor: DN,
    })
    // lightweight-charts renders UTC; shift so the axis matches the local times in the KPI cards.
    const toSec = (ms: number) =>
      (Math.floor(ms / 1000) - new Date(ms).getTimezoneOffset() * 60) as UTCTimestamp
    series.setData(
      data.candles.map((c) => ({
        time: toSec(c.time),
        open: c.open,
        high: c.high,
        low: c.low,
        close: c.close,
      }))
    )
    series.createPriceLine({
      price: pos.entry_price,
      color: ACCENT,
      lineWidth: 1,
      lineStyle: LineStyle.Solid,
      axisLabelVisible: true,
      title: 'entry',
    })
    const exitLine = pos.exit_price > 0
      ? series.createPriceLine({
        price: pos.exit_price,
        color: cssVar('--text-secondary', '#64748b'),
        lineWidth: 1,
        lineStyle: LineStyle.Solid,
        axisLabelVisible: true,
        title: 'exit',
      })
      : null
    if (openAction?.stop_loss) {
      series.createPriceLine({
        price: openAction.stop_loss,
        color: DN,
        lineWidth: 1,
        lineStyle: LineStyle.Dashed,
        axisLabelVisible: true,
        title: 'SL',
      })
    }
    if (openAction?.take_profit) {
      series.createPriceLine({
        price: openAction.take_profit,
        color: UP,
        lineWidth: 1,
        lineStyle: LineStyle.Dashed,
        axisLabelVisible: true,
        title: 'TP',
      })
    }

    // Snap marker times onto candle opens so they render.
    const iv = data.interval_ms || 60_000
    const snap = (ms: number) => toSec(Math.floor(ms / iv) * iv)
    const markers: SeriesMarker<UTCTimestamp>[] = [
      {
        time: snap(pos.entry_time),
        position: long ? 'belowBar' : 'aboveBar',
        color: ACCENT,
        shape: long ? 'arrowUp' : 'arrowDown',
        text: `${long ? 'LONG' : 'SHORT'} ${fmtPx(pos.entry_price)}`,
      },
    ]
    if (pos.exit_time > 0) {
      markers.push({
        time: snap(pos.exit_time),
        position: long ? 'aboveBar' : 'belowBar',
        color: pos.realized_pnl >= 0 ? UP : DN,
        shape: long ? 'arrowDown' : 'arrowUp',
        text: `EXIT ${fmtPx(pos.exit_price)}`,
      })
    }
    for (const c of data.cycles) {
      if (c.role === 'hold') continue
      markers.push({
        time: snap(c.timestamp_ms),
        position: 'inBar',
        color: c.role === 'open' ? ACCENT : AMBER,
        shape: 'circle',
        text: `#${c.record.cycle_number}`,
      })
    }
    const ex = data.excursion
    if (ex.mfe_at) {
      markers.push({
        time: snap(ex.mfe_at),
        position: long ? 'aboveBar' : 'belowBar',
        color: UP,
        shape: 'square',
        text: `MFE ${signed(ex.mfe_pct, '%')}`,
      })
    }
    if (ex.mae_at) {
      markers.push({
        time: snap(ex.mae_at),
        position: long ? 'belowBar' : 'aboveBar',
        color: DN,
        shape: 'square',
        text: `MAE ${signed(ex.mae_pct, '%')}`,
      })
    }
    markers.sort((a, b) => Number(a.time) - Number(b.time))
    createSeriesMarkers(series, markers)
    chart.timeScale().fitContent()

    const onResize = () => chart.applyOptions({ width: el.clientWidth })
    window.addEventListener('resize', onResize)
    const stopTheme = observeChartTheme(() => {
      const next = chartSurfaceColors()
      chart.applyOptions({
        layout: { textColor: next.text },
        grid: { vertLines: { color: next.grid }, horzLines: { color: next.grid } },
        rightPriceScale: { borderColor: next.border },
        timeScale: { borderColor: next.border },
      })
      exitLine?.applyOptions({ color: cssVar('--text-secondary', '#64748b') })
    })
    return () => {
      stopTheme()
      window.removeEventListener('resize', onResize)
      chart.remove()
      chartRef.current = null
    }
  }, [data, openAction, long, pos])

  if (data.candles.length < 2) {
    return (
      <div style={{ padding: 16, fontSize: 12, color: 'var(--text-tertiary)' }}>
        {data.kline_error || 'No candles for this window.'}
      </div>
    )
  }
  return <div ref={ref} style={{ width: '100%', height: 300 }} />
}

function EquityStrip({ points }: { points: Array<{ time: number; equity: number }> }) {
  if (points.length < 2) return null
  const vals = points.map((p) => p.equity)
  const min = Math.min(...vals)
  const max = Math.max(...vals)
  const span = Math.max(max - min, 1e-9)
  const w = 600
  const h = 48
  const d = vals
    .map((v, i) => `${i ? 'L' : 'M'}${((i / (vals.length - 1)) * w).toFixed(1)} ${(h - ((v - min) / span) * (h - 6) - 3).toFixed(1)}`)
    .join(' ')
  return (
    <svg viewBox={`0 0 ${w} ${h}`} style={{ width: '100%', height: 48 }}>
      <path d={d} fill="none" stroke={vals[vals.length - 1] >= vals[0] ? UP : DN} strokeWidth={1.6} />
    </svg>
  )
}

export function PositionReplayModal({
  traderId,
  positionId,
  onClose,
}: {
  traderId: string
  positionId: number
  onClose: () => void
}) {
  const { language } = useLanguage()
  const [openCycle, setOpenCycle] = useState<number | null>(null)
  const { data, error, isLoading } = useSWR(
    ['position-replay', traderId, positionId],
    () => api.getPositionReplay(traderId, positionId),
    { revalidateOnFocus: false, shouldRetryOnError: false }
  )

  useEffect(() => {
    const onKey = (e: KeyboardEvent) => {
      if (e.key === 'Escape') onClose()
    }
    window.addEventListener('keydown', onKey)
    return () => window.removeEventListener('keydown', onKey)
  }, [onClose])

  const base = data ? baseOf(data.position.symbol) : ''
  const openAction = useMemo(() => {
    if (!data) return undefined
    for (const c of data.cycles) {
      const a = (c.record.decisions ?? []).find(
        (x) => baseOf(x.symbol) === base && x.action.startsWith('open')
      )
      if (a) return a
    }
    return undefined
  }, [data, base])

  const pos = data?.position
  const long = pos ? !/short|sell/i.test(pos.side) : true
  const ex = data?.excursion

  return createPortal(
    <div
      role="dialog"
      aria-modal="true"
      onClick={onClose}
      style={{
        position: 'fixed',
        inset: 0,
        zIndex: 10000,
        background: 'rgba(10,16,28,0.45)',
        display: 'flex',
        alignItems: 'flex-start',
        justifyContent: 'center',
        padding: '48px 16px',
        overflowY: 'auto',
      }}
    >
      <div
        onClick={(e) => e.stopPropagation()}
        style={{
          width: 'min(980px, 100%)',
          background: 'var(--panel-bg)',
          color: 'var(--text-primary)',
          border: '1px solid var(--panel-border)',
          borderRadius: 12,
          boxShadow: '0 24px 64px rgba(0,0,0,0.25)',
          overflow: 'hidden',
        }}
      >
        <div
          style={{
            display: 'flex',
            alignItems: 'center',
            gap: 12,
            padding: '14px 18px',
            borderBottom: '1px solid var(--panel-border)',
          }}
        >
          <strong style={{ fontSize: 15 }}>
            {L(language, '仓位回放', 'Position replay')}
            {pos ? ` · ${base}` : ''}
          </strong>
          {pos ? (
            <span style={{ fontSize: 12, color: long ? UP : DN, fontWeight: 600 }}>
              {long ? 'LONG' : 'SHORT'} {pos.leverage}×
            </span>
          ) : null}
          {data ? (
            <span style={{ fontSize: 11, color: 'var(--text-tertiary)' }}>
              {data.exchange} · {data.interval}
            </span>
          ) : null}
          <button
            type="button"
            onClick={onClose}
            aria-label="Close"
            style={{
              marginLeft: 'auto',
              border: '1px solid var(--panel-border)',
              background: 'transparent',
              color: 'var(--text-secondary)',
              borderRadius: 6,
              padding: '2px 10px',
              cursor: 'pointer',
            }}
          >
            Esc
          </button>
        </div>

        {isLoading ? (
          <div style={{ padding: 24, fontSize: 13, color: 'var(--text-tertiary)' }}>
            {L(language, '加载回放数据…', 'Loading replay…')}
          </div>
        ) : error || !data || !pos || !ex ? (
          <div style={{ padding: 24, fontSize: 13, color: DN }}>
            {error instanceof Error ? error.message : L(language, '回放数据加载失败', 'Replay failed to load')}
          </div>
        ) : (
          <div style={{ padding: '14px 18px 18px', display: 'grid', gap: 14 }}>
            <div
              style={{
                display: 'grid',
                gridTemplateColumns: 'repeat(auto-fit, minmax(120px, 1fr))',
                gap: 8,
              }}
            >
              {[
                [L(language, '进场', 'Entry'), `${fmtPx(pos.entry_price)}`, fmtWhen(pos.entry_time)],
                [
                  L(language, '出场', 'Exit'),
                  pos.exit_price > 0 ? fmtPx(pos.exit_price) : L(language, '持仓中', 'open'),
                  pos.exit_time > 0 ? fmtWhen(pos.exit_time) : '',
                ],
                [L(language, '持仓时长', 'Hold'), fmtHold((pos.exit_time || Date.now()) - pos.entry_time), pos.close_reason || ''],
                [
                  L(language, '已实现', 'Realized'),
                  signed(pos.realized_pnl),
                  `${L(language, '手续费', 'fee')} ${pos.fee.toFixed(2)}`,
                ],
                [L(language, '价格变动', 'Price move'), signed(ex.price_move_pct, '%'), `× ${pos.leverage} = ${signed(ex.price_move_pct * pos.leverage, '%')}`],
                ['MFE', signed(ex.mfe_pct, '%'), `${L(language, '保证金', 'margin')} ${signed(ex.mfe_on_margin_pct, '%')}`],
                ['MAE', signed(ex.mae_pct, '%'), `${L(language, '保证金', 'margin')} ${signed(ex.mae_on_margin_pct, '%')}`],
                [L(language, '捕获率', 'Captured'), ex.mfe_pct > 0 ? `${ex.captured_pct.toFixed(0)}%` : '—', L(language, '占最大有利波动', 'of MFE')],
              ].map(([label, value, sub]) => (
                <div
                  key={label}
                  style={{
                    border: '1px solid var(--panel-border)',
                    borderRadius: 8,
                    padding: '6px 10px',
                    background: 'var(--background)',
                  }}
                >
                  <div style={{ fontSize: 10, color: 'var(--text-tertiary)', textTransform: 'uppercase' }}>{label}</div>
                  <div style={{ fontSize: 14, fontWeight: 600 }}>{value}</div>
                  {sub ? <div style={{ fontSize: 10, color: 'var(--text-tertiary)' }}>{sub}</div> : null}
                </div>
              ))}
            </div>

            <ReplayChart data={data} openAction={openAction} />

            {data.equity.length > 1 ? (
              <div>
                <div style={{ fontSize: 11, color: 'var(--text-tertiary)', marginBottom: 2 }}>
                  {L(language, '同期账户权益', 'Account equity over the window')}
                </div>
                <EquityStrip points={data.equity} />
              </div>
            ) : null}

            <div>
              <div style={{ fontSize: 12, fontWeight: 600, marginBottom: 6 }}>
                {L(language, 'AI 决策周期', 'AI decision cycles')} · {data.cycles.length}
              </div>
              {data.cycles.length === 0 ? (
                <div style={{ fontSize: 12, color: 'var(--text-tertiary)' }}>
                  {L(
                    language,
                    '这个时间窗口内没有涉及该标的的决策记录（可能是手动平仓或交易所侧止损）。',
                    'No cycles in this window mention this symbol (manual close or exchange-side stop).'
                  )}
                </div>
              ) : (
                <div style={{ display: 'grid', gap: 4 }}>
                  {data.cycles.map((c) => {
                    const acts = (c.record.decisions ?? []).filter((a) => baseOf(a.symbol) === base)
                    const isOpen = openCycle === c.record.cycle_number
                    const roleColor = c.role === 'open' ? ACCENT : c.role === 'close' ? AMBER : 'var(--text-tertiary)'
                    return (
                      <div key={`${c.record.cycle_number}-${c.timestamp_ms}`}>
                        <button
                          type="button"
                          onClick={() => setOpenCycle(isOpen ? null : c.record.cycle_number)}
                          style={{
                            width: '100%',
                            display: 'flex',
                            alignItems: 'center',
                            gap: 10,
                            textAlign: 'left',
                            fontSize: 12,
                            padding: '6px 10px',
                            border: '1px solid var(--panel-border)',
                            borderLeft: `3px solid ${roleColor}`,
                            borderRadius: 6,
                            background: isOpen ? 'var(--background)' : 'transparent',
                            color: 'var(--text-primary)',
                            cursor: 'pointer',
                          }}
                        >
                          <span style={{ fontWeight: 600, minWidth: 70 }}>#{c.record.cycle_number}</span>
                          <span style={{ color: 'var(--text-tertiary)', minWidth: 90 }}>{fmtWhen(c.timestamp_ms)}</span>
                          <span style={{ color: roleColor, fontWeight: 600, minWidth: 44 }}>{c.role}</span>
                          <span style={{ flex: 1, minWidth: 0, overflow: 'hidden', textOverflow: 'ellipsis', whiteSpace: 'nowrap' }}>
                            {acts.length
                              ? acts
                                  .map((a) => `${a.action}${a.confidence ? ` · conf ${a.confidence}` : ''}${a.reasoning ? ` — ${a.reasoning}` : ''}`)
                                  .join(' | ')
                              : L(language, '持有观察', 'held / observed')}
                          </span>
                          {c.unrealized_pnl != null ? (
                            <span style={{ color: c.unrealized_pnl >= 0 ? UP : DN, fontWeight: 600 }}>
                              uPnL {signed(c.unrealized_pnl)}
                            </span>
                          ) : null}
                          <span style={{ color: 'var(--text-tertiary)' }}>{isOpen ? '▾' : '▸'}</span>
                        </button>
                        {isOpen ? (
                          <div style={{ marginTop: 6 }}>
                            <DecisionCard decision={c.record} language={language} />
                          </div>
                        ) : null}
                      </div>
                    )
                  })}
                </div>
              )}
            </div>
          </div>
        )}
      </div>
    </div>,
    document.body
  )
}
