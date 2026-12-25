// Credibl asked for bands only (23 Dec): no role sees a World Monitor (C-07) number. The data label reads Sample (replay), Sandbox or Production (live).
// Runs on the dev server (5180) with the API in replay. Live answers are simulated by rewriting the answers the browser receives; the server side is in pytest.
//   APP_URL=http://127.0.0.1:5180 node bands.mjs
import { APP, as, launch, reporter, resetStores, openSections } from './lib.mjs'

const { ok, finish } = reporter()
await resetStores()
const browser = await launch()
const ctx = await browser.newContext({ viewport: { width: 1440, height: 1000 }, acceptDownloads: true })
const p = await ctx.newPage()
const errors = []; p.on('pageerror', (e) => errors.push(String(e)))
await p.route('**/api/auth/config', (r) => r.fulfill({ json: { mode: 'dev' } }))

// How the browser sees the answers: 'replay' leaves them as served; 'sandbox' and 'production' make them live with that environment.
let view = { env: null, numbers: false }
await p.route('**/api/credibl/answers/*', async (route) => {
  const res = await route.fetch()
  if (!view.env && !view.numbers) return route.fulfill({ response: res })
  const rows = await res.json()
  const out = rows.map((r) => ({
    ...r, ...(view.env ? { mode: 'live' } : {}),
    meta: { ...(r.meta ?? {}), ...(view.env ? { environment: view.env } : {}), c07_numbers: view.numbers,
      ...(r.product === 'c07' ? { inputs: { c02_country_supply: 'c02_country_supply@4', c05_producer_registry: 'c05_producer_registry@12' } } : {}) },
  }))
  return route.fulfill({ response: res, json: out })
})
const body = async () => (await p.locator('body').innerText()).replace(/\s+/g, ' ')
const goto = async (path, id = 'u-analyst-a') => { await p.goto(as(path, id)); await p.waitForSelector('.page-head h1'); await p.waitForTimeout(200); if (/^\/market($|[?#])/.test(path)) await openSections(p) }
const HAS_NUMBER = /\b\d\.\d\b/
const risk = (code) => p.locator(`[data-testid="risk-${code}"]`)
const rt = async (code) => (await risk(code).innerText()).replace(/\s+/g, ' ')

// ===== A. the data label =====
await goto('/market'); await p.waitForSelector('td.heat')
{
  const t = await body()
  ok('A replay: answers are labelled Sample, never Sandbox, Production or Real', /Credibl Sample: C-02/.test(t) && !/Sandbox|Production|Real data|Real:/.test(t))
}
for (const [env, word, other] of [['sandbox', 'Sandbox', 'Production'], ['production', 'Production', 'Sandbox']]) {
  view = { env, numbers: false }
  await goto('/market'); await p.waitForSelector('td.heat')
  const t = await body()
  ok(`A http + ${env}: Market labels the answers ${word} (Credibl ${word}: C-02), not ${other}, Sample or Real`, new RegExp(`Credibl ${word}: C-02`).test(t) && !new RegExp(`Credibl ${other}|Credibl Sample|Real data|Real:`).test(t), (t.match(/(Sample|Sandbox|Production|Real) data: C-\d\d/g) ?? []).join(' | '))
}
view = { env: 'sandbox', numbers: false }
await goto('/sources')
ok('A Source health shows the Sandbox label for C-01', /Sandbox: C-01/.test(await body()) && !/Real: C-01/.test(await body()))
view = { env: null, numbers: false }

// ===== B. bands only, for every role =====
for (const [name, id] of [['Executive Viewer', 'u-viewer'], ['Risk Analyst', 'u-analyst-a'], ['Procurement Manager', 'u-manager'], ['Data Steward', 'u-steward'], ['Platform Admin', 'u-admin']]) {
  await goto('/market', id); await p.waitForSelector('td.heat')
  const cells = (await p.locator('td.heat').allInnerTexts()).map((x) => x.trim())
  ok(`B ${name}: the country table shows rating words only, no numbers`, cells.length > 0 && cells.every((c) => /^(Green|Amber|Red)$/.test(c)), cells.slice(0, 3).join(' | '))
  ok(`B ${name}: China reads Amber with its band and no score`, /Amber · band 3/.test(await rt('CN')) && !HAS_NUMBER.test((await rt('CN')).replace(/\d{1,2} \w{3} \d{4}/g, '')), await rt('CN'))
}
await goto('/market', 'u-admin'); await p.waitForSelector('td.heat')
ok('B the table says why: Credibl asks for bands only', /bands only until a display licence is confirmed/.test(await body()))

// ===== C. confidence, and a null band says why =====
ok('C China: one plain confidence line with what is missing', /Medium confidence: export controls not yet included/.test(await rt('CN')), await rt('CN'))
ok('C Bolivia: confidence names two missing indicators in words, joined with "and"', /confidence: reserve years and export controls not yet included/.test(await rt('BO')), await rt('BO'))
ok('C South Korea: no band, so its reason shows ("Not enough data to score yet"), never 0 or a band', /Not enough data to score yet/.test(await rt('KR')) && !/band \d/.test(await rt('KR')) && !/\b0(\.0)?\b/.test((await rt('KR')).replace(/\d{1,2} \w{3} \d{4}/g, '').replace(/C-\d\d/g, '')), await rt('KR'))
ok('C United Kingdom: the same, never 0', /Not enough data to score yet/.test(await rt('GB')) && !/band \d/.test(await rt('GB')), await rt('GB'))

// ===== D. the price panel lists the benchmarks that have no figures =====
await goto('/market'); await p.waitForSelector('[data-testid="price-catalogue"]')
{
  const cat = (await p.locator('[data-testid="price-catalogue"]').innerText()).replace(/\s+/g, ' ')
  const listed = await p.locator('[data-testid^="series-listed-"]').count()
  ok('D benchmark series with no figures read "Listed by Credibl, no figures (licence needed)"', listed >= 1 && /Listed by Credibl, no figures \(licence needed\)/.test(cat), `${listed} listed`)
  ok('D and show no number or comparison for them', (await p.locator('[data-testid^="series-listed-"]').evaluateAll((els) => els.every((e) => !/\d/.test(e.closest('tr').children[3].innerText)))))
}

// ===== E. the requirement wording: 0.885 is the minimum specification =====
await goto('/requirement')
{
  const h = await p.getByTestId('req-assay-help').innerText().catch(() => '')
  ok('E Requirement: assay help text is as agreed', h.trim() === 'Use the assay on your contract or certificate. 0.885 is the minimum specification, used only when you have no assay.', h)
}
await goto('/suppliers/A')
{
  ok('E the conversion working repeats the help text and labels the basis the minimum specification', /Basis: minimum specification/.test(await p.getByTestId('conv-basis').first().innerText()) && (await p.getByTestId('conv-assay-help').count()) >= 1, String(await p.getByTestId('conv-assay-help').count()))
}

// ===== F. decision pack: revision and inputs recorded, no computed time, no numbers in the CSV =====
view = { env: 'sandbox', numbers: false }
await goto('/decision'); await p.waitForSelector('#rec'); await p.selectOption('#rec', { index: 1 }); await p.fill('#why', 'Lowest landed cost with green ratings on every dimension.')
await p.getByRole('button', { name: 'Submit for review' }).click(); await p.waitForTimeout(300)
await goto('/decision', 'u-manager'); await p.waitForSelector('#rec')
await p.getByRole('button', { name: 'Confirm the comparison and pack' }).click()
await p.getByRole('button', { name: /Issue pack version 1/ }).click(); await p.waitForTimeout(500)
await goto('/decision', 'u-manager'); await p.getByRole('button', { name: 'Open', exact: true }).first().click(); await p.waitForTimeout(400)
{
  const list = (await p.getByTestId('pack-credibl-versions').innerText()).replace(/\s+/g, ' ')
  const c07 = (list.match(/C-07[^;]*;[^]*?(?= C-0\d|$)/) ?? [''])[0]
  ok('F the pack records each score revision and the data versions the scores were built from', /revisions AT 1.*CN 1/.test(list) && /built from .*c02_country_supply c02_country_supply@4/.test(list), list.slice(0, 400))
  ok('F and no "computed" time for C-07', !/computed/i.test(c07), c07.slice(0, 200))
}
{
  const btn = p.getByRole('button', { name: 'CSV', exact: true }).first()
  const [dl] = await Promise.all([p.waitForEvent('download'), btn.click()])
  const chunks = []; for await (const c of await dl.createReadStream()) chunks.push(c)
  const csv = Buffer.concat(chunks).toString('utf8')
  const lines = csv.split('\n').filter((l) => /^"[^"]+","(Conflict intensity at origin|Origin concentration|Route and chokepoint risk)/.test(l))
  ok('F the CSV carries C-07 metrics as ratings only (no numbers)', lines.length >= 3 && lines.every((l) => /^"[^"]*","[^"]*","(Green|Amber|Red|Unknown|Withheld|Not available[^"]*)"/.test(l)), lines.map((l) => l.slice(0, 100)).join(' // '))
  ok('F the CSV rows for the data label say Sandbox, not Real', !/\bReal\b/.test(csv))
}

ok('no page errors', errors.length === 0, errors.join(' | '))
await finish(browser)
