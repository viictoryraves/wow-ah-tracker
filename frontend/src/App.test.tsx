import { render, screen, waitFor, within } from '@testing-library/react'
import userEvent from '@testing-library/user-event'
import { App } from './App'
import { formatClock } from './format'

// WoW Forever: a ruleset ("Realm" in the API) with an Alliance, a Horde and a Blackwater house.
const pvp = {
  id: 1,
  name: 'PvP',
  houses: [
    { id: 110, faction: 'alliance' },
    { id: 113, faction: 'horde' },
    { id: 116, faction: 'blackwater' },
  ],
}
const normal = {
  id: 2,
  name: 'Normal',
  houses: [
    { id: 111, faction: 'alliance' },
    { id: 114, faction: 'horde' },
    { id: 117, faction: 'blackwater' },
  ],
}
const realms = [pvp, normal]

const UPDATED = '2026-11-21T10:22:56Z' // when the default market's prices were last updated

const categories = [
  { id: 4, name: 'Armor', soldLow: 10, soldHigh: 20, current: true },
  { id: 0, name: 'Consumable', soldLow: 0, soldHigh: 0, current: true },
  { id: 7, name: 'Trade Goods', soldLow: 100, soldHigh: 150, current: true },
]

const linen = {
  id: 7, name: 'Linen Cloth', icon: 'https://icons/linen.jpg', min: 12345, median: 15000, quantity: 80, soldLow: 12, soldHigh: 18, current: true,
}
const insights = {
  min: 12345, marketValue: 20000, vsMarketPct: -38.3, cheaperThanPct: 90, change1dPct: -2, change7dPct: 5,
  supplyVsAvgPct: 10, cutPercent: 5, netAtMarket: 19000, breakEvenPrice: 12995,
  flipMargin: 6655, flipMarginPct: 53.9, points: 72, verdict: 'good-buy',
  median: 15000, commodity: true, vendorSell: 13, listPrice: 12345, netAtListPrice: 11728, belowVendor: false,
  deposits: [{ hours: 2, amount: 1 }, { hours: 8, amount: 1 }, { hours: 24, amount: 2 }], demand: null,
  technical: { rsi: 24.3, rsiZone: 'oversold', volumeRatio: 1.42, volumeConfirms: true, signal: 'buy' },
}
const history = [
  { time: '2026-11-01T10:00:00Z', min: 10000, median: 12000, avg: 12000, quantity: 5 },
  { time: '2026-11-01T11:00:00Z', min: 12345, median: 15000, avg: 15000, quantity: 80 },
]

type Routes = Record<string, unknown | (() => Response | Promise<Response>)>

/** Serves the API from memory. Every house needs its own routes; the Alliance PvP house (110) has them by default. */
function mockApi(routes: Routes = {}) {
  const calls: string[] = []
  const table: Routes = {
    '/api/realms': realms,
    '/api/categories?realm=110': categories,
    '/api/status?realm=110': { updatedAt: UPDATED },
    '/api/items?q=linen&realm=110': [linen],
    '/api/items/7/history?realm=110&days=1': history,
    '/api/items/7/insights?realm=110': insights,
    ...routes,
  }
  vi.stubGlobal(
    'fetch',
    vi.fn(async (url: string) => {
      calls.push(url)
      const hit = table[url]
      if (hit === undefined) return new Response('not found', { status: 404 })
      if (typeof hit === 'function') return (hit as () => Response | Promise<Response>)()
      return new Response(JSON.stringify(hit), { headers: { 'Content-Type': 'application/json' } })
    }),
  )
  return calls
}

afterEach(() => {
  vi.unstubAllGlobals()
  vi.restoreAllMocks()
  window.history.replaceState(null, '', '/')
  localStorage.clear()
  document.documentElement.lang = ''
})

const sleep = (ms: number) => new Promise((r) => setTimeout(r, ms))
const rulesetSelect = () => screen.getByLabelText(/^ruleset$/i)
const factionSelect = () => screen.getByLabelText(/^faction$/i)
const optionNames = (select: HTMLElement) => within(select).getAllByRole('option').map((o) => o.textContent)

async function renderApp(routes: Routes = {}) {
  const calls = mockApi(routes)
  const user = userEvent.setup()
  render(<App />)
  await screen.findByLabelText(/^(faction|facción)$/i) // the realms have loaded
  return { user, calls }
}

async function search(user: ReturnType<typeof userEvent.setup>, q = 'linen') {
  await user.type(screen.getByLabelText(/search items/i), q)
  await user.click(screen.getByRole('button', { name: /^search$/i }))
}

async function pickLinen(user: ReturnType<typeof userEvent.setup>) {
  await search(user)
  await user.click(await screen.findByRole('button', { name: /linen cloth/i }))
}

describe('rulesets and factions', () => {
  it('lists the rulesets and the factions, starting on the first ruleset and its first house', async () => {
    await renderApp()
    expect(optionNames(rulesetSelect())).toEqual(['PvP', 'Normal'])
    expect(rulesetSelect()).toHaveValue('1')
    expect(optionNames(factionSelect())).toEqual(['Alliance', 'Horde', 'Blackwater (neutral)'])
    expect(factionSelect()).toHaveValue('110')
  })

  it('hides the ruleset picker when there is only one ruleset', async () => {
    mockApi({ '/api/realms': [pvp] })
    render(<App />)
    await screen.findByLabelText(/^faction$/i)
    expect(screen.queryByLabelText(/^ruleset$/i)).not.toBeInTheDocument()
  })

  it('hides the faction picker when a ruleset has only one house', async () => {
    mockApi({ '/api/realms': [{ ...pvp, houses: [pvp.houses[0]] }] })
    render(<App />)
    await screen.findByLabelText(/search items/i)
    await waitFor(() => expect(window.location.search).toContain('realm=110'))
    expect(screen.queryByLabelText(/^faction$/i)).not.toBeInTheDocument()
  })

  it('only offers the houses that have data', async () => {
    mockApi({ '/api/realms': [{ ...pvp, houses: [pvp.houses[0], pvp.houses[1]] }] })
    render(<App />)
    await screen.findByLabelText(/^faction$/i)
    expect(optionNames(factionSelect())).toEqual(['Alliance', 'Horde'])
  })

  it('searches the house of the chosen faction', async () => {
    const { user, calls } = await renderApp({ '/api/items?q=linen&realm=113': [{ ...linen, min: 999 }] })
    await user.selectOptions(factionSelect(), '113') // Horde
    await user.type(screen.getByLabelText(/search items/i), 'linen')
    expect((await screen.findByRole('button', { name: /linen cloth/i })).closest('tr')).toHaveTextContent('9s 99c')
    expect(calls).toContain('/api/items?q=linen&realm=113')
    expect(calls).not.toContain('/api/items?q=linen&realm=110')
  })

  it('searches again for the new faction and drops the previous item', async () => {
    const { user, calls } = await renderApp({
      '/api/items?q=linen&realm=113': [{ ...linen, min: 999 }],
      '/api/items/7/history?realm=113&days=1': history,
    })
    await pickLinen(user)
    await screen.findByRole('img', { name: /price history/i })

    await user.selectOptions(factionSelect(), '113')
    expect(screen.queryByRole('img', { name: /price history/i })).not.toBeInTheDocument()
    await waitFor(() => expect(calls).toContain('/api/items?q=linen&realm=113'))
    expect((await screen.findByRole('button', { name: /linen cloth/i })).closest('tr')).toHaveTextContent('9s 99c')
  })

  it('keeps the ruleset picker on the ruleset while the faction changes', async () => {
    const { user } = await renderApp()
    await user.selectOptions(factionSelect(), '116')
    expect(rulesetSelect()).toHaveValue('1')
  })

  it('starts on the first house of another ruleset when it is chosen', async () => {
    const { user } = await renderApp({ '/api/items?q=linen&realm=111': [{ ...linen, min: 555 }] })
    await user.selectOptions(factionSelect(), '113') // Horde on PvP
    await user.selectOptions(rulesetSelect(), '2') // Normal
    expect(factionSelect()).toHaveValue('111') // its Alliance house
    await user.type(screen.getByLabelText(/search items/i), 'linen')
    expect((await screen.findByRole('button', { name: /linen cloth/i })).closest('tr')).toHaveTextContent('5s 55c')
  })
})

