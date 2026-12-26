import { AuthPreferences } from './AuthPreferences'
import React, { useEffect, useState } from 'react'
import { ArrowRight, Eye, EyeOff, Loader2 } from 'lucide-react'
import { Link, useNavigate } from 'react-router'
import PasswordChecklist from 'react-password-checklist'
import { toast } from 'sonner'
import { useAuth } from '../../contexts/AuthContext'
import { useLanguage } from '../../contexts/LanguageContext'
import { t } from '../../i18n/translations'
import { getSystemConfig } from '../../lib/config'
import { BrandLogo } from '../common/BrandLogo'
import { DeepVoidBackground } from '../common/DeepVoidBackground'
import { WhitelistFullPage } from '../common/WhitelistFullPage'
import { AuthBrandPanel } from './AuthBrandPanel'

const LABEL_CLASS =
  'block text-[10.5px] font-medium uppercase tracking-[0.14em] text-strand-text-muted mb-2'
const INPUT_CLASS =
  'w-full bg-strand-bg-lighter border border-strand-border rounded-lg px-4 py-[11px] text-[14px] text-strand-text placeholder-strand-text-muted focus:outline-hidden focus:border-strand-gold/50 focus:ring-2 focus:ring-strand-gold/20 transition-all'

function isWhitelistError(msg: string) {
  const lowerMsg = msg.toLowerCase()
  return (
    lowerMsg.includes('whitelist') ||
    lowerMsg.includes('capacity') ||
    lowerMsg.includes('limit') ||
    lowerMsg.includes('permission denied')
  )
}

