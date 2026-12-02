import type { ScreenId } from '../auth/roles'

export interface ScreenDef {
  id: ScreenId
  path: string
  label: string
  purpose: string
  group: 'Product' | 'Reports' | 'Support'
  // hidden from the menu and routes while the code stays in the build
  hidden?: boolean
  // reachable by link (for example a supplier profile) but not listed in the menu
  noMenu?: boolean
}

export const SCREENS: ScreenDef[] = [
  { id: 'MS11', path: '/market', label: 'Market overview', group: 'Product', purpose: 'Tungsten supply, trade, price and country risk.' },
  { id: 'MS16', path: '/portfolio', label: 'Portfolio overview', group: 'Product', purpose: 'Your entitled commodities side by side.' },
  { id: 'MS12', path: '/suppliers', label: 'Supplier dashboard', group: 'Product', purpose: 'Every supplier with indicative ratings; select suppliers to compare.' },
  { id: 'MS04', path: '/suppliers/:id', label: 'Supplier profile', group: 'Product', purpose: 'One supplier, with the source and date behind each item.', noMenu: true },
  { id: 'MS01', path: '/requirement', label: 'Requirement', group: 'Product', purpose: 'Define the purchase and the suppliers to compare.' },
  { id: 'MS02', path: '/data', label: 'Data & quotes', group: 'Product', purpose: 'Credibl freshness and client quote upload.' },
  { id: 'MS03', path: '/comparison', label: 'Comparison', group: 'Product', purpose: 'Ranked comparison on landed cost and three risk dimensions.' },
  { id: 'MS17', path: '/saved', label: 'Saved comparisons', group: 'Product', purpose: 'Past comparisons, reopened and compared with today.' },
  { id: 'MS19', path: '/watchlist', label: 'Watchlist', group: 'Product', purpose: 'Watched suppliers and what has changed for them.' },
  { id: 'MS05', path: '/stress', label: 'Stress test', group: 'Product', purpose: 'Re-rank under China export-licence tightening.' },
  { id: 'MS06', path: '/decision', label: 'Decision & pack', group: 'Product', purpose: 'Record the recommendation, review it and issue the pack.' },
  { id: 'S07', path: '/sources', label: 'Source health', group: 'Product', purpose: 'Source freshness, ingestion runs and quarantine.' },
  { id: 'MS08', path: '/configuration', label: 'Configuration', group: 'Support', purpose: 'Comparison limit and other settings, with a change log.' },
  { id: 'MS10', path: '/master', label: 'Supplier master', group: 'Support', purpose: 'Supplier identities, aliases and qualification.' },
  { id: 'MS13', path: '/commodities', label: 'Commodity packs', group: 'Support', purpose: 'What a commodity needs to be served, versioned and published.' },
  { id: 'MS15', path: '/taxonomy', label: 'Taxonomy and rules', group: 'Support', purpose: 'The shared risk taxonomy and the scoring rules in force.' },
  { id: 'MS14', path: '/access', label: 'Users and entitlements', group: 'Support', purpose: 'Customer commodities, and each user\'s role and scope.' },
  { id: 'MS18', path: '/audit', label: 'Audit log', group: 'Support', purpose: 'Who changed what and when.' },
  { id: 'MS09', path: '/review', label: 'Data review', group: 'Support', purpose: 'Rejected rows and unconfirmed matches.' },
]
