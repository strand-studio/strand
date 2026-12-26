import type { Language } from './translations'

type Dictionary = Record<string, string>
type Pattern = { regex: RegExp; names: string[]; target: string }

// Suffixes that the source renders as empty strings for singular counts or absent details.
const OPTIONAL_PLACEHOLDERS: Record<string, string[]> = {
  '{v0} new drafts{v1} · {v2} rejected candidates · no orders submitted': ['v1'],
  '{v0} action{v1}': ['v1'],
  'Latest order failure{v0}{v1}': ['v0', 'v1'],
  'AI decision failed{v0}': ['v0'],
  '{v0} change{v1}': ['v1'],
  '{v0} AI connection{v1} · {v2} trading account{v3}': ['v1', 'v3'],
}

const loaders: Partial<Record<Language, () => Promise<{ default: Dictionary }>>> = {
  fr: () => import('./locales/fr.json'),
  zh: () => import('./locales/zh.json'),
  ko: () => import('./locales/ko.json'),
  es: () => import('./locales/es.json'),
  id: () => import('./locales/id.json'),
}

let current: Language = 'en'
let dictionary = new Map<string, string>()
let insensitive = new Map<string, string>()
let patterns: Pattern[] = []
let cache = new Map<string, string>()
let request = 0
const loaded = new Map<Language, Dictionary>()

const normalize = (s: string) => s.replace(/\s+/g, ' ').trim()
const escape = (s: string) => s.replace(/[.*+?^${}()|[\]\\]/g, '\\$&')

export async function loadLanguage(language: Language): Promise<Dictionary> {
  const existing = loaded.get(language)
  if (existing) return existing
  const loader = loaders[language]
  const data = loader ? (await loader()).default : {}
  loaded.set(language, data)
  return data
}

function compile(data: Dictionary) {
  dictionary = new Map(Object.entries(data))
  insensitive = new Map()
  patterns = []
  cache = new Map()
  for (const [source, target] of dictionary) {
    const lower = source.toLowerCase()
    if (!insensitive.has(lower)) insensitive.set(lower, target)
    if (!/\{[a-zA-Z_][\w]*\}/.test(source)) continue
    const literal = source.replace(/\{[a-zA-Z_][\w]*\}/g, '')
    const letters = (literal.match(/[A-Za-z]/g) || []).length
    if (letters < 4 && (letters < 3 || source === target)) continue
    const names: string[] = []
    let re = '^'
    let last = 0
    for (const m of source.matchAll(/\{([a-zA-Z_][\w]*)\}/g)) {
      re += escape(source.slice(last, m.index))
      const optional = OPTIONAL_PLACEHOLDERS[source]?.includes(m[1])
      re += optional ? '(.*?)' : '(.+?)'
      names.push(m[1])
      last = m.index! + m[0].length
    }
    re += escape(source.slice(last)) + '$'
    patterns.push({ regex: new RegExp(re), names, target })
  }
  patterns.sort(
    (a, b) =>
      b.regex.source.replace(/\(\.\+\?\)/g, '').length -
      a.regex.source.replace(/\(\.\+\?\)/g, '').length
  )
}

function lookup(key: string, depth = 0): string | undefined {
  const exact = dictionary.get(key)
  if (exact !== undefined) return exact

  if (key === key.toUpperCase() && /[A-Z]{2}/.test(key)) {
    const upper = insensitive.get(key.toLowerCase())
    if (upper !== undefined) return upper.toLocaleUpperCase(current)
  }

  if (key.length <= 1200) {
    for (const p of patterns) {
      const m = p.regex.exec(key)
      if (!m) continue
      const values: Record<string, string> = {}
      p.names.forEach((name, i) => {
        const value = m[i + 1]
        values[name] =
          depth < 1 ? dictionary.get(normalize(value)) ?? value : value
      })
      return p.target.replace(/\{([a-zA-Z_][\w]*)\}/g, (all, name: string) =>
        Object.prototype.hasOwnProperty.call(values, name) ? values[name] : all
      )
    }
  }

  if (depth === 0) {
    // Preserve decorative symbols surrounding an otherwise known label.
    const decorated = key.match(/^([+←→↗↓↑✓✗⚠●○•☆★‹›«»·\-\s]+)?(.*?)([\s:：↗→←↓↑…·]+)?$/u)
    if (decorated) {
      const before = decorated[1] || ''
      const core = (decorated[2] || '').trim()
      const after = decorated[3] || ''
      if ((before || after) && core && core !== key) {
        const translated = dictionary.get(core)
        if (translated !== undefined) {
          const start = key.indexOf(core)
          return key.slice(0, start) + translated + key.slice(start + core.length)
        }
      }
    }
    if (key.includes(' · ')) {
      const parts = key.split(' · ')
      let changed = false
      const translated = parts.map((part) => {
        const value = lookup(part.trim(), 1)
        if (value !== undefined && value !== part) {
          changed = true
          return value
        }
        return part
      })
      if (changed) return translated.join(' · ')
    }
  }
  return undefined
}

export function translateText(text: string, language: Language = current): string {
  if (!text || language === 'en') return text
  if (language !== current) {
    const data = loaded.get(language)
    if (!data) return text
    const key = normalize(text)
    const value = data[key]
    if (value === undefined) return text
    return preserve(text, value)
  }
  const cached = cache.get(text)
  if (cached !== undefined) return cached
  const key = normalize(text)
  if (!key || !/[A-Za-z]/.test(key)) return text
  const value = lookup(key)
  const result = value === undefined ? text : preserve(text, value)
  if (cache.size > 5000) cache.clear()
  cache.set(text, result)
  return result
}

