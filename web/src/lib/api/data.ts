import type {
  SystemStatus,
  AccountInfo,
  Position,
  DecisionRecord,
  Statistics,
  TraderFullStats,
  CompetitionData,
  PositionHistoryResponse,
  PositionReplayResponse,
} from '../../types'
import { API_BASE, httpClient } from './helpers'

export interface Kline {
  openTime: number
  open: number
  high: number
  low: number
  close: number
  volume: number
  closeTime: number
}

export interface MarketSymbol {
  symbol: string
  display?: string
  name: string
  category: 'crypto' | 'stock' | 'forex' | 'commodity' | 'index' | string
  exchange?: string
  volume_24h?: number
  mark_price?: number
  change_24h_pct?: number
  prev_day_price?: number
  maxLeverage?: number
  sz_decimals?: number
}

export interface SymbolListResponse {
  exchange: string
  symbols: MarketSymbol[]
  count: number
  /** "live" when prices come from the venue; "curated" is a static fallback. */
  source?: 'live' | 'curated' | string
}

export interface ChainCatalogResponse {
  chains: Array<{
    id: string
    name: string
    kind: string
    networks: string[]
    assets: string[]
    categories: string[]
    description?: string
  }>
  coins?: {
    crypto_majors?: string[]
    hip3_samples?: string[]
  }
}

