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
ok('choosing the median basis shows it in use, with the number of quotes', /In use: Median of quoted landed costs in this comparison, USD [\d,]+ per tonne/.test(t) && /Taken from the 4 complete quotes in this comparison/.test(t))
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
// ---- source and note lines read cleanly ----
await goto('/market'); await p.waitForSelector('canvas'); t = await body()
ok('the not-licensed line shows its label once, then the message', /APT benchmark price: Not licensed\. The proxy is therefore not compared with any reference price\./.test(t) && !/Not licensed Benchmark not licensed/i.test(t))
const sourceLines = (await p.locator('p', { hasText: /^Source:/ }).allInnerTexts()).map((s) => s.replace(/\s+/g, ' ').trim())
ok('every Market source line is Source, as-of, refreshed and licence, each ended with a full stop', sourceLines.length >= 4 && sourceLines.every((l) => /^Source: .+?\. As of .+?\. Refreshed \d+ \w+ \d{4}\. .+\.$/.test(l)), sourceLines.find((l) => !/^Source: .+?\. As of .+?\. Refreshed \d+ \w+ \d{4}\. .+\.$/.test(l)) ?? '')
ok('no source line runs on without a stop or doubles one', !/(delay|behind|\d{4}) (Refreshed|Attribution|Shown|Derived|Credibl)/.test(t) && !/\.\./.test(sourceLines.join(' ')))
ok('the price panel does not say the proxy is not a benchmark three times', (t.match(/benchmark/gi) ?? []).length <= 5)
await goto('/data'); t = await body()
ok('the connection panel does not say "Pulled" twice in a row', !/Pulled Pulled/.test(t) && /All records mapped/.test(t))
await goto('/sources'); await p.getByRole('tab', { name: 'Licences' }).click(); await p.waitForTimeout(250); t = await body()
ok('the price proxy source keeps a derived-values licence tier, not public', /EU import unit values for tungsten products \(proxy series\)[^|]*?(Credibl-derived|Derived)/.test(t))
// ---- the APT conversion factor is one named, labelled assumption ----
const WO3 = '88.5% WO3 in APT (spec minimum, Credibl C-01)'
await goto('/suppliers/A'); t = await body()
ok('the build-up states where the APT content comes from: 88.5%, spec minimum, from C-01', t.includes(`at ${WO3}`) && !/88% WO/.test(t))
await goto('/comparison'); await p.waitForSelector('table.rank'); t = await body()
ok('the Comparison footnote states the same content, and not the old 88%', t.includes(`Per-tonne WO₃ figures use ${WO3}`) && !/88% WO/.test(t))
await goto('/decision'); await p.waitForSelector('#rec'); await p.selectOption('#rec', { index: 1 }); await p.fill('#why', 'Lowest landed cost with green ratings on every dimension.')
await p.waitForTimeout(300); t = await body()
ok('the decision pack states the factor in the build-up and in its assumptions', t.includes(`Per t WO₃ uses ${WO3}`) && t.includes(`Per-tonne WO₃ figures use ${WO3}. They do not enter any score.`) && !/88% WO/.test(t))
ok('no page errors', errors.length === 0, errors.join(' | '))
await finish(browser)
