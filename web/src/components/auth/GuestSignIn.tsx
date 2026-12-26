import { Link } from 'react-router'
import { useLanguage } from '../../contexts/LanguageContext'
import { t } from '../../i18n/translations'
import { rememberGuestReturn } from '../../lib/guest'
import { ROUTES } from '../../router/paths'

export function GuestSignIn({ banner = false }: { banner?: boolean }) {
  const { language } = useLanguage()
  const content = (
    <>
      <span>You are browsing as a guest. Sign in to use your account and save changes.</span>{' '}
      <Link
        to={ROUTES.login}
        onClick={rememberGuestReturn}
        className="underline underline-offset-4 text-strand-text font-medium whitespace-nowrap"
      >
        {t('signIn', language)}
      </Link>
    </>
  )
  if (banner) {
    return (
      <div className="w-full px-4 pt-3">
        <div className="flex flex-wrap items-center gap-x-2 gap-y-1 rounded-lg border border-strand-border bg-strand-bg-lighter px-3 py-2 text-sm text-strand-text-muted">
          {content}
        </div>
      </div>
    )
  }
  return <span className="text-sm text-strand-text-muted">{content}</span>
}
