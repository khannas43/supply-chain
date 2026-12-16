// The Data review screen while the review queue is still arriving from the server. It starts from its seed, so without a loading state it would show seed items
// (or "Nothing waiting") as if they were the real queue. This check holds the server's answer back and looks at what a person sees.
// A check that cannot run fails loudly: if the request is never seen the suite throws.
//   APP_URL=http://127.0.0.1:5180 node review-loading.mjs      (needs the API in dev mode with the test endpoints)
import { APP, as, devPage, launch, reporter, resetStores } from './lib.mjs'

await resetStores()
const { ok, finish } = reporter()
const browser = await launch()
const body = async (p) => (await p.locator('body').innerText()).replace(/\s+/g, ' ')

// 1. the answer is held back
{
  const { ctx, page: p, errors } = await devPage(browser)
  let release; const held = new Promise((r) => { release = r }); let seen = false
  await p.route('**/api/review', async (route) => {
    if (route.request().method() !== 'GET') return route.continue()
    seen = true; await held; await route.continue()
  })
  await p.goto(as('/review', 'u-admin')); await p.waitForSelector('.page-head h1')
  await p.waitForTimeout(1500) // long enough for the first render and any seed to show
  if (!seen) throw new Error('cannot run: the page never asked the server for the review queue, so the loading state cannot be checked')
  const t = await body(p)
  ok('while the queue is loading, the screen says it is loading', /Loading the review queue/.test(t), t.slice(0, 300))
  ok('and does not show the empty state "Nothing waiting" as if the queue were empty', !/Nothing waiting/.test(t))
  ok('nor the seed items or their counts as if they were the real queue', (await p.locator('section[aria-label^="Review item"]').count()) === 0 && !/Open items/.test(t), t.slice(0, 300))
  release()
  await p.getByText('Open items').first().waitFor({ state: 'visible', timeout: 15000 })
  const after = await body(p)
  ok('when the queue arrives, the loading message goes and the queue shows', !/Loading the review queue/.test(after) && (await p.locator('section[aria-label^="Review item"]').count()) > 0, after.slice(0, 200))
  ok('no page errors while it loaded', errors.filter((e) => !/aborted|ERR_FAILED/i.test(e)).length === 0, errors.join(' | '))
  await ctx.close()
}

// 2. the server does not answer at all: the screen must not say "Loading" for ever
{
  const { ctx, page: p } = await devPage(browser)
  let seen = false
  await p.route('**/api/review', (route) => { if (route.request().method() === 'GET') { seen = true; return route.abort() } return route.continue() })
  await p.goto(as('/review', 'u-admin')); await p.waitForSelector('.page-head h1')
  await p.waitForFunction(() => !/Loading the review queue/.test(document.body.innerText), null, { timeout: 15000 }).catch(() => undefined)
  if (!seen) throw new Error('cannot run: the page never asked the server for the review queue')
  const t = await body(p)
  ok('if the server cannot be reached, the loading message does not stay for ever', !/Loading the review queue/.test(t), t.slice(0, 300))
  await ctx.close()
}
await finish(browser)
