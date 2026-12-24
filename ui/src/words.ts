// Every sentence the page shows, in one place, in Japanese and in English.
//
// The two tables have the same shape (the type below holds them to it). A
// component asks `useWords()` for the table of the dashboard's language and is
// drawn again when the person switches it. Nothing outside this file holds a
// sentence, and nothing reads a table at module load: a module-level constant
// would freeze the language the page happened to start in.

import { hostDateTime, localeTag, useLanguageChange } from './hostParts'

export type Language = 'ja' | 'en'

export interface Words {
  /** The tag dates are formatted with when the dashboard has no formatter of its own. */
  locale: string
  title: string
  subtitle: string
  /** The link to the request form on GitHub; `newWindow` is for a screen reader only. */
  request: { label: string; newWindow: string }
  tabs: { live: string; factory: string; agents: string; spend: string; kit: string }
  /** For a screen reader, after the number beside the factory in the nav: what is counted. */
  tabWaiting: string
  /** In place of the project and the dormant days while the factory is open. */
  factoryBar: string
  tabsLabel: string
  project: { none: string; pick: string; clear: string; typed: string; open: string }
  settings: { dormantDays: string; save: string; saved: string; hint: string }
  loading: string
  reload: string
  state: { running: string; idle: string; dormant: string; undefined: string; done: string }
  origin: Record<string, string>
  kind: Record<string, string>
  list: {
    heading: string
    empty: string
    emptyInProject: string
    filterOrigin: string
    filterTag: string
    all: string
    name: string
    origin: string
    model: string
    lastActive: string
    runs: string
    status: string
    tags: string
    never: string
    pickOne: string
    problems: string
    ledgerNote: string
  }
  detail: {
    heading: string
    description: string
    model: string
    tools: string
    mcp: string
    skills: string
    prompt: string
    none: string
    readonly: string
    undefined: string
    edit: string
    cancel: string
    save: string
    saving: string
    saved: string
    nothing: string
    otherTool: string
    tagsHeading: string
    tagAdd: string
    tagRemove: (tag: string) => string
    tagPlaceholder: string
    tagsNote: string
    pathLabel: string
    /** On a narrow page the detail takes the place of the list. */
    back: string
    markdownTools: string
  }
  spend: {
    heading: string
    intro: string
    period: string
    days: (count: number) => string
    dollars: string
    credits: string
    /** One sentence the agent finished: a row of Kiro Crew's usage file. */
    turns: string
    perTurn: string
    share: string
    tokens: string
    parts: string
    uses: string
    /** What Kiro Crew calls each kind of use, in words. One not listed is shown as Kiro Crew writes it. */
    use: Record<string, string>
    unnamed: string
    unknown: string
    /** On a name that cannot be pressed: why not. */
    notListed: string
    noAmount: string
    about: (amount: string) => string
    inCredits: (amount: string) => string
    /** Dollars and credits said together, as two units. */
    both: (dollars: string, credits: string) => string
    times: (count: number) => string
    recorded: (written: string, worked: string) => string
    estimatedNote: (amount: string) => string
    /** The method, folded away under the note: its summary and its body. */
    estimateHow: string
    estimateWhy: string
    unpricedNote: (count: number) => string
    creditsNote: string
    /** The share column when both units are in the table. */
    shareDollars: string
    /** For a screen reader, after the agent's name: the table scrolls sideways. */
    tableLabel: string
    /** For a screen reader, after "Breakdown": whose. */
    partsOf: (name: string) => string
    elsewhere: (amount: string) => string
    empty: string
    emptyInProject: string
    emptyLonger: string
    emptyClear: (button: string) => string
    never: string
    unreadable: string
    source: string
    problems: string
  }
  kit: {
    heading: string
    intro: string
    crewNote: string
    crewRowNote: string
    missing: string
    unfinished: string
    installed: string
    changed: string
    /** Over the list while one shows as changed: an update of the app does it too, not only the person. */
    changedWhy: string
    select: string
    selectMissing: string
    /** The same button when the list holds an unfinished one: it selects those too. */
    selectToInstall: string
    /** Under an unfinished row: what to do with it. */
    unfinishedHint: string
    overwrite: string
    preview: string
    previewEmpty: string
    exists: string
    willWrite: string
    willFill: string
    willSkip: string
    install: string
    installing: string
    done: string
    written: string
    skipped: string
    nothingChosen: string
    /** In the bar: how many are chosen, and how many of those would be left as they are. */
    picked: (count: number) => string
    skipping: (count: number) => string
    /** The way from the bar to the files that would be written. */
    seeFiles: string
    /** The name of the box in the bar that holds what came of an install. */
    messages: string
    afterInstall: string
    failed: string
    /** `file`: the second file in the folder that answers to the same name. */
    twin: (file: string) => string
    hintUnfinished: string
    hintChanged: string
  }
  live: {
    heading: string
    intro: (seconds: number) => string
    empty: string
    emptyRecent: string
    emptyRecentAction: string
    showLabel: string
    showRecent: string
    showAll: string
    recentHint: (minutes: number) => string
    allHint: (limit: number) => string
    hidden: (count: number) => string
    countsLabel: string
    frameLabel: string
    legend: string
    legendChat: string
    legendSub: string
    legendEdge: string
    reduced: string
    detail: string
    openAgent: string
    /** For a screen reader, after "Open definition": whose. */
    openAgentOf: (name: string) => string
    pickNode: string
    kind: string
    agent: string
    state: string
    started: string
    updated: string
    task: string
    sessions: string
    project: string
    tableLabel: string
    edgesLabel: string
    from: string
    to: string
    at: string
    updatedAt: (when: string) => string
    select: (label: string) => string
  }
  failedWith: (detail: string) => string
  errors: Record<string, string>
}

