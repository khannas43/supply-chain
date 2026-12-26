// C-01 conversion working: what one tonne of APT holds, as the supplier's own form record states it, and how the landed cost per tonne of contained WO3
// follows from it. REAL: the APT form sample (content 0.885 of WO3, basis spec_minimum, facts_basis "ours"). The draft's /convert endpoint takes a
// grade and a unit such as t_product and returns mtu; it has no APT-to-WO3 call, so the working here is done from the form's content, and says so.
import type { ReferenceLayer } from '../../prototype/reference'
import { type Envelope, type Meta } from './envelope'
import { C, answer } from './store'

interface FormRecord { form_id: string; name: string; commodity: string; codes: string[]; content: { basis: string; facts_basis: string; of: string; source: string; value: string } }

export interface AptForm { formId: string; name: string; contentText: string; of: string; basis: string; factsBasis: string; sourceId: string; sourceName: string; dataset: string; meta: Meta }

export function aptForm(): AptForm {
  const e = answer(`${C}/forms/apt`) as Envelope<FormRecord>
  const c = e.data.content
  const src = e.meta.sources.find((s) => s.id === c.source)
  return { formId: e.data.form_id, name: e.data.name, contentText: c.value, of: c.of, basis: c.basis, factsBasis: c.facts_basis, sourceId: c.source, sourceName: src?.name ?? c.source, dataset: e.meta.dataset_version, meta: e.meta }
}

/** The reference layer the scoring code reads (prototype/reference.ts), built from the real form record. */
export function aptReferenceLayer(): ReferenceLayer {
  const f = aptForm()
  return { product: 'C-01', dataset: f.dataset, forms: [{ form_id: f.formId, name: f.name, commodity: 'tungsten', codes: ['2841.80'], content: { basis: f.basis, of: f.of, value: f.contentText, source: 'Credibl' } }] }
}

const dp = (n: number, d: number) => n.toLocaleString('en-GB', { minimumFractionDigits: d, maximumFractionDigits: d })

export interface ConversionWorking {
  /** "1 t APT × 0.885 = 0.885 t WO3" */
  unitStep: string
  /** The volume in the requirement: "20 t APT × 0.885 = 17.7 t WO3". */
  volumeStep: string
  /** "USD 1,440,000 ÷ 17.7 t WO3 = USD 81,356 per t WO3", or null when no landed cost was given. */
  costStep: string | null
  basis: string
  source: string
  factsBasis: string
  dataset: string
  wo3Tonnes: number
  perTonneWo3: number | null
}

/** Working for `volumeT` tonnes of APT and, optionally, a total landed cost in USD. Null cost gives no cost step: never a per-tonne figure of 0. */
export function conversionWorking(volumeT: number, totalLandedUsd: number | null, assay?: number): ConversionWorking {
  const f = aptForm()
  // an assay from the contract or the quote replaces the form's minimum specification for this working
  const k = assay != null && assay > 0 && assay <= 1 ? assay : Number(f.contentText)
  const kText = assay != null && assay > 0 && assay <= 1 ? String(assay) : f.contentText
  const wo3 = volumeT * k
  const per = totalLandedUsd != null && wo3 > 0 ? totalLandedUsd / wo3 : null
  return {
    unitStep: `1 t APT × ${kText} = ${dp(k, 3)} t ${f.of}`,
    volumeStep: `${volumeT.toLocaleString('en-GB')} t APT × ${kText} = ${dp(wo3, 3).replace(/\.?0+$/, '')} t ${f.of}`,
    costStep: per == null ? null : `USD ${Math.round(totalLandedUsd!).toLocaleString('en-GB')} ÷ ${dp(wo3, 3).replace(/\.?0+$/, '')} t ${f.of} = USD ${Math.round(per).toLocaleString('en-GB')} per t ${f.of}`,
    basis: f.basis.replace(/_/g, ' '),
    source: f.sourceName,
    factsBasis: f.factsBasis,
    dataset: f.dataset,
    wo3Tonnes: wo3,
    perTonneWo3: per,
  }
}
