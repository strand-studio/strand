import { useEffect, useState } from 'react'
import { useSearchParams } from 'react-router'
import { toast } from 'sonner'
import {
  Activity,
  Download,
  Eye,
  EyeOff,
  Lock,
  Upload,
  User,
} from 'lucide-react'
import { ResourcesHubPanel } from '../components/settings/ResourcesHubPanel'
import { NotifyChannelsCard } from '../components/settings/NotifyChannelsCard'
import { IpAllowlistChecklist } from '../components/common/IpAllowlistChecklist'
import { useAuth } from '../contexts/AuthContext'
import { useLanguage } from '../contexts/LanguageContext'
import { useTheme, type ThemeMode } from '../contexts/ThemeContext'
import { t, type Language } from '../i18n/translations'
import { api } from '../lib/api'
import { PageSearch } from '../components/common/PageSearch'

type Tab = 'account' | 'resources'

function passwordStrength(value: string): 0 | 1 | 2 | 3 {
  if (!value) return 0
  let score = 0
  if (value.length >= 8) score += 1
  if (/[A-Za-z]/.test(value) && /\d/.test(value)) score += 1
  if (value.length >= 12 && /[^A-Za-z0-9]/.test(value)) score += 1
  return score as 0 | 1 | 2 | 3
}

function PasswordField({
  id,
  label,
  value,
  onChange,
  visible,
  onToggle,
  autoComplete,
  placeholder,
  showLabel,
  hideLabel,
}: {
  id: string
  label: string
  value: string
  onChange: (value: string) => void
  visible: boolean
  onToggle: () => void
  autoComplete: string
  placeholder?: string
  showLabel: string
  hideLabel: string
}) {
  return (
    <div className="space-y-1.5">
      <label
        htmlFor={id}
        className="block text-xs font-medium text-strand-text-muted"
      >
        {label}
      </label>
      <div className="relative">
        <input
          id={id}
          type={visible ? 'text' : 'password'}
          value={value}
          onChange={(e) => onChange(e.target.value)}
          autoComplete={autoComplete}
          placeholder={placeholder}
          required
          className="w-full rounded-xl border border-strand-border/50 bg-strand-bg-deeper px-4 py-3 pr-12 text-sm text-strand-text placeholder-strand-text-muted transition-all focus:border-strand-gold/60 focus:outline-hidden focus:ring-1 focus:ring-strand-gold/30"
        />
        <button
          type="button"
          onClick={onToggle}
          aria-label={visible ? hideLabel : showLabel}
          className="absolute right-2 top-1/2 flex h-8 w-8 -translate-y-1/2 items-center justify-center rounded-lg text-strand-text-muted transition-colors hover:bg-strand-bg-lighter hover:text-strand-text"
        >
          {visible ? <EyeOff size={16} /> : <Eye size={16} />}
        </button>
      </div>
    </div>
  )
}

function resolveTab(raw: string | null): Tab {
  // Legacy models / exchanges / channels → Resources hub
  if (
    raw === 'resources' ||
    raw === 'models' ||
    raw === 'exchanges' ||
    raw === 'channels' ||
    raw === 'configure'
  ) {
    return 'resources'
  }
  return 'account'
}

