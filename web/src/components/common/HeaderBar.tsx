import { useState, useEffect, useRef } from 'react'
import { useLocation, useNavigate } from 'react-router'
import {
  Check,
  ChevronDown,
  Settings,
  LogOut,
  ExternalLink,
  Menu,
  Monitor,
  Moon,
  Search,
  Sun,
  X,
} from 'lucide-react'
import { t, type Language } from '../../i18n/translations'
import { LANGUAGE_OPTIONS } from '../../i18n/languages'
import { OFFICIAL_LINKS } from '../../constants/branding'
import { getCurrentPageForPath, ROUTES, type Page } from '../../router/paths'
import { useTheme } from '../../contexts/ThemeContext'
import { useNetwork } from '../../contexts/NetworkContext'
import { HyperliquidWalletConnect } from './HyperliquidWalletConnect'
import { BrandLogo } from './BrandLogo'
import { MarketSearch } from './MarketSearch'
import { rememberGuestReturn } from '../../lib/guest'

interface HeaderBarProps {
  isLoggedIn?: boolean
  isHomePage?: boolean
  currentPage?: Page
  language?: Language
  onLanguageChange?: (lang: Language) => void
  user?: { email: string } | null
  onLogout?: () => void
  onPageChange?: (page: Page) => void
}

type NavTab = {
  page: Page
  path: string
  label: string
  auth: boolean
}


