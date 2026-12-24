import type { Language } from '../i18n/translations'

/**
 * Stable cause codes from internal/api/error_attribution.go. The server adds
 * `error_code` (+ English `hint`) to exchange/model tests, Autopilot start
 * failures, preflight checks and trader runtime errors.
 */
export type ErrorCauseCode =
  | 'invalid_credentials'
  | 'invalid_key_or_ip'
  | 'ip_not_allowed'
  | 'permission_denied'
  | 'insufficient_margin'
  | 'rate_limited'
  | 'clock_skew'
  | 'network'
  | 'timeout'
  | 'testnet_mismatch'
  | 'agent_not_approved'
  | 'ai_quota'
  | 'ai_model_not_found'
  | 'unavailable'

/** Error carrying the server attribution so UIs can show cause + fix. */
export class AttributedError extends Error {
  code?: string
  hint?: string
  constructor(message: string, code?: string, hint?: string) {
    super(message)
    this.name = 'AttributedError'
    this.code = code
    this.hint = hint
  }
}

const CAUSE_LABELS: Record<ErrorCauseCode, { zh: string; en: string }> = {
  invalid_credentials: { zh: '密钥无效或已失效', en: 'Invalid or expired key' },
  invalid_key_or_ip: {
    zh: '密钥无效 / IP 未授权 / 权限不足',
    en: 'Invalid key, IP, or permission',
  },
  ip_not_allowed: { zh: 'IP 未加入白名单', en: 'IP not allowlisted' },
  permission_denied: { zh: '缺少交易权限', en: 'Missing trade permission' },
  insufficient_margin: { zh: '保证金不足', en: 'Insufficient margin' },
  rate_limited: { zh: '触发限频', en: 'Rate limited' },
  clock_skew: { zh: '时间戳偏差', en: 'Clock skew' },
  network: { zh: '网络不可达', en: 'Network unreachable' },
  timeout: { zh: '请求超时', en: 'Timed out' },
  testnet_mismatch: {
    zh: '测试网 / 主网不匹配',
    en: 'Testnet / Mainnet mismatch',
  },
  agent_not_approved: { zh: '代理钱包未授权', en: 'Agent wallet not approved' },
  ai_quota: { zh: 'AI 额度或余额不足', en: 'AI quota / balance exhausted' },
  ai_model_not_found: { zh: '模型名不存在', en: 'Model name not found' },
  unavailable: { zh: '服务暂不可用', en: 'Service unavailable' },
}

const CAUSE_HINTS: Partial<Record<ErrorCauseCode, string>> = {
  invalid_credentials:
    '在交易所重新生成 API Key 后，到 资源 → 交易所 更新密钥并重新测试。',
  invalid_key_or_ip:
    '依次检查：API Key 是否正确、IP 白名单是否包含 Strand 服务器 IP、是否开启合约交易权限。',
  ip_not_allowed:
    '复制 设置 → 账户 中的服务器 IP，粘贴到交易所 API 白名单，然后重新测试。',
  permission_denied:
    '在交易所 API 管理中开启合约交易权限（保持关闭提现权限），然后重新测试。',
  insufficient_margin: '向合约账户划转保证金，或降低仓位 / 杠杆后再启动。',
  rate_limited: '交易所限频，稍等一分钟后重试，并避免多个程序共用同一个 Key。',
  clock_skew: '同步服务器系统时间（NTP）后重试。',
  network: '检查服务器网络 / 代理设置，确认能访问交易所 API 域名。',
  timeout: '交易所响应超时，稍后重试；若持续出现请检查网络或代理。',
  testnet_mismatch:
    '账户的 Testnet 开关与密钥来源不一致：测试网密钥只能用于测试网账户，反之亦然。',
  agent_not_approved: '在交易所重新授权代理钱包后再试。',
  ai_quota: '为 AI 服务商账户充值，或在 Autopilot 中换用其他模型。',
  ai_model_not_found: '清空自定义模型名以使用默认模型，或填写服务商支持的模型名。',
  unavailable: '服务暂时不可用，稍后重试。',
}

/** AI-provider wording for codes shared with exchanges. */
const AI_CAUSE_HINTS: Partial<Record<ErrorCauseCode, string>> = {
  invalid_credentials:
    'AI 服务商拒绝了这个 API Key：到服务商控制台重新生成后粘贴，再保存。',
  network: 'AI 接口不可达：检查 Base URL（留空即用默认端点）和服务器网络 / 代理。',
  timeout: 'AI 接口响应超时：稍后重试，或检查 Base URL 与代理。',
  rate_limited: 'AI 服务商限频：稍等片刻再试，或提升账户额度。',
}

export type ErrorContext = 'exchange' | 'ai'

/** Preflight-specific codes that share a cause with the generic set. */
const CODE_ALIASES: Record<string, ErrorCauseCode> = {
  insufficient_trading_funds: 'insufficient_margin',
}

function normalizeCause(code?: string): ErrorCauseCode | undefined {
  if (!code) return undefined
  const c = CODE_ALIASES[code] || code
  return c in CAUSE_LABELS ? (c as ErrorCauseCode) : undefined
}

export function isKnownCause(code?: string): boolean {
  return Boolean(normalizeCause(code))
}

export function causeLabel(code: string | undefined, language: Language) {
  const c = normalizeCause(code)
  if (!c) return ''
  return language === 'zh' ? CAUSE_LABELS[c].zh : CAUSE_LABELS[c].en
}

/** Localised fix text; falls back to the server's English hint. */
export function causeHint(
  code: string | undefined,
  language: Language,
  serverHint?: string,
  context: ErrorContext = 'exchange'
): string {
  const c = normalizeCause(code)
  if (language === 'zh' && c) {
    const zh = (context === 'ai' && AI_CAUSE_HINTS[c]) || CAUSE_HINTS[c]
    if (zh) return zh
  }
  return serverHint?.trim() || ''
}

/** Build an AttributedError from a failed API envelope body. */
export function attributedErrorFrom(
  body: unknown,
  fallbackMessage: string
): AttributedError {
  const data = (body && typeof body === 'object' ? body : {}) as {
    error?: string
    message?: string
    error_code?: string
    hint?: string
  }
  return new AttributedError(
    data.error || data.message || fallbackMessage,
    data.error_code,
    data.hint
  )
}

/** "Cause: message — fix" for toasts and inline errors. */
export function formatAttributedError(
  error: unknown,
  language: Language,
  fallback: string,
  context: ErrorContext = 'exchange'
): string {
  const message =
    error instanceof Error && error.message ? error.message : fallback
  if (!(error instanceof AttributedError)) return message
  const label = causeLabel(error.code, language)
  const hint = causeHint(error.code, language, error.hint, context)
  const head =
    label && error.code !== 'unavailable'
      ? `${label}${language === 'zh' ? '：' : ': '}${message}`
      : message
  return hint ? `${head}\n${language === 'zh' ? '处理：' : 'Fix: '}${hint}` : head
}
