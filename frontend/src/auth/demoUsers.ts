import type { Role } from './roles'

// The demo users listed on the sign-in page: one per role. Two more analyst users (risk.analyst.b, tungsten.analyst) exist in the
// `supplychain` Keycloak realm (keycloak/supplychain-realm.json) and can still sign in, but are not listed.
// No passwords live in the repository. A local, gitignored file may supply the seeded password for display only.
export interface DemoUser { username: string; name: string; role: Role; scope?: string }

export const DEMO_USERS: DemoUser[] = [
  { username: 'platform.admin', name: 'Platform Admin', role: 'admin' },
  { username: 'risk.analyst.a', name: 'Risk Analyst A', role: 'analyst' },
  { username: 'data.steward', name: 'Data Steward', role: 'steward' },
  { username: 'procurement.manager', name: 'Procurement Manager', role: 'manager' },
  { username: 'executive.viewer', name: 'Executive Viewer', role: 'viewer' },
]

// Present only on a machine where someone generated it from .env. A fresh clone has no such file, so the glob is empty.
const local = import.meta.glob<{ DEMO_PASSWORD?: string }>('./demo-passwords.local.ts', { eager: true })
export const SEEDED_PASSWORD: string | null = Object.values(local)[0]?.DEMO_PASSWORD ?? null
