// What a person sees before a server-synced store has had its first answer. Each store starts from a seed (or an empty value) and gets the real data from the server a
// moment after the page opens. Until then a screen that reads it must say it is loading: a seed must not pass for real data, and an empty seed must not show an
// empty-state message such as "Nothing waiting". If the server cannot be reached the wait must end, so a screen never says Loading for ever.
// Each case holds the server's answer back and looks at the screen. A check that cannot run fails loudly: the suite throws if the request is never seen.
//   APP_URL=http://127.0.0.1:5180 node store-loading.mjs      (needs the API in dev mode with the test endpoints)
import { as, devPage, launch, reporter, resetStores } from './lib.mjs'

await resetStores()
const { ok, finish } = reporter()
const browser = await launch()
const body = async (p) => (await p.locator('body').innerText()).replace(/\s+/g, ' ')

// store: the store; api: the request that carries its first answer; screen: where it is read; loading: what the person is told;
// notShown: selectors that must not exist while it loads (the seed's content); notText: text that must not appear (seed counts, empty-state messages);
// shown: a selector that appears once the answer is in.
const CASES = [
  { store: 'review', as: 'u-admin', api: '**/api/review', screen: '/review', loading: /Loading the review queue/, notShown: ['section[aria-label^="Review item"]', '.tile'], notText: /Nothing waiting|Open items/i, shown: 'section[aria-label^="Review item"]' },
  { store: 'master', as: 'u-analyst-a', api: '**/api/master', screen: '/suppliers', loading: /Loading the supplier master/, notShown: ['table tbody tr'], notText: /Ardenne|Bao Viet/i, shown: 'table tbody tr' },
  { store: 'quotes', as: 'u-analyst-a', api: '**/api/quotes', screen: '/data', loading: /Loading the quotes/, notShown: ['table tbody tr'], notText: /No file loaded yet|No quote: indicative/i, shown: 'table tbody tr' },
  { store: 'settings', as: 'u-admin', api: '**/api/settings', screen: '/configuration', loading: /Loading the configuration/, notShown: ['#cfg-cap-on', '#cfg-green'], notText: /Green below|Most suppliers in one comparison/i, shown: '#cfg-cap-on' },
  { store: 'readiness', as: 'u-admin', api: '**/api/readiness', screen: '/sources', open: async (p) => { await p.getByRole('tab', { name: 'Credibl readiness' }).click() }, loading: /Loading data readiness/, notShown: ['text=Credibl and input readiness'], notText: /\d+ of \d+ confirmed/i, shown: 'text=Credibl and input readiness' },
  { store: 'decision', as: 'u-analyst-a', api: '**/api/decision', screen: '/decision', loading: /Loading the decision pack/, notShown: ['#rec'], notText: /issued so far|Not started/i, shown: '#rec' },
  { store: 'audit', as: 'u-admin', api: '**/api/audit**', screen: '/audit', loading: /Loading the audit log/, notShown: ['table tbody tr'], notText: /No events match these filters/i, shown: 'table tbody tr' },
]

for (const c of CASES.filter((x) => !process.env.STORE_ONLY || x.store === process.env.STORE_ONLY)) {
  // 1. the answer is held back
  {
    const { ctx, page: p, errors } = await devPage(browser)
    let release; const held = new Promise((r) => { release = r }); let seen = false
    await p.route(c.api, async (route) => {
      if (route.request().method() !== 'GET') return route.continue()
      seen = true; await held; await route.continue()
    })
    await p.goto(as(c.screen, c.as)); await p.waitForSelector('[data-testid="store-loading"], .page-head h1', { timeout: 8000 }).catch(() => undefined) // a blank page then fails the checks below
    if (c.open) await c.open(p)
    await p.waitForTimeout(1500) // long enough for the first render and any seed to show
    if (!seen) throw new Error(`cannot run (${c.store}): the page never asked the server for it, so the loading state cannot be checked`)
    const t = await body(p)
    ok(`${c.store}: while it loads, ${c.screen} says it is loading`, c.loading.test(t), t.slice(0, 300))
    ok(`${c.store}: and shows none of the seed's content`, (await Promise.all(c.notShown.map((s) => p.locator(s).count()))).every((n) => n === 0), t.slice(0, 300))
    ok(`${c.store}: and no empty-state message or seed count`, !c.notText.test(t), t.slice(0, 300))
    release()
    await p.locator(c.shown).first().waitFor({ state: 'visible', timeout: 15000 })
    ok(`${c.store}: when the answer arrives, the loading message goes and the screen shows`, !c.loading.test(await body(p)))
    ok(`${c.store}: no page errors while it loaded`, errors.filter((e) => !/aborted|ERR_FAILED/i.test(e)).length === 0, errors.join(' | '))
    await ctx.close()
  }
  // 2. the server cannot be reached: the screen must not say Loading for ever
  {
    const { ctx, page: p } = await devPage(browser)
    let seen = false
    await p.route(c.api, (route) => { if (route.request().method() === 'GET') { seen = true; return route.abort() } return route.continue() })
    await p.goto(as(c.screen, c.as)); await p.waitForSelector('[data-testid="store-loading"], .page-head h1', { timeout: 8000 }).catch(() => undefined) // a blank page then fails the checks below
    if (c.open) await c.open(p)
    await p.waitForFunction((re) => !new RegExp(re).test(document.body.innerText), c.loading.source, { timeout: 15000 }).catch(() => undefined)
    if (!seen) throw new Error(`cannot run (${c.store}): the page never asked the server for it`)
    const t = await body(p)
    ok(`${c.store}: if the server cannot be reached, the loading message does not stay for ever`, !c.loading.test(t), t.slice(0, 300))
    await ctx.close()
  }
}

