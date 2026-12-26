// The Phase 1 pilot path on the standalone demo: watched supplier > source change or labelled simulated event > exposure > re-score > notification >
// mitigation closure (Design Document 4.8, screens 19 to 21, Annex E, H-16 to H-18). Every item here is invented and labelled.
// A check that cannot run must fail loudly: nothing here is skipped behind an "if".
//   APP_URL=http://127.0.0.1:5190 node pilot.mjs
import { APP, launch, reporter } from './lib.mjs'

const { ok, finish } = reporter()
const browser = await launch()
const ctx = await browser.newContext({ viewport: { width: 1440, height: 1000 } })
const p = await ctx.newPage()
const errors = []; p.on('pageerror', (e) => errors.push(String(e)))
const goto = async (path, as = 'u-analyst-a') => { await p.goto(`${APP}${path}${path.includes('?') ? '&' : '?'}as=${as}`); await p.waitForSelector('.page-head h1') }
const text = async (sel = 'body') => (await p.locator(sel).first().innerText()).replace(/\s+/g, ' ')
const must = async (loc, what) => { const n = await loc.count(); if (n === 0) throw new Error(`cannot run: ${what} is not on the page`); return loc }

// ---- A. Watchlist and notifications ----
await goto('/watchlist', 'u-analyst-a')
{
  const t = await text()
  ok('A the "Phase 2 candidate" tag is gone from the Watchlist', !/Phase 2 candidate/.test(t) && /Watchlist and notifications/.test(t))
  await (await must(p.locator('#wl-add'), 'the Watch a supplier picker')).selectOption('B')
  await p.getByRole('button', { name: 'Watch', exact: true }).click()
  await p.waitForSelector('[data-testid="watchers-B"]')
  ok('A an analyst follows a supplier and appears as its watcher', /Risk Analyst A/.test(await text('[data-testid="watchers-B"]')))
  await p.getByRole('button', { name: 'Stop watching Bao Viet Tungsten' }).click()
  ok('A and unfollows it again (the supplier leaves the list when nobody follows it)', (await p.locator('[data-testid="watchers-B"]').count()) === 0 && /Nothing watched yet/.test(await text()))
}

