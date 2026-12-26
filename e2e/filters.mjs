// Supplier filters on the Supplier dashboard, Supplier master and Comparison: rating (Green, Amber, Red, Knocked out, Not scored), sanctions (Flagged, Clear,
// Not screened), country, stage and "Best choice only". Every screen says "Showing x of y suppliers" and has "Reset filters"; a filter only chooses which rows
// are shown (it never changes a rank, the marker or the pack); filters stay for the session and go at sign-out. The expected names are written out from the
// invented supplier data (APT, Standard grade, 50 t), not from the code under test. Sections marked (dev) import the data module and need the dev server.
//   APP_URL=http://127.0.0.1:5190 node filters.mjs      (demo build: every section but the dev one)
//   APP_URL=http://127.0.0.1:5180 node filters.mjs      (dev server: all)
import { APP, as, devPage, launch, reporter, resetStores, openMoreFilters } from './lib.mjs'

const { ok, finish } = reporter()
const browser = await launch()
const DEV = !/:5190\b/.test(APP)
if (DEV) await resetStores()  // the dev server shares one database between suites; the demo build keeps everything in the browser
// the dev server may serve a module under a timestamped address; the app's own copy is the one to change, so find its address
const A = 'u-analyst-a'
const T = (id) => p.getByTestId(id)
const { ctx, page: p, errors } = await devPage(browser)
const go = async (path, persona = A) => { await p.goto(as(path, persona)); await p.waitForSelector('.page'); await p.waitForTimeout(300) }
// move inside the running app without a reload (a reload would empty every in-memory store)
const nav = async (path) => { await p.evaluate((x) => { window.history.pushState({}, '', x); window.dispatchEvent(new PopStateEvent('popstate')) }, path); await p.waitForSelector('.page'); await p.waitForTimeout(250) }
const names = async () => (await p.locator('tbody tr td:nth-child(2) a, tbody tr td button.linkbtn').allInnerTexts()).map((t) => t.replace(/\s+/g, ' ').trim()).filter(Boolean)
const dashNames = async () => (await p.locator('[data-testid="representative-suppliers"] tbody tr td:nth-child(2) > a').allInnerTexts()).map((t) => t.trim())
const showing = async () => (await T('flt-showing').innerText()).trim()
const pageSize = async () => { await p.locator('.pager select[aria-label="Rows per page"]').first().selectOption('100').catch(() => {}); await p.waitForTimeout(150) }

const DATA = {
  green: ['Ardenne Tungsten Refining', 'Costa Alta Mining', 'Lee & Han Materials', 'Meseta Tungsten Works', 'Orvane Quillon Refining'],
  amber: ['Bao Viet Tungsten', 'Eyre Basin Tungsten'],
  red: ['Dnepr Metallurgical'],
  // APT, Standard grade: Q, J and T offer APT in high purity only (Q is also not qualified); G is not on the RMI list; H, I, M, N, P and S do not offer APT
  knocked: ['Andean Peak Resources', 'Gannan Smelting', 'Gobi Steppe Minerals', 'Huye Highlands Mining', 'Illimani Resources', 'Jackson Ridge Project', 'Mantaro Metals', 'Nay Pyi Ore Traders', 'Rhein Specialty Metals', 'Sakura Ridge Metals'],
  notscored: ['Fergana Minerals', 'Kluane Exploration', 'Siam Carbide Powders'], // fewer than 70% of metrics have data
  flagged: ['Dnepr Metallurgical', 'Nay Pyi Ore Traders', 'Orvane Quillon Refining'],
}
const sorted = (a) => [...a].sort()
const same = (a, b) => JSON.stringify(sorted(a)) === JSON.stringify(sorted(b))

