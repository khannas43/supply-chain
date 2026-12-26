// Every rating says why, in words, and has a way to open the full explanation. Words only: a number shows only where the role already sees it
// (World Monitor, C-07, figures follow the licence-tier rule; our own scores show as they do today). A rating with a data gap reads "No rating: x of y ... have data".
// Dev suite (it reads the data module through the dev server).   APP_URL=http://127.0.0.1:5180 node why.mjs
import { APP, as, devPage, launch, reporter, resetStores, openSections } from './lib.mjs'

await resetStores()
const { ok, finish } = reporter()
const browser = await launch()
const { ctx, page: p, errors } = await devPage(browser)
const flat = async (loc) => (await (loc ?? p.locator('body')).innerText()).replace(/\s+/g, ' ')
const DECIMAL = /\d\.\d/ // a score such as 3.1; counts such as "8 of 10" and percentages are not decimals

// ===== A. the sentences, for every supplier =====
await p.goto(as('/suppliers', 'u-admin')); await p.waitForSelector('tbody tr')
const A = await p.evaluate(async () => {
  const m = await import('/src/prototype/data.ts'); const w = await import('/src/prototype/why.tsx')
  const per = m.SUPPLIERS.map((s) => ({ id: s.id, headline: m.headline(s), line: w.supplierWhy(s).line, dims: ['security', 'logistics', 'geo'].map((d) => w.dimWhy(s, d)) }))
  const ids = ['A', 'B', 'C', 'D', 'E', 'F']
  const r = m.compare(ids, m.DEFAULT_WEIGHTS, m.DEFAULT_REQUIREMENT, undefined, 'client')
  const over = r.ranked.map((a) => ({ id: a.supplier.id, rating: m.ratingOf(a.overall), line: w.overallWhy(a.dims, a.overall) }))
  return { per, over, noScore: w.overallWhy({ price: 2, security: null, logistics: 2, geo: 2 }, null) }
})
ok('A every supplier has a one-line reason, and no line carries a decimal score (words only)', A.per.length === 21 && A.per.every((x) => x.line.length > 20 && !DECIMAL.test(x.line) && x.dims.every((d) => d.length > 10 && !DECIMAL.test(d))), JSON.stringify(A.per.filter((x) => !x.line || DECIMAL.test(x.line)).slice(0, 2)))
ok('A a supplier below the data line reads "No rating: x of y metrics have data" (Fergana, Gobi Steppe, Siam Carbide, Rhein Specialty)', ['F', 'P', 'R', 'S'].every((id) => /^No rating: \d+ of \d+ metrics have data; at least 70% are needed\.$/.test(A.per.find((x) => x.id === id).line)), A.per.filter((x) => ['F', 'P', 'R', 'S'].includes(x.id)).map((x) => x.line).join(' | '))
ok('A an amber or red headline names the dimension that sets it and the metric that drives it ("... because ... is the worst dimension, driven by ...; n of m metrics have data.")', A.per.filter((x) => x.headline === 'amber' || x.headline === 'red').length >= 3 && A.per.filter((x) => x.headline === 'amber' || x.headline === 'red').every((x) => /^(Amber|Red) because .+ is the worst dimension, driven by .+; \d+ of \d+ metrics have data\.$/.test(x.line)), A.per.filter((x) => x.headline === 'amber' || x.headline === 'red').map((x) => x.line).slice(0, 2).join(' | '))
ok('A a green headline says all three risk dimensions are green', A.per.filter((x) => x.headline === 'green').length >= 1 && A.per.filter((x) => x.headline === 'green').every((x) => /^Green because all three risk dimensions are green; \d+ of \d+ metrics have data\.$/.test(x.line)))
ok('A the overall line names the rating, the weighted result against the green and red lines, and the weakest and strongest dimension', A.over.length === 5 && A.over.every((x) => /^(Green|Amber|Red): weighted result (below the green line|above the red line|between the green and red lines); weakest on [\w &]+, strongest on [\w &]+\.$/.test(x.line) && x.line.startsWith({ green: 'Green', amber: 'Amber', red: 'Red' }[x.rating])), A.over.map((x) => x.line).join(' | '))
ok('A without a score in every dimension the overall line says "No rating", not a colour', /^No rating:/.test(A.noScore), A.noScore)
await p.goto(as('/comparison', 'u-admin')); await p.waitForSelector('#data-basis'); await p.selectOption('#data-basis', 'delivered_only'); await p.waitForTimeout(300)
await p.goto(as('/suppliers', 'u-admin')); await p.waitForSelector('tbody tr')
{
  const del = await p.locator('tbody tr .why-line').allInnerTexts()
  ok('A on the delivered-data basis the counts follow the metrics that can have data (of 5, not of 9)', del.some((l) => /of 5 metrics have data/.test(l)) && !del.some((l) => /of 9 metrics/.test(l)), del.slice(3, 4).join(' | '))
  await p.goto(as('/comparison', 'u-admin')); await p.waitForSelector('#data-basis'); await p.selectOption('#data-basis', 'demonstration'); await p.waitForTimeout(300)
  await p.goto(as('/suppliers', 'u-admin')); await p.waitForSelector('tbody tr')
}

