import { render, screen } from '@testing-library/react'
import userEvent from '@testing-library/user-event'
import { AddToInventory } from './AddToInventory'
import { I18nProvider } from './I18nProvider'
import type { Lang } from './i18n'

const item = { id: 7, name: 'Linen Cloth', min: 12345 } // the lowest price now: 1g 23s 45c

function renderForm(lang: Lang = 'en') {
  const onAdd = vi.fn()
  const user = userEvent.setup()
  render(
    <I18nProvider lang={lang} setLang={() => {}}>
      <AddToInventory item={item} realm={110} onAdd={onAdd} />
    </I18nProvider>,
  )
  return { user, onAdd }
}

const open = (user: ReturnType<typeof userEvent.setup>) => user.click(screen.getByRole('button', { name: /^add to inventory$/i }))
const quantityBox = () => screen.getByLabelText(/^quantity$/i)
const goldBox = () => screen.getByLabelText(/^gold$/i)
const silverBox = () => screen.getByLabelText(/^silver$/i)
const copperBox = () => screen.getByLabelText(/^copper$/i)

describe('AddToInventory', () => {
  it('is a button until it is asked for', () => {
    renderForm()
    expect(screen.getByRole('button', { name: /^add to inventory$/i })).toHaveAttribute('aria-expanded', 'false')
    expect(screen.queryByLabelText(/^quantity$/i)).not.toBeInTheDocument()
  })

  it('offers one unit at the lowest price now, which is what most purchases are', async () => {
    const { user } = renderForm()
    await open(user)
    expect(screen.getByRole('button', { name: /^add to inventory$/i })).toHaveAttribute('aria-expanded', 'true')
    expect(quantityBox()).toHaveValue('1')
    expect(goldBox()).toHaveValue('1')
    expect(silverBox()).toHaveValue('23')
    expect(copperBox()).toHaveValue('45')
  })

  it('adds the purchase with the quantity and the price per unit in copper, and says so', async () => {
    const { user, onAdd } = renderForm()
    await open(user)
    await user.clear(quantityBox())
    await user.type(quantityBox(), '250')
    await user.clear(goldBox())
    await user.clear(silverBox())
    await user.type(silverBox(), '5')
    await user.clear(copperBox())
    await user.click(screen.getByRole('button', { name: /^add$/i }))
    expect(onAdd).toHaveBeenCalledWith({ itemId: 7, realm: 110, quantity: 250, unitPrice: 500 })
    expect(screen.getByRole('status')).toHaveTextContent('Added 250 × Linen Cloth to your inventory.')
    expect(screen.queryByLabelText(/^quantity$/i)).not.toBeInTheDocument() // the form is put away
  })

  it('adds with Enter as well', async () => {
    const { user, onAdd } = renderForm()
    await open(user)
    await user.type(quantityBox(), '{Enter}')
    expect(onAdd).toHaveBeenCalledWith({ itemId: 7, realm: 110, quantity: 1, unitPrice: 12345 })
  })

  it.each([
    ['a quantity of zero', '0', '1', '', ''],
    ['a quantity that is not a number', 'many', '1', '', ''],
    ['a fraction of a unit', '2.5', '1', '', ''],
    ['no price', '5', '', '', ''],
    ['a price of nothing', '5', '0', '0', '0'],
    ['a price that is not whole', '5', '1.5', '', ''],
  ])('does not add %s, and says what it needs', async (_name, quantity, gold, silver, copper) => {
    const { user, onAdd } = renderForm()
    await open(user)
    await user.clear(quantityBox())
    if (quantity) await user.type(quantityBox(), quantity)
    for (const [box, value] of [[goldBox(), gold], [silverBox(), silver], [copperBox(), copper]] as const) {
      await user.clear(box)
      if (value) await user.type(box, value)
    }
    await user.click(screen.getByRole('button', { name: /^add$/i }))
    expect(onAdd).not.toHaveBeenCalled()
    expect(screen.getByRole('alert')).toHaveTextContent(/whole quantity of 1 or more and a price of at least 1 copper/i)
  })

  it('puts the form away without adding when cancelled', async () => {
    const { user, onAdd } = renderForm()
    await open(user)
    await user.click(screen.getByRole('button', { name: /^cancel$/i }))
    expect(onAdd).not.toHaveBeenCalled()
    expect(screen.queryByLabelText(/^quantity$/i)).not.toBeInTheDocument()
  })

  it('forgets a mistake when it is opened again', async () => {
    const { user } = renderForm()
    await open(user)
    await user.clear(quantityBox())
    await user.click(screen.getByRole('button', { name: /^add$/i }))
    expect(screen.getByRole('alert')).toBeInTheDocument()
    await user.click(screen.getByRole('button', { name: /^cancel$/i }))
    await open(user)
    expect(screen.queryByRole('alert')).not.toBeInTheDocument()
    expect(quantityBox()).toHaveValue('1')
  })

  it('speaks Spanish', async () => {
    const { user, onAdd } = renderForm('es')
    await user.click(screen.getByRole('button', { name: /^añadir al inventario$/i }))
    expect(screen.getByLabelText(/^cantidad$/i)).toHaveValue('1')
    await user.click(screen.getByRole('button', { name: /^añadir$/i }))
    expect(onAdd).toHaveBeenCalled()
    expect(screen.getByRole('status')).toHaveTextContent('Añadidos 1 × Linen Cloth a tu inventario.')
  })
})