// ===== A. Dashboard: the controls =====
await go('/suppliers')
{
  // columns: the default set, showing a hidden one, and the choice surviving a reload (25 Dec)
  const head = async () => (await p.locator('[data-testid="representative-suppliers"] thead th:visible').allInnerTexts()).map((t) => t.replace(/\s+/g, ' ').trim()).join('|')
  const at0 = await head()
  ok('K the default columns: headline, country, asset, capacity, qualification, sanctions; the four others hidden', /HEADLINE/i.test(at0) && /SANCTIONS/i.test(at0) && !/SUPPLY SECURITY|LOGISTICS|GEO &|DATA/i.test(at0), at0)
  const card = p.getByTestId('representative-suppliers')
  await card.getByTestId('columns-button').click(); await card.getByTestId('column-logistics').check()
  ok('K ticking a hidden column shows it', /LOGISTICS/i.test(await head()))
  await p.reload(); await p.waitForSelector('[data-testid="representative-suppliers"] tbody tr')
  ok('K and the choice survives a reload', /LOGISTICS/i.test(await head()))
  await card.getByTestId('columns-button').click(); await card.getByTestId('column-sanctions').uncheck()
  ok('K hiding the Sanctions column leaves the flag beside the name', !/SANCTIONS/i.test(await head()) && (await card.locator('td:nth-child(2) [data-flag]').filter({ visible: true }).count()) > 0)
  await card.locator('thead button.thbtn', { hasText: 'Country' }).click(); await card.getByTestId('column-country').uncheck()
  ok('K hiding the sorted column clears the sort', (await card.locator('th[aria-sort="ascending"], th[aria-sort="descending"]').count()) === 0)
  await card.getByTestId('columns-default').click(); await card.getByTestId('columns-button').click()
  ok('K "Back to default" restores the first set', (await head()) === at0)
  const opts = async (id) => (await T(id).locator('option').allInnerTexts()).map((t) => t.trim())
  ok('A the rating filter offers All, Green, Amber, Red, Knocked out and Not scored', (await opts('flt-rating')).join() === 'All,Green,Amber,Red,Knocked out,Not scored')
  ok('A the sanctions filter offers All, Flagged, Listed, Needs a check, Clear and Not screened', (await opts('flt-sanctions')).join() === 'All,Flagged,Listed,Needs a check,Clear,Not screened') // CHANGED (expected, not loosened): C-09 adds Listed and Needs a check to the sanctions filter
  ok('A there is a "Best choice only" tick box', (await T('flt-best').count()) === 1 && /Best choice only/.test(await p.locator('label:has([data-testid=flt-best])').innerText()))
  const labels = (await p.locator('.filters .field > label').allInnerTexts()).map((t) => t.trim()).filter(Boolean)
  const nine = ['Search', 'Country', 'Stage', 'Emerging', 'Product form', 'Asset type', 'Capacity vs 50 t required', 'Qualification (APT)', 'Data completeness']
  ok('A the other nine filters are still there, unchanged', nine.every((l) => labels.includes(l)), labels.join(' | '))
  ok('A the stage filter has the four stages exactly as the data has them, and no "Emerging" stage', (await p.locator('.filters .field:has(label:text-is("Stage")) option').allInnerTexts()).join() === 'All,Producing,Ramp-up,Development,Exploration')
  ok('A "Showing 21 of 21 suppliers" is there with no filter on', (await showing()) === 'Showing 21 of 21 suppliers' && (await T('flt-on').count()) === 0)
  ok('A the dashboard keeps one "Reset filters" button', (await p.locator('button.btn', { hasText: 'Reset filters' }).count()) === 1)
  ok('A the table still pages 21 rows by 10 (the pager is there where it is needed)', /1 to 10 of 21/.test(await p.locator('.pager').first().innerText()))
}

