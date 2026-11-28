import { initialPro, savePro } from './pro'

afterEach(() => {
  vi.restoreAllMocks()
  localStorage.clear()
})

describe('pro mode preference', () => {
  it('is off until someone turns it on', () => {
    expect(initialPro()).toBe(false)
  })

  it('is remembered for the next visit, on or off', () => {
    savePro(true)
    expect(initialPro()).toBe(true)
    savePro(false)
    expect(initialPro()).toBe(false)
  })

  it('ignores anything else that was saved', () => {
    localStorage.setItem('pro', 'maybe')
    expect(initialPro()).toBe(false)
  })

  it('works without storage (it can be blocked)', () => {
    vi.spyOn(Storage.prototype, 'getItem').mockImplementation(() => {
      throw new Error('blocked')
    })
    vi.spyOn(Storage.prototype, 'setItem').mockImplementation(() => {
      throw new Error('blocked')
    })
    expect(initialPro()).toBe(false)
    expect(() => savePro(true)).not.toThrow()
  })
})