// ---- the session copy belongs to one scope: person, customer, commodity and role ----
// A copy of the server's data kept in this tab for one person must not count as ready for, or be shown to, another person. Person A creates a supplier, so A's copy of the
// supplier master differs from anything else; then the server's answer is held back and another person is signed in on the same tab.
{
  const { ctx, page: p } = await devPage(browser)
  const NAME = 'Scope Test Metals'
  await p.goto(as('/master?new=1&name=' + encodeURIComponent(NAME), 'u-admin')); await p.waitForSelector('#n-name')
  await p.fill('#n-country', 'Chile'); await p.getByRole('button', { name: 'Create supplier' }).click()
  await p.waitForSelector(`h2:has-text("${NAME}")`)
  // the supplier picker on the Supply network lists every supplier the master holds (the dashboard pages them, so a new one may not be on the first page)
  const listed = async () => (await p.locator('#net-sup option').allInnerTexts()).some((o) => o.includes(NAME))
  await p.goto(as('/network', 'u-admin')); await p.waitForSelector('#net-sup')
  ok('scope: person A sees the supplier A created', await listed())
  const keys = await p.evaluate(() => Object.keys(sessionStorage).filter((k) => k.startsWith('proto.live.v1.')))
  ok('scope: every copy kept in the tab is keyed to the person, customer, commodity and role', keys.length >= 2 && keys.every((k) => /\.u-admin\|pilot\|tungsten\|admin\.[a-z]+$/.test(k)), keys.join(' , '))

  // (a) another person signs in on the same tab without reloading: the held store must say Loading, and A's supplier must not be there
  let release; const held = new Promise((r) => { release = r }); let seen = false
  await p.route('**/api/master', async (route) => { if (route.request().method() !== 'GET') return route.continue(); seen = true; await held; await route.continue() })
  await p.locator('.user-trigger').click()
  await p.getByRole('menuitemradio', { name: /Risk Analyst A/ }).click()
  await p.waitForFunction(() => /Risk Analyst A/.test(document.querySelector('.user-trigger')?.textContent ?? ''))
  await p.waitForTimeout(1500)
  if (!seen) throw new Error('cannot run (scope): signing in another person did not ask the server for the supplier master')
  const t = await body(p)
  ok('scope: when B signs in on the same tab, the screen says it is loading', /Loading the supplier master/.test(t), t.slice(0, 300))
  ok('scope: and A\'s supplier is not shown to B', !t.includes(NAME) && (await p.locator('#net-sup').count()) === 0, t.slice(0, 300))
  release()
  await p.waitForSelector('#net-sup', { timeout: 15000 })
  ok('scope: when the server answers, B sees the server\'s data', await listed())
  await p.unroute('**/api/master')

  // (b) the page is opened again as another person in the same tab: A's copy is still in the tab's storage, and must not count as ready for B
  let release2; const held2 = new Promise((r) => { release2 = r }); let seen2 = false
  await p.route('**/api/master', async (route) => { if (route.request().method() !== 'GET') return route.continue(); seen2 = true; await held2; await route.continue() })
  await p.goto(as('/network', 'u-manager'))
  await p.waitForTimeout(1500)
  if (!seen2) throw new Error('cannot run (scope): the reload did not ask the server for the supplier master')
  const t2 = await body(p)
  ok('scope: opened again as a third person in the same tab, it says loading and shows none of the earlier copies', /Loading the supplier master/.test(t2) && !t2.includes(NAME) && (await p.locator('#net-sup').count()) === 0, t2.slice(0, 300))
  release2()
  await p.waitForSelector('#net-sup', { timeout: 15000 })

  // (c) a different commodity is a different scope
  await p.unroute('**/api/master')
  await p.evaluate(() => sessionStorage.setItem('proto.commodity.v1', 'wheat'))
  const heldWheat = new Promise(() => {}); let seen3 = false
  await p.route('**/api/master', async (route) => { if (route.request().method() !== 'GET') return route.continue(); seen3 = true; await heldWheat })
  await p.goto(as('/network', 'u-manager')); await p.waitForTimeout(1500)
  if (!seen3) throw new Error('cannot run (scope): the other commodity did not ask the server for the supplier master')
  const t3 = await body(p)
  ok('scope: a different commodity does not reuse the tungsten copy: it says loading and shows none of it', /Loading the supplier master/.test(t3) && !t3.includes(NAME), t3.slice(0, 300))
  await ctx.close()
}
await finish(browser)
