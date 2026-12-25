import {
  Navigate,
  Route,
  Routes,
  useLocation,
  useNavigate,
  useSearchParams,
} from 'react-router'
import {
  buildDashboardPath,
  LEGACY_HASH_ROUTES,
  ROUTES,
  type Page,
} from './paths'
import { useEffect, useState, type ReactNode } from 'react'
import type {
  AccountInfo,
  DecisionRecord,
  Position,
  SystemStatus,
  TraderInfo,
} from '../types'
import { useLanguage } from '../contexts/LanguageContext'
import { useNetwork } from '../contexts/NetworkContext'
import { t } from '../i18n/translations'
import { AnimatePresence, motion } from 'framer-motion'
import useSWR from 'swr'
import { api } from '../lib/api'
import { exchangeOnNetwork } from '../lib/marketNetwork'
import HeaderBar from '../components/common/HeaderBar'
import { SiteFooter } from '../components/common/SiteFooter'
import { BeginnerOnboardingPage } from '../pages/BeginnerOnboardingPage'
import { AITradersPage } from '../components/trader/AITradersPage'
import TerminalDashboard from '../components/terminal/TerminalDashboard'
import { useSystemConfig } from '../hooks/useSystemConfig'
import { SetupPage } from '../components/modals/SetupPage'
import { LandingPage } from '../pages/LandingPage'
import { PricingPage } from '../pages/PricingPage'
import { useAuth } from '../contexts/AuthContext'
import { TradingPlanningPage } from '../pages/TradingPlanningPage'
import { AIChatPage } from '../pages/AIChatPage'
import { LoginPage } from '../components/auth/LoginPage'
import { RegisterPage } from '../components/auth/RegisterPage'
import { ResetPasswordPage } from '../components/auth/ResetPasswordPage'
import { FAQPage } from '../pages/FAQPage'
import { MarketsRedirect } from './MarketsRedirect'
import { SettingsPage } from '../pages/SettingsPage'
import { CompetitionPage } from '../components/trader/CompetitionPage'
import { TraderLaunchGuestPage } from '../components/trader/TraderLaunchGuestPage'
import StrategyStudioPage from '../pages/StrategyStudioPage'
import {
  getUserMode,
  hasCompletedBeginnerOnboarding,
} from '../lib/onboarding'

function LoginRedirect({ returnTo }: { returnTo: string }) {
  useEffect(() => {
    try {
      sessionStorage.setItem('returnUrl', returnTo)
    } catch {
      /* ignore */
    }
  }, [returnTo])
  return <Navigate to={ROUTES.login} replace />
}

function getTraderSlug(trader: TraderInfo) {
  const idPrefix = trader.trader_id.slice(0, 4)
  return `${trader.trader_name}-${idPrefix}`
}

function findTraderBySlug(slug: string, traderList: TraderInfo[]) {
  const lastDashIndex = slug.lastIndexOf('-')
  if (lastDashIndex === -1) {
    return traderList.find((trader) => trader.trader_name === slug)
  }

  const name = slug.slice(0, lastDashIndex)
  const idPrefix = slug.slice(lastDashIndex + 1)
  return traderList.find(
    (trader) =>
      trader.trader_name === name && trader.trader_id.startsWith(idPrefix)
  )
}

function LoadingScreen() {
  const { language } = useLanguage()

  return (
    <div className="min-h-screen flex items-center justify-center bg-strand-bg">
      <div className="text-center">
        <img
          src="/icons/strand-flow.svg"
          alt="Strand Logo"
          className="w-16 h-16 mx-auto mb-4 animate-pulse"
        />
        <p className="text-strand-text">{t('loading', language)}</p>
      </div>
    </div>
  )
}

function LegacyHashRedirect() {
  const location = useLocation()
  const navigate = useNavigate()

  useEffect(() => {
    const hashRoute = LEGACY_HASH_ROUTES[location.hash.slice(1)]
    if (!hashRoute) {
      return
    }

    if (hashRoute === location.pathname && location.hash === '') {
      return
    }

    navigate(
      {
        pathname: hashRoute,
        search: location.search,
      },
      { replace: true }
    )
  }, [location.hash, location.pathname, location.search, navigate])

  return null
}

interface AppChromeProps {
  children: ReactNode
  currentPage?: Page
  showFooter?: boolean
  wrapInMain?: boolean
  animateContent?: boolean
  extraContent?: ReactNode
}

