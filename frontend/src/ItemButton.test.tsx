import { render, screen } from '@testing-library/react'
import userEvent from '@testing-library/user-event'
import { ItemButton } from './ItemButton'

const TIP = 'Binds when equipped\nWaist · Leather\n\n68 Armor\nRequires Level 40'

function renderButton(over: { tooltip?: string; onClick?: () => void; disabled?: boolean } = {}) {
  const user = userEvent.setup()
  const onClick = over.onClick ?? vi.fn()
  render(
    <table>
      <tbody>
        <tr>
          <td>
            <ItemButton type="button" className="result" name="Scorpashi Sash" tooltip={over.tooltip ?? TIP} disabled={over.disabled} aria-current="true" onClick={onClick}>
              <span className="name">Scorpashi Sash</span>
            </ItemButton>
          </td>
        </tr>
      </tbody>
    </table>,
  )
  return { user, onClick, button: screen.getByRole('button', { name: 'Scorpashi Sash' }) }
}

afterEach(() => vi.restoreAllMocks())

describe('ItemButton', () => {
  it('is an ordinary button, with every property it was given', async () => {
    const { user, onClick, button } = renderButton()
    expect(button).toHaveClass('result')
    expect(button).toHaveAttribute('aria-current', 'true')
    expect(button).toHaveAttribute('type', 'button')
    await user.click(button)
    expect(onClick).toHaveBeenCalledTimes(1)
  })

  it('shows nothing until the item is hovered', () => {
    renderButton()
    expect(screen.queryByRole('tooltip')).not.toBeInTheDocument()
  })

  it('shows what the game shows, line by line under the item name, while it is hovered', async () => {
    const { user, button } = renderButton()
    await user.hover(button)
    const tip = screen.getByRole('tooltip')
    expect(tip.querySelector('strong')).toHaveTextContent('Scorpashi Sash')
    expect(Array.from(tip.querySelectorAll('p')).map((p) => p.textContent)).toEqual([
      'Binds when equipped', 'Waist · Leather', '68 Armor', 'Requires Level 40', // the blank line between paragraphs is not a line
    ])
    await user.unhover(button)
    expect(screen.queryByRole('tooltip')).not.toBeInTheDocument()
  })

  it('is out of the table, so a scrolling table cannot cut it off', async () => {
    const { user, button } = renderButton()
    await user.hover(button)
    expect(screen.getByRole('tooltip').parentElement).toBe(document.body)
  })

  it('is shown to the keyboard too: when the button has the focus', async () => {
    const { user, button } = renderButton()
    await user.tab()
    expect(button).toHaveFocus()
    expect(screen.getByRole('tooltip')).toHaveTextContent('68 Armor')
    await user.tab()
    expect(screen.queryByRole('tooltip')).not.toBeInTheDocument()
  })

  it('is what describes the button to a screen reader, while it is shown', async () => {
    const { user, button } = renderButton()
    expect(button).not.toHaveAttribute('aria-describedby')
    await user.hover(button)
    expect(button).toHaveAttribute('aria-describedby', screen.getByRole('tooltip').id)
    await user.unhover(button)
    expect(button).not.toHaveAttribute('aria-describedby')
  })

  it('goes away with Escape, and Escape is not passed on while it does', async () => {
    const onWindowKey = vi.fn()
    window.addEventListener('keydown', onWindowKey)
    const { user, button } = renderButton()
    await user.hover(button)
    await user.keyboard('{Escape}')
    expect(screen.queryByRole('tooltip')).not.toBeInTheDocument()
    expect(onWindowKey).not.toHaveBeenCalled() // it must not also close whatever else listens for Escape
    await user.keyboard('{Escape}') // nothing shown now: this one is for everybody else
    expect(onWindowKey).toHaveBeenCalledTimes(1)
    window.removeEventListener('keydown', onWindowKey)
  })

  it('comes back when the pointer returns after Escape', async () => {
    const { user, button } = renderButton()
    await user.hover(button)
    await user.keyboard('{Escape}')
    await user.unhover(button)
    await user.hover(button)
    expect(screen.getByRole('tooltip')).toBeInTheDocument()
  })

  it('stays out of the way of a click: it is not in the way of the pointer', async () => {
    const { user, button, onClick } = renderButton()
    await user.hover(button)
    expect(screen.getByRole('tooltip')).toHaveClass('item-tip')
    await user.click(button)
    expect(onClick).toHaveBeenCalledTimes(1)
  })

  it.each([['an empty tooltip', ''], ['only blank lines', '\n \n']])('is just a button for %s', async (_name, tooltip) => {
    const { user, button } = renderButton({ tooltip })
    await user.hover(button)
    await user.tab()
    expect(screen.queryByRole('tooltip')).not.toBeInTheDocument()
    expect(button).not.toHaveAttribute('aria-describedby')
  })

  it('is just a button when the item came without a tooltip at all', async () => {
    const user = userEvent.setup()
    render(<ItemButton type="button" name="Linen Cloth" tooltip={undefined as unknown as string}>Linen Cloth</ItemButton>)
    await user.hover(screen.getByRole('button', { name: 'Linen Cloth' }))
    expect(screen.queryByRole('tooltip')).not.toBeInTheDocument()
  })
})
