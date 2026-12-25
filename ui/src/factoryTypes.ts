// The factory's shapes, as the page reads them: the same types as backend/factory/model.py.
// tests/test_factory_model.py checks that every name list and every field here matches the Python side,
// and tests/fixtures/factory/api/*.json are examples of every answer and body below.

export const REQUEST_STATES = ['received', 'intake', 'planning', 'plan_check', 'awaiting_approval', 'building', 'done', 'needs_attention', 'cancelled'] as const
export type RequestState = (typeof REQUEST_STATES)[number]

export const UNIT_STATES = ['queued', 'designing', 'implementing', 'verifying', 'fixing', 'preparing_pr', 'awaiting_ci', 'reviewing', 'merging', 'merged', 'failed'] as const
export type UnitState = (typeof UNIT_STATES)[number]

export const STAGES = ['intake', 'design_plan', 'split', 'plan_check_product', 'plan_check_architecture', 'design', 'implement', 'fix', 'verify', 'security', 'prepare_pr', 'review'] as const
export type Stage = (typeof STAGES)[number]

export const ROLES = ['ahk-product', 'ahk-design', 'ahk-delivery', 'ahk-architect', 'ahk-devsecops', 'ahk-developer', 'ahk-quality', 'ahk-pipeline-deploy', 'ahk-product-lead', 'ahk-architecture-reviewer', 'ahk-crew'] as const
export type Role = (typeof ROLES)[number]

/** The reasoning effort a role runs with, as Kiro Crew takes it when a role is started. Empty is Kiro Crew's own default. */
export const EFFORTS = ['low', 'medium', 'high', 'xhigh', 'max'] as const
export type Effort = (typeof EFFORTS)[number]
/** The kit's default per role, for when the settings name none (`ROLE_EFFORTS` in backend/factory/model.py). */
export const ROLE_EFFORTS: Record<Role, Effort> = {
  'ahk-product': 'medium',
  'ahk-design': 'medium',
  'ahk-delivery': 'medium',
  'ahk-architect': 'high',
  'ahk-devsecops': 'high',
  'ahk-developer': 'high',
  'ahk-quality': 'medium',
  'ahk-pipeline-deploy': 'medium',
  'ahk-product-lead': 'medium',
  'ahk-architecture-reviewer': 'high',
  'ahk-crew': 'high',
}

export const EVENT_KINDS = [
  'created', 'intake_started', 'intake_done', 'plan_done', 'plan_check_ready', 'plan_check_not_ready', 'approved', 'input_changed', 'cancelled', 'cost_ceiling_reached', 'resumed',
  'run_failed', 'run_timed_out', 'run_blocked_on_approval', 'unattended_not_possible', 'model_unavailable',
  'unit_started', 'design_done', 'implement_done', 'fix_done', 'verify_passed', 'verify_failed', 'pr_ready', 'ci_green', 'ci_red', 'review_ready', 'review_not_ready', 'merged', 'merge_failed',
  'branch_behind', 'caught_up', 'review_holds', 'pr_closed_by_person',
] as const
export type EventKind = (typeof EVENT_KINDS)[number]

export const ATTENTION_REASONS = ['ci_red_repeatedly', 'review_not_ready_twice', 'plan_not_ready_twice', 'verify_failed_repeatedly', 'run_failed_repeatedly', 'awaiting_tool_approval', 'unattended_not_possible', 'cost_ceiling', 'merge_failed_repeatedly', 'branch_behind_repeatedly', 'pr_closed_by_person', 'model_unavailable'] as const
export type AttentionReason = (typeof ATTENTION_REASONS)[number]

export const ATTENTION_ACTIONS = ['resume', 'cancel'] as const
export type AttentionAction = (typeof ATTENTION_ACTIONS)[number]

export const RUN_STATUSES = ['starting', 'running', 'finished', 'failed', 'timed_out', 'blocked_on_approval', 'lost'] as const
export type RunStatus = (typeof RUN_STATUSES)[number]

export const UNIT_KINDS = ['code', 'ui', 'docs'] as const
export type UnitKind = (typeof UNIT_KINDS)[number]

export const ACTION_KINDS = ['create', 'approve', 'resume', 'cancel', 'settings'] as const
export type ActionKind = (typeof ACTION_KINDS)[number]

export const TOKEN_SOURCES = ['env', 'gh', 'none'] as const
export type TokenSource = (typeof TOKEN_SOURCES)[number]

/** Who starts the roles, as `--start-with` takes it: the kirocrew command, or the app's backend. */
export const START_WAYS = ['cli', 'app'] as const
export type StartWay = (typeof START_WAYS)[number]

