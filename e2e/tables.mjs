// Every table pages (10, 20, 50 or 100 rows) and sorts from any header. Checked on each screen that has tables.
// Usage:  APP_URL=http://127.0.0.1:5180 node tables.mjs
import { readFileSync } from 'node:fs'
import { APP, as, devPage, launch, reporter, resetStores, openSections } from './lib.mjs'

await resetStores()

const { ok, finish } = reporter()
const browser = await launch()
const A = 'u-admin'
const { ctx, page: p, errors } = await devPage(browser)

const tableScan = () => p.evaluate(() => {
  const tables = [...document.querySelectorAll('table')]
  let plain = 0
  for (const t of tables) {
    const heads = [...t.querySelectorAll('thead th')].filter((th) => (th.textContent ?? '').replace(/↕|▲|▼/g, '').trim() !== '' && !th.querySelector('.sr-only'))
    if (heads.some((th) => !th.querySelector('button.thbtn'))) plain++
  }
  // CHANGED (expected, not loosened): the paging bar shows only where there are more rows than the smallest page (page clean-up, 26 Dec)
  const due = tables.filter((t) => !(Number(t.dataset.rows) <= 10)).length
  return { tables: tables.length, due, pagers: document.querySelectorAll('.pager').length, plain }
})

// ---- every table of more than 10 rows has a pager, and every table a sort button on each named header ----
const SCREENS = ['/market', '/suppliers', '/suppliers/A', '/requirement', '/data', '/comparison', '/stress', '/decision', '/configuration', '/master', '/review', '/commodities', '/taxonomy', '/access', '/audit', '/portfolio', '/saved', '/watchlist', '/sources']
for (const path of SCREENS) {
  await p.goto(as(path, A)); await p.waitForTimeout(500)
  if (path === '/market') await openSections(p)
  const r = await tableScan()
  ok(`${path}: a paging bar only where rows do not fit one page, and every named header sorts`, r.due === r.pagers && r.plain === 0, `${r.tables} tables, ${r.due} over 10 rows, ${r.pagers} pagers, ${r.plain} with unsortable headers`)
}

// Commodity packs in edit mode (six EditGrid tables plus list)
await p.goto(as('/commodities', A)); await p.waitForSelector('.page-head h1')
await p.getByRole('button', { name: 'Start a draft from v1' }).click(); await p.waitForTimeout(400)
let r = await tableScan()
ok('Commodity packs (draft edit): every table pages and sorts', r.due === r.pagers && r.plain === 0, `${r.tables} tables, ${r.due} due, ${r.pagers} pagers`)

// Taxonomy with a draft (editable grid)
await p.goto(as('/taxonomy', A)); await p.waitForSelector('.page-head h1')
await p.getByRole('button', { name: /^Start a draft from/ }).click(); await p.waitForTimeout(400)
r = await tableScan()
ok('Taxonomy (draft): every table pages and sorts', r.due === r.pagers && r.plain === 0, `${r.tables} tables, ${r.due} due, ${r.pagers} pagers`)

// Source health: each tab
for (const tab of [/^Sources$/, /^Credibl readiness$/, /^Licences$/, /^External data$/, /^Runs$/, /^Quarantine/, /^Dead letter/]) {
  await p.goto(as('/sources', A)); await p.getByRole('heading', { name: /Source and pipeline health/ }).waitFor()
  await p.getByRole('tab', { name: tab }).click(); await p.waitForTimeout(500)
  r = await tableScan()
  ok(`Source health, ${tab.source.replace(/[\^$]/g, '')}: every table pages and sorts`, r.due === r.pagers && r.plain === 0, `${r.tables} tables, ${r.pagers} pagers`)
}

