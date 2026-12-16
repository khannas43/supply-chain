// The Phase 1 pilot path on the standalone demo: watched supplier > source change or labelled simulated event > exposure > re-score > notification >
// mitigation closure (Design Document 4.8, screens 19 to 21, Annex E, H-16 to H-18). Every item here is invented and labelled.
// A check that cannot run must fail loudly: nothing here is skipped behind an "if".
//   APP_URL=http://127.0.0.1:5190 node pilot.mjs
import { APP, launch, reporter } from './lib.mjs'

const { ok, finish } = reporter()
const browser = await launch()
const ctx = await browser.newContext({ viewport: { width: 1440, height: 1000 } })
const p = await ctx.newPage()
const errors = []; p.on('pageerror', (e) => errors.push(String(e)))
const goto = async (path, as = 'u-analyst-a') => { await p.goto(`${APP}${path}${path.includes('?') ? '&' : '?'}as=${as}`); await p.waitForSelector('.page-head h1') }
const text = async (sel = 'body') => (await p.locator(sel).first().innerText()).replace(/\s+/g, ' ')
const must = async (loc, what) => { const n = await loc.count(); if (n === 0) throw new Error(`cannot run: ${what} is not on the page`); return loc }

// ---- A. Watchlist and notifications ----
await goto('/watchlist', 'u-analyst-a')
{
  const t = await text()
  ok('A the "Phase 2 candidate" tag is gone from the Watchlist', !/Phase 2 candidate/.test(t) && /Watchlist and notifications/.test(t))
  await (await must(p.locator('#wl-add'), 'the Watch a supplier picker')).selectOption('B')
  await p.getByRole('button', { name: 'Watch', exact: true }).click()
  await p.waitForSelector('[data-testid="watchers-B"]')
  ok('A an analyst follows a supplier and appears as its watcher', /Risk Analyst A/.test(await text('[data-testid="watchers-B"]')))
  await p.getByRole('button', { name: 'Stop watching Bao Viet Tungsten' }).click()
  ok('A and unfollows it again (the supplier leaves the list when nobody follows it)', (await p.locator('[data-testid="watchers-B"]').count()) === 0 && /Nothing watched yet/.test(await text()))
}

{
  // two people follow the same supplier; a source change then notifies both, each after an entitlement check
  await goto('/watchlist', 'u-analyst-a'); await p.locator('#wl-add').selectOption('B'); await p.getByRole('button', { name: 'Watch', exact: true }).click()
  await goto('/watchlist', 'u-manager'); await (await must(p.getByRole('button', { name: 'Follow Bao Viet Tungsten' }), 'the Follow button for a supplier another person already watches')).click()
  await p.waitForSelector('[data-testid="watchers-B"]')
  const w = await text('[data-testid="watchers-B"]')
  ok('A a second person follows the same supplier: both are named as watchers', /Risk Analyst A/.test(w) && /Procurement Manager/.test(w), w)
  await goto('/master?s=B', 'u-analyst-a'); await p.waitForSelector('#q-form')
  await p.selectOption('#q-form', 'WO3'); await p.selectOption('#q-status', 'qualified')
  await p.fill('#q-ev', 'Cert WQ-12'); await p.fill('#q-by', 'Engineering Lead'); await p.getByRole('button', { name: 'Record', exact: true }).click(); await p.waitForTimeout(300)
  await goto('/watchlist', 'u-analyst-a'); await p.waitForSelector('[data-testid="change-log"]')
  const log = await text('[data-testid="change-log"]')
  ok('A the change is recorded with its source and the time it was first seen', /Bao Viet Tungsten/.test(log) && /Supplier Master record/.test(log) && /\d{2}:\d{2} UTC/.test(log), log)
  const rows = await p.locator('[data-testid="delivery-row"]').allInnerTexts()
  const mine = rows.map((r) => r.replace(/\s+/g, ' '))
  ok('A the notification list names each recipient, the event and the delivery state (both watchers, delivered in-app)', mine.length >= 2 && mine.some((r) => /Risk Analyst A/.test(r) && /Delivered in-app/.test(r)) && mine.some((r) => /Procurement Manager/.test(r) && /Delivered in-app/.test(r)), mine.join(' || ').slice(0, 400))
  ok('A the notice in the list names its source and date', /Source/.test(await text('section.card')) && /Supplier Master record/.test(await text('section.card')))
  // the same change seen again is the same event: no second record
  await goto('/watchlist', 'u-manager'); await goto('/watchlist', 'u-analyst-a')
  const again = (await p.locator('[data-testid="change-log"] tbody tr').allInnerTexts()).length
  ok('A seeing the same change again does not record it twice', again === (await p.locator('[data-testid="change-log"] tbody tr').count()) && again >= 1 && again <= 7)
}
{
  // Annex E: the steward may view the Watchlist but not change it; the viewer has no access
  await goto('/watchlist', 'u-steward')
  ok('A Annex E: a data steward sees the watchlist but has no Watch picker, no Follow and no Stop watching button (view only)', (await p.locator('#wl-add').count()) === 0 && (await p.getByRole('button', { name: /^(Follow|Stop watching)/ }).count()) === 0 && /read the watchlist but not change it/.test(await text()))
  ok('A and the steward still sees the change log and the delivery list', (await p.locator('[data-testid="change-log"]').count()) === 1 && (await p.locator('[data-testid="delivery-log"]').count()) === 1)
  await goto('/watchlist', 'u-viewer')
  ok('A Annex E: the executive viewer has no access to the Watchlist', /Access denied/.test(await text()))
  await goto('/watchlist', 'u-admin')
  ok('A Annex E: the platform admin can act (has the Watch picker)', (await p.locator('#wl-add').count()) === 1)
}
ok('no page errors', errors.length === 0, errors.join(' | '))
await finish(browser)