/** Who started the resident process, as `--launched-by` takes it: a person, or a login service. */
export const LAUNCHERS = ['hand', 'launchd', 'systemd'] as const
export type Launcher = (typeof LAUNCHERS)[number]

export const MERGE_METHODS = ['merge', 'squash'] as const
export type MergeMethod = (typeof MERGE_METHODS)[number]

/** The short names `FactoryStatus.warnings` carries; the status page has words for each. */
export const WARNINGS = ['token_is_owner_login', 'default_branch_unprotected', 'github_writes_waiting', 'gateway_unreachable', 'timed_out_run_still_alive', 'timed_out_run_cannot_be_stopped', 'runs_waiting_for_start_approval', 'inbox_unreadable', 'github_unreachable', 'request_step_failed', 'default_branch_mismatch', 'kiro_crew_busy', 'start_way_now_cli', 'start_way_now_app', 'role_efforts_not_passed'] as const
export type Warning = (typeof WARNINGS)[number]

/** The short names `Outcome.code` carries: `taken` when the action was done, the others when it was refused. */
export const OUTCOME_CODES = ['taken', 'unknown_request', 'terminal', 'not_awaiting_approval', 'not_needs_attention', 'plan_changed', 'plan_files_changed', 'not_the_text_that_was_planned', 'duplicate', 'other_repo', 'not_valid'] as const
export type OutcomeCode = (typeof OUTCOME_CODES)[number]
/** What a `RequestText` can be of. */
export const TEXTS = ['plan', 'input'] as const
export type TextOf = (typeof TEXTS)[number]
/** `recorded` is the only one that comes with a text: what is on disk was checked against the recorded hash. */
export const TEXT_STATUSES = ['recorded', 'changed', 'unreadable', 'none'] as const
export type TextStatus = (typeof TEXT_STATUSES)[number]

/** Epoch seconds, as the state file keeps every time. `now` in an answer is ISO 8601 UTC like the other routes. */
export type Epoch = number

export interface Labels {
  trigger: string
  approve: string
  stop: string
  state_prefix: string
}

export interface Settings {
  repo: string
  default_branch: string
  merge_method: MergeMethod
  labels: Labels
  cost_ceiling_usd: number
  stage_timeout_seconds: number
  stage_retries: number
  start_approval_wait_seconds: number
  start_retries: number
  github_writes_per_hour: number
  max_ci_red: number
  max_not_ready: number
  max_verify_failed: number
  max_merge_failed: number
  poll_seconds: number
  max_parallel_runs: number
  /** Units of one request in flight at once: started and not yet merged, those held for a person included. 1 is one at a time. */
  max_parallel_units: number
  role_models: Record<string, string>
  /** A role's reasoning effort when not the kit's default; a role left out runs at `ROLE_EFFORTS[role]`. */
  role_efforts: Record<string, string>
}

export interface Source {
  kind: 'issue' | 'page'
  repo: string
  issue_number: number | null
  url: string
  created_by: string
  trigger_event_id: number | null
}

export interface FrozenInput {
  title: string
  /** Named like `StageRun.outputs`. */
  body_path: string
  hash: string
  taken_at: Epoch
}

export interface Approval {
  by: string
  via: 'label' | 'page'
  at: Epoch
  event_id: number | null
  input_hash: string
  plan_hash: string
}

export interface RunRef {
  kind: 'subagent'
  id: string
}

export interface StageRun {
  id: string
  stage: Stage
  role: Role
  model: string
  unit_id: string | null
  attempt: number
  status: RunStatus
  ref: RunRef | null
  started_at: Epoch
  ended_at: Epoch | null
  /** Relative to the request's folder; one that starts with `record/` is relative to the factory's, the folder of `requests/`. */
  outputs: string[]
  note: string
  /** The reasoning effort passed on at the start; empty when the way the roles are started passes none, and in an older record. */
  effort: string
}

export interface UnitSpec {
  id: string
  title: string
  kind: UnitKind
  slug: string
  depends_on: string[]
  files: string[]
  done_when: string[]
}

export interface PullRequest {
  number: number
  url: string
  head: string
  draft: boolean
  merged_sha: string | null
}

export interface Unit {
  spec: UnitSpec
  state: UnitState
  branch: string
  pr: PullRequest | null
  ci_red_count: number
  not_ready_count: number
  verify_failed_count: number
  merge_failed_count: number
  stage_failures: number
  resume_to: UnitState | null
  /** When the unit entered its state; a stage run counts for this state only from then on. */
  state_since: Epoch
  started_at: Epoch | null
  finished_at: Epoch | null
}

