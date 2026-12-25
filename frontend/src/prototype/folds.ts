// What the person has opened or folded. Kept for the tab's session (not saved on a server) and forgotten at sign-out.
const KEY = 'proto.folds.v2'
const chosen = new Map<string, boolean>() // true: folded. Only what was chosen or what had to open; anything else takes the section's default
const listeners = new Set<() => void>()
let version = 0
const emit = () => { version += 1; listeners.forEach((l) => l()) }
try { for (const [k, v] of Object.entries(JSON.parse(sessionStorage.getItem(KEY) ?? '{}') as Record<string, boolean>)) chosen.set(k, v) } catch { /* private mode or bad value */ }
const save = () => { try { sessionStorage.setItem(KEY, JSON.stringify(Object.fromEntries(chosen))) } catch { /* private mode */ } }

export const subscribeFolds = (l: () => void) => { listeners.add(l); return () => { listeners.delete(l) } }
export const foldsVersion = () => version
export const foldChoice = (key: string) => chosen.get(key)
export const choose = (key: string, shut: boolean) => { if (chosen.get(key) === shut) return; chosen.set(key, shut); save(); emit() }
/** At sign-out: the next sign-in starts from each section's default. */
export function clearFolds() { chosen.clear(); try { sessionStorage.removeItem(KEY) } catch { /* private mode */ } emit() }

// ---- which sections a page is showing now, so that its first one can be told apart ----
const shown: { page: string; id: string }[] = []
export function register(page: string, id: string) {
  const entry = { page, id }
  shown.push(entry); emit()
  return () => { shown.splice(shown.indexOf(entry), 1); emit() }
}
/** True for the section that comes first, in the page's list, among those on screen. Several of one kind (one card per group): only the first of them. */
export function isFirst(page: string, id: string, order: string[]): boolean {
  const at = (x: string) => { const i = order.indexOf(x.split(':')[0]); return i < 0 ? order.length : i }
  let first: string | null = null
  for (const e of shown) if (e.page === page && (first === null || at(e.id) < at(first))) first = e.id
  return first === id
}
