import { useEffect, useRef, useState, type KeyboardEvent } from 'react'
import { crediblBadge } from '../data/credibl/store'
import { useLocation, useNavigate, useParams, useSearchParams } from 'react-router-dom'
import { useAuth } from '../auth/AuthContext'
import { ROLE_LABEL } from '../auth/roles'
import { SCREENS } from '../screens/registry'
import { EvidenceStrip } from './EvidenceStrip'
import { PageHead } from './ui'
import { usePilot } from '../prototype/pilot'
import { useSelection } from '../prototype/selection'
import {
  STAGES, STEPS, STEP_COUNT, clearStoryRecords, endStory, eventPath, pauseStory, recordsMade, resumeStory, rolesText, setMenuOpen, setMode, setStep, startStory, stepOf, useStory,
  type Basis, type EvidenceItem, type StoryMode as Mode, type StoryStep,
} from '../prototype/story'

// Story mode: a bar above the real screens (never a copy of them), a start dialog, a leave dialog, and a card for a step whose screen the role cannot open.
// It adds no data. Colours come from the theme tokens only; every status has a word and a shape as well as a colour.

const BASIS: Record<Basis, { cls: string; glyph: string }> = { Real: { cls: 'b-live', glyph: '◆' }, Representative: { cls: 'b-sim', glyph: '◇' }, Simulated: { cls: 'b-replay', glyph: '▲' } }
export const BasisChip = ({ basis }: { basis: Basis }) => <span className={`badge story-basis ${BASIS[basis].cls}`} data-basis={basis}><span aria-hidden="true">{BASIS[basis].glyph}</span> {basis === 'Real' ? crediblBadge('answers').replace(/ answers$/, '') : basis}</span>

/** The path a step opens: step 4 and 11 open the real form with the event already chosen (nothing is recorded by the link). */
const pathOf = (s: StoryStep) => (s.n === 4 || s.n === 11 ? eventPath() : s.path)

function useStoryControls() {
  const navigate = useNavigate()
  const { canView, user } = useAuth()
  const sel = useSelection()
  const goTo = (n: number) => {
    const step = stepOf(n)
    setStep(n)
    const inputs = step.inputs?.()
    if (inputs) sel.applyInputs(inputs)
    navigate(canView(step.screen) ? pathOf(step) : `/story/locked/${n}`)
    // every step change shows the whole bar, including the "Step N of 11" row: the page goes back to the top
    window.scrollTo(0, 0)
    requestAnimationFrame(() => window.scrollTo(0, 0))
  }
  const snapshot = () => ({ selected: sel.selected, requirement: sel.requirement, weights: sel.weights, scenario: sel.scenario, priceBasis: sel.priceBasis, dataBasis: sel.dataBasis })
  const start = (mode: Mode, at = 1) => { startStory(mode, snapshot()); goTo(at) }
  const leave = (restore: boolean, clear: boolean, inputs: ReturnType<typeof snapshot> | null) => {
    if (clear) clearStoryRecords(user.name)
    if (restore && inputs) sel.applyInputs(inputs)
    endStory()
  }
  return { goTo, start, leave, canView, user }
}

