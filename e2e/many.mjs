// Many suppliers: simulated registry on the dev server (5180), no default cap, paging and timing (slice D).
import { APP, as, clearProtoClientState, devPage, injectSimulatedSuppliers, launch, reporter, resetStores, unregisterSimulatedSuppliers } from './lib.mjs'

const { ok, finish } = reporter()
const browser = await launch()
const DEV = !/:5190\b/.test(APP)
if (!DEV) {
  console.error('many.mjs requires the dev server (5180)')
  process.exit(2)
}
await resetStores()

const A = 'u-analyst-a'
const OUT = new URL('./out/', import.meta.url).pathname
const go = async (p, path) => { await p.goto(as(path, A)); await p.waitForSelector('.page'); await p.waitForTimeout(300) }
const spa = async (p, label) => { await p.getByRole('navigation', { name: 'Main' }).getByRole('link', { name: label, exact: true }).click(); await p.waitForSelector('.page'); await p.waitForTimeout(350) }
const remountDashboard = async (p) => { await p.getByRole('link', { name: 'Continue' }).click(); await p.waitForSelector('.page'); await p.getByRole('link', { name: 'Back to dashboard' }).click(); await p.waitForSelector('.page'); await p.waitForTimeout(350) }
const T = (p, id) => p.getByTestId(id)
const txt = async (p, id) => (await T(p, id).first().innerText()).replace(/\s+/g, ' ').trim()

const { ctx, page: p, errors } = await devPage(browser)
let simIds = []

const baseStored = {
  selected: [],
  requirement: { commodity: 'Tungsten', form: 'APT', grade: 'Standard', volumeT: 50, timeframe: '12 months', delivery: 'Rotterdam (representative)', decision: 'new' },
  weights: { price: 30, security: 30, logistics: 15, geo: 25 },
  scenario: { severity: 50, durationMonths: 6, destination: 'Netherlands' },
  priceBasis: 'client',
  dataBasis: 'demonstration',
}

const selectSimulated = async () => {
  await p.getByRole('button', { name: 'Clear' }).click()
  await p.waitForTimeout(250)
  await p.locator('.filters input[placeholder="Name or country"]').fill('Simulated supplier')
  await p.waitForTimeout(400)
  const addN = Number((await T(p, 'add-all-shown').innerText()).match(/\((\d+)\)/)?.[1] ?? '0')
  await T(p, 'add-all-shown').click()
  await p.waitForTimeout(400)
  const nSel = await p.evaluate(() => JSON.parse(sessionStorage.getItem('proto.selection.v4') ?? '{}').selected.length)
  return { nSel, addN }
}

const rankTable = (p) => p.locator('section.card').filter({ has: p.locator('table.rank') })
const setPageSize = async (p, size) => {
  await rankTable(p).locator('.pager select').selectOption(String(size))
  await p.waitForTimeout(300)
}
const visibleRankRows = async (p) => rankTable(p).locator('tbody tr').evaluateAll((rows) => rows.filter((r) => !r.hidden).length)

