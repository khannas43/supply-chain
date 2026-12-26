// Every foldable section of every page, in page order. A page opens with its first section (the first one it actually shows) open and the rest folded.
// e2e/lib.mjs reads this file (one page per line) to open all sections for the suites that are not about folding, so keep that shape.
export const PAGE_SECTIONS: Record<string, string[]> = {
  market: ['reserve-years', 'source-editions', 'import-dependency', 'production', 'reserves', 'price-proxy', 'trade-flows', 'risk-card', 'forms', 'risks', 'sources'],
  country: ['country-reserve-years', 'country-dependency', 'partners'],
  portfolio: ['by-commodity'],
  suppliers: ['credibl-producers'],
  profile: ['status', 'sanctions', 'site-hazards', 'ownership-chain', 'producer-risk', 'risk-profile', 'landed-cost'],
  producer: ['producer-identity', 'producer-band', 'producer-sanctions', 'producer-hazards', 'producer-export', 'ownership-chain', 'producer-not-credibl'],
  requirement: ['requirement', 'suppliers-to-compare'],
  data: ['credibl-products', 'load-quotes', 'selected-quotes', 'load-history', 'credibl-connection', 'feed-loss'],
  comparison: ['requirement', 'weightings', 'ranking', 'tradeoffs', 'robustness'],
  saved: ['saved', 'saved-current', 'saved-today'],
  watchlist: ['watch-add', 'watched', 'notifications', 'change-log', 'delivery-log'],
  network: ['network-links', 'ownership-chain'],
  'risk-event': ['event', 'event-record', 'impacts', 'rescore', 'mitigation', 'rule'],
  stress: ['scenario', 'china-measures', 'ranking', 'alternatives', 'assumptions'],
  decision: ['recommendation', 'review', 'issue', 'pack-view', 'preview'],
  sources: ['readiness', 'readiness-changes', 'licences', 'queue', 'dataset-versions'],
  configuration: ['setting', 'other-settings', 'change-log', 'performance'],
  master: ['supplier', 'qualification', 'versions', 'add-supplier'],
  commodities: ['packs', 'pack'],
  taxonomy: ['indicators', 'rollup', 'rules', 'rule-history', 'taxonomy-versions'],
  access: ['customers', 'users', 'check-access', 'effective-access'],
  audit: ['tamper'],
  review: ['c09', 'review-item'],
}

/** The one exception to "only the first": the ranking is what people come to Comparison for. */
export const ALSO_OPEN: Record<string, string[]> = { comparison: ['ranking'] }

/** The sections each Story mode step is about. */
export const STORY_SECTIONS: Record<number, string[]> = {
  1: ['reserve-years'], 2: ['credibl-producers'], 3: ['network-links'], 4: ['event', 'event-record', 'impacts'], 5: ['notifications'],
  6: ['requirement', 'suppliers-to-compare'], 7: ['selected-quotes'], 8: ['ranking'], 9: ['ranking'], 10: ['recommendation', 'review', 'issue'], 11: ['rescore', 'mitigation'],
}

export function pageOf(pathname: string): string {
  if (/^\/market\/country\//.test(pathname)) return 'country'
  if (/^\/suppliers\/cr-/.test(pathname)) return 'producer'
  if (/^\/suppliers\/./.test(pathname)) return 'profile'
  return pathname.split('/')[1] || 'market'
}
