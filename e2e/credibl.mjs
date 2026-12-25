// The data supplier's real sample answers on screen: each figure with its source, licence, display class and as-of date; a missing figure is
// never zero; confidence reads "Not scaled" until a scale is agreed. Runs on the standalone demo.
//   APP_URL=http://127.0.0.1:5190 node credibl.mjs
import { APP, launch, reporter, showAllColumns, openSections } from './lib.mjs'

const { ok, finish } = reporter()
const browser = await launch()
const p = await (await browser.newContext({ viewport: { width: 1440, height: 1000 } })).newPage()
const errors = []; p.on('pageerror', (e) => errors.push(String(e)))
const net = []; p.on('request', (r) => net.push(r.url()))
const body = async () => (await p.locator('body').innerText()).replace(/\s+/g, ' ')
const gotoClosed = async (path, as = 'u-analyst-a') => { await p.goto(`${APP}${path}${path.includes('?') ? '&' : '?'}as=${as}`); await p.waitForSelector('.page-head h1'); if (/^\/market($|[?#])/.test(path)) await openSections(p) }
const openAll = () => p.evaluate(() => document.querySelectorAll('details').forEach((d) => { d.open = true }))
// the full-text checks read every figure's Details too, so they are opened after each navigation
const goto = async (path, as = 'u-analyst-a') => { await gotoClosed(path, as); await p.waitForTimeout(150); await openAll() }
const rowOf = async (scope, text) => (await scope.locator('tr', { hasText: text }).first().innerText()).replace(/\s+/g, ' ')

// ---- item 10b: compact figures, stale label, percentages (everything closed, as a reader first sees it) ----
await gotoClosed('/market'); await p.waitForSelector('td.heat')
{
  const ryc = p.locator('[data-testid="reserve-years"]')
  const metas = await ryc.locator('.figure-meta').allInnerTexts()
  ok('10b the line under a figure is one short line: source and as-of date, then its state labels', metas.length > 0 && metas.every((x) => !/\n/.test(x.trim()) && /^USGS Mineral Commodity Summaries 2026 · as of 2025( · Not scaled)?$/.test(x.trim())), metas[0])
  ok('10b licence, display class, method, confidence and formula are not on the page until Details is opened', (await ryc.locator('details[open]').count()) === 0 && !/Public domain|Free to show|Formula|Estimated by the source/.test(await ryc.innerText()))
  ok('10b the state labels stay visible with Details closed: Not scaled, Not reported, Reported as zero', /Not scaled/.test(metas[0]) && /Not available: the source prints NA/.test(await ryc.innerText()) && /Reported as zero/.test(await ryc.locator('tr', { hasText: 'United States' }).textContent()))
  const depc = p.locator('[data-testid="import-dependency"]')
  const usc = (await depc.locator('tr', { hasText: 'United States' }).innerText()).replace(/\s+/g, ' ')
  ok('10b "Derived only" stays visible with Details closed', /Derived only/.test(usc) && !/UN Comtrade terms/.test(usc), usc.slice(0, 300))
  ok('10b shares are percentages in tables (29.9%, not 0.299), HHI stays on its 0 to 10,000 scale, and the raw value is in Details', /29\.9%/.test(usc) && !/0\.299/.test(usc) && /2,077 HHI points/.test(usc))
  const sum = depc.locator('tr', { hasText: 'United States' }).locator('summary').nth(1)
  await sum.focus(); await p.keyboard.press('Enter')
  const opened = (await depc.locator('tr', { hasText: 'United States' }).locator('details[open]').first().innerText()).replace(/\s+/g, ' ')
  const open3 = (await depc.locator('tr', { hasText: 'United States' }).locator('details').nth(1).evaluate((d) => d.open))
  ok('10b Details opens from the keyboard (focus the summary and press Enter) and holds the supplier value, licence and display class', open3 && /Supplier value: 0\.299/.test((await depc.locator('tr', { hasText: 'United States' }).innerText()).replace(/\s+/g, ' ')) && /UN Comtrade terms/.test(opened) && /Derived only: no raw value/.test(opened), opened)
  const tp = (await p.locator('[data-testid="tile-price"]').innerText()).replace(/\s+/g, ' ')
  ok('10b the price tile leads with the APT proxy (tungstates), its latest usable month and its age, labelled Stale', /Price proxy, APT/i.test(tp) && /EUR 49,296\/t/.test(tp) && /Tungstates, mostly APT/.test(tp) && /Dec 25/.test(tp) && /As of 31 Dec 2025/.test(tp) && /Stale/.test(tp), tp)
  ok('10b the APT proxy shows its traded quantity and, with no change figure, says why', /61\.621 t traded/.test(tp) && /No change figure: too few indicators/i.test(tp), tp)
  const fe = (await p.locator('[data-testid="tile-price-ferro"]').innerText()).replace(/\s+/g, ' ')
  ok('10b ferro-tungsten is a smaller secondary line, labelled "Not APT", with its change beside the quantity traded and "Trend only"', /^Not APT: ferro-tungsten, EUR 112,686\/t, Sept 26, \+46\.1% on the month on 75\.04 t traded\. Trend only\./.test(fe), fe)
}

// ---- item 1: years of reserves ----
await goto('/market')
const ry = p.locator('[data-testid="reserve-years"]')
await ry.waitFor()
let t = (await ry.innerText()).replace(/\s+/g, ' ')
// CHANGED (expected, not loosened): replayed answers are labelled Sample, not Real
ok('1 Market overview: the section names the year and says the figures are sample C-02 data', /Years of reserves by country, 2025/.test(t) && /Sample data: C-02/.test(t))
const cn = await rowOf(ry, 'China')
ok('1 China shows both inputs and the result: reserves 2,500,000 t W, 2025 production 67,000 t W, 37.3 years', /2,500,000 t W/.test(cn) && /67,000 t W/.test(cn) && /37\.3 years/.test(cn), cn.slice(0, 200))
ok('1 every figure carries its source, licence, display class and as-of', /USGS Mineral Commodity Summaries 2026/.test(cn) && /Public domain/.test(cn) && /Free to show/.test(cn) && /as of 2025/.test(cn), cn.slice(0, 260))
ok('1 the method says who worked it out: reported, estimated by the source, derived by Credibl', /Reported/.test(cn) && /Estimated by the source/.test(cn) && /Derived by the data supplier/.test(cn) && /Formula: c02\.years_left/.test(cn), cn.slice(0, 300))
ok('1 confidence reads "Not scaled", never a number or a colour', /Confidence: Not scaled/.test(cn) && !/Confidence: \d/.test(t))
const kz = await rowOf(ry, 'Kazakhstan')
ok('1 a null field: Kazakhstan has no reserves or years of reserves, shown as not available and never as 0', /Not available: the source prints NA/.test(kz) && !/\b0 years\b/.test(kz) && !/\b0 t W\b/.test(kz), kz.slice(0, 200))
ok('1 Kazakhstan\'s production, which is reported, still shows', /2,400 t W/.test(kz), kz.slice(0, 200))
const oth = await rowOf(ry, 'Other countries')
ok('1 the "Other countries" row has reserves and production but no years of reserves ("Not applicable")', /Not applicable/.test(oth) && /950,000 t W/.test(oth), oth.slice(0, 200))
const us = await rowOf(ry, 'United States')
ok('1 a real zero is shown as a zero and labelled so (United States production), apart from missing figures', /0 t W/.test(us) && /Reported as zero/.test(us) && /Not available/.test(us), us.slice(0, 220))
ok('1 the page says how years of reserves is worked out', /reserves divided by the 2025 mine production/.test(t) && /Dataset c02_country_supply@1/.test(t))

// ---- item 1: country view ----
await p.locator('[data-testid="reserve-years"] a', { hasText: 'China' }).first().click(); await p.waitForSelector('[data-testid="country-reserve-years"]'); await openAll()
t = await body()
ok('1 Country view: reachable from the table, shows reserves, production and years of reserves with the year', /China/.test(t) && /2,500,000 t W/.test(t) && /67,000 t W/.test(t) && /37\.3 years/.test(t) && /Mine production, 2025/.test(t))
ok('1 Country view: source, licence, display class, as-of and "Not scaled" are on every figure', (await p.locator('[data-testid="country-reserve-years"] .figure-line').allInnerTexts()).every((x) => /USGS Mineral Commodity Summaries 2026/.test(x) && /Public domain/.test(x) && /Free to show/.test(x) && /as of 2025/.test(x) && /Not scaled/.test(x)))
await goto('/market/country/KZ'); t = await body()
ok('1 Country view: a country with no reserves figure says so, and does not show 0', /Not available: the source prints NA/.test(t) && !/\b0 years\b/.test(t))
await goto('/market/country/ZZ'); t = await body()
ok('1 Country view: an unknown country says there is no record rather than showing blanks', /No record for this country in the data supplier’s supply or trade products/.test(t))

// ---- item 2: import dependency by partner (C-03) ----
await goto('/market')
const dep = p.locator('[data-testid="import-dependency"]'); await dep.waitFor()
t = (await dep.innerText()).replace(/\s+/g, ' ')
// CHANGED (expected, not loosened): replayed C-03 is labelled Sample, not Real
ok('2 Market overview: import dependency for APT 2025 is marked sample C-03 data and says it is derived from UN Comtrade', /Import dependency, APT \(HS 2841\.80\), 2025/.test(t) && /Sample data: C-03/.test(t) && /derived from UN Comtrade/.test(t) && /Source: UN Comtrade/.test(t))
const usd = await rowOf(dep, 'United States')
ok('2 United States: imports 2,377.7 t W, largest source China, 29.9% share, HHI 2,077', /2,377\.7 t W/.test(usd) && /China/.test(usd) && /29\.9%/.test(usd) && /2,077 HHI points/.test(usd), usd.slice(0, 260))
ok('2 every figure shows source, licence, display class (derived only), as-of and "Not scaled"', /UN Comtrade/.test(usd) && /UN Comtrade terms/.test(usd) && /Derived only: no raw value/.test(usd) && /Confidence: Not scaled/.test(usd), usd.slice(0, 400))
const de = await rowOf(dep, 'Germany')
ok('2 a null field: Germany names no largest source and its share is "The country did not name its source", never 0', /Not named/.test(de) && /The country did not name its source/.test(de) && !/\b0 ratio\b/.test(de), de.slice(0, 300))
ok('2 and Germany\'s share with no named source (93.9%) is shown', /93\.9%/.test(de), de.slice(0, 300))
ok('2 a real zero share is shown as 0.0% (China, share from the named source)', /0\.0%/.test(await rowOf(dep, 'China')))
await goto('/market/country/US'); t = await body()
ok('2 Country view US: dependency block, partner table (China first) and the Comtrade note', /Import dependency, APT/.test(t) && /Imports of APT \(HS 2841\.80\) by partner/.test(t) && /derived from UN Comtrade/.test(t))
const part = p.locator('[data-testid="country-partners"]').first()
const china = await rowOf(part, 'China'); const asia = await rowOf(part, 'Other Asia')
ok('2 partners: China 712 t W and share 0.299; the partner without a country code says so', /712\.0 t W/.test(china) && /29\.9%/.test(china) && /No single country code/.test(asia), china + ' // ' + asia)
ok('2 partner shares are derived-only: no Comtrade weight or value appears anywhere on the page', !/value share|trade value|net weight/i.test(await body()))
await goto('/market/country/CN'); t = await body()
ok('2 Country view CN: also shows imports of concentrate by partner (Kazakhstan first) and years of reserves', /Imports of concentrate \(HS 2611\.00\) by partner/.test(t) && /Kazakhstan/.test(t) && /37\.3 years/.test(t))
await goto('/market/country/DE'); t = await body()
ok('2 Country view DE: no C-02 record says so, and the dependency block shows the withheld sources', /No C-02 supply record for this country/.test(t) && /Not named: the country withheld its sources/.test(t) && /The country did not name its source/.test(t))
await goto('/market/country/KZ'); t = await body()
ok('2 Country view KZ: no C-03 sample says so rather than showing a gap as zero', /No C-03 import-dependency figure for this country in the sample/.test(t))

// ---- item 10: Market overview from the real sample answers ----
await goto('/market', 'u-analyst-a'); await p.waitForSelector('td.heat'); t = await body()
const tile = async (id) => (await p.locator(`[data-testid="${id}"]`).innerText()).replace(/\s+/g, ' ')
ok('10 tiles are the supplier\'s real figures: world supply 85 kt, China 79%, top three 85%, HHI 6,234 to 6,242', /85 kt/.test(await tile('tile-world')) && /79%/.test(await tile('tile-top1')) && /China/.test(await tile('tile-top1')) && /85%/.test(await tile('tile-top3')) && /HHI 6,234 to 6,242/.test(await tile('tile-top3')))
ok('10 each tile carries source, licence, as-of and "Not scaled"', (await p.locator('.tile .figure-meta').allInnerTexts()).length >= 4 && (await p.locator('.tile .figure-meta').allInnerTexts()).every((x) => /Not scaled/.test(x) && /as of/.test(x)))
ok('10 the price tile is labelled trend only', /trend only/i.test(await tile('tile-price')))
ok('10 "Representative" is gone from the Market overview (nothing on it is invented any more)', !/Representative/.test(t))
const prod = (await p.locator('section', { hasText: 'Mine production by country' }).locator('[role="img"]').first().getAttribute('aria-label')) ?? ''
ok('10 the production chart is the real 2025 figures in kt (China 67), not the old invented ones (68)', /data for China is 67, /.test(prod) && !/is 68\b/.test(prod), prod.slice(0, 120))
const pp = p.locator('[data-testid="price-proxy"]'); const pt = (await pp.innerText()).replace(/\s+/g, ' ')
ok('10 price: the thin-trade month has no price and says why (not 0), and the next month has no change figure', /Nov 25[^]*?Too little trade to price/.test(pt) && !/EUR 0\b/.test(pt) && /Too few indicators/.test(pt), pt.slice(0, 500))
ok('10 price: "Not licensed" benchmark line stays; the proxy is fit for trend only', /APT benchmark price: Not licensed/.test(pt))
ok('10 volatility is shown for ferro-tungsten, labelled trend only, and the APT benchmark is not covered', /Volatility, ferro-tungsten/.test(pt) && /trend only/.test(await p.locator('[data-testid="price-volatility"]').innerText()) && /Not covered \(no APT benchmark licensed\)/.test(pt) && !/benchmark price: EUR/.test(pt), pt.slice(-400))
const flows = (await p.locator('[data-testid="trade-flows"]').innerText()).replace(/\s+/g, ' ')
// CHANGED (expected, not loosened): trade flows show one product and importer at a time, and the coverage is counted from what is stored (25 Dec).
await p.selectOption('#f-flow-product', 'concentrate')
const flows2 = (await p.locator('[data-testid="trade-flows"]').innerText()).replace(/\s+/g, ' ')
ok('10 trade flows are real: China to United States APT 712.0 t W, Kazakhstan to China concentrate 3,556.1 t W, and the card says how many importers have lists', /China United States APT[^]*?712\.0 t W/.test(flows) && /Kazakhstan China concentrate[^]*?3,556\.1 t W/.test(flows2) && /stored for 2 importing countries/.test(flows2), flows2.slice(0, 300))
await p.selectOption('#f-flow-product', 'apt')

// country risk table from the C-07 sample
const risk = (code) => p.locator(`[data-testid="risk-${code}"]`)
const rt = async (code) => (await risk(code).innerText()).replace(/\s+/g, ' ')
const names = await p.locator('table.rank tbody tr td:first-child').allInnerTexts()
ok('10 the rows are the C-02 production countries, then the other countries C-07 scores (United Kingdom, South Korea)', names.slice(0, 13).join(',') === 'China,Vietnam,Kazakhstan,North Korea,Russia,Bolivia,Rwanda,Australia,Austria,Spain,Portugal,Other countries,United States' && names.slice(13).join(',') === 'United Kingdom,South Korea', names.join(','))
ok('10 a client-facing role sees ratings only: China is Green/Amber/Red words, not numbers', !/\d\.\d/.test(await rt('CN')) && /Amber/.test(await rt('CN')))
// CHANGED (expected, not loosened): the client asked that every rating say why. A country with too little data now reads "No rating: 1 of 4 indicators have data." (the rating chip still reads Insufficient data); still no invented score
ok('10 South Korea and United Kingdom read "No rating: 1 of 4 indicators have data." and no invented score', /No rating: 1 of 4 indicators have data\./.test(await rt('KR')) && /No rating: 1 of 4 indicators have data\./.test(await rt('GB')) && !/\d\.\d/.test(await rt('KR')))
ok('10 a null field: Kazakhstan reserve years is "Not reported" with the reason, never a number', /Not reported\s*Not available: the source prints NA/.test(await rt('KZ')) || /Not reported Not available: the source prints NA/.test(await rt('KZ')), await rt('KZ'))
ok('10 the United States says "No C-07 sample" and so does "Other countries"; neither row is dropped or filled in', /No C-07 sample/.test(await rt('US')) && /No C-07 sample/.test((await risk('other').innerText())))
ok('10 Export controls say "Not available" with C-08 on every scored row', (await p.locator('table.rank tbody tr:not(:has(td[colspan]))').evaluateAll((rows) => rows.every((r) => /Not available\s*C-08/.test(r.children[4].innerText.replace(/\s+/g, ' '))))))
ok('10 the China note stays: the score is understated without export controls', /China’s score is understated: its export controls on tungsten are not in the score yet/.test(t))
// CHANGED (expected, not loosened): "not in the sandbox yet" is no longer true; the strip follows the mode of the stored answer (25 Dec).
ok('10 the table says where it comes from: a saved sample answer, and no claim about the sandbox', /Country risk is a saved sample answer/.test(t) && !/not in the sandbox yet/.test(t))
await goto('/market', 'u-steward'); await p.waitForSelector('td.heat')
// CHANGED (expected, not loosened): Credibl: bands only, 23 Dec. The delivery team sees the band word and band number, not the score.
ok('10 the delivery team sees bands only: China is Amber, band 3, with its confidence line, no score', /Amber · band 3/.test(await rt('CN')) && /Medium confidence: export controls not yet included/.test(await rt('CN')) && !/\d\.\d/.test(await rt('CN')), await rt('CN'))
ok('10 and South Korea still has no overall score, and says why (not enough data), never 0', /Insufficient data/.test(await risk('KR').locator('td').last().innerText()) && /Not enough data to score yet/.test(await rt('KR')) && !/\d\.\d\d/.test(await rt('KR')))

// supplier list: the client's 20 (CHANGED from 14: six invented suppliers added), registry link only on a genuine match
await goto('/suppliers', 'u-analyst-a'); await p.waitForSelector('table tbody tr')
await showAllColumns(p) // the Data column is hidden at first (25 Dec)
const regs = await p.locator('table tbody tr').filter({ hasText: 'Registry (C-05)' }).evaluateAll((rows) => rows.map((r) => /No registry match/.test(r.innerText)))
const links = await p.locator('a', { hasText: 'Registry record' }).count()
ok('10 supplier list: every candidate reads "No registry match" and none is linked (no name and country matches a C-05 record)', regs.length >= 9 && regs.every(Boolean) && links === 0, `${regs.length} rows, ${links} links`)

// ---- item 5: dataset version, checksum and checks (Source health and the evidence strip) ----
await goto('/sources', 'u-steward'); await p.waitForSelector('[data-testid="dataset-versions"]')
{
  const dv = p.locator('[data-testid="dataset-versions"]')
  const rowT = async (id) => (await dv.locator('tr', { hasText: new RegExp(`^\\s*${id}`) }).first().innerText()).replace(/\s+/g, ' ')
  const c1 = await rowT('C-01')
  ok('5 C-01: dataset version c01_reference@1.0.0, published 9 Dec 2026, full checksum in Details', /c01_reference@1\.0\.0/.test(c1) && /9 Dec 2026/.test(c1) && /984d145346dc/.test(c1) && /sha256:984d145346dc05b62dc674c97aa6d072341173db49a5ea9d4c2a6d2f38e38af8/.test(c1), c1)
  ok('5 C-01 checks: status "unknown" reads "Not yet checked", never run, 0 findings (not a pass)', /Not yet checked/.test(c1) && /Never run/.test(c1) && /0 findings/.test(c1) && !/no findings/i.test(c1), c1)
  const c2 = await rowT('C-02')
  ok('5 C-02: version from the answer, a null checksum reads "One per USGS edition" (not blank), source state from the health check, no checks endpoint', /c02_country_supply@1/.test(c2) && /One per USGS edition/.test(c2) && /usgs_mcs: OK/.test(c2) && /MCS2026/.test(c2) && /No checks endpoint in the draft/.test(c2), c2)
  // CHANGED (expected, not loosened): the badge follows the data (owner decision 24 Dec): a product with a reader (C-08, C-09, C-11, C-12) says "No Credibl answer stored yet" when none is stored, or the mode's label when one is; only C-10 says "Not delivered".
  ok('5 a product that is not delivered says so, with no invented version (C-08)', /No Credibl answer stored yet/.test(await rowT('C-08')) && !/@/.test(await rowT('C-08')), await rowT('C-08'))
  ok('5 C-07 and C-05 quote the dataset version of their sample answer', /c07_risk_scores@1/.test(await rowT('C-07')) && /c05_registry@12/.test(await rowT('C-05')))
}
await goto('/market', 'u-analyst-a'); await p.waitForSelector('td.heat')
{
  const es = p.locator('[data-testid="evidence-strip"]')
  const t0 = (await es.innerText()).replace(/\s+/g, ' ')
  ok('5 the Market strip names the dataset versions its figures rest on, and shows the check state without opening Details', /C-02 c02_country_supply@1/.test(t0) && /C-03 c03_trade_flows@1/.test(t0) && /C-04 c04_price_references@1/.test(t0) && /C-07 c07_risk_scores@1/.test(t0), t0)
  ok('5 the strip Details holds the publication date and source states in full', /published 2026-12-09/.test(await es.locator('.figure-details-body').innerText()) && /usgs_mcs OK MCS2026/.test(await es.locator('.figure-details-body').innerText()))
}
await gotoClosed('/sources', 'u-steward'); await p.waitForSelector('[data-testid="dataset-versions"]')
ok('5 with Details closed the full checksum is not on the page (only the short form)', !/sha256:984d145346dc05b62dc674c97aa6d072341173db49a5ea9d4c2a6d2f38e38af8/.test(await p.locator('[data-testid="dataset-versions"] code').first().innerText()) && /984d145346dc…/.test(await p.locator('[data-testid="dataset-versions"]').innerText()))

// ---- item 6: source editions and corrections (C-02, real) ----
await goto('/market', 'u-analyst-a'); await p.waitForSelector('[data-testid="source-editions"]')
{
  const se = p.locator('[data-testid="source-editions"]')
  const ed = async (e) => (await se.locator(`[data-testid="edition-${e}"]`).innerText()).replace(/\s+/g, ' ')
  const cur = await ed('usgs-2026')
  ok('6 five editions are listed, newest first', (await se.locator('[data-testid^="edition-"]').count()) === 5 && (await se.locator('[data-testid^="edition-"]').first().getAttribute('data-testid')) === 'edition-usgs-2026')
  ok('6 usgs-2026 is marked "In use" (covers 2024 to 2025, released 6 Feb 2026, 8 corrections) and the older ones "Superseded"', /In use/.test(cur) && /2024 to 2025/.test(cur) && /6 Feb 2026/.test(cur) && /\b8\b/.test(cur) && /Superseded/.test(await ed('usgs-2025')) && !/In use/.test(await ed('usgs-2025')), cur)
  ok('6 usgs-2022 has 0 corrections, shown as 0 (a real zero, not a blank)', /\b0\b/.test((await ed('usgs-2022')).replace(/usgs-2022|2020 to 2021/g, '')), await ed('usgs-2022'))
  const cn = (await se.locator('[data-testid="correction-CN"]').innerText()).replace(/\s+/g, ' ')
  ok('6 China 2021: the earlier edition said 66,000 t W (usgs-2022), now 71,000 t W from MCS2023', /66,000 t W \(usgs-2022\)/.test(cn) && /71,000 t W/.test(cn) && /Mine production\b|MCS2023|USGS Mineral Commodity Summaries 2023/.test(cn), cn)
  const kp = (await se.locator('[data-testid="correction-KP"]').innerText()).replace(/\s+/g, ' ')
  ok('6 North Korea 2021: an earlier 400 t W, now no figure: "Not reported" with its reason, never 0', /400 t W \(usgs-2022\)/.test(kp) && /Not reported|Not available/.test(kp) && !/\b0 t W\b/.test(kp), kp)
  ok('6 the "Other countries" row is a correction too, labelled as a group', (await se.locator('[data-testid="correction-other"]').count()) === 1 && /1,200 t W/.test(await se.locator('[data-testid="correction-other"]').innerText()))
  ok('6 a note says an edition lists how many figures it corrected, not which', /how many figures it corrected, not which ones/.test(await se.innerText()))
}
await goto('/market/country/CN', 'u-analyst-a'); await p.waitForSelector('[data-testid="country-reserve-years"]')
ok('6 the country view carries a correction note for China (2021: 66,000 t W replaced by 71,000 t W)', /Corrected: for 2021, usgs-2022 said 66,000 t W mined; a newer edition replaced it with 71,000 t W/.test((await p.locator('[data-testid="correction-note"]').innerText()).replace(/\s+/g, ' ')), await p.locator('[data-testid="correction-note"]').innerText().catch(() => 'none'))
await goto('/market/country/US', 'u-analyst-a'); await p.waitForSelector('[data-testid="country-reserve-years"]')
ok('6 a country with no replaced figure has no correction note (United States)', (await p.locator('[data-testid="correction-note"]').count()) === 0)

// ---- item 9: conversion working (C-01 APT form, real) ----
await goto('/suppliers/A', 'u-analyst-a'); await p.waitForSelector('[data-testid="conversion-working"]')
{
  const cw = p.locator('[data-testid="conversion-working"]')
  const g = async (id) => (await cw.locator(`[data-testid="${id}"]`).innerText()).replace(/\s+/g, ' ')
  ok('9 the working starts from one tonne: "1 t APT × 0.885 = 0.885 t WO3"', (await g('conv-unit')) === '1 t APT × 0.885 = 0.885 t WO3', await g('conv-unit'))
  ok('9 then the requirement volume: 50 t APT × 0.885 = 44.25 t WO3', (await g('conv-volume')) === '50 t APT × 0.885 = 44.25 t WO3', await g('conv-volume'))
  ok('9 then landed cost per tonne WO3: USD 2,060,000 ÷ 44.25 t WO3 = USD 46,554 per t WO3, the same figure as the build-up above it', (await g('conv-cost')) === 'USD 2,060,000 ÷ 44.25 t WO3 = USD 46,554 per t WO3' && /46,554/.test(await p.locator('dt', { hasText: 'Per tonne contained WO₃' }).locator('xpath=following-sibling::dd[1]').innerText()), await g('conv-cost'))
  ok('9 the basis is stated: spec minimum, from the Minor Metals Trade Association norms, content set by the data supplier, dataset c01_reference@1.0.0', /Basis: minimum specification \(Minor Metals Trade Association, Metal Norms\)\. Content set by the data supplier\. c01_reference@1\.0\.0\./.test(await g('conv-basis')), await g('conv-basis'))
  // CHANGED (expected, not loosened): replayed C-01 is labelled Sample, not Real
  ok('9 it is marked sample (C-01), not a stand-in', /Sample: C-01/.test(await cw.innerText()) && !/Stand-in/.test(await cw.innerText()))
}

// ---- Market: the risk table uses the full page width, so Overall is not hidden by a sideways scroll ----
await goto('/market', 'u-analyst-a'); await p.waitForSelector('td.heat')
{
  const m = await p.evaluate(() => { const w = document.querySelector('[data-testid="risk-card"] .table-wrap'); const t = w.querySelector('table'); const card = document.querySelector('[data-testid="risk-card"]'); const th = [...t.querySelectorAll('th')].find((x) => /Overall/.test(x.textContent)); const r = th.getBoundingClientRect(); return { scroll: w.scrollWidth > w.clientWidth + 1, cardW: card.getBoundingClientRect().width, main: document.querySelector('main, .page')?.getBoundingClientRect().width ?? 0, overallRight: r.right, wrapRight: w.getBoundingClientRect().right } })
  ok('Market: the risk table needs no sideways scroll and the Overall column is inside the visible area', !m.scroll && m.overallRight <= m.wrapRight + 1, JSON.stringify(m))
  ok('Market: the risk card spans the page width, not half of it', m.cardW > 0.85 * m.main, JSON.stringify(m))
  const ratingsOnly = await p.locator('[data-testid="risk-CN"] td.heat').first().innerText()
  ok('Market: client-facing roles still see ratings only (no number in the heat cells)', !/\d\.\d/.test(ratingsOnly), ratingsOnly)
}

// ---- item 7: ownership chain, and what is credited to the firm ----
const addSupplier = async (name, country) => {
  await p.goto(`${APP}/master?new=1&as=u-steward`); await p.waitForSelector('#n-name')
  await p.fill('#n-name', name); await p.fill('#n-country', country)
  await p.getByRole('button', { name: 'Create supplier' }).click(); await p.waitForTimeout(500)
  return p.url()
}
await goto('/suppliers/A', 'u-analyst-a'); await p.waitForSelector('[data-testid="ownership-chain-none"]')
{
  const rows = await p.locator('tr', { hasText: /^(Capacity|Ownership|Origin|Product forms|Asset type)/ }).evaluateAll((r) => r.map((x) => x.innerText.replace(/\s+/g, ' ')))
  ok('7 candidate A (no registry match): capacity, ownership, origin and asset rows read "Representative (client candidate)", never Credibl', rows.length >= 4 && rows.every((r) => /Representative \(client candidate\)/.test(r) && !/\bCredibl\b/.test(r.replace(/Real data/g, ''))), rows.join(' | ').slice(0, 400))
  const head = await p.locator('.row', { hasText: 'Registry (C-05)' }).first().innerText()
  ok('7 the header says "No registry match" and no "Registry: Complete" badge is shown for a candidate', /No registry match/.test(head) && !/\bComplete\b/.test(head), head)
  const metrics = await p.locator('table', { hasText: 'Conflict intensity at origin' }).first().locator('tr', { hasText: 'Conflict intensity at origin' }).first().innerText()
  ok('7 conflict score, producer scores and origin concentration read Representative, not Credibl', /Representative \(client candidate\)/.test(metrics) && !/Credibl\b/.test(metrics.replace(/Credibl World Monitor/g, '')), metrics.replace(/\s+/g, ' '))
  ok('7 the no-match card says so and still states the registry honestly (capacity 3 of 10 sites, location 2, 1 complete)', /No registry match/.test(await p.locator('[data-testid="ownership-chain-none"]').innerText()) && /capacity is known for 3 of 10 sites, location for 2, and 1 record is complete/.test(await p.locator('[data-testid="ownership-chain-none"]').innerText()))
}
await goto('/suppliers', 'u-analyst-a'); await p.waitForSelector('table tbody tr')
// CHANGED (expected, not loosened): the header says Representative; "(client candidate)" is in its tooltip (25 Dec)
ok('7 the dashboard capacity column is labelled Representative, with (client candidate) in its tooltip', /Capacity \(t\/yr\)[\s\S]*Representative/i.test(await p.locator('thead').first().innerText()) && /Representative \(client candidate\)/.test(await p.locator('thead th[data-col="capacity"] .badge').first().getAttribute('title')))
{
  const url = await addSupplier('Hemerdon', 'United Kingdom')
  const id = url.match(/[?&]s=([^&]+)/)?.[1]
  ok('7 a supplier added as Hemerdon in the United Kingdom is created (an id comes back)', !!id, url)
  globalThis.hemId = id
  if (!id) throw new Error(`cannot run the Hemerdon chain checks: no supplier id came back from adding the supplier (${url})`)
  {
    await goto(`/suppliers/${id}`, 'u-analyst-a'); await p.waitForSelector('[data-testid="ownership-chain"]')
    const c = p.locator('[data-testid="ownership-chain"]')
    const g = async (k) => (await c.locator(`[data-testid="chain-${k}"]`).innerText()).replace(/\s+/g, ' ')
    ok('7 Hemerdon: a real C-05 record. Owner Tungsten West plc (share 100%), operator Drakelands Restoration Limited, site Hemerdon', /Tungsten West plc/.test(await g('Owner')) && /100%/.test(await g('Owner')) && /Drakelands Restoration Limited/.test(await g('Operator')) && /Hemerdon/.test(await g('Site')), await g('Owner'))
    ok('7 the registry confidence is the registry\'s own word ("Confidence: High"), shown without colour', /Confidence: High/.test(await g('Owner')) && (await c.locator('.badge:not(.b-ok)').filter({ hasText: /High|Medium/ }).count()) === 0)
    ok('7 capacity 3,320 is a real figure; location is "Not reported" (null, with its reason), never 0', /3,320/.test(await g('capacity')) && /Not reported/.test(await g('location')) && !/\b0\b/.test((await g('location')).replace(/not reported.*/i, '')))
    ok('7 the registry record is "Partial" (missing named), and the honest counts are stated', /Partial/.test(await c.innerText()) && /capacity is known for 3 of 10 sites, location for 2, and 1 record is complete/.test(await g('capacity').then(() => c.locator('[data-testid="registry-honesty"]').innerText())))
    const hdr = await p.locator('.row', { hasText: 'Registry (C-05)' }).first().innerText()
    ok('7 a matched supplier shows the real registry state, not "No registry match"', !/No registry match/.test(hdr) && /Partial|Complete/.test(hdr), hdr)
    const capRow = (await p.locator('tr', { hasText: /^Capacity/ }).first().innerText()).replace(/\s+/g, ' ')
    ok('7 and its capacity row is credited to the firm (Credibl), from the record', /3,320/.test(capRow) && /Credibl/.test(capRow), capRow)
  }
}

// ---- item 8: every figure goes through FigureLine: null, "Not scaled", never_show, and the registry's text confidence scale ----
await goto('/market', 'u-analyst-a'); await p.waitForSelector('[data-testid="price-catalogue"]')
{
  const cat = p.locator('[data-testid="price-catalogue"]')
  const bench = (await cat.locator('[data-testid="series-apt_cif_rotterdam_baltimore"]').innerText()).replace(/\s+/g, ' ')
  // CHANGED (expected, not loosened): the status of a benchmark with no figures now reads "Listed by Credibl, no figures (licence needed)" (Credibl documents, 23 Dec), not "Not covered"
  ok('8 never_show: the C-04 benchmark records show "Not shown", with no price and no supplier value', /Not shown/.test(bench) && !/\d{2,3},\d{3}|EUR|USD \d/.test(bench) && /Listed by Credibl, no figures \(licence needed\)/.test(bench), bench)
  ok('8 the benchmark rows say the licence is the reason in Details (benchmark licence, never show)', /Benchmark licence/.test(bench) && /Never show/.test(bench), bench)
  const proxy = (await cat.locator('[data-testid="series-eu_import_uv_ferro_tungsten"]').innerText()).replace(/\s+/g, ' ')
  ok('8 a proxy series in the same table shows its latest price through the same line (EUR, source, as-of, Not scaled)', /112,686/.test(proxy) && /Not scaled/.test(proxy) && /Eurostat/.test(proxy), proxy)
  const nulls = (await p.locator('[data-testid="price-proxy"]').innerText()).replace(/\s+/g, ' ')
  ok('8 a null figure is its own state, never 0: the thin-trade month says why', /Too little trade to price|Too few indicators/.test(nulls))
}
{
  // every figure on the main screens is a FigureLine: none prints a raw number outside it (static check of the source) and every line carries a Details toggle
  const fs = await import('node:fs'); const path = await import('node:path')
  const root = path.resolve(new URL('../frontend/src', import.meta.url).pathname)
  const files = [...['screens', 'components', 'prototype'].flatMap((d) => fs.readdirSync(path.join(root, d)).map((f) => path.join(root, d, f)))].filter((f) => /\.tsx$/.test(f))
  const allow = new Set(['FigureLine.tsx', 'SourceEditions.tsx'])
  const bad = files.filter((f) => !allow.has(path.basename(f))).flatMap((f) => fs.readFileSync(f, 'utf8').split('\n').map((l, i) => [f, i + 1, l]).filter(([, , l]) => /Number\([^)]*\.value\)|\.value\)?\.toLocale|\.value\}/.test(l) && !/e\.target\.value|\{x\.value\}|\bvalue=\{|input\.value|\.value \?\? ''/.test(l)))
  ok('8 no screen prints a supplier figure\'s .value directly (only FigureLine and shownValue read it)', bad.length === 0, bad.map(([f, n, l]) => `${path.basename(f)}:${n} ${String(l).trim().slice(0, 90)}`).join(' | '))
}
{
  const all = await p.locator('.figure-line').count(); const withDetails = await p.locator('.figure-line details').count()
  ok('8 every FigureLine on the Market overview has a Details toggle (keyboard reachable)', all > 20 && all === withDetails, `${all} lines, ${withDetails} details`)
}
await goto('/suppliers/A', 'u-analyst-a')
{
  const id = null
}

// ---- item 3: score history and trend (C-07 sample), ratings only for client-facing roles ----
await goto('/market', 'u-analyst-a'); await p.waitForSelector('td.heat')
{
  const tr = async (c) => (await p.locator(`[data-testid="risk-${c}"] [data-testid="trend"]`).first().innerText()).replace(/\s+/g, ' ')
  const cnText = await tr('CN')
  ok('3 China: a 12-month trend with the supplier\'s trend word, and hollow months marked as rebuilt', /12 months, Dec 2025 to Nov 2026/.test(cnText) && /trend steady/.test(cnText) && /hollow: rebuilt from the edition of the time/.test(cnText), cnText)
  const cnLabel = await p.locator('[data-testid="risk-CN"] [data-testid="trend"] svg').getAttribute('aria-label')
  ok('3 a client-facing role sees ratings in the trend (amber by month), never a number', /^Rating by month/.test(cnLabel) && /2026-11 amber/.test(cnLabel) && !/\d\.\d/.test(cnLabel + cnText), cnLabel)
  const ruText = await tr('RU')
  ok('3 Russia: shows the method revision (revision 2 from Apr 2026) next to its trend', /Revised from Apr 2026 \(revision 2\)/.test(ruText), ruText)
  ok('3 a country with no history in the sample says "No history sample", not an empty line (Kazakhstan)', /No history sample/.test(await p.locator('[data-testid="risk-KZ"] [data-testid="trend-none"]').innerText()) && (await p.locator('[data-testid="risk-KZ"] [data-testid="trend"]').count()) === 0)
  ok('3 a country with no C-07 record at all has no trend line (United States)', (await p.locator('[data-testid="risk-US"] [data-testid="trend"], [data-testid="risk-US"] [data-testid="trend-none"]').count()) === 0)
}
await goto('/market', 'u-steward'); await p.waitForSelector('td.heat')
{
  const lab = await p.locator('[data-testid="risk-RU"] [data-testid="trend"] svg').getAttribute('aria-label')
  // CHANGED (expected, not loosened): Credibl: bands only, 23 Dec.
  ok('3 the delivery team sees ratings by month, no scores: Russia', /^Rating by month/.test(lab) && !/2\.33/.test(lab), lab)
}
// ---- item 4: methodology version, computed_at, and "revised since saved" ----
await goto('/market', 'u-analyst-a'); await p.waitForSelector('[data-testid="risk-method"]')
{
  const m = (await p.locator('[data-testid="risk-method"]').innerText()).replace(/\s+/g, ' ')
  ok('4 the risk table states the methodology version and its status, its revision (Credibl no longer sends the computed time), the release and the dataset', /Methodology c07\.country\.1 \(proposed\)/.test(m) && /revision \d/.test(m) && /release rs-2026-11/.test(m) && /dataset c07_risk_scores@1/.test(m), m)
}
await goto('/comparison', 'u-analyst-a'); await p.waitForSelector('#cmp-save')
await p.fill('#cmp-save', 'Risk version check'); await p.getByRole('button', { name: /^Save/ }).first().click(); await p.waitForTimeout(400)
await gotoClosed('/saved', 'u-analyst-a'); await p.waitForSelector('table')
await p.locator('tr', { hasText: 'Risk version check' }).first().getByRole('button', { name: /Open/ }).click().catch(async () => { await p.locator('tr', { hasText: 'Risk version check' }).first().getByText('Open').click() })
await p.waitForSelector('[data-testid="saved-risk"]')
{
  const t1 = (await p.locator('[data-testid="saved-risk"]').innerText()).replace(/\s+/g, ' ')
  ok('4 a new save records the method, release and score revisions (not a computed time), and reads "Unchanged since saved"', /Method c07\.country\.1, release rs-2026-11, revisions CN 1, RU 2/.test(t1) && /Unchanged since saved/.test(t1) && !/Revised since saved/.test(t1), t1)
  // the supplier later revises Russia's score: the saved record is older than what is served now
  await p.evaluate(() => { const k = 'proto.saved.v1'; const v = JSON.parse(localStorage.getItem(k)); const s = v.find((x) => x.name === 'Risk version check'); s.riskScores.revisions.RU = 1; localStorage.setItem(k, JSON.stringify(v)) })
  await p.reload(); await p.waitForSelector('table'); await p.locator('tr', { hasText: 'Risk version check' }).first().getByText('Open').click(); await p.waitForSelector('[data-testid="saved-risk"]')
  const t2 = (await p.locator('[data-testid="saved-risk"]').innerText()).replace(/\s+/g, ' ')
  ok('4 when the supplier has revised a score since the save, the saved comparison says "Revised since saved" and why', /Revised since saved: the RU score moved from revision 1 to 2/.test(t2), t2)
  await p.evaluate(() => { const k = 'proto.saved.v1'; const v = JSON.parse(localStorage.getItem(k)); const s = v.find((x) => x.name === 'Risk version check'); s.riskScores.methodologyVersion = 'c07.country.0'; localStorage.setItem(k, JSON.stringify(v)) })
  await p.reload(); await p.waitForSelector('table'); await p.locator('tr', { hasText: 'Risk version check' }).first().getByText('Open').click(); await p.waitForSelector('[data-testid="saved-risk"]')
  ok('4 a saved comparison made on an older method version says so', /the method changed from c07\.country\.0 to c07\.country\.1/.test(await p.locator('[data-testid="saved-risk"]').innerText()))
}
await p.locator('tr', { hasText: 'APT renewal, first shortlist (example)' }).first().getByText('Open').click(); await p.waitForTimeout(300)
ok('4 an older save (the example) says the version was not recorded, never "unchanged"', /Not recorded: this comparison was saved before the risk score version was kept/.test(await p.locator('[data-testid="saved-risk"]').innerText()) && !/Unchanged/.test(await p.locator('[data-testid="saved-risk"]').innerText()))

// ---- 3b: representative rows carry no real source text, dates, licence or credit; real records keep theirs ----
await goto('/suppliers/A', 'u-analyst-a'); await p.waitForSelector('[data-testid="ownership-chain-none"]')
{
  const REAL = /USGS|UCDP|Geological Survey|Uppsala|Compiled by Credibl|company filings|Company filings|filings and technical|Mineral Commodity|\bMCS\b|licen[cs]e|Public domain|CC BY|as of|\d{1,2} \w{3} 20\d\d/i
  const rep = 'Representative value for a client candidate; no registry match'
  // a refinery has no Mine life row (covered by the metric table below); a mine does, so Mine life is checked on a mine candidate, Costa Alta Mining (C), further down
  for (const item of ['Capacity', 'Origin', 'Ownership']) {
    const r = p.locator('tr', { has: p.locator('td', { hasText: new RegExp(`^${item}$`) }) }).first()
    if (!(await r.count())) { ok(`3b candidate A, ${item}: the row exists`, false, 'row not found'); continue }
    const t = (await r.innerText()).replace(/\s+/g, ' ')
    ok(`3b candidate A, ${item}: the source is "${rep}", with no real source, date, licence or credit`, t.includes(rep) && !REAL.test(t.replace(rep, '')), t)
  }
  for (const label of ['Producer capacity and mine life', 'Origin concentration', 'Conflict intensity at origin']) {
    const r = p.locator('tr', { has: p.locator('td', { hasText: label }) }).first()
    if (!(await r.count())) { ok(`3b candidate A, ${label}: the metric row exists`, false, 'row not found'); continue }
    const t = (await r.innerText()).replace(/\s+/g, ' ')
    ok(`3b candidate A, ${label}: Representative (client candidate), the standard source line, no real source, date, licence or credit`, /Representative \(client candidate\)/.test(t) && t.includes(rep) && !REAL.test(t.replace(/Representative \(client candidate\)/g, '').replace(rep, '').replace(/C-0\d/g, '')), t)
  }
}
{
  await goto('/suppliers/C', 'u-analyst-a'); await p.waitForSelector('h1')
  const REALM = /USGS|UCDP|Geological Survey|Uppsala|Compiled by Credibl|company filings|Company filings|Mineral Commodity|\bMCS\b|licen[cs]e|Public domain|CC BY|\d{1,2} \w{3} 20\d\d/i
  const r = p.locator('tr', { has: p.locator('td', { hasText: /^Mine life$/ }) }).first()
  if (!(await r.count())) ok('3b mine candidate C, Mine life: the row exists (a mine has a mine life)', false, 'row not found')
  else {
    const t = (await r.innerText()).replace(/\s+/g, ' ')
    ok('3b mine candidate C, Mine life: Representative (client candidate), with no real source, date, licence or credit', /Representative \(client candidate\)/.test(t) && !REALM.test(t.replace('Representative value for a client candidate; no registry match', '')), t)
  }
}
{
  if (!globalThis.hemId) throw new Error('cannot run the Hemerdon 3b checks: the supplier id from the add-supplier step is missing')
  {
    await goto(`/suppliers/${globalThis.hemId}`, 'u-analyst-a'); await p.waitForSelector('[data-testid="ownership-chain"]')
    const cap = (await p.locator('tr', { has: p.locator('td', { hasText: /^Capacity$/ }) }).first().innerText()).replace(/\s+/g, ' ')
    ok('3b Hemerdon (a real C-05 match): the capacity row keeps its real source text (company disclosure) and is credited to the firm', /3,320/.test(cap) && /Company disclosure|Company filings|filings/.test(cap) && /Credibl/.test(cap) && !/Representative/.test(cap), cap)
    const own = (await p.locator('tr', { has: p.locator('td', { hasText: /^Ownership$/ }) }).first().innerText()).replace(/\s+/g, ' ')
    ok('3b Hemerdon: ownership is the real owner and is not marked representative', /Tungsten West plc/.test(own) && !/Representative/.test(own), own)
  }
}
// the pack: representative metric rows carry no real source, date or licence either
await goto('/decision', 'u-analyst-a'); await p.waitForSelector('#rec'); await p.selectOption('#rec', { index: 1 }); await p.fill('#why', 'Lowest landed cost with green ratings on every dimension.'); await p.waitForTimeout(500)
{
  const rows = await p.locator('tr', { has: p.locator('td', { hasText: /^(Origin concentration|Conflict intensity at origin|Producer capacity and mine life)/ }) }).evaluateAll((r) => r.map((x) => x.innerText.replace(/\s+/g, ' ')))
  const rep = 'Representative value for a client candidate; no registry match'
  ok('3b the decision page lists those metrics with the representative source line and no real source or licence text', rows.length >= 3 && rows.every((t) => t.includes(rep) && !/USGS|UCDP|Compiled by Credibl|Geological|licen[cs]e|Public domain/i.test(t.replace(rep, ''))), rows.slice(0, 2).join(' | ').slice(0, 400))
}
ok('the demo build never calls the API or Credibl for C-01 or C-02', !net.some((u) => /\/api\/credibl|\/v1\/commodities|\/v1\/health/.test(u)), net.filter((u) => /credibl|\/v1\//.test(u)).slice(0, 5).join(' '))
ok('no page errors', errors.length === 0, errors.join(' | '))
await finish(browser)
