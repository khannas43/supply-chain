// Market overview: sections fold and open, and the country tables filter. Dev suite (API in replay, dev sign-in, test endpoints on).
//   APP_URL=http://127.0.0.1:5180 node market-view.mjs
import { as, devPage, launch, openSections, reporter, resetStores } from './lib.mjs'

await resetStores()
const { ok, finish } = reporter()
const browser = await launch({ folds: 'default' })
const { page: p, errors } = await devPage(browser)
await p.goto(as('/market', 'u-analyst-a')); await p.waitForSelector('[data-testid="fold-risk-card"]'); await p.waitForTimeout(800)
const rows = (sel) => p.locator(sel).count()
// CHANGED (expected, not loosened): "Fold all" removed and every section has its own chevron, Source editions included (25 Dec).
const IDS = ['reserve-years', 'source-editions', 'import-dependency', 'production', 'reserves', 'price-proxy', 'trade-flows', 'risk-card']

// CHANGED (expected, not loosened): Market overview opens folded, all but the first section (25 Dec).
const open = async () => Promise.all(IDS.map((i) => p.getByTestId(`fold-${i}`).getAttribute('aria-expanded')))
ok('on a first visit only the first section, years of reserves, is open', (await open()).join() === IDS.map((i) => String(i === 'reserve-years')).join(), (await open()).join())
ok('a folded section still shows its title and its data label', (await Promise.all(IDS.slice(1).map(async (i) => { const h = p.locator(`section.card:has([data-testid="fold-${i}"]) > header`); return (await h.locator('h2').isVisible()) && (await h.locator('.badge').first().isVisible()) }))).every(Boolean))
await p.getByTestId('fold-production').click(); await p.waitForTimeout(700)
const widths = await p.locator('section.card:has([data-testid="fold-production"]) [data-drawn-theme]').evaluate((el) => [el.clientWidth, el.querySelector('canvas')?.clientWidth ?? 0])
ok('a chart draws at its full width when its section is opened for the first time', widths[0] > 200 && widths[1] === widths[0], widths.join(' / '))
await openSections(p)
const before = await rows('[data-testid="risk-card"] tbody tr')
await p.getByTestId('fold-risk-card').click()
ok('folding hides the section body and keeps its heading', !(await p.locator('[data-testid="risk-card"] table').first().isVisible()) && /Current risk by country/.test(await p.getByTestId('risk-card').locator('h2').innerText()))
ok('the fold button says it is closed', (await p.getByTestId('fold-risk-card').getAttribute('aria-expanded')) === 'false')
await p.getByTestId('fold-risk-card').click()
ok('opening shows it again with the same rows', (await p.locator('[data-testid="risk-card"] table').first().isVisible()) && (await rows('[data-testid="risk-card"] tbody tr')) === before)
ok('there is no "Fold all sections" button', (await p.getByTestId('fold-all').count()) === 0)
for (const id of IDS) await p.getByTestId(`fold-${id}`).click()
ok('each section folds by its own icon', (await Promise.all(IDS.map((i) => p.getByTestId(`fold-${i}`).getAttribute('aria-expanded')))).every((v) => v === 'false'))
const boxes = await Promise.all(IDS.map(async (i) => { const b = await p.getByTestId(`fold-${i}`).boundingBox(); const h = await p.getByTestId(`fold-${i}`).locator('xpath=ancestor::header[1]').boundingBox(); return { size: Math.min(b.width, b.height), gap: h.x + h.width - (b.x + b.width) } }))
ok('the icon is at least 32 px and sits at the right end of its header', boxes.every((x) => x.size >= 32 && x.gap < 2), JSON.stringify(boxes))
await p.reload(); await p.waitForSelector('[data-testid="fold-risk-card"]')
ok('the choice stays when the page is opened again in the tab', (await p.getByTestId('fold-risk-card').getAttribute('aria-expanded')) === 'false')
for (const id of IDS) { await p.getByTestId(`fold-${id}`).focus(); await p.keyboard.press('Enter') }
ok('and each opens again from the keyboard', (await Promise.all(IDS.map((i) => p.getByTestId(`fold-${i}`).getAttribute('aria-expanded')))).every((v) => v === 'true'))
await p.waitForSelector('[data-testid="risk-CN"]')
// a link to a section opens it, on a tab that has not chosen anything (sign-out, which clears the choices, is checked in signin)
await p.evaluate(() => sessionStorage.removeItem('proto.folds.v2'))
await p.goto(as('/market', 'u-analyst-a') + '#trade-flows'); await p.reload(); await p.waitForSelector('[data-testid="fold-trade-flows"]'); await p.waitForTimeout(500)
ok('a link to a section opens it, and only it besides the first', (await open()).join() === IDS.map((i) => String(i === 'reserve-years' || i === 'trade-flows')).join(), (await open()).join())
await openSections(p)

