import { useState } from 'react'
import { Check, Copy } from 'lucide-react'
import { t, type Language } from '../../i18n/translations'
import { copyText } from '../../lib/clipboard'
import { notify } from '../../lib/notify'

/** Where each venue keeps its API key IP allowlist. */
const ALLOWLIST_LOCATION: Record<string, { zh: string; en: string }> = {
  binance: {
    zh: 'Binance：API 管理 → 编辑限制 → 仅限受信任 IP 访问',
    en: 'Binance: API Management → Edit restrictions → Restrict access to trusted IPs only',
  },
  bybit: {
    zh: 'Bybit：API → 编辑 → IP 限制 → 仅允许指定 IP',
    en: 'Bybit: API → Edit → IP restriction → Only IPs with permissions',
  },
  okx: {
    zh: 'OKX：API → 编辑 → IP 地址白名单',
    en: 'OKX: API → Edit → IP address allowlist',
  },
  bitget: {
    zh: 'Bitget：API 管理 → 编辑 → 绑定 IP 地址',
    en: 'Bitget: API Management → Edit → Bind IP address',
  },
  gate: {
    zh: 'Gate：API 管理 → IP 白名单',
    en: 'Gate: API Management → IP allowlist',
  },
  kucoin: {
    zh: 'KuCoin：API 管理 → 编辑 → IP 限制',
    en: 'KuCoin: API Management → Edit → IP restriction',
  },
}

type StepState = 'done' | 'todo'

function StepBadge({ index, state }: { index: number; state: StepState }) {
  return (
    <span
      className={`mt-0.5 flex h-5 w-5 shrink-0 items-center justify-center rounded-full text-[11px] font-bold ${
        state === 'done'
          ? 'bg-strand-success text-white'
          : 'border border-strand-border text-strand-text-muted'
      }`}
      aria-hidden
    >
      {state === 'done' ? <Check className="h-3 w-3" /> : index}
    </span>
  )
}

/**
 * Fixed 3-step server IP allowlist checklist (copy → allowlist → retest),
 * shared by the exchange form and Settings → Account.
 */
export function IpAllowlistChecklist({
  language,
  serverIP,
  loading = false,
  exchangeType,
  retestLabel,
  className = '',
  embedded = false,
}: {
  language: Language
  serverIP?: string | null
  loading?: boolean
  /** When set, step 2 names where that venue keeps its allowlist. */
  exchangeType?: string
  /** Override step 3 text (e.g. "Save runs the connection test"). */
  retestLabel?: string
  className?: string
  /** Hide the heading when the parent already names this checklist. */
  embedded?: boolean
}) {
  const [copied, setCopied] = useState(false)
  const [allowlisted, setAllowlisted] = useState(false)
  const zh = language === 'zh'
  const location = exchangeType
    ? ALLOWLIST_LOCATION[exchangeType.toLowerCase()]
    : undefined

  const handleCopy = async () => {
    if (!serverIP) return
    if (await copyText(serverIP)) {
      setCopied(true)
      notify.success(t('settingsIpCopied', language))
    } else {
      notify.error(zh ? '复制失败，请手动选中 IP' : 'Copy failed — select the IP manually')
    }
  }

  return (
    <section
      className={`rounded-xl border border-strand-gold/25 bg-strand-gold/5 p-4 ${className}`}
      aria-label={t('settingsIpChecklistTitle', language)}
    >
      {embedded ? null : (
        <>
          <h4 className="text-sm font-semibold text-strand-gold">
            {t('settingsIpChecklistTitle', language)}
          </h4>
          <p className="mt-1 text-xs text-strand-text-muted">
            {t('settingsIpChecklistDesc', language)}
          </p>
        </>
      )}
      <ol className={`${embedded ? '' : 'mt-3 '}space-y-3`}>
        <li className="flex items-start gap-2.5">
          <StepBadge index={1} state={copied ? 'done' : 'todo'} />
          <div className="min-w-0 flex-1">
            <div className="text-xs text-strand-text">
              {t('settingsIpChecklistCopy', language)}
            </div>
            <div className="mt-1.5 flex items-center gap-2 rounded-lg bg-strand-bg-deeper px-3 py-2">
              <code className="flex-1 select-all truncate font-mono text-sm text-strand-gold">
                {loading
                  ? t('loadingServerIP', language)
                  : serverIP || (zh ? '未获取到服务器 IP' : 'Server IP unavailable')}
              </code>
              <button
                type="button"
                onClick={() => void handleCopy()}
                disabled={!serverIP}
                className="inline-flex items-center gap-1 rounded-md bg-strand-gold/15 px-2.5 py-1 text-xs font-semibold text-strand-gold transition-colors hover:bg-strand-gold/25 disabled:cursor-not-allowed disabled:opacity-50"
              >
                {copied ? <Check className="h-3 w-3" /> : <Copy className="h-3 w-3" />}
                {copied ? t('ipCopied', language) : t('settingsIpCopy', language)}
              </button>
            </div>
          </div>
        </li>
        <li className="flex items-start gap-2.5">
          <StepBadge index={2} state={allowlisted ? 'done' : 'todo'} />
          <div className="min-w-0 flex-1 text-xs text-strand-text">
            <div>{t('settingsIpChecklistAllow', language)}</div>
            {location ? (
              <div className="mt-0.5 text-strand-text-muted">
                {zh ? location.zh : location.en}
              </div>
            ) : null}
            <label className="mt-1.5 inline-flex cursor-pointer items-center gap-1.5 text-strand-text-muted">
              <input
                type="checkbox"
                checked={allowlisted}
                onChange={(e) => setAllowlisted(e.target.checked)}
                className="h-3.5 w-3.5 accent-[var(--strand-accent)]"
              />
              {zh ? '已添加到白名单' : 'Added to the allowlist'}
            </label>
          </div>
        </li>
        <li className="flex items-start gap-2.5">
          <StepBadge index={3} state="todo" />
          <div className="text-xs text-strand-text">
            {retestLabel || t('settingsIpChecklistRetest', language)}
          </div>
        </li>
      </ol>
    </section>
  )
}
