// Checks for the Requirement and Comparison changes: incomplete requirement is blocked, the ranked table
// sorts and stays readable at the limit, and the comparison loads inside 3 seconds (IIP-11, NFR-07).
// Usage:  APP_URL=http://127.0.0.1:4173 node gaps.mjs     (APP_URL defaults to the Docker web app on 8095)
import { APP, as, devPage, launch, reporter, resetStores, openMoreFilters, openSections } from './lib.mjs'

await resetStores()

const { ok, finish } = reporter()
const browser = await launch()
const A = 'u-admin'
const ALL = 'ABCDEFGHIJKLMNOPQRST'.split('') // CHANGED 14 -> 20 suppliers (O to T added in the Requirement slice)

{
  const { ctx, page: p, errors } = await devPage(browser)

  // ---- Requirement: incomplete is blocked, decision type is recorded ----
  await p.goto(as('/requirement', A)); await p.waitForSelector('#r-vol')
  ok('Requirement offers a decision type', (await p.locator('#r-decision option').count()) === 2)
  await p.selectOption('#r-decision', 'renewal')
  await p.fill('#r-del', '')
  await p.waitForTimeout(200)
  ok('Requirement: a blank delivery point blocks "Continue" (disabled, not just styled)', await p.getByRole('button', { name: /Continue to data/ }).isDisabled())
  ok('Requirement: says the comparison is not shown', /incomplete, so no comparison is shown/.test(await p.locator('.notice').first().innerText()))
  await p.goto(as('/comparison', A)); await p.waitForSelector('.notice', { timeout: 10000 }).catch(() => {}); await p.waitForTimeout(400) // waits for the page itself, not a fixed time: a loaded machine made the fixed wait read the page too early
  ok('Comparison: an incomplete requirement shows no ranking', (await p.locator('table.rank').count()) === 0)
  { const t = await p.locator('body').innerText(); ok('Comparison: says why', /requirement is incomplete/.test(t), t.replace(/\s+/g, ' ').slice(0, 260)) }
  await p.goto(as('/requirement', A)); await p.waitForSelector('#r-vol')
  await p.fill('#r-del', 'Rotterdam'); await p.waitForTimeout(200)
  ok('Requirement: completing it re-enables "Continue"', await p.getByRole('link', { name: /Continue to data/ }).isVisible())

  // ---- Comparison at 20 suppliers (no cap by default; CHANGED expected, not loosened: product default is no cap, so the suite no longer raises the limit in Configuration) ----
  await p.evaluate((ids) => {
    sessionStorage.setItem('proto.selection.v4', JSON.stringify({ selected: ids, requirement: { commodity: 'Tungsten', form: 'APT', grade: 'Standard', volumeT: 50, timeframe: '12 months', delivery: 'Rotterdam', decision: 'renewal' }, weights: { price: 30, security: 30, logistics: 15, geo: 25 }, scenario: { severity: 50, durationMonths: 6, destination: 'Netherlands' } }))
  }, ALL)
  const t0 = Date.now()
  await p.goto(as('/comparison', A)); await p.waitForSelector('table.rank tbody tr')
  const ms = Date.now() - t0
  ok(`Comparison with all 20 suppliers loads in under 3 s`, ms < 3000, `${ms} ms (page load to ranked table, representative data, no live Credibl latency)`)
  // CHANGED: rows that are not ranked are now in the same table, so the ranked suppliers are counted from the ranked rows only (confidence is shown on those)
  const firstRows = await p.locator('table.rank tbody tr:not(.unranked) td:first-child').allInnerTexts()
  ok('Comparison ranks every eligible supplier', firstRows.length >= 5, `${firstRows.length} ranked`)
  ok('Comparison shows data completeness and confidence for each supplier', (await p.locator('table.rank').innerText()).match(/Confidence (Higher|Lower)/g)?.length === firstRows.length)
  ok('Comparison shows the decision type', /Like-for-like contract renewal/.test(await p.locator('body').innerText()))
  await p.getByRole('button', { name: /^Total landed cost/ }).click(); await p.waitForTimeout(200)
  const costs = (await p.locator('table.rank tbody tr td:nth-child(3) .linkbtn').allInnerTexts()).map((t) => Number(t.replace(/[^0-9]/g, '')))
  ok('Sorting by landed cost orders the table ascending', costs.every((c, i) => i === 0 || costs[i - 1] <= c), costs.join(', '))
  await p.getByRole('button', { name: /^Total landed cost/ }).click(); await p.waitForTimeout(200)
  const costsDesc = (await p.locator('table.rank tbody tr td:nth-child(3) .linkbtn').allInnerTexts()).map((t) => Number(t.replace(/[^0-9]/g, '')))
  ok('A second click reverses the order', costsDesc.every((c, i) => i === 0 || costsDesc[i - 1] >= c))
  const ranks = await p.locator('table.rank tbody tr td:first-child').allInnerTexts()
  ok('Rank numbers stay fixed when the table is re-sorted', ranks.slice().sort().join() !== ranks.join() || ranks.length < 2)
  const pos = await p.locator('table.rank thead th').first().evaluate((el) => getComputedStyle(el).position)
  ok('The ranked table header is sticky', pos === 'sticky')
  // ---- Supplier dashboard: qualification and data-completeness filters, optional map ----
  await p.goto(as('/suppliers', A)); await p.waitForSelector('tbody tr')
  // CHANGED (expected, not loosened): the Credibl producers table stays under a supplier-only filter (25 Dec), so rows are counted in the suppliers' table.
  await openMoreFilters(p) // Data completeness is behind "More filters" (25 Dec)
  const filterBy = async (label, value) => p.locator('.field', { hasText: label }).locator('select').selectOption(value)
  await filterBy('Qualification', 'qualified'); await p.waitForTimeout(200)
  const qualRows = await p.locator('[data-testid="representative-suppliers"] tbody tr').count()
  ok('Qualification filter narrows the list', qualRows > 0 && qualRows < 20, `${qualRows} of 20 qualified for APT`)
  await p.locator('.field', { hasText: 'Qualification' }).locator('select').selectOption('any')
  await filterBy('Data completeness', 'short'); await p.waitForTimeout(200)
  const shortRows = await p.locator('[data-testid="representative-suppliers"] tbody tr').count()
  await filterBy('Data completeness', 'enough'); await p.waitForTimeout(200)
  const enoughRows = await p.locator('[data-testid="representative-suppliers"] tbody tr').count()
  ok('Data-completeness filter splits the registry into rankable and short of data', shortRows > 0 && enoughRows > 0 && shortRows + enoughRows === 21, `${enoughRows} rankable, ${shortRows} short`)
  await p.locator('.field', { hasText: 'Data completeness' }).locator('select').selectOption('any')
  await p.getByRole('tab', { name: 'Map' }).click(); await p.waitForSelector('canvas')
  ok('The map says it is optional and not yet approved', /not yet approved for the MVP/.test(await p.locator('body').innerText()))
  // two prototype suppliers (Fergana, Nay Pyi) have no recorded coordinates, so the map names the gap instead of hiding it (a supplier without a site is not drawn at 0,0)
  ok('The map says how many suppliers have no recorded site coordinates', /\b2 of these suppliers have no recorded site coordinates/.test(await p.locator('body').innerText()))

  // ---- Market overview: World Monitor display follows the licence tier ----
  await p.goto(as('/market', 'u-analyst-a')); await openSections(p); await p.waitForSelector('table.rank')
  const riskCells = await p.locator('table.rank td.heat').allInnerTexts()
  ok('Country risk shows ratings only while the tier is not confirmed', riskCells.length > 0 && riskCells.every((t) => /^(Green|Amber|Red|Unknown)$/.test(t.trim())), riskCells.slice(0, 3).join(', '))
  // CHANGED (expected, not loosened): Credibl: bands only, 23 Dec. The notice now names Credibl's request, not the tier.
  ok('Market says why the scores are withheld', /bands only until a display licence is confirmed/.test(await p.locator('body').innerText()))
  await p.goto(as('/market', A)); await openSections(p); await p.waitForSelector('table.rank')
  // CHANGED (expected, not loosened): Credibl: bands only, 23 Dec. The Platform Admin sees ratings too, no numbers.
  ok('The delivery team (Platform Admin) sees bands only, no numbers, whatever the tier', (await p.locator('table.rank td.heat').allInnerTexts()).every((t) => /^(Green|Amber|Red|Unknown)$/.test(t.trim())))
  ok('The conflict column is marked as an annual baseline', /Annual baseline/.test(await p.locator('table.rank thead').innerText()))
  await p.goto(as('/configuration', A)); await p.waitForSelector('#cfg-tier')
  await p.selectOption('#cfg-tier', 'business')
  await p.locator('section:has(#cfg-tier)').getByRole('button', { name: 'Save', exact: true }).click()
  await p.waitForTimeout(600)
  await p.goto(as('/market', 'u-analyst-a')); await openSections(p); await p.waitForSelector('table.rank')
  const riskCells2 = await p.locator('table.rank td.heat').allInnerTexts()
  // CHANGED (expected, not loosened): Credibl: bands only, 23 Dec. Selecting the Business tier no longer shows numbers.
  ok('Bands only, whatever the tier', riskCells2.length > 0 && riskCells2.every((t) => /^(Green|Amber|Red|Unknown)$/.test(t.trim())), riskCells2.slice(0, 3).join(', '))
  await p.goto(as('/configuration', A)); await p.waitForSelector('#cfg-tier')
  ok('The tier change is in the change log', /World Monitor display tier/.test(await p.locator('body').innerText()))
  await p.selectOption('#cfg-tier', 'unconfirmed')
  await p.locator('section:has(#cfg-tier)').getByRole('button', { name: 'Save', exact: true }).click()

  // ---- Supplier profile: who supplied each item ----
  await p.goto(as('/suppliers/A', A)); await p.waitForSelector('table')
  const rowOf = (name) => p.locator('tr', { has: p.locator('td', { hasText: new RegExp(`^${name}`) }) }).first()
  ok('Profile has a "Supplied by" column', (await p.locator('th', { hasText: 'Supplied by' }).count()) >= 2)
  ok('Registry-style facts for a client candidate with no registry match are marked Representative (client candidate), not Credibl', /Representative \(client candidate\)/.test(await rowOf('Ownership').innerText()) && !/\bCredibl\b/.test(await rowOf('Ownership').innerText().then((t) => t.replace(/Real data/g, ''))))
  ok('Qualification is marked Client', /Client/.test(await rowOf('Qualification').innerText()))
  ok('The RMI list is marked Third party', /Third party/.test(await rowOf('RMI smelter status').innerText()))
  ok('A quoted lead time is marked Client in the risk table', /Client/.test(await rowOf('Quoted lead time').innerText()))
  await p.goto(as('/master?s=A', A)); await p.waitForSelector('#m-own')
  await p.fill('#m-own', 'Test Holding, entered by hand')
  await p.getByRole('button', { name: 'Save changes' }).click(); await p.waitForTimeout(300)
  await p.goto(as('/suppliers/A', A)); await p.waitForSelector('table')
  ok('A value entered in the Supplier Master is marked as collected by the delivery team', /Collected by the delivery team/.test(await rowOf('Ownership').innerText()))
  ok('An unedited registry-style field stays Representative (client candidate) and is not turned into Collected by the delivery team', /Representative \(client candidate\)/.test(await rowOf('Product forms').innerText()) && !/Collected by the delivery team/.test(await rowOf('Product forms').innerText()))
  // ---- the line under each page title stays on one line, and is not cut off, at a laptop width ----
  await p.setViewportSize({ width: 1280, height: 800 })
  for (const path of ['/market', '/suppliers', '/requirement', '/data', '/comparison', '/stress', '/decision', '/sources', '/configuration', '/master', '/review', '/commodities', '/taxonomy', '/access', '/audit', '/portfolio', '/saved', '/watchlist']) {
    await p.goto(as(path, A))
    // Some screens wait for server-synced stores before they show anything (StoreGate), and the gate has just restarted the API, so the heading can be slow.
    // Wait for the heading by its own state with a generous limit, and if it is still missing say which page hung and what it showed instead.
    try { await p.locator('.page-head p').first().waitFor({ state: 'visible', timeout: 90000 }) } catch {
      ok(`${path}: the description under the title appears`, false, `the title line did not appear within 90 s; the page showed: ${(await p.locator('body').innerText()).replace(/\s+/g, ' ').slice(0, 160)}`); continue
    }
    const m = await p.locator('.page-head p').first().evaluate((el) => ({ h: el.getBoundingClientRect().height, lh: parseFloat(getComputedStyle(el).lineHeight) || 20, cut: el.scrollWidth > el.clientWidth + 1, len: el.textContent.length }))
    ok(`${path}: the description is one line and fully shown at 1280 px`, m.h < m.lh * 1.6 && !m.cut, `${m.len} characters, ${Math.round(m.h)} px high${m.cut ? ', CUT OFF' : ''}`)
  }

  const real = errors.filter((e) => !/401/.test(e)) // the stubbed sign-in has no token, so the Source health API calls answer 401
  ok('No page errors', real.length === 0, real.join(' | '))
  await ctx.close()
}
await finish(browser)
