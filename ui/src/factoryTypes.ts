// The factory's shapes, as the page reads them: the same types as backend/factory/model.py.
// tests/test_factory_model.py checks that every name list and every field here matches the Python side,
// and tests/fixtures/factory/api/*.json are examples of every answer and body below.

export const REQUEST_STATES = ['received', 'intake', 'planning', 'plan_check', 'awaiting_approval', 'building', 'done', 'needs_attention', 'cancelled'] as const
export type RequestState = (typeof REQUEST_STATES)[number]

export const UNIT_STATES = ['queued', 'designing', 'implementing', 'verifying', 'fixing', 'preparing_pr', 'awaiting_ci', 'reviewing', 'merging', 'merged', 'failed'] as const
export type UnitState = (typeof UNIT_STATES)[number]

/** The twelve stages of a request, then the five of a QA run (docs/factory.md, section 17.2). */
export const STAGES = [
  'intake', 'design_plan', 'split', 'plan_check_product', 'plan_check_architecture', 'design', 'implement', 'fix', 'verify', 'security', 'prepare_pr', 'review',
  'qa_function', 'qa_security', 'qa_release', 'qa_experience', 'qa_acceptance',
] as const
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
  'created', 'intake_started', 'intake_done', 'plan_done', 'plan_empty', 'plan_check_ready', 'plan_check_not_ready', 'approved', 'input_changed', 'cancelled', 'cost_ceiling_reached', 'resumed',
  'run_failed', 'run_timed_out', 'run_blocked_on_approval', 'unattended_not_possible', 'model_unavailable',
  'unit_started', 'design_done', 'implement_done', 'fix_done', 'verify_passed', 'verify_failed', 'pr_ready', 'ci_green', 'ci_red', 'review_ready', 'review_not_ready', 'merged', 'merge_failed',
  'branch_behind', 'caught_up', 'review_holds', 'pr_closed_by_person',
  'qa_started', 'checking_done', 'judging_done', 'qa_cancelled',
] as const
export type EventKind = (typeof EVENT_KINDS)[number]

export const ATTENTION_REASONS = ['ci_red_repeatedly', 'review_not_ready_twice', 'plan_not_ready_twice', 'plan_has_no_units', 'verify_failed_repeatedly', 'run_failed_repeatedly', 'awaiting_tool_approval', 'unattended_not_possible', 'cost_ceiling', 'merge_failed_repeatedly', 'branch_behind_repeatedly', 'pr_closed_by_person', 'model_unavailable'] as const
export type AttentionReason = (typeof ATTENTION_REASONS)[number]

export const ATTENTION_ACTIONS = ['resume', 'cancel'] as const
export type AttentionAction = (typeof ATTENTION_ACTIONS)[number]

export const RUN_STATUSES = ['starting', 'running', 'finished', 'failed', 'timed_out', 'blocked_on_approval', 'lost'] as const
export type RunStatus = (typeof RUN_STATUSES)[number]

export const UNIT_KINDS = ['code', 'ui', 'docs'] as const
export type UnitKind = (typeof UNIT_KINDS)[number]

export const ACTION_KINDS = ['create', 'approve', 'resume', 'cancel', 'settings', 'qa_create', 'qa_cancel', 'qa_resume'] as const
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

/** What the factory writes in on GitHub, and tells its roles to write in: Japanese is the shipped default (`LANGUAGES` in backend/factory/model.py). */
export const WRITING_LANGUAGES = ['ja', 'en'] as const
export type WritingLanguage = (typeof WRITING_LANGUAGES)[number]

/** The short names `FactoryStatus.warnings` carries; the status page has words for each. */
export const WARNINGS = ['token_is_owner_login', 'default_branch_unprotected', 'github_writes_waiting', 'gateway_unreachable', 'timed_out_run_still_alive', 'timed_out_run_cannot_be_stopped', 'runs_waiting_for_start_approval', 'inbox_unreadable', 'github_unreachable', 'request_step_failed', 'default_branch_mismatch', 'kiro_crew_busy', 'start_way_now_cli', 'start_way_now_app', 'role_efforts_not_passed'] as const
export type Warning = (typeof WARNINGS)[number]

/** The short names `Outcome.code` carries: `taken` when the action was done, the others when it was refused. */
export const OUTCOME_CODES = [
  'taken', 'unknown_request', 'terminal', 'not_awaiting_approval', 'not_needs_attention', 'plan_changed', 'plan_files_changed', 'not_the_text_that_was_planned', 'duplicate', 'other_repo', 'not_valid',
  'unknown_qa_run', 'qa_target_not_found', 'qa_running',
] as const
export type OutcomeCode = (typeof OUTCOME_CODES)[number]
/** What a `RequestText` can be of. */
export const TEXTS = ['plan', 'input'] as const
export type TextOf = (typeof TEXTS)[number]
/** `recorded` is the only one that comes with a text: what is on disk was checked against the recorded hash. */
export const TEXT_STATUSES = ['recorded', 'changed', 'unreadable', 'none'] as const
export type TextStatus = (typeof TEXT_STATUSES)[number]

