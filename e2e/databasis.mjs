// The data basis on Comparison: stand-in values for products the firm has not delivered are marked everywhere, can be left out of every
// score, and the basis is kept with a saved comparison and the decision pack. Runs on the standalone demo (no server).
//   APP_URL=http://127.0.0.1:5190 node databasis.mjs
import { APP, launch, reporter } from './lib.mjs'

const { ok, finish } = reporter()
const browser = await launch()
const p = await (await browser.newContext({ viewport: { width: 1440, height: 1000 } })).newPage()
const errors = []; p.on('pageerror', (e) => errors.push(String(e)))
const body = async () => (await p.locator('body').innerText()).replace(/\s+/g, ' ')
const goto = async (path) => { await p.goto(`${APP}${path}${path.includes('?') ? '&' : '?'}as=u-analyst-a`); await p.waitForSelector('.page-head h1') }
// CHANGED: the ranking is read from the ranked rows only; the suppliers that are not ranked are now rows of the same table, after them
const names = async () => (await p.locator('table.rank tbody tr:not(.unranked) td:nth-child(2) a').allInnerTexts()).map((s) => s.trim())
const openSaved = async (name) => { await p.locator('tr', { hasText: name }).getByRole('button', { name: 'Open' }).click(); await p.locator('h2', { hasText: name }).waitFor() }
const WORDING = 'Stand-in values are invented and shown for layout only.'

// ---- the default is today's behaviour ----
await goto('/comparison'); await p.waitForSelector('table.rank')
let t = await body()
ok('the Data basis selector is there, next to the ranking, and defaults to demonstration', (await p.locator('#data-basis').inputValue()) === 'demonstration' && /In use: Demonstration \(stand-ins included\)\. Stand-in values are invented and shown for layout only\./.test(t))
ok('the selector offers exactly the two bases', (await p.locator('#data-basis option').allInnerTexts()).join('|') === 'Demonstration (stand-ins included)|Delivered Credibl data only')
const ranking0 = await names()
const rows0 = await p.locator('table.rank tbody tr').allInnerTexts()
// CHANGED (expected, not loosened): Dnepr (a sanctions match) stays in the ranking now, fifth, with a flag
ok('default basis: the ranking is the one before this change, with Dnepr now ranked fifth', JSON.stringify(ranking0) === JSON.stringify(['Ardenne Tungsten Refining', 'Costa Alta Mining', 'Eyre Basin Tungsten', 'Bao Viet Tungsten', 'Dnepr Metallurgical']), ranking0.join(' > '))
ok('default basis: Fergana Minerals is still not ranked for too little data', /Fergana Minerals[^]*?(6\d|5\d)% of applicable metrics have data|Insufficient data/.test(t))
ok('default basis: no metric is left out, so no "Left out of every score" note', !/Left out of every score/.test(t))

// ---- every screen marks the stand-ins, always ----
await goto('/suppliers/A'); t = await body()
const rowText = async (label) => (await p.locator('tr', { hasText: label }).first().innerText()).replace(/\s+/g, ' ')
ok('profile: the export-control row says "Not connected"', /Not connected/.test(await rowText('Export-control exposure')))
ok('profile: the tariff row says "Not delivered by Credibl"', /Not delivered by Credibl/.test(await rowText('Tariff exposure')))
ok('profile: the site-hazard row says "Not connected"', /Not connected/.test(await rowText('Site hazard exposure')))
ok('profile: the route row says "Not connected" for C-11 (its C-07 half is delivered)', /Not connected/.test(await rowText('Route and chokepoint risk')) && !/C-11 and C-07|C-07 and/.test(await rowText('Route and chokepoint risk')))
ok('profile: a delivered metric carries no stand-in badge', !/Stand-in/.test(await rowText('Conflict intensity at origin')) && !/Stand-in/.test(await rowText('Producer capacity and mine life')))
ok('profile: sanctions is marked "Not connected"', /Not connected/.test(await rowText('Sanctions screening')))
const supplied = (await p.locator('tr', { hasText: 'Export-control exposure' }).first().locator('td:nth-child(3)').innerText()).trim()
ok('profile: a stand-in value is not credited to the firm ("Supplied by" reads Stand-in (invented))', supplied === 'Stand-in (invented)', supplied)
ok('profile: a delivered metric for a client candidate (no matching registry, supply or risk record) reads "Representative (client candidate)", not Credibl', (await p.locator('tr', { hasText: 'Conflict intensity at origin' }).first().locator('td:nth-child(3)').innerText()).trim() === 'Representative (client candidate)')
const tile = async () => (await p.locator('.tile', { hasText: 'Data completeness' }).innerText()).replace(/\s+/g, ' ')
ok('profile: completeness reads 9 of 9 by default, with the basis named', /9 of 9 metrics have data/.test(await tile()) && /Data basis in use: Demonstration \(stand-ins included\)/.test(t))
await goto('/suppliers'); t = await body()
ok('dashboard: names the basis in use and marks the sanctions column as a stand-in', /Data basis in use: Demonstration/.test(t) && /Sanctions Not connected/.test(t))

