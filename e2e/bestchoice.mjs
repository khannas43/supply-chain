// Best choice (client answer N24: "we will not withhold any suppliers, but we need ... a clear representation of which suppliers are considered 'best choice'").
// The marker goes to the top-ranked supplier among those that are scored, can supply the requirement and carry no sanctions flag; it is worked out
// on every supplier of the set a screen ranks, never on the rows a filter leaves; it never withholds anyone. The expected names are written out
// from the invented supplier data, not from the code under test. Sections marked (dev) import the data module and need the dev server.
//   APP_URL=http://127.0.0.1:5190 node bestchoice.mjs      (demo build: every section but the dev ones)
//   APP_URL=http://127.0.0.1:5180 node bestchoice.mjs      (dev server: all)
import { APP, as, devPage, launch, reporter, resetStores, openMoreFilters } from './lib.mjs'

const { ok, finish } = reporter()
const browser = await launch()
const DEV = !/:5190\b/.test(APP)
if (DEV) await resetStores()  // the dev server shares one database between suites; the demo build keeps everything in the browser
// the dev server may serve a module under a timestamped address; the app's own copy is the one to change, so find its address
const A = 'u-analyst-a'
const T = (p, id) => p.getByTestId(id)
const txt = async (p, id) => (await T(p, id).first().innerText()).replace(/\s+/g, ' ').trim()
// a number that reads as a score: any decimal, or a number next to the words score, overall or a dimension name (counts of suppliers are allowed)
const SCORE_LIKE = /\d+\.\d+|(?:score|overall|price|security|logistics|geo\w*)\W{0,3}\d|\d\W{0,3}(?:score|overall)/i
const go = async (p, path, persona = A) => { await p.goto(as(path, persona)); await p.waitForSelector('.page'); await p.waitForTimeout(300) }
const markers = (p) => p.locator('[data-testid^="best-"][class*="b-best"]')
const markedNames = async (p) => (await p.locator('tbody tr', { has: p.locator('.b-best') }).evaluateAll((rs) => rs.map((r) => (r.querySelector('a, button.linkbtn')?.textContent ?? '').trim())))

const { ctx, page: p, errors } = await devPage(browser)

// ===== A. Supplier dashboard =====
await go(p, '/suppliers')
{
  ok('A the banner names Ardenne Tungsten Refining as the best choice', (await txt(p, 'best-head')) === 'Best choice: Ardenne Tungsten Refining')
  ok('A the banner names its set: 8 ranked of 21 in the registry', (await txt(p, 'best-set')) === 'Among the 8 ranked of 21 in the registry')
  ok('A exactly one row carries the marker, and it is Ardenne', (await markers(p).count()) === 1 && (await markedNames(p)).join() === 'Ardenne Tungsten Refining')
  const why = await txt(p, 'best-why')
  ok('A the reason says why Ardenne, why the flagged Orvane Quillon is not marked, and why Costa Alta is not', /Ardenne Tungsten Refining has the most favourable overall result of the 8 ranked suppliers, green on all four dimensions/.test(why) && /Orvane Quillon Refining ranks higher but carries a sanctions flag, so is not marked/.test(why) && /Costa Alta Mining is next and is not the best choice: weaker on price/.test(why), why)
  ok('A the reason line holds counts but no score value', !SCORE_LIKE.test(why) && /\b8\b/.test(why), why)
  const row = (name) => p.locator('tbody tr', { hasText: name }).first()
  for (const [name, why2] of [['Orvane Quillon Refining', 'flagged, ranked higher than Ardenne'], ['Dnepr Metallurgical', 'flagged'], ['Nay Pyi Ore Traders', 'possible match, not scored'], ['Gannan Smelting', 'knocked out (RMI)'], ['Andean Peak Resources', 'knocked out (not qualified)'], ['Fergana Minerals', 'not scored']]) {
    ok(`A ${name} (${why2}) is listed and carries no marker`, (await row(name).count()) === 1 && (await row(name).locator('.b-best').count()) === 0)
  }
  ok('A the flagged suppliers keep their sanctions flag chip', /Sanctions match/.test(await row('Orvane Quillon Refining').innerText()) && /Possible sanctions match/.test(await row('Nay Pyi Ore Traders').innerText()))
  ok('A the set is the whole registry: 21 rows are listed, none is withheld', /Showing 21 of 21 suppliers/.test(await txt(p, 'flt-showing')))
}

