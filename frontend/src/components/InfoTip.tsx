// A small "i" button beside a label: what the column or measure means, from data/definitions.ts. Opens on hover, focus and click, closes on Escape or
// leaving. The bubble is drawn in the page body, so a scrolling table cannot cut it off. The button adds no text to the header it sits beside.
import { useEffect, useId, useRef, useState } from 'react'
import { createPortal } from 'react-dom'
import { DEFINITIONS } from '../data/definitions'

export function InfoTip({ id }: { id: string }) {
  const d = DEFINITIONS[id]
  const tip = useId()
  const ref = useRef<HTMLButtonElement>(null)
  const [at, setAt] = useState<{ top: number; left: number } | null>(null)
  const show = () => { const r = ref.current?.getBoundingClientRect(); if (r) setAt({ top: r.bottom + 6, left: Math.max(8, Math.min(r.left, window.innerWidth - 288)) }) }
  const hide = () => setAt(null)
  useEffect(() => {
    if (!at) return
    const onKey = (e: KeyboardEvent) => { if (e.key === 'Escape') hide() }
    window.addEventListener('keydown', onKey)
    window.addEventListener('scroll', show, true)
    return () => { window.removeEventListener('keydown', onKey); window.removeEventListener('scroll', show, true) }
  }, [at])
  if (!d) return null
  return (
    <>
      <button ref={ref} type="button" className="infotip" data-info-id={id} aria-label={`About ${d.label}`} aria-expanded={!!at} aria-describedby={at ? tip : undefined}
        onMouseEnter={show} onMouseLeave={hide} onFocus={show} onBlur={hide} onClick={show} />
      {at && createPortal(<span id={tip} role="tooltip" className="infotip-bubble" style={{ top: at.top, left: at.left }}>{d.text}<span className="muted infotip-from">Source: {d.from}</span></span>, document.body)}
    </>
  )
}
