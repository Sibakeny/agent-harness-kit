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

import type { AttentionReason, EventKind, MergeMethod, RequestState, RunStatus, Stage, TokenSource, UnitKind, UnitState } from '../factoryTypes'
import { languageOf, type Language, type Words } from '../words'

export interface Attention {
  /** What happened, one sentence. */
  what: string
  /** What to do before pressing "resume", one or two sentences. */
  before: string
}

export interface FactoryWords {
  heading: string
  intro: string
  pages: { list: string; create: string; detail: string; settings: string; status: string }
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
  attention: Record<AttentionReason, Attention>
  /** For a reason this table has no words for: the backend's name is shown beside these. */
  attentionUnknown: Attention
  warnings: Record<string, string>
  /** What the factory answered to a button, by the short code in the outcome. */
  outcomes: Record<string, string>
  /** The factory routes' own refusals, by code; the page's own table has the rest. */
  errors: Record<string, string>
  now: {
    running: (stage: string, role: string) => string
    due: (stage: string, role: string) => string
    unit: (unit: string, state: string) => string
    awaitingApproval: string
    received: string
    stopped: string
    nothing: string
  }
  cost: {
    heading: string
    pending: (count: number) => string
    turns: (count: number) => string
    runs: (count: number) => string
    ceilingNote: string
  }
  steps: {
    label: string
    stepOf: (at: number, of: number, name: string) => string
    stoppedAt: (name: string) => string
    cancelledAt: (name: string) => string
    fixing: string
  }
  time: {
    duration: (seconds: number) => string
    running: string
    notYet: string
  }
  list: {
    heading: string
    intro: string
    empty: string
    emptyFiltered: string
    filterState: string
    all: string
    source: string
    page: string
    issue: (number: number) => string
    title: string
    state: string
    now: string
    units: string
    noUnits: string
    cost: string
    attention: string
    open: string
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
    title: string
    titleHint: string
    body: string
    bodyHint: string
    /** The headings the factory's intake reads, as the text area starts. Fixed tokens: the same in both languages. */
    template: string
    repo: string
    repoHint: string
    send: string
    sending: string
    needTitle: string
    needBody: string
    needRepo: string
    accepted: string
    openNew: string
    another: string
  }
  waiting: {
    heading: string
    text: string
    actionId: (id: string) => string
    ok: string
    refused: string
    checking: string
    noLonger: string
  }
  detail: {
    heading: string
    loading: string
    source: string
    folder: string
    input: string
    inputNone: string
    inputTaken: (time: string) => string
    frozen: string
    hash: string
    plan: string
    planFile: string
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
    approvePlan: string
    approving: string
    approveNote: string
    editedAfterApproval: string
    units: string
    unitsNone: string
    unitPr: string
    unitNoPr: string
    draft: string
    mergedAs: (sha: string) => string
    branch: string
    counts: { ci_red: string; not_ready: string; verify_failed: string; merge_failed: string; stage_failures: string }
    runs: string
    runsNone: string
    runStage: string
    runRole: string
    runModel: string
    runStatus: string
    runStarted: string
    runTook: string
    runOutputs: string
    runNote: string
    runAttempt: (attempt: number) => string
    events: string
    eventsNone: string
    eventTime: string
    eventWhat: string
    eventWho: string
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
    /** How long the request or a unit has been in its state. */
    inState: (duration: string) => string
    resume: string
    cancel: string
    cancelConfirm: string
    cancelYes: string
    cancelNo: string
    working: string
    notFound: string
  }
  settings: {
    heading: string
    intro: string
    repo: string
    repoNote: string
    default_branch: string
    merge_method: string
    labels: string
    labelTrigger: string
    labelApprove: string
    labelStop: string
    labelStatePrefix: string
    limits: string
    cost_ceiling_usd: string
    stage_timeout_seconds: string
    stage_retries: string
    github_writes_per_hour: string
    max_ci_red: string
    max_not_ready: string
    max_verify_failed: string
    max_merge_failed: string
    poll_seconds: string
    max_parallel_runs: string
    roleModels: string
    roleModelsNote: string
    roleModelDefault: string
    save: string
    saving: string
    nothingChanged: string
    badNumber: (field: string) => string
    saved: string
  }
  status: {
    heading: string
    intro: string
    alive: string
    dead: string
    deadNote: string
    startCommand: string
    startNote: string
    pid: string
    version: string
    lastTick: string
    gateway: string
    gatewayYes: string
    gatewayNo: string
    unknown: string
    approvalMode: string
    unattended: string
    unattendedYes: string
    unattendedNo: string
    tokenSource: string
    writes: string
    writesOf: (used: number, limit: number) => string
    writesUsed: (used: number) => string
    protectedBranch: string
    protectedYes: string
    protectedNo: string
    warnings: string
    warningsNone: string
    inbox: string
    inboxCount: (count: number) => string
  }
}

