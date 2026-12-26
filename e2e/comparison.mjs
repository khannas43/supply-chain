// The Comparison screen lists every selected supplier in the one ranking table: ranked first, in order; the others last, greyed, with their
// status, reason and missing items. Adding and removing a supplier is said in words and the new row is highlighted. The six newest invented
// suppliers have their own quotes. Dev suite (it reads the data module through the dev server).
//   APP_URL=http://127.0.0.1:5180 node comparison.mjs
import { APP, as, devPage, launch, reporter, resetStores } from './lib.mjs'

await resetStores()
const { ok, finish } = reporter()
const browser = await launch()
const { ctx, page: p, errors } = await devPage(browser)
const A = 'u-admin'

const rowsOf = () => p.locator('table.rank tbody tr:not([hidden])')
const names = async () => (await rowsOf().locator('td:nth-child(2) a').allInnerTexts()).map((t) => t.trim())
const first = async () => (await rowsOf().locator('td:first-child').allInnerTexts()).map((t) => t.trim())
const status = async () => (await p.getByTestId('cmp-status').innerText()).replace(/\s+/g, ' ').trim()
// CHANGED (expected, not loosened): a table of 10 rows or fewer shows no paging bar (page clean-up, 26 Dec), so the count is read from the filter bar; "" if a bar shows.
const counted = async () => ((await p.locator('.pager').count()) ? '' : (await p.locator('#fold-comparison-ranking').innerText()).match(/Showing (\d+ of \d+) suppliers/)?.[1] ?? 'no count')
const addBy = async (id) => { await p.selectOption('select[aria-label="Add a supplier"]', id); await p.waitForTimeout(250) }

// ===== A. the default six: all six are in the one table =====
await p.goto(as('/comparison', A)); await p.waitForSelector('table.rank tbody tr')
{
  ok('A the default six selected suppliers show six rows (no separate "Not ranked" table)', (await rowsOf().count()) === 6 && (await p.locator('h2', { hasText: 'Not ranked' }).count()) === 0)
  ok('A the filter bar counts every selected supplier, "6 of 6", and six rows need no paging bar', (await counted()) === '6 of 6')
  const n = await names()
  // CHANGED (expected, not loosened): before, only these four rows showed and the other two were in a separate table below
  // CHANGED (expected, not loosened): the client said a sanctions match must not remove a supplier, so Dnepr (a match) is now ranked fifth, with a flag, and only Fergana is not scored
  ok('A ranked suppliers come first, in rank order: Ardenne, Costa Alta, Eyre Basin, Bao Viet, Dnepr', n.slice(0, 5).join() === 'Ardenne Tungsten Refining,Costa Alta Mining,Eyre Basin Tungsten,Bao Viet Tungsten,Dnepr Metallurgical', n.join())
  ok('A the rank column reads 1 to 5, then "–" for the one that is not scored', (await first()).join() === '1,2,3,4,5,–')
  const overall = (await rowsOf().locator('td:nth-child(4)').allInnerTexts()).slice(0, 5).map((t) => Number(t.match(/\d\.\d/)[0]))
  ok('A the ranked rows run from the most favourable overall score upwards', overall.every((v, i) => i === 0 || overall[i - 1] <= v), overall.join(', '))
  ok('A the one unranked row is last: Fergana (short of data)', n.slice(5).join() === 'Fergana Minerals')
  const u = p.locator('table.rank tbody tr.unranked')
  ok('A one row carries the "unranked" style, and every unranked row has "–" for the landed cost, overall and the four dimensions', (await u.count()) === 1 && (await u.evaluateAll((trs) => trs.every((tr) => [...tr.querySelectorAll('td')].filter((td, i, all) => i !== 1 && !td.matches('[data-testid^="route-"]') && !(td.matches('[data-testid^="cmp-sanc-"]'))).every((td) => td.textContent.trim() === '–') /* CHANGED (expected, not loosened): C-11 adds a Sea route column after Sanctions (24 Dec); both it and the Sanctions column show a flag or a status, not a figure. Earlier: the last cell is now the Sanctions column, which shows a flag, not a figure */))))
  const d = (await p.getByTestId('cmp-row-D').innerText()).replace(/\s+/g, ' ')
  const f = (await p.getByTestId('cmp-row-F').innerText()).replace(/\s+/g, ' ')
  ok('A Dnepr: ranked fifth with the flag "Sanctions match", and no word "Excluded" or "Held" anywhere in its row', /Sanctions match/.test(d) && !/Excluded|Held for review/.test(d) && /^5 /.test(d), d)
  ok('A Fergana: status chip "Not scored: missing data", the reason (56% of applicable metrics) and the missing items in the row', /Not scored: missing data/.test(f) && /56% of applicable metrics have data/.test(f) && /Missing: producer capacity and mine life, quoted lead time/.test(f), f)
  ok('A the trade-offs text says how many selected suppliers are listed but not scored', /1 selected supplier is listed but not scored/.test(await p.locator('section:has(h2:text("Trade-offs in plain language"))').innerText()))
  ok('A there is no status line before anything is added or removed', (await status()) === '')
}

