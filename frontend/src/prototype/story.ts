import { useSyncExternalStore } from 'react'
import { SCREEN_VIEW, ROLE_LABEL, type Role, type ScreenId } from '../auth/roles'
import { DEFAULT_REQUIREMENT, DEFAULT_SCENARIO, DEFAULT_WEIGHTS, SANCTIONS_UNAVAILABLE_NOTE, STAND_IN_NOTE, SUPPLIERS, type DataBasis, type Dim, type PriceBasis, type Requirement, type Scenario } from './data'
import { SRC } from './market'
import { buildGraph } from './netgraph'
import { NETWORK_LABEL } from './network'
import { SIM_SOURCE, pilotState, setPilotState } from './pilot'
import { unwatch, watchedIds } from './watch'
import { datasetRow } from '../data/credibl/versions'

// Story mode: eleven steps over the real screens, in a Guided path or an Explore menu. It adds no data and writes nothing by itself. It only
// (1) remembers where the person is, (2) sets the browser-only inputs a step needs (the selection, requirement, weights and scenario), and
// (3) lists the source, as-of date, licence and basis of what the step's screen shows, read from the same records the screen reads.
// Kept in this browser (localStorage), never sent anywhere.

export type Basis = 'Real' | 'Representative' | 'Simulated'
export type Stage = 'Map' | 'Sense' | 'Decide' | 'Act'
export type StoryMode = 'guided' | 'explore'

/** One line of an evidence strip. A field with no value says so in words: it is never left blank. */
export interface EvidenceItem { what: string; basis: Basis; source: string; asOf: string; licence: string; note?: string; product?: string }

export interface StoryInputs { selected: string[]; requirement: Requirement; weights: Record<Dim, number>; scenario: Scenario; priceBasis: PriceBasis; dataBasis: DataBasis }
export interface StoryStep {
  n: number; stage: Stage; title: string; caption: string
  screen: ScreenId; path: string
  /** Browser-only inputs this step sets when it is opened (undefined: leave the person's inputs as they are). */
  inputs?: () => Partial<StoryInputs>
  /** The Datasets (Credibl versions) the screen's figures rest on, shown through the existing evidence strip. */
  products?: string[]
  evidence: () => EvidenceItem[]
}

const NONE = 'Not applicable'
const INVENTED = 'None: invented for the prototype, not source data'
const DEFAULT_SELECTION = ['A', 'B', 'C', 'D', 'E', 'F']
const defaultInputs = (): Partial<StoryInputs> => ({ selected: DEFAULT_SELECTION, requirement: DEFAULT_REQUIREMENT, weights: DEFAULT_WEIGHTS, scenario: DEFAULT_SCENARIO, priceBasis: 'client', dataBasis: 'demonstration' })
const published = (p: string) => datasetRow(p)?.publishedOn ?? 'Not supplied'
const src = (what: string, k: 'supply' | 'trade' | 'price' | 'risk', note?: string): EvidenceItem => ({ what, basis: 'Real', source: SRC[k].source, asOf: SRC[k].asOf, licence: SRC[k].licence, note, product: SRC[k].product })

// the event the story prefills: a supplier that is in the saved comparison, so the re-score has a decision to land on
export const STORY_EVENT = { supplier: 'B', severity: 50, months: 6 }
export const eventPath = () => `/risk-event?supplier=${STORY_EVENT.supplier}&severity=${STORY_EVENT.severity}&months=${STORY_EVENT.months}`

