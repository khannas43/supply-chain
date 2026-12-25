import { InfoTip } from '../components/InfoTip'
import { Fold } from '../components/Fold'
import { useMemo, useRef, useState } from 'react'
import { DataTable } from '../components/DataTable'
import { CrediblConnection } from '../components/CrediblConnection'
import { Link } from 'react-router-dom'
import { useAuth } from '../auth/AuthContext'
import { ModeBadge, PageHead, formatTime } from '../components/ui'
import { FreshnessNote } from '../components/FreshnessNote'
import { NotDelivered } from '../components/NotDelivered'
import { isStandIn, undeliveredIn } from '../data/products'
import { productState } from '../data/wording'
import { storedStamp } from '../data/credibl/versions'
import { useExtras } from '../data/credibl/extras'
import { useC09 } from '../data/credibl/c09'
import { freshnessOf, freshnessRuleFor, type FreshnessRule } from '../data/freshness'
import { METRICS, SUPPLIER_BY_ID, fmtDate, landedCost, priceReference, quoteOf, usd } from '../prototype/data'
import { SRC } from '../prototype/market'
import { FIELDS, MAPPING_VERSION, SAMPLE_CSV, TEMPLATE_CSV, commitQuotes, parseQuotes, removeQuote, resetQuotes, useQuotes, type ParseResult } from '../prototype/quotes'
import { xlsxToCsv } from '../prototype/xlsx'
import { LOSABLE_FEEDS, loseFeed, lossOf, restoreFeed, useFeedLoss } from '../prototype/feedloss'
import { auditRecord } from '../prototype/audit'
import { queueRejections, useReview } from '../prototype/review'
import { useSelection } from '../prototype/selection'
import { formatSelectionCount } from '../prototype/settings'

function download(name: string, text: string) {
  const url = URL.createObjectURL(new Blob([text], { type: 'text/csv' }))
  const a = document.createElement('a')
  a.href = url; a.download = name; a.click()
  URL.revokeObjectURL(url)
}

// an empty cost cell is unknown, never zero
const cell = (v: string | undefined) => (v === undefined || v === '' ? <span className="badge b-warn">Unknown</span> : Number(v).toLocaleString('en-GB'))

const ROW_BADGE = { accepted: ['b-ok', 'Accepted'], warning: ['b-warn', 'Accepted with warning'], rejected: ['b-bad', 'Rejected'] } as const

const isStale = (product: string, asOf: string, own?: FreshnessRule) => { const r = own ?? freshnessRuleFor(product); return r ? freshnessOf(r, asOf).stale : false }

