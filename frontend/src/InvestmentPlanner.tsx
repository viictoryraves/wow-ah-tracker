import { useCallback, useEffect, useId, useRef, useState } from 'react'
import { fetchPlan } from './api'
import { CoinInputs } from './CoinInputs'
import { ItemButton } from './ItemButton'
import { NO_COINS, toCopper } from './coins'
import type { Coins } from './coins'
import type { Plan, Technical } from './api'
import { formatCount, formatDecimal, formatPercent } from './format'
import { useI18n } from './i18nContext'
import { Money } from './Money'
import { ProSwitch } from './ProSwitch'
import { ZONE_LABELS } from './zones'

// Risk is shown in words as well as a number, so it never relies on colour alone.
const LOW_RISK_PCT = 15
const MEDIUM_RISK_PCT = 35

interface Props {
  realm: number | undefined
  /** Pro mode: only items with a technical buy signal, each with the RSI and volume behind it. */
  pro: boolean
  onProChange: (pro: boolean) => void
  onOpenItem: (id: number, name: string) => void
}

/** The RSI and the volume ratio behind a buy signal, as two cells; the hover says what each means. */
function TechnicalCells({ technical: ta }: { technical?: Technical }) {
  const { lang, t } = useI18n()
  if (!ta || ta.rsi === null || ta.volumeRatio === null) {
    return (
      <>
        <td className="num">{t('na')}</td>
        <td className="num">{t('na')}</td>
      </>
    )
  }
  return (
    <>
      <td className="num" title={ta.rsiZone === 'unknown' ? undefined : t(ZONE_LABELS[ta.rsiZone])}>{formatDecimal(ta.rsi, lang)}</td>
      <td className="num" title={t(ta.volumeConfirms ? 'volumeAboveTitle' : 'volumeBelowTitle')}>
        {formatDecimal(ta.volumeRatio, lang, 2)}×
      </td>
    </>
  )
}

type State = { kind: 'idle' } | { kind: 'loading' } | { kind: 'error' } | { kind: 'invalid' } | { kind: 'done'; plan: Plan }

