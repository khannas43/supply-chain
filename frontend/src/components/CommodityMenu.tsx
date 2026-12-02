import { useEffect, useRef, useState } from 'react'
import { useEntitled } from '../screens/Portfolio'
import { useApp } from './AppContext'

// The commodity the screens are about, as a menu at the right of the top bar. It lists the commodities this user is entitled to, so a
// second commodity appears here when the customer is entitled to it. Only tungsten has data in the prototype; the others are listed
// but cannot be selected yet, rather than showing tungsten figures under another name.
const HAS_DATA = ['tungsten']
const cap = (c: string) => c[0].toUpperCase() + c.slice(1)

export function CommodityMenu() {
  const entitled = useEntitled()
  const { commodity, setCommodity } = useApp()
  const [open, setOpen] = useState(false)
  const root = useRef<HTMLDivElement>(null)

  useEffect(() => {
    if (!open) return
    const away = (e: MouseEvent) => { if (!root.current?.contains(e.target as Node)) setOpen(false) }
    const esc = (e: KeyboardEvent) => { if (e.key === 'Escape') { setOpen(false); root.current?.querySelector<HTMLButtonElement>('.commodity-trigger')?.focus() } }
    document.addEventListener('mousedown', away); document.addEventListener('keydown', esc)
    return () => { document.removeEventListener('mousedown', away); document.removeEventListener('keydown', esc) }
  }, [open])

  return (
    <div className="user-menu commodity-menu" ref={root}>
      <button type="button" className="commodity-trigger" aria-haspopup="menu" aria-expanded={open} aria-label={`Commodity: ${cap(commodity)}. Change commodity`} onClick={() => setOpen((v) => !v)}>
        <span className="menu-label">Commodity</span>
        <strong>{cap(commodity)}</strong>
        <span className="caret" aria-hidden="true">▾</span>
      </button>
      {open && (
        <div className="user-pop" role="menu" aria-label="Commodity">
          <div className="user-pop-head">Commodity</div>
          {entitled.map((c) => {
            const usable = HAS_DATA.includes(c)
            return (
              <button key={c} type="button" role="menuitemradio" aria-checked={c === commodity} className="user-opt" disabled={!usable}
                onClick={() => { setCommodity(c as typeof commodity); setOpen(false) }}>
                <span className="opt-text"><span>{cap(c)}</span>{!usable && <span className="muted small">No data yet in the prototype</span>}</span>
                <span className="tick" aria-hidden="true">{c === commodity ? '✓' : ''}</span>
              </button>
            )
          })}
          <div className="user-pop-sep" />
          <p className="muted small" style={{ margin: '4px 10px 6px' }}>More commodities appear here when your customer is entitled to them.</p>
        </div>
      )}
    </div>
  )
}
