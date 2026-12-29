// Every sentence the factory pages show, in Japanese and in English, in one place.
//
// The two tables have the same shape (the type below holds them to it), as the
// page's own `words.ts` does. The factory's pages take the page's `Words` for
// what the two share (loading, reload, the error sentences, the money and time
// formatters) and this table for what is the factory's own. Nothing outside
// this file holds a sentence.
//
// Names the backend may send that this table has no word for (a state a newer
// backend added, a reason, a warning) are shown as they are: `nameOf` below.

import type { AttentionReason, EventKind, MergeMethod, QaSourceKind, QaStageState, QaState, QaVerdictWord, QaWaitReason, RequestState, RunStatus, Stage, StartWay, TextOf, TextStatus, TokenSource, UnitKind, UnitState, WritingLanguage } from '../factoryTypes'
import { languageOf, type Language, type Words } from '../words'

export interface Attention {
  /** What happened, one sentence. */
  what: string
  /** Where to look and what to do next, in a few short sentences. */
  before: string
  /** The same for a request made on the page, when the advice names the issue. */
  beforeFromPage?: string
  /** The same for a QA run, when the advice names the request or one of the requests' settings; a QA run has settings of its own. */
  beforeQa?: string
  /** The link to "Before you start it" in the README, for a stop it has more on. */
  readme?: string
}

export interface FactoryWords {
  /** What opens `intro`. */
  about: string
  /** The box in the bar of a form that says what is wrong with it, for a screen reader. */
  formMessages: string
  intro: string
  pages: { list: string; create: string; detail: string; qa: string; settings: string; status: string }
  pagesLabel: string
  back: string
  requestState: Record<RequestState, string>
  unitState: Record<UnitState, string>
  stage: Record<Stage, string>
  runStatus: Record<RunStatus, string>
  eventKind: Record<EventKind, string>
  unitKind: Record<UnitKind, string>
  via: { label: string; page: string }
  tokenSource: Record<TokenSource, string>
  mergeMethod: Record<MergeMethod, string>
  /** The names of the two languages the factory can write in (`Settings.language`). */
  writingLanguage: Record<WritingLanguage, string>
  /** The QA mode (docs/factory.md, section 17): the words of its names. */
  qaState: Record<QaState, string>
  qaSource: Record<QaSourceKind, string>
  qaVerdict: Record<QaVerdictWord, string>
  /** The five stages of a QA run in a word each, for the marks on a list row (docs/factory.md, section 17.15). */
  qaStageShort: Record<string, string>
  /** Where a stage of a QA run stands (`QA_STAGE_STATES`). */
  qaStageState: Record<QaStageState, string>
  /** Why a due stage waits (`QA_WAIT_REASONS`): a word for the mark on the list, and the sentence for the table and the Now box. */
  qaWait: Record<QaWaitReason, { short: string; what: string }>
  /** The sentences of the QA page: the form, the list, the detail. */
  qa: {
    heading: string
    intro: string
    /** The form that runs QA on a target. */
    formHeading: string
    target: string
    targetHint: string
    /** The code that is checked runs under the owner's account, an outside pull request's too: said plainly beside the form. */
    runsAsOwner: string
    run: string
    sending: string
    sent: string
    /** The list. */
    listHeading: string
    empty: string
    colTarget: string
    colHead: string
    colState: string
    colVerdict: string
    colCost: string
    colWhen: string
    /** The marks on a list row, said to a screen reader as the five stages of the target. */
    marks: (target: string) => string
    /** Under the marks: the time of the newest event, start of a role or end of a role, and how long ago that was. */
    lastMove: (time: string, ago: string) => string
    /** The factory's own sign of life over the list and the detail: the clock time of its last round, and how long ago. */
    lastRound: (time: string, ago: string) => string
    lastRoundNever: string
    /** After it, in the warning colour, when the last round is older than the backend allows (`alive` is false). */
    maybeStopped: string
    /** A stage that is due, about which the factory has not said yet why it waits: its next round does. */
    waitNext: { short: string; what: string }
    /** A reason the table has no words for; the backend's name is shown beside it. */
    waitUnknown: { short: string; what: string }
    /** How long a stage has waited. */
    waitedFor: (duration: string) => string
    /** The detail's table of stages: the columns beside the stage, the role, the verdict and the summary. */
    colStarted: string
    colElapsed: string
    colAttempt: string
    /** The Now box of the detail: the roles that run and the stages that wait, or that there is neither. */
    nowRunning: string
    nowWaiting: string
    nowNothing: string
    pr: (number: number) => string
    tag: (name: string) => string
    /** Before the report: the whole run has no verdict yet. */
    noVerdict: string
    /** The detail. */
    detailHeading: string
    back: string
    pinned: (head: string) => string
    noRecipe: string
    stagesHeading: string
    colStage: string
    colRole: string
    colSummary: string
    /** A stage whose report has not come yet. */
    noSummary: string
    reportHeading: string
    noReport: string
    openTarget: string
    cancel: string
    resume: string
    /** What the factory writes to GitHub, and what it never does. */
    writesNote: string
    /** After it, for a run from the page. */
    pageWritesNothing: string
    /** Under the empty list: how a run comes about, with the label that asks for one, or null while it is not known. */
    emptyNext: (label: string | null) => string
    openTitle: (title: string) => string
    /** Over the table of the list and the detail's first line: the whole run's verdict. */
    verdictHeading: string
    /** A run that ended without a verdict: cancelled. */
    noVerdictEver: string
    /** What is wrong with the form. */
    needTarget: string
    badTarget: string
    /** After the factory took the run: open it, or ask for another. */
    openNew: string
    another: string
    /** The pull request's text, or the tag's, behind its heading. */
    prHeading: string
    tagHeading: string
    textUnreadable: string
    textNone: string
    /** The question before a cancel, by what started the run: a pull request's comment and label change, a tag's or the page's run writes nothing. */
    cancelConfirm: (kind: QaSourceKind) => string
    /** The `created` event of a QA run; the shared table's word is for a request. */
    eventCreated: string
    /** Under the cost: which setting the ceiling of a QA run is, by its name in Settings. */
    ceilingSetting: string
    /** Over the report of a tag's or a pull request's run: it is on its way to GitHub, or GitHub refused it three times and it is here alone. */
    reportSending: string
    reportFailed: (error: string | null) => string
    /** The head of a run that is not of a pull request: pinned, with no label to set again. */
    checked: (head: string) => string
    /** The facts of a run. */
    base: string
    startedBy: string
    createdAt: string
  }
  attention: Record<AttentionReason, Attention>
  /** For a reason this table has no words for: the backend's name is shown beside these. */
  attentionUnknown: Attention
  /** What the factory's own short English phrases mean, by the phrase: said beside the detail of a stop and the note of a run. */
  phrases: Record<string, string>
  warnings: Record<string, string>
  /** What the factory answered to a button, by the short code in the outcome. */
  outcomes: Record<string, string>
  /** The factory routes' own refusals, by code; the page's own table has the rest. */
  errors: Record<string, string>
  now: {
    /** `took`: how long the run has been going, empty while it is not known. */
    running: (stage: string, role: string, took: string) => string
    starting: (stage: string, role: string) => string
    /** A run whose start waits for the person's permission. */
    asking: (stage: string, role: string) => string
    /** Under it on the list: where to give the permission. */
    askingHint: string
    startHint: string
    due: (stage: string, role: string) => string
    unit: (unit: string, state: string) => string
    awaitingApproval: string
    received: string
    stopped: string
    nothing: string
  }
  /** The boxes in which the person allows a role to start, on a request's page alone. */
  approval: {
    area: string
    /** Of the unit and the stage. */
    heading: (place: string) => string
    question: string
    input: string
    purpose: string
    cut: string
    final: string
    /** Before the press, and after it, while the factory is not running. */
    deadBefore: string
    allowedDead: string
    allow: string
    sending: string
    allowed: string
    already: string
    notFound: string
    forbidden: string
    unknown: string
    /** Behind it, when there was an answer with a number. */
    http: (status: number) => string
    vanished: string
    replaced: string
    cancelPending: string
    notApproved: string
    appPage: string
    /** For a run that waits and has no button; with `noButtonFor` beside runs that have one. */
    fallback: string
    noButtonFor: (runs: string) => string
    reading: string
    unread: string
    stale: string
    /** Said to a screen reader, not shown. */
    ready: (runs: string) => string
  }
  cost: {
    heading: string
    soFar: string
    pending: (count: number) => string
    unknownRuns: (count: number) => string
    unpriced: (count: number) => string
    creditsNotInCeiling: string
    turns: (count: number) => string
    runs: (count: number) => string
    ceilingNote: string
    /** The factory's detail of a stop for cost, said with the amounts in the page's language. */
    spentOfCeiling: (spent: string, ceiling: string) => string
  }
  steps: {
    label: string
    stepOf: (at: number, of: number, name: string) => string
    stoppedAt: (name: string) => string
    cancelledAt: (name: string) => string
  }
  time: {
    duration: (seconds: number) => string
    /** Of a run that is still going. */
    soFar: (duration: string) => string
    notYet: string
    /** How long ago something was. */
    ago: (duration: string) => string
  }
  list: {
    heading: string
    intro: string
    /** With the label that starts a request, or null while it is not known. */
    empty: (label: string | null) => string
    emptyFiltered: string
    filterState: string
    all: string
    source: string
    page: string
    issue: (number: number) => string
    title: string
    state: string
    /** Beside the state of a request that goes on only once the person does something. */
    yourTurn: string
    /** How many of those there are, whatever the list is narrowed to. */
    turns: (count: number) => string
    now: string
    /** Over the column that says what is going on, and why a request stopped. */
    nowNext: string
    units: string
    noUnits: string
    /** A plan whose units start after the approval. */
    planned: (count: number) => string
    cost: string
    openTitle: (title: string) => string
    pr: (number: number) => string
    newWindow: string
    refreshed: (time: string) => string
    autoRefresh: string
    create: string
  }
  create: {
    heading: string
    intro: string
    /** Over the title and the body. */
    groupRequest: string
    title: string
    titleHint: string
    body: string
    bodyHint: string
    /** The headings the factory's intake reads, as the text area starts. Fixed tokens: the same in both languages. */
    template: string
    repo: string
    /** Beside the factory's own repository, which is not asked for. */
    repoHint: string
    /** Under the field, while the factory has no repository yet. */
    repoForm: string
    send: string
    sending: string
    needTitle: string
    needBody: string
    needWords: string
    needRepo: string
    needRepoForm: string
    /** How much of what can be sent at once is used, in KB. */
    size: (used: number, limit: number) => string
    tooBig: (over: number) => string
    openNew: string
    another: string
  }
  /**
   * The note that Kiro Crew asks before each role starts, on the two pages where the person is about to send work off. It
   * names no setting: what that changes on the whole machine, and its risks, are read in the README first.
   */
  startPermission: {
    heading: string
    every: string
    /** On the page of a new request: how often from there on. */
    create: string
    /** In the approve box: how often after the approval. */
    approve: string
    /** On the QA page: how often for one QA run. */
    qa: string
    keepOpen: string
    /** Before `link`. */
    off: string
    /** The link to that part of the README, also on the status page. */
    link: string
    lag: string
  }
  waiting: {
    heading: string
    text: string
    /** On the list and a request, when the factory is not running. */
    notRunning: string
    /** The same box when the factory is not running, so nothing would come. */
    deadHeading: string
    dead: string
    actionId: (id: string) => string
    ok: string
    refused: string
    checking: string
    noLonger: string
  }
  detail: {
    loading: string
    folder: string
    input: string
    inputNone: string
    inputTaken: (time: string) => string
    frozen: string
    hash: string
    plan: string
    planNone: string
    planId: string
    planTitle: string
    planKind: string
    planDependsOn: string
    planFiles: string
    planDoneWhen: string
    approval: string
    approvalNone: string
    approvedBy: (who: string, via: string, time: string) => string
    /** The button beside the plan's heading that leads down to the approve box. */
    toApproval: string
    approvePlan: string
    approving: string
    approveNote: (pulls: number) => string
    approveCeiling: (amount: string) => string
    approveCeilingUnread: string
    planChanged: string
    planUnread: string
    /** In the approve box while the whole text is not on screen. */
    textFirst: string
    /** With the label that starts a request, or null while it is not known. */
    editedAfterApproval: (label: string | null) => string
    units: string
    unitsNone: string
    unitNoPr: string
    draft: string
    mergedAs: (sha: string) => string
    branch: string
    counts: { ci_red: string; not_ready: string; verify_failed: string; merge_failed: string; stage_failures: string }
    /** What opens and closes the runs, the events and the results; it names them, for when they are closed. */
    history: string
    runs: string
    runsNone: string
    runStage: string
    runRole: string
    runModel: string
    runEffort: string
    runStatus: string
    runStarted: string
    runTook: string
    runOutputs: string
    runNote: string
    runAttempt: (attempt: number) => string
    events: string
    eventsNone: string
    eventUnit: string
    who: { factory: string; github: string; clock: string; page: string; person: (login: string) => string; role: (name: string) => string }
    outcomes: string
    outcomesNone: string
    attentionHeading: string
    attentionSince: (time: string) => string
    attentionUnit: (unit: string) => string
    attentionResumeTo: (state: string) => string
    attentionBefore: string
    attentionDetail: string
    attentionPr: string
    /** Before the whole paths of the files a stop tells the person to read. */
    attentionFiles: string
    /** How long the request or a unit has been in its state, by the state's name. */
    inState: (state: string, duration: string) => string
    /** What a finished request came to, one short sentence each. */
    donePulls: (count: number) => string
    doneCost: (amount: string) => string
    doneTook: (duration: string) => string
    resume: string
    cancel: string
    cancelConfirm: string
    cancelYes: string
    cancelNo: string
    working: string
  }
  /** Characters that are drawn as nothing or turn the direction of text, and long runs of blanks, each replaced by a mark (`marked.ts`). */
  hidden: {
    found: (count: number, places: string) => string
    /** Between two places, each with its count. */
    and: string
    table: string
    count: (count: number) => string
    inputUnread: string
  }
  /** The whole text of the plan and of the request. */
  text: Record<TextOf, { heading: string } & Record<Exclude<TextStatus, 'recorded'>, string>> & {
    reading: string
    /** After the reason a text could not be read. */
    again: string
    /** How long a part is: a long one scrolls in a frame of its own. */
    lines: (count: number) => string
    /** A part by its name: a file of the plan, or `title` and `body`. */
    parts: Record<string, string>
  }
  settings: {
    heading: string
    intro: string
    /** Over the repository, its default branch, the merge method and the language the factory writes in. */
    groupRepo: string
    repo: string
    repoNote: string
    /** Under an empty repository, here and in a new request: a factory that never ran has none. */
    repoUnset: string
    default_branch: string
    merge_method: string
    language: string
    /** Under the language: what it covers, and that the headings and verdict words stay. */
    languageNote: string
    labels: string
    labelTrigger: string
    labelApprove: string
    labelStop: string
    labelStatePrefix: string
    labelQaTrigger: string
    labelQaPrefix: string
    limits: string
    cost_ceiling_usd: string
    stage_timeout_seconds: string
    stage_retries: string
    start_approval_wait_seconds: string
    start_retries: string
    github_writes_per_hour: string
    max_ci_red: string
    max_not_ready: string
    max_verify_failed: string
    max_merge_failed: string
    poll_seconds: string
    max_parallel_runs: string
    max_parallel_units: string
    /** Over the QA mode (docs/factory.md, section 17.8). */
    groupQa: string
    qa_on_pull_requests: string
    qa_factory_prs: string
    qa_tag_pattern: string
    /** Under the pattern: two examples. */
    qaTagPatternHint: string
    qa_stage_timeout_seconds: string
    qa_cost_ceiling_usd: string
    roleModels: string
    roleModelsNote: string
    roleModelDefault: string
    roleEfforts: string
    roleEffortsNote: string
    roleEffortDefault: string
    /** Shown faintly beside a role left at the kit's default, with that default. */
    roleEffortIs: (effort: string) => string
    save: string
    saving: string
    nothingChanged: string
    badNumber: (field: string, low: number, high: number) => string
    badAmount: (field: string, high: number) => string
    /** The tag pattern is at most `high` characters. */
    badPattern: (field: string, high: number) => string
    saved: string
  }
  status: {
    heading: string
    intro: string
    alive: string
    dead: string
    deadNote: string
    /** In its place for a factory that was never started. */
    neverNote: string
    /** What to know before the first start: what it is, what it needs, what to look out for. */
    before: { heading: string; what: string; needsLabel: string; needs: string[]; careLabel: string; care: string[]; readme: string }
    startCommand: string
    /** Right before the command, for a factory that was never started: what to read first. */
    readFirst: string
    /** The versions it needs: the `python3` that comes with macOS is older. */
    startPython: string
    startNote: string
    /** With the command that starts the factory one way: how to have the other one. */
    otherWay: { cli: string; app: string; readme: string }
    stop: string
    /** Kiro Crew did not start the factory, so nothing done to the app stops it. */
    stopNote: string
    stopReadme: string
    /** Beside a command that still has `owner/name` in it. */
    startRepo: string
    /** Over the list of what the last round saw. */
    facts: string
    pid: string
    version: string
    lastTick: string
    gateway: string
    gatewayYes: string
    gatewayNo: string
    unknown: string
    approvalMode: string
    startWay: string
    /** Each says whether a person is asked. */
    startWays: { cli: string; app: string }
    launchedBy: string
    /** Who started the resident process: a person, or a login service that starts it again. */
    launchers: { hand: string; launchd: string; systemd: string }
    unattended: string
    unattendedYes: string
    /** Why not, by who is asked for what (`unattendedCause` in parts.tsx). */
    unattendedNoStart: string
    unattendedNoTool: string
    tokenSource: string
    /** Before the first start: nothing has looked yet. */
    tokenNever: string
    writes: string
    writesOf: (used: number, limit: number) => string
    writesUsed: (used: number) => string
    protectedBranch: string
    protectedYes: string
    protectedNo: string
    warnings: string
    warningsNone: string
    /** Before the two names of a default branch that do not agree. */
    branchOurs: string
    branchTheirs: string
    /** Of a factory that does not run any more: what its last round saw. */
    warningsLast: string
    /** The same, over the warnings it had then. */
    warningsThen: string
    /** Before the first start: nothing has looked yet. */
    warningsNever: string
    inbox: string
    inboxCount: (count: number) => string
  }
}

