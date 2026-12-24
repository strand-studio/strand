import { API_BASE, httpClient } from './helpers'

export type ResourceHealthFields = {
  last_test_ok?: boolean
  tested?: boolean
  latency_ms?: number
  last_error?: string
  last_test_at?: string
}

export type ResourceDefaults = {
  default_model_id: string
  default_agent_id: string
  default_exchange_id: string
  alert_platform_ids: string[]
  ai_budget_usd?: number
  updated_at?: string
}

export type ResourceAgent = ResourceHealthFields & {
  id: string
  name: string
  kind: string
  configured?: boolean
  installed?: boolean
  enabled?: boolean
  agent_type?: string
}

export type ResourcesUsageBucket = {
  usd?: number
  calls?: number
}

export type ResourcesUsageSpend = {
  today_usd?: number
  today_calls?: number
  week_usd?: number
  week_calls?: number
  month_usd?: number
  month_calls?: number
  by_model_today?: Record<string, ResourcesUsageBucket | number>
  by_model_week?: Record<string, ResourcesUsageBucket | number>
  by_provider_today?: Record<string, ResourcesUsageBucket | number>
  by_provider_week?: Record<string, ResourcesUsageBucket | number>
}

export type ResourcesUsageQuota = {
  budget_usd?: number
  spent_usd?: number
  remaining_usd?: number
  used_pct?: number
  period?: string
}

export type ResourcesProviderBalance = {
  model_id: string
  name?: string
  provider?: string
  remaining?: number
  currency?: string
  available?: boolean
  source?: string
  note?: string
}

export type ResourcesUsage = {
  spend?: ResourcesUsageSpend
  quota?: ResourcesUsageQuota
  balances?: ResourcesProviderBalance[]
}

export type ResourcesOverview = {
  models: Array<
    Record<string, unknown> &
      ResourceHealthFields & {
        id: string
        name?: string
        enabled?: boolean
        provider?: string
        customModelName?: string
        spend_today_usd?: number
        spend_today_calls?: number
        spend_week_usd?: number
        spend_week_calls?: number
      }
  >
  agents: ResourceAgent[]
  platforms: Array<
    Record<string, unknown> &
      ResourceHealthFields & {
        id: string
        name?: string
        platform_type?: string
        enabled?: boolean
        alerts_enabled?: boolean
      }
  >
  exchanges: Array<
    Record<string, unknown> &
      ResourceHealthFields & {
        id: string
        name?: string
        account_name?: string
        exchange_type?: string
        enabled?: boolean
      }
  >
  defaults: ResourceDefaults
  usage?: ResourcesUsage
}

export type ResourceKind = 'model' | 'agent' | 'platform' | 'exchange'

export type ResourceDetailField = {
  key: string
  label: string
  value: string
  secret: boolean
  has_value: boolean
}

export type ResourceDetail = {
  kind: ResourceKind
  id: string
  title: string
  type: string
  fields: ResourceDetailField[]
}

export type ResourceTestResult = {
  ok: boolean
  error?: string
  latency_ms?: number
  tested_at?: string
  kind?: string
  id?: string
  permissions?: {
    can_read?: boolean
    can_trade?: string
    can_withdraw?: string
    withdraw_risk?: boolean
    note?: string
  }
}

export const resourcesApi = {
  async overview(): Promise<ResourcesOverview> {
    const result = await httpClient.get<ResourcesOverview>(`${API_BASE}/resources`)
    if (!result.success) throw new Error('Failed to load resources')
    return (
      result.data || {
        models: [],
        agents: [],
        platforms: [],
        exchanges: [],
        defaults: {
          default_model_id: '',
          default_agent_id: '',
          default_exchange_id: '',
          alert_platform_ids: [],
        },
      }
    )
  },

  async saveUsageBudget(aiBudgetUsd: number): Promise<{ ai_budget_usd: number }> {
    const result = await httpClient.request<{ ai_budget_usd: number }>(
      `${API_BASE}/resources/usage-budget`,
      { method: 'PUT', data: { ai_budget_usd: aiBudgetUsd } }
    )
    if (!result.success) {
      throw new Error(result.message || 'Failed to save AI budget')
    }
    return result.data || { ai_budget_usd: aiBudgetUsd }
  },

  async getDefaults(): Promise<ResourceDefaults> {
    const result = await httpClient.get<ResourceDefaults>(
      `${API_BASE}/resources/defaults`
    )
    if (!result.success) throw new Error('Failed to load resource defaults')
    return (
      result.data || {
        default_model_id: '',
        default_agent_id: '',
        default_exchange_id: '',
        alert_platform_ids: [],
      }
    )
  },

  async saveDefaults(body: Partial<ResourceDefaults>): Promise<ResourceDefaults> {
    const result = await httpClient.request<ResourceDefaults>(
      `${API_BASE}/resources/defaults`,
      { method: 'PUT', data: body }
    )
    if (!result.success) throw new Error(result.message || 'Failed to save defaults')
    return result.data!
  },

  async detail(kind: ResourceKind, id: string): Promise<ResourceDetail> {
    const result = await httpClient.get<ResourceDetail>(
      `${API_BASE}/resources/${encodeURIComponent(kind)}/${encodeURIComponent(id)}/detail`
    )
    if (!result.success || !result.data) {
      throw new Error(result.message || 'Failed to load resource detail')
    }
    return result.data
  },

  async reveal(kind: ResourceKind, id: string, field: string): Promise<string> {
    const result = await httpClient.request<{ field: string; value: string }>(
      `${API_BASE}/resources/${encodeURIComponent(kind)}/${encodeURIComponent(id)}/reveal`,
      { method: 'POST', data: { field }, silent: true }
    )
    if (!result.success || !result.data) {
      throw new Error(result.message || 'Failed to reveal value')
    }
    return result.data.value
  },

  async setAgentEnabled(
    id: string,
    enabled: boolean
  ): Promise<{ id: string; enabled: boolean }> {
    const result = await httpClient.request<{ id: string; enabled: boolean }>(
      `${API_BASE}/resources/agent/${encodeURIComponent(id)}/enabled`,
      { method: 'PUT', data: { enabled } }
    )
    if (!result.success || !result.data) {
      throw new Error(result.message || 'Failed to update agent status')
    }
    return result.data
  },

  async test(
    kind: ResourceKind,
    id: string
  ): Promise<ResourceTestResult> {
    const result = await httpClient.request<ResourceTestResult>(
      `${API_BASE}/resources/${encodeURIComponent(kind)}/${encodeURIComponent(id)}/test`,
      { method: 'POST', data: {}, silent: true }
    )
    if (!result.success) {
      const errData = (result as { errorData?: ResourceTestResult }).errorData
      return {
        ok: false,
        error: result.message || errData?.error || 'test failed',
        latency_ms: errData?.latency_ms,
        tested_at: errData?.tested_at,
        kind,
        id,
      }
    }
    return result.data || { ok: true }
  },
}
