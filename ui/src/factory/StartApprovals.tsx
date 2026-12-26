// The part of a request's page, and of a QA run's, where the person allows a role to start: one box for each run that waits, with what Kiro
// Crew asks and a button. The yes is sent from the button's own `onClick` and from nowhere else: no effect, no clock and
// no reading of the page may send it. Where a run cannot be tied to its question for certain there is no button, and the
// page says to answer under Approvals in the dashboard, as it did before there were buttons.

import { Btn } from '@kirocrew/app-sdk/ui'
import { useId, useLayoutEffect, useRef, useState, type FocusEvent } from 'react'
import { failure } from '../api'
import type { FactoryStatus, QaRun, Request, StageRun } from '../factoryTypes'
import { Failure, Loading } from '../Screen'
import type { Words } from '../words'
import { newResponseId, questionOf, type ApprovalsClient, type Question } from './approvals'
import { marked } from './marked'
import { asksToStart, said, useEvery, useInOrder } from './parts'
import { nameOf, type FactoryWords } from './words'

/** This app's own page in the dashboard, where its permissions are approved. */
const APP_PAGE = '/apps/detail/agent-harness-kit'

export interface StartApprovalsProps {
  /** Null on a Kiro Crew too old for it: nothing is read, and there is no button. */
  approvals: ApprovalsClient | null
  /** The request, or the QA run: its id names the runs' tasks, its state and runs say which wait. */
  request: Pick<Request | QaRun, 'id' | 'state' | 'runs'>
  status: FactoryStatus | null
  words: FactoryWords
  base: Words
  shown: boolean
  /** The person asked to cancel this request: a role of it is not to be started by a slip. */
  cancelling: boolean
}

/** What came of a press. After the first three the question is settled; after the others it can be pressed again. */
type Came = 'allowed' | 'already' | 'notFound' | 'forbidden' | 'notApproved' | 'unknown'
const SETTLED: readonly string[] = ['allowed', 'already', 'notFound']

interface Press {
  question: Question
  /** Null while it is being sent. */
  came: Came | null
  /** The number of the HTTP answer, 0 when there was none. */
  http: number
}

/** A box as it is drawn. */
interface Box {
  run: StageRun
  question: Question
  says: Came | 'vanished' | 'replaced' | 'cancelPending' | null
  http: number
  button: 'allow' | 'sending' | null
}

function cameOf(thrown: unknown, base: Words): { came: Came; http: number } {
  const { status, code } = failure(thrown, base)
  const came = code === 'not_approved' ? 'notApproved' : status === 403 ? 'forbidden' : status === 404 ? 'notFound' : status === 409 && code === 'already_resolved' ? 'already' : 'unknown'
  return { came, http: status }
}

interface Read {
  /** The runs that were asked about: of any other this says nothing. */
  ids: readonly string[]
  questions: Question[]
  /** By question id, the asking read last, and the one that took the place of another. */
  last: Record<string, string>
  renewed: Record<string, string>
}

/** The questions about these runs, read while `on`. `read` is what was read last and stays when a later reading fails (`thrown`), except when the permission is missing (`denied`). */
function useQuestions(approvals: ApprovalsClient | null, ids: readonly string[], on: boolean, base: Words) {
  const [read, setRead] = useState<Read | null>(null)
  const [thrown, setThrown] = useState<unknown>(null)
  const begin = useInOrder()
  const isDenied = (error: unknown) => !!error && failure(error, base).code === 'not_approved'
  useEvery(
    on && approvals !== null && ids.length > 0,
    async () => {
      const lands = begin()
      try {
        const questions = await approvals!.questions(ids)
        if (!lands()) return
        setRead((before) => {
          const last = { ...before?.last }
          const renewed = { ...before?.renewed }
          for (const { id, instance } of questions) {
            if (last[id] !== undefined && last[id] !== instance) renewed[id] = instance
            last[id] = instance
          }
          return { ids, questions, last, renewed }
        })
        setThrown(null)
      } catch (error) {
        if (!lands()) return
        setThrown(error ?? new Error('unknown'))
        if (isDenied(error)) setRead(null)
      }
    },
    [approvals, ids.join(' ')],
  )
  return { read, thrown, denied: isDenied(thrown) }
}

/** What a run's box shows, or null for no box: its question now, if there is one, and what came of a press on it. */
function boxOf(run: StageRun, question: Question | null, press: Press | undefined, wasRead: boolean, renewed: boolean, cancelling: boolean): Box | null {
  const box = (of: Question, says: Box['says'], button: Box['button'], http = 0): Box => ({ run, question: of, says, button, http })
  if (press && !press.came) return box(press.question, null, 'sending')
  if (press?.came && (!question || question.instance === press.question.instance)) {
    if (SETTLED.includes(press.came)) return box(press.question, press.came, null)
    if (!question) return wasRead ? box(press.question, 'vanished', null) : null
    return cancelling ? box(question, 'cancelPending', null) : box(question, press.came, 'allow', press.http)
  }
  if (!question) return null
  if (cancelling) return box(question, 'cancelPending', null)
  return box(question, press || renewed ? 'replaced' : null, 'allow')
}

