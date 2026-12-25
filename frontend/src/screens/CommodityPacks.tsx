import { Fold } from '../components/Fold'
import { useState } from 'react'
import { useAuth } from '../auth/AuthContext'
import { DataTable } from '../components/DataTable'
import { EditGrid } from '../components/EditGrid'
import { DataStrip } from '../components/DataStrip'
import { PageHead, Tabs, formatTime } from '../components/ui'
import { DIMS } from '../prototype/data'
import {
  DIMENSION_OPTIONS, SOURCE_ROLES, createPack, discardDraft, latest, packProblems, publish, saveDraft, startDraft, usePacks,
  type Pack, type PackContent,
} from '../prototype/packs'

type Section = 'forms' | 'sources' | 'risks' | 'rules' | 'versions'

export function CommodityPacks() {
  const { user, can } = useAuth()
  const packs = usePacks()
  const editor = can('pack.edit')
  const [selectedId, setSelectedId] = useState('tungsten')
  const [clicked, setClicked] = useState(0)
  const [section, setSection] = useState<Section>('forms')
  const [note, setNote] = useState('')
  const [problems, setProblems] = useState<string[]>([])
  const [newName, setNewName] = useState('')
  const [template, setTemplate] = useState<'tungsten' | 'basic'>('basic')
  const [createError, setCreateError] = useState<string | null>(null)

  const pack: Pack = packs.find((p) => p.id === selectedId) ?? packs[0]
  const editing = editor && pack.draft != null
  const content: PackContent | null = pack.draft ?? latest(pack)?.content ?? null
  const live = pack.versions.length > 0
  const live1 = latest(pack)
  const set = (patch: Partial<PackContent>) => { if (pack.draft) saveDraft(pack.id, { ...pack.draft, ...patch }, user.name); setProblems([]) }
  const liveProblems = pack.draft ? packProblems(pack.draft) : []

  const doPublish = () => {
    const p = publish(pack.id, note, user.name)
    setProblems(p)
    if (!p.length) setNote('')
  }
  const create = () => {
    const err = createPack(newName, template, user.name)
    setCreateError(err)
    if (!err) { setNewName(''); setSelectedId(newName.trim().toLowerCase().replace(/[^a-z0-9]+/g, '-').replace(/^-|-$/g, '')) }
  }

  return (
    <div className="page">
      <PageHead title="Commodity packs">
        What a commodity needs to be served, held as configuration, versioned and published without a code change.
      </PageHead>
      <DataStrip >Tungsten is set up in full and the proposed second commodity at a basic level. PRD v4 puts configuration packs in Phase 2. Packs are kept in this browser.</DataStrip><div className="row"><span className="badge b-neutral" title="PRD v4: in the MVP tungsten is set up directly; configuration packs arrive in Phase 2 (open query CQ-34)">Phase 2 candidate</span></div>

      <Fold id="packs">
        <header><h2>Packs</h2><span className="muted small">{packs.length} {packs.length === 1 ? 'pack' : 'packs'}</span></header>
        <div className="table-wrap row-selectable">
          <DataTable>
            <thead><tr><th data-info="pack">Pack</th><th data-info="packLevel">Level</th><th data-info="publishedVersion">Published version</th><th data-info="draft">Draft</th><th data-info="status" data-filter>Status</th><th data-info="lastPublished">Last published</th><th><span className="sr-only">Open</span></th></tr></thead>
            <tbody>
              {packs.map((p) => {
                const v = latest(p)
                return (
                  <tr key={p.id} className={p.id === pack.id ? 'sel' : ''}>
                    <td><strong>{p.name}</strong></td>
                    <td>{p.level === 'full' ? 'Full' : 'Basic'}</td>
                    <td>{v ? `v${v.v}` : 'None'}</td>
                    <td>{p.draft ? <span className="badge b-warn">In draft{p.draftBy ? `, ${p.draftBy}` : ''}</span> : <span className="muted">No draft</span>}</td>
                    <td>{v ? <span className="badge b-ok">Available</span> : <span className="badge b-neutral">Not published</span>}</td>
                    <td className="small">{v ? `${formatTime(v.at)} by ${v.by}` : '–'}</td>
                    <td><button className="btn" onClick={() => { setSelectedId(p.id); setProblems([]); setClicked((n) => n + 1) }} aria-label={`Open ${p.name}`}>Open</button></td>
                  </tr>
                )
              })}
            </tbody>
          </DataTable>
        </div>
        {editor && (
          <div className="row" style={{ marginTop: 12, alignItems: 'flex-end' }}>
            <div className="field"><label htmlFor="pk-name">New commodity pack</label><input id="pk-name" value={newName} onChange={(e) => { setNewName(e.target.value); setCreateError(null) }} placeholder="Commodity name" /></div>
            <div className="field"><label htmlFor="pk-template">Start from</label>
              <select id="pk-template" value={template} onChange={(e) => setTemplate(e.target.value as 'tungsten' | 'basic')}>
                <option value="basic">Basic template</option><option value="tungsten">Full tungsten pack</option>
              </select></div>
            <button className="btn primary" onClick={create}>Create pack</button>
          </div>
        )}
        {createError && <p className="bad-text small" role="alert">{createError}</p>}
      </Fold>

      <Fold id="pack" need={clicked}>
        <header>
          <h2>{pack.name}</h2>
          <span>
            {pack.draft ? <span className="badge b-warn">Draft</span> : live ? <span className="badge b-ok">Published v{live1!.v}</span> : <span className="badge b-neutral">Not published</span>}
          </span>
        </header>
        {!editor && <p className="muted small" style={{ marginTop: 0 }}>You can read packs. Only a Platform Admin can edit or publish them.</p>}
        {editor && !pack.draft && live && (
          <div className="row" style={{ marginBottom: 10 }}>
            <button className="btn primary" onClick={() => startDraft(pack.id, user.name)}>Start a draft from v{live1!.v}</button>
            <span className="muted small">A published version is never changed; a draft becomes the next version when published.</span>
          </div>
        )}
        {content && (
          <>
            <Tabs<Section> value={section} onChange={setSection} tabs={[
              { id: 'forms', label: 'Forms and units' }, { id: 'sources', label: 'Sources' }, { id: 'risks', label: 'Risks and indicators' },
              { id: 'rules', label: 'Thresholds, weights, scenarios' }, { id: 'versions', label: `Versions (${pack.versions.length})` },
            ]} />
            {section === 'forms' && (
              <>
                <h3>Product forms and trade codes</h3>
                <EditGrid label="Product forms" editable={editing} rows={content.forms} onChange={(forms) => set({ forms })}
                  columns={[{ key: 'form', label: 'Product form', info: 'productForm' }, { key: 'hs', label: 'Trade code (HS)', info: 'hsCode' }, { key: 'note', label: 'Note', width: 220 }]}
                  makeRow={() => ({ form: '', hs: '', note: '' })} addLabel="Add a product form" />
                <h3>Units and conversion factors</h3>
                <EditGrid label="Unit conversions" editable={editing} rows={content.units} onChange={(units) => set({ units })}
                  columns={[{ key: 'from', label: 'From' }, { key: 'to', label: 'To' }, { key: 'factor', label: 'Factor', info: 'factor', type: 'number' }]}
                  makeRow={() => ({ from: '', to: '', factor: 1 })} addLabel="Add a conversion" />
              </>
            )}
            {section === 'sources' && (
              <>
                <h3>Registry, price references and other sources</h3>
                <EditGrid label="Sources" editable={editing} rows={content.sources} onChange={(sources) => set({ sources })}
                  columns={[{ key: 'name', label: 'Source', info: 'sourceOf', width: 260 }, { key: 'product', label: 'Credibl product', info: 'crediblProductCol' }, { key: 'role', label: 'Used as', info: 'usedAs', type: 'select', options: SOURCE_ROLES }]}
                  makeRow={() => ({ name: '', product: '', role: 'Reference' })} addLabel="Add a source" />
              </>
            )}
            {section === 'risks' && (
              <>
                <h3>Commodity risks and indicators</h3>
                <EditGrid label="Risk indicators" editable={editing} rows={content.risks} onChange={(risks) => set({ risks })}
                  columns={[{ key: 'name', label: 'Risk or indicator', info: 'riskOrIndicator', width: 300 }, { key: 'dimension', label: 'Scoring dimension', info: 'scoringDimension', type: 'select', options: DIMENSION_OPTIONS }, { key: 'indicator', label: 'Source product', info: 'sourceProduct' }]}
                  makeRow={() => ({ name: '', dimension: 'security', indicator: '' })} addLabel="Add an indicator" />
              </>
            )}
            {section === 'rules' && (
              <>
                <h3>Thresholds by dimension</h3>
                <EditGrid label="Thresholds" editable={editing} rows={content.thresholds} onChange={(thresholds) => set({ thresholds })}
                  columns={[{ key: 'dimension', label: 'Dimension', info: 'dimension', readOnly: true }, { key: 'green', label: 'Green below', info: 'greenBelow', type: 'number', step: 0.1 }, { key: 'red', label: 'Red above', info: 'redAbove', type: 'number', step: 0.1 }]} />
                <h3>Default weightings</h3>
                <div className="row" style={{ alignItems: 'flex-end' }}>
                  {DIMS.map((d) => (
                    <div className="field" key={d.id}>
                      <label htmlFor={`pw-${d.id}`}>{d.short} %</label>
                      <input id={`pw-${d.id}`} type="number" style={{ width: 80 }} disabled={!editing} value={Number.isFinite(content.weights[d.id]) ? content.weights[d.id] : ''}
                        onChange={(e) => set({ weights: { ...content.weights, [d.id]: e.target.value === '' ? NaN : Number(e.target.value) } })} />
                    </div>
                  ))}
                </div>
                <h3>Scenario templates</h3>
                <EditGrid label="Scenario templates" editable={editing} rows={content.scenarios} onChange={(scenarios) => set({ scenarios })}
                  columns={[{ key: 'name', label: 'Scenario', info: 'scenarioName', width: 260 }, { key: 'severity', label: 'Default severity %', info: 'defSeverity', type: 'number' }, { key: 'months', label: 'Default months', info: 'defMonths', type: 'number' }]}
                  makeRow={() => ({ name: '', severity: 50, months: 6 })} addLabel="Add a scenario" empty="No scenarios. A basic pack does not need one." />
              </>
            )}
            {section === 'versions' && (
              <div className="table-wrap">
                <DataTable>
                  <thead><tr><th>Version</th><th data-info="published">Published</th><th data-filter>By</th><th data-info="whatChanged">What changed</th><th data-info="forms">Forms</th><th data-info="indicators">Indicators</th></tr></thead>
                  <tbody>
                    {pack.versions.map((v) => (
                      <tr key={v.v}><td><strong>v{v.v}</strong></td><td>{formatTime(v.at)}</td><td>{v.by}</td><td>{v.note}</td><td>{v.content.forms.length}</td><td>{v.content.risks.length}</td></tr>
                    ))}
                    {!pack.versions.length && <tr><td colSpan={6} className="empty">Nothing published yet.</td></tr>}
                  </tbody>
                </DataTable>
              </div>
            )}
          </>
        )}

        {editing && (
          <div style={{ marginTop: 16, borderTop: '1px solid var(--border)', paddingTop: 12 }}>
            <div className="row" style={{ alignItems: 'flex-end' }}>
              <div className="field" style={{ flex: 1, minWidth: 260 }}>
                <label htmlFor="pk-note">What changed in this version</label>
                <input id="pk-note" value={note} onChange={(e) => { setNote(e.target.value); setProblems([]) }} placeholder="For the version history and the audit log" />
              </div>
              <button className="btn primary" onClick={doPublish}>Publish as v{(live1?.v ?? 0) + 1}</button>
              {live && <button className="btn" onClick={() => discardDraft(pack.id, user.name)}>Discard the draft</button>}
            </div>
            {(problems.length > 0 ? problems : liveProblems).length > 0 && (
              <ul className="problems" role={problems.length ? 'alert' : undefined}>{(problems.length > 0 ? problems : liveProblems).map((x) => <li key={x}>{x}</li>)}</ul>
            )}
            <p className="muted small" style={{ marginBottom: 0 }}>Publishing makes this version the one in force and records it in the audit log. In the prototype the commodity switch in the top bar still shows tungsten only.</p>
          </div>
        )}
      </Fold>
    </div>
  )
}
