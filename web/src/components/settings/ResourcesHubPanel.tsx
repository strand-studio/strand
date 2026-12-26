import { useCallback, useEffect, useState } from 'react'
import { useSearchParams } from 'react-router'
import { toast } from 'sonner'
import {
  Activity,
  Building2,
  ChevronDown,
  ChevronUp,
  Cpu,
  MessageSquare,
  Pencil,
  Plus,
  RefreshCw,
  Terminal,
  Wallet,
} from 'lucide-react'
import { useLanguage } from '../../contexts/LanguageContext'
import { useNetwork } from '../../contexts/NetworkContext'
import { t, type Language } from '../../i18n/translations'
import { api } from '../../lib/api'
import { exchangeOnNetwork } from '../../lib/marketNetwork'
import {
  resourcesApi,
  type ResourceDefaults,
  type ResourcesOverview,
  type ResourcesUsage,
} from '../../lib/api/resources'
import {
  getPreferredModelId,
  setPreferredModelId,
} from '../../lib/preferredModel'
import type { AIModel, Exchange } from '../../types'
import { ExchangeConfigModal } from '../trader/ExchangeConfigModal'
import { ModelConfigModal } from '../trader/ModelConfigModal'
import { AgentConfigPanel } from './AgentConfigPanel'
import { PlatformConfigFlow } from './PlatformConfigFlow'
import { ResourceDetailPanel } from './ResourceDetailPanel'
import { SettingEditRow } from './SettingEditRow'
import {
  BindingRuleBadge,
  BindingRuleText,
  ResourceFlowShell,
  type FlowStep,
} from './ResourceFlow'

type Kind = 'model' | 'agent' | 'platform' | 'exchange'

function healthDot(row: {
  tested?: boolean
  last_test_ok?: boolean
}): { label: string; className: string } {
  if (!row.tested) {
    return {
      label: '—',
      className: 'bg-strand-bg-deeper text-strand-text-muted',
    }
  }
  if (row.last_test_ok) {
    return {
      label: 'OK',
      className: 'bg-strand-success/10 text-strand-success',
    }
  }
  return { label: 'FAIL', className: 'bg-red-500/10 text-red-500' }
}