export function StartApprovals({ approvals, request, status, words, base, shown, cancelling }: StartApprovalsProps) {
  const say = words.approval
  const over = request.state === 'done' || request.state === 'reported' || request.state === 'cancelled'
  const starting = over ? [] : request.runs.filter((run) => run.status === 'starting')
  const ids = starting.flatMap((run) => (run.ref ? [run.ref.id] : []))
  const { read, thrown, denied } = useQuestions(approvals, ids, shown, base)
  /** By the id Kiro Crew gave the run. */
  const [presses, setPresses] = useState<Record<string, Press>>({})
  /** By the instance of the question: what is on its way, and the name its press keeps when it is pressed again. */
  const sending = useRef(new Set<string>())
  const names = useRef(new Map<string, string>())

  const allow = async (runId: string, question: Question) => {
    const { instance } = question
    if (!approvals || sending.current.has(instance)) return
    sending.current.add(instance)
    if (!names.current.has(instance)) names.current.set(instance, newResponseId())
    const put = (came: Came | null, http = 0) => setPresses((before) => ({ ...before, [runId]: { question, came, http } }))
    put(null)
    try {
      await approvals.allow(question, names.current.get(instance)!)
      put('allowed')
    } catch (error) {
      const { came, http } = cameOf(error, base)
      put(came, http)
    } finally {
      sending.current.delete(instance)
    }
  }

  const wasRead = (run: StageRun) => !!run.ref && !!read?.ids.includes(run.ref.id)
  const boxes = starting.flatMap((run) => {
    if (!run.ref) return []
    const question = questionOf(request, run, read?.questions ?? [])
    return boxOf(run, question, presses[run.ref.id], wasRead(run), !!question && read?.renewed[question.id] === question.instance, cancelling) ?? []
  })
  // The factory's own word for it: of these the page knows that they wait, and has no button for them.
  const others = starting.filter((run) => !boxes.some((box) => box.run === run) && asksToStart({ ...request, runs: [run] }, status))
  const reading = approvals !== null && !thrown && others.some((run) => run.ref && !wasRead(run))
  const fallback = others.length > 0 && !denied && !reading

  const place = (run: StageRun) => [...(run.unit_id ? [run.unit_id] : []), nameOf(words.stage, run.stage)].join(' · ')
  const target = (run: StageRun) => `${place(run)} · ${run.role}`
  const targets = (runs: StageRun[]) => runs.map(target).join(words.hidden.and)
  const ready = boxes.filter((box) => box.button === 'allow').map((box) => box.run)

  // A button or a whole box can go while it has the focus. The focus then moves to what the box says, or to this part of
  // the page, and never falls to the top of it. React runs no blur handler for what it takes away, so `focused` still holds it.
  const outer = useRef<HTMLDivElement>(null)
  const focused = useRef<{ element: HTMLElement; box: Element | null } | null>(null)
  useLayoutEffect(() => {
    const lost = focused.current
    if (!lost || lost.element.isConnected) return
    focused.current = null
    if (document.activeElement && document.activeElement !== document.body) return
    const next = lost.box?.isConnected ? lost.box.querySelector<HTMLElement>('[data-says]') : null
    ;(next ?? outer.current)?.focus()
  })
  const gained = ({ target: element }: FocusEvent<HTMLElement>) => {
    focused.current = { element, box: element.closest('.ahk-f-approve') }
  }
  // Leaving the window blurs too, and leaves the focus where it was.
  const left = ({ target: element }: FocusEvent<HTMLElement>) => {
    if (document.activeElement !== element) focused.current = null
  }

  return (
    <div ref={outer} tabIndex={-1} className="ahk-f-start" role="group" aria-label={say.area} onFocus={gained} onBlur={left} data-testid="factory-start">
      <span className="ahk-hidden" role="status" data-testid="factory-start-ready">
        {ready.length ? say.ready(targets(ready)) : ''}
      </span>
      {starting.length === 0 ? null : denied ? (
        <div className="ahk-f-wait" role="status" data-testid="factory-start-denied">
          <NotApproved words={words} />
        </div>
      ) : thrown ? (
        <Failure role="status" data-testid="factory-start-unread">
          {boxes.length ? say.stale : `${say.unread} ${said(thrown, words, base)}`}
        </Failure>
      ) : reading ? (
        <Loading role="status" data-testid="factory-start-reading">
          {say.reading}
        </Loading>
      ) : null}
      {boxes.map((box) => (
        <StartBox key={box.run.ref!.id} box={box} place={place(box.run)} target={target(box.run)} dead={!!status && !status.alive} words={words} onAllow={() => void allow(box.run.ref!.id, box.question)} />
      ))}
      {fallback ? (
        <div className="ahk-f-wait" role="status" data-testid="factory-detail-start">
          <p>{say.fallback}</p>
          {boxes.length ? <p data-testid="factory-start-others">{say.noButtonFor(targets(others))}</p> : null}
        </div>
      ) : starting.length && !boxes.length && !denied && !reading ? (
        <p className="ahk-note" data-testid="factory-detail-start">
          {words.now.startHint}
        </p>
      ) : null}
    </div>
  )
}

