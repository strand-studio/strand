// Constants for AI model and provider configuration

export interface AIProviderConfig {
  defaultModel: string
  /** OpenAI-compatible Base URL used as the blank-field default. */
  apiUrl: string
  /** Console / signup page where the user creates an API key. */
  apiKeyUrl: string
  apiName: string
}

// Get friendly AI model display name
export function getModelDisplayName(modelId: string): string {
  switch (modelId.toLowerCase()) {
    case 'deepseek':
      return 'DeepSeek'
    case 'qwen':
      return 'Qwen'
    case 'claude':
      return 'Claude'
    default:
      return modelId.toUpperCase()
  }
}

// Extract name part after underscore
export function getShortName(fullName: string): string {
  const parts = fullName.split('_')
  return parts.length > 1 ? parts[parts.length - 1] : fullName
}

// AI Provider configuration - default models and API endpoints.
// Server values from mcp.ResolveEndpoint override these at runtime via
// applyServerProviderDefaults; keep them in sync as the offline fallback.
export const AI_PROVIDER_CONFIG: Record<string, AIProviderConfig> = {
  deepseek: {
    defaultModel: 'deepseek-flash',
    apiUrl: 'https://api.deepseek.com',
    apiKeyUrl: 'https://platform.deepseek.com/api_keys',
    apiName: 'DeepSeek',
  },
  openai: {
    defaultModel: 'gpt-6-luna',
    apiUrl: 'https://api.openai.com/v1',
    apiKeyUrl: 'https://platform.openai.com/api-keys',
    apiName: 'OpenAI',
  },
  qwen: {
    defaultModel: 'qwen3-max',
    apiUrl: 'https://dashscope.aliyuncs.com/compatible-mode/v1',
    apiKeyUrl: 'https://bailian.console.aliyun.com/?tab=model#/api-key',
    apiName: 'Qwen',
  },
  claude: {
    defaultModel: 'claude-sonnet-5-5',
    apiUrl: 'https://api.anthropic.com/v1',
    apiKeyUrl: 'https://console.anthropic.com/settings/keys',
    apiName: 'Claude',
  },
  gemini: {
    defaultModel: 'gemini-3.6-flash',
    apiUrl: 'https://generativelanguage.googleapis.com/v1beta/openai',
    apiKeyUrl: 'https://aistudio.google.com/apikey',
    apiName: 'Gemini',
  },
  grok: {
    defaultModel: 'grok-4.3',
    apiUrl: 'https://api.x.ai/v1',
    apiKeyUrl: 'https://console.x.ai/',
    apiName: 'Grok',
  },
  kimi: {
    defaultModel: 'kimi-k3',
    // Base URL stays .cn for regional defaults; key signup must be
    // international (moonshot.ai) — China-region keys are incompatible.
    apiUrl: 'https://api.moonshot.cn/v1',
    apiKeyUrl: 'https://platform.moonshot.ai/console/api-keys',
    apiName: 'Kimi',
  },
  minimax: {
    defaultModel: 'MiniMax-M2.7',
    apiUrl: 'https://api.minimax.io/v1',
    apiKeyUrl: 'https://platform.minimax.io/user-center/basic-information/interface-key',
    apiName: 'MiniMax',
  },
}

/**
 * Overlay server-resolved defaults (GET /supported-models → default_base_url /
 * default_model from mcp.ResolveEndpoint) so the placeholders always show the
 * endpoint the backend actually calls. Local values stay as offline fallback.
 */
export function applyServerProviderDefaults(
  models: {
    provider?: string
    id?: string
    default_base_url?: string
    default_model?: string
  }[]
): void {
  for (const m of models || []) {
    const key = (m.provider || m.id || '').toLowerCase()
    const cfg = AI_PROVIDER_CONFIG[key]
    if (!cfg) continue
    if (m.default_base_url) cfg.apiUrl = m.default_base_url
    if (m.default_model) cfg.defaultModel = m.default_model
  }
}

/** Resolve provider defaults for Base URL / model placeholders. */
export function getProviderDefaults(provider?: string): AIProviderConfig | null {
  if (!provider) return null
  return AI_PROVIDER_CONFIG[provider.toLowerCase()] || null
}

// Helper function to get exchange display name from exchange ID (UUID)
export function getExchangeDisplayName(
  exchangeId: string | undefined,
  exchanges: {
    id: string
    exchange_type?: string
    name: string
    account_name?: string
  }[]
): string {
  if (!exchangeId) return 'Unknown'
  const exchange = exchanges.find((e) => e.id === exchangeId)
  if (!exchange) return exchangeId.substring(0, 8).toUpperCase() + '...' // Show truncated UUID if not found
  const typeName = exchange.exchange_type?.toUpperCase() || exchange.name
  return exchange.account_name
    ? `${typeName} - ${exchange.account_name}`
    : typeName
}

// Helper function to check if exchange is a perp-dex type (wallet-based)
export function isPerpDexExchange(exchangeType: string | undefined): boolean {
  if (!exchangeType) return false
  const perpDexTypes = ['hyperliquid', 'lighter', 'aster']
  return perpDexTypes.includes(exchangeType.toLowerCase())
}

// Helper function to get wallet address for perp-dex exchanges
export function getWalletAddress(
  exchange:
    | {
        exchange_type?: string
        hyperliquidWalletAddr?: string
        lighterWalletAddr?: string
        asterSigner?: string
      }
    | undefined
): string | undefined {
  if (!exchange) return undefined
  const type = exchange.exchange_type?.toLowerCase()
  switch (type) {
    case 'hyperliquid':
      return exchange.hyperliquidWalletAddr
    case 'lighter':
      return exchange.lighterWalletAddr
    case 'aster':
      return exchange.asterSigner
    default:
      return undefined
  }
}

// Helper function to truncate wallet address for display
export function truncateAddress(
  address: string,
  startLen = 6,
  endLen = 4
): string {
  if (address.length <= startLen + endLen + 3) return address
  return `${address.slice(0, startLen)}...${address.slice(-endLen)}`
}
