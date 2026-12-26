import {
  apiKeyVenues,
  defaultMarket,
  venueName,
} from '../../lib/frontierAccounts'
import { accountLabel } from '../../lib/frontierAccounts'
import { useCallback, useEffect, useRef, useState } from 'react'
import { createPortal } from 'react-dom'
import type { AIModel, Exchange } from '../../types'
import { api } from '../../lib/api'
import { planningAPI } from '../../lib/planning'
import type { AccountCheck } from '../../lib/frontierWorkspace'
import { HyperliquidWalletConnect } from '../common/HyperliquidWalletConnect'
import { Link } from 'react-router'
import { ROUTES, buildResourcesConfigurePath } from '../../router/paths'
import type { Language } from '../../i18n/translations'

function copy(language: Language, zh: string, en: string, id: string) {
  if (language === 'zh') return zh
  if (language === 'id') return id
  return en
}

const formatBalance = (value: string | undefined) =>
  Number(value).toLocaleString('en-US', {
    minimumFractionDigits: 2,
    maximumFractionDigits: 2,
  })
export function FrontierSetup({
  models,
  modelID,
  accounts,
  accountID,
  venue,
  loaded,
  open,
  onOpen,
  onRefresh,
  onComplete,
  language = 'en',
  connectionsTarget,
}: {
  models: AIModel[]
  modelID: string
  accounts: Exchange[]
  accountID: string
  venue: string
  loaded: boolean
  open: 'ai' | 'exchange' | null
  onOpen: (step: 'ai' | 'exchange' | null) => void
  onRefresh: (
    modelID?: string,
    venue?: string,
    accountID?: string
  ) => Promise<void>
  onComplete?: (step: 'ai' | 'exchange') => void
  language?: Language
  connectionsTarget?: HTMLDivElement | null
}) {
  const [choice, setChoice] = useState(venue)
  const [check, setCheck] = useState<AccountCheck | null>(null)
  const dialog = useRef<HTMLElement>(null)
  const mounted = useRef(true),
    accountRequest = useRef(0)
  const selectedModel = models.find((m) => m.id === modelID)
  const aiReady = !!selectedModel
  const checked = check?.accountID === accountID ? check : null
  const exchangeReady = checked?.status === 'verified'
  const currentAccount = accounts.find((a) => a.id === accountID)
  const verifyAccount = useCallback(
    async (background = false) => {
      const revision = ++accountRequest.current
      if (!accountID) {
        setCheck(null)
        return
      }
      setCheck((previous) =>
        background &&
        previous?.accountID === accountID &&
        previous.status === 'verified'
          ? previous
          : { accountID, status: 'checking' }
      )
      try {
        const next = await planningAPI<{
          equity: string
          available: string
          position: string
          open_orders: number
        }>(
          `account?exchange_id=${encodeURIComponent(accountID)}&symbol=${defaultMarket(venue)}`
        )
        if (
          !Number.isFinite(Number(next.equity)) ||
          !Number.isFinite(Number(next.available)) ||
          next.equity == null ||
          next.available == null ||
          String(next.equity).trim() === '' ||
          String(next.available).trim() === ''
        )
          throw new Error(
            'The exchange did not return a complete balance. Retry verification.'
          )
        if (mounted.current && revision === accountRequest.current)
          setCheck({
            ...next,
            accountID,
            status: 'verified',
            checkedAt: Date.now(),
          })
      } catch (e) {
        if (mounted.current && revision === accountRequest.current)
          setCheck({
            accountID,
            status: 'unavailable',
            error:
              e instanceof Error ? e.message : 'Could not verify the account.',
          })
      }
    },
    [accountID, venue]
  )
  useEffect(() => {
    mounted.current = true
    return () => {
      mounted.current = false
    }
  }, [])
  useEffect(() => {
    let cancelled = false
    let timer: ReturnType<typeof setTimeout>
    const poll = async (background = false) => {
      if (!document.hidden) await verifyAccount(background)
      if (!cancelled && accountID)
        timer = setTimeout(() => void poll(true), 30000)
    }
    void poll()
    return () => {
      cancelled = true
      clearTimeout(timer)
      accountRequest.current++
    }
  }, [verifyAccount, accountID])
  useEffect(() => {
    if (open === 'exchange') {
      setChoice(venue)
      void verifyAccount()
    }
  }, [open, venue, verifyAccount])
  useEffect(() => {
    if (!open) return
    const previous = document.activeElement as HTMLElement | null
    const overflow = document.body.style.overflow
    document.body.style.overflow = 'hidden'
    dialog.current?.querySelector<HTMLButtonElement>('button')?.focus()
    const keys = (event: KeyboardEvent) => {
      if (event.key === 'Escape') onOpen(null)
      if (event.key !== 'Tab') return
      const items = Array.from(
        dialog.current?.querySelectorAll<HTMLElement>(
          'button:not(:disabled),a[href],input:not(:disabled),select:not(:disabled)'
        ) || []
      )
      const first = items[0],
        last = items[items.length - 1]
      if (event.shiftKey && document.activeElement === first) {
        event.preventDefault()
        last?.focus()
      } else if (!event.shiftKey && document.activeElement === last) {
        event.preventDefault()
        first?.focus()
      }
    }
    document.addEventListener('keydown', keys)
    return () => {
      document.removeEventListener('keydown', keys)
      document.body.style.overflow = overflow
      previous?.focus()
    }
  }, [open, onOpen])
  async function savedExchange(id?: string) {
    const latest = await api.getExchangeConfigs()
    const saved =
      id ||
      latest.find(
        (a) =>
          a.exchange_type === choice && !accounts.some((old) => old.id === a.id)
      )?.id
    await onRefresh(undefined, choice, saved)
    // Stay here for the live check. Saving credentials alone is not verification.
  }
  function finish(step: 'ai' | 'exchange') {
    onComplete?.(step)
    onOpen(null)
  }
  const connections = (
        <section
          className="frontier-connections"
          aria-label={copy(language, '你的连接', 'Your connections', 'Koneksi Anda')}
        >
          <button onClick={() => onOpen('ai')}>
            <span>{copy(language, 'AI 与数据', 'AI & data', 'AI & data')}</span>
            <b>
              {selectedModel
                ? selectedModel.name
                : copy(language, '添加 AI Key', 'Add your AI key', 'Tambah API key AI')}
            </b>
          </button>
          <button
            className="frontier-account-funds"
            onClick={() => onOpen('exchange')}
          >
            <span>{copy(language, '交易账户', 'Trading account', 'Akun trading')}</span>
            <b>
              {!accountID
                ? copy(language, '连接后才能交易', 'Connect to trade', 'Hubungkan untuk trading')
                : exchangeReady
                  ? currentAccount
                    ? accountLabel(currentAccount, accounts)
                    : copy(language, '账户', 'Account', 'Akun')
                  : checked?.status === 'checking'
                    ? copy(language, '正在读取余额…', 'Loading balance…', 'Memuat saldo…')
                    : copy(
                        language,
                        '余额不可用 · 检查连接',
                        'Balance unavailable · Check connection',
                        'Saldo tidak tersedia · Periksa koneksi'
                      )}
            </b>
            {exchangeReady && (
              <>
                <span
                  className="frontier-funds-metric"
                  title={copy(
                    language,
                    '账户总权益，含未实现盈亏。',
                    'Total account equity, including unrealized profit and loss.',
                    'Total ekuitas akun, termasuk laba rugi belum terealisasi.'
                  )}
                >
                  {copy(language, '账户权益', 'Account equity', 'Ekuitas akun')}{' '}
                  <b>
                    {formatBalance(checked.equity)}{' '}
                    {venue === 'hyperliquid' ? 'USDC' : 'USDT'}
                  </b>
                </span>
                <span
                  className="frontier-funds-metric"
                  title={copy(
                    language,
                    '可用于新开仓的可用保证金，尚未计入杠杆和执行成本。',
                    'Free margin available for new orders, before leverage and execution costs.',
                    'Margin bebas untuk order baru, sebelum leverage dan biaya eksekusi.'
                  )}
                >
                  {copy(language, '可用交易资金', 'Available to trade', 'Tersedia untuk trading')}{' '}
                  <b>
                    {formatBalance(checked.available)}{' '}
                    {venue === 'hyperliquid' ? 'USDC' : 'USDT'}
                  </b>
                </span>
              </>
            )}
          </button>
          <small>
            {copy(
              language,
              'AI 由你自己的服务商计费；交易资金单独计算。',
              'AI is billed by your own provider; trading funds are separate.',
              'AI ditagih oleh penyedia Anda; dana trading terpisah.'
            )}
          </small>
        </section>
  )

  return (
    <>
      {loaded &&
        (connectionsTarget === undefined
          ? connections
          : connectionsTarget
            ? createPortal(connections, connectionsTarget)
            : null)}
      {open && (
        <div
          className="frontier-setup-backdrop"
          onClick={() => onOpen(null)}
        >
          <section
            ref={dialog}
            className="frontier-setup-dialog"
            role="dialog"
            aria-modal="true"
            aria-labelledby="frontier-setup-title"
            onClick={(event) => event.stopPropagation()}
          >
            <header>
              <div>
                <small>
                  {open === 'ai'
                    ? copy(language, '分析与数据', 'ANALYSIS & DATA', 'ANALISIS & DATA')
                    : copy(language, '交易资金', 'YOUR TRADING FUNDS', 'DANA TRADING ANDA')}
                </small>
                <h2 id="frontier-setup-title">
                  {open === 'ai'
                    ? copy(language, '配置 AI', 'Set up your AI', 'Siapkan AI')
                    : currentAccount
                      ? copy(language, '你的交易账户', 'Your trading account', 'Akun trading Anda')
                      : copy(language, '连接交易账户', 'Connect a trading account', 'Hubungkan akun trading')}
                </h2>
              </div>
              <button
                aria-label={copy(language, '关闭设置', 'Close setup', 'Tutup pengaturan')}
                onClick={() => onOpen(null)}
              >
                ×
              </button>
            </header>
            {open === 'ai' ? (
              <>
                <p>
                  {copy(
                    language,
                    '可以先生成计划。只有准备下单时才需要交易账户。',
                    'Generate plans first. You only need a trading account when you want to place an order.',
                    'Buat rencana dulu. Akun trading baru diperlukan saat Anda ingin menempatkan order.'
                  )}
                </p>
                {selectedModel ? (
                  <div className="frontier-setup-success">
                    <b>{copy(language, 'AI 已配置', 'Your AI is configured', 'AI Anda sudah dikonfigurasi')}</b>
                    <p>
                      {copy(
                        language,
                        `${selectedModel.name} 使用你自己的服务商 API Key 计费，Strand 不收取模型调用费用。`,
                        `${selectedModel.name} bills through your own provider API key. Strand never charges for model calls.`,
                        `${selectedModel.name} ditagih melalui API key penyedia Anda. Strand tidak menagih panggilan model.`
                      )}
                    </p>
                  </div>
                ) : (
                  <div className="frontier-setup-start">
                    <p>
                      {copy(
                        language,
                        '添加 DeepSeek、OpenAI、Claude、Qwen、Gemini、Grok、Kimi 或 MiniMax 的自有 API Key。费用由服务商直接结算。',
                        'Add your own API key from DeepSeek, OpenAI, Claude, Qwen, Gemini, Grok, Kimi or MiniMax. The provider bills you directly.',
                        'Tambahkan API key milik Anda dari DeepSeek, OpenAI, Claude, Qwen, Gemini, Grok, Kimi, atau MiniMax. Penyedia menagih Anda langsung.'
                      )}
                    </p>
                    <Link
                      className="planning-primary"
                      to={buildResourcesConfigurePath({ kind: 'model' })}
                    >
                      {copy(language, '添加 AI API Key', 'Add an AI API key', 'Tambah API key AI')}
                    </Link>
                  </div>
                )}
                <Link className="frontier-own-ai" to={ROUTES.resources}>
                  {copy(language, '在资源页配置 AI 模型 →', 'Configure AI models in Resources →', 'Konfigurasi model AI di Sumber daya →')}
                </Link>
                <footer>
                  <button onClick={() => onOpen(null)}>
                    {copy(language, '继续查看', 'Keep exploring', 'Lanjut menjelajah')}
                  </button>
                  <button
                    className="planning-primary"
                    disabled={!aiReady}
                    onClick={() => finish('ai')}
                  >
                    {copy(language, '使用这个 AI 继续', 'Continue with this AI', 'Lanjut dengan AI ini')}
                  </button>
                </footer>
              </>
            ) : (
              <>
                <p>
                  {copy(
                    language,
                    '选择订单将发送到哪里。连接账户不会下单，也不会启动 Autopilot。',
                    'Choose where your orders will go. Connecting does not place an order or start Autopilot.',
                    'Pilih tujuan order Anda. Menghubungkan akun tidak menempatkan order atau memulai Autopilot.'
                  )}
                </p>
                <div className="frontier-exchange-choices">
                  <button
                    aria-pressed={choice === 'hyperliquid'}
                    onClick={() => setChoice('hyperliquid')}
                  >
                    <b>Hyperliquid</b>
                    <span>{copy(language, '连接钱包', 'Connect your wallet', 'Hubungkan dompet')}</span>
                  </button>
                  {apiKeyVenues.map((exchange) => (
                    <button
                      key={exchange}
                      aria-pressed={choice === exchange}
                      onClick={() => setChoice(exchange)}
                    >
                      <b>{venueName(exchange)} Futures</b>
                      <span>
                        {copy(language, 'API Key', 'API key', 'API key')}
                        {exchange !== 'binance'
                          ? copy(language, ' + 口令', ' + passphrase', ' + passphrase')
                          : ''}
                      </span>
                    </button>
                  ))}
                </div>
                {choice === venue && currentAccount && (
                  <div
                    className={
                      exchangeReady
                        ? 'frontier-setup-success'
                        : 'frontier-account-check'
                    }
                    role="status"
                  >
                    <b>
                      {currentAccount.name} ·{' '}
                      {exchangeReady
                        ? copy(language, '账户已校验', 'Account verified', 'Akun terverifikasi')
                        : checked?.status === 'checking'
                          ? copy(language, '正在检查交易所…', 'Checking the exchange…', 'Memeriksa bursa…')
                          : copy(language, '校验未完成', 'Verification incomplete', 'Verifikasi belum selesai')}
                    </b>
                    {exchangeReady ? (
                      <>
                        <p>
                          {copy(language, '权益', 'Equity', 'Ekuitas')}{' '}
                          {Number(checked.equity).toFixed(2)} ·{' '}
                          {copy(language, '可用保证金', 'Available margin', 'Margin tersedia')}{' '}
                          {Number(checked.available).toFixed(2)}{' '}
                          {venue === 'hyperliquid' ? 'USDC' : 'USDT'}
                        </p>
                        {Number(checked.available) <= 0 && (
                          <p>
                            {copy(
                              language,
                              '当前没有可用保证金。仍可生成计划；下新单前请补充资金或释放保证金。',
                              'No free margin right now. You can still generate plans; add trading funds or free margin before placing a new order.',
                              'Tidak ada margin bebas saat ini. Anda masih bisa membuat rencana; tambahkan dana atau bebaskan margin sebelum order baru.'
                            )}
                          </p>
                        )}
                      </>
                    ) : (
                      <p>
                        {checked?.error ||
                          copy(
                            language,
                            '正在校验凭证并读取账户。',
                            'Checking credentials and reading the live account.',
                            'Memeriksa kredensial dan membaca akun.'
                          )}
                      </p>
                    )}
                    <button
                      onClick={() => void verifyAccount()}
                      disabled={checked?.status === 'checking'}
                    >
                      {copy(language, '校验账户', 'Verify account', 'Verifikasi akun')}
                    </button>
                  </div>
                )}
                {choice === 'hyperliquid' ? (
                  currentAccount?.exchange_type === 'hyperliquid' ? (
                    <details className="frontier-wallet-details">
                      <summary>
                        {copy(language, '钱包权限与资金', 'Wallet permissions & funding', 'Izin dompet & dana')}
                      </summary>
                      <HyperliquidWalletConnect
                        key={currentAccount.id}
                        account={{
                          id: currentAccount.id,
                          walletAddress:
                            currentAccount.hyperliquidWalletAddr || '',
                        }}
                        language={language}
                        isLoggedIn
                        variant="inline"
                        onSaved={savedExchange}
                      />
                    </details>
                  ) : (
                    <HyperliquidWalletConnect
                      language={language}
                      isLoggedIn
                      variant="inline"
                      onSaved={savedExchange}
                    />
                  )
                ) : (
                  <div className="frontier-setup-start">
                    <b>
                      {copy(
                        language,
                        `连接 ${venueName(choice)} USDT 合约`,
                        `Connect ${venueName(choice)} USDT Futures`,
                        `Hubungkan ${venueName(choice)} USDT Futures`
                      )}
                    </b>
                    <ol>
                      <li>
                        {copy(
                          language,
                          '创建已开通合约交易的 API Key。',
                          'Create an API key with Futures trading enabled.',
                          'Buat API key dengan trading Futures diaktifkan.'
                        )}
                      </li>
                      <li>
                        {copy(
                          language,
                          '把这台 Strand 服务器 IP 加入白名单，并关闭提现权限。',
                          'Allow this Strand server IP. Keep withdrawals disabled.',
                          'Izinkan IP server Strand ini. Biarkan penarikan tetap nonaktif.'
                        )}
                      </li>
                      <li>
                        {copy(
                          language,
                          '在这里保存 Key，随后会校验实盘账户。',
                          'Save the key here. We then verify the live account.',
                          'Simpan key di sini. Kami lalu memverifikasi akun live.'
                        )}
                      </li>
                    </ol>
                    <Link
                      className="planning-primary"
                      to={buildResourcesConfigurePath({
                        kind: 'exchange',
                        id:
                          currentAccount?.exchange_type === choice
                            ? currentAccount.id
                            : null,
                        type: choice,
                      })}
                    >
                      {currentAccount?.exchange_type === choice
                        ? copy(
                            language,
                            `在资源页更新 ${venueName(choice)}`,
                            `Update ${venueName(choice)} in Resources`,
                            `Perbarui ${venueName(choice)} di Sumber daya`
                          )
                        : copy(
                            language,
                            `在资源页连接 ${venueName(choice)}`,
                            `Connect ${venueName(choice)} in Resources`,
                            `Hubungkan ${venueName(choice)} di Sumber daya`
                          )}
                    </Link>
                    <Link to={ROUTES.resources}>
                      {copy(language, '在资源页管理全部交易所 →', 'Manage all exchanges in Resources →', 'Kelola semua bursa di Sumber daya →')}
                    </Link>
                  </div>
                )}
                <p className="frontier-setup-note">
                  {copy(
                    language,
                    '执行前会再次检查交易权限、余额和订单细节。完成设置不等于批准交易。',
                    'Trading permissions, balances and order details are checked again before execution. Setup does not approve a trade.',
                    'Izin trading, saldo, dan detail order diperiksa lagi sebelum eksekusi. Pengaturan tidak menyetujui trade.'
                  )}
                </p>
                <footer>
                  <button onClick={() => onOpen(null)}>
                    {currentAccount
                      ? copy(language, '关闭', 'Close', 'Tutup')
                      : copy(language, '先做计划，暂不连账户', 'Plan without an account', 'Rencanakan tanpa akun')}
                  </button>
                  <button
                    className="planning-primary"
                    disabled={!exchangeReady || choice !== venue}
                    onClick={() => finish('exchange')}
                  >
                    {copy(language, '回到我的计划', 'Return to my plan', 'Kembali ke rencana saya')}
                  </button>
                </footer>
              </>
            )}
          </section>
        </div>
      )}
    </>
  )
}
