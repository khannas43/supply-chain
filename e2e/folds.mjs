// Every page opens with its first section open and the rest folded; what is chosen is kept for the session and forgotten at sign-out; a section opens by
// itself when something in it needs the person. Runs with the real defaults (no open-everything script).   APP_URL=http://127.0.0.1:5180 node folds.mjs
import { SECTIONS, as, devPage, launch, reporter, resetStores } from './lib.mjs'

await resetStores()
const { ok, finish } = reporter()
const browser = await launch({ folds: 'default' })
const { page: p, errors } = await devPage(browser)

const PAGES = [
  ['market', '/market'], ['country', '/market/country/CN'], ['portfolio', '/portfolio'], ['suppliers', '/suppliers'], ['profile', '/suppliers/A'], ['producer', '/suppliers/cr-drakelands-restoration'],
  ['requirement', '/requirement'], ['data', '/data'], ['comparison', '/comparison'], ['saved', '/saved'], ['watchlist', '/watchlist'], ['network', '/network'], ['risk-event', '/risk-event'],
  ['stress', '/stress'], ['decision', '/decision'], ['sources', '/sources'], ['configuration', '/configuration'], ['master', '/master'], ['commodities', '/commodities'],
  ['taxonomy', '/taxonomy'], ['access', '/access'], ['audit', '/audit'], ['review', '/review'],
]
// may open because this person has something to do there (checked one by one further down)
const MAY_OPEN = { review: ['c09', 'review-item'], profile: ['sanctions'], producer: ['producer-sanctions'] }
const open = async (path, id = 'u-admin') => { await p.goto(as(path, id)); await p.locator('.page h1').first().waitFor({ timeout: 30000 }); await p.waitForTimeout(1500) }
const read = () => p.locator('.page .fold-toggle').evaluateAll((buttons) => buttons.map((b) => ({ id: b.getAttribute('data-testid').slice(5), open: b.getAttribute('aria-expanded') === 'true' })))
const isOpen = async (id) => (await p.getByTestId(`fold-${id}`).first().getAttribute('aria-expanded')) === 'true'

const seen = new Set()
for (const user of ['u-admin', 'u-steward', 'u-analyst-a', 'u-manager', 'u-viewer']) {
  const bad = []
  for (const [page, path] of PAGES) {
    await open(path, user)
    if (new URL(p.url()).pathname !== path) continue // this role may not open it
    const got = await read()
    if (!got.length) continue // no titled section for this role
    seen.add(page)
    const order = SECTIONS[page]
    const at = (s) => order.indexOf(s.id.split(':')[0])
    const first = got.reduce((a, b) => (at(b) < at(a) ? b : a))
    const also = page === 'comparison' ? ['ranking'] : []
    for (const s of got) {
      const base = s.id.split(':')[0]
      const want = s === first || also.includes(base)
      if (at(s) < 0) bad.push(`${page}: ${s.id} is not in sections.ts`)
      else if (s.open !== want && !(s.open && MAY_OPEN[page]?.includes(base))) bad.push(`${page}: ${s.id} ${s.open ? 'open' : 'folded'}`)
    }
  }
  ok(`${user}: each page opens its first section and folds the rest`, bad.length === 0, bad.join(' | '))
}
ok('every page with sections was walked', seen.size >= 21, `${seen.size} pages: ${[...seen].join(' ')}`)

await open('/comparison')
ok('Comparison opens Ranking as well as the first section', (await isOpen('requirement')) && (await isOpen('ranking')) && !(await isOpen('weightings')))
const header = (id) => p.locator(`section.card:has([data-testid="fold-${id}"]) > header`).innerText()
await p.getByTestId('fold-requirement').click()
ok('a folded header keeps its title and its state, "N selected"', /Requirement and suppliers/.test(await header('requirement')) && /\d+ selected/.test(await header('requirement')), await header('requirement'))
await p.getByTestId('fold-weightings').click(); await p.reload(); await p.waitForTimeout(1500)
ok('the choice survives a reload', (await isOpen('weightings')) && !(await isOpen('requirement')))

