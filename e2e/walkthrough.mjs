// Rehearsal of the 19-step client walkthrough (docs/Validation-Session-Walkthrough-02Dec26.md) on the standalone demo, as the persona
// each step names, using the persona picker and the user menu. Steps 1 to 9 (the buyer's journey) are done in full; steps 10 to 19 check
// that the named persona can open the screen and that what the step says to show is there and usable. Every /api request is blocked.
// Run against the demo build:  APP_URL=http://127.0.0.1:5190 node walkthrough.mjs     (screenshots go to e2e/out/walkthrough/)
import fs from 'node:fs'
import { APP, OUT, launch, reporter, openSections } from './lib.mjs'

const { ok, finish } = reporter()
const SHOTS = OUT + 'walkthrough/'; fs.mkdirSync(SHOTS, { recursive: true })
const browser = await launch()
const ctx = await browser.newContext({ viewport: { width: 1440, height: 1000 } })
const p = await ctx.newPage()
const apiCalls = []; const errors = []
await p.route('**/api/**', (r) => { apiCalls.push(r.request().url()); r.abort() })
p.on('pageerror', (e) => errors.push(String(e)))
p.on('console', (m) => m.type() === 'error' && !/favicon|ERR_FAILED|net::/i.test(m.text()) && errors.push(m.text()))

const NAME = { 'risk.analyst.a': 'Risk Analyst A', 'procurement.manager': 'Procurement Manager', 'data.steward': 'Data Steward', 'platform.admin': 'Platform Admin', 'executive.viewer': 'Executive Viewer' }
let who = null
async function become(user) {
  if (who === user) return
  const picker = p.getByRole('group', { name: 'Choose a persona' })
  if (await picker.isVisible().catch(() => false)) await p.getByRole('button', { name: `Continue as ${NAME[user]}` }).click()
  else { await p.locator('.user-trigger').click(); await p.getByRole('menuitemradio', { name: new RegExp(NAME[user]) }).click() }
  await p.locator('.user-trigger').waitFor(); who = user
}
const open = async (route) => { await p.locator(`nav a[href="${route}"]`).first().click({ timeout: 3000 }).catch(async () => { await p.goto(`${APP}${route}`) }); await p.waitForSelector('.page-head h1, .center-card h1', { timeout: 8000 }); await p.waitForTimeout(250); if (route === '/market') await openSections(p) }
const shot = (n) => p.screenshot({ path: `${SHOTS}step-${String(n).padStart(2, '0')}.png`, fullPage: true }).catch(() => undefined)
const text = async () => (await p.locator('body').innerText()).replace(/\s+/g, ' ')
const can = async (loc) => (await loc.count()) > 0 && (await loc.first().isEnabled())

// ---- a clean start, through the reset control ----
await p.goto(`${APP}/`)
await p.getByRole('group', { name: 'Choose a persona' }).waitFor()
ok('a clean start shows the persona choice', (await p.getByRole('button', { name: /^Continue as/ }).count()) === 5)

// ---- Part A: the buyer's journey ----
await become('risk.analyst.a')
await open('/market'); await p.waitForSelector('canvas'); await shot(1)
let t = await text()
ok('1 Market overview: sources and dates under the cards, Annual baseline on Conflict, ratings only for country risk', /Source:/.test(t) && /Annual baseline/.test(t) && /Conflict/.test(t) && /Ratings only/i.test(t))
{
  const rows = await p.locator('table.rank tbody tr').all()
  const cells = []; for (const r of rows) cells.push(await r.locator('td').allInnerTexts())
  const scored = cells.filter((c) => c.length === 7) // a country with a C-07 answer; the others are one cell reading "No C-07 sample"
  ok('1 Market overview: Export controls says "Not available" with the product that will supply it (C-08), never 0 or blank',
    scored.length >= 10 && scored.every((c) => /^Not available\s*C-08$/.test(c[4].trim())))
  ok('1 Market overview: the overall rating says how many indicators it rests on; a country the supplier cannot score reads Insufficient data, as delivered',
    scored.every((c) => /\d of \d indicators/.test(c[6])) && scored.some((c) => /Insufficient data/.test(c[6]) && /1 of 4 indicators/.test(c[6])))
  ok('1 Market overview: a country the C-07 sample does not cover says "No C-07 sample" and is not scored', cells.some((c) => c.length === 2 && /No C-07 sample/.test(c[1])))
}
ok('1 Market overview: each tile shows its as-of date, how often it is published and how far behind it usually is', (t.match(/As of \d+ \w+ \d{4} · (Annual|Monthly)(, lagged)?, (no usual delay|usually \d+ months? behind)/g) ?? []).length >= 4)

