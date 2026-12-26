import { useCallback, useEffect, useMemo, useState } from 'react'
import { Link, useNavigate, useSearchParams } from 'react-router'
import {
  Bot,
  Check,
  Loader2,
  Plus,
  RefreshCw,
  Save,
  Shield,
  Sparkles,
  Trash2,
} from 'lucide-react'
import { useAuth } from '../contexts/AuthContext'
import { isGuest, requireGuestLogin } from '../lib/guest'
import { useLanguage } from '../contexts/LanguageContext'
import { t } from '../i18n/translations'
import { DeepVoidBackground } from '../components/common/DeepVoidBackground'
import { api } from '../lib/api'
import { causeHint, causeLabel } from '../lib/errorAttribution'
import useSWR from 'swr'
import { confirmToast, notify } from '../lib/notify'
import type {
  AIStrategyConfig,
  CoinSourceConfig,
  IndicatorConfig,
  GridStrategyConfig,
  RiskControlConfig,
  Strategy,
  StrategyConfig,
} from '../types'
import {
  GridStrategyEditor,
  defaultGridConfig,
  gridConfigError,
} from '../components/strategy/GridStrategyEditor'
import { launchAutopilot } from '../lib/launch/launchAutopilot'
import { isGridStrategy } from '../lib/strategy/isGridStrategy'
import {
  setupPathFor,
  setupPathForPreflight,
} from '../lib/launch/preflight'
import type { MarketSymbol } from '../lib/api/data'
import { buildDashboardPath, ROUTES } from '../router/paths'
import { BacktestPanel } from '../components/strategy/BacktestPanel'

const API_BASE = import.meta.env.VITE_API_BASE || ''

type Scope =
  | 'all'
  | 'crypto'
  | 'stock'
  | 'commodity'
  | 'index'
  | 'forex'
  | 'pre_ipo'

const scopeOptions: Array<{
  value: Scope
  zh: string
  en: string
  id: string
}> = [
  { value: 'all', zh: '全部', en: 'All', id: 'Semua' },
  { value: 'stock', zh: '美股', en: 'US Stocks', id: 'Saham AS' },
  { value: 'crypto', zh: '加密', en: 'Crypto', id: 'Kripto' },
  { value: 'commodity', zh: '大宗商品', en: 'Commodities', id: 'Komoditas' },
  { value: 'index', zh: '指数', en: 'Indices', id: 'Indeks' },
  { value: 'forex', zh: '外汇', en: 'FX', id: 'Valas' },
  { value: 'pre_ipo', zh: 'Pre-IPO', en: 'Pre-IPO', id: 'Pre-IPO' },
]

const timeframeOptions = ['5m', '15m', '30m', '1h', '4h', '1d']
const barCountOptions = [20, 30, 50]
const topNOptions = [5, 6, 7, 8, 9, 10]
const maxCandidateCoins = 10
const rankDirectionOptions: Array<{
  value: NonNullable<CoinSourceConfig['hyper_rank_direction']>
  zh: string
  en: string
  id: string
}> = [
  { value: 'volume', zh: '成交额', en: 'Volume', id: 'Volume' },
  { value: 'gainers', zh: '涨幅', en: 'Gainers', id: 'Naik' },
  { value: 'losers', zh: '跌幅', en: 'Losers', id: 'Turun' },
]
const dynamicSourceTypes = new Set<string>([
  'hyper_rank',
  'hyper_all',
  'hyper_main',
  'ai500',
  'oi_top',
  'oi_low',
])
const confidenceOptions = [65, 75, 82]

const text = (language: string, zh: string, en: string, id?: string) =>
  language === 'zh' ? zh : language === 'id' && id ? id : en

type Profile = 'careful' | 'balanced' | 'active'

const profileOptions: Array<{
  value: Profile
  zh: string
  en: string
  id: string
  zhNote: string
  enNote: string
  idNote: string
  maxPositions: number
  leverage: number
  confidence: number
  topN: number
  timeframe: string
  bars: number
  margin: number
  promptZh: string
  promptEn: string
  promptId: string
}> = [
  {
    value: 'careful',
    zh: '稳健',
    en: 'Careful',
    id: 'Hati-hati',
    zhNote: '交易更少，只在信号一致时入场',
    enNote: 'Fewer trades, only aligned signals',
    idNote: 'Lebih sedikit trade, hanya saat sinyal selaras',
    maxPositions: 1,
    leverage: 10,
    confidence: 82,
    topN: 5,
    timeframe: '1h',
    bars: 30,
    margin: 1.0,
    promptZh:
      '稳健模式：只在趋势与 K 线结构一致时入场，信号冲突时观望。',
    promptEn:
      'Careful mode: enter only when trend and candle structure agree; stand aside when signals conflict.',
    promptId:
      'Mode hati-hati: masuk hanya saat tren dan struktur candle selaras; tunggu jika sinyal bertentangan.',
  },
  {
    value: 'balanced',
    zh: '均衡',
    en: 'Balanced',
    id: 'Seimbang',
    zhNote: '机会与风险的推荐平衡',
    enNote: 'Recommended balance of opportunity and risk',
    idNote: 'Keseimbangan peluang dan risiko yang disarankan',
    maxPositions: 2,
    leverage: 10,
    confidence: 75,
    topN: 5,
    timeframe: '15m',
    bars: 30,
    margin: 1.0,
    promptZh:
      '均衡模式：优先排行靠前的标的，趋势未变时继续持有。',
    promptEn:
      'Balanced mode: prioritize top-ranked symbols and hold while the trend stays intact.',
    promptId:
      'Mode seimbang: utamakan simbol peringkat atas dan tahan selama tren masih utuh.',
  },
  {
    value: 'active',
    zh: '积极',
    en: 'Active',
    id: 'Aktif',
    zhNote: '更快跟随趋势，持仓更多',
    enNote: 'Faster trend capture with more positions',
    idNote: 'Menangkap tren lebih cepat dengan lebih banyak posisi',
    maxPositions: 3,
    leverage: 10,
    confidence: 68,
    topN: 8,
    timeframe: '5m',
    bars: 50,
    margin: 1.0,
    promptZh:
      '积极模式：快速跟随强势趋势变化，直到趋势反转或走弱再离场。',
    promptEn:
      'Active mode: follow strong trend shifts quickly and hold until the trend reverses or fades.',
    promptId:
      'Mode aktif: ikuti perubahan tren kuat dengan cepat dan tahan sampai tren berbalik atau melemah.',
  },
]

function getAIConfig(config: StrategyConfig): AIStrategyConfig | null {
  if (config.ai_config) return config.ai_config
  if (config.coin_source && config.indicators && config.risk_control) {
    return {
      coin_source: config.coin_source,
      indicators: config.indicators,
      risk_control: config.risk_control,
      prompt_sections: config.prompt_sections,
      custom_prompt: config.custom_prompt,
    }
  }
  return null
}

function defaultCoinSource(
  source?: Partial<CoinSourceConfig>
): CoinSourceConfig {
  const staticCoins = (source?.static_coins || []).slice(0, maxCandidateCoins)
  const requested = source?.source_type || ''
  const sourceType: CoinSourceConfig['source_type'] =
    staticCoins.length > 0
      ? 'static'
      : dynamicSourceTypes.has(requested)
        ? (requested as CoinSourceConfig['source_type'])
        : 'hyper_rank'
  return {
    use_ai500: false,
    use_oi_top: false,
    use_oi_low: false,
    ...source,
    source_type: sourceType,
    static_coins: staticCoins,
    excluded_coins: source?.excluded_coins || [],
    hyper_rank_category: source?.hyper_rank_category || 'all',
    hyper_rank_direction: source?.hyper_rank_direction || 'volume',
    hyper_rank_limit: Math.min(
      Math.max(source?.hyper_rank_limit || maxCandidateCoins, 1),
      maxCandidateCoins
    ),
  }
}

function defaultIndicators(
  indicators?: Partial<IndicatorConfig>
): IndicatorConfig {
  const klines = indicators?.klines || {
    primary_timeframe: '15m',
    primary_count: 30,
    enable_multi_timeframe: false,
  }

  return {
    klines: {
      primary_timeframe: klines.primary_timeframe || '15m',
      primary_count: klines.primary_count || 30,
      longer_timeframe: '',
      longer_count: 0,
      enable_multi_timeframe: false,
      selected_timeframes: [klines.primary_timeframe || '15m'],
    },
    enable_raw_klines: true,
    enable_ema: false,
    enable_macd: false,
    enable_rsi: false,
    enable_atr: false,
    enable_boll: false,
    enable_volume: false,
    enable_oi: false,
    enable_funding_rate: false,
    nofxos_api_key: '',
    enable_quant_data: false,
    enable_quant_oi: false,
    enable_quant_netflow: false,
    enable_oi_ranking: false,
    enable_netflow_ranking: false,
    enable_price_ranking: false,
  }
}

function defaultRisk(risk?: Partial<RiskControlConfig>): RiskControlConfig {
  const leverage =
    risk?.altcoin_max_leverage || risk?.btc_eth_max_leverage || 5
  return {
    max_positions: risk?.max_positions || 4,
    btc_eth_max_leverage: risk?.btc_eth_max_leverage || leverage,
    altcoin_max_leverage: risk?.altcoin_max_leverage || 3,
    btc_eth_max_position_value_ratio:
      risk?.btc_eth_max_position_value_ratio || 1,
    altcoin_max_position_value_ratio:
      risk?.altcoin_max_position_value_ratio || 0.5,
    max_margin_usage: risk?.max_margin_usage || 0.7,
    min_position_size: risk?.min_position_size || 12,
    min_risk_reward_ratio: risk?.min_risk_reward_ratio || 3,
    min_confidence: risk?.min_confidence || 78,
    daily_loss_limit_pct:
      risk?.daily_loss_limit_pct === undefined ? 10 : risk.daily_loss_limit_pct,
    max_drawdown_pct:
      risk?.max_drawdown_pct === undefined ? 25 : risk.max_drawdown_pct,
  }
}

