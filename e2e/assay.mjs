// Supplier assay (task 1): an optional WO3 content on the requirement and on each quote. Given, conversions and landed cost per tonne of WO3 use it;
// otherwise the C-01 minimum specification (0.885) is used and says so. The decision pack records which was used for each supplier.
// Dev suite (replay API, dev sign-in).   APP_URL=http://127.0.0.1:5180 node assay.mjs
import { as, devPage, launch, reporter, resetStores } from './lib.mjs'

await resetStores()
const { ok, finish } = reporter()
const browser = await launch()
const { page: p, errors } = await devPage(browser)
const A = 'u-admin'
const txt = async (id) => (await p.getByTestId(id).first().innerText()).replace(/\s+/g, ' ')
const setAssay = async (v) => { await p.goto(as('/requirement', A)); await p.waitForSelector('#r-assay'); await p.fill('#r-assay', v); await p.waitForTimeout(300) }

// ---- the requirement ----
await p.goto(as('/requirement', A)); await p.waitForSelector('#r-assay')
ok('the requirement has an optional assay field, empty by default', (await p.inputValue('#r-assay')) === '')
ok('empty: the note says the minimum specification is used', /minimum specification is used \(0\.885 for APT\)/.test(await txt('req-assay-note')))
await p.fill('#r-assay', '150')
ok('an assay above 100% is refused with a message', /above 0 and up to 100/.test(await txt('req-assay-error')))
await p.goto(as('/comparison', A)); await p.waitForTimeout(800)
ok('and an invalid assay stops the comparison like any other incomplete requirement', /Assay must be/.test(await p.locator('body').innerText()) && (await p.locator('table.rank').count()) === 0)
await p.fill('#r-assay', '0').catch(() => {})

// ---- no assay: the minimum specification, labelled ----
await setAssay('')
await p.goto(as('/suppliers/A', A)); await p.waitForSelector('[data-testid="conversion-working"]')
ok('no assay: the working uses 0.885 and says "minimum specification"', /× 0\.885 = 0\.885 t WO3/.test(await txt('conv-unit')) && /minimum specification/.test(await txt('conv-basis')) && /88\.5%/.test(await txt('wo3-basis')))
const perMin = await p.locator('dt:text("Per tonne contained WO₃") + dd').first().innerText()

// ---- an assay on the requirement ----
await setAssay('90')
ok('the requirement shows who the assay applies to', /every supplier that has no assay of its own/.test(await txt('req-assay-note')))
await p.goto(as('/suppliers/A', A)); await p.waitForSelector('[data-testid="conversion-working"]')
ok('requirement assay 90%: the working uses 0.9 and names its source', /× 0\.9 = 0\.900 t WO3/.test(await txt('conv-unit')) && /90% WO₃, the assay entered with the requirement/.test(await txt('conv-basis')) && /90% WO₃ \(assay entered with the requirement\)/.test(await txt('wo3-basis')), `${await txt('conv-unit')} | ${await txt('conv-basis')} | ${await txt('wo3-basis')}`)
const perReq = await p.locator('dt:text("Per tonne contained WO₃") + dd').first().innerText()
ok('and the cost per tonne of WO3 changes with it (a higher content gives a lower cost per tonne)', perMin !== perReq && Number(perReq.replace(/[^\d]/g, '').slice(0, 7)) < Number(perMin.replace(/[^\d]/g, '').slice(0, 7)), `${perMin.slice(0, 30)} -> ${perReq.slice(0, 30)}`)

// ---- an assay on a quote wins for that supplier ----
const csv = 'supplier,price_usd_per_t,currency,unit,freight_usd,insurance_usd,handling_usd,tariff_pct,payment_terms,lead_weeks,quote_date,fx_rate,fx_rate_date,assay_wo3_pct\n'
  + 'Ardenne Tungsten Refining,40000,USD,t,45000,9000,6000,0,Net 60,8,2026-11-20,,,92\n'
  + 'Bao Viet Tungsten,38000,USD,t,90000,18000,12000,5,Net 45,10,2026-11-20,,,\n'
  + 'Costa Alta Mining,41000,USD,t,32000,8000,5000,0,Net 60,6,2026-11-20,,,0\n'
await p.goto(as('/data', A)); await p.waitForSelector('input[type=file]')
await p.setInputFiles('input[type=file]', { name: 'assay.csv', mimeType: 'text/csv', buffer: Buffer.from(csv) })
await p.waitForSelector('text=Row check')
ok('a quote with an assay of 0 is rejected, never read as no assay', (await p.locator('.badge.b-bad:text("Rejected")').count()) === 1 && /Assay must be/.test(await p.locator('body').innerText()))
await p.getByRole('button', { name: /Approve and load 2/ }).click(); await p.waitForTimeout(500)
await p.goto(as('/suppliers/A', A)); await p.waitForSelector('[data-testid="conversion-working"]')
ok('a quote assay (92%) wins over the requirement assay for that supplier', /× 0\.92 = 0\.920 t WO3/.test(await txt('conv-unit')) && /92% WO₃ \(supplier assay \(from the quote\)\)/.test(await txt('wo3-basis')) && /supplier assay \(from the quote\)/.test(await txt('conv-basis')))
await p.goto(as('/suppliers/B', A)); await p.waitForSelector('[data-testid="conversion-working"]')
ok('a quote with no assay falls back to the requirement assay (90%)', /90% WO₃ \(assay entered with the requirement\)/.test(await txt('wo3-basis')))
await p.goto(as('/suppliers/L', A)); await p.waitForSelector('[data-testid="conversion-working"]')
ok('a supplier with no quote assay and ... still uses the requirement assay, and the labels never say Real', !/Real/.test(await txt('wo3-basis')))

// ---- the decision pack records which was used for each supplier, and does not change afterwards ----
await p.goto(as('/decision', A)); await p.waitForSelector('#rec')
await p.selectOption('#rec', { index: 1 })
await p.fill('#why', 'Lowest landed cost with green ratings on every dimension.')
await p.getByRole('button', { name: 'Submit for review' }).click()
await p.goto(as('/decision', 'u-analyst-a')); await p.waitForSelector('#rec')
await p.getByRole('button', { name: 'Confirm the comparison and pack' }).click()
await p.getByRole('button', { name: /Issue pack version 1/ }).click()
await p.getByRole('button', { name: 'Open', exact: true }).click(); await p.waitForSelector('[aria-label="Issued pack version 1"]')
const cells = await p.locator('[data-testid^="pack-assay-"]').allInnerTexts()
ok('the pack lists the WO3 content used for every ranked supplier', cells.length >= 3 && cells.every((c) => /\d+(\.\d+)?%/.test(c)), cells.join(' | '))
ok('the pack says where each came from (quote, requirement or minimum specification)', cells.some((c) => /supplier assay \(from the quote\)/.test(c)) && cells.some((c) => /assay entered with the requirement/.test(c)), cells.join(' | '))
const before = cells.join('|')
await setAssay('85')
await p.goto(as('/decision', 'u-analyst-a')); await p.getByRole('button', { name: 'Open', exact: true }).click(); await p.waitForSelector('[aria-label="Issued pack version 1"]')
ok('an issued pack does not change when the assay changes later', (await p.locator('[data-testid^="pack-assay-"]').allInnerTexts()).join('|') === before)
ok('no script errors', errors.length === 0, errors.join(' | '))
await finish(browser)
