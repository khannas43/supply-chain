// Completing the partly covered stories that need no server: taxonomy-driven scoring (PF-03, NFR-04), a second commodity built from
// its pack (PF-01, NFR-09, PF-05), customers and entitlements that are honoured (PF-04, PF-06, NFR-09), saved comparisons scoped to
// the commodity (SC-10).
// Usage:  APP_URL=http://127.0.0.1:5180 DEMO_USER_PASSWORD=... node p3.mjs   (the password is only needed for the last block)
import { APP, as, devPage, launch, reporter, resetStores, openSections } from './lib.mjs'

await resetStores()

const { ok, finish } = reporter()
const browser = await launch()
const { ctx, page: p, errors } = await devPage(browser)
const go = async (path, id = 'u-admin') => { await p.goto(as(path, id)); await p.waitForSelector('.page-head h1'); if (/^\/market($|[?#])/.test(path)) await openSections(p) }
const switchTo = async (name) => { await p.locator('.user-trigger').click(); await p.getByRole('menuitemradio', { name: new RegExp(name) }).click(); await p.waitForTimeout(250) }
const logisticsOf = async (supplier) => (await p.locator('table.rank tbody tr', { has: p.locator(`a:text("${supplier}")`) }).locator('td').nth(6).innerText()).replace(/\s+/g, ' ').trim()

// ---- the published taxonomy scores suppliers ----
await go('/comparison')
const before = await logisticsOf('Ardenne')
await go('/taxonomy')
await p.getByRole('button', { name: 'Start a draft from v1' }).click()
await p.getByLabel('Taxonomy: Scored metric, row 3').selectOption('sec_conc')
ok('a metric cannot feed two indicators', /feed only one indicator/.test(await p.locator('.problems').innerText()))
await p.getByLabel('Taxonomy: Scored metric, row 3').selectOption('sec_cap')
await p.getByLabel('Taxonomy: Level 1, row 9').selectOption('Logistics')   // move site hazard from Geopolitical to Logistics
await p.locator('#tx-note').fill('Site hazard belongs with logistics')
await switchTo('Risk Analyst A')
await p.getByRole('button', { name: /^Publish as v2/ }).click(); await p.waitForTimeout(250)
await go('/comparison')
const after = await logisticsOf('Ardenne')
ok('publishing a taxonomy change changes the scores that follow it', before !== after, `Logistics ${before} → ${after}`)
await go('/suppliers/A')
const logTable = await p.locator('section.card', { hasText: 'Risk profile' }).innerText()
ok('and the supplier profile groups the metric where the taxonomy now puts it', /Logistics[\s\S]*Site hazard exposure[\s\S]*Geopolitical and regulatory/.test(logTable))
await go('/comparison'); await p.locator('#cmp-save').fill('After taxonomy v2'); await p.getByRole('button', { name: 'Save comparison' }).click()
await go('/saved'); await p.getByRole('button', { name: 'Open After taxonomy v2' }).click()
ok('a saved comparison records the taxonomy version in force (NFR-04)', /Taxonomy version 2/.test(await p.locator('body').innerText()))

// ---- a second commodity, built from its pack ----
await go('/commodities'); await p.getByRole('button', { name: 'Open Wheat (proposed)' }).click()
await p.locator('#pk-note').fill('Basic wheat pack'); await p.getByRole('button', { name: /^Publish as v1/ }).click(); await p.waitForTimeout(200)
await go('/access'); await p.getByRole('checkbox', { name: 'Wheat for Pilot client' }).check(); await p.getByRole('button', { name: 'Save entitlement for Pilot client' }).click()
await go('/market'); await p.locator('.commodity-trigger').click(); await p.getByRole('menuitemradio', { name: /Wheat/ }).click(); await p.waitForTimeout(250)
ok('choosing the second commodity opens an overview built from its pack', /Wheat overview/.test(await p.locator('.page-head h1').innerText()) && /Built from the published commodity pack/.test(await p.locator('body').innerText()))
ok('the overview lists the pack\'s forms, indicators and sources, none connected', /Milling wheat/.test(await p.locator('body').innerText()) && /Origin concentration/.test(await p.locator('body').innerText()) && (await p.getByText('Not connected').count()) >= 1)
await go('/suppliers')
ok('other screens say they still show tungsten rather than pass it off as wheat', /Wheat has no supplier data yet/.test(await p.locator('.feed-banner').innerText()))
// adding an indicator to the pack changes the overview without any code change
await go('/commodities'); await p.getByRole('button', { name: 'Open Wheat (proposed)' }).click(); await p.getByRole('button', { name: 'Start a draft from v1' }).click()
await p.getByRole('tab', { name: 'Risks and indicators' }).click(); await p.getByRole('button', { name: 'Add an indicator' }).click()
await p.getByLabel('Risk indicators: Risk or indicator, row 3').fill('Fertiliser dependence')
await p.locator('#pk-note').fill('Added fertiliser dependence'); await p.getByRole('button', { name: /^Publish as v2/ }).click(); await p.waitForTimeout(200)
await go('/market')
ok('a new indicator in the pack shows on the commodity overview with no code change', /Fertiliser dependence/.test(await p.locator('body').innerText()))
await go('/portfolio')
ok('the portfolio opens the second commodity\'s overview', (await p.locator('tbody tr', { hasText: 'Wheat' }).getByRole('link', { name: 'Open overview' }).count()) === 1)
await p.locator('.commodity-trigger').click(); await p.getByRole('menuitemradio', { name: /Tungsten/ }).click(); await p.waitForTimeout(200)

// ---- customers and entitlements ----
await go('/access')
await p.locator('#cu-name').fill('Grain Co'); await p.getByRole('checkbox', { name: 'Tungsten for the new customer' }).uncheck(); await p.getByRole('checkbox', { name: 'Wheat for the new customer' }).check()
await p.getByRole('button', { name: 'Add customer' }).click(); await p.waitForTimeout(150)
ok('a customer is added with its own entitlement', (await p.locator('.cust-ent', { hasText: 'Grain Co' }).count()) === 1)
await p.locator('#cu-name').fill('grain co'); await p.getByRole('button', { name: 'Add customer' }).click()
ok('a duplicate customer name is refused', /already exists/.test(await p.getByRole('alert').first().innerText()))
await p.getByLabel('Commodity scope of tungsten.analyst').selectOption('tungsten')
await p.getByLabel('Customer of tungsten.analyst').selectOption({ label: 'Grain Co' })
ok('a user cannot move to a customer that is not entitled to their commodity', /not in Grain Co's entitlement/.test(await p.getByRole('alert').first().innerText()))
await p.getByLabel('Customer of data.steward').selectOption({ label: 'Grain Co' }); await p.waitForTimeout(150)
ok('a user whose scope fits can move, and effective access shows the customer', /Grain Co/.test(await p.locator('table').last().locator('tbody tr', { hasText: 'data.steward' }).innerText()))
await p.getByLabel('Commodity scope of data.steward').selectOption('tungsten')
ok('and then cannot be scoped beyond that customer\'s entitlement', /not in Grain Co's entitlement/.test(await p.getByRole('alert').first().innerText()))
await p.getByLabel('Customer of data.steward').selectOption({ label: 'Pilot client' })

// ---- saved comparisons are scoped to the commodity ----
await p.evaluate(() => {
  const all = JSON.parse(localStorage.getItem('proto.saved.v1') ?? '[]')
  localStorage.setItem('proto.saved.v1', JSON.stringify([{ ...all[0], id: 'wheat-1', name: 'Wheat tender (example)', commodity: 'wheat' }, ...all]))
})
await go('/saved')
ok('someone entitled to wheat sees a wheat comparison', /Wheat tender/.test(await p.locator('tbody').first().innerText()))
await go('/saved', 'u-analyst-tungsten')
ok('someone scoped to tungsten does not', !/Wheat tender/.test(await p.locator('body').innerText()))

const real = errors.filter((e) => !/401/.test(e))
ok('no page errors', real.length === 0, real.join(' | '))
await ctx.close()

// ---- the assignments are honoured by the person they are about (needs a real sign-in) ----
const PW = process.env.DEMO_USER_PASSWORD
if (PW) {
  const c2 = await browser.newContext({ viewport: { width: 1360, height: 900 } })
  const q = await c2.newPage()
  const signIn = async (user) => { await q.goto(`${APP}/market`); await q.fill('#login-user', user); await q.fill('#login-pass', PW); await q.getByRole('button', { name: 'Sign in', exact: true }).click(); await q.locator('.commodity-trigger').waitFor() }
  await signIn('platform.admin')
  await q.goto(`${APP}/commodities`); await q.getByRole('button', { name: 'Open Wheat (proposed)' }).click(); await q.locator('#pk-note').fill('Basic wheat pack'); await q.getByRole('button', { name: /^Publish as v1/ }).click()
  await q.goto(`${APP}/access`); await q.getByRole('checkbox', { name: 'Wheat for Pilot client' }).check(); await q.getByRole('button', { name: 'Save entitlement for Pilot client' }).click()
  await q.getByLabel('Commodity scope of data.steward').selectOption('tungsten')
  await q.goto(`${APP}/portfolio`); await q.waitForSelector('.page-head h1')
  ok('(real sign-in) the admin sees both commodities', (await q.locator('tbody tr').count()) === 2)
  await q.locator('.user-trigger').click(); await q.getByRole('menuitemradio', { name: /Data Steward/ }).click(); await q.locator('.commodity-trigger').waitFor(); await q.waitForTimeout(400)
  await q.goto(`${APP}/portfolio`); await q.waitForSelector('.page-head h1')
  ok('(real sign-in) a user scoped to tungsten sees only tungsten, because the assignment is honoured', (await q.locator('tbody tr').count()) === 1 && /Tungsten/.test(await q.locator('tbody').innerText()))
  await q.locator('.commodity-trigger').click()
  ok('(real sign-in) and the commodity menu lists only tungsten', (await q.getByRole('menuitemradio').count()) === 1)
  await c2.close()
} else console.log('SKIP  the honoured-assignment check (set DEMO_USER_PASSWORD to run it with a real sign-in)')
await finish(browser)
