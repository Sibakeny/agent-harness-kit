// The questions Kiro Crew asks before it starts a role, and the person's yes to one of them. This is the one file that
// calls the dashboard's approvals: its permission reaches every question on the machine, not only the factory's, so what
// keeps the app to its own runs is the code here. `questions` drops every other question before the page sees it, and
// `questionOf` says which one, if any, belongs to a run. Nothing here refuses, and nothing calls `allow` by itself.

import type { AppApi } from '@kirocrew/app-sdk'
import type { QaRun, Request, StageRun } from '../factoryTypes'
import { FOUND, STAGE_ROLE } from './parts'

const APPROVALS = '/api/approvals'

/** The first `APP_SDK_LEVEL` at which a permission with a `*` inside its path works, as the one for `allow` has. */
export const APPROVALS_LEVEL = 23

/** One question as Kiro Crew gives it (read in 0.16.1): the texts as they came, not yet marked for showing. */
export interface Question {
  id: string
  /** A name for this asking alone: the same id can be asked about again. Empty when Kiro Crew gave none. */
  instance: string
  source: string
  /** The session that asked; empty for a run without one, and sent back even then. */
  slot: string
  text: string
  input: string
  purpose: string
  at: number | null
}

export interface ApprovalsClient {
  /** The questions about these runs only. */
  questions(runIds: readonly string[]): Promise<Question[]>
  /** Allow the one question that was shown. Called from the press of a person, and from nowhere else. */
  allow(question: Question, responseId: string): Promise<void>
}

const questionId = (runId: string) => `spawn:${runId}`
const text = (value: unknown) => (typeof value === 'string' ? value : '')

export function approvalsClient(api: Pick<AppApi, 'get' | 'post'>): ApprovalsClient {
  return {
    async questions(runIds) {
      const answer = await api.get<unknown>(APPROVALS)
      if (!Array.isArray(answer)) throw new Error('the answer is not a list of questions')
      const ours = new Set(runIds.map(questionId))
      return (answer as (Record<string, unknown> | null)[])
        .filter((one) => ours.has(text(one?.id)))
        .map((one) => ({
          id: text(one!.id),
          instance: text(one!.instance),
          source: text(one!.source),
          slot: text(one!.slot),
          text: text(one!.tool),
          input: text(one!.tool_input),
          purpose: text(one!.tool_purpose),
          at: typeof one!.ts === 'number' ? one!.ts : null,
        }))
    },
    async allow({ id, slot, instance }, responseId) {
      // Named by its instance, so a question that took this one's place is not answered: Kiro Crew says 404.
      const target = new URLSearchParams({ origin: 'coordinator', slot, instance })
      const answer = await api.post<{ ok?: unknown } | null>(`${APPROVALS}/${encodeURIComponent(id)}/approve?${target}`, { response_id: responseId })
      if (answer?.ok !== true) throw new Error('the answer does not say that the run was allowed')
    },
  }
}

/** A name for one press: sent again with it, a press that did arrive is answered as the same one. (`randomUUID` is missing on a dashboard opened over plain http.) */
export const newResponseId = () => Array.from(crypto.getRandomValues(new Uint8Array(16)), (byte) => byte.toString(16).padStart(2, '0')).join('')

/**
 * The question that asks about this run, or null when that is not certain; then there is no button. The question names no
 * role. What ties it to one is the id, which the factory got as the answer to starting that role; so a run it only found by
 * the first line of its task (`FOUND`) has none. That line has to say the same request, unit, stage and attempt as the
 * record, and the record's role has to be the one that stage has. A QA run's line has `-` where a request's has the unit
 * (`Factory run: <run id>/-/<stage>/<attempt>`), which is what `unit_id` null gives.
 */
export function questionOf(request: Pick<Request | QaRun, 'id'>, run: StageRun, questions: readonly Question[]): Question | null {
  if (run.status !== 'starting' || !run.ref?.id || run.note.includes(FOUND)) return null
  const same = questions.filter(({ id }) => id === questionId(run.ref!.id))
  if (same.length !== 1) return null
  const [question] = same
  if (question.source !== 'subagent' || !question.instance) return null
  // A sentence of Kiro Crew's own may stand before the call. The label is the whole first line of the task (`label` in backend/factory/runner.py).
  const task = question.text.split('spawn_run(').slice(1).join('spawn_run(')
  const label = `Factory run: ${request.id}/${run.unit_id ?? '-'}/${run.stage}/${run.attempt}`
  if (!task.startsWith(label) || !/^(\s|\)?$)/.test(task.slice(label.length))) return null
  return Object.hasOwn(STAGE_ROLE, run.stage) && STAGE_ROLE[run.stage] === run.role ? question : null
}