const JA: Words = {
  locale: 'ja-JP',
  title: 'Agent Harness Kit',
  subtitle: '手元のエージェントを見渡し、キットを入れ、いま動いているものを図で追います',
  request: { label: 'GitHub で要望・不具合を送る', newWindow: '（別の画面で開きます）' },
  factoryBar: '工場は、選んだプロジェクトに関係なく、工場の設定にあるリポジトリで動きます。',
  tabs: {
    live: 'いま',
    factory: '工場',
    agents: 'エージェント',
    spend: '費用',
    kit: 'キット',
  },
  tabWaiting: '件の依頼があなたを待っています',
  tabsLabel: '見るもの',
  project: {
    none: 'プロジェクトは選んでいません（この機械の全部を見ています）',
    pick: 'プロジェクトを選ぶ',
    clear: '絞り込みを外す',
    typed: 'プロジェクトのフォルダ（絶対パス）',
    open: '開く',
  },
  settings: {
    dormantDays: '休眠とみなす日数',
    save: '保存',
    saved: '保存しました。',
    hint: 'この日数より長く動いていないエージェントに「休眠」の印が付きます。',
  },
  loading: '読み込んでいます…',
  reload: '読み直す',
  state: {
    running: '動作中',
    idle: '待機',
    dormant: '休眠',
    undefined: '定義なし',
    done: '済み',
  },
  origin: {
    builtin: 'Kiro Crew 組み込み',
    machine: 'この機械',
    project: 'プロジェクト',
    kit: 'キット',
    none: '定義なし',
  },
  kind: {
    chat: 'チャット',
    subagent: 'サブエージェント',
    cron: '定期実行',
    other: 'その他',
  },
  list: {
    heading: 'エージェントの一覧',
    empty: 'エージェントの定義も記録も見つかりませんでした。',
    emptyInProject: 'このプロジェクトで動いたエージェントはまだありません。',
    filterOrigin: '出どころで絞る',
    filterTag: 'タグで絞る',
    all: 'すべて',
    name: '名前',
    origin: '出どころ',
    model: 'モデル',
    lastActive: '最後に動いた',
    runs: '回数',
    status: '状態',
    tags: 'タグ',
    never: 'まだ一度も',
    pickOne: '行を選ぶと、能力と編集が出ます。',
    problems: '読めなかった定義ファイル',
    ledgerNote: '実行の記録は、このアプリが 10 分ごとに自分のデータ領域へ控えます（Kiro Crew は終わったサブエージェントの記録を約 1 時間で消すためです）。控えるのは、エージェント名、時刻、実行の ID、親のセッション、フォルダだけです。',
  },
  detail: {
    heading: '能力',
    description: '説明',
    model: 'モデル',
    tools: 'ツール',
    mcp: 'MCP サーバー',
    skills: 'スキル',
    prompt: 'プロンプト',
    none: 'なし',
    readonly: 'この定義は Kiro Crew 自身のもので、Kiro Crew が書き直します。ここでは読むだけです。',
    undefined: '定義ファイルがありません。記録に名前だけが残っています。',
    edit: '編集する',
    cancel: 'やめる',
    save: '保存',
    saving: '保存しています…',
    saved: '保存しました。変えた項目だけを書き戻しました。',
    nothing: '変えた項目がありません。',
    otherTool: 'ほかのツール（カンマ区切り）',
    tagsHeading: 'タグ',
    tagAdd: '追加',
    tagRemove: (tag) => `${tag} を外す`,
    tagPlaceholder: '新しいタグ',
    tagsNote: 'タグはこのアプリの中だけに保存され、定義ファイルには書きません。',
    pathLabel: 'ファイル',
    back: '一覧へ戻る',
    markdownTools: 'Markdown の定義のツールは、ファイルの中で直してください。',
  },
  spend: {
    heading: 'エージェントごとの費用',
    intro: '費用の多い順です。ドルは API の料金で数えた額で、定額プランの請求額とは違います。名前を押すと、「エージェント」でその定義を開けます。',
    period: '期間',
    days: (count) => `${count} 日`,
    dollars: 'ドル',
    credits: 'クレジット',
    turns: '応答の回数',
    perTurn: '1 回あたり',
    share: '割合',
    tokens: 'トークン',
    parts: '内訳',
    uses: '使いみち',
    use: {
      dashboard: 'チャット',
      subagent: 'サブエージェント',
      cron: '定期実行',
      heartbeat: '定期の見回り',
      monitor: '監視役の自動の一言',
      webhook: 'Webhook からの応答',
      workflow: 'ワークフローの手順',
      'bg:consolidation': '記憶の整理',
      'bg:chat_title': 'チャットの題名付け',
      'bg:chat_nav': 'チャットの目次作り',
      'bg:session_summary': 'セッションの要約',
      'bg:suggestions': '次の一言の提案',
      'bg:tips': 'ヒント',
      'bg:contradiction_check': '記憶の食い違いの確認',
    },
    unnamed: 'Kiro Crew の裏の仕事（名前なし）',
    unknown: '名前の記録なし',
    notListed: '一覧に無い名前です（消したものか、Kiro Crew の内部のもの）',
    noAmount: '–',
    about: (amount) => `約 ${amount}`,
    inCredits: (amount) => `${amount} クレジット`,
    both: (dollars, credits) => `${dollars} と ${credits}`,
    times: (count) => `${count} 回`,
    recorded: (written, worked) => `記録された額 ${written}、見積もり ${worked}`,
    estimatedNote: (amount) => `「約」の付いた額は、一部が見積もりです（見積もりの合計 ${amount}）。`,
    estimateHow: '見積もりのしかた',
    estimateWhy: 'Kiro Crew は、前の会話を読み直した最初の応答の額を 0 と書くことがあります。続きから動いたとき、再起動のあと、サブエージェントが前の会話を使い回したときです。その分を、同じモデル・同じ使いみちの記録と、トークンの数から計算しました。',
    unpricedNote: (count) => `額の記録が無く、見積もりもできない応答が ${count} 回あります。回数には数え、額には入れていません。`,
    creditsNote: 'クレジットで数えるモデルの分は、ドルに足さず、別の欄に出します。',
    shareDollars: 'ドルの割合',
    tableLabel: '費用の表（横にスクロールできます）',
    partsOf: (name) => `（${name}）`,
    elsewhere: (amount) => `ほかに ${amount} あります。どのプロジェクトの分か、記録からは分かりません。`,
    empty: 'この期間の費用の記録はありません。',
    emptyInProject: 'このプロジェクトには、この期間の費用の記録がありません。',
    emptyLonger: '期間を長くすると出るかもしれません。',
    emptyClear: (button) => `「${button}」を押すと、この機械の全部が見えます。`,
    never: '費用の記録がまだありません。Kiro Crew でエージェントが応答すると、ここに出ます。',
    unreadable: '費用の記録のフォルダ（~/.kiro/crew/usage/tokens/）を読めませんでした。下の「読めなかった記録」に理由があります。フォルダを読めるようにしてから「読み直す」を押してください。',
    source: 'Kiro Crew が応答のたびに書く使用量の記録（~/.kiro/crew/usage/tokens/）を足したものです。会話の中身は入っていません。',
    problems: '読めなかった記録',
  },
  kit: {
    heading: 'キットの 11 エージェント',
    intro: '導入先は ~/.kiro/agents/ です。書くファイルと中身を先に見せます。押すまでは何も書きません。',
    crewNote: 'ahk-crew が話し相手です。ほかの 10 役と Kiro Crew 自身のエージェントに、名前を指して仕事を渡します。',
    crewRowNote: '導入すると、Kiro Crew が自分の起動の設定を 2 つ足します。これは変更とは数えません。',
    missing: '未導入',
    unfinished: '作りかけ（中身が空）',
    installed: '導入済み',
    changed: '導入済み（中身が変わっている）',
    changedWhy: '「中身が変わっている」は、このアプリのキットと違うという意味です。あなたが変えたか、アプリの更新でキットが新しくなったかのどちらかです。今のキットに揃えるには、選んで「上書きする」にチェックし、導入します。元のファイルは退避します。',
    select: '選ぶ',
    selectMissing: '未導入のものを全部選ぶ',
    selectToInstall: '未導入と作りかけを全部選ぶ',
    unfinishedHint: '選んで導入すると、中身が入ります',
    overwrite: '上書きする',
    preview: '書くファイル',
    previewEmpty: 'エージェントを選ぶと、書く内容が出ます。',
    exists: 'すでにあります',
    willWrite: '新しく書きます',
    willFill: '作りかけ（中身が空）です。中身を入れます',
    willSkip: '上書きにチェックが無いので、飛ばします',
    install: '導入',
    installing: '書いています…',
    done: '終わりました。',
    written: '書いたもの',
    skipped: '飛ばしたもの',
    nothingChosen: '導入するものを選んでください。',
    picked: (count) => `選択中: ${count} 件`,
    skipping: (count) => `うち ${count} 件は飛ばします`,
    seeFiles: '書くファイルを見る',
    messages: '導入の知らせ',
    afterInstall: 'Kiro Crew の Customize → Custom agents に出ます。まとめ役と話すには、新しいチャットでエージェントに ahk-crew を選んでください。',
    failed: '書けなかったもの',
    twin: (file) => `~/.kiro/agents/ に、同じ名前に答えるファイルがもう 1 つあります（${file}）。1 つにしてから、もう一度導入してください。`,
    hintUnfinished: '「作りかけ」と出たものは、選んでもう一度導入すると中身が入ります。',
    hintChanged: '「中身が変わっている」と出たものは、「上書きする」にチェックを入れて導入してください。',
  },
  live: {
    heading: 'いま動いているもの',
    intro: (seconds) => `チャットと、そこから呼ばれたサブエージェントです。左が呼んだ側、右が呼ばれた側です。${seconds} 秒ごとに読み直します。`,
    empty: '記録がまだありません。Kiro Crew でチャットを始めると、ここに出ます。',
    emptyRecent: '直近に動いたものはありません。',
    emptyRecentAction: 'すべてを見る',
    showLabel: '図に出すもの',
    showRecent: '直近',
    showAll: 'すべて',
    recentHint: (minutes) => `動作中のものと、直近 ${minutes} 分に動いたものを出しています。`,
    allHint: (limit) => `動作中のものを先に、新しい順に ${limit} 件まで出しています。`,
    hidden: (count) => `ほか ${count} 件は出していません。`,
    countsLabel: '全体の数',
    frameLabel: '図（はみ出す分はスクロールできます）',
    legend: '凡例',
    legendChat: '角丸の四角: チャット',
    legendSub: '両端が丸い形: サブエージェント',
    legendEdge: '線: 左から右への呼び出し',
    reduced: '「動きを減らす」設定のため、動きは止めて印と色だけで示しています。',
    detail: '選んだもの',
    openAgent: '定義を開く',
    openAgentOf: (name) => `（${name}）`,
    pickNode: '図の中のものを選ぶと、ここに詳しく出ます。',
    kind: '種類',
    agent: 'エージェント',
    state: '状態',
    started: '始まり',
    updated: '最後の更新',
    task: '最後の指示',
    sessions: '動いているセッション',
    project: 'フォルダ',
    tableLabel: '図と同じ内容の表',
    edgesLabel: '呼び出しの一覧',
    from: '呼んだ側',
    to: '呼ばれた側',
    at: '時刻',
    updatedAt: (when) => `最終更新 ${when}`,
    select: (label) => `${label} を選ぶ`,
  },
  failedWith: (detail) => `できませんでした（${detail}）`,
  errors: {
    conflict: 'ファイルが変わっていました。読み直したので、もう一度編集してください。',
    person_only: 'これは、この画面を開いている本人だけができます。',
    not_found: '見つかりませんでした。',
    bad_request: '受け付けられない内容でした。入力を確かめてください。',
    edit_in_file: 'このファイルの書き方は、この画面では書き換えられません。ファイルを直接編集してください。',
    kiro_home_moved: 'この Kiro Crew は、エージェントを別のフォルダに置いています（KIRO_HOME）。この版は、移した先には保存も導入もできません。何も書いていません。',
    server_error: 'バックエンドで問題が起きました。もう一度試してください。',
    not_from_gateway: 'Kiro Crew を通していない呼び出しは受け付けません。',
    file_error: 'ファイルを読み書きできませんでした。',
    too_large: '送る内容が大きすぎます。',
    network: '通信に失敗しました。もう一度試してください。',
    not_approved: 'このアプリの許可がまだ承認されていません。Kiro Crew のこのアプリの詳細ページで承認してから、もう一度試してください。',
    owner_only: 'これは、この Kiro Crew の持ち主だけができます。',
    name_taken: '同じ名前のエージェントがすでにあります。',
    name_bound: '同じ名前を使っている Bot があるので、作れません。',
    ambiguous_template_name: '同じ名前の定義が 2 つ以上あるので、どれを直すか決められません。1 つにしてから、もう一度試してください。',
    template_read_only: 'この定義は Kiro Crew かパッケージが管理しているので、書き換えられません。',
    agent_changed: 'ファイルが変わっていました。読み直してから、もう一度試してください。',
    saved_differently: 'Kiro Crew は保存したと答えましたが、ファイルは頼んだとおりの中身になっていません。いまの中身を読み直して出しました。違っていたら、もう一度編集するか、ファイルを直接直してください。',
    kit_saved_elsewhere: 'Kiro Crew は保存したと答えましたが、このファイルはキットの中身になっていません。同じ名前の別のファイルに書かれたかもしれません。~/.kiro/agents/ を確かめてください。',
    control_plane_not_declarable: 'Kiro Crew がこの機械で自分のサーバー（kirocrew-core、kirocrew-cron）の起動の仕方を見つけられず、保存できませんでした。もう一度導入しても同じ結果になります。チャットのログ画面に理由が出ます。',
  },
}

