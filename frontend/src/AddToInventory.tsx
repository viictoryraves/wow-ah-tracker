import { useState } from 'react'
import { CoinInputs } from './CoinInputs'
import { coinsOf, NO_COINS, toCopper } from './coins'
import type { Coins } from './coins'
import { formatCount } from './format'
import { useI18n } from './i18nContext'
import { toQuantity } from './holdings'
import type { Holding } from './holdings'

interface Props {
  /** The item being looked at and its lowest price now, which is what most purchases cost. */
  item: { id: number; name: string; min: number }
  realm: number
  onAdd: (purchase: Omit<Holding, 'id'>) => void
}

/** A button that opens a small form to record that some of this item was bought, and at what price. */
export function AddToInventory({ item, realm, onAdd }: Props) {
  const { lang, t } = useI18n()
  const [open, setOpen] = useState(false)
  const [quantity, setQuantity] = useState('1')
  const [price, setPrice] = useState<Coins>(NO_COINS)
  const [invalid, setInvalid] = useState(false)
  const [added, setAdded] = useState<number>()

  const begin = () => {
    setQuantity('1')
    setPrice(coinsOf(item.min))
    setInvalid(false)
    setAdded(undefined)
    setOpen(true)
  }
  const cancel = () => {
    setInvalid(false)
    setOpen(false)
  }
  const submit = (e: React.FormEvent) => {
    e.preventDefault()
    const units = toQuantity(quantity)
    const unitPrice = toCopper(price)
    if (units === null || unitPrice === null) {
      setInvalid(true)
      return
    }
    onAdd({ itemId: item.id, realm, quantity: units, unitPrice })
    setAdded(units)
    setInvalid(false)
    setOpen(false)
  }

  return (
    <div className="add-inventory">
      <button type="button" aria-expanded={open} onClick={open ? cancel : begin}>
        {t('invAdd')}
      </button>
      {added !== undefined && !open && (
        <p role="status" className="muted small">
          {t('invAdded', { quantity: formatCount(added, lang), name: item.name })}
        </p>
      )}
      {open && (
        <form onSubmit={submit} className="coin-form">
          <label className="field">
            <span>{t('invQuantity')}</span>
            <input type="text" inputMode="numeric" value={quantity} autoComplete="off" onChange={(e) => setQuantity(e.target.value)} />
          </label>
          <CoinInputs legend={t('invPricePaid')} value={price} onChange={setPrice} />
          <button type="submit" className="primary">
            {t('invSave')}
          </button>
          <button type="button" onClick={cancel}>
            {t('invCancel')}
          </button>
        </form>
      )}
      {open && invalid && (
        <p role="alert" className="alert">
          {t('invInvalid')}
        </p>
      )}
    </div>
  )
}
