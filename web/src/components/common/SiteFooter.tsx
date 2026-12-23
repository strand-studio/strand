import { Link } from 'react-router'
import { OFFICIAL_LINKS } from '../../constants/branding'
import { t, type Language } from '../../i18n/translations'
import { ROUTES } from '../../router/paths'
import { BrandLogo } from './BrandLogo'

export function SiteFooter({ language }: { language: Language }) {
  const navLinks = [
    { label: t('marketsNav', language), to: ROUTES.markets },
    { label: t('pricingNav', language), to: ROUTES.pricing },
    { label: t('helpNav', language), to: ROUTES.help },
  ]

  const externalLinks = [
    OFFICIAL_LINKS.github
      ? { label: 'GitHub', href: OFFICIAL_LINKS.github }
      : null,
    OFFICIAL_LINKS.discord
      ? { label: 'Discord', href: OFFICIAL_LINKS.discord }
      : null,
    OFFICIAL_LINKS.telegram
      ? { label: 'Telegram', href: OFFICIAL_LINKS.telegram }
      : null,
  ].filter(Boolean) as { label: string; href: string }[]

  return (
    <footer className="strand-site-footer">
      <div className="strand-site-footer-inner">
        <div className="strand-site-footer-brand">
          <Link
            to={ROUTES.home}
            className="inline-flex items-center transition-opacity hover:opacity-85"
            aria-label="Strand home"
          >
            <BrandLogo compact />
          </Link>
          <span className="strand-site-footer-note">
            {t('footerTitle', language)}
          </span>
        </div>

        <div className="strand-site-footer-links">
          {navLinks.map((item) => (
            <Link key={item.to} to={item.to}>
              {item.label}
            </Link>
          ))}
          {externalLinks.length > 0 ? (
            <span className="strand-site-footer-sep" aria-hidden="true" />
          ) : null}
          {externalLinks.map((link) => (
            <a
              key={link.href}
              href={link.href}
              target="_blank"
              rel="noopener noreferrer"
            >
              {link.label} ↗
            </a>
          ))}
        </div>
      </div>

      <div className="strand-site-footer-disclaimer">
        <p>{t('footerWarning', language)}</p>
      </div>
    </footer>
  )
}