function simplifyConfig(
  config: StrategyConfig | null | undefined
): StrategyConfig {
  const ai = config ? getAIConfig(config) : null
  return {
    strategy_type: 'ai_trading',
    language: config?.language || 'zh',
    ai_config: {
      coin_source: defaultCoinSource(ai?.coin_source),
      indicators: defaultIndicators(ai?.indicators),
      risk_control: defaultRisk(ai?.risk_control),
      custom_prompt: ai?.custom_prompt || '',
      prompt_sections: ai?.prompt_sections,
    },
    grid_config: null,
    publish_config: config?.publish_config,
  }
}

function editConfigFrom(
  config: StrategyConfig | null | undefined
): StrategyConfig {
  if (isGridStrategy(config)) {
    return {
      strategy_type: 'grid_trading',
      language: config?.language || 'zh',
      grid_config: { ...defaultGridConfig(), ...(config?.grid_config || {}) },
      publish_config: config?.publish_config,
    }
  }
  return simplifyConfig(config)
}

function gridPayload(
  config: StrategyConfig,
  language: string
): StrategyConfig | string {
  const grid = config.grid_config
  const error = gridConfigError(grid, language)
  if (error || !grid) return error || 'Grid settings are missing'
  return {
    strategy_type: 'grid_trading',
    language: (config.language || language) as 'zh' | 'en',
    grid_config: {
      ...grid,
      symbol: grid.symbol.trim().toUpperCase(),
    },
    publish_config: config.publish_config,
  }
}

function normalizeSymbol(symbol: string) {
  return symbol
    .trim()
    .toUpperCase()
    .replace(/^XYZ:/, '')
    .replace(/-USDC$/, '')
}

function categoryLabel(category: string | undefined, language: string) {
  const option = scopeOptions.find((item) => item.value === category)
  if (!option) return category || 'TradeFi'
  return text(language, option.zh, option.en, option.id)
}

function profileFromRisk(risk: RiskControlConfig | null | undefined): Profile {
  if (!risk) return 'balanced'
  if (risk.min_confidence >= 80 || risk.max_positions <= 1) return 'careful'
  if (risk.altcoin_max_leverage >= 5 || risk.max_positions >= 3) return 'active'
  return 'balanced'
}

function formatChange(value?: number) {
  if (typeof value !== 'number' || Number.isNaN(value)) return ''
  const sign = value > 0 ? '+' : ''
  return `${sign}${value.toFixed(2)}%`
}

const GUEST_STRATEGIES_KEY = 'strand.guest.strategies'

function readGuestStrategies(): Strategy[] {
  try {
    const rows = JSON.parse(sessionStorage.getItem(GUEST_STRATEGIES_KEY) || '[]')
    return Array.isArray(rows)
      ? rows.filter((row) => row && typeof row.id === 'string' && row.config)
      : []
  } catch {
    return []
  }
}

function writeGuestStrategies(rows: Strategy[]) {
  sessionStorage.setItem(GUEST_STRATEGIES_KEY, JSON.stringify(rows))
}

function createGuestStrategy(input: {
  name: string
  description: string
  config: StrategyConfig
}): Strategy {
  const now = new Date().toISOString()
  const created: Strategy = {
    ...input,
    id: 'guest-' + crypto.randomUUID(),
    is_active: false,
    is_default: false,
    is_public: false,
    config_visible: false,
    created_at: now,
    updated_at: now,
  }
  writeGuestStrategies([...readGuestStrategies(), created])
  return created
}

