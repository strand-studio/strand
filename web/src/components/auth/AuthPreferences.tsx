import { Moon, Sun } from 'lucide-react'
import { useLanguage } from '../../contexts/LanguageContext'
import { useTheme } from '../../contexts/ThemeContext'
import { isLanguage, LANGUAGE_OPTIONS } from '../../i18n/languages'
import { t } from '../../i18n/translations'
import { translateText } from '../../i18n/runtime'

export function AuthPreferences() {
  const { language, setLanguage } = useLanguage()
  const { resolvedTheme, toggleTheme } = useTheme()
  const themeLabel = translateText('Switch theme', language)

  return (
    <div className="auth-preferences">
      <select
        aria-label={t('language', language)}
        value={language}
        onChange={(e) => {
          if (isLanguage(e.target.value)) setLanguage(e.target.value)
        }}
      >
        {LANGUAGE_OPTIONS.map((option) => (
          <option key={option.value} value={option.value} translate="no">
            {option.label}
          </option>
        ))}
      </select>
      <button
        type="button"
        onClick={toggleTheme}
        aria-label={themeLabel}
        title={themeLabel}
      >
        {resolvedTheme === 'dark' ? <Sun size={15} /> : <Moon size={15} />}
      </button>
    </div>
  )
}
