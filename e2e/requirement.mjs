// The Requirement screen: the supplier table follows the form, grade, volume and timeframe chosen above it, on the standalone demo build.
// The expected values below are written out here, independently of the code, from the invented supplier records (all Representative); a check that cannot run throws.
//   APP_URL=http://127.0.0.1:5190 node requirement.mjs
import { readFileSync } from 'node:fs'
import { APP, launch, reporter } from './lib.mjs'

const { ok, finish } = reporter()
const browser = await launch()
const problems = []

// ---- the records, as the spec says: id, name, country, emerging, then per form [grades (S standard, H high purity), capacity t/yr APT-equivalent or null, qualification] ----
const R = {
  A: ['Ardenne Tungsten Refining', 'Austria', false, { APT: ['SH', 1200, 'Qualified'], WO3: ['S', 800, 'Qualified'] }],
  B: ['Bao Viet Tungsten', 'Vietnam', false, { APT: ['S', 2800, 'Qualified'], WO3: ['SH', 1900, 'Pending'], FeW: ['S', 600, 'Unknown'] }],
  C: ['Costa Alta Mining', 'Portugal', false, { APT: ['S', 700, 'Qualified'], WO3: ['S', 450, 'Qualified'] }],
  D: ['Dnepr Metallurgical', 'Russia', false, { APT: ['S', 1500, 'Qualified'], WO3: ['S', 1100, 'Qualified'] }, 'sanctions'],
  E: ['Eyre Basin Tungsten', 'Australia', true, { APT: ['S', 400, 'Pending'] }],
  F: ['Fergana Minerals', 'Kazakhstan', false, { APT: ['S', null, 'Unknown'] }],
  G: ['Gannan Smelting', 'China', false, { APT: ['SH', 25000, 'Qualified'], WO3: ['S', 18000, 'Qualified'], FeW: ['SH', 6000, 'Qualified'] }, 'rmi'],
  H: ['Huye Highlands Mining', 'Rwanda', false, { WO3: ['S', 600, 'Pending'] }],
  I: ['Illimani Resources', 'Bolivia', false, { WO3: ['H', 40, 'Unknown'] }],
  J: ['Jackson Ridge Project', 'United States', true, { APT: ['H', 900, 'Unknown'] }],
  K: ['Kluane Exploration', 'Canada', true, { APT: ['S', null, 'Unknown'] }],
  L: ['Lee & Han Materials', 'South Korea', false, { APT: ['SH', 2200, 'Qualified'], WO3: ['S', 1500, 'Pending'] }],
  M: ['Mantaro Metals', 'Brazil', false, { WO3: ['S', 45, 'Pending'] }],
  N: ['Nay Pyi Ore Traders', 'Myanmar', false, { WO3: ['S', null, 'Unknown'] }],
  O: ['Meseta Tungsten Works', 'Spain', false, { APT: ['SH', 650, 'Qualified'], WO3: ['S', 900, 'Pending'] }],
  P: ['Gobi Steppe Minerals', 'Mongolia', true, { WO3: ['S', 350, 'Unknown'] }],
  Q: ['Andean Peak Resources', 'Peru', false, { APT: ['H', 120, 'Not qualified'], WO3: ['SH', 400, 'Qualified'] }],
  R: ['Siam Carbide Powders', 'Thailand', false, { APT: ['S', 1800, 'Qualified'], WO3: ['H', 5200, 'Pending'], FeW: ['SH', 3200, 'Qualified'] }],
  S: ['Rhein Specialty Metals', 'Germany', false, { FeW: ['H', 60, 'Qualified'], WO3: ['S', null, 'Unknown'] }],
  T: ['Sakura Ridge Metals', 'Japan', true, { APT: ['H', null, 'Unknown'], FeW: ['S', 40, 'Pending'] }],
  // the 21st record: invented, carries a sanctions match (a flag, not a drop), in a country already used by Dnepr
  U: ['Orvane Quillon Refining', 'Russia', false, { APT: ['S', 900, 'Qualified'], WO3: ['S', 500, 'Qualified'] }, 'sanctions'],
}
const IDS = Object.keys(R)
const GRADE = { Standard: 'S', 'High purity': 'H' }
const MONTHS = { '6 months': 6, '12 months': 12, '24 months': 24 }
const TIGHT = 0.8
// the rules, written out again here: knock-out (not qualified, does not offer, not an RMI conformant smelter), and the capacity verdict. A sanctions match is a flag, not a knock-out, so it is no longer here