// ===== B. Supplier master =====
await go(p, '/master')
{
  ok('B the master shows the same banner, set and marker', (await txt(p, 'best-head')) === 'Best choice: Ardenne Tungsten Refining' && (await txt(p, 'best-set')) === 'Among the 8 ranked of 21 in the registry' && (await markedNames(p)).join() === 'Ardenne Tungsten Refining')
  ok('B no flagged supplier carries the marker on the master either', (await p.locator('tbody tr', { hasText: 'Orvane Quillon Refining' }).locator('.b-best').count()) === 0)
}

// ===== C. Comparison =====
await go(p, '/comparison')
{
  ok('C the comparison ranks the selected six: the banner says "among the 5 ranked of your 6 selected"', (await txt(p, 'best-set')) === 'Among the 5 ranked of your 6 selected')
  ok('C Ardenne carries the marker on rank 1 and nobody else does', (await markedNames(p)).join() === 'Ardenne Tungsten Refining' && /^1\s/.test((await T(p, 'cmp-row-A').innerText()).trim()))
  ok('C Dnepr is ranked fifth with its flag and carries no marker', /^5\s/.test((await T(p, 'cmp-row-D').innerText()).trim()) && (await T(p, 'cmp-row-D').locator('.b-best').count()) === 0)
  ok('C Fergana (not scored) is listed last and carries no marker', (await T(p, 'cmp-row-F').locator('.b-best').count()) === 0)
  ok('C the registry best choice is in the selection, so there is no "not in this selection" line', (await T(p, 'best-registry-note').count()) === 0)
  const why = await txt(p, 'best-why')
  ok('C the reason line is in words: Ardenne first, Costa Alta next and weaker on price, no score value', /Ardenne Tungsten Refining has the most favourable overall result of the 5 ranked suppliers/.test(why) && /Costa Alta Mining is next/.test(why) && !SCORE_LIKE.test(why), why)
  await p.getByRole('button', { name: 'Remove Ardenne Tungsten Refining from the selection' }).click(); await p.waitForTimeout(300)
  ok('C with Ardenne removed the best choice among the selection is Costa Alta Mining', (await txt(p, 'best-head')) === 'Best choice: Costa Alta Mining' && (await txt(p, 'best-set')) === 'Among the 4 ranked of your 5 selected')
  ok('C and the line says the registry\'s best choice is not in this selection', (await txt(p, 'best-registry-note')) === "The registry's best choice, Ardenne Tungsten Refining, is not in this selection.")
  await p.selectOption('select[aria-label="Add a supplier"]', 'A'); await p.waitForTimeout(300)
  ok('C adding Ardenne back removes the line and restores the marker', (await T(p, 'best-registry-note').count()) === 0 && (await markedNames(p)).join() === 'Ardenne Tungsten Refining')
}

