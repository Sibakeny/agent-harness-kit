// Calls to this app's own backend, through the dashboard's proxy.

import type { AppApi } from '@kirocrew/app-sdk'
import type { AgentDetail, Changes, InstallResult, Inventory, KitRow, Picture, PlanFile, Settings, Show } from './types'
import type { Words } from './words'

const BASE = '/apps/agent-harness-kit/api'

export interface Client {
  agents(project: string): Promise<Inventory>
  detail(path: string, project: string): Promise<AgentDetail>
  /** Send only the fields that changed, with the version the detail was read at. */
  edit(path: string, version: string, changes: Changes, project: string): Promise<AgentDetail>
  tags(): Promise<Record<string, string[]>>
  setTags(name: string, tags: string[]): Promise<Record<string, string[]>>
  /** The live picture; `since` (the last picture's `now`) marks which edges are new. `show` defaults to what is recent. */
  activity(project: string, since: string | null, show?: Show): Promise<Picture>
  kit(): Promise<KitRow[]>
  plan(names: string[]): Promise<PlanFile[]>
  install(names: string[], overwrite: string[]): Promise<InstallResult>
  settings(): Promise<Settings>
  saveSettings(dormantDays: number): Promise<Settings>
}

export function client(api: Pick<AppApi, 'get' | 'post'>): Client {
  const query = (fields: Record<string, string>) => {
    const kept = Object.fromEntries(Object.entries(fields).filter(([, value]) => value !== ''))
    const text = new URLSearchParams(kept).toString()
    return text ? `?${text}` : ''
  }
  return {
    agents(project) {
      return api.get<Inventory>(`${BASE}/agents${query({ project })}`)
    },
    detail(path, project) {
      return api.get<AgentDetail>(`${BASE}/agents/detail${query({ path, project })}`)
    },
    edit(path, version, changes, project) {
      return api.post<AgentDetail>(`${BASE}/agents/edit`, project ? { path, version, changes, project } : { path, version, changes })
    },
    async tags() {
      const answer = await api.get<{ tags?: Record<string, string[]> }>(`${BASE}/tags`)
      return answer?.tags ?? {}
    },
    async setTags(name, tags) {
      const answer = await api.post<{ tags?: Record<string, string[]> }>(`${BASE}/tags`, { name, tags })
      return answer?.tags ?? {}
    },
    activity(project, since, show = 'recent') {
      return api.get<Picture>(`${BASE}/activity${query({ project, since: since ?? '', show: show === 'all' ? 'all' : '' })}`)
    },
    async kit() {
      const answer = await api.get<{ agents?: KitRow[] }>(`${BASE}/kit`)
      return Array.isArray(answer?.agents) ? answer.agents : []
    },
    async plan(names) {
      const answer = await api.get<{ files?: PlanFile[] }>(`${BASE}/kit/plan${query({ names: names.join(',') })}`)
      return Array.isArray(answer?.files) ? answer.files : []
    },
    install(names, overwrite) {
      return api.post<InstallResult>(`${BASE}/kit/install`, { names, overwrite })
    },
    settings() {
      return api.get<Settings>(`${BASE}/settings`)
    },
    saveSettings(dormantDays) {
      return api.post<Settings>(`${BASE}/settings`, { dormant_days: dormantDays })
    },
  }
}

export interface Failure {
  status: number
  /** The backend's short name for what went wrong, such as `conflict`. */
  code: string
  message: string
}

/**
 * Turn a thrown error into something to show. This app's backend answers
 * `{error: <short name>, message}`; the dashboard's own routes answer
 * `{error: <words>, code: <short name>}`. The message is said in the language
 * of the `words` given, so a caller keeps what was thrown and asks again when
 * the language changes.
 */
export function failure(error: unknown, words: Words): Failure {
  const status = typeof (error as { status?: unknown })?.status === 'number' ? (error as { status: number }).status : 0
  let code = ''
  let detail = ''
  try {
    const body = JSON.parse(String((error as { body?: unknown })?.body ?? '')) as { error?: unknown; message?: unknown; code?: unknown }
    const text = (value: unknown) => (typeof value === 'string' ? value : '')
    code = text(body.code) || text(body.error)
    detail = text(body.code) ? text(body.error) : text(body.message)
  } catch {
    // Not a JSON answer: a network failure, or an error page from somewhere else.
  }
  const message = words.errors[code] ?? (detail ? words.failedWith(detail) : words.errors.network)
  return { status, code, message }
}
