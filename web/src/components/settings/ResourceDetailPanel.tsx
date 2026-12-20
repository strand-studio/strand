import { useEffect, useState } from 'react'
import { toast } from 'sonner'
import { Copy, Eye, EyeOff } from 'lucide-react'
import { useLanguage } from '../../contexts/LanguageContext'
import { t } from '../../i18n/translations'
import {
  resourcesApi,
  type ResourceDetail,
  type ResourceKind,
} from '../../lib/api/resources'

export function ResourceDetailPanel({
  kind,
  id,
}: {
  kind: ResourceKind
  id: string
}) {
  const { language } = useLanguage()
  const [detail, setDetail] = useState<ResourceDetail | null>(null)
  const [error, setError] = useState('')
  const [revealed, setRevealed] = useState<Record<string, string>>({})
  const [visible, setVisible] = useState<Record<string, boolean>>({})
  const [revealing, setRevealing] = useState<string | null>(null)

  useEffect(() => {
    let cancelled = false
    resourcesApi
      .detail(kind, id)
      .then((d) => {
        if (!cancelled) setDetail(d)
      })
      .catch((e) => {
        if (!cancelled) {
          setError(
            e instanceof Error && e.message
              ? e.message
              : t('resourceFlow.detailLoadFailed', language)
          )
        }
      })
    return () => {
      cancelled = true
    }
  }, [kind, id, language])

  const toggleReveal = async (field: string) => {
    if (visible[field]) {
      setVisible((v) => ({ ...v, [field]: false }))
      return
    }
    if (revealed[field] === undefined) {
      setRevealing(field)
      try {
        const value = await resourcesApi.reveal(kind, id, field)
        setRevealed((r) => ({ ...r, [field]: value }))
      } catch (e) {
        toast.error(
          e instanceof Error && e.message
            ? e.message
            : t('resourceFlow.revealFailed', language)
        )
        return
      } finally {
        setRevealing(null)
      }
    }
    setVisible((v) => ({ ...v, [field]: true }))
  }

  const copy = async (value: string) => {
    try {
      await navigator.clipboard.writeText(value)
      toast.success(t('resourceFlow.copied', language))
    } catch {
      toast.error(t('resourceFlow.revealFailed', language))
    }
  }

  if (error) {
    return <p className="text-[11px] text-red-500/90">{error}</p>
  }
  if (!detail) {
    return (
      <p className="text-[11px] text-strand-text-muted">
        {t('loading', language)}
      </p>
    )
  }

  const hasSecret = detail.fields.some((f) => f.secret && f.has_value)

  return (
    <div className="space-y-2">
      <dl className="divide-y divide-strand-border/30 rounded-lg border border-strand-border/40 bg-strand-bg-lighter/40">
        {detail.fields.map((f) => {
          const shown = f.secret && visible[f.key]
          const value = shown ? revealed[f.key] : f.value
          return (
            <div
              key={f.key}
              className="grid grid-cols-[minmax(0,9rem)_minmax(0,1fr)_auto] items-center gap-3 px-3 py-2"
            >
              <dt className="text-[11px] text-strand-text-muted truncate" title={f.label}>
                {f.label}
              </dt>
              <dd
                className={`text-xs min-w-0 break-all ${
                  f.has_value ? 'text-strand-text' : 'text-strand-text-muted'
                } ${f.secret ? 'font-mono' : ''}`}
              >
                {f.has_value ? value : t('resourceFlow.notSet', language)}
              </dd>
              <div className="flex items-center gap-1">
                {f.secret && f.has_value && (
                  <button
                    type="button"
                    disabled={revealing === f.key}
                    onClick={() => void toggleReveal(f.key)}
                    className="p-1 rounded text-strand-text-muted hover:text-strand-text disabled:opacity-50"
                    title={
                      shown
                        ? t('resourceFlow.hidePlain', language)
                        : t('resourceFlow.showPlain', language)
                    }
                  >
                    {shown ? <EyeOff size={13} /> : <Eye size={13} />}
                  </button>
                )}
                {f.has_value && (!f.secret || shown) && (
                  <button
                    type="button"
                    onClick={() => void copy(value)}
                    className="p-1 rounded text-strand-text-muted hover:text-strand-text"
                    title={t('resourceFlow.copy', language)}
                  >
                    <Copy size={13} />
                  </button>
                )}
              </div>
            </div>
          )
        })}
      </dl>
      {hasSecret && (
        <p className="text-[10px] text-strand-text-muted">
          {t('resourceFlow.secretHint', language)}
        </p>
      )}
    </div>
  )
}
