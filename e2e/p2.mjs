// Prototype phase P2: Portfolio overview (MS16), Saved comparisons (MS17), Watchlist and notifications (MS19).
// Usage:  APP_URL=http://127.0.0.1:5180 node p2.mjs
import { APP, as, devPage, launch, reporter, resetStores, headersWithoutInfo } from './lib.mjs'

await resetStores()

const { ok, finish } = reporter()
const browser = await launch()
const { ctx, page: p, errors } = await devPage(browser)
const ADMIN = 'u-admin'
const go = async (path, id = ADMIN) => { await p.goto(as(path, id)); await p.waitForSelector('.page-head h1') }
const menu = async () => p.locator('nav a').allInnerTexts()
const path = () => new URL(p.url()).pathname
const switchTo = async (name) => { await p.locator('.user-trigger').click(); await p.getByRole('menuitemradio', { name: new RegExp(name) }).click(); await p.waitForTimeout(200) }
const loadSampleQuotes = async () => {
  await go('/data'); await p.getByRole('button', { name: 'Use the sample file' }).click()
  await p.getByRole('button', { name: /^Approve and load/ }).click(); await p.waitForTimeout(250)
}

// ---- who sees what ----
await go('/market'); let m = await menu()
ok('Admin sees the three Phase 2 screens', ['Portfolio overview', 'Saved comparisons', 'Watchlist'].every((n) => m.includes(n)), m.filter((t) => /Portfolio|Saved|Watch/.test(t)).join(' | '))
await go('/market', 'u-viewer'); m = await menu()
ok('A viewer sees the portfolio but not saved comparisons or the watchlist', m.includes('Portfolio overview') && !m.includes('Saved comparisons') && !m.includes('Watchlist'))
ok('and has no notification bell', (await p.locator('.bell').count()) === 0)
await go('/market', 'u-manager'); m = await menu()
ok('A manager sees all three', ['Portfolio overview', 'Saved comparisons', 'Watchlist'].every((n) => m.includes(n)))
await go('/saved', 'u-viewer')
ok('A viewer opening saved comparisons by address is refused', (await p.getByRole('heading', { name: 'Access denied' }).count()) === 1)

// ---- Portfolio overview and the landing rule ----
await p.goto(`${APP}/?as=${ADMIN}`); await p.waitForSelector('.page-head h1')
ok('with one entitled commodity the app lands on its overview', path() === '/market')
await go('/portfolio')
ok('the portfolio says a single commodity lands on its overview', /entitled to one commodity/.test(await p.locator('body').innerText()))
const row = await p.locator('tbody tr', { hasText: 'Tungsten' }).first().innerText()
// CHANGED 14 -> 20: six invented suppliers were added to the supplier list
// CHANGED (expected, not loosened): 20 became 21 because one invented supplier with a sanctions match was added so the flag can be seen on a ranked supplier
ok('the tungsten row shows 21 suppliers and a data completeness', /21/.test(row) && /%/.test(row), row.replace(/\s+/g, ' ').slice(0, 90))
// grant a second commodity: publish its pack, then entitle the customer
await go('/commodities'); await p.getByRole('button', { name: 'Open Wheat (proposed)' }).click()
await p.locator('#pk-note').fill('Basic wheat pack'); await p.getByRole('button', { name: /^Publish as v1/ }).click(); await p.waitForTimeout(200)
await go('/access'); await p.getByRole('checkbox', { name: 'Wheat for Pilot client' }).check(); await p.getByRole('button', { name: 'Save entitlement' }).click()
await p.goto(`${APP}/?as=${ADMIN}`); await p.waitForSelector('.page-head h1')
ok('with two entitled commodities the app lands on the portfolio', path() === '/portfolio')
const rows = await p.locator('tbody tr').allInnerTexts()
ok('both commodities are listed, the second with no data yet', rows.length === 2 && rows.some((r) => /Wheat.*No data yet/s.test(r)), rows.map((r) => r.replace(/\s+/g, ' ').slice(0, 50)).join(' || '))
await p.goto(`${APP}/?as=u-analyst-tungsten`); await p.waitForSelector('.page-head h1')
ok('a user scoped to tungsten still lands on the tungsten overview', path() === '/market')
await go('/portfolio', 'u-analyst-tungsten')
ok('and never sees the other commodity in the portfolio', !/Wheat/.test(await p.locator('tbody').innerText()))

