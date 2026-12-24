import { PRODUCT_BY_ID, READER_NOTE, undeliveredIn } from '../data/products'
import { crediblHas, crediblWord } from '../data/credibl/store'
import { useExtras } from '../data/credibl/extras'
import { useC09 } from '../data/credibl/c09'

// What a status column says for a product that is not Current, Fresh or Pulled. For a label that names several products, such as "C-11 / C-07",
// it names the ones that are missing. The badge follows the data: a product with a reader (C-08, C-09, C-11, C-12) says the mode's label
// (Sandbox, Production or Sample) when its answer is loaded and "No Credibl answer stored yet" when it is not; only a product with no reader
// (C-10) says "Not delivered".
export function NotDelivered({ product, text = 'Not delivered' }: { product: string; text?: string }) {
  useExtras(); useC09() // redraw when a late-loaded answer arrives
  const ids = undeliveredIn(product)
  const first = PRODUCT_BY_ID[ids[0]]
  const readers = ids.length > 0 && ids.every((id) => PRODUCT_BY_ID[id]?.reader)
  const when = readers ? READER_NOTE : first?.expected ? `, expected ${first.expected}` : ''
  if (readers) {
    const loaded = ids.every(crediblHas)
    return (
      <>
        <span className={`badge ${loaded ? 'b-neutral' : 'b-warn'}`} data-testid="product-badge" title={loaded ? 'Credibl answer stored in this browser.' : 'The reader is built, but no Credibl answer is stored here, so any value shown for it is an invented stand-in.'}>{loaded ? crediblWord(ids[0]) : 'No Credibl answer stored yet'}</span>
        <span className="muted small"> {ids.join(', ')}{when}</span>
      </>
    )
  }
  return (
    <>
      <span className="badge b-sim" title="The firm has not delivered this product. Any value shown for it is an invented stand-in.">{text}</span>
      {ids.length > 0 && <span className="muted small"> {ids.join(', ')}{when}</span>}
    </>
  )
}