// a section holding an error opens by itself
await open('/requirement'); await p.fill('#r-vol', '0').catch(() => {})
await open('/comparison')
ok('an incomplete requirement opens the section that says so', await isOpen('requirement'))
await resetStores()

// a link, or a #section address, is about it
await p.evaluate(() => sessionStorage.removeItem('proto.folds.v2'))
await p.goto(`${as('/decision', 'u-admin')}#review`); await p.locator('.page h1').first().waitFor(); await p.waitForTimeout(1500)
ok('a #section address opens it', await isOpen('review'))

// the person's own click fills it
await p.evaluate(() => sessionStorage.removeItem('proto.folds.v2'))
await open('/commodities')
ok('the pack is folded until one is picked', !(await isOpen('pack')))
await p.getByRole('button', { name: /^Open Tungsten/ }).click(); await p.waitForTimeout(300)
ok('picking a pack opens it', await isOpen('pack'))

// it waits for this person: a watch notification
await p.evaluate(() => sessionStorage.removeItem('proto.folds.v2'))
await open('/watchlist', 'u-analyst-a')
await p.selectOption('#wl-add', 'A'); await p.getByRole('button', { name: 'Watch', exact: true }).click(); await p.waitForTimeout(500)
ok('with nothing unseen there is no notifications section, and the watched list says how many', (await p.getByTestId('fold-notifications').count()) === 0 && /1 watched/.test(await p.locator('section.card:has([data-testid="fold-watched"]) > header').innerText()))
await p.evaluate(() => { const v = JSON.parse(localStorage.getItem('proto.watch.v1')); v.watched.A.snap.qualification = 'changed for the test'; localStorage.setItem('proto.watch.v1', JSON.stringify(v)) })
await p.reload(); await p.waitForTimeout(1500)
ok('an unseen notification opens the section', await isOpen('notifications'))

// it waits for this person: a review they can confirm (the author's own page stays folded)
await resetStores()
await p.evaluate(() => { sessionStorage.clear(); localStorage.clear() })
await open('/decision', 'u-admin')
await p.selectOption('#rec', { index: 1 }); await p.fill('#why', 'Lowest landed cost with green ratings on every dimension.')
await p.getByRole('button', { name: 'Submit for review' }).click(); await p.getByText('Awaiting second-person review').waitFor()
ok('for the person who recorded it, the review stays folded and says it is awaited', !(await isOpen('review')) && /Awaiting review/.test(await p.getByTestId('state-review').innerText()))
await open('/decision', 'u-analyst-a')
ok('for a second person the awaited review is open', await isOpen('review'))
await p.getByTestId('fold-review').click()
ok('and stays as they leave it', !(await isOpen('review')))

// Story mode: the step's section is open
await resetStores()
await p.evaluate(() => { sessionStorage.clear(); localStorage.clear(); localStorage.setItem('proto.story.v1', JSON.stringify({ v: 1, active: true, mode: 'guided', step: 9, startedAt: new Date().toISOString(), inputs: null, before: null, watchedBefore: [], menuOpen: false })) })
await open('/stress', 'u-analyst-a')
ok('the current Story step opens its section', await isOpen('ranking'))
await p.evaluate(() => localStorage.removeItem('proto.story.v1'))

// printing shows every section
await open('/decision')
await p.evaluate(() => window.dispatchEvent(new Event('beforeprint')))
ok('printing opens every section', (await read()).every((s) => s.open))
await p.evaluate(() => window.dispatchEvent(new Event('afterprint')))
ok('and puts them back', (await read()).some((s) => !s.open))

// forgotten at sign-out
await open('/comparison')
await p.getByTestId('fold-weightings').click()
await p.evaluate(async () => { (await import('/src/prototype/net.ts')).endSession() })
await p.reload(); await p.getByTestId('fold-weightings').waitFor()
ok('sign-out forgets what was opened', !(await isOpen('weightings')))