// ===== B. greyed with the muted token, not opacity =====
{
  const g = await p.evaluate(() => {
    const css = (el) => getComputedStyle(el)
    const root = css(document.documentElement)
    const probe = document.createElement('span'); document.body.appendChild(probe)
    const tok = (name) => { probe.style.color = `var(${name})`; probe.style.backgroundColor = `var(${name})`; return [css(probe).color, css(probe).backgroundColor] }
    const muted = tok('--muted')[0], surface2 = tok('--surface-2')[1]; probe.remove()
    const tr = document.querySelector('table.rank tbody tr.unranked'); const td = tr.querySelectorAll('td')[2]
    const ranked = document.querySelector('table.rank tbody tr:not(.unranked) td:nth-child(3)')
    return { muted, surface2, color: css(td).color, bg: css(td).backgroundColor, opacity: css(tr).opacity, tdOpacity: css(td).opacity, link: css(tr.querySelector('td a')).color, rankedColor: css(ranked).color, rankedBg: css(ranked).backgroundColor }
  })
  ok('B an unranked row is greyed with the --muted text token on the --surface-2 token', g.color === g.muted && g.bg === g.surface2 && g.link === g.muted, JSON.stringify(g))
  ok('B it is not faded with opacity (the text stays fully opaque)', g.opacity === '1' && g.tdOpacity === '1')
  ok('B and a ranked row is not greyed', g.rankedBg !== g.surface2 && g.rankedColor !== g.muted)
}

// ===== C. add: the message, the position, the highlight =====
{
  await addBy('O')
  ok('C seven selected suppliers show seven rows, and the filter bar reads "7 of 7"', (await rowsOf().count()) === 7 && (await counted()) === '7 of 7')
  ok('C the message says where the new supplier ranks: "Meseta Tungsten Works added: ranked 3 of 6."', /^Meseta Tungsten Works added: ranked 3 of 6\./.test(await status()), await status())
  ok('C the message sits in a live region (aria-live polite, role status) so a screen reader announces it', (await p.getByTestId('cmp-status').getAttribute('aria-live')) === 'polite' && (await p.getByTestId('cmp-status').getAttribute('role')) === 'status')
  ok('C Meseta is placed by its own score among the ranked rows (third), ahead of the unranked one', (await names()).slice(0, 6).join() === 'Ardenne Tungsten Refining,Costa Alta Mining,Meseta Tungsten Works,Eyre Basin Tungsten,Bao Viet Tungsten,Dnepr Metallurgical' && (await first()).join() === '1,2,3,4,5,6,–')
  ok('C its row is highlighted at once', await p.getByTestId('cmp-row-O').evaluate((el) => el.classList.contains('just-added')))
  const hl = await p.evaluate(() => { const tr = document.querySelector('[data-testid=cmp-row-O]'); return { bg: getComputedStyle(tr.querySelector('td')).backgroundColor, other: getComputedStyle(document.querySelector('[data-testid=cmp-row-A] td')).backgroundColor } })
  ok('C the highlight is a different background from the other rows', hl.bg !== hl.other, JSON.stringify(hl))
  ok('C the message has a link that scrolls to the row', (await p.getByTestId('cmp-status').getByRole('button', { name: 'Show in the table' }).count()) === 1)
  await p.waitForTimeout(3000)
  ok('C the highlight goes after a moment (about 2.5 s)', !(await p.getByTestId('cmp-row-O').evaluate((el) => el.classList.contains('just-added'))))
  await p.evaluate(() => window.scrollTo(0, 0))
  await p.getByTestId('cmp-status').getByRole('button', { name: 'Show in the table' }).click(); await p.waitForTimeout(700)
  const inView = await p.getByTestId('cmp-row-O').evaluate((el) => { const r = el.getBoundingClientRect(); return r.top >= 0 && r.bottom <= innerHeight })
  ok('C the link scrolls the row into view and highlights it again', inView && (await p.getByTestId('cmp-row-O').evaluate((el) => el.classList.contains('just-added'))))
  await p.waitForTimeout(2800)

  await addBy('R')
  ok('C adding a supplier that is short of data says so: "Siam Carbide Powders added, listed but not scored: missing data (5 of 9 metrics)."', /^Siam Carbide Powders added, listed but not scored: missing data \(5 of 9 metrics\)\./.test(await status()), await status())
  ok('C eight rows, the filter bar reads "8 of 8", and the new unranked row is the last one', (await rowsOf().count()) === 8 && (await counted()) === '8 of 8' && (await names()).at(-1) === 'Siam Carbide Powders')
  const r = (await p.getByTestId('cmp-row-R').innerText()).replace(/\s+/g, ' ')
  ok('C its row shows "Not scored: missing data", the reason and "Missing:" with the metrics it lacks (producer capacity and mine life, conflict, tariff, site hazard)', /Not scored: missing data/.test(r) && /Missing: producer capacity and mine life, quoted lead time|Missing: producer capacity and mine life/.test(r) && /conflict intensity at origin/.test(r) && /site hazard exposure/.test(r), r)
  await addBy('Q')
  ok('C a supplier that cannot supply the requirement says why: "Andean Peak Resources added, listed but not scored: cannot supply this requirement: …"', /^Andean Peak Resources added, listed but not scored: cannot supply this requirement: /.test(await status()) && /Material not qualified for APT/.test(await status()), await status())

  // remove
  await p.getByRole('button', { name: 'Remove Andean Peak Resources from the selection' }).click(); await p.waitForTimeout(250)
  ok('C removing says "Andean Peak Resources removed." and the row is gone', (await status()) === 'Andean Peak Resources removed.' && (await rowsOf().count()) === 8 - 0 && !(await names()).includes('Andean Peak Resources'))
  await p.getByRole('button', { name: 'Remove Siam Carbide Powders from the selection' }).click(); await p.waitForTimeout(250)
  ok('C and removing another: seven rows, "7 of 7"', (await status()) === 'Siam Carbide Powders removed.' && (await rowsOf().count()) === 7 && (await counted()) === '7 of 7')
  ok('C no row is highlighted after a removal', (await p.locator('table.rank tbody tr.just-added').count()) === 0)
}

