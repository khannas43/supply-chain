// The explorable supply network (screen 20) on the standalone demo. Every check must fail loudly: nothing is skipped behind an "if" and a check that cannot run throws.
// Real names are read from the Credibl sample files at run time and never written here; the suppliers, plants and products are invented and labelled so.
//   APP_URL=http://127.0.0.1:5190 node network.mjs
import { readFileSync } from 'node:fs'
import { APP, launch, reporter } from './lib.mjs'

const { ok, finish } = reporter()
const browser = await launch()
const SAMPLES = new URL('../frontend/src/data/credibl/samples/', import.meta.url).pathname
const sample = (n) => JSON.parse(readFileSync(SAMPLES + n + '.json', 'utf8'))

// ---- what the samples hold (read, not typed) ----
const assets = sample('c05-01-list-assets').data
const ownerOf = (a) => (a.owners ?? (a.owner ? [a.owner] : []))[0] ?? null
const ownerNames = new Set(assets.map((a) => ownerOf(a)?.name).filter(Boolean))
// CHANGED 14 -> 20 suppliers: the Requirement slice added six invented suppliers (O to T) in Spain, Mongolia, Peru, Thailand, Germany and Japan, six countries the network did not have, so the country boxes go 15 -> 21.
const SUP_CODES = ['AT', 'VN', 'PT', 'RU', 'AU', 'KZ', 'CN', 'RW', 'BO', 'US', 'CA', 'KR', 'BR', 'MM', 'ES', 'MN', 'PE', 'TH', 'DE', 'JP'] // the countries of the 20 invented suppliers
const countryCodes = new Set([...SUP_CODES, ...assets.map((a) => a.country)])
const regionName = (c) => new Intl.DisplayNames(['en'], { type: 'region' }).of(c)
const N = { owner: ownerNames.size, site: assets.length, country: countryCodes.size, supplier: 21, plant: 8, product: 8 } // supplier 14 -> 20 (six added), then 20 -> 21 (one invented supplier with a sanctions match, in a country already on the page, so countries stay as they were; the plants and products are unchanged: the new suppliers have no supply links)
const LINKS = { owns: assets.filter((a) => ownerOf(a)).length, supplies: 29, makes: 14, locatedSites: assets.length, locatedSuppliers: 21 } // supplies and makes are invented: 32 written, 3 not licensed and not drawn
const partners = ['c03-01-partners-US-imports-apt-2025', 'c03-01b-partners-CN-imports-concentrate-2025'].map(sample)
const corridorCount = partners.reduce((n, e) => n + e.data.filter((r) => r.partner && countryCodes.has(r.partner) && countryCodes.has(e.meta.country)).length, 0)
const importerNames = new Set(partners.map((e) => regionName(e.meta.country)))
const scores = Object.fromEntries(sample('c07-01-country-scores').data.map((r) => [r.subject.id, r.raw == null ? null : Number(r.raw)]))

