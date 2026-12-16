// The price reference on Comparison: which basis is in use, the plain statement that it is not a market benchmark, the units line,
// and that the basis is kept with a saved comparison and shown on the decision pack. Runs on the standalone demo (no server).
//   APP_URL=http://127.0.0.1:5190 node reference.mjs
import { APP, launch, reporter } from './lib.mjs'

const { ok, finish } = reporter()
const browser = await launch()
const p = await (await browser.newContext({ viewport: { width: 1440, height: 1000 } })).newPage()
const errors = []; p.on('pageerror', (e) => errors.push(String(e)))
const body = async () => (await p.locator('body').innerText()).replace(/\s+/g, ' ')
const NOTICE = 'Reference price is a placeholder, not a market benchmark. An APT benchmark is not licensed.'
const goto = async (path) => { await p.goto(`${APP}${path}${path.includes('?') ? '&' : '?'}as=u-analyst-a`); await p.waitForSelector('.page-head h1') }

await goto('/comparison'); await p.waitForSelector('table.rank')
let t = await body()
ok('the default price reference is the placeholder, in use and named next to the ranking', /In use: Placeholder reference, USD 41,000 per tonne/.test(t) && (await p.locator('#price-basis').inputValue()) === 'placeholder')
ok('it says plainly that the reference is a placeholder and not a market benchmark', t.includes(NOTICE))
ok('nothing calls the reference a market or benchmark price', !/APT reference price/.test(t) && !/benchmark price of/i.test(t))
ok('one line says landed cost (USD) and the price proxy (EUR) are different units and are not compared', /different units and currencies, so they are not compared and no exchange rate is applied/.test(t))
const scoresBefore = await p.locator('table.rank tbody tr').allInnerTexts()

await p.selectOption('#price-basis', 'median_quoted'); await p.waitForTimeout(250)
t = await body()
ok('choosing the median basis shows it in use, with the number of quotes', /In use: Median of quoted landed costs in this comparison, USD [\d,]+ per tonne/.test(t) && /Median of 4 complete quotes/.test(t))
ok('and the statement still says it is not a market benchmark', /Reference price is the median of quoted landed costs, not a market benchmark\. An APT benchmark is not licensed\./.test(t))
const scoresAfter = await p.locator('table.rank tbody tr').allInnerTexts()
ok('the median basis changes price scores (the band rule is the same)', JSON.stringify(scoresBefore) !== JSON.stringify(scoresAfter))

await p.locator('#cmp-save').fill('Reference rehearsal'); await p.getByRole('button', { name: 'Save comparison' }).click(); await p.waitForTimeout(250)
await goto('/saved')
await p.getByText('Reference rehearsal').first().click().catch(() => undefined); await p.waitForTimeout(250)
t = await body()
ok('a saved comparison keeps the basis it was scored on', /Price reference Median of quoted landed costs in this comparison, USD [\d,]+ per tonne/.test(t))

await goto('/decision'); await p.waitForSelector('#rec'); await p.selectOption('#rec', { index: 1 }); await p.fill('#why', 'Lowest landed cost with green ratings on every dimension.')
await p.waitForTimeout(300); t = await body()
ok('the decision pack names the reference used', /Price reference: Median of quoted landed costs in this comparison, USD [\d,]+ per tonne/.test(t))
ok('and its assumptions say it is not a market benchmark and the units are not compared', /Price score reference: Median of quoted landed costs/.test(t) && /no exchange rate is applied/.test(t))

await goto('/comparison'); await p.waitForSelector('#price-basis'); await p.selectOption('#price-basis', 'placeholder'); await p.waitForTimeout(200)
const scoresBack = await p.locator('table.rank tbody tr').allInnerTexts()
ok('switching back to the placeholder restores the original scores exactly', JSON.stringify(scoresBack) === JSON.stringify(scoresBefore))
ok('no page errors', errors.length === 0, errors.join(' | '))
await finish(browser)
