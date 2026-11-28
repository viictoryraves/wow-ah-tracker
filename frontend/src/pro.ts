const STORAGE_KEY = 'pro'

/** Whether pro mode (technical analysis) was left on by a previous visit. It is off until someone turns it on. */
export function initialPro(): boolean {
  try {
    return localStorage.getItem(STORAGE_KEY) === '1'
  } catch {
    return false // storage can be blocked
  }
}

export function savePro(pro: boolean) {
  try {
    localStorage.setItem(STORAGE_KEY, pro ? '1' : '0')
  } catch {
    // not saving is fine
  }
}
