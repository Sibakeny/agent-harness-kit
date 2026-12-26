// What the factory pages share: the stepper that says where a request or a unit
// is, the state badges, the cost line, the box that waits for the factory to
// take an action, and the small helpers that turn the backend's names and
// times into words.

import { Btn } from '@kirocrew/app-sdk/ui'
import { Children, Fragment, useCallback, useEffect, useRef, useState, type ReactNode, type RefObject } from 'react'
import { failure } from '../api'
import { QA_STATES, REQUEST_STATES, UNIT_STATES, type Action, type Cost, type Current, type FactoryStatus, type Outcome, type QaRun, type Request, type RequestState, type Settings, type Stage, type StageRun, type Unit, type UnitState } from '../factoryTypes'
import { Dock } from '../Screen'
import { credits, dollars, when, type Words } from '../words'
import type { FactoryClient } from './api'
import { marked } from './marked'
import { nameOf, README_UNASKED, type FactoryWords } from './words'

/** How often the pages read again: looser than the live picture's two seconds, since the factory moves in rounds of sixty. */
export const EVERY_MS = 5000
/** How often the number beside the factory in the nav is read, from every view of the page. */
export const COUNT_MS = 30_000

export type Tone = 'ok' | 'warn' | 'aim' | 'muted' | 'unknown' | 'plain'

/** The stages of a request in the order they happen; stopped and cancelled are drawn on this path at the place they left. */
export const REQUEST_PATH: readonly RequestState[] = ['received', 'intake', 'planning', 'plan_check', 'awaiting_approval', 'building', 'done']
/** The stages of a unit in order; `fixing` is drawn at the step it goes back to, `failed` where it stopped. */
export const UNIT_PATH: readonly UnitState[] = ['queued', 'designing', 'implementing', 'verifying', 'preparing_pr', 'awaiting_ci', 'reviewing', 'merging', 'merged']

/** The state a request is in after each event that moves it (docs/factory.md, the transitions of a request). */
const REACHED: Record<string, RequestState> = { intake_started: 'intake', intake_done: 'planning', plan_done: 'plan_check', plan_check_ready: 'awaiting_approval', plan_check_not_ready: 'planning', approved: 'building' }
/** Where a unit was when a stop of this name came: `resume_to` says where it goes back to, which is an earlier step. */
const STOPPED_AT: Record<string, UnitState> = {
  ci_red_repeatedly: 'awaiting_ci',
  review_not_ready_twice: 'reviewing',
  verify_failed_repeatedly: 'verifying',
  merge_failed_repeatedly: 'merging',
  ci_red: 'awaiting_ci',
  review_not_ready: 'reviewing',
  verify_failed: 'verifying',
  merge_failed: 'merging',
}

/** Which role runs each stage when none is running yet (docs/factory.md, the roles table). */
export const STAGE_ROLE: Record<Stage, string> = {
  intake: 'ahk-product',
  design_plan: 'ahk-architect',
  split: 'ahk-delivery',
  plan_check_product: 'ahk-product-lead',
  plan_check_architecture: 'ahk-architecture-reviewer',
  design: 'ahk-design',
  implement: 'ahk-developer',
  fix: 'ahk-developer',
  verify: 'ahk-quality',
  security: 'ahk-devsecops',
  prepare_pr: 'ahk-pipeline-deploy',
  review: 'ahk-architecture-reviewer',
  qa_function: 'ahk-quality',
  qa_security: 'ahk-devsecops',
  qa_release: 'ahk-pipeline-deploy',
  qa_experience: 'ahk-design',
  qa_acceptance: 'ahk-product-lead',
}

export function requestTone(state: string): Tone {
  if (!(REQUEST_STATES as readonly string[]).includes(state)) return 'unknown'
  if (state === 'needs_attention') return 'warn'
  if (state === 'awaiting_approval') return 'aim'
  if (state === 'done') return 'ok'
  if (state === 'cancelled' || state === 'received') return 'muted'
  return 'plain'
}

