// Strand brand links and metadata.

function b64(s: string): string {
  return btoa(s)
}

const ENCODED_LINKS = {
  telegram: b64('https://t.me/strand_official_support'),
  discord: b64('https://discord.gg/8BNrmryDQ3'),
  github: b64('https://github.com/strand-studio/strand'),
}

function decodeLink(key: keyof typeof ENCODED_LINKS): string {
  try {
    return atob(ENCODED_LINKS[key])
  } catch {
    const fallbacks: Record<string, string> = {
      telegram: 'https://t.me/strand_official_support',
      discord: 'https://discord.gg/8BNrmryDQ3',
      github: 'https://github.com/strand-studio/strand',
    }
    return fallbacks[key] || ''
  }
}

export const OFFICIAL_LINKS = {
  get telegram() {
    return decodeLink('telegram')
  },
  get discord() {
    return decodeLink('discord')
  },
  get github() {
    return decodeLink('github')
  },
} as const

export const BRAND_INFO = {
  name: 'STRAND',
  tagline: 'Self-hosted AI trading terminal',
  version: '1.0.0',
  social: {
    tg: () => OFFICIAL_LINKS.telegram,
    discord: () => OFFICIAL_LINKS.discord,
    gh: () => OFFICIAL_LINKS.github,
  },
} as const
