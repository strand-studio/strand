import type { ReactNode } from 'react'
import type { GridStrategyConfig } from '../../types'

const text = (language: string, zh: string, en: string, id?: string) =>
  language === 'zh' ? zh : language === 'id' ? id || en : en

export const defaultGridConfig = (): GridStrategyConfig => ({
  symbol: 'BTCUSDT',
  grid_count: 10,
  total_investment: 100,
  leverage: 2,
  upper_price: 0,
  lower_price: 0,
  use_atr_bounds: true,
  atr_multiplier: 2,
  distribution: 'gaussian',
  max_drawdown_pct: 15,
  stop_loss_pct: 5,
  daily_loss_limit_pct: 10,
  use_maker_only: true,
})

export function gridConfigError(
  grid: GridStrategyConfig | null | undefined,
  language: string
): string | null {
  if (!grid) {
    return text(language, '缺少网格参数', 'Grid settings are missing', 'Pengaturan grid hilang')
  }
  if (!grid.symbol.trim()) {
    return text(language, '请填写交易对', 'Enter a trading symbol', 'Isi simbol trading')
  }
  if (grid.grid_count < 5 || grid.grid_count > 50) {
    return text(language, '网格数量需在 5 到 50 之间', 'Grid count must be between 5 and 50', 'Jumlah grid harus 5–50')
  }
  if (!(grid.total_investment > 0)) {
    return text(language, '投入金额必须大于 0', 'Investment must be greater than 0', 'Investasi harus lebih dari 0')
  }
  if (grid.leverage < 1 || grid.leverage > 20) {
    return text(language, '杠杆需在 1 到 20 之间', 'Leverage must be between 1 and 20', 'Leverage harus 1–20')
  }
  if (!grid.use_atr_bounds && !(grid.upper_price > grid.lower_price && grid.lower_price > 0)) {
    return text(
      language,
      '手动区间要求上沿高于下沿，且下沿大于 0',
      'Manual bounds need an upper price above a positive lower price',
      'Batas manual membutuhkan harga atas di atas harga bawah yang positif'
    )
  }
  if (grid.use_atr_bounds && !(grid.atr_multiplier > 0)) {
    return text(language, 'ATR 倍数必须大于 0', 'ATR multiplier must be positive', 'Pengali ATR harus positif')
  }
  return null
}

function Field({
  label,
  children,
}: {
  label: string
  children: ReactNode
}) {
  return (
    <label className="block text-xs text-strand-text-muted">
      <span className="mb-1 block">{label}</span>
      {children}
    </label>
  )
}

const inputClass =
  'w-full rounded-lg border border-strand-border bg-strand-bg px-3 py-2 text-sm text-strand-text outline-hidden'