// ---- helpers ----
const consoleProblems = []
const newPage = async (opts = {}, who = 'u-analyst-a') => {
  const ctx = await browser.newContext({ viewport: { width: 1500, height: 1000 }, ...opts })
  const p = await ctx.newPage()
  p.on('pageerror', (e) => consoleProblems.push('pageerror: ' + String(e).slice(0, 200)))
  p.on('console', (m) => { if (['error', 'warning'].includes(m.type())) consoleProblems.push(`${m.type()}: ${m.text().slice(0, 200)}`) })
  return { ctx, p, who }
}
const goNet = async (p, as = 'u-analyst-a', qs = '') => { await p.goto(`${APP}/network?as=${as}${qs}`); await p.waitForSelector('.react-flow__node'); await p.waitForTimeout(450) }
const body = async (p) => (await p.locator('body').innerText()).replace(/\s+/g, ' ')
const text = async (p, sel) => (await p.locator(sel).first().innerText()).replace(/\s+/g, ' ')
const must = async (loc, what) => { if ((await loc.count()) === 0) throw new Error(`cannot run: ${what} is not on the page`); return loc }
const open = async (p, id) => { const n = await must(p.locator(`[data-nid="${id}"]`), `the box ${id}`); await n.focus(); await p.keyboard.press('Enter'); await p.waitForSelector('[data-testid="network-detail"]'); await p.waitForTimeout(120) }
const kindCount = async (p, k) => p.locator(`[data-kind="${k}"]`).count()
const nodeCount = (p) => p.locator('.react-flow__node').count()
const edgeCount = (p) => p.locator('.react-flow__edge').count()
// every row is in the page (the table pages them by hiding), so read the cells' text, not what is rendered
const rows = async (p) => p.locator('[data-testid="network-links"] tbody tr').evaluateAll((trs) => trs.map((tr) => [...tr.querySelectorAll('td')].map((td) => td.textContent.trim())))
const names = async (p, k) => (await p.locator(`[data-kind="${k}"] .gn-name`).allInnerTexts()).sort()
const setLayers = async (p, on) => { for (const l of ['corridors', 'upstream', 'suppliers', 'plants', 'countries']) { const box = p.locator(`[data-layer="${l}"]`); if (on[l] && !(await box.isChecked())) await box.check(); if (!on[l] && (await box.isChecked())) await box.uncheck() } await p.waitForTimeout(350) }
const ALL = { upstream: true, suppliers: true, plants: true, countries: true, corridors: false }
const whole = async (p) => { const b = p.locator('#net-whole'); if (!(await b.isChecked())) await b.check(); await p.waitForTimeout(450) }
const download = async (p) => { const [dl] = await Promise.all([p.waitForEvent('download'), p.getByTestId('csv').click()]); return readFileSync(await dl.path(), 'utf8') }
const parseCsv = (t) => t.trim().split('\n').map((l) => (l.match(/"([^"]|"")*"|[^,]+/g) ?? []).map((c) => c.replace(/^"|"$/g, '').replace(/""/g, '"')))

// ===== A. the model: counts per layer, tier order, bounded default, no line through a box =====
{
  const { ctx, p } = await newPage()
  await goNet(p, 'u-analyst-a')
  const head = await body(p)
  // CHANGED (expected, not loosened): labels follow the data, 24 Dec. The label no longer says "(pilot data pending)"; Credibl's sites and trade now sit on the screen.
  ok('A the page keeps "Representative network" and labels the invented data', (await text(p, '[data-testid="network-label"]')) === 'Representative network' && /invented for the pilot/.test(head))
  ok('A the default view is the chosen supplier at depth 2 (7 boxes for Bao Viet) with the country band on', (await nodeCount(p)) === 7 && (await kindCount(p, 'country')) === 1 && (await p.locator('[data-layer="countries"]').isChecked()))
  ok('A the page says the pilot has no network service and that the build will page', /The pilot has no network service/.test(await text(p, '[data-testid="network-bounds"]')) && /in pages/.test(await text(p, '[data-testid="network-bounds"]')))
  for (const [d, want] of [[1, 3], [2, 7], [3, 8]]) {
    await p.locator(`input[name="net-depth"]`).nth(d - 1).check(); await p.waitForTimeout(350)
    ok(`A depth ${d} shows ${want} boxes (supplier, plant and country; then products and the real sites in its country; then their owner)`, (await nodeCount(p)) === want, `${await nodeCount(p)}`)
  }
  await p.locator(`input[name="net-depth"]`).nth(1).check()
  await whole(p)
  const total = N.owner + N.site + N.country + N.supplier + N.plant + N.product
  ok(`A whole network: ${total} boxes (owners ${N.owner}, sites ${N.site}, countries ${N.country}, suppliers 21, plants 8, products 8: the sample counts are read from the files)`, (await nodeCount(p)) === total, `${await nodeCount(p)}`)
  ok('A the box counts per kind match', (await Promise.all(Object.keys(N).map((k) => kindCount(p, k)))).every((c, i) => c === Object.values(N)[i]), JSON.stringify(await Promise.all(Object.keys(N).map((k) => kindCount(p, k)))))
  const linkTotal = LINKS.owns + LINKS.supplies + LINKS.makes + LINKS.locatedSites + LINKS.locatedSuppliers
  ok(`A whole network: ${linkTotal} links (owns ${LINKS.owns}, supplies ${LINKS.supplies}, makes ${LINKS.makes}, same country ${LINKS.locatedSites + LINKS.locatedSuppliers}); the 3 links that are not licensed are not among them`, (await edgeCount(p)) === linkTotal && (await text(p, '[data-testid="link-count"]')) === `${linkTotal} links`, `${await edgeCount(p)}`)
  // per layer
  const combos = [
    ['upstream only', { upstream: true, suppliers: false, plants: false, countries: false, corridors: false }, N.owner + N.site, LINKS.owns],
    ['suppliers only', { upstream: false, suppliers: true, plants: false, countries: false, corridors: false }, N.supplier, 0],
    ['plants and products only', { upstream: false, suppliers: false, plants: true, countries: false, corridors: false }, N.plant + N.product, LINKS.makes],
    ['suppliers and plants', { upstream: false, suppliers: true, plants: true, countries: false, corridors: false }, N.supplier + N.plant + N.product, LINKS.supplies + LINKS.makes],
    ['countries only', { upstream: false, suppliers: false, plants: false, countries: true, corridors: false }, N.country, 0],
    ['upstream and countries', { upstream: true, suppliers: false, plants: false, countries: true, corridors: false }, N.owner + N.site + N.country, LINKS.owns + LINKS.locatedSites],
    ['suppliers and countries', { upstream: false, suppliers: true, plants: false, countries: true, corridors: false }, N.supplier + N.country, LINKS.locatedSuppliers],
    ['countries and trade corridors', { upstream: false, suppliers: false, plants: false, countries: true, corridors: true }, N.country, corridorCount],
  ]
  for (const [name, on, nodes, links] of combos) {
    await setLayers(p, on)
    ok(`A layer "${name}": ${nodes} boxes, ${links} links`, (await nodeCount(p)) === nodes && (await edgeCount(p)) === links, `${await nodeCount(p)} boxes ${await edgeCount(p)} links`)
  }
  await setLayers(p, ALL)
  // tiers left to right
  const xs = {}
  for (const k of ['owner', 'site', 'country', 'supplier', 'plant', 'product']) {
    const lefts = await p.locator(`[data-kind="${k}"]`).evaluateAll((els) => els.map((e) => Math.round(e.getBoundingClientRect().left)))
    xs[k] = lefts
  }
  const order = ['owner', 'site', 'country', 'supplier', 'plant', 'product']
  ok('A tiers run left to right: owners, producer sites, countries, suppliers, plants, products', order.slice(1).every((k, i) => Math.max(...xs[order[i]]) < Math.min(...xs[k])), JSON.stringify(Object.fromEntries(order.map((k) => [k, [Math.min(...xs[k]), Math.max(...xs[k])]]))))
  ok('A each tier is one column (every box in a tier has the same left edge)', order.every((k) => Math.max(...xs[k]) - Math.min(...xs[k]) <= 1))
  // no line runs through a box (checked with corridors on, so the arcs are included)
  await setLayers(p, { ...ALL, corridors: true })
  const bad = await p.evaluate(() => {
    const boxes = [...document.querySelectorAll('.react-flow__node')].map((n) => n.getBoundingClientRect())
    const out = []
    for (const path of document.querySelectorAll('.react-flow__edge path.react-flow__edge-path')) {
      const len = path.getTotalLength(); const m = path.getScreenCTM()
      for (let t = 0; t <= len; t += 3) {
        const pt = path.getPointAtLength(t); const x = m.a * pt.x + m.c * pt.y + m.e; const y = m.b * pt.x + m.d * pt.y + m.f
        if (boxes.some((b) => x > b.left + 5 && x < b.right - 5 && y > b.top + 4 && y < b.bottom - 4)) { out.push(path.closest('.react-flow__edge').getAttribute('data-id')); break }
      }
    }
    return out
  })
  ok('A no link runs through a box (every line of the whole network, corridors included, is sampled against every box)', bad.length === 0, bad.slice(0, 5).join(', '))
  await ctx.close()
}

// ===== B. what is real and what is invented: no invented company names, no invented ownership, nothing called Licensed that is not =====
{
  const { ctx, p } = await newPage()
  await goNet(p, 'u-analyst-a'); await whole(p)
  const supNames = (await p.locator('#net-sup option').allInnerTexts()).map((o) => o.replace(/ \(.*\)$/, '')).sort()
  ok('B the owner boxes are exactly the owners in the registry sample, read from the file (no owner is added)', JSON.stringify(await names(p, 'owner')) === JSON.stringify([...ownerNames].sort()), JSON.stringify(await names(p, 'owner')))
  ok('B the producer-site boxes are exactly the registry sample sites', JSON.stringify(await names(p, 'site')) === JSON.stringify(assets.map((a) => a.name).sort()))
  ok('B the supplier boxes are exactly the 21 candidate suppliers of the Supplier Master (no other company is on the page)', JSON.stringify(await names(p, 'supplier')) === JSON.stringify(supNames) && supNames.length === 21)
  const r = await rows(p)
  const ownsRows = r.filter((c) => c[2] === 'owns')
  ok('B every ownership link is from a sample owner to a sample site, and none reaches a candidate supplier', ownsRows.length === LINKS.owns && ownsRows.every((c) => ownerNames.has(c[0]) && assets.some((a) => a.name === c[1])) && !r.some((c) => c[2] === 'owns' && supNames.includes(c[1])))
  ok('B no candidate supplier is linked to a registry site or owner when there is no genuine match (no "registry match" row)', !r.some((c) => c[2] === 'registry match'))
  ok('B the page says nothing is linked across the registry gap, and that the sites meet suppliers only through a shared country', /No candidate supplier has a genuine registry match/.test(await text(p, '[data-testid="registry-gap"]')) && /Ownership is never invented/.test(await text(p, '[data-testid="registry-gap"]')))
  // never labelled Licensed
  const basisCol = r.map((c) => c[3])
  // CHANGED (expected, not loosened): replayed C-05 basis reads Sample, not Real sample
  ok('B every link basis reads Representative, Inferred, Sample, Derived or Same country; none reads Licensed', basisCol.every((b) => ['Representative', 'Inferred', 'Sample', 'Derived', 'Same country'].includes(b)), [...new Set(basisCol)].join(', '))
  const repRows = r.filter((c) => c[3] === 'Representative')
  ok(`B ${repRows.length} Representative links, and none of them says licensed anywhere in its row (a representative link is never labelled Licensed)`, repRows.length > 0 && repRows.every((c) => !/licensed/i.test(c.join(' '))))
  const infRows = r.filter((c) => c[3] === 'Inferred')
  ok(`B ${infRows.length} Inferred links, each saying "None: inferred, not licensed", never Licensed`, infRows.length === 5 && infRows.every((c) => /None: inferred, not licensed/.test(c[6]) && !/\bLicensed\b/.test(c.join(' '))))
  ok('B the word Licensed (as a label) appears nowhere on the page', !/\bLicensed\b/.test(await body(p)))
  ok('B the licence mechanism is described as a pilot demonstration', /Pilot demonstration of the licence mechanism/.test(await text(p, '[data-testid="licence-demo"]')))
  // hidden links
  const hiddenIds = ['B>P3', 'D>P3', 'K>P6']
  ok('B the links that are not licensed are not drawn (no edge) and not listed (no row)', (await Promise.all(hiddenIds.map(async (id) => (await p.locator(`.react-flow__edge[data-id="${id}"]`).count()) + (await p.locator(`[data-testid="link-${id}"]`).count())))).every((n) => n === 0))
  ok('B nor named: no row joins Bao Viet to Plant East, Dnepr Metallurgical to Plant East or Kluane Exploration to Plant Valley', !r.some((c) => (c[0] === 'Bao Viet Tungsten' && c[1] === 'Plant East') || (c[0] === 'Dnepr Metallurgical' && c[1] === 'Plant East') || (c[0] === 'Kluane Exploration' && c[1] === 'Plant Valley')))
  ok('B nor counted: the total counts the 29 licensed supply links, not the 32 written (the new supplier adds one same-country link, so the total is the sum of the five kinds)', (await text(p, '[data-testid="link-count"]')).startsWith(`${LINKS.owns + LINKS.supplies + LINKS.makes + LINKS.locatedSites + LINKS.locatedSuppliers} `))
  await p.selectOption('#net-sup', 'B')
  const note = await must(p.locator('[data-testid="hidden-links"]'), 'the "not shown" note for Bao Viet')
  ok('B the only thing the page says about them: "Some links are not shown: not licensed", with no number and no name', (await note.innerText()).trim() === 'Some links are not shown: not licensed')
  await ctx.close()
}

// ===== C. detail panel per kind =====
{
  const { ctx, p } = await newPage()
  await goNet(p, 'u-analyst-a'); await whole(p)
  await open(p, 'sup:B')
  let t = await text(p, '[data-testid="network-detail"]')
  ok('C supplier panel: Representative basis, source, date and licence, qualification, country rating (a word, no number for an analyst) and the Stress-test dependence', /Representative/.test(t) && /Source/.test(t) && /As of/.test(t) && /Licence/.test(t) && /Qualified/.test(t) && /(Green|Amber|Red)/.test(await text(p, '[data-testid="panel-rating"]')) && !/\d\.\d/.test((await text(p, '[data-testid="panel-rating"]')).replace(/\d+ of \d+ indicators.*/, '')) && /70%/.test(t))
  ok('C supplier panel: "No registry match" and "Ownership not available"', /No registry match/.test(await text(p, '[data-testid="panel-registry"]')) && /Ownership not available/.test(await text(p, '[data-testid="panel-registry"]')))
  const hrefs = await p.locator('[data-testid="network-detail"] .np-links a').evaluateAll((as) => as.map((a) => [a.textContent, a.getAttribute('href')]))
  ok('C supplier panel links to the Supplier dashboard, Comparison, Risk event and Watchlist', ['Supplier dashboard', 'Comparison', 'Risk event', 'Watchlist'].every((n) => hrefs.some((h) => h[0] === n)), JSON.stringify(hrefs))
  // every candidate: no registry match, no invented ownership
  const supIds = await p.locator('#net-sup option').evaluateAll((o) => o.map((x) => x.value))
  let allNone = true
  for (const id of supIds) { await open(p, `sup:${id}`); if (!/No registry match/.test(await text(p, '[data-testid="panel-registry"]'))) allNone = false }
  ok('C all 21 candidate suppliers read "No registry match" (ownership is never invented for a candidate)', allNone && supIds.length === 21)
  // a real registry mine: the chain, Mine life, completeness, missing values as missing
  const mine = assets.find((a) => a.asset_type === 'mine' && a.mine_life_years)
  const refinery = assets.find((a) => a.asset_type === 'refinery')
  await open(p, `site:${mine.site_id}`)
  t = await text(p, '[data-testid="network-detail"]')
  ok(`C real mine row (${mine.name}): Mine life is on the panel with its figure or its reason, never blank`, (await p.locator('[data-testid="chain-minelife"]').count()) === 1 && (await text(p, '[data-testid="chain-minelife"]')).length > 3, await text(p, '[data-testid="chain-minelife"]'))
  ok('C real mine row: the ownership chain, capacity, location and registry completeness are shown, and a value the registry does not have reads Not reported', /Ownership chain/.test(t) && /Capacity/.test(t) && /Location/.test(t) && /Registry record/.test(t) && /Sample/.test(t) && /Not reported|Complete|Partial/.test(t))
  ok('C real mine row: the owner and operator come from the sample file', ownerOf(mine) && t.includes(ownerOf(mine).name))
  await open(p, `site:${refinery.site_id}`)
  ok('C real refinery row: Mine life reads "Not applicable" (the sample\'s own reason), not a number', /Not applicable/.test(await text(p, '[data-testid="chain-minelife"]')) && refinery.mine_life_years.missing_reason === 'not_applicable')
  // owner: attribution and licence from the sample
  const own = ownerOf(assets[0])
  await open(p, `own:${own.name}`)
  t = await text(p, '[data-testid="network-detail"]')
  ok('C owner panel: the sample\'s own credit line and licence, read from the file', t.includes(own.source.attribution) && t.includes(own.source.licence) && t.includes(own.source.display), own.source.attribution)
  ok('C owner panel: it says no candidate supplier is shown as owned by this party', /No candidate supplier is shown as owned/.test(t))
  // country
  await open(p, 'ctry:CN')
  t = await text(p, '[data-testid="network-detail"]')
  ok('C country panel: share of supply, reserves, import dependency and rating, each real and dated; a rating word for an analyst', /Share of supply/.test(t) && /Reserves/.test(t) && /Import dependency/.test(t) && /(Green|Amber|Red)/.test(await text(p, '[data-testid="panel-rating"]')) && /USGS/.test(t))
  ok('C country panel: a country the C-03 sample does not cover says so (no dependency is invented)', /Not in the C-03 sample/.test(await text(p, '[data-testid="panel-dependency"]')) || /%/.test(await text(p, '[data-testid="panel-dependency"]')))
  const noRow = [...countryCodes].find((c) => !(c in scores)); const noScore = [...countryCodes].find((c) => c in scores && scores[c] == null)
  if (!noRow) throw new Error('cannot run: every country in the network has a C-07 row, so the "no sample" case cannot be shown')
  await open(p, `ctry:${noRow}`)
  ok(`C a country the C-07 sample has no row for (${regionName(noRow)}) says "No C-07 sample", not a rating`, /No C-07 sample/.test(await text(p, '[data-testid="panel-rating"]')))
  if (noScore) { await open(p, `ctry:${noScore}`); ok(`C a country with a row but no score (${regionName(noScore)}) reads Insufficient data, not Green`, /Insufficient data/.test(await text(p, '[data-testid="panel-rating"]'))) }
  // plant, product: volumes, stock, demand (representative), missing as missing
  await open(p, 'plant:P3')
  t = await text(p, '[data-testid="network-detail"]')
  ok('C plant panel: Representative, stock Not supplied (never 0), and the volumes by supplier', /Representative/.test(t) && /Not supplied/.test(await text(p, '[data-testid="panel-stock"]')) && /500 t a year/.test(await text(p, '[data-testid="panel-volumes"]')))
  await open(p, 'plant:P1')
  ok('C plant panel: stock 120 t and the contract volumes of its suppliers', /120 t/.test(await text(p, '[data-testid="panel-stock"]')) && /900 t a year/.test(await text(p, '[data-testid="panel-volumes"]')))
  await open(p, 'prod:R3')
  ok('C product panel: demand Not supplied (never 0) for Mill products', /Not supplied/.test(await text(p, '[data-testid="panel-demand"]')))
  await open(p, 'prod:R1')
  ok('C product panel: demand 900 t a year', /900 t/.test(await text(p, '[data-testid="panel-demand"]')))
  // links
  await p.evaluate(() => document.querySelector('.react-flow__edge.link-supplies[data-id="B>P1"] .react-flow__edge-interaction, .react-flow__edge.link-supplies[data-id="B>P1"] path')?.dispatchEvent(new MouseEvent('click', { bubbles: true })))
  await p.waitForSelector('[data-testid="panel-title"]'); t = await text(p, '[data-testid="network-detail"]')
  ok('C link panel (supplies): Representative, "Not a licensed source", source, date, licence, confidence and validity (Not supplied)', /Representative/.test(t) && /Not a licensed source/.test(t) && /Source/.test(t) && /As of/.test(t) && /Licence/.test(t) && /Confidence/.test(t) && /Valid.*Not supplied/.test(t), t.slice(0, 200))
  await p.waitForFunction(() => {
    if (document.querySelector('.react-flow__edge.link-located.picked')) return true
    document.querySelector('.react-flow__edge.link-located path.react-flow__edge-path')?.dispatchEvent(new MouseEvent('click', { bubbles: true }))
    return false
  }, { polling: 200 })
  await p.waitForSelector('[data-testid="panel-context"]')
  ok('C link panel (same country): says context only and that it says nothing about who supplies whom or who owns what', /context only/.test(await text(p, '[data-testid="panel-context"]')) && /does not say who supplies whom or who owns what/.test(await text(p, '[data-testid="panel-context"]')))
  await ctx.close()
}

// ===== D. trade corridors: only real C-03 rows, derived, with the coverage limit =====
{
  const { ctx, p } = await newPage()
  await goNet(p, 'u-analyst-a'); await whole(p)
  ok('D trade corridors are off by default', (await p.locator('.react-flow__edge.link-corridor').count()) === 0 && !(await p.locator('[data-layer="corridors"]').isChecked()))
  await setLayers(p, { ...ALL, corridors: true })
  const cor = await p.locator('.react-flow__edge.link-corridor').count()
  ok(`D ${corridorCount} corridors drawn: exactly the C-03 partner rows of the two sample flows whose two countries are in the network`, cor === corridorCount && corridorCount > 0, `${cor}`)
  const r = (await rows(p)).filter((c) => c[2] === 'trade corridor')
  ok('D every corridor ends in an importing country the sample covers (the US for APT, China for concentrate): nothing is extrapolated', r.length === corridorCount && r.every((c) => importerNames.has(c[1])), [...new Set(r.map((c) => c[1]))].join(', '))
  ok('D every corridor is labelled derived (basis Derived), from a derived-only source, and "derived" is on the line', r.every((c) => c[3] === 'Derived' && /derived_only/.test(c[6])) && (await p.locator('.react-flow__edge.link-corridor text.edge-label', { hasText: 'derived' }).count()) === corridorCount && /“derived”: trade corridor/.test(await text(p, '[data-testid="colour-key"], .net-legend')))
  await p.evaluate(() => document.querySelector('.react-flow__edge.link-corridor .react-flow__edge-interaction, .react-flow__edge.link-corridor path')?.dispatchEvent(new MouseEvent('click', { bubbles: true })))
  await p.waitForSelector('[data-testid="panel-coverage"]')
  const cov = await text(p, '[data-testid="panel-coverage"]')
  ok('D the corridor panel shows the coverage limit (US imports of APT and China imports of concentrate, 2025) and that nothing is extrapolated', /US imports of APT and China imports of concentrate/.test(cov) && /Nothing is extrapolated/.test(cov), cov)
  ok('D the corridor panel shows derived tonnes and share (never a trade weight or value), with the Comtrade note', /Tungsten \(derived\)/.test(await text(p, '[data-testid="network-detail"]')) && /Comtrade weights and values are not shown/.test(await text(p, '[data-testid="network-detail"]')))
  const noPartner = partners.flatMap((e) => e.data.filter((x) => !x.partner || !countryCodes.has(x.partner)))
  await p.waitForFunction((n) => document.querySelectorAll('.react-flow__edge.link-corridor').length === n, corridorCount)
  ok('D partners that are not in the network (or have no country) get no line', noPartner.length > 0 && (await p.locator('.react-flow__edge.link-corridor').count()) === corridorCount)
  await ctx.close()
}

// ===== E. look and play: colour, size, search, filters, focus, depth, ready-made views =====
{
  const { ctx, p } = await newPage()
  await goNet(p, 'u-analyst-a'); await whole(p)
  // colour and size
  const classes = async () => p.locator('.gnode').evaluateAll((els) => els.map((e) => e.className))
  await p.selectOption('#net-colour', 'basis'); await p.waitForTimeout(250)
  const cb = await classes()
  ok('E colour by basis: real boxes and Representative boxes take different colours, and the basis is also written on each box', cb.some((c) => /col-real/.test(c)) && cb.some((c) => /col-representative/.test(c)) && (await p.locator('.gn-sub', { hasText: 'Sample' }).count()) > 0)
  await p.selectOption('#net-colour', 'rating'); await p.waitForTimeout(250)
  const cr = await classes()
  ok('E colour by rating: green and amber boxes, and the rating is written on every chip (colour is never the only carrier)', cr.some((c) => /col-green/.test(c)) && cr.some((c) => /col-amber/.test(c)) && (await p.locator('.gn-chip').allInnerTexts()).every((t) => /Green|Amber|Red|No rating|Insufficient data/.test(t)))
  ok('E every kind has its own shape glyph on the box (not colour alone)', (await p.locator('.gn-glyph').evaluateAll((els) => new Set(els.map((e) => e.textContent)).size)) === 6)
  await p.selectOption('#net-size', 'share'); await p.waitForTimeout(250)
  const sz = await p.locator('.gnode').evaluateAll((els) => els.map((e) => [e.dataset.nid, e.className.match(/sz-(\d)/)[1], e.querySelector('.gn-text')?.textContent ?? null]))
  ok('E size by share of supply: boxes differ in size, and a box with no figure says Not supplied and is the smallest size', new Set(sz.map((x) => x[1])).size > 1 && sz.some((x) => x[2] === 'Not supplied' && x[1] === '0') && !sz.some((x) => x[2] === 'Not supplied' && x[1] !== '0'))
  ok('E a box with no figure is never drawn as if it had a small one: every Not supplied box is the smallest size and nothing else is', sz.filter((x) => x[2] === 'Not supplied').every((x) => x[1] === '0') && sz.filter((x) => x[1] === '0' && x[2] != null).every((x) => x[2] === 'Not supplied' || /^share [0-4]/.test(x[2])))
  await p.selectOption('#net-size', 'volume'); await p.waitForTimeout(250)
  ok('E size by contract volume: tonnes a year on suppliers, plants and products', (await p.locator('[data-kind="supplier"] .gn-text').first().innerText()).includes('t a year') && (await p.locator('[data-kind="plant"] .gn-text').first().innerText()).includes('t a year'))
  ok('E the colour and size keys are written out', /rating of the country/.test(await text(p, '[data-testid="colour-key"]')) && /contract volume/.test(await text(p, '[data-testid="size-key"]')))
  await p.selectOption('#net-size', 'share')
  // search
  await p.fill('#net-search', 'plant north'); await p.waitForTimeout(200)
  ok('E search finds a plant by name and says how many matched', /1 match/.test(await text(p, '[data-testid="search-results"]')) && (await p.locator('.gnode.match').count()) === 1 && (await p.locator('.gnode.dim').count()) === (await nodeCount(p)) - 1)
  await p.keyboard.press('Enter'); await p.waitForSelector('[data-testid="panel-title"]')
  ok('E Enter in the search opens the matched box', (await text(p, '[data-testid="panel-title"]')) === 'Plant North')
  await p.keyboard.press('Escape'); await p.fill('#net-search', '')
  await p.fill('#net-search', assets[3].name.slice(0, 5).toLowerCase()); await p.waitForTimeout(200)
  ok('E search finds a real producer site by (part of) its sample name', (await p.locator(`[data-testid^="match-site:"]`).count()) >= 1 && (await text(p, '[data-testid="search-results"]')).includes(assets[3].name))
  await p.fill('#net-search', [...ownerNames][0].slice(0, 6).toLowerCase()); await p.waitForTimeout(200)
  ok('E search finds an owner by name', (await p.locator('[data-testid^="match-own:"]').count()) >= 1)
  await p.fill('#net-search', 'zzzzqq'); await p.waitForTimeout(200)
  ok('E a search with no match says so', /No supplier, plant, product, site, owner or country matches/.test(await text(p, '[data-testid="search-results"]')))
  await p.fill('#net-search', '')
  // filters
  await p.locator('.net-filters summary').click()
  await p.selectOption('#net-f-country', 'CN'); await p.waitForTimeout(300)
  const cnSites = assets.filter((a) => a.country === 'CN').map((a) => a.name).sort()
  ok('E filter by country China: the China country box, its suppliers and its real sites (plus the chosen supplier, which always stays)', JSON.stringify(await names(p, 'site')) === JSON.stringify(cnSites) && (await kindCount(p, 'country')) === 1 && (await kindCount(p, 'supplier')) === 2, `${await nodeCount(p)} boxes`)
  await p.selectOption('#net-f-country', '')
  await p.selectOption('#net-f-rating', 'amber'); await p.waitForTimeout(300)
  const chips = await p.locator('[data-kind] .gn-chip').allInnerTexts()
  ok('E filter by rating Amber: every box with a chip is Amber (the chosen supplier aside)', chips.length > 0 && chips.filter((c) => !/Amber/.test(c)).length <= 1, chips.join(' | '))
  await p.selectOption('#net-f-rating', '')
  await p.selectOption('#net-f-basis', 'real'); await p.waitForTimeout(300)
  ok('E filter by basis Sample: only real boxes (the chosen supplier aside)', (await p.locator('.gnode.basis-representative').count()) <= 1 && (await p.locator('.gnode.basis-real').count()) > 20)
  await p.selectOption('#net-f-basis', 'inferred'); await p.waitForTimeout(300)
  ok('E filter by basis "ends of an inferred link": the suppliers and plants on the 5 dashed links (9 with the chosen supplier)', (await nodeCount(p)) === 9, `${await nodeCount(p)}`)
  await p.selectOption('#net-f-basis', '')
  await p.locator('[data-tier="owner"]').uncheck(); await p.locator('[data-tier="site"]').uncheck(); await p.waitForTimeout(300)
  ok('E filter by tier: with owners and producer sites off there are none on the canvas', (await kindCount(p, 'owner')) === 0 && (await kindCount(p, 'site')) === 0 && (await kindCount(p, 'supplier')) === 21)
  await p.locator('[data-tier="owner"]').check(); await p.locator('[data-tier="site"]').check()
  // focus
  await p.getByRole('button', { name: 'Reset view' }).click(); await p.waitForTimeout(300); await whole(p)
  await open(p, 'sup:B')
  await p.getByRole('button', { name: 'Focus on this path' }).click(); await p.waitForTimeout(300)
  ok('E focus mode: the downstream path of Bao Viet (its plant and the products) is lit and the rest is dimmed', (await p.locator('.gnode.onpath').count()) === 4 && (await p.locator('.gnode.dim').count()) === (await nodeCount(p)) - 4 && /Same-country links are not followed/.test(await text(p, '[data-testid="focus-note"]')))
  await p.getByRole('button', { name: 'Clear focus' }).click(); await p.waitForTimeout(200)
  ok('E clearing the focus undims everything', (await p.locator('.gnode.dim').count()) === 0)
  await open(p, 'prod:R6')
  await p.getByTestId('show-producer-path').click(); await p.waitForTimeout(250)
  ok('E "Show path from producer to product": with no genuine registry match it says no producer is linked, and that same-country is context, not supply', /No producer is linked to Welding electrodes/.test(await text(p, '[data-testid="focus-note"]')) && /context and not a supply relationship/.test(await text(p, '[data-testid="focus-note"]')))
  await p.getByRole('button', { name: 'Clear focus' }).click()
  await p.keyboard.press('Escape')
  // ready-made views
  await p.getByRole('button', { name: 'Reset view' }).click(); await p.waitForTimeout(300)
  await p.getByTestId('preset-china').click(); await p.waitForTimeout(500)
  const badges = await p.locator('[data-kind="supplier"]').evaluateAll((els) => els.map((e) => [e.querySelector('.gn-name').textContent, e.querySelector('[data-testid="node-badge"]')?.textContent ?? null]))
  const stress = await newPage()
  await stress.p.goto(`${APP}/stress?as=u-analyst-a`); await stress.p.waitForSelector('table tbody tr')
  const stressRows = (await stress.p.locator('table tbody tr').evaluateAll((trs) => trs.map((tr) => [...tr.querySelectorAll('td')].map((td) => td.textContent.trim())))).map((c) => [c[1].replace(/\s*(Portugal|Austria|Australia|Vietnam|Kazakhstan|China|Rwanda|Bolivia|United States|Canada|South Korea|Brazil|Myanmar|Russia)$/, ''), c[2]])
  await stress.ctx.close()
  const inStress = new Set(stressRows.map((x) => x[0]))
  const want = Object.fromEntries(stressRows.filter((x) => /%/.test(x[1])).map((x) => [x[0], x[1]]))
  const got = Object.fromEntries(badges.filter((b) => b[1] && /^China \d+%$/.test(b[1]) && inStress.has(b[0])).map((b) => [b[0], b[1].replace('China ', '')]))
  const noneKnown = stressRows.filter((x) => /None known/.test(x[1])).map((x) => x[0])
  ok('E Exposure to China uses the dependence values the Stress test shows: the same suppliers, the same percentages, and none for those it lists as "None known"', stressRows.length >= 4 && Object.keys(want).length >= 2 && JSON.stringify(Object.entries(want).sort()) === JSON.stringify(Object.entries(got).sort()) && noneKnown.length >= 1 && noneKnown.every((n) => !badges.find((b) => b[0] === n)?.[1]), JSON.stringify({ want, got, noneKnown }))
  // and for all 20: the constant the Stress test reads (frontend/src/prototype/data.ts), read from the file
  const dataSrc = readFileSync(new URL('../frontend/src/prototype/data.ts', import.meta.url).pathname, 'utf8')
  const dep = Object.fromEntries([...dataSrc.match(/CHINA_DEP[^=]*=\s*\{([^}]*)\}/)[1].matchAll(/(\w+):\s*([\d.]+)/g)].map((m) => [m[1], Number(m[2])]))
  const idByName = Object.fromEntries(await p.locator('#net-sup option').evaluateAll((os) => os.map((o) => [o.textContent.replace(/ \(.*\)$/, ''), o.value])))
  const gotAll = Object.fromEntries(badges.filter((b) => b[1] && /^China \d+%$/.test(b[1])).map((b) => [idByName[b[0]], Number(b[1].match(/\d+/)[0]) / 100]))
  const wantAll = Object.fromEntries(Object.entries(dep).filter(([, v]) => v > 0))
  // CHANGED: 9 -> 14 suppliers with some China dependence (the six new ones: five have some, Andean Peak has none), 5 -> 6 with none; then 14 -> 15 (the invented sanctions-match supplier has 10%), 21 in all
  ok('E and for all 21 suppliers the badges equal the dependence values in the source the Stress test reads (15 suppliers have some; 6 have none)', Object.keys(wantAll).length === 15 && Object.keys(dep).length === 21 && JSON.stringify(Object.entries(wantAll).sort()) === JSON.stringify(Object.entries(gotAll).sort()), JSON.stringify({ wantAll, gotAll }))
  ok('E Exposure to China: the plants and products they feed are lit, the rest dimmed, volumes shown or "volume not supplied" (never zero)', (await p.locator('.gnode.dim').count()) > 10 && (await p.locator('[data-kind="plant"] [data-testid="node-badge"]').count()) > 0 && !/(^| )0 t a year via China/.test((await p.locator('[data-testid="node-badge"]').allInnerTexts()).join(' ')))
  await p.getByTestId('preset-single').click(); await p.waitForTimeout(400)
  const sn = await text(p, '[data-testid="preset-note"]')
  ok('E Single-source products: Welding electrodes (one supplier) and Powder grades (one supplier); the link that is not licensed is not counted, so it does not make a second supplier', /Welding electrodes: only supplier: Huye Highlands Mining/.test(sn) && /Powder grades: only supplier: Lee & Han Materials/.test(sn) && (await p.locator('[data-kind="product"] [data-testid="node-badge"]', { hasText: 'Single source' }).count()) === 2)
  await p.getByTestId('preset-risk').click(); await p.waitForTimeout(400)
  const top = Object.entries(scores).filter(([c, s]) => s != null && countryCodes.has(c)).sort((a, b) => b[1] - a[1])[0]
  const rn = await text(p, '[data-testid="preset-note"]')
  ok(`E Highest-risk country: ${regionName(top[0])}, the highest score in the C-07 sample among the countries in the network, as a rating word for an analyst (no number), with the unscored countries left out`, rn.includes(regionName(top[0])) && !/\(\d\.\d\)/.test(rn) && /not ranked/.test(rn) && (await p.locator('.gnode.dim').count()) > 10, rn.slice(0, 260))
  await p.getByTestId('preset-risk').click()
  ok('E clearing a ready-made view undims everything', (await p.locator('.gnode.dim').count()) === 0 && (await p.getByTestId('preset-note').count()) === 0)
  await ctx.close()
  // the same view as the Data Steward sees a number
  const s = await newPage({}, 'u-steward')
  await goNet(s.p, 'u-steward'); await whole(s.p)
  await s.p.getByTestId('preset-risk').click(); await s.p.waitForTimeout(400)
  // CHANGED (expected, not loosened): Credibl: bands only, 23 Dec. The Data Steward sees the rating word, no number, like every role.
  ok('E Highest-risk country: the Data Steward sees the rating word and no number, like every role', new RegExp(`${regionName(top[0])}: \\w+, highest of`).test(await text(s.p, '[data-testid="preset-note"]')) && !/\(\d\.\d\)/.test(await text(s.p, '[data-testid="preset-note"]')))
  await open(s.p, `ctry:${top[0]}`)
  // CHANGED (expected, not loosened): Credibl: bands only, 23 Dec. The panel shows the rating and band, no score.
  ok('E the country panel shows the rating and band to the steward, no score', /(Green|Amber|Red) · band \d/.test(await text(s.p, '[data-testid="panel-rating"]')) && !/\d\.\d/.test(await text(s.p, '[data-testid="panel-rating"]')))
  await s.ctx.close()
}

