import type { Language } from './translations'

export const LANGUAGE_OPTIONS: Array<{ value: Language; label: string }> = [
  { value: 'en', label: 'English' },
  { value: 'fr', label: 'Français' },
  { value: 'zh', label: '简体中文' },
  { value: 'ko', label: '한국어' },
  { value: 'es', label: 'Español' },
  { value: 'id', label: 'Bahasa Indonesia' },
]

export const LOCALES: Record<Language, string> = {
  en: 'en-US',
  fr: 'fr-FR',
  zh: 'zh-CN',
  ko: 'ko-KR',
  es: 'es-ES',
  id: 'id-ID',
}

export function isLanguage(value: unknown): value is Language {
  return (
    typeof value === 'string' &&
    LANGUAGE_OPTIONS.some((option) => option.value === value)
  )
}

export function htmlLanguage(language: Language): string {
  return language === 'zh' ? 'zh-CN' : language
}

export function localeFor(language: string): string {
  return isLanguage(language) ? LOCALES[language] : 'en-US'
}

export function languageLabel(language: Language): string {
  return (
    LANGUAGE_OPTIONS.find((option) => option.value === language)?.label ||
    'English'
  )
}

export const LANGUAGE_STORAGE_KEY = 'language'

export function readStoredLanguage(): Language {
  try {
    const raw = localStorage.getItem(LANGUAGE_STORAGE_KEY)
    if (isLanguage(raw)) return raw
  } catch {
    // Storage may be unavailable in private browsing.
  }
  const base = (navigator.language || '').toLowerCase().split('-')[0]
  return isLanguage(base) ? base : 'en'
}

