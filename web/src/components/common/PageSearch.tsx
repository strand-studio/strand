import { Search } from 'lucide-react'
import { t, type Language } from '../../i18n/translations'
import './pageSearch.css'

export function PageSearch({
  value,
  onChange,
  language,
  placeholder,
}: {
  value: string
  onChange: (value: string) => void
  language: Language
  placeholder?: string
}) {
  return (
    <label className="strand-page-search">
      <Search size={14} aria-hidden />
      <input
        type="search"
        value={value}
        onChange={(event) => onChange(event.target.value)}
        placeholder={placeholder || t('pageSearchPlaceholder', language)}
        aria-label={placeholder || t('pageSearchAria', language)}
      />
    </label>
  )
}
