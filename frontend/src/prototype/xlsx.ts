// Read the first sheet of an .xlsx workbook as CSV text, so Excel quotes go through the same checks as CSV quotes.
// An .xlsx file is a zip of XML files. The browser unpacks the zip itself (DecompressionStream), so no library is needed.
// Only what a quote file needs: text, numbers, dates and blanks on the first sheet. Formulas show their last saved value.

const u16 = (d: DataView, o: number) => d.getUint16(o, true)
const u32 = (d: DataView, o: number) => d.getUint32(o, true)

async function inflate(data: Uint8Array): Promise<Uint8Array> {
  const stream = new Blob([data as BlobPart]).stream().pipeThrough(new DecompressionStream('deflate-raw'))
  return new Uint8Array(await new Response(stream).arrayBuffer())
}

async function unzip(buf: ArrayBuffer, want: (name: string) => boolean): Promise<Record<string, string>> {
  const bytes = new Uint8Array(buf)
  const dv = new DataView(buf)
  let eocd = -1
  for (let i = bytes.length - 22; i >= Math.max(0, bytes.length - 65557); i--) if (u32(dv, i) === 0x06054b50) { eocd = i; break }
  if (eocd < 0) throw new Error('This is not an Excel (.xlsx) file.')
  const count = u16(dv, eocd + 10)
  let p = u32(dv, eocd + 16)
  const out: Record<string, string> = {}
  const text = new TextDecoder()
  for (let n = 0; n < count; n++) {
    if (u32(dv, p) !== 0x02014b50) throw new Error('The Excel file is damaged.')
    const method = u16(dv, p + 10), csize = u32(dv, p + 20)
    const nameLen = u16(dv, p + 28), extraLen = u16(dv, p + 30), commentLen = u16(dv, p + 32), local = u32(dv, p + 42)
    const name = text.decode(bytes.subarray(p + 46, p + 46 + nameLen))
    p += 46 + nameLen + extraLen + commentLen
    if (!want(name)) continue
    const start = local + 30 + u16(dv, local + 26) + u16(dv, local + 28)
    const raw = bytes.subarray(start, start + csize)
    if (method !== 0 && method !== 8) throw new Error('This Excel file uses a compression this prototype cannot read.')
    out[name] = text.decode(method === 0 ? raw : await inflate(raw))
  }
  return out
}

const xml = (s: string) => new DOMParser().parseFromString(s, 'application/xml')
const col = (ref: string) => [...ref.replace(/[0-9]/g, '')].reduce((a, ch) => a * 26 + ch.charCodeAt(0) - 64, 0) - 1
const BUILTIN_DATE = new Set([14, 15, 16, 17, 18, 19, 20, 21, 22, 45, 46, 47])
const isoDate = (serial: number) => new Date(Math.round((serial - 25569) * 86400000)).toISOString().slice(0, 10) // Excel day 0 is 30 Dec 1899
const csvCell = (v: string) => (/[",\n\r]/.test(v) ? `"${v.replace(/"/g, '""')}"` : v)

export async function xlsxToCsv(buf: ArrayBuffer): Promise<{ csv: string; sheet: string }> {
  const files = await unzip(buf, (n) => /^xl\/(workbook\.xml|_rels\/workbook\.xml\.rels|sharedStrings\.xml|styles\.xml|worksheets\/[^/]+\.xml)$/.test(n))
  if (!files['xl/workbook.xml']) throw new Error('This is not an Excel (.xlsx) file.')
  const wb = xml(files['xl/workbook.xml'])
  const first = wb.getElementsByTagName('sheet')[0]
  if (!first) throw new Error('The workbook has no sheets.')
  const rid = first.getAttribute('r:id')
  const rels = xml(files['xl/_rels/workbook.xml.rels'] ?? '<x/>')
  const target = [...rels.getElementsByTagName('Relationship')].find((r) => r.getAttribute('Id') === rid)?.getAttribute('Target') ?? 'worksheets/sheet1.xml'
  const sheetXml = files[`xl/${target.replace(/^\/?(xl\/)?/, '')}`]
  if (!sheetXml) throw new Error('The first sheet could not be read.')

  const strings = files['xl/sharedStrings.xml']
    ? [...xml(files['xl/sharedStrings.xml']).getElementsByTagName('si')].map((si) => [...si.getElementsByTagName('t')].map((t) => t.textContent ?? '').join(''))
    : []
  // which cell styles are dates
  const dateStyle = new Set<number>()
  if (files['xl/styles.xml']) {
    const st = xml(files['xl/styles.xml'])
    const custom = new Map([...st.getElementsByTagName('numFmt')].map((n) => [Number(n.getAttribute('numFmtId')), n.getAttribute('formatCode') ?? '']))
    const xfs = st.getElementsByTagName('cellXfs')[0]
    ;[...(xfs?.getElementsByTagName('xf') ?? [])].forEach((xf, i) => {
      const id = Number(xf.getAttribute('numFmtId'))
      const code = (custom.get(id) ?? '').replace(/"[^"]*"|\[[^\]]*\]|\\./g, '')
      if (BUILTIN_DATE.has(id) || (custom.has(id) && /[dmyhs]/i.test(code))) dateStyle.add(i)
    })
  }

  const grid: string[][] = []
  for (const row of [...xml(sheetXml).getElementsByTagName('row')]) {
    const r = Number(row.getAttribute('r')) - 1
    grid[r] = grid[r] ?? []
    for (const c of [...row.getElementsByTagName('c')]) {
      const t = c.getAttribute('t'), v = c.getElementsByTagName('v')[0]?.textContent ?? ''
      let value = ''
      if (t === 's') value = strings[Number(v)] ?? ''
      else if (t === 'inlineStr') value = [...c.getElementsByTagName('t')].map((x) => x.textContent ?? '').join('')
      else if (t === 'b') value = v === '1' ? 'TRUE' : 'FALSE'
      else if (t === 'str' || t === 'e') value = v
      else if (v !== '') value = dateStyle.has(Number(c.getAttribute('s'))) && Number.isFinite(Number(v)) ? isoDate(Number(v)) : String(Number(v))
      grid[r][col(c.getAttribute('r') ?? 'A1')] = value
    }
  }
  const width = Math.max(0, ...grid.map((r) => r?.length ?? 0))
  const lines = grid.map((r) => Array.from({ length: width }, (_, i) => csvCell(r?.[i] ?? '')).join(',')).filter((l) => l.replace(/,/g, '') !== '')
  if (lines.length < 2) throw new Error('The first sheet has no data rows.')
  return { csv: lines.join('\n'), sheet: first.getAttribute('name') ?? 'Sheet1' }
}
