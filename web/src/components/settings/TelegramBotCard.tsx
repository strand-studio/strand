import { useCallback, useEffect, useState } from 'react'
import { CheckCircle2, Send } from 'lucide-react'
import { toast } from 'sonner'
import { t, type Language } from '../../i18n/translations'
import { api } from '../../lib/api'
import type { AIModel, TelegramConfig } from '../../types'
import { SettingEditRow } from './SettingEditRow'

export function TelegramBotCard({ language }: { language: Language }) {
  const [config, setConfig] = useState<TelegramConfig | null>(null)
  const [token, setToken] = useState('')
  const [modelId, setModelId] = useState('')
  const [models, setModels] = useState<AIModel[]>([])
  const [busy, setBusy] = useState(false)
  const [editing, setEditing] = useState(false)

  const load = useCallback(async () => {
    const [cfg, modelRows] = await Promise.all([
      api.getTelegramConfig(),
      api.getModelConfigs().catch(() => [] as AIModel[]),
    ])
    setConfig(cfg)
    setModelId(cfg.model_id || '')
    setModels(modelRows.filter((m) => m.enabled && m.has_api_key))
  }, [])

  useEffect(() => {
    void load().catch((err) => {
      toast.error(err instanceof Error ? err.message : t('telegram.checkFailed', language))
    })
  }, [language, load])

  useEffect(() => {
    if (!config?.token_masked || config.is_bound) return
    const timer = window.setInterval(() => {
      void api
        .getTelegramConfig()
        .then((cfg) => setConfig(cfg))
        .catch(() => {})
    }, 3000)
    return () => window.clearInterval(timer)
  }, [config?.token_masked, config?.is_bound])

  const closeEditor = () => {
    setEditing(false)
    setToken('')
    setModelId(config?.model_id || '')
  }

  const saveToken = async () => {
    const value = token.trim()
    if (!value.includes(':')) {
      toast.error(t('telegram.invalidTokenFormat', language))
      return
    }
    setBusy(true)
    try {
      await api.updateTelegramConfig(value, modelId)
      setToken('')
      await load()
      setEditing(false)
      toast.success(t('telegram.tokenSavedOpenStart', language))
    } catch (err) {
      toast.error(
        err instanceof Error ? err.message : t('telegram.saveFailed', language)
      )
    } finally {
      setBusy(false)
    }
  }

  const saveModel = async () => {
    setBusy(true)
    try {
      await api.updateTelegramModel(modelId)
      await load()
      setEditing(false)
      toast.success(t('telegram.modelUpdated', language))
    } catch (err) {
      toast.error(
        err instanceof Error
          ? err.message
          : t('telegram.modelUpdateFailed', language)
      )
    } finally {
      setBusy(false)
    }
  }

  const unbind = async () => {
    setBusy(true)
    try {
      await api.unbindTelegram()
      await load()
      toast.success(t('telegram.unboundResendStart', language))
    } catch (err) {
      toast.error(
        err instanceof Error ? err.message : t('telegram.unbindFailed', language)
      )
    } finally {
      setBusy(false)
    }
  }

  const boundName = config?.username
    ? `@${config.username}`
    : config?.bound_chat_id
      ? String(config.bound_chat_id)
      : ''
  const selectedModel =
    models.find((m) => m.id === modelId)?.name ||
    models.find((m) => m.id === modelId)?.provider ||
    (config?.model_id ? config.model_id : t('telegram.autoSelect', language))
  const statusValue = config?.is_bound
    ? t('telegram.boundAs', language, { name: boundName })
    : config?.token_masked
      ? t('telegram.tokenSavedWaiting', language, { masked: config.token_masked })
      : t('telegram.notBoundHint', language)
  const configured = Boolean(config?.token_masked || config?.is_bound)

  return (
    <div className="rounded-2xl border border-strand-border/50 bg-strand-bg p-4 sm:p-5">
      <div className="mb-4 flex items-start gap-3">
        <span className="mt-0.5 flex h-8 w-8 shrink-0 items-center justify-center rounded-lg bg-strand-gold/10 text-strand-gold">
          <Send size={16} />
        </span>
        <div>
          <h3 className="text-sm font-semibold text-strand-text">
            {t('telegram.botSetup', language)}
          </h3>
          <p className="mt-1 text-xs leading-5 text-strand-text-muted">
            {t('telegram.botActiveDesc', language)}
          </p>
        </div>
      </div>

      <SettingEditRow
        title={t('telegram.botSetup', language)}
        value={statusValue}
        hint={
          configured
            ? `${t('telegram.aiModelLabel', language)}: ${selectedModel}`
            : undefined
        }
        actionLabel={
          configured ? t('settingsChange', language) : t('settingsConfigure', language)
        }
        cancelLabel={t('cancel', language)}
        open={editing}
        onOpen={() => setEditing(true)}
        onClose={closeEditor}
      >
        {config?.is_bound ? (
          <div className="inline-flex items-center gap-1 rounded-full bg-emerald-500/10 px-2 py-0.5 text-[11px] font-medium text-emerald-500">
            <CheckCircle2 size={12} />
            {t('telegram.boundAs', language, { name: boundName })}
          </div>
        ) : null}

        <ol className="list-decimal space-y-1 pl-4 text-xs text-strand-text-muted">
          <li>{t('telegram.botFatherStep', language)}</li>
          <li>{t('telegram.pasteTokenStep', language)}</li>
          <li>{t('telegram.sendStartStep', language)}</li>
        </ol>

        <label className="block text-xs text-strand-text-muted">
          {t('telegram.pasteToken', language)}
          <input
            type="password"
            autoComplete="off"
            value={token}
            onChange={(e) => setToken(e.target.value)}
            placeholder={config?.token_masked || '123456789:ABCdef...'}
            className="mt-1 w-full rounded-lg border border-strand-border/50 bg-strand-bg px-3 py-2 text-xs text-strand-text placeholder-strand-text-muted focus:border-strand-gold/60 focus:outline-hidden"
          />
        </label>
        <p className="text-[11px] text-strand-text-muted">
          {t('telegram.tokenFormat', language)}
        </p>

        <label className="block text-xs text-strand-text-muted">
          {t('telegram.aiModelLabel', language)}
          <select
            value={modelId}
            onChange={(e) => setModelId(e.target.value)}
            className="mt-1 w-full rounded-lg border border-strand-border/50 bg-strand-bg px-3 py-2 text-xs text-strand-text focus:border-strand-gold/60 focus:outline-hidden"
          >
            <option value="">{t('telegram.autoSelect', language)}</option>
            {models.map((m) => (
              <option key={m.id} value={m.id}>
                {m.name || m.provider}
              </option>
            ))}
          </select>
        </label>

        <div className="flex flex-wrap gap-2">
          <button
            type="button"
            disabled={busy || !token.trim()}
            onClick={() => void saveToken()}
            className="rounded-lg bg-strand-gold px-3 py-1.5 text-xs font-semibold text-black transition-opacity hover:opacity-90 disabled:opacity-40"
          >
            {busy ? t('telegram.savingToken', language) : t('telegram.saveToken', language)}
          </button>
          {config?.token_masked ? (
            <button
              type="button"
              disabled={busy}
              onClick={() => void saveModel()}
              className="rounded-lg border border-strand-border/50 px-3 py-1.5 text-xs text-strand-text disabled:opacity-40"
            >
              {t('telegram.save', language)}
            </button>
          ) : null}
          {config?.is_bound ? (
            <button
              type="button"
              disabled={busy}
              onClick={() => void unbind()}
              className="rounded-lg border border-strand-border/50 px-3 py-1.5 text-xs text-strand-text-muted hover:text-red-400 disabled:opacity-40"
            >
              {busy
                ? t('telegram.unbinding', language)
                : t('telegram.unbindAccount', language)}
            </button>
          ) : config?.token_masked ? (
            <button
              type="button"
              disabled={busy}
              onClick={() => void load()}
              className="rounded-lg border border-strand-border/50 px-3 py-1.5 text-xs text-strand-text disabled:opacity-40"
            >
              {t('telegram.checkStatus', language)}
            </button>
          ) : null}
        </div>
        {!config?.is_bound && config?.token_masked ? (
          <p className="text-[11px] text-strand-text-muted">
            {t('telegram.waitingForStart', language)}
          </p>
        ) : null}
      </SettingEditRow>

      {!editing && config?.is_bound ? (
        <button
          type="button"
          disabled={busy}
          onClick={() => void unbind()}
          className="mt-3 rounded-lg border border-strand-border/50 px-3 py-1.5 text-xs text-strand-text-muted hover:text-red-400 disabled:opacity-40"
        >
          {busy
            ? t('telegram.unbinding', language)
            : t('telegram.unbindAccount', language)}
        </button>
      ) : null}
      {!editing && !config?.is_bound && config?.token_masked ? (
        <div className="mt-3 space-y-2">
          <p className="text-[11px] text-strand-text-muted">
            {t('telegram.waitingForStart', language)}
          </p>
          <button
            type="button"
            disabled={busy}
            onClick={() => void load()}
            className="rounded-lg border border-strand-border/50 px-3 py-1.5 text-xs text-strand-text disabled:opacity-40"
          >
            {t('telegram.checkStatus', language)}
          </button>
        </div>
      ) : null}
    </div>
  )
}
