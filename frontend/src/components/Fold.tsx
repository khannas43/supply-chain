// A card whose body can be folded away, so a long screen can be read in parts. The card's <header> stays; the rest hides (it stays in the page, so it keeps its state).
// Open by default, or folded with defaultShut. Each section has its own chevron button at the right end of its header; what the person opens or folds is
// kept for the tab's session (not saved on a server) and forgotten at sign-out. A link to #<id> opens that section.
import { Children, cloneElement, isValidElement, useEffect, useSyncExternalStore, type ReactElement, type ReactNode } from 'react'

const chosen = new Map<string, boolean>() // true: folded. Only what the person chose; anything else takes the section's default
const listeners = new Set<() => void>()
let version = 0
const emit = () => { version += 1; listeners.forEach((l) => l()) }
const subscribe = (l: () => void) => { listeners.add(l); return () => { listeners.delete(l) } }
const key = (screen: string, id: string) => `${screen}:${id}`
const KEY = 'proto.folds.v2'
try { for (const [k, v] of Object.entries(JSON.parse(sessionStorage.getItem(KEY) ?? '{}') as Record<string, boolean>)) chosen.set(k, v) } catch { /* private mode or bad value */ }
const save = () => { try { sessionStorage.setItem(KEY, JSON.stringify(Object.fromEntries(chosen))) } catch { /* private mode */ } }
const choose = (k: string, shut: boolean) => { chosen.set(k, shut); save(); emit() }
/** At sign-out: the next sign-in starts from each section's default. */
export function clearFolds() { chosen.clear(); try { sessionStorage.removeItem(KEY) } catch { /* private mode */ } emit() }
const useFolds = () => useSyncExternalStore(subscribe, () => version)

export function Fold({ screen, id, defaultShut = false, children, ...rest }: { screen: string; id: string; defaultShut?: boolean; children: ReactNode } & Record<string, unknown>) {
  useFolds()
  const shut = chosen.get(key(screen, id)) ?? defaultShut
  useEffect(() => { if (window.location.hash === `#${id}`) { choose(key(screen, id), false); document.getElementById(`fold-${screen}-${id}`)?.parentElement?.scrollIntoView() } }, [screen, id])
  const kids = Children.toArray(children)
  const at = kids.findIndex((c) => isValidElement(c) && c.type === 'header')
  const head = at >= 0 ? (kids[at] as ReactElement<{ children?: ReactNode }>) : null
  const body = kids.filter((_, i) => i !== at)
  const toggle = () => choose(key(screen, id), !shut)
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
