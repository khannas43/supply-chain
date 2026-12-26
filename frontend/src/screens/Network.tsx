import { Fold } from '../components/Fold'
import { useCallback, useEffect, useMemo, useRef, useState } from 'react'
import { useC09 } from '../data/credibl/c09'
import { Background, Controls, MarkerType, MiniMap, ReactFlow, ReactFlowProvider, useReactFlow, type Edge as FlowEdge, type Node as FlowNode } from '@xyflow/react'
import '@xyflow/react/dist/style.css'
import { useResolvedTheme } from '../theme'
import { DataTable } from '../components/DataTable'
import { DataStrip } from '../components/DataStrip'
import { creditLines } from '../data/credibl/store'
import { productIdsIn } from '../data/products'
import { PageHead } from '../components/ui'
import { useScopeKey } from '../components/ScopeSync'
import { edgeTypes, nodeTypes, type NodeData } from '../components/netflow'
import { NetworkPanel, type Pick } from '../components/NetworkPanel'
import { NetworkWhatIf } from '../components/NetworkWhatIf'
import { useAuth } from '../auth/AuthContext'
import { badgeText, simulate, type Sim } from '../prototype/exposure'
import { isWatchedBy, unwatch, useWatch, watch } from '../prototype/watch'
import { ruleFor } from '../prototype/licence'
import { useC07Numbers } from '../prototype/c07'
import { SUPPLIERS, fmtDate } from '../prototype/data'
import { countryWhy } from '../prototype/why'
import { RISK_INDICATORS, riskFor } from '../data/credibl/risk'
import { useMaster } from '../prototype/master'
import { NETWORK_LABEL } from '../prototype/network'
import {
  BASIS_LABEL, COL_W, KIND_LABEL, LAYERS, LAYER_OF, LINK_LABEL, NODE_W, ROW_H, TIER_NAME, buildGraph, chinaView, defaultView, layout, linksCsv, nodeRating, pathOf, riskView, shownView, singleSourceView,
  type GLink, type GNode, type Graph, type Layer, type NodeKind, type PresetResult, type ViewState,
} from '../prototype/netgraph'
import { partnerIndex, usePartners } from '../data/credibl/trade'

// Supply network (screen 20), the explorer. Every role may view it (Annex E). Everything invented is labelled Representative; real producer sites, owners, countries and
// trade corridors come from the Credibl samples and carry their own source, date and licence. A link the licence does not allow is not drawn, named or counted.
// "Same country" links are context only: they never say who supplies whom or who owns what.
const STORE = 'proto.netview.v1.'
const loadView = (scope: string): ViewState => {
  const d = defaultView()
  try {
    const v = JSON.parse(localStorage.getItem(STORE + scope) ?? 'null') as Partial<ViewState> | null
    if (v && typeof v === 'object') return { ...d, ...v, depth: d.depth, whole: d.whole, layers: { ...d.layers, ...(v.layers ?? {}) }, tiers: { ...d.tiers, ...(v.tiers ?? {}) } }
  } catch { /* none */ }
  return d
}
const reducedMotion = () => typeof window !== 'undefined' && window.matchMedia?.('(prefers-reduced-motion: reduce)').matches
const asOfText = (s: string | null) => (s == null ? 'Not supplied' : /^\d{4}-\d{2}-\d{2}$/.test(s) ? fmtDate(s) : s)

export function Network() {
  useC09() // C-09 loads after first paint; this screen follows it
  return <ReactFlowProvider><NetworkInner /></ReactFlowProvider>
}

