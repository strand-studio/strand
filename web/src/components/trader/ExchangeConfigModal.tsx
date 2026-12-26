import React, { useState, useEffect } from 'react'
import { useDismissable } from '../../hooks/useDismissable'
import type { Exchange } from '../../types'
import { t, type Language } from '../../i18n/translations'
import { api } from '../../lib/api'
import { formatAttributedError } from '../../lib/errorAttribution'
import {
  validateAsterFields,
  validateLighterFields,
  type AsterFieldErrors,
  type LighterFieldErrors,
} from '../../lib/walletCredentialFormat'
import { IpAllowlistChecklist } from '../common/IpAllowlistChecklist'
import { useAuth } from '../../contexts/AuthContext'
import { HyperliquidWalletConnect } from '../common/HyperliquidWalletConnect'
import { HyperliquidFundsPanel } from '../common/HyperliquidFundsPanel'
import { getExchangeIcon } from '../common/ExchangeIcons'
import {
  TwoStageKeyModal,
  type TwoStageKeyModalResult,
} from '../modals/TwoStageKeyModal'
import {
  WebCryptoEnvironmentCheck,
  type WebCryptoCheckStatus,
} from '../common/WebCryptoEnvironmentCheck'
import {
  BookOpen,
  Trash2,
  HelpCircle,
  ExternalLink,
  UserPlus,
  Key,
  Shield,
  ChevronLeft,
  Check,
  ArrowRight,
} from 'lucide-react'
import { toast } from 'sonner'
import { Tooltip } from './Tooltip'
import { getShortName } from './utils'

// Supported exchange templates
const SUPPORTED_EXCHANGE_TEMPLATES = [
  { exchange_type: 'binance', name: 'Binance Futures', type: 'cex' as const },
  { exchange_type: 'okx', name: 'OKX Futures', type: 'cex' as const },
  { exchange_type: 'bitget', name: 'Bitget Futures', type: 'cex' as const },
  { exchange_type: 'gate', name: 'Gate.io Futures', type: 'cex' as const },
  { exchange_type: 'bybit', name: 'Bybit Futures', type: 'cex' as const },
  { exchange_type: 'kucoin', name: 'KuCoin Futures', type: 'cex' as const },
  { exchange_type: 'hyperliquid', name: 'Hyperliquid', type: 'dex' as const },
  { exchange_type: 'aster', name: 'Aster DEX', type: 'dex' as const },
  { exchange_type: 'lighter', name: 'Lighter', type: 'dex' as const },
  { exchange_type: 'indodax', name: 'Indodax', type: 'cex' as const },
  { exchange_type: 'paper', name: 'Paper Trading', type: 'cex' as const },
]

// Mirrors trader.TestnetSupported on the server (Hyperliquid testnet is set by its wallet flow).
const TESTNET_EXCHANGES = new Set(['binance', 'bybit', 'okx'])

function testnetVenueLabel(exchangeType: string, lang: 'zh' | 'en'): string {
  switch (exchangeType) {
    case 'binance':
      return lang === 'zh' ? ' Binance 合约测试网（testnet.binancefuture.com）' : 'Binance futures testnet (testnet.binancefuture.com)'
    case 'bybit':
      return lang === 'zh' ? ' Bybit 测试网（testnet.bybit.com）' : 'Bybit testnet (testnet.bybit.com)'
    case 'okx':
      return lang === 'zh' ? ' OKX 模拟交易（Demo Trading）' : 'OKX demo trading'
    default:
      return exchangeType
  }
}

function walletInputStyle(error?: string): React.CSSProperties {
  return {
    background: 'var(--background)',
    border: `1px solid ${error ? 'var(--strand-danger, #ef4444)' : 'var(--panel-border)'}`,
    color: 'var(--text-primary)',
  }
}

function FieldError({ message }: { message?: string }) {
  if (!message) return null
  return (
    <p role="alert" className="text-xs text-strand-danger">
      {message}
    </p>
  )
}

const WALLET_BIND_STEPS: Record<
  'aster' | 'lighter',
  { zh: string[]; en: string[]; link: string; linkLabel: string }
> = {
  aster: {
    link: 'https://www.asterdex.com/en/api-management',
    linkLabel: 'asterdex.com → API',
    zh: [
      '在 Aster 的 API 管理页创建 API Pro 钱包（Signer），并授权给主钱包。',
      'User 填主钱包地址，Signer 填 API 钱包地址，两者都是 0x + 40 位十六进制。',
      'Private Key 填 API 钱包私钥（64 位十六进制），主钱包私钥不要填。',
      '保存前自动查询余额校验；Aster 只有 Mainnet。',
    ],
    en: [
      'Create an API Pro wallet (Signer) on Aster API Management and authorize it for your main wallet.',
      'User = main wallet address, Signer = API wallet address (both 0x + 40 hex).',
      'Private Key = the API wallet private key (64 hex). Keep the main wallet key out of Strand.',
      'Save runs a live balance check. Aster is Mainnet only.',
    ],
  },
  lighter: {
    link: 'https://app.lighter.xyz/apikeys',
    linkLabel: 'app.lighter.xyz → API Keys',
    zh: [
      '在 Lighter 的 API Keys 页面生成一把 API Key，记下它的 Index。',
      '钱包地址填账户对应的 L1 钱包地址（0x + 40 位十六进制）。',
      'API Key 私钥为 80 位十六进制（40 字节），Index 范围 0–255，与页面显示一致。',
      '保存前自动查询余额校验；Lighter 只支持 Mainnet。',
    ],
    en: [
      'Generate an API key on Lighter → API Keys and note its index.',
      'Wallet address = the L1 wallet of the account (0x + 40 hex).',
      'API key private key is 80 hex characters (40 bytes); index 0–255 as shown on Lighter.',
      'Save runs a live balance check. Lighter is Mainnet only.',
    ],
  },
}

function WalletBindSteps({
  exchangeType,
  language,
}: {
  exchangeType: 'aster' | 'lighter'
  language: Language
}) {
  const cfg = WALLET_BIND_STEPS[exchangeType]
  const steps = language === 'zh' ? cfg.zh : cfg.en
  return (
    <section className="rounded-xl border border-strand-gold/25 bg-strand-gold/5 p-4">
      <div className="flex items-center justify-between gap-2">
        <h4 className="text-sm font-semibold text-strand-gold">
          {language === 'zh' ? '绑定步骤' : 'How to connect'}
        </h4>
        <a
          href={cfg.link}
          target="_blank"
          rel="noopener noreferrer"
          className="inline-flex items-center gap-1 text-xs text-strand-gold hover:underline"
        >
          {cfg.linkLabel}
          <ExternalLink className="h-3 w-3" />
        </a>
      </div>
      <ol className="mt-3 space-y-2">
        {steps.map((step, i) => (
          <li key={i} className="flex items-start gap-2.5 text-xs text-strand-text">
            <span className="mt-0.5 flex h-5 w-5 shrink-0 items-center justify-center rounded-full border border-strand-border text-[11px] font-bold text-strand-text-muted">
              {i + 1}
            </span>
            <span>{step}</span>
          </li>
        ))}
      </ol>
    </section>
  )
}

