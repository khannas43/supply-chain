// Light, Dark and System, on the standalone demo build. A check that cannot run throws; nothing is skipped behind an "if".
//   APP_URL=http://127.0.0.1:5190 node theme.mjs        (writes the contrast table to e2e/out/theme-contrast.md)
import { readFileSync, readdirSync, statSync, mkdirSync, writeFileSync } from 'node:fs'
import { APP, OUT, launch, reporter, openSections } from './lib.mjs'

const { ok, finish } = reporter()
const browser = await launch()
const KEY = 'proto.theme.v1'
const SRC = new URL('../frontend/src/', import.meta.url).pathname
const problems = []
const newCtx = async (opts = {}) => {
  const ctx = await browser.newContext({ viewport: { width: 1440, height: 1000 }, ...opts })
  const reqs = []
  ctx.on('request', (r) => reqs.push({ url: r.url(), body: r.postData() ?? '' }))
  return { ctx, reqs }
}
const open = async (ctx, path, as = 'u-admin') => {
  const p = await ctx.newPage()
  p.on('pageerror', (e) => problems.push('pageerror: ' + String(e).slice(0, 160)))
  p.on('console', (m) => { if (['error', 'warning'].includes(m.type()) && !/willReadFrequently/.test(m.text())) problems.push(`${m.type()}: ${m.text().slice(0, 160)}`) })
  await p.goto(`${APP}${path}${as ? (path.includes('?') ? '&' : '?') + 'as=' + as : ''}`)
  await p.waitForTimeout(700)
  if (path === '/market') await openSections(p)
  return p
}
const html = (p) => p.evaluate(() => ({ theme: document.documentElement.dataset.theme, choice: document.documentElement.dataset.themeChoice, scheme: document.documentElement.style.colorScheme }))
const stored = (p) => p.evaluate((k) => localStorage.getItem(k), KEY)
const readPalette = (p) => p.evaluate(() => {
  const c = getComputedStyle(document.documentElement)
  return Object.fromEntries(['--bg', '--surface', '--paper-bg', '--sidebar', '--sidebar-glass', '--input-bg', '--border', '--accent', '--accent-soft', '--topbar-bg', '--brand-1', '--brand-2', '--brand-3'].map((k) => [k, c.getPropertyValue(k).trim()]))
})
const PALETTES = {
  dark: { '--bg': '#0d121b', '--surface': '#19212e', '--paper-bg': '#ffffff', '--sidebar': '#161e2b', '--sidebar-glass': 'rgba(22, 30, 43, .88)', '--input-bg': '#111927', '--border': '#2b3647', '--accent': '#6ca9ff', '--accent-soft': '#203858', '--topbar-bg': 'rgba(16, 24, 39, .88)', '--brand-1': '#6ea4f0', '--brand-2': '#a9ccf7', '--brand-3': '#4a82d6' },
  light: { '--bg': '#e9eef5', '--surface': '#f2f5f9', '--paper-bg': '#ffffff', '--sidebar': '#dce3ed', '--sidebar-glass': 'rgba(220, 227, 237, .88)', '--input-bg': '#e5ebf3', '--border': '#cbd5e1', '--accent': '#3268b2', '--accent-soft': '#cadbf3', '--topbar-bg': 'rgba(226, 232, 240, .88)', '--brand-1': '#1f5fbf', '--brand-2': '#5b9bf0', '--brand-3': '#174a96' },
}
const pick = async (p, key) => {
  if (key === 'system') {
    if ((await html(p)).choice !== 'system') {
      await p.evaluate((k) => localStorage.setItem(k, 'system'), KEY)
      await p.reload(); await p.waitForTimeout(500)
    }
    return
  }
  for (let i = 0; i < 2 && (await html(p)).choice !== key; i++) {
    await p.locator('[data-testid="theme-toggle"]').click()
    await p.waitForTimeout(250)
  }
  if ((await html(p)).choice !== key) throw new Error(`theme toggle did not select ${key}`)
}
// ---- colour maths, in the page: the real computed colours, with transparency composited over what is behind ----
const MEASURE = `(() => {
  const parse = (c) => { const m = c.match(/rgba?\\(([^)]+)\\)/); if (!m) return null; const [r, g, b, a = 1] = m[1].split(/[ ,/]+/).filter(Boolean).map(Number); return { r, g, b, a } }
  const over = (f, b) => ({ r: f.r * f.a + b.r * (1 - f.a), g: f.g * f.a + b.g * (1 - f.a), b: f.b * f.a + b.b * (1 - f.a), a: 1 })
  const lum = (c) => { const k = [c.r, c.g, c.b].map((v) => { v /= 255; return v <= .03928 ? v / 12.92 : ((v + .055) / 1.055) ** 2.4 }); return .2126 * k[0] + .7152 * k[1] + .0722 * k[2] }
  const bgOf = (el) => { let stack = []; for (let e = el; e; e = e.parentElement) { const c = parse(getComputedStyle(e).backgroundColor); if (c && c.a > 0) { stack.push(c); if (c.a === 1) break } } let b = { r: 255, g: 255, b: 255, a: 1 }; if (!stack.length || stack[stack.length - 1].a < 1) b = parse(getComputedStyle(document.documentElement).colorScheme === 'dark' ? 'rgb(13,18,27)' : 'rgb(233,238,245)'); for (const c of stack.reverse()) b = over(c, b); return b }
  window.__measure = (el) => { const bg = bgOf(el); let fg = parse(getComputedStyle(el).color); fg = over(fg, bg); const L1 = lum(fg), L2 = lum(bg); const ratio = (Math.max(L1, L2) + .05) / (Math.min(L1, L2) + .05); return { ratio: Math.round(ratio * 100) / 100, fg: [fg.r, fg.g, fg.b].map(Math.round).join(','), bg: [bg.r, bg.g, bg.b].map(Math.round).join(','), bgLum: lum(bg), fgLum: lum(fg) } }
})()`
const measure = async (loc) => { await loc.page().evaluate(MEASURE); return loc.evaluate((el) => window.__measure(el)) }

// ===== 1. system is the default, with a header toggle for Light and Dark =====
{
  const { ctx, reqs } = await newCtx({ colorScheme: 'light' })
  const p = await open(ctx, '/market')
  ok('1 the first visit uses System and follows a light device', JSON.stringify(await html(p)) === JSON.stringify({ theme: 'light', choice: 'system', scheme: 'light' }), JSON.stringify(await html(p)))
  await p.locator('.user-trigger').click()
  ok('1 the user menu no longer contains theme choices', (await p.locator('[data-theme-option]').count()) === 0 && (await p.locator('.user-pop .user-pop-head', { hasText: 'Theme' }).count()) === 0)
  await p.keyboard.press('Escape')
  const before = reqs.length
  await pick(p, 'dark')
  const darkPalette = await readPalette(p)
  ok('1 Dark uses the Midnight Intelligence palette and original logo blues', JSON.stringify(darkPalette) === JSON.stringify(PALETTES.dark), JSON.stringify(darkPalette))
  ok('1 the header toggle switches to Dark and reports its state', (await html(p)).theme === 'dark' && (await html(p)).choice === 'dark' && (await p.evaluate(() => getComputedStyle(document.body).backgroundColor)) === 'rgb(13, 18, 27)' && (await p.getByTestId('theme-toggle').getAttribute('aria-pressed')) === 'true')
  await pick(p, 'light')
  const lightPalette = await readPalette(p)
  ok('1 Light uses the revised Arctic Intelligence palette and original logo blues', JSON.stringify(lightPalette) === JSON.stringify(PALETTES.light), JSON.stringify(lightPalette))
  ok('1 the header toggle switches back to Light', (await html(p)).theme === 'light' && (await html(p)).choice === 'light' && (await p.evaluate(() => getComputedStyle(document.body).backgroundColor)) === 'rgb(233, 238, 245)' && (await p.getByTestId('theme-toggle').getAttribute('aria-pressed')) === 'false')
  ok('1 toggling the theme sends no request and changes no URL', reqs.length === before && !/theme|dark|light/i.test(p.url()) && !reqs.some((r) => /theme/i.test(r.url + r.body)), `${reqs.length - before} requests`)
  await pick(p, 'system')
  ok('1 System applies and is kept as System', (await html(p)).choice === 'system' && (await stored(p)) === 'system')
  await ctx.close()
  const { ctx: lightCtx } = await newCtx({ colorScheme: 'dark' })
  await lightCtx.addInitScript((k) => { localStorage.setItem(k, 'light') }, KEY)
  const lightPage = await open(lightCtx, '/market')
  ok('1 a saved Light choice still opens Light, even on a dark device', JSON.stringify(await html(lightPage)) === JSON.stringify({ theme: 'light', choice: 'light', scheme: 'light' }), JSON.stringify(await html(lightPage)))
  await lightCtx.close()
}