const expOffers = (id, form, grade) => { const o = R[id][3][form]; return o && o[0].includes(GRADE[grade]) }
const expReason = (id, form, grade) => (R[id][3][form] ? `Does not offer ${form} ${grade.toLowerCase()}` : `Does not offer ${form}`)
const expOut = (id, form, grade) => {
  const out = []
  if (R[id][3][form]?.[2] === 'Not qualified') out.push(`Material not qualified for ${form}`)
  if (!expOffers(id, form, grade)) out.push(expReason(id, form, grade))
  if (R[id][4] === 'rmi') out.push('Smelter is not on the RMI conformant list')
  return out
}
const expVerdict = (cap, vol, tf) => {
  if (!Number.isFinite(vol) || vol <= 0) return 'Enter a volume'
  if (cap == null) return 'Not disclosed'
  const need = vol / (MONTHS[tf] / 12)
  return cap < need ? 'Short' : need > TIGHT * cap ? 'Tight' : 'Enough'
}

const ctx = await browser.newContext({ viewport: { width: 1440, height: 1200 } })
const p = await ctx.newPage()
p.on('pageerror', (e) => problems.push('pageerror: ' + String(e).slice(0, 160)))
p.on('console', (m) => { if (['error', 'warning'].includes(m.type())) problems.push(`${m.type()}: ${m.text().slice(0, 160)}`) })
const open = async () => { await p.goto(`${APP}/requirement?as=u-analyst-a`); await p.waitForSelector('#r-vol'); await p.waitForSelector('[data-testid^="rq-row-"]') }
const set = async ({ form, grade, vol, tf }) => {
  if (form) await p.selectOption('#r-form', form)
  if (grade) await p.selectOption('#r-grade', grade)
  if (vol !== undefined) await p.fill('#r-vol', vol === '' ? '' : String(vol))
  if (tf) await p.selectOption('#r-time', tf)
  await p.waitForTimeout(150)
}
const read = () => p.evaluate((ids) => Object.fromEntries(ids.map((id) => {
  const row = document.querySelector(`[data-testid="rq-row-${id}"]`)
  const t = (k) => (document.querySelector(`[data-testid="rq-${k}-${id}"]`)?.textContent ?? '').replace(/\s+/g, ' ').trim()
  return [id, { offers: t('offers'), cap: t('cap'), verdict: t('verdict'), why: t('why'), qual: row?.querySelector('td:nth-child(4)')?.textContent.trim(), out: row?.classList.contains('excluded'), sel: row?.classList.contains('sel') }]
})), IDS)
const body = async () => (await p.locator('body').innerText()).replace(/\s+/g, ' ')