const APP = '~/.kiro/crew/apps/agent-harness-kit'
/** The part of the README on the factory. */
export const README = 'https://github.com/Sibakeny/agent-harness-kit#run-the-factory'
export const README_BEFORE = 'https://github.com/Sibakeny/agent-harness-kit#before-you-start-it'
export const README_STOP = 'https://github.com/Sibakeny/agent-harness-kit#stop-it'
export const README_UNASKED = 'https://github.com/Sibakeny/agent-harness-kit#let-the-roles-start-without-asking'
export const README_BY_APP = 'https://github.com/Sibakeny/agent-harness-kit#start-roles-without-being-asked'
/** Stands in the start command until the factory's repository is known. */
const ANY_REPO = 'owner/name'

/** Whether a repository has the form the backend takes (`_REPO` in backend/factory/model.py). */
export const isRepo = (name: string) => /^[A-Za-z0-9][A-Za-z0-9._-]{0,99}\/[A-Za-z0-9][A-Za-z0-9._-]{0,99}$/.test(name)

/**
 * The command that starts the resident process of the installed app (docs/factory.md, the tick section), with the
 * factory's repository in it, and the way its roles were started last. Not a sentence: the same in both languages. It is
 * made to be pasted into a shell, so a repository that has not the form the backend takes is left out of it.
 */
export function startCommand(repo?: string, way?: StartWay | null): string {
  const named = repo && isRepo(repo) ? repo : ANY_REPO
  return `cd ${APP}/backend && python3 -m factory.resident --data ${APP}/data --repo ${named}${way === 'app' ? ' --start-with app' : ''}`
}

/** The headings the factory's intake reads, as the body of a new request starts. The same in both languages. */
const TEMPLATE = '## What and why\n\n\n## Acceptance criteria\n- \n\n## Pointers\n- \n\n## Out of scope\n- \n'

