// 5180: screens read stored C-01 and C-02 answers from the API. Same figures as the bundled samples.
//   APP_URL=http://127.0.0.1:5180 node credibl-read.mjs
import { APP, launch, reporter } from './lib.mjs'

const { ok, finish } = reporter()
const browser = await launch()
const p = await (await browser.newContext({ viewport: { width: 1440, height: 1000 } })).newPage()
const errors = []; p.on('pageerror', (e) => errors.push(String(e)))
const calls = []
p.on('request', (r) => { const u = r.url(); if (/credibl/i.test(u) || /\/api\//.test(u)) calls.push(u) })
const goto = async (path, as = 'u-analyst-a') => { await p.goto(`${APP}${path}${path.includes('?') ? '&' : '?'}as=${as}`); await p.waitForSelector('.page-head h1') }

await goto('/market')
await p.waitForSelector('[data-testid="reserve-years"]')
const t = (await p.locator('body').innerText()).replace(/\s+/g, ' ')
ok('Market reads stored C-02: China reserves 2,500,000 t W and production 67,000 t W', /2,500,000 t W/.test(t) && /67,000 t W/.test(t), t.slice(0, 200))
ok('Market labels replayed answers Sample, never Real sample answers', /Sample answers/.test(t) && /Sample data: C-02/.test(t) && !/Real sample answers/.test(t) && !/Real data: C-02/.test(t))
ok('Kazakhstan reserves stay missing, never 0', /Not available: the source prints NA/.test(await p.locator('[data-testid="reserve-years"] tr', { hasText: 'Kazakhstan' }).innerText()))
ok('the page called the stored-answer API', calls.some((u) => /\/api\/credibl\/answers\/c0[12]/.test(u)), calls.filter((u) => /credibl/.test(u)).join(' '))
ok('the page did not call Credibl itself', !calls.some((u) => /credibl-replay|\/v1\/commodities/.test(u) && !/\/api\//.test(u)))

await goto('/suppliers/A')
await p.waitForSelector('[data-testid="conversion-working"]')
const cw = (await p.locator('[data-testid="conversion-working"]').innerText()).replace(/\s+/g, ' ')
ok('C-01 conversion uses 0.885 from the stored form', /1 t APT × 0.885 = 0.885 t WO3/.test(cw), cw.slice(0, 160))
ok('C-01 is labelled Sample while replayed', /Sample: C-01/.test(cw) && !/Real: C-01/.test(cw), cw.slice(0, 80))

await goto('/sources', 'u-steward')
await p.waitForSelector('[data-testid="dataset-versions"]')
const dv = (await p.locator('[data-testid="dataset-versions"]').innerText()).replace(/\s+/g, ' ')
ok('Source health shows stored dataset versions', /c01_reference@1\.0\.0/.test(dv) && /c02_country_supply@1/.test(dv) && /Sample: C-01, C-02/.test(dv), dv.slice(0, 200))

ok('no page error', errors.length === 0, errors.join(' | '))
await finish(browser)