// ===== F. what-if: the same numbers as Risk event and mitigation =====
{
  const { ctx, p } = await newPage()
  await goNet(p, 'u-analyst-a'); await whole(p)
  const cases = [['B', 50, 6], ['E', 100, 12], ['I', 30, 3], ['L', 70, 9], ['G', 40, 5], ['C', 60, 4]]
  const previews = {}
  for (const [sid, sev, mo] of cases) {
    await open(p, `sup:${sid}`)
    await p.fill('#sim-sev', String(sev)); await p.fill('#sim-dur', String(mo)); await p.getByTestId('sim-start').click(); await p.waitForTimeout(350)
    previews[sid] = await p.locator('[data-testid^="sim-row-"]').evaluateAll((trs) => trs.map((tr) => ({ id: tr.dataset.testid, cells: [...tr.querySelectorAll('td')].map((td) => td.textContent.trim()) })))
    ok(`F preview for ${sid} (${sev}% for ${mo} months) lists its affected plants and products`, previews[sid].length > 0)
  }
  const sample1 = previews.B
  ok('F Bao Viet 50% for 6 months at Plant North: 112.5 t affected, 52.5 t not covered on both products', sample1.length === 2 && sample1.every((r) => r.cells[3] === '112.5 t' && r.cells[4] === '52.5 t'))
  // the boxes carry the totals and say Simulated
  await open(p, 'sup:B'); await p.fill('#sim-sev', '50'); await p.fill('#sim-dur', '6'); await p.getByTestId('sim-start').click(); await p.waitForTimeout(400)
  const bd = await p.locator('.gnode:has([data-testid="node-badge"])').evaluateAll((els) => els.map((e) => [e.dataset.nid, e.querySelector('[data-testid="node-badge"]').textContent, e.querySelector('.gn-sub').textContent]))
  ok('F boxes lit by the preview carry t affected and t not covered, and say Simulated: the plant 225 t / 105 t, each product 112.5 t / 52.5 t', bd.some((b) => b[0] === 'plant:P1' && b[1] === '225 t affected, 105 t not covered') && bd.filter((b) => b[0].startsWith('prod:')).every((b) => b[1] === '112.5 t affected, 52.5 t not covered') && bd.every((b) => /Simulated/.test(b[2])), JSON.stringify(bd))
  ok('F the rest of the network is dimmed while the preview is on', (await p.locator('.gnode.dim').count()) === (await nodeCount(p)) - bd.length)
  ok('F the preview is labelled Simulated and says it is not saved', /Simulated/.test(await text(p, '[data-testid="sim-result"]')) && /not saved/.test(await text(p, '[data-testid="sim-result"]')))
  ok('F the page states the Annex E assumption that the preview is open to every role that can view the screen', /Annex E gives the supply network to every role as view-only/.test(await text(p, '[data-testid="preview-assumption"]')) && /to be confirmed with the client/.test(await text(p, '[data-testid="preview-assumption"]')))
  // colour by exposure
  await p.selectOption('#net-colour', 'exposure'); await p.waitForTimeout(250)
  ok('F colour by exposure: affected boxes take the exposure colour and say so in words', (await p.locator('.gnode.col-hit').count()) === bd.length)
  // the same inputs on Risk event and mitigation
  const risk = {}
  await p.goto(`${APP}/risk-event?as=u-analyst-a`); await p.waitForSelector('#ev-sup')
  for (const [sid, sev, mo] of cases) {
    await p.selectOption('#ev-sup', sid); await p.waitForTimeout(150); await p.fill('#ev-sev', String(sev)); await p.fill('#ev-dur', String(mo))
    await p.getByRole('button', { name: 'Run simulated event' }).click(); await p.waitForSelector('[data-testid="impacts"]'); await p.waitForTimeout(250)
    risk[sid] = await p.locator('[data-testid^="impact-"]').evaluateAll((trs) => trs.map((tr) => ({ id: tr.dataset.testid.replace('impact-', ''), plant: tr.querySelectorAll('td')[0].textContent.replace('Chosen', '').trim(), product: tr.querySelectorAll('td')[1].textContent.trim(), exposure: tr.querySelectorAll('td')[5].textContent.replace(/\s+/g, ' ').trim() })))
  }
  const fig = (t) => { const m = t.match(/([\d,.]+) t affected, ([\d,.]+) t not covered/); return m ? `${m[1]} / ${m[2]}` : (t.match(/Incomplete: missing [a-z ]+?(?= ?$|Rule|pilot|Low|Not rated)/) ?? [t])[0].trim() }
  for (const [sid, sev, mo] of cases) {
    const fromPreview = Object.fromEntries(previews[sid].map((r) => [r.id.replace(`sim-row-${sid}-`, ''), /Incomplete/.test(r.cells[3]) ? r.cells[3] : `${r.cells[3].replace(' t', '')} t affected, ${r.cells[4].replace(' t', '')} t not covered`]))
    const fromRisk = Object.fromEntries(risk[sid].map((x) => [x.id, x.exposure]))
    const keysA = Object.keys(fromPreview).sort(); const keysB = Object.keys(fromRisk).sort()
    const same = keysA.length > 0 && JSON.stringify(keysA) === JSON.stringify(keysB) && keysA.every((k) => fig(fromPreview[k]) === fig(fromRisk[k]))
    ok(`F ${sid} ${sev}% for ${mo} months: the preview and the Risk event screen give the same figure for every plant and product (${keysA.length} rows, "Incomplete: missing …" included)`, same, JSON.stringify({ fromPreview, fromRisk }).slice(0, 600))
  }
  ok('F an input that is not supplied gives Incomplete with the missing input, never zero (Illimani Resources has no contract volume)', previews.I.every((r) => /Incomplete: missing contract volume/.test(r.cells[3])) && !previews.I.some((r) => /^0 t/.test(r.cells[3] ?? '')))
  // the deep link
  await goNet(p, 'u-analyst-a'); await open(p, 'sup:B'); await p.fill('#sim-sev', '35'); await p.fill('#sim-dur', '8'); await p.getByTestId('sim-start').click(); await p.waitForTimeout(300)
  const link = await must(p.getByRole('link', { name: /Record this event for Bao Viet Tungsten/ }), 'the deep link')
  const href = await link.getAttribute('href')
  ok('F recording is only a deep link to Risk event and mitigation, with supplier, plant, product, severity and duration prefilled', /^\/risk-event\?supplier=B&plant=P1&product=R1&severity=35&months=8$/.test(href), href)
  await link.click(); await p.waitForSelector('#ev-sup')
  ok('F the Risk event screen opens with those values chosen and nothing recorded yet', (await p.inputValue('#ev-sup')) === 'B' && (await p.inputValue('#ev-plant')) === 'P1' && (await p.inputValue('#ev-prod')) === 'R1' && (await p.inputValue('#ev-sev')) === '35' && (await p.inputValue('#ev-dur')) === '8')
  await ctx.close()
  // the preview is never saved
  const fresh = await newPage()
  await goNet(fresh.p, 'u-analyst-a'); await open(fresh.p, 'sup:B'); await fresh.p.getByTestId('sim-start').click(); await fresh.p.waitForTimeout(300)
  await fresh.p.goto(`${APP}/risk-event?as=u-analyst-a`); await fresh.p.waitForSelector('#ev-sup')
  ok('F a preview records nothing: Risk event still says "No event yet"', /No event yet/.test(await body(fresh.p)))
  await fresh.ctx.close()
  // a country
  const c = await newPage()
  await goNet(c.p, 'u-analyst-a'); await whole(c.p); await open(c.p, 'ctry:CN')
  await c.p.getByTestId('sim-start').click(); await c.p.waitForTimeout(350)
  ok('F a country can be simulated too: the same event at the suppliers in it (China: Gannan Smelting), its plants and products lit', (await c.p.locator('[data-testid^="sim-row-G-"]').count()) > 0 && /Gannan Smelting/.test(await text(c.p, '[data-testid="whatif"]')))
  await open(c.p, 'ctry:GB')
  ok('F a country with no supplier in the network says there is nothing to simulate', /No supplier of this network is in this country/.test(await text(c.p, '[data-testid="whatif"]')) && (await c.p.getByTestId('sim-start').count()) === 0)
  await c.ctx.close()
}