describe('search', () => {
  it('guides the user before the first search', async () => {
    mockApi()
    render(<App />)
    expect(screen.getByText(/search for an item/i)).toBeInTheDocument()
    await screen.findByLabelText(/^faction$/i)
  })

  it('shows search results with the lowest price', async () => {
    const { user } = await renderApp()
    await search(user)
    const result = (await screen.findByRole('button', { name: /linen cloth/i })).closest('tr')
    expect(result).toHaveTextContent('1g 23s 45c')
  })

  it('shows that a search is in progress, then the results', async () => {
    let finish!: () => void
    const { user } = await renderApp({
      '/api/items?q=linen&realm=110': () =>
        new Promise<Response>((resolve) => {
          finish = () => resolve(new Response(JSON.stringify([linen])))
        }),
    })
    await search(user)
    expect(await screen.findByText(/searching/i)).toBeInTheDocument()
    expect(screen.queryByText(/search for an item/i)).not.toBeInTheDocument()

    finish()
    expect(await screen.findByRole('button', { name: /linen cloth/i })).toBeInTheDocument()
    expect(screen.queryByText(/searching/i)).not.toBeInTheDocument()
  })

  it('says so when nothing matches', async () => {
    const { user } = await renderApp({ '/api/items?q=zzz&realm=110': [] })
    await search(user, 'zzz')
    expect(await screen.findByText(/no items found/i)).toBeInTheDocument()
  })

  it('shows an error when the API fails', async () => {
    const { user } = await renderApp({ '/api/items?q=linen&realm=110': () => new Response('boom', { status: 500 }) })
    await search(user)
    expect(await screen.findByRole('alert')).toHaveTextContent(/something went wrong/i)
  })

  it('does not search for an empty query', async () => {
    const { user, calls } = await renderApp()
    await user.click(screen.getByRole('button', { name: /^search$/i }))
    expect(calls.filter((c) => c.startsWith('/api/items'))).toHaveLength(0)
  })

  it('explains when no ruleset has auction data yet, and does not offer a pointless search', async () => {
    mockApi({ '/api/realms': [] })
    render(<App />)
    expect(await screen.findByText(/no auction data yet/i)).toBeInTheDocument()
    expect(screen.getByRole('button', { name: /^search$/i })).toBeDisabled()
  })

  describe('as you type', () => {
    it('searches once, shortly after the user stops typing, without pressing Search', async () => {
      const { user, calls } = await renderApp()
      await user.type(screen.getByLabelText(/search items/i), 'linen')
      expect(await screen.findByRole('button', { name: /linen cloth/i })).toBeInTheDocument()
      expect(calls.filter((c) => c.startsWith('/api/items?'))).toEqual(['/api/items?q=linen&realm=110'])
    })

    it('does not search for a single character', async () => {
      const { user, calls } = await renderApp()
      await user.type(screen.getByLabelText(/search items/i), 'l')
      await sleep(500)
      expect(calls.filter((c) => c.startsWith('/api/items?'))).toHaveLength(0)
    })

    it('does not search twice when the user presses Search right after typing', async () => {
      const { user, calls } = await renderApp()
      await search(user)
      await screen.findByRole('button', { name: /linen cloth/i })
      await sleep(500)
      expect(calls.filter((c) => c.startsWith('/api/items?'))).toHaveLength(1)
    })

    it('ignores a slow answer to an older query', async () => {
      let answerOld!: () => void
      const { user, calls } = await renderApp({
        '/api/items?q=lin&realm=110': () =>
          new Promise<Response>((resolve) => {
            answerOld = () => resolve(new Response(JSON.stringify([{ ...linen, id: 99, name: 'Linseed' }])))
          }),
      })
      const box = screen.getByLabelText(/search items/i)
      await user.type(box, 'lin')
      await waitFor(() => expect(calls).toContain('/api/items?q=lin&realm=110'))
      await user.type(box, 'en')
      await screen.findByRole('button', { name: /linen cloth/i })

      answerOld()
      await sleep(50)
      expect(screen.queryByRole('button', { name: /linseed/i })).not.toBeInTheDocument()
      expect(screen.getByRole('button', { name: /linen cloth/i })).toBeInTheDocument()
    })

    it('searches again on the new house when the faction changes', async () => {
      const { user, calls } = await renderApp({ '/api/items?q=linen&realm=113': [{ ...linen, min: 999 }] })
      await user.type(screen.getByLabelText(/search items/i), 'linen')
      await screen.findByRole('button', { name: /linen cloth/i })

      await user.selectOptions(factionSelect(), '113')
      await waitFor(() => expect(calls).toContain('/api/items?q=linen&realm=113'))
      expect((await screen.findByRole('button', { name: /linen cloth/i })).closest('tr')).toHaveTextContent('9s 99c')
    })
  })
})

describe('item details', () => {
  it('shows the price history chart and current price when an item is picked', async () => {
    const { user } = await renderApp()
    await pickLinen(user)
    expect(await screen.findByRole('img', { name: /price history/i })).toBeInTheDocument()
    expect(screen.getByRole('heading', { name: /linen cloth/i })).toBeInTheDocument()
    expect(screen.getByText(/lowest now/i).parentElement).toHaveTextContent('1g 23s 45c')
  })

  it('shows the history is loading, then the chart', async () => {
    let finish!: () => void
    const { user } = await renderApp({
      '/api/items/7/history?realm=110&days=1': () =>
        new Promise<Response>((resolve) => {
          finish = () => resolve(new Response(JSON.stringify(history)))
        }),
    })
    await pickLinen(user)
    expect(await screen.findByText(/loading price history/i)).toBeInTheDocument()
    finish()
    expect(await screen.findByRole('img', { name: /price history/i })).toBeInTheDocument()
    expect(screen.queryByText(/loading price history/i)).not.toBeInTheDocument()
  })

  it('marks the picked result and moves focus to the item details', async () => {
    const { user } = await renderApp()
    await search(user)
    const result = await screen.findByRole('button', { name: /linen cloth/i })
    expect(result).not.toHaveAttribute('aria-current')
    await user.click(result)
    expect(result).toHaveAttribute('aria-current', 'true')
    expect(screen.getByRole('heading', { name: /linen cloth/i })).toHaveFocus()
  })

  it('starts on the last 24 hours and reloads the history when the range changes', async () => {
    const { user, calls } = await renderApp({
      '/api/items/7/history?realm=110&days=7': history,
      '/api/items/7/history?realm=110&days=30': history,
    })
    await pickLinen(user)
    await screen.findByRole('img', { name: /price history/i })
    expect(screen.getByRole('button', { name: '24 hours' })).toHaveAttribute('aria-pressed', 'true')
    expect(calls).toContain('/api/items/7/history?realm=110&days=1')

    await user.click(screen.getByRole('button', { name: '7 days' }))
    await waitFor(() => expect(calls).toContain('/api/items/7/history?realm=110&days=7'))
    expect(screen.getByRole('button', { name: '7 days' })).toHaveAttribute('aria-pressed', 'true')
    expect(screen.getByRole('button', { name: '24 hours' })).toHaveAttribute('aria-pressed', 'false')

    await user.click(screen.getByRole('button', { name: '30 days' }))
    await waitFor(() => expect(calls).toContain('/api/items/7/history?realm=110&days=30'))
    expect(screen.getByRole('button', { name: '30 days' })).toHaveAttribute('aria-pressed', 'true')
  })

  it('shows buy/sell insights with the cut for the picked item', async () => {
    const { user, calls } = await renderApp()
    await pickLinen(user)
    expect(await screen.findByRole('status')).toHaveTextContent(/good time to buy/i)
    expect(screen.getByRole('region', { name: /after the 5% auction house cut/i })).toBeInTheDocument()
    expect(calls).toContain('/api/items/7/insights?realm=110')
  })

  it('still shows the chart when there are no insights for the item', async () => {
    const { user } = await renderApp({ '/api/items/7/insights?realm=110': () => new Response('none', { status: 404 }) })
    await pickLinen(user)
    expect(await screen.findByRole('img', { name: /price history/i })).toBeInTheDocument()
    expect(screen.queryByRole('status')).not.toBeInTheDocument()
    expect(screen.queryByRole('alert')).not.toBeInTheDocument()
  })

  it('shows the item icon next to results and in the details, decoratively', async () => {
    const { user } = await renderApp()
    await search(user)
    const result = await screen.findByRole('button', { name: /linen cloth/i })
    expect(result.querySelector('img')).toHaveAttribute('src', 'https://icons/linen.jpg')
    expect(result.querySelector('img')).toHaveAttribute('alt', '') // the name is already next to it

    await user.click(result)
    const details = screen.getByRole('region', { name: /linen cloth details/i })
    expect(details.querySelector('img')).toHaveAttribute('src', 'https://icons/linen.jpg')
  })

  it('shows no broken image for items without an icon', async () => {
    const { user } = await renderApp({ '/api/items?q=linen&realm=110': [{ ...linen, icon: '' }] })
    await search(user)
    const result = await screen.findByRole('button', { name: /linen cloth/i })
    expect(result.querySelector('img')).toBeNull()
  })
})

