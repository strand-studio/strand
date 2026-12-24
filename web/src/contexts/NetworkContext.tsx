import {
  createContext,
  useCallback,
  useContext,
  useEffect,
  useMemo,
  useState,
  type ReactNode,
} from 'react'
import { mutate as globalMutate } from 'swr'

export type NetworkMode = 'mainnet' | 'testnet'

/** Exchanges that support a testnet environment in Strand. */
export const TESTNET_EXCHANGES = new Set(['binance', 'bybit', 'okx'])

interface NetworkContextType {
  network: NetworkMode
  isTestnet: boolean
  setNetwork: (mode: NetworkMode) => void
  toggleNetwork: () => void
}

const NetworkContext = createContext<NetworkContextType | undefined>(undefined)

const STORAGE_KEY = 'strand.network'

function readStoredNetwork(): NetworkMode {
  try {
    const raw = localStorage.getItem(STORAGE_KEY)
    if (raw === 'testnet' || raw === 'mainnet') return raw
  } catch {
    /* ignore storage errors */
  }
  return 'mainnet'
}

export function NetworkProvider({ children }: { children: ReactNode }) {
  const [network, setNetworkState] = useState<NetworkMode>(() =>
    readStoredNetwork()
  )

  const setNetwork = useCallback((next: NetworkMode) => {
    try {
      localStorage.setItem(STORAGE_KEY, next)
    } catch {
      /* ignore storage errors */
    }
    setNetworkState((prev) => {
      if (prev !== next) {
        void globalMutate(() => true, undefined, { revalidate: true })
      }
      return next
    })
  }, [])

  const toggleNetwork = useCallback(() => {
    setNetwork(network === 'testnet' ? 'mainnet' : 'testnet')
  }, [network, setNetwork])

  useEffect(() => {
    document.documentElement.setAttribute('data-network', network)
  }, [network])

  const value = useMemo(
    () => ({
      network,
      isTestnet: network === 'testnet',
      setNetwork,
      toggleNetwork,
    }),
    [network, setNetwork, toggleNetwork]
  )

  return (
    <NetworkContext.Provider value={value}>{children}</NetworkContext.Provider>
  )
}

export function useNetwork(): NetworkContextType {
  const ctx = useContext(NetworkContext)
  if (!ctx) {
    throw new Error('useNetwork must be used within a NetworkProvider')
  }
  return ctx
}