// ===== D. A filter never moves or hides the marker's meaning =====
await go(p, '/suppliers')
{
  await T(p, 'flt-rating').selectOption('amber'); await p.waitForTimeout(200)
  ok('D filtering to Amber hides Ardenne (green): the banner still names it and says it is hidden by the current filter', (await txt(p, 'best-head')) === 'Best choice: Ardenne Tungsten Refining' && /^Best choice hidden by the current filter\./.test(await txt(p, 'best-hidden')))
  ok('D no amber supplier is marked in its place', (await markers(p).count()) === 0)
  ok('D the hidden-marker link is "Reset filters" and it brings Ardenne back', (await T(p, 'best-hidden-reset').innerText()).trim() === 'Reset filters')
  await T(p, 'best-hidden-reset').click(); await p.waitForTimeout(200)
  ok('D after the reset every filter is off, 21 rows show and the marker is back on Ardenne', (await T(p, 'best-hidden').count()) === 0 && /Showing 21 of 21/.test(await txt(p, 'flt-showing')) && (await markedNames(p)).join() === 'Ardenne Tungsten Refining')
  await T(p, 'flt-sanctions').selectOption('flagged'); await p.waitForTimeout(200)
  ok('D the flagged-only view lists Dnepr, Nay Pyi and Orvane, marks none of them, and still says who the best choice is', (await markers(p).count()) === 0 && (await txt(p, 'best-head')) === 'Best choice: Ardenne Tungsten Refining' && (await T(p, 'best-hidden').count()) === 1)
  await T(p, 'flt-sanctions').selectOption('any'); await openMoreFilters(p); await T(p, 'flt-best').check(); await p.waitForTimeout(200)
  ok('D "Best choice only" shows exactly the one supplier and the count says 1 of 21', (await markedNames(p)).join() === 'Ardenne Tungsten Refining' && /Showing 1 of 21 suppliers/.test(await txt(p, 'flt-showing')))
  await T(p, 'flt-best').uncheck()
}
await go(p, '/comparison')
{
  await T(p, 'flt-rating').selectOption('red'); await p.waitForTimeout(200)
  ok('D on the comparison a filter that hides the best choice says so, and the banner is unchanged', /^Best choice hidden by the current filter\./.test(await txt(p, 'best-hidden')) && (await txt(p, 'best-head')) === 'Best choice: Ardenne Tungsten Refining')
  ok('D a filter does not renumber the ranking: the rows left keep their own ranks or none', (await p.locator('table.rank tbody tr:has(td[aria-label="Not ranked"])').count()) === 0)
}

// ===== E. Decision pack =====
await go(p, '/decision')
{
  await p.waitForSelector('#rec'); await p.selectOption('#rec', 'A'); await p.fill('#why', 'Lowest overall result of the ranked suppliers.'); await p.waitForTimeout(300)
  const line = await txt(p, 'pack-best-line')
  ok('E the pack\'s "Suppliers considered" says who the best choice is, in words', /^Best choice: Ardenne Tungsten Refining has the most favourable overall result/.test(line) && !SCORE_LIKE.test(line), line)
  ok('E exactly one of the six suppliers considered carries the marker: Ardenne', (await p.locator('[data-testid^="pack-best-"] .b-best').count()) === 1 && (await T(p, 'pack-best-A').locator('.b-best').count()) === 1)
  ok('E the six suppliers considered are all listed, with Dnepr and Fergana unmarked', (await p.locator('[data-testid^="pack-best-"]:not([data-testid="pack-best-line"])').count()) === 6 && (await T(p, 'pack-best-D').locator('.b-best').count()) === 0)
  ok('E the pager is hidden on the six-row table: no "Rows per page" next to it', await T(p, 'pack-best-A').evaluate((td) => { const w = td.closest('.table-wrap'); return !!w && w.querySelectorAll('tbody tr').length === 6 && !w.querySelector('.pager') && !/Rows per page/.test(w.parentElement.innerText.split('Scores and ratings')[0]) }))
  ok('E a recommendation that is the best choice carries no "not the best choice" line', !/recommended supplier is not the best choice/.test(line))
  await p.selectOption('#rec', 'C'); await p.waitForTimeout(300)
  ok('E recommending another ranked supplier is allowed, and the pack says it is not the best choice, with the rationale standing', /The recommended supplier is not the best choice; the recommendation and its recorded rationale stand\./.test(await txt(p, 'pack-best-line')))
}

// ===== F. Story mode =====
await go(p, '/comparison')
{
  // CHANGED (expected, not loosened): Story mode removed from the menu, 25 Dec; it starts from /story
  await p.evaluate(() => { history.pushState({}, '', '/story'); dispatchEvent(new PopStateEvent('popstate')) }); await p.waitForSelector('[data-testid=story-start-explore]'); await p.getByTestId('story-start-explore').click(); await p.waitForSelector('[data-testid=story-bar]')
  await p.getByTestId('story-bar').locator('text=How they rank').first().click().catch(() => {})
  await go(p, '/comparison')
  ok('F the real comparison screen carries the banner and marker in Story mode too', (await T(p, 'best-banner').count()) === 1 && (await markers(p).count()) === 1)
}

