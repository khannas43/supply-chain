// Story mode, on the standalone demo build: eleven steps in a Guided path and an Explore menu over the real screens, an evidence strip on every step,
// stand-ins that stay labelled, role handling, keyboard use, resume, a theme switch in the middle, and "it writes nothing by itself".
// The expected values are written out here independently of the code. A check that cannot run throws.
//   APP_URL=http://127.0.0.1:5190 node story.mjs
import { APP, launch, reporter } from './lib.mjs'

const { ok, finish } = reporter()
const browser = await launch()
const problems = []

// stage, title, screen path, the basis chips the step's evidence must show, and a phrase its evidence must contain
const STEPS = [
  ['Map', 'The tungsten market today', '/market', ['Real'], /USGS Mineral Commodity Summaries/],
  ['Map', 'Who could supply us', '/suppliers', ['Real', 'Representative'], /Stand-in: the sanctions product is not used in this score/],
  ['Map', 'How they connect', '/network', ['Real', 'Representative'], /applies no mask today/],
  ['Sense', 'A simulated event hits a supplier', '/risk-event', ['Simulated', 'Representative'], /marked Simulated on every screen/],
  ['Sense', 'Who is told, and the entitlement check', '/watchlist', ['Simulated', 'Representative'], /A watcher added after the event is recorded is not told/],
  ['Decide', 'What we need to buy', '/requirement', ['Representative'], /Representative sample client reference/],
  ['Decide', 'What the suppliers quote', '/data', ['Representative', 'Real'], /sample quote file/],
  // CHANGED (expected, not loosened): no supplier is called excluded or withheld on screen now; the step says which are not scored
  ['Decide', 'How they rank, and which are not scored', '/comparison', ['Representative'], /Stand-in values are invented and shown for layout only/],
  ['Decide', 'Does the answer survive?', '/stress', ['Simulated', 'Representative'], /China export-licence tightening/],
  ['Decide', 'The recommendation and the decision pack', '/decision', ['Representative'], /delivery team’s second person[\s\S]*Formal client approval is Phase 2/],
  ['Act', 'The mitigation, to closure', '/risk-event', ['Simulated'], /Closing needs evidence/],
]
const LOCKED = { viewer: [5, 7, 10], manager: [7], analyst: [] }
const PERSONA = { viewer: 'u-viewer', manager: 'u-manager', analyst: 'u-analyst-a' }

const newPage = async (theme = 'dark', persona = 'u-analyst-a', start = '/market') => {
  const ctx = await browser.newContext({ viewport: { width: 1440, height: 1000 } })
  await ctx.addInitScript((t) => localStorage.setItem('proto.theme.v1', t), theme)
  const p = await ctx.newPage()
  p.on('pageerror', (e) => problems.push('pageerror: ' + String(e).slice(0, 160)))
  p.on('console', (m) => { if (['error', 'warning'].includes(m.type())) problems.push(`${m.type()}: ${m.text().slice(0, 160)}`) })
  await p.goto(`${APP}${start}${start.includes('?') ? '&' : '?'}as=${persona}`); await p.waitForSelector('.page, .page-head')
  return { ctx, p }
}
// CHANGED (expected, not loosened): Story mode removed from the menu, 25 Dec; it starts from /story
const openStory = async (p, q = '') => { await p.evaluate((q) => { history.pushState({}, '', '/story' + q); dispatchEvent(new PopStateEvent('popstate')) }, q); await p.waitForTimeout(350) }
const startStory = async (p, mode) => { await openStory(p); await p.getByTestId(`story-start-${mode}`).click(); await p.waitForSelector('[data-testid=story-bar]'); await p.waitForTimeout(500) }
const barView = (p) => p.evaluate(() => { const bar = document.querySelector('[data-testid=story-bar]'); const r = bar.getBoundingClientRect(); const row = bar.querySelector('.story-meta').getBoundingClientRect(); return { top: Math.round(r.top), rowTop: Math.round(row.top), rowBottom: Math.round(row.bottom), vh: innerHeight, scrollY: Math.round(scrollY) } })
const stepNo = async (p) => Number((await p.getByTestId('story-bar').getAttribute('data-step')))
const pilot = (p) => p.evaluate(() => JSON.parse(localStorage.getItem('proto.pilot.v1') ?? '{"events":[],"actions":[],"notifications":[],"watches":[]}'))
const auditLen = (p) => p.evaluate(() => { try { return JSON.parse(localStorage.getItem('proto.audit.v1') ?? '[]').length ?? (JSON.parse(localStorage.getItem('proto.audit.v1')).entries?.length ?? 0) } catch { return -1 } })

