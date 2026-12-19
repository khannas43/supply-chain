// Demo build (5190): performance check uses simulated suppliers in memory only; they must not appear on main screens afterward.
import { APP, as, launch, reporter } from './lib.mjs'

const { ok, finish } = reporter()
const browser = await launch()
if (!/:5190\b/.test(APP)) {
  console.error('many-demo.mjs requires the 5190 demo build')
  process.exit(2)
}

const A = 'u-steward'
const ctx = await browser.newContext({ viewport: { width: 1440, height: 1000 } })
const p = await ctx.newPage()
await p.route('**/api/auth/config', (r) => r.fulfill({ json: { mode: 'dev' } }))
await p.goto(as('/configuration', A)); await p.waitForSelector('.page')

const before = await p.evaluate(() => JSON.parse(sessionStorage.getItem('proto.selection.v4') ?? '{"selected":[]}').selected)

await p.getByRole('button', { name: 'Run the check' }).click()
await p.waitForSelector('#perf-verdict')
await p.waitForTimeout(300)

const rows = await p.locator('table[aria-label="Performance results"] tbody tr').evaluateAll((trs) =>
  trs.filter((r) => /^\d+$/.test((r.querySelector('td')?.textContent ?? '').trim())).map((r) => {
    const tds = [...r.querySelectorAll('td')]
    return { n: tds[0]?.textContent?.trim(), ms: tds[1]?.textContent?.trim() }
  }))
for (const r of rows) console.log(`PERF_ROW ${r.n} ${r.ms}`)

ok('performance check shows six supplier sizes', rows.length === 6, rows.map((r) => r.n).join(','))

for (const path of ['/suppliers', '/comparison', '/decision']) {
  await p.goto(as(path, A)); await p.waitForSelector('.page'); await p.waitForTimeout(400)
  const body = await p.locator('body').innerText()
  ok(`${path}: no Simulated supplier on screen`, !/Simulated supplier/.test(body))
}

const after = await p.evaluate(() => JSON.parse(sessionStorage.getItem('proto.selection.v4') ?? '{"selected":[]}').selected)
ok('selection unchanged after performance check', JSON.stringify(after) === JSON.stringify(before))

await ctx.close()
await finish(browser)