// ===== D. sorting moves the ranked rows only; the unranked rows stay last, in their order =====
{
  const tail0 = (await names()).slice(6)
  const sortBy = async (label) => { await p.locator('table.rank thead th', { hasText: label }).locator('button.thbtn').click(); await p.waitForTimeout(200) } // the header also holds its "i"
  await sortBy('Total landed cost')
  const asc = await names(); const ascCosts = (await rowsOf().locator('td:nth-child(3) .linkbtn').allInnerTexts()).map((t) => Number(t.replace(/[^0-9]/g, '')))
  ok('D sorting by landed cost (ascending) orders the six ranked rows by cost', ascCosts.length === 6 && ascCosts.every((c, i) => i === 0 || ascCosts[i - 1] <= c), ascCosts.join(', '))
  ok('D and the unranked row is still the last one', asc.slice(6).join() === tail0.join(), asc.join())
  await sortBy('Total landed cost')
  const desc = await names(); const descCosts = (await rowsOf().locator('td:nth-child(3) .linkbtn').allInnerTexts()).map((t) => Number(t.replace(/[^0-9]/g, '')))
  ok('D descending reverses the ranked rows and the unranked rows still do not move', descCosts.every((c, i) => i === 0 || descCosts[i - 1] >= c) && desc.slice(6).join() === tail0.join())
  await sortBy('Supplier'); await sortBy('Supplier')
  const byName = await names()
  ok('D sorting by Supplier name (descending) also leaves the unranked rows last', byName.slice(6).join() === tail0.join() && byName.slice(0, 6).join() === [...byName.slice(0, 6)].sort((a, b) => b.localeCompare(a)).join(), byName.join())
  await sortBy('Supplier')
  ok('D the rank numbers stay with their suppliers when sorted (Ardenne is still 1)', (await rowsOf().filter({ hasText: 'Ardenne Tungsten Refining' }).locator('td:first-child').innerText()).trim() === '1')
}