export function StrategyStudioPage() {
  const { token } = useAuth()
  const { language } = useLanguage()
  const navigate = useNavigate()
  const [searchParams] = useSearchParams()
  const [strategies, setStrategies] = useState<Strategy[]>([])
  const [selectedStrategy, setSelectedStrategy] = useState<Strategy | null>(
    null
  )
  const [editingConfig, setEditingConfig] = useState<StrategyConfig | null>(
    null
  )
  const [symbols, setSymbols] = useState<MarketSymbol[]>([])
  const [loading, setLoading] = useState(true)
  const [saving, setSaving] = useState(false)
  const [symbolsLoading, setSymbolsLoading] = useState(false)
  const [symbolsError, setSymbolsError] = useState('')
  const [hasChanges, setHasChanges] = useState(false)
  const [configEditing, setConfigEditing] = useState(false)

  const aiConfig = editingConfig?.ai_config || null
  const coinSource = aiConfig?.coin_source
  const indicators = aiConfig?.indicators
  const risk = aiConfig?.risk_control
  const selectedSymbols = coinSource?.static_coins || []
  const scope = (coinSource?.hyper_rank_category || 'all') as Scope
  const activeProfile = profileFromRisk(risk)

  const visibleSymbols = useMemo(() => {
    const scoped =
      scope === 'all'
        ? symbols
        : symbols.filter((item) => item.category === scope)
    return [...scoped].sort(
      (a, b) => (b.volume_24h || 0) - (a.volume_24h || 0)
    )
  }, [scope, symbols])

  const selectedSet = useMemo(
    () => new Set(selectedSymbols.map(normalizeSymbol)),
    [selectedSymbols]
  )

  const loadStrategies = useCallback(
    async (preferredStrategyId?: string) => {
      setLoading(true)
      try {
        const result = token ? await api.getStrategies() : readGuestStrategies()
        setStrategies(result)
        const next =
          (preferredStrategyId
            ? result.find((item) => item.id === preferredStrategyId)
            : null) ||
          result.find((item) => item.is_active) ||
          result[0] ||
          null
        setSelectedStrategy(next)
        setEditingConfig(next ? editConfigFrom(next.config) : null)
        setHasChanges(false)
        setConfigEditing(false)
      } catch (err) {
        notify.error(
          err instanceof Error ? err.message : 'Failed to load strategies'
        )
      } finally {
        setLoading(false)
      }
    },
    [token]
  )

  const loadSymbols = useCallback(async () => {
    setSymbolsLoading(true)
    setSymbolsError('')
    try {
      const result = await api.getSymbols('hyperliquid-xyz')
      setSymbols(result.symbols || [])
    } catch (err) {
      setSymbolsError(
        err instanceof Error ? err.message : 'Symbol list unavailable'
      )
    } finally {
      setSymbolsLoading(false)
    }
  }, [])

  useEffect(() => {
    const preferredId = searchParams.get('id') || undefined
    void loadStrategies(preferredId)
    void loadSymbols()
  }, [loadStrategies, loadSymbols, searchParams])

  useEffect(() => {
    if (searchParams.get('focus') !== 'risk') return
    setConfigEditing(true)
    const timer = window.setTimeout(() => {
      document
        .getElementById('strategy-risk-gates')
        ?.scrollIntoView({ behavior: 'smooth', block: 'start' })
    }, 250)
    return () => window.clearTimeout(timer)
  }, [searchParams, selectedStrategy?.id, loading])

  const patchAI = (patch: Partial<AIStrategyConfig>) => {
    setEditingConfig((prev) => {
      const base = simplifyConfig(prev)
      return {
        ...base,
        language: language as 'zh' | 'en',
        ai_config: {
          ...base.ai_config!,
          ...patch,
        },
      }
    })
    setHasChanges(true)
  }

  const patchCoinSource = (patch: Partial<CoinSourceConfig>) => {
    patchAI({
      coin_source: defaultCoinSource({
        ...coinSource,
        ...patch,
      }),
    })
  }

  const patchIndicators = (patch: Partial<IndicatorConfig>) => {
    patchAI({
      indicators: defaultIndicators({
        ...indicators,
        ...patch,
      }),
    })
  }

  const patchRisk = (patch: Partial<RiskControlConfig>) => {
    patchAI({
      risk_control: defaultRisk({
        ...risk,
        ...patch,
      }),
    })
  }

  const createStrategy = async () => {
    try {
      const response = await fetch(
        `${API_BASE}/api/strategies/default-config?lang=${language}`,
        { headers: token ? { Authorization: `Bearer ${token}` } : {} }
      )
      const defaultConfig = response.ok
        ? simplifyConfig(await response.json())
        : simplifyConfig(null)
      defaultConfig.language = language as 'zh' | 'en'
      defaultConfig.ai_config = {
        ...defaultConfig.ai_config!,
        coin_source: defaultCoinSource({
          ...defaultConfig.ai_config?.coin_source,
          source_type: 'hyper_rank',
          static_coins: [],
          hyper_rank_category: 'all',
          hyper_rank_direction: 'volume',
          hyper_rank_limit: maxCandidateCoins,
        }),
        indicators: defaultIndicators({
          ...defaultConfig.ai_config?.indicators,
          klines: {
            primary_timeframe: '15m',
            primary_count: 30,
            enable_multi_timeframe: false,
            selected_timeframes: ['15m'],
          },
        }),
        risk_control: defaultRisk({
          ...defaultConfig.ai_config?.risk_control,
          max_positions: 4,
          btc_eth_max_leverage: 5,
          altcoin_max_leverage: 3,
          btc_eth_max_position_value_ratio: 1,
          altcoin_max_position_value_ratio: 0.5,
          max_margin_usage: 0.7,
          min_confidence: 78,
          min_risk_reward_ratio: 3,
        }),
        custom_prompt:
          'Strand Autopilot scans the candidate universe each cycle, reads raw candles, and holds each position until the trend reverses or a hard gate trips.',
        prompt_sections: undefined,
      }
      const create = token ? api.createStrategy : async (input: Parameters<typeof createGuestStrategy>[0]) => createGuestStrategy(input)
      const created = await create({
        name: text(language, 'Strand 自动策略', 'Strand Auto Strategy'),
        description: text(
          language,
          '内置策略：按市场排行或固定标的选币，结合 K 线由 AI 决策，硬风控兜底。',
          'Built-in strategy: pick symbols from a market ranking or a pinned list, let the AI decide on raw candles, with hard risk gates.'
        ),
        config: defaultConfig,
      })
      await loadStrategies(created.id)
      setHasChanges(false)
      setConfigEditing(true)
    } catch (err) {
      notify.error(
        err instanceof Error ? err.message : 'Failed to create strategy'
      )
    }
  }

  const createGridStrategy = async () => {
    try {
      const create = token ? api.createStrategy : async (input: Parameters<typeof createGuestStrategy>[0]) => createGuestStrategy(input)
      const created = await create({
        name: text(language, 'Strand 网格策略', 'Strand Grid Strategy', 'Strategi Grid Strand'),
        description: text(
          language,
          '按价格区间挂网格单，不调用 AI。',
          'Places grid orders across a price range. Does not call the AI.',
          'Memasang order grid pada rentang harga. Tidak memanggil AI.'
        ),
        config: {
          strategy_type: 'grid_trading',
          language: language === 'zh' ? 'zh' : 'en',
          grid_config: defaultGridConfig(),
        },
      })
      await loadStrategies(created.id)
      setHasChanges(false)
      setConfigEditing(true)
    } catch (err) {
      notify.error(
        err instanceof Error ? err.message : 'Failed to create grid strategy'
      )
    }
  }

  const saveStrategy = async (
    activateAfter = false,
    overrideConfig?: StrategyConfig,
    successMessage?: string
  ) => {
    if (!selectedStrategy || (!editingConfig && !overrideConfig))
      return
    setSaving(true)
    try {
      const source = overrideConfig || editingConfig
      let config: StrategyConfig
      if (isGridStrategy(source)) {
        const payload = gridPayload(source!, language)
        if (typeof payload === 'string') {
          notify.error(payload)
          return
        }
        config = payload
      } else {
        config = simplifyConfig(source)
        config.language = language as 'zh' | 'en'
      }
      if (!token) {
        if (activateAfter) {
          requireGuestLogin(navigate)
          return
        }
        const updated = {
          ...selectedStrategy,
          config,
          updated_at: new Date().toISOString(),
        }
        writeGuestStrategies(
          readGuestStrategies().map((item) =>
            item.id === updated.id ? updated : item
          )
        )
        setSelectedStrategy(updated)
        setEditingConfig(editConfigFrom(config))
        setHasChanges(false)
        setConfigEditing(false)
        notify.success('Draft saved in this browser session')
        return
      }
      const response = await fetch(
        `${API_BASE}/api/strategies/${selectedStrategy.id}`,
        {
          method: 'PUT',
          headers: {
            'Content-Type': 'application/json',
            Authorization: `Bearer ${token}`,
          },
          body: JSON.stringify({
            name: selectedStrategy.name,
            description: selectedStrategy.description,
            config,
            is_public: selectedStrategy.is_public,
            config_visible: selectedStrategy.config_visible,
          }),
        }
      )
      if (!response.ok) throw new Error('Failed to save strategy')
      if (activateAfter) {
        await api.activateStrategy(selectedStrategy.id)
      }
      setHasChanges(false)
      setConfigEditing(false)
      notify.success(
        successMessage ||
          (activateAfter
            ? text(
                language,
                '策略已保存并启用',
                'Strategy saved and activated',
                'Strategi disimpan dan diaktifkan'
              )
            : text(
                language,
                '策略已保存',
                'Strategy saved',
                'Strategi disimpan'
              ))
      )
      await loadStrategies(selectedStrategy.id)
    } catch (err) {
      notify.error(
        err instanceof Error ? err.message : 'Failed to save strategy'
      )
    } finally {
      setSaving(false)
    }
  }

  const startAutopilot = async () => {
    if (!selectedStrategy) return
    if (!token) {
      requireGuestLogin(navigate)
      return
    }

    setSaving(true)
    try {
      // The shared launcher runs the server-side preflight (fresh wallet and
      // exchange balances) BEFORE ensureStrategy, so a failed launch never
      // mutates or activates the strategy as a side effect.
      const outcome = await launchAutopilot({
        scanIntervalMinutes: 15,
        strategyId: selectedStrategy.id,
        skipAI: isGridStrategy(editingConfig),
        ensureStrategy: async () => {
          let config: StrategyConfig
          if (isGridStrategy(editingConfig)) {
            const payload = gridPayload(editingConfig!, language)
            if (typeof payload === 'string') {
              notify.error(payload)
              throw new Error(payload)
            }
            config = payload
          } else {
            config = simplifyConfig(editingConfig)
            config.language = language as 'zh' | 'en'
          }
          setEditingConfig(config)
          await api.updateStrategy(selectedStrategy.id, {
            name: selectedStrategy.name,
            description: selectedStrategy.description,
            config,
          })
          await api.activateStrategy(selectedStrategy.id)
          return selectedStrategy.id
        },
      })

      if (!outcome.ok) {
        notify.error(outcome.message)
        if (outcome.kind === 'preflight') {
          const path = setupPathForPreflight(outcome.preflight)
          if (path) {
            navigate(path)
            return
          }
        }
        const setupTarget =
          outcome.kind === 'error' ? null : outcome.setupTarget
        if (setupTarget) {
          navigate(setupPathFor(setupTarget))
        }
        return
      }

      if (outcome.warning) {
        notify.warning(outcome.warning)
      }
      notify.success('Strand Autopilot started')
      setHasChanges(false)
      await loadStrategies(selectedStrategy.id)
      navigate(buildDashboardPath(outcome.traderId))
    } finally {
      setSaving(false)
    }
  }

  const activateStrategy = async () => {
    if (!selectedStrategy) return
    if (!token) {
      requireGuestLogin(navigate)
      return
    }
    try {
      await api.activateStrategy(selectedStrategy.id)
      notify.success(
        text(language, '策略已启用', 'Strategy activated', 'Strategi diaktifkan')
      )
      await loadStrategies(selectedStrategy.id)
    } catch (err) {
      notify.error(
        err instanceof Error ? err.message : 'Failed to activate strategy'
      )
    }
  }

  const deleteStrategy = async () => {
    if (!selectedStrategy || selectedStrategy.is_active) return
    const ok = await confirmToast(
      text(
        language,
        '删除这个策略？',
        'Delete this strategy?',
        'Hapus strategi ini?'
      ),
      {
        title: text(language, '确认删除', 'Confirm delete', 'Konfirmasi hapus'),
        okText: text(language, '删除', 'Delete', 'Hapus'),
        cancelText: text(language, '取消', 'Cancel', 'Batal'),
      }
    )
    if (!ok) return
    try {
      if (token) await api.deleteStrategy(selectedStrategy.id)
      else
        writeGuestStrategies(
          readGuestStrategies().filter(
            (item) => item.id !== selectedStrategy.id
          )
        )
      notify.success(
        text(language, '策略已删除', 'Strategy deleted', 'Strategi dihapus')
      )
      await loadStrategies()
    } catch (err) {
      notify.error(
        err instanceof Error ? err.message : 'Failed to delete strategy'
      )
    }
  }

  const toggleSymbol = (symbol: string) => {
    const normalized = normalizeSymbol(symbol)
    const next = selectedSet.has(normalized)
      ? selectedSymbols.filter((item) => normalizeSymbol(item) !== normalized)
      : [...selectedSymbols, symbol].slice(0, maxCandidateCoins)
    patchCoinSource({ static_coins: next })
  }

  const setScope = (nextScope: Scope) => {
    patchCoinSource({ hyper_rank_category: nextScope })
  }

  const setTimeframe = (timeframe: string) => {
    patchIndicators({
      klines: {
        primary_timeframe: timeframe,
        primary_count: indicators?.klines.primary_count || 30,
        enable_multi_timeframe: false,
        selected_timeframes: [timeframe],
      },
    })
  }

  const setBarCount = (count: number) => {
    patchIndicators({
      klines: {
        primary_timeframe: indicators?.klines.primary_timeframe || '15m',
        primary_count: count,
        enable_multi_timeframe: false,
        selected_timeframes: [indicators?.klines.primary_timeframe || '15m'],
      },
    })
  }

  const setLeverage = (leverage: number) => {
    patchRisk({
      btc_eth_max_leverage: leverage,
      altcoin_max_leverage: leverage,
    })
  }

  const applyProfile = (profile: (typeof profileOptions)[number]) => {
    setEditingConfig((prev) => {
      const base = simplifyConfig(prev)
      const currentAI = base.ai_config!
      return {
        ...base,
        language: language as 'zh' | 'en',
        ai_config: {
          ...currentAI,
          coin_source: defaultCoinSource({
            ...currentAI.coin_source,
            hyper_rank_limit: profile.topN,
          }),
          indicators: defaultIndicators({
            ...currentAI.indicators,
            klines: {
              primary_timeframe: profile.timeframe,
              primary_count: profile.bars,
              enable_multi_timeframe: false,
              selected_timeframes: [profile.timeframe],
            },
          }),
          risk_control: defaultRisk({
            ...currentAI.risk_control,
            max_positions: profile.maxPositions,
            btc_eth_max_leverage: profile.leverage,
            altcoin_max_leverage: profile.leverage,
            max_margin_usage: profile.margin,
            min_confidence: profile.confidence,
          }),
          custom_prompt: text(
            language,
            profile.promptZh,
            profile.promptEn,
            profile.promptId
          ),
          prompt_sections: undefined,
        },
      }
    })
    setHasChanges(true)
  }

  if (loading) {
    return (
      <div className="flex min-h-[70vh] items-center justify-center">
        <Loader2 className="h-7 w-7 animate-spin text-strand-gold" />
      </div>
    )
  }

  return (
    <DeepVoidBackground className="strand-strategy min-h-[calc(100vh-48px)] bg-strand-bg">
      <div className="strand-strategy-heading border-b border-strand-border bg-strand-bg px-5 py-4">
        <div className="flex flex-col items-stretch justify-between gap-3 sm:flex-row sm:items-center sm:gap-4">
          <div>
            <span className="mb-1 block text-[10px] font-semibold tracking-[0.14em] text-strand-gold">
              {t('pageStrategyEyebrow', language)}
            </span>
            <h1 className="text-xl font-semibold text-strand-text">
              {t('pageStrategyTitle', language)}
            </h1>
            <p className="mt-1 max-w-2xl text-sm text-strand-text-muted">
              {t('pageStrategyDesc', language)}
            </p>
          </div>
          <div className="flex flex-wrap items-center gap-2">
            {hasChanges ? (
              <button
                type="button"
                onClick={() =>
                  void saveStrategy(
                    false,
                    undefined,
                    text(
                      language,
                      '已保存 — 运行中下一扫描周期生效',
                      'Saved — applies on next scan cycle while running'
                    )
                  )
                }
                disabled={saving || !selectedStrategy}
                className="inline-flex items-center gap-2 rounded-lg border border-strand-gold/40 bg-strand-gold/10 px-4 py-2 text-sm font-semibold text-strand-gold hover:bg-strand-gold/15 disabled:cursor-not-allowed disabled:opacity-45"
              >
                {saving ? (
                  <Loader2 className="h-4 w-4 animate-spin" />
                ) : (
                  <Save className="h-4 w-4" />
                )}
                {text(language, '保存', 'Save', 'Simpan')}
              </button>
            ) : null}
            <button
              type="button"
              onClick={() => void createGridStrategy()}
              className="inline-flex items-center gap-2 rounded-lg border border-strand-border px-4 py-2 text-sm font-semibold text-strand-text hover:border-strand-gold/40"
            >
              <Plus className="h-4 w-4" />
              {text(language, '新建网格', 'New grid', 'Grid baru')}
            </button>
            <button
              type="button"
              onClick={startAutopilot}
              disabled={saving || !selectedStrategy}
              className="inline-flex items-center gap-2 rounded-lg bg-strand-gold px-4 py-2 text-sm font-semibold text-strand-bg hover:bg-strand-gold-highlight"
            >
              {saving ? (
                <Loader2 className="h-4 w-4 animate-spin" />
              ) : (
                <Bot className="h-4 w-4" />
              )}
              {text(
                language,
                '启动自动驾驶',
                'Launch Autopilot',
                'Jalankan Autopilot'
              )}
            </button>
          </div>
        </div>
      </div>

      <div className="grid min-h-[calc(100vh-137px)] grid-cols-1">
        <aside className="hidden border-r border-strand-border bg-strand-bg-deeper p-3">
          <div className="mb-2 px-2 text-xs font-medium uppercase tracking-wide text-strand-text-muted">
            {text(language, '我的策略', 'My strategies', 'Strategi saya')}
          </div>
          <div className="space-y-2">
            {strategies.map((strategy) => (
              <button
                key={strategy.id}
                type="button"
                onClick={() => {
                  setSelectedStrategy(strategy)
                  setEditingConfig(editConfigFrom(strategy.config))
                  setHasChanges(false)
                  setConfigEditing(false)
                }}
                className={`w-full rounded-lg border px-3 py-3 text-left transition ${
                  selectedStrategy?.id === strategy.id
                    ? 'border-strand-gold bg-strand-gold/10'
                    : 'border-strand-border bg-strand-bg-lighter hover:border-strand-text/25'
                }`}
              >
                <div className="flex items-center justify-between gap-2">
                  <span className="line-clamp-2 text-sm font-medium text-strand-text">
                    {strategy.name}
                  </span>
                  <span className="flex shrink-0 items-center gap-1">
                    {isGridStrategy(strategy.config) ? (
                      <span className="rounded-sm bg-strand-gold/15 px-1.5 py-0.5 text-[10px] text-strand-gold">
                        {text(language, '网格', 'Grid', 'Grid')}
                      </span>
                    ) : null}
                    {strategy.is_active ? (
                      <span className="rounded-sm bg-strand-success/15 px-1.5 py-0.5 text-[10px] text-strand-success">
                        {text(language, '使用中', 'Active', 'Aktif')}
                      </span>
                    ) : null}
                  </span>
                </div>
                {strategy.description ? (
                  <div className="mt-1 line-clamp-2 text-xs text-strand-text-muted">
                    {strategy.description}
                  </div>
                ) : null}
              </button>
            ))}
          </div>
        </aside>

        <main className="overflow-y-auto p-5">
          {selectedStrategy &&
          isGridStrategy(editingConfig) &&
          editingConfig?.grid_config ? (
            <div className="mx-auto max-w-5xl space-y-4">
              {!configEditing ? (
                <section className="rounded-lg border border-strand-border bg-strand-bg-lighter p-4">
                  <div className="flex items-start justify-between gap-3">
                    <div className="min-w-0">
                      <h2 className="text-lg font-semibold text-strand-text">
                        {selectedStrategy.name}
                      </h2>
                      {selectedStrategy.description ? (
                        <p className="mt-1 text-sm text-strand-text-muted">
                          {selectedStrategy.description}
                        </p>
                      ) : null}
                    </div>
                    <button
                      type="button"
                      onClick={() => setConfigEditing(true)}
                      className="shrink-0 rounded-lg border border-strand-border px-3 py-1.5 text-xs text-strand-text hover:border-strand-gold/40"
                    >
                      {text(language, '编辑策略', 'Edit strategy', 'Edit strategi')}
                    </button>
                  </div>
                  <dl className="mt-4 grid gap-3 sm:grid-cols-2">
                    {[
                      [text(language, '标的', 'Symbol', 'Simbol'), editingConfig.grid_config.symbol],
                      [text(language, '网格数量', 'Grid count', 'Jumlah grid'), String(editingConfig.grid_config.grid_count)],
                      [text(language, '投入金额', 'Investment', 'Investasi'), `${editingConfig.grid_config.total_investment} USDT`],
                      [text(language, '杠杆', 'Leverage', 'Leverage'), `${editingConfig.grid_config.leverage}x`],
                      [
                        text(language, '区间', 'Bounds', 'Batas'),
                        editingConfig.grid_config.use_atr_bounds
                          ? `ATR × ${editingConfig.grid_config.atr_multiplier}`
                          : `${editingConfig.grid_config.lower_price} – ${editingConfig.grid_config.upper_price}`,
                      ],
                      [text(language, '分布', 'Distribution', 'Distribusi'), editingConfig.grid_config.distribution],
                      [text(language, '最大回撤', 'Max drawdown', 'Drawdown maks'), `${editingConfig.grid_config.max_drawdown_pct}%`],
                      [text(language, '止损', 'Stop loss', 'Stop loss'), `${editingConfig.grid_config.stop_loss_pct}%`],
                      [text(language, '日亏上限', 'Daily loss limit', 'Batas rugi harian'), `${editingConfig.grid_config.daily_loss_limit_pct}%`],
                    ].map(([label, value]) => (
                      <div key={label}>
                        <dt className="text-[11px] text-strand-text-muted">{label}</dt>
                        <dd className="mt-0.5 text-sm text-strand-text">{value}</dd>
                      </div>
                    ))}
                  </dl>
                  <div className="mt-4 flex flex-wrap gap-2">
                    {!selectedStrategy.is_active ? (
                      <button
                        type="button"
                        onClick={activateStrategy}
                        className="inline-flex items-center gap-2 rounded-lg border border-strand-success/30 bg-strand-success/10 px-3 py-2 text-sm text-strand-success hover:bg-strand-success/15"
                      >
                        {text(language, '启用', 'Activate', 'Aktifkan')}
                      </button>
                    ) : null}
                    {!selectedStrategy.is_active ? (
                      <button
                        type="button"
                        onClick={deleteStrategy}
                        className="inline-flex items-center gap-2 rounded-lg border border-strand-danger/25 bg-strand-danger/10 px-3 py-2 text-sm text-strand-danger hover:bg-strand-danger/15"
                      >
                        <Trash2 className="h-4 w-4" />
                        {text(language, '删除', 'Delete', 'Hapus')}
                      </button>
                    ) : null}
                  </div>
                </section>
              ) : (
              <>
              <StrategyIdentityEditor
                language={language}
                name={selectedStrategy.name}
                description={selectedStrategy.description || ''}
                hasChanges={hasChanges}
                onName={(name) => {
                  setSelectedStrategy({ ...selectedStrategy, name })
                  setHasChanges(true)
                }}
                onDescription={(description) => {
                  setSelectedStrategy({ ...selectedStrategy, description })
                  setHasChanges(true)
                }}
                onCancel={() => {
                  setEditingConfig(editConfigFrom(selectedStrategy.config))
                  setSelectedStrategy(
                    strategies.find((item) => item.id === selectedStrategy.id) ||
                      selectedStrategy
                  )
                  setHasChanges(false)
                  setConfigEditing(false)
                }}
              />
              <section className="rounded-lg border border-strand-border bg-strand-bg-lighter p-4">
                <GridStrategyEditor
                  language={language}
                  value={editingConfig.grid_config}
                  onChange={(grid: GridStrategyConfig) => {
                    setEditingConfig({
                      ...editingConfig,
                      strategy_type: 'grid_trading',
                      grid_config: grid,
                    })
                    setHasChanges(true)
                  }}
                />
                <div className="mt-4 flex flex-wrap gap-2">
                  <button
                    type="button"
                    onClick={() => saveStrategy(true)}
                    disabled={saving}
                    className="inline-flex items-center gap-2 rounded-lg bg-strand-success px-3 py-2 text-sm font-semibold text-strand-bg disabled:cursor-not-allowed disabled:opacity-45"
                  >
                    {saving ? (
                      <Loader2 className="h-4 w-4 animate-spin" />
                    ) : (
                      <Check className="h-4 w-4" />
                    )}
                    {text(
                      language,
                      '保存并使用',
                      'Save and use',
                      'Simpan dan gunakan'
                    )}
                  </button>
                  <button
                    type="button"
                    onClick={() => saveStrategy()}
                    disabled={saving || !hasChanges}
                    className="inline-flex items-center gap-2 rounded-lg bg-strand-gold px-3 py-2 text-sm font-semibold text-strand-bg disabled:cursor-not-allowed disabled:opacity-45"
                  >
                    {saving ? (
                      <Loader2 className="h-4 w-4 animate-spin" />
                    ) : (
                      <Save className="h-4 w-4" />
                    )}
                    {text(language, '保存', 'Save', 'Simpan')}
                  </button>
                  {!selectedStrategy.is_active ? (
                    <button
                      type="button"
                      onClick={activateStrategy}
                      className="inline-flex items-center gap-2 rounded-lg border border-strand-success/30 bg-strand-success/10 px-3 py-2 text-sm text-strand-success hover:bg-strand-success/15"
                    >
                      {text(language, '启用', 'Activate', 'Aktifkan')}
                    </button>
                  ) : null}
                </div>
              </section>
              </>
              )}
              <BacktestPanel
                strategyId={selectedStrategy?.id}
                language={language}
              />
            </div>
          ) : selectedStrategy && aiConfig && coinSource && indicators && risk ? (
            <div className="mx-auto max-w-7xl space-y-4">
              {!configEditing ? (
                <>
                  <section className="rounded-lg border border-strand-border bg-strand-bg-lighter p-4">
                    <div className="flex items-start justify-between gap-3">
                      <div className="min-w-0">
                        <h2 className="text-lg font-semibold text-strand-text">
                          {selectedStrategy.name}
                        </h2>
                        {selectedStrategy.description ? (
                          <p className="mt-1 text-sm text-strand-text-muted">
                            {selectedStrategy.description}
                          </p>
                        ) : null}
                      </div>
                      <button
                        type="button"
                        onClick={() => setConfigEditing(true)}
                        className="shrink-0 rounded-lg border border-strand-border px-3 py-1.5 text-xs text-strand-text hover:border-strand-gold/40"
                      >
                        {text(language, '编辑策略', 'Edit strategy', 'Edit strategi')}
                      </button>
                    </div>
                    <dl className="mt-4 grid gap-3 sm:grid-cols-2 lg:grid-cols-4">
                      {[
                        [text(language, '最大持仓', 'Max positions'), String(risk.max_positions)],
                        [text(language, '杠杆', 'Leverage'), `${risk.altcoin_max_leverage}x`],
                        [
                          text(language, '保证金上限', 'Margin cap'),
                          `${Math.round((risk.max_margin_usage || 0) * 100)}%`,
                        ],
                        [
                          text(language, '日亏闸门', 'Daily-loss gate'),
                          `${risk.daily_loss_limit_pct ?? 0}%`,
                        ],
                        [
                          text(language, '回撤闸门', 'Drawdown gate'),
                          `${risk.max_drawdown_pct ?? 25}%`,
                        ],
                        [
                          text(language, '候选标的', 'Coin universe'),
                          coinSource.source_type === 'static'
                            ? selectedSymbols.join(', ') || '—'
                            : coinSource.source_type,
                        ],
                      ].map(([label, value]) => (
                        <div key={label}>
                          <dt className="text-[11px] text-strand-text-muted">{label}</dt>
                          <dd className="mt-0.5 text-sm text-strand-text break-all">{value}</dd>
                        </div>
                      ))}
                    </dl>
                    {aiConfig.custom_prompt ? (
                      <p className="mt-4 text-sm leading-6 text-strand-text-muted">
                        {aiConfig.custom_prompt}
                      </p>
                    ) : null}
                    <div className="mt-4 flex flex-wrap gap-2">
                      {!selectedStrategy.is_active ? (
                        <button
                          type="button"
                          onClick={activateStrategy}
                          className="inline-flex items-center gap-2 rounded-lg border border-strand-success/30 bg-strand-success/10 px-3 py-2 text-sm text-strand-success hover:bg-strand-success/15"
                        >
                          {text(language, '启用', 'Activate', 'Aktifkan')}
                        </button>
                      ) : null}
                      {!selectedStrategy.is_active ? (
                        <button
                          type="button"
                          onClick={deleteStrategy}
                          className="inline-flex items-center gap-2 rounded-lg border border-strand-danger/25 bg-strand-danger/10 px-3 py-2 text-sm text-strand-danger hover:bg-strand-danger/15"
                        >
                          <Trash2 className="h-4 w-4" />
                          {text(language, '删除', 'Delete', 'Hapus')}
                        </button>
                      ) : null}
                    </div>
                  </section>
                  <StrategyRiskHistory
                    strategyId={selectedStrategy?.id}
                    language={language}
                  />
                  <BacktestPanel
                    strategyId={selectedStrategy?.id}
                    language={language}
                  />
                </>
              ) : (
              <>
              <StrategyIdentityEditor
                language={language}
                name={selectedStrategy.name}
                description={selectedStrategy.description || ''}
                hasChanges={hasChanges}
                onName={(name) => {
                  setSelectedStrategy({ ...selectedStrategy, name })
                  setHasChanges(true)
                }}
                onDescription={(description) => {
                  setSelectedStrategy({ ...selectedStrategy, description })
                  setHasChanges(true)
                }}
                onCancel={() => {
                  setEditingConfig(editConfigFrom(selectedStrategy.config))
                  setSelectedStrategy(
                    strategies.find((item) => item.id === selectedStrategy.id) ||
                      selectedStrategy
                  )
                  setHasChanges(false)
                  setConfigEditing(false)
                }}
                onSave={() => void saveStrategy()}
                saving={saving}
              />

              <section
                id="strategy-risk-gates"
                className="scroll-mt-24 rounded-lg border border-strand-border bg-strand-bg-lighter p-4"
              >
                <div className="mb-3 flex flex-wrap items-start justify-between gap-3">
                  <div>
                    <div className="flex items-center gap-2 text-sm font-semibold text-strand-text">
                      <Shield className="h-4 w-4 text-strand-success" />
                      {text(language, '风控硬闸', 'Risk gates')}
                    </div>
                    <div className="mt-1 text-xs text-strand-text-muted">
                      {text(
                        language,
                        '杠杆 / 日亏 / 回撤 — 保存后下一扫描周期生效，无需停机。',
                        'Leverage / daily loss / drawdown — save applies on the next scan cycle, no restart.'
                      )}
                    </div>
                  </div>
                  <button
                    type="button"
                    onClick={() =>
                      void saveStrategy(
                        false,
                        undefined,
                        text(
                          language,
                          '已保存 — 运行中下一扫描周期生效',
                          'Saved — applies on next scan cycle while running'
                        )
                      )
                    }
                    disabled={saving || !hasChanges}
                    className="inline-flex items-center gap-2 rounded-lg bg-strand-gold px-3 py-2 text-sm font-semibold text-strand-bg disabled:cursor-not-allowed disabled:opacity-45"
                  >
                    {saving ? (
                      <Loader2 className="h-4 w-4 animate-spin" />
                    ) : (
                      <Save className="h-4 w-4" />
                    )}
                    {text(language, '保存', 'Save')}
                  </button>
                </div>
                <div className="grid gap-3 sm:grid-cols-2 lg:grid-cols-5">
                  <label className="space-y-1.5">
                    <span className="text-xs text-strand-text-muted">
                      {text(language, '最大持仓', 'Max positions')}
                    </span>
                    <select
                      value={risk.max_positions}
                      onChange={(event) =>
                        patchRisk({
                          max_positions: Number(event.target.value),
                        })
                      }
                      className="w-full rounded-lg border border-strand-border bg-strand-bg px-3 py-2 text-sm text-strand-text"
                    >
                      {[1, 2, 3, 4, 5, 6, 7, 8].map((value) => (
                        <option key={value} value={value}>
                          {value}
                        </option>
                      ))}
                    </select>
                  </label>
                  <label className="space-y-1.5">
                    <span className="text-xs text-strand-text-muted">
                      {text(language, '杠杆', 'Leverage')}
                    </span>
                    <select
                      value={risk.altcoin_max_leverage}
                      onChange={(event) =>
                        setLeverage(Number(event.target.value))
                      }
                      className="w-full rounded-lg border border-strand-border bg-strand-bg px-3 py-2 text-sm text-strand-text"
                    >
                      {[1, 2, 3, 5, 8, 10].map((value) => (
                        <option key={value} value={value}>
                          {value}x
                        </option>
                      ))}
                    </select>
                  </label>
                  <label className="space-y-1.5">
                    <span className="text-xs text-strand-text-muted">
                      {text(language, '保证金上限', 'Margin cap')}
                    </span>
                    <select
                      value={Math.round((risk.max_margin_usage || 0.9) * 100)}
                      onChange={(event) =>
                        patchRisk({
                          max_margin_usage: Number(event.target.value) / 100,
                        })
                      }
                      className="w-full rounded-lg border border-strand-border bg-strand-bg px-3 py-2 text-sm text-strand-text"
                    >
                      {[50, 60, 70, 80, 90, 100].map((value) => (
                        <option key={value} value={value}>
                          {value}%
                        </option>
                      ))}
                    </select>
                  </label>
                  <label className="space-y-1.5">
                    <span className="text-xs text-strand-text-muted">
                      {text(language, '日亏损硬闸', 'Daily loss')}
                    </span>
                    <select
                      value={risk.daily_loss_limit_pct ?? 10}
                      onChange={(event) =>
                        patchRisk({
                          daily_loss_limit_pct: Number(event.target.value),
                        })
                      }
                      className="w-full rounded-lg border border-strand-border bg-strand-bg px-3 py-2 text-sm text-strand-text"
                    >
                      {[0, 5, 8, 10, 15, 20].map((value) => (
                        <option key={value} value={value}>
                          {value === 0
                            ? text(language, '关闭', 'Off')
                            : `${value}%`}
                        </option>
                      ))}
                    </select>
                  </label>
                  <label className="space-y-1.5">
                    <span className="text-xs text-strand-text-muted">
                      {text(language, '最大回撤硬闸', 'Max drawdown')}
                    </span>
                    <select
                      value={risk.max_drawdown_pct ?? 25}
                      onChange={(event) =>
                        patchRisk({
                          max_drawdown_pct: Number(event.target.value),
                        })
                      }
                      className="w-full rounded-lg border border-strand-border bg-strand-bg px-3 py-2 text-sm text-strand-text"
                    >
                      {[0, 10, 15, 20, 25, 30, 40].map((value) => (
                        <option key={value} value={value}>
                          {value === 0
                            ? text(language, '关闭', 'Off')
                            : `${value}%`}
                        </option>
                      ))}
                    </select>
                  </label>
                </div>
                {hasChanges ? (
                  <div className="mt-3 text-xs text-strand-gold">
                    {text(language, '有未保存更改', 'Unsaved changes')}
                  </div>
                ) : null}
              </section>

              <StrategyRiskHistory
                strategyId={selectedStrategy?.id}
                language={language}
              />

              <BacktestPanel
                strategyId={selectedStrategy?.id}
                language={language}
              />

              <section className="rounded-lg border border-strand-border bg-strand-bg-lighter p-4">
                <div className="mb-4 flex flex-wrap items-center justify-between gap-3">
                  <div>
                    <div className="flex items-center gap-2 text-sm font-semibold text-strand-text">
                      <Sparkles className="h-4 w-4 text-strand-gold" />
                      {text(language, '候选标的', 'Coin universe')}
                    </div>
                    <p className="mt-1 text-xs text-strand-text-muted">
                      {coinSource?.source_type === 'static'
                        ? text(
                            language,
                            '固定名单：只交易你勾选的标的。未勾选的币不会进入本轮决策。',
                            'Fixed list: only the coins you select enter this cycle. Unselected coins are skipped.'
                          )
                        : text(
                            language,
                            '市场排行：按成交量或涨跌幅取前列，再经过流动性过滤。已有持仓的标的会保留。',
                            'Market ranking: top coins by volume or change, then a liquidity filter. Coins already in a position stay.'
                          )}
                    </p>
                    <div className="mt-1 text-xs text-strand-text-muted">
                      {text(
                        language,
                        '未固定标的时按市场排行动态选取；固定后只交易所选标的。',
                        'Without pinned symbols, Autopilot picks from a live market ranking; pin symbols to trade only those.'
                      )}
                      {' · '}
                      <Link
                        to={ROUTES.planning}
                        className="text-strand-gold hover:underline"
                      >
                        {text(
                          language,
                          '打开交易页',
                          'Open Trade',
                          'Buka Trade'
                        )}
                      </Link>
                    </div>
                  </div>
                  <div className="flex flex-wrap gap-2">
                    <button
                      type="button"
                      onClick={() => {
                        void loadSymbols()
                      }}
                      disabled={symbolsLoading}
                      className="inline-flex items-center gap-2 rounded-lg border border-strand-border bg-strand-bg-deeper px-3 py-2 text-xs text-strand-text-muted hover:text-strand-text disabled:opacity-50"
                    >
                      <RefreshCw
                        className={`h-3.5 w-3.5 ${symbolsLoading ? 'animate-spin' : ''}`}
                      />
                      {text(language, '刷新', 'Refresh')}
                    </button>
                    {selectedSymbols.length > 0 ? (
                      <button
                        type="button"
                        onClick={() => patchCoinSource({ static_coins: [] })}
                        className="rounded-lg border border-strand-border px-3 py-2 text-xs text-strand-text-muted hover:text-strand-text"
                      >
                        {text(language, '清除固定', 'Clear pins')}
                      </button>
                    ) : null}
                  </div>
                </div>

                <div className="mb-4 flex flex-wrap gap-2">
                  {scopeOptions.map((option) => {
                    const count =
                      option.value === 'all'
                        ? symbols.length
                        : symbols.filter(
                            (item) => item.category === option.value
                          ).length
                    return (
                      <button
                        key={option.value}
                        type="button"
                        onClick={() => setScope(option.value)}
                        className={`rounded-lg border px-3 py-2 text-xs transition ${
                          scope === option.value
                            ? 'border-strand-gold bg-strand-gold/10 text-strand-gold'
                            : 'border-strand-border bg-strand-bg-deeper text-strand-text-muted hover:text-strand-text'
                        }`}
                      >
                        {text(language, option.zh, option.en, option.id)}
                        {count > 0 ? (
                          <span className="ml-2 opacity-70">{count}</span>
                        ) : null}
                      </button>
                    )
                  })}
                </div>

                <div className="mb-4 flex flex-wrap items-center gap-3">
                  {selectedSymbols.length > 0 ? (
                    <span className="text-sm text-strand-text-muted">
                      {text(
                        language,
                        `已固定 ${selectedSymbols.length} 个标的，仅交易这些。`,
                        `${selectedSymbols.length} symbols pinned; Autopilot trades only these.`
                      )}
                    </span>
                  ) : (
                    <>
                      <span className="text-sm text-strand-text-muted">
                        {text(language, '动态排行', 'Dynamic ranking')}
                      </span>
                      <select
                        value={coinSource.hyper_rank_direction || 'volume'}
                        onChange={(event) =>
                          patchCoinSource({
                            hyper_rank_direction: event.target
                              .value as CoinSourceConfig['hyper_rank_direction'],
                          })
                        }
                        className="rounded-lg border border-strand-border bg-strand-bg px-3 py-2 text-sm text-strand-text"
                      >
                        {rankDirectionOptions.map((option) => (
                          <option key={option.value} value={option.value}>
                            {text(language, option.zh, option.en, option.id)}
                          </option>
                        ))}
                      </select>
                      <select
                        value={coinSource.hyper_rank_limit || maxCandidateCoins}
                        onChange={(event) =>
                          patchCoinSource({
                            hyper_rank_limit: Number(event.target.value),
                          })
                        }
                        className="rounded-lg border border-strand-border bg-strand-bg px-3 py-2 text-sm text-strand-text"
                      >
                        {topNOptions.map((value) => (
                          <option key={value} value={value}>
                            Top {value}
                          </option>
                        ))}
                      </select>
                    </>
                  )}
                </div>

                {symbolsError ? (
                  <div className="mb-4 rounded-lg border border-strand-gold/20 bg-strand-gold/10 px-3 py-2 text-xs text-strand-gold">
                    {symbolsError}
                  </div>
                ) : null}

                <div className="grid gap-3 sm:grid-cols-2 xl:grid-cols-3">
                  {visibleSymbols.map((item) => {
                    const symbol = normalizeSymbol(item.symbol)
                    const selected = selectedSet.has(symbol)
                    return (
                      <button
                        key={`${item.exchange}-${symbol}`}
                        type="button"
                        onClick={() => toggleSymbol(symbol)}
                        className={`rounded-lg border p-3 text-left transition ${
                          selected
                            ? 'border-strand-gold bg-strand-gold/10'
                            : 'border-strand-border bg-strand-bg-deeper hover:border-strand-text/25'
                        }`}
                      >
                        <div className="flex items-center justify-between gap-2">
                          <span className="font-mono text-sm font-semibold text-strand-text">
                            {symbol}
                          </span>
                          <span className="text-[10px] text-strand-text-muted">
                            {formatChange(item.change_24h_pct)}
                          </span>
                        </div>
                        <div className="mt-2 flex items-center justify-between gap-2 text-[11px] text-strand-text-muted">
                          <span>{categoryLabel(item.category, language)}</span>
                          <span>
                            {item.mark_price
                              ? `$${item.mark_price.toFixed(2)}`
                              : 'ready'}
                          </span>
                        </div>
                      </button>
                    )
                  })}
                </div>

                {visibleSymbols.length === 0 && !symbolsLoading ? (
                  <div className="rounded-lg border border-strand-border bg-strand-bg-deeper px-3 py-3 text-sm text-strand-text-muted">
                    {text(language, '暂无可用标的。', 'No markets available.')}
                  </div>
                ) : null}
              </section>

              <details className="hidden rounded-lg border border-strand-border bg-strand-bg-deeper p-4">
                <summary className="cursor-pointer text-sm font-semibold text-strand-text">
                  {text(
                    language,
                    '高级设置',
                    'Advanced settings',
                    'Pengaturan lanjutan'
                  )}
                </summary>
                <div className="mt-4 rounded-lg border border-strand-border bg-strand-bg-lighter p-4">
                  <div className="mb-3 text-sm font-semibold text-strand-text">
                    {text(language, '交易风格', 'Trading style', 'Gaya trading')}
                  </div>
                  <div className="flex flex-wrap gap-2">
                    {profileOptions.map((profile) => (
                      <button
                        key={profile.value}
                        type="button"
                        onClick={() => applyProfile(profile)}
                        className={`rounded-lg border px-3 py-2 text-sm transition ${
                          activeProfile === profile.value
                            ? 'border-strand-gold bg-strand-gold/10 text-strand-gold'
                            : 'border-strand-border text-strand-text-muted hover:text-strand-text'
                        }`}
                      >
                        {text(language, profile.zh, profile.en, profile.id)}
                      </button>
                    ))}
                  </div>
                </div>
                <div className="mt-4 grid gap-4 lg:grid-cols-2">
                  <div className="rounded-lg border border-strand-border bg-strand-bg-lighter p-4">
                    <div className="mb-4 flex items-center gap-2 text-sm font-semibold text-strand-text">
                      <Sparkles className="h-4 w-4 text-strand-gold" />
                      {text(language, '原始 K 线', 'Raw candles', 'Candle mentah')}
                    </div>
                    <div className="space-y-4">
                      <div>
                        <div className="mb-2 text-xs text-strand-text-muted">
                          {text(language, '周期', 'Timeframe', 'Timeframe')}
                        </div>
                        <div className="flex flex-wrap gap-2">
                          {timeframeOptions.map((timeframe) => (
                            <button
                              key={timeframe}
                              type="button"
                              onClick={() => setTimeframe(timeframe)}
                              className={`rounded-lg border px-3 py-2 text-sm ${
                                indicators.klines.primary_timeframe ===
                                timeframe
                                  ? 'border-strand-gold bg-strand-gold/10 text-strand-gold'
                                  : 'border-strand-border text-strand-text-muted hover:text-strand-text'
                              }`}
                            >
                              {timeframe}
                            </button>
                          ))}
                        </div>
                      </div>
                      <div>
                        <div className="mb-2 text-xs text-strand-text-muted">
                          {text(language, 'K 线数量', 'Bars', 'Jumlah bar')}
                        </div>
                        <div className="flex flex-wrap gap-2">
                          {barCountOptions.map((count) => (
                            <button
                              key={count}
                              type="button"
                              onClick={() => setBarCount(count)}
                              className={`rounded-lg border px-3 py-2 text-sm ${
                                indicators.klines.primary_count === count
                                  ? 'border-strand-gold bg-strand-gold/10 text-strand-gold'
                                  : 'border-strand-border text-strand-text-muted hover:text-strand-text'
                              }`}
                            >
                              {count}
                            </button>
                          ))}
                        </div>
                      </div>
                    </div>
                  </div>

                  <div className="rounded-lg border border-strand-border bg-strand-bg-lighter p-4">
                    <div className="mb-4 flex items-center gap-2 text-sm font-semibold text-strand-text">
                      <Shield className="h-4 w-4 text-strand-success" />
                      {text(
                        language,
                        '交易参数',
                        'Trading parameters',
                        'Parameter trading'
                      )}
                    </div>
                    <div className="grid gap-4 sm:grid-cols-3">
                      <label className="space-y-2">
                        <span className="text-xs text-strand-text-muted">
                          {text(
                            language,
                            '最大持仓',
                            'Max positions',
                            'Posisi maks'
                          )}
                        </span>
                        <select
                          value={risk.max_positions}
                          onChange={(event) =>
                            patchRisk({
                              max_positions: Number(event.target.value),
                            })
                          }
                          className="w-full rounded-lg border border-strand-border bg-strand-bg px-3 py-2 text-sm text-strand-text"
                        >
                          {[1, 2, 3, 4, 5, 6, 7, 8].map((value) => (
                            <option key={value} value={value}>
                              {value}
                            </option>
                          ))}
                        </select>
                      </label>
                      <label className="space-y-2">
                        <span className="text-xs text-strand-text-muted">
                          {text(language, '杠杆', 'Leverage', 'Leverage')}
                        </span>
                        <select
                          value={risk.altcoin_max_leverage}
                          onChange={(event) =>
                            setLeverage(Number(event.target.value))
                          }
                          className="w-full rounded-lg border border-strand-border bg-strand-bg px-3 py-2 text-sm text-strand-text"
                        >
                          {[1, 2, 3, 5, 8, 10].map((value) => (
                            <option key={value} value={value}>
                              {value}x
                            </option>
                          ))}
                        </select>
                      </label>
                      <label className="space-y-2">
                        <span className="text-xs text-strand-text-muted">
                          {text(
                            language,
                            '开仓信心度',
                            'Entry confidence',
                            'Keyakinan masuk'
                          )}
                        </span>
                        <select
                          value={risk.min_confidence}
                          onChange={(event) =>
                            patchRisk({
                              min_confidence: Number(event.target.value),
                            })
                          }
                          className="w-full rounded-lg border border-strand-border bg-strand-bg px-3 py-2 text-sm text-strand-text"
                        >
                          {confidenceOptions.map((value) => (
                            <option key={value} value={value}>
                              {value}%
                            </option>
                          ))}
                        </select>
                      </label>
                      <label className="space-y-2">
                        <span className="text-xs text-strand-text-muted">
                          {text(
                            language,
                            '日亏损硬闸',
                            'Daily loss limit'
                          )}
                        </span>
                        <select
                          value={risk.daily_loss_limit_pct ?? 10}
                          onChange={(event) =>
                            patchRisk({
                              daily_loss_limit_pct: Number(event.target.value),
                            })
                          }
                          className="w-full rounded-lg border border-strand-border bg-strand-bg px-3 py-2 text-sm text-strand-text"
                        >
                          {[0, 5, 8, 10, 15, 20].map((value) => (
                            <option key={value} value={value}>
                              {value === 0
                                ? text(language, '关闭', 'Off')
                                : `${value}%`}
                            </option>
                          ))}
                        </select>
                      </label>
                      <label className="space-y-2">
                        <span className="text-xs text-strand-text-muted">
                          {text(
                            language,
                            '最大回撤硬闸',
                            'Max drawdown'
                          )}
                        </span>
                        <select
                          value={risk.max_drawdown_pct ?? 25}
                          onChange={(event) =>
                            patchRisk({
                              max_drawdown_pct: Number(event.target.value),
                            })
                          }
                          className="w-full rounded-lg border border-strand-border bg-strand-bg px-3 py-2 text-sm text-strand-text"
                        >
                          {[0, 10, 15, 20, 25, 30, 40].map((value) => (
                            <option key={value} value={value}>
                              {value === 0
                                ? text(language, '关闭', 'Off')
                                : `${value}%`}
                            </option>
                          ))}
                        </select>
                        <p className="text-[11px] leading-relaxed text-strand-text-muted">
                          {text(
                            language,
                            '运行中保存后，下一扫描周期自动生效，无需停机。',
                            'While running, save applies on the next scan cycle — no restart needed.'
                          )}
                        </p>
                      </label>
                    </div>
                  </div>
                </div>

                <div className="mt-4 rounded-lg border border-strand-border bg-strand-bg-lighter p-4">
                  <div className="mb-2 text-sm font-semibold text-strand-text">
                    {text(language, '策略说明', 'Strategy note', 'Catatan strategi')}
                  </div>
                  <textarea
                    value={aiConfig.custom_prompt || ''}
                    onChange={(event) =>
                      patchAI({ custom_prompt: event.target.value })
                    }
                    placeholder={text(
                      language,
                      '示例：只做清晰趋势；信号与 K 线冲突时不入场。',
                      'Example: only trade clean trends; skip entries when signals conflict with candles.'
                    )}
                    className="h-28 w-full resize-none rounded-lg border border-strand-border bg-strand-bg px-3 py-2 text-sm text-strand-text outline-hidden placeholder:text-strand-text-muted/50"
                  />
                </div>
              </details>
              </>
              )}
            </div>
          ) : (
            <div className="flex h-full items-center justify-center">
              <div className="flex flex-wrap justify-center gap-2">
                <button
                  type="button"
                  onClick={createStrategy}
                  className="inline-flex items-center gap-2 rounded-lg bg-strand-gold px-4 py-2 text-sm font-semibold text-strand-bg hover:bg-strand-gold-highlight"
                >
                  <Plus className="h-4 w-4" />
                  {text(
                    language,
                    '初始化自动驾驶',
                    'Initialize Autopilot',
                    'Inisialisasi Autopilot'
                  )}
                </button>
                <button
                  type="button"
                  onClick={() => void createGridStrategy()}
                  className="inline-flex items-center gap-2 rounded-lg border border-strand-border px-4 py-2 text-sm font-semibold text-strand-text"
                >
                  <Plus className="h-4 w-4" />
                  {text(language, '新建网格', 'New grid', 'Grid baru')}
                </button>
              </div>
            </div>
          )}
        </main>
      </div>
    </DeepVoidBackground>
  )
}

