export interface SystemStatus {
  trader_id: string
  trader_name: string
  ai_model: string
  is_running: boolean
  start_time: string
  runtime_minutes: number
  call_count: number
  initial_balance: number
  scan_interval: string
  stop_until: string
  last_reset_time: string
  ai_provider: string
  strategy_type?: 'ai_trading' | 'grid_trading'
  grid_symbol?: string
  /** Runtime health: true when AI failed repeatedly and no new positions open. */
  safe_mode?: boolean
  safe_mode_reason?: string
  trading_blocked?: boolean
  trading_error?: string
  trading_error_code?: string
  trading_error_hint?: string
  trading_checked_at?: string
  /** Account hard-gate pause (daily loss / drawdown / manual). */
  paused?: boolean
  pause_reason?: string
  peak_equity?: number
  day_start_equity?: number
  /** Configured Autopilot hard-gate limits (from live strategy). */
  daily_loss_limit_pct?: number
  max_drawdown_limit_pct?: number
  btc_eth_leverage?: number
  altcoin_leverage?: number
  max_positions?: number
  /** Last crash / runtime failure for Dashboard persistence. */
  last_runtime_error?: string
  last_runtime_error_at?: string
  last_runtime_error_code?: string
  last_runtime_error_hint?: string
  last_runtime_error_source?: 'ai' | 'exchange'
  /** Latest failed AI cycle (from decision log). */
  last_ai_error?: string
  last_ai_error_at?: string
  last_ai_error_cycle?: number
  last_ai_error_code?: string
  last_ai_error_hint?: string
  /** Latest failed order action (from decision log). */
  last_order_error?: string
  last_order_error_at?: string
  last_order_error_symbol?: string
  last_order_error_action?: string
  last_order_error_code?: string
  last_order_error_hint?: string
}

export interface AccountInfo {
  total_equity: number
  wallet_balance: number
  unrealized_profit: number // Unrealized PnL (official value from the exchange API)
  available_balance: number
  total_pnl: number
  total_pnl_pct: number
  initial_balance: number
  daily_pnl: number
  position_count: number
  margin_used: number
  margin_used_pct: number
}

export interface Position {
  symbol: string
  side: string
  entry_price: number
  mark_price: number
  quantity: number
  leverage: number
  unrealized_pnl: number
  unrealized_pnl_pct: number
  liquidation_price: number
  margin_used: number
}

export interface DecisionAction {
  action: string
  symbol: string
  quantity: number
  leverage: number
  price: number
  stop_loss?: number // Stop loss price
  take_profit?: number // Take profit price
  confidence?: number // AI confidence (0-100)
  reasoning?: string // Brief reasoning
  order_id: number
  timestamp: string
  success: boolean
  error?: string
}

export interface AccountSnapshot {
  total_balance: number
  available_balance: number
  total_unrealized_profit: number
  position_count: number
  margin_used_pct: number
  initial_balance?: number
}

export interface DecisionRecord {
  timestamp: string
  cycle_number: number
  system_prompt: string
  input_prompt: string
  cot_trace: string
  decision_json: string
  account_state: AccountSnapshot
  positions: any[]
  candidate_coins: string[]
  decisions: DecisionAction[]
  execution_log: string[]
  success: boolean
  error_message?: string
  ai_request_duration_ms?: number
}

export interface Statistics {
  total_cycles: number
  successful_cycles: number
  failed_cycles: number
  total_open_positions: number
  total_close_positions: number
}

// Full trade-quality metrics from GET /api/statistics/full (store.TraderStats).
// Derived from CLOSED positions — the same numbers the AI sees each cycle.
export interface TraderFullStats {
  total_trades: number
  win_trades: number
  loss_trades: number
  win_rate: number // percentage, 0-100
  profit_factor: number
  sharpe_ratio: number
  total_pnl: number
  total_fee: number
  avg_win: number
  avg_loss: number
  /** Percent, not a fraction: 18.5 means -18.5% peak drawdown. */
  max_drawdown_pct: number
}

// AI Trading related types
export interface TraderInfo {
  trader_id: string
  trader_name: string
  ai_model: string
  exchange_id?: string
  is_running?: boolean
  startup_warning?: string
  startup_error_key?: string
  last_runtime_error?: string
  last_runtime_error_at?: string
  /** Cause code from internal/api/error_attribution.go. */
  last_runtime_error_code?: string
  last_runtime_error_hint?: string
  last_runtime_error_source?: 'ai' | 'exchange'
  last_exit_action?: 'close_long' | 'close_short'
  last_exit_reason?: string
  last_exit_symbol?: string
  last_exit_at?: string
  scan_interval?: string
  scan_interval_minutes?: number
  show_in_competition?: boolean
  leaderboard_alias?: string
  leaderboard_anonymous?: boolean
  strategy_id?: string
  strategy_name?: string
  custom_prompt?: string
  use_ai500?: boolean
  use_oi_top?: boolean
  system_prompt_template?: string
}

// Competition related types
export interface CompetitionTraderData {
  trader_id: string
  trader_name: string
  ai_model: string
  exchange: string
  total_pnl_pct: number
  score_pct?: number
  position_count: number
  margin_used_pct: number
  is_running: boolean
}

