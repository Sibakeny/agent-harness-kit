// Calls to the factory's routes of this app's backend, through the dashboard's proxy.
// Every route is under /api/factory (docs/factory.md, the pages section); every
// refusal is `{error, message}` like the other routes, so the page's `failure`
// reads it.

import type { AppApi } from '@kirocrew/app-sdk'
import type { ActionAccepted, ActionList, ApproveBody, CreateBody, FactoryStatus, QaBody, QaDetail, QaList, QaText, QaTextOf, RequestBody, RequestDetail, RequestList, RequestText, Settings, SettingsBody, TextOf } from '../factoryTypes'

const BASE = '/apps/agent-harness-kit/api/factory'

/** The most the backend takes in one call (`MAX_BODY_BYTES` in backend/server.py). */
export const MAX_SENT_BYTES = 64 * 1024

/** How large a body is as the backend counts it: the bytes of the whole JSON that is sent, not letters. A Japanese letter is three, a line break two. */
export const sentBytes = (body: object) => new TextEncoder().encode(JSON.stringify(body)).length

export interface FactoryClient {
  requests(): Promise<RequestList>
  detail(id: string): Promise<RequestDetail>
  /** The whole plan, or the request's title and body, checked by the backend against the hash the factory recorded. */
  text(id: string, of: TextOf): Promise<RequestText>
  /** A request made on the page. The answer is the action as the inbox holds it; the outcome comes later, in `actions()`. */
  create(body: CreateBody): Promise<ActionAccepted>
  /** `planHash` is the `plan_hash` of the plan on screen when the button was pressed: the factory refuses the approval of another plan (`plan_changed`). */
  approve(id: string, planHash: string): Promise<ActionAccepted>
  resume(id: string): Promise<ActionAccepted>
  cancel(id: string): Promise<ActionAccepted>
  settings(): Promise<Settings>
  /** Only the fields that change. Saved by the resident process, so the answer is an action, not the settings. */
  saveSettings(changes: SettingsBody): Promise<ActionAccepted>
  status(): Promise<FactoryStatus>
  actions(): Promise<ActionList>
  // The QA mode (docs/factory.md, section 17.10): the runs, one whole, its texts, and the three buttons.
  /** Every QA run, those that need a person first, then the newest first: the backend orders them. */
  qa(): Promise<QaList>
  qaDetail(id: string): Promise<QaDetail>
  /** The composed report, or the text of the pull request or tag the run is of; the factory's own copies, hidden characters marked. */
  qaText(id: string, of: QaTextOf): Promise<QaText>
  /** Run QA on a pull request (`#12` or `12`), a tag, a branch or a commit. The outcome names the run, in `actions()`. */
  qaCreate(body: QaBody): Promise<ActionAccepted>
  qaCancel(id: string): Promise<ActionAccepted>
  qaResume(id: string): Promise<ActionAccepted>
}

/**
 * These routes are there whatever the factory holds, so "not found" can only come from a backend that is older than this
 * page: the app was updated and Kiro Crew still runs the one from before. Said under a name of its own, since the plain
 * "not found" leaves the person with nothing to do. The routes that name a request keep it: there it can be the request.
 */
async function there<T>(answer: Promise<T>): Promise<T> {
  try {
    return await answer
  } catch (error) {
    if ((error as { status?: unknown } | null)?.status !== 404) throw error
    throw Object.assign(new Error('no such route'), { status: 404, body: JSON.stringify({ error: 'backend_too_old' }) })
  }
}

export function factoryClient(api: Pick<AppApi, 'get' | 'post'>): FactoryClient {
  return {
    requests: () => there(api.get<RequestList>(`${BASE}/requests`)),
    detail: (id) => api.get<RequestDetail>(`${BASE}/requests/detail?${new URLSearchParams({ id })}`),
    // Asked only for a request whose detail was just read, so it is the route that is missing.
    text: (id, of) => there(api.get<RequestText>(`${BASE}/requests/text?${new URLSearchParams({ id, of })}`)),
    create: (body) => there(api.post<ActionAccepted>(`${BASE}/requests`, body)),
    approve: (id, planHash) => api.post<ActionAccepted>(`${BASE}/requests/approve`, { id, plan_hash: planHash } satisfies ApproveBody),
    resume: (id) => api.post<ActionAccepted>(`${BASE}/requests/resume`, { id }),
    cancel: (id) => api.post<ActionAccepted>(`${BASE}/requests/cancel`, { id }),
    settings: () => there(api.get<Settings>(`${BASE}/settings`)),
    saveSettings: (changes) => there(api.post<ActionAccepted>(`${BASE}/settings`, changes)),
    status: () => there(api.get<FactoryStatus>(`${BASE}/status`)),
    actions: () => there(api.get<ActionList>(`${BASE}/actions`)),
    qa: () => there(api.get<QaList>(`${BASE}/qa`)),
    qaDetail: (id) => api.get<QaDetail>(`${BASE}/qa/detail?${new URLSearchParams({ id })}`),
    // Asked only for a run whose detail was just read, so it is the route that is missing.
    qaText: (id, of) => there(api.get<QaText>(`${BASE}/qa/text?${new URLSearchParams({ id, of })}`)),
    qaCreate: (body) => there(api.post<ActionAccepted>(`${BASE}/qa`, body)),
    qaCancel: (id) => api.post<ActionAccepted>(`${BASE}/qa/cancel`, { id } satisfies RequestBody),
    qaResume: (id) => api.post<ActionAccepted>(`${BASE}/qa/resume`, { id } satisfies RequestBody),
  }
}