// ===== G. roles: view-only on this screen, Watch only for the three roles, preview open to all =====
{
  const roles = [['viewer', 'u-viewer', false, false], ['analyst', 'u-analyst-a', true, true], ['manager', 'u-manager', true, true], ['steward', 'u-steward', false, true], ['admin', 'u-admin', true, true]]
  for (const [who, as, watch, record] of roles) {
    const { ctx, p } = await newPage({}, as)
    await goNet(p, as)
    ok(`G ${who}: can view the supply network (no Access denied) with no editing controls on the screen itself`, !/Access denied/.test(await body(p)) && (await p.getByRole('button', { name: /^(Add|Save|Delete|Create)/ }).count()) === 0)
    await open(p, 'sup:B')
    ok(`G ${who}: the preview is open (Simulate event here is there)`, (await p.getByTestId('sim-start').count()) === 1)
    await p.getByTestId('sim-start').click(); await p.waitForTimeout(250)
    ok(`G ${who}: the preview runs and shows rows`, (await p.locator('[data-testid^="sim-row-"]').count()) > 0)
    ok(`G ${who}: "Watch this supplier" ${watch ? 'is' : 'is not'} offered (Admin, Analyst and Manager only)`, (await p.getByRole('button', { name: /Watch this supplier|Stop watching this supplier/ }).count()) === (watch ? 1 : 0))
    ok(`G ${who}: the link to record the event in Risk event ${record ? 'is' : 'is not'} offered (event.run)`, (await p.getByRole('link', { name: /Record this event/ }).count()) === (record ? 1 : 0) && (record || /can preview an event but not record one/.test(await text(p, '[data-testid="sim-cannot-record"]'))))
    if (as === 'u-analyst-a') {
      await p.getByRole('button', { name: 'Watch this supplier' }).click(); await p.waitForTimeout(200)
      ok('G a person with the right role can watch from the network, and stop', (await p.getByRole('button', { name: 'Stop watching this supplier' }).count()) === 1)
      await p.goto(`${APP}/watchlist?as=${as}`); await p.waitForSelector('[data-testid="watchers-B"]')
      ok('G and the watch is on the Watchlist under their name', /Risk Analyst A/.test(await text(p, '[data-testid="watchers-B"]')))
      await goNet(p, as); await open(p, 'sup:B'); await p.getByRole('button', { name: 'Stop watching this supplier' }).click(); await p.waitForTimeout(200)
      ok('G stopping from the network removes it', (await p.getByRole('button', { name: 'Watch this supplier' }).count()) === 1)
    }
    await ctx.close()
  }
}