function StrategyRiskHistory({
  strategyId,
  language,
}: {
  strategyId?: string
  language: string
}) {
  const { data: traders } = useSWR(
    strategyId && !isGuest() ? ['strategy-risk-traders', strategyId] : null,
    () => api.getTraders(true)
  )
  const bound = (traders || []).filter((tr) => tr.strategy_id === strategyId)
  const { data: statuses } = useSWR(
    bound.length > 0
      ? ['strategy-risk-status', bound.map((tr) => tr.trader_id).join(',')]
      : null,
    async () =>
      Promise.all(
        bound.map(async (tr) => ({
          trader: tr,
          status: await api.getStatus(tr.trader_id, true).catch(() => null),
        }))
      ),
    { refreshInterval: 15000 }
  )

  const { data: events, error: eventsError } = useSWR(
    strategyId && !isGuest() ? ['strategy-risk-events', strategyId] : null,
    () => api.getRiskEvents({ strategy_id: strategyId, limit: 50 }),
    { refreshInterval: 30000 }
  )
  const zh = language === 'zh'

  const active = (statuses || []).flatMap(({ trader, status }) => {
    const items: { key: string; tone: RiskTone; label: string; text: string }[] =
      []
    if (status?.paused) {
      items.push({
        key: `${trader.trader_id}-paused`,
        tone: 'danger',
        label: `${trader.trader_name} · ${zh ? '硬闸暂停中' : 'Paused by gate'}`,
        text: status.pause_reason || '',
      })
    }
    if (status?.safe_mode) {
      items.push({
        key: `${trader.trader_id}-safe`,
        tone: 'warn',
        label: `${trader.trader_name} · Safe Mode`,
        text: status.safe_mode_reason || '',
      })
    }
    if (trader.last_runtime_error) {
      const cause = causeLabel(
        trader.last_runtime_error_code,
        zh ? 'zh' : 'en'
      )
      const hint = causeHint(
        trader.last_runtime_error_code,
        zh ? 'zh' : 'en',
        trader.last_runtime_error_hint,
        trader.last_runtime_error_source === 'ai' ? 'ai' : 'exchange'
      )
      items.push({
        key: `${trader.trader_id}-err`,
        tone: 'warn',
        label: `${trader.trader_name} · ${
          cause && trader.last_runtime_error_code !== 'unavailable'
            ? cause
            : zh
              ? '运行错误'
              : 'Runtime error'
        }`,
        text: hint
          ? `${trader.last_runtime_error}\n${zh ? '处理：' : 'Fix: '}${hint}`
          : trader.last_runtime_error,
      })
    }
    return items
  })

  const history = events || []

  return (
    <section className="rounded-lg border border-strand-border bg-strand-bg-lighter p-4">
      <h2 className="text-sm font-semibold text-strand-text">
        {zh ? '风控触发记录' : 'Risk trigger history'}
      </h2>
      <p className="mt-1 text-xs text-strand-text-muted">
        {zh
          ? '使用这条策略的 Autopilot：当前生效的风控，以及硬闸 / Safe Mode / 交易阻断的历史触发与解除。'
          : 'Autopilots on this strategy: risk gates active now, plus past hard gate / Safe Mode / trading block triggers and releases.'}
      </p>

      <h3 className="mt-3 text-xs font-semibold uppercase tracking-wide text-strand-text-muted">
        {zh ? '当前状态' : 'Now'}
      </h3>
      {bound.length === 0 ? (
        <p className="mt-1 text-xs text-strand-text-muted">
          {zh
            ? '还没有 Autopilot 绑定这条策略。'
            : 'No Autopilot is bound to this strategy yet.'}
        </p>
      ) : active.length === 0 ? (
        <p className="mt-1 text-xs text-strand-success">
          {zh ? '当前没有触发中的风控。' : 'No risk gate is active right now.'}
        </p>
      ) : (
        <ul className="mt-1 space-y-1.5">
          {active.map((row) => (
            <li
              key={row.key}
              className={`rounded-md border px-2.5 py-1.5 text-xs ${RISK_TONE_CLASS[row.tone]}`}
            >
              <div className="font-semibold">{row.label}</div>
              {row.text ? (
                <div className="mt-0.5 whitespace-pre-line text-strand-text">
                  {row.text}
                </div>
              ) : null}
            </li>
          ))}
        </ul>
      )}

      <h3 className="mt-4 text-xs font-semibold uppercase tracking-wide text-strand-text-muted">
        {zh ? '历史记录' : 'History'}
      </h3>
      {eventsError ? (
        <p className="mt-1 text-xs text-strand-danger">
          {zh ? '历史记录加载失败。' : 'Failed to load history.'}
        </p>
      ) : !events && !isGuest() ? (
        <p className="mt-1 text-xs text-strand-text-muted">
          {zh ? '加载中…' : 'Loading…'}
        </p>
      ) : history.length === 0 ? (
        <p className="mt-1 text-xs text-strand-text-muted">
          {zh
            ? '还没有风控触发记录。日亏损 / 回撤硬闸、Safe Mode、交易阻断触发后会出现在这里。'
            : 'No risk events yet. Daily-loss / drawdown gates, Safe Mode and trading blocks appear here when they fire.'}
        </p>
      ) : (
        <ol className="mt-1 max-h-72 space-y-1 overflow-y-auto pr-1">
          {history.map((ev) => {
            const meta = riskKindMeta(ev.kind, zh)
            return (
              <li
                key={ev.id}
                className="flex items-start gap-2 border-b border-strand-border/40 py-1.5 text-xs last:border-b-0"
              >
                <span
                  className={`mt-0.5 shrink-0 rounded px-1.5 py-0.5 text-[10px] font-semibold ${RISK_TONE_CLASS[meta.tone]}`}
                >
                  {meta.label}
                </span>
                <div className="min-w-0 flex-1">
                  <div className="text-strand-text">
                    <span className="font-medium">{ev.trader_name || ev.trader_id}</span>
                    {ev.reason ? (
                      <span className="text-strand-text-muted"> · {ev.reason}</span>
                    ) : null}
                  </div>
                  <time
                    className="text-[11px] text-strand-text-muted"
                    dateTime={ev.created_at}
                  >
                    {new Date(ev.created_at).toLocaleString(zh ? 'zh-CN' : undefined)}
                  </time>
                </div>
              </li>
            )
          })}
        </ol>
      )}
    </section>
  )
}

