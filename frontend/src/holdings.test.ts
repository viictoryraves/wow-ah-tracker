import { act, renderHook } from '@testing-library/react'
import {
  MAX_QUANTITY, addHolding, loadHoldings, removeHolding, saveHoldings, setQuantity, toQuantity, totalsOf, useInventory, worthOf,
} from './holdings'
import type { Holding } from './holdings'

const lot = (over: Partial<Holding> = {}): Holding => ({ id: 1, realm: 110, itemId: 7, quantity: 100, unitPrice: 1010, ...over })

afterEach(() => {
  vi.restoreAllMocks()
  localStorage.clear()
})

describe('what is kept between visits', () => {
  it('starts empty', () => {
    expect(loadHoldings()).toEqual([])
  })

  it('brings back what was saved', () => {
    const saved = [lot(), lot({ id: 2, realm: 113, itemId: 9, quantity: 5, unitPrice: 77 })]
    saveHoldings(saved)
    expect(loadHoldings()).toEqual(saved)
  })

  it('is empty when what was saved is not a list (it can be edited or corrupted)', () => {
    for (const bad of ['not json', '{"id":1}', 'null', '5', '"x"']) {
      localStorage.setItem('inventory', bad)
      expect(loadHoldings(), bad).toEqual([])
    }
  })

  it('drops the entries that make no sense and keeps the rest', () => {
    localStorage.setItem(
      'inventory',
      JSON.stringify([
        lot(),
        lot({ id: 2, quantity: 0 }),
        lot({ id: 3, quantity: 1.5 }),
        lot({ id: 4, quantity: MAX_QUANTITY + 1 }),
        lot({ id: 5, unitPrice: 0 }),
        lot({ id: 6, unitPrice: 2147483648 }),
        lot({ id: 7, itemId: -1 }),
        { id: 8, realm: 110, itemId: 7, quantity: '5', unitPrice: 10 },
        { realm: 110, itemId: 7, quantity: 5, unitPrice: 10 },
        'junk',
        null,
        lot({ id: 9, quantity: MAX_QUANTITY }),
      ]),
    )
    expect(loadHoldings().map((h) => h.id)).toEqual([1, 9])
  })

  it('works without storage (it can be blocked)', () => {
    vi.spyOn(Storage.prototype, 'getItem').mockImplementation(() => {
      throw new Error('blocked')
    })
    vi.spyOn(Storage.prototype, 'setItem').mockImplementation(() => {
      throw new Error('blocked')
    })
    expect(loadHoldings()).toEqual([])
    expect(() => saveHoldings([lot()])).not.toThrow()
  })
})

describe('changing the list', () => {
  it('adds a purchase with a number of its own, above every other', () => {
    const before = [lot({ id: 4 }), lot({ id: 9 })]
    const after = addHolding(before, { realm: 113, itemId: 12, quantity: 3, unitPrice: 55 })
    expect(after).toEqual([...before, { id: 10, realm: 113, itemId: 12, quantity: 3, unitPrice: 55 }])
    expect(before).toHaveLength(2) // the old list is not changed
    expect(addHolding([], { realm: 1, itemId: 2, quantity: 3, unitPrice: 4 })[0].id).toBe(1)
  })

  it('keeps two purchases of the same item apart: they were bought at different prices', () => {
    let list = addHolding([], { realm: 110, itemId: 7, quantity: 10, unitPrice: 100 })
    list = addHolding(list, { realm: 110, itemId: 7, quantity: 20, unitPrice: 150 })
    expect(list.map((h) => [h.quantity, h.unitPrice])).toEqual([[10, 100], [20, 150]])
  })

  it('removes one purchase only', () => {
    expect(removeHolding([lot({ id: 1 }), lot({ id: 2 })], 1).map((h) => h.id)).toEqual([2])
    expect(removeHolding([lot()], 99)).toHaveLength(1)
  })

  it('changes the quantity of one purchase only, and refuses a quantity that makes no sense', () => {
    const list = [lot({ id: 1 }), lot({ id: 2 })]
    expect(setQuantity(list, 2, 40).map((h) => h.quantity)).toEqual([100, 40])
    for (const bad of [0, -3, 1.5, MAX_QUANTITY + 1, NaN]) expect(setQuantity(list, 2, bad), String(bad)).toBe(list)
  })
})