// the default columns fit a 1440 screen (25 Dec)
{
  const fit = await p.locator('[data-testid="representative-suppliers"] .table-wrap').first().evaluate((w) => {
    const r = w.getBoundingClientRect(); const ths = [...w.querySelectorAll('thead th')].filter((t) => !t.hidden)
    const cap = w.querySelector('th[data-col="capacity"]'); const i = cap.querySelector('.infotip').getBoundingClientRect()
    return { over: w.scrollWidth - w.clientWidth, cut: ths.filter((t) => t.getBoundingClientRect().right > r.right + 1).map((t) => t.textContent), headers: ths.map((t) => t.textContent.trim().slice(0, 14)),
      iTop: Math.round(i.top - cap.getBoundingClientRect().top), cap: cap.innerText.replace(/\s+/g, ' '), tip: cap.querySelector('.badge')?.title ?? '',
      lines: Math.max(...[...w.querySelectorAll('.col-headline .why-line')].map((l) => Math.round(l.clientHeight / parseFloat(getComputedStyle(l).lineHeight)))) }
  })
  ok('L at 1440 the default columns, Sanctions included, fit with no sideways scroll', fit.over <= 0 && fit.cut.length === 0 && fit.headers.some((h) => /Sanctions/i.test(h)), JSON.stringify(fit))
  ok('L the Capacity header says Representative, "(client candidate)" is in its tooltip, and its "i" is on the first line', /representative/i.test(fit.cap) && !/client candidate/i.test(fit.cap) && /client candidate/.test(fit.tip) && fit.iTop < 24, JSON.stringify(fit))
  ok('L a headline reason takes two lines at most', fit.lines <= 2, `${fit.lines}`)
}

// ===== B. Rating =====
await pageSize()
{
  const seen = []
  for (const k of ['green', 'amber', 'red', 'knocked', 'notscored']) {
    await T('flt-rating').selectOption(k); await p.waitForTimeout(150)
    const n = await dashNames(); seen.push(n.length)
    ok(`B rating "${k}" lists exactly ${DATA[k].length}: ${DATA[k].slice(0, 2).join(', ')}${DATA[k].length > 2 ? ' …' : ''}`, same(n, DATA[k]), n.join(', '))
    ok(`B rating "${k}": the count says "Showing ${DATA[k].length} of 21 suppliers" and "Filters on" is shown`, (await showing()) === `Showing ${DATA[k].length} of 21 suppliers` && (await T('flt-on').count()) === 1)
  }
  ok('B the five rating values cover the 21 suppliers once each (nobody is dropped, nobody is counted twice)', seen.reduce((a, b) => a + b, 0) === 21, seen.join('+'))
  await T('flt-rating').selectOption('any')
}

// ===== C. Sanctions =====
{
  await T('flt-sanctions').selectOption('flagged'); await p.waitForTimeout(150)
  ok('C Flagged = a match or a possible match: Dnepr, Nay Pyi and Orvane Quillon', same(await dashNames(), DATA.flagged))
  ok('C the row chips still tell them apart (Sanctions match vs Possible sanctions match)', (await p.locator('[data-testid="representative-suppliers"] [data-flag="match"]').count()) === 2 && (await p.locator('[data-testid="representative-suppliers"] [data-flag="possible"]').count()) === 1)
  // CHANGED (expected, not loosened): a supplier-only filter no longer hides Credibl's producers (25 Dec).
  // the demo build stores no Credibl producers, so only the dev server has a table to keep
  if (DEV) ok('C the Credibl producers table stays in place under a supplier-only filter', (await p.locator('[data-testid="credibl-producers"] tbody tr').count()) > 0)
  await T('flt-sanctions').selectOption('clear'); await p.waitForTimeout(150)
  ok('C Clear lists the other 18, none of them flagged', (await dashNames()).length === 18 && !(await dashNames()).some((n) => DATA.flagged.includes(n)) && (await showing()) === 'Showing 18 of 21 suppliers')
  await T('flt-sanctions').selectOption('unscreened'); await p.waitForTimeout(150)
  ok('C Not screened is empty here (no supplier has been added without screening) and says so, never "clear"', (await dashNames()).length === 0 && /No supplier matches these filters/.test(await p.locator('[data-testid="representative-suppliers"] tbody').innerText()) && (await showing()) === 'Showing 0 of 21 suppliers')
  await T('flt-sanctions').selectOption('any')
}