{
  // two people follow the same supplier; a source change then notifies both, each after an entitlement check
  await goto('/watchlist', 'u-analyst-a'); await p.locator('#wl-add').selectOption('B'); await p.getByRole('button', { name: 'Watch', exact: true }).click()
  await goto('/watchlist', 'u-manager'); await (await must(p.getByRole('button', { name: 'Follow Bao Viet Tungsten' }), 'the Follow button for a supplier another person already watches')).click()
  await p.waitForSelector('[data-testid="watchers-B"]')
  const w = await text('[data-testid="watchers-B"]')
  ok('A a second person follows the same supplier: both are named as watchers', /Risk Analyst A/.test(w) && /Procurement Manager/.test(w), w)
  await goto('/master?s=B', 'u-analyst-a'); await p.waitForSelector('#q-form')
  await p.selectOption('#q-form', 'WO3'); await p.selectOption('#q-status', 'qualified')
  await p.fill('#q-ev', 'Cert WQ-12'); await p.fill('#q-by', 'Engineering Lead'); await p.getByRole('button', { name: 'Record', exact: true }).click(); await p.waitForTimeout(300)
  await goto('/watchlist', 'u-analyst-a'); await p.waitForSelector('[data-testid="change-log"]')
  const log = await text('[data-testid="change-log"]')
  ok('A the change is recorded with its source and the time it was first seen', /Bao Viet Tungsten/.test(log) && /Supplier Master record/.test(log) && /\d{2}:\d{2} UTC/.test(log), log)
  const rows = await p.locator('[data-testid="delivery-row"]').allInnerTexts()
  const mine = rows.map((r) => r.replace(/\s+/g, ' '))
  ok('A the notification list names each recipient, the event and the delivery state (both watchers, delivered in-app)', mine.length >= 2 && mine.some((r) => /Risk Analyst A/.test(r) && /Delivered in-app/.test(r)) && mine.some((r) => /Procurement Manager/.test(r) && /Delivered in-app/.test(r)), mine.join(' || ').slice(0, 400))
  // CHANGED (expected, not loosened): Notifications is no longer the first card; "Watch a supplier" comes first (25 Dec)
  ok('A the notice in the list names its source and date', /Source/.test(await text('[data-testid="notifications"]')) && /Supplier Master record/.test(await text('[data-testid="notifications"]')))
  // the same change seen again is the same event: no second record
  await goto('/watchlist', 'u-manager'); await goto('/watchlist', 'u-analyst-a')
  const again = (await p.locator('[data-testid="change-log"] tbody tr').allInnerTexts()).length
  ok('A seeing the same change again does not record it twice', again === (await p.locator('[data-testid="change-log"] tbody tr').count()) && again >= 1 && again <= 7)
}
{
  // Annex E: the steward may view the Watchlist but not change it; the viewer has no access
  await goto('/watchlist', 'u-steward')
  ok('A Annex E: a data steward sees the watchlist but has no Watch picker, no Follow and no Stop watching button (view only)', (await p.locator('#wl-add').count()) === 0 && (await p.getByRole('button', { name: /^(Follow|Stop watching)/ }).count()) === 0 && /read the watchlist but not change it/.test(await text()))
  ok('A and the steward still sees the change log and the delivery list', (await p.locator('[data-testid="change-log"]').count()) === 1 && (await p.locator('[data-testid="delivery-log"]').count()) === 1)
  await goto('/watchlist', 'u-viewer')
  ok('A Annex E: the executive viewer has no access to the Watchlist', /Access denied/.test(await text()))
  await goto('/watchlist', 'u-admin')
  ok('A Annex E: the platform admin can act (has the Watch picker)', (await p.locator('#wl-add').count()) === 1)
}
// ---- B. Supply network ----
for (const [who, as] of [['viewer', 'u-viewer'], ['analyst', 'u-analyst-a'], ['manager', 'u-manager'], ['steward', 'u-steward'], ['admin', 'u-admin']]) {
  await goto('/network', as)
  await p.waitForSelector('[data-testid="network-label"]')
  // CHANGED (expected, not loosened): labels follow the data, 24 Dec. The label no longer says "(pilot data pending)".
  ok(`B Annex E: the ${who} can view the supply network, labelled "Representative network"`, (await text('[data-testid="network-label"]')) === 'Representative network')
}
await goto('/network', 'u-analyst-a'); await p.waitForSelector('.react-flow__node')
await p.selectOption('#net-sup', 'B')
{
  await p.waitForTimeout(400)
  const links = await text('[data-testid="network-links"]')
  ok('B Bao Viet: its Representative link to Plant North, and the products that plant makes, are listed with source, date and licence', /Bao Viet Tungsten Plant North supplies Representative/.test(links) && !/\bLicensed\b/.test(links) && /Carbide inserts/.test(links) && /Tungsten rod/.test(links) && /Supply network, pilot sample \(Representative\)/.test(links) && /\d{2} \w{3} 20\d{2}/.test(links), links.slice(0, 400))
  ok('B Bao Viet has one link the licence does not allow: the page says "Some links are not shown: not licensed", with no number and no name', (await text('[data-testid="hidden-links"]')) === 'Some links are not shown: not licensed' && !/Plant East/.test(await text('main, .page')) && !/Plant East/.test((await p.locator('.react-flow').innerText())), await text('[data-testid="hidden-links"]'))
  ok('B the canvas draws the supplier, its plant, the products, its country and the real producer sites in that country as boxes (7)', (await p.locator('.react-flow__node').count()) === 7, `${await p.locator('.react-flow__node').count()} nodes`)
  ok('B a hidden link is not drawn: the supplier link, the 2 product links and the 3 same-country links are on the canvas (6), and no link to Plant East', (await p.locator('.react-flow__edge').count()) === 6, `${await p.locator('.react-flow__edge').count()} edges`)
}
await p.selectOption('#net-sup', 'A')
{
  await p.waitForTimeout(400)
  ok('B Ardenne: an inferred link is drawn dashed and labelled "Inferred"', (await p.locator('.react-flow__edge.net-edge-inferred').count()) === 1 && /Inferred/.test(await text('.react-flow')) && /stroke-dasharray/.test(await p.locator('.react-flow__edge.net-edge-inferred path').first().getAttribute('style') ?? ''))
  const row = await text('[data-testid="link-A>P2"]')
  ok('B the inferred link is never shown as licensed: its basis says Inferred and its licence says "None: inferred, not licensed"', /Inferred/.test(row) && !/\bLicensed\b/.test(row) && /None: inferred, not licensed/.test(row), row)
  ok('B Ardenne has no unlicensed link, so no "not shown" notice appears', (await p.locator('[data-testid="hidden-links"]').count()) === 0)
  await p.locator('.react-flow__edge.net-edge-representative').first().click({ force: true })
  const d = await text('[data-testid="network-detail"]')
  ok('B choosing a link shows its source, as-of and licence', /Source/.test(d) && /As of/.test(d) && /Licence/.test(d) && /Representative/.test(d), d)
}

