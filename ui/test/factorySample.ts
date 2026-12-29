// A factory client that answers from the example files in tests/fixtures/factory/api,
// read as they are (never copied), and records every call. A test overrides the
// answers it needs.

import type { FactoryClient } from '../src/factory/api'
import type { ActionAccepted, ActionList, FactoryStatus, QaDetail, QaList, QaText, RequestDetail, RequestList, RequestText, Settings, TextOf } from '../src/factoryTypes'

const EXAMPLES = import.meta.glob<unknown>('../../tests/fixtures/factory/api/*.json', { eager: true, import: 'default' })

/** One example file, as a fresh copy a test may change. */
export function example<T>(name: string): T {
  const found = Object.entries(EXAMPLES).find(([path]) => path.endsWith(`/${name}`))
  if (!found) throw new Error(`no example ${name}`)
  return structuredClone(found[1]) as T
}

/** What the backend throws for a refusal: a status and the unparsed `{error, message}` body, as the dashboard's client throws it. */
export function refusal(status: number, error: string, message: string): Error & { status: number; body: string } {
  return Object.assign(new Error(`HTTP ${status}`), { status, body: JSON.stringify({ error, message }) })
}

export interface Call {
  name: keyof FactoryClient
  args: unknown[]
}

/** The example answers, with `over` replacing any of them; `calls` records every call in order. */
export function fakeFactory(over: Partial<FactoryClient> = {}): { client: FactoryClient; calls: Call[] } {
  const calls: Call[] = []
  const accepted = (kind: string, request_id: string | null, data: object = {}, qa_run_id: string | null = null): ActionAccepted => {
    const answer = example<ActionAccepted>('action-accepted.json')
    return { action: { ...answer.action, kind: kind as ActionAccepted['action']['kind'], request_id, data: { ...data }, qa_run_id } }
  }
  // The request last answered: its texts are the ones it records, as the backend gives them out.
  let request: RequestDetail['request'] | null = null
  const defaults: FactoryClient = {
    async requests() {
      return example<RequestList>('requests.json')
    },
    async detail(id) {
      const whole = example<RequestDetail>('request-detail.json')
      if (whole.request.id === id) return whole
      // The other requests of the list, whole: no outcomes yet.
      const row = example<RequestList>('requests.json').requests.find((one) => one.request.id === id)
      if (!row) throw refusal(404, 'not_found', 'no such request')
      return { now: whole.now, request: row.request, folder_path: whole.folder_path.replace(whole.request.folder, row.request.folder), cost: row.cost, current: row.current, outcomes: [] }
    },
    async text(id, of) {
      return textOf(of, of === 'plan' ? (request?.plan_hash ?? null) : ((request?.frozen ?? request?.input)?.hash ?? null), id)
    },
    async create(body) {
      return accepted('create', null, body)
    },
    async approve(id) {
      return accepted('approve', id)
    },
    async resume(id) {
      return accepted('resume', id)
    },
    async cancel(id) {
      return accepted('cancel', id)
    },
    async settings() {
      return example<Settings>('settings.json')
    },
    async saveSettings(changes) {
      return accepted('settings', null, changes)
    },
    async status() {
      return example<FactoryStatus>('status.json')
    },
    async actions() {
      return example<ActionList>('actions.json')
    },
    // The QA mode: the three runs of the example list, the reported one whole, and its report.
    async qa() {
      return example<QaList>('qa-list.json')
    },
    async qaDetail(id) {
      const whole = example<QaDetail>('qa-detail.json')
      if (whole.run.id === id) return whole
      // The other runs of the list, whole: no report and no outcomes yet.
      const row = example<QaList>('qa-list.json').runs.find((one) => one.run.id === id)
      if (!row) throw refusal(404, 'not_found', 'no such QA run')
      return { now: whole.now, run: row.run, folder_path: whole.folder_path.replace(whole.run.folder, row.run.folder), cost: row.cost, stages: row.stages, has_report: false, outcomes: [], report: null, report_error: null, board: row.board }
    },
    async qaText(id, of) {
      const report = example<QaText>('qa-text.json')
      if (of === 'report') return report.id === id ? report : { id, of, status: 'none', parts: {} }
      return { id, of, status: 'recorded', parts: { title: 'Show the cost of each request on the list', body: 'The list shows what each request cost so far.\n' } }
    },
    async qaCreate(body) {
      return accepted('qa_create', null, body)
    },
    async qaCancel(id) {
      return accepted('qa_cancel', null, {}, id)
    },
    async qaResume(id) {
      return accepted('qa_resume', null, {}, id)
    },
  }
  const client = Object.fromEntries(
    (Object.keys(defaults) as (keyof FactoryClient)[]).map((name) => [
      name,
      (...args: unknown[]) => {
        calls.push({ name, args })
        const answer = ((over[name] ?? defaults[name]) as (...given: unknown[]) => Promise<unknown>)(...args)
        if (name === 'detail') void answer.then((whole) => (request = (whole as RequestDetail).request), () => undefined)
        return answer
      },
    ]),
  ) as unknown as FactoryClient
  return { client, calls }
}

/** A recorded text with this hash, or `none` without one. */
export function textOf(of: TextOf, hash: string | null, id = 'req-0123456789ab'): RequestText {
  if (hash === null) return { id, of, status: 'none', hash: null, parts: {} }
  const plan = example<RequestText>('request-text.json')
  return { ...plan, id, of, hash, parts: of === 'plan' ? plan.parts : { title: 'Show the cost', body: '## What and why\nI want to see it.\n' } }
}

/** An `actions()` answer with nothing in the inbox. The example one has an approval waiting, which the detail page of that request picks up. */
export const NO_ACTIONS: ActionList = { pending: [], settled: [] }

/** A `status()` answer of a factory that runs, or of one that does not. */
export const running = (alive: boolean): FactoryStatus => ({ ...example<FactoryStatus>('status.json'), alive })

/** A promise to settle by hand, for answers that arrive late or out of order. */
export function later<T>(): { promise: Promise<T>; resolve: (value: T) => void } {
  let resolve!: (value: T) => void
  const promise = new Promise<T>((done) => {
    resolve = done
  })
  return { promise, resolve }
}

/** An `actions()` answer in which the example action has been taken (or refused) with `code`. */
export function settledAs(ok: boolean, code: string, request_id: string | null = 'req-ba9876543210'): ActionList {
  const list = example<ActionList>('actions.json')
  const [pending] = list.pending
  return { pending: [], settled: [{ action_id: pending.id, at: pending.at + 60, ok, request_id, code, qa_run_id: null }, ...list.settled] }
}