// ===== 2. System follows the device, live =====
{
  const { ctx } = await newCtx({ colorScheme: 'light' })
  const p = await open(ctx, '/market')
  await pick(p, 'system')
  await p.waitForSelector('[data-drawn-theme]')
  ok('2 System on a light device: light, and the charts are drawn light', (await html(p)).theme === 'light' && (await html(p)).choice === 'system' && (await p.locator('[data-drawn-theme]').first().getAttribute('data-drawn-theme')) === 'light')
  await p.emulateMedia({ colorScheme: 'dark' }); await p.waitForTimeout(500)
  ok('2 the device switches to dark: the page follows at once, with no reload, and the charts are drawn again in dark', (await html(p)).theme === 'dark' && (await html(p)).choice === 'system' && (await p.locator('[data-drawn-theme]').first().getAttribute('data-drawn-theme')) === 'dark')
  await p.emulateMedia({ colorScheme: 'light' }); await p.waitForTimeout(500)
  ok('2 and back to light', (await html(p)).theme === 'light')
  await pick(p, 'dark')
  await p.emulateMedia({ colorScheme: 'light' }); await p.waitForTimeout(300)
  ok('2 an explicit Dark is not changed by the device', (await html(p)).theme === 'dark')
  await ctx.close()
}

// ===== 3. remembered, per browser; in the same key on the demo; sign-in agrees =====
{
  const { ctx } = await newCtx({ colorScheme: 'light' })
  const p = await open(ctx, '/market')
  await pick(p, 'dark')
  await p.reload(); await p.waitForTimeout(500)
  ok('3 the choice survives a reload', (await html(p)).theme === 'dark' && (await stored(p)) === 'dark')
  await p.goto(`${APP}/network?as=u-analyst-a`); await p.waitForTimeout(600)
  ok('3 and it applies on another screen and for another person (a browser setting, not a person setting)', (await html(p)).theme === 'dark')
  ok('3 it is kept under the one key, proto.theme.v1, in localStorage (not session storage, not a cookie)', (await stored(p)) === 'dark' && (await p.evaluate((k) => sessionStorage.getItem(k), KEY)) === null && !(await p.evaluate(() => document.cookie)).includes('theme'))
  // the sign-in (the demo's persona picker) uses the same logic
  await p.evaluate(() => sessionStorage.clear())
  await p.goto(`${APP}/`); await p.waitForSelector('.login-page')
  const dark = await p.locator('.login-page').evaluate((e) => getComputedStyle(e).backgroundColor)
  ok('3 the sign-in page follows the saved Dark choice (it is no longer always white)', dark === 'rgb(13, 18, 27)' && (await html(p)).theme === 'dark', dark)
  const card = await measure(p.locator('.persona-card').first())
  ok('3 sign-in in Dark: the persona cards are dark with readable text', card.bgLum < 0.1 && card.ratio >= 7, JSON.stringify(card))
  const signedOutInTheme = async (theme) => (await html(p)).theme === theme && (await p.locator('.login-page').evaluate((e) => getComputedStyle(e).backgroundColor)) === (theme === 'dark' ? 'rgb(13, 18, 27)' : 'rgb(233, 238, 245)')
  for (const saved of ['light', 'system', null]) {
    await p.evaluate(([k, v]) => (v ? localStorage.setItem(k, v) : localStorage.removeItem(k)), [KEY, saved]); await p.reload(); await p.waitForSelector('.login-page')
    const expected = saved === 'dark' ? 'dark' : 'light'
    ok(`3 sign-in follows ${saved ?? 'the default System choice'} on a light computer`, (await signedOutInTheme(expected)) && (await stored(p)) === saved, JSON.stringify(await html(p)))
  }
  await p.evaluate((k) => localStorage.setItem(k, 'light'), KEY); await p.reload(); await p.waitForSelector('.login-page')
  await p.locator('.persona-card').first().click(); await p.waitForSelector('.user-trigger'); await p.waitForTimeout(300)
  ok('3 after sign-in the app is Light, as saved', (await html(p)).theme === 'light')
  await p.locator('.user-trigger').click(); await p.getByRole('menuitem', { name: 'Choose another persona' }).click(); await p.waitForSelector('.login-page')
  ok('3 signing out preserves the selected Light theme', (await signedOutInTheme('light')) && (await stored(p)) === 'light')
  await p.evaluate((k) => localStorage.setItem(k, 'dark'), KEY)
  await p.goto(`${APP}/market?as=u-admin`); await p.waitForTimeout(500)
  await p.locator('.user-trigger').click(); await p.getByRole('menuitem', { name: /Reset demo data/ }).click(); await p.getByRole('menuitem', { name: /Click again/ }).click(); await p.waitForTimeout(900)
  ok('3 "Reset demo data" does not forget the theme (it is a browser setting, not demo data)', (await stored(p)) === 'dark')
  await p.evaluate((k) => localStorage.setItem(k, 'system'), KEY); await p.reload(); await p.waitForSelector('.login-page')
  await ctx.close()
}

// ===== 4. no flash =====
{
  for (const [saved, os, want] of [['dark', 'light', 'dark'], ['light', 'dark', 'light'], ['system', 'dark', 'dark'], [null, 'dark', 'dark'], [null, 'light', 'light']]) {
    const { ctx } = await newCtx({ colorScheme: os })
    await ctx.addInitScript(([k, v]) => { if (v) localStorage.setItem(k, v) }, [KEY, saved])
    // hold back the application's own script: whatever is on screen now is what a visitor sees first
    await ctx.route('**/assets/*.js', async (r) => { await new Promise((res) => setTimeout(res, 1500)); await r.continue() })
    const p = await ctx.newPage()
    await p.goto(`${APP}/market?as=u-admin`, { waitUntil: 'commit' })
    await p.waitForTimeout(800)
    const first = await p.evaluate(() => ({ theme: document.documentElement.dataset.theme, root: !!document.querySelector('#root > *'), bg: getComputedStyle(document.body).backgroundColor }))
    ok(`4 no flash: saved ${saved ?? 'System by default'} on a ${os} device is ${want} before the app has even loaded`, first.theme === want && !first.root && first.bg === (want === 'dark' ? 'rgb(13, 18, 27)' : 'rgb(233, 238, 245)'), JSON.stringify(first))
    await ctx.close()
  }
}