// ===== G. Roles: wherever a role can open a screen it sees the marker and a line with no score; where it cannot, nothing is shown =====
// who may open what is the existing access rule (the viewer and the manager cannot open the Supplier master)
const OPEN = { 'u-viewer': { '/suppliers': 1, '/master': 0, '/comparison': 1 }, 'u-manager': { '/suppliers': 1, '/master': 0, '/comparison': 1 }, 'u-steward': { '/suppliers': 1, '/master': 1, '/comparison': 1 } }
for (const [persona, paths] of Object.entries(OPEN)) for (const [path, can] of Object.entries(paths)) {
  const c2 = await browser.newContext({ viewport: { width: 1440, height: 1000 } }); const q = await c2.newPage()
  await q.route('**/api/auth/config', (r) => r.fulfill({ json: { mode: 'dev' } }))
  await q.goto(as(path, persona)); await q.waitForTimeout(500)
  if (can) {
    const w = await txt(q, 'best-why')
    ok(`G ${persona} on ${path}: the banner names the best choice and its line holds no score value`, /^Best choice: Ardenne Tungsten Refining/.test(await txt(q, 'best-head')) && !SCORE_LIKE.test(w) && (await markers(q).count()) === 1, w)
  } else {
    ok(`G ${persona} on ${path}: the role cannot open the screen, so no banner and no marker are shown`, /Access denied/.test(await q.locator('.page').first().innerText()) && (await q.getByTestId('best-banner').count()) === 0 && (await markers(q).count()) === 0)
  }
  await c2.close()
}

// ===== H. Light and Dark: the marker reads in both themes =====
const lum = (rgb) => { const [r, g, b] = rgb.map((v) => { v /= 255; return v <= 0.03928 ? v / 12.92 : ((v + 0.055) / 1.055) ** 2.4 }); return 0.2126 * r + 0.7152 * g + 0.0722 * b }
const rgbOf = (s) => s.match(/\d+(\.\d+)?/g).slice(0, 3).map(Number)
for (const theme of ['light', 'dark']) {
  const c3 = await browser.newContext({ viewport: { width: 1440, height: 1000 } }); await c3.addInitScript((t) => localStorage.setItem('proto.theme.v1', t), theme)
  const q = await c3.newPage(); await q.route('**/api/auth/config', (r) => r.fulfill({ json: { mode: 'dev' } }))
  for (const path of ['/suppliers', '/comparison']) {
    await q.goto(as(path, A)); await q.waitForSelector('.b-best'); await q.waitForTimeout(250)
    const c = await q.locator('.b-best').first().evaluate((e) => { const s = getComputedStyle(e); return [s.color, s.backgroundColor] })
    const [l1, l2] = [lum(rgbOf(c[0])), lum(rgbOf(c[1]))]; const ratio = (Math.max(l1, l2) + 0.05) / (Math.min(l1, l2) + 0.05)
    ok(`H ${theme} ${path}: the marker's text has contrast of at least 4.5 to 1 on its background`, ratio >= 4.5, ratio.toFixed(2))
    await q.screenshot({ path: `${new URL('./out/', import.meta.url).pathname}best-${theme}-${path.slice(1)}.png` })
  }
  await c3.close()
}