/** The tone of a QA run's state (docs/factory.md, section 17.4): stopped in the danger colour, reported in the ok one. */
export function qaTone(state: string): Tone {
  if (!(QA_STATES as readonly string[]).includes(state)) return 'unknown'
  if (state === 'needs_attention') return 'warn'
  if (state === 'reported') return 'ok'
  if (state === 'cancelled' || state === 'received') return 'muted'
  return 'plain'
}

export function unitTone(state: string): Tone {
  if (!(UNIT_STATES as readonly string[]).includes(state)) return 'unknown'
  if (state === 'failed') return 'warn'
  if (state === 'merged') return 'ok'
  if (state === 'queued') return 'muted'
  return 'plain'
}

/** A state as a small badge: its word, or its own name in a dashed badge when the table lacks it. */
export function StateBadge({ name, table, tone, testId }: { name: string; table: Record<string, string>; tone: Tone; testId?: string }) {
  return (
    <span className="ahk-f-state" data-tone={tone} data-state={name} data-testid={testId}>
      {nameOf(table, name)}
    </span>
  )
}

interface StepsProps {
  path: readonly string[]
  names: Record<string, string>
  /** The step the thing is at, or -1 for one off the path. */
  at: number
  /** Drawn in the danger colour at `at`: a stop. */
  failed?: boolean
  /** Drawn in the muted colour at `at`: cancelled, or a step this page does not know. */
  off?: boolean
  /** A role is at work on it: only then does the current step pulse. */
  moving?: boolean
  /** Nothing has begun yet: the current step is drawn empty, like the ones to come. */
  idle?: boolean
  size?: 'small' | 'large'
  /** For a screen reader: what the row of dots is. */
  label: string
  /** The words that say "step n of m" and the stop. */
  words: FactoryWords
  /** The name of the step at `at` when it is not the path's own: `fixing` is drawn on `implementing`. */
  atName?: string
  showNames?: boolean
  testId?: string
}

/** A row of dots, one per stage, the ones passed filled and the current one marked. The whole row is one sentence to a screen reader. */
export function Steps({ path, names, at, failed, off, moving, idle, size = 'small', label, words, atName, showNames, testId }: StepsProps) {
  const nameAt = (index: number) => (index === at && atName) || nameOf(names, path[index])
  const said = at < 0 ? label : `${label}: ${failed ? words.steps.stoppedAt(nameAt(at)) : off ? words.steps.cancelledAt(nameAt(at)) : words.steps.stepOf(at + 1, path.length, nameAt(at))}`
  return (
    <ol className="ahk-f-steps" data-size={size} aria-label={said} data-testid={testId}>
      {path.map((step, index) => {
        const current = index === at
        // The last step reached is the end: filled like the ones before it, with no pulse.
        const ended = current && index === path.length - 1 && !failed && !off
        const plain = current && !failed && !off && !ended
        return (
          <li key={step} data-done={index < at || ended || undefined} data-current={plain ? 'true' : undefined} data-moving={(plain && moving) || undefined} data-idle={(plain && idle) || undefined} data-failed={current && failed ? 'true' : undefined} data-off={current && off ? 'true' : undefined} aria-current={current ? 'step' : undefined} title={nameAt(index)}>
            <span className="ahk-f-step" aria-hidden="true" />
            {showNames ? <span className="ahk-f-stepname" aria-hidden="true">{nameAt(index)}</span> : null}
          </li>
        )
      })}
    </ol>
  )
}

/** The state a cancelled request was in, read back from its events. */
function placeLeft(request: Request): RequestState {
  let place: RequestState = 'received'
  for (const { kind } of request.events) {
    // A changed text starts intake over, until the approval freezes it.
    if (kind === 'input_changed') place = place === 'received' || place === 'building' ? place : 'intake'
    else if (Object.hasOwn(REACHED, kind)) place = REACHED[kind]
  }
  return place
}