describe('shareable links', () => {
  it('keeps the house, search and item in the address', async () => {
    const { user } = await renderApp()
    await pickLinen(user)
    await waitFor(() => {
      const params = new URLSearchParams(window.location.search)
      expect(params.get('realm')).toBe('110')
      expect(params.get('q')).toBe('linen')
      expect(params.get('item')).toBe('7')
    })
  })

  it('puts the chosen house in the address as soon as the realms are loaded', async () => {
    await renderApp()
    await waitFor(() => expect(window.location.search).toBe('?realm=110')) // updated in an effect, just after render
  })

  it('keeps the faction in the address', async () => {
    const { user } = await renderApp()
    await user.selectOptions(factionSelect(), '116')
    await waitFor(() => expect(new URLSearchParams(window.location.search).get('realm')).toBe('116'))
  })

  it('restores the faction, search and item from the address', async () => {
    window.history.replaceState(null, '', '/?realm=113&q=linen&item=7')
    mockApi({
      '/api/items?q=linen&realm=113': [linen],
      '/api/items/7/history?realm=113&days=1': history,
      '/api/items/7/insights?realm=113': insights,
    })
    render(<App />)
    expect(await screen.findByRole('heading', { name: /linen cloth/i })).toBeInTheDocument()
    expect(factionSelect()).toHaveValue('113')
    expect(rulesetSelect()).toHaveValue('1')
    expect(screen.getByLabelText(/search items/i)).toHaveValue('linen')
    expect(await screen.findByRole('img', { name: /price history/i })).toBeInTheDocument()
  })

  it('restores a house of another ruleset', async () => {
    window.history.replaceState(null, '', '/?realm=114')
    mockApi()
    render(<App />)
    await screen.findByLabelText(/^faction$/i)
    expect(rulesetSelect()).toHaveValue('2')
    expect(factionSelect()).toHaveValue('114')
  })

  it('falls back to the first house when the address names an unknown one', async () => {
    window.history.replaceState(null, '', '/?realm=999&q=linen')
    mockApi()
    render(<App />)
    expect(await screen.findByRole('button', { name: /linen cloth/i })).toBeInTheDocument()
    expect(factionSelect()).toHaveValue('110')
  })
})

describe('attribution', () => {
  it('credits Blizzard as the data source without implying an endorsement', async () => {
    mockApi()
    render(<App />)
    expect(screen.getByText(/data provided by blizzard entertainment/i)).toBeInTheDocument()
    expect(screen.getByText(/not affiliated with or endorsed by blizzard/i)).toBeInTheDocument()
    await screen.findByLabelText(/^faction$/i)
  })
})

describe('item categories', () => {
  const categorySelect = () => screen.getByLabelText(/^category$/i)
  const silk = { id: 9, name: 'Silk Cloth', icon: '', min: 150, median: 160, quantity: 800, soldLow: 1, soldHigh: 2, current: true }
  const vest = { id: 8, name: 'Linen Vest', icon: '', min: 300, median: 315, quantity: 9, soldLow: 0, soldHigh: 0, current: true }

  async function renderCategories(routes: Routes = {}) {
    const { user, calls } = await renderApp({
      '/api/items?realm=110&category=7': [silk, linen],
      '/api/items?q=linen&realm=110&category=7': [linen],
      '/api/items?realm=110&category=4': [vest],
      '/api/items?realm=110&category=0': [{ ...linen, id: 5, name: 'Bandage' }],
      ...routes,
    })
    await screen.findByLabelText(/^category$/i)
    return { user, calls }
  }

  it('offers every category the market sells, by name', async () => {
    await renderCategories()
    expect(optionNames(categorySelect())).toEqual(['All categories', 'Armor', 'Consumable', 'Trade Goods'])
    expect(categorySelect()).toHaveValue('all')
  })

  it('hides the picker when the market has no categories yet', async () => {
    const { calls } = await renderApp({ '/api/categories?realm=110': [] })
    await waitFor(() => expect(calls).toContain('/api/categories?realm=110'))
    expect(screen.queryByLabelText(/^category$/i)).not.toBeInTheDocument()
  })

  it('does not show an error when the categories cannot be loaded; the search still works', async () => {
    const { user } = await renderApp({ '/api/categories?realm=110': () => new Response('boom', { status: 500 }) })
    await search(user)
    expect(await screen.findByRole('button', { name: /linen cloth/i })).toBeInTheDocument()
    expect(screen.queryByRole('alert')).not.toBeInTheDocument()
    expect(screen.queryByLabelText(/^category$/i)).not.toBeInTheDocument()
  })

  it('browses a category without typing anything, the most listed first', async () => {
    const { user, calls } = await renderCategories()
    await user.selectOptions(categorySelect(), '7')
    const results = await screen.findAllByRole('button', { name: /cloth/i })
    expect(results.map((r) => r.querySelector('.name')?.textContent)).toEqual(['Silk Cloth', 'Linen Cloth'])
    expect(calls).toContain('/api/items?realm=110&category=7')
    expect(screen.getByText(/most listed in trade goods/i)).toBeInTheDocument()
  })

  it('searches within the category when something is typed', async () => {
    const { user, calls } = await renderCategories()
    await user.type(screen.getByLabelText(/search items/i), 'linen')
    await screen.findByRole('button', { name: /linen cloth/i })
    await user.selectOptions(categorySelect(), '7')
    await waitFor(() => expect(calls).toContain('/api/items?q=linen&realm=110&category=7'))
    expect(await screen.findByRole('button', { name: /linen cloth/i })).toBeInTheDocument()
    expect(screen.queryByRole('button', { name: /silk cloth/i })).not.toBeInTheDocument()
  })

  it('treats consumables (category 0) like any other category', async () => {
    const { user } = await renderCategories()
    await user.selectOptions(categorySelect(), '0')
    expect(await screen.findByRole('button', { name: /bandage/i })).toBeInTheDocument()
  })

  it('goes back to the guidance when All categories is chosen and nothing is typed', async () => {
    const { user } = await renderCategories()
    await user.selectOptions(categorySelect(), '7')
    await screen.findAllByRole('button', { name: /cloth/i })
    await user.selectOptions(categorySelect(), 'all')
    expect(await screen.findByText(/search for an item/i)).toBeInTheDocument()
    expect(screen.queryByRole('button', { name: /silk cloth/i })).not.toBeInTheDocument()
  })

  it('keeps browsing the same category on the new house when the faction changes', async () => {
    const { user, calls } = await renderCategories({
      '/api/categories?realm=113': categories,
      '/api/items?realm=113&category=7': [{ ...silk, min: 999 }],
    })
    await user.selectOptions(categorySelect(), '7')
    await screen.findAllByRole('button', { name: /cloth/i })
    await user.selectOptions(factionSelect(), '113')
    await waitFor(() => expect(calls).toContain('/api/items?realm=113&category=7'))
    expect((await screen.findByRole('button', { name: /silk cloth/i })).closest('tr')).toHaveTextContent('9s 99c')
    expect(categorySelect()).toHaveValue('7')
  })

  it('drops the category when the new house does not sell it', async () => {
    const { user } = await renderCategories({ '/api/categories?realm=113': [{ id: 4, name: 'Armor', soldLow: 0, soldHigh: 0, current: true }] })
    await user.selectOptions(categorySelect(), '7')
    await screen.findAllByRole('button', { name: /cloth/i })
    await user.selectOptions(factionSelect(), '113')
    await waitFor(() => expect(optionNames(categorySelect())).toEqual(['All categories', 'Armor']))
    expect(categorySelect()).toHaveValue('all')
  })

  it('keeps the category in the address and restores it from there', async () => {
    const { user } = await renderCategories()
    await user.selectOptions(categorySelect(), '4')
    await waitFor(() => expect(new URLSearchParams(window.location.search).get('category')).toBe('4'))
  })

  it('restores a browsed category from the address', async () => {
    window.history.replaceState(null, '', '/?realm=110&category=7')
    mockApi({ '/api/items?realm=110&category=7': [silk, linen] })
    render(<App />)
    expect(await screen.findByRole('button', { name: /silk cloth/i })).toBeInTheDocument()
    await waitFor(() => expect(categorySelect()).toHaveValue('7'))
  })

  it('refreshes the browse exactly once when Search is pressed with only a category chosen', async () => {
    const { user, calls } = await renderCategories()
    await user.selectOptions(categorySelect(), '7')
    await screen.findAllByRole('button', { name: /cloth/i })
    await user.click(screen.getByRole('button', { name: /^search$/i }))
    await sleep(500) // long enough for a stray delayed search to show up
    expect(calls.filter((c) => c === '/api/items?realm=110&category=7')).toHaveLength(2) // the selection, then the press
  })
})