// ---- delivered data only ----
// CHANGED (expected, not loosened): the badge says "Not connected" or "Not delivered by Credibl", no longer "Stand-in until ..." (page clean-up, 26 Dec)
await goto('/comparison'); await p.waitForSelector('#data-basis'); await p.selectOption('#data-basis', 'delivered_only'); await p.waitForTimeout(300)
t = await body()
ok('delivered only: shows the basis in use with the plain wording', /In use: Delivered Credibl data only\. Stand-in values are invented and shown for layout only\./.test(t))
ok('delivered only: names what is left out of every score, by product', /Left out of every score:/.test(t) && /Route and chokepoint risk \(C-11\)/.test(t) && /Export-control exposure \(C-08\)/.test(t) && /Tariff exposure \(C-10\)/.test(t) && /Site hazard exposure \(C-12\)/.test(t))
// CHANGED (expected, not loosened): the client said a sanctions match must not remove a supplier, so the note now says no flag can be shown here, that this is not "clear", and that a match stays in the ranking
// CHANGED (expected, not loosened): a connected product is not called undelivered on screen (page clean-up, 26 Dec); packs already issued keep their wording
ok('delivered only: says the sanctions status shows as Screening not available, is not clear, and that a match is a flag only', /Sanctions screening \(C-09\) is not used on this basis, so its status shows as Screening not available on this basis\. No sanctions flag can be shown on this basis, and this is not "clear"\. A match, when screened, is a flag only: the supplier stays in the ranking\./.test(t))
const ranking1 = await names()
const notRankedText = (await p.locator('body').innerText()).replace(/\s+/g, ' ')
ok('delivered only: Dnepr Metallurgical stays ranked, and shows "Screening not available", not a flag and not clear', ranking1.includes('Dnepr Metallurgical') && (await p.getByTestId('sanc-flag-D').getAttribute('data-flag')) === 'unavailable' && !/Sanctions match/.test(notRankedText), ranking1.join(' > '))
ok('delivered only: the ranking is the default one without the stand-in metrics, with Dnepr still in it', JSON.stringify(ranking1) === JSON.stringify(['Ardenne Tungsten Refining', 'Costa Alta Mining', 'Bao Viet Tungsten', 'Dnepr Metallurgical']), ranking1.join(' > '))
ok('delivered only: the ranking is worked out without the stand-ins (and so can differ)', ranking1.length >= 1 && JSON.stringify(ranking1) !== JSON.stringify(ranking0), ranking1.join(' > '))
ok('delivered only: a supplier with no logistics data is not ranked, with the existing reasons text', /Eyre Basin Tungsten[^]*?\d+% of applicable metrics have data; at least 70% and one per dimension are needed/.test(t) && /No data for: Logistics/.test(t))
ok('delivered only: ranked rows count completeness out of the metrics that can have data (5)', /\(5 of 5\)/.test(t) && !/\(9 of 9\)/.test(t))
ok('delivered only: the 70% rule and thresholds are the same', /at least 70% of applicable metrics/.test(t) && /green below 2\.5 · red above 3\.5/.test(t))
await goto('/suppliers/A'); t = await body()
for (const [label, id] of [['Export-control exposure', 'C-08'], ['Tariff exposure', 'C-10'], ['Site hazard exposure', 'C-12'], ['Route and chokepoint risk', 'C-11']])
  ok(`profile follows: ${label} shows "Not available · ${id}"`, new RegExp(`Not available · ${id}`).test(await rowText(label)))
