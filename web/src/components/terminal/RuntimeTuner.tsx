import { useEffect, useMemo, useState } from 'react'
import { api } from '../../lib/api'
import { confirmToast, notify } from '../../lib/notify'
import { ApiError } from '../../lib/httpClient'
import { useLanguage } from '../../contexts/LanguageContext'
import { t } from '../../i18n/translations'
import type {
  TraderConfigData,
  TraderRuntimePatch,
  TraderRuntimeResult,
} from '../../types'

type FieldKey = keyof TraderRuntimePatch

interface FieldDef {
  key: FieldKey
  zh: string
  en: string
  unit?: string
  step: number
  min: number
  max: number
  /** UI shows percent for fractions stored 0..1. */
  pct?: boolean
}

const FIELDS: FieldDef[] = [
  { key: 'scan_interval_minutes', zh: '扫描间隔', en: 'Scan interval', unit: 'min', step: 1, min: 1, max: 1440 },
  { key: 'btc_eth_leverage', zh: 'BTC/ETH 杠杆', en: 'BTC/ETH leverage', unit: '×', step: 1, min: 1, max: 20 },
  { key: 'altcoin_leverage', zh: '山寨币杠杆', en: 'Altcoin leverage', unit: '×', step: 1, min: 1, max: 20 },
  { key: 'max_positions', zh: '最大持仓数', en: 'Max positions', step: 1, min: 1, max: 8 },
  { key: 'max_margin_usage', zh: '保证金上限', en: 'Margin cap', unit: '%', step: 5, min: 10, max: 100, pct: true },
  { key: 'btc_eth_position_ratio', zh: 'BTC/ETH 单仓比例', en: 'BTC/ETH size ratio', unit: '× eq', step: 0.5, min: 0.5, max: 10 },
  { key: 'altcoin_position_ratio', zh: '山寨单仓比例', en: 'Alt size ratio', unit: '× eq', step: 0.5, min: 0.5, max: 10 },
  { key: 'min_confidence', zh: '最低置信度', en: 'Min confidence', step: 5, min: 50, max: 100 },
  { key: 'min_risk_reward_ratio', zh: '最低盈亏比', en: 'Min reward:risk', step: 0.5, min: 1, max: 10 },
  { key: 'daily_loss_limit_pct', zh: '日亏闸门', en: 'Daily-loss gate', unit: '%', step: 1, min: 0, max: 100 },
  { key: 'max_drawdown_pct', zh: '回撤闸门', en: 'Drawdown gate', unit: '%', step: 1, min: 0, max: 100 },
]

function currentValues(cfg?: TraderConfigData): Partial<Record<FieldKey, number>> {
  const rc = cfg?.risk_control ?? {}
  return {
    scan_interval_minutes: cfg?.scan_interval_minutes,
    btc_eth_leverage: rc.btc_eth_leverage ?? cfg?.btc_eth_leverage,
    altcoin_leverage: rc.altcoin_leverage ?? cfg?.altcoin_leverage,
    max_positions: rc.max_positions ?? cfg?.max_positions,
    max_margin_usage: rc.max_margin_usage ?? cfg?.max_margin_usage,
    btc_eth_position_ratio: rc.btc_eth_position_ratio,
    altcoin_position_ratio: rc.altcoin_position_ratio,
    min_confidence: rc.min_confidence,
    min_risk_reward_ratio: rc.min_risk_reward_ratio,
    daily_loss_limit_pct: rc.daily_loss_limit_pct ?? cfg?.daily_loss_limit_pct,
    max_drawdown_pct: rc.max_drawdown_pct ?? cfg?.max_drawdown_limit_pct,
  }
}

const toUi = (f: FieldDef, v?: number) =>
  v == null ? '' : String(f.pct ? Math.round(v * 100) : v)
const fromUi = (f: FieldDef, s: string) => {
  const n = Number(s)
  if (!Number.isFinite(n)) return undefined
  return f.pct ? n / 100 : n
}

/**
 * Live-tunable Autopilot parameters. Risk fields patch the bound strategy, and
 * every loaded trader on that strategy reloads it before its next cycle.
 */
