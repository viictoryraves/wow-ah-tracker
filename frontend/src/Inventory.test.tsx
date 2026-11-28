import { render, screen, waitFor, within } from '@testing-library/react'
import userEvent from '@testing-library/user-event'
import { I18nProvider } from './I18nProvider'
import { Inventory } from './Inventory'
import type { Holding } from './holdings'
import type { Lang } from './i18n'

const lot = (over: Partial<Holding> = {}): Holding => ({ id: 1, realm: 110, itemId: 7, quantity: 100, unitPrice: 1010, ...over })

const insights = (over: Record<string, unknown> = {}) => ({
  netAtListPrice: 2850, cutPercent: 5, verdict: 'good-sell',
  technical: { rsi: 75, rsiZone: 'overbought', volumeRatio: 1.3, volumeConfirms: true, signal: 'sell' }, ...over,
})
const valuation = (over: Record<string, unknown> = {}) => ({ id: 7, name: 'Linen Cloth', icon: 'https://icons/linen.jpg', insights: insights(), ...over })

type Routes = Record<string, unknown>
function mockValuation(routes: Routes, status = 200) {
  const fetchMock = vi.fn(async (url: string) => {
    const body = routes[url]
    if (body === undefined) return new Response('not found', { status: 404 })
    return new Response(JSON.stringify(body), { status, headers: { 'Content-Type': 'application/json' } })
  })
  vi.stubGlobal('fetch', fetchMock)
  return fetchMock
}

afterEach(() => vi.unstubAllGlobals())

interface Props {
  realm?: number
  holdings?: Holding[]
  refreshKey?: number
  pro?: boolean
  lang?: Lang
  onRemove?: (id: number) => void
  onChangeQuantity?: (id: number, quantity: number) => void
  onOpenItem?: (id: number, name: string) => void
}

function renderInventory(props: Props = {}) {
  const { lang = 'en', realm = 110, holdings = [lot()], refreshKey = 0, pro = false } = props
  const onRemove = props.onRemove ?? vi.fn()
  const onChangeQuantity = props.onChangeQuantity ?? vi.fn()
  const onOpenItem = props.onOpenItem ?? vi.fn()
  const user = userEvent.setup()
  const tree = (p: { refreshKey?: number; lang?: Lang; holdings?: Holding[] } = {}) => (
    <I18nProvider lang={p.lang ?? lang} setLang={() => {}}>
      <Inventory
        realm={realm} holdings={p.holdings ?? holdings} refreshKey={p.refreshKey ?? refreshKey} pro={pro}
        onRemove={onRemove} onChangeQuantity={onChangeQuantity} onOpenItem={onOpenItem}
      />
    </I18nProvider>
  )
  const view = render(tree())
  return { user, onRemove, onChangeQuantity, onOpenItem, again: (p: Parameters<typeof tree>[0]) => view.rerender(tree(p)), ...view }
}

const rowOf = (name: string) => screen.getByRole('button', { name }).closest('tr')!
const cells = (row: HTMLElement) => row.querySelectorAll('td')
const URL7 = '/api/valuation?realm=110&ids=7'