describe('last update and automatic refresh', () => {
  const minute = 60_000
  const updatedMs = new Date(UPDATED).getTime()

  /** Renders the app with a fast status poll and a controllable clock. */
  async function renderTimed(routes: Routes = {}, nowMs = updatedMs + 5 * minute) {
    const clock = { now: nowMs }
    const calls = mockApi(routes)
    const user = userEvent.setup()
    render(<App pollMs={40} now={() => clock.now} />)
    await screen.findByLabelText(/^faction$/i)
    return { user, calls, clock }
  }

  it('shows when the prices were last updated, at the top of the page', async () => {
    await renderTimed()
    const label = await screen.findByText(/prices updated/i)
    expect(label).toHaveTextContent(formatClock(UPDATED))
    expect(label).toHaveTextContent('5 min ago')
    // above the search form
    const form = screen.getByRole('button', { name: /^search$/i }).closest('form')!
    expect(label.compareDocumentPosition(form) & Node.DOCUMENT_POSITION_FOLLOWING).toBeTruthy()
  })

  it('says "just now" for a fresh update and counts hours for an old one', async () => {
    const fresh = await renderTimed({}, updatedMs + 20_000)
    expect(await screen.findByText(/prices updated/i)).toHaveTextContent('just now')
    fresh.clock.now = updatedMs + 3 * 60 * minute
    expect(await screen.findByText(/3 h ago/i)).toBeInTheDocument() // refreshed by the next poll
  })

  it('shows nothing about an update before the market has any prices', async () => {
    const { calls } = await renderTimed({ '/api/status?realm=110': { updatedAt: null } })
    await waitFor(() => expect(calls).toContain('/api/status?realm=110'))
    expect(screen.queryByText(/prices updated/i)).not.toBeInTheDocument()
  })

  it('stays quiet when the status cannot be loaded', async () => {
    const { calls } = await renderTimed({ '/api/status?realm=110': () => new Response('boom', { status: 500 }) })
    await waitFor(() => expect(calls).toContain('/api/status?realm=110'))
    expect(screen.queryByText(/prices updated/i)).not.toBeInTheDocument()
    expect(screen.queryByRole('alert')).not.toBeInTheDocument()
  })

  it('shows the time of the house being looked at', async () => {
    const horde = '2026-11-21T09:22:57Z' // Horde has not published the new hour yet
    const { user } = await renderTimed({
      '/api/status?realm=113': { updatedAt: horde },
      '/api/categories?realm=113': categories,
    })
    expect(await screen.findByText(/prices updated/i)).toHaveTextContent(formatClock(UPDATED))
    await user.selectOptions(factionSelect(), '113')
    await waitFor(() => expect(screen.getByText(/prices updated/i)).toHaveTextContent(formatClock(horde)))
  })

  it('reloads what is on the page by itself when newer prices are published', async () => {
    let status = { updatedAt: UPDATED }
    let price = 12345
    let historyPoints = history
    const { user, calls } = await renderTimed({
      '/api/status?realm=110': () => new Response(JSON.stringify(status)),
      '/api/items?q=linen&realm=110': () => new Response(JSON.stringify([{ ...linen, min: price }])),
      '/api/items/7/history?realm=110&days=1': () => new Response(JSON.stringify(historyPoints)),
    })
    await pickLinen(user)
    expect(screen.getByText(/lowest now/i).parentElement).toHaveTextContent('1g 23s 45c')
    await screen.findByRole('img', { name: /price history/i })
    const before = {
      search: calls.filter((c) => c === '/api/items?q=linen&realm=110').length,
      history: calls.filter((c) => c === '/api/items/7/history?realm=110&days=1').length,
      insights: calls.filter((c) => c === '/api/items/7/insights?realm=110').length,
    }

    // Blizzard publishes the next hour
    price = 20000
    historyPoints = [...history, { time: '2026-11-21T10:22:00Z', min: 20000, median: 21000, avg: 21000, quantity: 70 }]
    status = { updatedAt: '2026-11-21T11:22:56Z' }

    await waitFor(() => expect(screen.getByText(/lowest now/i).parentElement).toHaveTextContent('2g'))
    expect(calls.filter((c) => c === '/api/items?q=linen&realm=110').length).toBe(before.search + 1)
    await waitFor(() => expect(calls.filter((c) => c === '/api/items/7/history?realm=110&days=1').length).toBe(before.history + 1))
    expect(calls.filter((c) => c === '/api/items/7/insights?realm=110').length).toBe(before.insights + 1)
    // still on the same item, and the label moved on
    expect(screen.getByRole('heading', { name: /linen cloth/i })).toBeInTheDocument()
    expect(screen.getByText(/prices updated/i)).toHaveTextContent(formatClock('2026-11-21T11:22:56Z'))
  })

  it('does not take keyboard focus away when it refreshes', async () => {
    let status = { updatedAt: UPDATED }
    const { user } = await renderTimed({ '/api/status?realm=110': () => new Response(JSON.stringify(status)) })
    await pickLinen(user)
    await screen.findByRole('img', { name: /price history/i })
    screen.getByLabelText(/search items/i).focus() // the user moves on to something else
    status = { updatedAt: '2026-11-21T11:22:56Z' }
    await waitFor(() => expect(screen.getByText(/prices updated/i)).toHaveTextContent(formatClock('2026-11-21T11:22:56Z')))
    await sleep(150)
    expect(screen.getByLabelText(/search items/i)).toHaveFocus()
  })

  it('keeps the time range the user chose when it refreshes', async () => {
    let status = { updatedAt: UPDATED }
    const { user, calls } = await renderTimed({
      '/api/status?realm=110': () => new Response(JSON.stringify(status)),
      '/api/items/7/history?realm=110&days=7': history,
    })
    await pickLinen(user)
    await user.click(await screen.findByRole('button', { name: '7 days' }))
    await waitFor(() => expect(calls).toContain('/api/items/7/history?realm=110&days=7'))
    const before = calls.filter((c) => c === '/api/items/7/history?realm=110&days=7').length
    status = { updatedAt: '2026-11-21T11:22:56Z' }
    await waitFor(() => expect(calls.filter((c) => c === '/api/items/7/history?realm=110&days=7').length).toBe(before + 1))
    expect(screen.getByRole('button', { name: '7 days' })).toHaveAttribute('aria-pressed', 'true')
  })

  it('refreshes a browsed category too', async () => {
    let status = { updatedAt: UPDATED }
    let first = 'Silk Cloth'
    const { user } = await renderTimed({
      '/api/status?realm=110': () => new Response(JSON.stringify(status)),
      '/api/items?realm=110&category=7': () => new Response(JSON.stringify([{ id: 9, name: first, icon: '', min: 150, median: 160, quantity: 800, soldLow: 1, soldHigh: 2, current: true }])),
    })
    await user.selectOptions(await screen.findByLabelText(/^category$/i), '7') // the categories load after the page
    expect(await screen.findByRole('button', { name: /silk cloth/i })).toBeInTheDocument()
    first = 'Mageweave Cloth'
    status = { updatedAt: '2026-11-21T11:22:56Z' }
    expect(await screen.findByRole('button', { name: /mageweave cloth/i })).toBeInTheDocument()
  })

  it('does not reload anything while the update time has not changed', async () => {
    const { user, calls } = await renderTimed()
    await pickLinen(user)
    await screen.findByRole('img', { name: /price history/i })
    const searches = calls.filter((c) => c === '/api/items?q=linen&realm=110').length
    await sleep(300) // several polls
    expect(calls.filter((c) => c.startsWith('/api/status')).length).toBeGreaterThan(3)
    expect(calls.filter((c) => c === '/api/items?q=linen&realm=110').length).toBe(searches)
  })

  it('stops checking when the page is closed', async () => {
    const calls = mockApi()
    const { unmount } = render(<App pollMs={30} now={() => updatedMs} />)
    await screen.findByLabelText(/^faction$/i)
    unmount()
    const after = calls.length
    await sleep(200)
    expect(calls.length).toBe(after)
  })
})