/** Where the installed app lives and the command that starts the resident process there (docs/factory.md, the tick section). Not a sentence: the same in both languages. */
export const START_COMMAND = 'python3 -I ~/.kiro/crew/apps/agent-harness-kit/backend/factory/resident.py --data ~/.kiro/crew/apps/agent-harness-kit/data'

/** The headings the factory's intake reads, as the body of a new request starts. The same in both languages. */
const TEMPLATE = '## What and why\n\n\n## Acceptance criteria\n- \n\n## Pointers\n- \n\n## Out of scope\n- \n'

const JA: FactoryWords = {
  heading: '工場',
  intro: 'issue か、この画面から出した依頼を、11 の役が計画し、人の承認のあとに unit ごとの PR にして、CI が緑でレビューが READY ならマージします。',
  pages: { list: '依頼の一覧', create: '依頼を作る', detail: '依頼の詳細', settings: '設定', status: '工場の状態' },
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
  },
  runStatus: {
    starting: '起動中',
    running: '動作中',
    finished: '終了',
    failed: '失敗',
    timed_out: '時間切れ',
    blocked_on_approval: 'ツールの承認待ちで停止',
    lost: '記録が消えた',
  },
  eventKind: {
    created: '依頼を記録した',
    intake_started: '取り込みを始めた',
    intake_done: '要件ができた',
    plan_done: '計画ができた',
    plan_check_ready: '計画の審査が READY',
    plan_check_not_ready: '計画の審査が NOT-READY',
    approved: '計画が承認された',
    input_changed: '本文が変わった',
    cancelled: '取り消された',
    cost_ceiling_reached: '費用が上限に達した',
    resumed: '再開した',
    run_failed: '実行が失敗した',
    run_timed_out: '実行が時間切れになった',
    run_blocked_on_approval: '実行がツールの承認待ちで止まった',
    unattended_not_possible: '無人運転ができない設定だった',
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
  },
  unitKind: { code: 'コード', ui: '画面', docs: '文書' },
  via: { label: 'issue のラベル', page: 'この画面' },
  tokenSource: { env: '専用トークン（AHK_FACTORY_GITHUB_TOKEN）', gh: 'この機械の gh のログイン（持ち主の全権限）', none: '無し（GitHub に触れません）' },
  mergeMethod: { merge: 'マージコミット', squash: 'スカッシュ' },
  attention: {
    ci_red_repeatedly: {
      what: '同じ unit で CI が何度も赤になりました。',
      before: 'PR の CI ログを読んでください。直せるなら自分で branch に commit を足してから再開します（再開は「修正」からです）。',
    },
    review_not_ready_twice: {
      what: 'レビュー役が何度も NOT-READY を出しました。',
      before: '所見ファイルを読んでください。方針の問題なら、計画を直すか取り消します。',
    },
    plan_not_ready_twice: {
      what: '計画の審査が何度も NOT-READY でした。',
      before: '審査の所見を読み、issue の本文を直してください。直すと本文の変更として、取り込みからやり直します。',
    },
    verify_failed_repeatedly: {
      what: '検査が何度も不合格でした。',
      before: '検査の報告を読んでください。',
    },
    run_failed_repeatedly: {
      what: '実行が結果を返さずに何度も失敗しました（gateway の停止、例外、タイムアウト）。',
      before: '「工場の状態」で gateway に届くかと、役の導入を確かめてください。',
    },
    awaiting_tool_approval: {
      what: '実行がツールの承認待ちで終わりました（Kiro Crew が 600 秒で止めました）。',
      before: '承認モードを auto にするか、ダッシュボードの Approvals で承認してから再開します。',
    },
    unattended_not_possible: {
      what: '起動の前に、承認モードが無人運転を許していないと分かりました。',
      before: '承認モードを auto にするか、Approvals で承認してから再開します。工場は設定を変えません。',
    },
    cost_ceiling: {
      what: '依頼の費用が上限に達しました。',
      before: '設定で上限を上げるか、取り消します。',
    },
    merge_failed_repeatedly: {
      what: 'マージが何度も失敗しました（main が進んで衝突、必須チェックが未達）。',
      before: 'PR を見てください。',
    },
  },
  attentionUnknown: {
    what: 'この版の画面が知らない理由で止まりました。',
    before: '理由の名前と詳細を読み、「工場の状態」と PR を確かめてから再開するか、取り消します。',
  },
  warnings: {
    token_is_owner_login: '専用の GitHub トークンが無いので、この機械の gh のログイン（持ち主の全権限）で動いています。',
    default_branch_unprotected: '既定ブランチに必須チェック「check」か force push の禁止がありません。工場自身の門（同じ head で CI 緑 + READY）は別に掛かります。',
    github_writes_waiting: '1 時間の GitHub への書き込みが上限に達したので、issue のコメントとラベルの更新を次の見回りに回しています。状態は先に進んでいます。',
    timed_out_run_still_alive: '時間切れにした実行がまだ動いています。ダッシュボードで止めてください。',
  },
  outcomes: {
    taken: '工場が受け取りました。',
    not_awaiting_approval: 'この依頼は承認待ちではありません。',
    not_the_text_that_was_planned: '計画したときの本文と違うので、承認を受け付けませんでした。取り込みからやり直します。',
    not_needs_attention: 'この依頼は止まっていません。',
    not_found: '依頼が見つかりません。',
    terminal: '終わった依頼には何もできません。',
    duplicate: '同じ要求を前に受け取っています。',
  },
  errors: {
    not_awaiting_approval: 'この依頼は承認待ちではありません。',
    not_needs_attention: 'この依頼は止まっていません。',
    terminal: '終わった依頼には何もできません。',
    factory_not_running: '常駐プロセスが動いていません。「工場の状態」を見てください。',
    inbox_full: '工場への要求が溜まりすぎています。常駐プロセスが動いているか確かめてください。',
  },
  now: {
    running: (stage, role) => `${stage}（${role} が動作中）`,
    due: (stage, role) => `${stage}（${role} の起動待ち）`,
    unit: (unit, state) => `${unit}: ${state}`,
    awaitingApproval: 'あなたの承認を待っています',
    received: '工場の取り込みを待っています',
    stopped: '止まっています',
    nothing: '—',
  },
  cost: {
    heading: '費用',
    pending: (count) => `動いている実行が ${count} 件（ここまでの額）`,
    turns: (count) => `応答 ${count} 回`,
    runs: (count) => `実行 ${count} 件`,
    ceilingNote: '上限は工程の起動の前に見ます。1 回の実行の途中では見ないので、少し越えることがあります。',
  },
  steps: {
    label: '工程',
    stepOf: (at, of, name) => `${of} 段のうち ${at} 段目: ${name}`,
    stoppedAt: (name) => `${name} で止まっています`,
    cancelledAt: (name) => `${name} で取り消されました`,
    fixing: '修正してやり直し',
  },
  time: {
    duration: (seconds) => {
      const minutes = Math.round(seconds / 60)
      return seconds < 60 ? `${Math.round(seconds)} 秒` : minutes < 60 ? `${minutes} 分` : `${Math.floor(minutes / 60)} 時間 ${minutes % 60} 分`
    },
    running: '動作中',
    notYet: 'まだ',
  },
  list: {
    heading: '依頼の一覧',
    intro: '要注意の依頼が上、次にあなたの承認を待つ依頼、あとは新しい順です。5 秒ごとに読み直します。',
    empty: '依頼はまだありません。issue に trigger ラベルを付けるか、「依頼を作る」で出せます。',
    emptyFiltered: 'この状態の依頼はありません。',
    filterState: '状態で絞る',
    all: 'すべて',
    source: '出どころ',
    page: '画面',
    issue: (number) => `#${number}`,
    title: '題名',
    state: '状態',
    now: 'いま',
    units: 'unit（PR）',
    noUnits: '計画前',
    cost: '費用',
    attention: '要注意',
    open: '開く',
    openTitle: (title) => `「${title}」の詳細を開く`,
    pr: (number) => `PR #${number}`,
    newWindow: '（新しいウィンドウで開きます）',
    refreshed: (time) => `${time} 現在`,
    autoRefresh: '5 秒ごとに読み直します',
    create: '依頼を作る',
  },
  create: {
    heading: '依頼を作る',
    intro: 'issue を作らずに、この画面から工場に依頼を出します。承認もこの画面のボタンだけで行います。',
    title: '題名',
    titleHint: 'PR と報告に使う 1 行',
    body: '本文',
    bodyHint: '見出しは工場の取り込み役が読む形です。見出しの下に、どの言語で書いてもかまいません。',
    template: TEMPLATE,
    repo: '対象のリポジトリ',
    repoHint: 'owner/name の形。設定の既定が入っています。',
    send: '工場に送る',
    sending: '送っています',
    needTitle: '題名を書いてください。',
    needBody: '本文を書いてください。',
    needRepo: '対象のリポジトリを書いてください。',
    accepted: '工場が依頼を受け取りました。',
    openNew: 'この依頼を開く',
    another: 'もう 1 件作る',
  },
  waiting: {
    heading: '工場が受け取るまで待っています',
    text: '要求は書き込みました。常駐プロセスが次の回（既定で 60 秒ごと）に読んで、結果をここに出します。',
    actionId: (id) => `要求 ${id}`,
    ok: '受け取りました。',
    refused: '受け付けられませんでした。',
    checking: '結果を確かめています',
    noLonger: '要求は処理されましたが、結果の記録が見つかりませんでした。一覧を読み直してください。',
  },
  detail: {
    heading: '依頼の詳細',
    loading: '依頼を読んでいます',
    source: '出どころ',
    folder: '記録のフォルダ',
    input: '取り込んだ入力',
    inputNone: 'まだ取り込んでいません。',
    inputTaken: (time) => `${time} に取り込み`,
    frozen: '承認時の写し',
    hash: 'ハッシュ',
    plan: '計画',
    planFile: '計画の文: plan.md（記録のフォルダの中）',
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
    approvePlan: '計画を承認',
    approving: '承認を送っています',
    approveNote: '承認すると、上の unit を順に製作し、PR を開き、CI が緑でレビューが READY ならマージします。承認は人の唯一の停止点です。',
    editedAfterApproval: '承認のあとに issue の本文が変わりました。工場は承認時の写しで進めています。変えた内容を入れるには、取り消してから issue にラベルを付け直してください。',
    units: 'unit と PR',
    unitsNone: '承認のあとに unit ができます。',
    unitPr: 'PR',
    unitNoPr: 'PR はまだありません',
    draft: 'ドラフト',
    mergedAs: (sha) => `マージ済み ${sha}`,
    branch: 'branch',
    counts: { ci_red: 'CI 赤', not_ready: 'NOT-READY', verify_failed: '検査不合格', merge_failed: 'マージ失敗', stage_failures: 'やり直し' },
    runs: '実行',
    runsNone: '実行はまだありません。',
    runStage: '工程',
    runRole: '役',
    runModel: 'モデル',
    runStatus: '状態',
    runStarted: '開始',
    runTook: '時間',
    runOutputs: '出力ファイル',
    runNote: 'メモ',
    runAttempt: (attempt) => `${attempt} 回目`,
    events: '出来事',
    eventsNone: '出来事はまだありません。',
    eventTime: '時刻',
    eventWhat: '何が',
    eventWho: '誰が',
    eventUnit: 'unit',
    who: { factory: '工場', github: 'GitHub', clock: '時計', page: 'この画面の人', person: (login) => login, role: (name) => `役 ${name}` },
    outcomes: 'この画面からの操作の結果',
    outcomesNone: 'まだ操作していません。',
    attentionHeading: '止まっています',
    attentionSince: (time) => `${time} から`,
    attentionUnit: (unit) => `関わる unit: ${unit}`,
    attentionResumeTo: (state) => `再開すると「${state}」に戻ります`,
    attentionBefore: '再開の前にすること',
    attentionDetail: '詳細',
    inState: (duration) => `この状態になって ${duration}`,
    resume: '再開',
    cancel: '取り消し',
    cancelConfirm: 'この依頼を取り消しますか。開いた PR はそのまま残り、工場はこの依頼に何もしなくなります。',
    cancelYes: '取り消す',
    cancelNo: 'やめる',
    working: '送っています',
    notFound: 'この依頼は見つかりませんでした。一覧に戻ってください。',
  },
  settings: {
    heading: '設定',
    intro: '保存は工場への要求として届きます。常駐プロセスが受け取ると反映されます。',
    repo: '対象のリポジトリ',
    repoNote: 'ここでは変えられません。',
    default_branch: '既定ブランチ',
    merge_method: 'マージの方式',
    labels: 'ラベル',
    labelTrigger: '依頼を始めるラベル',
    labelApprove: '承認のラベル',
    labelStop: '取り消しのラベル',
    labelStatePrefix: '状態ラベルの前置き',
    limits: '上限',
    cost_ceiling_usd: '依頼ごとの費用の上限（ドル）',
    stage_timeout_seconds: '工程 1 回の上限（秒）',
    stage_retries: '結果を返さなかった実行のやり直し回数',
    github_writes_per_hour: '1 時間の GitHub への書き込み数',
    max_ci_red: 'unit ごとの赤い CI の回数',
    max_not_ready: 'NOT-READY の回数（unit のレビュー、計画の審査、それぞれ）',
    max_verify_failed: 'unit ごとの検査不合格の回数',
    max_merge_failed: 'unit ごとのマージ失敗の回数',
    poll_seconds: '見回りの間隔（秒）',
    max_parallel_runs: '同時に動かす実行の数',
    roleModels: '役ごとのモデル',
    roleModelsNote: '空ならキットの定義のモデルです。',
    roleModelDefault: 'キットの既定',
    save: '保存',
    saving: '送っています',
    nothingChanged: '変わった項目がありません。',
    badNumber: (field) => `「${field}」は 0 以上の整数か数で書いてください。`,
    saved: '工場が設定を受け取りました。',
  },
  status: {
    heading: '工場の状態',
    intro: '常駐プロセスが見回りのたびに書く状態です。5 秒ごとに読み直します。',
    alive: '動いています',
    dead: '動いていません',
    deadNote: '常駐プロセスが動いていないので、依頼は進みません。下のコマンドで起動してください。',
    startCommand: '起動コマンド',
    startNote: 'Kiro Crew のエージェントの子としては起動しないでください。常駐させるには launchd か systemd の user unit を使います。',
    pid: 'プロセス id',
    version: '版',
    lastTick: '最後の見回り',
    gateway: 'gateway に届くか',
    gatewayYes: '届きます',
    gatewayNo: '届きません',
    unknown: '不明',
    approvalMode: '承認モード',
    unattended: '無人運転',
    unattendedYes: 'できます',
    unattendedNo: 'できません（シェルを持つ役は承認待ちで止まります）',
    tokenSource: 'GitHub のトークン',
    writes: 'この 1 時間の GitHub への書き込み',
    writesOf: (used, limit) => `${used} / ${limit}`,
    writesUsed: (used) => `${used}`,
    protectedBranch: '既定ブランチの保護',
    protectedYes: '必須チェックと force push の禁止があります',
    protectedNo: 'ありません',
    warnings: '警告',
    warningsNone: '警告はありません。',
    inbox: '待っている要求',
    inboxCount: (count) => `${count} 件`,
  },
}