// ===== D. Country, stage, best choice; Reset =====
{
  await p.locator('.filters .field:has(label:text-is("Country")) select').selectOption('Russia'); await p.waitForTimeout(150)
  ok('D Country Russia lists Dnepr and Orvane Quillon', same(await dashNames(), ['Dnepr Metallurgical', 'Orvane Quillon Refining']))
  await p.locator('button.btn', { hasText: 'Reset filters' }).click(); await p.waitForTimeout(150)
  ok('D "Reset filters" turns every filter off and brings back all 21', (await showing()) === 'Showing 21 of 21 suppliers' && (await T('flt-on').count()) === 0 && (await T('flt-rating').inputValue()) === 'any')
  const stage = p.locator('.filters .field:has(label:text-is("Stage")) select')
  for (const [st, want] of [['Ramp-up', ['Eyre Basin Tungsten', 'Gobi Steppe Minerals']], ['Development', ['Jackson Ridge Project', 'Sakura Ridge Metals']], ['Exploration', ['Kluane Exploration']]]) {
    await stage.selectOption(st); await p.waitForTimeout(120)
    ok(`D Stage ${st} lists ${want.join(' and ')}`, same(await dashNames(), want))
  }
  await stage.selectOption('Producing'); await T('flt-sanctions').selectOption('flagged'); await p.waitForTimeout(150)
  ok('D filters combine: Producing and Flagged leaves Dnepr, Nay Pyi and Orvane Quillon', same(await dashNames(), DATA.flagged))
  await p.locator('button.btn', { hasText: 'Reset filters' }).click()
  // CHANGED (expected, not loosened): "Best choice only" is behind "More filters" (25 Dec).
  ok('D "Best choice only" is behind "More filters", which is closed at first', !(await T('flt-best').isVisible()))
  await T('more-filters').click(); await T('flt-best').check(); await p.waitForTimeout(150)
  ok('D "More filters" says how many are in use', /More filters \(1 in use\)/.test(await T('more-filters').innerText()))
  ok('D "Best choice only" leaves Ardenne alone: "Showing 1 of 21 suppliers"', same(await dashNames(), ['Ardenne Tungsten Refining']) && (await showing()) === 'Showing 1 of 21 suppliers')
  await T('flt-best').uncheck()
}

// ===== E. Kept for the session, cleared at sign-out =====
{
  await T('flt-rating').selectOption('red'); await p.waitForTimeout(150)
  await nav('/master'); await nav('/suppliers')
  ok('E leaving the dashboard and coming back finds the filter as it was left', (await T('flt-rating').inputValue()) === 'red' && same(await dashNames(), DATA.red))
  // sign-out exists on the demo build ("Choose another persona") and with Keycloak; the development identity switch has none, so this part runs on the demo build
  if (!DEV) {
    await p.locator('.user-trigger').click(); await p.getByRole('menuitem', { name: 'Choose another persona' }).click(); await p.waitForTimeout(400)
    await p.getByRole('button', { name: /Risk Analyst A/ }).first().click(); await p.waitForSelector('.page'); await p.waitForTimeout(300)
    await nav('/suppliers')
    ok('E after signing out and in again the filters are cleared', (await T('flt-rating').inputValue()) === 'any' && (await showing()) === 'Showing 21 of 21 suppliers')
  }
}

// ===== F. Supplier master =====
await go('/master')
{
  ok('F the master has the same five filters, "Showing 21 of 21 suppliers" and "Reset filters"', (await T('flt-country').count()) === 1 && (await T('flt-stage').count()) === 1 && (await T('flt-rating').count()) === 1 && (await T('flt-sanctions').count()) === 1 && (await T('flt-best').count()) === 1 && (await showing()) === 'Showing 21 of 21 suppliers' && (await p.locator('button.btn', { hasText: 'Reset filters' }).count()) === 1)
  await T('flt-sanctions').selectOption('flagged'); await p.waitForTimeout(150)
  ok('F Flagged on the master: Dnepr, Nay Pyi and Orvane Quillon', same(await names(), DATA.flagged) && (await showing()) === 'Showing 3 of 21 suppliers')
  await T('flt-sanctions').selectOption('any'); await T('flt-rating').selectOption('knocked'); await p.waitForTimeout(150)
  ok('F Knocked out on the master lists the same ten as the dashboard', same(await names(), DATA.knocked))
  await T('flt-rating').selectOption('any'); await T('flt-country').selectOption('Austria'); await p.fill('#ms-q', 'ardenne'); await p.waitForTimeout(150)
  ok('F the search box and the filters work together, and the count follows', same(await names(), ['Ardenne Tungsten Refining']) && (await showing()) === 'Showing 1 of 21 suppliers')
  await p.locator('button.btn', { hasText: 'Reset filters' }).click(); await p.waitForTimeout(150)
  ok('F Reset filters on the master also clears the search', (await showing()) === 'Showing 21 of 21 suppliers' && (await p.inputValue('#ms-q')) === '')
}

