import type { Strategy, StrategyConfig } from '../../types'
import { API_BASE, httpClient } from './helpers'

export interface BacktestTrade {
  symbol: string
  side: 'long' | 'short'
  entry_time: number
  exit_time: number
  entry_price: number
  exit_price: number
  stop_loss: number
  take_profit: number
  quantity: number
  notional: number
  leverage: number
  pnl: number
  pnl_pct: number
  fees: number
  reason: string
  bars_held: number
}

export interface BacktestResult {
  strategy_id: string
  strategy_name: string
  symbol: string
  symbols?: string[]
  skipped?: Array<{ symbol: string; reason: string }>
  exchange: string
  interval: string
  lookback_bars: number
  window_start?: string
  window_end?: string
  initial_balance: number
  final_equity: number
  total_pnl: number
  total_pnl_pct: number
  benchmark_pct?: number
  trades: number
  win_rate_pct: number
  max_drawdown_pct: number
  exposure_pct?: number
  fees_total?: number
  stats?: {
    profit_factor: number
    avg_win: number
    avg_loss: number
    expectancy: number
    long_trades: number
    short_trades: number
    long_pnl: number
    short_pnl: number
    avg_bars_held: number
    exit_reasons: Record<string, number>
  }
  per_symbol?: Array<{
    symbol: string
    trades: number
    wins: number
    pnl: number
    win_rate_pct: number
    benchmark_pct: number
  }>
  trade_log?: BacktestTrade[]
  gate_events?: Array<{
    time: number
    gate: string
    equity: number
    pct: number
    action: string
  }>
  hard_gates?: {
    daily_loss_limit_pct: number
    max_drawdown_pct: number
    hits: string[]
    stopped: boolean
  }
  assumptions?: Record<string, number>
  method?: string
  note?: string
  trader_id?: string
  trader_name?: string
  decision_cycles?: number
  equity_curve: Array<{ time: number; equity: number; signal?: string }>
}

export const strategyApi = {
  async getStrategies(): Promise<Strategy[]> {
    const result = await httpClient.get<{ strategies: Strategy[] }>(
      `${API_BASE}/strategies`
    )
    if (!result.success) throw new Error('Failed to fetch strategy list')
    const strategies = result.data?.strategies
    return Array.isArray(strategies) ? strategies : []
  },

  async getStrategy(strategyId: string): Promise<Strategy> {
    const result = await httpClient.get<Strategy>(
      `${API_BASE}/strategies/${strategyId}`
    )
    if (!result.success) throw new Error('Failed to fetch strategy')
    return result.data!
  },

  async getActiveStrategy(): Promise<Strategy> {
    const result = await httpClient.get<Strategy>(
      `${API_BASE}/strategies/active`
    )
    if (!result.success) throw new Error('Failed to fetch active strategy')
    return result.data!
  },

  async getDefaultStrategyConfig(): Promise<StrategyConfig> {
    const result = await httpClient.get<StrategyConfig>(
      `${API_BASE}/strategies/default-config`
    )
    if (!result.success)
      throw new Error('Failed to fetch default strategy config')
    return result.data!
  },

  async createStrategy(data: {
    name: string
    description: string
    config: StrategyConfig
  }): Promise<Strategy> {
    const result = await httpClient.post<Strategy>(
      `${API_BASE}/strategies`,
      data
    )
    if (!result.success) throw new Error('Failed to create strategy')
    return result.data!
  },

  async updateStrategy(
    strategyId: string,
    data: {
      name?: string
      description?: string
      config?: StrategyConfig
    }
  ): Promise<Strategy> {
    const result = await httpClient.put<Strategy>(
      `${API_BASE}/strategies/${strategyId}`,
      data
    )
    if (!result.success) throw new Error('Failed to update strategy')
    return result.data!
  },

  async deleteStrategy(strategyId: string): Promise<void> {
    const result = await httpClient.delete(
      `${API_BASE}/strategies/${strategyId}`
    )
    if (!result.success) throw new Error('Failed to delete strategy')
  },

  async backtestStrategy(
    strategyId: string,
    body: {
      symbol?: string
      symbols?: string[]
      exchange?: string
      interval?: string
      lookback_bars?: number
      initial_balance?: number
      fee_bps?: number
      slippage_bps?: number
      mode?: 'rule' | 'ai'
      trader_id?: string
    }
  ): Promise<BacktestResult> {
    const result = await httpClient.post<BacktestResult>(
      `${API_BASE}/strategies/${strategyId}/backtest`,
      body
    )
    if (!result.success) throw new Error('Failed to run backtest')
    return result.data!
  },

  async activateStrategy(strategyId: string): Promise<Strategy> {
    const result = await httpClient.post<Strategy>(
      `${API_BASE}/strategies/${strategyId}/activate`
    )
    if (!result.success) throw new Error('Failed to activate strategy')
    return result.data!
  },

  async duplicateStrategy(strategyId: string): Promise<Strategy> {
    const result = await httpClient.post<Strategy>(
      `${API_BASE}/strategies/${strategyId}/duplicate`
    )
    if (!result.success) throw new Error('Failed to duplicate strategy')
    return result.data!
  },

  /** Persisted Autopilot risk-gate transitions, newest first. */
  async getRiskEvents(params: {
    strategy_id?: string
    trader_id?: string
    limit?: number
  }): Promise<RiskEvent[]> {
    const result = await httpClient.get<{ events?: RiskEvent[] }>(
      `${API_BASE}/risk-events`,
      params
    )
    if (!result.success) throw new Error('Failed to fetch risk events')
    return Array.isArray(result.data?.events) ? result.data!.events! : []
  },
}

export type RiskEventKind =
  | 'hard_gate'
  | 'manual_pause'
  | 'safe_mode'
  | 'trading_block'
  | 'resume'
  | 'safe_mode_clear'

export interface RiskEvent {
  id: number
  trader_id: string
  trader_name: string
  strategy_id: string
  kind: RiskEventKind | string
  reason: string
  created_at: string
}
