// What the backend answers, in the shapes the page reads.

export type Origin = 'builtin' | 'machine' | 'project' | 'kit' | 'none'

export interface AgentRow {
  name: string
  origin: Origin
  path: string
  format: 'json' | 'markdown' | ''
  description: string
  model: string
  tools: string[]
  mcp_servers: string[]
  skills: string[]
  resources: string[]
  readonly: boolean
  /** False for a name that appears in the records with no definition file. */
  defined: boolean
  last_active: string | null
  run_count: number
  running: boolean
  dormant: boolean
  tags: string[]
}

export interface AgentDetail {
  name: string
  origin: Origin
  path: string
  format: 'json' | 'markdown'
  description: string
  model: string
  prompt: string
  tools: string[]
  mcp_servers: string[]
  skills: string[]
  resources: string[]
  readonly: boolean
  /** SHA-256 of the file as read; sent back with a change so a stale page cannot overwrite a newer file. */
  version: string
}

export interface Changes {
  description?: string
  model?: string
  prompt?: string
  tools?: string[]
}

export interface SessionRow {
  key: string
  kind: 'chat' | 'subagent' | 'cron' | 'other'
  agent: string
  project: string
  created_at: string | null
  title: string
  in_turn: boolean
  updated_at: string | null
}

export interface SubagentRow {
  id: string
  agent: string
  parent_key: string
  started: string | null
  updated_at: string | null
  running: boolean
  result_complete: boolean
  cwd: string
  model: string
  task_preview: string
}

export interface Problem {
  name: string
  reason: string
  path?: string
}

export interface Inventory {
  project: string
  dormant_days: number
  now: string
  agents: AgentRow[]
  sessions: SessionRow[]
  subagents: SubagentRow[]
  problems: Problem[]
}

export type NodeState = 'running' | 'idle' | 'done'

export interface GraphNode {
  id: string
  kind: 'chat' | 'subagent' | 'cron' | 'other'
  label: string
  agent: string
  state: NodeState
  started: string | null
  updated: string | null
  project: string
  task_preview: string
}

export interface GraphEdge {
  from: string
  to: string
  at: string | null
}

export type Show = 'recent' | 'all'

export interface Picture {
  project: string
  now: string
  /** Which nodes were asked for: what moves now and what changed lately, or everything. */
  show: Show
  /** How many nodes there are before anything is left out, and how many of them are not in `nodes`. */
  total: number
  hidden: number
  /** The most nodes one picture carries. */
  limit: number
  /** How recent "recent" is. */
  window_seconds: number
  /** Over all `total` nodes, drawn or not. */
  counts: Record<NodeState, number>
  nodes: GraphNode[]
  edges: GraphEdge[]
  /** The edges newer than the `since` the page asked with: these are drawn flowing. */
  recent: GraphEdge[]
  agents: Record<string, { running: boolean; last_active: string | null; run_count: number }>
  problems: Problem[]
}

export type SpendDays = 7 | 30 | 90

export interface SpendAmount {
  /** US dollars Kiro Crew wrote down. */
  cost: number
  /** US dollars the backend worked out from tokens, for turns written with no amount. Not part of `cost`. */
  estimated: number
  /** Another unit than dollars; the two are never added. */
  credits: number
  turns: number
  /** Turns with no amount and no way to work one out. */
  unpriced: number
  tokens: number
  last: string | null
}

export interface SpendPart extends SpendAmount {
  name: string
}

export interface SpendRow extends SpendPart {
  models: SpendPart[]
  /** By where the turns ran: `dashboard`, `subagent`, `cron`, `bg:consolidation` and others. */
  uses: SpendPart[]
}

export interface Spend {
  project: string
  days: SpendDays
  /** The first day of the period, on this machine's calendar. */
  since: string
  now: string
  /** False when Kiro Crew has written no usage file, or the folder could not be read. */
  recorded: boolean
  total: SpendAmount
  /** The most expensive first. An empty name is Kiro Crew's own work that names no agent. */
  agents: SpendRow[]
  /** With a project: what nothing ties to a project. */
  elsewhere: SpendAmount
  problems: Problem[]
}

/** `unfinished`: an install made the agent and could not fill it in; installing again does. */
export type KitState = 'missing' | 'unfinished' | 'installed' | 'changed'

export interface KitRow {
  name: string
  description: string
  state: KitState
  path: string
  tools: string[]
}

export interface PlanFile {
  name: string
  path: string
  content: string
  /** There, and holding something to keep: installing needs the overwrite box. False for an unfinished one. */
  exists: boolean
  /** There, and still as empty as an install that stopped half-way left it: installing fills it in. */
  unfinished?: boolean
}

/** What the backend answers before an install: what to ask the dashboard to save, and what is left alone. */
export interface Prepared {
  /** `exists`: the file is there (an unfinished one too), so the dashboard is asked to change it, not to make it. */
  files: { name: string; path: string; exists: boolean; fields: Required<Changes> & { allowedTools: string[] } }[]
  skipped: { name: string; path: string; reason: string }[]
  /** Those the dashboard is not asked about: the name could mean another file than the kit's. `reason` is an error code; `other` is the file name of that other file, when there is one. */
  refused?: { name: string; path: string; reason: string; other?: string }[]
}

export interface InstallResult {
  written: { name: string; path: string }[]
  skipped: { name: string; path: string; reason: string }[]
  /**
   * Those not saved, each with what was thrown. `stays`: installing again as it is would end the same way
   * (the backend refused it and the dashboard was not asked, or the dashboard saved and this file does not
   * hold it). `other` names the second file that answers to the same name, when the backend found one.
   */
  failed: { name: string; thrown: unknown; stays?: boolean; other?: string }[]
}

/** A project's file is saved by the backend; for the machine's own folder it says what to ask the dashboard. */
export type EditAnswer = { saved: AgentDetail } | { ask_dashboard: { name: string; changes: Changes } }

export interface Settings {
  dormant_days: number
}
