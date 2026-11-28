import { useCallback, useEffect, useRef, useState } from 'react'
import { MAX_COPPER } from './coins'

/**
 * One purchase: a quantity of an item bought in a market (an auction house) at one price per unit, in copper.
 * Two purchases of the same item stay apart, since they were bought at different prices.
 */
export interface Holding {
  id: number
  realm: number
  itemId: number
  quantity: number
  unitPrice: number
}

/** The most units of one purchase that are kept. */
export const MAX_QUANTITY = 10_000_000

const STORAGE_KEY = 'inventory'

const whole = (n: unknown, min: number, max: number): n is number =>
  typeof n === 'number' && Number.isInteger(n) && n >= min && n <= max

function isHolding(x: unknown): x is Holding {
  if (typeof x !== 'object' || x === null) return false
  const h = x as Record<string, unknown>
  return (
    whole(h.id, 1, Number.MAX_SAFE_INTEGER) &&
    whole(h.realm, 1, Number.MAX_SAFE_INTEGER) &&
    whole(h.itemId, 1, Number.MAX_SAFE_INTEGER) &&
    whole(h.quantity, 1, MAX_QUANTITY) &&
    whole(h.unitPrice, 1, MAX_COPPER)
  )
}

/** What a previous visit kept. The inventory lives in this browser only: nothing about it is sent anywhere. */
export function loadHoldings(): Holding[] {
  try {
    const saved: unknown = JSON.parse(localStorage.getItem(STORAGE_KEY) ?? '[]')
    if (!Array.isArray(saved)) return []
    const seen = new Set<number>()
    return saved.filter((h): h is Holding => isHolding(h) && !seen.has(h.id) && !!seen.add(h.id))
  } catch {
    return [] // not saved yet, corrupted, or storage is blocked
  }
}

export function saveHoldings(holdings: Holding[]) {
  try {
    localStorage.setItem(STORAGE_KEY, JSON.stringify(holdings))
  } catch {
    // not saving is fine
  }
}

/** The list with one more purchase, numbered above all the others. */
export function addHolding(list: Holding[], purchase: Omit<Holding, 'id'>): Holding[] {
  return [...list, { ...purchase, id: Math.max(0, ...list.map((h) => h.id)) + 1 }]
}

export const removeHolding = (list: Holding[], id: number): Holding[] => list.filter((h) => h.id !== id)

/** The list with one purchase's quantity changed; the same list when the quantity makes no sense. */
export function setQuantity(list: Holding[], id: number, quantity: number): Holding[] {
  if (!whole(quantity, 1, MAX_QUANTITY)) return list
  return list.map((h) => (h.id === id ? { ...h, quantity } : h))
}

/** A quantity as typed: a whole number from 1 up to what is kept, else null. */
export function toQuantity(text: string): number | null {
  const t = text.trim()
  if (!/^\d+$/.test(t)) return null
  const n = Number(t)
  return whole(n, 1, MAX_QUANTITY) ? n : null
}

/** What a purchase cost and, when the market has a price for it, what it is worth now. All in copper. */
export interface Worth {
  cost: number
  value: number | null
  profit: number | null
  returnPct: number | null
}

/** A purchase against what one unit would fetch now after the cut (null when the market has no price for it). */
export function worthOf(h: Holding, netEach: number | null): Worth {
  const cost = h.quantity * h.unitPrice
  if (netEach === null) return { cost, value: null, profit: null, returnPct: null }
  const value = h.quantity * netEach
  const profit = value - cost
  return { cost, value, profit, returnPct: (100 * profit) / cost }
}

export interface Totals {
  cost: number
  value: number
  profit: number
  returnPct: number | null
  /** Some purchases have no price and are left out of the figures above. */
  partial: boolean
}

/** The sum of the purchases that have a price. */
export function totalsOf(worths: Worth[]): Totals {
  const priced = worths.filter((w) => w.value !== null)
  const cost = priced.reduce((sum, w) => sum + w.cost, 0)
  const value = priced.reduce((sum, w) => sum + (w.value ?? 0), 0)
  return {
    cost,
    value,
    profit: value - cost,
    returnPct: cost > 0 ? (100 * (value - cost)) / cost : null,
    partial: priced.length < worths.length,
  }
}

/** The inventory, loaded from this browser and saved back after every change. */
export function useInventory() {
  const [holdings, setHoldings] = useState(loadHoldings)
  const first = useRef(true)
  useEffect(() => {
    if (first.current) {
      first.current = false // what was just loaded does not need saving again
      return
    }
    saveHoldings(holdings)
  }, [holdings])

  const add = useCallback((purchase: Omit<Holding, 'id'>) => setHoldings((list) => addHolding(list, purchase)), [])
  const remove = useCallback((id: number) => setHoldings((list) => removeHolding(list, id)), [])
  const changeQuantity = useCallback((id: number, quantity: number) => setHoldings((list) => setQuantity(list, id, quantity)), [])
  return { holdings, add, remove, changeQuantity }
}