// ===== B. the Supplier dashboard =====
{
  // CHANGED (expected, not loosened): labels follow the data, 24 Dec. Scoped to the representative suppliers' table; Credibl producers have no headline reason.
  const rowsN = await p.locator('[data-testid="representative-suppliers"] tbody tr').count()
  const lines = await p.locator('[data-testid="representative-suppliers"] tbody tr .why-line').allInnerTexts()
  // CHANGED (expected, not loosened): the client reviewed the layout: the three dimension chips carry no reason line, only the headline does, so 1 line per row (was 4)
  ok(`B every one of the ${rowsN} rows has one reason, under its headline chip (${lines.length} lines), none with a decimal score`, (rowsN === 10 || rowsN === 21) && lines.length === rowsN && lines.every((l) => !DECIMAL.test(l) && l.trim().length > 10), `${rowsN} rows, ${lines.length} lines`)
  const cells = await p.evaluate(() => { const tr = document.querySelector('tbody tr'); return [...tr.querySelectorAll('td')].map((td) => td.querySelectorAll('.why-line').length) })
  ok('B the Supply security, Logistics and Geo & regulatory columns hold the chip only (no reason line in them); only the Headline column (right after the supplier name) has one', cells.slice(8, 11).every((n) => n === 0) && cells[2] === 1 && cells.reduce((a, b) => a + b, 0) === 1, cells.join())
  const geo = await p.evaluate(() => {
    const w = document.querySelector('.table-wrap'); const wr = w.getBoundingClientRect(); w.scrollLeft = 0
    const rows = [...document.querySelectorAll('tbody tr')].slice(0, 10)
    const bad = []
    for (const tr of rows) { const td = tr.querySelector('td.col-headline'); const l = td.querySelector('.why-line'); const r = td.getBoundingClientRect(); const lr = l.getBoundingClientRect()
      if (r.right > wr.right + 1 || r.left < wr.left || lr.right > wr.right + 1 || l.scrollWidth > l.clientWidth + 1) bad.push(tr.querySelector('td a')?.textContent) }
    const h = rows.map((tr) => Math.round(tr.getBoundingClientRect().height))
    return { bad, maxH: Math.max(...h), scrollable: w.scrollWidth > w.clientWidth }
  })
  ok('B at scroll position zero every Headline reason is fully inside the table area (not cut at the right edge)', geo.bad.length === 0, JSON.stringify(geo.bad))
  ok('B rows are compact (no taller than 130 px)', geo.maxH <= 130, `${geo.maxH}px`)
  await p.evaluate(() => { document.querySelector('.table-wrap').scrollLeft = 0 })
  const btn = p.getByTestId('why-btn-A')
  ok('B Ardenne has a "Why?" link', (await btn.count()) === 1)
  await btn.click(); await p.waitForSelector('[data-testid="why-panel-A"]')
  const t = await flat(p.getByTestId('why-panel-A'))
  ok('B the panel lists all four dimension drivers (price and total cost, supply security, logistics, geopolitical and regulatory risk)', /Price and total cost[^]{0,40}Driven by landed cost|Price and total cost[^]{0,40}No quote/.test(t) && /Supply security[^]{0,80}Driven by/.test(t) && /Logistics[^]{0,80}Driven by/.test(t) && /Geopolitical and regulatory risk[^]{0,80}Driven by/.test(t), t.slice(0, 500))
  ok('B the panel has no "Rows per page" control or paging (its tables have 10 rows or fewer)', (await p.getByTestId('why-panel-A').locator('.pager').count()) === 0 && !/Rows per page/.test(t))
  ok('B the panel gives the line, the rules (green below 2.5, red above 3.5, 70%), the three dimensions and the metrics behind them', /^(Green|Amber|Red) because|^No rating:/.test(t) && /green below 2\.5, red above 3\.5/.test(t) && /at least 70% of metrics/.test(t) && /Supply security/.test(t) && /Logistics/.test(t) && /Geopolitical and regulatory risk/.test(t) && /Metrics behind it/i.test(t) && /Producer capacity and mine life/.test(t), t.slice(0, 200))
  // CHANGED (expected, not loosened): Credibl: bands only, 23 Dec. An admin sees the rating word for World Monitor metrics, not the score.
  ok('B for an admin (delivery team) the World Monitor metric rows show ratings, no scores', /Origin concentration[^]{0,40}(Green|Amber|Red)/.test(t) && !/Origin concentration[^]{0,60}\d\.\d/.test(t), t.slice(0, 600))
  await p.keyboard.press('Escape'); await p.waitForTimeout(150)
  ok('B Escape closes the panel', (await p.getByTestId('why-panel-A').count()) === 0)
}