export function GridStrategyEditor({
  language,
  value,
  onChange,
}: {
  language: string
  value: GridStrategyConfig
  onChange: (next: GridStrategyConfig) => void
}) {
  const patch = (partial: Partial<GridStrategyConfig>) =>
    onChange({ ...value, ...partial })

  return (
    <div className="space-y-4">
      <p className="text-sm leading-6 text-strand-text-muted">
        {text(
          language,
          '网格策略按价格区间挂单，运行时不调用 AI。启动仍走 Autopilot，只需已配置的交易所账户，模拟盘即可。',
          'A grid strategy places orders across a price range and does not call the AI while running. Launch still goes through Autopilot and only needs a configured exchange account, including paper.',
          'Strategi grid memasang order pada rentang harga dan tidak memanggil AI saat berjalan. Peluncuran tetap melalui Autopilot dan hanya membutuhkan akun bursa, termasuk akun simulasi.'
        )}
      </p>
      <div className="grid gap-3 sm:grid-cols-2 lg:grid-cols-4">
        <Field label={text(language, '交易对', 'Symbol', 'Simbol')}>
          <input
            className={inputClass}
            value={value.symbol}
            onChange={(event) =>
              patch({ symbol: event.target.value.toUpperCase() })
            }
          />
        </Field>
        <Field label={text(language, '网格数量', 'Grid count', 'Jumlah grid')}>
          <input
            className={inputClass}
            type="number"
            min={5}
            max={50}
            value={value.grid_count}
            onChange={(event) =>
              patch({ grid_count: Number(event.target.value) })
            }
          />
        </Field>
        <Field label={text(language, '投入 USDT', 'Investment USDT', 'Investasi USDT')}>
          <input
            className={inputClass}
            type="number"
            min={1}
            value={value.total_investment}
            onChange={(event) =>
              patch({ total_investment: Number(event.target.value) })
            }
          />
        </Field>
        <Field label={text(language, '杠杆', 'Leverage', 'Leverage')}>
          <input
            className={inputClass}
            type="number"
            min={1}
            max={20}
            value={value.leverage}
            onChange={(event) =>
              patch({ leverage: Number(event.target.value) })
            }
          />
        </Field>
      </div>

      <label className="flex items-center gap-2 text-sm text-strand-text">
        <input
          type="checkbox"
          checked={value.use_atr_bounds}
          onChange={(event) => patch({ use_atr_bounds: event.target.checked })}
        />
        {text(
          language,
          '用 ATR 自动计算上下沿',
          'Calculate bounds from ATR',
          'Hitung batas dari ATR'
        )}
      </label>

      {value.use_atr_bounds ? (
        <div className="grid gap-3 sm:grid-cols-2 lg:grid-cols-4">
        <Field label={text(language, 'ATR 倍数', 'ATR multiplier', 'Pengali ATR')}>
          <input
            className={inputClass}
            type="number"
            min={0.1}
            step={0.1}
            value={value.atr_multiplier}
            onChange={(event) =>
              patch({ atr_multiplier: Number(event.target.value) })
            }
          />
        </Field>
        </div>
      ) : (
        <div className="grid gap-3 sm:grid-cols-2">
          <Field label={text(language, '下沿价格', 'Lower price', 'Harga bawah')}>
            <input
              className={inputClass}
              type="number"
              value={value.lower_price}
              onChange={(event) =>
                patch({ lower_price: Number(event.target.value) })
              }
            />
          </Field>
          <Field label={text(language, '上沿价格', 'Upper price', 'Harga atas')}>
            <input
              className={inputClass}
              type="number"
              value={value.upper_price}
              onChange={(event) =>
                patch({ upper_price: Number(event.target.value) })
              }
            />
          </Field>
        </div>
      )}

      <div className="grid gap-3 sm:grid-cols-2 lg:grid-cols-4">
        <Field label={text(language, '分布', 'Distribution', 'Distribusi')}>
          <select
            className={inputClass}
            value={value.distribution}
            onChange={(event) =>
              patch({
                distribution: event.target.value as GridStrategyConfig['distribution'],
              })
            }
          >
            <option value="gaussian">gaussian</option>
            <option value="uniform">uniform</option>
            <option value="pyramid">pyramid</option>
          </select>
        </Field>
        <Field label={text(language, '最大回撤 %', 'Max drawdown %', 'Drawdown maks %')}>
          <input
            className={inputClass}
            type="number"
            value={value.max_drawdown_pct}
            onChange={(event) =>
              patch({ max_drawdown_pct: Number(event.target.value) })
            }
          />
        </Field>
        <Field label={text(language, '止损 %', 'Stop loss %', 'Stop loss %')}>
          <input
            className={inputClass}
            type="number"
            value={value.stop_loss_pct}
            onChange={(event) =>
              patch({ stop_loss_pct: Number(event.target.value) })
            }
          />
        </Field>
        <Field label={text(language, '日亏上限 %', 'Daily loss limit %', 'Batas rugi harian %')}>
          <input
            className={inputClass}
            type="number"
            value={value.daily_loss_limit_pct}
            onChange={(event) =>
              patch({ daily_loss_limit_pct: Number(event.target.value) })
            }
          />
        </Field>
      </div>

      <label className="flex items-center gap-2 text-sm text-strand-text">
        <input
          type="checkbox"
          checked={value.use_maker_only}
          onChange={(event) => patch({ use_maker_only: event.target.checked })}
        />
        {text(language, '只挂 Maker 单', 'Maker orders only', 'Hanya order maker')}
      </label>
    </div>
  )
}