/** The page at /story (not in the menu, 25 Dec): the start dialog, Guided or Explore. /story?step=N starts at step N where the role may open it (otherwise the locked card). */
export function StoryStart() {
  const story = useStory()
  const c = useStoryControls()
  const navigate = useNavigate()
  const [params] = useSearchParams()
  const ref = useRef<HTMLDialogElement>(null)
  const resumable = !story.active && story.inputs != null
  const wanted = Number(params.get('step'))
  const direct = Number.isInteger(wanted) && wanted >= 1 && wanted <= STEP_COUNT
  const done = useRef(false)
  useEffect(() => {
    if (done.current) return
    done.current = true
    if (direct) { if (story.active || resumable) { resumeStory(); c.goTo(wanted) } else { c.start('guided', wanted) } }
    else ref.current?.showModal()
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [])
  const close = () => ref.current?.close()
  const cancel = () => { close(); navigate('/', { replace: true }) }
  return (
    <div className="page" data-testid="story-page">
      <dialog ref={ref} className="story-dialog" aria-labelledby="story-start-h" data-testid="story-start" onCancel={(e) => { e.preventDefault(); cancel() }}>
        <h2 id="story-start-h">Story mode</h2>
        <p>Eleven steps through the product, from the market to the mitigation, on the real screens. Nothing is written until you press a real button yourself. Stand-ins stay labelled as they are.</p>
        <div className="story-choices">
          <button type="button" className="btn primary story-btn" data-testid="story-start-guided" onClick={() => { close(); c.start('guided') }}>
            Guided<span className="small">A fixed path with Next and Back and a caption on each step.</span>
          </button>
          <button type="button" className="btn story-btn" data-testid="story-start-explore" onClick={() => { close(); c.start('explore') }}>
            Explore<span className="small">The same steps as a menu. Open any and change inputs freely.</span>
          </button>
          {(story.active || resumable) && (
            <button type="button" className="btn story-btn" data-testid="story-resume" onClick={() => { close(); resumeStory(); c.goTo(story.step) }}>
              {story.active ? 'Go to the current step' : `Resume at step ${story.step}`}<span className="small">{stepOf(story.step).title}.</span>
            </button>
          )}
        </div>
        <div className="row" style={{ justifyContent: 'flex-end', marginTop: 12 }}><button type="button" className="btn" onClick={cancel}>Cancel</button></div>
      </dialog>
    </div>
  )
}

function Evidence({ step }: { step: StoryStep }) {
  const items: EvidenceItem[] = step.evidence()
  const bases = [...new Set(items.map((i) => i.basis))]
  return (
    <div className="story-evidence" data-testid="story-evidence" role="group" aria-label="Evidence for this step">
      <div className="story-ev-head"><strong>Evidence</strong> {bases.map((b) => <BasisChip key={b} basis={b} />)}</div>
      <ul className="story-ev-list">
        {items.map((i) => (
          <li key={i.what} data-testid="story-ev-item">
            <BasisChip basis={i.basis} /> <strong>{i.what}.</strong>{' '}
            <span>Source: {i.source}</span> · <span>As of: {i.asOf}</span> · <span>Licence: {i.licence}</span>
            {i.note && <div className="muted small">{i.note}</div>}
          </li>
        ))}
      </ul>
      {step.products && <EvidenceStrip products={step.products} />}
    </div>
  )
}

/** The bar that stays above the real screen while a story is open. */
export function StoryBar() {
  const story = useStory()
  const c = useStoryControls()
  const { pathname } = useLocation()
  const navigate = useNavigate()
  const pilot = usePilot()
  const leaveRef = useRef<HTMLDialogElement>(null)
  const titleRef = useRef<HTMLHeadingElement>(null)
  const [msg, setMsg] = useState<string | null>(null)
  // the bar scrolls with the page (it is tall); a small dock keeps Back, Next and the step number in view once the bar has scrolled away
  const barRef = useRef<HTMLElement>(null)
  const [barSeen, setBarSeen] = useState(true)
  useEffect(() => {
    const el = barRef.current
    if (!el || typeof IntersectionObserver === 'undefined') return
    const io = new IntersectionObserver(([e]) => setBarSeen(e.isIntersecting), { threshold: 0.05 })
    io.observe(el)
    return () => io.disconnect()
  }, [story.active])
  const step = stepOf(story.step)
  const locked = !c.canView(step.screen)
  const guided = story.mode === 'guided'
  const made = recordsMade()
  const madeCount = made.events.length + made.notifications.length + made.actions.length + made.watches.length + made.watched.length
  useEffect(() => { setMsg(null) }, [story.step])
  // when a story starts, focus moves to its title, so a keyboard user is one Tab away from Back and Next (not behind the whole menu)
  const wasActive = useRef(story.active)
  useEffect(() => { if (story.active && !wasActive.current) titleRef.current?.focus(); wasActive.current = story.active }, [story.active])
  // the role can change while the story is on a step's screen: if the new role may not open it, show the step's card instead of an access-denied page
  const lockedHere = story.active && !c.canView(step.screen) && pathname === step.path
  useEffect(() => { if (lockedHere) navigate(`/story/locked/${step.n}`, { replace: true }) }, [lockedHere, step.n, navigate])
  if (!story.active) return null

  const onPath = locked ? pathname === `/story/locked/${step.n}` : pathname === step.path
  const needsEvent = step.n === 11 && !locked && pilot.events.length === 0
  const viewOnly = (step.n === 4 || step.n === 11) && !locked && !c.user.roles.some((r) => ['analyst', 'steward', 'manager', 'admin'].includes(r))
  const key = (e: KeyboardEvent<HTMLElement>) => {
    const t = e.target as HTMLElement
    if (['INPUT', 'SELECT', 'TEXTAREA'].includes(t.tagName)) return
    if (t.closest('dialog')) return // the dialogs handle their own keys (Escape closes them)
    if (e.key === 'Escape') { e.preventDefault(); leaveRef.current?.showModal(); return }
    if (guided && e.key === 'ArrowRight' && story.step < STEP_COUNT) { e.preventDefault(); c.goTo(story.step + 1) }
    if (guided && e.key === 'ArrowLeft' && story.step > 1) { e.preventDefault(); c.goTo(story.step - 1) }
    if (story.menuOpen && (e.key === 'ArrowDown' || e.key === 'ArrowUp') && t.closest('.story-menu')) {
      e.preventDefault()
      const btns = [...(t.closest('.story-menu')?.querySelectorAll<HTMLButtonElement>('button') ?? [])]
      const i = btns.indexOf(t as HTMLButtonElement)
      btns[(i + (e.key === 'ArrowDown' ? 1 : -1) + btns.length) % btns.length]?.focus()
    }
  }
  const closeLeave = () => leaveRef.current?.close()
  const finishable = guided && story.step === STEP_COUNT

  return (
    <>
    <section ref={barRef} className="story-bar" role="region" aria-label="Story mode" data-testid="story-bar" data-step={story.step} data-mode={story.mode} onKeyDown={key}>
      <div className="story-top">
        <div className="story-meta">
          <span className="story-stage" data-testid="story-stage">{step.stage}</span>
          <span data-testid="story-progress-text" className="story-count">Step {step.n} of {STEP_COUNT}</span>
          <span className="badge b-neutral">{guided ? 'Guided' : 'Explore'}</span>
          <div className="story-stages" aria-hidden="true">{STAGES.map((s) => <span key={s} className={s === step.stage ? 'on' : ''}>{s}</span>)}</div>
        </div>
        <div className="story-progress" role="progressbar" aria-label="Story progress" aria-valuemin={1} aria-valuemax={STEP_COUNT} aria-valuenow={step.n} aria-valuetext={`Step ${step.n} of ${STEP_COUNT}: ${step.title}`}>
          <span style={{ width: `${(step.n / STEP_COUNT) * 100}%` }} />
        </div>
        <h2 className="story-title" ref={titleRef} tabIndex={-1} data-testid="story-title">{step.n}. {step.title}</h2>
        <p className="story-caption" data-testid="story-caption">{step.caption}</p>
        <p className="sr-only" aria-live="polite" role="status">{`Step ${step.n} of ${STEP_COUNT}: ${step.title}`}</p>
      </div>

      {locked && <div className="story-note" role="note" data-testid="story-locked-note">Your role ({c.user.roles.map((r) => ROLE_LABEL[r]).join(', ')}) cannot open this screen. It is open to: {rolesText(step)}.</div>}
      {viewOnly && <div className="story-note" role="note">Your role can view this screen but not run an event or change an action, so you can read it here but not press Run.</div>}
      {needsEvent && <div className="story-note" role="alert" data-testid="story-needs-event">No simulated event has been run yet. Run step 4 first: the mitigation is attached to that event. <button type="button" className="btn" onClick={() => c.goTo(4)}>Go to step 4</button></div>}
      {!onPath && !locked && <div className="story-note" role="note">You have moved away from this step’s screen. <button type="button" className="btn" onClick={() => c.goTo(step.n)}>Back to the screen for step {step.n}</button></div>}
      {msg && <div className="story-note" role="status" data-testid="story-msg">{msg}</div>}

      <Evidence step={step} />

      <div className="story-controls">
        {guided ? (
          <>
            <button type="button" className="btn story-btn-sm" data-testid="story-back" disabled={story.step === 1} onClick={() => c.goTo(story.step - 1)}>‹ Back</button>
            {finishable
              ? <button type="button" className="btn primary story-btn-sm" data-testid="story-finish" onClick={() => leaveRef.current?.showModal()}>Finish</button>
              : <button type="button" className="btn primary story-btn-sm" data-testid="story-next" onClick={() => c.goTo(story.step + 1)}>Next ›</button>}
          </>
        ) : (
          <button type="button" className="btn story-btn-sm" data-testid="story-steps-toggle" aria-expanded={story.menuOpen} aria-controls="story-steps" onClick={() => setMenuOpen(!story.menuOpen)}>{story.menuOpen ? 'Hide the steps' : 'All 11 steps'}</button>
        )}
        <span className="spacer" />
        <button type="button" className="btn story-btn-sm" data-testid="story-switch" onClick={() => setMode(guided ? 'explore' : 'guided')}>{guided ? 'Switch to Explore' : 'Switch to Guided'}</button>
        <button type="button" className="btn story-btn-sm" data-testid="story-clear" disabled={madeCount === 0} title="Removes only the records this story created: simulated events, re-scores, notifications, actions and watches. Audit entries stay."
          onClick={() => { const n = clearStoryRecords(c.user.name); setMsg(`Removed ${n} record${n === 1 ? '' : 's'} this story created. The audit log keeps its entries.`) }}>Clear this story’s records{madeCount > 0 ? ` (${madeCount})` : ''}</button>
        <button type="button" className="btn story-btn-sm" data-testid="story-leave" onClick={() => leaveRef.current?.showModal()}>Leave story</button>
      </div>

      {story.menuOpen && (
        <ol className="story-menu" id="story-steps" data-testid="story-menu-list" aria-label="The eleven steps">
          {STEPS.map((s) => {
            const lock = !c.canView(s.screen)
            return (
              <li key={s.n}>
                <button type="button" className={s.n === story.step ? 'cur' : ''} aria-current={s.n === story.step ? 'step' : undefined} data-testid={`story-step-${s.n}`} onClick={() => c.goTo(s.n)}>
                  <span className="story-n">{s.n}</span> <span className="story-st">{s.stage}</span> {s.title}{lock && <span className="badge b-neutral">Your role cannot open it</span>}
                </button>
              </li>
            )
          })}
        </ol>
      )}

      <dialog ref={leaveRef} className="story-dialog" aria-labelledby="story-leave-h" data-testid="story-leave-dialog">
        <h2 id="story-leave-h">{finishable ? 'Finish the story' : 'Leave the story'}</h2>
        <p>{madeCount > 0 ? `This story created ${madeCount} record${madeCount === 1 ? '' : 's'} in this browser (simulated events, re-scores, notifications, actions or watches).` : 'This story has created no records.'} Choose what to keep.</p>
        <div className="story-choices">
          <button type="button" className="btn story-btn" data-testid="story-leave-keep" onClick={() => { closeLeave(); c.leave(false, false, null) }}>Leave and keep everything<span className="small">The inputs and any records stay as they are.</span></button>
          <button type="button" className="btn story-btn" data-testid="story-leave-restore" onClick={() => { closeLeave(); c.leave(true, false, story.inputs) }}>Leave and put my earlier inputs back<span className="small">The selection, requirement, weights and scenario you had before the story. Records stay.</span></button>
          <button type="button" className="btn story-btn" data-testid="story-leave-clear" onClick={() => { closeLeave(); c.leave(true, true, story.inputs) }}>Leave, put my inputs back and clear this story’s records<span className="small">Removes only what this story created. Audit entries stay.</span></button>
          <button type="button" className="btn story-btn" data-testid="story-leave-pause" onClick={() => { closeLeave(); pauseStory() }}>Close the bar and resume later<span className="small">Nothing changes. “Resume story” is in the menu.</span></button>
        </div>
        <div className="row" style={{ justifyContent: 'flex-end', marginTop: 12 }}><button type="button" className="btn" onClick={closeLeave}>Stay in the story</button></div>
      </dialog>
    </section>
    {!barSeen && (
      <div className="story-dock" role="group" aria-label="Story controls" data-testid="story-dock">
        <span className="story-count">Step {step.n} of {STEP_COUNT}: {step.title}</span>
        {guided
          ? <>
              <button type="button" className="btn story-btn-sm" data-testid="story-dock-back" disabled={story.step === 1} onClick={() => c.goTo(story.step - 1)}>‹ Back</button>
              <button type="button" className="btn primary story-btn-sm" data-testid="story-dock-next" disabled={story.step === STEP_COUNT} onClick={() => c.goTo(story.step + 1)}>Next ›</button>
            </>
          : <button type="button" className="btn story-btn-sm" onClick={() => { setMenuOpen(true); barRef.current?.scrollIntoView({ block: 'start' }) }}>All steps</button>}
        <button type="button" className="btn story-btn-sm" onClick={() => barRef.current?.scrollIntoView({ block: 'start' })}>Show the story</button>
      </div>
    )}
    </>
  )
}

/** The page a step shows when the role cannot open its screen: the caption and the evidence are in the bar above. */
export function StoryLocked() {
  const { n } = useParams()
  const { user, canView } = useAuth()
  const navigate = useNavigate()
  const step = STEPS[Number(n) - 1]
  const screen = step && SCREENS.find((s) => s.id === step.screen)
  const nowOpen = !!step && canView(step.screen)
  // the person (and so the role) can change while this card is showing: check again, and go to the screen if the new role may open it
  useEffect(() => { if (nowOpen) { navigate(pathOf(step), { replace: true }); window.scrollTo(0, 0) } }, [nowOpen, step, navigate])
  if (nowOpen) return null
  if (!step || !screen) return <div className="page"><PageHead title="Story mode">There is no such step.</PageHead></div>
  return (
    <div className="page" data-testid="story-locked">
      <PageHead title={`${screen.label}: not open to your role`}>
        Step {step.n} of the story shows this screen. Your role ({user.roles.map((r) => ROLE_LABEL[r]).join(', ')}) cannot open it, so the caption and the evidence above are all you see for this step. Continue with Next.
      </PageHead>
      <div className="card"><p style={{ margin: 0 }}>The {screen.label} screen is open to: {rolesText(step)}.</p></div>
    </div>
  )
}