describe('sorting results', () => {
  const silk = { id: 9, name: 'Silk Cloth', icon: '', min: 150, median: 160, quantity: 800, soldLow: 1, soldHigh: 2, current: true }
  const header = (name: RegExp) => screen.getByRole('columnheader', { name })
  const firstItem = () => within(screen.getAllByRole('row')[1]).getAllByRole('button')[0]

  async function searchLinen(routes: Routes = {}) {
    const ctx = await renderApp(routes)
    await ctx.user.type(await screen.findByLabelText(/search items/i), 'linen')
    await screen.findByRole('button', { name: /linen cloth/i })
    return ctx
  }

  it('shows the results as a table with three values: the price and the units sold, low and high', async () => {
    await searchLinen()
    expect(screen.getAllByRole('columnheader').map((h) => h.textContent)).toEqual(['Item', 'Price', 'Sold low', 'Sold high'])
    const cells = within(screen.getAllByRole('row')[1]).getAllByRole('cell')
    expect(cells[1]).toHaveTextContent('1g 23s 45c')
    expect(cells[2]).toHaveTextContent('12')
    expect(cells[3]).toHaveTextContent('18')
  })

  it('has no sort dropdown: the three value headers sort', async () => {
    await searchLinen()
    expect(screen.queryByLabelText(/^sort by$/i)).not.toBeInTheDocument()
    expect(header(/price/i)).toHaveAttribute('aria-sort', 'none')
  })

  const click = (user: ReturnType<typeof userEvent.setup>, name: RegExp) => user.click(within(header(name)).getByRole('button'))

  it('starts the price lowest first, asking the server, and marks the column with its direction', async () => {
    const { user, calls } = await searchLinen({ '/api/items?q=linen&realm=110&sort=price&dir=asc': [linen, silk] })
    expect(header(/price/i)).toHaveAttribute('aria-sort', 'none')
    await click(user, /price/i)
    await waitFor(() => expect(calls).toContain('/api/items?q=linen&realm=110&sort=price&dir=asc'))
    expect(header(/price/i)).toHaveAttribute('aria-sort', 'ascending')
    await waitFor(() => expect(firstItem()).toHaveTextContent('Linen Cloth'))
  })

  it('reverses the price on the second click, to highest first, and does not fall back to the default order', async () => {
    const { user, calls } = await searchLinen({
      '/api/items?q=linen&realm=110&sort=price&dir=asc': [linen, silk],
      '/api/items?q=linen&realm=110&sort=price': [silk, linen],
    })
    await click(user, /price/i)
    await waitFor(() => expect(firstItem()).toHaveTextContent('Linen Cloth')) // the lowest-first results have arrived
    await click(user, /price/i)
    await waitFor(() => expect(calls).toContain('/api/items?q=linen&realm=110&sort=price'))
    expect(header(/price/i)).toHaveAttribute('aria-sort', 'descending')
    await waitFor(() => expect(firstItem()).toHaveTextContent('Silk Cloth'))
  })

  it('goes back to the default order only on the third click', async () => {
    const { user, calls } = await searchLinen({
      '/api/items?q=linen&realm=110&sort=price&dir=asc': [linen, silk],
      '/api/items?q=linen&realm=110&sort=price': [silk, linen],
    })
    await click(user, /price/i)
    await waitFor(() => expect(firstItem()).toHaveTextContent('Linen Cloth'))
    await click(user, /price/i)
    await waitFor(() => expect(firstItem()).toHaveTextContent('Silk Cloth'))
    calls.length = 0
    await click(user, /price/i)
    await waitFor(() => expect(header(/price/i)).toHaveAttribute('aria-sort', 'none'))
    await waitFor(() => expect(calls.filter((c) => c.startsWith('/api/items?'))).toEqual(['/api/items?q=linen&realm=110']))
  })

  it('starts the units sold highest first, and the other column loses its mark', async () => {
    const { user, calls } = await searchLinen({
      '/api/items?q=linen&realm=110&sort=price&dir=asc': [linen, silk],
      '/api/items?q=linen&realm=110&sort=sold-low': [linen, silk],
      '/api/items?q=linen&realm=110&sort=sold-high': [silk, linen],
    })
    await click(user, /price/i)
    await waitFor(() => expect(header(/price/i)).toHaveAttribute('aria-sort', 'ascending'))
    await click(user, /sold low/i)
    await waitFor(() => expect(calls).toContain('/api/items?q=linen&realm=110&sort=sold-low'))
    expect(header(/sold low/i)).toHaveAttribute('aria-sort', 'descending')
    expect(header(/price/i)).toHaveAttribute('aria-sort', 'none')

    await click(user, /sold high/i)
    await waitFor(() => expect(firstItem()).toHaveTextContent('Silk Cloth'))
    expect(header(/sold high/i)).toHaveAttribute('aria-sort', 'descending')
    expect(header(/sold low/i)).toHaveAttribute('aria-sort', 'none')
  })

  it('only claims the most listed order when no column is sorted', async () => {
    const { user } = await renderApp({
      '/api/categories?realm=110': categories,
      '/api/items?realm=110&category=7': [linen],
      '/api/items?realm=110&category=7&sort=price&dir=asc': [linen],
    })
    await user.selectOptions(await screen.findByLabelText(/^category$/i), '7')
    expect(await screen.findByText(/most listed in/i)).toBeInTheDocument()
    await click(user, /price/i)
    await waitFor(() => expect(screen.queryByText(/most listed in/i)).not.toBeInTheDocument())
  })

  it('keeps the order and its direction in the address and restores them on reload', async () => {
    window.history.replaceState(null, '', '/?realm=110&category=7&sort=price&dir=asc')
    const { calls } = await renderApp({ '/api/items?realm=110&category=7&sort=price&dir=asc': [linen, silk] })
    await screen.findByRole('button', { name: /silk cloth/i })
    expect(calls).toContain('/api/items?realm=110&category=7&sort=price&dir=asc')
    expect(header(/price/i)).toHaveAttribute('aria-sort', 'ascending')
    const params = new URLSearchParams(window.location.search)
    expect(params.get('sort')).toBe('price')
    expect(params.get('dir')).toBe('asc')
  })

  it('reads a descending order from the address, and ignores a direction with nothing sorted', async () => {
    window.history.replaceState(null, '', '/?realm=110&category=7&sort=sold-high')
    await renderApp({ '/api/items?realm=110&category=7&sort=sold-high': [linen, silk] })
    await screen.findByRole('button', { name: /silk cloth/i })
    expect(header(/sold high/i)).toHaveAttribute('aria-sort', 'descending')
    expect(new URLSearchParams(window.location.search).get('dir')).toBeNull() // highest first is the default direction
  })
})

describe('front page', () => {
  const silk = { id: 9, name: 'Silk Cloth', icon: '', min: 150, median: 160, quantity: 800, soldLow: 1, soldHigh: 2, current: true }

  it('welcomes the visitor and says how to start, before anything is searched', async () => {
    await renderApp()
    expect(await screen.findByRole('heading', { level: 2, name: /azeroth/i })).toBeInTheDocument()
    expect(screen.getByText(/search for an item/i)).toBeInTheDocument()
  })

  it('offers each category as a shortcut that browses it', async () => {
    const { user, calls } = await renderApp({ '/api/items?realm=110&category=7': [silk] })
    const shortcuts = await screen.findByRole('list', { name: /browse by category/i })
    await user.click(within(shortcuts).getByRole('button', { name: /^trade goods/i }))
    await waitFor(() => expect(calls).toContain('/api/items?realm=110&category=7'))
    expect(await screen.findByRole('button', { name: /silk cloth/i })).toBeInTheDocument()
    expect(screen.getByLabelText(/^category$/i)).toHaveValue('7')
  })

  it('lists the categories by how much they sell, with the units sold in the last 7 days', async () => {
    await renderApp()
    const shortcuts = await screen.findByRole('list', { name: /browse by category/i })
    expect(within(shortcuts).getAllByRole('button').map((b) => b.textContent)).toEqual([
      'Trade Goods100–150 sold',
      'Armor10–20 sold',
      'Consumable0 sold',
    ])
    expect(screen.getByText(/units sold in the last 7 days/i)).toBeInTheDocument()
  })

  it('gives way to the results once there are some', async () => {
    const { user } = await renderApp()
    await user.type(await screen.findByLabelText(/search items/i), 'linen')
    await screen.findByRole('button', { name: /linen cloth/i })
    expect(screen.queryByRole('heading', { level: 2, name: /azeroth/i })).not.toBeInTheDocument()
  })
})

describe('closing the details', () => {
  async function openLinen() {
    const ctx = await renderApp()
    await search(ctx.user)
    const item = await screen.findByRole('button', { name: /linen cloth/i })
    await ctx.user.click(item)
    await screen.findByRole('region', { name: /linen cloth details/i })
    return { ...ctx, item }
  }

  it('has a close button that hides the details but keeps the results', async () => {
    const { user } = await openLinen()
    await user.click(screen.getByRole('button', { name: /close details/i }))
    expect(screen.queryByRole('region', { name: /linen cloth details/i })).not.toBeInTheDocument()
    expect(screen.getByRole('button', { name: /linen cloth/i })).not.toHaveAttribute('aria-current')
    expect(new URLSearchParams(window.location.search).get('item')).toBeNull()
  })

  it('gives the focus back to the item that was open', async () => {
    const { user, item } = await openLinen()
    await user.click(screen.getByRole('button', { name: /close details/i }))
    expect(item).toHaveFocus()
  })

  it('closes with the Escape key', async () => {
    const { user } = await openLinen()
    await user.keyboard('{Escape}')
    expect(screen.queryByRole('region', { name: /linen cloth details/i })).not.toBeInTheDocument()
  })

  it('closes when the user clicks outside of it', async () => {
    const { user } = await openLinen()
    await user.click(screen.getByRole('heading', { level: 1 }))
    expect(screen.queryByRole('region', { name: /linen cloth details/i })).not.toBeInTheDocument()
  })

  it('does not steal the focus from what was clicked outside', async () => {
    const { user } = await openLinen()
    await user.click(screen.getByLabelText(/search items/i))
    expect(screen.queryByRole('region', { name: /linen cloth details/i })).not.toBeInTheDocument()
    expect(screen.getByLabelText(/search items/i)).toHaveFocus()
  })

  it('stays open when the user clicks inside it', async () => {
    const { user } = await openLinen()
    const details = screen.getByRole('region', { name: /linen cloth details/i })
    await user.click(within(details).getByRole('button', { name: /^7 days$/i }))
    await user.click(within(details).getByRole('heading', { name: /linen cloth/i }))
    expect(screen.getByRole('region', { name: /linen cloth details/i })).toBeInTheDocument()
  })

  it('switches to another item instead of closing when one is clicked', async () => {
    const silk = { id: 9, name: 'Silk Cloth', icon: '', min: 150, median: 160, quantity: 800, soldLow: 1, soldHigh: 2, current: true }
    const ctx = await renderApp({
      '/api/items?q=cloth&realm=110': [linen, silk],
      '/api/items/9/history?realm=110&days=1': history,
      '/api/items/9/insights?realm=110': insights,
    })
    await search(ctx.user, 'cloth')
    await ctx.user.click(await screen.findByRole('button', { name: /linen cloth/i }))
    await ctx.user.click(screen.getByRole('button', { name: /silk cloth/i }))
    expect(await screen.findByRole('region', { name: /silk cloth details/i })).toBeInTheDocument()
  })
})