export interface Attention {
  reason: AttentionReason
  detail: string
  since: Epoch
  unit_id: string | null
  resume_to: RequestState
  actions: AttentionAction[]
}

export interface Event {
  at: Epoch
  kind: EventKind
  /** `person:<login>`, `person:page`, `factory`, `role:<name>`, `github` or `clock`. */
  who: string
  unit_id: string | null
  data: Record<string, unknown>
}

export interface Request {
  id: string
  source: Source
  title: string
  state: RequestState
  created_at: Epoch
  updated_at: Epoch
  folder: string
  input: FrozenInput | null
  plan_units: UnitSpec[]
  plan_hash: string | null
  approval: Approval | null
  frozen: FrozenInput | null
  edited_after_approval: boolean
  units: Unit[]
  runs: StageRun[]
  events: Event[]
  attention: Attention | null
  plan_not_ready_count: number
  stage_failures: number
  resume_to: RequestState | null
  /** When the request entered its state. An approval older than this is of an earlier plan and does not count. */
  state_since: Epoch
}

export interface Action {
  id: string
  kind: ActionKind
  at: Epoch
  by: string
  request_id: string | null
  data: Record<string, unknown>
}

export interface Outcome {
  action_id: string
  at: Epoch
  ok: boolean
  request_id: string | null
  code: string
}

export interface FactoryStatus {
  alive: boolean
  pid: number | null
  version: string
  last_tick: Epoch | null
  gateway_reachable: boolean | null
  approval_mode: string
  /** How the resident process that wrote this starts the roles. Null in a record from before it said so. */
  start_with: StartWay | null
  /** Who started the resident process that wrote this. Null in a record from before it said so. */
  launched_by: Launcher | null
  unattended_possible: boolean | null
  token_source: TokenSource
  github_writes_last_hour: number
  default_branch_protected: boolean | null
  /** As GitHub named it last; `Settings.default_branch` has to be the same. Null before the first answer. */
  github_default_branch: string | null
  warnings: string[]
  inbox_pending: number
}

export interface Cost {
  cost: number
  estimated: number
  credits: number
  turns: number
  unpriced: number
  runs_counted: number
  runs_pending: number
}

// --- the answers and bodies of the factory routes (see docs/factory.md, the pages section) ---
// The answers are the same frozen dataclasses in backend/factory/model.py; part 1 builds them, part 5 reads them.

/** What the factory is doing on a request right now: the stages of its state, the units in flight, the mirror label. */
export interface Current {
  stages: Stage[]
  /** The first of `unit_ids`, for pages from before there could be several. */
  unit_id: string | null
  /** The units in flight, in id order: started and not yet merged or failed. */
  unit_ids: string[]
  label: string
}

/** One line of the request list. */
export interface RequestRow {
  request: Request
  cost: Cost
  current: Current
}

/** GET /api/factory/requests */
export interface RequestList {
  now: string
  requests: RequestRow[]
}

/** GET /api/factory/requests/detail?id= */
export interface RequestDetail {
  now: string
  request: Request
  /** Where `request.folder` is on this machine. */
  folder_path: string
  cost: Cost
  current: Current
  /** The outcomes of the person's actions on this request, newest first. */
  outcomes: Outcome[]
}

/** GET /api/factory/requests/text?id=&of=: the whole plan a person approves, or the text the request was made with. */
export interface RequestText {
  id: string
  of: TextOf
  status: TextStatus
  /** Of the text in `parts`, null without one. Of a plan, it is the `plan_hash` its approval carries. */
  hash: string | null
  /** A plan: its files by name, in reading order. An input: `title` and `body`. Empty unless `recorded`. */
  parts: Record<string, string>
}

/** POST /api/factory/requests (create): the body. */
export interface CreateBody {
  title: string
  body: string
  repo: string
}

/** POST /api/factory/requests/approve: the body. `plan_hash` is the `Request.plan_hash` the page was showing. */
export interface ApproveBody {
  id: string
  plan_hash: string
}

/** POST /api/factory/requests/resume, /cancel: the body. */
export interface RequestBody {
  id: string
}

/** POST /api/factory/settings: the fields that change. GET answers the whole `Settings`. */
export type SettingsBody = Partial<Omit<Settings, 'repo'>>

/** The answer to every POST that posts an action: the action as the inbox holds it. The outcome comes later. */
export interface ActionAccepted {
  action: Action
}

/** GET /api/factory/actions */
export interface ActionList {
  pending: Action[]
  settled: Outcome[]
}

/** Every refusal, like the other routes: a short code the page has words for, and a message. */
export interface FactoryError {
  error: string
  message: string
}