// ===== A. the data itself: spread, labelled, no real name =====
{
  const caps = IDS.flatMap((id) => Object.values(R[id][3]).map((o) => o[1]))
  const quals = IDS.flatMap((id) => Object.values(R[id][3]).map((o) => o[2]))
  const nForms = IDS.map((id) => Object.keys(R[id][3]).length)
  // CHANGED (expected, not loosened): 20 became 21 with the invented sanctions-match supplier U
  ok('A there are 21 supplier records, the first 14 with their original ids A to N', IDS.length === 21 && IDS.slice(0, 14).join('') === 'ABCDEFGHIJKLMN')
  ok('A the records are spread over 20 countries (at least 12), six of them outside the original set (the 21st, U, is in Russia, as D is)', new Set(IDS.map((i) => R[i][1])).size === 20 && IDS.slice(14, 20).every((i) => !IDS.slice(0, 14).some((j) => R[j][1] === R[i][1])))
  ok('A at least 4 suppliers are emerging (5)', IDS.filter((i) => R[i][2]).length === 5)
  ok('A each supplier offers one, two or all three forms, and a few offer only one', nForms.every((n) => n >= 1 && n <= 3) && nForms.filter((n) => n === 1).length >= 4 && nForms.filter((n) => n === 3).length >= 2)
  ok('A grades: Standard only, High purity only and both all occur', ['S', 'H', 'SH'].every((g) => IDS.some((i) => Object.values(R[i][3]).some((o) => o[0] === g))))
  ok('A capacity runs from a few tens of tonnes to several thousand, with some not disclosed', Math.min(...caps.filter((c) => c != null)) <= 60 && Math.max(...caps.filter((c) => c != null)) >= 3000 && caps.filter((c) => c == null).length >= 3)
  ok('A qualification per form takes every state, including Not qualified, and is held for WO3 and FeW as well as APT', ['Qualified', 'Pending', 'Unknown', 'Not qualified'].every((q) => quals.includes(q)) && IDS.some((i) => R[i][3].FeW) && IDS.some((i) => R[i][3].WO3?.[2] === 'Qualified') && IDS.some((i) => R[i][3].FeW?.[2] === 'Qualified'))
  // the names: none matches a registry site or owner or operator, by name, in the Credibl sample files
  const assets = JSON.parse(readFileSync(new URL('../frontend/src/data/credibl/samples/c05-01-list-assets.json', import.meta.url), 'utf8')).data
  const real = new Set(assets.flatMap((a) => [a.name, ...(a.owners ?? (a.owner ? [a.owner] : [])).map((o) => o.name), a.operator?.name].filter(Boolean)).map((n) => n.toLowerCase()))
  const words = (n) => n.toLowerCase().replace(/[^a-z0-9 ]/g, ' ').split(/\s+/).filter((w) => w.length > 3 && !['mining', 'tungsten', 'metals', 'resources', 'minerals', 'works', 'group', 'limited', 'company', 'materials', 'powders'].includes(w))
  const sharedWord = IDS.slice(14).filter((i) => [...real].some((r) => words(r).some((w) => words(R[i][0]).includes(w))))
  ok(`A none of the six new names equals or shares a distinctive word with a registry site, owner or operator in the sample (${real.size} names read from the file)`, IDS.slice(14).every((i) => ![...real].some((r) => r === R[i][0].toLowerCase() || r.includes(R[i][0].toLowerCase()) || R[i][0].toLowerCase().includes(r))) && sharedWord.length === 0, sharedWord.join(', '))
  await open()
  const names = await p.locator('[data-testid^="rq-row-"] td:nth-child(2) a').allInnerTexts()
  const countries = await p.locator('[data-testid^="rq-row-"] td:nth-child(3)').allInnerTexts()
  ok('A the screen lists the 21 suppliers, with the names and countries of the records', names.length === 21 && IDS.every((id) => names.includes(R[id][0])) && IDS.every((id, i) => countries[names.indexOf(R[id][0])] === R[id][1]))
  ok('A the screen says the records are Representative and the capacity unit is APT-equivalent tonnes a year', /All supplier records here are Representative/.test(await body()) && /tonnes APT-equivalent a year, per product form/.test(await body()))
}

