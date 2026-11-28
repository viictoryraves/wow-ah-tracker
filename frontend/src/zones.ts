import type { RsiZone } from './api'
import type { Key } from './i18n'

/** The words for where an RSI stands. An unknown zone has none: the RSI is not known either. */
export const ZONE_LABELS: Record<Exclude<RsiZone, 'unknown'>, Key> = {
  oversold: 'zoneOversold',
  neutral: 'zoneNeutral',
  overbought: 'zoneOverbought',
}