describe('the main header', () => {
  const homeLink = () => screen.getByRole('link', { name: /wow auction prices/i })

  it('carries the page emblem as a decorative image, so the link is still named by the title', async () => {
    await renderApp()
    const emblem = homeLink().querySelector('img')
    expect(emblem).toHaveAttribute('src', '/logo.svg')
    expect(emblem).toHaveAttribute('alt', '')
  })

  it('brings the user back to the front page from a search with an item open', async () => {
    const { user } = await renderApp({ '/api/items?q=linen&realm=110&sort=price&dir=asc': [linen] })
    await search(user)
    await user.click(await screen.findByRole('button', { name: /linen cloth/i }))
    await screen.findByRole('region', { name: /linen cloth details/i })
    await user.click(within(screen.getByRole('columnheader', { name: /price/i })).getByRole('button'))

    await user.click(homeLink())

    expect(await screen.findByRole('heading', { level: 2, name: /azeroth/i })).toBeInTheDocument()
    expect(screen.queryByRole('table')).not.toBeInTheDocument()
    expect(screen.queryByRole('region', { name: /linen cloth details/i })).not.toBeInTheDocument()
    expect(screen.getByLabelText(/search items/i)).toHaveValue('')
    expect(screen.getByLabelText(/^category$/i)).toHaveValue('all')
    await waitFor(() => expect(window.location.search).toBe('?realm=110'))
  })

  it('also leaves a category being browsed', async () => {
    const { user } = await renderApp({ '/api/items?realm=110&category=7': [linen] })
    await user.selectOptions(await screen.findByLabelText(/^category$/i), '7')
    await screen.findByRole('table')
    await user.click(homeLink())
    expect(await screen.findByRole('heading', { level: 2, name: /azeroth/i })).toBeInTheDocument()
    expect(screen.getByLabelText(/^category$/i)).toHaveValue('all')
  })

  it('keeps the chosen faction', async () => {
    const { user } = await renderApp({ '/api/categories?realm=113': categories, '/api/status?realm=113': { updatedAt: UPDATED } })
    await user.selectOptions(screen.getByLabelText(/^faction$/i), '113')
    await waitFor(() => expect(window.location.search).toContain('realm=113'))
    await user.click(homeLink())
    expect(screen.getByLabelText(/^faction$/i)).toHaveValue('113')
  })

  it('does not search again by itself once back on the front page', async () => {
    const { user, calls } = await renderApp()
    await search(user)
    await screen.findByRole('table')
    await user.click(homeLink())
    await screen.findByRole('heading', { level: 2, name: /azeroth/i })
    calls.length = 0
    await sleep(500)
    expect(calls.filter((c) => c.startsWith('/api/items?'))).toEqual([])
  })
})

describe('Spanish', () => {
  const lino = { id: 7, name: 'Paño de lino', icon: '', min: 123456, median: 150000, quantity: 80, soldLow: 12, soldHigh: 18, current: true }
  const categoriasEs = [
    { id: 4, name: 'Armadura', soldLow: 10, soldHigh: 20, current: true },
    { id: 7, name: 'Objeto comerciable', soldLow: 100, soldHigh: 150, current: true },
  ]
  const spanishRoutes = {
    '/api/categories?realm=110&lang=es': categoriasEs,
    '/api/items?q=lino&realm=110&lang=es': [lino],
    '/api/items?realm=110&category=7&lang=es': [lino],
  }

  // both choices are always on screen, each named in its own language
  const languageButton = (name: 'English' | 'Español') => screen.getByRole('button', { name })

  const browserLanguages = (...languages: string[]) => vi.spyOn(window.navigator, 'languages', 'get').mockReturnValue(languages)

  it('is what a Spanish browser gets, with the page language set', async () => {
    browserLanguages('es-ES', 'en')
    await renderApp(spanishRoutes)
    expect(await screen.findByRole('heading', { level: 2, name: /encuentra tu fortuna en azeroth/i })).toBeInTheDocument()
    expect(within(screen.getByRole('group', { name: /^idioma$/i })).getByRole('button', { name: 'Español' })).toHaveAttribute('aria-pressed', 'true')
    expect(screen.getByRole('link', { name: /precios de subastas de wow/i })).toBeInTheDocument()
    expect(screen.getByLabelText(/buscar objetos/i)).toHaveAttribute('placeholder', 'p. ej., paño de lino')
    expect(screen.getByText(/datos proporcionados por blizzard/i)).toBeInTheDocument()
    await waitFor(() => expect(document.documentElement.lang).toBe('es'))
  })

  it('is English for any other browser', async () => {
    browserLanguages('fr-FR')
    await renderApp()
    expect(await screen.findByRole('heading', { level: 2, name: /find your fortune in azeroth/i })).toBeInTheDocument()
    expect(languageButton('English')).toHaveAttribute('aria-pressed', 'true')
    expect(languageButton('Español')).toHaveAttribute('aria-pressed', 'false')
  })

  it('can be chosen from the header, and is remembered for the next visit', async () => {
    const { user } = await renderApp(spanishRoutes)
    await user.click(languageButton('Español'))
    expect(await screen.findByRole('heading', { level: 2, name: /encuentra tu fortuna/i })).toBeInTheDocument()
    expect(localStorage.getItem('lang')).toBe('es')
    expect(document.documentElement.lang).toBe('es')

    await user.click(languageButton('English'))
    expect(await screen.findByRole('heading', { level: 2, name: /find your fortune/i })).toBeInTheDocument()
    expect(localStorage.getItem('lang')).toBe('en')
  })

  it('offers both languages at once, each named in its own language, in a labelled group', async () => {
    await renderApp()
    const group = await screen.findByRole('group', { name: /^language$/i })
    expect(within(group).getAllByRole('button').map((b) => b.textContent)).toEqual(['English', 'Español'])
    expect(languageButton('Español')).toHaveAttribute('lang', 'es')
    expect(screen.queryByRole('combobox', { name: /language|idioma/i })).not.toBeInTheDocument()
  })

  it('does nothing when the language already shown is pressed', async () => {
    const { user } = await renderApp()
    await user.click(languageButton('English'))
    expect(localStorage.getItem('lang')).toBeNull()
  })

  it('beats the browser language once chosen', async () => {
    localStorage.setItem('lang', 'en')
    browserLanguages('es-ES')
    await renderApp()
    expect(await screen.findByRole('heading', { level: 2, name: /find your fortune/i })).toBeInTheDocument()
  })

  it('asks the server for Spanish names and lists the categories in Spanish', async () => {
    localStorage.setItem('lang', 'es')
    const { user, calls } = await renderApp(spanishRoutes)
    const shortcuts = await screen.findByRole('list', { name: /explorar por categoría/i })
    expect(calls).toContain('/api/categories?realm=110&lang=es')
    expect(within(shortcuts).getAllByRole('button').map((b) => b.textContent)).toEqual([
      'Objeto comerciable100–150 vendidas',
      'Armadura10–20 vendidas',
    ])
    await user.type(screen.getByLabelText(/buscar objetos/i), 'lino')
    expect(await screen.findByRole('button', { name: /paño de lino/i })).toBeInTheDocument()
    expect(calls).toContain('/api/items?q=lino&realm=110&lang=es')
  })

  it('shows the table, the prices and the details in Spanish', async () => {
    localStorage.setItem('lang', 'es')
    const { user } = await renderApp({
      ...spanishRoutes,
      '/api/items/7/history?realm=110&days=1': history,
      '/api/items/7/insights?realm=110': { ...insights, demand: null },
    })
    await user.type(screen.getByLabelText(/buscar objetos/i), 'lino')
    const item = await screen.findByRole('button', { name: /paño de lino/i })
    expect(screen.getAllByRole('columnheader').map((h) => h.textContent)).toEqual(['Objeto', 'Precio', 'Vendidas (mín.)', 'Vendidas (máx.)'])
    expect(item.closest('tr')).toHaveTextContent('12o 34p 56c') // oro, plata, cobre
    await user.click(item)
    const details = await screen.findByRole('region', { name: /detalles de paño de lino/i })
    expect(within(details).getByText(/más barato ahora/i)).toBeInTheDocument()
    expect(await within(details).findByText(/buen momento para comprar/i)).toBeInTheDocument()
    expect(within(details).getByRole('button', { name: /cerrar detalles/i })).toBeInTheDocument()
    expect(within(details).getByRole('group', { name: /intervalo de tiempo/i })).toBeInTheDocument()
    expect(within(details).getByRole('button', { name: '7 días' })).toBeInTheDocument()
  })

  it('reloads the results in the new language without closing the open item', async () => {
    const { user, calls } = await renderApp({
      ...spanishRoutes,
      '/api/items/7/history?realm=110&days=1': history,
      '/api/items/7/insights?realm=110': insights,
    })
    await search(user)
    await user.click(await screen.findByRole('button', { name: /linen cloth/i }))
    await screen.findByRole('region', { name: /linen cloth details/i })
    await user.click(languageButton('Español'))
    await waitFor(() => expect(calls).toContain('/api/items?q=linen&realm=110&lang=es'))
    // there is no Spanish route for "linen": the reload fails and what is on screen stays
    expect(screen.getByRole('region', { name: /details|detalles/i })).toBeInTheDocument()
  })

  it('moves the open item to its Spanish name when the language changes', async () => {
    const { user } = await renderApp({
      '/api/categories?realm=110&lang=es': categoriasEs,
      '/api/items?q=linen&realm=110&lang=es': [{ ...lino, id: 7 }],
      '/api/items/7/history?realm=110&days=1': history,
      '/api/items/7/insights?realm=110': insights,
    })
    await search(user)
    await user.click(await screen.findByRole('button', { name: /linen cloth/i }))
    await screen.findByRole('region', { name: /linen cloth details/i })
    await user.click(languageButton('Español'))
    expect(await screen.findByRole('region', { name: /detalles de paño de lino/i })).toBeInTheDocument()
    expect(screen.getByRole('button', { name: /paño de lino/i })).toBeInTheDocument()
  })

  it('says when the prices were updated in Spanish', async () => {
    localStorage.setItem('lang', 'es')
    await renderApp(spanishRoutes)
    expect(await screen.findByText(/precios actualizados a las/i)).toHaveTextContent(formatClock(UPDATED, 'es'))
  })
})