// ===== A. no menu entry; /story opens the start dialog, for every role =====
// all five roles (PERSONA, used by the other sections, holds three)
const ALL_ROLES = { ...PERSONA, steward: 'u-steward', admin: 'u-admin' }
for (const [role, id] of Object.entries(ALL_ROLES)) {
  const { ctx, p } = await newPage('dark', id)
  const inMenu = await p.locator('nav, .sidebar, aside').first().innerText().catch(() => '')
  const noEntry = (await p.getByTestId('story-menu').count()) === 0 && !/Story mode|Resume story/.test(inMenu) && (await p.locator('.nav-story').count()) === 0
  ok(`A ${role}: the left menu has no Story mode entry`, noEntry, inMenu.slice(0, 80))
  await openStory(p)
  const vis = await p.getByTestId('story-start').isVisible()
  const both = (await p.getByTestId('story-start-guided').count()) === 1 && (await p.getByTestId('story-start-explore').count()) === 1
  ok(`A ${role}: /story opens a dialog with Guided and Explore`, vis && both && new URL(p.url()).pathname === '/story')
  await p.keyboard.press('Escape'); await p.waitForTimeout(300)
  ok(`A ${role}: Escape closes it and leaves /story`, !(await p.getByTestId('story-start').isVisible()) && new URL(p.url()).pathname !== '/story')
  await ctx.close()
}
// a typed address: a real page load, the persona added as as=
{
  const { ctx, p } = await newPage('dark', 'u-analyst-a')
  await p.goto(`${APP}/story?as=u-analyst-a`); await p.waitForSelector('[data-testid=story-start]'); await p.waitForTimeout(300)
  ok('A typed /story (page load) opens the start dialog with Guided and Explore', await p.getByTestId('story-start').isVisible() && (await p.getByTestId('story-start-guided').count()) === 1 && (await p.getByTestId('story-start-explore').count()) === 1 && new URL(p.url()).pathname === '/story')
  await p.goto(`${APP}/story?step=3&as=u-analyst-a`); await p.waitForSelector('[data-testid=story-bar]'); await p.waitForTimeout(500)
  ok('A typed /story?step=3 (page load) opens step 3 on /network', (await stepNo(p)) === 3 && new URL(p.url()).pathname === '/network')
  await ctx.close()
}
{
  const { ctx, p } = await newPage('dark', 'u-analyst-a')
  await openStory(p, '?step=3'); await p.waitForSelector('[data-testid=story-bar]'); await p.waitForTimeout(400)
  ok('A /story?step=3 opens step 3 on its screen', (await stepNo(p)) === 3 && new URL(p.url()).pathname === '/network')
  await ctx.close()
}
{
  const { ctx, p } = await newPage('dark', 'u-viewer')
  await openStory(p, '?step=5'); await p.waitForSelector('[data-testid=story-bar]'); await p.waitForTimeout(400)
  ok('A /story?step=5 for a role that may not see the step shows the locked card', (await stepNo(p)) === 5 && new URL(p.url()).pathname === '/story/locked/5' && (await p.getByTestId('story-locked').count()) === 1)
  await ctx.close()
}