export function RuntimeTuner({
  traderId,
  config,
  running,
  onApplied,
}: {
  traderId: string
  config?: TraderConfigData
  running: boolean
  onApplied: (res: TraderRuntimeResult) => void
}) {
  const { language } = useLanguage()
  const zh = language === 'zh'
  const [open, setOpen] = useState(false)
  const [draft, setDraft] = useState<Partial<Record<FieldKey, string>>>({})
  const [saving, setSaving] = useState(false)
  const [last, setLast] = useState<TraderRuntimeResult | null>(null)
  const current = useMemo(() => currentValues(config), [config])

  useEffect(() => {
    if (!open) return
    const next: Partial<Record<FieldKey, string>> = {}
    for (const f of FIELDS) next[f.key] = toUi(f, current[f.key])
    setDraft(next)
  }, [open, current])

  const changes = useMemo(() => {
    const out: Array<{ f: FieldDef; from?: number; to: number }> = []
    for (const f of FIELDS) {
      const raw = draft[f.key]
      if (raw == null || raw === '') continue
      const v = fromUi(f, raw)
      if (v == null) continue
      const cur = current[f.key]
      if (cur != null && Math.abs(cur - v) < 1e-9) continue
      out.push({ f, from: cur, to: v })
    }
    return out
  }, [draft, current])

  const invalid = changes.find(
    ({ f, to }) => {
      const ui = f.pct ? to * 100 : to
      return ui < f.min || ui > f.max
    }
  )

  async function apply() {
    if (!changes.length || invalid) return
    const summary = changes
      .map(({ f, from, to }) => `${zh ? f.zh : f.en}: ${toUi(f, from) || '—'} → ${toUi(f, to)}${f.unit ?? ''}`)
      .join('\n')
    const ok = await confirmToast(
      `${summary}\n\n${
        running
          ? zh
            ? '运行中的 Autopilot 会在下一周期使用新参数；共用同一策略的其他 Autopilot 也会同步。'
            : 'The running Autopilot uses these from its next cycle; other Autopilots on the same strategy pick them up too.'
          : zh
            ? '参数会写入绑定策略，下次启动生效。'
            : 'Saved to the bound strategy; applies on next start.'
      }`,
      {
        title: zh ? '应用运行参数' : 'Apply runtime parameters',
        okText: zh ? '应用' : 'Apply',
      }
    )
    if (!ok) return
    const body: TraderRuntimePatch = {}
    for (const { f, to } of changes) body[f.key] = to
    setSaving(true)
    try {
      const res = await api.patchTraderRuntime(traderId, body)
      setLast(res)
      onApplied(res)
      notify.success(
        res.applied_live
          ? zh
            ? '已热更新到运行中的 Autopilot'
            : 'Applied live to the running Autopilot'
          : zh
            ? '已保存到策略'
            : 'Saved to strategy'
      )
    } catch (err) {
      if (err instanceof ApiError && err.errorKey) {
        const keyed = t(err.errorKey, language)
        notify.error(keyed !== err.errorKey ? keyed : err.message)
      } else {
        notify.error(err instanceof Error ? err.message : String(err))
      }
    } finally {
      setSaving(false)
    }
  }

  const cellInput = {
    width: '100%',
    background: 'var(--tm-panel)',
    color: 'var(--tm-ink)',
    border: '1px solid var(--tm-hair)',
    borderRadius: 0,
    fontSize: 11,
    padding: '2px 4px',
  } as const

  return (
    <div className="tm-mono" style={{ marginTop: 10, fontSize: 10 }}>
      <button
        type="button"
        onClick={() => setOpen((v) => !v)}
        className="tm-mono"
        style={{
          width: '100%',
          display: 'flex',
          alignItems: 'center',
          gap: 6,
          padding: '4px 6px',
          border: '1px solid var(--tm-hair)',
          background: 'transparent',
          color: 'var(--tm-ink)',
          cursor: 'pointer',
          fontSize: 10,
        }}
      >
        <span className="tm-px" style={{ fontSize: 11 }}>
          {zh ? '运行参数' : 'Runtime'}
        </span>
        <span className="tm-sc">
          {running
            ? zh
              ? '热更新 · 下一周期生效'
              : 'live · next cycle'
            : zh
              ? '写入策略 · 下次启动生效'
              : 'saved · next start'}
        </span>
        <span style={{ marginLeft: 'auto', color: 'var(--tm-muted)' }}>{open ? '▾' : '▸'}</span>
      </button>
      {open ? (
        <div style={{ border: '1px solid var(--tm-hair)', borderTop: 0, padding: '6px 6px 8px' }}>
          {!config?.strategy_id ? (
            <div className="tm-sc" style={{ marginBottom: 6, color: 'var(--tm-dn)' }}>
              {zh ? '未绑定策略，只能调整扫描间隔。' : 'No strategy bound — only the scan interval is adjustable.'}
            </div>
          ) : null}
          <div style={{ display: 'grid', gridTemplateColumns: 'minmax(0,1fr) 72px', gap: '3px 8px', alignItems: 'center' }}>
            {FIELDS.filter((f) => f.key === 'scan_interval_minutes' || config?.strategy_id).map((f) => {
              const changed = changes.some((c) => c.f.key === f.key)
              return (
                <label key={f.key} style={{ display: 'contents' }}>
                  <span style={{ color: changed ? 'var(--tm-ink)' : 'var(--tm-ink-2)', fontWeight: changed ? 600 : 400 }}>
                    {zh ? f.zh : f.en}
                    {f.unit ? <span style={{ color: 'var(--tm-muted)' }}> {f.unit}</span> : null}
                    {f.key === 'daily_loss_limit_pct' || f.key === 'max_drawdown_pct' ? (
                      <span style={{ color: 'var(--tm-muted)' }}> · 0 = off</span>
                    ) : null}
                  </span>
                  <input
                    type="number"
                    step={f.step}
                    min={f.min}
                    max={f.max}
                    value={draft[f.key] ?? ''}
                    onChange={(e) => setDraft((d) => ({ ...d, [f.key]: e.target.value }))}
                    style={{ ...cellInput, borderColor: changed ? 'var(--tm-ink)' : 'var(--tm-hair)' }}
                  />
                </label>
              )
            })}
          </div>
          {invalid ? (
            <div style={{ marginTop: 6, color: 'var(--tm-dn)' }}>
              {zh ? invalid.f.zh : invalid.f.en}: {invalid.f.min}–{invalid.f.max}
            </div>
          ) : null}
          <div style={{ display: 'flex', gap: 6, marginTop: 8, alignItems: 'center' }}>
            <span className="tm-sc">
              {changes.length
                ? zh
                  ? `${changes.length} 项改动`
                  : `${changes.length} change${changes.length > 1 ? 's' : ''}`
                : zh
                  ? '无改动'
                  : 'no changes'}
            </span>
            <button
              type="button"
              disabled={!changes.length || saving}
              onClick={() => {
                const next: Partial<Record<FieldKey, string>> = {}
                for (const f of FIELDS) next[f.key] = toUi(f, current[f.key])
                setDraft(next)
              }}
              className="tm-mono"
              style={{
                marginLeft: 'auto',
                fontSize: 9,
                padding: '2px 6px',
                border: '1px solid var(--tm-hair)',
                background: 'transparent',
                color: 'var(--tm-muted)',
                cursor: changes.length ? 'pointer' : 'default',
              }}
            >
              {zh ? '还原' : 'Reset'}
            </button>
            <button
              type="button"
              disabled={!changes.length || saving || Boolean(invalid)}
              onClick={() => void apply()}
              className="tm-mono"
              style={{
                fontSize: 9,
                padding: '2px 8px',
                border: '1px solid var(--tm-up)',
                background: changes.length && !invalid ? 'var(--tm-up)' : 'transparent',
                color: changes.length && !invalid ? '#fff' : 'var(--tm-muted)',
                cursor: changes.length && !invalid ? 'pointer' : 'default',
              }}
            >
              {saving ? '…' : zh ? '应用' : 'Apply'}
            </button>
          </div>
          {last?.shared_traders && last.shared_traders.length > 0 ? (
            <div className="tm-sc" style={{ marginTop: 6 }}>
              {zh ? '同步到共用策略的 Autopilot：' : 'Also applied to Autopilots on this strategy: '}
              {last.shared_traders
                .map((s) => `${s.trader_name}${s.reloaded ? ' ✓' : ''}`)
                .join(', ')}
            </div>
          ) : null}
        </div>
      ) : null}
    </div>
  )
}
