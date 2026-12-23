import FlowLanding from '../components/landing/FlowLanding'
import HeaderBar from '../components/common/HeaderBar'
import { SiteFooter } from '../components/common/SiteFooter'
import { useAuth } from '../contexts/AuthContext'
import { useLanguage } from '../contexts/LanguageContext'

export function LandingPage() {
  const { user, token, logout } = useAuth()
  const { language, setLanguage } = useLanguage()
  const isLoggedIn = Boolean(user && token)

  return (
    <>
      <HeaderBar
        isLoggedIn={isLoggedIn}
        isHomePage={true}
        language={language}
        onLanguageChange={setLanguage}
        user={user}
        onLogout={logout}
      />
      <div className="min-h-screen bg-strand-bg text-strand-text font-sans selection:bg-strand-gold selection:text-strand-bg">
        <FlowLanding />

        <SiteFooter language={language} />
      </div>
    </>
  )
}
