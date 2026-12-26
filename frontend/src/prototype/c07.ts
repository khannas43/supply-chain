import { crediblC07Numbers } from '../data/credibl/store'

// World Monitor scores (product C-07): Credibl asked for bands only, for every role, in the app and in exports (23 Dec). The code path for
// numbers stays behind the server setting C07_SHOW_NUMBERS (off by default) until Credibl confirms a display licence.
// Our own four dimension scores and the overall score are not C-07 figures and are not affected.
/** Does this metric's product string name C-07 (alone, or alongside another product)? */
export const isC07Derived = (product: string) => /\bC-07\b/.test(product)

/** Credibl asked for bands only (23 Dec): no role sees a C-07 number unless the server was started with C07_SHOW_NUMBERS=true. */
export const c07NumbersVisible = () => crediblC07Numbers()

/** True when C-07-derived numbers may be shown. Roles and the display tier no longer decide it. */
export function useC07Numbers(): boolean {
  return c07NumbersVisible()
}

/** What a viewer who may not see the number is told, once per table or notice. */
export const C07_RATINGS_ONLY_NOTE = 'World Monitor scores (C-07) show as bands only: Credibl asks for this until a display licence is confirmed.'
