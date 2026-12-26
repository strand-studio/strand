import { ROUTES } from '../router/paths'

export function isGuest(): boolean {
  try {
    return !localStorage.getItem('auth_token')
  } catch {
    return true
  }
}

export function rememberGuestReturn() {
  try {
    const { pathname, search, hash } = window.location
    if (
      pathname !== ROUTES.login &&
      pathname !== ROUTES.register &&
      pathname !== ROUTES.resetPassword
    ) {
      sessionStorage.setItem('returnUrl', pathname + search + hash)
    }
  } catch {
    /* Storage may be unavailable. */
  }
}

export function requireGuestLogin(navigate: (path: string) => void) {
  rememberGuestReturn()
  navigate(ROUTES.login)
}