// ===== B. Guided: every step, its screen, caption, progress and evidence =====
{
  const { ctx, p } = await newPage('dark', 'u-analyst-a')
  const before = await pilot(p)
  const decisionBefore = await p.evaluate(() => localStorage.getItem('proto.decision.v2'))
  await startStory(p, 'guided')
  ok('B Guided starts on step 1 with no Back', (await stepNo(p)) === 1 && (await p.getByTestId('story-back').isDisabled()))
  for (let n = 1; n <= 11; n++) {
    const [stage, title, path, bases, phrase] = STEPS[n - 1]
    const bar = p.getByTestId('story-bar')
    const ev = (await p.getByTestId('story-evidence').innerText()).replace(/\s+/g, ' ')
    const items = await p.getByTestId('story-ev-item').allInnerTexts()
    const chips = await p.getByTestId('story-evidence').locator('.story-basis').evaluateAll((els) => [...new Set(els.map((e) => e.getAttribute('data-basis')))])
    const caption = (await p.getByTestId('story-caption').innerText()).trim()
    const url = new URL(p.url())
    ok(`B step ${n} "${title}": the bar says ${stage}, "Step ${n} of 11", the title and a caption, and the real screen ${path} is open`,
      (await p.getByTestId('story-stage').innerText()).toLowerCase() === stage.toLowerCase() && (await p.getByTestId('story-progress-text').innerText()) === `Step ${n} of 11` &&
      (await p.getByTestId('story-title').innerText()) === `${n}. ${title}` && caption.length > 40 && url.pathname === path && (await bar.getAttribute('data-step')) === String(n), `${url.pathname} | ${caption.slice(0, 40)}`)
    // CHANGED (expected, not loosened): a chip for Credibl data (data-basis Real) now reads Sample, Sandbox or Production, never "Real" (Credibl sandbox label, 23 Dec)
    ok(`B step ${n}: the evidence strip shows source, as-of date, licence and the basis chip (${bases.join(' and ')}) on every item`,
      items.length >= 1 && items.every((t) => /Source: /.test(t) && /As of: \S/.test(t) && /Licence: \S/.test(t) && /(Real|Sample|Sandbox|Production|Representative|Simulated)/.test(t)) && bases.every((b) => chips.includes(b)) && chips.every((c) => bases.includes(c)), `${chips.join()} | ${items.length} items`)
    ok(`B step ${n}: the evidence says what it must (${phrase.source.slice(0, 50)}…)`, phrase.test(ev), ev.slice(0, 200))
    if (n === 4) {
      // nothing is recorded by arriving: the real form is prefilled and the person presses the real button
      const mid = await pilot(p)
      ok('B step 4: arriving writes nothing (no event yet) and the real form is prefilled: Bao Viet Tungsten, 50%, 6 months', mid.events.length === before.events.length && (await p.locator('#ev-sup').inputValue()) === 'B' && (await p.locator('#ev-sev').inputValue()) === '50' && (await p.locator('#ev-dur').inputValue()) === '6')
      await p.getByRole('button', { name: 'Run simulated event' }).click(); await p.waitForTimeout(500)
      ok('B step 4: pressing the real button records the event, marked Simulated', (await pilot(p)).events.length === before.events.length + 1 && (await p.getByTestId('sim-label').innerText()) === 'Simulated')
    }
    if (n === 5) {
      const t = (await p.locator('body').innerText()).replace(/\s+/g, ' ')
      ok('B step 5: the real screen shows the entitlement check wording and the notifications the event produced (delivered rows only, nothing suppressed is made up)', /checked again at the moment of delivery/.test(t) && !/Suppressed: no current entitlement/.test(t) && /Delivered in-app/.test(t))
    }
    if (n === 10) ok('B step 10: arriving writes no draft (the decision store is unchanged)', (await p.evaluate(() => localStorage.getItem('proto.decision.v2'))) === decisionBefore)
    if (n === 11) {
      ok('B step 11: the event from step 4 is there, so there is no "Run step 4 first" warning, and the mitigation form is on the screen', (await p.getByTestId('story-needs-event').count()) === 0 && (await p.getByTestId('event-record').count()) === 1)
      ok('B step 11 is the last: the button says Finish', (await p.getByTestId('story-finish').count()) === 1 && (await p.getByTestId('story-next').count()) === 0)
    }
    if (n < 11) {
      await p.evaluate(() => window.scrollTo(0, 700)) // the bar is scrolled out of view, as it would be mid-read
      await p.getByTestId('story-next').click(); await p.waitForTimeout(500)
      const v = await barView(p)
      ok(`B after Next to step ${n + 1} the page is at the top and the whole bar, including the "Step ${n + 1} of 11" row, is in view`, v.top >= 0 && v.rowTop >= 0 && v.rowBottom <= v.vh && v.scrollY === 0, JSON.stringify(v))
    }
  }
  await p.evaluate(() => window.scrollTo(0, 700))
  await p.getByTestId('story-back').click(); await p.waitForTimeout(400)
  { const v = await barView(p); ok('B after Back the bar is in view from its top', v.top >= 0 && v.rowTop >= 0 && v.scrollY === 0, JSON.stringify(v)) }
  ok('B Back goes to step 10 and its screen', (await stepNo(p)) === 10 && new URL(p.url()).pathname === '/decision')
  await ctx.close()
}

