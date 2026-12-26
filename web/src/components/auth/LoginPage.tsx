import { AuthPreferences } from './AuthPreferences'
import { BrandLogo } from '../common/BrandLogo'
import React, { useState, useEffect } from 'react'
import { Eye, EyeOff, Loader2, ArrowRight } from 'lucide-react'
import { Link, useNavigate } from 'react-router'
import { toast } from 'sonner'
import { useAuth } from '../../contexts/AuthContext'
import { useLanguage } from '../../contexts/LanguageContext'
import { t } from '../../i18n/translations'
import { DeepVoidBackground } from '../common/DeepVoidBackground'
import { AuthBrandPanel } from './AuthBrandPanel'

export function LoginPage() {
  const { language } = useLanguage()
  const { login } = useAuth()
  const navigate = useNavigate()
  const [email, setEmail] = useState('')
  const [password, setPassword] = useState('')
  const [showPassword, setShowPassword] = useState(false)
  const [error, setError] = useState('')
  const [loading, setLoading] = useState(false)
  const [expiredToastId, setExpiredToastId] = useState<string | number | null>(
    null
  )

  useEffect(() => {
    // Only wipe local auth when we arrived here because a request returned 401.
    // Clearing on every /login visit made the UI look "logged in" then suddenly
    // "please sign in" after wallet/nav actions bounced the user here.
    if (sessionStorage.getItem('from401') === 'true') {
      localStorage.removeItem('auth_token')
      localStorage.removeItem('auth_user')
      localStorage.removeItem('user_id')
      const id = toast.warning(t('sessionExpired', language), {
        duration: Infinity,
      })
      setExpiredToastId(id)
      sessionStorage.removeItem('from401')
    }
  }, [language])

  // Account wipe was removed from the public API (it was an unauthenticated
  // destructive endpoint). It now runs as a local CLI command on the server,
  // so we surface the instruction instead of calling an endpoint.
  const handleResetAccount = () => {
    toast(t('resetAccountCliIntro', language), {
      description: 'strand reset-account',
      duration: 10000,
    })
  }

  const handleLogin = async (e: React.FormEvent) => {
    e.preventDefault()
    setError('')
    setLoading(true)
    const result = await login(email, password)
    setLoading(false)
    if (result.success) {
      if (expiredToastId) toast.dismiss(expiredToastId)
    } else {
      const msg = result.message || t('loginFailed', language)
      setError(msg)
      toast.error(msg)
    }
  }

  return (
    <DeepVoidBackground className="strand-auth" disableAnimation>
      {/* Self-contained centering grid — works regardless of parent flex setup */}
      <main className="flex-1 grid lg:grid-cols-2">
        <AuthBrandPanel language={language} />

        {/* ───────── RIGHT: form panel ───────── */}
        <section className="flex items-center justify-center p-6 sm:p-12 relative">
          <div className="w-full max-w-sm">
            <AuthPreferences />
            {/* Mobile brand */}
            <div className="lg:hidden flex flex-col items-center gap-3 mb-10">
              <Link
                to="/"
                className="inline-flex items-center transition-opacity hover:opacity-85"
                aria-label="Strand home"
              >
                <BrandLogo />
              </Link>
            </div>

            {/* Form header */}
            <div className="mb-7">
              <h1 className="text-[26px] sm:text-3xl font-bold tracking-tight text-strand-text">
                {t('signIn', language)}
              </h1>
              <p className="mt-1.5 text-sm text-strand-text-muted">
                {t('continueWithEmail', language)}
              </p>
            </div>

            {/* Form */}
            <form onSubmit={handleLogin} className="space-y-4">
              {/* Email */}
              <div>
                <label className="block text-[10.5px] font-medium uppercase tracking-[0.14em] text-strand-text-muted mb-2">
                  {t('email', language)}
                </label>
                <input
                  type="email"
                  value={email}
                  onChange={(e) => setEmail(e.target.value)}
                  className="w-full bg-strand-bg-lighter border border-strand-border rounded-lg px-4 py-[11px] text-[14px] text-strand-text placeholder-strand-text-muted focus:outline-hidden focus:border-strand-gold/50 focus:bg-strand-bg-lighter focus:ring-2 focus:ring-strand-gold/20 transition-all"
                  placeholder="you@example.com"
                  required
                  autoFocus
                  autoComplete="email"
                />
              </div>

              {/* Password */}
              <div>
                <div className="flex items-center justify-between mb-2">
                  <label className="text-[10.5px] font-medium uppercase tracking-[0.14em] text-strand-text-muted">
                    {t('password', language)}
                  </label>
                  <button
                    type="button"
                    onClick={() => navigate('/reset-password')}
                    className="text-xs text-strand-text-muted hover:text-strand-gold transition-colors"
                  >
                    {t('forgotPassword', language)}
                  </button>
                </div>
                <div className="relative">
                  <input
                    type={showPassword ? 'text' : 'password'}
                    value={password}
                    onChange={(e) => setPassword(e.target.value)}
                    className="w-full bg-strand-bg-lighter border border-strand-border rounded-lg px-4 py-[11px] pr-11 text-[14px] text-strand-text placeholder-strand-text-muted focus:outline-hidden focus:border-strand-gold/50 focus:bg-strand-bg-lighter focus:ring-2 focus:ring-strand-gold/20 transition-all"
                    placeholder="••••••••"
                    required
                    autoComplete="current-password"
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

              {/* Error banner */}
              {error && (
                <div className="flex items-start gap-2 rounded-lg border border-strand-danger/25 bg-strand-danger/8 px-3 py-2.5 text-xs text-strand-danger">
                  <span className="text-strand-danger font-bold mt-px">!</span>
                  <span className="leading-relaxed">{error}</span>
                </div>
              )}

              {/* Submit */}
              <button
                type="submit"
                disabled={loading}
                className="group mt-2 flex w-full items-center justify-center gap-2 rounded-lg bg-strand-gold py-[11px] text-sm font-semibold text-strand-bg transition-all hover:bg-strand-gold-highlight active:scale-[0.98] disabled:cursor-not-allowed disabled:opacity-60"
              >
                {loading ? (
                  <>
                    <Loader2 size={16} className="animate-spin" />
                    {t('loggingIn', language)}
                  </>
                ) : (
                  <>
                    {t('signIn', language)}
                    <ArrowRight
                      size={16}
                      className="transition-transform group-hover:translate-x-0.5"
                    />
                  </>
                )}
              </button>
            </form>

            <p className="mt-5 text-center text-sm text-strand-text-muted">
              {t('noAccount', language)}{' '}
              <button
                type="button"
                onClick={() => navigate('/register')}
                className="text-strand-gold hover:text-strand-gold-highlight transition-colors"
              >
                {t('registerNow', language)}
              </button>
            </p>

            {/* Footer */}
            <div className="mt-8 pt-5 border-t border-strand-border flex items-center justify-between text-[11px]">
              <span className="text-strand-text-muted">Local workspace</span>
              <button
                type="button"
                onClick={handleResetAccount}
                className="text-strand-text-muted transition-colors hover:text-strand-danger"
              >
                {t('forgotAccount', language)}
              </button>
            </div>
          </div>
        </section>
      </main>
    </DeepVoidBackground>
  )
}