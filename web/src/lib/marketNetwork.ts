import useSWR from 'swr'
import { api } from './api'
import { resourcesApi } from './api/resources'
import type { Exchange } from '../types'

/**
 * Markets shows public data. For venues that have a testnet (Binance) we follow
 * the network of the user's own account so the data matches what Autopilot /
 * Trade actually use. Anonymous visitors and other venues get mainnet.
 *
 * Rule for exchange=binance:
 *   1. The default exchange (Resources → Scene defaults) if it is a Binance account.
 *   2. Otherwise the first enabled Binance account.
 *   3. Otherwise mainnet.
 */
export function pickMarketTestnet(
  exchange: string,
  accounts: Exchange[],
  defaultExchangeId: string
): boolean {
  if (exchange !== 'binance') return false
  const binance = accounts.filter(
    (a) => (a.exchange_type || '').toLowerCase() === 'binance'
  )
  if (binance.length === 0) return false
  const preferred =
    binance.find((a) => a.id && a.id === defaultExchangeId) ||
    binance.find((a) => a.enabled) ||
    binance[0]
  return Boolean(preferred.testnet)
}

/** Paper accounts stay visible on both Mainnet and Testnet. */
export function exchangeOnNetwork(
  exchange: { exchange_type?: string; testnet?: boolean } | null | undefined,
  isTestnet: boolean
): boolean {
  if (!exchange) return !isTestnet
  if ((exchange.exchange_type || '').toLowerCase() === 'paper') return true
  return Boolean(exchange.testnet) === isTestnet
}

/** Returns whether Markets should read the testnet board/klines for `exchange`. */
export function useMarketTestnet(exchange: string, loggedIn: boolean): boolean {
  const { data } = useSWR(
    loggedIn && exchange === 'binance' ? ['market-network', exchange] : null,
    async () => {
      const [accounts, defaults] = await Promise.all([
        api.getExchangeConfigs(),
        resourcesApi.getDefaults().catch(() => null),
      ])
      return { accounts, defaultExchangeId: defaults?.default_exchange_id || '' }
    },
    { revalidateOnFocus: false, shouldRetryOnError: false }
  )
  if (!data) return false
  return pickMarketTestnet(exchange, data.accounts, data.defaultExchangeId)
}
