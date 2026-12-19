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
export const launch = () =>
  chromium.launch({ executablePath: process.env.CHROME_PATH ?? '/Applications/Google Chrome.app/Contents/MacOS/Google Chrome', headless: true })

export function reporter() {
  const results = []
  const ok = (name, cond, extra = '') => { results.push([!!cond, name]); console.log(`${cond ? 'PASS' : 'FAIL'}  ${name}${extra ? '  ' + extra : ''}`) }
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

/** Real Keycloak sign-in when the API is not in dev auth mode. Returns false if the app opened on the dev identity switch instead. */
export async function demoKeycloakSignIn(page, user, password = process.env.DEMO_USER_PASSWORD) {
  if (!password) return false
  let lastErr
  for (let attempt = 0; attempt < 6; attempt += 1) {
    try {
      await page.goto(`${APP}/market`, { waitUntil: 'domcontentloaded', timeout: 60000 })
      lastErr = null
      break
    } catch (e) {
      lastErr = e
      if (attempt < 5 && /ERR_ABORTED|ERR_CONNECTION|NS_ERROR/.test(String(e))) {
        await page.waitForTimeout(1500 + attempt * 500)
        continue
      }
      throw e
    }
  }
  if (lastErr) throw lastErr
  // Dev AUTH_MODE already has an identity; do not wait a minute for a Keycloak form that will never appear.
  const login = page.locator('#login-user')
  const inApp = page.locator('.commodity-trigger, .user-trigger').first()
  await Promise.race([
    login.waitFor({ state: 'visible', timeout: 15000 }).catch(() => {}),
    inApp.waitFor({ state: 'visible', timeout: 15000 }).catch(() => {}),
  ])
  if (await inApp.isVisible().catch(() => false) && !(await login.isVisible().catch(() => false))) return false
  if (!(await login.isVisible().catch(() => false))) throw new Error('Keycloak sign-in form did not appear')
  await page.fill('#login-user', user)
  await page.fill('#login-pass', password)
  await page.getByRole('button', { name: 'Sign in', exact: true }).click()
  await page.locator('.commodity-trigger').waitFor({ timeout: 60000 })
  return true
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