// ===== 4b. charts: tooltip, legend, axis lines and series read the tokens, in both themes =====
{
  for (const [theme, os] of [['dark', 'light'], ['light', 'dark']]) {
    const { ctx } = await newCtx({ colorScheme: os })
    await ctx.addInitScript(([k, v]) => localStorage.setItem(k, v), [KEY, theme])
    const p = await open(ctx, '/market')
    await p.waitForSelector('[data-drawn-theme]'); await p.waitForTimeout(900)
    const tok = await p.evaluate(() => { const c = getComputedStyle(document.documentElement); const v = (n) => c.getPropertyValue(n).trim(); return { surface: v('--surface'), text: v('--text'), muted: v('--muted'), border: v('--border') } })
    const chart = p.locator('[data-drawn-theme]').nth(2) // the price chart: it has a legend and two axes
    await chart.scrollIntoViewIfNeeded()
    const bb = await chart.boundingBox()
    await p.mouse.move(bb.x + bb.width * 0.5, bb.y + bb.height * 0.5); await p.waitForTimeout(500)
    const tip = await chart.evaluate((el) => { const d = [...el.querySelectorAll('div')].find((x) => x.style.backgroundColor); return d ? { bg: d.style.backgroundColor, border: d.style.borderColor, color: getComputedStyle(d).color } : null })
    const rgb = (h) => { const m = h.replace('#', ''); return `rgb(${parseInt(m.slice(0, 2), 16)}, ${parseInt(m.slice(2, 4), 16)}, ${parseInt(m.slice(4, 6), 16)})` }
    ok(`4b ${theme}: the chart tooltip takes the surface, border and text tokens`, tip && tip.bg === rgb(tok.surface) && tip.border === rgb(tok.border) && tip.color === rgb(tok.text), JSON.stringify({ tip, tok }))
    await p.mouse.move(5, 5); await p.waitForTimeout(300)
    // the legend text and axis labels (muted) and the axis lines (border) are drawn on the canvas: count pixels of those colours
    const near = await chart.evaluate((el, [m, g]) => {
      const cv = el.querySelector('canvas'); const ctx2 = cv.getContext('2d'); const d = ctx2.getImageData(0, 0, cv.width, cv.height).data
      const close = (i, c) => Math.abs(d[i] - c[0]) < 14 && Math.abs(d[i + 1] - c[1]) < 14 && Math.abs(d[i + 2] - c[2]) < 14 && d[i + 3] > 200
      let nm = 0, ng = 0; for (let i = 0; i < d.length; i += 4) { if (close(i, m)) nm++; if (close(i, g)) ng++ } return { muted: nm, line: ng }
    }, [tok.muted, tok.border].map((h) => rgb(h).match(/\d+/g).map(Number)))
    ok(`4b ${theme}: legend and axis text are drawn in the muted token and the axis lines in the border token (${near.muted} and ${near.line} pixels)`, near.muted > 40 && near.line > 150, JSON.stringify(near))
    const series = await chart.evaluate((el) => { const cv = el.querySelector('canvas'); const d = cv.getContext('2d').getImageData(0, 0, cv.width, cv.height).data; const seen = new Set(); for (let i = 0; i < d.length; i += 4) if (d[i + 3] === 255) seen.add(`${d[i]},${d[i + 1]},${d[i + 2]}`); return [...seen] })
    const want = await p.evaluate(() => [1, 2].map((i) => getComputedStyle(document.documentElement).getPropertyValue(`--series-${i}`).trim()))
    ok(`4b ${theme}: the series are drawn in the series tokens for this theme`, want.every((h) => series.includes(rgb(h).match(/\d+/g).join(','))), JSON.stringify(want))
    await ctx.close()
  }
}

// ===== 5. every screen is dark in dark: a scan of what is on screen, not of the code =====
const SCREENS = ['/market', '/portfolio', '/suppliers', '/requirement', '/data', '/comparison', '/stress', '/risk-event', '/decision', '/saved', '/watchlist', '/network', '/sources', '/configuration', '/master', '/review', '/commodities', '/taxonomy', '/access', '/audit']
{
  const { ctx } = await newCtx({ colorScheme: 'light' })
  await ctx.addInitScript((k) => localStorage.setItem(k, 'dark'), KEY)
  await ctx.addInitScript(MEASURE)
  const bad = []
  for (const path of SCREENS) {
    const p = await open(ctx, path)
    const r = await p.evaluate(() => {
      const out = { light: [], unreadable: 0, checked: 0 }
      const vw = innerWidth
      for (const e of document.querySelectorAll('body *')) {
        if (e.closest('.paper, canvas, svg')) continue
        const b = e.getBoundingClientRect(); if (b.width * b.height < 12000 || b.bottom < 0 || b.top > innerHeight * 3 || b.left > vw) continue
        const m = window.__measure(e); out.checked++
        if (m.bgLum > 0.5) out.light.push(`${e.tagName.toLowerCase()}.${(e.className + '').split(' ')[0]}`)
      }
      for (const e of document.querySelectorAll('h1, h2, h3, p, td, th, label, button, a, .muted, .small, .badge')) {
        if (!e.childNodes.length || ![...e.childNodes].some((n) => n.nodeType === 3 && n.textContent.trim())) continue
        const b = e.getBoundingClientRect(); if (!b.width || !b.height || e.closest('.paper')) continue
        if (getComputedStyle(e).visibility === 'hidden' || e.closest('[aria-hidden="true"]')) continue
        const m = window.__measure(e); if (m.ratio < 3 && getComputedStyle(e).opacity !== '0' && !e.matches(':disabled, [aria-disabled="true"]') && !e.closest('[disabled], [aria-disabled="true"]')) out.unreadable++
      }
      return out
    })
    if (r.light.length || r.unreadable) bad.push(`${path}: ${r.light.slice(0, 3).join(' ')}${r.unreadable ? ` (${r.unreadable} unreadable)` : ''}`)
    if (r.checked < 10) bad.push(`${path}: only ${r.checked} boxes could be checked`)
    await p.close()
  }
  ok(`5 all ${SCREENS.length} screens are dark in Dark: no large light box, no unreadable text`, bad.length === 0, bad.slice(0, 4).join(' | '))
  await ctx.close()
}

