import { Fold } from '../components/Fold'
import { PerformanceCheck } from '../components/PerformanceCheck'
import { useState, type ReactNode } from 'react'
import { DataTable } from '../components/DataTable'
import { Link } from 'react-router-dom'
import { useAuth } from '../auth/AuthContext'
import { PageHead, formatTime } from '../components/ui'
import { joinParts } from '../data/text'
import { CONFIG, DIMS, type Dim } from '../prototype/data'
import {
  CAP_MAX, CAP_MIN, TIER_OPTIONS, proposedDefaults, setBands, setComparisonCap, setDefaultWeights, setMinCoverage, setPriceScale, setProfiles, setWeightRange, setWorldMonitorTier,
  useSettings, validateBands, validateCap, validateCoverage, validatePriceScale, validateProfiles, validateWeightRange, validateWeights,
  type Profile, type Weights, type WorldMonitorTier,
} from '../prototype/settings'
import { useSelection } from '../prototype/selection'

const num = (s: string) => (s.trim() === '' ? NaN : Number(s))
const wTotal = (w: Weights) => DIMS.reduce((a, d) => a + (Number.isFinite(w[d.id]) ? w[d.id] : 0), 0)
const same = (a: Weights, b: Weights) => DIMS.every((d) => a[d.id] === b[d.id])

// One editable setting group: shows its error, a saved message and Save / Use proposed buttons.
function Group({ title, current, children, error, dirty, editable, onSave, onProposed, atProposed, note }: {
  title: string; current: string; children: ReactNode; error: string | null; dirty: boolean; editable: boolean
  onSave: () => void; onProposed: () => void; atProposed: boolean; note?: ReactNode
}) {
  const [saved, setSaved] = useState(false)
  return (
    <Fold id={`setting:${title}`} need={dirty && !!error} state={dirty ? 'Not saved' : null}>
      <header><h2>{title}</h2><span className="muted small">Current: {current}</span></header>
      <div onChange={() => setSaved(false)}>{children}</div>
      <div className="row" style={{ marginTop: 10 }}>
        <button className="btn primary" onClick={() => { onSave(); setSaved(true) }} disabled={!editable || !!error || !dirty}>Save</button>
        <button className="btn" onClick={() => { onProposed(); setSaved(false) }} disabled={!editable || atProposed}>Use proposed default</button>
      </div>
      {error && dirty && <p className="bad-text small" role="alert">{error}</p>}
      {saved && !dirty && <p className="ok-text small" role="status">Saved and logged. It applies immediately.</p>}
      {!editable && <p className="muted small">Your role can view but not change settings.</p>}
      {note && <p className="muted small" style={{ marginBottom: 0 }}>{note}</p>}
    </Fold>
  )
}

function WeightInputs({ w, onChange, disabled, label }: { w: Weights; onChange: (w: Weights) => void; disabled: boolean; label: string }) {
  return (
    <div className="row" style={{ alignItems: 'flex-end' }}>
      {DIMS.map((d) => (
        <div className="field" key={d.id}>
          <label htmlFor={`${label}-${d.id}`}>{d.short} %</label>
          <input id={`${label}-${d.id}`} type="number" min={0} max={100} step={1} style={{ width: 80 }} disabled={disabled}
            value={Number.isFinite(w[d.id]) ? w[d.id] : ''} onChange={(e) => onChange({ ...w, [d.id as Dim]: num(e.target.value) })} />
        </div>
      ))}
      <span className={wTotal(w) === 100 ? 'muted small' : 'bad-text small'} role="status">Total {wTotal(w)}%</span>
    </div>
  )
}