type RiskTone = 'danger' | 'warn' | 'ok' | 'neutral'

const RISK_TONE_CLASS: Record<RiskTone, string> = {
  danger: 'border-strand-danger/40 bg-strand-danger/10 text-strand-danger',
  warn: 'border-strand-gold/40 bg-strand-gold/10 text-strand-gold',
  ok: 'border-strand-success/40 bg-strand-success/10 text-strand-success',
  neutral: 'border-strand-border bg-strand-bg text-strand-text-muted',
}

function riskKindMeta(kind: string, zh: boolean): { label: string; tone: RiskTone } {
  switch (kind) {
    case 'hard_gate':
      return { label: zh ? '硬闸' : 'Hard gate', tone: 'danger' }
    case 'manual_pause':
      return { label: zh ? '手动暂停' : 'Paused', tone: 'neutral' }
    case 'safe_mode':
      return { label: 'Safe Mode', tone: 'warn' }
    case 'trading_block':
      return { label: zh ? '交易阻断' : 'Trade block', tone: 'danger' }
    case 'resume':
      return { label: zh ? '恢复' : 'Resumed', tone: 'ok' }
    case 'safe_mode_clear':
      return { label: zh ? '退出 Safe Mode' : 'Safe Mode off', tone: 'ok' }
    default:
      return { label: kind, tone: 'neutral' }
  }
}

