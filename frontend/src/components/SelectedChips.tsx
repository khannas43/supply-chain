import { useState } from 'react'
import { SUPPLIER_BY_ID, isEmerging } from '../prototype/data'

const VISIBLE = 12

export function SelectedChips({ ids, onRemove }: { ids: string[]; onRemove: (id: string) => void }) {
  const [expanded, setExpanded] = useState(false)
  if (!ids.length) return null
  const hidden = Math.max(0, ids.length - VISIBLE)
  const shown = expanded || hidden === 0 ? ids : ids.slice(0, VISIBLE)
  return (
    <>
      {shown.map((id) => {
        const s = SUPPLIER_BY_ID[id]
        if (!s) return null
        return (
          <span key={id} className="chip">
            {s.name}{isEmerging(s) && ' (emerging)'}
            <button type="button" aria-label={`Remove ${s.name} from the selection chips`} onClick={() => onRemove(id)}>×</button>
          </span>
        )
      })}
      {hidden > 0 && !expanded && (
        <button type="button" className="btn" data-testid="chips-more" onClick={() => setExpanded(true)}>and {hidden} more</button>
      )}
      {hidden > 0 && expanded && (
        <button type="button" className="btn" data-testid="chips-fewer" onClick={() => setExpanded(false)}>Show fewer</button>
      )}
    </>
  )
}