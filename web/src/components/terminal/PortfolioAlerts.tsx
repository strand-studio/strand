import { Link } from 'react-router'
import type { ExchangeAccountState, SystemStatus, TraderInfo } from '../../types'
import { buildResourcesConfigurePath } from '../../router/paths'

type Alert = {
  id: string
  level: 'warn' | 'bad'
  text: string
  href?: string
}

export function PortfolioAlerts({
  language,
  trader,
  status,
  exchangeState,
  exchangeId,
}: {
  language: string
  trader?: TraderInfo
  status?: SystemStatus
  exchangeState?: ExchangeAccountState
  exchangeId?: string
}) {
  const zh = language === 'zh'
  const alerts: Alert[] = []
  const fix = exchangeId
    ? buildResourcesConfigurePath({ kind: 'exchange', id: exchangeId })
    : undefined

  if (status?.safe_mode) {
    alerts.push({
      id: 'safe',
      level: 'bad',
      text: zh
        ? `Safe Mode：${status.safe_mode_reason || '连续失败，已停止开新仓'}`
        : `Safe Mode: ${status.safe_mode_reason || 'repeated failures; new entries paused'}`,
    })
  }
  if (status?.paused) {
    alerts.push({
      id: 'pause',
      level: 'warn',
      text: zh
        ? `硬闸暂停：${status.pause_reason || '日亏或回撤'}`
        : `Hard gate paused: ${status.pause_reason || 'daily loss or drawdown'}`,
    })
  }
  if (status?.trading_blocked || status?.trading_error) {
    alerts.push({
      id: 'trade',
      level: 'bad',
      text: zh
        ? `交易受阻：${status.trading_error || '交易所拒绝下单'}`
        : `Trading blocked: ${status.trading_error || 'exchange rejected orders'}`,
      href: fix,
    })
  }
  const runtimeError = trader?.last_runtime_error || trader?.startup_warning
  if (runtimeError) {
    alerts.push({
      id: 'runtime',
      level: 'bad',
      text: zh ? `运行错误：${runtimeError}` : `Runtime error: ${runtimeError}`,
      href: fix,
    })
  }
  if (
    exchangeState?.error_message ||
    (exchangeState && exchangeState.status !== 'ok' && exchangeState.status !== 'disabled')
  ) {
    alerts.push({
      id: 'api',
      level: 'bad',
      text: zh
        ? `API 异常：${exchangeState.error_message || exchangeState.error_code || '账户读取失败'}`
        : `API error: ${exchangeState.error_message || exchangeState.error_code || 'account read failed'}`,
      href: fix,
    })
  }
  if (trader && trader.is_running === false && status && !status.is_running) {
    alerts.push({
      id: 'stopped',
      level: 'warn',
      text: zh ? '这个 Autopilot 当前已停止。' : 'This Autopilot is stopped.',
    })
  }

  if (alerts.length === 0) return null

  return (
    <section className="portfolio-alerts" role="status">
      {alerts.map((alert) => (
        <div
          key={alert.id}
          className={`portfolio-alert ${alert.level === 'bad' ? 'is-bad' : 'is-warn'}`}
        >
          <span>{alert.text}</span>
          {alert.href ? (
            <Link to={alert.href}>{zh ? '去修复' : 'Fix'}</Link>
          ) : null}
        </div>
      ))}
    </section>
  )
}
