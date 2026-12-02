// Prototype phase P1: Commodity packs (MS13), Taxonomy and scoring rules (MS15), Users and entitlements (MS14), Audit log (MS18).
// Usage:  APP_URL=http://127.0.0.1:5180 node p1.mjs
import { APP, as, devPage, launch, reporter, resetStores } from './lib.mjs'

await resetStores()

const { ok, finish } = reporter()
const browser = await launch()
const { ctx, page: p, errors } = await devPage(browser)
const ADMIN = 'u-admin'
const go = async (path, id = ADMIN) => { await p.goto(as(path, id)); await p.waitForSelector('.page-head h1') }
const menu = async () => (await p.locator('nav a').allInnerTexts())
const heading = () => p.locator('.page-head h1').innerText()
const switchTo = async (name) => { await p.locator('.user-trigger').click(); await p.getByRole('menuitemradio', { name: new RegExp(name) }).click(); await p.waitForTimeout(200) }

// ---- who sees what ----
await go('/market')
let m = await menu()
ok('Admin sees the four new screens in the menu', ['Commodity packs', 'Taxonomy and rules', 'Users and entitlements', 'Audit log'].every((n) => m.includes(n)), m.join(' | '))
await go('/market', 'u-analyst-a'); m = await menu()
ok('An analyst sees packs, taxonomy and the audit log, but not Users and entitlements', m.includes('Commodity packs') && m.includes('Taxonomy and rules') && m.includes('Audit log') && !m.includes('Users and entitlements'))
for (const id of ['u-manager', 'u-viewer']) { await go('/market', id); m = await menu(); ok(`${id} sees none of them`, !m.some((t) => /Commodity packs|Taxonomy|Users and entitlements|Audit log/.test(t))) }
await go('/access', 'u-analyst-a')
ok('An analyst opening Users and entitlements by address is refused', (await p.getByRole('heading', { name: 'Access denied' }).count()) === 1)

// ---- Commodity packs ----
await go('/commodities')
ok('the page title is Commodity packs', (await heading()) === 'Commodity packs')
ok('Commodity packs carries the Phase 2 candidate label', (await p.getByText('Phase 2 candidate', { exact: true }).count()) === 1)
const packRows = await p.locator('table').first().locator('tbody tr').allInnerTexts()
ok('Tungsten is published and the proposed second commodity is a draft', packRows.some((r) => /Tungsten.*v1.*Available/s.test(r)) && packRows.some((r) => /Wheat.*Not published/s.test(r)), packRows.map((r) => r.replace(/\s+/g, ' ').slice(0, 60)).join(' || '))
await p.getByRole('button', { name: 'Start a draft from v1' }).click()
await p.getByRole('button', { name: 'Add a product form' }).click()
const formsBefore = await p.locator('table[aria-label="Product forms"] tbody tr').count()
ok('a draft lets the admin add a product form', formsBefore === 4, `${formsBefore} rows`)
await p.getByRole('button', { name: /^Publish as v2/ }).click()
ok('publishing needs a note and complete rows', /Say what changed/.test(await p.locator('.problems').innerText()) && /product form needs a name/.test(await p.locator('.problems').innerText()))
await p.locator('table[aria-label="Product forms"]').getByLabel('Product forms: Product form, row 4').fill('Tungsten carbide')
await p.locator('table[aria-label="Product forms"]').getByLabel('Product forms: Trade code (HS), row 4').fill('2849.90')
await p.getByRole('tab', { name: 'Thresholds, weights, scenarios' }).click()
await p.locator('#pw-price').fill('40')
ok('weightings that do not total 100% block publishing', /total 110%/.test(await p.locator('.problems').innerText()))
await p.locator('#pw-price').fill('30')
await p.locator('#pk-note').fill('Added tungsten carbide')
await p.getByRole('button', { name: /^Publish as v2/ }).click(); await p.waitForTimeout(200)
ok('publishing makes version 2 the one in force', (await p.locator('section.card', { hasText: 'Tungsten' }).last().getByText('Published v2').count()) === 1)
await p.getByRole('tab', { name: /^Versions/ }).click()
const versions = await p.locator('section.card').last().locator('tbody tr').allInnerTexts()
ok('both versions are in the history, newest first', versions.length === 2 && /v2/.test(versions[0]) && /Added tungsten carbide/.test(versions[0]) && /v1/.test(versions[1]), versions.map((r) => r.replace(/\s+/g, ' ')).join(' || '))
// the proposed second commodity
await p.getByRole('button', { name: 'Open Wheat (proposed)' }).click()
await p.locator('#pk-note').fill('Basic wheat pack to prove configuration')
await p.getByRole('button', { name: /^Publish as v1/ }).click(); await p.waitForTimeout(200)
ok('the basic second pack publishes and becomes available', (await p.locator('table').first().locator('tbody tr', { hasText: 'Wheat' }).innerText()).includes('Available'))
await p.locator('#pk-name').fill('Tungsten'); await p.getByRole('button', { name: 'Create pack' }).click()
ok('a duplicate pack name is refused', /already exists/.test(await p.getByRole('alert').innerText()))
await go('/commodities', 'u-analyst-a')
ok('an analyst can read packs but not edit them', (await p.getByText('Only a Platform Admin can edit or publish them').count()) === 1 && (await p.getByRole('button', { name: /Start a draft/ }).count()) === 0)

