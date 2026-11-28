import { render, screen } from '@testing-library/react'
import userEvent from '@testing-library/user-event'
import { I18nProvider } from './I18nProvider'
import { ProSwitch } from './ProSwitch'
import type { Lang } from './i18n'

function renderSwitch(pro: boolean, lang: Lang = 'en') {
  const onChange = vi.fn()
  render(
    <I18nProvider lang={lang} setLang={() => {}}>
      <ProSwitch pro={pro} onChange={onChange} />
    </I18nProvider>,
  )
  return { onChange, user: userEvent.setup() }
}

describe('ProSwitch', () => {
  it('is a switch that says whether pro mode is on', () => {
    renderSwitch(false)
    expect(screen.getByRole('switch', { name: /pro mode/i })).toHaveAttribute('aria-checked', 'false')
  })

  it('turns pro mode on when it is off', async () => {
    const { user, onChange } = renderSwitch(false)
    await user.click(screen.getByRole('switch', { name: /pro mode/i }))
    expect(onChange).toHaveBeenCalledWith(true)
  })

  it('turns pro mode off when it is on', async () => {
    const { user, onChange } = renderSwitch(true)
    const toggle = screen.getByRole('switch', { name: /pro mode/i })
    expect(toggle).toHaveAttribute('aria-checked', 'true')
    await user.click(toggle)
    expect(onChange).toHaveBeenCalledWith(false)
  })

  it('says in a hint what it does, and speaks Spanish', () => {
    renderSwitch(false, 'es')
    const toggle = screen.getByRole('switch', { name: /modo pro/i })
    expect(toggle).toHaveAttribute('title', expect.stringMatching(/RSI/))
  })
})
