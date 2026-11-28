import type { Lang } from './i18n'

/** One auction house: a market whose prices are addressed by id (the `realm` query parameter). */
export interface House {
  id: number
  faction: string // alliance, horde or blackwater
}

/** A WoW Forever ruleset (PvP, Normal, ...). Forever has no realms; it has houses per faction. */
export interface Realm {
  id: number
  name: string
  houses: House[] // only the houses that have data
}

export interface ItemSummary {
  id: number
  name: string
  icon: string // '' when the item has none
  min: number
  median: number
  quantity: number
  soldLow: number // units sold or cancelled in the last 7 days
  soldHigh: number // every unit that left in the last 7 days
  current: boolean // on sale in the latest snapshot; false: min is the last price seen, not the lowest now
  tooltip: string // what the game shows for the item, one line per row; '' when it has nothing to show
}

export interface Point {
  time: string
  min: number
  median: number
  avg: number
  quantity: number
}

async function getJSON<T>(url: string): Promise<T> {
  const res = await fetch(url)
  if (!res.ok) throw new Error(`${url}: ${res.status}`)
  return res.json() as Promise<T>
}

export const fetchRealms = () => getJSON<Realm[]>('/api/realms')

/** An item category (Armor, Trade Goods, ...). */
export interface Category {
  id: number // 0 is a real category (Consumable)
  name: string
  soldLow: number // units sold in the category in the last 7 days (low estimate)
  soldHigh: number // (high estimate)
}

/** When a market's prices were last updated (ISO, UTC); null before its first snapshot. */
export const fetchStatus = (realm: number) => getJSON<{ updatedAt: string | null }>(`/api/status?realm=${realm}`)

/** `lang` is the language of the names; English, the default, adds nothing to the address. */
export const fetchCategories = (realm: number, lang: Lang = 'en') =>
  getJSON<Category[]>(`/api/categories?realm=${realm}${lang === 'es' ? '&lang=es' : ''}`)

/** How results are ordered: the server's default (by name, or the most listed when browsing), or the highest first by price or by units sold (low or high estimate). */
export type Sort = '' | 'price' | 'sold-low' | 'sold-high'

/** Which end of a sorted column comes first. */
export type Dir = 'asc' | 'desc'

/** By name, within a category, or both. Only a category browses what is on sale, the most listed first. */
export const searchItems = (q: string, realm: number, category?: number, sort: Sort = '', lang: Lang = 'en', dir: Dir = 'desc') => {
  const params = [
    q ? `q=${encodeURIComponent(q)}` : '',
    `realm=${realm}`,
    category !== undefined ? `category=${category}` : '',
    sort ? `sort=${sort}` : '',
    sort && dir === 'asc' ? 'dir=asc' : '', // highest first is the server's default
    lang === 'es' ? 'lang=es' : '',
  ]
  return getJSON<ItemSummary[]>(`/api/items?${params.filter(Boolean).join('&')}`)
}

export const fetchHistory = (itemId: number, realm: number, days: number) =>
  getJSON<Point[]>(`/api/items/${itemId}/history?realm=${realm}&days=${days}`)

export type Verdict = 'good-buy' | 'good-sell' | 'neutral' | 'insufficient-data'

export type Signal = 'buy' | 'sell' | 'hold' | 'unknown'
export type RsiZone = 'oversold' | 'neutral' | 'overbought' | 'unknown'

/** Technical analysis of an item: what its RSI and its volume say about buying or selling. */
export interface Technical {
  rsi: number | null // 0 to 100: 30 or less is oversold, 70 or more overbought; null until there is history
  rsiZone: RsiZone
  volumeRatio: number | null // sales per hour in the last day over the days before: 1 is the average
  volumeConfirms: boolean // the volume is at least the average
  signal: Signal
}

export interface Insights {
  min: number
  median: number
  marketValue: number
  vsMarketPct: number
  cheaperThanPct: number
  change1dPct: number | null
  change7dPct: number | null
  supplyVsAvgPct: number
  cutPercent: number
  netAtMarket: number
  breakEvenPrice: number
  flipMargin: number
  flipMarginPct: number
  commodity: boolean | null // sold by quantity (true), one item per auction (false), unknown (null)
  vendorSell: number | null // what a vendor pays for one; null = unknown
  listPrice: number // the price worth asking
  netAtListPrice: number // proceeds per unit at that price, after the cut
  belowVendor: boolean // a vendor would pay more than the net
  deposits: Deposit[] | null // lost if the auction expires, refunded if it sells
  demand: Demand | null
  points: number
  verdict: Verdict
  technical: Technical
}

export interface Deposit {
  hours: number
  amount: number // copper per item
}

export type DemandLevel = 'high' | 'medium' | 'low' | 'unknown'

/** Estimated sales volume. Blizzard publishes no sales or buyers: this comes from listings that disappeared. */
export interface Demand {
  observedHours: number
  soldLow: number
  soldHigh: number
  sales: number // listings that sold: the closest thing to a count of buyers
  listed: number
  perDayLow: number
  perDayHigh: number
  sellThroughPct: number | null
  daysOfSupplyLow: number | null
  daysOfSupplyHigh: number | null
  level: DemandLevel
}

/** Resolves to null when the item has no price data on this realm yet. */
export async function fetchInsights(itemId: number, realm: number): Promise<Insights | null> {
  const res = await fetch(`/api/items/${itemId}/insights?realm=${realm}`)
  if (res.status === 404) return null
  if (!res.ok) throw new Error(`insights: ${res.status}`)
  return res.json() as Promise<Insights>
}

/** One item of the investment plan. Prices are copper per unit. */
export interface PlanPick {
  id: number
  name: string
  icon: string
  units: number // how many to buy
  buy: number // average price paid
  sell: number // the usual price it sells at
  net: number // what is left of sell after the auction house cut
  cost: number
  profit: number // after the cut
  returnPct: number
  riskPct: number // 0 to 100
  daysToSell: number
  soldPerDay: number // units the market takes a day (the cautious estimate)
  tooltip: string // what the game shows for the item, one line per row
  technical?: Technical // the reading behind the buy signal; only in pro mode
}

export interface Plan {
  mode: 'standard' | 'pro'
  budget: number
  spent: number
  unspent: number
  revenue: number // what the units bring in after the cut
  profit: number
  returnPct: number
  cutPercent: number
  picks: PlanPick[]
}

/** What to buy with `budget` copper in a market, how many of each and what it should earn. In pro mode only items with a buy signal. */
export const fetchPlan = (realm: number, budget: number, lang: Lang = 'en', pro = false) =>
  getJSON<Plan>(`/api/plan?realm=${realm}&budget=${budget}${lang === 'es' ? '&lang=es' : ''}${pro ? '&mode=pro' : ''}`)

/** One item of an inventory, as the market sees it: its name and insights (null when it has no prices in this market). */
export interface Valuation {
  id: number
  name: string // empty when nothing is known about the item
  icon: string
  tooltip: string // what the game shows for the item, one line per row
  insights: Insights | null
}

/** The name and what the market says about each of up to 100 items, in the order asked. */
export const fetchValuation = (realm: number, ids: number[], lang: Lang = 'en') =>
  getJSON<Valuation[]>(`/api/valuation?realm=${realm}&ids=${ids.join(',')}${lang === 'es' ? '&lang=es' : ''}`)
