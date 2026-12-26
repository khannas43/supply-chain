import { PRODUCT_BY_ID, undeliveredIn } from '../data/products'
import { NOT_CONNECTED, NOT_DELIVERED, productState, productLabelFor } from '../data/wording'
import { useExtras } from '../data/credibl/extras'
import { useC09 } from '../data/credibl/c09'

// What a status column says for a product whose values are not used in the score. For a label that names several products, such as "C-11 / C-07",
// it names the ones concerned. Connected products show the Credibl mode label; a product switched off or not stored says "Not connected";
// only a product with nothing delivered (C-10) says "Not delivered by Credibl".
export function NotDelivered({ product }: { product: string }) {
  useExtras(); useC09() // redraw when a late-loaded answer arrives
  const ids = undeliveredIn(product)
  return (
    <>
      {ids.map((id) => {
        const state = productState(id)
        if (state === 'connected') return <span key={id} className="badge b-neutral" data-testid="product-badge" title="Connected: its answers are stored here. They are not used in this score.">{productLabelFor(id)}</span>
        if (state === 'not_connected') return <span key={id}><span className="badge b-warn" data-testid="product-badge" title="Switched off, or no answer is stored here, so any value shown for it is invented.">{NOT_CONNECTED}</span> <span className="muted small">{id}</span></span>
        return <span key={id}><span className="badge b-sim" title="Credibl has not delivered this product. Any value shown for it is invented.">{NOT_DELIVERED}</span> <span className="muted small">{id}, expected {PRODUCT_BY_ID[id]?.expected ?? 'date to be confirmed'}</span></span>
      })}
    </>
  )
}