interface ExchangeConfigModalProps {
  allExchanges: Exchange[]
  editingExchangeId: string | null
  initialExchangeType?: string | null
  allowedExchangeTypes?: string[]
  onSave: (
    exchangeId: string | null,
    exchangeType: string,
    accountName: string,
    apiKey: string,
    secretKey?: string,
    passphrase?: string,
    testnet?: boolean,
    hyperliquidWalletAddr?: string,
    asterUser?: string,
    asterSigner?: string,
    asterPrivateKey?: string,
    lighterWalletAddr?: string,
    lighterPrivateKey?: string,
    lighterApiKeyPrivateKey?: string,
    lighterApiKeyIndex?: number,
    paperBalance?: number
  ) => Promise<void>
  onDelete: (exchangeId: string) => void
  onClose: () => void
  language: Language
  /** Page-style embed (no overlay). Used by Resources hub. */
  embedded?: boolean
  /** When set, the parent renders the step bar (0 choose, 1 configure, 2 test & save). */
  onStepChange?: (step: 0 | 1 | 2) => void
}

// Step indicator component
function StepIndicator({
  currentStep,
  labels,
}: {
  currentStep: number
  labels: string[]
}) {
  return (
    <div className="flex items-center justify-center gap-2 mb-6">
      {labels.map((label, index) => (
        <React.Fragment key={index}>
          <div className="flex items-center gap-2">
            <div
              className="w-8 h-8 rounded-full flex items-center justify-center text-sm font-bold transition-all"
              style={{
                background:
                  index < currentStep
                    ? 'var(--binance-green)'
                    : index === currentStep
                      ? 'var(--strand-accent)'
                      : 'var(--panel-bg-hover)',
                color: index <= currentStep ? '#fff' : 'var(--text-tertiary)',
              }}
            >
              {index < currentStep ? <Check className="w-4 h-4" /> : index + 1}
            </div>
            <span
              className="text-xs font-medium hidden sm:block"
              style={{ color: index === currentStep ? 'var(--text-primary)' : 'var(--text-tertiary)' }}
            >
              {label}
            </span>
          </div>
          {index < labels.length - 1 && (
            <div
              className="w-8 h-0.5 mx-1"
              style={{
                background: index < currentStep ? 'var(--binance-green)' : 'var(--panel-bg-hover)',
              }}
            />
          )}
        </React.Fragment>
      ))}
    </div>
  )
}

// Exchange card component
function ExchangeCard({
  template,
  selected,
  onClick,
  disabled,
  configured,
}: {
  template: (typeof SUPPORTED_EXCHANGE_TEMPLATES)[0]
  selected: boolean
  onClick: () => void
  disabled?: boolean
  configured?: boolean
}) {
  return (
    <button
      type="button"
      onClick={onClick}
      disabled={disabled}
      className="flex flex-col items-center gap-2 p-4 rounded-xl transition-all hover:scale-105 disabled:opacity-50 disabled:cursor-not-allowed disabled:hover:scale-100"
      style={{
        background: selected ? 'var(--brand-soft)' : 'var(--panel-bg)',
        border: selected
          ? '2px solid var(--strand-gold)'
          : '2px solid var(--panel-border)',
      }}
    >
      <div className="relative">
        {getExchangeIcon(template.exchange_type, { width: 48, height: 48 })}
        {configured && (
          <div
            className="absolute -top-1 -right-1 w-4 h-4 rounded-full flex items-center justify-center"
            style={{ background: 'var(--strand-gold)' }}
          >
            <Check className="w-2.5 h-2.5 text-white" />
          </div>
        )}
      </div>
      <span className="text-sm font-semibold" style={{ color: 'var(--text-primary)' }}>
        {getShortName(template.name)}
      </span>
      <span
        className="text-xs px-2 py-0.5 rounded-full"
        style={{
          background:
            template.type === 'cex'
              ? 'color-mix(in srgb, var(--strand-accent) 20%, transparent)'
              : 'color-mix(in srgb, var(--strand-accent) 20%, transparent)',
          color: template.type === 'cex' ? 'var(--strand-accent)' : 'var(--strand-accent)',
        }}
      >
        {template.type.toUpperCase()}
      </span>
    </button>
  )
}

