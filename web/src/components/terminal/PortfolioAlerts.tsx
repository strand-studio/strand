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

  if (alerts.length === 0) {
    return (
      <div className="mx-4 mt-3 rounded-xl border border-strand-border/40 bg-strand-bg-lighter px-4 py-3 text-xs text-strand-text-muted">
        {zh ? '告警中心：当前没有爆仓、API 或停机告警。' : 'Alerts: no liquidation, API, or downtime alerts right now.'}
      </div>
    )
  }

  return (
    <section className="mx-4 mt-3 rounded-xl border border-amber-500/30 bg-amber-500/10 px-4 py-3">
      <h2 className="text-xs font-semibold text-strand-text">
        {zh ? '告警中心' : 'Alert center'}
      </h2>
      <ul className="mt-2 space-y-1.5">
        {alerts.map((alert) => (
          <li key={alert.id} className="text-xs leading-5 text-strand-text">
            {alert.text}
            {alert.href ? (
              <>
                {' '}
                <Link to={alert.href} className="text-strand-gold underline">
                  {zh ? '去修复' : 'Fix'}
                </Link>
              </>
            ) : null}
          </li>
        ))}
      </ul>
    </section>
  )
}
