// D-01: every pack and CSV carries the required credit lines, and a restricted figure never leaves the app.
// A restricted figure is one the supplier marks derived_only or never_show: its raw value may be shown to nobody and is never exported. A source whose licence is not confirmed is
// withheld from exports. Dev suite (replay API, dev sign-in).   APP_URL=http://127.0.0.1:5180 node licence-exports.mjs
import { readFileSync } from 'node:fs'
import { as, launch, reporter, resetStores, openSections } from './lib.mjs'

await resetStores()
const { ok, finish } = reporter()
const browser = await launch()
const ctx = await browser.newContext({ viewport: { width: 1440, height: 1000 }, acceptDownloads: true })
const p = await ctx.newPage()
const errors = []; p.on('pageerror', (e) => errors.push(String(e)))
await p.route('**/api/auth/config', (r) => r.fulfill({ json: { mode: 'dev' } }))
const goto = async (path, id = 'u-analyst-a') => { await p.goto(as(path, id)); await p.waitForSelector('.page-head h1'); await p.waitForTimeout(600); if (/^\/market($|[?#])/.test(path)) await openSections(p) }
const grab = async (click) => { const [dl] = await Promise.all([p.waitForEvent('download'), click()]); return readFileSync(await dl.path(), 'utf8') }

// the raw values the supplier marks restricted, read from the answers the app holds
await goto('/market')
const restricted = await p.evaluate(async () => {
  const { answersWhere } = await import('/src/data/credibl/store.ts')
  const out = new Set()
  const walk = (o) => {
    if (Array.isArray(o)) return o.forEach(walk)
    if (o && typeof o === 'object') {
      const d = o.source && o.source.display
      if ((d === 'derived_only' || d === 'never_show') && o.value != null && String(o.value).length >= 4) out.add(String(o.value))
      Object.values(o).forEach(walk)
    }
  }
  answersWhere(() => true).forEach((a) => walk(a.data))
  return [...out]
})
ok('the answers hold restricted figures to test against (derived_only trade tonnes and scores)', restricted.length >= 5, `${restricted.length} values`)
const leaks = (text) => restricted.filter((v) => new RegExp(`(?<![\\d.])${v.replace(/\./g, '\\.')}(?![\\d])`).test(text))

// ---- the network CSV ----
await goto('/network')
await p.waitForSelector('[data-testid="csv"]')
await p.locator('#net-whole').check().catch(() => {}); await p.waitForTimeout(500)
const net = await grab(() => p.getByTestId('csv').click())
const lines = net.trim().split('\n')
ok('the network CSV has a credit column', /,"?credit"?$/.test(lines[0]), lines[0])
const comtradeRows = lines.filter((l) => /\(C-03\)/.test(l))
// the trade links are derived-only, so none of them is in the CSV today; if one ever is, it must carry its credit
ok('any row that rests on C-03 carries Credibl and the UN Comtrade credit', comtradeRows.every((l) => /Data supplied by Credibl/.test(l) && /UN Comtrade/.test(l)), comtradeRows[0]?.slice(-160) ?? [...new Set(lines.map((l) => l.split(',')[6]))].join(' ; ').slice(0, 400))
const c05Rows = lines.filter((l) => /C-05 /.test(l))
ok('the rows that rest on C-05 carry the Credibl credit line', c05Rows.length > 0 && c05Rows.every((l) => /Data supplied by Credibl/.test(l)), `${c05Rows.length} rows`)
ok('a restricted figure is nowhere in the network CSV', leaks(net).length === 0, leaks(net).join(', '))
ok('and no row rests on a source whose licence is to be confirmed', !/To be confirmed|rights to be confirmed/i.test(net))

// ---- an issued pack ----
await goto('/decision', 'u-admin'); await p.waitForSelector('#rec')
await p.selectOption('#rec', { index: 1 })
await p.fill('#why', 'Lowest landed cost with green ratings on every dimension.')
await p.getByRole('button', { name: 'Submit for review' }).click()
await goto('/decision'); await p.waitForSelector('#rec')
await p.getByRole('button', { name: 'Confirm the comparison and pack' }).click()
await p.getByRole('button', { name: /Issue pack version 1/ }).click()
await p.getByRole('button', { name: 'Open', exact: true }).click(); await p.waitForSelector('[aria-label="Issued pack version 1"]')
const shown = (await p.getByTestId('pack-credits').innerText()).replace(/\s+/g, ' ')
ok('the pack on screen carries the credit lines', /Data supplied by Credibl/.test(shown) && /U\.S\. Geological Survey/.test(shown) && /UN Comtrade/.test(shown), shown.slice(0, 200))
const csv = await grab(() => p.getByRole('button', { name: 'CSV', exact: true }).first().click())
const tail = csv.slice(csv.indexOf('"Credits"'))
ok('the pack CSV ends with a Credits section: the Credibl line and each source credit', csv.includes('"Credits"') && /"Credit","Data supplied by Credibl/.test(tail) && /"Credit","U\.S\. Geological Survey"/.test(tail) && /UN Comtrade/.test(tail), tail.slice(0, 200))
ok('a restricted figure is nowhere in the pack CSV or on the pack', leaks(csv).length === 0 && leaks(await p.locator('.pack').innerText()).length === 0, [...leaks(csv)].join(', '))
ok('a figure whose licence is to be confirmed is withheld in the pack CSV, with no score beside it', /"Withheld","Withheld: licence to be confirmed"/.test(csv) && !/To be confirmed","[0-9]/.test(csv))
ok('no script errors', errors.length === 0, errors.join(' | '))
await finish(browser)