export function ExchangeConfigModal({
  allExchanges,
  editingExchangeId,
  initialExchangeType,
  allowedExchangeTypes,
  onSave,
  onDelete,
  onClose,
  language,
  embedded = false,
  onStepChange,
}: ExchangeConfigModalProps) {
  const { user } = useAuth()
  useDismissable(!embedded, onClose)
  // Step: 0 = select exchange, 1 = configure
  const editingExchange = editingExchangeId
    ? allExchanges?.find((e) => e.id === editingExchangeId)
    : null
  const [currentStep, setCurrentStep] = useState(
    editingExchangeId || initialExchangeType ? 1 : 0
  )
  const [selectedExchangeType, setSelectedExchangeType] = useState(
    editingExchange?.exchange_type ||
      editingExchange?.id ||
      initialExchangeType ||
      ''
  )
  const [apiKey, setApiKey] = useState('')
  const [secretKey, setSecretKey] = useState('')
  const [passphrase, setPassphrase] = useState('')
  const [testnet, setTestnet] = useState(false)
  const [showGuide, setShowGuide] = useState(false)
  const [serverIP, setServerIP] = useState<{
    public_ip: string
    message: string
  } | null>(null)
  const [loadingIP, setLoadingIP] = useState(false)
  const [webCryptoStatus, setWebCryptoStatus] =
    useState<WebCryptoCheckStatus>('idle')
  const [showBinanceGuide, setShowBinanceGuide] = useState(false)
  useDismissable(showGuide, () => setShowGuide(false))

  // Aster fields
  const [asterUser, setAsterUser] = useState('')
  const [asterSigner, setAsterSigner] = useState('')
  const [asterPrivateKey, setAsterPrivateKey] = useState('')

  // Lighter fields
  const [lighterWalletAddr, setLighterWalletAddr] = useState('')
  const [lighterApiKeyPrivateKey, setLighterApiKeyPrivateKey] = useState('')
  const [lighterApiKeyIndex, setLighterApiKeyIndex] = useState(0)
  const [paperBalance, setPaperBalance] = useState('10000')

  // Other state
  const [secureInputTarget, setSecureInputTarget] = useState<
    null | 'hyperliquid' | 'aster' | 'lighter'
  >(null)
  const [isSaving, setIsSaving] = useState(false)
  const [savePhase, setSavePhase] = useState<'idle' | 'testing' | 'saving'>(
    'idle'
  )
  const [saveError, setSaveError] = useState('')
  const [accountName, setAccountName] = useState('')

  const selectedExchange = editingExchange

  const selectedTemplate = editingExchangeId
    ? SUPPORTED_EXCHANGE_TEMPLATES.find(
        (t) =>
          t.exchange_type ===
          (selectedExchange?.exchange_type || selectedExchangeType)
      )
    : SUPPORTED_EXCHANGE_TEMPLATES.find(
        (t) => t.exchange_type === selectedExchangeType
      )

  const currentExchangeType = editingExchangeId
    ? selectedExchange?.exchange_type || selectedExchangeType
    : selectedExchangeType

  const exchangeRegistrationLinks: Record<
    string,
    { url: string; hasReferral?: boolean }
  > = {
    binance: {
      url: 'https://www.binance.com/join',
      hasReferral: true,
    },
    okx: { url: 'https://www.okx.com/join/1865360', hasReferral: true },
    bybit: { url: 'https://partner.bybit.com/b/83856', hasReferral: true },
    bitget: {
      url: 'https://www.bitget.com/referral/register?from=referral&clacCode=c8a43172',
      hasReferral: true,
    },
    gate: { url: 'https://www.gatenode.xyz/share/VQBGUAxY', hasReferral: true },
    kucoin: {
      url: 'https://www.kucoin.com/r/broker/CXEV7XKK',
      hasReferral: true,
    },
    hyperliquid: {
      url: 'https://app.hyperliquid.xyz/join/AITRADING',
      hasReferral: true,
    },
    aster: {
      url: 'https://www.asterdex.com/en/referral/fdfc0e',
      hasReferral: true,
    },
    lighter: {
      url: 'https://app.lighter.xyz/?referral=68151432',
      hasReferral: true,
    },
    indodax: { url: 'https://indodax.com/ref/Saep23/1', hasReferral: true },
  }

  // Initialize form when editing
  useEffect(() => {
    if (editingExchangeId && selectedExchange) {
      setAccountName(selectedExchange.account_name || '')
      setApiKey(selectedExchange.apiKey || '')
      setSecretKey(selectedExchange.secretKey || '')
      setPassphrase('')
      setTestnet(selectedExchange.testnet || false)
      setAsterUser(selectedExchange.asterUser || '')
      setAsterSigner(selectedExchange.asterSigner || '')
      setAsterPrivateKey('')
      setLighterWalletAddr(selectedExchange.lighterWalletAddr || '')
      setLighterApiKeyPrivateKey('')
      setLighterApiKeyIndex(selectedExchange.lighterApiKeyIndex || 0)
      setPaperBalance(String(selectedExchange.paper_balance || 10000))
    }
  }, [editingExchangeId, selectedExchange])

  // CEX venues that typically require API key IP allowlists.
  const needsWhitelistIP = [
    'binance',
    'bybit',
    'okx',
    'bitget',
    'gate',
    'kucoin',
  ].includes(currentExchangeType || '')

  // Load server IP for CEX whitelist UX
  useEffect(() => {
    if (needsWhitelistIP && !serverIP) {
      setLoadingIP(true)
      api
        .getServerIP()
        .then((data) => setServerIP(data))
        .catch((err) => console.error('Failed to load server IP:', err))
        .finally(() => setLoadingIP(false))
    }
  }, [needsWhitelistIP, serverIP])

  // Field-level format checks for wallet venues (mirror credential_format.go).
  const walletErrors: AsterFieldErrors & LighterFieldErrors =
    currentExchangeType === 'aster'
      ? validateAsterFields(
          {
            user: asterUser,
            signer: asterSigner,
            privateKey: asterPrivateKey,
          },
          language
        )
      : currentExchangeType === 'lighter'
        ? validateLighterFields(
            {
              walletAddr: lighterWalletAddr,
              apiKeyPrivateKey: lighterApiKeyPrivateKey,
              apiKeyIndex: lighterApiKeyIndex,
            },
            language
          )
        : {}
  const walletFormIncomplete =
    currentExchangeType === 'aster'
      ? !asterUser.trim() || !asterSigner.trim() || !asterPrivateKey.trim()
      : currentExchangeType === 'lighter'
        ? !lighterWalletAddr.trim() || !lighterApiKeyPrivateKey.trim()
        : false
  const walletBlocked =
    Object.keys(walletErrors).length > 0 || walletFormIncomplete
  const walletTestnetBlocked =
    testnet &&
    currentExchangeType !== 'paper' &&
    !TESTNET_EXCHANGES.has(currentExchangeType || '')

  const secureInputContextLabel =
    secureInputTarget === 'aster'
      ? t('asterExchangeName', language)
      : secureInputTarget === 'hyperliquid'
        ? t('hyperliquidExchangeName', language)
        : undefined

  const handleSecureInputComplete = ({ value }: TwoStageKeyModalResult) => {
    const trimmed = value.trim()
    if (secureInputTarget === 'hyperliquid') setApiKey(trimmed)
    if (secureInputTarget === 'aster') setAsterPrivateKey(trimmed)
    if (secureInputTarget === 'lighter') {
      setLighterApiKeyPrivateKey(trimmed)
      toast.success(t('lighterApiKeyImported', language))
    }
    setSecureInputTarget(null)
  }

  const handleSelectExchange = (exchangeType: string) => {
    setSelectedExchangeType(exchangeType)
    if (exchangeType === 'paper') {
      setTestnet(false)
      if (!accountName.trim()) {
        setAccountName(
          language === 'zh' ? '模拟账户' : language === 'id' ? 'Akun simulasi' : 'Paper account'
        )
      }
    }
    setCurrentStep(1)
  }

  useEffect(() => {
    if (!onStepChange) return
    if (isSaving) onStepChange(2)
    else onStepChange(editingExchangeId || currentStep > 0 ? 1 : 0)
  }, [onStepChange, isSaving, editingExchangeId, currentStep])

  const handleBack = () => {
    if (editingExchangeId) {
      onClose()
    } else {
      setCurrentStep(0)
      setSelectedExchangeType('')
    }
  }

  const handleSubmit = async (e: React.FormEvent) => {
    e.preventDefault()
    if (isSaving) return
    if (!editingExchangeId && !selectedExchangeType) return

    const trimmedAccountName = accountName.trim()
    if (!trimmedAccountName) {
      toast.error(t('exchangeConfig.pleaseEnterAccountName', language))
      return
    }

    const exchangeId = editingExchangeId || null
    const exchangeType = currentExchangeType || ''

    if (currentExchangeType === 'hyperliquid') {
      toast.error(
        language === 'zh'
          ? '请通过钱包授权流程连接 Hyperliquid。'
          : 'Use the wallet authorization flow to connect Hyperliquid.'
      )
      return
    }

    setIsSaving(true)
    setSavePhase('testing')
    setSaveError('')
    try {
      const testPayload: Parameters<typeof api.testExchangeConfig>[0] = {
        exchange_id: exchangeId || undefined,
        exchange_type: exchangeType,
        testnet: exchangeType === 'paper' ? false : testnet,
      }
      const startingBalance = Number(paperBalance)

      if (
        currentExchangeType === 'binance' ||
        currentExchangeType === 'bybit' ||
        currentExchangeType === 'indodax' ||
        currentExchangeType === 'gate'
      ) {
        if (!apiKey.trim() || !secretKey.trim()) return
        testPayload.api_key = apiKey.trim()
        testPayload.secret_key = secretKey.trim()
      } else if (
        currentExchangeType === 'okx' ||
        currentExchangeType === 'bitget' ||
        currentExchangeType === 'kucoin'
      ) {
        if (!apiKey.trim() || !secretKey.trim() || !passphrase.trim()) return
        testPayload.api_key = apiKey.trim()
        testPayload.secret_key = secretKey.trim()
        testPayload.passphrase = passphrase.trim()
      } else if (currentExchangeType === 'aster') {
        if (!asterUser.trim() || !asterSigner.trim() || !asterPrivateKey.trim())
          return
        testPayload.aster_user = asterUser.trim()
        testPayload.aster_signer = asterSigner.trim()
        testPayload.aster_private_key = asterPrivateKey.trim()
      } else if (currentExchangeType === 'lighter') {
        if (!lighterWalletAddr.trim() || !lighterApiKeyPrivateKey.trim()) return
        testPayload.lighter_wallet_addr = lighterWalletAddr.trim()
        testPayload.lighter_api_key_private_key = lighterApiKeyPrivateKey.trim()
        testPayload.lighter_api_key_index = lighterApiKeyIndex
      } else if (currentExchangeType === 'paper') {
        if (!Number.isFinite(startingBalance) || startingBalance <= 0) {
          toast.error(
            language === 'zh'
              ? '请填写大于 0 的模拟起始资金。'
              : language === 'id'
                ? 'Isi saldo awal simulasi lebih besar dari 0.'
                : 'Enter a paper starting balance greater than 0.'
          )
          return
        }
        testPayload.paper_balance = startingBalance
      } else {
        if (!apiKey.trim() || !secretKey.trim()) return
        testPayload.api_key = apiKey.trim()
        testPayload.secret_key = secretKey.trim()
      }

      await api.testExchangeConfig(testPayload)
      setSavePhase('saving')

      if (
        currentExchangeType === 'binance' ||
        currentExchangeType === 'bybit' ||
        currentExchangeType === 'indodax'
      ) {
        await onSave(
          exchangeId,
          exchangeType,
          trimmedAccountName,
          apiKey.trim(),
          secretKey.trim(),
          '',
          testnet
        )
      } else if (
        currentExchangeType === 'okx' ||
        currentExchangeType === 'bitget' ||
        currentExchangeType === 'kucoin'
      ) {
        await onSave(
          exchangeId,
          exchangeType,
          trimmedAccountName,
          apiKey.trim(),
          secretKey.trim(),
          passphrase.trim(),
          testnet
        )
      } else if (currentExchangeType === 'aster') {
        await onSave(
          exchangeId,
          exchangeType,
          trimmedAccountName,
          '',
          '',
          '',
          testnet,
          undefined,
          asterUser.trim(),
          asterSigner.trim(),
          asterPrivateKey.trim()
        )
      } else if (currentExchangeType === 'lighter') {
        await onSave(
          exchangeId,
          exchangeType,
          trimmedAccountName,
          '',
          '',
          '',
          testnet,
          undefined,
          undefined,
          undefined,
          undefined,
          lighterWalletAddr.trim(),
          '',
          lighterApiKeyPrivateKey.trim(),
          lighterApiKeyIndex
        )
      } else if (currentExchangeType === 'paper') {
        await onSave(
          exchangeId,
          exchangeType,
          trimmedAccountName,
          '',
          '',
          '',
          false,
          undefined,
          undefined,
          undefined,
          undefined,
          undefined,
          undefined,
          undefined,
          undefined,
          startingBalance
        )
      } else {
        await onSave(
          exchangeId,
          exchangeType,
          trimmedAccountName,
          apiKey.trim(),
          secretKey.trim(),
          '',
          testnet
        )
      }
    } catch (error) {
      const message = formatAttributedError(
        error,
        language,
        'Connection test failed. Credentials were not saved.'
      )
      setSaveError(message)
      toast.error(message)
    } finally {
      setIsSaving(false)
      setSavePhase('idle')
    }
  }

  const stepLabels = [
    t('exchangeConfig.selectExchange', language),
    t('exchangeConfig.configure', language),
  ]
  const cexExchanges = SUPPORTED_EXCHANGE_TEMPLATES.filter(
    (t) =>
      t.type === 'cex' &&
      (!allowedExchangeTypes || allowedExchangeTypes.includes(t.exchange_type))
  )
  const dexExchanges = SUPPORTED_EXCHANGE_TEMPLATES.filter(
    (t) =>
      t.type === 'dex' &&
      (!allowedExchangeTypes || allowedExchangeTypes.includes(t.exchange_type))
  )
  // Gold check only for accounts that actually hold credentials and did not fail the last test.
  const configuredTypes = new Set<string>()
  for (const ex of allExchanges || []) {
    if (!ex.id) continue
    const hasCredentials = Boolean(
      ex.has_api_key ||
        ex.has_hyperliquid_secret ||
        ex.has_aster_private_key ||
        ex.has_lighter_api_key_private_key
    )
    if (!hasCredentials) continue
    if (ex.tested && ex.last_test_ok === false) continue
    configuredTypes.add(ex.exchange_type)
  }

  const panel = (
      <>
        {/* Header */}
        <div className="flex items-center justify-between p-6 pb-2">
          <div className="flex items-center gap-3">
            {currentStep > 0 && !editingExchangeId && (
              <button
                type="button"
                onClick={handleBack}
                className="p-2 rounded-lg hover:bg-strand-text/5 transition-colors"
              >
                <ChevronLeft className="w-5 h-5" style={{ color: 'var(--text-tertiary)' }} />
              </button>
            )}
            <h3 className="text-xl font-bold" style={{ color: 'var(--text-primary)' }}>
              {editingExchangeId
                ? t('editExchange', language)
                : t('addExchange', language)}
            </h3>
          </div>
          <div className="flex items-center gap-2">
            {currentExchangeType === 'binance' && currentStep === 1 && (
              <button
                type="button"
                onClick={() => setShowGuide(true)}
                className="px-3 py-2 rounded-lg text-sm font-semibold transition-all hover:scale-105 flex items-center gap-2"
                style={{
                  background: 'color-mix(in srgb, var(--strand-accent) 10%, transparent)',
                  color: 'var(--strand-accent)',
                }}
              >
                <BookOpen className="w-4 h-4" />
                {t('viewGuide', language)}
              </button>
            )}
            {editingExchangeId && (
              <button
                type="button"
                onClick={() => onDelete(editingExchangeId)}
                className="p-2 rounded-lg hover:bg-strand-danger/20 transition-colors"
                style={{ color: 'var(--binance-red)' }}
              >
                <Trash2 className="w-4 h-4" />
              </button>
            )}
            <button
              type="button"
              onClick={onClose}
              className="p-2 rounded-lg hover:bg-strand-text/5 transition-colors"
              style={{ color: 'var(--text-tertiary)' }}
            >
              ✕
            </button>
          </div>
        </div>

        {/* Step Indicator */}
        {!editingExchangeId && !onStepChange && (
          <div className="px-6">
            <StepIndicator currentStep={currentStep} labels={stepLabels} />
          </div>
        )}

        {/* Content */}
        <div className="px-6 pb-6">
          {/* Step 0: Select Exchange */}
          {currentStep === 0 && !editingExchangeId && (
            <div className="space-y-6">
              {/* WebCrypto Check */}
              <div className="space-y-2">
                <div
                  className="flex items-center gap-2 text-xs font-semibold uppercase tracking-wide"
                  style={{ color: 'var(--text-tertiary)' }}
                >
                  <Shield className="w-4 h-4" />
                  {t('environmentSteps.checkTitle', language)}
                </div>
                <WebCryptoEnvironmentCheck
                  language={language}
                  variant="card"
                  onStatusChange={setWebCryptoStatus}
                />
              </div>

              {/* Exchange Grid */}
              <div className="space-y-4">
                <div
                  className="text-sm font-semibold"
                  style={{ color: 'var(--text-primary)' }}
                >
                  {t('exchangeConfig.chooseExchange', language)}
                </div>

                {/* CEX */}
                <div className="space-y-3">
                  <div
                    className="text-xs font-medium uppercase tracking-wide"
                    style={{ color: 'var(--strand-accent)' }}
                  >
                    {t('exchangeConfig.centralizedExchanges', language)}
                  </div>
                  <div className="grid grid-cols-3 sm:grid-cols-5 gap-3">
                    {cexExchanges.map((template) => (
                      <ExchangeCard
                        key={template.exchange_type}
                        template={template}
                        configured={configuredTypes.has(template.exchange_type)}
                        selected={
                          selectedExchangeType === template.exchange_type
                        }
                        onClick={() =>
                          handleSelectExchange(template.exchange_type)
                        }
                        disabled={
                          webCryptoStatus !== 'secure' &&
                          webCryptoStatus !== 'disabled'
                        }
                      />
                    ))}
                  </div>
                </div>

                {/* DEX */}
                <div className="space-y-3">
                  <div
                    className="text-xs font-medium uppercase tracking-wide"
                    style={{ color: 'var(--strand-accent)' }}
                  >
                    {t('exchangeConfig.decentralizedExchanges', language)}
                  </div>
                  <div className="grid grid-cols-3 sm:grid-cols-5 gap-3">
                    {dexExchanges.map((template) => (
                      <ExchangeCard
                        key={template.exchange_type}
                        template={template}
                        configured={configuredTypes.has(template.exchange_type)}
                        selected={
                          selectedExchangeType === template.exchange_type
                        }
                        onClick={() =>
                          handleSelectExchange(template.exchange_type)
                        }
                        disabled={
                          webCryptoStatus !== 'secure' &&
                          webCryptoStatus !== 'disabled'
                        }
                      />
                    ))}
                  </div>
                </div>
                <div
                  className="text-xs text-center pt-2"
                  style={{ color: 'var(--text-tertiary)' }}
                >
                  {t('exchangeConfig.exchangesConfigured', language)}
                </div>
              </div>
            </div>
          )}

          {/* Step 1: Configure */}
          {(currentStep === 1 || editingExchangeId) && selectedTemplate && (
            <form onSubmit={handleSubmit} className="space-y-5">
              {/* Selected Exchange Header */}
              <div
                className="p-4 rounded-xl flex items-center gap-4"
                style={{
                  background: 'var(--background)',
                  border: '1px solid var(--panel-border)',
                }}
              >
                {getExchangeIcon(selectedTemplate.exchange_type, {
                  width: 48,
                  height: 48,
                })}
                <div className="flex-1">
                  <div
                    className="font-semibold text-lg"
                    style={{ color: 'var(--text-primary)' }}
                  >
                    {getShortName(selectedTemplate.name)}
                  </div>
                  <div className="text-xs" style={{ color: 'var(--text-tertiary)' }}>
                    {selectedTemplate.type.toUpperCase()} •{' '}
                    {selectedTemplate.exchange_type}
                  </div>
                </div>
                <a
                  href={
                    exchangeRegistrationLinks[currentExchangeType || '']?.url ||
                    '#'
                  }
                  target="_blank"
                  rel="noopener noreferrer"
                  className="flex items-center gap-2 px-4 py-2 rounded-lg transition-all hover:scale-105"
                  style={{
                    background: 'color-mix(in srgb, var(--strand-accent) 10%, transparent)',
                    border: '1px solid color-mix(in srgb, var(--strand-accent) 30%, transparent)',
                  }}
                >
                  <UserPlus className="w-4 h-4" style={{ color: 'var(--strand-accent)' }} />
                  <span
                    className="text-sm font-medium"
                    style={{ color: 'var(--strand-accent)' }}
                  >
                    {t('exchangeConfig.register', language)}
                  </span>
                  {exchangeRegistrationLinks[currentExchangeType || '']
                    ?.hasReferral && (
                    <span
                      className="text-xs px-1.5 py-0.5 rounded-sm"
                      style={{
                        background: 'var(--binance-green-border)',
                        color: 'var(--binance-green)',
                      }}
                    >
                      {t('exchangeConfig.bonus', language)}
                    </span>
                  )}
                </a>
              </div>

              {/* Account Name */}
              <div className="space-y-2">
                <label
                  className="flex items-center gap-2 text-sm font-semibold"
                  style={{ color: 'var(--text-primary)' }}
                >
                  <Key className="w-4 h-4" style={{ color: 'var(--strand-accent)' }} />
                  {t('exchangeConfig.accountName', language)} *
                </label>
                <input
                  type="text"
                  value={accountName}
                  onChange={(e) => setAccountName(e.target.value)}
                  placeholder={t(
                    'exchangeConfig.accountNamePlaceholder',
                    language
                  )}
                  className="w-full px-4 py-3 rounded-xl text-base"
                  style={{
                    background: 'var(--background)',
                    border: '1px solid var(--panel-border)',
                    color: 'var(--text-primary)',
                  }}
                  required
                />
              </div>

              {/* Network: Mainnet / Testnet — Binance / Bybit / OKX route to test envs; others must stay on Mainnet */}
              {currentExchangeType &&
                (TESTNET_EXCHANGES.has(currentExchangeType) || testnet) && (
                  <div
                    className="p-4 rounded-xl space-y-3"
                    style={{
                      background: testnet
                        ? 'var(--binance-red-bg)'
                        : 'var(--binance-green-bg)',
                      border: `1px solid ${
                        testnet
                          ? 'var(--binance-red-border)'
                          : 'var(--binance-green-border)'
                      }`,
                    }}
                  >
                    <div className="flex items-center justify-between gap-3">
                      <div>
                        <div
                          className="text-sm font-semibold"
                          style={{ color: 'var(--text-primary)' }}
                        >
                          {language === 'zh'
                            ? '网络环境'
                            : language === 'id'
                              ? 'Jaringan'
                              : 'Network'}
                        </div>
                        <div className="text-xs mt-1" style={{ color: 'var(--text-tertiary)' }}>
                          {!TESTNET_EXCHANGES.has(currentExchangeType)
                            ? language === 'zh'
                              ? '该交易所暂不支持测试网，请切回 Mainnet 后保存。'
                              : 'This exchange has no testnet in Strand — switch to Mainnet before saving.'
                            : testnet
                              ? language === 'zh'
                                ? `Testnet：校验、Autopilot 与平仓全部走${testnetVenueLabel(currentExchangeType, 'zh')}，需使用该环境单独申请的 API Key，不动真钱。`
                                : `Testnet: checks, Autopilot and closes all use ${testnetVenueLabel(currentExchangeType, 'en')} — use API keys created there; no real funds.`
                              : language === 'zh'
                                ? 'Mainnet：校验与交易均走正式环境，使用真实资金。'
                                : 'Mainnet: verification and trading use production endpoints with real funds.'}
                        </div>
                      </div>
                      <div className="flex rounded-lg overflow-hidden border border-[var(--panel-border)]">
                        <button
                          type="button"
                          onClick={() => setTestnet(false)}
                          className="px-3 py-2 text-xs font-semibold"
                          style={{
                            background: !testnet ? 'var(--binance-green)' : 'var(--background)',
                            color: !testnet ? '#fff' : 'var(--text-tertiary)',
                          }}
                        >
                          Mainnet
                        </button>
                        <button
                          type="button"
                          onClick={() => setTestnet(true)}
                          className="px-3 py-2 text-xs font-semibold"
                          style={{
                            background: testnet ? 'var(--binance-red)' : 'var(--background)',
                            color: testnet ? '#fff' : 'var(--text-tertiary)',
                          }}
                        >
                          Testnet
                        </button>
                      </div>
                    </div>
                  </div>
                )}

              {(currentExchangeType === 'aster' ||
                currentExchangeType === 'lighter') && (
                <WalletBindSteps
                  exchangeType={currentExchangeType}
                  language={language}
                />
              )}

              {currentExchangeType === 'paper' && (
                <div className="space-y-3">
                  <p className="text-sm" style={{ color: 'var(--text-primary)' }}>
                    {language === 'zh'
                      ? '模拟账户不需要交易所 API Key。成交使用 Binance 公开合约价格，订单只记在本机，不会发到交易所。'
                      : language === 'id'
                        ? 'Akun simulasi tidak memerlukan API key bursa. Pengisian memakai harga futures publik Binance, dan order hanya dicatat di Strand.'
                        : 'A paper account needs no exchange API key. Fills use public Binance futures prices, and orders stay inside Strand.'}
                  </p>
                  <label
                    className="flex items-center gap-2 text-sm font-semibold"
                    style={{ color: 'var(--text-primary)' }}
                  >
                    {language === 'zh'
                      ? '起始资金 (USDT)'
                      : language === 'id'
                        ? 'Saldo awal (USDT)'
                        : 'Starting balance (USDT)'}
                  </label>
                  <input
                    type="number"
                    min={1}
                    step="1"
                    value={paperBalance}
                    onChange={(e) => setPaperBalance(e.target.value)}
                    className="w-full px-4 py-3 rounded-xl text-base"
                    style={{
                      background: 'var(--background)',
                      border: '1px solid var(--panel-border)',
                      color: 'var(--text-primary)',
                    }}
                  />
                  <p className="text-xs" style={{ color: 'var(--text-tertiary)' }}>
                    {language === 'zh'
                      ? 'AI 策略仍需要你自己的模型 Key；网格策略只需这个模拟账户。模拟账户会出现在 Mainnet 和 Testnet 两个视图里。'
                      : language === 'id'
                        ? 'Strategi AI tetap membutuhkan kunci model Anda; strategi grid cukup dengan akun simulasi ini. Akun simulasi tampil di tampilan Mainnet dan Testnet.'
                        : 'AI strategies still need your own model key; grid strategies can run on this paper account alone. The paper account appears in both Mainnet and Testnet views.'}
                  </p>
                </div>
              )}

              {/* CEX Fields */}
              {(currentExchangeType === 'binance' ||
                currentExchangeType === 'bybit' ||
                currentExchangeType === 'okx' ||
                currentExchangeType === 'bitget' ||
                currentExchangeType === 'gate' ||
                currentExchangeType === 'kucoin' ||
                currentExchangeType === 'indodax') && (
                <>
                  {currentExchangeType === 'binance' && (
                    <div
                      className="p-4 rounded-xl cursor-pointer transition-colors"
                      style={{
                        background: 'color-mix(in srgb, var(--strand-accent) 8%, transparent)',
                        border: '1px solid color-mix(in srgb, var(--strand-accent) 20%, transparent)',
                      }}
                      onClick={() => setShowBinanceGuide(!showBinanceGuide)}
                    >
                      <div className="flex items-center justify-between">
                        <div className="flex items-center gap-2">
                          <span style={{ color: 'var(--strand-accent)' }}>ℹ️</span>
                          <span
                            className="text-sm font-medium"
                            style={{ color: 'var(--text-primary)' }}
                          >
                            {t('exchangeConfig.useBinanceFuturesApi', language)}
                          </span>
                        </div>
                        <span style={{ color: 'var(--text-tertiary)' }}>
                          {showBinanceGuide ? '▲' : '▼'}
                        </span>
                      </div>
                      {showBinanceGuide && (
                        <div
                          className="mt-3 pt-3 text-sm"
                          style={{
                            borderTop: '1px solid color-mix(in srgb, var(--strand-accent) 20%, transparent)',
                            color: 'var(--text-primary)',
                          }}
                        >
                          <a
                            href="https://www.binance.com/en/support/faq/how-to-create-api-keys-on-binance-360002502072"
                            target="_blank"
                            rel="noopener noreferrer"
                            className="inline-flex items-center gap-1 hover:underline"
                            style={{ color: 'var(--strand-accent)' }}
                            onClick={(e) => e.stopPropagation()}
                          >
                            {t('exchangeConfig.viewTutorial', language)}{' '}
                            <ExternalLink className="w-3 h-3" />
                          </a>
                        </div>
                      )}
                    </div>
                  )}

                  {editingExchangeId && selectedExchange && (
                    <div
                      className="p-3 rounded-xl text-xs"
                      style={{
                        background: 'var(--binance-green-bg)',
                        border: '1px solid var(--binance-green-border)',
                        color: 'var(--binance-green)',
                      }}
                    >
                      Saved credential status: API Key{' '}
                      {selectedExchange.has_api_key
                        ? 'configured'
                        : 'not configured'}
                      {' · '}
                      Secret{' '}
                      {selectedExchange.has_secret_key
                        ? 'configured'
                        : 'not configured'}
                      {currentExchangeType === 'okx' ||
                      currentExchangeType === 'bitget' ||
                      currentExchangeType === 'kucoin'
                        ? ` · Passphrase ${selectedExchange.has_passphrase ? 'configured' : 'not configured'}`
                        : ''}
                    </div>
                  )}

                  <div className="space-y-2">
                    <label
                      className="flex items-center gap-2 text-sm font-semibold"
                      style={{ color: 'var(--text-primary)' }}
                    >
                      <Key className="w-4 h-4" style={{ color: 'var(--strand-accent)' }} />
                      {t('apiKey', language)}
                    </label>
                    <input
                      type="password"
                      value={apiKey}
                      onChange={(e) => setApiKey(e.target.value)}
                      placeholder={
                        editingExchangeId && selectedExchange?.has_api_key
                          ? 'Saved. Re-enter to replace.'
                          : t('enterAPIKey', language)
                      }
                      className="w-full px-4 py-3 rounded-xl"
                      style={{
                        background: 'var(--background)',
                        border: '1px solid var(--panel-border)',
                        color: 'var(--text-primary)',
                      }}
                      required
                    />
                  </div>

                  <div className="space-y-2">
                    <label
                      className="flex items-center gap-2 text-sm font-semibold"
                      style={{ color: 'var(--text-primary)' }}
                    >
                      <Shield
                        className="w-4 h-4"
                        style={{ color: 'var(--strand-accent)' }}
                      />
                      {t('secretKey', language)}
                    </label>
                    <input
                      type="password"
                      value={secretKey}
                      onChange={(e) => setSecretKey(e.target.value)}
                      placeholder={
                        editingExchangeId && selectedExchange?.has_secret_key
                          ? 'Saved. Re-enter to replace.'
                          : t('enterSecretKey', language)
                      }
                      className="w-full px-4 py-3 rounded-xl"
                      style={{
                        background: 'var(--background)',
                        border: '1px solid var(--panel-border)',
                        color: 'var(--text-primary)',
                      }}
                      required
                    />
                  </div>

                  {(currentExchangeType === 'okx' ||
                    currentExchangeType === 'bitget' ||
                    currentExchangeType === 'kucoin') && (
                    <div className="space-y-2">
                      <label
                        className="flex items-center gap-2 text-sm font-semibold"
                        style={{ color: 'var(--text-primary)' }}
                      >
                        <Key className="w-4 h-4" style={{ color: 'var(--strand-accent)' }} />
                        {t('passphrase', language)}
                      </label>
                      <input
                        type="password"
                        value={passphrase}
                        onChange={(e) => setPassphrase(e.target.value)}
                        placeholder={
                          editingExchangeId && selectedExchange?.has_passphrase
                            ? 'Saved. Re-enter to replace.'
                            : t('enterPassphrase', language)
                        }
                        className="w-full px-4 py-3 rounded-xl"
                        style={{
                          background: 'var(--background)',
                          border: '1px solid var(--panel-border)',
                          color: 'var(--text-primary)',
                        }}
                        required
                      />
                    </div>
                  )}

                  {needsWhitelistIP && (
                    <IpAllowlistChecklist
                      language={language}
                      serverIP={serverIP?.public_ip}
                      loading={loadingIP}
                      exchangeType={currentExchangeType}
                      retestLabel={
                        language === 'zh'
                          ? '点击「保存配置」：会先自动测试连接，通过后才保存。'
                          : 'Click Save: the connection test runs first and saves only on success.'
                      }
                    />
                  )}
                </>
              )}

              {/* Aster Fields */}
              {currentExchangeType === 'aster' && (
                <>
                  <div
                    className="p-4 rounded-xl"
                    style={{
                      background: 'color-mix(in srgb, var(--strand-accent) 10%, transparent)',
                      border: '1px solid color-mix(in srgb, var(--strand-accent) 30%, transparent)',
                    }}
                  >
                    <div className="flex items-start gap-2">
                      <span style={{ fontSize: '16px' }}>🔐</span>
                      <div>
                        <div
                          className="text-sm font-semibold mb-1"
                          style={{ color: 'var(--strand-accent)' }}
                        >
                          {t('asterApiProTitle', language)}
                        </div>
                        <div className="text-xs" style={{ color: 'var(--text-tertiary)' }}>
                          {t('asterApiProDesc', language)}
                        </div>
                      </div>
                    </div>
                  </div>
                  <div className="space-y-2">
                    <label
                      className="flex items-center gap-2 text-sm font-semibold"
                      style={{ color: 'var(--text-primary)' }}
                    >
                      {t('asterUserLabel', language)}
                      <Tooltip content={t('asterUserDesc', language)}>
                        <HelpCircle
                          className="w-4 h-4 cursor-help"
                          style={{ color: 'var(--strand-accent)' }}
                        />
                      </Tooltip>
                    </label>
                    <input
                      type="text"
                      value={asterUser}
                      onChange={(e) => setAsterUser(e.target.value)}
                      placeholder={t('enterAsterUser', language)}
                      className="w-full px-4 py-3 rounded-xl font-mono"
                      style={walletInputStyle(walletErrors.user)}
                      aria-invalid={Boolean(walletErrors.user)}
                      spellCheck={false}
                      autoComplete="off"
                      required
                    />
                    <FieldError message={walletErrors.user} />
                  </div>
                  <div className="space-y-2">
                    <label
                      className="flex items-center gap-2 text-sm font-semibold"
                      style={{ color: 'var(--text-primary)' }}
                    >
                      {t('asterSignerLabel', language)}
                      <Tooltip content={t('asterSignerDesc', language)}>
                        <HelpCircle
                          className="w-4 h-4 cursor-help"
                          style={{ color: 'var(--strand-accent)' }}
                        />
                      </Tooltip>
                    </label>
                    <input
                      type="text"
                      value={asterSigner}
                      onChange={(e) => setAsterSigner(e.target.value)}
                      placeholder={t('enterAsterSigner', language)}
                      className="w-full px-4 py-3 rounded-xl font-mono"
                      style={walletInputStyle(walletErrors.signer)}
                      aria-invalid={Boolean(walletErrors.signer)}
                      spellCheck={false}
                      autoComplete="off"
                      required
                    />
                    <FieldError message={walletErrors.signer} />
                  </div>
                  <div className="space-y-2">
                    <label
                      className="flex items-center gap-2 text-sm font-semibold"
                      style={{ color: 'var(--text-primary)' }}
                    >
                      {t('asterPrivateKeyLabel', language)}
                      <Tooltip content={t('asterPrivateKeyDesc', language)}>
                        <HelpCircle
                          className="w-4 h-4 cursor-help"
                          style={{ color: 'var(--strand-accent)' }}
                        />
                      </Tooltip>
                    </label>
                    <input
                      type="password"
                      value={asterPrivateKey}
                      onChange={(e) => setAsterPrivateKey(e.target.value)}
                      placeholder={
                        editingExchangeId && selectedExchange?.has_aster_private_key
                          ? language === 'zh'
                            ? '已保存。修改配置需重新填写私钥'
                            : 'Saved. Re-enter to update this account.'
                          : t('enterAsterPrivateKey', language)
                      }
                      className="w-full px-4 py-3 rounded-xl font-mono"
                      style={walletInputStyle(walletErrors.privateKey)}
                      aria-invalid={Boolean(walletErrors.privateKey)}
                      autoComplete="off"
                      required
                    />
                    <FieldError message={walletErrors.privateKey} />
                  </div>
                </>
              )}

              {/* Hyperliquid Wallet Authorization */}
              {currentExchangeType === 'hyperliquid' && (
                <div className="space-y-4">
                  <div
                    className="p-4 rounded-xl"
                    style={{
                      background: 'color-mix(in srgb, var(--strand-accent) 10%, transparent)',
                      border: '1px solid color-mix(in srgb, var(--strand-accent) 30%, transparent)',
                    }}
                  >
                    <div className="flex items-start gap-2">
                      <span style={{ fontSize: '16px' }}>🔐</span>
                      <div>
                        <div
                          className="text-sm font-semibold mb-1"
                          style={{ color: 'var(--strand-accent)' }}
                        >
                          {language === 'zh'
                            ? 'Hyperliquid 需要钱包授权'
                            : 'Hyperliquid requires wallet authorization'}
                        </div>
                        <div
                          className="text-xs leading-5"
                          style={{ color: 'var(--text-tertiary)' }}
                        >
                          {language === 'zh'
                            ? '不支持手动填私钥/API Key。请用 MetaMask、Rabby、OKX、Coinbase Wallet 等 EVM 钱包连接，授权 Agent 并批准 builder fee。'
                            : 'Manual private-key/API-key entry is disabled. Use MetaMask, Rabby, OKX, Coinbase Wallet or another EVM wallet to connect, authorize the agent, and approve the builder fee.'}
                        </div>
                      </div>
                    </div>
                  </div>
                  <div className="flex justify-start">
                    <HyperliquidWalletConnect
                      language={language}
                      isLoggedIn={Boolean(user)}
                      variant="inline"
                    />
                  </div>
                  {selectedExchange?.hyperliquidWalletAddr && (
                    <HyperliquidFundsPanel
                      language={language}
                      walletAddress={selectedExchange.hyperliquidWalletAddr}
                      unifiedAccount={
                        selectedExchange.hyperliquidUnifiedAccount ?? true
                      }
                    />
                  )}
                </div>
              )}

              {/* Lighter Fields */}
              {currentExchangeType === 'lighter' && (
                <>
                  <div
                    className="p-4 rounded-xl"
                    style={{
                      background: 'color-mix(in srgb, var(--strand-accent) 10%, transparent)',
                      border: '1px solid color-mix(in srgb, var(--strand-accent) 30%, transparent)',
                    }}
                  >
                    <div className="flex items-start gap-2">
                      <span style={{ fontSize: '16px' }}>🔐</span>
                      <div>
                        <div
                          className="text-sm font-semibold mb-1"
                          style={{ color: 'var(--strand-accent)' }}
                        >
                          {t('exchangeConfig.lighterApiKeySetup', language)}
                        </div>
                        <div className="text-xs" style={{ color: 'var(--text-tertiary)' }}>
                          {t('exchangeConfig.lighterApiKeyDesc', language)}
                        </div>
                      </div>
                    </div>
                  </div>
                  <div className="space-y-2">
                    <label
                      className="text-sm font-semibold"
                      style={{ color: 'var(--text-primary)' }}
                    >
                      {t('lighterWalletAddress', language)} *
                    </label>
                    <input
                      type="text"
                      value={lighterWalletAddr}
                      onChange={(e) => setLighterWalletAddr(e.target.value)}
                      placeholder={t('enterLighterWalletAddress', language)}
                      className="w-full px-4 py-3 rounded-xl font-mono"
                      style={walletInputStyle(walletErrors.walletAddr)}
                      aria-invalid={Boolean(walletErrors.walletAddr)}
                      spellCheck={false}
                      autoComplete="off"
                      required
                    />
                    <FieldError message={walletErrors.walletAddr} />
                  </div>
                  <div className="space-y-2">
                    <label
                      className="flex items-center gap-2 text-sm font-semibold"
                      style={{ color: 'var(--text-primary)' }}
                    >
                      {t('lighterApiKeyPrivateKey', language)} *
                      <button
                        type="button"
                        onClick={() => setSecureInputTarget('lighter')}
                        className="text-xs underline"
                        style={{ color: 'var(--strand-accent)' }}
                      >
                        {t('secureInputButton', language)}
                      </button>
                    </label>
                    <input
                      type="password"
                      value={lighterApiKeyPrivateKey}
                      onChange={(e) =>
                        setLighterApiKeyPrivateKey(e.target.value)
                      }
                      placeholder={
                        editingExchangeId &&
                        selectedExchange?.has_lighter_api_key_private_key
                          ? language === 'zh'
                            ? '已保存。修改配置需重新填写私钥'
                            : 'Saved. Re-enter to update this account.'
                          : t('enterLighterApiKeyPrivateKey', language)
                      }
                      className="w-full px-4 py-3 rounded-xl font-mono"
                      style={walletInputStyle(walletErrors.apiKeyPrivateKey)}
                      aria-invalid={Boolean(walletErrors.apiKeyPrivateKey)}
                      autoComplete="off"
                      required
                    />
                    <FieldError message={walletErrors.apiKeyPrivateKey} />
                  </div>
                  <div className="space-y-2">
                    <label
                      className="flex items-center gap-2 text-sm font-semibold"
                      style={{ color: 'var(--text-primary)' }}
                    >
                      {t('exchangeConfig.apiKeyIndex', language)}
                      <Tooltip
                        content={t(
                          'exchangeConfig.apiKeyIndexTooltip',
                          language
                        )}
                      >
                        <HelpCircle
                          className="w-4 h-4 cursor-help"
                          style={{ color: 'var(--strand-accent)' }}
                        />
                      </Tooltip>
                    </label>
                    <input
                      type="number"
                      min={0}
                      max={255}
                      value={lighterApiKeyIndex}
                      onChange={(e) =>
                        setLighterApiKeyIndex(parseInt(e.target.value) || 0)
                      }
                      className="w-full px-4 py-3 rounded-xl"
                      style={walletInputStyle(walletErrors.apiKeyIndex)}
                      aria-invalid={Boolean(walletErrors.apiKeyIndex)}
                    />
                    <FieldError message={walletErrors.apiKeyIndex} />
                  </div>
                </>
              )}

              {/* Buttons */}
              <div className="flex gap-3 pt-4">
                <button
                  type="button"
                  onClick={handleBack}
                  className="flex-1 px-4 py-3 rounded-xl text-sm font-semibold transition-all hover:bg-strand-text/5"
                  style={{ background: 'var(--panel-bg-hover)', color: 'var(--text-tertiary)' }}
                >
                  {currentExchangeType === 'hyperliquid'
                    ? t('closeGuide', language)
                    : editingExchangeId
                      ? t('cancel', language)
                      : t('exchangeConfig.back', language)}
                </button>
                {currentExchangeType !== 'hyperliquid' && (
                  <button
                    type="submit"
                    disabled={
                      isSaving ||
                      !accountName.trim() ||
                      walletBlocked ||
                      walletTestnetBlocked
                    }
                    className="flex-1 flex items-center justify-center gap-2 px-4 py-3 rounded-xl text-sm font-bold transition-all hover:scale-[1.02] disabled:opacity-50 disabled:cursor-not-allowed"
                    style={{ background: 'var(--strand-accent)', color: '#fff' }}
                  >
                    {isSaving
                      ? savePhase === 'testing'
                        ? t('modelConfig.testingConnection', language)
                        : t('saving', language)
                      : (
                          <>
                            {t('saveConfig', language)}{' '}
                            <ArrowRight className="w-4 h-4" />
                          </>
                        )}
                  </button>
                )}
              </div>
              {saveError ? (
                <p
                  role="alert"
                  className="mt-2 whitespace-pre-line rounded-lg border border-strand-danger/30 bg-strand-danger/10 px-3 py-2 text-sm text-strand-danger"
                >
                  {saveError}
                </p>
              ) : null}
            </form>
          )}
        </div>
      </>
  )

  return (
    <>
      {embedded ? (
        <div className="w-full" style={{ background: 'var(--panel-bg)' }}>
          {panel}
        </div>
      ) : (
        <div
          className="fixed inset-0 z-[80] overflow-y-auto"
          style={{
            background:
              'color-mix(in srgb, var(--background, #0b1220) 45%, transparent)',
            backdropFilter: 'blur(6px)',
          }}
          onClick={(e) => {
            if (e.target === e.currentTarget) onClose()
          }}
        >
          <div className="min-h-full flex items-start justify-center px-4 py-6 sm:py-10">
            <div
              role="dialog"
              aria-modal="true"
              className="rounded-2xl w-full max-w-2xl relative shadow-2xl border border-strand-border/40 overflow-hidden"
              style={{ background: 'var(--panel-bg)' }}
              onClick={(e) => e.stopPropagation()}
            >
              {panel}
            </div>
          </div>
        </div>
      )}

      {showGuide && (
        <div
          className="fixed inset-0 bg-black/75 flex items-start justify-center z-[90] p-4 overflow-y-auto"
          onClick={() => setShowGuide(false)}
        >
          <div
            className="rounded-2xl p-6 w-full max-w-4xl my-6"
            style={{ background: 'var(--panel-bg)' }}
            onClick={(e) => e.stopPropagation()}
          >
            <div className="flex items-center justify-between mb-4">
              <h3
                className="text-xl font-bold flex items-center gap-2"
                style={{ color: 'var(--text-primary)' }}
              >
                <BookOpen
                  className="w-6 h-6"
                  style={{ color: 'var(--strand-accent)' }}
                />
                {t('binanceSetupGuide', language)}
              </h3>
              <button
                onClick={() => setShowGuide(false)}
                className="px-4 py-2 rounded-lg text-sm font-semibold"
                style={{
                  background: 'var(--panel-bg-hover)',
                  color: 'var(--text-tertiary)',
                }}
              >
                {t('closeGuide', language)}
              </button>
            </div>
            <div className="overflow-y-auto max-h-[80vh]">
              <img
                src="/images/guide.png"
                alt={t('binanceSetupGuide', language)}
                className="w-full h-auto rounded-lg"
              />
            </div>
          </div>
        </div>
      )}

      <TwoStageKeyModal
        isOpen={secureInputTarget !== null}
        language={language}
        contextLabel={secureInputContextLabel}
        expectedLength={64}
        onCancel={() => setSecureInputTarget(null)}
        onComplete={handleSecureInputComplete}
      />
    </>
  )
}