// ===== C. the same panel for a client-facing role shows ratings only for World Monitor metrics =====
await p.goto(as('/suppliers', 'u-analyst-a')); await p.waitForSelector('tbody tr')
{
  await p.getByTestId('why-btn-A').click(); await p.waitForSelector('[data-testid="why-panel-A"]')
  const t = await flat(p.getByTestId('why-panel-A'))
  ok('C for a Risk Analyst the Origin concentration row (C-07) reads "Rating only for your role", with no number', /Origin concentration[^]{0,80}Rating only for your role/.test(t) && !/Origin concentration[^]{0,60}\d\.\d/.test(t), t.slice(t.indexOf('Metrics behind it')).slice(0, 300))
  ok('C the same panel still shows the dimension ratings in words and a non-C-07 metric (Producer capacity and mine life) with its score', /Producer capacity and mine life[^]{0,60}\d\.\d/.test(t) && /Supply security[^]{0,10}(Green|Amber|Red)/.test(t))
  await p.keyboard.press('Escape')
}

// ===== D. the Supplier profile =====
await p.goto(as('/suppliers/B', 'u-analyst-a')); await p.waitForSelector('.page-head')
{
  const line = await p.getByTestId('why-profile-headline').innerText()
  ok('D the profile header gives the reason beside the headline chip', /^(Green|Amber|Red) because|^No rating:/.test(line) && !DECIMAL.test(line), line)
  ok('D each of the three dimension tiles has its own reason line', (await p.locator('.tile .why-line').count()) === 3)
  await p.getByTestId('why-btn-B').click(); await p.waitForSelector('[data-testid="why-panel-B"]')
  ok('D the "Why?" link opens the full explanation', /Metrics behind it/i.test(await flat(p.getByTestId('why-panel-B'))))
  await p.keyboard.press('Escape')
}

