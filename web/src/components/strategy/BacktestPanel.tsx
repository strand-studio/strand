import { useNavigate } from 'react-router'
import { isGuest, requireGuestLogin } from '../../lib/guest'
import { useEffect, useMemo, useState } from 'react'
import { Loader2, Target } from 'lucide-react'
import { api } from '../../lib/api'
import { notify } from '../../lib/notify'
import type { BacktestResult, BacktestTrade } from '../../lib/api/strategies'
import type { TraderInfo } from '../../types'

const text = (language: string, zh: string, en: string) =>
  language === 'zh' ? zh : en

const EXCHANGES = ['hyperliquid', 'binance', 'bybit', 'okx'] as const
const INTERVALS = ['15m', '1h', '4h', '1d'] as const
const BAR_OPTIONS = [300, 500, 1000] as const

const REASON_LABEL: Record<string, [string, string]> = {
  take_profit: ['止盈', 'take profit'],
  stop_loss: ['止损', 'stop loss'],
  signal_exit: ['信号反转', 'signal exit'],
  hard_gate_daily_loss: ['日亏闸门', 'daily-loss gate'],
  hard_gate_drawdown: ['回撤闸门', 'drawdown gate'],
  end_of_window: ['窗口结束', 'end of window'],
}

function reasonLabel(language: string, r: string) {
  const pair = REASON_LABEL[r]
  return pair ? text(language, pair[0], pair[1]) : r
}

function fmtTs(ms: number) {
  const d = new Date(ms)
  const pad = (n: number) => String(n).padStart(2, '0')
  return `${pad(d.getMonth() + 1)}-${pad(d.getDate())} ${pad(d.getHours())}:${pad(d.getMinutes())}`
}

function signed(v: number | undefined, suffix = '') {
  if (v == null || !Number.isFinite(v)) return '—'
  return `${v >= 0 ? '+' : ''}${v.toFixed(2)}${suffix}`
}

function tone(v: number | undefined) {
  if (v == null || v === 0) return 'text-strand-text'
  return v > 0 ? 'text-[#1f7a4d]' : 'text-[#b42318]'
}

function EquityChart({
  result,
}: {
  result: BacktestResult
}) {
  const pts = result.equity_curve || []
  const values = pts.map((p) => p.equity)
  if (values.length < 2) return null
  const min = Math.min(...values, result.initial_balance)
  const max = Math.max(...values, result.initial_balance)
  const span = Math.max(max - min, 1e-9)
  const w = 640
  const h = 140
  const x = (i: number) => (i / (pts.length - 1)) * w
  const y = (v: number) => h - ((v - min) / span) * (h - 12) - 6
  const path = pts
    .map((p, i) => `${i === 0 ? 'M' : 'L'}${x(i).toFixed(1)} ${y(p.equity).toFixed(1)}`)
    .join(' ')
  const baseY = y(result.initial_balance)
  const up = values[values.length - 1] >= result.initial_balance
  const gateTimes = new Set((result.gate_events || []).map((g) => g.time))
  return (
    <div className="rounded-lg border border-strand-border bg-strand-bg p-2">
      <svg viewBox={`0 0 ${w} ${h}`} className="h-36 w-full" role="img">
        <line
          x1={0}
          x2={w}
          y1={baseY}
          y2={baseY}
          stroke="currentColor"
          strokeOpacity={0.15}
          strokeDasharray="4 4"
        />
        <path
          d={path}
          fill="none"
          stroke={up ? '#1f7a4d' : '#b42318'}
          strokeWidth="2"
          strokeLinejoin="round"
        />
        {pts.map((p, i) => {
          if (!p.signal) return null
          const isGate = gateTimes.has(p.time) || p.signal.includes('hard_gate')
          const isEntry = p.signal.includes('enter_')
          const color = isGate
            ? '#c8860b'
            : isEntry
              ? '#295be8'
              : p.signal.includes('stop_loss')
                ? '#b42318'
                : '#1f7a4d'
          return (
            <circle
              key={`${p.time}-${i}`}
              cx={x(i)}
              cy={y(p.equity)}
              r={isGate ? 4 : 2.4}
              fill={color}
            >
              <title>
                {fmtTs(p.time)} · {p.signal} · ${p.equity.toFixed(2)}
              </title>
            </circle>
          )
        })}
      </svg>
      <div className="mt-1 flex flex-wrap justify-between gap-2 text-[10px] text-strand-text-muted">
        <span>${min.toFixed(0)}</span>
        <span className="flex gap-3">
          <span>
            <span className="text-[#295be8]">●</span> entry
          </span>
          <span>
            <span className="text-[#1f7a4d]">●</span> exit
          </span>
          <span>
            <span className="text-[#b42318]">●</span> stop
          </span>
          <span>
            <span className="text-[#c8860b]">●</span> gate
          </span>
        </span>
        <span>${max.toFixed(0)}</span>
      </div>
    </div>
  )
}