const EN: Words = {
  locale: 'en-US',
  title: 'Agent Harness Kit',
  subtitle: 'See the agents on this machine, install the kit, and follow what is running now in a live picture',
  request: { label: 'Send a request or bug report on GitHub', newWindow: '(opens in a new window)' },
  factoryBar: 'The factory works on the repository in its own settings, whichever project is chosen.',
  tabs: {
    live: 'Now',
    factory: 'Factory',
    agents: 'Agents',
    spend: 'Spend',
    kit: 'Kit',
  },
  tabWaiting: 'waiting for you',
  tabsLabel: 'Views',
  project: {
    none: 'No project chosen (showing everything on this machine)',
    pick: 'Choose a project',
    clear: 'Clear the filter',
    typed: 'Project folder (absolute path)',
    open: 'Open',
  },
  settings: {
    dormantDays: 'Days until dormant',
    save: 'Save',
    saved: 'Saved.',
    hint: 'An agent that has not run for longer than this many days is marked dormant.',
  },
  loading: 'Loading…',
  reload: 'Read again',
  state: {
    running: 'Running',
    idle: 'Idle',
    dormant: 'Dormant',
    undefined: 'No definition',
    done: 'Done',
  },
  origin: {
    builtin: 'Kiro Crew built-in',
    machine: 'This machine',
    project: 'Project',
    kit: 'Kit',
    none: 'No definition',
  },
  kind: {
    chat: 'Chat',
    subagent: 'Subagent',
    cron: 'Scheduled job',
    other: 'Other',
  },
  list: {
    heading: 'Agents',
    empty: 'No agent definitions and no records were found.',
    emptyInProject: 'No agent has run in this project yet.',
    filterOrigin: 'Filter by origin',
    filterTag: 'Filter by tag',
    all: 'All',
    name: 'Name',
    origin: 'Origin',
    model: 'Model',
    lastActive: 'Last active',
    runs: 'Runs',
    status: 'Status',
    tags: 'Tags',
    never: 'Never',
    pickOne: 'Choose a row to see what the agent can do and to edit it.',
    problems: 'Definition files that could not be read',
    ledgerNote: 'This app notes runs in its own data folder every 10 minutes, because Kiro Crew removes a finished subagent’s record after about an hour. It keeps only the agent name, the time, the run ID, the parent session and the folder.',
  },
  detail: {
    heading: 'Capabilities',
    description: 'Description',
    model: 'Model',
    tools: 'Tools',
    mcp: 'MCP servers',
    skills: 'Skills',
    prompt: 'Prompt',
    none: 'None',
    readonly: 'This definition is Kiro Crew’s own, and Kiro Crew writes it itself. It is read-only here.',
    undefined: 'There is no definition file. Only the name remains in the records.',
    edit: 'Edit',
    cancel: 'Cancel',
    save: 'Save',
    saving: 'Saving…',
    saved: 'Saved. Only the fields you changed were written back.',
    nothing: 'Nothing was changed.',
    otherTool: 'Other tools (comma-separated)',
    tagsHeading: 'Tags',
    tagAdd: 'Add',
    tagRemove: (tag) => `Remove ${tag}`,
    tagPlaceholder: 'New tag',
    tagsNote: 'Tags are kept inside this app only; they are never written to the definition file.',
    pathLabel: 'File',
    back: 'Back to the list',
    markdownTools: 'For a Markdown definition, change the tools in the file itself.',
  },
  spend: {
    heading: 'Spend by agent',
    intro: 'The most expensive first. Dollars are counted at API prices, not what a flat-rate plan charges you. Press a name to open its definition under Agents.',
    period: 'Period',
    days: (count) => `${count} days`,
    dollars: 'Dollars',
    credits: 'Credits',
    turns: 'Answers',
    perTurn: 'Per answer',
    share: 'Share',
    tokens: 'Tokens',
    parts: 'Breakdown',
    uses: 'Used for',
    use: {
      dashboard: 'Chats',
      subagent: 'Subagent runs',
      cron: 'Scheduled jobs',
      heartbeat: 'Heartbeat tasks',
      monitor: 'Monitor nudges',
      webhook: 'Webhook turns',
      workflow: 'Workflow steps',
      'bg:consolidation': 'Tidying memory',
      'bg:chat_title': 'Naming chats',
      'bg:chat_nav': 'Chat outlines',
      'bg:session_summary': 'Session summaries',
      'bg:suggestions': 'Suggested replies',
      'bg:tips': 'Tips',
      'bg:contradiction_check': 'Checking memory for contradictions',
    },
    unnamed: 'Kiro Crew’s own background work (no name)',
    unknown: 'No name recorded',
    notListed: 'Not in the list: removed, or internal to Kiro Crew',
    noAmount: '–',
    about: (amount) => `about ${amount}`,
    inCredits: (amount) => `${amount} credits`,
    both: (dollars, credits) => `${dollars} and ${credits}`,
    times: (count) => (count === 1 ? '1 answer' : `${count} answers`),
    recorded: (written, worked) => `Recorded ${written}, estimated ${worked}`,
    estimatedNote: (amount) => `An amount marked “about” is partly an estimate (${amount} of estimates in all).`,
    estimateHow: 'How the estimate is made',
    estimateWhy: 'Kiro Crew may write 0 for the first answer on a conversation it loads again: a run picked up, the first answer after a restart, a subagent that reuses an earlier conversation. That answer is worked out from its tokens, at the rate recorded for the same model and the same kind of use.',
    unpricedNote: (count) => `Answers with no recorded amount and no way to estimate one: ${count}. They count as answers, but the amounts leave them out.`,
    creditsNote: 'Models billed in credits have their own column and are never added to the dollars.',
    shareDollars: 'Share of dollars',
    tableLabel: 'Spend table (scrolls sideways)',
    partsOf: (name) => ` (${name})`,
    elsewhere: (amount) => `There is ${amount} more that the records do not tie to any project.`,
    empty: 'No spend was recorded in this period.',
    emptyInProject: 'No spend was recorded for this project in this period.',
    emptyLonger: 'A longer period may show some.',
    emptyClear: (button) => `Press “${button}” to see everything on this machine.`,
    never: 'No spend has been recorded yet. It appears here once an agent answers in Kiro Crew.',
    unreadable: 'The folder of the spend records (~/.kiro/crew/usage/tokens/) could not be read. The reason is under “Records that could not be read” below. Once the folder can be read, press Read again.',
    source: 'Added up from the usage records Kiro Crew writes after every answer (~/.kiro/crew/usage/tokens/). They hold no chat text.',
    problems: 'Records that could not be read',
  },
  kit: {
    heading: 'The kit’s 11 agents',
    intro: 'The kit is installed into ~/.kiro/agents/. The files and their contents are shown first. Nothing is written until you press Install.',
    crewNote: 'ahk-crew is the one to talk to: it hands work to the other ten and to Kiro Crew’s own agents by name.',
    crewRowNote: 'When it is installed, Kiro Crew adds two launch settings of its own. They do not count as a change.',
    missing: 'Not installed',
    unfinished: 'Unfinished (still empty)',
    installed: 'Installed',
    changed: 'Installed (contents changed)',
    changedWhy: '"Contents changed" means that the file differs from the kit in this version of the app: you changed it, or an update brought a newer kit. To bring it in line, select it, tick Overwrite and install. The old file is backed up first.',
    select: 'Select',
    selectMissing: 'Select everything not installed',
    selectToInstall: 'Select everything not installed or unfinished',
    unfinishedHint: 'Select it and install to fill it in',
    overwrite: 'Overwrite',
    preview: 'Files to write',
    previewEmpty: 'Select agents to see what would be written.',
    exists: 'Already exists',
    willWrite: 'Will be written as a new file',
    willFill: 'Unfinished (still empty): will be filled in',
    willSkip: 'Will be skipped, because Overwrite is not ticked',
    install: 'Install',
    installing: 'Writing…',
    done: 'Finished.',
    written: 'Written',
    skipped: 'Skipped',
    nothingChosen: 'Choose what to install.',
    picked: (count) => `${count} selected`,
    skipping: (count) => `${count} will be skipped`,
    seeFiles: 'See the files to write',
    messages: 'Install messages',
    afterInstall: 'They appear in Kiro Crew under Customize → Custom agents. To talk to the coordinator, start a new chat and pick ahk-crew as its agent.',
    failed: 'Not written',
    twin: (file) => `Another file in ~/.kiro/agents/ answers to this name (${file}). Keep one, then install again.`,
    hintUnfinished: 'For one that shows as unfinished, select it and install again to fill it in.',
    hintChanged: 'For one that shows as changed, tick Overwrite and install.',
  },
  live: {
    heading: 'Running now',
    intro: (seconds) => `Chats and the subagents they started: the caller on the left, the called on the right. Read again every ${seconds} seconds.`,
    empty: 'There are no records yet. Start a chat in Kiro Crew and it appears here.',
    emptyRecent: 'Nothing has been active recently.',
    emptyRecentAction: 'Show all',
    showLabel: 'What the picture shows',
    showRecent: 'Recent',
    showAll: 'All',
    recentHint: (minutes) => `Showing what is running and what was active in the last ${minutes} minutes.`,
    allHint: (limit) => `Showing up to ${limit}: running first, then the most recent.`,
    hidden: (count) => `${count} more not shown.`,
    countsLabel: 'Totals',
    frameLabel: 'Picture (scroll to see what does not fit)',
    legend: 'Legend',
    legendChat: 'Rounded rectangle: chat',
    legendSub: 'Pill: subagent',
    legendEdge: 'Line: a call, from left to right',
    reduced: 'Motion is off because of your reduced-motion setting; marks and colour tell the state.',
    detail: 'Selected',
    openAgent: 'Open definition',
    openAgentOf: (name) => ` (${name})`,
    pickNode: 'Choose something in the picture to see it here.',
    kind: 'Kind',
    agent: 'Agent',
    state: 'State',
    started: 'Started',
    updated: 'Last update',
    task: 'Last instruction',
    sessions: 'Running sessions',
    project: 'Folder',
    tableLabel: 'The picture as a table',
    edgesLabel: 'Calls',
    from: 'Caller',
    to: 'Called',
    at: 'Time',
    updatedAt: (when) => `Updated ${when}`,
    select: (label) => `Select ${label}`,
  },
  failedWith: (detail) => `That did not work (${detail})`,
  errors: {
    conflict: 'The file had changed. It was read again; please make your edit once more.',
    person_only: 'Only the person who has this page open can do this.',
    not_found: 'Not found.',
    bad_request: 'That was not accepted. Please check what you entered.',
    edit_in_file: 'This file is written in a way this page cannot change. Please edit the file itself.',
    kiro_home_moved: 'This Kiro Crew keeps its agents in another folder (KIRO_HOME). This version cannot save or install there. Nothing was written.',
    server_error: 'Something went wrong in the backend. Please try again.',
    not_from_gateway: 'Calls that do not come through Kiro Crew are not accepted.',
    file_error: 'The file could not be read or written.',
    too_large: 'That is too large to send.',
    network: 'The connection failed. Please try again.',
    not_approved: "This app's permissions are not approved yet. Approve them on this app's page in Kiro Crew, then try again.",
    owner_only: 'Only the owner of this Kiro Crew can do this.',
    name_taken: 'An agent with this name is already there.',
    name_bound: 'A Bot already uses this name, so the agent cannot be made.',
    ambiguous_template_name: 'Two or more definitions have this name, so it is not clear which one to change. Keep one, then try again.',
    template_read_only: 'Kiro Crew or a package manages this definition, so it cannot be changed.',
    agent_changed: 'The file had changed. Read it again, then try once more.',
    saved_differently: 'Kiro Crew answered that it saved, but the file does not hold what was asked. It has been read again and is shown here. If it is not what you want, edit it once more or edit the file itself.',
    kit_saved_elsewhere: 'Kiro Crew answered that it saved, but this file does not hold what the kit defines. Another file of the same name may have been written. Check ~/.kiro/agents/.',
    control_plane_not_declarable: 'Kiro Crew could not find how to start its own servers (kirocrew-core, kirocrew-cron) on this machine, so the agent was not saved. Installing again would end the same way. The Logs panel in a chat shows why.',
  },
}

