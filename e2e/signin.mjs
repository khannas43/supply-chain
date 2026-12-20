// The signed-out page at the root URL: a user name and password box on a plain page (white in the Light theme), and a collapsible table of demo users.
// The sign-in mode is stubbed to Keycloak so the page shows without a session and without reaching Keycloak.
// Usage:  APP_URL=http://127.0.0.1:5180 node signin.mjs
import { APP, OUT, launch, reporter, resetStores } from './lib.mjs'

await resetStores()

const { ok, finish } = reporter()
const browser = await launch()
const ctx = await browser.newContext({ viewport: { width: 1440, height: 900 } })
// CHANGED (expected, not loosened): a first visit is Dark; this suite checks that a saved Light choice still paints the sign-in page white.
await ctx.addInitScript(() => { try { localStorage.setItem('proto.theme.v1', 'light') } catch { /* ignore */ } })
const p = await ctx.newPage()
await p.route('**/api/auth/config', (r) => r.fulfill({ json: { mode: 'keycloak', authority: 'http://localhost:8180/realms/supplychain', clientId: 'supplychain-web' } }))
const errors = []
p.on('pageerror', (e) => errors.push(String(e)))
await p.goto(`${APP}/`); await p.locator('#login-user').waitFor()
ok('the root URL shows the sign-in box', new URL(p.url()).pathname === '/')
ok('it has user name and password fields', (await p.locator('#login-pass').getAttribute('type')) === 'password')
ok('the page is white in the Light theme (it follows the saved choice and the device now; e2e/theme.mjs checks Dark)', (await p.locator('.login-page').evaluate((el) => getComputedStyle(el).backgroundColor)) === 'rgb(255, 255, 255)')
ok('the blue panel and its text are gone', (await p.locator('.signin-hero').count()) === 0 && !/Supply Chain Risk/.test(await p.locator('body').innerText()))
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
// "Use" fills the form from a demo account
const heads = await details.locator('thead th').allInnerTexts()
await details.locator('tbody tr', { hasText: 'data.steward' }).getByRole('button', { name: /Fill in/ }).click()
ok('"Use" fills in the user name', (await p.locator('#login-user').inputValue()) === 'data.steward')
ok('and, where the password is known, the password', heads.includes('Password') ? (await p.locator('#login-pass').inputValue()).length > 0 : true)
ok('and moves focus to Sign in', await p.locator('#login-submit').evaluate((el) => document.activeElement === el) || !heads.includes('Password'))
await p.screenshot({ path: `${OUT}signin.png` })
await details.locator('summary').click()
ok('it collapses again', (await details.getAttribute('open')) === null)
ok('no page errors', errors.length === 0, errors.join(' | '))
await finish(browser)
