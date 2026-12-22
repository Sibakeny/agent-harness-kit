// What the factory pages share: the stepper that says where a request or a unit
// is, the state badges, the cost line, the box that waits for the factory to
// take an action, and the small helpers that turn the backend's names and
// times into words.

import { useEffect, useRef, useState, type ReactNode } from 'react'
import { failure } from '../api'
import { REQUEST_STATES, UNIT_STATES, type Action, type Cost, type Outcome, type Request, type RequestState, type Stage, type Unit, type UnitState } from '../factoryTypes'
import { dollars, credits, when, type Words } from '../words'
import type { FactoryClient } from './api'
import { nameOf, type FactoryWords } from './words'

/** How often the pages read again: looser than the live picture's two seconds, since the factory moves in rounds of sixty. */
export const EVERY_MS = 5000

export type Tone = 'ok' | 'warn' | 'aim' | 'muted' | 'unknown' | 'plain'

/** The stages of a request in the order they happen; stopped and cancelled are drawn on this path at the place they left. */
export const REQUEST_PATH: readonly RequestState[] = ['received', 'intake', 'planning', 'plan_check', 'awaiting_approval', 'building', 'done']
/** The stages of a unit in order; `fixing` is drawn at the step it goes back to, `failed` where it stopped. */
export const UNIT_PATH: readonly UnitState[] = ['queued', 'designing', 'implementing', 'verifying', 'preparing_pr', 'awaiting_ci', 'reviewing', 'merging', 'merged']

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
}

export function requestTone(state: string): Tone {
  if (!(REQUEST_STATES as readonly string[]).includes(state)) return 'unknown'
  if (state === 'needs_attention') return 'warn'
  if (state === 'awaiting_approval') return 'aim'
  if (state === 'done') return 'ok'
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
  size?: 'small' | 'large'
  /** For a screen reader: what the row of dots is. */
  label: string
  /** The words that say "step n of m" and the stop. */
  words: FactoryWords
  stopName?: string
  showNames?: boolean
  testId?: string
}

/** A row of dots, one per stage, the ones passed filled and the current one marked. The whole row is one sentence to a screen reader. */
export function Steps({ path, names, at, failed, off, size = 'small', label, words, stopName, showNames, testId }: StepsProps) {
  const said = at < 0 ? label : failed ? `${label}: ${words.steps.stoppedAt(stopName ?? nameOf(names, path[at]))}` : off ? `${label}: ${words.steps.cancelledAt(stopName ?? nameOf(names, path[at]))}` : `${label}: ${words.steps.stepOf(at + 1, path.length, nameOf(names, path[at]))}`
  return (
    <ol className="ahk-f-steps" data-size={size} aria-label={said} data-testid={testId}>
      {path.map((step, index) => {
        const current = index === at
        // The last step reached is the end: filled like the ones before it, with no pulse.
        const ended = current && index === path.length - 1 && !failed && !off
        return (
          <li key={step} data-done={index < at || ended || undefined} data-current={current && !failed && !off && !ended ? 'true' : undefined} data-failed={current && failed ? 'true' : undefined} data-off={current && off ? 'true' : undefined} aria-current={current ? 'step' : undefined} title={nameOf(names, step)}>
            <span className="ahk-f-step" aria-hidden="true" />
            {showNames ? <span className="ahk-f-stepname" aria-hidden="true">{nameOf(names, step)}</span> : null}
          </li>
        )
      })}
    </ol>
  )
}

/** Where a request is on its path. Stopped: at the state it resumes to, in red. Cancelled: at the last state its events say, muted. */
export function RequestSteps({ request, words, size, showNames, testId }: { request: Request; words: FactoryWords; size?: 'small' | 'large'; showNames?: boolean; testId?: string }) {
  const { state } = request
  if (state === 'needs_attention') {
    const back = request.attention?.resume_to ?? request.resume_to ?? 'building'
    return <Steps path={REQUEST_PATH} names={words.requestState} at={REQUEST_PATH.indexOf(back)} failed size={size} label={words.steps.label} words={words} showNames={showNames} testId={testId} />
  }
  if (state === 'cancelled') {
    // The place it left: where approval or the units stood when the person stopped it.
    const left = request.units.length ? 'building' : request.plan_units.length ? 'awaiting_approval' : request.input ? 'intake' : 'received'
    return <Steps path={REQUEST_PATH} names={words.requestState} at={REQUEST_PATH.indexOf(left)} off size={size} label={words.steps.label} words={words} stopName={words.requestState.cancelled} showNames={showNames} testId={testId} />
  }
  const at = REQUEST_PATH.indexOf(state)
  // A state this page does not know is drawn as a muted dot on no step, and named in the badge beside it.
  return <Steps path={REQUEST_PATH} names={words.requestState} at={at} off={at < 0} size={size} label={words.steps.label} words={words} showNames={showNames} testId={testId} />
}

