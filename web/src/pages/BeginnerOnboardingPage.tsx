import { useEffect, useState } from 'react'
import { ArrowRight, Brain, CheckCircle2, KeyRound, Shield, X } from 'lucide-react'
import { useLanguage } from '../contexts/LanguageContext'
import { api } from '../lib/api'
import { isGuest } from '../lib/guest'
import type { AIModel, Exchange } from '../types'
import { markBeginnerOnboardingCompleted } from '../lib/onboarding'
import { exchangeHasKey, pickTradingModel } from '../lib/launch/resolve'
import { buildResourcesConfigurePath, ROUTES } from '../router/paths'
import { AI_PROVIDER_CONFIG } from '../components/trader/model-constants'
import { useNavigate } from 'react-router'
import { useDismissable } from '../hooks/useDismissable'

function copy(language: string, zh: string, en: string, id: string) {
  if (language === 'zh') return zh
  if (language === 'id') return id
  return en
}

export function BeginnerOnboardingPage() {
  const { language } = useLanguage()
  const navigate = useNavigate()
  const [model, setModel] = useState<AIModel | null>(null)
  const [exchange, setExchange] = useState<Exchange | null>(null)
  const [loading, setLoading] = useState(() => !isGuest())

  useEffect(() => {
    let cancelled = false
    if (isGuest()) return
    Promise.all([api.getModelConfigs(), api.getExchangeConfigs()])
      .then(([models, exchanges]) => {
        if (cancelled) return
        setModel(pickTradingModel(models))
        setExchange(
          exchanges.find((item) => item.enabled && exchangeHasKey(item)) ||
            exchanges.find((item) => item.enabled && item.exchange_type === 'hyperliquid' && item.hyperliquidWalletAddr) ||
            null
        )
      })
      .catch(() => {
        if (!cancelled) {
          setModel(null)
          setExchange(null)
        }
      })
      .finally(() => {
        if (!cancelled) setLoading(false)
      })
    return () => {
      cancelled = true
    }
  }, [])

  const finish = () => {
    markBeginnerOnboardingCompleted()
    navigate(ROUTES.autopilot)
  }
  useDismissable(true, finish)

  const openModel = (provider?: string) => {
    navigate(buildResourcesConfigurePath({ kind: 'model', type: provider }))
  }

  const openExchange = () => {
    navigate(buildResourcesConfigurePath({ kind: 'exchange' }))
  }

  const providers = Object.entries(AI_PROVIDER_CONFIG)
  const ready = Boolean(model && exchange)

  return (
    <div className="fixed inset-0 z-80">
      <div
        className="onboarding-backdrop absolute inset-0 bg-strand-text/58 backdrop-blur-[2px]"
        onClick={finish}
      />
      <div className="relative flex min-h-screen items-center justify-center px-4 py-10 sm:px-6">
        <button
          type="button"
          onClick={finish}
          className="absolute right-6 top-6 z-10 inline-flex h-10 w-10 items-center justify-center rounded-full border border-strand-border bg-strand-text/5 text-strand-text-muted transition hover:border-strand-text/25 hover:bg-strand-text/10 hover:text-strand-text"
          aria-label={copy(language, '跳过', 'Skip', 'Lewati')}
        >
          <X className="h-5 w-5" />
        </button>
        <div className="w-full max-w-[880px]">
          <div className="mb-5 flex items-center gap-4">
            <div className="flex h-14 w-14 items-center justify-center rounded-[22px] border border-strand-gold/20 bg-strand-gold/8 text-strand-gold">
              <Shield className="h-6 w-6" />
            </div>
            <div>
              <div className="text-[11px] font-semibold uppercase tracking-[0.2em] text-strand-gold/80">
                {copy(language, '新手引导', 'Beginner Guide', 'Panduan pemula')}
              </div>
              <h1 className="mt-2 text-[30px] font-bold leading-[1.08] tracking-tight text-strand-text sm:text-[38px]">
                {ready
                  ? copy(language, '可以启动自动驾驶了', 'You are ready to launch', 'Siap menjalankan Autopilot')
                  : model
                    ? copy(language, '接下来接入交易所', 'Next, connect an exchange', 'Berikutnya, hubungkan bursa')
                    : copy(language, '接入你自己的 AI 模型', 'Connect your own AI model', 'Hubungkan model AI Anda')}
              </h1>
            </div>
          </div>

          <div className="overflow-hidden rounded-[32px] border border-strand-border bg-strand-bg-lighter p-7 shadow-lg backdrop-blur-2xl sm:p-9">
            {loading ? (
              <div className="flex min-h-[240px] items-center justify-center text-sm text-strand-text-muted">
                {copy(language, '正在检查配置…', 'Checking your setup…', 'Memeriksa pengaturan…')}
              </div>
            ) : (
              <div className="space-y-5">
                <ol className="grid gap-2 text-sm sm:grid-cols-2">
                  <li className={`rounded-2xl border px-4 py-3 ${model ? 'border-strand-success/30 bg-strand-success/10 text-strand-success' : 'border-strand-border text-strand-text'}`}>
                    {model
                      ? copy(language, `1. AI 已就绪：${model.name || model.provider}`, `1. AI ready: ${model.name || model.provider}`, `1. AI siap: ${model.name || model.provider}`)
                      : copy(language, '1. 添加 AI API Key', '1. Add an AI API key', '1. Tambahkan kunci API AI')}
                  </li>
                  <li className={`rounded-2xl border px-4 py-3 ${exchange ? 'border-strand-success/30 bg-strand-success/10 text-strand-success' : 'border-strand-border text-strand-text'}`}>
                    {exchange
                      ? copy(language, `2. 交易所已就绪：${exchange.account_name || exchange.name}`, `2. Exchange ready: ${exchange.account_name || exchange.name}`, `2. Bursa siap: ${exchange.account_name || exchange.name}`)
                      : copy(language, '2. 绑定交易所账户', '2. Connect an exchange account', '2. Hubungkan akun bursa')}
                  </li>
                </ol>

                {!model ? (
                  <>
                    <p className="text-sm leading-6 text-strand-text-muted">
                      {copy(
                        language,
                        'Strand 使用你自己的 AI 服务商 API Key（BYOK）。调用费用由服务商直接向你计费，Strand 不代收任何费用。选择一个服务商，创建 API Key 后粘贴到 Strand 即可。这一步不会结束引导。',
                        'Strand uses your own AI provider API key (BYOK). The provider bills you directly — Strand never charges for model calls. Pick a provider, create a key, then paste it into Strand. This step does not finish the guide.',
                        'Strand memakai kunci API penyedia AI Anda sendiri (BYOK). Biaya ditagih langsung oleh penyedia. Pilih penyedia, buat kunci, lalu tempel ke Strand. Langkah ini belum menyelesaikan panduan.'
                      )}
                    </p>
                    <div className="grid grid-cols-2 gap-3 sm:grid-cols-4">
                      {providers.map(([id, cfg]) => (
                        <button
                          key={id}
                          type="button"
                          onClick={() => openModel(id)}
                          className="flex items-center gap-2 rounded-2xl border border-strand-border bg-strand-bg-deeper px-4 py-3 text-left text-sm font-semibold text-strand-text transition hover:border-strand-gold/40"
                        >
                          <Brain className="h-4 w-4 shrink-0 text-strand-gold" />
                          {cfg.apiName}
                        </button>
                      ))}
                    </div>
                    <button
                      type="button"
                      onClick={() => openModel()}
                      className="flex w-full items-center justify-center gap-3 rounded-[24px] bg-strand-gold px-5 py-3.5 text-[16px] font-bold text-strand-bg transition hover:bg-strand-gold-highlight"
                    >
                      <KeyRound className="h-5 w-5" />
                      {copy(language, '添加 AI API Key', 'Add an AI API key', 'Tambahkan kunci API AI')}
                    </button>
                  </>
                ) : !exchange ? (
                  <>
                    <div className="flex items-center gap-3 rounded-2xl border border-strand-success/20 bg-strand-success/10 px-5 py-4 text-strand-success">
                      <CheckCircle2 className="h-5 w-5 shrink-0" />
                      <div className="text-sm font-semibold">
                        {copy(language, `已配置 AI 模型：${model.name || model.provider}`, `AI model ready: ${model.name || model.provider}`, `Model AI siap: ${model.name || model.provider}`)}
                      </div>
                    </div>
                    <p className="text-sm leading-6 text-strand-text-muted">
                      {copy(
                        language,
                        '绑定一个交易所账户后，自动驾驶才能读取余额并下单。可以先用测试网。从设置页保存后，回到自动驾驶会继续这一步。',
                        'Connect an exchange account so Autopilot can read balances and place orders. A testnet account is enough to start. After saving it in Settings, return to Autopilot to continue.',
                        'Hubungkan akun bursa agar Autopilot dapat membaca saldo dan memasang order. Akun testnet sudah cukup. Setelah menyimpan di Pengaturan, kembali ke Autopilot untuk melanjutkan.'
                      )}
                    </p>
                    <button
                      type="button"
                      onClick={openExchange}
                      className="flex w-full items-center justify-center gap-3 rounded-[24px] bg-strand-gold px-5 py-3.5 text-[16px] font-bold text-strand-bg transition hover:bg-strand-gold-highlight"
                    >
                      {copy(language, '继续配置交易所', 'Continue to exchange setup', 'Lanjut ke pengaturan bursa')}
                      <ArrowRight className="h-5 w-5" />
                    </button>
                  </>
                ) : (
                  <button
                    type="button"
                    onClick={finish}
                    className="flex w-full items-center justify-center gap-3 rounded-[24px] bg-strand-gold px-5 py-3.5 text-[16px] font-bold text-strand-bg transition hover:bg-strand-gold-highlight"
                  >
                    {copy(language, '完成引导，去启动', 'Finish and open Autopilot', 'Selesai dan buka Autopilot')}
                    <ArrowRight className="h-5 w-5" />
                  </button>
                )}
              </div>
            )}
          </div>
        </div>
      </div>
    </div>
  )
}