// ===== C. roles: a step whose screen the role cannot open =====
for (const [role, locked] of Object.entries(LOCKED)) {
  const { ctx, p } = await newPage('dark', PERSONA[role])
  await startStory(p, 'explore')
  const badges = await p.getByTestId('story-menu-list').locator('.badge', { hasText: 'Your role cannot open it' }).evaluateAll((els) => els.map((e) => Number(e.closest('button').dataset.testid.replace('story-step-', ''))))
  ok(`C ${role}: the menu marks exactly the steps it cannot open (${locked.join(', ') || 'none'}), so ${11 - locked.length} of 11 open`, JSON.stringify(badges) === JSON.stringify(locked), badges.join())
  for (const n of locked) {
    await p.getByTestId(`story-step-${n}`).click(); await p.waitForTimeout(400)
    const note = (await p.getByTestId('story-locked-note').innerText()).replace(/\s+/g, ' ')
    ok(`C ${role}: step ${n} stays in the story with its caption and evidence and a note "cannot open this screen. It is open to: …" (no access-denied page)`, new URL(p.url()).pathname === `/story/locked/${n}` && /cannot open this screen\. It is open to: .+/.test(note) && (await p.getByTestId('story-ev-item').count()) >= 1 && (await p.getByTestId('story-locked').count()) === 1 && !/Access denied/.test(await p.locator('body').innerText()), note)
  }
  if (role === 'viewer') {
    await p.getByTestId('story-step-4').click(); await p.waitForTimeout(500)
    ok('C viewer: step 4 opens (view only): the bar says the role can view but not run an event, and Run is not offered', /can view this screen but not run an event/.test(await p.getByTestId('story-bar').innerText()) && (await p.getByRole('button', { name: 'Run simulated event' }).count()) === 0)
  }
  await ctx.close()
}
{
  // Guided on a locked step does not skip it
  const { ctx, p } = await newPage('dark', 'u-viewer')
  await startStory(p, 'guided')
  for (let i = 0; i < 4; i++) { await p.getByTestId('story-next').click(); await p.waitForTimeout(350) }
  ok('C viewer in Guided: Next reaches step 5 and shows the locked card, then Next goes on to step 6', (await stepNo(p)) === 5 && (await p.getByTestId('story-locked-note').count()) === 1 && (await (async () => { await p.getByTestId('story-next').click(); await p.waitForTimeout(400); return (await stepNo(p)) === 6 && new URL(p.url()).pathname === '/requirement' })()))
  await ctx.close()
}

