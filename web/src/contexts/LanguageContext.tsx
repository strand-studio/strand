import {
  createContext,
  useContext,
  useEffect,
  useRef,
  useState,
  type ReactNode,
} from 'react'
import type { Language } from '../i18n/translations'
import {
  htmlLanguage,
  isLanguage,
  LANGUAGE_STORAGE_KEY as STORAGE_KEY,
  readStoredLanguage,
} from '../i18n/languages'
import { activateLanguage } from '../i18n/runtime'

interface LanguageContextType {
  language: Language
  setLanguage: (language: Language) => void
}

const LanguageContext = createContext<LanguageContextType | undefined>(
  undefined
)

export function LanguageProvider({ children }: { children: ReactNode }) {
  const [language, setLanguageState] = useState<Language>(() =>
    readStoredLanguage()
  )
  const requested = useRef(language)

  const apply = (lang: Language, persist: boolean) => {
    requested.current = lang
    void activateLanguage(lang, () => {
      document.documentElement.lang = htmlLanguage(lang)
      if (persist) {
        try {
          localStorage.setItem(STORAGE_KEY, lang)
        } catch {
          // Keep the selected language for this session.
        }
      }
      setLanguageState(lang)
    })
  }

  const setLanguage = (lang: Language) => {
    if (isLanguage(lang)) apply(lang, true)
  }

  useEffect(() => {
    apply(requested.current, false)
    const onStorage = (event: StorageEvent) => {
      if (event.key === STORAGE_KEY && isLanguage(event.newValue)) {
        apply(event.newValue, false)
      }
    }
    window.addEventListener('storage', onStorage)
    return () => window.removeEventListener('storage', onStorage)
  }, [])

  return (
    <LanguageContext.Provider value={{ language, setLanguage }}>
      {children}
    </LanguageContext.Provider>
  )
}

export function useLanguage() {
  const context = useContext(LanguageContext)
  if (!context) {
    throw new Error('useLanguage must be used within LanguageProvider')
  }
  return context
}