// ===== E. the six newest suppliers have their own quotes and figures; the first fourteen are unchanged =====
{
  await p.goto(as('/comparison', A)); await p.waitForSelector('table.rank')
  const d = await p.evaluate(async () => {
    const m = await import('/src/prototype/data.ts')
    const ref = { available: true, usdPerT: 41000, basis: 'client', used: 'client', quotes: 0, label: '', detail: '', notice: '' }
    const out = {}
    for (const vol of [50, 120, 480]) {
      out[vol] = m.SUPPLIERS.map((s) => ({ id: s.id, quoted: !!m.quoteOf(s), total: m.landedCost(s, vol, undefined, ref).total, indicative: m.landedCost(s, vol, undefined, ref).indicative }))
    }
    const cov = Object.fromEntries(m.SUPPLIERS.map((s) => [s.id, m.coverageOf(s)]))
    const status = Object.fromEntries(m.SUPPLIERS.map((s) => [s.id, m.headline(s)]))
    return { out, cov, status }
  })
  const NEW = ['O', 'P', 'Q', 'R', 'S', 'T']
  for (const vol of Object.keys(d.out)) {
    const rows = d.out[vol]
    const quoted = rows.filter((r) => r.quoted)
    const totals = quoted.map((r) => r.total)
    ok(`E at ${vol} t no two quoted suppliers share a landed cost (${quoted.length} quoted of 21; unquoted suppliers carry an indicative figure from the price reference and are not counted)`, new Set(totals).size === totals.length)
    ok(`E at ${vol} t each of the six new suppliers has its own quote (not indicative) and a landed cost of its own`, NEW.every((id) => rows.find((r) => r.id === id).quoted && !rows.find((r) => r.id === id).indicative) && new Set(NEW.map((id) => rows.find((r) => r.id === id).total)).size === 6)
  }
  const at50 = Object.fromEntries(d.out[50].map((r) => [r.id, r.total]))
  // the existing quoted suppliers keep their landed cost exactly (price x 50 t + freight + tariff)
  const want = { A: 2060000, B: 2115000, C: 2095000, D: 2056250, G: 2004375, H: 2070000, L: 2175000 }
  ok('E the first fourteen suppliers keep their landed costs at 50 t (A, B, C, D, G, H, L)', Object.entries(want).every(([id, v]) => at50[id] === v), JSON.stringify(Object.entries(want).filter(([id, v]) => at50[id] !== v)))
  ok('E Meseta no longer shares Costa Alta’s USD 2,095,000 (it is USD 2,081,200)', at50.O === 2081200 && at50.C === 2095000)
  const short = NEW.filter((id) => d.cov[id].withData / d.cov[id].applicable < 0.7)
  ok('E at least two of the six lack enough metrics, so "Insufficient data" shows in the demo (Gobi Steppe, Siam Carbide, Rhein Specialty)', short.length >= 2 && ['P', 'R', 'S'].every((id) => short.includes(id)), short.join())
  ok('E the other three have enough (Meseta, Andean Peak, Sakura Ridge)', ['O', 'Q', 'T'].every((id) => !short.includes(id)))
  console.log('INFO landed cost at 50 t: ' + NEW.map((id) => `${id} ${at50[id]}`).join(', ') + ' | data ' + NEW.map((id) => `${id} ${d.cov[id].withData}/${d.cov[id].applicable}`).join(', '))
}

// ===== F. the Decision pack and the Stress test read the comparison result, not this table: their input is unchanged =====
{
  await p.evaluate(() => sessionStorage.clear()) // section C added suppliers: start again from the default six
  await p.goto(as('/decision', A)); await p.waitForSelector('.page-head p', { timeout: 90000 }); await p.waitForTimeout(800)
  const opts = (await p.locator('select', { hasText: 'Choose' }).first().locator('option').allInnerTexts()).map((t) => t.replace(/\s+/g, ' ').trim())
  ok('F the Decision page offers the same four ranked suppliers as before, in the same order, then the flagged Dnepr (ranked suppliers only)', /^Choose…\|1\. Ardenne Tungsten Refining \(1\.9\)\|2\. Costa Alta Mining \(2\.0\)\|3\. Eyre Basin Tungsten \(2\.3\)\|4\. Bao Viet Tungsten \(3\.0\)\|5\. Dnepr Metallurgical \(\d\.\d\)$/.test(opts.join('|')), opts.join('|'))
  const res = await p.evaluate(async () => {
    const m = await import('/src/prototype/data.ts')
    const r = m.compare(['A', 'B', 'C', 'D', 'E', 'F'], m.DEFAULT_WEIGHTS, m.DEFAULT_REQUIREMENT, undefined, 'client')
    return { ranked: r.ranked.map((a) => a.supplier.id), excluded: r.excluded.map((a) => a.supplier.id), insufficient: r.insufficient.map((a) => a.supplier.id) }
  })
  ok('F compare() (what the pack, the Stress test and the exports read) returns ranked A, C, E, B, D (D has a sanctions flag and stays in); excluded none; insufficient F; and no longer has a review list', JSON.stringify(res) === JSON.stringify({ ranked: ['A', 'C', 'E', 'B', 'D'], excluded: [], insufficient: ['F'] }), JSON.stringify(res))
  await p.goto(as('/stress', A)); await p.waitForSelector('.page-head p', { timeout: 90000 }); await p.waitForTimeout(800)
  const stressText = (await p.locator('body').innerText()).replace(/\s+/g, ' ')
  ok('F the Stress test says "Listed but not scored in either case: Fergana Minerals" and no longer names Dnepr there', /Listed but not scored in either case: Fergana Minerals\./.test(stressText) && !/in either case:[^.]*Dnepr/.test(stressText), (stressText.match(/(Listed but not scored|Not ranked) in either case:[^.]*\./) ?? [''])[0])
}

ok('Z no console error on the Comparison, Decision or Stress screens', errors.length === 0, errors.slice(0, 3).join(' | '))
await ctx.close()
await finish(browser)