// ===== E. the Comparison: the overall chip, and no second "Insufficient data" chip on a supplier that is not scored =====
await p.goto(as('/comparison', 'u-analyst-a')); await p.waitForSelector('table.rank tbody tr')
{
  const lines = await p.locator('table.rank tbody tr:not(.unranked) .why-line').allInnerTexts()
  ok('E every ranked row has the overall reason under its chip (5), in words', lines.length === 5 && lines.every((l) => /^(Green|Amber|Red): weighted result/.test(l) && !DECIMAL.test(l)), lines.join(' | '))
  await p.getByTestId('why-btn-A').click(); await p.waitForSelector('[data-testid="why-panel-A"]')
  const t = await flat(p.getByTestId('why-panel-A'))
  ok('E the panel lists the four dimensions with their weights (30, 30, 15, 25) and the data share', /Price and total cost 30%/.test(t) && /Supply security 30%/.test(t) && /Logistics 15%/.test(t) && /Geopolitical and regulatory risk 25%/.test(t) && /\d+% of applicable metrics have data/.test(t), t.slice(0, 300))
  await p.keyboard.press('Escape')
  const f = await flat(p.getByTestId('cmp-row-F'))
  ok('E Fergana (not scored) shows "Not scored: missing data" once, and no second "Insufficient data" chip', (f.match(/Not scored: missing data/g) ?? []).length === 1 && !/Insufficient data/.test(f), f.slice(0, 220))
  ok('E its row says why in words: the share of metrics with data and what is missing', /56% of applicable metrics have data/.test(f) && /Missing:/.test(f))
}

// ===== F. the Market overview: a country says what drives its rating, or "No rating: x of y indicators have data" =====
await p.goto(as('/market', 'u-analyst-a')); await openSections(p); await p.waitForSelector('[data-testid^="risk-"]')
{
  const kr = (await flat(p.getByTestId('risk-KR')))
  ok('F South Korea reads "No rating: 1 of 4 indicators have data."', /No rating: 1 of 4 indicators have data\./.test(kr), kr)
  const lines = await p.locator('[data-testid^="risk-"] .why-line').allInnerTexts()
  ok(`F every rated country row has a reason line (${lines.length}), in words`, lines.length >= 5 && lines.every((l) => (/^(Green|Amber|Red), driven by .+; \d+ of \d+ indicators have data\.$/.test(l) || /^No rating: \d+ of \d+ indicators have data\.$/.test(l)) && !DECIMAL.test(l)), lines.slice(0, 3).join(' | '))
  const code = await p.locator('[data-testid^="why-btn-country-"]').first().getAttribute('data-testid')
  await p.locator('[data-testid^="why-btn-country-"]').first().click(); await p.waitForSelector('[data-testid^="why-panel-country-"]')
  const t = await flat(p.locator('[data-testid^="why-panel-country-"]').first())
  ok(`F the "Why?" panel (${code}) lists each indicator with its rating in words and no number for this role`, /Indicator/.test(t) && /Supply share/.test(t) && !DECIMAL.test(t.replace(/green below 2\.5, red above 3\.5/, '')) && /Rating only for your role|Not reported|Not available/.test(t), t.slice(0, 400))
  await p.keyboard.press('Escape')
}

// ===== G. the Decision pack =====
await p.goto(as('/decision', 'u-analyst-a')); await p.waitForSelector('#rec')
{
  await p.selectOption('#rec', 'A'); await p.fill('#why', 'Lowest overall score.'); await p.waitForTimeout(300)
  const lines = await p.locator('.pack .why-line').allInnerTexts()
  ok('G the pack preview gives the overall reason under each ranked supplier\'s chip (5), in words', lines.length === 5 && lines.every((l) => /^(Green|Amber|Red): weighted result/.test(l) && !DECIMAL.test(l)), lines.join(' | '))
}