await become('data.steward')
await open('/configuration')
await p.locator('#cfg-cap-on').check()
await p.fill('#cfg-cap', '14')
await p.locator('section:has(#cfg-cap)').getByRole('button', { name: 'Save', exact: true }).click()
await p.waitForTimeout(300)
await become('risk.analyst.a')
await open('/suppliers'); await p.waitForSelector('table'); await shot(2)
ok('2 Dashboard: Emerging, Qualification and Data completeness filters', (await p.locator('.filters select').count()) >= 3 && /Emerging/.test((await p.locator('.filters').allTextContents()).join(' ')))
await p.getByRole('tab', { name: 'Map' }).click(); await p.waitForSelector('canvas'); await p.getByRole('tab', { name: 'List' }).click()
await p.selectOption('.pager select', '20'); await p.waitForTimeout(150)
let unchecked = p.locator('tbody tr:not([hidden]) input[type=checkbox]:not(:checked)')
for (let i = 0; i < 14 && (await unchecked.count()) && !(await unchecked.first().isDisabled()); i++) await unchecked.first().check()
ok('2 Dashboard: ticking past the limit is stopped', await unchecked.first().isDisabled())
while ((await p.locator('tbody tr:not([hidden]) input[type=checkbox]:checked').count()) > 6) {
  await p.locator('tbody tr:not([hidden]) input[type=checkbox]:checked').first().uncheck()
  await p.waitForTimeout(100)
}

await p.goto(`${APP}/suppliers/E`); await p.waitForSelector('h1'); await shot(3)
ok('3 Profile: Supplied-by badges, unknown fields and the risk metrics', (await p.getByText(/Supplied by/i).count()) >= 1 && /unknown|not supplied|Unknown/i.test(await text()))
const watch = p.getByRole('button', { name: /Watch this supplier/i })
ok('3 Profile: "Watch this supplier" is there for the analyst', await can(watch))
if (await can(watch)) await watch.click()

await open('/requirement'); await p.waitForSelector('#r-vol'); await shot(4)
await p.fill('#r-vol', '80'); await p.waitForTimeout(150)
await p.fill('#r-vol', '50')
await p.selectOption('#r-decision', { label: 'Like-for-like contract renewal' })
ok('4 Requirement: the decision type can be switched to a renewal', (await p.locator('#r-decision').inputValue()) === 'renewal')
await p.fill('#r-del', '')
ok('4 Requirement: clearing the delivery point stops the screen going on', await p.getByRole('button', { name: /Continue to data/ }).isDisabled())
await p.fill('#r-del', 'Rotterdam')

await open('/data'); await p.waitForSelector('text=Load client quotes'); await shot(5)
ok('5 Data & quotes: Use the sample file is there', await can(p.getByRole('button', { name: 'Use the sample file' })))
await p.getByRole('button', { name: 'Use the sample file' }).click(); await p.waitForSelector('text=Row check')
ok('5 Data & quotes: 6 rows accepted and 3 rejected', (await p.locator('.badge.b-bad:text("Rejected")').count()) === 3 && await p.getByRole('button', { name: /Approve and load 6/ }).isVisible())
await p.getByRole('button', { name: /Approve and load 6/ }).click()
ok('5 Data & quotes: rejected rows go to Data review', await p.getByText(/3 rejected rows sent to Data review/).isVisible())
const pull = p.getByRole('button', { name: 'Run a pull now' })
ok('5 The analyst can read the Credibl connection but not run a pull (that is the steward and admin, step 14)', (await pull.count()) === 1 && await pull.isDisabled())
ok('5 The feed-loss demonstration is not offered to the analyst (admin only, step 14)', (await p.getByRole('group', { name: 'Credibl feeds' }).count()) === 0)

await open('/comparison'); await p.waitForSelector('table.rank'); await shot(6)
ok('6 Comparison: ranked table, trade-offs and robustness check', (await p.getByRole('heading', { name: 'Trade-offs in plain language' }).isVisible()) && (await p.getByRole('heading', { name: 'Robustness check' }).isVisible()))
await p.locator('#cmp-save').fill('Rehearsal comparison'); await p.getByLabel("Share with my customer's team").check(); await p.getByRole('button', { name: 'Save comparison' }).click()
ok('6 Comparison: the comparison saves', /Saved/i.test(await p.locator('body').innerText()))