// ===== I. (dev) the rule, on invented suppliers added to the data module =====
if (DEV) {
  await go(p, '/suppliers')
  const r = await p.evaluate(async () => {
    const url = (name) => (performance.getEntriesByType('resource').map((e) => e.name).find((n) => new RegExp('/src/prototype/' + name + '\\.ts(\\?|$)').test(n)) ?? '/src/prototype/' + name + '.ts'); const d = await import(url('data')); const b = await import(url('best'))
    const req = d.DEFAULT_REQUIREMENT, w = d.DEFAULT_WEIGHTS
    const clone = (id, name, patch = {}) => { const s = JSON.parse(JSON.stringify(d.SUPPLIER_BY_ID.A)); Object.assign(s, { id, name }, patch); d.SUPPLIERS.push(s); d.SUPPLIER_BY_ID[id] = s; return s }
    const out = {}
    try {
      clone('ZA', 'Twin One'); clone('ZB', 'Twin Two')
      out.joint = b.bestChoice(['ZA', 'ZB', 'C'], w, req)
      out.jointIds = out.joint.ids; out.jointFlag = out.joint.joint; out.jointLine = out.joint.line
      clone('ZF', 'Flagged Twin', { sanctions: 'match' })
      const f = b.bestChoice(['ZF', 'C', 'E'], w, req); out.flaggedTop = { ids: f.ids, above: f.flaggedAbove.map((a) => a.supplier.name) }
      const only = b.bestChoice(['ZF'], w, req); out.onlyFlagged = { ids: only.ids, line: only.line }
      clone('ZN', 'Knocked Twin', { rmi: 'not_conformant' }); clone('ZS', 'Not Scored Twin', { scores: {} })
      const k = b.bestChoice(['ZN', 'ZS', 'C'], w, req); out.knocked = k.ids
      clone('ZU', 'Unscreened Twin', { sanctions: 'review', note: 'Added in the Supplier Master: not screened' })
      const u = b.bestChoice(['ZU', 'C'], w, req); out.unscreened = { ids: u.ids, line: u.line }
      out.none = b.bestChoice([], w, req).line
      out.sameScore = [b.sameScore(1.234, 1.2349), b.sameScore(1.234, 1.236)]
      out.filteredIndependent = JSON.stringify(b.bestChoice(['C', 'A', 'ZF'], w, req).ids) === JSON.stringify(b.bestChoice(['ZF', 'A', 'C'], w, req).ids)
    } finally { for (const id of ['ZA', 'ZB', 'ZF', 'ZN', 'ZS', 'ZU']) { const i = d.SUPPLIERS.findIndex((s) => s.id === id); if (i >= 0) d.SUPPLIERS.splice(i, 1); delete d.SUPPLIER_BY_ID[id] } }
    return out
  })
  ok('I equal overall results (to 2 decimals) are joint: both twins carry the marker, labelled "Joint best choice"', r.jointFlag === true && r.jointIds.join() === 'ZA,ZB' && /Twin One and Twin Two are level/.test(r.jointLine), r.jointLine)
  ok('I a flagged supplier that ranks first never gets the marker: the next eligible one does, and the line says the flagged one ranks higher', r.flaggedTop.ids.join() !== 'ZF' && r.flaggedTop.above.includes('Flagged Twin') && r.flaggedTop.ids.length >= 1, JSON.stringify(r.flaggedTop))
  ok('I if every ranked supplier is flagged, nobody is marked and the line says why', r.onlyFlagged.ids.length === 0 && /Every ranked supplier carries a sanctions flag/.test(r.onlyFlagged.line), r.onlyFlagged.line)
  ok('I a knocked-out and a not-scored supplier never carry the marker', r.knocked.join() === 'C', r.knocked.join())
  ok('I a supplier not yet screened is eligible, and the line says "Not yet screened for sanctions"', r.unscreened.ids.includes('ZU') && /Not yet screened for sanctions/.test(r.unscreened.line), r.unscreened.line)
  ok('I nothing ranked: "No supplier is ranked yet, so there is no best choice."', r.none === 'No supplier is ranked yet, so there is no best choice.')
  ok('I two results are the same only when they agree to two decimals', r.sameScore[0] === true && r.sameScore[1] === false)
  ok('I the best choice does not depend on the order the suppliers are given in', r.filteredIndependent === true)
}

ok('Z no page error or console error on any screen', errors.length === 0, errors.slice(0, 2).join(' | '))
await ctx.close()
await finish(browser)