/** Where a request is on its path. Stopped: at the state it stopped in, in red. Cancelled: at the state its events say it was in, muted. */
export function RequestSteps({ request, words, size, showNames, testId }: { request: Request; words: FactoryWords; size?: 'small' | 'large'; showNames?: boolean; testId?: string }) {
  const { state, attention } = request
  const stopped = state === 'needs_attention'
  const cancelled = state === 'cancelled'
  // A plan that failed its check goes back to planning, but the check is where it stopped.
  // A request's attention names a request state to go back to (a QA run's names a QA state, on its own page).
  const place = cancelled ? placeLeft(request) : !stopped ? state : attention?.reason === 'plan_not_ready_twice' ? 'plan_check' : ((attention?.resume_to ?? request.resume_to ?? 'building') as RequestState)
  const at = REQUEST_PATH.indexOf(place)
  // A state this page does not know is drawn as a muted dot on no step, and named in the badge beside it.
  return <Steps path={REQUEST_PATH} names={words.requestState} at={at} failed={stopped} off={cancelled || at < 0} moving={request.runs.some(isRunning)} size={size} label={words.steps.label} words={words} showNames={showNames} testId={testId} />
}

/** The state a failed unit was in: from the reason of the stop, else its last event that is a stop, else where it goes back to. */
function placeFailed(unit: Unit, request: Request): UnitState {
  const { attention, events } = request
  if (attention?.unit_id === unit.spec.id && Object.hasOwn(STOPPED_AT, attention.reason)) return STOPPED_AT[attention.reason]
  // Any other reason stopped the stage the unit goes back to; without a reason (the request was cancelled since) the events say.
  if (attention?.unit_id !== unit.spec.id) {
    const last = events.filter((one) => one.unit_id === unit.spec.id && Object.hasOwn(STOPPED_AT, one.kind)).at(-1)
    if (last) return STOPPED_AT[last.kind]
  }
  return unit.resume_to ?? (unit.pr ? 'awaiting_ci' : 'implementing')
}

/** Where a unit is. `fixing` is drawn at the step it goes back to (implementing), named as fixing. Only a unit with a screen has the screen design step. */
export function UnitSteps({ unit, request, words, size, showNames, testId }: { unit: Unit; request: Request; words: FactoryWords; size?: 'small' | 'large'; showNames?: boolean; testId?: string }) {
  const failed = unit.state === 'failed'
  const place = failed ? placeFailed(unit, request) : unit.state
  const path = unit.spec.kind === 'ui' || place === 'designing' ? UNIT_PATH : UNIT_PATH.filter((step) => step !== 'designing')
  const at = path.indexOf(place === 'fixing' ? 'implementing' : place)
  return <Steps path={path} names={words.unitState} at={at} failed={failed} off={at < 0} moving={request.runs.some((run) => isRunning(run) && run.unit_id === unit.spec.id)} idle={place === 'queued'} size={size} label={`${unit.spec.id} ${words.steps.label}`} words={words} atName={place === 'fixing' ? words.unitState.fixing : undefined} showNames={showNames} testId={testId} />
}

/** The amount a request cost, as the spend tab says amounts: dollars to the cent, "about" when part is an estimate, credits as their own unit, a dash for nothing. */
export function costText(cost: Cost, base: Words): string {
  const whole = cost.cost + cost.estimated
  const inDollars = whole > 0 ? (cost.estimated > 0 ? base.spend.about(dollars(whole, base)) : dollars(whole, base)) : ''
  const inCredits = cost.credits > 0 ? base.spend.inCredits(credits(cost.credits, base)) : ''
  if (inDollars && inCredits) return base.spend.both(inDollars, inCredits)
  return inDollars || inCredits || base.spend.noAmount
}

/** What a request and a QA run share, as far as the helpers here read them (`machine.Tracked` in backend/factory/machine.py). */
export type Tracked = Pick<Request | QaRun, 'state' | 'runs'>

/** What the amount does not say by itself, one short sentence each: that it is so far, runs still going, runs and answers whose cost is not known, credits the ceiling does not see. */
export function costNotes(request: Tracked, cost: Cost, words: FactoryWords): string[] {
  const over = isOver(request)
  // A run is over and counted, still going, or over with no usage row found (docs/factory.md, the cost section).
  const unknown = request.runs.length - cost.runs_counted - cost.runs_pending
  return [
    !over && (cost.turns > 0 || cost.runs_counted > 0 || cost.runs_pending > 0) ? words.cost.soFar : '',
    cost.runs_pending > 0 ? words.cost.pending(cost.runs_pending) : '',
    unknown > 0 ? words.cost.unknownRuns(unknown) : '',
    cost.unpriced > 0 ? words.cost.unpriced(cost.unpriced) : '',
    // `credits_not_in_ceiling` of backend/factory/cost.py, worked out the same way: no route sends it.
    cost.credits > 0 ? words.cost.creditsNotInCeiling : '',
  ].filter(Boolean)
}

