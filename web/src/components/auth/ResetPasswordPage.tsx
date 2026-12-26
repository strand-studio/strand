import { AuthPreferences } from './AuthPreferences'
import { useState, type FormEvent } from 'react'
import { Link, useNavigate } from 'react-router'
import { useLanguage } from '../../contexts/LanguageContext'
import { t } from '../../i18n/translations'
import {
  ArrowLeft,
  ArrowRight,
  Check,
  Copy,
  Eye,
  EyeOff,
  Loader2,
} from 'lucide-react'
import { toast } from 'sonner'
import { httpClient } from '../../lib/httpClient'
import { BrandLogo } from '../common/BrandLogo'
import { DeepVoidBackground } from '../common/DeepVoidBackground'
import { AuthBrandPanel } from './AuthBrandPanel'

const RESET_PASSWORD_COMMAND = 'strand reset-password --email you@example.com'

const LABEL_CLASS =
  'block text-[10.5px] font-medium uppercase tracking-[0.14em] text-strand-text-muted mb-2'
const INPUT_CLASS =
  'w-full bg-strand-bg-lighter border border-strand-border rounded-lg px-4 py-[11px] text-[14px] text-strand-text placeholder-strand-text-muted focus:outline-hidden focus:border-strand-gold/50 focus:ring-2 focus:ring-strand-gold/20 transition-all'
const SUBMIT_CLASS =
  'group mt-2 flex w-full items-center justify-center gap-2 rounded-lg bg-strand-gold py-[11px] text-sm font-semibold text-strand-bg transition-all hover:bg-strand-gold-highlight active:scale-[0.98] disabled:cursor-not-allowed disabled:opacity-60'