export const STEPS: StoryStep[] = [
  { n: 1, stage: 'Map', title: 'The tungsten market today', screen: 'MS11', path: '/market', products: ['C-02', 'C-03', 'C-04', 'C-07'],
    caption: 'Where tungsten comes from, who trades it, what it costs and how risky each country is. All of it is the data supplier’s own sample data.',
    evidence: () => [src('Supply and reserves', 'supply'), src('Trade flows', 'trade'), src('Price trend', 'price', 'A proxy for the price, not a benchmark.'), src('Country risk', 'risk')] },
  { n: 2, stage: 'Map', title: 'Who could supply us', screen: 'MS12', path: '/suppliers', inputs: () => ({ selected: DEFAULT_SELECTION }),
    caption: 'The twenty candidate suppliers, each with a rating that is indicative. Pick any to compare. The supplier records and their metrics are invented.',
    evidence: () => [
      { what: 'Supplier records, metrics and quotes', basis: 'Representative', source: 'Invented candidate list, shaped like the client’s and the data supplier’s inputs', asOf: '2026-11-20 (quote date)', licence: INVENTED },
      { what: 'Sanctions screening', basis: 'Representative', source: 'Stand-in: the sanctions product is not used in this score', asOf: NONE, licence: INVENTED, note: SANCTIONS_UNAVAILABLE_NOTE },
      { what: 'Registry link', basis: 'Real', source: 'A candidate links to the registry only on a genuine name and country match', asOf: published('C-05'), licence: 'As the registry sample states', note: 'None of the candidates matches today, so none is linked.' },
    ] },
  { n: 3, stage: 'Map', title: 'How they connect', screen: 'MS20', path: '/network', products: ['C-05', 'C-03'],
    caption: 'Real registry sites and owners next to representative links. A line says on its face which it is, and where it comes from.',
    evidence: () => {
      const g = buildGraph(); const site = g.nodes.find((n) => n.kind === 'site'); const own = g.nodes.find((n) => n.kind === 'owner'); const cor = g.links.find((l) => l.kind === 'corridor')
      return [
        { what: 'Producer sites and owners', basis: 'Real', source: site?.source ?? 'Not supplied', asOf: site?.asOf ?? 'Not supplied', licence: site?.licence ?? 'Not supplied',
          note: `Names are shown exactly as on the Supply network screen, which applies no mask today. This step opens that screen, so if a mask is added there (licence to show owner names in demos not confirmed) this step follows it. Owner record: ${own?.licence ?? 'Not supplied'}.` },
        { what: 'Supplier, plant and product links', basis: 'Representative', source: `${NETWORK_LABEL}`, asOf: '2026-11-20', licence: 'Representative: invented for the pilot, no licence applies' },
        { what: 'Trade corridors', basis: 'Real', source: cor?.source ?? 'Not supplied', asOf: cor?.asOf ?? 'Not supplied', licence: cor?.licence ?? 'Not supplied', note: 'Derived from the trade sample, labelled Derived on the line.' },
      ]
    } },
  { n: 4, stage: 'Sense', title: 'A simulated event hits a supplier', screen: 'MS21', path: '/risk-event',
    caption: 'Choose a supplier, a severity and a duration, then press Run. The plants and products it feeds show their exposure. It is a test, not an incident.',
    evidence: () => [
      { what: 'The event', basis: 'Simulated', source: SIM_SOURCE, asOf: 'The moment you press Run', licence: 'None: simulated, not source data', note: 'Recorded in this browser only, marked Simulated on every screen, alert, pack and export.' },
      { what: 'Plants, products and contract volumes', basis: 'Representative', source: NETWORK_LABEL, asOf: '2026-11-20', licence: 'Representative: invented for the pilot, no licence applies' },
    ] },
  { n: 5, stage: 'Sense', title: 'Who is told, and the entitlement check', screen: 'MS19', path: '/watchlist',
    caption: 'When an event changes a saved decision, the owner of that decision is told, and so is anyone already watching the supplier. Entitlement is checked again at the moment of delivery.',
    evidence: () => [
      { what: 'Notifications', basis: 'Simulated', source: `${SIM_SOURCE}: one notification per recipient and event`, asOf: 'The moment the event was recorded', licence: 'None: simulated, not source data',
        note: 'The person told is the owner of the original decision. A watcher added after the event is recorded is not told. In-app only in the pilot.' },
      { what: 'Entitlement check', basis: 'Representative', source: 'The access records in this prototype (role, customer, commodity scope, account state)', asOf: 'Checked at delivery, as shown on each row', licence: INVENTED },
    ] },
  { n: 6, stage: 'Decide', title: 'What we need to buy', screen: 'MS01', path: '/requirement', inputs: () => ({ requirement: DEFAULT_REQUIREMENT, selected: DEFAULT_SELECTION }),
    caption: 'The product form, grade, volume and timeframe. The table below follows what you choose: who offers it, who is qualified and whose capacity is enough.',
    evidence: () => [
      { what: 'Supplier offers, capacity and qualification', basis: 'Representative', source: 'Invented per product form (capacity in tonnes APT-equivalent a year)', asOf: NONE, licence: INVENTED },
      { what: 'Reference price', basis: 'Representative', source: DEFAULT_REQUIREMENT.referencePrice?.source ?? 'Not supplied', asOf: DEFAULT_REQUIREMENT.referencePrice?.asOf ?? 'Not supplied', licence: 'Client data (a representative sample): shown to the owning client only' },
    ] },
  { n: 7, stage: 'Decide', title: 'What the suppliers quote', screen: 'MS02', path: '/data',
    caption: 'The client’s quotes, loaded from a file and checked row by row. A quote that lacks freight or tariff is shown as incomplete, never as zero.',
    evidence: () => [
      { what: 'Quotes', basis: 'Representative', source: 'The sample quote file, shaped like the client’s template', asOf: '2026-11-20 (quote date)', licence: 'Client data (a representative sample): shown to the owning client only' },
      { what: 'Data freshness', basis: 'Real', source: 'Data versions of the data supplier’s products, below', asOf: published('C-07'), licence: 'As each source states' },
    ], products: ['C-02', 'C-05', 'C-07'] },
  { n: 8, stage: 'Decide', title: 'How they rank, and which are not scored', screen: 'MS03', path: '/comparison', inputs: defaultInputs, products: ['C-02', 'C-05', 'C-07'],
    caption: 'Every selected supplier is in one list. Ranked ones come first; the others sit at the bottom, not scored, with the reason and what is missing. A sanctions flag shows beside the name and does not remove anyone. Add a seventh and read the line under the chips.',
    evidence: () => [
      { what: 'Scores and landed cost', basis: 'Representative', source: 'Scoring rules in force on the invented supplier records and quotes', asOf: '2026-11-20 (quote date)', licence: INVENTED, note: STAND_IN_NOTE },
      { what: 'Price reference', basis: 'Representative', source: DEFAULT_REQUIREMENT.referencePrice?.source ?? 'Not supplied', asOf: DEFAULT_REQUIREMENT.referencePrice?.asOf ?? 'Not supplied', licence: 'Client data (a representative sample)' },
    ] },
  { n: 9, stage: 'Decide', title: 'Does the answer survive?', screen: 'MS05', path: '/stress', inputs: () => ({ selected: DEFAULT_SELECTION, scenario: DEFAULT_SCENARIO, weights: DEFAULT_WEIGHTS }),
    caption: 'Re-rank the same suppliers if China tightens export licences, and see who moves. The scenario is a test, not a forecast.',
    evidence: () => [
      { what: 'The scenario', basis: 'Simulated', source: 'China export-licence tightening, on the data supplier’s scenario template', asOf: 'Worked out when the page opens', licence: 'None: simulated, not source data' },
      { what: 'Each supplier’s dependence on China', basis: 'Representative', source: 'Invented dependence values per supplier', asOf: NONE, licence: INVENTED },
    ] },
  { n: 10, stage: 'Decide', title: 'The recommendation and the decision pack', screen: 'MS06', path: '/decision', products: ['C-02', 'C-05', 'C-07'],
    caption: 'Record the recommendation and the reason, have a second person review it, then issue a versioned pack. Nothing is written until you do it yourself.',
    evidence: () => [
      { what: 'The pack', basis: 'Representative', source: 'The comparison on this page’s data, with the data versions it was built on', asOf: 'The moment the pack is issued', licence: 'Items whose licence is not confirmed are withheld from the issued pack',
        note: 'The review is by the delivery team’s second person. Formal client approval is Phase 2 and is not implied by anything on this screen.' },
    ] },
  { n: 11, stage: 'Act', title: 'The mitigation, to closure', screen: 'MS21', path: '/risk-event',
    caption: 'Give each affected plant an action with an owner and a due date. An action closes only with a note of the evidence. It is attached to the event from step 4.',
    evidence: () => [
      { what: 'The event and its actions', basis: 'Simulated', source: SIM_SOURCE, asOf: 'As recorded on each action', licence: 'None: simulated, not source data', note: 'Actions are recorded in this browser and marked simulated. Closing needs evidence. The audit entries stay when a story’s records are cleared.' },
    ] },
]
export const STEP_COUNT = STEPS.length
export const STAGES: Stage[] = ['Map', 'Sense', 'Decide', 'Act']