export function RegisterPage() {
  const { language } = useLanguage()
  const { register } = useAuth()
  const navigate = useNavigate()
  const [view, setView] = useState<'register' | 'whitelist-full'>('register')
  const [email, setEmail] = useState('')
  const [password, setPassword] = useState('')
  const [confirmPassword, setConfirmPassword] = useState('')
  const [betaCode, setBetaCode] = useState('')
  const [betaMode, setBetaMode] = useState(false)
  const [error, setError] = useState('')
  const [loading, setLoading] = useState(false)
  const [passwordValid, setPasswordValid] = useState(false)
  const [showPassword, setShowPassword] = useState(false)
  const [showConfirmPassword, setShowConfirmPassword] = useState(false)

  useEffect(() => {
    getSystemConfig()
      .then((config) => {
        setBetaMode(config.beta_mode || false)
      })
      .catch((err) => {
        console.error('Failed to fetch system config:', err)
      })
  }, [])

  if (view === 'whitelist-full') {
    return <WhitelistFullPage onBack={() => setView('register')} />
  }

  const handleRegister = async (e: React.FormEvent) => {
    e.preventDefault()
    setError('')

    if (!passwordValid) {
      setError(t('passwordNotMeetRequirements', language))
      return
    }

    if (betaMode && !betaCode.trim()) {
      setError(t('betaCodeRequired', language))
      return
    }

    setLoading(true)
    try {
      const result = await register(
        email,
        password,
        betaCode.trim() || undefined
      )
      if (!result.success) {
        const msg = result.message || t('registrationFailed', language)
        if (isWhitelistError(msg)) {
          setView('whitelist-full')
          return
        }
        setError(msg)
        toast.error(msg)
      }
      // success path is handled in AuthContext (auto login + navigation)
    } catch (e) {
      const msg =
        e instanceof Error ? e.message : t('registrationFailed', language)
      if (isWhitelistError(msg)) {
        setView('whitelist-full')
        return
      }
      setError(msg)
      toast.error(msg)
    } finally {
      setLoading(false)
    }
  }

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
              <h1 className="text-[26px] sm:text-3xl font-bold tracking-tight text-strand-text">
                {t('registerTitle', language)}
              </h1>
              <p className="mt-1.5 text-sm text-strand-text-muted">
                {t('registerSubtitle', language)}
              </p>
            </div>

            <form onSubmit={handleRegister} className="space-y-4">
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

              <div>
                <label className={LABEL_CLASS}>
                  {t('password', language)}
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
              </div>

              <div>
                <label className={LABEL_CLASS}>
                  {t('confirmPassword', language)}
                </label>
                <div className="relative">
                  <input
                    type={showConfirmPassword ? 'text' : 'password'}
                    value={confirmPassword}
                    onChange={(e) => setConfirmPassword(e.target.value)}
                    className={`${INPUT_CLASS} pr-11`}
                    placeholder="••••••••"
                    required
                    autoComplete="new-password"
                  />
                  <button
                    type="button"
                    onClick={() => setShowConfirmPassword(!showConfirmPassword)}
                    className="absolute right-3 top-1/2 -translate-y-1/2 text-strand-text-muted hover:text-strand-text transition-colors"
                    aria-label={
                      showConfirmPassword ? 'Hide password' : 'Show password'
                    }
                  >
                    {showConfirmPassword ? (
                      <EyeOff size={16} />
                    ) : (
                      <Eye size={16} />
                    )}
                  </button>
                </div>
              </div>

              <div className="rounded-lg border border-strand-border bg-strand-bg-lighter px-3 py-2.5">
                <div className="mb-2 text-[10.5px] font-medium uppercase tracking-[0.14em] text-strand-text-muted">
                  {t('passwordRequirements', language)}
                </div>
                <div className="text-xs text-strand-text-muted">
                  <PasswordChecklist
                    rules={[
                      'minLength',
                      'capital',
                      'lowercase',
                      'number',
                      'specialChar',
                      'match',
                    ]}
                    minLength={8}
                    value={password}
                    valueAgain={confirmPassword}
                    messages={{
                      minLength: t('passwordRuleMinLength', language),
                      capital: t('passwordRuleUppercase', language),
                      lowercase: t('passwordRuleLowercase', language),
                      number: t('passwordRuleNumber', language),
                      specialChar: t('passwordRuleSpecial', language),
                      match: t('passwordRuleMatch', language),
                    }}
                    className="grid grid-cols-1 gap-y-1 sm:grid-cols-2 sm:gap-x-4"
                    onChange={(isValid: boolean) => setPasswordValid(isValid)}
                    iconSize={10}
                  />
                </div>
              </div>

              {betaMode && (
                <div>
                  <label className={LABEL_CLASS}>
                    {t('betaCodeLabel', language)}
                  </label>
                  <input
                    type="text"
                    value={betaCode}
                    onChange={(e) =>
                      setBetaCode(
                        e.target.value.replace(/[^a-z0-9]/gi, '').toLowerCase()
                      )
                    }
                    className={`${INPUT_CLASS} tracking-widest`}
                    placeholder="XXXXXX"
                    maxLength={6}
                    required
                  />
                  <p className="mt-1.5 text-xs text-strand-text-muted">
                    {t('betaCodeHint', language)}
                  </p>
                </div>
              )}

              {error && (
                <div className="flex items-start gap-2 rounded-lg border border-strand-danger/25 bg-strand-danger/8 px-3 py-2.5 text-xs text-strand-danger">
                  <span className="text-strand-danger font-bold mt-px">!</span>
                  <span className="leading-relaxed">{error}</span>
                </div>
              )}

              <button
                type="submit"
                disabled={
                  loading || (betaMode && !betaCode.trim()) || !passwordValid
                }
                className="group mt-2 flex w-full items-center justify-center gap-2 rounded-lg bg-strand-gold py-[11px] text-sm font-semibold text-strand-bg transition-all hover:bg-strand-gold-highlight active:scale-[0.98] disabled:cursor-not-allowed disabled:opacity-60"
              >
                {loading ? (
                  <>
                    <Loader2 size={16} className="animate-spin" />
                    {t('creatingAccount', language)}
                  </>
                ) : (
                  <>
                    {t('createAccount', language)}
                    <ArrowRight
                      size={16}
                      className="transition-transform group-hover:translate-x-0.5"
                    />
                  </>
                )}
              </button>
            </form>

            <p className="mt-5 text-center text-sm text-strand-text-muted">
              {t('hasAccount', language)}{' '}
              <button
                type="button"
                onClick={() => navigate('/login')}
                className="text-strand-gold hover:text-strand-gold-highlight transition-colors"
              >
                {t('loginNow', language)}
              </button>
            </p>

            <div className="mt-8 pt-5 border-t border-strand-border flex items-center justify-between text-[11px]">
              <span className="text-strand-text-muted">Local workspace</span>
              <button
                type="button"
                onClick={() => navigate('/')}
                className="text-strand-text-muted transition-colors hover:text-strand-gold"
              >
                {t('backToHome', language)}
              </button>
            </div>
          </div>
        </section>
      </main>
    </DeepVoidBackground>
  )
}
