// C-08 export controls, C-11 sea routes and C-12 site hazards (24 Dec). Dev suite: the dev server (5180) with the API in replay, dev sign-in, test endpoints on.
// The replay holds Credibl's saved answers for the three products. They are evidence beside a rating: none of them may change a band or a rank.
//   APP_URL=http://127.0.0.1:5180 node exports.mjs
import { APP, as, launch, reporter, resetStores, openSections } from './lib.mjs'

const { ok, finish } = reporter()
await resetStores()
const browser = await launch()
const ctx = await browser.newContext({ viewport: { width: 1440, height: 1000 } })
const p = await ctx.newPage()
const errors = []; p.on('pageerror', (e) => errors.push(String(e))); p.on('console', (m) => m.type() === 'error' && !/404|favicon|403|409/i.test(m.text()) && errors.push(m.text()))
await p.route('**/api/auth/config', (r) => r.fulfill({ json: { mode: 'dev' } }))
// C-09 is left out here so a supplier links to a registry site by the old rule (same country, same name): the profile then has a site to show hazards for.
await p.route('**/api/credibl/answers/c09', (r) => r.fulfill({ json: [] }))
const A = 'u-analyst-a'
const body = async () => (await p.locator('body').innerText()).replace(/\s+/g, ' ')
const goto = async (path, id = A) => { await p.goto(as(path, id)); await p.waitForSelector('.page-head h1'); await p.waitForTimeout(600); if (/^\/market($|[?#])/.test(path)) await openSections(p) }

// ===== A. Source health: the three products are connected, with versions, sources and dates; a stale source says so =====
await goto('/sources')
{
  await p.evaluate(() => document.querySelectorAll('select').forEach((s) => { if ([...s.options].some((o) => o.value === '50')) { s.value = '50'; s.dispatchEvent(new Event('change', { bubbles: true })) } }))
  await p.waitForTimeout(400)
  const t = await body()
  ok('A Source health names C-08 with its dataset version', /c08_export_controls@1/.test(t), t.slice(t.indexOf('C-08'), t.indexOf('C-08') + 160))
  ok('A and C-11 and C-12 with theirs', /c11_sea_routes@1/.test(t) && /c12_site_hazard@2/.test(t))
  ok('A the Chinese customs source (GACC) is shown as stale', /cn_gacc: [A-Za-z ]*Stale|cn_gacc.{0,60}Stale/.test(t), (t.match(/cn_gacc.{0,100}/) ?? [''])[0])
  ok('A each says its method is proposed by Credibl', (t.match(/proposed by Credibl/g) ?? []).length >= 3)
}

// ===== B. Supplier profile: the site hazards table for a supplier linked to a registry site =====
const sup = await p.evaluate(async () => {
  const m = await import('/src/prototype/master.ts')
  return m.createSupplier({ name: 'Mittersill', legalName: 'Mittersill', country: 'Austria', assetType: 'Mine', stage: 'Producing', forms: ['APT'], capacityT: null }, 'exports suite')
})
await goto(`/suppliers/${sup.id ?? sup}`)
{
  const rows = p.locator('[data-testid="site-hazards"] tbody tr')
  ok('B the profile has a Site hazards table of eleven rows: ten hazards and water scarcity', (await rows.count()) === 11, String(await rows.count()))
  ok('B water scarcity is one of them', (await p.getByTestId('hazard-water_scarcity').count()) === 1)
  const levels = await rows.evaluateAll((trs) => trs.map((r) => [r.getAttribute('data-testid'), r.querySelectorAll('td')[1].innerText.trim()]))
  const missing = levels.filter(([, t]) => /^No level/.test(t))
  ok('B a hazard Credibl has no level for says why, and is never read as "Very low"', missing.length >= 1 && missing.every(([, t]) => /^No level: .{3,}/.test(t) && !/Very low/i.test(t)), JSON.stringify(missing))
  ok('B a hazard with a level shows it in words', levels.some(([, t]) => /^(Very low|Low|Medium|High)$/.test(t)), JSON.stringify(levels.slice(0, 4)))
  const first = await p.getByTestId('hazard-earthquake').innerText()
  ok('B each row has its source and its date', /ThinkHazard/.test(first) && /20\d\d-\d\d-\d\d/.test(first), first.replace(/\s+/g, ' '))
  ok('B the table says the method is proposed and changes no rating', /proposed/.test(await p.getByTestId('site-hazards').innerText()) && /do not change the supplier's rating/.test(await p.getByTestId('site-hazards').innerText()))
  const t = await body()
  ok('B the profile has one line for the supplier country\'s export controls', (await p.getByTestId('export-line').count()) === 1, (await p.getByTestId('export-line').innerText().catch(() => '')))
  ok('B Austria is not covered by C-08: it says so, not "None in force"', /Export controls \(C-08\): Not covered/.test(t) && !/Export controls \(C-08\): None in force/.test(t))
}
// a supplier with no registry site says so
await goto('/suppliers/A')
ok('B a supplier with no linked registry site shows no hazard levels, with the reason', /No registry site is linked/.test(await p.getByTestId('site-hazards').innerText()) && (await p.locator('[data-testid="site-hazards"] tbody tr').count()) === 0)

// ===== C. Supply network: a badge per site for its highest hazard, named on hover =====
await goto('/network')
{
  const badge = p.locator('[data-testid^="site-hazard-"]')
  await badge.first().waitFor({ timeout: 8000 }).catch(() => undefined)
  ok('C the producer sites in the network carry a hazard badge', (await badge.count()) >= 1, String(await badge.count()))
  const title = await badge.first().getAttribute('title').catch(() => '')
  ok('C the badge names the site and the hazards on hover', /highest hazard level is (high|medium|low|very low) \(.*\)/.test(title ?? ''), title ?? '')
  ok('C the badge reads the highest level among the hazards (Nui Phao: high)', /^Hazard: [A-Za-z ]+: high$/.test(await badge.first().innerText().catch(() => '')), await badge.first().innerText().catch(() => ''))
}

// ===== D. Comparison: the sea-route column, worst chokepoint status on the main route =====
const rankOf = async () => p.evaluate(() => [...document.querySelectorAll('table.rank tbody tr')].map((r) => { const td = r.querySelectorAll('td'); return `${td[0].innerText.trim()}|${td[1].innerText.split('\n')[0]}|${td[3].innerText.replace(/\s+/g, ' ').slice(0, 24)}` }))
await goto('/requirement')
await p.fill('#r-del', 'Felixstowe')
await goto('/comparison')
await p.selectOption('select[aria-label="Add a supplier"]', 'G'); await p.waitForTimeout(400)
{
  ok('D the table has a Sea route (C-11) column', (await p.locator('th', { hasText: 'Sea route (C-11)' }).count()) === 1)
  const g = (await p.getByTestId('route-G').innerText()).replace(/\s+/g, ' ')
  ok('D China to Felixstowe: the worst status on the main route, with the chokepoint named', /^(Severely reduced|Reduced|Elevated|Normal) at [A-Z][A-Za-z\' -]+ \(20\d\d-W\d\d\)$/.test(g), g)
  ok('D the lane CN-GB has three chokepoints, two elevated and one normal: the worst is Elevated, not Normal', /^Elevated at/.test(g), g)
  const a = (await p.getByTestId('route-A').innerText()).replace(/\s+/g, ' ')
  ok('D Austria to Felixstowe has no saved lane: "No lane covered", never "Normal"', a === 'No lane covered', a)
}
await goto('/requirement')
await p.fill('#r-del', 'Rotterdam (representative)')
await goto('/comparison')
await p.selectOption('select[aria-label="Add a supplier"]', 'G').catch(() => undefined); await p.waitForTimeout(300)
{
  const g = (await p.getByTestId('route-G').innerText()).replace(/\s+/g, ' ')
  ok('D China to Rotterdam: no lane is saved, so "No lane covered"', g === 'No lane covered', g)
}

// ===== E. Market overview: the export-controls column per country =====
await goto('/market')
{
  await p.waitForSelector('[data-testid="risk-CN"]')
  const cn = (await p.getByTestId('export-CN').innerText()).replace(/\s+/g, ' ')
  ok('E China: a measure in force, its kind, authority and date', /(Export ban|Quota|Allocation order|Licence requirement).*MOFCOM \(China\).*from 20\d\d-\d\d-\d\d/.test(cn), cn)
  ok('E China: the kind is the one Credibl reports (a licence requirement on all destinations)', /Licence requirement/.test(cn) && /to all destinations/.test(cn), cn)
  const vn = (await p.getByTestId('export-VN').innerText().catch(() => 'missing')).replace(/\s+/g, ' ')
  ok('E Vietnam has no C-08 answer: "Not covered", never "None in force"', vn === 'Not covered', vn)
  ok('E the column header says the method is proposed', /proposed/.test((await p.locator('th', { hasText: 'Export measures in force (C-08)' }).first().getAttribute('title')) ?? ''))
}

// ===== F. A measure that has ended is "None in force" for a covered country (the answer is changed in the browser) =====
await p.route('**/api/credibl/answers/c08', async (route) => {
  const res = await route.fetch(); const rows = await res.json()
  return route.fulfill({ response: res, json: rows.map((r) => (/\/measures$/.test(r.path) ? { ...r, data: r.data.map((m) => (m.issuer_country === 'CN' ? { ...m, ends_on: '2020-01-01' } : m)) } : r)) })
})
await goto('/market')
{
  await p.waitForSelector('[data-testid="risk-CN"]')
  const cn = (await p.getByTestId('export-CN').innerText()).replace(/\s+/g, ' ')
  ok('F China with every measure ended: "None in force" (it is covered)', cn === 'None in force', cn)
  const vn = (await p.getByTestId('export-VN').innerText().catch(() => 'missing')).replace(/\s+/g, ' ')
  ok('F Vietnam is still "Not covered"', vn === 'Not covered', vn)
}
await p.unroute('**/api/credibl/answers/c08')

// ===== G. Stress test: the evidence panel of Chinese measures in force, each linked to its notice =====
await goto('/stress')
{
  const panel = p.getByTestId('china-measures')
  ok('G the stress test has an evidence panel of Chinese measures in force', (await panel.count()) === 1)
  const t = (await panel.innerText()).replace(/\s+/g, ' ')
  ok('G it names items, destinations, end users, quantity and dates', /items/i.test(t) && /destinations/i.test(t) && /end users/i.test(t) && /quantity/i.test(t) && /dates/i.test(t) && /from 20\d\d-\d\d-\d\d/.test(t), t.slice(0, 200))
  ok('G every row links to its notice', (await panel.locator('tbody tr').count()) >= 1 && (await panel.locator('tbody tr a[href^="http"]').count()) === (await panel.locator('tbody tr').count()), `${await panel.locator('tbody tr a').count()} links`)
  ok('G the scenario stays a labelled what-if, and the panel says the measures do not set its severity', /what-if/.test(t) && /do not set its severity/.test(t))
  ok('G the scenario above it is still labelled Simulated', (await p.getByText('Simulated').count()) >= 1)
}

// ===== H. None of them changes a band or a rank: the same comparison with the three answers removed =====
await goto('/requirement'); await p.fill('#r-del', 'Felixstowe')
await goto('/comparison'); await p.selectOption('select[aria-label="Add a supplier"]', 'G').catch(() => undefined); await p.waitForTimeout(300)
const before = await rankOf()
for (const k of ['c08', 'c11', 'c12']) await p.route(`**/api/credibl/answers/${k}`, (r) => r.fulfill({ json: [] }))
await goto('/comparison'); await p.waitForTimeout(500)
{
  const after = await rankOf()
  ok('H the ranking and the overall bands are the same without C-08, C-11 and C-12', before.length >= 6 && JSON.stringify(before) === JSON.stringify(after), `${before.join(' ; ')}  VS  ${after.join(' ; ')}`)
  ok('H without them there is no route column and no extra cell', (await p.locator('th', { hasText: 'Sea route (C-11)' }).count()) === 0 && (await p.locator('[data-testid^="route-"]').count()) === 0)
}
for (const k of ['c08', 'c11', 'c12']) await p.unroute(`**/api/credibl/answers/${k}`)

// ===== I. The decision pack records the three versions and what was shown =====
await goto('/requirement'); await p.fill('#r-del', 'Felixstowe')
await goto('/decision'); await p.waitForSelector('#rec')
await p.selectOption('#rec', { index: 1 })
await p.waitForTimeout(500)
{
  const t = (await body())
  ok('I the pack lists the C-08, C-11 and C-12 dataset versions', /C-08 c08_export_controls@1/.test(t) && /C-11 c11_sea_routes@1/.test(t) && /C-12 c12_site_hazard@2/.test(t), t.slice(t.indexOf('Credibl versions'), t.indexOf('Credibl versions') + 200))
  ok('I and what was shown for each supplier considered', (await p.locator('[data-testid^="pack-shown-"]').count()) === 3 && /Shown when this pack was built/.test(t))
  ok('I the shown route for China says the status and the chokepoint', /Gannan Smelting \(China\): Elevated at/.test(t), t.slice(t.indexOf('Shown when'), t.indexOf('Shown when') + 300))
}

ok('no script errors', errors.length === 0, errors.join(' | '))
await resetStores() // the supplier this suite created must not stay for the next suite
await finish(browser)
