import { api } from '../api'
import type { AIModel, Exchange } from '../../types'
import type { SetupTarget } from './types'

export function modelHasCredential(model: AIModel) {
  return Boolean(model.has_api_key || model.apiKey)
}

export function exchangeHasKey(exchange: Exchange) {
  if ((exchange.exchange_type || '').toLowerCase() === 'paper') return true
  return Boolean(exchange.has_api_key || exchange.apiKey)
}

export function isHyperliquidExchange(exchange: Exchange) {
  return exchange.exchange_type === 'hyperliquid'
}

const BYOK_PROVIDERS = new Set([
  'deepseek',
  'openai',
  'claude',
  'qwen',
  'gemini',
  'grok',
  'kimi',
  'minimax',
])

export function isBYOKModel(model: AIModel) {
  return BYOK_PROVIDERS.has((model.provider || '').toLowerCase())
}

/** Picks the first enabled BYOK model that has an API key. */
export function pickTradingModel(models: AIModel[]) {
  return (
    models.find(
      (model) =>
        isBYOKModel(model) && model.enabled && modelHasCredential(model)
    ) || null
  )
}

function isReadyHyperliquid(exchange: Exchange) {
  return (
    isHyperliquidExchange(exchange) &&
    exchange.enabled &&
    exchangeHasKey(exchange) &&
    Boolean(exchange.hyperliquidBuilderApproved) &&
    (exchange.hyperliquidWalletAddr || '').trim() !== ''
  )
}

function isReadyCex(exchange: Exchange) {
  if (isHyperliquidExchange(exchange)) return false
  // Aster / Lighter need venue-specific fields; treat key presence as enough
  // for launch resolution — server preflight does the deep check.
  if (exchange.exchange_type === 'aster') {
    return (
      exchange.enabled &&
      Boolean(exchange.asterUser && exchange.asterSigner && exchange.has_api_key)
    )
  }
  if (exchange.exchange_type === 'lighter') {
    return (
      exchange.enabled &&
      Boolean(exchange.lighterWalletAddr && exchange.has_api_key)
    )
  }
  return exchange.enabled && exchangeHasKey(exchange)
}

/**
 * Prefer a fully-authorized Hyperliquid account; otherwise the first enabled
 * CEX / venue with credentials so Binance/Bybit users are not blocked by HL-only
 * Autopilot resolution.
 */
export function pickTradingExchange(exchanges: Exchange[]) {
  return (
    exchanges.find(isReadyHyperliquid) ||
    exchanges.find(isReadyCex) ||
    null
  )
}

/**
 * Resolves a launch-capable AI model (any enabled provider with the user's own
 * API key). Returns null when none is configured — the caller routes the user
 * into AI model setup.
 */
export async function resolveLaunchModel(): Promise<AIModel | null> {
  const models = await api.getModelConfigs()
  return pickTradingModel(models)
}

export type ResolveLaunchExchangeResult =
  | { exchange: Exchange }
  | { exchange: null; reason: string; setupTarget: SetupTarget }

/**
 * Resolves a launch-capable exchange. Returns the exchange or a message
 * explaining the most specific missing prerequisite (+ setup deep-link target).
 */
export async function resolveLaunchExchange(): Promise<ResolveLaunchExchangeResult> {
  const exchanges = await api.getExchangeConfigs()
  const ready = pickTradingExchange(exchanges)
  if (ready) return { exchange: ready }

  const hyperliquid = exchanges.find(isHyperliquidExchange)
  const cexCandidate = exchanges.find(
    (ex) => !isHyperliquidExchange(ex) && ex.enabled
  )

  // Prefer guiding the user toward a partially-configured CEX they already added.
  if (cexCandidate) {
    if (!exchangeHasKey(cexCandidate) && cexCandidate.exchange_type !== 'aster') {
      return {
        exchange: null,
        setupTarget: 'exchange',
        reason: `Finish ${cexCandidate.account_name || cexCandidate.exchange_type} API credentials (and IP whitelist if required).`,
      }
    }
    return {
      exchange: null,
      setupTarget: 'exchange',
      reason: `Exchange ${cexCandidate.account_name || cexCandidate.exchange_type} is not ready for trading yet. Open its settings to finish setup.`,
    }
  }

  if (!hyperliquid) {
    return {
      exchange: null,
      setupTarget: 'hyperliquid',
      reason:
        'No trading exchange is connected. Connect Hyperliquid or add a CEX API account first.',
    }
  }
  if (!hyperliquid.enabled) {
    return {
      exchange: null,
      setupTarget: 'hyperliquid',
      reason: 'The Hyperliquid account is disabled. Enable it first.',
    }
  }
  if (!exchangeHasKey(hyperliquid)) {
    return {
      exchange: null,
      setupTarget: 'hyperliquid',
      reason:
        'The Hyperliquid agent key is missing. Reconnect Hyperliquid and save the agent wallet.',
    }
  }
  if (!hyperliquid.hyperliquidBuilderApproved) {
    return {
      exchange: null,
      setupTarget: 'hyperliquid',
      reason:
        'Hyperliquid builder authorization is not complete. Finish wallet authorization first.',
    }
  }
  return {
    exchange: null,
    setupTarget: 'hyperliquid',
    reason:
      'The Hyperliquid wallet address is missing. Reconnect Hyperliquid first.',
  }
}
