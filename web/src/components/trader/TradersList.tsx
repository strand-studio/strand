import { localeFor } from '../../i18n/languages'
import {
  Bot,
  Users,
  BarChart3,
  Trash2,
  Pencil,
  Eye,
  EyeOff,
  Copy,
  Check,
} from 'lucide-react'
import type { TraderInfo, Exchange } from '../../types'
import type { Language } from '../../i18n/translations'
import { t } from '../../i18n/translations'
import { PunkAvatar, getTraderAvatar } from '../common/PunkAvatar'
import { buildDashboardPath } from '../../router/paths'
import { setupPathFor } from '../../lib/launch/preflight'
import { causeHint, causeLabel } from '../../lib/errorAttribution'
import {
  getModelDisplayName,
  getExchangeDisplayName,
  isPerpDexExchange,
  getWalletAddress,
  truncateAddress,
} from './model-constants'

function exitActionLabel(action: string | undefined, language: Language): string {
  if (action === 'close_long') return language === 'zh' ? '平多' : 'Close long'
  if (action === 'close_short') return language === 'zh' ? '平空' : 'Close short'
  return language === 'zh' ? '平仓' : 'Close'
}

interface TradersListProps {
  traders: TraderInfo[] | undefined
  isLoading: boolean
  allExchanges: Exchange[]
  configuredModelsCount: number
  configuredExchangesCount: number
  visibleTraderAddresses: Set<string>
  copiedId: string | null
  language: Language
  onTraderSelect?: (traderId: string) => void
  onNavigate: (path: string) => void
  onEditTrader: (traderId: string) => void
  onToggleTrader: (traderId: string, running: boolean) => void
  onToggleCompetition: (
    traderId: string,
    currentShowInCompetition: boolean
  ) => void
  onEditLeaderboardName?: (trader: TraderInfo) => void
  onDeleteTrader: (traderId: string) => void
  onToggleTraderAddress: (traderId: string) => void
  onCopyAddress: (id: string, address: string) => void
  strategies?: { id: string; name: string }[]
  onSwitchStrategy?: (traderId: string, strategyId: string) => void
}

export function TradersList({
  traders,
  isLoading,
  allExchanges,
  configuredModelsCount,
  configuredExchangesCount,
  visibleTraderAddresses,
  copiedId,
  language,
  onTraderSelect,
  onNavigate,
  onEditTrader,
  onToggleTrader,
  onToggleCompetition,
  onEditLeaderboardName,
  onDeleteTrader,
  onToggleTraderAddress,
  onCopyAddress,
  strategies,
  onSwitchStrategy,
}: TradersListProps) {
  return (
    <div className="binance-card p-4 md:p-6">
      <div className="flex items-center justify-between mb-4 md:mb-5">
        <h2
          className="text-lg md:text-xl font-bold flex items-center gap-2"
          style={{ color: 'var(--text-primary)' }}
        >
          <Users
            className="w-5 h-5 md:w-6 md:h-6"
            style={{ color: 'var(--strand-gold)' }}
          />
          {t('currentTraders', language)}
        </h2>
      </div>

      {isLoading ? (
        <TradersLoadingSkeleton />
      ) : traders && traders.length > 0 ? (
        <div className="space-y-3 md:space-y-4">
          {traders.map((trader) => (
            <TraderRow
              key={trader.trader_id}
              trader={trader}
              allExchanges={allExchanges}
              visibleTraderAddresses={visibleTraderAddresses}
              copiedId={copiedId}
              language={language}
              onTraderSelect={onTraderSelect}
              onNavigate={onNavigate}
              onEditTrader={onEditTrader}
              onToggleTrader={onToggleTrader}
              onToggleCompetition={onToggleCompetition}
              onEditLeaderboardName={onEditLeaderboardName}
              onDeleteTrader={onDeleteTrader}
              onToggleTraderAddress={onToggleTraderAddress}
              onCopyAddress={onCopyAddress}
              strategies={strategies}
              onSwitchStrategy={onSwitchStrategy}
            />
          ))}
        </div>
      ) : (
        <TradersEmptyState
          configuredModelsCount={configuredModelsCount}
          configuredExchangesCount={configuredExchangesCount}
          language={language}
        />
      )}
    </div>
  )
}

