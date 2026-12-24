import type { Language } from '../i18n/translations'

// Client-side mirror of internal/api/credential_format.go. Messages never
// echo the submitted value. Empty fields are not flagged here (the required
// check disables Save instead) so the form does not start out all red.

const EVM_ADDRESS = /^0x[0-9a-fA-F]{40}$/
const HEX = /^[0-9a-fA-F]+$/

export function isEvmAddress(value: string): boolean {
  return EVM_ADDRESS.test(value.trim())
}

/** Hex digit count after an optional 0x prefix; -1 when non-hex. */
export function hexDigits(value: string): number {
  const v = value.trim().replace(/^0x/i, '')
  if (!v) return 0
  return HEX.test(v) ? v.length : -1
}

function msg(language: Language, zh: string, en: string) {
  return language === 'zh' ? zh : en
}

export type AsterFieldErrors = Partial<
  Record<'user' | 'signer' | 'privateKey', string>
>

export function validateAsterFields(
  v: { user: string; signer: string; privateKey: string },
  language: Language
): AsterFieldErrors {
  const out: AsterFieldErrors = {}
  const addrMsg = msg(
    language,
    '地址格式应为 0x + 40 位十六进制字符',
    'Address must be 0x followed by 40 hex characters'
  )
  if (v.user.trim() && !isEvmAddress(v.user)) out.user = addrMsg
  if (v.signer.trim() && !isEvmAddress(v.signer)) out.signer = addrMsg
  if (
    !out.user &&
    !out.signer &&
    v.user.trim() &&
    v.user.trim().toLowerCase() === v.signer.trim().toLowerCase()
  ) {
    out.signer = msg(
      language,
      'Signer 应填 API 钱包地址，不能与主钱包地址相同',
      'Signer must be the API wallet address, not the main wallet'
    )
  }
  if (v.privateKey.trim()) {
    const n = hexDigits(v.privateKey)
    if (n !== 64) {
      out.privateKey =
        n < 0
          ? msg(language, '私钥只能包含十六进制字符', 'Private key must be hex')
          : msg(
              language,
              `私钥应为 64 位十六进制（当前 ${n} 位，可带 0x 前缀）`,
              `Private key must be 64 hex characters (got ${n}; optional 0x)`
            )
    }
  }
  return out
}

export type LighterFieldErrors = Partial<
  Record<'walletAddr' | 'apiKeyPrivateKey' | 'apiKeyIndex', string>
>

export function validateLighterFields(
  v: { walletAddr: string; apiKeyPrivateKey: string; apiKeyIndex: number },
  language: Language
): LighterFieldErrors {
  const out: LighterFieldErrors = {}
  if (v.walletAddr.trim() && !isEvmAddress(v.walletAddr)) {
    out.walletAddr = msg(
      language,
      '钱包地址格式应为 0x + 40 位十六进制字符',
      'Wallet address must be 0x followed by 40 hex characters'
    )
  }
  if (v.apiKeyPrivateKey.trim()) {
    const n = hexDigits(v.apiKeyPrivateKey)
    if (n !== 80) {
      out.apiKeyPrivateKey =
        n < 0
          ? msg(language, '私钥只能包含十六进制字符', 'Private key must be hex')
          : msg(
              language,
              `API Key 私钥应为 80 位十六进制（40 字节，当前 ${n} 位）`,
              `API key private key must be 80 hex characters (40 bytes; got ${n})`
            )
    }
  }
  if (
    !Number.isInteger(v.apiKeyIndex) ||
    v.apiKeyIndex < 0 ||
    v.apiKeyIndex > 255
  ) {
    out.apiKeyIndex = msg(
      language,
      'Index 范围是 0–255',
      'Index must be between 0 and 255'
    )
  }
  return out
}