export default function HeaderBar({
  isLoggedIn = false,
  currentPage,
  language = 'en',
  onLanguageChange,
  user,
  onLogout,
  onPageChange,
}: HeaderBarProps) {
  const { theme, resolvedTheme, cycleTheme } = useTheme()
  const { network, setNetwork } = useNetwork()
  const navigate = useNavigate()
  const location = useLocation()
  const [menuOpen, setMenuOpen] = useState(false)
  const [userOpen, setUserOpen] = useState(false)
  const [moreOpen, setMoreOpen] = useState(false)
  const [langOpen, setLangOpen] = useState(false)
  const [searchOpen, setSearchOpen] = useState(false)
  const userRef = useRef<HTMLDivElement>(null)
  const moreRef = useRef<HTMLDivElement>(null)
  const langRef = useRef<HTMLDivElement>(null)
  const menuRef = useRef<HTMLElement>(null)
  const resolvedPage = currentPage ?? getCurrentPageForPath(location.pathname)

  // Primary IA follows Hyperliquid: Trade first; market switching lives on Trade.
  const primaryTabs: NavTab[] = [
    {
      page: 'planning',
      path: ROUTES.planning,
      label: t('tradeNav', language),
      auth: false,
    },
    {
      page: 'trader',
      path: ROUTES.portfolio,
      label: t('portfolioNav', language),
      auth: false,
    },
    {
      page: 'traders',
      path: ROUTES.autopilot,
      label: t('autopilotNav', language),
      // Guest sees launch guide; runners need login.
      auth: false,
    },
    {
      page: 'strategy',
      path: ROUTES.strategy,
      label: t('strategyNav', language),
      auth: false,
    },
    {
      page: 'competition',
      path: ROUTES.leaderboard,
      label: t('leaderboardNav', language),
      // Leaderboard is a public board (opt-in traders only).
      auth: false,
    },
  ]

  const moreTabs: NavTab[] = [
    {
      page: 'chat',
      path: ROUTES.chat,
      label: t('chatNav', language),
      auth: false,
    },
    {
      page: 'pricing',
      path: ROUTES.pricing,
      label: t('pricingNav', language),
      auth: false,
    },
    {
      page: 'faq',
      path: ROUTES.help,
      label: t('helpNav', language),
      auth: false,
    },
  ]

  const visiblePrimary = primaryTabs.filter((tab) => isLoggedIn || !tab.auth)
  const visibleMore = moreTabs.filter((tab) => isLoggedIn || !tab.auth)
  const moreActive = visibleMore.some((tab) => tab.page === resolvedPage)

  useEffect(() => {
    const close = (event: MouseEvent) => {
      const target = event.target as Node
      if (userRef.current && !userRef.current.contains(target)) setUserOpen(false)
      if (moreRef.current && !moreRef.current.contains(target)) setMoreOpen(false)
      if (langRef.current && !langRef.current.contains(target)) setLangOpen(false)
      if (menuRef.current && !menuRef.current.contains(target)) setMenuOpen(false)
    }
    const escape = (event: KeyboardEvent) => {
      if (event.key === 'Escape') {
        setUserOpen(false)
        setMoreOpen(false)
        setLangOpen(false)
        setMenuOpen(false)
        setSearchOpen(false)
      }
    }
    const shortcut = (event: KeyboardEvent) => {
      if ((event.metaKey || event.ctrlKey) && event.key.toLowerCase() === 'k') {
        event.preventDefault()
        setSearchOpen(true)
      }
    }
    document.addEventListener('mousedown', close)
    document.addEventListener('keydown', escape)
    document.addEventListener('keydown', shortcut)
    return () => {
      document.removeEventListener('mousedown', close)
      document.removeEventListener('keydown', escape)
      document.removeEventListener('keydown', shortcut)
    }
  }, [])

  useEffect(() => {
    setMenuOpen(false)
    setUserOpen(false)
    setMoreOpen(false)
    setLangOpen(false)
    setSearchOpen(false)
  }, [location.pathname])

  const open = (tab: NavTab) => {
    onPageChange?.(tab.page)
    navigate(tab.path)
    setMoreOpen(false)
    setMenuOpen(false)
  }

  return (
    <nav
      className="header-bar strand-navigation"
      aria-label="Main navigation"
      ref={menuRef}
    >
      <div className="strand-navigation-inner">
        <button
          className="strand-home"
          onClick={() => navigate(ROUTES.home)}
          aria-label="Strand home"
        >
          <BrandLogo />
        </button>

        <div className={`strand-nav-links lg:flex ${menuOpen ? 'is-open' : ''}`}>
          {visiblePrimary.map((tab) => (
            <button
              key={tab.page}
              type="button"
              onClick={() => open(tab)}
              aria-current={resolvedPage === tab.page ? 'page' : undefined}
              className="strand-nav-link whitespace-nowrap"
            >
              {tab.label}
            </button>
          ))}

          {visibleMore.length > 0 && (
          <div className="strand-nav-more" ref={moreRef}>
            <button
              type="button"
              className="strand-nav-link strand-nav-more-trigger whitespace-nowrap"
              aria-expanded={moreOpen}
              aria-haspopup="menu"
              aria-controls="strand-more-menu"
              aria-current={moreActive ? 'page' : undefined}
              onClick={() => setMoreOpen((openState) => !openState)}
            >
              {t('moreNav', language)}
              <ChevronDown size={14} />
            </button>
            {moreOpen && (
              <div
                className="strand-more-menu"
                id="strand-more-menu"
                role="menu"
              >
                {visibleMore.map((tab) => (
                  <button
                    key={tab.page}
                    type="button"
                    role="menuitem"
                    aria-current={resolvedPage === tab.page ? 'page' : undefined}
                    onClick={() => open(tab)}
                  >
                    {tab.label}
                  </button>
                ))}
                {!isLoggedIn && (
                  <button
                    type="button"
                    role="menuitem"
                    onClick={() => {
                      navigate(ROUTES.settings)
                      setMoreOpen(false)
                      setMenuOpen(false)
                    }}
                  >
                    {t('settingsTitle', language)}
                  </button>
                )}
              </div>
            )}
          </div>
          )}

          {/* Mobile drawer also lists More destinations flat */}
          <div className="strand-nav-more-mobile">
            {visibleMore.map((tab) => (
              <button
                key={`mobile-${tab.page}`}
                type="button"
                onClick={() => open(tab)}
                aria-current={resolvedPage === tab.page ? 'page' : undefined}
                className="strand-nav-link whitespace-nowrap"
              >
                {tab.label}
              </button>
            ))}
          </div>
        </div>

        <div id="dash-header-slot" />

        <div className="strand-navigation-actions">
          <button
            type="button"
            className="strand-nav-search"
            aria-label={t('searchMarketsAria', language)}
            onClick={() => setSearchOpen(true)}
          >
            <Search size={14} />
            <span>{t('searchNav', language)}</span>
            <kbd>⌘K</kbd>
          </button>
          <div
            className="strand-pref-controls"
            aria-label={t('preferences', language)}
          >
            <div
              className="inline-flex items-center rounded-lg border border-strand-border/60 bg-strand-bg-deeper p-0.5 text-xs"
              role="group"
              aria-label={t('networkSwitchLabel', language)}
            >
              <button
                type="button"
                aria-pressed={network === 'mainnet'}
                onClick={() => setNetwork('mainnet')}
                className={`inline-flex items-center gap-1.5 rounded-md px-2 py-1 font-medium transition-colors whitespace-nowrap ${
                  network === 'mainnet'
                    ? 'bg-emerald-500/15 text-emerald-400 shadow-xs'
                    : 'text-strand-text-muted hover:text-strand-text'
                }`}
              >
                <span
                  className={`h-1.5 w-1.5 rounded-full ${
                    network === 'mainnet'
                      ? 'bg-emerald-400'
                      : 'bg-strand-text-muted/40'
                  }`}
                />
                {t('networkMainnet', language)}
              </button>
              <button
                type="button"
                aria-pressed={network === 'testnet'}
                onClick={() => setNetwork('testnet')}
                className={`inline-flex items-center gap-1.5 rounded-md px-2 py-1 font-medium transition-colors whitespace-nowrap ${
                  network === 'testnet'
                    ? 'bg-amber-500/20 text-amber-400 shadow-xs'
                    : 'text-strand-text-muted hover:text-strand-text'
                }`}
              >
                <span
                  className={`h-1.5 w-1.5 rounded-full ${
                    network === 'testnet'
                      ? 'bg-amber-400'
                      : 'bg-strand-text-muted/40'
                  }`}
                />
                {t('networkTestnet', language)}
              </button>
            </div>
            <div className="strand-lang-menu" ref={langRef}>
              <button
                type="button"
                id="strand-lang-select"
                className="strand-lang-select"
                aria-label={t('language', language)}
                aria-haspopup="listbox"
                aria-expanded={langOpen}
                onClick={() => {
                  setLangOpen((open) => !open)
                  setUserOpen(false)
                  setMoreOpen(false)
                }}
              >
                {LANGUAGE_OPTIONS.find((opt) => opt.value === language)?.label ||
                  'English'}
                <ChevronDown size={14} />
              </button>
              {langOpen && (
                <div
                  className="strand-lang-dropdown"
                  role="listbox"
                  aria-label={t('language', language)}
                >
                  {LANGUAGE_OPTIONS.map((opt) => {
                    const selected = opt.value === language
                    return (
                      <button
                        key={opt.value}
                        type="button"
                        role="option"
                        aria-selected={selected}
                        className={selected ? 'is-selected' : undefined}
                        onClick={() => {
                          onLanguageChange?.(opt.value)
                          setLangOpen(false)
                        }}
                      >
                        <span translate="no">{opt.label}</span>
                        {selected && <Check size={14} />}
                      </button>
                    )
                  })}
                </div>
              )}
            </div>
            <button
              type="button"
              className="strand-theme-toggle"
              aria-label={
                theme === 'system'
                  ? t('themeSystem', language)
                  : resolvedTheme === 'dark'
                    ? t('themeDark', language)
                    : t('themeLight', language)
              }
              title={`${t('themeCycleHint', language)} (${
                theme === 'system'
                  ? t('themeSystem', language)
                  : resolvedTheme === 'dark'
                    ? t('themeDark', language)
                    : t('themeLight', language)
              })`}
              onClick={cycleTheme}
            >
              {theme === 'system' ? (
                <Monitor size={16} />
              ) : resolvedTheme === 'dark' ? (
                <Moon size={16} />
              ) : (
                <Sun size={16} />
              )}
            </button>
          </div>

          {isLoggedIn ? (
            <div className="strand-nav-wallet">
              <HyperliquidWalletConnect
                language={language}
                isLoggedIn={isLoggedIn}
              />
            </div>
          ) : null}

          {isLoggedIn && user ? (
            <div className="strand-user" ref={userRef}>
              <button
                className="strand-user-button"
                aria-label={`Account menu for ${user.email}`}
                aria-expanded={userOpen}
                aria-controls="strand-user-menu"
                onClick={() => setUserOpen(!userOpen)}
              >
                <span className="strand-user-avatar">
                  {user.email[0].toUpperCase()}
                </span>
                <ChevronDown size={14} />
              </button>
              {userOpen && (
                <div className="strand-user-menu" id="strand-user-menu">
                  <div className="strand-user-identity">
                    <small>Signed in as</small>
                    <strong>{user.email}</strong>
                  </div>
                  <button
                    onClick={() => {
                      navigate(ROUTES.settings)
                      setUserOpen(false)
                    }}
                  >
                    <Settings size={16} /> {t('settingsTitle', language)}
                  </button>
                  {[
                    OFFICIAL_LINKS.github
                      ? { name: 'GitHub', href: OFFICIAL_LINKS.github }
                      : null,
                    OFFICIAL_LINKS.discord
                      ? { name: 'Discord', href: OFFICIAL_LINKS.discord }
                      : null,
                    OFFICIAL_LINKS.telegram
                      ? { name: 'Telegram', href: OFFICIAL_LINKS.telegram }
                      : null,
                  ]
                    .filter(Boolean)
                    .map((link) => (
                      <a
                        key={link!.name}
                        href={link!.href}
                        target="_blank"
                        rel="noopener noreferrer"
                      >
                        {link!.name}
                        <ExternalLink size={14} />
                      </a>
                    ))}
                  {onLogout && (
                    <button
                      className="strand-sign-out"
                      onClick={() => {
                        onLogout()
                        setUserOpen(false)
                      }}
                    >
                      <LogOut size={16} />
                      {t('exitLogin', language)}
                    </button>
                  )}
                </div>
              )}
            </div>
          ) : (
            resolvedPage !== 'login' &&
            resolvedPage !== 'register' && (
              <button
                className="strand-sign-in"
                onClick={() => {
                  if (location.pathname !== ROUTES.home) rememberGuestReturn()
                  else {
                    try {
                      sessionStorage.removeItem('returnUrl')
                    } catch {
                      /* Storage may be unavailable. */
                    }
                  }
                  navigate(ROUTES.login)
                }}
              >
                {t('signIn', language)}
              </button>
            )
          )}

          <button
            className="strand-nav-toggle lg:hidden"
            aria-label={menuOpen ? 'Close navigation' : 'Open navigation'}
            aria-expanded={menuOpen}
            onClick={() => setMenuOpen(!menuOpen)}
          >
            {menuOpen ? <X size={20} /> : <Menu size={20} />}
          </button>
        </div>
      </div>
      <MarketSearch
        language={language}
        open={searchOpen}
        onClose={() => setSearchOpen(false)}
      />
    </nav>
  )
}