export const TABLES: Record<Language, Words> = { ja: JA, en: EN }

/** Japanese for a tag that starts with `ja`; English for everything else, an unknown tag included. */
export function languageOf(tag: string): Language {
  return tag.trim().toLowerCase().startsWith('ja') ? 'ja' : 'en'
}

/** The table for the language the page is shown in now. Outside a component; inside one, use `useWords()`. */
export function currentWords(): Words {
  return TABLES[languageOf(localeTag())]
}

/** The table for the dashboard's language; the caller is drawn again when the person switches it. */
export function useWords(): Words {
  useLanguageChange()
  return currentWords()
}

function inLocale(date: Date, words: Words, options: Intl.DateTimeFormatOptions, timeOnly = false): string {
  const format = (tag: string) => (timeOnly ? date.toLocaleTimeString(tag, options) : date.toLocaleString(tag, options))
  try {
    return format(localeTag() || words.locale) // en-GB keeps its own order of day and month
  } catch {
    return format(words.locale) // a tag the browser does not know
  }
}

/** A time from the backend (ISO 8601, UTC) in the person's own zone and language. */
export function when(iso: string | null | undefined, words: Words): string {
  if (!iso) return words.list.never
  const date = new Date(iso)
  if (Number.isNaN(date.getTime())) return iso
  return hostDateTime(date) ?? inLocale(date, words, { month: 'numeric', day: 'numeric', hour: '2-digit', minute: '2-digit' })
}