/** Epoch seconds from the state file as the person's own date and time. */
export function at(epoch: number | null | undefined, base: Words): string {
  if (epoch === null || epoch === undefined) return base.list.never
  return when(new Date(epoch * 1000).toISOString(), base)
}

/** The short form of a commit id. */
export const short = (sha: string) => sha.slice(0, 7)

/** A link that opens outside the dashboard, said so to a screen reader. An address that is not https is shown as its text alone. */
export function Outward({ href, children, words, testId }: { href: string; children: ReactNode; words: FactoryWords; testId?: string }) {
  if (!/^https:\/\//i.test(href)) return <span data-testid={testId}>{children}</span>
  return (
    <a className="ahk-f-link" href={href} target="_blank" rel="noopener noreferrer" data-testid={testId}>
      {children}
      <span className="ahk-hidden">{words.list.newWindow}</span>
    </a>
  )
}

/** Several texts from outside in one line. Each keeps to itself: letters that run from right to left do not move the ones beside it. */
export function Each({ texts, by }: { texts: string[]; by: string }) {
  return texts.map((text, index) => (
    <Fragment key={index}>
      {index ? by : ''}
      <bdi dir="ltr">{text}</bdi>
    </Fragment>
  ))
}

/** A run that is not over: `starting` may be waiting for the person to allow the start, on the dashboard. */
export const isLive = (run: StageRun) => run.status === 'running' || run.status === 'starting'
const isRunning = (run: StageRun) => run.status === 'running'

/** At an end: a request done or cancelled, a QA run reported or cancelled. */
const isOver = (tracked: Tracked) => tracked.state === 'done' || tracked.state === 'reported' || tracked.state === 'cancelled'

/** What the factory notes of every run that went well: the badge beside it says so already. */
export const IN_FORM = 'ended with its outputs in form'

/** The events that are a stop or a failure are drawn in the danger colour; the ones that finish something, in the ok colour. */
export function eventTone(kind: string): 'warn' | 'ok' | undefined {
  if (/not_ready|failed|timed_out|blocked|cancelled|cost_ceiling|not_possible|unavailable|pr_closed|ci_red|input_changed/.test(kind)) return 'warn'
  if (/ready|passed|merged|approved|done|green|resumed/.test(kind)) return 'ok'
  return undefined
}

/** Who did a thing, in words: `person:<login>`, `person:page`, `factory`, `role:<name>`, `github` or `clock`. */
export function whoSaid(who: string, words: FactoryWords): string {
  if (who === 'person:page') return words.detail.who.page
  if (who.startsWith('person:')) return words.detail.who.person(who.slice('person:'.length))
  if (who.startsWith('role:')) return words.detail.who.role(who.slice('role:'.length))
  if (who === 'factory' || who === 'github' || who === 'clock') return words.detail.who[who]
  return who
}

/** The factory's note on a run while a person has to allow its start (`WAITS` in backend/factory/resident.py). */
export const WAITS = 'waits for a person to approve its start'

/**
 * In the note of a run that starts, alone or after `WAITS`: the factory knows the run only by the first line of its task
 * (`FOUND` in backend/factory/resident.py), so its id does not prove which role it is.
 */
export const FOUND = 'found by the first line of its task'

/**
 * Whether a run may only start once the person allows it. The factory's warning is about all its runs, and one that waits for
 * a free place is `starting` too: the run's own note tells them apart. What a factory that stopped saw last is not said as now.
 */
export const runAsks = (run: StageRun, status: FactoryStatus | null) => !!status?.alive && !!status.warnings?.includes('runs_waiting_for_start_approval') && run.status === 'starting' && run.note.startsWith(WAITS)

/** Whether a role of this request or QA run waits for that. */
export const asksToStart = (request: Tracked, status: FactoryStatus | null) => !isOver(request) && request.runs.some((run) => runAsks(run, status))

/** Whether nothing goes on before the person does something: it is stopped, its plan waits for approval, or a role for the permission to start. */
export const waitsForPerson = (request: Request, status: FactoryStatus | null) => request.state === 'needs_attention' || request.state === 'awaiting_approval' || asksToStart(request, status)

/**
 * Why the factory cannot go on without a person: Kiro Crew asks before it starts a role (`start`), or before a role uses a tool
 * (`tool`). Null while it can, and while that is not known. Where Kiro Crew asks for both, the answer is `tool`: the factory waits
 * for the one and stops the request over the other. A factory that does not run is judged by what its last round saw.
 */
export function unattendedCause(status: FactoryStatus | null): 'start' | 'tool' | null {
  if (status?.unattended_possible !== false) return null
  // As `asks_before_tools` of backend/factory/runner.py has it: a setting that could not be read is not one that asks.
  return status.approval_mode === '' || status.approval_mode === 'auto' ? 'start' : 'tool'
}

/**
 * An answer as a page may show it: every text in it with its marks (`marked.ts`), and the lists a broken one left out put
 * back empty, so a page shows the rest instead of going blank.
 */
export function filled<T extends { request: Request; cost: Cost; current: Current }>(answer: T): T {
  const plain = marked(answer).value
  const { request, cost, current } = plain
  return {
    ...plain,
    request: { ...request, plan_units: request.plan_units ?? [], units: request.units ?? [], runs: request.runs ?? [], events: request.events ?? [] },
    cost: cost ?? { cost: 0, estimated: 0, credits: 0, turns: 0, unpriced: 0, runs_counted: 0, runs_pending: 0 },
    current: { ...current, stages: current?.stages ?? [], unit_id: current?.unit_id ?? null, unit_ids: current?.unit_ids ?? [] },
  }
}

/**
 * What a request is doing now: the running runs' units, stages, roles and time so far, else the stages due and the roles that
 * will run them, else every unit in flight with its own state, else the state's word. `now` is the answer's own time, `status`
 * says whether a start waits for the person.
 */
export function nowOf(request: Request, { stages, unit_ids }: Current, words: FactoryWords, now: string, status: FactoryStatus | null): string {
  const live = request.runs.filter(isLive)
  if (live.length) {
    return live
      .map((run) => {
        const stage = nameOf(words.stage, run.stage)
        const went = Date.parse(now) / 1000 - run.started_at
        const doing = run.status === 'running' ? words.now.running(stage, run.role, Number.isFinite(went) ? words.time.duration(Math.max(0, went)) : '') : runAsks(run, status) ? words.now.asking(stage, run.role) : words.now.starting(stage, run.role)
        return run.unit_id ? words.now.unit(run.unit_id, doing) : doing
      })
      .join(' / ')
  }
  if (request.state === 'needs_attention') return words.now.stopped
  // A stage the factory says is due is more exact than the state's own sentence. Two units due the same stage name it once.
  if (stages.length) return [...new Set(stages)].map((stage) => words.now.due(nameOf(words.stage, stage), Object.hasOwn(STAGE_ROLE, stage) ? STAGE_ROLE[stage as Stage] : '')).join(' / ')
  if (request.state === 'awaiting_approval') return words.now.awaitingApproval
  if (request.state === 'received') return words.now.received
  // Every unit in flight, each with its state; from an answer that names none, the units that are neither queued nor at an end.
  const flying = unit_ids.length ? request.units.filter((one) => unit_ids.includes(one.spec.id)) : request.units.filter((one) => one.state !== 'queued' && one.state !== 'merged' && one.state !== 'failed')
  if (flying.length) return flying.map((unit) => words.now.unit(unit.spec.id, nameOf(words.unitState, unit.state))).join(' / ')
  return words.now.nothing
}

/** The words for one of the factory's own short phrases in a detail or a note, or nothing for a text without one. */
export function meaning(text: string, words: FactoryWords): string {
  return Object.keys(words.phrases).filter((phrase) => text.includes(phrase)).map((phrase) => words.phrases[phrase]).join(words.hidden.and)
}

/** The factory's detail of a stop for cost, `<spent> of <ceiling> US dollars are spent` (backend/factory/resident.py), as its two amounts. */
export function spentOf(text: string): { spent: number; ceiling: number } | null {
  const found = /^(\d+(?:\.\d+)?) of (\d+(?:\.\d+)?) US dollars are spent$/.exec(text)
  return found ? { spent: Number(found[1]), ceiling: Number(found[2]) } : null
}

/**
 * What the factory wrote about a stop, as it is and in words. Not shown at all where it only says the reason again. The detail
 * of a stop for cost is said in the page's language from its two amounts, where the page's own words (`base`) are given.
 */
export function Detail({ text, words, base }: { text: string; words: FactoryWords; base?: Words }) {
  const spent = base ? spentOf(text) : null
  if (spent && base) return <>{words.cost.spentOfCeiling(dollars(spent.spent, base), dollars(spent.ceiling, base))}</>
  const means = meaning(text, words)
  return (
    <>
      <span className="ahk-mono">{text}</span>
      {means ? <> · {means}</> : null}
    </>
  )
}
export const saysMore = ({ reason, detail }: { reason: string; detail: string }) => !!detail && !(reason === 'ci_red_repeatedly' && detail === 'a check is red')

/** The sentence for what was thrown: the factory's own codes first, then the page's. */
export function said(thrown: unknown, words: FactoryWords, base: Words): string {
  const read = failure(thrown, base)
  return Object.hasOwn(words.errors, read.code) ? words.errors[read.code] : marked(read.message).value
}

/** Run `tick` now and every `EVERY_MS` (or `every`) while `on`, and stop when the page is left. */
export function useEvery(on: boolean, tick: () => Promise<void>, deps: unknown[], every = EVERY_MS): void {
  useEffect(() => {
    if (!on) return
    void tick()
    const timer = window.setInterval(() => void tick(), every)
    return () => window.clearInterval(timer)
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [on, ...deps])
}

/**
 * Numbers a page's reads so an old answer never replaces a newer one. Call it
 * before the read; the function it gives back says whether the answer may be
 * shown. Only the order counts, not being the last one asked: a backend slower
 * than `EVERY_MS` would otherwise never be shown.
 */
export function useInOrder(): () => () => boolean {
  const asked = useRef(0)
  const landed = useRef(0)
  return useCallback(() => {
    const mine = ++asked.current
    return () => {
      if (mine < landed.current) return false
      landed.current = mine
      return true
    }
  }, [])
}

/** What the factory says of itself, read while `on`. Null until read and while it cannot be: a page then says nothing of it. */
export function useStatus(client: FactoryClient, on: boolean): FactoryStatus | null {
  const [status, setStatus] = useState<FactoryStatus | null>(null)
  const begin = useInOrder()
  useEvery(
    on,
    async () => {
      const lands = begin()
      const next = await client.status().catch(() => null)
      if (lands()) setStatus(next)
    },
    [client],
  )
  return status
}

/**
 * How many requests wait for the person, and how many QA runs stopped for one, for the number beside the factory in the
 * nav; 0 while it is not known. The one thing of the factory that is read while another view is shown, so it is read
 * seldom, and not at all while nobody sees the page. `shown` is whether the factory is the view shown: moving to it or
 * away reads at once. The QA runs are read in the same round; when they cannot be, the requests' number stands alone.
 */
export function useWaitingCount(client: FactoryClient, shown: boolean): number {
  const [count, setCount] = useState(0)
  const begin = useInOrder()
  useEvery(
    true,
    async () => {
      if (document.visibilityState === 'hidden') return
      const lands = begin()
      // A list that cannot be read counts as nothing to show: the nav has no place for a notice, and the page says it when opened.
      // So the number drops to what could be read, and comes back with the next read that lands.
      const [rows, qaRuns] = await Promise.all([client.requests().catch(() => null), client.qa().catch(() => null)])
      const requests = rows?.requests ?? []
      const status = requests.length ? await client.status().catch(() => null) : null
      const stopped = (qaRuns?.runs ?? []).filter((row) => row?.run?.state === 'needs_attention').length
      if (lands()) setCount(requests.filter(({ request }) => waitsForPerson({ ...request, runs: request.runs ?? [] }, status)).length + stopped)
    },
    [client, shown],
    COUNT_MS,
  )
  return count
}

/** The factory's settings, read while `on`: undefined until read, null while they cannot be. */
export function useSettings(client: FactoryClient, on: boolean): Settings | null | undefined {
  const [settings, setSettings] = useState<Settings | null | undefined>(undefined)
  useEvery(on, async () => setSettings(await client.settings().catch(() => null)), [client])
  return settings
}

/** The line at the top of a page while the factory is not running: it is started by hand, and until then nothing on the page moves. */
export function NotRunning({ status, words, onStatus }: { status: FactoryStatus | null; words: FactoryWords; onStatus: () => void }) {
  if (!status || status.alive) return null
  return (
    <div className="ahk-notice ahk-f-stopped" data-tone="error" role="status" data-testid="factory-not-running">
      <span className="ahk-grow">{words.waiting.notRunning}</span>
      <Btn onClick={onStatus} data-testid="factory-not-running-status">
        {words.pages.status}
      </Btn>
    </div>
  )
}

/**
 * The bar at the end of a form, inside its card: what is wrong with the form or why it could not be sent, and the button under
 * that. The box of messages is always drawn, and with nothing in it no stop for Tab.
 */
export function FormDock({ messages, words, children, testId }: { messages: ReactNode[]; words: FactoryWords; children: ReactNode; testId: string }) {
  const said = Children.toArray(messages)
  return (
    <Dock
      data-testid={testId}
      notice={
        <div className="ahk-dock-messages" {...(said.length ? { tabIndex: 0, role: 'group', 'aria-label': words.formMessages } : {})}>
          {said}
        </div>
      }
    >
      {children}
    </Dock>
  )
}

/** What marks a field as wrong, with the ids of the sentences in the bar that say how; nothing without one. */
export function wrongBy(...ids: (string | false)[]): { 'aria-invalid'?: true; 'aria-describedby'?: string } {
  const said = ids.filter(Boolean).join(' ')
  return said ? { 'aria-invalid': true, 'aria-describedby': said } : {}
}

/**
 * Where the keyboard goes on after a press on the button of a form. `refused`: to the first field marked as wrong, which may be
 * far from the bar that says so. `sent`: to the card that waits for the factory, since the button went away with the form;
 * someone who has moved on in the meantime stays where they are. Both wait until the page is drawn anew: the marks, and the
 * room the bar takes, are only then as they will be.
 */
export function useFormFocus(): { form: RefObject<HTMLFormElement>; card: RefObject<HTMLDivElement>; refused: () => void; sent: () => void } {
  const form = useRef<HTMLFormElement>(null)
  const card = useRef<HTMLDivElement>(null)
  const [refusals, setRefusals] = useState(0)
  const [sends, setSends] = useState(0)
  useEffect(() => {
    if (refusals) form.current?.querySelector<HTMLElement>('[aria-invalid="true"]')?.focus()
  }, [refusals])
  useEffect(() => {
    const at = document.activeElement
    if (sends && (!at || at === document.body)) card.current?.focus()
  }, [sends])
  return { form, card, refused: () => setRefusals((before) => before + 1), sent: () => setSends((before) => before + 1) }
}

/** The places of the note below: its id, for the button it is about, and its name in the tests. */
const START_NOTES = {
  create: { id: 'ahk-f-start-note-create', testId: 'factory-create-start-note' },
  approve: { id: 'ahk-f-start-note-approve', testId: 'factory-detail-start-note' },
  qa: { id: 'ahk-f-start-note-qa', testId: 'factory-qa-start-note' },
} as const

/** The id of the note while it is drawn, for the `aria-describedby` of the button after it; nothing while it is not. */
export const startNoteId = (status: FactoryStatus | null, where: keyof typeof START_NOTES) => (unattendedCause(status) === 'start' ? START_NOTES[where].id : undefined)

/**
 * That Kiro Crew asks before each role starts, apart from the approval of the plan, and where to read how to change it. Drawn
 * only while the factory knows it to be so. It stops nothing, and is no live region: the pages read again every five seconds.
 */
export function StartPermissionNote({ status, words, where }: { status: FactoryStatus | null; words: FactoryWords; where: keyof typeof START_NOTES }) {
  if (unattendedCause(status) !== 'start') return null
  const note = words.startPermission
  return (
    <div className="ahk-notice ahk-f-startnote" role="note" id={START_NOTES[where].id} data-testid={START_NOTES[where].testId}>
      <p>
        <strong>{note.heading}</strong>
      </p>
      <p>{note.every}</p>
      <p>{note[where]}</p>
      <p>{note.keepOpen}</p>
      <p>
        {note.off}{' '}
        <Outward href={README_UNASKED} words={words}>
          {note.link}
        </Outward>
      </p>
      <p className="ahk-note">{note.lag}</p>
    </div>
  )
}

export interface WaitingProps {
  client: FactoryClient
  action: Action
  words: FactoryWords
  base: Words
  /** Read while the page is the one on screen; defaults to always. */
  shown?: boolean
  /** Open the factory status page, where the start command is. */
  onStatus: () => void
  /** Said once, when the factory has taken or refused the action. */
  onSettled?: (outcome: Outcome | null) => void
  children?: ReactNode
}

/**
 * The box shown after a button: the action is in the inbox, and the factory
 * takes it on its next round. The outcome is looked for every few seconds in
 * `actions()`; when it is there the box says it, and when the action is gone
 * from `pending` with no outcome, that the record was not found. The factory
 * is started by hand, so the box also looks whether it runs and says so when
 * it does not: nothing would ever come.
 */
export function Waiting({ client, action, words, base, shown = true, onStatus, onSettled, children }: WaitingProps) {
  const [outcome, setOutcome] = useState<Outcome | null | undefined>(undefined)
  const [thrown, setThrown] = useState<unknown>(null)
  const settled = outcome !== undefined
  const status = useStatus(client, shown && !settled)
  // While it is not known whether the factory runs, the box says no more than that it waits.
  const dead = status !== null && !status.alive
  const told = useRef(false)
  useEvery(
    shown && !settled,
    async () => {
      try {
        const list = await client.actions()
        const found = list.settled.find((one) => one.action_id === action.id)
        if (found) setOutcome(found)
        else if (!list.pending.some((one) => one.id === action.id)) setOutcome(null)
        setThrown(null)
      } catch (error) {
        setThrown(error ?? new Error('unknown'))
      }
    },
    [client, action.id],
  )
  useEffect(() => {
    if (settled && !told.current) {
      told.current = true
      onSettled?.(outcome ?? null)
    }
  }, [settled, outcome, onSettled])
  if (!settled) {
    return (
      <div className="ahk-f-wait" role="status" aria-live="polite" data-dead={dead ? 'true' : undefined} data-testid="factory-waiting">
        <h3>{dead ? words.waiting.deadHeading : words.waiting.heading}</h3>
        <p className={dead ? undefined : 'ahk-muted'}>{dead ? words.waiting.dead : words.waiting.text}</p>
        {dead ? (
          <div className="ahk-foot">
            <Btn onClick={onStatus} data-testid="factory-waiting-status">
              {words.pages.status}
            </Btn>
          </div>
        ) : null}
        <p className="ahk-note">
          <span className="ahk-mono">{words.waiting.actionId(action.id)}</span> · {words.waiting.checking}
        </p>
        {thrown ? <p className="ahk-warn">{said(thrown, words, base)}</p> : null}
        {children}
      </div>
    )
  }
  const ok = outcome?.ok ?? false
  return (
    <div className="ahk-notice" data-tone={ok ? 'ok' : 'error'} role={ok ? 'status' : 'alert'} data-testid="factory-settled" data-ok={ok ? 'true' : 'false'}>
      <p>
        <strong>{outcome ? (ok ? words.waiting.ok : words.waiting.refused) : words.waiting.noLonger}</strong>
        {outcome ? ` ${nameOf(words.outcomes, outcome.code)}` : ''}
      </p>
      {children}
    </div>
  )
}
