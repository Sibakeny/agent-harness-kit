// What the QA pages share: the five stages in board order, the target and the
// verdict in words, where each stage stands and why a due one waits (the marks
// of a list row, docs/factory.md section 17.15), what a run is doing now, the
// factory's own sign of life, and the factory's own copies of the report and of
// the pull request's text, read and shown like the plan.

import { useMemo, useState } from 'react'
import type { FactoryStatus, QaRun, QaStage, QaStageState, QaText, QaTextOf, Stage, StageRun, TextStatus } from '../factoryTypes'
import { Failure, Loading } from '../Screen'
import { clock, type Words } from '../words'
import type { FactoryClient } from './api'
import { marked } from './marked'
import { at, isLive, runAsks, said, STAGE_ROLE, useEvery, useInOrder, type Tone } from './parts'
import { nameOf, type FactoryWords } from './words'

/** The five stages of a QA run in board order (docs/factory.md, section 17.2): the three of phase 1, then the two of phase 2. */
export const QA_BOARD: readonly Stage[] = ['qa_function', 'qa_security', 'qa_release', 'qa_experience', 'qa_acceptance']

/** The first twelve characters of a commit, as the QA pages say a head (section 17.10). */
export const shortHead = (sha: string) => sha.slice(0, 12)

/** The most a target may be, as the backend takes it (`MAX_QA_TARGET` in backend/factory/model.py). */
export const MAX_TARGET = 200