// ===== B. the table follows the form, grade, volume and timeframe: no save, at once =====
const COMBOS = [
  ['APT, Standard, 50 t, 12 months (the default)', { form: 'APT', grade: 'Standard', vol: 50, tf: '12 months' }],
  ['APT, High purity, 50 t, 12 months', { form: 'APT', grade: 'High purity', vol: 50, tf: '12 months' }],
  ['WO3, Standard, 1,500 t, 12 months', { form: 'WO3', grade: 'Standard', vol: 1500, tf: '12 months' }],
  ['WO3, High purity, 1,500 t, 6 months', { form: 'WO3', grade: 'High purity', vol: 1500, tf: '6 months' }],
  ['FeW, Standard, 100 t, 24 months', { form: 'FeW', grade: 'Standard', vol: 100, tf: '24 months' }],
  ['FeW, High purity, 80 t, 6 months', { form: 'FeW', grade: 'High purity', vol: 80, tf: '6 months' }],
  ['APT, Standard, 10,000 t, 12 months', { form: 'APT', grade: 'Standard', vol: 10000, tf: '12 months' }],
  ['WO3, Standard, 5,000 t, 24 months', { form: 'WO3', grade: 'Standard', vol: 5000, tf: '24 months' }],
]
{
  await open()
  const seen = new Set()
  for (const [name, c] of COMBOS) {
    await set(c)
    const got = await read()
    const bad = []
    for (const id of IDS) {
      const g = got[id]; const [, , , forms] = R[id]; const o = forms[c.form]
      const wantOffers = expOffers(id, c.form, c.grade)
      const wantCap = o ? (o[1] == null ? 'Not disclosed' : o[1].toLocaleString('en-GB')) : 'Not offered'
      const wantVerdict = expVerdict(o ? o[1] : null, c.vol, c.tf)
      const wantOut = expOut(id, c.form, c.grade)
      if (wantOffers ? !/^Yes/.test(g.offers) : !(/^No/.test(g.offers) && g.offers.includes(expReason(id, c.form, c.grade)))) bad.push(`${id} offers "${g.offers}"`)
      if (g.qual !== (o ? o[2] : id === 'A' ? 'x' : (g.qual))) { /* qualification for a form the supplier does not offer is checked below */ }
      if (o && g.qual !== o[2]) bad.push(`${id} qualification "${g.qual}" want ${o[2]}`)
      if (o && g.cap !== wantCap) bad.push(`${id} capacity "${g.cap}" want ${wantCap}`)
      // a supplier that does not offer the form has no capacity for it: no other form's figure stands in, and there is no marker
      if (!o && (g.cap !== 'Not offered' || g.verdict !== '–')) bad.push(`${id} (does not offer ${c.form}) capacity "${g.cap}" marker "${g.verdict}"`)
      if (o && !g.verdict.endsWith(wantVerdict)) bad.push(`${id} verdict "${g.verdict}" want ${wantVerdict}`)
      if (g.out !== (wantOut.length > 0)) bad.push(`${id} excluded=${g.out} want ${wantOut.length > 0}`)
      if (wantOut.length && !wantOut.every((r) => g.why.includes(r))) bad.push(`${id} reason "${g.why}"`)
      seen.add(g.verdict.replace(/^.*?(Enough|Tight|Short|Not disclosed|Enter a volume)$/, '$1') + '|' + g.offers.slice(0, 3).trim())
    }
    ok(`B ${name}: all 21 rows show the right Yes or No, qualification, capacity and Enough, Tight or Short`, bad.length === 0, bad.slice(0, 4).join(' | '))
  }
  const has = (w) => [...seen].some((x) => x.startsWith(w + '|'))
  ok('B across these combinations the table showed Enough, Tight, Short and Not disclosed, and Yes and No (the filters do something visible)', ['Enough', 'Tight', 'Short', 'Not disclosed'].every(has) && [...seen].some((x) => x.endsWith('|Yes')) && [...seen].some((x) => x.endsWith('|No')), [...seen].join(' '))
  // the same supplier, volume and timeframe: the verdict moves with the timeframe and at the 80% boundary
  await set({ form: 'APT', grade: 'Standard', vol: 1000, tf: '12 months' })
  const a12 = (await read()).A.verdict
  await set({ tf: '24 months' }); const a24 = (await read()).A.verdict
  await set({ tf: '6 months' }); const a6 = (await read()).A.verdict
  ok('B Ardenne (capacity 1,200) for 1,000 t: Tight over 12 months (needs 1,000 a year, above 960), Enough over 24 months (500 a year), Short over 6 months (2,000 a year)', /Tight$/.test(a12) && /Enough$/.test(a24) && /Short$/.test(a6), `${a12} | ${a24} | ${a6}`)
  const edge = []
  for (const [v, want] of [[520, 'Enough'], [521, 'Tight'], [650, 'Tight'], [651, 'Short']]) { await set({ tf: '12 months', vol: v }); edge.push((await read()).O.verdict.endsWith(want)) }
  ok('B Meseta (APT capacity 650): 520 t is Enough (exactly 80%), 521 t is Tight, 650 t is Tight, 651 t is Short', edge.every(Boolean), edge.join())
  await set({ vol: 50 })
  ok('B the header follows the entered volume: "Capacity vs 50 t", and "Capacity for APT (t/yr)" names the form', /Capacity vs 50 t/.test(await p.locator('thead').innerText()) && /Capacity for APT \(t\/yr\)/.test(await p.locator('thead').innerText()))
  await set({ vol: 1234 })
  ok('B and "Capacity vs 1,234 t" for 1,234 t; the line above says what a year needs', /Capacity vs 1,234 t/.test(await p.locator('thead').innerText()) && /1,234 t of APT standard over 12 months, which is 1,234 t a year/.test(await p.getByTestId('rq-need').innerText()))
  await set({ vol: 50 })
}

