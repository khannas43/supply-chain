// Two browsers, one API. A change saved by one user is what the other user sees after a refresh.
// Usage:  APP_URL=http://127.0.0.1:5180 node server.mjs     (the API must be AUTH_MODE=dev and TEST_ENDPOINTS=1)
import { as, devPage, launch, openSections, reporter, resetStores } from './lib.mjs'

await resetStores()
const { ok, finish } = reporter()
const browser = await launch()
const admin = await devPage(browser)
const other = await devPage(browser)
const A = 'u-admin'
const B = 'u-analyst-a'

const saved = (page, path) => page.waitForResponse((r) => r.url().includes(path) && r.request().method() === 'POST' && r.ok())

// ---- a setting saved in one browser is in the other after a refresh ----
await admin.page.goto(as('/configuration', A))
await admin.page.waitForSelector('#cfg-cap-on')
await admin.page.locator('#cfg-cap-on').check()
await admin.page.fill('#cfg-cap', '16')
await Promise.all([
  admin.page.waitForResponse((r) => r.url().includes('/api/settings') && r.request().method() === 'PUT' && r.ok()),
  admin.page.locator('section:has(#cfg-cap)').getByRole('button', { name: 'Save', exact: true }).click(),
])
await other.page.goto(as('/configuration', B))
await other.page.locator('section:has(#cfg-cap-on)').getByText('Current: 16 suppliers').waitFor()
ok('a setting saved by one user is visible to the other', /Current: 16 suppliers/.test(await other.page.locator('section:has(#cfg-cap-on)').innerText()))

await other.page.goto(as('/audit', B))
await other.page.locator('tbody').getByText('Comparison cap').waitFor()
ok('an audit event recorded in one browser appears in the other', /Comparison cap/.test(await other.page.locator('tbody').innerText()) && /No cap → 16/.test(await other.page.locator('tbody').innerText()))

// ---- a quote file loaded in one browser, as the original bytes, is in the other ----
const csv = 'supplier,price_usd_per_t,currency,unit,freight_usd,insurance_usd,handling_usd,tariff_pct,payment_terms,lead_weeks,quote_date,fx_rate,fx_rate_date\nArdenne Tungsten Refining,40000,USD,t,45000,9000,6000,0,Net 60,8,2026-11-20,,\n'
await admin.page.goto(as('/data', A))
await admin.page.locator('input[aria-label="Quote file"]').setInputFiles({ name: 'original-quotes.csv', mimeType: 'text/csv', buffer: Buffer.from(csv) })
await admin.page.waitForSelector('text=Row check')
const [sent, response] = await Promise.all([
  admin.page.waitForRequest((r) => r.url().includes('/api/quotes/commit') && r.method() === 'POST'),
  saved(admin.page, '/api/quotes/commit'),
  admin.page.getByRole('button', { name: /Approve and load/ }).click(),
])
const body = sent.postDataJSON()
ok('the original uploaded file is sent', body.fileName === 'original-quotes.csv' && typeof body.contentBase64 === 'string' && body.contentBase64.length > 10 && !body.text)
ok('the quote load is accepted', response.ok())
await other.page.goto(as('/data', B))
// CHANGED (expected, not loosened): the filter bar's pick list also names the file, so the table cell is looked for (25 Dec).
await other.page.locator('td', { hasText: 'original-quotes.csv' }).first().waitFor()
ok('a quote loaded by one user appears for the other', (await other.page.locator('td', { hasText: 'original-quotes.csv' }).count()) > 0)

// ---- a pack issued in one browser appears in the other ----
await admin.page.goto(as('/decision', A))
await admin.page.waitForSelector('#rec')
await admin.page.selectOption('#rec', { index: 1 })
await admin.page.fill('#why', 'Lowest landed cost with green ratings on every dimension.')
await Promise.all([
  saved(admin.page, '/api/decision/submit'),
  admin.page.getByRole('button', { name: 'Submit for review' }).click(),
])
await other.page.goto(as('/decision', B))
const review = other.page.waitForResponse((r) => r.url().includes('/api/decision/review') && r.ok())
await other.page.getByRole('button', { name: 'Confirm the comparison and pack' }).click()
await review
await Promise.all([
  saved(other.page, '/api/decision/issue'),
  other.page.getByRole('button', { name: /Issue pack version/ }).click(),
])
await admin.page.goto(as('/decision', A))
await admin.page.getByText('1 issued so far').waitFor()
ok('a decision pack issued by one user appears for the other', /1 issued so far/.test(await admin.page.locator('body').innerText()) && (await admin.page.getByRole('button', { name: 'Open', exact: true }).count()) === 1)

// ---- a viewer cannot write, and the refusal is shown ----
// Configuration is not on a viewer's menu, so the write uses the same store call that screen's Save button makes.
const viewer = await devPage(browser)
await viewer.page.goto(as('/market', 'u-viewer'))
// CHANGED (expected, not loosened): Market overview sections are folded at first, so the chart is waited for after opening them.
await openSections(viewer.page)
await viewer.page.waitForSelector('canvas')
const [refused] = await Promise.all([
  viewer.page.waitForResponse((r) => r.url().includes('/api/settings') && r.request().method() === 'PUT'),
  viewer.page.evaluate(async () => {
    const mod = await import('/src/prototype/settings.ts')
    mod.setComparisonLimit(9, 'Executive Viewer')
  }),
])
await viewer.page.getByRole('alert').getByText(/Requires one of/).waitFor()
ok('a viewer write returns 403', refused.status() === 403)
ok('a viewer write shows the error', /Requires one of: analyst, steward, admin/.test(await viewer.page.getByRole('alert').innerText()))
await admin.page.goto(as('/configuration', A))
await admin.page.locator('section:has(#cfg-cap-on)').getByText('Current: 16 suppliers').waitFor()
ok('the refused write did not change the shared setting', /Current: 16 suppliers/.test(await admin.page.locator('section:has(#cfg-cap-on)').innerText()))

await admin.ctx.close()
await other.ctx.close()
await viewer.ctx.close()
await finish(browser)