function number(value: number, words: Words, options: Intl.NumberFormatOptions): string {
  try {
    return new Intl.NumberFormat(localeTag() || words.locale, options).format(value)
  } catch {
    return new Intl.NumberFormat(words.locale, options).format(value) // a tag the browser does not know
  }
}

/** US dollars to the cent; an amount under a cent is said as that, not as nothing. */
export function dollars(value: number, words: Words): string {
  const say = (amount: number) => number(amount, words, { style: 'currency', currency: 'USD', currencyDisplay: 'narrowSymbol' })
  return value > 0 && value < 0.01 ? `< ${say(0.01)}` : say(value)
}

export function credits(value: number, words: Words): string {
  const say = (amount: number) => number(amount, words, { minimumFractionDigits: 2, maximumFractionDigits: 2 })
  return value > 0 && value < 0.01 ? `< ${say(0.01)}` : say(value)
}

export function percent(value: number, words: Words): string {
  const say = (amount: number) => number(amount, words, { style: 'percent', maximumFractionDigits: 0 })
  return value > 0 && value < 0.01 ? `< ${say(0.01)}` : say(value)
}

/** A large count in short, to three significant digits: 10.2M, or 1020万 in Japanese. */
export function compact(value: number, words: Words): string {
  return number(value, words, { notation: 'compact', maximumSignificantDigits: 3 })
}

/** The time of day to the second, for "updated at": the picture is read again every two seconds. */
export function clock(iso: string | null | undefined, words: Words): string {
  if (!iso) return ''
  const date = new Date(iso)
  if (Number.isNaN(date.getTime())) return iso
  return inLocale(date, words, { hour: '2-digit', minute: '2-digit', second: '2-digit' }, true)
}
