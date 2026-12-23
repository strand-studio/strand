import { useEffect, useState } from 'react'
import { ArrowRight, Brain, CheckCircle2, KeyRound, Shield, X } from 'lucide-react'
import { useLanguage } from '../contexts/LanguageContext'
import { api } from '../lib/api'
import type { AIModel } from '../types'
import { markBeginnerOnboardingCompleted } from '../lib/onboarding'
import { pickTradingModel } from '../lib/launch/resolve'
import { buildResourcesConfigurePath, ROUTES } from '../router/paths'
import { AI_PROVIDER_CONFIG } from '../components/trader/model-constants'
import { useNavigate } from 'react-router'

export function BeginnerOnboardingPage() {
  const { language } = useLanguage()
  const navigate = useNavigate()
  const [model, setModel] = useState<AIModel | null>(null)
  const [loading, setLoading] = useState(true)
  const isZh = language === 'zh'

  useEffect(() => {
    let cancelled = false
    api
      .getModelConfigs()
      .then((models) => {
        if (!cancelled) setModel(pickTradingModel(models))
      })
      .catch(() => {
        if (!cancelled) setModel(null)
      })
      .finally(() => {
        if (!cancelled) setLoading(false)
      })
    return () => {
      cancelled = true
    }
  }, [])

  const handleContinue = () => {
    markBeginnerOnboardingCompleted()
    navigate(ROUTES.autopilot)
  }

  const handleAddKey = (provider?: string) => {
    markBeginnerOnboardingCompleted()
    navigate(buildResourcesConfigurePath({ kind: 'model', type: provider }))
  }

  const providers = Object.entries(AI_PROVIDER_CONFIG)

  return (
    <div className="fixed inset-0 z-80">
      <div className="absolute inset-0 bg-strand-text/58 backdrop-blur-[2px]" />
      <div className="relative flex min-h-screen items-center justify-center px-4 py-10 sm:px-6">
        <button
          type="button"
          onClick={handleContinue}
          className="absolute right-6 top-6 z-10 inline-flex h-10 w-10 items-center justify-center rounded-full border border-strand-border bg-strand-text/5 text-strand-text-muted transition hover:border-strand-text/25 hover:bg-strand-text/10 hover:text-strand-text"
          aria-label={isZh ? '跳过' : 'Skip'}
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
                {isZh ? '新手引导' : 'Beginner Guide'}
              </div>
              <h1 className="mt-2 text-[30px] font-bold leading-[1.08] tracking-tight text-strand-text sm:text-[38px]">
                {isZh ? '接入你自己的 AI 模型' : 'Connect your own AI model'}
              </h1>
            </div>
          </div>

          <div className="overflow-hidden rounded-[32px] border border-strand-border bg-strand-bg-lighter p-7 shadow-lg backdrop-blur-2xl sm:p-9">
            {loading ? (
              <div className="flex min-h-[240px] items-center justify-center text-sm text-strand-text-muted">
                {isZh ? '正在检查 AI 配置…' : 'Checking your AI setup…'}
              </div>
            ) : model ? (
              <div className="space-y-5">
                <div className="flex items-center gap-3 rounded-2xl border border-strand-success/20 bg-strand-success/10 px-5 py-4 text-strand-success">
                  <CheckCircle2 className="h-5 w-5 shrink-0" />
                  <div className="text-sm font-semibold">
                    {isZh
                      ? `已配置 AI 模型：${model.name || model.provider}`
                      : `AI model ready: ${model.name || model.provider}`}
                  </div>
                </div>
                <button
                  type="button"
                  onClick={handleContinue}
                  className="flex w-full items-center justify-center gap-3 rounded-[24px] bg-strand-gold px-5 py-3.5 text-[16px] font-bold text-strand-bg transition hover:bg-strand-gold-highlight"
                >
                  {isZh ? '继续配置交易所' : 'Continue to exchange setup'}
                  <ArrowRight className="h-5 w-5" />
                </button>
              </div>
            ) : (
              <div className="space-y-6">
                <p className="text-sm leading-6 text-strand-text-muted">
                  {isZh
                    ? 'Strand 使用你自己的 AI 服务商 API Key（BYOK）。调用费用由服务商直接向你计费，Strand 不代收任何费用。选择一个服务商，创建 API Key 后粘贴到 Strand 即可。'
                    : 'Strand uses your own AI provider API key (BYOK). The provider bills you directly — Strand never charges for model calls. Pick a provider, create an API key there, then paste it into Strand.'}
                </p>
                <div className="grid grid-cols-2 gap-3 sm:grid-cols-4">
                  {providers.map(([id, cfg]) => (
                    <button
                      key={id}
                      type="button"
                      onClick={() => handleAddKey(id)}
                      className="flex items-center gap-2 rounded-2xl border border-strand-border bg-strand-bg-deeper px-4 py-3 text-left text-sm font-semibold text-strand-text transition hover:border-strand-gold/40"
                    >
                      <Brain className="h-4 w-4 shrink-0 text-strand-gold" />
                      {cfg.apiName}
                    </button>
                  ))}
                </div>
                <button
                  type="button"
                  onClick={() => handleAddKey()}
                  className="flex w-full items-center justify-center gap-3 rounded-[24px] bg-strand-gold px-5 py-3.5 text-[16px] font-bold text-strand-bg transition hover:bg-strand-gold-highlight"
                >
                  <KeyRound className="h-5 w-5" />
                  {isZh ? '添加 AI API Key' : 'Add an AI API key'}
                </button>
              </div>
            )}
          </div>
        </div>
      </div>
    </div>
  )
}