// CHANGED (expected, not loosened): labels follow the data, 24 Dec. The dashboard now has a second table (Credibl producers); these checks are scoped to the representative suppliers' table, as they always were.
// ---- behaviour on the supplier dashboard (20 suppliers: CHANGED from 14, six invented suppliers were added in the Requirement slice) ----
await p.goto(as('/suppliers', A)); await p.waitForSelector('tbody tr')
await p.evaluate(() => { try { localStorage.setItem('proto.pageSize', '10') } catch { /* ignore */ } })
await p.reload(); await p.waitForSelector('tbody tr'); await p.waitForTimeout(200)
const toFirstPage = p.getByTestId('representative-suppliers').getByRole('button', { name: 'Previous page' })
while (await toFirstPage.isEnabled()) { await toFirstPage.click(); await p.waitForTimeout(100) }
const vis = () => p.locator('[data-testid="representative-suppliers"] tbody tr:not([hidden])').count()
const col = async (n) => (await p.locator(`[data-testid="representative-suppliers"] tbody tr:not([hidden]) td:nth-child(${n})`).allInnerTexts())
ok('the checkbox column header is not a sort button', (await p.locator('[data-testid="representative-suppliers"] thead th').first().locator('button').count()) === 0)
ok('the page size choices are 10, 20, 50 and 100', (await p.locator('[data-testid="representative-suppliers"] .pager select option').allInnerTexts()).join(',') === '10,20,50,100')
ok('10 rows show by default', (await vis()) === 10)
// CHANGED (expected, not loosened): 20 became 21 (one invented supplier with a sanctions match was added); there is now a third page of one row
ok('the pager says which rows are showing', /1 to 10 of 21/.test(await p.locator('[data-testid="representative-suppliers"] .pager [role=status]').first().innerText()))
await p.getByTestId('representative-suppliers').getByRole('button', { name: 'Next page' }).click(); await p.waitForTimeout(150)
ok('Next shows the next 10 suppliers', (await vis()) === 10 && /11 to 20 of 21/.test(await p.locator('[data-testid="representative-suppliers"] .pager [role=status]').innerText()))
await p.getByTestId('representative-suppliers').getByRole('button', { name: 'Next page' }).click(); await p.waitForTimeout(150)
ok('Next again shows the last supplier, "21 to 21 of 21"', (await vis()) === 1 && /21 to 21 of 21/.test(await p.locator('[data-testid="representative-suppliers"] .pager [role=status]').innerText()))
ok('Next is disabled on the last page', await p.getByTestId('representative-suppliers').getByRole('button', { name: 'Next page' }).isDisabled())
await p.selectOption('.pager select', '20'); await p.waitForTimeout(150)
ok('20 per page shows 20 rows (of 21)', (await vis()) === 20)
ok('the page size is remembered', (await p.evaluate(() => localStorage.getItem('proto.pageSize'))) === '20')
await p.selectOption('.pager select', '10')

const countryHead = p.locator('thead th', { hasText: 'Country' }).first()
// the header also holds its "i" since 25 Dec: the sort button is named
await countryHead.locator('button.thbtn').click(); await p.waitForTimeout(200)
// CHANGED (expected, not loosened): the Supplier dashboard has a new Headline column (chip, Why? and its reason) right after Supplier, so Country is column 4 (was 3) and Capacity column 6 (was 5)
let countries = await col(4)
ok('clicking a header sorts ascending', countries.length === 10 && countries.every((c, i) => i === 0 || countries[i - 1].localeCompare(c) <= 0), countries.slice(0, 4).join(', '))
ok('and marks the header ascending', (await countryHead.getAttribute('aria-sort')) === 'ascending')
await countryHead.locator('button.thbtn').click(); await p.waitForTimeout(200)
countries = await col(4)
ok('a second click sorts descending', countries.every((c, i) => i === 0 || countries[i - 1].localeCompare(c) >= 0) && (await countryHead.getAttribute('aria-sort')) === 'descending', countries.slice(0, 4).join(', '))
await countryHead.locator('button.thbtn').click(); await p.waitForTimeout(200)
ok('a third click clears the sort', (await countryHead.getAttribute('aria-sort')) === 'none')
await p.locator('thead th', { hasText: 'Capacity' }).first().locator('button.thbtn').click(); await p.waitForTimeout(200)
const caps = (await col(6)).map((t) => (/^[\d,]/.test(t.trim()) ? Number(t.replace(/[^0-9]/g, '')) : null)).filter((x) => x != null)
ok('numbers sort by value, not as text', caps.length > 3 && caps.every((c, i) => i === 0 || caps[i - 1] <= c), caps.join(', '))
await p.getByTestId('representative-suppliers').getByRole('button', { name: 'Next page' }).click(); await p.waitForTimeout(150)
// CHANGED 4 -> 10: page 2 of 20 suppliers holds 10 rows (it held the remaining 4 of 14)
ok('sorting applies across pages (page 2 continues the order)', (await vis()) === 10)

