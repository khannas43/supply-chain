import { Fold } from '../components/Fold'
import { InfoTip } from '../components/InfoTip'
import { Link } from 'react-router-dom'
import { useAuth } from '../auth/AuthContext'
import { DataTable } from '../components/DataTable'
import { PageHead, formatTime } from '../components/ui'
import { setActiveCommodity } from '../prototype/commodity'
import { DIMS } from '../prototype/data'
import { latest, type Pack } from '../prototype/packs'
import { DataStrip } from '../components/DataStrip'

// The overview of a commodity that has a published pack but no market data yet. Everything on it comes from the pack, which shows that
// adding a commodity is configuration, not development (PF-01, NFR-09).
export function CommodityBasic({ pack }: { pack: Pack }) {
  const { can } = useAuth()
  const v = latest(pack)!
  const c = v.content
  const dimLabel = (d: string) => DIMS.find((x) => x.id === d)?.label ?? d

  return (
    <div className="page">
      <PageHead title={`${pack.name.replace(' (proposed)', '')} overview`}>
        Built from the published commodity pack alone: forms, units, sources, risks and the rules that will score suppliers.
      </PageHead>
      <div className="row">
        <span className="badge b-neutral">{pack.level === 'basic' ? 'Basic pack' : 'Full pack'} v{v.v}</span>
        <span className="muted small">Published {formatTime(v.at)} by {v.by}.</span>
      </div>
      <DataStrip>No supplier or market data is connected for this commodity; the pack holds only its rules.</DataStrip>
      <div className="notice info" role="note">
        No market data is connected for this commodity yet, so there are no supplier, price or trade figures. It is available because its pack is published and your customer is entitled to it; once data is connected the same screens as tungsten apply.
        {' '}<Link to="/market" onClick={() => setActiveCommodity('tungsten')}>Back to the Tungsten overview</Link>{can('pack.edit') && <> · <Link to="/commodities">Open the pack</Link></>}
      </div>

      <div className="grid tiles">
        <div className="tile"><h3>Product forms <InfoTip id="productForm" /></h3><div className="big">{c.forms.length}</div><div className="sub">{c.forms.map((f) => f.form).join(', ')}</div></div>
        <div className="tile"><h3>Risk indicators <InfoTip id="riskOrIndicator" /></h3><div className="big">{c.risks.length}</div><div className="sub">across {new Set(c.risks.map((r) => r.dimension)).size} dimensions</div></div>
        <div className="tile"><h3>Sources <InfoTip id="tSources" /></h3><div className="big">{c.sources.length}</div><div className="sub">none connected yet</div></div>
        <div className="tile"><h3>Scenarios <InfoTip id="scenarioName" /></h3><div className="big">{c.scenarios.length}</div><div className="sub">{c.scenarios.length ? c.scenarios.map((s) => s.name).join(', ') : 'none defined'}</div></div>
      </div>

      <Fold id="forms">
        <header><h2>Product forms and units</h2></header>
        <div className="table-wrap"><DataTable>
          <thead><tr><th data-info="productForm" data-filter>Product form</th><th data-info="hsCode">Trade code (HS)</th><th>Note</th></tr></thead>
          <tbody>{c.forms.map((f) => <tr key={f.form}><td>{f.form}</td><td className="mono">{f.hs}</td><td>{f.note}</td></tr>)}</tbody>
        </DataTable></div>
        <p className="muted small">Unit conversions: {c.units.length ? c.units.map((u) => `1 ${u.from} = ${u.factor} ${u.to}`).join('; ') : 'none'}.</p>
      </Fold>

      <Fold id="risks">
        <header><h2>Risks and indicators</h2><span className="muted small">Weightings {DIMS.map((d) => `${d.short} ${c.weights[d.id]}%`).join(' · ')}</span></header>
        <div className="table-wrap"><DataTable>
          <thead><tr><th data-info="riskOrIndicator">Risk or indicator</th><th data-info="scoringDimension">Scoring dimension</th><th data-info="sourceProduct">Source product</th><th data-info="status" data-filter>Status</th></tr></thead>
          <tbody>{c.risks.map((r) => <tr key={r.name}><td>{r.name}</td><td>{dimLabel(r.dimension)}</td><td className="mono">{r.indicator}</td><td><span className="badge b-neutral">No data connected</span></td></tr>)}</tbody>
        </DataTable></div>
        <p className="muted small" style={{ marginBottom: 0 }}>
          Thresholds: {c.thresholds.map((t) => `${dimLabel(t.dimension)} green below ${t.green}, red above ${t.red}`).join('; ')}.
        </p>
      </Fold>

      <Fold id="sources">
        <header><h2>Sources</h2></header>
        <div className="table-wrap"><DataTable>
          <thead><tr><th data-info="sourceOf" data-filter>Source</th><th data-info="crediblProductCol">Credibl product</th><th data-info="usedAs">Used as</th><th data-info="status" data-filter>Status</th></tr></thead>
          <tbody>{c.sources.map((s) => <tr key={s.name}><td>{s.name}</td><td className="mono">{s.product}</td><td>{s.role}</td><td><span className="badge b-warn">Not connected</span></td></tr>)}</tbody>
        </DataTable></div>
      </Fold>
    </div>
  )
}
