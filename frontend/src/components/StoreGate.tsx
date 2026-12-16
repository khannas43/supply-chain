import type { ReactNode } from 'react'
import { STORE_LABEL, useFirstUnready } from '../prototype/net'

// Shown instead of a screen until the stores it reads have had their first answer from the server (see net.ts). It is not a page: it has no page heading, so nothing
// that waits for a screen's own heading can mistake it for the screen.
export function StoreGate({ stores, children }: { stores: readonly string[]; children: ReactNode }) {
  const waiting = useFirstUnready(stores)
  if (!waiting) return <>{children}</>
  return (
    <div className="page">
      <div className="card empty" role="status" data-testid="store-loading" data-store={waiting}>Loading {STORE_LABEL[waiting] ?? waiting}…</div>
    </div>
  )
}