/** Takes an amount of gold and lists the best items to buy with it, what to expect from selling them, and the risk. */
export function InvestmentPlanner({ realm, pro, onProChange, onOpenItem }: Props) {
  const { lang, t, tn } = useI18n()
  const headingId = useId()
  const [amount, setAmount] = useState<Coins>(NO_COINS)
  const [state, setState] = useState<State>({ kind: 'idle' })
  const seq = useRef(0) // answers to older questions are ignored
  const asked = useRef<number>(undefined) // the budget of the plan on screen, to ask again when the language or the mode changes

  const run = useCallback(
    (copper: number) => {
      if (realm === undefined) return
      asked.current = copper
      const mine = ++seq.current
      setState({ kind: 'loading' })
      fetchPlan(realm, copper, lang, pro)
        .then((plan) => mine === seq.current && setState({ kind: 'done', plan }))
        .catch(() => mine === seq.current && setState({ kind: 'error' }))
    },
    [realm, lang, pro],
  )

  // The names come in the language of the page and the picks depend on the mode: ask again when either changes.
  const first = useRef(true)
  useEffect(() => {
    if (first.current) {
      first.current = false
      return
    }
    if (asked.current !== undefined) run(asked.current)
  }, [lang, run])

  const submit = (e: React.FormEvent) => {
    e.preventDefault()
    const copper = toCopper(amount)
    if (copper === null) {
      seq.current++ // anything still on its way is no longer wanted
      setState({ kind: 'invalid' })
      return
    }
    run(copper)
  }

  const riskLabel = (pct: number) => t(pct < LOW_RISK_PCT ? 'riskLow' : pct < MEDIUM_RISK_PCT ? 'riskMedium' : 'riskHigh')
  const riskLevel = (pct: number) => (pct < LOW_RISK_PCT ? 'low' : pct < MEDIUM_RISK_PCT ? 'medium' : 'high')
  const whole = (pct: number) => formatPercent(Math.round(pct), lang)

  return (
    <section className="card planner" aria-labelledby={headingId}>
      <div className="planner-head">
        <h2 id={headingId}>{t('planTitle')}</h2>
        <ProSwitch pro={pro} onChange={onProChange} />
      </div>
      <p className="muted">{t(pro ? 'planIntroPro' : 'planIntro')}</p>
      <form onSubmit={submit} className="coin-form">
        <CoinInputs legend={t('planBudget')} value={amount} onChange={setAmount} goldPlaceholder={t('planBudgetPlaceholder')} />
        <button type="submit" className="primary" disabled={realm === undefined}>
          {t('planGo')}
        </button>
      </form>

      {state.kind === 'invalid' && (
        <p role="alert" className="alert">
          {t('planInvalid')}
        </p>
      )}
      {state.kind === 'error' && (
        <p role="alert" className="alert">
          {t('error')}
        </p>
      )}
      {state.kind === 'loading' && <p className="muted hint">{t('planLoading')}</p>}

      {state.kind === 'done' && state.plan.picks.length === 0 && (
        <div className="muted hint">
          <p>{t(pro ? 'planNonePro' : 'planNone')}</p>
          <p className="small">{t(pro ? 'planNoneWhyPro' : 'planNoneWhy')}</p>
        </div>
      )}

      {state.kind === 'done' && state.plan.picks.length > 0 && (
        <>
          <p role="status" className="plan-summary">
            {tn('planSummary', {
              spent: <Money copper={state.plan.spent} />,
              budget: <Money copper={state.plan.budget} />,
              profit: <Money copper={state.plan.profit} />,
              cut: formatPercent(state.plan.cutPercent, lang),
              ret: whole(state.plan.returnPct),
            })}
            {state.plan.unspent > 0 && (
              <>
                {' '}
                <span className="muted">{tn('planLeft', { amount: <Money copper={state.plan.unspent} /> })}</span>
              </>
            )}
          </p>
          <div className="plan-scroll">
            <table className="plan">
              <thead>
                <tr>
                  <th scope="col">{t('colItem')}</th>
                  <th scope="col" className="num">{t('soldPerDay')}</th>
                  <th scope="col" className="num">{t('planColBuy')}</th>
                  <th scope="col" className="num">{t('planColSell')}</th>
                  <th scope="col" className="num">{t('planColUnits')}</th>
                  <th scope="col" className="num">{t('planColCost')}</th>
                  <th scope="col" className="num">{t('planColProfit')}</th>
                  <th scope="col" className="num">{t('planColReturn')}</th>
                  <th scope="col" className="num">{t('planColRisk')}</th>
                  {pro && <th scope="col" className="num">{t('planColRsi')}</th>}
                  {pro && <th scope="col" className="num">{t('planColVolume')}</th>}
                </tr>
              </thead>
              <tbody>
                {state.plan.picks.map((p) => (
                  <tr key={p.id}>
                    <td>
                      <ItemButton type="button" className="result" name={p.name} tooltip={p.tooltip} onClick={() => onOpenItem(p.id, p.name)}>
                        {p.icon && <img src={p.icon} alt="" width={28} height={28} loading="lazy" className="icon" />}
                        <span className="name">{p.name}</span>
                      </ItemButton>
                    </td>
                    <td className="num" title={t('demandHigh')}>{formatCount(Math.round(p.soldPerDay), lang)}</td>
                    <td className="num"><Money copper={p.buy} /></td>
                    <td className="num">
                      <Money copper={p.sell} />
                      <span className="muted small block">{tn('planAfterCut', { net: <Money copper={p.net} /> })}</span>
                    </td>
                    <td className="num">{formatCount(p.units, lang)}</td>
                    <td className="num"><Money copper={p.cost} /></td>
                    <td className="num profit"><Money copper={p.profit} /></td>
                    <td className="num">{whole(p.returnPct)}</td>
                    <td className="num" title={t('planDays', { days: formatDecimal(p.daysToSell, lang) })}>
                      <span className="risk" data-risk={riskLevel(p.riskPct)}>
                        {whole(p.riskPct)} · {riskLabel(p.riskPct)}
                      </span>
                    </td>
                    {pro && <TechnicalCells technical={p.technical} />}
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
          <p className="muted small">{t('planNote')}</p>
          {pro && <p className="muted small">{t('proNote')}</p>}
        </>
      )}
    </section>
  )
}