// ---- Saved comparisons ----
await go('/saved')
ok('the page title is Saved comparisons', (await p.locator('.page-head h1').innerText()) === 'Saved comparisons')
ok('an example comparison is saved, marked as a historical result', /example/.test(await p.locator('tbody').first().innerText()) && (await p.getByText('Historical result').count()) === 1)
ok('today it gives the same result as when it was saved', /Nothing has changed/.test(await p.locator('p[role=status]').first().innerText()))
await go('/comparison')
await p.locator('#cmp-save').fill('Q1 APT shortlist'); await p.getByRole('button', { name: 'Save comparison' }).click()
ok('a comparison is saved from the Comparison screen', /Saved with its inputs/.test(await p.locator('span[role=status]').first().innerText()))
await p.locator('#cmp-save').fill('Q1 apt shortlist'); await p.getByRole('button', { name: 'Save comparison' }).click()
ok('a duplicate name is refused', /already exists/.test(await p.getByRole('alert').first().innerText()))
await go('/saved')
const names = await p.locator('section.card').first().locator('tbody tr').allInnerTexts()
ok('both saved comparisons are listed, newest first', names.length === 2 && /Q1 APT shortlist/.test(names[0]), names.map((n) => n.replace(/\s+/g, ' ').slice(0, 40)).join(' || '))
await go('/data'); await p.getByRole('button', { name: 'Remove the quote for Ardenne Tungsten Refining' }).click(); await p.waitForTimeout(250) // its price falls back to the indicative reference
await go('/saved'); await p.getByRole('button', { name: 'Open APT renewal, first shortlist (example)' }).click()
ok('after a quote is removed, the same inputs give a different result today', /The result has moved/.test(await p.locator('p[role=status]').first().innerText()))
ok('while the saved result stays as it was', (await p.getByText('Historical result').count()) === 1 && (await p.getByText('Newly calculated').count()) === 1)

// ---- Watchlist and notifications ----
// CHANGED (expected, not loosened): sections reordered (Watch a supplier, Watched, Notifications, Changes, Delivery), an empty one is a line, and the data strip names only what is listed (25 Dec).
await go('/watchlist')
ok('the page title is Watchlist and notifications', (await p.locator('.page-head h1').innerText()) === 'Watchlist and notifications')
ok('with nothing watched the strip says there is no supplier data, and names nothing', /No supplier or market data on this screen/.test(await p.getByTestId('data-strip').innerText()) && (await p.getByTestId('data-strip').getAttribute('data-representative')) === '' && (await p.getByTestId('data-strip').getAttribute('data-simulated')) === '' && (await p.getByTestId('data-strip').getAttribute('data-credibl')) === '')
ok('an empty section is one line, not a card', (await p.locator('section.card').count()) === 1)
ok('nothing is watched and there is no notification', /not watching any supplier/.test(await p.locator('body').innerText()) && (await p.locator('.bell-count').count()) === 0)
await go('/suppliers/B')
await p.getByRole('button', { name: 'Watch this supplier' }).click()
ok('a supplier is watched from its profile', (await p.getByRole('button', { name: 'Stop watching' }).count()) === 1)
await go('/watchlist'); await p.locator('#wl-add').selectOption('E'); await p.getByRole('button', { name: 'Watch', exact: true }).click()
ok('and from the watchlist', (await p.locator('[data-testid="watched"] tbody tr:not([hidden])').count()) === 2)
ok('with watched suppliers the strip names them as representative, C-09, and nothing simulated', (await p.getByTestId('data-strip').getAttribute('data-representative')) === 'suppliers' && (await p.getByTestId('data-strip').getAttribute('data-simulated')) === '' && /C-09/.test(await p.getByTestId('data-strip').getAttribute('data-credibl')) )
ok('the sections read in the order: watch, watched, notifications, changes, delivery', (await p.locator('.page > [data-testid]').evaluateAll((e) => e.map((x) => x.dataset.testid).filter((t) => t !== 'data-strip').join())) === 'watch-add,watched,notifications,change-log,delivery-log')
ok('no notification yet', (await p.locator('.bell-count').count()) === 0)
// a change to a watched supplier: record its qualification
await go('/master?s=B'); await p.waitForSelector('#q-form')
await p.selectOption('#q-form', 'WO3'); await p.selectOption('#q-status', 'qualified')
await p.fill('#q-ev', 'Cert WQ-12'); await p.fill('#q-by', 'Engineering Lead'); await p.getByRole('button', { name: 'Record', exact: true }).click(); await p.waitForTimeout(250)
await loadSampleQuotes()
await go('/watchlist')
const notices = await p.locator('[data-testid="notifications"] tbody tr:not([hidden])').allInnerTexts()
ok('a change to a watched supplier shows as a notification', notices.length >= 1 && notices.some((n) => /Bao Viet|Eyre/.test(n)), notices.map((n) => n.replace(/\s+/g, ' ').slice(0, 60)).join(' || '))
ok('and the bell at the top right counts it', Number(await p.locator('.bell-count').innerText()) === notices.length)
await p.getByRole('button', { name: /^Mark the changes to .* as seen/ }).first().click(); await p.waitForTimeout(200)
const left = await p.locator('[data-testid="notifications"]').locator('tbody tr:not([hidden])').count()
ok('every Watchlist column has its "i"', (await headersWithoutInfo(p)).length === 0, (await headersWithoutInfo(p)).join(' | '))
ok('marking a supplier as seen clears its notifications', left < notices.length || (await p.getByText('No change to a watched supplier').count()) === 1, `${notices.length} → ${left}`)
const real = errors.filter((e) => !/401/.test(e))
ok('no page errors', real.length === 0, real.join(' | '))
await ctx.close()
await finish(browser)