// ===== H. helpers for Stress test, Risk event, Taxonomy (imported the same way as section A) =====
await p.goto(as('/suppliers', 'u-admin')); await p.waitForSelector('tbody tr')
const H = await p.evaluate(async () => {
  const m = await import('/src/prototype/data.ts'); const w = await import('/src/prototype/why.tsx')
  const ids = ['A', 'B', 'C', 'D', 'E']
  const base = m.compare(ids, m.DEFAULT_WEIGHTS, m.DEFAULT_REQUIREMENT, undefined, 'client')
  const stress = m.compare(ids, m.DEFAULT_WEIGHTS, m.DEFAULT_REQUIREMENT, m.DEFAULT_SCENARIO, 'client')
  const stressLines = stress.ranked.map((a) => {
    const b = base.ranked.find((x) => x.supplier.id === a.supplier.id)
    return { id: a.supplier.id, dep: m.CHINA_DEP[a.supplier.id] ?? 0, line: w.stressWhy(a.supplier, b, a, m.DEFAULT_SCENARIO) }
  })
  return {
    stressLines,
    noChangeC: w.stressWhy(m.SUPPLIER_BY_ID.C, base.ranked.find((x) => x.supplier.id === 'C'), stress.ranked.find((x) => x.supplier.id === 'C'), m.DEFAULT_SCENARIO),
    noChangeE: w.stressWhy(m.SUPPLIER_BY_ID.E, base.ranked.find((x) => x.supplier.id === 'E'), stress.ranked.find((x) => x.supplier.id === 'E'), m.DEFAULT_SCENARIO),
    indUnknown: w.indicatorWhy(null, 'sec_conc'),
    indNone: w.indicatorWhy(null, ''),
    indGreen: w.indicatorWhy(2.0, 'sec_cap'),
    indAmber: w.indicatorWhy(3.0, 'sec_cap'),
    indRed: w.indicatorWhy(4.0, 'sec_cap'),
    roll: w.rollupWhy(3.0, ['red', 'amber', 'green', 'unknown']),
    rollNone: w.rollupWhy(null, ['unknown', 'unknown']),
    rescoreMat: w.rescoreWhy({ material: true, original: { rating: 'green' }, rescored: { rating: 'amber' }, crossed: ['rating band changed from green to amber'] }),
    rescoreNot: w.rescoreWhy({ material: false, original: { rating: 'amber' }, rescored: { rating: 'amber' }, crossed: [] }),
    rescoreMove: w.rescoreWhy({ material: true, original: { rating: 'amber' }, rescored: { rating: 'amber' }, crossed: ['overall moved by at least 0.5'] }),
    missingCountry: w.countryWhy([{ label: 'Supply share', band: null }], null, 1, 4),
  }
})
ok('H stressWhy for a supplier the scenario does not touch (C, E) is "No change: not exposed to the scenario."', H.noChangeC === 'No change: not exposed to the scenario.' && H.noChangeE === 'No change: not exposed to the scenario.', `${H.noChangeC} | ${H.noChangeE}`)
ok('H every ranked supplier has a non-empty stressWhy, and no line carries a decimal score', H.stressLines.length === 5 && H.stressLines.every((x) => x.line.trim().length > 10 && !DECIMAL.test(x.line)), H.stressLines.map((x) => x.line).join(' | '))
ok('H a supplier the scenario does touch names a moved dimension or a band change, not "No change"', H.stressLines.filter((x) => x.dep > 0).every((x) => !/^No change:/.test(x.line) && /(moved|rating band changed)/.test(x.line)), H.stressLines.filter((x) => x.dep > 0).map((x) => x.line).join(' | '))
ok('H indicatorWhy for a missing figure is a reason, never 0', /^No rating:/.test(H.indUnknown) && !/\b0\b/.test(H.indUnknown), H.indUnknown)
ok('H indicatorWhy with no scored metric says so, never 0', /^No rating:/.test(H.indNone) && /no scored metric/.test(H.indNone) && !/\b0\b/.test(H.indNone), H.indNone)
ok('H indicatorWhy names the band against the green and red lines, with no score', /^Green:/.test(H.indGreen) && /below the green line/.test(H.indGreen) && /^Amber:/.test(H.indAmber) && /between the green and red lines/.test(H.indAmber) && /^Red:/.test(H.indRed) && /above the red line/.test(H.indRed) && ![H.indGreen, H.indAmber, H.indRed].some((l) => DECIMAL.test(l)), `${H.indGreen} | ${H.indAmber} | ${H.indRed}`)
ok('H rollupWhy uses counts of red, amber, green and unknown, with no score', /1 red, 1 amber, 1 green, 1 unknown/.test(H.roll) && !DECIMAL.test(H.roll) && /^No rating:/.test(H.rollNone) && !/\b0\b/.test(H.rollNone.replace(/\d+ of \d+/, '')), `${H.roll} | ${H.rollNone}`)
ok('H rescoreWhy says whether the material-change rule fired, with no decimal', /^Material change:/.test(H.rescoreMat) && /rating band changed from Green to Amber/.test(H.rescoreMat) && /^Not material:/.test(H.rescoreNot) && /^Material change:/.test(H.rescoreMove) && ![H.rescoreMat, H.rescoreNot, H.rescoreMove].some((l) => DECIMAL.test(l)), `${H.rescoreMat} | ${H.rescoreNot} | ${H.rescoreMove}`)
ok('H a missing country figure is "No rating: x of y indicators have data", never 0', H.missingCountry === 'No rating: 1 of 4 indicators have data.' && !/\b0\b/.test(H.missingCountry.replace(/\d+ of \d+/, '')), H.missingCountry)

