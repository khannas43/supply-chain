// Sign-in through Keycloak, and what each kind of user sees afterwards.
// Needs the stack running with Keycloak (the default) and DEMO_USER_PASSWORD set.
import { APP, launch, reporter } from './lib.mjs'

const PW = process.env.DEMO_USER_PASSWORD
if (!PW) { console.error('Set DEMO_USER_PASSWORD (see .env).'); process.exit(2) }
const { ok, finish } = reporter()
const browser = await launch()

async function login(page, user, path = '/market') {
  for (let attempt = 0; attempt < 6; attempt += 1) {
    try {
      await page.goto(APP + path, { waitUntil: 'domcontentloaded', timeout: 60000 })
      break
    } catch (e) {
      if (attempt < 5 && /ERR_ABORTED|ERR_CONNECTION|NS_ERROR/.test(String(e))) {
        await page.waitForTimeout(1500 + attempt * 500)
        continue
      }
      throw e
    }
  }
  await page.locator('#login-user').waitFor({ state: 'visible', timeout: 60000 })
  await page.fill('#login-user', user); await page.fill('#login-pass', PW)
  await page.getByRole('button', { name: 'Sign in', exact: true }).click()
  await page.waitForFunction(() => !document.querySelector('.login-page'))
}
const apiStatus = (page, paths) => page.evaluate(async (ps) => {
  const k = Object.keys(sessionStorage).find((x) => x.startsWith('oidc.user:'))
  const t = JSON.parse(sessionStorage.getItem(k)).access_token
  const out = {}
  for (const [name, p] of Object.entries(ps)) out[name] = (await fetch('/api' + p, { headers: { Authorization: 'Bearer ' + t } })).status
  return out
}, paths)

// 1. an analyst signs in
let ctx = await browser.newContext({ viewport: { width: 1400, height: 900 } })
let page = await ctx.newPage()
await page.goto(APP + '/market')
await page.locator('#login-user').waitFor()
ok('a signed-out visitor sees the sign-in box', true)
await page.fill('#login-user', 'risk.analyst.a'); await page.fill('#login-pass', 'wrong-password')
await page.getByRole('button', { name: 'Sign in', exact: true }).click()
await page.getByText(/Invalid user name or password/i).waitFor()
ok('a wrong password is refused by Keycloak', true)
await page.fill('#login-pass', PW)
await page.getByRole('button', { name: 'Sign in', exact: true }).click()
await page.waitForFunction(() => !document.querySelector('.login-page'))
await page.getByRole('heading', { name: /market overview/i }).waitFor()
ok('after login the app opens on the page asked for', page.url() === APP + '/market', page.url())
const who = await page.locator('.devrole').innerText()
ok('the header shows the real user and role', who.includes('Risk Analyst A') && who.includes('Risk Analyst'))
ok('the development identity switch is gone', (await page.locator('select', { hasText: 'dev switch' }).count()) === 0)
const s1 = await apiStatus(page, { overview: '/overview?commodity=tungsten' })
ok('a protected API call works with the token', s1.overview === 200, JSON.stringify(s1))

// a settings change is logged under the name in the token
await page.goto(APP + '/configuration'); await page.waitForSelector('#cfg-cap-on')
await page.locator('#cfg-cap-on').check(); await page.fill('#cfg-cap', '9')
await Promise.all([
  page.waitForResponse((r) => r.url().includes('/api/settings') && r.request().method() === 'PUT' && r.ok()),
  page.locator('section:has(#cfg-cap)').getByRole('button', { name: 'Save', exact: true }).click(),
])
await page.locator('section:has(h2:text("Change log"))').getByText('Risk Analyst A').waitFor()
ok('a settings change is logged under the signed-in name', (await page.locator('section:has(h2:text("Change log")) tbody').innerText()).includes('Risk Analyst A'))
await page.reload(); await page.getByRole('heading', { name: 'Configuration' }).waitFor()
ok('the session survives a reload', (await page.locator('.devrole').innerText()).includes('Risk Analyst A'))
ok('an analyst has no Simulator screen', (await page.getByRole('link', { name: /Simulator/ }).count()) === 0)