function TradersLoadingSkeleton() {
  return (
    <div className="space-y-3 md:space-y-4">
      {[1, 2, 3].map((i) => (
        <div
          key={i}
          className="flex flex-col md:flex-row md:items-center justify-between p-3 md:p-4 rounded-sm gap-3 md:gap-4 animate-pulse"
          style={{
            background: 'var(--panel-bg)',
            border: '1px solid var(--panel-border)',
          }}
        >
          <div className="flex items-center gap-3 md:gap-4">
            <div className="w-10 h-10 md:w-12 md:h-12 rounded-full skeleton"></div>
            <div className="min-w-0 space-y-2">
              <div className="skeleton h-5 w-32"></div>
              <div className="skeleton h-3 w-24"></div>
            </div>
          </div>
          <div className="flex items-center gap-3 md:gap-4">
            <div className="skeleton h-6 w-16"></div>
            <div className="skeleton h-6 w-16"></div>
            <div className="skeleton h-8 w-20"></div>
          </div>
        </div>
      ))}
    </div>
  )
}

function TradersEmptyState({
  configuredModelsCount,
  configuredExchangesCount,
  language,
}: {
  configuredModelsCount: number
  configuredExchangesCount: number
  language: Language
}) {
  return (
    <div className="text-center py-12 md:py-16" style={{ color: 'var(--text-tertiary)' }}>
      <Bot className="w-16 h-16 md:w-24 md:h-24 mx-auto mb-3 md:mb-4 opacity-50" />
      <div className="text-base md:text-lg font-semibold mb-2">
        {t('noTraders', language)}
      </div>
      <div className="text-xs md:text-sm mb-3 md:mb-4">
        {t('createFirstTrader', language)}
      </div>
      {(configuredModelsCount === 0 || configuredExchangesCount === 0) && (
        <div className="text-xs md:text-sm text-strand-gold">
          {configuredModelsCount === 0 && configuredExchangesCount === 0
            ? t('configureModelsAndExchangesFirst', language)
            : configuredModelsCount === 0
              ? t('configureModelsFirst', language)
              : t('configureExchangesFirst', language)}
        </div>
      )}
    </div>
  )
}

