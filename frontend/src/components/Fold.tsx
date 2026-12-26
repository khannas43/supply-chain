// A card whose body can be folded away, so a long screen can be read in parts. The card's <header> stays; the rest hides (it stays in the page, so it keeps its state).
// Which sections a page has, and which open by default, is in data/sections.ts: the first one open, the others folded. What the person opens or folds is kept.
// A section opens by itself (and then stays as the person leaves it) when `need` says it must: it holds an error, waits for this person, or their click filled it.
import { Children, cloneElement, isValidElement, useEffect, useLayoutEffect, useState, useSyncExternalStore, type ComponentProps, type MouseEvent, type ReactElement, type ReactNode } from 'react'
import { flushSync } from 'react-dom'
import { useLocation } from 'react-router-dom'
import { ALSO_OPEN, PAGE_SECTIONS, STORY_SECTIONS, pageOf } from '../data/sections'
import { choose, foldChoice, foldsVersion, isFirst, register, subscribeFolds } from '../prototype/folds'
import { useStory } from '../prototype/story'

export function Fold({ id, need, state, children, domId, ...rest }: {
  id: string
  /** When this becomes true, or changes to another truthy value, the section opens. */
  need?: unknown
  /** A short state shown in the header while folded, such as "6 selected". */
  state?: ReactNode
  children: ReactNode
  /** An id for the card itself, where a link on the page points at it. */
  domId?: string
} & Record<string, unknown>) {
  useSyncExternalStore(subscribeFolds, foldsVersion)
  const { pathname, hash } = useLocation()
  const page = pageOf(pathname)
  const base = id.split(':')[0]
  const key = `${page}:${id}`
  useLayoutEffect(() => register(page, id), [page, id])
  // printing shows every section, then puts them back
  const [printing, setPrinting] = useState(false)
  useEffect(() => {
    const before = () => flushSync(() => setPrinting(true))
    const after = () => setPrinting(false)
    window.addEventListener('beforeprint', before); window.addEventListener('afterprint', after)
    return () => { window.removeEventListener('beforeprint', before); window.removeEventListener('afterprint', after) }
  }, [])
  const chosen = foldChoice(key) ?? foldChoice(`${page}:${base}`)
  const shut = !printing && (chosen ?? !(isFirst(page, id, PAGE_SECTIONS[page] ?? []) || (ALSO_OPEN[page] ?? []).includes(base)))
  useEffect(() => { if (need) choose(key, false) }, [key, need])
  const story = useStory()
  const storyStep = story.active && (STORY_SECTIONS[story.step] ?? []).includes(base) ? story.step : 0
  useEffect(() => { if (storyStep) choose(key, false) }, [key, storyStep])
  useEffect(() => { if (hash === `#${id}`) { choose(key, false); document.getElementById(`fold-${page}-${id}`)?.parentElement?.scrollIntoView() } }, [hash, key, page, id])
  const kids = Children.toArray(children)
  const at = kids.findIndex((c) => isValidElement(c) && c.type === 'header')
  const head = at >= 0 ? (kids[at] as ReactElement<{ children?: ReactNode }>) : null
  const body = kids.filter((_, i) => i !== at)
  const button = (
    <button key="fold" type="button" className="btn fold-toggle" aria-expanded={!shut} aria-controls={`fold-${page}-${id}`} onClick={() => choose(key, !shut)} data-testid={`fold-${id}`}
      title={shut ? 'Open this section' : 'Fold this section away'}><svg aria-hidden="true" width="18" height="18" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2.75" strokeLinecap="round" strokeLinejoin="round"><path d={shut ? 'M9 5l7 7-7 7' : 'M5 9l7 7 7-7'} /></svg><span className="sr-only"> {shut ? 'Open section' : 'Fold section'}</span></button>
  )
  // the whole header folds or opens the section, except on something in it that has its own job
  const onHeader = (e: MouseEvent<HTMLElement>) => {
    const at = e.target as Element
    if (!e.currentTarget.contains(at) || at.closest('a, button, input, select, textarea, label, summary, [role="tooltip"], [role="button"]')) return
    if (window.getSelection()?.toString()) return
    choose(key, !shut)
  }
  return (
    <section {...rest} id={domId} className={['card', 'foldcard', rest.className as string | undefined, shut ? 'folded' : null].filter(Boolean).join(' ')}>
      {head ? cloneElement(head as ReactElement<ComponentProps<'header'>>, { onClick: onHeader }, ...Children.toArray(head.props.children), shut && state ? <span key="state" className="badge b-neutral fold-state" data-testid={`state-${id}`}>{state}</span> : null, button) : null}
      <div id={`fold-${page}-${id}`} hidden={shut}>{body}</div>
    </section>
  )
}