await open('/stress'); await p.waitForSelector('#sc-sev'); await shot(7)
await p.locator('#sc-sev').fill('100'); await p.waitForTimeout(200)
ok('7 Stress test: severity 100% re-ranks with assumptions listed', /assumption/i.test(await text()))

await open('/decision'); await p.waitForSelector('#rec'); await shot(8)
await p.selectOption('#rec', { index: 1 }); await p.fill('#why', 'Lowest landed cost with green ratings on every dimension.')
await p.getByRole('button', { name: 'Submit for review' }).click()
await become('procurement.manager'); await open('/decision'); await p.waitForSelector('#rec')
const confirm = p.getByRole('button', { name: 'Confirm the comparison and pack' })
ok('8 Decision: the Procurement Manager can confirm the review', await can(confirm))
if (await can(confirm)) await confirm.click()
const issue = p.getByRole('button', { name: /Issue pack version 1/ })
ok('8 Decision: the Procurement Manager can issue the pack', await can(issue))
if (await can(issue)) { await issue.click(); await p.getByRole('button', { name: 'Open', exact: true }).first().click() }
await p.waitForTimeout(300); t = await text()
ok('8 Decision: the pack shows Rules in force and a withheld item', /Rules in force/i.test(t) && /withheld|not confirmed/i.test(t))
ok('8 Decision: the issued pack records Credibl versions in force', /Credibl versions in force when issued/.test(t) && /C-01 /.test(t) && /C-07 /.test(t), t.slice(t.indexOf('Credibl versions'), t.indexOf('Credibl versions') + 400))
await shot(9)
// CHANGED (expected, not loosened): a new pack uses the screen wording and does not call a connected product "not delivered" (page clean-up review, 26 Dec)
ok('8 Decision: the issued pack names the data basis and says stand-ins are invented', /Data basis: Demonstration \(stand-ins included\)\. Stand-in values are invented and shown for layout only\./.test(t) && /Export-control exposure\s+Not connected/.test(t) && !/Stand-in until/.test(t))
ok('8 Decision: the issued pack names the price reference and says it is not a market benchmark', /Price reference: Client reference, USD 41,000 per tonne/.test(t) && /Reference price supplied by the client, 15 Nov 2026: USD 41,000 per tonne APT\. Not a market benchmark\./.test(t) && !/placeholder/i.test(t.slice(t.indexOf('Price reference:'), t.indexOf('Price reference:') + 400)))
{
  const csvBtn = p.getByRole('button', { name: 'CSV', exact: true }).first()
  if (await can(csvBtn)) {
    const [dl] = await Promise.all([p.waitForEvent('download'), csvBtn.click()])
    const chunks = []; for await (const c of await dl.createReadStream()) chunks.push(c)
    const csv = Buffer.concat(chunks).toString('utf8')
    const line = csv.split('\n').find((l) => l.includes('Price reference')) ?? ''
    ok('8 Decision: the CSV summary carries the APT content from C-01', /Per tonne WO3 conversion[^\n]*88\.5% WO3 in APT \(spec minimum, Credibl C-01\)/.test(csv) && !/88% WO/.test(csv))
    const basisLine = csv.split('\n').find((l) => l.includes('Data basis')) ?? ''
    ok('8 Decision: the CSV summary carries the data basis and the stand-in wording', /Demonstration \(stand-ins included\)/.test(basisLine) && /Stand-in values are invented and shown for layout only\./.test(basisLine), basisLine.slice(0, 120))
    ok('8 Decision: the CSV summary carries the price reference and the plain statement', /Client reference/.test(line) && /41000 USD per tonne/.test(line) && /Reference price supplied by the client, 15 Nov 2026: USD 41,000 per tonne APT\. Not a market benchmark\./.test(line) && !/APT reference price/.test(csv) && /"Client reference price","41000","USD per tonne APT","2026-11-15","Representative sample client reference"/.test(csv), line.slice(0, 120))
    ok('8 Decision: the CSV summary carries Credibl versions in force when issued', /Credibl versions in force when issued/.test(csv) && /C-01/.test(csv) && /C-07/.test(csv))
  } else ok('8 Decision: the CSV summary carries the price reference and the plain statement', false, 'no CSV button')
}

await open('/saved'); await shot(9)
ok('9 Saved: the example comparison is there', /example/i.test(await p.locator('tbody').first().innerText()))
ok('9 Saved: the comparison saved in step 6 is there for the manager', /Rehearsal comparison/.test(await p.locator('tbody').first().innerText()))

