import { useEffect, useMemo, useRef, useState } from 'react'
import { Link, useNavigate, useSearchParams } from 'react-router'
import { useAuth } from '../contexts/AuthContext'
import { GuestSignIn } from '../components/auth/GuestSignIn'
import { requireGuestLogin } from '../lib/guest'
import useSWR from 'swr'
import { api } from '../lib/api'
import {
  listChatTools,
  streamChat,
  testChatTool,
  type ChatMarketContextPayload,
  type ChatMarketContextRef,
  type ChatMessage,
  type ChatToolDef,
} from '../lib/api/chat'
import type { ChatSessionRow } from '../lib/api/chatSessions'
import { ChatKlineSpark } from '../components/charts/ChatKlineSpark'
import { ChatContextCard } from '../components/chat/ChatContextCard'
import { ChatMarkdown } from '../components/chat/ChatMarkdown'
import { confirmToast } from '../lib/notify'
import { useLanguage } from '../contexts/LanguageContext'
import { t } from '../i18n/translations'
import {
  buildTradePath,
  ROUTES,
} from '../router/paths'
import { pickPreferredModel, selectableResources } from '../lib/preferredModel'
import { isBYOKModel } from '../lib/launch/resolve'
import './AIChatPage.css'

type Bubble =
  | { kind: 'message'; role: 'user' | 'assistant'; content: string }
  | { kind: 'tool'; label: string }
  | { kind: 'error'; content: string }
  | {
      kind: 'chart'
      symbol: string
      bars: Array<{ openTime?: number; time?: number; close?: number | string }>
    }
  | { kind: 'context'; ctx: ChatMarketContextPayload }

const LAST_SESSION_KEY = 'strand.chat.last_session'
const CONTEXT_INTERVALS = ['15m', '1h', '4h', '1d'] as const

/** Turn a get_klines tool result into a chart bubble (live or restored). */
function klineChartBubble(raw: unknown): Bubble | null {
  const payload =
    typeof raw === 'string'
      ? (() => {
          try {
            return JSON.parse(raw)
          } catch {
            return null
          }
        })()
      : raw
  const obj = payload as {
    candles?: unknown[]
    klines?: unknown[]
    symbol?: string
  } | null
  const list = Array.isArray(payload)
    ? payload
    : Array.isArray(obj?.candles)
      ? obj!.candles!
      : Array.isArray(obj?.klines)
        ? obj!.klines!
        : []
  if (list.length < 2) return null
  return {
    kind: 'chart',
    symbol: String(obj?.symbol || 'Chart'),
    bars: list as Array<{ openTime?: number; time?: number; close?: number }>,
  }
}

function parseContext(raw: string): ChatMarketContextPayload | null {
  try {
    const v = JSON.parse(raw) as ChatMarketContextPayload
    return v && v.symbol ? v : null
  } catch {
    return null
  }
}

function dayBucket(iso?: string): 'today' | 'yesterday' | 'earlier' {
  if (!iso) return 'earlier'
  const d = new Date(iso)
  if (Number.isNaN(d.getTime())) return 'earlier'
  const start = new Date()
  start.setHours(0, 0, 0, 0)
  if (d >= start) return 'today'
  start.setDate(start.getDate() - 1)
  return d >= start ? 'yesterday' : 'earlier'
}

function shortTime(iso?: string): string {
  if (!iso) return ''
  const d = new Date(iso)
  if (Number.isNaN(d.getTime())) return ''
  const today = dayBucket(iso) === 'today'
  return today
    ? d.toLocaleTimeString([], { hour: '2-digit', minute: '2-digit' })
    : d.toLocaleDateString([], { month: 'short', day: 'numeric' })
}

