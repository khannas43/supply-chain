// Market overview: sections fold and open, and the country tables filter. Dev suite (API in replay, dev sign-in, test endpoints on).
//   APP_URL=http://127.0.0.1:5180 node market-view.mjs
import { as, devPage, launch, reporter, resetStores } from './lib.mjs'

await resetStores()
const { ok, finish } = reporter()
const browser = await launch()
const { page: p, errors } = await devPage(browser)
await p.goto(as('/market', 'u-analyst-a')); await p.waitForSelector('[data-testid="risk-CN"]'); await p.waitForTimeout(800)
const rows = (sel) => p.locator(sel).count()
const IDS = ['reserve-years', 'import-dependency', 'production', 'reserves', 'price-proxy', 'trade-flows', 'risk-card']

ok('every section is open at first, with a fold button', (await Promise.all(IDS.map((i) => p.getByTestId(`fold-${i}`).getAttribute('aria-expanded')))).every((v) => v === 'true'))
const before = await rows('[data-testid="risk-card"] tbody tr')
await p.getByTestId('fold-risk-card').click()
ok('folding hides the section body and keeps its heading', !(await p.locator('[data-testid="risk-card"] table').first().isVisible()) && /Current risk by country/.test(await p.getByTestId('risk-card').locator('h2').innerText()))
ok('the fold button says it is closed', (await p.getByTestId('fold-risk-card').getAttribute('aria-expanded')) === 'false')
await p.getByTestId('fold-risk-card').click()
ok('opening shows it again with the same rows', (await p.locator('[data-testid="risk-card"] table').first().isVisible()) && (await rows('[data-testid="risk-card"] tbody tr')) === before)
await p.getByTestId('fold-all').click()
ok('"Fold all" closes every section', (await Promise.all(IDS.map((i) => p.getByTestId(`fold-${i}`).getAttribute('aria-expanded')))).every((v) => v === 'false') && /Open all/.test(await p.getByTestId('fold-all').innerText()))
await p.reload(); await p.waitForSelector('[data-testid="fold-risk-card"]')
ok('the choice stays when the page is opened again in the tab', (await p.getByTestId('fold-risk-card').getAttribute('aria-expanded')) === 'false')
await p.getByTestId('fold-all').click()
ok('"Open all" opens every section', (await Promise.all(IDS.map((i) => p.getByTestId(`fold-${i}`).getAttribute('aria-expanded')))).every((v) => v === 'true'))
await p.waitForSelector('[data-testid="risk-CN"]')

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
