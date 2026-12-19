import * as e from "@kirocrew/app-sdk";
import { Badge as t, Btn as n, MarkdownRenderer as r, PageHeader as i } from "@kirocrew/app-sdk/ui";
import { useCallback as a, useEffect as o, useLayoutEffect as s, useMemo as c, useRef as l, useState as u } from "react";
import { Fragment as d, jsx as f, jsxs as p } from "react/jsx-runtime";
// src/api.ts
var m = "/apps/agent-harness-kit/api", h = "/api/agents/templates", g = "/api/agents/detail";
function _(e) {
	let t = (e) => {
		let t = Object.fromEntries(Object.entries(e).filter(([, e]) => e !== "")), n = new URLSearchParams(t).toString();
		return n ? `?${n}` : "";
	}, n = (t, n) => e.patch(`${g}/${encodeURIComponent(t)}`, n), r = (n, r) => e.get(`${m}/agents/detail${t({
		path: n,
		project: r
	})}`);
	return {
		agents(n) {
			return e.get(`${m}/agents${t({ project: n })}`);
		},
		detail: r,
		async edit(t, i, a, o) {
			let s = await e.post(`${m}/agents/edit`, o ? {
				path: t,
				version: i,
				changes: a,
				project: o
			} : {
				path: t,
				version: i,
				changes: a
			});
			if ("saved" in s) return s.saved;
			await n(s.ask_dashboard.name, s.ask_dashboard.changes);
			let c = await r(t, o);
			if (!v(c, a)) throw Object.assign(/* @__PURE__ */ Error("saved differently"), {
				status: 0,
				body: JSON.stringify({ error: "saved_differently" })
			});
			return c;
		},
		async tags() {
			return (await e.get(`${m}/tags`))?.tags ?? {};
		},
		async setTags(t, n) {
			return (await e.post(`${m}/tags`, {
				name: t,
				tags: n
			}))?.tags ?? {};
		},
		activity(n, r, i = "recent") {
			return e.get(`${m}/activity${t({
				project: n,
				since: r ?? "",
				show: i === "all" ? "all" : ""
			})}`);
		},
		async kit() {
			let t = await e.get(`${m}/kit`);
			return Array.isArray(t?.agents) ? t.agents : [];
		},
		async plan(n) {
			let r = await e.get(`${m}/kit/plan${t({ names: n.join(",") })}`);
			return Array.isArray(r?.files) ? r.files : [];
		},
		async install(t, i) {
			let { files: a, skipped: o, refused: s } = await e.post(`${m}/kit/prepare`, {
				names: t,
				overwrite: i
			}), c = {
				written: [],
				skipped: o,
				failed: (s ?? []).map(({ name: e, reason: t, other: n }) => ({
					name: e,
					thrown: {
						status: 0,
						body: JSON.stringify({ error: t })
					},
					stays: !0,
					...n ? { other: n } : {}
				}))
			};
			for (let { name: t, path: i, exists: o, fields: s } of a) {
				try {
					o || await e.post(h, {
						name: t,
						description: s.description
					}), await n(t, s);
				} catch (e) {
					c.failed.push(y(e) === "control_plane_not_declarable" ? {
						name: t,
						thrown: e,
						stays: !0
					} : {
						name: t,
						thrown: e
					});
					continue;
				}
				try {
					v(await r(i, ""), s) ? c.written.push({
						name: t,
						path: i
					}) : c.failed.push({
						name: t,
						thrown: {
							status: 0,
							body: JSON.stringify({ error: "kit_saved_elsewhere" })
						},
						stays: !0
					});
				} catch (e) {
					c.failed.push({
						name: t,
						thrown: e
					});
				}
			}
			return c;
		},
		spend(n, r) {
			return e.get(`${m}/spend${t({
				project: n,
				days: String(r)
			})}`);
		},
		settings() {
			return e.get(`${m}/settings`);
		},
		saveSettings(t) {
			return e.post(`${m}/settings`, { dormant_days: t });
		}
	};
}
function v(e, t) {
	let n = ["description", "prompt"].every((n) => t[n] === void 0 || e[n] === t[n]), r = t.tools === void 0 || e.tools.length === t.tools.length && t.tools.every((t, n) => e.tools[n] === t);
	return n && r;
}
function y(e) {
	try {
		let t = JSON.parse(String(e?.body ?? ""));
		return typeof t.code == "string" ? t.code : "";
	} catch {
		return "";
	}
}
function b(e, t) {
	let n = typeof e?.status == "number" ? e.status : 0, r = "", i = "";
	try {
		let t = JSON.parse(String(e?.body ?? "")), n = (e) => typeof e == "string" ? e : "";
		r = n(t.code) || n(t.error), i = n(t.code) ? n(t.error) : n(t.message);
	} catch {}
	!n && /not permitted to access/.test(String(e?.message ?? "")) && (r = "not_approved");
	let a = t.errors[r] ?? (i ? t.failedWith(i) : t.errors.network);
	return {
		status: n,
		code: r,
		message: a
	};
}
// src/hostParts.ts
function x(t) {
	return e[t];
}
function S() {
	let e = x("activeLocale");
	if (typeof e == "function") try {
		let t = e();
		if (typeof t == "string" && t) return t;
	} catch {}
	return typeof navigator < "u" && typeof navigator.language == "string" ? navigator.language : "";
}
var C = () => 0;
function w(e) {
	let t = x("fmtDateTime");
	if (typeof t != "function") return null;
	try {
		let n = t(e);
		return typeof n == "string" && n ? n : null;
	} catch {
		return null;
	}
}
var T = {
	ja: {
		locale: "ja-JP",
		title: "Agent Harness Kit",
		subtitle: "手元のエージェントを見渡し、キットを入れ、いま動いているものを図で追います",
		request: {
			label: "GitHub で要望・不具合を送る",
			newWindow: "（別の画面で開きます）"
		},
		tabs: {
			live: "いま",
			agents: "エージェント",
			spend: "費用",
			kit: "キット"
		},
		tabsLabel: "見るもの",
		project: {
			none: "プロジェクトは選んでいません（この機械の全部を見ています）",
			pick: "プロジェクトを選ぶ",
			clear: "絞り込みを外す",
			typed: "プロジェクトのフォルダ（絶対パス）",
			open: "開く"
		},
		settings: {
			dormantDays: "休眠とみなす日数",
			save: "保存",
			saved: "保存しました。",
			hint: "この日数より長く動いていないエージェントに「休眠」の印が付きます。"
		},
		loading: "読み込んでいます…",
		reload: "読み直す",
		state: {
			running: "動作中",
			idle: "待機",
			dormant: "休眠",
			undefined: "定義なし",
			done: "済み"
		},
		origin: {
			builtin: "Kiro Crew 組み込み",
			machine: "この機械",
			project: "プロジェクト",
			kit: "キット",
			none: "定義なし"
		},
		kind: {
			chat: "チャット",
			subagent: "サブエージェント",
			cron: "定期実行",
			other: "その他"
		},
		list: {
			heading: "エージェントの一覧",
			empty: "エージェントの定義も記録も見つかりませんでした。",
			emptyInProject: "このプロジェクトで動いたエージェントはまだありません。",
			filterOrigin: "出どころで絞る",
			filterTag: "タグで絞る",
			all: "すべて",
			name: "名前",
			origin: "出どころ",
			model: "モデル",
			lastActive: "最後に動いた",
			runs: "回数",
			status: "状態",
			tags: "タグ",
			never: "まだ一度も",
			pickOne: "行を選ぶと、右に能力と編集が出ます。",
			problems: "読めなかった定義ファイル",
			ledgerNote: "実行の記録は、このアプリが 10 分ごとに自分のデータ領域へ控えます（Kiro Crew は終わったサブエージェントの記録を約 1 時間で消すためです）。控えるのは、エージェント名、時刻、実行の ID、親のセッション、フォルダだけです。"
		},
		detail: {
			heading: "能力",
			description: "説明",
			model: "モデル",
			tools: "ツール",
			mcp: "MCP サーバー",
			skills: "スキル",
			prompt: "プロンプト",
			none: "なし",
			readonly: "この定義は Kiro Crew 自身のもので、Kiro Crew が書き直します。ここでは読むだけです。",
			undefined: "定義ファイルがありません。記録に名前だけが残っています。",
			edit: "編集する",
			cancel: "やめる",
			save: "保存",
			saving: "保存しています…",
			saved: "保存しました。変えた項目だけを書き戻しました。",
			nothing: "変えた項目がありません。",
			otherTool: "ほかのツール（カンマ区切り）",
			tagsHeading: "タグ",
			tagAdd: "追加",
			tagRemove: (e) => `${e} を外す`,
			tagPlaceholder: "新しいタグ",
			tagsNote: "タグはこのアプリの中だけに保存され、定義ファイルには書きません。",
			pathLabel: "ファイル",
			markdownTools: "Markdown の定義のツールは、ファイルの中で直してください。"
		},
		spend: {
			heading: "エージェントごとの費用",
			intro: "費用の多い順です。ドルは API の料金で数えた額で、定額プランの請求額とは違います。名前を押すと、「エージェント」でその定義を開けます。",
			period: "期間",
			days: (e) => `${e} 日`,
			dollars: "ドル",
			credits: "クレジット",
			turns: "応答の回数",
			perTurn: "1 回あたり",
			share: "割合",
			tokens: "トークン",
			parts: "内訳",
			uses: "使いみち",
			use: {
				dashboard: "チャット",
				subagent: "サブエージェント",
				cron: "定期実行",
				heartbeat: "定期の見回り",
				monitor: "監視役の自動の一言",
				webhook: "Webhook からの応答",
				workflow: "ワークフローの手順",
				"bg:consolidation": "記憶の整理",
				"bg:chat_title": "チャットの題名付け",
				"bg:chat_nav": "チャットの目次作り",
				"bg:session_summary": "セッションの要約",
				"bg:suggestions": "次の一言の提案",
				"bg:tips": "ヒント",
				"bg:contradiction_check": "記憶の食い違いの確認"
			},
			unnamed: "Kiro Crew の裏の仕事（名前なし）",
			unknown: "名前の記録なし",
			notListed: "一覧に無い名前です（消したものか、Kiro Crew の内部のもの）",
			noAmount: "–",
			about: (e) => `約 ${e}`,
			inCredits: (e) => `${e} クレジット`,
			both: (e, t) => `${e} と ${t}`,
			times: (e) => `${e} 回`,
			recorded: (e, t) => `記録された額 ${e}、見積もり ${t}`,
			estimatedNote: (e) => `「約」の付いた額は、一部が見積もりです（見積もりの合計 ${e}）。`,
			estimateHow: "見積もりのしかた",
			estimateWhy: "Kiro Crew は、前の会話を読み直した最初の応答の額を 0 と書くことがあります。続きから動いたとき、再起動のあと、サブエージェントが前の会話を使い回したときです。その分を、同じモデル・同じ使いみちの記録と、トークンの数から計算しました。",
			unpricedNote: (e) => `額の記録が無く、見積もりもできない応答が ${e} 回あります。回数には数え、額には入れていません。`,
			creditsNote: "クレジットで数えるモデルの分は、ドルに足さず、別の欄に出します。",
			shareDollars: "ドルの割合",
			tableLabel: "費用の表（横にスクロールできます）",
			partsOf: (e) => `（${e}）`,
			elsewhere: (e) => `ほかに ${e} あります。どのプロジェクトの分か、記録からは分かりません。`,
			empty: "この期間の費用の記録はありません。",
			emptyInProject: "このプロジェクトには、この期間の費用の記録がありません。",
			emptyLonger: "期間を長くすると出るかもしれません。",
			emptyClear: (e) => `「${e}」を押すと、この機械の全部が見えます。`,
			never: "費用の記録がまだありません。Kiro Crew でエージェントが応答すると、ここに出ます。",
			unreadable: "費用の記録のフォルダ（~/.kiro/crew/usage/tokens/）を読めませんでした。下の「読めなかった記録」に理由があります。フォルダを読めるようにしてから「読み直す」を押してください。",
			source: "Kiro Crew が応答のたびに書く使用量の記録（~/.kiro/crew/usage/tokens/）を足したものです。会話の中身は入っていません。",
			problems: "読めなかった記録"
		},
		kit: {
			heading: "キットの 11 エージェント",
			intro: "導入先は ~/.kiro/agents/ です。書く前に、書くファイルと中身を下に出します。押すまでは何も書きません。",
			crewNote: "ahk-crew が話し相手です。ほかの 10 役と Kiro Crew 自身のエージェントに、名前を指して仕事を渡します。",
			crewRowNote: "導入すると、Kiro Crew が自分の起動の設定を 2 つ足します。これは変更とは数えません。",
			missing: "未導入",
			unfinished: "作りかけ（中身が空）",
			installed: "導入済み",
			changed: "導入済み（中身が変わっている）",
			select: "選ぶ",
			selectMissing: "未導入のものを全部選ぶ",
			selectToInstall: "未導入と作りかけを全部選ぶ",
			unfinishedHint: "選んで導入すると、中身が入ります",
			overwrite: "上書きする",
			preview: "書くファイル",
			previewEmpty: "上に選ぶと、ここに書く内容が出ます。",
			exists: "すでにあります",
			willWrite: "新しく書きます",
			willFill: "作りかけ（中身が空）です。中身を入れます",
			willSkip: "上書きにチェックが無いので、飛ばします",
			install: "導入",
			installing: "書いています…",
			done: "終わりました。",
			written: "書いたもの",
			skipped: "飛ばしたもの",
			nothingChosen: "導入するものを選んでください。",
			afterInstall: "Kiro Crew の Customize → Custom agents に出ます。まとめ役と話すには、新しいチャットでエージェントに ahk-crew を選んでください。",
			failed: "書けなかったもの",
			twin: (e) => `~/.kiro/agents/ に、同じ名前に答えるファイルがもう 1 つあります（${e}）。1 つにしてから、もう一度導入してください。`,
			hintUnfinished: "「作りかけ」と出たものは、選んでもう一度導入すると中身が入ります。",
			hintChanged: "「中身が変わっている」と出たものは、「上書きする」にチェックを入れて導入してください。"
		},
		live: {
			heading: "いま動いているもの",
			intro: (e) => `チャットと、そこから呼ばれたサブエージェントです。左が呼んだ側、右が呼ばれた側です。${e} 秒ごとに読み直します。`,
			empty: "記録がまだありません。Kiro Crew でチャットを始めると、ここに出ます。",
			emptyRecent: "直近に動いたものはありません。",
			emptyRecentAction: "すべてを見る",
			showLabel: "図に出すもの",
			showRecent: "直近",
			showAll: "すべて",
			recentHint: (e) => `動作中のものと、直近 ${e} 分に動いたものを出しています。`,
			allHint: (e) => `動作中のものを先に、新しい順に ${e} 件まで出しています。`,
			hidden: (e) => `ほか ${e} 件は出していません。`,
			countsLabel: "全体の数",
			frameLabel: "図（はみ出す分はスクロールできます）",
			legend: "凡例",
			legendChat: "角丸の四角: チャット",
			legendSub: "両端が丸い形: サブエージェント",
			legendEdge: "線: 左から右への呼び出し",
			reduced: "「動きを減らす」設定のため、動きは止めて印と色だけで示しています。",
			detail: "選んだもの",
			pickNode: "図の中のものを選ぶと、ここに詳しく出ます。",
			kind: "種類",
			agent: "エージェント",
			state: "状態",
			started: "始まり",
			updated: "最後の更新",
			task: "最後の指示",
			sessions: "動いているセッション",
			project: "フォルダ",
			tableLabel: "図と同じ内容の表",
			edgesLabel: "呼び出しの一覧",
			from: "呼んだ側",
			to: "呼ばれた側",
			at: "時刻",
			updatedAt: (e) => `最終更新 ${e}`,
			select: (e) => `${e} を選ぶ`
		},
		failedWith: (e) => `できませんでした（${e}）`,
		errors: {
			conflict: "ファイルが変わっていました。読み直したので、もう一度編集してください。",
			person_only: "これは、この画面を開いている本人だけができます。",
			not_found: "見つかりませんでした。",
			bad_request: "受け付けられない内容でした。入力を確かめてください。",
			edit_in_file: "このファイルの書き方は、この画面では書き換えられません。ファイルを直接編集してください。",
			kiro_home_moved: "この Kiro Crew は、エージェントを別のフォルダに置いています（KIRO_HOME）。この版は、移した先には保存も導入もできません。何も書いていません。",
			server_error: "バックエンドで問題が起きました。もう一度試してください。",
			not_from_gateway: "Kiro Crew を通していない呼び出しは受け付けません。",
			file_error: "ファイルを読み書きできませんでした。",
			too_large: "送る内容が大きすぎます。",
			network: "通信に失敗しました。もう一度試してください。",
			not_approved: "このアプリの許可がまだ承認されていません。Kiro Crew のこのアプリの詳細ページで承認してから、もう一度試してください。",
			owner_only: "これは、この Kiro Crew の持ち主だけができます。",
			name_taken: "同じ名前のエージェントがすでにあります。",
			name_bound: "同じ名前を使っている Bot があるので、作れません。",
			ambiguous_template_name: "同じ名前の定義が 2 つ以上あるので、どれを直すか決められません。1 つにしてから、もう一度試してください。",
			template_read_only: "この定義は Kiro Crew かパッケージが管理しているので、書き換えられません。",
			agent_changed: "ファイルが変わっていました。読み直してから、もう一度試してください。",
			saved_differently: "Kiro Crew は保存したと答えましたが、ファイルは頼んだとおりの中身になっていません。いまの中身を読み直して出しました。違っていたら、もう一度編集するか、ファイルを直接直してください。",
			kit_saved_elsewhere: "Kiro Crew は保存したと答えましたが、このファイルはキットの中身になっていません。同じ名前の別のファイルに書かれたかもしれません。~/.kiro/agents/ を確かめてください。",
			control_plane_not_declarable: "Kiro Crew がこの機械で自分のサーバー（kirocrew-core、kirocrew-cron）の起動の仕方を見つけられず、保存できませんでした。もう一度導入しても同じ結果になります。チャットのログ画面に理由が出ます。"
		}
	},
	en: {
		locale: "en-US",
		title: "Agent Harness Kit",
		subtitle: "See the agents on this machine, install the kit, and follow what is running now in a live picture",
		request: {
			label: "Send a request or bug report on GitHub",
			newWindow: "(opens in a new window)"
		},
		tabs: {
			live: "Now",
			agents: "Agents",
			spend: "Spend",
			kit: "Kit"
		},
		tabsLabel: "Views",
		project: {
			none: "No project chosen (showing everything on this machine)",
			pick: "Choose a project",
			clear: "Clear the filter",
			typed: "Project folder (absolute path)",
			open: "Open"
		},
		settings: {
			dormantDays: "Days until dormant",
			save: "Save",
			saved: "Saved.",
			hint: "An agent that has not run for longer than this many days is marked dormant."
		},
		loading: "Loading…",
		reload: "Read again",
		state: {
			running: "Running",
			idle: "Idle",
			dormant: "Dormant",
			undefined: "No definition",
			done: "Done"
		},
		origin: {
			builtin: "Kiro Crew built-in",
			machine: "This machine",
			project: "Project",
			kit: "Kit",
			none: "No definition"
		},
		kind: {
			chat: "Chat",
			subagent: "Subagent",
			cron: "Scheduled job",
			other: "Other"
		},
		list: {
			heading: "Agents",
			empty: "No agent definitions and no records were found.",
			emptyInProject: "No agent has run in this project yet.",
			filterOrigin: "Filter by origin",
			filterTag: "Filter by tag",
			all: "All",
			name: "Name",
			origin: "Origin",
			model: "Model",
			lastActive: "Last active",
			runs: "Runs",
			status: "Status",
			tags: "Tags",
			never: "Never",
			pickOne: "Choose a row to see what the agent can do and to edit it.",
			problems: "Definition files that could not be read",
			ledgerNote: "This app notes runs in its own data folder every 10 minutes, because Kiro Crew removes a finished subagent’s record after about an hour. It keeps only the agent name, the time, the run ID, the parent session and the folder."
		},
		detail: {
			heading: "Capabilities",
			description: "Description",
			model: "Model",
			tools: "Tools",
			mcp: "MCP servers",
			skills: "Skills",
			prompt: "Prompt",
			none: "None",
			readonly: "This definition is Kiro Crew’s own, and Kiro Crew writes it itself. It is read-only here.",
			undefined: "There is no definition file. Only the name remains in the records.",
			edit: "Edit",
			cancel: "Cancel",
			save: "Save",
			saving: "Saving…",
			saved: "Saved. Only the fields you changed were written back.",
			nothing: "Nothing was changed.",
			otherTool: "Other tools (comma-separated)",
			tagsHeading: "Tags",
			tagAdd: "Add",
			tagRemove: (e) => `Remove ${e}`,
			tagPlaceholder: "New tag",
			tagsNote: "Tags are kept inside this app only; they are never written to the definition file.",
			pathLabel: "File",
			markdownTools: "For a Markdown definition, change the tools in the file itself."
		},
		spend: {
			heading: "Spend by agent",
			intro: "The most expensive first. Dollars are counted at API prices, not what a flat-rate plan charges you. Press a name to open its definition under Agents.",
			period: "Period",
			days: (e) => `${e} days`,
			dollars: "Dollars",
			credits: "Credits",
			turns: "Answers",
			perTurn: "Per answer",
			share: "Share",
			tokens: "Tokens",
			parts: "Breakdown",
			uses: "Used for",
			use: {
				dashboard: "Chats",
				subagent: "Subagent runs",
				cron: "Scheduled jobs",
				heartbeat: "Heartbeat tasks",
				monitor: "Monitor nudges",
				webhook: "Webhook turns",
				workflow: "Workflow steps",
				"bg:consolidation": "Tidying memory",
				"bg:chat_title": "Naming chats",
				"bg:chat_nav": "Chat outlines",
				"bg:session_summary": "Session summaries",
				"bg:suggestions": "Suggested replies",
				"bg:tips": "Tips",
				"bg:contradiction_check": "Checking memory for contradictions"
			},
			unnamed: "Kiro Crew’s own background work (no name)",
			unknown: "No name recorded",
			notListed: "Not in the list: removed, or internal to Kiro Crew",
			noAmount: "–",
			about: (e) => `about ${e}`,
			inCredits: (e) => `${e} credits`,
			both: (e, t) => `${e} and ${t}`,
			times: (e) => e === 1 ? "1 answer" : `${e} answers`,
			recorded: (e, t) => `Recorded ${e}, estimated ${t}`,
			estimatedNote: (e) => `An amount marked “about” is partly an estimate (${e} of estimates in all).`,
			estimateHow: "How the estimate is made",
			estimateWhy: "Kiro Crew may write 0 for the first answer on a conversation it loads again: a run picked up, the first answer after a restart, a subagent that reuses an earlier conversation. That answer is worked out from its tokens, at the rate recorded for the same model and the same kind of use.",
			unpricedNote: (e) => `Answers with no recorded amount and no way to estimate one: ${e}. They count as answers, but the amounts leave them out.`,
			creditsNote: "Models billed in credits have their own column and are never added to the dollars.",
			shareDollars: "Share of dollars",
			tableLabel: "Spend table (scrolls sideways)",
			partsOf: (e) => ` (${e})`,
			elsewhere: (e) => `There is ${e} more that the records do not tie to any project.`,
			empty: "No spend was recorded in this period.",
			emptyInProject: "No spend was recorded for this project in this period.",
			emptyLonger: "A longer period may show some.",
			emptyClear: (e) => `Press “${e}” to see everything on this machine.`,
			never: "No spend has been recorded yet. It appears here once an agent answers in Kiro Crew.",
			unreadable: "The folder of the spend records (~/.kiro/crew/usage/tokens/) could not be read. The reason is under “Records that could not be read” below. Once the folder can be read, press Read again.",
			source: "Added up from the usage records Kiro Crew writes after every answer (~/.kiro/crew/usage/tokens/). They hold no chat text.",
			problems: "Records that could not be read"
		},
		kit: {
			heading: "The kit’s 11 agents",
			intro: "The kit is installed into ~/.kiro/agents/. Before anything is written, the files and their contents are shown below. Nothing is written until you press Install.",
			crewNote: "ahk-crew is the one to talk to: it hands work to the other ten and to Kiro Crew’s own agents by name.",
			crewRowNote: "When it is installed, Kiro Crew adds two launch settings of its own. They do not count as a change.",
			missing: "Not installed",
			unfinished: "Unfinished (still empty)",
			installed: "Installed",
			changed: "Installed (contents changed)",
			select: "Select",
			selectMissing: "Select everything not installed",
			selectToInstall: "Select everything not installed or unfinished",
			unfinishedHint: "Select it and install to fill it in",
			overwrite: "Overwrite",
			preview: "Files to write",
			previewEmpty: "Select agents above to see what would be written.",
			exists: "Already exists",
			willWrite: "Will be written as a new file",
			willFill: "Unfinished (still empty): will be filled in",
			willSkip: "Will be skipped, because Overwrite is not ticked",
			install: "Install",
			installing: "Writing…",
			done: "Finished.",
			written: "Written",
			skipped: "Skipped",
			nothingChosen: "Choose what to install.",
			afterInstall: "They appear in Kiro Crew under Customize → Custom agents. To talk to the coordinator, start a new chat and pick ahk-crew as its agent.",
			failed: "Not written",
			twin: (e) => `Another file in ~/.kiro/agents/ answers to this name (${e}). Keep one, then install again.`,
			hintUnfinished: "For one that shows as unfinished, select it and install again to fill it in.",
			hintChanged: "For one that shows as changed, tick Overwrite and install."
		},
		live: {
			heading: "Running now",
			intro: (e) => `Chats and the subagents they started: the caller on the left, the called on the right. Read again every ${e} seconds.`,
			empty: "There are no records yet. Start a chat in Kiro Crew and it appears here.",
			emptyRecent: "Nothing has been active recently.",
			emptyRecentAction: "Show all",
			showLabel: "What the picture shows",
			showRecent: "Recent",
			showAll: "All",
			recentHint: (e) => `Showing what is running and what was active in the last ${e} minutes.`,
			allHint: (e) => `Showing up to ${e}: running first, then the most recent.`,
			hidden: (e) => `${e} more not shown.`,
			countsLabel: "Totals",
			frameLabel: "Picture (scroll to see what does not fit)",
			legend: "Legend",
			legendChat: "Rounded rectangle: chat",
			legendSub: "Pill: subagent",
			legendEdge: "Line: a call, from left to right",
			reduced: "Motion is off because of your reduced-motion setting; marks and colour tell the state.",
			detail: "Selected",
			pickNode: "Choose something in the picture to see it here.",
			kind: "Kind",
			agent: "Agent",
			state: "State",
			started: "Started",
			updated: "Last update",
			task: "Last instruction",
			sessions: "Running sessions",
			project: "Folder",
			tableLabel: "The picture as a table",
			edgesLabel: "Calls",
			from: "Caller",
			to: "Called",
			at: "Time",
			updatedAt: (e) => `Updated ${e}`,
			select: (e) => `Select ${e}`
		},
		failedWith: (e) => `That did not work (${e})`,
		errors: {
			conflict: "The file had changed. It was read again; please make your edit once more.",
			person_only: "Only the person who has this page open can do this.",
			not_found: "Not found.",
			bad_request: "That was not accepted. Please check what you entered.",
			edit_in_file: "This file is written in a way this page cannot change. Please edit the file itself.",
			kiro_home_moved: "This Kiro Crew keeps its agents in another folder (KIRO_HOME). This version cannot save or install there. Nothing was written.",
			server_error: "Something went wrong in the backend. Please try again.",
			not_from_gateway: "Calls that do not come through Kiro Crew are not accepted.",
			file_error: "The file could not be read or written.",
			too_large: "That is too large to send.",
			network: "The connection failed. Please try again.",
			not_approved: "This app's permissions are not approved yet. Approve them on this app's page in Kiro Crew, then try again.",
			owner_only: "Only the owner of this Kiro Crew can do this.",
			name_taken: "An agent with this name is already there.",
			name_bound: "A Bot already uses this name, so the agent cannot be made.",
			ambiguous_template_name: "Two or more definitions have this name, so it is not clear which one to change. Keep one, then try again.",
			template_read_only: "Kiro Crew or a package manages this definition, so it cannot be changed.",
			agent_changed: "The file had changed. Read it again, then try once more.",
			saved_differently: "Kiro Crew answered that it saved, but the file does not hold what was asked. It has been read again and is shown here. If it is not what you want, edit it once more or edit the file itself.",
			kit_saved_elsewhere: "Kiro Crew answered that it saved, but this file does not hold what the kit defines. Another file of the same name may have been written. Check ~/.kiro/agents/.",
			control_plane_not_declarable: "Kiro Crew could not find how to start its own servers (kirocrew-core, kirocrew-cron) on this machine, so the agent was not saved. Installing again would end the same way. The Logs panel in a chat shows why."
		}
	}
};
function E() {
	return function() {
		let e = x("useLanguageGeneration");
		(typeof e == "function" ? e : C)();
	}(), T[S().trim().toLowerCase().startsWith("ja") ? "ja" : "en"];
}
function D(e, t, n, r = !1) {
	let i = (t) => r ? e.toLocaleTimeString(t, n) : e.toLocaleString(t, n);
	try {
		return i(S() || t.locale);
	} catch {
		return i(t.locale);
	}
}
function O(e, t) {
	if (!e) return t.list.never;
	let n = new Date(e);
	return Number.isNaN(n.getTime()) ? e : w(n) ?? D(n, t, {
		month: "numeric",
		day: "numeric",
		hour: "2-digit",
		minute: "2-digit"
	});
}
function k(e, t, n) {
	try {
		return new Intl.NumberFormat(S() || t.locale, n).format(e);
	} catch {
		return new Intl.NumberFormat(t.locale, n).format(e);
	}
}
function A(e, t) {
	let n = (e) => k(e, t, {
		style: "currency",
		currency: "USD",
		currencyDisplay: "narrowSymbol"
	});
	return e > 0 && e < .01 ? `< ${n(.01)}` : n(e);
}
function j(e, t) {
	let n = (e) => k(e, t, {
		minimumFractionDigits: 2,
		maximumFractionDigits: 2
	});
	return e > 0 && e < .01 ? `< ${n(.01)}` : n(e);
}
function M(e, t) {
	if (!e) return "";
	let n = new Date(e);
	return Number.isNaN(n.getTime()) ? e : D(n, t, {
		hour: "2-digit",
		minute: "2-digit",
		second: "2-digit"
	}, !0);
}
// src/AgentDetail.tsx
var N = [
	"fs_read",
	"fs_write",
	"execute_bash",
	"grep",
	"glob",
	"web_search",
	"web_fetch",
	"code"
];
function P({ client: e, row: t, project: r, onSaved: i, onTags: a }) {
	let s = E(), [c, l] = u(null), [m, h] = u(null), [g, _] = u(!1), [v, y] = u({
		description: "",
		model: "",
		prompt: "",
		tools: [],
		extra: ""
	}), [x, S] = u(!1), [C, w] = u(null), [T, D] = u(""), O = async (n = !1) => {
		n || (h(null), w(null));
		try {
			let n = await e.detail(t.path, r);
			l(n), y({
				description: n.description,
				model: n.model,
				prompt: n.prompt,
				tools: n.tools.filter((e) => N.includes(e)),
				extra: n.tools.filter((e) => !N.includes(e)).join(", ")
			});
		} catch (e) {
			h(e ?? /* @__PURE__ */ Error("unknown"));
		}
	};
	o(() => {
		l(null), _(!1), t.defined && t.path && O();
	}, [t.path, r]);
	let k = c?.format === "markdown" && c.origin !== "project", A = () => [...v.tools, ...v.extra.split(",").map((e) => e.trim()).filter(Boolean)], j = () => {
		if (!c) return {};
		let e = {};
		v.description !== c.description && (e.description = v.description), v.model !== c.model && (e.model = v.model), v.prompt !== c.prompt && (e.prompt = v.prompt);
		let t = A();
		return c.format === "json" && JSON.stringify(t) !== JSON.stringify(c.tools) && (e.tools = t), e;
	}, M = async (t) => {
		if (t.preventDefault(), !c) return;
		let n = j();
		if (!Object.keys(n).length) w("nothing");
		else {
			S(!0), h(null);
			try {
				let t = await e.edit(c.path, c.version, n, r);
				l(t), _(!1), w("saved"), i();
			} catch (e) {
				h(e ?? /* @__PURE__ */ Error("unknown"));
				let t = b(e, s).code;
				(t === "conflict" || t === "saved_differently") && O(!0), t === "saved_differently" && i();
			} finally {
				S(!1);
			}
		}
	}, P = async (e) => {
		e.preventDefault();
		let n = T.trim();
		n && !t.tags.includes(n) && (await F([...t.tags, n]), D(""));
	}, F = async (n) => {
		h(null);
		try {
			a((await e.setTags(t.name, n))[t.name] ?? []);
		} catch (e) {
			h(e ?? /* @__PURE__ */ Error("unknown"));
		}
	};
	return /* @__PURE__ */ p("div", {
		className: "ahk-card",
		"data-testid": "agent-detail",
		children: [
			/* @__PURE__ */ p("h2", { children: [
				s.detail.heading,
				": ",
				/* @__PURE__ */ f("span", {
					className: "ahk-mono",
					children: t.name
				})
			] }),
			t.path ? /* @__PURE__ */ p("p", {
				className: "ahk-note",
				children: [
					s.detail.pathLabel,
					": ",
					/* @__PURE__ */ f("span", {
						className: "ahk-mono",
						children: t.path
					})
				]
			}) : null,
			m ? /* @__PURE__ */ f("p", {
				className: "ahk-notice",
				"data-tone": "error",
				role: "alert",
				"data-testid": "agent-error",
				children: b(m, s).message
			}) : null,
			C ? /* @__PURE__ */ f("p", {
				className: "ahk-notice",
				"data-tone": "ok",
				role: "status",
				"data-testid": "agent-said",
				children: s.detail[C]
			}) : null,
			t.defined ? null : /* @__PURE__ */ f("p", {
				className: "ahk-muted",
				children: s.detail.undefined
			}),
			t.defined && !c && !m ? /* @__PURE__ */ f("p", {
				className: "ahk-muted",
				children: s.loading
			}) : null,
			c && !g ? /* @__PURE__ */ p(d, { children: [
				c.readonly ? /* @__PURE__ */ f("p", {
					className: "ahk-notice",
					children: s.detail.readonly
				}) : null,
				k && !c.readonly ? /* @__PURE__ */ f("p", {
					className: "ahk-notice",
					"data-testid": "agent-in-file",
					children: s.errors.edit_in_file
				}) : null,
				/* @__PURE__ */ p("dl", { children: [
					/* @__PURE__ */ f("dt", {
						className: "ahk-note",
						children: s.detail.description
					}),
					/* @__PURE__ */ f("dd", {
						"data-testid": "agent-description",
						children: c.description || s.detail.none
					}),
					/* @__PURE__ */ f("dt", {
						className: "ahk-note",
						children: s.detail.model
					}),
					/* @__PURE__ */ f("dd", {
						className: "ahk-mono",
						children: c.model
					}),
					/* @__PURE__ */ f("dt", {
						className: "ahk-note",
						children: s.detail.tools
					}),
					/* @__PURE__ */ f("dd", { children: c.tools.length ? c.tools.map((e) => /* @__PURE__ */ f("span", {
						className: "ahk-chip ahk-mono",
						children: e
					}, e)) : s.detail.none }),
					/* @__PURE__ */ f("dt", {
						className: "ahk-note",
						children: s.detail.mcp
					}),
					/* @__PURE__ */ f("dd", { children: c.mcp_servers.length ? c.mcp_servers.join(", ") : s.detail.none }),
					/* @__PURE__ */ f("dt", {
						className: "ahk-note",
						children: s.detail.skills
					}),
					/* @__PURE__ */ f("dd", { children: c.skills.length ? c.skills.join(", ") : s.detail.none }),
					/* @__PURE__ */ f("dt", {
						className: "ahk-note",
						children: s.detail.prompt
					}),
					/* @__PURE__ */ f("dd", { children: /* @__PURE__ */ f("pre", {
						className: "ahk-pre",
						children: c.prompt || s.detail.none
					}) })
				] }),
				!c.readonly && !k ? /* @__PURE__ */ f("div", {
					className: "ahk-foot",
					children: /* @__PURE__ */ f(n, {
						onClick: () => _(!0),
						"data-testid": "agent-edit",
						children: s.detail.edit
					})
				}) : null
			] }) : null,
			c && g ? /* @__PURE__ */ p("form", {
				onSubmit: M,
				"data-testid": "agent-form",
				children: [
					/* @__PURE__ */ p("label", {
						className: "ahk-field",
						children: [s.detail.description, /* @__PURE__ */ f("input", {
							type: "text",
							value: v.description,
							onChange: (e) => y({
								...v,
								description: e.target.value
							}),
							"data-testid": "agent-field-description"
						})]
					}),
					/* @__PURE__ */ p("label", {
						className: "ahk-field",
						children: [s.detail.model, /* @__PURE__ */ f("input", {
							type: "text",
							value: v.model,
							onChange: (e) => y({
								...v,
								model: e.target.value
							}),
							"data-testid": "agent-field-model"
						})]
					}),
					/* @__PURE__ */ p("label", {
						className: "ahk-field",
						children: [s.detail.prompt, /* @__PURE__ */ f("textarea", {
							value: v.prompt,
							onChange: (e) => y({
								...v,
								prompt: e.target.value
							}),
							"data-testid": "agent-field-prompt"
						})]
					}),
					c.format === "json" ? /* @__PURE__ */ p(d, { children: [/* @__PURE__ */ p("fieldset", {
						className: "ahk-checks",
						children: [/* @__PURE__ */ f("legend", { children: s.detail.tools }), N.map((e) => /* @__PURE__ */ p("label", { children: [/* @__PURE__ */ f("input", {
							type: "checkbox",
							checked: v.tools.includes(e),
							onChange: (t) => y({
								...v,
								tools: t.target.checked ? [...v.tools, e] : v.tools.filter((t) => t !== e)
							}),
							"data-testid": `agent-tool-${e}`
						}), /* @__PURE__ */ f("span", {
							className: "ahk-mono",
							children: e
						})] }, e))]
					}), /* @__PURE__ */ p("label", {
						className: "ahk-field",
						children: [s.detail.otherTool, /* @__PURE__ */ f("input", {
							type: "text",
							value: v.extra,
							onChange: (e) => y({
								...v,
								extra: e.target.value
							}),
							"data-testid": "agent-field-extra"
						})]
					})] }) : /* @__PURE__ */ f("p", {
						className: "ahk-note",
						children: s.detail.markdownTools
					}),
					/* @__PURE__ */ p("div", {
						className: "ahk-foot",
						children: [/* @__PURE__ */ f(n, {
							type: "submit",
							primary: !0,
							busy: x,
							"data-testid": "agent-save",
							children: x ? s.detail.saving : s.detail.save
						}), /* @__PURE__ */ f(n, {
							type: "button",
							onClick: () => void O().then(() => _(!1)),
							"data-testid": "agent-cancel",
							children: s.detail.cancel
						})]
					})
				]
			}) : null,
			/* @__PURE__ */ f("h3", { children: s.detail.tagsHeading }),
			/* @__PURE__ */ f("p", { children: t.tags.map((e) => /* @__PURE__ */ p("span", {
				className: "ahk-chip",
				children: [e, /* @__PURE__ */ f("button", {
					type: "button",
					className: "ahk-chipbtn",
					"aria-label": s.detail.tagRemove(e),
					onClick: () => void F(t.tags.filter((t) => t !== e)),
					"data-testid": `agent-tag-remove-${e}`,
					children: "×"
				})]
			}, e)) }),
			/* @__PURE__ */ p("form", {
				className: "ahk-bar",
				onSubmit: P,
				children: [/* @__PURE__ */ f("input", {
					type: "text",
					value: T,
					maxLength: 32,
					placeholder: s.detail.tagPlaceholder,
					"aria-label": s.detail.tagPlaceholder,
					onChange: (e) => D(e.target.value),
					"data-testid": "agent-tag-input"
				}), /* @__PURE__ */ f(n, {
					type: "submit",
					"data-testid": "agent-tag-add",
					children: s.detail.tagAdd
				})]
			}),
			/* @__PURE__ */ f("p", {
				className: "ahk-note",
				children: s.detail.tagsNote
			})
		]
	});
}
function F({ rows: e, problems: n, project: r, selected: i, onSelect: a }) {
	let o = E(), [s, l] = u(""), [d, m] = u(""), h = c(() => Array.from(new Set(e.map((e) => e.origin))).sort(), [e]), g = c(() => Array.from(new Set(e.flatMap((e) => e.tags))).sort(), [e]), _ = e.filter((e) => (!s || e.origin === s) && (!d || e.tags.includes(d)));
	return /* @__PURE__ */ p("div", {
		className: "ahk-card",
		children: [
			/* @__PURE__ */ f("h2", { children: o.list.heading }),
			/* @__PURE__ */ p("div", {
				className: "ahk-bar",
				children: [
					/* @__PURE__ */ p("label", {
						className: "ahk-note",
						children: [
							o.list.filterOrigin,
							" ",
							/* @__PURE__ */ p("select", {
								className: "ahk-select",
								value: s,
								onChange: (e) => l(e.target.value),
								"data-testid": "agent-filter-origin",
								children: [/* @__PURE__ */ f("option", {
									value: "",
									children: o.list.all
								}), h.map((e) => /* @__PURE__ */ f("option", {
									value: e,
									children: o.origin[e] ?? e
								}, e))]
							})
						]
					}),
					/* @__PURE__ */ p("label", {
						className: "ahk-note",
						children: [
							o.list.filterTag,
							" ",
							/* @__PURE__ */ p("select", {
								className: "ahk-select",
								value: d,
								onChange: (e) => m(e.target.value),
								"data-testid": "agent-filter-tag",
								children: [/* @__PURE__ */ f("option", {
									value: "",
									children: o.list.all
								}), g.map((e) => /* @__PURE__ */ f("option", {
									value: e,
									children: e
								}, e))]
							})
						]
					}),
					/* @__PURE__ */ f("span", {
						className: "ahk-note ahk-grow",
						children: o.list.pickOne
					})
				]
			}),
			e.length === 0 ? /* @__PURE__ */ f("p", {
				className: "ahk-muted",
				children: r ? o.list.emptyInProject : o.list.empty
			}) : null,
			e.length > 0 ? /* @__PURE__ */ p("table", {
				className: "ahk-table",
				"data-testid": "agent-table",
				children: [/* @__PURE__ */ f("thead", { children: /* @__PURE__ */ p("tr", { children: [
					/* @__PURE__ */ f("th", {
						scope: "col",
						children: o.list.name
					}),
					/* @__PURE__ */ f("th", {
						scope: "col",
						children: o.list.status
					}),
					/* @__PURE__ */ f("th", {
						scope: "col",
						children: o.list.origin
					}),
					/* @__PURE__ */ f("th", {
						scope: "col",
						children: o.list.model
					}),
					/* @__PURE__ */ f("th", {
						scope: "col",
						children: o.list.lastActive
					}),
					/* @__PURE__ */ f("th", {
						scope: "col",
						children: o.list.runs
					}),
					/* @__PURE__ */ f("th", {
						scope: "col",
						children: o.list.tags
					})
				] }) }), /* @__PURE__ */ f("tbody", { children: _.map((e) => {
					let n = function(e, t) {
						return e.defined ? e.running ? {
							label: t.state.running,
							variant: "ok"
						} : e.dormant ? {
							label: t.state.dormant,
							variant: "warn"
						} : {
							label: t.state.idle,
							variant: "muted"
						} : {
							label: t.state.undefined,
							variant: "err"
						};
					}(e, o);
					return /* @__PURE__ */ p("tr", {
						"aria-selected": i === e.name,
						"data-testid": `agent-row-${e.name}`,
						children: [
							/* @__PURE__ */ f("td", { children: /* @__PURE__ */ f("button", {
								type: "button",
								className: "ahk-rowbtn",
								onClick: () => a(e),
								"aria-current": i === e.name ? "true" : void 0,
								"data-testid": `agent-open-${e.name}`,
								children: e.name
							}) }),
							/* @__PURE__ */ f("td", {
								className: "ahk-nowrap",
								children: /* @__PURE__ */ f(t, {
									variant: n.variant,
									"data-testid": `agent-state-${e.name}`,
									children: n.label
								})
							}),
							/* @__PURE__ */ f("td", { children: o.origin[e.origin] ?? e.origin }),
							/* @__PURE__ */ f("td", {
								className: "ahk-mono",
								children: e.model
							}),
							/* @__PURE__ */ f("td", {
								className: "ahk-nowrap",
								children: O(e.last_active, o)
							}),
							/* @__PURE__ */ f("td", {
								className: "ahk-nowrap",
								children: e.run_count
							}),
							/* @__PURE__ */ f("td", { children: e.tags.map((e) => /* @__PURE__ */ f("span", {
								className: "ahk-chip",
								children: e
							}, e)) })
						]
					}, `${e.origin}:${e.name}`);
				}) })]
			}) : null,
			/* @__PURE__ */ f("p", {
				className: "ahk-note",
				"data-testid": "ledger-note",
				children: o.list.ledgerNote
			}),
			n.length ? /* @__PURE__ */ p("details", { children: [/* @__PURE__ */ p("summary", {
				className: "ahk-warn",
				children: [
					o.list.problems,
					" (",
					n.length,
					")"
				]
			}), /* @__PURE__ */ f("ul", {
				className: "ahk-mono",
				children: n.map((e) => /* @__PURE__ */ p("li", { children: [
					e.name,
					": ",
					e.reason
				] }, e.name))
			})] }) : null
		]
	});
}
// src/KitPanel.tsx
var I = "nothing-chosen", L = {
	missing: "muted",
	unfinished: "warn",
	installed: "ok",
	changed: "warn"
}, R = (e) => e === "missing" || e === "unfinished";
function z({ client: e, onInstalled: i }) {
	let a = E(), [s, c] = u(null), [l, m] = u([]), [h, g] = u([]), [_, v] = u(null), [y, x] = u(null), [S, C] = u(!1), [w, T] = u(null), D = async () => {
		x(null);
		try {
			c(await e.kit());
		} catch (e) {
			x(e ?? /* @__PURE__ */ Error("unknown"));
		}
	};
	o(() => {
		D();
	}, [e]), o(() => {
		let t = !1;
		if (!l.length) v(null);
		else return e.plan(l).then((e) => {
			t || v(e);
		}).catch((e) => {
			t || x(e ?? /* @__PURE__ */ Error("unknown"));
		}), () => {
			t = !0;
		};
	}, [e, l]);
	let O = (e, t) => {
		T(null), m((n) => t ? Array.from(/* @__PURE__ */ new Set([...n, e])) : n.filter((t) => t !== e));
	}, k = async () => {
		if (!l.length) x(I);
		else {
			C(!0), x(null);
			try {
				let t = await e.install(l, h.filter((e) => l.includes(e)));
				T(t), m([]), g([]), await D(), i();
			} catch (e) {
				x(e ?? /* @__PURE__ */ Error("unknown"));
			} finally {
				C(!1);
			}
		}
	}, A = _ ?? [], j = new Set(A.map((e) => e.name)), M = l.length > 0 && _ !== null && j.size === l.length && l.every((e) => j.has(e)), N = w?.failed ?? [], P = N.filter((e) => e.other), F = Array.from(new Set(N.filter((e) => !e.other).map((e) => b(e.thrown, a).message))), z = (e) => N.some((t) => !t.stays && s?.find((e) => e.name === t.name)?.state === e);
	return /* @__PURE__ */ p("div", {
		className: "ahk-card",
		"data-testid": "kit-panel",
		children: [
			/* @__PURE__ */ f("h2", { children: a.kit.heading }),
			/* @__PURE__ */ f("p", {
				className: "ahk-muted",
				children: a.kit.intro
			}),
			/* @__PURE__ */ f("p", {
				className: "ahk-muted",
				"data-testid": "kit-crew-note",
				children: a.kit.crewNote
			}),
			y ? /* @__PURE__ */ f("p", {
				className: "ahk-notice",
				"data-tone": "error",
				role: "alert",
				"data-testid": "kit-error",
				children: y === I ? a.kit.nothingChosen : b(y, a).message
			}) : null,
			!s && !y ? /* @__PURE__ */ f("p", {
				className: "ahk-muted",
				children: a.loading
			}) : null,
			s ? /* @__PURE__ */ p(d, { children: [
				/* @__PURE__ */ f("div", {
					className: "ahk-bar",
					children: /* @__PURE__ */ f(n, {
						onClick: () => m(s.filter((e) => R(e.state)).map((e) => e.name)),
						"data-testid": "kit-select-missing",
						children: s.some((e) => e.state === "unfinished") ? a.kit.selectToInstall : a.kit.selectMissing
					})
				}),
				s.map((e) => /* @__PURE__ */ p("div", {
					className: "ahk-kitrow",
					"data-picked": l.includes(e.name) ? "true" : "false",
					"data-testid": `kit-row-${e.name}`,
					children: [
						/* @__PURE__ */ f("input", {
							type: "checkbox",
							checked: l.includes(e.name),
							onChange: (t) => O(e.name, t.target.checked),
							"aria-label": `${a.kit.select} ${e.name}`,
							"data-testid": `kit-pick-${e.name}`
						}),
						/* @__PURE__ */ f("span", {
							className: "ahk-kitname",
							children: e.name
						}),
						/* @__PURE__ */ f(t, {
							variant: L[e.state],
							"data-testid": `kit-state-${e.name}`,
							children: a.kit[e.state]
						}),
						/* @__PURE__ */ f("span", {
							className: "ahk-kitabout",
							children: e.description
						}),
						R(e.state) ? null : /* @__PURE__ */ p("label", {
							className: "ahk-note",
							style: { gridColumn: 2 },
							children: [
								/* @__PURE__ */ f("input", {
									type: "checkbox",
									checked: h.includes(e.name),
									onChange: (t) => g((n) => t.target.checked ? [...n, e.name] : n.filter((t) => t !== e.name)),
									"data-testid": `kit-overwrite-${e.name}`
								}),
								" ",
								a.kit.overwrite
							]
						}),
						e.state === "unfinished" ? /* @__PURE__ */ f("span", {
							className: "ahk-note",
							style: { gridColumn: 2 },
							"data-testid": `kit-hint-${e.name}`,
							children: a.kit.unfinishedHint
						}) : null,
						e.tools.some((e) => e.startsWith("@")) ? /* @__PURE__ */ f("span", {
							className: "ahk-note",
							style: { gridColumn: 2 },
							"data-testid": `kit-crew-row-note-${e.name}`,
							children: a.kit.crewRowNote
						}) : null
					]
				}, e.name)),
				/* @__PURE__ */ p("div", {
					className: "ahk-plan",
					children: [
						/* @__PURE__ */ f("h3", { children: a.kit.preview }),
						l.length ? null : /* @__PURE__ */ f("p", {
							className: "ahk-muted",
							children: a.kit.previewEmpty
						}),
						l.length && !M && !y ? /* @__PURE__ */ f("p", {
							className: "ahk-muted",
							children: a.loading
						}) : null,
						A.map((e) => /* @__PURE__ */ p("details", {
							className: "ahk-planfile",
							"data-testid": `kit-plan-${e.name}`,
							children: [/* @__PURE__ */ p("summary", { children: [
								/* @__PURE__ */ f("span", {
									className: "ahk-mono",
									children: e.path
								}),
								" —",
								" ",
								e.exists ? h.includes(e.name) ? `${a.kit.exists}: ${a.kit.overwrite}` : `${a.kit.exists}: ${a.kit.willSkip}` : e.unfinished ? a.kit.willFill : a.kit.willWrite
							] }), /* @__PURE__ */ f(r, {
								content: `\`\`\`json
${e.content}
\`\`\``,
								readOnlyCode: !0
							})]
						}, e.name))
					]
				}),
				/* @__PURE__ */ p("div", {
					className: "ahk-foot",
					children: [/* @__PURE__ */ f(n, {
						primary: !0,
						busy: S,
						disabled: !M,
						onClick: () => void k(),
						"data-testid": "kit-install",
						children: S ? a.kit.installing : a.kit.install
					}), /* @__PURE__ */ f("span", {
						className: "ahk-note",
						children: a.kit.afterInstall
					})]
				}),
				N.length ? /* @__PURE__ */ p("div", {
					className: "ahk-notice",
					"data-tone": "error",
					role: "alert",
					"data-testid": "kit-failed",
					children: [
						/* @__PURE__ */ p("p", { children: [
							a.kit.failed,
							": ",
							N.map((e) => e.name).join(", ")
						] }),
						P.map((e) => /* @__PURE__ */ p("p", { children: [
							/* @__PURE__ */ f("span", {
								className: "ahk-mono",
								children: e.name
							}),
							": ",
							a.kit.twin(e.other ?? "")
						] }, e.name)),
						F.map((e) => /* @__PURE__ */ f("p", { children: e }, e)),
						z("unfinished") ? /* @__PURE__ */ f("p", { children: a.kit.hintUnfinished }) : null,
						z("changed") ? /* @__PURE__ */ f("p", { children: a.kit.hintChanged }) : null
					]
				}) : null,
				w && (w.written.length || w.skipped.length) ? /* @__PURE__ */ p("div", {
					className: "ahk-notice",
					"data-tone": "ok",
					role: "status",
					"data-testid": "kit-result",
					children: [
						/* @__PURE__ */ f("p", { children: a.kit.done }),
						/* @__PURE__ */ p("p", { children: [
							a.kit.written,
							": ",
							w.written.length ? w.written.map((e) => e.name).join(", ") : a.detail.none
						] }),
						/* @__PURE__ */ p("p", { children: [
							a.kit.skipped,
							": ",
							w.skipped.length ? w.skipped.map((e) => e.name).join(", ") : a.detail.none
						] })
					]
				}) : null
			] }) : null
		]
	});
}
// src/layout.ts
var B = {
	width: 264,
	height: 60,
	gapX: 56,
	gapY: 14,
	pad: 16,
	markX: 22,
	textX: 42,
	textRight: 12,
	labelY: 25,
	sublabelY: 44
}, V = .52, H = B.width - B.textX - B.textRight, U = Math.floor(H / (13 * V)), ee = Math.floor(H / (11 * V)), W = "…", G = 2;
function K(e) {
	let t = e.codePointAt(0) ?? 0;
	return t < 128 ? /[ijlI.,:;'!| ftr()[\]/\\-]/.test(e) ? 1 : /[mwMW@%&]/.test(e) ? 1.8 : /[A-Z]/.test(e) ? 1.4 : 1.1 : t >= 65377 && t <= 65439 ? 1 : 2;
}
function q(e) {
	return e.replace(/\s+/g, " ").trim();
}
function J(e) {
	let t = 0;
	for (let n of q(e)) t += K(n);
	return t;
}
function te(e, t) {
	let n = q(e);
	if (J(n) <= t) return n;
	let r = t - G, i = 0, a = "";
	for (let e of n) {
		let t = K(e);
		if (i + t > r) break;
		i += t, a += e;
	}
	return a.trimEnd() + W;
}
function Y(e, t) {
	return Number(t.state === "running") - Number(e.state === "running") || (X(t.started) ?? -1e400) - (X(e.started) ?? -1e400) || (e.id < t.id ? -1 : +(e.id > t.id));
}
function X(e) {
	if (!e) return null;
	let t = Date.parse(e);
	return Number.isNaN(t) ? null : t;
}
function ne(e, t) {
	let n = new Set(e.map((e) => e.id)), r = /* @__PURE__ */ new Map();
	for (let e of t) e.from !== e.to && n.has(e.from) && n.has(e.to) && !r.has(e.to) && r.set(e.to, e.from);
	let i = /* @__PURE__ */ new Set();
	for (let e of [...n].sort()) {
		let t = /* @__PURE__ */ new Set(), n = e;
		for (; n !== void 0 && !i.has(n);) {
			if (t.has(n)) {
				r.delete(n);
				break;
			}
			t.add(n), n = r.get(n);
		}
		for (let e of t) i.add(e);
	}
	return r;
}
function re(e, t) {
	let n = /* @__PURE__ */ new Map(), r = /* @__PURE__ */ new Map(), i = e.filter((t, n) => e.findIndex((e) => e.id === t.id) === n);
	if (!i.length) return {
		width: 0,
		height: 0,
		at: n,
		depth: r
	};
	let a = ne(i, t), o = /* @__PURE__ */ new Map(), s = [];
	for (let e of i) {
		let t = a.get(e.id);
		t === void 0 ? s.push(e) : o.set(t, [...o.get(t) ?? [], e]);
	}
	s.sort(Y);
	for (let e of o.values()) e.sort(Y);
	let c = /* @__PURE__ */ new Map(), l = 0, u = 0, d = s.map((e) => ({
		node: e,
		depth: 0,
		done: !1
	})).reverse();
	for (; d.length;) {
		let e = d[d.length - 1], t = o.get(e.node.id) ?? [];
		if (!e.done && t.length) {
			e.done = !0;
			for (let n = t.length - 1; n >= 0; n--) d.push({
				node: t[n],
				depth: e.depth + 1,
				done: !1
			});
		} else d.pop(), r.set(e.node.id, e.depth), u = Math.max(u, e.depth), t.length ? c.set(e.node.id, ((c.get(t[0].id) ?? 0) + (c.get(t[t.length - 1].id) ?? 0)) / 2) : c.set(e.node.id, l++);
	}
	for (let e of i) n.set(e.id, {
		x: B.pad + (r.get(e.id) ?? 0) * (B.width + B.gapX),
		y: B.pad + (c.get(e.id) ?? 0) * (B.height + B.gapY),
		width: B.width,
		height: B.height
	});
	return {
		width: B.pad * 2 + (u + 1) * B.width + u * B.gapX,
		height: B.pad * 2 + l * B.height + Math.max(l - 1, 0) * B.gapY,
		at: n,
		depth: r
	};
}
// src/LiveGraph.tsx
var ie = 2e3, ae = 6e3, oe = 700, se = [
	"running",
	"idle",
	"done"
];
function ce() {
	try {
		return typeof window < "u" && typeof window.matchMedia == "function" && window.matchMedia("(prefers-reduced-motion: reduce)").matches;
	} catch {
		return !1;
	}
}
function le(e) {
	return e === "running" ? "ok" : e === "done" ? "muted" : "aim";
}
function ue({ state: e, cx: t, cy: n }) {
	return e === "running" ? /* @__PURE__ */ f("circle", {
		className: "ahk-mark",
		"data-mark": "running",
		cx: t,
		cy: n,
		r: 5
	}) : e === "idle" ? /* @__PURE__ */ f("circle", {
		className: "ahk-mark",
		"data-mark": "idle",
		cx: t,
		cy: n,
		r: 4.25
	}) : /* @__PURE__ */ f("path", {
		className: "ahk-mark",
		"data-mark": "done",
		d: `M ${t - 4.5} ${n + .5} L ${t - 1.25} ${n + 3.75} L ${t + 4.75} ${n - 3.5}`
	});
}
function de({ client: e, project: r, shown: i, pollMs: m = ie }) {
	let h = E(), [g, _] = u(null), [v, y] = u(null), [x, S] = u(null), [C, w] = u("recent"), [T] = u(ce), D = l(null), k = l(/* @__PURE__ */ new Map()), A = l(/* @__PURE__ */ new Map()), j = l(null), [, N] = u(0), P = l(null), F = () => typeof document > "u" || document.visibilityState !== "hidden", I = a(async () => {
		try {
			let t = await e.activity(r, D.current, C);
			D.current = t.now;
			let n = Date.now();
			for (let e of t.recent) k.current.set(e.to, n + ae);
			if (j.current) for (let e of t.nodes) j.current.has(e.id) || A.current.set(e.id, n + oe);
			j.current = new Set(t.nodes.map((e) => e.id));
			for (let e of [k.current, A.current]) for (let [t, r] of e) r <= n && e.delete(t);
			_(t), y(null);
		} catch (e) {
			y(e ?? /* @__PURE__ */ Error("unknown"));
		}
	}, [
		e,
		r,
		C
	]);
	o(() => {
		D.current = null, k.current.clear(), A.current.clear(), j.current = null, S(null), _(null);
	}, [r]), o(() => {
		A.current.clear(), j.current = null;
	}, [C]), o(() => {
		if (!i) return;
		let e = !1, t = () => {
			!e && F() && I();
		};
		t();
		let n = m > 0 ? window.setInterval(t, m) : 0, r = () => {
			document.visibilityState === "visible" && t();
		};
		document.addEventListener("visibilitychange", r);
		let a = m > 0 ? window.setInterval(() => N((e) => e + 1), 1e3) : 0;
		return () => {
			e = !0, n && window.clearInterval(n), a && window.clearInterval(a), document.removeEventListener("visibilitychange", r);
		};
	}, [
		i,
		I,
		m
	]), s(() => {
		for (let e of P.current?.querySelectorAll(".ahk-label, .ahk-sublabel") ?? []) e.removeAttribute("textLength"), e.removeAttribute("lengthAdjust"), typeof e.getComputedTextLength == "function" && e.getComputedTextLength() > H && (e.setAttribute("textLength", String(H)), e.setAttribute("lengthAdjust", "spacingAndGlyphs"));
	});
	let L = g?.nodes ?? [], R = g?.edges ?? [], z = c(() => re(L, R), [L, R]), V = c(() => new Map(L.map((e) => [e.id, e])), [L]), W = x ? V.get(x) ?? null : null, G = Date.now(), K = (e) => !T && (k.current.get(e) ?? 0) > G, q = (e) => !T && (A.current.get(e) ?? 0) > G, J = g?.hidden ?? 0, Y = g?.total ?? L.length, X = Math.max(1, Math.round((g?.window_seconds ?? 3600) / 60)), ne = Math.max(1, Math.round((m > 0 ? m : ie) / 1e3));
	return /* @__PURE__ */ p("div", {
		className: "ahk-card",
		children: [
			/* @__PURE__ */ p("div", {
				className: "ahk-livehead",
				children: [/* @__PURE__ */ p("div", {
					className: "ahk-grow",
					children: [/* @__PURE__ */ f("h2", { children: h.live.heading }), /* @__PURE__ */ f("p", {
						className: "ahk-muted",
						children: h.live.intro(ne)
					})]
				}), /* @__PURE__ */ p("div", {
					className: "ahk-seg",
					role: "group",
					"aria-label": h.live.showLabel,
					children: [/* @__PURE__ */ f("button", {
						type: "button",
						className: "ahk-segbtn",
						"aria-pressed": C === "recent",
						onClick: () => w("recent"),
						"data-testid": "live-show-recent",
						children: h.live.showRecent
					}), /* @__PURE__ */ f("button", {
						type: "button",
						className: "ahk-segbtn",
						"aria-pressed": C === "all",
						onClick: () => w("all"),
						"data-testid": "live-show-all",
						children: h.live.showAll
					})]
				})]
			}),
			g ? /* @__PURE__ */ p("div", {
				className: "ahk-stats",
				children: [/* @__PURE__ */ f("ul", {
					className: "ahk-counts",
					"aria-label": h.live.countsLabel,
					"data-testid": "live-counts",
					children: se.map((e) => /* @__PURE__ */ p("li", {
						className: "ahk-count",
						"data-state": e,
						"data-testid": `live-count-${e}`,
						children: [
							/* @__PURE__ */ f("svg", {
								className: "ahk-markicon",
								viewBox: "0 0 14 14",
								width: 14,
								height: 14,
								"aria-hidden": "true",
								children: /* @__PURE__ */ f(ue, {
									state: e,
									cx: 7,
									cy: 7
								})
							}),
							h.state[e],
							" ",
							/* @__PURE__ */ f("strong", { children: g.counts?.[e] ?? 0 })
						]
					}, e))
				}), /* @__PURE__ */ f("span", {
					className: "ahk-note",
					"data-testid": "live-updated",
					children: h.live.updatedAt(M(g.now, h))
				})]
			}) : null,
			g ? /* @__PURE__ */ p("p", {
				className: "ahk-note",
				"data-testid": "live-scope",
				children: [C === "recent" ? h.live.recentHint(X) : h.live.allHint(g.limit ?? L.length), J > 0 ? /* @__PURE__ */ p("span", {
					"data-testid": "live-hidden",
					children: [" ", h.live.hidden(J)]
				}) : null]
			}) : null,
			T ? /* @__PURE__ */ f("p", {
				className: "ahk-note",
				children: h.live.reduced
			}) : null,
			v ? /* @__PURE__ */ f("p", {
				className: "ahk-notice",
				"data-tone": "error",
				role: "alert",
				children: b(v, h).message
			}) : null,
			!g && !v ? /* @__PURE__ */ f("p", {
				className: "ahk-muted",
				children: h.loading
			}) : null,
			/* @__PURE__ */ p("div", {
				className: "ahk-layout",
				children: [/* @__PURE__ */ p("div", {
					className: "ahk-graphcol",
					children: [
						g && L.length === 0 ? /* @__PURE__ */ f("div", {
							className: "ahk-graphempty",
							"data-testid": "live-empty",
							children: Y === 0 ? /* @__PURE__ */ f("p", {
								className: "ahk-muted",
								children: h.live.empty
							}) : /* @__PURE__ */ p(d, { children: [/* @__PURE__ */ f("p", {
								className: "ahk-muted",
								children: h.live.emptyRecent
							}), C === "recent" ? /* @__PURE__ */ f(n, {
								onClick: () => w("all"),
								"data-testid": "live-empty-show-all",
								children: h.live.emptyRecentAction
							}) : null] })
						}) : null,
						L.length > 0 ? /* @__PURE__ */ f("div", {
							className: "ahk-graphwrap",
							role: "group",
							"aria-label": h.live.frameLabel,
							tabIndex: 0,
							"data-testid": "live-frame",
							children: /* @__PURE__ */ p("svg", {
								ref: P,
								className: "ahk-graph",
								width: z.width,
								height: z.height,
								viewBox: `0 0 ${z.width} ${z.height}`,
								role: "img",
								"aria-label": h.live.heading,
								"data-testid": "live-graph",
								"data-reduced-motion": T ? "true" : void 0,
								children: [R.map((e) => {
									let t = z.at.get(e.from), n = z.at.get(e.to);
									return !t || !n ? null : /* @__PURE__ */ f("path", {
										className: K(e.to) ? "ahk-edge ahk-flow" : "ahk-edge",
										"data-live": V.get(e.to)?.state === "running" ? "true" : void 0,
										"data-testid": "live-edge",
										d: function(e, t) {
											let n = e.x + e.width, r = e.y + e.height / 2, i = t.x, a = t.y + t.height / 2, o = Math.max((i - n) / 2, 12);
											return `M ${n} ${r} C ${n + o} ${r}, ${i - o} ${a}, ${i} ${a}`;
										}(t, n)
									}, `${e.from}->${e.to}`);
								}), L.map((e) => {
									let t = z.at.get(e.id);
									if (!t) return null;
									let n = e.agent || e.label || e.id, r = function(e, t) {
										let n = t.kind[e.kind] ?? e.kind;
										return e.kind === "subagent" ? e.task_preview || n : e.label && e.label !== e.agent && e.label !== e.id ? e.label : n;
									}(e, h), i = e.state === "running", a = t.x + B.markX, o = t.y + t.height / 2, s = () => S(e.id);
									return /* @__PURE__ */ p("g", {
										className: q(e.id) ? "ahk-cardg ahk-appear" : "ahk-cardg",
										children: [
											/* @__PURE__ */ f("title", { children: `${n}
${r}` }),
											/* @__PURE__ */ f("rect", {
												className: "ahk-node",
												"data-state": e.state,
												"data-kind": e.kind,
												"data-selected": x === e.id ? "true" : void 0,
												"data-testid": "live-node",
												x: t.x,
												y: t.y,
												width: t.width,
												height: t.height,
												rx: e.kind === "subagent" ? t.height / 2 : e.kind === "chat" ? 12 : 4,
												tabIndex: 0,
												role: "button",
												"aria-label": `${h.live.select(n)}: ${h.kind[e.kind] ?? e.kind}, ${h.state[e.state]}`,
												onClick: s,
												onKeyDown: (e) => {
													(e.key === "Enter" || e.key === " ") && (e.preventDefault(), s());
												}
											}),
											i && !T ? /* @__PURE__ */ f("circle", {
												className: "ahk-ring ahk-pulse",
												cx: a,
												cy: o,
												r: 5
											}) : null,
											/* @__PURE__ */ f(ue, {
												state: e.state,
												cx: a,
												cy: o
											}),
											/* @__PURE__ */ f("text", {
												className: "ahk-label",
												x: t.x + B.textX,
												y: t.y + B.labelY,
												children: te(n, U)
											}),
											/* @__PURE__ */ f("text", {
												className: "ahk-sublabel",
												x: t.x + B.textX,
												y: t.y + B.sublabelY,
												children: te(r, ee)
											})
										]
									}, e.id);
								})]
							})
						}) : null,
						/* @__PURE__ */ p("ul", {
							className: "ahk-legend",
							"aria-label": h.live.legend,
							children: [
								se.map((e) => /* @__PURE__ */ p("li", { children: [/* @__PURE__ */ f("svg", {
									className: "ahk-markicon",
									viewBox: "0 0 14 14",
									width: 14,
									height: 14,
									"aria-hidden": "true",
									children: /* @__PURE__ */ f(ue, {
										state: e,
										cx: 7,
										cy: 7
									})
								}), h.state[e]] }, e)),
								/* @__PURE__ */ f("li", { children: h.live.legendChat }),
								/* @__PURE__ */ f("li", { children: h.live.legendSub }),
								/* @__PURE__ */ f("li", { children: h.live.legendEdge })
							]
						})
					]
				}), /* @__PURE__ */ p("aside", {
					className: "ahk-card ahk-inset",
					"aria-live": "polite",
					"data-testid": "live-detail",
					children: [/* @__PURE__ */ f("h2", { children: h.live.detail }), W ? /* @__PURE__ */ f(et, {
						node: W,
						nodes: L,
						words: h
					}) : /* @__PURE__ */ f("p", {
						className: "ahk-muted",
						children: h.live.pickNode
					})]
				})]
			}),
			/* @__PURE__ */ f("h3", { children: h.live.tableLabel }),
			/* @__PURE__ */ p("table", {
				className: "ahk-table",
				"aria-label": h.live.tableLabel,
				"data-testid": "live-table",
				children: [/* @__PURE__ */ f("thead", { children: /* @__PURE__ */ p("tr", { children: [
					/* @__PURE__ */ f("th", {
						scope: "col",
						children: h.list.name
					}),
					/* @__PURE__ */ f("th", {
						scope: "col",
						children: h.live.kind
					}),
					/* @__PURE__ */ f("th", {
						scope: "col",
						children: h.live.agent
					}),
					/* @__PURE__ */ f("th", {
						scope: "col",
						children: h.live.state
					}),
					/* @__PURE__ */ f("th", {
						scope: "col",
						children: h.live.started
					})
				] }) }), /* @__PURE__ */ f("tbody", { children: L.map((e) => /* @__PURE__ */ p("tr", {
					"aria-selected": x === e.id,
					children: [
						/* @__PURE__ */ f("td", { children: /* @__PURE__ */ f("button", {
							type: "button",
							className: "ahk-rowbtn",
							onClick: () => S(e.id),
							"data-testid": `live-row-${e.id}`,
							children: e.label
						}) }),
						/* @__PURE__ */ f("td", {
							className: "ahk-nowrap",
							children: h.kind[e.kind] ?? e.kind
						}),
						/* @__PURE__ */ f("td", { children: e.agent }),
						/* @__PURE__ */ f("td", {
							className: "ahk-nowrap",
							children: /* @__PURE__ */ f(t, {
								variant: le(e.state),
								children: h.state[e.state]
							})
						}),
						/* @__PURE__ */ f("td", {
							className: "ahk-nowrap",
							children: O(e.started, h)
						})
					]
				}, e.id)) })]
			}),
			R.length ? /* @__PURE__ */ p("table", {
				className: "ahk-table",
				"aria-label": h.live.edgesLabel,
				children: [/* @__PURE__ */ f("thead", { children: /* @__PURE__ */ p("tr", { children: [
					/* @__PURE__ */ f("th", {
						scope: "col",
						children: h.live.from
					}),
					/* @__PURE__ */ f("th", {
						scope: "col",
						children: h.live.to
					}),
					/* @__PURE__ */ f("th", {
						scope: "col",
						children: h.live.at
					})
				] }) }), /* @__PURE__ */ f("tbody", { children: R.map((e) => /* @__PURE__ */ p("tr", { children: [
					/* @__PURE__ */ f("td", { children: V.get(e.from)?.label ?? e.from }),
					/* @__PURE__ */ f("td", { children: V.get(e.to)?.label ?? e.to }),
					/* @__PURE__ */ f("td", {
						className: "ahk-nowrap",
						children: O(e.at, h)
					})
				] }, `${e.from}->${e.to}`)) })]
			}) : null
		]
	});
}
function et({ node: e, nodes: n, words: r }) {
	let i = n.filter((t) => t.agent === e.agent && t.state === "running");
	return /* @__PURE__ */ p("dl", { children: [
		/* @__PURE__ */ f("dt", {
			className: "ahk-note",
			children: r.list.name
		}),
		/* @__PURE__ */ f("dd", { children: e.label }),
		/* @__PURE__ */ f("dt", {
			className: "ahk-note",
			children: r.live.kind
		}),
		/* @__PURE__ */ f("dd", { children: r.kind[e.kind] ?? e.kind }),
		/* @__PURE__ */ f("dt", {
			className: "ahk-note",
			children: r.live.agent
		}),
		/* @__PURE__ */ f("dd", { children: e.agent || r.detail.none }),
		/* @__PURE__ */ f("dt", {
			className: "ahk-note",
			children: r.live.state
		}),
		/* @__PURE__ */ f("dd", { children: /* @__PURE__ */ f(t, {
			variant: le(e.state),
			children: r.state[e.state]
		}) }),
		/* @__PURE__ */ f("dt", {
			className: "ahk-note",
			children: r.live.started
		}),
		/* @__PURE__ */ f("dd", { children: O(e.started, r) }),
		/* @__PURE__ */ f("dt", {
			className: "ahk-note",
			children: r.live.updated
		}),
		/* @__PURE__ */ f("dd", { children: O(e.updated, r) }),
		e.project ? /* @__PURE__ */ p(d, { children: [/* @__PURE__ */ f("dt", {
			className: "ahk-note",
			children: r.live.project
		}), /* @__PURE__ */ f("dd", {
			className: "ahk-mono",
			children: e.project
		})] }) : null,
		e.task_preview ? /* @__PURE__ */ p(d, { children: [/* @__PURE__ */ f("dt", {
			className: "ahk-note",
			children: r.live.task
		}), /* @__PURE__ */ f("dd", {
			"data-testid": "live-task",
			children: e.task_preview
		})] }) : null,
		/* @__PURE__ */ f("dt", {
			className: "ahk-note",
			children: r.live.sessions
		}),
		/* @__PURE__ */ f("dd", { children: i.length ? i.map((e) => e.label).join(", ") : r.detail.none })
	] });
}
// src/request.ts
var tt = "https://github.com/Sibakeny/agent-harness-kit/issues/new", nt = [
	7,
	30,
	90
], Z = (e) => e.cost + e.estimated;
function Q(e, t) {
	if (Z(e) === 0) return t.spend.noAmount;
	let n = A(Z(e), t);
	return e.estimated > 0 ? t.spend.about(n) : n;
}
function rt(e, t) {
	let n = Z(e) > 0 ? Q(e, t) : "", r = e.credits > 0 ? t.spend.inCredits(j(e.credits, t)) : "";
	return n && r ? t.spend.both(n, r) : n || r || t.spend.noAmount;
}
function it({ client: e, project: t, shown: r, known: i, onOpen: s }) {
	let c = E(), [m, h] = u(30), [g, _] = u(null), [v, y] = u(null), [x, S] = u(!1), C = l(0), w = a(async () => {
		let n = ++C.current;
		S(!0);
		try {
			let r = await e.spend(t, m);
			if (n !== C.current) return;
			_(r), y(null);
		} catch (e) {
			if (n !== C.current) return;
			_(null), y(e ?? /* @__PURE__ */ Error("unknown"));
		} finally {
			n === C.current && S(!1);
		}
	}, [
		e,
		t,
		m
	]);
	o(() => {
		r && w();
	}, [r, w]);
	let T = g && g.days === m && g.project === t ? g : null, D = T?.total, M = D ? Z(D) > 0 : !1, N = D ? D.credits > 0 : !1, P = T ? T.problems.length > 0 && !T.recorded : !1, F = (e) => {
		let [t, n] = M ? [Z(e), D ? Z(D) : 0] : [e.credits, D?.credits ?? 0];
		return t > 0 && n > 0 ? t / n : null;
	};
	return /* @__PURE__ */ p("div", {
		className: "ahk-card",
		"data-testid": "spend-panel",
		children: [
			/* @__PURE__ */ p("div", {
				className: "ahk-livehead",
				children: [
					/* @__PURE__ */ p("div", {
						className: "ahk-grow",
						children: [/* @__PURE__ */ f("h2", { children: c.spend.heading }), /* @__PURE__ */ f("p", {
							className: "ahk-note",
							children: c.spend.intro
						})]
					}),
					/* @__PURE__ */ f("div", {
						className: "ahk-seg",
						role: "group",
						"aria-label": c.spend.period,
						children: nt.map((e) => /* @__PURE__ */ f("button", {
							type: "button",
							className: "ahk-segbtn",
							"aria-pressed": m === e,
							onClick: () => h(e),
							"data-testid": `spend-days-${e}`,
							children: c.spend.days(e)
						}, e))
					}),
					/* @__PURE__ */ f(n, {
						onClick: () => void w(),
						busy: x,
						"data-testid": "spend-reload",
						children: c.reload
					})
				]
			}),
			v ? /* @__PURE__ */ f("p", {
				className: "ahk-notice",
				"data-tone": "error",
				role: "alert",
				children: b(v, c).message
			}) : null,
			!T && !v ? /* @__PURE__ */ f("p", {
				className: "ahk-muted",
				children: c.loading
			}) : null,
			T && D ? /* @__PURE__ */ p(d, { children: [
				T.agents.length ? /* @__PURE__ */ p(d, { children: [
					/* @__PURE__ */ p("dl", {
						className: "ahk-sums",
						"data-testid": "spend-total",
						children: [
							M || !N ? /* @__PURE__ */ p("div", { children: [/* @__PURE__ */ f("dt", { children: c.spend.dollars }), /* @__PURE__ */ f("dd", { children: Q(D, c) })] }) : null,
							N ? /* @__PURE__ */ p("div", { children: [/* @__PURE__ */ f("dt", { children: c.spend.credits }), /* @__PURE__ */ f("dd", { children: j(D.credits, c) })] }) : null,
							/* @__PURE__ */ p("div", { children: [/* @__PURE__ */ f("dt", { children: c.spend.turns }), /* @__PURE__ */ f("dd", { children: D.turns.toLocaleString(c.locale) })] })
						]
					}),
					D.estimated > 0 ? /* @__PURE__ */ p("div", {
						className: "ahk-note",
						"data-testid": "spend-estimated",
						children: [/* @__PURE__ */ f("p", { children: c.spend.estimatedNote(A(D.estimated, c)) }), /* @__PURE__ */ p("details", {
							className: "ahk-parts",
							children: [/* @__PURE__ */ f("summary", { children: c.spend.estimateHow }), /* @__PURE__ */ f("p", { children: c.spend.estimateWhy })]
						})]
					}) : null,
					D.unpriced > 0 ? /* @__PURE__ */ f("p", {
						className: "ahk-note",
						"data-testid": "spend-unpriced",
						children: c.spend.unpricedNote(D.unpriced)
					}) : null,
					N ? /* @__PURE__ */ f("p", {
						className: "ahk-note",
						"data-testid": "spend-credits-note",
						children: c.spend.creditsNote
					}) : null,
					/* @__PURE__ */ f("div", {
						className: "ahk-scroll",
						role: "region",
						"aria-label": c.spend.tableLabel,
						tabIndex: 0,
						"data-testid": "spend-scroll",
						children: /* @__PURE__ */ p("table", {
							className: "ahk-table",
							"data-testid": "spend-table",
							children: [/* @__PURE__ */ f("thead", { children: /* @__PURE__ */ p("tr", { children: [
								/* @__PURE__ */ f("th", {
									scope: "col",
									children: c.list.name
								}),
								/* @__PURE__ */ f("th", {
									scope: "col",
									children: M && N ? c.spend.shareDollars : c.spend.share
								}),
								M || !N ? /* @__PURE__ */ f("th", {
									scope: "col",
									className: "ahk-num",
									children: c.spend.dollars
								}) : null,
								N ? /* @__PURE__ */ f("th", {
									scope: "col",
									className: "ahk-num",
									children: c.spend.credits
								}) : null,
								/* @__PURE__ */ f("th", {
									scope: "col",
									className: "ahk-num",
									children: c.spend.turns
								}),
								/* @__PURE__ */ f("th", {
									scope: "col",
									className: "ahk-num",
									children: c.spend.perTurn
								}),
								/* @__PURE__ */ f("th", {
									scope: "col",
									className: "ahk-num",
									children: c.spend.tokens
								}),
								/* @__PURE__ */ f("th", {
									scope: "col",
									children: c.list.lastActive
								})
							] }) }), /* @__PURE__ */ f("tbody", { children: T.agents.map((e) => /* @__PURE__ */ p("tr", {
								"data-testid": `spend-row-${e.name || "unnamed"}`,
								children: [
									/* @__PURE__ */ p("td", {
										className: "ahk-who",
										children: [e.name && i.has(e.name) ? /* @__PURE__ */ f("button", {
											type: "button",
											className: "ahk-rowbtn",
											onClick: () => s(e.name),
											"data-testid": `spend-open-${e.name}`,
											children: e.name
										}) : /* @__PURE__ */ f("span", {
											title: c.spend.notListed,
											children: e.name || c.spend.unnamed
										}), /* @__PURE__ */ p("details", {
											className: "ahk-parts",
											children: [
												/* @__PURE__ */ p("summary", { children: [c.spend.parts, /* @__PURE__ */ f("span", {
													className: "ahk-hidden",
													children: c.spend.partsOf(e.name || c.spend.unnamed)
												})] }),
												/* @__PURE__ */ f(st, {
													title: c.spend.uses,
													parts: e.uses,
													label: (e) => function(e, t) {
														return Object.hasOwn(t.spend.use, e) ? t.spend.use[e] : e || t.spend.unknown;
													}(e, c),
													words: c
												}),
												/* @__PURE__ */ f(st, {
													title: c.list.model,
													parts: e.models,
													label: (e) => e || c.spend.unknown,
													words: c
												}),
												e.estimated > 0 ? /* @__PURE__ */ f("p", {
													className: "ahk-note",
													children: c.spend.recorded(A(e.cost, c), A(e.estimated, c))
												}) : null
											]
										})]
									}),
									/* @__PURE__ */ f("td", {
										className: "ahk-nowrap",
										children: /* @__PURE__ */ f(at, {
											value: F(e),
											words: c
										})
									}),
									M || !N ? /* @__PURE__ */ f("td", {
										className: "ahk-num",
										children: Q(e, c)
									}) : null,
									N ? /* @__PURE__ */ f("td", {
										className: "ahk-num",
										children: e.credits > 0 ? j(e.credits, c) : c.spend.noAmount
									}) : null,
									/* @__PURE__ */ f("td", {
										className: "ahk-num",
										children: e.turns.toLocaleString(c.locale)
									}),
									/* @__PURE__ */ f("td", {
										className: "ahk-num",
										children: ot(e, c)
									}),
									/* @__PURE__ */ f("td", {
										className: "ahk-num",
										children: function(e, t) {
											return k(e, t, {
												notation: "compact",
												maximumSignificantDigits: 3
											});
										}(e.tokens, c)
									}),
									/* @__PURE__ */ f("td", {
										className: "ahk-nowrap",
										children: O(e.last, c)
									})
								]
							}, e.name)) })]
						})
					})
				] }) : /* @__PURE__ */ f("p", {
					className: "ahk-muted",
					"data-testid": "spend-empty",
					children: P ? c.spend.unreadable : T.recorded ? [
						t ? c.spend.emptyInProject : c.spend.empty,
						m < 90 ? c.spend.emptyLonger : "",
						t ? c.spend.emptyClear(c.project.clear) : ""
					].filter(Boolean).join(" ") : c.spend.never
				}),
				T.elsewhere.turns > 0 ? /* @__PURE__ */ f("p", {
					className: "ahk-note",
					"data-testid": "spend-elsewhere",
					children: c.spend.elsewhere(rt(T.elsewhere, c))
				}) : null,
				/* @__PURE__ */ f("p", {
					className: "ahk-note",
					children: c.spend.source
				}),
				T.problems.length ? /* @__PURE__ */ p("details", {
					open: P,
					"data-testid": "spend-problems",
					children: [/* @__PURE__ */ p("summary", {
						className: "ahk-warn",
						children: [
							c.spend.problems,
							" (",
							T.problems.length,
							")"
						]
					}), /* @__PURE__ */ f("ul", {
						className: "ahk-mono",
						children: T.problems.map((e) => /* @__PURE__ */ p("li", { children: [
							e.name,
							": ",
							e.reason
						] }, e.name))
					})]
				}) : null
			] }) : null
		]
	});
}
function at({ value: e, words: t }) {
	return e === null ? /* @__PURE__ */ f(d, { children: t.spend.noAmount }) : /* @__PURE__ */ p(d, { children: [/* @__PURE__ */ f("span", {
		className: "ahk-meter",
		"aria-hidden": "true",
		children: /* @__PURE__ */ f("span", { style: { width: `${Math.min(100, e * 100)}%` } })
	}), function(e, t) {
		let n = (e) => k(e, t, {
			style: "percent",
			maximumFractionDigits: 0
		});
		return e > 0 && e < .01 ? `< ${n(.01)}` : n(e);
	}(e, t)] });
}
function ot(e, t) {
	let n = e.turns - e.unpriced;
	return n <= 0 || Z(e) > 0 && e.credits > 0 ? t.spend.noAmount : Z(e) > 0 ? Q({
		...e,
		cost: e.cost / n,
		estimated: e.estimated / n
	}, t) : e.credits > 0 ? t.spend.inCredits(j(e.credits / n, t)) : t.spend.noAmount;
}
function st({ title: e, parts: t, label: n, words: r }) {
	return /* @__PURE__ */ p("dl", {
		className: "ahk-partlist",
		children: [/* @__PURE__ */ f("dt", { children: e }), t.map((e) => /* @__PURE__ */ p("dd", { children: [
			n(e.name),
			": ",
			rt(e, r),
			" · ",
			r.spend.times(e.turns)
		] }, e.name))]
	});
}
// src/styles.ts
var ct = "\n.ahk-page { padding: 0 24px 40px; overflow-y: auto; flex: 1; min-height: 0; color: var(--text); }\n.ahk-page input[type=\"checkbox\"], .ahk-page input[type=\"radio\"] { accent-color: var(--accent); }\n.ahk-page input[type=\"text\"], .ahk-page input[type=\"number\"], .ahk-page input:not([type]), .ahk-page textarea, .ahk-page select { box-sizing: border-box; padding: 6px 10px; border: 1px solid var(--border-strong, var(--border)); border-radius: 8px; background: var(--bg); color: var(--text); font: inherit; font-size: 13px; line-height: 1.4; }\n.ahk-page input[type=\"text\"]:hover, .ahk-page input[type=\"number\"]:hover, .ahk-page textarea:hover, .ahk-page select:hover { border-color: var(--muted); }\n.ahk-page input[type=\"text\"]:focus-visible, .ahk-page input[type=\"number\"]:focus-visible, .ahk-page input:not([type]):focus-visible, .ahk-page textarea:focus-visible, .ahk-page select:focus-visible { outline: 2px solid var(--accent); outline-offset: 1px; border-color: var(--accent); }\n.ahk-page label > input[type=\"text\"], .ahk-page label > input[type=\"number\"], .ahk-page label > select { margin-left: 6px; }\n.ahk-bar { display: flex; flex-wrap: wrap; align-items: center; gap: 8px 12px; margin-bottom: 12px; }\n.ahk-grow { flex: 1; min-width: 0; }\n.ahk-path { font-family: var(--mono, monospace); font-size: 12px; color: var(--muted); overflow-wrap: anywhere; }\n.ahk-muted { color: var(--muted); font-size: 13px; }\n.ahk-note { font-size: 12px; color: var(--muted); }\n.ahk-request { color: var(--text); font-size: 13px; text-decoration: underline; text-underline-offset: 3px; }\n.ahk-request:hover { color: var(--text-strong, var(--text)); }\n.ahk-ok { color: var(--ok, var(--text)); font-size: 13px; }\n.ahk-warn { color: var(--danger); font-size: 13px; }\n.ahk-hidden { position: absolute; width: 1px; height: 1px; overflow: hidden; clip: rect(0 0 0 0); white-space: nowrap; }\n.ahk-notice { border: 1px solid var(--border); border-radius: 8px; padding: 10px 12px; margin: 0 0 12px; font-size: 13px; background: var(--bg-elevated); color: var(--text); }\n.ahk-notice[data-tone=\"error\"] { border-color: var(--danger); }\n.ahk-notice[data-tone=\"ok\"] { border-color: var(--ok, var(--border-strong, var(--border))); }\n.ahk-tabs { display: flex; gap: 4px; border-bottom: 1px solid var(--border); margin: 8px 0 16px; }\n.ahk-tab { padding: 8px 14px; border: 1px solid transparent; border-bottom: 0; border-radius: 8px 8px 0 0; background: transparent; color: var(--muted); font: inherit; font-size: 14px; cursor: pointer; }\n.ahk-tab:hover { color: var(--text); background: var(--bg-hover); }\n.ahk-tab[aria-selected=\"true\"] { color: var(--text-strong, var(--text)); border-color: var(--border); background: var(--card); font-weight: 600; }\n.ahk-tab:focus-visible { outline: 2px solid var(--accent); outline-offset: -2px; }\n.ahk-card { border: 1px solid var(--border-strong, var(--border)); border-radius: 12px; padding: 16px 18px; background: var(--card); color: var(--card-fg, var(--text)); box-shadow: var(--shadow-sm, none); min-width: 0; }\n.ahk-card h2, .ahk-card h3 { margin: 0 0 8px; font-size: 15px; color: var(--text-strong, var(--text)); }\n.ahk-card h3 { font-size: 13px; color: var(--muted); font-weight: 500; margin-top: 12px; }\n.ahk-card p { margin: 6px 0; font-size: 13px; }\n.ahk-layout { display: grid; grid-template-columns: minmax(0, 3fr) minmax(260px, 2fr); gap: 16px; align-items: start; }\n@media (max-width: 860px) { .ahk-layout { grid-template-columns: minmax(0, 1fr); } }\n.ahk-table { border-collapse: collapse; width: 100%; font-size: 13px; }\n.ahk-table th, .ahk-table td { text-align: left; padding: 6px 10px 6px 0; border-bottom: 1px solid var(--border); vertical-align: top; }\n.ahk-table th { font-weight: 500; color: var(--muted); font-size: 12px; }\n.ahk-table tr[aria-selected=\"true\"] td { background: var(--accent-subtle); color: var(--text-strong, var(--text)); }\n.ahk-table td, .ahk-card dd { overflow-wrap: anywhere; }\n.ahk-table th, .ahk-nowrap { white-space: nowrap; }\n.ahk-table td.ahk-nowrap { overflow-wrap: normal; }\n.ahk-scroll { overflow-x: auto; background-image: linear-gradient(to right, var(--card) 40%, transparent), linear-gradient(to left, var(--card) 40%, transparent), linear-gradient(to right, color-mix(in srgb, var(--text-strong, var(--text)) 18%, transparent), transparent), linear-gradient(to left, color-mix(in srgb, var(--text-strong, var(--text)) 18%, transparent), transparent); background-position: left center, right center, left center, right center; background-size: 48px 100%, 48px 100%, 16px 100%, 16px 100%; background-repeat: no-repeat; background-attachment: local, local, scroll, scroll; }\n.ahk-scroll:focus-visible { outline: 2px solid var(--accent); outline-offset: 2px; }\n.ahk-table th.ahk-num, .ahk-table td.ahk-num { text-align: right; padding-right: 16px; white-space: nowrap; overflow-wrap: normal; font-variant-numeric: tabular-nums; }\n.ahk-table td.ahk-who { min-width: 168px; }\n.ahk-meter { display: inline-block; width: 72px; height: 6px; margin-right: 8px; border-radius: 999px; background: var(--bg-hover); vertical-align: middle; overflow: hidden; }\n.ahk-meter > span { display: block; height: 100%; border-radius: 999px; background: var(--accent); }\n.ahk-sums { display: flex; flex-wrap: wrap; gap: 8px 28px; margin: 12px 0 8px; }\n.ahk-sums dt { font-size: 12px; color: var(--muted); }\n.ahk-sums dd { margin: 0; font-size: 22px; font-weight: 600; color: var(--text-strong, var(--text)); font-variant-numeric: tabular-nums; }\n.ahk-parts { margin-top: 2px; font-size: 12px; color: var(--muted); }\n.ahk-parts summary { cursor: pointer; }\n.ahk-partlist { margin: 4px 0; }\n.ahk-partlist dt { font-size: 12px; color: var(--muted); }\n.ahk-partlist dd { margin: 0 0 0 12px; color: var(--text); }\n.ahk-table + .ahk-table { margin-top: 14px; }\n.ahk-rowbtn { background: transparent; border: 0; padding: 0; font: inherit; color: var(--accent); cursor: pointer; text-align: left; text-decoration: underline; text-decoration-thickness: 1px; text-underline-offset: 3px; }\n.ahk-rowbtn:hover { color: var(--text-strong, var(--text)); text-decoration-thickness: 2px; }\n.ahk-rowbtn:focus-visible { outline: 2px solid var(--accent); outline-offset: 2px; border-radius: 2px; }\n.ahk-mono { font-family: var(--mono, monospace); font-size: 12px; overflow-wrap: anywhere; }\n.ahk-chip { display: inline-block; padding: 1px 8px; margin: 0 4px 2px 0; border: 1px solid var(--border); border-radius: 999px; font-size: 11px; background: var(--bg-elevated); color: var(--text); }\n.ahk-chipbtn { border: 0; background: transparent; color: var(--muted); font: inherit; font-size: 11px; cursor: pointer; padding: 0 0 0 4px; }\n.ahk-chipbtn:hover { color: var(--danger); }\n.ahk-field { display: flex; flex-direction: column; gap: 4px; margin-top: 10px; font-size: 12px; color: var(--muted); }\n.ahk-page .ahk-field > input, .ahk-page .ahk-field > textarea, .ahk-page .ahk-field > select { width: 100%; margin-left: 0; padding: 7px 10px; }\n.ahk-page .ahk-field > textarea { min-height: 180px; font-family: var(--mono, monospace); font-size: 12px; resize: vertical; }\n.ahk-checks { display: flex; flex-wrap: wrap; gap: 6px 14px; margin: 4px 0 0; padding: 0; border: 0; font-size: 13px; color: var(--text); }\n.ahk-checks legend { padding: 0; font-size: 12px; color: var(--muted); margin-bottom: 4px; }\n.ahk-checks label { display: inline-flex; align-items: center; gap: 4px; }\n.ahk-foot { display: flex; flex-wrap: wrap; align-items: center; gap: 8px; margin-top: 12px; }\n.ahk-pre { font-family: var(--mono, monospace); font-size: 12px; white-space: pre-wrap; overflow-wrap: anywhere; padding: 8px 10px; border: 1px solid var(--border); border-radius: 8px; background: var(--bg-elevated); color: var(--text); max-height: 240px; overflow: auto; margin: 6px 0 0; }\n.ahk-kitrow { display: grid; grid-template-columns: auto minmax(0, 1fr) auto; gap: 4px 12px; align-items: start; padding: 8px 10px; border: 1px solid var(--border); border-radius: 8px; margin-bottom: 6px; background: var(--bg-elevated); color: var(--text); }\n.ahk-kitrow[data-picked=\"true\"] { border-color: var(--accent); background: var(--accent-subtle); }\n.ahk-kitname { font-family: var(--mono, monospace); font-size: 13px; }\n.ahk-kitabout { grid-column: 2; font-size: 12px; color: var(--muted); }\n.ahk-plan { margin-top: 12px; }\n.ahk-planfile { border: 1px solid var(--border); border-radius: 8px; padding: 8px 12px; margin-bottom: 8px; background: var(--bg-elevated); color: var(--text); }\n.ahk-planfile summary { cursor: pointer; font-size: 13px; }\n.ahk-inset { background: var(--bg-elevated); box-shadow: none; }\n.ahk-livehead { display: flex; flex-wrap: wrap; align-items: flex-start; gap: 8px 16px; }\n.ahk-livehead > .ahk-grow { flex-basis: 280px; }\n.ahk-seg { display: inline-flex; padding: 2px; border: 1px solid var(--border-strong, var(--border)); border-radius: 10px; background: var(--bg); }\n.ahk-segbtn { padding: 5px 14px; border: 0; border-radius: 8px; background: transparent; color: var(--muted); font: inherit; font-size: 13px; cursor: pointer; }\n.ahk-segbtn:hover { color: var(--text); }\n.ahk-segbtn[aria-pressed=\"true\"] { background: var(--accent-subtle); color: var(--text-strong, var(--text)); font-weight: 600; box-shadow: inset 0 0 0 1px var(--accent); }\n.ahk-segbtn:focus-visible { outline: 2px solid var(--accent); outline-offset: 1px; }\n.ahk-stats { display: flex; flex-wrap: wrap; align-items: center; gap: 6px 16px; margin: 10px 0 2px; }\n.ahk-counts { display: flex; flex-wrap: wrap; gap: 6px 8px; margin: 0; padding: 0; list-style: none; }\n.ahk-count { display: inline-flex; align-items: center; gap: 6px; padding: 3px 10px 3px 8px; border: 1px solid var(--border); border-radius: 999px; background: var(--bg-elevated); color: var(--muted); font-size: 12px; }\n.ahk-count strong { color: var(--text-strong, var(--text)); font-size: 13px; font-variant-numeric: tabular-nums; }\n.ahk-count[data-state=\"running\"] { border-color: var(--ok, var(--border-strong, var(--border))); }\n.ahk-markicon { flex: none; overflow: visible; }\n.ahk-graphcol { min-width: 0; }\n.ahk-graphwrap { position: relative; max-height: 560px; overflow: auto; border: 1px solid var(--border); border-radius: 12px; background: var(--bg-hover); }\n[data-theme=\"dark\"] .ahk-graphwrap { background: var(--bg); }\n.ahk-graphwrap:focus-visible { outline: 2px solid var(--accent); outline-offset: 1px; }\n.ahk-graph { display: block; flex: none; max-width: none; }\n.ahk-graphempty { display: flex; flex-direction: column; align-items: center; justify-content: center; gap: 10px; min-height: 160px; padding: 24px 16px; border: 1px dashed var(--border-strong, var(--border)); border-radius: 12px; background: var(--bg); text-align: center; }\n.ahk-edge { stroke: var(--muted); stroke-opacity: 0.55; stroke-width: 1.5; fill: none; stroke-linecap: round; }\n.ahk-edge[data-live=\"true\"] { stroke: var(--ok, var(--accent)); stroke-opacity: 1; stroke-width: 2; }\n.ahk-flow { stroke: var(--accent); stroke-opacity: 1; stroke-width: 2.5; stroke-dasharray: 6 8; animation: ahk-flow 0.9s linear infinite; }\n.ahk-node { cursor: pointer; fill: var(--card); stroke: var(--border-strong, var(--border)); stroke-width: 1.25; filter: drop-shadow(0 1px 2px color-mix(in srgb, var(--text-strong, var(--text)) 14%, transparent)); transition: stroke 0.15s ease; }\n.ahk-node:hover { stroke: var(--muted); }\n.ahk-node[data-state=\"running\"] { stroke: var(--ok, var(--accent)); stroke-width: 1.75; }\n[data-theme=\"dark\"] .ahk-node { fill: var(--bg-hover); }\n.ahk-node[data-state=\"done\"] { fill: var(--bg); filter: none; }\n[data-theme=\"dark\"] .ahk-node[data-state=\"done\"] { fill: var(--bg-elevated); }\n.ahk-node[data-selected=\"true\"] { stroke: var(--accent); stroke-width: 2.5; }\n.ahk-node:focus { outline: none; }\n.ahk-node:focus-visible { outline: none; stroke: var(--accent); stroke-width: 3; }\n.ahk-mark { pointer-events: none; fill: none; stroke: var(--muted); stroke-width: 1.75; stroke-linecap: round; stroke-linejoin: round; }\n.ahk-mark[data-mark=\"running\"] { fill: var(--ok, var(--accent)); stroke: none; }\n.ahk-mark[data-mark=\"idle\"] { stroke: var(--text); }\n.ahk-ring { pointer-events: none; fill: var(--ok, var(--accent)); opacity: 0; }\n.ahk-pulse { animation: ahk-pulse 1.8s ease-out infinite; transform-box: fill-box; transform-origin: center; }\n.ahk-appear { animation: ahk-appear 0.5s ease-out both; }\n.ahk-label { font-size: 13px; font-weight: 600; fill: var(--text-strong, var(--text)); pointer-events: none; }\n.ahk-sublabel { font-size: 11px; fill: var(--muted); pointer-events: none; }\n.ahk-legend { display: flex; flex-wrap: wrap; align-items: center; gap: 6px 16px; margin: 8px 0 0; padding: 0; list-style: none; font-size: 12px; color: var(--muted); }\n.ahk-legend li { display: inline-flex; align-items: center; gap: 5px; }\n@keyframes ahk-pulse { 0% { transform: scale(1); opacity: 0.55; } 70%, 100% { transform: scale(2.6); opacity: 0; } }\n@keyframes ahk-flow { from { stroke-dashoffset: 28; } to { stroke-dashoffset: 0; } }\n@keyframes ahk-appear { from { opacity: 0; transform: translateX(-8px); } to { opacity: 1; transform: none; } }\n@media (prefers-reduced-motion: reduce) { .ahk-pulse, .ahk-flow, .ahk-appear { animation: none; } .ahk-node { transition: none; } }\n", lt = "agent-harness-kit:project", $ = [
	"live",
	"agents",
	"spend",
	"kit"
];
function ut() {
	try {
		return window.localStorage.getItem(lt) ?? "";
	} catch {
		return "";
	}
}
function dt() {
	let t = E(), r = e.useAppApi(), s = c(() => _(r), [r]), [m, h] = u(ut), [g, v] = u(!1), [y, S] = u(""), C = l(null), [w, T] = u("live"), D = l(null), [O, k] = u(null), [A, j] = u(null), [M, N] = u(null), [I, L] = u(""), [R, B] = u(null), V = (x("APP_SDK_LEVEL") ?? 0) >= 7 ? x("ProjectPicker") : void 0, H = x("useAppInfo")?.()?.version, U = a(async () => {
		j(null);
		try {
			let e = await s.agents(m);
			k(e), L((t) => t || String(e.dormant_days)), N((t) => t ? e.agents.find((e) => e.name === t.name && e.origin === t.origin) ?? null : null);
		} catch (e) {
			j(e ?? /* @__PURE__ */ Error("unknown"));
		}
	}, [s, m]);
	o(() => {
		U();
	}, [U]);
	let ee = (e) => {
		let t = e.key === "ArrowRight" ? 1 : e.key === "ArrowLeft" ? -1 : 0;
		if (!t) return;
		e.preventDefault();
		let n = $[($.indexOf(w) + t + $.length) % $.length];
		T(n), D.current?.querySelector(`#ahk-tab-${n}`)?.focus();
	}, W = (e) => {
		h(e), v(!1), N(null), k(null);
		try {
			e ? window.localStorage.setItem(lt, e) : window.localStorage.removeItem(lt);
		} catch {}
	}, G = (e) => {
		e.preventDefault(), y.trim() && W(y.trim());
	}, K = async (e) => {
		e.preventDefault(), B(null);
		let t = Number(I);
		try {
			let e = await s.saveSettings(Number.isInteger(t) ? t : -1);
			L(String(e.dormant_days)), B({ saved: !0 }), await U();
		} catch (e) {
			B({ thrown: e });
		}
	}, q = c(() => new Set((O?.agents ?? []).map((e) => e.name)), [O]);
	return /* @__PURE__ */ p(d, { children: [
		/* @__PURE__ */ f("style", { children: ct }),
		/* @__PURE__ */ f(i, {
			title: t.title,
			subtitle: t.subtitle,
			actions: /* @__PURE__ */ p("a", {
				className: "ahk-request",
				href: function(e) {
					let t = new URLSearchParams({ template: "request.yml" });
					return e && t.set("version", e), `${tt}?${t}`;
				}(H),
				target: "_blank",
				rel: "noopener noreferrer",
				"data-testid": "request-link",
				children: [t.request.label, /* @__PURE__ */ f("span", {
					className: "ahk-hidden",
					children: t.request.newWindow
				})]
			})
		}),
		/* @__PURE__ */ p("div", {
			className: "ahk-page",
			children: [
				/* @__PURE__ */ p("div", {
					className: "ahk-bar",
					children: [
						/* @__PURE__ */ f("span", {
							className: "ahk-path ahk-grow",
							"data-testid": "project-path",
							children: m || t.project.none
						}),
						V ? /* @__PURE__ */ p(d, { children: [/* @__PURE__ */ f(n, {
							ref: C,
							onClick: () => v(!0),
							"data-testid": "project-pick",
							children: t.project.pick
						}), /* @__PURE__ */ f(V, {
							open: g,
							onOpenChange: v,
							anchorRef: C,
							startPath: m,
							onSelect: W
						})] }) : /* @__PURE__ */ p("form", {
							className: "ahk-bar",
							onSubmit: G,
							children: [/* @__PURE__ */ p("label", {
								className: "ahk-note",
								children: [t.project.typed, /* @__PURE__ */ f("input", {
									type: "text",
									value: y,
									onChange: (e) => S(e.target.value),
									"data-testid": "project-input"
								})]
							}), /* @__PURE__ */ f(n, {
								type: "submit",
								children: t.project.open
							})]
						}),
						m ? /* @__PURE__ */ f(n, {
							onClick: () => W(""),
							"data-testid": "project-clear",
							children: t.project.clear
						}) : null,
						/* @__PURE__ */ p("form", {
							className: "ahk-bar",
							onSubmit: K,
							"data-testid": "settings-form",
							children: [
								/* @__PURE__ */ p("label", {
									className: "ahk-note",
									title: t.settings.hint,
									children: [
										t.settings.dormantDays,
										" ",
										/* @__PURE__ */ f("input", {
											type: "number",
											min: 1,
											max: 3650,
											value: I,
											onChange: (e) => L(e.target.value),
											style: { width: 72 },
											"data-testid": "settings-days"
										})
									]
								}),
								/* @__PURE__ */ f(n, {
									type: "submit",
									"data-testid": "settings-save",
									children: t.settings.save
								}),
								R ? /* @__PURE__ */ f("span", {
									className: "ahk-note",
									role: "status",
									children: "saved" in R ? t.settings.saved : b(R.thrown, t).message
								}) : null
							]
						})
					]
				}),
				/* @__PURE__ */ f("div", {
					className: "ahk-tabs",
					role: "tablist",
					"aria-label": t.tabsLabel,
					ref: D,
					onKeyDown: ee,
					children: $.map((e) => /* @__PURE__ */ f("button", {
						type: "button",
						role: "tab",
						id: `ahk-tab-${e}`,
						className: "ahk-tab",
						"aria-selected": w === e,
						"aria-controls": `ahk-panel-${e}`,
						tabIndex: w === e ? 0 : -1,
						onClick: () => T(e),
						"data-testid": `tab-${e}`,
						children: t.tabs[e]
					}, e))
				}),
				/* @__PURE__ */ f("div", {
					role: "tabpanel",
					id: "ahk-panel-live",
					"aria-labelledby": "ahk-tab-live",
					hidden: w !== "live",
					children: /* @__PURE__ */ f(de, {
						client: s,
						project: m,
						shown: w === "live"
					})
				}),
				/* @__PURE__ */ p("div", {
					role: "tabpanel",
					id: "ahk-panel-agents",
					"aria-labelledby": "ahk-tab-agents",
					hidden: w !== "agents",
					children: [
						A ? /* @__PURE__ */ p("p", {
							className: "ahk-notice",
							"data-tone": "error",
							role: "alert",
							children: [
								b(A, t).message,
								" ",
								/* @__PURE__ */ f(n, {
									onClick: () => void U(),
									children: t.reload
								})
							]
						}) : null,
						!O && !A ? /* @__PURE__ */ f("p", {
							className: "ahk-muted",
							children: t.loading
						}) : null,
						O ? /* @__PURE__ */ p("div", {
							className: "ahk-layout",
							children: [/* @__PURE__ */ f(F, {
								rows: O.agents,
								problems: O.problems,
								project: m,
								selected: M?.name ?? null,
								onSelect: N
							}), M ? /* @__PURE__ */ f(P, {
								client: s,
								row: M,
								project: m,
								onSaved: () => void U(),
								onTags: (e) => {
									if (!M) return;
									let t = {
										...M,
										tags: e
									};
									N(t), k((e) => e && {
										...e,
										agents: e.agents.map((e) => e.name === t.name && e.origin === t.origin ? t : e)
									});
								}
							}, `${M.origin}:${M.path || M.name}`) : null]
						}) : null
					]
				}),
				/* @__PURE__ */ f("div", {
					role: "tabpanel",
					id: "ahk-panel-spend",
					"aria-labelledby": "ahk-tab-spend",
					hidden: w !== "spend",
					children: /* @__PURE__ */ f(it, {
						client: s,
						project: m,
						shown: w === "spend",
						known: q,
						onOpen: (e) => {
							let t = O?.agents.find((t) => t.name === e);
							t && (N(t), T("agents"), D.current?.querySelector("#ahk-tab-agents")?.focus());
						}
					})
				}),
				/* @__PURE__ */ f("div", {
					role: "tabpanel",
					id: "ahk-panel-kit",
					"aria-labelledby": "ahk-tab-kit",
					hidden: w !== "kit",
					children: w === "kit" || O ? /* @__PURE__ */ f(z, {
						client: s,
						onInstalled: () => void U()
					}) : null
				})
			]
		})
	] });
}
export { dt as default };
