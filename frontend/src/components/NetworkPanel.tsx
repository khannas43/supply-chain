import { forwardRef, type ReactNode } from 'react'
import { Link } from 'react-router-dom'
import { FigureLine } from './FigureLine'
import { OwnershipChain } from './OwnershipChain'
import { RiskTrend } from './RiskTrend'
import { chainOf } from '../data/credibl/registry'
import { RISK_INDICATORS, confidenceLine, riskFor } from '../data/credibl/risk'
import { WhyLine, countryWhy } from '../prototype/why'
import { reserveYearsFor } from '../data/credibl/supply'
import { COMTRADE_NOTE, countryName, dependencyFor, dependencyProductsFor, productLabel, useDependencies } from '../data/credibl/trade'
import { crediblWord } from '../data/credibl/store'
import { SUPPLIERS, CHINA_DEP, fmtDate, qualFor, ratingOf } from '../prototype/data'
import { DEMAND_T, EDGES, INVENTORY_T, PLANTS, PRODUCTS, VOLUME_T } from '../prototype/network'
import { BASIS_LABEL, KIND_LABEL, LINK_LABEL, NOT_SUPPLIED, type GLink, type GNode, type Graph } from '../prototype/netgraph'
import { QualBadge, RagBadge } from '../prototype/parts'

const asOfText = (s: string | null) => (s == null ? NOT_SUPPLIED : /^\d{4}-\d{2}-\d{2}$/.test(s) ? fmtDate(s) : s)
const t = (n: number | null) => (n == null ? <span className="muted">{NOT_SUPPLIED}</span> : `${n.toLocaleString('en-GB')} t`)

export type Pick = { type: 'node'; id: string } | { type: 'link'; id: string }

function Common({ x }: { x: { basis: GNode['basis']; source: string; asOf: string | null; licence: string; confidence: string; validity?: string; representative?: boolean; inferred?: boolean } }) {
  return (
    <dl className="kv" style={{ gridTemplateColumns: '110px 1fr' }}>
      <dt>Basis</dt><dd data-testid="panel-basis">
        {x.inferred ? <span className="badge b-warn">Inferred: not licensed</span> : x.basis === 'representative' ? <span className="badge b-sim">Representative</span> : <span className="badge b-neutral">{BASIS_LABEL[x.basis]}</span>}
      </dd>
      <dt>Source</dt><dd>{x.source}</dd>
      <dt>As of</dt><dd>{asOfText(x.asOf)}</dd>
      <dt>Licence</dt><dd>{x.licence}</dd>
      <dt>Confidence</dt><dd>{x.confidence}</dd>
      {x.validity != null && <><dt>Valid</dt><dd className="muted">{x.validity}</dd></>}
    </dl>
  )
}

function CountryRating({ code, numbers }: { code: string | null; numbers: boolean }) {
  const r = code ? riskFor(code) : null
  return (
    <div data-testid="panel-rating">
      {!code ? <span className="muted">Country not recorded</span>
        : !r ? <span className="muted">No C-07 sample for this country</span>
          : (
            <>
              <RagBadge rating={r.raw == null ? 'insufficient' : ratingOf(r.raw)} score={numbers ? r.raw : undefined} band={numbers ? undefined : r.band} />
              {confidenceLine(r) && <div className="muted small" data-testid="panel-confidence">{confidenceLine(r)}</div>}
              <WhyLine text={countryWhy(r.cells.map((cl, i) => ({ label: RISK_INDICATORS[i].label, band: cl.band })), r.raw, r.withData, r.applicable)} />
              <RiskTrend code={code} numbers={numbers} />
              <div className="muted small">{r.withData} of {r.applicable} indicators have data{r.state === 'insufficient_data' ? ' · insufficient data, as delivered' : ''}</div>
            </>
          )}
    </div>
  )
}

export interface PanelProps {
  graph: Graph
  pick: Pick
  numbers: boolean
  onClose: () => void
  onPick: (p: Pick) => void
  /** Actions that depend on who is signed in (watch, simulate): added by the screen. */
  actions?: ReactNode
}

