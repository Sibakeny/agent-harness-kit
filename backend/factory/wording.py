"""The sentences the factory writes on GitHub, in the language of its settings (`Settings.language`, Japanese by default).

Every text the resident process posts (the status comment of an issue, the final report, the head of a pull request's body, a QA
run's comment and report) and the descriptions of the labels it makes come from here, so that the two languages say the same
things. What finds a comment again (`ports.qa_comment_mark`, the status mark), the identifiers (`Run: ...`, the states, the labels,
the stage ids) and the verdict words (`READY`, `NOT-READY`) are the same in both. A sentence with blanks is a `str.format` template:
`of(language)` gives the whole table, `text(language, key, **names)` one sentence filled in.

The roles are told which language to write in by the last line of their task (`briefs.LANGUAGE_LINE`), not from here.
"""
from __future__ import annotations

from typing import Any

from .model import LANGUAGES, QA_STAGE_NAMES

EN: dict[str, Any] = {
    # The two lines every text of the factory on GitHub starts with.
    "origin": "Written by the Agent Harness Kit software factory.\nRun: {run}\n\n",
    "request_line": "Request: {request}",
    # The status comment of an issue: the one sentence of its state, then the lines of what needs a person.
    "now": {
        "received": "The factory has the request.",
        "intake": "The factory is turning the request into requirements.",
        "planning": "The factory is designing the change and splitting it into pull requests.",
        "plan_check": "Two reviewers are reading the plan.",
        "awaiting_approval": "The plan is ready and waits for a person: read it below, then set the label `{approve}` or approve it on the factory's page. "
        "Nothing is built before that.",
        "done": "Every pull request is merged.",
        "needs_attention": "The factory stopped and waits for a person.",
        "cancelled": "The request was cancelled.",
    },
    "building_one": "The plan is approved. The pull requests are made one after the other.",
    "building_many": "The plan is approved. The pull requests are made up to {count} at a time; in work now: {flying}.",
    "none_yet": "none yet",
    "status": "Status: `{state}`",
    "why": "Why: `{reason}`{where}. {detail}",
    "in_unit": " in unit {unit}",
    "resume_or_cancel": "Resume or cancel on the factory's page.",
    "waiting_to_start": "Waiting for a person: {what} (`{role}`) may not start until somebody allows it under Approvals in the Kiro Crew dashboard. "
    "This is not the approval of the plan.",
    "stage_of_unit": "`{stage}` of unit {unit}",
    "plan_dropped": "The issue's text changed after an earlier plan was ready, so that plan was dropped for a new one. The label `{approve}` "
    "counts only when it is set after the new plan is ready: an earlier one does not count, so it has to be set again.",
    "lost_runs": "Runs that ended through no fault of their role: {count}. The last one{where}: {detail}.",
    "lost_in_unit": ", in unit {unit}",
    "approval_too_early": "The label `{approve}` was set before this plan was ready, so it does not count. Take it off and set it again.",
    "approval_without_permission": "The label `{approve}` was set by someone without write permission here, so it does not count.",
    "stop_without_permission": "The label `{stop}` was set by someone without write permission here, so it does not count.",
    "plan_files_changed": "The files of the plan or of the request's text are not the ones that were checked any more, so nothing was approved. "
    "Cancel the request and start it again.",
    "edited_after_approval": "The issue's text changed after the approval. The factory goes on with the text that was approved.",
    "nothing_started": "Nothing is started or merged now: {two_bases}.",
    "two_bases": "the factory's settings name the default branch `{ours}`, and on GitHub it is `{theirs}`. Correct the default branch in the factory's settings",
    "unprotected": "The branch `{branch}` has no required check or allows force pushes. Only the factory's own checks guard it.",
    "unit_table": "| Unit | What | State | Pull request |",
    # The plan, for the person who approves it on the issue.
    "plan_hidden": "Characters in this plan that are drawn as nothing or turn the direction of the text, and long runs of blanks: {count}. "
    "Each is shown as a mark, such as `[U+202E]` or `[blank x448]`.",
    "plan_summary": "The plan",
    "plan_rest": "(The rest is on the factory's page.)",
    "plan_behind": "The requirements and the design behind this plan are on the factory's page.",
    "plan_unreadable": "(The file of the plan cannot be read.)",
    # The final report of a request.
    "report_merged": "Every pull request of this request is merged.",
    "report_runs": "Runs: {count}. {cost}",
    "report_table": "| Stage | Unit | Role | Model | Runs |",
    # What a person can do before pressing resume, by the reason the factory stopped.
    "before_resuming": {
        "ci_red_repeatedly": "Read the checks of the pull request. You can add a commit to its branch before you resume.",
        "review_not_ready_twice": "Read the review's findings. When the plan is the problem, cancel and write a new request.",
        "plan_not_ready_twice": "Read the findings on the plan, then make the issue's text clearer.",
        "plan_has_no_units": "Read plan.md: the plan found nothing for the factory to build. When that is right, cancel. To have it planned again, "
        "change the issue's text first, or resume as it is.",
        "verify_failed_repeatedly": "Read the verification report.",
        "run_failed_repeatedly": "Check on the factory's status page that Kiro Crew runs and that the kit is installed.",
        "awaiting_tool_approval": "A role was not given permission to start. This is not the approval of the plan. The factory asked again as often as "
        "`start_retries` in its settings allows. Keep the Kiro Crew dashboard open and resume. The new question appears on the request's page "
        "(the app's Factory view), where you can allow it. To refuse, or if there is no button there, answer under Approvals.",
        "unattended_not_possible": "This machine asks a person before a role uses a tool, so the factory cannot run alone on it.",
        "cost_ceiling": "Raise the cost ceiling in the factory's settings: the request goes on by itself in the next round, without a resume. Or cancel.",
        "merge_failed_repeatedly": "Look at the pull request.",
        "branch_behind_repeatedly": "The default branch moved on each time before this pull request could go in. Wait until the other merges are done.",
        "pr_closed_by_person": "Somebody closed the pull request, so the factory left it. When you resume, it goes on with the same work and opens a new one.",
        "model_unavailable": "Run Kiro Crew with the Claude harness, or write the full name of a model your Kiro Crew offers for this role under "
        "`role_models` in the factory's settings.",
    },
    # The same for a QA run, whose cost ceiling is its own setting.
    "qa_cost_ceiling": "Raise `qa_cost_ceiling_usd` in the factory's settings: the run goes on by itself in the next round, without a resume. Or cancel it.",
    # What stopped a QA run, in plain words, for the comment on its pull request: one for every reason a QA run can stop with.
    "qa_stopped": {
        "run_failed_repeatedly": "a role failed again and again",
        "awaiting_tool_approval": "a role was not allowed to start",
        "unattended_not_possible": "this machine asks a person before a role uses a tool, so the roles cannot run alone on it",
        "cost_ceiling": "this QA run reached its cost ceiling",
        "model_unavailable": "Kiro Crew does not take the model a role was to run with",
    },
    # The one comment of a QA run on its pull request, before the report takes its place.
    "qa_checking": "QA is checking {head}.",
    "qa_cancelled": "QA of {head} was cancelled.",
    "qa_stopped_line": "QA of {head} stopped: {reason}. {detail}",
    "qa_stopped_person": "The person who runs the factory sees this on its QA page and resumes or cancels the check there; the label `{label}` stays on until then.",
    # The report of a QA run.
    "qa_of": "QA of {head} {target}.",
    "qa_target_pr": "on pull request #{number}",
    "qa_target_tag": "on tag {tag}",
    "qa_target_ref": "on {ref}",
    "verdict": "Verdict: {verdict}",
    "verdict_means": "READY: all five roles found this commit fit to release. NOT-READY: at least one did not; its findings are in its section below. "
    "{again} This is a report, not a review or an approval.",
    "again_pr": "After a fix, set the label `{label}` on the pull request again (take it off first when it is still on) to check the new commit.",
    "again_tag": "After a fix, the next tag that fits the factory's pattern is checked by itself; or run QA on a commit from the factory's page.",
    "again_page": "After a fix, run QA on the new commit from the factory's page.",
    "no_recipe": "The default branch has no QA recipe (`.factory/qa.md`), so no screen was driven.",
    "recipe_unused": "The QA recipe of the default branch was not used, so no screen was driven: {note}.",
    "qa_table": "| Stage | Verdict | Summary |",
    # The plain name of each QA stage, as the report names it before the id and the role: `Does it work (qa_function, ahk-quality)`.
    "qa_stage_names": dict(QA_STAGE_NAMES),
    "stage_unreadable": "(The report of this stage cannot be read.)",
    "hidden_chars": "Characters drawn as nothing or turning the text, and long runs of blanks: {count}, each shown as a mark such as `[U+202E]`.",
    "cut_github": "(Cut here: the rest is on the factory's page.)",
    "cut_page": "(Cut here: the whole report of this stage is in the factory's folder, `{where}`.)",
    # The descriptions of the labels the factory makes.
    "labels": {
        "trigger": "Start a factory request from this issue",
        "approve": "Approve the plan the factory made for this issue",
        "stop": "Cancel the factory request of this issue",
        "qa_trigger": "Run the factory's QA on this pull request's head as it is now",
        "state": "Set by the factory: where the request is",
        "qa": "Set by the factory: what its QA found",
    },
}