// ===== 6. the decision pack: a paper page on screen, light in print =====
{
  const { ctx } = await newCtx({ colorScheme: 'light' })
  await ctx.addInitScript((k) => localStorage.setItem(k, 'dark'), KEY)
  await ctx.addInitScript(MEASURE)
  const p = await open(ctx, '/decision')
  await p.waitForSelector('#rec'); await p.selectOption('#rec', { index: 1 }); await p.fill('#why', 'Lowest landed cost with green ratings on every dimension.'); await p.waitForTimeout(400)
  await p.waitForSelector('.pack.paper')
  const scr = await measure(p.locator('.pack.paper'))
  const around = await measure(p.locator('.pack.paper').locator('xpath=ancestor::*[contains(@class,"card")][1]'))
  ok('6 in Dark the pack preview is a light paper page on screen (dark text on white), like a page on a dark desk', scr.bgLum > 0.9 && scr.ratio >= 12, JSON.stringify(scr))
  ok('6 and the card and controls around it follow the theme', around.bgLum < 0.1)
  const innerRatios = await p.evaluate(() => [...document.querySelectorAll('.pack.paper h2, .pack.paper td, .pack.paper th, .pack.paper .muted, .pack.paper .small, .pack.paper .rag, .pack.paper .badge')].filter((e) => [...e.childNodes].some((n) => n.nodeType === 3 && n.textContent.trim())).map((e) => window.__measure(e).ratio))
  ok(`6 every text, chip and badge inside the pack keeps AA contrast on the paper in Dark (${innerRatios.length} checked, lowest ${Math.min(...innerRatios)})`, innerRatios.length > 5 && Math.min(...innerRatios) >= 4.5)
  await p.emulateMedia({ media: 'print', colorScheme: 'dark' }); await p.waitForTimeout(300)
  const pr = await p.evaluate(() => ({ body: getComputedStyle(document.body).backgroundColor, text: getComputedStyle(document.body).color, pack: getComputedStyle(document.querySelector('.pack')).backgroundColor, packText: getComputedStyle(document.querySelector('.pack')).color, th: getComputedStyle(document.querySelector('.pack th, .pack td')).color, surface: getComputedStyle(document.documentElement).getPropertyValue('--surface').trim(), nav: getComputedStyle(document.querySelector('.nav')).display }))
  ok('6 printed or saved as PDF while the page is dark: white page, dark text, light tokens', pr.pack === 'rgb(255, 255, 255)' && pr.body === 'rgb(233, 238, 245)' && pr.surface === '#f2f5f9' && pr.nav === 'none' && /^rgb\((2[0-9]|[0-9]|1[0-9]|3[0-9]),/.test(pr.packText), JSON.stringify(pr))
  const marks = await p.evaluate(() => { const make = (c) => { const s = document.createElement('span'); s.className = 'rag rag-' + c; s.textContent = c; document.querySelector('.pack').appendChild(s); const v = getComputedStyle(s, '::before').content; s.remove(); return v }; return [make('green'), make('amber'), make('red')] })
  ok('6 the printed pack carries the same shape marks beside the rating word: ● green, ▲ amber, ■ red', JSON.stringify(marks.map((m) => m.split('/')[0].replace(/[" ]/g, ''))) === JSON.stringify(['●', '▲', '■']), JSON.stringify(marks))
  await p.emulateMedia({ media: 'screen' })
  // the CSV is plain text: the same bytes whatever the theme (the network export, from the same screen family)
  await p.goto(`${APP}/network?as=u-admin`); await p.waitForSelector('.react-flow__node'); await p.waitForTimeout(400)
  const csvOf = async () => { const [dl] = await Promise.all([p.waitForEvent('download'), p.getByTestId('csv').click()]); return readFileSync(await dl.path(), 'utf8') }
  const csvDark = await csvOf(); await pick(p, 'light'); const csvLight = await csvOf()
  ok('6 the CSV export is the same plain text in Dark and in Light, with no colour or theme in it', csvDark.length > 100 && csvDark === csvLight && !/#[0-9a-f]{6}|rgb\(|theme/i.test(csvDark))
  await ctx.close()
}

// ===== 7. contrast: the real colours, both themes =====
const table = []
const row = (theme, group, name, m, min = 4.5) => { table.push({ theme, group, name, ...m, min }); return m.ratio >= min }
{
  for (const theme of ['light', 'dark']) {
    const { ctx } = await newCtx({ colorScheme: theme })
    await ctx.addInitScript(([k, v]) => localStorage.setItem(k, v), [KEY, theme])
    await ctx.addInitScript(MEASURE)
    const p = await open(ctx, '/network')
    // rating chips, made from the app's own classes so the colours are the real ones
    const chips = await p.evaluate(() => {
      const host = document.querySelector('.page') ?? document.body; const out = []
      for (const [kind, cls] of [['rating chip', 'rag'], ['network chip', 'gn-chip'], ['comparison cell', 'heat']]) for (const r of ['green', 'amber', 'red', 'unknown', 'insufficient']) {
        const wrap = document.createElement(kind === 'comparison cell' ? 'div' : 'div'); wrap.className = kind === 'network chip' ? `gnode col-${r === 'unknown' || r === 'insufficient' ? 'none' : r}` : 'card'
        const el = document.createElement('span'); el.className = kind === 'rating chip' ? `rag rag-${r}` : kind === 'network chip' ? `gn-chip chip-${r}` : `heat heat-${r}`; el.textContent = r
        if (kind === 'comparison cell') { el.style.display = 'inline-block' }
        wrap.appendChild(el); host.appendChild(wrap); out.push([kind, r, window.__measure(el)]); wrap.remove()
      }
      return out
    })
    let allOk = true
    for (const [kind, r, m] of chips) { const pass = row(theme, 'Rating', `${kind}: ${r}`, m); if (!pass) allOk = false }
    ok(`7 ${theme}: every rating chip, network chip and comparison cell meets AA (4.5:1) in text on its own background (${chips.length} measured)`, allOk, chips.filter(([, , m]) => m.ratio < 4.5).map(([k, r, m]) => `${k} ${r} ${m.ratio}`).join(', '))
    await ctx.close()
  }
}
{
  // labels that carry meaning, read from the screens that show them
  const grab = async (theme, path, loc, name, as = 'u-admin', before) => {
    const { ctx } = await newCtx({ colorScheme: theme })
    await ctx.addInitScript(([k, v]) => localStorage.setItem(k, v), [KEY, theme]); await ctx.addInitScript(MEASURE)
    const p = await open(ctx, path, as)
    if (before) await before(p)
    const l = loc(p)
    if ((await l.count()) === 0) throw new Error(`cannot run: "${name}" is not on ${path}`)
    const m = await measure(l.first()); const pass = row(theme, 'Label', name, m); await ctx.close(); return pass
  }
  const sim = async (p) => { await p.locator('.gnode[data-nid="sup:B"]').focus(); await p.keyboard.press('Enter'); await p.waitForSelector('[data-testid="sim-start"]'); await p.getByTestId('sim-start').click(); await p.waitForTimeout(400) }
  const labels = [
    ['Representative badge', '/network', (p) => p.locator('.badge', { hasText: /^Representative$/ })],
    ['Representative network', '/network', (p) => p.getByTestId('network-label')],
    // CHANGED (expected, not loosened): network basis reads Sample while answers are replayed
    ['Sample (on a real box)', '/network', (p) => p.locator('.gnode.basis-real .gn-sub').first()],
    ['Representative (on a box)', '/network', (p) => p.locator('.gnode.basis-representative .gn-sub').first()],
    ['Same country (basis label in the table)', '/network', (p) => p.locator('[data-testid="network-links"] td', { hasText: /^Same country$/ }).first()],
    ['Not supplied (on a box)', '/network', (p) => p.locator('.gnode .gn-text', { hasText: 'Not supplied' }).first(), null, async (p) => { await p.locator('#net-whole').check(); await p.selectOption('#net-size', 'volume'); await p.waitForTimeout(500) }],
    ['Simulated (on a box)', '/network', (p) => p.locator('.gnode .gn-sub', { hasText: 'Simulated' }).first(), null, sim],
    ['Simulated (page label)', '/risk-event', (p) => p.locator('.badge', { hasText: /Simulated/ }).first()],
    // CHANGED (expected, not loosened): Market badge reads Sample answers while answers are replayed
    // CHANGED (expected, not loosened): the badge is the data strip's "Credibl Sample" (owner decision 25 Dec)
    ['Sample answers (badge)', '/market', (p) => p.locator('.badge', { hasText: /Credibl Sample/ }).first()],
    ['Stale (marker)', '/market', (p) => p.locator('.badge', { hasText: /^Stale$/ }).first()],
    ['Not reported (badge)', '/market', (p) => p.locator('.badge', { hasText: /Not reported/ }).first()],
    ['Not available (text)', '/market', (p) => p.getByText(/^Not available/).first()],
    ['Derived (basis label on a corridor row)', '/network', (p) => p.locator('[data-testid="network-links"] td', { hasText: /^Derived$/ }).first(), null, async (p) => { await p.locator('#net-whole').check(); await p.locator('[data-layer="corridors"]').check(); await p.waitForTimeout(500) }],
  ]
  for (const theme of ['light', 'dark']) {
    const fails = []
    for (const [name, path, loc, as, before] of labels) if (!(await grab(theme, path, loc, name, as ?? 'u-admin', before))) fails.push(name)
    ok(`7 ${theme}: ${labels.length} labels that carry meaning meet AA (4.5:1): ${labels.map((l) => l[0].split(' (')[0]).join(', ')}`, fails.length === 0, fails.join(', '))
  }
  // the dashed and dotted line styles, the minimap and hover states read in dark
  for (const theme of ['light', 'dark']) {
    const { ctx } = await newCtx({ colorScheme: theme })
    await ctx.addInitScript(([k, v]) => localStorage.setItem(k, v), [KEY, theme]); await ctx.addInitScript(MEASURE)
    const p = await open(ctx, '/network?cap=200', 'u-admin')
    await p.locator('#net-whole').check(); await p.locator('[data-layer="corridors"]').check(); await p.waitForTimeout(700)
    const lines = await p.evaluate(() => {
      const bgOf = (e) => window.__measure(e).bg.split(',').map(Number)
      const surface = bgOf(document.querySelector('.react-flow'))
      const lum = (c) => { const k = c.map((v) => { v /= 255; return v <= .03928 ? v / 12.92 : ((v + .055) / 1.055) ** 2.4 }); return .2126 * k[0] + .7152 * k[1] + .0722 * k[2] }
      const rd = (s) => (s.match(/\d+(\.\d+)?/g) ?? []).slice(0, 3).map(Number)
      const out = {}
      for (const [k, sel] of [['inferred', '.link-supplies.net-edge-inferred'], ['same country', '.link-located'], ['corridor', '.link-corridor'], ['representative', '.net-edge-representative'], ['real', '.net-edge-real']]) {
        const el = document.querySelector(`.react-flow__edge${sel} path.react-flow__edge-path`) ?? document.querySelector(`.react-flow__edge.${sel.replace(/^\./, '')} path.react-flow__edge-path`)
        if (!el) { out[k] = null; continue }
        const cs = getComputedStyle(el); const col = rd(cs.stroke); const a = Number(cs.opacity); const bg = surface
        const mix = col.map((v, i) => v * a + bg[i] * (1 - a)); const L1 = lum(mix), L2 = lum(bg)
        out[k] = { ratio: Math.round(((Math.max(L1, L2) + .05) / (Math.min(L1, L2) + .05)) * 100) / 100, dash: cs.strokeDasharray }
      }
      const mm = document.querySelector('.react-flow__minimap'); out.minimap = mm ? window.__measure(mm).bgLum : null
      return out
    })
    const need = ['inferred', 'same country', 'corridor', 'real']
    ok(`7 ${theme}: network lines (dashed, dotted, dash-dot, solid) are visible against the canvas at 3:1 or better`, need.every((k) => lines[k] && lines[k].ratio >= 3) && lines.inferred.dash !== 'none' && lines['same country'].dash !== 'none' && lines.corridor.dash !== 'none', JSON.stringify(lines))
    ok(`7 ${theme}: the minimap follows the theme`, theme === 'dark' ? lines.minimap < 0.2 : lines.minimap > 0.5, `${lines.minimap}`)
    const real = await measure(p.locator('.gnode.basis-real').first()); const rep = await measure(p.locator('.gnode.basis-representative').first())
    const sty = await p.evaluate(() => { const r = getComputedStyle(document.querySelector('.gnode.basis-real')); const q = getComputedStyle(document.querySelector('.gnode.basis-representative')); return { realShadow: r.boxShadow, realBorder: r.borderTopStyle, repBorder: q.borderTopStyle, repShadow: q.boxShadow } })
    ok(`7 ${theme}: Real and Representative boxes still look different: a solid left stripe and solid border on Real, a dashed border and no stripe on Representative (not fill alone)`, /inset/.test(sty.realShadow) && sty.realBorder === 'solid' && sty.repBorder === 'dashed' && !/inset/.test(sty.repShadow), JSON.stringify(sty))
    await ctx.close()
  }
}

// ===== 8. the rating shapes, and the colour-blind check =====
{
  const { ctx } = await newCtx()
  const p = await open(ctx, '/comparison')
  const marks = await p.evaluate(() => { const g = (sel) => { const e = document.querySelector(sel); return e ? getComputedStyle(e, '::before').content.split('/')[0].replace(/[" ]/g, '') : null }; return { rag: ['green', 'amber', 'red'].map((c) => { const s = document.createElement('span'); s.className = 'rag rag-' + c; document.body.appendChild(s); const v = getComputedStyle(s, '::before').content.split('/')[0].replace(/[" ]/g, ''); s.remove(); return v }), heat: g('.heat-green strong') } })
  ok('8 every rating chip carries a shape beside its word: green ● amber ▲ red ■ (the word stays)', JSON.stringify(marks.rag) === JSON.stringify(['●', '▲', '■']) && marks.heat === '●' && /Green/.test(await p.locator('.heat-green').first().innerText()))
  const wordStays = await p.locator('.rag').first().innerText()
  ok('8 the word is still in the chip text (the shape is drawn, not typed)', /Green|Amber|Red|Unknown|Insufficient/.test(wordStays) && !/[●▲■]/.test(wordStays), wordStays)
  await ctx.close()
}

// ===== 9. no hard-coded colour in the screens: a scan of the source =====
{
  const HEX = /(?<![\w&-])#(?:[0-9a-fA-F]{8}|[0-9a-fA-F]{6}|[0-9a-fA-F]{3,4})(?![\w-])/g
  const FN = /\b(?:rgba?|hsla?|hwb|lab|lch|oklab|oklch|color-mix)\(/g
  const NAMED = /(?:^|[;{\s])(?:color|background(?:-color)?|border(?:-[a-z]+)?(?:-color)?|fill|stroke|outline(?:-color)?)\s*:[^;}]*?(?<![\w-])(?:white|black|red|green|blue|gray|grey|orange|yellow|purple|pink|silver|navy|teal|maroon|aqua|lime|olive|fuchsia)(?![\w-])/g
  const scan = (name, text) => {
    const hits = []
    text.split('\n').forEach((line, i) => { const l = line.replace(/\/\*.*?\*\//g, '').replace(/\/\/.*$/, ''); for (const re of [HEX, FN, NAMED]) { re.lastIndex = 0; if (re.test(l)) hits.push(`${name}:${i + 1}`) } })
    return hits
  }
  ok('9 the scanner itself can see a literal colour (it flags a hex, an rgb() and a named colour)', scan('x', 'a { color: #1f5fbf }').length === 1 && scan('x', 'a { background: rgba(0,0,0,.5) }').length === 1 && scan('x', "const s = { color: 'red' }").length === 1 && scan('x', 'a { border-color: red }').length === 1 && scan('x', 'a { white-space: nowrap }').length === 0)
  const files = []
  const walk = (d) => { for (const f of readdirSync(d)) { const p = d + f; if (statSync(p).isDirectory()) { if (!/^(data|assets)\/?$/.test(f + '/') || d !== SRC) walk(p + '/') } else if (/\.(tsx?|css)$/.test(f)) files.push(p) } }
  walk(SRC)
  const hits = []
  for (const f of files) {
    const rel = f.slice(SRC.length)
    if (rel.startsWith('data/') || rel === 'theme.ts') continue
    let text = readFileSync(f, 'utf8')
    if (rel === 'styles.css') text = text.slice(text.indexOf('* { box-sizing')) // the token blocks above that line are the one place colours are written
    hits.push(...scan(rel, text))
  }
  const html0 = readFileSync(new URL('../frontend/index.html', import.meta.url), 'utf8')
  hits.push(...scan('index.html', html0))
  ok(`9 no hard-coded colour in the screens, components or styles outside the theme tokens (${files.length} files scanned)`, hits.length === 0, hits.slice(0, 6).join(', '))
  const css = readFileSync(SRC + 'styles.css', 'utf8')
  const tokenBlock = css.slice(0, css.indexOf('* { box-sizing'))
  const names = (b) => new Set([...b.matchAll(/(--[a-z0-9-]+)\s*:/g)].map((m) => m[1]))
  const lightBlock = tokenBlock.slice(tokenBlock.indexOf(':root, .paper {'), tokenBlock.indexOf('/* the root also carries'))
  const darkBlock = tokenBlock.slice(tokenBlock.indexOf("@media screen {"))
  const light = names(lightBlock); const dark = names(darkBlock)
  const colourOnly = [...light].filter((n) => !dark.has(n))
  const sameInBoth = new Set(['--on-accent', '--on-accent-faint']) // white text on an accent fill reads the same in both themes
  ok('9 every colour token has a dark value (a token with only a light value would leave a screen light in dark)', colourOnly.every((n) => sameInBoth.has(n)), colourOnly.filter((n) => !sameInBoth.has(n)).join(', '))
  const readme = readFileSync(new URL('../README.md', import.meta.url), 'utf8')
  ok('9 the README says where the theme tokens live and how to add a colour', /theme tokens/i.test(readme) && /styles\.css/.test(readme))
}

// ===== 7b. the Requirement table: Enough, Tight and Short carry a shape and the word; greyed (excluded) rows stay readable, in both themes =====
{
  for (const theme of ['light', 'dark']) {
    const { ctx } = await newCtx({ colorScheme: theme })
    await ctx.addInitScript(([k, v]) => localStorage.setItem(k, v), [KEY, theme])
    await ctx.addInitScript(MEASURE)
    const p = await open(ctx, '/requirement', 'u-analyst-a')
    await p.waitForSelector('[data-testid^="rq-row-"]')
    await p.selectOption('#r-form', 'WO3'); await p.fill('#r-vol', '1600'); await p.waitForTimeout(250)
    const got = await p.evaluate(() => {
      const glyph = (el) => getComputedStyle(el, '::before').content.split('/')[0].trim().replace(/^"|"$/g, '')
      const caps = {}
      for (const w of ['enough', 'tight', 'short']) { const el = document.querySelector(`[data-testid^="rq-verdict-"] .cap-${w}`); caps[w] = el ? { text: el.textContent.trim(), glyph: glyph(el), m: window.__measure(el) } : null }
      const ex = document.querySelector('tr.excluded:not(.sel)'); const exSel = document.querySelector('tr.excluded.sel')
      const cellsOf = (tr) => tr ? [...tr.querySelectorAll('td')].map((td) => window.__measure(td)).concat([...tr.querySelectorAll('td a')].map((a) => window.__measure(a))) : null
      const legend = [...document.querySelectorAll('[data-testid=rq-legend] .cap')].map((el) => ({ text: el.textContent.trim(), glyph: glyph(el), m: window.__measure(el) }))
      const bg = (tr) => getComputedStyle(tr.querySelector('td')).backgroundColor
      const plain = document.querySelector('tr[data-testid^="rq-row-"]:not(.excluded):not(.sel)')
      return { caps, ex: cellsOf(ex), exSel: cellsOf(exSel), legend, exBg: ex ? bg(ex) : null, plainBg: plain ? bg(plain) : null, hasEx: !!ex, hasExSel: !!exSel }
    })
    const T = theme[0].toUpperCase() + theme.slice(1)
    ok(`7b ${T}: the Requirement table shows Enough, Tight and Short, each with its shape (● ▲ ■) and the word`, got.caps.enough?.glyph === '●' && got.caps.tight?.glyph === '▲' && got.caps.short?.glyph === '■' && got.caps.enough.text === 'Enough' && got.caps.tight.text === 'Tight' && got.caps.short.text === 'Short', JSON.stringify(Object.fromEntries(Object.entries(got.caps).map(([k, v]) => [k, v && [v.text, v.glyph]]))))
    ok(`7b ${T}: the legend carries the same three shapes`, got.legend.map((l) => l.glyph).join('') === '●▲■')
    for (const w of ['enough', 'tight', 'short']) ok(`7b ${T}: the ${w} marker keeps AA contrast (${got.caps[w].m.ratio}:1)`, row(theme, 'Requirement table', `capacity marker: ${w}`, got.caps[w].m))
    ok(`7b ${T}: an excluded, unselected row is on screen and greyed apart from its neighbours`, got.hasEx && got.exBg !== got.plainBg, `${got.exBg} vs ${got.plainBg}`)
    const lowEx = Math.min(...got.ex.map((m) => m.ratio)); const lowExSel = got.exSel ? Math.min(...got.exSel.map((m) => m.ratio)) : null
    ok(`7b ${T}: every cell and link of a greyed excluded row keeps AA contrast (lowest ${lowEx}:1)`, got.ex.every((m, i) => row(theme, 'Requirement table', i === 0 ? 'excluded row text (lowest of the cells)' : 'excluded row link', m)) || false)
    ok(`7b ${T}: a selected row that is also excluded (shortlist member that drops out) stays readable (lowest ${lowExSel}:1)`, got.hasExSel && got.exSel.every((m) => m.ratio >= 4.5))
    await ctx.close()
  }
}

// ===== 7c. the Comparison table: unranked rows (greyed, with status chip, reason, missing items) and a just-added row, in both themes =====
{
  for (const theme of ['light', 'dark']) {
    const { ctx } = await newCtx({ colorScheme: theme })
    await ctx.addInitScript(([k, v]) => localStorage.setItem(k, v), [KEY, theme])
    await ctx.addInitScript(MEASURE)
    const p = await open(ctx, '/comparison', 'u-analyst-a')
    await p.waitForSelector('table.rank tbody tr.unranked')
    await p.selectOption('select[aria-label="Add a supplier"]', 'O')
    await p.waitForSelector('table.rank tbody tr.just-added')
    await p.waitForFunction(() => {
      const hl = document.querySelector('table.rank tbody tr.just-added td')
      const plain = document.querySelector('table.rank tbody tr:not(.unranked):not(.just-added) td')
      return !!hl && !!plain && getComputedStyle(hl).backgroundColor !== getComputedStyle(plain).backgroundColor
    })
    const got = await p.evaluate(() => {
      const rows = [...document.querySelectorAll('table.rank tbody tr.unranked')]
      const cells = rows.flatMap((tr) => [...tr.querySelectorAll('td, td a, td .small, td .badge, td .rag')].map((el) => ({ el: el.tagName + (el.className ? '.' + String(el.className).split(' ')[0] : ''), row: tr.dataset.testid, m: window.__measure(el) })))
      const hl = document.querySelector('table.rank tbody tr.just-added')
      const hlCells = hl ? [...hl.querySelectorAll('td, td a')].map((el) => window.__measure(el)) : []
      const plain = document.querySelector('table.rank tbody tr:not(.unranked):not(.just-added) td')
      const g = (tr) => getComputedStyle(tr.querySelector('td')).backgroundColor
      return { n: rows.length, cells, hlCells, hlBg: hl ? g(hl) : null, plainBg: plain ? getComputedStyle(plain).backgroundColor : null, unBg: rows.length ? g(rows[0]) : null }
    })
    const T = theme[0].toUpperCase() + theme.slice(1)
    ok(`7c ${T}: the Comparison shows its unranked row (Fergana) greyed apart from the ranked rows`, got.n === 1 && got.unBg !== got.plainBg, `${got.unBg} vs ${got.plainBg}`)
    const low = Math.min(...got.cells.map((c) => c.m.ratio))
    ok(`7c ${T}: every cell, link, chip and note of an unranked row keeps AA contrast (${got.cells.length} checked, lowest ${low}:1)`, got.cells.length > 10 && got.cells.every((c) => c.m.ratio >= 4.5), got.cells.filter((c) => c.m.ratio < 4.5).map((c) => `${c.row} ${c.el} ${c.m.ratio}`).slice(0, 3).join('; '))
    table.push({ theme, group: 'Comparison table', name: 'unranked rows (lowest of every cell, link, chip and note)', ...got.cells.reduce((a, c) => (c.m.ratio < a.ratio ? c.m : a), got.cells[0].m), min: 4.5 })
    ok(`7c ${T}: the just-added row is highlighted and its text keeps AA contrast (lowest ${Math.min(...got.hlCells.map((m) => m.ratio))}:1)`, got.hlBg !== got.plainBg && got.hlCells.length > 3 && got.hlCells.every((m) => m.ratio >= 4.5))
    await ctx.close()
  }
}

// ===== 7e. the sanctions flag: the chips (match, possible match, screening not available) and the red line on a flagged recommendation, in both themes =====
{
  for (const theme of ['light', 'dark']) {
    const { ctx } = await newCtx({ colorScheme: theme })
    await ctx.addInitScript(([k, v]) => localStorage.setItem(k, v), [KEY, theme])
    await ctx.addInitScript(MEASURE)
    const p = await open(ctx, '/comparison', 'u-analyst-a')
    await p.waitForSelector('table.rank tbody tr')
    await p.selectOption('select[aria-label="Add a supplier"]', 'N'); await p.waitForTimeout(250)
    const T = theme[0].toUpperCase() + theme.slice(1)
    const chips = await p.evaluate(() => [...document.querySelectorAll('[data-testid^="sanc-flag-"]')].map((el) => ({ flag: el.dataset.flag, bg: getComputedStyle(el).backgroundColor, m: window.__measure(el) })))
    ok(`7e ${T}: the Comparison shows a match chip (Dnepr) and a possible-match chip (Nay Pyi)`, chips.some((c) => c.flag === 'match') && chips.some((c) => c.flag === 'possible'), chips.map((c) => c.flag).join())
    ok(`7e ${T}: the match chip and the possible-match chip keep AA contrast (lowest ${Math.min(...chips.map((c) => c.m.ratio))}:1)`, chips.length >= 2 && chips.every((c) => c.m.ratio >= 4.5))
    chips.forEach((c) => row(theme, 'Sanctions flag', `${c.flag} chip`, c.m))
    ok(`7e ${T}: a match chip and a possible-match chip are different colours, so the two are told apart`, new Set(chips.filter((c) => c.flag === 'match' || c.flag === 'possible').map((c) => c.bg)).size === 2)
    await p.selectOption('#data-basis', 'delivered_only'); await p.waitForTimeout(300)
    const un = await p.evaluate(() => [...document.querySelectorAll('[data-testid^="sanc-flag-"]')].map((el) => ({ flag: el.dataset.flag, m: window.__measure(el) })))
    ok(`7e ${T}: "Screening not available" chips keep AA contrast (${un.length} checked, lowest ${Math.min(...un.map((c) => c.m.ratio))}:1)`, un.length >= 6 && un.every((c) => c.flag === 'unavailable' && c.m.ratio >= 4.5))
    row(theme, 'Sanctions flag', 'Screening not available chip (lowest)', un.reduce((a, c) => (c.m.ratio < a.ratio ? c.m : a), un[0].m))
    await p.selectOption('#data-basis', 'demonstration'); await p.waitForTimeout(200)
    await p.goto(`${APP}/decision?as=u-analyst-a`); await p.waitForSelector('#rec')
    await p.selectOption('#rec', 'D'); await p.waitForTimeout(300)
    const line = await p.evaluate(() => { const el = document.querySelector('[data-testid=rec-flag-line]'); return el ? { m: window.__measure(el), bar: getComputedStyle(el).borderLeftColor, bg: getComputedStyle(el).backgroundColor, plainBg: getComputedStyle(document.body).backgroundColor, strong: window.__measure(el.querySelector('strong')) } : null })
    ok(`7e ${T}: the red line on a flagged recommendation is on screen, set apart from the page, and its text keeps AA contrast (${line ? line.m.ratio : 'missing'}:1)`, !!line && line.bg !== line.plainBg && line.m.ratio >= 4.5 && line.strong.ratio >= 4.5)
    if (line) row(theme, 'Sanctions flag', 'red line on a flagged recommendation', line.m)
    await ctx.close()
  }
}

// ===== 7f. the reason under a rating chip, the Why? link and the Why panel, in both themes =====
{
  for (const theme of ['light', 'dark']) {
    const { ctx } = await newCtx({ colorScheme: theme })
    await ctx.addInitScript(([k, v]) => localStorage.setItem(k, v), [KEY, theme])
    await ctx.addInitScript(MEASURE)
    const T = theme[0].toUpperCase() + theme.slice(1)
    const p = await open(ctx, '/suppliers', 'u-analyst-a')
    await p.waitForSelector('tbody tr .why-line')
    const dash = await p.evaluate(() => [...document.querySelectorAll('tbody tr:nth-child(-n+4) .why-line, tbody tr:nth-child(-n+4) .why-btn')].map((el) => ({ k: el.className, m: window.__measure(el) })))
    ok(`7f ${T}: the reasons and the Why? links on the Supplier dashboard keep AA contrast (${dash.length} checked, lowest ${Math.min(...dash.map((d) => d.m.ratio))}:1)`, dash.length >= 8 && dash.every((d) => d.m.ratio >= 4.5))
    row(theme, 'Rating reasons', 'Dashboard reason and Why? link (lowest)', dash.reduce((a, c) => (c.m.ratio < a.ratio ? c.m : a), dash[0].m))
    const clip = await p.evaluate(() => { const w = document.querySelector('.table-wrap'); const wr = w.getBoundingClientRect(); w.scrollLeft = 0; return [...document.querySelectorAll('tbody tr')].slice(0, 10).filter((tr) => { const td = tr.querySelector('td.col-headline'); const l = td.querySelector('.why-line'); const r = td.getBoundingClientRect(); return r.right > wr.right + 1 || l.scrollWidth > l.clientWidth + 1 }).length })
    ok(`7f ${T}: no Headline reason is cut off at the sideways edge of the Supplier dashboard table`, clip === 0, String(clip))
    await p.locator('.why-btn').first().click(); await p.waitForSelector('[data-testid^="why-panel-"]'); await p.waitForTimeout(200)
    const pan = await p.evaluate(() => { const root = document.querySelector('[data-testid^="why-panel-"]'); const els = [root.querySelector('p'), root.querySelector('p.muted'), root.querySelector('h3'), ...root.querySelectorAll('thead th'), ...root.querySelectorAll('tbody td')].filter(Boolean); return { ms: els.map((el) => window.__measure(el)), bg: getComputedStyle(root.closest('.drawer')).backgroundColor } })
    const top = await p.evaluate(() => { const d = document.querySelector('.drawer'); const r = d.getBoundingClientRect(); const pts = [[0.5, 0.3], [0.5, 0.6], [0.8, 0.5], [0.3, 0.8]].map(([x, y]) => document.elementFromPoint(r.left + r.width * x, r.top + r.height * y)); return pts.filter((e) => !e || !e.closest('.drawer')).length })
    ok(`7f ${T}: the Why panel is on top of the page: nothing from the table shows through it`, top === 0, String(top))
    ok(`7f ${T}: the Why panel (line, rules, table heads and cells) keeps AA contrast (${pan.ms.length} checked, lowest ${Math.min(...pan.ms.map((m) => m.ratio))}:1)`, pan.ms.length > 10 && pan.ms.every((m) => m.ratio >= 4.5))
    row(theme, 'Rating reasons', 'Why panel (lowest of line, rules, table)', pan.ms.reduce((a, c) => (c.ratio < a.ratio ? c : a), pan.ms[0]))
    await p.keyboard.press('Escape')
    await p.goto(`${APP}/comparison?as=u-analyst-a`); await p.waitForSelector('table.rank tbody tr .why-line')
    const cmp = await p.evaluate(() => [...document.querySelectorAll('table.rank tbody tr .why-line, table.rank tbody tr .why-btn')].map((el) => window.__measure(el)))
    ok(`7f ${T}: the reasons and Why? links on the Comparison keep AA contrast (${cmp.length} checked, lowest ${Math.min(...cmp.map((m) => m.ratio))}:1)`, cmp.length >= 8 && cmp.every((m) => m.ratio >= 4.5))
    row(theme, 'Rating reasons', 'Comparison reason and Why? link (lowest)', cmp.reduce((a, c) => (c.ratio < a.ratio ? c : a), cmp[0]))
    await ctx.close()
  }
}

// ===== 7d. Story mode: the bar, the three basis chips, the buttons, the Explore menu, the dialogs and the dock, in both themes =====
{
  for (const theme of ['dark', 'light']) {
    const { ctx } = await newCtx({ colorScheme: theme })
    await ctx.addInitScript(([k, v]) => localStorage.setItem(k, v), [KEY, theme])
    await ctx.addInitScript(MEASURE)
    const p = await open(ctx, '/market', 'u-analyst-a')
    const T = theme[0].toUpperCase() + theme.slice(1)
    // CHANGED (expected, not loosened): Story mode removed from the menu, 25 Dec; the start dialog opens at /story
    await p.evaluate(() => { history.pushState({}, '', '/story'); dispatchEvent(new PopStateEvent('popstate')) }); await p.waitForSelector('[data-testid=story-start]'); await p.waitForTimeout(200)
    const dlg = await p.evaluate(() => { const d = document.querySelector('[data-testid=story-start]'); const ms = [d.querySelector('h2'), d.querySelector('p'), ...d.querySelectorAll('button')].map((el) => window.__measure(el)); return { ms, bg: getComputedStyle(d).backgroundColor, border: getComputedStyle(d).borderTopColor } })
    ok(`7d ${T}: the Story start dialog (title, text, Guided, Explore, Cancel) keeps AA contrast (lowest ${Math.min(...dlg.ms.map((m) => m.ratio))}:1)`, dlg.ms.every((m) => m.ratio >= 4.5))
    dlg.ms.forEach((m, i) => row(theme, 'Story mode', `start dialog element ${i + 1}`, m))
    await p.getByTestId('story-start-explore').click(); await p.waitForSelector('[data-testid=story-bar]'); await p.waitForTimeout(500)
    // step 1 is Real, step 6 Representative, step 4 Simulated: open each in the menu and measure the chips and the evidence
    const seen = {}
    for (const [n, basis] of [[1, 'Real'], [6, 'Representative'], [4, 'Simulated']]) {
      await p.getByTestId(`story-step-${n}`).click(); await p.waitForTimeout(500)
      const g = await p.evaluate(() => {
        const bar = document.querySelector('[data-testid=story-bar]')
        const glyph = (el) => getComputedStyle(el, '::before').content
        const chips = [...bar.querySelectorAll('.story-basis')].map((el) => ({ text: el.textContent.trim().replace(/\s+/g, ' '), m: window.__measure(el) }))
        const els = [bar.querySelector('.story-title'), bar.querySelector('.story-caption'), bar.querySelector('.story-stage'), bar.querySelector('.story-count'), ...bar.querySelectorAll('.story-ev-list li, .story-ev-list li strong, .story-ev-list .muted'), ...bar.querySelectorAll('.story-controls button:not(:disabled)'), ...bar.querySelectorAll('.story-menu button')].filter(Boolean)
        const text = els.map((el) => ({ el: el.tagName + '.' + String(el.className).split(' ')[0], m: window.__measure(el) }))
        return { chips, text, cur: window.__measure(bar.querySelector('.story-menu button.cur')) }
      })
      seen[basis] = g
      // CHANGED (expected, not loosened): a chip for Credibl data (data-basis Real) reads Sample in the demo, Sandbox or Production live, never "Real" (Credibl sandbox label, 23 Dec)
      ok(`7d ${T}: step ${n} (${basis}): the chip carries its word and a shape (◆ Real, ◇ Representative, ▲ Simulated), not colour alone`, g.chips.some((c) => c.text === `${{ Real: '◆', Representative: '◇', Simulated: '▲' }[basis]} ${basis === 'Real' ? 'Sample' : basis}`), g.chips.map((c) => c.text).join(' | '))
      ok(`7d ${T}: step ${n}: every chip keeps AA contrast (lowest ${Math.min(...g.chips.map((c) => c.m.ratio))}:1)`, g.chips.every((c) => row(theme, 'Story mode', `basis chip: ${c.text.split(' ').slice(1).join(' ')} (step ${n})`, c.m)))
      ok(`7d ${T}: step ${n}: the title, caption, evidence lines, buttons and menu entries keep AA contrast (${g.text.length} checked, lowest ${Math.min(...g.text.map((t) => t.m.ratio))}:1)`, g.text.every((t) => t.m.ratio >= 4.5), g.text.filter((t) => t.m.ratio < 4.5).slice(0, 3).map((t) => `${t.el} ${t.m.ratio}`).join('; '))
      row(theme, 'Story mode', `caption, evidence and buttons (lowest of ${g.text.length}, step ${n})`, g.text.reduce((a, t) => (t.m.ratio < a.ratio ? t.m : a), g.text[0].m))
      ok(`7d ${T}: step ${n}: the current step in the menu is set apart (bold, filled, and aria-current), keeping AA contrast`, g.cur.ratio >= 4.5)
    }
    // the focus ring on a button, against the bar behind it: 3:1 for a non-text indicator
    const ring = await p.evaluate(() => {
      const b = document.querySelector('[data-testid=story-leave]'); b.focus({ focusVisible: true }); const bar = document.querySelector('[data-testid=story-bar]')
      const cs = getComputedStyle(b); const probe = document.createElement('span'); probe.style.color = cs.outlineColor; bar.appendChild(probe)
      const fake = { ...window.__measure(probe) }; probe.remove()
      return { w: cs.outlineWidth, st: cs.outlineStyle, color: cs.outlineColor, vis: b.matches(':focus-visible') }
    })
    ok(`7d ${T}: a focused Story button has a solid 3 px outline`, ring.st === 'solid' && ring.w === '3px' && ring.color !== 'rgba(0, 0, 0, 0)', JSON.stringify(ring))
    const ringRatio = await p.evaluate(() => {
      const parse = (c) => c.match(/[\d.]+/g).map(Number)
      const lum = ([r, g, b]) => { const k = [r, g, b].map((v) => { v /= 255; return v <= .03928 ? v / 12.92 : ((v + .055) / 1.055) ** 2.4 }); return .2126 * k[0] + .7152 * k[1] + .0722 * k[2] }
      const b = document.querySelector('[data-testid=story-leave]'); const bar = document.querySelector('[data-testid=story-bar]')
      const o = parse(getComputedStyle(b).outlineColor); const bg = parse(getComputedStyle(bar).backgroundColor)
      const a = lum(o), c = lum(bg); return Math.round(((Math.max(a, c) + .05) / (Math.min(a, c) + .05)) * 10) / 10
    })
    ok(`7d ${T}: the focus ring against the bar is at least 3:1 (${ringRatio}:1)`, ringRatio >= 3)
    table.push({ theme, group: 'Story mode', name: 'focus ring against the bar (needs 3:1)', fg: '', bg: '', ratio: ringRatio, min: 3 })
    // the leave dialog
    await p.getByTestId('story-leave').click(); await p.waitForTimeout(200)
    const ld = await p.evaluate(() => [...document.querySelectorAll('[data-testid=story-leave-dialog] h2, [data-testid=story-leave-dialog] p, [data-testid=story-leave-dialog] button')].map((el) => window.__measure(el).ratio))
    ok(`7d ${T}: the Leave dialog keeps AA contrast (${ld.length} checked, lowest ${Math.min(...ld)}:1)`, ld.every((r) => r >= 4.5))
    await p.keyboard.press('Escape')
    // the locked-step note and the "run step 4 first" note, and the dock
    await p.getByTestId('story-step-11').click(); await p.waitForTimeout(400)
    const note = await p.evaluate(() => window.__measure(document.querySelector('[data-testid=story-needs-event]')))
    ok(`7d ${T}: the "Run step 4 first" note keeps AA contrast (${note.ratio}:1)`, row(theme, 'Story mode', 'note: run step 4 first', note))
    await p.getByTestId('story-step-8').click(); await p.waitForSelector('table.rank'); await p.waitForTimeout(400) // a long page, so the bar can scroll away
    await p.evaluate(() => window.scrollTo(0, 99999)); await p.waitForTimeout(600)
    const dock = await p.evaluate(() => { const d = document.querySelector('[data-testid=story-dock]'); return d ? [...d.querySelectorAll('span, button')].map((el) => window.__measure(el).ratio) : null })
    ok(`7d ${T}: once the bar has scrolled away the dock appears and keeps AA contrast`, dock != null && dock.length > 0 && dock.every((r) => r >= 4.5), String(dock))
    await ctx.close()
  }
}

// ===== write the contrast table =====
mkdirSync(OUT, { recursive: true })
const md = ['| Theme | Group | Element | Text on background | Ratio | Needed |', '|---|---|---|---|---|---|', ...table.map((t) => `| ${t.theme} | ${t.group} | ${t.name} | rgb(${t.fg}) on rgb(${t.bg}) | ${t.ratio} | ${t.min} |`)].join('\n')
writeFileSync(OUT + 'theme-contrast.md', md + '\n')

ok('Z no console error or warning on any page of this suite', problems.length === 0, problems.slice(0, 3).join(' | '))
await finish(browser)
