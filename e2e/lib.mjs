import { readFileSync } from 'node:fs'
import { chromium } from 'playwright-core'

// the Credibl sample answers are copied in, not committed: stop with a clear message if they are not there
import { existsSync as _exists, readdirSync as _ls } from 'node:fs'
const _samples = new URL('../frontend/src/data/credibl/samples/', import.meta.url).pathname
if (!_exists(_samples) || !_ls(_samples).some((f) => f.endsWith('.json'))) {
  console.error('The Credibl sample files are missing. Run scripts/sync-credibl-samples.sh from the repository root, then rebuild.')
  process.exit(2)
}

export const APP = process.env.APP_URL ?? 'http://127.0.0.1:8095'
export const OUT = new URL('./out/', import.meta.url).pathname
// Pages open with only their first section unfolded. A suite that is not about folding sees every section open: each new context writes the app's own
// session entry from the list in sections.ts, when there is none. No test-only code in the app. `folds: 'default'` leaves the real defaults.
const PAGES = [...readFileSync(new URL('../frontend/src/data/sections.ts', import.meta.url), 'utf8').split('export const ALSO_OPEN')[0].matchAll(/^ {2}'?([a-z-]+)'?: \[(.*)\],$/gm)]
export const SECTIONS = Object.fromEntries(PAGES.map(([, page, ids]) => [page, [...ids.matchAll(/'([^']+)'/g)].map((m) => m[1])]))
const ALL_OPEN = JSON.stringify(Object.fromEntries(Object.entries(SECTIONS).flatMap(([page, ids]) => ids.map((id) => [`${page}:${id}`, false]))))
export async function launch({ folds = 'open' } = {}) {
  const browser = await chromium.launch({ executablePath: process.env.CHROME_PATH ?? '/Applications/Google Chrome.app/Contents/MacOS/Google Chrome', headless: true })
  if (folds === 'open') {
    const make = browser.newContext.bind(browser)
    browser.newContext = async (options) => {
      const ctx = await make(options)
      await ctx.addInitScript((entry) => { try { if (!sessionStorage.getItem('proto.folds.v2')) sessionStorage.setItem('proto.folds.v2', entry) } catch { /* no storage on this page */ } }, ALL_OPEN)
      return ctx
    }
    browser.newPage = async (options) => (await browser.newContext(options)).newPage()
  }
  return browser
}

// every answer of 500 or more that a devPage received: a failed "no page errors" check names them
const serverErrors = []

export function reporter() {
  const results = []
  const ok = (name, cond, extra = '') => {
    if (!cond && /page error/i.test(name) && serverErrors.length) extra = `${extra}${extra ? ' | ' : ''}server: ${serverErrors.join('; ')}`
    results.push([!!cond, name]); console.log(`${cond ? 'PASS' : 'FAIL'}  ${name}${extra ? '  ' + extra : ''}`)
  }
  const finish = async (browser) => {
    await browser?.close()
    const failed = results.filter((r) => !r[0])
    console.log(`\n${results.length - failed.length}/${results.length} checks passed`)
    process.exit(failed.length ? 1 : 0)
  }
  return { ok, finish }
}

// The prototype screens call no API, so the sign-in mode can be stubbed to the development identity switch.
// That lets the journey run against any build (the Docker web image or `npm run dev`) whatever mode the API is in.
export async function devPage(browser) {
  const ctx = await browser.newContext({ viewport: { width: 1440, height: 1000 } })
  const page = await ctx.newPage()
  await page.route('**/api/auth/config', (r) => r.fulfill({ json: { mode: 'dev' } }))
  const errors = []
  page.on('response', (r) => r.status() >= 500 && serverErrors.push(`${r.request().method()} ${new URL(r.url()).pathname} -> ${r.status()}`))
  page.on('pageerror', (e) => errors.push(String(e)))
  page.on('console', (m) => m.type() === 'error' && !/404|favicon/i.test(m.text()) && errors.push(m.text()))
  return { ctx, page, errors }
}

export const as = (path, id) => `${APP}${path}${path.includes('?') ? '&' : '?'}as=${id}`

// The suites share one database once the API is in the loop. This puts the six stores back to empty.
export async function resetStores() {
  const res = await fetch(`${APP}/api/test/reset`, { method: 'POST' })
  if (!res.ok) throw new Error(`test reset failed: ${res.status}`)
}

export async function clearProtoClientState(page, persona = 'u-admin') {
  await page.goto(`${APP}/market?as=${persona}`)
  await page.waitForSelector('.page, .center-card', { timeout: 30000 }).catch(() => {})
  await page.evaluate(() => {
    for (const store of [sessionStorage, localStorage]) {
      for (const k of [...Object.keys(store)]) if (k.startsWith('proto.')) store.removeItem(k)
    }
  })
}

// Dev server only: add simulated suppliers through the app's own prototype modules (same pattern as bestchoice.mjs section I).
export async function injectSimulatedSuppliers(page, count, persona = 'u-analyst-a') {
  if (!page.url().includes('/suppliers')) {
    await page.goto(`${APP}/suppliers?as=${persona}`)
    await page.waitForSelector('.page', { timeout: 30000 })
    await page.waitForTimeout(400)
  }
  return page.evaluate(async (n) => {
    const url = (name) => (performance.getEntriesByType('resource').map((e) => e.name).find((u) => new RegExp('/src/prototype/' + name + '\\.ts(\\?|$)').test(u)) ?? '/src/prototype/' + name + '.ts')
    const { registerSimulatedSuppliers } = await import(url('simulated'))
    return registerSimulatedSuppliers(n)
  }, count)
}

export async function unregisterSimulatedSuppliers(page, ids) {
  await page.evaluate(async (list) => {
    const url = (name) => (performance.getEntriesByType('resource').map((e) => e.name).find((u) => new RegExp('/src/prototype/' + name + '\\.ts(\\?|$)').test(u)) ?? '/src/prototype/' + name + '.ts')
    const { unregisterSimulatedSuppliers } = await import(url('simulated'))
    unregisterSimulatedSuppliers(list)
  }, ids)
}

/** Show every column of the tables on the page (the dashboard hides some at first): a suite that reads a hidden column calls this first. */
export async function showAllColumns(page) {
  const buttons = page.getByTestId('columns-button')
  await buttons.first().waitFor()
  for (let i = 0; i < await buttons.count(); i++) {
    await buttons.nth(i).click()
    await page.getByTestId('columns-all').click()
    await buttons.nth(i).click()
  }
}

/** Open the dashboard's "More filters" panel if it is closed. */
export async function openMoreFilters(page) {
  const b = page.getByTestId('more-filters') // only the dashboard has one
  if (!(await b.count())) return
  if ((await b.getAttribute('aria-expanded')) !== 'true') await b.click()
}

/** The headers that need no "i": the "plain" list and the list with no written source, read from the definitions file. */
export function exemptHeaders() {
  const src = readFileSync(new URL('../frontend/src/data/definitions.ts', import.meta.url), 'utf8')
  return ['PLAIN', 'NO_SOURCE'].flatMap((n) => [...src.match(new RegExp(`export const ${n} = \\[([^\\]]*)\\]`))[1].matchAll(/'([^']*)'/g)].map((m) => m[1]))
}
/** Every column header with text has its "i" beside it (not inside the sort button) or is a plain one; so has every tile's title. Returns those that do not. */
export const headersWithoutInfo = (page) => page.locator('.page table thead th, .page .tile h3').evaluateAll((els, exempt) => els.filter((el) => {
  const text = [...el.childNodes].filter((n) => !(n.classList && (n.classList.contains('sr-only') || n.classList.contains('infotip') || n.classList.contains('badge')))).map((n) => n.textContent).join('').replace(/[↕▲▼]/g, '').trim()
  return text && !el.querySelector(':scope > .infotip') && !exempt.includes(text)
}).map((el) => el.textContent.trim()), exemptHeaders())

/** Market overview opens folded (25 Dec): open every folded section before reading inside it. */
export async function openSections(page) {
  await page.locator('.page .fold-toggle').first().waitFor({ timeout: 10000 }).catch(() => {})
  await page.waitForTimeout(500) // sections whose data arrives after the first one
  const shut = page.locator('.page .fold-toggle[aria-expanded="false"]')
  for (let i = await shut.count(); i > 0; i--) await shut.first().click()
  await page.waitForTimeout(300)
}
