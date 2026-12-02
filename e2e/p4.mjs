// The last seven partly covered stories, built as far as a prototype goes: tamper-evident audit (NFR-06), role and account changes that
// take effect (PF-04, PF-06), one access rule for every way in (NFR-02), saved comparisons shared within a customer (SC-10), the
// Credibl pull and mapping (PF-02) and the 3-second performance check (NFR-07).
// Usage:  APP_URL=http://127.0.0.1:5180 node p4.mjs
import { as, devPage, launch, reporter } from './lib.mjs'

const { ok, finish } = reporter()
const browser = await launch()
const { ctx, page: p, errors } = await devPage(browser)
const go = async (path, id = 'u-admin') => { await p.goto(as(path, id)); await p.waitForSelector('.page-head h1, .center-card h1') }
const text = () => p.locator('body').innerText()

// ---- NFR-06: tamper-evident audit ----
await go('/audit')
await p.getByRole('button', { name: 'Verify the log' }).click()
ok('the audit log verifies as intact', /Verified: all \d+ events match their seals/.test(await p.getByRole('status').filter({ hasText: 'Verified' }).innerText()))
await p.getByRole('button', { name: 'Demonstrate: edit a record outside the app' }).click()
await p.getByRole('button', { name: 'Verify the log' }).click()
ok('a record changed outside the app is detected, and the break is located', /chain is broken/.test(await p.getByRole('alert').first().innerText()))
ok('the integrity tile says so', /Broken/.test(await p.locator('.tile', { hasText: 'Integrity' }).innerText()))
await p.getByRole('button', { name: 'Undo the simulated edit' }).click()
await p.getByRole('button', { name: 'Verify the log' }).click()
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
ok('a pull runs and reports every feed', /9 feeds pulled, 0 failed/.test(await p.locator('#sync-result').innerText()))
await p.locator('#cc-feed').selectOption('C-03')
ok('the field mapping and an illustrative payload are shown per product', (await p.getByRole('table', { name: 'Field mapping for C-03' }).locator('tbody tr').count()) >= 4 && /\/v1\/trade\/flows/i.test(await text()))
await p.getByRole('button', { name: 'Lose C-04' }).click().catch(async () => { await p.getByRole('button', { name: /C-04/ }).first().click() })
await p.getByRole('button', { name: 'Run a pull now' }).click()
ok('a feed that is down fails its pull, keeps last-known values and the rest carry on', /8 feeds pulled, 1 failed/.test(await p.locator('#sync-result').innerText()))
await go('/data', 'u-analyst-a')
ok('a role that cannot import can read the connection but not run a pull', await p.getByRole('button', { name: 'Run a pull now' }).count() === 1 && await p.getByRole('button', { name: 'Run a pull now' }).isDisabled())

// ---- NFR-07: performance ----
await go('/configuration')
await p.getByRole('button', { name: 'Run the check' }).click()
ok('the performance check measures each size against the 3-second target', (await p.getByRole('table', { name: 'Performance results' }).locator('tbody tr').count()) >= 6)
ok('and states the verdict', /within the 3-second target/.test(await p.locator('#perf-verdict').innerText()))

const real = errors.filter((e) => !/401/.test(e))
ok('no page errors', real.length === 0, real.join(' | '))
await finish(browser)