/** The roles that may open a step's screen, for the "your role cannot open this screen" card. */
export const rolesFor = (step: StoryStep): Role[] => SCREEN_VIEW[step.screen]
export const rolesText = (step: StoryStep) => rolesFor(step).map((r) => ROLE_LABEL[r]).join(', ')

// ---- state: the position, kept in this browser ----
interface PilotIds { events: string[]; impacts: string[]; scoreRuns: string[]; notifications: string[]; actions: string[]; watches: string[]; changes: string[] }
export interface StoryState {
  v: 1; active: boolean; mode: StoryMode; step: number; startedAt: string | null
  /** The inputs as they were when the story began, to put back on leaving. */
  inputs: StoryInputs | null
  /** The records that existed when the story began: what is not in it was made during the run. */
  before: PilotIds | null; watchedBefore: string[]
  menuOpen: boolean
}
const KEY = 'proto.story.v1'
const EMPTY: StoryState = { v: 1, active: false, mode: 'guided', step: 1, startedAt: null, inputs: null, before: null, watchedBefore: [], menuOpen: false }
const load = (): StoryState => {
  try { const v = JSON.parse(localStorage.getItem(KEY) ?? 'null'); if (v && v.v === 1 && Number.isInteger(v.step) && v.step >= 1 && v.step <= STEP_COUNT) return { ...EMPTY, ...v } } catch { /* none */ }
  return EMPTY
}
let state = load()
const listeners = new Set<() => void>()
const emit = (next: StoryState) => { state = next; try { localStorage.setItem(KEY, JSON.stringify(state)) } catch { /* ignore */ } listeners.forEach((l) => l()) }
const subscribe = (l: () => void) => { listeners.add(l); return () => { listeners.delete(l) } }
export const useStory = () => useSyncExternalStore(subscribe, () => state)
export const storyState = () => state