function preserve(original: string, translated: string): string {
  const leading = original.match(/^\s*/)?.[0] || ''
  const trailing = original.match(/\s*$/)?.[0] || ''
  return leading + translated + trailing
}

export function currentLanguage(): Language {
  return current
}

const SKIP =
  'script,style,noscript,code,pre,textarea,kbd,samp,[contenteditable="true"],[translate="no"],.notranslate'
const ATTRS = ['placeholder', 'title', 'aria-label', 'alt', 'label']

interface TextState {
  original: string
  rendered: string
}
const texts = new WeakMap<Text, TextState>()
const attrs = new WeakMap<Element, Map<string, TextState>>()
let observer: MutationObserver | null = null

function excluded(el: Element | null): boolean {
  return !!el?.closest(SKIP)
}

function translateNode(node: Text) {
  const parent = node.parentElement
  if (!parent || excluded(parent)) return
  const value = node.data
  let state = texts.get(node)
  if (!state || value !== state.rendered) {
    state = { original: value, rendered: value }
  }
  const next = translateText(state.original)
  if (parent.tagName === 'OPTION' && !parent.hasAttribute('value') && next !== value) {
    parent.setAttribute('value', parent.textContent || state.original)
  }
  state.rendered = next
  texts.set(node, state)
  if (value !== next) node.data = next
}

function translateAttributes(el: Element) {
  if (el.closest('[translate="no"],.notranslate')) return
  let map = attrs.get(el)
  for (const attr of ATTRS) {
    const value = el.getAttribute(attr)
    if (value === null) continue
    if (!map) {
      map = new Map()
      attrs.set(el, map)
    }
    let state = map.get(attr)
    if (!state || value !== state.rendered) {
      state = { original: value, rendered: value }
    }
    const next = translateText(state.original)
    state.rendered = next
    map.set(attr, state)
    if (value !== next) el.setAttribute(attr, next)
  }
  if (
    el instanceof HTMLInputElement &&
    (el.type === 'button' || el.type === 'submit' || el.type === 'reset')
  ) {
    // Button input values are visible labels; leave other input values untouched.
    const value = el.value
    if (!map) {
      map = new Map()
      attrs.set(el, map)
    }
    let state = map.get('value')
    if (!state || value !== state.rendered) state = { original: value, rendered: value }
    const next = translateText(state.original)
    state.rendered = next
    map.set('value', state)
    if (value !== next) el.value = next
  }
}

function translateTree(root: Node) {
  if (root.nodeType === Node.TEXT_NODE) {
    translateNode(root as Text)
    return
  }
  if (root.nodeType !== Node.ELEMENT_NODE && root.nodeType !== Node.DOCUMENT_NODE) return
  const el = root as Element
  if (root.nodeType === Node.ELEMENT_NODE) {
    translateAttributes(el)
    if (excluded(el)) {
      // Textareas still have translatable placeholders, but their content is user data.
      return
    }
  }
  const walker = document.createTreeWalker(root, NodeFilter.SHOW_ELEMENT | NodeFilter.SHOW_TEXT)
  let node = walker.nextNode()
  while (node) {
    if (node.nodeType === Node.TEXT_NODE) translateNode(node as Text)
    else translateAttributes(node as Element)
    node = walker.nextNode()
  }
}

let titleState: TextState | null = null
function translateTitle() {
  const value = document.title
  if (!titleState || value !== titleState.rendered) {
    titleState = { original: value, rendered: value }
  }
  const next = translateText(titleState.original)
  titleState.rendered = next
  if (value !== next) document.title = next
}

function startObserver() {
  if (observer || typeof document === 'undefined') return
  observer = new MutationObserver((mutations) => {
    if (current === 'en') return
    const added = new Set<Node>()
    for (const m of mutations) {
      if (m.type === 'characterData') translateNode(m.target as Text)
      else if (m.type === 'attributes') translateAttributes(m.target as Element)
      else m.addedNodes.forEach((n) => added.add(n))
    }
    for (const n of added) {
      if (!n.isConnected) continue
      let parent = n.parentNode
      let nested = false
      while (parent) {
        if (added.has(parent)) {
          nested = true
          break
        }
        parent = parent.parentNode
      }
      if (!nested) translateTree(n)
    }
    translateTitle()
  })
  observer.observe(document.documentElement, {
    subtree: true,
    childList: true,
    characterData: true,
    attributes: true,
    attributeFilter: ATTRS,
  })

  const alertOriginal = window.alert.bind(window)
  const confirmOriginal = window.confirm.bind(window)
  const promptOriginal = window.prompt.bind(window)
  window.alert = (message?: unknown) =>
    alertOriginal(typeof message === 'string' ? translateText(message) : message)
  window.confirm = (message?: string) =>
    confirmOriginal(typeof message === 'string' ? translateText(message) : message)
  window.prompt = (message?: string, defaultValue?: string) =>
    promptOriginal(
      typeof message === 'string' ? translateText(message) : message,
      defaultValue
    )
}

export async function activateLanguage(
  language: Language,
  onReady?: () => void
): Promise<boolean> {
  const id = ++request
  let data: Dictionary
  try {
    data = await loadLanguage(language)
  } catch {
    if (id !== request) return false
    data = {}
  }
  if (id !== request) return false
  current = language
  compile(data)
  if (typeof document !== 'undefined') {
    translateTree(document.body)
    translateTitle()
    startObserver()
  }
  onReady?.()
  return true
}
