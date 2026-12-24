import '../data/credibl/producers' // registers Credibl's producers once the registry is loaded
import { refreshDecision } from './pack'
import { refreshMaster } from './master'
import { refreshQuotes } from './quotes'
import { refreshReadiness } from './readiness'
import { refreshReview } from './review'
import { refreshSettings } from './settings'
import { endScopeHydration, markAnswered } from './net'

let hooked = false
let rolesForRefresh: readonly string[] | undefined
const DECISION_ROLES = ['analyst', 'manager', 'steward', 'admin']

// Load the shared stores before screens render, and again when the window regains focus.
// Decision is not requested for a role that cannot open that screen: the server answers 403, and the browser reports it.
export function hydratePrototypeStores(roles?: readonly string[]): Promise<void> {
  if (roles) rolesForRefresh = roles
  const use = roles ?? rolesForRefresh
  if (typeof window !== 'undefined' && !hooked) {
    hooked = true
    window.addEventListener('focus', () => { void hydratePrototypeStores() })
  }
  const decision = !use || use.some((r) => DECISION_ROLES.includes(r)) ? refreshDecision() : Promise.resolve().then(() => markAnswered('decision')) // not requested for this role: nothing to wait for
  return Promise.all([
    refreshSettings(), refreshQuotes(), decision, refreshReadiness(), refreshMaster(), refreshReview(),
  ]).then(() => undefined).finally(() => endScopeHydration())
}