describe('an item that is not on sale now', () => {
  const gone = { ...linen, id: 7, current: false }

  it('says so in the table instead of passing the old price off as the lowest now', async () => {
    const { user } = await renderApp({ '/api/items?q=linen&realm=110': [gone, { ...linen, id: 9, name: 'Silk Cloth', current: true }] })
    await search(user)
    const row = (await screen.findByRole('button', { name: /linen cloth/i })).closest('tr')!
    expect(within(row).getByText(/not listed now/i)).toBeInTheDocument()
    const live = screen.getByRole('button', { name: /silk cloth/i }).closest('tr')!
    expect(within(live).queryByText(/not listed now/i)).not.toBeInTheDocument()
  })

  it('calls the price in the details the last one seen, not the lowest now', async () => {
    const { user } = await renderApp({ '/api/items?q=linen&realm=110': [gone] })
    await search(user)
    await user.click(await screen.findByRole('button', { name: /linen cloth/i }))
    const details = await screen.findByRole('region', { name: /linen cloth details/i })
    expect(within(details).getByText(/last price seen/i)).toBeInTheDocument()
    expect(within(details).queryByText(/lowest now/i)).not.toBeInTheDocument()
  })

  it('keeps saying lowest now for an item that is on sale', async () => {
    const { user } = await renderApp()
    await search(user)
    await user.click(await screen.findByRole('button', { name: /linen cloth/i }))
    const details = await screen.findByRole('region', { name: /linen cloth details/i })
    expect(within(details).getByText(/lowest now/i)).toBeInTheDocument()
  })

  it('says it in Spanish too', async () => {
    localStorage.setItem('lang', 'es')
    const { user } = await renderApp({
      '/api/categories?realm=110&lang=es': [],
      '/api/items?q=lino&realm=110&lang=es': [{ ...gone, name: 'Paño de lino' }],
    })
    await user.type(screen.getByLabelText(/buscar objetos/i), 'lino')
    const row = (await screen.findByRole('button', { name: /paño de lino/i })).closest('tr')!
    expect(within(row).getByText(/no está a la venta ahora/i)).toBeInTheDocument()
  })
})

describe('the investment planner on the front page', () => {
  const planBody = {
    budget: 5_000_000, spent: 101000, unspent: 4_899_000, revenue: 285000, profit: 184000, returnPct: 182.2, cutPercent: 5,
    picks: [{ id: 7, name: 'Linen Cloth', icon: '', units: 100, buy: 1010, sell: 3000, net: 2850, cost: 101000, profit: 184000, returnPct: 182.2, riskPct: 9.4, daysToSell: 0.8, soldPerDay: 131 }],
  }
  const budget = () => screen.getByLabelText(/^gold$/i)
  const ask = async (user: ReturnType<typeof userEvent.setup>, gold = '500') => {
    await user.type(budget(), gold)
    await user.click(screen.getByRole('button', { name: /find the best buys/i }))
  }

  it('is part of the front page, beside the categories', async () => {
    await renderApp()
    expect(await screen.findByRole('heading', { level: 2, name: /investment planner/i })).toBeInTheDocument()
    expect(screen.getByRole('heading', { level: 2, name: /find your fortune/i })).toBeInTheDocument()
  })

  it('asks for the plan of the market on screen', async () => {
    const { user, calls } = await renderApp({ '/api/plan?realm=110&budget=5000000': planBody })
    await ask(user)
    expect(await screen.findByRole('table', { name: '' })).toBeInTheDocument()
    expect(calls).toContain('/api/plan?realm=110&budget=5000000')
  })

  it('gives way to the results of a search, and comes back with the main header', async () => {
    const { user } = await renderApp()
    await search(user)
    await screen.findByRole('button', { name: /linen cloth/i })
    expect(screen.queryByRole('heading', { level: 2, name: /investment planner/i })).not.toBeInTheDocument()
    await user.click(screen.getByRole('link', { name: /wow auction prices/i }))
    expect(await screen.findByRole('heading', { level: 2, name: /investment planner/i })).toBeInTheDocument()
  })

  it('opens the details of an item picked from the plan', async () => {
    const { user } = await renderApp({
      '/api/plan?realm=110&budget=5000000': planBody,
      '/api/items?q=Linen%20Cloth&realm=110': [linen],
    })
    await ask(user)
    await user.click(await screen.findByRole('button', { name: /linen cloth/i }))
    expect(await screen.findByRole('region', { name: /linen cloth details/i })).toBeInTheDocument()
    expect(screen.getByLabelText(/search items/i)).toHaveValue('Linen Cloth')
    expect(screen.queryByRole('heading', { level: 2, name: /investment planner/i })).not.toBeInTheDocument()
  })

  it('starts over when the faction changes, because the prices belong to a market', async () => {
    const { user } = await renderApp({
      '/api/plan?realm=110&budget=5000000': planBody,
      '/api/categories?realm=113': categories,
      '/api/status?realm=113': { updatedAt: UPDATED },
    })
    await ask(user)
    await screen.findByRole('table')
    await user.selectOptions(screen.getByLabelText(/^faction$/i), '113')
    await waitFor(() => expect(screen.queryByRole('table')).not.toBeInTheDocument())
    expect(budget()).toHaveValue('')
  })
})

describe('pro mode', () => {
  const proSwitch = () => screen.getByRole('switch', { name: /^(pro mode|modo pro)$/i })

  it('has its switch in the investment planner, off at first, and not in the header', async () => {
    await renderApp()
    const planner = screen.getByRole('region', { name: /investment planner/i })
    expect(within(planner).getByRole('switch', { name: /^pro mode$/i })).toHaveAttribute('aria-checked', 'false')
    expect(within(screen.getByRole('banner')).queryByRole('switch')).not.toBeInTheDocument()
  })

  it('is remembered for the next visit', async () => {
    const { user } = await renderApp()
    await user.click(proSwitch())
    expect(proSwitch()).toHaveAttribute('aria-checked', 'true')
    expect(localStorage.getItem('pro')).toBe('1')
    await user.click(proSwitch())
    expect(localStorage.getItem('pro')).toBe('0')
  })

  it('starts on when it was left on', async () => {
    localStorage.setItem('pro', '1')
    await renderApp()
    expect(proSwitch()).toHaveAttribute('aria-checked', 'true')
  })

  it('asks for the pro plan once it is on', async () => {
    const { user, calls } = await renderApp({
      '/api/plan?realm=110&budget=5000000&mode=pro': { mode: 'pro', budget: 5_000_000, spent: 0, unspent: 5_000_000, revenue: 0, profit: 0, returnPct: 0, cutPercent: 5, picks: [] },
    })
    await user.click(proSwitch())
    await user.type(screen.getByLabelText(/^gold$/i), '500')
    await user.click(screen.getByRole('button', { name: /find the best buys/i }))
    await waitFor(() => expect(calls).toContain('/api/plan?realm=110&budget=5000000&mode=pro'))
  })

  it('leads the item window with the technical signal instead of the verdict', async () => {
    localStorage.setItem('pro', '1')
    const { user } = await renderApp()
    await pickLinen(user)
    expect(await screen.findByRole('status')).toHaveTextContent(/buy signal/i)
    expect(screen.getByRole('region', { name: /technical analysis/i })).toBeInTheDocument()
  })

  it('follows the switch of the planner in the item window', async () => {
    const { user } = await renderApp()
    await user.click(proSwitch())
    await pickLinen(user)
    expect(await screen.findByRole('status')).toHaveTextContent(/buy signal/i)
    await user.click(screen.getByRole('link', { name: /wow auction prices/i }))
    await user.click(await screen.findByRole('switch', { name: /^pro mode$/i }))
    await pickLinen(user)
    expect(await screen.findByRole('status')).toHaveTextContent(/good time to buy/i)
  })

  it('names the switch in Spanish too', async () => {
    localStorage.setItem('lang', 'es')
    await renderApp()
    expect(screen.getByRole('switch', { name: /^modo pro$/i })).toBeInTheDocument()
  })
})