export const dataApi = {
  async getChains(): Promise<ChainCatalogResponse> {
    const result = await httpClient.get<ChainCatalogResponse>(`${API_BASE}/chains`)
    if (!result.success) throw new Error('Failed to fetch chain catalog')
    return result.data || { chains: [] }
  },

  async getSymbols(
    exchange = 'hyperliquid',
    opts?: { category?: string; limit?: number; silent?: boolean; testnet?: boolean }
  ): Promise<SymbolListResponse> {
    const params = new URLSearchParams({ exchange })
    if (opts?.category) params.set('category', opts.category)
    if (opts?.limit) params.set('limit', String(opts.limit))
    if (opts?.testnet) params.set('testnet', 'true')
    const result = await httpClient.request<SymbolListResponse>(
      `${API_BASE}/symbols?${params}`,
      { silent: opts?.silent }
    )
    if (!result.success) throw new Error('Failed to fetch symbol list')
    return result.data || { exchange, symbols: [], count: 0 }
  },

  async getStatus(traderId?: string, silent?: boolean): Promise<SystemStatus> {
    const url = traderId
      ? `${API_BASE}/status?trader_id=${traderId}`
      : `${API_BASE}/status`
    const result = await httpClient.request<SystemStatus>(url, { silent })
    if (!result.success) throw new Error('Failed to fetch system status')
    return result.data!
  },

  async getAccount(traderId?: string, silent?: boolean): Promise<AccountInfo> {
    const url = traderId
      ? `${API_BASE}/account?trader_id=${traderId}`
      : `${API_BASE}/account`
    const result = await httpClient.request<AccountInfo>(url, { silent })
    if (!result.success) throw new Error('Failed to fetch account info')
    return result.data!
  },

  async getPositions(
    traderId?: string,
    silent?: boolean,
    exchangeId?: string
  ): Promise<Position[]> {
    const url = exchangeId
      ? `${API_BASE}/positions?exchange_id=${encodeURIComponent(exchangeId)}`
      : traderId
        ? `${API_BASE}/positions?trader_id=${encodeURIComponent(traderId)}`
        : `${API_BASE}/positions`
    const result = await httpClient.request<Position[]>(url, { silent })
    if (!result.success) throw new Error('Failed to fetch positions')
    return result.data!
  },

  async getDecisions(traderId?: string): Promise<DecisionRecord[]> {
    const url = traderId
      ? `${API_BASE}/decisions?trader_id=${traderId}`
      : `${API_BASE}/decisions`
    const result = await httpClient.get<DecisionRecord[]>(url)
    if (!result.success) throw new Error('Failed to fetch decision logs')
    return result.data!
  },

  async getLatestDecisions(
    traderId?: string,
    limit: number = 5,
    silent?: boolean
  ): Promise<DecisionRecord[]> {
    const params = new URLSearchParams()
    if (traderId) {
      params.append('trader_id', traderId)
    }
    params.append('limit', limit.toString())

    const result = await httpClient.request<DecisionRecord[]>(
      `${API_BASE}/decisions/latest?${params}`,
      { silent }
    )
    if (!result.success) throw new Error('Failed to fetch latest decisions')
    return result.data!
  },

  async getStatistics(
    traderId?: string,
    silent?: boolean
  ): Promise<Statistics> {
    const url = traderId
      ? `${API_BASE}/statistics?trader_id=${traderId}`
      : `${API_BASE}/statistics`
    const result = await httpClient.request<Statistics>(url, { silent })
    if (!result.success) throw new Error('Failed to fetch statistics')
    return result.data!
  },

  async getFullStats(
    traderId?: string,
    silent?: boolean
  ): Promise<TraderFullStats> {
    const url = traderId
      ? `${API_BASE}/statistics/full?trader_id=${traderId}`
      : `${API_BASE}/statistics/full`
    const result = await httpClient.request<TraderFullStats>(url, { silent })
    if (!result.success) throw new Error('Failed to fetch full statistics')
    return result.data!
  },

  async getKlines(
    symbol: string,
    interval = '5m',
    exchange = 'hyperliquid',
    limit = 60,
    silent?: boolean,
    testnet?: boolean
  ): Promise<Kline[]> {
    const params = new URLSearchParams({
      symbol,
      interval,
      exchange,
      limit: String(limit),
    })
    if (testnet) params.set('testnet', 'true')
    const result = await httpClient.request<Kline[]>(
      `${API_BASE}/klines?${params}`,
      { silent }
    )
    if (!result.success) throw new Error('Failed to fetch klines')
    return result.data!
  },

  async getEquityHistory(traderId?: string, silent?: boolean): Promise<any[]> {
    const url = traderId
      ? `${API_BASE}/equity-history?trader_id=${traderId}`
      : `${API_BASE}/equity-history`
    const result = await httpClient.request<any[]>(url, { silent })
    if (!result.success) throw new Error('Failed to fetch equity history')
    return result.data!
  },

  async getEquityHistoryBatch(
    traderIds: string[],
    hours?: number
  ): Promise<any> {
    const result = await httpClient.post<any>(
      `${API_BASE}/equity-history-batch`,
      { trader_ids: traderIds, hours: hours || 0 }
    )
    if (!result.success) throw new Error('Failed to fetch batch equity history')
    return result.data!
  },

  async getTopTraders(): Promise<any[]> {
    const result = await httpClient.get<any[]>(`${API_BASE}/top-traders`)
    if (!result.success) throw new Error('Failed to fetch top traders')
    return result.data!
  },

  async getPublicTraderConfig(traderId: string): Promise<any> {
    const result = await httpClient.get<any>(
      `${API_BASE}/traders/${traderId}/public-config`
    )
    if (!result.success) throw new Error('Failed to fetch public trader config')
    return result.data!
  },

  async saveCompetitionRules(body: {
    reference_initial_usd: number
    scoring: string
    start_at?: string
    end_at?: string
  }): Promise<void> {
    const result = await httpClient.request(`${API_BASE}/competition/rules`, {
      method: 'PUT',
      data: body,
    })
    if (!result.success) throw new Error(result.message || 'Failed to save rules')
  },

  async getCompetition(): Promise<CompetitionData> {
    const result = await httpClient.get<CompetitionData>(
      `${API_BASE}/competition`
    )
    if (!result.success) throw new Error('Failed to fetch competition data')
    return result.data!
  },

  async getPositionHistory(
    traderId: string,
    limit: number = 100,
    silent?: boolean
  ): Promise<PositionHistoryResponse> {
    const result = await httpClient.request<PositionHistoryResponse>(
      `${API_BASE}/positions/history?trader_id=${traderId}&limit=${limit}`,
      { silent }
    )
    if (!result.success) throw new Error('Failed to fetch position history')
    return result.data!
  },

  async getPositionReplay(
    traderId: string,
    positionId: number
  ): Promise<PositionReplayResponse> {
    const result = await httpClient.request<PositionReplayResponse>(
      `${API_BASE}/positions/replay?trader_id=${traderId}&position_id=${positionId}`,
      { silent: true }
    )
    if (!result.success) throw new Error('Failed to load position replay')
    return result.data!
  },
}