ok('profile follows: sanctions shows "Screening not available · C-09" and says this is not clear', /Screening not available · C-09/.test(await rowText('Sanctions screening')) && /this is not "clear"/.test(await rowText('Sanctions screening')))
ok('profile follows: completeness counts only metrics that can have data (5 of 5), not 9 of 9', /5 of 5 metrics have data/.test(await tile()) && !/9 of 9 metrics/.test(await tile()) && /Data basis in use: Delivered Credibl data only/.test(t))
ok('profile follows: a delivered metric still has its score', !/Not available/.test(await rowText('Conflict intensity at origin')))
await goto('/suppliers/D'); t = await body()
ok('the flagged supplier\'s profile does the same', /Screening not available · C-09/.test(await rowText('Sanctions screening')) && /this is not "clear"/.test(t))
await goto('/suppliers'); t = await body()
ok('dashboard follows: the supplier list still shows the flagged supplier\'s sanctions flag as not available, not as clear', !/Dnepr Metallurgical[^]{0,200}\bClear\b/.test(t.replace(/\s+/g,' ')))
await goto('/suppliers'); t = await body()
ok('dashboard follows: shows the delivered-only basis and a supplier that now lacks data (3 of 5)', /Data basis in use: Delivered Credibl data only/.test(t) && /3 of 5/.test(t))
await goto('/portfolio'); t = await body()
ok('portfolio follows the same basis (no error, data share changes)', !/9 of 9/.test(t))

// ---- the basis is saved and goes into the pack ----
await goto('/comparison'); await p.waitForSelector('#cmp-save'); await p.locator('#cmp-save').fill('Delivered only rehearsal'); await p.getByRole('button', { name: 'Save comparison' }).click(); await p.waitForTimeout(250)
await goto('/saved'); await openSaved('Delivered only rehearsal'); await p.waitForTimeout(250); t = await body()
ok('a saved comparison keeps the basis it was scored on', /Data basis Delivered Credibl data only\. Stand-in values are invented and shown for layout only\./.test(t))
await openSaved('APT renewal, first shortlist (example)'); t = await body()
ok('the example save records the demonstration basis', /Data basis Demonstration \(stand-ins included\)/.test(t))
// an older save, made before the basis was kept, has no entry
await p.evaluate(() => { const k = 'proto.saved.v1'; const v = JSON.parse(localStorage.getItem(k)); for (const s of v) delete s.dataBasis; localStorage.setItem(k, JSON.stringify(v)) })
await goto('/saved'); await openSaved('Delivered only rehearsal'); await p.waitForTimeout(250); t = await body()
ok('an old save reads "Data basis not recorded; stand-ins were included."', /Data basis not recorded; stand-ins were included\./.test(t))
await goto('/decision'); await p.waitForSelector('#rec'); await p.selectOption('#rec', { index: 1 }); await p.fill('#why', 'Lowest landed cost with green ratings on every dimension.')
await p.waitForTimeout(300); t = await body()
ok('the decision pack names the delivered-only basis and what was left out', /Data basis: Delivered Credibl data only\. Stand-in values are invented and shown for layout only\./.test(t) && /Data basis: delivered data only\. Left out of every score: Route and chokepoint risk \(C-11\)/.test(t))
ok('the pack marks the metrics that are not available', /Not available · C-08/.test(t))
// CHANGED (expected, not loosened): a new pack uses the screen wording and does not call a connected product "not delivered" (page clean-up review, 26 Dec)
ok('the pack says the sanctions status shows as Screening not available, is not clear, and a match is a flag only', /Data basis: Delivered Credibl data only\. Stand-in values are invented and shown for layout only\. Sanctions screening \(C-09\) is not used on this basis, so its status shows as Screening not available on this basis\. No sanctions flag can be shown on this basis, and this is not "clear"\./.test(t) && /a flag only: the supplier stays in the ranking\./.test(t))
ok('and the flagged supplier is among those considered, ranked, with "Screening not available"', /Dnepr Metallurgical[^]{0,160}Ranked[^]{0,40}Screening not available/.test(t) && !/Dnepr Metallurgical[^]{0,160}Excluded/.test(t))

// ---- switching back restores today's numbers exactly ----
await goto('/comparison'); await p.waitForSelector('#data-basis'); await p.selectOption('#data-basis', 'demonstration'); await p.waitForTimeout(300)
const rowsBack = await p.locator('table.rank tbody tr').allInnerTexts()
ok('switching back to demonstration restores the original ranking and scores exactly', JSON.stringify(rowsBack) === JSON.stringify(rows0))
await goto('/decision'); await p.waitForSelector('#rec'); await p.selectOption('#rec', { index: 1 }); await p.fill('#why', 'Lowest landed cost with green ratings on every dimension.')
await p.waitForTimeout(300); t = await body()
// CHANGED (expected, not loosened): a new pack uses the screen wording and does not call a connected product "not delivered" (page clean-up review, 26 Dec)
ok('the demonstration pack lists the stand-ins it includes', /These scores include invented stand-in values: .*Export-control exposure \(C-08\)/.test(t))
ok('no page errors', errors.length === 0, errors.join(' | '))
await finish(browser)