// ===== D. Explore: the same steps as a menu; the real screen is free to change; the caption and strip stay =====
{
  const { ctx, p } = await newPage('dark', 'u-analyst-a')
  await startStory(p, 'explore')
  const items = await p.getByTestId('story-menu-list').locator('button').allInnerTexts()
  ok('D Explore lists the eleven steps, in order, with their stage and title', items.length === 11 && STEPS.every(([stage, title], i) => items[i].replace(/\s+/g, ' ').includes(title) && items[i].toUpperCase().includes(stage.toUpperCase())), items.length + '')
  ok('D Explore has no Next or Back', (await p.getByTestId('story-next').count()) === 0 && (await p.getByTestId('story-back').count()) === 0)
  await p.getByTestId('story-step-6').click(); await p.waitForTimeout(500)
  await p.fill('#r-vol', '777'); await p.selectOption('#r-form', 'WO3'); await p.waitForTimeout(250)
  ok('D step 6 opens the real Requirement screen; changing the volume and form works, and the caption and evidence strip stay visible', new URL(p.url()).pathname === '/requirement' && (await p.locator('#r-vol').inputValue()) === '777' && (await p.getByTestId('story-caption').isVisible()) && (await p.getByTestId('story-evidence').isVisible()) && (await stepNo(p)) === 6)
  await p.getByTestId('story-step-9').click(); await p.waitForTimeout(500)
  ok('D opening step 9 sets its inputs (the default scenario) and shows the Stress test', new URL(p.url()).pathname === '/stress' && (await stepNo(p)) === 9)
  // step 11 first: the rule
  await p.getByTestId('story-step-11').click(); await p.waitForTimeout(500)
  ok('D opening step 11 before any event says "Run step 4 first" and offers a button to it', (await p.getByTestId('story-needs-event').count()) === 1 && /Run step 4 first/.test(await p.getByTestId('story-needs-event').innerText()))
  await p.getByTestId('story-needs-event').getByRole('button', { name: 'Go to step 4' }).click(); await p.waitForTimeout(400)
  ok('D and the button goes to step 4', (await stepNo(p)) === 4 && new URL(p.url()).pathname === '/risk-event')
  await p.getByTestId('story-switch').click(); await p.waitForTimeout(200)
  ok('D "Switch to Guided" gives Next and Back on the same step', (await stepNo(p)) === 4 && (await p.getByTestId('story-next').count()) === 1)
  await ctx.close()
}

// ===== D2. scroll on a jump and from the dock =====
{
  const { ctx, p } = await newPage('dark', 'u-analyst-a')
  await startStory(p, 'explore')
  await p.getByTestId('story-step-8').click(); await p.waitForSelector('table.rank'); await p.waitForTimeout(500)
  await p.evaluate(() => window.scrollTo(0, 99999)); await p.waitForTimeout(500)
  ok('D the dock shows once the bar has scrolled away', (await p.getByTestId('story-dock').count()) === 1)
  await p.getByTestId('story-switch').evaluate((el) => el.scrollIntoView()) // reach the bar's own controls, then jump from the menu
  await p.getByTestId('story-step-2').click(); await p.waitForTimeout(500)
  { const v = await barView(p); ok('D a jump to another step in the Explore menu leaves the bar in view from its top', v.top >= 0 && v.rowTop >= 0 && v.scrollY === 0 && (await stepNo(p)) === 2, JSON.stringify(v)) }
  await p.getByTestId('story-switch').click(); await p.waitForTimeout(200)
  await p.getByTestId('story-next').click(); await p.waitForTimeout(500)
  await p.evaluate(() => window.scrollTo(0, 99999)); await p.waitForTimeout(500)
  await p.getByTestId('story-dock-next').click(); await p.waitForTimeout(600)
  { const v = await barView(p); ok('D Next from the dock also brings the whole bar into view (step 4)', (await stepNo(p)) === 4 && v.top >= 0 && v.rowTop >= 0 && v.scrollY === 0, JSON.stringify(v)) }
  await ctx.close()
}

