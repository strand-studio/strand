import { Link } from 'react-router'
import { BrandLogo } from '../common/BrandLogo'
import type { Language } from '../../i18n/translations'
import { ROUTES } from '../../router/paths'

export function AuthBrandPanel({ language }: { language: Language }) {
  return (
    <section className="hidden lg:flex flex-col justify-between p-12 xl:p-16 relative overflow-hidden">
      <div className="absolute -left-32 top-1/3 w-md h-112 bg-strand-gold/6 rounded-full blur-3xl pointer-events-none" />
      <div className="absolute -right-16 bottom-0 w-72 h-72 bg-strand-accent/4 rounded-full blur-3xl pointer-events-none" />

      <div className="flex items-center gap-3 relative">
        <Link
          to={ROUTES.home}
          className="inline-flex items-center transition-opacity hover:opacity-85"
          aria-label="Strand home"
        >
          <BrandLogo />
        </Link>
      </div>

      <div className="relative max-w-lg">
        <div className="inline-flex items-center gap-2 mb-7 px-3 py-1 rounded-full border border-strand-gold/20 bg-strand-gold/6">
          <div className="w-1.5 h-1.5 rounded-full bg-strand-gold" />
          <span className="text-xs font-medium text-strand-gold">
            Your trading workspace
          </span>
        </div>
        <h2 className="text-4xl xl:text-5xl font-bold tracking-tight text-strand-text leading-[1.05]">
          {language === 'zh' ? (
            <>
              自托管
              <br />
              <span className="text-strand-gold">AI 交易终端</span>
            </>
          ) : language === 'id' ? (
            <>
              Terminal trading AI
              <br />
              <span className="text-strand-gold">yang Anda host sendiri</span>
            </>
          ) : (
            <>
              Self-hosted
              <br />
              <span className="text-strand-gold">AI trading terminal</span>
            </>
          )}
        </h2>
        <p className="mt-5 text-strand-text-muted text-base leading-relaxed max-w-md">
          {language === 'zh'
            ? '自动驾驶按你的策略规则由 AI 决策；交易页对比计划后再确认。支持 Hyperliquid 与主流 CEX——密钥留在你自己的机器上。'
            : language === 'id'
              ? 'Autopilot memutuskan dengan AI mengikuti aturan strategi Anda; Trade membandingkan rencana sebelum Anda konfirmasi. Hyperliquid dan CEX utama — kunci tetap di mesin Anda.'
              : 'Autopilot lets AI decide within your strategy rules; Trade compares plans before you confirm. Hyperliquid and major CEXs — keys stay on your machine.'}
        </p>
      </div>

      <div className="relative grid grid-cols-3 gap-8 max-w-md">
        <Stat
          value="10+"
          label={language === 'id' ? 'Bursa' : 'Exchanges'}
        />
        <Stat
          value="7"
          label={language === 'id' ? 'Model AI' : 'AI Models'}
        />
        <Stat
          value="24/7"
          label={language === 'id' ? 'Sepanjang Waktu' : 'Always On'}
        />
      </div>
    </section>
  )
}

function Stat({ value, label }: { value: string; label: string }) {
  return (
    <div>
      <div className="font-sans text-2xl xl:text-3xl font-bold text-strand-text">
        {value}
      </div>
      <div className="mt-1 text-[10.5px] uppercase tracking-[0.14em] text-strand-text-muted">
        {label}
      </div>
    </div>
  )
}
