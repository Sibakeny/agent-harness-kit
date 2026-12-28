# agent-harness-kit

[English](README.md) | **日本語**

Agent Harness Kit は、開発チーム役のエージェント 11 個をまとめて入れられ、手元のエージェントの動きが見える Kiro Crew のアプリです。今動いている物と費用が分かり、各エージェントにできる事を読んで変えられます。依頼を PR のマージまで進める試験中の「工場」(別のプログラム) もありますが、このアプリ自身のリポジトリの外では、まだ実際に使われていません。

## できる事

画面は日本語と英語で、ダッシュボードの言語に従います。画面の上のリンクから、GitHub の[要望と不具合の報告](docs/app.md#requests-and-bug-reports) (英語) のフォームを開けます。工場が GitHub に書く文と、役が書く PR の文は既定で日本語です。設定で英語にできます。

画像のデータは架空で、画面は英語です。

### ライブの図 (Live graph)

<picture>
  <source media="(prefers-color-scheme: dark)" srcset="assets/screenshots/live-dark.png">
  <img alt="ライブの図: 左にチャット、右にそこから始まったサブエージェント、横に選んだ物の説明" src="assets/screenshots/live-light.png">
</picture>

チャット、定期実行、サブエージェントが 1 つずつカードになり、始めた側から始まった側へ線が延びます。「直近 (Recent)」は動作中の物と直近 1 時間に変わった物を、「すべて (All)」はもっと前の物まで出します。変化は 3 秒以内に画面に出ます ([図の読み方](docs/app.md#the-live-graph) (英語))。

### エージェント (Agents)

<picture>
  <source media="(prefers-color-scheme: dark)" srcset="assets/screenshots/agents-dark.png">
  <img alt="エージェントの一覧 (状態、出どころ、最後に動いた時刻) と、選んだ物にできる事" src="assets/screenshots/agents-light.png">
</picture>

この機械と、選んだプロジェクトにあるエージェントの定義が全部並び、出どころと最後に動いた時刻が分かります。30 日動いていないエージェントは「休眠」とみなし、この日数は変えられます。アプリを入れる前の実行は[数えられません](docs/app.md#the-run-ledger) (英語)。

### 読む、変える (Read and edit)

<picture>
  <source media="(prefers-color-scheme: dark)" srcset="assets/screenshots/edit-dark.png">
  <img alt="エージェントの説明、モデル、プロンプト、ツールを変える画面" src="assets/screenshots/edit-light.png">
</picture>

エージェントの説明、モデル、プロンプト、ツールを変えられます。アプリは保存の前にファイルを検査し、元のファイルの写しを残します。Kiro Crew 自身のエージェントと[ほかのいくつか](docs/app.md#reading-and-editing-an-agent) (英語) は、ここでは読むだけです。

### 費用 (Spend)

<picture>
  <source media="(prefers-color-scheme: dark)" srcset="assets/screenshots/spend-dark.png">
  <img alt="30 日間のエージェントごとの費用。高い順" src="assets/screenshots/spend-light.png">
</picture>

エージェントごとの費用が、7 日、30 日、90 日の期間で、モデル別と使いみち別に分かります。ドルは API の料金で数えた目安で、定額プランの請求額ではありません。「約 (about)」の付いた額は、[一部が見積もり](docs/app.md#spend) (英語) です。

### キット (Kit)

<picture>
  <source media="(prefers-color-scheme: dark)" srcset="assets/screenshots/kit-dark.png">
  <img alt="キットのエージェントの一覧。選ぶ欄と導入の状態が付く" src="assets/screenshots/kit-light.png">
</picture>

キットのエージェントは 11 個です。まとめ役 1 つと、プロダクトやデザインからテスト、デプロイまでの [10 の役](docs/app.md#the-kit) (英語) で、前もって承認されたツールを持つ物はありません。書くファイルは書く前に全部見え、すでにあるファイルは、チェックを入れた時だけ上書きします。

<picture>
  <source media="(prefers-color-scheme: dark)" srcset="assets/screenshots/install-dark.png">
  <img alt="導入で書くファイルの一覧。導入ボタンの前に全部見える" src="assets/screenshots/install-light.png">
</picture>

まとめ役は `ahk-crew` です。新しいチャットのエージェント選択で選んで、してほしい事を伝えると、10 の役と Kiro Crew 自身のエージェントに仕事を渡し、返ってきた物を確かめます。[キットの中で最も多くの事ができるエージェント](docs/app.md#the-coordinator) (英語) で、シェル、ファイルの書き込み、ウェブ、Kiro Crew の core と cron のツールを持っています。

### 工場 (Factory)

<picture>
  <source media="(prefers-color-scheme: dark)" srcset="assets/screenshots/factory-dark.png">
  <img alt="工場の依頼の一覧: 状態、次に要る事、PR、費用" src="assets/screenshots/factory-light.png">
</picture>

「工場」の画面では、依頼ごとの状態、計画、PR、費用と、あなたを待っている物が分かります。依頼を出す、承認する、再開する、取り消すのも、ここでできます。実際に作業を進めるには、[あなたが起動するプログラム](#工場を動かす-run-the-factory)が要ります。

工場には QA モードもあります。write 以上の権限を持つ人が PR を開いた時、保守者が PR にラベル `factory:qa` を付けた時、リリースの tag が付いた時に、キットの 5 役がその commit を検分します (`max_parallel_runs` が許す時は並んで、既定の 1 なら 1 役ずつ順に)。プロジェクトの検査を走らせ、リポジトリの `.factory/qa.md` に書かれたとおりに画面を操作し、安全とリリースの備えを読んで、`READY` か `NOT-READY` を出します。

QA は PR の code を checkout して、あなたの機械であなたの権限で動かします (build、検査、製品、ブラウザ)。作者が write 以上の権限を持つ PR では自動で、それ以外の PR では保守者が `factory:qa` を付けた後だけです。結果は PR へのコメントとラベル、または tag の commit へのコメントと、QA のページの報告です。QA は code を変えず、マージもしません ([くわしく](docs/running-the-factory.md#qa-mode) (英語))。

## 導入

Kiro Crew 0.16.1 以上が要ります。

1. アプリを入れます。手元の clone から入れる時は、アドレスの代わりにそのフォルダを書きます。

   ```bash
   kirocrew app install https://github.com/Sibakeny/agent-harness-kit
   ```

2. ダッシュボードで有効にします。「ライブラリ (Library)」のページで、アプリの ⋯ メニューから「詳細 (Details)」を開き、「有効にする (Enable)」を押します。Kiro Crew が、アプリにできる事を見せて、信頼するかを聞くので、信頼すると答えます。信頼するのはこのアプリ 1 つだけで、それで有効になります。

3. ダッシュボードの横の欄で「Agent Harness Kit」を開きます。

すでに信頼したアプリなら、`kirocrew app enable agent-harness-kit` でも同じ事ができます。信頼する前は `app_execution_denied` で断られます。

### 工場を動かさなくても増える物

- **あなたのフォルダにエージェント 10 個。** キットの 10 の役の写しで、`ahk-factory-developer` のような名前で出ます。置き場は `~/.kiro/agents/` で、1 個ごとに `.template` ファイルが 1 つ付きます。使うのは工場だけで、それもあなたが[使わせた時](#工場の役だけを聞かれずに始める-start-roles-without-being-asked)だけです。アプリを無効にするか消すと、無くなります。
- **工場のための権限 3 つ:** `=/api/spawn`、`=/api/approvals`、`/api/approvals/*/approve`。これらが無い版から更新した時は、アプリの「詳細」のページであなたが承認するまで、オフのままです ([それぞれの使いみち](docs/app.md#what-enabling-the-app-adds) (英語))。
- **エージェントに閉じたフォルダ 2 つ:** アプリのフォルダの中の `data/factory/record/` と `data/factory/starts/`。この 2 つも、`data` と `data/factory` も、リンクにしないでください。リンクにすると、Kiro Crew はどのエージェントも一切起動しなくなります。

### 更新の後

設定、タグ、バックアップ、キットのエージェントは、そのまま残ります。新しい版でキットも新しくなると、あなたが何も変えていなくても、「キット」の画面でそのエージェントに「中身が変わっている (contents changed)」と出ます。「上書きする (Overwrite)」にチェックを入れて導入すると、そろいます。動いている工場は、[始め直す](#動かし続ける-keep-it-running)必要があります。工場の「設定」の「1 時間の GitHub への書き込み数」がまだ 60 なら、unit を同時に進めるようになった今の既定の 120 にしてください。前の予算のままでよければ、60 のままでも構いません。

### 工場の記録を一度だけ移す (Move the factory's record, once)

前の版のアプリの工場を、この機械で動かした事がある人だけに要ります。前の版は、エージェントが書ける `data/factory/state.json` に記録を置いていました。今の置き場は、エージェントに閉じてある `data/factory/record/` です。移すまで、工場はそう知らせて、始まりません。次の順に進めます。

1. 役が 1 つも動いていない時に、[工場を止めます](#止める-stop-it)。更新より先に止めてください。新しい画面からは、前の版の工場に届かないからです。
2. アプリを更新します: `kirocrew app update agent-harness-kit`。更新が新しい権限を求める事があります。役の開始を依頼のページで許可したい時や、工場に[聞かずに役を始めさせたい時](#工場の役だけを聞かれずに始める-start-roles-without-being-asked)は、ここで承認します。「ライブラリ」のページでアプリの「詳細」を開き、「新しい権限を承認 (Approve new permissions)」を押します。
3. Kiro Crew を再起動します: `kirocrew restart`。前から動いていたエージェントは、再起動するまで、新しいフォルダにも書けます。
4. 記録を移します。エージェントのチャットからではなく端末で、次の行を全部まとめて打ちます。

   ```bash
   (
     cd ~/.kiro/crew/apps/agent-harness-kit/data/factory && mkdir -p -m 700 record starts || exit 1
     there=$(find record starts ! \( -type d \( -path record -o -path starts \) \) ! \( -type f \( -name .lock -o -name lease.lock \) \)) || exit 1
     if [ -n "$there" ]; then
       echo "Nothing was moved. This is there already:"; echo "$there"; exit 1
     fi
     if [ -z "$(find state.json -type f -links 1)" ]; then
       echo "Nothing was moved. There is no state.json here that is a file of its own."; exit 1
     fi
     mv state.json record/state.json && echo "The record was moved."
   )
   ```

5. 何かを始める前に、「工場」の画面を開いて、依頼を見ます。前に見た時のままのはずです。特に、承認した計画を確かめてください。このファイルは、今までエージェントが書けたからです。
6. 工場を[前と同じやり方](#動かし続ける-keep-it-running)か、[`--start-with app` 付き](#工場の役だけを聞かれずに始める-start-roles-without-being-asked)で始めます。
7. 「キット」の画面で、「上書きする」にチェックを入れて `ahk-crew` を導入し直します。古い `ahk-crew` は、記録を前の場所で探します。

手順 2 から手順 4 までの間、「工場」の画面は空です。何も失われていませんが、依頼が戻るまで、そこでは何も押さないでください。工場を止めた時にまだ待っていた操作は、引き継がれません。もう一度押してください。手順 4 で何も移らなかった時や、ここで工場を動かした事が無いのに移すよう言われた時は、[古い記録が移らない時](docs/running-the-factory.md#when-the-old-record-does-not-move) (英語) を見てください。

### アプリは手元でコードを動かす

このアプリにはバックエンドがあります。Kiro Crew があなたの機械で起動する Python のプログラムです。待ち受けるのは `127.0.0.1` だけで、ほかのプログラムは起動せず、導入の時に動くスクリプトもフックもありません。[工場](#工場を動かす-run-the-factory)はこれとは別です。工場は Kiro Crew のサンドボックスの外で動き、ほかのプログラムを起動します。

- **読む物**は、`~/.kiro/agents/` と選んだプロジェクトにあるエージェントの定義と、`~/.kiro/crew/` の下の Kiro Crew の記録です。記録で読むのは、セッションのファイルの 1 行目 (チャットの発言は読みません)、サブエージェントの状態、使用量のファイルです。
- **ボタンを押した時に書く先**は、`~/.kiro/agents/`、選んだプロジェクトの `.kiro/agents/`、アプリ自身のデータフォルダです。
- **自動で書く先**は、アプリ自身のデータフォルダだけです。書くのは、どのエージェントがいつ動いたかの一覧と、`--start-with app` で始めた工場のための控えです。
- **バックアップに鍵が残る事があります。** 編集の前に、アプリはファイルを丸ごと写して残します。MCP サーバーの設定にある鍵も、そのまま入ります。写しを読めるのはあなただけで、30 日で消えます。ただし、アプリを無効にした後と、データを残してアプリを消した後は、消えずに残ります。
- **答える相手はあなただけです。** エージェント、cron のジョブ、ほかのアプリが Kiro Crew を通してバックエンドに聞いても、断ります。Shared Crew では、あなたのダッシュボードに入っている仲間も、あなたと同じに数えます。それでも、ファイルを書けるエージェントは、アプリのデータフォルダのほとんどに書けます。
- **3 つの権限は、工場の外にも届きます。** `/api/approvals` と `/api/approvals/*/approve` で、画面は、どのチャット、エージェント、ジョブの問いでも、あなたの答えを待つ物を全部読めて、承認もできます。`/api/spawn` では、どのエージェントもあなたとして起動できます。抑えているのはこのアプリのコードだけです。画面はエージェントを起動せず、あなたがボタンを押して承認されるのは工場の役だけです。

全部の一覧は、[読み書きする物](docs/app.md#what-it-reads-and-writes) (英語) と[画面が呼べる物](docs/app.md#what-the-page-may-call) (英語) にあります。

## 工場を動かす (Run the factory)

工場は 2 つ目のプログラムで、あなたが自分で起動します。起動しない限り、ここから下の事は何も起きません。

1. あなたが、GitHub の issue にラベルを付けるか、画面から依頼を出します。
2. キットの役が計画を書き、工場はあなたが承認するまで待ちます。
3. 役が計画を PR 1 本ずつ作り、1 本ごとにテストとレビューをします。マージするのは工場です。
4. 最後の 1 本がマージされると、issue に報告が出ます。

失敗が続くと、依頼は「要注意 (Needs attention)」で止まり、あなたにできる事を示します ([全部の段階](docs/running-the-factory.md#what-happens) (英語))。

### 始める前に (Before you start it)

- **このアプリ自身のリポジトリの外では、まだ実際に使われていません。** まちがってマージされても困らないリポジトリで始めてください。
- **あなたに聞かずにマージします。** 計画を承認した後は、チェックが緑で、レビュー役が READY と言えば、PR は既定ブランチにマージされます。その間、人はだれも見ません。
- **あなたの権限で動きます。** 役は、あなたの機械で、あなたとして動きます。どの役もあなたのほかのファイルを読め、レビュー役 2 つを除く全部の役が変更もでき、シェルを持つ役はあなたの git のログインで push する事もできます（push を頼まれる役はありません。unit の branch を push するのは工場自身です）。指示では、勝手な事をしないよう伝えていますが、機械の上に、それを止める物は何もありません。[役にできる事](docs/running-the-factory.md#what-a-role-can-do-on-your-machine) (英語) と、それを制限する GitHub のルールセットを読んでください。
- **費用がかかります。** 依頼ごとに上限があり、変えなければ 20 米ドルです。工場が上限を見るのは役を始める前だけなので、最後の役の分で上限を超える事があります。クレジットで請求される分は数えません。
- **エージェントは issue の本文を読みます。** 本文はデータだと伝えてありますが、保証にはなりません。ラベルを付ける前に、隠れたコメントも含めて issue を読んでください。見えない文字に印が付くのは、依頼のページだけです。工場が書き戻す物は、計画も含めて、リポジトリと同じだけ公開されます。
- **工場が承認を求めるのは、計画の 1 回だけです。それとは別に、役が始まるたびに Kiro Crew が許可を求めます。** PR 1 本で画面の無い依頼でも、少なくとも 10 回です。依頼のページか「承認 (Approvals)」で毎回許可し、ダッシュボードのページは開いたままにしてください。1 つも開いていない時 (承認を Slack に送る設定なら別) と、2 時間だれも答えない時は断られます。すると依頼は、あなたが「再開 (Resume)」を押すまで「要注意」で待ちます。減らすには、[機械の全部に効く設定](#役の開始を聞かれない設定-let-the-roles-start-without-asking)か[工場の役だけの引数](#工場の役だけを聞かれずに始める-start-roles-without-being-asked)を使います。
- **シェルを持つ役は、聞かれずにシェルを使える必要があります。** ツールを使う前に聞くように Kiro Crew を設定していると、工場は、シェルを持つ最初の役の所で依頼を止め、そう知らせます。
- **QA は PR の code を動かします。** write 以上の権限を持つ人が PR を開いた時と、保守者が PR に `factory:qa` を付けた時に、QA の役はその commit を checkout して、build、検査、製品、ブラウザを、あなたの機械であなたの権限で動かします。それ以外の人の PR は、保守者がラベルを付けるまで何も動きません。付ける前に変更を読んでください。

### 要る物 (What it needs)

- macOS か Linux。Kiro Crew が動いていて、このアプリが入っていて有効な事。
- キットの全部。アプリの「キット」の画面から入れます。
- Kiro Crew のエージェントハーネスが Claude Code である事 (「設定」→「エージェントハーネス」、Settings → Agent Harness)。Kiro 自身のハーネスなら、最初の依頼の前に、工場の「設定」の「役ごとのモデル (Model per role)」に、`claude-opus-5.5` のような正式な名前を、どの役にも書きます。
- `python3` 3.12 以上、`git` 2.32 以上、`gh` 2.48 以上、`kirocrew`。どれも端末の `PATH` にある事。前の 3 つは、[python.org](https://www.python.org/downloads/)、[git-scm.com](https://git-scm.com/downloads)、[cli.github.com](https://cli.github.com) で手に入ります。`kirocrew` が無ければ、`~/.kiro/crew/kirocrew-bin` を `PATH` に足します。
- リポジトリに書ける人でログインした `gh` (`gh auth login`) と、パスワード無しで HTTPS で push できる `git` (`gh auth setup-git`)。
- PR で動くチェック。GitHub Actions のワークフローなどです。1 つも無いと、何もマージされません。
- チェックが緑になれば PR を受け付ける既定ブランチ。マージキューも、人のレビューを必須にする決まりも無い事。
- 工場の「設定」で、既定ブランチが `main` でなければ「既定ブランチ (Default branch)」を直し、リポジトリがマージコミットを許さなければ「マージの方式 (Merge method)」を `squash` にする事。

[それぞれの理由と、足りない時に起きる事](docs/running-the-factory.md#what-it-needs-in-detail) (英語)。

### 起動する (Start it)

エージェントのチャットからではなく、端末で打ちます。`owner/name` は、あなたのリポジトリに替えます。

```bash
cd ~/.kiro/crew/apps/agent-harness-kit/backend
python3 -m factory.resident --data ~/.kiro/crew/apps/agent-harness-kit/data --repo owner/name
```

`working on owner/name` と出て、その後は 1 分に 1 回見回ります。最初の回で、リポジトリに工場のラベルを作ります。動いているかどうかと警告は、メニューの「工場」の下の「工場の状態 (Factory status)」に出ます。

### 依頼、承認、取り消し (Ask, approve, cancel)

画面では「工場」を開きます。「依頼を作る (New request)」で依頼を出し、依頼のページの「計画を承認 (Approve the plan)」と「取り消し (Cancel the request)」を使います。GitHub では、これらはラベルです。書き込みの権限を持つ人が付けた時だけ効きます。issue 12 なら次のとおりで、要る行だけを打ってください。1 行目が依頼、2 行目が計画の承認、3 行目が取り消しです。

```bash
gh issue edit 12 --repo owner/name --add-label factory
gh issue edit 12 --repo owner/name --add-label factory:approved
gh issue edit 12 --repo owner/name --add-label factory:stop
```

承認は、計画があなたを待っていると issue のコメントに出てからにします。その前から付いていたラベルは数えません。コメントには計画の一部しか載らないので、先に依頼のページで計画を読んでください。

取り消しても、開いている PR とブランチはそのまま残り、動いている役は止まりません。その役は、ダッシュボードで止めます。くわしくは、[出し直す時と、内容を変えた時](docs/running-the-factory.md#asking-approving-and-cancelling) (英語) にあります。

### 動かし続ける (Keep it running)

macOS では、命令 1 つで、ログインのたびに launchd が工場を始め、落ちた時にも始め直すようになります。工場を始めている端末で、`owner/name` をあなたのリポジトリに替えて打ちます。

1. `cd ~/.kiro/crew/apps/agent-harness-kit/backend`
2. `python3 -m factory.autostart install --data ~/.kiro/crew/apps/agent-harness-kit/data --repo owner/name`。役をアプリを通して始めているなら、末尾に `--start-with app` を付けます。
3. `python3 -m factory.autostart status` が、動いているかを言います。ログは `data/factory/record/resident.log` です。

始め直すのは落ちた工場で、あなたが止めた工場ではありません。始まった時に Kiro Crew がまだ上がっていなければ (ログインの直後など)、工場は待ち、Kiro Crew が答えてから役を始めます。この job はその端末の `PATH` を持ちますが、トークンは持ちません。工場は `gh` のログインで動きます。[くわしい事と、Linux の systemd](docs/running-the-factory.md#keep-it-running) (英語)。アプリを更新した後は、工場を止めて、始め直してください。それまでは古い版が動きます。

### 役の開始を聞かれない設定 (Let the roles start without asking)

これは工場ではなく、Kiro Crew の設定です。この機械で Kiro Crew が動かす物の全部に効きます。チャット、ほかのアプリ、Slack から始まるサブエージェントも、聞かれずに始まります。

**危険。** 役は issue の本文を読み、シェルを持つ役もあります。これをオンにすると、だれも見ていないまま役が始まります。工場が計画ごとにあなたの承認を待つのは、変わりません。工場がこの設定を変える事はありません。エージェントにも変えさせず、自分で変えてください。

設定の名前は `hooks.auto_approve_subagent_spawn` です。初めはオフです。

1. 今の値を見て、書き留めます。

   ```bash
   kirocrew config get hooks.auto_approve_subagent_spawn
   ```

2. オンにします。手順 1 で `Unknown key` と出た時は、これは断られるので、[手で書き足します](docs/running-the-factory.md#the-setting-that-stops-the-asking) (英語)。

   ```bash
   kirocrew config set hooks.auto_approve_subagent_spawn true
   ```

3. ツールの承認の設定を見ます。これは別の設定です。

   ```bash
   kirocrew config get agent.approval_mode
   ```

   工場が、シェルを持つ最初の役より先に進めるのは、`auto` の時だけです。`auto` は Kiro Crew の初めの値で、エージェントが、シェルも含めて、聞かずにツールを使うという意味です。変えた時は、Kiro Crew を再起動します。

元に戻すには、書き留めた値を設定します。それが `Unknown key` か `False` だった時は、こう打ちます。

```bash
kirocrew config set hooks.auto_approve_subagent_spawn false
```

`agent.approval_mode` を変えた時は、それも戻して、Kiro Crew を再起動します。Kiro Crew 0.16.1 で確かめました。この設定をオンにして依頼を最後まで通した人は、まだいません。

### 工場の役だけを聞かれずに始める (Start roles without being asked)

このやり方は工場の役だけに効きます。[上の設定](#役の開始を聞かれない設定-let-the-roles-start-without-asking)のように、この機械の全部には効きません。工場は[アプリを通して役を始めます](docs/running-the-factory.md#starting-roles-through-the-app) (英語)。工場を `--start-with app` 付きで始めない限り、オフです。

- **役が始まる前にも、役がツールを使う前にも、だれにも聞きません。** シェルも同じです。工場が計画ごとに承認を待つのは、変わりません。
- **おかしくなった役が工場を動かし、あなたが気付かない事があります。** その役は、あなたの物ではない依頼や承認を作れます。すると工場は、役をさらに始め、その役が作った物をマージします。信頼できる役と issue だけで使ってください。
- **エージェントのツールに許可が要らない所でだけ動きます。** 聞く設定の機械では、役は 1 つも始まらず、依頼に理由が出ます。
- **役ごとの effort（考える深さ）が役に届くのは、このやり方だけです。** キットの既定 (アーキテクト、開発者、アーキテクチャレビュア、セキュリティの役とまとめ役は high、ほかは medium。まとめ役の値は人が自分で始める時の既定で、工場はまとめ役を始めません) と、工場の「設定」の「役ごとの effort」が、役を始めるたびに渡ります。コマンドで始めた工場では、どの役も Kiro Crew の設定の値で動き、状態のページにそう出ます。

このやり方で本物の役を動かしたのは、まだこのアプリ自身のリポジトリだけです。オンにするには、次の順に進めます。

1. 役が 1 つも動いていない時に、[工場を止めます](#止める-stop-it)。
2. アプリを更新します: `kirocrew app update agent-harness-kit`。ここで工場を動かした事があれば、[記録を移す](#工場の記録を一度だけ移す-move-the-factorys-record-once)必要があるかを見ます。
3. 「ライブラリ」のページでアプリの「詳細」を開きます。「新しい権限を承認」があれば、押します。承認しないと、Kiro Crew は役の開始を全部断ります。
4. 最後に引数を付けて、工場を始めます。

   ```bash
   cd ~/.kiro/crew/apps/agent-harness-kit/backend
   python3 -m factory.resident --data ~/.kiro/crew/apps/agent-harness-kit/data --repo owner/name --start-with app
   ```

元に戻すには、工場を止めて、`--start-with app` を付けずに始めます。

### 止める (Stop it)

**アプリを無効にしても、消しても、工場は止まりません。** 工場を始めたのは Kiro Crew ではないからです。マージも含めて、動き続けます。先に工場を止めてください。

- 端末: Ctrl-C。今の回を終えてから止まります。
- launchd: アプリの `backend` フォルダで `python3 -m factory.autostart uninstall`。job を外して、plist も消します。次のログインまで止めるだけなら、`launchctl bootout gui/$(id -u)/io.github.sibakeny.agent-harness-kit.factory`。
- systemd: `systemctl --user disable --now agent-harness-kit-factory`。

すでに始まった役は、Kiro Crew が動かしているので、動き続けます。工場が作った物は、[あなたが消すまで残ります](docs/running-the-factory.md#what-stays-after-you-stop-it) (英語)。

### 専用のトークン (A token of its own)

何も用意しなければ、工場は `gh` のログインを使い、あなたの全部の権限で動きます。GitHub での仕事を 1 つのリポジトリに限るには、fine-grained token を `AHK_FACTORY_GITHUB_TOKEN` に入れます。その時も、`gh` にはログインしたままにします。[要る権限と限界](docs/running-the-factory.md#a-token-of-its-own-in-detail) (英語) も読んでください。

## 開発

- 画面 (Page): `ui/src/`。React と `@kirocrew/app-sdk` は、動いているダッシュボードからもらいます。
- [作りの全体](docs/development.md#how-it-is-put-together) (英語): アプリの全部の部品と、その役目。ストアと画像の事も、同じ文書にあります。
- 日本語の文書: アプリが満たす事は [docs/spec.md](docs/spec.md)、工場の設計は [docs/factory.md](docs/factory.md)。
- 合否は 1 つの命令で分かります。

  ```bash
  bash scripts/check.sh
  ```

## ライセンス

MIT です。[LICENSE](LICENSE) を見てください。

10 の役は [AI-DLC](https://github.com/awslabs/aidlc-workflows) を元に直した物です。工場は、Kiro の[見本の手引き](https://github.com/kirodotdev-labs/sample-kiro-factory-manual)から考えを取り入れています。どちらも MIT-0 です。