const pilotIds = (): PilotIds => {
  const p = pilotState()
  return {
    events: p.events.map((e) => `${e.event_id}|${e.version}`), impacts: p.impacts.map((i) => i.impact_id), scoreRuns: p.scoreRuns.map((r) => r.score_run_id),
    notifications: p.notifications.map((n) => n.notification_id), actions: p.actions.map((a) => a.action_id), watches: p.watches.map((w) => w.watch_id), changes: p.changes.map((c) => `${c.event_id}|${c.version}`),
  }
}

export function startStory(mode: StoryMode, inputs: StoryInputs) {
  // starting again while a run is open keeps the first snapshot: leaving puts back what the person had before the story, not what an earlier step set
  const keep = state.active && state.inputs
  emit({ ...EMPTY, v: 1, active: true, mode, step: keep ? state.step : 1, startedAt: keep ? state.startedAt : new Date().toISOString(), inputs: keep ? state.inputs : inputs, before: keep ? state.before : pilotIds(), watchedBefore: keep ? state.watchedBefore : watchedIds(), menuOpen: mode === 'explore' })
}
export const restartStory = (mode: StoryMode, inputs: StoryInputs) => { emit({ ...state, active: false }); startStory(mode, inputs) }
export const setStep = (n: number) => emit({ ...state, step: Math.min(STEP_COUNT, Math.max(1, n)) })
export const setMode = (mode: StoryMode) => emit({ ...state, mode, menuOpen: mode === 'explore' })
export const setMenuOpen = (open: boolean) => emit({ ...state, menuOpen: open })
/** Leave the story. The position is forgotten; whether the inputs are put back is the caller's choice (see restoreInputs). */
export const endStory = () => emit({ ...EMPTY })
/** The pause: the story stays resumable but its bar is closed. */
export const pauseStory = () => emit({ ...state, active: false })
export const resumeStory = () => emit({ ...state, active: true })

/** Records the run created: made since the story began. */
export function recordsMade() {
  const before = state.before; const now = pilotIds(); const w = watchedIds()
  const added = (a: string[], b: string[] | undefined) => a.filter((x) => !(b ?? []).includes(x))
  return {
    events: added(now.events, before?.events), notifications: added(now.notifications, before?.notifications), actions: added(now.actions, before?.actions),
    watches: added(now.watches, before?.watches), watched: w.filter((id) => !state.watchedBefore.includes(id)),
  }
}
/** Remove only the records made since the story began (the simulated events with their impacts, re-scores, notifications and actions; watches). Audit entries stay. */
export function clearStoryRecords(by: string): number {
  const before = state.before
  if (!before) return 0
  const made = recordsMade()
  const n = made.events.length + made.notifications.length + made.actions.length + made.watches.length + made.watched.length
  const newEvents = new Set(made.events)
  const keyOf = (e: { event_id: string; version?: number; event_version?: number }) => `${e.event_id}|${e.version ?? e.event_version}`
  setPilotState((s) => ({
    ...s,
    events: s.events.filter((e) => !newEvents.has(keyOf(e))),
    impacts: s.impacts.filter((i) => before.impacts.includes(i.impact_id) || !newEvents.has(keyOf({ event_id: i.event_id, event_version: i.event_version }))),
    scoreRuns: s.scoreRuns.filter((r) => before.scoreRuns.includes(r.score_run_id) || !newEvents.has(keyOf({ event_id: r.event_id, event_version: r.event_version }))),
    notifications: s.notifications.filter((x) => before.notifications.includes(x.notification_id)),
    actions: s.actions.filter((a) => before.actions.includes(a.action_id)),
    watches: s.watches.filter((w) => before.watches.includes(w.watch_id)),
  }))
  for (const id of made.watched) unwatch(id, by)
  return n
}

export const stepOf = (n: number) => STEPS[n - 1]
export const knownSupplier = (id: string) => SUPPLIERS.some((s) => s.id === id)