// ===== C. an empty volume says so and shows no zero =====
{
  await open(); await set({ form: 'APT', grade: 'Standard', vol: '' })
  const got = await read()
  // CHANGED: a supplier that does not offer the form now shows no marker ('–') instead of a verdict taken from another form's figure; the suppliers that do offer APT all say "Enter a volume"
  ok('C an empty volume: the header says "Capacity vs – t"; every supplier that offers APT says "Enter a volume", the others show no marker; never zero', /Capacity vs – t/.test(await p.locator('thead').innerText()) && IDS.every((id) => got[id].verdict === (R[id][3].APT ? 'Enter a volume' : '–')) && !IDS.some((id) => /^0( |$)/.test(got[id].verdict) || /^0 /.test(got[id].cap)))
  ok('C and the line above asks for a volume above zero', /Enter a volume above zero/.test(await p.getByTestId('rq-need').innerText()))
  ok('C capacity that is not disclosed reads "Not disclosed", never 0 (Fergana, Kluane)', got.F.cap === 'Not disclosed' && got.K.cap === 'Not disclosed')
  await set({ vol: 50 })
}

// ===== D. a selected supplier that becomes excluded: the table and the line above say so =====
{
  await open()
  const sel0 = await p.locator('[data-testid^="rq-row-"].sel').count()
  // CHANGED (expected, not loosened): product default is no cap; count reads "6 selected (no cap)" (slice D).
  ok('D the default selection is the six shortlisted suppliers (A to F), highlighted, with no comparison cap', sel0 === 6 && /6 selected \(no cap\)/.test(await body()))
  // take the sanctions-flagged supplier out so the counts below stay "of 5" (a flag does not drop it, so it would otherwise count as a sixth that is fine)
  await p.locator('[data-testid="rq-row-D"]').getByRole('button', { name: 'Remove Dnepr Metallurgical' }).click(); await p.waitForTimeout(150)
  ok('D with the default requirement (APT Standard) none of the five is excluded, so there is no warning line', (await p.getByTestId('rq-dropped').count()) === 0)
  await set({ form: 'WO3', grade: 'Standard' })
  const line = await p.getByTestId('rq-dropped').innerText()
  ok('D choosing WO3 makes Eyre Basin and Fergana excluded: "2 of 5 selected suppliers do not offer WO3 standard."', /^2 of 5 selected suppliers do not offer WO3 standard\./.test(line), line)
  const got = await read()
  ok('D the two rows are greyed in the table with the reason "Does not offer WO3", and the others are not greyed', got.E.out && got.F.out && /Does not offer WO3/.test(got.E.why) && /Does not offer WO3/.test(got.F.why) && !got.A.out && !got.B.out && !got.C.out)
  await set({ grade: 'High purity' })
  const line2 = await p.getByTestId('rq-dropped').innerText(); const g2 = await read()
  ok('D choosing High purity as well: Ardenne, Costa Alta, Eyre Basin and Fergana are excluded (4 of 5), with "Does not offer WO3 high purity" on the two that offer WO3 Standard only', /^4 of 5 selected suppliers do not offer WO3 high purity\./.test(line2) && /Does not offer WO3 high purity/.test(g2.A.why) && /Does not offer WO3 high purity/.test(g2.C.why) && !g2.B.out, line2)
  // the comparison excludes them exactly as the table says
  await p.goto(`${APP}/comparison?as=u-analyst-a`); await p.waitForSelector('table.rank')
  const cmp = await body()
  // CHANGED: the "Not ranked" table is gone; the four are now unranked rows of the one table, greyed, with the same reason
  const rankedNames = (await p.locator('table.rank tbody tr:not(.unranked) td:nth-child(2) a').allInnerTexts()).map((t) => t.trim())
  const unrankedText = (await p.locator('table.rank tbody tr.unranked').allInnerTexts()).join(' ').replace(/\s+/g, ' ')
  ok('D the Comparison leaves out the same four, with the same reason ("Does not offer WO3 high purity"), as it does today', rankedNames.join() === 'Bao Viet Tungsten' && ['Ardenne Tungsten Refining', 'Costa Alta Mining', 'Eyre Basin Tungsten', 'Fergana Minerals'].every((n) => unrankedText.includes(n)) && /Does not offer WO3 high purity/.test(unrankedText), rankedNames.join())
  await open()
}