export function ResourcesHubPanel({ query = '' }: { query?: string }) {
  const q = query.trim().toLowerCase()
  const matches = (value: unknown) =>
    !q || String(value || '').toLowerCase().includes(q)
  const { language } = useLanguage()
  const { isTestnet } = useNetwork()
  const [searchParams, setSearchParams] = useSearchParams()
  const [loading, setLoading] = useState(true)
  const [testingKey, setTestingKey] = useState<string | null>(null)
  const [overview, setOverview] = useState<ResourcesOverview | null>(null)
  const [defaults, setDefaults] = useState<ResourceDefaults>({
    default_model_id: '',
    default_agent_id: '',
    default_exchange_id: '',
    alert_platform_ids: [],
  })
  const [savingDefaults, setSavingDefaults] = useState(false)
  const [editingDefaults, setEditingDefaults] = useState(false)
  const [defaultsDraft, setDefaultsDraft] = useState<ResourceDefaults | null>(
    null
  )

  const [configuredModels, setConfiguredModels] = useState<AIModel[]>([])
  const [supportedModels, setSupportedModels] = useState<AIModel[]>([])
  const [exchanges, setExchanges] = useState<Exchange[]>([])
  const [permissionRows, setPermissionRows] = useState<
    Array<{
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
  >([])
  const [permissionLoading, setPermissionLoading] = useState(false)
  const [showModelModal, setShowModelModal] = useState(false)
  const [editingModel, setEditingModel] = useState<string | null>(null)
  const [initialModelId, setInitialModelId] = useState<string | null>(null)
  const [showExchangeModal, setShowExchangeModal] = useState(false)
  const [editingExchange, setEditingExchange] = useState<string | null>(null)
  const [initialExchangeType, setInitialExchangeType] = useState<string | null>(
    null
  )
  const [showAgentConfig, setShowAgentConfig] = useState(false)
  const [editingAgent, setEditingAgent] = useState<string | null>(null)
  const [showPlatformFlow, setShowPlatformFlow] = useState(false)
  const [editingPlatform, setEditingPlatform] = useState<string | null>(null)
  const [initialPlatformType, setInitialPlatformType] = useState<string | null>(
    null
  )
  const [flowStep, setFlowStep] = useState<FlowStep>(0)
  const [viewingKey, setViewingKey] = useState<string | null>(null)

  const refreshConfigs = useCallback(async () => {
    const [models, supported, exchangeConfigs] = await Promise.all([
      api.getModelConfigs(),
      api.getSupportedModels(),
      api.getExchangeConfigs(),
    ])
    setConfiguredModels(models)
    setSupportedModels(supported)
    setExchanges(exchangeConfigs)
  }, [])

  const refresh = useCallback(async (opts?: { quiet?: boolean }) => {
    const quiet = Boolean(opts?.quiet)
    if (!quiet) setLoading(true)
    try {
      const [data] = await Promise.all([
        resourcesApi.overview(),
        refreshConfigs(),
      ])
      setOverview(data)
      setPermissionLoading(true)
      try {
        const matrix = await api.getExchangePermissionMatrix()
        setPermissionRows(matrix.accounts || [])
      } catch {
        setPermissionRows([])
      } finally {
        setPermissionLoading(false)
      }
      setDefaults({
        default_model_id: data.defaults?.default_model_id || '',
        default_agent_id: data.defaults?.default_agent_id || '',
        default_exchange_id: data.defaults?.default_exchange_id || '',
        alert_platform_ids: data.defaults?.alert_platform_ids || [],
      })
    } catch (e) {
      toast.error(
        e instanceof Error ? e.message : t('resourcesLoadFailed', language)
      )
    } finally {
      if (!quiet) setLoading(false)
    }
  }, [language, refreshConfigs])

  useEffect(() => {
    void refresh()
  }, [refresh])

  // Deep-link: ?tab=resources&configure=model|exchange|agent|platform&id=&type=
  useEffect(() => {
    const configure = searchParams.get('configure')
    if (
      configure !== 'model' &&
      configure !== 'exchange' &&
      configure !== 'agent' &&
      configure !== 'platform'
    )
      return

    const id = searchParams.get('id')
    const type = searchParams.get('type')
    setShowModelModal(configure === 'model')
    setShowExchangeModal(configure === 'exchange')
    setShowAgentConfig(configure === 'agent')
    setShowPlatformFlow(configure === 'platform')
    setFlowStep(id || type ? 1 : 0)
    if (configure === 'model') {
      setEditingModel(id)
      setInitialModelId(id || type || null)
    } else if (configure === 'exchange') {
      setEditingExchange(id)
      setInitialExchangeType(id ? null : type)
    } else if (configure === 'agent') {
      setEditingAgent(id)
    } else {
      setEditingPlatform(id)
      setInitialPlatformType(id ? null : type)
    }

    const next = new URLSearchParams(searchParams)
    next.delete('configure')
    next.delete('id')
    next.delete('type')
    if (!next.get('tab')) next.set('tab', 'resources')
    setSearchParams(next, { replace: true })
  }, [searchParams, setSearchParams])

  const patchOverviewHealth = (
    kind: Kind,
    id: string,
    patch: {
      tested?: boolean
      last_test_ok?: boolean
      latency_ms?: number
      last_error?: string
    }
  ) => {
    setOverview((prev) => {
      if (!prev) return prev
      const listKey =
        kind === 'model'
          ? 'models'
          : kind === 'agent'
            ? 'agents'
            : kind === 'platform'
              ? 'platforms'
              : 'exchanges'
      const list = prev[listKey]
      const idx = list.findIndex((row) => row.id === id)
      if (idx < 0) return prev
      const nextList = list.slice()
      nextList[idx] = { ...nextList[idx], ...patch }
      return { ...prev, [listKey]: nextList }
    })
  }

  const runTest = async (kind: Kind, id: string) => {
    const key = `${kind}:${id}`
    setTestingKey(key)
    try {
      const result = await resourcesApi.test(kind, id)
      // Soft-update the row in place so list order does not reshuffle.
      patchOverviewHealth(kind, id, {
        tested: true,
        last_test_ok: result.ok,
        latency_ms: result.latency_ms,
        last_error: result.ok ? undefined : result.error || '',
      })
      if (result.ok) {
        const perm = result.permissions
        const extra = perm
          ? ` · read ${perm.can_read ? 'yes' : 'no'} · trade ${perm.can_trade || 'unknown'} · withdraw ${perm.can_withdraw || 'unknown'}`
          : ''
        toast.success(
          t('resourcesTestOk', language, {
            ms: String(result.latency_ms ?? 0),
          }) + extra
        )
        if (perm?.withdraw_risk) {
          toast.error(
            language === 'zh'
              ? '这个 API Key 可以提现，请在交易所关闭提现权限。'
              : 'This API key can withdraw. Disable withdrawal permission on the exchange.'
          )
        }
      } else {
        toast.error(result.error || t('resourcesTestFailed', language))
      }
    } catch (e) {
      toast.error(
        e instanceof Error ? e.message : t('resourcesTestFailed', language)
      )
    } finally {
      setTestingKey(null)
    }
  }

  const retestAll = async () => {
    if (!overview) return
    const jobs: Array<{ kind: Kind; id: string }> = [
      ...overview.models
        .filter((m) => m.enabled !== false)
        .map((m) => ({ kind: 'model' as const, id: m.id })),
      ...overview.exchanges
        .filter((e) => e.enabled !== false)
        .map((e) => ({ kind: 'exchange' as const, id: e.id })),
      ...overview.platforms
        .filter((p) => p.enabled !== false)
        .map((p) => ({ kind: 'platform' as const, id: p.id })),
      ...overview.agents
        .filter((a) => a.configured && a.enabled !== false)
        .map((a) => ({ kind: 'agent' as const, id: a.id })),
    ]
    for (const job of jobs) {
      await runTest(job.kind, job.id)
    }
  }

  const openDefaultsEditor = () => {
    setDefaultsDraft({ ...defaults, alert_platform_ids: [...(defaults.alert_platform_ids || [])] })
    setEditingDefaults(true)
  }

  const closeDefaultsEditor = () => {
    setEditingDefaults(false)
    setDefaultsDraft(null)
  }

  const saveDefaults = async () => {
    const payload = defaultsDraft || defaults
    setSavingDefaults(true)
    try {
      const next = await resourcesApi.saveDefaults(payload)
      setDefaults(next)
      if (next.default_model_id) {
        setPreferredModelId(next.default_model_id)
      }
      toast.success(t('resourcesDefaultsSaved', language))
      closeDefaultsEditor()
    } catch (e) {
      toast.error(
        e instanceof Error
          ? e.message
          : t('resourcesDefaultsSaveFailed', language)
      )
    } finally {
      setSavingDefaults(false)
    }
  }

  const toggleAlertPlatform = (id: string) => {
    setDefaultsDraft((d) => {
      const current = d || defaults
      const set = new Set(current.alert_platform_ids || [])
      if (set.has(id)) set.delete(id)
      else set.add(id)
      return { ...current, alert_platform_ids: Array.from(set) }
    })
  }

  const toggleAgentEnabled = async (id: string, enabled: boolean) => {
    try {
      await resourcesApi.setAgentEnabled(id, enabled)
      toast.success(
        enabled
          ? t('resourceFlow.agentEnabled', language)
          : t('resourceFlow.agentDisabled', language)
      )
      await refresh({ quiet: true })
    } catch (e) {
      toast.error(
        e instanceof Error ? e.message : t('messagingSaveFailed', language)
      )
    }
  }

  const showOnly = (kind: Kind, step: FlowStep) => {
    setShowModelModal(kind === 'model')
    setShowExchangeModal(kind === 'exchange')
    setShowAgentConfig(kind === 'agent')
    setShowPlatformFlow(kind === 'platform')
    setFlowStep(step)
    setViewingKey(null)
  }

  const openAddModel = () => {
    setEditingModel(null)
    setInitialModelId(null)
    showOnly('model', 0)
  }

  const openEditModel = (id: string) => {
    setEditingModel(id)
    setInitialModelId(null)
    showOnly('model', 1)
  }

  const openAddExchange = () => {
    setEditingExchange(null)
    setInitialExchangeType(null)
    showOnly('exchange', 0)
  }

  const openEditExchange = (id: string) => {
    setEditingExchange(id)
    setInitialExchangeType(null)
    showOnly('exchange', 1)
  }

  const openAgentConfig = (id?: string | null) => {
    setEditingAgent(id || null)
    showOnly('agent', id ? 1 : 0)
  }

  const openPlatformFlow = (id?: string | null) => {
    setEditingPlatform(id || null)
    setInitialPlatformType(null)
    showOnly('platform', id ? 1 : 0)
  }

  const closeConfigPages = () => {
    setShowModelModal(false)
    setShowExchangeModal(false)
    setShowAgentConfig(false)
    setShowPlatformFlow(false)
    setEditingModel(null)
    setInitialModelId(null)
    setEditingExchange(null)
    setInitialExchangeType(null)
    setEditingAgent(null)
    setEditingPlatform(null)
    setInitialPlatformType(null)
  }

  const handleSaveModel = async (
    modelId: string,
    apiKey: string,
    customApiUrl?: string,
    customModelName?: string
  ) => {
    try {
      const existingModel = configuredModels.find(
        (m) =>
          m.id === modelId ||
          m.provider === modelId ||
          (modelId && m.provider === modelId)
      )
      const modelTemplate = supportedModels.find(
        (m) => m.id === modelId || m.provider === modelId
      )
      const modelToUpdate = existingModel || modelTemplate
      if (!modelToUpdate) {
        throw new Error(t('settingsModelNotFound', language))
      }

      let updatedModels: AIModel[]
      if (existingModel) {
        updatedModels = configuredModels.map((m) =>
          m.id === existingModel.id
            ? {
                ...m,
                apiKey: apiKey || m.apiKey || '',
                customApiUrl: customApiUrl || m.customApiUrl || '',
                customModelName: customModelName || m.customModelName || '',
                enabled: true,
              }
            : m
        )
      } else {
        updatedModels = [
          ...configuredModels,
          {
            ...modelToUpdate,
            id: modelToUpdate.id || modelToUpdate.provider || modelId,
            provider: modelToUpdate.provider || modelId,
            apiKey,
            customApiUrl: customApiUrl || '',
            customModelName: customModelName || '',
            enabled: true,
          },
        ]
      }

      await api.updateModelConfigs({
        models: Object.fromEntries(
          updatedModels.map((m) => [
            m.id || m.provider,
            {
              enabled: m.enabled,
              api_key: m.apiKey || '',
              custom_api_url: m.customApiUrl || '',
              custom_model_name: m.customModelName || '',
            },
          ])
        ),
      })
      // Confirm the row actually exists with a usable key before claiming success.
      await refresh()
      const savedId = modelToUpdate.id || modelToUpdate.provider || modelId
      const saved = (
        await api.getModelConfigs().catch(() => [] as AIModel[])
      ).find(
        (m) =>
          m.id === savedId ||
          m.provider === savedId ||
          m.provider === modelToUpdate.provider
      )
      if (!saved || (!saved.has_api_key && !saved.apiKey && apiKey)) {
        throw new Error(t('settingsModelSaveFailed', language))
      }
      toast.success(t('settingsModelSaved', language))
      setShowModelModal(false)
      setEditingModel(null)
      setInitialModelId(null)
    } catch (error) {
      // Surface via ModelConfigModal (toast + inline). Avoid duplicate toasts.
      throw error instanceof Error
        ? error
        : new Error(t('settingsModelSaveFailed', language))
    }
  }

  const handleDeleteModel = async (modelId: string) => {
    try {
      await api.deleteModel(modelId)
      toast.success(t('settingsModelRemoved', language))
      setShowModelModal(false)
      setEditingModel(null)
      await refresh()
    } catch {
      toast.error(t('settingsModelRemoveFailed', language))
    }
  }

  const handleSaveExchange = async (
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
  ) => {
    try {
      if (exchangeId) {
        await api.updateExchangeConfigsEncrypted({
          exchanges: {
            [exchangeId]: {
              enabled: true,
              api_key: apiKey || '',
              secret_key: secretKey || '',
              passphrase: passphrase || '',
              testnet: testnet || false,
              hyperliquid_wallet_addr: hyperliquidWalletAddr || '',
              hyperliquid_unified_account: exchangeType === 'hyperliquid',
              aster_user: asterUser || '',
              aster_signer: asterSigner || '',
              aster_private_key: asterPrivateKey || '',
              lighter_wallet_addr: lighterWalletAddr || '',
              lighter_private_key: lighterPrivateKey || '',
              lighter_api_key_private_key: lighterApiKeyPrivateKey || '',
              lighter_api_key_index: lighterApiKeyIndex || 0,
              paper_balance: paperBalance,
            },
          },
        })
        toast.success(t('settingsExchangeUpdated', language))
      } else {
        await api.createExchangeEncrypted({
          exchange_type: exchangeType,
          account_name: accountName,
          enabled: true,
          api_key: apiKey || '',
          secret_key: secretKey || '',
          passphrase: passphrase || '',
          testnet: testnet || false,
          hyperliquid_wallet_addr: hyperliquidWalletAddr || '',
          hyperliquid_unified_account: exchangeType === 'hyperliquid',
          aster_user: asterUser || '',
          aster_signer: asterSigner || '',
          aster_private_key: asterPrivateKey || '',
          lighter_wallet_addr: lighterWalletAddr || '',
          lighter_private_key: lighterPrivateKey || '',
          lighter_api_key_private_key: lighterApiKeyPrivateKey || '',
          lighter_api_key_index: lighterApiKeyIndex || 0,
          paper_balance: paperBalance,
        })
        toast.success(t('settingsExchangeCreated', language))
      }
      setShowExchangeModal(false)
      setEditingExchange(null)
      setInitialExchangeType(null)
      await refresh()
    } catch (error) {
      toast.error(
        error instanceof Error && error.message
          ? error.message
          : t('settingsExchangeSaveFailed', language)
      )
      throw error instanceof Error
        ? error
        : new Error(t('settingsExchangeSaveFailed', language))
    }
  }

  const handleDeleteExchange = async (exchangeId: string) => {
    try {
      await api.deleteExchange(exchangeId)
      toast.success(t('settingsExchangeDeleted', language))
      setShowExchangeModal(false)
      setEditingExchange(null)
      await refresh()
    } catch {
      toast.error(t('settingsExchangeDeleteFailed', language))
    }
  }

  if (loading && !overview) {
    return (
      <p className="text-sm text-strand-text-muted">{t('loading', language)}</p>
    )
  }

  const preferredLocal = getPreferredModelId()

  if (showModelModal) {
    return (
      <ResourceFlowShell
        kind="model"
        mode={editingModel ? 'edit' : 'add'}
        step={flowStep}
        onBack={closeConfigPages}
      >
        <ModelConfigModal
          key={editingModel || initialModelId || 'add-model'}
          embedded
          allModels={supportedModels}
          configuredModels={configuredModels}
          editingModelId={editingModel}
          initialModelId={initialModelId}
          onSave={handleSaveModel}
          onDelete={handleDeleteModel}
          onClose={closeConfigPages}
          onStepChange={setFlowStep}
          language={language}
        />
      </ResourceFlowShell>
    )
  }

  if (showExchangeModal) {
    return (
      <ResourceFlowShell
        kind="exchange"
        mode={editingExchange ? 'edit' : 'add'}
        step={flowStep}
        onBack={closeConfigPages}
      >
        <ExchangeConfigModal
          embedded
          allExchanges={exchanges}
          editingExchangeId={editingExchange}
          initialExchangeType={initialExchangeType}
          onSave={handleSaveExchange}
          onDelete={handleDeleteExchange}
          onClose={closeConfigPages}
          onStepChange={setFlowStep}
          language={language}
        />
      </ResourceFlowShell>
    )
  }

  if (showAgentConfig) {
    return (
      <AgentConfigPanel
        agents={(overview?.agents || [])
          .filter((a) => a.enabled !== false)
          .map((a) => ({
            id: a.id,
            name: a.name,
            configured: a.configured,
            tested: a.tested,
            last_test_ok: a.last_test_ok,
          }))}
        initialAgentId={editingAgent}
        onBack={closeConfigPages}
        onSaved={async () => {
          await refresh()
          closeConfigPages()
        }}
      />
    )
  }

  if (showPlatformFlow) {
    const boundCountByType: Record<string, number> = {}
    for (const p of overview?.platforms || []) {
      const type = String(p.platform_type || '')
      if (type) boundCountByType[type] = (boundCountByType[type] || 0) + 1
    }
    return (
      <PlatformConfigFlow
        editingChannelId={editingPlatform}
        initialType={initialPlatformType}
        boundCountByType={boundCountByType}
        onBack={closeConfigPages}
        onDone={async () => {
          await refresh()
          closeConfigPages()
        }}
      />
    )
  }

  return (
    <div className="space-y-8">
      <div className="flex items-start justify-between gap-3">
        <div>
          <h3 className="text-sm font-semibold text-strand-text mb-1">
            {t('resourcesTitle', language)}
          </h3>
          <p className="text-xs text-strand-text-muted leading-relaxed">
            {t('resourcesDesc', language)}
          </p>
        </div>
        <div className="flex gap-2 shrink-0">
          <button
            type="button"
            onClick={() => void refresh()}
            className="p-1.5 rounded-lg border border-strand-border/50 text-strand-text-muted hover:text-strand-text"
            title="Refresh"
          >
            <RefreshCw size={14} />
          </button>
          <button
            type="button"
            onClick={() => void retestAll()}
            className="flex items-center gap-1 text-xs px-3 py-1.5 rounded-lg bg-strand-gold/10 text-strand-gold font-medium"
          >
            <Activity size={14} />
            {t('resourcesRetestAll', language)}
          </button>
        </div>
      </div>

      <ResourcesUsageStrip
        usage={overview?.usage}
        language={language}
        onBudgetSaved={() => void refresh({ quiet: true })}
      />

      <section className="space-y-3 border-t border-strand-border/40 pt-6">
        <SettingEditRow
          title={t('resourcesSceneDefaults', language)}
          value={[
            `${t('resourcesDefaultModel', language)}: ${
              (overview?.models || []).find((m) => m.id === defaults.default_model_id)
                ?.name || t('resourcesAuto', language)
            }`,
            `${t('resourcesDefaultAgent', language)}: ${
              (overview?.agents || []).find((a) => a.id === defaults.default_agent_id)
                ?.name || t('resourcesAuto', language)
            }`,
            `${t('resourcesDefaultExchange', language)}: ${
              (overview?.exchanges || []).find(
                (e) => e.id === defaults.default_exchange_id
              )?.account_name ||
              (overview?.exchanges || []).find(
                (e) => e.id === defaults.default_exchange_id
              )?.name ||
              t('resourcesAuto', language)
            }`,
          ].join(' · ')}
          hint={t('resourcesSceneHint', language)}
          actionLabel={t('settingsChange', language)}
          cancelLabel={t('cancel', language)}
          open={editingDefaults}
          onOpen={openDefaultsEditor}
          onClose={closeDefaultsEditor}
        >
          <div className="grid gap-3 sm:grid-cols-2">
            <label className="block text-xs text-strand-text-muted">
              {t('resourcesDefaultModel', language)}
              <select
                className="mt-1 w-full rounded-lg border border-strand-border/50 bg-strand-bg-lighter px-3 py-2 text-sm text-strand-text"
                value={(defaultsDraft || defaults).default_model_id}
                onChange={(e) =>
                  setDefaultsDraft((d) => ({
                    ...(d || defaults),
                    default_model_id: e.target.value,
                  }))
                }
              >
                <option value="">{t('resourcesAuto', language)}</option>
                {(overview?.models || [])
                  .filter((m) => m.enabled !== false)
                  .map((m) => (
                    <option key={m.id} value={m.id}>
                      {String(m.name || m.id)}
                      {m.last_test_ok === false && m.tested ? ' ✗' : ''}
                      {preferredLocal === m.id ? ' ★' : ''}
                    </option>
                  ))}
              </select>
            </label>
            <label className="block text-xs text-strand-text-muted">
              {t('resourcesDefaultAgent', language)}
              <select
                className="mt-1 w-full rounded-lg border border-strand-border/50 bg-strand-bg-lighter px-3 py-2 text-sm text-strand-text"
                value={(defaultsDraft || defaults).default_agent_id}
                onChange={(e) =>
                  setDefaultsDraft((d) => ({
                    ...(d || defaults),
                    default_agent_id: e.target.value,
                  }))
                }
              >
                <option value="">{t('resourcesAuto', language)}</option>
                {(overview?.agents || [])
                  .filter((a) => a.enabled !== false)
                  .map((a) => (
                    <option key={a.id} value={a.id}>
                      {a.name}
                      {a.configured ? ' · in use' : ''}
                    </option>
                  ))}
              </select>
            </label>
            <label className="block text-xs text-strand-text-muted sm:col-span-2">
              {t('resourcesDefaultExchange', language)}
              <select
                className="mt-1 w-full rounded-lg border border-strand-border/50 bg-strand-bg-lighter px-3 py-2 text-sm text-strand-text"
                value={(defaultsDraft || defaults).default_exchange_id}
                onChange={(e) =>
                  setDefaultsDraft((d) => ({
                    ...(d || defaults),
                    default_exchange_id: e.target.value,
                  }))
                }
              >
                <option value="">{t('resourcesAuto', language)}</option>
                {(overview?.exchanges || [])
                  .filter(
                    (e) =>
                      e.enabled !== false && exchangeOnNetwork(e, isTestnet)
                  )
                  .map((e) => (
                    <option key={e.id} value={e.id}>
                      {String(e.account_name || e.name || e.id)}
                      {e.last_test_ok === false && e.tested ? ' ✗' : ''}
                    </option>
                  ))}
              </select>
            </label>
          </div>

          <div className="space-y-2">
            <p className="text-xs font-medium text-strand-text-muted">
              {t('resourcesAlertPlatforms', language)}
            </p>
            <p className="text-[11px] text-strand-text-muted">
              {t('resourcesAlertHint', language)}
            </p>
            {(overview?.platforms || []).filter((p) => p.alerts_enabled)
              .length === 0 ? (
              <p className="text-xs text-strand-text-muted">
                {t('resourcesNoAlertPlatforms', language)}{' '}
                <a
                  href="#resource-platforms"
                  className="text-strand-gold hover:underline"
                >
                  {t('messagingTab', language)}
                </a>
              </p>
            ) : (
              <div className="flex flex-wrap gap-2">
                {(overview?.platforms || [])
                  .filter((p) => p.alerts_enabled && p.enabled !== false)
                  .map((p) => {
                    const on = (
                      (defaultsDraft || defaults).alert_platform_ids || []
                    ).includes(p.id)
                    return (
                      <button
                        key={p.id}
                        type="button"
                        onClick={() => toggleAlertPlatform(p.id)}
                        className={`text-xs px-2.5 py-1 rounded-lg border transition-colors ${
                          on
                            ? 'border-strand-gold bg-strand-gold/10 text-strand-gold'
                            : 'border-strand-border/50 text-strand-text-muted'
                        }`}
                      >
                        {String(p.name || p.id)}
                      </button>
                    )
                  })}
              </div>
            )}
          </div>
          <div className="flex justify-end">
            <button
              type="button"
              disabled={savingDefaults}
              onClick={() => void saveDefaults()}
              className="text-xs px-3 py-1.5 rounded-lg bg-strand-gold text-strand-bg font-medium disabled:opacity-50"
            >
              {t('save', language)}
            </button>
          </div>
        </SettingEditRow>
      </section>

      <ResourceSection
        kind="model"
        title={t('aiModels', language)}
        icon={<Cpu size={14} />}
        empty={t('settingsNoModelsYet', language)}
        addLabel={t('settingsAddModel', language)}
        onAdd={openAddModel}
        rows={(overview?.models || [])
          .filter((m) => m.enabled !== false)
          .filter((m) => matches(`${m.name || ''} ${m.id} ${m.provider || ''}`))
          .map((m) => {
          const provider = String(m.provider || '')
          const parts: string[] = []
          if (provider) parts.push(provider)
          const todayUsd = Number(m.spend_today_usd ?? 0)
          const todayCalls = Number(m.spend_today_calls ?? 0)
          const weekUsd = Number(m.spend_week_usd ?? 0)
          const weekCalls = Number(m.spend_week_calls ?? 0)
          const hasSpend =
            (Number.isFinite(todayUsd) && todayUsd > 0) ||
            (Number.isFinite(weekUsd) && weekUsd > 0) ||
            todayCalls > 0 ||
            weekCalls > 0
          return {
            id: m.id,
            title: String(m.name || m.id),
            subtitle: parts.join(' · '),
            meta: hasSpend
              ? t('resourcesUsageModelToday', language, {
                  usd: formatUsd(todayUsd),
                  n: todayCalls,
                }) +
                ' · ' +
                t('resourcesUsageModelWeek', language, {
                  usd: formatUsd(weekUsd),
                  n: weekCalls,
                })
              : undefined,
            enabled: m.enabled !== false,
            tested: m.tested,
            last_test_ok: m.last_test_ok,
            last_error: m.last_error,
            latency_ms: m.latency_ms,
            kind: 'model' as const,
          }
        })}
        testingKey={testingKey}
        onTest={(id) => void runTest('model', id)}
        onEdit={openEditModel}
        viewingKey={viewingKey}
        onToggleView={setViewingKey}
        language={language}
      />

      <ResourceSection
        kind="agent"
        title={t('resourcesAgents', language)}
        icon={<Terminal size={14} />}
        empty={t('resourcesNoAgents', language)}
        addLabel={t('resourceFlow.addTitle.agent', language)}
        onAdd={() => openAgentConfig()}
        rows={(overview?.agents || [])
          .filter((a) => matches(`${a.name || ''} ${a.id}`))
          .map((a) => {
          const enabled = a.enabled !== false
          return {
            id: a.id,
            title: a.name,
            subtitle: !enabled
              ? t('resourceFlow.disabledTag', language)
              : a.configured
                ? t('resourcesAgentConfigured', language)
                : t('resourcesAgentAvailable', language),
            tag: !enabled
              ? t('resourceFlow.disabledTag', language)
              : a.configured
                ? t('resourceFlow.inUse', language)
                : undefined,
            enabled,
            tested: a.tested,
            last_test_ok: a.last_test_ok,
            last_error: a.last_error,
            latency_ms: a.latency_ms,
            kind: 'agent' as const,
          }
        })}
        testingKey={testingKey}
        onTest={(id) => void runTest('agent', id)}
        onEdit={(id) => openAgentConfig(id)}
        onToggleEnabled={(id, enabled) => void toggleAgentEnabled(id, enabled)}
        viewingKey={viewingKey}
        onToggleView={setViewingKey}
        language={language}
        hint={t('resourcesAgentHint', language)}
      />

      <ResourceSection
        id="resource-platforms"
        kind="platform"
        title={t('messagingTab', language)}
        icon={<MessageSquare size={14} />}
        empty={t('messagingEmpty', language)}
        addLabel={t('messagingAdd', language)}
        onAdd={() => openPlatformFlow()}
        rows={(overview?.platforms || [])
          .filter((p) => matches(`${p.name || ''} ${p.id} ${p.platform_type || ''}`))
          .map((p) => ({
          id: p.id,
          title: String(p.name || p.id),
          subtitle: [
            String(p.platform_type || ''),
            p.chat_enabled ? t('messagingChat', language) : '',
            p.alerts_enabled ? t('messagingAlerts', language) : '',
          ]
            .filter(Boolean)
            .join(' · '),
          enabled: p.enabled !== false,
          tested: p.tested,
          last_test_ok: p.last_test_ok,
          last_error: p.last_error,
          latency_ms: p.latency_ms,
          kind: 'platform' as const,
        }))}
        testingKey={testingKey}
        onTest={(id) => void runTest('platform', id)}
        onEdit={(id) => openPlatformFlow(id)}
        viewingKey={viewingKey}
        onToggleView={setViewingKey}
        language={language}
      />

      <ResourceSection
        kind="exchange"
        title={t('exchanges', language)}
        icon={<Building2 size={14} />}
        empty={t('settingsNoExchangesYet', language)}
        addLabel={t('settingsAddExchange', language)}
        onAdd={() => openAddExchange()}
        rows={(overview?.exchanges || [])
          .filter((e) => exchangeOnNetwork(e, isTestnet))
          .filter((e) =>
            matches(`${e.account_name || ''} ${e.name || ''} ${e.id} ${e.exchange_type || ''}`)
          )
          .map((e) => ({
          id: e.id,
          title: String(e.account_name || e.name || e.id),
          subtitle: String(e.exchange_type || ''),
          enabled: e.enabled !== false,
          tested: e.tested,
          last_test_ok: e.last_test_ok,
          last_error: e.last_error,
          latency_ms: e.latency_ms,
          kind: 'exchange' as const,
        }))}
        testingKey={testingKey}
        onTest={(id) => void runTest('exchange', id)}
        onEdit={openEditExchange}
        viewingKey={viewingKey}
        onToggleView={setViewingKey}
        language={language}
      />

      <section className="space-y-3 border-t border-strand-border/40 pt-6">
        <div className="flex items-center justify-between gap-3">
          <div>
            <h4 className="text-sm font-medium text-strand-text">
              {t('resourcesPermissionMatrix', language)}
            </h4>
            <p className="text-xs text-strand-text-muted">
              {t('resourcesPermissionHint', language)}
            </p>
          </div>
          <button
            type="button"
            onClick={() => void refresh({ quiet: true })}
            className="text-xs px-3 py-1.5 rounded-lg bg-strand-gold/10 text-strand-gold font-medium"
          >
            {t('resourcesPermissionRefresh', language)}
          </button>
        </div>
        {permissionLoading && permissionRows.length === 0 ? (
          <p className="text-xs text-strand-text-muted">
            {t('resourcesTesting', language)}
          </p>
        ) : permissionRows.length === 0 ? (
          <p className="text-xs text-strand-text-muted">
            {t('resourcesPermissionEmpty', language)}
          </p>
        ) : (
          <div className="overflow-x-auto rounded-xl border border-strand-border/40">
            <table className="resources-permission-table w-full text-left text-xs">
              <thead className="bg-strand-bg-lighter text-strand-text-muted">
                <tr>
                  <th className="px-3 py-2 font-medium">
                    {t('resourcesPermissionAccount', language)}
                  </th>
                  <th className="px-3 py-2 font-medium">
                    {t('resourcesPermissionRead', language)}
                  </th>
                  <th className="px-3 py-2 font-medium">
                    {t('resourcesPermissionTrade', language)}
                  </th>
                  <th className="px-3 py-2 font-medium">
                    {t('resourcesPermissionWithdraw', language)}
                  </th>
                </tr>
              </thead>
              <tbody>
                {permissionRows.map((row) => (
                  <tr key={row.id} className="border-t border-strand-border/30">
                    <td className="px-3 py-2 text-strand-text">
                      {row.account_name || row.id}
                      <span className="ml-1 text-strand-text-muted">
                        {row.exchange_type}
                        {row.testnet ? ' · testnet' : ''}
                      </span>
                      {row.note ? (
                        <div className="text-[11px] text-strand-text-muted">
                          {row.exchange_type === 'paper'
                            ? language === 'zh'
                              ? '模拟账户。订单留在 Strand 内，不能提现。'
                              : language === 'id'
                                ? 'Akun simulasi. Order tetap di Strand dan tidak bisa menarik dana.'
                                : row.note
                            : row.note}
                        </div>
                      ) : null}
                    </td>
                    <td className="px-3 py-2">
                      {row.can_read
                        ? t('resourcesPermissionYes', language)
                        : t('resourcesPermissionNo', language)}
                    </td>
                    <td className="px-3 py-2">
                      {permissionLabel(row.can_trade, language)}
                    </td>
                    <td
                      className={`px-3 py-2 ${row.withdraw_risk ? 'text-strand-danger' : ''}`}
                    >
                      {permissionLabel(row.can_withdraw, language)}
                    </td>
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
        )}
      </section>
    </div>
  )
}

function permissionLabel(
  value: string | undefined,
  language: Language
) {
  if (value === 'yes') return t('resourcesPermissionYes', language)
  if (value === 'no') return t('resourcesPermissionNo', language)
  return t('resourcesPermissionUnknown', language)
}

function formatUsd(n: number | undefined | null): string {
  if (n == null || !Number.isFinite(n)) return '—'
  if (Math.abs(n) === 0) return '$0'
  if (Math.abs(n) >= 1) return `$${n.toFixed(2)}`
  return `$${n.toFixed(4)}`
}

function formatUsedPct(n: number): string {
  if (!Number.isFinite(n) || n <= 0) return '0'
  if (n < 1) return n.toFixed(2)
  if (n < 10) return n.toFixed(1)
  return n.toFixed(0)
}

function readUsageBucket(
  raw: { usd?: number; calls?: number } | number | undefined
): { usd: number; calls: number } {
  if (raw == null) return { usd: 0, calls: 0 }
  if (typeof raw === 'number') return { usd: raw, calls: 0 }
  return {
    usd: Number(raw.usd ?? 0) || 0,
    calls: Number(raw.calls ?? 0) || 0,
  }
}

function ResourcesUsageStrip({
  usage,
  language,
  onBudgetSaved,
}: {
  usage?: ResourcesUsage
  language: Language
  onBudgetSaved?: () => void
}) {
  const spend = usage?.spend
  const quota = usage?.quota
  const budget = Number(quota?.budget_usd ?? 0)
  const spentMonth = Number(quota?.spent_usd ?? spend?.month_usd ?? 0)
  const remaining = Number(quota?.remaining_usd ?? Math.max(0, budget - spentMonth))
  const usedPct = Number(
    quota?.used_pct ?? (budget > 0 ? Math.min(100, (spentMonth / budget) * 100) : 0)
  )
  const [draftBudget, setDraftBudget] = useState(
    budget > 0 ? String(budget) : ''
  )
  const [savingBudget, setSavingBudget] = useState(false)
  const [editingBudget, setEditingBudget] = useState(false)

  useEffect(() => {
    setDraftBudget(budget > 0 ? String(budget) : '')
  }, [budget])

  const saveBudget = async () => {
    const next = Number(draftBudget)
    if (!Number.isFinite(next) || next < 0) {
      toast.error(t('resourcesUsageBudgetSaveFailed', language))
      return
    }
    setSavingBudget(true)
    try {
      await resourcesApi.saveUsageBudget(next)
      toast.success(t('resourcesUsageBudgetSaved', language))
      setEditingBudget(false)
      onBudgetSaved?.()
    } catch (e) {
      toast.error(
        e instanceof Error
          ? e.message
          : t('resourcesUsageBudgetSaveFailed', language)
      )
    } finally {
      setSavingBudget(false)
    }
  }

  return (
    <section className="space-y-3 border-t border-strand-border/40 pt-6">
      <div className="flex items-center gap-2">
        <Wallet size={14} className="text-strand-text-muted" />
        <h4 className="text-sm font-medium text-strand-text">
          {t('resourcesUsageTitle', language)}
        </h4>
      </div>
      <p className="text-[11px] text-strand-text-muted leading-relaxed">
        {t('resourcesUsageDesc', language)}
      </p>
      <div className="grid gap-3 sm:grid-cols-3">
        <div className="min-w-0">
          <div className="text-[11px] text-strand-text-muted">
            {t('resourcesUsageSpentToday', language)}
          </div>
          <div className="mt-1 text-sm font-medium tabular-nums text-strand-text">
            {formatUsd(spend?.today_usd ?? 0)}
          </div>
          <p className="mt-1 text-[11px] text-strand-text-muted">
            {t('resourcesUsageCalls', language, {
              n: spend?.today_calls ?? 0,
            })}
          </p>
        </div>
        <div className="min-w-0">
          <div className="text-[11px] text-strand-text-muted">
            {t('resourcesUsageSpentWeek', language)}
          </div>
          <div className="mt-1 text-sm font-medium tabular-nums text-strand-text">
            {formatUsd(spend?.week_usd ?? 0)}
          </div>
          <p className="mt-1 text-[11px] text-strand-text-muted">
            {t('resourcesUsageCalls', language, {
              n: spend?.week_calls ?? 0,
            })}
          </p>
        </div>
        <div className="min-w-0">
          <div className="text-[11px] text-strand-text-muted">
            {t('resourcesUsageSpentMonth', language)}
          </div>
          <div className="mt-1 text-sm font-medium tabular-nums text-strand-text">
            {formatUsd(spentMonth)}
          </div>
          <p className="mt-1 text-[11px] text-strand-text-muted">
            {t('resourcesUsageCalls', language, {
              n: spend?.month_calls ?? 0,
            })}
          </p>
        </div>
      </div>
      <div className="space-y-2">
        <SettingEditRow
          title={t('resourcesUsageBudget', language)}
          value={budget > 0 ? formatUsd(budget) : t('settingsNotSet', language)}
          hint={t('resourcesUsageBudgetHint', language)}
          actionLabel={
            budget > 0 ? t('settingsChange', language) : t('settingsSet', language)
          }
          cancelLabel={t('cancel', language)}
          open={editingBudget}
          onOpen={() => {
            setDraftBudget(budget > 0 ? String(budget) : '')
            setEditingBudget(true)
          }}
          onClose={() => {
            setDraftBudget(budget > 0 ? String(budget) : '')
            setEditingBudget(false)
          }}
        >
          <div className="flex flex-wrap items-end gap-2">
            <label className="min-w-0 flex-1">
              <span className="text-[11px] text-strand-text-muted">
                {t('resourcesUsageBudget', language)}
              </span>
              <input
                type="number"
                min={0}
                step="0.01"
                value={draftBudget}
                onChange={(e) => setDraftBudget(e.target.value)}
                className="mt-1 w-full rounded-lg border border-strand-border/50 bg-strand-bg px-2 py-1.5 text-sm tabular-nums text-strand-text"
              />
            </label>
            <button
              type="button"
              disabled={savingBudget}
              onClick={() => void saveBudget()}
              className="text-xs px-3 py-1.5 rounded-lg bg-strand-gold text-strand-bg font-medium disabled:opacity-50"
            >
              {t('resourcesUsageSaveBudget', language)}
            </button>
          </div>
        </SettingEditRow>
        {budget > 0 ? (
          <div className="space-y-1.5">
            <div className="flex items-baseline justify-between gap-3 text-[11px]">
              <span className="text-strand-text">
                {t('resourcesUsageRemaining', language)} {formatUsd(remaining)}
              </span>
              <span className="tabular-nums text-strand-text-muted">
                {t('resourcesUsageUsedPct', language, {
                  n: formatUsedPct(usedPct),
                })}
              </span>
            </div>
            <div className="h-2 overflow-hidden rounded-full bg-strand-bg-deeper">
              <div
                className="h-full bg-strand-gold"
                style={{
                  width:
                    usedPct <= 0
                      ? '0%'
                      : `${Math.min(100, Math.max(usedPct, 0.8))}%`,
                }}
              />
            </div>
          </div>
        ) : (
          <p className="text-[11px] text-strand-text-muted">
            {t('resourcesUsageNoBudget', language)}
          </p>
        )}
      </div>
      {(usage?.balances || []).length > 0 && (
        <div className="space-y-1.5 pt-1">
          <p className="text-[11px] font-medium text-strand-text-muted">
            {t('resourcesUsageProviderBalance', language)}
          </p>
          <ul className="space-y-1">
            {(usage?.balances || []).map((row) => (
              <li
                key={row.model_id}
                className="flex items-baseline justify-between gap-3 text-[11px]"
              >
                <span className="truncate text-strand-text">
                  {row.name || row.provider || row.model_id}
                </span>
                <span className="shrink-0 tabular-nums text-strand-text-muted">
                  {row.source === 'provider' && row.remaining != null
                    ? `${row.remaining} ${row.currency || ''}`.trim()
                    : t('resourcesUsageBalanceUnavailable', language)}
                </span>
              </li>
            ))}
          </ul>
        </div>
      )}
      {(() => {
        const byModel = spend?.by_model_today || {}
        const entries = Object.entries(byModel)
          .map(([name, raw]) => {
            const b = readUsageBucket(raw)
            return { name, ...b }
          })
          .filter((e) => e.usd > 0 || e.calls > 0)
          .sort((a, b) => b.usd - a.usd)
          .slice(0, 8)
        if (entries.length === 0) return null
        return (
          <div className="space-y-1.5 pt-1">
            <p className="text-[11px] font-medium text-strand-text-muted">
              {t('resourcesUsageByModel', language)}
            </p>
            <ul className="space-y-1">
              {entries.map((e) => (
                <li
                  key={e.name}
                  className="flex items-baseline justify-between gap-3 text-[11px]"
                >
                  <span className="truncate text-strand-text">{e.name}</span>
                  <span className="shrink-0 tabular-nums text-strand-text-muted">
                    {formatUsd(e.usd)}
                    {e.calls > 0 ? ` · ${e.calls}` : ''}
                  </span>
                </li>
              ))}
            </ul>
          </div>
        )
      })()}
    </section>
  )
}

function ResourceSection({
  id,
  kind,
  title,
  icon,
  empty,
  rows,
  testingKey,
  onTest,
  onEdit,
  onToggleEnabled,
  onAdd,
  addLabel,
  viewingKey,
  onToggleView,
  hint,
  language,
}: {
  id?: string
  kind: Kind
  title: string
  icon: React.ReactNode
  empty: string
  rows: Array<{
    id: string
    title: string
    subtitle: string
    meta?: string
    tag?: string
    enabled: boolean
    tested?: boolean
    last_test_ok?: boolean
    last_error?: string
    latency_ms?: number
    kind: Kind
  }>
  testingKey: string | null
  onTest: (id: string) => void
  onEdit: (id: string) => void
  onToggleEnabled?: (id: string, enabled: boolean) => void
  onAdd: () => void
  addLabel: string
  viewingKey: string | null
  onToggleView: (key: string | null) => void
  hint?: string
  language: Language
}) {
  return (
    <section id={id} className="space-y-3 border-t border-strand-border/40 pt-6">
      <div className="flex items-center justify-between gap-3">
        <h4 className="text-sm font-medium text-strand-text flex items-center gap-2">
          {icon}
          {title}
          <BindingRuleBadge kind={kind} />
        </h4>
        <button
          type="button"
          onClick={onAdd}
          className="flex items-center gap-1 text-xs px-2.5 py-1 rounded-lg bg-strand-gold/10 text-strand-gold font-medium"
        >
          <Plus size={14} />
          {addLabel}
        </button>
      </div>
      <p className="text-[11px] text-strand-text-muted leading-relaxed">
        <BindingRuleText kind={kind} />
        {hint ? ` ${hint}` : ''}
      </p>
      {rows.length === 0 ? (
        <p className="text-xs text-strand-text-muted">{empty}</p>
      ) : (
        <ul className="space-y-2">
          {rows.map((row) => {
            const badge = healthDot(row)
            const key = `${row.kind}:${row.id}`
            const viewing = viewingKey === key
            return (
              <li
                key={row.id}
                className={`rounded-xl border bg-strand-bg/40 px-3.5 py-3 space-y-3 ${
                  viewing ? 'border-strand-gold/50' : 'border-strand-border/40'
                } ${row.enabled ? '' : 'opacity-60'}`}
              >
                <div className="flex flex-col gap-2 sm:flex-row sm:items-center sm:justify-between">
                  <div className="min-w-0 flex-1">
                    <div className="flex items-center gap-2 min-w-0">
                      <span className="text-sm font-medium text-strand-text truncate">
                        {row.title}
                      </span>
                      {row.tag && (
                        <span className="shrink-0 text-[10px] px-1.5 py-0.5 rounded-md bg-strand-gold/10 text-strand-gold">
                          {row.tag}
                        </span>
                      )}
                    </div>
                    <div className="text-[11px] text-strand-text-muted mt-0.5 truncate">
                      {row.subtitle}
                      {row.latency_ms != null && row.tested
                        ? ` · ${row.latency_ms}ms`
                        : ''}
                    </div>
                    {row.meta ? (
                      <p className="text-[11px] text-strand-text-muted/90 mt-0.5 tabular-nums truncate">
                        {row.meta}
                      </p>
                    ) : null}
                    {row.last_error && row.tested && !row.last_test_ok ? (
                      <p
                        className="text-[11px] text-red-500/90 mt-1 line-clamp-2"
                        title={row.last_error}
                      >
                        {row.last_error}
                      </p>
                    ) : null}
                  </div>
                  <div className="flex items-center gap-1.5 shrink-0">
                    <span
                      className={`text-[11px] px-2 py-0.5 rounded-full ${badge.className}`}
                    >
                      {badge.label}
                    </span>
                    <button
                      type="button"
                      onClick={() => onToggleView(viewing ? null : key)}
                      className="inline-flex items-center gap-1 text-xs px-2.5 py-1 rounded-lg border border-strand-border/50 text-strand-text hover:bg-strand-bg"
                    >
                      {viewing ? <ChevronUp size={12} /> : <ChevronDown size={12} />}
                      {viewing
                        ? t('resourceFlow.hide', language)
                        : t('resourceFlow.view', language)}
                    </button>
                    <button
                      type="button"
                      onClick={() => onEdit(row.id)}
                      className="inline-flex items-center gap-1 text-xs px-2.5 py-1 rounded-lg border border-strand-border/50 text-strand-text hover:bg-strand-bg"
                    >
                      <Pencil size={12} />
                      {t('resourceFlow.edit', language)}
                    </button>
                    {onToggleEnabled && (
                      <button
                        type="button"
                        onClick={() => onToggleEnabled(row.id, !row.enabled)}
                        className="text-xs px-2.5 py-1 rounded-lg border border-strand-border/50 text-strand-text-muted hover:text-strand-text hover:bg-strand-bg"
                      >
                        {row.enabled
                          ? t('resourceFlow.disable', language)
                          : t('resourceFlow.enable', language)}
                      </button>
                    )}
                    <button
                      type="button"
                      disabled={testingKey === key}
                      onClick={() => onTest(row.id)}
                      className="text-xs px-2.5 py-1 rounded-lg border border-strand-border/50 text-strand-text hover:bg-strand-bg disabled:opacity-50"
                    >
                      {testingKey === key
                        ? t('resourcesTesting', language)
                        : t('resourcesTest', language)}
                    </button>
                  </div>
                </div>
                {viewing && (
                  <ResourceDetailPanel key={key} kind={row.kind} id={row.id} />
                )}
              </li>
            )
          })}
        </ul>
      )}
    </section>
  )
}
