import type { ReactNode } from 'react'
import { Check, ChevronLeft, Layers, User } from 'lucide-react'
import { useLanguage } from '../../contexts/LanguageContext'
import { t } from '../../i18n/translations'
import type { ResourceKind } from '../../lib/api/resources'

export type FlowStep = 0 | 1 | 2

const MULTI_BIND: Record<ResourceKind, boolean> = {
  model: true,
  exchange: true,
  platform: true,
  agent: false,
}

const RULE_KEY: Record<ResourceKind, string> = {
  model: 'resourceFlow.ruleModel',
  exchange: 'resourceFlow.ruleExchange',
  platform: 'resourceFlow.rulePlatform',
  agent: 'resourceFlow.ruleAgent',
}

export function BindingRuleBadge({ kind }: { kind: ResourceKind }) {
  const { language } = useLanguage()
  const multi = MULTI_BIND[kind]
  return (
    <span
      className={`inline-flex items-center gap-1 text-[10px] font-medium px-1.5 py-0.5 rounded-md ${
        multi
          ? 'bg-strand-gold/10 text-strand-gold'
          : 'bg-strand-accent/10 text-strand-accent'
      }`}
    >
      {multi ? <Layers size={10} /> : <User size={10} />}
      {multi
        ? t('resourceFlow.bindMulti', language)
        : t('resourceFlow.bindSingle', language)}
    </span>
  )
}

export function BindingRuleText({ kind }: { kind: ResourceKind }) {
  const { language } = useLanguage()
  return <>{t(RULE_KEY[kind], language)}</>
}

/**
 * Page shell shared by every Resources add/edit flow:
 * step 1 choose → step 2 configure → step 3 confirm (test + save).
 */
export function ResourceFlowShell({
  kind,
  mode,
  step,
  onBack,
  children,
}: {
  kind: ResourceKind
  mode: 'add' | 'edit'
  step: FlowStep
  onBack: () => void
  children: ReactNode
}) {
  const { language } = useLanguage()
  const steps = [0, 1, 2].map((i) => ({
    title: t(`resourceFlow.steps.${kind}.s${i + 1}`, language),
    desc: t(`resourceFlow.steps.${kind}.d${i + 1}`, language),
  }))

  return (
    <div className="space-y-4">
      <button
        type="button"
        onClick={onBack}
        className="inline-flex items-center gap-1 text-xs text-strand-text-muted hover:text-strand-text"
      >
        <ChevronLeft size={14} />
        {t('resourcesTab', language)}
      </button>

      <div className="space-y-1">
        <div className="flex flex-wrap items-center gap-2">
          <h3 className="text-base font-semibold text-strand-text">
            {mode === 'add'
              ? t(`resourceFlow.addTitle.${kind}`, language)
              : t(`resourceFlow.editTitle.${kind}`, language)}
          </h3>
          <BindingRuleBadge kind={kind} />
        </div>
        <p className="text-[11px] text-strand-text-muted leading-relaxed">
          <BindingRuleText kind={kind} />
        </p>
      </div>

      <ol className="grid gap-2 sm:grid-cols-3">
        {steps.map((s, i) => {
          const done = i < step
          const active = i === step
          const skipped = mode === 'edit' && i === 0
          return (
            <li
              key={i}
              className={`rounded-xl border px-3 py-2.5 transition-colors ${
                active
                  ? 'border-strand-gold bg-strand-gold/5'
                  : 'border-strand-border/40 bg-strand-bg/40'
              } ${skipped ? 'opacity-50' : ''}`}
            >
              <div className="flex items-center gap-2">
                <span
                  className={`w-5 h-5 shrink-0 rounded-full flex items-center justify-center text-[11px] font-bold ${
                    done
                      ? 'bg-strand-success text-white'
                      : active
                        ? 'bg-strand-gold text-strand-bg'
                        : 'bg-strand-bg-deeper text-strand-text-muted'
                  }`}
                >
                  {done ? <Check size={12} /> : i + 1}
                </span>
                <span
                  className={`text-xs font-medium ${
                    active ? 'text-strand-text' : 'text-strand-text-muted'
                  }`}
                >
                  {t('resourceFlow.stepOf', language, { n: i + 1 })} ·{' '}
                  {s.title}
                </span>
              </div>
              <p className="mt-1.5 text-[11px] leading-relaxed text-strand-text-muted">
                {s.desc}
              </p>
            </li>
          )
        })}
      </ol>

      {mode === 'edit' && (
        <p className="text-[11px] text-strand-text-muted">
          {t('resourceFlow.editModeHint', language)}
        </p>
      )}

      <div className="rounded-2xl border border-strand-border/40 overflow-hidden">
        {children}
      </div>
    </div>
  )
}