describe('toQuantity', () => {
  it('reads a whole number from 1 up to the most that is kept', () => {
    expect(toQuantity('5')).toBe(5)
    expect(toQuantity(' 12 ')).toBe(12)
    expect(toQuantity(String(MAX_QUANTITY))).toBe(MAX_QUANTITY)
  })

  it.each(['', ' ', '0', '-1', '1.5', 'abc', '1e3', '1,000', String(MAX_QUANTITY + 1)])('rejects %j', (bad) => {
    expect(toQuantity(bad)).toBeNull()
  })
})

describe('what a purchase is worth', () => {
  it('is the cost, the value after the cut, the profit and the return', () => {
    // 100 bought at 1010; each would fetch 2850 after the cut
    expect(worthOf(lot(), 2850)).toEqual({ cost: 101000, value: 285000, profit: 184000, returnPct: expect.closeTo(182.18, 2) })
  })

  it('can be a loss', () => {
    const w = worthOf(lot(), 500)
    expect(w.profit).toBe(-51000)
    expect(w.returnPct).toBeCloseTo(-50.5, 1)
  })

  it('is unknown, apart from the cost, when the market has no price for it', () => {
    expect(worthOf(lot(), null)).toEqual({ cost: 101000, value: null, profit: null, returnPct: null })
  })

  it('does not lose precision with large stacks: units times copper stays exact', () => {
    expect(worthOf(lot({ quantity: MAX_QUANTITY, unitPrice: 2147483647 }), 2147483647).cost).toBe(MAX_QUANTITY * 2147483647)
  })
})

describe('totalsOf', () => {
  it('adds up what was paid and what it is worth now, for the purchases that have a price', () => {
    const t = totalsOf([worthOf(lot(), 2850), worthOf(lot({ quantity: 10, unitPrice: 500 }), 400)])
    expect(t).toEqual({ cost: 101000 + 5000, value: 285000 + 4000, profit: 184000 - 1000, returnPct: expect.closeTo((183000 / 106000) * 100, 4), partial: false })
  })

  it('leaves out a purchase with no price and says so', () => {
    const t = totalsOf([worthOf(lot(), 2850), worthOf(lot({ quantity: 9, unitPrice: 9 }), null)])
    expect(t.cost).toBe(101000)
    expect(t.value).toBe(285000)
    expect(t.partial).toBe(true)
  })

  it('has nothing to report for nothing', () => {
    expect(totalsOf([])).toEqual({ cost: 0, value: 0, profit: 0, returnPct: null, partial: false })
    expect(totalsOf([worthOf(lot(), null)])).toEqual({ cost: 0, value: 0, profit: 0, returnPct: null, partial: true })
  })
})

describe('useInventory', () => {
  it('starts from what was kept, and keeps every change', () => {
    saveHoldings([lot()])
    const { result } = renderHook(() => useInventory())
    expect(result.current.holdings).toEqual([lot()])

    act(() => result.current.add({ realm: 110, itemId: 9, quantity: 4, unitPrice: 20 }))
    expect(result.current.holdings.map((h) => h.itemId)).toEqual([7, 9])
    expect(loadHoldings()).toHaveLength(2)

    act(() => result.current.changeQuantity(2, 40))
    expect(loadHoldings()[1].quantity).toBe(40)

    act(() => result.current.remove(1))
    expect(result.current.holdings.map((h) => h.id)).toEqual([2])
    expect(loadHoldings().map((h) => h.id)).toEqual([2])
  })
})