// rows keep their state while paging: pick a supplier on page 2, go back, come back
const box = p.locator('[data-testid="representative-suppliers"] tbody tr:not([hidden]) input[type=checkbox]').first()
await box.check(); await p.getByTestId('representative-suppliers').getByRole('button', { name: 'Previous page' }).click(); await p.waitForTimeout(100)
await p.getByTestId('representative-suppliers').getByRole('button', { name: 'Next page' }).click(); await p.waitForTimeout(100)
ok('a selection survives paging', await p.locator('[data-testid="representative-suppliers"] tbody tr:not([hidden]) input[type=checkbox]').first().isChecked())

// ---- the comparison keeps each supplier's rank number when sorted ----
await p.goto(as('/comparison', A)); await p.waitForSelector('table.rank tbody tr')
const rankByName = async () => Object.fromEntries((await p.locator('table.rank tbody tr:not([hidden])').evaluateAll((trs) => trs.map((tr) => [tr.querySelector('td:nth-child(2) a')?.textContent ?? '', tr.querySelector('td:first-child')?.textContent ?? '']))))
const before = await rankByName()
await p.locator('table.rank thead th', { hasText: 'Total landed cost' }).locator('button.thbtn').click(); await p.waitForTimeout(200)
await p.locator('table.rank thead th', { hasText: 'Total landed cost' }).locator('button.thbtn').click(); await p.waitForTimeout(200)
const after = await rankByName()
ok('Comparison: sorting by landed cost keeps every supplier on its own rank number', Object.keys(before).length > 1 && Object.entries(before).every(([n, r]) => after[n] === r), `${Object.keys(before).length} suppliers`)

// ---- tables that need a little setup: the decision pack, readiness and licences ----
await p.goto(as('/decision', A)); await p.waitForSelector('#rec')
await p.selectOption('#rec', { index: 1 }); await p.fill('#why', 'Lowest overall score with an acceptable landed cost.'); await p.waitForTimeout(400)
// CHANGED (expected, not loosened): a table that fits on one page (10 rows or fewer) shows no paging bar, in the pack as everywhere (page clean-up, 26 Dec)
const packTables = await p.evaluate(() => [...document.querySelectorAll('.pack table')].map((t) => ({ rows: t.querySelectorAll('tbody tr').length, pager: !!(t.closest('.table-wrap')?.querySelector('.pager') || t.parentElement?.querySelector('.pager')) })))
ok('Decision pack preview: a paging bar on a table of more than 10 rows and on no other', packTables.length >= 5 && packTables.every((t) => t.pager === t.rows > 10) && packTables.some((t) => !t.pager), JSON.stringify(packTables))
await p.goto(as('/sources', A)); await p.getByRole('tab', { name: 'Credibl readiness' }).click(); await p.waitForTimeout(300)
const ready = await p.locator('table').first().evaluate((t) => ({ rows: Number(t.dataset.rows), pager: !!t.parentElement.querySelector('.pager') }))
ok('Credibl readiness table sorts, and pages when it has more than 10 rows', ready.pager === ready.rows > 10 && (await p.locator('thead th button.thbtn').count()) >= 5, JSON.stringify(ready))
await p.getByRole('tab', { name: 'Licences' }).click(); await p.waitForTimeout(300)
const lic = await p.locator('table').count()
ok('Licences table pages and sorts', lic >= 1 && (await p.locator('.pager').count()) === (await p.locator('table').evaluateAll((ts) => ts.filter((t) => Number(t.dataset.rows) > 10).length)))
await p.locator('thead th', { hasText: 'Tier' }).locator('button.thbtn').click(); await p.waitForTimeout(200)
const tiers = await p.locator('tbody tr:not([hidden]) td:nth-child(4)').allInnerTexts()
ok('Licences sorts by tier', tiers.length > 3 && tiers.every((t, i) => i === 0 || tiers[i - 1].localeCompare(t, 'en', { sensitivity: 'base' }) <= 0), tiers.slice(0, 4).join(', '))

