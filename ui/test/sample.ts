// Sample answers from the backend, shaped as it answers them.

import type { AgentDetail, AgentRow, Inventory, KitRow, Picture, PlanFile, Spend, SpendAmount } from '../src/types'
import type { FakeApi } from './sdk-stub'

export const NOW = '2026-12-17T12:00:00Z'

export const picture: Picture = {
  project: '/tmp/project-a',
  now: NOW,
  show: 'recent',
  total: 3,
  hidden: 0,
  limit: 40,
  window_seconds: 3600,
  counts: { running: 2, idle: 0, done: 1 },
  nodes: [
    { id: 'dashboard_chat-1-100', kind: 'chat', label: 'Project A chat', agent: 'kirocrew', state: 'running', started: '2026-12-17T11:30:00Z', updated: '2026-12-17T11:59:00Z', project: '/tmp/project-a', task_preview: '' },
    { id: 'aaaa', kind: 'subagent', label: 'ahk-developer', agent: 'ahk-developer', state: 'running', started: '2026-12-17T11:58:20Z', updated: '2026-12-17T11:59:30Z', project: '/tmp/project-a', task_preview: 'Review the page of the project' },
    { id: 'bbbb', kind: 'subagent', label: 'ghost-agent', agent: 'ghost-agent', state: 'done', started: '2026-12-17T11:00:00Z', updated: '2026-12-17T11:10:00Z', project: '/tmp/project-a', task_preview: 'Summarize the test results.' },
  ],
  edges: [
    { from: 'dashboard_chat-1-100', to: 'aaaa', at: '2026-12-17T11:58:20Z' },
    { from: 'dashboard_chat-1-100', to: 'bbbb', at: '2026-12-17T11:00:00Z' },
  ],
  recent: [{ from: 'dashboard_chat-1-100', to: 'aaaa', at: '2026-12-17T11:58:20Z' }],
  agents: {
    kirocrew: { running: true, last_active: '2026-12-17T11:59:00Z', run_count: 1 },
    'ahk-developer': { running: true, last_active: '2026-12-17T11:59:30Z', run_count: 1 },
    'ghost-agent': { running: false, last_active: '2026-12-17T11:10:00Z', run_count: 1 },
  },
  problems: [],
}

function row(over: Partial<AgentRow> & { name: string }): AgentRow {
  return {
    origin: 'machine',
    path: `/home/me/.kiro/agents/${over.name}.json`,
    format: 'json',
    description: '',
    model: 'auto',
    tools: ['fs_read'],
    mcp_servers: [],
    skills: [],
    resources: [],
    readonly: false,
    defined: true,
    last_active: null,
    run_count: 0,
    running: false,
    dormant: true,
    tags: [],
    ...over,
  }
}

export const rows: AgentRow[] = [
  row({ name: 'kirocrew', origin: 'builtin', readonly: true, running: true, dormant: false, last_active: '2026-12-17T11:59:00Z', run_count: 3, model: 'fable' }),
  row({ name: 'ahk-developer', origin: 'kit', running: true, dormant: false, last_active: '2026-12-17T11:59:30Z', run_count: 1, tags: ['code'] }),
  row({ name: 'my-helper', description: 'A helper the person wrote themselves.', model: 'claude-sonnet', dormant: true, last_active: '2026-11-07T01:00:00Z', run_count: 1, tags: ['chores'] }),
  row({ name: 'notes', format: 'markdown', path: '/home/me/.kiro/agents/notes.md' }),
  row({ name: 'ghost-agent', origin: 'none', path: '', format: '', readonly: true, defined: false, dormant: false, last_active: '2026-12-17T11:10:00Z', run_count: 1 }),
]

export const inventory: Inventory = {
  project: '',
  dormant_days: 30,
  now: NOW,
  agents: rows,
  sessions: [],
  subagents: [],
  problems: [{ name: 'broken.json', reason: 'not valid JSON' }],
}

export function amount(over: Partial<SpendAmount>): SpendAmount {
  return { cost: 0, estimated: 0, credits: 0, turns: 0, unpriced: 0, tokens: 0, last: '2026-12-17T11:00:00Z', ...over }
}

const helperSpend = amount({ cost: 50, estimated: 19.5, turns: 5, tokens: 1_200_000 })
export const spend: Spend = {
  project: '',
  days: 30,
  since: '2026-11-18',
  now: NOW,
  recorded: true,
  total: amount({ cost: 80.5, estimated: 19.5, credits: 8, turns: 22, unpriced: 2, tokens: 1_300_000 }),
  agents: [
    { name: 'my-helper', ...helperSpend, models: [{ name: 'fable', ...helperSpend }], uses: [{ name: 'subagent', ...helperSpend }] },
    { name: 'kirocrew', ...amount({ cost: 30, turns: 10, tokens: 25_000 }), models: [], uses: [] },
    { name: 'kas-agent', ...amount({ credits: 8, turns: 4 }), models: [], uses: [] },
    { name: '', ...amount({ cost: 0.5, turns: 3, unpriced: 2 }), models: [], uses: [] },
  ],
  elsewhere: amount({ last: null }),
  problems: [],
}