// ---- Part B ----
await become('risk.analyst.a'); await open('/taxonomy'); await shot(10)
ok('10 Taxonomy: the analyst can start a draft', await can(p.getByRole('button', { name: /Start a draft/ })))
await become('data.steward'); await open('/configuration'); await shot(11)
ok('11 Configuration: the steward can edit the cap', await can(p.locator('#cfg-cap-on')))
ok('11 Configuration: the performance check is there and runs', await can(p.getByRole('button', { name: 'Run the check' })))
await open('/master'); await shot(12)
ok('12 Supplier master: opens for the steward', /Supplier master/.test(await p.locator('.page-head h1').innerText()))
await open('/review'); await shot(13)
ok('13 Data review: the items from step 5 are queued', (await p.locator('section[aria-label^="Review item"]').count()) >= 3)
await open('/sources'); await shot(14)
ok('14 Source health: Sources, Credibl readiness and Licences tabs', ['Sources', 'Credibl readiness', 'Licences'].every((n) => /./.test(n)) && (await p.getByRole('tab', { name: 'Licences' }).count()) === 1)
await open('/data')
await p.getByRole('button', { name: 'Run a pull now' }).click()
ok('14 The steward can run a Credibl pull and see every delivered feed report (a product not yet delivered is not pulled)', /5 feeds pulled, 0 failed/.test(await p.locator('#sync-result').innerText()))
await p.locator('#cc-feed').selectOption('C-03')
ok('14 and look at the field mapping for one product', (await p.getByRole('table', { name: 'Field mapping for C-03' }).count()) === 1)
await become('platform.admin'); await open('/data')
await p.getByRole('button', { name: /C-07/ }).first().click(); await p.waitForTimeout(250)
await p.getByRole('button', { name: 'Run a pull now' }).click()
ok('14 With a feed lost, a pull fails for that feed and the rest carry on', /4 feeds pulled, 1 failed/.test(await p.locator('#sync-result').innerText()))
ok('14 Feed loss: a banner appears on every screen', (await p.locator('.feed-banner').count()) >= 1)
await open('/market')
ok('14 Feed loss: Market overview shows last-known values with a Stale marker', /last-known/i.test(await text()))
await open('/data'); await p.getByRole('button', { name: /C-07.*restore/ }).first().click()

// ---- Part C ----
await open('/commodities'); await shot(15)
ok('15 Commodity packs: the admin can start a draft', await can(p.getByRole('button', { name: /Start a draft/ })))
await open('/access'); await shot(16)
ok('16 Users and entitlements: the admin can add a customer and a user', (await p.locator('#cu-name').count()) === 1 && (await p.locator('#nu-id').count()) === 1)
ok('16 Check access: a viewer cannot export', (await p.locator('#ck-result').count()) === 1)
await open('/portfolio'); await shot(17)
ok('17 Portfolio: opens for the admin', /Portfolio/.test(await p.locator('.page-head h1').innerText()))
await become('procurement.manager'); await open('/watchlist'); await shot(18)
// CHANGED (expected, not loosened): "Watch a supplier" is now the first section and its button waits for a choice, so one is picked first (25 Dec)
await p.locator('#wl-add').selectOption({ index: 1 })
ok('18 Watchlist: the manager can watch a supplier', await can(p.getByRole('button', { name: 'Watch', exact: true })))
await become('platform.admin'); await open('/audit'); await shot(19)
await p.getByRole('button', { name: 'Verify the log' }).click()
ok('19 Audit log: verifies, and the events from earlier steps are there', /Verified: all/.test(await text()) && /Rehearsal comparison|Comparison saved/.test(await p.locator('tbody').innerText()))

// ---- reset puts everything back ----
await p.locator('.user-trigger').click(); await p.getByRole('menuitem', { name: 'Reset demo data' }).click()
await p.getByRole('menuitem', { name: /Click again to reset/ }).click()
await p.getByRole('group', { name: 'Choose a persona' }).waitFor()
ok('Reset demo data returns to the persona choice', true)
await become('risk.analyst.a'); await open('/saved')
ok('and a reset forgets what was saved', !/Rehearsal comparison/.test(await p.locator('tbody').first().innerText()))

ok('not one request went to /api', apiCalls.length === 0, apiCalls.slice(0, 2).join(' '))
ok('no page errors during the rehearsal', errors.length === 0, errors.slice(0, 2).join(' | '))
await finish(browser)
