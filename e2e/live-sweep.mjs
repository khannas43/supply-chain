// Post-go-live check: every menu route as analyst and as steward, with stored live answers.
// Fails on a page error or console error. Not part of the gate (needs live data).
// Usage:  AUTH_MODE=dev, then APP_URL=http://127.0.0.1:5180 node live-sweep.mjs
import { as, devPage, launch, reporter } from './lib.mjs'

const { ok, finish } = reporter()
const browser = await launch()
const { page: p, errors } = await devPage(browser)

const ROLES = [
  ['u-analyst-a', 'analyst'],
  ['u-steward', 'steward'],
]

const go = async (path, id) => {
  await p.goto(as(path, id))
  await p.waitForSelector('.page-head h1', { timeout: 60000 })
  await p.waitForTimeout(800)
}

for (const [id, who] of ROLES) {
  errors.length = 0
  await go('/market', id)
  const parents = p.locator('nav .nav-parent')
  const n = await parents.count()
  for (let i = 0; i < n; i++) {
    const b = parents.nth(i)
    if ((await b.getAttribute('aria-expanded')) !== 'true') await b.click()
  }
  const hrefs = await p.locator('nav .submenu a').evaluateAll((as) => [...new Set(as.map((a) => a.getAttribute('href')).filter(Boolean))])
  ok(`${who}: the menu lists routes`, hrefs.length >= 8, `${hrefs.length}`)
  for (const href of hrefs) {
    errors.length = 0
    const path = new URL(href, 'http://local').pathname
    await go(path, id)
    ok(`${who} ${path}: no page or console error`, errors.length === 0, errors.join(' | '))
  }
}

// C-09 (24 Dec): the sanctions block on a profile and the possible matches in Data review, read from what is stored. Nothing here calls Credibl.
for (const [id, who] of ROLES) {
  errors.length = 0
  await go('/suppliers/A', id)
  ok(`${who} /suppliers/A: the sanctions block shows the result, the lists and the fixed note`, (await p.getByTestId('sanctions-block').count()) === 1 && (await p.getByTestId('sanc-fixed-note').innerText()).includes('Ownership chains, people and addresses are not screened.'))
  ok(`${who} /suppliers/A: the sanctions block has no page or console error`, errors.length === 0, errors.join(' | '))
  errors.length = 0
  await go('/review', id)
  ok(`${who} /review: Data review shows the possible sanctions matches section`, (await p.getByTestId('c09-review').count()) === 1, 'c09-review missing (C-09 not stored?)')
  ok(`${who} /review: no page or console error`, errors.length === 0, errors.join(' | '))
}

await finish(browser)
