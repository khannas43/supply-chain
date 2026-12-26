// Source health and Data & quotes tell the truth about delivery: a product the firm has not delivered is "Not delivered", never Fresh,
// Current or Pulled, and has no counts. The feed-loss demonstration only offers delivered products. Runs on the standalone demo.
//   APP_URL=http://127.0.0.1:5190 node delivery.mjs
import { APP, launch, reporter } from './lib.mjs'

const { ok, finish } = reporter()
const browser = await launch()
const p = await (await browser.newContext({ viewport: { width: 1440, height: 1000 } })).newPage()
const errors = []; p.on('pageerror', (e) => errors.push(String(e)))
const body = async () => (await p.locator('body').innerText()).replace(/\s+/g, ' ')
const goto = async (path, as = 'u-admin') => { await p.goto(`${APP}${path}${path.includes('?') ? '&' : '?'}as=${as}`); await p.waitForSelector('.page-head h1') }
const row = async (text, scope = p.locator('table')) => (await scope.locator('tr', { hasText: text }).first().innerText()).replace(/\s+/g, ' ')
const UNDELIVERED = ['C-08', 'C-10', 'C-11', 'C-12']
const DELIVERED = ['C-02', 'C-03', 'C-04', 'C-05', 'C-07']

// ---- Source health ----
await goto('/sources'); await p.waitForSelector('table tbody tr')
for (const c of UNDELIVERED) {
  const r = await row(`Credibl ${c} `)
  // CHANGED (expected, not loosened): wording of the page clean-up (26 Dec): nothing stored reads "Not connected"; only C-10 reads "Not delivered by Credibl".
  ok(`Source health: ${c} says it is not connected or not delivered, not Fresh, and keeps its Simulated mode`, (c === 'C-10' ? /Not delivered by Credibl/ : /Not connected/).test(r) && !/\bFresh\b/.test(r) && /Simulated/.test(r), r.slice(0, 160))
}
ok('Source health: those rows say no data has been delivered', (await p.locator('tr', { hasText: 'Credibl C-08 ' }).first().innerText()).includes('None delivered'))
for (const c of DELIVERED) {
  const r = await row(`Credibl ${c} `)
  ok(`Source health: ${c} is loaded from a sample file: mode "Sample file", state "Sample loaded", no attempt time, not "Not delivered"`, /Sample file/.test(r) && /Sample loaded/.test(r) && /No pull: read from a sample file/.test(r) && !/Simulated|Fresh|Not delivered/.test(r) && !/\d{1,2} \w{3}, \d{2}:\d{2} UTC/.test(r), r.slice(0, 200))
}
ok('Source health: the client quote files are untouched', /Client quote files[^]*?Fresh/.test(await row('Client quote files')))

// ---- Data & quotes: the products table ----
await goto('/data'); await p.waitForSelector('table tbody tr')
const products = p.locator('section', { has: p.getByRole('heading', { name: 'Credibl data products' }) }).first()
for (const [label, id] of [['Export-control exposure', 'C-08'], ['Tariff exposure', 'C-10'], ['Site hazard exposure', 'C-12'], ['Route and chokepoint risk', 'C-11']]) {
  const r = await row(label, products)
  // CHANGED (expected, not loosened): "Not connected" for a product with nothing stored; C-10 is "Not delivered by Credibl", expected date to be confirmed (26 Dec).
  ok(`Data & quotes: ${label} (${id}) says it is not connected or not delivered, with no Current or dates`, (id === 'C-10' ? /Not delivered by Credibl/ : /Not connected/).test(r) && (id === 'C-10' ? /expected date to be confirmed/.test(r) : !/expected|Sprint/.test(r)) && !/Current/.test(r) && !/\d{1,2} \w{3} \d{4}/.test(r), r.slice(0, 200))
}
const rc = await row('Commodity reference', products)
ok('Data & quotes: a delivered product keeps its status and dates', /Current|Stale/.test(rc) && /\d{1,2} \w{3} \d{4}/.test(rc) && !/Not delivered/.test(rc), rc.slice(0, 160))
ok('Data & quotes: the route metric (C-11 with C-07) shows its status because of C-11', /Not connected C-11/.test(await row('Route and chokepoint risk', products)))
ok('Data & quotes: the conflict metric (C-07) is still Current or Stale', /(Current|Stale)/.test(await row('Conflict intensity at origin', products)))