describe('Inventory', () => {
  it('says it is empty and what to do, and asks the server nothing', () => {
    const fetchMock = mockValuation({})
    renderInventory({ holdings: [] })
    expect(screen.getByRole('heading', { name: /inventory/i })).toBeInTheDocument()
    expect(screen.getByText(/inventory is empty/i)).toBeInTheDocument()
    expect(screen.getByText(/add to inventory/i)).toBeInTheDocument()
    expect(fetchMock).not.toHaveBeenCalled()
  })

  it('says it is kept in this browser', () => {
    mockValuation({})
    renderInventory({ holdings: [] })
    expect(screen.getByText(/kept in this browser only/i)).toBeInTheDocument()
  })

  it('only shows the purchases of the market it is in', async () => {
    const fetchMock = mockValuation({ [URL7]: [valuation()] })
    renderInventory({ holdings: [lot(), lot({ id: 2, realm: 113, itemId: 9 })] })
    await screen.findByRole('button', { name: 'Linen Cloth' })
    expect(screen.getAllByRole('row')).toHaveLength(2) // the header and one purchase
    expect(fetchMock).toHaveBeenCalledTimes(1)
    expect(fetchMock).toHaveBeenCalledWith(URL7)
  })

  it('asks once for each item held, in the language of the page', async () => {
    const fetchMock = mockValuation({
      '/api/valuation?realm=110&ids=7,9': [valuation(), valuation({ id: 9, name: 'Wool Cloth' })],
      '/api/valuation?realm=110&ids=7,9&lang=es': [valuation({ name: 'Paño de lino' }), valuation({ id: 9, name: 'Paño de lana' })],
    })
    const holdings = [lot({ id: 1, itemId: 9 }), lot({ id: 2, itemId: 7 }), lot({ id: 3, itemId: 7, unitPrice: 2000 })]
    const { unmount } = renderInventory({ holdings })
    await screen.findByRole('button', { name: 'Wool Cloth' })
    expect(fetchMock).toHaveBeenCalledWith('/api/valuation?realm=110&ids=7,9')
    expect(screen.getAllByRole('button', { name: 'Linen Cloth' })).toHaveLength(2) // two purchases of it, two rows
    unmount()
    renderInventory({ holdings, lang: 'es' })
    expect(await screen.findAllByRole('button', { name: 'Paño de lino' })).toHaveLength(2)
    expect(screen.getByRole('heading', { name: /inventario/i })).toBeInTheDocument()
  })

  it('shows what was paid, what each would fetch after the cut and what it earns', async () => {
    mockValuation({ [URL7]: [valuation()] })
    renderInventory()
    const [item, quantity, paid, now, profit] = Array.from(cells(await waitFor(() => rowOf('Linen Cloth'))))
    expect(item).toHaveTextContent('Linen Cloth')
    expect(within(quantity).getByLabelText('Quantity of Linen Cloth')).toHaveValue('100')
    expect(paid).toHaveTextContent('10s 10c') // 1010 copper
    expect(now).toHaveTextContent('28s 50c') // 2850 copper
    expect(profit).toHaveTextContent('18g 40s') // 100 x (2850 - 1010)
    expect(profit).toHaveTextContent('+182.2%')
    expect(profit).toHaveAttribute('data-tone', 'positive')
  })

  it('adds the purchases up', async () => {
    mockValuation({ [URL7]: [valuation()] })
    renderInventory({ holdings: [lot(), lot({ id: 2, quantity: 10, unitPrice: 500 })] })
    const summary = await screen.findByRole('status')
    // paid 101,000 + 5,000; worth 285,000 + 28,500; profit 207,500 on 106,000
    expect(summary).toHaveTextContent('10g 60s') // paid 106,000
    expect(summary).toHaveTextContent('31g 35s') // worth 313,500
    expect(summary).toHaveTextContent('20g 75s') // profit 207,500
    expect(summary).toHaveTextContent('(+195.8%)')
    expect(summary).toHaveTextContent('5% cut')
  })

  it('shows a loss as one', async () => {
    mockValuation({ [URL7]: [valuation({ insights: insights({ netAtListPrice: 500 }) })] })
    renderInventory()
    const profit = cells(await waitFor(() => rowOf('Linen Cloth')))[4]
    expect(profit).toHaveTextContent('-5g 10s')
    expect(profit).toHaveTextContent('-50.5%')
    expect(profit).toHaveAttribute('data-tone', 'negative')
  })

  it('gives the usual advice, or the technical signal in pro mode', async () => {
    mockValuation({ [URL7]: [valuation()] })
    const first = renderInventory()
    expect(cells(await waitFor(() => rowOf('Linen Cloth')))[5]).toHaveTextContent(/good time to sell/i)
    first.unmount()
    renderInventory({ pro: true })
    const advice = cells(await waitFor(() => rowOf('Linen Cloth')))[5]
    expect(advice).toHaveTextContent(/sell signal/i)
    expect(advice.querySelector('[data-verdict]')).toHaveAttribute('data-verdict', 'good-sell')
  })

  it('leaves out of the totals an item with no prices in this market, and says so', async () => {
    mockValuation({ '/api/valuation?realm=110&ids=7,9': [valuation(), valuation({ id: 9, name: 'Wool Cloth', insights: null })] })
    renderInventory({ holdings: [lot(), lot({ id: 2, itemId: 9, quantity: 5, unitPrice: 77 })] })
    await screen.findByRole('button', { name: 'Wool Cloth' })
    const wool = cells(rowOf('Wool Cloth'))
    expect(wool[3]).toHaveTextContent('n/a')
    expect(wool[4]).toHaveTextContent('n/a')
    expect(screen.getByRole('status')).toHaveTextContent('10g 10s') // paid for the priced lot only
    expect(screen.getByText(/left out of the totals/i)).toBeInTheDocument()
  })

  it('does not invent a name for an item it knows nothing about', async () => {
    mockValuation({ '/api/valuation?realm=110&ids=12345': [valuation({ id: 12345, name: '', icon: '', insights: null })] })
    renderInventory({ holdings: [lot({ itemId: 12345 })] })
    expect(await screen.findByRole('button', { name: '#12345' })).toBeInTheDocument()
  })

  it('opens the item when its name is picked', async () => {
    mockValuation({ [URL7]: [valuation()] })
    const { user, onOpenItem } = renderInventory()
    await user.click(await screen.findByRole('button', { name: 'Linen Cloth' }))
    expect(onOpenItem).toHaveBeenCalledWith(7, 'Linen Cloth')
  })

  it('removes a purchase', async () => {
    mockValuation({ [URL7]: [valuation()] })
    const { user, onRemove } = renderInventory({ holdings: [lot({ id: 4 })] })
    await user.click(await screen.findByRole('button', { name: 'Remove Linen Cloth from inventory' }))
    expect(onRemove).toHaveBeenCalledWith(4)
  })

  describe('the quantity', () => {
    it('is changed by typing a new one and leaving the field', async () => {
      mockValuation({ [URL7]: [valuation()] })
      const { user, onChangeQuantity } = renderInventory({ holdings: [lot({ id: 4 })] })
      const box = await screen.findByLabelText('Quantity of Linen Cloth')
      await user.clear(box)
      await user.type(box, '60')
      await user.tab()
      expect(onChangeQuantity).toHaveBeenCalledWith(4, 60)
    })

    it('is changed with Enter too', async () => {
      mockValuation({ [URL7]: [valuation()] })
      const { user, onChangeQuantity } = renderInventory({ holdings: [lot({ id: 4 })] })
      const box = await screen.findByLabelText('Quantity of Linen Cloth')
      await user.clear(box)
      await user.type(box, '7{Enter}')
      expect(onChangeQuantity).toHaveBeenCalledWith(4, 7)
    })

    it.each(['0', 'abc', '1.5', ''])('goes back to what it was when %j is typed', async (bad) => {
      mockValuation({ [URL7]: [valuation()] })
      const { user, onChangeQuantity } = renderInventory()
      const box = await screen.findByLabelText('Quantity of Linen Cloth')
      await user.clear(box)
      if (bad) await user.type(box, bad)
      await user.tab()
      expect(onChangeQuantity).not.toHaveBeenCalled()
      expect(box).toHaveValue('100')
    })

    it('is not reported when it did not change', async () => {
      mockValuation({ [URL7]: [valuation()] })
      const { user, onChangeQuantity } = renderInventory()
      await user.click(await screen.findByLabelText('Quantity of Linen Cloth'))
      await user.tab()
      expect(onChangeQuantity).not.toHaveBeenCalled()
    })
  })

  it('asks again when new prices arrive or the language changes, and keeps what it shows meanwhile', async () => {
    const fetchMock = mockValuation({
      [URL7]: [valuation()],
      [`${URL7}&lang=es`]: [valuation({ name: 'Paño de lino' })],
    })
    const { again } = renderInventory()
    await screen.findByRole('button', { name: 'Linen Cloth' })
    again({ refreshKey: 1 })
    expect(screen.getByRole('button', { name: 'Linen Cloth' })).toBeInTheDocument() // not blanked while it asks
    await waitFor(() => expect(fetchMock).toHaveBeenCalledTimes(2))
    again({ refreshKey: 1, lang: 'es' })
    expect(await screen.findByRole('button', { name: 'Paño de lino' })).toBeInTheDocument()
    expect(fetchMock).toHaveBeenCalledTimes(3)
  })

  it('asks for the new item when a purchase is added', async () => {
    const fetchMock = mockValuation({
      [URL7]: [valuation()],
      '/api/valuation?realm=110&ids=7,9': [valuation(), valuation({ id: 9, name: 'Wool Cloth' })],
    })
    const { again } = renderInventory()
    await screen.findByRole('button', { name: 'Linen Cloth' })
    again({ holdings: [lot(), lot({ id: 2, itemId: 9 })] })
    expect(await screen.findByRole('button', { name: 'Wool Cloth' })).toBeInTheDocument()
    expect(fetchMock).toHaveBeenCalledTimes(2)
  })

  it('says so when the prices cannot be had, and still lists what is held', async () => {
    mockValuation({}) // everything is a 404
    renderInventory()
    expect(await screen.findByRole('alert')).toHaveTextContent(/something went wrong/i)
    const row = rowOf('#7')
    expect(cells(row)[1].querySelector('input')).toHaveValue('100')
    expect(cells(row)[3]).toHaveTextContent('n/a')
  })

  it('says it is a guess, not an offer', async () => {
    mockValuation({ [URL7]: [valuation()] })
    renderInventory()
    expect(await screen.findByText(/deposits are not counted/i)).toBeInTheDocument()
  })

  it('shows the description of an item when its name is hovered', async () => {
    mockValuation({ [URL7]: [valuation({ tooltip: 'Crafting Reagent\nA soft, coarse cloth.' })] })
    const { user } = renderInventory()
    await user.hover(await screen.findByRole('button', { name: 'Linen Cloth' }))
    expect(screen.getByRole('tooltip')).toHaveTextContent('A soft, coarse cloth.')
  })
})