function TradeLog({
  trades,
  language,
}: {
  trades: BacktestTrade[]
  language: string
}) {
  const [showAll, setShowAll] = useState(false)
  const rows = showAll ? [...trades].reverse() : [...trades].reverse().slice(0, 12)
  if (trades.length === 0) return null
  return (
    <div>
      <div className="mb-1 flex items-center justify-between text-xs font-semibold text-strand-text">
        {text(language, '逐笔成交', 'Trade log')}
        {trades.length > 12 ? (
          <button
            type="button"
            className="text-[11px] font-normal text-strand-gold"
            onClick={() => setShowAll((v) => !v)}
          >
            {showAll
              ? text(language, '收起', 'Show recent')
              : text(language, `全部 ${trades.length} 笔`, `All ${trades.length}`)}
          </button>
        ) : null}
      </div>
      <div className="max-h-72 overflow-auto rounded-lg border border-strand-border">
        <table className="w-full text-[11px]">
          <thead className="sticky top-0 bg-strand-bg text-strand-text-muted">
            <tr>
              <th className="px-2 py-1 text-left font-normal">{text(language, '标的', 'Symbol')}</th>
              <th className="px-2 py-1 text-left font-normal">{text(language, '方向', 'Side')}</th>
              <th className="px-2 py-1 text-left font-normal">{text(language, '进场', 'Entry')}</th>
              <th className="px-2 py-1 text-left font-normal">{text(language, '出场', 'Exit')}</th>
              <th className="px-2 py-1 text-right font-normal">SL / TP</th>
              <th className="px-2 py-1 text-left font-normal">{text(language, '原因', 'Reason')}</th>
              <th className="px-2 py-1 text-right font-normal">PnL</th>
            </tr>
          </thead>
          <tbody>
            {rows.map((tr, i) => (
              <tr key={`${tr.symbol}-${tr.entry_time}-${i}`} className="border-t border-strand-border">
                <td className="px-2 py-1 font-semibold text-strand-text">{tr.symbol}</td>
                <td className={`px-2 py-1 ${tr.side === 'long' ? 'text-[#1f7a4d]' : 'text-[#b42318]'}`}>
                  {tr.side} {tr.leverage}×
                </td>
                <td className="px-2 py-1 text-strand-text-muted">
                  {fmtTs(tr.entry_time)} @ {tr.entry_price}
                </td>
                <td className="px-2 py-1 text-strand-text-muted">
                  {fmtTs(tr.exit_time)} @ {tr.exit_price}
                </td>
                <td className="px-2 py-1 text-right text-strand-text-muted">
                  {tr.stop_loss} / {tr.take_profit}
                </td>
                <td className="px-2 py-1 text-strand-text-muted">{reasonLabel(language, tr.reason)}</td>
                <td className={`px-2 py-1 text-right font-semibold ${tone(tr.pnl)}`}>
                  {signed(tr.pnl)}
                  <span className="ml-1 font-normal text-strand-text-muted">
                    ({signed(tr.pnl_pct, '%')})
                  </span>
                </td>
              </tr>
            ))}
          </tbody>
        </table>
      </div>
    </div>
  )
}