export interface CompetitionRules {
  reference_initial_usd?: number
  scoring?: string
  start_at?: string | null
  end_at?: string | null
  description?: string
}

export interface CompetitionData {
  traders: CompetitionTraderData[]
  count: number
  total_count?: number
  rules?: CompetitionRules
}

/** Risk knobs a running Autopilot applies without restart (PUT /traders/:id/runtime). */
export interface TraderRuntimeRisk {
  btc_eth_leverage?: number
  altcoin_leverage?: number
  max_positions?: number
  max_margin_usage?: number
  btc_eth_position_ratio?: number
  altcoin_position_ratio?: number
  min_confidence?: number
  min_risk_reward_ratio?: number
  daily_loss_limit_pct?: number
  max_drawdown_pct?: number
}

export interface TraderRuntimePatch extends TraderRuntimeRisk {
  scan_interval_minutes?: number
}

export interface TraderRuntimeResult {
  ok?: boolean
  applied_live?: boolean
  is_running?: boolean
  scan_interval_minutes?: number
  risk_control?: TraderRuntimeRisk
  shared_traders?: Array<{
    trader_id: string
    trader_name: string
    is_running: boolean
    reloaded: boolean
  }>
}

// Trader Configuration Data for View Modal / Dashboard strip
export interface TraderConfigData {
  trader_id?: string
  trader_name: string
  ai_model: string
  exchange_id: string
  strategy_id?: string // Strategy ID
  strategy_name?: string // Strategy name
  is_cross_margin: boolean
  show_in_competition: boolean // Whether to show in the competition arena
  scan_interval_minutes: number
  initial_balance: number
  is_running: boolean
  // Sizing / hard gates from the bound strategy's risk_control
  btc_eth_leverage?: number
  altcoin_leverage?: number
  max_positions?: number
  max_margin_usage?: number
  daily_loss_limit_pct?: number
  max_drawdown_limit_pct?: number
  risk_control?: TraderRuntimeRisk & {
    btc_eth_max_leverage?: number
    altcoin_max_leverage?: number
  }
  trading_symbols?: string
  custom_prompt?: string
  override_base_prompt?: boolean
  system_prompt_template?: string
  use_ai500?: boolean
  use_oi_top?: boolean
}

// Position History Types
export interface HistoricalPosition {
  id: number
  trader_id: string
  exchange_id: string
  exchange_type: string
  symbol: string
  side: string
  quantity: number
  entry_quantity: number
  entry_price: number
  entry_order_id: string
  /** Epoch milliseconds. */
  entry_time: number
  exit_price: number
  exit_order_id: string
  /** Epoch milliseconds. */
  exit_time: number
  realized_pnl: number
  fee: number
  leverage: number
  status: string
  close_reason: string
  created_at: string
  updated_at: string
}

/** GET /positions/replay — one closed (or open) position replayed on its chart. */
export interface PositionReplayResponse {
  position: HistoricalPosition
  exchange: string
  kline_symbol: string
  interval: string
  interval_ms: number
  window_start: number
  window_end: number
  candles: Array<{
    time: number
    open: number
    high: number
    low: number
    close: number
    volume: number
  }>
  kline_error?: string
  excursion: {
    price_move_pct: number
    mfe_pct: number
    mae_pct: number
    mfe_at: number
    mae_at: number
    mfe_on_margin_pct: number
    mae_on_margin_pct: number
    captured_pct: number
  }
  cycles: Array<{
    role: 'open' | 'close' | 'hold'
    unrealized_pnl: number | null
    record: DecisionRecord
    timestamp_ms: number
    within_hold: boolean
  }>
  equity: Array<{ time: number; equity: number }>
}

// Matches Go TraderStats struct exactly
export interface TraderStats {
  total_trades: number
  win_trades: number
  loss_trades: number
  win_rate: number
  profit_factor: number
  sharpe_ratio: number
  total_pnl: number
  total_fee: number
  avg_win: number
  avg_loss: number
  max_drawdown_pct: number
}

// Matches Go SymbolStats struct exactly
export interface SymbolStats {
  symbol: string
  total_trades: number
  win_trades: number
  win_rate: number
  total_pnl: number
  avg_pnl: number
  avg_hold_mins: number
}

// Matches Go DirectionStats struct exactly
export interface DirectionStats {
  side: string
  trade_count: number
  win_rate: number
  total_pnl: number
  avg_pnl: number
}

export interface PositionHistoryResponse {
  positions: HistoricalPosition[]
  stats: TraderStats | null
  symbol_stats: SymbolStats[]
  direction_stats: DirectionStats[]
}

// Grid Risk Information for frontend display
export interface GridRiskInfo {
  // Leverage info
  current_leverage: number
  effective_leverage: number
  recommended_leverage: number

  // Position info
  current_position: number
  max_position: number
  position_percent: number

  // Liquidation info
  liquidation_price: number
  liquidation_distance: number

  // Market state
  regime_level: string

  // Box state
  short_box_upper: number
  short_box_lower: number
  mid_box_upper: number
  mid_box_lower: number
  long_box_upper: number
  long_box_lower: number
  current_price: number

  // Breakout state
  breakout_level: string
  breakout_direction: string
}
