// C-09 sanctions screening, matching and the company layer (24 Dec). Dev suite: the dev server (5180) with the API in replay, dev sign-in, test endpoints on.
// The replay holds Credibl's saved answers (15 companies, one possible match). Matching your own suppliers has one saved query and no candidate, so the match rules
// are reached through the test seam /api/test/c09-answer, which runs a scripted Credibl answer through the same server rules as a real check.
//   APP_URL=http://127.0.0.1:5180 node c09.mjs
import { APP, as, launch, reporter, resetStores } from './lib.mjs'

const { ok, finish } = reporter()
await resetStores()
const browser = await launch()
const ctx = await browser.newContext({ viewport: { width: 1440, height: 1000 } })
const p = await ctx.newPage()
const errors = []; p.on('pageerror', (e) => errors.push(String(e))); p.on('console', (m) => m.type() === 'error' && !/404|favicon|403|409/i.test(m.text()) && errors.push(m.text()))
await p.route('**/api/auth/config', (r) => r.fulfill({ json: { mode: 'dev' } }))
const posts = []
p.on('request', (r) => { if (r.method() === 'POST' && /\/api\/c09\//.test(r.url())) posts.push(new URL(r.url()).pathname) })

// The saved answers hold 15 companies' worth of one page only (5), and the company that operates the cn-xingluokeng site is not among them.
// To prove "match, confirm, then the producer score shows" the browser is given that one company on top of the saved list; it is built from a saved company so the shape is Credibl's.
// The server keeps no such company: the match row stores the entity id, and the site comes from what the browser holds.
await p.route('**/api/credibl/answers/c09', async (route) => {
  const res = await route.fetch(); const rows = await res.json()
  const out = rows.map((r) => {
    if (!/\/entities$/.test(r.path)) return r
    const base = r.data.find((e) => e.entity_id === 'cn-china-tungsten-hightech')
    if (!base) return r
    const extra = { ...base, entity_id: 'cn-ninghua-xingluokeng-tungsten-mine', name: 'Ninghua Xingluokeng Tungsten Mine Co.', identifiers: [], roles: [{ site_id: 'cn-xingluokeng', role: 'operator' }] }
    return { ...r, data: [...r.data, extra] }
  })
  return route.fulfill({ response: res, json: out })
})
const body = async () => (await p.locator('body').innerText()).replace(/\s+/g, ' ')
const goto = async (path, id = 'u-analyst-a') => { await p.goto(as(path, id)); await p.waitForSelector('.page-head h1'); await p.waitForTimeout(400) }
const NO = { status: 'no_match', coverage: 'complete', hits: [], listed_kinds: [] }
const LISTED = { status: 'listed', coverage: 'complete', listed_kinds: ['asset_freeze'], hits: [{ list_id: 'uk_sanctions_list', designation_key: 'uk_sanctions_list:T1', match_basis: 'identifier', match_score: '1.00', decision: 'confirmed', counts: true, listed_name_text: { text: 'TEST LISTED PARTY' } }] }
const cand = (entity_id, name, score, basis = 'name', screening = NO) => ({ entity_id, name, country: 'CN', decision: 'needs_review', match_basis: basis, match_score: score, conflict: false, conflict_fields: [], missing_reason: null, screening })
const answer = (id, query, candidates, own = NO) => ({ id, query: { country: 'CN', lei: null, registration: null, supplier_ref: null, ...query }, candidates, candidates_truncated: false, query_screening: own, result: { basis: 'query', entities: [], screening: own } })
const seam = async (queries, rows) => {
  const res = await fetch(`${APP}/api/test/c09-answer`, { method: 'POST', headers: { 'content-type': 'application/json' }, body: JSON.stringify({ queries, answer: { data: rows, meta: { dataset_version: 'c09_entities@2' } } }) })
  if (!res.ok) throw new Error(`c09 seam failed: ${res.status} ${await res.text()}`)
}
const addSupplier = async (name) => p.evaluate(async (n) => {
  const m = await import('/src/prototype/master.ts')
  return m.createSupplier({ name: n, legalName: n, country: 'China', assetType: 'Mine', stage: 'Producing', forms: ['APT'], capacityT: null }, 'C-09 suite')
}, name)

// ===== A. Source health: C-09 connected, with the three lists and their dates =====
await goto('/sources')
{
  const t = await body()
  const row = (t.match(/C-09 Entities[^]*?(?=C-12|$)/) ?? [''])[0]
  ok('A Source health lists C-09 with its dataset version', /c09_entities@2/.test(t), t.slice(t.indexOf('C-09'), t.indexOf('C-09') + 120))
  ok('A and the three lists (US CSL, UK, EU FSF) with the date of the release each was checked against', /US CSL: OK .*2026-12-21|US CSL.*21 Dec 2026/.test(t) && /UK/.test(t) && /EU FSF/.test(t) && !/Published, no reader yet \(API documents awaited\)[^]{0,40}C-09/.test(row))
}

// ===== B. Supplier master: Check with Credibl =====
await goto('/master')
ok('B Risk Analyst: the Check with Credibl button is there and disabled until a supplier is chosen', await p.getByTestId('c09-check').isDisabled())
ok('B there is no "check all": no header checkbox, only one box per supplier', (await p.locator('thead input[type=checkbox]').count()) === 0 && (await p.locator('tbody input[type=checkbox]').count()) > 5)
await p.getByLabel('Choose Ardenne Tungsten Refining to check with Credibl').check()
await p.getByTestId('c09-check').click()
ok('B the click shows the notice that names and identifiers are sent to Credibl', /Supplier names and identifiers are sent to Credibl\./.test(await p.getByTestId('c09-notice').innerText()))
await p.getByRole('button', { name: 'Cancel' }).click()
ok('B Cancel sends nothing', !posts.includes('/api/c09/check') && (await p.getByTestId('c09-notice').count()) === 0)
await p.getByTestId('c09-check').click()
ok('B and the notice shows again on every click', (await p.getByTestId('c09-notice').count()) === 1)
await p.getByTestId('c09-send').click(); await p.waitForSelector('[data-testid="c09-check-msg"]')
ok('B Send makes exactly one check call, for the chosen supplier only', posts.filter((x) => x === '/api/c09/check').length === 1 && /Checked 1 supplier with Credibl/.test(await p.getByTestId('c09-check-msg').innerText()))
for (const [role, id] of [['Executive Viewer', 'u-viewer'], ['Procurement Manager', 'u-manager']]) {
  await goto('/master', id)
  ok(`B ${role}: no Check with Credibl and no boxes`, (await p.getByTestId('c09-check').count()) === 0 && (await p.locator('tbody input[type=checkbox]').count()) === 0)
}

// ===== C. the sanctions block on the profile =====
await goto('/suppliers/A')
{
  const t = (await p.getByTestId('sanctions-block').innerText()).replace(/\s+/g, ' ')
  ok('C the block shows the fixed note', (await p.getByTestId('sanc-fixed-note').innerText()).trim() === 'Ownership chains, people and addresses are not screened.')
  ok('C it names the three lists with the date of each release and the credit line', /US CSL: release of/.test(t) && /UK: release of/.test(t) && /EU FSF: release of/.test(t) && /Open Government Licence/.test(t) && /Financial Sanctions Files/.test(t), t.slice(0, 300))
  ok('C a supplier that Credibl could not screen says Not screened and why, never clear', /Not screened/.test(t) && /holds no result for this supplier/.test(t) && !/No match/.test(t.split('Lists checked')[0]), t.slice(0, 260))
}
await goto('/suppliers/B')
ok('C a supplier never checked says Not screened and that this is not "no match"', /has not been checked with Credibl yet/.test(await p.getByTestId('sanctions-block').innerText()))

// ===== D. suppliers D and N are Simulated, a C-09 result is not =====
await goto('/suppliers/D')
ok('D supplier D (a hand-set match) is labelled Simulated', (await p.getByTestId('sanc-simulated').count()) === 1)
await goto('/suppliers/N')
ok('D supplier N (a hand-set review) is labelled Simulated', (await p.getByTestId('sanc-simulated').count()) === 1)
await goto('/suppliers/C')
ok('D a clear supplier carries no Simulated label', (await p.getByTestId('sanc-simulated').count()) === 0)

// ===== E. matching: a name alone never confirms; a person does; the audit log has it =====
const SITE_NAME = 'Ninghua Xingluokeng Tungsten Mine'
await goto('/suppliers')
const sid = await addSupplier(SITE_NAME)
const q1 = [{ id: sid, name: SITE_NAME, country: 'CN' }]
await seam(q1, [answer(sid, { name: SITE_NAME }, [cand('cn-ninghua-xingluokeng-tungsten-mine', 'Ninghua Xingluokeng Tungsten Mine Co.', '1.00', 'exact_name')])])
await goto('/suppliers')
ok('E a supplier named for the site is NOT linked to the registry by name and country alone', (await p.getByTestId(`producer-score-${sid}`).count()) === 0)
await goto('/review')
{
  const row = p.locator('[data-testid^="c09-review-"]').filter({ hasText: SITE_NAME })
  const t = (await row.innerText()).replace(/\s+/g, ' ')
  ok('E Data review lists the match as Needs review, with the name score, even at 1.00', /Needs review/.test(t) && /score 1\.00/.test(t) && /A name alone never confirms/.test(t) && !/Confirmed/.test(t), t.slice(0, 250))
  ok('E the confirm button waits for a reason', await row.locator('button', { hasText: 'Confirm' }).isDisabled())
  await row.getByLabel(/Reason for/).fill('Registry page, owner and province agree')
  await row.locator('button', { hasText: 'Confirm' }).click(); await p.waitForTimeout(700)
  await p.getByRole('tab', { name: 'All' }).click(); await p.waitForTimeout(300)
  const done = p.locator('[data-testid^="c09-review-"]').filter({ hasText: SITE_NAME })
  ok('E after Confirm the state is "Confirmed by a person" with who and why', /Confirmed by a person/.test(await done.innerText()) && /Registry page, owner and province agree/.test(await done.innerText()), (await done.innerText()).replace(/\s+/g, ' ').slice(0, 200))
}
await goto('/suppliers')
{
  const line = p.getByTestId(`producer-score-${sid}`)
  const t = (await line.innerText().catch(() => '')).replace(/\s+/g, ' ')
  ok('E then /suppliers shows its C-07 producer score as a band (cn-xingluokeng)', /C-07 producer/.test(t) && /band \d/.test(t) && !/No C-07 producer sample/.test(t), t)
  ok('E with the confidence line', /confidence/i.test((await p.getByTestId(`producer-conf-${sid}`).innerText().catch(() => '')) || ''), await p.getByTestId(`producer-conf-${sid}`).innerText().catch(() => 'none'))
}
await goto(`/suppliers/${sid}`)
ok('E and its profile shows the producer risk block and the linked company', (await p.getByTestId('producer-risk').count()) === 1 && /Ninghua Xingluokeng Tungsten Mine Co\./.test(await p.getByTestId('sanc-confirmed').innerText()))
await goto('/audit', 'u-admin')
{
  const t = await body()
  ok('E the audit log has the decision with the user, the match and the reason', /Confirm match: .* \/ cn-ninghua-xingluokeng-tungsten-mine/.test(t) && /Registry page, owner and province agree/.test(t) && /Risk Analyst A/.test(t), t.slice(t.indexOf('Sanctions screening'), t.indexOf('Sanctions screening') + 200))
}

// ===== F. reject holds until a person reopens it =====
const sid2 = await addSupplier('Costa Tungsten Works')
await seam([{ id: sid2, name: 'Costa Tungsten Works', country: 'CN' }], [answer(sid2, { name: 'Costa Tungsten Works' }, [cand('cn-cmoc-group', 'CMOC Group Limited', '0.90')])])
await goto('/review')
{
  const row = p.locator(`[data-testid^="c09-review-"]`).filter({ hasText: 'Costa Tungsten Works' })
  await row.getByLabel(/Reason for/).fill('Different company in another province')
  await row.locator('button', { hasText: 'Reject' }).click(); await p.waitForTimeout(700)
  await p.getByRole('tab', { name: 'All' }).click(); await p.waitForTimeout(300)
  ok('F Reject records the decision (state Rejected)', /Rejected/.test(await p.locator(`[data-testid^="c09-review-"]`).filter({ hasText: 'Costa Tungsten Works' }).innerText()))
  await seam([{ id: sid2, name: 'Costa Tungsten Works', country: 'CN' }], [answer(sid2, { name: 'Costa Tungsten Works' }, [cand('cn-cmoc-group', 'CMOC Group Limited', '0.99')])])
  await goto('/review'); await p.getByRole('tab', { name: 'All' }).click().catch(() => {}); await p.waitForTimeout(300)
  const again = p.locator(`[data-testid^="c09-review-"]`).filter({ hasText: 'Costa Tungsten Works' })
  ok('F a new check with a new score does not bring a rejected match back', /Rejected/.test(await again.innerText()) && /score 0\.99/.test(await again.innerText()), (await again.innerText()).replace(/\s+/g, ' ').slice(0, 200))
}

// ===== G. a listed supplier is flagged, never removed =====
const sid3 = await addSupplier('Lakeside Metals Trading')
await seam([{ id: sid3, name: 'Lakeside Metals Trading', country: 'CN' }], [answer(sid3, { name: 'Lakeside Metals Trading' }, [], LISTED)])
await goto('/suppliers')
{
  const cell = await p.locator('tr', { hasText: 'Lakeside Metals Trading' }).first().innerText()
  ok('G the Supplier dashboard still lists a Listed supplier, with a Listed flag', /Listed/.test(cell), cell.replace(/\s+/g, ' ').slice(0, 160))
}
await goto('/comparison')
for (const id of ['A', sid3]) { if (await p.locator(`select[aria-label="Add a supplier"] option[value="${id}"]`).count()) { await p.selectOption('select[aria-label="Add a supplier"]', id); await p.waitForTimeout(300) } }
{
  const cell = await p.getByTestId(`cmp-sanc-${sid3}`).innerText().catch(() => '')
  const rowN = await p.locator(`[data-testid="cmp-row-${sid3}"]`).count()
  ok('G the Comparison keeps the Listed supplier in the table with a Sanctions column reading Listed', rowN === 1 && /Listed/.test(cell), cell)
}

// ===== H. roles: the three decide, Procurement Manager reads, Executive Viewer is closed out =====
for (const [role, id, can, reads] of [['Data Steward', 'u-steward', true, true], ['Platform Admin', 'u-admin', true, true], ['Procurement Manager', 'u-manager', false, true], ['Executive Viewer', 'u-viewer', false, false]]) {
  await goto(reads ? '/review' : '/review', id)
  const open = await p.locator('[data-testid^="c09-hit-confirm-"], [data-testid^="c09-confirm-"]').count()
  const viewOnly = await p.getByTestId('c09-viewonly').count()
  const onReview = new URL(p.url()).pathname === '/review' && (await p.getByTestId('c09-review').count()) === 1
  const t = reads && !can ? (await p.getByTestId('c09-review').innerText()).replace(/\s+/g, ' ') : ''
  ok(`H ${role}: ${can ? 'has Confirm and Reject' : reads ? 'reads Data review (the possible matches and why), with no Confirm, Reject or Reopen' : 'is closed out of Data review (the flag shows on the screens they see)'}`,
    can ? open > 0 && viewOnly === 0 : reads ? onReview && open === 0 && viewOnly === 1 && /CMOC/.test(t) && (await p.locator('[data-testid^="c09-hit-reject-"], [data-testid^="c09-reject-"], [data-testid^="c09-reopen-"]').count()) === 0 : !onReview && open === 0, `${open} buttons, viewonly ${viewOnly}, on review ${onReview}`)
}

// ===== I. the one possible match on the sandbox: CMOC Group against a UK list entry =====
await goto('/review')
{
  const row = p.getByTestId('c09-hit-cn-cmoc-group')
  const t = (await row.innerText()).replace(/\s+/g, ' ')
  ok('I Data review lists the one possible match: CMOC Group, a UK entry, name score 0.85, Needs review', /CMOC Group Limited/.test(t) && /uk sanctions list/i.test(t) && /name · score 0\.85/.test(t) && /Needs review/.test(t) && /does not mean the company is listed/.test(t), t.slice(0, 300))
  ok('I and it is the only company waiting', (await p.locator('[data-testid^="c09-hit-state-"]').count()) === 1)
  // rows that come from a component are counted like any other (page clean-up, 26 Dec: the table read "0 of 0" under one row)
  const counts = await p.locator('#fold-review-c09 table').evaluateAll((ts) => ts.map((t) => [Number(t.dataset.rows), t.tBodies[0].rows.length]))
  ok('I the screened-companies table counts its one row, and the matched-suppliers table counts all of its rows', counts.length >= 1 && counts[0][0] === 1 && counts.every(([n, rows]) => n === rows && n > 0), JSON.stringify(counts))
}
await goto('/suppliers/A')
// the company layer: the Sandaozhuang site, its operator and owner
await goto('/network', 'u-analyst-a')
// ===== J. company layer on the ownership chain of a registry site =====
{
  const chain = await p.evaluate(async () => {
    const c = await import('/src/data/credibl/c09.ts')
    return c.companiesOfSite('cn-sandaozhuang').map((x) => ({ id: x.entity.entity_id, roles: x.roles }))
  })
  ok('J C-09 links the company CMOC Group to its site cn-sandaozhuang as operator and owner', chain.length === 1 && chain[0].id === 'cn-cmoc-group' && chain[0].roles.includes('operator') && chain[0].roles.includes('owner'), JSON.stringify(chain))
}

// ===== K. a person's decision on Credibl's possible match: Credibl's result stays, the decision shows beside it, never a removal =====
const eff = () => p.evaluate(async () => { const c = await import('/src/data/credibl/c09.ts'); const e = c.effectiveScreening('cn-cmoc-group'); return { status: e.status, credibl: e.credibl, flag: c.flagOf(e.status), hits: e.hits.length } })
await goto('/review')
{
  const row = p.getByTestId('c09-hit-cn-cmoc-group')
  await row.getByLabel(/Reason for CMOC/).fill('CMC is a shipping company, not this miner')
  await row.getByTestId('c09-hit-reject-cn-cmoc-group').click(); await p.waitForTimeout(700)
  await p.getByRole('tab', { name: 'Closed' }).click(); await p.waitForTimeout(300)
  ok('K Cleared reads "Checked: not the listed party"', /Checked: not the listed party/.test(await p.getByTestId('c09-hit-state-cn-cmoc-group').innerText()))
  ok('K Credibl\'s own result still reads Possible match, with the list entry', /Credibl: Possible match/.test(await p.getByTestId('c09-hit-credibl-cn-cmoc-group').innerText()) && /CMC/.test(await p.getByTestId('c09-hit-cn-cmoc-group').innerText()))
  const d = (await p.getByTestId('c09-hit-decision-cn-cmoc-group').innerText()).replace(/\s+/g, ' ')
  ok('K the decision is beside it with who, role, date and reason', /Cleared by Risk Analyst A \(Risk Analyst\), .*CMC is a shipping company, not this miner/.test(d), d)
  const e1 = await eff()
  ok('K the company flag is cleared, not red, and Credibl\'s result and its entry are kept', e1.status === 'cleared' && e1.flag === 'cleared' && e1.credibl === 'possible_match' && e1.hits === 1, JSON.stringify(e1))
  const done = p.getByTestId('c09-hit-cn-cmoc-group')
  await done.getByLabel(/Reason for CMOC/).fill('New evidence from the UK list notice')
  await done.getByTestId('c09-hit-reopen-cn-cmoc-group').click(); await p.waitForTimeout(700)
  ok('K Reopen puts it back to Needs review', (await eff()).status === 'possible_match')
  const row2 = p.getByTestId('c09-hit-cn-cmoc-group')
  await p.getByRole('tab', { name: 'Open' }).click(); await p.waitForTimeout(300)
  await row2.getByLabel(/Reason for CMOC/).fill('The UK entry names the company address')
  await row2.getByTestId('c09-hit-confirm-cn-cmoc-group').click(); await p.waitForTimeout(700)
  await p.getByRole('tab', { name: 'Closed' }).click(); await p.waitForTimeout(300)
  const e2 = await eff()
  ok('K Confirmed reads a red Listed flag; Credibl\'s result is still Possible match', e2.status === 'listed' && e2.flag === 'listed' && e2.credibl === 'possible_match', JSON.stringify(e2))
  ok('K and the registry still lists the company (never a removal)', (await p.evaluate(async () => (await import('/src/data/credibl/c09.ts')).entityById('cn-cmoc-group') !== null)))
  ok('K the confirm shows who, role and reason beside Credibl\'s result', /Confirmed by Risk Analyst A \(Risk Analyst\).*The UK entry names the company address/.test((await p.getByTestId('c09-hit-decision-cn-cmoc-group').innerText()).replace(/\s+/g, ' ')))
}
await goto('/audit', 'u-admin')
{
  const t = await body()
  ok('K the audit log has the reject, the reopen and the confirm of the list entry', /Reject list entry: cn-cmoc-group/.test(t) && /Reopen list entry: cn-cmoc-group/.test(t) && /Confirm list entry: cn-cmoc-group/.test(t) && /CMC is a shipping company/.test(t))
}

// ===== L. the decision pack records the C-09 dataset version, the result and the match decision =====
{
  const rec = await p.evaluate(async (id) => { const c = await import('/src/data/credibl/c09.ts'); const v = await import('/src/data/credibl/versions.ts'); return { s: c.packScreening(id), stamp: v.crediblStamp().find((x) => x.product === 'C-09') ?? null } }, sid)
  ok('L the pack stamp has the C-09 dataset version', rec.stamp?.dataset === 'c09_entities@2', JSON.stringify(rec.stamp))
  ok('L and each supplier line has its result and match decision (who and when)', !!rec.s && /C-09: No match/.test(rec.s.line) && /confirmed by a person/i.test(rec.s.line) && /Risk Analyst A/.test(rec.s.line), rec.s?.line)
}

// ===== M. the registry notice for watched suppliers =====
await goto('/suppliers/A')
await p.getByRole('button', { name: 'Watch this supplier' }).click(); await p.waitForTimeout(400)
// first with no publications available (a 403 or 404 leaves none): nothing is said about the registry
await p.route('**/api/credibl/answers/c05', async (route) => {
  const res = await route.fetch(); const rows = await res.json()
  return route.fulfill({ response: res, json: rows.filter((r) => !r.path.endsWith('/publications')) })
})
await goto('/watchlist')
ok('M with no publications available (403 or 404) the watchlist says nothing about the registry', !/Supplier data updated by Credibl/.test(await body()))
await p.unroute('**/api/credibl/answers/c05')
await p.route('**/api/credibl/answers/c05', async (route) => {
  const res = await route.fetch(); const rows = await res.json()
  const out = rows.map((r) => (r.path.endsWith('/publications') ? { ...r, data: [{ commodity: 'tungsten', dataset_version: 'c05_registry@3', number: 3, product: 'c05_registry', revoked_on: null, status: 'current' }, ...r.data] } : r))
  return route.fulfill({ response: res, json: out })
})
await goto('/watchlist')
ok('M a new registry version raises "Supplier data updated by Credibl (registry version 3)" for a watched supplier', /Supplier data updated by Credibl \(registry version 3\)/.test(await body()), (await body()).slice(0, 200))

ok('no page errors', errors.length === 0, errors.join(' | '))
await finish(browser)