// the user menu at the top right
await page.locator('.user-trigger').click()
const opts = await page.locator('[role=menuitemradio]:not([data-theme-option])').allInnerTexts()
ok('the user menu lists the five demo accounts', opts.length === 5, opts.map((o) => o.split('\n')[0].replace(/^\w\w/, '').trim()).join(' | '))
ok('and marks the current user', (await page.locator('[role=menuitemradio][aria-checked=true]:not([data-theme-option])').innerText()).includes('Risk Analyst A'))
await page.getByRole('menuitemradio', { name: /Executive Viewer/ }).click()
await page.waitForFunction(() => /Executive Viewer/.test(document.querySelector('.user-trigger')?.textContent ?? ''))
ok('switching signs in as the chosen user without leaving the page', new URL(page.url()).pathname === '/configuration' || (await page.getByRole('heading', { name: 'Access denied' }).count()) > 0)
ok('a viewer sees only the viewer menu', !(await page.locator('nav a').allInnerTexts()).some((t) => /Configuration|Data & quotes|Supplier master/.test(t)))
const s3 = await apiStatus(page, { overview: '/overview?commodity=tungsten' })
ok('and the API accepts the new user\'s token', s3.overview === 200, JSON.stringify(s3))
await page.locator('.user-trigger').click()
await page.getByRole('menuitemradio', { name: /Data Steward/ }).click()
await page.waitForFunction(() => /Data Steward/.test(document.querySelector('.user-trigger')?.textContent ?? ''))
await page.goto(APP + '/configuration'); await page.getByRole('heading', { name: 'Configuration' }).waitFor()
ok('switching to a steward opens Configuration', true)
await page.locator('.user-trigger').click()
await page.keyboard.press('Escape')
ok('Escape closes the menu', (await page.getByRole('menu').count()) === 0)
const heldBefore = await page.evaluate(() => Object.keys(sessionStorage).filter((k) => k.startsWith('proto.live.v1.')).length)
if (heldBefore === 0) throw new Error('cannot run: no copy of server data is held in the tab before sign-out, so clearing at sign-out cannot be checked')
// the redirect to the identity provider wipes the tab's storage itself, which would hide whether the app cleared its copies: so look at what the tab still held at the moment
// it unloaded for that redirect (written to localStorage, which the redirect does not wipe)
await page.evaluate(() => { window.addEventListener('pagehide', () => { try { localStorage.setItem('__live_at_signout', String(Object.keys(sessionStorage).filter((k) => k.startsWith('proto.live.v1.')).length)) } catch { /* none */ } }) })
await page.locator('.user-trigger').click()
await page.getByRole('menuitem', { name: 'Sign out' }).click()
await page.waitForURL(/localhost:8180|127\.0\.0\.1/)
for (let attempt = 0; attempt < 6; attempt += 1) {
  try {
    await page.goto(APP + '/market', { waitUntil: 'domcontentloaded', timeout: 60000 })
    break
  } catch (e) {
    if (attempt < 5 && /ERR_ABORTED|ERR_CONNECTION|NS_ERROR/.test(String(e))) {
      await page.waitForTimeout(1500 + attempt * 500)
      continue
    }
    throw e
  }
}
await page.locator('#login-user').waitFor({ state: 'visible', timeout: 60000 })
ok('after signing out the sign-in box returns', true)
const atSignout = await page.evaluate(() => localStorage.getItem('__live_at_signout'))
if (atSignout === null) throw new Error('cannot run: the tab did not record what it held when it unloaded for sign-out')
ok('sign-out leaves no copy of server data in the tab', atSignout === '0', `held ${atSignout} copies at sign-out`)
await ctx.close()

// 2. a user limited to tungsten
ctx = await browser.newContext({ viewport: { width: 1400, height: 900 } }); page = await ctx.newPage()
await login(page, 'tungsten.analyst')
await page.getByRole('heading', { name: /market overview/i }).waitFor()
ok('a tungsten-only user sees tungsten as the commodity', (await page.locator('.commodity-trigger').innerText()).includes('Tungsten'))
ok('and is told so', (await page.locator('.devrole').innerText()).includes('tungsten only'))
const s2 = await apiStatus(page, { alert: '/alerts/AL-T-001', overview: '/overview?commodity=tungsten', retired: '/overview?commodity=wheat' })
ok('the API serves tungsten and rejects the retired commodity', s2.alert === 200 && s2.overview === 200 && s2.retired === 422, JSON.stringify(s2))
await ctx.close()

// 3. a viewer
ctx = await browser.newContext({ viewport: { width: 1400, height: 900 } }); page = await ctx.newPage()
await login(page, 'executive.viewer')
await page.getByRole('heading', { name: /market overview/i }).waitFor()
const nav = await page.locator('nav a').allInnerTexts()
ok('a viewer sees the market, dashboard, requirement, comparison and stress test', ['Market overview', 'Supplier dashboard', 'Requirement', 'Comparison', 'Stress test'].every((n) => nav.includes(n)), nav.join(', '))
ok('and no data, decision, master, review, configuration or admin screens', !nav.some((t) => /Data & quotes|Decision & pack|Supplier master|Data review|Configuration|Source health|Rules and data|Simulator/.test(t)), nav.join(', '))
await page.goto(APP + '/configuration')
await page.getByRole('heading', { name: 'Access denied' }).waitFor()
ok('and is told so when opening one by address', true)
await ctx.close()

// 4. an admin
ctx = await browser.newContext({ viewport: { width: 1400, height: 900 } }); page = await ctx.newPage()
await login(page, 'platform.admin', '/configuration')
await page.getByRole('heading', { name: 'Configuration' }).waitFor()
ok('a deep link survives the login', new URL(page.url()).pathname === '/configuration', page.url())
ok('an admin can change the comparison cap', await page.locator('#cfg-cap-on').isEnabled())
await page.goto(APP + '/sources'); await page.getByRole('heading', { name: /Source and pipeline health/ }).waitFor(); await page.waitForSelector('text=Pause')
ok('an admin can pause sources', (await page.getByRole('button', { name: 'Pause' }).count()) > 0)
await ctx.close()

// 5. Story mode is not in the menu: a typed /story, signed out, opens the start dialog after sign-in
ctx = await browser.newContext({ viewport: { width: 1400, height: 900 } }); page = await ctx.newPage()
await login(page, 'platform.admin', '/story')
await page.getByTestId('story-start').waitFor({ state: 'visible' })
ok('/story typed while signed out: after sign-in the Story mode start dialog opens (Guided and Explore)', new URL(page.url()).pathname === '/story' && (await page.getByTestId('story-start-guided').count()) === 1 && (await page.getByTestId('story-start-explore').count()) === 1, page.url())
ok('and the left menu has no Story mode entry', (await page.getByTestId('story-menu').count()) === 0)
await ctx.close()

await finish(browser)