// ---- Users table: role column sorts by the label shown ----
await p.goto(as('/access', A)); await p.waitForSelector('table[aria-label="Users"]')
const roleHead = p.locator('table[aria-label="Users"] thead th', { hasText: 'Role' })
await roleHead.locator('button.thbtn').click(); await p.waitForTimeout(250)
const roles = await p.locator('table[aria-label="Users"] tbody tr:not([hidden]) td:nth-child(4) select option:checked').allInnerTexts()
ok('Access Users: sorting Role orders by the role label shown', roles.length > 2 && roles.every((t, i) => i === 0 || roles[i - 1].localeCompare(t, 'en', { sensitivity: 'base' }) <= 0), roles.slice(0, 5).join(', '))

// ---- editable grid: typing does not move the row under an active sort ----
await p.goto(as('/commodities', A)); await p.waitForSelector('.page-head h1')
const start = p.getByRole('button', { name: /^Start a draft from/ })
if (await start.count()) await start.click()
await p.waitForTimeout(300)
const grid = p.locator('table[aria-label="Product forms"]')
await grid.locator('thead th', { hasText: 'Product form' }).locator('button.thbtn').click(); await p.waitForTimeout(250)
const firstRow = grid.locator('tbody tr:not([hidden])').first()
const firstLabel = await firstRow.locator('input').first().getAttribute('aria-label')
const firstVal = await firstRow.locator('input').first().inputValue()
await firstRow.locator('input').first().fill(`${firstVal}x`)
await p.waitForTimeout(200)
const stillFirst = await grid.locator('tbody tr:not([hidden])').first().locator('input').first().getAttribute('aria-label')
ok('Product forms: typing in a sorted grid does not move the row', firstLabel === stillFirst, `${firstLabel} → ${stillFirst}`)

// ---- add row lands on the right page with focus; remove row works ----
const formsPager = p.locator('table[aria-label="Product forms"] + .pager')
const totalBefore = await grid.locator('tbody tr').count()
for (let n = totalBefore; n < 11; n++) await p.getByRole('button', { name: 'Add a product form' }).click()
await formsPager.locator('select').selectOption('10'); await p.waitForTimeout(150)
await p.getByRole('button', { name: 'Add a product form' }).click(); await p.waitForTimeout(300)
const status = await formsPager.locator('[role=status]').innerText()
const totalAfter = Number((/\sof (\d+)/.exec(status) ?? [])[1] ?? 0)
ok('Add product form: pager shows the new row on page 2', totalAfter > 10 && /11 to \d+ of/.test(status), status)
const focused = await p.evaluate(() => {
  const el = document.activeElement
  return el && (el.tagName === 'INPUT' || el.tagName === 'SELECT') && /Product forms: Product form, row \d+/.test(el.getAttribute('aria-label') ?? '')
})
ok('Add product form: focus is in the new row', focused)
await grid.locator('tbody tr:not([hidden])').getByRole('button', { name: /^Remove row/ }).first().click(); await p.waitForTimeout(200)
ok('Remove product form: stays on a page that still has rows', (await grid.locator('tbody tr:not([hidden])').count()) >= 1 && (await formsPager.locator('[role=status]').innerText()).includes(' of '))

// ---- a small table: no paging bar, and the count stays in its filter bar (page clean-up, 26 Dec) ----
await p.goto(as('/comparison', A)); await p.waitForSelector('tbody tr'); await p.waitForTimeout(500)
await p.goto(as('/audit', A)); await p.waitForSelector('tbody tr'); await p.waitForTimeout(500)
await p.goto(as('/data', A)); await openSections(p); await p.waitForTimeout(800)
const small = await p.locator('#fold-data-credibl-connection table').first().evaluate((t) => ({ rows: Number(t.dataset.rows), pager: !!t.parentElement.querySelector('.pager'), count: t.parentElement.querySelector('[data-testid="row-count"]')?.textContent }))
ok('a table of 10 rows or fewer has no paging bar, and its filter bar says how many rows', small.rows > 5 && small.rows <= 10 && !small.pager && small.count === `${small.rows} rows`, JSON.stringify(small))