// ===== I. Stress test: every scenario rating has a reason; untouched suppliers say "No change" =====
await p.goto(as('/stress', 'u-analyst-a')); await p.waitForSelector('text=Baseline and scenario ranking')
{
  const rows = await p.locator('section:has(h2:text("Baseline and scenario ranking")) tbody tr').evaluateAll((trs) => trs.map((tr) => {
    const name = tr.querySelector('td a')?.textContent ?? ''
    const lines = [...tr.querySelectorAll('.why-line')].map((el) => el.textContent ?? '')
    return { name, lines }
  }))
  ok(`I every Stress test scenario rating has a non-empty reason (${rows.length} rows)`, rows.length >= 4 && rows.every((r) => r.lines.length >= 1 && r.lines.every((l) => l.trim().length > 10)), JSON.stringify(rows.map((r) => ({ name: r.name, n: r.lines.length }))))
  ok('I no Stress test reason shows a score to an analyst', rows.every((r) => r.lines.every((l) => !DECIMAL.test(l))), rows.flatMap((r) => r.lines).join(' | '))
  const untouched = rows.filter((r) => /Costa Alta|Eyre Basin/.test(r.name))
  ok('I Stress test says "No change" for a supplier the scenario does not touch (Costa Alta or Eyre Basin)', untouched.length >= 1 && untouched.every((r) => r.lines.some((l) => /No change: not exposed to the scenario/.test(l))), untouched.map((r) => `${r.name}: ${r.lines.join(' / ')}`).join(' | '))
}

