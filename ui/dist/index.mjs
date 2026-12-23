import * as e from "@kirocrew/app-sdk";
import { Badge as t, Btn as n, MarkdownRenderer as r, PageHeader as i } from "@kirocrew/app-sdk/ui";
import { Fragment as a, useCallback as o, useEffect as s, useId as c, useLayoutEffect as l, useMemo as u, useRef as d, useState as f } from "react";
import { Fragment as p, jsx as m, jsxs as h } from "react/jsx-runtime";
// src/api.ts
var g = "/apps/agent-harness-kit/api", _ = "/api/agents/templates", v = "/api/agents/detail";
function y(e) {
	let t = (e) => {
		let t = Object.fromEntries(Object.entries(e).filter(([, e]) => e !== "")), n = new URLSearchParams(t).toString();
		return n ? `?${n}` : "";
	}, n = (t, n) => e.patch(`${v}/${encodeURIComponent(t)}`, n), r = (n, r) => e.get(`${g}/agents/detail${t({
		path: n,
		project: r
	})}`);
	return {
		agents(n) {
			return e.get(`${g}/agents${t({ project: n })}`);
		},
		detail: r,
		async edit(t, i, a, o) {
			let s = await e.post(`${g}/agents/edit`, o ? {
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
			if (!b(c, a)) throw Object.assign(/* @__PURE__ */ Error("saved differently"), {
				status: 0,
				body: JSON.stringify({ error: "saved_differently" })
			});
			return c;
		},
		async tags() {
			return (await e.get(`${g}/tags`))?.tags ?? {};
		},
		async setTags(t, n) {
			return (await e.post(`${g}/tags`, {
				name: t,
				tags: n
			}))?.tags ?? {};
		},
		activity(n, r, i = "recent") {
			return e.get(`${g}/activity${t({
				project: n,
				since: r ?? "",
				show: i === "all" ? "all" : ""
			})}`);
		},
		async kit() {
			let t = await e.get(`${g}/kit`);
			return Array.isArray(t?.agents) ? t.agents : [];
		},
		async plan(n) {
			let r = await e.get(`${g}/kit/plan${t({ names: n.join(",") })}`);
			return Array.isArray(r?.files) ? r.files : [];
		},
		async install(t, i) {
			let { files: a, skipped: o, refused: s } = await e.post(`${g}/kit/prepare`, {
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
					o || await e.post(_, {
						name: t,
						description: s.description
					}), await n(t, s);
				} catch (e) {
					c.failed.push(x(e) === "control_plane_not_declarable" ? {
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
					b(await r(i, ""), s) ? c.written.push({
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
			return e.get(`${g}/spend${t({
				project: n,
				days: String(r)
			})}`);
		},
		settings() {
			return e.get(`${g}/settings`);
		},
		saveSettings(t) {
			return e.post(`${g}/settings`, { dormant_days: t });
		}
	};
}
function b(e, t) {
	let n = ["description", "prompt"].every((n) => t[n] === void 0 || e[n] === t[n]), r = t.tools === void 0 || e.tools.length === t.tools.length && t.tools.every((t, n) => e.tools[n] === t);
	return n && r;
}
function x(e) {
	try {
		let t = JSON.parse(String(e?.body ?? ""));
		return typeof t.code == "string" ? t.code : "";
	} catch {
		return "";
	}
}
function S(e, t) {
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
function C(t) {
	return e[t];
}
function w() {
	let e = C("activeLocale");
	if (typeof e == "function") try {
		let t = e();
		if (typeof t == "string" && t) return t;
	} catch {}
	return typeof navigator < "u" && typeof navigator.language == "string" ? navigator.language : "";
}
var T = () => 0;
function E(e) {
	let t = C("fmtDateTime");
	if (typeof t != "function") return null;
	try {
		let n = t(e);
		return typeof n == "string" && n ? n : null;
	} catch {
		return null;
	}
}
var D = {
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
		tabWaiting: "件の依頼があなたを待っています",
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
			changedWhy: "「中身が変わっている」は、このアプリのキットと違うという意味です。あなたが変えたか、アプリの更新でキットが新しくなったかのどちらかです。今のキットに揃えるには、選んで「上書きする」にチェックし、導入します。元のファイルは退避します。",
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
		tabWaiting: "waiting for you",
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
			changedWhy: "\"Contents changed\" means that the file differs from the kit in this version of the app: you changed it, or an update brought a newer kit. To bring it in line, select it, tick Overwrite and install. The old file is backed up first.",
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
function O(e) {
	return e.trim().toLowerCase().startsWith("ja") ? "ja" : "en";
}
function k() {
	return function() {
		let e = C("useLanguageGeneration");
		(typeof e == "function" ? e : T)();
	}(), D[O(w())];
}
function A(e, t, n, r = !1) {
	let i = (t) => r ? e.toLocaleTimeString(t, n) : e.toLocaleString(t, n);
	try {
		return i(w() || t.locale);
	} catch {
		return i(t.locale);
	}
}
function j(e, t) {
	if (!e) return t.list.never;
	let n = new Date(e);
	return Number.isNaN(n.getTime()) ? e : E(n) ?? A(n, t, {
		month: "numeric",
		day: "numeric",
		hour: "2-digit",
		minute: "2-digit"
	});
}
function M(e, t, n) {
	try {
		return new Intl.NumberFormat(w() || t.locale, n).format(e);
	} catch {
		return new Intl.NumberFormat(t.locale, n).format(e);
	}
}
function N(e, t) {
	let n = (e) => M(e, t, {
		style: "currency",
		currency: "USD",
		currencyDisplay: "narrowSymbol"
	});
	return e > 0 && e < .01 ? `< ${n(.01)}` : n(e);
}
function P(e, t) {
	let n = (e) => M(e, t, {
		minimumFractionDigits: 2,
		maximumFractionDigits: 2
	});
	return e > 0 && e < .01 ? `< ${n(.01)}` : n(e);
}
function F(e, t) {
	if (!e) return "";
	let n = new Date(e);
	return Number.isNaN(n.getTime()) ? e : A(n, t, {
		hour: "2-digit",
		minute: "2-digit",
		second: "2-digit"
	}, !0);
}
// src/AgentDetail.tsx
var I = [
	"fs_read",
	"fs_write",
	"execute_bash",
	"grep",
	"glob",
	"web_search",
	"web_fetch",
	"code"
];
function L({ client: e, row: t, project: r, onSaved: i, onTags: a }) {
	let o = k(), [c, l] = f(null), [u, d] = f(null), [g, _] = f(!1), [v, y] = f({
		description: "",
		model: "",
		prompt: "",
		tools: [],
		extra: ""
	}), [b, x] = f(!1), [C, w] = f(null), [T, E] = f(""), D = async (n = !1) => {
		n || (d(null), w(null));
		try {
			let n = await e.detail(t.path, r);
			l(n), y({
				description: n.description,
				model: n.model,
				prompt: n.prompt,
				tools: n.tools.filter((e) => I.includes(e)),
				extra: n.tools.filter((e) => !I.includes(e)).join(", ")
			});
		} catch (e) {
			d(e ?? /* @__PURE__ */ Error("unknown"));
		}
	};
	s(() => {
		l(null), _(!1), t.defined && t.path && D();
	}, [t.path, r]);
	let O = c?.format === "markdown" && c.origin !== "project", A = () => [...v.tools, ...v.extra.split(",").map((e) => e.trim()).filter(Boolean)], j = () => {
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
			x(!0), d(null);
			try {
				let t = await e.edit(c.path, c.version, n, r);
				l(t), _(!1), w("saved"), i();
			} catch (e) {
				d(e ?? /* @__PURE__ */ Error("unknown"));
				let t = S(e, o).code;
				(t === "conflict" || t === "saved_differently") && D(!0), t === "saved_differently" && i();
			} finally {
				x(!1);
			}
		}
	}, N = async (e) => {
		e.preventDefault();
		let n = T.trim();
		n && !t.tags.includes(n) && (await P([...t.tags, n]), E(""));
	}, P = async (n) => {
		d(null);
		try {
			a((await e.setTags(t.name, n))[t.name] ?? []);
		} catch (e) {
			d(e ?? /* @__PURE__ */ Error("unknown"));
		}
	};
	return /* @__PURE__ */ h("div", {
		className: "ahk-card",
		"data-testid": "agent-detail",
		children: [
			/* @__PURE__ */ h("h2", { children: [
				o.detail.heading,
				": ",
				/* @__PURE__ */ m("span", {
					className: "ahk-mono",
					children: t.name
				})
			] }),
			t.path ? /* @__PURE__ */ h("p", {
				className: "ahk-note",
				children: [
					o.detail.pathLabel,
					": ",
					/* @__PURE__ */ m("span", {
						className: "ahk-mono",
						children: t.path
					})
				]
			}) : null,
			u ? /* @__PURE__ */ m("p", {
				className: "ahk-notice",
				"data-tone": "error",
				role: "alert",
				"data-testid": "agent-error",
				children: S(u, o).message
			}) : null,
			C ? /* @__PURE__ */ m("p", {
				className: "ahk-notice",
				"data-tone": "ok",
				role: "status",
				"data-testid": "agent-said",
				children: o.detail[C]
			}) : null,
			t.defined ? null : /* @__PURE__ */ m("p", {
				className: "ahk-muted",
				children: o.detail.undefined
			}),
			t.defined && !c && !u ? /* @__PURE__ */ m("p", {
				className: "ahk-muted",
				children: o.loading
			}) : null,
			c && !g ? /* @__PURE__ */ h(p, { children: [
				c.readonly ? /* @__PURE__ */ m("p", {
					className: "ahk-notice",
					children: o.detail.readonly
				}) : null,
				O && !c.readonly ? /* @__PURE__ */ m("p", {
					className: "ahk-notice",
					"data-testid": "agent-in-file",
					children: o.errors.edit_in_file
				}) : null,
				/* @__PURE__ */ h("dl", { children: [
					/* @__PURE__ */ m("dt", {
						className: "ahk-note",
						children: o.detail.description
					}),
					/* @__PURE__ */ m("dd", {
						"data-testid": "agent-description",
						children: c.description || o.detail.none
					}),
					/* @__PURE__ */ m("dt", {
						className: "ahk-note",
						children: o.detail.model
					}),
					/* @__PURE__ */ m("dd", {
						className: "ahk-mono",
						children: c.model
					}),
					/* @__PURE__ */ m("dt", {
						className: "ahk-note",
						children: o.detail.tools
					}),
					/* @__PURE__ */ m("dd", { children: c.tools.length ? c.tools.map((e) => /* @__PURE__ */ m("span", {
						className: "ahk-chip ahk-mono",
						children: e
					}, e)) : o.detail.none }),
					/* @__PURE__ */ m("dt", {
						className: "ahk-note",
						children: o.detail.mcp
					}),
					/* @__PURE__ */ m("dd", { children: c.mcp_servers.length ? c.mcp_servers.join(", ") : o.detail.none }),
					/* @__PURE__ */ m("dt", {
						className: "ahk-note",
						children: o.detail.skills
					}),
					/* @__PURE__ */ m("dd", { children: c.skills.length ? c.skills.join(", ") : o.detail.none }),
					/* @__PURE__ */ m("dt", {
						className: "ahk-note",
						children: o.detail.prompt
					}),
					/* @__PURE__ */ m("dd", { children: /* @__PURE__ */ m("pre", {
						className: "ahk-pre",
						children: c.prompt || o.detail.none
					}) })
				] }),
				!c.readonly && !O ? /* @__PURE__ */ m("div", {
					className: "ahk-foot",
					children: /* @__PURE__ */ m(n, {
						onClick: () => _(!0),
						"data-testid": "agent-edit",
						children: o.detail.edit
					})
				}) : null
			] }) : null,
			c && g ? /* @__PURE__ */ h("form", {
				onSubmit: M,
				"data-testid": "agent-form",
				children: [
					/* @__PURE__ */ h("label", {
						className: "ahk-field",
						children: [o.detail.description, /* @__PURE__ */ m("input", {
							type: "text",
							value: v.description,
							onChange: (e) => y({
								...v,
								description: e.target.value
							}),
							"data-testid": "agent-field-description"
						})]
					}),
					/* @__PURE__ */ h("label", {
						className: "ahk-field",
						children: [o.detail.model, /* @__PURE__ */ m("input", {
							type: "text",
							value: v.model,
							onChange: (e) => y({
								...v,
								model: e.target.value
							}),
							"data-testid": "agent-field-model"
						})]
					}),
					/* @__PURE__ */ h("label", {
						className: "ahk-field",
						children: [o.detail.prompt, /* @__PURE__ */ m("textarea", {
							value: v.prompt,
							onChange: (e) => y({
								...v,
								prompt: e.target.value
							}),
							"data-testid": "agent-field-prompt"
						})]
					}),
					c.format === "json" ? /* @__PURE__ */ h(p, { children: [/* @__PURE__ */ h("fieldset", {
						className: "ahk-checks",
						children: [/* @__PURE__ */ m("legend", { children: o.detail.tools }), I.map((e) => /* @__PURE__ */ h("label", { children: [/* @__PURE__ */ m("input", {
							type: "checkbox",
							checked: v.tools.includes(e),
							onChange: (t) => y({
								...v,
								tools: t.target.checked ? [...v.tools, e] : v.tools.filter((t) => t !== e)
							}),
							"data-testid": `agent-tool-${e}`
						}), /* @__PURE__ */ m("span", {
							className: "ahk-mono",
							children: e
						})] }, e))]
					}), /* @__PURE__ */ h("label", {
						className: "ahk-field",
						children: [o.detail.otherTool, /* @__PURE__ */ m("input", {
							type: "text",
							value: v.extra,
							onChange: (e) => y({
								...v,
								extra: e.target.value
							}),
							"data-testid": "agent-field-extra"
						})]
					})] }) : /* @__PURE__ */ m("p", {
						className: "ahk-note",
						children: o.detail.markdownTools
					}),
					/* @__PURE__ */ h("div", {
						className: "ahk-foot",
						children: [/* @__PURE__ */ m(n, {
							type: "submit",
							primary: !0,
							busy: b,
							"data-testid": "agent-save",
							children: b ? o.detail.saving : o.detail.save
						}), /* @__PURE__ */ m(n, {
							type: "button",
							onClick: () => void D().then(() => _(!1)),
							"data-testid": "agent-cancel",
							children: o.detail.cancel
						})]
					})
				]
			}) : null,
			/* @__PURE__ */ m("h3", { children: o.detail.tagsHeading }),
			/* @__PURE__ */ m("p", { children: t.tags.map((e) => /* @__PURE__ */ h("span", {
				className: "ahk-chip",
				children: [e, /* @__PURE__ */ m("button", {
					type: "button",
					className: "ahk-chipbtn",
					"aria-label": o.detail.tagRemove(e),
					onClick: () => void P(t.tags.filter((t) => t !== e)),
					"data-testid": `agent-tag-remove-${e}`,
					children: "×"
				})]
			}, e)) }),
			/* @__PURE__ */ h("form", {
				className: "ahk-bar",
				onSubmit: N,
				children: [/* @__PURE__ */ m("input", {
					type: "text",
					value: T,
					maxLength: 32,
					placeholder: o.detail.tagPlaceholder,
					"aria-label": o.detail.tagPlaceholder,
					onChange: (e) => E(e.target.value),
					"data-testid": "agent-tag-input"
				}), /* @__PURE__ */ m(n, {
					type: "submit",
					"data-testid": "agent-tag-add",
					children: o.detail.tagAdd
				})]
			}),
			/* @__PURE__ */ m("p", {
				className: "ahk-note",
				children: o.detail.tagsNote
			})
		]
	});
}
function R({ rows: e, problems: n, project: r, selected: i, onSelect: a }) {
	let o = k(), [s, c] = f(""), [l, d] = f(""), p = u(() => Array.from(new Set(e.map((e) => e.origin))).sort(), [e]), g = u(() => Array.from(new Set(e.flatMap((e) => e.tags))).sort(), [e]), _ = e.filter((e) => (!s || e.origin === s) && (!l || e.tags.includes(l)));
	return /* @__PURE__ */ h("div", {
		className: "ahk-card",
		children: [
			/* @__PURE__ */ m("h2", { children: o.list.heading }),
			/* @__PURE__ */ h("div", {
				className: "ahk-bar",
				children: [
					/* @__PURE__ */ h("label", {
						className: "ahk-note",
						children: [
							o.list.filterOrigin,
							" ",
							/* @__PURE__ */ h("select", {
								className: "ahk-select",
								value: s,
								onChange: (e) => c(e.target.value),
								"data-testid": "agent-filter-origin",
								children: [/* @__PURE__ */ m("option", {
									value: "",
									children: o.list.all
								}), p.map((e) => /* @__PURE__ */ m("option", {
									value: e,
									children: o.origin[e] ?? e
								}, e))]
							})
						]
					}),
					/* @__PURE__ */ h("label", {
						className: "ahk-note",
						children: [
							o.list.filterTag,
							" ",
							/* @__PURE__ */ h("select", {
								className: "ahk-select",
								value: l,
								onChange: (e) => d(e.target.value),
								"data-testid": "agent-filter-tag",
								children: [/* @__PURE__ */ m("option", {
									value: "",
									children: o.list.all
								}), g.map((e) => /* @__PURE__ */ m("option", {
									value: e,
									children: e
								}, e))]
							})
						]
					}),
					/* @__PURE__ */ m("span", {
						className: "ahk-note ahk-grow",
						children: o.list.pickOne
					})
				]
			}),
			e.length === 0 ? /* @__PURE__ */ m("p", {
				className: "ahk-muted",
				children: r ? o.list.emptyInProject : o.list.empty
			}) : null,
			e.length > 0 ? /* @__PURE__ */ m("div", {
				className: "ahk-scroll",
				role: "region",
				"aria-label": o.list.heading,
				tabIndex: 0,
				children: /* @__PURE__ */ h("table", {
					className: "ahk-table",
					"data-testid": "agent-table",
					children: [/* @__PURE__ */ m("thead", { children: /* @__PURE__ */ h("tr", { children: [
						/* @__PURE__ */ m("th", {
							scope: "col",
							children: o.list.name
						}),
						/* @__PURE__ */ m("th", {
							scope: "col",
							children: o.list.status
						}),
						/* @__PURE__ */ m("th", {
							scope: "col",
							children: o.list.origin
						}),
						/* @__PURE__ */ m("th", {
							scope: "col",
							children: o.list.model
						}),
						/* @__PURE__ */ m("th", {
							scope: "col",
							children: o.list.lastActive
						}),
						/* @__PURE__ */ m("th", {
							scope: "col",
							children: o.list.runs
						}),
						/* @__PURE__ */ m("th", {
							scope: "col",
							children: o.list.tags
						})
					] }) }), /* @__PURE__ */ m("tbody", { children: _.map((e) => {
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
						return /* @__PURE__ */ h("tr", {
							"aria-selected": i === e.name,
							"data-testid": `agent-row-${e.name}`,
							children: [
								/* @__PURE__ */ m("td", { children: /* @__PURE__ */ m("button", {
									type: "button",
									className: "ahk-rowbtn",
									onClick: () => a(e),
									"aria-current": i === e.name ? "true" : void 0,
									"data-testid": `agent-open-${e.name}`,
									children: e.name
								}) }),
								/* @__PURE__ */ m("td", {
									className: "ahk-nowrap",
									children: /* @__PURE__ */ m(t, {
										variant: n.variant,
										"data-testid": `agent-state-${e.name}`,
										children: n.label
									})
								}),
								/* @__PURE__ */ m("td", { children: o.origin[e.origin] ?? e.origin }),
								/* @__PURE__ */ m("td", {
									className: "ahk-mono",
									children: e.model
								}),
								/* @__PURE__ */ m("td", {
									className: "ahk-nowrap",
									children: j(e.last_active, o)
								}),
								/* @__PURE__ */ m("td", {
									className: "ahk-nowrap",
									children: e.run_count
								}),
								/* @__PURE__ */ m("td", { children: e.tags.map((e) => /* @__PURE__ */ m("span", {
									className: "ahk-chip",
									children: e
								}, e)) })
							]
						}, `${e.origin}:${e.name}`);
					}) })]
				})
			}) : null,
			/* @__PURE__ */ m("p", {
				className: "ahk-note",
				"data-testid": "ledger-note",
				children: o.list.ledgerNote
			}),
			n.length ? /* @__PURE__ */ h("details", { children: [/* @__PURE__ */ h("summary", {
				className: "ahk-warn",
				children: [
					o.list.problems,
					" (",
					n.length,
					")"
				]
			}), /* @__PURE__ */ m("ul", {
				className: "ahk-mono",
				children: n.map((e) => /* @__PURE__ */ h("li", { children: [
					e.name,
					": ",
					e.reason
				] }, e.name))
			})] }) : null
		]
	});
}
// src/factory/api.ts
var z = "/apps/agent-harness-kit/api/factory", B = 65536, ee = (e) => new TextEncoder().encode(JSON.stringify(e)).length;
async function V(e) {
	try {
		return await e;
	} catch (e) {
		throw e?.status === 404 ? Object.assign(/* @__PURE__ */ Error("no such route"), {
			status: 404,
			body: JSON.stringify({ error: "backend_too_old" })
		}) : e;
	}
}
function te(e) {
	return {
		requests: () => V(e.get(`${z}/requests`)),
		detail: (t) => e.get(`${z}/requests/detail?${new URLSearchParams({ id: t })}`),
		text: (t, n) => V(e.get(`${z}/requests/text?${new URLSearchParams({
			id: t,
			of: n
		})}`)),
		create: (t) => V(e.post(`${z}/requests`, t)),
		approve: (t, n) => e.post(`${z}/requests/approve`, {
			id: t,
			plan_hash: n
		}),
		resume: (t) => e.post(`${z}/requests/resume`, { id: t }),
		cancel: (t) => e.post(`${z}/requests/cancel`, { id: t }),
		settings: () => V(e.get(`${z}/settings`)),
		saveSettings: (t) => V(e.post(`${z}/settings`, t)),
		status: () => V(e.get(`${z}/status`)),
		actions: () => V(e.get(`${z}/actions`))
	};
}
// src/factoryTypes.ts
var H = [
	"received",
	"intake",
	"planning",
	"plan_check",
	"awaiting_approval",
	"building",
	"done",
	"needs_attention",
	"cancelled"
], ne = [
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
], re = [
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
], ie = ["merge", "squash"], ae = [
	"recorded",
	"changed",
	"unreadable",
	"none"
], U = String.raw`[\p{Default_Ignorable_Code_Point}\p{Cf}\p{Cn}\0-\x08\x0B-\x1F\x7F-\x9F\u1680\u1878\u2000-\u200A\u2028\u2029\u202F\u205F\u2800\uFFFC]`, W = [
	String.raw`\r(?=\n)`,
	String.raw`(?<=\p{Extended_Pictographic})\uFE0F`,
	String.raw`(?<=[0-9#*])\uFE0F(?=\u20E3)`,
	String.raw`(?<=[\p{Extended_Pictographic}\p{Emoji_Modifier}]\uFE0F?)\u200D(?=\p{Extended_Pictographic})`,
	String.raw`(?<=\u{1F3F4})\u{E0067}\u{E0062}(?:\u{E0065}\u{E006E}\u{E0067}|\u{E0073}\u{E0063}\u{E0074}|\u{E0077}\u{E006C}\u{E0073})\u{E007F}`
].join("|"), G = String.raw`[ \t\u00A0\u3000]`, oe = String.raw`(?<!${G})(${G}{3,}(?=\r?\n|$)|${G}{200,})`, se = RegExp(`${oe}|(?=${U})(?:${W}|(${U}))`, "gu");
function ce(e) {
	let t = 0, n = (e) => typeof e == "string" ? e.replace(se, (e, n, r) => n === void 0 && r === void 0 ? e : (t += 1, n === void 0 ? `[U+${r.codePointAt(0).toString(16).toUpperCase().padStart(4, "0")}]` : `[blank x${n.length}]`)) : Array.isArray(e) ? e.map(n) : e && typeof e == "object" ? Object.fromEntries(Object.entries(e).map(([e, t]) => [e, n(t)])) : e;
	return {
		value: n(e),
		hidden: t
	};
}
// src/factory/words.ts
var K = "~/.kiro/crew/apps/agent-harness-kit", le = "https://github.com/Sibakeny/agent-harness-kit#run-the-factory", ue = "https://github.com/Sibakeny/agent-harness-kit#before-you-start-it", de = "https://github.com/Sibakeny/agent-harness-kit#stop-it", et = "https://github.com/Sibakeny/agent-harness-kit#let-the-roles-start-without-asking", tt = "owner/name", nt = (e) => /^[A-Za-z0-9][A-Za-z0-9._-]{0,99}\/[A-Za-z0-9][A-Za-z0-9._-]{0,99}$/.test(e), rt = "## What and why\n\n\n## Acceptance criteria\n- \n\n## Pointers\n- \n\n## Out of scope\n- \n", it = {
	ja: {
		intro: "issue か、この画面から出した依頼を、10 の役が計画から作成、確認まで進めます。計画は、PR 1 本ぶんの仕事（unit）に分かれます。工場が聞く承認は、計画の 1 回だけです。これとは別に、Kiro Crew の初めの設定では、役が 1 回始まるたびに開始の許可を聞かれます。PR のマージに人の承認はありません。PR は、テストとレビューが通ると既定ブランチに入ります。",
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
			blocked_on_approval: "開始の許可が出ず停止",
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
			run_blocked_on_approval: "開始の許可が出ず、実行が止まった",
			unattended_not_possible: "無人運転ができない設定だった",
			model_unavailable: "モデルの名前が断られた",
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
			merge_failed: "マージに失敗した",
			branch_behind: "既定ブランチが先に進んでいた",
			pr_closed_by_person: "人が PR を閉じた"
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
				before: "理由は、上の「詳細」と、下の「実行」の表の「メモ」にあります。時間が足りない時は、「設定」の「工程 1 回の上限（秒）」を上げます。Kiro Crew に届かない時は、Kiro Crew を起動します。それから再開します。"
			},
			awaiting_tool_approval: {
				what: "役の開始の許可が出ないまま、止まりました。",
				before: "これは計画の承認とは別の、Kiro Crew の開始の許可です。ダッシュボードを開いたまま「再開」を押すと、新しい許可の問いがこのページに出ます。断る時とボタンが出ない時は、Approvals で答えてください。",
				readme: "くわしくは README の「Before you start it」"
			},
			unattended_not_possible: {
				what: "いまの Kiro Crew の設定では、人がいないと役が動けません。",
				before: "設定が今のままだと、「再開」を押しても、また同じ所で止まります。この依頼をやめるなら、取り消します。工場はこの設定を変えません。",
				readme: "くわしくは README の「Before you start it」"
			},
			cost_ceiling: {
				what: "費用が上限に達しました。",
				before: "続けるなら、「設定」で上限を上げてから再開します。やめるなら取り消します。"
			},
			merge_failed_repeatedly: {
				what: "PR を既定ブランチに入れられませんでした。",
				before: "ほかの変更とぶつかったか、必須のチェックが通っていません。下の PR で理由を確かめ、直してから再開します。"
			},
			model_unavailable: {
				what: "役のモデルの名前を、この機械の Kiro Crew が断りました。",
				before: "Kiro Crew を Claude Code のハーネスで動かすか、「設定」の「役ごとのモデル」で、その役に、使えるモデルの正式な名前を書きます。それから再開します。"
			},
			pr_closed_by_person: {
				what: "人が PR を閉じたので、止まりました。",
				before: "続けるなら「再開」を押します。工場が新しい PR を作ります。もう要らないなら、取り消します。"
			},
			branch_behind_repeatedly: {
				what: "既定ブランチが何度も先に進み、取り込み直しが上限に達しました。",
				before: "既定ブランチへの変更が落ち着いてから「再開」を押すと、工場がもう一度取り込みます。"
			}
		},
		attentionUnknown: {
			what: "この版の画面が知らない理由で止まりました。",
			before: "理由の名前と詳細を読み、「工場の状態」と PR を確かめてから再開するか、取り消します。"
		},
		phrases: {
			"it did not end in time": "時間内に終わりませんでした",
			"it waited too long for a free place in Kiro Crew": "Kiro Crew が空くのを待つうちに、時間が切れました",
			"Kiro Crew does not say whether the run started": "始まったかどうかを、Kiro Crew から聞けませんでした",
			"the run ended with an error": "実行がエラーで終わりました",
			"the model's usage limit was reached": "モデルの利用の上限に達しました。上限が戻るのを待つか、「設定」で別のモデルにします",
			"a person stopped the run": "人が実行を止めました",
			"the review says NOT-READY": "レビュー役が、まだ入れられないと判断しました",
			"the plan was judged NOT-READY": "審査の役が、計画に直す所があると判断しました",
			"the checks did not pass": "検査に通りませんでした",
			"the security review asks for changes": "セキュリティの役が、直しを求めました",
			"no check ran": "PR で動くチェックが、1 つも始まりませんでした",
			"the checks did not end": "PR のチェックが、時間内に終わりませんでした",
			"the approval mode is": "役が道具を使う前に、人に許可を聞く設定です",
			"Kiro Crew does not take the model": "この名前のモデルは、いまの Kiro Crew では使えません",
			"was closed without a merge": "マージされないまま、閉じられました",
			"the default branch has commits that the pull request does not hold": "既定ブランチに、この PR がまだ取り込んでいない変更があります",
			"waits for a person to approve its start": "人が、開始の許可を出すのを待っています",
			"found by the first line of its task": "役への指示の 1 行目だけで見分けた実行です（起動の時に ID を記録できませんでした）",
			"the approval to start the run was not given": "開始の許可が、出ませんでした",
			"it never began": "この実行は、始まりませんでした",
			"it never started": "始まった跡が、見つかりませんでした",
			"the start was not answered": "始めるように頼みましたが、Kiro Crew から答えがありませんでした",
			"its answer was not used": "この実行の答えは、使いませんでした",
			"the run is gone and left no usable output": "実行が見当たらず、使える出力も残っていません",
			"the folder for the run could not be made ready": "実行に使うフォルダを、用意できませんでした",
			"GitHub does not say how the checks stand": "PR のチェックの結果を、GitHub から聞けませんでした",
			"GitHub has no branch": "その名前のブランチが、GitHub にありません。「設定」の「既定ブランチ」を直します"
		},
		warnings: {
			token_is_owner_login: "専用の GitHub トークンが無いので、この機械の gh のログイン（持ち主の全権限）で動いています。このままでも動きます。権限をせばめるなら、README の「A token of its own」を見てください。",
			default_branch_unprotected: "既定ブランチを守る決まりが足りません。GitHub のルールセットで、必須チェックと force push の禁止を付けると安全です。無くても、工場はテストとレビューが通った物だけを入れます。",
			github_writes_waiting: "1 時間の GitHub への書き込みが上限に達したので、issue のコメントとラベルの更新を次の見回りに回しています。依頼は先に進みます。待つだけでかまいません。",
			gateway_unreachable: "Kiro Crew に届きません。Kiro Crew を起動してください。",
			timed_out_run_still_alive: "時間切れにした実行がまだ動いています。ダッシュボードで止めてください。",
			runs_waiting_for_start_approval: "役の実行が、開始の許可を待っています。一覧からその依頼を開くと、詳細ページで許可できます。断る時とボタンが出ない時は、Kiro Crew のダッシュボードの Approvals で答えてください。",
			inbox_unreadable: "読めない操作のファイルがあります。直すまで、画面からの操作は進みません。アプリのデータの factory/record/inbox フォルダで、ファイルの権限と中身を確かめてください。",
			github_unreachable: "GitHub に届かないか、断られました。次の見回りでやり直します。続く時は、ネットと、この機械の gh のログインを確かめてください。",
			request_step_failed: "ある依頼の手順が、思わぬ形で失敗しました。次の見回りでやり直します。続く時は、常駐プロセスのログ（起動した端末か、launchd や systemd のログ）を見てください。",
			default_branch_mismatch: "工場の設定の既定ブランチが、GitHub の既定ブランチと違います。合うまで、工場は役を始めず、PR も作らず、マージもしません。「設定」の「既定ブランチ」を直してください。",
			kiro_crew_busy: "Kiro Crew が混んでいるので、役の開始を待っています。空くと、自分で始めます。待つだけでかまいません。"
		},
		outcomes: {
			taken: "工場が受け取りました。",
			not_awaiting_approval: "この依頼は承認待ちではありません。",
			not_the_text_that_was_planned: "計画したときの本文と違うので、承認を受け付けませんでした。取り込みからやり直します。",
			plan_changed: "計画が変わりました。新しい計画を読んでから、もう一度承認してください。",
			plan_files_changed: "計画のファイルが変わりました。この計画は承認できません。取り消して、もう一度依頼してください。",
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
			running: (e, t, n) => n ? `${e}（${t}、始めてから ${n}）` : `${e}（${t} が動作中）`,
			starting: (e, t) => `${e}（${t} が始まるのを待っています）`,
			asking: (e, t) => `${e}（${t}、あなたの許可待ち）`,
			askingHint: "この依頼を開くと、詳細ページで許可できます。ボタンが出ない時は、Kiro Crew のダッシュボードの Approvals で答えてください。",
			startHint: "なかなか始まらない時は、Kiro Crew のダッシュボードの Approvals に、開始の許可が来ていないか見てください。",
			due: (e, t) => `${e}（${t} の起動待ち）`,
			unit: (e, t) => `${e}: ${t}`,
			awaitingApproval: "あなたの承認を待っています",
			received: "工場の取り込みを待っています",
			stopped: "止まっています",
			nothing: "—"
		},
		approval: {
			area: "開始の許可",
			heading: (e) => `開始の許可: ${e}`,
			question: "Kiro Crew の問い",
			input: "入力",
			purpose: "目的",
			cut: "Kiro Crew は指示の初めの 80 字だけを見せるので、途中で終わります。",
			final: "許可は取り消せません。始めた後に止める時は、ダッシュボードで実行を止めます。断る時は、Kiro Crew のダッシュボードの Approvals を使います。",
			deadBefore: "工場が動いていません。許可すると役は始まりますが、この画面の表示は、工場を起動するまで変わりません。",
			allowedDead: "許可しました。工場が動いていないので、起動するまで表示は変わりません。",
			allow: "許可する",
			sending: "送っています",
			allowed: "許可しました。上の「いま」の表示は、工場の次の回（既定で 1 分）で変わります。",
			already: "この問いには、先に答えが出ていました。許可か断りかは、ここでは分かりません。工場の次の回で表示が変わります。",
			notFound: "許可できませんでした。もう答えが出たか、期限（2 時間）が切れています。依頼が「要注意」になったら「再開」を押すと、新しい問いがここに出ます。",
			forbidden: "許可できませんでした。あなたには、この許可を出す権利がありません。この Kiro Crew の持ち主に、Approvals で答えてもらってください。",
			unknown: "許可が届いたか分かりません。もう一度「許可する」を押すか、Kiro Crew のダッシュボードの Approvals で確かめてください。",
			http: (e) => `（HTTP ${e}）`,
			vanished: "この問いは一覧から無くなりました。前の押下が届いたか、ほかで答えが出たか、期限が切れています。工場の次の回で表示が変わります。",
			replaced: "問いが新しくなりました。内容を読んでから許可してください。",
			cancelPending: "取り消しを送ったので、許可のボタンは出していません。この実行を断る時は Approvals を使います。",
			notApproved: "このアプリから許可するには、足された権限の承認が要ります。承認するまでは、Kiro Crew のダッシュボードの Approvals で答えられます。承認しても変わらない時は、この画面を読み直してください。",
			appPage: "このアプリの詳細ページで権限を承認する",
			fallback: "役の実行が、開始の許可を待っています。Kiro Crew のダッシュボードの Approvals で答えてください。もう答えた時は、工場の次の回で表示が変わります。",
			noButtonFor: (e) => `ボタンを出せない実行: ${e}`,
			reading: "開始の許可の問いを読んでいます。",
			unread: "開始の許可の問いを読めません。5 秒ごとに読み直しています。",
			stale: "問いを読み直せていません。下は、前に読んだ内容です。",
			ready: (e) => `開始の許可を出せます: ${e}`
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
			soFar: (e) => `${e}経過`,
			notYet: "まだ"
		},
		list: {
			heading: "依頼の一覧",
			intro: "要注意の依頼が上、次にあなたの承認か許可を待つ依頼、あとは新しい順です。5 秒ごとに読み直します。",
			empty: (e) => `依頼はまだありません。${e ? `「${e}」ラベル` : "設定にある、始めるラベル"}を issue に付けるか、「依頼を作る」で出せます。`,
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
			bodyHint: "What and why = 何を、なぜ。Acceptance criteria = できたと言える条件。Pointers = 手がかりのファイルや URL。Out of scope = やらない事。見出しは残し、その下に、どの言語で書いてもかまいません。",
			template: rt,
			repo: "対象のリポジトリ",
			repoHint: "工場が受け持つリポジトリです。ここでは変えられません。",
			repoForm: "owner/name の形で書きます。工場を起動する時も、同じ名前にします。違う名前だと、工場は受け付けません。",
			send: "工場に送る",
			sending: "送っています",
			needTitle: "題名を書いてください。",
			needBody: "本文を書いてください。",
			needWords: "見出しの下に、作りたい物を書いてください。",
			needRepo: "対象のリポジトリを書いてください。",
			needRepoForm: "リポジトリは owner/name の形で書いてください。URL や、名前だけでは送れません。",
			size: (e, t) => `大きさ: ${e} / ${t} KB`,
			tooBig: (e) => `一度に送れる大きさを約 ${e} KB 越えているので、送れません。本文を短くしてください。上限は 64 KB で、日本語だと約 21,000 字です。`,
			openNew: "この依頼を開く",
			another: "もう 1 件作る"
		},
		startPermission: {
			heading: "開始の許可が要ります（計画の承認とは別です）",
			every: "役が 1 回始まるたびに、Kiro Crew がダッシュボードの Approvals に許可の問いを出します。許可するまで、その役は始まりません。",
			create: "PR 1 本・画面なしの依頼で、少なくとも 10 回です。",
			approve: "計画を承認したあとも、PR 1 本につき少なくとも 5 回あります。",
			keepOpen: "ダッシュボードは開いたままにしてください。閉じていると、断られて依頼が止まることがあります。",
			off: "聞かれないようにする方法と、その危険:",
			link: "README の「Let the roles start without asking」",
			lag: "設定を変えたあとも、次の役が始まるまで、この注意は残ります。"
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
			approveNote: (e) => `承認すると、上の計画のとおりに ${e} 本の PR を順に作り、テストとレビューが通れば自動で既定ブランチに入れます。このあと、PR のマージに人の承認はありません。`,
			approveCeiling: (e) => `費用の上限は ${e} です（少し越えることがあります）。`,
			approveCeilingUnread: "費用の上限をいま読めません。「設定」で確かめてください。",
			planChanged: "見ている間に計画が変わりました。上の新しい計画を読んでから承認してください。",
			planUnread: "いま計画を読み直せないので、承認を止めています。読めるようになると、ボタンが戻ります。",
			textFirst: "計画の全文が上に出ていないので、承認のボタンは出していません。全文が出ると、ボタンも出ます。",
			editedAfterApproval: (e) => `承認のあとに issue の本文が変わりました。工場は承認時の写しで進めています。変えた内容を入れるには、取り消してから、${e ? `「${e}」ラベル` : "設定にある、始めるラベル"}を issue に付け直してください。`,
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
			attentionFiles: "読むファイル",
			inState: (e, t) => `「${e}」になって ${t}`,
			donePulls: (e) => `${e} 本の PR が既定ブランチに入りました。`,
			doneCost: (e) => `費用は ${e} です。`,
			doneTook: (e) => `始めから ${e}かかりました。`,
			resume: "再開",
			cancel: "取り消し",
			cancelConfirm: "この依頼を取り消しますか。開いた PR はそのまま残り、工場はこの依頼に何もしなくなります。動いている役は止まりません。止める時は、Kiro Crew のダッシュボードで止めます。",
			cancelYes: "取り消す",
			cancelNo: "取り消さない",
			working: "送っています"
		},
		hidden: {
			found: (e, t) => `見えない文字が ${e} か所にあります（${t}）。印の所を確かめてください。印は [U+202E] のような形です。[blank x9] は、空白が 9 個続く所の印です。`,
			and: "、",
			table: "計画の表",
			count: (e) => `見えない文字 ${e} か所`,
			inputUnread: "依頼の全文を読めないので、そこに見えない文字があるかは分かりません。"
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
			lines: (e) => `全 ${e} 行`,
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
			neverNote: "まだ一度も動かしていません。下の「始める前に」を読んでから、その下のコマンドで起動してください。",
			before: {
				heading: "始める前に",
				what: "工場は、issue か画面からの依頼を、キットの役に計画させ、作らせ、PR にして既定ブランチに入れる、別のプログラムです。始めるのも、止めるのも、あなたです。",
				needsLabel: "要る物",
				needs: [
					"動いている Kiro Crew 0.16.1 以上、Python 3.12 以上、git 2.32 以上",
					"Kiro Crew のエージェントのハーネスは Claude Code。ほかのハーネスなら、工場の「設定」の「役ごとのモデル」で、どの役にも、使えるモデルの正式な名前を書きます",
					"キット全部（「キット」のタブで入れます）",
					"gh 2.48 以上（リポジトリに書ける人でログイン）と、聞かれずに push できる git",
					"PR で動くチェック（GitHub Actions など）。無いと、何も既定ブランチに入りません"
				],
				careLabel: "気を付ける事",
				care: [
					"本物のリポジトリでは、まだ試していません。まちがって入っても困らないリポジトリで始めてください。",
					"工場が聞く承認は、計画の 1 回だけです。これとは別に、初めの設定では、役が 1 回始まるたびに、Kiro Crew があなたに開始の許可を聞きます（PR 1 本・画面なしの依頼で少なくとも 10 回）。依頼の詳細ページか Approvals で答えます。計画の承認のあとは、だれも見ないまま既定ブランチに入ります。",
					"役は、あなたの権限で、この機械の上で動きます。どの役も、ほかのファイルを読めます。レビュー役 2 つのほかは、書き換えもできます。シェルを持つ役は、あなたの git のログインで push もできます。",
					"費用がかかります。上限は「設定」で、依頼ごとの額を決めます。",
					"アプリを無効にしても、消しても、工場は止まりません。止め方は下にあります。"
				],
				readme: "くわしくは README の「Run the factory」"
			},
			startCommand: "起動コマンド",
			startPython: "Python 3.12 以上が要ります。版は python3 --version で分かります。Kiro Crew 0.16.1 以上も要ります。",
			startNote: "Kiro Crew のエージェントの子としては起動しないでください。常駐させるには launchd か systemd の user unit を使います。",
			stop: "止め方",
			stopNote: "アプリを無効にしても、消しても、工場は止まりません。先に、工場を始めた所で止めてください。端末なら Ctrl-C です。launchd か systemd なら、README の「Stop it」にある命令です。始めてある役は、そのあとも動きます。",
			stopReadme: "README の「Stop it」",
			startRepo: "owner/name は、工場に任せるリポジトリの名前に書き換えてください。",
			pid: "プロセス id",
			version: "版",
			lastTick: "最後の見回り",
			gateway: "gateway に届くか",
			gatewayYes: "届きます",
			gatewayNo: "届きません",
			unknown: "不明",
			approvalMode: "道具の承認の設定",
			unattended: "無人運転",
			unattendedYes: "できます",
			unattendedNoStart: "できません（役の開始の許可が要ります。計画の承認とは別です）",
			unattendedNoTool: "できません（道具の承認の設定が、役が道具を使う前に人に聞くようになっています）",
			tokenSource: "GitHub のトークン",
			tokenNever: "まだ分かりません。何も用意しなければ、この機械の gh のログイン（持ち主の全権限）で動きます。",
			writes: "この 1 時間の GitHub への書き込み",
			writesOf: (e, t) => `${e} / ${t}`,
			writesUsed: (e) => `${e}`,
			protectedBranch: "既定ブランチの保護",
			protectedYes: "必須チェックと force push の禁止があります",
			protectedNo: "ありません",
			warnings: "警告",
			warningsNone: "警告はありません。",
			branchOurs: "設定の名前:",
			branchTheirs: "GitHub の名前:",
			warningsLast: "最後の見回りでは、警告はありませんでした。いまの事は分かりません。",
			warningsThen: "下は、最後の見回りの時の警告です。いまは違うかもしれません。",
			warningsNever: "まだ分かりません。工場を動かすと、ここに出ます。",
			inbox: "待っている操作",
			inboxCount: (e) => `${e} 件`
		}
	},
	en: {
		intro: "Ten roles plan, build and check each request from an issue or from this page. The plan is split into units, each the work of one pull request. The factory asks for one approval, the plan. Separately, unless you changed it, Kiro Crew asks for your permission each time a role starts. Merging a pull request needs no approval. It is merged when CI is green and the review says READY.",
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
			blocked_on_approval: "Stopped: not allowed to start",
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
			run_blocked_on_approval: "Run stopped: no permission to start",
			unattended_not_possible: "Unattended operation not allowed",
			model_unavailable: "Model name refused",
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
			merge_failed: "Merge failed",
			branch_behind: "The default branch had moved on",
			pr_closed_by_person: "A person closed the pull request"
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
				before: "The reason is in the detail above, and in the Note column under Runs. If it took too long, raise \"Time limit of one stage run (seconds)\" in Settings. If Kiro Crew cannot be reached, start Kiro Crew. Then resume."
			},
			awaiting_tool_approval: {
				what: "A role was not given permission to start.",
				before: "This is Kiro Crew's permission to start, not the approval of the plan. Keep the dashboard open and press \"Resume\". The new question appears on this page, where you can allow it. To refuse, or if there is no button, use Approvals.",
				readme: "More in \"Before you start it\" in the README"
			},
			unattended_not_possible: {
				what: "With the current Kiro Crew setting, roles cannot run without a person.",
				before: "While the setting stays as it is, pressing Resume stops at the same place again. To give this request up, cancel it. The factory never changes this setting.",
				readme: "More in \"Before you start it\" in the README"
			},
			cost_ceiling: {
				what: "The cost reached the ceiling.",
				before: "To go on, raise it in Settings, then resume. To stop here, cancel."
			},
			merge_failed_repeatedly: {
				what: "The pull request could not be merged.",
				before: "It conflicts with other changes, or a required check has not passed. Open it below, fix the cause, then resume."
			},
			model_unavailable: {
				what: "Kiro Crew on this machine refused the name of a role's model.",
				before: "Run Kiro Crew with Claude Code as its agent harness, or give that role the full name of a model it can use, under \"Model per role\" in Settings. Then resume."
			},
			pr_closed_by_person: {
				what: "A person closed the pull request, so the factory stopped.",
				before: "To go on, press Resume: the factory opens a new pull request. If you do not need this any more, cancel."
			},
			branch_behind_repeatedly: {
				what: "The default branch kept moving ahead, and the limit for taking it in again was reached.",
				before: "Wait until fewer changes go into it, then press Resume: the factory takes it in once more."
			}
		},
		attentionUnknown: {
			what: "The factory stopped for a reason this version of the page does not know.",
			before: "Read the reason and the detail, check Factory status and the pull request, then resume or cancel."
		},
		phrases: {
			"it did not end in time": "The run took longer than one stage may take",
			"it waited too long for a free place in Kiro Crew": "Kiro Crew was full until the time ran out",
			"Kiro Crew does not say whether the run started": "Kiro Crew gave no answer about the start",
			"the run ended with an error": "The role stopped on an error of its own",
			"the model's usage limit was reached": "Wait until the limit is reset, or set another model in Settings",
			"a person stopped the run": "Somebody stopped the role before it was done",
			"the review says NOT-READY": "The reviewer role wants changes before the merge",
			"the plan was judged NOT-READY": "A checking role wants changes in the plan",
			"the checks did not pass": "The quality role found something that does not work",
			"the security review asks for changes": "The security role found something to fix",
			"no check ran": "No check started on the pull request",
			"the checks did not end": "The checks of the pull request took too long",
			"the approval mode is": "Kiro Crew is set to ask a person before a role uses a tool",
			"Kiro Crew does not take the model": "No model of this name can be used here",
			"was closed without a merge": "Somebody closed it before it was merged",
			"the default branch has commits that the pull request does not hold": "Other changes went in first",
			"waits for a person to approve its start": "The role begins once somebody allows it",
			"found by the first line of its task": "Identified only by the first line of its task: its ID was not recorded at the start",
			"the approval to start the run was not given": "Nobody allowed the role to begin",
			"it never began": "The role did no work in this run",
			"it never started": "No trace of this run was found",
			"the start was not answered": "Kiro Crew was asked to start the role and did not reply",
			"its answer was not used": "What this run wrote was left aside",
			"the run is gone and left no usable output": "Kiro Crew no longer knows the run, and its files cannot be used",
			"the folder for the run could not be made ready": "The role had no place to work in",
			"GitHub does not say how the checks stand": "GitHub gave no answer about the checks for too long",
			"GitHub has no branch": "Correct \"Default branch\" in Settings"
		},
		warnings: {
			token_is_owner_login: "No dedicated GitHub token is set, so the factory runs on this machine's gh login, with the owner's full rights. It works like this. To give it fewer rights, see 'A token of its own' in the README.",
			default_branch_unprotected: "The default branch is not fully guarded. A GitHub ruleset with a required check and a ban on force pushes makes it safer. Without one, the factory still merges only what passed the checks and the review.",
			github_writes_waiting: "GitHub writes reached the hourly limit, so issue comments and labels wait for the next round. The requests themselves move on. Nothing to do but wait.",
			gateway_unreachable: "Kiro Crew cannot be reached. Start Kiro Crew.",
			timed_out_run_still_alive: "A run that timed out is still alive. Stop it from the dashboard.",
			runs_waiting_for_start_approval: "A run is waiting for permission to start. Open its request from the list to allow it on its page. To refuse, or if there is no button, use Approvals in the Kiro Crew dashboard.",
			inbox_unreadable: "An action file cannot be read, so no button pressed on this page takes effect until it is fixed. Check the permissions and contents of the files in the factory/record/inbox folder of the app's data.",
			github_unreachable: "GitHub could not be reached, or refused. The factory tries again on its next round. If this stays, check the network and this machine's gh login.",
			request_step_failed: "A step of a request failed in an unexpected way. The factory tries again on its next round. If this stays, read the log of the factory process (the terminal it was started in, or the launchd or systemd log).",
			default_branch_mismatch: "The default branch in the factory settings is not the one on GitHub. Until they are the same, no role starts, no pull request is opened and nothing is merged. Correct \"Default branch\" in Settings.",
			kiro_crew_busy: "Kiro Crew is busy, so a role waits to start. It starts by itself when there is room. Nothing to do but wait."
		},
		outcomes: {
			taken: "The factory accepted it.",
			not_awaiting_approval: "The request is not awaiting approval.",
			not_the_text_that_was_planned: "The text is not the one that was planned, so the approval was not accepted. Intake starts over.",
			plan_changed: "The plan has changed. Read the new plan, then approve again.",
			plan_files_changed: "The plan files have changed. This plan cannot be approved. Cancel the request and send it again.",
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
			running: (e, t, n) => n ? `${e} (${t}, started ${n} ago)` : `${e} (${t} running)`,
			starting: (e, t) => `${e} (waiting for ${t} to start)`,
			asking: (e, t) => `${e} (${t}, waiting for your permission)`,
			askingHint: "Open this request to allow it on its page. If there is no button there, answer under Approvals in the Kiro Crew dashboard.",
			startHint: "If it does not start, look under Approvals in the Kiro Crew dashboard: it may be waiting for your permission.",
			due: (e, t) => `${e} (waiting to start ${t})`,
			unit: (e, t) => `${e}: ${t}`,
			awaitingApproval: "Waiting for your approval",
			received: "Waiting for the factory to accept it",
			stopped: "Stopped",
			nothing: "—"
		},
		approval: {
			area: "Permission to start",
			heading: (e) => `Permission to start: ${e}`,
			question: "Kiro Crew asks",
			input: "Input",
			purpose: "Purpose",
			cut: "Kiro Crew shows only the first 80 characters of the task, so the text stops partway.",
			final: "Permission cannot be taken back. To stop a run after it starts, stop it in the dashboard. To refuse, use Approvals in the Kiro Crew dashboard.",
			deadBefore: "The factory is not running. If you allow it, the role starts, but this page does not change until you start the factory.",
			allowedDead: "Allowed. The factory is not running, so this page does not change until you start it.",
			allow: "Allow",
			sending: "Sending",
			allowed: "Allowed. The \"Now\" line above changes on the factory's next round (every 60 seconds by default).",
			already: "This question was already answered. This page cannot tell whether it was allowed or refused. It changes on the factory's next round.",
			notFound: "Your press did not allow it: the question was already answered, or its 2 hours ran out. If the request turns to \"Needs attention\", press Resume and a new question appears here.",
			forbidden: "Not allowed: you do not have the right to give this permission. Ask the owner of this Kiro Crew to answer under Approvals.",
			unknown: "It is not known whether the permission arrived. Press Allow again, or check under Approvals in the Kiro Crew dashboard.",
			http: (e) => ` (HTTP ${e})`,
			vanished: "The question is no longer listed: your press arrived, it was answered elsewhere, or it expired. The page changes on the factory's next round.",
			replaced: "This is a new question. Read it before you allow it.",
			cancelPending: "You asked to cancel this request, so there is no Allow button. To refuse this run, use Approvals.",
			notApproved: "To allow runs from this app, approve its new permissions first. Until then, you can answer under Approvals in the Kiro Crew dashboard. If nothing changes after approving, reload this page.",
			appPage: "Approve the permissions on this app's page",
			fallback: "A run is waiting for permission to start. Answer it under Approvals in the Kiro Crew dashboard. If you already did, the page changes on the factory's next round.",
			noButtonFor: (e) => `No button for: ${e}`,
			reading: "Reading the question about the start.",
			unread: "The question about the start cannot be read. Trying again every 5 seconds.",
			stale: "The question cannot be read again right now. Below is what was read before.",
			ready: (e) => `You can allow: ${e}`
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
			soFar: (e) => `${e} so far`,
			notYet: "not yet"
		},
		list: {
			heading: "Requests",
			intro: "Requests that need attention come first, then those waiting for your approval or permission, then the newest. Read again every 5 seconds.",
			empty: (e) => `No requests yet. Put ${e ? `the label "${e}"` : "the label that starts a request (see Settings)"} on an issue, or use New request.`,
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
			bodyHint: "What and why: what you want, and the reason. Acceptance criteria: how to tell that it is done. Pointers: files or links that help. Out of scope: what not to do. Keep the headings, and write under them in any language.",
			template: rt,
			repo: "Target repository",
			repoHint: "The repository the factory works on. It cannot be changed here.",
			repoForm: "Write it as owner/name, and start the factory with the same name. It does not accept another one.",
			send: "Send to the factory",
			sending: "Sending",
			needTitle: "Write a title.",
			needBody: "Write a body.",
			needWords: "Write what you want under the headings.",
			needRepo: "Name the target repository.",
			needRepoForm: "Write the repository as owner/name. A URL, or the name alone, cannot be sent.",
			size: (e, t) => `Size: ${e} of ${t} KB`,
			tooBig: (e) => `This is about ${e} KB over what can be sent at once, so it cannot be sent. Shorten the body. The limit is 64 KB, about 65,000 English letters.`,
			openNew: "Open this request",
			another: "Make another"
		},
		startPermission: {
			heading: "Permission to start is needed (this is not the plan approval)",
			every: "Each time a role starts, Kiro Crew asks under Approvals in the dashboard. The role does not start until you allow it.",
			create: "A request with one pull request and no screen asks at least 10 times.",
			approve: "After you approve the plan, expect at least 5 more for each pull request.",
			keepOpen: "Keep the dashboard open. With it closed, a start can be refused and the request stops.",
			off: "How to start roles without being asked, and the risks:",
			link: "\"Let the roles start without asking\" in the README",
			lag: "If you change the setting, this note stays until the next role starts."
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
			editedAfterApproval: (e) => `The issue text changed after approval. The factory goes on with the copy frozen at approval. To take the new text in, cancel and put ${e ? `the label "${e}"` : "the label that starts a request (see Settings)"} on the issue again.`,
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
			attentionFiles: "Files to read",
			inState: (e, t) => `"${e}" for ${t}`,
			donePulls: (e) => `${e} pull request${e === 1 ? " was" : "s were"} merged.`,
			doneCost: (e) => `It cost ${e}.`,
			doneTook: (e) => `It took ${e} from the start.`,
			resume: "Resume",
			cancel: "Cancel the request",
			cancelConfirm: "Cancel this request? Open pull requests stay as they are, and the factory does nothing more for it. A role that is running does not stop: stop it in the Kiro Crew dashboard.",
			cancelYes: "Yes, cancel it",
			cancelNo: "Keep it",
			working: "Sending"
		},
		hidden: {
			found: (e, t) => `There are hidden characters in ${e} ${e === 1 ? "place" : "places"} (${t}). Check the marks. A mark looks like [U+202E]; [blank x9] stands for 9 blanks in a row.`,
			and: ", ",
			table: "Plan table",
			count: (e) => `hidden characters in ${e} ${e === 1 ? "place" : "places"}`,
			inputUnread: "The whole request cannot be read, so it is not known whether it has hidden characters."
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
			lines: (e) => `${e} line${e === 1 ? "" : "s"}`,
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
			neverNote: "The factory was never started. Read \"Before you start it\" below, then start it with the command under it.",
			before: {
				heading: "Before you start it",
				what: "The factory is a separate program. It has the kit's roles plan and build a request from an issue or from this page, opens pull requests and merges them. You start it, and you stop it.",
				needsLabel: "What it needs",
				needs: [
					"Kiro Crew 0.16.1 or later, running, Python 3.12 or later and git 2.32 or later",
					"Claude Code as the agent harness in Kiro Crew. On another one, give every role the full name of a model it can use, under \"Model per role\" in the factory's Settings",
					"The whole kit (install it from the Kit tab)",
					"gh 2.48 or later, signed in as someone who can write to the repository, and a git that can push without asking",
					"Checks that run on pull requests, such as GitHub Actions. Without any, nothing is merged"
				],
				careLabel: "What to look out for",
				care: [
					"It has not been tried on a real repository yet. Begin with one where a wrong merge does no harm.",
					"The factory asks for one approval, the plan. Separately, unless you changed it, Kiro Crew asks for your permission each time a role starts: at least 10 times for a request with one pull request and no screen. You answer on the request's page or under Approvals. After the plan is approved, pull requests are merged and nobody looks at them.",
					"The roles run on this machine as you. All of them can read other files on it, and all but the two reviewers can change them. Those with a shell can also push with your git login.",
					"It costs money. Settings has the ceiling for each request.",
					"Disabling or uninstalling the app does not stop the factory. How to stop it is below."
				],
				readme: "More in \"Run the factory\" in the README"
			},
			startCommand: "Start command",
			startPython: "Needs Python 3.12 or later. python3 --version tells which one you have. It also needs Kiro Crew 0.16.1 or later.",
			startNote: "Do not start it as a child of a Kiro Crew agent. To keep it running, use launchd or a systemd user unit.",
			stop: "How to stop it",
			stopNote: "Disabling or uninstalling the app does not stop the factory. Stop the factory first, where you started it: Ctrl-C in a terminal, or for launchd and systemd the commands under \"Stop it\" in the README. Roles that were started already run on.",
			stopReadme: "\"Stop it\" in the README",
			startRepo: "Replace owner/name with the repository the factory is to work on.",
			pid: "Process id",
			version: "Version",
			lastTick: "Last round",
			gateway: "Gateway reachable",
			gatewayYes: "Yes",
			gatewayNo: "No",
			unknown: "Unknown",
			approvalMode: "Tool approval setting",
			unattended: "Unattended operation",
			unattendedYes: "Possible",
			unattendedNoStart: "Not possible (each role needs your permission to start; this is not the plan approval)",
			unattendedNoTool: "Not possible (the tool approval setting asks a person before a role uses a tool)",
			tokenSource: "GitHub token",
			tokenNever: "Not known yet. Unless you set one up, it runs on this machine's gh login, with the owner's full rights.",
			writes: "GitHub writes in the last hour",
			writesOf: (e, t) => `${e} of ${t}`,
			writesUsed: (e) => `${e}`,
			protectedBranch: "Default branch protection",
			protectedYes: "Required check and force-push ban are set",
			protectedNo: "Not set",
			warnings: "Warnings",
			warningsNone: "No warnings.",
			branchOurs: "In Settings:",
			branchTheirs: "On GitHub:",
			warningsLast: "The last round had no warnings. How things are now is not known.",
			warningsThen: "Below are the warnings of the last round. Things may be different now.",
			warningsNever: "Not known yet. They appear here once the factory runs.",
			inbox: "Actions waiting",
			inboxCount: (e) => `${e}`
		}
	}
};
function at(e) {
	return it[O(e.locale)];
}
function q(e, t) {
	return Object.hasOwn(e, t) ? e[t] : t;
}
// src/factory/parts.tsx
var ot = 5e3, J = 3e4, st = [
	"received",
	"intake",
	"planning",
	"plan_check",
	"awaiting_approval",
	"building",
	"done"
], ct = [
	"queued",
	"designing",
	"implementing",
	"verifying",
	"preparing_pr",
	"awaiting_ci",
	"reviewing",
	"merging",
	"merged"
], lt = {
	intake_started: "intake",
	intake_done: "planning",
	plan_done: "plan_check",
	plan_check_ready: "awaiting_approval",
	plan_check_not_ready: "planning",
	approved: "building"
}, ut = {
	ci_red_repeatedly: "awaiting_ci",
	review_not_ready_twice: "reviewing",
	verify_failed_repeatedly: "verifying",
	merge_failed_repeatedly: "merging",
	ci_red: "awaiting_ci",
	review_not_ready: "reviewing",
	verify_failed: "verifying",
	merge_failed: "merging"
}, dt = {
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
function en(e) {
	return H.includes(e) ? e === "needs_attention" ? "warn" : e === "awaiting_approval" ? "aim" : e === "done" ? "ok" : e === "cancelled" || e === "received" ? "muted" : "plain" : "unknown";
}
function tn({ name: e, table: t, tone: n, testId: r }) {
	return /* @__PURE__ */ m("span", {
		className: "ahk-f-state",
		"data-tone": n,
		"data-state": e,
		"data-testid": r,
		children: q(t, e)
	});
}
function nn({ path: e, names: t, at: n, failed: r, off: i, moving: a, idle: o, size: s = "small", label: c, words: l, atName: u, showNames: d, testId: f }) {
	let p = (r) => r === n && u || q(t, e[r]), g = n < 0 ? c : `${c}: ${r ? l.steps.stoppedAt(p(n)) : i ? l.steps.cancelledAt(p(n)) : l.steps.stepOf(n + 1, e.length, p(n))}`;
	return /* @__PURE__ */ m("ol", {
		className: "ahk-f-steps",
		"data-size": s,
		"aria-label": g,
		"data-testid": f,
		children: e.map((t, s) => {
			let c = s === n, l = c && s === e.length - 1 && !r && !i, u = c && !r && !i && !l;
			return /* @__PURE__ */ h("li", {
				"data-done": s < n || l || void 0,
				"data-current": u ? "true" : void 0,
				"data-moving": u && a || void 0,
				"data-idle": u && o || void 0,
				"data-failed": c && r ? "true" : void 0,
				"data-off": c && i ? "true" : void 0,
				"aria-current": c ? "step" : void 0,
				title: p(s),
				children: [/* @__PURE__ */ m("span", {
					className: "ahk-f-step",
					"aria-hidden": "true"
				}), d ? /* @__PURE__ */ m("span", {
					className: "ahk-f-stepname",
					"aria-hidden": "true",
					children: p(s)
				}) : null]
			}, t);
		})
	});
}
function rn(e) {
	let t = "received";
	for (let { kind: n } of e.events) n === "input_changed" ? t = t === "received" || t === "building" ? t : "intake" : Object.hasOwn(lt, n) && (t = lt[n]);
	return t;
}
function an({ request: e, words: t, size: n, showNames: r, testId: i }) {
	let { state: a, attention: o } = e, s = a === "needs_attention", c = a === "cancelled", l = c ? rn(e) : s ? o?.reason === "plan_not_ready_twice" ? "plan_check" : o?.resume_to ?? e.resume_to ?? "building" : a, u = st.indexOf(l);
	return /* @__PURE__ */ m(nn, {
		path: st,
		names: t.requestState,
		at: u,
		failed: s,
		off: c || u < 0,
		moving: e.runs.some(tr),
		size: n,
		label: t.steps.label,
		words: t,
		showNames: r,
		testId: i
	});
}
function on(e, t) {
	let { attention: n, events: r } = t;
	if (n?.unit_id === e.spec.id && Object.hasOwn(ut, n.reason)) return ut[n.reason];
	if (n?.unit_id !== e.spec.id) {
		let t = r.filter((t) => t.unit_id === e.spec.id && Object.hasOwn(ut, t.kind)).at(-1);
		if (t) return ut[t.kind];
	}
	return e.resume_to ?? (e.pr ? "awaiting_ci" : "implementing");
}
function sn({ unit: e, request: t, words: n, size: r, showNames: i, testId: a }) {
	let o = e.state === "failed", s = o ? on(e, t) : e.state, c = e.spec.kind === "ui" || s === "designing" ? ct : ct.filter((e) => e !== "designing"), l = c.indexOf(s === "fixing" ? "implementing" : s);
	return /* @__PURE__ */ m(nn, {
		path: c,
		names: n.unitState,
		at: l,
		failed: o,
		off: l < 0,
		moving: t.runs.some((t) => tr(t) && t.unit_id === e.spec.id),
		idle: s === "queued",
		size: r,
		label: `${e.spec.id} ${n.steps.label}`,
		words: n,
		atName: s === "fixing" ? n.unitState.fixing : void 0,
		showNames: i,
		testId: a
	});
}
function cn(e, t) {
	let n = e.cost + e.estimated, r = n > 0 ? e.estimated > 0 ? t.spend.about(N(n, t)) : N(n, t) : "", i = e.credits > 0 ? t.spend.inCredits(P(e.credits, t)) : "";
	return r && i ? t.spend.both(r, i) : r || i || t.spend.noAmount;
}
function ln(e, t, n) {
	let r = nr(e), i = e.runs.length - t.runs_counted - t.runs_pending;
	return [
		!r && (t.turns > 0 || t.runs_counted > 0 || t.runs_pending > 0) ? n.cost.soFar : "",
		t.runs_pending > 0 ? n.cost.pending(t.runs_pending) : "",
		i > 0 ? n.cost.unknownRuns(i) : "",
		t.unpriced > 0 ? n.cost.unpriced(t.unpriced) : "",
		t.credits > 0 ? n.cost.creditsNotInCeiling : ""
	].filter(Boolean);
}
function Y(e, t) {
	return e == null ? t.list.never : j((/* @__PURE__ */ new Date(e * 1e3)).toISOString(), t);
}
var un = (e) => e.slice(0, 7);
function X({ href: e, children: t, words: n, testId: r }) {
	return /^https:\/\//i.test(e) ? /* @__PURE__ */ h("a", {
		className: "ahk-f-link",
		href: e,
		target: "_blank",
		rel: "noopener noreferrer",
		"data-testid": r,
		children: [t, /* @__PURE__ */ m("span", {
			className: "ahk-hidden",
			children: n.list.newWindow
		})]
	}) : /* @__PURE__ */ m("span", {
		"data-testid": r,
		children: t
	});
}
function dn({ texts: e, by: t }) {
	return e.map((e, n) => /* @__PURE__ */ h(a, { children: [n ? t : "", /* @__PURE__ */ m("bdi", {
		dir: "ltr",
		children: e
	})] }, n));
}
var er = (e) => e.status === "running" || e.status === "starting", tr = (e) => e.status === "running", nr = (e) => e.state === "done" || e.state === "cancelled", rr = (e, t) => !!t?.alive && !!t.warnings?.includes("runs_waiting_for_start_approval") && e.status === "starting" && e.note.startsWith("waits for a person to approve its start"), ir = (e, t) => !nr(e) && e.runs.some((e) => rr(e, t)), ar = (e, t) => e.state === "needs_attention" || e.state === "awaiting_approval" || ir(e, t);
function or(e) {
	return e?.unattended_possible === !1 ? e.approval_mode === "" || e.approval_mode === "auto" ? "start" : "tool" : null;
}
function sr(e) {
	let t = ce(e).value, { request: n, cost: r, current: i } = t;
	return {
		...t,
		request: {
			...n,
			plan_units: n.plan_units ?? [],
			units: n.units ?? [],
			runs: n.runs ?? [],
			events: n.events ?? []
		},
		cost: r ?? {
			cost: 0,
			estimated: 0,
			credits: 0,
			turns: 0,
			unpriced: 0,
			runs_counted: 0,
			runs_pending: 0
		},
		current: {
			...i,
			stages: i?.stages ?? [],
			unit_id: i?.unit_id ?? null
		}
	};
}
function cr(e, { stages: t, unit_id: n }, r, i, a) {
	let o = e.runs.filter(er);
	if (o.length) return o.map((e) => {
		let t = q(r.stage, e.stage), n = Date.parse(i) / 1e3 - e.started_at, o = e.status === "running" ? r.now.running(t, e.role, Number.isFinite(n) ? r.time.duration(Math.max(0, n)) : "") : rr(e, a) ? r.now.asking(t, e.role) : r.now.starting(t, e.role);
		return e.unit_id ? r.now.unit(e.unit_id, o) : o;
	}).join(" / ");
	if (e.state === "needs_attention") return r.now.stopped;
	if (t.length) return t.map((e) => r.now.due(q(r.stage, e), Object.hasOwn(dt, e) ? dt[e] : "")).join(" / ");
	if (e.state === "awaiting_approval") return r.now.awaitingApproval;
	if (e.state === "received") return r.now.received;
	let s = e.units.find((e) => e.spec.id === n) ?? e.units.find((e) => e.state !== "queued" && e.state !== "merged" && e.state !== "failed");
	return s ? r.now.unit(s.spec.id, q(r.unitState, s.state)) : r.now.nothing;
}
function lr({ text: e, words: t }) {
	let n = function(e, t) {
		return Object.keys(t.phrases).filter((t) => e.includes(t)).map((e) => t.phrases[e]).join(t.hidden.and);
	}(e, t);
	return /* @__PURE__ */ h(p, { children: [/* @__PURE__ */ m("span", {
		className: "ahk-mono",
		children: e
	}), n ? /* @__PURE__ */ h(p, { children: [" · ", n] }) : null] });
}
var ur = ({ reason: e, detail: t }) => !!t && (e !== "ci_red_repeatedly" || t !== "a check is red");
function Z(e, t, n) {
	let r = S(e, n);
	return Object.hasOwn(t.errors, r.code) ? t.errors[r.code] : ce(r.message).value;
}
function Q(e, t, n, r = ot) {
	s(() => {
		if (!e) return;
		t();
		let n = window.setInterval(() => void t(), r);
		return () => window.clearInterval(n);
	}, [e, ...n]);
}
function dr() {
	let e = d(0), t = d(0);
	return o(() => {
		let n = ++e.current;
		return () => n < t.current ? !1 : (t.current = n, !0);
	}, []);
}
function ei(e, t) {
	let [n, r] = f(null), i = dr();
	return Q(t, async () => {
		let t = i(), n = await e.status().catch(() => null);
		t() && r(n);
	}, [e]), n;
}
function ti(e, t) {
	let [n, r] = f(0), i = dr();
	return Q(!0, async () => {
		if (document.visibilityState === "hidden") return;
		let t = i(), n = (await e.requests().catch(() => null))?.requests ?? [], a = n.length ? await e.status().catch(() => null) : null;
		t() && r(n.filter(({ request: e }) => ar({
			...e,
			runs: e.runs ?? []
		}, a)).length);
	}, [e, t], J), n;
}
function ni(e, t) {
	let [n, r] = f(void 0);
	return Q(t, async () => r(await e.settings().catch(() => null)), [e]), n;
}
function ri({ status: e, words: t, onStatus: r }) {
	return !e || e.alive ? null : /* @__PURE__ */ h("div", {
		className: "ahk-notice ahk-f-stopped",
		"data-tone": "error",
		role: "status",
		"data-testid": "factory-not-running",
		children: [/* @__PURE__ */ m("span", {
			className: "ahk-grow",
			children: t.waiting.notRunning
		}), /* @__PURE__ */ m(n, {
			onClick: r,
			"data-testid": "factory-not-running-status",
			children: t.pages.status
		})]
	});
}
var ii = {
	create: {
		id: "ahk-f-start-note-create",
		testId: "factory-create-start-note"
	},
	approve: {
		id: "ahk-f-start-note-approve",
		testId: "factory-detail-start-note"
	}
}, ai = (e, t) => or(e) === "start" ? ii[t].id : void 0;
function oi({ status: e, words: t, where: n }) {
	if (or(e) !== "start") return null;
	let r = t.startPermission;
	return /* @__PURE__ */ h("div", {
		className: "ahk-notice",
		style: { marginTop: 12 },
		role: "note",
		id: ii[n].id,
		"data-testid": ii[n].testId,
		children: [
			/* @__PURE__ */ m("p", { children: /* @__PURE__ */ m("strong", { children: r.heading }) }),
			/* @__PURE__ */ m("p", { children: r.every }),
			/* @__PURE__ */ m("p", { children: r[n] }),
			/* @__PURE__ */ m("p", { children: r.keepOpen }),
			/* @__PURE__ */ h("p", { children: [
				r.off,
				" ",
				/* @__PURE__ */ m(X, {
					href: et,
					words: t,
					children: r.link
				})
			] }),
			/* @__PURE__ */ m("p", {
				className: "ahk-note",
				children: r.lag
			})
		]
	});
}
function si({ client: e, action: t, words: r, base: i, shown: a = !0, onStatus: o, onSettled: c, children: l }) {
	let [u, p] = f(void 0), [g, _] = f(null), v = u !== void 0, y = ei(e, a && !v), b = y !== null && !y.alive, x = d(!1);
	if (Q(a && !v, async () => {
		try {
			let n = await e.actions(), r = n.settled.find((e) => e.action_id === t.id);
			r ? p(r) : n.pending.some((e) => e.id === t.id) || p(null), _(null);
		} catch (e) {
			_(e ?? /* @__PURE__ */ Error("unknown"));
		}
	}, [e, t.id]), s(() => {
		v && !x.current && (x.current = !0, c?.(u ?? null));
	}, [
		v,
		u,
		c
	]), !v) return /* @__PURE__ */ h("div", {
		className: "ahk-f-wait",
		role: "status",
		"aria-live": "polite",
		"data-dead": b ? "true" : void 0,
		"data-testid": "factory-waiting",
		children: [
			/* @__PURE__ */ m("h3", { children: b ? r.waiting.deadHeading : r.waiting.heading }),
			/* @__PURE__ */ m("p", {
				className: b ? void 0 : "ahk-muted",
				children: b ? r.waiting.dead : r.waiting.text
			}),
			b ? /* @__PURE__ */ m("div", {
				className: "ahk-foot",
				children: /* @__PURE__ */ m(n, {
					onClick: o,
					"data-testid": "factory-waiting-status",
					children: r.pages.status
				})
			}) : null,
			/* @__PURE__ */ h("p", {
				className: "ahk-note",
				children: [
					/* @__PURE__ */ m("span", {
						className: "ahk-mono",
						children: r.waiting.actionId(t.id)
					}),
					" · ",
					r.waiting.checking
				]
			}),
			g ? /* @__PURE__ */ m("p", {
				className: "ahk-warn",
				children: Z(g, r, i)
			}) : null,
			l
		]
	});
	let S = u?.ok ?? !1;
	return /* @__PURE__ */ h("div", {
		className: "ahk-notice",
		"data-tone": S ? "ok" : "error",
		role: S ? "status" : "alert",
		"data-testid": "factory-settled",
		"data-ok": S ? "true" : "false",
		children: [/* @__PURE__ */ h("p", { children: [/* @__PURE__ */ m("strong", { children: u ? S ? r.waiting.ok : r.waiting.refused : r.waiting.noLonger }), u ? ` ${q(r.outcomes, u.code)}` : ""] }), l]
	});
}
// src/factory/approvals.ts
var ci = "/api/approvals", li = (e) => `spawn:${e}`, ui = (e) => typeof e == "string" ? e : "";
function di(e) {
	return {
		async questions(t) {
			let n = await e.get(ci);
			if (!Array.isArray(n)) throw Error("the answer is not a list of questions");
			let r = new Set(t.map(li));
			return n.filter((e) => r.has(ui(e?.id))).map((e) => ({
				id: ui(e.id),
				instance: ui(e.instance),
				source: ui(e.source),
				slot: ui(e.slot),
				text: ui(e.tool),
				input: ui(e.tool_input),
				purpose: ui(e.tool_purpose),
				at: typeof e.ts == "number" ? e.ts : null
			}));
		},
		async allow({ id: t, slot: n, instance: r }, i) {
			let a = new URLSearchParams({
				origin: "coordinator",
				slot: n,
				instance: r
			});
			if ((await e.post(`${ci}/${encodeURIComponent(t)}/approve?${a}`, { response_id: i }))?.ok !== !0) throw Error("the answer does not say that the run was allowed");
		}
	};
}
var ea = () => Array.from(crypto.getRandomValues(/* @__PURE__ */ new Uint8Array(16)), (e) => e.toString(16).padStart(2, "0")).join("");
function ta(e, t, n) {
	if (t.status !== "starting" || !t.ref?.id || t.note.includes("found by the first line of its task")) return null;
	let r = n.filter(({ id: e }) => e === li(t.ref.id));
	if (r.length !== 1) return null;
	let [i] = r;
	if (i.source !== "subagent" || !i.instance) return null;
	let a = i.text.split("spawn_run(").slice(1).join("spawn_run("), o = `Factory run: ${e.id}/${t.unit_id ?? "-"}/${t.stage}/${t.attempt}`;
	return !a.startsWith(o) || !/^(\s|\)?$)/.test(a.slice(o.length)) ? null : Object.hasOwn(dt, t.stage) && dt[t.stage] === t.role ? i : null;
}
// src/factory/FactoryCreate.tsx
var na = (e, t) => e.replace(/\s+/g, "") === t.replace(/\s+/g, "");
function ra({ client: e, words: t, base: r, shown: i, onOpen: a, onStatus: o }) {
	let [c, l] = f(""), [u, d] = f(t.create.template), [g, _] = f(""), [v, y] = f(null), [b, x] = f(null), [S, C] = f(null), [w, T] = f(null), [E, D] = f(!1), [O, k] = f(null), [A, j] = f(void 0), M = ei(e, i);
	s(() => {
		if (!i) return;
		let t = !1;
		return e.settings().then((e) => {
			t || (y(e.repo), T(null));
		}).catch((e) => {
			t || T(e ?? /* @__PURE__ */ Error("unknown"));
		}), () => {
			t = !0;
		};
	}, [e, i]);
	let N = {
		title: c.trim(),
		body: u,
		repo: v || g.trim()
	}, P = (e) => Math.ceil(e / 1024), F = ee(N), I = F - B, L = async (n) => {
		if (n.preventDefault(), C(null), !c.trim()) return x("needTitle");
		if (!u.trim()) return x("needBody");
		if (na(u, t.create.template)) return x("needWords");
		if (!N.repo) return x("needRepo");
		if (!nt(N.repo)) return x("needRepoForm");
		if (x(null), !(I > 0)) {
			D(!0);
			try {
				let t = await e.create(N);
				k(t.action), j(void 0);
			} catch (e) {
				C(e ?? /* @__PURE__ */ Error("unknown"));
			} finally {
				D(!1);
			}
		}
	};
	return /* @__PURE__ */ h("div", {
		className: "ahk-card",
		"data-testid": "factory-create",
		children: [
			/* @__PURE__ */ m("h2", { children: t.create.heading }),
			/* @__PURE__ */ m("p", {
				className: "ahk-muted",
				children: t.create.intro
			}),
			O ? null : /* @__PURE__ */ m(ri, {
				status: M,
				words: t,
				onStatus: o
			}),
			w ? /* @__PURE__ */ m("p", {
				className: "ahk-notice",
				"data-tone": "error",
				role: "alert",
				"data-testid": "factory-create-unread",
				children: Z(w, t, r)
			}) : null,
			O ? /* @__PURE__ */ h(p, { children: [/* @__PURE__ */ m(si, {
				client: e,
				action: O,
				words: t,
				base: r,
				shown: i,
				onStatus: o,
				onSettled: j,
				children: A === void 0 ? null : /* @__PURE__ */ h("div", {
					className: "ahk-foot",
					children: [A?.ok && A.request_id ? /* @__PURE__ */ m(n, {
						primary: !0,
						onClick: () => a(A.request_id),
						"data-testid": "factory-create-open",
						children: t.create.openNew
					}) : null, /* @__PURE__ */ m(n, {
						onClick: () => {
							k(null), j(void 0), l(""), d(t.create.template);
						},
						"data-testid": "factory-create-another",
						children: t.create.another
					})]
				})
			}), /* @__PURE__ */ m(oi, {
				status: M,
				words: t,
				where: "create"
			})] }) : /* @__PURE__ */ h("form", {
				onSubmit: (e) => void L(e),
				"data-testid": "factory-create-form",
				children: [
					/* @__PURE__ */ h("label", {
						className: "ahk-field",
						children: [
							t.create.title,
							/* @__PURE__ */ m("input", {
								type: "text",
								value: c,
								onChange: (e) => l(e.target.value),
								"data-testid": "factory-create-title"
							}),
							/* @__PURE__ */ m("span", {
								className: "ahk-note",
								children: t.create.titleHint
							})
						]
					}),
					/* @__PURE__ */ h("label", {
						className: "ahk-field",
						children: [
							t.create.body,
							/* @__PURE__ */ m("textarea", {
								value: u,
								onChange: (e) => d(e.target.value),
								rows: 14,
								"data-testid": "factory-create-body"
							}),
							/* @__PURE__ */ h("span", {
								className: "ahk-note",
								children: [
									t.create.bodyHint,
									" ",
									/* @__PURE__ */ m("span", {
										"data-testid": "factory-create-size",
										children: t.create.size(P(F), P(B))
									})
								]
							})
						]
					}),
					v ? /* @__PURE__ */ h("div", {
						className: "ahk-field",
						children: [
							t.create.repo,
							/* @__PURE__ */ m("span", {
								className: "ahk-mono ahk-f-fixed",
								"data-testid": "factory-create-repo",
								children: v
							}),
							/* @__PURE__ */ m("span", {
								className: "ahk-note",
								children: t.create.repoHint
							})
						]
					}) : /* @__PURE__ */ h("label", {
						className: "ahk-field",
						children: [
							t.create.repo,
							/* @__PURE__ */ m("input", {
								type: "text",
								value: g,
								onChange: (e) => _(e.target.value),
								"data-testid": "factory-create-repo"
							}),
							/* @__PURE__ */ m("span", {
								className: "ahk-note",
								children: t.create.repoForm
							})
						]
					}),
					/* @__PURE__ */ m(oi, {
						status: M,
						words: t,
						where: "create"
					}),
					b ? /* @__PURE__ */ m("p", {
						className: "ahk-notice",
						"data-tone": "error",
						role: "alert",
						"data-testid": "factory-create-missing",
						children: t.create[b]
					}) : null,
					I > 0 ? /* @__PURE__ */ m("p", {
						className: "ahk-notice",
						"data-tone": "error",
						role: "alert",
						"data-testid": "factory-create-too-big",
						children: t.create.tooBig(P(I))
					}) : null,
					S ? /* @__PURE__ */ m("p", {
						className: "ahk-notice",
						"data-tone": "error",
						role: "alert",
						"data-testid": "factory-create-error",
						children: Z(S, t, r)
					}) : null,
					/* @__PURE__ */ m("div", {
						className: "ahk-foot",
						children: /* @__PURE__ */ m(n, {
							primary: !0,
							type: "submit",
							busy: E,
							"aria-describedby": ai(M, "create"),
							"data-testid": "factory-create-send",
							children: E ? t.create.sending : t.create.send
						})
					})
				]
			})
		]
	});
}
// src/factory/FactoryText.tsx
var ia = {
	plan: [
		"requirements.md",
		"design.md",
		"design.json",
		"plan.md",
		"units.json"
	],
	input: ["title", "body"]
}, aa = (e, t) => !!t && ia[e].every((e) => Object.hasOwn(t, e)) && Object.values(t).every((e) => typeof e == "string"), oa = (e) => (e.match(/\n/g)?.length ?? 0) + +!e.endsWith("\n");
function sa(e, t, n, r, i) {
	let [a, o] = f(null), [s, c] = f(null), l = dr(), d = a?.text, p = r !== null && d?.status === "recorded" && d.hash === r, m = p && aa(n, d.parts);
	Q(i && r !== null && !m, async () => {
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
	let h = u(() => m ? Object.entries(d.parts).map(([e, t]) => {
		let { value: n, hidden: r } = ce(t);
		return {
			name: e,
			text: n,
			lines: oa(n),
			hidden: r
		};
	}) : [], [m, d]), g = (e) => ({
		state: e,
		hash: null,
		parts: [],
		hidden: 0,
		thrown: s
	});
	return r === null ? g("none") : m ? {
		state: "recorded",
		hash: r,
		parts: h,
		hidden: h.reduce((e, t) => e + t.hidden, 0),
		thrown: null
	} : s ? g("failed") : p ? g("unreadable") : !d || a.wanted !== r || d.status === "recorded" ? g("reading") : g(ae.includes(d.status) ? d.status : "unreadable");
}
function ca({ of: e, read: t, words: n, base: r }) {
	let { state: i, parts: a, thrown: o } = t, s = `factory-text-${e}`;
	return i === "reading" ? /* @__PURE__ */ m("p", {
		className: "ahk-muted",
		"data-state": i,
		"data-testid": s,
		children: n.text.reading
	}) : i === "recorded" ? /* @__PURE__ */ m("div", {
		"data-state": i,
		"data-testid": s,
		children: a.map(({ name: e, text: t, lines: r, hidden: i }) => {
			let a = q(n.text.parts, e);
			return /* @__PURE__ */ h("details", {
				className: "ahk-planfile",
				open: !e.endsWith(".json") || i > 0,
				"data-testid": `${s}-${e}`,
				children: [/* @__PURE__ */ h("summary", { children: [
					/* @__PURE__ */ m("strong", { children: a }),
					e.includes(".") && a !== e ? /* @__PURE__ */ h("span", {
						className: "ahk-mono ahk-f-sub",
						children: [" ", e]
					}) : null,
					r > 1 ? /* @__PURE__ */ h("span", {
						className: "ahk-f-sub",
						children: [" ", n.text.lines(r)]
					}) : null,
					i ? /* @__PURE__ */ h("span", {
						className: "ahk-warn",
						children: [" ", n.hidden.count(i)]
					}) : null
				] }), /* @__PURE__ */ m("pre", {
					className: "ahk-pre ahk-f-text",
					role: "region",
					"aria-label": a,
					tabIndex: 0,
					children: t
				})]
			}, e);
		})
	}) : /* @__PURE__ */ m("p", {
		className: "ahk-notice",
		"data-tone": "error",
		role: "status",
		"data-state": i,
		"data-testid": s,
		children: i === "failed" ? `${Z(o, n, r)} ${n.text.again}` : n.text[e][i]
	});
}
// src/factory/StartApprovals.tsx
var la = "/apps/detail/agent-harness-kit", ua = [
	"allowed",
	"already",
	"notFound"
];
function da(e, t) {
	let { status: n, code: r } = S(e, t);
	return {
		came: r === "not_approved" ? "notApproved" : n === 403 ? "forbidden" : n === 404 ? "notFound" : n === 409 && r === "already_resolved" ? "already" : "unknown",
		http: n
	};
}
function eo(e, t, n, r) {
	let [i, a] = f(null), [o, s] = f(null), c = dr(), l = (e) => !!e && S(e, r).code === "not_approved";
	return Q(n && e !== null && t.length > 0, async () => {
		let n = c();
		try {
			let r = await e.questions(t);
			if (!n()) return;
			a((e) => {
				let n = { ...e?.last }, i = { ...e?.renewed };
				for (let { id: e, instance: t } of r) n[e] !== void 0 && n[e] !== t && (i[e] = t), n[e] = t;
				return {
					ids: t,
					questions: r,
					last: n,
					renewed: i
				};
			}), s(null);
		} catch (e) {
			if (!n()) return;
			s(e ?? /* @__PURE__ */ Error("unknown")), l(e) && a(null);
		}
	}, [e, t.join(" ")]), {
		read: i,
		thrown: o,
		denied: l(o)
	};
}
function to(e, t, n, r, i, a) {
	let o = (t, n, r, i = 0) => ({
		run: e,
		question: t,
		says: n,
		button: r,
		http: i
	});
	return n && !n.came ? o(n.question, null, "sending") : n?.came && (!t || t.instance === n.question.instance) ? ua.includes(n.came) ? o(n.question, n.came, null) : t ? a ? o(t, "cancelPending", null) : o(t, n.came, "allow", n.http) : r ? o(n.question, "vanished", null) : null : t ? a ? o(t, "cancelPending", null) : o(t, n || i ? "replaced" : null, "allow") : null;
}
function no({ approvals: e, request: t, status: n, words: r, base: i, shown: a, cancelling: o }) {
	let s = r.approval, c = t.state === "done" || t.state === "cancelled" ? [] : t.runs.filter((e) => e.status === "starting"), { read: u, thrown: p, denied: g } = eo(e, c.flatMap((e) => e.ref ? [e.ref.id] : []), a, i), [_, v] = f({}), y = d(/* @__PURE__ */ new Set()), b = d(/* @__PURE__ */ new Map()), x = async (t, n) => {
		let { instance: r } = n;
		if (!e || y.current.has(r)) return;
		y.current.add(r), b.current.has(r) || b.current.set(r, ea());
		let a = (e, r = 0) => v((i) => ({
			...i,
			[t]: {
				question: n,
				came: e,
				http: r
			}
		}));
		a(null);
		try {
			await e.allow(n, b.current.get(r)), a("allowed");
		} catch (e) {
			let { came: t, http: n } = da(e, i);
			a(t, n);
		} finally {
			y.current.delete(r);
		}
	}, S = (e) => !!e.ref && !!u?.ids.includes(e.ref.id), C = c.flatMap((e) => {
		if (!e.ref) return [];
		let n = ta(t, e, u?.questions ?? []);
		return to(e, n, _[e.ref.id], S(e), !!n && u?.renewed[n.id] === n.instance, o) ?? [];
	}), w = c.filter((e) => !C.some((t) => t.run === e) && ir({
		...t,
		runs: [e]
	}, n)), T = e !== null && !p && w.some((e) => e.ref && !S(e)), E = w.length > 0 && !g && !T, D = (e) => [...e.unit_id ? [e.unit_id] : [], q(r.stage, e.stage)].join(" · "), O = (e) => `${D(e)} · ${e.role}`, k = (e) => e.map(O).join(r.hidden.and), A = C.filter((e) => e.button === "allow").map((e) => e.run), j = d(null), M = d(null);
	return l(() => {
		let e = M.current;
		e && !e.element.isConnected && (M.current = null, document.activeElement && document.activeElement !== document.body || ((e.box?.isConnected ? e.box.querySelector("[data-says]") : null) ?? j.current)?.focus());
	}), /* @__PURE__ */ h("div", {
		ref: j,
		tabIndex: -1,
		className: "ahk-f-start",
		role: "group",
		"aria-label": s.area,
		onFocus: ({ target: e }) => {
			M.current = {
				element: e,
				box: e.closest(".ahk-f-approve")
			};
		},
		onBlur: ({ target: e }) => {
			document.activeElement !== e && (M.current = null);
		},
		"data-testid": "factory-start",
		children: [
			/* @__PURE__ */ m("span", {
				className: "ahk-hidden",
				role: "status",
				"data-testid": "factory-start-ready",
				children: A.length ? s.ready(k(A)) : ""
			}),
			c.length === 0 ? null : g ? /* @__PURE__ */ m("div", {
				className: "ahk-f-wait",
				role: "status",
				"data-testid": "factory-start-denied",
				children: /* @__PURE__ */ m(ro, { words: r })
			}) : p ? /* @__PURE__ */ m("p", {
				className: "ahk-notice",
				role: "status",
				"data-testid": "factory-start-unread",
				children: C.length ? s.stale : `${s.unread} ${Z(p, r, i)}`
			}) : T ? /* @__PURE__ */ m("p", {
				className: "ahk-muted",
				role: "status",
				"data-testid": "factory-start-reading",
				children: s.reading
			}) : null,
			C.map((e) => /* @__PURE__ */ m(io, {
				box: e,
				place: D(e.run),
				target: O(e.run),
				dead: !!n && !n.alive,
				words: r,
				onAllow: () => void x(e.run.ref.id, e.question)
			}, e.run.ref.id)),
			E ? /* @__PURE__ */ h("div", {
				className: "ahk-f-wait",
				role: "status",
				"data-testid": "factory-detail-start",
				children: [/* @__PURE__ */ m("p", { children: s.fallback }), C.length ? /* @__PURE__ */ m("p", {
					"data-testid": "factory-start-others",
					children: s.noButtonFor(k(w))
				}) : null]
			}) : c.length && !C.length && !g && !T ? /* @__PURE__ */ m("p", {
				className: "ahk-note",
				"data-testid": "factory-detail-start",
				children: r.now.startHint
			}) : null
		]
	});
}
function ro({ words: e }) {
	return /* @__PURE__ */ h("p", { children: [
		e.approval.notApproved,
		" ",
		/* @__PURE__ */ m("a", {
			className: "ahk-f-link",
			href: la,
			children: e.approval.appPage
		})
	] });
}
function io({ box: { run: e, question: t, says: r, http: i, button: a }, place: o, target: s, dead: l, words: u, onAllow: d }) {
	let f = u.approval, g = c(), _ = [
		["question", t.text],
		["input", t.input],
		["purpose", t.purpose]
	].filter(([e, t]) => e === "question" || t).map(([e, t]) => ({
		name: e,
		...ce(t)
	})), v = _.reduce((e, t) => e + t.hidden, 0), y = r === "already" || r === "notFound" || r === "forbidden" || r === "notApproved" || r === "unknown";
	return /* @__PURE__ */ h("div", {
		className: "ahk-f-approve",
		role: "group",
		"aria-labelledby": g,
		"data-testid": `factory-start-${e.id}`,
		children: [
			/* @__PURE__ */ m("h3", {
				id: g,
				children: f.heading(o)
			}),
			/* @__PURE__ */ h("dl", {
				className: "ahk-f-facts",
				children: [
					/* @__PURE__ */ m("dt", { children: u.detail.runRole }),
					/* @__PURE__ */ m("dd", {
						className: "ahk-mono",
						children: e.role
					}),
					/* @__PURE__ */ m("dt", { children: u.detail.runStage }),
					/* @__PURE__ */ h("dd", { children: [q(u.stage, e.stage), e.attempt > 1 ? ` (${u.detail.runAttempt(e.attempt)})` : ""] }),
					e.unit_id ? /* @__PURE__ */ h(p, { children: [/* @__PURE__ */ m("dt", { children: u.detail.eventUnit }), /* @__PURE__ */ m("dd", {
						className: "ahk-mono",
						children: e.unit_id
					})] }) : null
				]
			}),
			v ? /* @__PURE__ */ m("p", {
				className: "ahk-warn",
				"data-testid": `factory-start-hidden-${e.id}`,
				children: u.hidden.count(v)
			}) : null,
			_.map(({ name: t, value: n }) => /* @__PURE__ */ h("div", { children: [/* @__PURE__ */ m("p", {
				className: "ahk-f-ask",
				children: f[t]
			}), /* @__PURE__ */ m("pre", {
				className: "ahk-pre ahk-f-text",
				role: "region",
				"aria-label": `${f[t]}: ${s}`,
				tabIndex: 0,
				"data-testid": `factory-start-${t}-${e.id}`,
				children: /* @__PURE__ */ m("bdi", {
					dir: "ltr",
					children: n
				})
			})] }, t)),
			/* @__PURE__ */ m("p", {
				className: "ahk-note",
				children: f.cut
			}),
			a ? /* @__PURE__ */ m("p", { children: f.final }) : null,
			a && l ? /* @__PURE__ */ m("p", {
				className: "ahk-warn",
				"data-testid": `factory-start-dead-${e.id}`,
				children: f.deadBefore
			}) : null,
			/* @__PURE__ */ m("div", {
				role: "status",
				tabIndex: -1,
				className: "ahk-f-says",
				"data-says": r && !y || void 0,
				"data-testid": `factory-start-says-${e.id}`,
				children: r && !y ? /* @__PURE__ */ m("p", {
					className: "ahk-notice",
					"data-tone": r === "allowed" ? "ok" : void 0,
					children: r === "allowed" && l ? f.allowedDead : f[r]
				}) : null
			}),
			y ? /* @__PURE__ */ m("div", {
				role: "alert",
				tabIndex: -1,
				className: "ahk-notice ahk-f-says",
				"data-tone": "error",
				"data-says": r,
				"data-testid": `factory-start-failed-${e.id}`,
				children: r === "notApproved" ? /* @__PURE__ */ m(ro, { words: u }) : /* @__PURE__ */ h("p", { children: [f[r], r === "unknown" && i ? f.http(i) : ""] })
			}, r) : null,
			a ? /* @__PURE__ */ m("div", {
				className: "ahk-foot",
				children: /* @__PURE__ */ m(n, {
					primary: !0,
					busy: a === "sending",
					"aria-label": `${a === "sending" ? f.sending : f.allow}: ${s}`,
					onClick: d,
					"data-testid": `factory-start-allow-${e.id}`,
					children: a === "sending" ? f.sending : f.allow
				}, t.instance)
			}) : null
		]
	});
}
// src/factory/FactoryDetail.tsx
var ao = "ended with its outputs in form", oo = 2;
function so(e) {
	if (/not_ready|failed|timed_out|blocked|cancelled|cost_ceiling|not_possible|unavailable|pr_closed|ci_red|input_changed/.test(e)) return "warn";
	if (/ready|passed|merged|approved|done|green|resumed/.test(e)) return "ok";
}
var co = ({ units: e, plan_units: t }) => e?.length ? e.map((e) => e.spec) : t ?? [], lo = {
	review_not_ready_twice: ["review"],
	plan_not_ready_twice: ["plan_check_product", "plan_check_architecture"],
	verify_failed_repeatedly: ["verify", "security"]
};
function uo({ attention: e, runs: t }) {
	return (e && Object.hasOwn(lo, e.reason) ? lo[e.reason] : []).flatMap((n) => t.filter((t) => t.stage === n && t.unit_id === e.unit_id && t.outputs?.length).at(-1)?.outputs ?? []);
}
var es = (e) => /^[\w@%+=:,./-]+$/.test(e) ? e : `'${e.replaceAll("'", "'\\''")}'`;
function ts(e, t) {
	return e === "person:page" ? t.detail.who.page : e.startsWith("person:") ? t.detail.who.person(e.slice(7)) : e.startsWith("role:") ? t.detail.who.role(e.slice(5)) : e === "factory" || e === "github" || e === "clock" ? t.detail.who[e] : e;
}
function ns({ client: e, approvals: t = null, words: r, base: i, id: o, shown: c, onBack: l, onStatus: u }) {
	let [g, _] = f(null), [v, y] = f(null), [b, x] = f(0), [S, C] = f(null), [w, T] = f(!1), [E, D] = f(null), [O, k] = f(null), A = d(null), j = d(null), [M, P] = f(!1), F = dr(), I = async () => {
		let t = F();
		try {
			let [n, r] = await Promise.all([e.detail(o), e.actions().catch(() => null)]);
			if (!t() || n.request.id !== o) return;
			let i = {
				...sr(n),
				hidden: ce(co(n.request)).hidden
			};
			i.outcomes ??= [];
			let { state: a, plan_hash: s } = i.request;
			a === "awaiting_approval" && (j.current && j.current !== s && P(!0), j.current = s);
			let c = r?.pending.find((e) => e.request_id === o);
			c && C((e) => !e || e.outcome !== void 0 && e.action.id !== c.id ? { action: c } : e), r?.pending.some((e) => e.request_id === o && e.kind === A.current) && k(null), _(i), y(null), x(0);
		} catch (e) {
			if (!t()) return;
			y(e ?? /* @__PURE__ */ Error("unknown")), x((e) => e + 1);
		}
	};
	Q(c, I, [e, o]);
	let L = g?.request.state === "awaiting_approval", R = ni(e, c && (L || !!g?.request.edited_after_approval)), z = ei(e, c), [B, ee] = f({
		plan: !1,
		input: !1
	}), V = sa(e, o, "plan", g?.request.plan_hash ?? null, c && (L || B.plan)), te = sa(e, o, "input", (g?.request.frozen ?? g?.request.input)?.hash ?? null, c && (L || B.input)), H = d(null), re = d(null), ie = d(null);
	s(() => {
		w ? re.current?.focus() : ie.current?.focus();
	}, [w]);
	let ae = async (e, t) => {
		D(e), A.current = e, k(null), T(!1), P(!1);
		try {
			C({ action: (await t()).action });
		} catch (e) {
			k(e ?? /* @__PURE__ */ Error("unknown"));
		} finally {
			D(null);
		}
	}, U = async (e) => {
		await I(), C((t) => t && {
			...t,
			outcome: e
		});
	};
	if (v && !g) return /* @__PURE__ */ h("div", {
		className: "ahk-card",
		"data-testid": "factory-detail",
		children: [/* @__PURE__ */ m("div", {
			className: "ahk-f-head",
			children: /* @__PURE__ */ m(n, {
				onClick: l,
				"data-testid": "factory-detail-back",
				children: r.back
			})
		}), /* @__PURE__ */ m("p", {
			className: "ahk-notice",
			"data-tone": "error",
			role: "alert",
			"data-testid": "factory-detail-error",
			children: Z(v, r, i)
		})]
	});
	if (!g) return /* @__PURE__ */ m("div", {
		className: "ahk-card",
		"data-testid": "factory-detail",
		children: /* @__PURE__ */ m("p", {
			className: "ahk-muted",
			children: r.detail.loading
		})
	});
	let { request: W, cost: G, current: oe, outcomes: se } = g, K = W.attention, le = K && Object.hasOwn(r.attention, K.reason) ? r.attention[K.reason] : r.attentionUnknown, de = W.units.find((e) => e.spec.id === K?.unit_id)?.pr, et = !S || S.outcome !== void 0, tt = S?.outcome?.code === "plan_files_changed", nt = tt && L && S.action.data.plan_hash === W.plan_hash, rt = E === "cancel" || S?.action.kind === "cancel" && S.outcome?.ok !== !1, it = g.folder_path || W.folder, at = g.folder_path ? uo(W) : [], ot = co(W), J = W.frozen ?? W.input, st = [
		[r.hidden.table, g.hidden],
		[r.text.plan.heading, V.hidden],
		[r.text.input.heading, te.hidden]
	].filter(([, e]) => e > 0), ct = st.reduce((e, [, t]) => e + t, 0), lt = (e) => [
		[r.detail.counts.ci_red, e.ci_red_count],
		[r.detail.counts.not_ready, e.not_ready_count],
		[r.detail.counts.verify_failed, e.verify_failed_count],
		[r.detail.counts.merge_failed, e.merge_failed_count],
		[r.detail.counts.stage_failures, e.stage_failures]
	].filter(([, e]) => e > 0), ut = Date.parse(g.now) / 1e3, dt = (e, t) => (t ?? ut) - e, nn = W.state === "needs_attention" ? W.attention?.since ?? W.state_since : W.state_since, rn = (e) => e.state === "failed" ? e.finished_at ?? e.state_since : e.state_since, on = (e, t) => typeof t == "number" && Number.isFinite(ut) ? r.detail.inState(e, r.time.duration(Math.max(0, ut - t))) : "", tr = W.units.filter((e) => e.state === "merged");
	return /* @__PURE__ */ h("div", {
		className: "ahk-f-stack",
		"data-testid": "factory-detail",
		children: [
			/* @__PURE__ */ h("div", {
				className: "ahk-card",
				children: [
					et ? /* @__PURE__ */ m(ri, {
						status: z,
						words: r,
						onStatus: u
					}) : null,
					/* @__PURE__ */ h("div", {
						className: "ahk-f-head ahk-f-headline",
						children: [
							/* @__PURE__ */ m(n, {
								onClick: l,
								"data-testid": "factory-detail-back",
								children: r.back
							}),
							/* @__PURE__ */ h("div", {
								className: "ahk-grow",
								children: [/* @__PURE__ */ m("h2", {
									className: "ahk-f-title",
									title: W.title,
									"data-testid": "factory-detail-title",
									children: W.title
								}), /* @__PURE__ */ h("p", {
									className: "ahk-f-sub",
									"data-testid": "factory-detail-source",
									children: [
										W.source.kind === "issue" && W.source.issue_number !== null ? /* @__PURE__ */ h(X, {
											href: W.source.url,
											words: r,
											children: [
												W.source.repo,
												" ",
												r.list.issue(W.source.issue_number)
											]
										}) : /* @__PURE__ */ h(p, { children: [
											r.list.page,
											" · ",
											W.source.repo
										] }),
										" ",
										"· ",
										/* @__PURE__ */ m("span", {
											className: "ahk-mono",
											children: W.id
										})
									]
								})]
							}),
							/* @__PURE__ */ m(tn, {
								name: W.state,
								table: r.requestState,
								tone: en(W.state),
								testId: "factory-detail-state"
							})
						]
					}),
					/* @__PURE__ */ m(an, {
						request: W,
						words: r,
						size: "large",
						showNames: !0,
						testId: "factory-detail-steps"
					}),
					W.state === "done" ? /* @__PURE__ */ h("p", {
						"data-testid": "factory-detail-summary",
						children: [
							tr.length ? r.detail.donePulls(tr.length) : "",
							cn(G, i) === i.spend.noAmount ? "" : ` ${r.detail.doneCost(cn(G, i))}`,
							typeof W.state_since == "number" ? ` ${r.detail.doneTook(r.time.duration(Math.max(0, W.state_since - W.created_at)))}` : "",
							tr.map(({ spec: e, pr: t }) => t ? /* @__PURE__ */ h(a, { children: [" · ", /* @__PURE__ */ m(X, {
								href: t.url,
								words: r,
								testId: `factory-summary-pr-${e.id}`,
								children: r.list.pr(t.number)
							})] }, e.id) : null)
						]
					}) : /* @__PURE__ */ h(p, { children: [W.state === "cancelled" ? null : /* @__PURE__ */ h("p", {
						className: "ahk-muted",
						"data-testid": "factory-detail-now",
						children: [
							r.list.now,
							": ",
							cr(W, oe, r, g.now, z)
						]
					}), on("", nn) ? /* @__PURE__ */ m("p", {
						className: "ahk-muted",
						"data-testid": "factory-detail-since",
						children: on(q(r.requestState, W.state), nn)
					}) : null] }),
					/* @__PURE__ */ m(no, {
						approvals: t,
						request: W,
						status: z,
						words: r,
						base: i,
						shown: c,
						cancelling: rt
					}),
					K ? /* @__PURE__ */ h("div", {
						className: "ahk-f-attention",
						role: "alert",
						"data-testid": "factory-detail-attention",
						"data-reason": K.reason,
						children: [
							/* @__PURE__ */ h("h3", { children: [
								r.detail.attentionHeading,
								": ",
								le.what
							] }),
							le === r.attentionUnknown ? /* @__PURE__ */ m("p", {
								className: "ahk-mono",
								children: K.reason
							}) : null,
							/* @__PURE__ */ h("p", {
								className: "ahk-f-sub",
								children: [
									r.detail.attentionSince(Y(K.since, i)),
									K.unit_id ? ` · ${r.detail.attentionUnit(K.unit_id)}` : "",
									" · ",
									r.detail.attentionResumeTo(q(r.requestState, K.resume_to))
								]
							}),
							ur(K) ? /* @__PURE__ */ h("p", {
								"data-testid": "factory-detail-why",
								children: [
									/* @__PURE__ */ h("strong", { children: [r.detail.attentionDetail, ":"] }),
									" ",
									/* @__PURE__ */ m(lr, {
										text: K.detail,
										words: r
									})
								]
							}) : null,
							/* @__PURE__ */ h("p", {
								"data-testid": "factory-detail-before",
								children: [
									/* @__PURE__ */ h("strong", { children: [r.detail.attentionBefore, ":"] }),
									" ",
									W.source.kind === "page" && le.beforeFromPage || le.before
								]
							}),
							le.readme ? /* @__PURE__ */ m("p", { children: /* @__PURE__ */ m(X, {
								href: ue,
								words: r,
								testId: "factory-detail-readme",
								children: le.readme
							}) }) : null,
							at.length ? /* @__PURE__ */ h("div", {
								"data-testid": "factory-detail-files",
								children: [/* @__PURE__ */ h("strong", { children: [r.detail.attentionFiles, ":"] }), at.map((e) => /* @__PURE__ */ m("div", {
									className: "ahk-mono",
									children: es(`${it}/${e}`)
								}, e))]
							}) : null,
							de ? /* @__PURE__ */ h("p", { children: [
								/* @__PURE__ */ h("strong", { children: [r.detail.attentionPr, ":"] }),
								" ",
								/* @__PURE__ */ m(X, {
									href: de.url,
									words: r,
									testId: "factory-detail-attention-pr",
									children: r.list.pr(de.number)
								})
							] }) : null,
							et ? /* @__PURE__ */ h("div", {
								className: "ahk-foot",
								children: [K.actions.includes("resume") ? /* @__PURE__ */ m(n, {
									primary: !0,
									busy: E === "resume",
									onClick: () => void ae("resume", () => e.resume(o)),
									"data-testid": "factory-detail-resume",
									children: E === "resume" ? r.detail.working : r.detail.resume
								}) : null, K.actions.includes("cancel") ? ir() : null]
							}) : null
						]
					}) : null,
					L ? /* @__PURE__ */ h(p, { children: [
						/* @__PURE__ */ h("div", {
							className: "ahk-f-head ahk-f-planhead",
							children: [/* @__PURE__ */ m("h2", {
								className: "ahk-grow",
								"data-testid": "factory-detail-plan-heading",
								children: r.detail.plan
							}), /* @__PURE__ */ m(n, {
								onClick: () => H.current?.focus(),
								"data-testid": "factory-detail-to-approval",
								children: r.detail.toApproval
							})]
						}),
						rr(),
						/* @__PURE__ */ m("h3", { children: r.text.plan.heading }),
						/* @__PURE__ */ m(ca, {
							of: "plan",
							read: V,
							words: r,
							base: i
						}),
						J ? nr("input", te) : null,
						/* @__PURE__ */ h("div", {
							ref: H,
							tabIndex: -1,
							className: "ahk-f-approve",
							role: "region",
							"aria-label": r.requestState.awaiting_approval,
							"data-testid": "factory-detail-approve-box",
							children: [
								/* @__PURE__ */ m("h3", { children: r.requestState.awaiting_approval }),
								M && S?.outcome?.code !== "plan_changed" ? /* @__PURE__ */ m("p", {
									className: "ahk-warn",
									role: "alert",
									"data-testid": "factory-detail-plan-changed",
									children: r.detail.planChanged
								}) : null,
								/* @__PURE__ */ m("p", { children: r.detail.approveNote(ot.length) }),
								ct > 0 ? /* @__PURE__ */ m("p", {
									className: "ahk-warn",
									role: "alert",
									"data-testid": "factory-detail-hidden",
									children: r.hidden.found(ct, st.map(([e, t]) => `${e} ${t}`).join(r.hidden.and))
								}) : null,
								J && te.state !== "recorded" && te.state !== "reading" ? /* @__PURE__ */ m("p", {
									className: "ahk-warn",
									"data-testid": "factory-detail-input-unread",
									children: r.hidden.inputUnread
								}) : null,
								R === void 0 ? null : /* @__PURE__ */ m("p", { children: R === null ? r.detail.approveCeilingUnread : r.detail.approveCeiling(N(R.cost_ceiling_usd, i)) }),
								/* @__PURE__ */ m(oi, {
									status: z,
									words: r,
									where: "approve"
								}),
								b >= oo ? /* @__PURE__ */ m("p", {
									className: "ahk-warn",
									"data-testid": "factory-detail-plan-unread",
									children: r.detail.planUnread
								}) : V.hash === null ? /* @__PURE__ */ m("p", {
									className: "ahk-warn",
									"data-testid": "factory-detail-text-first",
									children: r.detail.textFirst
								}) : null,
								et ? /* @__PURE__ */ h("div", {
									className: "ahk-foot",
									children: [V.hash !== null && b < oo && !nt ? /* @__PURE__ */ m(n, {
										primary: !0,
										busy: E === "approve",
										onClick: () => void ae("approve", () => e.approve(o, V.hash)),
										"aria-describedby": ai(z, "approve"),
										"data-testid": "factory-detail-approve",
										children: E === "approve" ? r.detail.approving : r.detail.approvePlan
									}, V.hash) : null, ir()]
								}) : null
							]
						})
					] }) : null,
					W.edited_after_approval ? /* @__PURE__ */ m("p", {
						className: "ahk-notice",
						"data-tone": "error",
						role: "status",
						"data-testid": "factory-detail-edited",
						children: r.detail.editedAfterApproval(R?.labels?.trigger || null)
					}) : null,
					!K && !L && W.state !== "done" && W.state !== "cancelled" && et ? /* @__PURE__ */ m("div", {
						className: "ahk-foot",
						children: ir()
					}) : null,
					w ? /* @__PURE__ */ h("div", {
						ref: re,
						tabIndex: -1,
						className: "ahk-notice",
						"data-tone": "error",
						role: "alertdialog",
						"aria-label": r.detail.cancel,
						"data-testid": "factory-detail-cancel-ask",
						children: [/* @__PURE__ */ m("p", { children: r.detail.cancelConfirm }), /* @__PURE__ */ h("div", {
							className: "ahk-foot",
							children: [/* @__PURE__ */ m(n, {
								danger: !0,
								busy: E === "cancel",
								onClick: () => void ae("cancel", () => e.cancel(o)),
								"data-testid": "factory-detail-cancel-yes",
								children: r.detail.cancelYes
							}), /* @__PURE__ */ m(n, {
								onClick: () => T(!1),
								"data-testid": "factory-detail-cancel-no",
								children: r.detail.cancelNo
							})]
						})]
					}) : null,
					O ? /* @__PURE__ */ m("p", {
						className: "ahk-notice",
						"data-tone": "error",
						role: "alert",
						"data-testid": "factory-detail-press-error",
						children: Z(O, r, i)
					}) : null,
					S && (!tt || nt) ? /* @__PURE__ */ m(si, {
						client: e,
						action: S.action,
						words: r,
						base: i,
						shown: c,
						onStatus: u,
						onSettled: (e) => void U(e)
					}, S.action.id) : null,
					v ? /* @__PURE__ */ m("p", {
						className: "ahk-notice",
						"data-tone": "error",
						role: "alert",
						"data-testid": "factory-detail-error",
						children: Z(v, r, i)
					}) : null
				]
			}),
			/* @__PURE__ */ h("div", {
				className: "ahk-f-two",
				children: [/* @__PURE__ */ h("div", {
					className: "ahk-card",
					children: [
						/* @__PURE__ */ m("h2", { children: r.cost.heading }),
						/* @__PURE__ */ m("p", {
							className: "ahk-f-big",
							"data-testid": "factory-detail-cost",
							children: cn(G, i)
						}),
						/* @__PURE__ */ m("p", {
							className: "ahk-note",
							children: [r.cost.turns(G.turns), r.cost.runs(G.runs_counted)].join(" · ")
						}),
						ln(W, G, r).map((e) => /* @__PURE__ */ m("p", {
							className: "ahk-note",
							"data-testid": "factory-detail-cost-note",
							children: e
						}, e)),
						G.estimated > 0 ? /* @__PURE__ */ m("p", {
							className: "ahk-note",
							children: i.spend.estimatedNote(N(G.estimated, i))
						}) : null,
						/* @__PURE__ */ m("p", {
							className: "ahk-note",
							children: r.cost.ceilingNote
						})
					]
				}), /* @__PURE__ */ h("div", {
					className: "ahk-card",
					children: [
						/* @__PURE__ */ m("h2", { children: r.detail.approval }),
						W.approval ? /* @__PURE__ */ m("p", {
							"data-testid": "factory-detail-approval",
							children: r.detail.approvedBy(W.approval.by, q(r.via, W.approval.via), Y(W.approval.at, i))
						}) : /* @__PURE__ */ m("p", {
							className: "ahk-muted",
							"data-testid": "factory-detail-approval",
							children: r.detail.approvalNone
						}),
						/* @__PURE__ */ m("h3", { children: W.frozen ? r.detail.frozen : r.detail.input }),
						J ? /* @__PURE__ */ h("dl", {
							className: "ahk-f-facts",
							"data-testid": "factory-detail-input",
							children: [
								/* @__PURE__ */ m("dt", { children: r.detail.folder }),
								/* @__PURE__ */ h("dd", {
									className: "ahk-mono",
									children: [
										it,
										"/",
										J.body_path
									]
								}),
								/* @__PURE__ */ m("dt", { children: r.detail.hash }),
								/* @__PURE__ */ m("dd", {
									className: "ahk-mono",
									title: J.hash,
									children: un(J.hash)
								}),
								/* @__PURE__ */ m("dt", { children: r.detail.input }),
								/* @__PURE__ */ m("dd", { children: r.detail.inputTaken(Y(J.taken_at, i)) })
							]
						}) : /* @__PURE__ */ m("p", {
							className: "ahk-muted",
							"data-testid": "factory-detail-input",
							children: r.detail.inputNone
						}),
						J && !L ? nr("input", te) : null
					]
				})]
			}),
			L ? null : /* @__PURE__ */ h("div", {
				className: "ahk-card",
				children: [
					/* @__PURE__ */ m("h2", { children: r.detail.plan }),
					rr(),
					W.plan_hash ? nr("plan", V) : null
				]
			}),
			/* @__PURE__ */ h("div", {
				className: "ahk-card",
				children: [/* @__PURE__ */ m("h2", { children: r.detail.units }), W.units.length ? W.units.map((e) => {
					var t;
					return /* @__PURE__ */ h("div", {
						className: "ahk-kitrow ahk-f-unitrow",
						"data-testid": `factory-unit-${e.spec.id}`,
						children: [
							/* @__PURE__ */ m("span", {
								className: "ahk-mono",
								children: e.spec.id
							}),
							/* @__PURE__ */ h("div", { children: [
								/* @__PURE__ */ h("div", {
									className: "ahk-f-head",
									style: { marginBottom: 6 },
									children: [/* @__PURE__ */ m("strong", { children: e.spec.title }), /* @__PURE__ */ m(tn, {
										name: e.state,
										table: r.unitState,
										tone: (t = e.state, ne.includes(t) ? t === "failed" ? "warn" : t === "merged" ? "ok" : t === "queued" ? "muted" : "plain" : "unknown"),
										testId: `factory-unit-state-${e.spec.id}`
									})]
								}),
								/* @__PURE__ */ m(sn, {
									unit: e,
									request: W,
									words: r,
									size: "large",
									showNames: !0,
									testId: `factory-unit-steps-${e.spec.id}`
								}),
								/* @__PURE__ */ h("p", {
									className: "ahk-f-sub",
									"data-testid": `factory-unit-pr-${e.spec.id}`,
									children: [
										e.pr ? /* @__PURE__ */ h(p, { children: [
											/* @__PURE__ */ m(X, {
												href: e.pr.url,
												words: r,
												testId: `factory-unit-pr-link-${e.spec.id}`,
												children: r.list.pr(e.pr.number)
											}),
											e.pr.draft ? ` · ${r.detail.draft}` : "",
											e.pr.merged_sha ? ` · ${r.detail.mergedAs(un(e.pr.merged_sha))}` : ` · ${un(e.pr.head)}`
										] }) : r.detail.unitNoPr,
										" · ",
										r.detail.branch,
										" ",
										/* @__PURE__ */ m("span", {
											className: "ahk-mono",
											children: e.branch
										})
									]
								}),
								lt(e).length ? /* @__PURE__ */ m("p", {
									className: "ahk-warn",
									"data-testid": `factory-unit-counts-${e.spec.id}`,
									children: lt(e).map(([e, t]) => `${e} ${t}`).join(" · ")
								}) : null
							] }),
							/* @__PURE__ */ h("span", {
								className: "ahk-f-sub ahk-nowrap ahk-f-since",
								"data-testid": `factory-unit-since-${e.spec.id}`,
								children: [e.started_at ? Y(e.started_at, i) : r.time.notYet, on("", rn(e)) ? /* @__PURE__ */ h(p, { children: [/* @__PURE__ */ m("br", {}), on(q(r.unitState, e.state), rn(e))] }) : null]
							})
						]
					}, e.spec.id);
				}) : /* @__PURE__ */ m("p", {
					className: "ahk-muted",
					"data-testid": "factory-detail-units-none",
					children: r.detail.unitsNone
				})]
			}),
			/* @__PURE__ */ h("div", {
				className: "ahk-card",
				children: [
					/* @__PURE__ */ m("h2", { children: r.detail.runs }),
					/* @__PURE__ */ h("p", {
						className: "ahk-note",
						"data-testid": "factory-detail-runs-folder",
						children: [
							r.detail.folder,
							": ",
							/* @__PURE__ */ m("span", {
								className: "ahk-mono",
								children: it
							})
						]
					}),
					W.runs.length ? /* @__PURE__ */ m("div", {
						className: "ahk-scroll",
						role: "region",
						"aria-label": r.detail.runs,
						tabIndex: 0,
						children: /* @__PURE__ */ h("table", {
							className: "ahk-table",
							"data-testid": "factory-detail-runs",
							children: [/* @__PURE__ */ m("thead", { children: /* @__PURE__ */ h("tr", { children: [
								/* @__PURE__ */ m("th", {
									scope: "col",
									children: r.detail.eventUnit
								}),
								/* @__PURE__ */ m("th", {
									scope: "col",
									children: r.detail.runStage
								}),
								/* @__PURE__ */ m("th", {
									scope: "col",
									children: r.detail.runRole
								}),
								/* @__PURE__ */ m("th", {
									scope: "col",
									children: r.detail.runModel
								}),
								/* @__PURE__ */ m("th", {
									scope: "col",
									children: r.detail.runStatus
								}),
								/* @__PURE__ */ m("th", {
									scope: "col",
									children: r.detail.runStarted
								}),
								/* @__PURE__ */ m("th", {
									scope: "col",
									className: "ahk-num",
									children: r.detail.runTook
								}),
								/* @__PURE__ */ m("th", {
									scope: "col",
									children: r.detail.runOutputs
								}),
								/* @__PURE__ */ m("th", {
									scope: "col",
									children: r.detail.runNote
								})
							] }) }), /* @__PURE__ */ m("tbody", { children: W.runs.map((e) => /* @__PURE__ */ h("tr", {
								"data-testid": `factory-run-${e.id}`,
								children: [
									/* @__PURE__ */ m("td", {
										className: "ahk-mono",
										children: e.unit_id ?? r.now.nothing
									}),
									/* @__PURE__ */ h("td", {
										className: "ahk-nowrap",
										children: [q(r.stage, e.stage), e.attempt > 1 ? /* @__PURE__ */ h("span", {
											className: "ahk-note",
											children: [
												" (",
												r.detail.runAttempt(e.attempt),
												")"
											]
										}) : null]
									}),
									/* @__PURE__ */ m("td", {
										className: "ahk-mono ahk-f-cell-name",
										children: e.role
									}),
									/* @__PURE__ */ m("td", {
										className: "ahk-mono ahk-f-cell-name",
										children: e.model
									}),
									/* @__PURE__ */ m("td", {
										className: "ahk-nowrap",
										children: /* @__PURE__ */ m(tn, {
											name: e.status,
											table: r.runStatus,
											tone: er(e) ? "aim" : e.status === "finished" ? "ok" : [
												"failed",
												"timed_out",
												"blocked_on_approval",
												"lost"
											].includes(e.status) ? "warn" : "unknown"
										})
									}),
									/* @__PURE__ */ m("td", {
										className: "ahk-nowrap",
										children: Y(e.started_at, i)
									}),
									/* @__PURE__ */ m("td", {
										className: "ahk-num",
										children: e.ended_at === null && er(e) ? e.status === "starting" ? r.time.notYet : r.time.soFar(r.time.duration(Math.max(0, dt(e.started_at, null)))) : r.time.duration(Math.max(0, dt(e.started_at, e.ended_at)))
									}),
									/* @__PURE__ */ m("td", {
										className: "ahk-mono ahk-f-cell-files",
										children: /* @__PURE__ */ m(dn, {
											texts: e.outputs,
											by: ", "
										})
									}),
									/* @__PURE__ */ m("td", {
										className: "ahk-f-cell-text",
										children: e.note && e.note !== ao ? /* @__PURE__ */ m(lr, {
											text: e.note,
											words: r
										}) : null
									})
								]
							}, e.id)) })]
						})
					}) : /* @__PURE__ */ m("p", {
						className: "ahk-muted",
						"data-testid": "factory-detail-runs",
						children: r.detail.runsNone
					})
				]
			}),
			/* @__PURE__ */ h("div", {
				className: "ahk-f-two",
				children: [/* @__PURE__ */ h("div", {
					className: "ahk-card",
					children: [/* @__PURE__ */ m("h2", { children: r.detail.events }), W.events.length ? /* @__PURE__ */ m("ol", {
						className: "ahk-f-timeline",
						"data-testid": "factory-detail-events",
						children: [...W.events].reverse().map((e, t) => /* @__PURE__ */ h("li", {
							"data-tone": so(e.kind),
							children: [
								/* @__PURE__ */ m("span", {
									className: "ahk-f-sub",
									children: Y(e.at, i)
								}),
								" · ",
								/* @__PURE__ */ m("strong", { children: q(r.eventKind, e.kind) }),
								" · ",
								ts(e.who, r),
								e.unit_id ? /* @__PURE__ */ h(p, { children: [
									" ",
									"· ",
									/* @__PURE__ */ m("span", {
										className: "ahk-mono",
										children: e.unit_id
									})
								] }) : null
							]
						}, `${e.at}-${e.kind}-${t}`))
					}) : /* @__PURE__ */ m("p", {
						className: "ahk-muted",
						"data-testid": "factory-detail-events",
						children: r.detail.eventsNone
					})]
				}), /* @__PURE__ */ h("div", {
					className: "ahk-card",
					children: [/* @__PURE__ */ m("h2", { children: r.detail.outcomes }), se.length ? /* @__PURE__ */ m("ul", {
						className: "ahk-f-timeline",
						"data-testid": "factory-detail-outcomes",
						children: se.map((e) => /* @__PURE__ */ h("li", {
							"data-tone": e.ok ? "ok" : "warn",
							children: [
								/* @__PURE__ */ m("span", {
									className: "ahk-f-sub",
									children: Y(e.at, i)
								}),
								" · ",
								q(r.outcomes, e.code),
								" ",
								/* @__PURE__ */ m("span", {
									className: "ahk-mono",
									children: e.action_id
								})
							]
						}, e.action_id))
					}) : /* @__PURE__ */ m("p", {
						className: "ahk-muted",
						"data-testid": "factory-detail-outcomes",
						children: r.detail.outcomesNone
					})]
				})]
			})
		]
	});
	function nr(e, t) {
		return /* @__PURE__ */ h("details", {
			className: "ahk-f-whole",
			open: t.hidden > 0 || void 0,
			onToggle: ({ currentTarget: { open: t } }) => ee((n) => ({
				...n,
				[e]: t
			})),
			"data-testid": `factory-detail-whole-${e}`,
			children: [/* @__PURE__ */ h("summary", { children: [r.text[e].heading, t.hidden ? /* @__PURE__ */ h("span", {
				className: "ahk-warn",
				children: [" ", r.hidden.count(t.hidden)]
			}) : null] }), /* @__PURE__ */ m(ca, {
				of: e,
				read: t,
				words: r,
				base: i
			})]
		});
	}
	function rr() {
		return ot.length ? /* @__PURE__ */ h(p, { children: [/* @__PURE__ */ h("p", {
			className: "ahk-note",
			children: [
				r.detail.folder,
				": ",
				/* @__PURE__ */ m("span", {
					className: "ahk-mono",
					children: it
				})
			]
		}), /* @__PURE__ */ m("div", {
			className: "ahk-scroll",
			role: "region",
			"aria-label": r.detail.plan,
			tabIndex: 0,
			children: /* @__PURE__ */ h("table", {
				className: "ahk-table ahk-f-plan",
				"data-testid": "factory-detail-plan",
				children: [/* @__PURE__ */ m("thead", { children: /* @__PURE__ */ h("tr", { children: [
					/* @__PURE__ */ m("th", {
						scope: "col",
						children: r.detail.planId
					}),
					/* @__PURE__ */ m("th", {
						scope: "col",
						children: r.detail.planTitle
					}),
					/* @__PURE__ */ m("th", {
						scope: "col",
						children: r.detail.planKind
					}),
					/* @__PURE__ */ m("th", {
						scope: "col",
						children: r.detail.planDependsOn
					}),
					/* @__PURE__ */ m("th", {
						scope: "col",
						children: r.detail.planFiles
					}),
					/* @__PURE__ */ m("th", {
						scope: "col",
						children: r.detail.planDoneWhen
					})
				] }) }), /* @__PURE__ */ m("tbody", { children: ot.map((e) => /* @__PURE__ */ h("tr", {
					"data-testid": `factory-plan-${e.id}`,
					children: [
						/* @__PURE__ */ m("td", {
							className: "ahk-mono",
							"data-label": r.detail.planId,
							children: e.id
						}),
						/* @__PURE__ */ m("td", {
							className: "ahk-f-cell-text",
							"data-label": r.detail.planTitle,
							children: e.title
						}),
						/* @__PURE__ */ m("td", {
							className: "ahk-nowrap",
							"data-label": r.detail.planKind,
							children: q(r.unitKind, e.kind)
						}),
						/* @__PURE__ */ m("td", {
							className: "ahk-mono",
							"data-label": r.detail.planDependsOn,
							children: e.depends_on.length ? /* @__PURE__ */ m(dn, {
								texts: e.depends_on,
								by: ", "
							}) : r.now.nothing
						}),
						/* @__PURE__ */ m("td", {
							className: "ahk-mono ahk-f-cell-files",
							"data-label": r.detail.planFiles,
							children: /* @__PURE__ */ m(dn, {
								texts: e.files,
								by: ", "
							})
						}),
						/* @__PURE__ */ m("td", {
							className: "ahk-f-cell-text",
							"data-label": r.detail.planDoneWhen,
							children: /* @__PURE__ */ m(dn, {
								texts: e.done_when,
								by: "; "
							})
						})
					]
				}, e.id)) })]
			})
		})] }) : /* @__PURE__ */ m("p", {
			className: "ahk-muted",
			"data-testid": "factory-detail-plan",
			children: r.detail.planNone
		});
	}
	function ir() {
		return /* @__PURE__ */ m(n, {
			onClick: (e) => {
				ie.current = e.currentTarget, T(!0);
			},
			disabled: w,
			"data-testid": "factory-detail-cancel",
			children: r.detail.cancel
		});
	}
}
// src/factory/FactoryList.tsx
function rs(e, t = null) {
	let n = ({ request: e }) => e.state === "needs_attention" ? 0 : ar(e, t) ? 1 : 2;
	return [...e].sort((e, t) => n(e) - n(t) || t.request.updated_at - e.request.updated_at);
}
function is({ client: e, words: t, base: r, shown: i, onOpen: a, onCreate: o, onStatus: s }) {
	let [c, l] = f(null), [u, d] = f(null), [g, _] = f(""), [v, y] = f(!1), b = dr(), x = async () => {
		let t = b();
		y(!0);
		try {
			let n = await e.requests();
			if (!t()) return;
			l({
				...n,
				requests: (n.requests ?? []).map(sr)
			}), d(null);
		} catch (e) {
			t() && d(e ?? /* @__PURE__ */ Error("unknown"));
		} finally {
			y(!1);
		}
	};
	Q(i, x, [e]);
	let S = ei(e, i), C = ni(e, i && c?.requests.length === 0), w = c ? rs(c.requests, S) : [], T = Array.from(/* @__PURE__ */ new Set([...H, ...w.map((e) => e.request.state)])), E = g ? w.filter((e) => e.request.state === g) : w;
	return /* @__PURE__ */ h("div", {
		className: "ahk-card",
		"data-testid": "factory-list",
		children: [
			/* @__PURE__ */ h("div", {
				className: "ahk-f-head",
				children: [
					/* @__PURE__ */ h("div", {
						className: "ahk-grow",
						children: [/* @__PURE__ */ m("h2", { children: t.list.heading }), /* @__PURE__ */ m("p", {
							className: "ahk-note",
							children: t.list.intro
						})]
					}),
					/* @__PURE__ */ h("label", {
						className: "ahk-note",
						children: [
							t.list.filterState,
							" ",
							/* @__PURE__ */ h("select", {
								className: "ahk-select",
								value: g,
								onChange: (e) => _(e.target.value),
								"data-testid": "factory-filter-state",
								children: [/* @__PURE__ */ m("option", {
									value: "",
									children: t.list.all
								}), T.map((e) => /* @__PURE__ */ m("option", {
									value: e,
									children: q(t.requestState, e)
								}, e))]
							})
						]
					}),
					/* @__PURE__ */ m(n, {
						onClick: () => void x(),
						busy: v,
						"data-testid": "factory-list-reload",
						children: r.reload
					}),
					/* @__PURE__ */ m(n, {
						primary: !0,
						onClick: o,
						"data-testid": "factory-list-create",
						children: t.list.create
					})
				]
			}),
			/* @__PURE__ */ m(ri, {
				status: S,
				words: t,
				onStatus: s
			}),
			u ? /* @__PURE__ */ m("p", {
				className: "ahk-notice",
				"data-tone": "error",
				role: "alert",
				"data-testid": "factory-list-error",
				children: Z(u, t, r)
			}) : null,
			!c && !u ? /* @__PURE__ */ m("p", {
				className: "ahk-muted",
				children: r.loading
			}) : null,
			c && w.length === 0 ? /* @__PURE__ */ m("p", {
				className: "ahk-muted",
				"data-testid": "factory-list-empty",
				children: t.list.empty(C?.labels?.trigger || null)
			}) : null,
			c && w.length > 0 && E.length === 0 ? /* @__PURE__ */ m("p", {
				className: "ahk-muted",
				"data-testid": "factory-list-empty",
				children: t.list.emptyFiltered
			}) : null,
			E.length > 0 ? /* @__PURE__ */ m("div", {
				className: "ahk-scroll",
				role: "region",
				"aria-label": t.list.heading,
				tabIndex: 0,
				children: /* @__PURE__ */ h("table", {
					className: "ahk-table ahk-f-list",
					"data-testid": "factory-table",
					children: [/* @__PURE__ */ m("thead", { children: /* @__PURE__ */ h("tr", { children: [
						/* @__PURE__ */ m("th", {
							scope: "col",
							children: t.list.source
						}),
						/* @__PURE__ */ m("th", {
							scope: "col",
							children: t.list.title
						}),
						/* @__PURE__ */ m("th", {
							scope: "col",
							children: t.list.state
						}),
						/* @__PURE__ */ m("th", {
							scope: "col",
							children: t.list.now
						}),
						/* @__PURE__ */ m("th", {
							scope: "col",
							children: t.list.units
						}),
						/* @__PURE__ */ m("th", {
							scope: "col",
							className: "ahk-num",
							children: t.list.cost
						}),
						/* @__PURE__ */ m("th", {
							scope: "col",
							children: t.list.attention
						})
					] }) }), /* @__PURE__ */ m("tbody", { children: E.map(({ request: e, cost: n, current: i }, o) => {
						let s = e.attention, l = s && Object.hasOwn(t.attention, s.reason) ? t.attention[s.reason] : null, u = ir(e, S);
						return /* @__PURE__ */ h("tr", {
							className: "ahk-f-row",
							"data-attention": s ? "true" : void 0,
							"data-approval": e.state === "awaiting_approval" || u ? "true" : void 0,
							"data-testid": `factory-row-${e.id}`,
							children: [
								/* @__PURE__ */ m("td", {
									className: "ahk-nowrap",
									"data-testid": `factory-source-${e.id}`,
									children: e.source.kind === "issue" && e.source.issue_number !== null ? /* @__PURE__ */ m(X, {
										href: e.source.url,
										words: t,
										children: t.list.issue(e.source.issue_number)
									}) : /* @__PURE__ */ m("span", {
										className: "ahk-f-sub",
										children: t.list.page
									})
								}),
								/* @__PURE__ */ m("td", {
									className: "ahk-f-cell-text",
									children: /* @__PURE__ */ m("button", {
										type: "button",
										className: "ahk-rowbtn ahk-f-title",
										onClick: () => a(e.id),
										title: e.title,
										"aria-label": t.list.openTitle(e.title),
										"data-testid": `factory-open-${e.id}`,
										children: e.title
									})
								}),
								/* @__PURE__ */ h("td", {
									className: "ahk-nowrap",
									children: [/* @__PURE__ */ m(tn, {
										name: e.state,
										table: t.requestState,
										tone: en(e.state),
										testId: `factory-state-${e.id}`
									}), /* @__PURE__ */ m("div", {
										style: { marginTop: 6 },
										children: /* @__PURE__ */ m(an, {
											request: e,
											words: t,
											testId: `factory-steps-${e.id}`
										})
									})]
								}),
								/* @__PURE__ */ h("td", {
									className: "ahk-f-cell-now",
									"data-testid": `factory-now-${e.id}`,
									children: [cr(e, i, t, c?.now ?? "", S), u ? /* @__PURE__ */ m("div", {
										className: "ahk-f-ask",
										"data-testid": `factory-ask-${e.id}`,
										children: t.now.askingHint
									}) : null]
								}),
								/* @__PURE__ */ h("td", {
									"data-testid": `factory-units-${e.id}`,
									children: [e.units.length === 0 ? /* @__PURE__ */ m("span", {
										className: "ahk-f-sub",
										children: e.plan_units.length ? t.list.planned(e.plan_units.length) : t.list.noUnits
									}) : null, e.units.map((n) => /* @__PURE__ */ h("div", {
										className: "ahk-f-unit",
										title: `${n.spec.id}: ${q(t.unitState, n.state)}`,
										children: [
											/* @__PURE__ */ m("span", {
												className: "ahk-mono",
												children: n.spec.id
											}),
											/* @__PURE__ */ m(sn, {
												unit: n,
												request: e,
												words: t
											}),
											n.pr ? /* @__PURE__ */ m(X, {
												href: n.pr.url,
												words: t,
												testId: `factory-pr-${e.id}-${n.spec.id}`,
												children: t.list.pr(n.pr.number)
											}) : null,
											/* @__PURE__ */ m("span", {
												className: "ahk-f-sub",
												children: q(t.unitState, n.state)
											})
										]
									}, n.spec.id))]
								}),
								/* @__PURE__ */ h("td", {
									className: "ahk-num ahk-f-cell-cost",
									"data-testid": `factory-cost-${e.id}`,
									children: [cn(n, r), ln(e, n, t).map((e) => /* @__PURE__ */ m("div", {
										className: "ahk-note",
										children: e
									}, e))]
								}),
								/* @__PURE__ */ m("td", {
									className: "ahk-f-cell-text",
									"data-testid": `factory-attention-${e.id}`,
									children: s ? /* @__PURE__ */ h(p, { children: [
										/* @__PURE__ */ m("span", {
											className: "ahk-warn",
											children: l ? l.what : t.attentionUnknown.what
										}),
										l ? null : /* @__PURE__ */ m("div", {
											className: "ahk-mono",
											children: s.reason
										}),
										ur(s) ? /* @__PURE__ */ m("div", {
											className: "ahk-note",
											children: /* @__PURE__ */ m(lr, {
												text: s.detail,
												words: t
											})
										}) : null
									] }) : /* @__PURE__ */ m("span", {
										className: "ahk-f-sub",
										children: t.now.nothing
									})
								})
							]
						}, `${e.id}-${o}`);
					}) })]
				})
			}) : null,
			c ? /* @__PURE__ */ h("p", {
				className: "ahk-note",
				"data-testid": "factory-list-refreshed",
				children: [
					t.list.refreshed(F(c.now, r)),
					" · ",
					t.list.autoRefresh
				]
			}) : null
		]
	});
}
// src/factory/FactorySettings.tsx
var as = {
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
}, os = Object.keys(as), ss = re.filter((e) => Object.values(dt).includes(e)), cs = [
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
function ls(e) {
	return {
		default_branch: e.default_branch,
		merge_method: e.merge_method,
		labels: {
			trigger: e.labels.trigger,
			approve: e.labels.approve,
			stop: e.labels.stop,
			state_prefix: e.labels.state_prefix
		},
		numbers: Object.fromEntries(os.map((t) => [t, String(e[t])])),
		role_models: Object.fromEntries(ss.map((t) => [t, e.role_models[t] ?? ""]))
	};
}
function us(e, t) {
	let n = {};
	t.default_branch.trim() && t.default_branch.trim() !== e.default_branch && (n.default_branch = t.default_branch.trim()), t.merge_method !== e.merge_method && ie.includes(t.merge_method) && (n.merge_method = t.merge_method);
	let r = {
		trigger: t.labels.trigger.trim(),
		approve: t.labels.approve.trim(),
		stop: t.labels.stop.trim(),
		state_prefix: t.labels.state_prefix.trim()
	};
	cs.some(({ key: t }) => r[t] && r[t] !== e.labels[t]) && (n.labels = {
		...e.labels,
		...Object.fromEntries(Object.entries(r).filter(([, e]) => e))
	});
	for (let r of os) {
		let i = t.numbers[r].trim(), a = Number(i), [o, s] = as[r];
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
function ds({ client: e, words: t, base: r, shown: i = !0, onStatus: a }) {
	let [o, c] = f(null), [l, u] = f(null), [d, p] = f(null), [g, _] = f(null), [v, y] = f(!1), [b, x] = f(null), [S, C] = f(void 0), w = async () => {
		try {
			let [t, n] = await Promise.all([e.settings(), e.actions().catch(() => null)]), r = n?.pending.filter((e) => e.kind === "settings" && !n.settled.some((t) => t.action_id === e.id)).at(-1);
			r && (x(r), C(void 0)), c(t), u(ls(t)), p(null);
		} catch (e) {
			p(e ?? /* @__PURE__ */ Error("unknown"));
		}
	};
	s(() => {
		w();
	}, [e]);
	let T = async (t) => {
		if (t.preventDefault(), !o || !l) return;
		_(null), p(null);
		let { body: n, bad: r } = us(o, l);
		if (r) return _({ badNumber: r });
		if (!Object.keys(n).length) return _("nothingChanged");
		y(!0);
		try {
			let t = await e.saveSettings(n);
			x(t.action), C(void 0);
		} catch (e) {
			p(e ?? /* @__PURE__ */ Error("unknown"));
		} finally {
			y(!1);
		}
	}, E = (e) => {
		C(e), e?.ok && w();
	}, D = (e) => {
		let [n, r] = as[e];
		return e === "cost_ceiling_usd" ? t.settings.badAmount(t.settings[e], r) : t.settings.badNumber(t.settings[e], n, r);
	}, O = (e) => u((t) => t && e(t));
	return /* @__PURE__ */ h("div", {
		className: "ahk-card",
		"data-testid": "factory-settings",
		children: [
			/* @__PURE__ */ m("h2", { children: t.settings.heading }),
			/* @__PURE__ */ m("p", {
				className: "ahk-muted",
				children: t.settings.intro
			}),
			d ? /* @__PURE__ */ m("p", {
				className: "ahk-notice",
				"data-tone": "error",
				role: "alert",
				"data-testid": "factory-settings-error",
				children: Z(d, t, r)
			}) : null,
			!o && !d ? /* @__PURE__ */ m("p", {
				className: "ahk-muted",
				children: r.loading
			}) : null,
			b ? /* @__PURE__ */ m(si, {
				client: e,
				action: b,
				words: t,
				base: r,
				shown: i,
				onStatus: a,
				onSettled: E,
				children: S === void 0 ? null : /* @__PURE__ */ h("div", {
					className: "ahk-foot",
					children: [S?.ok ? /* @__PURE__ */ m("span", {
						"data-testid": "factory-settings-saved",
						children: t.settings.saved
					}) : null, /* @__PURE__ */ m(n, {
						onClick: () => x(null),
						"data-testid": "factory-settings-again",
						children: t.settings.heading
					})]
				})
			}, b.id) : null,
			o && l && !b ? /* @__PURE__ */ h("form", {
				onSubmit: (e) => void T(e),
				noValidate: !0,
				"data-testid": "factory-settings-form",
				children: [
					/* @__PURE__ */ h("div", {
						className: "ahk-f-form",
						children: [
							/* @__PURE__ */ h("div", {
								className: "ahk-field",
								children: [
									t.settings.repo,
									/* @__PURE__ */ m("span", {
										className: "ahk-mono",
										"data-testid": "factory-settings-repo",
										children: o.repo
									}),
									/* @__PURE__ */ m("span", {
										className: "ahk-note",
										children: o.repo ? t.settings.repoNote : t.settings.repoUnset
									})
								]
							}),
							/* @__PURE__ */ h("label", {
								className: "ahk-field",
								children: [t.settings.default_branch, /* @__PURE__ */ m("input", {
									type: "text",
									value: l.default_branch,
									onChange: (e) => O((t) => ({
										...t,
										default_branch: e.target.value
									})),
									"data-testid": "factory-settings-default_branch"
								})]
							}),
							/* @__PURE__ */ h("label", {
								className: "ahk-field",
								children: [t.settings.merge_method, /* @__PURE__ */ m("select", {
									value: l.merge_method,
									onChange: (e) => O((t) => ({
										...t,
										merge_method: e.target.value
									})),
									"data-testid": "factory-settings-merge_method",
									children: ie.map((e) => /* @__PURE__ */ m("option", {
										value: e,
										children: t.mergeMethod[e]
									}, e))
								})]
							})
						]
					}),
					/* @__PURE__ */ m("h3", { children: t.settings.labels }),
					/* @__PURE__ */ m("div", {
						className: "ahk-f-form",
						children: cs.map(({ key: e, word: n }) => /* @__PURE__ */ h("label", {
							className: "ahk-field",
							children: [t.settings[n], /* @__PURE__ */ m("input", {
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
					/* @__PURE__ */ m("h3", { children: t.settings.limits }),
					/* @__PURE__ */ m("div", {
						className: "ahk-f-form",
						children: os.map((e) => /* @__PURE__ */ h("label", {
							className: "ahk-field",
							children: [
								t.settings[e],
								/* @__PURE__ */ m("input", {
									type: "number",
									min: as[e][0],
									max: as[e][1],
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
								e === "cost_ceiling_usd" ? /* @__PURE__ */ m("span", {
									className: "ahk-note",
									children: t.cost.ceilingNote
								}) : null
							]
						}, e))
					}),
					/* @__PURE__ */ m("h3", { children: t.settings.roleModels }),
					/* @__PURE__ */ m("p", {
						className: "ahk-note",
						children: t.settings.roleModelsNote
					}),
					/* @__PURE__ */ m("div", {
						className: "ahk-f-form",
						children: ss.map((e) => /* @__PURE__ */ h("label", {
							className: "ahk-field",
							children: [/* @__PURE__ */ m("span", {
								className: "ahk-mono",
								children: e
							}), /* @__PURE__ */ m("input", {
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
					g ? /* @__PURE__ */ m("p", {
						className: "ahk-notice",
						"data-tone": "error",
						role: "alert",
						"data-testid": "factory-settings-told",
						children: g === "nothingChanged" ? t.settings.nothingChanged : D(g.badNumber)
					}) : null,
					/* @__PURE__ */ m("div", {
						className: "ahk-foot",
						children: /* @__PURE__ */ m(n, {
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
var ec = [
	"runs_waiting_for_start_approval",
	"gateway_unreachable",
	"default_branch_mismatch",
	"inbox_unreadable",
	"timed_out_run_still_alive",
	"github_unreachable",
	"request_step_failed"
], tc = [
	"kiro_crew_busy",
	"github_writes_waiting",
	"token_is_owner_login",
	"default_branch_unprotected"
], nc = (e) => tc.includes(e) ? ec.length + 1 + tc.indexOf(e) : ec.includes(e) ? ec.indexOf(e) : ec.length;
function rc({ client: e, words: t, base: r, shown: i }) {
	var a;
	let [o, s] = f(null), [c, l] = f(null), [u, d] = f(null), [g, _] = f(!1), v = dr(), y = async () => {
		let t = v();
		_(!0);
		try {
			let n = await e.status();
			if (!t()) return;
			s({
				...n,
				warnings: n.warnings ?? []
			}), d(null);
		} catch (e) {
			t() && d(e ?? /* @__PURE__ */ Error("unknown"));
		} finally {
			_(!1);
		}
		let n = await e.settings().catch(() => null);
		t() && l(n);
	};
	Q(i, y, [e]);
	let b = (a = c?.repo, `cd ${K}/backend && python3 -m factory.resident --data ${K}/data --repo ${a && nt(a) ? a : tt}`), x = !!o && !o.alive && o.last_tick === null, S = [...o?.warnings ?? []].sort((e, t) => nc(e) - nc(t)), C = o && !o.alive && !x ? S.filter((e) => e !== "inbox_unreadable") : [], w = S.filter((e) => !C.includes(e)), [T, E] = ce([c?.default_branch, o?.github_default_branch]).value, D = (e, n) => /* @__PURE__ */ m("ul", {
		className: "ahk-f-points",
		"data-testid": n,
		children: e.map((e) => /* @__PURE__ */ h("li", {
			className: tc.includes(e) ? void 0 : "ahk-warn",
			children: [Object.hasOwn(t.warnings, e) ? t.warnings[e] : /* @__PURE__ */ m("span", {
				className: "ahk-mono",
				children: e
			}), e === "default_branch_mismatch" && T && E && T !== E ? /* @__PURE__ */ h("div", {
				"data-testid": "factory-status-branches",
				children: [
					t.status.branchOurs,
					" ",
					/* @__PURE__ */ m("bdi", {
						className: "ahk-mono",
						children: T
					}),
					" · ",
					t.status.branchTheirs,
					" ",
					/* @__PURE__ */ m("bdi", {
						className: "ahk-mono",
						children: E
					})
				]
			}) : null]
		}, e))
	}), O = (e, n, r) => e === null ? t.status.unknown : e ? n : r, k = or(o);
	return /* @__PURE__ */ h("div", {
		className: "ahk-card",
		"data-testid": "factory-status",
		children: [
			/* @__PURE__ */ h("div", {
				className: "ahk-f-head",
				children: [/* @__PURE__ */ h("div", {
					className: "ahk-grow",
					children: [/* @__PURE__ */ m("h2", { children: t.status.heading }), /* @__PURE__ */ m("p", {
						className: "ahk-note",
						children: t.status.intro
					})]
				}), /* @__PURE__ */ m(n, {
					onClick: () => void y(),
					busy: g,
					"data-testid": "factory-status-reload",
					children: r.reload
				})]
			}),
			u ? /* @__PURE__ */ m("p", {
				className: "ahk-notice",
				"data-tone": "error",
				role: "alert",
				"data-testid": "factory-status-error",
				children: Z(u, t, r)
			}) : null,
			!o && !u ? /* @__PURE__ */ m("p", {
				className: "ahk-muted",
				children: r.loading
			}) : null,
			o ? /* @__PURE__ */ h(p, { children: [
				/* @__PURE__ */ m("p", {
					className: "ahk-f-big",
					"data-tone": o.alive ? "ok" : "warn",
					"data-testid": "factory-status-alive",
					children: o.alive ? t.status.alive : t.status.dead
				}),
				o.alive ? null : /* @__PURE__ */ m("div", {
					className: "ahk-notice",
					"data-tone": "error",
					role: "alert",
					"data-testid": "factory-status-dead",
					children: /* @__PURE__ */ m("p", { children: x ? t.status.neverNote : t.status.deadNote })
				}),
				o.alive ? null : /* @__PURE__ */ h("details", {
					className: "ahk-f-before",
					open: x || void 0,
					"data-testid": "factory-status-before",
					children: [
						/* @__PURE__ */ m("summary", { children: t.status.before.heading }),
						/* @__PURE__ */ m("p", { children: t.status.before.what }),
						/* @__PURE__ */ m("h3", { children: t.status.before.needsLabel }),
						/* @__PURE__ */ m("ul", {
							className: "ahk-f-points",
							children: t.status.before.needs.map((e) => /* @__PURE__ */ m("li", { children: e }, e))
						}),
						/* @__PURE__ */ m("h3", { children: t.status.before.careLabel }),
						/* @__PURE__ */ m("ul", {
							className: "ahk-f-points",
							children: t.status.before.care.map((e) => /* @__PURE__ */ m("li", { children: e }, e))
						}),
						/* @__PURE__ */ m("p", { children: /* @__PURE__ */ m(X, {
							href: le,
							words: t,
							children: t.status.before.readme
						}) })
					]
				}),
				/* @__PURE__ */ m("h3", { children: t.status.startCommand }),
				/* @__PURE__ */ m("pre", {
					className: "ahk-pre",
					"data-testid": "factory-status-command",
					children: b
				}),
				/* @__PURE__ */ m("p", {
					className: "ahk-note",
					"data-testid": "factory-status-command-python",
					children: t.status.startPython
				}),
				b.endsWith("owner/name") ? /* @__PURE__ */ m("p", {
					className: "ahk-note",
					"data-testid": "factory-status-command-repo",
					children: t.status.startRepo
				}) : null,
				/* @__PURE__ */ m("p", {
					className: "ahk-note",
					children: t.status.startNote
				}),
				/* @__PURE__ */ m("h3", { children: t.status.stop }),
				/* @__PURE__ */ h("p", {
					"data-testid": "factory-status-stop",
					children: [
						t.status.stopNote,
						" ",
						/* @__PURE__ */ m(X, {
							href: de,
							words: t,
							children: t.status.stopReadme
						})
					]
				}),
				/* @__PURE__ */ h("dl", {
					className: "ahk-f-facts",
					"data-testid": "factory-status-facts",
					children: [
						/* @__PURE__ */ m("dt", { children: t.status.pid }),
						/* @__PURE__ */ m("dd", {
							className: "ahk-mono",
							children: o.pid ?? t.now.nothing
						}),
						/* @__PURE__ */ m("dt", { children: t.status.version }),
						/* @__PURE__ */ m("dd", {
							className: "ahk-mono",
							children: o.version || t.now.nothing
						}),
						/* @__PURE__ */ m("dt", { children: t.status.lastTick }),
						/* @__PURE__ */ m("dd", {
							"data-testid": "factory-status-tick",
							children: Y(o.last_tick, r)
						}),
						/* @__PURE__ */ m("dt", { children: t.status.gateway }),
						/* @__PURE__ */ m("dd", {
							"data-testid": "factory-status-gateway",
							children: O(o.gateway_reachable, t.status.gatewayYes, t.status.gatewayNo)
						}),
						/* @__PURE__ */ m("dt", { children: t.status.approvalMode }),
						/* @__PURE__ */ m("dd", {
							className: "ahk-mono",
							children: o.approval_mode || t.now.nothing
						}),
						/* @__PURE__ */ m("dt", { children: t.status.unattended }),
						/* @__PURE__ */ h("dd", { children: [/* @__PURE__ */ m("span", {
							"data-testid": "factory-status-unattended",
							children: O(o.unattended_possible, t.status.unattendedYes, k === "start" ? t.status.unattendedNoStart : t.status.unattendedNoTool)
						}), k === "start" ? /* @__PURE__ */ m("div", { children: /* @__PURE__ */ m(X, {
							href: et,
							words: t,
							testId: "factory-status-unattended-how",
							children: t.startPermission.link
						}) }) : null] }),
						/* @__PURE__ */ m("dt", { children: t.status.tokenSource }),
						/* @__PURE__ */ m("dd", {
							"data-testid": "factory-status-token",
							children: x ? t.status.tokenNever : q(t.tokenSource, o.token_source)
						}),
						/* @__PURE__ */ m("dt", { children: t.status.writes }),
						/* @__PURE__ */ m("dd", {
							"data-testid": "factory-status-writes",
							children: c ? t.status.writesOf(o.github_writes_last_hour, c.github_writes_per_hour) : t.status.writesUsed(o.github_writes_last_hour)
						}),
						/* @__PURE__ */ m("dt", { children: t.status.protectedBranch }),
						/* @__PURE__ */ m("dd", {
							"data-testid": "factory-status-protected",
							children: O(o.default_branch_protected, t.status.protectedYes, t.status.protectedNo)
						}),
						/* @__PURE__ */ m("dt", { children: t.status.inbox }),
						/* @__PURE__ */ m("dd", {
							"data-testid": "factory-status-inbox",
							children: t.status.inboxCount(o.inbox_pending)
						})
					]
				}),
				/* @__PURE__ */ m("h3", { children: t.status.warnings }),
				w.length ? D(w, "factory-status-warnings") : null,
				C.length ? /* @__PURE__ */ h(p, { children: [/* @__PURE__ */ m("p", {
					className: "ahk-muted",
					"data-testid": "factory-status-warnings-then",
					children: t.status.warningsThen
				}), D(C, "factory-status-warnings-past")] }) : null,
				S.length ? null : /* @__PURE__ */ m("p", {
					className: "ahk-muted",
					"data-testid": "factory-status-warnings",
					children: x ? t.status.warningsNever : o.alive ? t.status.warningsNone : t.status.warningsLast
				})
			] }) : null
		]
	});
}
// src/factory/styles.ts
var ic = "\n.ahk-f-intro { margin: 0 0 12px; }\n.ahk-f-head { display: flex; flex-wrap: wrap; align-items: center; gap: 8px 16px; margin: 0 0 12px; }\n.ahk-f-head h2 { margin: 0; font-size: 15px; color: var(--text-strong, var(--text)); }\n.ahk-f-head > .ahk-grow { flex-basis: 240px; }\n.ahk-f-stack { display: grid; gap: 16px; }\n.ahk-f-two { display: grid; grid-template-columns: repeat(auto-fit, minmax(min(280px, 100%), 1fr)); gap: 16px; align-items: start; }\n.ahk-f-title { font-weight: 600; color: var(--text-strong, var(--text)); overflow-wrap: anywhere; display: -webkit-box; -webkit-line-clamp: 2; -webkit-box-orient: vertical; overflow: hidden; }\n.ahk-f-sub { font-size: 12px; color: var(--ahk-quiet); }\n.ahk-f-link { color: var(--accent); text-decoration: underline; text-underline-offset: 3px; overflow-wrap: anywhere; }\n.ahk-f-link:hover { color: var(--text-strong, var(--text)); }\n.ahk-f-link:focus-visible { outline: 2px solid var(--accent); outline-offset: 2px; border-radius: 2px; }\n.ahk-f-state { display: inline-block; padding: 2px 10px; border-radius: 999px; border: 1px solid var(--ahk-line); font-size: 12px; white-space: nowrap; background: var(--ahk-inset); color: var(--text); }\n.ahk-f-state[data-tone=\"ok\"] { border-color: var(--ok, var(--border-strong, var(--border))); color: var(--ahk-good); }\n.ahk-f-state[data-tone=\"warn\"] { border-color: var(--danger); color: var(--ahk-bad); background: color-mix(in srgb, var(--danger) 10%, var(--ahk-inset)); }\n.ahk-f-state[data-tone=\"aim\"] { border-color: var(--accent); color: var(--text-strong, var(--text)); background: var(--accent-subtle); }\n.ahk-f-state[data-tone=\"muted\"] { color: var(--ahk-quiet); }\n.ahk-f-state[data-tone=\"unknown\"] { border-style: dashed; color: var(--ahk-quiet); font-family: var(--mono, monospace); }\n.ahk-f-steps { display: flex; align-items: center; gap: 0; margin: 0; padding: 0; list-style: none; }\n.ahk-f-steps[data-size=\"large\"] { flex-wrap: wrap; row-gap: 6px; }\n.ahk-f-steps li { position: relative; display: flex; align-items: center; }\n.ahk-f-steps li + li::before { content: \"\"; display: block; width: 8px; height: 2px; background: var(--ahk-line); }\n.ahk-f-steps li[data-done=\"true\"] + li::before { background: var(--ok, var(--accent)); }\n.ahk-f-step { display: block; width: 10px; height: 10px; border-radius: 999px; border: 2px solid var(--border-strong, var(--border)); background: var(--ahk-card); box-sizing: border-box; }\n.ahk-f-steps[data-size=\"large\"] .ahk-f-step { width: 14px; height: 14px; }\n.ahk-f-steps[data-size=\"large\"] li + li::before { width: 28px; }\nli[data-done=\"true\"] > .ahk-f-step { border-color: var(--ok, var(--accent)); background: var(--ok, var(--accent)); }\nli[data-current=\"true\"] > .ahk-f-step { border-color: var(--accent); background: var(--accent); box-shadow: 0 0 0 3px var(--accent-subtle); }\nli[data-moving=\"true\"] > .ahk-f-step { animation: ahk-f-pulse 1.8s ease-out infinite; }\nli[data-idle=\"true\"] > .ahk-f-step { border-color: var(--border-strong, var(--border)); background: var(--ahk-card); box-shadow: none; }\nli[data-failed=\"true\"] > .ahk-f-step { border-color: var(--danger); background: var(--danger); }\nli[data-off=\"true\"] > .ahk-f-step { border-color: var(--muted); background: var(--muted); }\n.ahk-f-stepname { margin-left: 6px; font-size: 12px; color: var(--ahk-quiet); white-space: nowrap; }\nli[data-current=\"true\"] > .ahk-f-stepname { color: var(--text-strong, var(--text)); font-weight: 600; }\n.ahk-f-unit { display: flex; align-items: center; gap: 8px; margin: 2px 0; font-size: 12px; white-space: nowrap; }\n.ahk-f-unit .ahk-mono { min-width: 22px; }\n.ahk-f-unit .ahk-f-steps { min-width: 154px; }\n.ahk-f-cell-now { min-width: 120px; max-width: 220px; overflow-wrap: anywhere; }\n.ahk-table td.ahk-f-cell-text { min-width: 140px; }\n.ahk-table td.ahk-f-cell-name { overflow-wrap: normal; }\n.ahk-table td.ahk-f-cell-files { min-width: 190px; }\n.ahk-table td.ahk-f-cell-cost { min-width: 106px; }\n.ahk-table td.ahk-f-cell-cost .ahk-note { white-space: normal; max-width: 150px; margin-left: auto; text-wrap: balance; word-break: keep-all; overflow-wrap: anywhere; }\n.ahk-f-list th:first-child, .ahk-f-list td:first-child { padding-left: 10px; }\n.ahk-f-row[data-attention=\"true\"] td { background: color-mix(in srgb, var(--danger) 7%, var(--ahk-card)); color: var(--text); }\n.ahk-f-row[data-attention=\"true\"] td:first-child { box-shadow: inset 3px 0 0 var(--danger); }\n.ahk-f-row[data-approval=\"true\"] td:first-child { box-shadow: inset 3px 0 0 var(--accent); }\n.ahk-f-attention { border: 1px solid var(--danger); border-radius: 12px; padding: 14px 16px; background: color-mix(in srgb, var(--danger) 8%, var(--ahk-card)); color: var(--text); }\n.ahk-f-attention h3 { margin: 0 0 6px; font-size: 14px; color: var(--ahk-bad); font-weight: 600; }\n.ahk-f-approve { margin-top: 12px; border: 1px solid var(--accent); border-radius: 12px; padding: 14px 16px; background: var(--accent-subtle); color: var(--text); }\n.ahk-f-approve h3 { margin: 0 0 6px; font-size: 14px; color: var(--text-strong, var(--text)); font-weight: 600; }\n.ahk-f-approve:focus { outline: 2px solid var(--accent); outline-offset: 2px; }\n.ahk-f-planhead { margin: 18px 0 4px; padding-top: 14px; border-top: 1px solid var(--ahk-line); }\n.ahk-f-tab .ahk-pre.ahk-f-text { max-height: min(60vh, 460px); white-space: break-spaces; }\n.ahk-f-text:focus-visible, .ahk-f-says:focus-visible { outline: 2px solid var(--accent); outline-offset: 2px; }\n.ahk-f-start { position: relative; }\n.ahk-f-start:focus { outline: none; }\n.ahk-f-start .ahk-f-approve .ahk-note, .ahk-f-start .ahk-f-approve dt { color: var(--text); }\n.ahk-f-start > .ahk-notice, .ahk-f-approve > .ahk-notice, .ahk-f-says > .ahk-notice { margin: 12px 0 0; }\n.ahk-f-says { border-radius: 8px; }\n.ahk-f-whole { margin-top: 12px; }\n.ahk-f-whole > summary { cursor: pointer; font-size: 13px; color: var(--text); }\n.ahk-f-whole > summary + * { margin-top: 8px; }\n.ahk-f-before { margin: 0 0 12px; border: 1px solid var(--ahk-line); border-radius: 12px; padding: 12px 16px; background: var(--ahk-inset); color: var(--text); font-size: 13px; }\n.ahk-f-before > summary { cursor: pointer; font-size: 14px; font-weight: 600; color: var(--text-strong, var(--text)); }\n.ahk-f-points { margin: 4px 0; padding-left: 20px; list-style: disc; font-size: 13px; }\n.ahk-f-points li { margin: 2px 0; }\n.ahk-f-ask { margin-top: 4px; font-size: 12px; font-weight: 600; color: var(--text-strong, var(--text)); }\n.ahk-page .ahk-f-fixed { font-size: 13px; color: var(--text); }\n.ahk-f-wait { margin-top: 12px; border: 1px dashed var(--accent); border-radius: 12px; padding: 12px 16px; background: var(--ahk-inset); color: var(--text); }\n.ahk-f-wait h3 { margin: 0 0 4px; font-size: 13px; color: var(--text-strong, var(--text)); }\n.ahk-f-wait[data-dead=\"true\"] { border: 1px solid var(--danger); }\n.ahk-f-wait[data-dead=\"true\"] h3, .ahk-f-tab .ahk-warn { color: var(--ahk-bad); }\n.ahk-f-facts { display: grid; grid-template-columns: fit-content(45%) minmax(0, 1fr); gap: 4px 16px; margin: 8px 0; font-size: 13px; }\n.ahk-f-facts dt { color: var(--ahk-quiet); font-size: 12px; }\n.ahk-f-facts dd { margin: 0; overflow-wrap: anywhere; color: var(--text); }\n.ahk-f-timeline { margin: 0; padding: 0; list-style: none; border-left: 2px solid var(--ahk-line); }\n.ahk-f-timeline li { position: relative; padding: 2px 0 8px 14px; font-size: 13px; }\n.ahk-f-timeline li::before { content: \"\"; position: absolute; left: -6px; top: 8px; width: 10px; height: 10px; border-radius: 999px; background: var(--ahk-card); border: 2px solid var(--border-strong, var(--border)); box-sizing: border-box; }\n.ahk-f-timeline li[data-tone=\"warn\"]::before { border-color: var(--danger); background: var(--danger); }\n.ahk-f-timeline li[data-tone=\"ok\"]::before { border-color: var(--ok, var(--accent)); background: var(--ok, var(--accent)); }\n.ahk-f-form { display: grid; grid-template-columns: repeat(auto-fit, minmax(min(240px, 100%), 1fr)); gap: 4px 20px; }\n.ahk-f-form .ahk-field { margin-top: 8px; }\n.ahk-f-tab .ahk-field > input[type=\"text\"], .ahk-f-tab .ahk-field > input[type=\"number\"] { margin-left: 0; }\n.ahk-f-tab .ahk-scroll { position: relative; }\n.ahk-f-tab .ahk-mono, .ahk-f-tab strong { unicode-bidi: isolate; }\n.ahk-f-stopped { display: flex; flex-wrap: wrap; align-items: center; gap: 8px 16px; margin: 0 0 12px; }\n.ahk-f-panel:focus { outline: none; }\n.ahk-card .ahk-f-big { font-size: 22px; font-weight: 600; color: var(--text-strong, var(--text)); }\n.ahk-card .ahk-f-big[data-tone=\"warn\"] { color: var(--ahk-bad); }\n.ahk-card .ahk-f-big[data-tone=\"ok\"] { color: var(--ahk-good); }\n@keyframes ahk-f-pulse { 0% { box-shadow: 0 0 0 3px var(--accent-subtle); } 50% { box-shadow: 0 0 0 6px var(--accent-subtle); } 100% { box-shadow: 0 0 0 3px var(--accent-subtle); } }\n@media (prefers-reduced-motion: reduce) { li[data-moving=\"true\"] > .ahk-f-step { animation: none; } }\n", ac = "\n@container ahk-page (max-width: 639px) {\n  .ahk-f-headline > .ahk-grow { flex-basis: 100%; order: 1; }\n  .ahk-f-steps[data-size=\"large\"] .ahk-f-stepname { display: none; }\n  .ahk-f-steps[data-size=\"large\"] li + li::before { width: 7px; }\n  .ahk-f-plan, .ahk-f-plan tbody, .ahk-f-plan tr, .ahk-f-plan td { display: block; }\n  .ahk-f-plan thead { display: none; }\n  .ahk-f-plan tr { padding: 8px 0; border-bottom: 1px solid var(--ahk-line); }\n  .ahk-table.ahk-f-plan td { min-width: 0; padding: 2px 0; border-bottom: 0; white-space: normal; }\n  .ahk-f-plan td::before { content: attr(data-label) \": \"; font-family: var(--font-body, inherit); color: var(--ahk-quiet); }\n  .ahk-f-unitrow { grid-template-columns: auto minmax(0, 1fr); }\n  .ahk-f-unitrow > .ahk-f-since { grid-column: 2; white-space: normal; }\n}\n";
// src/factory/FactoryTab.tsx
function oc({ client: e, approvals: t = null, place: n, useWords: r, shown: i = !0 }) {
	let a = r(), o = at(a), { page: c, opened: l, jumps: u, jump: p, open: g } = n, [_, v] = f(!1);
	c === "create" && !_ && v(!0);
	let y = d(null);
	s(() => {
		u && y.current?.focus({ preventScroll: !0 });
	}, [u]);
	let b = () => p("status");
	return /* @__PURE__ */ h("div", {
		className: "ahk-f-tab",
		"data-testid": "factory-tab",
		children: [
			/* @__PURE__ */ m("style", { children: ic }),
			/* @__PURE__ */ m("style", { children: ac }),
			/* @__PURE__ */ m("p", {
				className: "ahk-note ahk-f-intro",
				children: o.intro
			}),
			/* @__PURE__ */ h("div", {
				ref: y,
				tabIndex: -1,
				className: "ahk-f-panel",
				role: "region",
				"aria-label": o.pages[c],
				"data-testid": "factory-panel",
				children: [
					c === "list" ? /* @__PURE__ */ m(is, {
						client: e,
						words: o,
						base: a,
						shown: i,
						onOpen: g,
						onCreate: () => p("create"),
						onStatus: b
					}) : null,
					c === "detail" && l ? /* @__PURE__ */ m(ns, {
						client: e,
						approvals: t,
						words: o,
						base: a,
						id: l,
						shown: i,
						onBack: () => p("list"),
						onStatus: b
					}, l) : null,
					_ ? /* @__PURE__ */ m("div", {
						hidden: c !== "create",
						children: /* @__PURE__ */ m(ra, {
							client: e,
							words: o,
							base: a,
							shown: i && c === "create",
							onOpen: g,
							onStatus: b
						})
					}) : null,
					c === "settings" ? /* @__PURE__ */ m(ds, {
						client: e,
						words: o,
						base: a,
						shown: i,
						onStatus: b
					}) : null,
					c === "status" ? /* @__PURE__ */ m(rc, {
						client: e,
						words: o,
						base: a,
						shown: i
					}) : null
				]
			})
		]
	});
}
// src/factory/place.ts
var sc = [
	"list",
	"create",
	"settings",
	"status"
];
function cc() {
	let [e, t] = f({
		page: "list",
		opened: null,
		jumps: 0
	}), n = u(() => ({
		go: (e) => t((t) => ({
			...t,
			page: e
		})),
		jump: (e) => t((t) => ({
			...t,
			page: e,
			jumps: t.jumps + 1
		})),
		open: (e) => t((t) => ({
			page: "detail",
			opened: e,
			jumps: t.jumps + 1
		}))
	}), []);
	return {
		...e,
		...n
	};
}
// src/KitPanel.tsx
var lc = "nothing-chosen", uc = {
	missing: "muted",
	unfinished: "warn",
	installed: "ok",
	changed: "warn"
}, dc = (e) => e === "missing" || e === "unfinished";
function el({ client: e, onInstalled: i }) {
	let a = k(), [o, c] = f(null), [l, u] = f([]), [d, g] = f([]), [_, v] = f(null), [y, b] = f(null), [x, C] = f(!1), [w, T] = f(null), E = async () => {
		b(null);
		try {
			c(await e.kit());
		} catch (e) {
			b(e ?? /* @__PURE__ */ Error("unknown"));
		}
	};
	s(() => {
		E();
	}, [e]), s(() => {
		let t = !1;
		if (!l.length) v(null);
		else return e.plan(l).then((e) => {
			t || v(e);
		}).catch((e) => {
			t || b(e ?? /* @__PURE__ */ Error("unknown"));
		}), () => {
			t = !0;
		};
	}, [e, l]);
	let D = (e, t) => {
		T(null), u((n) => t ? Array.from(/* @__PURE__ */ new Set([...n, e])) : n.filter((t) => t !== e));
	}, O = async () => {
		if (!l.length) b(lc);
		else {
			C(!0), b(null);
			try {
				let t = await e.install(l, d.filter((e) => l.includes(e)));
				T(t), u([]), g([]), await E(), i();
			} catch (e) {
				b(e ?? /* @__PURE__ */ Error("unknown"));
			} finally {
				C(!1);
			}
		}
	}, A = _ ?? [], j = new Set(A.map((e) => e.name)), M = l.length > 0 && _ !== null && j.size === l.length && l.every((e) => j.has(e)), N = w?.failed ?? [], P = N.filter((e) => e.other), F = Array.from(new Set(N.filter((e) => !e.other).map((e) => S(e.thrown, a).message))), I = (e) => N.some((t) => !t.stays && o?.find((e) => e.name === t.name)?.state === e);
	return /* @__PURE__ */ h("div", {
		className: "ahk-card",
		"data-testid": "kit-panel",
		children: [
			/* @__PURE__ */ m("h2", { children: a.kit.heading }),
			/* @__PURE__ */ m("p", {
				className: "ahk-muted",
				children: a.kit.intro
			}),
			/* @__PURE__ */ m("p", {
				className: "ahk-muted",
				"data-testid": "kit-crew-note",
				children: a.kit.crewNote
			}),
			y ? /* @__PURE__ */ m("p", {
				className: "ahk-notice",
				"data-tone": "error",
				role: "alert",
				"data-testid": "kit-error",
				children: y === lc ? a.kit.nothingChosen : S(y, a).message
			}) : null,
			!o && !y ? /* @__PURE__ */ m("p", {
				className: "ahk-muted",
				children: a.loading
			}) : null,
			o ? /* @__PURE__ */ h(p, { children: [
				/* @__PURE__ */ m("div", {
					className: "ahk-bar",
					children: /* @__PURE__ */ m(n, {
						onClick: () => u(o.filter((e) => dc(e.state)).map((e) => e.name)),
						"data-testid": "kit-select-missing",
						children: o.some((e) => e.state === "unfinished") ? a.kit.selectToInstall : a.kit.selectMissing
					})
				}),
				o.some((e) => e.state === "changed") ? /* @__PURE__ */ m("p", {
					className: "ahk-note",
					"data-testid": "kit-changed-why",
					children: a.kit.changedWhy
				}) : null,
				o.map((e) => /* @__PURE__ */ h("div", {
					className: "ahk-kitrow",
					"data-picked": l.includes(e.name) ? "true" : "false",
					"data-testid": `kit-row-${e.name}`,
					children: [
						/* @__PURE__ */ m("input", {
							type: "checkbox",
							checked: l.includes(e.name),
							onChange: (t) => D(e.name, t.target.checked),
							"aria-label": `${a.kit.select} ${e.name}`,
							"data-testid": `kit-pick-${e.name}`
						}),
						/* @__PURE__ */ m("span", {
							className: "ahk-kitname",
							children: e.name
						}),
						/* @__PURE__ */ m(t, {
							variant: uc[e.state],
							"data-testid": `kit-state-${e.name}`,
							children: a.kit[e.state]
						}),
						/* @__PURE__ */ m("span", {
							className: "ahk-kitabout",
							children: e.description
						}),
						dc(e.state) ? null : /* @__PURE__ */ h("label", {
							className: "ahk-note",
							style: { gridColumn: 2 },
							children: [
								/* @__PURE__ */ m("input", {
									type: "checkbox",
									checked: d.includes(e.name),
									onChange: (t) => g((n) => t.target.checked ? [...n, e.name] : n.filter((t) => t !== e.name)),
									"data-testid": `kit-overwrite-${e.name}`
								}),
								" ",
								a.kit.overwrite
							]
						}),
						e.state === "unfinished" ? /* @__PURE__ */ m("span", {
							className: "ahk-note",
							style: { gridColumn: 2 },
							"data-testid": `kit-hint-${e.name}`,
							children: a.kit.unfinishedHint
						}) : null,
						e.tools.some((e) => e.startsWith("@")) ? /* @__PURE__ */ m("span", {
							className: "ahk-note",
							style: { gridColumn: 2 },
							"data-testid": `kit-crew-row-note-${e.name}`,
							children: a.kit.crewRowNote
						}) : null
					]
				}, e.name)),
				/* @__PURE__ */ h("div", {
					className: "ahk-plan",
					children: [
						/* @__PURE__ */ m("h3", { children: a.kit.preview }),
						l.length ? null : /* @__PURE__ */ m("p", {
							className: "ahk-muted",
							children: a.kit.previewEmpty
						}),
						l.length && !M && !y ? /* @__PURE__ */ m("p", {
							className: "ahk-muted",
							children: a.loading
						}) : null,
						A.map((e) => /* @__PURE__ */ h("details", {
							className: "ahk-planfile",
							"data-testid": `kit-plan-${e.name}`,
							children: [/* @__PURE__ */ h("summary", { children: [
								/* @__PURE__ */ m("span", {
									className: "ahk-mono",
									children: e.path
								}),
								" —",
								" ",
								e.exists ? d.includes(e.name) ? `${a.kit.exists}: ${a.kit.overwrite}` : `${a.kit.exists}: ${a.kit.willSkip}` : e.unfinished ? a.kit.willFill : a.kit.willWrite
							] }), /* @__PURE__ */ m(r, {
								content: `\`\`\`json
${e.content}
\`\`\``,
								readOnlyCode: !0
							})]
						}, e.name))
					]
				}),
				/* @__PURE__ */ h("div", {
					className: "ahk-foot",
					children: [/* @__PURE__ */ m(n, {
						primary: !0,
						busy: x,
						disabled: !M,
						onClick: () => void O(),
						"data-testid": "kit-install",
						children: x ? a.kit.installing : a.kit.install
					}), /* @__PURE__ */ m("span", {
						className: "ahk-note",
						children: a.kit.afterInstall
					})]
				}),
				N.length ? /* @__PURE__ */ h("div", {
					className: "ahk-notice",
					"data-tone": "error",
					role: "alert",
					"data-testid": "kit-failed",
					children: [
						/* @__PURE__ */ h("p", { children: [
							a.kit.failed,
							": ",
							N.map((e) => e.name).join(", ")
						] }),
						P.map((e) => /* @__PURE__ */ h("p", { children: [
							/* @__PURE__ */ m("span", {
								className: "ahk-mono",
								children: e.name
							}),
							": ",
							a.kit.twin(e.other ?? "")
						] }, e.name)),
						F.map((e) => /* @__PURE__ */ m("p", { children: e }, e)),
						I("unfinished") ? /* @__PURE__ */ m("p", { children: a.kit.hintUnfinished }) : null,
						I("changed") ? /* @__PURE__ */ m("p", { children: a.kit.hintChanged }) : null
					]
				}) : null,
				w && (w.written.length || w.skipped.length) ? /* @__PURE__ */ h("div", {
					className: "ahk-notice",
					"data-tone": "ok",
					role: "status",
					"data-testid": "kit-result",
					children: [
						/* @__PURE__ */ m("p", { children: a.kit.done }),
						/* @__PURE__ */ h("p", { children: [
							a.kit.written,
							": ",
							w.written.length ? w.written.map((e) => e.name).join(", ") : a.detail.none
						] }),
						/* @__PURE__ */ h("p", { children: [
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
var $ = {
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
}, tl = .52, nl = $.width - $.textX - $.textRight, rl = Math.floor(nl / (13 * tl)), il = Math.floor(nl / (11 * tl)), al = "…", ol = 2;
function sl(e) {
	let t = e.codePointAt(0) ?? 0;
	return t < 128 ? /[ijlI.,:;'!| ftr()[\]/\\-]/.test(e) ? 1 : /[mwMW@%&]/.test(e) ? 1.8 : /[A-Z]/.test(e) ? 1.4 : 1.1 : t >= 65377 && t <= 65439 ? 1 : 2;
}
function cl(e) {
	return e.replace(/\s+/g, " ").trim();
}
function ll(e) {
	let t = 0;
	for (let n of cl(e)) t += sl(n);
	return t;
}
function ul(e, t) {
	let n = cl(e);
	if (ll(n) <= t) return n;
	let r = t - ol, i = 0, a = "";
	for (let e of n) {
		let t = sl(e);
		if (i + t > r) break;
		i += t, a += e;
	}
	return a.trimEnd() + al;
}
function dl(e, t) {
	return Number(t.state === "running") - Number(e.state === "running") || (eu(t.started) ?? -1e400) - (eu(e.started) ?? -1e400) || (e.id < t.id ? -1 : +(e.id > t.id));
}
function eu(e) {
	if (!e) return null;
	let t = Date.parse(e);
	return Number.isNaN(t) ? null : t;
}
function tu(e, t) {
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
function nu(e, t) {
	let n = /* @__PURE__ */ new Map(), r = /* @__PURE__ */ new Map(), i = e.filter((t, n) => e.findIndex((e) => e.id === t.id) === n);
	if (!i.length) return {
		width: 0,
		height: 0,
		at: n,
		depth: r
	};
	let a = tu(i, t), o = /* @__PURE__ */ new Map(), s = [];
	for (let e of i) {
		let t = a.get(e.id);
		t === void 0 ? s.push(e) : o.set(t, [...o.get(t) ?? [], e]);
	}
	s.sort(dl);
	for (let e of o.values()) e.sort(dl);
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
		x: $.pad + (r.get(e.id) ?? 0) * ($.width + $.gapX),
		y: $.pad + (c.get(e.id) ?? 0) * ($.height + $.gapY),
		width: $.width,
		height: $.height
	});
	return {
		width: $.pad * 2 + (u + 1) * $.width + u * $.gapX,
		height: $.pad * 2 + l * $.height + Math.max(l - 1, 0) * $.gapY,
		at: n,
		depth: r
	};
}
// src/LiveGraph.tsx
var ru = 2e3, iu = 6e3, au = 700, ou = [
	"running",
	"idle",
	"done"
];
function su() {
	try {
		return typeof window < "u" && typeof window.matchMedia == "function" && window.matchMedia("(prefers-reduced-motion: reduce)").matches;
	} catch {
		return !1;
	}
}
function cu(e) {
	return e === "running" ? "ok" : e === "done" ? "muted" : "aim";
}
function lu({ state: e, cx: t, cy: n }) {
	return e === "running" ? /* @__PURE__ */ m("circle", {
		className: "ahk-mark",
		"data-mark": "running",
		cx: t,
		cy: n,
		r: 5
	}) : e === "idle" ? /* @__PURE__ */ m("circle", {
		className: "ahk-mark",
		"data-mark": "idle",
		cx: t,
		cy: n,
		r: 4.25
	}) : /* @__PURE__ */ m("path", {
		className: "ahk-mark",
		"data-mark": "done",
		d: `M ${t - 4.5} ${n + .5} L ${t - 1.25} ${n + 3.75} L ${t + 4.75} ${n - 3.5}`
	});
}
function uu({ client: e, project: r, shown: i, pollMs: a = ru }) {
	let c = k(), [g, _] = f(null), [v, y] = f(null), [b, x] = f(null), [C, w] = f("recent"), [T] = f(su), E = d(null), D = d(/* @__PURE__ */ new Map()), O = d(/* @__PURE__ */ new Map()), A = d(null), [, M] = f(0), N = d(null), P = () => typeof document > "u" || document.visibilityState !== "hidden", I = o(async () => {
		try {
			let t = await e.activity(r, E.current, C);
			E.current = t.now;
			let n = Date.now();
			for (let e of t.recent) D.current.set(e.to, n + iu);
			if (A.current) for (let e of t.nodes) A.current.has(e.id) || O.current.set(e.id, n + au);
			A.current = new Set(t.nodes.map((e) => e.id));
			for (let e of [D.current, O.current]) for (let [t, r] of e) r <= n && e.delete(t);
			_(t), y(null);
		} catch (e) {
			y(e ?? /* @__PURE__ */ Error("unknown"));
		}
	}, [
		e,
		r,
		C
	]);
	s(() => {
		E.current = null, D.current.clear(), O.current.clear(), A.current = null, x(null), _(null);
	}, [r]), s(() => {
		O.current.clear(), A.current = null;
	}, [C]), s(() => {
		if (!i) return;
		let e = !1, t = () => {
			!e && P() && I();
		};
		t();
		let n = a > 0 ? window.setInterval(t, a) : 0, r = () => {
			document.visibilityState === "visible" && t();
		};
		document.addEventListener("visibilitychange", r);
		let o = a > 0 ? window.setInterval(() => M((e) => e + 1), 1e3) : 0;
		return () => {
			e = !0, n && window.clearInterval(n), o && window.clearInterval(o), document.removeEventListener("visibilitychange", r);
		};
	}, [
		i,
		I,
		a
	]), l(() => {
		for (let e of N.current?.querySelectorAll(".ahk-label, .ahk-sublabel") ?? []) e.removeAttribute("textLength"), e.removeAttribute("lengthAdjust"), typeof e.getComputedTextLength == "function" && e.getComputedTextLength() > nl && (e.setAttribute("textLength", String(nl)), e.setAttribute("lengthAdjust", "spacingAndGlyphs"));
	});
	let L = g?.nodes ?? [], R = g?.edges ?? [], z = u(() => nu(L, R), [L, R]), B = u(() => new Map(L.map((e) => [e.id, e])), [L]), ee = b ? B.get(b) ?? null : null, V = Date.now(), te = (e) => !T && (D.current.get(e) ?? 0) > V, H = (e) => !T && (O.current.get(e) ?? 0) > V, ne = g?.hidden ?? 0, re = g?.total ?? L.length, ie = Math.max(1, Math.round((g?.window_seconds ?? 3600) / 60)), ae = Math.max(1, Math.round((a > 0 ? a : ru) / 1e3));
	return /* @__PURE__ */ h("div", {
		className: "ahk-card",
		children: [
			/* @__PURE__ */ h("div", {
				className: "ahk-livehead",
				children: [/* @__PURE__ */ h("div", {
					className: "ahk-grow",
					children: [/* @__PURE__ */ m("h2", { children: c.live.heading }), /* @__PURE__ */ m("p", {
						className: "ahk-muted",
						children: c.live.intro(ae)
					})]
				}), /* @__PURE__ */ h("div", {
					className: "ahk-seg",
					role: "group",
					"aria-label": c.live.showLabel,
					children: [/* @__PURE__ */ m("button", {
						type: "button",
						className: "ahk-segbtn",
						"aria-pressed": C === "recent",
						onClick: () => w("recent"),
						"data-testid": "live-show-recent",
						children: c.live.showRecent
					}), /* @__PURE__ */ m("button", {
						type: "button",
						className: "ahk-segbtn",
						"aria-pressed": C === "all",
						onClick: () => w("all"),
						"data-testid": "live-show-all",
						children: c.live.showAll
					})]
				})]
			}),
			g ? /* @__PURE__ */ h("div", {
				className: "ahk-stats",
				children: [/* @__PURE__ */ m("ul", {
					className: "ahk-counts",
					"aria-label": c.live.countsLabel,
					"data-testid": "live-counts",
					children: ou.map((e) => /* @__PURE__ */ h("li", {
						className: "ahk-count",
						"data-state": e,
						"data-testid": `live-count-${e}`,
						children: [
							/* @__PURE__ */ m("svg", {
								className: "ahk-markicon",
								viewBox: "0 0 14 14",
								width: 14,
								height: 14,
								"aria-hidden": "true",
								children: /* @__PURE__ */ m(lu, {
									state: e,
									cx: 7,
									cy: 7
								})
							}),
							c.state[e],
							" ",
							/* @__PURE__ */ m("strong", { children: g.counts?.[e] ?? 0 })
						]
					}, e))
				}), /* @__PURE__ */ m("span", {
					className: "ahk-note",
					"data-testid": "live-updated",
					children: c.live.updatedAt(F(g.now, c))
				})]
			}) : null,
			g ? /* @__PURE__ */ h("p", {
				className: "ahk-note",
				"data-testid": "live-scope",
				children: [C === "recent" ? c.live.recentHint(ie) : c.live.allHint(g.limit ?? L.length), ne > 0 ? /* @__PURE__ */ h("span", {
					"data-testid": "live-hidden",
					children: [" ", c.live.hidden(ne)]
				}) : null]
			}) : null,
			T ? /* @__PURE__ */ m("p", {
				className: "ahk-note",
				children: c.live.reduced
			}) : null,
			v ? /* @__PURE__ */ m("p", {
				className: "ahk-notice",
				"data-tone": "error",
				role: "alert",
				children: S(v, c).message
			}) : null,
			!g && !v ? /* @__PURE__ */ m("p", {
				className: "ahk-muted",
				children: c.loading
			}) : null,
			/* @__PURE__ */ h("div", {
				className: "ahk-layout",
				children: [/* @__PURE__ */ h("div", {
					className: "ahk-graphcol",
					children: [
						g && L.length === 0 ? /* @__PURE__ */ m("div", {
							className: "ahk-graphempty",
							"data-testid": "live-empty",
							children: re === 0 ? /* @__PURE__ */ m("p", {
								className: "ahk-muted",
								children: c.live.empty
							}) : /* @__PURE__ */ h(p, { children: [/* @__PURE__ */ m("p", {
								className: "ahk-muted",
								children: c.live.emptyRecent
							}), C === "recent" ? /* @__PURE__ */ m(n, {
								onClick: () => w("all"),
								"data-testid": "live-empty-show-all",
								children: c.live.emptyRecentAction
							}) : null] })
						}) : null,
						L.length > 0 ? /* @__PURE__ */ m("div", {
							className: "ahk-graphwrap",
							role: "group",
							"aria-label": c.live.frameLabel,
							tabIndex: 0,
							"data-testid": "live-frame",
							children: /* @__PURE__ */ h("svg", {
								ref: N,
								className: "ahk-graph",
								width: z.width,
								height: z.height,
								viewBox: `0 0 ${z.width} ${z.height}`,
								role: "img",
								"aria-label": c.live.heading,
								"data-testid": "live-graph",
								"data-reduced-motion": T ? "true" : void 0,
								children: [R.map((e) => {
									let t = z.at.get(e.from), n = z.at.get(e.to);
									return !t || !n ? null : /* @__PURE__ */ m("path", {
										className: te(e.to) ? "ahk-edge ahk-flow" : "ahk-edge",
										"data-live": B.get(e.to)?.state === "running" ? "true" : void 0,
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
									}(e, c), i = e.state === "running", a = t.x + $.markX, o = t.y + t.height / 2, s = () => x(e.id);
									return /* @__PURE__ */ h("g", {
										className: H(e.id) ? "ahk-cardg ahk-appear" : "ahk-cardg",
										children: [
											/* @__PURE__ */ m("title", { children: `${n}
${r}` }),
											/* @__PURE__ */ m("rect", {
												className: "ahk-node",
												"data-state": e.state,
												"data-kind": e.kind,
												"data-selected": b === e.id ? "true" : void 0,
												"data-testid": "live-node",
												x: t.x,
												y: t.y,
												width: t.width,
												height: t.height,
												rx: e.kind === "subagent" ? t.height / 2 : e.kind === "chat" ? 12 : 4,
												tabIndex: 0,
												role: "button",
												"aria-label": `${c.live.select(n)}: ${c.kind[e.kind] ?? e.kind}, ${c.state[e.state]}`,
												onClick: s,
												onKeyDown: (e) => {
													(e.key === "Enter" || e.key === " ") && (e.preventDefault(), s());
												}
											}),
											i && !T ? /* @__PURE__ */ m("circle", {
												className: "ahk-ring ahk-pulse",
												cx: a,
												cy: o,
												r: 5
											}) : null,
											/* @__PURE__ */ m(lu, {
												state: e.state,
												cx: a,
												cy: o
											}),
											/* @__PURE__ */ m("text", {
												className: "ahk-label",
												x: t.x + $.textX,
												y: t.y + $.labelY,
												children: ul(n, rl)
											}),
											/* @__PURE__ */ m("text", {
												className: "ahk-sublabel",
												x: t.x + $.textX,
												y: t.y + $.sublabelY,
												children: ul(r, il)
											})
										]
									}, e.id);
								})]
							})
						}) : null,
						/* @__PURE__ */ h("ul", {
							className: "ahk-legend",
							"aria-label": c.live.legend,
							children: [
								ou.map((e) => /* @__PURE__ */ h("li", { children: [/* @__PURE__ */ m("svg", {
									className: "ahk-markicon",
									viewBox: "0 0 14 14",
									width: 14,
									height: 14,
									"aria-hidden": "true",
									children: /* @__PURE__ */ m(lu, {
										state: e,
										cx: 7,
										cy: 7
									})
								}), c.state[e]] }, e)),
								/* @__PURE__ */ m("li", { children: c.live.legendChat }),
								/* @__PURE__ */ m("li", { children: c.live.legendSub }),
								/* @__PURE__ */ m("li", { children: c.live.legendEdge })
							]
						})
					]
				}), /* @__PURE__ */ h("aside", {
					className: "ahk-card ahk-inset",
					"aria-live": "polite",
					"data-testid": "live-detail",
					children: [/* @__PURE__ */ m("h2", { children: c.live.detail }), ee ? /* @__PURE__ */ m(du, {
						node: ee,
						nodes: L,
						words: c
					}) : /* @__PURE__ */ m("p", {
						className: "ahk-muted",
						children: c.live.pickNode
					})]
				})]
			}),
			/* @__PURE__ */ m("h3", { children: c.live.tableLabel }),
			/* @__PURE__ */ h("div", {
				className: "ahk-scroll",
				role: "region",
				"aria-label": c.live.tableLabel,
				tabIndex: 0,
				children: [/* @__PURE__ */ h("table", {
					className: "ahk-table",
					"aria-label": c.live.tableLabel,
					"data-testid": "live-table",
					children: [/* @__PURE__ */ m("thead", { children: /* @__PURE__ */ h("tr", { children: [
						/* @__PURE__ */ m("th", {
							scope: "col",
							children: c.list.name
						}),
						/* @__PURE__ */ m("th", {
							scope: "col",
							children: c.live.kind
						}),
						/* @__PURE__ */ m("th", {
							scope: "col",
							children: c.live.agent
						}),
						/* @__PURE__ */ m("th", {
							scope: "col",
							children: c.live.state
						}),
						/* @__PURE__ */ m("th", {
							scope: "col",
							children: c.live.started
						})
					] }) }), /* @__PURE__ */ m("tbody", { children: L.map((e) => /* @__PURE__ */ h("tr", {
						"aria-selected": b === e.id,
						children: [
							/* @__PURE__ */ m("td", { children: /* @__PURE__ */ m("button", {
								type: "button",
								className: "ahk-rowbtn",
								onClick: () => x(e.id),
								"data-testid": `live-row-${e.id}`,
								children: e.label
							}) }),
							/* @__PURE__ */ m("td", {
								className: "ahk-nowrap",
								children: c.kind[e.kind] ?? e.kind
							}),
							/* @__PURE__ */ m("td", { children: e.agent }),
							/* @__PURE__ */ m("td", {
								className: "ahk-nowrap",
								children: /* @__PURE__ */ m(t, {
									variant: cu(e.state),
									children: c.state[e.state]
								})
							}),
							/* @__PURE__ */ m("td", {
								className: "ahk-nowrap",
								children: j(e.started, c)
							})
						]
					}, e.id)) })]
				}), R.length ? /* @__PURE__ */ h("table", {
					className: "ahk-table",
					"aria-label": c.live.edgesLabel,
					children: [/* @__PURE__ */ m("thead", { children: /* @__PURE__ */ h("tr", { children: [
						/* @__PURE__ */ m("th", {
							scope: "col",
							children: c.live.from
						}),
						/* @__PURE__ */ m("th", {
							scope: "col",
							children: c.live.to
						}),
						/* @__PURE__ */ m("th", {
							scope: "col",
							children: c.live.at
						})
					] }) }), /* @__PURE__ */ m("tbody", { children: R.map((e) => /* @__PURE__ */ h("tr", { children: [
						/* @__PURE__ */ m("td", { children: B.get(e.from)?.label ?? e.from }),
						/* @__PURE__ */ m("td", { children: B.get(e.to)?.label ?? e.to }),
						/* @__PURE__ */ m("td", {
							className: "ahk-nowrap",
							children: j(e.at, c)
						})
					] }, `${e.from}->${e.to}`)) })]
				}) : null]
			})
		]
	});
}
function du({ node: e, nodes: n, words: r }) {
	let i = n.filter((t) => t.agent === e.agent && t.state === "running");
	return /* @__PURE__ */ h("dl", { children: [
		/* @__PURE__ */ m("dt", {
			className: "ahk-note",
			children: r.list.name
		}),
		/* @__PURE__ */ m("dd", { children: e.label }),
		/* @__PURE__ */ m("dt", {
			className: "ahk-note",
			children: r.live.kind
		}),
		/* @__PURE__ */ m("dd", { children: r.kind[e.kind] ?? e.kind }),
		/* @__PURE__ */ m("dt", {
			className: "ahk-note",
			children: r.live.agent
		}),
		/* @__PURE__ */ m("dd", { children: e.agent || r.detail.none }),
		/* @__PURE__ */ m("dt", {
			className: "ahk-note",
			children: r.live.state
		}),
		/* @__PURE__ */ m("dd", { children: /* @__PURE__ */ m(t, {
			variant: cu(e.state),
			children: r.state[e.state]
		}) }),
		/* @__PURE__ */ m("dt", {
			className: "ahk-note",
			children: r.live.started
		}),
		/* @__PURE__ */ m("dd", { children: j(e.started, r) }),
		/* @__PURE__ */ m("dt", {
			className: "ahk-note",
			children: r.live.updated
		}),
		/* @__PURE__ */ m("dd", { children: j(e.updated, r) }),
		e.project ? /* @__PURE__ */ h(p, { children: [/* @__PURE__ */ m("dt", {
			className: "ahk-note",
			children: r.live.project
		}), /* @__PURE__ */ m("dd", {
			className: "ahk-mono",
			children: e.project
		})] }) : null,
		e.task_preview ? /* @__PURE__ */ h(p, { children: [/* @__PURE__ */ m("dt", {
			className: "ahk-note",
			children: r.live.task
		}), /* @__PURE__ */ m("dd", {
			"data-testid": "live-task",
			children: e.task_preview
		})] }) : null,
		/* @__PURE__ */ m("dt", {
			className: "ahk-note",
			children: r.live.sessions
		}),
		/* @__PURE__ */ m("dd", { children: i.length ? i.map((e) => e.label).join(", ") : r.detail.none })
	] });
}
// src/request.ts
var ed = "https://github.com/Sibakeny/agent-harness-kit/issues/new", td = [
	"live",
	"factory",
	"agents",
	"spend",
	"kit"
];
function nd({ words: e, factoryWords: t, view: n, page: r, waiting: i, onView: a, onPage: o }) {
	let s = r === "detail" ? "list" : r;
	return /* @__PURE__ */ m("nav", {
		className: "ahk-nav",
		"aria-label": e.tabsLabel,
		children: /* @__PURE__ */ m("ul", { children: td.map((r) => {
			let c = r === "factory" && n === "factory";
			return /* @__PURE__ */ h("li", {
				className: c ? "ahk-navopen" : void 0,
				children: [/* @__PURE__ */ h("button", {
					type: "button",
					id: `ahk-nav-${r}`,
					className: "ahk-navitem",
					"aria-current": n === r && !c ? "page" : void 0,
					"data-open": c || void 0,
					onClick: () => a(r),
					"data-testid": `tab-${r}`,
					children: [e.tabs[r], r === "factory" && i > 0 ? /* @__PURE__ */ h(p, { children: [" ", /* @__PURE__ */ h("span", {
						className: "ahk-tabcount",
						"data-testid": "tab-factory-waiting",
						children: [i, /* @__PURE__ */ h("span", {
							className: "ahk-hidden",
							children: [" ", e.tabWaiting]
						})]
					})] }) : null]
				}), c ? /* @__PURE__ */ h("ul", {
					className: "ahk-navsub",
					"aria-label": t.pagesLabel,
					children: [/* @__PURE__ */ m("li", {
						className: "ahk-navhead",
						"aria-hidden": "true",
						children: e.tabs.factory
					}), sc.map((e) => /* @__PURE__ */ m("li", { children: /* @__PURE__ */ m("button", {
						type: "button",
						className: "ahk-navitem",
						"aria-current": s === e ? "page" : void 0,
						onClick: () => o(e),
						"data-testid": `factory-page-${e}`,
						children: t.pages[e]
					}) }, e))]
				}) : null]
			}, r);
		}) })
	});
}
// src/SpendPanel.tsx
var rd = [
	7,
	30,
	90
], id = (e) => e.cost + e.estimated;
function ad(e, t) {
	if (id(e) === 0) return t.spend.noAmount;
	let n = N(id(e), t);
	return e.estimated > 0 ? t.spend.about(n) : n;
}
function od(e, t) {
	let n = id(e) > 0 ? ad(e, t) : "", r = e.credits > 0 ? t.spend.inCredits(P(e.credits, t)) : "";
	return n && r ? t.spend.both(n, r) : n || r || t.spend.noAmount;
}
function sd({ client: e, project: t, shown: r, known: i, onOpen: a }) {
	let c = k(), [l, u] = f(30), [g, _] = f(null), [v, y] = f(null), [b, x] = f(!1), C = d(0), w = o(async () => {
		let n = ++C.current;
		x(!0);
		try {
			let r = await e.spend(t, l);
			if (n !== C.current) return;
			_(r), y(null);
		} catch (e) {
			if (n !== C.current) return;
			_(null), y(e ?? /* @__PURE__ */ Error("unknown"));
		} finally {
			n === C.current && x(!1);
		}
	}, [
		e,
		t,
		l
	]);
	s(() => {
		r && w();
	}, [r, w]);
	let T = g && g.days === l && g.project === t ? g : null, E = T?.total, D = E ? id(E) > 0 : !1, O = E ? E.credits > 0 : !1, A = T ? T.problems.length > 0 && !T.recorded : !1, F = (e) => {
		let [t, n] = D ? [id(e), E ? id(E) : 0] : [e.credits, E?.credits ?? 0];
		return t > 0 && n > 0 ? t / n : null;
	};
	return /* @__PURE__ */ h("div", {
		className: "ahk-card",
		"data-testid": "spend-panel",
		children: [
			/* @__PURE__ */ h("div", {
				className: "ahk-livehead",
				children: [
					/* @__PURE__ */ h("div", {
						className: "ahk-grow",
						children: [/* @__PURE__ */ m("h2", { children: c.spend.heading }), /* @__PURE__ */ m("p", {
							className: "ahk-note",
							children: c.spend.intro
						})]
					}),
					/* @__PURE__ */ m("div", {
						className: "ahk-seg",
						role: "group",
						"aria-label": c.spend.period,
						children: rd.map((e) => /* @__PURE__ */ m("button", {
							type: "button",
							className: "ahk-segbtn",
							"aria-pressed": l === e,
							onClick: () => u(e),
							"data-testid": `spend-days-${e}`,
							children: c.spend.days(e)
						}, e))
					}),
					/* @__PURE__ */ m(n, {
						onClick: () => void w(),
						busy: b,
						"data-testid": "spend-reload",
						children: c.reload
					})
				]
			}),
			v ? /* @__PURE__ */ m("p", {
				className: "ahk-notice",
				"data-tone": "error",
				role: "alert",
				children: S(v, c).message
			}) : null,
			!T && !v ? /* @__PURE__ */ m("p", {
				className: "ahk-muted",
				children: c.loading
			}) : null,
			T && E ? /* @__PURE__ */ h(p, { children: [
				T.agents.length ? /* @__PURE__ */ h(p, { children: [
					/* @__PURE__ */ h("dl", {
						className: "ahk-sums",
						"data-testid": "spend-total",
						children: [
							D || !O ? /* @__PURE__ */ h("div", { children: [/* @__PURE__ */ m("dt", { children: c.spend.dollars }), /* @__PURE__ */ m("dd", { children: ad(E, c) })] }) : null,
							O ? /* @__PURE__ */ h("div", { children: [/* @__PURE__ */ m("dt", { children: c.spend.credits }), /* @__PURE__ */ m("dd", { children: P(E.credits, c) })] }) : null,
							/* @__PURE__ */ h("div", { children: [/* @__PURE__ */ m("dt", { children: c.spend.turns }), /* @__PURE__ */ m("dd", { children: E.turns.toLocaleString(c.locale) })] })
						]
					}),
					E.estimated > 0 ? /* @__PURE__ */ h("div", {
						className: "ahk-note",
						"data-testid": "spend-estimated",
						children: [/* @__PURE__ */ m("p", { children: c.spend.estimatedNote(N(E.estimated, c)) }), /* @__PURE__ */ h("details", {
							className: "ahk-parts",
							children: [/* @__PURE__ */ m("summary", { children: c.spend.estimateHow }), /* @__PURE__ */ m("p", { children: c.spend.estimateWhy })]
						})]
					}) : null,
					E.unpriced > 0 ? /* @__PURE__ */ m("p", {
						className: "ahk-note",
						"data-testid": "spend-unpriced",
						children: c.spend.unpricedNote(E.unpriced)
					}) : null,
					O ? /* @__PURE__ */ m("p", {
						className: "ahk-note",
						"data-testid": "spend-credits-note",
						children: c.spend.creditsNote
					}) : null,
					/* @__PURE__ */ m("div", {
						className: "ahk-scroll",
						role: "region",
						"aria-label": c.spend.tableLabel,
						tabIndex: 0,
						"data-testid": "spend-scroll",
						children: /* @__PURE__ */ h("table", {
							className: "ahk-table ahk-apart",
							"data-testid": "spend-table",
							children: [/* @__PURE__ */ m("thead", { children: /* @__PURE__ */ h("tr", { children: [
								/* @__PURE__ */ m("th", {
									scope: "col",
									className: "ahk-who",
									children: c.list.name
								}),
								/* @__PURE__ */ m("th", {
									scope: "col",
									children: D && O ? c.spend.shareDollars : c.spend.share
								}),
								D || !O ? /* @__PURE__ */ m("th", {
									scope: "col",
									className: "ahk-num",
									children: c.spend.dollars
								}) : null,
								O ? /* @__PURE__ */ m("th", {
									scope: "col",
									className: "ahk-num",
									children: c.spend.credits
								}) : null,
								/* @__PURE__ */ m("th", {
									scope: "col",
									className: "ahk-num",
									children: c.spend.turns
								}),
								/* @__PURE__ */ m("th", {
									scope: "col",
									className: "ahk-num",
									children: c.spend.perTurn
								}),
								/* @__PURE__ */ m("th", {
									scope: "col",
									className: "ahk-num",
									children: c.spend.tokens
								}),
								/* @__PURE__ */ m("th", {
									scope: "col",
									children: c.list.lastActive
								})
							] }) }), /* @__PURE__ */ m("tbody", { children: T.agents.map((e, t) => /* @__PURE__ */ h("tr", {
								"data-testid": `spend-row-${e.name || "unnamed"}`,
								children: [
									/* @__PURE__ */ h("td", {
										className: "ahk-who",
										children: [e.name && i.has(e.name) ? /* @__PURE__ */ m("button", {
											type: "button",
											className: "ahk-rowbtn",
											onClick: () => a(e.name),
											"data-testid": `spend-open-${e.name}`,
											children: e.name
										}) : /* @__PURE__ */ m("span", {
											title: c.spend.notListed,
											children: e.name || c.spend.unnamed
										}), /* @__PURE__ */ h("details", {
											className: "ahk-parts",
											children: [
												/* @__PURE__ */ h("summary", {
													"aria-describedby": i.has(e.name) ? void 0 : `ahk-spend-why-${t}`,
													children: [c.spend.parts, /* @__PURE__ */ m("span", {
														className: "ahk-hidden",
														children: c.spend.partsOf(e.name || c.spend.unnamed)
													})]
												}),
												i.has(e.name) ? null : /* @__PURE__ */ m("p", {
													id: `ahk-spend-why-${t}`,
													className: "ahk-note",
													children: c.spend.notListed
												}),
												/* @__PURE__ */ m(ud, {
													title: c.spend.uses,
													parts: e.uses,
													label: (e) => function(e, t) {
														return Object.hasOwn(t.spend.use, e) ? t.spend.use[e] : e || t.spend.unknown;
													}(e, c),
													words: c
												}),
												/* @__PURE__ */ m(ud, {
													title: c.list.model,
													parts: e.models,
													label: (e) => e || c.spend.unknown,
													words: c
												}),
												e.estimated > 0 ? /* @__PURE__ */ m("p", {
													className: "ahk-note",
													children: c.spend.recorded(N(e.cost, c), N(e.estimated, c))
												}) : null
											]
										})]
									}),
									/* @__PURE__ */ m("td", {
										className: "ahk-nowrap",
										children: /* @__PURE__ */ m(cd, {
											value: F(e),
											words: c
										})
									}),
									D || !O ? /* @__PURE__ */ m("td", {
										className: "ahk-num",
										children: ad(e, c)
									}) : null,
									O ? /* @__PURE__ */ m("td", {
										className: "ahk-num",
										children: e.credits > 0 ? P(e.credits, c) : c.spend.noAmount
									}) : null,
									/* @__PURE__ */ m("td", {
										className: "ahk-num",
										children: e.turns.toLocaleString(c.locale)
									}),
									/* @__PURE__ */ m("td", {
										className: "ahk-num",
										children: ld(e, c)
									}),
									/* @__PURE__ */ m("td", {
										className: "ahk-num",
										children: function(e, t) {
											return M(e, t, {
												notation: "compact",
												maximumSignificantDigits: 3
											});
										}(e.tokens, c)
									}),
									/* @__PURE__ */ m("td", {
										className: "ahk-nowrap",
										children: j(e.last, c)
									})
								]
							}, e.name)) })]
						})
					})
				] }) : /* @__PURE__ */ m("p", {
					className: "ahk-muted",
					"data-testid": "spend-empty",
					children: A ? c.spend.unreadable : T.recorded ? [
						t ? c.spend.emptyInProject : c.spend.empty,
						l < 90 ? c.spend.emptyLonger : "",
						t ? c.spend.emptyClear(c.project.clear) : ""
					].filter(Boolean).join(" ") : c.spend.never
				}),
				T.elsewhere.turns > 0 ? /* @__PURE__ */ m("p", {
					className: "ahk-note",
					"data-testid": "spend-elsewhere",
					children: c.spend.elsewhere(od(T.elsewhere, c))
				}) : null,
				/* @__PURE__ */ m("p", {
					className: "ahk-note",
					children: c.spend.source
				}),
				T.problems.length ? /* @__PURE__ */ h("details", {
					open: A,
					"data-testid": "spend-problems",
					children: [/* @__PURE__ */ h("summary", {
						className: "ahk-warn",
						children: [
							c.spend.problems,
							" (",
							T.problems.length,
							")"
						]
					}), /* @__PURE__ */ m("ul", {
						className: "ahk-mono",
						children: T.problems.map((e) => /* @__PURE__ */ h("li", { children: [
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
function cd({ value: e, words: t }) {
	return e === null ? /* @__PURE__ */ m(p, { children: t.spend.noAmount }) : /* @__PURE__ */ h(p, { children: [/* @__PURE__ */ m("span", {
		className: "ahk-meter",
		"aria-hidden": "true",
		children: /* @__PURE__ */ m("span", { style: { width: `${Math.min(100, e * 100)}%` } })
	}), function(e, t) {
		let n = (e) => M(e, t, {
			style: "percent",
			maximumFractionDigits: 0
		});
		return e > 0 && e < .01 ? `< ${n(.01)}` : n(e);
	}(e, t)] });
}
function ld(e, t) {
	let n = e.turns - e.unpriced;
	return n <= 0 || id(e) > 0 && e.credits > 0 ? t.spend.noAmount : id(e) > 0 ? ad({
		...e,
		cost: e.cost / n,
		estimated: e.estimated / n
	}, t) : e.credits > 0 ? t.spend.inCredits(P(e.credits / n, t)) : t.spend.noAmount;
}
function ud({ title: e, parts: t, label: n, words: r }) {
	return /* @__PURE__ */ h("dl", {
		className: "ahk-partlist",
		children: [/* @__PURE__ */ m("dt", { children: e }), t.map((e) => /* @__PURE__ */ h("dd", { children: [
			n(e.name),
			": ",
			od(e, r),
			" · ",
			r.spend.times(e.turns)
		] }, e.name))]
	});
}
// src/surface.ts
var dd = "var(--text-strong, var(--text))", ef = {
	light: {
		base: "var(--card, var(--bg))",
		ground: 6,
		card: 0,
		inset: 4,
		line: 18,
		fieldLine: 60,
		quiet: 30,
		good: 40,
		bad: 40
	},
	dark: {
		base: "var(--bg)",
		ground: 0,
		card: 7,
		inset: 12,
		line: 22,
		fieldLine: 50,
		quiet: 30,
		good: 40,
		bad: 40
	}
}, tf = (e, t) => e ? `color-mix(in srgb, ${dd} ${e}%, ${t})` : t, nf = ({ base: e, ...t }) => Object.entries({
	"--ahk-ground": tf(t.ground, e),
	"--ahk-card": tf(t.card, e),
	"--ahk-inset": tf(t.inset, e),
	"--ahk-line": tf(t.line, e),
	"--ahk-field": "var(--ahk-ground)",
	"--ahk-field-line": tf(t.fieldLine, e),
	"--ahk-quiet": tf(t.quiet, "var(--muted)"),
	"--ahk-good": tf(t.good, "var(--ok, var(--text))"),
	"--ahk-bad": tf(t.bad, "var(--danger)")
}).map(([e, t]) => `${e}: ${t};`).join(" "), rf = `
.ahk-root { ${nf(ef.light)} }
[data-theme="dark"] .ahk-root { ${nf(ef.dark)} }

.ahk-root { display: flex; flex-direction: column; flex: 1; min-width: 0; min-height: 0; background: var(--ahk-ground); color: var(--text); }
.ahk-frame { container: ahk-frame / inline-size; display: flex; flex-direction: column; flex: 1; min-height: 0; border-top: 1px solid var(--ahk-line); }
.ahk-shell { display: flex; flex: 1; min-height: 0; }
.ahk-nav { flex: 0 0 192px; box-sizing: border-box; padding: 12px 8px; overflow-y: auto; border-right: 1px solid var(--ahk-line); background: var(--ahk-card); color: var(--text); }
.ahk-nav ul { margin: 0; padding: 0; list-style: none; }
.ahk-nav li + li, .ahk-nav .ahk-navsub { margin-top: 2px; }
.ahk-navitem { display: block; box-sizing: border-box; width: 100%; min-height: 36px; padding: 7px 10px 7px 13px; border: 0; border-radius: 8px; background: transparent; color: var(--text); font: inherit; font-size: 14px; text-align: left; overflow-wrap: anywhere; cursor: pointer; }
.ahk-navsub .ahk-navitem { padding-left: 29px; font-size: 13px; }
.ahk-navitem:hover { background: var(--ahk-inset); color: var(--text-strong, var(--text)); }
.ahk-navitem[data-open="true"] { color: var(--text-strong, var(--text)); font-weight: 600; }
.ahk-navitem[aria-current="page"] { padding-left: 10px; border-left: 3px solid var(--accent); border-radius: 0 8px 8px 0; background: var(--accent-subtle); color: var(--text-strong, var(--text)); font-weight: 600; }
.ahk-navsub .ahk-navitem[aria-current="page"] { padding-left: 26px; }
.ahk-navitem:focus-visible { outline: 2px solid var(--accent); outline-offset: -2px; }
.ahk-navhead { display: none; }
.ahk-tabcount { display: inline-block; min-width: 18px; padding: 0 5px; box-sizing: border-box; border: 1px solid var(--accent); border-radius: 999px; background: var(--accent-subtle); color: var(--text-strong, var(--text)); font-size: 12px; font-weight: 600; text-align: center; }
.ahk-page { container: ahk-page / inline-size; flex: 1; min-width: 0; min-height: 0; overflow-y: auto; padding: 12px 24px 40px; color: var(--text); }
.ahk-page input[type="checkbox"], .ahk-page input[type="radio"] { accent-color: var(--accent); }
.ahk-page input[type="text"], .ahk-page input[type="number"], .ahk-page input:not([type]), .ahk-page textarea, .ahk-page select { box-sizing: border-box; padding: 6px 10px; border: 1px solid var(--ahk-field-line); border-radius: 8px; background: var(--ahk-field); color: var(--text); font: inherit; font-size: 13px; line-height: 1.4; }
.ahk-page input[type="text"]:hover, .ahk-page input[type="number"]:hover, .ahk-page textarea:hover, .ahk-page select:hover { border-color: var(--ahk-quiet); }
.ahk-page ::placeholder { color: var(--ahk-quiet); opacity: 1; }
.ahk-page input[type="text"]:focus-visible, .ahk-page input[type="number"]:focus-visible, .ahk-page input:not([type]):focus-visible, .ahk-page textarea:focus-visible, .ahk-page select:focus-visible { outline: 2px solid var(--accent); outline-offset: 1px; border-color: var(--accent); }
.ahk-page label > input[type="text"], .ahk-page label > input[type="number"], .ahk-page label > select { margin-left: 6px; }
.ahk-bar { display: flex; flex-wrap: wrap; align-items: center; gap: 8px 12px; margin-bottom: 12px; }
.ahk-topbar { min-height: 46px; }
.ahk-grow { flex: 1; min-width: 0; }
.ahk-path { font-family: var(--mono, monospace); font-size: 12px; color: var(--ahk-quiet); overflow-wrap: anywhere; }
.ahk-muted { color: var(--ahk-quiet); font-size: 13px; }
.ahk-note { font-size: 12px; color: var(--ahk-quiet); }
.ahk-request { color: var(--text); font-size: 13px; text-decoration: underline; text-underline-offset: 3px; }
.ahk-request:hover { color: var(--text-strong, var(--text)); }
.ahk-request:focus-visible { outline: 2px solid var(--accent); outline-offset: 2px; border-radius: 2px; }
.ahk-ok { color: var(--ahk-good); font-size: 13px; }
.ahk-warn { color: var(--ahk-bad); font-size: 13px; }
.ahk-hidden { position: absolute; width: 1px; height: 1px; overflow: hidden; clip: rect(0 0 0 0); white-space: nowrap; }
.ahk-notice { border: 1px solid var(--ahk-line); border-radius: 8px; padding: 10px 12px; margin: 0 0 12px; font-size: 13px; background: var(--ahk-card); color: var(--text); }
.ahk-card .ahk-notice { background: var(--ahk-inset); }
.ahk-notice[data-tone="error"] { border-color: var(--danger); }
.ahk-notice[data-tone="ok"] { border-color: var(--ok, var(--border-strong, var(--border))); }
.ahk-card { border: 1px solid var(--ahk-line); border-radius: 12px; padding: 16px 18px; background: var(--ahk-card); color: var(--text); box-shadow: var(--shadow-sm, none); min-width: 0; }
.ahk-card h2, .ahk-card h3 { margin: 0 0 8px; font-size: 15px; color: var(--text-strong, var(--text)); }
.ahk-card h3 { font-size: 13px; color: var(--ahk-quiet); font-weight: 500; margin-top: 12px; }
.ahk-card p { margin: 6px 0; font-size: 13px; }
.ahk-layout { display: grid; grid-template-columns: minmax(0, 3fr) minmax(260px, 2fr); gap: 16px; align-items: start; }
.ahk-table { border-collapse: collapse; width: 100%; font-size: 13px; }
.ahk-table th, .ahk-table td { text-align: left; padding: 6px 10px 6px 0; border-bottom: 1px solid var(--ahk-line); vertical-align: top; }
.ahk-table th { font-weight: 500; color: var(--ahk-quiet); font-size: 12px; }
.ahk-table tr[aria-selected="true"] td { background: var(--accent-subtle); color: var(--text-strong, var(--text)); }
.ahk-table td, .ahk-card dd { overflow-wrap: anywhere; }
.ahk-table th, .ahk-nowrap { white-space: nowrap; }
.ahk-table td.ahk-nowrap { overflow-wrap: normal; }
.ahk-scroll { overflow-x: auto; background-image: linear-gradient(to right, var(--ahk-card) 40%, transparent), linear-gradient(to left, var(--ahk-card) 40%, transparent), linear-gradient(to right, color-mix(in srgb, var(--text-strong, var(--text)) 18%, transparent), transparent), linear-gradient(to left, color-mix(in srgb, var(--text-strong, var(--text)) 18%, transparent), transparent); background-position: left center, right center, left center, right center; background-size: 48px 100%, 48px 100%, 16px 100%, 16px 100%; background-repeat: no-repeat; background-attachment: local, local, scroll, scroll; }
.ahk-scroll:focus-visible { outline: 2px solid var(--accent); outline-offset: 2px; }
.ahk-table th.ahk-num, .ahk-table td.ahk-num { text-align: right; padding-right: 16px; white-space: nowrap; overflow-wrap: normal; font-variant-numeric: tabular-nums; }
.ahk-table td.ahk-who { min-width: 168px; }
.ahk-apart { border-collapse: separate; border-spacing: 0; }
.ahk-table .ahk-who { position: sticky; left: 0; z-index: 1; background: linear-gradient(var(--ahk-card), var(--ahk-card)) 0 1px no-repeat; box-shadow: 1px 0 0 var(--ahk-line); }
.ahk-meter { display: inline-block; width: 72px; height: 6px; margin-right: 8px; border-radius: 999px; background: var(--ahk-line); vertical-align: middle; overflow: hidden; }
.ahk-meter > span { display: block; height: 100%; border-radius: 999px; background: var(--accent); }
.ahk-sums { display: flex; flex-wrap: wrap; gap: 8px 28px; margin: 12px 0 8px; }
.ahk-sums dt { font-size: 12px; color: var(--ahk-quiet); }
.ahk-sums dd { margin: 0; font-size: 22px; font-weight: 600; color: var(--text-strong, var(--text)); font-variant-numeric: tabular-nums; }
.ahk-parts { margin-top: 2px; font-size: 12px; color: var(--ahk-quiet); }
.ahk-parts summary { cursor: pointer; }
.ahk-partlist { margin: 4px 0; }
.ahk-partlist dt { font-size: 12px; color: var(--ahk-quiet); }
.ahk-partlist dd { margin: 0 0 0 12px; color: var(--text); }
.ahk-table + .ahk-table { margin-top: 14px; }
.ahk-rowbtn { background: transparent; border: 0; padding: 0; font: inherit; color: var(--accent); cursor: pointer; text-align: left; text-decoration: underline; text-decoration-thickness: 1px; text-underline-offset: 3px; }
.ahk-rowbtn:hover { color: var(--text-strong, var(--text)); text-decoration-thickness: 2px; }
.ahk-rowbtn:focus-visible { outline: 2px solid var(--accent); outline-offset: 2px; border-radius: 2px; }
.ahk-mono { font-family: var(--mono, monospace); font-size: 12px; overflow-wrap: anywhere; }
.ahk-chip { display: inline-block; padding: 1px 8px; margin: 0 4px 2px 0; border: 1px solid var(--ahk-line); border-radius: 999px; font-size: 11px; background: var(--ahk-inset); color: var(--text); }
.ahk-chipbtn { border: 0; background: transparent; color: var(--ahk-quiet); font: inherit; font-size: 11px; cursor: pointer; padding: 0 0 0 4px; }
.ahk-chipbtn:hover { color: var(--ahk-bad); }
.ahk-field { display: flex; flex-direction: column; gap: 4px; margin-top: 10px; font-size: 12px; color: var(--ahk-quiet); }
.ahk-page .ahk-field > input, .ahk-page .ahk-field > textarea, .ahk-page .ahk-field > select { width: 100%; margin-left: 0; padding: 7px 10px; }
.ahk-page .ahk-field > textarea { min-height: 180px; font-family: var(--mono, monospace); font-size: 12px; resize: vertical; }
.ahk-checks { display: flex; flex-wrap: wrap; gap: 6px 14px; margin: 4px 0 0; padding: 0; border: 0; font-size: 13px; color: var(--text); }
.ahk-checks legend { padding: 0; font-size: 12px; color: var(--ahk-quiet); margin-bottom: 4px; }
.ahk-checks label { display: inline-flex; align-items: center; gap: 4px; }
.ahk-foot { display: flex; flex-wrap: wrap; align-items: center; gap: 8px; margin-top: 12px; }
.ahk-pre { font-family: var(--mono, monospace); font-size: 12px; white-space: pre-wrap; overflow-wrap: anywhere; padding: 8px 10px; border: 1px solid var(--ahk-line); border-radius: 8px; background: var(--ahk-inset); color: var(--text); max-height: 240px; overflow: auto; margin: 6px 0 0; }
.ahk-kitrow { display: grid; grid-template-columns: auto minmax(0, 1fr) auto; gap: 4px 12px; align-items: start; padding: 8px 10px; border: 1px solid var(--ahk-line); border-radius: 8px; margin-bottom: 6px; background: var(--ahk-inset); color: var(--text); }
.ahk-kitrow[data-picked="true"] { border-color: var(--accent); background: var(--accent-subtle); }
.ahk-kitname { font-family: var(--mono, monospace); font-size: 13px; }
.ahk-kitabout { grid-column: 2; font-size: 12px; color: var(--ahk-quiet); }
.ahk-plan { margin-top: 12px; }
.ahk-planfile { border: 1px solid var(--ahk-line); border-radius: 8px; padding: 8px 12px; margin-bottom: 8px; background: var(--ahk-inset); color: var(--text); }
.ahk-planfile .ahk-pre { background: var(--ahk-card); }
.ahk-planfile summary { cursor: pointer; font-size: 13px; }
.ahk-inset { background: var(--ahk-inset); box-shadow: none; }
.ahk-livehead { display: flex; flex-wrap: wrap; align-items: flex-start; gap: 8px 16px; }
.ahk-livehead > .ahk-grow { flex-basis: 280px; }
.ahk-seg { display: inline-flex; padding: 2px; border: 1px solid var(--ahk-field-line); border-radius: 10px; background: var(--ahk-field); }
.ahk-segbtn { padding: 5px 14px; border: 0; border-radius: 8px; background: transparent; color: var(--ahk-quiet); font: inherit; font-size: 13px; cursor: pointer; }
.ahk-segbtn:hover { color: var(--text); }
.ahk-segbtn[aria-pressed="true"] { background: var(--accent-subtle); color: var(--text-strong, var(--text)); font-weight: 600; box-shadow: inset 0 0 0 1px var(--accent); }
.ahk-segbtn:focus-visible { outline: 2px solid var(--accent); outline-offset: 1px; }
.ahk-stats { display: flex; flex-wrap: wrap; align-items: center; gap: 6px 16px; margin: 10px 0 2px; }
.ahk-counts { display: flex; flex-wrap: wrap; gap: 6px 8px; margin: 0; padding: 0; list-style: none; }
.ahk-count { display: inline-flex; align-items: center; gap: 6px; padding: 3px 10px 3px 8px; border: 1px solid var(--ahk-line); border-radius: 999px; background: var(--ahk-inset); color: var(--ahk-quiet); font-size: 12px; }
.ahk-count strong { color: var(--text-strong, var(--text)); font-size: 13px; font-variant-numeric: tabular-nums; }
.ahk-count[data-state="running"] { border-color: var(--ok, var(--border-strong, var(--border))); }
.ahk-markicon { flex: none; overflow: visible; }
.ahk-graphcol { min-width: 0; }
.ahk-graphwrap { position: relative; max-height: 560px; overflow: auto; border: 1px solid var(--ahk-line); border-radius: 12px; background: var(--ahk-ground); }
.ahk-graphwrap:focus-visible { outline: 2px solid var(--accent); outline-offset: 1px; }
.ahk-graph { display: block; flex: none; max-width: none; }
.ahk-graphempty { display: flex; flex-direction: column; align-items: center; justify-content: center; gap: 10px; min-height: 160px; padding: 24px 16px; border: 1px dashed var(--ahk-line); border-radius: 12px; background: var(--ahk-ground); text-align: center; }
.ahk-edge { stroke: var(--muted); stroke-opacity: 0.55; stroke-width: 1.5; fill: none; stroke-linecap: round; }
.ahk-edge[data-live="true"] { stroke: var(--ok, var(--accent)); stroke-opacity: 1; stroke-width: 2; }
.ahk-flow { stroke: var(--accent); stroke-opacity: 1; stroke-width: 2.5; stroke-dasharray: 6 8; animation: ahk-flow 0.9s linear infinite; }
.ahk-node { cursor: pointer; fill: var(--ahk-card); stroke: var(--border-strong, var(--border)); stroke-width: 1.25; filter: drop-shadow(0 1px 2px color-mix(in srgb, var(--text-strong, var(--text)) 14%, transparent)); transition: stroke 0.15s ease; }
.ahk-node:hover { stroke: var(--muted); }
.ahk-node[data-state="running"] { stroke: var(--ok, var(--accent)); stroke-width: 1.75; }
.ahk-node[data-state="done"] { fill: color-mix(in srgb, var(--ahk-ground) 50%, var(--ahk-card)); filter: none; }
.ahk-node[data-selected="true"] { stroke: var(--accent); stroke-width: 2.5; }
.ahk-node:focus { outline: none; }
.ahk-node:focus-visible { outline: none; stroke: var(--accent); stroke-width: 3; }
.ahk-mark { pointer-events: none; fill: none; stroke: var(--muted); stroke-width: 1.75; stroke-linecap: round; stroke-linejoin: round; }
.ahk-mark[data-mark="running"] { fill: var(--ok, var(--accent)); stroke: none; }
.ahk-mark[data-mark="idle"] { stroke: var(--text); }
.ahk-ring { pointer-events: none; fill: var(--ok, var(--accent)); opacity: 0; }
.ahk-pulse { animation: ahk-pulse 1.8s ease-out infinite; transform-box: fill-box; transform-origin: center; }
.ahk-appear { animation: ahk-appear 0.5s ease-out both; }
.ahk-label { font-size: 13px; font-weight: 600; fill: var(--text-strong, var(--text)); pointer-events: none; }
.ahk-sublabel { font-size: 11px; fill: var(--ahk-quiet); pointer-events: none; }
.ahk-legend { display: flex; flex-wrap: wrap; align-items: center; gap: 6px 16px; margin: 8px 0 0; padding: 0; list-style: none; font-size: 12px; color: var(--ahk-quiet); }
.ahk-legend li { display: inline-flex; align-items: center; gap: 5px; }
@keyframes ahk-pulse { 0% { transform: scale(1); opacity: 0.55; } 70%, 100% { transform: scale(2.6); opacity: 0; } }
@keyframes ahk-flow { from { stroke-dashoffset: 28; } to { stroke-dashoffset: 0; } }
@keyframes ahk-appear { from { opacity: 0; transform: translateX(-8px); } to { opacity: 1; transform: none; } }
@media (prefers-reduced-motion: reduce) { .ahk-pulse, .ahk-flow, .ahk-appear { animation: none; } .ahk-node { transition: none; } }
`, af = "\n@container ahk-frame (max-width: 759px) {\n  .ahk-shell { flex-direction: column; }\n  .ahk-nav { flex: none; padding: 6px 12px; border-right: 0; border-bottom: 1px solid var(--ahk-line); }\n  .ahk-nav ul { display: flex; flex-wrap: wrap; align-items: center; gap: 2px; }\n  .ahk-nav li + li { margin-top: 0; }\n  .ahk-nav .ahk-navopen { display: contents; }\n  .ahk-nav .ahk-navsub { order: 1; flex-basis: 100%; box-sizing: border-box; padding: 2px 4px; border-radius: 8px; background: var(--ahk-inset); color: var(--text); }\n  .ahk-navhead { display: block; padding: 0 4px; font-size: 12px; color: var(--ahk-quiet); }\n  .ahk-nav .ahk-navitem { width: auto; padding: 7px 8px 10px; }\n  .ahk-nav .ahk-navitem[aria-current=\"page\"] { padding: 7px 8px; border-left: 0; border-bottom: 3px solid var(--accent); border-radius: 8px 8px 0 0; }\n  .ahk-navsub .ahk-navitem:not([aria-current]):hover { background: var(--ahk-card); color: var(--text-strong, var(--text)); }\n}\n@media (max-height: 479px) {\n  @container ahk-frame (max-width: 759px) { .ahk-nav { max-height: 40%; } }\n}\n@container ahk-page (max-width: 719px) { .ahk-layout { grid-template-columns: minmax(0, 1fr); } }\n", of = "agent-harness-kit:project";
function sf() {
	try {
		return window.localStorage.getItem(of) ?? "";
	} catch {
		return "";
	}
}
function cf() {
	let t = k(), r = e.useAppApi(), a = u(() => y(r), [r]), c = u(() => te(r), [r]), [p, g] = f(sf), [_, v] = f(!1), [b, x] = f(""), w = d(null), [T, E] = f("live"), D = cc(), O = ti(c, T === "factory"), A = d(null), j = d(null), [M, N] = f(null), [P, F] = f(null), [I, z] = f(null), [B, ee] = f(""), [V, H] = f(null), ne = C("APP_SDK_LEVEL") ?? 0, re = u(() => ne >= 23 ? di(r) : null, [r, ne]), ie = ne >= 7 ? C("ProjectPicker") : void 0, ae = C("useAppInfo")?.()?.version, U = o(async () => {
		F(null);
		try {
			let e = await a.agents(p);
			N(e), ee((t) => t || String(e.dormant_days)), z((t) => t ? e.agents.find((e) => e.name === t.name && e.origin === t.origin) ?? null : null);
		} catch (e) {
			F(e ?? /* @__PURE__ */ Error("unknown"));
		}
	}, [a, p]);
	s(() => {
		U();
	}, [U]);
	let W = (e) => {
		e === "factory" && T === "factory" && D.go("list"), E(e), v(!1);
	};
	l(() => {
		j.current && (j.current.scrollTop = 0);
	}, [T, D.page]);
	let G = (e) => {
		g(e), v(!1), z(null), N(null);
		try {
			e ? window.localStorage.setItem(of, e) : window.localStorage.removeItem(of);
		} catch {}
	}, oe = (e) => {
		e.preventDefault(), b.trim() && G(b.trim());
	}, se = async (e) => {
		e.preventDefault(), H(null);
		let t = Number(B);
		try {
			let e = await a.saveSettings(Number.isInteger(t) ? t : -1);
			ee(String(e.dormant_days)), H({ saved: !0 }), await U();
		} catch (e) {
			H({ thrown: e });
		}
	}, ce = u(() => new Set((M?.agents ?? []).map((e) => e.name)), [M]);
	return /* @__PURE__ */ h("div", {
		className: "ahk-root",
		children: [
			/* @__PURE__ */ m("style", { children: rf }),
			/* @__PURE__ */ m("style", { children: af }),
			/* @__PURE__ */ m(i, {
				title: t.title,
				subtitle: t.subtitle,
				actions: /* @__PURE__ */ h("a", {
					className: "ahk-request",
					href: function(e) {
						let t = new URLSearchParams({ template: "request.yml" });
						return e && t.set("version", e), `${ed}?${t}`;
					}(ae),
					target: "_blank",
					rel: "noopener noreferrer",
					"data-testid": "request-link",
					children: [t.request.label, /* @__PURE__ */ m("span", {
						className: "ahk-hidden",
						children: t.request.newWindow
					})]
				})
			}),
			ie && T !== "factory" ? /* @__PURE__ */ m(ie, {
				open: _,
				onOpenChange: v,
				anchorRef: w,
				startPath: p,
				onSelect: G
			}) : null,
			/* @__PURE__ */ m("div", {
				className: "ahk-frame",
				ref: A,
				children: /* @__PURE__ */ h("div", {
					className: "ahk-shell",
					children: [/* @__PURE__ */ m(nd, {
						words: t,
						factoryWords: at(t),
						view: T,
						page: D.page,
						waiting: O,
						onView: W,
						onPage: D.go
					}), /* @__PURE__ */ h("div", {
						className: "ahk-page",
						ref: j,
						children: [
							T === "factory" ? /* @__PURE__ */ m("p", {
								className: "ahk-bar ahk-note ahk-topbar",
								"data-testid": "factory-bar",
								children: t.factoryBar
							}) : /* @__PURE__ */ h("div", {
								className: "ahk-bar ahk-topbar",
								children: [
									/* @__PURE__ */ m("span", {
										className: "ahk-path ahk-grow",
										"data-testid": "project-path",
										children: p || t.project.none
									}),
									ie ? /* @__PURE__ */ m(n, {
										ref: w,
										onClick: () => v(!0),
										"data-testid": "project-pick",
										children: t.project.pick
									}) : /* @__PURE__ */ h("form", {
										className: "ahk-bar",
										onSubmit: oe,
										children: [/* @__PURE__ */ h("label", {
											className: "ahk-note",
											children: [t.project.typed, /* @__PURE__ */ m("input", {
												type: "text",
												value: b,
												onChange: (e) => x(e.target.value),
												"data-testid": "project-input"
											})]
										}), /* @__PURE__ */ m(n, {
											type: "submit",
											children: t.project.open
										})]
									}),
									p ? /* @__PURE__ */ m(n, {
										onClick: () => G(""),
										"data-testid": "project-clear",
										children: t.project.clear
									}) : null,
									/* @__PURE__ */ h("form", {
										className: "ahk-bar",
										onSubmit: se,
										"data-testid": "settings-form",
										children: [
											/* @__PURE__ */ h("label", {
												className: "ahk-note",
												title: t.settings.hint,
												children: [
													t.settings.dormantDays,
													" ",
													/* @__PURE__ */ m("input", {
														type: "number",
														min: 1,
														max: 3650,
														value: B,
														onChange: (e) => ee(e.target.value),
														style: { width: 72 },
														"data-testid": "settings-days"
													})
												]
											}),
											/* @__PURE__ */ m(n, {
												type: "submit",
												"data-testid": "settings-save",
												children: t.settings.save
											}),
											V ? /* @__PURE__ */ m("span", {
												className: "ahk-note",
												role: "status",
												children: "saved" in V ? t.settings.saved : S(V.thrown, t).message
											}) : null
										]
									})
								]
							}),
							/* @__PURE__ */ m("section", {
								"aria-label": t.tabs.live,
								hidden: T !== "live",
								children: /* @__PURE__ */ m(uu, {
									client: a,
									project: p,
									shown: T === "live"
								})
							}),
							/* @__PURE__ */ m("section", {
								"aria-label": t.tabs.factory,
								hidden: T !== "factory",
								children: /* @__PURE__ */ m(oc, {
									client: c,
									approvals: re,
									place: D,
									useWords: k,
									shown: T === "factory"
								})
							}),
							/* @__PURE__ */ h("section", {
								"aria-label": t.tabs.agents,
								hidden: T !== "agents",
								children: [
									P ? /* @__PURE__ */ h("p", {
										className: "ahk-notice",
										"data-tone": "error",
										role: "alert",
										children: [
											S(P, t).message,
											" ",
											/* @__PURE__ */ m(n, {
												onClick: () => void U(),
												children: t.reload
											})
										]
									}) : null,
									!M && !P ? /* @__PURE__ */ m("p", {
										className: "ahk-muted",
										children: t.loading
									}) : null,
									M ? /* @__PURE__ */ h("div", {
										className: "ahk-layout",
										children: [/* @__PURE__ */ m(R, {
											rows: M.agents,
											problems: M.problems,
											project: p,
											selected: I?.name ?? null,
											onSelect: z
										}), I ? /* @__PURE__ */ m(L, {
											client: a,
											row: I,
											project: p,
											onSaved: () => void U(),
											onTags: (e) => {
												if (!I) return;
												let t = {
													...I,
													tags: e
												};
												z(t), N((e) => e && {
													...e,
													agents: e.agents.map((e) => e.name === t.name && e.origin === t.origin ? t : e)
												});
											}
										}, `${I.origin}:${I.path || I.name}`) : null]
									}) : null
								]
							}),
							/* @__PURE__ */ m("section", {
								"aria-label": t.tabs.spend,
								hidden: T !== "spend",
								children: /* @__PURE__ */ m(sd, {
									client: a,
									project: p,
									shown: T === "spend",
									known: ce,
									onOpen: (e) => {
										let t = M?.agents.find((t) => t.name === e);
										t && (z(t), W("agents"), A.current?.querySelector("#ahk-nav-agents")?.focus());
									}
								})
							}),
							/* @__PURE__ */ m("section", {
								"aria-label": t.tabs.kit,
								hidden: T !== "kit",
								children: T === "kit" || M ? /* @__PURE__ */ m(el, {
									client: a,
									onInstalled: () => void U()
								}) : null
							})
						]
					})]
				})
			})
		]
	});
}
export { cf as default };
