// The commodity reference layer (product C-01): product forms and their content. This is the stand-in for the C-01 call, shaped like
// its forms response (a form_id, and a content block with a basis, what it is a share of, and a value held as text).
//
// Nothing outside this file knows the number. Screens and scores ask for a form's content and get back what the layer holds, so a real C-01
// call replaces `forms` (setReferenceForms) and nothing else changes.
export interface FormContent { basis: string; of: string; value: string; source: string }
export interface ReferenceForm { form_id: string; name: string; commodity: string; codes: string[]; content: FormContent }
export interface ReferenceLayer { product: string; dataset: string; forms: ReferenceForm[] }

let layer: ReferenceLayer = {
  product: 'C-01',
  dataset: 'c01_reference (stand-in)',
  forms: [
    { form_id: 'apt', name: 'Ammonium paratungstate', commodity: 'tungsten', codes: ['2841.80'], content: { basis: 'spec_minimum', of: 'WO3', value: '0.885', source: 'Credibl' } },
  ],
}
/** Replace the layer with what a real C-01 call returned. */
export const setReferenceLayer = (next: ReferenceLayer) => { layer = next }

export interface FormShare { formId: string; fraction: number; of: string; basis: string; source: string; product: string }

/** The share of `of` (such as WO3) in a form, from the layer. Null when the layer has no such form or the value is not a number. */
export function formShare(formId: string): FormShare | null {
  const f = layer.forms.find((x) => x.form_id === formId)
  const fraction = f ? Number(f.content.value) : NaN
  return f && Number.isFinite(fraction) && fraction > 0 ? { formId, fraction, of: f.content.of, basis: f.content.basis, source: f.content.source, product: layer.product } : null
}

/** "88.5% WO3 in APT (spec minimum, Credibl C-01)". Null when the layer holds no value. */
export function formShareStatement(formId: string): string | null {
  const s = formShare(formId)
  return s ? `${Math.round(s.fraction * 1000) / 10}% ${s.of} in ${s.formId.toUpperCase()} (${s.basis.replace(/_/g, ' ')}, ${s.source} ${s.product})` : null
}

/** The statement shown wherever the content is used. Says so when the layer has no value. */
export const aptContentStatement = () => formShareStatement('apt') ?? 'APT content is not available from C-01'