// ===== J. Risk event: dimension ratings and the re-score against the frozen decision =====
await p.goto(as('/comparison', 'u-analyst-a')); await p.waitForSelector('#cmp-save')
await p.fill('#cmp-save', `Reasons check ${Date.now()}`); await p.getByRole('button', { name: 'Save comparison' }).click(); await p.waitForTimeout(300)
await p.goto(as('/risk-event', 'u-analyst-a')); await p.waitForSelector('#ev-sup')
await p.selectOption('#ev-sup', 'B'); await p.waitForTimeout(200)
await p.getByRole('button', { name: 'Run simulated event' }).click(); await p.waitForSelector('[data-testid="rescore-new"]')
{
  const orig = await p.locator('[data-testid="rescore-original"] .why-line').allInnerTexts()
  const neu = await p.locator('[data-testid="rescore-new"] .why-line').allInnerTexts()
  const all = await p.locator('[data-testid="rescore"] .why-line').allInnerTexts()
  ok('J each overall chip and each of the four dimension ratings on the original and new tiles has a non-empty reason', orig.length >= 5 && neu.length >= 5 && orig.every((l) => l.trim().length > 10) && neu.every((l) => l.trim().length > 10), `orig ${orig.length}, new ${neu.length}`)
  ok('J the re-score says whether the material-change rule fired', all.some((l) => /^(Material change|Not material):/.test(l)), all.join(' | '))
  ok('J no Risk event reason shows a score to an analyst', all.every((l) => !DECIMAL.test(l)), all.filter((l) => DECIMAL.test(l)).join(' | '))
  ok('J the new-score tile itself carries no decimal (pilot.mjs number rule)', !DECIMAL.test(await flat(p.locator('[data-testid="rescore-new"]').first())), await flat(p.locator('[data-testid="rescore-new"]').first()))
}
await p.goto(as('/risk-event', 'u-manager')); await p.waitForSelector('[data-testid="rescore-new"]')
{
  const tiles = `${await flat(p.locator('[data-testid="rescore-original"]').first())} ${await flat(p.locator('[data-testid="rescore-new"]').first())}`
  ok('J the manager sees the re-score tiles as ratings only (no decimal on either tile)', !DECIMAL.test(tiles), tiles.slice(0, 300))
}

// ===== K. Taxonomy roll-up: indicator, Level 2 and Level 1 ratings =====
await p.goto(as('/taxonomy', 'u-analyst-a')); await p.waitForSelector('.page-head h1')
{
  const src = await p.locator('[data-testid^="tax-no-source-"]').allInnerTexts()
  ok('K a no-source taxonomy code reads No source in the Source column', src.length >= 4 && src.every((t) => t.trim() === 'No source'), src.join('|'))
}
await p.getByRole('tab', { name: 'Roll-up example' }).click(); await p.waitForSelector('#ru-sup')
{
  const cells = await p.locator('section:has(h2:text("How a supplier\'s scores roll up")) tbody tr').evaluateAll((trs) => trs.map((tr) => {
    const tds = [...tr.querySelectorAll('td')]
    return tds.slice(3, 6).map((td) => ({ rating: !!(td.querySelector('.rag, .badge')), line: td.querySelector('.why-line')?.textContent ?? '' }))
  }))
  const flatCells = cells.flat()
  ok(`K every Taxonomy indicator, Level 2 and Level 1 rating has a non-empty reason (${flatCells.length} cells)`, flatCells.length >= 9 && flatCells.every((c) => c.rating && c.line.trim().length > 10), JSON.stringify(flatCells.filter((c) => !c.line).slice(0, 3)))
  ok('K no Taxonomy reason shows a score to an analyst', flatCells.every((c) => !DECIMAL.test(c.line)), flatCells.filter((c) => DECIMAL.test(c.line)).map((c) => c.line).slice(0, 3).join(' | '))
  ok('K a Level 2 or Level 1 reason uses counts of red, amber, green or unknown', flatCells.some((c) => /\d+ red, \d+ amber, \d+ green, \d+ unknown/.test(c.line)), flatCells.map((c) => c.line).slice(0, 4).join(' | '))
  await p.selectOption('#ru-sup', 'F'); await p.waitForTimeout(300)
  const unknown = await p.locator('section:has(h2:text("How a supplier\'s scores roll up")) tbody tr').evaluateAll((trs) => trs.flatMap((tr) => [...tr.querySelectorAll('td')].slice(3, 6).filter((td) => /Unknown/.test(td.textContent ?? '')).map((td) => td.querySelector('.why-line')?.textContent ?? '')))
  ok('K an unknown Taxonomy rating has a reason and is never explained as 0', unknown.length >= 1 && unknown.every((l) => /^No rating:/.test(l) && !/\b0\b/.test(l.replace(/\d+ of \d+/, ''))), unknown.slice(0, 4).join(' | '))
  await p.selectOption('#ru-sup', 'A')
  const noSrc = await p.locator('section:has(h2:text("How a supplier\'s scores roll up")) tbody tr').evaluateAll((trs) => trs.filter((tr) => /Route and chokepoint|Export-control|Tariff exposure|Site hazard/.test(tr.textContent ?? '')).map((tr) => {
    const td = tr.querySelectorAll('td')[3]
    return { hasRag: !!td?.querySelector('.rag'), text: (td?.textContent ?? '').replace(/\s+/g, ' ') }
  }))
  ok('K a no-source indicator shows No source, not a rating', noSrc.length >= 4 && noSrc.every((c) => /No source/.test(c.text) && /No source in the MVP/.test(c.text) && !c.hasRag), JSON.stringify(noSrc))
}

