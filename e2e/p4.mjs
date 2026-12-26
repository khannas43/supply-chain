// The last seven partly covered stories, built as far as a prototype goes: tamper-evident audit (NFR-06), role and account changes that
// take effect (PF-04, PF-06), one access rule for every way in (NFR-02), saved comparisons shared within a customer (SC-10), the
// Credibl pull and mapping (PF-02) and the 3-second performance check (NFR-07).
// Usage:  APP_URL=http://127.0.0.1:5180 node p4.mjs
import { APP, as, devPage, launch, reporter, resetStores } from './lib.mjs'

await resetStores()

const { ok, finish } = reporter()
const browser = await launch()
const { ctx, page: p, errors } = await devPage(browser)
const go = async (path, id = 'u-admin') => { await p.goto(as(path, id)); await p.waitForSelector('.page-head h1, .center-card h1') }
const text = () => p.locator('body').innerText()

// ---- NFR-06: tamper-evident audit ----
await go('/audit')
await p.getByRole('button', { name: 'Verify the log' }).click()
await p.getByRole('status').filter({ hasText: 'Verified' }).waitFor()
ok('the audit log verifies as intact', /Verified: all \d+ events match their seals/.test(await p.getByRole('status').filter({ hasText: 'Verified' }).innerText()))
const tamper = await fetch(`${APP}/api/test/audit-tamper`, { method: 'POST' })
if (!tamper.ok) throw new Error(`tamper endpoint ${tamper.status}`)
await go('/audit')
await p.getByRole('button', { name: 'Verify the log' }).click()
await p.getByRole('alert').filter({ hasText: 'chain is broken' }).waitFor()
ok('a record changed outside the app is detected, and the break is located', /chain is broken/.test(await p.getByRole('alert').first().innerText()))
ok('the integrity tile says so', /Broken/.test(await p.locator('.tile', { hasText: 'Integrity' }).innerText()))
const undo = await fetch(`${APP}/api/test/audit-undo`, { method: 'POST' })
if (!undo.ok) throw new Error(`undo endpoint ${undo.status}`)
await go('/audit')
await p.getByRole('button', { name: 'Verify the log' }).click()
await p.getByRole('status').filter({ hasText: 'Verified' }).waitFor()
ok('and it verifies again once the edit is undone', (await p.getByText('Verified: all').count()) === 1)
await go('/audit', 'u-analyst-a')
ok('only an admin sees the demonstration control', (await p.getByRole('button', { name: /Demonstrate: edit/ }).count()) === 0)

// ---- PF-04, PF-06: assignments take effect ----
await go('/access')
await p.getByLabel('Role of risk.analyst.a').selectOption('viewer')
await go('/data', 'u-analyst-a')
ok('a role change on Users and entitlements changes what that person can open', /Access denied|not available|do not have/i.test(await text()))
await go('/market', 'u-analyst-a')
ok('and their menu shrinks to match', (await p.locator('nav a', { hasText: 'Data & quotes' }).count()) === 0)
await go('/access')
await p.getByLabel('Role of risk.analyst.a').selectOption('analyst')
await go('/data', 'u-analyst-a')
ok('changing it back restores the access', (await p.locator('.page-head h1').innerText()).includes('Data'))
await go('/access')
await p.getByLabel('Role of platform.admin').selectOption('viewer')
ok('an admin cannot change their own role', /cannot change your own role/.test(await p.getByRole('alert').first().innerText()))
await p.getByRole('button', { name: 'Disable platform.admin' }).click()
ok('or disable their own account', /cannot disable your own account/.test(await p.getByRole('alert').first().innerText()))
await p.getByRole('button', { name: 'Disable data.steward' }).click()
await go('/market', 'u-steward')
ok('a disabled account is refused', /Account disabled/.test(await p.locator('.center-card h1').innerText()))
await p.getByRole('button', { name: /Continue as Platform Admin/ }).click(); await p.waitForSelector('.page-head h1')
await go('/access')
await p.getByRole('button', { name: 'Enable data.steward' }).click()
await go('/market', 'u-steward')
ok('and let back in once enabled', (await p.locator('.page-head h1').count()) === 1)
await go('/access')
await p.locator('#nu-id').fill('Bad Id'); await p.getByRole('button', { name: 'Add user' }).click()
ok('a malformed user id is refused', /user id needs/.test(await p.getByRole('alert').first().innerText()))
await p.locator('#nu-id').fill('new.person'); await p.locator('#nu-name').fill('New Person'); await p.locator('#nu-role').selectOption('manager'); await p.getByRole('button', { name: 'Add user' }).click()
ok('a user can be added and is recorded as invited', /Invited/.test(await p.locator('table[aria-label="Users"]').innerText()) && /new\.person/.test(await p.locator('table[aria-label="Users"]').innerText()))
await p.locator('#nu-id').fill('new.person'); await p.locator('#nu-name').fill('Again'); await p.getByRole('button', { name: 'Add user' }).click()
ok('a duplicate user id is refused', /already exists/.test(await p.getByRole('alert').first().innerText()))