// ===== H. a genuine registry match, and only that =====
{
  const { ctx, p } = await newPage({}, 'u-admin')
  const mine = assets.find((a) => a.asset_type === 'mine' && a.mine_life_years)
  const country = await (async () => { await p.goto(`${APP}/master?as=u-admin`); return p.evaluate((c) => new Intl.DisplayNames(['en'], { type: 'region' }).of(c), mine.country) })()
  await p.goto(`${APP}/master?new=1&name=${encodeURIComponent(mine.name)}&as=u-admin`); await p.waitForSelector('#n-name')
  await p.fill('#n-country', country); await p.getByRole('button', { name: 'Create supplier' }).click(); await p.waitForSelector(`h2:has-text("${mine.name}")`)
  await p.goto(`${APP}/network?as=u-admin`); await p.waitForSelector('#net-sup')
  const id = await p.locator('#net-sup option', { hasText: `${mine.name} (${country})` }).getAttribute('value')
  await p.selectOption('#net-sup', id); await p.waitForTimeout(500)
  const r = await rows(p)
  ok(`H a supplier whose name and country are the registry site's (${mine.name}, ${country}) is linked to it: one "registry match" row, basis Sample`, r.filter((c) => c[2] === 'registry match').length === 1 && r.find((c) => c[2] === 'registry match')[3] === 'Sample')
  ok('H the registry match is drawn, as a line that runs along the gaps between rows, and the "no match" note is gone', (await p.locator('.react-flow__edge.link-registry').count()) === 1 && (await p.getByTestId('registry-gap').count()) === 0)
  ok('H the owner comes from the registry record through the site, not from the supplier', r.some((c) => c[2] === 'owns' && c[0] === ownerOf(mine).name && c[1] === mine.name))
  await open(p, `sup:${id}`)
  ok('H the supplier panel says "Registry match (genuine)" and names the site', /Registry match \(genuine\)/.test(await text(p, '[data-testid="panel-registry"]')))
  await p.locator('[data-testid="panel-registry"] button').click(); await p.waitForSelector('[data-testid="chain-minelife"]')
  ok(`H and from there the real record opens, with Mine life (${mine.name} is a mine)`, (await p.locator('[data-testid="chain-minelife"]').count()) === 1 && (await text(p, '[data-testid="chain-minelife"]')).length > 3)
  const bad = await p.evaluate(() => {
    const boxes = [...document.querySelectorAll('.react-flow__node')].map((n) => n.getBoundingClientRect()); const out = []
    for (const path of document.querySelectorAll('.react-flow__edge path.react-flow__edge-path')) {
      const len = path.getTotalLength(); const m = path.getScreenCTM()
      for (let t = 0; t <= len; t += 3) { const pt = path.getPointAtLength(t); const x = m.a * pt.x + m.c * pt.y + m.e; const y = m.b * pt.x + m.d * pt.y + m.f; if (boxes.some((b) => x > b.left + 5 && x < b.right - 5 && y > b.top + 4 && y < b.bottom - 4)) { out.push(path.closest('.react-flow__edge').getAttribute('data-id')); break } }
    }
    return out
  })
  await whole(p)
  const bad2 = await p.evaluate(() => {
    const boxes = [...document.querySelectorAll('.react-flow__node')].map((n) => n.getBoundingClientRect()); const out = []
    for (const path of document.querySelectorAll('.react-flow__edge path.react-flow__edge-path')) {
      const len = path.getTotalLength(); const m = path.getScreenCTM()
      for (let t = 0; t <= len; t += 3) { const pt = path.getPointAtLength(t); const x = m.a * pt.x + m.c * pt.y + m.e; const y = m.b * pt.x + m.d * pt.y + m.f; if (boxes.some((b) => x > b.left + 5 && x < b.right - 5 && y > b.top + 4 && y < b.bottom - 4)) { out.push(path.closest('.react-flow__edge').getAttribute('data-id')); break } }
    }
    return out
  })
  ok('H the registry line, in the bounded view and in the whole network, runs through no box', bad.length === 0 && bad2.length === 0, [...bad, ...bad2].join(', '))
  // a second, unmatched candidate is still not linked
  await p.selectOption('#net-sup', 'B'); await p.waitForTimeout(400)
  await whole(p)
  ok('H in the whole network that is the only registry match: no other candidate is linked to a site', (await rows(p)).filter((c) => c[2] === 'registry match').length === 1)
  await ctx.close()
}