// filters
const risk = async () => (await p.locator('[data-testid^="risk-"]').evaluateAll((r) => r.map((x) => x.getAttribute('data-testid')))).filter((t) => /^risk-[A-Z]{2}$|^risk-other$/.test(t))
const all = (await risk()).length
await p.fill('#f-risk', 'chin')
const r1 = await risk()
ok('the country box narrows the risk table (China)', r1.length >= 1 && r1.length < all && r1.includes('risk-CN'), r1.join(','))
ok('and says how many are shown', /Showing \d+ of \d+ countries/.test(await p.locator('[data-testid="risk-card"] [data-testid="filter-count"]').innerText()))
await p.fill('#f-risk', 'zzzz')
ok('no match says so, and shows no rows', (await p.getByTestId('risk-none').count()) === 1 && (await risk()).length === 0)
await p.fill('#f-risk', '')
const sizes = {}; let proven = false
for (const [val, word] of [['green', /Green/i], ['amber', /Amber/i], ['red', /Red/i]]) {
  await p.selectOption('#f-rating', val)
  const got = await risk(); sizes[val] = got.length
  if (got.length) {
    const texts = await Promise.all(got.map((id) => p.getByTestId(id).innerText()))
    proven = got.length < all && texts.every((t) => word.test(t.replace(/\s+/g, ' '))) || proven
  }
}
ok('the rating filter keeps only the countries of the chosen rating, and the three together are not more than all', proven && sizes.green + sizes.amber + sizes.red <= all, JSON.stringify({ all, ...sizes }))
await p.selectOption('#f-rating', 'any')
ok('"Any" shows every country again', (await risk()).length === all)
if (await p.locator('#f-measure').count()) {
  await p.check('#f-measure')
  const m = await risk()
  ok('"Export measure in force" keeps only countries with a measure (China)', m.includes('risk-CN') && m.length < all, m.join(','))
  await p.uncheck('#f-measure')
}
// trade: the year is the one Credibl answered, for every product and importer (25 Dec)
const dep = p.getByTestId('import-dependency')
ok('the import dependency section has rows and names the answered year', (await dep.locator('tbody tr').count()) > 1 && /Import dependency, APT \(HS 2841\.80\), 2024/.test(await dep.innerText()))
ok('it offers every product Credibl answered', (await dep.locator('#f-dep-product option').count()) === 4)
await p.selectOption('#f-dep-product', 'metal')
await dep.locator('tbody tr td').first().waitFor() // the other products' rows are fetched when picked
ok('choosing a product shows its importers', /tungsten metal, 2024/.test(await dep.locator('h2').innerText()) && /of 161/.test(await dep.innerText()))
await p.selectOption('#f-dep-product', 'apt')
const fl = p.getByTestId('trade-flows')
await fl.locator('tbody tr td:nth-child(4)').first().waitFor()
const firstImporter = await p.inputValue('#f-flow-importer')
ok('main trade flows has rows for the largest importer, ranked, with the coverage said', (await fl.locator('tbody tr').count()) > 0 && /Partner detail for \d+ of \d+ importers/.test(await fl.innerText()), firstImporter)
await p.selectOption('#f-flow-importer', { index: 1 })
await p.waitForTimeout(800)
ok('picking another importer fetches and shows its list', (await p.inputValue('#f-flow-importer')) !== firstImporter && (await fl.locator('tbody tr td:nth-child(4)').count()) > 0)
// past figures revised by USGS
const ed = p.getByTestId('source-editions')
ok('the revisions part is named and explained, with a year for each past year', /Past figures revised by USGS/i.test(await ed.innerText()) && /what the earlier edition said/.test(await ed.innerText()) && (await ed.locator('#f-rev-year option').allInnerTexts()).join() === '2021,2022,2023,2024')
const none = []
for (const y of ['2022', '2023', '2024']) { await p.selectOption('#f-rev-year', y); none.push((await ed.getByTestId('revision-none').count()) === 1 || (await ed.locator('[data-testid^="correction-"]').count()) > 0) }
ok('a year shows its revisions or says it has none', none.every(Boolean))
await p.fill('#f-reserves', 'chin')
const resRows = await p.locator('[data-testid="reserve-years"] tbody tr').allInnerTexts()
ok('the reserves table filters by country', resRows.length >= 1 && resRows.every((t) => /chin/i.test(t)), resRows.join(' | '))
await p.fill('#f-reserves', '')
await p.fill('#f-importers', 'zzzz')
ok('the importers table filters by importer', (await p.locator('[data-testid="import-dependency"] tbody tr').filter({ hasText: /./ }).count()) === 0 || /No data|empty/i.test(await p.locator('[data-testid="import-dependency"] tbody').innerText()))
await p.fill('#f-importers', '')
await p.fill('#f-risk', 'chin')
await p.getByRole('link', { name: 'Portfolio overview' }).first().click(); await p.waitForTimeout(500)
await p.getByRole('link', { name: 'Market overview' }).first().click(); await p.waitForSelector('#f-risk')
ok('a filter is kept when the person leaves the screen and comes back', (await p.inputValue('#f-risk')) === 'chin')
ok('no script errors', errors.length === 0, errors.join(' | '))
await finish(browser)
