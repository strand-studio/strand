import { ConfirmDialogProvider } from './components/common/ConfirmDialog'
import { ThemeAwareToaster } from './components/common/ThemeAwareToaster'
import { AuthProvider } from './contexts/AuthContext'
import { LanguageProvider } from './contexts/LanguageContext'
import { NetworkProvider, useNetwork } from './contexts/NetworkContext'
import { ThemeProvider } from './contexts/ThemeContext'
import { AppRoutes } from './router/AppRoutes'

function NetworkScopedRoutes() {
  const { network } = useNetwork()
  return <AppRoutes key={network} />
}

export default function App() {
  return (
    <ThemeProvider>
      <LanguageProvider>
        <NetworkProvider>
          <AuthProvider>
            <ConfirmDialogProvider>
              <ThemeAwareToaster />
              <NetworkScopedRoutes />
            </ConfirmDialogProvider>
          </AuthProvider>
        </NetworkProvider>
      </LanguageProvider>
    </ThemeProvider>
  )
}