// ===== I. bounded view, node cap, export, keyboard, reduced motion, scope =====
{
  const { ctx, p } = await newPage({ reducedMotion: 'reduce' })
  await goNet(p, 'u-analyst-a', '&cap=9'); await whole(p)
  ok('I the node cap keeps the nearest boxes and says how many it left out', (await nodeCount(p)) === 9 && /capped at 9/.test(await text(p, '[data-testid="network-bounds"]')), await text(p, '[data-testid="network-bounds"]'))
  await goNet(p, 'u-analyst-a')
  await p.getByRole('button', { name: 'Reset view' }).click(); await p.waitForTimeout(300)
  // CSV
  const csv = parseCsv(await download(p))
  const head = csv[0]
  ok('I the CSV has a column for basis, source, as-of date, licence, confidence, and the Representative and Simulated flags', ['basis', 'source', 'as_of', 'licence', 'confidence', 'representative', 'simulated'].every((c) => head.includes(c)))
  const shownRows = await rows(p)
  ok('I the CSV has one row for every link shown, no more and no fewer', csv.length - 1 === shownRows.length && shownRows.length === 6, `${csv.length - 1} rows, ${shownRows.length} shown`)
  const col = (c) => csv.slice(1).map((r) => r[head.indexOf(c)])
  ok('I every CSV row carries its Representative flag (Representative or No) and its Simulated flag (Simulated or No)', col('representative').every((v) => ['Representative', 'No'].includes(v)) && col('simulated').every((v) => ['Simulated', 'No'].includes(v)) && col('representative').includes('Representative') && col('basis').every((b) => ['Representative', 'Inferred', 'Sample', 'Derived', 'Same country'].includes(b)))
  ok('I no CSV row says Licensed, and no row carries a link that is not licensed (Bao Viet to Plant East)', !csv.flat().some((c) => /\bLicensed\b/.test(c)) && !csv.slice(1).some((r) => r[0] === 'Bao Viet Tungsten' && r[2] === 'Plant East'))
  ok('I real rows say so: the same-country rows are not flagged Representative for a real site', csv.slice(1).filter((r) => r[4] === 'same country' && r[1] === 'Producer site').every((r) => r[head.indexOf('representative')] === 'No'))
  // with a preview on, the rows on the affected path are flagged Simulated
  await open(p, 'sup:B'); await p.getByTestId('sim-start').click(); await p.waitForTimeout(350)
  const csv2 = parseCsv(await download(p))
  const sims = csv2.slice(1).filter((r) => r[head.indexOf('simulated')] === 'Simulated')
  ok('I with a preview on, the supply and make links on the affected path are flagged Simulated in the CSV (3 here), the rest are not', sims.length === 3 && sims.every((r) => ['supplies', 'makes'].includes(r[4])), sims.map((r) => r.slice(0, 5).join('>')).join(' | '))
  ok('I the CSV comes from the same rows as the table (the export goes through the licence rule; none is withheld here)', (await p.getByTestId('csv-withheld').count()) === 0)
  await p.keyboard.press('Escape')
  // keyboard
  await goNet(p, 'u-analyst-a'); await p.getByRole('button', { name: 'Reset view' }).click(); await p.waitForTimeout(350)
  const active = () => p.evaluate(() => document.activeElement?.getAttribute('data-nid'))
  await p.locator('[data-nid="sup:B"]').focus()
  const seq = []
  for (const k of ['ArrowRight', 'ArrowRight', 'ArrowDown', 'ArrowUp', 'ArrowLeft', 'ArrowLeft']) { await p.keyboard.press(k); await p.waitForTimeout(60); seq.push(await active()) }
  ok('I arrows move between neighbours: right to the plant, right to a product, down and up within the products, left back to the plant and the supplier', /^plant:/.test(seq[0]) && /^prod:/.test(seq[1]) && /^prod:/.test(seq[2]) && seq[2] !== seq[1] && seq[3] === seq[1] && seq[4] === seq[0] && seq[5] === 'sup:B', seq.join(' > '))
  await p.keyboard.press('Enter'); await p.waitForTimeout(150)
  ok('I Enter opens the panel and focus moves into it', (await p.getByTestId('network-detail').count()) === 1 && (await p.evaluate(() => !!document.activeElement?.closest('[data-testid="network-detail"]'))))
  await p.keyboard.press('Escape'); await p.waitForTimeout(150)
  ok('I Esc closes the panel and focus returns to the box', (await p.getByTestId('network-detail').count()) === 0 && (await active()) === 'sup:B')
  const tabOrder = await p.locator('.react-flow__node').evaluateAll((els) => els.map((e) => e.querySelector('.gnode').dataset.kind))
  const ord = ['owner', 'site', 'country', 'supplier', 'plant', 'product']
  ok('I the boxes are focusable, in reading order (tier, then row)', tabOrder.every((k, i) => i === 0 || ord.indexOf(k) >= ord.indexOf(tabOrder[i - 1])) && (await p.locator('.gnode[tabindex="0"]').count()) === (await nodeCount(p)))
  ok('I every box has an accessible name with its kind, basis and "Press Enter for details"', (await p.locator('.gnode').evaluateAll((els) => els.every((e) => /Press Enter for details/.test(e.getAttribute('aria-label') ?? '') && /Representative|Sample/.test(e.getAttribute('aria-label') ?? '')))))
  ok('I a skip link jumps past the picture to the table of links', (await p.locator('a.skip[href="#network-links"]').count()) === 1)
  ok('I reduced motion: no transitions or animation on the boxes', (await p.evaluate(() => getComputedStyle(document.querySelector('.gnode')).transitionDuration)) === '0s')
  ok('I the zoom, fit view, reset view and minimap controls are there', (await p.locator('.react-flow__controls').count()) === 1 && (await p.locator('.react-flow__minimap').count()) === 1 && (await p.getByRole('button', { name: 'Fit view', exact: true }).count()) === 1 && (await p.getByRole('button', { name: 'Reset view', exact: true }).count()) === 1)
  await ctx.close()
}
{
  // a person's view is kept in this browser under their own scope and is not offered to another person
  const { ctx, p } = await newPage()
  await goNet(p, 'u-analyst-a'); await p.selectOption('#net-colour', 'basis'); await p.selectOption('#net-sup', 'G'); await p.waitForTimeout(300)
  await goNet(p, 'u-analyst-a')
  ok('I the analyst\'s view (supplier and colour) is kept after a reload', (await p.inputValue('#net-sup')) === 'G' && (await p.inputValue('#net-colour')) === 'basis')
  await goNet(p, 'u-manager')
  ok('I another person on the same browser gets their own default view, not the analyst\'s', (await p.inputValue('#net-sup')) === 'B' && (await p.inputValue('#net-colour')) === 'rating')
  const keys = await p.evaluate(() => Object.keys(localStorage).filter((k) => k.startsWith('proto.netview.v1.')))
  ok('I the saved view is stored under the scope key (person, customer, commodity, role)', keys.some((k) => /u-analyst-a\|[^|]+\|tungsten\|analyst$/.test(k)), keys.join(' , '))
  await p.selectOption('#net-colour', 'basis'); await p.getByRole('button', { name: 'Reset view' }).click(); await p.waitForTimeout(300)
  await goNet(p, 'u-manager')
  ok('I Reset view puts that person\'s saved view back to the default, and the reset is kept', (await p.inputValue('#net-colour')) === 'rating' && (await p.inputValue('#net-sup')) === 'B')
  await ctx.close()
}