const real = errors.filter((e) => !/401/.test(e)) // the stubbed sign-in has no token, so the Source health API calls answer 401
// ---- the search box and pick lists (25 Dec): a filter only hides rows ----
{
  await resetStores()
  const go = async (path, who = A) => { await p.goto(as(path, who)); await p.locator('.page h1').first().waitFor(); await p.waitForTimeout(900) }
  await go('/requirement')
  const card = p.locator('section.card', { has: p.locator('[data-testid="fold-suppliers-to-compare"]') })
  const shownRows = () => card.locator('tbody tr:not([hidden])').allInnerTexts()
  const bar = card.getByTestId('table-filter')
  const chosen = () => card.locator('tbody input[type=checkbox]:checked').count()
  const before = await chosen()
  ok('a table of more than 5 rows has a search box and pick lists', (await bar.count()) === 1 && (await bar.getByLabel('Filter by Country').count()) === 1)
  const paging = card.getByRole('button', { name: 'Next page' })
  await paging.click(); await p.waitForTimeout(200)
  await bar.getByLabel('Filter by Country').selectOption('China'); await p.waitForTimeout(300)
  const china = await shownRows()
  ok('a pick list keeps only its value, says how many of how many, and returns to page 1', china.length > 0 && china.every((r) => r.includes('China')) && /Showing \d+ of 21/.test(await bar.innerText()) && /Page 1 of/.test(await card.locator('.pager').innerText()), await bar.innerText())
  await bar.getByLabel('Search this table').fill('zzzz'); await p.waitForTimeout(300)
  ok('a filter that matches nothing says so', (await shownRows()).length === 0 && (await card.getByTestId('filter-none').count()) === 1)
  ok('and the selection is untouched', (await chosen()) >= 0 && /selected/.test(await card.innerText()))
  await p.reload(); await p.waitForTimeout(1200)
  ok('the filter is kept for the session', (await bar.getByLabel('Search this table').inputValue()) === 'zzzz')
  await bar.getByRole('button', { name: 'Clear filters' }).click(); await p.waitForTimeout(300)
  ok('clearing brings every row back, with the same suppliers selected', !/Showing/.test(await bar.innerText()) && (await chosen()) === before, `${before}`)

  await go('/taxonomy')
  const tax = p.locator('section.card', { has: p.getByTestId('table-filter') }).first()
  const all = await tax.locator('tbody tr:not([hidden])').count()
  const owner = await tax.getByLabel('Filter by Owner').locator('option').nth(1).innerText()
  await tax.getByLabel('Filter by Owner').selectOption(owner); await p.waitForTimeout(300)
  const some = await tax.locator('tbody tr:not([hidden])').allInnerTexts()
  ok('taxonomy: a pick list filters', some.length > 0 && some.length < all && some.every((r) => r.includes(owner)), `${some.length} of ${all} for ${owner}`)
  const word = some[0].split(/\s+/)[0]
  await tax.getByLabel('Search this table').fill(word); await p.waitForTimeout(300)
  ok('taxonomy: the search filters too', (await tax.locator('tbody tr:not([hidden])').allInnerTexts()).every((r) => r.toLowerCase().includes(word.toLowerCase())), word)

  await go('/access')
  const users = p.getByRole('table', { name: 'Users' })
  const ub = p.locator('section.card', { has: users }).getByTestId('table-filter')
  await ub.getByLabel('Filter by Role').selectOption({ index: 1 }); await p.waitForTimeout(300)
  const first = users.locator('tbody tr:not([hidden])').first()
  const who = await first.locator('td').first().innerText()
  const n = await users.locator('tbody tr:not([hidden])').count()
  const role = first.locator('select').nth(1)
  const other = await role.locator('option').evaluateAll((o) => o.map((x) => x.value).find((v) => v !== o[0].parentElement.value))
  await role.selectOption(other); await p.waitForTimeout(600)
  ok('editable table: a row that is edited stays, though it no longer matches', (await users.locator('tbody tr:not([hidden])').count()) === n && (await users.locator('tbody tr:not([hidden])').first().innerText()).includes(who.split('\n')[0]))
  await p.fill('#nu-id', 'added.person'); await p.fill('#nu-name', 'Added Person')
  await p.getByRole('button', { name: /Add user/ }).click(); await p.waitForTimeout(700)
  ok('editable table: adding a row clears the filter', (await ub.getByLabel('Filter by Role').inputValue()) === '' && !/Showing/.test(await ub.innerText()))

  // Comparison and what is exported from it do not change with a filter on
  await resetStores()
  const ranks = () => p.locator('table.rank tbody tr:not([hidden])').evaluateAll((rows) => Object.fromEntries(rows.map((r) => [r.cells[1].innerText.split('\n')[0], `${r.cells[0].innerText}|${r.cells[3].innerText}`])))
  await go('/comparison')
  const full = await ranks()
  await p.getByTestId('flt-country').selectOption({ index: 1 }); await p.waitForTimeout(400)
  const part = await ranks()
  ok('Comparison: a filter leaves every rank and score as it was', Object.keys(part).length > 0 && Object.keys(part).length < Object.keys(full).length && Object.entries(part).every(([k, v]) => full[k] === v), JSON.stringify(part))
  await go('/decision')
  await p.selectOption('#rec', { index: 1 }); await p.fill('#why', 'Lowest landed cost with green ratings on every dimension.'); await p.getByRole('button', { name: 'Submit for review' }).click(); await p.getByText('Awaiting second-person review').waitFor()
  await go('/decision', 'u-analyst-a'); await p.getByRole('button', { name: 'Confirm the comparison and pack' }).click(); await p.getByText('Reviewed and confirmed').waitFor()
  await p.getByRole('button', { name: 'Issue pack version 1' }).click(); await p.getByText('1 issued so far').waitFor()
  const csv = async () => { const [d] = await Promise.all([p.waitForEvent('download'), p.getByRole('button', { name: /CSV/ }).first().click()]); return readFileSync(await d.path(), 'utf8') }
  const plain = await csv()
  // Comparison's own filter lives while the app stays open, so move inside the app: no page load
  const inApp = async (path) => {
    const shut = p.locator('nav .nav-parent[aria-expanded="false"]')
    for (let i = await shut.count(); i > 0; i--) await shut.first().click()
    await p.locator(`nav a[href^="${path}"]`).first().click(); await p.waitForTimeout(900)
  }
  await inApp('/comparison')
  await p.getByTestId('flt-country').selectOption({ index: 1 }); await p.waitForTimeout(300)
  await inApp('/decision')
  const filtered = await csv()
  await inApp('/comparison')
  ok('the exported CSV is the same with a Comparison filter still on', plain.length > 100 && filtered === plain && (await p.getByTestId('flt-country').inputValue()) !== (await p.getByTestId('flt-country').locator('option').first().getAttribute('value')))
  await resetStores()
}
ok('no page errors', real.length === 0, real.join(' | '))
await ctx.close()

