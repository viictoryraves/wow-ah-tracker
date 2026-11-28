import { useEffect, useId, useRef, useState } from 'react'
import type { ComponentPropsWithoutRef, CSSProperties } from 'react'
import { createPortal } from 'react-dom'

interface Props extends ComponentPropsWithoutRef<'button'> {
  /** The item's name: the heading of its tooltip. */
  name: string
  /** What the game shows for the item, one line per row. Empty (or missing) when it has nothing to show. */
  tooltip: string | undefined
}

const TIP_WIDTH = 340 // the widest the tooltip gets, in px
const MARGIN = 8

/** Where to put a tooltip for a button: under it, or over it in the lower part of the window, kept inside the window. */
function placeBeside(rect: DOMRect): CSSProperties {
  const left = Math.max(MARGIN, Math.min(rect.left, window.innerWidth - TIP_WIDTH - MARGIN))
  if (rect.bottom > window.innerHeight * 0.6) return { left, bottom: window.innerHeight - rect.top + 6 }
  return { left, top: rect.bottom + 6 }
}

/**
 * A button for an item that shows the item's tooltip, as the game does, while it is hovered or has the focus (so
 * the keyboard gets it too). Escape puts it away without closing anything else. The tooltip is drawn outside the
 * page's flow so a scrolling table cannot cut it off, and it never takes the pointer, so it cannot get in the way of a click.
 */
export function ItemButton({ name, tooltip, children, ...button }: Props) {
  const id = useId()
  const ref = useRef<HTMLButtonElement>(null)
  const [place, setPlace] = useState<CSSProperties>()
  const lines = (tooltip ?? '').split('\n').filter((line) => line.trim() !== '')
  const shown = place !== undefined && lines.length > 0

  const show = () => ref.current && setPlace(placeBeside(ref.current.getBoundingClientRect()))
  const hide = () => setPlace(undefined)

  useEffect(() => {
    if (!shown) return
    const onKey = (e: KeyboardEvent) => {
      if (e.key !== 'Escape') return
      e.stopPropagation() // this Escape is for the tooltip, not for the item window behind it
      hide()
    }
    document.addEventListener('keydown', onKey)
    return () => document.removeEventListener('keydown', onKey)
  }, [shown])

  return (
    <>
      <button
        {...button}
        ref={ref}
        aria-describedby={shown ? id : undefined}
        onMouseEnter={show}
        onMouseLeave={hide}
        onFocus={show}
        onBlur={hide}
      >
        {children}
      </button>
      {shown &&
        createPortal(
          <div role="tooltip" id={id} className="item-tip" style={place}>
            <strong className="item-tip-name">{name}</strong>
            {lines.map((line, i) => (
              <p key={i}>{line}</p>
            ))}
          </div>,
          document.body,
        )}
    </>
  )
}
