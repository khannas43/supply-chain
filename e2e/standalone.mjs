// The standalone demo: no server, no database, no sign-in. Every request to /api is blocked and counted, so passing proves nothing
// depends on one. Run against the demo build:  (cd frontend && npm run build:demo && npm run preview:demo)  then
//   APP_URL=http://127.0.0.1:5190 node standalone.mjs
import { APP, launch, reporter } from './lib.mjs'

const { ok, finish } = reporter()
const browser = await launch()
const ctx = await browser.newContext({ viewport: { width: 1440, height: 1000 } })
const p = await ctx.newPage()
const apiCalls = []; const errors = []; const remote = []
await p.route('**/api/**', (r) => { apiCalls.push(r.request().url()); r.abort() })
p.on('request', (r) => { const u = r.url(); if (!u.startsWith(APP) && !u.startsWith('data:') && !u.startsWith('blob:')) remote.push(u) })
p.on('pageerror', (e) => errors.push(String(e)))
p.on('console', (m) => m.type() === 'error' && !/favicon|ERR_FAILED|net::/i.test(m.text()) && errors.push(m.text()))

const PERSONAS = [['Platform Admin', 20], ['Risk Analyst A', 19], ['Data Steward', 19], ['Procurement Manager', 11], ['Executive Viewer', 8]]
await p.goto(`${APP}/`)
await p.getByRole('group', { name: 'Choose a persona' }).waitFor()
ok('opening the demo asks who you are, with no password', (await p.getByRole('button', { name: /^Continue as/ }).count()) === 5 && (await p.locator('input[type=password]').count()) === 0)

for (const [name, screens] of PERSONAS) {
  await p.goto(`${APP}/`)
  const picker = p.getByRole('group', { name: 'Choose a persona' })
  if (await picker.isVisible().catch(() => false)) await p.getByRole('button', { name: `Continue as ${name}` }).click()
  else { await p.locator('.user-trigger').click(); await p.getByRole('menuitemradio', { name: new RegExp(name) }).click() }
  await p.waitForSelector('.page-head h1')
  // open every menu entry that persona has, expanding closed groups first
  for (const g of await p.locator('nav button[aria-expanded="false"]').all()) await g.click().catch(() => {})
  const hrefs = await p.locator('nav a[href]').evaluateAll((as) => as.map((a) => a.getAttribute('href')))
  let opened = 0
  for (const h of [...new Set(hrefs)]) {
    await p.goto(`${APP}${h}`); await p.waitForSelector('.page-head h1', { timeout: 8000 }).catch(() => {})
    if (await p.locator('.page-head h1').count()) opened++
  }
  ok(`${name}: opens all ${screens} screens in the menu with no server`, opened === screens && hrefs.length >= screens - 1, `${opened} opened of ${new Set(hrefs).size} links`)
}

// ---- Source health, which used to need the API ----
await p.goto(`${APP}/`); await p.locator('.user-trigger').click(); await p.getByRole('menuitemradio', { name: /Platform Admin/ }).click()
await p.goto(`${APP}/sources`); await p.waitForSelector('.page-head h1')
ok('Source health lists the sources with their state', (await p.locator('table tbody tr').count()) >= 9 && /Credibl C-03 Trade flows/.test(await p.locator('table').first().innerText()))
await p.getByRole('button', { name: 'Pause' }).first().click(); await p.waitForTimeout(300)
ok('a source can be paused and enabled again', (await p.getByRole('button', { name: 'Enable' }).count()) === 1 && (await p.locator('td .badge', { hasText: 'Paused' }).count()) === 1)
await p.getByRole('button', { name: 'Enable' }).click(); await p.waitForTimeout(200)
await p.getByRole('tab', { name: 'External data' }).click().catch(async () => p.getByText('External data', { exact: true }).click())
await p.waitForTimeout(300)
ok('External data shows values with provenance, for the delivered products only (4 values)', (await p.locator('table tbody tr').count()) === 4)
await p.getByRole('button', { name: 'View' }).first().click()
await p.getByRole('button', { name: 'View original payload' }).click()
ok('the evidence drawer shows the original payload with its checksum', /Sample payload/.test(await p.locator('pre').first().innerText()) && /SHA-256/.test(await p.locator('body').innerText()))
await p.keyboard.press('Escape')
await p.getByText(/Quarantine \(/).first().click()
ok('the quarantine lists three records', (await p.getByText('Quarantine (3)').count()) >= 1)
await p.locator('tbody tr', { hasText: 'Q-1041' }).locator('input').fill('1840')
await p.locator('tbody tr', { hasText: 'Q-1041' }).getByRole('button', { name: /replay/i }).click(); await p.waitForTimeout(300)
ok('a quarantined record can be corrected and replayed, and the count falls', (await p.getByText('Quarantine (2)').count()) >= 1 && (await p.getByText('Resolved by replay').count()) === 1)

// ---- the rest of the prototype still behaves, with nothing on a server ----
await p.goto(`${APP}/access`); await p.waitForSelector('.page-head h1')
await p.getByLabel('Role of risk.analyst.a').selectOption('viewer'); await p.waitForTimeout(200)
await p.goto(`${APP}/audit`); await p.waitForSelector('.page-head h1')
ok('changes are kept and audited in the browser', /risk\.analyst\.a: access changed/.test(await p.locator('tbody').innerText()))
await p.locator('.user-trigger').click(); await p.getByRole('menuitem', { name: 'Choose another persona' }).click()
await p.getByRole('group', { name: 'Choose a persona' }).waitFor()
ok('the menu returns to the persona choice', true)

// labels follow the data (24 Dec): the demo build's bundled Credibl answers read Sample in each screen's strip, and no Credibl producer or product it does not hold is named
for (const path of ['/comparison', '/suppliers', '/network']) {
  await p.goto(`${APP}${path}`)
  const picker = p.getByRole('group', { name: 'Choose a persona' })
  if (await picker.isVisible().catch(() => false)) await p.getByRole('button', { name: 'Continue as Risk Analyst A' }).click()
  await p.waitForSelector('[data-testid="data-strip"]')
  const strip = p.getByTestId('data-strip').first()
  const named = ((await strip.getAttribute('data-credibl')) ?? '').split(',').filter(Boolean)
  ok(`demo ${path}: the strip says the bundled Credibl answers are Sample, never Sandbox or Production`, /Credibl Sample/.test(await strip.innerText()) && !/Credibl (Sandbox|Production)/.test(await strip.innerText()))
  ok(`demo ${path}: the strip names no product the demo build does not hold (C-08, C-09, C-11, C-12)`, !named.some((c) => ['C-08', 'C-09', 'C-11', 'C-12'].includes(c)), named.join(','))
}
await p.goto(`${APP}/suppliers`); await p.waitForSelector('[data-testid="representative-suppliers"]')
ok('demo: the Supplier dashboard has no Credibl producers table (the demo build holds no registry-backed producer list)', (await p.getByTestId('credibl-producers').count()) === 0)

ok('not a single request went to /api', apiCalls.length === 0, apiCalls.slice(0, 3).join(' '))
ok('demo builds make no network request', remote.length === 0, remote.slice(0, 3).join(' '))
ok('no page errors', errors.length === 0, errors.slice(0, 2).join(' | '))
await finish(browser)
