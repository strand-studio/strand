import { memo, useEffect, useRef, useState } from 'react'
import { planningAPI } from '../../lib/planning'
import { isGuest } from '../../lib/guest'
import { GuestSignIn } from '../auth/GuestSignIn'
import { formatRequestError } from '../../lib/requestErrors'

export interface PluginManifest {
  id: string
  name: string
  description: string
  enabled: boolean
}
export interface PluginResult {
  plugin: string
  venue: string
  symbol: string
  source: string
  observed: string
  notice: string
  metrics: { key: string; label: string; value: string; unit: string }[]
}
const num = (n: string | number) =>
  Number(n).toLocaleString('zh-CN', { maximumFractionDigits: 4 })

export const PlanningDataPanel = memo(function PlanningDataPanel({
  exchangeID,
  symbol,
  venue,
  onWindowChange,
}: {
  exchangeID: string
  symbol: string
  venue: string
  onWindowChange?: (window: string) => void
}) {
  const [opened, setOpened] = useState(false),
    [items, setItems] = useState<PluginManifest[]>([]),
    [error, setError] = useState(''),
    [result, setResult] = useState<PluginResult | null>(null),
    [busy, setBusy] = useState(false),
    [windowDays, setWindow] = useState('7d')
  const serial = useRef(0)
  useEffect(() => {
    serial.current++
    setResult(null)
    setError('')
    setBusy(false)
    return () => {
      serial.current++
    }
  }, [exchangeID, symbol, windowDays])
  useEffect(() => {
    if (!opened || isGuest()) return
    let alive = true
    planningAPI<PluginManifest[]>('data-plugins')
      .then((rows) => {
        if (alive) setItems(rows)
      })
      .catch((e) => alive && setError(formatRequestError(e, 'en')))
    return () => {
      alive = false
    }
  }, [opened])
  async function toggle(item: PluginManifest) {
    const version = ++serial.current
    setBusy(true)
    setError('')
    setResult(null)
    try {
      const rows = await planningAPI<PluginManifest[]>('data-plugins', {
        id: item.id,
        enabled: !item.enabled,
      })
      if (version === serial.current) setItems(rows)
    } catch (e) {
      if (version === serial.current) setError(formatRequestError(e, 'en'))
    } finally {
      if (version === serial.current) setBusy(false)
    }
  }
  async function read(item: PluginManifest) {
    const version = ++serial.current
    setBusy(true)
    setError('')
    setResult(null)
    try {
      const q = new URLSearchParams({
        exchange_id: exchangeID,
        venue,
        symbol,
        plugin: item.id,
        window: windowDays,
      })
      const r = await planningAPI<PluginResult>('plugin-data?' + q)
      if (r.symbol !== symbol || r.venue !== venue)
        throw new Error('Component data does not match the selected market')
      if (version === serial.current) setResult(r)
    } catch (e) {
      if (version === serial.current) setError(formatRequestError(e, 'en'))
    } finally {
      if (version === serial.current) setBusy(false)
    }
  }
  return (
    <details
      className="planning-tools planning-data-panel"
      onToggle={(e) => setOpened(e.currentTarget.open)}
    >
      <summary>Data plugins · Funding and open interest</summary>
      {opened && isGuest() && (
        <p>
          <GuestSignIn />
        </p>
      )}
      {opened && !isGuest() && (
        <>
          <p>
            Enable a source to make it available to the planning assistant.
            These reads cannot place orders; results are cached for five
            minutes.
          </p>
          <label>
            Time window
            <select
              aria-label="Plugin time window"
              value={windowDays}
              onChange={(e) => {
                setWindow(e.target.value)
                onWindowChange?.(e.target.value)
              }}
            >
              <option value="7d">Last 7 days</option>
              <option value="30d">Last 30 days</option>
            </select>
          </label>
          {items.length === 0 && !error ? (
            <p role="status">No data plugins are available for this market yet.</p>
          ) : null}
          <div className="planning-plugin-switches">
            {items.map((item) => (
              <div key={item.id}>
                <label>
                  <input
                    type="checkbox"
                    checked={item.enabled}
                    disabled={busy}
                    onChange={() => toggle(item)}
                  />
                  {item.name}
                </label>
                <small>{item.description}</small>
                <button
                  disabled={busy || !item.enabled}
                  onClick={() => read(item)}
                >
                  Read and display
                </button>
              </div>
            ))}
          </div>
          {busy && <p role="status">Loading component…</p>}
          {error && (
            <p role="alert" className="stop-text">
              {error}
            </p>
          )}
          {result && (
            <section aria-label="Current plugin data">
              <div className="planning-plugin-metrics">
                {result.metrics.map((m) => (
                  <div key={m.key}>
                    <small>{m.label}</small>
                    <b>
                      {m.unit === 'fraction'
                        ? num(Number(m.value) * 100) + '%'
                        : num(m.value) + ' ' + m.unit}
                    </b>
                  </div>
                ))}
              </div>
              <p>{result.notice}</p>
              <small>
                Source {result.source} · Received at{' '}
                {new Date(result.observed).toLocaleString()}
              </small>
            </section>
          )}
        </>
      )}
    </details>
  )
})