function AppChrome({
  children,
  currentPage,
  showFooter = true,
  wrapInMain = true,
  animateContent = false,
  extraContent,
}: AppChromeProps) {
  const location = useLocation()
  const { language, setLanguage } = useLanguage()
  const { user, token, logout } = useAuth()
  const isLoggedIn = Boolean(user && token)

  const content = animateContent ? (
    <AnimatePresence mode="wait">
      <motion.div
        key={location.pathname}
        initial={{ opacity: 0, y: 8 }}
        animate={{ opacity: 1, y: 0 }}
        exit={{ opacity: 0, y: -8 }}
        transition={{ duration: 0.15, ease: 'easeOut' }}
      >
        {children}
      </motion.div>
    </AnimatePresence>
  ) : (
    children
  )

  return (
    <div className="strand-shell min-h-screen bg-strand-bg text-strand-text">
      <HeaderBar
        isLoggedIn={isLoggedIn}
        currentPage={currentPage}
        language={language}
        onLanguageChange={setLanguage}
        user={user}
        onLogout={logout}
      />

      {wrapInMain ? (
        <main className="min-h-screen pt-[var(--strand-header-height,48px)]">{content}</main>
      ) : (
        <div className="pt-[var(--strand-header-height,48px)]">{content}</div>
      )}

      {showFooter ? <SiteFooter language={language} /> : null}

      {extraContent}
    </div>
  )
}

function TradersRoute({
  showBeginnerOnboarding = false,
}: {
  showBeginnerOnboarding?: boolean
}) {
  const navigate = useNavigate()
  const { user, token } = useAuth()
  const { data: traders } = useSWR<TraderInfo[]>(
    user && token ? 'traders-route' : null,
    api.getTraders,
    {
      refreshInterval: 5000,
      shouldRetryOnError: false,
    }
  )

  return (
    <AppChrome
      currentPage="traders"
      animateContent
      extraContent={showBeginnerOnboarding ? <BeginnerOnboardingPage /> : null}
    >
      <AITradersPage
        onTraderSelect={(traderId) => {
          const trader = traders?.find((item) => item.trader_id === traderId)
          navigate(
            buildDashboardPath(trader ? getTraderSlug(trader) : undefined)
          )
        }}
      />
    </AppChrome>
  )
}

/** Beginner guide stays up until the user finishes or skips it. */
function shouldShowBeginnerGuide(forceGuide: boolean) {
  if (forceGuide) return true
  if (hasCompletedBeginnerOnboarding()) return false
  return getUserMode() === 'beginner'
}

/** /welcome shows the beginner guide only until completed, unless ?guide=1. */
function WelcomeRoute() {
  const [searchParams] = useSearchParams()
  const forceGuide = searchParams.get('guide') === '1'
  return (
    <TradersRoute
      showBeginnerOnboarding={
        forceGuide || !hasCompletedBeginnerOnboarding()
      }
    />
  )
}