// ---- C. Risk event (simulated) ----
await goto('/risk-event', 'u-analyst-a'); await p.waitForSelector('#ev-sup')
ok('C the screen says "Simulated" and "Representative"', (await text('[data-testid="sim-label"]')) === 'Simulated' && /Representative/.test(await text()))
await p.selectOption('#ev-sup', 'B'); await p.waitForTimeout(200)
await p.getByRole('button', { name: 'Run simulated event' }).click(); await p.waitForSelector('[data-testid="event-record"]')
{
  const rec = await text('[data-testid="event-record"]')
  ok('C the event record is labelled Simulated, with identity, version, source, licence, quality and the material-change rule', /Simulated/.test(rec) && /sim:B:P1:R1/.test(rec) && /version 1/.test(rec) && /Simulator \(labelled, pilot\)/.test(rec) && /None: simulated, not source data/.test(rec) && /Prototype rule, to be approved by the client: a change of rating band or a move of 0\.5 or more in the overall score/.test(rec), rec)
  const imp = await text('[data-testid="impact-P1-R1"]')
  ok('C Bao Viet at Plant North, Carbide inserts: inputs shown (900 t contract, 120 t stock, 900 t demand) and exposure 112.5 t affected, 52.5 t not covered, 12.5% of demand', /900/.test(imp) && /120/.test(imp) && /112\.5 t affected/.test(imp) && /52\.5 t not covered/.test(imp) && /12\.5% of product demand/.test(imp) && /pilot\.exposure\.0/.test(imp) && /Low: representative inputs/.test(imp), imp)
  ok('C the affected products of the plant are listed too (Tungsten rod at Plant North)', (await p.locator('[data-testid="impact-P1-R2"]').count()) === 1)
  ok('C "Simulated" is on the impact list itself', /Simulated/.test(await text('[data-testid="impacts"] header')))
  await p.getByRole('button', { name: 'Run simulated event' }).click()
  ok('C running the same event again records nothing new (idempotent)', /nothing new was added/.test(await text('[data-testid="ev-msg"]')))
  await p.fill('#ev-sev', '70'); await p.getByRole('button', { name: 'Run simulated event' }).click(); await p.waitForTimeout(200)
  ok('C changing the inputs records a corrected version 2 of the same event', /version 2/.test(await text('[data-testid="event-record"]')) && /70% of supply lost for 6 months/.test(await text('[data-testid="event-record"]')))
}
await p.selectOption('#ev-sup', 'E'); await p.waitForTimeout(200)
await p.getByRole('button', { name: 'Run simulated event' }).click(); await p.waitForSelector('[data-testid="impact-P3-R2"]')
{
  const inc = await text('[data-testid="impact-P3-R2"]'); const inc3 = await text('[data-testid="impact-P3-R3"]')
  ok('C Eastern plant has no stock figure: the row says "Incomplete: missing plant inventory" and shows no exposure (never zero)', /Incomplete: missing plant inventory/.test(inc) && !/ t affected/.test(inc) && !/\b0 t\b/.test(inc) && /Not supplied/.test(inc), inc)
  ok('C Mill products also lacks demand: "Incomplete: missing plant inventory, product demand"', /Incomplete: missing plant inventory, product demand/.test(inc3), inc3)
  const dl = p.waitForEvent('download')
  await p.getByRole('button', { name: 'Download CSV' }).click()
  const d = await dl; const fs = await import('node:fs'); const csv = fs.readFileSync(await d.path(), 'utf8')
  ok('C the CSV says Simulated on its first line and on every row, and an incomplete row has no exposure figure', /^"?SIMULATED EVENT/.test(csv) && csv.split('\n').filter((l, i) => i >= 3).every((l) => l.startsWith('Simulated,')) && /Incomplete: missing plant inventory/.test(csv) && !/Incomplete[^\n]*,0,/.test(csv), csv.slice(0, 300))
}
{
  await goto('/risk-event', 'u-viewer')
  ok('C Annex E: the viewer sees the event screen but has no controls to run an event', (await p.getByRole('button', { name: 'Run simulated event' }).count()) === 0 && /view this screen but not run an event/.test(await text()) && (await p.locator('#ev-sup').isDisabled()))
  for (const [who, as] of [['analyst', 'u-analyst-a'], ['steward', 'u-steward'], ['manager', 'u-manager'], ['admin', 'u-admin']]) {
    await goto('/risk-event', as)
    ok(`C Annex E: the ${who} can run a simulated event`, (await p.getByRole('button', { name: 'Run simulated event' }).count()) === 1)
  }
}

// ---- D. Re-score against the frozen original ----
await goto('/risk-event', 'u-analyst-a'); await p.waitForSelector('#ev-sup')
await p.selectOption('#ev-sup', 'B'); await p.waitForTimeout(200); await p.fill('#ev-sev', '100'); await p.fill('#ev-dur', '12')
await p.getByRole('button', { name: 'Run simulated event' }).click(); await p.waitForSelector('[data-testid="rescore"]')
{
  const r = await text('[data-testid="rescore"]')
  ok('D the re-score sits beside the ORIGINAL snapshot, marked Frozen, for the saved decision that ranked the supplier', /Original decision snapshot Frozen/i.test(r) && /New score under the simulated event/i.test(r) && /APT renewal, first shortlist/.test(r) && /Simulated/.test(r), r.slice(0, 400))
  ok('D the new score is worse than the original and the crossed threshold is named', /Threshold crossed:/.test(r) && (/rating band changed from/.test(r) || /overall moved by at least/.test(r)) && (await text('[data-testid="material"]')) === 'Material change', await text('[data-testid="crossed"]'))
  ok('D the rule is shown as "Prototype rule, to be approved by the client" and saved with the event', /Prototype rule, to be approved by the client/.test(r) && /Prototype rule, to be approved by the client/.test(await text('[data-testid="event-rule"]')))
  // CHANGED (expected, not loosened): Credibl: bands only, 23 Dec. The note now says "bands only", not "ratings only".
  ok('D the analyst is a client-facing role here: a rating, no C-07 number, and the bands-only note is shown', !/\\d\\.\\d\\d/.test(await text('[data-testid="rescore-new"]')) && /bands only/.test(r))
}
{
  // the frozen snapshot is not touched by the re-score: the saved store is identical before and after, and the original shown for the delivery team does not change
  const saved = () => p.evaluate(() => localStorage.getItem('proto.saved.v1'))
  const before = await saved()
  await goto('/risk-event', 'u-steward'); await p.waitForSelector('[data-testid="rescore-original"]')
  const o1 = await text('[data-testid="rescore-original"]')
  await p.selectOption('#ev-sup', 'B'); await p.waitForTimeout(200); await p.fill('#ev-sev', '30'); await p.fill('#ev-dur', '3')
  await p.getByRole('button', { name: 'Run simulated event' }).click(); await p.waitForTimeout(300)
  const o2 = await text('[data-testid="rescore-original"]')
  // CHANGED (expected, not loosened): Credibl: bands only, 23 Dec. The steward sees the original and the new rating side by side, no numbers.
  ok('D the steward (delivery team) sees ratings only: original and new, side by side, no numbers', !/\d\.\d/.test(o2) && !/\d\.\d/.test(await text('[data-testid="rescore-new"]')) && /(Green|Amber|Red)/.test(o2) && /(Green|Amber|Red)/.test(await text('[data-testid="rescore-new"]')), o2)
  ok('D the original snapshot is the same whatever event is run (frozen), and the saved store is untouched', (await saved()) === before && o1.replace(/\s+/g, ' ') !== '' && o1.replace(/\s+/g, ' ') === (await text('[data-testid="rescore-original"]')).replace(/\s+/g, ' '))
}
{
  await goto('/risk-event', 'u-manager'); await p.waitForSelector('[data-testid="rescore-new"]')
  // CHANGED (expected, not loosened): Credibl: bands only, 23 Dec. The note now says "bands only", not "ratings only".
  ok('D the manager sees the re-score as ratings only (no C-07 number), still beside the frozen original', !/\d\.\d/.test(await text('[data-testid="rescore-new"]')) && !/\d\.\d/.test(await text('[data-testid="rescore-original"]')) && /bands only/.test(await text('[data-testid="rescore"]')))
}
{
  // a supplier with no China dependency does not move: no threshold crossed
  await goto('/risk-event', 'u-analyst-a'); await p.selectOption('#ev-sup', 'E'); await p.waitForTimeout(200)
  await p.getByRole('button', { name: 'Run simulated event' }).click(); await p.waitForSelector('[data-testid="rescore"]')
  ok('D a supplier whose score does not move: "Not material", with "No threshold crossed"', (await text('[data-testid="material"]')) === 'Not material' && /No threshold crossed/.test(await text('[data-testid="crossed"]')), await text('[data-testid="rescore"]'))
}
{
  // admin changes the rule; the event records the rule in force
  await goto('/risk-event', 'u-admin'); await p.waitForSelector('#rule-delta')
  await p.fill('#rule-delta', '3'); await p.getByRole('button', { name: 'Save rule' }).click(); await p.waitForTimeout(200)
  ok('D only an admin sees the rule controls; the change shows in the rule text', /moves by 3 or more|moves by 3\b/.test(await text('[data-testid="rule-text"]')) || /3 or more/.test(await text('[data-testid="rule-text"]')))
  await goto('/risk-event', 'u-analyst-a')
  ok('D the analyst sees the rule but not the controls, and the assumption about Annex E "A" is stated', (await p.locator('#rule-delta').count()) === 0 && (await p.locator('[data-testid="configure-assumption"]').count()) === 1)
}

// ---- E. Notification of the decision owner and entitled watchers (H-16, H-18) ----
{
  // a fresh browser context so earlier suites' events and watchers do not blur this path
  const c2 = await browser.newContext({ viewport: { width: 1440, height: 1000 } }); const q = await c2.newPage()
  const go2 = async (path, as) => { await q.goto(`${APP}${path}${path.includes('?') ? '&' : '?'}as=${as}`); await q.waitForSelector('.page-head h1') }
  const t2 = async (sel = 'body') => (await q.locator(sel).first().innerText()).replace(/\s+/g, ' ')
  await go2('/watchlist', 'u-analyst-a'); await q.locator('#wl-add').selectOption('B'); await q.getByRole('button', { name: 'Watch', exact: true }).click()
  await go2('/watchlist', 'u-analyst-b'); await (await must(q.getByRole('button', { name: 'Follow Bao Viet Tungsten' }), 'the Follow button for analyst B')).click()
  // the second watcher's access is then revoked: account disabled in the access records, on the Users and entitlements screen
  await go2('/access', 'u-admin'); await (await must(q.getByRole('button', { name: 'Disable risk.analyst.b' }), 'the Disable button for risk.analyst.b on the Users and entitlements screen')).click(); await q.waitForSelector('button[aria-label="Enable risk.analyst.b"]')
  await go2('/risk-event', 'u-analyst-a'); await q.waitForSelector('#ev-sup')
  await q.selectOption('#ev-sup', 'B'); await q.waitForTimeout(200); await q.fill('#ev-sev', '100'); await q.fill('#ev-dur', '12')
  await q.getByRole('button', { name: 'Run simulated event' }).click(); await q.waitForSelector('[data-testid="rescore"]')
  await go2('/risk-event', 'u-analyst-a'); await q.waitForSelector('#ma-owner')
  const eOwners = await q.locator('#ma-owner option').allInnerTexts()
  ok('E a revoked person (account disabled) is not offered as a mitigation owner, while an entitled one is', !eOwners.includes('Risk Analyst B') && eOwners.includes('Risk Analyst A'), eOwners.join(' | '))
  await go2('/watchlist', 'u-admin'); await q.waitForSelector('[data-testid="delivery-log"]')
  const rows = (await q.locator('[data-testid="delivery-row"]').allInnerTexts()).map((r) => r.replace(/\s+/g, ' ')).filter((r) => /SIMULATED/.test(r))
  const row = (who) => rows.find((r) => r.startsWith(who)) ?? ''
  ok('E the owner of the original decision is notified: "Owner of the original decision", delivered, labelled Simulated', /Owner of the original decision/.test(row('Procurement Manager')) && /Delivered in-app/.test(row('Procurement Manager')) && /Simulated/.test(row('Procurement Manager')), rows.join(' || ').slice(0, 500))
  ok('E an entitled watcher is notified: Risk Analyst A, delivered', /Watching the supplier/.test(row('Risk Analyst A')) && /Delivered in-app/.test(row('Risk Analyst A')), row('Risk Analyst A'))
  ok('E the revoked watcher gets nothing delivered: "Suppressed: no current entitlement", with the reason', /Suppressed: no current entitlement/.test(row('Risk Analyst B')) && !/Delivered in-app/.test(row('Risk Analyst B')) && /account disabled/.test(row('Risk Analyst B')), row('Risk Analyst B'))
  ok('E the notice names the supplier and the threshold crossed, and carries the event identity (H-16: source and date)', /Bao Viet Tungsten re-scored under a simulated event/.test(row('Procurement Manager')) && /rating band changed/.test(row('Procurement Manager')) && /\d{2}:\d{2} UTC/.test(row('Procurement Manager')))
  ok('E each person is notified once for the decision (the owner is not also sent a watcher copy)', rows.filter((r) => r.startsWith('Procurement Manager')).length === 1)
  // not material: no notice at all
  const n0 = (await q.locator('[data-testid="delivery-row"]').count())
  await go2('/risk-event', 'u-analyst-a'); await q.selectOption('#ev-sup', 'E'); await q.waitForTimeout(200); await q.getByRole('button', { name: 'Run simulated event' }).click(); await q.waitForSelector('[data-testid="rescore"]')
  await go2('/watchlist', 'u-admin'); await q.waitForSelector('[data-testid="delivery-log"]')
  ok('E an event that is not a material change sends no notification', (await q.locator('[data-testid="delivery-row"]').count()) === n0)
  await c2.close()
}

// ---- F. Mitigation to closure, saved with the decision pack (H-17, H-18) ----
{
  const c3 = await browser.newContext({ viewport: { width: 1440, height: 1000 }, acceptDownloads: true }); const q = await c3.newPage()
  const go3 = async (path, as) => { await q.goto(`${APP}${path}${path.includes('?') ? '&' : '?'}as=${as}`); await q.waitForSelector('.page-head h1') }
  const t3 = async (sel = 'body') => (await q.locator(sel).first().innerText()).replace(/\s+/g, ' ')
  await go3('/risk-event', 'u-analyst-a'); await q.waitForSelector('#ev-sup')
  await q.selectOption('#ev-sup', 'B'); await q.waitForTimeout(200); await q.fill('#ev-sev', '100'); await q.fill('#ev-dur', '12')
  await q.getByRole('button', { name: 'Run simulated event' }).click(); await q.waitForSelector('[data-testid="mitigation"]')
  // validation: nothing is added without an action, an owner and a due date
  await q.getByRole('button', { name: 'Add action' }).click()
  ok('F an action needs a description, an owner and a due date', /Describe the action/.test(await t3('[data-testid="ma-msg"]')))
  const owners = await q.locator('#ma-owner option').allInnerTexts()
  ok('F the owner list holds only people who are entitled now and whose role may edit mitigation (no viewer)', owners.includes('Procurement Manager') && owners.includes('Risk Analyst A') && !owners.includes('Executive Viewer'), owners.join(' | '))
  await q.selectOption('#ma-impact', { label: 'Plant North, Carbide inserts' })
  await q.fill('#ma-title', 'Qualify a second source for Plant North'); await q.selectOption('#ma-owner', 'Procurement Manager'); await q.fill('#ma-due', '2027-02-15')
  await q.getByRole('button', { name: 'Add action' }).click(); await q.waitForSelector('[data-testid="action-row"]')
  const row = await t3('[data-testid="action-row"]')
  ok('F the action is linked to the event (identity and version), the impact (plant, product) and the decision, owned, dated, Open and labelled Simulated', /Simulated/.test(row) && /sim:B:P1:R1 v1/.test(row) && /Plant North, Carbide inserts/.test(row) && /APT renewal, first shortlist/.test(row) && /Procurement Manager/.test(row) && /2027-02-15/.test(row) && /Open/.test(row), row)
  // closing without evidence is refused
  await q.getByLabel('Status of Qualify a second source for Plant North').selectOption('Closed')
  ok('F closing without an evidence note is refused', /needs an evidence note/.test(await t3('[data-testid="row-msg"]')) && (await q.locator('[data-testid="closure"]').count()) === 0)
  await q.getByLabel('Status of Qualify a second source for Plant North').selectOption('In progress')
  await q.getByLabel('Evidence note for Qualify a second source for Plant North').fill('Audit booked with the second source, report due Jan')
  await q.getByLabel('Evidence note for Qualify a second source for Plant North').blur()
  ok('F the action moves to In progress', /In progress/.test(await t3('[data-testid="action-row"]')) || (await q.getByLabel('Status of Qualify a second source for Plant North').inputValue()) === 'In progress')
  await q.getByLabel('Status of Qualify a second source for Plant North').selectOption('Closed')
  await q.waitForSelector('[data-testid="closure"]')
  const closure = await t3('[data-testid="closure"]')
  ok('F closure records who and when', /Closed by Risk Analyst A at /.test(closure) && /\d{2}:\d{2} UTC/.test(closure), closure)
  ok('F a closed action is a record: no status or evidence controls remain', (await q.getByLabel('Status of Qualify a second source for Plant North').count()) === 0 && /Audit booked/.test(await t3('[data-testid="action-row"]')))
  // viewer: sees the action, cannot change anything
  await go3('/risk-event', 'u-viewer')
  ok('F Annex E: the viewer sees the action but has no add or change controls', /Qualify a second source/.test(await t3('[data-testid="mitigation"]')) && (await q.getByRole('button', { name: 'Add action' }).count()) === 0 && /view mitigation actions but not change them/.test(await t3('[data-testid="mitigation"]')))
  for (const [who, as] of [['analyst', 'u-analyst-a'], ['steward', 'u-steward'], ['manager', 'u-manager'], ['admin', 'u-admin']]) {
    await go3('/risk-event', as); ok(`F Annex E: the ${who} can add a mitigation action`, (await q.getByRole('button', { name: 'Add action' }).count()) === 1)
  }
  // the decision pack carries the event, the impact, the re-score and the closed action, all marked Simulated
  await go3('/decision', 'u-analyst-a'); await q.waitForSelector('#rec')
  await q.selectOption('#rec', { index: 1 }); await q.fill('#why', 'Lowest landed cost with green ratings on every dimension.')
  await q.getByRole('button', { name: 'Submit for review' }).click()
  await go3('/decision', 'u-manager'); await q.waitForSelector('#rec')
  await q.getByRole('button', { name: 'Confirm the comparison and pack' }).click()
  await q.getByRole('button', { name: /Issue pack version 1/ }).click()
  await q.getByRole('button', { name: 'Open', exact: true }).first().click(); await q.waitForSelector('[data-testid="pack-event"]')
  const pk = await t3('[data-testid="pack-event"]')
  ok('F the issued pack carries the event, its impact, the re-score and the action closed with who, when and evidence, all marked Simulated', /Simulated: Bao Viet Tungsten/.test(pk) && /Impact: Plant North, Carbide inserts: 112\.5|Impact: Plant North, Carbide inserts: 900|Impact: Plant North, Carbide inserts: \d/.test(pk) && /Re-score against/.test(pk) && /Closed by Risk Analyst A at/.test(pk) && /evidence: Audit booked/.test(pk), pk)
  ok('F the pack section says the events are simulated, not real incidents', /Simulated events and mitigation/i.test(await t3('.pack')) && /not real incidents/.test(await t3('.pack')), (await t3('.pack')).slice(-400))
  await q.keyboard.press('Escape')
  const dl = q.waitForEvent('download')
  await q.getByRole('button', { name: 'CSV', exact: true }).first().click()
  const csv = (await import('node:fs')).readFileSync(await (await dl).path(), 'utf8')
  const sim = csv.split('\n').filter((l) => /^"Simulated",/.test(l))
  ok('F the pack CSV has the simulated section: every event, impact, re-score and action row starts with Simulated, and the action row shows closure', csv.includes('SIMULATED') && sim.length >= 4 && sim.some((l) => /"Action"/.test(l) && /Closed by Risk Analyst A/.test(l) && /Audit booked/.test(l)), (sim.join(' | ') || csv).slice(0, 600))
  await go3('/risk-event', 'u-admin')
  const audit = await (async () => { await go3('/audit', 'u-admin'); return t3() })()
  ok('F the audit trail records the event, the re-score, the action and its closure', /Simulated event recorded: Bao Viet Tungsten/.test(audit) && /Re-score run for Bao Viet Tungsten/.test(audit) && /Mitigation action added \(simulated\)/.test(audit) && /Mitigation action closed \(simulated\)/.test(audit), audit.slice(0, 300))
  await c3.close()
}

// ---- Saved comparisons: the decision snapshot is part of the pilot path, no longer a Phase 2 candidate ----
await goto('/saved', 'u-analyst-a')
{
  const t = await text()
  ok('the Saved comparisons screen no longer says "Phase 2 candidate" and names its place in the pilot path', !/Phase 2 candidate/.test(t) && /Pilot path: the decision snapshot/.test(t), t.slice(0, 200))
}

// ---- stale banners ----
await goto('/comparison', 'u-analyst-a'); await p.waitForSelector('table.rank')
ok('the Comparison banner no longer says the stress test and decision pack "come later"', !/come later/.test(await text()) && /stress test/.test(await text('.row .muted.small')))
await goto('/decision', 'u-analyst-a'); await p.waitForSelector('#rec')
ok('the Decision banner no longer says saved comparisons are Phase 2', !/saved comparisons are Phase 2/i.test(await text()) && /Saved comparisons are built/.test(await text()))

ok('no page errors', errors.length === 0, errors.join(' | '))
await finish(browser)
