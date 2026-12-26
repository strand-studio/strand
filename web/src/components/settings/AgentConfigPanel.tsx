import { useEffect, useState } from 'react'
import { toast } from 'sonner'
import { useLanguage } from '../../contexts/LanguageContext'
import { t } from '../../i18n/translations'
import { messagingApi, type MessagingWorkspace } from '../../lib/api/messaging'
import { resourcesApi } from '../../lib/api/resources'
import { ResourceFlowShell, type FlowStep } from './ResourceFlow'

const inputClass =
  'mt-1 w-full rounded-lg border border-strand-border/50 bg-strand-bg-lighter px-3 py-2 text-sm text-strand-text placeholder:text-strand-text-muted'

/**
 * Agents are local CLI binaries (codex / claudecode / …) on PATH.
 * Config is: pick which agent the messaging workspace uses, optional model & workdir.
 * No API-key form like models/exchanges.
 */
export function AgentConfigPanel({
  agents,
  initialAgentId,
  onSaved,
  onBack,
}: {
  agents: Array<{
    id: string
    name: string
    configured?: boolean
    tested?: boolean
    last_test_ok?: boolean
  }>
  initialAgentId?: string | null
  onSaved: () => void | Promise<void>
  onBack: () => void
}) {
  const { language } = useLanguage()
  const editing = Boolean(
    initialAgentId && agents.find((a) => a.id === initialAgentId)?.configured
  )
  const [loading, setLoading] = useState(true)
  const [saving, setSaving] = useState(false)
  const [step, setStep] = useState<FlowStep>(initialAgentId ? 1 : 0)
  const [workspace, setWorkspace] = useState<MessagingWorkspace | null>(null)
  const [probeError, setProbeError] = useState('')

  useEffect(() => {
    let cancelled = false
    void (async () => {
      setLoading(true)
      try {
        const ws = await messagingApi.getWorkspace()
        if (cancelled) return
        // Prefer the agent the user clicked in the list over whatever is
        // currently saved as the workspace default.
        setWorkspace({
          ...ws,
          agent_type: (initialAgentId || ws.agent_type || '').trim(),
        })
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
  }, [initialAgentId, language])

  const selected = agents.find((a) => a.id === workspace?.agent_type)

  const confirm = async () => {
    if (!workspace?.agent_type?.trim()) {
      toast.error(t('messagingSelectAgent', language))
      return
    }
    setSaving(true)
    try {
      // Refuse to mark an agent as configured unless it actually passes probe
      // (binary + auth/readiness). Otherwise TG/chat looks "OK" but replies
      // with Not logged in / Please run /login.
      const probe = await resourcesApi.test('agent', workspace.agent_type)
      if (!probe.ok) {
        const message = probe.error || t('resourcesAgentNotReady', language)
        setProbeError(message)
        toast.error(message)
        return
      }
      setProbeError('')

      const next = await messagingApi.saveWorkspace({
        agent_type: workspace.agent_type,
        agent_model: workspace.agent_model,
        work_dir: workspace.work_dir,
        language: workspace.language,
      })
      setWorkspace(next)
      await resourcesApi.saveDefaults({ default_agent_id: next.agent_type })
      await messagingApi.reload().catch(() => {})
      toast.success(t('messagingWorkspaceSaved', language))
      await onSaved()
    } catch (e) {
      toast.error(
        e instanceof Error ? e.message : t('messagingSaveFailed', language)
      )
    } finally {
      setSaving(false)
    }
  }

  const body = () => {
    if (loading || !workspace) {
      return <p className="text-sm text-strand-text-muted">{t('loading', language)}</p>
    }

    if (step === 0) {
      if (agents.length === 0) {
        return (
          <p className="text-xs text-strand-text-muted">
            {t('resourcesNoAgents', language)}
          </p>
        )
      }
      return (
        <div className="grid gap-2 sm:grid-cols-2">
          {agents.map((a) => {
            const isSelected = a.id === workspace.agent_type
            return (
              <button
                key={a.id}
                type="button"
                onClick={() => {
                  setWorkspace((w) => (w ? { ...w, agent_type: a.id } : w))
                  setStep(1)
                }}
                className={`text-left rounded-xl border px-3.5 py-3 transition-colors ${
                  isSelected
                    ? 'border-strand-gold bg-strand-gold/5'
                    : 'border-strand-border/40 hover:border-strand-gold/60'
                }`}
              >
                <div className="flex items-center justify-between gap-2">
                  <span className="text-sm font-medium text-strand-text">{a.name}</span>
                  {a.configured && (
                    <span className="text-[10px] px-1.5 py-0.5 rounded-md bg-strand-gold/10 text-strand-gold">
                      {t('resourceFlow.inUse', language)}
                    </span>
                  )}
                </div>
                <p className="mt-1 text-[11px] text-strand-text-muted">
                  {!a.tested
                    ? t('resourceFlow.agentNotDetected', language)
                    : a.last_test_ok
                      ? 'OK'
                      : 'FAIL'}
                </p>
              </button>
            )
          })}
        </div>
      )
    }

    if (step === 1) {
      return (
        <div className="space-y-3">
          <p className="text-[11px] text-strand-text-muted">
            {t('messagingAgentType', language)}:{' '}
            <span className="font-medium text-strand-text">
              {selected?.name || workspace.agent_type}
            </span>
          </p>
          <label className="block text-xs text-strand-text-muted">
            {t('messagingAgentModel', language)}
            <input
              className={inputClass}
              value={workspace.agent_model || ''}
              onChange={(e) =>
                setWorkspace((w) => (w ? { ...w, agent_model: e.target.value } : w))
              }
              placeholder="optional"
            />
          </label>
          <label className="block text-xs text-strand-text-muted">
            {t('messagingWorkDir', language)}
            <input
              className={inputClass}
              value={workspace.work_dir || ''}
              onChange={(e) =>
                setWorkspace((w) => (w ? { ...w, work_dir: e.target.value } : w))
              }
            />
          </label>
          <div className="flex justify-end gap-2 pt-2">
            <button
              type="button"
              onClick={() => (editing ? onBack() : setStep(0))}
              className="text-xs px-3 py-2 rounded-lg border border-strand-border/50 text-strand-text"
            >
              {editing ? t('cancel', language) : t('resourceFlow.back', language)}
            </button>
            <button
              type="button"
              disabled={!workspace.agent_type}
              onClick={() => setStep(2)}
              className="text-xs px-3 py-2 rounded-lg bg-strand-gold text-strand-bg font-medium disabled:opacity-50"
            >
              {t('resourceFlow.next', language)}
            </button>
          </div>
        </div>
      )
    }

    const rows: Array<[string, string]> = [
      [t('messagingAgentType', language), selected?.name || workspace.agent_type],
      [
        t('messagingAgentModel', language),
        workspace.agent_model?.trim() || t('resourceFlow.notSet', language),
      ],
      [
        t('messagingWorkDir', language),
        workspace.work_dir?.trim() || t('resourceFlow.notSet', language),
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
          {t('resourcesAgentConfigDesc', language)}
        </p>
        {probeError ? (
          <p className="text-xs text-red-400" role="alert">
            {probeError}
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
            onClick={() => void confirm()}
            className="text-xs px-3 py-2 rounded-lg bg-strand-gold text-strand-bg font-medium disabled:opacity-50"
          >
            {saving
              ? t('resourcesTesting', language)
              : t('resourceFlow.confirmEnable', language)}
          </button>
        </div>
      </div>
    )
  }

  return (
    <ResourceFlowShell
      kind="agent"
      mode={editing ? 'edit' : 'add'}
      step={step}
      onBack={onBack}
    >
      <div className="p-4 sm:p-5">{body()}</div>
    </ResourceFlowShell>
  )
}