export const NetworkPanel = forwardRef<HTMLElement, PanelProps>(function NetworkPanel({ graph, pick, numbers, onClose, onPick, actions }, ref) {
  const node = pick.type === 'node' ? graph.byId[pick.id] : null
  const link = pick.type === 'link' ? graph.links.find((l) => l.id === pick.id) ?? null : null
  const name = (id: string) => graph.byId[id]?.name ?? id
  const title = node ? node.name : link ? `${name(link.from)} ${LINK_LABEL[link.kind]} ${name(link.to)}` : 'Not found'
  return (
    <aside className="net-panel" ref={ref} tabIndex={-1} role="complementary" aria-label="Detail" data-testid="network-detail" onKeyDown={(e) => { if (e.key === 'Escape') { e.stopPropagation(); onClose() } }}>
      <header className="np-head">
        <div>
          <div className="muted small">{node ? KIND_LABEL[node.kind] : link ? `Link: ${LINK_LABEL[link.kind]}` : ''}</div>
          <h2 style={{ margin: 0 }} data-testid="panel-title">{title}</h2>
        </div>
        <button type="button" className="btn" onClick={onClose} aria-label="Close detail">Close</button>
      </header>
      <p className="muted small" style={{ margin: '2px 0 8px' }}>Esc closes this panel.</p>
      {node && <Common x={node} />}
      {link && <Common x={link} />}
      {node?.kind === 'supplier' && <SupplierBody node={node} graph={graph} numbers={numbers} onPick={onPick} />}
      {node?.kind === 'site' && node.registry && <OwnershipChain chain={chainOf(node.registry)} need={node.id} />}
      {node?.kind === 'owner' && <OwnerBody node={node} graph={graph} onPick={onPick} />}
      {node?.kind === 'country' && <CountryBody node={node} numbers={numbers} />}
      {node?.kind === 'plant' && <PlantBody node={node} graph={graph} />}
      {node?.kind === 'product' && <ProductBody node={node} graph={graph} />}
      {link && <LinkBody link={link} graph={graph} />}
      {actions}
    </aside>
  )
})

function SupplierBody({ node, graph, numbers, onPick }: { node: GNode; graph: Graph; numbers: boolean; onPick: (p: Pick) => void }) {
  const s = SUPPLIERS.find((x) => x.id === node.ref)
  const site = node.matchedSite ? graph.byId[node.matchedSite] : null
  return (
    <div className="np-sec">
      <h3>Supplier</h3>
      <dl className="kv" style={{ gridTemplateColumns: '110px 1fr' }}>
        <dt>Country</dt><dd>{s?.country ?? <span className="muted">Not recorded</span>}{node.country ? ` (${node.country})` : ''}</dd>
        <dt>Country rating</dt><dd><CountryRating code={node.country} numbers={numbers} /></dd>
        <dt>Qualification</dt><dd>{s ? <QualBadge value={qualFor(s, 'APT')} /> : <span className="muted">Not supplied</span>} <span className="muted small">(APT)</span></dd>
        <dt>Registry</dt>
        <dd data-testid="panel-registry">
          {site
            ? <><span className="badge b-ok">Registry match (genuine)</span> <button type="button" className="linklike" onClick={() => onPick({ type: 'node', id: site.id })}>{site.name}</button> <span className="muted small">Same country and same name.</span></>
            : <><span className="badge b-neutral">No registry match</span> <span className="muted small">Ownership not available. It is never inferred for a candidate supplier.</span></>}
        </dd>
        <dt>Contract volume</dt><dd>{t(node.contractVolumeT)} <span className="muted small">a year, to the plants it supplies (Representative)</span></dd>
        <dt>Dependence on China</dt><dd>{node.ref && node.ref in CHINA_DEP ? `${Math.round(CHINA_DEP[node.ref] * 100)}%` : <span className="muted">{NOT_SUPPLIED}</span>} <span className="muted small">(Representative, as in the Stress test)</span></dd>
      </dl>
      {s?.note && <p className="muted small">{s.note}</p>}
      <div className="row np-links" style={{ flexWrap: 'wrap', gap: 8 }}>
        <Link className="btn" to={`/suppliers/${node.ref}`}>Supplier dashboard</Link>
        <Link className="btn" to="/comparison">Comparison</Link>
        <Link className="btn" to={`/risk-event?supplier=${node.ref}`}>Risk event</Link>
        <Link className="btn" to="/watchlist">Watchlist</Link>
      </div>
    </div>
  )
}

function OwnerBody({ node, graph, onPick }: { node: GNode; graph: Graph; onPick: (p: Pick) => void }) {
  const sites = graph.links.filter((l) => l.kind === 'owns' && l.from === node.id).map((l) => graph.byId[l.to])
  const o = node.owner
  return (
    <div className="np-sec">
      <h3>Owner (real registry record)</h3>
      <dl className="kv" style={{ gridTemplateColumns: '110px 1fr' }}>
        <dt>Credit</dt><dd data-testid="panel-attribution">{o?.source?.attribution ?? <span className="muted">Not given</span>}</dd>
        <dt>Display class</dt><dd>{o?.source?.display ?? <span className="muted">Not given</span>}</dd>
        <dt>Share held</dt><dd>{o?.share ? <FigureLine f={o.share} /> : <span className="muted">Not reported</span>}</dd>
        <dt>Owns</dt><dd>{sites.length ? sites.map((x) => <button key={x.id} type="button" className="linklike" onClick={() => onPick({ type: 'node', id: x.id })}>{x.name}</button>) : <span className="muted">No site in view</span>}</dd>
      </dl>
      <p className="muted small">No candidate supplier is shown as owned by this party: ownership is linked only through a genuine registry match.</p>
    </div>
  )
}

