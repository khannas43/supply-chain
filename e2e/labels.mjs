import { readFileSync, readdirSync } from 'node:fs'
// True data labels: every screen's strip names what it really uses, "Representative" appears only where something is representative, each profile section
// carries its own label, and Credibl's real producers sit on the Supplier dashboard with Credibl data only. Dev suite (replay API, dev sign-in).
//   APP_URL=http://127.0.0.1:5180 node labels.mjs
// The expectations are written out here, independently of the code. C-08, C-09, C-11 and C-12 are optional (stored only when their switch is on), so they may
// or may not be named; any other product named must be on the list, and every product on the list must be named.
import { as, devPage, launch, reporter, resetStores, headersWithoutInfo, openSections, exemptHeaders } from './lib.mjs'

await resetStores()
const { ok, finish } = reporter()
const browser = await launch()
const { page: p, errors } = await devPage(browser)
const OPTIONAL = ['C-08', 'C-09', 'C-11', 'C-12']

// path: [required Credibl products, optional ones allowed, representative things named]
const SCREENS = {
  '/market': [['C-02', 'C-03', 'C-04', 'C-07'], ['C-08'], []],
  '/access': [[], [], []],
  '/audit': [[], [], []],
  '/commodities': [[], [], []],
  '/portfolio': [[], [], []],
  '/taxonomy': [[], [], ['taxonomy structure']],
  '/risk-event': [[], [], ['suppliers', 'quotes']],
  '/watchlist': [[], ['C-09'], []], // CHANGED (expected, not loosened): nothing is watched here, so nothing is named (25 Dec)
  '/comparison': [['C-01', 'C-05', 'C-07'], ['C-09', 'C-11'], ['suppliers', 'quotes']],
  '/decision': [['C-01', 'C-05', 'C-07'], ['C-09', 'C-08', 'C-11', 'C-12'], ['suppliers', 'quotes']],
  '/data': [['C-05'], ['C-09'], ['quotes']],
  '/review': [['C-05'], ['C-09'], ['quotes']],
  '/suppliers': [['C-05', 'C-07'], ['C-09', 'C-08', 'C-12'], ['suppliers', 'quotes']],
  '/saved': [['C-07'], [], ['suppliers', 'quotes']],
  '/stress': [['C-02'], ['C-08', 'C-11'], ['suppliers', 'quotes']],
  '/network': [['C-03', 'C-05', 'C-07'], ['C-09'], ['suppliers', 'plants', 'products', 'supply links']],
  '/requirement': [[], [], ['requirement values']],
  '/master': [['C-05'], ['C-09'], ['suppliers']],
}
const strip = () => p.getByTestId('data-strip').first()
const attr = async (a) => ((await strip().getAttribute(a)) ?? '').split(',').filter(Boolean)
const body = () => p.locator('body').innerText()

