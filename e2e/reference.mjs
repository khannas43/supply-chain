// The price reference on Comparison: which basis is in use, the plain statement that it is not a market benchmark, the units line,
// and that the basis is kept with a saved comparison and shown on the decision pack. Runs on the standalone demo (no server).
//   APP_URL=http://127.0.0.1:5190 node reference.mjs
import { APP, launch, reporter, openSections } from './lib.mjs'

const { ok, finish } = reporter()
const browser = await launch()
const p = await (await browser.newContext({ viewport: { width: 1440, height: 1000 } })).newPage()
const errors = []; p.on('pageerror', (e) => errors.push(String(e)))
const body = async () => (await p.locator('body').innerText()).replace(/\s+/g, ' ')
const CLIENT_NOTICE = 'Reference price supplied by the client, 15 Nov 2026: USD 41,000 per tonne APT. Not a market benchmark.'
const MEDIAN_NOTICE = 'Reference price is the median of quoted landed costs. Not a market benchmark.'
const goto = async (path) => { await p.goto(`${APP}${path}${path.includes('?') ? '&' : '?'}as=u-analyst-a`); await p.waitForSelector('.page-head h1'); if (/^\/market($|[?#])/.test(path)) await openSections(p) }

// ---- the default is the client's reference, and nothing says placeholder or calls 41,000 a market price ----
await goto('/comparison'); await p.waitForSelector('table.rank')
let t = await body()
ok('the default price reference is the client reference, in use and named next to the ranking', /In use: Client reference, USD 41,000 per tonne \(15 Nov 2026\)/.test(t) && (await p.locator('#price-basis').inputValue()) === 'client')
ok('it says the reference was supplied by the client, with its date, and is not a market benchmark', t.includes(CLIENT_NOTICE))
ok('the word placeholder is gone from the screen, and no text calls the reference a market or benchmark price', !/placeholder/i.test(t) && !/APT reference price/.test(t) && !/benchmark price of/i.test(t))
const opts = await p.locator('#price-basis option').evaluateAll((os) => os.map((o) => [o.textContent.trim(), o.disabled]))
ok('the selector offers Client reference, Median of quoted landed costs, and a disabled "Credibl benchmark (Not licensed)"', JSON.stringify(opts) === JSON.stringify([['Client reference', false], ['Median of quoted landed costs', false], ['Credibl benchmark (Not licensed)', true]]), JSON.stringify(opts))
ok('no fallback badge while the client reference is in use', !/Fell back/.test(t))
ok('one line says landed cost (USD) and the price proxy (EUR) are different units and are not compared', /different units and currencies, so they are not compared and no exchange rate is applied/.test(t))
const scoresBefore = await p.locator('table.rank tbody tr').allInnerTexts()
// CHANGED: the unranked suppliers are now rows of the same table (last), so the ranking is read from the ranked rows only
const rankBefore = (await p.locator('table.rank tbody tr:not(.unranked) td:nth-child(2) a').allInnerTexts()).map((x) => x.trim())
// CHANGED (expected, not loosened): Dnepr (a sanctions match) stays in the ranking now, fifth, with a flag; the other four are in the same order as before
ok('default rankings are the ones from before this change, with Dnepr now ranked fifth', JSON.stringify(rankBefore) === JSON.stringify(['Ardenne Tungsten Refining', 'Costa Alta Mining', 'Eyre Basin Tungsten', 'Bao Viet Tungsten', 'Dnepr Metallurgical']), rankBefore.join(' > '))

// ---- the median of quoted landed costs ----
await p.selectOption('#price-basis', 'median_quoted'); await p.waitForTimeout(250)
t = await body()
ok('choosing the median shows it in use, with the number of quotes', /In use: Median of quoted landed costs, USD [\d,]+ per tonne/.test(t) && /Taken from the 4 complete quotes in this comparison/.test(t) && !/Fell back/.test(t))
ok('and the median statement reads as specified', t.includes(MEDIAN_NOTICE))
const scoresAfter = await p.locator('table.rank tbody tr').allInnerTexts()
ok('the median changes price scores (the band rule is the same)', JSON.stringify(scoresBefore) !== JSON.stringify(scoresAfter))

await p.locator('#cmp-save').fill('Reference rehearsal'); await p.getByRole('button', { name: 'Save comparison' }).click(); await p.waitForTimeout(250)
await goto('/saved')
await p.locator('tr', { hasText: 'Reference rehearsal' }).getByRole('button', { name: 'Open' }).click(); await p.locator('h2', { hasText: 'Reference rehearsal' }).waitFor(); t = await body()
ok('a saved comparison keeps the basis it was scored on', /Price reference Median of quoted landed costs, USD [\d,]+ per tonne/.test(t) && t.includes(MEDIAN_NOTICE))
ok('and the client reference that was entered with the requirement', /client reference price USD 41,000 per tonne APT \(15 Nov 2026, Representative sample client reference\)/.test(t))

await goto('/decision'); await p.waitForSelector('#rec'); await p.selectOption('#rec', { index: 1 }); await p.fill('#why', 'Lowest landed cost with green ratings on every dimension.')
await p.waitForTimeout(300); t = await body()
ok('the decision pack names the reference used', /Price reference: Median of quoted landed costs, USD [\d,]+ per tonne/.test(t))
ok('and its assumptions carry the statement and say the units are not compared', /Price score reference: Median of quoted landed costs/.test(t) && t.includes(MEDIAN_NOTICE) && /no exchange rate is applied/.test(t))
ok('and the requirement shows the client reference price entered with it', /Client reference price: USD 41,000 per tonne APT, 15 Nov 2026\. Representative sample client reference\./.test(t))
await goto('/comparison'); await p.waitForSelector('#price-basis'); await p.selectOption('#price-basis', 'client'); await p.waitForTimeout(200)
const scoresBack = await p.locator('table.rank tbody tr').allInnerTexts()
ok('switching back to the client reference restores the original scores exactly', JSON.stringify(scoresBack) === JSON.stringify(scoresBefore))

// ---- the Requirement screen carries the reference price ----
await goto('/requirement'); t = await body()
ok('Requirement has the three fields, filled with the sample client reference', (await p.locator('#r-ref-price').inputValue()) === '41000' && (await p.locator('#r-ref-date').inputValue()) === '2026-11-15' && (await p.locator('#r-ref-source').inputValue()) === 'Representative sample client reference')
await p.fill('#r-ref-date', ''); await p.waitForTimeout(150); t = await body()
ok('a price with no date pauses the comparison and says why', /Reference price needs the date it applies to\./.test(t))
await p.fill('#r-ref-date', '2026-11-15')
await p.fill('#r-ref-price', '0'); await p.waitForTimeout(150); t = await body()
ok('a price of zero is refused, and says to leave it empty if none was given', /Reference price must be above zero\. Leave it empty if the client gave none\./.test(t))
await p.fill('#r-ref-price', ''); await p.waitForTimeout(150)
await goto('/comparison'); await p.waitForSelector('#price-basis'); t = await body()
ok('with no client reference the median is used and the fallback badge shows', /In use: Median of quoted landed costs/.test(t) && /Fell back to the median/.test(t) && t.includes(MEDIAN_NOTICE) && !/Reference price supplied by the client/.test(t))
ok('and the choice itself is still Client reference', (await p.locator('#price-basis').inputValue()) === 'client')
await goto('/requirement'); await p.fill('#r-ref-price', '41000'); await p.fill('#r-ref-date', '2026-11-15'); await p.fill('#r-ref-source', 'Representative sample client reference')
await goto('/comparison'); await p.waitForSelector('table.rank')
ok('entering it again restores the original scores exactly', JSON.stringify(await p.locator('table.rank tbody tr').allInnerTexts()) === JSON.stringify(scoresBefore))

// ---- older saves keep their wording ----
await p.evaluate(() => {
  const k = 'proto.saved.v1'; const v = JSON.parse(localStorage.getItem(k))
  for (const x of v) { x.priceReference = { basis: 'placeholder', used: 'placeholder', usdPerT: 41000, label: 'Placeholder reference', detail: 'A fixed value set 2026-11-15, with no market data behind it.', quotes: 0 }; delete x.requirement.referencePrice }
  localStorage.setItem(k, JSON.stringify(v))
})
await goto('/saved'); await p.locator('tr', { hasText: 'Reference rehearsal' }).getByRole('button', { name: 'Open' }).click(); await p.locator('h2', { hasText: 'Reference rehearsal' }).waitFor(); t = await body()
ok('an older save still reads "Placeholder reference" with its original statement', /Price reference Placeholder reference, USD 41,000 per tonne\. A fixed value set 2026-11-15, with no market data behind it\. Reference price is a placeholder, not a market benchmark\. An APT benchmark is not licensed\./.test(t))
ok('and its "same inputs today" is worked out on that basis, with no error', /The same inputs today/.test(t) && errors.length === 0, errors.join(' | '))
// ---- source and note lines read cleanly ----
await goto('/market'); await p.waitForSelector('canvas'); t = await body()
ok('the not-licensed line shows its label once, then the message', /APT benchmark price: Not licensed\. No licensed APT benchmark: the data supplier lists benchmark series as not covered\. The proxy is therefore not compared with one\./.test(t) && !/Not licensed Benchmark not licensed/i.test(t))
const sourceLines = (await p.locator('p', { hasText: /^Source:/ }).allInnerTexts()).map((s) => s.replace(/\s+/g, ' ').trim())
ok('every Market source line is Source, as-of, refreshed and licence, each ended with a full stop', sourceLines.length >= 4 && sourceLines.every((l) => /^Source: .+?\. As of .+?\. Refreshed \d+ \w+ \d{4}\. .+\.$/.test(l)), sourceLines.find((l) => !/^Source: .+?\. As of .+?\. Refreshed \d+ \w+ \d{4}\. .+\.$/.test(l)) ?? '')
// CHANGED (expected, not loosened): one label style (page clean-up, 26 Dec): a section heading that ends in a year is followed by its badge "Credibl Sample: C-02", which is a label, not a source line
ok('no source line runs on without a stop or doubles one', !/(delay|behind|\d{4}) (Refreshed|Attribution|Shown|Derived|Credibl(?! (Sample|Sandbox|Production): C-))/.test(t) && !/\.\./.test(sourceLines.join(' ')))
// CHANGED (expected, not loosened): the approved volatility note adds one “benchmark” (“no APT benchmark licensed”); the proxy is still not called a benchmark price
ok('the price panel does not say the proxy is not a benchmark three times', (t.match(/benchmark/gi) ?? []).length <= 6)
await goto('/data'); t = await body()
ok('the connection panel does not say "Pulled" twice in a row', !/Pulled Pulled/.test(t) && /All records mapped/.test(t))
await goto('/sources'); await p.getByRole('tab', { name: 'Licences' }).click(); await p.waitForTimeout(250); t = await body()
ok('the price proxy source keeps a derived-values licence tier, not public', /Eurostat EU import unit values \(DS-045409\)[^|]*?(calculated by Credibl|Credibl-derived|Derived)/.test(t))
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
