// Roles and screen access mirror docs/screens-roles-rbac.md (section 4).
// The server enforces access; this only drives navigation and button visibility.

export type Role = 'viewer' | 'analyst' | 'manager' | 'steward' | 'admin'

export const ROLE_LABEL: Record<Role, string> = {
  viewer: 'Executive Viewer',
  analyst: 'Risk Analyst',
  manager: 'Procurement Manager',
  steward: 'Data Steward',
  admin: 'Platform Admin',
}

export type ScreenId = 'MS16' | 'MS17' | 'MS19' | 'MS13' | 'MS14' | 'MS15' | 'MS18' | 'MS01' | 'MS02' | 'MS03' | 'MS04' | 'MS05' | 'MS06' | 'MS08' | 'MS09' | 'MS10' | 'MS11' | 'MS12' | 'S01' | 'S02' | 'S03' | 'S04' | 'S05' | 'S06' | 'S07' | 'S08' | 'S09' | 'RP1' | 'RP2' | 'RP3' | 'RP4'

const ALL: Role[] = ['viewer', 'analyst', 'manager', 'steward', 'admin']

export const SCREEN_VIEW: Record<ScreenId, Role[]> = {
  MS01: ALL,
  MS02: ['analyst', 'steward', 'admin'],
  MS04: ALL,
  MS05: ALL,
  MS06: ['analyst', 'manager', 'steward', 'admin'],
  MS08: ['analyst', 'steward', 'admin'],
  MS09: ['analyst', 'steward', 'admin'],
  MS10: ['analyst', 'steward', 'admin'],
  MS03: ALL,
  MS11: ALL,
  MS12: ALL,
  MS13: ['analyst', 'steward', 'admin'],
  MS16: ALL,
  MS17: ['analyst', 'manager', 'steward', 'admin'],
  MS19: ['analyst', 'manager', 'steward', 'admin'],
  MS14: ['admin'],
  MS15: ['analyst', 'steward', 'admin'],
  MS18: ['analyst', 'steward', 'admin'],
  S01: ALL,
  S02: ALL,
  S03: ALL,
  S04: ALL,
  S05: ALL,
  S06: ALL,
  S07: ['analyst', 'steward', 'admin'],
  S08: ['analyst', 'steward', 'admin'],
  S09: ['admin'],
  RP1: ALL,
  RP2: ALL,
  RP3: ALL,
  RP4: ['analyst', 'steward', 'admin'],
}

export type Capability =
  | 'alert.disposition'
  | 'assumption.propose'
  | 'assumption.approve'
  | 'option.shortlist'
  | 'decision.create'
  | 'action.manage'
  | 'action.update'
  | 'data.import'
  | 'quarantine.resolve'
  | 'source.toggle'
  | 'rule.draft'
  | 'rule.publish'
  | 'reference.edit'
  | 'simulator.run'
  | 'evidence.raw'
  | 'config.edit'
  | 'master.edit'
  | 'review.resolve'
  | 'pack.edit'
  | 'taxonomy.edit'
  | 'access.manage'
  | 'comparison.save'
  | 'watch.edit'
  | 'feed.simulate'

export const CAPABILITY: Record<Capability, Role[]> = {
  'alert.disposition': ['analyst'],
  'assumption.propose': ['analyst'],
  'assumption.approve': ['analyst'],
  'option.shortlist': ['analyst', 'manager'],
  'decision.create': ['manager'],
  'action.manage': ['manager'],
  'action.update': ['manager', 'admin'],
  'data.import': ['steward', 'admin'],
  'quarantine.resolve': ['steward', 'admin'],
  'source.toggle': ['admin'],
  'rule.draft': ['analyst', 'admin'],
  'rule.publish': ['analyst', 'admin'],
  'reference.edit': ['steward', 'admin'],
  'simulator.run': ['admin'],
  'evidence.raw': ['analyst', 'manager', 'steward', 'admin'],
  'config.edit': ['analyst', 'steward', 'admin'],
  'master.edit': ['analyst', 'steward', 'admin'],
  'review.resolve': ['analyst', 'steward', 'admin'],
  'pack.edit': ['admin'],
  'taxonomy.edit': ['analyst', 'admin'],
  'access.manage': ['admin'],
  'comparison.save': ['analyst', 'manager', 'steward', 'admin'],
  'watch.edit': ['analyst', 'manager', 'steward', 'admin'],
  'feed.simulate': ['admin'],
}