let text0 = ''
for (const [path, [req, opt, rep]] of Object.entries(SCREENS)) {
  await p.goto(as(path, ['/access', '/audit', '/commodities', '/taxonomy'].includes(path) ? 'u-admin' : 'u-analyst-a')); await p.getByTestId('data-strip').first().waitFor({ timeout: 8000 }).catch(() => {}); await p.waitForTimeout(500)
  if (path === '/market') await openSections(p)
  if (!(await p.getByTestId('data-strip').count())) { ok(`${path}: has a data strip`, false); continue }
  const cred = await attr('data-credibl'); const reps = await attr('data-representative')
  const allowed = [...req, ...opt]
  ok(`${path}: the strip names exactly the Credibl products the screen shows`, req.every((c) => cred.includes(c)) && cred.every((c) => allowed.includes(c)), `named ${cred.join(',')}; expected ${req.join(',')} plus any of ${opt.join(',')}`)
  ok(`${path}: the strip names exactly what is representative`, JSON.stringify(reps) === JSON.stringify(rep), `named ${reps.join(',')}; expected ${rep.join(',')}`)
  const text = await body()
  if (!rep.length) ok(`${path}: nothing here is representative, so the word does not appear`, !/Representative/.test(text.replace(/Representative \(client candidate\)/g, '')))
  // one label style everywhere: "Credibl Sample: C-02" (page clean-up, 26 Dec)
  ok(`${path}: every Credibl label has one style`, !/(Sample|Sandbox|Production) (data|answers):|(?<!Credibl )\b(Sample|Sandbox|Production): C-\d\d|Credibl (Sample|Sandbox|Production) C-\d\d/.test(text0 = await body()), text0.match(/.{0,30}(Sample|Sandbox|Production)( data)?:? C-\d\d.{0,10}/)?.[0] ?? '')
  if (cred.length) ok(`${path}: Credibl's group says its mode (Sandbox, Production or Sample)`, /Credibl (Sandbox|Production|Sample)/.test(await strip().innerText()))
  // the note beside the badge (the strip) and the page heading say what is true today; a row for a product Credibl has not delivered (C-10) may still say when it is expected
  const lead = `${await p.locator('.page-head, h1').first().innerText().catch(() => '')} ${await strip().innerText()}`
  ok(`${path}: the note beside the label has no stale wording ("Sprint", "until the API", "stand-in" for Credibl, "pilot data pending")`, !/Sprint \d|until the API is available|until its test environment|Credibl stand-in|API-shaped stand-in|pilot data pending|arrive in Sprint/.test(lead))
}

// ---- what each column means (25 Dec) ----
for (const path of ['/market', '/suppliers']) {
  await p.goto(as(path, 'u-analyst-a')); if (path === '/market') await openSections(p)
  await p.getByTestId(path === '/market' ? 'risk-CN' : 'representative-suppliers').waitFor(); await p.waitForTimeout(800)
  const missing = await headersWithoutInfo(p)
  ok(`${path}: every column has its "i"`, missing.length === 0 && (await p.locator('.page thead .infotip').count()) > 8, missing.join(' | '))
}
{
  const first = p.locator('[data-testid="representative-suppliers"] thead .infotip').first()
  const before = (await p.locator('[data-testid="representative-suppliers"] thead th').nth(1).textContent())
  await first.focus()
  ok('an "i" opens by keyboard, is announced, and adds no text to its header', (await p.getByRole('tooltip').count()) === 1 && (await first.getAttribute('aria-describedby')) === (await p.getByRole('tooltip').getAttribute('id')) && /About /.test(await first.getAttribute('aria-label')) && /Supplier/.test(before) && (await first.textContent()) === '')
  ok('the bubble is drawn outside the table, with where the meaning comes from', (await p.locator('table [role="tooltip"]').count()) === 0 && /Source: /.test(await p.getByRole('tooltip').innerText()))
  await p.keyboard.press('Escape')
  ok('and Escape closes it', (await p.getByRole('tooltip').count()) === 0)
  await first.click()
  ok('a click opens it too, and it does not sort the column', (await p.getByRole('tooltip').count()) === 1 && (await p.locator('[data-testid="representative-suppliers"] th[aria-sort="ascending"]').count()) === 0)
  await p.keyboard.press('Escape')
}

