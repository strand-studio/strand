import { describe, expect, it } from 'vitest'
import type { LaunchPreflightResult } from './types'
import {
  checkIsPassing,
  primaryFailingExchangeId,
  primarySetupTarget,
  setupQueryForPreflight,
  setupPathFor,
  setupTargetForCheck,
} from './preflight'

function result(
  checks: LaunchPreflightResult['checks']
): LaunchPreflightResult {
  return {
    ready: false,
    checks,
    min_trading_usdc: 12,
    checked_at: new Date().toISOString(),
  }
}

describe('checkIsPassing', () => {
  it('treats only ok and skipped as passing', () => {
    expect(checkIsPassing({ id: 'x', status: 'ok' })).toBe(true)
    expect(checkIsPassing({ id: 'x', status: 'skipped' })).toBe(true)
    expect(checkIsPassing({ id: 'x', status: 'warning' })).toBe(false)
    expect(checkIsPassing({ id: 'x', status: 'failed' })).toBe(false)
    expect(checkIsPassing(undefined)).toBe(false)
  })
})

describe('setupTargetForCheck', () => {
  it('routes Hyperliquid trade-auth to hyperliquid', () => {
    expect(
      setupTargetForCheck({
        id: 'exchange_trade_auth',
        status: 'failed',
        exchange_id: 'hl-1',
        exchange_type: 'hyperliquid',
      })
    ).toBe('hyperliquid')
  })

  it('routes CEX account failure to exchange', () => {
    expect(
      setupTargetForCheck({
        id: 'exchange_account',
        status: 'failed',
        code: 'permission_denied',
        exchange_id: 'bn-1',
        exchange_type: 'binance',
      })
    ).toBe('exchange')
  })

  it('routes HL funds shortfall to hyperliquid-funds', () => {
    expect(
      setupTargetForCheck({
        id: 'exchange_funds',
        status: 'failed',
        exchange_type: 'hyperliquid',
      })
    ).toBe('hyperliquid-funds')
  })

  it('routes CEX funds shortfall to exchange', () => {
    expect(
      setupTargetForCheck({
        id: 'exchange_funds',
        status: 'failed',
        exchange_id: 'by-1',
        exchange_type: 'bybit',
      })
    ).toBe('exchange')
  })
})

describe('setupQueryForPreflight', () => {
  it('builds exchange deep-link with exchange_id', () => {
    const q = setupQueryForPreflight(
      result([
        {
          id: 'exchange_account',
          status: 'failed',
          exchange_id: 'ex-okx-9',
          exchange_type: 'okx',
          message: 'IP blocked',
        },
      ])
    )
    expect(q).toBe('setup=exchange&exchange_id=ex-okx-9')
    expect(primaryFailingExchangeId(result([{
      id: 'exchange_account',
      status: 'failed',
      exchange_id: 'ex-okx-9',
      exchange_type: 'okx',
    }]))).toBe('ex-okx-9')
  })

  it('prefers ai-model when the AI model check fails first', () => {
    expect(
      primarySetupTarget(
        result([
          { id: 'ai_model', status: 'failed', message: 'no API key' },
          {
            id: 'exchange_account',
            status: 'failed',
            exchange_type: 'binance',
            exchange_id: 'bn-1',
          },
        ])
      )
    ).toBe('ai-model')
  })
})

describe('setupPathFor', () => {
  it('sends credential fixes to Settings → Resources', () => {
    expect(setupPathFor('ai-model')).toBe(
      '/settings?tab=resources&configure=model'
    )
    expect(setupPathFor('exchange', 'ex-okx-9')).toBe(
      '/settings?tab=resources&configure=exchange&id=ex-okx-9'
    )
    expect(setupPathFor('hyperliquid')).toBe(
      '/settings?tab=resources&configure=exchange&type=hyperliquid'
    )
  })

  it('keeps Hyperliquid funding on the Autopilot panel', () => {
    expect(setupPathFor('hyperliquid-funds')).toBe(
      '/autopilot?view=autopilot&setup=hyperliquid-funds'
    )
  })
})
