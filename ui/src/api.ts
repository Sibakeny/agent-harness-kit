// Calls to this app's own backend, through the dashboard's proxy, and the two
// calls that save an agent in ~/.kiro/agents. Kiro Crew lets an app's backend read
// that folder and not write it; the dashboard writes it, for the person whose page
// this is. So the backend checks and says what to save, and the page asks.

import type { AppApi } from '@kirocrew/app-sdk'
import type { AgentDetail, Changes, EditAnswer, InstallResult, Inventory, KitRow, Picture, PlanFile, Prepared, Settings, Show, Spend, SpendDays } from './types'
import type { Words } from './words'

const BASE = '/apps/agent-harness-kit/api'
// The dashboard's own: make an agent of this name; change an agent that is there.
const NEW_AGENT = '/api/agents/templates'
const AGENT = '/api/agents/detail'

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
  /** What each agent cost over the last `days` days, today included. */
  spend(project: string, days: SpendDays): Promise<Spend>
  settings(): Promise<Settings>
  saveSettings(dormantDays: number): Promise<Settings>
}

export function client(api: Pick<AppApi, 'get' | 'post' | 'patch'>): Client {
  const query = (fields: Record<string, string>) => {
    const kept = Object.fromEntries(Object.entries(fields).filter(([, value]) => value !== ''))
    const text = new URLSearchParams(kept).toString()
    return text ? `?${text}` : ''
  }
  const change = (name: string, fields: object) => api.patch(`${AGENT}/${encodeURIComponent(name)}`, fields)
  const detail = (path: string, project: string) => api.get<AgentDetail>(`${BASE}/agents/detail${query({ path, project })}`)
  return {
    agents(project) {
      return api.get<Inventory>(`${BASE}/agents${query({ project })}`)
    },
    detail,
    async edit(path, version, changes, project) {
      const answer = await api.post<EditAnswer>(`${BASE}/agents/edit`, project ? { path, version, changes, project } : { path, version, changes })
      if ('saved' in answer) return answer.saved
      await change(answer.ask_dashboard.name, answer.ask_dashboard.changes)
      // The backend checked this file; the dashboard found one by name. Read this file again to see they were the same.
      const after = await detail(path, project)
      if (!holds(after, changes)) throw Object.assign(new Error('saved differently'), { status: 0, body: JSON.stringify({ error: 'saved_differently' }) })
      return after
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
    async install(names, overwrite) {
      const { files, skipped, refused } = await api.post<Prepared>(`${BASE}/kit/prepare`, { names, overwrite })
      // One the backend would not hand to the dashboard is reported like one the dashboard would not save.
      const unasked = (refused ?? []).map(({ name, reason, other }) => ({ name, thrown: { status: 0, body: JSON.stringify({ error: reason }) }, stays: true, ...(other ? { other } : {}) }))
      const done: InstallResult = { written: [], skipped, failed: unasked }
      for (const { name, path, exists, fields } of files) {
        try {
          // A new agent starts with the dashboard's own defaults; the second call sets every field the kit has.
          if (!exists) await api.post(NEW_AGENT, { name, description: fields.description })
          await change(name, fields)
        } catch (thrown) {
          // The dashboard could not declare Kiro Crew's own server this agent's tools name: installing again ends the same way.
          done.failed.push(codeOf(thrown) === 'control_plane_not_declarable' ? { name, thrown, stays: true } : { name, thrown })
          continue
        }
        // The backend checked this file; the dashboard found one by name. Read this file again to see they were the same.
        try {
          if (holds(await detail(path, ''), fields)) done.written.push({ name, path })
          else done.failed.push({ name, thrown: { status: 0, body: JSON.stringify({ error: 'kit_saved_elsewhere' }) }, stays: true })
        } catch (thrown) {
          done.failed.push({ name, thrown })
        }
      }
      return done
    },
    spend(project, days) {
      return api.get<Spend>(`${BASE}/spend${query({ project, days: String(days) })}`)
    },
    settings() {
      return api.get<Settings>(`${BASE}/settings`)
    },
    saveSettings(dormantDays) {
      return api.post<Settings>(`${BASE}/settings`, { dormant_days: dormantDays })
    },
  }
}

/** Whether the file, read again, holds each text and tool list that was asked. The dashboard may write a model under another name, so that is not compared. */
function holds(after: AgentDetail, changes: Changes): boolean {
  const texts = (['description', 'prompt'] as const).every((key) => changes[key] === undefined || after[key] === changes[key])
  const tools = changes.tools === undefined || (after.tools.length === changes.tools.length && changes.tools.every((tool, at) => after.tools[at] === tool))
  return texts && tools
}

/** The dashboard's short name for what went wrong (`code` in its answer), or '' when there is none. */
function codeOf(error: unknown): string {
  try {
    const body = JSON.parse(String((error as { body?: unknown })?.body ?? '')) as { code?: unknown }
    return typeof body.code === 'string' ? body.code : ''
  } catch {
    return ''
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
  // The dashboard stops a call the person has not approved for this app before it is sent.
  if (!status && /not permitted to access/.test(String((error as { message?: unknown })?.message ?? ''))) code = 'not_approved'
  const message = words.errors[code] ?? (detail ? words.failedWith(detail) : words.errors.network)
  return { status, code, message }
}
