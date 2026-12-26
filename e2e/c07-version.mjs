// C7-04: a new published C-07 version updates the current ratings and leaves issued decision packs unchanged.
// The new version is simulated by rewriting the C-07 country answer the browser receives (the server side is in pytest): dataset c07_risk_scores@2, China one band worse.
// Dev suite (replay API, dev sign-in).   APP_URL=http://127.0.0.1:5180 node c07-version.mjs
import { as, launch, reporter, resetStores, openSections } from './lib.mjs'

await resetStores()
const { ok, finish } = reporter()
const browser = await launch()
const ctx = await browser.newContext({ viewport: { width: 1440, height: 1000 } })
const p = await ctx.newPage()
const errors = []; p.on('pageerror', (e) => errors.push(String(e)))
await p.route('**/api/auth/config', (r) => r.fulfill({ json: { mode: 'dev' } }))

let v2 = false
await p.route('**/api/credibl/answers/c07', async (route) => {
  const res = await route.fetch()
  if (!v2) return route.fulfill({ response: res })
  const rows = await res.json()
  const out = rows.map((r) => {
    if (!/\/scores\/countries$/.test(r.path)) return r
    return { ...r, dataset_version: 'c07_risk_scores@2', meta: { ...r.meta, dataset_version: 'c07_risk_scores@2' },
      data: r.data.map((c) => (c.subject.id === 'CN' ? { ...c, band: 4, raw: c.raw != null ? '3.9' : c.raw } : c)) }
  })
  return route.fulfill({ response: res, json: out })
})
const body = async () => (await p.locator('body').innerText()).replace(/\s+/g, ' ')
const goto = async (path, id = 'u-analyst-a') => { await p.goto(as(path, id)); await p.waitForSelector('.page-head h1'); await p.waitForTimeout(400); if (/^\/market($|[?#])/.test(path)) await openSections(p) }
const risk = async (code) => (await p.locator(`[data-testid="risk-${code}"]`).innerText()).replace(/\s+/g, ' ')

// version 1: China is Amber, band 3
await goto('/market'); await p.waitForSelector('td.heat')
const before = await risk('CN')
ok('version 1: China reads Amber, band 3', /Amber · band 3/.test(before), before)

// an issued pack under version 1
await goto('/decision', 'u-admin'); await p.waitForSelector('#rec')
await p.selectOption('#rec', { index: 1 })
await p.fill('#why', 'Lowest landed cost with green ratings on every dimension.')
await p.getByRole('button', { name: 'Submit for review' }).click()
await goto('/decision', 'u-analyst-a'); await p.waitForSelector('#rec')
await p.getByRole('button', { name: 'Confirm the comparison and pack' }).click()
await p.getByRole('button', { name: /Issue pack version 1/ }).click()
await p.getByRole('button', { name: 'Open', exact: true }).click(); await p.waitForSelector('[aria-label="Issued pack version 1"]')
const packBefore = (await p.locator('.pack').innerText()).replace(/\s+/g, ' ')
ok('the issued pack names the C-07 dataset it was issued under (@1)', /C-07/.test(packBefore) && /c07_risk_scores@1/.test(packBefore), (packBefore.match(/C-07[^.]{0,80}/) ?? [''])[0])

// a new version is published: version 2
v2 = true
await goto('/market'); await p.waitForSelector('td.heat')
const after = await risk('CN')
ok('version 2: the current rating follows the new version (China is now Red, band 4)', /Red · band 4/.test(after), after)
await goto('/sources', 'u-steward')
ok('Source health lists the new dataset version for C-07 (c07_risk_scores@2)', /c07_risk_scores@2/.test(await body()))

// the issued pack is unchanged
await goto('/decision', 'u-analyst-a'); await p.getByRole('button', { name: 'Open', exact: true }).click(); await p.waitForSelector('[aria-label="Issued pack version 1"]')
const packAfter = (await p.locator('.pack').innerText()).replace(/\s+/g, ' ')
ok('the issued pack is unchanged by the new version: same text, still @1, never @2', packAfter === packBefore && /c07_risk_scores@1/.test(packAfter) && !/c07_risk_scores@2/.test(packAfter))

// and going back to version 1 shows the old rating again (nothing was written)
v2 = false
await goto('/market'); await p.waitForSelector('td.heat')
ok('the new version wrote nothing: with version 1 served again China is Amber again', /Amber · band 3/.test(await risk('CN')))
ok('no script errors', errors.length === 0, errors.join(' | '))
await finish(browser)