function CountryBody({ node, numbers }: { node: GNode; numbers: boolean }) {
  const code = node.ref!
  const ry = reserveYearsFor(code)
  useDependencies()
  const product = dependencyProductsFor(code)[0] ?? 'apt' // APT first, then the other products Credibl gives
  const dep = dependencyFor(code, product)
  return (
    <div className="np-sec">
      <h3>Country</h3>
      <dl className="kv" style={{ gridTemplateColumns: '130px 1fr' }}>
        <dt>Share of supply</dt><dd data-testid="panel-share">{node.shareFigure ? <FigureLine f={node.shareFigure} format={(n) => `${(n * 100).toFixed(1)}% of world mine production`} /> : <span className="muted">Not reported</span>}</dd>
        <dt>Reserves</dt><dd>{ry ? <FigureLine f={ry.reserves} /> : <span className="muted">Not reported</span>}</dd>
        <dt>Years of reserves</dt><dd>{ry ? <FigureLine f={ry.yearsLeft} /> : <span className="muted">Not reported</span>}</dd>
        <dt>Import dependency</dt><dd data-testid="panel-dependency">{dep ? <><FigureLine f={dep.source_share} /><div className="muted small">{productLabel(product)} imports, top source {dep.top_source ? countryName(dep.top_source) : 'not given'}</div></> : <span className="muted">{crediblWord('C-03') === 'Sample' ? 'Not in the C-03 sample (it covers only some importing countries)' : 'Credibl gives no C-03 import figure for this country'}</span>}</dd>
        <dt>Rating</dt><dd><CountryRating code={code} numbers={numbers} /></dd>
      </dl>
      <p className="muted small">{numbers ? '' : 'World Monitor scores (C-07) show as bands only (Credibl asks for this for now). '}Sample figures (C-02, C-03, C-07), each with its own source and date.</p>
    </div>
  )
}

function PlantBody({ node, graph }: { node: GNode; graph: Graph }) {
  const id = node.ref!
  const inbound = EDGES.filter((e) => e.kind === 'supplies' && e.to === id && e.basis !== 'unlicensed')
  const makes = graph.links.filter((l) => l.kind === 'makes' && l.from === node.id).map((l) => graph.byId[l.to].name)
  const plant = PLANTS.find((p) => p.id === id)
  return (
    <div className="np-sec">
      <h3>Plant <span className="badge b-sim">Representative</span></h3>
      <dl className="kv" style={{ gridTemplateColumns: '130px 1fr' }}>
        <dt>Country</dt><dd>{plant?.country ?? <span className="muted">Not recorded</span>}</dd>
        <dt>Stock held</dt><dd data-testid="panel-stock">{t(INVENTORY_T[id] ?? null)}</dd>
        <dt>Makes</dt><dd>{makes.join(', ') || <span className="muted">Nothing in view</span>}</dd>
        <dt>Supplied by</dt>
        <dd data-testid="panel-volumes">{inbound.length ? <ul style={{ margin: 0, paddingLeft: 16 }}>{inbound.map((e) => <li key={e.id}>{graph.byId[`sup:${e.from}`]?.name ?? e.from}: {t(VOLUME_T[e.id] ?? null)} a year{e.basis === 'inferred' ? ' (inferred link: no contract volume)' : ''}</li>)}</ul> : <span className="muted">No supplier linked</span>}</dd>
      </dl>
    </div>
  )
}

function ProductBody({ node, graph }: { node: GNode; graph: Graph }) {
  const id = node.ref!
  const plants = graph.links.filter((l) => l.kind === 'makes' && l.to === node.id).map((l) => graph.byId[l.from].name)
  const prod = PRODUCTS.find((p) => p.id === id)
  return (
    <div className="np-sec">
      <h3>Product <span className="badge b-sim">Representative</span></h3>
      <dl className="kv" style={{ gridTemplateColumns: '130px 1fr' }}>
        <dt>Demand</dt><dd data-testid="panel-demand">{t(DEMAND_T[id] ?? null)} <span className="muted small">a year</span></dd>
        <dt>Made at</dt><dd>{plants.join(', ') || <span className="muted">No plant linked</span>}</dd>
        <dt>Name</dt><dd>{prod?.name}</dd>
      </dl>
    </div>
  )
}

function LinkBody({ link, graph }: { link: GLink; graph: Graph }) {
  const f = link.figures
  return (
    <div className="np-sec">
      <h3>Link</h3>
      {link.representative && <p className="small" style={{ marginTop: 0 }}><span className="badge b-sim">Representative</span> Invented for the pilot. Not a licensed source.</p>}
      {link.kind === 'located' && <p className="small" data-testid="panel-context" style={{ marginTop: 0 }}>Same country, context only. It does not say who supplies whom or who owns what.</p>}
      {link.note && <p className="muted small">{link.note}</p>}
      {f && (
        <>
          <dl className="kv" style={{ gridTemplateColumns: '130px 1fr' }}>
            <dt>Tungsten (derived)</dt><dd><FigureLine f={f.tungstenT} /></dd>
            <dt>Share of imports</dt><dd><FigureLine f={f.share} /></dd>
          </dl>
          <p className="muted small" data-testid="panel-coverage">{graph.coverage}</p>
          <p className="muted small">{COMTRADE_NOTE}</p>
        </>
      )}
    </div>
  )
}
