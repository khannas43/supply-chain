// The signed-out page at the root URL: the landing globe and the sign-in card (user name and password), with the demo accounts list.
// The sign-in mode is stubbed to Keycloak so the page shows without a session and without reaching Keycloak.
// Usage:  APP_URL=http://127.0.0.1:5180 node signin.mjs
import { APP, OUT, launch, reporter, resetStores } from './lib.mjs'

await resetStores()

const { ok, finish } = reporter()
const browser = await launch({ folds: 'default' })
const ctx = await browser.newContext({ viewport: { width: 1440, height: 900 } })
// CHANGED (expected, not loosened): the sign-in page is always Dark (25 Dec). Light is saved here to show that it does not follow it.
await ctx.addInitScript(() => { try { if (!localStorage.getItem('proto.theme.v1')) localStorage.setItem('proto.theme.v1', 'light') } catch { /* ignore */ } })
const p = await ctx.newPage()
await p.route('**/api/auth/config', (r) => r.fulfill({ json: { mode: 'keycloak', authority: 'http://localhost:8180/realms/supplychain', clientId: 'supplychain-web' } }))
const errors = []
p.on('pageerror', (e) => errors.push(String(e)))
await p.goto(`${APP}/`); await p.locator('#login-user').waitFor()
ok('the root URL shows the sign-in box', new URL(p.url()).pathname === '/')
ok('it has user name and password fields', (await p.locator('#login-pass').getAttribute('type')) === 'password')
const themeNow = (q) => q.evaluate(() => ({ theme: document.documentElement.dataset.theme, scheme: document.documentElement.style.colorScheme, bg: getComputedStyle(document.body).backgroundColor, saved: localStorage.getItem('proto.theme.v1') }))
const isDark = (t) => t.theme === 'dark' && t.bg === 'rgb(15, 19, 25)'
ok('the landing page is Dark with Light saved, and the saved choice is kept', (await p.locator('.login-page').count()) === 1 && isDark(await themeNow(p)) && (await themeNow(p)).saved === 'light', JSON.stringify(await themeNow(p)))
ok('the sign-in page shows the globe', (await p.locator('.landing-globe canvas').count()) === 1)
ok('the card is usable on first paint', await p.locator('#login-user').isVisible() && await p.locator('#login-submit').isVisible())
await p.locator('.landing-globe canvas').waitFor()
await p.waitForTimeout(1500)
ok('Sign in stays disabled until both fields are filled', await p.getByRole('button', { name: 'Sign in', exact: true }).isDisabled())
await p.fill('#login-user', 'platform.admin'); await p.fill('#login-pass', 'x')
ok('and is enabled once they are', await p.getByRole('button', { name: 'Sign in', exact: true }).isEnabled())
await p.getByRole('button', { name: 'Show password' }).click()
ok('the eye icon reveals the password', (await p.locator('#login-pass').getAttribute('type')) === 'text')
const eye = await p.locator('.eye').boundingBox(); const box = await p.locator('#login-pass').boundingBox()
ok('the eye sits inside the password box, at its right end', eye.x >= box.x && eye.x + eye.width <= box.x + box.width && eye.x > box.x + box.width / 2, `eye ${Math.round(eye.x)}-${Math.round(eye.x + eye.width)}, box ${Math.round(box.x)}-${Math.round(box.x + box.width)}`)
ok('no separate Show or Hide button remains', (await p.getByRole('button', { name: /^(Show|Hide)$/ }).count()) === 0)
await p.fill('#login-user', ''); await p.fill('#login-pass', '')
const details = p.locator('details.demo-users')
ok('the demo users table is collapsed by default', (await details.getAttribute('open')) === null)
await details.locator('summary').click()
const rows = await details.locator('tbody tr').count()
ok('it lists the 5 demo users, one per role', rows === 5, `${rows} rows`)
const ids = await details.locator('tbody tr td:first-child').allInnerTexts()
ok('user ids are the Keycloak sign-in names', ids.includes('platform.admin') && ids.includes('procurement.manager') && ids.includes('risk.analyst.a') && !ids.includes('risk.analyst.b'))
const heads = await details.locator('thead th').allInnerTexts()
ok('the demo list shows five user names and no password', rows === 5 && !heads.includes('Password') && (await details.locator('.col-pw').count()) === 0 && !/\bpassword\b/i.test(await details.innerText()), heads.join(' | '))
await details.locator('tbody tr', { hasText: 'data.steward' }).getByRole('button', { name: /Fill in/ }).click()
ok('"Use" fills in the user name', (await p.locator('#login-user').inputValue()) === 'data.steward')
// CHANGED (expected, not loosened): the demo list fills the user name only; the person types the password.
ok('and does not fill the password', (await p.locator('#login-pass').inputValue()) === '')
ok('and moves focus to the password field', await p.locator('#login-pass').evaluate((el) => document.activeElement === el))
await p.screenshot({ path: `${OUT}signin.png` })
await details.locator('summary').click()
ok('it collapses again', (await details.getAttribute('open')) === null)