// ---- NFR-02: one rule for every way in ----
await p.locator('#ck-who').selectOption({ label: 'Executive Viewer' }); await p.locator('#ck-ch').selectOption('export')
ok('the access check refuses a viewer an export', /Refused/.test(await p.locator('#ck-result').innerText()))
await p.locator('#ck-who').selectOption({ label: 'Risk Analyst A' })
ok('and allows an analyst', /Allowed/.test(await p.locator('#ck-result').innerText()))
await p.locator('#ck-who').selectOption({ label: 'Tungsten Analyst' }); await p.locator('#ck-com').selectOption('wheat')
ok('and refuses a commodity the customer is not entitled to, by any way in', /not entitled to wheat/.test(await p.locator('#ck-result').innerText()))
await p.locator('#ck-ch').selectOption('api')
ok('including the API', /Refused/.test(await p.locator('#ck-result').innerText()))

// ---- SC-10: saved comparisons shared within a customer ----
await go('/comparison', 'u-analyst-a'); await p.locator('#cmp-save').fill('Team view'); await p.getByRole('button', { name: 'Save comparison' }).click()
await go('/saved', 'u-analyst-b')
ok('a comparison someone saved is private to them by default', !/Team view/.test(await p.locator('tbody').first().innerText()))
await go('/saved', 'u-analyst-a'); await p.getByRole('button', { name: 'Open Team view' }).click()
await p.getByLabel("Share with my customer's team").check()
await go('/saved', 'u-analyst-b')
ok('shared with the customer\'s team, a colleague sees it', /Team view/.test(await p.locator('tbody').first().innerText()))
await p.getByRole('button', { name: 'Open Team view' }).click()
ok('but cannot change who sees it', (await p.getByLabel("Share with my customer's team").count()) === 0)
await go('/saved', 'u-analyst-a'); await p.getByRole('button', { name: 'Open Team view' }).click(); await p.getByLabel("Share with my customer's team").uncheck()
await go('/saved', 'u-analyst-b')
ok('and taking it back hides it again', !/Team view/.test(await p.locator('tbody').first().innerText()))

// ---- PF-02: Credibl pull and mapping ----
await go('/data')
await p.getByRole('button', { name: 'Run a pull now' }).click()
ok('a pull runs and reports every delivered feed (a product not yet delivered is not pulled)', /5 feeds pulled, 0 failed/.test(await p.locator('#sync-result').innerText()))
await p.locator('#cc-feed').selectOption('C-03')
ok('the field mapping and an illustrative payload are shown per product', (await p.getByRole('table', { name: 'Field mapping for C-03' }).locator('tbody tr').count()) >= 4 && /\/v1\/commodities\/tungsten\/trade\/coverage/.test(await text()))
await p.getByRole('button', { name: 'Lose C-04' }).click().catch(async () => { await p.getByRole('button', { name: /C-04/ }).first().click() })
await p.getByRole('button', { name: 'Run a pull now' }).click()
ok('a feed that is down fails its pull, keeps last-known values and the rest carry on', /4 feeds pulled, 1 failed/.test(await p.locator('#sync-result').innerText()))
await go('/data', 'u-analyst-a')
ok('a role that cannot import can read the connection but not run a pull', await p.getByRole('button', { name: 'Run a pull now' }).count() === 1 && await p.getByRole('button', { name: 'Run a pull now' }).isDisabled())