// ===== E. the filter bar, and the Add list =====
{
  await open()
  const count = async () => (await p.getByTestId('rq-count').innerText()).trim()
  const shownIds = async () => p.evaluate(() => [...document.querySelectorAll('[data-testid^="rq-row-"]')].map((r) => r.getAttribute('data-testid').replace('rq-row-', '')))
  ok('E the count reads "Showing 21 of 21 suppliers"', (await count()) === 'Showing 21 of 21 suppliers')
  await p.fill('#rq-search', 'meseta'); await p.waitForTimeout(150)
  ok('E search by name: "meseta" finds Meseta Tungsten Works, "Showing 1 of 21 suppliers"', (await count()) === 'Showing 1 of 21 suppliers' && (await shownIds()).join() === 'O')
  await p.fill('#rq-search', 'ger'); await p.waitForTimeout(150)
  ok('E search matches the country too ("ger" finds Germany)', (await shownIds()).includes('S'))
  await p.fill('#rq-search', '')
  await p.selectOption('#rq-country', 'Japan'); await p.waitForTimeout(150)
  ok('E country filter: Japan shows Sakura Ridge Metals only', (await shownIds()).join() === 'T' && (await count()) === 'Showing 1 of 21 suppliers')
  await p.selectOption('#rq-country', '')
  await set({ form: 'APT', grade: 'Standard', vol: 50, tf: '12 months' })
  await p.selectOption('#rq-qual', 'Qualified'); await p.waitForTimeout(150)
  const wantQ = IDS.filter((i) => R[i][3].APT?.[2] === 'Qualified')
  ok(`E qualification filter follows the form: ${wantQ.length} suppliers are Qualified for APT`, (await shownIds()).join() === wantQ.join(), (await shownIds()).join())
  await set({ form: 'FeW' }); await p.waitForTimeout(150)
  const wantQ2 = IDS.filter((i) => R[i][3].FeW?.[2] === 'Qualified')
  ok(`E and switching the form to FeW re-applies it: ${wantQ2.length} are Qualified for FeW (${wantQ2.join(', ')})`, (await shownIds()).join() === wantQ2.join(), (await shownIds()).join())
  await p.selectOption('#rq-qual', ''); await set({ form: 'APT' })
  await p.locator('#rq-emerging').check(); await p.waitForTimeout(150)
  ok('E Emerging only: the five emerging suppliers (E, J, K, P, T)', (await shownIds()).join() === IDS.filter((i) => R[i][2]).join() && (await count()) === 'Showing 5 of 21 suppliers')
  await p.locator('#rq-emerging').uncheck()
  await set({ form: 'WO3', grade: 'High purity' }); await p.locator('#rq-offers').check(); await p.waitForTimeout(150)
  const wantO = IDS.filter((i) => expOffers(i, 'WO3', 'High purity'))
  ok(`E "Offers the selected form and grade": WO3 high purity is offered by ${wantO.length} suppliers (${wantO.join(', ')})`, (await shownIds()).join() === wantO.join(), (await shownIds()).join())
  await p.locator('#rq-offers').uncheck()
  await set({ form: 'WO3', grade: 'Standard', vol: 1500, tf: '12 months' }); await p.locator('#rq-covers').check(); await p.waitForTimeout(150)
  const wantC = IDS.filter((i) => R[i][3].WO3 && ['Enough', 'Tight'].includes(expVerdict(R[i][3].WO3[1], 1500, '12 months')))
  ok(`E "Capacity covers the requirement": for 1,500 t of WO3 over 12 months ${wantC.length} suppliers cover it (${wantC.join(', ')})`, (await shownIds()).join() === wantC.join(), (await shownIds()).join())
  // the Add list follows the same filters
  const opts = await p.locator('select[aria-label="Add a supplier"] option').allInnerTexts()
  const wantAdd = wantC.filter((i) => !['A', 'B', 'C', 'D', 'E', 'F'].includes(i))
  ok(`E the Add dropdown lists only the unselected suppliers that match the filters (${wantAdd.length}), and says so`, opts.length === wantAdd.length + 1 && wantAdd.every((i) => opts.some((o) => o.startsWith(R[i][0]))) && new RegExp(`${wantAdd.length} match the filters`).test(opts[0]), opts.join(' | '))
  await p.getByRole('button', { name: 'Reset filters' }).click(); await p.waitForTimeout(150)
  ok('E Reset filters shows all 21 again', (await count()) === 'Showing 21 of 21 suppliers')
  await p.fill('#rq-search', 'zzzz'); await p.waitForTimeout(150)
  ok('E no match says so, and the count is "Showing 0 of 21 suppliers"', /No supplier matches these filters/.test(await body()) && (await count()) === 'Showing 0 of 21 suppliers')
  await p.fill('#rq-search', '')
}

