import { useEffect, useMemo, useState } from 'react'
import { toast } from 'sonner'
import { Check, Trash2 } from 'lucide-react'
import { useLanguage } from '../../contexts/LanguageContext'
import { t } from '../../i18n/translations'
import {
  messagingApi,
  type MessagingChannel,
  type MessagingPlatformSchema,
} from '../../lib/api/messaging'
import { resourcesApi } from '../../lib/api/resources'
import { ResourceFlowShell, type FlowStep } from './ResourceFlow'

const inputClass =
  'mt-1 w-full rounded-lg border border-strand-border/50 bg-strand-bg-lighter px-3 py-2 text-sm text-strand-text placeholder:text-strand-text-muted'

function maskPreview(value: string): string {
  if (value.length <= 8) return '••••'
  return `••••${value.slice(-4)}`
}

export function PlatformConfigFlow({
  editingChannelId,
  initialType,
  boundCountByType,
  onBack,
  onDone,
}: {
  editingChannelId?: string | null
  initialType?: string | null
  boundCountByType: Record<string, number>
  onBack: () => void
  onDone: () => void | Promise<void>
}) {
  const { language } = useLanguage()
  const editing = Boolean(editingChannelId)
  const [loading, setLoading] = useState(true)
  const [saving, setSaving] = useState(false)
  const [platforms, setPlatforms] = useState<MessagingPlatformSchema[]>([])
  const [channel, setChannel] = useState<MessagingChannel | null>(null)
  const [step, setStep] = useState<FlowStep>(editing || initialType ? 1 : 0)
  const [platformType, setPlatformType] = useState(initialType || '')
  const [name, setName] = useState('')
  const [creds, setCreds] = useState<Record<string, string>>({})
  const [boundPeer, setBoundPeer] = useState('')
  const [allowFrom, setAllowFrom] = useState('')
  const [chatEnabled, setChatEnabled] = useState(true)
  const [alertsEnabled, setAlertsEnabled] = useState(true)
  const [enabled, setEnabled] = useState(true)

  useEffect(() => {
    let cancelled = false
    void (async () => {
      setLoading(true)
      try {
        const [supported, list] = await Promise.all([
          messagingApi.getSupported(),
          editingChannelId ? messagingApi.listChannels() : Promise.resolve([]),
        ])
        if (cancelled) return
        setPlatforms(supported.platforms)
        const ch = list.find((c) => c.id === editingChannelId) || null
        setChannel(ch)
        if (ch) {
          const schema = supported.platforms.find((p) => p.type === ch.platform_type)
          const secretKeys = new Set(
            (schema?.fields || []).filter((f) => f.secret).map((f) => f.key)
          )
          const plain: Record<string, string> = {}
          for (const [k, v] of Object.entries(ch.credentials || {})) {
            if (!secretKeys.has(k) && v && !v.includes('*')) plain[k] = v
          }
          setPlatformType(ch.platform_type)
          setName(ch.name)
          setCreds(plain)
          setBoundPeer(ch.bound_peer || '')
          setAllowFrom(ch.allow_from || '')
          setChatEnabled(ch.chat_enabled)
          setAlertsEnabled(ch.alerts_enabled)
          setEnabled(ch.enabled)
        }
      } catch (e) {
        toast.error(
          e instanceof Error ? e.message : t('messagingLoadFailed', language)
        )
      } finally {
        if (!cancelled) setLoading(false)
      }
    })()
    return () => {
      cancelled = true
    }
  }, [editingChannelId, language])

  const schema = useMemo(
    () => platforms.find((p) => p.type === platformType),
    [platforms, platformType]
  )

  const missingRequired = (schema?.fields || []).some(
    (f) => f.required && !(creds[f.key] || '').trim() && !(editing && f.secret)
  )
  const canContinue = Boolean(schema && name.trim() && !missingRequired)

  const choose = (type: string) => {
    if (type !== platformType) setCreds({})
    setPlatformType(type)
    if (!name.trim()) {
      const n = (boundCountByType[type] || 0) + 1
      setName(n > 1 ? `${type}-${n}` : type)
    }
    setStep(1)
  }

  const submit = async () => {
    if (!schema) return
    setSaving(true)
    try {
      const cleanCreds = Object.fromEntries(
        Object.entries(creds)
          .map(([k, v]) => [k, v.trim()])
          .filter(([, v]) => v)
      )
      if (editing && editingChannelId) {
        await messagingApi.updateChannel(editingChannelId, {
          name: name.trim(),
          credentials: cleanCreds,
          chat_enabled: chatEnabled,
          alerts_enabled: alertsEnabled,
          enabled,
          allow_from: allowFrom.trim(),
          bound_peer: boundPeer.trim(),
        })
        await messagingApi.reload().catch(() => {})
        const probe = await resourcesApi.test('platform', editingChannelId)
        if (probe.ok) {
          toast.success(t('resourcesTestOk', language, { ms: String(probe.latency_ms ?? 0) }))
        } else {
          toast.error(probe.error || t('resourcesTestFailed', language))
        }
      } else {
        // Create probes the channel server-side and records the health result.
        const created = await messagingApi.createChannel({
          name: name.trim(),
          platform_type: schema.type,
          credentials: cleanCreds,
          chat_enabled: chatEnabled,
          alerts_enabled: alertsEnabled,
          allow_from: allowFrom.trim(),
          bound_peer: boundPeer.trim(),
        })
        await messagingApi.reload().catch(() => {})
        const probe = created?.id
          ? await resourcesApi.test('platform', created.id)
          : { ok: true, latency_ms: 0 }
        if (probe.ok) {
          toast.success(
            t('messagingChannelCreated', language) +
              ` · ${t('resourcesTestOk', language, { ms: String(probe.latency_ms ?? 0) })}`
          )
        } else {
          toast.success(t('messagingChannelCreated', language))
          toast.error(probe.error || t('resourcesTestFailed', language))
        }
      }
      await onDone()
    } catch (e) {
      toast.error(e instanceof Error ? e.message : t('messagingSaveFailed', language))
    } finally {
      setSaving(false)
    }
  }

  const remove = async () => {
    if (!editingChannelId) return
    if (!window.confirm(t('messagingDeleteConfirm', language))) return
    try {
      await messagingApi.deleteChannel(editingChannelId)
      await messagingApi.reload().catch(() => {})
      toast.success(t('messagingChannelDeleted', language))
      await onDone()
    } catch (e) {
      toast.error(e instanceof Error ? e.message : t('messagingSaveFailed', language))
    }
  }

  const body = () => {
    if (loading) {
      return <p className="text-sm text-strand-text-muted">{t('loading', language)}</p>
    }

    if (step === 0) {
      if (platforms.length === 0) {
        return (
          <p className="text-xs text-strand-text-muted">
            {t('resourceFlow.noPlatforms', language)}
          </p>
        )
      }
      return (
        <div className="grid gap-2 sm:grid-cols-2">
          {platforms.map((p) => {
            const count = boundCountByType[p.type] || 0
            const selected = p.type === platformType
            return (
              <button
                key={p.type}
                type="button"
                onClick={() => choose(p.type)}
                className={`text-left rounded-xl border px-3.5 py-3 transition-colors ${
                  selected
                    ? 'border-strand-gold bg-strand-gold/5'
                    : 'border-strand-border/40 hover:border-strand-gold/60'
                }`}
              >
                <div className="flex items-center justify-between gap-2">
                  <span className="text-sm font-medium text-strand-text">{p.label}</span>
                  {count > 0 && (
                    <span className="inline-flex items-center gap-1 text-[10px] px-1.5 py-0.5 rounded-md bg-strand-gold/10 text-strand-gold">
                      <Check size={10} />
                      {count}
                    </span>
                  )}
                </div>
                <p className="mt-1 text-[11px] text-strand-text-muted line-clamp-2">
                  {p.description}
                </p>
                <p className="mt-1.5 text-[10px] text-strand-text-muted">
                  {[p.chat && t('messagingChat', language), p.alerts && t('messagingAlerts', language)]
                    .filter(Boolean)
                    .join(' · ')}
                </p>
              </button>
            )
          })}
        </div>
      )
    }

    if (!schema) {
      return <p className="text-sm text-strand-text-muted">{t('loading', language)}</p>
    }

    if (step === 1) {
      return (
        <div className="space-y-3">
          <p className="text-[11px] text-strand-text-muted">
            <span className="font-medium text-strand-text">{schema.label}</span> ·{' '}
            {schema.description}
          </p>
          <label className="block text-xs text-strand-text-muted">
            {t('messagingChannelName', language)} *
            <input
              className={inputClass}
              value={name}
              onChange={(e) => setName(e.target.value)}
              placeholder="e.g. main-telegram"
            />
          </label>
          {schema.fields.map((f) => (
            <label key={f.key} className="block text-xs text-strand-text-muted">
              {f.label}
              {f.required && !(editing && f.secret) ? ' *' : ''}
              <input
                type={f.secret ? 'password' : 'text'}
                autoComplete="off"
                className={inputClass}
                value={creds[f.key] || ''}
                placeholder={
                  editing && f.secret
                    ? t('resourceFlow.keepSecret', language)
                    : f.placeholder
                }
                onChange={(e) =>
                  setCreds((prev) => ({ ...prev, [f.key]: e.target.value }))
                }
              />
              {f.help && (
                <span className="block mt-1 text-[11px] opacity-80">{f.help}</span>
              )}
            </label>
          ))}
          <label className="block text-xs text-strand-text-muted">
            {t('messagingBoundPeer', language)}
            <input
              className={inputClass}
              value={boundPeer}
              onChange={(e) => setBoundPeer(e.target.value)}
              placeholder={
                schema.bound_peer_placeholder ||
                t('messagingBoundPeerPlaceholder', language)
              }
            />
            {schema.bound_peer_help ? (
              <span className="block mt-1 text-[11px] opacity-80">
                {schema.bound_peer_help}
              </span>
            ) : null}
          </label>
          <label className="block text-xs text-strand-text-muted">
            {t('messagingAllowFrom', language)}
            <input
              className={inputClass}
              value={allowFrom}
              onChange={(e) => setAllowFrom(e.target.value)}
            />
          </label>
          <div className="flex flex-wrap gap-4 text-xs text-strand-text">
            <label className="flex items-center gap-2">
              <input
                type="checkbox"
                checked={chatEnabled}
                onChange={(e) => setChatEnabled(e.target.checked)}
              />
              {t('messagingChat', language)}
            </label>
            <label className="flex items-center gap-2">
              <input
                type="checkbox"
                checked={alertsEnabled}
                onChange={(e) => setAlertsEnabled(e.target.checked)}
              />
              {t('messagingAlerts', language)}
            </label>
            {editing && (
              <label className="flex items-center gap-2">
                <input
                  type="checkbox"
                  checked={enabled}
                  onChange={(e) => setEnabled(e.target.checked)}
                />
                {t('enabled', language)}
              </label>
            )}
          </div>
          <div className="flex flex-wrap items-center justify-between gap-2 pt-2">
            <div>
              {editing && (
                <button
                  type="button"
                  onClick={() => void remove()}
                  className="inline-flex items-center gap-1 text-xs px-3 py-2 rounded-lg text-red-500 hover:bg-red-500/10"
                >
                  <Trash2 size={13} />
                  {t('resourceFlow.deleteBinding', language)}
                </button>
              )}
            </div>
            <div className="flex gap-2">
              <button
                type="button"
                onClick={() => (editing ? onBack() : setStep(0))}
                className="text-xs px-3 py-2 rounded-lg border border-strand-border/50 text-strand-text"
              >
                {editing ? t('cancel', language) : t('resourceFlow.back', language)}
              </button>
              <button
                type="button"
                disabled={!canContinue}
                onClick={() => setStep(2)}
                className="text-xs px-3 py-2 rounded-lg bg-strand-gold text-strand-bg font-medium disabled:opacity-50"
              >
                {t('resourceFlow.next', language)}
              </button>
            </div>
          </div>
        </div>
      )
    }

    const rows: Array<[string, string]> = [
      [t('messagingPlatform', language), schema.label],
      [t('messagingChannelName', language), name.trim()],
      ...schema.fields.map((f): [string, string] => {
        const v = (creds[f.key] || '').trim()
        if (!v) {
          return [
            f.label,
            editing && f.secret
              ? t('resourceFlow.keepSecret', language)
              : t('resourceFlow.notSet', language),
          ]
        }
        return [f.label, f.secret ? maskPreview(v) : v]
      }),
      [t('messagingBoundPeer', language), boundPeer.trim() || t('resourceFlow.notSet', language)],
      [t('messagingAllowFrom', language), allowFrom.trim() || t('resourceFlow.notSet', language)],
      [
        `${t('messagingChat', language)} / ${t('messagingAlerts', language)}`,
        `${chatEnabled ? '✓' : '✗'} / ${alertsEnabled ? '✓' : '✗'}`,
      ],
    ]

    return (
      <div className="space-y-3">
        <p className="text-xs font-medium text-strand-text">
          {t('resourceFlow.confirmTitle', language)}
        </p>
        <dl className="divide-y divide-strand-border/30 rounded-lg border border-strand-border/40">
          {rows.map(([label, value]) => (
            <div key={label} className="grid grid-cols-[minmax(0,10rem)_1fr] gap-3 px-3 py-2">
              <dt className="text-[11px] text-strand-text-muted">{label}</dt>
              <dd className="text-xs text-strand-text break-all">{value}</dd>
            </div>
          ))}
        </dl>
        <p className="text-[11px] text-strand-text-muted">
          {t('resourceFlow.steps.platform.d3', language)}
        </p>
        {alertsEnabled &&
        !['telegram', 'discord', 'slack'].includes(schema.type) ? (
          <p className="text-[11px] text-strand-gold">
            Chat can bind on this platform. Autopilot pause / Safe Mode alerts
            currently push through console Telegram, Discord, or Slack.
          </p>
        ) : null}
        {schema.type === 'telegram' && alertsEnabled && !boundPeer.trim() ? (
          <p className="text-[11px] text-strand-gold">
            Telegram alerts need a bound chat id. Message the bot once, then
            paste the chat id here.
          </p>
        ) : null}
        <div className="flex justify-end gap-2 pt-1">
          <button
            type="button"
            disabled={saving}
            onClick={() => setStep(1)}
            className="text-xs px-3 py-2 rounded-lg border border-strand-border/50 text-strand-text disabled:opacity-50"
          >
            {t('resourceFlow.back', language)}
          </button>
          <button
            type="button"
            disabled={saving}
            onClick={() => void submit()}
            className="text-xs px-3 py-2 rounded-lg bg-strand-gold text-strand-bg font-medium disabled:opacity-50"
          >
            {saving
              ? t('resourcesTesting', language)
              : editing
                ? t('resourceFlow.confirmSave', language)
                : t('resourceFlow.confirmCreate', language)}
          </button>
        </div>
      </div>
    )
  }

  return (
    <ResourceFlowShell
      kind="platform"
      mode={editing ? 'edit' : 'add'}
      step={step}
      onBack={onBack}
    >
      <div className="p-4 sm:p-5">
        {editing && !loading && !channel ? (
          <p className="text-xs text-red-500/90">{t('resourceFlow.detailLoadFailed', language)}</p>
        ) : (
          body()
        )}
      </div>
    </ResourceFlowShell>
  )
}