// ===== C2. the person changes while the story is on a locked step =====
{
  const pick = async (p, label) => { await p.locator('.user-trigger').click(); await p.locator('[role=menuitemradio]:not([data-theme-option])', { hasText: label }).first().click(); await p.waitForTimeout(700) }
  const { ctx, p } = await newPage('dark', 'u-viewer')
  await startStory(p, 'explore')
  await p.getByTestId('story-step-5').click(); await p.waitForTimeout(500)
  ok('C2 as Viewer, step 5 shows the locked card, which names Viewer nowhere in its "open to" list', new URL(p.url()).pathname === '/story/locked/5' && !/open to:[^.]*Executive Viewer/.test((await p.getByTestId('story-locked-note').innerText()).replace(/\s+/g, ' ')))
  await pick(p, 'Risk Analyst A')
  const body1 = (await p.locator('body').innerText()).replace(/\s+/g, ' ')
  ok('C2 switching to Risk Analyst on that locked step goes to the Watchlist screen (no locked card, no "not open to your role")', new URL(p.url()).pathname === '/watchlist' && (await p.getByTestId('story-locked').count()) === 0 && !/not open to your role/.test(body1) && (await stepNo(p)) === 5 && (await p.getByTestId('story-locked-note').count()) === 0, new URL(p.url()).pathname)
  ok('C2 and the Watchlist heading is on the page', (await p.getByRole('heading', { name: /Watchlist and notifications/ }).count()) >= 1)
  // the other way: from the open screen to a role that cannot open it
  await pick(p, 'Executive Viewer')
  const note = (await p.getByTestId('story-locked-note').innerText()).replace(/\s+/g, ' ')
  ok('C2 switching back to Viewer on the Watchlist step shows the locked card with a message that does not name Viewer as allowed', new URL(p.url()).pathname === '/story/locked/5' && /cannot open this screen/.test(note) && !/open to:[^.]*Executive Viewer/.test(note) && (await p.locator('body').innerText()).indexOf('Access denied') === -1, note)
  // a role that is still locked: Viewer to Manager on step 7 (Data & quotes)
  await p.getByTestId('story-step-7').click(); await p.waitForTimeout(500)
  await pick(p, 'Procurement Manager')
  const note2 = (await p.getByTestId('story-locked-note').innerText()).replace(/\s+/g, ' ')
  const pageText = (await p.getByTestId('story-locked').innerText()).replace(/\s+/g, ' ')
  ok('C2 Viewer to Manager on step 7 (still locked): the text names Manager as the role that cannot open it and lists only Analyst, Steward, Admin as allowed', /Procurement Manager\) cannot open this screen\. It is open to: Risk Analyst, Data Steward, Platform Admin/.test(note2) && !/open to:[^.]*Procurement Manager/.test(note2) && /Procurement Manager/.test(pageText) && !/open to:[^.]*Procurement Manager/.test(pageText), note2)
  await ctx.close()
}

// ===== E. keyboard =====
{
  const { ctx, p } = await newPage('dark', 'u-analyst-a')
  await startStory(p, 'guided')
  await p.getByTestId('story-next').focus()
  await p.keyboard.press('ArrowRight'); await p.waitForTimeout(400)
  ok('E ArrowRight in the bar goes to the next step', (await stepNo(p)) === 2)
  await p.keyboard.press('ArrowLeft'); await p.waitForTimeout(400)
  ok('E ArrowLeft goes back', (await stepNo(p)) === 1)
  ok('E focus stays in the bar while moving between steps (it does not jump to the page)', await p.evaluate(() => !!document.activeElement?.closest('[data-testid=story-bar]')))
  await p.getByTestId('story-bar').press('Escape'); await p.waitForTimeout(200)
  ok('E Escape opens "Leave the story"', await p.getByTestId('story-leave-dialog').isVisible())
  await p.keyboard.press('Escape'); await p.waitForTimeout(200)
  ok('E Escape again closes it and the story is still there', !(await p.getByTestId('story-leave-dialog').isVisible()) && (await stepNo(p)) === 1)
  // a keyboard user can reach Next with Tab and the focus ring shows (Dark)
  // starting the story moved focus to its title: Tab from there reaches the buttons in a few presses
  await p.getByTestId('story-title').focus(); let reached = false
  for (let i = 0; i < 12 && !reached; i++) { await p.keyboard.press('Tab'); reached = await p.evaluate(() => document.activeElement?.getAttribute('data-testid') === 'story-next') }
  const ring = await p.evaluate(() => { const el = document.activeElement; const cs = getComputedStyle(el); return { style: cs.outlineStyle, width: cs.outlineWidth, color: cs.outlineColor, vis: el.matches(':focus-visible') } })
  ok('E Tab reaches the Next button, and its focus ring is a visible 3 px outline in Dark', reached && ring.vis && ring.style === 'solid' && ring.width === '3px' && ring.color !== 'rgba(0, 0, 0, 0)', JSON.stringify(ring))
  await p.keyboard.press('Enter'); await p.waitForTimeout(400)
  ok('E Enter on Next goes to step 2', (await stepNo(p)) === 2)
  // explore menu: arrows move between steps in the list, Enter opens one
  await p.getByTestId('story-switch').click(); await p.waitForTimeout(200)
  await p.getByTestId('story-step-1').focus(); await p.keyboard.press('ArrowDown')
  ok('E in the Explore menu ArrowDown moves to the next step in the list', await p.evaluate(() => document.activeElement?.getAttribute('data-testid') === 'story-step-2'))
  await ctx.close()
}

