import { useEffect, useId, useMemo, useState } from 'react'
import { adviceOf, VERDICT_ICONS } from './advice'
import { ItemButton } from './ItemButton'
import { fetchValuation } from './api'
import type { Valuation } from './api'
import { formatPct, formatPercent } from './format'
import { useI18n } from './i18nContext'
import { toQuantity, totalsOf, worthOf } from './holdings'
import type { Holding } from './holdings'
import { Money } from './Money'

interface Props {
  realm: number | undefined
  /** Every purchase kept; only those bought in this market are shown. */
  holdings: Holding[]
  /** Changes when newer prices arrive, so what is shown is asked for again. */
  refreshKey: number
  /** Pro mode: the advice is the technical signal. */
  pro: boolean
  onRemove: (id: number) => void
  onChangeQuantity: (id: number, quantity: number) => void
  onOpenItem: (id: number, name: string) => void
}

/** A quantity that can be edited in place: it is kept when the field is left or Enter is pressed, if it is a whole number. */
function QuantityField({ quantity, label, onCommit }: { quantity: number; label: string; onCommit: (quantity: number) => void }) {
  const [draft, setDraft] = useState(String(quantity))
  const [shown, setShown] = useState(quantity)
  if (shown !== quantity) {
    // the quantity was changed from outside: show it
    setShown(quantity)
    setDraft(String(quantity))
  }
  const commit = () => {
    const typed = toQuantity(draft)
    if (typed !== null && typed !== quantity) onCommit(typed)
    else setDraft(String(quantity)) // what was typed makes no sense, or changes nothing
  }
  return (
    <input
      type="text"
      inputMode="numeric"
      className="qty"
      aria-label={label}
      autoComplete="off"
      value={draft}
      onChange={(e) => setDraft(e.target.value)}
      onBlur={commit}
      onKeyDown={(e) => {
        if (e.key === 'Enter') {
          e.preventDefault()
          commit()
        }
      }}
    />
  )
}

type Tone = 'positive' | 'negative' | 'neutral'
const toneOf = (n: number): Tone => (n > 0 ? 'positive' : n < 0 ? 'negative' : 'neutral')

/** A signed amount of copper: only a loss gets a sign. */
function Signed({ copper }: { copper: number }) {
  return (
    <>
      {copper < 0 && '-'}
      <Money copper={Math.abs(copper)} />
    </>
  )
}

/** What is held in a market, what it cost and what it would fetch now after the auction house cut. */
export function Inventory({ realm, holdings, refreshKey, pro, onRemove, onChangeQuantity, onOpenItem }: Props) {
  const { lang, t, tn } = useI18n()
  const headingId = useId()
  const mine = useMemo(() => holdings.filter((h) => h.realm === realm), [holdings, realm])
  const idsKey = [...new Set(mine.map((h) => h.itemId))].sort((a, b) => a - b).join(',')
  // What the market said, kept while newer prices are asked for. It is only good for the market it was asked in.
  const [answer, setAnswer] = useState<{ realm: number; byId: Map<number, Valuation> }>()
  const [failed, setFailed] = useState(false)

  useEffect(() => {
    if (realm === undefined || idsKey === '') return
    let stale = false
    fetchValuation(realm, idsKey.split(',').map(Number), lang)
      .then((list) => {
        if (stale) return
        setAnswer({ realm, byId: new Map(list.map((v) => [v.id, v])) })
        setFailed(false)
      })
      .catch(() => !stale && setFailed(true))
    return () => {
      stale = true
    }
  }, [realm, idsKey, lang, refreshKey])

  const byId = answer && answer.realm === realm ? answer.byId : undefined
  const rows = mine.map((h) => {
    const valuation = byId?.get(h.itemId)
    return { h, valuation, worth: worthOf(h, valuation?.insights?.netAtListPrice ?? null) }
  })
  const totals = totalsOf(rows.map((r) => r.worth))
  const cut = rows.find((r) => r.valuation?.insights)?.valuation?.insights?.cutPercent
  const anyPriced = rows.some((r) => r.worth.value !== null)

  return (
    <section className="card inventory" aria-labelledby={headingId}>
      <h2 id={headingId}>{t('invTitle')}</h2>
      <p className="muted">{t('invIntro')}</p>

      {mine.length === 0 && <p className="muted hint">{t('invEmpty')}</p>}
      {failed && (
        <p role="alert" className="alert">
          {t('error')}
        </p>
      )}
      {mine.length > 0 && !byId && !failed && <p className="muted hint">{t('invLoading')}</p>}

      {mine.length > 0 && (
        <>
          {anyPriced && cut !== undefined && (
            <p role="status" className="plan-summary">
              {tn('invSummary', {
                cost: <Money copper={totals.cost} />,
                value: <Money copper={totals.value} />,
                cut: formatPercent(cut, lang),
                profit: <Signed copper={totals.profit} />,
                ret: formatPct(totals.returnPct, lang),
              })}
            </p>
          )}
          <div className="plan-scroll">
            <table className="plan inventory-table">
              <thead>
                <tr>
                  <th scope="col">{t('colItem')}</th>
                  <th scope="col" className="num">{t('invColQty')}</th>
                  <th scope="col" className="num">{t('invColPaid')}</th>
                  <th scope="col" className="num">{t('invColNow')}</th>
                  <th scope="col" className="num">{t('invColProfit')}</th>
                  <th scope="col">{t('invColAdvice')}</th>
                  <th scope="col"><span className="sr-only">{t('invColRemove')}</span></th>
                </tr>
              </thead>
              <tbody>
                {rows.map(({ h, valuation, worth }) => {
                  const name = valuation?.name || `#${h.itemId}`
                  const insights = valuation?.insights
                  const advice = insights ? adviceOf(insights, pro) : undefined
                  return (
                    <tr key={h.id}>
                      <td>
                        <ItemButton
                          type="button"
                          className="result"
                          name={name}
                          tooltip={valuation?.tooltip}
                          disabled={!valuation?.name}
                          onClick={() => onOpenItem(h.itemId, name)}
                        >
                          {valuation?.icon && <img src={valuation.icon} alt="" width={28} height={28} loading="lazy" className="icon" />}
                          <span className="name">{name}</span>
                        </ItemButton>
                      </td>
                      <td className="num">
                        <QuantityField quantity={h.quantity} label={t('invQuantityOf', { name })} onCommit={(q) => onChangeQuantity(h.id, q)} />
                      </td>
                      <td className="num"><Money copper={h.unitPrice} /></td>
                      <td className="num">{insights ? <Money copper={insights.netAtListPrice} /> : t('na')}</td>
                      <td className="num" data-tone={worth.profit === null ? undefined : toneOf(worth.profit)}>
                        {worth.profit === null ? (
                          t('na')
                        ) : (
                          <>
                            <Signed copper={worth.profit} />
                            <span className="small block">{formatPct(worth.returnPct, lang)}</span>
                          </>
                        )}
                      </td>
                      <td>
                        {advice ? (
                          <span className="advice" data-verdict={advice.verdict}>
                            <span aria-hidden="true">{VERDICT_ICONS[advice.verdict]}</span> {t(advice.label)}
                          </span>
                        ) : (
                          t('na')
                        )}
                      </td>
                      <td>
                        <button type="button" className="remove" aria-label={t('invRemove', { name })} onClick={() => onRemove(h.id)}>
                          ✕
                        </button>
                      </td>
                    </tr>
                  )
                })}
              </tbody>
            </table>
          </div>
          {totals.partial && <p className="muted small">{t('invPartial')}</p>}
          <p className="muted small">{t('invNote')}</p>
        </>
      )}
    </section>
  )
}