export function Configuration() {
  const { user, can } = useAuth()
  const s = useSettings()
  const { selected } = useSelection()
  const editable = can('config.edit')
  const by = user.name
  const P = proposedDefaults()

  // drafts, seeded from the saved values; each group compares its draft to the saved value
  const [capOn, setCapOn] = useState(s.comparisonLimit != null)
  const [capVal, setCapVal] = useState(String(s.comparisonLimit ?? CAP_MIN))
  const [green, setGreen] = useState(String(s.greenBelow))
  const [red, setRed] = useState(String(s.redAbove))
  const [cov, setCov] = useState(String(Math.round(s.minCoverage * 100)))
  const [good, setGood] = useState(String(Math.round(s.priceGoodPct * 100)))
  const [bad, setBad] = useState(String(Math.round(s.priceBadPct * 100)))
  const [wLo, setWLo] = useState(String(s.weightMin))
  const [wHi, setWHi] = useState(String(s.weightMax))
  const [dw, setDw] = useState<Weights>({ ...s.weights })
  const [tier, setTier] = useState<WorldMonitorTier>(s.worldMonitorTier)
  const [profiles, setProf] = useState<Profile[]>(() => JSON.parse(JSON.stringify(s.profiles)))

  const nCap = num(capVal), nGreen = num(green), nRed = num(red), nCov = num(cov), nGood = num(good), nBad = num(bad), nLo = num(wLo), nHi = num(wHi)
  const draftCap: number | null = capOn ? (Number.isFinite(nCap) ? nCap : NaN) : null
  const capErr = capOn ? validateCap(Number.isInteger(draftCap as number) ? (draftCap as number) : NaN) : null
  const capDirty = capOn !== (s.comparisonLimit != null) || (capOn && draftCap !== s.comparisonLimit)
  const lo = Number.isFinite(nLo) ? nLo : s.weightMin
  const hi = Number.isFinite(nHi) ? nHi : s.weightMax

  const profilesChanged = JSON.stringify(profiles) !== JSON.stringify(s.profiles)
  const addProfile = () => setProf((p) => [...p, { id: `p${Date.now()}`, label: '', weights: { price: 25, security: 25, logistics: 25, geo: 25 } }])

  return (
    <div className="page">
      <PageHead title="Configuration">
        Settings the delivery team maintains without a code change. Every change is logged with who made it.
      </PageHead>
      <div className="notice info" role="note">Values here are proposals. They stay changeable until the specialists and the client confirm them (see the open queries log).</div>

      <Group title="Comparison cap" current={s.comparisonLimit == null ? 'No cap' : `${s.comparisonLimit} suppliers`} editable={editable}
        error={capErr} dirty={capDirty}
        onSave={() => setComparisonCap(capOn ? (draftCap as number) : null, by)} onProposed={() => { setCapOn(false); setCapVal(String(CAP_MIN)) }} atProposed={!capOn && s.comparisonLimit == null}
        note={<>By default there is no cap on how many suppliers may be compared. Turn on a cap to stop further selection at a whole number from {CAP_MIN} to {CAP_MAX}.</>}>
        <label className="row" style={{ gap: 8, marginBottom: 8 }}>
          <input id="cfg-cap-on" type="checkbox" checked={capOn} disabled={!editable} onChange={(e) => setCapOn(e.target.checked)} />
          Set a cap
        </label>
        {capOn && (
          <div className="field">
            <label htmlFor="cfg-cap">Most suppliers in one comparison ({CAP_MIN} to {CAP_MAX})</label>
            <input id="cfg-cap" type="number" min={CAP_MIN} max={CAP_MAX} value={capVal} disabled={!editable} aria-invalid={!!capErr}
              onChange={(e) => setCapVal(e.target.value)} style={{ width: 120 }} />
          </div>
        )}
        {s.comparisonLimit != null && selected.length > s.comparisonLimit && (
          <div className="notice" role="alert">{selected.length} suppliers are currently selected, above the cap of {s.comparisonLimit}. The comparison stays paused until <Link to="/requirement">{selected.length - s.comparisonLimit} are removed</Link>.</div>
        )}
      </Group>

      <Group title="Rating bands" current={`green below ${s.greenBelow}, red above ${s.redAbove}`} editable={editable}
        error={validateBands(nGreen, nRed)} dirty={nGreen !== s.greenBelow || nRed !== s.redAbove}
        onSave={() => setBands(nGreen, nRed, by)} onProposed={() => { setGreen(String(P.greenBelow)); setRed(String(P.redAbove)) }} atProposed={green === String(P.greenBelow) && red === String(P.redAbove)}
        note="Scores run from 1 (most favourable) to 5. Between the two values is amber. Applies to the dashboard, comparison, profile and decision pack.">
        <div className="row" style={{ alignItems: 'flex-end' }}>
          <div className="field"><label htmlFor="cfg-green">Green below</label><input id="cfg-green" type="number" step="0.1" value={green} disabled={!editable} onChange={(e) => setGreen(e.target.value)} style={{ width: 100 }} /></div>
          <div className="field"><label htmlFor="cfg-red">Red above</label><input id="cfg-red" type="number" step="0.1" value={red} disabled={!editable} onChange={(e) => setRed(e.target.value)} style={{ width: 100 }} /></div>
        </div>
      </Group>

      <Group title="Minimum data to rank" current={`${Math.round(s.minCoverage * 100)}% of applicable metrics, and at least one per dimension`} editable={editable}
        error={validateCoverage(nCov)} dirty={nCov !== Math.round(s.minCoverage * 100)}
        onSave={() => setMinCoverage(nCov, by)} onProposed={() => setCov(String(Math.round(P.minCoverage * 100)))} atProposed={cov === String(Math.round(P.minCoverage * 100))}
        note="A supplier below this share of metrics with data is listed as “Not scored: missing data” and not ranked. The one-per-dimension rule always applies.">
        <div className="field">
          <label htmlFor="cfg-cov">Share of applicable metrics with data (%)</label>
          <input id="cfg-cov" type="number" min={50} max={100} value={cov} disabled={!editable} onChange={(e) => setCov(e.target.value)} style={{ width: 120 }} />
        </div>
      </Group>

      <Group title="Price score scale" current={`1 at ${Math.round(s.priceGoodPct * 100)}% of the price reference or less, 5 at ${Math.round(s.priceBadPct * 100)}% or more`} editable={editable}
        error={validatePriceScale(nGood, nBad)} dirty={nGood !== Math.round(s.priceGoodPct * 100) || nBad !== Math.round(s.priceBadPct * 100)}
        onSave={() => setPriceScale(nGood, nBad, by)} onProposed={() => { setGood(String(Math.round(P.priceGoodPct * 100))); setBad(String(Math.round(P.priceBadPct * 100))) }}
        atProposed={good === String(Math.round(P.priceGoodPct * 100)) && bad === String(Math.round(P.priceBadPct * 100))}
        note="Landed cost per tonne is compared with the price reference (the client’s own price, or the median of quoted landed costs; not a market benchmark); scores run linearly between the two levels. Placeholder rule until the specialists approve thresholds (SC-04).">
        <div className="row" style={{ alignItems: 'flex-end' }}>
          <div className="field"><label htmlFor="cfg-good">Score 1 at or below (% of reference)</label><input id="cfg-good" type="number" value={good} disabled={!editable} onChange={(e) => setGood(e.target.value)} style={{ width: 100 }} /></div>
          <div className="field"><label htmlFor="cfg-bad">Score 5 at or above (% of reference)</label><input id="cfg-bad" type="number" value={bad} disabled={!editable} onChange={(e) => setBad(e.target.value)} style={{ width: 100 }} /></div>
        </div>
      </Group>

      <Group title="Default weightings" current={DIMS.map((d) => `${d.short} ${s.weights[d.id]}%`).join(' · ')} editable={editable}
        error={validateWeights(dw, lo, hi)} dirty={!same(dw, s.weights)}
        onSave={() => setDefaultWeights(dw, by)} onProposed={() => setDw({ ...P.weights })} atProposed={same(dw, P.weights)}
        note="The weightings a comparison starts with and the decision pack reports against. They must total 100% and sit inside the buyer range below.">
        <WeightInputs w={dw} onChange={setDw} disabled={!editable} label="dw" />
      </Group>

      <Group title="Buyer weight range" current={`each dimension between ${s.weightMin}% and ${s.weightMax}%`} editable={editable}
        error={validateWeightRange(nLo, nHi, s.weights, s.profiles)} dirty={nLo !== s.weightMin || nHi !== s.weightMax}
        onSave={() => setWeightRange(nLo, nHi, by)} onProposed={() => { setWLo(String(P.weightMin)); setWHi(String(P.weightMax)) }} atProposed={wLo === String(P.weightMin) && wHi === String(P.weightMax)}
        note="How far a buyer may move any one weighting on the Comparison screen. The proposed range is unrestricted until the sponsors agree limits (SC-04).">
        <div className="row" style={{ alignItems: 'flex-end' }}>
          <div className="field"><label htmlFor="cfg-wlo">Least (%)</label><input id="cfg-wlo" type="number" value={wLo} disabled={!editable} onChange={(e) => setWLo(e.target.value)} style={{ width: 100 }} /></div>
          <div className="field"><label htmlFor="cfg-whi">Most (%)</label><input id="cfg-whi" type="number" value={wHi} disabled={!editable} onChange={(e) => setWHi(e.target.value)} style={{ width: 100 }} /></div>
        </div>
      </Group>

      <Group title="Weighting profiles" current={`${s.profiles.length} ${s.profiles.length === 1 ? 'profile' : 'profiles'}`} editable={editable}
        error={validateProfiles(profiles, lo, hi)} dirty={profilesChanged}
        onSave={() => setProfiles(profiles, by)} onProposed={() => setProf(P.profiles)} atProposed={JSON.stringify(profiles) === JSON.stringify(P.profiles)}
        note="Named presets a buyer can apply on the Comparison screen and that the robustness check tests. Each must total 100% and sit inside the buyer range.">
        {profiles.map((p, i) => (
          <div key={p.id} className="row" style={{ alignItems: 'flex-end', marginBottom: 8 }}>
            <div className="field">
              <label htmlFor={`pn-${p.id}`}>Name</label>
              <input id={`pn-${p.id}`} value={p.label} disabled={!editable} style={{ width: 160 }}
                onChange={(e) => setProf((ps) => ps.map((x, j) => (j === i ? { ...x, label: e.target.value } : x)))} />
            </div>
            <WeightInputs w={p.weights} disabled={!editable} label={`pw-${p.id}`} onChange={(w) => setProf((ps) => ps.map((x, j) => (j === i ? { ...x, weights: w } : x)))} />
            <button className="btn" disabled={!editable} onClick={() => setProf((ps) => ps.filter((_, j) => j !== i))} aria-label={`Remove profile ${p.label || i + 1}`}>Remove</button>
          </div>
        ))}
        {profiles.length === 0 && <p className="muted small">No profiles. The robustness check will test the default weightings and the export-licence scenario only.</p>}
        <button className="btn" onClick={addProfile} disabled={!editable}>Add a profile</button>
      </Group>

      <Group title="World Monitor display tier" current={TIER_OPTIONS[s.worldMonitorTier]} editable={editable}
        error={null} dirty={tier !== s.worldMonitorTier}
        onSave={() => setWorldMonitorTier(tier, by)} onProposed={() => setTier('unconfirmed')} atProposed={tier === 'unconfirmed'}
        note="Credibl asks for bands only until a display licence is confirmed, so this setting has no effect for now: every role sees the band (1 to 5), never the number.">
        <div className="field">
          <label htmlFor="cfg-tier">Licence tier for client-facing display</label>
          <select id="cfg-tier" value={tier} disabled={!editable} onChange={(e) => setTier(e.target.value as WorldMonitorTier)}>
            {(Object.keys(TIER_OPTIONS) as WorldMonitorTier[]).map((k) => <option key={k} value={k}>{TIER_OPTIONS[k]}</option>)}
          </select>
        </div>
      </Group>

      <Fold id="other-settings">
        <header><h2>Other settings</h2><span className="muted small">Read-only: fixed by data, not by buyers</span></header>
        <div className="table-wrap">
          <DataTable>
            <thead><tr><th data-info="setting">Setting</th><th data-info="settingValue">Value</th></tr></thead>
            <tbody>
              <tr><td>Price reference, used for the price score and for indicative cost</td><td>{joinParts(['Taken from the client\u2019s reference price on the Requirement screen. With none entered, or none usable, the median of quoted landed costs is used', 'Not a market benchmark', 'A benchmark is not licensed'])}</td></tr>
              <tr><td>Indicative freight, insurance and handling</td><td>{Math.round(CONFIG.indicativeFreightPct * 1000) / 10}% of goods value</td></tr>
            </tbody>
          </DataTable>
        </div>
      </Fold>

      <Fold id="change-log">
        <header><h2>Change log</h2><span className="muted small">{s.log.length} {s.log.length === 1 ? 'change' : 'changes'}</span></header>
        {s.log.length === 0 ? <div className="empty">No changes yet. Every setting is at its proposed value.</div> : (
          <div className="table-wrap">
            <DataTable>
              <thead><tr><th>When</th><th data-filter>Who</th><th data-info="setting">Setting</th><th>From</th><th>To</th></tr></thead>
              <tbody>{s.log.map((e, i) => <tr key={i}><td>{formatTime(e.at)}</td><td>{e.by}</td><td>{e.setting}</td><td>{e.from}</td><td>{e.to}</td></tr>)}</tbody>
            </DataTable>
          </div>
        )}
        <p className="muted small" style={{ marginBottom: 0 }}>This prototype keeps the log in the browser. The build stores it server-side as an immutable audit record (NFR-06).</p>
      </Fold>

      <PerformanceCheck />
    </div>
  )
}