/** What is wrong with a target, before it is sent: the same rules as `check_qa_target` in backend/factory/model.py, said with the field. */
export function checkTarget(target: string): 'needTarget' | 'badTarget' | null {
  if (!target) return 'needTarget'
  if (!/^[A-Za-z0-9#._/-]{1,200}$/.test(target)) return 'badTarget'
  if (target.startsWith('/') || target.startsWith('-') || target.endsWith('/') || target.includes('..') || target.includes('@')) return 'badTarget'
  return null
}

/** The target in words: the pull request by its number, the tag by its name, or the branch or commit as it was given. */
export function targetOf(run: QaRun, words: FactoryWords): string {
  const { source } = run
  if (source.pr_number !== null) return words.qa.pr(source.pr_number)
  if (source.tag) return words.qa.tag(source.tag)
  return source.ref || shortHead(run.head)
}

/** The whole run's verdict in words and its tone: the report's, or that there is none yet, or none at all for a cancelled run. */
export function verdictOf(run: QaRun, words: FactoryWords): { text: string; tone: Tone } {
  if (run.verdict) return { text: nameOf(words.qaVerdict, run.verdict), tone: run.verdict === 'READY' ? 'ok' : 'warn' }
  if (run.state === 'cancelled') return { text: words.qa.noVerdictEver, tone: 'muted' }
  return { text: words.qa.noVerdict, tone: 'muted' }
}

/** The answer's own time in seconds, for how long something has been going; the page's clock when the answer has none that can be read. */
export const secondsOf = (now: string | null | undefined) => {
  const parsed = now ? Date.parse(now) / 1000 : Number.NaN
  return Number.isFinite(parsed) ? parsed : Date.now() / 1000
}

/** A live run in one sentence: the stage, the role and the time so far, or that it waits to start (for the person, where `status` says so). */
export function liveSays(one: StageRun, words: FactoryWords, nowSeconds: number, status: FactoryStatus | null): string {
  const stage = nameOf(words.stage, one.stage)
  if (one.status === 'running') return words.now.running(stage, one.role, words.time.duration(Math.max(0, nowSeconds - one.started_at)))
  return runAsks(one, status) ? words.now.asking(stage, one.role) : words.now.starting(stage, one.role)
}

/**
 * What a QA run is doing now: the live runs' stages, roles and time so far, else the stages due and the roles that will run
 * them, else the state's word. `now` is the answer's own time, `status` says whether a start waits for the person.
 */
export function qaNowOf(run: QaRun, stages: Stage[], words: FactoryWords, now: string, status: FactoryStatus | null): string {
  const live = run.runs.filter(isLive)
  if (live.length) return live.map((one) => liveSays(one, words, secondsOf(now), status)).join(' / ')
  if (run.state === 'needs_attention') return words.now.stopped
  if (stages.length) return [...new Set(stages)].map((stage) => words.now.due(nameOf(words.stage, stage), Object.hasOwn(STAGE_ROLE, stage) ? STAGE_ROLE[stage] : '')).join(' / ')
  if (run.state === 'received') return words.now.received
  return words.now.nothing
}

/**
 * Where each of the five stages stands: the backend's `board` (section 17.15), or one worked out from the run for a backend
 * from before it. That one knows no reason for a wait: the factory writes those down, and an older one does not.
 */
export function boardOf(run: QaRun, board: QaStage[] | undefined, stages: readonly Stage[] = []): QaStage[] {
  if (board && board.length) return board
  const verdicts = new Map(run.verdicts.map((one) => [one.stage, one.verdict]))
  const over = run.state === 'reported' || run.state === 'cancelled' || run.state === 'needs_attention'
  return QA_BOARD.map((stage) => {
    const runs = run.runs.filter((one) => one.stage === stage)
    const last = runs.at(-1)
    const verdict = verdicts.get(stage) ?? null
    const state: QaStageState = last && isLive(last) ? (last.status === 'running' ? 'running' : 'starting') : verdict || last?.status === 'finished' ? 'finished' : !over && stages.includes(stage) ? 'waiting' : last ? 'failed' : 'not_yet'
    return { stage, state, verdict, attempt: runs.length, status: last?.status ?? null, started_at: last?.started_at ?? null, ended_at: last?.ended_at ?? null, waiting: null, waiting_since: null }
  })
}

/** The newest moment anything of a run happened: an event, the start of a role, the end of a role. */
export function lastMoveOf(run: QaRun): number {
  const times = [run.created_at, ...run.events.map((one) => one.at), ...run.runs.flatMap((one) => [one.started_at, one.ended_at ?? one.started_at])]
  return Math.max(...times.filter((time) => typeof time === 'number' && Number.isFinite(time)))
}

/** The sentence that says why a due stage waits: the factory's reason in words, or that its next round says, or a reason this page has no words for. */
export function waitSays(place: QaStage, words: FactoryWords): { what: string; short: string; unknown: boolean } {
  if (place.waiting === null) return { ...words.qa.waitNext, unknown: false }
  if (Object.hasOwn(words.qaWait, place.waiting)) return { ...words.qaWait[place.waiting], unknown: false }
  return { ...words.qa.waitUnknown, unknown: true }
}

/** What a mark says beside the stage's short name, by its state: the verdict, the time so far, why it waits, how the last run ended. */
export function markSays(place: QaStage, nowSeconds: number, words: FactoryWords): string {
  switch (place.state) {
    case 'finished':
      return place.verdict ?? words.qaStageState.finished
    case 'running':
      return place.started_at === null ? words.qaStageState.running : words.time.duration(Math.max(0, nowSeconds - place.started_at))
    case 'starting':
      return words.qaStageState.starting
    case 'waiting':
      return waitSays(place, words).short
    case 'failed':
      return place.status ? nameOf(words.runStatus, place.status) : words.qaStageState.failed
    default:
      return ''
  }
}

/** The tone of a stage's state, for its badge in the detail's table. */
export function placeTone(state: QaStageState): Tone {
  return state === 'finished' ? 'ok' : state === 'running' || state === 'starting' ? 'aim' : state === 'failed' ? 'warn' : state === 'waiting' ? 'plain' : 'muted'
}

/** The glyph of each look, beside the word: the four looks are never told apart by colour alone. */
const GLYPH: Record<QaStageState, string> = { not_yet: '·', waiting: '○', starting: '●', running: '●', finished: '✓', failed: '✕' }

/**
 * The five stages of a run as small marks in board order, under its title on the list: a glyph, the stage's short name and
 * what the mark says (`markSays`). Each is one sentence to a screen reader. The time so far is the answer's `now` against
 * the start, and the list is read again every few seconds.
 */
export function QaMarks({ run, board, now, words, testId }: { run: QaRun; board: QaStage[]; now: string; words: FactoryWords; testId: string }) {
  const nowSeconds = secondsOf(now)
  return (
    <ol className="ahk-f-marks" aria-label={words.qa.marks(targetOf(run, words))} data-testid={testId}>
      {board.map((place) => {
        const says = markSays(place, nowSeconds, words)
        const state = nameOf(words.qaStageState, place.state)
        const whole = `${nameOf(words.stage, place.stage)}: ${state}${says && says !== state ? ` (${says})` : ''}`
        const glyph = place.state === 'finished' && place.verdict === 'NOT-READY' ? GLYPH.failed : GLYPH[place.state] ?? GLYPH.not_yet
        return (
          <li key={place.stage} data-state={place.state} data-verdict={place.verdict ?? undefined} title={whole} aria-label={whole} data-testid={`${testId}-${place.stage}`}>
            <span className="ahk-f-mark-glyph" aria-hidden="true">
              {glyph}
            </span>
            <span className="ahk-f-mark-name">{nameOf(words.qaStageShort, place.stage)}</span>
            {says ? <span className="ahk-f-mark-says">{says}</span> : null}
          </li>
        )
      })}
    </ol>
  )
}

/** The clock time of an epoch, as the page says a time of day. */
export const clockOf = (epoch: number, base: Words) => clock(new Date(epoch * 1000).toISOString(), base)

/** Under the marks: when the run last moved, as a time of day and how long ago. */
export function LastMove({ run, now, words, base, testId }: { run: QaRun; now: string; words: FactoryWords; base: Words; testId: string }) {
  const moved = lastMoveOf(run)
  if (!Number.isFinite(moved)) return null
  return (
    <div className="ahk-f-sub ahk-f-moved" data-testid={testId}>
      {words.qa.lastMove(clockOf(moved, base), words.time.ago(words.time.duration(Math.max(0, secondsOf(now) - moved))))}
    </div>
  )
}

/**
 * The factory's own sign of life, over the list and the detail: the time of its last round and how long ago that was, from
 * the status the page reads anyway. When the backend says the process is not alive (its last round is older than three
 * rounds, or it wrote its end), the line is in the warning colour and says the factory may have stopped, unless the page
 * has the `NotRunning` notice on it (`banner`): then that one warns, and this line keeps to the time.
 */
export function FactoryPulse({ status, now, words, base, testId, banner = false }: { status: FactoryStatus | null; now: string | null; words: FactoryWords; base: Words; testId: string; banner?: boolean }) {
  if (!status) return null
  if (status.last_tick === null) {
    return (
      <p className="ahk-note ahk-f-pulse" data-alive="false" data-testid={testId}>
        {words.qa.lastRoundNever}
      </p>
    )
  }
  const ago = words.time.ago(words.time.duration(Math.max(0, secondsOf(now) - status.last_tick)))
  const warns = !status.alive && !banner
  return (
    <p className={warns ? 'ahk-note ahk-f-pulse ahk-warn' : 'ahk-note ahk-f-pulse'} role={warns ? 'status' : undefined} data-alive={status.alive ? 'true' : 'false'} data-testid={testId}>
      {words.qa.lastRound(clockOf(status.last_tick, base), ago)}
      {warns ? <strong> · {words.qa.maybeStopped}</strong> : null}
    </p>
  )
}

/** When a stage's last run started, or nothing. */
export const startedText = (place: QaStage, base: Words) => (place.started_at === null ? null : at(place.started_at, base))

/** How long a stage took, or has been going, or has waited; null where there is nothing to count yet. */
export function elapsedText(place: QaStage, nowSeconds: number, words: FactoryWords): string | null {
  const { state, started_at, ended_at, waiting_since } = place
  if (state === 'starting') return words.time.notYet
  if (state === 'running' && started_at !== null) return words.time.soFar(words.time.duration(Math.max(0, nowSeconds - started_at)))
  if ((state === 'finished' || state === 'failed') && started_at !== null) return words.time.duration(Math.max(0, (ended_at ?? nowSeconds) - started_at))
  if (state === 'waiting' && waiting_since !== null) return words.qa.waitedFor(words.time.duration(Math.max(0, nowSeconds - waiting_since)))
  return null
}

/** A run's answer as a page may show it: every text with its marks (`marked.ts`), and the lists a broken one left out put back empty. */
export function filledQa<T extends { run: QaRun }>(answer: T): T {
  const plain = marked(answer).value
  const { run } = plain
  return { ...plain, run: { ...run, runs: run.runs ?? [], events: run.events ?? [], verdicts: run.verdicts ?? [] } }
}

export interface QaTextRead {
  /** `recorded` is the only one with a text to read; `reading` and `failed` are the page's own. */
  state: Exclude<TextStatus, 'changed'> | 'reading' | 'failed'
  parts: { name: string; text: string; lines: number; hidden: number }[]
  /** How many marks all parts have together (`marked.ts`). */
  hidden: number
  thrown: unknown
}

/** Lines as a person counts them: the end of the last one starts no new one. */
const linesOf = (text: string) => (text.match(/\n/g)?.length ?? 0) + (text.endsWith('\n') ? 0 : 1)

/**
 * The report of a run, or the text of its pull request or tag, read while `on` until it is there, and then left alone: the
 * factory writes each once. The backend marks what a person would not see; the page marks once more, which changes
 * nothing in a text already marked, and counts.
 */
export function useQaText(client: FactoryClient, id: string, of: QaTextOf, on: boolean): QaTextRead {
  const [answer, setAnswer] = useState<QaText | null>(null)
  const [thrown, setThrown] = useState<unknown>(null)
  const begin = useInOrder()
  const recorded = answer?.status === 'recorded' && !!answer.parts && Object.keys(answer.parts).length > 0 && Object.values(answer.parts).every((part) => typeof part === 'string')
  useEvery(
    on && !recorded,
    async () => {
      const lands = begin()
      try {
        const next = await client.qaText(id, of)
        if (!lands()) return
        setAnswer(next)
        setThrown(null)
      } catch (error) {
        if (lands()) setThrown(error ?? new Error('unknown'))
      }
    },
    [client, id, of],
  )
  // Worked out once for a text: a report can be long, and the page is drawn again every few seconds.
  const parts = useMemo(
    () =>
      recorded
        ? Object.entries(answer.parts).map(([name, part]) => {
            const { value, hidden } = marked(part)
            return { name, text: value, lines: linesOf(value), hidden }
          })
        : [],
    [recorded, answer],
  )
  if (recorded) return { state: 'recorded', parts, hidden: parts.reduce((sum, part) => sum + part.hidden, 0), thrown: null }
  const without = (state: QaTextRead['state']): QaTextRead => ({ state, parts: [], hidden: 0, thrown })
  if (thrown) return without('failed')
  if (!answer) return without('reading')
  if (answer.status === 'recorded') return without('unreadable')
  return without(answer.status === 'none' || answer.status === 'unreadable' ? answer.status : 'unreadable')
}

/** The text in its parts, each under its name, or why it cannot be shown. A part is a `pre`: characters only, no HTML and no links, and a mark for each one that is hidden. */
export function QaWholeText({ of, read, words, base }: { of: QaTextOf; read: QaTextRead; words: FactoryWords; base: Words }) {
  const { state, parts, thrown } = read
  const testId = `factory-qa-text-${of}`
  if (state === 'reading') {
    return (
      <Loading data-state={state} data-testid={testId}>
        {words.text.reading}
      </Loading>
    )
  }
  if (state !== 'recorded') {
    const why = state === 'failed' ? `${said(thrown, words, base)} ${words.text.again}` : state === 'none' ? (of === 'report' ? words.qa.noReport : words.qa.textNone) : words.qa.textUnreadable
    return (
      <Failure role="status" data-state={state} data-testid={testId}>
        {why}
      </Failure>
    )
  }
  return (
    <div data-state={state} data-testid={testId}>
      {parts.map(({ name, text, lines, hidden }) => {
        const label = nameOf(words.text.parts, name)
        return (
          <details key={name} className="ahk-planfile" open data-testid={`${testId}-${name}`}>
            <summary>
              <strong>{label}</strong>
              {lines > 1 ? <span className="ahk-f-sub"> {words.text.lines(lines)}</span> : null}
              {hidden ? <span className="ahk-warn"> {words.hidden.count(hidden)}</span> : null}
            </summary>
            <pre className="ahk-pre ahk-f-text" role="region" aria-label={label} tabIndex={0}>
              {text}
            </pre>
          </details>
        )
      })}
    </div>
  )
}
