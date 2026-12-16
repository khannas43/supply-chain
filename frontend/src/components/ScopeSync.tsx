import { useLayoutEffect } from 'react'
import { useAuth } from '../auth/AuthContext'
import { assignmentOf, useAccess } from '../prototype/access'
import { useActiveCommodity } from '../prototype/commodity'
import { hydratePrototypeStores } from '../prototype/hydrate'
import { setScope } from '../prototype/net'

// What the stores hold in this tab belongs to one scope: the signed-in person, their customer, the commodity and their role (see net.ts). When any of them changes
// the stores drop what they hold, take up that scope's own copy (or their seed) and are loaded again. This runs before the stores are first loaded, so nothing
// from an earlier person can count as ready or be shown.
export function ScopeSync() {
  const { user } = useAuth()
  const access = useAccess()
  const commodity = useActiveCommodity()
  const customer = assignmentOf(user)?.customerId ?? 'none'
  const key = [user.id, customer, commodity, [...user.roles].sort().join('+')].join('|')
  useLayoutEffect(() => {
    if (setScope(key)) void hydratePrototypeStores(user.roles)
  }, [key]) // eslint-disable-line react-hooks/exhaustive-deps
  void access
  return null
}
