// The data supplier's real sample answers on screen: each figure with its source, licence, display class and as-of date; a missing figure is
// never zero; confidence reads "Not scaled" until a scale is agreed. Runs on the standalone demo.
//   APP_URL=http://127.0.0.1:5190 node credibl.mjs
import { APP, launch, reporter } from './lib.mjs'

const { ok, finish } = reporter()
const browser = await launch()
const p = await (await browser.newContext({ viewport: { width: 1440, height: 1000 } })).newPage()
const errors = []; p.on('pageerror', (e) => errors.push(String(e)))
const body = async () => (await p.locator('body').innerText()).replace(/\s+/g, ' ')
const goto = async (path, as = 'u-analyst-a') => { await p.goto(`${APP}${path}${path.includes('?') ? '&' : '?'}as=${as}`); await p.waitForSelector('.page-head h1') }
const rowOf = async (scope, text) => (await scope.locator('tr', { hasText: text }).first().innerText()).replace(/\s+/g, ' ')

// ---- item 1: years of reserves ----
await goto('/market')
const ry = p.locator('[data-testid="reserve-years"]')
await ry.waitFor()
let t = (await ry.innerText()).replace(/\s+/g, ' ')
ok('1 Market overview: the section names the year and says the figures are real C-02 data', /Years of reserves by country, 2025/.test(t) && /Real data: C-02/.test(t))
const cn = await rowOf(ry, 'China')
ok('1 China shows both inputs and the result: reserves 2,500,000 t W, 2025 production 67,000 t W, 37.3 years', /2,500,000 t W/.test(cn) && /67,000 t W/.test(cn) && /37\.3 years/.test(cn), cn.slice(0, 200))
ok('1 every figure carries its source, licence, display class and as-of', /USGS Mineral Commodity Summaries 2026/.test(cn) && /Public domain/.test(cn) && /Free to show/.test(cn) && /as of 2025/.test(cn), cn.slice(0, 260))
ok('1 the method says who worked it out: reported, estimated by the source, derived by Credibl', /Reported/.test(cn) && /Estimated by the source/.test(cn) && /Derived by Credibl/.test(cn) && /Formula c02\.years_left/.test(cn), cn.slice(0, 300))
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
await p.locator('[data-testid="reserve-years"] a', { hasText: 'China' }).first().click(); await p.waitForSelector('[data-testid="country-reserve-years"]')
t = await body()
ok('1 Country view: reachable from the table, shows reserves, production and years of reserves with the year', /China/.test(t) && /2,500,000 t W/.test(t) && /67,000 t W/.test(t) && /37\.3 years/.test(t) && /Mine production, 2025/.test(t))
ok('1 Country view: source, licence, display class, as-of and "Not scaled" are on every figure', (await p.locator('[data-testid="country-reserve-years"] .figure-meta').allInnerTexts()).every((x) => /USGS Mineral Commodity Summaries 2026/.test(x) && /Public domain/.test(x) && /Free to show/.test(x) && /as of 2025/.test(x) && /Not scaled/.test(x)))
await goto('/market/country/KZ'); t = await body()
ok('1 Country view: a country with no reserves figure says so, and does not show 0', /Not available: the source prints NA/.test(t) && !/\b0 years\b/.test(t))
await goto('/market/country/ZZ'); t = await body()
ok('1 Country view: an unknown country says there is no record rather than showing blanks', /No supply record for this country/.test(t))
ok('no page errors', errors.length === 0, errors.join(' | '))
await finish(browser)
