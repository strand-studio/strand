import { useEffect } from 'react'
import { createPortal } from 'react-dom'
import { useLanguage } from '../../contexts/LanguageContext'
import type { DecisionRecord } from '../../types'
import { DecisionCard } from '../trader/DecisionCard'

const L = (lang: string, zh: string, en: string) => (lang === 'zh' ? zh : en)

/**
 * Full decision detail for one cycle: account snapshot, per-action entry /
 * SL / TP / leverage / confidence / reward:risk, prompts, chain of thought and
 * execution log. ←/→ step through neighbouring cycles.
 */
export function DecisionDetailDrawer({
  records,
  index,
  onIndex,
  onClose,
}: {
  records: DecisionRecord[]
  index: number
  onIndex: (next: number) => void
  onClose: () => void
}) {
  const { language } = useLanguage()
  const record = records[index]
  const hasPrev = index < records.length - 1
  const hasNext = index > 0

  useEffect(() => {
    const onKey = (e: KeyboardEvent) => {
      if (e.key === 'Escape') onClose()
      if (e.key === 'ArrowLeft' && hasPrev) onIndex(index + 1)
      if (e.key === 'ArrowRight' && hasNext) onIndex(index - 1)
    }
    window.addEventListener('keydown', onKey)
    return () => window.removeEventListener('keydown', onKey)
  }, [index, hasPrev, hasNext, onIndex, onClose])

  if (!record) return null

  const btn = (enabled: boolean) => ({
    border: '1px solid var(--panel-border)',
    background: 'transparent',
    color: enabled ? 'var(--text-primary)' : 'var(--text-tertiary)',
    borderRadius: 6,
    padding: '3px 10px',
    fontSize: 12,
    cursor: enabled ? 'pointer' : 'not-allowed',
  })

  return createPortal(
    <div
      role="dialog"
      aria-modal="true"
      aria-label={`Cycle ${record.cycle_number}`}
      onClick={onClose}
      style={{
        position: 'fixed',
        inset: 0,
        zIndex: 10000,
        background: 'rgba(10,16,28,0.35)',
        display: 'flex',
        justifyContent: 'flex-end',
      }}
    >
      <aside
        onClick={(e) => e.stopPropagation()}
        style={{
          width: 'min(640px, 100%)',
          height: '100%',
          overflowY: 'auto',
          background: 'var(--background)',
          borderLeft: '1px solid var(--panel-border)',
          boxShadow: '-16px 0 48px rgba(0,0,0,0.18)',
        }}
      >
        <div
          style={{
            position: 'sticky',
            top: 0,
            zIndex: 1,
            display: 'flex',
            alignItems: 'center',
            gap: 8,
            padding: '12px 16px',
            background: 'var(--panel-bg)',
            borderBottom: '1px solid var(--panel-border)',
            color: 'var(--text-primary)',
          }}
        >
          <strong style={{ fontSize: 14 }}>
            {L(language, '决策详情', 'Decision detail')}
          </strong>
          <span style={{ fontSize: 12, color: 'var(--text-tertiary)' }}>
            {records.length - index} / {records.length}
          </span>
          <span style={{ marginLeft: 'auto', display: 'flex', gap: 6 }}>
            <button
              type="button"
              disabled={!hasPrev}
              onClick={() => onIndex(index + 1)}
              style={btn(hasPrev)}
              title="←"
            >
              ← {L(language, '更早', 'Older')}
            </button>
            <button
              type="button"
              disabled={!hasNext}
              onClick={() => onIndex(index - 1)}
              style={btn(hasNext)}
              title="→"
            >
              {L(language, '更新', 'Newer')} →
            </button>
            <button type="button" onClick={onClose} style={btn(true)}>
              Esc
            </button>
          </span>
        </div>
        <div style={{ padding: 16 }}>
          <DecisionCard decision={record} language={language} />
        </div>
      </aside>
    </div>,
    document.body
  )
}
