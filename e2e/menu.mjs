// The left menu: grouped with sub-items, and shaped by the signed-in persona.
// Usage:  APP_URL=http://127.0.0.1:5180 node menu.mjs
import { as, devPage, launch, reporter, resetStores } from './lib.mjs'

await resetStores()

const { ok, finish } = reporter()
const browser = await launch()
const { ctx, page: p, errors } = await devPage(browser)
const go = async (path, id) => { await p.goto(as(path, id)); await p.waitForSelector('.page-head h1') }
const groups = () => p.evaluate(() => [...document.querySelectorAll('nav .nav-group')].map((g) => ({
  name: g.querySelector('.nav-parent span').textContent,
  open: g.querySelector('.nav-parent').getAttribute('aria-expanded') === 'true',
  items: [...g.querySelectorAll('.submenu a')].map((a) => a.textContent),
  shown: [...g.querySelectorAll('.submenu a')].filter((a) => a.offsetParent !== null).length,
})))

// persona: first group, group order, and how many screens each sees
const EXPECT = {
  'u-admin': { who: 'Platform Admin', focus: 'Platform administration', order: ['Administration', 'Rules and configuration', 'Data and quality', 'Sourcing decision', 'Market and suppliers'], total: 20 },
  'u-analyst-a': { who: 'Risk Analyst', focus: 'Sourcing and risk analysis', order: ['Sourcing decision', 'Market and suppliers', 'Data and quality', 'Rules and configuration', 'Administration'], total: 19 },
  'u-steward': { who: 'Data Steward', focus: 'Data stewardship', order: ['Data and quality', 'Rules and configuration', 'Sourcing decision', 'Market and suppliers', 'Administration'], total: 19 },
  'u-manager': { who: 'Procurement Manager', focus: 'Procurement oversight', order: ['Sourcing decision', 'Market and suppliers'], total: 11 },
  'u-viewer': { who: 'Executive Viewer', focus: 'Executive view', order: ['Market and suppliers', 'Sourcing decision'], total: 8 },
}
for (const [id, e] of Object.entries(EXPECT)) {
  await go('/market', id)
  const g = await groups()
  const caption = await p.locator('nav .persona').innerText()
  ok(`${e.who}: the menu names the persona`, caption.includes(e.who) && caption.includes(e.focus), caption.replace(/\n/g, ' · '))
  ok(`${e.who}: groups come in the order that suits the role`, g.map((x) => x.name).join(' > ') === e.order.join(' > '), g.map((x) => x.name).join(' > '))
  ok(`${e.who}: ${e.total} screens across ${g.length} groups, none shown that the role may not open`, g.reduce((a, x) => a + x.items.length, 0) === e.total, `${g.reduce((a, x) => a + x.items.length, 0)}`)
  ok(`${e.who}: no flat list, every screen sits under a group`, (await p.locator('nav > a').count()) === 0)
}

// open and closed groups
await go('/market', 'u-analyst-a')
let g = await groups()
ok('the page you are on is in an open group', g.find((x) => x.items.includes('Market overview')).open)
ok('the other groups start closed, with their screens out of sight', g.filter((x) => !x.items.includes('Market overview')).every((x) => !x.open && x.shown === 0))
await p.getByRole('button', { name: 'Data and quality' }).click()
g = await groups()
ok('opening a group shows its screens', g.find((x) => x.name === 'Data and quality').open && g.find((x) => x.name === 'Data and quality').shown === 3)
await p.getByRole('button', { name: 'Data and quality' }).click()
ok('and closing it hides them again', (await groups()).find((x) => x.name === 'Data and quality').shown === 0)
await p.getByRole('button', { name: 'Sourcing decision' }).click()
await p.getByRole('link', { name: 'Comparison', exact: true }).click(); await p.waitForSelector('.page-head h1')
ok('using a link keeps its group open on the next screen', (await groups()).find((x) => x.name === 'Sourcing decision').open)
await go('/audit', 'u-admin')
g = await groups()
ok('opening a screen by address opens the group it belongs to', g.find((x) => x.items.includes('Audit log')).open && g.filter((x) => x.open).length >= 1)
await go('/suppliers/E', 'u-admin')
ok('a screen reached by link (a supplier profile) opens its parent group', (await groups()).find((x) => x.items.includes('Supplier dashboard')).open)
await go('/market', 'u-viewer')
ok('the viewer\'s first group is open on arrival', (await groups())[0].open)

// switching user changes the menu
await p.locator('.user-trigger').click(); await p.getByRole('menuitemradio', { name: /Data Steward/ }).click(); await p.waitForTimeout(250)
ok('switching user reshapes the menu for the new persona', (await groups())[0].name === 'Data and quality' && (await p.locator('nav .persona').innerText()).includes('Data Steward'))

// ---- the commodity menu: top right, not a button on the left ----
await go('/market', 'u-admin')
const vw = (await p.viewportSize()).width
const box = await p.locator('.commodity-trigger').boundingBox()
ok('the commodity is a menu at the right of the top bar', box.x > vw / 2, `starts at x=${Math.round(box.x)} of ${vw}`)
ok('no Tungsten button is left on the left of the top bar', (await p.locator('.topbar .seg').count()) === 0 && (await p.locator('.topbar > button').count()) === 0)
ok('it shows the current commodity', /Commodity\s*Tungsten/.test(await p.locator('.commodity-trigger').innerText()))
await p.locator('.commodity-trigger').click()
let items = await p.getByRole('menuitemradio').allInnerTexts()
ok('it lists only the commodities the customer is entitled to (tungsten)', items.length === 1 && /Tungsten/.test(items[0]), items.join(' | '))
ok('and marks the current one', await p.getByRole('menuitemradio', { name: /Tungsten/ }).getAttribute('aria-checked') === 'true')
await p.keyboard.press('Escape')
ok('Escape closes it', (await p.getByRole('menu').count()) === 0)
// a second commodity: publish its pack, entitle the customer, and it appears (without data, so it cannot be chosen yet)
await go('/commodities', 'u-admin'); await p.getByRole('button', { name: 'Open Wheat (proposed)' }).click()
await p.locator('#pk-note').fill('Basic wheat pack'); await p.getByRole('button', { name: /^Publish as v1/ }).click(); await p.waitForTimeout(200)
await go('/access', 'u-admin'); await p.getByRole('checkbox', { name: 'Wheat for Pilot client' }).check(); await p.getByRole('button', { name: 'Save entitlement' }).click()
await go('/market', 'u-admin'); await p.locator('.commodity-trigger').click()
items = await p.getByRole('menuitemradio').allInnerTexts()
ok('an entitled second commodity appears in the menu', items.length === 2 && items.some((t) => /Wheat/.test(t)), items.map((t) => t.replace(/\n/g, ' ')).join(' | '))
ok('and can be chosen because its pack is published', await p.getByRole('menuitemradio', { name: /Wheat/ }).isEnabled())
await p.getByRole('menuitemradio', { name: /Tungsten/ }).click()
ok('choosing tungsten closes the menu', (await p.getByRole('menu').count()) === 0)
await go('/market', 'u-analyst-tungsten'); await p.locator('.commodity-trigger').click()
ok('a user scoped to tungsten never sees the other commodity', (await p.getByRole('menuitemradio').count()) === 1)
await p.keyboard.press('Escape')

const real = errors.filter((e) => !/401/.test(e))
ok('no page errors', real.length === 0, real.join(' | '))
await ctx.close()
await finish(browser)
