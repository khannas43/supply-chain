// 5180: screens read stored Credibl answers from the API. Same figures as the bundled samples.
//   APP_URL=http://127.0.0.1:5180 node credibl-read.mjs
import { APP, launch, reporter, openSections } from './lib.mjs'

const { ok, finish } = reporter()
const browser = await launch()
const p = await (await browser.newContext({ viewport: { width: 1440, height: 1000 } })).newPage()
const errors = []; p.on('pageerror', (e) => errors.push(String(e)))
const calls = []
p.on('request', (r) => { const u = r.url(); if (/credibl/i.test(u) || /\/api\//.test(u)) calls.push(u) })
const goto = async (path, as = 'u-analyst-a') => { await p.goto(`${APP}${path}${path.includes('?') ? '&' : '?'}as=${as}`); await p.waitForSelector('.page-head h1'); if (/^\/market($|[?#])/.test(path)) await openSections(p) }

await goto('/market')
await p.waitForSelector('[data-testid="reserve-years"]')
const t = (await p.locator('body').innerText()).replace(/\s+/g, ' ')
ok('Market reads stored C-02: China reserves 2,500,000 t W and production 67,000 t W', /2,500,000 t W/.test(t) && /67,000 t W/.test(t), t.slice(0, 200))
// CHANGED (expected, not loosened): the Market badge "Sample answers" is now the data strip, "Credibl Sample" (owner decision 25 Dec)
// CHANGED (expected, not loosened): one label style, "Credibl Sample: C-02" (page clean-up, 26 Dec)
ok('Market labels replayed answers Sample, never Real sample answers', /Credibl Sample/.test(t) && /Credibl Sample: C-02/.test(t) && !/Real sample answers/.test(t) && !/Real data: C-02/.test(t))
// CHANGED (expected, not loosened): C-03 is asked with no year, so the screen shows Credibl's newest, 2024, with rows (25 Dec); 2025 is not asked for.
ok('Market reads stored C-03: the answered year 2024 with rows, Credibl Sample: C-03, and a missing import is not 0', /Credibl Sample: C-03/.test(t) && !/Real data: C-03/.test(t) && /Import dependency, APT \(HS 2841\.80\), 2024/.test(t) && !/(^| )0 t W\b/.test(t) && (await p.locator('[data-testid="import-dependency"] tbody tr').count()) > 1, t.slice(0, 240))
await p.locator('[data-testid="trade-flows"] tbody tr td:nth-child(4)').first().waitFor()
ok('main trade flows has rows', (await p.locator('[data-testid="trade-flows"] tbody tr').count()) > 0)
ok('Market shows ferro-tungsten volatility labelled trend only, and the APT benchmark is not covered', /Volatility, ferro-tungsten/.test(t) && /trend only/.test(await p.locator('[data-testid="price-volatility"]').innerText()) && /Not covered \(no APT benchmark licensed\)/.test(t))
ok('Kazakhstan reserves stay missing, never 0', /Not available: the source prints NA/.test(await p.locator('[data-testid="reserve-years"] tr', { hasText: 'Kazakhstan' }).innerText()))
ok('the page called the stored-answer API for C-01 to C-07', ['c01', 'c02', 'c03', 'c04', 'c05', 'c07'].every((k) => calls.some((u) => u.includes(`/api/credibl/answers/${k}`))), calls.filter((u) => /credibl/.test(u)).join(' '))
ok('the page did not call Credibl itself', !calls.some((u) => /credibl-replay|\/v1\/commodities/.test(u) && !/\/api\//.test(u)))
ok('no trade value is shown on Market', !/value share|trade value|net weight/i.test(t))

await goto('/network')
await p.locator('[data-layer="corridors"]').check()
await p.locator('.react-flow__edge.link-corridor').first().waitFor({ timeout: 30000 }).catch(() => undefined)
ok('the trade links are on Supply network', (await p.locator('.react-flow__edge.link-corridor').count()) > 0)

await goto('/suppliers/A')
await p.waitForSelector('[data-testid="conversion-working"]')
const cw = (await p.locator('[data-testid="conversion-working"]').innerText()).replace(/\s+/g, ' ')
ok('C-01 conversion uses 0.885 from the stored form', /1 t APT × 0.885 = 0.885 t WO3/.test(cw), cw.slice(0, 160))
ok('C-01 is labelled Sample while replayed', /Credibl Sample: C-01/.test(cw) && !/Real: C-01/.test(cw), cw.slice(0, 80))
ok('an unmatched supplier keeps a headline rating and shows no C-07 producer score', (await p.locator('.rag').count()) > 0 && (await p.locator('[data-testid^="producer-score-"]').count()) === 0)

await goto('/suppliers')
// CHANGED (expected, not loosened): labels follow the data, 24 Dec. The dashboard has a second table (Credibl producers); the supplier counts are the representative suppliers' table, as before.
await p.waitForSelector('[data-testid="representative-suppliers"] tbody tr')
const dashRated = await p.locator('[data-testid="representative-suppliers"] tbody tr .col-headline .rag').count()
const dashRows = await p.locator('[data-testid="representative-suppliers"] tbody tr').count()
ok('dashboard: every listed supplier still has a headline rating', dashRated === dashRows && dashRated > 0, `${dashRated} rated of ${dashRows}`)
ok('dashboard: unmatched suppliers show no producer score', (await p.locator('[data-testid^="producer-score-"]').count()) === 0)

await goto('/comparison')
await p.waitForSelector('table.rank')
const cmpRows = await p.locator('[data-testid^="cmp-row-"]').count()
const cmpRated = await p.locator('[data-testid^="cmp-row-"] td:nth-child(4) .rag').count()
ok('dashboard rated-supplier count is unchanged (21 of 21)', dashRated === 21 && dashRows === 21, `${dashRated} of ${dashRows}`)
ok('comparison rated-supplier count is unchanged (5 of 6 default rows; F stays unranked)', cmpRated === 5 && cmpRows === 6, `${cmpRated} of ${cmpRows}`)

await goto('/sources', 'u-steward')
await p.waitForSelector('[data-testid="dataset-versions"]')
const dv = (await p.locator('[data-testid="dataset-versions"]').innerText()).replace(/\s+/g, ' ')
// CHANGED (expected, not loosened): live fixtures dataset versions, C-01 c01_reference@1.1.0 (was @1.0.0), C-02 c02_country_supply@2 (was @1)
ok('Source health shows stored dataset versions', /c01_reference@1\.1\.0/.test(dv) && /c02_country_supply@2/.test(dv) && /Credibl Sample: C-01, C-02/.test(dv), dv.slice(0, 200))
ok('Source health shows C-03 coverage and usual delay', /C-03 coverage/.test(await p.locator('[data-testid="c03-coverage"]').innerText()) && /usually 3 months behind/.test(await p.locator('[data-testid="c03-coverage"]').innerText()))
const covList = await p.locator('[data-testid="c03-coverage-list"]').innerText()
// CHANGED (expected, not loosened): live coverage delay is 7.5 months (was 8.5); latest month stays 2024-12
ok('Source health lists China latest month from Credibl coverage, with Credibl delay and stale marked', /China: latest month 2024-12/.test(covList) && /7\.5/.test(covList) && /Stale/.test(covList), covList.slice(0, 200))
const rowOf = async (id) => (await p.locator('[data-testid="dataset-versions"] tr', { hasText: new RegExp(`^\\s*${id}`) }).first().innerText()).replace(/\s+/g, ' ')
const c09 = await rowOf('C-09')
// CHANGED (expected, not loosened): C-09 now has a reader (23 Dec brief). The row shows the dataset and the three lists with their release dates, not Stale and "no reader yet".
ok('Source health C-09 is connected, with the dataset version and the US CSL, UK and EU FSF lists with their dates', /c09_entities@2/.test(c09) && /US CSL/.test(c09) && /UK/.test(c09) && /EU FSF/.test(c09) && /21 Dec 2026/.test(c09) && !/Published, no reader yet/.test(c09) && !/Not delivered/.test(c09), c09)
// CHANGED (expected, not loosened): C-08, C-11 and C-12 now have readers (24 Dec brief). Each row shows its dataset version, a method "proposed by Credibl" and its sources with their release dates; a stale source still says Stale. C-10 is still Not delivered.
const c12 = await (async () => { await p.waitForFunction(() => document.body.innerText.includes('c12_site_hazard@2'), null, { timeout: 10000 }).catch(() => undefined); return rowOf('C-12') })()
ok('Source health C-12 is connected: dataset version, proposed method, its three sources with the state Credibl reports (OK in the answer read on 24 Dec; the old sample said Stale)', /c12_site_hazard@2/.test(c12) && /proposed by Credibl/.test(c12) && /thinkhazard/.test(c12) && /wri_aqueduct/.test(c12) && /credibl_hazard_areas/.test(c12) && /thinkhazard: OK/.test(c12), c12)
// C-08, C-11 and C-12 load after first paint, so wait for the last of them before reading its row
await p.waitForFunction(() => ['c08_export_controls@1', 'c11_sea_routes@1', 'c12_site_hazard@2'].every((v) => document.body.innerText.includes(v)), null, { timeout: 10000 }).catch(() => undefined)
const c08r = await rowOf('C-08'), c11r = await rowOf('C-11')
ok('Source health C-08 and C-11 are connected with their dataset versions, and the Chinese customs source is stale', /c08_export_controls@1/.test(c08r) && /cn_gacc: Stale/.test(c08r) && /c11_sea_routes@1/.test(c11r) && !/Not delivered/.test(c08r + c11r), c08r + ' | ' + c11r)
ok('Source health C-10 stays Not delivered', /Not delivered by Credibl/.test(await rowOf('C-10')))

ok('no page error', errors.length === 0, errors.join(' | '))
await finish(browser)