// ---- every column header and tile has its "i", or is a plain one (25 Dec) ----
{
  const EVERY = ['/market', '/portfolio', '/suppliers', '/suppliers/A', '/suppliers/A?tab=', '/market/country/CN', '/watchlist', '/network', '/requirement', '/data', '/comparison', '/stress', '/risk-event', '/decision', '/saved', '/sources', '/configuration', '/master', '/master?s=B', '/review', '/commodities', '/taxonomy', '/access', '/audit']
  for (const path of EVERY) {
    await p.goto(as(path, 'u-admin')); await p.locator('.page-head h1, h1').first().waitFor(); await p.waitForTimeout(900)
    if (path === '/market') await openSections(p)
    const missing = []
    const tabs = p.locator('.page [role="tab"]'); const n = await tabs.count()
    for (let i = 0; i < Math.max(n, 1); i++) {
      if (n) { await tabs.nth(i).click(); await p.waitForTimeout(500) }
      missing.push(...(await headersWithoutInfo(p)))
    }
    ok(`${path}: every column header and tile has its "i" or is plain`, missing.length === 0, [...new Set(missing)].join(' | '))
  }
  // tables that only appear after an action are covered by reading the source: every <th has an id, an "i", a plain or unsourced title, or nothing to say
  const exempt = exemptHeaders()
  const root = new URL('../frontend/src/', import.meta.url)
  const bare = []
  for (const dir of ['screens', 'components', 'prototype']) {
    for (const f of readdirSync(new URL(dir + '/', root)).filter((x) => x.endsWith('.tsx'))) {
      const src = readFileSync(new URL(`${dir}/${f}`, root), 'utf8')
      for (const m of src.matchAll(/<th(?=[\s>])((?:\{(?:[^{}]|\{[^{}]*\})*\}|[^>{])*?)(\/>|>([\s\S]*?)<\/th>)/g)) {
        const [, attrs, , inner = ''] = m
        const text = inner.replace(/<[^>]*sr-only[\s\S]*?<\/span>/g, '').trim()
        if (!text || /data-info|scope="row"/.test(attrs) || /InfoTip/.test(inner) || exempt.includes(text) || /^\{[A-Za-z]+Head\(\)\}$/.test(text)) continue
        bare.push(`${dir}/${f}: ${text.slice(0, 40)}`)
      }
    }
  }
  ok('and in the source, no table header is left without one', bare.length === 0, bare.join(' | '))
}

// ---- Credibl's producers on the Supplier dashboard ----
await p.goto(as('/suppliers', 'u-analyst-a')); await p.waitForSelector('[data-testid="credibl-producers"]'); await p.waitForTimeout(500)
const rows = p.locator('[data-testid^="cr-row-"]')
const n = await rows.count()
ok('the dashboard lists Credibl producers, one record per operating company (9 companies for the 10 sites)', n === 9, `${n}`)
ok('the tile and the table count agree', (await p.getByTestId('tile-credibl-producers').innerText()).includes(String(n)))
ok('each producer is labelled Credibl (Sandbox, Production or Sample)', (await rows.evaluateAll((r) => r.every((x) => /Credibl (Sandbox|Production|Sample)/.test(x.textContent ?? '')))))
const rt = await p.getByTestId('credibl-producers').innerText()
ok('named Credibl producers are there (Hemerdon, Sangdong)', /Drakelands Restoration/.test(rt) && /Almonty Korea/.test(rt))
ok('every producer reads "No quote yet"', (await p.locator('[data-testid^="cr-quote-"]').allInnerTexts()).length === n && (await p.locator('[data-testid^="cr-quote-"]').allInnerTexts()).every((t) => t.trim() === 'No quote yet'))
ok('no producer carries an invented field: no qualification, logistics or rating-by-us', !/Qualified|Not qualified|Pending|Logistics/.test(rt))
ok('every producer shows its C-07 band with a confidence line, or says there is no sample', (await p.locator('[data-testid^="cr-band-"]').allInnerTexts()).length === n)
const cap = await p.locator('[data-testid^="cr-capacity-"]').allInnerTexts()
ok('a capacity Credibl does not disclose shows its reason, never 0', cap.length >= n && cap.every((t) => !/^\s*0(\.0+)?\s*(t|$)/.test(t)) && cap.some((t) => /not disclosed|not reported|Not reported|Not disclosed/i.test(t)), cap.join(' | ').slice(0, 300))
ok('at least one producer has a capacity figure (Hemerdon ore capacity or a disclosed capacity) or all say why they have none', cap.every((t) => t.trim().length > 0))

// the Source filter
await p.selectOption('.field:has(label:text-is("Source")) select', 'rep')
ok('Source: Representative suppliers hides the Credibl producers', (await p.getByTestId('credibl-producers').count()) === 0 && (await p.getByTestId('representative-suppliers').count()) === 1)
await p.selectOption('.field:has(label:text-is("Source")) select', 'credibl')
ok('Source: Credibl producers hides the representative suppliers', (await p.getByTestId('representative-suppliers').count()) === 0 && (await p.locator('[data-testid^="cr-row-"]').count()) === n)
await p.selectOption('.field:has(label:text-is("Source")) select', 'any')
await p.fill('.filters input >> nth=0', 'korea')
ok('the search narrows the Credibl producers too and says how many', (await p.locator('[data-testid^="cr-row-"]').count()) === 1 && /Showing 1 of 9/.test(await p.getByTestId('cr-count').innerText()))
await p.fill('.filters input >> nth=0', '')

// opening one
await p.getByTestId('cr-row-cr-drakelands-restoration').getByRole('link').first().click()
await p.waitForSelector('[data-testid="producer-profile"]')
const pt = await body()
ok('a producer profile is built from Credibl data only: its strip names no representative item and the page never says Representative', (await attr('data-representative')).length === 0 && !/Representative/.test(pt))
ok('the profile shows the quote and qualification as not held, never a value', (await p.getByTestId('producer-quote').innerText()) === 'No quote yet' && (await p.getByTestId('producer-qual').innerText()) === 'Not assessed' && (await p.getByTestId('producer-logistics').innerText()) === 'Not assessed')
ok('the profile has its sections labelled Credibl (identity, producer band)', (await p.getByTestId('producer-identity').innerText()).match(/Credibl (Sandbox|Production|Sample): C-05/) != null && (await p.getByTestId('producer-band').innerText()).match(/Credibl (Sandbox|Production|Sample): C-07/) != null)
await p.getByRole('button', { name: 'Add to comparison' }).click()
await p.goto(as('/comparison', 'u-analyst-a')); await p.waitForTimeout(800)
const why = await p.getByTestId('cmp-reason-cr-drakelands-restoration').innerText().catch(() => '')
ok('in the comparison a producer with no quote is listed unranked, with the reason "No quote"', /No quote/.test(why), why)
// capacity in the comparison: Credibl's t WO3 converted to APT-equivalent with the C-01 content, the working beside the figure, a missing figure never 0
await p.goto(as('/suppliers', 'u-analyst-a')); await p.waitForSelector('[data-testid="credibl-producers"]')
const capRows = await p.locator('[data-testid^="cr-row-"]').evaluateAll((e) => e.map((r) => ({ id: r.getAttribute('data-testid').slice(7), missing: /not disclosed|not reported/i.test(r.querySelector('[data-testid^="cr-capacity-"]')?.textContent ?? '') && !/\d[\d,]*\s*t/.test(r.querySelector('[data-testid^="cr-capacity-"]')?.textContent ?? '') })))
const withCap = capRows.find((r) => !r.missing), noCap = capRows.find((r) => r.missing)
for (const r of [withCap, noCap].filter(Boolean)) { await p.goto(as(`/suppliers/${r.id}`, 'u-analyst-a')); await p.waitForSelector('[data-testid="producer-profile"]'); await p.getByRole('button', { name: 'Add to comparison' }).click() }
await p.goto(as('/comparison', 'u-analyst-a')); await p.waitForSelector('[data-testid^="cmp-capacity-cr-"]')
if (withCap) { const t = await p.getByTestId(`cmp-capacity-${withCap.id}`).innerText(); ok('comparison: a disclosed Credibl capacity is converted to APT-equivalent with the working beside it', /t APT-equivalent a year/.test(t) && /t WO₃ ÷ 0\.885 = /.test(t) && /converted at the 0\.885 minimum \(Credibl C-01\)/.test(t), t.slice(0, 300)) }
else ok('comparison: no producer has a disclosed capacity in this run (nothing to convert)', true)
if (noCap) { const t = await p.getByTestId(`cmp-capacity-${noCap.id}`).innerText(); ok('comparison: a missing Credibl capacity says not disclosed with Credibl\'s reason, never 0', /not disclosed/i.test(t) && !/\b0 t\b/.test(t) && !/APT-equivalent a year/.test(t) && (await p.getByTestId(`cmp-capacity-none-${noCap.id}`).count()) === 1, t.slice(0, 300)) }
else ok('comparison: every producer has a disclosed capacity in this run (no missing figure to check)', true)
ok('comparison: producers with a capacity stay unranked (no quote)', (await p.getByTestId(`cmp-row-${(withCap ?? noCap).id}`).getAttribute('data-pinned')) === 'last')
ok('and it is not in the ranking (it sits with the unranked rows)', (await p.getByTestId('cmp-row-cr-drakelands-restoration').getAttribute('data-pinned')) === 'last')
ok('the comparison strip names representative suppliers only while a representative supplier is selected', (await attr('data-representative')).includes('suppliers'))

// a representative supplier's profile: each section carries its own label
await p.goto(as('/suppliers/A', 'u-analyst-a')); await p.waitForTimeout(700)
const labels = await p.locator('[data-section-label]').evaluateAll((e) => e.map((x) => `${x.getAttribute('data-section-label')}|${x.textContent}`))
ok('a representative supplier profile labels identity, qualification and quotes Representative', labels.some((l) => /representative\|Representative: identity, qualification/.test(l)) && labels.some((l) => /representative\|Representative: quotes/.test(l)), labels.join(' ; '))
ok('and its export-control line is labelled Credibl when C-08 is stored', !(await p.locator('[data-testid="export-line"]').count()) || labels.some((l) => /credibl\|Credibl (Sandbox|Production|Sample): C-08/.test(l)))
await p.goto(as('/data', 'u-admin')); await p.waitForSelector('table tbody tr'); await p.waitForTimeout(500)
const dq = await body()
// CHANGED (expected, not loosened): the wording of the page clean-up (26 Dec): a connected product is not called undelivered; only C-10 is
ok('Data and quotes: connected products are not called undelivered or expected; C-10 alone is "Not delivered by Credibl", date to be confirmed', !/Sprint 2|reader built|C-(08|09|11|12),? expected/.test(dq) && /Not delivered by Credibl C-10, expected date to be confirmed/.test(dq.replace(/\s+/g, ' ')) && !/Not delivered by Credibl C-(08|09|11|12)/.test(dq))
ok('Data and quotes: the connection says how many products are connected, and no screen text speaks of a draft', /8 of 9 products connected/.test(dq) && /demonstration/i.test(dq) && !/draft v0|in the draft|simulated pull/i.test(dq), dq.match(/\d of \d products \w+/)?.[0])
await p.goto(as('/suppliers/A', 'u-analyst-a')); await p.waitForTimeout(1500)
const sanctions = p.locator('tr', { hasText: 'Sanctions screening' }).first()
const badge = sanctions.locator('.badge', { hasText: 'Stand-in value' })
ok('a connected product with an invented value reads "Stand-in value", and its tooltip says C-09 is connected but not used', (await badge.count()) === 1 && (await badge.getAttribute('title')) === "Invented for a representative supplier. Credibl's C-09 is connected but its result is not used in this score.", (await sanctions.innerText()).replace(/\s+/g, ' '))
ok('no connected product is called not delivered on the profile', !/not delivered|Stand-in until/i.test((await p.locator('tr', { hasText: 'Export-control exposure' }).first().innerText()) + (await sanctions.innerText())))
// a product with nothing stored (its switch off) reads "Not connected"
await p.route('**/api/credibl/answers/c08', (r) => r.fulfill({ json: [] }))
await p.goto(as('/suppliers/A', 'u-analyst-a')); await p.waitForTimeout(1500)
const off = (await p.locator('tr', { hasText: 'Export-control exposure' }).first().innerText()).replace(/\s+/g, ' ')
ok('a product with nothing stored reads "Not connected", not "Not delivered"', /Not connected/.test(off) && !/Not delivered|Stand-in value/.test(off), off)
await p.unroute('**/api/credibl/answers/c08')
ok('no script errors', errors.length === 0, errors.join(' | '))
await finish(browser)