function TraderRow({
  trader,
  allExchanges,
  visibleTraderAddresses,
  copiedId,
  language,
  onTraderSelect,
  onNavigate,
  onEditTrader,
  onToggleTrader,
  onToggleCompetition,
  onEditLeaderboardName,
  onDeleteTrader,
  onToggleTraderAddress,
  onCopyAddress,
  strategies,
  onSwitchStrategy,
}: {
  trader: TraderInfo
  allExchanges: Exchange[]
  visibleTraderAddresses: Set<string>
  copiedId: string | null
  language: Language
  onTraderSelect?: (traderId: string) => void
  onNavigate: (path: string) => void
  onEditTrader: (traderId: string) => void
  onToggleTrader: (traderId: string, running: boolean) => void
  onToggleCompetition: (
    traderId: string,
    currentShowInCompetition: boolean
  ) => void
  onEditLeaderboardName?: (trader: TraderInfo) => void
  onDeleteTrader: (traderId: string) => void
  onToggleTraderAddress: (traderId: string) => void
  onCopyAddress: (id: string, address: string) => void
  strategies?: { id: string; name: string }[]
  onSwitchStrategy?: (traderId: string, strategyId: string) => void
}) {
  const exchange = allExchanges.find((e) => e.id === trader.exchange_id)
  const walletAddr = getWalletAddress(exchange)
  const isPerpDex = isPerpDexExchange(exchange?.exchange_type)
  const isVisible = visibleTraderAddresses.has(trader.trader_id)
  const isCopied = copiedId === trader.trader_id
  const startupHint =
    trader.startup_error_key === 'trader.load.no_balance'
      ? t('traderLoadNoBalance', language)
      : trader.startup_error_key === 'trader.load.balance_unavailable'
        ? t('traderLoadBalanceUnavailable', language)
        : trader.startup_error_key === 'trader.load.testnet_unsupported'
          ? t('traderLoadTestnetUnsupported', language)
          : ''

  return (
    <div
      className="flex flex-col md:flex-row md:items-center justify-between p-3 md:p-4 rounded-sm transition-all hover:-translate-y-px gap-3 md:gap-4"
      style={{ background: 'var(--panel-bg)', border: '1px solid var(--panel-border)' }}
    >
      <div className="flex items-center gap-3 md:gap-4">
        <div className="shrink-0">
          <PunkAvatar
            seed={getTraderAvatar(trader.trader_id, trader.trader_name)}
            size={48}
            className="rounded-lg hidden md:block"
          />
          <PunkAvatar
            seed={getTraderAvatar(trader.trader_id, trader.trader_name)}
            size={40}
            className="rounded-lg md:hidden"
          />
        </div>
        <div className="min-w-0">
          <div
            className="font-bold text-base md:text-lg truncate"
            style={{ color: 'var(--text-primary)' }}
          >
            {trader.trader_name}
          </div>
          <div
            className="text-xs md:text-sm truncate"
            style={{
              color: trader.ai_model.includes('deepseek')
                ? 'var(--strand-gold)'
                : 'var(--strand-gold)',
            }}
          >
            {getModelDisplayName(
              trader.ai_model.split('_').pop() || trader.ai_model
            )}{' '}
            Model • {getExchangeDisplayName(trader.exchange_id, allExchanges)}
          </div>
          <div className="mt-1 flex flex-wrap items-center gap-2 text-[11px]">
            {strategies && strategies.length > 0 && onSwitchStrategy && (
              <label
                className="inline-flex items-center gap-1"
                style={{ color: 'var(--text-secondary)' }}
                onClick={(e) => e.stopPropagation()}
              >
                <span>{language === 'zh' ? '策略' : 'Strategy'}:</span>
                <select
                  aria-label={
                    language === 'zh' ? '切换策略' : 'Switch strategy'
                  }
                  value={trader.strategy_id || ''}
                  disabled={Boolean(trader.is_running)}
                  title={
                    trader.is_running
                      ? language === 'zh'
                        ? '停止后可切换策略'
                        : 'Stop trader to switch strategy'
                      : language === 'zh'
                        ? '选择策略'
                        : 'Choose strategy'
                  }
                  onChange={(e) =>
                    onSwitchStrategy(trader.trader_id, e.target.value)
                  }
                  className="rounded border px-1.5 py-0.5 text-[11px] bg-transparent disabled:opacity-50"
                  style={{
                    borderColor: 'var(--panel-border)',
                    color: 'var(--text-primary)',
                  }}
                >
                  {!trader.strategy_id && (
                    <option value="" disabled>
                      {language === 'zh' ? '未绑定策略' : 'No strategy'}
                    </option>
                  )}
                  {strategies.map((s) => (
                    <option key={s.id} value={s.id}>
                      {s.name}
                    </option>
                  ))}
                </select>
              </label>
            )}
            {trader.last_exit_action && (
              <span
                className="inline-flex min-w-0 max-w-full items-center gap-1 rounded px-1.5 py-0.5"
                style={{
                  background: 'rgba(132, 142, 156, 0.12)',
                  color: 'var(--text-secondary)',
                }}
                title={[
                  trader.last_exit_reason,
                  trader.last_exit_at
                    ? new Date(trader.last_exit_at).toLocaleString(
                        localeFor(language)
                      )
                    : '',
                ]
                  .filter(Boolean)
                  .join('\n')}
              >
                <span className="shrink-0">
                  {language === 'zh' ? '最近出场' : 'Last exit'}:{' '}
                  {trader.last_exit_symbol ? `${trader.last_exit_symbol} ` : ''}
                  {exitActionLabel(trader.last_exit_action, language)}
                </span>
                {trader.last_exit_reason && (
                  <span className="truncate">· {trader.last_exit_reason}</span>
                )}
              </span>
            )}
          </div>
          {startupHint ? (
            <div
              className="mt-1 text-[11px] leading-snug"
              style={{ color: 'var(--ui-negative, #D6433A)' }}
              title={trader.startup_warning}
            >
              {startupHint}{' '}
              <button
                type="button"
                className="underline font-medium"
                onClick={() =>
                  onNavigate(setupPathFor('exchange', trader.exchange_id))
                }
              >
                {t('traderLoadCheckExchange', language)}
              </button>
            </div>
          ) : (trader.last_runtime_error || trader.startup_warning) && (
            <div
              className="mt-1 text-[11px] leading-snug"
              style={{ color: 'var(--ui-negative, #D6433A)' }}
              title={trader.last_runtime_error || trader.startup_warning}
            >
              {trader.last_runtime_error_code &&
                causeLabel(trader.last_runtime_error_code, language) && (
                  <span
                    className="mr-1.5 inline-block rounded border px-1 py-0.2 text-[10px] font-semibold"
                    style={{ borderColor: '#D6433A' }}
                  >
                    {causeLabel(trader.last_runtime_error_code, language)}
                  </span>
                )}
              <span className="line-clamp-2">
                {trader.last_runtime_error || trader.startup_warning}
              </span>
              {trader.last_runtime_error_code && (
                <div
                  className="mt-0.5 text-[10px]"
                  style={{ color: 'var(--text-secondary)' }}
                >
                  {language === 'zh' ? '处理：' : 'Fix: '}
                  {causeHint(
                    trader.last_runtime_error_code,
                    language,
                    trader.last_runtime_error_hint,
                    trader.last_runtime_error_source === 'ai'
                      ? 'ai'
                      : 'exchange'
                  )}
                </div>
              )}
            </div>
          )}
        </div>
      </div>

      <div className="flex items-center gap-3 md:gap-4 flex-wrap md:flex-nowrap">
        {/* Wallet Address for Perp-DEX */}
        {isPerpDex && walletAddr && (
          <div
            className="flex items-center gap-1 px-2 py-1 rounded-sm"
            style={{
              background: 'rgba(41,91,232, 0.08)',
              border: '1px solid rgba(41,91,232, 0.2)',
            }}
          >
            <span className="text-xs font-mono" style={{ color: 'var(--strand-gold)' }}>
              {isVisible ? walletAddr : truncateAddress(walletAddr)}
            </span>
            <button
              type="button"
              onClick={(e) => {
                e.stopPropagation()
                onToggleTraderAddress(trader.trader_id)
              }}
              className="p-0.5 rounded-sm hover:bg-strand-bg-deeper transition-colors"
              title={
                isVisible
                  ? language === 'zh'
                    ? 'Hide'
                    : 'Hide'
                  : language === 'zh'
                    ? 'Show'
                    : 'Show'
              }
            >
              {isVisible ? (
                <EyeOff className="w-3 h-3" style={{ color: 'var(--text-tertiary)' }} />
              ) : (
                <Eye className="w-3 h-3" style={{ color: 'var(--text-tertiary)' }} />
              )}
            </button>
            <button
              type="button"
              onClick={(e) => {
                e.stopPropagation()
                onCopyAddress(trader.trader_id, walletAddr)
              }}
              className="p-0.5 rounded-sm hover:bg-strand-bg-deeper transition-colors"
              title={language === 'zh' ? 'Copy' : 'Copy'}
            >
              {isCopied ? (
                <Check className="w-3 h-3" style={{ color: 'var(--ui-positive, #2E8B57)' }} />
              ) : (
                <Copy className="w-3 h-3" style={{ color: 'var(--text-tertiary)' }} />
              )}
            </button>
          </div>
        )}
        {/* Status */}
        <div className="text-center">
          <div
            className={`px-2 md:px-3 py-1 rounded text-xs font-bold ${
              trader.is_running
                ? 'bg-strand-success/10 text-strand-success'
                : 'bg-strand-danger/10 text-strand-danger'
            }`}
            style={
              trader.is_running
                ? {
                    background: 'rgba(46, 139, 87, 0.1)',
                    color: 'var(--ui-positive, #2E8B57)',
                  }
                : {
                    background: 'rgba(214, 67, 58, 0.1)',
                    color: 'var(--ui-negative, #D6433A)',
                  }
            }
          >
            {trader.is_running
              ? t('running', language)
              : t('stopped', language)}
          </div>
        </div>

        {/* Actions */}
        <div className="flex gap-1.5 md:gap-2 flex-nowrap overflow-x-auto items-center">
          <button
            onClick={() => {
              if (onTraderSelect) {
                onTraderSelect(trader.trader_id)
              } else {
                const slug = `${trader.trader_name}-${trader.trader_id.slice(0, 4)}`
                onNavigate(buildDashboardPath(slug))
              }
            }}
            className="px-2 md:px-3 py-1.5 md:py-2 rounded-sm text-xs md:text-sm font-semibold transition-all hover:scale-105 flex items-center gap-1 whitespace-nowrap"
            style={{
              background: 'rgba(41,91,232, 0.1)',
              color: 'var(--strand-gold)',
            }}
          >
            <BarChart3 className="w-3 h-3 md:w-4 md:h-4" />
            {t('view', language)}
          </button>

          <button
            onClick={() => onEditTrader(trader.trader_id)}
            className="px-2 md:px-3 py-1.5 md:py-2 rounded-sm text-xs md:text-sm font-semibold transition-all hover:scale-105 whitespace-nowrap flex items-center gap-1"
            title={
              trader.is_running
                ? language === 'zh'
                  ? '运行中可改扫描间隔（即时生效）'
                  : 'While running, scan interval updates live'
                : undefined
            }
            style={{
              background: 'rgba(41,91,232, 0.1)',
              color: 'var(--strand-gold)',
            }}
          >
            <Pencil className="w-3 h-3 md:w-4 md:h-4" />
            {t('edit', language)}
          </button>

          <button
            onClick={() =>
              onToggleTrader(trader.trader_id, trader.is_running || false)
            }
            className="px-2 md:px-3 py-1.5 md:py-2 rounded-sm text-xs md:text-sm font-semibold transition-all hover:scale-105 whitespace-nowrap"
            style={
              trader.is_running
                ? {
                    background: 'rgba(214, 67, 58, 0.1)',
                    color: 'var(--ui-negative, #D6433A)',
                  }
                : {
                    background: 'rgba(46, 139, 87, 0.1)',
                    color: 'var(--ui-positive, #2E8B57)',
                  }
            }
          >
            {trader.is_running ? t('stop', language) : t('start', language)}
          </button>

          <button
            onClick={() =>
              onToggleCompetition(
                trader.trader_id,
                trader.show_in_competition ?? true
              )
            }
            className="px-2 md:px-3 py-1.5 md:py-2 rounded-sm text-xs md:text-sm font-semibold transition-all hover:scale-105 whitespace-nowrap flex items-center gap-1"
            style={
              trader.show_in_competition !== false
                ? {
                    background: 'rgba(46, 139, 87, 0.1)',
                    color: 'var(--ui-positive, #2E8B57)',
                  }
                : {
                    background: 'rgba(138, 132, 120, 0.1)',
                    color: 'var(--text-tertiary)',
                  }
            }
            title={
              trader.show_in_competition !== false
                ? 'Shown on Leaderboard'
                : 'Hidden from Leaderboard'
            }
          >
            {trader.show_in_competition !== false ? (
              <Eye className="w-3 h-3 md:w-4 md:h-4" />
            ) : (
              <EyeOff className="w-3 h-3 md:w-4 md:h-4" />
            )}
          </button>

          {onEditLeaderboardName ? (
            <button
              type="button"
              onClick={() => onEditLeaderboardName(trader)}
              className="px-2 py-1.5 rounded-sm text-xs font-semibold"
              title={
                language === 'zh'
                  ? '排行榜显示名'
                  : 'Leaderboard display name'
              }
            >
              {trader.leaderboard_anonymous
                ? language === 'zh'
                  ? '匿名'
                  : 'Anon'
                : trader.leaderboard_alias || (language === 'zh' ? '昵称' : 'Alias')}
            </button>
          ) : null}

          <button
            onClick={() => onDeleteTrader(trader.trader_id)}
            className="px-2 md:px-3 py-1.5 md:py-2 rounded-sm text-xs md:text-sm font-semibold transition-all hover:scale-105"
            style={{
              background: 'rgba(214, 67, 58, 0.1)',
              color: 'var(--ui-negative, #D6433A)',
            }}
          >
            <Trash2 className="w-3 h-3 md:w-4 md:h-4" />
          </button>
        </div>
      </div>
    </div>
  )
}
