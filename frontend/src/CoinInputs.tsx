import type { Coins } from './coins'
import type { Key } from './i18n'
import { useI18n } from './i18nContext'

const FIELDS: { coin: keyof Coins; label: Key }[] = [
  { coin: 'gold', label: 'planGold' },
  { coin: 'silver', label: 'planSilver' },
  { coin: 'copper', label: 'planCopper' },
]

interface Props {
  legend: string
  value: Coins
  onChange: (coins: Coins) => void
  goldPlaceholder?: string
}

/** An amount of money as three fields, gold, silver and copper, the way the game counts it. */
export function CoinInputs({ legend, value, onChange, goldPlaceholder = '0' }: Props) {
  const { t } = useI18n()
  return (
    <fieldset className="amount">
      <legend>{legend}</legend>
      {FIELDS.map(({ coin, label }) => (
        <label key={coin} className="field">
          <span>
            <span className="coin" data-coin={coin} aria-hidden="true" /> {t(label)}
          </span>
          <input
            type="text"
            inputMode="numeric"
            data-coin={coin}
            value={value[coin]}
            placeholder={coin === 'gold' ? goldPlaceholder : '0'}
            autoComplete="off"
            onChange={(e) => onChange({ ...value, [coin]: e.target.value })}
          />
        </label>
      ))}
    </fieldset>
  )
}