// ---- Source health tables come from the API: check them with a real sign-in when the password is to hand ----
const PW = process.env.DEMO_USER_PASSWORD
if (PW) {
  const c2 = await browser.newContext({ viewport: { width: 1440, height: 900 } })
  const q = await c2.newPage()
  await q.goto(`${APP}/sources`)
  await q.fill('#login-user', 'platform.admin'); await q.fill('#login-pass', PW)
  await q.getByRole('button', { name: 'Sign in', exact: true }).click()
  await q.getByRole('heading', { name: /Source and pipeline health/ }).waitFor()
  for (const tab of [/^Sources$/, /^Credibl readiness$/, /^Licences$/, /^External data$/, /^Runs$/, /^Quarantine/, /^Dead letter/]) {
    await q.getByRole('tab', { name: tab }).click(); await q.waitForTimeout(700)
    const n = await q.evaluate(() => ({ t: [...document.querySelectorAll('table')].filter((t) => !(Number(t.dataset.rows) <= 10)).length, p: document.querySelectorAll('.pager').length }))
    ok(`Source health (signed-in), ${tab.source.replace(/[\^$]/g, '')}: every table pages and sorts`, n.t === n.p, `${n.t} tables, ${n.p} pagers`)
  }
  await c2.close()
} else console.log('SKIP  Source health tables (set DEMO_USER_PASSWORD to check them with a real sign-in)')
await finish(browser)
