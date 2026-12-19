// Filters kept per screen for the session, so a person who leaves a screen and comes back finds them as they left them.
// They are cleared at sign-out (endSession), never saved on a server and never part of a pack.
const store = new Map<string, unknown>()
export const getScreenFilters = <T,>(screen: string, initial: T): T => (store.has(screen) ? (store.get(screen) as T) : initial)
export const setScreenFilters = <T,>(screen: string, value: T) => { store.set(screen, value) }
export const clearScreenFilters = () => { store.clear() }