const JA: FactoryWords = {
  about: '工場のしくみ',
  formMessages: 'フォームの知らせ',
  intro: 'issue か、この画面から出した依頼を、10 の役が計画から作成、確認まで進めます。計画は、PR 1 本ぶんの仕事（unit）に分かれます。工場が聞く承認は、計画の 1 回だけです。これとは別に、Kiro Crew の初めの設定では、役が 1 回始まるたびに開始の許可を聞かれます。PR のマージに人の承認はありません。PR は、テストとレビューが通ると既定ブランチに入ります。',
  pages: { list: '依頼の一覧', create: '依頼を作る', detail: '依頼の詳細', qa: 'QA', settings: '設定', status: '工場の状態' },
  pagesLabel: '工場のページ',
  back: '一覧へ戻る',
  requestState: {
    received: '受け取り済み',
    intake: '取り込み中',
    planning: '計画中',
    plan_check: '計画の審査中',
    awaiting_approval: '承認待ち',
    building: '製作中',
    done: '完了',
    needs_attention: '要注意',
    cancelled: '取り消し',
  },
  unitState: {
    queued: '順番待ち',
    designing: '画面の仕様',
    implementing: '実装中',
    verifying: '検査中',
    fixing: '修正中',
    preparing_pr: 'PR の準備中',
    awaiting_ci: 'CI 待ち',
    reviewing: 'レビュー中',
    merging: 'マージ中',
    merged: 'マージ済み',
    failed: '失敗',
  },
  stage: {
    intake: '取り込み',
    design_plan: '設計',
    split: 'unit 分割',
    plan_check_product: '計画の審査（製品）',
    plan_check_architecture: '計画の審査（設計）',
    design: '画面の仕様',
    implement: '実装',
    fix: '修正',
    verify: '検査',
    security: 'セキュリティ',
    prepare_pr: 'PR の準備',
    review: 'レビュー',
    qa_function: 'QA: 動くか',
    qa_security: 'QA: 安全',
    qa_release: 'QA: リリースの形',
    qa_experience: 'QA: 使う人の目',
    qa_acceptance: 'QA: 約束',
  },
  runStatus: {
    starting: '開始待ち',
    running: '動作中',
    finished: '終了',
    failed: '失敗',
    timed_out: '時間切れ',
    blocked_on_approval: '開始の許可が出ず停止',
    lost: '記録が消えた',
  },
  eventKind: {
    created: '依頼を記録した',
    intake_started: '取り込みを始めた',
    intake_done: '要件ができた',
    plan_done: '計画ができた',
    plan_empty: '計画に、作る物が 1 つも無かった',
    plan_check_ready: '計画の審査が READY',
    plan_check_not_ready: '計画の審査が NOT-READY',
    approved: '計画が承認された',
    input_changed: '本文が変わった',
    cancelled: '取り消された',
    cost_ceiling_reached: '費用が上限に達した',
    resumed: '再開した',
    run_failed: '実行が失敗した',
    run_timed_out: '実行が時間切れになった',
    run_blocked_on_approval: '開始の許可が出ず、実行が止まった',
    unattended_not_possible: '無人運転ができない設定だった',
    model_unavailable: 'モデルの名前が断られた',
    unit_started: 'unit を始めた',
    design_done: '画面の仕様ができた',
    implement_done: '実装ができた',
    fix_done: '修正ができた',
    verify_passed: '検査に合格した',
    verify_failed: '検査に不合格だった',
    pr_ready: 'PR を開いた',
    ci_green: 'CI が緑になった',
    ci_red: 'CI が赤になった',
    review_ready: 'レビューが READY',
    review_not_ready: 'レビューが NOT-READY',
    merged: 'マージされた',
    merge_failed: 'マージに失敗した',
    branch_behind: '既定ブランチが先に進んでいた',
    caught_up: '工場が既定ブランチを取り込んで push した',
    review_holds: '変更は同じなので、レビューはそのまま',
    pr_closed_by_person: '人が PR を閉じた',
    qa_started: 'QA を始めた',
    checking_done: '段 1 の 3 つの報告が揃った',
    judging_done: '段 2 の 2 つの報告が揃い、報告をまとめた',
    qa_cancelled: 'QA が取り消された',
  },
  unitKind: { code: 'コード', ui: '画面', docs: '文書' },
  via: { label: 'issue のラベル', page: 'この画面' },
  tokenSource: { env: '専用トークン（AHK_FACTORY_GITHUB_TOKEN）', gh: 'この機械の gh のログイン（持ち主の全権限）', none: '無し（GitHub に触れません）' },
  mergeMethod: { merge: 'マージコミット', squash: 'スカッシュ' },
  writingLanguage: { ja: '日本語', en: '英語' },
  qaState: {
    received: '受け付け',
    checking: '検分中（段 1）',
    judging: '判断中（段 2）',
    reported: '報告済み',
    needs_attention: '要注意',
    cancelled: '取り消し',
  },
  qaSource: {
    pull_request: 'PR が開いた',
    label: 'ラベル',
    tag: 'tag が push された',
    page: 'この画面',
  },
  qaVerdict: { READY: 'READY（出せる）', 'NOT-READY': 'NOT-READY（出せない）' },
  qaStageShort: { qa_function: '動くか', qa_security: '安全', qa_release: '形', qa_experience: '目', qa_acceptance: '約束' },
  qaStageState: { not_yet: 'まだ', waiting: '待ち', starting: '開始待ち', running: '動作中', finished: '終了', failed: '失敗' },
  qaWait: {
    no_github: { short: 'トークン無し', what: 'GitHub のトークンが無いので、工場は何も始められません。' },
    github_unreachable: { short: 'GitHub 不通', what: 'この見回りでは GitHub に届かなかったので、始めていません。' },
    default_branch_mismatch: { short: 'ブランチ名', what: '既定ブランチの名前が設定と GitHub で違う間は、役を始めません。' },
    kiro_crew_busy: { short: 'Kiro Crew 混雑', what: 'Kiro Crew が混んでいます。次の見回りでもう一度頼みます。' },
    earlier_run_alive: { short: '前の実行', what: '前の実行がまだ生きているので、その横では始めません。' },
    kiro_crew_unreachable: { short: 'Kiro Crew 不通', what: 'Kiro Crew に届きません。届いた最初の見回りで始めます。' },
    no_place: { short: '空き待ち', what: '同時に動かす実行の数がいっぱいです。空くと始めます。' },
    one_at_a_time: { short: '順番待ち', what: 'ほかの QA の実行の「動くか」が動いています。製品とブラウザは一度に 1 つです。' },
    retry_pause: { short: '間を置く', what: '前の起動が始まらずに終わったので、少し間を置いてからやり直します。' },
    backend_not_taking: { short: 'アプリ待ち', what: 'アプリのバックエンドが起動を受け取りませんでした。次の見回りでもう一度頼みます。' },
  },
  qa: {
    heading: 'QA',
    intro: 'リポジトリの 1 つの commit を、キットの 5 つの役がリリースできる品質かどうか検分します。段 1 では、動くか、安全か、リリースの形かを 3 つの役が同時に見ます。段 2 では、使う人の目と約束の 2 つの役が、段 1 の報告と画面を読みます。工場が報告を 1 つにまとめ、PR にはコメント 1 つとラベルだけを書きます。code は変えず、マージも動かしません。',
    formHeading: 'QA を走らせる',
    target: '対象',
    targetHint: 'PR の番号（#12 か 12）、tag の名前、branch の名前、または commit（40 桁）。',
    runsAsOwner: '検分する code は、この機械で、あなたのアカウントの権限で動きます。検査コマンドも、製品の起動も、ブラウザもです。外の人の PR も同じなので、読んでから頼んでください。',
    run: '走らせる',
    sending: '送っています',
    sent: '工場が受け取るまで待っています。',
    listHeading: 'QA の実行',
    empty: 'QA の実行はまだありません。',
    colTarget: '対象',
    colHead: 'commit',
    colState: '状態',
    colVerdict: '判定',
    colCost: '費用',
    colWhen: 'いつ',
    marks: (target) => `${target} の 5 つの工程`,
    lastMove: (time, ago) => `最後の動き: ${time}（${ago}）`,
    lastRound: (time, ago) => `工場の最後の見回り: ${time}（${ago}）`,
    lastRoundNever: '工場の最後の見回り: まだありません',
    maybeStopped: '工場が止まっているかもしれません',
    waitNext: { short: '次の見回り', what: '起動の番です。工場の次の見回りで始めるか、待つ理由が出ます。' },
    waitUnknown: { short: '待ち', what: '待っていますが、理由はこの画面の知らない物です。' },
    waitedFor: (duration) => `${duration}待ち`,
    colStarted: '開始',
    colElapsed: '経過',
    colAttempt: '回',
    nowRunning: '動いている役',
    nowWaiting: '待っている工程',
    nowNothing: '動いている役も、待っている工程もありません。工場の見回りの間です。',
    pr: (number) => `PR #${number}`,
    tag: (name) => `tag ${name}`,
    noVerdict: '判定はまだ',
    detailHeading: 'QA の実行の詳細',
    back: 'QA の一覧へ戻る',
    pinned: (head) => `検分するのは commit ${head} です。その後の push では変わりません。新しい head を見るには、PR にラベルを付け直してください。`,
    noRecipe: '既定ブランチにレシピ（.factory/qa.md）が無いので、画面は操作していません。',
    stagesHeading: '5 つの工程',
    colStage: '工程',
    colRole: '役',
    colSummary: '要約',
    noSummary: '報告はまだ',
    reportHeading: '報告',
    noReport: '報告はまだありません。5 つの工程が終わると、工場がまとめます。',
    openTarget: 'GitHub で開く',
    cancel: '取り消す',
    resume: '再開する',
    writesNote: 'GitHub に書くのは、PR へのコメント 1 つとラベル（tag なら commit へのコメント 1 つ）だけです。レビューも、承認も、マージも、push もしません。',
    pageWritesNothing: 'この画面から走らせた実行は、GitHub に何も書きません。報告はここにだけ出ます。',
    emptyNext: (label) => `保守者の PR がレビューに出るか、PR に${label ? `「${label}」ラベル` : '設定にある、QA を頼むラベル'}を付けるか、設定の形に合う tag が push されると始まります。「QA を走らせる」で、この画面からも頼めます。`,
    openTitle: (title) => `${title} の詳細を開く`,
    verdictHeading: '総合の判定',
    noVerdictEver: '判定なし',
    needTarget: '対象を書いてください。PR の番号、tag の名前、branch の名前、または commit です。',
    badTarget: '対象に使えるのは英数字と # . _ / - だけで、200 字までです。先頭の - や /、末尾の /、「..」、@ は使えません。',
    openNew: 'この実行を開く',
    another: 'もう 1 件走らせる',
    prHeading: 'PR の題名と本文',
    tagHeading: 'tag の文',
    textUnreadable: '工場の写しを画面に出せません。記録のフォルダで、ファイルの権限、文字コード（UTF-8）、大きさ（1 MB まで）を確かめてください。',
    textNone: '工場の記録に、この文の写しがまだありません。',
    cancelConfirm: (kind) =>
      kind === 'page'
        ? 'この QA の実行を取り消しますか。工場はこの実行に何もしなくなります。GitHub には何も書きません。動いている役は、止められる始め方なら工場が止めます。'
        : kind === 'tag'
          ? 'この QA の実行を取り消しますか。工場はこの実行に何もしなくなります。GitHub には何も書きません（tag の commit へのコメントは、報告ができた時にだけ書きます）。動いている役は、止められる始め方なら工場が止めます。'
          : 'この QA の実行を取り消しますか。工場はこの実行に何もしなくなり、PR の進み具合のコメントは「取り消し」に変わり、QA のラベルは外れます（その PR にもっと新しい実行があれば、ラベルはそちらの物なので残ります）。動いている役は、止められる始め方なら工場が止めます。',
    eventCreated: 'QA の実行を記録した',
    ceilingSetting: 'この実行の上限は、「設定」の「QA の実行 1 件の費用の上限（ドル）」です。',
    reportSending: '報告を GitHub に送っています。',
    reportFailed: (error) => `報告は 3 回試しても GitHub に書けませんでした${error ? `: ${error}` : ''}。報告はこのページに在ります。`,
    checked: (head) => `検分するのは commit ${head} です。`,
    base: '差分の比べ先',
    startedBy: '始めたのは',
    createdAt: '受け付け',
  },
  attention: {
    ci_red_repeatedly: {
      what: '自動テストが何度も失敗しました。',
      before: '下の PR で失敗したテストを確かめてください。「再開」を押すと、工場がもう一度直します。自分で直す時は、PR の branch に commit を足してから再開します。',
    },
    review_not_ready_twice: {
      what: 'レビュー役が、このままでは入れられないと何度も判断しました。',
      before: '指摘は下の「実行」の表の出力ファイルにあります。「再開」でもう一度直します。作り方から変えたい時は取り消して、依頼を出し直します。',
    },
    plan_not_ready_twice: {
      what: '計画が審査に何度も通りませんでした。',
      before: '指摘は下の「実行」の表の出力ファイルにあります。issue の文を直してから「再開」を押すと、新しい文で計画を作り直します。',
      beforeFromPage: '指摘は下の「実行」の表の出力ファイルにあります。「再開」で計画を作り直します。依頼の文を変えたい時は、取り消して、出し直します。',
    },
    plan_has_no_units: {
      what: '計画に、工場が作る物が 1 つもありませんでした。',
      before: '理由は下の「実行」の表の、split の出力ファイル（plan.md）にあります。GitHub の設定など、人がする事だけの依頼なら、取り消します。issue の文を直してから「再開」を押すと、新しい文で計画を作り直します。そのまま「再開」すると、同じ文でもう一度計画します。',
      beforeFromPage: '理由は下の「実行」の表の、split の出力ファイル（plan.md）にあります。人がする事だけの依頼なら、取り消します。「再開」で、同じ文でもう一度計画します。依頼の文を変えたい時は、取り消して、出し直します。',
    },
    verify_failed_repeatedly: {
      what: 'できた物が、完了の条件を何度も満たせませんでした。',
      before: '理由は下の「実行」の表の、検査の出力ファイルにあります。「再開」でもう一度直します。',
    },
    run_failed_repeatedly: {
      what: '役の実行が、結果を出さずに何度も終わりました。',
      before: '理由は、「詳細」と、下の「実行」の表の「メモ」にあります。時間が足りない時は、「設定」の「工程 1 回の上限（秒）」を上げます。Kiro Crew に届かない時は、Kiro Crew を起動します。それから再開します。',
      beforeQa: '理由は、「詳細」と、下の「実行」の表の「メモ」にあります。時間が足りない時は、「設定」の「QA の工程 1 回の上限（秒）」を上げます。Kiro Crew に届かない時は、Kiro Crew を起動します。それから再開します。',
    },
    awaiting_tool_approval: {
      what: '役の開始の許可が出ないまま、止まりました。工場は「設定」の回数だけ起動をやり直してから止まっています。',
      before: 'これは計画の承認とは別の、Kiro Crew の開始の許可です。ダッシュボードを開いたまま「再開」を押すと、新しい許可の問いがこのページに出ます。断る時とボタンが出ない時は、Approvals で答えてください。',
      readme: 'くわしくは README の「Before you start it」',
    },
    unattended_not_possible: {
      what: 'いまの Kiro Crew の設定では、人がいないと役が動けません。',
      before: '設定が今のままだと、「再開」を押しても、また同じ所で止まります。この依頼をやめるなら、取り消します。工場はこの設定を変えません。',
      beforeQa: '設定が今のままだと、「再開」を押しても、また同じ所で止まります。この QA の実行をやめるなら、取り消します。工場はこの設定を変えません。',
      readme: 'くわしくは README の「Before you start it」',
    },
    cost_ceiling: {
      what: '費用が上限に達しました。新しい役は始めず、動いていた役は最後まで動きます。',
      before: '続けるなら、「設定」で上限を使った額より大きくします。次の見回りで工場が自分で再開するので、「再開」は要りません。やめるなら取り消します。',
      beforeQa: '続けるなら、「設定」の「QA の実行 1 件の費用の上限（ドル）」を、使った額より大きくします。次の見回りで工場が自分で再開するので、「再開」は要りません。やめるなら取り消します。',
    },
    merge_failed_repeatedly: {
      what: 'PR を既定ブランチに入れられませんでした。',
      before: 'ほかの変更とぶつかったか、必須のチェックが通っていません。下の PR で理由を確かめ、直してから再開します。',
    },
    model_unavailable: {
      what: '役のモデルの名前を、この機械の Kiro Crew が断りました。',
      before: 'Kiro Crew を Claude Code のハーネスで動かすか、「設定」の「役ごとのモデル」で、その役に、使えるモデルの正式な名前を書きます。それから再開します。',
    },
    pr_closed_by_person: {
      what: '人が PR を閉じたので、止まりました。',
      before: '続けるなら「再開」を押します。工場が新しい PR を作ります。もう要らないなら、取り消します。',
    },
    branch_behind_repeatedly: {
      what: '既定ブランチが何度も先に進み、取り込み直しが上限に達しました。',
      before: '既定ブランチへの変更が落ち着いてから「再開」を押すと、工場がもう一度取り込みます。',
    },
  },
  attentionUnknown: {
    what: 'この版の画面が知らない理由で止まりました。',
    before: '理由の名前と詳細を読み、「工場の状態」と PR を確かめてから再開するか、取り消します。',
  },
  phrases: {
    'it did not end in time': '時間内に終わりませんでした',
    'it waited too long for a free place in Kiro Crew': 'Kiro Crew が空くのを待つうちに、時間が切れました',
    'Kiro Crew does not say whether the run started': '始まったかどうかを、Kiro Crew から聞けませんでした',
    'the run ended with an error': '実行がエラーで終わりました',
    "the model's usage limit was reached": 'モデルの利用の上限に達しました。上限が戻るのを待つか、「設定」で別のモデルにします',
    'a person stopped the run': '人が実行を止めました',
    'the review says NOT-READY': 'レビュー役が、まだ入れられないと判断しました',
    'the plan was judged NOT-READY': '審査の役が、計画に直す所があると判断しました',
    'the checks did not pass': '検査に通りませんでした',
    'the security review asks for changes': 'セキュリティの役が、直しを求めました',
    'no check ran': 'PR で動くチェックが、1 つも始まりませんでした',
    'the checks did not end': 'PR のチェックが、時間内に終わりませんでした',
    'the approval mode is': '役が道具を使う前に、人に許可を聞く設定です',
    'Kiro Crew does not take the model': 'この名前のモデルは、いまの Kiro Crew では使えません',
    'was closed without a merge': 'マージされないまま、閉じられました',
    'the default branch has commits that the pull request does not hold': '既定ブランチに、この PR がまだ取り込んでいない変更があります',
    'waits for a person to approve its start': '人が、開始の許可を出すのを待っています',
    'found by the first line of its task': '役への指示の 1 行目だけで見分けた実行です（起動の時に ID を記録できませんでした）',
    'the approval to start the run was not given': '開始の許可が、出ませんでした',
    'it never began': 'この実行は、始まりませんでした',
    'it never started': '始まった跡が、見つかりませんでした',
    'the start was not answered': '始めるように頼みましたが、Kiro Crew から答えがありませんでした',
    'its answer was not used': 'この実行の答えは、使いませんでした',
    'the run is gone and left no usable output': '実行が見当たらず、使える出力も残っていません',
    'the folder for the run could not be made ready': '実行に使うフォルダを、用意できませんでした',
    'GitHub does not say how the checks stand': 'PR のチェックの結果を、GitHub から聞けませんでした',
    'GitHub has no branch': 'その名前のブランチが、GitHub にありません。「設定」の「既定ブランチ」を直します',
  },
  warnings: {
    token_is_owner_login: '専用の GitHub トークンが無いので、この機械の gh のログイン（持ち主の全権限）で動いています。このままでも動きます。権限をせばめるなら、README の「A token of its own」を見てください。',
    default_branch_unprotected: '既定ブランチを守る決まりが足りません。GitHub のルールセットで、必須チェックと force push の禁止を付けると安全です。無くても、工場はテストとレビューが通った物だけを入れます。',
    github_writes_waiting: '1 時間の GitHub への書き込みが上限に達したので、issue のコメントとラベルの更新を次の見回りに回しています。依頼は先に進みます。待つだけでかまいません。',
    gateway_unreachable: 'Kiro Crew に届きません。Kiro Crew を起動してください。',
    timed_out_run_still_alive: '時間切れにした実行がまだ動いています。工場は Kiro Crew に止めるよう頼んでいます。止まらない時は、ダッシュボードで止めてください。',
    timed_out_run_cannot_be_stopped: '時間切れにした実行を、工場は止められません。コマンド（cli）で役を始めている時は止める手段が無く、--start-with app でも Kiro Crew が断る事があります。ダッシュボードでその実行を止めてください。',
    runs_waiting_for_start_approval: '役の実行が、開始の許可を待っています。一覧からその依頼を開くと、詳細ページで許可できます。断る時とボタンが出ない時は、Kiro Crew のダッシュボードの Approvals で答えてください。',
    inbox_unreadable: '読めない操作のファイルがあります。直すまで、画面からの操作は進みません。アプリのデータの factory/record/inbox フォルダで、ファイルの権限と中身を確かめてください。',
    github_unreachable: 'GitHub に届かないか、断られました。次の見回りでやり直します。続く時は、ネットと、この機械の gh のログインを確かめてください。',
    request_step_failed: 'ある依頼の手順が、思わぬ形で失敗しました。次の見回りでやり直します。続く時は、常駐プロセスのログ（起動した端末か、launchd や systemd のログ）を見てください。',
    default_branch_mismatch: '工場の設定の既定ブランチが、GitHub の既定ブランチと違います。合うまで、工場は役を始めず、PR も作らず、マージもしません。「設定」の「既定ブランチ」を直してください。',
    kiro_crew_busy: 'Kiro Crew が混んでいるので、役の開始を待っています。空くと、自分で始めます。待つだけでかまいません。ただし、Kiro Crew が開始を受けたのに役が始まらない事が、同じ工程で 6 回あると、依頼は「要注意」で止まります。',
    start_way_now_cli: '前は --start-with app を付けて始めた工場が、今は付けずに動いています。初めの設定では、役が始まるたびに開始の許可を聞かれます。戻すには、工場を止めて、起動コマンドの最後に --start-with app を付けて始めてください。わざと変えたのなら、このままでかまいません。',
    start_way_now_app: '前は --start-with app を付けずに始めた工場が、今は付けて動いています。役が始まる時も、道具を使う時も、あなたは聞かれません。戻すには、工場を止めて、起動コマンドの最後の --start-with app を外して始めてください。わざと変えたのなら、このままでかまいません。',
    role_efforts_not_passed: 'いまの始め方（--start-with app 無し）では、役ごとの effort（考える深さ）は役に渡りません。どの役も、Kiro Crew の設定（agent.reasoning_effort）の値で動きます。「設定」の「役ごとの effort」とキットの既定が効くのは、工場を --start-with app 付きで始めた時だけです。',
  },
  outcomes: {
    taken: '工場が受け取りました。',
    not_awaiting_approval: 'この依頼は承認待ちではありません。',
    not_the_text_that_was_planned: '計画したときの本文と違うので、承認を受け付けませんでした。取り込みからやり直します。',
    plan_changed: '計画が変わりました。新しい計画を読んでから、もう一度承認してください。',
    plan_files_changed: '計画のファイルが変わりました。この計画は承認できません。取り消して、もう一度依頼してください。',
    not_needs_attention: 'この依頼は止まっていません。',
    not_found: '依頼が見つかりません。',
    unknown_request: '依頼が見つかりません。',
    terminal: '終わった依頼には何もできません。',
    duplicate: '同じ操作を前に受け取っています。',
    other_repo: '設定の対象リポジトリと違うので、依頼を受け付けませんでした。',
    not_valid: '設定が受け取れない値があったので、保存しませんでした。',
    unknown_qa_run: 'QA の実行が見つかりません。',
    qa_target_not_found: 'GitHub に、その名前の PR、tag、branch、commit がありません。',
    qa_running: '同じ commit の QA がまだ動いています。',
  },
  errors: {
    plan_changed: '計画が変わりました。新しい計画を読んでから、もう一度承認してください。',
    not_awaiting_approval: 'この依頼は承認待ちではありません。',
    not_needs_attention: 'この依頼は止まっていません。',
    terminal: '終わった依頼には何もできません。',
    factory_not_running: '工場が動いていません。「工場の状態」を見てください。',
    inbox_full: '工場への操作が溜まりすぎています。工場が動いているか「工場の状態」で確かめてください。',
    backend_too_old: '動いているアプリが、この画面より古い版です。Kiro Crew を再起動してください。',
    state_unreadable: '工場の記録を読めません。工場とアプリの版が同じか確かめてください。',
  },
  now: {
    running: (stage, role, took) => (took ? `${stage}（${role}、始めてから ${took}）` : `${stage}（${role} が動作中）`),
    starting: (stage, role) => `${stage}（${role} が始まるのを待っています）`,
    asking: (stage, role) => `${stage}（${role}、あなたの許可待ち）`,
    askingHint: 'この依頼を開くと、詳細ページで許可できます。ボタンが出ない時は、Kiro Crew のダッシュボードの Approvals で答えてください。',
    startHint: 'なかなか始まらない時は、Kiro Crew のダッシュボードの Approvals に、開始の許可が来ていないか見てください。',
    due: (stage, role) => `${stage}（${role} の起動待ち）`,
    unit: (unit, state) => `${unit}: ${state}`,
    awaitingApproval: 'あなたの承認を待っています',
    received: '工場の取り込みを待っています',
    stopped: '止まっています',
    nothing: '—',
  },
  approval: {
    area: '開始の許可',
    heading: (place) => `開始の許可: ${place}`,
    question: 'Kiro Crew の問い',
    input: '入力',
    purpose: '目的',
    cut: 'Kiro Crew は指示の初めの 80 字だけを見せるので、途中で終わります。',
    final: '許可は取り消せません。始めた後に止める時は、ダッシュボードで実行を止めます。断る時は、Kiro Crew のダッシュボードの Approvals を使います。',
    deadBefore: '工場が動いていません。許可すると役は始まりますが、この画面の表示は、工場を起動するまで変わりません。',
    allowedDead: '許可しました。工場が動いていないので、起動するまで表示は変わりません。',
    allow: '許可する',
    sending: '送っています',
    allowed: '許可しました。上の「いま」の表示は、工場の次の回（既定で 1 分）で変わります。',
    already: 'この問いには、先に答えが出ていました。許可か断りかは、ここでは分かりません。工場の次の回で表示が変わります。',
    notFound: '許可できませんでした。もう答えが出たか、期限（2 時間）が切れています。依頼が「要注意」になったら「再開」を押すと、新しい問いがここに出ます。',
    forbidden: '許可できませんでした。あなたには、この許可を出す権利がありません。この Kiro Crew の持ち主に、Approvals で答えてもらってください。',
    unknown: '許可が届いたか分かりません。もう一度「許可する」を押すか、Kiro Crew のダッシュボードの Approvals で確かめてください。',
    http: (status) => `（HTTP ${status}）`,
    vanished: 'この問いは一覧から無くなりました。前の押下が届いたか、ほかで答えが出たか、期限が切れています。工場の次の回で表示が変わります。',
    replaced: '問いが新しくなりました。内容を読んでから許可してください。',
    cancelPending: '取り消しを送ったので、許可のボタンは出していません。この実行を断る時は Approvals を使います。',
    notApproved: 'このアプリから許可するには、足された権限の承認が要ります。承認するまでは、Kiro Crew のダッシュボードの Approvals で答えられます。承認しても変わらない時は、この画面を読み直してください。',
    appPage: 'このアプリの詳細ページで権限を承認する',
    fallback: '役の実行が、開始の許可を待っています。Kiro Crew のダッシュボードの Approvals で答えてください。もう答えた時は、工場の次の回で表示が変わります。',
    noButtonFor: (runs) => `ボタンを出せない実行: ${runs}`,
    reading: '開始の許可の問いを読んでいます。',
    unread: '開始の許可の問いを読めません。5 秒ごとに読み直しています。',
    stale: '問いを読み直せていません。下は、前に読んだ内容です。',
    ready: (runs) => `開始の許可を出せます: ${runs}`,
  },
  cost: {
    heading: '費用',
    soFar: 'ここまでの額',
    pending: (count) => `動いている実行 ${count} 件`,
    unknownRuns: (count) => `${count} 件の実行の費用は分かりません`,
    unpriced: (count) => `額の分からない応答 ${count} 回`,
    creditsNotInCeiling: 'クレジットの分は、費用の上限に入りません',
    turns: (count) => `応答 ${count} 回`,
    runs: (count) => `実行 ${count} 件`,
    ceilingNote: '上限は工程の起動の前に見ます。1 回の実行の途中では見ないので、少し越えることがあります。',
    spentOfCeiling: (spent, ceiling) => `上限 ${ceiling} のところ、${spent} を使いました`,
  },
  steps: {
    label: '工程',
    stepOf: (at, of, name) => `${of} 段のうち ${at} 段目: ${name}`,
    stoppedAt: (name) => `${name} で止まっています`,
    cancelledAt: (name) => `${name} で取り消されました`,
  },
  time: {
    duration: (seconds) => {
      const minutes = Math.round(seconds / 60)
      return seconds < 60 ? `${Math.round(seconds)} 秒` : minutes < 60 ? `${minutes} 分` : `${Math.floor(minutes / 60)} 時間 ${minutes % 60} 分`
    },
    soFar: (duration) => `${duration}経過`,
    notYet: 'まだ',
    ago: (duration) => `${duration}前`,
  },
  list: {
    heading: '依頼の一覧',
    intro: '要注意の依頼が上、次にあなたの承認か許可を待つ依頼、あとは新しい順です。5 秒ごとに読み直します。',
    empty: (label) => `依頼はまだありません。${label ? `「${label}」ラベル` : '設定にある、始めるラベル'}を issue に付けるか、「依頼を作る」で出せます。`,
    emptyFiltered: 'この状態の依頼はありません。',
    filterState: '状態で絞る',
    all: 'すべて',
    source: '出どころ',
    page: '画面',
    issue: (number) => `#${number}`,
    title: '題名',
    state: '状態',
    yourTurn: 'あなたの番',
    turns: (count) => `あなたの番の依頼が ${count} 件あります`,
    now: 'いま',
    nowNext: 'いま・次に要ること',
    units: 'unit（PR）',
    noUnits: '計画前',
    planned: (count) => `unit ${count} 件の計画`,
    cost: '費用',
    openTitle: (title) => `「${title}」の詳細を開く`,
    pr: (number) => `PR #${number}`,
    newWindow: '（新しいウィンドウで開きます）',
    refreshed: (time) => `${time} 現在`,
    autoRefresh: '5 秒ごとに読み直します',
    create: '依頼を作る',
  },
  create: {
    heading: '依頼を作る',
    intro: 'issue を作らずに、この画面から工場に依頼を出します。送ると工場が計画を作ります（ここから費用がかかります）。計画ができたら、依頼の詳細のページで読んで承認してください。',
    groupRequest: '依頼の内容',
    title: '題名',
    titleHint: 'PR と報告に使う 1 行',
    body: '本文',
    bodyHint: 'What and why = 何を、なぜ。Acceptance criteria = できたと言える条件。Pointers = 手がかりのファイルや URL。Out of scope = やらない事。見出しは残し、その下に、どの言語で書いてもかまいません。',
    template: TEMPLATE,
    repo: '対象のリポジトリ',
    repoHint: '工場が受け持つリポジトリです。ここでは変えられません。',
    repoForm: 'owner/name の形で書きます。工場を起動する時も、同じ名前にします。違う名前だと、工場は受け付けません。',
    send: '工場に送る',
    sending: '送っています',
    needTitle: '題名を書いてください。',
    needBody: '本文を書いてください。',
    needWords: '見出しの下に、作りたい物を書いてください。',
    needRepo: '対象のリポジトリを書いてください。',
    needRepoForm: 'リポジトリは owner/name の形で書いてください。URL や、名前だけでは送れません。',
    size: (used, limit) => `大きさ: ${used} / ${limit} KB`,
    tooBig: (over) => `一度に送れる大きさを約 ${over} KB 越えているので、送れません。本文を短くしてください。上限は 64 KB で、日本語だと約 21,000 字です。`,
    openNew: 'この依頼を開く',
    another: 'もう 1 件作る',
  },
  startPermission: {
    heading: '開始の許可が要ります（計画の承認とは別です）',
    every: '役が 1 回始まるたびに、Kiro Crew がダッシュボードの Approvals に許可の問いを出します。許可するまで、その役は始まりません。',
    create: 'PR 1 本・画面なしの依頼で、少なくとも 10 回です。',
    approve: '計画を承認したあとも、PR 1 本につき少なくとも 5 回あります。',
    qa: 'QA の実行 1 件で、5 つの工程に 1 回ずつ、少なくとも 5 回です。',
    keepOpen: 'ダッシュボードは開いたままにしてください。閉じていると、断られて依頼が止まることがあります。',
    off: '聞かれないようにする方法と、その危険:',
    link: 'README の「Let the roles start without asking」',
    lag: '設定を変えたあとも、次の役が始まるまで、この注意は残ります。',
  },
  waiting: {
    heading: '工場が受け取るまで待っています',
    text: '操作は書き込みました。工場が次の回（既定で 60 秒ごと）に読んで、結果をここに出します。',
    notRunning: '工場が動いていません。起動するまで、どの依頼も進みません。',
    deadHeading: '工場が動いていません',
    dead: '送った内容は預かっています。工場を起動すると続きが進みます。',
    actionId: (id) => `操作 ${id}`,
    ok: '受け取りました。',
    refused: '受け付けられませんでした。',
    checking: '結果を確かめています',
    noLonger: '操作は処理されましたが、結果の記録が見つかりませんでした。一覧を読み直してください。',
  },
  detail: {
    loading: '依頼を読んでいます',
    folder: '記録のフォルダ',
    input: '取り込んだ入力',
    inputNone: 'まだ取り込んでいません。',
    inputTaken: (time) => `${time} に取り込み`,
    frozen: '承認時の写し',
    hash: 'ハッシュ',
    plan: '計画',
    planNone: '計画はまだありません。',
    planId: 'unit',
    planTitle: '題名',
    planKind: '種類',
    planDependsOn: '依存先',
    planFiles: '持つファイル',
    planDoneWhen: '完了の条件',
    approval: '承認',
    approvalNone: 'まだ承認されていません。',
    approvedBy: (who, via, time) => `${who} が ${via}から、${time} に承認`,
    toApproval: '承認の欄へ進む',
    approvePlan: '計画を承認',
    approving: '承認を送っています',
    approveNote: (pulls) => `承認すると、上の計画のとおりに ${pulls} 本の PR を順に作り、テストとレビューが通れば自動で既定ブランチに入れます。このあと、PR のマージに人の承認はありません。`,
    approveCeiling: (amount) => `費用の上限は ${amount} です（少し越えることがあります）。`,
    approveCeilingUnread: '費用の上限をいま読めません。「設定」で確かめてください。',
    planChanged: '見ている間に計画が変わりました。上の新しい計画を読んでから承認してください。',
    planUnread: 'いま計画を読み直せないので、承認を止めています。読めるようになると、ボタンが戻ります。',
    textFirst: '計画の全文が上に出ていないので、承認のボタンは出していません。全文が出ると、ボタンも出ます。',
    editedAfterApproval: (label) => `承認のあとに issue の本文が変わりました。工場は承認時の写しで進めています。変えた内容を入れるには、取り消してから、${label ? `「${label}」ラベル` : '設定にある、始めるラベル'}を issue に付け直してください。`,
    units: 'unit と PR',
    unitsNone: '承認のあとに unit ができます。',
    unitNoPr: 'PR はまだありません',
    draft: 'ドラフト',
    mergedAs: (sha) => `マージ済み ${sha}`,
    branch: 'branch',
    counts: { ci_red: 'CI 赤', not_ready: 'NOT-READY', verify_failed: '検査不合格', merge_failed: 'マージ失敗', stage_failures: 'やり直し' },
    history: '履歴（実行・出来事・操作の結果）',
    runs: '実行',
    runsNone: '実行はまだありません。',
    runStage: '工程',
    runRole: '役',
    runModel: 'モデル',
    runEffort: 'effort',
    runStatus: '状態',
    runStarted: '開始',
    runTook: '時間',
    runOutputs: '出力ファイル',
    runNote: 'メモ',
    runAttempt: (attempt) => `${attempt} 回目`,
    events: '出来事',
    eventsNone: '出来事はまだありません。',
    eventUnit: 'unit',
    who: { factory: '工場', github: 'GitHub', clock: '時計', page: 'この画面の人', person: (login) => login, role: (name) => `役 ${name}` },
    outcomes: 'この画面からの操作の結果',
    outcomesNone: 'まだ操作していません。',
    attentionHeading: '止まっています',
    attentionSince: (time) => `${time} から`,
    attentionUnit: (unit) => `関わる unit: ${unit}`,
    attentionResumeTo: (state) => `再開すると「${state}」に戻ります`,
    attentionBefore: '次にすること',
    attentionDetail: '詳細',
    attentionPr: '関わる PR',
    attentionFiles: '読むファイル',
    inState: (state, duration) => `「${state}」になって ${duration}`,
    donePulls: (count) => `${count} 本の PR が既定ブランチに入りました。`,
    doneCost: (amount) => `費用は ${amount} です。`,
    doneTook: (duration) => `始めから ${duration}かかりました。`,
    resume: '再開',
    cancel: '取り消し',
    cancelConfirm: 'この依頼を取り消しますか。開いた PR はそのまま残り、工場はこの依頼に何もしなくなります。動いている役は止まりません。止める時は、Kiro Crew のダッシュボードで止めます。',
    cancelYes: '取り消す',
    cancelNo: '取り消さない',
    working: '送っています',
  },
  hidden: {
    found: (count, places) => `見えない文字が ${count} か所にあります（${places}）。印の所を確かめてください。印は [U+202E] のような形です。[blank x9] は、空白が 9 個続く所の印です。`,
    and: '、',
    table: '計画の表',
    count: (count) => `見えない文字 ${count} か所`,
    inputUnread: '依頼の全文を読めないので、そこに見えない文字があるかは分かりません。',
  },
  text: {
    plan: {
      heading: '計画の全文',
      changed: '計画のファイルが、工場が記録した計画と違うか、足りません。記録のフォルダのファイルを元に戻すか、この依頼を取り消して出し直してください。',
      unreadable: '計画のファイルを画面に出せません。記録のフォルダで、ファイルの権限、文字コード（UTF-8）、大きさ（合わせて 1 MB まで）を確かめてください。',
      none: '工場の記録に、この依頼の計画がありません。「工場の状態」に警告が無いか確かめ、続く時は、この依頼を取り消して出し直してください。',
    },
    input: {
      heading: '依頼の全文（題名と本文）',
      changed: '依頼のファイルが、工場が記録した物と違うか、足りません。もとの文は、issue か、記録のフォルダで確かめてください。',
      unreadable: '依頼のファイルを画面に出せません。記録のフォルダで、ファイルの権限、文字コード（UTF-8）、大きさ（合わせて 1 MB まで）を確かめてください。',
      none: '工場はまだこの依頼の文を取り込んでいません。取り込むと、ここに出ます。',
    },
    reading: '全文を読んでいます',
    again: '5 秒ごとに読み直しています。',
    lines: (count) => `全 ${count} 行`,
    parts: { 'requirements.md': '要件', 'design.md': '設計', 'design.json': '設計（プログラム用）', 'plan.md': '計画', 'units.json': 'unit の一覧（プログラム用）', title: '題名', body: '本文', report: '報告', message: 'tag の文' },
  },
  settings: {
    heading: '設定',
    intro: '保存は工場への操作として届きます。工場が受け取ると反映されます。',
    groupRepo: 'リポジトリとマージ',
    repo: '対象のリポジトリ',
    repoNote: 'ここでは変えられません。',
    repoUnset: '工場を起動する時に決めます。',
    default_branch: '既定ブランチ',
    merge_method: 'マージの方式',
    language: '書く言葉',
    languageNote: '工場が GitHub に書くコメントと報告、役が書く PR の文・計画・報告の言葉です。見出しと判定の語（READY など）は変わりません。',
    labels: 'ラベル',
    labelTrigger: '依頼を始めるラベル',
    labelApprove: '承認のラベル',
    labelStop: '取り消しのラベル',
    labelStatePrefix: '状態ラベルの前置き',
    labelQaTrigger: 'QA を頼むラベル',
    labelQaPrefix: 'QA のラベルの前置き（checking、ready、not-ready の前）',
    limits: '上限',
    cost_ceiling_usd: '依頼ごとの費用の上限（ドル）',
    stage_timeout_seconds: '工程 1 回の上限（秒）',
    stage_retries: '結果を返さなかった実行のやり直し回数',
    start_approval_wait_seconds: '開始の許可を待つ上限（秒）。過ぎると工場が起動を取り下げ、もう一度始めます',
    start_retries: '許可が出なかった起動のやり直し回数（工程ごと）',
    github_writes_per_hour: '1 時間の GitHub への書き込み数',
    max_ci_red: 'unit ごとの赤い CI の回数',
    max_not_ready: 'NOT-READY の回数（unit のレビュー、計画の審査、それぞれ）',
    max_verify_failed: 'unit ごとの検査不合格の回数',
    max_merge_failed: 'unit ごとのマージ失敗の回数',
    poll_seconds: '見回りの間隔（秒）',
    max_parallel_runs: '同時に動かす実行の数',
    max_parallel_units: '1 つの依頼で同時に進める unit の数（1 で 1 つずつ）',
    groupQa: 'QA',
    qa_on_pull_requests: '保守者の PR がレビューに出たら QA を走らせる',
    qa_factory_prs: '工場自身の PR（factory/ の branch）も走らせる',
    qa_tag_pattern: 'QA を走らせる tag の名前の形（glob。空で走らせない）',
    qaTagPatternHint: '例: v*、release-*',
    qa_stage_timeout_seconds: 'QA の工程 1 回の上限（秒）',
    qa_cost_ceiling_usd: 'QA の実行 1 件の費用の上限（ドル）',
    roleModels: '役ごとのモデル',
    roleModelsNote: '空ならキットの定義のモデルです。',
    roleModelDefault: 'キットの既定',
    roleEfforts: '役ごとの effort',
    roleEffortsNote: '役が考える深さ（reasoning effort）です。「キットの既定」なら、横に薄く出ている値で動きます。効くのは --start-with app 付きで始めた工場だけです。付けずに始めた工場では、どの役も Kiro Crew の設定の値で動きます。',
    roleEffortDefault: 'キットの既定',
    roleEffortIs: (effort) => `既定は ${effort}`,
    save: '保存',
    saving: '送っています',
    nothingChanged: '変わった項目がありません。',
    badNumber: (field, low, high) => `「${field}」は ${low} から ${high} の整数で書いてください。`,
    badAmount: (field, high) => `「${field}」は 0 より大きく ${high} 以下の数で書いてください。`,
    badPattern: (field, high) => `「${field}」は ${high} 字までです。空にすると、tag では走らせません。`,
    saved: '工場が設定を受け取りました。',
  },
  status: {
    heading: '工場の状態',
    intro: '常駐プロセスが見回りのたびに書く状態です。5 秒ごとに読み直します。',
    alive: '動いています',
    dead: '動いていません',
    deadNote: '常駐プロセスが動いていないので、依頼は進みません。下のコマンドで起動してください。',
    neverNote: 'まだ一度も動かしていません。起動する前に「始める前に」を読んでください。',
    before: {
      heading: '始める前に',
      what: '工場は、issue か画面からの依頼を、キットの役に計画させ、作らせ、PR にして既定ブランチに入れる、別のプログラムです。始めるのも、止めるのも、あなたです。',
      needsLabel: '要る物',
      needs: ['動いている Kiro Crew 0.16.1 以上、Python 3.12 以上、git 2.32 以上', 'Kiro Crew のエージェントのハーネスは Claude Code。ほかのハーネスなら、工場の「設定」の「役ごとのモデル」で、どの役にも、使えるモデルの正式な名前を書きます', 'キット全部（「キット」の画面で入れます）', 'gh 2.48 以上（リポジトリに書ける人でログイン）と、聞かれずに push できる git', 'PR で動くチェック（GitHub Actions など）。無いと、何も既定ブランチに入りません'],
      careLabel: '気を付ける事',
      care: [
        'このアプリ自身のリポジトリの外では、まだ使っていません。まちがって入っても困らないリポジトリで始めてください。',
        '工場が聞く承認は、計画の 1 回だけです。これとは別に、初めの設定では、役が 1 回始まるたびに、Kiro Crew があなたに開始の許可を聞きます（PR 1 本・画面なしの依頼で少なくとも 10 回）。依頼の詳細ページか Approvals で答えます。計画の承認のあとは、だれも見ないまま既定ブランチに入ります。',
        '役は、あなたの権限で、この機械の上で動きます。どの役も、ほかのファイルを読めます。レビュー役 2 つのほかは、書き換えもできます。シェルを持つ役は、あなたの git のログインで push もできます。',
        '費用がかかります。上限は「設定」で、依頼ごとの額を決めます。',
        'アプリを無効にしても、消しても、工場は止まりません。止め方は下にあります。',
      ],
      readme: 'くわしくは README の「Run the factory」',
    },
    startCommand: '起動コマンド',
    readFirst: '初めて起動する時は、先に「始める前に」を読んでください。',
    startPython: 'Python 3.12 以上が要ります。版は python3 --version で分かります。Kiro Crew 0.16.1 以上も要ります。',
    startNote: 'Kiro Crew のエージェントの子としては起動しないでください。ログイン時に自動で起動させるには、macOS では python3 -m factory.autostart install（README の「Keep it running」）、Linux では systemd の user unit を使います。',
    otherWay: {
      cli: '役が始まる時に聞かれないようにするには、起動コマンドの最後に --start-with app を付けます。役が使う道具も聞かれなくなるので、先に読んでください:',
      app: '役が始まるたびに聞かれるようにするには、起動コマンドの最後の --start-with app を外します。くわしくは:',
      readme: 'README の「Start roles without being asked」',
    },
    stop: '止め方',
    stopNote: 'アプリを無効にしても、消しても、工場は止まりません。先に、工場を始めた所で止めてください。端末なら Ctrl-C です。launchd か systemd なら、README の「Stop it」にある命令です。始めてある役は、そのあとも動きます。',
    stopReadme: 'README の「Stop it」',
    startRepo: 'owner/name は、工場に任せるリポジトリの名前に書き換えてください。',
    facts: '状態の一覧',
    pid: 'プロセス id',
    version: '版',
    lastTick: '最後の見回り',
    gateway: 'gateway に届くか',
    gatewayYes: '届きます',
    gatewayNo: '届きません',
    unknown: '不明',
    approvalMode: '道具の承認の設定',
    startWay: '役の始め方',
    startWays: { cli: 'kirocrew のコマンドで始めます（初めの設定では、役が始まるたびに許可を聞かれます）', app: 'アプリを通して始めます（役が始まる時も、道具を使う時も、聞かれません）' },
    launchedBy: '工場の起動の仕方',
    launchers: { hand: '人が起動しました（端末から）', launchd: '自動起動（launchd。ログイン時に始まり、落ちたら立て直します）', systemd: '自動起動（systemd。ログイン時に始まり、落ちたら立て直します）' },
    unattended: '無人運転',
    unattendedYes: 'できます',
    unattendedNoStart: 'できません（役の開始の許可が要ります。計画の承認とは別です）',
    unattendedNoTool: 'できません（道具の承認の設定が、役が道具を使う前に人に聞くようになっています）',
    tokenSource: 'GitHub のトークン',
    tokenNever: 'まだ分かりません。何も用意しなければ、この機械の gh のログイン（持ち主の全権限）で動きます。',
    writes: 'この 1 時間の GitHub への書き込み',
    writesOf: (used, limit) => `${used} / ${limit}`,
    writesUsed: (used) => `${used}`,
    protectedBranch: '既定ブランチの保護',
    protectedYes: '必須チェックと force push の禁止があります',
    protectedNo: 'ありません',
    warnings: '警告',
    warningsNone: '警告はありません。',
    branchOurs: '設定の名前:',
    branchTheirs: 'GitHub の名前:',
    warningsLast: '最後の見回りでは、警告はありませんでした。いまの事は分かりません。',
    warningsThen: '下は、最後の見回りの時の警告です。いまは違うかもしれません。',
    warningsNever: 'まだ分かりません。工場を動かすと、ここに出ます。',
    inbox: '待っている操作',
    inboxCount: (count) => `${count} 件`,
  },
}

