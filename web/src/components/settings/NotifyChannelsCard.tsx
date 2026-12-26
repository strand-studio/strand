import { useEffect, useState } from 'react'
import { Bell, CheckCircle2, Trash2 } from 'lucide-react'
import { toast } from 'sonner'
import type { Language } from '../../i18n/translations'
import { t } from '../../i18n/translations'
import {
  clearNotifyChannel,
  getNotifyChannel,
  saveNotifyChannel,
  type NotifyChannelConfig,
  type NotifyChannelType,
} from '../../lib/api/notifyChannels'
import { SettingEditRow } from './SettingEditRow'

const CHANNELS: {
  type: NotifyChannelType
  label: string
  webhookPlaceholder: string
}[] = [
  {
    type: 'discord',
    label: 'Discord',
    webhookPlaceholder: 'https://discord.com/api/webhooks/...',
  },
  {
    type: 'slack',
    label: 'Slack',
    webhookPlaceholder: 'https://hooks.slack.com/services/...',
  },
]

export function NotifyChannelsCard({ language }: { language: Language }) {
  const isZh = language === 'zh'
  const [configs, setConfigs] = useState<
    Partial<Record<NotifyChannelType, NotifyChannelConfig>>
  >({})
  const [webhooks, setWebhooks] = useState<Record<NotifyChannelType, string>>({
    discord: '',
    slack: '',
  })
  const [busy, setBusy] = useState<NotifyChannelType | null>(null)
  const [editing, setEditing] = useState<NotifyChannelType | null>(null)

  const loadAll = async () => {
    const results = await Promise.allSettled(
      CHANNELS.map(async (ch) => [ch.type, await getNotifyChannel(ch.type)] as const)
    )
    const next: Partial<Record<NotifyChannelType, NotifyChannelConfig>> = {}
    for (const r of results) {
      if (r.status === 'fulfilled') {
        next[r.value[0]] = r.value[1]
      }
    }
    setConfigs(next)
  }

  useEffect(() => {
    void loadAll()
  }, [])

  const closeEditor = (type: NotifyChannelType) => {
    setEditing(null)
    setWebhooks((prev) => ({ ...prev, [type]: '' }))
  }

  const handleSave = async (type: NotifyChannelType) => {
    const url = webhooks[type].trim()
    if (!url) {
      toast.error(isZh ? '请输入 Webhook URL' : 'Enter a webhook URL')
      return
    }
    setBusy(type)
    try {
      await saveNotifyChannel(type, { webhook_url: url })
      setWebhooks((prev) => ({ ...prev, [type]: '' }))
      await loadAll()
      setEditing(null)
      toast.success(
        isZh
          ? `${type === 'discord' ? 'Discord' : 'Slack'} 告警通道已保存`
          : `${type === 'discord' ? 'Discord' : 'Slack'} alert channel saved`
      )
    } catch (err) {
      toast.error(
        err instanceof Error
          ? err.message
          : isZh
            ? '保存告警通道失败'
            : 'Failed to save alert channel'
      )
    } finally {
      setBusy(null)
    }
  }

  const handleClear = async (type: NotifyChannelType) => {
    setBusy(type)
    try {
      await clearNotifyChannel(type)
      await loadAll()
      setEditing(null)
      toast.success(
        isZh
          ? `${type === 'discord' ? 'Discord' : 'Slack'} 告警通道已清除`
          : `${type === 'discord' ? 'Discord' : 'Slack'} alert channel cleared`
      )
    } catch (err) {
      toast.error(
        err instanceof Error
          ? err.message
          : isZh
            ? '清除告警通道失败'
            : 'Failed to clear alert channel'
      )
    } finally {
      setBusy(null)
    }
  }

  return (
    <div className="rounded-2xl border border-strand-border/50 bg-strand-bg p-4 sm:p-5">
      <div className="mb-4 flex items-start gap-3">
        <span className="mt-0.5 flex h-8 w-8 shrink-0 items-center justify-center rounded-lg bg-strand-gold/10 text-strand-gold">
          <Bell size={16} />
        </span>
        <div>
          <h3 className="text-sm font-semibold text-strand-text">
            {isZh ? 'Discord / Slack 告警通道' : 'Discord / Slack Alert Channels'}
          </h3>
          <p className="mt-1 text-xs leading-5 text-strand-text-muted">
            {isZh
              ? '仅管理员可见。配置 Incoming Webhook 后，本部署所有 Autopilot 的暂停、安全模式、崩溃告警都会发到这里。'
              : 'Admin only. Once a webhook is set, pause, Safe Mode, and crash alerts from every Autopilot on this deployment are sent here.'}
          </p>
        </div>
      </div>

      <div className="space-y-3">
        {CHANNELS.map((ch) => {
          const cfg = configs[ch.type]
          const isConfigured = Boolean(cfg?.configured)
          const isSaving = busy === ch.type
          const open = editing === ch.type
          return (
            <SettingEditRow
              key={ch.type}
              title={ch.label}
              value={
                isConfigured
                  ? cfg?.webhook_masked || t('settingsConfigured', language)
                  : t('settingsNotSet', language)
              }
              hint={
                isConfigured ? (
                  <span className="inline-flex items-center gap-1 text-emerald-500">
                    <CheckCircle2 size={12} />
                    {t('settingsConfigured', language)}
                  </span>
                ) : undefined
              }
              actionLabel={
                isConfigured
                  ? t('settingsChange', language)
                  : t('settingsConfigure', language)
              }
              cancelLabel={t('cancel', language)}
              open={open}
              onOpen={() => setEditing(ch.type)}
              onClose={() => closeEditor(ch.type)}
            >
              <input
                type="url"
                value={webhooks[ch.type]}
                onChange={(e) =>
                  setWebhooks((prev) => ({ ...prev, [ch.type]: e.target.value }))
                }
                placeholder={ch.webhookPlaceholder}
                aria-label={`${ch.label} Webhook URL`}
                className="w-full rounded-lg border border-strand-border/50 bg-strand-bg px-3 py-2 text-xs text-strand-text placeholder-strand-text-muted focus:border-strand-gold/60 focus:outline-hidden"
              />

              <div className="flex items-center gap-2">
                <button
                  type="button"
                  disabled={isSaving || !webhooks[ch.type].trim()}
                  onClick={() => void handleSave(ch.type)}
                  className="rounded-lg bg-strand-gold px-3 py-1.5 text-xs font-semibold text-black transition-opacity hover:opacity-90 disabled:opacity-40"
                >
                  {isSaving
                    ? isZh
                      ? '保存中…'
                      : 'Saving…'
                    : isZh
                      ? '保存 Webhook'
                      : 'Save Webhook'}
                </button>
                {isConfigured && (
                  <button
                    type="button"
                    disabled={isSaving}
                    onClick={() => void handleClear(ch.type)}
                    className="inline-flex items-center gap-1 rounded-lg border border-strand-border/50 px-2.5 py-1.5 text-xs text-strand-text-muted hover:text-red-400 disabled:opacity-40"
                  >
                    <Trash2 size={12} />
                    {isZh ? '清除' : 'Clear'}
                  </button>
                )}
              </div>
            </SettingEditRow>
          )
        })}
      </div>
    </div>
  )
}