function NetworkInner() {
  const scope = useScopeKey()
  const theme = useResolvedTheme()
  // the minimap draws on a canvas, so it reads its colours from the tokens whenever the theme changes
  const [miniReal, miniOther, miniMask] = useMemo(() => { const c = getComputedStyle(document.documentElement); return ['--basis-real', '--basis-other', '--scrim'].map((n) => c.getPropertyValue(n).trim()) }, [theme])
  const master = useMaster()
  const [wantTrade, setWantTrade] = useState(false) // corridors need the partner lists, which are fetched only when the layer is on
  const tradeLoaded = usePartners(wantTrade ? [...new Set(partnerIndex().map((r) => r.country))] : [])
  const graph = useMemo<Graph>(() => buildGraph(), [master, tradeLoaded]) // eslint-disable-line react-hooks/exhaustive-deps
  const [view, setViewRaw] = useState<ViewState>(() => loadView(scope))
  const [loadedFor, setLoadedFor] = useState(scope)
  // another person on the same tab has their own saved view
  if (loadedFor !== scope) { setLoadedFor(scope); setViewRaw(loadView(scope)) }
  const setView = useCallback((fn: (v: ViewState) => ViewState) => {
    setViewRaw((v) => { const n = fn(v); try { localStorage.setItem(STORE + scope, JSON.stringify(n)) } catch { /* ignore */ } return n })
  }, [scope])
  // a supplier the master no longer holds cannot be the centre
  const supplierOk = SUPPLIERS.some((s) => s.id === view.supplier)
  const v: ViewState = useMemo(() => {
    const capParam = Number(new URLSearchParams(window.location.search).get('cap'))
    const cap = Number.isFinite(capParam) && capParam >= 5 ? Math.min(capParam, view.cap) : view.cap
    return { ...view, supplier: supplierOk ? view.supplier : SUPPLIERS[0]?.id ?? 'B', cap }
  }, [view, supplierOk])
  const shown = useMemo(() => shownView(graph, v), [graph, v])
  useEffect(() => { if (v.layers.corridors && v.layers.countries) setWantTrade(true) }, [v.layers.corridors, v.layers.countries])
  const [picked, setPicked] = useState<Pick | null>(null)
  const numbers = useC07Numbers()
  const panelRef = useRef<HTMLElement>(null)
  const opener = useRef<string | null>(null)
  const [query, setQuery] = useState('')
  const [sim, setSim] = useState<Sim | null>(null)
  const { user, can } = useAuth()
  useWatch() // the Watch button follows the watchlist
  const [focus, setFocus] = useState<{ id: string; mode: 'path' | 'producer' } | null>(null)
  const rf = useReactFlow()
  const wrap = useRef<HTMLDivElement>(null)

  const open = useCallback((id: string) => { opener.current = id; setPicked({ type: 'node', id }) }, [])
  // the panel takes focus when it opens, and gives it back to the box that opened it when it closes (Esc)
  const pickKey = picked ? `${picked.type}:${picked.id}` : ''
  useEffect(() => { if (pickKey) panelRef.current?.focus({ preventScroll: true }) }, [pickKey])
  // the canvas gets narrower when the panel is open: bring the picture back into frame
  const panelOpen = !!picked
  useEffect(() => { const t = setTimeout(() => { void rf.fitView({ padding: 0.12, duration: reducedMotion() ? 0 : 200 }) }, 120); return () => clearTimeout(t) }, [panelOpen, rf])
  const close = useCallback(() => {
    setPicked(null)
    const id = opener.current
    if (id) setTimeout(() => (wrap.current?.querySelector(`[data-nid="${CSS.escape(id)}"]`) as HTMLElement | null)?.focus(), 30)
  }, [])

  // the ready-made view in force, and the path in focus
  const preset: PresetResult | null = useMemo(() => (v.preset === 'china' ? chinaView(graph) : v.preset === 'single' ? singleSourceView(graph) : v.preset === 'risk' ? riskView(graph, numbers) : null), [v.preset, graph, numbers])
  const path = useMemo(() => {
    if (!focus) return null
    const p = pathOf(graph, focus.id)
    const set = new Set<string>([focus.id, ...(focus.mode === 'producer' ? p.up : [...p.up, ...p.down])])
    return { set, producers: [...p.up].filter((id) => graph.byId[id]?.kind === 'site' || graph.byId[id]?.kind === 'owner') }
  }, [focus, graph])
  // the simulated event preview: the same rows Risk event records (prototype/exposure.ts), never saved
  const suppliersFor = useCallback((n: GNode): GNode[] => (n.kind === 'supplier' ? [n] : n.kind === 'country' ? graph.nodes.filter((x) => x.kind === 'supplier' && x.country === n.ref) : []), [graph])
  const simResult = useMemo(() => {
    const n = sim ? graph.byId[sim.id] : null
    return sim && n ? simulate(suppliersFor(n).map((x) => x.ref!), sim.severity, sim.months) : null
  }, [sim, graph, suppliersFor])
  const exposure: Record<string, { state: string; badge: string }> = useMemo(() => {
    const m: Record<string, { state: string; badge: string }> = {}
    if (!sim || !simResult) return m
    for (const [id, t] of Object.entries(simResult.plants)) m[`plant:${id}`] = { state: t.exposureT == null ? 'incomplete' : 'hit', badge: badgeText(t) }
    for (const [id, t] of Object.entries(simResult.products)) m[`prod:${id}`] = { state: t.exposureT == null ? 'incomplete' : 'hit', badge: badgeText(t) }
    const here = graph.byId[sim.id]
    if (here) for (const x of [here, ...suppliersFor(here)]) m[x.id] = { state: 'hit', badge: `Event here: ${sim.severity}% for ${sim.months} month${sim.months === 1 ? '' : 's'}` }
    return m
  }, [sim, simResult, graph, suppliersFor])
  const q = query.trim().toLowerCase()
  const matches = useMemo(() => (q ? graph.nodes.filter((n) => n.name.toLowerCase().includes(q) || (n.country ?? '').toLowerCase() === q) : []), [q, graph])
  const maxMetric = useMemo(() => {
    const pick = (n: GNode) => (v.sizeBy === 'share' ? n.shareOfSupply : v.sizeBy === 'volume' ? n.contractVolumeT : null)
    return Math.max(0, ...graph.nodes.map((n) => pick(n) ?? 0))
  }, [graph, v.sizeBy])
  const metricOf = useCallback((n: GNode): number | null => (v.sizeBy === 'share' ? n.shareOfSupply : v.sizeBy === 'volume' ? n.contractVolumeT : null), [v.sizeBy])
  const hasMetric = (n: GNode) => (v.sizeBy === 'share' ? n.kind !== 'owner' && n.kind !== 'site' : v.sizeBy === 'volume' ? n.kind === 'supplier' || n.kind === 'plant' || n.kind === 'product' : false)
  const stepOf = useCallback((n: GNode) => { const m = metricOf(n); return m == null || maxMetric <= 0 ? 0 : m / maxMetric > 0.5 ? 3 : m / maxMetric > 0.2 ? 2 : m / maxMetric > 0.05 ? 1 : 0 }, [metricOf, maxMetric])
  const lay = useMemo(() => layout(shown.nodes, shown.links, stepOf, (n) => (exposure[n.id] || preset?.badges[n.id] ? 16 : 0)), [shown, stepOf, exposure, preset])
  const move = useCallback((id: string, key: string) => {
    // arrow keys: right and left follow the links to the next and previous tier; up and down step through the same tier
    const here = lay.placed[id]; if (!here) return
    const sameCol = shown.nodes.filter((n) => lay.placed[n.id]?.col === here.col).sort((a, b) => lay.placed[a.id].y - lay.placed[b.id].y)
    let target: string | undefined
    if (key === 'ArrowDown') target = sameCol[sameCol.findIndex((n) => n.id === id) + 1]?.id
    else if (key === 'ArrowUp') target = sameCol[sameCol.findIndex((n) => n.id === id) - 1]?.id
    else {
      const dir = key === 'ArrowRight' ? 1 : -1
      const cands = shown.links.filter((l) => l.kind !== 'corridor').flatMap((l) => [l.from === id ? l.to : l.to === id ? l.from : null]).filter((x): x is string => !!x)
        .filter((x) => lay.placed[x] && Math.sign(lay.placed[x].col - here.col) === dir).sort((a, b) => lay.placed[a].y - lay.placed[b].y)
      target = cands[0]
    }
    if (target) (wrap.current?.querySelector(`[data-nid="${CSS.escape(target)}"]`) as HTMLElement | null)?.focus()
  }, [lay, shown])
  const dimming = !!(q || path || preset || sim)
  const lit = useCallback((id: string) => (q ? matches.some((m) => m.id === id) : true) && (path ? path.set.has(id) : true) && (preset ? preset.highlight.has(id) : true) && (sim ? !!exposure[id] : true), [q, matches, path, preset, sim, exposure])

  const { nodes, edges } = useMemo(() => {
    const ordered = [...shown.nodes].sort((a, b) => lay.placed[a.id].col - lay.placed[b.id].col || lay.placed[a.id].y - lay.placed[b.id].y)
    const ns: FlowNode[] = ordered.map((g) => {
      const p = lay.placed[g.id]
      const rating = nodeRating(g)
      const m = metricOf(g)
      const caption = !hasMetric(g) ? null : m == null ? 'Not supplied' : v.sizeBy === 'share' ? `share ${m < 10 ? m.toFixed(1) : Math.round(m)}%` : `${m.toLocaleString('en-GB')} t a year`
      const colour = v.colourBy === 'rating' ? (g.country && g.kind !== 'owner' && g.kind !== 'product' ? rating : 'none') : v.colourBy === 'basis' ? g.basis : (exposure[g.id]?.state ?? 'none')
      const chipWhy = g.country && g.kind !== 'country'
        ? (() => { const row = riskFor(g.country); return row ? countryWhy(row.cells.map((cl, i) => ({ label: RISK_INDICATORS[i].label, band: cl.band })), row.raw, row.withData, row.applicable) : 'No C-07 sample for this country' })()
        : null
      const data: NodeData = {
        g, rating, why: chipWhy, caption, badge: exposure[g.id]?.badge ?? preset?.badges[g.id] ?? null, simulated: !!exposure[g.id], dim: dimming && !lit(g.id), match: !!q && matches.some((x) => x.id === g.id),
        selected: picked?.type === 'node' && picked.id === g.id, onPath: !!path && path.set.has(g.id), sizeStep: stepOf(g), colour, open, move,
      }
      return { id: g.id, type: 'gnode', position: { x: p.x, y: p.y }, data, draggable: false, selectable: false, focusable: false, width: p.w, height: p.h }
    })
    const countryCol = Object.values(lay.placed).filter((p) => shown.nodes.find((n) => n.id === p.id)?.kind === 'country')
    const boundaries = countryCol.length ? [...countryCol.map((p) => p.y + p.h / 2 - ROW_H / 2), countryCol.reduce((m, p) => Math.max(m, p.y + p.h / 2 + ROW_H / 2), 0)] : []
    const es: FlowEdge[] = shown.links.map((l: GLink) => {
      const a = lay.placed[l.from]; const b = lay.placed[l.to]
      const leftToRight = a.x <= b.x
      const [src, dst] = leftToRight ? [l.from, l.to] : [l.to, l.from]
      const sp = lay.placed[src]; const dp = lay.placed[dst]
      const base: Partial<FlowEdge> = {
        id: l.id, source: src, target: dst, sourceHandle: 'r', targetHandle: 'l', className: `net-edge net-edge-${l.basis} link-${l.kind}`,
        ariaLabel: `${graph.byId[l.from].name} ${LINK_LABEL[l.kind]} ${graph.byId[l.to].name}. ${BASIS_LABEL[l.basis]}.`,
        markerEnd: l.kind === 'located' ? undefined : { type: MarkerType.ArrowClosed },
        style: l.inferred ? { strokeDasharray: '6 4' } : l.kind === 'located' ? { strokeDasharray: '2 4' } : l.kind === 'corridor' ? { strokeDasharray: '8 3 2 3' } : undefined,
        label: l.inferred ? 'Inferred' : l.kind === 'corridor' ? 'derived' : undefined,
      }
      if (dimming && !(lit(l.from) && lit(l.to))) base.className += ' dim'
      if (picked?.type === 'link' && picked.id === l.id) base.className += ' picked'
      if (l.kind === 'corridor') return { ...base, type: 'arc', sourceHandle: 'r', targetHandle: 'rt', source: l.from, target: l.to } as FlowEdge
      // a registry match crosses the country band: along the gaps between its rows
      const crosses = l.kind === 'registry' && boundaries.length > 0 && countryCol.some((c) => c.x > sp.x && c.x < dp.x)
      if (crosses) {
        const cy = dp.y + dp.h / 2
        const gapY = boundaries.reduce((best, y) => (Math.abs(y - cy) < Math.abs(best - cy) ? y : best), boundaries[0])
        const cx = countryCol[0].x
        return { ...base, type: 'lane', data: { lane1: cx - (COL_W - NODE_W) / 2, lane2: cx + NODE_W + (COL_W - NODE_W) / 2, gapY }, label: 'registry match' } as FlowEdge
      }
      return base as FlowEdge
    })
    return { nodes: ns, edges: es }
  }, [shown, lay, graph, picked, open, move, v.colourBy, v.sizeBy, preset, path, q, matches, dimming, lit, metricOf, stepOf, exposure]) // eslint-disable-line react-hooks/exhaustive-deps

  // fit the view whenever the set of boxes changes
  const sig = shown.nodes.map((n) => n.id).join('|')
  useEffect(() => { const t = setTimeout(() => { void rf.fitView({ padding: 0.12, duration: reducedMotion() ? 0 : 250 }) }, 60); return () => clearTimeout(t) }, [sig, rf])

  // a ready-made view or a focus brings what it lights up into frame
  const lightKey = `${v.preset}|${focus?.id ?? ''}|${focus?.mode ?? ''}`
  useEffect(() => {
    const ids = preset ? [...preset.highlight] : path ? [...path.set] : []
    if (!ids.length) return
    const t = setTimeout(() => { const on = ids.filter((id) => shown.nodes.some((n) => n.id === id)); if (on.length) void rf.fitView({ nodes: on.map((id) => ({ id })), padding: 0.15, maxZoom: 1, duration: reducedMotion() ? 0 : 250 }) }, 180)
    return () => clearTimeout(t)
  }, [lightKey]) // eslint-disable-line react-hooks/exhaustive-deps
  // a preview that reaches boxes outside the bounded view brings the whole network in
  const reaches = Object.keys(exposure).some((id) => !shown.nodes.some((n) => n.id === id))
  useEffect(() => { if (sim && reaches && !v.whole) setView((x) => ({ ...x, whole: true, layers: { ...x.layers, suppliers: true, plants: true } })) }, [sim, reaches]) // eslint-disable-line react-hooks/exhaustive-deps
  const setLayer = (l: Layer, on: boolean) => setView((x) => ({ ...x, layers: { ...x.layers, [l]: on, ...(l === 'corridors' && on ? { countries: true } : {}), ...(l === 'countries' && !on ? { corridors: false } : {}) } }))
  const choose = (id: string) => {
    const n = graph.byId[id]; if (!n) return
    // a box outside the bounded view brings the whole network in, with its layer and tier on and the filters off
    if (!shown.nodes.some((x) => x.id === id)) setView((x) => ({ ...x, whole: true, layers: { ...x.layers, [LAYER_OF[n.kind]]: true }, tiers: { ...x.tiers, [n.kind]: true }, country: '', rating: '', basis: '' }))
    opener.current = id; setPicked({ type: 'node', id }); setQuery('')
    setTimeout(() => void rf.fitView({ nodes: [{ id }], padding: 0.7, maxZoom: 1, duration: reducedMotion() ? 0 : 250 }), 160)
  }
  const setPreset = (p: ViewState['preset']) => { setFocus(null); setView((x) => ({ ...x, preset: x.preset === p ? '' : p, whole: p && x.preset !== p ? true : x.whole })) }
  const pickNode = picked?.type === 'node' ? graph.byId[picked.id] ?? null : null
  const countries = useMemo(() => graph.nodes.filter((n) => n.kind === 'country').sort((a, b) => a.name.localeCompare(b.name)), [graph])
  // the export goes through the same licence rule as every other export (prototype/licence.ts). A link of ours that is invented carries no third-party licence;
  // a real one is checked against its licence text.
  const csvOut = useMemo(() => linksCsv(graph, shown.links, (l) => l.representative || l.kind === 'located' || ruleFor(l.licence).exportable, (l) => !!exposure[l.from] && !!exposure[l.to], (l) => (l.representative ? '' : creditLines(productIdsIn(l.source)).join(' | '))), [graph, shown.links, exposure])
  const downloadCsv = () => {
    const url = URL.createObjectURL(new Blob([csvOut.csv], { type: 'text/csv' }))
    const a = document.createElement('a'); a.href = url; a.download = `supply-network-links${sim ? '-simulated-preview' : ''}.csv`; a.click(); setTimeout(() => URL.revokeObjectURL(url), 1000)
  }
  const reset = () => { setFocus(null); setQuery(''); setSim(null); setView(() => defaultView()); setPicked(null); setTimeout(() => { void rf.fitView({ padding: 0.12, duration: reducedMotion() ? 0 : 250 }) }, 80) }
  const noRegistry = !shown.links.some((l) => l.kind === 'registry') && !graph.links.some((l) => l.kind === 'registry')
  const nameOf = (id: string) => graph.byId[id]?.name ?? id
  const picklink = picked?.type === 'link' ? graph.links.find((l) => l.id === picked.id) ?? null : null

  return (
    <div className="page">
      <PageHead title="Supply network">
        The selected supplier and what surrounds it: the plants it supplies, the products they make, the country it is in and the real producer sites in that country. Click a box or a line to see its source, date and licence.
      </PageHead>
      <DataStrip credibl={['C-05', 'C-03', 'C-07', 'C-09']} representative={['suppliers', 'plants', 'products', 'supply links']}>Suppliers, plants, products and every supply link are invented for the pilot. Producer sites, owners, countries and trade corridors come from Credibl and say so.</DataStrip><div className="row"><span className="badge b-sim" data-testid="network-label">{NETWORK_LABEL}</span></div>

      <section className="card">
        <div className="row" style={{ alignItems: 'flex-end', flexWrap: 'wrap' }}>
          <div className="field"><label htmlFor="net-sup">Supplier at the centre</label>
            <select id="net-sup" value={v.supplier} onChange={(e) => { setView((x) => ({ ...x, supplier: e.target.value })); setPicked(null) }}>{SUPPLIERS.map((s) => <option key={s.id} value={s.id}>{s.name} ({s.country})</option>)}</select></div>
          <fieldset className="field net-fs" aria-label="Depth"><legend>Depth</legend>
            {[1, 2, 3].map((d) => <label key={d} className="row" style={{ gap: 4 }}><input type="radio" name="net-depth" disabled={v.whole} checked={v.depth === d} onChange={() => setView((x) => ({ ...x, depth: d as 1 | 2 | 3 }))} /> {d}</label>)}
          </fieldset>
          <label className="row" style={{ gap: 6 }}><input type="checkbox" id="net-whole" checked={v.whole} onChange={(e) => setView((x) => ({ ...x, whole: e.target.checked }))} /> Show whole network</label>
          <button type="button" className="btn" onClick={() => void rf.fitView({ padding: 0.12, duration: reducedMotion() ? 0 : 250 })}>Fit view</button>
          <button type="button" className="btn" onClick={reset}>Reset view</button>
        </div>
        <fieldset className="row net-fs" aria-label="Layers" style={{ gap: 14, flexWrap: 'wrap', marginTop: 8 }}><legend className="small muted">Layers</legend>
          {LAYERS.map((l) => (
            <label key={l.id} className="row" style={{ gap: 6 }}>
              <input type="checkbox" data-layer={l.id} checked={l.id === 'corridors' ? v.layers.corridors && v.layers.countries : v.layers[l.id]} onChange={(e) => setLayer(l.id, e.target.checked)} /> {l.label}
            </label>
          ))}
        </fieldset>
        <div className="row" style={{ alignItems: 'flex-end', flexWrap: 'wrap', marginTop: 8 }}>
          <div className="field"><label htmlFor="net-colour">Colour by</label>
            <select id="net-colour" value={v.colourBy} onChange={(e) => setView((x) => ({ ...x, colourBy: e.target.value as ViewState['colourBy'] }))}>
              <option value="rating">Country risk rating</option><option value="basis">Basis (real, representative)</option><option value="exposure">Exposure after an event</option></select></div>
          <div className="field"><label htmlFor="net-size">Size by</label>
            <select id="net-size" value={v.sizeBy} onChange={(e) => setView((x) => ({ ...x, sizeBy: e.target.value as ViewState['sizeBy'] }))}>
              <option value="share">Share of supply</option><option value="volume">Contract volume</option><option value="none">Same size</option></select></div>
          <div className="field" style={{ position: 'relative' }}><label htmlFor="net-search">Search</label>
            <input id="net-search" type="search" value={query} placeholder="Supplier, plant, product or site" autoComplete="off" onChange={(e) => setQuery(e.target.value)}
              onKeyDown={(e) => { if (e.key === 'Enter' && matches[0]) choose(matches[0].id); if (e.key === 'Escape') setQuery('') }} style={{ width: 240 }} />
          </div>
          <div className="row" role="group" aria-label="Ready-made views" style={{ gap: 6 }}>
            <button type="button" className="btn" data-testid="preset-china" aria-pressed={v.preset === 'china'} onClick={() => setPreset('china')}>Exposure to China</button>
            <button type="button" className="btn" data-testid="preset-single" aria-pressed={v.preset === 'single'} onClick={() => setPreset('single')}>Single-source products</button>
            <button type="button" className="btn" data-testid="preset-risk" aria-pressed={v.preset === 'risk'} onClick={() => setPreset('risk')}>Highest-risk country</button>
          </div>
        </div>
        {q && (
          <div className="small" data-testid="search-results" role="status" style={{ marginTop: 4 }}>
            {matches.length === 0 ? <span className="muted">No supplier, plant, product, site, owner or country matches “{query}”.</span>
              : <><span className="muted">{matches.length} match{matches.length === 1 ? '' : 'es'}: </span>{matches.slice(0, 8).map((m) => <button key={m.id} type="button" className="linklike" data-testid={`match-${m.id}`} onClick={() => choose(m.id)}>{m.name} <span className="muted">({KIND_LABEL[m.kind]})</span></button>)}{matches.length > 8 && <span className="muted"> and {matches.length - 8} more</span>}</>}
          </div>
        )}
        <details className="net-filters" style={{ marginTop: 6 }}>
          <summary>Filters{(v.country || v.rating || v.basis || Object.values(v.tiers).some((x) => !x)) ? ' (on)' : ''}</summary>
          <div className="row" style={{ alignItems: 'flex-end', flexWrap: 'wrap', gap: 12, marginTop: 6 }}>
            <fieldset className="net-fs" aria-label="Tier"><legend className="small muted">Tier</legend>
              {(Object.keys(TIER_NAME) as NodeKind[]).map((k) => <label key={k} className="row" style={{ gap: 4 }}><input type="checkbox" data-tier={k} checked={v.tiers[k]} onChange={(e) => setView((x) => ({ ...x, tiers: { ...x.tiers, [k]: e.target.checked } }))} /> {TIER_NAME[k]}</label>)}
            </fieldset>
            <div className="field"><label htmlFor="net-f-country">Country</label>
              <select id="net-f-country" value={v.country} onChange={(e) => setView((x) => ({ ...x, country: e.target.value }))}><option value="">All</option>{countries.map((c) => <option key={c.id} value={c.ref!}>{c.name}</option>)}</select></div>
            <div className="field"><label htmlFor="net-f-rating">Rating</label>
              <select id="net-f-rating" value={v.rating} onChange={(e) => setView((x) => ({ ...x, rating: e.target.value }))}><option value="">All</option><option value="green">Green</option><option value="amber">Amber</option><option value="red">Red</option><option value="insufficient">Insufficient data</option><option value="unknown">No rating</option></select></div>
            <div className="field"><label htmlFor="net-f-basis">Basis</label>
              <select id="net-f-basis" value={v.basis} onChange={(e) => setView((x) => ({ ...x, basis: e.target.value }))}><option value="">All</option><option value="real">Sample</option><option value="representative">Representative</option><option value="inferred">Ends of an inferred link</option></select></div>
          </div>
        </details>
        {preset && (
          <div className="notice info" role="note" data-testid="preset-note" style={{ marginTop: 8 }}>
            <div className="row" style={{ justifyContent: 'space-between' }}><strong>{preset.title}</strong><button type="button" className="btn" onClick={() => setPreset(v.preset)}>Clear view</button></div>
            <p className="small" style={{ margin: '4px 0' }}>{preset.explain}</p>
            {preset.rows.length === 0 ? <p className="small" style={{ margin: 0 }}>Nothing in this network matches.</p> : <ul className="small" style={{ margin: 0, paddingLeft: 18 }}>{preset.rows.slice(0, 5).map((r) => <li key={r.label}><strong>{r.label}</strong>: {r.text}</li>)}{preset.rows.length > 5 && <li className="muted">and {preset.rows.length - 5} more, lower down the same ranking</li>}</ul>}
          </div>
        )}
        {focus && (
          <div className="notice info" role="note" data-testid="focus-note" style={{ marginTop: 8 }}>
            <div className="row" style={{ justifyContent: 'space-between' }}>
              <span>{focus.mode === 'producer'
                ? (path && path.producers.length ? `Path from ${path.producers.length} producer record${path.producers.length === 1 ? '' : 's'} to ${graph.byId[focus.id]?.name}, over registry matches and supply links.`
                  : `No producer is linked to ${graph.byId[focus.id]?.name}: no supplier on its path has a genuine registry match. The real producer sites meet the suppliers only through a shared country, which is context and not a supply relationship.`)
                : `Focus on ${graph.byId[focus.id]?.name}: everything upstream and downstream of it over supply relationships (owns, registry match, supplies, makes). Same-country links are not followed.`}</span>
              <button type="button" className="btn" onClick={() => setFocus(null)}>Clear focus</button>
            </div>
          </div>
        )}
        <p className="muted small" style={{ margin: '6px 0' }} data-testid="network-bounds">
          Showing {shown.nodes.length} of {graph.nodes.length} boxes{v.whole ? ' (whole network)' : ` within ${v.depth} step${v.depth === 1 ? '' : 's'} of the chosen supplier`}
          {shown.capped ? `, capped at ${v.cap}: ${shown.totalNodes - shown.nodes.length} nearest-last boxes left out` : ''}. The pilot has no network service: this page holds the whole pilot network in your browser and shows a bounded part of it. The build will fetch the network from the server in pages, with a limit on depth and size.
        </p>
        <a className="skip" href="#network-links" style={{ fontSize: 12 }}>Skip the picture and go to the table of links</a>
        <div className="net-stage">
        <div ref={wrap} className="net-canvas" data-testid="network-canvas" onKeyDown={(e) => { if (e.key === 'Escape') close() }}>
          <ReactFlow
            nodes={nodes} edges={edges} nodeTypes={nodeTypes} edgeTypes={edgeTypes} fitView minZoom={0.15} maxZoom={1.6} nodesDraggable={false} nodesConnectable={false} nodesFocusable={false} edgesFocusable={false}
            colorMode={theme} elementsSelectable={false} onEdgeClick={(_, e) => setPicked({ type: 'link', id: e.id })} onPaneClick={() => setPicked(null)} proOptions={{ hideAttribution: true }}
          >
            <Background /><Controls showInteractive={false} /><MiniMap pannable zoomable ariaLabel="Overview of the network" nodeColor={(n) => ((n.data as NodeData)?.g.basis === 'real' ? miniReal : miniOther)} maskColor={miniMask} />
          </ReactFlow>
        </div>
        {picked && graph.byId[picked.id] || picklink ? <NetworkPanel ref={panelRef} graph={graph} pick={picked!} numbers={numbers} onClose={close} onPick={(p) => { opener.current = p.type === 'node' ? p.id : null; setPicked(p) }}
          actions={pickNode ? (
            <>
            {pickNode.kind === 'supplier' && can('watch.edit') && pickNode.ref && (
              <div className="np-sec" data-testid="panel-watch"><h3>Watch</h3>
                {isWatchedBy(pickNode.ref, user.name)
                  ? <button type="button" className="btn" onClick={() => unwatch(pickNode.ref!, user.name)}>Stop watching this supplier</button>
                  : <button type="button" className="btn primary" onClick={() => watch(pickNode.ref!, user.name)}>Watch this supplier</button>}
                <p className="muted small" style={{ marginBottom: 0 }}>Watching follows changes to this supplier on the Watchlist. It is available to the Platform Admin, Risk Analyst and Procurement Manager.</p>
              </div>
            )}
            {(pickNode.kind === 'supplier' || pickNode.kind === 'country') && (
              <NetworkWhatIf node={pickNode} suppliers={suppliersFor(pickNode)} sim={sim} result={simResult} canRecord={can('event.run')}
                onStart={(x) => setSim({ id: pickNode.id, ...x })} onChange={(x) => setSim({ id: pickNode.id, ...x })} onClear={() => setSim(null)} />
            )}
            <div className="np-sec" data-testid="panel-explore"><h3>Explore</h3>
              <div className="row" style={{ flexWrap: 'wrap', gap: 8 }}>
                <button type="button" className="btn" aria-pressed={focus?.id === pickNode.id && focus.mode === 'path'} onClick={() => setFocus(focus?.id === pickNode.id && focus.mode === 'path' ? null : { id: pickNode.id, mode: 'path' })}>Focus on this path</button>
                {pickNode.kind === 'product' && <button type="button" className="btn" data-testid="show-producer-path" aria-pressed={focus?.id === pickNode.id && focus.mode === 'producer'} onClick={() => setFocus(focus?.id === pickNode.id && focus.mode === 'producer' ? null : { id: pickNode.id, mode: 'producer' })}>Show path from producer to product</button>}
              </div>
            </div>
            </>) : null} /> : null}
        </div>
        <ul className="net-legend small muted" aria-label="Legend">
          <li><span className="lg lg-solid" /> Supply or make link (Representative)</li>
          <li><span className="lg lg-dashed" /> Dashed, labelled “Inferred”: worked out, not licensed</li>
          <li><span className="lg lg-dotted" /> Dotted: same country, context only. Not a supply relationship</li>
          <li><span className="lg lg-dashdot" /> Dash-dot, “derived”: trade corridor (C-03, derived only). The word shows on hover or when the line is picked.</li>
          <li>◇ owner · ◆ producer site · ● country · ■ supplier · ▲ plant · ▣ product</li>
          <li data-testid="colour-key">Colour: {v.colourBy === 'rating' ? 'the rating of the country a box is in (green, amber, red, grey for no rating or insufficient data); it is also written on each chip' : v.colourBy === 'basis' ? 'basis: blue for a real sample record, grey for Representative; it is also written on each box' : 'exposure after a simulated event: red affected, amber incomplete, plain not affected, each written on the box as tonnes or Incomplete; choose a supplier or country and press Simulate event here'}</li>
          <li data-testid="size-key">Size: {v.sizeBy === 'share' ? 'share of supply (countries: C-02 production share, real; suppliers, plants, products: share of the invented contract volume)' : v.sizeBy === 'volume' ? 'contract volume or demand, tonnes a year (Representative)' : 'all the same size'}. A box with no figure is drawn smallest and says Not supplied.</li>
        </ul>
        {shown.hiddenNote && <div className="notice info" role="note" data-testid="hidden-links">Some links are not shown: not licensed</div>}
        {noRegistry && (
          <div className="notice info" role="note" data-testid="registry-gap">
            No candidate supplier has a genuine registry match, so nothing is linked across the gap between the real producer sites and the suppliers. They meet only through a shared country (context, not a supply relationship). Ownership is never invented for a candidate supplier.
          </div>
        )}
        <p className="muted small" style={{ marginBottom: 0 }} data-testid="licence-demo">
          Pilot demonstration of the licence mechanism: a few invented links are marked inferred (dashed) and a few are withheld as not licensed. Every invented link is Representative; none is a licensed source, and no real supply-link source is licensed yet.
        </p>
      </section>

      <Fold id="network-links" data-testid="network-links" domId="network-links">
        <header><h2 id="network-links-heading">Links shown</h2><span className="muted small" data-testid="link-count">{shown.links.length} link{shown.links.length === 1 ? '' : 's'}</span>
          <button type="button" className="btn" data-testid="csv" onClick={downloadCsv} disabled={shown.links.length === 0}>Download CSV</button></header>
        <p className="muted small" style={{ marginTop: 0 }}>The table is the accessible alternative to the picture. The CSV has these rows, with basis, source, as-of date, licence, confidence and a Representative and a Simulated flag on every row.{csvOut.withheld > 0 && <span data-testid="csv-withheld"> {csvOut.withheld} link{csvOut.withheld === 1 ? ' is' : 's are'} shown here but left out of the export: the licence does not allow export.</span>}</p>
        <div className="table-wrap"><DataTable noFilterBar>
          <thead><tr><th>From</th><th>To</th><th data-info="linkType" data-filter>Type</th><th data-info="basis">Basis</th><th data-info="sourceOf" data-filter>Source</th><th data-info="asOfDate">As of</th><th data-info="licence" data-filter>Licence</th><th data-info="linkConfidence" data-filter>Confidence</th></tr></thead>
          <tbody>{shown.links.map((l) => (
            <tr key={l.id} data-testid={`link-${l.id}`}>
              <td>{nameOf(l.from)}</td><td>{nameOf(l.to)}</td><td>{LINK_LABEL[l.kind]}</td>
              <td>{l.inferred ? <span className="badge b-warn">Inferred</span> : l.representative ? <span className="badge b-sim">Representative</span> : <span className="badge b-neutral">{BASIS_LABEL[l.basis]}</span>}</td>
              <td className="small">{l.source}</td><td className="small">{asOfText(l.asOf)}</td><td className="small">{l.licence}</td><td className="small">{l.confidence}</td>
            </tr>
          ))}</tbody>
        </DataTable></div>
        {shown.links.length === 0 && <div className="empty">No links in this view.</div>}
      </Fold>
      <p className="sr-only" aria-live="polite">{shown.nodes.length} boxes and {shown.links.length} links shown</p>
    </div>
  )
}

