import type { ReactNode } from 'react'
import { useAuth } from '../auth/AuthContext'
import { ROLE_LABEL, type ScreenId } from '../auth/roles'
import { PageHead } from '../components/ui'
import { StoreGate } from '../components/StoreGate'
import { storesFor } from './storeNeeds'

export function Guard({ screen, children }: { screen: ScreenId; children: ReactNode }) {
  const { canView, user } = useAuth()
  if (canView(screen)) return <StoreGate stores={storesFor(screen)}>{children}</StoreGate>
  return (
    <div className="page">
      <PageHead title="Access denied">
        Your role ({user.roles.map((r) => ROLE_LABEL[r]).join(', ')}) does not have access to this screen.
      </PageHead>
    </div>
  )
}