// ---- Taxonomy and scoring rules ----
await go('/taxonomy')
ok('the page title is Taxonomy and scoring rules', (await heading()) === 'Taxonomy and scoring rules')
ok('the published taxonomy has the Level 1 / Level 2 / indicator rows', (await p.locator('table').first().locator('tbody tr').count()) === 9 || (await p.locator('.pager [role=status]').first().innerText()).includes('of 9'))
await p.getByRole('tab', { name: 'Roll-up example' }).click()
ok('Level 1 scores match the dimension scores used on Comparison', /Level 1 scores match/.test(await p.getByRole('status').first().innerText()))
await p.getByRole('tab', { name: 'Taxonomy' }).click()
await p.getByRole('button', { name: 'Start a draft from v1' }).click()
await p.getByLabel('Taxonomy: Level 2 risk, row 2').fill('Origin and supply concentration')
await p.locator('#tx-note').fill('Renamed a Level 2 risk')
ok('the author cannot publish their own draft', await p.getByRole('button', { name: /^Publish as v2/ }).isDisabled())
await switchTo('Risk Analyst A')
await p.getByRole('button', { name: /^Publish as v2/ }).click(); await p.waitForTimeout(200)
await p.getByRole('tab', { name: /^Versions/ }).click()
const tv = await p.locator('section.card').last().locator('tbody tr').allInnerTexts()
ok('a different user publishes it, and both people are recorded', tv.length === 2 && /Platform Admin/.test(tv[0]) && /Risk Analyst A/.test(tv[0]), tv[0]?.replace(/\s+/g, ' '))
await p.getByRole('tab', { name: 'Scoring rules in force' }).click()
ok('the scoring rules in force are listed', (await p.locator('body').innerText()).includes('Green below 2.5, red above 3.5'))

// ---- Users and entitlements ----
await go('/access')
ok('the page title is Users and entitlements', (await heading()) === 'Users and entitlements')
ok('Users and entitlements carries the Phase 2 candidate label', (await p.getByText('Phase 2 candidate', { exact: true }).count()) === 1)
ok('Wheat can be granted now that its pack is published', await p.getByRole('checkbox', { name: 'Wheat for Pilot client' }).isEnabled())
await p.getByLabel('Role of data.steward').selectOption('manager')
await p.waitForTimeout(150)
ok('a role change shows in the effective access table', /Procurement Manager/.test(await p.locator('table').last().locator('tbody tr', { hasText: 'data.steward' }).innerText()))
await p.getByLabel('Commodity scope of tungsten.analyst').selectOption('wheat')
ok('a scope beyond the customer entitlement is refused', /not in Pilot client's entitlement/.test(await p.getByRole('alert').innerText()))
await p.getByRole('checkbox', { name: 'Wheat for Pilot client' }).check(); await p.getByRole('button', { name: 'Save entitlement' }).click()
ok('granting the second commodity is saved', (await p.getByText('Saved and recorded in the audit log').count()) === 1)
await p.getByRole('checkbox', { name: 'Wheat for Pilot client' }).uncheck(); await p.getByRole('checkbox', { name: 'Tungsten for Pilot client' }).uncheck()
ok('a customer cannot be left with no commodity', await p.getByRole('button', { name: 'Save entitlement' }).isEnabled())
await p.getByRole('button', { name: 'Save entitlement' }).click()
ok('and the refusal says why', /at least one commodity/.test(await p.getByRole('alert').innerText()))

// ---- Audit log ----
await go('/audit')
ok('the page title is Audit log', (await heading()) === 'Audit log')
for (const [areaName, expected] of [['Commodity packs', /Tungsten: version 2 published/], ['Taxonomy', /Taxonomy version 2 published/], ['Access', /data\.steward: access changed/]]) {
  await p.selectOption('#au-area', areaName)
  ok(`the audit log shows the ${areaName.toLowerCase()} change`, expected.test(await p.locator('tbody').innerText()))
}
await p.selectOption('#au-area', 'Taxonomy')
const taxRows = await p.locator('tbody tr:not([hidden])').allInnerTexts()
ok('filtering by area narrows it', taxRows.length >= 1 && taxRows.every((r) => /Taxonomy/.test(r)), `${taxRows.length} rows`)
await p.selectOption('#au-area', 'any'); await p.fill('#au-text', 'data.steward')
const accessRows = await p.locator('tbody tr:not([hidden])').allInnerTexts()
ok('searching finds the role change by user', accessRows.length >= 1 && accessRows.every((r) => /data\.steward/.test(r)), `${accessRows.length} rows`)
ok('there is nothing to edit or delete in the log', (await p.locator('section.card tbody button').count()) === 0)
const real = errors.filter((e) => !/401/.test(e))
ok('no page errors', real.length === 0, real.join(' | '))
await ctx.close()
await finish(browser)
