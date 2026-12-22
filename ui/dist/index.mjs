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
		factoryBar: "工場は、選んだプロジェクトに関係なく、工場の設定にあるリポジトリで動きます。",
		tabs: {
			live: "いま",
			factory: "工場",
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
		factoryBar: "The factory works on the repository in its own settings, whichever project is chosen.",
		tabs: {
			live: "Now",
			factory: "Factory",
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
function E(e) {
	return e.trim().toLowerCase().startsWith("ja") ? "ja" : "en";
}
function D() {
	return function() {
		let e = x("useLanguageGeneration");
		(typeof e == "function" ? e : C)();
	}(), T[E(S())];
}
function O(e, t, n, r = !1) {
	let i = (t) => r ? e.toLocaleTimeString(t, n) : e.toLocaleString(t, n);
	try {
		return i(S() || t.locale);
	} catch {
		return i(t.locale);
	}
}
function k(e, t) {
	if (!e) return t.list.never;
	let n = new Date(e);
	return Number.isNaN(n.getTime()) ? e : w(n) ?? O(n, t, {
		month: "numeric",
		day: "numeric",
		hour: "2-digit",
		minute: "2-digit"
	});
}
function A(e, t, n) {
	try {
		return new Intl.NumberFormat(S() || t.locale, n).format(e);
	} catch {
		return new Intl.NumberFormat(t.locale, n).format(e);
	}
}
function j(e, t) {
	let n = (e) => A(e, t, {
		style: "currency",
		currency: "USD",
		currencyDisplay: "narrowSymbol"
	});
	return e > 0 && e < .01 ? `< ${n(.01)}` : n(e);
}
function M(e, t) {
	let n = (e) => A(e, t, {
		minimumFractionDigits: 2,
		maximumFractionDigits: 2
	});
	return e > 0 && e < .01 ? `< ${n(.01)}` : n(e);
}
function N(e, t) {
	if (!e) return "";
	let n = new Date(e);
	return Number.isNaN(n.getTime()) ? e : O(n, t, {
		hour: "2-digit",
		minute: "2-digit",
		second: "2-digit"
	}, !0);
}
// src/AgentDetail.tsx
var P = [
	"fs_read",
	"fs_write",
	"execute_bash",
	"grep",
	"glob",
	"web_search",
	"web_fetch",
	"code"
];
function F({ client: e, row: t, project: r, onSaved: i, onTags: a }) {
	let s = D(), [c, l] = u(null), [m, h] = u(null), [g, _] = u(!1), [v, y] = u({
		description: "",
		model: "",
		prompt: "",
		tools: [],
		extra: ""
	}), [x, S] = u(!1), [C, w] = u(null), [T, E] = u(""), O = async (n = !1) => {
		n || (h(null), w(null));
		try {
			let n = await e.detail(t.path, r);
			l(n), y({
				description: n.description,
				model: n.model,
				prompt: n.prompt,
				tools: n.tools.filter((e) => P.includes(e)),
				extra: n.tools.filter((e) => !P.includes(e)).join(", ")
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
	}, N = async (e) => {
		e.preventDefault();
		let n = T.trim();
		n && !t.tags.includes(n) && (await F([...t.tags, n]), E(""));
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
						children: [/* @__PURE__ */ f("legend", { children: s.detail.tools }), P.map((e) => /* @__PURE__ */ p("label", { children: [/* @__PURE__ */ f("input", {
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
				onSubmit: N,
				children: [/* @__PURE__ */ f("input", {
					type: "text",
					value: T,
					maxLength: 32,
					placeholder: s.detail.tagPlaceholder,
					"aria-label": s.detail.tagPlaceholder,
					onChange: (e) => E(e.target.value),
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
function ee({ rows: e, problems: n, project: r, selected: i, onSelect: a }) {
	let o = D(), [s, l] = u(""), [d, m] = u(""), h = c(() => Array.from(new Set(e.map((e) => e.origin))).sort(), [e]), g = c(() => Array.from(new Set(e.flatMap((e) => e.tags))).sort(), [e]), _ = e.filter((e) => (!s || e.origin === s) && (!d || e.tags.includes(d)));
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
								children: k(e.last_active, o)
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
// src/factory/api.ts
var I = "/apps/agent-harness-kit/api/factory", L = 65536, R = (e) => new TextEncoder().encode(JSON.stringify(e)).length;
async function z(e) {
	try {
		return await e;
	} catch (e) {
		throw e?.status === 404 ? Object.assign(/* @__PURE__ */ Error("no such route"), {
			status: 404,
			body: JSON.stringify({ error: "backend_too_old" })
		}) : e;
	}
}
function B(e) {
	return {
		requests: () => z(e.get(`${I}/requests`)),
		detail: (t) => e.get(`${I}/requests/detail?${new URLSearchParams({ id: t })}`),
		text: (t, n) => z(e.get(`${I}/requests/text?${new URLSearchParams({
			id: t,
			of: n
		})}`)),
		create: (t) => z(e.post(`${I}/requests`, t)),
		approve: (t, n) => e.post(`${I}/requests/approve`, {
			id: t,
			plan_hash: n
		}),
		resume: (t) => e.post(`${I}/requests/resume`, { id: t }),
		cancel: (t) => e.post(`${I}/requests/cancel`, { id: t }),
		settings: () => z(e.get(`${I}/settings`)),
		saveSettings: (t) => z(e.post(`${I}/settings`, t)),
		status: () => z(e.get(`${I}/status`)),
		actions: () => z(e.get(`${I}/actions`))
	};
}
// src/factoryTypes.ts
var V = [
	"received",
	"intake",
	"planning",
	"plan_check",
	"awaiting_approval",
	"building",
	"done",
	"needs_attention",
	"cancelled"
], te = [
	"queued",
	"designing",
	"implementing",
	"verifying",
	"fixing",
	"preparing_pr",
	"awaiting_ci",
	"reviewing",
	"merging",
	"merged",
	"failed"
], H = [
	"ahk-product",
	"ahk-design",
	"ahk-delivery",
	"ahk-architect",
	"ahk-devsecops",
	"ahk-developer",
	"ahk-quality",
	"ahk-pipeline-deploy",
	"ahk-product-lead",
	"ahk-architecture-reviewer",
	"ahk-crew"
], ne = ["merge", "squash"], re = [
	"recorded",
	"changed",
	"unreadable",
	"none"
], U = "~/.kiro/crew/apps/agent-harness-kit", ie = "owner/name", W = "## What and why\n\n\n## Acceptance criteria\n- \n\n## Pointers\n- \n\n## Out of scope\n- \n", G = {
	ja: {
		intro: "issue か、この画面から出した依頼を、10 の役が計画から作成、確認まで進めます。あなたが承認するのは計画の 1 回だけで、PR のマージに人の承認はありません。PR は unit ごとに分かれ、テストとレビューが通ると main に入ります。",
		pages: {
			list: "依頼の一覧",
			create: "依頼を作る",
			detail: "依頼の詳細",
			settings: "設定",
			status: "工場の状態"
		},
		pagesLabel: "工場のページ",
		back: "一覧へ戻る",
		requestState: {
			received: "受け取り済み",
			intake: "取り込み中",
			planning: "計画中",
			plan_check: "計画の審査中",
			awaiting_approval: "承認待ち",
			building: "製作中",
			done: "完了",
			needs_attention: "要注意",
			cancelled: "取り消し"
		},
		unitState: {
			queued: "順番待ち",
			designing: "画面の仕様",
			implementing: "実装中",
			verifying: "検査中",
			fixing: "修正中",
			preparing_pr: "PR の準備中",
			awaiting_ci: "CI 待ち",
			reviewing: "レビュー中",
			merging: "マージ中",
			merged: "マージ済み",
			failed: "失敗"
		},
		stage: {
			intake: "取り込み",
			design_plan: "設計",
			split: "unit 分割",
			plan_check_product: "計画の審査（製品）",
			plan_check_architecture: "計画の審査（設計）",
			design: "画面の仕様",
			implement: "実装",
			fix: "修正",
			verify: "検査",
			security: "セキュリティ",
			prepare_pr: "PR の準備",
			review: "レビュー"
		},
		runStatus: {
			starting: "開始待ち",
			running: "動作中",
			finished: "終了",
			failed: "失敗",
			timed_out: "時間切れ",
			blocked_on_approval: "ツールの承認待ちで停止",
			lost: "記録が消えた"
		},
		eventKind: {
			created: "依頼を記録した",
			intake_started: "取り込みを始めた",
			intake_done: "要件ができた",
			plan_done: "計画ができた",
			plan_check_ready: "計画の審査が READY",
			plan_check_not_ready: "計画の審査が NOT-READY",
			approved: "計画が承認された",
			input_changed: "本文が変わった",
			cancelled: "取り消された",
			cost_ceiling_reached: "費用が上限に達した",
			resumed: "再開した",
			run_failed: "実行が失敗した",
			run_timed_out: "実行が時間切れになった",
			run_blocked_on_approval: "実行がツールの承認待ちで止まった",
			unattended_not_possible: "無人運転ができない設定だった",
			unit_started: "unit を始めた",
			design_done: "画面の仕様ができた",
			implement_done: "実装ができた",
			fix_done: "修正ができた",
			verify_passed: "検査に合格した",
			verify_failed: "検査に不合格だった",
			pr_ready: "PR を開いた",
			ci_green: "CI が緑になった",
			ci_red: "CI が赤になった",
			review_ready: "レビューが READY",
			review_not_ready: "レビューが NOT-READY",
			merged: "マージされた",
			merge_failed: "マージに失敗した"
		},
		unitKind: {
			code: "コード",
			ui: "画面",
			docs: "文書"
		},
		via: {
			label: "issue のラベル",
			page: "この画面"
		},
		tokenSource: {
			env: "専用トークン（AHK_FACTORY_GITHUB_TOKEN）",
			gh: "この機械の gh のログイン（持ち主の全権限）",
			none: "無し（GitHub に触れません）"
		},
		mergeMethod: {
			merge: "マージコミット",
			squash: "スカッシュ"
		},
		attention: {
			ci_red_repeatedly: {
				what: "自動テストが何度も失敗しました。",
				before: "下の PR で失敗したテストを確かめてください。「再開」を押すと、工場がもう一度直します。自分で直す時は、PR の branch に commit を足してから再開します。"
			},
			review_not_ready_twice: {
				what: "レビュー役が、このままでは入れられないと何度も判断しました。",
				before: "指摘は下の「実行」の表の出力ファイルにあります。「再開」でもう一度直します。作り方から変えたい時は取り消して、依頼を出し直します。"
			},
			plan_not_ready_twice: {
				what: "計画が審査に何度も通りませんでした。",
				before: "指摘は下の「実行」の表の出力ファイルにあります。issue の文を直してから「再開」を押すと、新しい文で計画を作り直します。",
				beforeFromPage: "指摘は下の「実行」の表の出力ファイルにあります。「再開」で計画を作り直します。依頼の文を変えたい時は、取り消して、出し直します。"
			},
			verify_failed_repeatedly: {
				what: "できた物が、完了の条件を何度も満たせませんでした。",
				before: "理由は下の「実行」の表の、検査の出力ファイルにあります。「再開」でもう一度直します。"
			},
			run_failed_repeatedly: {
				what: "役の実行が、結果を出さずに何度も終わりました。",
				before: "「工場の状態」で警告が無いことを確かめてから、再開します。"
			},
			awaiting_tool_approval: {
				what: "役が人の許可を待ったまま終わりました。",
				before: "Kiro Crew のダッシュボードの Approvals を開いておき、「再開」を押してから、出てきた許可に答えてください。"
			},
			unattended_not_possible: {
				what: "いまの Kiro Crew の設定では、人がいないと役が動けません。",
				before: "どう動かすかは README の「工場を動かす」を読んで決めてください。工場はこの設定を変えません。"
			},
			cost_ceiling: {
				what: "費用が上限に達しました。",
				before: "続けるなら、「設定」で上限を上げてから再開します。やめるなら取り消します。"
			},
			merge_failed_repeatedly: {
				what: "main に入れられませんでした。",
				before: "ほかの変更とぶつかったか、必須のチェックが通っていません。下の PR で理由を確かめ、直してから再開します。"
			}
		},
		attentionUnknown: {
			what: "この版の画面が知らない理由で止まりました。",
			before: "理由の名前と詳細を読み、「工場の状態」と PR を確かめてから再開するか、取り消します。"
		},
		warnings: {
			token_is_owner_login: "専用の GitHub トークンが無いので、この機械の gh のログイン（持ち主の全権限）で動いています。",
			default_branch_unprotected: "既定ブランチに、必須チェックか force push の禁止がありません。工場自身の門（同じ head で CI 緑 + READY）は別に掛かります。",
			github_writes_waiting: "1 時間の GitHub への書き込みが上限に達したので、issue のコメントとラベルの更新を次の見回りに回しています。状態は先に進んでいます。",
			gateway_unreachable: "Kiro Crew に届きません。Kiro Crew を起動してください。",
			timed_out_run_still_alive: "時間切れにした実行がまだ動いています。ダッシュボードで止めてください。",
			runs_waiting_for_start_approval: "役の実行が、始める許可を待っています。Kiro Crew のダッシュボードの Approvals で答えてください。",
			inbox_unreadable: "読めない操作のファイルがあります。直すまで、画面からの操作は進みません。アプリのデータの factory/inbox フォルダで、ファイルの権限と中身を確かめてください。",
			github_unreachable: "GitHub に届かないか、断られました。次の見回りでやり直します。続く時は、ネットと、この機械の gh のログインを確かめてください。",
			request_step_failed: "ある依頼の手順が、思わぬ形で失敗しました。次の見回りでやり直します。続く時は、常駐プロセスのログ（起動した端末か、launchd や systemd のログ）を見てください。"
		},
		outcomes: {
			taken: "工場が受け取りました。",
			not_awaiting_approval: "この依頼は承認待ちではありません。",
			not_the_text_that_was_planned: "計画したときの本文と違うので、承認を受け付けませんでした。取り込みからやり直します。",
			plan_changed: "計画が変わりました。新しい計画を読んでから、もう一度承認してください。",
			not_needs_attention: "この依頼は止まっていません。",
			not_found: "依頼が見つかりません。",
			unknown_request: "依頼が見つかりません。",
			terminal: "終わった依頼には何もできません。",
			duplicate: "同じ操作を前に受け取っています。",
			other_repo: "設定の対象リポジトリと違うので、依頼を受け付けませんでした。",
			not_valid: "設定が受け取れない値があったので、保存しませんでした。"
		},
		errors: {
			plan_changed: "計画が変わりました。新しい計画を読んでから、もう一度承認してください。",
			not_awaiting_approval: "この依頼は承認待ちではありません。",
			not_needs_attention: "この依頼は止まっていません。",
			terminal: "終わった依頼には何もできません。",
			factory_not_running: "工場が動いていません。「工場の状態」を見てください。",
			inbox_full: "工場への操作が溜まりすぎています。工場が動いているか「工場の状態」で確かめてください。",
			backend_too_old: "動いているアプリが、この画面より古い版です。Kiro Crew を再起動してください。",
			state_unreadable: "工場の記録を読めません。工場とアプリの版が同じか確かめてください。"
		},
		now: {
			running: (e, t) => `${e}（${t} が動作中）`,
			starting: (e, t) => `${e}（${t} が始まるのを待っています）`,
			startHint: "なかなか始まらない時は、Kiro Crew のダッシュボードの Approvals に、始める許可が来ていないか見てください。",
			due: (e, t) => `${e}（${t} の起動待ち）`,
			unit: (e, t) => `${e}: ${t}`,
			awaitingApproval: "あなたの承認を待っています",
			received: "工場の取り込みを待っています",
			stopped: "止まっています",
			nothing: "—"
		},
		cost: {
			heading: "費用",
			soFar: "ここまでの額",
			pending: (e) => `動いている実行 ${e} 件`,
			unknownRuns: (e) => `${e} 件の実行の費用は分かりません`,
			unpriced: (e) => `額の分からない応答 ${e} 回`,
			creditsNotInCeiling: "クレジットの分は、費用の上限に入りません",
			turns: (e) => `応答 ${e} 回`,
			runs: (e) => `実行 ${e} 件`,
			ceilingNote: "上限は工程の起動の前に見ます。1 回の実行の途中では見ないので、少し越えることがあります。"
		},
		steps: {
			label: "工程",
			stepOf: (e, t, n) => `${t} 段のうち ${e} 段目: ${n}`,
			stoppedAt: (e) => `${e} で止まっています`,
			cancelledAt: (e) => `${e} で取り消されました`
		},
		time: {
			duration: (e) => {
				let t = Math.round(e / 60);
				return e < 60 ? `${Math.round(e)} 秒` : t < 60 ? `${t} 分` : `${Math.floor(t / 60)} 時間 ${t % 60} 分`;
			},
			running: "動作中",
			notYet: "まだ"
		},
		list: {
			heading: "依頼の一覧",
			intro: "要注意の依頼が上、次にあなたの承認を待つ依頼、あとは新しい順です。5 秒ごとに読み直します。",
			empty: "依頼はまだありません。issue に trigger ラベルを付けるか、「依頼を作る」で出せます。",
			emptyFiltered: "この状態の依頼はありません。",
			filterState: "状態で絞る",
			all: "すべて",
			source: "出どころ",
			page: "画面",
			issue: (e) => `#${e}`,
			title: "題名",
			state: "状態",
			now: "いま",
			units: "unit（PR）",
			noUnits: "計画前",
			planned: (e) => `unit ${e} 件の計画`,
			cost: "費用",
			attention: "要注意",
			openTitle: (e) => `「${e}」の詳細を開く`,
			pr: (e) => `PR #${e}`,
			newWindow: "（新しいウィンドウで開きます）",
			refreshed: (e) => `${e} 現在`,
			autoRefresh: "5 秒ごとに読み直します",
			create: "依頼を作る"
		},
		create: {
			heading: "依頼を作る",
			intro: "issue を作らずに、この画面から工場に依頼を出します。送ると工場が計画を作ります（ここから費用がかかります）。計画ができたら、依頼の詳細のページで読んで承認してください。",
			title: "題名",
			titleHint: "PR と報告に使う 1 行",
			body: "本文",
			bodyHint: "見出しは工場の取り込み役が読む形です。見出しの下に、どの言語で書いてもかまいません。",
			template: W,
			repo: "対象のリポジトリ",
			repoHint: "owner/name の形。設定の既定が入っています。",
			send: "工場に送る",
			sending: "送っています",
			needTitle: "題名を書いてください。",
			needBody: "本文を書いてください。",
			needWords: "見出しの下に、作りたい物を書いてください。",
			needRepo: "対象のリポジトリを書いてください。",
			size: (e, t) => `大きさ: ${e} / ${t} KB`,
			tooBig: (e) => `一度に送れる大きさを約 ${e} KB 越えているので、送れません。本文を短くしてください。上限は 64 KB で、日本語だと約 21,000 字です。`,
			openNew: "この依頼を開く",
			another: "もう 1 件作る"
		},
		waiting: {
			heading: "工場が受け取るまで待っています",
			text: "操作は書き込みました。工場が次の回（既定で 60 秒ごと）に読んで、結果をここに出します。",
			notRunning: "工場が動いていません。起動するまで、どの依頼も進みません。",
			deadHeading: "工場が動いていません",
			dead: "送った内容は預かっています。工場を起動すると続きが進みます。",
			actionId: (e) => `操作 ${e}`,
			ok: "受け取りました。",
			refused: "受け付けられませんでした。",
			checking: "結果を確かめています",
			noLonger: "操作は処理されましたが、結果の記録が見つかりませんでした。一覧を読み直してください。"
		},
		detail: {
			loading: "依頼を読んでいます",
			folder: "記録のフォルダ",
			input: "取り込んだ入力",
			inputNone: "まだ取り込んでいません。",
			inputTaken: (e) => `${e} に取り込み`,
			frozen: "承認時の写し",
			hash: "ハッシュ",
			plan: "計画",
			planNone: "計画はまだありません。",
			planId: "unit",
			planTitle: "題名",
			planKind: "種類",
			planDependsOn: "依存先",
			planFiles: "持つファイル",
			planDoneWhen: "完了の条件",
			approval: "承認",
			approvalNone: "まだ承認されていません。",
			approvedBy: (e, t, n) => `${e} が ${t}から、${n} に承認`,
			toApproval: "承認の欄へ進む",
			approvePlan: "計画を承認",
			approving: "承認を送っています",
			approveNote: (e) => `承認すると、上の計画のとおりに ${e} 本の PR を順に作り、テストとレビューが通れば自動で main に入れます。このあと、PR のマージに人の承認はありません。`,
			approveCeiling: (e) => `費用の上限は ${e} です（少し越えることがあります）。`,
			approveCeilingUnread: "費用の上限をいま読めません。「設定」で確かめてください。",
			planChanged: "見ている間に計画が変わりました。上の新しい計画を読んでから承認してください。",
			planUnread: "いま計画を読み直せないので、承認を止めています。読めるようになると、ボタンが戻ります。",
			textFirst: "計画の全文が上に出ていないので、承認のボタンは出していません。全文が出ると、ボタンも出ます。",
			editedAfterApproval: "承認のあとに issue の本文が変わりました。工場は承認時の写しで進めています。変えた内容を入れるには、取り消してから issue にラベルを付け直してください。",
			units: "unit と PR",
			unitsNone: "承認のあとに unit ができます。",
			unitNoPr: "PR はまだありません",
			draft: "ドラフト",
			mergedAs: (e) => `マージ済み ${e}`,
			branch: "branch",
			counts: {
				ci_red: "CI 赤",
				not_ready: "NOT-READY",
				verify_failed: "検査不合格",
				merge_failed: "マージ失敗",
				stage_failures: "やり直し"
			},
			runs: "実行",
			runsNone: "実行はまだありません。",
			runStage: "工程",
			runRole: "役",
			runModel: "モデル",
			runStatus: "状態",
			runStarted: "開始",
			runTook: "時間",
			runOutputs: "出力ファイル",
			runNote: "メモ",
			runAttempt: (e) => `${e} 回目`,
			events: "出来事",
			eventsNone: "出来事はまだありません。",
			eventUnit: "unit",
			who: {
				factory: "工場",
				github: "GitHub",
				clock: "時計",
				page: "この画面の人",
				person: (e) => e,
				role: (e) => `役 ${e}`
			},
			outcomes: "この画面からの操作の結果",
			outcomesNone: "まだ操作していません。",
			attentionHeading: "止まっています",
			attentionSince: (e) => `${e} から`,
			attentionUnit: (e) => `関わる unit: ${e}`,
			attentionResumeTo: (e) => `再開すると「${e}」に戻ります`,
			attentionBefore: "次にすること",
			attentionDetail: "詳細",
			attentionPr: "関わる PR",
			inState: (e) => `この状態になって ${e}`,
			resume: "再開",
			cancel: "取り消し",
			cancelConfirm: "この依頼を取り消しますか。開いた PR はそのまま残り、工場はこの依頼に何もしなくなります。",
			cancelYes: "取り消す",
			cancelNo: "やめる",
			working: "送っています"
		},
		text: {
			plan: {
				heading: "計画の全文",
				changed: "計画のファイルが、工場が記録した計画と違うか、足りません。記録のフォルダのファイルを元に戻すか、この依頼を取り消して出し直してください。",
				unreadable: "計画のファイルを画面に出せません。記録のフォルダで、ファイルの権限、文字コード（UTF-8）、大きさ（合わせて 1 MB まで）を確かめてください。",
				none: "工場の記録に、この依頼の計画がありません。「工場の状態」に警告が無いか確かめ、続く時は、この依頼を取り消して出し直してください。"
			},
			input: {
				heading: "依頼の全文（題名と本文）",
				changed: "依頼のファイルが、工場が記録した物と違うか、足りません。もとの文は、issue か、記録のフォルダで確かめてください。",
				unreadable: "依頼のファイルを画面に出せません。記録のフォルダで、ファイルの権限、文字コード（UTF-8）、大きさ（合わせて 1 MB まで）を確かめてください。",
				none: "工場はまだこの依頼の文を取り込んでいません。取り込むと、ここに出ます。"
			},
			reading: "全文を読んでいます",
			again: "5 秒ごとに読み直しています。",
			parts: {
				"requirements.md": "要件",
				"design.md": "設計",
				"design.json": "設計（プログラム用）",
				"plan.md": "計画",
				"units.json": "unit の一覧（プログラム用）",
				title: "題名",
				body: "本文"
			}
		},
		settings: {
			heading: "設定",
			intro: "保存は工場への操作として届きます。工場が受け取ると反映されます。",
			repo: "対象のリポジトリ",
			repoNote: "ここでは変えられません。",
			repoUnset: "工場を起動する時に決めます。",
			default_branch: "既定ブランチ",
			merge_method: "マージの方式",
			labels: "ラベル",
			labelTrigger: "依頼を始めるラベル",
			labelApprove: "承認のラベル",
			labelStop: "取り消しのラベル",
			labelStatePrefix: "状態ラベルの前置き",
			limits: "上限",
			cost_ceiling_usd: "依頼ごとの費用の上限（ドル）",
			stage_timeout_seconds: "工程 1 回の上限（秒）",
			stage_retries: "結果を返さなかった実行のやり直し回数",
			github_writes_per_hour: "1 時間の GitHub への書き込み数",
			max_ci_red: "unit ごとの赤い CI の回数",
			max_not_ready: "NOT-READY の回数（unit のレビュー、計画の審査、それぞれ）",
			max_verify_failed: "unit ごとの検査不合格の回数",
			max_merge_failed: "unit ごとのマージ失敗の回数",
			poll_seconds: "見回りの間隔（秒）",
			max_parallel_runs: "同時に動かす実行の数",
			roleModels: "役ごとのモデル",
			roleModelsNote: "空ならキットの定義のモデルです。",
			roleModelDefault: "キットの既定",
			save: "保存",
			saving: "送っています",
			nothingChanged: "変わった項目がありません。",
			badNumber: (e, t, n) => `「${e}」は ${t} から ${n} の整数で書いてください。`,
			badAmount: (e, t) => `「${e}」は 0 より大きく ${t} 以下の数で書いてください。`,
			saved: "工場が設定を受け取りました。"
		},
		status: {
			heading: "工場の状態",
			intro: "常駐プロセスが見回りのたびに書く状態です。5 秒ごとに読み直します。",
			alive: "動いています",
			dead: "動いていません",
			deadNote: "常駐プロセスが動いていないので、依頼は進みません。下のコマンドで起動してください。",
			startCommand: "起動コマンド",
			startNote: "Kiro Crew のエージェントの子としては起動しないでください。常駐させるには launchd か systemd の user unit を使います。",
			startRepo: "owner/name は、工場に任せるリポジトリの名前に書き換えてください。",
			pid: "プロセス id",
			version: "版",
			lastTick: "最後の見回り",
			gateway: "gateway に届くか",
			gatewayYes: "届きます",
			gatewayNo: "届きません",
			unknown: "不明",
			approvalMode: "承認モード",
			unattended: "無人運転",
			unattendedYes: "できます",
			unattendedNo: "できません（シェルを持つ役は承認待ちで止まります）",
			tokenSource: "GitHub のトークン",
			writes: "この 1 時間の GitHub への書き込み",
			writesOf: (e, t) => `${e} / ${t}`,
			writesUsed: (e) => `${e}`,
			protectedBranch: "既定ブランチの保護",
			protectedYes: "必須チェックと force push の禁止があります",
			protectedNo: "ありません",
			warnings: "警告",
			warningsNone: "警告はありません。",
			inbox: "待っている操作",
			inboxCount: (e) => `${e} 件`
		}
	},
	en: {
		intro: "Ten roles plan, build and check each request from an issue or from this page. You approve the plan once; merging a pull request needs no approval. Each unit gets its own pull request, merged when CI is green and the review says READY.",
		pages: {
			list: "Requests",
			create: "New request",
			detail: "Request",
			settings: "Settings",
			status: "Factory status"
		},
		pagesLabel: "Factory pages",
		back: "Back to the list",
		requestState: {
			received: "Received",
			intake: "Intake",
			planning: "Planning",
			plan_check: "Plan check",
			awaiting_approval: "Awaiting approval",
			building: "Building",
			done: "Done",
			needs_attention: "Needs attention",
			cancelled: "Cancelled"
		},
		unitState: {
			queued: "Queued",
			designing: "Designing",
			implementing: "Implementing",
			verifying: "Verifying",
			fixing: "Fixing",
			preparing_pr: "Preparing PR",
			awaiting_ci: "Awaiting CI",
			reviewing: "Reviewing",
			merging: "Merging",
			merged: "Merged",
			failed: "Failed"
		},
		stage: {
			intake: "Intake",
			design_plan: "Design",
			split: "Split into units",
			plan_check_product: "Plan check (product)",
			plan_check_architecture: "Plan check (architecture)",
			design: "Screen design",
			implement: "Implement",
			fix: "Fix",
			verify: "Verify",
			security: "Security",
			prepare_pr: "Prepare PR",
			review: "Review"
		},
		runStatus: {
			starting: "Waiting to start",
			running: "Running",
			finished: "Finished",
			failed: "Failed",
			timed_out: "Timed out",
			blocked_on_approval: "Stopped on a tool approval",
			lost: "Record lost"
		},
		eventKind: {
			created: "Request recorded",
			intake_started: "Intake started",
			intake_done: "Requirements written",
			plan_done: "Plan written",
			plan_check_ready: "Plan check READY",
			plan_check_not_ready: "Plan check NOT-READY",
			approved: "Plan approved",
			input_changed: "Input text changed",
			cancelled: "Cancelled",
			cost_ceiling_reached: "Cost ceiling reached",
			resumed: "Resumed",
			run_failed: "Run failed",
			run_timed_out: "Run timed out",
			run_blocked_on_approval: "Run stopped on a tool approval",
			unattended_not_possible: "Unattended operation not allowed",
			unit_started: "Unit started",
			design_done: "Screen design written",
			implement_done: "Implementation done",
			fix_done: "Fix done",
			verify_passed: "Verification passed",
			verify_failed: "Verification failed",
			pr_ready: "Pull request opened",
			ci_green: "CI green",
			ci_red: "CI red",
			review_ready: "Review READY",
			review_not_ready: "Review NOT-READY",
			merged: "Merged",
			merge_failed: "Merge failed"
		},
		unitKind: {
			code: "code",
			ui: "screen",
			docs: "docs"
		},
		via: {
			label: "the issue label",
			page: "this page"
		},
		tokenSource: {
			env: "dedicated token (AHK_FACTORY_GITHUB_TOKEN)",
			gh: "this machine's gh login (the owner's full rights)",
			none: "none (GitHub is not touched)"
		},
		mergeMethod: {
			merge: "merge commit",
			squash: "squash"
		},
		attention: {
			ci_red_repeatedly: {
				what: "The automatic tests kept failing.",
				before: "Open the pull request below to see which. Press Resume to let the factory try again, or push your own fix to the branch first."
			},
			review_not_ready_twice: {
				what: "The reviewer kept saying this is not ready to merge.",
				before: "The findings are in the output files under Runs. Press Resume to try again. To change the approach, cancel and send a new request."
			},
			plan_not_ready_twice: {
				what: "The plan kept failing its check.",
				before: "The findings are in the output files under Runs. Change the issue text, then press Resume: the factory plans again from the new text.",
				beforeFromPage: "The findings are in the output files under Runs. Press Resume to plan again. To change the request text, cancel and send a new one."
			},
			verify_failed_repeatedly: {
				what: "The work kept missing its \"done when\" conditions.",
				before: "The reason is in the Verify output files under Runs. Press Resume to try again."
			},
			run_failed_repeatedly: {
				what: "Runs kept ending with no result.",
				before: "Check Factory status for warnings, then resume."
			},
			awaiting_tool_approval: {
				what: "A role ended while it waited for a person's permission.",
				before: "Keep Approvals open in the Kiro Crew dashboard, press Resume, then answer the permission that appears there."
			},
			unattended_not_possible: {
				what: "With the current Kiro Crew setting, roles cannot run without a person.",
				before: "Read \"Running the factory\" in the README and decide how to run it. The factory never changes this setting."
			},
			cost_ceiling: {
				what: "The cost reached the ceiling.",
				before: "To go on, raise it in Settings, then resume. To stop here, cancel."
			},
			merge_failed_repeatedly: {
				what: "The pull request could not be merged.",
				before: "It conflicts with other changes, or a required check has not passed. Open it below, fix the cause, then resume."
			}
		},
		attentionUnknown: {
			what: "The factory stopped for a reason this version of the page does not know.",
			before: "Read the reason and the detail, check Factory status and the pull request, then resume or cancel."
		},
		warnings: {
			token_is_owner_login: "No dedicated GitHub token is set, so the factory runs on this machine's gh login, with the owner's full rights.",
			default_branch_unprotected: "The default branch has no required check or no force-push ban. The factory's own gate (CI green and READY on the same head) still applies.",
			github_writes_waiting: "GitHub writes reached the hourly limit, so issue comments and labels wait for the next round. The state itself moves on.",
			gateway_unreachable: "Kiro Crew cannot be reached. Start Kiro Crew.",
			timed_out_run_still_alive: "A run that timed out is still alive. Stop it from the dashboard.",
			runs_waiting_for_start_approval: "A run is waiting for permission to start. Answer it under Approvals in the Kiro Crew dashboard.",
			inbox_unreadable: "An action file cannot be read, so no button pressed on this page takes effect until it is fixed. Check the permissions and contents of the files in the factory/inbox folder of the app's data.",
			github_unreachable: "GitHub could not be reached, or refused. The factory tries again on its next round. If this stays, check the network and this machine's gh login.",
			request_step_failed: "A step of a request failed in an unexpected way. The factory tries again on its next round. If this stays, read the log of the factory process (the terminal it was started in, or the launchd or systemd log)."
		},
		outcomes: {
			taken: "The factory accepted it.",
			not_awaiting_approval: "The request is not awaiting approval.",
			not_the_text_that_was_planned: "The text is not the one that was planned, so the approval was not accepted. Intake starts over.",
			plan_changed: "The plan has changed. Read the new plan, then approve again.",
			not_needs_attention: "The request is not stopped.",
			not_found: "The request was not found.",
			unknown_request: "The request was not found.",
			terminal: "A finished request cannot be changed.",
			duplicate: "The same action was accepted before.",
			other_repo: "The repository is not the one in the settings, so the request was not accepted.",
			not_valid: "A value is not one the settings take, so nothing was saved."
		},
		errors: {
			plan_changed: "The plan has changed. Read the new plan, then approve again.",
			not_awaiting_approval: "The request is not awaiting approval.",
			not_needs_attention: "The request is not stopped.",
			terminal: "A finished request cannot be changed.",
			factory_not_running: "The factory process is not running. See Factory status.",
			inbox_full: "Too many actions are waiting for the factory. Check on Factory status that it is running.",
			backend_too_old: "The running app is older than this page. Restart Kiro Crew.",
			state_unreadable: "The factory's record cannot be read. Check that the factory and the app are the same version."
		},
		now: {
			running: (e, t) => `${e} (${t} running)`,
			starting: (e, t) => `${e} (waiting for ${t} to start)`,
			startHint: "If it does not start, look under Approvals in the Kiro Crew dashboard: it may be waiting for your permission.",
			due: (e, t) => `${e} (waiting to start ${t})`,
			unit: (e, t) => `${e}: ${t}`,
			awaitingApproval: "Waiting for your approval",
			received: "Waiting for the factory to accept it",
			stopped: "Stopped",
			nothing: "—"
		},
		cost: {
			heading: "Cost",
			soFar: "Amount so far",
			pending: (e) => `${e} run${e === 1 ? "" : "s"} still going`,
			unknownRuns: (e) => `The cost of ${e} run${e === 1 ? "" : "s"} is not known`,
			unpriced: (e) => `${e} answer${e === 1 ? "" : "s"} with no known amount`,
			creditsNotInCeiling: "Credits do not count toward the cost ceiling",
			turns: (e) => `${e} turn${e === 1 ? "" : "s"}`,
			runs: (e) => `${e} run${e === 1 ? "" : "s"}`,
			ceilingNote: "The ceiling is checked before a stage starts, not during a run, so it can be passed by a little."
		},
		steps: {
			label: "Stages",
			stepOf: (e, t, n) => `Step ${e} of ${t}: ${n}`,
			stoppedAt: (e) => `Stopped at ${e}`,
			cancelledAt: (e) => `Cancelled at ${e}`
		},
		time: {
			duration: (e) => {
				let t = Math.round(e / 60);
				return e < 60 ? `${Math.round(e)} s` : t < 60 ? `${t} min` : `${Math.floor(t / 60)} h ${t % 60} min`;
			},
			running: "running",
			notYet: "not yet"
		},
		list: {
			heading: "Requests",
			intro: "Requests that need attention come first, then those waiting for your approval, then the newest. Read again every 5 seconds.",
			empty: "No requests yet. Put the trigger label on an issue, or use New request.",
			emptyFiltered: "No request is in this state.",
			filterState: "Filter by state",
			all: "All",
			source: "Source",
			page: "Page",
			issue: (e) => `#${e}`,
			title: "Title",
			state: "State",
			now: "Now",
			units: "Units (PRs)",
			noUnits: "Not planned yet",
			planned: (e) => `${e} ${e === 1 ? "unit" : "units"} planned`,
			cost: "Cost",
			attention: "Attention",
			openTitle: (e) => `Open the details of "${e}"`,
			pr: (e) => `PR #${e}`,
			newWindow: "(opens in a new window)",
			refreshed: (e) => `As of ${e}`,
			autoRefresh: "Read again every 5 seconds",
			create: "New request"
		},
		create: {
			heading: "New request",
			intro: "Send a request to the factory from this page, with no issue. The factory then writes a plan (costs start here). When it is ready, read it on the request's page and approve it there.",
			title: "Title",
			titleHint: "One line, used in the pull requests and the report",
			body: "Body",
			bodyHint: "The headings are the form the intake role reads. Write under them in any language.",
			template: W,
			repo: "Target repository",
			repoHint: "owner/name. The default from Settings is filled in.",
			send: "Send to the factory",
			sending: "Sending",
			needTitle: "Write a title.",
			needBody: "Write a body.",
			needWords: "Write what you want under the headings.",
			needRepo: "Name the target repository.",
			size: (e, t) => `Size: ${e} of ${t} KB`,
			tooBig: (e) => `This is about ${e} KB over what can be sent at once, so it cannot be sent. Shorten the body. The limit is 64 KB, about 65,000 English letters.`,
			openNew: "Open this request",
			another: "Make another"
		},
		waiting: {
			heading: "Waiting for the factory to accept it",
			text: "The action is written. The factory reads it on its next round (every 60 seconds by default) and the result is shown here.",
			notRunning: "The factory is not running. No request moves until you start it.",
			deadHeading: "The factory is not running",
			dead: "What you sent is saved. It will be handled once you start the factory.",
			actionId: (e) => `Action ${e}`,
			ok: "Accepted.",
			refused: "Not accepted.",
			checking: "Checking the result",
			noLonger: "The action was handled, but no record of the result was found. Read the list again."
		},
		detail: {
			loading: "Reading the request",
			folder: "Record folder",
			input: "Input taken",
			inputNone: "Not taken in yet.",
			inputTaken: (e) => `Taken at ${e}`,
			frozen: "Copy frozen at approval",
			hash: "Hash",
			plan: "Plan",
			planNone: "No plan yet.",
			planId: "Unit",
			planTitle: "Title",
			planKind: "Kind",
			planDependsOn: "Depends on",
			planFiles: "Files",
			planDoneWhen: "Done when",
			approval: "Approval",
			approvalNone: "Not approved yet.",
			approvedBy: (e, t, n) => `Approved by ${e} via ${t} at ${n}`,
			toApproval: "Go to the approval",
			approvePlan: "Approve the plan",
			approving: "Sending the approval",
			approveNote: (e) => `Approving builds the plan above as ${e} pull request${e === 1 ? "" : "s, in order"}, and merges each one automatically when CI is green and the review says READY. No merge waits for your approval.`,
			approveCeiling: (e) => `The cost ceiling is ${e} (it can be passed by a little).`,
			approveCeilingUnread: "The cost ceiling cannot be read right now. Check it in Settings.",
			planChanged: "The plan changed while you were looking. Read the new plan above, then approve.",
			planUnread: "The plan cannot be read again right now, so approval is held. The button comes back when it can.",
			textFirst: "The whole plan is not shown above, so there is no approve button yet. It appears together with the text.",
			editedAfterApproval: "The issue text changed after approval. The factory goes on with the copy frozen at approval. To take the new text in, cancel and put the trigger label on the issue again.",
			units: "Units and pull requests",
			unitsNone: "Units appear after approval.",
			unitNoPr: "No pull request yet",
			draft: "draft",
			mergedAs: (e) => `merged as ${e}`,
			branch: "branch",
			counts: {
				ci_red: "CI red",
				not_ready: "NOT-READY",
				verify_failed: "verify failed",
				merge_failed: "merge failed",
				stage_failures: "retries"
			},
			runs: "Runs",
			runsNone: "No runs yet.",
			runStage: "Stage",
			runRole: "Role",
			runModel: "Model",
			runStatus: "Status",
			runStarted: "Started",
			runTook: "Took",
			runOutputs: "Output files",
			runNote: "Note",
			runAttempt: (e) => `attempt ${e}`,
			events: "Events",
			eventsNone: "No events yet.",
			eventUnit: "Unit",
			who: {
				factory: "factory",
				github: "GitHub",
				clock: "clock",
				page: "the person on this page",
				person: (e) => e,
				role: (e) => `role ${e}`
			},
			outcomes: "Results of the buttons on this page",
			outcomesNone: "Nothing pressed yet.",
			attentionHeading: "Stopped",
			attentionSince: (e) => `Since ${e}`,
			attentionUnit: (e) => `Unit: ${e}`,
			attentionResumeTo: (e) => `Resuming goes back to "${e}"`,
			attentionBefore: "What to do next",
			attentionDetail: "Detail",
			attentionPr: "Pull request",
			inState: (e) => `In this state for ${e}`,
			resume: "Resume",
			cancel: "Cancel the request",
			cancelConfirm: "Cancel this request? Open pull requests stay as they are, and the factory does nothing more for it.",
			cancelYes: "Yes, cancel it",
			cancelNo: "Keep it",
			working: "Sending"
		},
		text: {
			plan: {
				heading: "The whole plan",
				changed: "The plan files differ from the plan the factory recorded, or one is missing. Put the files in the record folder back, or cancel this request and send it again.",
				unreadable: "The plan files cannot be shown. In the record folder, check their permissions, that they are UTF-8 text, and that together they are at most 1 MB.",
				none: "The factory's record holds no plan for this request. Check Factory status for warnings. If this stays, cancel the request and send it again."
			},
			input: {
				heading: "The whole request (title and body)",
				changed: "The request files differ from what the factory recorded, or one is missing. Read the original in the issue or in the record folder.",
				unreadable: "The request files cannot be shown. In the record folder, check their permissions, that they are UTF-8 text, and that together they are at most 1 MB.",
				none: "The factory has not taken this request in yet. Its text appears here once it has."
			},
			reading: "Reading the whole text",
			again: "Trying again every 5 seconds.",
			parts: {
				"requirements.md": "Requirements",
				"design.md": "Design",
				"design.json": "Design (for programs)",
				"plan.md": "Plan",
				"units.json": "Units (for programs)",
				title: "Title",
				body: "Body"
			}
		},
		settings: {
			heading: "Settings",
			intro: "Saving sends an action to the factory. It takes effect when the factory accepts it.",
			repo: "Target repository",
			repoNote: "Cannot be changed here.",
			repoUnset: "Set when the factory is started.",
			default_branch: "Default branch",
			merge_method: "Merge method",
			labels: "Labels",
			labelTrigger: "Label that starts a request",
			labelApprove: "Approval label",
			labelStop: "Cancel label",
			labelStatePrefix: "Prefix of the state labels",
			limits: "Limits",
			cost_ceiling_usd: "Cost ceiling per request (US dollars)",
			stage_timeout_seconds: "Time limit of one stage run (seconds)",
			stage_retries: "Retries of a run that returned no result",
			github_writes_per_hour: "GitHub writes per hour",
			max_ci_red: "Red CI runs per unit",
			max_not_ready: "NOT-READY verdicts (unit review and plan check, each)",
			max_verify_failed: "Failed verifications per unit",
			max_merge_failed: "Failed merges per unit",
			poll_seconds: "Seconds between rounds",
			max_parallel_runs: "Runs at the same time",
			roleModels: "Model per role",
			roleModelsNote: "Empty means the model in the kit's definition.",
			roleModelDefault: "the kit's default",
			save: "Save",
			saving: "Sending",
			nothingChanged: "Nothing changed.",
			badNumber: (e, t, n) => `"${e}" must be a whole number from ${t} to ${n}.`,
			badAmount: (e, t) => `"${e}" must be more than 0 and at most ${t}.`,
			saved: "The factory accepted the settings."
		},
		status: {
			heading: "Factory status",
			intro: "What the factory process writes on each round. Read again every 5 seconds.",
			alive: "Running",
			dead: "Not running",
			deadNote: "The factory process is not running, so no request moves. Start it with the command below.",
			startCommand: "Start command",
			startNote: "Do not start it as a child of a Kiro Crew agent. To keep it running, use launchd or a systemd user unit.",
			startRepo: "Replace owner/name with the repository the factory is to work on.",
			pid: "Process id",
			version: "Version",
			lastTick: "Last round",
			gateway: "Gateway reachable",
			gatewayYes: "Yes",
			gatewayNo: "No",
			unknown: "Unknown",
			approvalMode: "Approval mode",
			unattended: "Unattended operation",
			unattendedYes: "Possible",
			unattendedNo: "Not possible (roles with a shell stop on approvals)",
			tokenSource: "GitHub token",
			writes: "GitHub writes in the last hour",
			writesOf: (e, t) => `${e} of ${t}`,
			writesUsed: (e) => `${e}`,
			protectedBranch: "Default branch protection",
			protectedYes: "Required check and force-push ban are set",
			protectedNo: "Not set",
			warnings: "Warnings",
			warningsNone: "No warnings.",
			inbox: "Actions waiting",
			inboxCount: (e) => `${e}`
		}
	}
};
function K(e, t) {
	return Object.hasOwn(e, t) ? e[t] : t;
}
// src/factory/parts.tsx
var ae = 5e3, oe = [
	"received",
	"intake",
	"planning",
	"plan_check",
	"awaiting_approval",
	"building",
	"done"
], q = [
	"queued",
	"designing",
	"implementing",
	"verifying",
	"preparing_pr",
	"awaiting_ci",
	"reviewing",
	"merging",
	"merged"
], se = {
	intake_started: "intake",
	intake_done: "planning",
	plan_done: "plan_check",
	plan_check_ready: "awaiting_approval",
	plan_check_not_ready: "planning",
	approved: "building"
}, ce = {
	ci_red_repeatedly: "awaiting_ci",
	review_not_ready_twice: "reviewing",
	verify_failed_repeatedly: "verifying",
	merge_failed_repeatedly: "merging",
	ci_red: "awaiting_ci",
	review_not_ready: "reviewing",
	verify_failed: "verifying",
	merge_failed: "merging"
}, le = {
	intake: "ahk-product",
	design_plan: "ahk-architect",
	split: "ahk-delivery",
	plan_check_product: "ahk-product-lead",
	plan_check_architecture: "ahk-architecture-reviewer",
	design: "ahk-design",
	implement: "ahk-developer",
	fix: "ahk-developer",
	verify: "ahk-quality",
	security: "ahk-devsecops",
	prepare_pr: "ahk-pipeline-deploy",
	review: "ahk-architecture-reviewer"
};
function ue(e) {
	return V.includes(e) ? e === "needs_attention" ? "warn" : e === "awaiting_approval" ? "aim" : e === "done" ? "ok" : e === "cancelled" || e === "received" ? "muted" : "plain" : "unknown";
}
function de({ name: e, table: t, tone: n, testId: r }) {
	return /* @__PURE__ */ f("span", {
		className: "ahk-f-state",
		"data-tone": n,
		"data-state": e,
		"data-testid": r,
		children: K(t, e)
	});
}
function et({ path: e, names: t, at: n, failed: r, off: i, size: a = "small", label: o, words: s, atName: c, showNames: l, testId: u }) {
	let d = (r) => r === n && c || K(t, e[r]), m = n < 0 ? o : `${o}: ${r ? s.steps.stoppedAt(d(n)) : i ? s.steps.cancelledAt(d(n)) : s.steps.stepOf(n + 1, e.length, d(n))}`;
	return /* @__PURE__ */ f("ol", {
		className: "ahk-f-steps",
		"data-size": a,
		"aria-label": m,
		"data-testid": u,
		children: e.map((t, a) => {
			let o = a === n, s = o && a === e.length - 1 && !r && !i;
			return /* @__PURE__ */ p("li", {
				"data-done": a < n || s || void 0,
				"data-current": o && !r && !i && !s ? "true" : void 0,
				"data-failed": o && r ? "true" : void 0,
				"data-off": o && i ? "true" : void 0,
				"aria-current": o ? "step" : void 0,
				title: d(a),
				children: [/* @__PURE__ */ f("span", {
					className: "ahk-f-step",
					"aria-hidden": "true"
				}), l ? /* @__PURE__ */ f("span", {
					className: "ahk-f-stepname",
					"aria-hidden": "true",
					children: d(a)
				}) : null]
			}, t);
		})
	});
}
function tt(e) {
	let t = "received";
	for (let { kind: n } of e.events) n === "input_changed" ? t = t === "received" || t === "building" ? t : "intake" : Object.hasOwn(se, n) && (t = se[n]);
	return t;
}
function nt({ request: e, words: t, size: n, showNames: r, testId: i }) {
	let { state: a, attention: o } = e, s = a === "needs_attention", c = a === "cancelled", l = c ? tt(e) : s ? o?.reason === "plan_not_ready_twice" ? "plan_check" : o?.resume_to ?? e.resume_to ?? "building" : a, u = oe.indexOf(l);
	return /* @__PURE__ */ f(et, {
		path: oe,
		names: t.requestState,
		at: u,
		failed: s,
		off: c || u < 0,
		size: n,
		label: t.steps.label,
		words: t,
		showNames: r,
		testId: i
	});
}
function J(e, t) {
	let { attention: n, events: r } = t;
	if (n?.unit_id === e.spec.id && Object.hasOwn(ce, n.reason)) return ce[n.reason];
	if (n?.unit_id !== e.spec.id) {
		let t = r.filter((t) => t.unit_id === e.spec.id && Object.hasOwn(ce, t.kind)).at(-1);
		if (t) return ce[t.kind];
	}
	return e.resume_to ?? (e.pr ? "awaiting_ci" : "implementing");
}
function rt({ unit: e, request: t, words: n, size: r, showNames: i, testId: a }) {
	let o = e.state === "failed", s = o ? J(e, t) : e.state, c = e.spec.kind === "ui" || s === "designing" ? q : q.filter((e) => e !== "designing"), l = c.indexOf(s === "fixing" ? "implementing" : s);
	return /* @__PURE__ */ f(et, {
		path: c,
		names: n.unitState,
		at: l,
		failed: o,
		off: l < 0,
		size: r,
		label: `${e.spec.id} ${n.steps.label}`,
		words: n,
		atName: s === "fixing" ? n.unitState.fixing : void 0,
		showNames: i,
		testId: a
	});
}
function it(e, t) {
	let n = e.cost + e.estimated, r = n > 0 ? e.estimated > 0 ? t.spend.about(j(n, t)) : j(n, t) : "", i = e.credits > 0 ? t.spend.inCredits(M(e.credits, t)) : "";
	return r && i ? t.spend.both(r, i) : r || i || t.spend.noAmount;
}
function at(e, t, n) {
	let r = e.state === "done" || e.state === "cancelled", i = e.runs.length - t.runs_counted - t.runs_pending;
	return [
		!r && (t.turns > 0 || t.runs_counted > 0 || t.runs_pending > 0) ? n.cost.soFar : "",
		t.runs_pending > 0 ? n.cost.pending(t.runs_pending) : "",
		i > 0 ? n.cost.unknownRuns(i) : "",
		t.unpriced > 0 ? n.cost.unpriced(t.unpriced) : "",
		t.credits > 0 ? n.cost.creditsNotInCeiling : ""
	].filter(Boolean);
}
function Y(e, t) {
	return e == null ? t.list.never : k((/* @__PURE__ */ new Date(e * 1e3)).toISOString(), t);
}
var ot = (e) => e.slice(0, 7);
function st({ href: e, children: t, words: n, testId: r }) {
	return /^https:\/\//i.test(e) ? /* @__PURE__ */ p("a", {
		className: "ahk-f-link",
		href: e,
		target: "_blank",
		rel: "noopener noreferrer",
		"data-testid": r,
		children: [t, /* @__PURE__ */ f("span", {
			className: "ahk-hidden",
			children: n.list.newWindow
		})]
	}) : /* @__PURE__ */ f("span", {
		"data-testid": r,
		children: t
	});
}
var ct = (e) => e.status === "running" || e.status === "starting";
function lt(e) {
	let { request: t, cost: n, current: r } = e;
	return {
		...e,
		request: {
			...t,
			plan_units: t.plan_units ?? [],
			units: t.units ?? [],
			runs: t.runs ?? [],
			events: t.events ?? []
		},
		cost: n ?? {
			cost: 0,
			estimated: 0,
			credits: 0,
			turns: 0,
			unpriced: 0,
			runs_counted: 0,
			runs_pending: 0
		},
		current: {
			...r,
			stages: r?.stages ?? [],
			unit_id: r?.unit_id ?? null
		}
	};
}
function ut(e, t, n, r) {
	let i = e.runs.filter(ct);
	if (i.length) return i.map((e) => (e.status === "starting" ? r.now.starting : r.now.running)(K(r.stage, e.stage), e.role)).join(" / ");
	if (e.state === "needs_attention") return r.now.stopped;
	if (t.length) return t.map((e) => r.now.due(K(r.stage, e), Object.hasOwn(le, e) ? le[e] : "")).join(" / ");
	if (e.state === "awaiting_approval") return r.now.awaitingApproval;
	if (e.state === "received") return r.now.received;
	let a = e.units.find((e) => e.spec.id === n) ?? e.units.find((e) => e.state !== "queued" && e.state !== "merged" && e.state !== "failed");
	return a ? r.now.unit(a.spec.id, K(r.unitState, a.state)) : r.now.nothing;
}
function X(e, t, n) {
	let r = b(e, n);
	return Object.hasOwn(t.errors, r.code) ? t.errors[r.code] : r.message;
}
function dt(e, t, n) {
	o(() => {
		if (!e) return;
		t();
		let n = window.setInterval(() => void t(), ae);
		return () => window.clearInterval(n);
	}, [e, ...n]);
}
function en() {
	let e = l(0), t = l(0);
	return a(() => {
		let n = ++e.current;
		return () => n < t.current ? !1 : (t.current = n, !0);
	}, []);
}
function tn(e, t) {
	let [n, r] = u(null), i = en();
	return dt(t, async () => {
		let t = i(), n = await e.status().catch(() => null);
		t() && r(n);
	}, [e]), n;
}
function nn({ status: e, words: t, onStatus: r }) {
	return !e || e.alive ? null : /* @__PURE__ */ p("div", {
		className: "ahk-notice ahk-f-stopped",
		"data-tone": "error",
		role: "status",
		"data-testid": "factory-not-running",
		children: [/* @__PURE__ */ f("span", {
			className: "ahk-grow",
			children: t.waiting.notRunning
		}), /* @__PURE__ */ f(n, {
			onClick: r,
			"data-testid": "factory-not-running-status",
			children: t.pages.status
		})]
	});
}
function rn({ client: e, action: t, words: r, base: i, shown: a = !0, onStatus: s, onSettled: c, children: d }) {
	let [m, h] = u(void 0), [g, _] = u(null), v = m !== void 0, y = tn(e, a && !v), b = y !== null && !y.alive, x = l(!1);
	if (dt(a && !v, async () => {
		try {
			let n = await e.actions(), r = n.settled.find((e) => e.action_id === t.id);
			r ? h(r) : n.pending.some((e) => e.id === t.id) || h(null), _(null);
		} catch (e) {
			_(e ?? /* @__PURE__ */ Error("unknown"));
		}
	}, [e, t.id]), o(() => {
		v && !x.current && (x.current = !0, c?.(m ?? null));
	}, [
		v,
		m,
		c
	]), !v) return /* @__PURE__ */ p("div", {
		className: "ahk-f-wait",
		role: "status",
		"aria-live": "polite",
		"data-dead": b ? "true" : void 0,
		"data-testid": "factory-waiting",
		children: [
			/* @__PURE__ */ f("h3", { children: b ? r.waiting.deadHeading : r.waiting.heading }),
			/* @__PURE__ */ f("p", {
				className: b ? void 0 : "ahk-muted",
				children: b ? r.waiting.dead : r.waiting.text
			}),
			b ? /* @__PURE__ */ f("div", {
				className: "ahk-foot",
				children: /* @__PURE__ */ f(n, {
					onClick: s,
					"data-testid": "factory-waiting-status",
					children: r.pages.status
				})
			}) : null,
			/* @__PURE__ */ p("p", {
				className: "ahk-note",
				children: [
					/* @__PURE__ */ f("span", {
						className: "ahk-mono",
						children: r.waiting.actionId(t.id)
					}),
					" · ",
					r.waiting.checking
				]
			}),
			g ? /* @__PURE__ */ f("p", {
				className: "ahk-warn",
				children: X(g, r, i)
			}) : null,
			d
		]
	});
	let S = m?.ok ?? !1;
	return /* @__PURE__ */ p("div", {
		className: "ahk-notice",
		"data-tone": S ? "ok" : "error",
		role: S ? "status" : "alert",
		"data-testid": "factory-settled",
		"data-ok": S ? "true" : "false",
		children: [/* @__PURE__ */ p("p", { children: [/* @__PURE__ */ f("strong", { children: m ? S ? r.waiting.ok : r.waiting.refused : r.waiting.noLonger }), m ? ` ${K(r.outcomes, m.code)}` : ""] }), d]
	});
}
// src/factory/FactoryCreate.tsx
var an = (e, t) => e.replace(/\s+/g, "") === t.replace(/\s+/g, "");
function on({ client: e, words: t, base: r, shown: i, onOpen: a, onStatus: s }) {
	let [c, l] = u(""), [d, m] = u(t.create.template), [h, g] = u(""), [_, v] = u(null), [y, b] = u(null), [x, S] = u(null), [C, w] = u(!1), [T, E] = u(null), [D, O] = u(void 0);
	o(() => {
		if (!i) return;
		let t = !1;
		return e.settings().then((e) => {
			t || (g((t) => t || e.repo), v(e.repo));
		}).catch(() => {}), () => {
			t = !0;
		};
	}, [e, i]);
	let k = {
		title: c.trim(),
		body: d,
		repo: h.trim()
	}, A = (e) => Math.ceil(e / 1024), j = R(k), M = j - L, N = async (n) => {
		if (n.preventDefault(), S(null), !c.trim()) return b("needTitle");
		if (!d.trim()) return b("needBody");
		if (an(d, t.create.template)) return b("needWords");
		if (!h.trim()) return b("needRepo");
		if (b(null), !(M > 0)) {
			w(!0);
			try {
				let t = await e.create(k);
				E(t.action), O(void 0);
			} catch (e) {
				S(e ?? /* @__PURE__ */ Error("unknown"));
			} finally {
				w(!1);
			}
		}
	};
	return /* @__PURE__ */ p("div", {
		className: "ahk-card",
		"data-testid": "factory-create",
		children: [
			/* @__PURE__ */ f("h2", { children: t.create.heading }),
			/* @__PURE__ */ f("p", {
				className: "ahk-muted",
				children: t.create.intro
			}),
			T ? /* @__PURE__ */ f(rn, {
				client: e,
				action: T,
				words: t,
				base: r,
				shown: i,
				onStatus: s,
				onSettled: O,
				children: D === void 0 ? null : /* @__PURE__ */ p("div", {
					className: "ahk-foot",
					children: [D?.ok && D.request_id ? /* @__PURE__ */ f(n, {
						primary: !0,
						onClick: () => a(D.request_id),
						"data-testid": "factory-create-open",
						children: t.create.openNew
					}) : null, /* @__PURE__ */ f(n, {
						onClick: () => {
							E(null), O(void 0), l(""), m(t.create.template);
						},
						"data-testid": "factory-create-another",
						children: t.create.another
					})]
				})
			}) : /* @__PURE__ */ p("form", {
				onSubmit: (e) => void N(e),
				"data-testid": "factory-create-form",
				children: [
					/* @__PURE__ */ p("label", {
						className: "ahk-field",
						children: [
							t.create.title,
							/* @__PURE__ */ f("input", {
								type: "text",
								value: c,
								onChange: (e) => l(e.target.value),
								"data-testid": "factory-create-title"
							}),
							/* @__PURE__ */ f("span", {
								className: "ahk-note",
								children: t.create.titleHint
							})
						]
					}),
					/* @__PURE__ */ p("label", {
						className: "ahk-field",
						children: [
							t.create.body,
							/* @__PURE__ */ f("textarea", {
								value: d,
								onChange: (e) => m(e.target.value),
								rows: 14,
								"data-testid": "factory-create-body"
							}),
							/* @__PURE__ */ p("span", {
								className: "ahk-note",
								children: [
									t.create.bodyHint,
									" ",
									/* @__PURE__ */ f("span", {
										"data-testid": "factory-create-size",
										children: t.create.size(A(j), A(L))
									})
								]
							})
						]
					}),
					/* @__PURE__ */ p("label", {
						className: "ahk-field",
						children: [
							t.create.repo,
							/* @__PURE__ */ f("input", {
								type: "text",
								value: h,
								onChange: (e) => g(e.target.value),
								"data-testid": "factory-create-repo"
							}),
							/* @__PURE__ */ f("span", {
								className: "ahk-note",
								children: _ === null ? "" : _ ? t.create.repoHint : t.settings.repoUnset
							})
						]
					}),
					y ? /* @__PURE__ */ f("p", {
						className: "ahk-notice",
						"data-tone": "error",
						role: "alert",
						"data-testid": "factory-create-missing",
						children: t.create[y]
					}) : null,
					M > 0 ? /* @__PURE__ */ f("p", {
						className: "ahk-notice",
						"data-tone": "error",
						role: "alert",
						"data-testid": "factory-create-too-big",
						children: t.create.tooBig(A(M))
					}) : null,
					x ? /* @__PURE__ */ f("p", {
						className: "ahk-notice",
						"data-tone": "error",
						role: "alert",
						"data-testid": "factory-create-error",
						children: X(x, t, r)
					}) : null,
					/* @__PURE__ */ f("div", {
						className: "ahk-foot",
						children: /* @__PURE__ */ f(n, {
							primary: !0,
							type: "submit",
							busy: C,
							"data-testid": "factory-create-send",
							children: C ? t.create.sending : t.create.send
						})
					})
				]
			})
		]
	});
}
// src/factory/FactoryText.tsx
var sn = (e) => !!e && Object.keys(e).length > 0 && Object.values(e).every((e) => typeof e == "string");
function cn(e, t, n, r, i) {
	let [a, o] = u(null), [s, c] = u(null), l = en(), d = a?.text, f = r !== null && d?.status === "recorded" && d.hash === r, p = f && sn(d.parts);
	dt(i && r !== null && !p, async () => {
		let i = l();
		try {
			let a = await e.text(t, n);
			if (!i()) return;
			o({
				wanted: r,
				text: a
			}), c(null);
		} catch (e) {
			i() && c(e ?? /* @__PURE__ */ Error("unknown"));
		}
	}, [
		e,
		t,
		n,
		r
	]);
	let m = (e) => ({
		state: e,
		hash: null,
		parts: {},
		thrown: s
	});
	return r === null ? m("none") : p ? {
		state: "recorded",
		hash: r,
		parts: d.parts,
		thrown: null
	} : s ? m("failed") : f ? m("unreadable") : !d || a.wanted !== r || d.status === "recorded" ? m("reading") : m(re.includes(d.status) ? d.status : "unreadable");
}
function ln({ of: e, read: t, words: n, base: r }) {
	let { state: i, parts: a, thrown: o } = t, s = `factory-text-${e}`;
	return i === "reading" ? /* @__PURE__ */ f("p", {
		className: "ahk-muted",
		"data-state": i,
		"data-testid": s,
		children: n.text.reading
	}) : i === "recorded" ? /* @__PURE__ */ f("div", {
		"data-state": i,
		"data-testid": s,
		children: Object.entries(a).map(([e, t]) => {
			let r = K(n.text.parts, e);
			return /* @__PURE__ */ p("details", {
				className: "ahk-planfile",
				open: !e.endsWith(".json"),
				"data-testid": `${s}-${e}`,
				children: [/* @__PURE__ */ p("summary", { children: [/* @__PURE__ */ f("strong", { children: r }), e.includes(".") && r !== e ? /* @__PURE__ */ p("span", {
					className: "ahk-mono ahk-f-sub",
					children: [" ", e]
				}) : null] }), /* @__PURE__ */ f("pre", {
					className: "ahk-pre ahk-f-text",
					role: "region",
					"aria-label": r,
					tabIndex: 0,
					children: t
				})]
			}, e);
		})
	}) : /* @__PURE__ */ f("p", {
		className: "ahk-notice",
		"data-tone": "error",
		role: "status",
		"data-state": i,
		"data-testid": s,
		children: i === "failed" ? `${X(o, n, r)} ${n.text.again}` : n.text[e][i]
	});
}
// src/factory/FactoryDetail.tsx
var un = 2;
function dn(e) {
	if (/not_ready|failed|timed_out|blocked|cancelled|cost_ceiling|not_possible|ci_red|input_changed/.test(e)) return "warn";
	if (/ready|passed|merged|approved|done|green|resumed/.test(e)) return "ok";
}
function er(e, t) {
	return e === "person:page" ? t.detail.who.page : e.startsWith("person:") ? t.detail.who.person(e.slice(7)) : e.startsWith("role:") ? t.detail.who.role(e.slice(5)) : e === "factory" || e === "github" || e === "clock" ? t.detail.who[e] : e;
}
function tr({ client: e, words: t, base: r, id: i, shown: a, onBack: s, onStatus: c }) {
	let [m, h] = u(null), [g, _] = u(null), [v, y] = u(0), [b, x] = u(null), [S, C] = u(!1), [w, T] = u(null), [E, D] = u(null), O = l(null), [k, A] = u(void 0), M = l(null), [N, P] = u(!1), F = en(), ee = async () => {
		let t = F();
		try {
			let [n, r] = await Promise.all([e.detail(i), e.actions().catch(() => null)]);
			if (!t() || n.request.id !== i) return;
			let a = {
				...lt(n),
				outcomes: n.outcomes ?? []
			}, { state: o, plan_hash: s } = a.request;
			o === "awaiting_approval" && (M.current && M.current !== s && P(!0), M.current = s);
			let c = r?.pending.find((e) => e.request_id === i);
			c && x((e) => !e || e.outcome !== void 0 && e.action.id !== c.id ? { action: c } : e), r?.pending.some((e) => e.request_id === i && e.kind === O.current) && D(null), h(a), _(null), y(0);
		} catch (e) {
			if (!t()) return;
			_(e ?? /* @__PURE__ */ Error("unknown")), y((e) => e + 1);
		}
	};
	dt(a, ee, [e, i]);
	let I = m?.request.state === "awaiting_approval";
	dt(a && I, async () => A(await e.settings().then((e) => e.cost_ceiling_usd, () => null)), [e]);
	let L = tn(e, a), [R, z] = u({
		plan: !1,
		input: !1
	}), B = cn(e, i, "plan", m?.request.plan_hash ?? null, a && (I || R.plan)), V = cn(e, i, "input", (m?.request.frozen ?? m?.request.input)?.hash ?? null, a && R.input), H = l(null), ne = l(null), re = l(null);
	o(() => {
		S ? ne.current?.focus() : re.current?.focus();
	}, [S]);
	let U = async (e, t) => {
		T(e), O.current = e, D(null), C(!1), P(!1);
		try {
			x({ action: (await t()).action });
		} catch (e) {
			D(e ?? /* @__PURE__ */ Error("unknown"));
		} finally {
			T(null);
		}
	}, ie = async (e) => {
		await ee(), x((t) => t && {
			...t,
			outcome: e
		});
	};
	if (g && !m) return /* @__PURE__ */ p("div", {
		className: "ahk-card",
		"data-testid": "factory-detail",
		children: [/* @__PURE__ */ f("div", {
			className: "ahk-f-head",
			children: /* @__PURE__ */ f(n, {
				onClick: s,
				"data-testid": "factory-detail-back",
				children: t.back
			})
		}), /* @__PURE__ */ f("p", {
			className: "ahk-notice",
			"data-tone": "error",
			role: "alert",
			"data-testid": "factory-detail-error",
			children: X(g, t, r)
		})]
	});
	if (!m) return /* @__PURE__ */ f("div", {
		className: "ahk-card",
		"data-testid": "factory-detail",
		children: /* @__PURE__ */ f("p", {
			className: "ahk-muted",
			children: t.detail.loading
		})
	});
	let { request: W, cost: G, current: ae, outcomes: oe } = m, q = W.attention, se = q && Object.hasOwn(t.attention, q.reason) ? t.attention[q.reason] : t.attentionUnknown, ce = W.units.find((e) => e.spec.id === q?.unit_id)?.pr, le = !b || b.outcome !== void 0, et = W.runs.some((e) => e.status === "starting"), tt = W.units.length ? W.units.map((e) => e.spec) : W.plan_units, J = W.frozen ?? W.input, an = (e) => [
		[t.detail.counts.ci_red, e.ci_red_count],
		[t.detail.counts.not_ready, e.not_ready_count],
		[t.detail.counts.verify_failed, e.verify_failed_count],
		[t.detail.counts.merge_failed, e.merge_failed_count],
		[t.detail.counts.stage_failures, e.stage_failures]
	].filter(([, e]) => e > 0), on = Date.parse(m.now) / 1e3, sn = (e, t) => (t ?? on) - e, tr = W.state === "needs_attention" ? W.attention?.since ?? W.state_since : W.state_since, nr = (e) => e.state === "failed" ? e.finished_at ?? e.state_since : e.state_since, Z = (e) => typeof e == "number" && Number.isFinite(on) ? t.detail.inState(t.time.duration(Math.max(0, on - e))) : "";
	return /* @__PURE__ */ p("div", {
		className: "ahk-f-stack",
		"data-testid": "factory-detail",
		children: [
			/* @__PURE__ */ p("div", {
				className: "ahk-card",
				children: [
					le ? /* @__PURE__ */ f(nn, {
						status: L,
						words: t,
						onStatus: c
					}) : null,
					/* @__PURE__ */ p("div", {
						className: "ahk-f-head ahk-f-headline",
						children: [
							/* @__PURE__ */ f(n, {
								onClick: s,
								"data-testid": "factory-detail-back",
								children: t.back
							}),
							/* @__PURE__ */ p("div", {
								className: "ahk-grow",
								children: [/* @__PURE__ */ f("h2", {
									className: "ahk-f-title",
									title: W.title,
									"data-testid": "factory-detail-title",
									children: W.title
								}), /* @__PURE__ */ p("p", {
									className: "ahk-f-sub",
									"data-testid": "factory-detail-source",
									children: [
										W.source.kind === "issue" && W.source.issue_number !== null ? /* @__PURE__ */ p(st, {
											href: W.source.url,
											words: t,
											children: [
												W.source.repo,
												" ",
												t.list.issue(W.source.issue_number)
											]
										}) : /* @__PURE__ */ p(d, { children: [
											t.list.page,
											" · ",
											W.source.repo
										] }),
										" ",
										"· ",
										/* @__PURE__ */ f("span", {
											className: "ahk-mono",
											children: W.id
										})
									]
								})]
							}),
							/* @__PURE__ */ f(de, {
								name: W.state,
								table: t.requestState,
								tone: ue(W.state),
								testId: "factory-detail-state"
							})
						]
					}),
					/* @__PURE__ */ f(nt, {
						request: W,
						words: t,
						size: "large",
						showNames: !0,
						testId: "factory-detail-steps"
					}),
					/* @__PURE__ */ p("p", {
						className: "ahk-muted",
						"data-testid": "factory-detail-now",
						children: [
							t.list.now,
							": ",
							ut(W, ae.stages, ae.unit_id, t),
							Z(tr) ? ` · ${Z(tr)}` : ""
						]
					}),
					et && L?.warnings?.includes("runs_waiting_for_start_approval") ? /* @__PURE__ */ f("p", {
						className: "ahk-f-wait",
						role: "status",
						"data-testid": "factory-detail-start",
						children: t.warnings.runs_waiting_for_start_approval
					}) : et ? /* @__PURE__ */ f("p", {
						className: "ahk-note",
						"data-testid": "factory-detail-start",
						children: t.now.startHint
					}) : null,
					q ? /* @__PURE__ */ p("div", {
						className: "ahk-f-attention",
						role: "alert",
						"data-testid": "factory-detail-attention",
						"data-reason": q.reason,
						children: [
							/* @__PURE__ */ p("h3", { children: [
								t.detail.attentionHeading,
								": ",
								se.what
							] }),
							se === t.attentionUnknown ? /* @__PURE__ */ f("p", {
								className: "ahk-mono",
								children: q.reason
							}) : null,
							/* @__PURE__ */ p("p", {
								className: "ahk-f-sub",
								children: [
									t.detail.attentionSince(Y(q.since, r)),
									q.unit_id ? ` · ${t.detail.attentionUnit(q.unit_id)}` : "",
									" · ",
									t.detail.attentionResumeTo(K(t.requestState, q.resume_to))
								]
							}),
							q.detail ? /* @__PURE__ */ p("p", { children: [
								/* @__PURE__ */ p("strong", { children: [t.detail.attentionDetail, ":"] }),
								" ",
								/* @__PURE__ */ f("span", {
									className: "ahk-mono",
									children: q.detail
								})
							] }) : null,
							/* @__PURE__ */ p("p", {
								"data-testid": "factory-detail-before",
								children: [
									/* @__PURE__ */ p("strong", { children: [t.detail.attentionBefore, ":"] }),
									" ",
									W.source.kind === "page" && se.beforeFromPage || se.before
								]
							}),
							ce ? /* @__PURE__ */ p("p", { children: [
								/* @__PURE__ */ p("strong", { children: [t.detail.attentionPr, ":"] }),
								" ",
								/* @__PURE__ */ f(st, {
									href: ce.url,
									words: t,
									testId: "factory-detail-attention-pr",
									children: t.list.pr(ce.number)
								})
							] }) : null,
							le ? /* @__PURE__ */ p("div", {
								className: "ahk-foot",
								children: [q.actions.includes("resume") ? /* @__PURE__ */ f(n, {
									primary: !0,
									busy: w === "resume",
									onClick: () => void U("resume", () => e.resume(i)),
									"data-testid": "factory-detail-resume",
									children: w === "resume" ? t.detail.working : t.detail.resume
								}) : null, q.actions.includes("cancel") ? ar() : null]
							}) : null
						]
					}) : null,
					I ? /* @__PURE__ */ p(d, { children: [
						/* @__PURE__ */ p("div", {
							className: "ahk-f-head ahk-f-planhead",
							children: [/* @__PURE__ */ f("h2", {
								className: "ahk-grow",
								"data-testid": "factory-detail-plan-heading",
								children: t.detail.plan
							}), /* @__PURE__ */ f(n, {
								onClick: () => H.current?.focus(),
								"data-testid": "factory-detail-to-approval",
								children: t.detail.toApproval
							})]
						}),
						ir(),
						/* @__PURE__ */ f("h3", { children: t.text.plan.heading }),
						/* @__PURE__ */ f(ln, {
							of: "plan",
							read: B,
							words: t,
							base: r
						}),
						J ? rr("input", V) : null,
						/* @__PURE__ */ p("div", {
							ref: H,
							tabIndex: -1,
							className: "ahk-f-approve",
							role: "region",
							"aria-label": t.requestState.awaiting_approval,
							"data-testid": "factory-detail-approve-box",
							children: [
								/* @__PURE__ */ f("h3", { children: t.requestState.awaiting_approval }),
								N && b?.outcome?.code !== "plan_changed" ? /* @__PURE__ */ f("p", {
									className: "ahk-warn",
									role: "alert",
									"data-testid": "factory-detail-plan-changed",
									children: t.detail.planChanged
								}) : null,
								/* @__PURE__ */ f("p", { children: t.detail.approveNote(tt.length) }),
								k === void 0 ? null : /* @__PURE__ */ f("p", { children: k === null ? t.detail.approveCeilingUnread : t.detail.approveCeiling(j(k, r)) }),
								v >= un ? /* @__PURE__ */ f("p", {
									className: "ahk-warn",
									"data-testid": "factory-detail-plan-unread",
									children: t.detail.planUnread
								}) : B.hash === null ? /* @__PURE__ */ f("p", {
									className: "ahk-warn",
									"data-testid": "factory-detail-text-first",
									children: t.detail.textFirst
								}) : null,
								le ? /* @__PURE__ */ p("div", {
									className: "ahk-foot",
									children: [B.hash !== null && v < un ? /* @__PURE__ */ f(n, {
										primary: !0,
										busy: w === "approve",
										onClick: () => void U("approve", () => e.approve(i, B.hash)),
										"data-testid": "factory-detail-approve",
										children: w === "approve" ? t.detail.approving : t.detail.approvePlan
									}, B.hash) : null, ar()]
								}) : null
							]
						})
					] }) : null,
					W.edited_after_approval ? /* @__PURE__ */ f("p", {
						className: "ahk-notice",
						"data-tone": "error",
						role: "status",
						"data-testid": "factory-detail-edited",
						children: t.detail.editedAfterApproval
					}) : null,
					!q && !I && W.state !== "done" && W.state !== "cancelled" && le ? /* @__PURE__ */ f("div", {
						className: "ahk-foot",
						children: ar()
					}) : null,
					S ? /* @__PURE__ */ p("div", {
						ref: ne,
						tabIndex: -1,
						className: "ahk-notice",
						"data-tone": "error",
						role: "alertdialog",
						"aria-label": t.detail.cancel,
						"data-testid": "factory-detail-cancel-ask",
						children: [/* @__PURE__ */ f("p", { children: t.detail.cancelConfirm }), /* @__PURE__ */ p("div", {
							className: "ahk-foot",
							children: [/* @__PURE__ */ f(n, {
								danger: !0,
								busy: w === "cancel",
								onClick: () => void U("cancel", () => e.cancel(i)),
								"data-testid": "factory-detail-cancel-yes",
								children: t.detail.cancelYes
							}), /* @__PURE__ */ f(n, {
								onClick: () => C(!1),
								"data-testid": "factory-detail-cancel-no",
								children: t.detail.cancelNo
							})]
						})]
					}) : null,
					E ? /* @__PURE__ */ f("p", {
						className: "ahk-notice",
						"data-tone": "error",
						role: "alert",
						"data-testid": "factory-detail-press-error",
						children: X(E, t, r)
					}) : null,
					b ? /* @__PURE__ */ f(rn, {
						client: e,
						action: b.action,
						words: t,
						base: r,
						shown: a,
						onStatus: c,
						onSettled: (e) => void ie(e)
					}, b.action.id) : null,
					g ? /* @__PURE__ */ f("p", {
						className: "ahk-notice",
						"data-tone": "error",
						role: "alert",
						"data-testid": "factory-detail-error",
						children: X(g, t, r)
					}) : null
				]
			}),
			/* @__PURE__ */ p("div", {
				className: "ahk-f-two",
				children: [/* @__PURE__ */ p("div", {
					className: "ahk-card",
					children: [
						/* @__PURE__ */ f("h2", { children: t.cost.heading }),
						/* @__PURE__ */ f("p", {
							className: "ahk-f-big",
							"data-testid": "factory-detail-cost",
							children: it(G, r)
						}),
						/* @__PURE__ */ f("p", {
							className: "ahk-note",
							children: [t.cost.turns(G.turns), t.cost.runs(G.runs_counted)].join(" · ")
						}),
						at(W, G, t).map((e) => /* @__PURE__ */ f("p", {
							className: "ahk-note",
							"data-testid": "factory-detail-cost-note",
							children: e
						}, e)),
						G.estimated > 0 ? /* @__PURE__ */ f("p", {
							className: "ahk-note",
							children: r.spend.estimatedNote(j(G.estimated, r))
						}) : null,
						/* @__PURE__ */ f("p", {
							className: "ahk-note",
							children: t.cost.ceilingNote
						})
					]
				}), /* @__PURE__ */ p("div", {
					className: "ahk-card",
					children: [
						/* @__PURE__ */ f("h2", { children: t.detail.approval }),
						W.approval ? /* @__PURE__ */ f("p", {
							"data-testid": "factory-detail-approval",
							children: t.detail.approvedBy(W.approval.by, K(t.via, W.approval.via), Y(W.approval.at, r))
						}) : /* @__PURE__ */ f("p", {
							className: "ahk-muted",
							"data-testid": "factory-detail-approval",
							children: t.detail.approvalNone
						}),
						/* @__PURE__ */ f("h3", { children: W.frozen ? t.detail.frozen : t.detail.input }),
						J ? /* @__PURE__ */ p("dl", {
							className: "ahk-f-facts",
							"data-testid": "factory-detail-input",
							children: [
								/* @__PURE__ */ f("dt", { children: t.detail.folder }),
								/* @__PURE__ */ p("dd", {
									className: "ahk-mono",
									children: [
										W.folder,
										"/",
										J.body_path
									]
								}),
								/* @__PURE__ */ f("dt", { children: t.detail.hash }),
								/* @__PURE__ */ f("dd", {
									className: "ahk-mono",
									title: J.hash,
									children: ot(J.hash)
								}),
								/* @__PURE__ */ f("dt", { children: t.detail.input }),
								/* @__PURE__ */ f("dd", { children: t.detail.inputTaken(Y(J.taken_at, r)) })
							]
						}) : /* @__PURE__ */ f("p", {
							className: "ahk-muted",
							"data-testid": "factory-detail-input",
							children: t.detail.inputNone
						}),
						J && !I ? rr("input", V) : null
					]
				})]
			}),
			I ? null : /* @__PURE__ */ p("div", {
				className: "ahk-card",
				children: [
					/* @__PURE__ */ f("h2", { children: t.detail.plan }),
					ir(),
					W.plan_hash ? rr("plan", B) : null
				]
			}),
			/* @__PURE__ */ p("div", {
				className: "ahk-card",
				children: [/* @__PURE__ */ f("h2", { children: t.detail.units }), W.units.length ? W.units.map((e) => {
					var n;
					return /* @__PURE__ */ p("div", {
						className: "ahk-kitrow ahk-f-unitrow",
						"data-testid": `factory-unit-${e.spec.id}`,
						children: [
							/* @__PURE__ */ f("span", {
								className: "ahk-mono",
								children: e.spec.id
							}),
							/* @__PURE__ */ p("div", { children: [
								/* @__PURE__ */ p("div", {
									className: "ahk-f-head",
									style: { marginBottom: 6 },
									children: [/* @__PURE__ */ f("strong", { children: e.spec.title }), /* @__PURE__ */ f(de, {
										name: e.state,
										table: t.unitState,
										tone: (n = e.state, te.includes(n) ? n === "failed" ? "warn" : n === "merged" ? "ok" : n === "queued" ? "muted" : "plain" : "unknown"),
										testId: `factory-unit-state-${e.spec.id}`
									})]
								}),
								/* @__PURE__ */ f(rt, {
									unit: e,
									request: W,
									words: t,
									size: "large",
									showNames: !0,
									testId: `factory-unit-steps-${e.spec.id}`
								}),
								/* @__PURE__ */ p("p", {
									className: "ahk-f-sub",
									"data-testid": `factory-unit-pr-${e.spec.id}`,
									children: [
										e.pr ? /* @__PURE__ */ p(d, { children: [
											/* @__PURE__ */ f(st, {
												href: e.pr.url,
												words: t,
												testId: `factory-unit-pr-link-${e.spec.id}`,
												children: t.list.pr(e.pr.number)
											}),
											e.pr.draft ? ` · ${t.detail.draft}` : "",
											e.pr.merged_sha ? ` · ${t.detail.mergedAs(ot(e.pr.merged_sha))}` : ` · ${ot(e.pr.head)}`
										] }) : t.detail.unitNoPr,
										" · ",
										t.detail.branch,
										" ",
										/* @__PURE__ */ f("span", {
											className: "ahk-mono",
											children: e.branch
										})
									]
								}),
								an(e).length ? /* @__PURE__ */ f("p", {
									className: "ahk-warn",
									"data-testid": `factory-unit-counts-${e.spec.id}`,
									children: an(e).map(([e, t]) => `${e} ${t}`).join(" · ")
								}) : null
							] }),
							/* @__PURE__ */ p("span", {
								className: "ahk-f-sub ahk-nowrap ahk-f-since",
								"data-testid": `factory-unit-since-${e.spec.id}`,
								children: [e.started_at ? Y(e.started_at, r) : t.time.notYet, Z(nr(e)) ? /* @__PURE__ */ p(d, { children: [/* @__PURE__ */ f("br", {}), Z(nr(e))] }) : null]
							})
						]
					}, e.spec.id);
				}) : /* @__PURE__ */ f("p", {
					className: "ahk-muted",
					"data-testid": "factory-detail-units-none",
					children: t.detail.unitsNone
				})]
			}),
			/* @__PURE__ */ p("div", {
				className: "ahk-card",
				children: [
					/* @__PURE__ */ f("h2", { children: t.detail.runs }),
					/* @__PURE__ */ p("p", {
						className: "ahk-note",
						"data-testid": "factory-detail-runs-folder",
						children: [
							t.detail.folder,
							": ",
							/* @__PURE__ */ f("span", {
								className: "ahk-mono",
								children: W.folder
							})
						]
					}),
					W.runs.length ? /* @__PURE__ */ f("div", {
						className: "ahk-scroll",
						role: "region",
						"aria-label": t.detail.runs,
						tabIndex: 0,
						children: /* @__PURE__ */ p("table", {
							className: "ahk-table",
							"data-testid": "factory-detail-runs",
							children: [/* @__PURE__ */ f("thead", { children: /* @__PURE__ */ p("tr", { children: [
								/* @__PURE__ */ f("th", {
									scope: "col",
									children: t.detail.eventUnit
								}),
								/* @__PURE__ */ f("th", {
									scope: "col",
									children: t.detail.runStage
								}),
								/* @__PURE__ */ f("th", {
									scope: "col",
									children: t.detail.runRole
								}),
								/* @__PURE__ */ f("th", {
									scope: "col",
									children: t.detail.runModel
								}),
								/* @__PURE__ */ f("th", {
									scope: "col",
									children: t.detail.runStatus
								}),
								/* @__PURE__ */ f("th", {
									scope: "col",
									children: t.detail.runStarted
								}),
								/* @__PURE__ */ f("th", {
									scope: "col",
									className: "ahk-num",
									children: t.detail.runTook
								}),
								/* @__PURE__ */ f("th", {
									scope: "col",
									children: t.detail.runOutputs
								}),
								/* @__PURE__ */ f("th", {
									scope: "col",
									children: t.detail.runNote
								})
							] }) }), /* @__PURE__ */ f("tbody", { children: W.runs.map((e) => /* @__PURE__ */ p("tr", {
								"data-testid": `factory-run-${e.id}`,
								children: [
									/* @__PURE__ */ f("td", {
										className: "ahk-mono",
										children: e.unit_id ?? t.now.nothing
									}),
									/* @__PURE__ */ p("td", {
										className: "ahk-nowrap",
										children: [K(t.stage, e.stage), e.attempt > 1 ? /* @__PURE__ */ p("span", {
											className: "ahk-note",
											children: [
												" (",
												t.detail.runAttempt(e.attempt),
												")"
											]
										}) : null]
									}),
									/* @__PURE__ */ f("td", {
										className: "ahk-mono ahk-f-cell-name",
										children: e.role
									}),
									/* @__PURE__ */ f("td", {
										className: "ahk-mono ahk-f-cell-name",
										children: e.model
									}),
									/* @__PURE__ */ f("td", {
										className: "ahk-nowrap",
										children: /* @__PURE__ */ f(de, {
											name: e.status,
											table: t.runStatus,
											tone: ct(e) ? "aim" : e.status === "finished" ? "ok" : [
												"failed",
												"timed_out",
												"blocked_on_approval",
												"lost"
											].includes(e.status) ? "warn" : "unknown"
										})
									}),
									/* @__PURE__ */ f("td", {
										className: "ahk-nowrap",
										children: Y(e.started_at, r)
									}),
									/* @__PURE__ */ f("td", {
										className: "ahk-num",
										children: e.ended_at === null && ct(e) ? e.status === "starting" ? t.time.notYet : t.time.running : t.time.duration(Math.max(0, sn(e.started_at, e.ended_at)))
									}),
									/* @__PURE__ */ f("td", {
										className: "ahk-mono ahk-f-cell-files",
										children: e.outputs.join(", ")
									}),
									/* @__PURE__ */ f("td", {
										className: "ahk-mono ahk-f-cell-text",
										children: e.note
									})
								]
							}, e.id)) })]
						})
					}) : /* @__PURE__ */ f("p", {
						className: "ahk-muted",
						"data-testid": "factory-detail-runs",
						children: t.detail.runsNone
					})
				]
			}),
			/* @__PURE__ */ p("div", {
				className: "ahk-f-two",
				children: [/* @__PURE__ */ p("div", {
					className: "ahk-card",
					children: [/* @__PURE__ */ f("h2", { children: t.detail.events }), W.events.length ? /* @__PURE__ */ f("ol", {
						className: "ahk-f-timeline",
						"data-testid": "factory-detail-events",
						children: [...W.events].reverse().map((e, n) => /* @__PURE__ */ p("li", {
							"data-tone": dn(e.kind),
							children: [
								/* @__PURE__ */ f("span", {
									className: "ahk-f-sub",
									children: Y(e.at, r)
								}),
								" · ",
								/* @__PURE__ */ f("strong", { children: K(t.eventKind, e.kind) }),
								" · ",
								er(e.who, t),
								e.unit_id ? /* @__PURE__ */ p(d, { children: [
									" ",
									"· ",
									/* @__PURE__ */ f("span", {
										className: "ahk-mono",
										children: e.unit_id
									})
								] }) : null
							]
						}, `${e.at}-${e.kind}-${n}`))
					}) : /* @__PURE__ */ f("p", {
						className: "ahk-muted",
						"data-testid": "factory-detail-events",
						children: t.detail.eventsNone
					})]
				}), /* @__PURE__ */ p("div", {
					className: "ahk-card",
					children: [/* @__PURE__ */ f("h2", { children: t.detail.outcomes }), oe.length ? /* @__PURE__ */ f("ul", {
						className: "ahk-f-timeline",
						"data-testid": "factory-detail-outcomes",
						children: oe.map((e) => /* @__PURE__ */ p("li", {
							"data-tone": e.ok ? "ok" : "warn",
							children: [
								/* @__PURE__ */ f("span", {
									className: "ahk-f-sub",
									children: Y(e.at, r)
								}),
								" · ",
								K(t.outcomes, e.code),
								" ",
								/* @__PURE__ */ f("span", {
									className: "ahk-mono",
									children: e.action_id
								})
							]
						}, e.action_id))
					}) : /* @__PURE__ */ f("p", {
						className: "ahk-muted",
						"data-testid": "factory-detail-outcomes",
						children: t.detail.outcomesNone
					})]
				})]
			})
		]
	});
	function rr(e, n) {
		return /* @__PURE__ */ p("details", {
			className: "ahk-f-whole",
			onToggle: ({ currentTarget: { open: t } }) => z((n) => ({
				...n,
				[e]: t
			})),
			"data-testid": `factory-detail-whole-${e}`,
			children: [/* @__PURE__ */ f("summary", { children: t.text[e].heading }), /* @__PURE__ */ f(ln, {
				of: e,
				read: n,
				words: t,
				base: r
			})]
		});
	}
	function ir() {
		return tt.length ? /* @__PURE__ */ p(d, { children: [/* @__PURE__ */ p("p", {
			className: "ahk-note",
			children: [
				t.detail.folder,
				": ",
				/* @__PURE__ */ f("span", {
					className: "ahk-mono",
					children: W.folder
				})
			]
		}), /* @__PURE__ */ f("div", {
			className: "ahk-scroll",
			role: "region",
			"aria-label": t.detail.plan,
			tabIndex: 0,
			children: /* @__PURE__ */ p("table", {
				className: "ahk-table ahk-f-plan",
				"data-testid": "factory-detail-plan",
				children: [/* @__PURE__ */ f("thead", { children: /* @__PURE__ */ p("tr", { children: [
					/* @__PURE__ */ f("th", {
						scope: "col",
						children: t.detail.planId
					}),
					/* @__PURE__ */ f("th", {
						scope: "col",
						children: t.detail.planTitle
					}),
					/* @__PURE__ */ f("th", {
						scope: "col",
						children: t.detail.planKind
					}),
					/* @__PURE__ */ f("th", {
						scope: "col",
						children: t.detail.planDependsOn
					}),
					/* @__PURE__ */ f("th", {
						scope: "col",
						children: t.detail.planFiles
					}),
					/* @__PURE__ */ f("th", {
						scope: "col",
						children: t.detail.planDoneWhen
					})
				] }) }), /* @__PURE__ */ f("tbody", { children: tt.map((e) => /* @__PURE__ */ p("tr", {
					"data-testid": `factory-plan-${e.id}`,
					children: [
						/* @__PURE__ */ f("td", {
							className: "ahk-mono",
							"data-label": t.detail.planId,
							children: e.id
						}),
						/* @__PURE__ */ f("td", {
							className: "ahk-f-cell-text",
							"data-label": t.detail.planTitle,
							children: e.title
						}),
						/* @__PURE__ */ f("td", {
							className: "ahk-nowrap",
							"data-label": t.detail.planKind,
							children: K(t.unitKind, e.kind)
						}),
						/* @__PURE__ */ f("td", {
							className: "ahk-mono",
							"data-label": t.detail.planDependsOn,
							children: e.depends_on.join(", ") || t.now.nothing
						}),
						/* @__PURE__ */ f("td", {
							className: "ahk-mono ahk-f-cell-files",
							"data-label": t.detail.planFiles,
							children: e.files.join(", ")
						}),
						/* @__PURE__ */ f("td", {
							className: "ahk-f-cell-text",
							"data-label": t.detail.planDoneWhen,
							children: e.done_when.join("; ")
						})
					]
				}, e.id)) })]
			})
		})] }) : /* @__PURE__ */ f("p", {
			className: "ahk-muted",
			"data-testid": "factory-detail-plan",
			children: t.detail.planNone
		});
	}
	function ar() {
		return /* @__PURE__ */ f(n, {
			onClick: (e) => {
				re.current = e.currentTarget, C(!0);
			},
			disabled: S,
			"data-testid": "factory-detail-cancel",
			children: t.detail.cancel
		});
	}
}
function nr({ client: e, words: t, base: r, shown: i, onOpen: a, onCreate: o, onStatus: s }) {
	let [c, l] = u(null), [m, h] = u(null), [g, _] = u(""), [v, y] = u(!1), b = en(), x = async () => {
		let t = b();
		y(!0);
		try {
			let n = await e.requests();
			if (!t()) return;
			l({
				...n,
				requests: (n.requests ?? []).map(lt)
			}), h(null);
		} catch (e) {
			t() && h(e ?? /* @__PURE__ */ Error("unknown"));
		} finally {
			y(!1);
		}
	};
	dt(i, x, [e]);
	let S = tn(e, i), C = c ? function(e) {
		let t = (e) => e.request.state === "needs_attention" ? 0 : e.request.state === "awaiting_approval" ? 1 : 2;
		return [...e].sort((e, n) => t(e) - t(n) || n.request.updated_at - e.request.updated_at);
	}(c.requests) : [], w = Array.from(/* @__PURE__ */ new Set([...V, ...C.map((e) => e.request.state)])), T = g ? C.filter((e) => e.request.state === g) : C;
	return /* @__PURE__ */ p("div", {
		className: "ahk-card",
		"data-testid": "factory-list",
		children: [
			/* @__PURE__ */ p("div", {
				className: "ahk-f-head",
				children: [
					/* @__PURE__ */ p("div", {
						className: "ahk-grow",
						children: [/* @__PURE__ */ f("h2", { children: t.list.heading }), /* @__PURE__ */ f("p", {
							className: "ahk-note",
							children: t.list.intro
						})]
					}),
					/* @__PURE__ */ p("label", {
						className: "ahk-note",
						children: [
							t.list.filterState,
							" ",
							/* @__PURE__ */ p("select", {
								className: "ahk-select",
								value: g,
								onChange: (e) => _(e.target.value),
								"data-testid": "factory-filter-state",
								children: [/* @__PURE__ */ f("option", {
									value: "",
									children: t.list.all
								}), w.map((e) => /* @__PURE__ */ f("option", {
									value: e,
									children: K(t.requestState, e)
								}, e))]
							})
						]
					}),
					/* @__PURE__ */ f(n, {
						onClick: () => void x(),
						busy: v,
						"data-testid": "factory-list-reload",
						children: r.reload
					}),
					/* @__PURE__ */ f(n, {
						primary: !0,
						onClick: o,
						"data-testid": "factory-list-create",
						children: t.list.create
					})
				]
			}),
			/* @__PURE__ */ f(nn, {
				status: S,
				words: t,
				onStatus: s
			}),
			m ? /* @__PURE__ */ f("p", {
				className: "ahk-notice",
				"data-tone": "error",
				role: "alert",
				"data-testid": "factory-list-error",
				children: X(m, t, r)
			}) : null,
			!c && !m ? /* @__PURE__ */ f("p", {
				className: "ahk-muted",
				children: r.loading
			}) : null,
			c && C.length === 0 ? /* @__PURE__ */ f("p", {
				className: "ahk-muted",
				"data-testid": "factory-list-empty",
				children: t.list.empty
			}) : null,
			c && C.length > 0 && T.length === 0 ? /* @__PURE__ */ f("p", {
				className: "ahk-muted",
				"data-testid": "factory-list-empty",
				children: t.list.emptyFiltered
			}) : null,
			T.length > 0 ? /* @__PURE__ */ f("div", {
				className: "ahk-scroll",
				role: "region",
				"aria-label": t.list.heading,
				tabIndex: 0,
				children: /* @__PURE__ */ p("table", {
					className: "ahk-table ahk-f-list",
					"data-testid": "factory-table",
					children: [/* @__PURE__ */ f("thead", { children: /* @__PURE__ */ p("tr", { children: [
						/* @__PURE__ */ f("th", {
							scope: "col",
							children: t.list.source
						}),
						/* @__PURE__ */ f("th", {
							scope: "col",
							children: t.list.title
						}),
						/* @__PURE__ */ f("th", {
							scope: "col",
							children: t.list.state
						}),
						/* @__PURE__ */ f("th", {
							scope: "col",
							children: t.list.now
						}),
						/* @__PURE__ */ f("th", {
							scope: "col",
							children: t.list.units
						}),
						/* @__PURE__ */ f("th", {
							scope: "col",
							className: "ahk-num",
							children: t.list.cost
						}),
						/* @__PURE__ */ f("th", {
							scope: "col",
							children: t.list.attention
						})
					] }) }), /* @__PURE__ */ f("tbody", { children: T.map(({ request: e, cost: n, current: i }, o) => {
						let s = e.attention, c = s && Object.hasOwn(t.attention, s.reason) ? t.attention[s.reason] : null;
						return /* @__PURE__ */ p("tr", {
							className: "ahk-f-row",
							"data-attention": s ? "true" : void 0,
							"data-approval": e.state === "awaiting_approval" ? "true" : void 0,
							"data-testid": `factory-row-${e.id}`,
							children: [
								/* @__PURE__ */ f("td", {
									className: "ahk-nowrap",
									"data-testid": `factory-source-${e.id}`,
									children: e.source.kind === "issue" && e.source.issue_number !== null ? /* @__PURE__ */ f(st, {
										href: e.source.url,
										words: t,
										children: t.list.issue(e.source.issue_number)
									}) : /* @__PURE__ */ f("span", {
										className: "ahk-f-sub",
										children: t.list.page
									})
								}),
								/* @__PURE__ */ f("td", {
									className: "ahk-f-cell-text",
									children: /* @__PURE__ */ f("button", {
										type: "button",
										className: "ahk-rowbtn ahk-f-title",
										onClick: () => a(e.id),
										title: e.title,
										"aria-label": t.list.openTitle(e.title),
										"data-testid": `factory-open-${e.id}`,
										children: e.title
									})
								}),
								/* @__PURE__ */ p("td", {
									className: "ahk-nowrap",
									children: [/* @__PURE__ */ f(de, {
										name: e.state,
										table: t.requestState,
										tone: ue(e.state),
										testId: `factory-state-${e.id}`
									}), /* @__PURE__ */ f("div", {
										style: { marginTop: 6 },
										children: /* @__PURE__ */ f(nt, {
											request: e,
											words: t,
											testId: `factory-steps-${e.id}`
										})
									})]
								}),
								/* @__PURE__ */ f("td", {
									className: "ahk-f-cell-now",
									"data-testid": `factory-now-${e.id}`,
									children: ut(e, i.stages, i.unit_id, t)
								}),
								/* @__PURE__ */ p("td", {
									"data-testid": `factory-units-${e.id}`,
									children: [e.units.length === 0 ? /* @__PURE__ */ f("span", {
										className: "ahk-f-sub",
										children: e.plan_units.length ? t.list.planned(e.plan_units.length) : t.list.noUnits
									}) : null, e.units.map((n) => /* @__PURE__ */ p("div", {
										className: "ahk-f-unit",
										title: `${n.spec.id}: ${K(t.unitState, n.state)}`,
										children: [
											/* @__PURE__ */ f("span", {
												className: "ahk-mono",
												children: n.spec.id
											}),
											/* @__PURE__ */ f(rt, {
												unit: n,
												request: e,
												words: t
											}),
											n.pr ? /* @__PURE__ */ f(st, {
												href: n.pr.url,
												words: t,
												testId: `factory-pr-${e.id}-${n.spec.id}`,
												children: t.list.pr(n.pr.number)
											}) : null,
											/* @__PURE__ */ f("span", {
												className: "ahk-f-sub",
												children: K(t.unitState, n.state)
											})
										]
									}, n.spec.id))]
								}),
								/* @__PURE__ */ p("td", {
									className: "ahk-num ahk-f-cell-cost",
									"data-testid": `factory-cost-${e.id}`,
									children: [it(n, r), at(e, n, t).map((e) => /* @__PURE__ */ f("div", {
										className: "ahk-note",
										children: e
									}, e))]
								}),
								/* @__PURE__ */ f("td", {
									className: "ahk-f-cell-text",
									"data-testid": `factory-attention-${e.id}`,
									children: s ? /* @__PURE__ */ p(d, { children: [
										/* @__PURE__ */ f("span", {
											className: "ahk-warn",
											children: c ? c.what : t.attentionUnknown.what
										}),
										c ? null : /* @__PURE__ */ f("div", {
											className: "ahk-mono",
											children: s.reason
										}),
										s.detail ? /* @__PURE__ */ f("div", {
											className: "ahk-note",
											children: s.detail
										}) : null
									] }) : /* @__PURE__ */ f("span", {
										className: "ahk-f-sub",
										children: t.now.nothing
									})
								})
							]
						}, `${e.id}-${o}`);
					}) })]
				})
			}) : null,
			c ? /* @__PURE__ */ p("p", {
				className: "ahk-note",
				"data-testid": "factory-list-refreshed",
				children: [
					t.list.refreshed(N(c.now, r)),
					" · ",
					t.list.autoRefresh
				]
			}) : null
		]
	});
}
// src/factory/FactorySettings.tsx
var Z = {
	cost_ceiling_usd: [0, 1e5],
	stage_timeout_seconds: [60, 86400],
	stage_retries: [0, 10],
	github_writes_per_hour: [1, 1e3],
	max_ci_red: [1, 20],
	max_not_ready: [1, 20],
	max_verify_failed: [1, 20],
	max_merge_failed: [1, 20],
	poll_seconds: [5, 3600],
	max_parallel_runs: [1, 8]
}, rr = Object.keys(Z), ir = H.filter((e) => Object.values(le).includes(e)), ar = [
	{
		key: "trigger",
		word: "labelTrigger"
	},
	{
		key: "approve",
		word: "labelApprove"
	},
	{
		key: "stop",
		word: "labelStop"
	},
	{
		key: "state_prefix",
		word: "labelStatePrefix"
	}
];
function or(e) {
	return {
		default_branch: e.default_branch,
		merge_method: e.merge_method,
		labels: {
			trigger: e.labels.trigger,
			approve: e.labels.approve,
			stop: e.labels.stop,
			state_prefix: e.labels.state_prefix
		},
		numbers: Object.fromEntries(rr.map((t) => [t, String(e[t])])),
		role_models: Object.fromEntries(ir.map((t) => [t, e.role_models[t] ?? ""]))
	};
}
function sr(e, t) {
	let n = {};
	t.default_branch.trim() && t.default_branch.trim() !== e.default_branch && (n.default_branch = t.default_branch.trim()), t.merge_method !== e.merge_method && ne.includes(t.merge_method) && (n.merge_method = t.merge_method);
	let r = {
		trigger: t.labels.trigger.trim(),
		approve: t.labels.approve.trim(),
		stop: t.labels.stop.trim(),
		state_prefix: t.labels.state_prefix.trim()
	};
	ar.some(({ key: t }) => r[t] && r[t] !== e.labels[t]) && (n.labels = {
		...e.labels,
		...Object.fromEntries(Object.entries(r).filter(([, e]) => e))
	});
	for (let r of rr) {
		let i = t.numbers[r].trim(), a = Number(i), [o, s] = Z[r];
		if (!i || !(r === "cost_ceiling_usd" ? a > o && a <= s : Number.isInteger(a) && a >= o && a <= s)) return {
			body: n,
			bad: r
		};
		a !== e[r] && (n[r] = a);
	}
	let i = e.role_models, a = Object.fromEntries(Object.entries({
		...i,
		...t.role_models
	}).map(([e, t]) => [e, t.trim()]).filter(([, e]) => e));
	return (Object.keys(a).length !== Object.keys(i).length || Object.entries(a).some(([e, t]) => i[e] !== t)) && (n.role_models = a), {
		body: n,
		bad: null
	};
}
function cr({ client: e, words: t, base: r, shown: i = !0, onStatus: a }) {
	let [s, c] = u(null), [l, d] = u(null), [m, h] = u(null), [g, _] = u(null), [v, y] = u(!1), [b, x] = u(null), [S, C] = u(void 0), w = async () => {
		try {
			let [t, n] = await Promise.all([e.settings(), e.actions().catch(() => null)]), r = n?.pending.filter((e) => e.kind === "settings" && !n.settled.some((t) => t.action_id === e.id)).at(-1);
			r && (x(r), C(void 0)), c(t), d(or(t)), h(null);
		} catch (e) {
			h(e ?? /* @__PURE__ */ Error("unknown"));
		}
	};
	o(() => {
		w();
	}, [e]);
	let T = async (t) => {
		if (t.preventDefault(), !s || !l) return;
		_(null), h(null);
		let { body: n, bad: r } = sr(s, l);
		if (r) return _({ badNumber: r });
		if (!Object.keys(n).length) return _("nothingChanged");
		y(!0);
		try {
			let t = await e.saveSettings(n);
			x(t.action), C(void 0);
		} catch (e) {
			h(e ?? /* @__PURE__ */ Error("unknown"));
		} finally {
			y(!1);
		}
	}, E = (e) => {
		C(e), e?.ok && w();
	}, D = (e) => {
		let [n, r] = Z[e];
		return e === "cost_ceiling_usd" ? t.settings.badAmount(t.settings[e], r) : t.settings.badNumber(t.settings[e], n, r);
	}, O = (e) => d((t) => t && e(t));
	return /* @__PURE__ */ p("div", {
		className: "ahk-card",
		"data-testid": "factory-settings",
		children: [
			/* @__PURE__ */ f("h2", { children: t.settings.heading }),
			/* @__PURE__ */ f("p", {
				className: "ahk-muted",
				children: t.settings.intro
			}),
			m ? /* @__PURE__ */ f("p", {
				className: "ahk-notice",
				"data-tone": "error",
				role: "alert",
				"data-testid": "factory-settings-error",
				children: X(m, t, r)
			}) : null,
			!s && !m ? /* @__PURE__ */ f("p", {
				className: "ahk-muted",
				children: r.loading
			}) : null,
			b ? /* @__PURE__ */ f(rn, {
				client: e,
				action: b,
				words: t,
				base: r,
				shown: i,
				onStatus: a,
				onSettled: E,
				children: S === void 0 ? null : /* @__PURE__ */ p("div", {
					className: "ahk-foot",
					children: [S?.ok ? /* @__PURE__ */ f("span", {
						"data-testid": "factory-settings-saved",
						children: t.settings.saved
					}) : null, /* @__PURE__ */ f(n, {
						onClick: () => x(null),
						"data-testid": "factory-settings-again",
						children: t.settings.heading
					})]
				})
			}, b.id) : null,
			s && l && !b ? /* @__PURE__ */ p("form", {
				onSubmit: (e) => void T(e),
				noValidate: !0,
				"data-testid": "factory-settings-form",
				children: [
					/* @__PURE__ */ p("div", {
						className: "ahk-f-form",
						children: [
							/* @__PURE__ */ p("div", {
								className: "ahk-field",
								children: [
									t.settings.repo,
									/* @__PURE__ */ f("span", {
										className: "ahk-mono",
										"data-testid": "factory-settings-repo",
										children: s.repo
									}),
									/* @__PURE__ */ f("span", {
										className: "ahk-note",
										children: s.repo ? t.settings.repoNote : t.settings.repoUnset
									})
								]
							}),
							/* @__PURE__ */ p("label", {
								className: "ahk-field",
								children: [t.settings.default_branch, /* @__PURE__ */ f("input", {
									type: "text",
									value: l.default_branch,
									onChange: (e) => O((t) => ({
										...t,
										default_branch: e.target.value
									})),
									"data-testid": "factory-settings-default_branch"
								})]
							}),
							/* @__PURE__ */ p("label", {
								className: "ahk-field",
								children: [t.settings.merge_method, /* @__PURE__ */ f("select", {
									value: l.merge_method,
									onChange: (e) => O((t) => ({
										...t,
										merge_method: e.target.value
									})),
									"data-testid": "factory-settings-merge_method",
									children: ne.map((e) => /* @__PURE__ */ f("option", {
										value: e,
										children: t.mergeMethod[e]
									}, e))
								})]
							})
						]
					}),
					/* @__PURE__ */ f("h3", { children: t.settings.labels }),
					/* @__PURE__ */ f("div", {
						className: "ahk-f-form",
						children: ar.map(({ key: e, word: n }) => /* @__PURE__ */ p("label", {
							className: "ahk-field",
							children: [t.settings[n], /* @__PURE__ */ f("input", {
								type: "text",
								value: l.labels[e],
								onChange: (t) => O((n) => ({
									...n,
									labels: {
										...n.labels,
										[e]: t.target.value
									}
								})),
								"data-testid": `factory-settings-label-${e}`
							})]
						}, e))
					}),
					/* @__PURE__ */ f("h3", { children: t.settings.limits }),
					/* @__PURE__ */ f("div", {
						className: "ahk-f-form",
						children: rr.map((e) => /* @__PURE__ */ p("label", {
							className: "ahk-field",
							children: [
								t.settings[e],
								/* @__PURE__ */ f("input", {
									type: "number",
									min: Z[e][0],
									max: Z[e][1],
									step: e === "cost_ceiling_usd" ? .5 : 1,
									value: l.numbers[e],
									onChange: (t) => O((n) => ({
										...n,
										numbers: {
											...n.numbers,
											[e]: t.target.value
										}
									})),
									"data-testid": `factory-settings-${e}`
								}),
								e === "cost_ceiling_usd" ? /* @__PURE__ */ f("span", {
									className: "ahk-note",
									children: t.cost.ceilingNote
								}) : null
							]
						}, e))
					}),
					/* @__PURE__ */ f("h3", { children: t.settings.roleModels }),
					/* @__PURE__ */ f("p", {
						className: "ahk-note",
						children: t.settings.roleModelsNote
					}),
					/* @__PURE__ */ f("div", {
						className: "ahk-f-form",
						children: ir.map((e) => /* @__PURE__ */ p("label", {
							className: "ahk-field",
							children: [/* @__PURE__ */ f("span", {
								className: "ahk-mono",
								children: e
							}), /* @__PURE__ */ f("input", {
								type: "text",
								value: l.role_models[e] ?? "",
								placeholder: t.settings.roleModelDefault,
								onChange: (t) => O((n) => ({
									...n,
									role_models: {
										...n.role_models,
										[e]: t.target.value
									}
								})),
								"data-testid": `factory-settings-model-${e}`
							})]
						}, e))
					}),
					g ? /* @__PURE__ */ f("p", {
						className: "ahk-notice",
						"data-tone": "error",
						role: "alert",
						"data-testid": "factory-settings-told",
						children: g === "nothingChanged" ? t.settings.nothingChanged : D(g.badNumber)
					}) : null,
					/* @__PURE__ */ f("div", {
						className: "ahk-foot",
						children: /* @__PURE__ */ f(n, {
							primary: !0,
							type: "submit",
							busy: v,
							"data-testid": "factory-settings-save",
							children: v ? t.settings.saving : t.settings.save
						})
					})
				]
			}) : null
		]
	});
}
// src/factory/FactoryStatus.tsx
function lr({ client: e, words: t, base: r, shown: i }) {
	var a;
	let [o, s] = u(null), [c, l] = u(null), [m, h] = u(null), [g, _] = u(!1), v = en(), y = async () => {
		let t = v();
		_(!0);
		try {
			let n = await e.status();
			if (!t()) return;
			s({
				...n,
				warnings: n.warnings ?? []
			}), h(null);
		} catch (e) {
			t() && h(e ?? /* @__PURE__ */ Error("unknown"));
		} finally {
			_(!1);
		}
		let n = await e.settings().catch(() => null);
		t() && l(n);
	};
	dt(i, y, [e]);
	let b = (a = c?.repo, `cd ${U}/backend && python3 -m factory.resident --data ${U}/data --repo ${a && /^[A-Za-z0-9][A-Za-z0-9-]*\/[A-Za-z0-9._-]+$/.test(a) ? a : ie}`), x = (e, n, r) => e === null ? t.status.unknown : e ? n : r;
	return /* @__PURE__ */ p("div", {
		className: "ahk-card",
		"data-testid": "factory-status",
		children: [
			/* @__PURE__ */ p("div", {
				className: "ahk-f-head",
				children: [/* @__PURE__ */ p("div", {
					className: "ahk-grow",
					children: [/* @__PURE__ */ f("h2", { children: t.status.heading }), /* @__PURE__ */ f("p", {
						className: "ahk-note",
						children: t.status.intro
					})]
				}), /* @__PURE__ */ f(n, {
					onClick: () => void y(),
					busy: g,
					"data-testid": "factory-status-reload",
					children: r.reload
				})]
			}),
			m ? /* @__PURE__ */ f("p", {
				className: "ahk-notice",
				"data-tone": "error",
				role: "alert",
				"data-testid": "factory-status-error",
				children: X(m, t, r)
			}) : null,
			!o && !m ? /* @__PURE__ */ f("p", {
				className: "ahk-muted",
				children: r.loading
			}) : null,
			o ? /* @__PURE__ */ p(d, { children: [
				/* @__PURE__ */ f("p", {
					className: "ahk-f-big",
					"data-tone": o.alive ? "ok" : "warn",
					"data-testid": "factory-status-alive",
					children: o.alive ? t.status.alive : t.status.dead
				}),
				o.alive ? null : /* @__PURE__ */ f("div", {
					className: "ahk-notice",
					"data-tone": "error",
					role: "alert",
					"data-testid": "factory-status-dead",
					children: /* @__PURE__ */ f("p", { children: t.status.deadNote })
				}),
				/* @__PURE__ */ f("h3", { children: t.status.startCommand }),
				/* @__PURE__ */ f("pre", {
					className: "ahk-pre",
					"data-testid": "factory-status-command",
					children: b
				}),
				b.endsWith("owner/name") ? /* @__PURE__ */ f("p", {
					className: "ahk-note",
					"data-testid": "factory-status-command-repo",
					children: t.status.startRepo
				}) : null,
				/* @__PURE__ */ f("p", {
					className: "ahk-note",
					children: t.status.startNote
				}),
				/* @__PURE__ */ p("dl", {
					className: "ahk-f-facts",
					"data-testid": "factory-status-facts",
					children: [
						/* @__PURE__ */ f("dt", { children: t.status.pid }),
						/* @__PURE__ */ f("dd", {
							className: "ahk-mono",
							children: o.pid ?? t.now.nothing
						}),
						/* @__PURE__ */ f("dt", { children: t.status.version }),
						/* @__PURE__ */ f("dd", {
							className: "ahk-mono",
							children: o.version || t.now.nothing
						}),
						/* @__PURE__ */ f("dt", { children: t.status.lastTick }),
						/* @__PURE__ */ f("dd", {
							"data-testid": "factory-status-tick",
							children: Y(o.last_tick, r)
						}),
						/* @__PURE__ */ f("dt", { children: t.status.gateway }),
						/* @__PURE__ */ f("dd", {
							"data-testid": "factory-status-gateway",
							children: x(o.gateway_reachable, t.status.gatewayYes, t.status.gatewayNo)
						}),
						/* @__PURE__ */ f("dt", { children: t.status.approvalMode }),
						/* @__PURE__ */ f("dd", {
							className: "ahk-mono",
							children: o.approval_mode || t.now.nothing
						}),
						/* @__PURE__ */ f("dt", { children: t.status.unattended }),
						/* @__PURE__ */ f("dd", {
							"data-testid": "factory-status-unattended",
							children: x(o.unattended_possible, t.status.unattendedYes, t.status.unattendedNo)
						}),
						/* @__PURE__ */ f("dt", { children: t.status.tokenSource }),
						/* @__PURE__ */ f("dd", {
							"data-testid": "factory-status-token",
							children: K(t.tokenSource, o.token_source)
						}),
						/* @__PURE__ */ f("dt", { children: t.status.writes }),
						/* @__PURE__ */ f("dd", {
							"data-testid": "factory-status-writes",
							children: c ? t.status.writesOf(o.github_writes_last_hour, c.github_writes_per_hour) : t.status.writesUsed(o.github_writes_last_hour)
						}),
						/* @__PURE__ */ f("dt", { children: t.status.protectedBranch }),
						/* @__PURE__ */ f("dd", {
							"data-testid": "factory-status-protected",
							children: x(o.default_branch_protected, t.status.protectedYes, t.status.protectedNo)
						}),
						/* @__PURE__ */ f("dt", { children: t.status.inbox }),
						/* @__PURE__ */ f("dd", {
							"data-testid": "factory-status-inbox",
							children: t.status.inboxCount(o.inbox_pending)
						})
					]
				}),
				/* @__PURE__ */ f("h3", { children: t.status.warnings }),
				o.warnings.length ? /* @__PURE__ */ f("ul", {
					"data-testid": "factory-status-warnings",
					children: o.warnings.map((e) => /* @__PURE__ */ f("li", {
						className: "ahk-warn",
						children: Object.hasOwn(t.warnings, e) ? t.warnings[e] : /* @__PURE__ */ f("span", {
							className: "ahk-mono",
							children: e
						})
					}, e))
				}) : /* @__PURE__ */ f("p", {
					className: "ahk-muted",
					"data-testid": "factory-status-warnings",
					children: t.status.warningsNone
				})
			] }) : null
		]
	});
}
// src/factory/styles.ts
var ur = "\n.ahk-f-head { display: flex; flex-wrap: wrap; align-items: center; gap: 8px 16px; margin: 0 0 12px; }\n.ahk-f-head h2 { margin: 0; font-size: 15px; color: var(--text-strong, var(--text)); }\n.ahk-f-head > .ahk-grow { flex-basis: 240px; }\n.ahk-f-stack { display: grid; gap: 16px; }\n.ahk-f-two { display: grid; grid-template-columns: repeat(auto-fit, minmax(min(280px, 100%), 1fr)); gap: 16px; align-items: start; }\n.ahk-f-title { font-weight: 600; color: var(--text-strong, var(--text)); overflow-wrap: anywhere; display: -webkit-box; -webkit-line-clamp: 2; -webkit-box-orient: vertical; overflow: hidden; }\n.ahk-f-sub { font-size: 12px; color: var(--muted); }\n.ahk-f-link { color: var(--accent); text-decoration: underline; text-underline-offset: 3px; overflow-wrap: anywhere; }\n.ahk-f-link:hover { color: var(--text-strong, var(--text)); }\n.ahk-f-link:focus-visible { outline: 2px solid var(--accent); outline-offset: 2px; border-radius: 2px; }\n.ahk-f-state { display: inline-block; padding: 2px 10px; border-radius: 999px; border: 1px solid var(--border); font-size: 12px; white-space: nowrap; background: var(--bg-elevated); color: var(--text); }\n.ahk-f-state[data-tone=\"ok\"] { border-color: var(--ok, var(--border-strong, var(--border))); color: var(--ok, var(--text)); }\n.ahk-f-state[data-tone=\"warn\"] { border-color: var(--danger); color: var(--danger); background: color-mix(in srgb, var(--danger) 10%, var(--bg-elevated)); }\n.ahk-f-state[data-tone=\"aim\"] { border-color: var(--accent); color: var(--text-strong, var(--text)); background: var(--accent-subtle); }\n.ahk-f-state[data-tone=\"muted\"] { color: var(--muted); }\n.ahk-f-state[data-tone=\"unknown\"] { border-style: dashed; color: var(--muted); font-family: var(--mono, monospace); }\n.ahk-f-steps { display: flex; align-items: center; gap: 0; margin: 0; padding: 0; list-style: none; }\n.ahk-f-steps[data-size=\"large\"] { flex-wrap: wrap; row-gap: 6px; }\n.ahk-f-steps li { position: relative; display: flex; align-items: center; }\n.ahk-f-steps li + li::before { content: \"\"; display: block; width: 8px; height: 2px; background: var(--border); }\n.ahk-f-steps li[data-done=\"true\"] + li::before { background: var(--ok, var(--accent)); }\n.ahk-f-step { display: block; width: 10px; height: 10px; border-radius: 999px; border: 2px solid var(--border-strong, var(--border)); background: var(--card); box-sizing: border-box; }\n.ahk-f-steps[data-size=\"large\"] .ahk-f-step { width: 14px; height: 14px; }\n.ahk-f-steps[data-size=\"large\"] li + li::before { width: 28px; }\nli[data-done=\"true\"] > .ahk-f-step { border-color: var(--ok, var(--accent)); background: var(--ok, var(--accent)); }\nli[data-current=\"true\"] > .ahk-f-step { border-color: var(--accent); background: var(--accent); box-shadow: 0 0 0 3px var(--accent-subtle); animation: ahk-f-pulse 1.8s ease-out infinite; }\nli[data-failed=\"true\"] > .ahk-f-step { border-color: var(--danger); background: var(--danger); animation: none; }\nli[data-off=\"true\"] > .ahk-f-step { border-color: var(--muted); background: var(--muted); animation: none; }\n.ahk-f-stepname { margin-left: 6px; font-size: 12px; color: var(--muted); white-space: nowrap; }\nli[data-current=\"true\"] > .ahk-f-stepname { color: var(--text-strong, var(--text)); font-weight: 600; }\n.ahk-f-unit { display: flex; align-items: center; gap: 8px; margin: 2px 0; font-size: 12px; white-space: nowrap; }\n.ahk-f-unit .ahk-mono { min-width: 22px; }\n.ahk-f-unit .ahk-f-steps { min-width: 154px; }\n.ahk-f-cell-now { min-width: 120px; max-width: 220px; overflow-wrap: anywhere; }\n.ahk-table td.ahk-f-cell-text { min-width: 140px; }\n.ahk-table td.ahk-f-cell-name { overflow-wrap: normal; }\n.ahk-table td.ahk-f-cell-files { min-width: 190px; }\n.ahk-table td.ahk-f-cell-cost { min-width: 106px; }\n.ahk-table td.ahk-f-cell-cost .ahk-note { white-space: normal; max-width: 150px; margin-left: auto; text-wrap: balance; word-break: keep-all; overflow-wrap: anywhere; }\n.ahk-f-list th:first-child, .ahk-f-list td:first-child { padding-left: 10px; }\n.ahk-f-row[data-attention=\"true\"] td { background: color-mix(in srgb, var(--danger) 7%, var(--card)); color: var(--text); }\n.ahk-f-row[data-attention=\"true\"] td:first-child { box-shadow: inset 3px 0 0 var(--danger); }\n.ahk-f-row[data-approval=\"true\"] td:first-child { box-shadow: inset 3px 0 0 var(--accent); }\n.ahk-f-attention { border: 1px solid var(--danger); border-radius: 12px; padding: 14px 16px; background: color-mix(in srgb, var(--danger) 8%, var(--card)); color: var(--text); }\n.ahk-f-attention h3 { margin: 0 0 6px; font-size: 14px; color: var(--danger); font-weight: 600; }\n.ahk-f-approve { margin-top: 12px; border: 1px solid var(--accent); border-radius: 12px; padding: 14px 16px; background: var(--accent-subtle); color: var(--text); }\n.ahk-f-approve h3 { margin: 0 0 6px; font-size: 14px; color: var(--text-strong, var(--text)); font-weight: 600; }\n.ahk-f-approve:focus { outline: 2px solid var(--accent); outline-offset: 2px; }\n.ahk-f-planhead { margin: 18px 0 4px; padding-top: 14px; border-top: 1px solid var(--border); }\n.ahk-f-tab .ahk-pre.ahk-f-text { max-height: min(60vh, 460px); }\n.ahk-f-whole { margin-top: 12px; }\n.ahk-f-whole > summary { cursor: pointer; font-size: 13px; color: var(--text); }\n.ahk-f-whole > summary + * { margin-top: 8px; }\n.ahk-f-wait { margin-top: 12px; border: 1px dashed var(--accent); border-radius: 12px; padding: 12px 16px; background: var(--bg-elevated); color: var(--text); }\n.ahk-f-wait h3 { margin: 0 0 4px; font-size: 13px; color: var(--text-strong, var(--text)); }\n.ahk-f-wait[data-dead=\"true\"] { border: 1px solid var(--danger); }\n.ahk-f-wait[data-dead=\"true\"] h3 { color: var(--danger); }\n.ahk-f-facts { display: grid; grid-template-columns: fit-content(45%) minmax(0, 1fr); gap: 4px 16px; margin: 8px 0; font-size: 13px; }\n.ahk-f-facts dt { color: var(--muted); font-size: 12px; }\n.ahk-f-facts dd { margin: 0; overflow-wrap: anywhere; color: var(--text); }\n.ahk-f-timeline { margin: 0; padding: 0; list-style: none; border-left: 2px solid var(--border); }\n.ahk-f-timeline li { position: relative; padding: 2px 0 8px 14px; font-size: 13px; }\n.ahk-f-timeline li::before { content: \"\"; position: absolute; left: -6px; top: 8px; width: 10px; height: 10px; border-radius: 999px; background: var(--card); border: 2px solid var(--border-strong, var(--border)); box-sizing: border-box; }\n.ahk-f-timeline li[data-tone=\"warn\"]::before { border-color: var(--danger); background: var(--danger); }\n.ahk-f-timeline li[data-tone=\"ok\"]::before { border-color: var(--ok, var(--accent)); background: var(--ok, var(--accent)); }\n.ahk-f-form { display: grid; grid-template-columns: repeat(auto-fit, minmax(min(240px, 100%), 1fr)); gap: 4px 20px; }\n.ahk-f-form .ahk-field { margin-top: 8px; }\n.ahk-f-tab .ahk-field > input[type=\"text\"], .ahk-f-tab .ahk-field > input[type=\"number\"] { margin-left: 0; }\n.ahk-f-tab .ahk-scroll { position: relative; }\n.ahk-f-tab .ahk-seg { flex-wrap: wrap; }\n.ahk-f-tab .ahk-segbtn { white-space: nowrap; }\n.ahk-f-stopped { display: flex; flex-wrap: wrap; align-items: center; gap: 8px 16px; margin: 0 0 12px; }\n.ahk-f-panel:focus { outline: none; }\n.ahk-f-tab > .ahk-bar > .ahk-grow { flex-basis: 320px; }\n.ahk-card .ahk-f-big { font-size: 22px; font-weight: 600; color: var(--text-strong, var(--text)); }\n.ahk-card .ahk-f-big[data-tone=\"warn\"] { color: var(--danger); }\n.ahk-card .ahk-f-big[data-tone=\"ok\"] { color: var(--ok, var(--text)); }\n@keyframes ahk-f-pulse { 0% { box-shadow: 0 0 0 3px var(--accent-subtle); } 50% { box-shadow: 0 0 0 6px var(--accent-subtle); } 100% { box-shadow: 0 0 0 3px var(--accent-subtle); } }\n@media (prefers-reduced-motion: reduce) { li[data-current=\"true\"] > .ahk-f-step { animation: none; } }\n@media (max-width: 640px) {\n  .ahk-f-headline > .ahk-grow { flex-basis: 100%; order: 1; }\n  .ahk-f-steps[data-size=\"large\"] .ahk-f-stepname { display: none; }\n  .ahk-f-steps[data-size=\"large\"] li + li::before { width: 7px; }\n  .ahk-f-plan, .ahk-f-plan tbody, .ahk-f-plan tr, .ahk-f-plan td { display: block; }\n  .ahk-f-plan thead { display: none; }\n  .ahk-f-plan tr { padding: 8px 0; border-bottom: 1px solid var(--border); }\n  .ahk-table.ahk-f-plan td { min-width: 0; padding: 2px 0; border-bottom: 0; white-space: normal; }\n  .ahk-f-plan td::before { content: attr(data-label) \": \"; font-family: var(--font-body, inherit); color: var(--muted); }\n  .ahk-f-unitrow { grid-template-columns: auto minmax(0, 1fr); }\n  .ahk-f-unitrow > .ahk-f-since { grid-column: 2; white-space: normal; }\n}\n", dr = [
	"list",
	"create",
	"settings",
	"status"
];
function ei({ client: e, useWords: t, shown: n = !0 }) {
	let r = t(), i = function(e) {
		return G[E(e.locale)];
	}(r), [a, s] = u("list"), [c, d] = u(null), [m, h] = u(!1);
	a === "create" && !m && h(!0);
	let g = l(null), [_, v] = u(0);
	o(() => {
		_ && g.current?.focus();
	}, [_]);
	let y = (e) => {
		s(e), v((e) => e + 1);
	}, b = (e) => {
		d(e), y("detail");
	}, x = () => y("status");
	return /* @__PURE__ */ p("div", {
		className: "ahk-f-tab",
		"data-testid": "factory-tab",
		children: [
			/* @__PURE__ */ f("style", { children: ur }),
			/* @__PURE__ */ p("div", {
				className: "ahk-bar",
				children: [/* @__PURE__ */ f("div", {
					className: "ahk-seg",
					role: "group",
					"aria-label": i.pagesLabel,
					children: dr.map((e) => /* @__PURE__ */ f("button", {
						type: "button",
						className: "ahk-segbtn",
						"aria-pressed": a === e || e === "list" && a === "detail",
						onClick: () => s(e),
						"data-testid": `factory-page-${e}`,
						children: i.pages[e]
					}, e))
				}), /* @__PURE__ */ f("span", {
					className: "ahk-note ahk-grow",
					children: i.intro
				})]
			}),
			/* @__PURE__ */ p("div", {
				ref: g,
				tabIndex: -1,
				className: "ahk-f-panel",
				role: "region",
				"aria-label": i.pages[a],
				"data-testid": "factory-panel",
				children: [
					a === "list" ? /* @__PURE__ */ f(nr, {
						client: e,
						words: i,
						base: r,
						shown: n,
						onOpen: b,
						onCreate: () => y("create"),
						onStatus: x
					}) : null,
					a === "detail" && c ? /* @__PURE__ */ f(tr, {
						client: e,
						words: i,
						base: r,
						id: c,
						shown: n,
						onBack: () => y("list"),
						onStatus: x
					}, c) : null,
					m ? /* @__PURE__ */ f("div", {
						hidden: a !== "create",
						children: /* @__PURE__ */ f(on, {
							client: e,
							words: i,
							base: r,
							shown: n && a === "create",
							onOpen: b,
							onStatus: x
						})
					}) : null,
					a === "settings" ? /* @__PURE__ */ f(cr, {
						client: e,
						words: i,
						base: r,
						shown: n,
						onStatus: x
					}) : null,
					a === "status" ? /* @__PURE__ */ f(lr, {
						client: e,
						words: i,
						base: r,
						shown: n
					}) : null
				]
			})
		]
	});
}
// src/KitPanel.tsx
var ti = "nothing-chosen", ni = {
	missing: "muted",
	unfinished: "warn",
	installed: "ok",
	changed: "warn"
}, ri = (e) => e === "missing" || e === "unfinished";
function ii({ client: e, onInstalled: i }) {
	let a = D(), [s, c] = u(null), [l, m] = u([]), [h, g] = u([]), [_, v] = u(null), [y, x] = u(null), [S, C] = u(!1), [w, T] = u(null), E = async () => {
		x(null);
		try {
			c(await e.kit());
		} catch (e) {
			x(e ?? /* @__PURE__ */ Error("unknown"));
		}
	};
	o(() => {
		E();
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
		if (!l.length) x(ti);
		else {
			C(!0), x(null);
			try {
				let t = await e.install(l, h.filter((e) => l.includes(e)));
				T(t), m([]), g([]), await E(), i();
			} catch (e) {
				x(e ?? /* @__PURE__ */ Error("unknown"));
			} finally {
				C(!1);
			}
		}
	}, A = _ ?? [], j = new Set(A.map((e) => e.name)), M = l.length > 0 && _ !== null && j.size === l.length && l.every((e) => j.has(e)), N = w?.failed ?? [], P = N.filter((e) => e.other), F = Array.from(new Set(N.filter((e) => !e.other).map((e) => b(e.thrown, a).message))), ee = (e) => N.some((t) => !t.stays && s?.find((e) => e.name === t.name)?.state === e);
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
				children: y === ti ? a.kit.nothingChosen : b(y, a).message
			}) : null,
			!s && !y ? /* @__PURE__ */ f("p", {
				className: "ahk-muted",
				children: a.loading
			}) : null,
			s ? /* @__PURE__ */ p(d, { children: [
				/* @__PURE__ */ f("div", {
					className: "ahk-bar",
					children: /* @__PURE__ */ f(n, {
						onClick: () => m(s.filter((e) => ri(e.state)).map((e) => e.name)),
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
							variant: ni[e.state],
							"data-testid": `kit-state-${e.name}`,
							children: a.kit[e.state]
						}),
						/* @__PURE__ */ f("span", {
							className: "ahk-kitabout",
							children: e.description
						}),
						ri(e.state) ? null : /* @__PURE__ */ p("label", {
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
						ee("unfinished") ? /* @__PURE__ */ f("p", { children: a.kit.hintUnfinished }) : null,
						ee("changed") ? /* @__PURE__ */ f("p", { children: a.kit.hintChanged }) : null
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
var Q = {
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
}, ai = .52, oi = Q.width - Q.textX - Q.textRight, si = Math.floor(oi / (13 * ai)), ci = Math.floor(oi / (11 * ai)), li = "…", ui = 2;
function di(e) {
	let t = e.codePointAt(0) ?? 0;
	return t < 128 ? /[ijlI.,:;'!| ftr()[\]/\\-]/.test(e) ? 1 : /[mwMW@%&]/.test(e) ? 1.8 : /[A-Z]/.test(e) ? 1.4 : 1.1 : t >= 65377 && t <= 65439 ? 1 : 2;
}
function ea(e) {
	return e.replace(/\s+/g, " ").trim();
}
function ta(e) {
	let t = 0;
	for (let n of ea(e)) t += di(n);
	return t;
}
function na(e, t) {
	let n = ea(e);
	if (ta(n) <= t) return n;
	let r = t - ui, i = 0, a = "";
	for (let e of n) {
		let t = di(e);
		if (i + t > r) break;
		i += t, a += e;
	}
	return a.trimEnd() + li;
}
function ra(e, t) {
	return Number(t.state === "running") - Number(e.state === "running") || (ia(t.started) ?? -1e400) - (ia(e.started) ?? -1e400) || (e.id < t.id ? -1 : +(e.id > t.id));
}
function ia(e) {
	if (!e) return null;
	let t = Date.parse(e);
	return Number.isNaN(t) ? null : t;
}
function aa(e, t) {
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
function oa(e, t) {
	let n = /* @__PURE__ */ new Map(), r = /* @__PURE__ */ new Map(), i = e.filter((t, n) => e.findIndex((e) => e.id === t.id) === n);
	if (!i.length) return {
		width: 0,
		height: 0,
		at: n,
		depth: r
	};
	let a = aa(i, t), o = /* @__PURE__ */ new Map(), s = [];
	for (let e of i) {
		let t = a.get(e.id);
		t === void 0 ? s.push(e) : o.set(t, [...o.get(t) ?? [], e]);
	}
	s.sort(ra);
	for (let e of o.values()) e.sort(ra);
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
		x: Q.pad + (r.get(e.id) ?? 0) * (Q.width + Q.gapX),
		y: Q.pad + (c.get(e.id) ?? 0) * (Q.height + Q.gapY),
		width: Q.width,
		height: Q.height
	});
	return {
		width: Q.pad * 2 + (u + 1) * Q.width + u * Q.gapX,
		height: Q.pad * 2 + l * Q.height + Math.max(l - 1, 0) * Q.gapY,
		at: n,
		depth: r
	};
}
// src/LiveGraph.tsx
var sa = 2e3, ca = 6e3, la = 700, ua = [
	"running",
	"idle",
	"done"
];
function da() {
	try {
		return typeof window < "u" && typeof window.matchMedia == "function" && window.matchMedia("(prefers-reduced-motion: reduce)").matches;
	} catch {
		return !1;
	}
}
function eo(e) {
	return e === "running" ? "ok" : e === "done" ? "muted" : "aim";
}
function to({ state: e, cx: t, cy: n }) {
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
function no({ client: e, project: r, shown: i, pollMs: m = sa }) {
	let h = D(), [g, _] = u(null), [v, y] = u(null), [x, S] = u(null), [C, w] = u("recent"), [T] = u(da), E = l(null), O = l(/* @__PURE__ */ new Map()), A = l(/* @__PURE__ */ new Map()), j = l(null), [, M] = u(0), P = l(null), F = () => typeof document > "u" || document.visibilityState !== "hidden", ee = a(async () => {
		try {
			let t = await e.activity(r, E.current, C);
			E.current = t.now;
			let n = Date.now();
			for (let e of t.recent) O.current.set(e.to, n + ca);
			if (j.current) for (let e of t.nodes) j.current.has(e.id) || A.current.set(e.id, n + la);
			j.current = new Set(t.nodes.map((e) => e.id));
			for (let e of [O.current, A.current]) for (let [t, r] of e) r <= n && e.delete(t);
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
		E.current = null, O.current.clear(), A.current.clear(), j.current = null, S(null), _(null);
	}, [r]), o(() => {
		A.current.clear(), j.current = null;
	}, [C]), o(() => {
		if (!i) return;
		let e = !1, t = () => {
			!e && F() && ee();
		};
		t();
		let n = m > 0 ? window.setInterval(t, m) : 0, r = () => {
			document.visibilityState === "visible" && t();
		};
		document.addEventListener("visibilitychange", r);
		let a = m > 0 ? window.setInterval(() => M((e) => e + 1), 1e3) : 0;
		return () => {
			e = !0, n && window.clearInterval(n), a && window.clearInterval(a), document.removeEventListener("visibilitychange", r);
		};
	}, [
		i,
		ee,
		m
	]), s(() => {
		for (let e of P.current?.querySelectorAll(".ahk-label, .ahk-sublabel") ?? []) e.removeAttribute("textLength"), e.removeAttribute("lengthAdjust"), typeof e.getComputedTextLength == "function" && e.getComputedTextLength() > oi && (e.setAttribute("textLength", String(oi)), e.setAttribute("lengthAdjust", "spacingAndGlyphs"));
	});
	let I = g?.nodes ?? [], L = g?.edges ?? [], R = c(() => oa(I, L), [I, L]), z = c(() => new Map(I.map((e) => [e.id, e])), [I]), B = x ? z.get(x) ?? null : null, V = Date.now(), te = (e) => !T && (O.current.get(e) ?? 0) > V, H = (e) => !T && (A.current.get(e) ?? 0) > V, ne = g?.hidden ?? 0, re = g?.total ?? I.length, U = Math.max(1, Math.round((g?.window_seconds ?? 3600) / 60)), ie = Math.max(1, Math.round((m > 0 ? m : sa) / 1e3));
	return /* @__PURE__ */ p("div", {
		className: "ahk-card",
		children: [
			/* @__PURE__ */ p("div", {
				className: "ahk-livehead",
				children: [/* @__PURE__ */ p("div", {
					className: "ahk-grow",
					children: [/* @__PURE__ */ f("h2", { children: h.live.heading }), /* @__PURE__ */ f("p", {
						className: "ahk-muted",
						children: h.live.intro(ie)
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
					children: ua.map((e) => /* @__PURE__ */ p("li", {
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
								children: /* @__PURE__ */ f(to, {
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
					children: h.live.updatedAt(N(g.now, h))
				})]
			}) : null,
			g ? /* @__PURE__ */ p("p", {
				className: "ahk-note",
				"data-testid": "live-scope",
				children: [C === "recent" ? h.live.recentHint(U) : h.live.allHint(g.limit ?? I.length), ne > 0 ? /* @__PURE__ */ p("span", {
					"data-testid": "live-hidden",
					children: [" ", h.live.hidden(ne)]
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
						g && I.length === 0 ? /* @__PURE__ */ f("div", {
							className: "ahk-graphempty",
							"data-testid": "live-empty",
							children: re === 0 ? /* @__PURE__ */ f("p", {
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
						I.length > 0 ? /* @__PURE__ */ f("div", {
							className: "ahk-graphwrap",
							role: "group",
							"aria-label": h.live.frameLabel,
							tabIndex: 0,
							"data-testid": "live-frame",
							children: /* @__PURE__ */ p("svg", {
								ref: P,
								className: "ahk-graph",
								width: R.width,
								height: R.height,
								viewBox: `0 0 ${R.width} ${R.height}`,
								role: "img",
								"aria-label": h.live.heading,
								"data-testid": "live-graph",
								"data-reduced-motion": T ? "true" : void 0,
								children: [L.map((e) => {
									let t = R.at.get(e.from), n = R.at.get(e.to);
									return !t || !n ? null : /* @__PURE__ */ f("path", {
										className: te(e.to) ? "ahk-edge ahk-flow" : "ahk-edge",
										"data-live": z.get(e.to)?.state === "running" ? "true" : void 0,
										"data-testid": "live-edge",
										d: function(e, t) {
											let n = e.x + e.width, r = e.y + e.height / 2, i = t.x, a = t.y + t.height / 2, o = Math.max((i - n) / 2, 12);
											return `M ${n} ${r} C ${n + o} ${r}, ${i - o} ${a}, ${i} ${a}`;
										}(t, n)
									}, `${e.from}->${e.to}`);
								}), I.map((e) => {
									let t = R.at.get(e.id);
									if (!t) return null;
									let n = e.agent || e.label || e.id, r = function(e, t) {
										let n = t.kind[e.kind] ?? e.kind;
										return e.kind === "subagent" ? e.task_preview || n : e.label && e.label !== e.agent && e.label !== e.id ? e.label : n;
									}(e, h), i = e.state === "running", a = t.x + Q.markX, o = t.y + t.height / 2, s = () => S(e.id);
									return /* @__PURE__ */ p("g", {
										className: H(e.id) ? "ahk-cardg ahk-appear" : "ahk-cardg",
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
											/* @__PURE__ */ f(to, {
												state: e.state,
												cx: a,
												cy: o
											}),
											/* @__PURE__ */ f("text", {
												className: "ahk-label",
												x: t.x + Q.textX,
												y: t.y + Q.labelY,
												children: na(n, si)
											}),
											/* @__PURE__ */ f("text", {
												className: "ahk-sublabel",
												x: t.x + Q.textX,
												y: t.y + Q.sublabelY,
												children: na(r, ci)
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
								ua.map((e) => /* @__PURE__ */ p("li", { children: [/* @__PURE__ */ f("svg", {
									className: "ahk-markicon",
									viewBox: "0 0 14 14",
									width: 14,
									height: 14,
									"aria-hidden": "true",
									children: /* @__PURE__ */ f(to, {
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
					children: [/* @__PURE__ */ f("h2", { children: h.live.detail }), B ? /* @__PURE__ */ f(ro, {
						node: B,
						nodes: I,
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
				] }) }), /* @__PURE__ */ f("tbody", { children: I.map((e) => /* @__PURE__ */ p("tr", {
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
								variant: eo(e.state),
								children: h.state[e.state]
							})
						}),
						/* @__PURE__ */ f("td", {
							className: "ahk-nowrap",
							children: k(e.started, h)
						})
					]
				}, e.id)) })]
			}),
			L.length ? /* @__PURE__ */ p("table", {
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
				] }) }), /* @__PURE__ */ f("tbody", { children: L.map((e) => /* @__PURE__ */ p("tr", { children: [
					/* @__PURE__ */ f("td", { children: z.get(e.from)?.label ?? e.from }),
					/* @__PURE__ */ f("td", { children: z.get(e.to)?.label ?? e.to }),
					/* @__PURE__ */ f("td", {
						className: "ahk-nowrap",
						children: k(e.at, h)
					})
				] }, `${e.from}->${e.to}`)) })]
			}) : null
		]
	});
}
function ro({ node: e, nodes: n, words: r }) {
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
			variant: eo(e.state),
			children: r.state[e.state]
		}) }),
		/* @__PURE__ */ f("dt", {
			className: "ahk-note",
			children: r.live.started
		}),
		/* @__PURE__ */ f("dd", { children: k(e.started, r) }),
		/* @__PURE__ */ f("dt", {
			className: "ahk-note",
			children: r.live.updated
		}),
		/* @__PURE__ */ f("dd", { children: k(e.updated, r) }),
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
var io = "https://github.com/Sibakeny/agent-harness-kit/issues/new", ao = [
	7,
	30,
	90
], $ = (e) => e.cost + e.estimated;
function oo(e, t) {
	if ($(e) === 0) return t.spend.noAmount;
	let n = j($(e), t);
	return e.estimated > 0 ? t.spend.about(n) : n;
}
function so(e, t) {
	let n = $(e) > 0 ? oo(e, t) : "", r = e.credits > 0 ? t.spend.inCredits(M(e.credits, t)) : "";
	return n && r ? t.spend.both(n, r) : n || r || t.spend.noAmount;
}
function co({ client: e, project: t, shown: r, known: i, onOpen: s }) {
	let c = D(), [m, h] = u(30), [g, _] = u(null), [v, y] = u(null), [x, S] = u(!1), C = l(0), w = a(async () => {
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
	let T = g && g.days === m && g.project === t ? g : null, E = T?.total, O = E ? $(E) > 0 : !1, N = E ? E.credits > 0 : !1, P = T ? T.problems.length > 0 && !T.recorded : !1, F = (e) => {
		let [t, n] = O ? [$(e), E ? $(E) : 0] : [e.credits, E?.credits ?? 0];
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
						children: ao.map((e) => /* @__PURE__ */ f("button", {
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
			T && E ? /* @__PURE__ */ p(d, { children: [
				T.agents.length ? /* @__PURE__ */ p(d, { children: [
					/* @__PURE__ */ p("dl", {
						className: "ahk-sums",
						"data-testid": "spend-total",
						children: [
							O || !N ? /* @__PURE__ */ p("div", { children: [/* @__PURE__ */ f("dt", { children: c.spend.dollars }), /* @__PURE__ */ f("dd", { children: oo(E, c) })] }) : null,
							N ? /* @__PURE__ */ p("div", { children: [/* @__PURE__ */ f("dt", { children: c.spend.credits }), /* @__PURE__ */ f("dd", { children: M(E.credits, c) })] }) : null,
							/* @__PURE__ */ p("div", { children: [/* @__PURE__ */ f("dt", { children: c.spend.turns }), /* @__PURE__ */ f("dd", { children: E.turns.toLocaleString(c.locale) })] })
						]
					}),
					E.estimated > 0 ? /* @__PURE__ */ p("div", {
						className: "ahk-note",
						"data-testid": "spend-estimated",
						children: [/* @__PURE__ */ f("p", { children: c.spend.estimatedNote(j(E.estimated, c)) }), /* @__PURE__ */ p("details", {
							className: "ahk-parts",
							children: [/* @__PURE__ */ f("summary", { children: c.spend.estimateHow }), /* @__PURE__ */ f("p", { children: c.spend.estimateWhy })]
						})]
					}) : null,
					E.unpriced > 0 ? /* @__PURE__ */ f("p", {
						className: "ahk-note",
						"data-testid": "spend-unpriced",
						children: c.spend.unpricedNote(E.unpriced)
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
									children: O && N ? c.spend.shareDollars : c.spend.share
								}),
								O || !N ? /* @__PURE__ */ f("th", {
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
												/* @__PURE__ */ f(es, {
													title: c.spend.uses,
													parts: e.uses,
													label: (e) => function(e, t) {
														return Object.hasOwn(t.spend.use, e) ? t.spend.use[e] : e || t.spend.unknown;
													}(e, c),
													words: c
												}),
												/* @__PURE__ */ f(es, {
													title: c.list.model,
													parts: e.models,
													label: (e) => e || c.spend.unknown,
													words: c
												}),
												e.estimated > 0 ? /* @__PURE__ */ f("p", {
													className: "ahk-note",
													children: c.spend.recorded(j(e.cost, c), j(e.estimated, c))
												}) : null
											]
										})]
									}),
									/* @__PURE__ */ f("td", {
										className: "ahk-nowrap",
										children: /* @__PURE__ */ f(lo, {
											value: F(e),
											words: c
										})
									}),
									O || !N ? /* @__PURE__ */ f("td", {
										className: "ahk-num",
										children: oo(e, c)
									}) : null,
									N ? /* @__PURE__ */ f("td", {
										className: "ahk-num",
										children: e.credits > 0 ? M(e.credits, c) : c.spend.noAmount
									}) : null,
									/* @__PURE__ */ f("td", {
										className: "ahk-num",
										children: e.turns.toLocaleString(c.locale)
									}),
									/* @__PURE__ */ f("td", {
										className: "ahk-num",
										children: uo(e, c)
									}),
									/* @__PURE__ */ f("td", {
										className: "ahk-num",
										children: function(e, t) {
											return A(e, t, {
												notation: "compact",
												maximumSignificantDigits: 3
											});
										}(e.tokens, c)
									}),
									/* @__PURE__ */ f("td", {
										className: "ahk-nowrap",
										children: k(e.last, c)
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
					children: c.spend.elsewhere(so(T.elsewhere, c))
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
function lo({ value: e, words: t }) {
	return e === null ? /* @__PURE__ */ f(d, { children: t.spend.noAmount }) : /* @__PURE__ */ p(d, { children: [/* @__PURE__ */ f("span", {
		className: "ahk-meter",
		"aria-hidden": "true",
		children: /* @__PURE__ */ f("span", { style: { width: `${Math.min(100, e * 100)}%` } })
	}), function(e, t) {
		let n = (e) => A(e, t, {
			style: "percent",
			maximumFractionDigits: 0
		});
		return e > 0 && e < .01 ? `< ${n(.01)}` : n(e);
	}(e, t)] });
}
function uo(e, t) {
	let n = e.turns - e.unpriced;
	return n <= 0 || $(e) > 0 && e.credits > 0 ? t.spend.noAmount : $(e) > 0 ? oo({
		...e,
		cost: e.cost / n,
		estimated: e.estimated / n
	}, t) : e.credits > 0 ? t.spend.inCredits(M(e.credits / n, t)) : t.spend.noAmount;
}
function es({ title: e, parts: t, label: n, words: r }) {
	return /* @__PURE__ */ p("dl", {
		className: "ahk-partlist",
		children: [/* @__PURE__ */ f("dt", { children: e }), t.map((e) => /* @__PURE__ */ p("dd", { children: [
			n(e.name),
			": ",
			so(e, r),
			" · ",
			r.spend.times(e.turns)
		] }, e.name))]
	});
}
// src/styles.ts
var ts = "\n.ahk-page { padding: 0 24px 40px; overflow-y: auto; flex: 1; min-height: 0; color: var(--text); }\n.ahk-page input[type=\"checkbox\"], .ahk-page input[type=\"radio\"] { accent-color: var(--accent); }\n.ahk-page input[type=\"text\"], .ahk-page input[type=\"number\"], .ahk-page input:not([type]), .ahk-page textarea, .ahk-page select { box-sizing: border-box; padding: 6px 10px; border: 1px solid var(--border-strong, var(--border)); border-radius: 8px; background: var(--bg); color: var(--text); font: inherit; font-size: 13px; line-height: 1.4; }\n.ahk-page input[type=\"text\"]:hover, .ahk-page input[type=\"number\"]:hover, .ahk-page textarea:hover, .ahk-page select:hover { border-color: var(--muted); }\n.ahk-page input[type=\"text\"]:focus-visible, .ahk-page input[type=\"number\"]:focus-visible, .ahk-page input:not([type]):focus-visible, .ahk-page textarea:focus-visible, .ahk-page select:focus-visible { outline: 2px solid var(--accent); outline-offset: 1px; border-color: var(--accent); }\n.ahk-page label > input[type=\"text\"], .ahk-page label > input[type=\"number\"], .ahk-page label > select { margin-left: 6px; }\n.ahk-bar { display: flex; flex-wrap: wrap; align-items: center; gap: 8px 12px; margin-bottom: 12px; }\n.ahk-topbar { min-height: 46px; }\n.ahk-grow { flex: 1; min-width: 0; }\n.ahk-path { font-family: var(--mono, monospace); font-size: 12px; color: var(--muted); overflow-wrap: anywhere; }\n.ahk-muted { color: var(--muted); font-size: 13px; }\n.ahk-note { font-size: 12px; color: var(--muted); }\n.ahk-request { color: var(--text); font-size: 13px; text-decoration: underline; text-underline-offset: 3px; }\n.ahk-request:hover { color: var(--text-strong, var(--text)); }\n.ahk-ok { color: var(--ok, var(--text)); font-size: 13px; }\n.ahk-warn { color: var(--danger); font-size: 13px; }\n.ahk-hidden { position: absolute; width: 1px; height: 1px; overflow: hidden; clip: rect(0 0 0 0); white-space: nowrap; }\n.ahk-notice { border: 1px solid var(--border); border-radius: 8px; padding: 10px 12px; margin: 0 0 12px; font-size: 13px; background: var(--bg-elevated); color: var(--text); }\n.ahk-notice[data-tone=\"error\"] { border-color: var(--danger); }\n.ahk-notice[data-tone=\"ok\"] { border-color: var(--ok, var(--border-strong, var(--border))); }\n.ahk-tabs { display: flex; flex-wrap: wrap; gap: 4px; border-bottom: 1px solid var(--border); margin: 8px 0 16px; }\n.ahk-tab { padding: 8px 14px; border: 1px solid transparent; border-bottom: 0; border-radius: 8px 8px 0 0; background: transparent; color: var(--muted); font: inherit; font-size: 14px; white-space: nowrap; cursor: pointer; }\n.ahk-tab:hover { color: var(--text); background: var(--bg-hover); }\n.ahk-tab[aria-selected=\"true\"] { color: var(--text-strong, var(--text)); border-color: var(--border); background: var(--card); font-weight: 600; }\n.ahk-tab:focus-visible { outline: 2px solid var(--accent); outline-offset: -2px; }\n@media (max-width: 400px) { .ahk-tabs { gap: 2px; } .ahk-tab { padding: 8px 5px; } }\n.ahk-card { border: 1px solid var(--border-strong, var(--border)); border-radius: 12px; padding: 16px 18px; background: var(--card); color: var(--card-fg, var(--text)); box-shadow: var(--shadow-sm, none); min-width: 0; }\n.ahk-card h2, .ahk-card h3 { margin: 0 0 8px; font-size: 15px; color: var(--text-strong, var(--text)); }\n.ahk-card h3 { font-size: 13px; color: var(--muted); font-weight: 500; margin-top: 12px; }\n.ahk-card p { margin: 6px 0; font-size: 13px; }\n.ahk-layout { display: grid; grid-template-columns: minmax(0, 3fr) minmax(260px, 2fr); gap: 16px; align-items: start; }\n@media (max-width: 860px) { .ahk-layout { grid-template-columns: minmax(0, 1fr); } }\n.ahk-table { border-collapse: collapse; width: 100%; font-size: 13px; }\n.ahk-table th, .ahk-table td { text-align: left; padding: 6px 10px 6px 0; border-bottom: 1px solid var(--border); vertical-align: top; }\n.ahk-table th { font-weight: 500; color: var(--muted); font-size: 12px; }\n.ahk-table tr[aria-selected=\"true\"] td { background: var(--accent-subtle); color: var(--text-strong, var(--text)); }\n.ahk-table td, .ahk-card dd { overflow-wrap: anywhere; }\n.ahk-table th, .ahk-nowrap { white-space: nowrap; }\n.ahk-table td.ahk-nowrap { overflow-wrap: normal; }\n.ahk-scroll { overflow-x: auto; background-image: linear-gradient(to right, var(--card) 40%, transparent), linear-gradient(to left, var(--card) 40%, transparent), linear-gradient(to right, color-mix(in srgb, var(--text-strong, var(--text)) 18%, transparent), transparent), linear-gradient(to left, color-mix(in srgb, var(--text-strong, var(--text)) 18%, transparent), transparent); background-position: left center, right center, left center, right center; background-size: 48px 100%, 48px 100%, 16px 100%, 16px 100%; background-repeat: no-repeat; background-attachment: local, local, scroll, scroll; }\n.ahk-scroll:focus-visible { outline: 2px solid var(--accent); outline-offset: 2px; }\n.ahk-table th.ahk-num, .ahk-table td.ahk-num { text-align: right; padding-right: 16px; white-space: nowrap; overflow-wrap: normal; font-variant-numeric: tabular-nums; }\n.ahk-table td.ahk-who { min-width: 168px; }\n.ahk-meter { display: inline-block; width: 72px; height: 6px; margin-right: 8px; border-radius: 999px; background: var(--bg-hover); vertical-align: middle; overflow: hidden; }\n.ahk-meter > span { display: block; height: 100%; border-radius: 999px; background: var(--accent); }\n.ahk-sums { display: flex; flex-wrap: wrap; gap: 8px 28px; margin: 12px 0 8px; }\n.ahk-sums dt { font-size: 12px; color: var(--muted); }\n.ahk-sums dd { margin: 0; font-size: 22px; font-weight: 600; color: var(--text-strong, var(--text)); font-variant-numeric: tabular-nums; }\n.ahk-parts { margin-top: 2px; font-size: 12px; color: var(--muted); }\n.ahk-parts summary { cursor: pointer; }\n.ahk-partlist { margin: 4px 0; }\n.ahk-partlist dt { font-size: 12px; color: var(--muted); }\n.ahk-partlist dd { margin: 0 0 0 12px; color: var(--text); }\n.ahk-table + .ahk-table { margin-top: 14px; }\n.ahk-rowbtn { background: transparent; border: 0; padding: 0; font: inherit; color: var(--accent); cursor: pointer; text-align: left; text-decoration: underline; text-decoration-thickness: 1px; text-underline-offset: 3px; }\n.ahk-rowbtn:hover { color: var(--text-strong, var(--text)); text-decoration-thickness: 2px; }\n.ahk-rowbtn:focus-visible { outline: 2px solid var(--accent); outline-offset: 2px; border-radius: 2px; }\n.ahk-mono { font-family: var(--mono, monospace); font-size: 12px; overflow-wrap: anywhere; }\n.ahk-chip { display: inline-block; padding: 1px 8px; margin: 0 4px 2px 0; border: 1px solid var(--border); border-radius: 999px; font-size: 11px; background: var(--bg-elevated); color: var(--text); }\n.ahk-chipbtn { border: 0; background: transparent; color: var(--muted); font: inherit; font-size: 11px; cursor: pointer; padding: 0 0 0 4px; }\n.ahk-chipbtn:hover { color: var(--danger); }\n.ahk-field { display: flex; flex-direction: column; gap: 4px; margin-top: 10px; font-size: 12px; color: var(--muted); }\n.ahk-page .ahk-field > input, .ahk-page .ahk-field > textarea, .ahk-page .ahk-field > select { width: 100%; margin-left: 0; padding: 7px 10px; }\n.ahk-page .ahk-field > textarea { min-height: 180px; font-family: var(--mono, monospace); font-size: 12px; resize: vertical; }\n.ahk-checks { display: flex; flex-wrap: wrap; gap: 6px 14px; margin: 4px 0 0; padding: 0; border: 0; font-size: 13px; color: var(--text); }\n.ahk-checks legend { padding: 0; font-size: 12px; color: var(--muted); margin-bottom: 4px; }\n.ahk-checks label { display: inline-flex; align-items: center; gap: 4px; }\n.ahk-foot { display: flex; flex-wrap: wrap; align-items: center; gap: 8px; margin-top: 12px; }\n.ahk-pre { font-family: var(--mono, monospace); font-size: 12px; white-space: pre-wrap; overflow-wrap: anywhere; padding: 8px 10px; border: 1px solid var(--border); border-radius: 8px; background: var(--bg-elevated); color: var(--text); max-height: 240px; overflow: auto; margin: 6px 0 0; }\n.ahk-kitrow { display: grid; grid-template-columns: auto minmax(0, 1fr) auto; gap: 4px 12px; align-items: start; padding: 8px 10px; border: 1px solid var(--border); border-radius: 8px; margin-bottom: 6px; background: var(--bg-elevated); color: var(--text); }\n.ahk-kitrow[data-picked=\"true\"] { border-color: var(--accent); background: var(--accent-subtle); }\n.ahk-kitname { font-family: var(--mono, monospace); font-size: 13px; }\n.ahk-kitabout { grid-column: 2; font-size: 12px; color: var(--muted); }\n.ahk-plan { margin-top: 12px; }\n.ahk-planfile { border: 1px solid var(--border); border-radius: 8px; padding: 8px 12px; margin-bottom: 8px; background: var(--bg-elevated); color: var(--text); }\n.ahk-planfile summary { cursor: pointer; font-size: 13px; }\n.ahk-inset { background: var(--bg-elevated); box-shadow: none; }\n.ahk-livehead { display: flex; flex-wrap: wrap; align-items: flex-start; gap: 8px 16px; }\n.ahk-livehead > .ahk-grow { flex-basis: 280px; }\n.ahk-seg { display: inline-flex; padding: 2px; border: 1px solid var(--border-strong, var(--border)); border-radius: 10px; background: var(--bg); }\n.ahk-segbtn { padding: 5px 14px; border: 0; border-radius: 8px; background: transparent; color: var(--muted); font: inherit; font-size: 13px; cursor: pointer; }\n.ahk-segbtn:hover { color: var(--text); }\n.ahk-segbtn[aria-pressed=\"true\"] { background: var(--accent-subtle); color: var(--text-strong, var(--text)); font-weight: 600; box-shadow: inset 0 0 0 1px var(--accent); }\n.ahk-segbtn:focus-visible { outline: 2px solid var(--accent); outline-offset: 1px; }\n.ahk-stats { display: flex; flex-wrap: wrap; align-items: center; gap: 6px 16px; margin: 10px 0 2px; }\n.ahk-counts { display: flex; flex-wrap: wrap; gap: 6px 8px; margin: 0; padding: 0; list-style: none; }\n.ahk-count { display: inline-flex; align-items: center; gap: 6px; padding: 3px 10px 3px 8px; border: 1px solid var(--border); border-radius: 999px; background: var(--bg-elevated); color: var(--muted); font-size: 12px; }\n.ahk-count strong { color: var(--text-strong, var(--text)); font-size: 13px; font-variant-numeric: tabular-nums; }\n.ahk-count[data-state=\"running\"] { border-color: var(--ok, var(--border-strong, var(--border))); }\n.ahk-markicon { flex: none; overflow: visible; }\n.ahk-graphcol { min-width: 0; }\n.ahk-graphwrap { position: relative; max-height: 560px; overflow: auto; border: 1px solid var(--border); border-radius: 12px; background: var(--bg-hover); }\n[data-theme=\"dark\"] .ahk-graphwrap { background: var(--bg); }\n.ahk-graphwrap:focus-visible { outline: 2px solid var(--accent); outline-offset: 1px; }\n.ahk-graph { display: block; flex: none; max-width: none; }\n.ahk-graphempty { display: flex; flex-direction: column; align-items: center; justify-content: center; gap: 10px; min-height: 160px; padding: 24px 16px; border: 1px dashed var(--border-strong, var(--border)); border-radius: 12px; background: var(--bg); text-align: center; }\n.ahk-edge { stroke: var(--muted); stroke-opacity: 0.55; stroke-width: 1.5; fill: none; stroke-linecap: round; }\n.ahk-edge[data-live=\"true\"] { stroke: var(--ok, var(--accent)); stroke-opacity: 1; stroke-width: 2; }\n.ahk-flow { stroke: var(--accent); stroke-opacity: 1; stroke-width: 2.5; stroke-dasharray: 6 8; animation: ahk-flow 0.9s linear infinite; }\n.ahk-node { cursor: pointer; fill: var(--card); stroke: var(--border-strong, var(--border)); stroke-width: 1.25; filter: drop-shadow(0 1px 2px color-mix(in srgb, var(--text-strong, var(--text)) 14%, transparent)); transition: stroke 0.15s ease; }\n.ahk-node:hover { stroke: var(--muted); }\n.ahk-node[data-state=\"running\"] { stroke: var(--ok, var(--accent)); stroke-width: 1.75; }\n[data-theme=\"dark\"] .ahk-node { fill: var(--bg-hover); }\n.ahk-node[data-state=\"done\"] { fill: var(--bg); filter: none; }\n[data-theme=\"dark\"] .ahk-node[data-state=\"done\"] { fill: var(--bg-elevated); }\n.ahk-node[data-selected=\"true\"] { stroke: var(--accent); stroke-width: 2.5; }\n.ahk-node:focus { outline: none; }\n.ahk-node:focus-visible { outline: none; stroke: var(--accent); stroke-width: 3; }\n.ahk-mark { pointer-events: none; fill: none; stroke: var(--muted); stroke-width: 1.75; stroke-linecap: round; stroke-linejoin: round; }\n.ahk-mark[data-mark=\"running\"] { fill: var(--ok, var(--accent)); stroke: none; }\n.ahk-mark[data-mark=\"idle\"] { stroke: var(--text); }\n.ahk-ring { pointer-events: none; fill: var(--ok, var(--accent)); opacity: 0; }\n.ahk-pulse { animation: ahk-pulse 1.8s ease-out infinite; transform-box: fill-box; transform-origin: center; }\n.ahk-appear { animation: ahk-appear 0.5s ease-out both; }\n.ahk-label { font-size: 13px; font-weight: 600; fill: var(--text-strong, var(--text)); pointer-events: none; }\n.ahk-sublabel { font-size: 11px; fill: var(--muted); pointer-events: none; }\n.ahk-legend { display: flex; flex-wrap: wrap; align-items: center; gap: 6px 16px; margin: 8px 0 0; padding: 0; list-style: none; font-size: 12px; color: var(--muted); }\n.ahk-legend li { display: inline-flex; align-items: center; gap: 5px; }\n@keyframes ahk-pulse { 0% { transform: scale(1); opacity: 0.55; } 70%, 100% { transform: scale(2.6); opacity: 0; } }\n@keyframes ahk-flow { from { stroke-dashoffset: 28; } to { stroke-dashoffset: 0; } }\n@keyframes ahk-appear { from { opacity: 0; transform: translateX(-8px); } to { opacity: 1; transform: none; } }\n@media (prefers-reduced-motion: reduce) { .ahk-pulse, .ahk-flow, .ahk-appear { animation: none; } .ahk-node { transition: none; } }\n", ns = "agent-harness-kit:project", rs = [
	"live",
	"factory",
	"agents",
	"spend",
	"kit"
];
function is() {
	try {
		return window.localStorage.getItem(ns) ?? "";
	} catch {
		return "";
	}
}
function as() {
	let t = D(), r = e.useAppApi(), s = c(() => _(r), [r]), m = c(() => B(r), [r]), [h, g] = u(is), [v, y] = u(!1), [S, C] = u(""), w = l(null), [T, E] = u("live"), O = l(null), [k, A] = u(null), [j, M] = u(null), [N, P] = u(null), [I, L] = u(""), [R, z] = u(null), V = (x("APP_SDK_LEVEL") ?? 0) >= 7 ? x("ProjectPicker") : void 0, te = x("useAppInfo")?.()?.version, H = a(async () => {
		M(null);
		try {
			let e = await s.agents(h);
			A(e), L((t) => t || String(e.dormant_days)), P((t) => t ? e.agents.find((e) => e.name === t.name && e.origin === t.origin) ?? null : null);
		} catch (e) {
			M(e ?? /* @__PURE__ */ Error("unknown"));
		}
	}, [s, h]);
	o(() => {
		H();
	}, [H]);
	let ne = (e) => {
		let t = e.key === "ArrowRight" ? 1 : e.key === "ArrowLeft" ? -1 : 0;
		if (!t) return;
		e.preventDefault();
		let n = rs[(rs.indexOf(T) + t + rs.length) % rs.length];
		E(n), O.current?.querySelector(`#ahk-tab-${n}`)?.focus();
	}, re = (e) => {
		g(e), y(!1), P(null), A(null);
		try {
			e ? window.localStorage.setItem(ns, e) : window.localStorage.removeItem(ns);
		} catch {}
	}, U = (e) => {
		e.preventDefault(), S.trim() && re(S.trim());
	}, ie = async (e) => {
		e.preventDefault(), z(null);
		let t = Number(I);
		try {
			let e = await s.saveSettings(Number.isInteger(t) ? t : -1);
			L(String(e.dormant_days)), z({ saved: !0 }), await H();
		} catch (e) {
			z({ thrown: e });
		}
	}, W = c(() => new Set((k?.agents ?? []).map((e) => e.name)), [k]);
	return /* @__PURE__ */ p(d, { children: [
		/* @__PURE__ */ f("style", { children: ts }),
		/* @__PURE__ */ f(i, {
			title: t.title,
			subtitle: t.subtitle,
			actions: /* @__PURE__ */ p("a", {
				className: "ahk-request",
				href: function(e) {
					let t = new URLSearchParams({ template: "request.yml" });
					return e && t.set("version", e), `${io}?${t}`;
				}(te),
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
				T === "factory" ? /* @__PURE__ */ f("p", {
					className: "ahk-bar ahk-note ahk-topbar",
					"data-testid": "factory-bar",
					children: t.factoryBar
				}) : /* @__PURE__ */ p("div", {
					className: "ahk-bar ahk-topbar",
					children: [
						/* @__PURE__ */ f("span", {
							className: "ahk-path ahk-grow",
							"data-testid": "project-path",
							children: h || t.project.none
						}),
						V ? /* @__PURE__ */ p(d, { children: [/* @__PURE__ */ f(n, {
							ref: w,
							onClick: () => y(!0),
							"data-testid": "project-pick",
							children: t.project.pick
						}), /* @__PURE__ */ f(V, {
							open: v,
							onOpenChange: y,
							anchorRef: w,
							startPath: h,
							onSelect: re
						})] }) : /* @__PURE__ */ p("form", {
							className: "ahk-bar",
							onSubmit: U,
							children: [/* @__PURE__ */ p("label", {
								className: "ahk-note",
								children: [t.project.typed, /* @__PURE__ */ f("input", {
									type: "text",
									value: S,
									onChange: (e) => C(e.target.value),
									"data-testid": "project-input"
								})]
							}), /* @__PURE__ */ f(n, {
								type: "submit",
								children: t.project.open
							})]
						}),
						h ? /* @__PURE__ */ f(n, {
							onClick: () => re(""),
							"data-testid": "project-clear",
							children: t.project.clear
						}) : null,
						/* @__PURE__ */ p("form", {
							className: "ahk-bar",
							onSubmit: ie,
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
					ref: O,
					onKeyDown: ne,
					children: rs.map((e) => /* @__PURE__ */ f("button", {
						type: "button",
						role: "tab",
						id: `ahk-tab-${e}`,
						className: "ahk-tab",
						"aria-selected": T === e,
						"aria-controls": `ahk-panel-${e}`,
						tabIndex: T === e ? 0 : -1,
						onClick: () => E(e),
						"data-testid": `tab-${e}`,
						children: t.tabs[e]
					}, e))
				}),
				/* @__PURE__ */ f("div", {
					role: "tabpanel",
					id: "ahk-panel-live",
					"aria-labelledby": "ahk-tab-live",
					hidden: T !== "live",
					children: /* @__PURE__ */ f(no, {
						client: s,
						project: h,
						shown: T === "live"
					})
				}),
				/* @__PURE__ */ f("div", {
					role: "tabpanel",
					id: "ahk-panel-factory",
					"aria-labelledby": "ahk-tab-factory",
					hidden: T !== "factory",
					children: /* @__PURE__ */ f(ei, {
						client: m,
						useWords: D,
						shown: T === "factory"
					})
				}),
				/* @__PURE__ */ p("div", {
					role: "tabpanel",
					id: "ahk-panel-agents",
					"aria-labelledby": "ahk-tab-agents",
					hidden: T !== "agents",
					children: [
						j ? /* @__PURE__ */ p("p", {
							className: "ahk-notice",
							"data-tone": "error",
							role: "alert",
							children: [
								b(j, t).message,
								" ",
								/* @__PURE__ */ f(n, {
									onClick: () => void H(),
									children: t.reload
								})
							]
						}) : null,
						!k && !j ? /* @__PURE__ */ f("p", {
							className: "ahk-muted",
							children: t.loading
						}) : null,
						k ? /* @__PURE__ */ p("div", {
							className: "ahk-layout",
							children: [/* @__PURE__ */ f(ee, {
								rows: k.agents,
								problems: k.problems,
								project: h,
								selected: N?.name ?? null,
								onSelect: P
							}), N ? /* @__PURE__ */ f(F, {
								client: s,
								row: N,
								project: h,
								onSaved: () => void H(),
								onTags: (e) => {
									if (!N) return;
									let t = {
										...N,
										tags: e
									};
									P(t), A((e) => e && {
										...e,
										agents: e.agents.map((e) => e.name === t.name && e.origin === t.origin ? t : e)
									});
								}
							}, `${N.origin}:${N.path || N.name}`) : null]
						}) : null
					]
				}),
				/* @__PURE__ */ f("div", {
					role: "tabpanel",
					id: "ahk-panel-spend",
					"aria-labelledby": "ahk-tab-spend",
					hidden: T !== "spend",
					children: /* @__PURE__ */ f(co, {
						client: s,
						project: h,
						shown: T === "spend",
						known: W,
						onOpen: (e) => {
							let t = k?.agents.find((t) => t.name === e);
							t && (P(t), E("agents"), O.current?.querySelector("#ahk-tab-agents")?.focus());
						}
					})
				}),
				/* @__PURE__ */ f("div", {
					role: "tabpanel",
					id: "ahk-panel-kit",
					"aria-labelledby": "ahk-tab-kit",
					hidden: T !== "kit",
					children: T === "kit" || k ? /* @__PURE__ */ f(ii, {
						client: s,
						onInstalled: () => void H()
					}) : null
				})
			]
		})
	] });
}
export { as as default };
