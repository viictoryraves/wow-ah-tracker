import type { Insights, Signal, Verdict } from './api'
import type { Key } from './i18n'

export const VERDICT_LABELS: Record<Verdict, Key> = {
  'good-buy': 'verdictGoodBuy',
  'good-sell': 'verdictGoodSell',
  neutral: 'verdictNeutral',
  'insufficient-data': 'verdictNoData',
}

export const VERDICT_ICONS: Record<Verdict, string> = {
  'good-buy': '▼',
  'good-sell': '▲',
  neutral: '●',
  'insufficient-data': 'ⓘ',
}

// In pro mode the technical signal takes the place of the verdict, with the same colours and icons.
const SIGNAL_VERDICT: Record<Signal, Verdict> = {
  buy: 'good-buy',
  sell: 'good-sell',
  hold: 'neutral',
  unknown: 'insufficient-data',
}

const SIGNAL_LABELS: Record<Signal, Key> = {
  buy: 'signalBuy',
  sell: 'signalSell',
  hold: 'signalHold',
  unknown: 'signalUnknown',
}

/** What to tell about an item: the usual verdict, or in pro mode the technical signal, dressed as a verdict. */
export function adviceOf(insights: Insights, pro: boolean): { verdict: Verdict; label: Key } {
  if (!pro) return { verdict: insights.verdict, label: VERDICT_LABELS[insights.verdict] }
  return { verdict: SIGNAL_VERDICT[insights.technical.signal], label: SIGNAL_LABELS[insights.technical.signal] }
}