// ---- Data & quotes: the Credibl connection ----
const conn = p.locator('section', { has: p.getByRole('heading', { name: 'Credibl connection' }) }).first()
ok('Credibl connection: says how many products are connected, and heads the pull Demonstration', /5 of 9 products connected[^]*Demonstration/i.test(await conn.innerText()))
for (const c of UNDELIVERED) {
  const r = await row(`${c} `, conn)
  ok(`Credibl connection: ${c} says why, with counts shown as a dash, not "Pulled"`, (c === 'C-10' ? /Not delivered by Credibl/ : /Not connected/).test(r) && !/Pulled|All records mapped|Failed/.test(r) && !/\d{2}:\d{2}/.test(r), r.slice(0, 200))
}
for (const c of DELIVERED) {
  const r = await row(`${c} `, conn)
  ok(`Credibl connection: ${c} still shows its pull and its counts`, /Pulled/.test(r) && /All records mapped|sent to the quarantine/.test(r) && /\d{2}:\d{2}/.test(r), r.slice(0, 200))
}
await p.getByRole('button', { name: 'Run a pull now' }).click()
ok('A pull covers only delivered products', /5 feeds pulled, 0 failed/.test(await p.locator('#sync-result').innerText()))
ok('the field mapping can still be read for a product that is not delivered (it is the planned mapping)', (await p.locator('#cc-feed option').count()) === 9)
await p.locator('#cc-feed').selectOption('C-04')
const map = await conn.innerText()
ok('C-04 mapping is the draft v0.1 prices list: monthly EUR proxy, trend only, no APT benchmark', /\/v1\/commodities\/tungsten\/prices/.test(map) && /eu_import_uv_ferro_tungsten/.test(map) && /EUR/.test(map) && /t_product/.test(map) && /trend/.test(map) && !/usd_per_mtu|428\.5|prices\/references/.test(map), map.slice(0, 240))
await p.locator('#cc-feed').selectOption('C-08')
ok('a product with no pull demonstration has no invented endpoint and no mention of a draft', /No pull demonstration for this product/.test(await conn.innerText()) && !/draft v0|in the draft/i.test(await conn.innerText()) && !/\/v1\//.test(await p.getByTestId('cc-undelivered').innerText()))

// ---- the feed-loss demonstration is for delivered products only ----
const demo = await p.getByRole('group', { name: 'Credibl feeds' }).innerText()
ok('Feed loss demonstration: offers the delivered products only', DELIVERED.every((c) => demo.includes(c)) && UNDELIVERED.every((c) => !demo.includes(c)), demo.replace(/\s+/g, ' '))
await p.getByRole('button', { name: /C-07/ }).first().click(); await p.waitForTimeout(250)
let t = await body()
ok('Feed loss demonstration: losing a delivered feed still works', /A data feed is lost/.test(t))
await goto('/sources'); await p.waitForSelector('table tbody tr')
ok('Source health: the lost delivered feed fails, and the undelivered rows are unchanged', /Failing/.test(await row('Credibl C-07 ')) && /Not connected/.test(await row('Credibl C-08 ')))
await goto('/data'); await p.getByRole('button', { name: 'Run a pull now' }).click()
ok('With a delivered feed lost, a pull fails for it and the other delivered feeds carry on', /4 feeds pulled, 1 failed/.test(await p.locator('#sync-result').innerText()))
await p.getByRole('button', { name: /C-07/ }).first().click(); await p.waitForTimeout(250)
// a loss saved in this browser for a product that was never delivered is dropped
await p.evaluate(() => localStorage.setItem('proto.feedloss.v1', JSON.stringify({ 'C-08': { since: '2026-11-01T00:00:00.000Z', by: 'x' } })))
await goto('/data'); t = await body()
ok('A stale loss recorded for an undelivered product is ignored', !/A data feed is lost|data feeds are lost/.test(t))

// ---- nothing seeded refers to an undelivered product as if it ran ----
await p.evaluate(() => { localStorage.removeItem('proto.standalone.v1'); localStorage.removeItem('proto.feedloss.v1') })
await goto('/sources'); await p.waitForSelector('table tbody tr')
const tabText = async (name) => { await p.getByRole('tab', { name }).click().catch(async () => { await p.getByRole('button', { name }).first().click() }); await p.waitForTimeout(400); return body() }
t = await tabText(/^Runs/)
ok('Runs: only delivered products have runs', /run-20/.test(t) && UNDELIVERED.every((c) => !new RegExp(`Credibl ${c}\\b`).test(t)), t.slice(0, 120))
t = await tabText(/^Quarantine/)
ok('Quarantine: the seeded items are for delivered products (C-03, C-05), and none for an undelivered one', /Q-1041/.test(t) && /Q-1042/.test(t) && /Q-1043/.test(t) && /C-05 Producer and asset registry/.test(t) && UNDELIVERED.every((c) => !new RegExp(`Credibl ${c}\\b`).test(t)), t.slice(0, 200))
t = await tabText(/^Dead letter/)
ok('Dead letter: the seeded item is for a delivered product (C-03 trade flows)', /D-9001/.test(t) && /C-03 Trade flows/.test(t) && UNDELIVERED.every((c) => !new RegExp(`Credibl ${c}\\b`).test(t)), t.slice(0, 200))
t = await tabText(/^External data/)
ok('External data: no values from a product that was never delivered', UNDELIVERED.every((c) => !t.includes(c)) && !/Export licence required|Duty 25%|Delay 6 days|Flood hazard moderate/.test(t), t.slice(0, 200))

// ---- a pack issued from here on uses the same words; a pack already issued keeps the words it was issued with ----
const issuePack = async () => {
  await goto('/decision'); await p.waitForSelector('#rec'); await p.selectOption('#rec', { index: 1 }); await p.fill('#why', 'Lowest landed cost with green ratings on every dimension.')
  await p.getByRole('button', { name: 'Submit for review' }).click()
  await goto('/decision', 'u-analyst-a'); await p.getByRole('button', { name: 'Confirm the comparison and pack' }).click()
  await p.getByRole('button', { name: /Issue pack version 1/ }).click()
  await p.getByRole('button', { name: 'Open', exact: true }).first().click(); await p.waitForTimeout(400)
}
await p.evaluate(() => localStorage.removeItem('proto.decision.v2'))
await issuePack(); t = await body()
ok('a new pack marks each invented value with the screen wording, never "Stand-in until"', /Export-control exposure Not connected/.test(t) && /Tariff exposure Not delivered by Credibl/.test(t) && !/Stand-in until|not yet delivered/.test(t))
const before = await p.evaluate(() => {
  const k = 'proto.decision.v2'; const v = JSON.parse(localStorage.getItem(k))
  const pack = v.packs[0].data
  for (const d of pack.detail) for (const m of d.metrics) if (m.standIn) m.standIn = 'Stand-in until C-08'
  pack.gaps = ['Data basis: demonstration. These scores include stand-in values for products not yet delivered: Export-control exposure (C-08). Sanctions screening (C-09) is also a stand-in.']
  localStorage.setItem(k, JSON.stringify(v))
  return JSON.stringify(v.packs)
})
await goto('/decision'); await p.getByRole('button', { name: 'Open', exact: true }).first().click(); await p.waitForTimeout(400); t = await body()
ok('a pack already issued reads as it was issued, and opening it changes nothing stored', /Export-control exposure Stand-in until C-08/.test(t) && /products not yet delivered: Export-control exposure \(C-08\)/.test(t) && before === await p.evaluate(() => JSON.stringify(JSON.parse(localStorage.getItem('proto.decision.v2')).packs)))
ok('no page errors', errors.length === 0, errors.join(' | '))
await finish(browser)