/** Where a unit is. `fixing` is drawn at the step it goes back to (implementing), named as fixing. */
export function UnitSteps({ unit, words, size, showNames, testId }: { unit: Unit; words: FactoryWords; size?: 'small' | 'large'; showNames?: boolean; testId?: string }) {
  const { state } = unit
  if (state === 'failed') {
    const back = unit.resume_to && UNIT_PATH.includes(unit.resume_to) ? unit.resume_to : unit.pr ? 'awaiting_ci' : 'implementing'
    return <Steps path={UNIT_PATH} names={words.unitState} at={UNIT_PATH.indexOf(back)} failed size={size} label={`${unit.spec.id} ${words.steps.label}`} words={words} stopName={words.unitState.failed} showNames={showNames} testId={testId} />
  }
  if (state === 'fixing') return <Steps path={UNIT_PATH} names={words.unitState} at={UNIT_PATH.indexOf('implementing')} size={size} label={`${unit.spec.id} ${words.steps.label}`} words={words} showNames={showNames} testId={testId} />
  const at = UNIT_PATH.indexOf(state)
  return <Steps path={UNIT_PATH} names={words.unitState} at={at} off={at < 0} size={size} label={`${unit.spec.id} ${words.steps.label}`} words={words} showNames={showNames} testId={testId} />
}

/** The amount a request cost, as the spend tab says amounts: dollars to the cent, "about" when part is an estimate, credits as their own unit, a dash for nothing. */
export function costText(cost: Cost, base: Words): string {
  const whole = cost.cost + cost.estimated
  const inDollars = whole > 0 ? (cost.estimated > 0 ? base.spend.about(dollars(whole, base)) : dollars(whole, base)) : ''
  const inCredits = cost.credits > 0 ? base.spend.inCredits(credits(cost.credits, base)) : ''
  if (inDollars && inCredits) return base.spend.both(inDollars, inCredits)
  return inDollars || inCredits || base.spend.noAmount
}

/** Epoch seconds from the state file as the person's own date and time. */
export function at(epoch: number | null | undefined, base: Words): string {
  if (epoch === null || epoch === undefined) return base.list.never
  return when(new Date(epoch * 1000).toISOString(), base)
}

/** The short form of a commit id. */
export const short = (sha: string) => sha.slice(0, 7)

/** A link that opens outside the dashboard, said so to a screen reader. */
export function Outward({ href, children, words, testId }: { href: string; children: ReactNode; words: FactoryWords; testId?: string }) {
  return (
    <a className="ahk-f-link" href={href} target="_blank" rel="noopener noreferrer" data-testid={testId}>
      {children}
      <span className="ahk-hidden">{words.list.newWindow}</span>
    </a>
  )
}

/** What a request is doing now: the running run's stage and role, else the stage due and the role that will run it, else the unit's own state, else the state's word. */
export function nowOf(request: Request, stages: string[], unitId: string | null, words: FactoryWords): string {
  const running = request.runs.filter((run) => run.status === 'running' || run.status === 'starting')
  if (running.length) return running.map((run) => words.now.running(nameOf(words.stage, run.stage), run.role)).join(' / ')
  if (request.state === 'needs_attention') return words.now.stopped
  // A stage the factory says is due is more exact than the state's own sentence.
  if (stages.length) return stages.map((stage) => words.now.due(nameOf(words.stage, stage), Object.hasOwn(STAGE_ROLE, stage) ? STAGE_ROLE[stage as Stage] : '')).join(' / ')
  if (request.state === 'awaiting_approval') return words.now.awaitingApproval
  if (request.state === 'received') return words.now.received
  const unit = request.units.find((one) => one.spec.id === unitId) ?? request.units.find((one) => one.state !== 'queued' && one.state !== 'merged' && one.state !== 'failed')
  if (unit) return words.now.unit(unit.spec.id, nameOf(words.unitState, unit.state))
  return words.now.nothing
}

/** The sentence for what was thrown: the factory's own codes first, then the page's. */
export function said(thrown: unknown, words: FactoryWords, base: Words): string {
  const read = failure(thrown, base)
  return Object.hasOwn(words.errors, read.code) ? words.errors[read.code] : read.message
}

/** Run `tick` now and every `EVERY_MS` while `on`; the last call wins, a stale answer never lands. */
export function useEvery(on: boolean, tick: () => Promise<void>, deps: unknown[]): void {
  useEffect(() => {
    if (!on) return
    let stopped = false
    const run = () => {
      if (!stopped) void tick()
    }
    run()
    const timer = window.setInterval(run, EVERY_MS)
    return () => {
      stopped = true
      window.clearInterval(timer)
    }
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [on, ...deps])
}

export interface WaitingProps {
  client: FactoryClient
  action: Action
  words: FactoryWords
  base: Words
  /** Said once, when the factory has taken or refused the action. */
  onSettled?: (outcome: Outcome | null) => void
  /** Outcomes the caller already has (the detail page carries them); the list is still read. */
  children?: ReactNode
}

/**
 * The box shown after a button: the action is in the inbox, and the factory
 * takes it on its next round. The outcome is looked for every few seconds in
 * `actions()`; when it is there the box says it, and when the action is gone
 * from `pending` with no outcome, that the record was not found.
 */
export function Waiting({ client, action, words, base, onSettled, children }: WaitingProps) {
  const [outcome, setOutcome] = useState<Outcome | null | undefined>(undefined)
  const [thrown, setThrown] = useState<unknown>(null)
  const settled = outcome !== undefined
  const told = useRef(false)
  useEvery(
    !settled,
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
      <div className="ahk-f-wait" role="status" aria-live="polite" data-testid="factory-waiting">
        <h3>{words.waiting.heading}</h3>
        <p className="ahk-muted">{words.waiting.text}</p>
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