import { DataStrip } from '../components/DataStrip'
export function DataQuotes() {
  const { user, can } = useAuth()
  const { selected, requirement, priceBasis, limit } = useSelection()
  const priceRef = priceReference(selected, requirement.volumeT, priceBasis, requirement.referencePrice)
  const { meta, log, version } = useQuotes()
  const { items: reviewItems } = useReview()
  const openReview = reviewItems.filter((i) => i.state === 'open' && i.kind === 'quote_row').length
  const fileRef = useRef<HTMLInputElement>(null)
  const [file, setFile] = useState<{ name: string; text: string; note?: string; source?: File } | null>(null)
  const [fileError, setFileError] = useState<string | null>(null)
  const lostNow = useFeedLoss()
  useExtras(); useC09() // some stored answers arrive after first paint
  const [done, setDone] = useState<string | null>(null)
  const parsed: ParseResult | null = useMemo(() => (file ? parseQuotes(file.text) : null), [file])
  const editable = can('data.import') || can('config.edit')

  // the date, refresh time and status of each row are read from the stored answers; a product with nothing stored shows a dash
  const fresh = [
    { product: 'C-01', what: 'Commodity reference', source: 'Credibl reference data' },
    { product: 'C-02', what: 'Country supply', source: SRC.supply.source },
    { product: 'C-03', what: 'Trade flows', source: SRC.trade.source },
    { product: 'C-04', what: 'Price references', source: SRC.price.source },
    ...METRICS.filter((m) => m.product !== 'Client quote').map((m) => ({ product: m.product, what: m.label, source: m.source, rule: m.freshness })),
  ].map((f) => {
    // a label may name several products ("C-11 / C-07"): the one the score cannot use decides what the row says, else the first
    const code = (undeliveredIn(f.product)[0] ?? f.product.match(/C-\d\d/)?.[0]) as string
    return { ...f, code, stored: productState(code) === 'connected' ? storedStamp(code) : null }
  })

  const onFile = async (f?: File) => {
    if (!f) return
    setDone(null)
    setFileError(null)
    if (f.size > 2_000_000) { setFileError('The file is larger than 2 MB. Split it or remove unused sheets.'); return }
    if (/\.xlsx$/i.test(f.name)) {
      try {
        const { csv, sheet } = await xlsxToCsv(await f.arrayBuffer())
        setFile({ name: f.name, text: csv, note: `Read from the first sheet, “${sheet}”.`, source: f })
      } catch (e) {
        setFile(null)
        setFileError(`${f.name}: ${(e as Error).message}`)
      }
      return
    }
    if (/\.xls$/i.test(f.name)) { setFile(null); setFileError('Old .xls files are not supported. Save the workbook as .xlsx or .csv and load that.'); return }
    setFile({ name: f.name, text: await f.text(), source: f })
  }
  const counts = parsed && { ok: parsed.rows.filter((r) => r.status !== 'rejected').length, bad: parsed.rows.filter((r) => r.status === 'rejected').length }
  const approve = () => {
    if (!parsed || !file) return
    const n = commitQuotes(parsed.rows, file.name, user.name, file.source)
    const q = queueRejections(parsed.rows, file.name, user.name)
    setDone(`${n} quote${n === 1 ? '' : 's'} loaded from ${file.name}. Landed cost and the comparison use them now.${q ? ` ${q} rejected row${q === 1 ? '' : 's'} sent to Data review.` : ''}`)
    setFile(null)
    if (fileRef.current) fileRef.current.value = ''
  }

  void version
  return (
    <div className="page">
      <PageHead title="Data & quotes">
        Confirm the market data is current, then load client quotes, freight, terms and lead times. Failed rows never enter the scores.
      </PageHead>
      <DataStrip credibl={['C-05', 'C-09']} representative={['quotes']}>Quotes are representative until the client loads its own: load them from CSV or an Excel .xlsx workbook (first sheet).</DataStrip>

      <Fold id="credibl-products">
        <header><h2>Credibl data products</h2><span className="muted small">Status and freshness</span></header>
        <div className="table-wrap">
          <DataTable>
            <thead><tr><th data-info="dqProduct" data-filter>Product</th><th data-info="dqContent">Content</th><th data-info="sourceOf" data-filter>Source</th><th data-info="asOfRule">As of and rule</th><th data-info="refreshed">Refreshed</th><th data-info="status" data-filter>Status</th></tr></thead>
            <tbody>
              {fresh.map((f, i) => (
                <tr key={i}>
                  <td>{f.product}</td><td className="small">{f.what}</td><td className="small">{f.source}</td>
                  <td className="small">{f.stored?.asOf ? <FreshnessNote product={f.code} asOf={f.stored.asOf} rule={'rule' in f ? f.rule : undefined} /> : '–'}</td><td className="small">{f.stored?.fetched ? fmtDate(f.stored.fetched.slice(0, 10)) : '–'}</td>
                  <td>{isStandIn(f.product) ? <><NotDelivered product={f.product} /> </> : null}{lossOf(f.product) ? <><span className="badge b-bad" title={`Feed ${lossOf(f.product)!.code} lost since ${lossOf(f.product)!.since.slice(0, 10)}`}>Feed lost</span> <span className="badge b-warn">Stale: last-known</span> <ModeBadge mode="simulated" /></> : !f.stored ? (isStandIn(f.product) ? null : <span className="muted">–</span>) : f.stored.stale || (f.stored.asOf != null && isStale(f.code, f.stored.asOf, 'rule' in f ? f.rule : undefined)) ? <span className="badge b-warn" title="Older than this source's own rule allows, or marked stale by Credibl">Stale</span> : <span className="badge b-ok">Current</span>}</td>
                </tr>
              ))}
            </tbody>
          </DataTable>
        </div>
      </Fold>


      <Fold id="load-quotes">
        <header><h2>Load client quotes</h2><span className="muted small">Mapping {MAPPING_VERSION}</span></header>
        <div className="row">
          <input ref={fileRef} type="file" accept=".csv,text/csv,.xlsx" onChange={(e) => onFile(e.target.files?.[0])} aria-label="Quote file" disabled={!editable} />
          <button className="btn" onClick={() => { setDone(null); setFileError(null); setFile({ name: 'sample-quotes.csv', text: SAMPLE_CSV }) }} disabled={!editable}>Use the sample file</button>
          <button className="btn" onClick={() => download('quote-template.csv', TEMPLATE_CSV)}>Download template</button>
          <button className="btn" onClick={() => download('sample-quotes.csv', SAMPLE_CSV)}>Download sample</button>
        </div>
        {fileError && <div className="notice" role="alert" style={{ marginTop: 10 }}>{fileError}</div>}
        {!editable && <p className="muted small">Your role can view but not load data.</p>}
        {done && <p className="ok-text small" role="status">{done} {openReview > 0 && <Link to="/review">Open Data review</Link>}</p>}

        {parsed?.fatal && <div className="notice" role="alert" style={{ marginTop: 10 }}>{parsed.fatal}</div>}
        {parsed && !parsed.fatal && file && (
          <>
            {file.note && <p className="muted small" style={{ margin: '10px 0 0' }}>{file.note}</p>}
            <h3 style={{ marginBottom: 6 }}>Mapping preview</h3>
            <div className="table-wrap">
              <DataTable>
                <thead><tr><th data-info="sourceColumn">Source column</th><th data-info="businessField">Business field</th><th data-info="found">Found</th></tr></thead>
                <tbody>
                  {parsed.columns.map((c) => (
                    <tr key={c.column}><td className="mono">{c.column}</td><td>{c.field}{c.required ? '' : ' (optional)'}</td><td>{c.found ? <span className="badge b-ok">Yes</span> : <span className="badge b-neutral">Not in file</span>}</td></tr>
                  ))}
                </tbody>
              </DataTable>
            </div>

            <h3 style={{ margin: '16px 0 6px' }}>Row check: {file.name}</h3>
            <div className="table-wrap">
              <DataTable>
                <thead><tr><th>Line</th><th data-info="fileSupplier">Supplier in file</th><th data-info="matchedTo">Matched to</th><th data-info="unitPrice">Unit price (USD/t)</th><th data-info="freight">Freight</th><th data-info="insurance">Insurance</th><th data-info="handling">Handling</th><th data-info="tariff">Tariff</th><th data-info="terms">Terms</th><th data-info="lead">Lead</th><th data-info="result" data-filter>Result</th></tr></thead>
                <tbody>
                  {parsed.rows.map((r) => (
                    <tr key={r.line}>
                      <td>{r.line}</td><td>{r.raw.supplier}</td>
                      <td>{r.supplier ? r.supplier.name : <span className="muted">No match</span>}</td>
                      <td>{r.quote ? r.quote.priceUsdPerT.toLocaleString('en-GB') : <span className="muted">{r.raw.price_usd_per_t} {r.raw.currency}/{r.raw.unit}</span>}</td>
                      <td>{cell(r.raw.freight_usd)}{!('insurance_usd' in r.raw) && <div className="muted small">combined</div>}</td>
                      <td>{'insurance_usd' in r.raw ? cell(r.raw.insurance_usd) : <span className="muted">in freight</span>}</td>
                      <td>{'handling_usd' in r.raw ? cell(r.raw.handling_usd) : <span className="muted">in freight</span>}</td>
                      <td>{r.raw.tariff_pct === undefined || r.raw.tariff_pct === '' ? <span className="badge b-warn">Unknown</span> : `${r.raw.tariff_pct}%`}</td>
                      <td className="small">{r.raw.payment_terms || <span className="muted">not supplied</span>}</td>
                      <td>{r.raw.lead_weeks} wk</td>
                      <td>
                        <span className={`badge ${ROW_BADGE[r.status][0]}`}>{ROW_BADGE[r.status][1]}</span>
                        {r.messages.map((m) => <div key={m} className="small muted">{m}</div>)}
                      </td>
                    </tr>
                  ))}
                </tbody>
              </DataTable>
            </div>
            <div className="row" style={{ marginTop: 12 }}>
              <button className="btn primary" onClick={approve} disabled={!editable || !counts || counts.ok === 0}>Approve and load {counts?.ok ?? 0} quote{counts?.ok === 1 ? '' : 's'}</button>
              <button className="btn" onClick={() => { setFile(null); if (fileRef.current) fileRef.current.value = '' }}>Cancel</button>
              {!!counts?.bad && <span className="small muted">{counts.bad} rejected row{counts.bad === 1 ? '' : 's'} stay out of the scores. Correct the file and load it again; a re-load replaces earlier quotes and creates no duplicates.</span>}
            </div>
          </>
        )}
      </Fold>

      <Fold id="selected-quotes">
        <header><h2>Quotes for the selected suppliers</h2><span className="muted small">{formatSelectionCount(selected.length, limit)} · {requirement.volumeT} t {requirement.form}</span></header>
        {selected.length === 0 ? <div className="empty">No suppliers selected. <Link to="/suppliers">Choose from the dashboard</Link>.</div> : (
          <div className="table-wrap">
            <DataTable>
              <thead><tr><th data-info="supplierName">Supplier</th><th data-info="quoteStatus">Quote</th><th data-info="unitPrice">Unit price</th><th data-info="freight">Freight</th><th data-info="insurance">Insurance</th><th data-info="handling">Handling</th><th data-info="tariff">Tariff</th><th data-info="terms">Terms</th><th data-info="lead">Lead</th><th data-info="quoteDate">Quote date</th><th data-info="sourceOf" data-filter>Source</th><th data-info="landedCost">Landed cost</th><th /></tr></thead>
              <tbody>
                {selected.map((id) => {
                  const s = SUPPLIER_BY_ID[id]
                  const q = quoteOf(s)
                  const lc = landedCost(s, requirement.volumeT, undefined, priceRef, requirement.assay)
                  const m = meta[id]
                  return (
                    <tr key={id}>
                      <td><Link to={`/suppliers/${id}`}>{s.name}</Link></td>
                      <td>{q ? <span className="badge b-ok">Quoted</span> : <span className="badge b-warn" title="Reference price is used and marked indicative">No quote: indicative</span>}</td>
                      <td>{q ? q.priceUsdPerT.toLocaleString('en-GB') : <span className="muted">reference</span>}{q?.fx && <div className="muted small" title={`Converted at ${q.fx.rate} USD per ${q.fx.currency}, ${q.fx.date}; client-supplied rate`}>from {q.fx.currency}</div>}</td>
                      <td>{q ? (q.missing?.includes('freight') ? <span className="badge b-warn">Unknown</span> : (q.split ? q.split.freightUsd : q.freightUsd).toLocaleString('en-GB')) : <span className="muted">assumed</span>}
                        {q && !q.split && <div className="muted small">combined</div>}</td>
                      <td>{q ? (q.split ? (q.missing?.includes('insurance') ? <span className="badge b-warn">Unknown</span> : q.split.insuranceUsd.toLocaleString('en-GB')) : <span className="muted">in freight</span>) : <span className="muted">–</span>}</td>
                      <td>{q ? (q.split ? (q.missing?.includes('handling') ? <span className="badge b-warn">Unknown</span> : q.split.handlingUsd.toLocaleString('en-GB')) : <span className="muted">in freight</span>) : <span className="muted">–</span>}</td>
                      <td>{q ? (q.missing?.includes('tariff') ? <span className="badge b-warn">Unknown</span> : `${q.tariffPct}%`) : <span className="muted">–</span>}</td>
                      <td className="small">{q ? (q.paymentTerms ?? <span className="muted">not supplied</span>) : '–'}</td>
                      <td>{q ? `${q.leadWeeks} wk` : <span className="muted">unknown</span>}</td>
                      <td className="small">{q ? fmtDate(q.quotedOn) : '–'}</td>
                      <td className="small">{q ? (m ? `${m.file}, ${m.by}` : 'Preloaded representative sample') : '–'}</td>
                      <td>{usd(lc.total)}{lc.indicative && <> <span className="badge b-warn">Indicative</span></>}{lc.unknown.length > 0 && <> <span className="badge b-warn" title="Excludes the missing cost; confidence is lower">Incomplete</span></>}</td>
                      <td>{q && editable && <button className="btn" onClick={() => removeQuote(id, user.name)} aria-label={`Remove the quote for ${s.name}`}>Remove</button>}</td>
                    </tr>
                  )
                })}
              </tbody>
            </DataTable>
          </div>
        )}
        <p className="muted small" style={{ marginBottom: 0 }}>A missing freight or tariff value is treated as unknown, not zero: the landed cost is marked incomplete and excludes it, confidence is lower, and the price score cannot be better than neutral until the quote is completed. Costs that are not supplied, such as financing or storage, are not estimated.</p>
      </Fold>

      <div className="row"><Link to="/comparison" className="btn primary">Continue to the comparison</Link><span className="muted small">Suppliers without a quote are priced from the reference and marked indicative.</span></div>

      <Fold id="load-history">
        <header><h2>Load history</h2><button className="btn" onClick={() => resetQuotes(user.name)} disabled={!editable || log.length === 0}>Reset to the sample</button></header>
        {log.length === 0 ? <div className="empty">No file loaded yet. The preloaded representative quotes are in use.</div> : (
          <div className="table-wrap">
            <DataTable>
              <thead><tr><th>When</th><th data-filter>Who</th><th>File</th><th data-info="accepted">Accepted</th><th data-info="rejected">Rejected</th><th>Note</th></tr></thead>
              <tbody>{log.map((e, i) => <tr key={i}><td>{formatTime(e.at)}</td><td>{e.by}</td><td>{e.file}</td><td>{e.accepted}</td><td>{e.rejected}</td><td className="small">{e.note ?? ''}</td></tr>)}</tbody>
            </DataTable>
          </div>
        )}
        <p className="muted small" style={{ marginBottom: 0 }}>Expected columns: {FIELDS.map((f) => f.column).join(', ')}.</p>
      </Fold>

      <CrediblConnection />

      {can('feed.simulate') && (
        <Fold id="feed-loss">
          <header><h2>Feed loss demonstration <InfoTip id="secFeedLoss" /></h2><span className="muted small">{Object.keys(lostNow).length ? `${Object.keys(lostNow).length} feed${Object.keys(lostNow).length === 1 ? '' : 's'} marked as lost` : 'All feeds working'}</span></header>
          <p className="muted small" style={{ marginTop: 0 }}>Mark a Credibl feed as lost to see what a real outage would look like: every value from that feed shows its last-known figure with a Stale marker and its date, and the rest of the platform keeps working. Restore it afterwards. Only delivered products are listed: a product that has not been delivered cannot be lost.</p>
          <div className="row" role="group" aria-label="Credibl feeds">
            {LOSABLE_FEEDS.map((f) => {
              const l = f.code in lostNow
              return (
                <button key={f.code} className={l ? 'btn primary' : 'btn'} aria-pressed={l} title={f.label}
                  onClick={() => { if (l) { restoreFeed(f.code); auditRecord('Credibl feeds', `${f.code}: feed restored (simulated)`, f.label, user.name) } else { loseFeed(f.code, user.name); auditRecord('Credibl feeds', `${f.code}: feed lost (simulated)`, `${f.label}; last-known values shown as stale`, user.name) } }}>
                  {f.code} {l ? 'lost, restore' : f.label}
                </button>
              )
            })}
          </div>
        </Fold>
      )}
    </div>
  )
}
