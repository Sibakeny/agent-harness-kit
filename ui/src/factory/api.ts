// Calls to the factory's routes of this app's backend, through the dashboard's proxy.
// Every route is under /api/factory (docs/factory.md, the pages section); every
// refusal is `{error, message}` like the other routes, so the page's `failure`
// reads it.

import type { AppApi } from '@kirocrew/app-sdk'
import type { ActionAccepted, ActionList, CreateBody, FactoryStatus, RequestDetail, RequestList, Settings, SettingsBody } from '../factoryTypes'

const BASE = '/apps/agent-harness-kit/api/factory'

/** POST /api/factory/requests/approve: which plan the person read, so the factory refuses the approval of another one (`plan_changed`). */
interface ApproveBody {
  id: string
  plan_hash: string
}

export interface FactoryClient {
  requests(): Promise<RequestList>
  detail(id: string): Promise<RequestDetail>
  /** A request made on the page. The answer is the action as the inbox holds it; the outcome comes later, in `actions()`. */
  create(body: CreateBody): Promise<ActionAccepted>
  /** `planHash` is the `plan_hash` of the plan on screen when the button was pressed. */
  approve(id: string, planHash: string): Promise<ActionAccepted>
  resume(id: string): Promise<ActionAccepted>
  cancel(id: string): Promise<ActionAccepted>
  settings(): Promise<Settings>
  /** Only the fields that change. Saved by the resident process, so the answer is an action, not the settings. */
  saveSettings(changes: SettingsBody): Promise<ActionAccepted>
  status(): Promise<FactoryStatus>
  actions(): Promise<ActionList>
}

export function factoryClient(api: Pick<AppApi, 'get' | 'post'>): FactoryClient {
  return {
    requests: () => api.get<RequestList>(`${BASE}/requests`),
    detail: (id) => api.get<RequestDetail>(`${BASE}/requests/detail?${new URLSearchParams({ id })}`),
    create: (body) => api.post<ActionAccepted>(`${BASE}/requests`, body),
    approve: (id, planHash) => api.post<ActionAccepted>(`${BASE}/requests/approve`, { id, plan_hash: planHash } satisfies ApproveBody),
    resume: (id) => api.post<ActionAccepted>(`${BASE}/requests/resume`, { id }),
    cancel: (id) => api.post<ActionAccepted>(`${BASE}/requests/cancel`, { id }),
    settings: () => api.get<Settings>(`${BASE}/settings`),
    saveSettings: (changes) => api.post<ActionAccepted>(`${BASE}/settings`, changes),
    status: () => api.get<FactoryStatus>(`${BASE}/status`),
    actions: () => api.get<ActionList>(`${BASE}/actions`),
  }
}
