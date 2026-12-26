// What the QA pages share: the five stages in board order, the target and the
// verdict in words, what a run is doing now, and the factory's own copies of
// the report and of the pull request's text, read and shown like the plan.

import { useMemo, useState } from 'react'
import type { FactoryStatus, QaRun, QaText, QaTextOf, Stage, TextStatus } from '../factoryTypes'
import { Failure, Loading } from '../Screen'
import type { Words } from '../words'
import type { FactoryClient } from './api'
import { marked } from './marked'
import { isLive, runAsks, said, STAGE_ROLE, useEvery, useInOrder, type Tone } from './parts'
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

/**
 * What a QA run is doing now: the live runs' stages, roles and time so far, else the stages due and the roles that will run
 * them, else the state's word. `now` is the answer's own time, `status` says whether a start waits for the person.
 */
export function qaNowOf(run: QaRun, stages: Stage[], words: FactoryWords, now: string, status: FactoryStatus | null): string {
  const live = run.runs.filter(isLive)
  if (live.length) {
    return live
      .map((one) => {
        const stage = nameOf(words.stage, one.stage)
        const went = Date.parse(now) / 1000 - one.started_at
        if (one.status === 'running') return words.now.running(stage, one.role, Number.isFinite(went) ? words.time.duration(Math.max(0, went)) : '')
        return runAsks(one, status) ? words.now.asking(stage, one.role) : words.now.starting(stage, one.role)
      })
      .join(' / ')
  }
  if (run.state === 'needs_attention') return words.now.stopped
  if (stages.length) return [...new Set(stages)].map((stage) => words.now.due(nameOf(words.stage, stage), Object.hasOwn(STAGE_ROLE, stage) ? STAGE_ROLE[stage] : '')).join(' / ')
  if (run.state === 'received') return words.now.received
  return words.now.nothing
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
