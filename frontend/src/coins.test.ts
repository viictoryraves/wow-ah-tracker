import { coinsOf, toCopper } from './coins'

const coins = (gold = '', silver = '', copper = '') => ({ gold, silver, copper })

describe('toCopper', () => {
  it('counts gold, silver and copper the way the game does', () => {
    expect(toCopper(coins('1', '2', '3'))).toBe(10203)
    expect(toCopper(coins('500'))).toBe(5_000_000)
    expect(toCopper(coins('', '5'))).toBe(500)
    expect(toCopper(coins('', '', '7'))).toBe(7)
  })

  it('lets silver and copper pass 99: 150 silver is 1 gold and 50 silver', () => {
    expect(toCopper(coins('', '150'))).toBe(15000)
    expect(toCopper(coins('', '', '250'))).toBe(250)
  })

  it('takes an empty field as none, and spaces around a number as nothing', () => {
    expect(toCopper(coins(' 5 ', ' ', ''))).toBe(50000)
  })

  it('is null when there is nothing, or only zeros', () => {
    expect(toCopper(coins())).toBeNull()
    expect(toCopper(coins('0', '0', '0'))).toBeNull()
  })

  it.each(['1.5', '-3', 'abc', '1e3', '1,000', '+2'])('is null for %s: only whole numbers count', (bad) => {
    expect(toCopper(coins(bad))).toBeNull()
    expect(toCopper(coins('', bad))).toBeNull()
    expect(toCopper(coins('', '', bad))).toBeNull()
  })

  it('is null above what a character can hold, which is 214,748g 36s 47c', () => {
    expect(toCopper(coins('214748', '36', '47'))).toBe(2147483647)
    expect(toCopper(coins('214748', '36', '48'))).toBeNull()
  })
})

describe('coinsOf', () => {
  it('splits an amount into the three fields, leaving a coin of nothing empty', () => {
    expect(coinsOf(123456)).toEqual(coins('12', '34', '56'))
    expect(coinsOf(1234)).toEqual(coins('', '12', '34'))
    expect(coinsOf(10000)).toEqual(coins('1'))
    expect(coinsOf(7)).toEqual(coins('', '', '7'))
  })

  it('gives empty fields for nothing, and what toCopper reads back', () => {
    expect(coinsOf(0)).toEqual(coins())
    for (const n of [1, 99, 100, 101, 9999, 10000, 123456, 2147483647]) expect(toCopper(coinsOf(n))).toBe(n)
  })
})