export const helperDetail: AgentDetail = {
  name: 'my-helper',
  origin: 'machine',
  path: '/home/me/.kiro/agents/my-helper.json',
  format: 'json',
  description: 'A helper the person wrote themselves.',
  model: 'claude-sonnet',
  prompt: 'You help with small chores around the house of code.',
  tools: ['fs_read', '@github'],
  mcp_servers: ['github'],
  skills: ['my-skills/tidy'],
  resources: ['skill://my-skills/tidy'],
  readonly: false,
  version: 'v1',
}

export const kitRows: KitRow[] = [
  { name: 'ahk-architect', description: 'Solutions architect', state: 'missing', path: '/home/me/.kiro/agents/ahk-architect.json', tools: ['fs_read'] },
  { name: 'ahk-developer', description: 'Senior developer', state: 'installed', path: '/home/me/.kiro/agents/ahk-developer.json', tools: ['fs_read'] },
  { name: 'ahk-quality', description: 'QA lead', state: 'changed', path: '/home/me/.kiro/agents/ahk-quality.json', tools: ['fs_read'] },
]

export function kitFields(name: string) {
  return { description: `About ${name}`, model: 'auto', prompt: `You are ${name}.`, tools: ['fs_read'], allowedTools: [] }
}

export function planFor(names: string[]): PlanFile[] {
  return names.map((name) => ({
    name,
    path: `/home/me/.kiro/agents/${name}.json`,
    content: JSON.stringify({ name, model: 'auto' }, null, 2),
    exists: name !== 'ahk-architect',
  }))
}

/** A backend and a dashboard that answer every route from the samples and record what was posted or patched, in order. */
export function fakeBackend(over: Partial<Record<string, (path: string, body?: unknown) => unknown>> = {}) {
  const posts: { path: string; body: unknown }[] = []
  const gets: string[] = []
  // What the dashboard was asked to save: a detail read afterwards holds it, as the real file would.
  let saved: object = {}
  const answers = {
    async get(path: string): Promise<unknown> {
      gets.push(path)
      const bare = path.split('?')[0]
      const params = new URLSearchParams(path.split('?')[1] ?? '')
      if (over[bare]) return over[bare]!(path)
      if (bare.endsWith('/activity')) return picture
      if (bare.endsWith('/agents/detail')) return { ...helperDetail, ...saved }
      if (bare.endsWith('/agents')) return inventory
      if (bare.endsWith('/spend')) return { ...spend, days: Number(params.get('days')), project: params.get('project') ?? '' }
      if (bare.endsWith('/kit/plan')) return { files: planFor((params.get('names') ?? '').split(',').filter(Boolean)) }
      if (bare.endsWith('/kit')) return { agents: kitRows }
      if (bare.endsWith('/settings')) return { dormant_days: 30 }
      if (bare.endsWith('/tags')) return { tags: {} }
      throw new Error(`no answer for GET ${path}`)
    },
    async post(path: string, body?: unknown): Promise<unknown> {
      posts.push({ path, body })
      if (over[path]) return over[path]!(path, body)
      if (path.endsWith('/agents/edit')) {
        const { changes, project } = body as { changes: object; project?: string }
        return project ? { saved: { ...helperDetail, ...changes, version: 'v2' } } : { ask_dashboard: { name: 'my-helper', changes } }
      }
      if (path.endsWith('/kit/prepare')) {
        const { names, overwrite } = body as { names: string[]; overwrite: string[] }
        const there = (name: string) => kitRows.find((r) => r.name === name)!.state !== 'missing'
        return {
          files: names.filter((n) => !there(n) || overwrite.includes(n)).map((name) => ({ name, path: `/x/${name}.json`, exists: there(name), fields: kitFields(name) })),
          skipped: names.filter((n) => there(n) && !overwrite.includes(n)).map((name) => ({ name, path: `/x/${name}.json`, reason: 'exists' })),
        }
      }
      if (path === '/api/agents/templates') return { ok: true }
      if (path.endsWith('/settings')) return body
      if (path.endsWith('/tags')) return { tags: { [(body as { name: string }).name]: (body as { tags: string[] }).tags } }
      throw new Error(`no answer for POST ${path}`)
    },
    async patch(path: string, body?: unknown): Promise<unknown> {
      posts.push({ path, body })
      if (over[path]) return over[path]!(path, body)
      if (path.startsWith('/api/agents/detail/')) {
        saved = { ...saved, ...(body as object), version: 'v2' }
        return { ok: true }
      }
      throw new Error(`no answer for PATCH ${path}`)
    },
  }
  // The answers are untyped on purpose: the test decides what each route says.
  const api = answers as unknown as FakeApi
  return { api, posts, gets }
}