export function ResetPasswordPage() {
  const { language } = useLanguage()
  const navigate = useNavigate()
  const [email, setEmail] = useState('')
  const [code, setCode] = useState('')
  const [password, setPassword] = useState('')
  const [confirmPassword, setConfirmPassword] = useState('')
  const [showPassword, setShowPassword] = useState(false)
  const [requested, setRequested] = useState(false)
  const [error, setError] = useState('')
  const [loading, setLoading] = useState(false)
  const [copied, setCopied] = useState(false)

  const handleCopy = async () => {
    try {
      await navigator.clipboard.writeText(RESET_PASSWORD_COMMAND)
      setCopied(true)
      toast.success(t('copy', language))
      setTimeout(() => setCopied(false), 2000)
    } catch {
      toast.error(t('copy', language))
    }
  }

  const handleRequest = async (e: FormEvent) => {
    e.preventDefault()
    setError('')
    setLoading(true)
    try {
      const result = await httpClient.post('/api/password/forgot', {
        email: email.trim(),
      })
      if (!result.success) {
        setError(result.message || t('resetPasswordFailed', language))
        return
      }
      setRequested(true)
      toast.success(t('resetPasswordRequested', language))
    } catch (err) {
      setError(
        err instanceof Error ? err.message : t('resetPasswordFailed', language)
      )
    } finally {
      setLoading(false)
    }
  }

  const handleReset = async (e: FormEvent) => {
    e.preventDefault()
    setError('')
    if (password !== confirmPassword) {
      setError(t('passwordRuleMatch', language))
      return
    }
    if (password.length < 8) {
      setError(t('passwordRuleMinLength', language))
      return
    }
    setLoading(true)
    try {
      const result = await httpClient.post('/api/password/reset', {
        email: email.trim(),
        code: code.trim(),
        new_password: password,
      })
      if (!result.success) {
        setError(result.message || t('resetPasswordFailed', language))
        return
      }
      toast.success(t('resetPasswordSuccess', language))
      navigate('/login')
    } catch (err) {
      setError(
        err instanceof Error ? err.message : t('resetPasswordFailed', language)
      )
    } finally {
      setLoading(false)
    }
  }

  const step = requested ? 2 : 1

  return (
    <DeepVoidBackground className="strand-auth" disableAnimation>
      <main className="flex-1 grid lg:grid-cols-2">
        <AuthBrandPanel language={language} />

        <section className="flex items-center justify-center p-6 sm:p-12 relative">
          <div className="w-full max-w-sm">
            <AuthPreferences />
            <div className="lg:hidden flex flex-col items-center gap-3 mb-10">
              <Link
                to="/"
                className="inline-flex items-center transition-opacity hover:opacity-85"
                aria-label="Strand home"
              >
                <BrandLogo />
              </Link>
            </div>

            <div className="mb-7">
              <div className="mb-3 flex items-center gap-2 text-[10.5px] font-medium uppercase tracking-[0.14em] text-strand-text-muted">
                <StepDot active={step >= 1} />
                <span className={step === 1 ? 'text-strand-gold' : ''}>
                  {t('resetStepRequest', language)}
                </span>
                <span className="h-px w-6 bg-strand-border" />
                <StepDot active={step >= 2} />
                <span className={step === 2 ? 'text-strand-gold' : ''}>
                  {t('resetStepSetPassword', language)}
                </span>
              </div>
              <h1 className="text-[26px] sm:text-3xl font-bold tracking-tight text-strand-text">
                {t('resetPasswordTitle', language)}
              </h1>
              <p className="mt-1.5 text-sm text-strand-text-muted">
                {requested
                  ? t('resetPasswordCodeHint', language)
                  : t('resetPasswordCliIntro', language)}
              </p>
            </div>

            {!requested ? (
              <form onSubmit={handleRequest} className="space-y-4">
                <div>
                  <label className={LABEL_CLASS}>{t('email', language)}</label>
                  <input
                    type="email"
                    value={email}
                    onChange={(e) => setEmail(e.target.value)}
                    className={INPUT_CLASS}
                    placeholder="you@example.com"
                    required
                    autoFocus
                    autoComplete="email"
                  />
                </div>
                {error && <ErrorBanner message={error} />}
                <button type="submit" disabled={loading} className={SUBMIT_CLASS}>
                  {loading ? (
                    <Loader2 size={16} className="animate-spin" />
                  ) : null}
                  {t('resetPasswordRequest', language)}
                  {!loading && (
                    <ArrowRight
                      size={16}
                      className="transition-transform group-hover:translate-x-0.5"
                    />
                  )}
                </button>
              </form>
            ) : (
              <form onSubmit={handleReset} className="space-y-4">
                <div>
                  <label className={LABEL_CLASS}>{t('email', language)}</label>
                  <div className="flex items-center justify-between rounded-lg border border-strand-border bg-strand-bg-lighter px-4 py-[11px] text-[14px] text-strand-text-muted">
                    <span className="truncate">{email}</span>
                    <button
                      type="button"
                      onClick={() => {
                        setRequested(false)
                        setCode('')
                        setError('')
                      }}
                      className="shrink-0 text-xs text-strand-text-muted hover:text-strand-gold transition-colors"
                    >
                      {t('resetPasswordResend', language)}
                    </button>
                  </div>
                </div>
                <div>
                  <label className={LABEL_CLASS}>
                    {t('resetPasswordCode', language)}
                  </label>
                  <input
                    type="text"
                    value={code}
                    onChange={(e) => setCode(e.target.value.toUpperCase())}
                    className={`${INPUT_CLASS} font-mono tracking-[0.3em] placeholder:font-sans placeholder:tracking-normal`}
                    placeholder={t('resetPasswordCodePlaceholder', language)}
                    maxLength={8}
                    required
                    autoFocus
                    autoComplete="one-time-code"
                  />
                </div>
                <div>
                  <label className={LABEL_CLASS}>
                    {t('newPassword', language)}
                  </label>
                  <div className="relative">
                    <input
                      type={showPassword ? 'text' : 'password'}
                      value={password}
                      onChange={(e) => setPassword(e.target.value)}
                      className={`${INPUT_CLASS} pr-11`}
                      placeholder="••••••••"
                      required
                      autoComplete="new-password"
                    />
                    <button
                      type="button"
                      onClick={() => setShowPassword(!showPassword)}
                      className="absolute right-3 top-1/2 -translate-y-1/2 text-strand-text-muted hover:text-strand-text transition-colors"
                      aria-label={
                        showPassword ? 'Hide password' : 'Show password'
                      }
                    >
                      {showPassword ? <EyeOff size={16} /> : <Eye size={16} />}
                    </button>
                  </div>
                  <p className="mt-1.5 text-xs text-strand-text-muted">
                    {t('passwordRuleMinLength', language)}
                  </p>
                </div>
                <div>
                  <label className={LABEL_CLASS}>
                    {t('confirmPassword', language)}
                  </label>
                  <input
                    type={showPassword ? 'text' : 'password'}
                    value={confirmPassword}
                    onChange={(e) => setConfirmPassword(e.target.value)}
                    className={INPUT_CLASS}
                    placeholder="••••••••"
                    required
                    autoComplete="new-password"
                  />
                </div>
                {error && <ErrorBanner message={error} />}
                <button type="submit" disabled={loading} className={SUBMIT_CLASS}>
                  {loading ? (
                    <Loader2 size={16} className="animate-spin" />
                  ) : null}
                  {t('resetPasswordButton', language)}
                </button>
              </form>
            )}

            <div className="mt-6 rounded-lg border border-strand-border bg-strand-bg-lighter p-3">
              <p className="mb-2 text-xs leading-relaxed text-strand-text-muted">
                {t('resetPasswordCliAlt', language)}
              </p>
              <div className="flex items-center justify-between gap-3 rounded-md border border-strand-border bg-strand-bg-deeper px-3 py-2 font-mono text-[11px]">
                <code className="break-all text-strand-gold">
                  {RESET_PASSWORD_COMMAND}
                </code>
                <button
                  type="button"
                  onClick={handleCopy}
                  className="shrink-0 text-strand-text-muted hover:text-strand-text transition-colors"
                  aria-label={t('copy', language)}
                >
                  {copied ? (
                    <Check className="w-3.5 h-3.5 text-strand-success" />
                  ) : (
                    <Copy className="w-3.5 h-3.5" />
                  )}
                </button>
              </div>
            </div>

            <div className="mt-8 pt-5 border-t border-strand-border flex items-center justify-between text-[11px]">
              <button
                type="button"
                onClick={() => navigate('/login')}
                className="inline-flex items-center gap-1.5 text-strand-text-muted transition-colors hover:text-strand-gold"
              >
                <ArrowLeft size={12} />
                {t('backToLogin', language)}
              </button>
              <button
                type="button"
                onClick={() => navigate('/register')}
                className="text-strand-text-muted transition-colors hover:text-strand-gold"
              >
                {t('registerNow', language)}
              </button>
            </div>
          </div>
        </section>
      </main>
    </DeepVoidBackground>
  )
}

function StepDot({ active }: { active: boolean }) {
  return (
    <span
      className={`h-1.5 w-1.5 rounded-full ${
        active ? 'bg-strand-gold' : 'bg-strand-border'
      }`}
    />
  )
}

function ErrorBanner({ message }: { message: string }) {
  return (
    <div className="flex items-start gap-2 rounded-lg border border-strand-danger/25 bg-strand-danger/8 px-3 py-2.5 text-xs text-strand-danger">
      <span className="text-strand-danger font-bold mt-px">!</span>
      <span className="leading-relaxed">{message}</span>
    </div>
  )
}