// ===== F. resume, reload, theme switch in the middle =====
{
  const { ctx, p } = await newPage('dark', 'u-analyst-a')
  await startStory(p, 'guided')
  for (let i = 0; i < 5; i++) { await p.getByTestId('story-next').click(); await p.waitForTimeout(350) }
  ok('F at step 6', (await stepNo(p)) === 6)
  // theme switch in the middle
  await p.locator('.user-trigger').click()
  await p.locator('[data-theme-option="light"]').click(); await p.waitForTimeout(400)
  await p.keyboard.press('Escape')
  const theme1 = await p.evaluate(() => document.documentElement.dataset.theme)
  ok('F switching to Light in the middle of the story keeps the step, the screen and the bar', theme1 === 'light' && (await stepNo(p)) === 6 && new URL(p.url()).pathname === '/requirement' && (await p.getByTestId('story-bar').isVisible()))
  await p.locator('.user-trigger').click().catch(() => {})
  if ((await p.locator('[data-theme-option]').count()) === 0) await p.locator('.user-trigger').click()
  await p.locator('[data-theme-option="dark"]').click(); await p.waitForTimeout(400)
  ok('F and back to Dark keeps it too', (await p.evaluate(() => document.documentElement.dataset.theme)) === 'dark' && (await stepNo(p)) === 6)
  await p.keyboard.press('Escape')
  // a reload in the demo build loses the persona (it is in the address), so the page is opened again as the same person
  await p.goto(`${APP}/requirement?as=u-analyst-a`); await p.waitForSelector('[data-testid=story-bar]'); await p.waitForTimeout(400)
  ok('F a reload keeps the story at step 6, Guided', (await stepNo(p)) === 6 && (await p.getByTestId('story-bar').getAttribute('data-mode')) === 'guided')
  // close the bar and resume
  await p.getByTestId('story-leave').click(); await p.getByTestId('story-leave-pause').click(); await p.waitForTimeout(300)
  // CHANGED (expected, not loosened): Story mode removed from the menu, 25 Dec; it starts from /story
  await openStory(p)
  ok('F "Close the bar and resume later" hides the bar and /story offers "Resume at step 6"', (await p.getByTestId('story-bar').count()) === 0 && /Resume at step 6/.test(await p.getByTestId('story-resume').innerText()))
  await p.getByTestId('story-resume').click(); await p.waitForTimeout(500)
  ok('F Resume goes back to step 6 and its screen', (await stepNo(p)) === 6 && new URL(p.url()).pathname === '/requirement')
  await ctx.close()
}