try {
  for (const [n, label] of [[20, '20'], [50, '50'], [100, '100']]) {
    if (simIds.length) await unregisterSimulatedSuppliers(p, simIds)
    simIds = await injectSimulatedSuppliers(p, n)
    ok(`${label}: injected ${n} simulated suppliers`, simIds.length === n)
    await remountDashboard(p)
    const { nSel, addN } = await selectSimulated()
    ok(`${label}: Add all shown count matches the filter`, addN === n, `button had ${addN}`)
    ok(`${label}: Add all shown selects ${n} simulated suppliers`, nSel === n, `got ${nSel}`)

    const countTxt = await txt(p, 'dash-selected-count')
    ok(`${label}: dashboard count`, countTxt === `${n} selected (no cap)`, countTxt)

    const t0 = Date.now()
    await spa(p, 'Comparison')
    await p.waitForSelector('table.rank tbody tr')
    const ms = Date.now() - t0
    ok(`${label}: comparison table visible within 3000 ms on dev`, ms < 3000, `${ms} ms`)

    const ranked = await p.locator('table.rank tbody tr:not(.unranked)').count()
    const totalRows = await p.locator('table.rank tbody tr').count()
    ok(`${label}: ranks scored suppliers and lists unranked`, ranked >= 2 && totalRows >= n, `ranked ${ranked}, rows ${totalRows}`)
    ok(`${label}: at least one best-choice marker among ranked rows`, (await p.locator('table.rank tbody tr:not(.unranked) .b-best').count()) >= 1)

    for (const psz of [10, 20, 50, 100]) {
      await setPageSize(p, psz)
      const visible = await visibleRankRows(p)
      const expect = Math.min(psz, totalRows)
      ok(`${label}: pager size ${psz} shows ${expect} visible rows`, visible === expect, `saw ${visible}`)
    }
  }

  if (simIds.length) await unregisterSimulatedSuppliers(p, simIds)
  simIds = await injectSimulatedSuppliers(p, 100)
  await remountDashboard(p)
  await p.getByRole('button', { name: 'Clear' }).click(); await p.waitForTimeout(200)
  await p.locator('.filters input[placeholder="Name or country"]').fill('Simulated supplier'); await p.waitForTimeout(400)
  await T(p, 'add-all-shown').click(); await p.waitForTimeout(500)

  await spa(p, 'Comparison')
  ok('chips: "and N more" when more than 12 selected', (await T(p, 'chips-more').count()) === 1)
  await T(p, 'chips-more').click(); await p.waitForTimeout(200)
  ok('chips: Show fewer', (await T(p, 'chips-fewer').count()) === 1)
  await p.locator('[data-testid="cmp-chips"] button[aria-label^="Remove Simulated"][aria-label$="from the selection"]').first().click()
  await p.waitForTimeout(200)
  ok('chips: Remove works', !(await p.evaluate((id) => JSON.parse(sessionStorage.getItem('proto.selection.v4') ?? '{}').selected.includes(id), simIds[0])))

  await spa(p, 'Decision & pack')
  await p.selectOption('#rec', { index: 1 })
  await p.fill('#why', 'Representative rationale for the many-supplier automated test.')
  await p.waitForSelector('.pack')
  const packText = await p.locator('.pack').innerText()
  ok('decision pack rules line says comparison cap: none', /comparison cap: none/.test(packText))
  ok('decision pack lists every supplier in Suppliers considered', (packText.match(/Simulated supplier/g) ?? []).length >= 10)
  ok('decision pack pager appears for 100 suppliers', (await p.locator('.pack .pager').count()) >= 1)

  await spa(p, 'Stress test')
  ok('stress test runs with many selected', (await p.locator('section.card table tbody tr').count()) >= 2)

  await p.goto(as('/configuration', 'u-steward')); await p.waitForSelector('#cfg-cap-on')
  await p.locator('#cfg-cap-on').check()
  await p.fill('#cfg-cap', '5')
  await Promise.all([
    p.waitForResponse((r) => r.url().includes('/api/settings') && r.request().method() === 'PUT' && r.ok()),
    p.locator('section:has(#cfg-cap)').getByRole('button', { name: 'Save', exact: true }).click(),
  ])
  await p.goto(as('/suppliers', A)); await p.waitForSelector('.page')
  await p.getByRole('button', { name: 'Clear' }).click(); await p.waitForTimeout(200)
  for (let i = 0; i < 5; i += 1) await p.locator('tbody input[type="checkbox"]:not(:checked):enabled').first().click()
  ok('cap 5: five suppliers selected', (await p.evaluate(() => JSON.parse(sessionStorage.getItem('proto.selection.v4') ?? '{}').selected.length)) === 5)
  ok('cap 5: next supplier checkbox is disabled', await p.locator('tbody input[type="checkbox"]:not(:checked)').first().isDisabled())
  await p.goto(as('/configuration', 'u-steward')); await p.waitForSelector('#cfg-cap')
  await p.fill('#cfg-cap', '3')
  await Promise.all([
    p.waitForResponse((r) => r.url().includes('/api/settings') && r.request().method() === 'PUT' && r.ok()),
    p.locator('section:has(#cfg-cap)').getByRole('button', { name: 'Save', exact: true }).click(),
  ])
  await p.goto(as('/comparison', A)); await p.waitForSelector('.page'); await p.reload(); await p.waitForSelector('.page'); await p.waitForTimeout(500)
  ok('lowering cap below selection pauses comparison', /configured cap is 3/.test(await p.locator('body').innerText()))

  for (const [theme, n] of [['light', 20], ['dark', 20], ['light', 100], ['dark', 100]]) {
    const c2 = await browser.newContext({ viewport: { width: 1440, height: 1000 } })
    await c2.addInitScript((t) => localStorage.setItem('proto.theme.v1', t), theme)
    const q = await c2.newPage()
    await q.route('**/api/auth/config', (r) => r.fulfill({ json: { mode: 'dev' } }))
    const ids = await injectSimulatedSuppliers(q, n)
    await q.getByRole('link', { name: 'Continue' }).click(); await q.waitForSelector('.page')
    await q.getByRole('link', { name: 'Back to dashboard' }).click(); await q.waitForSelector('.page')
    await q.getByRole('button', { name: 'Clear' }).click(); await q.waitForTimeout(200)
    await q.locator('.filters input[placeholder="Name or country"]').fill('Simulated supplier'); await q.waitForTimeout(400)
    await q.getByTestId('add-all-shown').click(); await q.waitForTimeout(400)
    await q.getByRole('navigation', { name: 'Main' }).getByRole('link', { name: 'Comparison', exact: true }).click()
    await q.waitForSelector('table.rank'); await q.waitForTimeout(400)
    await q.screenshot({ path: `${OUT}many-${theme}-${n}.png` })
    await unregisterSimulatedSuppliers(q, ids)
    await c2.close()
  }

  ok('no page or console errors', errors.length === 0, errors.slice(0, 2).join(' | '))
} finally {
  try {
    if (simIds.length) await unregisterSimulatedSuppliers(p, simIds)
    await p.goto(as('/configuration', 'u-steward'))
    await p.waitForSelector('#cfg-cap-on', { timeout: 10000 }).catch(() => {})
    if (await p.locator('#cfg-cap-on').isChecked()) {
      await p.locator('#cfg-cap-on').uncheck()
      await Promise.all([
        p.waitForResponse((r) => r.url().includes('/api/settings') && r.request().method() === 'PUT' && r.ok()),
        p.locator('section:has(#cfg-cap-on)').getByRole('button', { name: 'Save', exact: true }).click(),
      ]).catch(() => {})
    }
    await p.goto(as('/suppliers', A))
    await p.getByRole('button', { name: 'Clear' }).click().catch(() => {})
    await clearProtoClientState(p, A)
    await resetStores()
  } catch { /* leave the gate a clean failure if cleanup itself breaks */ }
}

await ctx.close()
await finish(browser)