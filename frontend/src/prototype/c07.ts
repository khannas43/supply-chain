import { useAuth } from '../auth/AuthContext'
import type { Role } from '../auth/roles'
import { useSettings, type WorldMonitorTier } from './settings'

// World Monitor country scores (product C-07) may be shown as numbers to the client only when the licence tier allows it. Until then
// client-facing personas see the rating (green, amber or red) and nothing numeric. The display tier is the existing setting; no role is invented.
//   Delivery team (see the numbers whatever the tier): Data Steward, Platform Admin.
//   Client-facing (numbers only when the tier is 'business'): Executive Viewer, Risk Analyst, Procurement Manager.
// Our own four dimension scores and the overall score are not C-07 figures and are not affected.
export const DELIVERY_TEAM_ROLES: Role[] = ['steward', 'admin']

/** Does this metric's product string name C-07 (alone, or alongside another product)? */
export const isC07Derived = (product: string) => /\bC-07\b/.test(product)

export const c07NumbersVisible = (roles: Role[], tier: WorldMonitorTier) =>
  tier === 'business' || roles.some((r) => DELIVERY_TEAM_ROLES.includes(r))

/** True when this viewer may see C-07-derived numbers. */
export function useC07Numbers(): boolean {
  const { user } = useAuth()
  const { worldMonitorTier } = useSettings()
  return c07NumbersVisible(user.roles, worldMonitorTier)
}

/** What a viewer who may not see the number is told, once per table or notice. */
export const C07_RATINGS_ONLY_NOTE = 'World Monitor scores (C-07) show as ratings only for this role until the licence tier for displaying them to clients is confirmed.'