// ===== G. Comparison =====
await go('/comparison')
{
  const rowIds = async () => (await p.locator('[data-testid^="cmp-row-"]').evaluateAll((r) => r.map((x) => x.getAttribute('data-testid').slice(8))))
  const chips = async () => (await p.locator('.chip').allInnerTexts()).length
  const rankOf = async (id) => (await T(`cmp-row-${id}`).locator('td').first().innerText()).trim()
  ok('G the comparison shows "Showing 6 of 6 suppliers" and a "Reset filters" button', (await showing()) === 'Showing 6 of 6 suppliers' && (await p.locator('button.btn', { hasText: 'Reset filters' }).count()) === 1)
  const chipsBefore = await chips()
  await T('flt-sanctions').selectOption('flagged'); await p.waitForTimeout(200)
  ok('G Flagged leaves Dnepr alone, and it keeps its rank 5', (await rowIds()).join() === 'D' && (await rankOf('D')) === '5' && (await showing()) === 'Showing 1 of 6 suppliers')
  ok('G the selection chips are untouched by the filter', (await chips()) === chipsBefore)
  ok('G the banner is unchanged: the best choice is still Ardenne, hidden by the filter', /Ardenne Tungsten Refining/.test(await T('best-head').innerText()) && (await T('best-hidden').count()) === 1)
  await T('flt-sanctions').selectOption('any'); await T('flt-rating').selectOption('notscored'); await p.waitForTimeout(200)
  ok('G Not scored leaves Fergana alone, listed with its status', (await rowIds()).join() === 'F' && /Not scored: missing data/.test(await T('cmp-row-F').innerText()))
  await T('flt-rating').selectOption('knocked'); await p.waitForTimeout(200)
  ok('G Knocked out finds none among these six and says so', (await rowIds()).length === 0 && /No supplier matches these filters/.test(await p.locator('table.rank tbody').innerText()) && (await showing()) === 'Showing 0 of 6 suppliers')
  await T('flt-rating').selectOption('any'); await openMoreFilters(p); await T('flt-best').check(); await p.waitForTimeout(200)
  ok('G Best choice only leaves Ardenne at rank 1', (await rowIds()).join() === 'A' && (await rankOf('A')) === '1')
  await p.locator('button.btn', { hasText: 'Reset filters' }).click(); await p.waitForTimeout(200)
  ok('G Reset filters restores all six rows in rank order', (await rowIds()).join() === 'A,C,E,B,D,F' && (await showing()) === 'Showing 6 of 6 suppliers')
  await T('flt-country').selectOption('Russia'); await p.waitForTimeout(150)
  ok('G the country list on the comparison holds only the selected suppliers\' countries', (await T('flt-country').locator('option').allInnerTexts()).join() === 'All,Australia,Austria,Kazakhstan,Portugal,Russia,Vietnam')
  await T('flt-country').selectOption('any')
}

// ===== H. A filter never changes what goes into the pack =====
const packList = async () => { await p.selectOption('#rec', 'A'); await p.fill('#why', 'Lowest overall result of the ranked suppliers.'); await p.waitForTimeout(300); return (await p.locator('[data-testid^="pack-best-"]:not([data-testid="pack-best-line"])').evaluateAll((tds) => tds.map((td) => td.closest('tr').querySelector('td').innerText.split('\n')[0].trim()))) }
{
  await go('/decision'); const before = await packList()
  await nav('/comparison'); await T('flt-sanctions').selectOption('flagged'); await p.waitForTimeout(150)
  await nav('/suppliers'); await T('flt-rating').selectOption('red'); await p.waitForTimeout(150)
  await nav('/decision'); const after = await packList()
  ok('H with filters on two screens the pack still lists the same six suppliers, in the same order', before.length === 6 && JSON.stringify(before) === JSON.stringify(after), after.join(', '))
}

