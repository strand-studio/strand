import type { StrategyConfig } from '../../types'

export function isGridStrategy(
  config: StrategyConfig | null | undefined
): boolean {
  if (!config) return false
  if (config.strategy_type === 'grid_trading') return true
  const symbol = config.grid_config?.symbol
  return Boolean(symbol && String(symbol).trim())
}
