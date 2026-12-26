import { api } from '../api'
import { ApiError } from '../httpClient'
import { isGridStrategy } from '../strategy/isGridStrategy'
import {
  describeLaunchFailures,
  primarySetupTarget,
  runLaunchPreflight,
} from './preflight'
import { resolveLaunchExchange, resolveLaunchModel } from './resolve'
import type { LaunchOutcome } from './types'
import type { Strategy } from '../../types'

export const AUTOPILOT_TRADER_NAME = 'Strand Autopilot'
const DEFAULT_STRATEGY_NAME = 'Strand Auto Strategy'
/** Legacy trader name from older builds; still matched so relaunch updates in place. */
const LEGACY_AUTOPILOT_TRADER_NAMES = ['NOFX Autopilot'] as const

export interface LaunchAutopilotOptions {
  /**
   * Provides the strategy id to trade. Called only AFTER preflight passes so
   * a failed launch never mutates or activates a strategy as a side effect.
   */
  ensureStrategy: () => Promise<string>
  scanIntervalMinutes?: number
  /** Existing strategy id used for preflight (grid strategies skip the AI check). */
  strategyId?: string
  /** Grid strategies can launch without a BYOK model. */
  skipAI?: boolean
}

async function peekLaunchStrategy(
  preferredId?: string
): Promise<Strategy | null> {
  try {
    const strategies = await api.getStrategies()
    if (preferredId) {
      const match = strategies.find((strategy) => strategy.id === preferredId)
      if (match) return match
    }
    return (
      strategies.find((strategy) => strategy.is_active) || strategies[0] || null
    )
  } catch {
    return null
  }
}

/**
 * The single Autopilot launch path shared by Strategy Studio and the guided
 * launch panel. Order matters: resolve → preflight (server-side, fresh
 * balances) → strategy → create/update trader → start. No side effects happen
 * before preflight passes.
 */
export async function launchAutopilot(
  options: LaunchAutopilotOptions
): Promise<LaunchOutcome> {
  const {
    ensureStrategy,
    scanIntervalMinutes = 5,
    strategyId: preferredStrategyId,
    skipAI,
  } = options

  try {
    const existing = await peekLaunchStrategy(preferredStrategyId)
    const gridLaunch = Boolean(skipAI) || isGridStrategy(existing?.config)
    const model = await resolveLaunchModel()
    if (!model && !gridLaunch) {
      return {
        ok: false,
        kind: 'setup',
        message:
          'No enabled AI model is ready. Add your own AI provider API key first.',
        setupTarget: 'ai-model',
      }
    }

    const exchangeResult = await resolveLaunchExchange()
    if (!exchangeResult.exchange) {
      return {
        ok: false,
        kind: 'setup',
        message: exchangeResult.reason,
        setupTarget: exchangeResult.setupTarget,
      }
    }
    const exchange = exchangeResult.exchange

    const preflight = await runLaunchPreflight({
      ai_model_id: model?.id || '',
      exchange_id: exchange.id,
      strategy_id: preferredStrategyId || existing?.id,
    })
    if (!preflight.ready) {
      return {
        ok: false,
        kind: 'preflight',
        message:
          describeLaunchFailures(preflight) ||
          'Launch prerequisites are not ready yet.',
        preflight,
        setupTarget: primarySetupTarget(preflight),
      }
    }

    const launchedStrategyId = await ensureStrategy()

    const traderRequest = {
      name: AUTOPILOT_TRADER_NAME,
      ai_model_id: model?.id || '',
      exchange_id: exchange.id,
      strategy_id: launchedStrategyId,
      scan_interval_minutes: scanIntervalMinutes,
      is_cross_margin: true,
      show_in_competition: true,
      btc_eth_leverage: 10,
      altcoin_leverage: 10,
    }

    // Re-fetch the live trader list before deciding create vs update. Stale
    // props/snapshots would create a duplicate "Strand Autopilot" — paying the
    // slow first-create cost again and orphaning dashboards onto a deleted id.
    const existingTraders = await api.getTraders(true)
    const existingTrader =
      existingTraders.find(
        (trader) => trader.trader_name === AUTOPILOT_TRADER_NAME
      ) ||
      existingTraders.find((trader) =>
        LEGACY_AUTOPILOT_TRADER_NAMES.includes(
          trader.trader_name as (typeof LEGACY_AUTOPILOT_TRADER_NAMES)[number]
        )
      ) ||
      null

    const autopilot = existingTrader
      ? await api.updateTrader(existingTrader.trader_id, traderRequest)
      : await api.createTrader(traderRequest)

    if (!autopilot.is_running) {
      try {
        await api.startTrader(autopilot.trader_id)
      } catch (err) {
        // Launch is idempotent: the update path restarts a running trader
        // asynchronously, so a racing "already running" rejection is success.
        const alreadyRunning =
          err instanceof ApiError &&
          err.errorKey === 'trader.start.already_running'
        if (!alreadyRunning) throw err
      }
    }

    return {
      ok: true,
      traderId: autopilot.trader_id,
      warning: autopilot.startup_warning,
    }
  } catch (err) {
    // The server re-runs preflight on start; surface its structured result if
    // readiness changed between our check and the start call.
    if (
      err instanceof ApiError &&
      err.errorKey === 'trader.start.preflight_failed'
    ) {
      const preflight = err.errorData?.preflight
      if (preflight) {
        return {
          ok: false,
          kind: 'preflight',
          message: describeLaunchFailures(preflight) || err.message,
          preflight,
          setupTarget: primarySetupTarget(preflight),
        }
      }
    }
    return {
      ok: false,
      kind: 'error',
      message:
        err instanceof Error ? err.message : 'Failed to launch Strand Autopilot',
    }
  }
}

/**
 * Default strategy provisioning for the guided panel: reuse the active
 * strategy (or the first saved one), otherwise create and activate the
 * built-in default.
 */
export async function ensureAutopilotStrategy(): Promise<string> {
  const strategies = await api.getStrategies()
  const existing =
    strategies.find((strategy) => strategy.is_active) || strategies[0]

  if (existing) {
    if (!existing.is_active) {
      await api.activateStrategy(existing.id)
    }
    return existing.id
  }

  const config = await api.getDefaultStrategyConfig()
  const created = await api.createStrategy({
    name: DEFAULT_STRATEGY_NAME,
    description:
      'Built-in strategy: market-ranked or pinned symbols, raw candles, AI decision, hard risk gates.',
    config,
  })
  if (created?.id) {
    await api.activateStrategy(created.id)
    return created.id
  }

  const refreshed = await api.getStrategies()
  const fallback = refreshed.find(
    (strategy) => strategy.name === DEFAULT_STRATEGY_NAME
  )
  if (!fallback) throw new Error('Failed to create default strategy')
  await api.activateStrategy(fallback.id)
  return fallback.id
}