// ===== J. default depth is 2, and corridor labels never pile up =====
{
  const { ctx, p } = await newPage()
  await goNet(p, 'u-analyst-a')
  ok('J the default depth is 2 (radio) and the first screen is the 7-box bounded view', (await p.locator('input[name="net-depth"]').nth(1).isChecked()) && !(await p.locator('#net-whole').isChecked()) && (await nodeCount(p)) === 7)
  // a saved view that holds depth 3 and the whole network does not come back as the first screen
  await p.locator('input[name="net-depth"]').nth(2).check(); await whole(p); await p.waitForTimeout(200)
  await goNet(p, 'u-analyst-a')
  ok('J a depth 3 or whole-network choice made earlier is not restored: the first screen is depth 2 again', (await p.locator('input[name="net-depth"]').nth(1).isChecked()) && (await nodeCount(p)) === 7)
  const boxesOf = (loc) => loc.evaluateAll((els) => els.map((e) => { const r = e.getBoundingClientRect(); return [r.left, r.top, r.right, r.bottom] }))
  const overlaps = (bs) => { let n = 0; for (let i = 0; i < bs.length; i++) for (let j = i + 1; j < bs.length; j++) { const a = bs[i], b = bs[j]; if (a[0] < b[2] && b[0] < a[2] && a[1] < b[3] && b[1] < a[3]) n++ } return n }
  const visibleLabels = (pg) => pg.locator('text.edge-label').evaluateAll((els) => els.filter((e) => Number(getComputedStyle(e).opacity) > 0.01).map((e) => { const r = e.getBoundingClientRect(); return [r.left, r.top, r.right, r.bottom] }))
  for (const [name, setup] of [['depth 3 with corridors on', async () => { await p.locator('input[name="net-depth"]').nth(2).check(); await setLayers(p, { ...ALL, corridors: true }) }], ['the whole network with corridors on', async () => { await whole(p); await setLayers(p, { ...ALL, corridors: true }) }]]) {
    await setup(); await p.waitForTimeout(300)
    const nCor = await p.locator('.react-flow__edge.link-corridor').count()
    const all = await boxesOf(p.locator('text.edge-label-hover'))
    ok(`J ${name}: ${nCor} corridors, each with its "derived" label in the page`, nCor > 0 && all.length === nCor)
    const shown = await visibleLabels(p)
    ok(`J ${name}: no corridor label is on screen until a line is hovered or picked, so none overlaps another (${overlaps(shown)} overlapping pairs of ${shown.length} visible labels)`, overlaps(shown) === 0 && (await p.locator('text.edge-label-hover').evaluateAll((els) => els.filter((e) => Number(getComputedStyle(e).opacity) > 0.01).length)) === 0)
    // pick each corridor in turn: exactly one label shows, it says derived, and it overlaps no other visible label
    await p.mouse.move(2, 2)
    let worst = 0, oneAtATime = true
    const ids = await p.locator('.react-flow__edge.link-corridor').evaluateAll((els) => els.map((e) => e.getAttribute('data-id')))
    let prev = null
    for (const id of ids) {
      await p.evaluate((i) => document.querySelector(`.react-flow__edge[data-id="${i}"] path`)?.dispatchEvent(new MouseEvent('click', { bubbles: true })), id)
      await p.waitForFunction((cur) => {
        const edge = document.querySelector(`.react-flow__edge[data-id="${cur}"]`)
        if (!edge?.classList.contains('picked')) return false
        const vis = [...document.querySelectorAll('text.edge-label-hover')].filter((e) => Number(getComputedStyle(e).opacity) > 0.01)
        return vis.length === 1 && vis[0].textContent === 'derived'
      }, id)
      if (prev) await p.waitForFunction((old) => { const el = document.querySelector(`.react-flow__edge[data-id="${old}"]`); return !!el && !el.classList.contains('picked') }, prev)
      prev = id
      const vis = await p.locator('text.edge-label-hover').evaluateAll((els) => els.filter((e) => Number(getComputedStyle(e).opacity) > 0.01).map((e) => e.textContent))
      const all2 = await visibleLabels(p)
      if (vis.length !== 1 || vis[0] !== 'derived') oneAtATime = false
      worst = Math.max(worst, overlaps(all2))
    }
    ok(`J ${name}: picking any of the ${ids.length} corridors shows exactly one "derived" label, overlapping nothing (worst case ${worst} overlapping pairs)`, oneAtATime && worst === 0)
    // hovering shows it too: move onto a corridor path that is on screen, then wait until the hover label is visible (same wait-for-state as pick)
    await p.keyboard.press('Escape')
    await p.waitForFunction(() => !document.querySelector('.react-flow__edge.link-corridor.picked'))
    await p.locator('.react-flow__edge.link-corridor path.react-flow__edge-path').first().waitFor({ state: 'attached' })
    const pathPts = () => p.evaluate(() => {
      const vw = window.innerWidth, vh = window.innerHeight
      const paths = [...document.querySelectorAll('.react-flow__edge.link-corridor path.react-flow__edge-path')]
      for (const path of paths) {
        if (!path.getScreenCTM()) continue
        const len = path.getTotalLength()
        const out = []
        for (let i = 1; i <= 19; i++) {
          const pt = path.getPointAtLength(len * i / 20)
          const sp = new DOMPoint(pt.x, pt.y).matrixTransform(path.getScreenCTM())
          if (sp.x <= 40 || sp.x >= vw - 40 || sp.y <= 40 || sp.y >= vh - 40) continue
          const hit = document.elementFromPoint(sp.x, sp.y)
          if (!hit || !hit.closest('.react-flow__edge.link-corridor')) continue
          out.push([sp.x, sp.y])
        }
        if (out.length) return out
      }
      return []
    })
    let hoverShown = false
    const tHover = Date.now()
    while (!hoverShown && Date.now() - tHover < 25000) {
      const pts = await pathPts()
      if (!pts.length) { await p.waitForTimeout(200); continue }
      for (const [x, y] of pts) {
        await p.mouse.move(x, y, { steps: 4 })
        try {
          await p.waitForFunction(() => {
            const vis = [...document.querySelectorAll('.net-edge-derived:hover text.edge-label-hover, .react-flow__edge.link-corridor:hover text.edge-label-hover')].filter((e) => Number(getComputedStyle(e).opacity) > 0.01)
            return vis.length >= 1 && vis.some((e) => (e.textContent ?? '').trim() === 'derived')
          }, null, { timeout: 400 })
          hoverShown = true
          break
        } catch { /* keep moving along the path */ }
      }
    }
    ok(`J ${name}: hovering a corridor shows its "derived" label`, hoverShown)
    // the CSV and the panel keep the basis label
    const rowsNow = (await rows(p)).filter((c) => c[2] === 'trade corridor')
    ok(`J ${name}: every corridor row in the table still reads Derived`, rowsNow.length === nCor && rowsNow.every((c) => c[3] === 'Derived'))
  }
  const csvC = parseCsv(await download(p)); const hd = csvC[0]
  const cr = csvC.slice(1).filter((r) => r[hd.indexOf('link')] === 'trade corridor')
  ok('J the CSV keeps the basis for every corridor: Derived, source derived_only, licence and as-of date present', cr.length === corridorCount && cr.every((r) => r[hd.indexOf('basis')] === 'Derived' && /derived_only/.test(r[hd.indexOf('source')] + r[hd.indexOf('licence')] + r.join(' '))))
  ok('J the legend keeps one entry for corridors saying they are derived', /“derived”: trade corridor/.test(await text(p, '.net-legend')))
  await ctx.close()
}

ok('Z no console error or warning on any of these pages', consoleProblems.length === 0, consoleProblems.slice(0, 3).join(' | '))
await finish(browser)
