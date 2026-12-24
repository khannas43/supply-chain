import { Handle, Position, type EdgeProps, type NodeProps } from '@xyflow/react'
import { KIND_LABEL, BASIS_LABEL, type GNode } from '../prototype/netgraph'
import type { Rating } from '../prototype/data'
import { SiteHazardBadge } from './ExtrasViews'

// The boxes and lines of the supply network. Colour is never the only carrier: every box has a shape glyph, a kind and basis label, and the country chip says the
// rating in words.
export const GLYPH: Record<GNode['kind'], string> = { owner: '◇', site: '◆', country: '●', supplier: '■', plant: '▲', product: '▣' }
export const RATING_WORD: Record<Rating, string> = { green: 'Green', amber: 'Amber', red: 'Red', unknown: 'No rating', insufficient: 'Insufficient data' }

export interface NodeData extends Record<string, unknown> {
  g: GNode
  rating: Rating
  /** Why the country chip has its rating: tooltip and accessible name only, never extra visible text. */
  why: string | null
  /** The text shown on the box under the name (a figure or a state), never a bare colour. */
  caption: string | null
  badge: string | null
  /** The badge belongs to a simulated event preview. */
  simulated: boolean
  dim: boolean
  match: boolean
  selected: boolean
  onPath: boolean
  sizeStep: number
  colour: string
  open: (id: string) => void
  move: (id: string, key: string) => void
}

export function GNodeView({ data }: NodeProps) {
  const d = data as NodeData
  const g = d.g
  const chip = g.country && g.kind !== 'country' ? `${g.country} · ${RATING_WORD[d.rating]}` : null
  return (
    <div
      className={`gnode k-${g.kind} basis-${g.basis} col-${d.colour}${d.dim ? ' dim' : ''}${d.match ? ' match' : ''}${d.selected ? ' sel' : ''}${d.onPath ? ' onpath' : ''} sz-${d.sizeStep}`}
      role="button" tabIndex={0} data-nid={g.id} data-kind={g.kind}
      aria-label={`${KIND_LABEL[g.kind]} ${g.name}. ${BASIS_LABEL[g.basis]}.${chip ? ` Country ${g.country}, ${RATING_WORD[d.rating]}.${d.why ? ` ${d.why}` : ''}` : ''}${d.caption ? ` ${d.caption}.` : ''} Press Enter for details.`}
      onClick={() => d.open(g.id)}
      onKeyDown={(e) => {
        if (e.key === 'Enter' || e.key === ' ') { e.preventDefault(); d.open(g.id) } else if (e.key.startsWith('Arrow')) { e.preventDefault(); d.move(g.id, e.key) }
      }}
    >
      <Handle type="target" position={Position.Left} id="l" isConnectable={false} />
      <Handle type="source" position={Position.Right} id="r" isConnectable={false} />
      <Handle type="target" position={Position.Right} id="rt" isConnectable={false} style={{ top: '50%' }} />
      <div className="gn-top"><span className="gn-glyph" aria-hidden="true">{GLYPH[g.kind]}</span><span className="gn-name">{g.name}</span></div>
      <div className="gn-sub"><span>{KIND_LABEL[g.kind]} · {BASIS_LABEL[g.basis]}{d.simulated ? ' · Simulated' : ''}</span></div>
      {g.kind === 'site' && g.ref && <div className="gn-sub"><SiteHazardBadge siteId={g.ref} /></div>}
      <div className="gn-cap">
        {chip && <span className={`gn-chip chip-${d.rating}`} data-testid="country-chip" title={d.why ?? undefined}>{chip}</span>}
        {d.caption && <span className="gn-text">{d.caption}</span>}
      </div>
      {d.badge && <div className={`gn-badge-row${d.simulated ? ' sim' : ''}`} data-testid="node-badge" title={d.badge}>{d.badge}</div>}
    </div>
  )
}

/** A registry match runs from a producer site to a supplier across the country band: along the gaps between rows, never through a box. */
export function LaneEdge({ id, sourceX, sourceY, targetX, targetY, markerEnd, style, data, label }: EdgeProps) {
  const d = data as { lane1: number; lane2: number; gapY: number } | undefined
  const path = d ? `M ${sourceX},${sourceY} H ${d.lane1} V ${d.gapY} H ${d.lane2} V ${targetY} H ${targetX}` : `M ${sourceX},${sourceY} L ${targetX},${targetY}`
  return (
    <>
      <path id={id} className="react-flow__edge-path" d={path} style={style} markerEnd={markerEnd} fill="none" />
      {label && d && <text x={d.lane1 + 4} y={d.gapY - 4} className="edge-label">{label}</text>}
    </>
  )
}

/** A trade corridor joins two countries in the same column: it bows out into the gap on the right, clear of the boxes. */
export function ArcEdge({ id, sourceX, sourceY, targetX, targetY, markerEnd, style, label }: EdgeProps) {
  const bow = 14 + Math.min(34, Math.abs(targetY - sourceY) * 0.1)
  const path = `M ${sourceX},${sourceY} C ${sourceX + bow},${sourceY} ${targetX + bow},${targetY} ${targetX},${targetY}`
  return (
    <>
      <path id={id} className="react-flow__edge-path" d={path} style={style} markerEnd={markerEnd} fill="none" />
      {label && <text x={Math.max(sourceX, targetX) + bow * 0.75 + 3} y={(sourceY + targetY) / 2} className="edge-label edge-label-hover" data-testid="corridor-label">{label}</text>}
    </>
  )
}

export const nodeTypes = { gnode: GNodeView }
export const edgeTypes = { lane: LaneEdge, arc: ArcEdge }