function NotApproved({ words }: { words: FactoryWords }) {
  return (
    <p>
      {words.approval.notApproved}{' '}
      <a className="ahk-f-link" href={APP_PAGE}>
        {words.approval.appPage}
      </a>
    </p>
  )
}

interface StartBoxProps {
  box: Box
  /** The unit and the stage, and the same with the role. */
  place: string
  target: string
  /** The factory is known not to run. */
  dead: boolean
  words: FactoryWords
  onAllow: () => void
}

function StartBox({ box: { run, question, says, http, button }, place, target, dead, words, onAllow }: StartBoxProps) {
  const say = words.approval
  const heading = useId()
  // Characters only: the text is another program's, and holds what a request says. What is sent back is as it came.
  const parts = ([['question', question.text], ['input', question.input], ['purpose', question.purpose]] as const).filter(([name, text]) => name === 'question' || text).map(([name, text]) => ({ name, ...marked(text) }))
  const hidden = parts.reduce((sum, part) => sum + part.hidden, 0)
  const failed = says === 'already' || says === 'notFound' || says === 'forbidden' || says === 'notApproved' || says === 'unknown'
  return (
    <div className="ahk-f-approve" role="group" aria-labelledby={heading} data-testid={`factory-start-${run.id}`}>
      <h3 id={heading}>{say.heading(place)}</h3>
      <dl className="ahk-f-facts">
        <dt>{words.detail.runRole}</dt>
        <dd className="ahk-mono">{run.role}</dd>
        <dt>{words.detail.runStage}</dt>
        <dd>
          {nameOf(words.stage, run.stage)}
          {run.attempt > 1 ? ` (${words.detail.runAttempt(run.attempt)})` : ''}
        </dd>
        {run.unit_id ? (
          <>
            <dt>{words.detail.eventUnit}</dt>
            <dd className="ahk-mono">{run.unit_id}</dd>
          </>
        ) : null}
      </dl>
      {hidden ? (
        <p className="ahk-warn" data-testid={`factory-start-hidden-${run.id}`}>
          {words.hidden.count(hidden)}
        </p>
      ) : null}
      {parts.map(({ name, value }) => (
        <div key={name}>
          <p className="ahk-f-ask">{say[name]}</p>
          <pre className="ahk-pre ahk-f-text" role="region" aria-label={`${say[name]}: ${target}`} tabIndex={0} data-testid={`factory-start-${name}-${run.id}`}>
            <bdi dir="ltr">{value}</bdi>
          </pre>
        </div>
      ))}
      <p className="ahk-note">{say.cut}</p>
      {button ? <p>{say.final}</p> : null}
      {button && dead ? (
        <p className="ahk-warn" data-testid={`factory-start-dead-${run.id}`}>
          {say.deadBefore}
        </p>
      ) : null}
      {/* There from the beginning, so that a screen reader says what is put into it. */}
      <div role="status" tabIndex={-1} className="ahk-f-says" data-says={(says && !failed) || undefined} data-testid={`factory-start-says-${run.id}`}>
        {says && !failed ? (
          <p className="ahk-notice" data-tone={says === 'allowed' ? 'ok' : undefined}>
            {says === 'allowed' && dead ? say.allowedDead : say[says]}
          </p>
        ) : null}
      </div>
      {failed ? (
        <div key={says} role="alert" tabIndex={-1} className="ahk-notice ahk-f-says" data-tone="error" data-says={says} data-testid={`factory-start-failed-${run.id}`}>
          {says === 'notApproved' ? (
            <NotApproved words={words} />
          ) : (
            <p>
              {say[says]}
              {says === 'unknown' && http ? say.http(http) : ''}
            </p>
          )}
        </div>
      ) : null}
      {button ? (
        <div className="ahk-foot">
          {/* Keyed by the asking: a press begun on one question never lands on the button of the next. */}
          <Btn key={question.instance} primary busy={button === 'sending'} aria-label={`${button === 'sending' ? say.sending : say.allow}: ${target}`} onClick={onAllow} data-testid={`factory-start-allow-${run.id}`}>
            {button === 'sending' ? say.sending : say.allow}
          </Btn>
        </div>
      ) : null}
    </div>
  )
}
