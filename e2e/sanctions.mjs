// A sanctions match is a flag, not a drop. The supplier stays in the ranking and a visible flag shows on every screen that lists it.
// Where screening is not available it says "Screening not available", never a flag and never "clear". A flagged supplier at rank 1 gets a red line
// on the recommendation and in the pack, and the decision is not blocked. No supplier is called excluded, held or withheld on screen.
// Dev suite (it reads the data module through the dev server; the invented suppliers are all Representative).
//   APP_URL=http://127.0.0.1:5180 node sanctions.mjs
import { APP, as, devPage, launch, reporter, resetStores } from './lib.mjs'

await resetStores()
const { ok, finish } = reporter()
const browser = await launch()
const { ctx, page: p, errors } = await devPage(browser)
const ADMIN = 'u-admin'
const flat = async () => (await p.locator('body').innerText()).replace(/\s+/g, ' ')
const addBy = async (id) => { await p.selectOption('select[aria-label="Add a supplier"]', id); await p.waitForTimeout(250) }
// words the screens must no longer use about a supplier: excluded, held, withheld
const BANNED = /Held for review|Review required|Excluded whatever|Excluded in the comparison|will be excluded from the comparison|Excluded from the comparison|not ranked \(excluded/

// ===== A. the rules, in the data module =====
await p.goto(as('/comparison', ADMIN)); await p.waitForSelector('table.rank tbody tr')
const A = await p.evaluate(async () => {
  const m = await import('/src/prototype/data.ts')
  const ids = ['A', 'B', 'C', 'D', 'E', 'F']
  const r = m.compare(ids, m.DEFAULT_WEIGHTS, m.DEFAULT_REQUIREMENT, undefined, 'client')
  const r7 = m.compare([...ids, 'U'], m.DEFAULT_WEIGHTS, m.DEFAULT_REQUIREMENT, undefined, 'client')
  const rN = m.compare([...ids, 'N'], m.DEFAULT_WEIGHTS, m.DEFAULT_REQUIREMENT, undefined, 'client')
  const flags = Object.fromEntries(m.SUPPLIERS.map((s) => [s.id, m.sanctionsFlagOf(s)]))
  const masterNew = m.sanctionsFlagOf({ sanctions: 'review', note: 'Added in the Supplier Master; no Credibl data yet and sanctions screening pending.' })
  m.setDataBasis('delivered_only')
  const flagsDel = Object.fromEntries(m.SUPPLIERS.map((s) => [s.id, m.sanctionsFlagOf(s)]))
  const rDel = m.compare(ids, m.DEFAULT_WEIGHTS, m.DEFAULT_REQUIREMENT, undefined, 'client')
  m.setDataBasis('demonstration')
  return {
    ranked: r.ranked.map((a) => a.supplier.id), excluded: r.excluded.map((a) => a.supplier.id), insufficient: r.insufficient.map((a) => a.supplier.id), keys: Object.keys(r),
    rank7: r7.ranked.map((a) => a.supplier.id), N: { ranked: rN.ranked.map((a) => a.supplier.id), insufficient: rN.insufficient.map((a) => a.supplier.id), excluded: rN.excluded.map((a) => a.supplier.id), reasons: [...rN.insufficient, ...rN.excluded].find((a) => a.supplier.id === 'N')?.reasons ?? [] },
    knockD: m.knockOutReasons(m.SUPPLIER_BY_ID.D, m.DEFAULT_REQUIREMENT), knockU: m.knockOutReasons(m.SUPPLIER_BY_ID.U, m.DEFAULT_REQUIREMENT),
    flags, masterNew, flagsDel, rankedDel: rDel.ranked.map((a) => a.supplier.id), labels: m.STATUS_LABEL, nSuppliers: m.SUPPLIERS.length, U: { name: m.SUPPLIER_BY_ID.U.name, sanctions: m.SUPPLIER_BY_ID.U.sanctions, quoted: !!m.quoteOf(m.SUPPLIER_BY_ID.U), note: m.SUPPLIER_BY_ID.U.note },
  }
})
ok('A the default six: Dnepr (a sanctions match) is ranked, fifth, after A, C, E, B; only Fergana is not scored; nobody is excluded', JSON.stringify(A.ranked) === JSON.stringify(['A', 'C', 'E', 'B', 'D']) && A.excluded.length === 0 && JSON.stringify(A.insufficient) === JSON.stringify(['F']), JSON.stringify(A))
ok('A compare() has no list of suppliers held for review any more', !A.keys.includes('review'), A.keys.join())
ok('A the knock-out reasons for a sanctions match are empty (no "Sanctions match" reason)', A.knockD.length === 0 && A.knockU.length === 0, JSON.stringify([A.knockD, A.knockU]))
ok('A the status words are "Ranked", "Cannot supply this requirement" and "Not scored: missing data"', A.labels.ranked === 'Ranked' && A.labels.excluded === 'Cannot supply this requirement' && A.labels.insufficient === 'Not scored: missing data', JSON.stringify(A.labels))
ok('A the invented supplier with a sanctions match (Orvane Quillon Refining) has a quote and is ranked in the top two when added, and the supplier list has 21', A.nSuppliers === 21 && A.U.quoted && A.U.sanctions === 'match' && A.rank7.indexOf('U') >= 0 && A.rank7.indexOf('U') <= 1, JSON.stringify({ rank7: A.rank7, U: A.U }))
ok('A a possible match (Nay Pyi Ore Traders) is no longer "held for review": it is listed but not scored because it does not offer APT, and no reason mentions sanctions', !A.N.ranked.includes('N') && A.N.excluded.includes('N') && A.N.reasons.length > 0 && A.N.reasons.every((r) => !/sanction/i.test(r)), JSON.stringify(A.N))
ok('A the flags: D and U "match", N "possible", A "clear"; a supplier added in the Master is "not_screened", not clear', A.flags.D === 'match' && A.flags.U === 'match' && A.flags.N === 'possible' && A.flags.A === 'clear' && A.masterNew === 'not_screened', JSON.stringify([A.flags.D, A.flags.U, A.flags.N, A.flags.A, A.masterNew]))
ok('A on the delivered-data basis every supplier reads "unavailable" (never a flag, never clear), and Dnepr is still ranked', Object.values(A.flagsDel).every((f) => f === 'unavailable') && A.rankedDel.includes('D'), JSON.stringify(A.rankedDel))

// ===== B. the Comparison: the flag shows on the ranked row, and on a row that is not scored =====
await p.evaluate(() => sessionStorage.clear())
await p.goto(as('/comparison', ADMIN)); await p.waitForSelector('table.rank tbody tr')
{
  const chip = p.getByTestId('sanc-flag-D')
  const row = (await p.getByTestId('cmp-row-D').innerText()).replace(/\s+/g, ' ')
  ok('B Dnepr is in the ranked rows (rank 5), with the flag "Sanctions match" beside the name', (await chip.count()) === 1 && (await chip.getAttribute('data-flag')) === 'match' && /Sanctions match/.test(await chip.innerText()) && /^5 /.test(row), row.slice(0, 120))
  ok('B the flag has a symbol as well as colour (not colour alone)', /⚑/.test(await chip.innerText()))
  ok('B a clear supplier (Ardenne) shows no flag at all', (await p.getByTestId('sanc-flag-A').count()) === 0)
  await addBy('N')
  const n = (await p.getByTestId('cmp-row-N').innerText()).replace(/\s+/g, ' ')
  ok('B Nay Pyi (possible match) is listed but not scored (it does not offer APT), and the flag "Possible sanctions match" shows on its row', /Cannot supply this requirement/.test(n) && /Does not offer APT/.test(n) && /Possible sanctions match/.test(n) && (await p.getByTestId('sanc-flag-N').getAttribute('data-flag')) === 'possible', n.slice(0, 200))
  await addBy('Q')
  const q = (await p.getByTestId('cmp-row-Q').innerText()).replace(/\s+/g, ' ')
  ok('B a supplier that cannot supply the requirement (Andean Peak: not qualified) says "Cannot supply this requirement" with the reason', /Cannot supply this requirement/.test(q) && /Material not qualified for APT/.test(q), q.slice(0, 200))
  await addBy('U')
  const b = await flat()
  ok('B Orvane Quillon Refining (flagged, invented) is ranked and flagged', (await p.getByTestId('sanc-flag-U').getAttribute('data-flag')) === 'match' && /Added|added: ranked [12] of/.test(await p.getByTestId('cmp-status').innerText().then((t) => t.replace(/\s+/g, ' '))), await p.getByTestId('cmp-status').innerText())
  ok('B the Comparison no longer uses the words Excluded or Held for review about a supplier', !BANNED.test(b) && !/\bExcluded\b/.test(b), (b.match(/.{30}(Excluded|Held for review).{30}/) ?? [''])[0])
  ok('B the trade-offs text counts suppliers "listed but not scored"', /selected suppliers? (is|are) listed but not scored/.test(b))
}

// ===== C. delivered-data basis: "Screening not available" on every row, never a flag, never clear =====
{
  await p.selectOption('#data-basis', 'delivered_only'); await p.waitForTimeout(300)
  const chips = await p.locator('[data-testid^="sanc-flag-"]').evaluateAll((els) => els.map((e) => [e.getAttribute('data-flag'), e.textContent.trim()]))
  ok('C every listed supplier reads "Screening not available" (no flag, no "clear")', chips.length >= 6 && chips.every(([f, t]) => f === 'unavailable' && t === 'Screening not available'), JSON.stringify(chips))
  const c = await flat()
  ok('C the page says no flag can be shown on this basis, that this is not "clear", and that a match is a flag only', /No sanctions flag can be shown on this basis, and this is not "clear"\. A match, when screened, is a flag only: the supplier stays in the ranking\./.test(c))
  ok('C Dnepr is still ranked on this basis', /Dnepr Metallurgical/.test(await p.locator('table.rank tbody tr:not(.unranked) td:nth-child(2)').allInnerTexts().then((t) => t.join(' '))))
  await p.selectOption('#data-basis', 'demonstration'); await p.waitForTimeout(300)
}

// ===== D. the Supplier dashboard =====
await p.goto(as('/suppliers', ADMIN)); await p.waitForSelector('tbody tr')
{
  const t = await flat()
  ok('D the tile says the flags stay in the ranking, not "excluded or held"', /Sanctions or RMI flags/i.test(t) && /Shown as a flag\. A flagged supplier stays in the ranking/.test(t) && !BANNED.test(t))
  // CHANGED (expected, not loosened): the client asked for one clear "flagged" filter (answer N24, Slice C): the old options "Clear, Possible match or not yet screened, Match"
  // became Flagged (a match or a possible match), Clear and Not screened; the row chip still tells a match from a possible match
  ok('D the sanctions filter offers All, Flagged, Listed, Needs a check, Clear and Not screened', (await p.getByTestId('flt-sanctions').locator('option').allInnerTexts()).map((x) => x.trim()).join() === 'All,Flagged,Listed,Needs a check,Clear,Not screened') // CHANGED (expected, not loosened): C-09 adds Listed and Needs a check to the sanctions filter (23 Dec brief, task 3)
  const filter = p.getByTestId('flt-sanctions')
  await filter.selectOption('flagged'); await p.waitForTimeout(250)
  const matches = (await p.locator('[data-testid="representative-suppliers"] tbody tr td:nth-child(2) a').allInnerTexts()).map((x) => x.trim())
  // CHANGED (expected, not loosened): "Match" listed Dnepr and Orvane Quillon only; Flagged adds Nay Pyi (a possible match), because Flagged covers both
  ok('D filtering Sanctions = Flagged lists Dnepr, Nay Pyi and Orvane Quillon, each with its own flag chip', matches.join() === 'Dnepr Metallurgical,Nay Pyi Ore Traders,Orvane Quillon Refining' && (await p.getByTestId('sanc-flag-D').count()) === 1 && (await p.getByTestId('sanc-flag-U').count()) === 1 && (await p.getByTestId('sanc-flag-N').count()) === 1, matches.join())
  ok('D the chips tell the two matches from the possible match: "Sanctions match" on Dnepr and Orvane Quillon, "Possible sanctions match" on Nay Pyi', /^.?\s*Sanctions match/.test((await p.getByTestId('sanc-flag-D').innerText()).trim()) && /Possible sanctions match/.test(await p.getByTestId('sanc-flag-N').innerText()))
  await filter.selectOption('unscreened'); await p.waitForTimeout(250)
  ok('D Not screened lists no supplier here, and says so (no supplier was added without screening)', (await p.locator('[data-testid="representative-suppliers"] tbody tr td:nth-child(2) a').count()) === 0 && /No supplier matches these filters/.test(await p.locator('[data-testid="representative-suppliers"] tbody').innerText()))
}

// ===== E. the Supplier profile =====
await p.goto(as('/suppliers/D', ADMIN)); await p.waitForSelector('.page-head')
{
  const t = await flat()
  ok('E the profile of Dnepr shows the flag in the header and the screening row, with "Match"', (await p.getByTestId('sanc-flag-D').count()) === 1 && /Sanctions screening[^]{0,40}Match/.test(t) && !BANNED.test(t))
  await p.goto(as('/suppliers/A', ADMIN)); await p.waitForSelector('.page-head')
  ok('E a clear supplier (Ardenne) has no flag in its header', (await p.getByTestId('sanc-flag-A').count()) === 0)
}

// ===== F. the Watchlist =====
await p.goto(as('/suppliers/D', ADMIN)); await p.waitForSelector('.page-head')
{
  const w = p.getByRole('button', { name: /Watch/ }).first()
  if (!(await w.count())) throw new Error('F the Watch button was not found on the profile')
  await w.click(); await p.waitForTimeout(300)
  await p.goto(as('/watchlist', ADMIN)); await p.waitForSelector('table')
  ok('F a watched flagged supplier shows its flag in the Watchlist row', (await p.getByTestId('sanc-flag-D').count()) >= 1 && /Sanctions match/.test(await p.getByTestId('sanc-flag-D').first().innerText()))
}

// ===== G. the Requirement screen: a flag does not drop a supplier =====
await p.goto(as('/requirement', ADMIN)); await p.waitForSelector('[data-testid^="rq-row-"]')
{
  const d = p.getByTestId('rq-row-D'), u = p.getByTestId('rq-row-U')
  ok('G Dnepr and Orvane Quillon are not greyed for the sanctions match, and each shows its flag', !(await d.evaluate((r) => r.classList.contains('excluded'))) && !(await u.evaluate((r) => r.classList.contains('excluded'))) && (await d.getByTestId('sanc-flag-D').count()) === 1 && (await u.getByTestId('sanc-flag-U').count()) === 1)
  ok('G no row says "Sanctions match (named entity)" as a reason to drop', !/Sanctions match \(named entity\)/.test(await flat()))
  await p.selectOption('#r-form', 'WO3'); await p.selectOption('#r-grade', 'High purity'); await p.waitForTimeout(200)
  const t = await flat()
  ok('G the wording for suppliers that cannot supply is "listed but not scored", never "excluded"', /listed but not scored in the comparison|Not scored in the comparison/.test(t) && !BANNED.test(t) && !/\bExcluded\b/.test(t))
}

// ===== H. Decision: a flagged supplier can be recommended; the red line shows and does not block =====
await p.evaluate(() => sessionStorage.clear())
await p.goto(as('/decision', ADMIN)); await p.waitForSelector('#rec')
{
  await p.selectOption('#rec', 'A'); await p.fill('#why', 'Lowest overall score; the buyer to watch the freight.'); await p.waitForTimeout(250)
  ok('H a clear supplier recommended: no red line', (await p.getByTestId('rec-flag-line').count()) === 0 && (await p.getByTestId('pack-flag-line').count()) === 0)
  await p.selectOption('#rec', 'D'); await p.waitForTimeout(300)
  const line = p.getByTestId('rec-flag-line')
  ok('H Dnepr recommended: a red line says "Sanctions match" and that the flag does not block the decision', (await line.count()) === 1 && /Sanctions match/.test(await line.innerText()) && /does not block the decision/.test(await line.innerText()))
  ok('H the line is also in the pack preview, with the same words', (await p.getByTestId('pack-flag-line').count()) === 1 && /does not block the decision/.test(await p.getByTestId('pack-flag-line').innerText()))
  const sub = p.getByRole('button', { name: /Submit/ }).first()
  ok('H and the decision is not blocked: the submit button is enabled with a rationale', (await sub.count()) === 1 && (await sub.isEnabled()))
  const pk = await p.evaluate(async () => {
    const m = await import('/src/prototype/data.ts'); const pk = await import('/src/prototype/pack.ts'); const dc = await import('/src/screens/Decision.tsx')
    const ids = ['A', 'B', 'C', 'D', 'E', 'F']
    const mk = (rec) => pk.buildPack({ ids, req: m.DEFAULT_REQUIREMENT, weights: m.DEFAULT_WEIGHTS, scenario: m.DEFAULT_SCENARIO, recommendId: rec, rationale: 'x', priceBasis: 'client', dataBasis: 'demonstration' })
    const d = mk('D'), a = mk('A')
    return { flagD: d.recommendation.sanctionsFlag, flagA: a.recommendation.sanctionsFlag ?? null, cons: d.considered.map((c) => [c.name, c.status, c.sanctions]), csv: dc.csvOf(d, 1, true), csvA: dc.csvOf(a, 1, true) }
  })
  ok('H the pack data carries the flag on the recommendation (Dnepr) and none for a clear supplier', pk.flagD === 'Sanctions match' && pk.flagA === null, JSON.stringify([pk.flagD, pk.flagA]))
  ok('H the pack lists each supplier with its status and its sanctions flag; Dnepr is "Ranked" with "Sanctions match", Fergana is "Not scored: missing data"', JSON.stringify(pk.cons.find((c) => c[0] === 'Dnepr Metallurgical')) === JSON.stringify(['Dnepr Metallurgical', 'Ranked', 'Sanctions match']) && pk.cons.find((c) => c[0] === 'Fergana Minerals')[1] === 'Not scored: missing data', JSON.stringify(pk.cons))
  // CHANGED (expected, not loosened): the pack's "Suppliers considered" CSV table gained a "Best choice" column (Slice C), between Status and Sanctions flag
  ok('H the CSV has a "Sanctions flag" column and a "Sanctions flag on the recommended supplier" row; a clear recommendation has no such row', /"?Supplier"?,"?Country"?,"?Status"?,"?Best choice"?,"?Sanctions flag"?/.test(pk.csv) && /Sanctions flag on the recommended supplier/.test(pk.csv) && !/Sanctions flag on the recommended supplier/.test(pk.csvA) && /Dnepr Metallurgical[^\n]*Sanctions match/.test(pk.csv), pk.csv.split('\n').slice(0, 14).join(' / ').slice(0, 300))
  ok('H the pack and the CSV never call a supplier Excluded, Held or Review required', !/Excluded|Held for review|Review required/.test(pk.csv) && !BANNED.test(await flat()))
}

// ===== I. the Stress test =====
await p.goto(as('/stress', ADMIN)); await p.waitForSelector('.page-head p', { timeout: 90000 }); await p.waitForTimeout(600)
ok('I the Stress test says "Listed but not scored in either case", and no supplier is called excluded or held there', /Listed but not scored in either case: Fergana Minerals/.test(await flat()) && !BANNED.test(await flat()))

// ===== J. a supplier created in the Supplier Master reads "Not yet screened" (not clear, not a match) =====
await p.goto(`${APP}/master?new=1&name=${encodeURIComponent('Sanction Test Candidate')}&as=${ADMIN}`); await p.waitForSelector('#n-name')
await p.fill('#n-country', 'Chile'); await p.getByRole('button', { name: 'Create supplier' }).click(); await p.waitForSelector('h2:has-text("Sanction Test Candidate")')
await p.goto(as('/suppliers', ADMIN)); await p.waitForSelector('tbody tr')
{
  const row = p.locator('tbody tr', { hasText: 'Sanction Test Candidate' })
  const chip = row.locator('[data-testid^="sanc-flag-"]')
  ok('J the new supplier shows "Not yet screened", neutral, not a match flag and not "clear"', (await chip.count()) === 1 && (await chip.getAttribute('data-flag')) === 'not_screened' && (await chip.innerText()).trim() === 'Not yet screened')
}

ok('Z no console error on any screen of the sanctions suite', errors.length === 0, errors.slice(0, 3).join(' | '))
await ctx.close()
await finish(browser)