export function AIChatPage() {
  const { language } = useLanguage()
  const { user, token } = useAuth()
  const guest = !user || !token
  const navigate = useNavigate()
  const prompts = [
    t('aiChatPrompt1', language),
    t('aiChatPrompt2', language),
    t('aiChatPrompt3', language),
    t('aiChatPrompt4', language),
  ]
  const [bubbles, setBubbles] = useState<Bubble[]>([])
  const [input, setInput] = useState('')
  const [sending, setSending] = useState(false)
  const [toolsEnabled, setToolsEnabled] = useState(true)
  const [modelId, setModelId] = useState('')
  const [tools, setTools] = useState<ChatToolDef[]>([])
  const [testResult, setTestResult] = useState('')
  const [showTest, setShowTest] = useState(false)
  const [sessionId, setSessionId] = useState(
    () => (guest ? '' : localStorage.getItem(LAST_SESSION_KEY) || '')
  )
  /** Bumps to force-reload when clicking the already-active session. */
  const [sessionLoadToken, setSessionLoadToken] = useState(0)
  const [sessions, setSessions] = useState<ChatSessionRow[]>([])
  const [sessionQuery, setSessionQuery] = useState('')
  const [renamingId, setRenamingId] = useState('')
  const [renameDraft, setRenameDraft] = useState('')
  const [searchParams, setSearchParams] = useSearchParams()
  const [marketContext, setMarketContext] = useState<
    (ChatMarketContextRef & { interval: string }) | null
  >(null)
  const bottomRef = useRef<HTMLDivElement>(null)
  const abortRef = useRef<AbortController | null>(null)
  const sessionLoadGen = useRef(0)
  const stopRequested = useRef(false)
  const sessionIdRef = useRef(sessionId)
  /** Skip one GET reload after creating a session mid-send (avoids wiping the live turn). */
  const suppressSessionLoad = useRef<string | null>(null)

  const { data: models, mutate: mutateModels } = useSWR(
    guest ? null : 'ai-chat-models',
    () => api.getModelConfigs()
  )

  async function refreshSessions(q = sessionQuery) {
    if (guest) return
    try {
      const rows = await api.listChatSessions(q)
      setSessions(rows)
    } catch {
      setSessions([])
    }
  }

  useEffect(() => {
    void refreshSessions()
  }, [])

  // Markets / Trade deep links: ?symbol=&exchange=&interval= and/or ?q= open a
  // fresh chat with a drafted question and live klines attached to each turn.
  useEffect(() => {
    const q = searchParams.get('q')?.trim() || ''
    const symbol = searchParams.get('symbol')?.trim() || ''
    const exchange = searchParams.get('exchange')?.trim() || ''
    const interval = searchParams.get('interval')?.trim() || '1h'
    if (!q && !symbol) return
    abortRef.current?.abort()
    sessionLoadGen.current += 1
    sessionIdRef.current = ''
    setSessionId('')
    setBubbles([])
    setMarketContext(
      symbol
        ? { symbol, exchange: exchange || 'hyperliquid', interval }
        : null
    )
    setInput(
      q ||
        t('aiChatSymbolDraft', language, {
          symbol,
          exchange: exchange || 'Hyperliquid',
        })
    )
    setSearchParams(new URLSearchParams(), { replace: true })
  }, [searchParams, setSearchParams, language])

  useEffect(() => {
    const handle = window.setTimeout(() => {
      void refreshSessions(sessionQuery)
    }, 250)
    return () => window.clearTimeout(handle)
  }, [sessionQuery])

  useEffect(() => {
    sessionIdRef.current = sessionId
  }, [sessionId])

  useEffect(() => {
    if (guest) return
    if (!sessionId) {
      // Cancel a restore still in flight (e.g. a deep link cleared the session
      // right after mount) so it cannot overwrite the fresh context.
      sessionLoadGen.current += 1
      localStorage.removeItem(LAST_SESSION_KEY)
      return
    }
    localStorage.setItem(LAST_SESSION_KEY, sessionId)
    // Creating a session during send attaches the id without server history yet.
    // Reloading here would setBubbles([]) and swallow the first turn.
    if (suppressSessionLoad.current === sessionId) {
      suppressSessionLoad.current = null
      return
    }
    const gen = ++sessionLoadGen.current
    setBubbles([])
    void (async () => {
      try {
        const data = await api.getChatSession(sessionId)
        if (gen !== sessionLoadGen.current) return
        const restored: Bubble[] = []
        let lastContext: ChatMarketContextPayload | null = null
        for (const m of data.messages || []) {
          const role = String(m.role || '').toLowerCase()
          if (role === 'tool') {
            if (m.tool_name === 'market_context') {
              const ctx = parseContext(m.content || '')
              if (ctx) {
                restored.push({ kind: 'context', ctx })
                lastContext = ctx
              }
              continue
            }
            restored.push({
              kind: 'tool',
              label: `tool · ${m.tool_name || 'tool'}`,
            })
            if (m.tool_name === 'get_klines') {
              const chart = klineChartBubble(m.content)
              if (chart) restored.push(chart)
            }
            continue
          }
          if (role !== 'user' && role !== 'assistant') continue
          restored.push({
            kind: 'message',
            role,
            content: m.content || '',
          })
        }
        setBubbles(restored)
        setMarketContext(
          lastContext
            ? {
                symbol: lastContext.symbol,
                exchange: lastContext.exchange,
                interval: lastContext.interval || '1h',
              }
            : null
        )
        if (data.session.model_id) setModelId(data.session.model_id)
      } catch {
        if (gen !== sessionLoadGen.current) return
        /* stale / missing session */
      }
    })()
  }, [sessionId, sessionLoadToken, guest])
  const enabledModels = useMemo(
    () =>
      selectableResources(
        (models || []).filter(
          (m) => m.enabled && (m.has_api_key || m.apiKey) && isBYOKModel(m)
        )
      ),
    [models]
  )
  const hasModel = enabledModels.length > 0

  useEffect(() => {
    if (modelId) return
    const preferred = pickPreferredModel(enabledModels)
    if (preferred?.id) setModelId(preferred.id)
  }, [enabledModels, modelId])

  useEffect(() => {
    if (guest) return
    listChatTools()
      .then(setTools)
      .catch(() => setTools([]))
  }, [guest])

  useEffect(() => {
    bottomRef.current?.scrollIntoView({ behavior: 'smooth' })
  }, [bubbles, sending])

  const history = useMemo(() => {
    const msgs: ChatMessage[] = []
    for (const b of bubbles) {
      if (b.kind === 'message') msgs.push({ role: b.role, content: b.content })
    }
    return msgs
  }, [bubbles])

  function openSession(id: string) {
    const next = String(id || '').trim()
    if (!next) return
    abortRef.current?.abort()
    suppressSessionLoad.current = null
    if (next === sessionId) {
      setSessionLoadToken((n) => n + 1)
      return
    }
    setSessionId(next)
  }

  async function send(text: string) {
    const content = text.trim()
    if (!content || sending) return
    if (guest) {
      requireGuestLogin(navigate)
      return
    }
    if (!hasModel) {
      setBubbles((prev) => [
        ...prev,
        {
          kind: 'error',
          content: t('aiChatNoModelError', language),
        },
      ])
      return
    }
    setInput('')
    // Build the request payload from current bubbles + this turn (avoid stale memo).
    const outbound: ChatMessage[] = [
      ...history,
      { role: 'user', content },
    ]
    setBubbles((prev) => [
      ...prev,
      { kind: 'message', role: 'user', content },
      { kind: 'message', role: 'assistant', content: '' },
    ])
    setSending(true)
    abortRef.current?.abort()
    const controller = new AbortController()
    abortRef.current = controller

    let assistant = ''

    try {
      let activeSession = sessionIdRef.current
      if (!activeSession) {
        try {
          const created = await api.createChatSession({
            model_id: modelId || undefined,
            title: content.slice(0, 40),
          })
          activeSession = created.id
          sessionIdRef.current = created.id
          // Attach id for persistence without reloading empty history over live bubbles.
          suppressSessionLoad.current = created.id
          setSessionId(created.id)
          await refreshSessions()
        } catch {
          /* offline persistence optional */
        }
      }
      await streamChat(
        {
          messages: outbound,
          model_id: modelId || undefined,
          tools_enabled: toolsEnabled,
          session_id: activeSession || undefined,
          market_context: marketContext || undefined,
        },
        controller.signal,
        (event) => {
          if (event.type === 'context') {
            const ctx = event.data as unknown as ChatMarketContextPayload
            if (!ctx.announce) return
            // Show the attached chart above the pending assistant reply.
            setBubbles((prev) => [
              ...prev.slice(0, -1),
              { kind: 'context', ctx },
              ...prev.slice(-1),
            ])
            return
          }
          if (event.type === 'context_error') {
            setBubbles((prev) => [
              ...prev.slice(0, -1),
              {
                kind: 'tool',
                label: t('aiChatContextFailed', language, {
                  message: String(event.data.message || ''),
                }),
              },
              ...prev.slice(-1),
            ])
            return
          }
          if (event.type === 'tool_start') {
            const name = String(event.data.name || 'tool')
            setBubbles((prev) => [
              ...prev.slice(0, -1),
              { kind: 'tool', label: `tool · ${name}` },
              { kind: 'message', role: 'assistant', content: assistant },
            ])
            return
          }
          if (event.type === 'tool_result') {
            const name = String(event.data.name || '')
            if (name === 'get_klines') {
              const chart = klineChartBubble(event.data.result)
              if (chart) {
                setBubbles((prev) => [
                  ...prev.slice(0, -1),
                  chart,
                  ...prev.slice(-1),
                ])
              }
            }
            return
          }
          if (event.type === 'delta') {
            assistant += String(event.data.content || '')
            setBubbles((prev) => {
              const next = [...prev]
              const last = next[next.length - 1]
              if (last?.kind === 'message' && last.role === 'assistant') {
                next[next.length - 1] = {
                  kind: 'message',
                  role: 'assistant',
                  content: assistant,
                }
              } else {
                next.push({
                  kind: 'message',
                  role: 'assistant',
                  content: assistant,
                })
              }
              return next
            })
            return
          }
          if (event.type === 'error') {
            setBubbles((prev) => [
              ...prev,
              {
                kind: 'error',
                content: String(
                  event.data.message || t('aiChatFailed', language)
                ),
              },
            ])
          }
        }
      )
      if (!assistant.trim()) {
        setBubbles((prev) => {
          const next = [...prev]
          const last = next[next.length - 1]
          if (
            last?.kind === 'message' &&
            last.role === 'assistant' &&
            !last.content
          ) {
            next[next.length - 1] = {
              kind: 'message',
              role: 'assistant',
              content: t('aiChatEmptyModelReply', language),
            }
          }
          return next
        })
      }
    } catch (err) {
      if ((err as Error).name === 'AbortError') {
        if (stopRequested.current) {
          stopRequested.current = false
          setBubbles((prev) => {
            const next = [...prev]
            const last = next[next.length - 1]
            if (last?.kind === 'message' && last.role === 'assistant') {
              next[next.length - 1] = {
                ...last,
                content: last.content
                  ? `${last.content}\n\n_${t('aiChatStopped', language)}_`
                  : t('aiChatStopped', language),
              }
            }
            return next
          })
        }
        return
      }
      setBubbles((prev) => [
        ...prev,
        {
          kind: 'error',
          content: err instanceof Error ? err.message : String(err),
        },
      ])
    } finally {
      setSending(false)
      void refreshSessions()
    }
  }

  async function runToolTest(name: string) {
    if (guest) {
      requireGuestLogin(navigate)
      return
    }
    setShowTest(true)
    setTestResult(t('aiChatTesting', language))
    try {
      const defaults: Record<string, Record<string, unknown>> = {
        list_supported_chains: {},
        list_markets: { exchange: 'hyperliquid', limit: 10 },
        get_klines: {
          symbol: 'BTC',
          exchange: 'hyperliquid',
          interval: '1h',
          limit: 12,
        },
        market_brief: { symbol: 'BTC', exchange: 'hyperliquid' },
        get_account_snapshot: {},
      }
      const result = await testChatTool(name, defaults[name] || {})
      setTestResult(JSON.stringify(result, null, 2))
    } catch (err) {
      setTestResult(err instanceof Error ? err.message : String(err))
    }
  }

  function closeToolTest() {
    setShowTest(false)
    setTestResult('')
  }

  function startNewSession() {
    abortRef.current?.abort()
    sessionLoadGen.current += 1
    suppressSessionLoad.current = null
    sessionIdRef.current = ''
    setSessionId('')
    setBubbles([])
    setMarketContext(null)
    setShowTest(false)
    setTestResult('')
    if (!guest) localStorage.removeItem(LAST_SESSION_KEY)
  }

  function stopStreaming() {
    if (!sending) return
    stopRequested.current = true
    abortRef.current?.abort()
  }

  function changeModel(id: string) {
    setModelId(id)
    const sid = sessionIdRef.current
    if (sid) void api.updateChatSession(sid, { model_id: id }).catch(() => {})
  }

  async function removeSession(s: ChatSessionRow) {
    const ok = await confirmToast(t('aiChatDeleteConfirm', language), {
      title: s.title || t('aiChatDefaultTitle', language),
      okText: t('aiChatDelete', language),
    })
    if (!ok) return
    await api.deleteChatSession(s.id)
    if (sessionIdRef.current === s.id) startNewSession()
    await refreshSessions()
  }

  async function commitRename(id: string) {
    const title = renameDraft.trim()
    setRenamingId('')
    if (!title) return
    await api.renameChatSession(id, title)
    await refreshSessions()
  }

  const sessionGroups = useMemo(() => {
    const groups: Array<{
      key: 'today' | 'yesterday' | 'earlier'
      rows: ChatSessionRow[]
    }> = [
      { key: 'today', rows: [] },
      { key: 'yesterday', rows: [] },
      { key: 'earlier', rows: [] },
    ]
    for (const s of sessions) {
      groups.find((g) => g.key === dayBucket(s.updated_at))!.rows.push(s)
    }
    return groups.filter((g) => g.rows.length > 0)
  }, [sessions])

  const groupLabel = {
    today: t('aiChatGroupToday', language),
    yesterday: t('aiChatGroupYesterday', language),
    earlier: t('aiChatGroupEarlier', language),
  }

  return (
    <div className="ai-chat-page">
      <div className="ai-chat-shell">
        <aside className="ai-chat-side">
          <div className="ai-chat-intro">
            <h1 className="ai-chat-brand">{t('aiChatTitle', language)}</h1>
            <p>{t('aiChatIntro', language)}</p>
          </div>

          <section className="ai-chat-section">
            <div className="ai-chat-section-label">
              {t('telegram.channels', language)}
            </div>
            <div className="ai-chat-channels">
              <div className="ai-chat-channel is-ready">
                <strong>{t('telegram.webChat', language)}</strong>
                <span>{t('telegram.webChatReady', language)}</span>
              </div>
              <p className="ai-chat-channels-hint">
                {t('aiChatChannelsHint', language)}
              </p>
              <Link
                to={ROUTES.resources}
                className="ai-chat-channels-link"
              >
                {t('aiChatManageChannels', language)}
              </Link>
            </div>
          </section>

          <section className="ai-chat-section">
            <div className="ai-chat-section-label">
              {t('aiChatSessions', language)}
            </div>
            <div className="ai-chat-sessions">
              <input
                className="ai-chat-session-search"
                value={sessionQuery}
                onChange={(e) => setSessionQuery(e.target.value)}
                placeholder={t('aiChatSearchPlaceholder', language)}
                aria-label={t('aiChatSearchAria', language)}
              />
              <button type="button" onClick={startNewSession}>
                {t('aiChatNewSession', language)}
              </button>
              {sessions.length === 0 ? (
                <p className="ai-chat-session-empty">
                  {sessionQuery.trim()
                    ? t('aiChatNoMatch', language, { q: sessionQuery.trim() })
                    : t('aiChatNoSessions', language)}
                </p>
              ) : null}
              {sessionGroups.map((g) => (
                <div key={g.key} className="ai-chat-session-group">
                  <div className="ai-chat-session-group-label">
                    {groupLabel[g.key]}
                  </div>
                  {g.rows.map((s) => (
                    <div
                      key={s.id}
                      className={
                        s.id === sessionId
                          ? 'ai-chat-session is-active'
                          : 'ai-chat-session'
                      }
                    >
                      {renamingId === s.id ? (
                        <form
                          className="ai-chat-session-rename"
                          onSubmit={(e) => {
                            e.preventDefault()
                            void commitRename(s.id)
                          }}
                        >
                          <input
                            value={renameDraft}
                            onChange={(e) => setRenameDraft(e.target.value)}
                            onKeyDown={(e) => {
                              if (e.key === 'Escape') setRenamingId('')
                            }}
                            autoFocus
                          />
                          <button type="submit">{t('save', language)}</button>
                        </form>
                      ) : (
                        <button
                          type="button"
                          className="ai-chat-session-main"
                          onClick={() => openSession(s.id)}
                          onDoubleClick={() => {
                            setRenamingId(s.id)
                            setRenameDraft(s.title || '')
                          }}
                          title={t('aiChatRenameHint', language)}
                        >
                          <span className="ai-chat-session-title">
                            {s.title || t('aiChatDefaultTitle', language)}
                          </span>
                          {s.preview ? (
                            <span className="ai-chat-session-preview">
                              {s.preview}
                            </span>
                          ) : null}
                          <span className="ai-chat-session-meta">
                            {s.context_symbol ? (
                              <span className="ai-chat-session-ctx">
                                {s.context_symbol}
                              </span>
                            ) : null}
                            {s.message_count ? (
                              <span>
                                {t('aiChatMessagesCount', language, {
                                  n: s.message_count,
                                })}
                              </span>
                            ) : null}
                            <span>{shortTime(s.updated_at)}</span>
                          </span>
                        </button>
                      )}
                      {renamingId !== s.id ? (
                        <div className="ai-chat-session-actions">
                          <button
                            type="button"
                            aria-label={t('aiChatRename', language)}
                            title={t('aiChatRename', language)}
                            onClick={() => {
                              setRenamingId(s.id)
                              setRenameDraft(s.title || '')
                            }}
                          >
                            ✎
                          </button>
                          <button
                            type="button"
                            aria-label={t('aiChatDelete', language)}
                            title={t('aiChatDelete', language)}
                            onClick={() => void removeSession(s)}
                          >
                            ×
                          </button>
                        </div>
                      ) : null}
                    </div>
                  ))}
                </div>
              ))}
            </div>
          </section>

          <section className="ai-chat-section">
            <div className="ai-chat-section-label">
              {t('aiChatModelLabel', language)}
            </div>
            {guest ? (
              <div className="ai-chat-bind-card">
                <GuestSignIn />
              </div>
            ) : !hasModel ? (
              <div className="ai-chat-bind-card">
                <p>{t('aiChatModelNeeded', language)}</p>
                <ol>
                  <li>
                    {t('aiChatOpen', language)}{' '}
                    <Link to={ROUTES.resources}>
                      {t('aiChatOpenConfig', language)}
                    </Link>
                  </li>
                  <li>{t('aiChatAddModelKey', language)}</li>
                  <li>{t('aiChatReturnRefresh', language)}</li>
                </ol>
                <button type="button" onClick={() => void mutateModels()}>
                  {t('aiChatRefreshModels', language)}
                </button>
              </div>
            ) : (
              <p className="ai-chat-model-ok">
                {t('aiChatReady', language)} {enabledModels.length}{' '}
                {t('aiChatModelsCount', language)}
              </p>
            )}
          </section>

          <section className="ai-chat-section">
            <div className="ai-chat-section-label">
              {t('aiChatSuggested', language)}
            </div>
            <div className="ai-chat-prompts">
              {prompts.map((p) => (
                <button
                  key={p}
                  type="button"
                  onClick={() => send(p)}
                  disabled={sending}
                >
                  {p}
                </button>
              ))}
            </div>
          </section>

          <section className="ai-chat-section">
            <details className="ai-chat-tools-fold">
              <summary>{t('aiChatToolTests', language)}</summary>
              <div className="ai-chat-tools">
                {tools.map((tool) => (
                  <button
                    key={tool.name}
                    type="button"
                    className="ai-chat-tool-btn"
                    onClick={() => runToolTest(tool.name)}
                  >
                    {tool.name}
                    <small>{tool.description}</small>
                  </button>
                ))}
              </div>
            </details>
          </section>
        </aside>

        <section className="ai-chat-main">
          <div className="ai-chat-toolbar">
            <select
              value={modelId}
              onChange={(e) => changeModel(e.target.value)}
              aria-label="AI model"
            >
              {enabledModels.length === 0 ? (
                <option value="">
                  {guest
                    ? t('signIn', language)
                    : t('aiChatEnableModelFirst', language)}
                </option>
              ) : (
                enabledModels.map((m) => (
                  <option key={m.id} value={m.id}>
                    {m.name || m.provider} · {m.provider}
                  </option>
                ))
              )}
            </select>
            <div className="ai-chat-toolbar-meta">
              <label className="ai-chat-toggle">
                <input
                  type="checkbox"
                  checked={toolsEnabled}
                  onChange={(e) => setToolsEnabled(e.target.checked)}
                />
                {t('aiChatTools', language)}
              </label>
              {sending ? (
                <button
                  type="button"
                  className="ai-chat-tool-btn is-stop"
                  onClick={stopStreaming}
                >
                  {t('aiChatStop', language)}
                </button>
              ) : (
                <button
                  type="button"
                  className="ai-chat-tool-btn"
                  onClick={startNewSession}
                >
                  {t('aiChatNewSession', language)}
                </button>
              )}
            </div>
          </div>

          <div className="ai-chat-messages">
            {bubbles.length === 0 ? (
              <div className="ai-chat-empty">
                <h2>{t('chatEmptyTitle', language)}</h2>
                <p>{t('chatEmptyDesc', language)}</p>
              </div>
            ) : (
              bubbles.map((b, i) => {
                if (b.kind === 'tool') {
                  return (
                    <div key={`t-${i}`} className="ai-chat-tool-chip">
                      {b.label}
                    </div>
                  )
                }
                if (b.kind === 'context') {
                  return (
                    <div key={`x-${i}`} className="ai-chat-bubble assistant">
                      <ChatContextCard ctx={b.ctx} />
                    </div>
                  )
                }
                if (b.kind === 'chart') {
                  return (
                    <div key={`c-${i}`} className="ai-chat-bubble assistant ai-chat-chart-bubble">
                      <ChatKlineSpark symbol={b.symbol} bars={b.bars} />
                    </div>
                  )
                }
                if (b.kind === 'error') {
                  return (
                    <div key={`e-${i}`} className="ai-chat-bubble error">
                      {b.content}
                    </div>
                  )
                }
                const empty =
                  !b.content && sending && b.role === 'assistant' ? '…' : ''
                return (
                  <div key={`m-${i}`} className={`ai-chat-bubble ${b.role}`} translate="no">
                    {b.role === 'assistant' && b.content ? (
                      <ChatMarkdown content={b.content} />
                    ) : (
                      b.content || empty
                    )}
                  </div>
                )
              })
            )}
            <div ref={bottomRef} />
          </div>

          {marketContext && (
            <div className="ai-chat-context">
              <span className="ai-chat-section-label">
                {t('aiChatContext', language)}
              </span>
              <span className="ai-chat-context-symbol">
                {marketContext.symbol} · {marketContext.exchange}
              </span>
              <span
                className="ai-chat-context-attached"
                title={t('aiChatContextHint', language, {
                  symbol: marketContext.symbol,
                  interval: marketContext.interval,
                })}
              >
                {t('aiChatContextAttached', language)}
              </span>
              <span className="ai-chat-context-intervals">
                {CONTEXT_INTERVALS.map((iv) => (
                  <button
                    key={iv}
                    type="button"
                    className={iv === marketContext.interval ? 'is-active' : ''}
                    onClick={() =>
                      setMarketContext((cur) =>
                        cur ? { ...cur, interval: iv } : cur
                      )
                    }
                    disabled={sending}
                  >
                    {iv}
                  </button>
                ))}
              </span>
              <Link
                to={buildTradePath({
                  venue: marketContext.exchange,
                  symbol: marketContext.symbol,
                })}
              >
                {t('aiChatOpenChart', language)}
              </Link>
              <Link
                to={buildTradePath({
                  symbol: marketContext.symbol,
                  venue: marketContext.exchange,
                })}
              >
                {t('aiChatOpenTrade', language)} →
              </Link>
              <button
                type="button"
                className="ai-chat-context-detach"
                onClick={() => setMarketContext(null)}
                disabled={sending}
              >
                {t('aiChatContextDetach', language)}
              </button>
            </div>
          )}

          <form
            className="ai-chat-composer"
            onSubmit={(e) => {
              e.preventDefault()
              void send(input)
            }}
          >
            <textarea
              value={input}
              onChange={(e) => setInput(e.target.value)}
              placeholder={t('aiChatPlaceholder', language)}
              onKeyDown={(e) => {
                if (e.key === 'Enter' && !e.shiftKey) {
                  e.preventDefault()
                  void send(input)
                }
              }}
              disabled={sending}
            />
            <button type="submit" disabled={sending || !input.trim()}>
              {sending
                ? t('aiChatThinking', language)
                : t('aiChatSend', language)}
            </button>
          </form>

          {showTest && (
            <div className="ai-chat-test-panel">
              <div className="ai-chat-test-panel-head">
                <div className="ai-chat-section-label">
                  {t('aiChatLatestToolResult', language)}
                </div>
                <button
                  type="button"
                  className="ai-chat-tool-btn"
                  onClick={closeToolTest}
                >
                  {t('aiChatCloseTest', language)}
                </button>
              </div>
              <pre>{testResult}</pre>
            </div>
          )}
        </section>
      </div>
    </div>
  )
}