export default StrategyStudioPage

function StrategyIdentityEditor({
  language,
  name,
  description,
  hasChanges,
  onName,
  onDescription,
  onCancel,
  onSave,
  saving = false,
}: {
  language: string
  name: string
  description: string
  hasChanges: boolean
  onName: (value: string) => void
  onDescription: (value: string) => void
  onCancel: () => void
  onSave?: () => void
  saving?: boolean
}) {
  const field =
    'w-full rounded-lg border border-strand-border bg-strand-bg px-3 py-2 text-sm text-strand-text outline-hidden focus:border-strand-gold placeholder:text-strand-text-muted'
  return (
    <section className="rounded-lg border border-strand-border bg-strand-bg-lighter p-4">
      <div className="mb-4 flex flex-wrap items-center justify-between gap-3">
        <div className="flex flex-wrap items-center gap-3">
          <h2 className="text-sm font-semibold text-strand-text">
            {text(language, '编辑策略', 'Edit strategy', 'Edit strategi')}
          </h2>
          {hasChanges ? (
            <span className="text-xs text-strand-gold">
              {text(language, '有未保存更改', 'Unsaved changes', 'Perubahan belum disimpan')}
            </span>
          ) : null}
        </div>
        <div className="flex items-center gap-2">
          <button
            type="button"
            onClick={onCancel}
            className="rounded-lg border border-strand-border px-3 py-1.5 text-xs text-strand-text hover:bg-strand-bg"
          >
            {text(language, '取消', 'Cancel', 'Batal')}
          </button>
          {onSave ? (
            <button
              type="button"
              onClick={onSave}
              disabled={saving || !hasChanges}
              className="inline-flex items-center gap-2 rounded-lg bg-strand-gold px-3 py-1.5 text-xs font-semibold text-strand-bg disabled:cursor-not-allowed disabled:opacity-45"
            >
              {saving ? <Loader2 className="h-3.5 w-3.5 animate-spin" /> : <Save className="h-3.5 w-3.5" />}
              {text(language, '保存', 'Save', 'Simpan')}
            </button>
          ) : null}
        </div>
      </div>
      <div className="grid gap-3 md:grid-cols-[minmax(0,1fr)_minmax(0,2fr)]">
        <label className="block min-w-0 text-xs text-strand-text-muted">
          <span className="mb-1.5 block">
            {text(language, '策略名称', 'Strategy name', 'Nama strategi')}
          </span>
          <input
            value={name}
            onChange={(event) => onName(event.target.value)}
            className={field + ' font-semibold'}
          />
        </label>
        <label className="block min-w-0 text-xs text-strand-text-muted">
          <span className="mb-1.5 block">
            {text(language, '策略说明', 'Description', 'Deskripsi')}
          </span>
          <input
            value={description}
            onChange={(event) => onDescription(event.target.value)}
            placeholder={text(
              language,
              '一句话策略说明',
              'One-line strategy note',
              'Catatan strategi satu baris'
            )}
            className={field}
          />
        </label>
      </div>
    </section>
  )
}