// ===== L. Network panel ratings and graph chips =====
await p.goto(as('/network', 'u-analyst-a')); await p.waitForSelector('.react-flow__node')
{
  await p.locator('.gnode[data-kind="supplier"]').first().click(); await p.waitForSelector('[data-testid="panel-rating"]')
  const panel = await flat(p.getByTestId('panel-rating'))
  const line = (await p.locator('[data-testid="panel-rating"] .why-line').count()) ? await p.locator('[data-testid="panel-rating"] .why-line').innerText() : ''
  ok('L the supplier panel country rating has a non-empty reason', line.trim().length > 10 && /(Green|Amber|Red|No rating)/.test(line), `${panel} | ${line}`)
  ok('L the supplier panel reason shows no C-07 number to an analyst', !DECIMAL.test(line) && !DECIMAL.test(panel.replace(/\d+ of \d+ indicators.*/, '')), `${panel} | ${line}`)
  ok('L the supplier panel has no new headline rating (country rating only)', (await p.locator('[data-testid="network-detail"] .rag').count()) === 1)
  await p.locator('.gnode[data-kind="country"]').first().click(); await p.waitForSelector('[data-testid="panel-rating"]')
  const cLine = (await p.locator('[data-testid="panel-rating"] .why-line').count()) ? await p.locator('[data-testid="panel-rating"] .why-line').innerText() : ''
  const cPanel = await flat(p.getByTestId('panel-rating'))
  ok('L the country panel rating has a non-empty reason, or keeps "No C-07 sample for this country"', (/No C-07 sample for this country/.test(cPanel) && !/\d\.\d/.test(cPanel)) || (cLine.trim().length > 10 && !DECIMAL.test(cLine)), `${cPanel} | ${cLine}`)
  const chips = await p.locator('[data-testid="country-chip"]').evaluateAll((els) => els.map((el) => {
    const box = el.closest('.gnode')
    return { inner: (el.textContent ?? '').trim(), title: el.getAttribute('title') ?? '', aria: box?.getAttribute('aria-label') ?? '' }
  }))
  ok(`L every graph chip keeps its visible text and carries the reason as title and in the box aria-label (${chips.length})`, chips.length >= 1 && chips.every((c) => /^[A-Z]{2} · (Green|Amber|Red|No rating|Insufficient data)$/.test(c.inner) && c.title.trim().length > 10 && c.aria.includes(c.title) && !DECIMAL.test(c.title)), JSON.stringify(chips.slice(0, 2)))
}

ok('Z no console error on any screen of the rating-reasons suite', errors.length === 0, errors.slice(0, 3).join(' | '))
await ctx.close()
await finish(browser)
