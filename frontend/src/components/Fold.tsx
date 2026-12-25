// A card whose body can be folded away, so a long screen can be read in parts. The card's <header> stays; the rest hides (it stays in the page, so it keeps its state).
// Open by default. Each section has its own chevron button at the right end of its header; the choice is kept for the tab's session (not saved on a server).
import { Children, cloneElement, isValidElement, useSyncExternalStore, type ReactElement, type ReactNode } from 'react'

const closed = new Set<string>()
const listeners = new Set<() => void>()
let version = 0
const emit = () => { version += 1; listeners.forEach((l) => l()) }
const subscribe = (l: () => void) => { listeners.add(l); return () => { listeners.delete(l) } }
const key = (screen: string, id: string) => `${screen}:${id}`
const KEY = 'proto.folds.v1'
try { for (const k of JSON.parse(sessionStorage.getItem(KEY) ?? '[]') as string[]) closed.add(k) } catch { /* private mode or bad value */ }
const save = () => { try { sessionStorage.setItem(KEY, JSON.stringify([...closed])) } catch { /* private mode */ } }
const useFolds = () => useSyncExternalStore(subscribe, () => version)

export function Fold({ screen, id, children, ...rest }: { screen: string; id: string; children: ReactNode } & Record<string, unknown>) {
  useFolds()
  const shut = closed.has(key(screen, id))
  const kids = Children.toArray(children)
  const at = kids.findIndex((c) => isValidElement(c) && c.type === 'header')
  const head = at >= 0 ? (kids[at] as ReactElement<{ children?: ReactNode }>) : null
  const body = kids.filter((_, i) => i !== at)
  const toggle = () => { if (shut) closed.delete(key(screen, id)); else closed.add(key(screen, id)); save(); emit() }
  const button = (
    <button type="button" className="btn fold-toggle" aria-expanded={!shut} aria-controls={`fold-${screen}-${id}`} onClick={toggle} data-testid={`fold-${id}`}
      title={shut ? 'Open this section' : 'Fold this section away'}><span aria-hidden="true">{shut ? '▸' : '▾'}</span><span className="sr-only"> {shut ? 'Open section' : 'Fold section'}</span></button>
  )
  return (
    <section className="card" {...rest}>
      {head ? cloneElement(head, undefined, ...Children.toArray(head.props.children), button) : null}
      <div id={`fold-${screen}-${id}`} hidden={shut}>{body}</div>
    </section>
  )
}
