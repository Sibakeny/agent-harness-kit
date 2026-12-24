import * as e from "@kirocrew/app-sdk";
import { Badge as t, Btn as n, MarkdownRenderer as r, PageHeader as i } from "@kirocrew/app-sdk/ui";
import { Fragment as a, forwardRef as o, useCallback as s, useEffect as c, useId as l, useLayoutEffect as u, useMemo as d, useRef as f, useState as p } from "react";
import { Fragment as m, jsx as h, jsxs as g } from "react/jsx-runtime";
// src/api.ts
var _ = "/apps/agent-harness-kit/api", v = "/api/agents/templates", y = "/api/agents/detail";
function b(e) {
	let t = (e) => {
		let t = Object.fromEntries(Object.entries(e).filter(([, e]) => e !== "")), n = new URLSearchParams(t).toString();
		return n ? `?${n}` : "";
	}, n = (t, n) => e.patch(`${y}/${encodeURIComponent(t)}`, n), r = (n, r) => e.get(`${_}/agents/detail${t({
		path: n,
		project: r
	})}`);
	return {
		agents(n) {
			return e.get(`${_}/agents${t({ project: n })}`);
		},
		detail: r,
		async edit(t, i, a, o) {
			let s = await e.post(`${_}/agents/edit`, o ? {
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
			if (!x(c, a)) throw Object.assign(/* @__PURE__ */ Error("saved differently"), {
				status: 0,
				body: JSON.stringify({ error: "saved_differently" })
			});
			return c;
		},
		async tags() {
			return (await e.get(`${_}/tags`))?.tags ?? {};
		},
		async setTags(t, n) {
			return (await e.post(`${_}/tags`, {
				name: t,
				tags: n
			}))?.tags ?? {};
		},
		activity(n, r, i = "recent") {
			return e.get(`${_}/activity${t({
				project: n,
				since: r ?? "",
				show: i === "all" ? "all" : ""
			})}`);
		},
		async kit() {
			let t = await e.get(`${_}/kit`);
			return Array.isArray(t?.agents) ? t.agents : [];
		},
		async plan(n) {
			let r = await e.get(`${_}/kit/plan${t({ names: n.join(",") })}`);
			return Array.isArray(r?.files) ? r.files : [];
		},
		async install(t, i) {
			let { files: a, skipped: o, refused: s } = await e.post(`${_}/kit/prepare`, {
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
					o || await e.post(v, {
						name: t,
						description: s.description
					}), await n(t, s);
				} catch (e) {
					c.failed.push(S(e) === "control_plane_not_declarable" ? {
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
					x(await r(i, ""), s) ? c.written.push({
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
			return e.get(`${_}/spend${t({
				project: n,
				days: String(r)
			})}`);
		},
		settings() {
			return e.get(`${_}/settings`);
		},
		saveSettings(t) {
			return e.post(`${_}/settings`, { dormant_days: t });
		}
	};
}
function x(e, t) {
	let n = ["description", "prompt"].every((n) => t[n] === void 0 || e[n] === t[n]), r = t.tools === void 0 || e.tools.length === t.tools.length && t.tools.every((t, n) => e.tools[n] === t);
	return n && r;
}
function S(e) {
	try {
		let t = JSON.parse(String(e?.body ?? ""));
		return typeof t.code == "string" ? t.code : "";
	} catch {
		return "";
	}
}
function C(e, t) {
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
// src/Screen.tsx
function w({ title: e, intro: t, actions: n, children: r, supplement: i, dock: a, ...o }) {
	return /* @__PURE__ */ g("div", {
		className: "ahk-screen",
		...o,
		children: [
			/* @__PURE__ */ g("div", {
				className: "ahk-screen-head",
				children: [/* @__PURE__ */ g("div", {
					className: "ahk-screen-title",
					children: [/* @__PURE__ */ h("h2", { children: e }), typeof t == "string" ? /* @__PURE__ */ h("p", { children: t }) : t]
				}), n ? /* @__PURE__ */ h("div", {
					className: "ahk-screen-actions",
					children: n
				}) : null]
			}),
			/* @__PURE__ */ h("div", {
				className: "ahk-screen-body",
				children: r
			}),
			i ? /* @__PURE__ */ h("div", {
				className: "ahk-screen-more",
				children: i
			}) : null,
			a
		]
	});
}
function T({ children: e, ...t }) {
	return /* @__PURE__ */ h("p", {
		className: "ahk-muted",
		...t,
		children: e
	});
}
function E({ small: e, children: t, ...n }) {
	return /* @__PURE__ */ h("div", {
		className: "ahk-empty",
		"data-size": e ? "small" : void 0,
		...n,
		children: t
	});
}
function D({ role: e = "alert", children: t, ...n }) {
	return /* @__PURE__ */ h("div", {
		className: "ahk-notice ahk-failure",
		"data-tone": "error",
		role: e,
		...n,
		children: t
	});
}
function O({ notice: e, children: t, ...n }) {
	return /* @__PURE__ */ g("div", {
		className: "ahk-dock",
		...n,
		children: [e, /* @__PURE__ */ h("div", {
			className: "ahk-dock-row",
			children: t
		})]
	});
}
// src/hostParts.ts
function k(t) {
	return e[t];
}
function A() {
	let e = k("activeLocale");
	if (typeof e == "function") try {
		let t = e();
		if (typeof t == "string" && t) return t;
	} catch {}
	return typeof navigator < "u" && typeof navigator.language == "string" ? navigator.language : "";
}
var j = () => 0;
function M(e) {
	let t = k("fmtDateTime");
	if (typeof t != "function") return null;
	try {
		let n = t(e);
		return typeof n == "string" && n ? n : null;
	} catch {
		return null;
	}
}
var N = {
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
			pickOne: "行を選ぶと、能力と編集が出ます。",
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
			back: "一覧へ戻る",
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
			intro: "導入先は ~/.kiro/agents/ です。書くファイルと中身を先に見せます。押すまでは何も書きません。",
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
			previewEmpty: "エージェントを選ぶと、書く内容が出ます。",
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
			picked: (e) => `選択中: ${e} 件`,
			skipping: (e) => `うち ${e} 件は飛ばします`,
			seeFiles: "書くファイルを見る",
			messages: "導入の知らせ",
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
			openAgent: "定義を開く",
			openAgentOf: (e) => `（${e}）`,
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
			back: "Back to the list",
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
			intro: "The kit is installed into ~/.kiro/agents/. The files and their contents are shown first. Nothing is written until you press Install.",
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
			previewEmpty: "Select agents to see what would be written.",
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
			picked: (e) => `${e} selected`,
			skipping: (e) => `${e} will be skipped`,
			seeFiles: "See the files to write",
			messages: "Install messages",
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
			openAgent: "Open definition",
			openAgentOf: (e) => ` (${e})`,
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
function P(e) {
	return e.trim().toLowerCase().startsWith("ja") ? "ja" : "en";
}
function F() {
	return function() {
		let e = k("useLanguageGeneration");
		(typeof e == "function" ? e : j)();
	}(), N[P(A())];
}
function I(e, t, n, r = !1) {
	let i = (t) => r ? e.toLocaleTimeString(t, n) : e.toLocaleString(t, n);
	try {
		return i(A() || t.locale);
	} catch {
		return i(t.locale);
	}
}
function L(e, t) {
	if (!e) return t.list.never;
	let n = new Date(e);
	return Number.isNaN(n.getTime()) ? e : M(n) ?? I(n, t, {
		month: "numeric",
		day: "numeric",
		hour: "2-digit",
		minute: "2-digit"
	});
}
function R(e, t, n) {
	try {
		return new Intl.NumberFormat(A() || t.locale, n).format(e);
	} catch {
		return new Intl.NumberFormat(t.locale, n).format(e);
	}
}
function z(e, t) {
	let n = (e) => R(e, t, {
		style: "currency",
		currency: "USD",
		currencyDisplay: "narrowSymbol"
	});
	return e > 0 && e < .01 ? `< ${n(.01)}` : n(e);
}
function B(e, t) {
	let n = (e) => R(e, t, {
		minimumFractionDigits: 2,
		maximumFractionDigits: 2
	});
	return e > 0 && e < .01 ? `< ${n(.01)}` : n(e);
}
function ee(e, t) {
	if (!e) return "";
	let n = new Date(e);
	return Number.isNaN(n.getTime()) ? e : I(n, t, {
		hour: "2-digit",
		minute: "2-digit",
		second: "2-digit"
	}, !0);
}
// src/AgentDetail.tsx
var V = [
	"fs_read",
	"fs_write",
	"execute_bash",
	"grep",
	"glob",
	"web_search",
	"web_fetch",
	"code"
];
function H({ client: e, row: t, project: r, headingRef: i, onSaved: a, onTags: o }) {
	let s = F(), [l, u] = p(null), [d, _] = p(null), [v, y] = p(!1), [b, x] = p({
		description: "",
		model: "",
		prompt: "",
		tools: [],
		extra: ""
	}), [S, w] = p(!1), [O, k] = p(null), [A, j] = p(""), M = f(null), N = f(null), P = f(null), I = f(!1), L = async (n = !1) => {
		n || (_(null), k(null));
		try {
			let n = await e.detail(t.path, r);
			u(n), x({
				description: n.description,
				model: n.model,
				prompt: n.prompt,
				tools: n.tools.filter((e) => V.includes(e)),
				extra: n.tools.filter((e) => !V.includes(e)).join(", ")
			});
		} catch (e) {
			_(e ?? /* @__PURE__ */ Error("unknown"));
		}
	};
	c(() => {
		u(null), y(!1), t.defined && t.path && L();
	}, [t.path, r]), c(() => {
		I.current !== v && (I.current = v, v ? P.current?.focus() : document.activeElement && document.activeElement !== document.body || N.current?.focus());
	}, [v]);
	let R = () => M.current?.scrollIntoView?.({ block: "nearest" });
	c(() => {
		d && R();
	}, [d]), c(() => {
		O && R();
	}, [O]);
	let z = l?.format === "markdown" && l.origin !== "project", B = l !== null && !v && !l.readonly && !z, ee = () => [...b.tools, ...b.extra.split(",").map((e) => e.trim()).filter(Boolean)], H = () => {
		if (!l) return {};
		let e = {};
		b.description !== l.description && (e.description = b.description), b.model !== l.model && (e.model = b.model), b.prompt !== l.prompt && (e.prompt = b.prompt);
		let t = ee();
		return l.format === "json" && JSON.stringify(t) !== JSON.stringify(l.tools) && (e.tools = t), e;
	}, U = async (t) => {
		if (t.preventDefault(), !l) return;
		let n = H();
		if (!Object.keys(n).length) k({ what: "nothing" });
		else {
			w(!0), _(null);
			try {
				let t = await e.edit(l.path, l.version, n, r);
				u(t), y(!1), k({ what: "saved" }), a();
			} catch (e) {
				_(e ?? /* @__PURE__ */ Error("unknown"));
				let t = C(e, s).code;
				(t === "conflict" || t === "saved_differently") && L(!0), t === "saved_differently" && a();
			} finally {
				w(!1);
			}
		}
	}, W = async (e) => {
		e.preventDefault();
		let n = A.trim();
		n && !t.tags.includes(n) && (await G([...t.tags, n]), j(""));
	}, G = async (n) => {
		_(null);
		try {
			o((await e.setTags(t.name, n))[t.name] ?? []);
		} catch (e) {
			_(e ?? /* @__PURE__ */ Error("unknown"));
		}
	};
	return /* @__PURE__ */ g("div", {
		className: "ahk-card",
		"data-testid": "agent-detail",
		children: [
			/* @__PURE__ */ g("div", {
				className: "ahk-agenthead",
				children: [/* @__PURE__ */ g("h2", {
					ref: i,
					tabIndex: -1,
					"data-testid": "agent-heading",
					children: [
						s.detail.heading,
						": ",
						/* @__PURE__ */ h("span", {
							className: "ahk-mono",
							children: t.name
						})
					]
				}), B ? /* @__PURE__ */ h(n, {
					ref: N,
					onClick: () => y(!0),
					"data-testid": "agent-edit",
					children: s.detail.edit
				}) : null]
			}),
			t.path ? /* @__PURE__ */ g("p", {
				className: "ahk-note",
				children: [
					s.detail.pathLabel,
					": ",
					/* @__PURE__ */ h("span", {
						className: "ahk-mono",
						children: t.path
					})
				]
			}) : null,
			/* @__PURE__ */ g("div", {
				ref: M,
				children: [d ? /* @__PURE__ */ h(D, {
					"data-testid": "agent-error",
					children: C(d, s).message
				}) : null, O ? /* @__PURE__ */ h("p", {
					className: "ahk-notice",
					"data-tone": "ok",
					role: "status",
					"data-testid": "agent-said",
					children: s.detail[O.what]
				}) : null]
			}),
			t.defined ? null : /* @__PURE__ */ h(E, {
				small: !0,
				children: s.detail.undefined
			}),
			t.defined && !l && !d ? /* @__PURE__ */ h(T, { children: s.loading }) : null,
			l && !v ? /* @__PURE__ */ g(m, { children: [
				l.readonly ? /* @__PURE__ */ h("p", {
					className: "ahk-notice",
					children: s.detail.readonly
				}) : null,
				z && !l.readonly ? /* @__PURE__ */ h("p", {
					className: "ahk-notice",
					"data-testid": "agent-in-file",
					children: s.errors.edit_in_file
				}) : null,
				/* @__PURE__ */ g("dl", { children: [
					/* @__PURE__ */ h("dt", {
						className: "ahk-note",
						children: s.detail.description
					}),
					/* @__PURE__ */ h("dd", {
						"data-testid": "agent-description",
						children: l.description || s.detail.none
					}),
					/* @__PURE__ */ h("dt", {
						className: "ahk-note",
						children: s.detail.model
					}),
					/* @__PURE__ */ h("dd", {
						className: "ahk-mono",
						children: l.model
					}),
					/* @__PURE__ */ h("dt", {
						className: "ahk-note",
						children: s.detail.tools
					}),
					/* @__PURE__ */ h("dd", { children: l.tools.length ? l.tools.map((e) => /* @__PURE__ */ h("span", {
						className: "ahk-chip ahk-mono",
						children: e
					}, e)) : s.detail.none }),
					/* @__PURE__ */ h("dt", {
						className: "ahk-note",
						children: s.detail.mcp
					}),
					/* @__PURE__ */ h("dd", { children: l.mcp_servers.length ? l.mcp_servers.join(", ") : s.detail.none }),
					/* @__PURE__ */ h("dt", {
						className: "ahk-note",
						children: s.detail.skills
					}),
					/* @__PURE__ */ h("dd", { children: l.skills.length ? l.skills.join(", ") : s.detail.none }),
					/* @__PURE__ */ h("dt", {
						className: "ahk-note",
						children: s.detail.prompt
					}),
					/* @__PURE__ */ h("dd", { children: /* @__PURE__ */ h("pre", {
						className: "ahk-pre",
						children: l.prompt || s.detail.none
					}) })
				] })
			] }) : null,
			l && v ? /* @__PURE__ */ g("form", {
				onSubmit: U,
				"data-testid": "agent-form",
				children: [
					/* @__PURE__ */ g("label", {
						className: "ahk-field",
						children: [s.detail.description, /* @__PURE__ */ h("input", {
							ref: P,
							type: "text",
							value: b.description,
							onChange: (e) => x({
								...b,
								description: e.target.value
							}),
							"data-testid": "agent-field-description"
						})]
					}),
					/* @__PURE__ */ g("label", {
						className: "ahk-field",
						children: [s.detail.model, /* @__PURE__ */ h("input", {
							type: "text",
							value: b.model,
							onChange: (e) => x({
								...b,
								model: e.target.value
							}),
							"data-testid": "agent-field-model"
						})]
					}),
					/* @__PURE__ */ g("label", {
						className: "ahk-field",
						children: [s.detail.prompt, /* @__PURE__ */ h("textarea", {
							value: b.prompt,
							onChange: (e) => x({
								...b,
								prompt: e.target.value
							}),
							"data-testid": "agent-field-prompt"
						})]
					}),
					l.format === "json" ? /* @__PURE__ */ g(m, { children: [/* @__PURE__ */ g("fieldset", {
						className: "ahk-checks",
						children: [/* @__PURE__ */ h("legend", { children: s.detail.tools }), V.map((e) => /* @__PURE__ */ g("label", { children: [/* @__PURE__ */ h("input", {
							type: "checkbox",
							checked: b.tools.includes(e),
							onChange: (t) => x({
								...b,
								tools: t.target.checked ? [...b.tools, e] : b.tools.filter((t) => t !== e)
							}),
							"data-testid": `agent-tool-${e}`
						}), /* @__PURE__ */ h("span", {
							className: "ahk-mono",
							children: e
						})] }, e))]
					}), /* @__PURE__ */ g("label", {
						className: "ahk-field",
						children: [s.detail.otherTool, /* @__PURE__ */ h("input", {
							type: "text",
							value: b.extra,
							onChange: (e) => x({
								...b,
								extra: e.target.value
							}),
							"data-testid": "agent-field-extra"
						})]
					})] }) : /* @__PURE__ */ h("p", {
						className: "ahk-note",
						children: s.detail.markdownTools
					}),
					/* @__PURE__ */ g("div", {
						className: "ahk-foot",
						children: [/* @__PURE__ */ h(n, {
							type: "submit",
							primary: !0,
							busy: S,
							"data-testid": "agent-save",
							children: S ? s.detail.saving : s.detail.save
						}), /* @__PURE__ */ h(n, {
							type: "button",
							onClick: () => void L().then(() => y(!1)),
							"data-testid": "agent-cancel",
							children: s.detail.cancel
						})]
					})
				]
			}) : null,
			/* @__PURE__ */ h("h3", { children: s.detail.tagsHeading }),
			/* @__PURE__ */ h("p", { children: t.tags.map((e) => /* @__PURE__ */ g("span", {
				className: "ahk-chip",
				children: [e, /* @__PURE__ */ h("button", {
					type: "button",
					className: "ahk-chipbtn",
					"aria-label": s.detail.tagRemove(e),
					onClick: () => void G(t.tags.filter((t) => t !== e)),
					"data-testid": `agent-tag-remove-${e}`,
					children: "×"
				})]
			}, e)) }),
			/* @__PURE__ */ g("form", {
				className: "ahk-bar",
				onSubmit: W,
				children: [/* @__PURE__ */ h("input", {
					type: "text",
					value: A,
					maxLength: 32,
					placeholder: s.detail.tagPlaceholder,
					"aria-label": s.detail.tagPlaceholder,
					onChange: (e) => j(e.target.value),
					"data-testid": "agent-tag-input"
				}), /* @__PURE__ */ h(n, {
					type: "submit",
					"data-testid": "agent-tag-add",
					children: s.detail.tagAdd
				})]
			}),
			/* @__PURE__ */ h("p", {
				className: "ahk-note",
				children: s.detail.tagsNote
			})
		]
	});
}
var U = o(function({ rows: e, problems: n, project: r, selected: i, onSelect: a }, o) {
	let s = F(), [c, l] = p(""), [u, f] = p(""), m = d(() => Array.from(new Set(e.map((e) => e.origin))).sort(), [e]), _ = d(() => Array.from(new Set(e.flatMap((e) => e.tags))).sort(), [e]), v = (e) => i?.name === e.name && i.origin === e.origin, y = e.filter((e) => (!c || e.origin === c) && (!u || e.tags.includes(u)));
	return /* @__PURE__ */ g("div", {
		className: "ahk-card",
		ref: o,
		children: [
			/* @__PURE__ */ g("div", {
				className: "ahk-bar",
				children: [
					/* @__PURE__ */ g("label", {
						className: "ahk-note",
						children: [
							s.list.filterOrigin,
							" ",
							/* @__PURE__ */ g("select", {
								className: "ahk-select",
								value: c,
								onChange: (e) => l(e.target.value),
								"data-testid": "agent-filter-origin",
								children: [/* @__PURE__ */ h("option", {
									value: "",
									children: s.list.all
								}), m.map((e) => /* @__PURE__ */ h("option", {
									value: e,
									children: s.origin[e] ?? e
								}, e))]
							})
						]
					}),
					/* @__PURE__ */ g("label", {
						className: "ahk-note",
						children: [
							s.list.filterTag,
							" ",
							/* @__PURE__ */ g("select", {
								className: "ahk-select",
								value: u,
								onChange: (e) => f(e.target.value),
								"data-testid": "agent-filter-tag",
								children: [/* @__PURE__ */ h("option", {
									value: "",
									children: s.list.all
								}), _.map((e) => /* @__PURE__ */ h("option", {
									value: e,
									children: e
								}, e))]
							})
						]
					}),
					e.length ? /* @__PURE__ */ h("span", {
						className: "ahk-note ahk-grow ahk-agents-hint",
						children: s.list.pickOne
					}) : null
				]
			}),
			e.length === 0 ? /* @__PURE__ */ h(E, { children: r ? s.list.emptyInProject : s.list.empty }) : null,
			e.length > 0 ? /* @__PURE__ */ h("div", {
				className: "ahk-scroll",
				role: "region",
				"aria-label": s.list.heading,
				tabIndex: 0,
				children: /* @__PURE__ */ g("table", {
					className: "ahk-table",
					"data-testid": "agent-table",
					children: [/* @__PURE__ */ h("thead", { children: /* @__PURE__ */ g("tr", { children: [
						/* @__PURE__ */ h("th", {
							scope: "col",
							children: s.list.name
						}),
						/* @__PURE__ */ h("th", {
							scope: "col",
							children: s.list.status
						}),
						/* @__PURE__ */ h("th", {
							scope: "col",
							children: s.list.origin
						}),
						/* @__PURE__ */ h("th", {
							scope: "col",
							children: s.list.model
						}),
						/* @__PURE__ */ h("th", {
							scope: "col",
							children: s.list.lastActive
						}),
						/* @__PURE__ */ h("th", {
							scope: "col",
							children: s.list.runs
						}),
						/* @__PURE__ */ h("th", {
							scope: "col",
							children: s.list.tags
						})
					] }) }), /* @__PURE__ */ h("tbody", { children: y.map((e) => {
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
						}(e, s);
						return /* @__PURE__ */ g("tr", {
							"aria-selected": v(e),
							"data-testid": `agent-row-${e.name}`,
							children: [
								/* @__PURE__ */ h("td", { children: /* @__PURE__ */ h("button", {
									type: "button",
									className: "ahk-rowbtn",
									onClick: () => a(e),
									"aria-current": v(e) ? "true" : void 0,
									"data-testid": `agent-open-${e.name}`,
									children: e.name
								}) }),
								/* @__PURE__ */ h("td", {
									className: "ahk-nowrap",
									children: /* @__PURE__ */ h(t, {
										variant: n.variant,
										"data-testid": `agent-state-${e.name}`,
										children: n.label
									})
								}),
								/* @__PURE__ */ h("td", { children: s.origin[e.origin] ?? e.origin }),
								/* @__PURE__ */ h("td", {
									className: "ahk-mono",
									children: e.model
								}),
								/* @__PURE__ */ h("td", {
									className: "ahk-nowrap",
									children: L(e.last_active, s)
								}),
								/* @__PURE__ */ h("td", {
									className: "ahk-nowrap",
									children: e.run_count
								}),
								/* @__PURE__ */ h("td", { children: e.tags.map((e) => /* @__PURE__ */ h("span", {
									className: "ahk-chip",
									children: e
								}, e)) })
							]
						}, `${e.origin}:${e.name}`);
					}) })]
				})
			}) : null,
			/* @__PURE__ */ h("p", {
				className: "ahk-note",
				"data-testid": "ledger-note",
				children: s.list.ledgerNote
			}),
			n.length ? /* @__PURE__ */ g("details", { children: [/* @__PURE__ */ g("summary", {
				className: "ahk-warn",
				children: [
					s.list.problems,
					" (",
					n.length,
					")"
				]
			}), /* @__PURE__ */ h("ul", {
				className: "ahk-mono",
				children: n.map((e) => /* @__PURE__ */ g("li", { children: [
					e.name,
					": ",
					e.reason
				] }, e.name))
			})] }) : null
		]
	});
});
// src/AgentsPanel.tsx
function W({ client: e, inventory: t, project: r, selected: i, opens: a, onOpen: o, onSaved: s, onTags: l }) {
	let u = F(), d = f(null), _ = f(null), v = f(null), [y, b] = p(null), x = i && y?.open !== a ? "detail" : "list";
	return c(() => {
		let e = v.current;
		if (!e || !_.current) return;
		e.focus({ preventScroll: !0 }), e.closest(".ahk-card").scrollTop = 0;
		let t = _.current.closest(".ahk-page");
		t && getComputedStyle(_.current).position !== "sticky" && (t.scrollTop += _.current.getBoundingClientRect().top - t.getBoundingClientRect().top);
	}, [a]), c(() => {
		y && (d.current?.querySelector(".ahk-rowbtn[aria-current=\"true\"]") ?? d.current?.querySelector("select"))?.focus();
	}, [y]), /* @__PURE__ */ g("div", {
		className: "ahk-layout ahk-agents",
		"data-show": x,
		"data-testid": "agents-panel",
		children: [/* @__PURE__ */ h(U, {
			ref: d,
			rows: t.agents,
			problems: t.problems,
			project: r,
			selected: i,
			onSelect: o
		}), i || t.agents.length ? /* @__PURE__ */ h("div", {
			className: "ahk-agentpane",
			ref: _,
			children: i ? /* @__PURE__ */ g(m, { children: [/* @__PURE__ */ h("div", {
				className: "ahk-agentback",
				children: /* @__PURE__ */ h(n, {
					onClick: () => b({ open: a }),
					"data-testid": "agent-back",
					children: u.detail.back
				})
			}), /* @__PURE__ */ h(H, {
				client: e,
				row: i,
				project: r,
				headingRef: v,
				onSaved: s,
				onTags: l
			}, `${i.origin}:${i.path || i.name}`)] }) : /* @__PURE__ */ h(E, {
				"data-testid": "agent-unselected",
				children: u.list.pickOne
			})
		}) : null]
	});
}
// src/factory/api.ts
var G = "/apps/agent-harness-kit/api/factory", K = 65536, q = (e) => new TextEncoder().encode(JSON.stringify(e)).length;
async function J(e) {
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
		requests: () => J(e.get(`${G}/requests`)),
		detail: (t) => e.get(`${G}/requests/detail?${new URLSearchParams({ id: t })}`),
		text: (t, n) => J(e.get(`${G}/requests/text?${new URLSearchParams({
			id: t,
			of: n
		})}`)),
		create: (t) => J(e.post(`${G}/requests`, t)),
		approve: (t, n) => e.post(`${G}/requests/approve`, {
			id: t,
			plan_hash: n
		}),
		resume: (t) => e.post(`${G}/requests/resume`, { id: t }),
		cancel: (t) => e.post(`${G}/requests/cancel`, { id: t }),
		settings: () => J(e.get(`${G}/settings`)),
		saveSettings: (t) => J(e.post(`${G}/settings`, t)),
		status: () => J(e.get(`${G}/status`)),
		actions: () => J(e.get(`${G}/actions`))
	};
}
// src/factoryTypes.ts
var ne = [
	"received",
	"intake",
	"planning",
	"plan_check",
	"awaiting_approval",
	"building",
	"done",
	"needs_attention",
	"cancelled"
], re = [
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
], Y = [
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
], X = ["merge", "squash"], ie = [
	"recorded",
	"changed",
	"unreadable",
	"none"
], ae = String.raw`[\p{Default_Ignorable_Code_Point}\p{Cf}\p{Cn}\0-\x08\x0B-\x1F\x7F-\x9F\u1680\u1878\u2000-\u200A\u2028\u2029\u202F\u205F\u2800\uFFFC]`, Z = [
	String.raw`\r(?=\n)`,
	String.raw`(?<=\p{Extended_Pictographic})\uFE0F`,
	String.raw`(?<=[0-9#*])\uFE0F(?=\u20E3)`,
	String.raw`(?<=[\p{Extended_Pictographic}\p{Emoji_Modifier}]\uFE0F?)\u200D(?=\p{Extended_Pictographic})`,
	String.raw`(?<=\u{1F3F4})\u{E0067}\u{E0062}(?:\u{E0065}\u{E006E}\u{E0067}|\u{E0073}\u{E0063}\u{E0074}|\u{E0077}\u{E006C}\u{E0073})\u{E007F}`
].join("|"), oe = String.raw`[ \t\u00A0\u3000]`, se = String.raw`(?<!${oe})(${oe}{3,}(?=\r?\n|$)|${oe}{200,})`, ce = RegExp(`${se}|(?=${ae})(?:${Z}|(${ae}))`, "gu");
function le(e) {
	let t = 0, n = (e) => typeof e == "string" ? e.replace(ce, (e, n, r) => n === void 0 && r === void 0 ? e : (t += 1, n === void 0 ? `[U+${r.codePointAt(0).toString(16).toUpperCase().padStart(4, "0")}]` : `[blank x${n.length}]`)) : Array.isArray(e) ? e.map(n) : e && typeof e == "object" ? Object.fromEntries(Object.entries(e).map(([e, t]) => [e, n(t)])) : e;
	return {
		value: n(e),
		hidden: t
	};
}
// src/factory/words.ts
var ue = "~/.kiro/crew/apps/agent-harness-kit", de = "https://github.com/Sibakeny/agent-harness-kit#run-the-factory", et = "https://github.com/Sibakeny/agent-harness-kit#before-you-start-it", tt = "https://github.com/Sibakeny/agent-harness-kit#stop-it", nt = "https://github.com/Sibakeny/agent-harness-kit#let-the-roles-start-without-asking", rt = "owner/name", it = (e) => /^[A-Za-z0-9][A-Za-z0-9._-]{0,99}\/[A-Za-z0-9][A-Za-z0-9._-]{0,99}$/.test(e), at = "## What and why\n\n\n## Acceptance criteria\n- \n\n## Pointers\n- \n\n## Out of scope\n- \n", ot = {
	ja: {
		about: "工場のしくみ",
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
			template: at,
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
		about: "How the factory works",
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
			template: at,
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
function st(e) {
	return ot[P(e.locale)];
}
function Q(e, t) {
	return Object.hasOwn(e, t) ? e[t] : t;
}
// src/factory/parts.tsx
var ct = 5e3, lt = 3e4, ut = [
	"received",
	"intake",
	"planning",
	"plan_check",
	"awaiting_approval",
	"building",
	"done"
], dt = [
	"queued",
	"designing",
	"implementing",
	"verifying",
	"preparing_pr",
	"awaiting_ci",
	"reviewing",
	"merging",
	"merged"
], en = {
	intake_started: "intake",
	intake_done: "planning",
	plan_done: "plan_check",
	plan_check_ready: "awaiting_approval",
	plan_check_not_ready: "planning",
	approved: "building"
}, tn = {
	ci_red_repeatedly: "awaiting_ci",
	review_not_ready_twice: "reviewing",
	verify_failed_repeatedly: "verifying",
	merge_failed_repeatedly: "merging",
	ci_red: "awaiting_ci",
	review_not_ready: "reviewing",
	verify_failed: "verifying",
	merge_failed: "merging"
}, nn = {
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
function rn(e) {
	return ne.includes(e) ? e === "needs_attention" ? "warn" : e === "awaiting_approval" ? "aim" : e === "done" ? "ok" : e === "cancelled" || e === "received" ? "muted" : "plain" : "unknown";
}
function an({ name: e, table: t, tone: n, testId: r }) {
	return /* @__PURE__ */ h("span", {
		className: "ahk-f-state",
		"data-tone": n,
		"data-state": e,
		"data-testid": r,
		children: Q(t, e)
	});
}
function on({ path: e, names: t, at: n, failed: r, off: i, moving: a, idle: o, size: s = "small", label: c, words: l, atName: u, showNames: d, testId: f }) {
	let p = (r) => r === n && u || Q(t, e[r]), m = n < 0 ? c : `${c}: ${r ? l.steps.stoppedAt(p(n)) : i ? l.steps.cancelledAt(p(n)) : l.steps.stepOf(n + 1, e.length, p(n))}`;
	return /* @__PURE__ */ h("ol", {
		className: "ahk-f-steps",
		"data-size": s,
		"aria-label": m,
		"data-testid": f,
		children: e.map((t, s) => {
			let c = s === n, l = c && s === e.length - 1 && !r && !i, u = c && !r && !i && !l;
			return /* @__PURE__ */ g("li", {
				"data-done": s < n || l || void 0,
				"data-current": u ? "true" : void 0,
				"data-moving": u && a || void 0,
				"data-idle": u && o || void 0,
				"data-failed": c && r ? "true" : void 0,
				"data-off": c && i ? "true" : void 0,
				"aria-current": c ? "step" : void 0,
				title: p(s),
				children: [/* @__PURE__ */ h("span", {
					className: "ahk-f-step",
					"aria-hidden": "true"
				}), d ? /* @__PURE__ */ h("span", {
					className: "ahk-f-stepname",
					"aria-hidden": "true",
					children: p(s)
				}) : null]
			}, t);
		})
	});
}
function sn(e) {
	let t = "received";
	for (let { kind: n } of e.events) n === "input_changed" ? t = t === "received" || t === "building" ? t : "intake" : Object.hasOwn(en, n) && (t = en[n]);
	return t;
}
function cn({ request: e, words: t, size: n, showNames: r, testId: i }) {
	let { state: a, attention: o } = e, s = a === "needs_attention", c = a === "cancelled", l = c ? sn(e) : s ? o?.reason === "plan_not_ready_twice" ? "plan_check" : o?.resume_to ?? e.resume_to ?? "building" : a, u = ut.indexOf(l);
	return /* @__PURE__ */ h(on, {
		path: ut,
		names: t.requestState,
		at: u,
		failed: s,
		off: c || u < 0,
		moving: e.runs.some(or),
		size: n,
		label: t.steps.label,
		words: t,
		showNames: r,
		testId: i
	});
}
function ln(e, t) {
	let { attention: n, events: r } = t;
	if (n?.unit_id === e.spec.id && Object.hasOwn(tn, n.reason)) return tn[n.reason];
	if (n?.unit_id !== e.spec.id) {
		let t = r.filter((t) => t.unit_id === e.spec.id && Object.hasOwn(tn, t.kind)).at(-1);
		if (t) return tn[t.kind];
	}
	return e.resume_to ?? (e.pr ? "awaiting_ci" : "implementing");
}
function un({ unit: e, request: t, words: n, size: r, showNames: i, testId: a }) {
	let o = e.state === "failed", s = o ? ln(e, t) : e.state, c = e.spec.kind === "ui" || s === "designing" ? dt : dt.filter((e) => e !== "designing"), l = c.indexOf(s === "fixing" ? "implementing" : s);
	return /* @__PURE__ */ h(on, {
		path: c,
		names: n.unitState,
		at: l,
		failed: o,
		off: l < 0,
		moving: t.runs.some((t) => or(t) && t.unit_id === e.spec.id),
		idle: s === "queued",
		size: r,
		label: `${e.spec.id} ${n.steps.label}`,
		words: n,
		atName: s === "fixing" ? n.unitState.fixing : void 0,
		showNames: i,
		testId: a
	});
}
function dn(e, t) {
	let n = e.cost + e.estimated, r = n > 0 ? e.estimated > 0 ? t.spend.about(z(n, t)) : z(n, t) : "", i = e.credits > 0 ? t.spend.inCredits(B(e.credits, t)) : "";
	return r && i ? t.spend.both(r, i) : r || i || t.spend.noAmount;
}
function er(e, t, n) {
	let r = sr(e), i = e.runs.length - t.runs_counted - t.runs_pending;
	return [
		!r && (t.turns > 0 || t.runs_counted > 0 || t.runs_pending > 0) ? n.cost.soFar : "",
		t.runs_pending > 0 ? n.cost.pending(t.runs_pending) : "",
		i > 0 ? n.cost.unknownRuns(i) : "",
		t.unpriced > 0 ? n.cost.unpriced(t.unpriced) : "",
		t.credits > 0 ? n.cost.creditsNotInCeiling : ""
	].filter(Boolean);
}
function tr(e, t) {
	return e == null ? t.list.never : L((/* @__PURE__ */ new Date(e * 1e3)).toISOString(), t);
}
var nr = (e) => e.slice(0, 7);
function rr({ href: e, children: t, words: n, testId: r }) {
	return /^https:\/\//i.test(e) ? /* @__PURE__ */ g("a", {
		className: "ahk-f-link",
		href: e,
		target: "_blank",
		rel: "noopener noreferrer",
		"data-testid": r,
		children: [t, /* @__PURE__ */ h("span", {
			className: "ahk-hidden",
			children: n.list.newWindow
		})]
	}) : /* @__PURE__ */ h("span", {
		"data-testid": r,
		children: t
	});
}
function ir({ texts: e, by: t }) {
	return e.map((e, n) => /* @__PURE__ */ g(a, { children: [n ? t : "", /* @__PURE__ */ h("bdi", {
		dir: "ltr",
		children: e
	})] }, n));
}
var ar = (e) => e.status === "running" || e.status === "starting", or = (e) => e.status === "running", sr = (e) => e.state === "done" || e.state === "cancelled", cr = (e, t) => !!t?.alive && !!t.warnings?.includes("runs_waiting_for_start_approval") && e.status === "starting" && e.note.startsWith("waits for a person to approve its start"), lr = (e, t) => !sr(e) && e.runs.some((e) => cr(e, t)), ur = (e, t) => e.state === "needs_attention" || e.state === "awaiting_approval" || lr(e, t);
function dr(e) {
	return e?.unattended_possible === !1 ? e.approval_mode === "" || e.approval_mode === "auto" ? "start" : "tool" : null;
}
function ei(e) {
	let t = le(e).value, { request: n, cost: r, current: i } = t;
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
function ti(e, { stages: t, unit_id: n }, r, i, a) {
	let o = e.runs.filter(ar);
	if (o.length) return o.map((e) => {
		let t = Q(r.stage, e.stage), n = Date.parse(i) / 1e3 - e.started_at, o = e.status === "running" ? r.now.running(t, e.role, Number.isFinite(n) ? r.time.duration(Math.max(0, n)) : "") : cr(e, a) ? r.now.asking(t, e.role) : r.now.starting(t, e.role);
		return e.unit_id ? r.now.unit(e.unit_id, o) : o;
	}).join(" / ");
	if (e.state === "needs_attention") return r.now.stopped;
	if (t.length) return t.map((e) => r.now.due(Q(r.stage, e), Object.hasOwn(nn, e) ? nn[e] : "")).join(" / ");
	if (e.state === "awaiting_approval") return r.now.awaitingApproval;
	if (e.state === "received") return r.now.received;
	let s = e.units.find((e) => e.spec.id === n) ?? e.units.find((e) => e.state !== "queued" && e.state !== "merged" && e.state !== "failed");
	return s ? r.now.unit(s.spec.id, Q(r.unitState, s.state)) : r.now.nothing;
}
function ni({ text: e, words: t }) {
	let n = function(e, t) {
		return Object.keys(t.phrases).filter((t) => e.includes(t)).map((e) => t.phrases[e]).join(t.hidden.and);
	}(e, t);
	return /* @__PURE__ */ g(m, { children: [/* @__PURE__ */ h("span", {
		className: "ahk-mono",
		children: e
	}), n ? /* @__PURE__ */ g(m, { children: [" · ", n] }) : null] });
}
var ri = ({ reason: e, detail: t }) => !!t && (e !== "ci_red_repeatedly" || t !== "a check is red");
function ii(e, t, n) {
	let r = C(e, n);
	return Object.hasOwn(t.errors, r.code) ? t.errors[r.code] : le(r.message).value;
}
function ai(e, t, n, r = ct) {
	c(() => {
		if (!e) return;
		t();
		let n = window.setInterval(() => void t(), r);
		return () => window.clearInterval(n);
	}, [e, ...n]);
}
function oi() {
	let e = f(0), t = f(0);
	return s(() => {
		let n = ++e.current;
		return () => n < t.current ? !1 : (t.current = n, !0);
	}, []);
}
function si(e, t) {
	let [n, r] = p(null), i = oi();
	return ai(t, async () => {
		let t = i(), n = await e.status().catch(() => null);
		t() && r(n);
	}, [e]), n;
}
function ci(e, t) {
	let [n, r] = p(0), i = oi();
	return ai(!0, async () => {
		if (document.visibilityState === "hidden") return;
		let t = i(), n = (await e.requests().catch(() => null))?.requests ?? [], a = n.length ? await e.status().catch(() => null) : null;
		t() && r(n.filter(({ request: e }) => ur({
			...e,
			runs: e.runs ?? []
		}, a)).length);
	}, [e, t], lt), n;
}
function li(e, t) {
	let [n, r] = p(void 0);
	return ai(t, async () => r(await e.settings().catch(() => null)), [e]), n;
}
function ui({ status: e, words: t, onStatus: r }) {
	return !e || e.alive ? null : /* @__PURE__ */ g("div", {
		className: "ahk-notice ahk-f-stopped",
		"data-tone": "error",
		role: "status",
		"data-testid": "factory-not-running",
		children: [/* @__PURE__ */ h("span", {
			className: "ahk-grow",
			children: t.waiting.notRunning
		}), /* @__PURE__ */ h(n, {
			onClick: r,
			"data-testid": "factory-not-running-status",
			children: t.pages.status
		})]
	});
}
var di = {
	create: {
		id: "ahk-f-start-note-create",
		testId: "factory-create-start-note"
	},
	approve: {
		id: "ahk-f-start-note-approve",
		testId: "factory-detail-start-note"
	}
}, ea = (e, t) => dr(e) === "start" ? di[t].id : void 0;
function ta({ status: e, words: t, where: n }) {
	if (dr(e) !== "start") return null;
	let r = t.startPermission;
	return /* @__PURE__ */ g("div", {
		className: "ahk-notice",
		style: { marginTop: 12 },
		role: "note",
		id: di[n].id,
		"data-testid": di[n].testId,
		children: [
			/* @__PURE__ */ h("p", { children: /* @__PURE__ */ h("strong", { children: r.heading }) }),
			/* @__PURE__ */ h("p", { children: r.every }),
			/* @__PURE__ */ h("p", { children: r[n] }),
			/* @__PURE__ */ h("p", { children: r.keepOpen }),
			/* @__PURE__ */ g("p", { children: [
				r.off,
				" ",
				/* @__PURE__ */ h(rr, {
					href: nt,
					words: t,
					children: r.link
				})
			] }),
			/* @__PURE__ */ h("p", {
				className: "ahk-note",
				children: r.lag
			})
		]
	});
}
function na({ client: e, action: t, words: r, base: i, shown: a = !0, onStatus: o, onSettled: s, children: l }) {
	let [u, d] = p(void 0), [m, _] = p(null), v = u !== void 0, y = si(e, a && !v), b = y !== null && !y.alive, x = f(!1);
	if (ai(a && !v, async () => {
		try {
			let n = await e.actions(), r = n.settled.find((e) => e.action_id === t.id);
			r ? d(r) : n.pending.some((e) => e.id === t.id) || d(null), _(null);
		} catch (e) {
			_(e ?? /* @__PURE__ */ Error("unknown"));
		}
	}, [e, t.id]), c(() => {
		v && !x.current && (x.current = !0, s?.(u ?? null));
	}, [
		v,
		u,
		s
	]), !v) return /* @__PURE__ */ g("div", {
		className: "ahk-f-wait",
		role: "status",
		"aria-live": "polite",
		"data-dead": b ? "true" : void 0,
		"data-testid": "factory-waiting",
		children: [
			/* @__PURE__ */ h("h3", { children: b ? r.waiting.deadHeading : r.waiting.heading }),
			/* @__PURE__ */ h("p", {
				className: b ? void 0 : "ahk-muted",
				children: b ? r.waiting.dead : r.waiting.text
			}),
			b ? /* @__PURE__ */ h("div", {
				className: "ahk-foot",
				children: /* @__PURE__ */ h(n, {
					onClick: o,
					"data-testid": "factory-waiting-status",
					children: r.pages.status
				})
			}) : null,
			/* @__PURE__ */ g("p", {
				className: "ahk-note",
				children: [
					/* @__PURE__ */ h("span", {
						className: "ahk-mono",
						children: r.waiting.actionId(t.id)
					}),
					" · ",
					r.waiting.checking
				]
			}),
			m ? /* @__PURE__ */ h("p", {
				className: "ahk-warn",
				children: ii(m, r, i)
			}) : null,
			l
		]
	});
	let S = u?.ok ?? !1;
	return /* @__PURE__ */ g("div", {
		className: "ahk-notice",
		"data-tone": S ? "ok" : "error",
		role: S ? "status" : "alert",
		"data-testid": "factory-settled",
		"data-ok": S ? "true" : "false",
		children: [/* @__PURE__ */ g("p", { children: [/* @__PURE__ */ h("strong", { children: u ? S ? r.waiting.ok : r.waiting.refused : r.waiting.noLonger }), u ? ` ${Q(r.outcomes, u.code)}` : ""] }), l]
	});
}
// src/factory/approvals.ts
var ra = "/api/approvals", ia = (e) => `spawn:${e}`, aa = (e) => typeof e == "string" ? e : "";
function oa(e) {
	return {
		async questions(t) {
			let n = await e.get(ra);
			if (!Array.isArray(n)) throw Error("the answer is not a list of questions");
			let r = new Set(t.map(ia));
			return n.filter((e) => r.has(aa(e?.id))).map((e) => ({
				id: aa(e.id),
				instance: aa(e.instance),
				source: aa(e.source),
				slot: aa(e.slot),
				text: aa(e.tool),
				input: aa(e.tool_input),
				purpose: aa(e.tool_purpose),
				at: typeof e.ts == "number" ? e.ts : null
			}));
		},
		async allow({ id: t, slot: n, instance: r }, i) {
			let a = new URLSearchParams({
				origin: "coordinator",
				slot: n,
				instance: r
			});
			if ((await e.post(`${ra}/${encodeURIComponent(t)}/approve?${a}`, { response_id: i }))?.ok !== !0) throw Error("the answer does not say that the run was allowed");
		}
	};
}
var sa = () => Array.from(crypto.getRandomValues(/* @__PURE__ */ new Uint8Array(16)), (e) => e.toString(16).padStart(2, "0")).join("");
function ca(e, t, n) {
	if (t.status !== "starting" || !t.ref?.id || t.note.includes("found by the first line of its task")) return null;
	let r = n.filter(({ id: e }) => e === ia(t.ref.id));
	if (r.length !== 1) return null;
	let [i] = r;
	if (i.source !== "subagent" || !i.instance) return null;
	let a = i.text.split("spawn_run(").slice(1).join("spawn_run("), o = `Factory run: ${e.id}/${t.unit_id ?? "-"}/${t.stage}/${t.attempt}`;
	return !a.startsWith(o) || !/^(\s|\)?$)/.test(a.slice(o.length)) ? null : Object.hasOwn(nn, t.stage) && nn[t.stage] === t.role ? i : null;
}
// src/factory/FactoryCreate.tsx
var la = (e, t) => e.replace(/\s+/g, "") === t.replace(/\s+/g, "");
function ua({ client: e, words: t, base: r, shown: i, onOpen: a, onStatus: o }) {
	let [s, l] = p(""), [u, d] = p(t.create.template), [f, _] = p(""), [v, y] = p(null), [b, x] = p(null), [S, C] = p(null), [T, E] = p(null), [O, k] = p(!1), [A, j] = p(null), [M, N] = p(void 0), P = si(e, i);
	c(() => {
		if (!i) return;
		let t = !1;
		return e.settings().then((e) => {
			t || (y(e.repo), E(null));
		}).catch((e) => {
			t || E(e ?? /* @__PURE__ */ Error("unknown"));
		}), () => {
			t = !0;
		};
	}, [e, i]);
	let F = {
		title: s.trim(),
		body: u,
		repo: v || f.trim()
	}, I = (e) => Math.ceil(e / 1024), L = q(F), R = L - K, z = async (n) => {
		if (n.preventDefault(), C(null), !s.trim()) return x("needTitle");
		if (!u.trim()) return x("needBody");
		if (la(u, t.create.template)) return x("needWords");
		if (!F.repo) return x("needRepo");
		if (!it(F.repo)) return x("needRepoForm");
		if (x(null), !(R > 0)) {
			k(!0);
			try {
				let t = await e.create(F);
				j(t.action), N(void 0);
			} catch (e) {
				C(e ?? /* @__PURE__ */ Error("unknown"));
			} finally {
				k(!1);
			}
		}
	};
	return /* @__PURE__ */ h(w, {
		"data-testid": "factory-create",
		title: t.create.heading,
		intro: t.create.intro,
		children: /* @__PURE__ */ g("div", {
			className: "ahk-card",
			children: [
				A ? null : /* @__PURE__ */ h(ui, {
					status: P,
					words: t,
					onStatus: o
				}),
				T ? /* @__PURE__ */ h(D, {
					"data-testid": "factory-create-unread",
					children: ii(T, t, r)
				}) : null,
				A ? /* @__PURE__ */ g(m, { children: [/* @__PURE__ */ h(na, {
					client: e,
					action: A,
					words: t,
					base: r,
					shown: i,
					onStatus: o,
					onSettled: N,
					children: M === void 0 ? null : /* @__PURE__ */ g("div", {
						className: "ahk-foot",
						children: [M?.ok && M.request_id ? /* @__PURE__ */ h(n, {
							primary: !0,
							onClick: () => a(M.request_id),
							"data-testid": "factory-create-open",
							children: t.create.openNew
						}) : null, /* @__PURE__ */ h(n, {
							onClick: () => {
								j(null), N(void 0), l(""), d(t.create.template);
							},
							"data-testid": "factory-create-another",
							children: t.create.another
						})]
					})
				}), /* @__PURE__ */ h(ta, {
					status: P,
					words: t,
					where: "create"
				})] }) : /* @__PURE__ */ g("form", {
					onSubmit: (e) => void z(e),
					"data-testid": "factory-create-form",
					children: [
						/* @__PURE__ */ g("label", {
							className: "ahk-field",
							children: [
								t.create.title,
								/* @__PURE__ */ h("input", {
									type: "text",
									value: s,
									onChange: (e) => l(e.target.value),
									"data-testid": "factory-create-title"
								}),
								/* @__PURE__ */ h("span", {
									className: "ahk-note",
									children: t.create.titleHint
								})
							]
						}),
						/* @__PURE__ */ g("label", {
							className: "ahk-field",
							children: [
								t.create.body,
								/* @__PURE__ */ h("textarea", {
									value: u,
									onChange: (e) => d(e.target.value),
									rows: 14,
									"data-testid": "factory-create-body"
								}),
								/* @__PURE__ */ g("span", {
									className: "ahk-note",
									children: [
										t.create.bodyHint,
										" ",
										/* @__PURE__ */ h("span", {
											"data-testid": "factory-create-size",
											children: t.create.size(I(L), I(K))
										})
									]
								})
							]
						}),
						v ? /* @__PURE__ */ g("div", {
							className: "ahk-field",
							children: [
								t.create.repo,
								/* @__PURE__ */ h("span", {
									className: "ahk-mono ahk-f-fixed",
									"data-testid": "factory-create-repo",
									children: v
								}),
								/* @__PURE__ */ h("span", {
									className: "ahk-note",
									children: t.create.repoHint
								})
							]
						}) : /* @__PURE__ */ g("label", {
							className: "ahk-field",
							children: [
								t.create.repo,
								/* @__PURE__ */ h("input", {
									type: "text",
									value: f,
									onChange: (e) => _(e.target.value),
									"data-testid": "factory-create-repo"
								}),
								/* @__PURE__ */ h("span", {
									className: "ahk-note",
									children: t.create.repoForm
								})
							]
						}),
						/* @__PURE__ */ h(ta, {
							status: P,
							words: t,
							where: "create"
						}),
						b ? /* @__PURE__ */ h(D, {
							"data-testid": "factory-create-missing",
							children: t.create[b]
						}) : null,
						R > 0 ? /* @__PURE__ */ h(D, {
							"data-testid": "factory-create-too-big",
							children: t.create.tooBig(I(R))
						}) : null,
						S ? /* @__PURE__ */ h(D, {
							"data-testid": "factory-create-error",
							children: ii(S, t, r)
						}) : null,
						/* @__PURE__ */ h("div", {
							className: "ahk-foot",
							children: /* @__PURE__ */ h(n, {
								primary: !0,
								type: "submit",
								busy: O,
								"aria-describedby": ea(P, "create"),
								"data-testid": "factory-create-send",
								children: O ? t.create.sending : t.create.send
							})
						})
					]
				})
			]
		})
	});
}
// src/factory/FactoryText.tsx
var da = {
	plan: [
		"requirements.md",
		"design.md",
		"design.json",
		"plan.md",
		"units.json"
	],
	input: ["title", "body"]
}, eo = (e, t) => !!t && da[e].every((e) => Object.hasOwn(t, e)) && Object.values(t).every((e) => typeof e == "string"), to = (e) => (e.match(/\n/g)?.length ?? 0) + +!e.endsWith("\n");
function no(e, t, n, r, i) {
	let [a, o] = p(null), [s, c] = p(null), l = oi(), u = a?.text, f = r !== null && u?.status === "recorded" && u.hash === r, m = f && eo(n, u.parts);
	ai(i && r !== null && !m, async () => {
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
	let h = d(() => m ? Object.entries(u.parts).map(([e, t]) => {
		let { value: n, hidden: r } = le(t);
		return {
			name: e,
			text: n,
			lines: to(n),
			hidden: r
		};
	}) : [], [m, u]), g = (e) => ({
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
	} : s ? g("failed") : f ? g("unreadable") : !u || a.wanted !== r || u.status === "recorded" ? g("reading") : g(ie.includes(u.status) ? u.status : "unreadable");
}
function ro({ of: e, read: t, words: n, base: r }) {
	let { state: i, parts: a, thrown: o } = t, s = `factory-text-${e}`;
	return i === "reading" ? /* @__PURE__ */ h(T, {
		"data-state": i,
		"data-testid": s,
		children: n.text.reading
	}) : i === "recorded" ? /* @__PURE__ */ h("div", {
		"data-state": i,
		"data-testid": s,
		children: a.map(({ name: e, text: t, lines: r, hidden: i }) => {
			let a = Q(n.text.parts, e);
			return /* @__PURE__ */ g("details", {
				className: "ahk-planfile",
				open: !e.endsWith(".json") || i > 0,
				"data-testid": `${s}-${e}`,
				children: [/* @__PURE__ */ g("summary", { children: [
					/* @__PURE__ */ h("strong", { children: a }),
					e.includes(".") && a !== e ? /* @__PURE__ */ g("span", {
						className: "ahk-mono ahk-f-sub",
						children: [" ", e]
					}) : null,
					r > 1 ? /* @__PURE__ */ g("span", {
						className: "ahk-f-sub",
						children: [" ", n.text.lines(r)]
					}) : null,
					i ? /* @__PURE__ */ g("span", {
						className: "ahk-warn",
						children: [" ", n.hidden.count(i)]
					}) : null
				] }), /* @__PURE__ */ h("pre", {
					className: "ahk-pre ahk-f-text",
					role: "region",
					"aria-label": a,
					tabIndex: 0,
					children: t
				})]
			}, e);
		})
	}) : /* @__PURE__ */ h(D, {
		role: "status",
		"data-state": i,
		"data-testid": s,
		children: i === "failed" ? `${ii(o, n, r)} ${n.text.again}` : n.text[e][i]
	});
}
// src/factory/StartApprovals.tsx
var io = "/apps/detail/agent-harness-kit", ao = [
	"allowed",
	"already",
	"notFound"
];
function oo(e, t) {
	let { status: n, code: r } = C(e, t);
	return {
		came: r === "not_approved" ? "notApproved" : n === 403 ? "forbidden" : n === 404 ? "notFound" : n === 409 && r === "already_resolved" ? "already" : "unknown",
		http: n
	};
}
function so(e, t, n, r) {
	let [i, a] = p(null), [o, s] = p(null), c = oi(), l = (e) => !!e && C(e, r).code === "not_approved";
	return ai(n && e !== null && t.length > 0, async () => {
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
function co(e, t, n, r, i, a) {
	let o = (t, n, r, i = 0) => ({
		run: e,
		question: t,
		says: n,
		button: r,
		http: i
	});
	return n && !n.came ? o(n.question, null, "sending") : n?.came && (!t || t.instance === n.question.instance) ? ao.includes(n.came) ? o(n.question, n.came, null) : t ? a ? o(t, "cancelPending", null) : o(t, n.came, "allow", n.http) : r ? o(n.question, "vanished", null) : null : t ? a ? o(t, "cancelPending", null) : o(t, n || i ? "replaced" : null, "allow") : null;
}
function lo({ approvals: e, request: t, status: n, words: r, base: i, shown: a, cancelling: o }) {
	let s = r.approval, c = t.state === "done" || t.state === "cancelled" ? [] : t.runs.filter((e) => e.status === "starting"), { read: l, thrown: d, denied: m } = so(e, c.flatMap((e) => e.ref ? [e.ref.id] : []), a, i), [_, v] = p({}), y = f(/* @__PURE__ */ new Set()), b = f(/* @__PURE__ */ new Map()), x = async (t, n) => {
		let { instance: r } = n;
		if (!e || y.current.has(r)) return;
		y.current.add(r), b.current.has(r) || b.current.set(r, sa());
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
			let { came: t, http: n } = oo(e, i);
			a(t, n);
		} finally {
			y.current.delete(r);
		}
	}, S = (e) => !!e.ref && !!l?.ids.includes(e.ref.id), C = c.flatMap((e) => {
		if (!e.ref) return [];
		let n = ca(t, e, l?.questions ?? []);
		return co(e, n, _[e.ref.id], S(e), !!n && l?.renewed[n.id] === n.instance, o) ?? [];
	}), w = c.filter((e) => !C.some((t) => t.run === e) && lr({
		...t,
		runs: [e]
	}, n)), E = e !== null && !d && w.some((e) => e.ref && !S(e)), O = w.length > 0 && !m && !E, k = (e) => [...e.unit_id ? [e.unit_id] : [], Q(r.stage, e.stage)].join(" · "), A = (e) => `${k(e)} · ${e.role}`, j = (e) => e.map(A).join(r.hidden.and), M = C.filter((e) => e.button === "allow").map((e) => e.run), N = f(null), P = f(null);
	return u(() => {
		let e = P.current;
		e && !e.element.isConnected && (P.current = null, document.activeElement && document.activeElement !== document.body || ((e.box?.isConnected ? e.box.querySelector("[data-says]") : null) ?? N.current)?.focus());
	}), /* @__PURE__ */ g("div", {
		ref: N,
		tabIndex: -1,
		className: "ahk-f-start",
		role: "group",
		"aria-label": s.area,
		onFocus: ({ target: e }) => {
			P.current = {
				element: e,
				box: e.closest(".ahk-f-approve")
			};
		},
		onBlur: ({ target: e }) => {
			document.activeElement !== e && (P.current = null);
		},
		"data-testid": "factory-start",
		children: [
			/* @__PURE__ */ h("span", {
				className: "ahk-hidden",
				role: "status",
				"data-testid": "factory-start-ready",
				children: M.length ? s.ready(j(M)) : ""
			}),
			c.length === 0 ? null : m ? /* @__PURE__ */ h("div", {
				className: "ahk-f-wait",
				role: "status",
				"data-testid": "factory-start-denied",
				children: /* @__PURE__ */ h(uo, { words: r })
			}) : d ? /* @__PURE__ */ h(D, {
				role: "status",
				"data-testid": "factory-start-unread",
				children: C.length ? s.stale : `${s.unread} ${ii(d, r, i)}`
			}) : E ? /* @__PURE__ */ h(T, {
				role: "status",
				"data-testid": "factory-start-reading",
				children: s.reading
			}) : null,
			C.map((e) => /* @__PURE__ */ h(es, {
				box: e,
				place: k(e.run),
				target: A(e.run),
				dead: !!n && !n.alive,
				words: r,
				onAllow: () => void x(e.run.ref.id, e.question)
			}, e.run.ref.id)),
			O ? /* @__PURE__ */ g("div", {
				className: "ahk-f-wait",
				role: "status",
				"data-testid": "factory-detail-start",
				children: [/* @__PURE__ */ h("p", { children: s.fallback }), C.length ? /* @__PURE__ */ h("p", {
					"data-testid": "factory-start-others",
					children: s.noButtonFor(j(w))
				}) : null]
			}) : c.length && !C.length && !m && !E ? /* @__PURE__ */ h("p", {
				className: "ahk-note",
				"data-testid": "factory-detail-start",
				children: r.now.startHint
			}) : null
		]
	});
}
function uo({ words: e }) {
	return /* @__PURE__ */ g("p", { children: [
		e.approval.notApproved,
		" ",
		/* @__PURE__ */ h("a", {
			className: "ahk-f-link",
			href: io,
			children: e.approval.appPage
		})
	] });
}
function es({ box: { run: e, question: t, says: r, http: i, button: a }, place: o, target: s, dead: c, words: u, onAllow: d }) {
	let f = u.approval, p = l(), _ = [
		["question", t.text],
		["input", t.input],
		["purpose", t.purpose]
	].filter(([e, t]) => e === "question" || t).map(([e, t]) => ({
		name: e,
		...le(t)
	})), v = _.reduce((e, t) => e + t.hidden, 0), y = r === "already" || r === "notFound" || r === "forbidden" || r === "notApproved" || r === "unknown";
	return /* @__PURE__ */ g("div", {
		className: "ahk-f-approve",
		role: "group",
		"aria-labelledby": p,
		"data-testid": `factory-start-${e.id}`,
		children: [
			/* @__PURE__ */ h("h3", {
				id: p,
				children: f.heading(o)
			}),
			/* @__PURE__ */ g("dl", {
				className: "ahk-f-facts",
				children: [
					/* @__PURE__ */ h("dt", { children: u.detail.runRole }),
					/* @__PURE__ */ h("dd", {
						className: "ahk-mono",
						children: e.role
					}),
					/* @__PURE__ */ h("dt", { children: u.detail.runStage }),
					/* @__PURE__ */ g("dd", { children: [Q(u.stage, e.stage), e.attempt > 1 ? ` (${u.detail.runAttempt(e.attempt)})` : ""] }),
					e.unit_id ? /* @__PURE__ */ g(m, { children: [/* @__PURE__ */ h("dt", { children: u.detail.eventUnit }), /* @__PURE__ */ h("dd", {
						className: "ahk-mono",
						children: e.unit_id
					})] }) : null
				]
			}),
			v ? /* @__PURE__ */ h("p", {
				className: "ahk-warn",
				"data-testid": `factory-start-hidden-${e.id}`,
				children: u.hidden.count(v)
			}) : null,
			_.map(({ name: t, value: n }) => /* @__PURE__ */ g("div", { children: [/* @__PURE__ */ h("p", {
				className: "ahk-f-ask",
				children: f[t]
			}), /* @__PURE__ */ h("pre", {
				className: "ahk-pre ahk-f-text",
				role: "region",
				"aria-label": `${f[t]}: ${s}`,
				tabIndex: 0,
				"data-testid": `factory-start-${t}-${e.id}`,
				children: /* @__PURE__ */ h("bdi", {
					dir: "ltr",
					children: n
				})
			})] }, t)),
			/* @__PURE__ */ h("p", {
				className: "ahk-note",
				children: f.cut
			}),
			a ? /* @__PURE__ */ h("p", { children: f.final }) : null,
			a && c ? /* @__PURE__ */ h("p", {
				className: "ahk-warn",
				"data-testid": `factory-start-dead-${e.id}`,
				children: f.deadBefore
			}) : null,
			/* @__PURE__ */ h("div", {
				role: "status",
				tabIndex: -1,
				className: "ahk-f-says",
				"data-says": r && !y || void 0,
				"data-testid": `factory-start-says-${e.id}`,
				children: r && !y ? /* @__PURE__ */ h("p", {
					className: "ahk-notice",
					"data-tone": r === "allowed" ? "ok" : void 0,
					children: r === "allowed" && c ? f.allowedDead : f[r]
				}) : null
			}),
			y ? /* @__PURE__ */ h("div", {
				role: "alert",
				tabIndex: -1,
				className: "ahk-notice ahk-f-says",
				"data-tone": "error",
				"data-says": r,
				"data-testid": `factory-start-failed-${e.id}`,
				children: r === "notApproved" ? /* @__PURE__ */ h(uo, { words: u }) : /* @__PURE__ */ g("p", { children: [f[r], r === "unknown" && i ? f.http(i) : ""] })
			}, r) : null,
			a ? /* @__PURE__ */ h("div", {
				className: "ahk-foot",
				children: /* @__PURE__ */ h(n, {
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
var ts = "ended with its outputs in form", ns = 2;
function rs(e) {
	if (/not_ready|failed|timed_out|blocked|cancelled|cost_ceiling|not_possible|unavailable|pr_closed|ci_red|input_changed/.test(e)) return "warn";
	if (/ready|passed|merged|approved|done|green|resumed/.test(e)) return "ok";
}
var is = ({ units: e, plan_units: t }) => e?.length ? e.map((e) => e.spec) : t ?? [], as = {
	review_not_ready_twice: ["review"],
	plan_not_ready_twice: ["plan_check_product", "plan_check_architecture"],
	verify_failed_repeatedly: ["verify", "security"]
};
function os({ attention: e, runs: t }) {
	return (e && Object.hasOwn(as, e.reason) ? as[e.reason] : []).flatMap((n) => t.filter((t) => t.stage === n && t.unit_id === e.unit_id && t.outputs?.length).at(-1)?.outputs ?? []);
}
var ss = (e) => /^[\w@%+=:,./-]+$/.test(e) ? e : `'${e.replaceAll("'", "'\\''")}'`;
function cs(e, t) {
	return e === "person:page" ? t.detail.who.page : e.startsWith("person:") ? t.detail.who.person(e.slice(7)) : e.startsWith("role:") ? t.detail.who.role(e.slice(5)) : e === "factory" || e === "github" || e === "clock" ? t.detail.who[e] : e;
}
function ls({ client: e, approvals: t = null, words: r, base: i, id: o, shown: s, onBack: l, onStatus: u }) {
	let [d, _] = p(null), [v, y] = p(null), [b, x] = p(0), [S, C] = p(null), [w, O] = p(!1), [k, A] = p(null), [j, M] = p(null), N = f(null), P = f(null), [F, I] = p(!1), L = oi(), R = async () => {
		let t = L();
		try {
			let [n, r] = await Promise.all([e.detail(o), e.actions().catch(() => null)]);
			if (!t() || n.request.id !== o) return;
			let i = {
				...ei(n),
				hidden: le(is(n.request)).hidden
			};
			i.outcomes ??= [];
			let { state: a, plan_hash: s } = i.request;
			a === "awaiting_approval" && (P.current && P.current !== s && I(!0), P.current = s);
			let c = r?.pending.find((e) => e.request_id === o);
			c && C((e) => !e || e.outcome !== void 0 && e.action.id !== c.id ? { action: c } : e), r?.pending.some((e) => e.request_id === o && e.kind === N.current) && M(null), _(i), y(null), x(0);
		} catch (e) {
			if (!t()) return;
			y(e ?? /* @__PURE__ */ Error("unknown")), x((e) => e + 1);
		}
	};
	ai(s, R, [e, o]);
	let B = d?.request.state === "awaiting_approval", ee = li(e, s && (B || !!d?.request.edited_after_approval)), V = si(e, s), [H, U] = p({
		plan: !1,
		input: !1
	}), W = no(e, o, "plan", d?.request.plan_hash ?? null, s && (B || H.plan)), G = no(e, o, "input", (d?.request.frozen ?? d?.request.input)?.hash ?? null, s && (B || H.input)), K = f(null), q = f(null), J = f(null);
	c(() => {
		w ? q.current?.focus() : J.current?.focus();
	}, [w]);
	let te = async (e, t) => {
		A(e), N.current = e, M(null), O(!1), I(!1);
		try {
			C({ action: (await t()).action });
		} catch (e) {
			M(e ?? /* @__PURE__ */ Error("unknown"));
		} finally {
			A(null);
		}
	}, ne = async (e) => {
		await R(), C((t) => t && {
			...t,
			outcome: e
		});
	};
	if (v && !d) return /* @__PURE__ */ g("div", {
		className: "ahk-card",
		"data-testid": "factory-detail",
		children: [/* @__PURE__ */ h("div", {
			className: "ahk-f-head",
			children: /* @__PURE__ */ h(n, {
				onClick: l,
				"data-testid": "factory-detail-back",
				children: r.back
			})
		}), /* @__PURE__ */ h(D, {
			"data-testid": "factory-detail-error",
			children: ii(v, r, i)
		})]
	});
	if (!d) return /* @__PURE__ */ h("div", {
		className: "ahk-card",
		"data-testid": "factory-detail",
		children: /* @__PURE__ */ h(T, { children: r.detail.loading })
	});
	let { request: Y, cost: X, current: ie, outcomes: ae } = d, Z = Y.attention, oe = Z && Object.hasOwn(r.attention, Z.reason) ? r.attention[Z.reason] : r.attentionUnknown, se = Y.units.find((e) => e.spec.id === Z?.unit_id)?.pr, ce = !S || S.outcome !== void 0, ue = S?.outcome?.code === "plan_files_changed", de = ue && B && S.action.data.plan_hash === Y.plan_hash, tt = k === "cancel" || S?.action.kind === "cancel" && S.outcome?.ok !== !1, nt = d.folder_path || Y.folder, rt = (e) => `${e.startsWith("record/") ? nt.slice(0, -Y.folder.length - 1) : nt}/${e}`, it = d.folder_path ? os(Y) : [], at = is(Y), ot = Y.frozen ?? Y.input, st = [
		[r.hidden.table, d.hidden],
		[r.text.plan.heading, W.hidden],
		[r.text.input.heading, G.hidden]
	].filter(([, e]) => e > 0), ct = st.reduce((e, [, t]) => e + t, 0), lt = (e) => [
		[r.detail.counts.ci_red, e.ci_red_count],
		[r.detail.counts.not_ready, e.not_ready_count],
		[r.detail.counts.verify_failed, e.verify_failed_count],
		[r.detail.counts.merge_failed, e.merge_failed_count],
		[r.detail.counts.stage_failures, e.stage_failures]
	].filter(([, e]) => e > 0), ut = Date.parse(d.now) / 1e3, dt = (e, t) => (t ?? ut) - e, en = Y.state === "needs_attention" ? Y.attention?.since ?? Y.state_since : Y.state_since, tn = (e) => e.state === "failed" ? e.finished_at ?? e.state_since : e.state_since, nn = (e, t) => typeof t == "number" && Number.isFinite(ut) ? r.detail.inState(e, r.time.duration(Math.max(0, ut - t))) : "", on = Y.units.filter((e) => e.state === "merged");
	return /* @__PURE__ */ g("div", {
		className: "ahk-f-stack",
		"data-testid": "factory-detail",
		children: [
			/* @__PURE__ */ g("div", {
				className: "ahk-card",
				children: [
					ce ? /* @__PURE__ */ h(ui, {
						status: V,
						words: r,
						onStatus: u
					}) : null,
					/* @__PURE__ */ g("div", {
						className: "ahk-f-head ahk-f-headline",
						children: [
							/* @__PURE__ */ h(n, {
								onClick: l,
								"data-testid": "factory-detail-back",
								children: r.back
							}),
							/* @__PURE__ */ g("div", {
								className: "ahk-grow",
								children: [/* @__PURE__ */ h("h2", {
									className: "ahk-f-title",
									title: Y.title,
									"data-testid": "factory-detail-title",
									children: Y.title
								}), /* @__PURE__ */ g("p", {
									className: "ahk-f-sub",
									"data-testid": "factory-detail-source",
									children: [
										Y.source.kind === "issue" && Y.source.issue_number !== null ? /* @__PURE__ */ g(rr, {
											href: Y.source.url,
											words: r,
											children: [
												Y.source.repo,
												" ",
												r.list.issue(Y.source.issue_number)
											]
										}) : /* @__PURE__ */ g(m, { children: [
											r.list.page,
											" · ",
											Y.source.repo
										] }),
										" ",
										"· ",
										/* @__PURE__ */ h("span", {
											className: "ahk-mono",
											children: Y.id
										})
									]
								})]
							}),
							/* @__PURE__ */ h(an, {
								name: Y.state,
								table: r.requestState,
								tone: rn(Y.state),
								testId: "factory-detail-state"
							})
						]
					}),
					/* @__PURE__ */ h(cn, {
						request: Y,
						words: r,
						size: "large",
						showNames: !0,
						testId: "factory-detail-steps"
					}),
					Y.state === "done" ? /* @__PURE__ */ g("p", {
						"data-testid": "factory-detail-summary",
						children: [
							on.length ? r.detail.donePulls(on.length) : "",
							dn(X, i) === i.spend.noAmount ? "" : ` ${r.detail.doneCost(dn(X, i))}`,
							typeof Y.state_since == "number" ? ` ${r.detail.doneTook(r.time.duration(Math.max(0, Y.state_since - Y.created_at)))}` : "",
							on.map(({ spec: e, pr: t }) => t ? /* @__PURE__ */ g(a, { children: [" · ", /* @__PURE__ */ h(rr, {
								href: t.url,
								words: r,
								testId: `factory-summary-pr-${e.id}`,
								children: r.list.pr(t.number)
							})] }, e.id) : null)
						]
					}) : /* @__PURE__ */ g(m, { children: [Y.state === "cancelled" ? null : /* @__PURE__ */ g("p", {
						className: "ahk-muted",
						"data-testid": "factory-detail-now",
						children: [
							r.list.now,
							": ",
							ti(Y, ie, r, d.now, V)
						]
					}), nn("", en) ? /* @__PURE__ */ h("p", {
						className: "ahk-muted",
						"data-testid": "factory-detail-since",
						children: nn(Q(r.requestState, Y.state), en)
					}) : null] }),
					/* @__PURE__ */ h(lo, {
						approvals: t,
						request: Y,
						status: V,
						words: r,
						base: i,
						shown: s,
						cancelling: tt
					}),
					Z ? /* @__PURE__ */ g("div", {
						className: "ahk-f-attention",
						role: "alert",
						"data-testid": "factory-detail-attention",
						"data-reason": Z.reason,
						children: [
							/* @__PURE__ */ g("h3", { children: [
								r.detail.attentionHeading,
								": ",
								oe.what
							] }),
							oe === r.attentionUnknown ? /* @__PURE__ */ h("p", {
								className: "ahk-mono",
								children: Z.reason
							}) : null,
							/* @__PURE__ */ g("p", {
								className: "ahk-f-sub",
								children: [
									r.detail.attentionSince(tr(Z.since, i)),
									Z.unit_id ? ` · ${r.detail.attentionUnit(Z.unit_id)}` : "",
									" · ",
									r.detail.attentionResumeTo(Q(r.requestState, Z.resume_to))
								]
							}),
							ri(Z) ? /* @__PURE__ */ g("p", {
								"data-testid": "factory-detail-why",
								children: [
									/* @__PURE__ */ g("strong", { children: [r.detail.attentionDetail, ":"] }),
									" ",
									/* @__PURE__ */ h(ni, {
										text: Z.detail,
										words: r
									})
								]
							}) : null,
							/* @__PURE__ */ g("p", {
								"data-testid": "factory-detail-before",
								children: [
									/* @__PURE__ */ g("strong", { children: [r.detail.attentionBefore, ":"] }),
									" ",
									Y.source.kind === "page" && oe.beforeFromPage || oe.before
								]
							}),
							oe.readme ? /* @__PURE__ */ h("p", { children: /* @__PURE__ */ h(rr, {
								href: et,
								words: r,
								testId: "factory-detail-readme",
								children: oe.readme
							}) }) : null,
							it.length ? /* @__PURE__ */ g("div", {
								"data-testid": "factory-detail-files",
								children: [/* @__PURE__ */ g("strong", { children: [r.detail.attentionFiles, ":"] }), it.map((e) => /* @__PURE__ */ h("div", {
									className: "ahk-mono",
									children: ss(rt(e))
								}, e))]
							}) : null,
							se ? /* @__PURE__ */ g("p", { children: [
								/* @__PURE__ */ g("strong", { children: [r.detail.attentionPr, ":"] }),
								" ",
								/* @__PURE__ */ h(rr, {
									href: se.url,
									words: r,
									testId: "factory-detail-attention-pr",
									children: r.list.pr(se.number)
								})
							] }) : null,
							ce ? /* @__PURE__ */ g("div", {
								className: "ahk-foot",
								children: [Z.actions.includes("resume") ? /* @__PURE__ */ h(n, {
									primary: !0,
									busy: k === "resume",
									onClick: () => void te("resume", () => e.resume(o)),
									"data-testid": "factory-detail-resume",
									children: k === "resume" ? r.detail.working : r.detail.resume
								}) : null, Z.actions.includes("cancel") ? or() : null]
							}) : null
						]
					}) : null,
					B ? /* @__PURE__ */ g(m, { children: [
						/* @__PURE__ */ g("div", {
							className: "ahk-f-head ahk-f-planhead",
							children: [/* @__PURE__ */ h("h2", {
								className: "ahk-grow",
								"data-testid": "factory-detail-plan-heading",
								children: r.detail.plan
							}), /* @__PURE__ */ h(n, {
								onClick: () => K.current?.focus(),
								"data-testid": "factory-detail-to-approval",
								children: r.detail.toApproval
							})]
						}),
						ln(),
						/* @__PURE__ */ h("h3", { children: r.text.plan.heading }),
						/* @__PURE__ */ h(ro, {
							of: "plan",
							read: W,
							words: r,
							base: i
						}),
						ot ? sn("input", G) : null,
						/* @__PURE__ */ g("div", {
							ref: K,
							tabIndex: -1,
							className: "ahk-f-approve",
							role: "region",
							"aria-label": r.requestState.awaiting_approval,
							"data-testid": "factory-detail-approve-box",
							children: [
								/* @__PURE__ */ h("h3", { children: r.requestState.awaiting_approval }),
								F && S?.outcome?.code !== "plan_changed" ? /* @__PURE__ */ h("p", {
									className: "ahk-warn",
									role: "alert",
									"data-testid": "factory-detail-plan-changed",
									children: r.detail.planChanged
								}) : null,
								/* @__PURE__ */ h("p", { children: r.detail.approveNote(at.length) }),
								ct > 0 ? /* @__PURE__ */ h("p", {
									className: "ahk-warn",
									role: "alert",
									"data-testid": "factory-detail-hidden",
									children: r.hidden.found(ct, st.map(([e, t]) => `${e} ${t}`).join(r.hidden.and))
								}) : null,
								ot && G.state !== "recorded" && G.state !== "reading" ? /* @__PURE__ */ h("p", {
									className: "ahk-warn",
									"data-testid": "factory-detail-input-unread",
									children: r.hidden.inputUnread
								}) : null,
								ee === void 0 ? null : /* @__PURE__ */ h("p", { children: ee === null ? r.detail.approveCeilingUnread : r.detail.approveCeiling(z(ee.cost_ceiling_usd, i)) }),
								/* @__PURE__ */ h(ta, {
									status: V,
									words: r,
									where: "approve"
								}),
								b >= ns ? /* @__PURE__ */ h("p", {
									className: "ahk-warn",
									"data-testid": "factory-detail-plan-unread",
									children: r.detail.planUnread
								}) : W.hash === null ? /* @__PURE__ */ h("p", {
									className: "ahk-warn",
									"data-testid": "factory-detail-text-first",
									children: r.detail.textFirst
								}) : null,
								ce ? /* @__PURE__ */ g("div", {
									className: "ahk-foot",
									children: [W.hash !== null && b < ns && !de ? /* @__PURE__ */ h(n, {
										primary: !0,
										busy: k === "approve",
										onClick: () => void te("approve", () => e.approve(o, W.hash)),
										"aria-describedby": ea(V, "approve"),
										"data-testid": "factory-detail-approve",
										children: k === "approve" ? r.detail.approving : r.detail.approvePlan
									}, W.hash) : null, or()]
								}) : null
							]
						})
					] }) : null,
					Y.edited_after_approval ? /* @__PURE__ */ h("p", {
						className: "ahk-notice",
						"data-tone": "error",
						role: "status",
						"data-testid": "factory-detail-edited",
						children: r.detail.editedAfterApproval(ee?.labels?.trigger || null)
					}) : null,
					!Z && !B && Y.state !== "done" && Y.state !== "cancelled" && ce ? /* @__PURE__ */ h("div", {
						className: "ahk-foot",
						children: or()
					}) : null,
					w ? /* @__PURE__ */ g("div", {
						ref: q,
						tabIndex: -1,
						className: "ahk-notice",
						"data-tone": "error",
						role: "alertdialog",
						"aria-label": r.detail.cancel,
						"data-testid": "factory-detail-cancel-ask",
						children: [/* @__PURE__ */ h("p", { children: r.detail.cancelConfirm }), /* @__PURE__ */ g("div", {
							className: "ahk-foot",
							children: [/* @__PURE__ */ h(n, {
								danger: !0,
								busy: k === "cancel",
								onClick: () => void te("cancel", () => e.cancel(o)),
								"data-testid": "factory-detail-cancel-yes",
								children: r.detail.cancelYes
							}), /* @__PURE__ */ h(n, {
								onClick: () => O(!1),
								"data-testid": "factory-detail-cancel-no",
								children: r.detail.cancelNo
							})]
						})]
					}) : null,
					j ? /* @__PURE__ */ h(D, {
						"data-testid": "factory-detail-press-error",
						children: ii(j, r, i)
					}) : null,
					S && (!ue || de) ? /* @__PURE__ */ h(na, {
						client: e,
						action: S.action,
						words: r,
						base: i,
						shown: s,
						onStatus: u,
						onSettled: (e) => void ne(e)
					}, S.action.id) : null,
					v ? /* @__PURE__ */ h(D, {
						"data-testid": "factory-detail-error",
						children: ii(v, r, i)
					}) : null
				]
			}),
			/* @__PURE__ */ g("div", {
				className: "ahk-f-two",
				children: [/* @__PURE__ */ g("div", {
					className: "ahk-card",
					children: [
						/* @__PURE__ */ h("h2", { children: r.cost.heading }),
						/* @__PURE__ */ h("p", {
							className: "ahk-f-big",
							"data-testid": "factory-detail-cost",
							children: dn(X, i)
						}),
						/* @__PURE__ */ h("p", {
							className: "ahk-note",
							children: [r.cost.turns(X.turns), r.cost.runs(X.runs_counted)].join(" · ")
						}),
						er(Y, X, r).map((e) => /* @__PURE__ */ h("p", {
							className: "ahk-note",
							"data-testid": "factory-detail-cost-note",
							children: e
						}, e)),
						X.estimated > 0 ? /* @__PURE__ */ h("p", {
							className: "ahk-note",
							children: i.spend.estimatedNote(z(X.estimated, i))
						}) : null,
						/* @__PURE__ */ h("p", {
							className: "ahk-note",
							children: r.cost.ceilingNote
						})
					]
				}), /* @__PURE__ */ g("div", {
					className: "ahk-card",
					children: [
						/* @__PURE__ */ h("h2", { children: r.detail.approval }),
						Y.approval ? /* @__PURE__ */ h("p", {
							"data-testid": "factory-detail-approval",
							children: r.detail.approvedBy(Y.approval.by, Q(r.via, Y.approval.via), tr(Y.approval.at, i))
						}) : /* @__PURE__ */ h(E, {
							small: !0,
							"data-testid": "factory-detail-approval",
							children: r.detail.approvalNone
						}),
						/* @__PURE__ */ h("h3", { children: Y.frozen ? r.detail.frozen : r.detail.input }),
						ot ? /* @__PURE__ */ g("dl", {
							className: "ahk-f-facts",
							"data-testid": "factory-detail-input",
							children: [
								/* @__PURE__ */ h("dt", { children: r.detail.folder }),
								/* @__PURE__ */ h("dd", {
									className: "ahk-mono",
									children: rt(ot.body_path)
								}),
								/* @__PURE__ */ h("dt", { children: r.detail.hash }),
								/* @__PURE__ */ h("dd", {
									className: "ahk-mono",
									title: ot.hash,
									children: nr(ot.hash)
								}),
								/* @__PURE__ */ h("dt", { children: r.detail.input }),
								/* @__PURE__ */ h("dd", { children: r.detail.inputTaken(tr(ot.taken_at, i)) })
							]
						}) : /* @__PURE__ */ h(E, {
							small: !0,
							"data-testid": "factory-detail-input",
							children: r.detail.inputNone
						}),
						ot && !B ? sn("input", G) : null
					]
				})]
			}),
			B ? null : /* @__PURE__ */ g("div", {
				className: "ahk-card",
				children: [
					/* @__PURE__ */ h("h2", { children: r.detail.plan }),
					ln(),
					Y.plan_hash ? sn("plan", W) : null
				]
			}),
			/* @__PURE__ */ g("div", {
				className: "ahk-card",
				children: [/* @__PURE__ */ h("h2", { children: r.detail.units }), Y.units.length ? Y.units.map((e) => {
					var t;
					return /* @__PURE__ */ g("div", {
						className: "ahk-kitrow ahk-f-unitrow",
						"data-testid": `factory-unit-${e.spec.id}`,
						children: [
							/* @__PURE__ */ h("span", {
								className: "ahk-mono",
								children: e.spec.id
							}),
							/* @__PURE__ */ g("div", { children: [
								/* @__PURE__ */ g("div", {
									className: "ahk-f-head",
									style: { marginBottom: 6 },
									children: [/* @__PURE__ */ h("strong", { children: e.spec.title }), /* @__PURE__ */ h(an, {
										name: e.state,
										table: r.unitState,
										tone: (t = e.state, re.includes(t) ? t === "failed" ? "warn" : t === "merged" ? "ok" : t === "queued" ? "muted" : "plain" : "unknown"),
										testId: `factory-unit-state-${e.spec.id}`
									})]
								}),
								/* @__PURE__ */ h(un, {
									unit: e,
									request: Y,
									words: r,
									size: "large",
									showNames: !0,
									testId: `factory-unit-steps-${e.spec.id}`
								}),
								/* @__PURE__ */ g("p", {
									className: "ahk-f-sub",
									"data-testid": `factory-unit-pr-${e.spec.id}`,
									children: [
										e.pr ? /* @__PURE__ */ g(m, { children: [
											/* @__PURE__ */ h(rr, {
												href: e.pr.url,
												words: r,
												testId: `factory-unit-pr-link-${e.spec.id}`,
												children: r.list.pr(e.pr.number)
											}),
											e.pr.draft ? ` · ${r.detail.draft}` : "",
											e.pr.merged_sha ? ` · ${r.detail.mergedAs(nr(e.pr.merged_sha))}` : ` · ${nr(e.pr.head)}`
										] }) : r.detail.unitNoPr,
										" · ",
										r.detail.branch,
										" ",
										/* @__PURE__ */ h("span", {
											className: "ahk-mono",
											children: e.branch
										})
									]
								}),
								lt(e).length ? /* @__PURE__ */ h("p", {
									className: "ahk-warn",
									"data-testid": `factory-unit-counts-${e.spec.id}`,
									children: lt(e).map(([e, t]) => `${e} ${t}`).join(" · ")
								}) : null
							] }),
							/* @__PURE__ */ g("span", {
								className: "ahk-f-sub ahk-nowrap ahk-f-since",
								"data-testid": `factory-unit-since-${e.spec.id}`,
								children: [e.started_at ? tr(e.started_at, i) : r.time.notYet, nn("", tn(e)) ? /* @__PURE__ */ g(m, { children: [/* @__PURE__ */ h("br", {}), nn(Q(r.unitState, e.state), tn(e))] }) : null]
							})
						]
					}, e.spec.id);
				}) : /* @__PURE__ */ h(E, {
					small: !0,
					"data-testid": "factory-detail-units-none",
					children: r.detail.unitsNone
				})]
			}),
			/* @__PURE__ */ g("div", {
				className: "ahk-card",
				children: [
					/* @__PURE__ */ h("h2", { children: r.detail.runs }),
					/* @__PURE__ */ g("p", {
						className: "ahk-note",
						"data-testid": "factory-detail-runs-folder",
						children: [
							r.detail.folder,
							": ",
							/* @__PURE__ */ h("span", {
								className: "ahk-mono",
								children: nt
							})
						]
					}),
					Y.runs.length ? /* @__PURE__ */ h("div", {
						className: "ahk-scroll",
						role: "region",
						"aria-label": r.detail.runs,
						tabIndex: 0,
						children: /* @__PURE__ */ g("table", {
							className: "ahk-table",
							"data-testid": "factory-detail-runs",
							children: [/* @__PURE__ */ h("thead", { children: /* @__PURE__ */ g("tr", { children: [
								/* @__PURE__ */ h("th", {
									scope: "col",
									children: r.detail.eventUnit
								}),
								/* @__PURE__ */ h("th", {
									scope: "col",
									children: r.detail.runStage
								}),
								/* @__PURE__ */ h("th", {
									scope: "col",
									children: r.detail.runRole
								}),
								/* @__PURE__ */ h("th", {
									scope: "col",
									children: r.detail.runModel
								}),
								/* @__PURE__ */ h("th", {
									scope: "col",
									children: r.detail.runStatus
								}),
								/* @__PURE__ */ h("th", {
									scope: "col",
									children: r.detail.runStarted
								}),
								/* @__PURE__ */ h("th", {
									scope: "col",
									className: "ahk-num",
									children: r.detail.runTook
								}),
								/* @__PURE__ */ h("th", {
									scope: "col",
									children: r.detail.runOutputs
								}),
								/* @__PURE__ */ h("th", {
									scope: "col",
									children: r.detail.runNote
								})
							] }) }), /* @__PURE__ */ h("tbody", { children: Y.runs.map((e) => /* @__PURE__ */ g("tr", {
								"data-testid": `factory-run-${e.id}`,
								children: [
									/* @__PURE__ */ h("td", {
										className: "ahk-mono",
										children: e.unit_id ?? r.now.nothing
									}),
									/* @__PURE__ */ g("td", {
										className: "ahk-nowrap",
										children: [Q(r.stage, e.stage), e.attempt > 1 ? /* @__PURE__ */ g("span", {
											className: "ahk-note",
											children: [
												" (",
												r.detail.runAttempt(e.attempt),
												")"
											]
										}) : null]
									}),
									/* @__PURE__ */ h("td", {
										className: "ahk-mono ahk-f-cell-name",
										children: e.role
									}),
									/* @__PURE__ */ h("td", {
										className: "ahk-mono ahk-f-cell-name",
										children: e.model
									}),
									/* @__PURE__ */ h("td", {
										className: "ahk-nowrap",
										children: /* @__PURE__ */ h(an, {
											name: e.status,
											table: r.runStatus,
											tone: ar(e) ? "aim" : e.status === "finished" ? "ok" : [
												"failed",
												"timed_out",
												"blocked_on_approval",
												"lost"
											].includes(e.status) ? "warn" : "unknown"
										})
									}),
									/* @__PURE__ */ h("td", {
										className: "ahk-nowrap",
										children: tr(e.started_at, i)
									}),
									/* @__PURE__ */ h("td", {
										className: "ahk-num",
										children: e.ended_at === null && ar(e) ? e.status === "starting" ? r.time.notYet : r.time.soFar(r.time.duration(Math.max(0, dt(e.started_at, null)))) : r.time.duration(Math.max(0, dt(e.started_at, e.ended_at)))
									}),
									/* @__PURE__ */ h("td", {
										className: "ahk-mono ahk-f-cell-files",
										children: /* @__PURE__ */ h(ir, {
											texts: e.outputs,
											by: ", "
										})
									}),
									/* @__PURE__ */ h("td", {
										className: "ahk-f-cell-text",
										children: e.note && e.note !== ts ? /* @__PURE__ */ h(ni, {
											text: e.note,
											words: r
										}) : null
									})
								]
							}, e.id)) })]
						})
					}) : /* @__PURE__ */ h(E, {
						small: !0,
						"data-testid": "factory-detail-runs",
						children: r.detail.runsNone
					})
				]
			}),
			/* @__PURE__ */ g("div", {
				className: "ahk-f-two",
				children: [/* @__PURE__ */ g("div", {
					className: "ahk-card",
					children: [/* @__PURE__ */ h("h2", { children: r.detail.events }), Y.events.length ? /* @__PURE__ */ h("ol", {
						className: "ahk-f-timeline",
						"data-testid": "factory-detail-events",
						children: [...Y.events].reverse().map((e, t) => /* @__PURE__ */ g("li", {
							"data-tone": rs(e.kind),
							children: [
								/* @__PURE__ */ h("span", {
									className: "ahk-f-sub",
									children: tr(e.at, i)
								}),
								" · ",
								/* @__PURE__ */ h("strong", { children: Q(r.eventKind, e.kind) }),
								" · ",
								cs(e.who, r),
								e.unit_id ? /* @__PURE__ */ g(m, { children: [
									" ",
									"· ",
									/* @__PURE__ */ h("span", {
										className: "ahk-mono",
										children: e.unit_id
									})
								] }) : null
							]
						}, `${e.at}-${e.kind}-${t}`))
					}) : /* @__PURE__ */ h(E, {
						small: !0,
						"data-testid": "factory-detail-events",
						children: r.detail.eventsNone
					})]
				}), /* @__PURE__ */ g("div", {
					className: "ahk-card",
					children: [/* @__PURE__ */ h("h2", { children: r.detail.outcomes }), ae.length ? /* @__PURE__ */ h("ul", {
						className: "ahk-f-timeline",
						"data-testid": "factory-detail-outcomes",
						children: ae.map((e) => /* @__PURE__ */ g("li", {
							"data-tone": e.ok ? "ok" : "warn",
							children: [
								/* @__PURE__ */ h("span", {
									className: "ahk-f-sub",
									children: tr(e.at, i)
								}),
								" · ",
								Q(r.outcomes, e.code),
								" ",
								/* @__PURE__ */ h("span", {
									className: "ahk-mono",
									children: e.action_id
								})
							]
						}, e.action_id))
					}) : /* @__PURE__ */ h(E, {
						small: !0,
						"data-testid": "factory-detail-outcomes",
						children: r.detail.outcomesNone
					})]
				})]
			})
		]
	});
	function sn(e, t) {
		return /* @__PURE__ */ g("details", {
			className: "ahk-f-whole",
			open: t.hidden > 0 || void 0,
			onToggle: ({ currentTarget: { open: t } }) => U((n) => ({
				...n,
				[e]: t
			})),
			"data-testid": `factory-detail-whole-${e}`,
			children: [/* @__PURE__ */ g("summary", { children: [r.text[e].heading, t.hidden ? /* @__PURE__ */ g("span", {
				className: "ahk-warn",
				children: [" ", r.hidden.count(t.hidden)]
			}) : null] }), /* @__PURE__ */ h(ro, {
				of: e,
				read: t,
				words: r,
				base: i
			})]
		});
	}
	function ln() {
		return at.length ? /* @__PURE__ */ g(m, { children: [/* @__PURE__ */ g("p", {
			className: "ahk-note",
			children: [
				r.detail.folder,
				": ",
				/* @__PURE__ */ h("span", {
					className: "ahk-mono",
					children: nt
				})
			]
		}), /* @__PURE__ */ h("div", {
			className: "ahk-scroll",
			role: "region",
			"aria-label": r.detail.plan,
			tabIndex: 0,
			children: /* @__PURE__ */ g("table", {
				className: "ahk-table ahk-f-plan",
				"data-testid": "factory-detail-plan",
				children: [/* @__PURE__ */ h("thead", { children: /* @__PURE__ */ g("tr", { children: [
					/* @__PURE__ */ h("th", {
						scope: "col",
						children: r.detail.planId
					}),
					/* @__PURE__ */ h("th", {
						scope: "col",
						children: r.detail.planTitle
					}),
					/* @__PURE__ */ h("th", {
						scope: "col",
						children: r.detail.planKind
					}),
					/* @__PURE__ */ h("th", {
						scope: "col",
						children: r.detail.planDependsOn
					}),
					/* @__PURE__ */ h("th", {
						scope: "col",
						children: r.detail.planFiles
					}),
					/* @__PURE__ */ h("th", {
						scope: "col",
						children: r.detail.planDoneWhen
					})
				] }) }), /* @__PURE__ */ h("tbody", { children: at.map((e) => /* @__PURE__ */ g("tr", {
					"data-testid": `factory-plan-${e.id}`,
					children: [
						/* @__PURE__ */ h("td", {
							className: "ahk-mono",
							"data-label": r.detail.planId,
							children: e.id
						}),
						/* @__PURE__ */ h("td", {
							className: "ahk-f-cell-text",
							"data-label": r.detail.planTitle,
							children: e.title
						}),
						/* @__PURE__ */ h("td", {
							className: "ahk-nowrap",
							"data-label": r.detail.planKind,
							children: Q(r.unitKind, e.kind)
						}),
						/* @__PURE__ */ h("td", {
							className: "ahk-mono",
							"data-label": r.detail.planDependsOn,
							children: e.depends_on.length ? /* @__PURE__ */ h(ir, {
								texts: e.depends_on,
								by: ", "
							}) : r.now.nothing
						}),
						/* @__PURE__ */ h("td", {
							className: "ahk-mono ahk-f-cell-files",
							"data-label": r.detail.planFiles,
							children: /* @__PURE__ */ h(ir, {
								texts: e.files,
								by: ", "
							})
						}),
						/* @__PURE__ */ h("td", {
							className: "ahk-f-cell-text",
							"data-label": r.detail.planDoneWhen,
							children: /* @__PURE__ */ h(ir, {
								texts: e.done_when,
								by: "; "
							})
						})
					]
				}, e.id)) })]
			})
		})] }) : /* @__PURE__ */ h(E, {
			small: !0,
			"data-testid": "factory-detail-plan",
			children: r.detail.planNone
		});
	}
	function or() {
		return /* @__PURE__ */ h(n, {
			onClick: (e) => {
				J.current = e.currentTarget, O(!0);
			},
			disabled: w,
			"data-testid": "factory-detail-cancel",
			children: r.detail.cancel
		});
	}
}
// src/factory/FactoryList.tsx
function us(e, t = null) {
	let n = ({ request: e }) => e.state === "needs_attention" ? 0 : ur(e, t) ? 1 : 2;
	return [...e].sort((e, t) => n(e) - n(t) || t.request.updated_at - e.request.updated_at);
}
function ds({ client: e, words: t, base: r, shown: i, onOpen: a, onCreate: o, onStatus: s }) {
	let [c, l] = p(null), [u, d] = p(null), [f, _] = p(""), [v, y] = p(!1), b = oi(), x = async () => {
		let t = b();
		y(!0);
		try {
			let n = await e.requests();
			if (!t()) return;
			l({
				...n,
				requests: (n.requests ?? []).map(ei)
			}), d(null);
		} catch (e) {
			t() && d(e ?? /* @__PURE__ */ Error("unknown"));
		} finally {
			y(!1);
		}
	};
	ai(i, x, [e]);
	let S = si(e, i), C = li(e, i && c?.requests.length === 0), O = c ? us(c.requests, S) : [], k = Array.from(/* @__PURE__ */ new Set([...ne, ...O.map((e) => e.request.state)])), A = f ? O.filter((e) => e.request.state === f) : O;
	return /* @__PURE__ */ h(w, {
		"data-testid": "factory-list",
		title: t.list.heading,
		intro: t.list.intro,
		actions: /* @__PURE__ */ g(m, { children: [
			/* @__PURE__ */ g("label", {
				className: "ahk-note",
				children: [
					t.list.filterState,
					" ",
					/* @__PURE__ */ g("select", {
						className: "ahk-select",
						value: f,
						onChange: (e) => _(e.target.value),
						"data-testid": "factory-filter-state",
						children: [/* @__PURE__ */ h("option", {
							value: "",
							children: t.list.all
						}), k.map((e) => /* @__PURE__ */ h("option", {
							value: e,
							children: Q(t.requestState, e)
						}, e))]
					})
				]
			}),
			/* @__PURE__ */ h(n, {
				onClick: () => void x(),
				busy: v,
				"data-testid": "factory-list-reload",
				children: r.reload
			}),
			/* @__PURE__ */ h(n, {
				primary: !0,
				onClick: o,
				"data-testid": "factory-list-create",
				children: t.list.create
			})
		] }),
		supplement: c ? /* @__PURE__ */ g("p", {
			className: "ahk-note",
			"data-testid": "factory-list-refreshed",
			children: [
				t.list.refreshed(ee(c.now, r)),
				" · ",
				t.list.autoRefresh
			]
		}) : null,
		children: /* @__PURE__ */ g("div", {
			className: "ahk-card",
			children: [
				/* @__PURE__ */ h(ui, {
					status: S,
					words: t,
					onStatus: s
				}),
				u ? /* @__PURE__ */ h(D, {
					"data-testid": "factory-list-error",
					children: ii(u, t, r)
				}) : null,
				!c && !u ? /* @__PURE__ */ h(T, { children: r.loading }) : null,
				c && O.length === 0 ? /* @__PURE__ */ h(E, {
					"data-testid": "factory-list-empty",
					children: t.list.empty(C?.labels?.trigger || null)
				}) : null,
				c && O.length > 0 && A.length === 0 ? /* @__PURE__ */ h(E, {
					"data-testid": "factory-list-empty",
					children: t.list.emptyFiltered
				}) : null,
				A.length > 0 ? /* @__PURE__ */ h("div", {
					className: "ahk-scroll",
					role: "region",
					"aria-label": t.list.heading,
					tabIndex: 0,
					children: /* @__PURE__ */ g("table", {
						className: "ahk-table ahk-f-list",
						"data-testid": "factory-table",
						children: [/* @__PURE__ */ h("thead", { children: /* @__PURE__ */ g("tr", { children: [
							/* @__PURE__ */ h("th", {
								scope: "col",
								children: t.list.source
							}),
							/* @__PURE__ */ h("th", {
								scope: "col",
								children: t.list.title
							}),
							/* @__PURE__ */ h("th", {
								scope: "col",
								children: t.list.state
							}),
							/* @__PURE__ */ h("th", {
								scope: "col",
								children: t.list.now
							}),
							/* @__PURE__ */ h("th", {
								scope: "col",
								children: t.list.units
							}),
							/* @__PURE__ */ h("th", {
								scope: "col",
								className: "ahk-num",
								children: t.list.cost
							}),
							/* @__PURE__ */ h("th", {
								scope: "col",
								children: t.list.attention
							})
						] }) }), /* @__PURE__ */ h("tbody", { children: A.map(({ request: e, cost: n, current: i }, o) => {
							let s = e.attention, l = s && Object.hasOwn(t.attention, s.reason) ? t.attention[s.reason] : null, u = lr(e, S);
							return /* @__PURE__ */ g("tr", {
								className: "ahk-f-row",
								"data-attention": s ? "true" : void 0,
								"data-approval": e.state === "awaiting_approval" || u ? "true" : void 0,
								"data-testid": `factory-row-${e.id}`,
								children: [
									/* @__PURE__ */ h("td", {
										className: "ahk-nowrap",
										"data-testid": `factory-source-${e.id}`,
										children: e.source.kind === "issue" && e.source.issue_number !== null ? /* @__PURE__ */ h(rr, {
											href: e.source.url,
											words: t,
											children: t.list.issue(e.source.issue_number)
										}) : /* @__PURE__ */ h("span", {
											className: "ahk-f-sub",
											children: t.list.page
										})
									}),
									/* @__PURE__ */ h("td", {
										className: "ahk-f-cell-text",
										children: /* @__PURE__ */ h("button", {
											type: "button",
											className: "ahk-rowbtn ahk-f-title",
											onClick: () => a(e.id),
											title: e.title,
											"aria-label": t.list.openTitle(e.title),
											"data-testid": `factory-open-${e.id}`,
											children: e.title
										})
									}),
									/* @__PURE__ */ g("td", {
										className: "ahk-nowrap",
										children: [/* @__PURE__ */ h(an, {
											name: e.state,
											table: t.requestState,
											tone: rn(e.state),
											testId: `factory-state-${e.id}`
										}), /* @__PURE__ */ h("div", {
											style: { marginTop: 6 },
											children: /* @__PURE__ */ h(cn, {
												request: e,
												words: t,
												testId: `factory-steps-${e.id}`
											})
										})]
									}),
									/* @__PURE__ */ g("td", {
										className: "ahk-f-cell-now",
										"data-testid": `factory-now-${e.id}`,
										children: [ti(e, i, t, c?.now ?? "", S), u ? /* @__PURE__ */ h("div", {
											className: "ahk-f-ask",
											"data-testid": `factory-ask-${e.id}`,
											children: t.now.askingHint
										}) : null]
									}),
									/* @__PURE__ */ g("td", {
										"data-testid": `factory-units-${e.id}`,
										children: [e.units.length === 0 ? /* @__PURE__ */ h("span", {
											className: "ahk-f-sub",
											children: e.plan_units.length ? t.list.planned(e.plan_units.length) : t.list.noUnits
										}) : null, e.units.map((n) => /* @__PURE__ */ g("div", {
											className: "ahk-f-unit",
											title: `${n.spec.id}: ${Q(t.unitState, n.state)}`,
											children: [
												/* @__PURE__ */ h("span", {
													className: "ahk-mono",
													children: n.spec.id
												}),
												/* @__PURE__ */ h(un, {
													unit: n,
													request: e,
													words: t
												}),
												n.pr ? /* @__PURE__ */ h(rr, {
													href: n.pr.url,
													words: t,
													testId: `factory-pr-${e.id}-${n.spec.id}`,
													children: t.list.pr(n.pr.number)
												}) : null,
												/* @__PURE__ */ h("span", {
													className: "ahk-f-sub",
													children: Q(t.unitState, n.state)
												})
											]
										}, n.spec.id))]
									}),
									/* @__PURE__ */ g("td", {
										className: "ahk-num ahk-f-cell-cost",
										"data-testid": `factory-cost-${e.id}`,
										children: [dn(n, r), er(e, n, t).map((e) => /* @__PURE__ */ h("div", {
											className: "ahk-note",
											children: e
										}, e))]
									}),
									/* @__PURE__ */ h("td", {
										className: "ahk-f-cell-text",
										"data-testid": `factory-attention-${e.id}`,
										children: s ? /* @__PURE__ */ g(m, { children: [
											/* @__PURE__ */ h("span", {
												className: "ahk-warn",
												children: l ? l.what : t.attentionUnknown.what
											}),
											l ? null : /* @__PURE__ */ h("div", {
												className: "ahk-mono",
												children: s.reason
											}),
											ri(s) ? /* @__PURE__ */ h("div", {
												className: "ahk-note",
												children: /* @__PURE__ */ h(ni, {
													text: s.detail,
													words: t
												})
											}) : null
										] }) : /* @__PURE__ */ h("span", {
											className: "ahk-f-sub",
											children: t.now.nothing
										})
									})
								]
							}, `${e.id}-${o}`);
						}) })]
					})
				}) : null
			]
		})
	});
}
// src/factory/FactorySettings.tsx
var ec = {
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
}, tc = Object.keys(ec), nc = Y.filter((e) => Object.values(nn).includes(e)), rc = [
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
function ic(e) {
	return {
		default_branch: e.default_branch,
		merge_method: e.merge_method,
		labels: {
			trigger: e.labels.trigger,
			approve: e.labels.approve,
			stop: e.labels.stop,
			state_prefix: e.labels.state_prefix
		},
		numbers: Object.fromEntries(tc.map((t) => [t, String(e[t])])),
		role_models: Object.fromEntries(nc.map((t) => [t, e.role_models[t] ?? ""]))
	};
}
function ac(e, t) {
	let n = {};
	t.default_branch.trim() && t.default_branch.trim() !== e.default_branch && (n.default_branch = t.default_branch.trim()), t.merge_method !== e.merge_method && X.includes(t.merge_method) && (n.merge_method = t.merge_method);
	let r = {
		trigger: t.labels.trigger.trim(),
		approve: t.labels.approve.trim(),
		stop: t.labels.stop.trim(),
		state_prefix: t.labels.state_prefix.trim()
	};
	rc.some(({ key: t }) => r[t] && r[t] !== e.labels[t]) && (n.labels = {
		...e.labels,
		...Object.fromEntries(Object.entries(r).filter(([, e]) => e))
	});
	for (let r of tc) {
		let i = t.numbers[r].trim(), a = Number(i), [o, s] = ec[r];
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
function oc({ client: e, words: t, base: r, shown: i = !0, onStatus: a }) {
	let [o, s] = p(null), [l, u] = p(null), [d, f] = p(null), [m, _] = p(null), [v, y] = p(!1), [b, x] = p(null), [S, C] = p(void 0), E = async () => {
		try {
			let [t, n] = await Promise.all([e.settings(), e.actions().catch(() => null)]), r = n?.pending.filter((e) => e.kind === "settings" && !n.settled.some((t) => t.action_id === e.id)).at(-1);
			r && (x(r), C(void 0)), s(t), u(ic(t)), f(null);
		} catch (e) {
			f(e ?? /* @__PURE__ */ Error("unknown"));
		}
	};
	c(() => {
		E();
	}, [e]);
	let O = async (t) => {
		if (t.preventDefault(), !o || !l) return;
		_(null), f(null);
		let { body: n, bad: r } = ac(o, l);
		if (r) return _({ badNumber: r });
		if (!Object.keys(n).length) return _("nothingChanged");
		y(!0);
		try {
			let t = await e.saveSettings(n);
			x(t.action), C(void 0);
		} catch (e) {
			f(e ?? /* @__PURE__ */ Error("unknown"));
		} finally {
			y(!1);
		}
	}, k = (e) => {
		C(e), e?.ok && E();
	}, A = (e) => {
		let [n, r] = ec[e];
		return e === "cost_ceiling_usd" ? t.settings.badAmount(t.settings[e], r) : t.settings.badNumber(t.settings[e], n, r);
	}, j = (e) => u((t) => t && e(t));
	return /* @__PURE__ */ h(w, {
		"data-testid": "factory-settings",
		title: t.settings.heading,
		intro: t.settings.intro,
		children: /* @__PURE__ */ g("div", {
			className: "ahk-card",
			children: [
				d ? /* @__PURE__ */ h(D, {
					"data-testid": "factory-settings-error",
					children: ii(d, t, r)
				}) : null,
				!o && !d ? /* @__PURE__ */ h(T, { children: r.loading }) : null,
				b ? /* @__PURE__ */ h(na, {
					client: e,
					action: b,
					words: t,
					base: r,
					shown: i,
					onStatus: a,
					onSettled: k,
					children: S === void 0 ? null : /* @__PURE__ */ g("div", {
						className: "ahk-foot",
						children: [S?.ok ? /* @__PURE__ */ h("span", {
							"data-testid": "factory-settings-saved",
							children: t.settings.saved
						}) : null, /* @__PURE__ */ h(n, {
							onClick: () => x(null),
							"data-testid": "factory-settings-again",
							children: t.settings.heading
						})]
					})
				}, b.id) : null,
				o && l && !b ? /* @__PURE__ */ g("form", {
					onSubmit: (e) => void O(e),
					noValidate: !0,
					"data-testid": "factory-settings-form",
					children: [
						/* @__PURE__ */ g("div", {
							className: "ahk-f-form",
							children: [
								/* @__PURE__ */ g("div", {
									className: "ahk-field",
									children: [
										t.settings.repo,
										/* @__PURE__ */ h("span", {
											className: "ahk-mono",
											"data-testid": "factory-settings-repo",
											children: o.repo
										}),
										/* @__PURE__ */ h("span", {
											className: "ahk-note",
											children: o.repo ? t.settings.repoNote : t.settings.repoUnset
										})
									]
								}),
								/* @__PURE__ */ g("label", {
									className: "ahk-field",
									children: [t.settings.default_branch, /* @__PURE__ */ h("input", {
										type: "text",
										value: l.default_branch,
										onChange: (e) => j((t) => ({
											...t,
											default_branch: e.target.value
										})),
										"data-testid": "factory-settings-default_branch"
									})]
								}),
								/* @__PURE__ */ g("label", {
									className: "ahk-field",
									children: [t.settings.merge_method, /* @__PURE__ */ h("select", {
										value: l.merge_method,
										onChange: (e) => j((t) => ({
											...t,
											merge_method: e.target.value
										})),
										"data-testid": "factory-settings-merge_method",
										children: X.map((e) => /* @__PURE__ */ h("option", {
											value: e,
											children: t.mergeMethod[e]
										}, e))
									})]
								})
							]
						}),
						/* @__PURE__ */ h("h3", { children: t.settings.labels }),
						/* @__PURE__ */ h("div", {
							className: "ahk-f-form",
							children: rc.map(({ key: e, word: n }) => /* @__PURE__ */ g("label", {
								className: "ahk-field",
								children: [t.settings[n], /* @__PURE__ */ h("input", {
									type: "text",
									value: l.labels[e],
									onChange: (t) => j((n) => ({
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
						/* @__PURE__ */ h("h3", { children: t.settings.limits }),
						/* @__PURE__ */ h("div", {
							className: "ahk-f-form",
							children: tc.map((e) => /* @__PURE__ */ g("label", {
								className: "ahk-field",
								children: [
									t.settings[e],
									/* @__PURE__ */ h("input", {
										type: "number",
										min: ec[e][0],
										max: ec[e][1],
										step: e === "cost_ceiling_usd" ? .5 : 1,
										value: l.numbers[e],
										onChange: (t) => j((n) => ({
											...n,
											numbers: {
												...n.numbers,
												[e]: t.target.value
											}
										})),
										"data-testid": `factory-settings-${e}`
									}),
									e === "cost_ceiling_usd" ? /* @__PURE__ */ h("span", {
										className: "ahk-note",
										children: t.cost.ceilingNote
									}) : null
								]
							}, e))
						}),
						/* @__PURE__ */ h("h3", { children: t.settings.roleModels }),
						/* @__PURE__ */ h("p", {
							className: "ahk-note",
							children: t.settings.roleModelsNote
						}),
						/* @__PURE__ */ h("div", {
							className: "ahk-f-form",
							children: nc.map((e) => /* @__PURE__ */ g("label", {
								className: "ahk-field",
								children: [/* @__PURE__ */ h("span", {
									className: "ahk-mono",
									children: e
								}), /* @__PURE__ */ h("input", {
									type: "text",
									value: l.role_models[e] ?? "",
									placeholder: t.settings.roleModelDefault,
									onChange: (t) => j((n) => ({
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
						m ? /* @__PURE__ */ h(D, {
							"data-testid": "factory-settings-told",
							children: m === "nothingChanged" ? t.settings.nothingChanged : A(m.badNumber)
						}) : null,
						/* @__PURE__ */ h("div", {
							className: "ahk-foot",
							children: /* @__PURE__ */ h(n, {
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
		})
	});
}
// src/factory/FactoryStatus.tsx
var sc = [
	"runs_waiting_for_start_approval",
	"gateway_unreachable",
	"default_branch_mismatch",
	"inbox_unreadable",
	"timed_out_run_still_alive",
	"github_unreachable",
	"request_step_failed"
], cc = [
	"kiro_crew_busy",
	"github_writes_waiting",
	"token_is_owner_login",
	"default_branch_unprotected"
], lc = (e) => cc.includes(e) ? sc.length + 1 + cc.indexOf(e) : sc.includes(e) ? sc.indexOf(e) : sc.length;
function uc({ client: e, words: t, base: r, shown: i }) {
	var a;
	let [o, s] = p(null), [c, l] = p(null), [u, d] = p(null), [f, _] = p(!1), v = oi(), y = async () => {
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
	ai(i, y, [e]);
	let b = (a = c?.repo, `cd ${ue}/backend && python3 -m factory.resident --data ${ue}/data --repo ${a && it(a) ? a : rt}`), x = !!o && !o.alive && o.last_tick === null, S = [...o?.warnings ?? []].sort((e, t) => lc(e) - lc(t)), C = o && !o.alive && !x ? S.filter((e) => e !== "inbox_unreadable") : [], O = S.filter((e) => !C.includes(e)), [k, A] = le([c?.default_branch, o?.github_default_branch]).value, j = (e, n) => /* @__PURE__ */ h("ul", {
		className: "ahk-f-points",
		"data-testid": n,
		children: e.map((e) => /* @__PURE__ */ g("li", {
			className: cc.includes(e) ? void 0 : "ahk-warn",
			children: [Object.hasOwn(t.warnings, e) ? t.warnings[e] : /* @__PURE__ */ h("span", {
				className: "ahk-mono",
				children: e
			}), e === "default_branch_mismatch" && k && A && k !== A ? /* @__PURE__ */ g("div", {
				"data-testid": "factory-status-branches",
				children: [
					t.status.branchOurs,
					" ",
					/* @__PURE__ */ h("bdi", {
						className: "ahk-mono",
						children: k
					}),
					" · ",
					t.status.branchTheirs,
					" ",
					/* @__PURE__ */ h("bdi", {
						className: "ahk-mono",
						children: A
					})
				]
			}) : null]
		}, e))
	}), M = (e, n, r) => e === null ? t.status.unknown : e ? n : r, N = dr(o);
	return /* @__PURE__ */ h(w, {
		"data-testid": "factory-status",
		title: t.status.heading,
		intro: t.status.intro,
		actions: /* @__PURE__ */ h(n, {
			onClick: () => void y(),
			busy: f,
			"data-testid": "factory-status-reload",
			children: r.reload
		}),
		children: /* @__PURE__ */ g("div", {
			className: "ahk-card",
			children: [
				u ? /* @__PURE__ */ h(D, {
					"data-testid": "factory-status-error",
					children: ii(u, t, r)
				}) : null,
				!o && !u ? /* @__PURE__ */ h(T, { children: r.loading }) : null,
				o ? /* @__PURE__ */ g(m, { children: [
					/* @__PURE__ */ h("p", {
						className: "ahk-f-big",
						"data-tone": o.alive ? "ok" : "warn",
						"data-testid": "factory-status-alive",
						children: o.alive ? t.status.alive : t.status.dead
					}),
					o.alive ? null : /* @__PURE__ */ h("div", {
						className: "ahk-notice",
						"data-tone": "error",
						role: "alert",
						"data-testid": "factory-status-dead",
						children: /* @__PURE__ */ h("p", { children: x ? t.status.neverNote : t.status.deadNote })
					}),
					o.alive ? null : /* @__PURE__ */ g("details", {
						className: "ahk-f-before",
						open: x || void 0,
						"data-testid": "factory-status-before",
						children: [
							/* @__PURE__ */ h("summary", { children: t.status.before.heading }),
							/* @__PURE__ */ h("p", { children: t.status.before.what }),
							/* @__PURE__ */ h("h3", { children: t.status.before.needsLabel }),
							/* @__PURE__ */ h("ul", {
								className: "ahk-f-points",
								children: t.status.before.needs.map((e) => /* @__PURE__ */ h("li", { children: e }, e))
							}),
							/* @__PURE__ */ h("h3", { children: t.status.before.careLabel }),
							/* @__PURE__ */ h("ul", {
								className: "ahk-f-points",
								children: t.status.before.care.map((e) => /* @__PURE__ */ h("li", { children: e }, e))
							}),
							/* @__PURE__ */ h("p", { children: /* @__PURE__ */ h(rr, {
								href: de,
								words: t,
								children: t.status.before.readme
							}) })
						]
					}),
					/* @__PURE__ */ h("h3", { children: t.status.startCommand }),
					/* @__PURE__ */ h("pre", {
						className: "ahk-pre",
						"data-testid": "factory-status-command",
						children: b
					}),
					/* @__PURE__ */ h("p", {
						className: "ahk-note",
						"data-testid": "factory-status-command-python",
						children: t.status.startPython
					}),
					b.endsWith("owner/name") ? /* @__PURE__ */ h("p", {
						className: "ahk-note",
						"data-testid": "factory-status-command-repo",
						children: t.status.startRepo
					}) : null,
					/* @__PURE__ */ h("p", {
						className: "ahk-note",
						children: t.status.startNote
					}),
					/* @__PURE__ */ h("h3", { children: t.status.stop }),
					/* @__PURE__ */ g("p", {
						"data-testid": "factory-status-stop",
						children: [
							t.status.stopNote,
							" ",
							/* @__PURE__ */ h(rr, {
								href: tt,
								words: t,
								children: t.status.stopReadme
							})
						]
					}),
					/* @__PURE__ */ g("dl", {
						className: "ahk-f-facts",
						"data-testid": "factory-status-facts",
						children: [
							/* @__PURE__ */ h("dt", { children: t.status.pid }),
							/* @__PURE__ */ h("dd", {
								className: "ahk-mono",
								children: o.pid ?? t.now.nothing
							}),
							/* @__PURE__ */ h("dt", { children: t.status.version }),
							/* @__PURE__ */ h("dd", {
								className: "ahk-mono",
								children: o.version || t.now.nothing
							}),
							/* @__PURE__ */ h("dt", { children: t.status.lastTick }),
							/* @__PURE__ */ h("dd", {
								"data-testid": "factory-status-tick",
								children: tr(o.last_tick, r)
							}),
							/* @__PURE__ */ h("dt", { children: t.status.gateway }),
							/* @__PURE__ */ h("dd", {
								"data-testid": "factory-status-gateway",
								children: M(o.gateway_reachable, t.status.gatewayYes, t.status.gatewayNo)
							}),
							/* @__PURE__ */ h("dt", { children: t.status.approvalMode }),
							/* @__PURE__ */ h("dd", {
								className: "ahk-mono",
								children: o.approval_mode || t.now.nothing
							}),
							/* @__PURE__ */ h("dt", { children: t.status.unattended }),
							/* @__PURE__ */ g("dd", { children: [/* @__PURE__ */ h("span", {
								"data-testid": "factory-status-unattended",
								children: M(o.unattended_possible, t.status.unattendedYes, N === "start" ? t.status.unattendedNoStart : t.status.unattendedNoTool)
							}), N === "start" ? /* @__PURE__ */ h("div", { children: /* @__PURE__ */ h(rr, {
								href: nt,
								words: t,
								testId: "factory-status-unattended-how",
								children: t.startPermission.link
							}) }) : null] }),
							/* @__PURE__ */ h("dt", { children: t.status.tokenSource }),
							/* @__PURE__ */ h("dd", {
								"data-testid": "factory-status-token",
								children: x ? t.status.tokenNever : Q(t.tokenSource, o.token_source)
							}),
							/* @__PURE__ */ h("dt", { children: t.status.writes }),
							/* @__PURE__ */ h("dd", {
								"data-testid": "factory-status-writes",
								children: c ? t.status.writesOf(o.github_writes_last_hour, c.github_writes_per_hour) : t.status.writesUsed(o.github_writes_last_hour)
							}),
							/* @__PURE__ */ h("dt", { children: t.status.protectedBranch }),
							/* @__PURE__ */ h("dd", {
								"data-testid": "factory-status-protected",
								children: M(o.default_branch_protected, t.status.protectedYes, t.status.protectedNo)
							}),
							/* @__PURE__ */ h("dt", { children: t.status.inbox }),
							/* @__PURE__ */ h("dd", {
								"data-testid": "factory-status-inbox",
								children: t.status.inboxCount(o.inbox_pending)
							})
						]
					}),
					/* @__PURE__ */ h("h3", { children: t.status.warnings }),
					O.length ? j(O, "factory-status-warnings") : null,
					C.length ? /* @__PURE__ */ g(m, { children: [/* @__PURE__ */ h("p", {
						className: "ahk-muted",
						"data-testid": "factory-status-warnings-then",
						children: t.status.warningsThen
					}), j(C, "factory-status-warnings-past")] }) : null,
					S.length ? null : /* @__PURE__ */ h(E, {
						small: !0,
						"data-testid": "factory-status-warnings",
						children: x ? t.status.warningsNever : o.alive ? t.status.warningsNone : t.status.warningsLast
					})
				] }) : null
			]
		})
	});
}
// src/factory/styles.ts
var dc = "\n.ahk-f-about { margin: 0 0 12px; font-size: 13px; color: var(--ahk-quiet); }\n.ahk-f-about > summary { width: fit-content; padding: 4px 0; cursor: pointer; }\n.ahk-f-about > summary:hover { color: var(--text-strong, var(--text)); }\n.ahk-f-about > summary:focus-visible { outline: 2px solid var(--accent); outline-offset: 2px; border-radius: 2px; }\n.ahk-f-about > p { margin: 8px 0 0; }\n.ahk-f-head { display: flex; flex-wrap: wrap; align-items: center; gap: 8px 16px; margin: 0 0 12px; }\n.ahk-f-head h2 { margin: 0; font-size: 15px; color: var(--text-strong, var(--text)); }\n.ahk-f-head > .ahk-grow { flex-basis: 240px; }\n.ahk-f-stack { display: grid; gap: 16px; }\n.ahk-f-two { display: grid; grid-template-columns: repeat(auto-fit, minmax(min(280px, 100%), 1fr)); gap: 16px; align-items: start; }\n.ahk-f-title { font-weight: 600; color: var(--text-strong, var(--text)); overflow-wrap: anywhere; display: -webkit-box; -webkit-line-clamp: 2; -webkit-box-orient: vertical; overflow: hidden; }\n.ahk-f-sub { font-size: 12px; color: var(--ahk-quiet); }\n.ahk-f-link { color: var(--accent); text-decoration: underline; text-underline-offset: 3px; overflow-wrap: anywhere; }\n.ahk-f-link:hover { color: var(--text-strong, var(--text)); }\n.ahk-f-link:focus-visible { outline: 2px solid var(--accent); outline-offset: 2px; border-radius: 2px; }\n.ahk-f-state { display: inline-block; padding: 2px 10px; border-radius: 999px; border: 1px solid var(--ahk-line); font-size: 12px; white-space: nowrap; background: var(--ahk-inset); color: var(--text); }\n.ahk-f-state[data-tone=\"ok\"] { border-color: var(--ok, var(--border-strong, var(--border))); color: var(--ahk-good); }\n.ahk-f-state[data-tone=\"warn\"] { border-color: var(--danger); color: var(--ahk-bad); background: color-mix(in srgb, var(--danger) 10%, var(--ahk-inset)); }\n.ahk-f-state[data-tone=\"aim\"] { border-color: var(--accent); color: var(--text-strong, var(--text)); background: var(--accent-subtle); }\n.ahk-f-state[data-tone=\"muted\"] { color: var(--ahk-quiet); }\n.ahk-f-state[data-tone=\"unknown\"] { border-style: dashed; color: var(--ahk-quiet); font-family: var(--mono, monospace); }\n.ahk-f-steps { display: flex; align-items: center; gap: 0; margin: 0; padding: 0; list-style: none; }\n.ahk-f-steps[data-size=\"large\"] { flex-wrap: wrap; row-gap: 6px; }\n.ahk-f-steps li { position: relative; display: flex; align-items: center; }\n.ahk-f-steps li + li::before { content: \"\"; display: block; width: 8px; height: 2px; background: var(--ahk-line); }\n.ahk-f-steps li[data-done=\"true\"] + li::before { background: var(--ok, var(--accent)); }\n.ahk-f-step { display: block; width: 10px; height: 10px; border-radius: 999px; border: 2px solid var(--border-strong, var(--border)); background: var(--ahk-card); box-sizing: border-box; }\n.ahk-f-steps[data-size=\"large\"] .ahk-f-step { width: 14px; height: 14px; }\n.ahk-f-steps[data-size=\"large\"] li + li::before { width: 28px; }\nli[data-done=\"true\"] > .ahk-f-step { border-color: var(--ok, var(--accent)); background: var(--ok, var(--accent)); }\nli[data-current=\"true\"] > .ahk-f-step { border-color: var(--accent); background: var(--accent); box-shadow: 0 0 0 3px var(--accent-subtle); }\nli[data-moving=\"true\"] > .ahk-f-step { animation: ahk-f-pulse 1.8s ease-out infinite; }\nli[data-idle=\"true\"] > .ahk-f-step { border-color: var(--border-strong, var(--border)); background: var(--ahk-card); box-shadow: none; }\nli[data-failed=\"true\"] > .ahk-f-step { border-color: var(--danger); background: var(--danger); }\nli[data-off=\"true\"] > .ahk-f-step { border-color: var(--muted); background: var(--muted); }\n.ahk-f-stepname { margin-left: 6px; font-size: 12px; color: var(--ahk-quiet); white-space: nowrap; }\nli[data-current=\"true\"] > .ahk-f-stepname { color: var(--text-strong, var(--text)); font-weight: 600; }\n.ahk-f-unit { display: flex; align-items: center; gap: 8px; margin: 2px 0; font-size: 12px; white-space: nowrap; }\n.ahk-f-unit .ahk-mono { min-width: 22px; }\n.ahk-f-unit .ahk-f-steps { min-width: 154px; }\n.ahk-f-cell-now { min-width: 120px; max-width: 220px; overflow-wrap: anywhere; }\n.ahk-table td.ahk-f-cell-text { min-width: 140px; }\n.ahk-table td.ahk-f-cell-name { overflow-wrap: normal; }\n.ahk-table td.ahk-f-cell-files { min-width: 190px; }\n.ahk-table td.ahk-f-cell-cost { min-width: 106px; }\n.ahk-table td.ahk-f-cell-cost .ahk-note { white-space: normal; max-width: 150px; margin-left: auto; text-wrap: balance; word-break: keep-all; overflow-wrap: anywhere; }\n.ahk-f-list th:first-child, .ahk-f-list td:first-child { padding-left: 10px; }\n.ahk-f-row[data-attention=\"true\"] td { background: color-mix(in srgb, var(--danger) 7%, var(--ahk-card)); color: var(--text); }\n.ahk-f-row[data-attention=\"true\"] td:first-child { box-shadow: inset 3px 0 0 var(--danger); }\n.ahk-f-row[data-approval=\"true\"] td:first-child { box-shadow: inset 3px 0 0 var(--accent); }\n.ahk-f-attention { border: 1px solid var(--danger); border-radius: 12px; padding: 14px 16px; background: color-mix(in srgb, var(--danger) 8%, var(--ahk-card)); color: var(--text); }\n.ahk-f-attention h3 { margin: 0 0 6px; font-size: 14px; color: var(--ahk-bad); font-weight: 600; }\n.ahk-f-approve { margin-top: 12px; border: 1px solid var(--accent); border-radius: 12px; padding: 14px 16px; background: var(--accent-subtle); color: var(--text); }\n.ahk-f-approve h3 { margin: 0 0 6px; font-size: 14px; color: var(--text-strong, var(--text)); font-weight: 600; }\n.ahk-f-approve:focus { outline: 2px solid var(--accent); outline-offset: 2px; }\n.ahk-f-planhead { margin: 18px 0 4px; padding-top: 14px; border-top: 1px solid var(--ahk-line); }\n.ahk-f-tab .ahk-pre.ahk-f-text { max-height: min(60vh, 460px); white-space: break-spaces; }\n.ahk-f-text:focus-visible, .ahk-f-says:focus-visible { outline: 2px solid var(--accent); outline-offset: 2px; }\n.ahk-f-start { position: relative; }\n.ahk-f-start:focus { outline: none; }\n.ahk-f-start .ahk-f-approve .ahk-note, .ahk-f-start .ahk-f-approve dt { color: var(--text); }\n.ahk-f-start > .ahk-notice, .ahk-f-approve > .ahk-notice, .ahk-f-says > .ahk-notice { margin: 12px 0 0; }\n.ahk-f-says { border-radius: 8px; }\n.ahk-f-whole { margin-top: 12px; }\n.ahk-f-whole > summary { cursor: pointer; font-size: 13px; color: var(--text); }\n.ahk-f-whole > summary + * { margin-top: 8px; }\n.ahk-f-before { margin: 0 0 12px; border: 1px solid var(--ahk-line); border-radius: 12px; padding: 12px 16px; background: var(--ahk-inset); color: var(--text); font-size: 13px; }\n.ahk-f-before > summary { cursor: pointer; font-size: 14px; font-weight: 600; color: var(--text-strong, var(--text)); }\n.ahk-f-points { margin: 4px 0; padding-left: 20px; list-style: disc; font-size: 13px; }\n.ahk-f-points li { margin: 2px 0; }\n.ahk-f-ask { margin-top: 4px; font-size: 12px; font-weight: 600; color: var(--text-strong, var(--text)); }\n.ahk-page .ahk-f-fixed { font-size: 13px; color: var(--text); }\n.ahk-f-wait { margin-top: 12px; border: 1px dashed var(--accent); border-radius: 12px; padding: 12px 16px; background: var(--ahk-inset); color: var(--text); }\n.ahk-f-wait h3 { margin: 0 0 4px; font-size: 13px; color: var(--text-strong, var(--text)); }\n.ahk-f-wait[data-dead=\"true\"] { border: 1px solid var(--danger); }\n.ahk-f-wait[data-dead=\"true\"] h3, .ahk-f-tab .ahk-warn { color: var(--ahk-bad); }\n.ahk-f-facts { display: grid; grid-template-columns: fit-content(45%) minmax(0, 1fr); gap: 4px 16px; margin: 8px 0; font-size: 13px; }\n.ahk-f-facts dt { color: var(--ahk-quiet); font-size: 12px; }\n.ahk-f-facts dd { margin: 0; overflow-wrap: anywhere; color: var(--text); }\n.ahk-f-timeline { margin: 0; padding: 0; list-style: none; border-left: 2px solid var(--ahk-line); }\n.ahk-f-timeline li { position: relative; padding: 2px 0 8px 14px; font-size: 13px; }\n.ahk-f-timeline li::before { content: \"\"; position: absolute; left: -6px; top: 8px; width: 10px; height: 10px; border-radius: 999px; background: var(--ahk-card); border: 2px solid var(--border-strong, var(--border)); box-sizing: border-box; }\n.ahk-f-timeline li[data-tone=\"warn\"]::before { border-color: var(--danger); background: var(--danger); }\n.ahk-f-timeline li[data-tone=\"ok\"]::before { border-color: var(--ok, var(--accent)); background: var(--ok, var(--accent)); }\n.ahk-f-form { display: grid; grid-template-columns: repeat(auto-fit, minmax(min(240px, 100%), 1fr)); gap: 4px 20px; }\n.ahk-f-form .ahk-field { margin-top: 8px; }\n.ahk-f-tab .ahk-field > input[type=\"text\"], .ahk-f-tab .ahk-field > input[type=\"number\"] { margin-left: 0; }\n.ahk-f-tab .ahk-scroll { position: relative; }\n.ahk-f-tab .ahk-mono, .ahk-f-tab strong { unicode-bidi: isolate; }\n.ahk-f-stopped { display: flex; flex-wrap: wrap; align-items: center; gap: 8px 16px; margin: 0 0 12px; }\n.ahk-f-panel:focus { outline: none; }\n.ahk-card .ahk-f-big { font-size: 22px; font-weight: 600; color: var(--text-strong, var(--text)); }\n.ahk-card .ahk-f-big[data-tone=\"warn\"] { color: var(--ahk-bad); }\n.ahk-card .ahk-f-big[data-tone=\"ok\"] { color: var(--ahk-good); }\n@keyframes ahk-f-pulse { 0% { box-shadow: 0 0 0 3px var(--accent-subtle); } 50% { box-shadow: 0 0 0 6px var(--accent-subtle); } 100% { box-shadow: 0 0 0 3px var(--accent-subtle); } }\n@media (prefers-reduced-motion: reduce) { li[data-moving=\"true\"] > .ahk-f-step { animation: none; } }\n", el = "\n@container ahk-page (max-width: 639px) {\n  .ahk-f-headline > .ahk-grow { flex-basis: 100%; order: 1; }\n  .ahk-f-steps[data-size=\"large\"] .ahk-f-stepname { display: none; }\n  .ahk-f-steps[data-size=\"large\"] li + li::before { width: 7px; }\n  .ahk-f-plan, .ahk-f-plan tbody, .ahk-f-plan tr, .ahk-f-plan td { display: block; }\n  .ahk-f-plan thead { display: none; }\n  .ahk-f-plan tr { padding: 8px 0; border-bottom: 1px solid var(--ahk-line); }\n  .ahk-table.ahk-f-plan td { min-width: 0; padding: 2px 0; border-bottom: 0; white-space: normal; }\n  .ahk-f-plan td::before { content: attr(data-label) \": \"; font-family: var(--font-body, inherit); color: var(--ahk-quiet); }\n  .ahk-f-unitrow { grid-template-columns: auto minmax(0, 1fr); }\n  .ahk-f-unitrow > .ahk-f-since { grid-column: 2; white-space: normal; }\n}\n";
// src/factory/FactoryTab.tsx
function tl({ client: e, approvals: t = null, place: n, useWords: r, shown: i = !0 }) {
	let a = r(), o = st(a), { page: s, opened: l, jumps: u, jump: d, open: m } = n, [_, v] = p(!1);
	s === "create" && !_ && v(!0);
	let y = f(null);
	c(() => {
		u && y.current?.focus({ preventScroll: !0 });
	}, [u]);
	let b = () => d("status");
	return /* @__PURE__ */ g("div", {
		className: "ahk-f-tab",
		"data-testid": "factory-tab",
		children: [
			/* @__PURE__ */ h("style", { children: dc }),
			/* @__PURE__ */ h("style", { children: el }),
			/* @__PURE__ */ g("details", {
				className: "ahk-f-about",
				"data-testid": "factory-about",
				children: [/* @__PURE__ */ h("summary", { children: o.about }), /* @__PURE__ */ h("p", { children: o.intro })]
			}),
			/* @__PURE__ */ g("div", {
				ref: y,
				tabIndex: -1,
				className: "ahk-f-panel",
				role: "region",
				"aria-label": o.pages[s],
				"data-testid": "factory-panel",
				children: [
					s === "list" ? /* @__PURE__ */ h(ds, {
						client: e,
						words: o,
						base: a,
						shown: i,
						onOpen: m,
						onCreate: () => d("create"),
						onStatus: b
					}) : null,
					s === "detail" && l ? /* @__PURE__ */ h(ls, {
						client: e,
						approvals: t,
						words: o,
						base: a,
						id: l,
						shown: i,
						onBack: () => d("list"),
						onStatus: b
					}, l) : null,
					_ ? /* @__PURE__ */ h("div", {
						hidden: s !== "create",
						children: /* @__PURE__ */ h(ua, {
							client: e,
							words: o,
							base: a,
							shown: i && s === "create",
							onOpen: m,
							onStatus: b
						})
					}) : null,
					s === "settings" ? /* @__PURE__ */ h(oc, {
						client: e,
						words: o,
						base: a,
						shown: i,
						onStatus: b
					}) : null,
					s === "status" ? /* @__PURE__ */ h(uc, {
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
var nl = [
	"list",
	"create",
	"settings",
	"status"
];
function rl() {
	let [e, t] = p({
		page: "list",
		opened: null,
		jumps: 0
	}), n = d(() => ({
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
var il = "nothing-chosen", al = {
	missing: "muted",
	unfinished: "warn",
	installed: "ok",
	changed: "warn"
}, ol = (e) => e === "missing" || e === "unfinished";
function sl({ client: e, onInstalled: i }) {
	let a = F(), [o, s] = p(null), [l, u] = p([]), [d, _] = p([]), [v, y] = p(null), [b, x] = p(null), [S, k] = p(!1), [A, j] = p(null), [M, N] = p(0), P = f(null), I = f(null), L = async () => {
		x(null);
		try {
			s(await e.kit());
		} catch (e) {
			x(e ?? /* @__PURE__ */ Error("unknown"));
		}
	};
	c(() => {
		L();
	}, [e]), c(() => {
		let t = !1;
		if (!l.length) y(null);
		else return e.plan(l).then((e) => {
			t || y(e);
		}).catch((e) => {
			t || x(e ?? /* @__PURE__ */ Error("unknown"));
		}), () => {
			t = !0;
		};
	}, [e, l]), c(() => {
		let e = P.current;
		if (!M || !e) return;
		e.scrollTop = 0;
		let t = e.closest(".ahk-dock"), n = document.activeElement;
		(!n || n === document.body || t.contains(n)) && (getComputedStyle(t).position !== "sticky" && e.scrollIntoView?.({ block: "start" }), e.focus({ preventScroll: !0 }));
	}, [M]);
	let R = (e) => {
		j(null), x(null), u(e);
	}, z = (e, t) => R((n) => t ? Array.from(/* @__PURE__ */ new Set([...n, e])) : n.filter((t) => t !== e)), B = () => {
		I.current?.scrollIntoView?.({ block: "start" }), I.current?.focus({ preventScroll: !0 });
	}, ee = async () => {
		if (!l.length) x(il);
		else {
			k(!0), x(null);
			try {
				let t = await e.install(l, d.filter((e) => l.includes(e)));
				j(t), u([]), _([]), await L(), i();
			} catch (e) {
				x(e ?? /* @__PURE__ */ Error("unknown"));
			} finally {
				k(!1), N((e) => e + 1);
			}
		}
	}, V = v ?? [], H = new Set(V.map((e) => e.name)), U = l.length > 0 && v !== null && H.size === l.length && l.every((e) => H.has(e)), W = l.length > 0 && !U && !b, G = (e) => e.exists && !d.includes(e.name), K = U ? V.filter(G).length : 0, q = A?.failed ?? [], J = q.filter((e) => e.other), te = Array.from(new Set(q.filter((e) => !e.other).map((e) => C(e.thrown, a).message))), ne = (e) => q.some((t) => !t.stays && o?.find((e) => e.name === t.name)?.state === e), re = b ? /* @__PURE__ */ h(D, {
		"data-testid": "kit-error",
		children: b === il ? a.kit.nothingChosen : C(b, a).message
	}) : null, Y = A && (A.written.length || A.skipped.length) ? A : null, X = !!Y?.written.length, ie = o ? /* @__PURE__ */ g(O, {
		"data-testid": "kit-dock",
		notice: /* @__PURE__ */ g("div", {
			ref: P,
			className: "ahk-dock-messages",
			"data-testid": "kit-messages",
			...re || q.length || Y ? {
				tabIndex: 0,
				role: "group",
				"aria-label": a.kit.messages
			} : {},
			children: [
				re,
				q.length ? /* @__PURE__ */ g(D, {
					"data-testid": "kit-failed",
					children: [
						/* @__PURE__ */ g("p", { children: [
							a.kit.failed,
							": ",
							q.map((e) => e.name).join(", ")
						] }),
						J.map((e) => /* @__PURE__ */ g("p", { children: [
							/* @__PURE__ */ h("span", {
								className: "ahk-mono",
								children: e.name
							}),
							": ",
							a.kit.twin(e.other ?? "")
						] }, e.name)),
						te.map((e) => /* @__PURE__ */ h("p", { children: e }, e)),
						ne("unfinished") ? /* @__PURE__ */ h("p", { children: a.kit.hintUnfinished }) : null,
						ne("changed") ? /* @__PURE__ */ h("p", { children: a.kit.hintChanged }) : null
					]
				}) : null,
				Y ? /* @__PURE__ */ g("div", {
					className: "ahk-notice",
					"data-tone": "ok",
					role: "status",
					"data-testid": "kit-result",
					children: [
						/* @__PURE__ */ h("p", { children: a.kit.done }),
						/* @__PURE__ */ g("p", { children: [
							a.kit.written,
							": ",
							Y.written.length ? Y.written.map((e) => e.name).join(", ") : a.detail.none
						] }),
						/* @__PURE__ */ g("p", { children: [
							a.kit.skipped,
							": ",
							Y.skipped.length ? Y.skipped.map((e) => e.name).join(", ") : a.detail.none
						] }),
						X ? /* @__PURE__ */ h("p", { children: a.kit.afterInstall }) : null
					]
				}) : null
			]
		}),
		children: [
			/* @__PURE__ */ h(n, {
				primary: !0,
				busy: S,
				disabled: !U,
				onClick: () => void ee(),
				"data-testid": "kit-install",
				children: S ? a.kit.installing : a.kit.install
			}),
			/* @__PURE__ */ h("span", {
				className: "ahk-dock-count",
				"data-testid": "kit-count",
				children: a.kit.picked(l.length)
			}),
			W ? /* @__PURE__ */ h("span", {
				className: "ahk-note",
				children: a.loading
			}) : null,
			K ? /* @__PURE__ */ h("span", {
				className: "ahk-note",
				"data-testid": "kit-will-skip",
				children: a.kit.skipping(K)
			}) : null,
			l.length ? /* @__PURE__ */ h("button", {
				type: "button",
				className: "ahk-rowbtn",
				onClick: B,
				"data-testid": "kit-see-files",
				children: a.kit.seeFiles
			}) : null
		]
	}) : null;
	return /* @__PURE__ */ h(w, {
		"data-testid": "kit-panel",
		title: a.kit.heading,
		intro: /* @__PURE__ */ g(m, { children: [/* @__PURE__ */ h("p", { children: a.kit.intro }), /* @__PURE__ */ h("p", {
			"data-testid": "kit-crew-note",
			children: a.kit.crewNote
		})] }),
		actions: o ? /* @__PURE__ */ h(n, {
			onClick: () => R(() => o.filter((e) => ol(e.state)).map((e) => e.name)),
			"data-testid": "kit-select-missing",
			children: o.some((e) => e.state === "unfinished") ? a.kit.selectToInstall : a.kit.selectMissing
		}) : null,
		dock: ie,
		children: /* @__PURE__ */ g("div", {
			className: "ahk-card",
			children: [
				o ? null : re,
				!o && !b ? /* @__PURE__ */ h(T, { children: a.loading }) : null,
				o ? /* @__PURE__ */ g(m, { children: [
					o.some((e) => e.state === "changed") ? /* @__PURE__ */ h("p", {
						className: "ahk-note",
						"data-testid": "kit-changed-why",
						children: a.kit.changedWhy
					}) : null,
					o.map((e) => /* @__PURE__ */ g("div", {
						className: "ahk-kitrow",
						"data-picked": l.includes(e.name) ? "true" : "false",
						"data-testid": `kit-row-${e.name}`,
						children: [
							/* @__PURE__ */ h("input", {
								type: "checkbox",
								checked: l.includes(e.name),
								onChange: (t) => z(e.name, t.target.checked),
								"aria-label": `${a.kit.select} ${e.name}`,
								"data-testid": `kit-pick-${e.name}`
							}),
							/* @__PURE__ */ h("span", {
								className: "ahk-kitname",
								children: e.name
							}),
							/* @__PURE__ */ h(t, {
								variant: al[e.state],
								"data-testid": `kit-state-${e.name}`,
								children: a.kit[e.state]
							}),
							/* @__PURE__ */ h("span", {
								className: "ahk-kitabout",
								children: e.description
							}),
							ol(e.state) ? null : /* @__PURE__ */ g("label", {
								className: "ahk-note",
								style: { gridColumn: 2 },
								children: [
									/* @__PURE__ */ h("input", {
										type: "checkbox",
										checked: d.includes(e.name),
										onChange: (t) => _((n) => t.target.checked ? [...n, e.name] : n.filter((t) => t !== e.name)),
										"data-testid": `kit-overwrite-${e.name}`
									}),
									" ",
									a.kit.overwrite
								]
							}),
							e.state === "unfinished" ? /* @__PURE__ */ h("span", {
								className: "ahk-note",
								style: { gridColumn: 2 },
								"data-testid": `kit-hint-${e.name}`,
								children: a.kit.unfinishedHint
							}) : null,
							e.tools.some((e) => e.startsWith("@")) ? /* @__PURE__ */ h("span", {
								className: "ahk-note",
								style: { gridColumn: 2 },
								"data-testid": `kit-crew-row-note-${e.name}`,
								children: a.kit.crewRowNote
							}) : null
						]
					}, e.name)),
					/* @__PURE__ */ g("div", {
						className: "ahk-plan",
						children: [
							/* @__PURE__ */ h("h3", {
								ref: I,
								tabIndex: -1,
								children: a.kit.preview
							}),
							l.length ? null : /* @__PURE__ */ h(E, {
								small: !0,
								children: a.kit.previewEmpty
							}),
							W ? /* @__PURE__ */ h(T, { children: a.loading }) : null,
							V.map((e) => /* @__PURE__ */ g("details", {
								className: "ahk-planfile",
								"data-testid": `kit-plan-${e.name}`,
								children: [/* @__PURE__ */ g("summary", { children: [
									/* @__PURE__ */ h("span", {
										className: "ahk-mono",
										children: e.path
									}),
									" —",
									" ",
									e.exists ? `${a.kit.exists}: ${G(e) ? a.kit.willSkip : a.kit.overwrite}` : e.unfinished ? a.kit.willFill : a.kit.willWrite
								] }), /* @__PURE__ */ h(r, {
									content: `\`\`\`json
${e.content}
\`\`\``,
									readOnlyCode: !0
								})]
							}, e.name))
						]
					}),
					X ? null : /* @__PURE__ */ h("p", {
						className: "ahk-note",
						children: a.kit.afterInstall
					})
				] }) : null
			]
		})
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
}, cl = .52, ll = $.width - $.textX - $.textRight, ul = Math.floor(ll / (13 * cl)), dl = Math.floor(ll / (11 * cl)), eu = "…", tu = 2;
function nu(e) {
	let t = e.codePointAt(0) ?? 0;
	return t < 128 ? /[ijlI.,:;'!| ftr()[\]/\\-]/.test(e) ? 1 : /[mwMW@%&]/.test(e) ? 1.8 : /[A-Z]/.test(e) ? 1.4 : 1.1 : t >= 65377 && t <= 65439 ? 1 : 2;
}
function ru(e) {
	return e.replace(/\s+/g, " ").trim();
}
function iu(e) {
	let t = 0;
	for (let n of ru(e)) t += nu(n);
	return t;
}
function au(e, t) {
	let n = ru(e);
	if (iu(n) <= t) return n;
	let r = t - tu, i = 0, a = "";
	for (let e of n) {
		let t = nu(e);
		if (i + t > r) break;
		i += t, a += e;
	}
	return a.trimEnd() + eu;
}
function ou(e, t) {
	return Number(t.state === "running") - Number(e.state === "running") || (su(t.started) ?? -1e400) - (su(e.started) ?? -1e400) || (e.id < t.id ? -1 : +(e.id > t.id));
}
function su(e) {
	if (!e) return null;
	let t = Date.parse(e);
	return Number.isNaN(t) ? null : t;
}
function cu(e, t) {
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
function lu(e, t) {
	let n = /* @__PURE__ */ new Map(), r = /* @__PURE__ */ new Map(), i = e.filter((t, n) => e.findIndex((e) => e.id === t.id) === n);
	if (!i.length) return {
		width: 0,
		height: 0,
		at: n,
		depth: r
	};
	let a = cu(i, t), o = /* @__PURE__ */ new Map(), s = [];
	for (let e of i) {
		let t = a.get(e.id);
		t === void 0 ? s.push(e) : o.set(t, [...o.get(t) ?? [], e]);
	}
	s.sort(ou);
	for (let e of o.values()) e.sort(ou);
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
var uu = 2e3, du = 6e3, ed = 700, td = [
	"running",
	"idle",
	"done"
];
function nd() {
	try {
		return typeof window < "u" && typeof window.matchMedia == "function" && window.matchMedia("(prefers-reduced-motion: reduce)").matches;
	} catch {
		return !1;
	}
}
function rd(e) {
	return e === "running" ? "ok" : e === "done" ? "muted" : "aim";
}
function id({ state: e, cx: t, cy: n }) {
	return e === "running" ? /* @__PURE__ */ h("circle", {
		className: "ahk-mark",
		"data-mark": "running",
		cx: t,
		cy: n,
		r: 5
	}) : e === "idle" ? /* @__PURE__ */ h("circle", {
		className: "ahk-mark",
		"data-mark": "idle",
		cx: t,
		cy: n,
		r: 4.25
	}) : /* @__PURE__ */ h("path", {
		className: "ahk-mark",
		"data-mark": "done",
		d: `M ${t - 4.5} ${n + .5} L ${t - 1.25} ${n + 3.75} L ${t + 4.75} ${n - 3.5}`
	});
}
function ad({ client: e, project: r, shown: i, pollMs: a = uu, known: o, onOpen: l }) {
	let _ = F(), [v, y] = p(null), [b, x] = p(null), [S, O] = p(null), [k, A] = p("recent"), [j] = p(nd), M = f(null), N = f(/* @__PURE__ */ new Map()), P = f(/* @__PURE__ */ new Map()), I = f(null), [, R] = p(0), z = f(null), B = () => typeof document > "u" || document.visibilityState !== "hidden", V = s(async () => {
		try {
			let t = await e.activity(r, M.current, k);
			M.current = t.now;
			let n = Date.now();
			for (let e of t.recent) N.current.set(e.to, n + du);
			if (I.current) for (let e of t.nodes) I.current.has(e.id) || P.current.set(e.id, n + ed);
			I.current = new Set(t.nodes.map((e) => e.id));
			for (let e of [N.current, P.current]) for (let [t, r] of e) r <= n && e.delete(t);
			y(t), x(null);
		} catch (e) {
			x(e ?? /* @__PURE__ */ Error("unknown"));
		}
	}, [
		e,
		r,
		k
	]);
	c(() => {
		M.current = null, N.current.clear(), P.current.clear(), I.current = null, O(null), y(null);
	}, [r]), c(() => {
		P.current.clear(), I.current = null;
	}, [k]), c(() => {
		if (!i) return;
		let e = !1, t = () => {
			!e && B() && V();
		};
		t();
		let n = a > 0 ? window.setInterval(t, a) : 0, r = () => {
			document.visibilityState === "visible" && t();
		};
		document.addEventListener("visibilitychange", r);
		let o = a > 0 ? window.setInterval(() => R((e) => e + 1), 1e3) : 0;
		return () => {
			e = !0, n && window.clearInterval(n), o && window.clearInterval(o), document.removeEventListener("visibilitychange", r);
		};
	}, [
		i,
		V,
		a
	]), u(() => {
		for (let e of z.current?.querySelectorAll(".ahk-label, .ahk-sublabel") ?? []) e.removeAttribute("textLength"), e.removeAttribute("lengthAdjust"), typeof e.getComputedTextLength == "function" && e.getComputedTextLength() > ll && (e.setAttribute("textLength", String(ll)), e.setAttribute("lengthAdjust", "spacingAndGlyphs"));
	});
	let H = v?.nodes ?? [], U = v?.edges ?? [], W = d(() => lu(H, U), [H, U]), G = d(() => new Map(H.map((e) => [e.id, e])), [H]), K = S ? G.get(S) ?? null : null, q = K && l && o?.has(K.agent) ? K.agent : "", J = Date.now(), te = (e) => !j && (N.current.get(e) ?? 0) > J, ne = (e) => !j && (P.current.get(e) ?? 0) > J, re = v?.hidden ?? 0, Y = v?.total ?? H.length, X = Math.max(1, Math.round((v?.window_seconds ?? 3600) / 60)), ie = Math.max(1, Math.round((a > 0 ? a : uu) / 1e3));
	return /* @__PURE__ */ h(w, {
		title: _.live.heading,
		intro: _.live.intro(ie),
		actions: /* @__PURE__ */ g("div", {
			className: "ahk-seg",
			role: "group",
			"aria-label": _.live.showLabel,
			children: [/* @__PURE__ */ h("button", {
				type: "button",
				className: "ahk-segbtn",
				"aria-pressed": k === "recent",
				onClick: () => A("recent"),
				"data-testid": "live-show-recent",
				children: _.live.showRecent
			}), /* @__PURE__ */ h("button", {
				type: "button",
				className: "ahk-segbtn",
				"aria-pressed": k === "all",
				onClick: () => A("all"),
				"data-testid": "live-show-all",
				children: _.live.showAll
			})]
		}),
		children: /* @__PURE__ */ g("div", {
			className: "ahk-card",
			children: [
				b ? /* @__PURE__ */ h(D, { children: C(b, _).message }) : null,
				v ? /* @__PURE__ */ g("div", {
					className: "ahk-stats",
					children: [/* @__PURE__ */ h("ul", {
						className: "ahk-counts",
						"aria-label": _.live.countsLabel,
						"data-testid": "live-counts",
						children: td.map((e) => /* @__PURE__ */ g("li", {
							className: "ahk-count",
							"data-state": e,
							"data-testid": `live-count-${e}`,
							children: [
								/* @__PURE__ */ h("svg", {
									className: "ahk-markicon",
									viewBox: "0 0 14 14",
									width: 14,
									height: 14,
									"aria-hidden": "true",
									children: /* @__PURE__ */ h(id, {
										state: e,
										cx: 7,
										cy: 7
									})
								}),
								_.state[e],
								" ",
								/* @__PURE__ */ h("strong", { children: v.counts?.[e] ?? 0 })
							]
						}, e))
					}), /* @__PURE__ */ h("span", {
						className: "ahk-note",
						"data-testid": "live-updated",
						children: _.live.updatedAt(ee(v.now, _))
					})]
				}) : null,
				v ? /* @__PURE__ */ g("p", {
					className: "ahk-note",
					"data-testid": "live-scope",
					children: [k === "recent" ? _.live.recentHint(X) : _.live.allHint(v.limit ?? H.length), re > 0 ? /* @__PURE__ */ g("span", {
						"data-testid": "live-hidden",
						children: [" ", _.live.hidden(re)]
					}) : null]
				}) : null,
				!v && !b ? /* @__PURE__ */ h(T, { children: _.loading }) : null,
				/* @__PURE__ */ g("div", {
					className: "ahk-layout",
					children: [/* @__PURE__ */ g("div", {
						className: "ahk-graphcol",
						children: [
							v && H.length === 0 ? /* @__PURE__ */ h(E, {
								"data-testid": "live-empty",
								children: Y === 0 ? _.live.empty : /* @__PURE__ */ g(m, { children: [/* @__PURE__ */ h("p", { children: _.live.emptyRecent }), k === "recent" ? /* @__PURE__ */ h(n, {
									onClick: () => A("all"),
									"data-testid": "live-empty-show-all",
									children: _.live.emptyRecentAction
								}) : null] })
							}) : null,
							H.length > 0 ? /* @__PURE__ */ h("div", {
								className: "ahk-graphwrap",
								role: "group",
								"aria-label": _.live.frameLabel,
								tabIndex: 0,
								"data-testid": "live-frame",
								children: /* @__PURE__ */ g("svg", {
									ref: z,
									className: "ahk-graph",
									width: W.width,
									height: W.height,
									viewBox: `0 0 ${W.width} ${W.height}`,
									role: "group",
									"aria-label": _.live.heading,
									"data-testid": "live-graph",
									"data-reduced-motion": j ? "true" : void 0,
									children: [U.map((e) => {
										let t = W.at.get(e.from), n = W.at.get(e.to);
										return !t || !n ? null : /* @__PURE__ */ h("path", {
											className: te(e.to) ? "ahk-edge ahk-flow" : "ahk-edge",
											"data-live": G.get(e.to)?.state === "running" ? "true" : void 0,
											"data-testid": "live-edge",
											d: function(e, t) {
												let n = e.x + e.width, r = e.y + e.height / 2, i = t.x, a = t.y + t.height / 2, o = Math.max((i - n) / 2, 12);
												return `M ${n} ${r} C ${n + o} ${r}, ${i - o} ${a}, ${i} ${a}`;
											}(t, n)
										}, `${e.from}->${e.to}`);
									}), H.map((e) => {
										let t = W.at.get(e.id);
										if (!t) return null;
										let n = e.agent || e.label || e.id, r = function(e, t) {
											let n = t.kind[e.kind] ?? e.kind;
											return e.kind === "subagent" ? e.task_preview || n : e.label && e.label !== e.agent && e.label !== e.id ? e.label : n;
										}(e, _), i = e.state === "running", a = t.x + $.markX, o = t.y + t.height / 2, s = () => O(e.id);
										return /* @__PURE__ */ g("g", {
											className: ne(e.id) ? "ahk-cardg ahk-appear" : "ahk-cardg",
											children: [
												/* @__PURE__ */ h("title", { children: `${n}
${r}` }),
												/* @__PURE__ */ h("rect", {
													className: "ahk-node",
													"data-state": e.state,
													"data-kind": e.kind,
													"data-selected": S === e.id ? "true" : void 0,
													"data-testid": "live-node",
													x: t.x,
													y: t.y,
													width: t.width,
													height: t.height,
													rx: e.kind === "subagent" ? t.height / 2 : e.kind === "chat" ? 12 : 4,
													tabIndex: 0,
													role: "button",
													"aria-label": `${_.live.select(n)}: ${_.kind[e.kind] ?? e.kind}, ${_.state[e.state]}`,
													"aria-current": S === e.id ? "true" : void 0,
													onClick: s,
													onKeyDown: (e) => {
														(e.key === "Enter" || e.key === " ") && (e.preventDefault(), s());
													}
												}),
												i && !j ? /* @__PURE__ */ h("circle", {
													className: "ahk-ring ahk-pulse",
													cx: a,
													cy: o,
													r: 5
												}) : null,
												/* @__PURE__ */ h(id, {
													state: e.state,
													cx: a,
													cy: o
												}),
												/* @__PURE__ */ h("text", {
													className: "ahk-label",
													x: t.x + $.textX,
													y: t.y + $.labelY,
													children: au(n, ul)
												}),
												/* @__PURE__ */ h("text", {
													className: "ahk-sublabel",
													x: t.x + $.textX,
													y: t.y + $.sublabelY,
													children: au(r, dl)
												})
											]
										}, e.id);
									})]
								})
							}) : null,
							/* @__PURE__ */ g("ul", {
								className: "ahk-legend",
								"aria-label": _.live.legend,
								children: [
									td.map((e) => /* @__PURE__ */ g("li", { children: [/* @__PURE__ */ h("svg", {
										className: "ahk-markicon",
										viewBox: "0 0 14 14",
										width: 14,
										height: 14,
										"aria-hidden": "true",
										children: /* @__PURE__ */ h(id, {
											state: e,
											cx: 7,
											cy: 7
										})
									}), _.state[e]] }, e)),
									/* @__PURE__ */ h("li", { children: _.live.legendChat }),
									/* @__PURE__ */ h("li", { children: _.live.legendSub }),
									/* @__PURE__ */ h("li", { children: _.live.legendEdge })
								]
							}),
							j ? /* @__PURE__ */ h("p", {
								className: "ahk-note",
								children: _.live.reduced
							}) : null
						]
					}), /* @__PURE__ */ g("aside", {
						className: "ahk-card ahk-inset",
						"aria-live": "polite",
						"data-testid": "live-detail",
						children: [/* @__PURE__ */ g("div", {
							className: "ahk-agenthead",
							children: [/* @__PURE__ */ h("h2", { children: _.live.detail }), q ? /* @__PURE__ */ g(n, {
								onClick: () => l?.(q),
								"data-testid": "live-open-agent",
								children: [_.live.openAgent, /* @__PURE__ */ h("span", {
									className: "ahk-hidden",
									children: _.live.openAgentOf(q)
								})]
							}) : null]
						}), K ? /* @__PURE__ */ h(od, {
							node: K,
							nodes: H,
							words: _
						}) : /* @__PURE__ */ h("p", {
							className: "ahk-muted",
							children: _.live.pickNode
						})]
					})]
				}),
				/* @__PURE__ */ g("details", {
					className: "ahk-live-tables",
					open: !0,
					hidden: H.length === 0,
					"data-testid": "live-tables",
					children: [/* @__PURE__ */ h("summary", { children: _.live.tableLabel }), /* @__PURE__ */ g("div", {
						className: "ahk-scroll",
						role: "region",
						"aria-label": _.live.tableLabel,
						tabIndex: 0,
						children: [/* @__PURE__ */ g("table", {
							className: "ahk-table",
							"aria-label": _.live.tableLabel,
							"data-testid": "live-table",
							children: [/* @__PURE__ */ h("thead", { children: /* @__PURE__ */ g("tr", { children: [
								/* @__PURE__ */ h("th", {
									scope: "col",
									children: _.list.name
								}),
								/* @__PURE__ */ h("th", {
									scope: "col",
									children: _.live.kind
								}),
								/* @__PURE__ */ h("th", {
									scope: "col",
									children: _.live.agent
								}),
								/* @__PURE__ */ h("th", {
									scope: "col",
									children: _.live.state
								}),
								/* @__PURE__ */ h("th", {
									scope: "col",
									children: _.live.started
								})
							] }) }), /* @__PURE__ */ h("tbody", { children: H.map((e) => /* @__PURE__ */ g("tr", {
								"aria-selected": S === e.id,
								children: [
									/* @__PURE__ */ h("td", { children: /* @__PURE__ */ h("button", {
										type: "button",
										className: "ahk-rowbtn",
										onClick: () => O(e.id),
										"aria-current": S === e.id ? "true" : void 0,
										"data-testid": `live-row-${e.id}`,
										children: e.label
									}) }),
									/* @__PURE__ */ h("td", {
										className: "ahk-nowrap",
										children: _.kind[e.kind] ?? e.kind
									}),
									/* @__PURE__ */ h("td", { children: e.agent }),
									/* @__PURE__ */ h("td", {
										className: "ahk-nowrap",
										children: /* @__PURE__ */ h(t, {
											variant: rd(e.state),
											children: _.state[e.state]
										})
									}),
									/* @__PURE__ */ h("td", {
										className: "ahk-nowrap",
										children: L(e.started, _)
									})
								]
							}, e.id)) })]
						}), U.length ? /* @__PURE__ */ g("table", {
							className: "ahk-table",
							"aria-label": _.live.edgesLabel,
							children: [/* @__PURE__ */ h("thead", { children: /* @__PURE__ */ g("tr", { children: [
								/* @__PURE__ */ h("th", {
									scope: "col",
									children: _.live.from
								}),
								/* @__PURE__ */ h("th", {
									scope: "col",
									children: _.live.to
								}),
								/* @__PURE__ */ h("th", {
									scope: "col",
									children: _.live.at
								})
							] }) }), /* @__PURE__ */ h("tbody", { children: U.map((e) => /* @__PURE__ */ g("tr", { children: [
								/* @__PURE__ */ h("td", { children: G.get(e.from)?.label ?? e.from }),
								/* @__PURE__ */ h("td", { children: G.get(e.to)?.label ?? e.to }),
								/* @__PURE__ */ h("td", {
									className: "ahk-nowrap",
									children: L(e.at, _)
								})
							] }, `${e.from}->${e.to}`)) })]
						}) : null]
					})]
				})
			]
		})
	});
}
function od({ node: e, nodes: n, words: r }) {
	let i = n.filter((t) => t.agent === e.agent && t.state === "running");
	return /* @__PURE__ */ g("dl", { children: [
		/* @__PURE__ */ h("dt", {
			className: "ahk-note",
			children: r.list.name
		}),
		/* @__PURE__ */ h("dd", { children: e.label }),
		/* @__PURE__ */ h("dt", {
			className: "ahk-note",
			children: r.live.kind
		}),
		/* @__PURE__ */ h("dd", { children: r.kind[e.kind] ?? e.kind }),
		/* @__PURE__ */ h("dt", {
			className: "ahk-note",
			children: r.live.agent
		}),
		/* @__PURE__ */ h("dd", { children: e.agent || r.detail.none }),
		/* @__PURE__ */ h("dt", {
			className: "ahk-note",
			children: r.live.state
		}),
		/* @__PURE__ */ h("dd", { children: /* @__PURE__ */ h(t, {
			variant: rd(e.state),
			children: r.state[e.state]
		}) }),
		/* @__PURE__ */ h("dt", {
			className: "ahk-note",
			children: r.live.started
		}),
		/* @__PURE__ */ h("dd", { children: L(e.started, r) }),
		/* @__PURE__ */ h("dt", {
			className: "ahk-note",
			children: r.live.updated
		}),
		/* @__PURE__ */ h("dd", { children: L(e.updated, r) }),
		e.project ? /* @__PURE__ */ g(m, { children: [/* @__PURE__ */ h("dt", {
			className: "ahk-note",
			children: r.live.project
		}), /* @__PURE__ */ h("dd", {
			className: "ahk-mono",
			children: e.project
		})] }) : null,
		e.task_preview ? /* @__PURE__ */ g(m, { children: [/* @__PURE__ */ h("dt", {
			className: "ahk-note",
			children: r.live.task
		}), /* @__PURE__ */ h("dd", {
			"data-testid": "live-task",
			children: e.task_preview
		})] }) : null,
		/* @__PURE__ */ h("dt", {
			className: "ahk-note",
			children: r.live.sessions
		}),
		/* @__PURE__ */ h("dd", { children: i.length ? i.map((e) => e.label).join(", ") : r.detail.none })
	] });
}
// src/request.ts
var sd = "https://github.com/Sibakeny/agent-harness-kit/issues/new", cd = [
	"live",
	"factory",
	"agents",
	"spend",
	"kit"
];
function ld({ words: e, factoryWords: t, view: n, page: r, waiting: i, onView: a, onPage: o }) {
	let s = r === "detail" ? "list" : r;
	return /* @__PURE__ */ h("nav", {
		className: "ahk-nav",
		"aria-label": e.tabsLabel,
		children: /* @__PURE__ */ h("ul", { children: cd.map((r) => {
			let c = r === "factory" && n === "factory";
			return /* @__PURE__ */ g("li", {
				className: c ? "ahk-navopen" : void 0,
				children: [/* @__PURE__ */ g("button", {
					type: "button",
					id: `ahk-nav-${r}`,
					className: "ahk-navitem",
					"aria-current": n === r && !c ? "page" : void 0,
					"data-open": c || void 0,
					onClick: () => a(r),
					"data-testid": `tab-${r}`,
					children: [e.tabs[r], r === "factory" && i > 0 ? /* @__PURE__ */ g(m, { children: [" ", /* @__PURE__ */ g("span", {
						className: "ahk-tabcount",
						"data-testid": "tab-factory-waiting",
						children: [i, /* @__PURE__ */ g("span", {
							className: "ahk-hidden",
							children: [" ", e.tabWaiting]
						})]
					})] }) : null]
				}), c ? /* @__PURE__ */ g("ul", {
					className: "ahk-navsub",
					"aria-label": t.pagesLabel,
					children: [/* @__PURE__ */ h("li", {
						className: "ahk-navhead",
						"aria-hidden": "true",
						children: e.tabs.factory
					}), nl.map((e) => /* @__PURE__ */ h("li", { children: /* @__PURE__ */ h("button", {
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
var ud = [
	7,
	30,
	90
], dd = (e) => e.cost + e.estimated;
function ef(e, t) {
	if (dd(e) === 0) return t.spend.noAmount;
	let n = z(dd(e), t);
	return e.estimated > 0 ? t.spend.about(n) : n;
}
function tf(e, t) {
	let n = dd(e) > 0 ? ef(e, t) : "", r = e.credits > 0 ? t.spend.inCredits(B(e.credits, t)) : "";
	return n && r ? t.spend.both(n, r) : n || r || t.spend.noAmount;
}
function nf({ client: e, project: t, shown: r, known: i, onOpen: a }) {
	let o = F(), [l, u] = p(30), [d, _] = p(null), [v, y] = p(null), [b, x] = p(!1), S = f(0), O = s(async () => {
		let n = ++S.current;
		x(!0);
		try {
			let r = await e.spend(t, l);
			if (n !== S.current) return;
			_(r), y(null);
		} catch (e) {
			if (n !== S.current) return;
			_(null), y(e ?? /* @__PURE__ */ Error("unknown"));
		} finally {
			n === S.current && x(!1);
		}
	}, [
		e,
		t,
		l
	]);
	c(() => {
		r && O();
	}, [r, O]);
	let k = d && d.days === l && d.project === t ? d : null, A = k?.total, j = A ? dd(A) > 0 : !1, M = A ? A.credits > 0 : !1, N = k ? k.problems.length > 0 && !k.recorded : !1, P = (e) => {
		let [t, n] = j ? [dd(e), A ? dd(A) : 0] : [e.credits, A?.credits ?? 0];
		return t > 0 && n > 0 ? t / n : null;
	};
	return /* @__PURE__ */ h(w, {
		"data-testid": "spend-panel",
		title: o.spend.heading,
		intro: o.spend.intro,
		actions: /* @__PURE__ */ g(m, { children: [/* @__PURE__ */ h("div", {
			className: "ahk-seg",
			role: "group",
			"aria-label": o.spend.period,
			children: ud.map((e) => /* @__PURE__ */ h("button", {
				type: "button",
				className: "ahk-segbtn",
				"aria-pressed": l === e,
				onClick: () => u(e),
				"data-testid": `spend-days-${e}`,
				children: o.spend.days(e)
			}, e))
		}), /* @__PURE__ */ h(n, {
			onClick: () => void O(),
			busy: b,
			"data-testid": "spend-reload",
			children: o.reload
		})] }),
		supplement: k ? /* @__PURE__ */ g(m, { children: [
			k.agents.length && k.total.unpriced > 0 ? /* @__PURE__ */ h("p", {
				className: "ahk-note",
				"data-testid": "spend-unpriced",
				children: o.spend.unpricedNote(k.total.unpriced)
			}) : null,
			k.agents.length && M ? /* @__PURE__ */ h("p", {
				className: "ahk-note",
				"data-testid": "spend-credits-note",
				children: o.spend.creditsNote
			}) : null,
			k.elsewhere.turns > 0 ? /* @__PURE__ */ h("p", {
				className: "ahk-note",
				"data-testid": "spend-elsewhere",
				children: o.spend.elsewhere(tf(k.elsewhere, o))
			}) : null,
			/* @__PURE__ */ h("p", {
				className: "ahk-note",
				children: o.spend.source
			}),
			k.problems.length ? /* @__PURE__ */ g("details", {
				open: N,
				"data-testid": "spend-problems",
				children: [/* @__PURE__ */ g("summary", {
					className: "ahk-warn",
					children: [
						o.spend.problems,
						" (",
						k.problems.length,
						")"
					]
				}), /* @__PURE__ */ h("ul", {
					className: "ahk-mono",
					children: k.problems.map((e) => /* @__PURE__ */ g("li", { children: [
						e.name,
						": ",
						e.reason
					] }, e.name))
				})]
			}) : null
		] }) : null,
		children: /* @__PURE__ */ g("div", {
			className: "ahk-card",
			children: [
				v ? /* @__PURE__ */ h(D, { children: C(v, o).message }) : null,
				!k && !v ? /* @__PURE__ */ h(T, { children: o.loading }) : null,
				k && A ? k.agents.length ? /* @__PURE__ */ g(m, { children: [
					/* @__PURE__ */ g("dl", {
						className: "ahk-sums",
						"data-testid": "spend-total",
						children: [
							j || !M ? /* @__PURE__ */ g("div", { children: [/* @__PURE__ */ h("dt", { children: o.spend.dollars }), /* @__PURE__ */ h("dd", { children: ef(A, o) })] }) : null,
							M ? /* @__PURE__ */ g("div", { children: [/* @__PURE__ */ h("dt", { children: o.spend.credits }), /* @__PURE__ */ h("dd", { children: B(A.credits, o) })] }) : null,
							/* @__PURE__ */ g("div", { children: [/* @__PURE__ */ h("dt", { children: o.spend.turns }), /* @__PURE__ */ h("dd", { children: A.turns.toLocaleString(o.locale) })] })
						]
					}),
					A.estimated > 0 ? /* @__PURE__ */ g("div", {
						className: "ahk-note",
						"data-testid": "spend-estimated",
						children: [/* @__PURE__ */ h("p", { children: o.spend.estimatedNote(z(A.estimated, o)) }), /* @__PURE__ */ g("details", {
							className: "ahk-parts",
							children: [/* @__PURE__ */ h("summary", { children: o.spend.estimateHow }), /* @__PURE__ */ h("p", { children: o.spend.estimateWhy })]
						})]
					}) : null,
					/* @__PURE__ */ h("div", {
						className: "ahk-scroll",
						role: "region",
						"aria-label": o.spend.tableLabel,
						tabIndex: 0,
						"data-testid": "spend-scroll",
						children: /* @__PURE__ */ g("table", {
							className: "ahk-table ahk-apart",
							"data-testid": "spend-table",
							children: [/* @__PURE__ */ h("thead", { children: /* @__PURE__ */ g("tr", { children: [
								/* @__PURE__ */ h("th", {
									scope: "col",
									className: "ahk-who",
									children: o.list.name
								}),
								/* @__PURE__ */ h("th", {
									scope: "col",
									children: j && M ? o.spend.shareDollars : o.spend.share
								}),
								j || !M ? /* @__PURE__ */ h("th", {
									scope: "col",
									className: "ahk-num",
									children: o.spend.dollars
								}) : null,
								M ? /* @__PURE__ */ h("th", {
									scope: "col",
									className: "ahk-num",
									children: o.spend.credits
								}) : null,
								/* @__PURE__ */ h("th", {
									scope: "col",
									className: "ahk-num",
									children: o.spend.turns
								}),
								/* @__PURE__ */ h("th", {
									scope: "col",
									className: "ahk-num",
									children: o.spend.perTurn
								}),
								/* @__PURE__ */ h("th", {
									scope: "col",
									className: "ahk-num",
									children: o.spend.tokens
								}),
								/* @__PURE__ */ h("th", {
									scope: "col",
									children: o.list.lastActive
								})
							] }) }), /* @__PURE__ */ h("tbody", { children: k.agents.map((e, t) => /* @__PURE__ */ g("tr", {
								"data-testid": `spend-row-${e.name || "unnamed"}`,
								children: [
									/* @__PURE__ */ g("td", {
										className: "ahk-who",
										children: [e.name && i.has(e.name) ? /* @__PURE__ */ h("button", {
											type: "button",
											className: "ahk-rowbtn",
											onClick: () => a(e.name),
											"data-testid": `spend-open-${e.name}`,
											children: e.name
										}) : /* @__PURE__ */ h("span", {
											title: o.spend.notListed,
											children: e.name || o.spend.unnamed
										}), /* @__PURE__ */ g("details", {
											className: "ahk-parts",
											children: [
												/* @__PURE__ */ g("summary", {
													"aria-describedby": i.has(e.name) ? void 0 : `ahk-spend-why-${t}`,
													children: [o.spend.parts, /* @__PURE__ */ h("span", {
														className: "ahk-hidden",
														children: o.spend.partsOf(e.name || o.spend.unnamed)
													})]
												}),
												i.has(e.name) ? null : /* @__PURE__ */ h("p", {
													id: `ahk-spend-why-${t}`,
													className: "ahk-note",
													children: o.spend.notListed
												}),
												/* @__PURE__ */ h(of, {
													title: o.spend.uses,
													parts: e.uses,
													label: (e) => function(e, t) {
														return Object.hasOwn(t.spend.use, e) ? t.spend.use[e] : e || t.spend.unknown;
													}(e, o),
													words: o
												}),
												/* @__PURE__ */ h(of, {
													title: o.list.model,
													parts: e.models,
													label: (e) => e || o.spend.unknown,
													words: o
												}),
												e.estimated > 0 ? /* @__PURE__ */ h("p", {
													className: "ahk-note",
													children: o.spend.recorded(z(e.cost, o), z(e.estimated, o))
												}) : null
											]
										})]
									}),
									/* @__PURE__ */ h("td", {
										className: "ahk-nowrap",
										children: /* @__PURE__ */ h(rf, {
											value: P(e),
											words: o
										})
									}),
									j || !M ? /* @__PURE__ */ h("td", {
										className: "ahk-num",
										children: ef(e, o)
									}) : null,
									M ? /* @__PURE__ */ h("td", {
										className: "ahk-num",
										children: e.credits > 0 ? B(e.credits, o) : o.spend.noAmount
									}) : null,
									/* @__PURE__ */ h("td", {
										className: "ahk-num",
										children: e.turns.toLocaleString(o.locale)
									}),
									/* @__PURE__ */ h("td", {
										className: "ahk-num",
										children: af(e, o)
									}),
									/* @__PURE__ */ h("td", {
										className: "ahk-num",
										children: function(e, t) {
											return R(e, t, {
												notation: "compact",
												maximumSignificantDigits: 3
											});
										}(e.tokens, o)
									}),
									/* @__PURE__ */ h("td", {
										className: "ahk-nowrap",
										children: L(e.last, o)
									})
								]
							}, e.name)) })]
						})
					})
				] }) : /* @__PURE__ */ h(E, {
					"data-testid": "spend-empty",
					children: N ? o.spend.unreadable : k.recorded ? [
						t ? o.spend.emptyInProject : o.spend.empty,
						l < 90 ? o.spend.emptyLonger : "",
						t ? o.spend.emptyClear(o.project.clear) : ""
					].filter(Boolean).join(" ") : o.spend.never
				}) : null
			]
		})
	});
}
function rf({ value: e, words: t }) {
	return e === null ? /* @__PURE__ */ h(m, { children: t.spend.noAmount }) : /* @__PURE__ */ g(m, { children: [/* @__PURE__ */ h("span", {
		className: "ahk-meter",
		"aria-hidden": "true",
		children: /* @__PURE__ */ h("span", { style: { width: `${Math.min(100, e * 100)}%` } })
	}), function(e, t) {
		let n = (e) => R(e, t, {
			style: "percent",
			maximumFractionDigits: 0
		});
		return e > 0 && e < .01 ? `< ${n(.01)}` : n(e);
	}(e, t)] });
}
function af(e, t) {
	let n = e.turns - e.unpriced;
	return n <= 0 || dd(e) > 0 && e.credits > 0 ? t.spend.noAmount : dd(e) > 0 ? ef({
		...e,
		cost: e.cost / n,
		estimated: e.estimated / n
	}, t) : e.credits > 0 ? t.spend.inCredits(B(e.credits / n, t)) : t.spend.noAmount;
}
function of({ title: e, parts: t, label: n, words: r }) {
	return /* @__PURE__ */ g("dl", {
		className: "ahk-partlist",
		children: [/* @__PURE__ */ h("dt", { children: e }), t.map((e) => /* @__PURE__ */ g("dd", { children: [
			n(e.name),
			": ",
			tf(e, r),
			" · ",
			r.spend.times(e.turns)
		] }, e.name))]
	});
}
// src/surface.ts
var sf = "var(--text-strong, var(--text))", cf = {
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
}, lf = (e, t) => e ? `color-mix(in srgb, ${sf} ${e}%, ${t})` : t, uf = ({ base: e, ...t }) => Object.entries({
	"--ahk-ground": lf(t.ground, e),
	"--ahk-card": lf(t.card, e),
	"--ahk-inset": lf(t.inset, e),
	"--ahk-line": lf(t.line, e),
	"--ahk-field": "var(--ahk-ground)",
	"--ahk-field-line": lf(t.fieldLine, e),
	"--ahk-quiet": lf(t.quiet, "var(--muted)"),
	"--ahk-good": lf(t.good, "var(--ok, var(--text))"),
	"--ahk-bad": lf(t.bad, "var(--danger)")
}).map(([e, t]) => `${e}: ${t};`).join(" "), df = `
.ahk-root { ${uf(cf.light)} }
[data-theme="dark"] .ahk-root { ${uf(cf.dark)} }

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
.ahk-screen-head { display: flex; flex-wrap: wrap; align-items: flex-start; gap: 8px 16px; margin: 0 0 12px; }
.ahk-screen-title { flex: 1 1 280px; min-width: 0; }
.ahk-screen-head h2 { margin: 0; font-size: 17px; font-weight: 600; color: var(--text-strong, var(--text)); overflow-wrap: anywhere; }
.ahk-screen-title p { margin: 4px 0 0; font-size: 13px; color: var(--ahk-quiet); overflow-wrap: anywhere; }
.ahk-screen-actions { display: flex; flex-wrap: wrap; align-items: center; gap: 8px 12px; min-width: 0; max-width: 100%; }
.ahk-screen-actions .ahk-bar { margin: 0; }
.ahk-screen-actions .ahk-failure { box-sizing: border-box; width: 0; min-width: 100%; margin: 8px 0 0; }
.ahk-screen-body > .ahk-card > :first-child { margin-top: 0; }
.ahk-screen-more { margin-top: 12px; }
.ahk-screen-more p { margin: 6px 0; }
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
.ahk-failure { overflow-wrap: anywhere; }
.ahk-card .ahk-failure { margin: 6px 0; }
.ahk-notice[data-tone="ok"] { border-color: var(--ok, var(--border-strong, var(--border))); }
.ahk-card { border: 1px solid var(--ahk-line); border-radius: 12px; padding: 16px 18px; background: var(--ahk-card); color: var(--text); box-shadow: var(--shadow-sm, none); min-width: 0; }
.ahk-card h2, .ahk-card h3 { margin: 0 0 8px; font-size: 15px; color: var(--text-strong, var(--text)); }
.ahk-card h3 { font-size: 13px; color: var(--ahk-quiet); font-weight: 500; margin-top: 12px; }
.ahk-card p { margin: 6px 0; font-size: 13px; }
.ahk-empty { display: flex; flex-direction: column; align-items: center; gap: 10px; padding: 24px 16px; border: 1px dashed var(--ahk-line); border-radius: 12px; color: var(--ahk-quiet); font-size: 13px; text-align: center; overflow-wrap: anywhere; }
.ahk-empty[data-size="small"] { align-items: flex-start; padding: 10px 12px; border-radius: 8px; text-align: left; }
.ahk-empty p { margin: 0; }
.ahk-layout { display: grid; grid-template-columns: minmax(0, 3fr) minmax(260px, 2fr); gap: 16px; align-items: start; }
.ahk-agents > .ahk-card:only-child { grid-column: 1 / -1; }
.ahk-agentpane { position: sticky; top: 0; min-width: 0; }
.ahk-agentpane > .ahk-card { box-sizing: border-box; max-height: calc(100vh - 250px); overflow-y: auto; }
.ahk-agentback { position: absolute; width: 1px; height: 1px; overflow: hidden; clip: rect(0 0 0 0); white-space: nowrap; }
.ahk-agentback:focus-within { position: static; width: auto; height: auto; overflow: visible; clip: auto; margin-bottom: 8px; }
.ahk-agenthead { display: flex; flex-wrap: wrap; align-items: center; justify-content: space-between; gap: 8px 12px; min-height: 32px; margin: 0 0 8px; }
.ahk-card .ahk-agenthead h2 { flex: 1 1 160px; min-width: 0; margin: 0; overflow-wrap: anywhere; }
.ahk-card .ahk-agenthead h2:focus-visible { outline: 2px solid var(--accent); outline-offset: 2px; }
.ahk-agents-hint { display: none; }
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
.ahk-dock { position: sticky; bottom: -40px; z-index: 2; margin: 12px -24px -40px; padding: 10px 24px; border-top: 1px solid var(--ahk-line); background: var(--ahk-card); color: var(--text); }
.ahk-dock-row { display: flex; flex-wrap: wrap; align-items: center; gap: 8px 12px; }
.ahk-page:has(.ahk-dock:not([hidden] *)) { scroll-padding-bottom: 96px; }
.ahk-dock-messages { max-height: 40vh; overflow-y: auto; margin-bottom: 8px; }
.ahk-dock-messages:empty { margin: 0; }
.ahk-dock-messages:focus-visible, .ahk-plan h3:focus-visible { outline: 2px solid var(--accent); outline-offset: -2px; }
.ahk-dock .ahk-notice { margin: 0; background: var(--ahk-inset); overflow-wrap: anywhere; }
.ahk-dock .ahk-notice + .ahk-notice { margin-top: 8px; }
.ahk-dock .ahk-notice p { margin: 4px 0; }
.ahk-dock-count { font-size: 13px; font-variant-numeric: tabular-nums; }
.ahk-dock-row .ahk-rowbtn { min-height: 32px; font-size: 13px; }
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
.ahk-live-tables { margin-top: 12px; }
.ahk-live-tables > summary { padding: 6px 0; cursor: pointer; font-size: 13px; font-weight: 500; color: var(--ahk-quiet); }
.ahk-live-tables > summary:focus-visible, .ahk-parts summary:focus-visible, .ahk-screen-more summary:focus-visible { outline: 2px solid var(--accent); outline-offset: 2px; border-radius: 2px; }
@keyframes ahk-pulse { 0% { transform: scale(1); opacity: 0.55; } 70%, 100% { transform: scale(2.6); opacity: 0; } }
@keyframes ahk-flow { from { stroke-dashoffset: 28; } to { stroke-dashoffset: 0; } }
@keyframes ahk-appear { from { opacity: 0; transform: translateX(-8px); } to { opacity: 1; transform: none; } }
@media (max-height: 479px) { .ahk-dock { position: static; } .ahk-page:has(.ahk-dock:not([hidden] *)) { scroll-padding-bottom: 0; } }
@media (min-height: 480px) { .ahk-page:has(.ahk-dock-messages:not(:empty):not([hidden] *)) { scroll-padding-bottom: calc(40vh + 96px); } }
.ahk-page:has(.ahk-dock:not([hidden] *) :focus) { scroll-padding-bottom: 0; }
@media (max-height: 479px) { .ahk-dock-messages { max-height: none; overflow-y: visible; } }
@media (max-height: 479px) { .ahk-agentpane { position: static; } .ahk-agentpane > .ahk-card { max-height: none; } }
@media (prefers-reduced-motion: reduce) { .ahk-pulse, .ahk-flow, .ahk-appear { animation: none; } .ahk-node { transition: none; } }
`, ep = "\n@container ahk-frame (max-width: 759px) {\n  .ahk-shell { flex-direction: column; }\n  .ahk-nav { flex: none; padding: 6px 12px; border-right: 0; border-bottom: 1px solid var(--ahk-line); }\n  .ahk-nav ul { display: flex; flex-wrap: wrap; align-items: center; gap: 2px; }\n  .ahk-nav li + li { margin-top: 0; }\n  .ahk-nav .ahk-navopen { display: contents; }\n  .ahk-nav .ahk-navsub { order: 1; flex-basis: 100%; box-sizing: border-box; padding: 2px 4px; border-radius: 8px; background: var(--ahk-inset); color: var(--text); }\n  .ahk-navhead { display: block; padding: 0 4px; font-size: 12px; color: var(--ahk-quiet); }\n  .ahk-nav .ahk-navitem { width: auto; padding: 7px 8px 10px; }\n  .ahk-nav .ahk-navitem[aria-current=\"page\"] { padding: 7px 8px; border-left: 0; border-bottom: 3px solid var(--accent); border-radius: 8px 8px 0 0; }\n  .ahk-navsub .ahk-navitem:not([aria-current]):hover { background: var(--ahk-card); color: var(--text-strong, var(--text)); }\n}\n@media (max-height: 479px) {\n  @container ahk-frame (max-width: 759px) { .ahk-nav { max-height: 40%; } }\n}\n@container ahk-page (max-width: 719px) {\n  .ahk-layout { grid-template-columns: minmax(0, 1fr); }\n  .ahk-graphwrap { max-height: min(560px, 50vh); }\n  .ahk-agents[data-show=\"detail\"] > .ahk-card { display: none; }\n  .ahk-agents[data-show=\"list\"] > .ahk-agentpane { display: none; }\n  .ahk-agents-hint { display: inline; }\n  .ahk-agentpane { position: static; min-height: calc(100vh - 150px); }\n  .ahk-agentpane > .ahk-card { max-height: none; overflow-y: visible; }\n  .ahk-agentback { position: static; width: auto; height: auto; overflow: visible; clip: auto; margin-bottom: 8px; }\n}\n", tp = "agent-harness-kit:project", np = [
	"live",
	"agents",
	"spend"
];
function rp() {
	try {
		return window.localStorage.getItem(tp) ?? "";
	} catch {
		return "";
	}
}
function ip() {
	let t = F(), r = e.useAppApi(), a = d(() => b(r), [r]), o = d(() => te(r), [r]), [l, m] = p(rp), [_, v] = p(!1), [y, x] = p(""), S = f(null), [E, O] = p("live"), A = rl(), j = ci(o, E === "factory"), M = f(null), [N, P] = p(null), [I, L] = p(null), [R, z] = p(null), [B, ee] = p(0), [V, H] = p(""), [U, G] = p(null), K = k("APP_SDK_LEVEL") ?? 0, q = d(() => K >= 23 ? oa(r) : null, [r, K]), J = K >= 7 ? k("ProjectPicker") : void 0, ne = k("useAppInfo")?.()?.version, re = s(async () => {
		L(null);
		try {
			let e = await a.agents(l);
			P(e), H((t) => t || String(e.dormant_days)), z((t) => t ? e.agents.find((e) => e.name === t.name && e.origin === t.origin) ?? null : null);
		} catch (e) {
			L(e ?? /* @__PURE__ */ Error("unknown"));
		}
	}, [a, l]);
	c(() => {
		re();
	}, [re]);
	let Y = (e) => {
		e === "factory" && E === "factory" && A.go("list"), O(e), v(!1);
	};
	u(() => {
		M.current && (M.current.scrollTop = 0);
	}, [E, A.page]);
	let X = (e) => {
		m(e), v(!1), z(null), P(null);
		try {
			e ? window.localStorage.setItem(tp, e) : window.localStorage.removeItem(tp);
		} catch {}
	}, ie = (e) => {
		e.preventDefault(), y.trim() && X(y.trim());
	}, ae = async (e) => {
		e.preventDefault(), G(null);
		let t = Number(V);
		try {
			let e = await a.saveSettings(Number.isInteger(t) ? t : -1);
			H(String(e.dormant_days)), G({ saved: !0 }), await re();
		} catch (e) {
			G({ thrown: e });
		}
	}, Z = d(() => new Set((N?.agents ?? []).map((e) => e.name)), [N]), oe = (e) => {
		z(e), ee((e) => e + 1);
	}, se = (e) => {
		let t = N?.agents.find((t) => t.name === e);
		t && (oe(t), Y("agents"));
	}, ce = (e) => {
		if (!R) return;
		let t = {
			...R,
			tags: e
		};
		z(t), P((e) => e && {
			...e,
			agents: e.agents.map((e) => e.name === t.name && e.origin === t.origin ? t : e)
		});
	}, le = /* @__PURE__ */ g("div", { children: [/* @__PURE__ */ g("form", {
		className: "ahk-bar",
		onSubmit: ae,
		"data-testid": "settings-form",
		children: [
			/* @__PURE__ */ g("label", {
				className: "ahk-note",
				title: t.settings.hint,
				children: [
					t.settings.dormantDays,
					" ",
					/* @__PURE__ */ h("input", {
						type: "number",
						min: 1,
						max: 3650,
						value: V,
						onChange: (e) => H(e.target.value),
						style: { width: 72 },
						"data-testid": "settings-days"
					})
				]
			}),
			/* @__PURE__ */ h(n, {
				type: "submit",
				"data-testid": "settings-save",
				children: t.settings.save
			}),
			U && "saved" in U ? /* @__PURE__ */ h("span", {
				className: "ahk-note",
				role: "status",
				children: t.settings.saved
			}) : null
		]
	}), U && "thrown" in U ? /* @__PURE__ */ h(D, {
		"data-testid": "settings-error",
		children: C(U.thrown, t).message
	}) : null] });
	return /* @__PURE__ */ g("div", {
		className: "ahk-root",
		children: [
			/* @__PURE__ */ h("style", { children: df }),
			/* @__PURE__ */ h("style", { children: ep }),
			/* @__PURE__ */ h(i, {
				title: t.title,
				subtitle: t.subtitle,
				actions: /* @__PURE__ */ g("a", {
					className: "ahk-request",
					href: function(e) {
						let t = new URLSearchParams({ template: "request.yml" });
						return e && t.set("version", e), `${sd}?${t}`;
					}(ne),
					target: "_blank",
					rel: "noopener noreferrer",
					"data-testid": "request-link",
					children: [t.request.label, /* @__PURE__ */ h("span", {
						className: "ahk-hidden",
						children: t.request.newWindow
					})]
				})
			}),
			J && np.includes(E) ? /* @__PURE__ */ h(J, {
				open: _,
				onOpenChange: v,
				anchorRef: S,
				startPath: l,
				onSelect: X
			}) : null,
			/* @__PURE__ */ h("div", {
				className: "ahk-frame",
				children: /* @__PURE__ */ g("div", {
					className: "ahk-shell",
					children: [/* @__PURE__ */ h(ld, {
						words: t,
						factoryWords: st(t),
						view: E,
						page: A.page,
						waiting: j,
						onView: Y,
						onPage: A.go
					}), /* @__PURE__ */ g("div", {
						className: "ahk-page",
						ref: M,
						children: [
							E === "factory" ? /* @__PURE__ */ h("p", {
								className: "ahk-bar ahk-note ahk-topbar",
								"data-testid": "factory-bar",
								children: t.factoryBar
							}) : null,
							np.includes(E) ? /* @__PURE__ */ g("div", {
								className: "ahk-bar ahk-topbar",
								children: [
									/* @__PURE__ */ h("span", {
										className: "ahk-path ahk-grow",
										"data-testid": "project-path",
										children: l || t.project.none
									}),
									J ? /* @__PURE__ */ h(n, {
										ref: S,
										onClick: () => v(!0),
										"data-testid": "project-pick",
										children: t.project.pick
									}) : /* @__PURE__ */ g("form", {
										className: "ahk-bar",
										onSubmit: ie,
										children: [/* @__PURE__ */ g("label", {
											className: "ahk-note",
											children: [t.project.typed, /* @__PURE__ */ h("input", {
												type: "text",
												value: y,
												onChange: (e) => x(e.target.value),
												"data-testid": "project-input"
											})]
										}), /* @__PURE__ */ h(n, {
											type: "submit",
											children: t.project.open
										})]
									}),
									l ? /* @__PURE__ */ h(n, {
										onClick: () => X(""),
										"data-testid": "project-clear",
										children: t.project.clear
									}) : null
								]
							}) : null,
							/* @__PURE__ */ h("section", {
								"aria-label": t.tabs.live,
								hidden: E !== "live",
								children: /* @__PURE__ */ h(ad, {
									client: a,
									project: l,
									shown: E === "live",
									known: Z,
									onOpen: se
								})
							}),
							/* @__PURE__ */ h("section", {
								"aria-label": t.tabs.factory,
								hidden: E !== "factory",
								children: /* @__PURE__ */ h(tl, {
									client: o,
									approvals: q,
									place: A,
									useWords: F,
									shown: E === "factory"
								})
							}),
							/* @__PURE__ */ h("section", {
								"aria-label": t.tabs.agents,
								hidden: E !== "agents",
								children: /* @__PURE__ */ g(w, {
									title: t.list.heading,
									actions: E === "agents" ? le : null,
									children: [
										I ? /* @__PURE__ */ g(D, { children: [
											C(I, t).message,
											" ",
											/* @__PURE__ */ h(n, {
												onClick: () => void re(),
												children: t.reload
											})
										] }) : null,
										!N && !I ? /* @__PURE__ */ h(T, { children: t.loading }) : null,
										N ? /* @__PURE__ */ h(W, {
											client: a,
											inventory: N,
											project: l,
											selected: R,
											opens: B,
											onOpen: oe,
											onSaved: () => void re(),
											onTags: ce
										}) : null
									]
								})
							}),
							/* @__PURE__ */ h("section", {
								"aria-label": t.tabs.spend,
								hidden: E !== "spend",
								children: /* @__PURE__ */ h(nf, {
									client: a,
									project: l,
									shown: E === "spend",
									known: Z,
									onOpen: se
								})
							}),
							/* @__PURE__ */ h("section", {
								"aria-label": t.tabs.kit,
								hidden: E !== "kit",
								children: E === "kit" || N ? /* @__PURE__ */ h(sl, {
									client: a,
									onInstalled: () => void re()
								}) : null
							})
						]
					})]
				})
			})
		]
	});
}
export { ip as default };