const contrast = async (page, sel) => {
  if ((await page.locator(sel).count()) === 0) return 0
  return page.locator(sel).first().evaluate((el) => {
  const parse = (c) => { const m = String(c).match(/rgba?\((\d+),\s*(\d+),\s*(\d+)/); return m ? [Number(m[1]), Number(m[2]), Number(m[3])] : [0, 0, 0] }
  const lum = ([r, g, b]) => { const f = (v) => { v /= 255; return v <= 0.03928 ? v / 12.92 : ((v + 0.055) / 1.055) ** 2.4 }; return 0.2126 * f(r) + 0.7152 * f(g) + 0.0722 * f(b) }
  const fg = lum(parse(getComputedStyle(el).color))
  const own = getComputedStyle(el)
  let bg = [255, 255, 255]
  if (own.backgroundColor && own.backgroundColor !== 'rgba(0, 0, 0, 0)' && own.backgroundColor !== 'transparent') bg = parse(own.backgroundColor)
  else if (own.backgroundImage && own.backgroundImage !== 'none') bg = parse(own.backgroundImage)
  else {
    let node = el.parentElement
    while (node) {
      const c = getComputedStyle(node).backgroundColor
      if (c && c !== 'rgba(0, 0, 0, 0)' && c !== 'transparent') { bg = parse(c); break }
      node = node.parentElement
    }
  }
  const L1 = Math.max(fg, lum(bg)), L2 = Math.min(fg, lum(bg))
  return (L1 + 0.05) / (L2 + 0.05)
  })
}
// the other saved choices, on a computer set to light: still Dark, from the first paint
for (const [saved, label] of [['system', 'System on a light computer'], [null, 'nothing saved'], ['light', 'Light']]) {
  const c = await browser.newContext({ viewport: { width: 1440, height: 900 }, colorScheme: 'light' })
  await c.addInitScript((v) => { if (v) localStorage.setItem('proto.theme.v1', v) }, saved)
  await c.route('**/src/main.tsx', async (r) => { await new Promise((res) => setTimeout(res, 1200)); await r.continue() })
  const q = await c.newPage()
  await q.route('**/api/auth/config', (r) => r.fulfill({ json: { mode: 'keycloak', authority: 'http://localhost:8180/realms/supplychain', clientId: 'supplychain-web' } }))
  await q.goto(`${APP}/`, { waitUntil: 'commit' }); await q.waitForTimeout(600)
  const first = await themeNow(q)
  await q.locator('#login-user').waitFor()
  ok(`${label}: the sign-in page is Dark, before the app loads and after`, first.theme === 'dark' && first.scheme === 'dark' && isDark(await themeNow(q)) && (await themeNow(q)).saved === saved, JSON.stringify({ first, after: await themeNow(q) }))
  await c.close()
}

// sign in with Light saved: the app is Light; signing out returns to Dark. Keycloak is stubbed; the API answers as the dev identity.
{
  const c = await browser.newContext({ viewport: { width: 1440, height: 900 } })
  await c.addInitScript(() => localStorage.setItem('proto.theme.v1', 'light'))
  const q = await c.newPage()
  const realm = 'http://localhost:8180/realms/supplychain'
  const jwt = `x.${Buffer.from(JSON.stringify({ sub: 'u-analyst-a', name: 'Risk Analyst A', preferred_username: 'risk.analyst.a', realm_access: { roles: ['analyst'] } })).toString('base64url')}.x`
  await q.route(`${realm}/**`, (r) => r.fulfill({ headers: { 'access-control-allow-origin': '*' }, json: r.request().url().includes('openid-configuration')
    ? { issuer: realm, authorization_endpoint: `${APP}/`, token_endpoint: `${realm}/protocol/openid-connect/token`, end_session_endpoint: `${APP}/` }
    : { access_token: jwt, id_token: jwt, token_type: 'Bearer', expires_in: 300 } }))
  await q.route('**/api/**', (r) => (r.request().url().includes('/api/auth/config')
    ? r.fulfill({ json: { mode: 'keycloak', authority: realm, clientId: 'supplychain-web' } })
    : r.continue({ headers: { ...r.request().headers(), authorization: '', 'x-actor-id': 'u-analyst-a', 'x-actor-name': 'Risk Analyst A', 'x-actor-role': 'analyst' } })))
  await q.goto(`${APP}/`); await q.locator('#login-user').waitFor()
  await q.fill('#login-user', 'risk.analyst.a'); await q.fill('#login-pass', 'x'); await q.locator('#login-submit').click()
  await q.locator('.user-trigger').waitFor()
  const inside = await themeNow(q)
  ok('after sign-in the app uses the saved Light choice', inside.theme === 'light' && inside.saved === 'light', JSON.stringify(inside))
  // what was opened on Market overview is forgotten at sign-out
  await q.goto(`${APP}/market`); await q.getByTestId('fold-trade-flows').click()
  ok('a folded section of Market overview can be opened', (await q.getByTestId('fold-trade-flows').getAttribute('aria-expanded')) === 'true')
  await q.locator('.user-trigger').click(); await q.getByRole('menuitem', { name: /Sign out/ }).click(); await q.locator('#login-user').waitFor()
  ok('and signing out returns to Dark, with the saved choice kept', isDark(await themeNow(q)) && (await themeNow(q)).saved === 'light', JSON.stringify(await themeNow(q)))
  await q.fill('#login-user', 'risk.analyst.a'); await q.fill('#login-pass', 'x'); await q.locator('#login-submit').click(); await q.locator('.user-trigger').waitFor()
  await q.goto(`${APP}/market`); await q.getByTestId('fold-trade-flows').waitFor()
  ok('the next sign-in starts from the default again: folded', (await q.getByTestId('fold-trade-flows').getAttribute('aria-expanded')) === 'false' && (await q.getByTestId('fold-reserve-years').getAttribute('aria-expanded')) === 'true')
  await c.close()
}

await p.evaluate(() => { try { localStorage.setItem('proto.theme.v1', 'dark') } catch { /* ignore */ } })
await p.reload(); await p.locator('#login-user').waitFor()
await p.locator('.landing-globe canvas').waitFor()
await p.waitForTimeout(1500)
await p.screenshot({ path: `${OUT}landing-dark.png` })
await p.fill('#login-user', 'platform.admin'); await p.fill('#login-pass', 'x')
const darkHead = await contrast(p, '.landing-heading')
const darkCard = await contrast(p, '.scr-login-card, .login-box')
const darkBtn = await contrast(p, '#login-submit')
ok('Dark: heading, card text and Sign in meet 4.5:1', darkHead >= 4.5 && darkCard >= 4.5 && darkBtn >= 4.5, JSON.stringify({ darkHead, darkCard, darkBtn }))
ok('no page errors', errors.length === 0, errors.join(' | '))
await ctx.close()

// reduced motion: the globe is static
{
  const c2 = await browser.newContext({ viewport: { width: 1440, height: 900 }, reducedMotion: 'reduce' })
  await c2.addInitScript(() => { try { localStorage.setItem('proto.theme.v1', 'dark') } catch { /* ignore */ } })
  const q = await c2.newPage()
  await q.route('**/api/auth/config', (r) => r.fulfill({ json: { mode: 'keycloak', authority: 'http://localhost:8180/realms/supplychain', clientId: 'supplychain-web' } }))
  const err2 = []
  q.on('pageerror', (e) => err2.push(String(e)))
  await q.goto(`${APP}/`); await q.locator('#login-user').waitFor()
  await q.locator('.landing-globe canvas').waitFor()
  ok('reduced motion gives a static globe', (await q.locator('.landing-globe').getAttribute('data-globe-motion')) === 'static')
  ok('reduced motion: sign-in still works', await q.locator('#login-submit').isVisible())
  ok('reduced motion: no page errors', err2.length === 0, err2.join(' | '))
  await c2.close()
}

// WebGL unavailable: the card still works, no globe, no error
{
  const c3 = await browser.newContext({ viewport: { width: 1440, height: 900 } })
  await c3.addInitScript(() => {
    try { localStorage.setItem('proto.theme.v1', 'dark') } catch { /* ignore */ }
    const orig = HTMLCanvasElement.prototype.getContext
    HTMLCanvasElement.prototype.getContext = function (type, ...args) {
      if (String(type).includes('webgl')) return null
      return orig.call(this, type, ...args)
    }
  })
  const q = await c3.newPage()
  await q.route('**/api/auth/config', (r) => r.fulfill({ json: { mode: 'keycloak', authority: 'http://localhost:8180/realms/supplychain', clientId: 'supplychain-web' } }))
  const err3 = []
  q.on('pageerror', (e) => err3.push(String(e)))
  await q.goto(`${APP}/`); await q.locator('#login-user').waitFor()
  ok('without WebGL the sign-in card still works', await q.locator('#login-user').isVisible() && await q.locator('#login-pass').isVisible())
  ok('without WebGL the globe is not shown', (await q.locator('.landing-globe canvas').count()) === 0)
  ok('without WebGL there is no page error', err3.length === 0, err3.join(' | '))
  await c3.close()
}

// worker failure falls back to the main thread and the globe still appears
{
  const c4 = await browser.newContext({ viewport: { width: 1440, height: 900 } })
  await c4.addInitScript(() => {
    try { localStorage.setItem('proto.theme.v1', 'dark') } catch { /* ignore */ }
    window.Worker = class { constructor() { throw new Error('worker blocked') } }
  })
  const q = await c4.newPage()
  await q.route('**/api/auth/config', (r) => r.fulfill({ json: { mode: 'keycloak', authority: 'http://localhost:8180/realms/supplychain', clientId: 'supplychain-web' } }))
  const err4 = []
  q.on('pageerror', (e) => err4.push(String(e)))
  await q.goto(`${APP}/`); await q.locator('#login-user').waitFor()
  await q.locator('.landing-globe canvas').waitFor({ timeout: 20000 })
  await q.locator('.landing-globe[data-globe-ready="true"]').waitFor({ timeout: 20000 })
  ok('when the worker fails the globe still appears', (await q.locator('.landing-globe canvas').count()) === 1 && (await q.locator('.landing-globe').getAttribute('data-globe-ready')) === 'true')
  ok('when the worker fails there is no page error', err4.length === 0, err4.join(' | '))
  await c4.close()
}

await finish(browser)
