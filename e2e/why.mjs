// Every rating says why, in words, and has a way to open the full explanation. Words only: a number shows only where the role already sees it
// (World Monitor, C-07, figures follow the licence-tier rule; our own scores show as they do today). A rating with a data gap reads "No rating: x of y ... have data".
// Dev suite (it reads the data module through the dev server).   APP_URL=http://127.0.0.1:5180 node why.mjs
import { APP, as, devPage, launch, reporter, resetStores } from './lib.mjs'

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
  const rowsN = await p.locator('tbody tr').count()
  const lines = await p.locator('tbody tr .why-line').allInnerTexts()
  // CHANGED (expected, not loosened): the client reviewed the layout: the three dimension chips carry no reason line, only the headline does, so 1 line per row (was 4)
  ok(`B every one of the ${rowsN} rows has one reason, under its headline chip (${lines.length} lines), none with a decimal score`, (rowsN === 10 || rowsN === 21) && lines.length === rowsN && lines.every((l) => !DECIMAL.test(l) && l.trim().length > 10), `${rowsN} rows, ${lines.length} lines`)
  const cells = await p.evaluate(() => { const tr = document.querySelector('tbody tr'); return [...tr.querySelectorAll('td')].map((td) => td.querySelectorAll('.why-line').length) })
  ok('B the Supply security, Logistics and Geo & regulatory columns hold the chip only (no reason line in them); only the Headline column has one', cells.slice(7, 10).every((n) => n === 0) && cells[10] === 1, cells.join())
  const geo = await p.evaluate(() => {
    const w = document.querySelector('.table-wrap'); const wr = w.getBoundingClientRect(); w.scrollLeft = 0
    const rows = [...document.querySelectorAll('tbody tr')].slice(0, 10)
    const bad = []
    for (const tr of rows) { const td = tr.querySelector('td.sticky-r2'); const l = td.querySelector('.why-line'); const r = td.getBoundingClientRect(); const lr = l.getBoundingClientRect()
      if (r.right > wr.right + 1 || r.left < wr.left || lr.right > wr.right + 1 || l.scrollWidth > l.clientWidth + 1) bad.push(tr.querySelector('td a')?.textContent) }
    const h = rows.map((tr) => Math.round(tr.getBoundingClientRect().height))
    return { bad, maxH: Math.max(...h), scrollable: w.scrollWidth > w.clientWidth }
  })
  ok('B at scroll position zero every Headline reason is fully inside the table area (not cut at the right edge)', geo.bad.length === 0, JSON.stringify(geo.bad))
  ok('B rows are compact (no taller than 130 px)', geo.maxH <= 130, `${geo.maxH}px`)
  await p.evaluate(() => { document.querySelector('.table-wrap').scrollLeft = 9999 }); await p.waitForTimeout(150)
  const geo2 = await p.evaluate(() => { const w = document.querySelector('.table-wrap'); const wr = w.getBoundingClientRect(); return [...document.querySelectorAll('tbody tr')].slice(0, 10).filter((tr) => { const r = tr.querySelector('td.sticky-r2').getBoundingClientRect(); return r.right > wr.right + 1 || r.left < wr.left }).length })
  ok('B scrolled fully to the right the Headline and Data columns are still in view for every row', geo2 === 0, String(geo2))
  await p.evaluate(() => { document.querySelector('.table-wrap').scrollLeft = 0 })
  const btn = p.getByTestId('why-btn-A')
  ok('B Ardenne has a "Why?" link', (await btn.count()) === 1)
  await btn.click(); await p.waitForSelector('[data-testid="why-panel-A"]')
  const t = await flat(p.getByTestId('why-panel-A'))
  ok('B the panel lists all four dimension drivers (price and total cost, supply security, logistics, geopolitical and regulatory risk)', /Price and total cost[^]{0,40}Driven by landed cost|Price and total cost[^]{0,40}No quote/.test(t) && /Supply security[^]{0,80}Driven by/.test(t) && /Logistics[^]{0,80}Driven by/.test(t) && /Geopolitical and regulatory risk[^]{0,80}Driven by/.test(t), t.slice(0, 500))
  ok('B the panel has no "Rows per page" control or paging (its tables have 10 rows or fewer)', (await p.getByTestId('why-panel-A').locator('.pager').count()) === 0 && !/Rows per page/.test(t))
  ok('B the panel gives the line, the rules (green below 2.5, red above 3.5, 70%), the three dimensions and the metrics behind them', /^(Green|Amber|Red) because|^No rating:/.test(t) && /green below 2\.5, red above 3\.5/.test(t) && /at least 70% of metrics/.test(t) && /Supply security/.test(t) && /Logistics/.test(t) && /Geopolitical and regulatory risk/.test(t) && /Metrics behind it/i.test(t) && /Producer capacity and mine life/.test(t), t.slice(0, 200))
  ok('B for an admin (delivery team) the World Monitor metric rows show their scores', /Origin concentration[^]{0,80}\d\.\d/.test(t), t.slice(0, 600))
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
await p.goto(as('/market', 'u-analyst-a')); await p.waitForSelector('[data-testid^="risk-"]')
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

ok('Z no console error on any screen of the rating-reasons suite', errors.length === 0, errors.slice(0, 3).join(' | '))
await ctx.close()
await finish(browser)