// ===== G. leaving: the inputs come back, and only the story's records are cleared =====
{
  const { ctx, p } = await newPage('dark', 'u-analyst-a', '/requirement')
  await p.fill('#r-vol', '80'); await p.waitForTimeout(200)
  // a record made before the story: a simulated event for another supplier, through the real screen
  await p.goto(`${APP}/risk-event?supplier=L&severity=30&months=3&as=u-analyst-a`); await p.waitForSelector('#ev-sup')
  await p.getByRole('button', { name: 'Run simulated event' }).click(); await p.waitForTimeout(500)
  const pre = await pilot(p); const auditPre = await auditLen(p)
  await p.goto(`${APP}/requirement?as=u-analyst-a`); await p.waitForSelector('#r-vol')
  ok('G the requirement volume was 80 before the story', (await p.locator('#r-vol').inputValue()) === '80')
  await startStory(p, 'guided')
  for (let i = 0; i < 3; i++) { await p.getByTestId('story-next').click(); await p.waitForTimeout(350) }
  await p.getByRole('button', { name: 'Run simulated event' }).click(); await p.waitForTimeout(500)
  const mid = await pilot(p)
  ok('G the story run made one more event (Bao Viet), on top of the earlier one (Lee & Han)', mid.events.length === pre.events.length + 1)
  for (let i = 0; i < 2; i++) { await p.getByTestId('story-next').click(); await p.waitForTimeout(350) }
  await p.waitForTimeout(300)
  ok('G at step 6 the story set the requirement it needs (50 t); the 80 was the person’s own', (await p.locator('#r-vol').inputValue()) === '50')
  const clearBtn = p.getByTestId('story-clear')
  ok('G the button says how many records the story created ("Clear this story’s records (n)")', /\(\d+\)/.test(await clearBtn.innerText()))
  await clearBtn.click(); await p.waitForTimeout(300)
  const post = await pilot(p)
  ok('G clearing removes only what the story made: the earlier Lee & Han event stays, the Bao Viet event, its impacts, re-scores and notifications go', post.events.length === pre.events.length && post.events.every((e) => e.supplier_id === 'L') && post.impacts.length === pre.impacts.length && post.notifications.length === pre.notifications.length && post.scoreRuns.length === pre.scoreRuns.length, `${post.events.length} events`)
  ok('G the audit log keeps its entries (clearing never deletes audit)', (await auditLen(p)) >= auditPre)
  await p.getByTestId('story-leave').click(); await p.getByTestId('story-leave-restore').click(); await p.waitForTimeout(400)
  ok('G "Leave and put my earlier inputs back" closes the bar', (await p.getByTestId('story-bar').count()) === 0)
  await p.goto(`${APP}/requirement?as=u-analyst-a`); await p.waitForSelector('#r-vol')
  ok('G and the requirement volume is 80 again, as the person had it', (await p.locator('#r-vol').inputValue()) === '80')
  // leave and keep: the bar closes, nothing else changes
  await startStory(p, 'explore'); await p.getByTestId('story-leave').click(); await p.getByTestId('story-leave-keep').click(); await p.waitForTimeout(300)
  // CHANGED (expected, not loosened): Story mode removed from the menu, 25 Dec; it starts from /story
  await openStory(p)
  ok('G "Leave and keep everything" closes the bar and /story offers only Guided and Explore (nothing to resume)', (await p.getByTestId('story-bar').count()) === 0 && (await p.getByTestId('story-resume').count()) === 0 && (await p.getByTestId('story-start').isVisible()))
  await ctx.close()
}

// CHANGED (expected, not loosened): step 2 no longer calls the connected sanctions product undelivered; and six rows need no paging bar, so the count is the filter bar's (page clean-up, 26 Dec)
// ===== H. step 8: the second beat (a seventh supplier) works through the story =====
{
  const { ctx, p } = await newPage('dark', 'u-analyst-a')
  await startStory(p, 'explore'); await p.getByTestId('story-step-8').click(); await p.waitForSelector('table.rank'); await p.waitForTimeout(400)
  ok('H step 8 shows the six default suppliers in one table ("6 of 6")', (await p.locator('.pager').count()) === 0 && /Showing 6 of 6 suppliers/.test(await p.locator('#fold-comparison-ranking').innerText()))
  await p.selectOption('select[aria-label="Add a supplier"]', 'O'); await p.waitForTimeout(300)
  // CHANGED (expected, not loosened): Dnepr (a sanctions match) now ranks, so Meseta ranks 3 of 6, not 3 of 5
  ok('H adding a seventh says so under the chips: "Meseta Tungsten Works added: ranked 3 of 6." and the table reads "7 of 7"', /Meseta Tungsten Works added: ranked 3 of 6/.test(await p.getByTestId('cmp-status').innerText()) && /Showing 7 of 7 suppliers/.test(await p.locator('#fold-comparison-ranking').innerText()))
  await ctx.close()
}

ok('Z no console error or warning anywhere in the Story suite', problems.length === 0, problems.slice(0, 3).join(' | '))
await finish(browser)