// ---- page clean-up (26 Dec) ----
await p.setViewportSize({ width: 1440, height: 1000 })
await resetStores()
await p.evaluate(() => { sessionStorage.clear(); localStorage.clear() })
await open('/comparison')
const head = (id) => p.locator(`section.card:has([data-testid="fold-${id}"]) > header`)
await head('weightings').locator('h2').click({ position: { x: 4, y: 4 } })
ok('a click on the header opens the section', await isOpen('weightings'))
await head('weightings').click({ position: { x: 600, y: 10 } })
ok('and a click on its empty part folds it', !(await isOpen('weightings')))
await head('weightings').locator('.infotip').click()
ok('a click on an "i" in the header does not', !(await isOpen('weightings')))
await p.keyboard.press('Escape')
const chevron = await head('weightings').locator('.fold-toggle svg').boundingBox()
ok('the chevron is at least 16 px', chevron.width >= 16 && chevron.height >= 16, JSON.stringify(chevron))
const card = await p.locator('section.card:has([data-testid="fold-weightings"])').boundingBox()
const title = await head('weightings').boundingBox()
ok('a folded card is one compact line, its header centred', card.height <= 56 && Math.abs((title.y - card.y) - (card.y + card.height - title.y - title.height)) <= 2, `${card.height} high, ${title.y - card.y} above, ${card.y + card.height - title.y - title.height} below`)

await open('/suppliers/A')
ok('Landed cost build-up folds, starts folded and says its total in the header', !(await isOpen('landed-cost')) && /USD [\d,]+/.test(await p.getByTestId('state-landed-cost').innerText()))
await open('/network')
ok('Links shown folds and starts open', await isOpen('network-links'))
await p.getByTestId('fold-network-links').click()
await p.getByRole('link', { name: 'Skip the picture and go to the table of links' }).focus(); await p.keyboard.press('Enter'); await p.waitForTimeout(400)
ok('the link to the table of links opens it again', await isOpen('network-links'))
await open('/configuration')
const order = await p.locator('.page .fold-toggle').evaluateAll((bs) => bs.map((b) => b.dataset.testid.slice(5).split(':')[0]))
ok('Configuration: Performance check is last, and the first section is the open one', order.at(-1) === 'performance' && order[0] === 'setting' && (await p.locator('.page .fold-toggle').first().getAttribute('aria-expanded')) === 'true' && !(await isOpen('performance')), order.join(','))
await open('/market/country/CN')
const heads = await p.locator('[data-testid="country-partners"] > header').evaluateAll((hs) => hs.map((h) => ({ h: h.getBoundingClientRect().height, details: h.querySelectorAll('details').length, text: h.innerText.replace(/\s+/g, ' ') })))
ok('Country: a partners header is title, year and total on one line; source and details are inside', heads.length > 0 && heads.every((h) => h.details === 0 && h.h <= 40 && /by partner \d{4} · total /i.test(h.text)), JSON.stringify(heads[0]))

// every column in view at 1440, as for the supplier table
for (const [path, last] of [['/comparison', 'Sanctions'], ['/master', 'Version']]) {
  await open(path)
  const fit = await p.locator('.page .table-wrap').filter({ has: p.locator('th', { hasText: last }) }).first().evaluate((w, last) => {
    const r = w.getBoundingClientRect(); const ths = [...w.querySelectorAll('thead th')]
    return { over: w.scrollWidth - w.clientWidth, down: w.scrollHeight - w.clientHeight, rows: w.querySelectorAll('tbody tr:not([hidden])').length, named: ths.some((t) => t.textContent.includes(last)), cut: ths.filter((t) => t.getBoundingClientRect().right > r.right + 1).map((t) => t.textContent) }
  }, last)
  ok(`${path} at 1440: every column in view with no sideways scroll, ${last} included`, fit.over <= 1 && fit.named && fit.cut.length === 0, JSON.stringify(fit))
  if (path === '/comparison') ok('Comparison: with 10 rows or fewer, no row is cut off by an inner scroll area', fit.rows <= 10 && fit.down <= 1, JSON.stringify(fit))
}

const real = errors.filter((e) => !/401|403|React Router Future/.test(e))
ok('no page errors', real.length === 0, real.slice(0, 3).join(' | '))
await resetStores()
await finish(browser)
