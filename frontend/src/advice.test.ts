import { adviceOf } from './advice'
import type { Insights } from './api'

const insights = (over: Partial<Insights> = {}, technical: Partial<Insights['technical']> = {}) =>
  ({ verdict: 'good-buy', technical: { rsi: 24, rsiZone: 'oversold', volumeRatio: 2, volumeConfirms: true, signal: 'sell', ...technical }, ...over }) as Insights

describe('adviceOf', () => {
  it.each([
    ['good-buy', 'verdictGoodBuy'],
    ['good-sell', 'verdictGoodSell'],
    ['neutral', 'verdictNeutral'],
    ['insufficient-data', 'verdictNoData'],
  ] as const)('is the usual verdict (%s) outside pro mode', (verdict, label) => {
    expect(adviceOf(insights({ verdict }), false)).toEqual({ verdict, label })
  })

  it.each([
    ['buy', 'good-buy', 'signalBuy'],
    ['sell', 'good-sell', 'signalSell'],
    ['hold', 'neutral', 'signalHold'],
    ['unknown', 'insufficient-data', 'signalUnknown'],
  ] as const)('is the technical signal (%s) in pro mode, in the look of the verdicts', (signal, verdict, label) => {
    expect(adviceOf(insights({ verdict: 'neutral' }, { signal }), true)).toEqual({ verdict, label })
  })
})