const EN: FactoryWords = {
  heading: 'Factory',
  intro: 'Requests from issues or from this page are planned by the eleven roles, approved by you, built as one pull request per unit, and merged when CI is green and the review says READY.',
  pages: { list: 'Requests', create: 'New request', detail: 'Request', settings: 'Settings', status: 'Factory status' },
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
  },
  runStatus: {
    starting: 'Starting',
    running: 'Running',
    finished: 'Finished',
    failed: 'Failed',
    timed_out: 'Timed out',
    blocked_on_approval: 'Stopped on a tool approval',
    lost: 'Record lost',
  },
  eventKind: {
    created: 'Request recorded',
    intake_started: 'Intake started',
    intake_done: 'Requirements written',
    plan_done: 'Plan written',
    plan_check_ready: 'Plan check READY',
    plan_check_not_ready: 'Plan check NOT-READY',
    approved: 'Plan approved',
    input_changed: 'Input text changed',
    cancelled: 'Cancelled',
    cost_ceiling_reached: 'Cost ceiling reached',
    resumed: 'Resumed',
    run_failed: 'Run failed',
    run_timed_out: 'Run timed out',
    run_blocked_on_approval: 'Run stopped on a tool approval',
    unattended_not_possible: 'Unattended operation not allowed',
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
  },
  unitKind: { code: 'code', ui: 'screen', docs: 'docs' },
  via: { label: 'the issue label', page: 'this page' },
  tokenSource: { env: 'dedicated token (AHK_FACTORY_GITHUB_TOKEN)', gh: "this machine's gh login (the owner's full rights)", none: 'none (GitHub is not touched)' },
  mergeMethod: { merge: 'merge commit', squash: 'squash' },
  attention: {
    ci_red_repeatedly: {
      what: 'CI went red on the same unit again and again.',
      before: "Read the pull request's CI log. If you can fix it, add a commit to the branch yourself, then resume (it resumes at Fix).",
    },
    review_not_ready_twice: {
      what: 'The reviewer said NOT-READY again and again.',
      before: 'Read the findings file. If the approach is the problem, change the plan or cancel.',
    },
    plan_not_ready_twice: {
      what: 'The plan check said NOT-READY again and again.',
      before: 'Read the findings and change the issue text. A change counts as new input, and intake starts over.',
    },
    verify_failed_repeatedly: {
      what: 'Verification failed again and again.',
      before: 'Read the verification report.',
    },
    run_failed_repeatedly: {
      what: 'Runs failed without a result again and again (gateway down, an exception, a timeout).',
      before: 'On Factory status, check that the gateway is reachable and the roles are installed.',
    },
    awaiting_tool_approval: {
      what: 'A run ended waiting for a tool approval (Kiro Crew stopped it after 600 seconds).',
      before: 'Set the approval mode to auto, or approve it under Approvals in the dashboard, then resume.',
    },
    unattended_not_possible: {
      what: 'Before starting, the factory found that the approval mode does not allow unattended runs.',
      before: 'Set the approval mode to auto, or approve under Approvals, then resume. The factory never changes that setting.',
    },
    cost_ceiling: {
      what: "The request's cost reached the ceiling.",
      before: 'Raise the ceiling in Settings, or cancel.',
    },
    merge_failed_repeatedly: {
      what: 'Merging failed again and again (main moved on and conflicts, or a required check is missing).',
      before: 'Look at the pull request.',
    },
  },
  attentionUnknown: {
    what: 'The factory stopped for a reason this version of the page does not know.',
    before: 'Read the reason and the detail, check Factory status and the pull request, then resume or cancel.',
  },
  warnings: {
    token_is_owner_login: "No dedicated GitHub token is set, so the factory runs on this machine's gh login, with the owner's full rights.",
    default_branch_unprotected: "The default branch has no required check named 'check' or no force-push ban. The factory's own gate (CI green and READY on the same head) still applies.",
    github_writes_waiting: 'GitHub writes reached the hourly limit, so issue comments and labels wait for the next round. The state itself moves on.',
    timed_out_run_still_alive: 'A run that timed out is still alive. Stop it from the dashboard.',
  },
  outcomes: {
    taken: 'The factory took it.',
    not_awaiting_approval: 'The request is not awaiting approval.',
    not_the_text_that_was_planned: 'The text is not the one that was planned, so the approval was not taken. Intake starts over.',
    not_needs_attention: 'The request is not stopped.',
    not_found: 'The request was not found.',
    terminal: 'A finished request cannot be changed.',
    duplicate: 'The same request was taken before.',
  },
  errors: {
    not_awaiting_approval: 'The request is not awaiting approval.',
    not_needs_attention: 'The request is not stopped.',
    terminal: 'A finished request cannot be changed.',
    factory_not_running: 'The resident process is not running. See Factory status.',
    inbox_full: 'Too many requests are waiting for the factory. Check that the resident process is running.',
  },
  now: {
    running: (stage, role) => `${stage} (${role} running)`,
    due: (stage, role) => `${stage} (waiting to start ${role})`,
    unit: (unit, state) => `${unit}: ${state}`,
    awaitingApproval: 'Waiting for your approval',
    received: 'Waiting for the factory to take it',
    stopped: 'Stopped',
    nothing: '—',
  },
  cost: {
    heading: 'Cost',
    pending: (count) => `${count} run${count === 1 ? '' : 's'} still going (amount so far)`,
    turns: (count) => `${count} turn${count === 1 ? '' : 's'}`,
    runs: (count) => `${count} run${count === 1 ? '' : 's'}`,
    ceilingNote: 'The ceiling is checked before a stage starts, not during a run, so it can be passed by a little.',
  },
  steps: {
    label: 'Stages',
    stepOf: (at, of, name) => `Step ${at} of ${of}: ${name}`,
    stoppedAt: (name) => `Stopped at ${name}`,
    cancelledAt: (name) => `Cancelled at ${name}`,
    fixing: 'Fixing and retrying',
  },
  time: {
    duration: (seconds) => {
      const minutes = Math.round(seconds / 60)
      return seconds < 60 ? `${Math.round(seconds)} s` : minutes < 60 ? `${minutes} min` : `${Math.floor(minutes / 60)} h ${minutes % 60} min`
    },
    running: 'running',
    notYet: 'not yet',
  },
  list: {
    heading: 'Requests',
    intro: 'Requests that need attention come first, then those waiting for your approval, then the newest. Read again every 5 seconds.',
    empty: 'No requests yet. Put the trigger label on an issue, or use New request.',
    emptyFiltered: 'No request is in this state.',
    filterState: 'Filter by state',
    all: 'All',
    source: 'Source',
    page: 'Page',
    issue: (number) => `#${number}`,
    title: 'Title',
    state: 'State',
    now: 'Now',
    units: 'Units (PRs)',
    noUnits: 'Not planned yet',
    cost: 'Cost',
    attention: 'Attention',
    open: 'Open',
    openTitle: (title) => `Open the details of "${title}"`,
    pr: (number) => `PR #${number}`,
    newWindow: '(opens in a new window)',
    refreshed: (time) => `As of ${time}`,
    autoRefresh: 'Read again every 5 seconds',
    create: 'New request',
  },
  create: {
    heading: 'New request',
    intro: 'Send a request to the factory from this page, with no issue. Approval then happens only with the button on this page.',
    title: 'Title',
    titleHint: 'One line, used in the pull requests and the report',
    body: 'Body',
    bodyHint: 'The headings are the form the intake role reads. Write under them in any language.',
    template: TEMPLATE,
    repo: 'Target repository',
    repoHint: 'owner/name. The default from Settings is filled in.',
    send: 'Send to the factory',
    sending: 'Sending',
    needTitle: 'Write a title.',
    needBody: 'Write a body.',
    needRepo: 'Name the target repository.',
    accepted: 'The factory took the request.',
    openNew: 'Open this request',
    another: 'Make another',
  },
  waiting: {
    heading: 'Waiting for the factory to take it',
    text: 'The request is written. The resident process reads it on its next round (every 60 seconds by default) and the result is shown here.',
    actionId: (id) => `Request ${id}`,
    ok: 'Taken.',
    refused: 'Not taken.',
    checking: 'Checking the result',
    noLonger: 'The request was handled, but no record of the result was found. Read the list again.',
  },
  detail: {
    heading: 'Request',
    loading: 'Reading the request',
    source: 'Source',
    folder: 'Record folder',
    input: 'Input taken',
    inputNone: 'Not taken in yet.',
    inputTaken: (time) => `Taken at ${time}`,
    frozen: 'Copy frozen at approval',
    hash: 'Hash',
    plan: 'Plan',
    planFile: 'The plan text: plan.md (in the record folder)',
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
    approvePlan: 'Approve the plan',
    approving: 'Sending the approval',
    approveNote: 'Approving builds the units above in order, opens their pull requests, and merges each when CI is green and the review says READY. Approval is the one human stop.',
    editedAfterApproval: 'The issue text changed after approval. The factory goes on with the copy frozen at approval. To take the new text in, cancel and put the trigger label on the issue again.',
    units: 'Units and pull requests',
    unitsNone: 'Units appear after approval.',
    unitPr: 'PR',
    unitNoPr: 'No pull request yet',
    draft: 'draft',
    mergedAs: (sha) => `merged as ${sha}`,
    branch: 'branch',
    counts: { ci_red: 'CI red', not_ready: 'NOT-READY', verify_failed: 'verify failed', merge_failed: 'merge failed', stage_failures: 'retries' },
    runs: 'Runs',
    runsNone: 'No runs yet.',
    runStage: 'Stage',
    runRole: 'Role',
    runModel: 'Model',
    runStatus: 'Status',
    runStarted: 'Started',
    runTook: 'Took',
    runOutputs: 'Output files',
    runNote: 'Note',
    runAttempt: (attempt) => `attempt ${attempt}`,
    events: 'Events',
    eventsNone: 'No events yet.',
    eventTime: 'Time',
    eventWhat: 'What',
    eventWho: 'Who',
    eventUnit: 'Unit',
    who: { factory: 'factory', github: 'GitHub', clock: 'clock', page: 'the person on this page', person: (login) => login, role: (name) => `role ${name}` },
    outcomes: 'Results of the buttons on this page',
    outcomesNone: 'Nothing pressed yet.',
    attentionHeading: 'Stopped',
    attentionSince: (time) => `Since ${time}`,
    attentionUnit: (unit) => `Unit: ${unit}`,
    attentionResumeTo: (state) => `Resuming goes back to "${state}"`,
    attentionBefore: 'Before resuming',
    attentionDetail: 'Detail',
    inState: (duration) => `In this state for ${duration}`,
    resume: 'Resume',
    cancel: 'Cancel the request',
    cancelConfirm: 'Cancel this request? Open pull requests stay as they are, and the factory does nothing more for it.',
    cancelYes: 'Yes, cancel it',
    cancelNo: 'Keep it',
    working: 'Sending',
    notFound: 'This request was not found. Go back to the list.',
  },
  settings: {
    heading: 'Settings',
    intro: 'Saving sends a request to the factory. It takes effect when the resident process takes it.',
    repo: 'Target repository',
    repoNote: 'Cannot be changed here.',
    default_branch: 'Default branch',
    merge_method: 'Merge method',
    labels: 'Labels',
    labelTrigger: 'Label that starts a request',
    labelApprove: 'Approval label',
    labelStop: 'Cancel label',
    labelStatePrefix: 'Prefix of the state labels',
    limits: 'Limits',
    cost_ceiling_usd: 'Cost ceiling per request (US dollars)',
    stage_timeout_seconds: 'Time limit of one stage run (seconds)',
    stage_retries: 'Retries of a run that returned no result',
    github_writes_per_hour: 'GitHub writes per hour',
    max_ci_red: 'Red CI runs per unit',
    max_not_ready: 'NOT-READY verdicts (unit review and plan check, each)',
    max_verify_failed: 'Failed verifications per unit',
    max_merge_failed: 'Failed merges per unit',
    poll_seconds: 'Seconds between rounds',
    max_parallel_runs: 'Runs at the same time',
    roleModels: 'Model per role',
    roleModelsNote: "Empty means the model in the kit's definition.",
    roleModelDefault: "the kit's default",
    save: 'Save',
    saving: 'Sending',
    nothingChanged: 'Nothing changed.',
    badNumber: (field) => `"${field}" must be a number of 0 or more.`,
    saved: 'The factory took the settings.',
  },
  status: {
    heading: 'Factory status',
    intro: 'What the resident process writes on each round. Read again every 5 seconds.',
    alive: 'Running',
    dead: 'Not running',
    deadNote: 'The resident process is not running, so no request moves. Start it with the command below.',
    startCommand: 'Start command',
    startNote: "Do not start it as a child of a Kiro Crew agent. To keep it running, use launchd or a systemd user unit.",
    pid: 'Process id',
    version: 'Version',
    lastTick: 'Last round',
    gateway: 'Gateway reachable',
    gatewayYes: 'Yes',
    gatewayNo: 'No',
    unknown: 'Unknown',
    approvalMode: 'Approval mode',
    unattended: 'Unattended operation',
    unattendedYes: 'Possible',
    unattendedNo: 'Not possible (roles with a shell stop on approvals)',
    tokenSource: 'GitHub token',
    writes: 'GitHub writes in the last hour',
    writesOf: (used, limit) => `${used} of ${limit}`,
    writesUsed: (used) => `${used}`,
    protectedBranch: 'Default branch protection',
    protectedYes: 'Required check and force-push ban are set',
    protectedNo: 'Not set',
    warnings: 'Warnings',
    warningsNone: 'No warnings.',
    inbox: 'Requests waiting',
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
