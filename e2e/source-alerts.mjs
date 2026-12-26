// D-02: Source health raises an in-app alert for the Data Steward and the Platform Admin when a Credibl source turns stale or a product degrades.
// Dev suite (replay API with TEST_ENDPOINTS=1, dev sign-in).   APP_URL=http://127.0.0.1:5180 node source-alerts.mjs
import { APP, as, devPage, launch, reporter, resetStores } from './lib.mjs'

await resetStores()
const { ok, finish } = reporter()
const browser = await launch()
const { page: p, errors } = await devPage(browser)
const SRC = 'src-credibl-c05_registry'
const state = (body) => fetch(`${APP}/api/test/source-state`, { method: 'POST', headers: { 'content-type': 'application/json' }, body: JSON.stringify({ sourceId: SRC, ...body }) })
const open = async (who) => { await p.goto(as('/sources', who)); await p.waitForSelector('.page-head h1'); await p.waitForTimeout(1500) }

try {
  // a healthy stack: no alert
  await open('u-steward')
  // other sources may already be in alert for real (the saved C-08 answer says a customs source is stale, and the health answer says degraded), so the checks follow the one source this suite changes
ok('nothing is wrong with C-05: it has no alert', (await p.locator(`[data-testid^="source-alert-${SRC}-"]`).count()) === 0)

  // a source turns stale
  ok('the test hook makes a source stale', (await state({ hoursStale: 400 })).ok)
  await open('u-steward')
  const stale = p.getByTestId(`source-alert-${SRC}-stale`)
  ok('the Data Steward sees a "Turned stale" alert naming the source', (await stale.count()) === 1 && /Turned stale/.test(await stale.innerText()) && /C-05/.test(await stale.innerText()), await stale.innerText().catch(() => ''))
  const srcRow = p.locator('tr', { hasText: 'Credibl C-05 ' }).first()
  ok('the column says whose copy it is, and the row says Credibl\'s source is late', (await p.getByRole('columnheader', { name: /Our copy/ }).count()) === 1 && /Credibl source late/.test(await srcRow.innerText()), (await srcRow.innerText()).replace(/\s+/g, ' '))
  ok('the alert says who it is for', /Data Steward and Platform Admin/.test(await p.getByTestId('source-alerts').innerText()))
  await open('u-admin')
  ok('the Platform Admin sees the same alert', (await p.getByTestId(`source-alert-${SRC}-stale`).count()) === 1)
  await open('u-analyst-a')
  ok('a Risk Analyst does not get any alert', (await p.getByTestId('source-alerts').count()) === 0)
  const asAnalyst = await p.evaluate(async () => (await fetch('/api/source-alerts', { headers: { 'X-Actor-Id': 'u-analyst-a', 'X-Actor-Name': 'Analyst', 'X-Actor-Role': 'analyst' } })).status)
  ok('and the alerts are refused for the analyst on the server too', asAnalyst === 403 || asAnalyst === 401, String(asAnalyst))

  // it clears when the source is fresh again
  await state({ restore: true })
  await open('u-steward')
  ok('when the source is fresh again its alert clears', (await p.locator(`[data-testid^="source-alert-${SRC}-"]`).count()) === 0)

  // a product degrades
  const r = await state({ degraded: true })
  ok('the test hook marks the newest answer of a product degraded', r.ok, String(r.status))
  await open('u-steward')
  const deg = p.getByTestId(`source-alert-${SRC}-degraded`)
  ok('the Data Steward sees a "Product degraded" alert', (await deg.count()) === 1 && /Product degraded/.test(await deg.innerText()), await deg.innerText().catch(() => ''))
} finally {
  await state({ restore: true })
}
await open('u-steward')
ok('after the restore C-05 has no alert', (await p.locator(`[data-testid^="source-alert-${SRC}-"]`).count()) === 0)
ok('no script errors', errors.filter((e) => !/403|401/.test(e)).length === 0, errors.join(' | '))
await finish(browser)