const EN: FactoryWords = {
  about: 'How the factory works',
  formMessages: 'Form messages',
  intro: 'Ten roles plan, build and check each request from an issue or from this page. The plan is split into units, each the work of one pull request. The factory asks for one approval, the plan. Separately, unless you changed it, Kiro Crew asks for your permission each time a role starts. Merging a pull request needs no approval. It is merged when CI is green and the review says READY.',
  pages: { list: 'Requests', create: 'New request', detail: 'Request', qa: 'QA', settings: 'Settings', status: 'Factory status' },
  pagesLabel: 'Factory pages',
  back: 'Back to the list',
  requestState: {
    received: 'Received',
    intake: 'Intake',
    planning: 'Planning',
    plan_check: 'Plan check',
    awaiting_approval: 'Awaiting approval',
    building: 'Building',
    done: 'Done',
    needs_attention: 'Needs attention',
    cancelled: 'Cancelled',
  },
  unitState: {
    queued: 'Queued',
    designing: 'Designing',
    implementing: 'Implementing',
    verifying: 'Verifying',
    fixing: 'Fixing',
    preparing_pr: 'Preparing PR',
    awaiting_ci: 'Awaiting CI',
    reviewing: 'Reviewing',
    merging: 'Merging',
    merged: 'Merged',
    failed: 'Failed',
  },
  stage: {
    intake: 'Intake',
    design_plan: 'Design',
    split: 'Split into units',
    plan_check_product: 'Plan check (product)',
    plan_check_architecture: 'Plan check (architecture)',
    design: 'Screen design',
    implement: 'Implement',
    fix: 'Fix',
    verify: 'Verify',
    security: 'Security',
    prepare_pr: 'Prepare PR',
    review: 'Review',
    qa_function: 'QA: does it work',
    qa_security: 'QA: safety',
    qa_release: 'QA: shape of a release',
    qa_experience: 'QA: the user\'s eye',
    qa_acceptance: 'QA: the promise',
  },
  runStatus: {
    starting: 'Waiting to start',
    running: 'Running',
    finished: 'Finished',
    failed: 'Failed',
    timed_out: 'Timed out',
    blocked_on_approval: 'Stopped: not allowed to start',
    lost: 'Record lost',
  },
  eventKind: {
    created: 'Request recorded',
    intake_started: 'Intake started',
    intake_done: 'Requirements written',
    plan_done: 'Plan written',
    plan_empty: 'Plan found nothing to build',
    plan_check_ready: 'Plan check READY',
    plan_check_not_ready: 'Plan check NOT-READY',
    approved: 'Plan approved',
    input_changed: 'Input text changed',
    cancelled: 'Cancelled',
    cost_ceiling_reached: 'Cost ceiling reached',
    resumed: 'Resumed',
    run_failed: 'Run failed',
    run_timed_out: 'Run timed out',
    run_blocked_on_approval: 'Run stopped: no permission to start',
    unattended_not_possible: 'Unattended operation not allowed',
    model_unavailable: 'Model name refused',
    unit_started: 'Unit started',
    design_done: 'Screen design written',
    implement_done: 'Implementation done',
    fix_done: 'Fix done',
    verify_passed: 'Verification passed',
    verify_failed: 'Verification failed',
    pr_ready: 'Pull request opened',
    ci_green: 'CI green',
    ci_red: 'CI red',
    review_ready: 'Review READY',
    review_not_ready: 'Review NOT-READY',
    merged: 'Merged',
    merge_failed: 'Merge failed',
    branch_behind: 'The default branch had moved on',
    caught_up: 'The factory merged the default branch in and pushed',
    review_holds: 'The same change, so the review stands',
    pr_closed_by_person: 'A person closed the pull request',
    qa_started: 'QA started',
    checking_done: 'The three reports of phase 1 are in',
    judging_done: 'The two reports of phase 2 are in; the report is composed',
    qa_cancelled: 'QA cancelled',
  },
  unitKind: { code: 'code', ui: 'screen', docs: 'docs' },
  via: { label: 'the issue label', page: 'this page' },
  tokenSource: { env: 'dedicated token (AHK_FACTORY_GITHUB_TOKEN)', gh: "this machine's gh login (the owner's full rights)", none: 'none (GitHub is not touched)' },
  mergeMethod: { merge: 'merge commit', squash: 'squash' },
  writingLanguage: { ja: 'Japanese', en: 'English' },
  qaState: {
    received: 'Received',
    checking: 'Checking (phase 1)',
    judging: 'Judging (phase 2)',
    reported: 'Reported',
    needs_attention: 'Needs attention',
    cancelled: 'Cancelled',
  },
  qaSource: {
    pull_request: 'pull request opened',
    label: 'label',
    tag: 'tag pushed',
    page: 'this page',
  },
  qaVerdict: { READY: 'READY (can be released)', 'NOT-READY': 'NOT-READY (cannot be released)' },
  qaStageShort: { qa_function: 'works', qa_security: 'safe', qa_release: 'shape', qa_experience: 'eye', qa_acceptance: 'promise' },
  qaStageState: { not_yet: 'not yet', waiting: 'waiting', starting: 'starting', running: 'running', finished: 'done', failed: 'failed' },
  qaWait: {
    no_github: { short: 'no token', what: 'There is no GitHub token, so the factory can start nothing.' },
    github_unreachable: { short: 'GitHub down', what: 'GitHub did not answer on this round, so nothing was started.' },
    default_branch_mismatch: { short: 'branch name', what: 'While the default branch is named differently in Settings and on GitHub, no role starts.' },
    kiro_crew_busy: { short: 'Kiro Crew busy', what: 'Kiro Crew is busy. The factory asks again on its next round.' },
    earlier_run_alive: { short: 'earlier run', what: 'An earlier run of this stage is still alive, so no second one starts beside it.' },
    kiro_crew_unreachable: { short: 'Kiro Crew down', what: 'Kiro Crew cannot be reached. It starts on the first round that reaches it.' },
    no_place: { short: 'no place', what: 'Every place for a run at the same time is taken. It starts when one is free.' },
    one_at_a_time: { short: 'other run first', what: 'Another QA run\'s "does it work" is running, and this one waits for it to end. The product and the browser run one at a time.' },
    retry_pause: { short: 'pause', what: 'The last start ended without beginning, so the factory waits a little before it tries again.' },
    backend_not_taking: { short: 'app backend', what: 'The app\'s backend did not take the start. The factory asks again on its next round.' },
  },
  qa: {
    heading: 'QA',
    intro: "Five roles of the kit check one commit of the repository for release quality. In phase 1, three roles look at the same time: does it work, is it safe, has it the shape of a release. In phase 2, two roles, the user's eye and the promise, read the reports and the screens of phase 1. The factory composes one report and writes one comment and labels to the pull request, nothing else. It changes no code and moves no merge.",
    formHeading: 'Run QA',
    target: 'Target',
    targetHint: 'A pull request number (#12 or 12), a tag, a branch, or a commit (40 characters).',
    runsAsOwner: "The code that is checked runs on this machine with your account's rights: the checks, the product it starts, the browser. An outside pull request too, so read it before you ask.",
    run: 'Run',
    sending: 'Sending',
    sent: 'Waiting for the factory to take it.',
    listHeading: 'QA runs',
    empty: 'No QA run yet.',
    colTarget: 'Target',
    colHead: 'Commit',
    colState: 'State',
    colVerdict: 'Verdict',
    colCost: 'Cost',
    colWhen: 'When',
    marks: (target) => `The five stages of ${target}`,
    lastMove: (time, ago) => `Last movement: ${time} (${ago})`,
    lastRound: (time, ago) => `Factory's last round: ${time} (${ago})`,
    lastRoundNever: "Factory's last round: none yet",
    maybeStopped: 'The factory may have stopped',
    waitNext: { short: 'next round', what: "It is due. The factory's next round starts it or says why it waits." },
    waitUnknown: { short: 'waiting', what: 'Waiting for a reason this page has no words for.' },
    waitedFor: (duration) => `waiting ${duration}`,
    colStarted: 'Started',
    colElapsed: 'Elapsed',
    colAttempt: 'Attempt',
    nowRunning: 'Roles running',
    nowWaiting: 'Stages waiting',
    nowNothing: 'No role is running and no stage waits: the factory is between two rounds.',
    pr: (number) => `PR #${number}`,
    tag: (name) => `tag ${name}`,
    noVerdict: 'no verdict yet',
    detailHeading: 'QA run',
    back: 'Back to the QA list',
    pinned: (head) => `Commit ${head} is checked. A later push changes nothing here; set the label on the pull request again to check its new head.`,
    noRecipe: 'The default branch has no recipe (.factory/qa.md), so no screen was driven.',
    stagesHeading: 'The five stages',
    colStage: 'Stage',
    colRole: 'Role',
    colSummary: 'Summary',
    noSummary: 'no report yet',
    reportHeading: 'Report',
    noReport: 'No report yet. The factory composes it when the five stages are done.',
    openTarget: 'Open on GitHub',
    cancel: 'Cancel',
    resume: 'Resume',
    writesNote: 'The factory writes one comment and labels to the pull request (one comment on the commit for a tag), nothing else: no review, no approval, no merge, no push.',
    pageWritesNothing: 'A run started from this page writes nothing to GitHub. Its report is here alone.',
    emptyNext: (label) => `One starts when a maintainer's pull request is opened for review, when the label ${label ? `"${label}"` : 'that asks for QA (in the settings)'} is put on a pull request, or when a tag that fits the settings is pushed. "Run QA" asks for one from this page.`,
    openTitle: (title) => `Open ${title}`,
    verdictHeading: 'Verdict',
    noVerdictEver: 'no verdict',
    needTarget: 'Name the target: a pull request number, a tag, a branch, or a commit.',
    badTarget: 'A target has letters, digits and # . _ / - only, at most 200 characters; it cannot start with - or /, end with /, or hold ".." or @.',
    openNew: 'Open the run',
    another: 'Run another',
    prHeading: 'The pull request (title and body)',
    tagHeading: 'The tag message',
    textUnreadable: "The factory's copy cannot be shown. In the record folder, check its permissions, that it is UTF-8 text, and that it is at most 1 MB.",
    textNone: "The factory's record has no copy of this text yet.",
    cancelConfirm: (kind) =>
      kind === 'page'
        ? 'Cancel this QA run? The factory does nothing more for it. Nothing is written to GitHub. A role that is running is stopped by the factory where the way it was started allows that.'
        : kind === 'tag'
          ? 'Cancel this QA run? The factory does nothing more for it. Nothing is written to GitHub: a tag run gets its one comment on the commit only when its report is sent. A role that is running is stopped by the factory where the way it was started allows that.'
          : 'Cancel this QA run? The factory does nothing more for it; the progress comment on the pull request says so, and the QA label is taken off unless a newer run of the pull request owns it. A role that is running is stopped by the factory where the way it was started allows that.',
    eventCreated: 'QA run recorded',
    ceilingSetting: 'The ceiling of this run is "Cost ceiling per QA run (US dollars)" in Settings.',
    reportSending: 'Posting the report to GitHub.',
    reportFailed: (error) => `The report could not be posted to GitHub after three tries${error ? `: ${error}` : ''}. It is on this page.`,
    checked: (head) => `Commit ${head} is checked.`,
    base: 'Diff against',
    startedBy: 'Started by',
    createdAt: 'Received',
  },
  attention: {
    ci_red_repeatedly: {
      what: 'The automatic tests kept failing.',
      before: 'Open the pull request below to see which. Press Resume to let the factory try again, or push your own fix to the branch first.',
    },
    review_not_ready_twice: {
      what: 'The reviewer kept saying this is not ready to merge.',
      before: 'The findings are in the output files under Runs. Press Resume to try again. To change the approach, cancel and send a new request.',
    },
    plan_not_ready_twice: {
      what: 'The plan kept failing its check.',
      before: 'The findings are in the output files under Runs. Change the issue text, then press Resume: the factory plans again from the new text.',
      beforeFromPage: 'The findings are in the output files under Runs. Press Resume to plan again. To change the request text, cancel and send a new one.',
    },
    plan_has_no_units: {
      what: 'The plan found nothing for the factory to build.',
      before: 'The reason is in plan.md, the output file of split under Runs. When the request is work for a person alone (a setting on GitHub, for example), cancel it. Change the issue text, then press Resume: the factory plans again from the new text. Resume as it is plans the same text once more.',
      beforeFromPage: 'The reason is in plan.md, the output file of split under Runs. When the request is work for a person alone, cancel it. Press Resume to plan the same text once more. To change the request text, cancel and send a new one.',
    },
    verify_failed_repeatedly: {
      what: 'The work kept missing its "done when" conditions.',
      before: 'The reason is in the Verify output files under Runs. Press Resume to try again.',
    },
    run_failed_repeatedly: {
      what: 'Runs kept ending with no result.',
      before: 'The reason is in "Detail", and in the Note column under Runs. If it took too long, raise "Time limit of one stage run (seconds)" in Settings. If Kiro Crew cannot be reached, start Kiro Crew. Then resume.',
      beforeQa: 'The reason is in "Detail", and in the Note column under Runs. If it took too long, raise "Time limit of one QA stage run (seconds)" in Settings. If Kiro Crew cannot be reached, start Kiro Crew. Then resume.',
    },
    awaiting_tool_approval: {
      what: 'A role was not given permission to start. The factory asked again as often as Settings allow, then stopped.',
      before: "This is Kiro Crew's permission to start, not the approval of the plan. Keep the dashboard open and press \"Resume\". The new question appears on this page, where you can allow it. To refuse, or if there is no button, use Approvals.",
      readme: 'More in "Before you start it" in the README',
    },
    unattended_not_possible: {
      what: 'With the current Kiro Crew setting, roles cannot run without a person.',
      before: 'While the setting stays as it is, pressing Resume stops at the same place again. To give this request up, cancel it. The factory never changes this setting.',
      beforeQa: 'While the setting stays as it is, pressing Resume stops at the same place again. To give this QA run up, cancel it. The factory never changes this setting.',
      readme: 'More in "Before you start it" in the README',
    },
    cost_ceiling: {
      what: 'The cost reached the ceiling. No new role starts; the roles at work finish.',
      before: 'To go on, raise the ceiling in Settings to more than what is spent. The factory resumes by itself on its next round, so Resume is not needed. To stop here, cancel.',
      beforeQa: "To go on, raise 'Cost ceiling per QA run (US dollars)' in Settings above what is spent. The factory resumes by itself on its next round; Resume is not needed. To stop here, cancel.",
    },
    merge_failed_repeatedly: {
      what: 'The pull request could not be merged.',
      before: 'It conflicts with other changes, or a required check has not passed. Open it below, fix the cause, then resume.',
    },
    model_unavailable: {
      what: "Kiro Crew on this machine refused the name of a role's model.",
      before: 'Run Kiro Crew with Claude Code as its agent harness, or give that role the full name of a model it can use, under "Model per role" in Settings. Then resume.',
    },
    pr_closed_by_person: {
      what: 'A person closed the pull request, so the factory stopped.',
      before: 'To go on, press Resume: the factory opens a new pull request. If you do not need this any more, cancel.',
    },
    branch_behind_repeatedly: {
      what: 'The default branch kept moving ahead, and the limit for taking it in again was reached.',
      before: 'Wait until fewer changes go into it, then press Resume: the factory takes it in once more.',
    },
  },
  attentionUnknown: {
    what: 'The factory stopped for a reason this version of the page does not know.',
    before: 'Read the reason and the detail, check Factory status and the pull request, then resume or cancel.',
  },
  phrases: {
    'it did not end in time': 'The run took longer than one stage may take',
    'it waited too long for a free place in Kiro Crew': 'Kiro Crew was full until the time ran out',
    'Kiro Crew does not say whether the run started': 'Kiro Crew gave no answer about the start',
    'the run ended with an error': 'The role stopped on an error of its own',
    "the model's usage limit was reached": 'Wait until the limit is reset, or set another model in Settings',
    'a person stopped the run': 'Somebody stopped the role before it was done',
    'the review says NOT-READY': 'The reviewer role wants changes before the merge',
    'the plan was judged NOT-READY': 'A checking role wants changes in the plan',
    'the checks did not pass': 'The quality role found something that does not work',
    'the security review asks for changes': 'The security role found something to fix',
    'no check ran': 'No check started on the pull request',
    'the checks did not end': 'The checks of the pull request took too long',
    'the approval mode is': 'Kiro Crew is set to ask a person before a role uses a tool',
    'Kiro Crew does not take the model': 'No model of this name can be used here',
    'was closed without a merge': 'Somebody closed it before it was merged',
    'the default branch has commits that the pull request does not hold': 'Other changes went in first',
    'waits for a person to approve its start': 'The role begins once somebody allows it',
    'found by the first line of its task': 'Identified only by the first line of its task: its ID was not recorded at the start',
    'the approval to start the run was not given': 'Nobody allowed the role to begin',
    'it never began': 'The role did no work in this run',
    'it never started': 'No trace of this run was found',
    'the start was not answered': 'Kiro Crew was asked to start the role and did not reply',
    'its answer was not used': 'What this run wrote was left aside',
    'the run is gone and left no usable output': 'Kiro Crew no longer knows the run, and its files cannot be used',
    'the folder for the run could not be made ready': 'The role had no place to work in',
    'GitHub does not say how the checks stand': 'GitHub gave no answer about the checks for too long',
    'GitHub has no branch': 'Correct "Default branch" in Settings',
  },
  warnings: {
    token_is_owner_login: "No dedicated GitHub token is set, so the factory runs on this machine's gh login, with the owner's full rights. It works like this. To give it fewer rights, see 'A token of its own' in the README.",
    default_branch_unprotected: "The default branch is not fully guarded. A GitHub ruleset with a required check and a ban on force pushes makes it safer. Without one, the factory still merges only what passed the checks and the review.",
    github_writes_waiting: 'GitHub writes reached the hourly limit, so issue comments and labels wait for the next round. The requests themselves move on. Nothing to do but wait.',
    gateway_unreachable: 'Kiro Crew cannot be reached. Start Kiro Crew.',
    timed_out_run_still_alive: 'A run that timed out is still alive. The factory has asked Kiro Crew to end it. If it stays, stop it from the dashboard.',
    timed_out_run_cannot_be_stopped: 'The factory cannot stop a run that timed out: started with the command (cli) it has no way to, and started with --start-with app Kiro Crew may refuse. Stop the run from the dashboard.',
    runs_waiting_for_start_approval: 'A run is waiting for permission to start. Open its request from the list to allow it on its page. To refuse, or if there is no button, use Approvals in the Kiro Crew dashboard.',
    inbox_unreadable: "An action file cannot be read, so no button pressed on this page takes effect until it is fixed. Check the permissions and contents of the files in the factory/record/inbox folder of the app's data.",
    github_unreachable: "GitHub could not be reached, or refused. The factory tries again on its next round. If this stays, check the network and this machine's gh login.",
    request_step_failed: 'A step of a request failed in an unexpected way. The factory tries again on its next round. If this stays, read the log of the factory process (the terminal it was started in, or the launchd or systemd log).',
    default_branch_mismatch: 'The default branch in the factory settings is not the one on GitHub. Until they are the same, no role starts, no pull request is opened and nothing is merged. Correct "Default branch" in Settings.',
    kiro_crew_busy: 'Kiro Crew is busy, so a role waits to start. It starts by itself when there is room. Nothing to do but wait. But if Kiro Crew takes a start and the role never begins, 6 times for one stage, the request stops as "Needs attention".',
    start_way_now_cli: 'The factory now runs without --start-with app, and last time it was started with it. Unless you changed it, Kiro Crew asks for your permission each time a role starts. To go back, stop the factory and start it with --start-with app at the end of the command. If you meant this change, leave it as it is.',
    start_way_now_app: 'The factory now runs with --start-with app, and last time it was started without it. You are not asked before a role starts, nor before it uses a tool. To go back, stop the factory and start it without --start-with app at the end of the command. If you meant this change, leave it as it is.',
    role_efforts_not_passed: 'Started without --start-with app, the factory cannot pass a reasoning effort to its roles: every role runs at the value Kiro Crew is set to (agent.reasoning_effort). "Effort per role" in Settings and the kit\'s defaults count only when the factory is started with --start-with app.',
  },
  outcomes: {
    taken: 'The factory accepted it.',
    not_awaiting_approval: 'The request is not awaiting approval.',
    not_the_text_that_was_planned: 'The text is not the one that was planned, so the approval was not accepted. Intake starts over.',
    plan_changed: 'The plan has changed. Read the new plan, then approve again.',
    plan_files_changed: 'The plan files have changed. This plan cannot be approved. Cancel the request and send it again.',
    not_needs_attention: 'The request is not stopped.',
    not_found: 'The request was not found.',
    unknown_request: 'The request was not found.',
    terminal: 'A finished request cannot be changed.',
    duplicate: 'The same action was accepted before.',
    other_repo: 'The repository is not the one in the settings, so the request was not accepted.',
    not_valid: 'A value is not one the settings take, so nothing was saved.',
    unknown_qa_run: 'The QA run was not found.',
    qa_target_not_found: 'GitHub has no pull request, tag, branch or commit of that name.',
    qa_running: 'QA of the same commit is still going.',
  },
  errors: {
    plan_changed: 'The plan has changed. Read the new plan, then approve again.',
    not_awaiting_approval: 'The request is not awaiting approval.',
    not_needs_attention: 'The request is not stopped.',
    terminal: 'A finished request cannot be changed.',
    factory_not_running: 'The factory process is not running. See Factory status.',
    inbox_full: 'Too many actions are waiting for the factory. Check on Factory status that it is running.',
    backend_too_old: 'The running app is older than this page. Restart Kiro Crew.',
    state_unreadable: "The factory's record cannot be read. Check that the factory and the app are the same version.",
  },
  now: {
    running: (stage, role, took) => (took ? `${stage} (${role}, started ${took} ago)` : `${stage} (${role} running)`),
    starting: (stage, role) => `${stage} (waiting for ${role} to start)`,
    asking: (stage, role) => `${stage} (${role}, waiting for your permission)`,
    askingHint: 'Open this request to allow it on its page. If there is no button there, answer under Approvals in the Kiro Crew dashboard.',
    startHint: 'If it does not start, look under Approvals in the Kiro Crew dashboard: it may be waiting for your permission.',
    due: (stage, role) => `${stage} (waiting to start ${role})`,
    unit: (unit, state) => `${unit}: ${state}`,
    awaitingApproval: 'Waiting for your approval',
    received: 'Waiting for the factory to accept it',
    stopped: 'Stopped',
    nothing: '—',
  },
  approval: {
    area: 'Permission to start',
    heading: (place) => `Permission to start: ${place}`,
    question: 'Kiro Crew asks',
    input: 'Input',
    purpose: 'Purpose',
    cut: 'Kiro Crew shows only the first 80 characters of the task, so the text stops partway.',
    final: 'Permission cannot be taken back. To stop a run after it starts, stop it in the dashboard. To refuse, use Approvals in the Kiro Crew dashboard.',
    deadBefore: 'The factory is not running. If you allow it, the role starts, but this page does not change until you start the factory.',
    allowedDead: 'Allowed. The factory is not running, so this page does not change until you start it.',
    allow: 'Allow',
    sending: 'Sending',
    allowed: 'Allowed. The "Now" line above changes on the factory\'s next round (every 60 seconds by default).',
    already: 'This question was already answered. This page cannot tell whether it was allowed or refused. It changes on the factory\'s next round.',
    notFound: 'Your press did not allow it: the question was already answered, or its 2 hours ran out. If the request turns to "Needs attention", press Resume and a new question appears here.',
    forbidden: 'Not allowed: you do not have the right to give this permission. Ask the owner of this Kiro Crew to answer under Approvals.',
    unknown: 'It is not known whether the permission arrived. Press Allow again, or check under Approvals in the Kiro Crew dashboard.',
    http: (status) => ` (HTTP ${status})`,
    vanished: 'The question is no longer listed: your press arrived, it was answered elsewhere, or it expired. The page changes on the factory\'s next round.',
    replaced: 'This is a new question. Read it before you allow it.',
    cancelPending: 'You asked to cancel this request, so there is no Allow button. To refuse this run, use Approvals.',
    notApproved: 'To allow runs from this app, approve its new permissions first. Until then, you can answer under Approvals in the Kiro Crew dashboard. If nothing changes after approving, reload this page.',
    appPage: 'Approve the permissions on this app\'s page',
    fallback: 'A run is waiting for permission to start. Answer it under Approvals in the Kiro Crew dashboard. If you already did, the page changes on the factory\'s next round.',
    noButtonFor: (runs) => `No button for: ${runs}`,
    reading: 'Reading the question about the start.',
    unread: 'The question about the start cannot be read. Trying again every 5 seconds.',
    stale: 'The question cannot be read again right now. Below is what was read before.',
    ready: (runs) => `You can allow: ${runs}`,
  },
  cost: {
    heading: 'Cost',
    soFar: 'Amount so far',
    pending: (count) => `${count} run${count === 1 ? '' : 's'} still going`,
    unknownRuns: (count) => `The cost of ${count} run${count === 1 ? '' : 's'} is not known`,
    unpriced: (count) => `${count} answer${count === 1 ? '' : 's'} with no known amount`,
    creditsNotInCeiling: 'Credits do not count toward the cost ceiling',
    turns: (count) => `${count} turn${count === 1 ? '' : 's'}`,
    runs: (count) => `${count} run${count === 1 ? '' : 's'}`,
    ceilingNote: 'The ceiling is checked before a stage starts, not during a run, so it can be passed by a little.',
    spentOfCeiling: (spent, ceiling) => `${spent} of the ${ceiling} ceiling is spent`,
  },
  steps: {
    label: 'Stages',
    stepOf: (at, of, name) => `Step ${at} of ${of}: ${name}`,
    stoppedAt: (name) => `Stopped at ${name}`,
    cancelledAt: (name) => `Cancelled at ${name}`,
  },
  time: {
    duration: (seconds) => {
      const minutes = Math.round(seconds / 60)
      return seconds < 60 ? `${Math.round(seconds)} s` : minutes < 60 ? `${minutes} min` : `${Math.floor(minutes / 60)} h ${minutes % 60} min`
    },
    soFar: (duration) => `${duration} so far`,
    notYet: 'not yet',
    ago: (duration) => `${duration} ago`,
  },
  list: {
    heading: 'Requests',
    intro: 'Requests that need attention come first, then those waiting for your approval or permission, then the newest. Read again every 5 seconds.',
    empty: (label) => `No requests yet. Put ${label ? `the label "${label}"` : 'the label that starts a request (see Settings)'} on an issue, or use New request.`,
    emptyFiltered: 'No request is in this state.',
    filterState: 'Filter by state',
    all: 'All',
    source: 'Source',
    page: 'Page',
    issue: (number) => `#${number}`,
    title: 'Title',
    state: 'State',
    yourTurn: 'Your turn',
    turns: (count) => (count === 1 ? '1 request is waiting for you' : `${count} requests are waiting for you`),
    now: 'Now',
    nowNext: 'Now and next',
    units: 'Units (PRs)',
    noUnits: 'Not planned yet',
    planned: (count) => `${count} ${count === 1 ? 'unit' : 'units'} planned`,
    cost: 'Cost',
    openTitle: (title) => `Open the details of "${title}"`,
    pr: (number) => `PR #${number}`,
    newWindow: '(opens in a new window)',
    refreshed: (time) => `As of ${time}`,
    autoRefresh: 'Read again every 5 seconds',
    create: 'New request',
  },
  create: {
    heading: 'New request',
    intro: "Send a request to the factory from this page, with no issue. The factory then writes a plan (costs start here). When it is ready, read it on the request's page and approve it there.",
    groupRequest: 'The request',
    title: 'Title',
    titleHint: 'One line, used in the pull requests and the report',
    body: 'Body',
    bodyHint: 'What and why: what you want, and the reason. Acceptance criteria: how to tell that it is done. Pointers: files or links that help. Out of scope: what not to do. Keep the headings, and write under them in any language.',
    template: TEMPLATE,
    repo: 'Target repository',
    repoHint: 'The repository the factory works on. It cannot be changed here.',
    repoForm: 'Write it as owner/name, and start the factory with the same name. It does not accept another one.',
    send: 'Send to the factory',
    sending: 'Sending',
    needTitle: 'Write a title.',
    needBody: 'Write a body.',
    needWords: 'Write what you want under the headings.',
    needRepo: 'Name the target repository.',
    needRepoForm: 'Write the repository as owner/name. A URL, or the name alone, cannot be sent.',
    size: (used, limit) => `Size: ${used} of ${limit} KB`,
    tooBig: (over) => `This is about ${over} KB over what can be sent at once, so it cannot be sent. Shorten the body. The limit is 64 KB, about 65,000 English letters.`,
    openNew: 'Open this request',
    another: 'Make another',
  },
  startPermission: {
    heading: 'Permission to start is needed (this is not the plan approval)',
    every: 'Each time a role starts, Kiro Crew asks under Approvals in the dashboard. The role does not start until you allow it.',
    create: 'A request with one pull request and no screen asks at least 10 times.',
    approve: 'After you approve the plan, expect at least 5 more for each pull request.',
    qa: 'One QA run asks at least 5 times, once for each of its five stages.',
    keepOpen: 'Keep the dashboard open. With it closed, a start can be refused and the request stops.',
    off: 'How to start roles without being asked, and the risks:',
    link: '"Let the roles start without asking" in the README',
    lag: 'If you change the setting, this note stays until the next role starts.',
  },
  waiting: {
    heading: 'Waiting for the factory to accept it',
    text: 'The action is written. The factory reads it on its next round (every 60 seconds by default) and the result is shown here.',
    notRunning: 'The factory is not running. No request moves until you start it.',
    deadHeading: 'The factory is not running',
    dead: 'What you sent is saved. It will be handled once you start the factory.',
    actionId: (id) => `Action ${id}`,
    ok: 'Accepted.',
    refused: 'Not accepted.',
    checking: 'Checking the result',
    noLonger: 'The action was handled, but no record of the result was found. Read the list again.',
  },
  detail: {
    loading: 'Reading the request',
    folder: 'Record folder',
    input: 'Input taken',
    inputNone: 'Not taken in yet.',
    inputTaken: (time) => `Taken at ${time}`,
    frozen: 'Copy frozen at approval',
    hash: 'Hash',
    plan: 'Plan',
    planNone: 'No plan yet.',
    planId: 'Unit',
    planTitle: 'Title',
    planKind: 'Kind',
    planDependsOn: 'Depends on',
    planFiles: 'Files',
    planDoneWhen: 'Done when',
    approval: 'Approval',
    approvalNone: 'Not approved yet.',
    approvedBy: (who, via, time) => `Approved by ${who} via ${via} at ${time}`,
    toApproval: 'Go to the approval',
    approvePlan: 'Approve the plan',
    approving: 'Sending the approval',
    approveNote: (pulls) => `Approving builds the plan above as ${pulls} pull request${pulls === 1 ? '' : 's, in order'}, and merges each one automatically when CI is green and the review says READY. No merge waits for your approval.`,
    approveCeiling: (amount) => `The cost ceiling is ${amount} (it can be passed by a little).`,
    approveCeilingUnread: 'The cost ceiling cannot be read right now. Check it in Settings.',
    planChanged: 'The plan changed while you were looking. Read the new plan above, then approve.',
    planUnread: 'The plan cannot be read again right now, so approval is held. The button comes back when it can.',
    textFirst: 'The whole plan is not shown above, so there is no approve button yet. It appears together with the text.',
    editedAfterApproval: (label) => `The issue text changed after approval. The factory goes on with the copy frozen at approval. To take the new text in, cancel and put ${label ? `the label "${label}"` : 'the label that starts a request (see Settings)'} on the issue again.`,
    units: 'Units and pull requests',
    unitsNone: 'Units appear after approval.',
    unitNoPr: 'No pull request yet',
    draft: 'draft',
    mergedAs: (sha) => `merged as ${sha}`,
    branch: 'branch',
    counts: { ci_red: 'CI red', not_ready: 'NOT-READY', verify_failed: 'verify failed', merge_failed: 'merge failed', stage_failures: 'retries' },
    history: 'History (runs, events, button results)',
    runs: 'Runs',
    runsNone: 'No runs yet.',
    runStage: 'Stage',
    runRole: 'Role',
    runModel: 'Model',
    runEffort: 'Effort',
    runStatus: 'Status',
    runStarted: 'Started',
    runTook: 'Took',
    runOutputs: 'Output files',
    runNote: 'Note',
    runAttempt: (attempt) => `attempt ${attempt}`,
    events: 'Events',
    eventsNone: 'No events yet.',
    eventUnit: 'Unit',
    who: { factory: 'factory', github: 'GitHub', clock: 'clock', page: 'the person on this page', person: (login) => login, role: (name) => `role ${name}` },
    outcomes: 'Results of the buttons on this page',
    outcomesNone: 'Nothing pressed yet.',
    attentionHeading: 'Stopped',
    attentionSince: (time) => `Since ${time}`,
    attentionUnit: (unit) => `Unit: ${unit}`,
    attentionResumeTo: (state) => `Resuming goes back to "${state}"`,
    attentionBefore: 'What to do next',
    attentionDetail: 'Detail',
    attentionPr: 'Pull request',
    attentionFiles: 'Files to read',
    inState: (state, duration) => `"${state}" for ${duration}`,
    donePulls: (count) => `${count} pull request${count === 1 ? ' was' : 's were'} merged.`,
    doneCost: (amount) => `It cost ${amount}.`,
    doneTook: (duration) => `It took ${duration} from the start.`,
    resume: 'Resume',
    cancel: 'Cancel the request',
    cancelConfirm: 'Cancel this request? Open pull requests stay as they are, and the factory does nothing more for it. A role that is running does not stop: stop it in the Kiro Crew dashboard.',
    cancelYes: 'Yes, cancel it',
    cancelNo: 'Keep it',
    working: 'Sending',
  },
  hidden: {
    found: (count, places) => `There are hidden characters in ${count} ${count === 1 ? 'place' : 'places'} (${places}). Check the marks. A mark looks like [U+202E]; [blank x9] stands for 9 blanks in a row.`,
    and: ', ',
    table: 'Plan table',
    count: (count) => `hidden characters in ${count} ${count === 1 ? 'place' : 'places'}`,
    inputUnread: 'The whole request cannot be read, so it is not known whether it has hidden characters.',
  },
  text: {
    plan: {
      heading: 'The whole plan',
      changed: 'The plan files differ from the plan the factory recorded, or one is missing. Put the files in the record folder back, or cancel this request and send it again.',
      unreadable: 'The plan files cannot be shown. In the record folder, check their permissions, that they are UTF-8 text, and that together they are at most 1 MB.',
      none: "The factory's record holds no plan for this request. Check Factory status for warnings. If this stays, cancel the request and send it again.",
    },
    input: {
      heading: 'The whole request (title and body)',
      changed: 'The request files differ from what the factory recorded, or one is missing. Read the original in the issue or in the record folder.',
      unreadable: 'The request files cannot be shown. In the record folder, check their permissions, that they are UTF-8 text, and that together they are at most 1 MB.',
      none: 'The factory has not taken this request in yet. Its text appears here once it has.',
    },
    reading: 'Reading the whole text',
    again: 'Trying again every 5 seconds.',
    lines: (count) => `${count} line${count === 1 ? '' : 's'}`,
    parts: { 'requirements.md': 'Requirements', 'design.md': 'Design', 'design.json': 'Design (for programs)', 'plan.md': 'Plan', 'units.json': 'Units (for programs)', title: 'Title', body: 'Body', report: 'Report', message: 'Message' },
  },
  settings: {
    heading: 'Settings',
    intro: 'Saving sends an action to the factory. It takes effect when the factory accepts it.',
    groupRepo: 'Repository and merging',
    repo: 'Target repository',
    repoNote: 'Cannot be changed here.',
    repoUnset: 'Set when the factory is started.',
    default_branch: 'Default branch',
    merge_method: 'Merge method',
    language: 'Language it writes in',
    languageNote: "The factory's comments and reports on GitHub, and the pull request text, plans and reports the roles write. Headings and verdict words (READY and so on) stay as they are.",
    labels: 'Labels',
    labelTrigger: 'Label that starts a request',
    labelApprove: 'Approval label',
    labelStop: 'Cancel label',
    labelStatePrefix: 'Prefix of the state labels',
    labelQaTrigger: 'Label that asks for QA',
    labelQaPrefix: 'Prefix of the QA labels (before checking, ready, not-ready)',
    limits: 'Limits',
    cost_ceiling_usd: 'Cost ceiling per request (US dollars)',
    stage_timeout_seconds: 'Time limit of one stage run (seconds)',
    stage_retries: 'Retries of a run that returned no result',
    start_approval_wait_seconds: 'Longest wait for permission to start (seconds); then the factory takes the start back and asks again',
    start_retries: 'Retries of a start that was not allowed (per stage)',
    github_writes_per_hour: 'GitHub writes per hour',
    max_ci_red: 'Red CI runs per unit',
    max_not_ready: 'NOT-READY verdicts (unit review and plan check, each)',
    max_verify_failed: 'Failed verifications per unit',
    max_merge_failed: 'Failed merges per unit',
    poll_seconds: 'Seconds between rounds',
    max_parallel_runs: 'Runs at the same time',
    max_parallel_units: 'Units of one request in flight at once (1 for one at a time)',
    groupQa: 'QA',
    qa_on_pull_requests: "Run QA when a maintainer's pull request is opened for review",
    qa_factory_prs: "Also on the factory's own pull requests (branches factory/)",
    qa_tag_pattern: 'Names of the tags that run QA (a glob; empty runs none)',
    qaTagPatternHint: 'e.g. v*, release-*',
    qa_stage_timeout_seconds: 'Time limit of one QA stage run (seconds)',
    qa_cost_ceiling_usd: 'Cost ceiling per QA run (US dollars)',
    roleModels: 'Model per role',
    roleModelsNote: "Empty means the model in the kit's definition.",
    roleModelDefault: "the kit's default",
    roleEfforts: 'Effort per role',
    roleEffortsNote: 'How hard a role thinks (its reasoning effort). "The kit\'s default" runs it at the value shown faintly beside it. It counts only for a factory started with --start-with app; started without it, every role runs at the value Kiro Crew is set to.',
    roleEffortDefault: "the kit's default",
    roleEffortIs: (effort) => `default: ${effort}`,
    save: 'Save',
    saving: 'Sending',
    nothingChanged: 'Nothing changed.',
    badNumber: (field, low, high) => `"${field}" must be a whole number from ${low} to ${high}.`,
    badAmount: (field, high) => `"${field}" must be more than 0 and at most ${high}.`,
    badPattern: (field, high) => `"${field}" is at most ${high} characters. Empty runs no tag.`,
    saved: 'The factory accepted the settings.',
  },
  status: {
    heading: 'Factory status',
    intro: 'What the factory process writes on each round. Read again every 5 seconds.',
    alive: 'Running',
    dead: 'Not running',
    deadNote: 'The factory process is not running, so no request moves. Start it with the command below.',
    neverNote: 'The factory was never started. First read the section "Before you start it".',
    before: {
      heading: 'Before you start it',
      what: "The factory is a separate program. It has the kit's roles plan and build a request from an issue or from this page, opens pull requests and merges them. You start it, and you stop it.",
      needsLabel: 'What it needs',
      needs: ['Kiro Crew 0.16.1 or later, running, Python 3.12 or later and git 2.32 or later', 'Claude Code as the agent harness in Kiro Crew. On another one, give every role the full name of a model it can use, under "Model per role" in the factory\'s Settings', 'The whole kit (install it from the Kit screen)', 'gh 2.48 or later, signed in as someone who can write to the repository, and a git that can push without asking', 'Checks that run on pull requests, such as GitHub Actions. Without any, nothing is merged'],
      careLabel: 'What to look out for',
      care: [
        "It has not been used outside this app's own repository yet. Begin with a repository where a wrong merge does no harm.",
        "The factory asks for one approval, the plan. Separately, unless you changed it, Kiro Crew asks for your permission each time a role starts: at least 10 times for a request with one pull request and no screen. You answer on the request's page or under Approvals. After the plan is approved, pull requests are merged and nobody looks at them.",
        'The roles run on this machine as you. All of them can read other files on it, and all but the two reviewers can change them. Those with a shell can also push with your git login.',
        'It costs money. Settings has the ceiling for each request.',
        'Disabling or uninstalling the app does not stop the factory. How to stop it is below.',
      ],
      readme: 'More in "Run the factory" in the README',
    },
    startCommand: 'Start command',
    readFirst: 'Before the first start, read "Before you start it".',
    startPython: 'Needs Python 3.12 or later. python3 --version tells which one you have. It also needs Kiro Crew 0.16.1 or later.',
    startNote: 'Do not start it as a child of a Kiro Crew agent. To have it start at login, use python3 -m factory.autostart install on macOS ("Keep it running" in the README) or a systemd user unit on Linux.',
    otherWay: {
      cli: 'To have the roles start without asking you, add --start-with app to the end of the command. You are then not asked about the tools they use either, so read this first:',
      app: 'To be asked each time a role starts, leave out --start-with app at the end of the command. More in:',
      readme: '"Start roles without being asked" in the README',
    },
    stop: 'How to stop it',
    stopNote: 'Disabling or uninstalling the app does not stop the factory. Stop the factory first, where you started it: Ctrl-C in a terminal, or for launchd and systemd the commands under "Stop it" in the README. Roles that were started already run on.',
    stopReadme: '"Stop it" in the README',
    startRepo: 'Replace owner/name with the repository the factory is to work on.',
    facts: 'Details',
    pid: 'Process id',
    version: 'Version',
    lastTick: 'Last round',
    gateway: 'Gateway reachable',
    gatewayYes: 'Yes',
    gatewayNo: 'No',
    unknown: 'Unknown',
    approvalMode: 'Tool approval setting',
    startWay: 'How roles start',
    startWays: { cli: 'With the kirocrew command (unless you changed it, you are asked each time a role starts)', app: 'Through the app (you are not asked before a role starts or uses a tool)' },
    launchedBy: 'How the factory was started',
    launchers: { hand: 'By a person, in a terminal', launchd: 'Automatically (launchd: it starts at login and is started again when it dies)', systemd: 'Automatically (systemd: it starts at login and is started again when it dies)' },
    unattended: 'Unattended operation',
    unattendedYes: 'Possible',
    unattendedNoStart: 'Not possible (each role needs your permission to start; this is not the plan approval)',
    unattendedNoTool: 'Not possible (the tool approval setting asks a person before a role uses a tool)',
    tokenSource: 'GitHub token',
    tokenNever: "Not known yet. Unless you set one up, it runs on this machine's gh login, with the owner's full rights.",
    writes: 'GitHub writes in the last hour',
    writesOf: (used, limit) => `${used} of ${limit}`,
    writesUsed: (used) => `${used}`,
    protectedBranch: 'Default branch protection',
    protectedYes: 'Required check and force-push ban are set',
    protectedNo: 'Not set',
    warnings: 'Warnings',
    warningsNone: 'No warnings.',
    branchOurs: 'In Settings:',
    branchTheirs: 'On GitHub:',
    warningsLast: 'The last round had no warnings. How things are now is not known.',
    warningsThen: 'Below are the warnings of the last round. Things may be different now.',
    warningsNever: 'Not known yet. They appear here once the factory runs.',
    inbox: 'Actions waiting',
    inboxCount: (count) => `${count}`,
  },
}

export const FACTORY_TABLES: Record<Language, FactoryWords> = { ja: JA, en: EN }

/** The factory's table for the language of the page's table given: the two always agree. */
export function factoryWordsFor(base: Words): FactoryWords {
  return FACTORY_TABLES[languageOf(base.locale)]
}

/** A name's word from a table, or the name itself for one the table lacks (a newer backend). `hasOwn`: `constructor` is not a word. */
export function nameOf(table: Record<string, string>, name: string): string {
  return Object.hasOwn(table, name) ? table[name] : name
}