function DashboardRoute() {
  const { user, token } = useAuth()
  const { isTestnet } = useNetwork()
  const navigate = useNavigate()
  const [searchParams] = useSearchParams()
  const selectedTraderSlug = searchParams.get('trader') || undefined
  const [selectedTraderId, setSelectedTraderId] = useState<string | undefined>()
  const [, setLastUpdate] = useState<string>('--:--:--')
  const [decisionsLimit] = useState(30)
  const [accountPollOff, setAccountPollOff] = useState(false)
  const [positionsPollOff, setPositionsPollOff] = useState(false)
  const [decisionsPollOff, setDecisionsPollOff] = useState(false)

  useEffect(() => {
    setAccountPollOff(false)
    setPositionsPollOff(false)
    setDecisionsPollOff(false)
  }, [selectedTraderId])

  const { data: allTraders } = useSWR<TraderInfo[]>(
    user && token ? 'traders-dashboard' : null,
    () => api.getTraders(true),
    {
      refreshInterval: 10000,
      shouldRetryOnError: false,
    }
  )

  const { data: dashboardExchanges } = useSWR(
    user && token ? 'exchanges-dashboard' : null,
    () => api.getExchangeConfigs(),
    {
      revalidateOnFocus: false,
      shouldRetryOnError: false,
    }
  )

  const traders = allTraders?.filter((tr) => {
    const ex = dashboardExchanges?.find((e) => e.id === tr.exchange_id)
    if (!ex) return !isTestnet
    return exchangeOnNetwork(ex, isTestnet)
  })

  useEffect(() => {
    if (!traders || traders.length === 0) {
      if (selectedTraderId) setSelectedTraderId(undefined)
      return
    }

    if (selectedTraderSlug) {
      const trader = findTraderBySlug(selectedTraderSlug, traders)
      const nextTraderId = trader?.trader_id || traders[0].trader_id
      if (nextTraderId !== selectedTraderId) {
        setSelectedTraderId(nextTraderId)
      }
      return
    }

    if (!selectedTraderId || !traders.some((tr) => tr.trader_id === selectedTraderId)) {
      setSelectedTraderId(traders[0].trader_id)
    }
  }, [selectedTraderId, selectedTraderSlug, traders])

  const { data: status } = useSWR<SystemStatus>(
    selectedTraderId ? `status-${selectedTraderId}` : null,
    () => api.getStatus(selectedTraderId, true),
    {
      refreshInterval: 15000,
      revalidateOnFocus: false,
      dedupingInterval: 10000,
    }
  )

  const { data: account, mutate: mutateAccount } = useSWR<AccountInfo>(
    selectedTraderId ? `account-${selectedTraderId}` : null,
    () => api.getAccount(selectedTraderId, true),
    {
      refreshInterval: accountPollOff ? 0 : 15000,
      revalidateOnFocus: false,
      dedupingInterval: 10000,
      onErrorRetry: (_err, _key, _config, revalidate, { retryCount }) => {
        if (retryCount >= 2) {
          setAccountPollOff(true)
          return
        }
        setTimeout(() => revalidate({ retryCount }), 500)
      },
      onSuccess: () => {
        if (accountPollOff) {
          setAccountPollOff(false)
        }
      },
    }
  )

  const { data: positions, mutate: mutatePositions } = useSWR<Position[]>(
    selectedTraderId ? `positions-${selectedTraderId}` : null,
    () => api.getPositions(selectedTraderId, true),
    {
      refreshInterval: positionsPollOff ? 0 : 15000,
      revalidateOnFocus: false,
      dedupingInterval: 10000,
      onErrorRetry: (_err, _key, _config, revalidate, { retryCount }) => {
        if (retryCount >= 2) {
          setPositionsPollOff(true)
          return
        }
        setTimeout(() => revalidate({ retryCount }), 500)
      },
      onSuccess: () => {
        if (positionsPollOff) {
          setPositionsPollOff(false)
        }
      },
    }
  )

  const { data: decisions } = useSWR<DecisionRecord[]>(
    selectedTraderId
      ? `decisions/latest-${selectedTraderId}-${decisionsLimit}`
      : null,
    () => api.getLatestDecisions(selectedTraderId, decisionsLimit, true),
    {
      refreshInterval: decisionsPollOff ? 0 : 30000,
      revalidateOnFocus: false,
      dedupingInterval: 20000,
      onErrorRetry: (_err, _key, _config, revalidate, { retryCount }) => {
        if (retryCount >= 2) {
          setDecisionsPollOff(true)
          return
        }
        setTimeout(() => revalidate({ retryCount }), 500)
      },
      onSuccess: () => {
        if (decisionsPollOff) {
          setDecisionsPollOff(false)
        }
      },
    }
  )

  useEffect(() => {
    if (account) {
      setLastUpdate(new Date().toLocaleTimeString())
    }
  }, [account])

  const selectedTrader = traders?.find(
    (trader) => trader.trader_id === selectedTraderId
  )

  return (
    <AppChrome currentPage="trader" animateContent>
      <TerminalDashboard
        selectedTrader={selectedTrader}
        status={status}
        account={account}
        positions={positions}
        decisions={decisions}
        traders={traders}
        selectedTraderId={selectedTraderId}
        accountFailed={accountPollOff}
        onRetryAccount={() => {
          setAccountPollOff(false)
          void mutateAccount()
        }}
        positionsFailed={positionsPollOff}
        onRetryPositions={() => {
          setPositionsPollOff(false)
          void mutatePositions()
        }}
        onTraderSelect={(traderId) => {
          setSelectedTraderId(traderId)
          const trader = traders?.find((item) => item.trader_id === traderId)
          navigate(
            buildDashboardPath(trader ? getTraderSlug(trader) : undefined),
            {
              replace: true,
            }
          )
        }}
      />
    </AppChrome>
  )
}