// ===== I. (dev) 100 rows =====
if (DEV) {
  await go('/suppliers')
  const COUNTRIES = ['Chile', 'Peru', 'Portugal', 'Spain', 'Japan'], STAGES = ['Producing', 'Ramp-up', 'Development', 'Exploration']
  const want = { chile: 0, rampUp: 0, flagged: 0 }
  for (let i = 0; i < 79; i += 1) { if (COUNTRIES[i % 5] === 'Chile') want.chile += 1; if (STAGES[i % 4] === 'Ramp-up') want.rampUp += 1; if (i % 10 === 0) want.flagged += 1 }
  await p.evaluate(async () => {
    const url = (name) => (performance.getEntriesByType('resource').map((e) => e.name).find((n) => new RegExp('/src/prototype/' + name + '\\.ts(\\?|$)').test(n)) ?? '/src/prototype/' + name + '.ts'); const d = await import(url('data'))
    for (let i = 0; i < 79; i += 1) {
      const s = JSON.parse(JSON.stringify(d.SUPPLIER_BY_ID.C))
      Object.assign(s, { id: `Z${i}`, name: `Invented Supplier ${String(i).padStart(2, '0')}`, country: ['Chile', 'Peru', 'Portugal', 'Spain', 'Japan'][i % 5], stage: ['Producing', 'Ramp-up', 'Development', 'Exploration'][i % 4], sanctions: i % 10 === 0 ? 'match' : 'clear' })
      d.SUPPLIERS.push(s); d.SUPPLIER_BY_ID[s.id] = s
    }
  })
  await nav('/master'); await nav('/suppliers'); await pageSize()
  ok('I with 100 suppliers the screen says "Showing 100 of 100 suppliers"', (await showing()) === 'Showing 100 of 100 suppliers')
  const t0 = Date.now(); await p.locator('.filters .field:has(label:text-is("Country")) select').selectOption('Chile'); await p.waitForFunction((n) => /Showing \d+ of 100/.test(document.querySelector('[data-testid=flt-showing]').innerText), 0); const dt = Date.now() - t0
  ok(`I Country Chile shows ${want.chile} of 100 (counted from how the 79 were made), in under 2 seconds`, (await showing()) === `Showing ${want.chile} of 100 suppliers` && dt < 2000, `${dt} ms`)
  await p.locator('button.btn', { hasText: 'Reset filters' }).click(); await T('flt-sanctions').selectOption('flagged'); await p.waitForTimeout(200)
  ok(`I Flagged shows the ${want.flagged} invented flagged suppliers plus Dnepr, Nay Pyi and Orvane Quillon`, (await showing()) === `Showing ${want.flagged + 3} of 100 suppliers`, await showing())
  await p.locator('button.btn', { hasText: 'Reset filters' }).click(); await openMoreFilters(p); await T('flt-best').check(); await p.waitForTimeout(200)
  ok('I the best choice is unchanged by the 79 extra suppliers: Ardenne, among 87 ranked of 100', (await showing()) === 'Showing 1 of 100 suppliers' && (await T('best-set').innerText()).trim() === 'Among the 87 ranked of 100 in the registry')
  await T('flt-best').uncheck()
  await p.evaluate(async () => { const url = (name) => (performance.getEntriesByType('resource').map((e) => e.name).find((n) => new RegExp('/src/prototype/' + name + '\\.ts(\\?|$)').test(n)) ?? '/src/prototype/' + name + '.ts'); const d = await import(url('data')); for (let i = 0; i < 79; i += 1) { const k = d.SUPPLIERS.findIndex((s) => s.id === `Z${i}`); if (k >= 0) d.SUPPLIERS.splice(k, 1); delete d.SUPPLIER_BY_ID[`Z${i}`] } })
}

ok('Z no page error or console error on any screen', errors.length === 0, errors.slice(0, 2).join(' | '))
await ctx.close()
await finish(browser)