describe('inventory', () => {
  const kept = (over: Record<string, unknown> = {}) => ({ id: 1, realm: 110, itemId: 7, quantity: 100, unitPrice: 1010, ...over })
  const valued = (over: Record<string, unknown> = {}) => [
    { id: 7, name: 'Linen Cloth', icon: '', insights: { ...insights, netAtListPrice: 2850, cutPercent: 5, ...over } },
  ]
  const VALUATION = '/api/valuation?realm=110&ids=7'
  const keep = (...lots: unknown[]) => localStorage.setItem('inventory', JSON.stringify(lots))
  const inventoryCard = () => screen.getByRole('region', { name: /^inventory$/i })
  const homeLink = () => screen.getByRole('link', { name: /wow auction prices/i })

  it('starts empty on the front page, and says how to add something', async () => {
    await renderApp()
    expect(within(inventoryCard()).getByText(/inventory is empty/i)).toBeInTheDocument()
  })

  it('lists what was kept, valued in the market that is open', async () => {
    keep(kept())
    const { calls } = await renderApp({ [VALUATION]: valued() })
    const row = (await within(inventoryCard()).findByRole('button', { name: 'Linen Cloth' })).closest('tr')!
    expect(row).toHaveTextContent('18g 40s') // 100 bought at 10s 10c, worth 28s 50c each after the cut
    expect(calls).toContain(VALUATION)
  })

  it('shows only what was bought in the market that is open', async () => {
    keep(kept({ id: 2, realm: 113, itemId: 9 }))
    const { calls } = await renderApp()
    expect(within(inventoryCard()).getByText(/inventory is empty/i)).toBeInTheDocument()
    expect(calls.filter((c) => c.startsWith('/api/valuation'))).toEqual([])
  })

  it('records a purchase from the item window and finds it on the front page', async () => {
    const { user } = await renderApp({ [VALUATION]: valued() })
    await pickLinen(user)
    await user.click(await screen.findByRole('button', { name: /^add to inventory$/i }))
    // the lowest price now is offered: 1g 23s 45c
    expect(screen.getByLabelText(/^silver$/i)).toHaveValue('23')
    await user.clear(screen.getByLabelText(/^quantity$/i))
    await user.type(screen.getByLabelText(/^quantity$/i), '40')
    await user.click(screen.getByRole('button', { name: /^add$/i }))
    expect(screen.getByText('Added 40 × Linen Cloth to your inventory.')).toBeInTheDocument()
    expect(JSON.parse(localStorage.getItem('inventory') ?? '[]')).toEqual([{ id: 1, realm: 110, itemId: 7, quantity: 40, unitPrice: 12345 }])

    await user.click(homeLink())
    const row = (await within(await screen.findByRole('region', { name: /^inventory$/i })).findByRole('button', { name: 'Linen Cloth' })).closest('tr')!
    expect(within(row).getByLabelText('Quantity of Linen Cloth')).toHaveValue('40')
  })

  it('does not offer to add to the inventory before a market is known', async () => {
    mockApi({ '/api/realms': [] })
    render(<App />)
    await screen.findByText(/no auction data yet/i)
    expect(screen.queryByRole('button', { name: /add to inventory/i })).not.toBeInTheDocument()
  })

  it('removes a purchase and remembers that', async () => {
    keep(kept({ id: 1 }), kept({ id: 2, quantity: 5, unitPrice: 2000 }))
    const { user } = await renderApp({ [VALUATION]: valued() })
    await within(inventoryCard()).findAllByRole('button', { name: 'Remove Linen Cloth from inventory' })
    await user.click(within(inventoryCard()).getAllByRole('button', { name: 'Remove Linen Cloth from inventory' })[0])
    expect(JSON.parse(localStorage.getItem('inventory') ?? '[]').map((h: { id: number }) => h.id)).toEqual([2])
    expect(within(inventoryCard()).getAllByRole('button', { name: 'Linen Cloth' })).toHaveLength(1)
  })

  it('changes a quantity and remembers that', async () => {
    keep(kept())
    const { user } = await renderApp({ [VALUATION]: valued() })
    const box = await within(inventoryCard()).findByLabelText('Quantity of Linen Cloth')
    await user.clear(box)
    await user.type(box, '25')
    await user.tab()
    expect(JSON.parse(localStorage.getItem('inventory') ?? '[]')[0].quantity).toBe(25)
  })

  it('gives the technical signal as the advice in pro mode', async () => {
    keep(kept())
    localStorage.setItem('pro', '1')
    await renderApp({ [VALUATION]: valued() })
    expect(await within(inventoryCard()).findByText(/buy signal/i)).toBeInTheDocument()
  })

  it('opens an item from the inventory', async () => {
    keep(kept())
    const { user } = await renderApp({
      [VALUATION]: valued(),
      '/api/items?q=Linen%20Cloth&realm=110': [linen],
    })
    await user.click(await within(inventoryCard()).findByRole('button', { name: 'Linen Cloth' }))
    expect(await screen.findByRole('region', { name: /linen cloth details/i })).toBeInTheDocument()
  })

  it('speaks Spanish', async () => {
    localStorage.setItem('lang', 'es')
    await renderApp()
    expect(within(screen.getByRole('region', { name: /^inventario$/i })).getByText(/inventario está vacío/i)).toBeInTheDocument()
  })
})

describe('the description of an item', () => {
  const withTip = { ...linen, tooltip: 'Crafting Reagent\nA soft, coarse cloth.' }

  it('is shown when an item in the results is hovered, and goes when the pointer leaves', async () => {
    const { user } = await renderApp({ '/api/items?q=linen&realm=110': [withTip] })
    await search(user)
    const button = await screen.findByRole('button', { name: /linen cloth/i })
    await user.hover(button)
    const tip = screen.getByRole('tooltip')
    expect(tip).toHaveTextContent('Linen Cloth')
    expect(tip).toHaveTextContent('A soft, coarse cloth.')
    await user.unhover(button)
    expect(screen.queryByRole('tooltip')).not.toBeInTheDocument()
  })

  it('does not get in the way of picking the item', async () => {
    const { user } = await renderApp({ '/api/items?q=linen&realm=110': [withTip] })
    await search(user)
    await user.click(await screen.findByRole('button', { name: /linen cloth/i }))
    expect(await screen.findByRole('region', { name: /linen cloth details/i })).toBeInTheDocument()
  })

  it('is not offered for an item that has none', async () => {
    const { user } = await renderApp()
    await search(user)
    await user.hover(await screen.findByRole('button', { name: /linen cloth/i }))
    expect(screen.queryByRole('tooltip')).not.toBeInTheDocument()
  })

  it('does not close the open item window when it is dismissed with Escape', async () => {
    const { user } = await renderApp({ '/api/items?q=linen&realm=110': [withTip] })
    await search(user)
    await user.click(await screen.findByRole('button', { name: /linen cloth/i }))
    await screen.findByRole('region', { name: /linen cloth details/i })
    const row = screen.getByRole('button', { name: /linen cloth/i })
    await user.unhover(row) // the pointer is still over it after the click: leave and come back
    await user.hover(row)
    expect(screen.getByRole('tooltip')).toBeInTheDocument()
    await user.keyboard('{Escape}')
    expect(screen.queryByRole('tooltip')).not.toBeInTheDocument()
    expect(screen.getByRole('region', { name: /linen cloth details/i })).toBeInTheDocument() // that Escape was for the tooltip
    await user.keyboard('{Escape}')
    expect(screen.queryByRole('region', { name: /linen cloth details/i })).not.toBeInTheDocument()
  })
})