// --- the QA mode (docs/factory.md, section 17): one commit, checked by five roles in two phases, then reported ---

/** The states of a QA run. `checking` is the first phase (three roles side by side), `judging` the second (two roles read what the first wrote). */
export const QA_STATES = ['received', 'checking', 'judging', 'reported', 'needs_attention', 'cancelled'] as const
export type QaState = (typeof QA_STATES)[number]
/** Where a QA run comes from: a pull request opened for review, the QA label set on one, a new tag, or the page's form. */
export const QA_SOURCE_KINDS = ['pull_request', 'label', 'tag', 'page'] as const
export type QaSourceKind = (typeof QA_SOURCE_KINDS)[number]
/** The two words a QA report begins and ends with, and the whole run's verdict: READY only when all five stages say so. */
export const QA_VERDICTS = ['READY', 'NOT-READY'] as const
export type QaVerdictWord = (typeof QA_VERDICTS)[number]
/** How far the report of a tag's run got to GitHub: on its way, there, or given up after three attempts. */
export const QA_REPORT_STATES = ['sending', 'sent', 'failed'] as const
export type QaReportState = (typeof QA_REPORT_STATES)[number]
/** What a `QaText` can be of: the composed report, or the text of the pull request (a tag's message) the run is of. */
export const QA_TEXTS = ['report', 'pr'] as const
export type QaTextOf = (typeof QA_TEXTS)[number]
/** Why the factory did not start a QA stage that was due, in the order it decides (docs/factory.md, section 17.15); the page has a word and a sentence for each. */
export const QA_WAIT_REASONS = ['no_github', 'github_unreachable', 'default_branch_mismatch', 'kiro_crew_busy', 'earlier_run_alive', 'kiro_crew_unreachable', 'no_place', 'one_at_a_time', 'retry_pause', 'backend_not_taking'] as const
export type QaWaitReason = (typeof QA_WAIT_REASONS)[number]
/** Where one of the five stages of a QA run stands: nothing yet, due and not started, a run waiting for its start or at work, finished, or failed and not due again. */
export const QA_STAGE_STATES = ['not_yet', 'waiting', 'starting', 'running', 'finished', 'failed'] as const
export type QaStageState = (typeof QA_STAGE_STATES)[number]

/** Epoch seconds, as the state file keeps every time. `now` in an answer is ISO 8601 UTC like the other routes. */
export type Epoch = number

export interface Labels {
  trigger: string
  approve: string
  stop: string
  state_prefix: string
  /** Set by a maintainer on a pull request: run QA on its head as it is now. */
  qa_trigger: string
  /** The factory mirrors a QA run on its pull request as `<prefix>checking`, `<prefix>ready`, `<prefix>not-ready`. */
  qa_prefix: string
}

export interface Settings {
  repo: string
  default_branch: string
  merge_method: MergeMethod
  /** The language of the factory's comments and reports on GitHub, and of what the roles write for a person (pull request text, plans, reports). */
  language: WritingLanguage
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
  /** Whether a pull request opened for review by a maintainer starts a QA run. */
  qa_on_pull_requests: boolean
  /** Whether the factory's own pull requests (branches `factory/...`) do too. */
  qa_factory_prs: boolean
  /** The glob a new tag's name has to match to start a QA run; empty reads no tags. */
  qa_tag_pattern: string
  /** Per QA stage run; apart from `stage_timeout_seconds`, because `qa_function` starts the product and drives its screens. */
  qa_stage_timeout_seconds: number
  /** Per QA run, over its five stages. */
  qa_cost_ceiling_usd: number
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
  /** Never set on a QA run's. */
  unit_id: string | null
  /** The state `resume` returns to: a request's on a request, a QA run's on a QA run. */
  resume_to: RequestState | QaState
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
  /** For `qa_cancel` and `qa_resume`; never together with `request_id`. */
  qa_run_id: string | null
}

