// World Monitor scores (product C-07) show as bands only for every role, whatever the display tier (Credibl: bands only, 23 Dec).
// (This suite used to expect numbers for the delivery team and for the Business tier; those checks now expect bands only.) Our own dimension and overall scores are not affected. Runs on the standalone demo.
//   APP_URL=http://127.0.0.1:5190 node c07.mjs
import { APP, launch, reporter, openSections } from './lib.mjs'

const { ok, finish } = reporter()
const browser = await launch()
const p = await (await browser.newContext({ viewport: { width: 1440, height: 1000 }, acceptDownloads: true })).newPage()
const errors = []; p.on('pageerror', (e) => errors.push(String(e)))
const body = async () => (await p.locator('body').innerText()).replace(/\s+/g, ' ')
const goto = async (path, as) => { await p.goto(`${APP}${path}${path.includes('?') ? '&' : '?'}as=${as}`); await p.waitForSelector('.page-head h1'); if (/^\/market($|[?#])/.test(path)) await openSections(p) }
const CLIENT = [['Executive Viewer', 'u-viewer'], ['Risk Analyst', 'u-analyst-a'], ['Procurement Manager', 'u-manager']]
const DELIVERY = [['Data Steward', 'u-steward'], ['Platform Admin', 'u-admin']]
const setTier = async (tier) => { await goto('/configuration', 'u-admin'); await p.waitForSelector('#cfg-tier'); if ((await p.locator('#cfg-tier').inputValue()) === tier) return; await p.selectOption('#cfg-tier', tier); await p.locator('section, .card', { has: p.locator('#cfg-tier') }).last().getByRole('button', { name: 'Save', exact: true }).click(); await p.waitForTimeout(400) }
const rowOf = async (label) => (await p.locator('tr', { hasText: label }).first().innerText()).replace(/\s+/g, ' ')
const HAS_NUMBER = /\b\d\.\d\b/
const marketCells = async () => (await p.locator('td.heat').allInnerTexts()).map((x) => x.trim())

await setTier('unconfirmed')

// ---- Market overview: country risk table ----
for (const [name, as] of CLIENT) {
  await goto('/market', as); await p.waitForSelector('td.heat')
  const cells = await marketCells(); const t = await body()
  ok(`${name}: Market overview shows ratings only (no numbers in the country table)`, cells.length > 0 && cells.every((c) => !HAS_NUMBER.test(c)) && /Ratings only/.test(t), cells.slice(0, 4).join(' | '))
}
for (const [name, as] of DELIVERY) {
  await goto('/market', as); await p.waitForSelector('td.heat')
  const cells = await marketCells(); const t = await body()
// CHANGED (expected, not loosened): Credibl: bands only, 23 Dec.
  ok(`${name}: Market overview shows bands only, no numbers`, cells.length > 0 && cells.every((c) => !HAS_NUMBER.test(c)) && /Ratings only/.test(t), cells.slice(0, 4).join(' | '))
}

// ---- supplier profile: metric table ----
for (const [name, as] of CLIENT) {
  await goto('/suppliers/A', as); await p.waitForSelector('table')
  const c07 = [await rowOf('Conflict intensity at origin'), await rowOf('Origin concentration'), await rowOf('Route and chokepoint risk')]
  const own = await rowOf('Quoted lead time')
  ok(`${name}: profile metric table shows the C-07 metrics as ratings only`, c07.every((r) => !HAS_NUMBER.test(r.split(' ').slice(0, 14).join(' ').replace(/\d{1,2} \w{3} \d{4}/g, '').replace(/\bC-\d\d\b/g, ''))), c07.join(' || ').slice(0, 300))
  ok(`${name}: a metric that is not from C-07 keeps its number`, HAS_NUMBER.test(own.replace(/\d{1,2} \w{3} \d{4}/g, '')), own.slice(0, 120))
  ok(`${name}: the supplier's own dimension scores are still numbers`, HAS_NUMBER.test(await body()))
}
for (const [name, as] of DELIVERY) {
  await goto('/suppliers/A', as); await p.waitForSelector('table')
  const r = await rowOf('Conflict intensity at origin')
// CHANGED (expected, not loosened): Credibl: bands only, 23 Dec.
  ok(`${name}: profile metric table shows the C-07 metric as a rating, no number`, !HAS_NUMBER.test(r.split(' ').slice(0, 14).join(' ').replace(/\d{1,2} \w{3} \d{4}/g, '').replace(/\bC-\d\d\b/g, '')), r.slice(0, 160))
}

// ---- Comparison: the metric details drawer ----
for (const [name, as, expectNumber] of [...CLIENT.map(([n, a]) => [n, a, false]), ...DELIVERY.map(([n, a]) => [n, a, false])]) {
  await goto('/comparison', as); await p.waitForSelector('table.rank')
  await p.locator('table.rank tbody tr').first().locator('button.heatbtn').nth(3).click()
  await p.waitForTimeout(300)
  const t = await body(); const hasDrawer = /Conflict intensity at origin/.test(t)
  const seg = (t.match(/Conflict intensity at origin.{0,160}/) ?? [''])[0].replace(/\d{1,2} \w{3} \d{4}/g, '').replace(/\bC-\d\d\b/g, '')
  ok(`${name}: Comparison metric details ${expectNumber ? 'show' : 'do not show'} the C-07 number`, hasDrawer && seg !== '' && HAS_NUMBER.test(seg) === expectNumber, seg.slice(0, 140))
}

// ---- decision pack and CSV ----
await goto('/decision', 'u-analyst-a'); await p.waitForSelector('#rec'); await p.selectOption('#rec', { index: 1 }); await p.fill('#why', 'Lowest landed cost with green ratings on every dimension.')
await p.getByRole('button', { name: 'Submit for review' }).click()
await goto('/decision', 'u-manager'); await p.waitForSelector('#rec')
await p.getByRole('button', { name: 'Confirm the comparison and pack' }).click()
await p.getByRole('button', { name: /Issue pack version 1/ }).click(); await p.waitForTimeout(300)
const csvFor = async (as) => {
  await goto('/decision', as); await p.waitForTimeout(300)
  const btn = p.getByRole('button', { name: 'CSV', exact: true }).first()
  if (!(await btn.count()) || !(await btn.isEnabled())) return null
  const [dl] = await Promise.all([p.waitForEvent('download'), btn.click()])
  const chunks = []; for await (const c of await dl.createReadStream()) chunks.push(c)
  return Buffer.concat(chunks).toString('utf8')
}
const c07Lines = (csv) => csv.split('\n').filter((l) => /^"[^"]+","(Conflict intensity at origin|Origin concentration|Route and chokepoint risk)/.test(l))
const ownLine = (csv) => csv.split('\n').find((l) => /Quoted lead time/.test(l)) ?? ''
const scoreCell = (l) => (l.match(/"([^"]*)"/g) ?? [])[2] ?? ''
for (const [name, as] of [['Procurement Manager', 'u-manager'], ['Risk Analyst', 'u-analyst-a']]) {
  const csv = await csvFor(as)
  if (csv == null) { ok(`${name}: CSV available`, false, 'no CSV button'); continue }
  const lines = c07Lines(csv)
  ok(`${name}: the CSV carries C-07 metrics as ratings only`, lines.length >= 3 && lines.every((l) => /^"[^"]*","[^"]*","(Green|Amber|Red|Unknown|Withheld|Not available[^"]*)"/.test(l)) && lines.some((l) => /"(Green|Amber|Red)"/.test(l)), lines.map((l) => l.slice(0, 110)).join(' // '))
  ok(`${name}: and a metric that is not from C-07 keeps its number`, /"\d\.\d\d"/.test(ownLine(csv)), ownLine(csv).slice(0, 140))
  ok(`${name}: the CSV keeps our own scores (ranking table)`, /\d\.\d/.test(csv.split('\n').find((l) => /Overall|overall/.test(l)) ?? csv))
}
for (const [name, as] of DELIVERY) {
  const csv = await csvFor(as)
  if (csv == null) { ok(`${name}: CSV available`, false, 'no CSV button on this pack'); continue }
  const lines = c07Lines(csv)
// CHANGED (expected, not loosened): Credibl: bands only, 23 Dec.
  ok(`${name}: the CSV carries C-07 metrics as ratings only`, lines.length >= 3 && lines.every((l) => /^"[^"]*","[^"]*","(Green|Amber|Red|Unknown|Withheld|Not available[^"]*)"/.test(l)) && lines.some((l) => /"(Green|Amber|Red)"/.test(l)), lines.map((l) => l.slice(0, 110)).join(' // '))
}
// the pack on screen
await goto('/decision', 'u-manager'); await p.getByRole('button', { name: 'Open', exact: true }).first().click(); await p.waitForTimeout(300)
{
  const t = await body(); const seg = (t.match(/Conflict intensity at origin.{0,60}/) ?? [''])[0]
  ok('Procurement Manager: the issued pack shows the C-07 metric as a rating only', seg !== '' && !HAS_NUMBER.test(seg), seg)
}
await goto('/decision', 'u-admin'); await p.getByRole('button', { name: 'Open', exact: true }).first().click(); await p.waitForTimeout(300)
{
  const t = await body(); const seg = (t.match(/Conflict intensity at origin.{0,60}/) ?? [''])[0]
// CHANGED (expected, not loosened): Credibl: bands only, 23 Dec.
  if (seg) ok('Platform Admin: the issued pack shows the C-07 metric as a rating only', !HAS_NUMBER.test(seg), seg)
}

// ---- even with the Business tier confirmed, every role still sees bands only ----
await setTier('business')
for (const [name, as] of CLIENT) {
  await goto('/market', as); await p.waitForSelector('td.heat')
  const cells = await marketCells()
// CHANGED (expected, not loosened): Credibl: bands only, 23 Dec.
  ok(`${name}: with the Business tier confirmed, Market overview still shows bands only`, cells.length > 0 && cells.every((c) => !HAS_NUMBER.test(c)), cells.slice(0, 3).join(' | '))
  await goto('/suppliers/A', as); await p.waitForSelector('table')
// CHANGED (expected, not loosened): Credibl: bands only, 23 Dec.
  ok(`${name}: and so does the profile metric table`, !HAS_NUMBER.test((await rowOf('Conflict intensity at origin')).split(' ').slice(0, 14).join(' ').replace(/\d{1,2} \w{3} \d{4}/g, '').replace(/\bC-\d\d\b/g, '')))
}
await setTier('unconfirmed')
ok('no page errors', errors.length === 0, errors.join(' | '))
await finish(browser)