export function SettingsPage() {
  const { user } = useAuth()
  const { language, setLanguage } = useLanguage()
  const { theme, setTheme } = useTheme()
  const [searchParams, setSearchParams] = useSearchParams()
  const [activeTab, setActiveTab] = useState<Tab>(() =>
    resolveTab(searchParams.get('tab'))
  )
  const [pageQuery, setPageQuery] = useState('')

  const [currentPassword, setCurrentPassword] = useState('')
  const [newPassword, setNewPassword] = useState('')
  const [confirmPassword, setConfirmPassword] = useState('')
  const [serverIP, setServerIP] = useState('')
  const [showCurrent, setShowCurrent] = useState(false)
  const [showNext, setShowNext] = useState(false)
  const [showConfirm, setShowConfirm] = useState(false)
  const [changingPassword, setChangingPassword] = useState(false)
  const [backupBusy, setBackupBusy] = useState(false)
  const [isAdmin, setIsAdmin] = useState(false)

  useEffect(() => {
    if (!user) return
    let cancelled = false
    fetch('/api/me', {
      headers: {
        Authorization: `Bearer ${localStorage.getItem('auth_token') || ''}`,
      },
    })
      .then((res) => (res.ok ? res.json() : { is_admin: false }))
      .then((me: { is_admin?: boolean }) => {
        if (!cancelled) setIsAdmin(Boolean(me.is_admin))
      })
      .catch(() => {})
    return () => {
      cancelled = true
    }
  }, [user])

  useEffect(() => {
    const tab = searchParams.get('tab')
    const next = resolveTab(tab)
    setActiveTab(next)
    if (tab === 'models' || tab === 'exchanges' || tab === 'channels') {
      const cleaned = new URLSearchParams(searchParams)
      cleaned.set('tab', 'resources')
      setSearchParams(cleaned, { replace: true })
    }
  }, [searchParams, setSearchParams])

  const changeTab = (tab: Tab) => {
    setActiveTab(tab)
    const next = new URLSearchParams(searchParams)
    if (tab === 'account') next.delete('tab')
    else next.set('tab', tab)
    next.delete('configure')
    next.delete('id')
    next.delete('type')
    setSearchParams(next, { replace: true })
  }

  useEffect(() => {
    if (activeTab !== 'account') return
    void api
      .getServerIP()
      .then((res) => setServerIP(res.public_ip || ''))
      .catch(() => setServerIP(''))
  }, [activeTab])

  const handleChangePassword = async (e: React.FormEvent) => {
    e.preventDefault()
    if (!currentPassword) {
      toast.error(t('settingsCurrentPasswordRequired', language))
      return
    }
    if (newPassword.length < 8) {
      toast.error(t('settingsPasswordTooShort', language))
      return
    }
    if (newPassword !== confirmPassword) {
      toast.error(t('settingsPasswordMismatch', language))
      return
    }
    if (newPassword === currentPassword) {
      toast.error(t('settingsPasswordSameAsCurrent', language))
      return
    }
    setChangingPassword(true)
    try {
      const res = await fetch('/api/user/password', {
        method: 'PUT',
        headers: {
          'Content-Type': 'application/json',
          Authorization: `Bearer ${localStorage.getItem('auth_token') || ''}`,
        },
        body: JSON.stringify({
          current_password: currentPassword,
          new_password: newPassword,
        }),
      })
      if (!res.ok) {
        const data = await res.json().catch(() => ({}))
        throw new Error(
          data.error || t('settingsPasswordUpdateFailed', language)
        )
      }
      toast.success(t('settingsPasswordUpdated', language))
      setCurrentPassword('')
      setNewPassword('')
      setConfirmPassword('')
      setShowCurrent(false)
      setShowNext(false)
      setShowConfirm(false)
    } catch (err) {
      toast.error(
        err instanceof Error
          ? err.message
          : t('settingsPasswordUpdateFailed', language)
      )
    } finally {
      setChangingPassword(false)
    }
  }

  const tabs: { key: Tab; label: string; icon: React.ReactNode }[] = [
    {
      key: 'account',
      label: t('settingsTabAccount', language),
      icon: <User size={16} />,
    },
    {
      key: 'resources',
      label: t('resourcesTab', language),
      icon: <Activity size={16} />,
    },
  ]

  return (
    <div className="strand-settings min-h-screen bg-strand-bg pt-4 pb-8 px-4">
      <div
        className={`mx-auto ${activeTab === 'resources' ? 'max-w-3xl' : 'max-w-2xl'}`}
      >
        <h1 className="text-xl font-bold text-strand-text mb-3">
          {t('settingsTitle', language)}
        </h1>
        <div className="strand-page-search-row">
          <PageSearch
            value={pageQuery}
            onChange={(value) => {
              setPageQuery(value)
              if (value.trim()) changeTab('resources')
            }}
            language={language}
          />
        </div>

        <div className="flex gap-1 mb-6 bg-strand-bg-lighter border border-strand-border rounded-xl p-1">
          {tabs.map((tab) => (
            <button
              key={tab.key}
              onClick={() => changeTab(tab.key)}
              className={`flex-1 flex items-center justify-center gap-2 px-3 py-2 rounded-lg text-sm font-medium transition-all
                ${
                  activeTab === tab.key
                    ? 'bg-strand-gold text-strand-bg'
                    : 'text-strand-text-muted hover:text-strand-text'
                }`}
            >
              {tab.icon}
              <span className="hidden sm:inline">{tab.label}</span>
            </button>
          ))}
        </div>

        <div className="bg-strand-bg-lighter backdrop-blur-xl border border-strand-border rounded-2xl p-6">
          {activeTab === 'resources' && <ResourcesHubPanel query={pageQuery} />}

          {activeTab === 'account' && (
            <div className="space-y-6">
              <div>
                <p className="text-xs text-strand-text-muted mb-1">
                  {t('email', language)}
                </p>
                <p className="text-sm text-strand-text font-medium">
                  {user?.email}
                </p>
              </div>

              <div className="border-t border-strand-border/40 pt-6 space-y-4">
                <h3 className="text-sm font-semibold text-strand-text">
                  {t('preferences', language)}
                </h3>
                <div className="grid gap-4 sm:grid-cols-2">
                  <label className="block space-y-1.5">
                    <span className="text-xs font-medium text-strand-text-muted">
                      {t('language', language)}
                    </span>
                    <select
                      value={language}
                      onChange={(e) =>
                        setLanguage(e.target.value as Language)
                      }
                      className="w-full rounded-xl border border-strand-border/40 bg-strand-bg px-3 py-2.5 text-sm text-strand-text"
                    >
                      <option value="en">English</option>
                      <option value="zh">中文</option>
                      <option value="id">Bahasa Indonesia</option>
                    </select>
                  </label>
                  <label className="block space-y-1.5">
                    <span className="text-xs font-medium text-strand-text-muted">
                      {t('theme', language)}
                    </span>
                    <select
                      value={theme}
                      onChange={(e) => setTheme(e.target.value as ThemeMode)}
                      className="w-full rounded-xl border border-strand-border/40 bg-strand-bg px-3 py-2.5 text-sm text-strand-text"
                    >
                      <option value="system">{t('themeSystem', language)}</option>
                      <option value="light">{t('themeLight', language)}</option>
                      <option value="dark">{t('themeDark', language)}</option>
                    </select>
                  </label>
                </div>
              </div>

              <div className="border-t border-strand-border/40 pt-6 space-y-3">
                <h3 className="text-sm font-semibold text-strand-text">
                  {t('backupTitle', language)}
                </h3>
                <p className="text-xs text-strand-text-muted">
                  {t('backupDesc', language)}
                </p>
                <div className="flex flex-wrap gap-2">
                  <button
                    type="button"
                    disabled={backupBusy}
                    onClick={async () => {
                      setBackupBusy(true)
                      try {
                        const data = await api.exportBackup(false)
                        const blob = new Blob(
                          [JSON.stringify(data, null, 2)],
                          { type: 'application/json' }
                        )
                        const url = URL.createObjectURL(blob)
                        const a = document.createElement('a')
                        a.href = url
                        a.download = `strand-backup-${new Date().toISOString().slice(0, 10)}.json`
                        a.click()
                        URL.revokeObjectURL(url)
                        toast.success(t('backupExported', language))
                      } catch (err) {
                        toast.error(
                          err instanceof Error
                            ? err.message
                            : t('backupExportFailed', language)
                        )
                      } finally {
                        setBackupBusy(false)
                      }
                    }}
                    className="inline-flex items-center gap-1.5 text-xs font-medium bg-strand-bg-deeper hover:bg-strand-bg px-3 py-2 rounded-lg"
                  >
                    <Download size={14} />
                    {t('backupExportNoSecrets', language)}
                  </button>
                  <button
                    type="button"
                    disabled={backupBusy}
                    onClick={async () => {
                      const ok = window.confirm(
                        t('backupSecretsConfirm', language)
                      )
                      if (!ok) return
                      setBackupBusy(true)
                      try {
                        const data = await api.exportBackup(true)
                        const blob = new Blob(
                          [JSON.stringify(data, null, 2)],
                          { type: 'application/json' }
                        )
                        const url = URL.createObjectURL(blob)
                        const a = document.createElement('a')
                        a.href = url
                        a.download = `strand-backup-secrets-${new Date().toISOString().slice(0, 10)}.json`
                        a.click()
                        URL.revokeObjectURL(url)
                        toast.success(t('backupSecretsExported', language))
                      } catch (err) {
                        toast.error(
                          err instanceof Error
                            ? err.message
                            : t('backupExportFailed', language)
                        )
                      } finally {
                        setBackupBusy(false)
                      }
                    }}
                    className="inline-flex items-center gap-1.5 text-xs font-medium bg-strand-danger/10 text-strand-danger hover:bg-strand-danger/20 px-3 py-2 rounded-lg"
                  >
                    <Download size={14} />
                    {t('backupExportWithSecrets', language)}
                  </button>
                  <label className="inline-flex items-center gap-1.5 text-xs font-medium bg-strand-gold/10 hover:bg-strand-gold/20 text-strand-gold px-3 py-2 rounded-lg cursor-pointer">
                    <Upload size={14} />
                    {t('backupImport', language)}
                    <input
                      type="file"
                      accept="application/json,.json"
                      className="hidden"
                      onChange={async (e) => {
                        const file = e.target.files?.[0]
                        e.target.value = ''
                        if (!file) return
                        setBackupBusy(true)
                        try {
                          const text = await file.text()
                          const parsed = JSON.parse(text)
                          const restoreSecrets = Boolean(
                            parsed.include_secrets &&
                              window.confirm(
                                t('backupRestoreSecretsConfirm', language)
                              )
                          )
                          const result = await api.importBackup({
                            ...parsed,
                            restore_secrets: restoreSecrets,
                          })
                          toast.success(
                            t('backupRestored', language, {
                              strategies: result.restored_strategies || 0,
                              models: result.restored_models || 0,
                              exchanges: result.restored_exchanges || 0,
                            })
                          )
                        } catch (err) {
                          toast.error(
                            err instanceof Error
                              ? err.message
                              : t('backupImportFailed', language)
                          )
                        } finally {
                          setBackupBusy(false)
                        }
                      }}
                    />
                  </label>
                </div>
              </div>

              <div className="border-t border-strand-border/40 pt-6">
                <IpAllowlistChecklist language={language} serverIP={serverIP} />
              </div>

              {isAdmin && (
                <div className="border-t border-strand-border/40 pt-6">
                  <NotifyChannelsCard language={language} />
                </div>
              )}

              <div className="border-t border-strand-border/40 pt-6">
                <div className="rounded-2xl border border-strand-border/50 bg-strand-bg p-4 sm:p-5">
                  <div className="mb-4 flex items-start gap-3">
                    <span className="mt-0.5 flex h-8 w-8 shrink-0 items-center justify-center rounded-lg bg-strand-gold/10 text-strand-gold">
                      <Lock size={16} />
                    </span>
                    <div>
                      <h3 className="text-sm font-semibold text-strand-text">
                        {t('changePassword', language)}
                      </h3>
                      <p className="mt-1 text-xs leading-5 text-strand-text-muted">
                        {t('settingsPasswordHint', language)}
                      </p>
                    </div>
                  </div>
                  <form onSubmit={handleChangePassword} className="space-y-4">
                    <PasswordField
                      id="current-password"
                      label={t('settingsCurrentPassword', language)}
                      value={currentPassword}
                      onChange={setCurrentPassword}
                      visible={showCurrent}
                      onToggle={() => setShowCurrent((v) => !v)}
                      autoComplete="current-password"
                      showLabel={t('settingsShowPassword', language)}
                      hideLabel={t('settingsHidePassword', language)}
                    />
                    <div className="space-y-2">
                      <PasswordField
                        id="new-password"
                        label={t('newPassword', language)}
                        value={newPassword}
                        onChange={setNewPassword}
                        visible={showNext}
                        onToggle={() => setShowNext((v) => !v)}
                        autoComplete="new-password"
                        placeholder={t('passwordMinChars', language)}
                        showLabel={t('settingsShowPassword', language)}
                        hideLabel={t('settingsHidePassword', language)}
                      />
                      {newPassword ? (
                        <div className="space-y-2">
                          <div className="flex items-center gap-2">
                            <div className="flex flex-1 gap-1.5">
                              {[1, 2, 3].map((step) => {
                                const strength = Math.max(
                                  1,
                                  passwordStrength(newPassword)
                                )
                                return (
                                  <span
                                    key={step}
                                    className={`h-1.5 flex-1 rounded-full transition-colors ${
                                      strength >= step
                                        ? strength === 1
                                          ? 'bg-strand-danger'
                                          : strength === 2
                                            ? 'bg-strand-gold'
                                            : 'bg-strand-success'
                                        : 'bg-strand-border'
                                    }`}
                                  />
                                )
                              })}
                            </div>
                            <span className="min-w-8 text-right text-[11px] text-strand-text-muted">
                              {passwordStrength(newPassword) <= 1
                                ? t('settingsPasswordStrengthWeak', language)
                                : passwordStrength(newPassword) === 2
                                  ? t('settingsPasswordStrengthFair', language)
                                  : t(
                                      'settingsPasswordStrengthStrong',
                                      language
                                    )}
                            </span>
                          </div>
                          <ul className="space-y-1 text-[11px]">
                            <li
                              className={
                                newPassword.length >= 8
                                  ? 'text-strand-success'
                                  : 'text-strand-danger'
                              }
                            >
                              {t('settingsPasswordRuleLength', language)}
                            </li>
                            <li
                              className={
                                currentPassword &&
                                newPassword === currentPassword
                                  ? 'text-strand-danger'
                                  : currentPassword &&
                                      newPassword !== currentPassword
                                    ? 'text-strand-success'
                                    : 'text-strand-text-muted'
                              }
                            >
                              {currentPassword &&
                              newPassword === currentPassword
                                ? t('settingsPasswordSameAsCurrent', language)
                                : t('settingsPasswordRuleDifferent', language)}
                            </li>
                          </ul>
                        </div>
                      ) : null}
                    </div>
                    <div className="space-y-1.5">
                      <PasswordField
                        id="confirm-password"
                        label={t('settingsConfirmPassword', language)}
                        value={confirmPassword}
                        onChange={setConfirmPassword}
                        visible={showConfirm}
                        onToggle={() => setShowConfirm((v) => !v)}
                        autoComplete="new-password"
                        placeholder={t('settingsConfirmPassword', language)}
                        showLabel={t('settingsShowPassword', language)}
                        hideLabel={t('settingsHidePassword', language)}
                      />
                      {confirmPassword ? (
                        <p
                          className={`text-[11px] ${
                            confirmPassword === newPassword
                              ? 'text-strand-success'
                              : 'text-strand-danger'
                          }`}
                        >
                          {confirmPassword === newPassword
                            ? t('settingsPasswordMatch', language)
                            : t('settingsPasswordMismatch', language)}
                        </p>
                      ) : null}
                    </div>
                    <button
                      type="submit"
                      disabled={
                        changingPassword ||
                        !currentPassword ||
                        newPassword.length < 8 ||
                        newPassword !== confirmPassword ||
                        newPassword === currentPassword
                      }
                      className="w-full rounded-xl bg-strand-gold py-3 text-sm font-semibold text-strand-bg transition-all hover:bg-strand-gold-highlight active:scale-[0.98] disabled:cursor-not-allowed disabled:opacity-50"
                    >
                      {changingPassword
                        ? t('updatingPassword', language)
                        : t('updatePassword', language)}
                    </button>
                  </form>
                </div>
              </div>
            </div>
          )}
        </div>
      </div>
    </div>
  )
}