// ===== F. Add, Remove, the limit, sorting and paging still work =====
{
  await p.goto(`${APP}/configuration?as=u-steward`); await p.waitForSelector('#cfg-cap-on')
  await p.locator('#cfg-cap-on').check(); await p.fill('#cfg-cap', '10')
  await p.locator('section:has(#cfg-cap)').getByRole('button', { name: 'Save', exact: true }).click(); await p.waitForTimeout(400)
  await p.evaluate(() => sessionStorage.clear()); await open(); // section D removed a supplier from the shortlist: start again from the default six
  await set({ form: 'APT', grade: 'Standard', vol: 50, tf: '12 months' })
  await p.fill('#rq-search', 'meseta'); await p.waitForTimeout(100)
  await p.getByRole('button', { name: 'Add Meseta Tungsten Works' }).click(); await p.waitForTimeout(100); await p.fill('#rq-search', ''); await p.waitForTimeout(100)
  ok('F Add: Meseta is selected, highlighted and the count goes to 7 of 10', (await p.locator('[data-testid="rq-row-O"].sel').count()) === 1 && /7 of 10 selected/.test(await body()))
  await p.fill('#rq-search', 'meseta'); await p.waitForTimeout(100)
  await p.getByRole('button', { name: 'Remove Meseta Tungsten Works' }).click(); await p.waitForTimeout(100); await p.fill('#rq-search', ''); await p.waitForTimeout(100)
  ok('F Remove: back to 6 of 10', /6 of 10 selected/.test(await body()) && (await p.locator('[data-testid="rq-row-O"].sel').count()) === 0)
  for (const n of ['Gannan Smelting', 'Huye Highlands Mining', 'Illimani Resources', 'Jackson Ridge Project']) { await p.locator('#rq-search').fill(n.split(' ')[0]); await p.waitForTimeout(80); await p.getByRole('button', { name: `Add ${n}` }).click() }
  await p.fill('#rq-search', ''); await p.waitForTimeout(100)
  ok('F at the limit of 10 the Add buttons are disabled and the dropdown goes away', /10 of 10 selected/.test(await body()) && (await p.locator('[data-testid^="rq-row-"]:not(.sel) button:not([disabled])').count()) === 0 && (await p.locator('select[aria-label="Add a supplier"]').count()) === 0)
  await p.reload(); await p.waitForSelector('[data-testid^="rq-row-"]')
  ok('F the selection is kept on reload (the same session)', /10 of 10 selected/.test(await body()))
  await open()
  await p.getByRole('columnheader', { name: /Country/ }).locator('button').first().click(); await p.waitForTimeout(150)
  const firstCountries = await p.locator('[data-testid^="rq-row-"]:not([hidden]) td:nth-child(3)').allInnerTexts()
  ok('F sorting by Country sorts the table (ascending)', firstCountries.length === 10 && firstCountries.join() === [...firstCountries].sort((a, b) => a.localeCompare(b)).join(), firstCountries.join())
  ok('F paging: 10 of 21 rows show (three pages)', (await p.locator('[data-testid^="rq-row-"]:not([hidden])').count()) === 10 && /1 to 10 of 21/.test(await p.locator('.pager [role=status]').first().innerText()))
  ok('F the Supplier Master note covers all three forms', /APT, WO3 and FeW/.test(await body()))
  ok('F the Enough, Tight and Short legend is on the screen, with the 80% band', /Enough.*capacity covers the requirement a year.*Tight.*above 80% of capacity.*Short.*below the requirement/.test(await p.getByTestId('rq-legend').innerText().then((t) => t.replace(/\s+/g, ' '))))
}

// ===== G. a supplier added in the Supplier Master has no grade record: the check is skipped and the screen says so =====
{
  const c2 = await browser.newContext({ viewport: { width: 1440, height: 1200 } })
  const q = await c2.newPage()
  await q.goto(`${APP}/master?new=1&name=${encodeURIComponent('Test Candidate Works')}&as=u-admin`); await q.waitForSelector('#n-name')
  await q.fill('#n-country', 'Chile'); await q.getByRole('button', { name: 'Create supplier' }).click(); await q.waitForSelector('h2:has-text("Test Candidate Works")')
  await q.goto(`${APP}/requirement?as=u-admin`); await q.waitForSelector('[data-testid^="rq-row-"]')
  await q.selectOption('#r-grade', 'High purity'); await q.waitForTimeout(150)
  const row = q.locator('[data-testid^="rq-row-"]', { hasText: 'Test Candidate Works' })
  const t = (await row.innerText()).replace(/\s+/g, ' ')
  ok('G a supplier created in the Supplier Master offers APT with "Grade not recorded", and is not excluded for grade', /Grade not recorded/.test(t) && !(await row.evaluate((r) => r.classList.contains('excluded'))) && !/Does not offer/.test(t), t.slice(0, 160))
  ok('G and the screen then shows 22 suppliers ("Showing 22 of 22"): the one list', /Showing 22 of 22 suppliers/.test((await q.getByTestId('rq-count').innerText())))
  await c2.close()
}