export interface Outcome {
  action_id: string
  at: Epoch
  ok: boolean
  request_id: string | null
  code: string
  /** The QA run the action was of, or that `qa_create` made; never together with `request_id`. */
  qa_run_id: string | null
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

// --- the QA mode's answers and bodies (docs/factory.md, section 17.10) ---

/** What a QA run is of and what started it. Exactly one of `pr_number`, `tag` and `ref` names the target. */
export interface QaSource {
  kind: QaSourceKind
  repo: string
  /** The pull request, for `pull_request` and `label`, and for a page target that named one. */
  pr_number: number | null
  /** The tag's name, for `tag` and for a page target that named one. */
  tag: string | null
  /** The branch or commit a page target named, as given. */
  ref: string | null
  /** The pull request's, or the commit's on GitHub. */
  url: string
  /** The author (`pull_request`), the maintainer who set the label (`label`), `github` for a tag, `page` for the form. */
  created_by: string
  trigger_event_id: number | null
  /** `qa:<repo>:pull:<n>:<event id or open>`, `qa:<repo>:label:<n>:<event id>`, `qa:<repo>:tag:<name>` or `qa:<repo>:page:<action id>`. */
  origin: string
}

/** What one stage's report said: its verdict and its second line, cut to 200 characters. */
export interface QaVerdict {
  stage: Stage
  verdict: QaVerdictWord
  summary: string
}

/** Why a due stage of a QA run is not started yet, as the factory wrote it down; taken off when the stage starts. */
export interface QaWait {
  stage: Stage
  reason: QaWaitReason
  /** When the reason was first written; the same reason in later rounds keeps it. */
  since: Epoch
}

/** One QA run: one target, one head, five stage runs in two phases, and a report. Pinned to `head`: a push after it changes nothing here. */
export interface QaRun {
  /** `qa-<12 hex>`. */
  id: string
  source: QaSource
  /** The commit that is checked. */
  head: string
  /** What the diff is against: the merge base with the default branch, or the nearest earlier tag; null without one. */
  base: string | null
  /** One line for the list: the pull request's title, the tag's name, or the page's target. */
  title: string
  state: QaState
  created_at: Epoch
  updated_at: Epoch
  /** `qa/<run id>`, relative to the factory's data folder; the factory's own files are under `record/qa/<run id>/`. */
  folder: string
  /** Whether the default branch had `.factory/qa.md` when the worktree was made; null before that. */
  recipe: boolean | null
  runs: StageRun[]
  events: Event[]
  /** One per stage whose report met its form, in board order. */
  verdicts: QaVerdict[]
  /** The whole run's: READY only when all five are; set when the run is reported. */
  verdict: QaVerdictWord | null
  attention: Attention | null
  stage_failures: number
  resume_to: QaState | null
  state_since: Epoch
  /** Why each due stage is not started yet, one per stage. Missing in an answer from a backend from before it was written down. */
  waits?: QaWait[]
}

/** One of the five stages of a QA run as the page draws it: where it stands, its verdict, its last run, and why it waits if it does (docs/factory.md, section 17.15). */
export interface QaStage {
  stage: Stage
  state: QaStageState
  /** Once the stage's report met its form. */
  verdict: QaVerdictWord | null
  /** How many runs of the stage are on record; 0 before the first. */
  attempt: number
  /** The last run's status; null before the first. */
  status: RunStatus | null
  started_at: Epoch | null
  ended_at: Epoch | null
  /** While `state` is `waiting` and the factory wrote down why; null otherwise. */
  waiting: QaWaitReason | null
  waiting_since: Epoch | null
}

/** One line of the QA list: the run, what it cost, the stages its state runs now, and where each of the five stands. */
export interface QaRow {
  run: QaRun
  cost: Cost
  stages: Stage[]
  /** The five stages in board order. Missing in an answer from a backend from before it. */
  board?: QaStage[]
}

/** GET /api/factory/qa: the runs that need a person first, then the newest first. */
export interface QaList {
  now: string
  runs: QaRow[]
}

/** GET /api/factory/qa/detail?id= */
export interface QaDetail {
  now: string
  run: QaRun
  /** Where `run.folder` is on this machine. */
  folder_path: string
  cost: Cost
  stages: Stage[]
  /** The composed report is on disk: `GET /api/factory/qa/text?of=report` has it. */
  has_report: boolean
  /** The outcomes of the person's actions on this run, newest first. */
  outcomes: Outcome[]
  /** How far the report of a tag's run got to GitHub, or null: a pull request's goes with its comment, a page run's goes nowhere. */
  report: QaReportState | null
  /** With `failed`: what GitHub answered the last time, redacted. */
  report_error: string | null
  /** As in `QaRow`. */
  board?: QaStage[]
}

/** GET /api/factory/qa/text?id=&of=: the whole report, or the text of the pull request or tag the run is of, hidden characters marked. */
export interface QaText {
  id: string
  of: QaTextOf
  /** `recorded`, `unreadable` or `none`, never `changed`: these are the factory's own copies. */
  status: Exclude<TextStatus, 'changed'>
  /** A report: `report`. A pull request: `title` and `body`. A tag: `message`. Empty unless `recorded`. */
  parts: Record<string, string>
}

/** POST /api/factory/qa (qa_create): the body. `#12` or `12` for a pull request, a tag's name, a branch's name or a commit. */
export interface QaBody {
  target: string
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

/** POST /api/factory/requests/resume, /cancel: the body. Also the body of /api/factory/qa/cancel and /qa/resume, with a QA run's id. */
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
