import { PRODUCT_BY_ID, READER_NOTE, undeliveredIn } from '../data/products'

// What a status column says for a product the firm has not delivered, in place of Current, Fresh or Pulled. For a label that names
// several products, such as "C-11 / C-07", it names the ones that are missing.
export function NotDelivered({ product, text = 'Not delivered' }: { product: string; text?: string }) {
  const ids = undeliveredIn(product)
  const first = PRODUCT_BY_ID[ids[0]]
  const when = first?.reader ? READER_NOTE : first?.expected ? `, expected ${first.expected}` : ''
  return (
    <>
      <span className="badge b-sim" title="The firm has not delivered this product. Any value shown for it is an invented stand-in.">{text}</span>
      {ids.length > 0 && <span className="muted small"> {ids.join(', ')}{when}</span>}
    </>
  )
}