export function BacktestPanel({
  strategyId,
  language,
}: {
  strategyId?: string
  language: string
}) {
  const navigate = useNavigate()
  const [symbols, setSymbols] = useState('')
  const [exchange, setExchange] = useState<string>('hyperliquid')
  const [interval, setIntervalValue] = useState<string>('1h')
  const [bars, setBars] = useState<number>(500)
  const [initial, setInitial] = useState('1000')
  const [feeBps, setFeeBps] = useState('5')
  const [slipBps, setSlipBps] = useState('2')
  const [running, setRunning] = useState(false)
  const [result, setResult] = useState<BacktestResult | null>(null)
  const [mode, setMode] = useState<'rule' | 'ai'>('rule')
  const [traderId, setTraderId] = useState('')
  const [traders, setTraders] = useState<TraderInfo[]>([])
  const [configOpen, setConfigOpen] = useState(false)

  useEffect(() => {
    if (isGuest()) return
    void api
      .getTraders(true)
      .then((rows) => {
        const bound = strategyId
          ? rows.filter((tr) => !tr.strategy_id || tr.strategy_id === strategyId)
          : rows
        setTraders(bound)
        setTraderId((cur) => cur || bound[0]?.trader_id || '')
      })
      .catch(() => setTraders([]))
  }, [strategyId])

  const kpis = useMemo(() => {
    if (!result) return []
    const s = result.stats
    const excess =
      result.benchmark_pct != null ? result.total_pnl_pct - result.benchmark_pct : undefined
    return [
      { label: text(language, '收益', 'Return'), value: signed(result.total_pnl_pct, '%'), cls: tone(result.total_pnl_pct) },
      { label: text(language, '持有基准', 'Buy & hold'), value: signed(result.benchmark_pct, '%'), cls: 'text-strand-text' },
      { label: text(language, '超额', 'Excess'), value: signed(excess, '%'), cls: tone(excess) },
      { label: text(language, '期末权益', 'Final equity'), value: `$${result.final_equity.toFixed(2)}`, cls: 'text-strand-text' },
      { label: text(language, '成交笔数', 'Trades'), value: String(result.trades), cls: 'text-strand-text' },
      { label: text(language, '胜率', 'Win rate'), value: `${result.win_rate_pct.toFixed(1)}%`, cls: 'text-strand-text' },
      { label: text(language, '盈亏因子', 'Profit factor'), value: s ? (s.profit_factor >= 999 ? '∞' : s.profit_factor.toFixed(2)) : '—', cls: 'text-strand-text' },
      { label: text(language, '最大回撤', 'Max drawdown'), value: `${result.max_drawdown_pct.toFixed(2)}%`, cls: result.max_drawdown_pct > 0 ? 'text-[#b42318]' : 'text-strand-text' },
      { label: text(language, '持仓时间占比', 'Exposure'), value: result.exposure_pct != null ? `${result.exposure_pct.toFixed(0)}%` : '—', cls: 'text-strand-text' },
      { label: text(language, '手续费', 'Fees'), value: result.fees_total != null ? `$${result.fees_total.toFixed(2)}` : '—', cls: 'text-strand-text' },
    ]
  }, [result, language])

  async function run() {
    if (!strategyId) return
    if (isGuest()) {
      requireGuestLogin(navigate)
      return
    }
    setRunning(true)
    try {
      const list = symbols
        .split(/[,\s]+/)
        .map((s) => s.trim())
        .filter(Boolean)
      const res = await api.backtestStrategy(strategyId, {
        symbols: list.length ? list : undefined,
        exchange,
        interval,
        lookback_bars: bars,
        initial_balance: Number(initial) || 1000,
        fee_bps: Number(feeBps),
        slippage_bps: Number(slipBps),
        mode,
        trader_id: mode === 'ai' ? traderId : undefined,
      })
      setResult(res)
      notify.success(text(language, '回测完成', 'Backtest finished'))
    } catch (err) {
      notify.error(err instanceof Error ? err.message : String(err))
    } finally {
      setRunning(false)
    }
  }

  const input =
    'w-full rounded-lg border border-strand-border bg-strand-bg px-3 py-2 text-sm text-strand-text'

  return (
    <section className="rounded-lg border border-strand-border bg-strand-bg-lighter p-4">
      <div className="mb-3 flex flex-wrap items-start justify-between gap-3">
        <div>
          <div className="flex items-center gap-2 text-sm font-semibold text-strand-text">
            <Target className="h-4 w-4 text-strand-gold" />
            {mode === 'ai'
              ? text(language, '策略回测 · AI 决策回放', 'Backtest · AI decision replay')
              : text(language, '策略回测 · 规则回放', 'Backtest · rule replay')}
          </div>
          <div className="mt-1 max-w-2xl text-xs text-strand-text-muted">
            {mode === 'ai'
              ? text(
                  language,
                  '按该 Autopilot 已保存的历史 AI 决策逐根 K 线回放。开平仓来自决策记录；若决策带了止损止盈则沿用，否则回退到策略 ATR 与盈亏比。仍计入杠杆、仓位、保证金上限、手续费、滑点和硬闸。',
                  'Replay stored Autopilot decisions bar by bar. Opens and closes come from the decision log; decision stop-loss and take-profit are used when present, otherwise ATR stops with the strategy reward:risk. Leverage, sizing, margin cap, fees, slippage and hard gates still apply.'
                )
              : text(
                  language,
                  '按本策略的风控参数逐根 K 线回放：杠杆、仓位比例、保证金上限、最大持仓、ATR 止损与盈亏比止盈、手续费与滑点、日亏与回撤闸门。进场信号使用 EMA 交叉 + RSI 过滤，作为 AI 判断的确定性替身。',
                  "Bar-by-bar replay of this strategy's risk envelope: leverage, sizing, margin cap, max positions, ATR stops with the reward:risk target, fees, slippage, and both hard gates. Entries use EMA cross + RSI filter as a deterministic stand-in for the AI signal."
                )}
          </div>
        </div>
        <div className="flex flex-wrap items-center gap-2">
          <button
            type="button"
            onClick={() => setConfigOpen((v) => !v)}
            className="rounded-lg border border-strand-border px-3 py-2 text-sm font-semibold text-strand-text hover:border-strand-gold/40"
          >
            {configOpen
              ? text(language, '收起参数', 'Hide settings')
              : text(language, '设置回测参数', 'Set backtest options')}
          </button>
          <button
            type="button"
            disabled={running || !strategyId || (mode === 'ai' && !traderId)}
            onClick={() => void run()}
            className="inline-flex items-center gap-2 rounded-lg bg-strand-gold px-3 py-2 text-sm font-semibold text-strand-bg disabled:opacity-45"
          >
            {running ? <Loader2 className="h-4 w-4 animate-spin" /> : <Target className="h-4 w-4" />}
            {text(language, '运行回测', 'Run backtest')}
          </button>
        </div>
      </div>

      {configOpen ? (
      <div className="mb-3 grid gap-3 sm:grid-cols-2 lg:grid-cols-4">
        <label className="space-y-1.5">
          <span className="text-xs text-strand-text-muted">
            {text(language, '回放方式', 'Replay mode')}
          </span>
          <select
            value={mode}
            onChange={(e) => setMode(e.target.value as 'rule' | 'ai')}
            className={input}
          >
            <option value="rule">{text(language, '规则回放（EMA/RSI）', 'Rule replay (EMA/RSI)')}</option>
            <option value="ai">{text(language, 'AI 决策回放', 'AI decision replay')}</option>
          </select>
        </label>
        {mode === 'ai' ? (
          <label className="space-y-1.5">
            <span className="text-xs text-strand-text-muted">
              {text(language, 'Autopilot 账户', 'Autopilot')}
            </span>
            <select
              value={traderId}
              onChange={(e) => setTraderId(e.target.value)}
              className={input}
            >
              {traders.length === 0 ? (
                <option value="">{text(language, '还没有可回放的 Autopilot', 'No Autopilot to replay')}</option>
              ) : (
                traders.map((tr) => (
                  <option key={tr.trader_id} value={tr.trader_id}>
                    {tr.trader_name}
                  </option>
                ))
              )}
            </select>
          </label>
        ) : null}
        <label className="space-y-1.5 sm:col-span-2">
          <span className="text-xs text-strand-text-muted">
            {text(language, '标的（逗号分隔，最多 5 个；留空用策略币池）', 'Symbols (comma separated, up to 5; empty = strategy coins)')}
          </span>
          <input
            value={symbols}
            onChange={(e) => setSymbols(e.target.value)}
            placeholder="BTC, ETH, SOL"
            className={input}
          />
        </label>
        <label className="space-y-1.5">
          <span className="text-xs text-strand-text-muted">{text(language, '行情来源', 'Data venue')}</span>
          <select value={exchange} onChange={(e) => setExchange(e.target.value)} className={input}>
            {EXCHANGES.map((ex) => (
              <option key={ex} value={ex}>
                {ex}
              </option>
            ))}
          </select>
        </label>
        <label className="space-y-1.5">
          <span className="text-xs text-strand-text-muted">{text(language, '周期 · 根数', 'Interval · bars')}</span>
          <div className="flex gap-2">
            <select value={interval} onChange={(e) => setIntervalValue(e.target.value)} className={input}>
              {INTERVALS.map((iv) => (
                <option key={iv} value={iv}>
                  {iv}
                </option>
              ))}
            </select>
            <select value={bars} onChange={(e) => setBars(Number(e.target.value))} className={input}>
              {BAR_OPTIONS.map((b) => (
                <option key={b} value={b}>
                  {b}
                </option>
              ))}
            </select>
          </div>
        </label>
        <label className="space-y-1.5">
          <span className="text-xs text-strand-text-muted">{text(language, '初始资金 (USDT)', 'Initial (USDT)')}</span>
          <input value={initial} onChange={(e) => setInitial(e.target.value)} inputMode="decimal" className={input} />
        </label>
        <label className="space-y-1.5">
          <span className="text-xs text-strand-text-muted">{text(language, '手续费 (bps/边)', 'Fee (bps/side)')}</span>
          <input value={feeBps} onChange={(e) => setFeeBps(e.target.value)} inputMode="decimal" className={input} />
        </label>
        <label className="space-y-1.5">
          <span className="text-xs text-strand-text-muted">{text(language, '滑点 (bps)', 'Slippage (bps)')}</span>
          <input value={slipBps} onChange={(e) => setSlipBps(e.target.value)} inputMode="decimal" className={input} />
        </label>
      </div>
      ) : null}

      {result ? (
        <div className="space-y-4">
          <div className="text-[11px] text-strand-text-muted">
            {(result.symbols || [result.symbol]).join(' · ')} · {result.exchange} · {result.interval}
            {result.method === 'ai_decision_replay' && result.decision_cycles != null
              ? ` · ${text(language, `${result.decision_cycles} 个决策周期`, `${result.decision_cycles} decision cycles`)}`
              : ''}
            {result.trader_name ? ` · ${result.trader_name}` : ''}
            {result.window_start && result.window_end
              ? ` · ${new Date(result.window_start).toLocaleDateString()} → ${new Date(result.window_end).toLocaleDateString()}`
              : ''}
            {result.skipped && result.skipped.length > 0 ? (
              <span className="ml-2 text-[#c8860b]">
                {text(language, '跳过', 'Skipped')}:{' '}
                {result.skipped.map((s) => s.symbol).join(', ')}
              </span>
            ) : null}
          </div>
          <div className="grid grid-cols-2 gap-2 sm:grid-cols-5">
            {kpis.map((k) => (
              <div key={k.label} className="rounded-lg border border-strand-border bg-strand-bg px-3 py-2">
                <div className="text-[10px] uppercase tracking-wide text-strand-text-muted">{k.label}</div>
                <div className={`text-sm font-semibold ${k.cls}`}>{k.value}</div>
              </div>
            ))}
          </div>

          <EquityChart result={result} />

          {result.gate_events && result.gate_events.length > 0 ? (
            <div className="rounded-lg border border-[#c8860b]/40 bg-[#c8860b]/5 px-3 py-2 text-xs text-strand-text">
              <div className="mb-1 font-semibold text-[#c8860b]">
                {text(language, '硬风控闸门触发', 'Hard gates tripped')}
              </div>
              {result.gate_events.map((g, i) => (
                <div key={`${g.time}-${i}`}>
                  {fmtTs(g.time)} ·{' '}
                  {g.gate === 'max_drawdown'
                    ? text(language, `回撤 ${g.pct}% → 清仓并停止`, `drawdown ${g.pct}% → flatten and stop`)
                    : text(language, `日亏 ${g.pct}% → 清仓并暂停至次日`, `daily loss ${g.pct}% → flatten, pause until next day`)}{' '}
                  · ${g.equity.toFixed(2)}
                </div>
              ))}
            </div>
          ) : null}

          <div className="grid gap-3 lg:grid-cols-2">
            {result.per_symbol && result.per_symbol.length > 0 ? (
              <div>
                <div className="mb-1 text-xs font-semibold text-strand-text">
                  {text(language, '分标的', 'By symbol')}
                </div>
                <table className="w-full text-[11px]">
                  <thead className="text-strand-text-muted">
                    <tr>
                      <th className="py-1 text-left font-normal">{text(language, '标的', 'Symbol')}</th>
                      <th className="py-1 text-right font-normal">{text(language, '笔数', 'Trades')}</th>
                      <th className="py-1 text-right font-normal">{text(language, '胜率', 'Win')}</th>
                      <th className="py-1 text-right font-normal">PnL</th>
                      <th className="py-1 text-right font-normal">{text(language, '持有基准', 'B&H')}</th>
                    </tr>
                  </thead>
                  <tbody>
                    {result.per_symbol.map((s) => (
                      <tr key={s.symbol} className="border-t border-strand-border">
                        <td className="py-1 font-semibold text-strand-text">{s.symbol}</td>
                        <td className="py-1 text-right">{s.trades}</td>
                        <td className="py-1 text-right">{s.win_rate_pct.toFixed(0)}%</td>
                        <td className={`py-1 text-right font-semibold ${tone(s.pnl)}`}>{signed(s.pnl)}</td>
                        <td className="py-1 text-right text-strand-text-muted">{signed(s.benchmark_pct, '%')}</td>
                      </tr>
                    ))}
                  </tbody>
                </table>
              </div>
            ) : null}
            {result.stats ? (
              <div className="text-[11px] text-strand-text-muted">
                <div className="mb-1 text-xs font-semibold text-strand-text">
                  {text(language, '多空与出场', 'Sides & exits')}
                </div>
                <div>
                  {text(language, '多', 'Long')} {result.stats.long_trades} ·{' '}
                  <span className={tone(result.stats.long_pnl)}>{signed(result.stats.long_pnl)}</span>
                  {'  ·  '}
                  {text(language, '空', 'Short')} {result.stats.short_trades} ·{' '}
                  <span className={tone(result.stats.short_pnl)}>{signed(result.stats.short_pnl)}</span>
                </div>
                <div>
                  {text(language, '平均盈利', 'Avg win')} {signed(result.stats.avg_win)} ·{' '}
                  {text(language, '平均亏损', 'Avg loss')} {signed(result.stats.avg_loss)} ·{' '}
                  {text(language, '平均持有', 'Avg hold')} {result.stats.avg_bars_held} bars
                </div>
                <div className="mt-1 flex flex-wrap gap-1">
                  {Object.entries(result.stats.exit_reasons || {}).map(([r, n]) => (
                    <span key={r} className="rounded border border-strand-border bg-strand-bg px-1.5 py-0.5">
                      {reasonLabel(language, r)} {n}
                    </span>
                  ))}
                </div>
              </div>
            ) : null}
          </div>

          <TradeLog trades={result.trade_log || []} language={language} />

          {result.assumptions ? (
            <details className="text-[11px] text-strand-text-muted">
              <summary className="cursor-pointer">
                {text(language, '回放参数（取自策略风控）', 'Replay parameters (from strategy risk control)')}
              </summary>
              <div className="mt-1 grid grid-cols-2 gap-x-4 gap-y-0.5 sm:grid-cols-4">
                {Object.entries(result.assumptions).map(([k, v]) => (
                  <div key={k}>
                    {k}: <span className="text-strand-text">{String(v)}</span>
                  </div>
                ))}
              </div>
            </details>
          ) : null}
          {result.note ? <p className="text-[11px] text-strand-text-muted">{result.note}</p> : null}
        </div>
      ) : null}
    </section>
  )
}