// ---- NFR-07: performance ----
await go('/configuration')
await p.getByRole('button', { name: 'Run the check' }).click()
ok('the performance check measures each size against the 3-second target', (await p.getByRole('table', { name: 'Performance results' }).locator('tbody tr').count()) >= 6)
ok('and states the verdict', /within the 3-second target/.test(await p.locator('#perf-verdict').innerText()))

// ---- saving a decision (25 Dec): nothing reads as done until the server confirms; a failed save keeps the text; the reviewer needs no reload ----
{
  await resetStores()
  const author = await devPage(browser); const reviewer = await devPage(browser)
  const a = author.page, r = reviewer.page
  const why = 'Lowest landed cost with green ratings on every dimension.'
  await a.goto(as('/decision', 'u-admin')); await a.waitForSelector('#rec'); await a.selectOption('#rec', { index: 1 }); await a.fill('#why', why); await a.waitForTimeout(1200)
  await r.goto(as('/decision', 'u-analyst-a')); await r.waitForSelector('#rec')
  const card = () => a.locator('body').innerText()
  // a refused save
  await a.route('**/api/decision/submit', (x) => x.fulfill({ status: 500, json: { detail: 'broken for the test' } }))
  await a.getByRole('button', { name: 'Submit for review' }).click(); await a.getByTestId('save-failed').waitFor()
  ok('a failed submit says so, keeps the text and can be tried again', (await a.inputValue('#why')) === why && !/Awaiting second-person review/.test(await card()) && !(await a.getByRole('button', { name: 'Submit for review' }).isDisabled()))
  await a.unroute('**/api/decision/submit')
  // a held save
  let release
  const held = new Promise((done) => { release = done })
  await a.route('**/api/decision/submit', async (x) => { await held; await x.continue() })
  await a.getByRole('button', { name: 'Submit for review' }).click(); await a.waitForTimeout(700)
  ok('while the save is held the button reads "Saving…", is disabled, and nothing says awaiting review', (await a.getByRole('button', { name: 'Saving…' }).isDisabled()) && !/Awaiting second-person review/.test(await card()))
  release(); await a.getByText('Awaiting second-person review').waitFor()
  ok('once the server confirms, the page says it awaits the second review', true)
  // the reviewer's page was open before the submit: coming back to the window is enough
  await r.evaluate(() => window.dispatchEvent(new Event('focus')))
  await r.getByRole('button', { name: 'Confirm the comparison and pack' }).waitFor({ timeout: 8000 }).catch(() => {})
  ok('the second reviewer sees Confirm without reloading', (await r.getByRole('button', { name: 'Confirm the comparison and pack' }).count()) === 1)
  await r.route('**/api/decision/review', (x) => x.fulfill({ status: 500, json: { detail: 'broken for the test' } }))
  await r.fill('#rc', 'Checked the quotes.'); await r.getByRole('button', { name: 'Confirm the comparison and pack' }).click(); await r.getByTestId('save-failed').waitFor()
  ok('a failed confirm says so and keeps the comment', (await r.inputValue('#rc')) === 'Checked the quotes.' && !/Reviewed and confirmed/.test(await r.locator('body').innerText()))
  await r.unroute('**/api/decision/review')
  await r.getByRole('button', { name: 'Confirm the comparison and pack' }).click(); await r.getByText('Reviewed and confirmed').waitFor()
  await r.route('**/api/decision/issue', (x) => x.fulfill({ status: 500, json: { detail: 'broken for the test' } }))
  await r.getByRole('button', { name: 'Issue pack version 1' }).click(); await r.getByTestId('save-failed').waitFor()
  ok('a failed issue says so and no pack is listed', /0 issued so far/.test(await r.locator('body').innerText()))
  await r.unroute('**/api/decision/issue')
  await r.getByRole('button', { name: 'Issue pack version 1' }).click(); await r.getByText('1 issued so far').waitFor()
  ok('issuing again works', true)
  await author.ctx.close(); await reviewer.ctx.close()
  await resetStores()
}
const real = errors.filter((e) => !/401/.test(e))
ok('no page errors', real.length === 0, real.join(' | '))
await finish(browser)