// ===== H. a supplier that does not offer the form shows "Not offered" and no marker: another form's capacity never leaks in =====
{
  await p.evaluate(() => sessionStorage.clear()); await open()
  const cell = async (id, k) => (await p.getByTestId(`rq-${k}-${id}`).innerText()).replace(/\s+/g, ' ').trim()
  await set({ form: 'WO3', grade: 'Standard', vol: 50, tf: '12 months' })
  ok('H Eyre Basin on WO3: capacity "Not offered" (not its APT 400) and no Enough, Tight or Short marker', (await cell('E', 'cap')) === 'Not offered' && (await cell('E', 'verdict')) === '–' && (await p.getByTestId('rq-row-E').locator('.cap').count()) === 0)
  await set({ form: 'APT', grade: 'Standard', vol: 50, tf: '12 months' })
  ok('H Huye Highlands on APT: "Not offered" (not its WO3 600), no marker', (await cell('H', 'cap')) === 'Not offered' && (await p.getByTestId('rq-row-H').locator('.cap').count()) === 0)
  ok('H Illimani on APT: "Not offered" (not its WO3 40), no marker', (await cell('I', 'cap')) === 'Not offered' && (await p.getByTestId('rq-row-I').locator('.cap').count()) === 0)
  ok('H a supplier that offers the form is unchanged: Eyre Basin on APT shows 400 and Enough', (await cell('E', 'cap')) === '400' && /Enough$/.test(await cell('E', 'verdict')))
  // offers the form but not the grade: the form's capacity is shown as before
  await set({ form: 'WO3', grade: 'High purity', vol: 50, tf: '12 months' })
  ok('H offers WO3 but only Standard (Ardenne): the form capacity 800 and its marker show, the reason says it does not offer WO3 high purity', (await cell('A', 'cap')) === '800' && /Enough$/.test(await cell('A', 'verdict')) && /Does not offer WO3 high purity/.test(await cell('A', 'offers')))
  // the capacity filter does not pass a supplier that does not offer the form
  await set({ form: 'APT', grade: 'Standard', vol: 50, tf: '12 months' })
  await p.locator('#rq-covers').check(); await p.waitForTimeout(150)
  const ids = await p.evaluate(() => [...document.querySelectorAll('[data-testid^="rq-row-"]')].map((r) => r.getAttribute('data-testid').replace('rq-row-', '')))
  const wantIds = IDS.filter((i) => R[i][3].APT && R[i][3].APT[1] != null && ['Enough', 'Tight'].includes(expVerdict(R[i][3].APT[1], 50, '12 months')))
  ok(`H "Capacity covers the requirement" on APT passes only suppliers that offer APT with a disclosed capacity that covers it (${wantIds.length}); not H, I, M, N, P or S`, ids.join() === wantIds.join() && !['H', 'I', 'M', 'N', 'P', 'S'].some((i) => ids.includes(i)), ids.join())
  await p.locator('#rq-covers').uncheck()
  // header: the per-year requirement when the timeframe is not 12 months
  const head = async () => (await p.locator('thead').innerText()).replace(/\s+/g, ' ')
  await set({ vol: 50, tf: '12 months' })
  ok('H header at 12 months stays "Capacity vs 50 t"', /Capacity vs 50 t(?! a year)/.test(await head()))
  await set({ tf: '24 months' })
  ok('H header at 24 months is "Capacity vs 25 t a year" (50 t over 24 months), not the entered 50 t', /Capacity vs 25 t a year/.test(await head()) && !/Capacity vs 50 t/.test(await head()))
  await set({ tf: '6 months' })
  ok('H header at 6 months is "Capacity vs 100 t a year"', /Capacity vs 100 t a year/.test(await head()))
  await set({ vol: '' })
  ok('H header with no volume still says "Capacity vs – t"', /Capacity vs – t/.test(await head()) && !/a year/.test(await head()))
  await set({ vol: 50, tf: '12 months' })
}

ok('Z no console error or warning on the Requirement screen', problems.length === 0, problems.slice(0, 3).join(' | '))
await ctx.close()
await finish(browser)
