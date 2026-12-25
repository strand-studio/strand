import type {
  AIModel,
  Exchange,
  ExchangeAccountStateResponse,
  UpdateModelConfigRequest,
  UpdateExchangeConfigRequest,
  CreateExchangeRequest,
} from '../../types'
import { API_BASE, httpClient, CryptoService } from './helpers'
import { diagnoseWebCryptoEnvironment } from '../crypto'
import { applyServerProviderDefaults } from '../../components/trader/model-constants'
import { attributedErrorFrom } from '../errorAttribution'

/** Wraps secrets in the server's transport envelope when the server enables
 *  it and the page runs in a WebCrypto-capable (secure) context. */
async function sealPayload(request: unknown): Promise<unknown> {
  const config = await CryptoService.fetchCryptoConfig()
  if (!config.transport_encryption) return request
  if (!diagnoseWebCryptoEnvironment().hasSubtleCrypto) return request
  await CryptoService.initialize(await CryptoService.fetchPublicKey())
  return CryptoService.encryptSensitiveData(
    JSON.stringify(request),
    localStorage.getItem('user_id') || '',
    sessionStorage.getItem('session_id') || ''
  )
}

export type StrandBackup = {
  format: string
  version: number
  exported_at?: string
  include_secrets?: boolean
  models?: unknown[]
  exchanges?: unknown[]
  strategies?: unknown[]
  traders?: unknown[]
}

