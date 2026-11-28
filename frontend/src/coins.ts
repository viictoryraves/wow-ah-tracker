import { moneyParts } from './format'

// No character holds more than 2^31-1 copper (214,748g 36s 47c), so no price or budget can be more than that.
export const MAX_COPPER = 2147483647

/** Gold, silver and copper as typed into three fields. */
export interface Coins {
  gold: string
  silver: string
  copper: string
}

export const NO_COINS: Coins = { gold: '', silver: '', copper: '' }

/**
 * Gold, silver and copper as typed, as copper. Each is a whole number or empty (empty is none), and silver or
 * copper may pass 99: 150 silver is 1 gold and 50 silver, as the game counts it. Null when it is not a usable
 * amount: nothing at all, not whole numbers, or more than a character can hold.
 */
export function toCopper({ gold, silver, copper }: Coins): number | null {
  const parts = [gold, silver, copper].map((p) => p.trim())
  if (!parts.every((p) => p === '' || /^\d+$/.test(p))) return null
  const [g, s, c] = parts.map((p) => (p === '' ? 0 : Number(p)))
  const total = g * 10000 + s * 100 + c
  return total >= 1 && total <= MAX_COPPER ? total : null
}

/** An amount of copper split into the three fields, a coin of nothing left empty. */
export function coinsOf(amount: number): Coins {
  const m = moneyParts(amount)
  if (!m) return NO_COINS
  const text = (n: number) => (n === 0 ? '' : String(n))
  return { gold: text(m.gold), silver: text(m.silver), copper: text(m.copper) }
}