JA: dict[str, Any] = {
    "origin": "Agent Harness Kit のソフトウェア工場が書きました。\nRun: {run}\n\n",
    "request_line": "依頼: {request}",
    "now": {
        "received": "工場が依頼を受け取りました。",
        "intake": "工場が依頼を要件にしています。",
        "planning": "工場が変更を設計し、PR に分けています。",
        "plan_check": "審査役 2 人が計画を読んでいます。",
        "awaiting_approval": "計画ができ、人を待っています。下の計画を読んで、ラベル `{approve}` を付けるか、工場のページで承認してください。それまで何も作りません。",
        "done": "すべての PR がマージされました。",
        "needs_attention": "工場は止まって、人を待っています。",
        "cancelled": "依頼は取り消されました。",
    },
    "building_one": "計画は承認されました。PR を 1 つずつ作ります。",
    "building_many": "計画は承認されました。PR を同時に {count} つまで作ります。今の作業中: {flying}。",
    "none_yet": "まだ無し",
    "status": "状態: `{state}`",
    "why": "理由: `{reason}`{where}。{detail}",
    "in_unit": "（unit {unit}）",
    "resume_or_cancel": "工場のページで再開するか、取り消してください。",
    "waiting_to_start": "人を待っています: {what}（`{role}`）は、Kiro Crew のダッシュボードの Approvals で誰かが許可するまで始まれません。これは計画の承認ではありません。",
    "stage_of_unit": "unit {unit} の `{stage}`",
    "plan_dropped": "前の計画ができた後に issue の文が変わったので、その計画は捨てて作り直しました。ラベル `{approve}` は、新しい計画ができた後に付けた物だけ数えます。"
    "前に付けた物は数えないので、付け直してください。",
    "lost_runs": "役のせいでなく終わった実行: {count} 件。最後の 1 件{where}: {detail}。",
    "lost_in_unit": "（unit {unit}）",
    "approval_too_early": "ラベル `{approve}` は計画ができる前に付けられたので、数えません。外して、もう一度付けてください。",
    "approval_without_permission": "ラベル `{approve}` は、このリポジトリに write 権限の無い人が付けたので、数えません。",
    "stop_without_permission": "ラベル `{stop}` は、このリポジトリに write 権限の無い人が付けたので、数えません。",
    "plan_files_changed": "計画のファイルか依頼の文が、確かめた物と変わっているので、承認は成り立ちませんでした。依頼を取り消して、もう一度始めてください。",
    "edited_after_approval": "承認の後に issue の文が変わりました。工場は承認された文のまま進めます。",
    "nothing_started": "今は何も始めず、マージもしません: {two_bases}。",
    "two_bases": "工場の設定の既定ブランチは `{ours}` で、GitHub では `{theirs}` です。工場の設定の既定ブランチを直してください",
    "unprotected": "ブランチ `{branch}` には必須の check が無いか、force push が許されています。守っているのは工場自身の確認だけです。",
    "unit_table": "| unit | 何 | 状態 | PR |",
    "plan_hidden": "この計画の中の、何も描かれない文字、文の向きを変える文字、長く続く空白: {count} 個。それぞれ `[U+202E]` や `[blank x448]` のような印で示します。",
    "plan_summary": "計画",
    "plan_rest": "（続きは工場のページにあります。）",
    "plan_behind": "この計画の元になった要件と設計は、工場のページにあります。",
    "plan_unreadable": "（計画のファイルが読めません。）",
    "report_merged": "この依頼の PR はすべてマージされました。",
    "report_runs": "実行: {count} 件。{cost}",
    "report_table": "| 工程 | unit | 役 | モデル | 実行 |",
    "before_resuming": {
        "ci_red_repeatedly": "PR の check を読んでください。再開の前に、その branch に commit を足せます。",
        "review_not_ready_twice": "レビューの所見を読んでください。計画が問題なら、取り消して新しい依頼を書いてください。",
        "plan_not_ready_twice": "計画への所見を読んで、issue の文をはっきりさせてください。",
        "plan_has_no_units": "plan.md を読んでください。計画は、工場が作る物を見つけませんでした。それで正しければ取り消してください。計画をやり直すには、"
        "先に issue の文を変えるか、そのまま再開してください。",
        "verify_failed_repeatedly": "検査の報告を読んでください。",
        "run_failed_repeatedly": "工場の状態のページで、Kiro Crew が動いていて、キットが入っている事を確かめてください。",
        "awaiting_tool_approval": "役の開始が許可されませんでした。これは計画の承認ではありません。工場は設定の `start_retries` の回数だけ頼み直しました。"
        "Kiro Crew のダッシュボードを開いたまま再開してください。新しい問いは依頼のページ（アプリの工場の画面）に出て、そこで許可できます。"
        "断る時や、そこにボタンが無い時は、Approvals で答えてください。",
        "unattended_not_possible": "この機械は、役が道具を使う前に人に聞くので、工場はここでは 1 人で動けません。",
        "cost_ceiling": "工場の設定で費用の上限を上げてください。依頼は次の回に、再開なしで自分から進みます。または取り消してください。",
        "merge_failed_repeatedly": "PR を見てください。",
        "branch_behind_repeatedly": "この PR が入る前に、毎回、既定ブランチが先に進みました。ほかのマージが終わるまで待ってください。",
        "pr_closed_by_person": "誰かが PR を閉じたので、工場はそれを離れました。再開すると、同じ作業のまま新しい PR を開きます。",
        "model_unavailable": "Kiro Crew を Claude のハーネスで動かすか、工場の設定の `role_models` に、この役のために、あなたの Kiro Crew が出せるモデルの完全な名前を書いてください。",
    },
    "qa_cost_ceiling": "工場の設定で `qa_cost_ceiling_usd` を上げてください。実行は次の回に、再開なしで自分から進みます。または取り消してください。",
    "qa_stopped": {
        "run_failed_repeatedly": "役が何度も失敗した",
        "awaiting_tool_approval": "役の開始が許可されなかった",
        "unattended_not_possible": "この機械は役が道具を使う前に人に聞くので、役だけでは動けない",
        "cost_ceiling": "この QA の実行が費用の上限に達した",
        "model_unavailable": "役に指定したモデルを Kiro Crew が受け付けない",
    },
    "qa_checking": "QA が {head} を検分しています。",
    "qa_cancelled": "{head} の QA は取り消されました。",
    "qa_stopped_line": "{head} の QA は止まりました: {reason}。{detail}",
    "qa_stopped_person": "工場を動かしている人が、工場の QA のページでこれを見て、そこで再開するか取り消します。それまでラベル `{label}` は付いたままです。",
    "qa_of": "{target} の commit {head} の QA。",
    "qa_target_pr": "PR #{number}",
    "qa_target_tag": "tag {tag}",
    "qa_target_ref": "{ref}",
    "verdict": "判定: {verdict}",
    "verdict_means": "READY は、5 役ともこの commit をこのまま出せると見た事です。NOT-READY は、少なくとも 1 役がそう見なかった事で、その所見は下のその役の節にあります。"
    "{again} これは報告であって、レビューでも承認でもありません。",
    "again_pr": "直した後は、PR にラベル `{label}` をもう一度付けると（付いたままなら先に外して）、新しい commit を検分します。",
    "again_tag": "直した後は、工場の形に合う次の tag を自動で検分します。工場のページから commit を指して QA を走らせる事もできます。",
    "again_page": "直した後は、工場のページから新しい commit に QA を走らせてください。",
    "no_recipe": "既定ブランチに QA のレシピ（`.factory/qa.md`）が無いので、画面は操作していません。",
    "recipe_unused": "既定ブランチの QA のレシピは使いませんでした。画面は操作していません: {note}。",
    "qa_table": "| 工程 | 判定 | 要約 |",
    "qa_stage_names": {
        "qa_function": "動くか",
        "qa_security": "安全",
        "qa_release": "リリースの形",
        "qa_experience": "使う人の目",
        "qa_acceptance": "約束",
    },
    "stage_unreadable": "（この工程の報告が読めません。）",
    "hidden_chars": "何も描かれない文字、文の向きを変える文字、長く続く空白: {count} 個。それぞれ `[U+202E]` のような印で示します。",
    "cut_github": "（ここで切りました。続きは工場のページにあります。）",
    "cut_page": "（ここで切りました。この工程の報告の全文は、工場のフォルダの `{where}` にあります。）",
    "labels": {
        "trigger": "この issue から工場の依頼を始める",
        "approve": "工場がこの issue に作った計画を承認する",
        "stop": "この issue の工場の依頼を取り消す",
        "qa_trigger": "この PR の今の head に工場の QA を走らせる",
        "state": "工場が付ける: 依頼の今の状態",
        "qa": "工場が付ける: QA の結果",
    },
}
for _table in (EN, JA):
    _table["before_resuming_qa"] = {**_table["before_resuming"], "cost_ceiling": _table["qa_cost_ceiling"]}

TABLES: dict[str, dict[str, Any]] = {"en": EN, "ja": JA}
assert set(TABLES) == set(LANGUAGES)


def of(language: str) -> dict[str, Any]:
    """The whole table of one language. A language the settings cannot hold is answered in English, never with an error: these
    sentences are written while a request moves, and no request waits for a word."""
    return TABLES.get(language, EN)


def text(language: str, key: str, **names: object) -> str:
    """One sentence of the table, with its blanks filled in."""
    return of(language)[key].format(**names)