export const configApi = {
  async exportBackup(includeSecrets = false): Promise<StrandBackup> {
    const q = includeSecrets ? '?include_secrets=1' : ''
    const result = await httpClient.get<StrandBackup>(
      `${API_BASE}/backup/export${q}`
    )
    if (!result.success || !result.data) {
      throw new Error(result.message || 'Failed to export backup')
    }
    return result.data
  },

  async importBackup(
    backup: StrandBackup & { restore_secrets?: boolean }
  ): Promise<{
    restored_strategies?: number
    restored_models?: number
    restored_exchanges?: number
  }> {
    const result = await httpClient.post<{
      restored_strategies?: number
      restored_models?: number
      restored_exchanges?: number
    }>(`${API_BASE}/backup/import`, backup)
    if (!result.success) {
      throw new Error(result.message || 'Failed to import backup')
    }
    return result.data || {}
  },

  async getModelConfigs(): Promise<AIModel[]> {
    const result = await httpClient.get<AIModel[]>(`${API_BASE}/models`)
    if (!result.success) throw new Error('Failed to fetch model configs')
    if (!Array.isArray(result.data)) return []
    return result.data
  },

  async getSupportedModels(): Promise<AIModel[]> {
    const result = await httpClient.get<AIModel[]>(
      `${API_BASE}/supported-models`
    )
    if (!result.success) throw new Error('Failed to fetch supported models')
    const models = Array.isArray(result.data) ? result.data : []
    applyServerProviderDefaults(models)
    return models
  },

  async getPromptTemplates(): Promise<string[]> {
    const res = await fetch(`${API_BASE}/prompt-templates`)
    if (!res.ok) throw new Error('Failed to fetch prompt templates')
    const data = await res.json()
    if (Array.isArray(data.templates)) {
      return data.templates.map((item: { name: string }) => item.name)
    }
    return []
  },

  async testModelConfig(request: {
    provider: string
    model_id?: string
    api_key: string
    custom_api_url?: string
    custom_model_name?: string
  }): Promise<void> {
    const result = await httpClient.request<{ ok?: boolean; error?: string }>(
      `${API_BASE}/models/test`,
      { method: 'POST', data: request, timeout: 60000, silent: true }
    )
    const body = result.data
    const failed =
      !result.success ||
      body?.ok === false ||
      Boolean(body?.error) ||
      Boolean(result.errorData?.ok === false)
    if (failed) {
      const source = body?.error ? body : result.errorData
      const err = attributedErrorFrom(
        source,
        result.message || 'AI connection test failed'
      )
      throw err
    }
  },

  async testExchangeConfig(request: {
    exchange_id?: string
    exchange_type: string
    api_key?: string
    secret_key?: string
    passphrase?: string
    testnet?: boolean
    hyperliquid_wallet_addr?: string
    hyperliquid_unified_account?: boolean
    aster_user?: string
    aster_signer?: string
    aster_private_key?: string
    lighter_wallet_addr?: string
    lighter_private_key?: string
    lighter_api_key_private_key?: string
    lighter_api_key_index?: number
    paper_balance?: number
  }): Promise<void> {
    const result = await httpClient.request<{ ok?: boolean; error?: string }>(
      `${API_BASE}/exchanges/test`,
      { method: 'POST', data: request, timeout: 60000, silent: true }
    )
    if (!result.success) {
      throw attributedErrorFrom(
        result.errorData,
        result.message || 'Exchange connection test failed'
      )
    }
  },

  async updateModelConfigs(request: UpdateModelConfigRequest): Promise<void> {
    const result = await httpClient.put<{ ok?: boolean; error?: string }>(
      `${API_BASE}/models`,
      await sealPayload(request)
    )
    if (
      !result.success ||
      result.data?.ok === false ||
      result.errorData?.ok === false
    ) {
      throw new Error(
        result.data?.error ||
          (result.errorData as { error?: string } | undefined)?.error ||
          result.message ||
          'Failed to update model configs'
      )
    }
  },

  async getExchangeConfigs(): Promise<Exchange[]> {
    const result = await httpClient.get<Exchange[]>(`${API_BASE}/exchanges`)
    if (!result.success) throw new Error('Failed to fetch exchange configs')
    return result.data!
  },

  async getExchangeAccountState(): Promise<ExchangeAccountStateResponse> {
    const result = await httpClient.get<ExchangeAccountStateResponse>(
      `${API_BASE}/exchanges/account-state`
    )
    if (!result.success || !result.data) {
      throw new Error('Failed to fetch exchange account states')
    }
    return result.data
  },

  async getSupportedExchanges(): Promise<Exchange[]> {
    const result = await httpClient.get<Exchange[]>(
      `${API_BASE}/supported-exchanges`
    )
    if (!result.success) throw new Error('Failed to fetch supported exchanges')
    return result.data!
  },

  async updateExchangeConfigs(
    request: UpdateExchangeConfigRequest
  ): Promise<void> {
    const result = await httpClient.put(`${API_BASE}/exchanges`, request)
    if (!result.success)
      throw new Error(result.message || 'Failed to update exchange configs')
  },

  async createExchange(
    request: CreateExchangeRequest
  ): Promise<{ id: string }> {
    const result = await httpClient.post<{ id: string }>(
      `${API_BASE}/exchanges`,
      request
    )
    if (!result.success)
      throw new Error(result.message || 'Failed to create exchange account')
    return result.data!
  },

  async createExchangeEncrypted(
    request: CreateExchangeRequest
  ): Promise<{ id: string }> {
    const result = await httpClient.post<{ id: string }>(
      `${API_BASE}/exchanges`,
      await sealPayload(request)
    )
    if (!result.success)
      throw new Error(result.message || 'Failed to create exchange account')
    return result.data!
  },

  async deleteModel(modelId: string): Promise<void> {
    const result = await httpClient.delete(`${API_BASE}/models/${modelId}`)
    if (!result.success) throw new Error('Failed to delete model configuration')
  },

  async deleteExchange(exchangeId: string): Promise<void> {
    const result = await httpClient.delete(
      `${API_BASE}/exchanges/${exchangeId}`
    )
    if (!result.success) throw new Error('Failed to delete exchange account')
  },

  async updateExchangeConfigsEncrypted(
    request: UpdateExchangeConfigRequest
  ): Promise<void> {
    const result = await httpClient.put(
      `${API_BASE}/exchanges`,
      await sealPayload(request)
    )
    if (!result.success)
      throw new Error(result.message || 'Failed to update exchange configs')
  },

  async getExchangePermissionMatrix(): Promise<{
    accounts: Array<{
      id: string
      account_name?: string
      exchange_type?: string
      testnet?: boolean
      can_read?: boolean
      can_trade?: string
      can_withdraw?: string
      withdraw_risk?: boolean
      note?: string
    }>
  }> {
    const result = await httpClient.get<{
      accounts: Array<{
        id: string
        account_name?: string
        exchange_type?: string
        testnet?: boolean
        can_read?: boolean
        can_trade?: string
        can_withdraw?: string
        withdraw_risk?: boolean
        note?: string
      }>
    }>(`${API_BASE}/exchanges/permissions`)
    if (!result.success || !result.data) {
      throw new Error('Failed to load exchange permissions')
    }
    return result.data
  },

  async getServerIP(): Promise<{
    public_ip: string
    message: string
  }> {
    const result = await httpClient.get<{
      public_ip: string
      message: string
    }>(`${API_BASE}/server-ip`)
    if (!result.success) throw new Error('Failed to fetch server IP')
    return result.data!
  },
}