export function AppRoutes() {
  const { user, token, isLoading } = useAuth()
  const { config: systemConfig, loading: configLoading } = useSystemConfig()
  const { pathname, search } = useLocation()
  useEffect(() => {
    window.scrollTo({ top: 0, left: 0, behavior: 'instant' })
  }, [pathname])
  const isAuthenticated = !!user && !!token

  if (isLoading || configLoading) {
    return <LoadingScreen />
  }

  if (systemConfig && !systemConfig.initialized && !user) {
    return <SetupPage />
  }

  return (
    <>
      <LegacyHashRedirect />
      <Routes>
        <Route
          path="/planning"
          element={<Navigate to={ROUTES.planning} replace />}
        />
        <Route
          path={ROUTES.frontier}
          element={<Navigate to={ROUTES.planning} replace />}
        />
        <Route
          path={ROUTES.legacyDashboard}
          element={<Navigate to={ROUTES.portfolio} replace />}
        />
        <Route
          path={ROUTES.legacyTraders}
          element={<Navigate to={ROUTES.autopilot} replace />}
        />
        <Route
          path={ROUTES.legacyCompetition}
          element={<Navigate to={ROUTES.leaderboard} replace />}
        />
        <Route
          path={ROUTES.legacyFaq}
          element={<Navigate to={ROUTES.help} replace />}
        />
        <Route
          path={ROUTES.planning}
          element={
            isAuthenticated ? (
              <AppChrome
                currentPage="planning"
                showFooter={false}
                wrapInMain={false}
              >
                <TradingPlanningPage />
              </AppChrome>
            ) : (
              <LoginRedirect returnTo={`${ROUTES.planning}${search}`} />
            )
          }
        />

        <Route path={ROUTES.home} element={<LandingPage />} />
        <Route path={ROUTES.pricing} element={<PricingPage />} />
        <Route path={ROUTES.login} element={<LoginPage />} />
        <Route path={ROUTES.register} element={<RegisterPage />} />
        <Route path={ROUTES.resetPassword} element={<ResetPasswordPage />} />
        <Route
          path={ROUTES.setup}
          element={
            user ? (
              <Navigate to={ROUTES.welcome} replace />
            ) : systemConfig?.initialized ? (
              <Navigate to={ROUTES.login} replace />
            ) : (
              <SetupPage />
            )
          }
        />
        <Route
          path={ROUTES.help}
          element={
            <AppChrome currentPage="faq" showFooter={false} wrapInMain={false}>
              <FAQPage />
            </AppChrome>
          }
        />
        <Route
          path={`${ROUTES.markets}/:exchange/:symbol`}
          element={<MarketsRedirect />}
        />
        <Route path={ROUTES.markets} element={<MarketsRedirect />} />
        <Route
          path={ROUTES.data}
          element={<Navigate to={ROUTES.planning} replace />}
        />
        <Route
          path={ROUTES.chat}
          element={
            isAuthenticated ? (
              <AppChrome currentPage="chat" showFooter={false} wrapInMain={false}>
                <AIChatPage />
              </AppChrome>
            ) : (
              <LoginRedirect returnTo={ROUTES.chat} />
            )
          }
        />
        <Route
          path={ROUTES.settings}
          element={
            isAuthenticated ? (
              <AppChrome showFooter={false}>
                <SettingsPage />
              </AppChrome>
            ) : (
              <LoginRedirect returnTo={ROUTES.settings} />
            )
          }
        />
        <Route
          path={ROUTES.welcome}
          element={
            isAuthenticated ? (
              <WelcomeRoute />
            ) : (
              <LoginRedirect returnTo={ROUTES.welcome} />
            )
          }
        />
        <Route
          path={ROUTES.leaderboard}
          element={
            <AppChrome currentPage="competition" animateContent>
              <CompetitionPage />
            </AppChrome>
          }
        />
        <Route
          path={ROUTES.autopilot}
          element={
            isAuthenticated ? (
              <TradersRoute
                showBeginnerOnboarding={shouldShowBeginnerGuide(false)}
              />
            ) : (
              <AppChrome
                currentPage="traders"
                showFooter={false}
                animateContent
              >
                <TraderLaunchGuestPage />
              </AppChrome>
            )
          }
        />
        <Route
          path={ROUTES.portfolio}
          element={
            isAuthenticated ? (
              <DashboardRoute />
            ) : (
              <LoginRedirect returnTo={ROUTES.portfolio} />
            )
          }
        />
        <Route
          path={ROUTES.strategy}
          element={
            isAuthenticated ? (
              <AppChrome currentPage="strategy" animateContent>
                <StrategyStudioPage />
              </AppChrome>
            ) : (
              <LoginRedirect returnTo={ROUTES.strategy} />
            )
          }
        />
        <Route path="*" element={<Navigate to={ROUTES.home} replace />} />
      </Routes>
    </>
  )
}
