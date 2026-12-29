import * as e from "@kirocrew/app-sdk";
import { Badge as t, Btn as n, MarkdownRenderer as r, PageHeader as i } from "@kirocrew/app-sdk/ui";
import { Children as a, Fragment as o, forwardRef as s, useCallback as c, useEffect as l, useId as u, useLayoutEffect as d, useMemo as f, useRef as p, useState as m } from "react";
import { Fragment as h, jsx as g, jsxs as _ } from "react/jsx-runtime";
// src/api.ts
var v = "/apps/agent-harness-kit/api", y = "/api/agents/templates", b = "/api/agents/detail";
function x(e) {
	let t = (e) => {
		let t = Object.fromEntries(Object.entries(e).filter(([, e]) => e !== "")), n = new URLSearchParams(t).toString();
		return n ? `?${n}` : "";
	}, n = (t, n) => e.patch(`${b}/${encodeURIComponent(t)}`, n), r = (n, r) => e.get(`${v}/agents/detail${t({
		path: n,
		project: r
	})}`);
	return {
		agents(n) {
			return e.get(`${v}/agents${t({ project: n })}`);
		},
		detail: r,
		async edit(t, i, a, o) {
			let s = await e.post(`${v}/agents/edit`, o ? {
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
			if (!S(c, a)) throw Object.assign(/* @__PURE__ */ Error("saved differently"), {
				status: 0,
				body: JSON.stringify({ error: "saved_differently" })
			});
			return c;
		},
		async tags() {
			return (await e.get(`${v}/tags`))?.tags ?? {};
		},
		async setTags(t, n) {
			return (await e.post(`${v}/tags`, {
				name: t,
				tags: n
			}))?.tags ?? {};
		},
		activity(n, r, i = "recent") {
			return e.get(`${v}/activity${t({
				project: n,
				since: r ?? "",
				show: i === "all" ? "all" : ""
			})}`);
		},
		async kit() {
			let t = await e.get(`${v}/kit`);
			return Array.isArray(t?.agents) ? t.agents : [];
		},
		async plan(n) {
			let r = await e.get(`${v}/kit/plan${t({ names: n.join(",") })}`);
			return Array.isArray(r?.files) ? r.files : [];
		},
		async install(t, i) {
			let { files: a, skipped: o, refused: s } = await e.post(`${v}/kit/prepare`, {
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
					o || await e.post(y, {
						name: t,
						description: s.description
					}), await n(t, s);
				} catch (e) {
					c.failed.push(C(e) === "control_plane_not_declarable" ? {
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
					S(await r(i, ""), s) ? c.written.push({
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
			return e.get(`${v}/spend${t({
				project: n,
				days: String(r)
			})}`);
		},
		settings() {
			return e.get(`${v}/settings`);
		},
		saveSettings(t) {
			return e.post(`${v}/settings`, { dormant_days: t });
		}
	};
}
function S(e, t) {
	let n = ["description", "prompt"].every((n) => t[n] === void 0 || e[n] === t[n]), r = t.tools === void 0 || e.tools.length === t.tools.length && t.tools.every((t, n) => e.tools[n] === t);
	return n && r;
}
function C(e) {
	try {
		let t = JSON.parse(String(e?.body ?? ""));
		return typeof t.code == "string" ? t.code : "";
	} catch {
		return "";
	}
}
function w(e, t) {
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
function T(e) {
	let t = e.replace(/^ahk-/, "").split(/[^\p{L}\p{N}]+/u).filter(Boolean);
	if (!t.length) return "";
	let n = [...t[0]];
	return (t.length > 1 ? n[0] + [...t[1]][0] : n.length > 1 ? n[0] + n[n.length - 1] : n[0]).toUpperCase();
}
function E(e) {
	let t = 0;
	for (let n of e) t = (t * 31 + n.codePointAt(0)) % 9973;
	return t % 6;
}
function D(e) {
	return T(e) ? E(e) : void 0;
}
function O({ name: e, size: t }) {
	return /* @__PURE__ */ g("span", {
		className: "ahk-avatar",
		"data-initials": T(e),
		"data-tint": D(e),
		"data-size": t,
		"aria-hidden": "true"
	});
}
// src/icons.tsx
var k = {
	live: /* @__PURE__ */ g("path", { d: "M3 12h4l2.5-6.5 4.5 13 2.5-6.5H21" }),
	factory: /* @__PURE__ */ _(h, { children: [/* @__PURE__ */ g("path", { d: "M3 20V10.5l5.5 3.5v-3.5L14 14V5h5.5v15H3z" }), /* @__PURE__ */ g("path", { d: "M7.5 16.5h1.5M12.5 16.5H14" })] }),
	agents: /* @__PURE__ */ _(h, { children: [
		/* @__PURE__ */ g("rect", {
			x: "4.5",
			y: "8",
			width: "15",
			height: "11.5",
			rx: "3"
		}),
		/* @__PURE__ */ g("path", { d: "M12 8V5M2.5 13v2.5M21.5 13v2.5" }),
		/* @__PURE__ */ g("circle", {
			cx: "12",
			cy: "3.75",
			r: "1.25"
		}),
		/* @__PURE__ */ g("path", { d: "M9.25 13.25v1.5M14.75 13.25v1.5" })
	] }),
	spend: /* @__PURE__ */ _(h, { children: [/* @__PURE__ */ g("circle", {
		cx: "12",
		cy: "12",
		r: "8.5"
	}), /* @__PURE__ */ g("path", { d: "M12 3.5V12l6 6" })] }),
	kit: /* @__PURE__ */ _(h, { children: [/* @__PURE__ */ g("path", { d: "M12 3l8 4.5v9L12 21l-8-4.5v-9L12 3z" }), /* @__PURE__ */ g("path", { d: "M4 7.5l8 4.5 8-4.5M12 12v9" })] }),
	folder: /* @__PURE__ */ g("path", { d: "M3 8a2 2 0 0 1 2-2h4l2 2.5h8a2 2 0 0 1 2 2V17a2 2 0 0 1-2 2H5a2 2 0 0 1-2-2V8z" }),
	out: /* @__PURE__ */ _(h, { children: [/* @__PURE__ */ g("path", { d: "M14 4h6v6M20 4l-8.5 8.5" }), /* @__PURE__ */ g("path", { d: "M18 14v4a2 2 0 0 1-2 2H6a2 2 0 0 1-2-2V8a2 2 0 0 1 2-2h4" })] }),
	tray: /* @__PURE__ */ _(h, { children: [/* @__PURE__ */ g("path", { d: "M4 13l2.5-7.5h11L20 13v4.5a2 2 0 0 1-2 2H6a2 2 0 0 1-2-2V13z" }), /* @__PURE__ */ g("path", { d: "M4 13h4.5l1 2.5h5l1-2.5H20" })] })
};
function A({ name: e, size: t = 18, className: n = "ahk-icon" }) {
	return /* @__PURE__ */ g("svg", {
		className: n,
		viewBox: "0 0 24 24",
		width: t,
		height: t,
		fill: "none",
		stroke: "currentColor",
		strokeWidth: 1.75,
		strokeLinecap: "round",
		strokeLinejoin: "round",
		"aria-hidden": "true",
		focusable: "false",
		children: k[e]
	});
}
// src/Screen.tsx
function ee({ title: e, intro: t, actions: n, children: r, supplement: i, dock: a, ...o }) {
	return /* @__PURE__ */ _("div", {
		className: "ahk-screen",
		...o,
		children: [
			/* @__PURE__ */ _("div", {
				className: "ahk-screen-head",
				children: [/* @__PURE__ */ _("div", {
					className: "ahk-screen-title",
					children: [/* @__PURE__ */ g("h2", { children: e }), typeof t == "string" ? /* @__PURE__ */ g("p", { children: t }) : t]
				}), n ? /* @__PURE__ */ g("div", {
					className: "ahk-screen-actions",
					children: n
				}) : null]
			}),
			/* @__PURE__ */ g("div", {
				className: "ahk-screen-body",
				children: r
			}),
			i ? /* @__PURE__ */ g("div", {
				className: "ahk-screen-more",
				children: i
			}) : null,
			a
		]
	});
}
function j({ children: e, ...t }) {
	return /* @__PURE__ */ g("p", {
		className: "ahk-muted",
		...t,
		children: e
	});
}
function M({ small: e, children: t, ...n }) {
	return /* @__PURE__ */ _("div", {
		className: "ahk-empty",
		"data-size": e ? "small" : void 0,
		...n,
		children: [e ? null : /* @__PURE__ */ g("span", {
			className: "ahk-empty-icon",
			children: /* @__PURE__ */ g(A, {
				name: "tray",
				size: 20
			})
		}), t]
	});
}
function N({ role: e = "alert", children: t, ...n }) {
	return /* @__PURE__ */ g("div", {
		className: "ahk-notice ahk-failure",
		"data-tone": "error",
		role: e,
		...n,
		children: t
	});
}
function P({ notice: e, children: t, ...n }) {
	return /* @__PURE__ */ _("div", {
		className: "ahk-dock",
		...n,
		children: [e, /* @__PURE__ */ g("div", {
			className: "ahk-dock-row",
			children: t
		})]
	});
}
// src/hostParts.ts
function F(t) {
	return e[t];
}
function I() {
	let e = F("activeLocale");
	if (typeof e == "function") try {
		let t = e();
		if (typeof t == "string" && t) return t;
	} catch {}
	return typeof navigator < "u" && typeof navigator.language == "string" ? navigator.language : "";
}
var L = () => 0;
function R(e) {
	let t = F("fmtDateTime");
	if (typeof t != "function") return null;
	try {
		let n = t(e);
		return typeof n == "string" && n ? n : null;
	} catch {
		return null;
	}
}
var te = {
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
		tabWaiting: "件があなたを待っています",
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
function z(e) {
	return e.trim().toLowerCase().startsWith("ja") ? "ja" : "en";
}
function B() {
	return function() {
		let e = F("useLanguageGeneration");
		(typeof e == "function" ? e : L)();
	}(), te[z(I())];
}
function V(e, t, n, r = !1) {
	let i = (t) => r ? e.toLocaleTimeString(t, n) : e.toLocaleString(t, n);
	try {
		return i(I() || t.locale);
	} catch {
		return i(t.locale);
	}
}
function H(e, t) {
	if (!e) return t.list.never;
	let n = new Date(e);
	return Number.isNaN(n.getTime()) ? e : R(n) ?? V(n, t, {
		month: "numeric",
		day: "numeric",
		hour: "2-digit",
		minute: "2-digit"
	});
}
function U(e, t, n) {
	try {
		return new Intl.NumberFormat(I() || t.locale, n).format(e);
	} catch {
		return new Intl.NumberFormat(t.locale, n).format(e);
	}
}
function W(e, t) {
	let n = (e) => U(e, t, {
		style: "currency",
		currency: "USD",
		currencyDisplay: "narrowSymbol"
	});
	return e > 0 && e < .01 ? `< ${n(.01)}` : n(e);
}
function G(e, t) {
	let n = (e) => U(e, t, {
		minimumFractionDigits: 2,
		maximumFractionDigits: 2
	});
	return e > 0 && e < .01 ? `< ${n(.01)}` : n(e);
}
function K(e, t) {
	if (!e) return "";
	let n = new Date(e);
	return Number.isNaN(n.getTime()) ? e : V(n, t, {
		hour: "2-digit",
		minute: "2-digit",
		second: "2-digit"
	}, !0);
}
// src/AgentList.tsx
function q(e, t) {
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
}
var ne = s(function({ rows: e, problems: n, project: r, selected: i, onSelect: a }, o) {
	let s = B(), [c, l] = m(""), [u, d] = m(""), p = f(() => Array.from(new Set(e.map((e) => e.origin))).sort(), [e]), h = f(() => Array.from(new Set(e.flatMap((e) => e.tags))).sort(), [e]), v = (e) => i?.name === e.name && i.origin === e.origin, y = e.filter((e) => (!c || e.origin === c) && (!u || e.tags.includes(u))), b = f(() => {
		let t = /* @__PURE__ */ new Map();
		for (let n of e) {
			let { label: e, variant: r } = q(n, s);
			t.set(r, {
				label: e,
				variant: r,
				count: (t.get(r)?.count ?? 0) + 1
			});
		}
		return [
			"ok",
			"muted",
			"warn",
			"err"
		].flatMap((e) => t.get(e) ?? []);
	}, [e, s]);
	return /* @__PURE__ */ _("div", {
		className: "ahk-card",
		ref: o,
		children: [
			e.length ? /* @__PURE__ */ g("ul", {
				className: "ahk-pills",
				"aria-label": s.list.status,
				"data-testid": "agent-counts",
				children: b.map((e) => /* @__PURE__ */ _("li", {
					className: "ahk-pill",
					"data-tone": e.variant,
					children: [
						e.label,
						" ",
						/* @__PURE__ */ g("strong", { children: e.count })
					]
				}, e.variant))
			}) : null,
			/* @__PURE__ */ _("div", {
				className: "ahk-bar",
				children: [
					/* @__PURE__ */ _("label", {
						className: "ahk-note",
						children: [
							s.list.filterOrigin,
							" ",
							/* @__PURE__ */ _("select", {
								className: "ahk-select",
								value: c,
								onChange: (e) => l(e.target.value),
								"data-testid": "agent-filter-origin",
								children: [/* @__PURE__ */ g("option", {
									value: "",
									children: s.list.all
								}), p.map((e) => /* @__PURE__ */ g("option", {
									value: e,
									children: s.origin[e] ?? e
								}, e))]
							})
						]
					}),
					/* @__PURE__ */ _("label", {
						className: "ahk-note",
						children: [
							s.list.filterTag,
							" ",
							/* @__PURE__ */ _("select", {
								className: "ahk-select",
								value: u,
								onChange: (e) => d(e.target.value),
								"data-testid": "agent-filter-tag",
								children: [/* @__PURE__ */ g("option", {
									value: "",
									children: s.list.all
								}), h.map((e) => /* @__PURE__ */ g("option", {
									value: e,
									children: e
								}, e))]
							})
						]
					}),
					e.length ? /* @__PURE__ */ g("span", {
						className: "ahk-note ahk-grow ahk-agents-hint",
						children: s.list.pickOne
					}) : null
				]
			}),
			e.length === 0 ? /* @__PURE__ */ g(M, { children: r ? s.list.emptyInProject : s.list.empty }) : null,
			e.length > 0 ? /* @__PURE__ */ g("div", {
				className: "ahk-scroll",
				role: "region",
				"aria-label": s.list.heading,
				tabIndex: 0,
				children: /* @__PURE__ */ _("table", {
					className: "ahk-table ahk-pick",
					"data-testid": "agent-table",
					children: [/* @__PURE__ */ g("thead", { children: /* @__PURE__ */ _("tr", { children: [
						/* @__PURE__ */ g("th", {
							scope: "col",
							children: s.list.name
						}),
						/* @__PURE__ */ g("th", {
							scope: "col",
							children: s.list.status
						}),
						/* @__PURE__ */ g("th", {
							scope: "col",
							children: s.list.origin
						}),
						/* @__PURE__ */ g("th", {
							scope: "col",
							children: s.list.model
						}),
						/* @__PURE__ */ g("th", {
							scope: "col",
							children: s.list.lastActive
						}),
						/* @__PURE__ */ g("th", {
							scope: "col",
							className: "ahk-num",
							children: s.list.runs
						}),
						/* @__PURE__ */ g("th", {
							scope: "col",
							children: s.list.tags
						})
					] }) }), /* @__PURE__ */ g("tbody", { children: y.map((e) => {
						let n = q(e, s);
						return /* @__PURE__ */ _("tr", {
							"aria-selected": v(e),
							"data-testid": `agent-row-${e.name}`,
							children: [
								/* @__PURE__ */ g("td", {
									className: "ahk-name",
									children: /* @__PURE__ */ _("span", {
										className: "ahk-named",
										children: [/* @__PURE__ */ g(O, {
											name: e.name,
											size: "small"
										}), /* @__PURE__ */ g("button", {
											type: "button",
											className: "ahk-rowbtn",
											onClick: () => a(e),
											"aria-current": v(e) ? "true" : void 0,
											"data-testid": `agent-open-${e.name}`,
											children: e.name
										})]
									})
								}),
								/* @__PURE__ */ g("td", {
									className: "ahk-nowrap",
									children: /* @__PURE__ */ g(t, {
										variant: n.variant,
										"data-testid": `agent-state-${e.name}`,
										children: n.label
									})
								}),
								/* @__PURE__ */ g("td", {
									className: "ahk-origin",
									children: s.origin[e.origin] ?? e.origin
								}),
								/* @__PURE__ */ g("td", {
									className: "ahk-model",
									children: e.model ? /* @__PURE__ */ g("span", {
										className: "ahk-chip ahk-mono",
										children: e.model
									}) : null
								}),
								/* @__PURE__ */ g("td", {
									className: "ahk-nowrap",
									children: H(e.last_active, s)
								}),
								/* @__PURE__ */ g("td", {
									className: "ahk-num",
									children: e.run_count
								}),
								/* @__PURE__ */ g("td", {
									className: "ahk-tagcell",
									children: e.tags.map((e) => /* @__PURE__ */ g("span", {
										className: "ahk-chip",
										children: e
									}, e))
								})
							]
						}, `${e.origin}:${e.name}`);
					}) })]
				})
			}) : null,
			/* @__PURE__ */ g("p", {
				className: "ahk-note",
				"data-testid": "ledger-note",
				children: s.list.ledgerNote
			}),
			n.length ? /* @__PURE__ */ _("details", { children: [/* @__PURE__ */ _("summary", {
				className: "ahk-warn",
				children: [
					s.list.problems,
					" (",
					n.length,
					")"
				]
			}), /* @__PURE__ */ g("ul", {
				className: "ahk-mono",
				children: n.map((e) => /* @__PURE__ */ _("li", { children: [
					e.name,
					": ",
					e.reason
				] }, e.name))
			})] }) : null
		]
	});
}), re = [
	"fs_read",
	"fs_write",
	"execute_bash",
	"grep",
	"glob",
	"web_search",
	"web_fetch",
	"code"
];
function J({ client: e, row: r, project: i, headingRef: a, onSaved: o, onTags: s }) {
	let c = B(), [u, d] = m(null), [f, v] = m(null), [y, b] = m(!1), [x, S] = m({
		description: "",
		model: "",
		prompt: "",
		tools: [],
		extra: ""
	}), [C, T] = m(!1), [E, D] = m(null), [k, A] = m(""), ee = p(null), P = p(null), F = p(null), I = p(!1), L = async (t = !1) => {
		t || (v(null), D(null));
		try {
			let t = await e.detail(r.path, i);
			d(t), S({
				description: t.description,
				model: t.model,
				prompt: t.prompt,
				tools: t.tools.filter((e) => re.includes(e)),
				extra: t.tools.filter((e) => !re.includes(e)).join(", ")
			});
		} catch (e) {
			v(e ?? /* @__PURE__ */ Error("unknown"));
		}
	};
	l(() => {
		d(null), b(!1), r.defined && r.path && L();
	}, [r.path, i]), l(() => {
		I.current !== y && (I.current = y, y ? F.current?.focus() : document.activeElement && document.activeElement !== document.body || P.current?.focus());
	}, [y]);
	let R = () => ee.current?.scrollIntoView?.({ block: "nearest" });
	l(() => {
		f && R();
	}, [f]), l(() => {
		E && R();
	}, [E]);
	let te = u?.format === "markdown" && u.origin !== "project", z = u !== null && !y && !u.readonly && !te, V = () => [...x.tools, ...x.extra.split(",").map((e) => e.trim()).filter(Boolean)], H = () => {
		if (!u) return {};
		let e = {};
		x.description !== u.description && (e.description = x.description), x.model !== u.model && (e.model = x.model), x.prompt !== u.prompt && (e.prompt = x.prompt);
		let t = V();
		return u.format === "json" && JSON.stringify(t) !== JSON.stringify(u.tools) && (e.tools = t), e;
	}, U = async (t) => {
		if (t.preventDefault(), !u) return;
		let n = H();
		if (!Object.keys(n).length) D({ what: "nothing" });
		else {
			T(!0), v(null);
			try {
				let t = await e.edit(u.path, u.version, n, i);
				d(t), b(!1), D({ what: "saved" }), o();
			} catch (e) {
				v(e ?? /* @__PURE__ */ Error("unknown"));
				let t = w(e, c).code;
				(t === "conflict" || t === "saved_differently") && L(!0), t === "saved_differently" && o();
			} finally {
				T(!1);
			}
		}
	}, W = async (e) => {
		e.preventDefault();
		let t = k.trim();
		t && !r.tags.includes(t) && (await G([...r.tags, t]), A(""));
	}, G = async (t) => {
		v(null);
		try {
			s((await e.setTags(r.name, t))[r.name] ?? []);
		} catch (e) {
			v(e ?? /* @__PURE__ */ Error("unknown"));
		}
	}, K = q(r, c);
	return /* @__PURE__ */ _("div", {
		className: "ahk-card",
		"data-testid": "agent-detail",
		children: [
			/* @__PURE__ */ _("div", {
				className: "ahk-agenthead",
				children: [
					/* @__PURE__ */ g(O, {
						name: r.name,
						size: "large"
					}),
					/* @__PURE__ */ _("h2", {
						ref: a,
						tabIndex: -1,
						"data-testid": "agent-heading",
						children: [
							c.detail.heading,
							": ",
							/* @__PURE__ */ g("span", {
								className: "ahk-mono",
								children: r.name
							})
						]
					}),
					z ? /* @__PURE__ */ g(n, {
						ref: P,
						onClick: () => b(!0),
						"data-testid": "agent-edit",
						children: c.detail.edit
					}) : null
				]
			}),
			/* @__PURE__ */ _("div", {
				className: "ahk-agentmeta",
				"data-testid": "agent-meta",
				children: [/* @__PURE__ */ g(t, {
					variant: K.variant,
					children: K.label
				}), /* @__PURE__ */ g("span", {
					className: "ahk-chip",
					children: c.origin[r.origin] ?? r.origin
				})]
			}),
			r.path ? /* @__PURE__ */ _("p", {
				className: "ahk-note",
				children: [
					c.detail.pathLabel,
					": ",
					/* @__PURE__ */ g("span", {
						className: "ahk-mono",
						children: r.path
					})
				]
			}) : null,
			/* @__PURE__ */ _("div", {
				ref: ee,
				children: [f ? /* @__PURE__ */ g(N, {
					"data-testid": "agent-error",
					children: w(f, c).message
				}) : null, E ? /* @__PURE__ */ g("p", {
					className: "ahk-notice",
					"data-tone": "ok",
					role: "status",
					"data-testid": "agent-said",
					children: c.detail[E.what]
				}) : null]
			}),
			r.defined ? null : /* @__PURE__ */ g(M, {
				small: !0,
				children: c.detail.undefined
			}),
			r.defined && !u && !f ? /* @__PURE__ */ g(j, { children: c.loading }) : null,
			u && !y ? /* @__PURE__ */ _(h, { children: [
				u.readonly ? /* @__PURE__ */ g("p", {
					className: "ahk-notice",
					children: c.detail.readonly
				}) : null,
				te && !u.readonly ? /* @__PURE__ */ g("p", {
					className: "ahk-notice",
					"data-testid": "agent-in-file",
					children: c.errors.edit_in_file
				}) : null,
				/* @__PURE__ */ _("dl", {
					className: "ahk-facts",
					children: [
						/* @__PURE__ */ g("dt", {
							className: "ahk-note",
							children: c.detail.description
						}),
						/* @__PURE__ */ g("dd", {
							"data-testid": "agent-description",
							children: u.description || c.detail.none
						}),
						/* @__PURE__ */ g("dt", {
							className: "ahk-note",
							children: c.detail.model
						}),
						/* @__PURE__ */ g("dd", { children: u.model ? /* @__PURE__ */ g("span", {
							className: "ahk-chip ahk-mono",
							children: u.model
						}) : c.detail.none }),
						/* @__PURE__ */ g("dt", {
							className: "ahk-note",
							children: c.detail.tools
						}),
						/* @__PURE__ */ g("dd", { children: u.tools.length ? u.tools.map((e) => /* @__PURE__ */ g("span", {
							className: "ahk-chip ahk-mono",
							children: e
						}, e)) : c.detail.none }),
						/* @__PURE__ */ g("dt", {
							className: "ahk-note",
							children: c.detail.mcp
						}),
						/* @__PURE__ */ g("dd", { children: u.mcp_servers.length ? u.mcp_servers.join(", ") : c.detail.none }),
						/* @__PURE__ */ g("dt", {
							className: "ahk-note",
							children: c.detail.skills
						}),
						/* @__PURE__ */ g("dd", { children: u.skills.length ? u.skills.join(", ") : c.detail.none }),
						/* @__PURE__ */ g("dt", {
							className: "ahk-note ahk-wide",
							children: c.detail.prompt
						}),
						/* @__PURE__ */ g("dd", {
							className: "ahk-wide",
							children: /* @__PURE__ */ g("pre", {
								className: "ahk-pre",
								children: u.prompt || c.detail.none
							})
						})
					]
				})
			] }) : null,
			u && y ? /* @__PURE__ */ _("form", {
				onSubmit: U,
				"data-testid": "agent-form",
				children: [
					/* @__PURE__ */ _("label", {
						className: "ahk-field",
						children: [c.detail.description, /* @__PURE__ */ g("input", {
							ref: F,
							type: "text",
							value: x.description,
							onChange: (e) => S({
								...x,
								description: e.target.value
							}),
							"data-testid": "agent-field-description"
						})]
					}),
					/* @__PURE__ */ _("label", {
						className: "ahk-field",
						children: [c.detail.model, /* @__PURE__ */ g("input", {
							type: "text",
							value: x.model,
							onChange: (e) => S({
								...x,
								model: e.target.value
							}),
							"data-testid": "agent-field-model"
						})]
					}),
					/* @__PURE__ */ _("label", {
						className: "ahk-field",
						children: [c.detail.prompt, /* @__PURE__ */ g("textarea", {
							value: x.prompt,
							onChange: (e) => S({
								...x,
								prompt: e.target.value
							}),
							"data-testid": "agent-field-prompt"
						})]
					}),
					u.format === "json" ? /* @__PURE__ */ _(h, { children: [/* @__PURE__ */ _("fieldset", {
						className: "ahk-checks",
						children: [/* @__PURE__ */ g("legend", { children: c.detail.tools }), re.map((e) => /* @__PURE__ */ _("label", { children: [/* @__PURE__ */ g("input", {
							type: "checkbox",
							checked: x.tools.includes(e),
							onChange: (t) => S({
								...x,
								tools: t.target.checked ? [...x.tools, e] : x.tools.filter((t) => t !== e)
							}),
							"data-testid": `agent-tool-${e}`
						}), /* @__PURE__ */ g("span", {
							className: "ahk-mono",
							children: e
						})] }, e))]
					}), /* @__PURE__ */ _("label", {
						className: "ahk-field",
						children: [c.detail.otherTool, /* @__PURE__ */ g("input", {
							type: "text",
							value: x.extra,
							onChange: (e) => S({
								...x,
								extra: e.target.value
							}),
							"data-testid": "agent-field-extra"
						})]
					})] }) : /* @__PURE__ */ g("p", {
						className: "ahk-note",
						children: c.detail.markdownTools
					}),
					/* @__PURE__ */ _("div", {
						className: "ahk-foot",
						children: [/* @__PURE__ */ g(n, {
							type: "submit",
							primary: !0,
							busy: C,
							"data-testid": "agent-save",
							children: C ? c.detail.saving : c.detail.save
						}), /* @__PURE__ */ g(n, {
							type: "button",
							onClick: () => void L().then(() => b(!1)),
							"data-testid": "agent-cancel",
							children: c.detail.cancel
						})]
					})
				]
			}) : null,
			/* @__PURE__ */ g("h3", { children: c.detail.tagsHeading }),
			/* @__PURE__ */ g("p", { children: r.tags.map((e) => /* @__PURE__ */ _("span", {
				className: "ahk-chip",
				children: [e, /* @__PURE__ */ g("button", {
					type: "button",
					className: "ahk-chipbtn",
					"aria-label": c.detail.tagRemove(e),
					onClick: () => void G(r.tags.filter((t) => t !== e)),
					"data-testid": `agent-tag-remove-${e}`,
					children: "×"
				})]
			}, e)) }),
			/* @__PURE__ */ _("form", {
				className: "ahk-bar",
				onSubmit: W,
				children: [/* @__PURE__ */ g("input", {
					type: "text",
					value: k,
					maxLength: 32,
					placeholder: c.detail.tagPlaceholder,
					"aria-label": c.detail.tagPlaceholder,
					onChange: (e) => A(e.target.value),
					"data-testid": "agent-tag-input"
				}), /* @__PURE__ */ g(n, {
					type: "submit",
					"data-testid": "agent-tag-add",
					children: c.detail.tagAdd
				})]
			}),
			/* @__PURE__ */ g("p", {
				className: "ahk-note",
				children: c.detail.tagsNote
			})
		]
	});
}
// src/AgentsPanel.tsx
function ie({ client: e, inventory: t, project: r, selected: i, opens: a, onOpen: o, onSaved: s, onTags: c }) {
	let u = B(), d = p(null), f = p(null), v = p(null), [y, b] = m(null), x = i && y?.open !== a ? "detail" : "list";
	return l(() => {
		let e = v.current;
		if (!e || !f.current) return;
		e.focus({ preventScroll: !0 }), e.closest(".ahk-card").scrollTop = 0;
		let t = f.current.closest(".ahk-page");
		t && getComputedStyle(f.current).position !== "sticky" && (t.scrollTop += f.current.getBoundingClientRect().top - t.getBoundingClientRect().top);
	}, [a]), l(() => {
		y && (d.current?.querySelector(".ahk-rowbtn[aria-current=\"true\"]") ?? d.current?.querySelector("select"))?.focus();
	}, [y]), /* @__PURE__ */ _("div", {
		className: "ahk-layout ahk-agents",
		"data-show": x,
		"data-testid": "agents-panel",
		children: [/* @__PURE__ */ g(ne, {
			ref: d,
			rows: t.agents,
			problems: t.problems,
			project: r,
			selected: i,
			onSelect: o
		}), i || t.agents.length ? /* @__PURE__ */ g("div", {
			className: "ahk-agentpane",
			ref: f,
			children: i ? /* @__PURE__ */ _(h, { children: [/* @__PURE__ */ g("div", {
				className: "ahk-agentback",
				children: /* @__PURE__ */ g(n, {
					onClick: () => b({ open: a }),
					"data-testid": "agent-back",
					children: u.detail.back
				})
			}), /* @__PURE__ */ g(J, {
				client: e,
				row: i,
				project: r,
				headingRef: v,
				onSaved: s,
				onTags: c
			}, `${i.origin}:${i.path || i.name}`)] }) : /* @__PURE__ */ g(M, {
				"data-testid": "agent-unselected",
				children: u.list.pickOne
			})
		}) : null]
	});
}
// src/factory/api.ts
var Y = "/apps/agent-harness-kit/api/factory", ae = 65536, X = (e) => new TextEncoder().encode(JSON.stringify(e)).length;
async function Z(e) {
	try {
		return await e;
	} catch (e) {
		throw e?.status === 404 ? Object.assign(/* @__PURE__ */ Error("no such route"), {
			status: 404,
			body: JSON.stringify({ error: "backend_too_old" })
		}) : e;
	}
}
function oe(e) {
	return {
		requests: () => Z(e.get(`${Y}/requests`)),
		detail: (t) => e.get(`${Y}/requests/detail?${new URLSearchParams({ id: t })}`),
		text: (t, n) => Z(e.get(`${Y}/requests/text?${new URLSearchParams({
			id: t,
			of: n
		})}`)),
		create: (t) => Z(e.post(`${Y}/requests`, t)),
		approve: (t, n) => e.post(`${Y}/requests/approve`, {
			id: t,
			plan_hash: n
		}),
		resume: (t) => e.post(`${Y}/requests/resume`, { id: t }),
		cancel: (t) => e.post(`${Y}/requests/cancel`, { id: t }),
		settings: () => Z(e.get(`${Y}/settings`)),
		saveSettings: (t) => Z(e.post(`${Y}/settings`, t)),
		status: () => Z(e.get(`${Y}/status`)),
		actions: () => Z(e.get(`${Y}/actions`)),
		qa: () => Z(e.get(`${Y}/qa`)),
		qaDetail: (t) => e.get(`${Y}/qa/detail?${new URLSearchParams({ id: t })}`),
		qaText: (t, n) => Z(e.get(`${Y}/qa/text?${new URLSearchParams({
			id: t,
			of: n
		})}`)),
		qaCreate: (t) => Z(e.post(`${Y}/qa`, t)),
		qaCancel: (t) => e.post(`${Y}/qa/cancel`, { id: t }),
		qaResume: (t) => e.post(`${Y}/qa/resume`, { id: t })
	};
}
// src/factoryTypes.ts
var se = [
	"received",
	"intake",
	"planning",
	"plan_check",
	"awaiting_approval",
	"building",
	"done",
	"needs_attention",
	"cancelled"
], ce = [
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
], le = [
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
], ue = [
	"low",
	"medium",
	"high",
	"xhigh",
	"max"
], de = {
	"ahk-product": "medium",
	"ahk-design": "medium",
	"ahk-delivery": "medium",
	"ahk-architect": "high",
	"ahk-devsecops": "high",
	"ahk-developer": "high",
	"ahk-quality": "medium",
	"ahk-pipeline-deploy": "medium",
	"ahk-product-lead": "medium",
	"ahk-architecture-reviewer": "high",
	"ahk-crew": "high"
}, et = ["merge", "squash"], tt = ["ja", "en"], nt = [
	"recorded",
	"changed",
	"unreadable",
	"none"
], rt = [
	"received",
	"checking",
	"judging",
	"reported",
	"needs_attention",
	"cancelled"
], it = String.raw`[\p{Default_Ignorable_Code_Point}\p{Cf}\p{Cn}\0-\x08\x0B-\x1F\x7F-\x9F\u1680\u1878\u2000-\u200A\u2028\u2029\u202F\u205F\u2800\uFFFC]`, at = [
	String.raw`\r(?=\n)`,
	String.raw`(?<=\p{Extended_Pictographic})\uFE0F`,
	String.raw`(?<=[0-9#*])\uFE0F(?=\u20E3)`,
	String.raw`(?<=[\p{Extended_Pictographic}\p{Emoji_Modifier}]\uFE0F?)\u200D(?=\p{Extended_Pictographic})`,
	String.raw`(?<=\u{1F3F4})\u{E0067}\u{E0062}(?:\u{E0065}\u{E006E}\u{E0067}|\u{E0073}\u{E0063}\u{E0074}|\u{E0077}\u{E006C}\u{E0073})\u{E007F}`
].join("|"), ot = String.raw`[ \t\u00A0\u3000]`, st = String.raw`(?<!${ot})(${ot}{3,}(?=\r?\n|$)|${ot}{200,})`, ct = RegExp(`${st}|(?=${it})(?:${at}|(${it}))`, "gu");
function lt(e) {
	let t = 0, n = (e) => typeof e == "string" ? e.replace(ct, (e, n, r) => n === void 0 && r === void 0 ? e : (t += 1, n === void 0 ? `[U+${r.codePointAt(0).toString(16).toUpperCase().padStart(4, "0")}]` : `[blank x${n.length}]`)) : Array.isArray(e) ? e.map(n) : e && typeof e == "object" ? Object.fromEntries(Object.entries(e).map(([e, t]) => [e, n(t)])) : e;
	return {
		value: n(e),
		hidden: t
	};
}
// src/factory/words.ts
var ut = "~/.kiro/crew/apps/agent-harness-kit", dt = "https://github.com/Sibakeny/agent-harness-kit#run-the-factory", en = "https://github.com/Sibakeny/agent-harness-kit#before-you-start-it", tn = "https://github.com/Sibakeny/agent-harness-kit#stop-it", nn = "https://github.com/Sibakeny/agent-harness-kit#let-the-roles-start-without-asking", rn = "https://github.com/Sibakeny/agent-harness-kit#start-roles-without-being-asked", an = "owner/name", on = (e) => /^[A-Za-z0-9][A-Za-z0-9._-]{0,99}\/[A-Za-z0-9][A-Za-z0-9._-]{0,99}$/.test(e), sn = "## What and why\n\n\n## Acceptance criteria\n- \n\n## Pointers\n- \n\n## Out of scope\n- \n", cn = {
	ja: {
		about: "工場のしくみ",
		formMessages: "フォームの知らせ",
		intro: "issue か、この画面から出した依頼を、10 の役が計画から作成、確認まで進めます。計画は、PR 1 本ぶんの仕事（unit）に分かれます。工場が聞く承認は、計画の 1 回だけです。これとは別に、Kiro Crew の初めの設定では、役が 1 回始まるたびに開始の許可を聞かれます。PR のマージに人の承認はありません。PR は、テストとレビューが通ると既定ブランチに入ります。",
		pages: {
			list: "依頼の一覧",
			create: "依頼を作る",
			detail: "依頼の詳細",
			qa: "QA",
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
			review: "レビュー",
			qa_function: "QA: 動くか",
			qa_security: "QA: 安全",
			qa_release: "QA: リリースの形",
			qa_experience: "QA: 使う人の目",
			qa_acceptance: "QA: 約束"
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
			plan_empty: "計画に、作る物が 1 つも無かった",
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
			caught_up: "工場が既定ブランチを取り込んで push した",
			review_holds: "変更は同じなので、レビューはそのまま",
			pr_closed_by_person: "人が PR を閉じた",
			qa_started: "QA を始めた",
			checking_done: "段 1 の 3 つの報告が揃った",
			judging_done: "段 2 の 2 つの報告が揃い、報告をまとめた",
			qa_cancelled: "QA が取り消された"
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
		writingLanguage: {
			ja: "日本語",
			en: "英語"
		},
		qaState: {
			received: "受け付け",
			checking: "検分中（段 1）",
			judging: "判断中（段 2）",
			reported: "報告済み",
			needs_attention: "要注意",
			cancelled: "取り消し"
		},
		qaSource: {
			pull_request: "PR が開いた",
			label: "ラベル",
			tag: "tag が push された",
			page: "この画面"
		},
		qaVerdict: {
			READY: "READY（出せる）",
			"NOT-READY": "NOT-READY（出せない）"
		},
		qaStageShort: {
			qa_function: "動くか",
			qa_security: "安全",
			qa_release: "形",
			qa_experience: "目",
			qa_acceptance: "約束"
		},
		qaStageState: {
			not_yet: "まだ",
			waiting: "待ち",
			starting: "開始待ち",
			running: "動作中",
			finished: "終了",
			failed: "失敗"
		},
		qaWait: {
			no_github: {
				short: "トークン無し",
				what: "GitHub のトークンが無いので、工場は何も始められません。"
			},
			github_unreachable: {
				short: "GitHub 不通",
				what: "この見回りでは GitHub に届かなかったので、始めていません。"
			},
			default_branch_mismatch: {
				short: "ブランチ名",
				what: "既定ブランチの名前が設定と GitHub で違う間は、役を始めません。"
			},
			kiro_crew_busy: {
				short: "Kiro Crew 混雑",
				what: "Kiro Crew が混んでいます。次の見回りでもう一度頼みます。"
			},
			earlier_run_alive: {
				short: "前の実行",
				what: "前の実行がまだ生きているので、その横では始めません。"
			},
			kiro_crew_unreachable: {
				short: "Kiro Crew 不通",
				what: "Kiro Crew に届きません。届いた最初の見回りで始めます。"
			},
			no_place: {
				short: "空き待ち",
				what: "同時に動かす実行の数がいっぱいです。空くと始めます。"
			},
			one_at_a_time: {
				short: "順番待ち",
				what: "ほかの QA の実行の「動くか」が動いています。製品とブラウザは一度に 1 つです。"
			},
			retry_pause: {
				short: "間を置く",
				what: "前の起動が始まらずに終わったので、少し間を置いてからやり直します。"
			},
			backend_not_taking: {
				short: "アプリ待ち",
				what: "アプリのバックエンドが起動を受け取りませんでした。次の見回りでもう一度頼みます。"
			}
		},
		qa: {
			heading: "QA",
			intro: "リポジトリの 1 つの commit を、キットの 5 つの役がリリースできる品質かどうか検分します。段 1 では、動くか、安全か、リリースの形かを 3 つの役が同時に見ます。段 2 では、使う人の目と約束の 2 つの役が、段 1 の報告と画面を読みます。工場が報告を 1 つにまとめ、PR にはコメント 1 つとラベルだけを書きます。code は変えず、マージも動かしません。",
			formHeading: "QA を走らせる",
			target: "対象",
			targetHint: "PR の番号（#12 か 12）、tag の名前、branch の名前、または commit（40 桁）。",
			runsAsOwner: "検分する code は、この機械で、あなたのアカウントの権限で動きます。検査コマンドも、製品の起動も、ブラウザもです。外の人の PR も同じなので、読んでから頼んでください。",
			run: "走らせる",
			sending: "送っています",
			sent: "工場が受け取るまで待っています。",
			listHeading: "QA の実行",
			empty: "QA の実行はまだありません。",
			colTarget: "対象",
			colHead: "commit",
			colState: "状態",
			colVerdict: "判定",
			colCost: "費用",
			colWhen: "いつ",
			marks: (e) => `${e} の 5 つの工程`,
			lastMove: (e, t) => `最後の動き: ${e}（${t}）`,
			lastRound: (e, t) => `工場の最後の見回り: ${e}（${t}）`,
			lastRoundNever: "工場の最後の見回り: まだありません",
			maybeStopped: "工場が止まっているかもしれません",
			waitNext: {
				short: "次の見回り",
				what: "起動の番です。工場の次の見回りで始めるか、待つ理由が出ます。"
			},
			waitUnknown: {
				short: "待ち",
				what: "待っていますが、理由はこの画面の知らない物です。"
			},
			waitedFor: (e) => `${e}待ち`,
			colStarted: "開始",
			colElapsed: "経過",
			colAttempt: "回",
			nowRunning: "動いている役",
			nowWaiting: "待っている工程",
			nowNothing: "動いている役も、待っている工程もありません。工場の見回りの間です。",
			pr: (e) => `PR #${e}`,
			tag: (e) => `tag ${e}`,
			noVerdict: "判定はまだ",
			detailHeading: "QA の実行の詳細",
			back: "QA の一覧へ戻る",
			pinned: (e) => `検分するのは commit ${e} です。その後の push では変わりません。新しい head を見るには、PR にラベルを付け直してください。`,
			noRecipe: "既定ブランチにレシピ（.factory/qa.md）が無いので、画面は操作していません。",
			stagesHeading: "5 つの工程",
			colStage: "工程",
			colRole: "役",
			colSummary: "要約",
			noSummary: "報告はまだ",
			reportHeading: "報告",
			noReport: "報告はまだありません。5 つの工程が終わると、工場がまとめます。",
			openTarget: "GitHub で開く",
			cancel: "取り消す",
			resume: "再開する",
			writesNote: "GitHub に書くのは、PR へのコメント 1 つとラベル（tag なら commit へのコメント 1 つ）だけです。レビューも、承認も、マージも、push もしません。",
			pageWritesNothing: "この画面から走らせた実行は、GitHub に何も書きません。報告はここにだけ出ます。",
			emptyNext: (e) => `保守者の PR がレビューに出るか、PR に${e ? `「${e}」ラベル` : "設定にある、QA を頼むラベル"}を付けるか、設定の形に合う tag が push されると始まります。「QA を走らせる」で、この画面からも頼めます。`,
			openTitle: (e) => `${e} の詳細を開く`,
			verdictHeading: "総合の判定",
			noVerdictEver: "判定なし",
			needTarget: "対象を書いてください。PR の番号、tag の名前、branch の名前、または commit です。",
			badTarget: "対象に使えるのは英数字と # . _ / - だけで、200 字までです。先頭の - や /、末尾の /、「..」、@ は使えません。",
			openNew: "この実行を開く",
			another: "もう 1 件走らせる",
			prHeading: "PR の題名と本文",
			tagHeading: "tag の文",
			textUnreadable: "工場の写しを画面に出せません。記録のフォルダで、ファイルの権限、文字コード（UTF-8）、大きさ（1 MB まで）を確かめてください。",
			textNone: "工場の記録に、この文の写しがまだありません。",
			cancelConfirm: (e) => e === "page" ? "この QA の実行を取り消しますか。工場はこの実行に何もしなくなります。GitHub には何も書きません。動いている役は、止められる始め方なら工場が止めます。" : e === "tag" ? "この QA の実行を取り消しますか。工場はこの実行に何もしなくなります。GitHub には何も書きません（tag の commit へのコメントは、報告ができた時にだけ書きます）。動いている役は、止められる始め方なら工場が止めます。" : "この QA の実行を取り消しますか。工場はこの実行に何もしなくなり、PR の進み具合のコメントは「取り消し」に変わり、QA のラベルは外れます（その PR にもっと新しい実行があれば、ラベルはそちらの物なので残ります）。動いている役は、止められる始め方なら工場が止めます。",
			eventCreated: "QA の実行を記録した",
			ceilingSetting: "この実行の上限は、「設定」の「QA の実行 1 件の費用の上限（ドル）」です。",
			reportSending: "報告を GitHub に送っています。",
			reportFailed: (e) => `報告は 3 回試しても GitHub に書けませんでした${e ? `: ${e}` : ""}。報告はこのページに在ります。`,
			checked: (e) => `検分するのは commit ${e} です。`,
			base: "差分の比べ先",
			startedBy: "始めたのは",
			createdAt: "受け付け"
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
			plan_has_no_units: {
				what: "計画に、工場が作る物が 1 つもありませんでした。",
				before: "理由は下の「実行」の表の、split の出力ファイル（plan.md）にあります。GitHub の設定など、人がする事だけの依頼なら、取り消します。issue の文を直してから「再開」を押すと、新しい文で計画を作り直します。そのまま「再開」すると、同じ文でもう一度計画します。",
				beforeFromPage: "理由は下の「実行」の表の、split の出力ファイル（plan.md）にあります。人がする事だけの依頼なら、取り消します。「再開」で、同じ文でもう一度計画します。依頼の文を変えたい時は、取り消して、出し直します。"
			},
			verify_failed_repeatedly: {
				what: "できた物が、完了の条件を何度も満たせませんでした。",
				before: "理由は下の「実行」の表の、検査の出力ファイルにあります。「再開」でもう一度直します。"
			},
			run_failed_repeatedly: {
				what: "役の実行が、結果を出さずに何度も終わりました。",
				before: "理由は、「詳細」と、下の「実行」の表の「メモ」にあります。時間が足りない時は、「設定」の「工程 1 回の上限（秒）」を上げます。Kiro Crew に届かない時は、Kiro Crew を起動します。それから再開します。",
				beforeQa: "理由は、「詳細」と、下の「実行」の表の「メモ」にあります。時間が足りない時は、「設定」の「QA の工程 1 回の上限（秒）」を上げます。Kiro Crew に届かない時は、Kiro Crew を起動します。それから再開します。"
			},
			awaiting_tool_approval: {
				what: "役の開始の許可が出ないまま、止まりました。工場は「設定」の回数だけ起動をやり直してから止まっています。",
				before: "これは計画の承認とは別の、Kiro Crew の開始の許可です。ダッシュボードを開いたまま「再開」を押すと、新しい許可の問いがこのページに出ます。断る時とボタンが出ない時は、Approvals で答えてください。",
				readme: "くわしくは README の「Before you start it」"
			},
			unattended_not_possible: {
				what: "いまの Kiro Crew の設定では、人がいないと役が動けません。",
				before: "設定が今のままだと、「再開」を押しても、また同じ所で止まります。この依頼をやめるなら、取り消します。工場はこの設定を変えません。",
				beforeQa: "設定が今のままだと、「再開」を押しても、また同じ所で止まります。この QA の実行をやめるなら、取り消します。工場はこの設定を変えません。",
				readme: "くわしくは README の「Before you start it」"
			},
			cost_ceiling: {
				what: "費用が上限に達しました。新しい役は始めず、動いていた役は最後まで動きます。",
				before: "続けるなら、「設定」で上限を使った額より大きくします。次の見回りで工場が自分で再開するので、「再開」は要りません。やめるなら取り消します。",
				beforeQa: "続けるなら、「設定」の「QA の実行 1 件の費用の上限（ドル）」を、使った額より大きくします。次の見回りで工場が自分で再開するので、「再開」は要りません。やめるなら取り消します。"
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
			timed_out_run_still_alive: "時間切れにした実行がまだ動いています。工場は Kiro Crew に止めるよう頼んでいます。止まらない時は、ダッシュボードで止めてください。",
			timed_out_run_cannot_be_stopped: "時間切れにした実行を、工場は止められません。コマンド（cli）で役を始めている時は止める手段が無く、--start-with app でも Kiro Crew が断る事があります。ダッシュボードでその実行を止めてください。",
			runs_waiting_for_start_approval: "役の実行が、開始の許可を待っています。一覧からその依頼を開くと、詳細ページで許可できます。断る時とボタンが出ない時は、Kiro Crew のダッシュボードの Approvals で答えてください。",
			inbox_unreadable: "読めない操作のファイルがあります。直すまで、画面からの操作は進みません。アプリのデータの factory/record/inbox フォルダで、ファイルの権限と中身を確かめてください。",
			github_unreachable: "GitHub に届かないか、断られました。次の見回りでやり直します。続く時は、ネットと、この機械の gh のログインを確かめてください。",
			request_step_failed: "ある依頼の手順が、思わぬ形で失敗しました。次の見回りでやり直します。続く時は、常駐プロセスのログ（起動した端末か、launchd や systemd のログ）を見てください。",
			default_branch_mismatch: "工場の設定の既定ブランチが、GitHub の既定ブランチと違います。合うまで、工場は役を始めず、PR も作らず、マージもしません。「設定」の「既定ブランチ」を直してください。",
			kiro_crew_busy: "Kiro Crew が混んでいるので、役の開始を待っています。空くと、自分で始めます。待つだけでかまいません。ただし、Kiro Crew が開始を受けたのに役が始まらない事が、同じ工程で 6 回あると、依頼は「要注意」で止まります。",
			start_way_now_cli: "前は --start-with app を付けて始めた工場が、今は付けずに動いています。初めの設定では、役が始まるたびに開始の許可を聞かれます。戻すには、工場を止めて、起動コマンドの最後に --start-with app を付けて始めてください。わざと変えたのなら、このままでかまいません。",
			start_way_now_app: "前は --start-with app を付けずに始めた工場が、今は付けて動いています。役が始まる時も、道具を使う時も、あなたは聞かれません。戻すには、工場を止めて、起動コマンドの最後の --start-with app を外して始めてください。わざと変えたのなら、このままでかまいません。",
			role_efforts_not_passed: "いまの始め方（--start-with app 無し）では、役ごとの effort（考える深さ）は役に渡りません。どの役も、Kiro Crew の設定（agent.reasoning_effort）の値で動きます。「設定」の「役ごとの effort」とキットの既定が効くのは、工場を --start-with app 付きで始めた時だけです。"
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
			not_valid: "設定が受け取れない値があったので、保存しませんでした。",
			unknown_qa_run: "QA の実行が見つかりません。",
			qa_target_not_found: "GitHub に、その名前の PR、tag、branch、commit がありません。",
			qa_running: "同じ commit の QA がまだ動いています。"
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
			ceilingNote: "上限は工程の起動の前に見ます。1 回の実行の途中では見ないので、少し越えることがあります。",
			spentOfCeiling: (e, t) => `上限 ${t} のところ、${e} を使いました`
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
			notYet: "まだ",
			ago: (e) => `${e}前`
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
			yourTurn: "あなたの番",
			turns: (e) => `あなたの番の依頼が ${e} 件あります`,
			now: "いま",
			nowNext: "いま・次に要ること",
			units: "unit（PR）",
			noUnits: "計画前",
			planned: (e) => `unit ${e} 件の計画`,
			cost: "費用",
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
			groupRequest: "依頼の内容",
			title: "題名",
			titleHint: "PR と報告に使う 1 行",
			body: "本文",
			bodyHint: "What and why = 何を、なぜ。Acceptance criteria = できたと言える条件。Pointers = 手がかりのファイルや URL。Out of scope = やらない事。見出しは残し、その下に、どの言語で書いてもかまいません。",
			template: sn,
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
			qa: "QA の実行 1 件で、5 つの工程に 1 回ずつ、少なくとも 5 回です。",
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
			history: "履歴（実行・出来事・操作の結果）",
			runs: "実行",
			runsNone: "実行はまだありません。",
			runStage: "工程",
			runRole: "役",
			runModel: "モデル",
			runEffort: "effort",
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
				body: "本文",
				report: "報告",
				message: "tag の文"
			}
		},
		settings: {
			heading: "設定",
			intro: "保存は工場への操作として届きます。工場が受け取ると反映されます。",
			groupRepo: "リポジトリとマージ",
			repo: "対象のリポジトリ",
			repoNote: "ここでは変えられません。",
			repoUnset: "工場を起動する時に決めます。",
			default_branch: "既定ブランチ",
			merge_method: "マージの方式",
			language: "書く言葉",
			languageNote: "工場が GitHub に書くコメントと報告、役が書く PR の文・計画・報告の言葉です。見出しと判定の語（READY など）は変わりません。",
			labels: "ラベル",
			labelTrigger: "依頼を始めるラベル",
			labelApprove: "承認のラベル",
			labelStop: "取り消しのラベル",
			labelStatePrefix: "状態ラベルの前置き",
			labelQaTrigger: "QA を頼むラベル",
			labelQaPrefix: "QA のラベルの前置き（checking、ready、not-ready の前）",
			limits: "上限",
			cost_ceiling_usd: "依頼ごとの費用の上限（ドル）",
			stage_timeout_seconds: "工程 1 回の上限（秒）",
			stage_retries: "結果を返さなかった実行のやり直し回数",
			start_approval_wait_seconds: "開始の許可を待つ上限（秒）。過ぎると工場が起動を取り下げ、もう一度始めます",
			start_retries: "許可が出なかった起動のやり直し回数（工程ごと）",
			github_writes_per_hour: "1 時間の GitHub への書き込み数",
			max_ci_red: "unit ごとの赤い CI の回数",
			max_not_ready: "NOT-READY の回数（unit のレビュー、計画の審査、それぞれ）",
			max_verify_failed: "unit ごとの検査不合格の回数",
			max_merge_failed: "unit ごとのマージ失敗の回数",
			poll_seconds: "見回りの間隔（秒）",
			max_parallel_runs: "同時に動かす実行の数",
			max_parallel_units: "1 つの依頼で同時に進める unit の数（1 で 1 つずつ）",
			groupQa: "QA",
			qa_on_pull_requests: "保守者の PR がレビューに出たら QA を走らせる",
			qa_factory_prs: "工場自身の PR（factory/ の branch）も走らせる",
			qa_tag_pattern: "QA を走らせる tag の名前の形（glob。空で走らせない）",
			qaTagPatternHint: "例: v*、release-*",
			qa_stage_timeout_seconds: "QA の工程 1 回の上限（秒）",
			qa_cost_ceiling_usd: "QA の実行 1 件の費用の上限（ドル）",
			roleModels: "役ごとのモデル",
			roleModelsNote: "空ならキットの定義のモデルです。",
			roleModelDefault: "キットの既定",
			roleEfforts: "役ごとの effort",
			roleEffortsNote: "役が考える深さ（reasoning effort）です。「キットの既定」なら、横に薄く出ている値で動きます。効くのは --start-with app 付きで始めた工場だけです。付けずに始めた工場では、どの役も Kiro Crew の設定の値で動きます。",
			roleEffortDefault: "キットの既定",
			roleEffortIs: (e) => `既定は ${e}`,
			save: "保存",
			saving: "送っています",
			nothingChanged: "変わった項目がありません。",
			badNumber: (e, t, n) => `「${e}」は ${t} から ${n} の整数で書いてください。`,
			badAmount: (e, t) => `「${e}」は 0 より大きく ${t} 以下の数で書いてください。`,
			badPattern: (e, t) => `「${e}」は ${t} 字までです。空にすると、tag では走らせません。`,
			saved: "工場が設定を受け取りました。"
		},
		status: {
			heading: "工場の状態",
			intro: "常駐プロセスが見回りのたびに書く状態です。5 秒ごとに読み直します。",
			alive: "動いています",
			dead: "動いていません",
			deadNote: "常駐プロセスが動いていないので、依頼は進みません。下のコマンドで起動してください。",
			neverNote: "まだ一度も動かしていません。起動する前に「始める前に」を読んでください。",
			before: {
				heading: "始める前に",
				what: "工場は、issue か画面からの依頼を、キットの役に計画させ、作らせ、PR にして既定ブランチに入れる、別のプログラムです。始めるのも、止めるのも、あなたです。",
				needsLabel: "要る物",
				needs: [
					"動いている Kiro Crew 0.16.1 以上、Python 3.12 以上、git 2.32 以上",
					"Kiro Crew のエージェントのハーネスは Claude Code。ほかのハーネスなら、工場の「設定」の「役ごとのモデル」で、どの役にも、使えるモデルの正式な名前を書きます",
					"キット全部（「キット」の画面で入れます）",
					"gh 2.48 以上（リポジトリに書ける人でログイン）と、聞かれずに push できる git",
					"PR で動くチェック（GitHub Actions など）。無いと、何も既定ブランチに入りません"
				],
				careLabel: "気を付ける事",
				care: [
					"このアプリ自身のリポジトリの外では、まだ使っていません。まちがって入っても困らないリポジトリで始めてください。",
					"工場が聞く承認は、計画の 1 回だけです。これとは別に、初めの設定では、役が 1 回始まるたびに、Kiro Crew があなたに開始の許可を聞きます（PR 1 本・画面なしの依頼で少なくとも 10 回）。依頼の詳細ページか Approvals で答えます。計画の承認のあとは、だれも見ないまま既定ブランチに入ります。",
					"役は、あなたの権限で、この機械の上で動きます。どの役も、ほかのファイルを読めます。レビュー役 2 つのほかは、書き換えもできます。シェルを持つ役は、あなたの git のログインで push もできます。",
					"費用がかかります。上限は「設定」で、依頼ごとの額を決めます。",
					"アプリを無効にしても、消しても、工場は止まりません。止め方は下にあります。"
				],
				readme: "くわしくは README の「Run the factory」"
			},
			startCommand: "起動コマンド",
			readFirst: "初めて起動する時は、先に「始める前に」を読んでください。",
			startPython: "Python 3.12 以上が要ります。版は python3 --version で分かります。Kiro Crew 0.16.1 以上も要ります。",
			startNote: "Kiro Crew のエージェントの子としては起動しないでください。ログイン時に自動で起動させるには、macOS では python3 -m factory.autostart install（README の「Keep it running」）、Linux では systemd の user unit を使います。",
			otherWay: {
				cli: "役が始まる時に聞かれないようにするには、起動コマンドの最後に --start-with app を付けます。役が使う道具も聞かれなくなるので、先に読んでください:",
				app: "役が始まるたびに聞かれるようにするには、起動コマンドの最後の --start-with app を外します。くわしくは:",
				readme: "README の「Start roles without being asked」"
			},
			stop: "止め方",
			stopNote: "アプリを無効にしても、消しても、工場は止まりません。先に、工場を始めた所で止めてください。端末なら Ctrl-C です。launchd か systemd なら、README の「Stop it」にある命令です。始めてある役は、そのあとも動きます。",
			stopReadme: "README の「Stop it」",
			startRepo: "owner/name は、工場に任せるリポジトリの名前に書き換えてください。",
			facts: "状態の一覧",
			pid: "プロセス id",
			version: "版",
			lastTick: "最後の見回り",
			gateway: "gateway に届くか",
			gatewayYes: "届きます",
			gatewayNo: "届きません",
			unknown: "不明",
			approvalMode: "道具の承認の設定",
			startWay: "役の始め方",
			startWays: {
				cli: "kirocrew のコマンドで始めます（初めの設定では、役が始まるたびに許可を聞かれます）",
				app: "アプリを通して始めます（役が始まる時も、道具を使う時も、聞かれません）"
			},
			launchedBy: "工場の起動の仕方",
			launchers: {
				hand: "人が起動しました（端末から）",
				launchd: "自動起動（launchd。ログイン時に始まり、落ちたら立て直します）",
				systemd: "自動起動（systemd。ログイン時に始まり、落ちたら立て直します）"
			},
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
		formMessages: "Form messages",
		intro: "Ten roles plan, build and check each request from an issue or from this page. The plan is split into units, each the work of one pull request. The factory asks for one approval, the plan. Separately, unless you changed it, Kiro Crew asks for your permission each time a role starts. Merging a pull request needs no approval. It is merged when CI is green and the review says READY.",
		pages: {
			list: "Requests",
			create: "New request",
			detail: "Request",
			qa: "QA",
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
			review: "Review",
			qa_function: "QA: does it work",
			qa_security: "QA: safety",
			qa_release: "QA: shape of a release",
			qa_experience: "QA: the user's eye",
			qa_acceptance: "QA: the promise"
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
			plan_empty: "Plan found nothing to build",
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
			caught_up: "The factory merged the default branch in and pushed",
			review_holds: "The same change, so the review stands",
			pr_closed_by_person: "A person closed the pull request",
			qa_started: "QA started",
			checking_done: "The three reports of phase 1 are in",
			judging_done: "The two reports of phase 2 are in; the report is composed",
			qa_cancelled: "QA cancelled"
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
		writingLanguage: {
			ja: "Japanese",
			en: "English"
		},
		qaState: {
			received: "Received",
			checking: "Checking (phase 1)",
			judging: "Judging (phase 2)",
			reported: "Reported",
			needs_attention: "Needs attention",
			cancelled: "Cancelled"
		},
		qaSource: {
			pull_request: "pull request opened",
			label: "label",
			tag: "tag pushed",
			page: "this page"
		},
		qaVerdict: {
			READY: "READY (can be released)",
			"NOT-READY": "NOT-READY (cannot be released)"
		},
		qaStageShort: {
			qa_function: "works",
			qa_security: "safe",
			qa_release: "shape",
			qa_experience: "eye",
			qa_acceptance: "promise"
		},
		qaStageState: {
			not_yet: "not yet",
			waiting: "waiting",
			starting: "starting",
			running: "running",
			finished: "done",
			failed: "failed"
		},
		qaWait: {
			no_github: {
				short: "no token",
				what: "There is no GitHub token, so the factory can start nothing."
			},
			github_unreachable: {
				short: "GitHub down",
				what: "GitHub did not answer on this round, so nothing was started."
			},
			default_branch_mismatch: {
				short: "branch name",
				what: "While the default branch is named differently in Settings and on GitHub, no role starts."
			},
			kiro_crew_busy: {
				short: "Kiro Crew busy",
				what: "Kiro Crew is busy. The factory asks again on its next round."
			},
			earlier_run_alive: {
				short: "earlier run",
				what: "An earlier run of this stage is still alive, so no second one starts beside it."
			},
			kiro_crew_unreachable: {
				short: "Kiro Crew down",
				what: "Kiro Crew cannot be reached. It starts on the first round that reaches it."
			},
			no_place: {
				short: "no place",
				what: "Every place for a run at the same time is taken. It starts when one is free."
			},
			one_at_a_time: {
				short: "other run first",
				what: "Another QA run's \"does it work\" is running, and this one waits for it to end. The product and the browser run one at a time."
			},
			retry_pause: {
				short: "pause",
				what: "The last start ended without beginning, so the factory waits a little before it tries again."
			},
			backend_not_taking: {
				short: "app backend",
				what: "The app's backend did not take the start. The factory asks again on its next round."
			}
		},
		qa: {
			heading: "QA",
			intro: "Five roles of the kit check one commit of the repository for release quality. In phase 1, three roles look at the same time: does it work, is it safe, has it the shape of a release. In phase 2, two roles, the user's eye and the promise, read the reports and the screens of phase 1. The factory composes one report and writes one comment and labels to the pull request, nothing else. It changes no code and moves no merge.",
			formHeading: "Run QA",
			target: "Target",
			targetHint: "A pull request number (#12 or 12), a tag, a branch, or a commit (40 characters).",
			runsAsOwner: "The code that is checked runs on this machine with your account's rights: the checks, the product it starts, the browser. An outside pull request too, so read it before you ask.",
			run: "Run",
			sending: "Sending",
			sent: "Waiting for the factory to take it.",
			listHeading: "QA runs",
			empty: "No QA run yet.",
			colTarget: "Target",
			colHead: "Commit",
			colState: "State",
			colVerdict: "Verdict",
			colCost: "Cost",
			colWhen: "When",
			marks: (e) => `The five stages of ${e}`,
			lastMove: (e, t) => `Last movement: ${e} (${t})`,
			lastRound: (e, t) => `Factory's last round: ${e} (${t})`,
			lastRoundNever: "Factory's last round: none yet",
			maybeStopped: "The factory may have stopped",
			waitNext: {
				short: "next round",
				what: "It is due. The factory's next round starts it or says why it waits."
			},
			waitUnknown: {
				short: "waiting",
				what: "Waiting for a reason this page has no words for."
			},
			waitedFor: (e) => `waiting ${e}`,
			colStarted: "Started",
			colElapsed: "Elapsed",
			colAttempt: "Attempt",
			nowRunning: "Roles running",
			nowWaiting: "Stages waiting",
			nowNothing: "No role is running and no stage waits: the factory is between two rounds.",
			pr: (e) => `PR #${e}`,
			tag: (e) => `tag ${e}`,
			noVerdict: "no verdict yet",
			detailHeading: "QA run",
			back: "Back to the QA list",
			pinned: (e) => `Commit ${e} is checked. A later push changes nothing here; set the label on the pull request again to check its new head.`,
			noRecipe: "The default branch has no recipe (.factory/qa.md), so no screen was driven.",
			stagesHeading: "The five stages",
			colStage: "Stage",
			colRole: "Role",
			colSummary: "Summary",
			noSummary: "no report yet",
			reportHeading: "Report",
			noReport: "No report yet. The factory composes it when the five stages are done.",
			openTarget: "Open on GitHub",
			cancel: "Cancel",
			resume: "Resume",
			writesNote: "The factory writes one comment and labels to the pull request (one comment on the commit for a tag), nothing else: no review, no approval, no merge, no push.",
			pageWritesNothing: "A run started from this page writes nothing to GitHub. Its report is here alone.",
			emptyNext: (e) => `One starts when a maintainer's pull request is opened for review, when the label ${e ? `"${e}"` : "that asks for QA (in the settings)"} is put on a pull request, or when a tag that fits the settings is pushed. "Run QA" asks for one from this page.`,
			openTitle: (e) => `Open ${e}`,
			verdictHeading: "Verdict",
			noVerdictEver: "no verdict",
			needTarget: "Name the target: a pull request number, a tag, a branch, or a commit.",
			badTarget: "A target has letters, digits and # . _ / - only, at most 200 characters; it cannot start with - or /, end with /, or hold \"..\" or @.",
			openNew: "Open the run",
			another: "Run another",
			prHeading: "The pull request (title and body)",
			tagHeading: "The tag message",
			textUnreadable: "The factory's copy cannot be shown. In the record folder, check its permissions, that it is UTF-8 text, and that it is at most 1 MB.",
			textNone: "The factory's record has no copy of this text yet.",
			cancelConfirm: (e) => e === "page" ? "Cancel this QA run? The factory does nothing more for it. Nothing is written to GitHub. A role that is running is stopped by the factory where the way it was started allows that." : e === "tag" ? "Cancel this QA run? The factory does nothing more for it. Nothing is written to GitHub: a tag run gets its one comment on the commit only when its report is sent. A role that is running is stopped by the factory where the way it was started allows that." : "Cancel this QA run? The factory does nothing more for it; the progress comment on the pull request says so, and the QA label is taken off unless a newer run of the pull request owns it. A role that is running is stopped by the factory where the way it was started allows that.",
			eventCreated: "QA run recorded",
			ceilingSetting: "The ceiling of this run is \"Cost ceiling per QA run (US dollars)\" in Settings.",
			reportSending: "Posting the report to GitHub.",
			reportFailed: (e) => `The report could not be posted to GitHub after three tries${e ? `: ${e}` : ""}. It is on this page.`,
			checked: (e) => `Commit ${e} is checked.`,
			base: "Diff against",
			startedBy: "Started by",
			createdAt: "Received"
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
			plan_has_no_units: {
				what: "The plan found nothing for the factory to build.",
				before: "The reason is in plan.md, the output file of split under Runs. When the request is work for a person alone (a setting on GitHub, for example), cancel it. Change the issue text, then press Resume: the factory plans again from the new text. Resume as it is plans the same text once more.",
				beforeFromPage: "The reason is in plan.md, the output file of split under Runs. When the request is work for a person alone, cancel it. Press Resume to plan the same text once more. To change the request text, cancel and send a new one."
			},
			verify_failed_repeatedly: {
				what: "The work kept missing its \"done when\" conditions.",
				before: "The reason is in the Verify output files under Runs. Press Resume to try again."
			},
			run_failed_repeatedly: {
				what: "Runs kept ending with no result.",
				before: "The reason is in \"Detail\", and in the Note column under Runs. If it took too long, raise \"Time limit of one stage run (seconds)\" in Settings. If Kiro Crew cannot be reached, start Kiro Crew. Then resume.",
				beforeQa: "The reason is in \"Detail\", and in the Note column under Runs. If it took too long, raise \"Time limit of one QA stage run (seconds)\" in Settings. If Kiro Crew cannot be reached, start Kiro Crew. Then resume."
			},
			awaiting_tool_approval: {
				what: "A role was not given permission to start. The factory asked again as often as Settings allow, then stopped.",
				before: "This is Kiro Crew's permission to start, not the approval of the plan. Keep the dashboard open and press \"Resume\". The new question appears on this page, where you can allow it. To refuse, or if there is no button, use Approvals.",
				readme: "More in \"Before you start it\" in the README"
			},
			unattended_not_possible: {
				what: "With the current Kiro Crew setting, roles cannot run without a person.",
				before: "While the setting stays as it is, pressing Resume stops at the same place again. To give this request up, cancel it. The factory never changes this setting.",
				beforeQa: "While the setting stays as it is, pressing Resume stops at the same place again. To give this QA run up, cancel it. The factory never changes this setting.",
				readme: "More in \"Before you start it\" in the README"
			},
			cost_ceiling: {
				what: "The cost reached the ceiling. No new role starts; the roles at work finish.",
				before: "To go on, raise the ceiling in Settings to more than what is spent. The factory resumes by itself on its next round, so Resume is not needed. To stop here, cancel.",
				beforeQa: "To go on, raise 'Cost ceiling per QA run (US dollars)' in Settings above what is spent. The factory resumes by itself on its next round; Resume is not needed. To stop here, cancel."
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
			timed_out_run_still_alive: "A run that timed out is still alive. The factory has asked Kiro Crew to end it. If it stays, stop it from the dashboard.",
			timed_out_run_cannot_be_stopped: "The factory cannot stop a run that timed out: started with the command (cli) it has no way to, and started with --start-with app Kiro Crew may refuse. Stop the run from the dashboard.",
			runs_waiting_for_start_approval: "A run is waiting for permission to start. Open its request from the list to allow it on its page. To refuse, or if there is no button, use Approvals in the Kiro Crew dashboard.",
			inbox_unreadable: "An action file cannot be read, so no button pressed on this page takes effect until it is fixed. Check the permissions and contents of the files in the factory/record/inbox folder of the app's data.",
			github_unreachable: "GitHub could not be reached, or refused. The factory tries again on its next round. If this stays, check the network and this machine's gh login.",
			request_step_failed: "A step of a request failed in an unexpected way. The factory tries again on its next round. If this stays, read the log of the factory process (the terminal it was started in, or the launchd or systemd log).",
			default_branch_mismatch: "The default branch in the factory settings is not the one on GitHub. Until they are the same, no role starts, no pull request is opened and nothing is merged. Correct \"Default branch\" in Settings.",
			kiro_crew_busy: "Kiro Crew is busy, so a role waits to start. It starts by itself when there is room. Nothing to do but wait. But if Kiro Crew takes a start and the role never begins, 6 times for one stage, the request stops as \"Needs attention\".",
			start_way_now_cli: "The factory now runs without --start-with app, and last time it was started with it. Unless you changed it, Kiro Crew asks for your permission each time a role starts. To go back, stop the factory and start it with --start-with app at the end of the command. If you meant this change, leave it as it is.",
			start_way_now_app: "The factory now runs with --start-with app, and last time it was started without it. You are not asked before a role starts, nor before it uses a tool. To go back, stop the factory and start it without --start-with app at the end of the command. If you meant this change, leave it as it is.",
			role_efforts_not_passed: "Started without --start-with app, the factory cannot pass a reasoning effort to its roles: every role runs at the value Kiro Crew is set to (agent.reasoning_effort). \"Effort per role\" in Settings and the kit's defaults count only when the factory is started with --start-with app."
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
			not_valid: "A value is not one the settings take, so nothing was saved.",
			unknown_qa_run: "The QA run was not found.",
			qa_target_not_found: "GitHub has no pull request, tag, branch or commit of that name.",
			qa_running: "QA of the same commit is still going."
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
			ceilingNote: "The ceiling is checked before a stage starts, not during a run, so it can be passed by a little.",
			spentOfCeiling: (e, t) => `${e} of the ${t} ceiling is spent`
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
			notYet: "not yet",
			ago: (e) => `${e} ago`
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
			yourTurn: "Your turn",
			turns: (e) => e === 1 ? "1 request is waiting for you" : `${e} requests are waiting for you`,
			now: "Now",
			nowNext: "Now and next",
			units: "Units (PRs)",
			noUnits: "Not planned yet",
			planned: (e) => `${e} ${e === 1 ? "unit" : "units"} planned`,
			cost: "Cost",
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
			groupRequest: "The request",
			title: "Title",
			titleHint: "One line, used in the pull requests and the report",
			body: "Body",
			bodyHint: "What and why: what you want, and the reason. Acceptance criteria: how to tell that it is done. Pointers: files or links that help. Out of scope: what not to do. Keep the headings, and write under them in any language.",
			template: sn,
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
			qa: "One QA run asks at least 5 times, once for each of its five stages.",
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
			history: "History (runs, events, button results)",
			runs: "Runs",
			runsNone: "No runs yet.",
			runStage: "Stage",
			runRole: "Role",
			runModel: "Model",
			runEffort: "Effort",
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
				body: "Body",
				report: "Report",
				message: "Message"
			}
		},
		settings: {
			heading: "Settings",
			intro: "Saving sends an action to the factory. It takes effect when the factory accepts it.",
			groupRepo: "Repository and merging",
			repo: "Target repository",
			repoNote: "Cannot be changed here.",
			repoUnset: "Set when the factory is started.",
			default_branch: "Default branch",
			merge_method: "Merge method",
			language: "Language it writes in",
			languageNote: "The factory's comments and reports on GitHub, and the pull request text, plans and reports the roles write. Headings and verdict words (READY and so on) stay as they are.",
			labels: "Labels",
			labelTrigger: "Label that starts a request",
			labelApprove: "Approval label",
			labelStop: "Cancel label",
			labelStatePrefix: "Prefix of the state labels",
			labelQaTrigger: "Label that asks for QA",
			labelQaPrefix: "Prefix of the QA labels (before checking, ready, not-ready)",
			limits: "Limits",
			cost_ceiling_usd: "Cost ceiling per request (US dollars)",
			stage_timeout_seconds: "Time limit of one stage run (seconds)",
			stage_retries: "Retries of a run that returned no result",
			start_approval_wait_seconds: "Longest wait for permission to start (seconds); then the factory takes the start back and asks again",
			start_retries: "Retries of a start that was not allowed (per stage)",
			github_writes_per_hour: "GitHub writes per hour",
			max_ci_red: "Red CI runs per unit",
			max_not_ready: "NOT-READY verdicts (unit review and plan check, each)",
			max_verify_failed: "Failed verifications per unit",
			max_merge_failed: "Failed merges per unit",
			poll_seconds: "Seconds between rounds",
			max_parallel_runs: "Runs at the same time",
			max_parallel_units: "Units of one request in flight at once (1 for one at a time)",
			groupQa: "QA",
			qa_on_pull_requests: "Run QA when a maintainer's pull request is opened for review",
			qa_factory_prs: "Also on the factory's own pull requests (branches factory/)",
			qa_tag_pattern: "Names of the tags that run QA (a glob; empty runs none)",
			qaTagPatternHint: "e.g. v*, release-*",
			qa_stage_timeout_seconds: "Time limit of one QA stage run (seconds)",
			qa_cost_ceiling_usd: "Cost ceiling per QA run (US dollars)",
			roleModels: "Model per role",
			roleModelsNote: "Empty means the model in the kit's definition.",
			roleModelDefault: "the kit's default",
			roleEfforts: "Effort per role",
			roleEffortsNote: "How hard a role thinks (its reasoning effort). \"The kit's default\" runs it at the value shown faintly beside it. It counts only for a factory started with --start-with app; started without it, every role runs at the value Kiro Crew is set to.",
			roleEffortDefault: "the kit's default",
			roleEffortIs: (e) => `default: ${e}`,
			save: "Save",
			saving: "Sending",
			nothingChanged: "Nothing changed.",
			badNumber: (e, t, n) => `"${e}" must be a whole number from ${t} to ${n}.`,
			badAmount: (e, t) => `"${e}" must be more than 0 and at most ${t}.`,
			badPattern: (e, t) => `"${e}" is at most ${t} characters. Empty runs no tag.`,
			saved: "The factory accepted the settings."
		},
		status: {
			heading: "Factory status",
			intro: "What the factory process writes on each round. Read again every 5 seconds.",
			alive: "Running",
			dead: "Not running",
			deadNote: "The factory process is not running, so no request moves. Start it with the command below.",
			neverNote: "The factory was never started. First read the section \"Before you start it\".",
			before: {
				heading: "Before you start it",
				what: "The factory is a separate program. It has the kit's roles plan and build a request from an issue or from this page, opens pull requests and merges them. You start it, and you stop it.",
				needsLabel: "What it needs",
				needs: [
					"Kiro Crew 0.16.1 or later, running, Python 3.12 or later and git 2.32 or later",
					"Claude Code as the agent harness in Kiro Crew. On another one, give every role the full name of a model it can use, under \"Model per role\" in the factory's Settings",
					"The whole kit (install it from the Kit screen)",
					"gh 2.48 or later, signed in as someone who can write to the repository, and a git that can push without asking",
					"Checks that run on pull requests, such as GitHub Actions. Without any, nothing is merged"
				],
				careLabel: "What to look out for",
				care: [
					"It has not been used outside this app's own repository yet. Begin with a repository where a wrong merge does no harm.",
					"The factory asks for one approval, the plan. Separately, unless you changed it, Kiro Crew asks for your permission each time a role starts: at least 10 times for a request with one pull request and no screen. You answer on the request's page or under Approvals. After the plan is approved, pull requests are merged and nobody looks at them.",
					"The roles run on this machine as you. All of them can read other files on it, and all but the two reviewers can change them. Those with a shell can also push with your git login.",
					"It costs money. Settings has the ceiling for each request.",
					"Disabling or uninstalling the app does not stop the factory. How to stop it is below."
				],
				readme: "More in \"Run the factory\" in the README"
			},
			startCommand: "Start command",
			readFirst: "Before the first start, read \"Before you start it\".",
			startPython: "Needs Python 3.12 or later. python3 --version tells which one you have. It also needs Kiro Crew 0.16.1 or later.",
			startNote: "Do not start it as a child of a Kiro Crew agent. To have it start at login, use python3 -m factory.autostart install on macOS (\"Keep it running\" in the README) or a systemd user unit on Linux.",
			otherWay: {
				cli: "To have the roles start without asking you, add --start-with app to the end of the command. You are then not asked about the tools they use either, so read this first:",
				app: "To be asked each time a role starts, leave out --start-with app at the end of the command. More in:",
				readme: "\"Start roles without being asked\" in the README"
			},
			stop: "How to stop it",
			stopNote: "Disabling or uninstalling the app does not stop the factory. Stop the factory first, where you started it: Ctrl-C in a terminal, or for launchd and systemd the commands under \"Stop it\" in the README. Roles that were started already run on.",
			stopReadme: "\"Stop it\" in the README",
			startRepo: "Replace owner/name with the repository the factory is to work on.",
			facts: "Details",
			pid: "Process id",
			version: "Version",
			lastTick: "Last round",
			gateway: "Gateway reachable",
			gatewayYes: "Yes",
			gatewayNo: "No",
			unknown: "Unknown",
			approvalMode: "Tool approval setting",
			startWay: "How roles start",
			startWays: {
				cli: "With the kirocrew command (unless you changed it, you are asked each time a role starts)",
				app: "Through the app (you are not asked before a role starts or uses a tool)"
			},
			launchedBy: "How the factory was started",
			launchers: {
				hand: "By a person, in a terminal",
				launchd: "Automatically (launchd: it starts at login and is started again when it dies)",
				systemd: "Automatically (systemd: it starts at login and is started again when it dies)"
			},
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
function ln(e) {
	return cn[z(e.locale)];
}
function Q(e, t) {
	return Object.hasOwn(e, t) ? e[t] : t;
}
// src/factory/parts.tsx
var un = 5e3, dn = 3e4, er = [
	"received",
	"intake",
	"planning",
	"plan_check",
	"awaiting_approval",
	"building",
	"done"
], tr = [
	"queued",
	"designing",
	"implementing",
	"verifying",
	"preparing_pr",
	"awaiting_ci",
	"reviewing",
	"merging",
	"merged"
], nr = {
	intake_started: "intake",
	intake_done: "planning",
	plan_done: "plan_check",
	plan_check_ready: "awaiting_approval",
	plan_check_not_ready: "planning",
	approved: "building"
}, rr = {
	ci_red_repeatedly: "awaiting_ci",
	review_not_ready_twice: "reviewing",
	verify_failed_repeatedly: "verifying",
	merge_failed_repeatedly: "merging",
	ci_red: "awaiting_ci",
	review_not_ready: "reviewing",
	verify_failed: "verifying",
	merge_failed: "merging"
}, ir = {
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
	review: "ahk-architecture-reviewer",
	qa_function: "ahk-quality",
	qa_security: "ahk-devsecops",
	qa_release: "ahk-pipeline-deploy",
	qa_experience: "ahk-design",
	qa_acceptance: "ahk-product-lead"
};
function ar(e) {
	return se.includes(e) ? e === "needs_attention" ? "warn" : e === "awaiting_approval" ? "aim" : e === "done" ? "ok" : e === "cancelled" || e === "received" ? "muted" : "plain" : "unknown";
}
function or(e) {
	return rt.includes(e) ? e === "needs_attention" ? "warn" : e === "reported" ? "ok" : e === "cancelled" || e === "received" ? "muted" : "plain" : "unknown";
}
function sr({ name: e, table: t, tone: n, testId: r }) {
	return /* @__PURE__ */ g("span", {
		className: "ahk-f-state",
		"data-tone": n,
		"data-state": e,
		"data-testid": r,
		children: Q(t, e)
	});
}
function cr({ path: e, names: t, at: n, failed: r, off: i, moving: a, idle: o, size: s = "small", label: c, words: l, atName: u, showNames: d, testId: f }) {
	let p = (r) => r === n && u || Q(t, e[r]), m = n < 0 ? c : `${c}: ${r ? l.steps.stoppedAt(p(n)) : i ? l.steps.cancelledAt(p(n)) : l.steps.stepOf(n + 1, e.length, p(n))}`;
	return /* @__PURE__ */ g("ol", {
		className: "ahk-f-steps",
		"data-size": s,
		"aria-label": m,
		"data-testid": f,
		children: e.map((t, s) => {
			let c = s === n, l = c && s === e.length - 1 && !r && !i, u = c && !r && !i && !l;
			return /* @__PURE__ */ _("li", {
				"data-done": s < n || l || void 0,
				"data-current": u ? "true" : void 0,
				"data-moving": u && a || void 0,
				"data-idle": u && o || void 0,
				"data-failed": c && r ? "true" : void 0,
				"data-off": c && i ? "true" : void 0,
				"aria-current": c ? "step" : void 0,
				title: p(s),
				children: [/* @__PURE__ */ g("span", {
					className: "ahk-f-step",
					"aria-hidden": "true"
				}), d ? /* @__PURE__ */ g("span", {
					className: "ahk-f-stepname",
					"aria-hidden": "true",
					children: p(s)
				}) : null]
			}, t);
		})
	});
}
function lr(e) {
	let t = "received";
	for (let { kind: n } of e.events) n === "input_changed" ? t = t === "received" || t === "building" ? t : "intake" : Object.hasOwn(nr, n) && (t = nr[n]);
	return t;
}
function ur({ request: e, words: t, size: n, showNames: r, testId: i }) {
	let { state: a, attention: o } = e, s = a === "needs_attention", c = a === "cancelled", l = c ? lr(e) : s ? o?.reason === "plan_not_ready_twice" ? "plan_check" : o?.resume_to ?? e.resume_to ?? "building" : a, u = er.indexOf(l);
	return /* @__PURE__ */ g(cr, {
		path: er,
		names: t.requestState,
		at: u,
		failed: s,
		off: c || u < 0,
		moving: e.runs.some(ci),
		size: n,
		label: t.steps.label,
		words: t,
		showNames: r,
		testId: i
	});
}
function dr(e, t) {
	let { attention: n, events: r } = t;
	if (n?.unit_id === e.spec.id && Object.hasOwn(rr, n.reason)) return rr[n.reason];
	if (n?.unit_id !== e.spec.id) {
		let t = r.filter((t) => t.unit_id === e.spec.id && Object.hasOwn(rr, t.kind)).at(-1);
		if (t) return rr[t.kind];
	}
	return e.resume_to ?? (e.pr ? "awaiting_ci" : "implementing");
}
function ei({ unit: e, request: t, words: n, size: r, showNames: i, testId: a }) {
	let o = e.state === "failed", s = o ? dr(e, t) : e.state, c = e.spec.kind === "ui" || s === "designing" ? tr : tr.filter((e) => e !== "designing"), l = c.indexOf(s === "fixing" ? "implementing" : s);
	return /* @__PURE__ */ g(cr, {
		path: c,
		names: n.unitState,
		at: l,
		failed: o,
		off: l < 0,
		moving: t.runs.some((t) => ci(t) && t.unit_id === e.spec.id),
		idle: s === "queued",
		size: r,
		label: `${e.spec.id} ${n.steps.label}`,
		words: n,
		atName: s === "fixing" ? n.unitState.fixing : void 0,
		showNames: i,
		testId: a
	});
}
function ti(e, t) {
	let n = e.cost + e.estimated, r = n > 0 ? e.estimated > 0 ? t.spend.about(W(n, t)) : W(n, t) : "", i = e.credits > 0 ? t.spend.inCredits(G(e.credits, t)) : "";
	return r && i ? t.spend.both(r, i) : r || i || t.spend.noAmount;
}
function ni(e, t, n) {
	let r = li(e), i = e.runs.length - t.runs_counted - t.runs_pending;
	return [
		!r && (t.turns > 0 || t.runs_counted > 0 || t.runs_pending > 0) ? n.cost.soFar : "",
		t.runs_pending > 0 ? n.cost.pending(t.runs_pending) : "",
		i > 0 ? n.cost.unknownRuns(i) : "",
		t.unpriced > 0 ? n.cost.unpriced(t.unpriced) : "",
		t.credits > 0 ? n.cost.creditsNotInCeiling : ""
	].filter(Boolean);
}
function ri(e, t) {
	return e == null ? t.list.never : H((/* @__PURE__ */ new Date(e * 1e3)).toISOString(), t);
}
var ii = (e) => e.slice(0, 7);
function ai({ href: e, children: t, words: n, testId: r }) {
	return /^https:\/\//i.test(e) ? /* @__PURE__ */ _("a", {
		className: "ahk-f-link",
		href: e,
		target: "_blank",
		rel: "noopener noreferrer",
		"data-testid": r,
		children: [t, /* @__PURE__ */ g("span", {
			className: "ahk-hidden",
			children: n.list.newWindow
		})]
	}) : /* @__PURE__ */ g("span", {
		"data-testid": r,
		children: t
	});
}
function oi({ texts: e, by: t }) {
	return e.map((e, n) => /* @__PURE__ */ _(o, { children: [n ? t : "", /* @__PURE__ */ g("bdi", {
		dir: "ltr",
		children: e
	})] }, n));
}
var si = (e) => e.status === "running" || e.status === "starting", ci = (e) => e.status === "running", li = (e) => e.state === "done" || e.state === "reported" || e.state === "cancelled";
function ui(e) {
	if (/not_ready|failed|timed_out|blocked|cancelled|cost_ceiling|not_possible|unavailable|pr_closed|ci_red|input_changed/.test(e)) return "warn";
	if (/ready|passed|merged|approved|done|green|resumed/.test(e)) return "ok";
}
function di(e, t) {
	return e === "person:page" ? t.detail.who.page : e.startsWith("person:") ? t.detail.who.person(e.slice(7)) : e.startsWith("role:") ? t.detail.who.role(e.slice(5)) : e === "factory" || e === "github" || e === "clock" ? t.detail.who[e] : e;
}
var ea = (e, t) => !!t?.alive && !!t.warnings?.includes("runs_waiting_for_start_approval") && e.status === "starting" && e.note.startsWith("waits for a person to approve its start"), ta = (e, t) => !li(e) && e.runs.some((e) => ea(e, t)), na = (e, t) => e.state === "needs_attention" || e.state === "awaiting_approval" || ta(e, t);
function ra(e) {
	return e?.unattended_possible === !1 ? e.approval_mode === "" || e.approval_mode === "auto" ? "start" : "tool" : null;
}
function ia(e) {
	let t = lt(e).value, { request: n, cost: r, current: i } = t;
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
			unit_id: i?.unit_id ?? null,
			unit_ids: i?.unit_ids ?? []
		}
	};
}
function aa(e, { stages: t, unit_ids: n }, r, i, a) {
	let o = e.runs.filter(si);
	if (o.length) return o.map((e) => {
		let t = Q(r.stage, e.stage), n = Date.parse(i) / 1e3 - e.started_at, o = e.status === "running" ? r.now.running(t, e.role, Number.isFinite(n) ? r.time.duration(Math.max(0, n)) : "") : ea(e, a) ? r.now.asking(t, e.role) : r.now.starting(t, e.role);
		return e.unit_id ? r.now.unit(e.unit_id, o) : o;
	}).join(" / ");
	if (e.state === "needs_attention") return r.now.stopped;
	if (t.length) return [...new Set(t)].map((e) => r.now.due(Q(r.stage, e), Object.hasOwn(ir, e) ? ir[e] : "")).join(" / ");
	if (e.state === "awaiting_approval") return r.now.awaitingApproval;
	if (e.state === "received") return r.now.received;
	let s = n.length ? e.units.filter((e) => n.includes(e.spec.id)) : e.units.filter((e) => e.state !== "queued" && e.state !== "merged" && e.state !== "failed");
	return s.length ? s.map((e) => r.now.unit(e.spec.id, Q(r.unitState, e.state))).join(" / ") : r.now.nothing;
}
function oa({ text: e, words: t, base: n }) {
	let r = n ? function(e) {
		let t = /^(\d+(?:\.\d+)?) of (\d+(?:\.\d+)?) US dollars are spent$/.exec(e);
		return t ? {
			spent: Number(t[1]),
			ceiling: Number(t[2])
		} : null;
	}(e) : null;
	if (r && n) return /* @__PURE__ */ g(h, { children: t.cost.spentOfCeiling(W(r.spent, n), W(r.ceiling, n)) });
	let i = function(e, t) {
		return Object.keys(t.phrases).filter((t) => e.includes(t)).map((e) => t.phrases[e]).join(t.hidden.and);
	}(e, t);
	return /* @__PURE__ */ _(h, { children: [/* @__PURE__ */ g("span", {
		className: "ahk-mono",
		children: e
	}), i ? /* @__PURE__ */ _(h, { children: [" · ", i] }) : null] });
}
var sa = ({ reason: e, detail: t }) => !!t && (e !== "ci_red_repeatedly" || t !== "a check is red");
function ca(e, t, n) {
	let r = w(e, n);
	return Object.hasOwn(t.errors, r.code) ? t.errors[r.code] : lt(r.message).value;
}
function la(e, t, n, r = un) {
	l(() => {
		if (!e) return;
		t();
		let n = window.setInterval(() => void t(), r);
		return () => window.clearInterval(n);
	}, [e, ...n]);
}
function ua() {
	let e = p(0), t = p(0);
	return c(() => {
		let n = ++e.current;
		return () => n < t.current ? !1 : (t.current = n, !0);
	}, []);
}
function da(e, t) {
	let [n, r] = m(null), i = ua();
	return la(t, async () => {
		let t = i(), n = await e.status().catch(() => null);
		t() && r(n);
	}, [e]), n;
}
function eo(e, t) {
	let [n, r] = m(0), i = ua();
	return la(!0, async () => {
		if (document.visibilityState === "hidden") return;
		let t = i(), [n, a] = await Promise.all([e.requests().catch(() => null), e.qa().catch(() => null)]), o = n?.requests ?? [], s = o.length ? await e.status().catch(() => null) : null, c = (a?.runs ?? []).filter((e) => e?.run?.state === "needs_attention").length;
		t() && r(o.filter(({ request: e }) => na({
			...e,
			runs: e.runs ?? []
		}, s)).length + c);
	}, [e, t], dn), n;
}
function to(e, t) {
	let [n, r] = m(void 0);
	return la(t, async () => r(await e.settings().catch(() => null)), [e]), n;
}
function no({ status: e, words: t, onStatus: r }) {
	return !e || e.alive ? null : /* @__PURE__ */ _("div", {
		className: "ahk-notice ahk-f-stopped",
		"data-tone": "error",
		role: "status",
		"data-testid": "factory-not-running",
		children: [/* @__PURE__ */ g("span", {
			className: "ahk-grow",
			children: t.waiting.notRunning
		}), /* @__PURE__ */ g(n, {
			onClick: r,
			"data-testid": "factory-not-running-status",
			children: t.pages.status
		})]
	});
}
function ro({ messages: e, words: t, children: n, testId: r }) {
	let i = a.toArray(e);
	return /* @__PURE__ */ g(P, {
		"data-testid": r,
		notice: /* @__PURE__ */ g("div", {
			className: "ahk-dock-messages",
			...i.length ? {
				tabIndex: 0,
				role: "group",
				"aria-label": t.formMessages
			} : {},
			children: i
		}),
		children: n
	});
}
function io(...e) {
	let t = e.filter(Boolean).join(" ");
	return t ? {
		"aria-invalid": !0,
		"aria-describedby": t
	} : {};
}
function ao() {
	let e = p(null), t = p(null), [n, r] = m(0), [i, a] = m(0);
	return l(() => {
		n && e.current?.querySelector("[aria-invalid=\"true\"]")?.focus();
	}, [n]), l(() => {
		let e = document.activeElement;
		i && (!e || e === document.body) && t.current?.focus();
	}, [i]), {
		form: e,
		card: t,
		refused: () => r((e) => e + 1),
		sent: () => a((e) => e + 1)
	};
}
var oo = {
	create: {
		id: "ahk-f-start-note-create",
		testId: "factory-create-start-note"
	},
	approve: {
		id: "ahk-f-start-note-approve",
		testId: "factory-detail-start-note"
	},
	qa: {
		id: "ahk-f-start-note-qa",
		testId: "factory-qa-start-note"
	}
}, so = (e, t) => ra(e) === "start" ? oo[t].id : void 0;
function co({ status: e, words: t, where: n }) {
	if (ra(e) !== "start") return null;
	let r = t.startPermission;
	return /* @__PURE__ */ _("div", {
		className: "ahk-notice ahk-f-startnote",
		role: "note",
		id: oo[n].id,
		"data-testid": oo[n].testId,
		children: [
			/* @__PURE__ */ g("p", { children: /* @__PURE__ */ g("strong", { children: r.heading }) }),
			/* @__PURE__ */ g("p", { children: r.every }),
			/* @__PURE__ */ g("p", { children: r[n] }),
			/* @__PURE__ */ g("p", { children: r.keepOpen }),
			/* @__PURE__ */ _("p", { children: [
				r.off,
				" ",
				/* @__PURE__ */ g(ai, {
					href: nn,
					words: t,
					children: r.link
				})
			] }),
			/* @__PURE__ */ g("p", {
				className: "ahk-note",
				children: r.lag
			})
		]
	});
}
function lo({ client: e, action: t, words: r, base: i, shown: a = !0, onStatus: o, onSettled: s, children: c }) {
	let [u, d] = m(void 0), [f, h] = m(null), v = u !== void 0, y = da(e, a && !v), b = y !== null && !y.alive, x = p(!1);
	if (la(a && !v, async () => {
		try {
			let n = await e.actions(), r = n.settled.find((e) => e.action_id === t.id);
			r ? d(r) : n.pending.some((e) => e.id === t.id) || d(null), h(null);
		} catch (e) {
			h(e ?? /* @__PURE__ */ Error("unknown"));
		}
	}, [e, t.id]), l(() => {
		v && !x.current && (x.current = !0, s?.(u ?? null));
	}, [
		v,
		u,
		s
	]), !v) return /* @__PURE__ */ _("div", {
		className: "ahk-f-wait",
		role: "status",
		"aria-live": "polite",
		"data-dead": b ? "true" : void 0,
		"data-testid": "factory-waiting",
		children: [
			/* @__PURE__ */ g("h3", { children: b ? r.waiting.deadHeading : r.waiting.heading }),
			/* @__PURE__ */ g("p", {
				className: b ? void 0 : "ahk-muted",
				children: b ? r.waiting.dead : r.waiting.text
			}),
			b ? /* @__PURE__ */ g("div", {
				className: "ahk-foot",
				children: /* @__PURE__ */ g(n, {
					onClick: o,
					"data-testid": "factory-waiting-status",
					children: r.pages.status
				})
			}) : null,
			/* @__PURE__ */ _("p", {
				className: "ahk-note",
				children: [
					/* @__PURE__ */ g("span", {
						className: "ahk-mono",
						children: r.waiting.actionId(t.id)
					}),
					" · ",
					r.waiting.checking
				]
			}),
			f ? /* @__PURE__ */ g("p", {
				className: "ahk-warn",
				children: ca(f, r, i)
			}) : null,
			c
		]
	});
	let S = u?.ok ?? !1;
	return /* @__PURE__ */ _("div", {
		className: "ahk-notice",
		"data-tone": S ? "ok" : "error",
		role: S ? "status" : "alert",
		"data-testid": "factory-settled",
		"data-ok": S ? "true" : "false",
		children: [/* @__PURE__ */ _("p", { children: [/* @__PURE__ */ g("strong", { children: u ? S ? r.waiting.ok : r.waiting.refused : r.waiting.noLonger }), u ? ` ${Q(r.outcomes, u.code)}` : ""] }), c]
	});
}
// src/factory/approvals.ts
var uo = "/api/approvals", es = (e) => `spawn:${e}`, ts = (e) => typeof e == "string" ? e : "";
function ns(e) {
	return {
		async questions(t) {
			let n = await e.get(uo);
			if (!Array.isArray(n)) throw Error("the answer is not a list of questions");
			let r = new Set(t.map(es));
			return n.filter((e) => r.has(ts(e?.id))).map((e) => ({
				id: ts(e.id),
				instance: ts(e.instance),
				source: ts(e.source),
				slot: ts(e.slot),
				text: ts(e.tool),
				input: ts(e.tool_input),
				purpose: ts(e.tool_purpose),
				at: typeof e.ts == "number" ? e.ts : null
			}));
		},
		async allow({ id: t, slot: n, instance: r }, i) {
			let a = new URLSearchParams({
				origin: "coordinator",
				slot: n,
				instance: r
			});
			if ((await e.post(`${uo}/${encodeURIComponent(t)}/approve?${a}`, { response_id: i }))?.ok !== !0) throw Error("the answer does not say that the run was allowed");
		}
	};
}
var rs = () => Array.from(crypto.getRandomValues(/* @__PURE__ */ new Uint8Array(16)), (e) => e.toString(16).padStart(2, "0")).join("");
function is(e, t, n) {
	if (t.status !== "starting" || !t.ref?.id || t.note.includes("found by the first line of its task")) return null;
	let r = n.filter(({ id: e }) => e === es(t.ref.id));
	if (r.length !== 1) return null;
	let [i] = r;
	if (i.source !== "subagent" || !i.instance) return null;
	let a = i.text.split("spawn_run(").slice(1).join("spawn_run("), o = `Factory run: ${e.id}/${t.unit_id ?? "-"}/${t.stage}/${t.attempt}`;
	return !a.startsWith(o) || !/^(\s|\)?$)/.test(a.slice(o.length)) ? null : Object.hasOwn(ir, t.stage) && ir[t.stage] === t.role ? i : null;
}
// src/factory/FactoryCreate.tsx
var as = "ahk-f-create-request", os = "ahk-f-create-repo", ss = "ahk-f-create-repo-field", cs = "ahk-f-create-missing", ls = "ahk-f-create-too-big", us = {
	needTitle: "title",
	needBody: "body",
	needWords: "body",
	needRepo: "repo",
	needRepoForm: "repo"
}, ds = (e, t) => e.replace(/\s+/g, "") === t.replace(/\s+/g, "");
function ec({ client: e, words: t, base: r, shown: i, onOpen: a, onStatus: o }) {
	let [s, c] = m(""), [u, d] = m(t.create.template), [f, p] = m(""), [h, v] = m(null), [y, b] = m(null), [x, S] = m(null), [C, w] = m(null), [T, E] = m(null), [D, O] = m(!1), [k, A] = m(null), [j, M] = m(void 0), P = da(e, i), F = ao();
	l(() => {
		if (!i) return;
		let t = !1;
		return e.settings().then((e) => {
			t || (v(e.repo), E(null));
		}).catch((e) => {
			t || E(e ?? /* @__PURE__ */ Error("unknown"));
		}), () => {
			t = !0;
		};
	}, [e, i]);
	let I = {
		title: s.trim(),
		body: u,
		repo: h || f.trim()
	}, L = (e) => Math.ceil(e / 1024), R = X(I), te = R - ae, z = async (n) => {
		if (n.preventDefault(), D) return;
		w(null);
		let r = s.trim() ? u.trim() ? ds(u, t.create.template) ? "needWords" : I.repo ? on(I.repo) ? null : "needRepoForm" : "needRepo" : "needBody" : "needTitle";
		if (b(r), S(r && us[r]), r || te > 0) return F.refused();
		O(!0);
		try {
			let t = await e.create(I);
			A(t.action), M(void 0), F.sent();
		} catch (e) {
			w(e ?? /* @__PURE__ */ Error("unknown"));
		} finally {
			O(!1);
		}
	}, B = (e) => S((t) => t === e ? null : t), V = () => {
		A(null), M(void 0), c(""), d(t.create.template);
	}, H = T ? /* @__PURE__ */ g(N, {
		"data-testid": "factory-create-unread",
		children: ca(T, t, r)
	}) : null;
	return /* @__PURE__ */ _(ee, {
		"data-testid": "factory-create",
		title: t.create.heading,
		intro: t.create.intro,
		children: [k ? null : /* @__PURE__ */ g(no, {
			status: P,
			words: t,
			onStatus: o
		}), k ? /* @__PURE__ */ _("div", {
			className: "ahk-card",
			ref: F.card,
			tabIndex: -1,
			children: [
				H,
				/* @__PURE__ */ g(lo, {
					client: e,
					action: k,
					words: t,
					base: r,
					shown: i,
					onStatus: o,
					onSettled: M,
					children: j === void 0 ? null : /* @__PURE__ */ _("div", {
						className: "ahk-foot",
						children: [j?.ok && j.request_id ? /* @__PURE__ */ g(n, {
							primary: !0,
							onClick: () => a(j.request_id),
							"data-testid": "factory-create-open",
							children: t.create.openNew
						}) : null, /* @__PURE__ */ g(n, {
							onClick: V,
							"data-testid": "factory-create-another",
							children: t.create.another
						})]
					})
				}),
				/* @__PURE__ */ g(co, {
					status: P,
					words: t,
					where: "create"
				})
			]
		}) : /* @__PURE__ */ _("form", {
			className: "ahk-card",
			ref: F.form,
			onSubmit: (e) => void z(e),
			"data-testid": "factory-create-form",
			children: [
				H,
				/* @__PURE__ */ _("div", {
					className: "ahk-f-group",
					role: "group",
					"aria-labelledby": as,
					children: [
						/* @__PURE__ */ g("h3", {
							id: as,
							children: t.create.groupRequest
						}),
						/* @__PURE__ */ _("label", {
							className: "ahk-field",
							children: [
								t.create.title,
								/* @__PURE__ */ g("input", {
									type: "text",
									value: s,
									onChange: (e) => {
										c(e.target.value), B("title");
									},
									...io(x === "title" && cs),
									"data-testid": "factory-create-title"
								}),
								/* @__PURE__ */ g("span", {
									className: "ahk-note",
									children: t.create.titleHint
								})
							]
						}),
						/* @__PURE__ */ _("label", {
							className: "ahk-field",
							children: [
								t.create.body,
								/* @__PURE__ */ g("textarea", {
									value: u,
									onChange: (e) => {
										d(e.target.value), B("body");
									},
									rows: 14,
									...io(x === "body" && cs, te > 0 && ls),
									"data-testid": "factory-create-body"
								}),
								/* @__PURE__ */ _("span", {
									className: "ahk-note",
									children: [
										t.create.bodyHint,
										" ",
										/* @__PURE__ */ g("span", {
											"data-testid": "factory-create-size",
											children: t.create.size(L(R), L(ae))
										})
									]
								})
							]
						})
					]
				}),
				/* @__PURE__ */ _("div", {
					className: "ahk-f-group",
					role: "group",
					"aria-labelledby": os,
					children: [/* @__PURE__ */ g("h3", {
						id: os,
						children: h ? t.create.repo : /* @__PURE__ */ g("label", {
							htmlFor: ss,
							children: t.create.repo
						})
					}), /* @__PURE__ */ _("div", {
						className: "ahk-field",
						children: [h ? /* @__PURE__ */ g("span", {
							className: "ahk-mono ahk-f-fixed",
							"data-testid": "factory-create-repo",
							children: h
						}) : /* @__PURE__ */ g("input", {
							type: "text",
							id: ss,
							value: f,
							onChange: (e) => {
								p(e.target.value), B("repo");
							},
							...io(x === "repo" && cs),
							"data-testid": "factory-create-repo"
						}), /* @__PURE__ */ g("span", {
							className: "ahk-note",
							children: h ? t.create.repoHint : t.create.repoForm
						})]
					})]
				}),
				/* @__PURE__ */ g(co, {
					status: P,
					words: t,
					where: "create"
				}),
				/* @__PURE__ */ g(ro, {
					testId: "factory-create-dock",
					words: t,
					messages: [
						y ? /* @__PURE__ */ g(N, {
							id: cs,
							"data-testid": "factory-create-missing",
							children: t.create[y]
						}) : null,
						te > 0 ? /* @__PURE__ */ g(N, {
							id: ls,
							"data-testid": "factory-create-too-big",
							children: t.create.tooBig(L(te))
						}) : null,
						C ? /* @__PURE__ */ g(N, {
							"data-testid": "factory-create-error",
							children: ca(C, t, r)
						}) : null
					],
					children: /* @__PURE__ */ g(n, {
						primary: !0,
						type: "submit",
						busy: D,
						"aria-describedby": so(P, "create"),
						"data-testid": "factory-create-send",
						children: D ? t.create.sending : t.create.send
					})
				})
			]
		})]
	});
}
// src/factory/FactoryText.tsx
var tc = {
	plan: [
		"requirements.md",
		"design.md",
		"design.json",
		"plan.md",
		"units.json"
	],
	input: ["title", "body"]
}, nc = (e, t) => !!t && tc[e].every((e) => Object.hasOwn(t, e)) && Object.values(t).every((e) => typeof e == "string"), rc = (e) => (e.match(/\n/g)?.length ?? 0) + +!e.endsWith("\n");
function ic(e, t, n, r, i) {
	let [a, o] = m(null), [s, c] = m(null), l = ua(), u = a?.text, d = r !== null && u?.status === "recorded" && u.hash === r, p = d && nc(n, u.parts);
	la(i && r !== null && !p, async () => {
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
	let h = f(() => p ? Object.entries(u.parts).map(([e, t]) => {
		let { value: n, hidden: r } = lt(t);
		return {
			name: e,
			text: n,
			lines: rc(n),
			hidden: r
		};
	}) : [], [p, u]), g = (e) => ({
		state: e,
		hash: null,
		parts: [],
		hidden: 0,
		thrown: s
	});
	return r === null ? g("none") : p ? {
		state: "recorded",
		hash: r,
		parts: h,
		hidden: h.reduce((e, t) => e + t.hidden, 0),
		thrown: null
	} : s ? g("failed") : d ? g("unreadable") : !u || a.wanted !== r || u.status === "recorded" ? g("reading") : g(nt.includes(u.status) ? u.status : "unreadable");
}
function ac({ of: e, read: t, words: n, base: r }) {
	let { state: i, parts: a, thrown: o } = t, s = `factory-text-${e}`;
	return i === "reading" ? /* @__PURE__ */ g(j, {
		"data-state": i,
		"data-testid": s,
		children: n.text.reading
	}) : i === "recorded" ? /* @__PURE__ */ g("div", {
		"data-state": i,
		"data-testid": s,
		children: a.map(({ name: e, text: t, lines: r, hidden: i }) => {
			let a = Q(n.text.parts, e);
			return /* @__PURE__ */ _("details", {
				className: "ahk-planfile",
				open: !e.endsWith(".json") || i > 0,
				"data-testid": `${s}-${e}`,
				children: [/* @__PURE__ */ _("summary", { children: [
					/* @__PURE__ */ g("strong", { children: a }),
					e.includes(".") && a !== e ? /* @__PURE__ */ _("span", {
						className: "ahk-mono ahk-f-sub",
						children: [" ", e]
					}) : null,
					r > 1 ? /* @__PURE__ */ _("span", {
						className: "ahk-f-sub",
						children: [" ", n.text.lines(r)]
					}) : null,
					i ? /* @__PURE__ */ _("span", {
						className: "ahk-warn",
						children: [" ", n.hidden.count(i)]
					}) : null
				] }), /* @__PURE__ */ g("pre", {
					className: "ahk-pre ahk-f-text",
					role: "region",
					"aria-label": a,
					tabIndex: 0,
					children: t
				})]
			}, e);
		})
	}) : /* @__PURE__ */ g(N, {
		role: "status",
		"data-state": i,
		"data-testid": s,
		children: i === "failed" ? `${ca(o, n, r)} ${n.text.again}` : n.text[e][i]
	});
}
// src/factory/StartApprovals.tsx
var oc = "/apps/detail/agent-harness-kit", sc = [
	"allowed",
	"already",
	"notFound"
];
function cc(e, t) {
	let { status: n, code: r } = w(e, t);
	return {
		came: r === "not_approved" ? "notApproved" : n === 403 ? "forbidden" : n === 404 ? "notFound" : n === 409 && r === "already_resolved" ? "already" : "unknown",
		http: n
	};
}
function lc(e, t, n, r) {
	let [i, a] = m(null), [o, s] = m(null), c = ua(), l = (e) => !!e && w(e, r).code === "not_approved";
	return la(n && e !== null && t.length > 0, async () => {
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
function uc(e, t, n, r, i, a) {
	let o = (t, n, r, i = 0) => ({
		run: e,
		question: t,
		says: n,
		button: r,
		http: i
	});
	return n && !n.came ? o(n.question, null, "sending") : n?.came && (!t || t.instance === n.question.instance) ? sc.includes(n.came) ? o(n.question, n.came, null) : t ? a ? o(t, "cancelPending", null) : o(t, n.came, "allow", n.http) : r ? o(n.question, "vanished", null) : null : t ? a ? o(t, "cancelPending", null) : o(t, n || i ? "replaced" : null, "allow") : null;
}
function dc({ approvals: e, request: t, status: n, words: r, base: i, shown: a, cancelling: o }) {
	let s = r.approval, c = t.state === "done" || t.state === "reported" || t.state === "cancelled" ? [] : t.runs.filter((e) => e.status === "starting"), { read: l, thrown: u, denied: f } = lc(e, c.flatMap((e) => e.ref ? [e.ref.id] : []), a, i), [h, v] = m({}), y = p(/* @__PURE__ */ new Set()), b = p(/* @__PURE__ */ new Map()), x = async (t, n) => {
		let { instance: r } = n;
		if (!e || y.current.has(r)) return;
		y.current.add(r), b.current.has(r) || b.current.set(r, rs());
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
			let { came: t, http: n } = cc(e, i);
			a(t, n);
		} finally {
			y.current.delete(r);
		}
	}, S = (e) => !!e.ref && !!l?.ids.includes(e.ref.id), C = c.flatMap((e) => {
		if (!e.ref) return [];
		let n = is(t, e, l?.questions ?? []);
		return uc(e, n, h[e.ref.id], S(e), !!n && l?.renewed[n.id] === n.instance, o) ?? [];
	}), w = c.filter((e) => !C.some((t) => t.run === e) && ta({
		...t,
		runs: [e]
	}, n)), T = e !== null && !u && w.some((e) => e.ref && !S(e)), E = w.length > 0 && !f && !T, D = (e) => [...e.unit_id ? [e.unit_id] : [], Q(r.stage, e.stage)].join(" · "), O = (e) => `${D(e)} · ${e.role}`, k = (e) => e.map(O).join(r.hidden.and), A = C.filter((e) => e.button === "allow").map((e) => e.run), ee = p(null), M = p(null);
	return d(() => {
		let e = M.current;
		e && !e.element.isConnected && (M.current = null, document.activeElement && document.activeElement !== document.body || ((e.box?.isConnected ? e.box.querySelector("[data-says]") : null) ?? ee.current)?.focus());
	}), /* @__PURE__ */ _("div", {
		ref: ee,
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
			/* @__PURE__ */ g("span", {
				className: "ahk-hidden",
				role: "status",
				"data-testid": "factory-start-ready",
				children: A.length ? s.ready(k(A)) : ""
			}),
			c.length === 0 ? null : f ? /* @__PURE__ */ g("div", {
				className: "ahk-f-wait",
				role: "status",
				"data-testid": "factory-start-denied",
				children: /* @__PURE__ */ g(el, { words: r })
			}) : u ? /* @__PURE__ */ g(N, {
				role: "status",
				"data-testid": "factory-start-unread",
				children: C.length ? s.stale : `${s.unread} ${ca(u, r, i)}`
			}) : T ? /* @__PURE__ */ g(j, {
				role: "status",
				"data-testid": "factory-start-reading",
				children: s.reading
			}) : null,
			C.map((e) => /* @__PURE__ */ g(tl, {
				box: e,
				place: D(e.run),
				target: O(e.run),
				dead: !!n && !n.alive,
				words: r,
				onAllow: () => void x(e.run.ref.id, e.question)
			}, e.run.ref.id)),
			E ? /* @__PURE__ */ _("div", {
				className: "ahk-f-wait",
				role: "status",
				"data-testid": "factory-detail-start",
				children: [/* @__PURE__ */ g("p", { children: s.fallback }), C.length ? /* @__PURE__ */ g("p", {
					"data-testid": "factory-start-others",
					children: s.noButtonFor(k(w))
				}) : null]
			}) : c.length && !C.length && !f && !T ? /* @__PURE__ */ g("p", {
				className: "ahk-note",
				"data-testid": "factory-detail-start",
				children: r.now.startHint
			}) : null
		]
	});
}
function el({ words: e }) {
	return /* @__PURE__ */ _("p", { children: [
		e.approval.notApproved,
		" ",
		/* @__PURE__ */ g("a", {
			className: "ahk-f-link",
			href: oc,
			children: e.approval.appPage
		})
	] });
}
function tl({ box: { run: e, question: t, says: r, http: i, button: a }, place: o, target: s, dead: c, words: l, onAllow: d }) {
	let f = l.approval, p = u(), m = [
		["question", t.text],
		["input", t.input],
		["purpose", t.purpose]
	].filter(([e, t]) => e === "question" || t).map(([e, t]) => ({
		name: e,
		...lt(t)
	})), v = m.reduce((e, t) => e + t.hidden, 0), y = r === "already" || r === "notFound" || r === "forbidden" || r === "notApproved" || r === "unknown";
	return /* @__PURE__ */ _("div", {
		className: "ahk-f-approve",
		role: "group",
		"aria-labelledby": p,
		"data-testid": `factory-start-${e.id}`,
		children: [
			/* @__PURE__ */ g("h3", {
				id: p,
				children: f.heading(o)
			}),
			/* @__PURE__ */ _("dl", {
				className: "ahk-f-facts",
				children: [
					/* @__PURE__ */ g("dt", { children: l.detail.runRole }),
					/* @__PURE__ */ g("dd", {
						className: "ahk-mono",
						children: e.role
					}),
					/* @__PURE__ */ g("dt", { children: l.detail.runStage }),
					/* @__PURE__ */ _("dd", { children: [Q(l.stage, e.stage), e.attempt > 1 ? ` (${l.detail.runAttempt(e.attempt)})` : ""] }),
					e.unit_id ? /* @__PURE__ */ _(h, { children: [/* @__PURE__ */ g("dt", { children: l.detail.eventUnit }), /* @__PURE__ */ g("dd", {
						className: "ahk-mono",
						children: e.unit_id
					})] }) : null
				]
			}),
			v ? /* @__PURE__ */ g("p", {
				className: "ahk-warn",
				"data-testid": `factory-start-hidden-${e.id}`,
				children: l.hidden.count(v)
			}) : null,
			m.map(({ name: t, value: n }) => /* @__PURE__ */ _("div", { children: [/* @__PURE__ */ g("p", {
				className: "ahk-f-ask",
				children: f[t]
			}), /* @__PURE__ */ g("pre", {
				className: "ahk-pre ahk-f-text",
				role: "region",
				"aria-label": `${f[t]}: ${s}`,
				tabIndex: 0,
				"data-testid": `factory-start-${t}-${e.id}`,
				children: /* @__PURE__ */ g("bdi", {
					dir: "ltr",
					children: n
				})
			})] }, t)),
			/* @__PURE__ */ g("p", {
				className: "ahk-note",
				children: f.cut
			}),
			a ? /* @__PURE__ */ g("p", { children: f.final }) : null,
			a && c ? /* @__PURE__ */ g("p", {
				className: "ahk-warn",
				"data-testid": `factory-start-dead-${e.id}`,
				children: f.deadBefore
			}) : null,
			/* @__PURE__ */ g("div", {
				role: "status",
				tabIndex: -1,
				className: "ahk-f-says",
				"data-says": r && !y || void 0,
				"data-testid": `factory-start-says-${e.id}`,
				children: r && !y ? /* @__PURE__ */ g("p", {
					className: "ahk-notice",
					"data-tone": r === "allowed" ? "ok" : void 0,
					children: r === "allowed" && c ? f.allowedDead : f[r]
				}) : null
			}),
			y ? /* @__PURE__ */ g("div", {
				role: "alert",
				tabIndex: -1,
				className: "ahk-notice ahk-f-says",
				"data-tone": "error",
				"data-says": r,
				"data-testid": `factory-start-failed-${e.id}`,
				children: r === "notApproved" ? /* @__PURE__ */ g(el, { words: l }) : /* @__PURE__ */ _("p", { children: [f[r], r === "unknown" && i ? f.http(i) : ""] })
			}, r) : null,
			a ? /* @__PURE__ */ g("div", {
				className: "ahk-foot",
				children: /* @__PURE__ */ g(n, {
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
var nl = 2, rl = ({ units: e, plan_units: t }) => e?.length ? e.map((e) => e.spec) : t ?? [], il = {
	review_not_ready_twice: ["review"],
	plan_not_ready_twice: ["plan_check_product", "plan_check_architecture"],
	plan_has_no_units: ["split"],
	verify_failed_repeatedly: ["verify", "security"]
};
function al({ attention: e, runs: t }) {
	return (e && Object.hasOwn(il, e.reason) ? il[e.reason] : []).flatMap((n) => t.filter((t) => t.stage === n && t.unit_id === e.unit_id && t.outputs?.length).at(-1)?.outputs ?? []);
}
var ol = (e) => /^[\w@%+=:,./-]+$/.test(e) ? e : `'${e.replaceAll("'", "'\\''")}'`;
function sl({ client: e, approvals: t = null, words: r, base: i, id: a, shown: s, onBack: c, onStatus: u }) {
	let [d, f] = m(null), [v, y] = m(null), [b, x] = m(0), [S, C] = m(null), [w, T] = m(!1), [E, D] = m(null), [O, k] = m(null), A = p(null), ee = p(null), [P, F] = m(!1), I = ua(), L = async () => {
		let t = I();
		try {
			let [n, r] = await Promise.all([e.detail(a), e.actions().catch(() => null)]);
			if (!t() || n.request.id !== a) return;
			let i = {
				...ia(n),
				hidden: lt(rl(n.request)).hidden
			};
			i.outcomes ??= [];
			let { state: o, plan_hash: s } = i.request;
			o === "awaiting_approval" && (ee.current && ee.current !== s && F(!0), ee.current = s);
			let c = r?.pending.find((e) => e.request_id === a);
			c && C((e) => !e || e.outcome !== void 0 && e.action.id !== c.id ? { action: c } : e), r?.pending.some((e) => e.request_id === a && e.kind === A.current) && k(null), f(i), y(null), x(0);
		} catch (e) {
			if (!t()) return;
			y(e ?? /* @__PURE__ */ Error("unknown")), x((e) => e + 1);
		}
	};
	la(s, L, [e, a]);
	let R = d?.request.state === "awaiting_approval", te = to(e, s && (R || !!d?.request.edited_after_approval)), z = da(e, s), [B, V] = m({
		plan: !1,
		input: !1
	}), H = ic(e, a, "plan", d?.request.plan_hash ?? null, s && (R || B.plan)), U = ic(e, a, "input", (d?.request.frozen ?? d?.request.input)?.hash ?? null, s && (R || B.input)), G = p(null), K = p(null), q = p(null);
	l(() => {
		w ? K.current?.focus() : q.current?.focus();
	}, [w]);
	let ne = async (e, t) => {
		D(e), A.current = e, k(null), T(!1), F(!1);
		try {
			C({ action: (await t()).action });
		} catch (e) {
			k(e ?? /* @__PURE__ */ Error("unknown"));
		} finally {
			D(null);
		}
	}, re = async (e) => {
		await L(), C((t) => t && {
			...t,
			outcome: e
		});
	};
	if (v && !d) return /* @__PURE__ */ _("div", {
		className: "ahk-card",
		"data-testid": "factory-detail",
		children: [/* @__PURE__ */ g("div", {
			className: "ahk-f-head",
			children: /* @__PURE__ */ g(n, {
				onClick: c,
				"data-testid": "factory-detail-back",
				children: r.back
			})
		}), /* @__PURE__ */ g(N, {
			"data-testid": "factory-detail-error",
			children: ca(v, r, i)
		})]
	});
	if (!d) return /* @__PURE__ */ g("div", {
		className: "ahk-card",
		"data-testid": "factory-detail",
		children: /* @__PURE__ */ g(j, { children: r.detail.loading })
	});
	let { request: J, cost: ie, current: Y, outcomes: ae } = d, X = J.attention, Z = X && Object.hasOwn(r.attention, X.reason) ? r.attention[X.reason] : r.attentionUnknown, oe = J.units.find((e) => e.spec.id === X?.unit_id)?.pr, se = !S || S.outcome !== void 0, le = S?.outcome?.code === "plan_files_changed", ue = le && R && S.action.data.plan_hash === J.plan_hash, de = E === "cancel" || S?.action.kind === "cancel" && S.outcome?.ok !== !1, et = d.folder_path || J.folder, tt = (e) => `${e.startsWith("record/") ? et.slice(0, -J.folder.length - 1) : et}/${e}`, nt = d.folder_path ? al(J) : [], rt = rl(J), it = J.frozen ?? J.input, at = [
		[r.hidden.table, d.hidden],
		[r.text.plan.heading, H.hidden],
		[r.text.input.heading, U.hidden]
	].filter(([, e]) => e > 0), ot = at.reduce((e, [, t]) => e + t, 0), st = (e) => [
		[r.detail.counts.ci_red, e.ci_red_count],
		[r.detail.counts.not_ready, e.not_ready_count],
		[r.detail.counts.verify_failed, e.verify_failed_count],
		[r.detail.counts.merge_failed, e.merge_failed_count],
		[r.detail.counts.stage_failures, e.stage_failures]
	].filter(([, e]) => e > 0), ct = Date.parse(d.now) / 1e3, ut = (e, t) => (t ?? ct) - e, dt = J.state === "needs_attention" ? J.attention?.since ?? J.state_since : J.state_since, tn = (e) => e.state === "failed" ? e.finished_at ?? e.state_since : e.state_since, nn = (e, t) => typeof t == "number" && Number.isFinite(ct) ? r.detail.inState(e, r.time.duration(Math.max(0, ct - t))) : "", rn = J.units.filter((e) => e.state === "merged");
	return /* @__PURE__ */ _("div", {
		className: "ahk-f-stack",
		"data-testid": "factory-detail",
		children: [
			/* @__PURE__ */ _("div", {
				className: "ahk-card",
				children: [
					se ? /* @__PURE__ */ g(no, {
						status: z,
						words: r,
						onStatus: u
					}) : null,
					/* @__PURE__ */ _("div", {
						className: "ahk-f-head ahk-f-headline",
						children: [
							/* @__PURE__ */ g(n, {
								onClick: c,
								"data-testid": "factory-detail-back",
								children: r.back
							}),
							/* @__PURE__ */ _("div", {
								className: "ahk-grow",
								children: [/* @__PURE__ */ g("h2", {
									className: "ahk-f-title",
									title: J.title,
									"data-testid": "factory-detail-title",
									children: J.title
								}), /* @__PURE__ */ _("p", {
									className: "ahk-f-sub",
									"data-testid": "factory-detail-source",
									children: [
										J.source.kind === "issue" && J.source.issue_number !== null ? /* @__PURE__ */ _(ai, {
											href: J.source.url,
											words: r,
											children: [
												J.source.repo,
												" ",
												r.list.issue(J.source.issue_number)
											]
										}) : /* @__PURE__ */ _(h, { children: [
											r.list.page,
											" · ",
											J.source.repo
										] }),
										" ",
										"· ",
										/* @__PURE__ */ g("span", {
											className: "ahk-mono",
											children: J.id
										})
									]
								})]
							}),
							/* @__PURE__ */ g(sr, {
								name: J.state,
								table: r.requestState,
								tone: ar(J.state),
								testId: "factory-detail-state"
							})
						]
					}),
					/* @__PURE__ */ g(ur, {
						request: J,
						words: r,
						size: "large",
						showNames: !0,
						testId: "factory-detail-steps"
					}),
					J.state === "done" ? /* @__PURE__ */ _("p", {
						"data-testid": "factory-detail-summary",
						children: [
							rn.length ? r.detail.donePulls(rn.length) : "",
							ti(ie, i) === i.spend.noAmount ? "" : ` ${r.detail.doneCost(ti(ie, i))}`,
							typeof J.state_since == "number" ? ` ${r.detail.doneTook(r.time.duration(Math.max(0, J.state_since - J.created_at)))}` : "",
							rn.map(({ spec: e, pr: t }) => t ? /* @__PURE__ */ _(o, { children: [" · ", /* @__PURE__ */ g(ai, {
								href: t.url,
								words: r,
								testId: `factory-summary-pr-${e.id}`,
								children: r.list.pr(t.number)
							})] }, e.id) : null)
						]
					}) : /* @__PURE__ */ _("div", {
						className: "ahk-f-nowline",
						children: [J.state === "cancelled" ? null : /* @__PURE__ */ _("p", {
							className: "ahk-muted",
							"data-testid": "factory-detail-now",
							children: [
								r.list.now,
								": ",
								aa(J, Y, r, d.now, z)
							]
						}), nn("", dt) ? /* @__PURE__ */ g("p", {
							className: "ahk-muted",
							"data-testid": "factory-detail-since",
							children: nn(Q(r.requestState, J.state), dt)
						}) : null]
					}),
					/* @__PURE__ */ g(dc, {
						approvals: t,
						request: J,
						status: z,
						words: r,
						base: i,
						shown: s,
						cancelling: de
					}),
					X ? /* @__PURE__ */ _("div", {
						className: "ahk-f-attention",
						role: "alert",
						"data-testid": "factory-detail-attention",
						"data-reason": X.reason,
						children: [
							/* @__PURE__ */ _("h3", { children: [
								r.detail.attentionHeading,
								": ",
								Z.what
							] }),
							Z === r.attentionUnknown ? /* @__PURE__ */ g("p", {
								className: "ahk-mono",
								children: X.reason
							}) : null,
							/* @__PURE__ */ _("p", {
								className: "ahk-f-sub",
								children: [
									r.detail.attentionSince(ri(X.since, i)),
									X.unit_id ? ` · ${r.detail.attentionUnit(X.unit_id)}` : "",
									" · ",
									r.detail.attentionResumeTo(Q(r.requestState, X.resume_to))
								]
							}),
							/* @__PURE__ */ _("p", {
								"data-testid": "factory-detail-before",
								children: [
									/* @__PURE__ */ _("strong", { children: [r.detail.attentionBefore, ":"] }),
									" ",
									J.source.kind === "page" && Z.beforeFromPage || Z.before
								]
							}),
							Z.readme ? /* @__PURE__ */ g("p", { children: /* @__PURE__ */ g(ai, {
								href: en,
								words: r,
								testId: "factory-detail-readme",
								children: Z.readme
							}) }) : null,
							oe ? /* @__PURE__ */ _("p", { children: [
								/* @__PURE__ */ _("strong", { children: [r.detail.attentionPr, ":"] }),
								" ",
								/* @__PURE__ */ g(ai, {
									href: oe.url,
									words: r,
									testId: "factory-detail-attention-pr",
									children: r.list.pr(oe.number)
								})
							] }) : null,
							nt.length ? /* @__PURE__ */ _("div", {
								"data-testid": "factory-detail-files",
								children: [/* @__PURE__ */ _("strong", { children: [r.detail.attentionFiles, ":"] }), nt.map((e) => /* @__PURE__ */ g("div", {
									className: "ahk-mono",
									children: ol(tt(e))
								}, e))]
							}) : null,
							se ? /* @__PURE__ */ _("div", {
								className: "ahk-foot",
								children: [X.actions.includes("resume") ? /* @__PURE__ */ g(n, {
									primary: !0,
									busy: E === "resume",
									onClick: () => void ne("resume", () => e.resume(a)),
									"data-testid": "factory-detail-resume",
									children: E === "resume" ? r.detail.working : r.detail.resume
								}) : null, X.actions.includes("cancel") ? sn() : null]
							}) : null,
							sa(X) ? /* @__PURE__ */ _("p", {
								"data-testid": "factory-detail-why",
								children: [
									/* @__PURE__ */ _("strong", { children: [r.detail.attentionDetail, ":"] }),
									" ",
									/* @__PURE__ */ g(oa, {
										text: X.detail,
										words: r,
										base: i
									})
								]
							}) : null
						]
					}) : null,
					R ? /* @__PURE__ */ _(h, { children: [
						/* @__PURE__ */ _("div", {
							className: "ahk-f-head ahk-f-planhead",
							children: [/* @__PURE__ */ g("h2", {
								className: "ahk-grow",
								"data-testid": "factory-detail-plan-heading",
								children: r.detail.plan
							}), /* @__PURE__ */ g(n, {
								onClick: () => G.current?.focus(),
								"data-testid": "factory-detail-to-approval",
								children: r.detail.toApproval
							})]
						}),
						on(),
						/* @__PURE__ */ g("h3", { children: r.text.plan.heading }),
						/* @__PURE__ */ g(ac, {
							of: "plan",
							read: H,
							words: r,
							base: i
						}),
						it ? an("input", U) : null,
						/* @__PURE__ */ _("div", {
							ref: G,
							tabIndex: -1,
							className: "ahk-f-approve",
							role: "region",
							"aria-label": r.requestState.awaiting_approval,
							"data-testid": "factory-detail-approve-box",
							children: [
								/* @__PURE__ */ g("h3", { children: r.requestState.awaiting_approval }),
								P && S?.outcome?.code !== "plan_changed" ? /* @__PURE__ */ g("p", {
									className: "ahk-warn",
									role: "alert",
									"data-testid": "factory-detail-plan-changed",
									children: r.detail.planChanged
								}) : null,
								/* @__PURE__ */ g("p", { children: r.detail.approveNote(rt.length) }),
								ot > 0 ? /* @__PURE__ */ g("p", {
									className: "ahk-warn",
									role: "alert",
									"data-testid": "factory-detail-hidden",
									children: r.hidden.found(ot, at.map(([e, t]) => `${e} ${t}`).join(r.hidden.and))
								}) : null,
								it && U.state !== "recorded" && U.state !== "reading" ? /* @__PURE__ */ g("p", {
									className: "ahk-warn",
									"data-testid": "factory-detail-input-unread",
									children: r.hidden.inputUnread
								}) : null,
								te === void 0 ? null : /* @__PURE__ */ g("p", { children: te === null ? r.detail.approveCeilingUnread : r.detail.approveCeiling(W(te.cost_ceiling_usd, i)) }),
								/* @__PURE__ */ g(co, {
									status: z,
									words: r,
									where: "approve"
								}),
								b >= nl ? /* @__PURE__ */ g("p", {
									className: "ahk-warn",
									"data-testid": "factory-detail-plan-unread",
									children: r.detail.planUnread
								}) : H.hash === null ? /* @__PURE__ */ g("p", {
									className: "ahk-warn",
									"data-testid": "factory-detail-text-first",
									children: r.detail.textFirst
								}) : null,
								se ? /* @__PURE__ */ _("div", {
									className: "ahk-foot",
									children: [H.hash !== null && b < nl && !ue ? /* @__PURE__ */ g(n, {
										primary: !0,
										busy: E === "approve",
										onClick: () => void ne("approve", () => e.approve(a, H.hash)),
										"aria-describedby": so(z, "approve"),
										"data-testid": "factory-detail-approve",
										children: E === "approve" ? r.detail.approving : r.detail.approvePlan
									}, H.hash) : null, sn()]
								}) : null
							]
						})
					] }) : null,
					J.edited_after_approval ? /* @__PURE__ */ g("p", {
						className: "ahk-notice",
						"data-tone": "error",
						role: "status",
						"data-testid": "factory-detail-edited",
						children: r.detail.editedAfterApproval(te?.labels?.trigger || null)
					}) : null,
					!X && !R && J.state !== "done" && J.state !== "cancelled" && se ? /* @__PURE__ */ g("div", {
						className: "ahk-foot",
						children: sn()
					}) : null,
					w ? /* @__PURE__ */ _("div", {
						ref: K,
						tabIndex: -1,
						className: "ahk-notice",
						"data-tone": "error",
						role: "alertdialog",
						"aria-label": r.detail.cancel,
						"data-testid": "factory-detail-cancel-ask",
						children: [/* @__PURE__ */ g("p", { children: r.detail.cancelConfirm }), /* @__PURE__ */ _("div", {
							className: "ahk-foot",
							children: [/* @__PURE__ */ g(n, {
								danger: !0,
								busy: E === "cancel",
								onClick: () => void ne("cancel", () => e.cancel(a)),
								"data-testid": "factory-detail-cancel-yes",
								children: r.detail.cancelYes
							}), /* @__PURE__ */ g(n, {
								onClick: () => T(!1),
								"data-testid": "factory-detail-cancel-no",
								children: r.detail.cancelNo
							})]
						})]
					}) : null,
					O ? /* @__PURE__ */ g(N, {
						"data-testid": "factory-detail-press-error",
						children: ca(O, r, i)
					}) : null,
					S && (!le || ue) ? /* @__PURE__ */ g(lo, {
						client: e,
						action: S.action,
						words: r,
						base: i,
						shown: s,
						onStatus: u,
						onSettled: (e) => void re(e)
					}, S.action.id) : null,
					v ? /* @__PURE__ */ g(N, {
						"data-testid": "factory-detail-error",
						children: ca(v, r, i)
					}) : null
				]
			}),
			/* @__PURE__ */ _("div", {
				className: "ahk-card",
				children: [/* @__PURE__ */ g("h2", { children: r.detail.units }), J.units.length ? J.units.map((e) => {
					var t;
					return /* @__PURE__ */ _("div", {
						className: "ahk-kitrow ahk-f-unitrow",
						"data-testid": `factory-unit-${e.spec.id}`,
						children: [
							/* @__PURE__ */ g("span", {
								className: "ahk-mono",
								children: e.spec.id
							}),
							/* @__PURE__ */ _("div", { children: [
								/* @__PURE__ */ _("div", {
									className: "ahk-f-head",
									style: { marginBottom: 6 },
									children: [/* @__PURE__ */ g("strong", { children: e.spec.title }), /* @__PURE__ */ g(sr, {
										name: e.state,
										table: r.unitState,
										tone: (t = e.state, ce.includes(t) ? t === "failed" ? "warn" : t === "merged" ? "ok" : t === "queued" ? "muted" : "plain" : "unknown"),
										testId: `factory-unit-state-${e.spec.id}`
									})]
								}),
								/* @__PURE__ */ g(ei, {
									unit: e,
									request: J,
									words: r,
									size: "large",
									showNames: !0,
									testId: `factory-unit-steps-${e.spec.id}`
								}),
								/* @__PURE__ */ _("p", {
									className: "ahk-f-sub",
									"data-testid": `factory-unit-pr-${e.spec.id}`,
									children: [
										e.pr ? /* @__PURE__ */ _(h, { children: [
											/* @__PURE__ */ g(ai, {
												href: e.pr.url,
												words: r,
												testId: `factory-unit-pr-link-${e.spec.id}`,
												children: r.list.pr(e.pr.number)
											}),
											e.pr.draft ? ` · ${r.detail.draft}` : "",
											e.pr.merged_sha ? ` · ${r.detail.mergedAs(ii(e.pr.merged_sha))}` : ` · ${ii(e.pr.head)}`
										] }) : r.detail.unitNoPr,
										" · ",
										r.detail.branch,
										" ",
										/* @__PURE__ */ g("span", {
											className: "ahk-mono",
											children: e.branch
										})
									]
								}),
								st(e).length ? /* @__PURE__ */ g("p", {
									className: "ahk-warn",
									"data-testid": `factory-unit-counts-${e.spec.id}`,
									children: st(e).map(([e, t]) => `${e} ${t}`).join(" · ")
								}) : null
							] }),
							/* @__PURE__ */ _("span", {
								className: "ahk-f-sub ahk-nowrap ahk-f-since",
								"data-testid": `factory-unit-since-${e.spec.id}`,
								children: [e.started_at ? ri(e.started_at, i) : r.time.notYet, nn("", tn(e)) ? /* @__PURE__ */ _(h, { children: [/* @__PURE__ */ g("br", {}), nn(Q(r.unitState, e.state), tn(e))] }) : null]
							})
						]
					}, e.spec.id);
				}) : /* @__PURE__ */ g(M, {
					small: !0,
					"data-testid": "factory-detail-units-none",
					children: r.detail.unitsNone
				})]
			}),
			R ? null : /* @__PURE__ */ _("div", {
				className: "ahk-card",
				children: [
					/* @__PURE__ */ g("h2", { children: r.detail.plan }),
					on(),
					J.plan_hash ? an("plan", H) : null
				]
			}),
			/* @__PURE__ */ _("div", {
				className: "ahk-f-two",
				children: [/* @__PURE__ */ _("div", {
					className: "ahk-card",
					children: [
						/* @__PURE__ */ g("h2", { children: r.cost.heading }),
						/* @__PURE__ */ g("p", {
							className: "ahk-f-big",
							"data-testid": "factory-detail-cost",
							children: ti(ie, i)
						}),
						/* @__PURE__ */ g("p", {
							className: "ahk-note",
							children: [r.cost.turns(ie.turns), r.cost.runs(ie.runs_counted)].join(" · ")
						}),
						ni(J, ie, r).map((e) => /* @__PURE__ */ g("p", {
							className: "ahk-note",
							"data-testid": "factory-detail-cost-note",
							children: e
						}, e)),
						ie.estimated > 0 ? /* @__PURE__ */ g("p", {
							className: "ahk-note",
							children: i.spend.estimatedNote(W(ie.estimated, i))
						}) : null,
						/* @__PURE__ */ g("p", {
							className: "ahk-note",
							children: r.cost.ceilingNote
						})
					]
				}), /* @__PURE__ */ _("div", {
					className: "ahk-card",
					children: [
						/* @__PURE__ */ g("h2", { children: r.detail.approval }),
						J.approval ? /* @__PURE__ */ g("p", {
							"data-testid": "factory-detail-approval",
							children: r.detail.approvedBy(J.approval.by, Q(r.via, J.approval.via), ri(J.approval.at, i))
						}) : /* @__PURE__ */ g(M, {
							small: !0,
							"data-testid": "factory-detail-approval",
							children: r.detail.approvalNone
						}),
						/* @__PURE__ */ g("h3", { children: J.frozen ? r.detail.frozen : r.detail.input }),
						it ? /* @__PURE__ */ _("dl", {
							className: "ahk-f-facts",
							"data-testid": "factory-detail-input",
							children: [
								/* @__PURE__ */ g("dt", { children: r.detail.folder }),
								/* @__PURE__ */ g("dd", {
									className: "ahk-mono",
									children: tt(it.body_path)
								}),
								/* @__PURE__ */ g("dt", { children: r.detail.hash }),
								/* @__PURE__ */ g("dd", {
									className: "ahk-mono",
									title: it.hash,
									children: ii(it.hash)
								}),
								/* @__PURE__ */ g("dt", { children: r.detail.input }),
								/* @__PURE__ */ g("dd", { children: r.detail.inputTaken(ri(it.taken_at, i)) })
							]
						}) : /* @__PURE__ */ g(M, {
							small: !0,
							"data-testid": "factory-detail-input",
							children: r.detail.inputNone
						}),
						it && !R ? an("input", U) : null
					]
				})]
			}),
			/* @__PURE__ */ g("div", {
				className: "ahk-card",
				children: /* @__PURE__ */ _("details", {
					open: !0,
					className: "ahk-f-history",
					"data-testid": "factory-detail-history",
					children: [
						/* @__PURE__ */ g("summary", { children: r.detail.history }),
						/* @__PURE__ */ g("h2", { children: r.detail.runs }),
						/* @__PURE__ */ _("p", {
							className: "ahk-note",
							"data-testid": "factory-detail-runs-folder",
							children: [
								r.detail.folder,
								": ",
								/* @__PURE__ */ g("span", {
									className: "ahk-mono",
									children: et
								})
							]
						}),
						J.runs.length ? /* @__PURE__ */ g("div", {
							className: "ahk-scroll",
							role: "region",
							"aria-label": r.detail.runs,
							tabIndex: 0,
							children: /* @__PURE__ */ _("table", {
								className: "ahk-table",
								"data-testid": "factory-detail-runs",
								children: [/* @__PURE__ */ g("thead", { children: /* @__PURE__ */ _("tr", { children: [
									/* @__PURE__ */ g("th", {
										scope: "col",
										children: r.detail.eventUnit
									}),
									/* @__PURE__ */ g("th", {
										scope: "col",
										children: r.detail.runStage
									}),
									/* @__PURE__ */ g("th", {
										scope: "col",
										children: r.detail.runRole
									}),
									/* @__PURE__ */ g("th", {
										scope: "col",
										children: r.detail.runModel
									}),
									/* @__PURE__ */ g("th", {
										scope: "col",
										children: r.detail.runEffort
									}),
									/* @__PURE__ */ g("th", {
										scope: "col",
										children: r.detail.runStatus
									}),
									/* @__PURE__ */ g("th", {
										scope: "col",
										children: r.detail.runStarted
									}),
									/* @__PURE__ */ g("th", {
										scope: "col",
										className: "ahk-num",
										children: r.detail.runTook
									}),
									/* @__PURE__ */ g("th", {
										scope: "col",
										children: r.detail.runOutputs
									}),
									/* @__PURE__ */ g("th", {
										scope: "col",
										children: r.detail.runNote
									})
								] }) }), /* @__PURE__ */ g("tbody", { children: J.runs.map((e) => /* @__PURE__ */ _("tr", {
									"data-testid": `factory-run-${e.id}`,
									children: [
										/* @__PURE__ */ g("td", {
											className: "ahk-mono",
											children: e.unit_id ?? r.now.nothing
										}),
										/* @__PURE__ */ _("td", {
											className: "ahk-nowrap",
											children: [Q(r.stage, e.stage), e.attempt > 1 ? /* @__PURE__ */ _("span", {
												className: "ahk-note",
												children: [
													" (",
													r.detail.runAttempt(e.attempt),
													")"
												]
											}) : null]
										}),
										/* @__PURE__ */ g("td", {
											className: "ahk-mono ahk-f-cell-name",
											children: e.role
										}),
										/* @__PURE__ */ g("td", {
											className: "ahk-mono ahk-f-cell-name",
											children: e.model
										}),
										/* @__PURE__ */ g("td", {
											className: "ahk-mono ahk-f-cell-name",
											children: e.effort || r.now.nothing
										}),
										/* @__PURE__ */ g("td", {
											className: "ahk-nowrap",
											children: /* @__PURE__ */ g(sr, {
												name: e.status,
												table: r.runStatus,
												tone: si(e) ? "aim" : e.status === "finished" ? "ok" : [
													"failed",
													"timed_out",
													"blocked_on_approval",
													"lost"
												].includes(e.status) ? "warn" : "unknown"
											})
										}),
										/* @__PURE__ */ g("td", {
											className: "ahk-nowrap",
											children: ri(e.started_at, i)
										}),
										/* @__PURE__ */ g("td", {
											className: "ahk-num",
											children: e.ended_at === null && si(e) ? e.status === "starting" ? r.time.notYet : r.time.soFar(r.time.duration(Math.max(0, ut(e.started_at, null)))) : r.time.duration(Math.max(0, ut(e.started_at, e.ended_at)))
										}),
										/* @__PURE__ */ g("td", {
											className: "ahk-mono ahk-f-cell-files",
											children: /* @__PURE__ */ g(oi, {
												texts: e.outputs,
												by: ", "
											})
										}),
										/* @__PURE__ */ g("td", {
											className: "ahk-f-cell-text",
											children: e.note && e.note !== "ended with its outputs in form" ? /* @__PURE__ */ g(oa, {
												text: e.note,
												words: r
											}) : null
										})
									]
								}, e.id)) })]
							})
						}) : /* @__PURE__ */ g(M, {
							small: !0,
							"data-testid": "factory-detail-runs",
							children: r.detail.runsNone
						}),
						/* @__PURE__ */ _("div", {
							className: "ahk-f-two",
							children: [/* @__PURE__ */ _("div", { children: [/* @__PURE__ */ g("h2", { children: r.detail.events }), J.events.length ? /* @__PURE__ */ g("ol", {
								className: "ahk-f-timeline",
								"data-testid": "factory-detail-events",
								children: [...J.events].reverse().map((e, t) => /* @__PURE__ */ _("li", {
									"data-tone": ui(e.kind),
									children: [
										/* @__PURE__ */ g("span", {
											className: "ahk-f-sub",
											children: ri(e.at, i)
										}),
										" · ",
										/* @__PURE__ */ g("strong", { children: Q(r.eventKind, e.kind) }),
										" · ",
										di(e.who, r),
										e.unit_id ? /* @__PURE__ */ _(h, { children: [
											" ",
											"· ",
											/* @__PURE__ */ g("span", {
												className: "ahk-mono",
												children: e.unit_id
											})
										] }) : null
									]
								}, `${e.at}-${e.kind}-${t}`))
							}) : /* @__PURE__ */ g(M, {
								small: !0,
								"data-testid": "factory-detail-events",
								children: r.detail.eventsNone
							})] }), /* @__PURE__ */ _("div", { children: [/* @__PURE__ */ g("h2", { children: r.detail.outcomes }), ae.length ? /* @__PURE__ */ g("ul", {
								className: "ahk-f-timeline",
								"data-testid": "factory-detail-outcomes",
								children: ae.map((e) => /* @__PURE__ */ _("li", {
									"data-tone": e.ok ? "ok" : "warn",
									children: [
										/* @__PURE__ */ g("span", {
											className: "ahk-f-sub",
											children: ri(e.at, i)
										}),
										" · ",
										Q(r.outcomes, e.code),
										" ",
										/* @__PURE__ */ g("span", {
											className: "ahk-mono",
											children: e.action_id
										})
									]
								}, e.action_id))
							}) : /* @__PURE__ */ g(M, {
								small: !0,
								"data-testid": "factory-detail-outcomes",
								children: r.detail.outcomesNone
							})] })]
						})
					]
				})
			})
		]
	});
	function an(e, t) {
		return /* @__PURE__ */ _("details", {
			className: "ahk-f-whole",
			open: t.hidden > 0 || void 0,
			onToggle: ({ currentTarget: { open: t } }) => V((n) => ({
				...n,
				[e]: t
			})),
			"data-testid": `factory-detail-whole-${e}`,
			children: [/* @__PURE__ */ _("summary", { children: [r.text[e].heading, t.hidden ? /* @__PURE__ */ _("span", {
				className: "ahk-warn",
				children: [" ", r.hidden.count(t.hidden)]
			}) : null] }), /* @__PURE__ */ g(ac, {
				of: e,
				read: t,
				words: r,
				base: i
			})]
		});
	}
	function on() {
		return rt.length ? /* @__PURE__ */ _(h, { children: [/* @__PURE__ */ _("p", {
			className: "ahk-note",
			children: [
				r.detail.folder,
				": ",
				/* @__PURE__ */ g("span", {
					className: "ahk-mono",
					children: et
				})
			]
		}), /* @__PURE__ */ g("div", {
			className: "ahk-scroll",
			role: "region",
			"aria-label": r.detail.plan,
			tabIndex: 0,
			children: /* @__PURE__ */ _("table", {
				className: "ahk-table ahk-f-plan",
				"data-testid": "factory-detail-plan",
				children: [/* @__PURE__ */ g("thead", { children: /* @__PURE__ */ _("tr", { children: [
					/* @__PURE__ */ g("th", {
						scope: "col",
						children: r.detail.planId
					}),
					/* @__PURE__ */ g("th", {
						scope: "col",
						children: r.detail.planTitle
					}),
					/* @__PURE__ */ g("th", {
						scope: "col",
						children: r.detail.planKind
					}),
					/* @__PURE__ */ g("th", {
						scope: "col",
						children: r.detail.planDependsOn
					}),
					/* @__PURE__ */ g("th", {
						scope: "col",
						children: r.detail.planFiles
					}),
					/* @__PURE__ */ g("th", {
						scope: "col",
						children: r.detail.planDoneWhen
					})
				] }) }), /* @__PURE__ */ g("tbody", { children: rt.map((e) => /* @__PURE__ */ _("tr", {
					"data-testid": `factory-plan-${e.id}`,
					children: [
						/* @__PURE__ */ g("td", {
							className: "ahk-mono",
							"data-label": r.detail.planId,
							children: e.id
						}),
						/* @__PURE__ */ g("td", {
							className: "ahk-f-cell-text",
							"data-label": r.detail.planTitle,
							children: e.title
						}),
						/* @__PURE__ */ g("td", {
							className: "ahk-nowrap",
							"data-label": r.detail.planKind,
							children: Q(r.unitKind, e.kind)
						}),
						/* @__PURE__ */ g("td", {
							className: "ahk-mono",
							"data-label": r.detail.planDependsOn,
							children: e.depends_on.length ? /* @__PURE__ */ g(oi, {
								texts: e.depends_on,
								by: ", "
							}) : r.now.nothing
						}),
						/* @__PURE__ */ g("td", {
							className: "ahk-mono ahk-f-cell-files",
							"data-label": r.detail.planFiles,
							children: /* @__PURE__ */ g(oi, {
								texts: e.files,
								by: ", "
							})
						}),
						/* @__PURE__ */ g("td", {
							className: "ahk-f-cell-text",
							"data-label": r.detail.planDoneWhen,
							children: /* @__PURE__ */ g(oi, {
								texts: e.done_when,
								by: "; "
							})
						})
					]
				}, e.id)) })]
			})
		})] }) : /* @__PURE__ */ g(M, {
			small: !0,
			"data-testid": "factory-detail-plan",
			children: r.detail.planNone
		});
	}
	function sn() {
		return /* @__PURE__ */ g(n, {
			onClick: (e) => {
				q.current = e.currentTarget, T(!0);
			},
			disabled: w,
			"data-testid": "factory-detail-cancel",
			children: r.detail.cancel
		});
	}
}
// src/factory/FactoryList.tsx
function cl(e, t = null) {
	let n = ({ request: e }) => e.state === "needs_attention" ? 0 : na(e, t) ? 1 : 2;
	return [...e].sort((e, t) => n(e) - n(t) || t.request.updated_at - e.request.updated_at);
}
function ll({ client: e, words: t, base: r, shown: i, onOpen: a, onCreate: o, onStatus: s }) {
	let [c, l] = m(null), [u, d] = m(null), [f, p] = m(""), [v, y] = m(!1), b = ua(), x = async () => {
		let t = b();
		y(!0);
		try {
			let n = await e.requests();
			if (!t()) return;
			l({
				...n,
				requests: (n.requests ?? []).map(ia)
			}), d(null);
		} catch (e) {
			t() && d(e ?? /* @__PURE__ */ Error("unknown"));
		} finally {
			y(!1);
		}
	};
	la(i, x, [e]);
	let S = da(e, i), C = to(e, i && c?.requests.length === 0), w = c ? cl(c.requests, S) : [], T = Array.from(/* @__PURE__ */ new Set([...se, ...w.map((e) => e.request.state)])), E = w.filter(({ request: e }) => na(e, S)).length, D = f ? w.filter((e) => e.request.state === f) : w;
	return /* @__PURE__ */ g(ee, {
		"data-testid": "factory-list",
		title: t.list.heading,
		intro: t.list.intro,
		actions: /* @__PURE__ */ _(h, { children: [
			/* @__PURE__ */ _("label", {
				className: "ahk-note",
				children: [
					t.list.filterState,
					" ",
					/* @__PURE__ */ _("select", {
						className: "ahk-select",
						value: f,
						onChange: (e) => p(e.target.value),
						"data-testid": "factory-filter-state",
						children: [/* @__PURE__ */ g("option", {
							value: "",
							children: t.list.all
						}), T.map((e) => /* @__PURE__ */ g("option", {
							value: e,
							children: Q(t.requestState, e)
						}, e))]
					})
				]
			}),
			/* @__PURE__ */ g(n, {
				onClick: () => void x(),
				busy: v,
				"data-testid": "factory-list-reload",
				children: r.reload
			}),
			/* @__PURE__ */ g(n, {
				primary: !0,
				onClick: o,
				"data-testid": "factory-list-create",
				children: t.list.create
			})
		] }),
		supplement: c ? /* @__PURE__ */ _("p", {
			className: "ahk-note",
			"data-testid": "factory-list-refreshed",
			children: [
				t.list.refreshed(K(c.now, r)),
				" · ",
				t.list.autoRefresh
			]
		}) : null,
		children: /* @__PURE__ */ _("div", {
			className: "ahk-card",
			children: [
				/* @__PURE__ */ g(no, {
					status: S,
					words: t,
					onStatus: s
				}),
				u ? /* @__PURE__ */ g(N, {
					"data-testid": "factory-list-error",
					children: ca(u, t, r)
				}) : null,
				!c && !u ? /* @__PURE__ */ g(j, { children: r.loading }) : null,
				c && w.length === 0 ? /* @__PURE__ */ g(M, {
					"data-testid": "factory-list-empty",
					children: t.list.empty(C?.labels?.trigger || null)
				}) : null,
				c && w.length > 0 && D.length === 0 ? /* @__PURE__ */ g(M, {
					"data-testid": "factory-list-empty",
					children: t.list.emptyFiltered
				}) : null,
				E ? /* @__PURE__ */ g("p", {
					className: "ahk-f-turns",
					"data-testid": "factory-turns",
					children: t.list.turns(E)
				}) : null,
				D.length > 0 ? /* @__PURE__ */ g("div", {
					className: "ahk-scroll",
					role: "region",
					"aria-label": t.list.heading,
					tabIndex: 0,
					children: /* @__PURE__ */ _("table", {
						className: "ahk-table ahk-f-list",
						"data-testid": "factory-table",
						children: [/* @__PURE__ */ g("thead", { children: /* @__PURE__ */ _("tr", { children: [
							/* @__PURE__ */ g("th", {
								scope: "col",
								children: t.list.title
							}),
							/* @__PURE__ */ g("th", {
								scope: "col",
								children: t.list.state
							}),
							/* @__PURE__ */ g("th", {
								scope: "col",
								children: t.list.nowNext
							}),
							/* @__PURE__ */ g("th", {
								scope: "col",
								children: t.list.units
							}),
							/* @__PURE__ */ g("th", {
								scope: "col",
								className: "ahk-num",
								children: t.list.cost
							})
						] }) }), /* @__PURE__ */ g("tbody", { children: D.map(({ request: e, cost: n, current: i }, o) => {
							let s = e.attention, l = s && Object.hasOwn(t.attention, s.reason) ? t.attention[s.reason] : null, u = ta(e, S);
							return /* @__PURE__ */ _("tr", {
								className: "ahk-f-row",
								"data-attention": s ? "true" : void 0,
								"data-approval": e.state === "awaiting_approval" || u ? "true" : void 0,
								"data-testid": `factory-row-${e.id}`,
								children: [
									/* @__PURE__ */ _("td", {
										className: "ahk-f-cell-title",
										children: [/* @__PURE__ */ g("button", {
											type: "button",
											className: "ahk-rowbtn ahk-f-title",
											onClick: () => a(e.id),
											title: e.title,
											"aria-label": t.list.openTitle(e.title),
											"data-testid": `factory-open-${e.id}`,
											children: e.title
										}), /* @__PURE__ */ _("div", {
											className: "ahk-f-sub",
											children: [
												t.list.source,
												":",
												" ",
												/* @__PURE__ */ g("span", {
													"data-testid": `factory-source-${e.id}`,
													children: e.source.kind === "issue" && e.source.issue_number !== null ? /* @__PURE__ */ g(ai, {
														href: e.source.url,
														words: t,
														children: t.list.issue(e.source.issue_number)
													}) : t.list.page
												})
											]
										})]
									}),
									/* @__PURE__ */ _("td", {
										className: "ahk-nowrap",
										children: [
											/* @__PURE__ */ g(sr, {
												name: e.state,
												table: t.requestState,
												tone: ar(e.state),
												testId: `factory-state-${e.id}`
											}),
											na(e, S) ? /* @__PURE__ */ g("div", {
												style: { marginTop: 6 },
												children: /* @__PURE__ */ g("span", {
													className: "ahk-f-turn",
													"data-testid": `factory-turn-${e.id}`,
													children: t.list.yourTurn
												})
											}) : null,
											/* @__PURE__ */ g("div", {
												style: { marginTop: 6 },
												children: /* @__PURE__ */ g(ur, {
													request: e,
													words: t,
													testId: `factory-steps-${e.id}`
												})
											})
										]
									}),
									/* @__PURE__ */ _("td", {
										className: "ahk-f-cell-now",
										children: [/* @__PURE__ */ _("div", {
											"data-testid": `factory-now-${e.id}`,
											children: [aa(e, i, t, c?.now ?? "", S), u ? /* @__PURE__ */ g("div", {
												className: "ahk-f-ask",
												"data-testid": `factory-ask-${e.id}`,
												children: t.now.askingHint
											}) : null]
										}), s ? /* @__PURE__ */ _("div", {
											className: "ahk-f-why",
											"data-testid": `factory-attention-${e.id}`,
											children: [
												/* @__PURE__ */ g("span", {
													className: "ahk-warn",
													children: l ? l.what : t.attentionUnknown.what
												}),
												l ? null : /* @__PURE__ */ g("div", {
													className: "ahk-mono",
													children: s.reason
												}),
												sa(s) ? /* @__PURE__ */ g("div", {
													className: "ahk-note",
													children: /* @__PURE__ */ g(oa, {
														text: s.detail,
														words: t,
														base: r
													})
												}) : null
											]
										}) : null]
									}),
									/* @__PURE__ */ _("td", {
										"data-testid": `factory-units-${e.id}`,
										children: [e.units.length === 0 ? /* @__PURE__ */ g("span", {
											className: "ahk-f-sub",
											children: e.plan_units.length ? t.list.planned(e.plan_units.length) : t.list.noUnits
										}) : null, e.units.map((n) => /* @__PURE__ */ _("div", {
											className: "ahk-f-unit",
											title: `${n.spec.id}: ${Q(t.unitState, n.state)}`,
											children: [
												/* @__PURE__ */ g("span", {
													className: "ahk-mono",
													children: n.spec.id
												}),
												/* @__PURE__ */ g(ei, {
													unit: n,
													request: e,
													words: t
												}),
												n.pr ? /* @__PURE__ */ g(ai, {
													href: n.pr.url,
													words: t,
													testId: `factory-pr-${e.id}-${n.spec.id}`,
													children: t.list.pr(n.pr.number)
												}) : null,
												/* @__PURE__ */ g("span", {
													className: "ahk-f-sub",
													children: Q(t.unitState, n.state)
												})
											]
										}, n.spec.id))]
									}),
									/* @__PURE__ */ _("td", {
										className: "ahk-num ahk-f-cell-cost",
										"data-testid": `factory-cost-${e.id}`,
										children: [ti(n, r), ni(e, n, t).map((e) => /* @__PURE__ */ g("div", {
											className: "ahk-note",
											children: e
										}, e))]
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
var ul = {
	cost_ceiling_usd: [0, 1e5],
	stage_timeout_seconds: [60, 86400],
	stage_retries: [0, 10],
	start_approval_wait_seconds: [60, 86400],
	start_retries: [0, 10],
	github_writes_per_hour: [1, 1e3],
	max_ci_red: [1, 20],
	max_not_ready: [1, 20],
	max_verify_failed: [1, 20],
	max_merge_failed: [1, 20],
	poll_seconds: [5, 3600],
	max_parallel_runs: [1, 8],
	max_parallel_units: [1, 12],
	qa_stage_timeout_seconds: [60, 86400],
	qa_cost_ceiling_usd: [0, 1e5]
}, dl = Object.keys(ul), eu = ["qa_stage_timeout_seconds", "qa_cost_ceiling_usd"], tu = dl.filter((e) => !eu.includes(e)), nu = ["cost_ceiling_usd", "qa_cost_ceiling_usd"], ru = 64, iu = ["qa_on_pull_requests", "qa_factory_prs"], au = le.filter((e) => Object.values(ir).includes(e)), ou = [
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
], su = [{
	key: "qa_trigger",
	word: "labelQaTrigger"
}, {
	key: "qa_prefix",
	word: "labelQaPrefix"
}], cu = "ahk-f-settings-repo", lu = "ahk-f-settings-labels", uu = "ahk-f-settings-language-note", du = "ahk-f-settings-limits", ed = "ahk-f-settings-qa", td = "ahk-f-settings-models", nd = "ahk-f-settings-efforts", rd = "ahk-f-settings-told", id = {
	language: "ja",
	cost_ceiling_usd: 20,
	stage_timeout_seconds: 1800,
	stage_retries: 2,
	start_approval_wait_seconds: 600,
	start_retries: 3,
	github_writes_per_hour: 120,
	max_ci_red: 3,
	max_not_ready: 2,
	max_verify_failed: 3,
	max_merge_failed: 2,
	poll_seconds: 60,
	max_parallel_runs: 1,
	max_parallel_units: 2,
	qa_on_pull_requests: !0,
	qa_factory_prs: !1,
	qa_tag_pattern: "v*",
	qa_stage_timeout_seconds: 3600,
	qa_cost_ceiling_usd: 10
};
function ad(e) {
	let t = { ...e };
	for (let e of Object.keys(id)) (t[e] === void 0 || t[e] === null) && (t[e] = id[e]);
	return t;
}
function od(e) {
	let t = ad(e);
	return {
		default_branch: t.default_branch,
		merge_method: t.merge_method,
		language: t.language,
		labels: { ...t.labels },
		numbers: Object.fromEntries(dl.map((e) => [e, String(t[e])])),
		qa_on_pull_requests: t.qa_on_pull_requests,
		qa_factory_prs: t.qa_factory_prs,
		qa_tag_pattern: t.qa_tag_pattern,
		role_models: Object.fromEntries(au.map((e) => [e, t.role_models[e] ?? ""])),
		role_efforts: Object.fromEntries(au.map((e) => [e, t.role_efforts[e] ?? ""]))
	};
}
function sd(e, t) {
	let n = Object.fromEntries(Object.entries({
		...e,
		...t
	}).map(([e, t]) => [e, t.trim()]).filter(([, e]) => e));
	return Object.keys(n).length !== Object.keys(e).length || Object.entries(n).some(([t, n]) => e[t] !== n) ? n : null;
}
function cd(e, t) {
	let n = ad(e), r = {};
	t.default_branch.trim() && t.default_branch.trim() !== n.default_branch && (r.default_branch = t.default_branch.trim()), t.merge_method !== n.merge_method && et.includes(t.merge_method) && (r.merge_method = t.merge_method), t.language !== n.language && tt.includes(t.language) && (r.language = t.language);
	let i = { ...n.labels };
	for (let e of Object.keys(t.labels)) i[e] = t.labels[e].trim();
	[...ou, ...su].some(({ key: e }) => i[e] && i[e] !== n.labels[e]) && (r.labels = {
		...n.labels,
		...Object.fromEntries(Object.entries(i).filter(([, e]) => e))
	});
	for (let e of dl) {
		let i = t.numbers[e].trim(), a = Number(i), [o, s] = ul[e], c = nu.includes(e) ? a > o && a <= s : Number.isInteger(a) && a >= o && a <= s;
		if (!i || !c) return {
			body: r,
			bad: e
		};
		a !== n[e] && (r[e] = a);
	}
	for (let e of iu) t[e] !== n[e] && (r[e] = t[e]);
	let a = t.qa_tag_pattern.trim();
	if (a.length > ru) return {
		body: r,
		bad: "qa_tag_pattern"
	};
	a !== n.qa_tag_pattern && (r.qa_tag_pattern = a);
	let o = sd(n.role_models, t.role_models);
	o && (r.role_models = o);
	let s = sd(n.role_efforts, t.role_efforts);
	return s && (r.role_efforts = s), {
		body: r,
		bad: null
	};
}
function ld({ client: e, words: t, base: r, shown: i = !0, onStatus: a }) {
	let [o, s] = m(null), [c, u] = m(null), [d, f] = m(null), [p, h] = m(null), [v, y] = m(null), [b, x] = m(!1), [S, C] = m(null), [w, T] = m(void 0), E = ao(), D = async () => {
		try {
			let [t, n] = await Promise.all([e.settings(), e.actions().catch(() => null)]), r = n?.pending.filter((e) => e.kind === "settings" && !n.settled.some((t) => t.action_id === e.id)).at(-1);
			r && (C(r), T(void 0)), s(t), u(od(t)), f(null);
		} catch (e) {
			f(e ?? /* @__PURE__ */ Error("unknown"));
		}
	};
	l(() => {
		D();
	}, [e]);
	let O = async (t) => {
		if (t.preventDefault(), !o || !c || b) return;
		h(null), f(null);
		let { body: n, bad: r } = cd(o, c);
		if (y(r), r) return h({ bad: r }), E.refused();
		if (!Object.keys(n).length) return h("nothingChanged");
		x(!0);
		try {
			let t = await e.saveSettings(n);
			C(t.action), T(void 0), E.sent();
		} catch (e) {
			f(e ?? /* @__PURE__ */ Error("unknown"));
		} finally {
			x(!1);
		}
	}, k = (e) => {
		T(e), e?.ok && D();
	}, A = (e) => {
		if (e === "qa_tag_pattern") return t.settings.badPattern(t.settings[e], ru);
		let [n, r] = ul[e];
		return nu.includes(e) ? t.settings.badAmount(t.settings[e], r) : t.settings.badNumber(t.settings[e], n, r);
	}, M = (e) => /* @__PURE__ */ _("label", {
		className: "ahk-field",
		children: [
			t.settings[e],
			/* @__PURE__ */ g("input", {
				type: "number",
				min: ul[e][0],
				max: ul[e][1],
				step: nu.includes(e) ? .5 : 1,
				value: c?.numbers[e] ?? "",
				onChange: (t) => {
					I((n) => ({
						...n,
						numbers: {
							...n.numbers,
							[e]: t.target.value
						}
					})), y((t) => t === e ? null : t);
				},
				...io(v === e && rd),
				"data-testid": `factory-settings-${e}`
			}),
			nu.includes(e) ? /* @__PURE__ */ g("span", {
				className: "ahk-note",
				children: t.cost.ceilingNote
			}) : null
		]
	}, e), P = ({ key: e, word: n }) => /* @__PURE__ */ _("label", {
		className: "ahk-field",
		children: [t.settings[n], /* @__PURE__ */ g("input", {
			type: "text",
			value: c?.labels[e] ?? "",
			onChange: (t) => I((n) => ({
				...n,
				labels: {
					...n.labels,
					[e]: t.target.value
				}
			})),
			"data-testid": `factory-settings-label-${e}`
		})]
	}, e), F = (e) => /* @__PURE__ */ _("label", {
		className: "ahk-field ahk-f-check",
		children: [/* @__PURE__ */ g("input", {
			type: "checkbox",
			checked: c?.[e] ?? !1,
			onChange: (t) => I((n) => ({
				...n,
				[e]: t.target.checked
			})),
			"data-testid": `factory-settings-${e}`
		}), t.settings[e]]
	}, e), I = (e) => u((t) => t && e(t)), L = d ? /* @__PURE__ */ g(N, {
		"data-testid": "factory-settings-error",
		children: ca(d, t, r)
	}) : null;
	return /* @__PURE__ */ g(ee, {
		"data-testid": "factory-settings",
		title: t.settings.heading,
		intro: t.settings.intro,
		children: o && c && !S ? /* @__PURE__ */ _("form", {
			className: "ahk-card",
			ref: E.form,
			onSubmit: (e) => void O(e),
			noValidate: !0,
			"data-testid": "factory-settings-form",
			children: [
				/* @__PURE__ */ _("div", {
					className: "ahk-f-group",
					role: "group",
					"aria-labelledby": cu,
					children: [/* @__PURE__ */ g("h3", {
						id: cu,
						children: t.settings.groupRepo
					}), /* @__PURE__ */ _("div", {
						className: "ahk-f-form",
						children: [
							/* @__PURE__ */ _("div", {
								className: "ahk-field",
								children: [
									t.settings.repo,
									/* @__PURE__ */ g("span", {
										className: "ahk-mono",
										"data-testid": "factory-settings-repo",
										children: o.repo
									}),
									/* @__PURE__ */ g("span", {
										className: "ahk-note",
										children: o.repo ? t.settings.repoNote : t.settings.repoUnset
									})
								]
							}),
							/* @__PURE__ */ _("label", {
								className: "ahk-field",
								children: [t.settings.default_branch, /* @__PURE__ */ g("input", {
									type: "text",
									value: c.default_branch,
									onChange: (e) => I((t) => ({
										...t,
										default_branch: e.target.value
									})),
									"data-testid": "factory-settings-default_branch"
								})]
							}),
							/* @__PURE__ */ _("label", {
								className: "ahk-field",
								children: [t.settings.merge_method, /* @__PURE__ */ g("select", {
									value: c.merge_method,
									onChange: (e) => I((t) => ({
										...t,
										merge_method: e.target.value
									})),
									"data-testid": "factory-settings-merge_method",
									children: et.map((e) => /* @__PURE__ */ g("option", {
										value: e,
										children: t.mergeMethod[e]
									}, e))
								})]
							}),
							/* @__PURE__ */ _("label", {
								className: "ahk-field",
								children: [
									t.settings.language,
									/* @__PURE__ */ g("select", {
										value: c.language,
										onChange: (e) => I((t) => ({
											...t,
											language: e.target.value
										})),
										"aria-describedby": uu,
										"data-testid": "factory-settings-language",
										children: tt.map((e) => /* @__PURE__ */ g("option", {
											value: e,
											children: t.writingLanguage[e]
										}, e))
									}),
									/* @__PURE__ */ g("span", {
										className: "ahk-note",
										id: uu,
										"data-testid": "factory-settings-language-note",
										children: t.settings.languageNote
									})
								]
							})
						]
					})]
				}),
				/* @__PURE__ */ _("div", {
					className: "ahk-f-group",
					role: "group",
					"aria-labelledby": lu,
					children: [/* @__PURE__ */ g("h3", {
						id: lu,
						children: t.settings.labels
					}), /* @__PURE__ */ g("div", {
						className: "ahk-f-form",
						children: ou.map(P)
					})]
				}),
				/* @__PURE__ */ _("div", {
					className: "ahk-f-group",
					role: "group",
					"aria-labelledby": du,
					children: [/* @__PURE__ */ g("h3", {
						id: du,
						children: t.settings.limits
					}), /* @__PURE__ */ g("div", {
						className: "ahk-f-form",
						children: tu.map(M)
					})]
				}),
				/* @__PURE__ */ _("div", {
					className: "ahk-f-group",
					role: "group",
					"aria-labelledby": ed,
					"data-testid": "factory-settings-qa",
					children: [/* @__PURE__ */ g("h3", {
						id: ed,
						children: t.settings.groupQa
					}), /* @__PURE__ */ _("div", {
						className: "ahk-f-form",
						children: [
							iu.map(F),
							/* @__PURE__ */ _("label", {
								className: "ahk-field",
								children: [
									t.settings.qa_tag_pattern,
									/* @__PURE__ */ g("input", {
										type: "text",
										value: c.qa_tag_pattern,
										maxLength: ru,
										onChange: (e) => {
											I((t) => ({
												...t,
												qa_tag_pattern: e.target.value
											})), y((e) => e === "qa_tag_pattern" ? null : e);
										},
										...io(v === "qa_tag_pattern" && rd),
										"data-testid": "factory-settings-qa_tag_pattern"
									}),
									/* @__PURE__ */ g("span", {
										className: "ahk-note",
										"data-testid": "factory-settings-qa_tag_pattern-hint",
										children: t.settings.qaTagPatternHint
									})
								]
							}),
							eu.map(M),
							su.map(P)
						]
					})]
				}),
				/* @__PURE__ */ _("div", {
					className: "ahk-f-group",
					role: "group",
					"aria-labelledby": td,
					children: [
						/* @__PURE__ */ g("h3", {
							id: td,
							children: t.settings.roleModels
						}),
						/* @__PURE__ */ g("p", {
							className: "ahk-note",
							children: t.settings.roleModelsNote
						}),
						/* @__PURE__ */ g("div", {
							className: "ahk-f-form",
							children: au.map((e) => /* @__PURE__ */ _("label", {
								className: "ahk-field",
								children: [/* @__PURE__ */ g("span", {
									className: "ahk-mono",
									children: e
								}), /* @__PURE__ */ g("input", {
									type: "text",
									value: c.role_models[e] ?? "",
									placeholder: t.settings.roleModelDefault,
									onChange: (t) => I((n) => ({
										...n,
										role_models: {
											...n.role_models,
											[e]: t.target.value
										}
									})),
									"data-testid": `factory-settings-model-${e}`
								})]
							}, e))
						})
					]
				}),
				/* @__PURE__ */ _("div", {
					className: "ahk-f-group",
					role: "group",
					"aria-labelledby": nd,
					children: [
						/* @__PURE__ */ g("h3", {
							id: nd,
							children: t.settings.roleEfforts
						}),
						/* @__PURE__ */ g("p", {
							className: "ahk-note",
							children: t.settings.roleEffortsNote
						}),
						/* @__PURE__ */ g("div", {
							className: "ahk-f-form",
							children: au.map((e) => /* @__PURE__ */ _("label", {
								className: "ahk-field",
								children: [
									/* @__PURE__ */ g("span", {
										className: "ahk-mono",
										children: e
									}),
									/* @__PURE__ */ _("select", {
										value: c.role_efforts[e] ?? "",
										onChange: (t) => I((n) => ({
											...n,
											role_efforts: {
												...n.role_efforts,
												[e]: t.target.value
											}
										})),
										"data-testid": `factory-settings-effort-${e}`,
										children: [/* @__PURE__ */ g("option", {
											value: "",
											children: t.settings.roleEffortDefault
										}), ue.map((e) => /* @__PURE__ */ g("option", {
											value: e,
											children: e
										}, e))]
									}),
									c.role_efforts[e] ? null : /* @__PURE__ */ g("span", {
										className: "ahk-note",
										"data-testid": `factory-settings-effort-default-${e}`,
										children: t.settings.roleEffortIs(de[e])
									})
								]
							}, e))
						})
					]
				}),
				/* @__PURE__ */ g(ro, {
					testId: "factory-settings-dock",
					words: t,
					messages: [p ? /* @__PURE__ */ g(N, {
						id: rd,
						"data-testid": "factory-settings-told",
						children: p === "nothingChanged" ? t.settings.nothingChanged : A(p.bad)
					}) : null, L],
					children: /* @__PURE__ */ g(n, {
						primary: !0,
						type: "submit",
						busy: b,
						"data-testid": "factory-settings-save",
						children: b ? t.settings.saving : t.settings.save
					})
				})
			]
		}) : /* @__PURE__ */ _("div", {
			className: "ahk-card",
			ref: E.card,
			tabIndex: S ? -1 : void 0,
			children: [
				L,
				!o && !d ? /* @__PURE__ */ g(j, { children: r.loading }) : null,
				S ? /* @__PURE__ */ g(lo, {
					client: e,
					action: S,
					words: t,
					base: r,
					shown: i,
					onStatus: a,
					onSettled: k,
					children: w === void 0 ? null : /* @__PURE__ */ _("div", {
						className: "ahk-foot",
						children: [w?.ok ? /* @__PURE__ */ g("span", {
							"data-testid": "factory-settings-saved",
							children: t.settings.saved
						}) : null, /* @__PURE__ */ g(n, {
							onClick: () => C(null),
							"data-testid": "factory-settings-again",
							children: t.settings.heading
						})]
					})
				}, S.id) : null
			]
		})
	});
}
// src/factory/FactoryStatus.tsx
var ud = [
	"runs_waiting_for_start_approval",
	"gateway_unreachable",
	"default_branch_mismatch",
	"inbox_unreadable",
	"timed_out_run_cannot_be_stopped",
	"timed_out_run_still_alive",
	"github_unreachable",
	"request_step_failed"
], dd = [
	"start_way_now_cli",
	"start_way_now_app",
	"kiro_crew_busy",
	"github_writes_waiting",
	"token_is_owner_login",
	"default_branch_unprotected"
], ef = (e) => dd.includes(e) ? ud.length + 1 + dd.indexOf(e) : ud.includes(e) ? ud.indexOf(e) : ud.length;
function tf({ client: e, words: t, base: r, shown: i }) {
	let [a, o] = m(null), [s, c] = m(null), [l, u] = m(null), [d, f] = m(!1), p = ua(), v = async () => {
		let t = p();
		f(!0);
		try {
			let n = await e.status();
			if (!t()) return;
			o({
				...n,
				warnings: n.warnings ?? []
			}), u(null);
		} catch (e) {
			t() && u(e ?? /* @__PURE__ */ Error("unknown"));
		} finally {
			f(!1);
		}
		let n = await e.settings().catch(() => null);
		t() && c(n);
	};
	la(i, v, [e]);
	let y = a?.start_with ?? null, b = !!a && !a.alive && a.last_tick === null, x = [...a?.warnings ?? []].sort((e, t) => ef(e) - ef(t)), S = a && !a.alive && !b ? x.filter((e) => e !== "inbox_unreadable") : [], C = x.filter((e) => !S.includes(e)), [w, T] = lt([s?.default_branch, a?.github_default_branch]).value, E = (e, n) => /* @__PURE__ */ g("ul", {
		className: "ahk-f-points",
		"data-testid": n,
		children: e.map((e) => /* @__PURE__ */ _("li", {
			className: dd.includes(e) ? void 0 : "ahk-warn",
			children: [Object.hasOwn(t.warnings, e) ? t.warnings[e] : /* @__PURE__ */ g("span", {
				className: "ahk-mono",
				children: e
			}), e === "default_branch_mismatch" && w && T && w !== T ? /* @__PURE__ */ _("div", {
				"data-testid": "factory-status-branches",
				children: [
					t.status.branchOurs,
					" ",
					/* @__PURE__ */ g("bdi", {
						className: "ahk-mono",
						children: w
					}),
					" · ",
					t.status.branchTheirs,
					" ",
					/* @__PURE__ */ g("bdi", {
						className: "ahk-mono",
						children: T
					})
				]
			}) : null]
		}, e))
	}), D = (e, n, r) => e === null ? t.status.unknown : e ? n : r, O = ra(a), k = /* @__PURE__ */ _("div", {
		className: "ahk-f-group",
		children: [
			/* @__PURE__ */ g("h3", { children: t.status.startCommand }),
			b ? /* @__PURE__ */ g("p", {
				"data-testid": "factory-status-read-first",
				children: t.status.readFirst
			}) : null,
			/* @__PURE__ */ g("pre", {
				className: "ahk-pre",
				"data-testid": "factory-status-command",
				children: function(e, t) {
					return `cd ${ut}/backend && python3 -m factory.resident --data ${ut}/data --repo ${e && on(e) ? e : an}${t === "app" ? " --start-with app" : ""}`;
				}(s?.repo, y)
			}),
			/* @__PURE__ */ g("p", {
				className: "ahk-note",
				"data-testid": "factory-status-command-python",
				children: t.status.startPython
			}),
			on(s?.repo ?? "") ? null : /* @__PURE__ */ g("p", {
				className: "ahk-note",
				"data-testid": "factory-status-command-repo",
				children: t.status.startRepo
			}),
			/* @__PURE__ */ _("p", {
				className: "ahk-note",
				"data-testid": "factory-status-other-way",
				children: [
					t.status.otherWay[y ?? "cli"],
					" ",
					/* @__PURE__ */ g(ai, {
						href: rn,
						words: t,
						children: t.status.otherWay.readme
					})
				]
			}),
			/* @__PURE__ */ g("p", {
				className: "ahk-note",
				"data-testid": "factory-status-start-note",
				children: t.status.startNote
			})
		]
	}), A = /* @__PURE__ */ _("details", {
		className: "ahk-f-before",
		open: b || void 0,
		"data-testid": "factory-status-before",
		children: [
			/* @__PURE__ */ g("summary", { children: t.status.before.heading }),
			/* @__PURE__ */ g("p", { children: t.status.before.what }),
			/* @__PURE__ */ g("h3", { children: t.status.before.needsLabel }),
			/* @__PURE__ */ g("ul", {
				className: "ahk-f-points",
				children: t.status.before.needs.map((e) => /* @__PURE__ */ g("li", { children: e }, e))
			}),
			/* @__PURE__ */ g("h3", { children: t.status.before.careLabel }),
			/* @__PURE__ */ g("ul", {
				className: "ahk-f-points",
				children: t.status.before.care.map((e) => /* @__PURE__ */ g("li", { children: e }, e))
			}),
			/* @__PURE__ */ g("p", { children: /* @__PURE__ */ g(ai, {
				href: dt,
				words: t,
				children: t.status.before.readme
			}) })
		]
	}), P = /* @__PURE__ */ _("div", {
		className: "ahk-f-group",
		children: [/* @__PURE__ */ g("h3", { children: t.status.stop }), /* @__PURE__ */ _("p", {
			"data-testid": "factory-status-stop",
			children: [
				t.status.stopNote,
				" ",
				/* @__PURE__ */ g(ai, {
					href: tn,
					words: t,
					children: t.status.stopReadme
				})
			]
		})]
	}), F = (e) => /* @__PURE__ */ _("div", {
		className: "ahk-f-group",
		children: [/* @__PURE__ */ g("h3", { children: t.status.facts }), /* @__PURE__ */ _("dl", {
			className: "ahk-f-facts",
			"data-testid": "factory-status-facts",
			children: [
				/* @__PURE__ */ g("dt", { children: t.status.pid }),
				/* @__PURE__ */ g("dd", {
					className: "ahk-mono",
					children: e.pid ?? t.now.nothing
				}),
				/* @__PURE__ */ g("dt", { children: t.status.version }),
				/* @__PURE__ */ g("dd", {
					className: "ahk-mono",
					children: e.version || t.now.nothing
				}),
				/* @__PURE__ */ g("dt", { children: t.status.lastTick }),
				/* @__PURE__ */ g("dd", {
					"data-testid": "factory-status-tick",
					children: ri(e.last_tick, r)
				}),
				/* @__PURE__ */ g("dt", { children: t.status.gateway }),
				/* @__PURE__ */ g("dd", {
					"data-testid": "factory-status-gateway",
					children: D(e.gateway_reachable, t.status.gatewayYes, t.status.gatewayNo)
				}),
				/* @__PURE__ */ g("dt", { children: t.status.approvalMode }),
				/* @__PURE__ */ g("dd", {
					className: "ahk-mono",
					children: e.approval_mode || t.now.nothing
				}),
				/* @__PURE__ */ g("dt", { children: t.status.startWay }),
				/* @__PURE__ */ g("dd", {
					"data-testid": "factory-status-start-way",
					children: y ? t.status.startWays[y] : t.status.unknown
				}),
				/* @__PURE__ */ g("dt", { children: t.status.launchedBy }),
				/* @__PURE__ */ g("dd", {
					"data-testid": "factory-status-launched-by",
					children: e.launched_by ? t.status.launchers[e.launched_by] : t.status.unknown
				}),
				/* @__PURE__ */ g("dt", { children: t.status.unattended }),
				/* @__PURE__ */ _("dd", { children: [/* @__PURE__ */ g("span", {
					"data-testid": "factory-status-unattended",
					children: D(e.unattended_possible, t.status.unattendedYes, O === "start" ? t.status.unattendedNoStart : t.status.unattendedNoTool)
				}), O === "start" ? /* @__PURE__ */ g("div", { children: /* @__PURE__ */ g(ai, {
					href: nn,
					words: t,
					testId: "factory-status-unattended-how",
					children: t.startPermission.link
				}) }) : null] }),
				/* @__PURE__ */ g("dt", { children: t.status.tokenSource }),
				/* @__PURE__ */ g("dd", {
					"data-testid": "factory-status-token",
					children: b ? t.status.tokenNever : Q(t.tokenSource, e.token_source)
				}),
				/* @__PURE__ */ g("dt", { children: t.status.writes }),
				/* @__PURE__ */ g("dd", {
					"data-testid": "factory-status-writes",
					children: s ? t.status.writesOf(e.github_writes_last_hour, s.github_writes_per_hour) : t.status.writesUsed(e.github_writes_last_hour)
				}),
				/* @__PURE__ */ g("dt", { children: t.status.protectedBranch }),
				/* @__PURE__ */ g("dd", {
					"data-testid": "factory-status-protected",
					children: D(e.default_branch_protected, t.status.protectedYes, t.status.protectedNo)
				}),
				/* @__PURE__ */ g("dt", { children: t.status.inbox }),
				/* @__PURE__ */ g("dd", {
					"data-testid": "factory-status-inbox",
					children: t.status.inboxCount(e.inbox_pending)
				})
			]
		})]
	}), I = (e) => /* @__PURE__ */ _("div", {
		className: "ahk-f-group",
		children: [
			/* @__PURE__ */ g("h3", { children: t.status.warnings }),
			C.length ? E(C, "factory-status-warnings") : null,
			S.length ? /* @__PURE__ */ _(h, { children: [/* @__PURE__ */ g("p", {
				className: "ahk-muted",
				"data-testid": "factory-status-warnings-then",
				children: t.status.warningsThen
			}), E(S, "factory-status-warnings-past")] }) : null,
			x.length ? null : /* @__PURE__ */ g(M, {
				small: !0,
				"data-testid": "factory-status-warnings",
				children: b ? t.status.warningsNever : e.alive ? t.status.warningsNone : t.status.warningsLast
			})
		]
	});
	return /* @__PURE__ */ g(ee, {
		"data-testid": "factory-status",
		title: t.status.heading,
		intro: t.status.intro,
		actions: /* @__PURE__ */ g(n, {
			onClick: () => void v(),
			busy: d,
			"data-testid": "factory-status-reload",
			children: r.reload
		}),
		children: /* @__PURE__ */ _("div", {
			className: "ahk-card",
			children: [
				l ? /* @__PURE__ */ g(N, {
					"data-testid": "factory-status-error",
					children: ca(l, t, r)
				}) : null,
				!a && !l ? /* @__PURE__ */ g(j, { children: r.loading }) : null,
				a ? /* @__PURE__ */ _(h, { children: [
					/* @__PURE__ */ g("p", {
						className: "ahk-f-big",
						"data-tone": a.alive ? "ok" : "warn",
						"data-testid": "factory-status-alive",
						children: a.alive ? t.status.alive : t.status.dead
					}),
					a.alive ? null : /* @__PURE__ */ g("div", {
						className: "ahk-notice",
						"data-tone": "error",
						role: "alert",
						"data-testid": "factory-status-dead",
						children: /* @__PURE__ */ g("p", { children: b ? t.status.neverNote : t.status.deadNote })
					}),
					a.alive ? /* @__PURE__ */ _(h, { children: [
						F(a),
						I(a),
						k,
						P
					] }) : /* @__PURE__ */ _(h, { children: [
						k,
						A,
						P,
						F(a),
						I(a)
					] })
				] }) : null
			]
		})
	});
}
// src/factory/qaParts.tsx
var nf = [
	"qa_function",
	"qa_security",
	"qa_release",
	"qa_experience",
	"qa_acceptance"
], rf = (e) => e.slice(0, 12);
function af(e) {
	return e ? !/^[A-Za-z0-9#._/-]{1,200}$/.test(e) || e.startsWith("/") || e.startsWith("-") || e.endsWith("/") || e.includes("..") || e.includes("@") ? "badTarget" : null : "needTarget";
}
function of(e, t) {
	let { source: n } = e;
	return n.pr_number === null ? n.tag ? t.qa.tag(n.tag) : n.ref || rf(e.head) : t.qa.pr(n.pr_number);
}
function sf(e, t) {
	return e.verdict ? {
		text: Q(t.qaVerdict, e.verdict),
		tone: e.verdict === "READY" ? "ok" : "warn"
	} : e.state === "cancelled" ? {
		text: t.qa.noVerdictEver,
		tone: "muted"
	} : {
		text: t.qa.noVerdict,
		tone: "muted"
	};
}
var cf = (e) => {
	let t = e ? Date.parse(e) / 1e3 : NaN;
	return Number.isFinite(t) ? t : Date.now() / 1e3;
};
function lf(e, t, n, r) {
	let i = Q(t.stage, e.stage);
	return e.status === "running" ? t.now.running(i, e.role, t.time.duration(Math.max(0, n - e.started_at))) : ea(e, r) ? t.now.asking(i, e.role) : t.now.starting(i, e.role);
}
function uf(e, t, n = []) {
	if (t && t.length) return t;
	let r = new Map(e.verdicts.map((e) => [e.stage, e.verdict])), i = e.state === "reported" || e.state === "cancelled" || e.state === "needs_attention";
	return nf.map((t) => {
		let a = e.runs.filter((e) => e.stage === t), o = a.at(-1), s = r.get(t) ?? null;
		return {
			stage: t,
			state: o && si(o) ? o.status === "running" ? "running" : "starting" : s || o?.status === "finished" ? "finished" : !i && n.includes(t) ? "waiting" : o ? "failed" : "not_yet",
			verdict: s,
			attempt: a.length,
			status: o?.status ?? null,
			started_at: o?.started_at ?? null,
			ended_at: o?.ended_at ?? null,
			waiting: null,
			waiting_since: null
		};
	});
}
function df(e, t) {
	return e.waiting === null ? {
		...t.qa.waitNext,
		unknown: !1
	} : Object.hasOwn(t.qaWait, e.waiting) ? {
		...t.qaWait[e.waiting],
		unknown: !1
	} : {
		...t.qa.waitUnknown,
		unknown: !0
	};
}
function ep(e, t, n) {
	switch (e.state) {
		case "finished": return e.verdict ?? n.qaStageState.finished;
		case "running": return e.started_at === null ? n.qaStageState.running : n.time.duration(Math.max(0, t - e.started_at));
		case "starting": return n.qaStageState.starting;
		case "waiting": return df(e, n).short;
		case "failed": return e.status ? Q(n.runStatus, e.status) : n.qaStageState.failed;
		default: return "";
	}
}
var tp = {
	not_yet: "·",
	waiting: "○",
	starting: "●",
	running: "●",
	finished: "✓",
	failed: "✕"
};
function np({ run: e, board: t, now: n, words: r, testId: i }) {
	let a = cf(n);
	return /* @__PURE__ */ g("ol", {
		className: "ahk-f-marks",
		"aria-label": r.qa.marks(of(e, r)),
		"data-testid": i,
		children: t.map((e) => {
			let t = ep(e, a, r), n = Q(r.qaStageState, e.state), o = `${Q(r.stage, e.stage)}: ${n}${t && t !== n ? ` (${t})` : ""}`, s = e.state === "finished" && e.verdict === "NOT-READY" ? tp.failed : tp[e.state] ?? tp.not_yet;
			return /* @__PURE__ */ _("li", {
				"data-state": e.state,
				"data-verdict": e.verdict ?? void 0,
				title: o,
				"aria-label": o,
				"data-testid": `${i}-${e.stage}`,
				children: [
					/* @__PURE__ */ g("span", {
						className: "ahk-f-mark-glyph",
						"aria-hidden": "true",
						children: s
					}),
					/* @__PURE__ */ g("span", {
						className: "ahk-f-mark-name",
						children: Q(r.qaStageShort, e.stage)
					}),
					t ? /* @__PURE__ */ g("span", {
						className: "ahk-f-mark-says",
						children: t
					}) : null
				]
			}, e.stage);
		})
	});
}
var rp = (e, t) => K((/* @__PURE__ */ new Date(e * 1e3)).toISOString(), t);
function ip({ run: e, now: t, words: n, base: r, testId: i }) {
	let a = function(e) {
		let t = [
			e.created_at,
			...e.events.map((e) => e.at),
			...e.runs.flatMap((e) => [e.started_at, e.ended_at ?? e.started_at])
		];
		return Math.max(...t.filter((e) => typeof e == "number" && Number.isFinite(e)));
	}(e);
	return Number.isFinite(a) ? /* @__PURE__ */ g("div", {
		className: "ahk-f-sub ahk-f-moved",
		"data-testid": i,
		children: n.qa.lastMove(rp(a, r), n.time.ago(n.time.duration(Math.max(0, cf(t) - a))))
	}) : null;
}
function ap({ status: e, now: t, words: n, base: r, testId: i, banner: a = !1 }) {
	if (!e) return null;
	let o = e.alive ? "ahk-note ahk-f-pulse" : "ahk-note ahk-f-pulse ahk-warn", s = !e.alive && !a, c = e.last_tick === null ? n.qa.lastRoundNever : n.qa.lastRound(rp(e.last_tick, r), n.time.ago(n.time.duration(Math.max(0, cf(t) - e.last_tick))));
	return /* @__PURE__ */ _("p", {
		className: o,
		role: s ? "status" : void 0,
		"data-alive": e.alive ? "true" : "false",
		"data-testid": i,
		children: [c, s ? /* @__PURE__ */ _("strong", { children: [" · ", n.qa.maybeStopped] }) : null]
	});
}
var op = (e, t) => e.started_at === null ? null : ri(e.started_at, t);
function sp(e, t, n) {
	let { state: r, started_at: i, ended_at: a, waiting_since: o } = e;
	return r === "starting" ? n.time.notYet : r === "running" && i !== null ? n.time.soFar(n.time.duration(Math.max(0, t - i))) : (r === "finished" || r === "failed") && i !== null ? n.time.duration(Math.max(0, (a ?? t) - i)) : r === "waiting" && o !== null ? n.qa.waitedFor(n.time.duration(Math.max(0, t - o))) : null;
}
function cp(e) {
	let t = lt(e).value, { run: n } = t;
	return {
		...t,
		run: {
			...n,
			runs: n.runs ?? [],
			events: n.events ?? [],
			verdicts: n.verdicts ?? []
		}
	};
}
var lp = (e) => (e.match(/\n/g)?.length ?? 0) + +!e.endsWith("\n");
function up(e, t, n, r) {
	let [i, a] = m(null), [o, s] = m(null), c = ua(), l = i?.status === "recorded" && !!i.parts && Object.keys(i.parts).length > 0 && Object.values(i.parts).every((e) => typeof e == "string");
	la(r && !l, async () => {
		let r = c();
		try {
			let i = await e.qaText(t, n);
			if (!r()) return;
			a(i), s(null);
		} catch (e) {
			r() && s(e ?? /* @__PURE__ */ Error("unknown"));
		}
	}, [
		e,
		t,
		n
	]);
	let u = f(() => l ? Object.entries(i.parts).map(([e, t]) => {
		let { value: n, hidden: r } = lt(t);
		return {
			name: e,
			text: n,
			lines: lp(n),
			hidden: r
		};
	}) : [], [l, i]);
	if (l) return {
		state: "recorded",
		parts: u,
		hidden: u.reduce((e, t) => e + t.hidden, 0),
		thrown: null
	};
	let d = (e) => ({
		state: e,
		parts: [],
		hidden: 0,
		thrown: o
	});
	return o ? d("failed") : i ? i.status === "recorded" ? d("unreadable") : d(i.status === "none" || i.status === "unreadable" ? i.status : "unreadable") : d("reading");
}
function dp({ of: e, read: t, words: n, base: r }) {
	let { state: i, parts: a, thrown: o } = t, s = `factory-qa-text-${e}`;
	if (i === "reading") return /* @__PURE__ */ g(j, {
		"data-state": i,
		"data-testid": s,
		children: n.text.reading
	});
	if (i !== "recorded") {
		let t = i === "failed" ? `${ca(o, n, r)} ${n.text.again}` : i === "none" ? e === "report" ? n.qa.noReport : n.qa.textNone : n.qa.textUnreadable;
		return /* @__PURE__ */ g(N, {
			role: "status",
			"data-state": i,
			"data-testid": s,
			children: t
		});
	}
	return /* @__PURE__ */ g("div", {
		"data-state": i,
		"data-testid": s,
		children: a.map(({ name: e, text: t, lines: r, hidden: i }) => {
			let a = Q(n.text.parts, e);
			return /* @__PURE__ */ _("details", {
				className: "ahk-planfile",
				open: !0,
				"data-testid": `${s}-${e}`,
				children: [/* @__PURE__ */ _("summary", { children: [
					/* @__PURE__ */ g("strong", { children: a }),
					r > 1 ? /* @__PURE__ */ _("span", {
						className: "ahk-f-sub",
						children: [" ", n.text.lines(r)]
					}) : null,
					i ? /* @__PURE__ */ _("span", {
						className: "ahk-warn",
						children: [" ", n.hidden.count(i)]
					}) : null
				] }), /* @__PURE__ */ g("pre", {
					className: "ahk-pre ahk-f-text",
					role: "region",
					"aria-label": a,
					tabIndex: 0,
					children: t
				})]
			}, e);
		})
	});
}
// src/factory/QaDetail.tsx
function em({ client: e, approvals: t = null, words: r, base: i, id: a, shown: o, onBack: s, onStatus: c }) {
	let [u, d] = m(null), [f, v] = m(null), [y, b] = m(null), [x, S] = m(!1), [C, w] = m(null), [T, E] = m(null), D = p(null), [O, k] = m(!1), A = ua(), ee = async () => {
		let t = A();
		try {
			let [n, r] = await Promise.all([e.qaDetail(a), e.actions().catch(() => null)]);
			if (!t() || n.run.id !== a) return;
			let i = cp(n);
			i.outcomes ??= [], i.stages ??= [];
			let o = r?.pending.find((e) => e.qa_run_id === a);
			o && b((e) => !e || e.outcome !== void 0 && e.action.id !== o.id ? { action: o } : e), r?.pending.some((e) => e.qa_run_id === a && e.kind === D.current) && E(null), d(i), v(null);
		} catch (e) {
			if (!t()) return;
			v(e ?? /* @__PURE__ */ Error("unknown"));
		}
	};
	la(o, ee, [e, a]);
	let P = da(e, o), F = up(e, a, "report", o && !!u?.has_report), I = up(e, a, "pr", o && O), L = p(null), R = p(null);
	l(() => {
		x ? L.current?.focus() : R.current?.focus();
	}, [x]);
	let te = async (e, t) => {
		w(e), D.current = e === "resume" ? "qa_resume" : "qa_cancel", E(null), S(!1);
		try {
			b({ action: (await t()).action });
		} catch (e) {
			E(e ?? /* @__PURE__ */ Error("unknown"));
		} finally {
			w(null);
		}
	}, z = async (e) => {
		await ee(), b((t) => t && {
			...t,
			outcome: e
		});
	};
	if (f && !u) return /* @__PURE__ */ _("div", {
		className: "ahk-card",
		"data-testid": "factory-qa-detail",
		children: [/* @__PURE__ */ g("div", {
			className: "ahk-f-head",
			children: /* @__PURE__ */ g(n, {
				onClick: s,
				"data-testid": "factory-qa-detail-back",
				children: r.qa.back
			})
		}), /* @__PURE__ */ g(N, {
			"data-testid": "factory-qa-detail-error",
			children: ca(f, r, i)
		})]
	});
	if (!u) return /* @__PURE__ */ g("div", {
		className: "ahk-card",
		"data-testid": "factory-qa-detail",
		children: /* @__PURE__ */ g(j, { children: r.detail.loading })
	});
	let { run: B, cost: V, stages: H, outcomes: U } = u, { source: G, attention: K } = B, q = K && Object.hasOwn(r.attention, K.reason) ? r.attention[K.reason] : r.attentionUnknown, ne = B.state === "reported" || B.state === "cancelled", re = !y || y.outcome !== void 0, J = C === "cancel" || y?.action.kind === "qa_cancel" && y.outcome?.ok !== !1, ie = sf(B, r), Y = of(B, r), ae = G.pr_number !== null, X = u.folder_path || B.folder, Z = cf(u.now), oe = (e, t) => (t ?? Z) - e, se = B.state === "needs_attention" ? K?.since ?? B.state_since : B.state_since, ce = typeof se == "number" && Number.isFinite(Z) ? r.detail.inState(Q(r.qaState, B.state), r.time.duration(Math.max(0, Z - se))) : "", le = new Map(B.verdicts.map((e) => [e.stage, e])), ue = [...nf, ...B.verdicts.map((e) => e.stage).filter((e) => !nf.includes(e))], de = (e) => B.runs.filter((t) => t.stage === e).at(-1), et = new Map(uf(B, u.board, H).map((e) => [e.stage, e])), tt = B.runs.filter(si), nt = [...et.values()].filter((e) => e.state === "waiting");
	return /* @__PURE__ */ _("div", {
		className: "ahk-f-stack",
		"data-testid": "factory-qa-detail",
		children: [
			/* @__PURE__ */ _("div", {
				className: "ahk-card",
				children: [
					re ? /* @__PURE__ */ g(no, {
						status: P,
						words: r,
						onStatus: c
					}) : null,
					/* @__PURE__ */ _("div", {
						className: "ahk-f-head ahk-f-headline",
						children: [
							/* @__PURE__ */ g(n, {
								onClick: s,
								"data-testid": "factory-qa-detail-back",
								children: r.qa.back
							}),
							/* @__PURE__ */ _("div", {
								className: "ahk-grow",
								children: [/* @__PURE__ */ g("h2", {
									className: "ahk-f-title",
									title: B.title,
									"data-testid": "factory-qa-detail-title",
									children: B.title
								}), /* @__PURE__ */ _("p", {
									className: "ahk-f-sub",
									"data-testid": "factory-qa-detail-source",
									children: [
										Q(r.qaSource, G.kind),
										" · ",
										/* @__PURE__ */ g("span", {
											"data-testid": "factory-qa-detail-target",
											children: Y
										}),
										G.url ? /* @__PURE__ */ _(h, { children: [" · ", /* @__PURE__ */ g(ai, {
											href: G.url,
											words: r,
											testId: "factory-qa-detail-link",
											children: r.qa.openTarget
										})] }) : null,
										" ",
										"· ",
										G.repo,
										" · ",
										/* @__PURE__ */ g("span", {
											className: "ahk-mono",
											children: B.id
										})
									]
								})]
							}),
							/* @__PURE__ */ g(sr, {
								name: B.state,
								table: r.qaState,
								tone: or(B.state),
								testId: "factory-qa-detail-state"
							})
						]
					}),
					/* @__PURE__ */ g("p", {
						className: "ahk-f-sub ahk-f-lead",
						children: r.qa.verdictHeading
					}),
					/* @__PURE__ */ g("p", {
						className: "ahk-f-big",
						"data-tone": ie.tone === "muted" ? void 0 : ie.tone,
						"data-verdict": B.verdict ?? void 0,
						"data-testid": "factory-qa-detail-verdict",
						children: ie.text
					}),
					ne ? null : /* @__PURE__ */ _("div", {
						className: "ahk-f-now",
						"data-testid": "factory-qa-detail-now",
						children: [
							/* @__PURE__ */ g("h3", { children: r.list.now }),
							B.state === "needs_attention" ? /* @__PURE__ */ g("p", {
								className: "ahk-muted",
								children: r.now.stopped
							}) : null,
							B.state === "received" ? /* @__PURE__ */ g("p", {
								className: "ahk-muted",
								children: r.now.received
							}) : null,
							tt.length ? /* @__PURE__ */ _(h, { children: [/* @__PURE__ */ g("p", {
								className: "ahk-f-sub",
								children: r.qa.nowRunning
							}), /* @__PURE__ */ g("ul", {
								"data-testid": "factory-qa-detail-now-running",
								children: tt.map((e) => /* @__PURE__ */ g("li", {
									"data-testid": `factory-qa-detail-now-run-${e.stage}`,
									children: lf(e, r, Z, P)
								}, e.id))
							})] }) : null,
							nt.length ? /* @__PURE__ */ _(h, { children: [/* @__PURE__ */ g("p", {
								className: "ahk-f-sub",
								children: r.qa.nowWaiting
							}), /* @__PURE__ */ g("ul", {
								"data-testid": "factory-qa-detail-now-waiting",
								children: nt.map((e) => {
									let t = df(e, r), n = sp(e, Z, r);
									return /* @__PURE__ */ _("li", {
										"data-reason": e.waiting ?? void 0,
										"data-testid": `factory-qa-detail-now-wait-${e.stage}`,
										children: [
											/* @__PURE__ */ g("strong", { children: Q(r.stage, e.stage) }),
											": ",
											t.what,
											t.unknown ? /* @__PURE__ */ _("span", {
												className: "ahk-mono",
												children: [" ", e.waiting]
											}) : null,
											n ? /* @__PURE__ */ _("span", {
												className: "ahk-f-sub",
												children: [
													" (",
													n,
													")"
												]
											}) : null
										]
									}, e.stage);
								})
							})] }) : null,
							!tt.length && !nt.length && B.state !== "needs_attention" && B.state !== "received" ? /* @__PURE__ */ g("p", {
								className: "ahk-muted",
								"data-testid": "factory-qa-detail-now-nothing",
								children: r.qa.nowNothing
							}) : null
						]
					}),
					/* @__PURE__ */ _("div", {
						className: "ahk-f-nowline",
						children: [ce ? /* @__PURE__ */ g("p", {
							className: "ahk-muted",
							"data-testid": "factory-qa-detail-since",
							children: ce
						}) : null, /* @__PURE__ */ g(ap, {
							status: P,
							now: u.now,
							words: r,
							base: i,
							testId: "factory-qa-detail-pulse",
							banner: re
						})]
					}),
					/* @__PURE__ */ _("p", {
						className: "ahk-note",
						"data-testid": "factory-qa-detail-pinned",
						children: [
							ae ? r.qa.pinned(rf(B.head)) : r.qa.checked(rf(B.head)),
							" ",
							/* @__PURE__ */ g("span", {
								className: "ahk-mono",
								title: B.head,
								children: B.head
							})
						]
					}),
					B.recipe === !1 ? /* @__PURE__ */ g("p", {
						className: "ahk-notice",
						role: "note",
						"data-testid": "factory-qa-detail-no-recipe",
						children: r.qa.noRecipe
					}) : null,
					/* @__PURE__ */ g(dc, {
						approvals: t,
						request: B,
						status: P,
						words: r,
						base: i,
						shown: o,
						cancelling: J
					}),
					K ? /* @__PURE__ */ _("div", {
						className: "ahk-f-attention",
						role: "alert",
						"data-testid": "factory-qa-detail-attention",
						"data-reason": K.reason,
						children: [
							/* @__PURE__ */ _("h3", { children: [
								r.detail.attentionHeading,
								": ",
								q.what
							] }),
							q === r.attentionUnknown ? /* @__PURE__ */ g("p", {
								className: "ahk-mono",
								children: K.reason
							}) : null,
							/* @__PURE__ */ _("p", {
								className: "ahk-f-sub",
								children: [
									r.detail.attentionSince(ri(K.since, i)),
									" · ",
									r.detail.attentionResumeTo(Q(r.qaState, K.resume_to))
								]
							}),
							/* @__PURE__ */ _("p", {
								"data-testid": "factory-qa-detail-before",
								children: [
									/* @__PURE__ */ _("strong", { children: [r.detail.attentionBefore, ":"] }),
									" ",
									q.beforeQa ?? (G.kind === "page" && q.beforeFromPage || q.before)
								]
							}),
							q.readme ? /* @__PURE__ */ g("p", { children: /* @__PURE__ */ g(ai, {
								href: en,
								words: r,
								testId: "factory-qa-detail-readme",
								children: q.readme
							}) }) : null,
							re ? /* @__PURE__ */ _("div", {
								className: "ahk-foot",
								children: [K.actions.includes("resume") ? /* @__PURE__ */ g(n, {
									primary: K.reason !== "cost_ceiling",
									busy: C === "resume",
									onClick: () => void te("resume", () => e.qaResume(a)),
									"data-testid": "factory-qa-detail-resume",
									children: C === "resume" ? r.detail.working : r.qa.resume
								}) : null, K.actions.includes("cancel") ? rt() : null]
							}) : null,
							sa(K) ? /* @__PURE__ */ _("p", {
								"data-testid": "factory-qa-detail-why",
								children: [
									/* @__PURE__ */ _("strong", { children: [r.detail.attentionDetail, ":"] }),
									" ",
									/* @__PURE__ */ g(oa, {
										text: K.detail,
										words: r,
										base: i
									})
								]
							}) : null
						]
					}) : null,
					!K && !ne && re ? /* @__PURE__ */ g("div", {
						className: "ahk-foot",
						children: rt()
					}) : null,
					x ? /* @__PURE__ */ _("div", {
						ref: L,
						tabIndex: -1,
						className: "ahk-notice",
						"data-tone": "error",
						role: "alertdialog",
						"aria-label": r.qa.cancel,
						"data-testid": "factory-qa-detail-cancel-ask",
						children: [/* @__PURE__ */ g("p", { children: r.qa.cancelConfirm(G.kind) }), /* @__PURE__ */ _("div", {
							className: "ahk-foot",
							children: [/* @__PURE__ */ g(n, {
								danger: !0,
								busy: C === "cancel",
								onClick: () => void te("cancel", () => e.qaCancel(a)),
								"data-testid": "factory-qa-detail-cancel-yes",
								children: r.detail.cancelYes
							}), /* @__PURE__ */ g(n, {
								onClick: () => S(!1),
								"data-testid": "factory-qa-detail-cancel-no",
								children: r.detail.cancelNo
							})]
						})]
					}) : null,
					T ? /* @__PURE__ */ g(N, {
						"data-testid": "factory-qa-detail-press-error",
						children: ca(T, r, i)
					}) : null,
					y ? /* @__PURE__ */ g(lo, {
						client: e,
						action: y.action,
						words: r,
						base: i,
						shown: o,
						onStatus: c,
						onSettled: (e) => void z(e)
					}, y.action.id) : null,
					f ? /* @__PURE__ */ g(N, {
						"data-testid": "factory-qa-detail-error",
						children: ca(f, r, i)
					}) : null
				]
			}),
			/* @__PURE__ */ _("div", {
				className: "ahk-card",
				children: [/* @__PURE__ */ g("h2", { children: r.qa.stagesHeading }), /* @__PURE__ */ g("div", {
					className: "ahk-scroll",
					role: "region",
					"aria-label": r.qa.stagesHeading,
					tabIndex: 0,
					children: /* @__PURE__ */ _("table", {
						className: "ahk-table ahk-f-qa-stages",
						"data-testid": "factory-qa-detail-stages",
						children: [/* @__PURE__ */ g("thead", { children: /* @__PURE__ */ _("tr", { children: [
							/* @__PURE__ */ g("th", {
								scope: "col",
								children: r.qa.colStage
							}),
							/* @__PURE__ */ g("th", {
								scope: "col",
								children: r.qa.colRole
							}),
							/* @__PURE__ */ g("th", {
								scope: "col",
								children: r.qa.colState
							}),
							/* @__PURE__ */ g("th", {
								scope: "col",
								children: r.qa.colStarted
							}),
							/* @__PURE__ */ g("th", {
								scope: "col",
								children: r.qa.colElapsed
							}),
							/* @__PURE__ */ g("th", {
								scope: "col",
								children: r.qa.colAttempt
							}),
							/* @__PURE__ */ g("th", {
								scope: "col",
								children: r.qa.colVerdict
							}),
							/* @__PURE__ */ g("th", {
								scope: "col",
								children: r.qa.colSummary
							})
						] }) }), /* @__PURE__ */ g("tbody", { children: ue.map((e) => {
							var t;
							let n = de(e)?.role ?? (Object.hasOwn(ir, e) ? ir[e] : ""), a = et.get(e), o = a === void 0 || a.state === "finished" ? le.get(e) : void 0, s = a?.state === "waiting" ? df(a, r) : null, c = a ? sp(a, Z, r) : null;
							return /* @__PURE__ */ _("tr", {
								"data-state": a?.state,
								"data-testid": `factory-qa-stage-${e}`,
								children: [
									/* @__PURE__ */ g("td", {
										className: "ahk-nowrap",
										"data-label": r.qa.colStage,
										children: Q(r.stage, e)
									}),
									/* @__PURE__ */ g("td", {
										className: "ahk-mono ahk-f-cell-name",
										"data-label": r.qa.colRole,
										children: n || r.now.nothing
									}),
									/* @__PURE__ */ g("td", {
										className: "ahk-f-cell-now",
										"data-label": r.qa.colState,
										children: a ? /* @__PURE__ */ _(h, { children: [
											/* @__PURE__ */ g(sr, {
												name: a.state,
												table: r.qaStageState,
												tone: (t = a.state) === "finished" ? "ok" : t === "running" || t === "starting" ? "aim" : t === "failed" ? "warn" : t === "waiting" ? "plain" : "muted",
												testId: `factory-qa-stage-state-${e}`
											}),
											a.state === "failed" && a.status && a.status !== "failed" ? /* @__PURE__ */ g("div", {
												className: "ahk-f-sub",
												children: Q(r.runStatus, a.status)
											}) : null,
											s ? /* @__PURE__ */ _("div", {
												className: "ahk-f-why",
												"data-reason": a.waiting ?? void 0,
												"data-testid": `factory-qa-stage-why-${e}`,
												children: [s.what, s.unknown ? /* @__PURE__ */ g("div", {
													className: "ahk-mono",
													children: a.waiting
												}) : null]
											}) : null
										] }) : /* @__PURE__ */ g("span", {
											className: "ahk-f-sub",
											children: r.now.nothing
										})
									}),
									/* @__PURE__ */ g("td", {
										className: "ahk-f-cell-when",
										"data-label": r.qa.colStarted,
										"data-testid": `factory-qa-stage-started-${e}`,
										children: (a && op(a, i)) ?? r.now.nothing
									}),
									/* @__PURE__ */ g("td", {
										className: "ahk-nowrap",
										"data-label": r.qa.colElapsed,
										"data-testid": `factory-qa-stage-elapsed-${e}`,
										children: c ?? r.now.nothing
									}),
									/* @__PURE__ */ g("td", {
										className: "ahk-nowrap",
										"data-label": r.qa.colAttempt,
										"data-testid": `factory-qa-stage-attempt-${e}`,
										children: a && a.attempt > 0 ? String(a.attempt) : r.now.nothing
									}),
									/* @__PURE__ */ g("td", {
										className: "ahk-nowrap",
										"data-label": r.qa.colVerdict,
										children: o ? /* @__PURE__ */ g("span", {
											className: "ahk-f-state",
											"data-tone": o.verdict === "READY" ? "ok" : "warn",
											"data-verdict": o.verdict,
											"data-testid": `factory-qa-stage-verdict-${e}`,
											children: Q(r.qaVerdict, o.verdict)
										}) : /* @__PURE__ */ g("span", {
											className: "ahk-f-sub",
											"data-testid": `factory-qa-stage-verdict-${e}`,
											children: r.qa.noSummary
										})
									}),
									/* @__PURE__ */ g("td", {
										className: "ahk-f-cell-summary",
										"data-label": r.qa.colSummary,
										"data-testid": `factory-qa-stage-summary-${e}`,
										children: o?.summary ? /* @__PURE__ */ g("bdi", {
											dir: "ltr",
											children: o.summary
										}) : /* @__PURE__ */ g("span", {
											className: "ahk-f-sub",
											children: r.qa.noSummary
										})
									})
								]
							}, e);
						}) })]
					})
				})]
			}),
			/* @__PURE__ */ _("div", {
				className: "ahk-card",
				children: [
					/* @__PURE__ */ g("h2", { children: r.qa.reportHeading }),
					G.kind !== "page" && u.report === "sending" ? /* @__PURE__ */ g("p", {
						className: "ahk-note",
						"data-testid": "factory-qa-detail-report-sending",
						children: r.qa.reportSending
					}) : null,
					G.kind !== "page" && u.report === "failed" ? /* @__PURE__ */ g("p", {
						className: "ahk-notice",
						"data-tone": "warn",
						role: "note",
						"data-testid": "factory-qa-detail-report-failed",
						children: r.qa.reportFailed(u.report_error)
					}) : null,
					u.has_report ? /* @__PURE__ */ g(dp, {
						of: "report",
						read: F,
						words: r,
						base: i
					}) : /* @__PURE__ */ g(M, {
						small: !0,
						"data-testid": "factory-qa-text-report",
						children: r.qa.noReport
					}),
					ae || G.tag ? /* @__PURE__ */ _("details", {
						className: "ahk-f-whole",
						onToggle: ({ currentTarget: { open: e } }) => k(e),
						"data-testid": "factory-qa-detail-whole-pr",
						children: [/* @__PURE__ */ _("summary", { children: [ae ? r.qa.prHeading : r.qa.tagHeading, I.hidden ? /* @__PURE__ */ _("span", {
							className: "ahk-warn",
							children: [" ", r.hidden.count(I.hidden)]
						}) : null] }), O ? /* @__PURE__ */ g(dp, {
							of: "pr",
							read: I,
							words: r,
							base: i
						}) : null]
					}) : null,
					/* @__PURE__ */ _("p", {
						className: "ahk-note",
						"data-testid": "factory-qa-detail-writes",
						children: [r.qa.writesNote, G.kind === "page" ? ` ${r.qa.pageWritesNothing}` : ""]
					})
				]
			}),
			/* @__PURE__ */ _("div", {
				className: "ahk-f-two",
				children: [/* @__PURE__ */ _("div", {
					className: "ahk-card",
					children: [
						/* @__PURE__ */ g("h2", { children: r.cost.heading }),
						/* @__PURE__ */ g("p", {
							className: "ahk-f-big",
							"data-testid": "factory-qa-detail-cost",
							children: ti(V, i)
						}),
						/* @__PURE__ */ g("p", {
							className: "ahk-note",
							children: [r.cost.turns(V.turns), r.cost.runs(V.runs_counted)].join(" · ")
						}),
						ni(B, V, r).map((e) => /* @__PURE__ */ g("p", {
							className: "ahk-note",
							"data-testid": "factory-qa-detail-cost-note",
							children: e
						}, e)),
						V.estimated > 0 ? /* @__PURE__ */ g("p", {
							className: "ahk-note",
							children: i.spend.estimatedNote(W(V.estimated, i))
						}) : null,
						/* @__PURE__ */ _("p", {
							className: "ahk-note",
							"data-testid": "factory-qa-detail-ceiling",
							children: [
								r.qa.ceilingSetting,
								" ",
								r.cost.ceilingNote
							]
						})
					]
				}), /* @__PURE__ */ _("div", {
					className: "ahk-card",
					children: [/* @__PURE__ */ g("h2", { children: r.qa.colTarget }), /* @__PURE__ */ _("dl", {
						className: "ahk-f-facts",
						"data-testid": "factory-qa-detail-facts",
						children: [
							/* @__PURE__ */ g("dt", { children: r.qa.colTarget }),
							/* @__PURE__ */ _("dd", { children: [Y, ae && B.title !== Y ? ` · ${B.title}` : ""] }),
							/* @__PURE__ */ g("dt", { children: r.qa.colHead }),
							/* @__PURE__ */ g("dd", {
								className: "ahk-mono",
								children: B.head
							}),
							/* @__PURE__ */ g("dt", { children: r.qa.base }),
							/* @__PURE__ */ g("dd", {
								className: "ahk-mono",
								children: B.base ? /* @__PURE__ */ g("span", {
									title: B.base,
									children: ii(B.base)
								}) : r.now.nothing
							}),
							/* @__PURE__ */ g("dt", { children: r.qa.startedBy }),
							/* @__PURE__ */ g("dd", { children: G.kind === "page" ? r.detail.who.page : G.kind === "tag" ? r.detail.who.github : /* @__PURE__ */ g("bdi", {
								dir: "ltr",
								children: G.created_by
							}) }),
							/* @__PURE__ */ g("dt", { children: r.qa.createdAt }),
							/* @__PURE__ */ g("dd", { children: ri(B.created_at, i) })
						]
					})]
				})]
			}),
			/* @__PURE__ */ g("div", {
				className: "ahk-card",
				children: /* @__PURE__ */ _("details", {
					open: !0,
					className: "ahk-f-history",
					"data-testid": "factory-qa-detail-history",
					children: [
						/* @__PURE__ */ g("summary", { children: r.detail.history }),
						/* @__PURE__ */ g("h2", { children: r.detail.runs }),
						/* @__PURE__ */ _("p", {
							className: "ahk-note",
							"data-testid": "factory-qa-detail-runs-folder",
							children: [
								r.detail.folder,
								": ",
								/* @__PURE__ */ g("span", {
									className: "ahk-mono",
									children: X
								})
							]
						}),
						B.runs.length ? /* @__PURE__ */ g("div", {
							className: "ahk-scroll",
							role: "region",
							"aria-label": r.detail.runs,
							tabIndex: 0,
							children: /* @__PURE__ */ _("table", {
								className: "ahk-table",
								"data-testid": "factory-qa-detail-runs",
								children: [/* @__PURE__ */ g("thead", { children: /* @__PURE__ */ _("tr", { children: [
									/* @__PURE__ */ g("th", {
										scope: "col",
										children: r.detail.runStage
									}),
									/* @__PURE__ */ g("th", {
										scope: "col",
										children: r.detail.runRole
									}),
									/* @__PURE__ */ g("th", {
										scope: "col",
										children: r.detail.runModel
									}),
									/* @__PURE__ */ g("th", {
										scope: "col",
										children: r.detail.runEffort
									}),
									/* @__PURE__ */ g("th", {
										scope: "col",
										children: r.detail.runStatus
									}),
									/* @__PURE__ */ g("th", {
										scope: "col",
										children: r.detail.runStarted
									}),
									/* @__PURE__ */ g("th", {
										scope: "col",
										className: "ahk-num",
										children: r.detail.runTook
									}),
									/* @__PURE__ */ g("th", {
										scope: "col",
										children: r.detail.runOutputs
									}),
									/* @__PURE__ */ g("th", {
										scope: "col",
										children: r.detail.runNote
									})
								] }) }), /* @__PURE__ */ g("tbody", { children: B.runs.map((e) => /* @__PURE__ */ _("tr", {
									"data-testid": `factory-qa-run-${e.id}`,
									children: [
										/* @__PURE__ */ _("td", {
											className: "ahk-nowrap",
											children: [Q(r.stage, e.stage), e.attempt > 1 ? /* @__PURE__ */ _("span", {
												className: "ahk-note",
												children: [
													" (",
													r.detail.runAttempt(e.attempt),
													")"
												]
											}) : null]
										}),
										/* @__PURE__ */ g("td", {
											className: "ahk-mono ahk-f-cell-name",
											children: e.role
										}),
										/* @__PURE__ */ g("td", {
											className: "ahk-mono ahk-f-cell-name",
											children: e.model
										}),
										/* @__PURE__ */ g("td", {
											className: "ahk-mono ahk-f-cell-name",
											children: e.effort || r.now.nothing
										}),
										/* @__PURE__ */ g("td", {
											className: "ahk-nowrap",
											children: /* @__PURE__ */ g(sr, {
												name: e.status,
												table: r.runStatus,
												tone: si(e) ? "aim" : e.status === "finished" ? "ok" : [
													"failed",
													"timed_out",
													"blocked_on_approval",
													"lost"
												].includes(e.status) ? "warn" : "unknown"
											})
										}),
										/* @__PURE__ */ g("td", {
											className: "ahk-nowrap",
											children: ri(e.started_at, i)
										}),
										/* @__PURE__ */ g("td", {
											className: "ahk-num",
											children: e.ended_at === null && si(e) ? e.status === "starting" ? r.time.notYet : r.time.soFar(r.time.duration(Math.max(0, oe(e.started_at, null)))) : r.time.duration(Math.max(0, oe(e.started_at, e.ended_at)))
										}),
										/* @__PURE__ */ g("td", {
											className: "ahk-mono ahk-f-cell-files",
											children: /* @__PURE__ */ g(oi, {
												texts: e.outputs ?? [],
												by: ", "
											})
										}),
										/* @__PURE__ */ g("td", {
											className: "ahk-f-cell-text",
											children: e.note && e.note !== "ended with its outputs in form" ? /* @__PURE__ */ g(oa, {
												text: e.note,
												words: r
											}) : null
										})
									]
								}, e.id)) })]
							})
						}) : /* @__PURE__ */ g(M, {
							small: !0,
							"data-testid": "factory-qa-detail-runs",
							children: r.detail.runsNone
						}),
						/* @__PURE__ */ _("div", {
							className: "ahk-f-two",
							children: [/* @__PURE__ */ _("div", { children: [/* @__PURE__ */ g("h2", { children: r.detail.events }), B.events.length ? /* @__PURE__ */ g("ol", {
								className: "ahk-f-timeline",
								"data-testid": "factory-qa-detail-events",
								children: [...B.events].reverse().map((e, t) => /* @__PURE__ */ _("li", {
									"data-tone": ui(e.kind),
									children: [
										/* @__PURE__ */ g("span", {
											className: "ahk-f-sub",
											children: ri(e.at, i)
										}),
										" · ",
										/* @__PURE__ */ g("strong", { children: e.kind === "created" ? r.qa.eventCreated : Q(r.eventKind, e.kind) }),
										" · ",
										di(e.who, r)
									]
								}, `${e.at}-${e.kind}-${t}`))
							}) : /* @__PURE__ */ g(M, {
								small: !0,
								"data-testid": "factory-qa-detail-events",
								children: r.detail.eventsNone
							})] }), /* @__PURE__ */ _("div", { children: [/* @__PURE__ */ g("h2", { children: r.detail.outcomes }), U.length ? /* @__PURE__ */ g("ul", {
								className: "ahk-f-timeline",
								"data-testid": "factory-qa-detail-outcomes",
								children: U.map((e) => /* @__PURE__ */ _("li", {
									"data-tone": e.ok ? "ok" : "warn",
									children: [
										/* @__PURE__ */ g("span", {
											className: "ahk-f-sub",
											children: ri(e.at, i)
										}),
										" · ",
										Q(r.outcomes, e.code),
										" ",
										/* @__PURE__ */ g("span", {
											className: "ahk-mono",
											children: e.action_id
										})
									]
								}, e.action_id))
							}) : /* @__PURE__ */ g(M, {
								small: !0,
								"data-testid": "factory-qa-detail-outcomes",
								children: r.detail.outcomesNone
							})] })]
						})
					]
				})
			})
		]
	});
	function rt() {
		return /* @__PURE__ */ g(n, {
			onClick: (e) => {
				R.current = e.currentTarget, S(!0);
			},
			disabled: x,
			"data-testid": "factory-qa-detail-cancel",
			children: r.qa.cancel
		});
	}
}
// src/factory/QaForm.tsx
var tm = "ahk-f-qa-form-heading", nm = "ahk-f-qa-wrong";
function rm({ client: e, words: t, base: r, shown: i, status: a, onOpen: o, onStatus: s, focusField: c = 0 }) {
	let [u, d] = m(""), [f, h] = m(null), [v, y] = m(!1), [b, x] = m(null), [S, C] = m(!1), [w, T] = m(null), [E, D] = m(void 0), O = ao(), k = p(null);
	l(() => {
		c && k.current?.focus();
	}, [c]);
	let A = async (t) => {
		if (t.preventDefault(), S) return;
		x(null);
		let n = u.trim(), r = af(n);
		if (h(r), y(r !== null), r) return O.refused();
		C(!0);
		try {
			let t = await e.qaCreate({ target: n });
			T(t.action), D(void 0), O.sent();
		} catch (e) {
			x(e ?? /* @__PURE__ */ Error("unknown"));
		} finally {
			C(!1);
		}
	};
	return w ? /* @__PURE__ */ _("div", {
		className: "ahk-card",
		ref: O.card,
		tabIndex: -1,
		"data-testid": "factory-qa-form",
		children: [
			/* @__PURE__ */ g("h3", {
				id: tm,
				className: "ahk-f-qa-heading",
				children: t.qa.formHeading
			}),
			/* @__PURE__ */ g(lo, {
				client: e,
				action: w,
				words: t,
				base: r,
				shown: i,
				onStatus: s,
				onSettled: D,
				children: E === void 0 ? null : /* @__PURE__ */ _("div", {
					className: "ahk-foot",
					children: [E?.ok && E.qa_run_id ? /* @__PURE__ */ g(n, {
						primary: !0,
						onClick: () => o(E.qa_run_id),
						"data-testid": "factory-qa-form-open",
						children: t.qa.openNew
					}) : null, /* @__PURE__ */ g(n, {
						onClick: () => {
							T(null), D(void 0), d("");
						},
						"data-testid": "factory-qa-form-another",
						children: t.qa.another
					})]
				})
			}),
			/* @__PURE__ */ g(co, {
				status: a,
				words: t,
				where: "qa"
			})
		]
	}) : /* @__PURE__ */ _("form", {
		className: "ahk-card",
		ref: O.form,
		onSubmit: (e) => void A(e),
		"aria-labelledby": tm,
		"data-testid": "factory-qa-form",
		children: [
			/* @__PURE__ */ g("h3", {
				id: tm,
				className: "ahk-f-qa-heading",
				children: t.qa.formHeading
			}),
			/* @__PURE__ */ _("label", {
				className: "ahk-field",
				children: [
					t.qa.target,
					/* @__PURE__ */ g("input", {
						ref: k,
						type: "text",
						value: u,
						maxLength: 200,
						onChange: (e) => {
							d(e.target.value), y(!1);
						},
						...io(v && nm),
						"data-testid": "factory-qa-target"
					}),
					/* @__PURE__ */ g("span", {
						className: "ahk-note",
						children: t.qa.targetHint
					})
				]
			}),
			/* @__PURE__ */ g("p", {
				className: "ahk-note",
				"data-testid": "factory-qa-form-writes-nothing",
				children: t.qa.pageWritesNothing
			}),
			/* @__PURE__ */ g("p", {
				className: "ahk-notice ahk-f-qa-owner",
				role: "note",
				"data-testid": "factory-qa-runs-as-owner",
				children: t.qa.runsAsOwner
			}),
			/* @__PURE__ */ g(co, {
				status: a,
				words: t,
				where: "qa"
			}),
			/* @__PURE__ */ g(ro, {
				testId: "factory-qa-form-dock",
				words: t,
				messages: [f ? /* @__PURE__ */ g(N, {
					id: nm,
					"data-testid": "factory-qa-form-missing",
					children: t.qa[f]
				}) : null, b ? /* @__PURE__ */ g(N, {
					"data-testid": "factory-qa-form-error",
					children: ca(b, t, r)
				}) : null],
				children: /* @__PURE__ */ g(n, {
					primary: !0,
					type: "submit",
					busy: S,
					"aria-describedby": so(a, "qa"),
					"data-testid": "factory-qa-send",
					children: S ? t.qa.sending : t.qa.run
				})
			})
		]
	});
}
// src/factory/QaList.tsx
function im({ list: e, words: t, base: n, qaLabel: r, onOpen: i }) {
	let a = e.runs;
	return a.length === 0 ? /* @__PURE__ */ _(M, {
		"data-testid": "factory-qa-empty",
		children: [/* @__PURE__ */ g("p", { children: t.qa.empty }), /* @__PURE__ */ g("p", { children: t.qa.emptyNext(r) })]
	}) : /* @__PURE__ */ g("div", {
		className: "ahk-scroll",
		role: "region",
		"aria-label": t.qa.listHeading,
		tabIndex: 0,
		children: /* @__PURE__ */ _("table", {
			className: "ahk-table ahk-f-list ahk-f-qa-list",
			"data-testid": "factory-qa-table",
			children: [/* @__PURE__ */ g("thead", { children: /* @__PURE__ */ _("tr", { children: [
				/* @__PURE__ */ g("th", {
					scope: "col",
					children: t.qa.colTarget
				}),
				/* @__PURE__ */ g("th", {
					scope: "col",
					children: t.qa.colHead
				}),
				/* @__PURE__ */ g("th", {
					scope: "col",
					children: t.qa.colState
				}),
				/* @__PURE__ */ g("th", {
					scope: "col",
					children: t.qa.colVerdict
				}),
				/* @__PURE__ */ g("th", {
					scope: "col",
					className: "ahk-num",
					children: t.qa.colCost
				}),
				/* @__PURE__ */ g("th", {
					scope: "col",
					children: t.qa.colWhen
				})
			] }) }), /* @__PURE__ */ g("tbody", { children: a.map((r, a) => {
				let { run: o, cost: s } = r, c = o.attention, l = c && Object.hasOwn(t.attention, c.reason) ? t.attention[c.reason] : null, u = sf(o, t), d = of(o, t), f = o.title && o.title !== d && o.title !== o.source.tag && o.title !== o.source.ref;
				return /* @__PURE__ */ _("tr", {
					className: "ahk-f-row",
					"data-attention": c ? "true" : void 0,
					"data-testid": `factory-qa-row-${o.id}`,
					children: [
						/* @__PURE__ */ _("td", {
							className: "ahk-f-cell-title",
							children: [
								/* @__PURE__ */ _("button", {
									type: "button",
									className: "ahk-rowbtn ahk-f-title",
									onClick: () => i(o.id),
									title: o.title,
									"aria-label": t.qa.openTitle(f ? `${d} ${o.title}` : d),
									"data-testid": `factory-qa-open-${o.id}`,
									children: [/* @__PURE__ */ g("span", {
										"data-testid": `factory-qa-target-${o.id}`,
										children: d
									}), f ? /* @__PURE__ */ _("span", {
										className: "ahk-f-sub ahk-f-qa-title",
										children: [" ", o.title]
									}) : null]
								}),
								/* @__PURE__ */ _("div", {
									className: "ahk-f-sub",
									children: [
										t.list.source,
										": ",
										/* @__PURE__ */ g("span", {
											"data-testid": `factory-qa-source-${o.id}`,
											children: Q(t.qaSource, o.source.kind)
										}),
										o.source.url ? /* @__PURE__ */ _(h, { children: [" · ", /* @__PURE__ */ g(ai, {
											href: o.source.url,
											words: t,
											testId: `factory-qa-link-${o.id}`,
											children: t.qa.openTarget
										})] }) : null
									]
								}),
								/* @__PURE__ */ g(np, {
									run: o,
									board: uf(o, r.board, r.stages),
									now: e.now,
									words: t,
									testId: `factory-qa-marks-${o.id}`
								}),
								/* @__PURE__ */ g(ip, {
									run: o,
									now: e.now,
									words: t,
									base: n,
									testId: `factory-qa-moved-${o.id}`
								})
							]
						}),
						/* @__PURE__ */ g("td", {
							className: "ahk-mono ahk-nowrap",
							title: o.head,
							"data-testid": `factory-qa-head-${o.id}`,
							children: rf(o.head)
						}),
						/* @__PURE__ */ _("td", {
							className: "ahk-f-cell-now",
							children: [/* @__PURE__ */ g(sr, {
								name: o.state,
								table: t.qaState,
								tone: or(o.state),
								testId: `factory-qa-state-${o.id}`
							}), c ? /* @__PURE__ */ _("div", {
								className: "ahk-f-why",
								"data-testid": `factory-qa-attention-${o.id}`,
								children: [
									/* @__PURE__ */ g("span", {
										className: "ahk-warn",
										children: l ? l.what : t.attentionUnknown.what
									}),
									l ? null : /* @__PURE__ */ g("div", {
										className: "ahk-mono",
										children: c.reason
									}),
									sa(c) ? /* @__PURE__ */ g("div", {
										className: "ahk-note",
										children: /* @__PURE__ */ g(oa, {
											text: c.detail,
											words: t,
											base: n
										})
									}) : null
								]
							}) : null]
						}),
						/* @__PURE__ */ g("td", {
							className: "ahk-nowrap",
							children: /* @__PURE__ */ g("span", {
								className: "ahk-f-state",
								"data-tone": u.tone,
								"data-verdict": o.verdict ?? void 0,
								"data-testid": `factory-qa-verdict-${o.id}`,
								children: u.text
							})
						}),
						/* @__PURE__ */ g("td", {
							className: "ahk-num ahk-f-cell-cost",
							"data-testid": `factory-qa-cost-${o.id}`,
							children: ti(s, n)
						}),
						/* @__PURE__ */ g("td", {
							className: "ahk-nowrap ahk-f-sub",
							"data-testid": `factory-qa-when-${o.id}`,
							children: ri(o.updated_at, n)
						})
					]
				}, `${o.id}-${a}`);
			}) })]
		})
	});
}
// src/factory/QaPage.tsx
var am = "ahk-f-qa-form";
function om({ client: e, words: t, base: r, shown: i, onOpen: a, onStatus: o }) {
	let [s, c] = m(null), [l, u] = m(null), [d, f] = m(!1), [p, v] = m(!1), [y, b] = m(0), x = ua(), S = async () => {
		let t = x();
		f(!0);
		try {
			let n = await e.qa();
			if (!t()) return;
			c({
				...n,
				runs: (n.runs ?? []).map(cp)
			}), u(null);
		} catch (e) {
			t() && u(e ?? /* @__PURE__ */ Error("unknown"));
		} finally {
			f(!1);
		}
	};
	la(i, S, [e]);
	let C = da(e, i), w = to(e, i && s?.runs.length === 0);
	return /* @__PURE__ */ _(ee, {
		"data-testid": "factory-qa",
		title: t.qa.heading,
		intro: t.qa.intro,
		actions: /* @__PURE__ */ _(h, { children: [/* @__PURE__ */ g(n, {
			onClick: () => void S(),
			busy: d,
			"data-testid": "factory-qa-reload",
			children: r.reload
		}), /* @__PURE__ */ g(n, {
			primary: !0,
			onClick: () => {
				p || b((e) => e + 1), v((e) => !e);
			},
			"aria-expanded": p,
			"aria-controls": am,
			"data-testid": "factory-qa-run",
			children: t.qa.formHeading
		})] }),
		supplement: s ? /* @__PURE__ */ _("p", {
			className: "ahk-note",
			"data-testid": "factory-qa-refreshed",
			children: [
				t.list.refreshed(K(s.now, r)),
				" · ",
				t.list.autoRefresh
			]
		}) : null,
		children: [
			/* @__PURE__ */ g(no, {
				status: C,
				words: t,
				onStatus: o
			}),
			/* @__PURE__ */ g(ap, {
				status: C,
				now: s?.now ?? null,
				words: t,
				base: r,
				testId: "factory-qa-pulse",
				banner: !0
			}),
			y > 0 ? /* @__PURE__ */ g("div", {
				id: am,
				hidden: !p,
				"data-testid": "factory-qa-form-box",
				children: /* @__PURE__ */ g(rm, {
					client: e,
					words: t,
					base: r,
					shown: i && p,
					status: C,
					onOpen: a,
					onStatus: o,
					focusField: y
				})
			}) : null,
			/* @__PURE__ */ _("div", {
				className: "ahk-card",
				children: [
					/* @__PURE__ */ g("h3", {
						className: "ahk-f-qa-heading",
						children: t.qa.listHeading
					}),
					l ? /* @__PURE__ */ g(N, {
						"data-testid": "factory-qa-error",
						children: ca(l, t, r)
					}) : null,
					!s && !l ? /* @__PURE__ */ g(j, { children: r.loading }) : null,
					s ? /* @__PURE__ */ g(im, {
						list: s,
						words: t,
						base: r,
						qaLabel: w?.labels?.qa_trigger || null,
						onOpen: a
					}) : null
				]
			})
		]
	});
}
// src/factory/styles.ts
var sm = "\n.ahk-f-about { margin: 0 0 12px; font-size: 13px; color: var(--ahk-quiet); }\n.ahk-f-about > summary { width: fit-content; padding: 4px 0; cursor: pointer; }\n.ahk-f-about > summary:hover { color: var(--text-strong, var(--text)); }\n.ahk-f-about > summary:focus-visible { outline: 2px solid var(--accent); outline-offset: 2px; border-radius: 2px; }\n.ahk-f-about > p { margin: 8px 0 0; }\n.ahk-f-head { display: flex; flex-wrap: wrap; align-items: center; gap: 8px 16px; margin: 0 0 12px; }\n.ahk-f-head h2 { margin: 0; font-size: 15px; color: var(--text-strong, var(--text)); }\n.ahk-f-head > .ahk-grow { flex-basis: 240px; }\n.ahk-f-stack { display: grid; gap: 16px; }\n.ahk-f-unitrow { display: grid; grid-template-columns: auto minmax(0, 1fr) auto; gap: 4px 12px; align-items: start; margin-bottom: 8px; }\n.ahk-f-unitrow:last-child { margin-bottom: 0; }\n.ahk-f-two { display: grid; grid-template-columns: repeat(auto-fit, minmax(min(280px, 100%), 1fr)); gap: 16px; align-items: start; }\n.ahk-f-two > * { min-width: 0; }\n.ahk-f-title { font-weight: 600; color: var(--text-strong, var(--text)); overflow-wrap: anywhere; display: -webkit-box; -webkit-line-clamp: 2; -webkit-box-orient: vertical; overflow: hidden; }\n.ahk-f-sub { font-size: 12px; color: var(--ahk-quiet); }\n.ahk-f-link { color: var(--accent); text-decoration: underline; text-underline-offset: 3px; overflow-wrap: anywhere; }\n.ahk-f-link:hover { color: var(--text-strong, var(--text)); }\n.ahk-f-link:focus-visible { outline: 2px solid var(--accent); outline-offset: 2px; border-radius: 2px; }\n.ahk-f-state { display: inline-block; padding: 2px 10px; border-radius: 999px; border: 1px solid var(--ahk-line); font-size: 12px; font-weight: 500; white-space: nowrap; background: var(--ahk-inset); color: var(--text); }\n.ahk-f-state[data-tone=\"ok\"] { border-color: var(--ok, var(--border-strong, var(--border))); color: var(--ahk-good); }\n.ahk-f-state[data-tone=\"warn\"] { border-color: var(--danger); color: var(--ahk-bad); background: color-mix(in srgb, var(--danger) 10%, var(--ahk-inset)); }\n.ahk-f-state[data-tone=\"aim\"] { border-color: var(--accent); color: var(--text-strong, var(--text)); background: var(--accent-subtle); }\n.ahk-f-state[data-tone=\"muted\"] { color: var(--ahk-quiet); }\n.ahk-f-state[data-tone=\"unknown\"] { border-style: dashed; color: var(--ahk-quiet); font-family: var(--mono, monospace); }\n.ahk-f-steps { display: flex; align-items: center; gap: 0; margin: 0; padding: 0; list-style: none; }\n.ahk-f-steps[data-size=\"large\"] { flex-wrap: wrap; row-gap: 6px; }\n.ahk-f-steps li { position: relative; display: flex; align-items: center; }\n.ahk-f-steps li + li::before { content: \"\"; display: block; width: 8px; height: 2px; background: var(--ahk-line); }\n.ahk-f-steps li[data-done=\"true\"] + li::before { background: var(--ok, var(--accent)); }\n.ahk-f-step { display: block; width: 10px; height: 10px; border-radius: 999px; border: 2px solid var(--border-strong, var(--border)); background: var(--ahk-card); box-sizing: border-box; }\n.ahk-f-steps[data-size=\"large\"] .ahk-f-step { width: 14px; height: 14px; }\n.ahk-f-steps[data-size=\"large\"] li + li::before { width: 28px; }\nli[data-done=\"true\"] > .ahk-f-step { border-color: var(--ok, var(--accent)); background: var(--ok, var(--accent)); }\nli[data-current=\"true\"] > .ahk-f-step { border-color: var(--accent); background: var(--accent); box-shadow: 0 0 0 3px var(--accent-subtle); }\nli[data-moving=\"true\"] > .ahk-f-step { animation: ahk-f-pulse 1.8s ease-out infinite; }\nli[data-idle=\"true\"] > .ahk-f-step { border-color: var(--border-strong, var(--border)); background: var(--ahk-card); box-shadow: none; }\nli[data-failed=\"true\"] > .ahk-f-step { border-color: var(--danger); background: var(--danger); }\nli[data-off=\"true\"] > .ahk-f-step { border-color: var(--muted); background: var(--muted); }\n.ahk-f-nowline { display: flex; flex-wrap: wrap; gap: 2px 16px; margin: 6px 0; }\n.ahk-f-nowline:empty { display: none; }\n.ahk-card .ahk-f-nowline > p { margin: 0; }\n.ahk-card .ahk-f-lead { margin: 0; }\n.ahk-f-tab .ahk-f-startnote { margin-top: 12px; }\n.ahk-f-stepname { margin-left: 6px; font-size: 12px; color: var(--ahk-quiet); white-space: nowrap; }\nli[data-current=\"true\"] > .ahk-f-stepname { color: var(--text-strong, var(--text)); font-weight: 600; }\n.ahk-f-unit { display: flex; align-items: center; gap: 8px; margin: 2px 0; font-size: 12px; white-space: nowrap; }\n.ahk-f-unit .ahk-mono { min-width: 22px; }\n.ahk-f-unit .ahk-f-steps { min-width: 154px; }\n.ahk-table td.ahk-f-cell-title { min-width: 140px; }\n.ahk-table td.ahk-f-cell-now { min-width: 180px; max-width: 280px; }\n.ahk-f-why { margin-top: 4px; }\n.ahk-card .ahk-f-turns { margin: 0 0 10px; font-size: 14px; font-weight: 600; color: var(--text-strong, var(--text)); }\n.ahk-f-turn { display: inline-block; padding: 1px 6px; border: 1px solid var(--accent); border-radius: 3px; background: var(--accent-subtle); color: var(--text-strong, var(--text)); font-size: 12px; font-weight: 700; white-space: nowrap; }\n.ahk-table td.ahk-f-cell-text { min-width: 140px; }\n.ahk-table td.ahk-f-cell-name { overflow-wrap: normal; }\n.ahk-table td.ahk-f-cell-files { min-width: 190px; }\n.ahk-table td.ahk-f-cell-cost { min-width: 106px; }\n.ahk-table td.ahk-f-cell-cost .ahk-note { white-space: normal; max-width: 150px; margin-left: auto; text-wrap: balance; word-break: keep-all; overflow-wrap: anywhere; }\n.ahk-f-list th:first-child, .ahk-f-list td:first-child { padding-left: 10px; }\n.ahk-f-row[data-attention=\"true\"] td { background: color-mix(in srgb, var(--danger) 7%, var(--ahk-card)); color: var(--text); }\n.ahk-f-row[data-attention=\"true\"] td:first-child { box-shadow: inset 3px 0 0 var(--danger); }\n.ahk-f-row[data-approval=\"true\"] td:first-child { box-shadow: inset 3px 0 0 var(--accent); }\n.ahk-f-attention { border: 1px solid var(--danger); border-radius: 12px; padding: 14px 16px; background: color-mix(in srgb, var(--danger) 8%, var(--ahk-card)); color: var(--text); }\n.ahk-f-attention h3 { margin: 0 0 6px; font-size: 14px; color: var(--ahk-bad); font-weight: 600; }\n.ahk-f-attention > .ahk-foot + p { margin-top: 12px; }\n.ahk-f-approve { margin-top: 12px; border: 1px solid var(--accent); border-radius: 12px; padding: 14px 16px; background: var(--accent-subtle); color: var(--text); }\n.ahk-f-approve h3 { margin: 0 0 6px; font-size: 14px; color: var(--text-strong, var(--text)); font-weight: 600; }\n.ahk-f-approve:focus { outline: 2px solid var(--accent); outline-offset: 2px; }\n.ahk-f-planhead { margin: 18px 0 4px; padding-top: 14px; border-top: 1px solid var(--ahk-line); }\n.ahk-f-tab .ahk-pre.ahk-f-text { max-height: min(60vh, 460px); white-space: break-spaces; }\n.ahk-f-text:focus-visible, .ahk-f-says:focus-visible { outline: 2px solid var(--accent); outline-offset: 2px; }\n.ahk-f-start { position: relative; }\n.ahk-f-start:focus { outline: none; }\n.ahk-f-start .ahk-f-approve .ahk-note, .ahk-f-start .ahk-f-approve dt { color: var(--text); }\n.ahk-f-start > .ahk-notice, .ahk-f-approve > .ahk-notice, .ahk-f-says > .ahk-notice { margin: 12px 0 0; }\n.ahk-f-says { border-radius: 8px; }\n.ahk-f-whole { margin-top: 12px; }\n.ahk-f-whole > summary { cursor: pointer; font-size: 13px; color: var(--text); }\n.ahk-f-whole > summary + * { margin-top: 8px; }\n.ahk-f-history > summary { box-sizing: border-box; min-height: 32px; padding: 5px 0; cursor: pointer; font-size: 15px; color: var(--text-strong, var(--text)); }\n.ahk-f-history > summary:focus-visible { outline: 2px solid var(--accent); outline-offset: 2px; border-radius: 2px; }\n.ahk-f-history h2 { margin: 12px 0 8px; font-size: 14px; }\n.ahk-f-history .ahk-f-two { margin-top: 8px; }\n.ahk-f-before { margin: 0 0 12px; border: 1px solid var(--ahk-line); border-radius: 12px; padding: 12px 16px; background: var(--ahk-inset); color: var(--text); font-size: 13px; }\n.ahk-f-before > summary { cursor: pointer; font-size: 14px; font-weight: 600; color: var(--text-strong, var(--text)); }\n.ahk-f-points { margin: 4px 0; padding-left: 20px; list-style: disc; font-size: 13px; }\n.ahk-f-points li { margin: 2px 0; }\n.ahk-f-ask { margin-top: 4px; font-size: 12px; font-weight: 600; color: var(--text-strong, var(--text)); }\n.ahk-page .ahk-f-fixed { font-size: 13px; color: var(--text); }\n.ahk-f-wait { margin-top: 12px; border: 1px dashed var(--accent); border-radius: 12px; padding: 12px 16px; background: var(--ahk-inset); color: var(--text); }\n.ahk-f-wait h3 { margin: 0 0 4px; font-size: 13px; color: var(--text-strong, var(--text)); }\n.ahk-f-wait[data-dead=\"true\"] { border: 1px solid var(--danger); }\n.ahk-f-wait[data-dead=\"true\"] h3, .ahk-f-tab .ahk-warn { color: var(--ahk-bad); }\n.ahk-f-facts { display: grid; grid-template-columns: fit-content(45%) minmax(0, 1fr); gap: 4px 16px; margin: 8px 0; font-size: 13px; }\n.ahk-f-facts dt { color: var(--ahk-quiet); font-size: 12px; }\n.ahk-f-facts dd { margin: 0; overflow-wrap: anywhere; color: var(--text); }\n.ahk-f-timeline { margin: 0; padding: 0; list-style: none; border-left: 2px solid var(--ahk-line); }\n.ahk-f-timeline li { position: relative; padding: 2px 0 8px 14px; font-size: 13px; }\n.ahk-f-timeline li::before { content: \"\"; position: absolute; left: -6px; top: 8px; width: 10px; height: 10px; border-radius: 999px; background: var(--ahk-card); border: 2px solid var(--border-strong, var(--border)); box-sizing: border-box; }\n.ahk-f-timeline li[data-tone=\"warn\"]::before { border-color: var(--danger); background: var(--danger); }\n.ahk-f-timeline li[data-tone=\"ok\"]::before { border-color: var(--ok, var(--accent)); background: var(--ok, var(--accent)); }\n.ahk-f-group ~ .ahk-f-group { margin-top: 20px; padding-top: 16px; border-top: 1px solid var(--ahk-line); }\n.ahk-f-group > h3 { margin: 0 0 4px; font-size: 14px; font-weight: 600; color: var(--text-strong, var(--text)); overflow-wrap: anywhere; }\n.ahk-f-group + .ahk-f-before { margin-top: 12px; }\n.ahk-f-tab .ahk-card:focus-visible { outline: 2px solid var(--accent); outline-offset: 2px; }\n.ahk-f-tab .ahk-card[tabindex] { scroll-margin-top: 12px; }\n.ahk-f-tab .ahk-card > .ahk-dock { margin: 16px -18px -16px; padding: 10px 18px; border-radius: 0 0 11px 11px; }\n.ahk-f-form { display: grid; grid-template-columns: repeat(auto-fit, minmax(min(240px, 100%), 1fr)); gap: 4px 20px; }\n.ahk-f-form .ahk-field { margin-top: 8px; }\n.ahk-f-tab .ahk-field > input[type=\"text\"], .ahk-f-tab .ahk-field > input[type=\"number\"] { margin-left: 0; }\n.ahk-f-tab .ahk-scroll { position: relative; }\n.ahk-f-tab .ahk-mono, .ahk-f-tab strong { unicode-bidi: isolate; }\n.ahk-f-stopped { display: flex; flex-wrap: wrap; align-items: center; gap: 8px 16px; margin: 0 0 12px; }\n.ahk-f-panel:focus { outline: none; }\n.ahk-card .ahk-f-big { font-size: 22px; font-weight: 700; letter-spacing: -0.01em; color: var(--text-strong, var(--text)); }\n.ahk-card .ahk-f-big[data-tone=\"warn\"] { color: var(--ahk-bad); }\n.ahk-card .ahk-f-big[data-tone=\"ok\"] { color: var(--ahk-good); }\n.ahk-card .ahk-f-qa-heading { margin: 0 0 8px; font-size: 15px; font-weight: 600; color: var(--text-strong, var(--text)); }\n.ahk-f-qa-title { font-weight: 400; }\n.ahk-f-tab .ahk-f-qa-owner { margin: 12px 0 0; }\n.ahk-f-check { flex-direction: row; align-items: center; gap: 8px; font-size: 13px; color: var(--text); }\n.ahk-page .ahk-f-check > input[type=\"checkbox\"] { width: auto; margin: 0; accent-color: var(--accent); }\n.ahk-table td.ahk-f-cell-summary { min-width: 220px; white-space: normal; }\n.ahk-table.ahk-f-qa-stages td.ahk-f-cell-now { min-width: 130px; }\n.ahk-table.ahk-f-qa-stages td.ahk-f-cell-when { min-width: 104px; white-space: normal; overflow-wrap: normal; }\n.ahk-table.ahk-f-qa-stages td.ahk-f-cell-summary { min-width: 160px; }\n.ahk-table.ahk-f-qa-stages .ahk-f-why { white-space: normal; }\n.ahk-table.ahk-f-qa-list td.ahk-f-cell-title { min-width: 250px; }\n.ahk-f-marks { display: flex; flex-wrap: wrap; gap: 2px 10px; margin: 6px 0 0; padding: 0; list-style: none; font-size: 12px; line-height: 18px; color: var(--ahk-quiet); }\n.ahk-f-marks li { display: inline-flex; align-items: center; gap: 4px; white-space: nowrap; }\n.ahk-f-mark-glyph { display: inline-block; min-width: 12px; text-align: center; font-weight: 700; color: var(--ahk-quiet); }\n.ahk-f-mark-says { padding: 0 5px; border-radius: 999px; border: 1px solid var(--ahk-line); background: var(--ahk-inset); color: var(--text); }\n.ahk-f-marks li[data-state=\"not_yet\"] { color: var(--ahk-quiet); }\n.ahk-f-marks li[data-state=\"waiting\"] { color: var(--text); }\n.ahk-f-marks li[data-state=\"waiting\"] > .ahk-f-mark-says { border-style: dashed; background: var(--ahk-card); color: var(--ahk-quiet); }\n.ahk-f-marks li[data-state=\"starting\"], .ahk-f-marks li[data-state=\"running\"] { color: var(--text-strong, var(--text)); font-weight: 600; }\n.ahk-f-marks li[data-state=\"starting\"] > .ahk-f-mark-glyph, .ahk-f-marks li[data-state=\"running\"] > .ahk-f-mark-glyph { color: var(--accent); }\n.ahk-f-marks li[data-state=\"running\"] > .ahk-f-mark-says { border-color: var(--accent); background: var(--accent-subtle); color: var(--text-strong, var(--text)); }\n.ahk-f-marks li[data-state=\"finished\"] { color: var(--text); }\n.ahk-f-marks li[data-state=\"finished\"] > .ahk-f-mark-glyph { color: var(--ahk-good); }\n.ahk-f-marks li[data-state=\"finished\"][data-verdict=\"READY\"] > .ahk-f-mark-says { border-color: var(--ok, var(--border-strong, var(--border))); color: var(--ahk-good); }\n.ahk-f-marks li[data-state=\"finished\"][data-verdict=\"NOT-READY\"] > .ahk-f-mark-glyph, .ahk-f-marks li[data-state=\"failed\"] > .ahk-f-mark-glyph { color: var(--ahk-bad); }\n.ahk-f-marks li[data-state=\"finished\"][data-verdict=\"NOT-READY\"] > .ahk-f-mark-says, .ahk-f-marks li[data-state=\"failed\"] > .ahk-f-mark-says { border-color: var(--danger); color: var(--ahk-bad); background: color-mix(in srgb, var(--danger) 10%, var(--ahk-inset)); }\n.ahk-f-moved { margin-top: 4px; }\n.ahk-card .ahk-f-pulse { margin: 0; }\n.ahk-f-tab .ahk-f-pulse[data-alive=\"false\"] { font-weight: 600; }\n.ahk-f-now { margin: 8px 0; padding: 10px 14px; border: 1px solid var(--ahk-line); border-radius: 10px; background: var(--ahk-inset); color: var(--text); font-size: 13px; }\n.ahk-f-now h3 { margin: 0 0 4px; font-size: 13px; font-weight: 600; color: var(--text-strong, var(--text)); }\n.ahk-f-now p { margin: 4px 0 0; }\n.ahk-f-now ul { margin: 2px 0 0; padding-left: 20px; }\n.ahk-f-now li { margin: 2px 0; }\n@keyframes ahk-f-pulse { 0% { box-shadow: 0 0 0 3px var(--accent-subtle); } 50% { box-shadow: 0 0 0 6px var(--accent-subtle); } 100% { box-shadow: 0 0 0 3px var(--accent-subtle); } }\n@media (prefers-reduced-motion: reduce) { li[data-moving=\"true\"] > .ahk-f-step { animation: none; } }\n", cm = "\n@container ahk-page (max-width: 767px) {\n  .ahk-table.ahk-f-qa-list td.ahk-f-cell-title { min-width: 180px; }\n  .ahk-f-qa-stages, .ahk-f-qa-stages tbody, .ahk-f-qa-stages tr, .ahk-f-qa-stages td { display: block; }\n  .ahk-f-qa-stages thead { display: none; }\n  .ahk-f-qa-stages tr { padding: 8px 0; border-bottom: 1px solid var(--ahk-line); }\n  .ahk-table.ahk-f-qa-stages td { min-width: 0; padding: 2px 0; border-bottom: 0; white-space: normal; }\n  .ahk-f-qa-stages td::before { content: attr(data-label) \": \"; font-family: var(--font-body, inherit); color: var(--ahk-quiet); }\n}\n@container ahk-page (max-width: 639px) {\n  .ahk-table td.ahk-f-cell-title { min-width: 120px; }\n  .ahk-table td.ahk-f-cell-now { min-width: 150px; }\n  .ahk-f-headline > .ahk-grow { flex-basis: 100%; order: 1; }\n  .ahk-f-steps[data-size=\"large\"] .ahk-f-stepname { display: none; }\n  .ahk-f-steps[data-size=\"large\"] li + li::before { width: 7px; }\n  .ahk-f-plan, .ahk-f-plan tbody, .ahk-f-plan tr, .ahk-f-plan td { display: block; }\n  .ahk-f-plan thead { display: none; }\n  .ahk-f-plan tr { padding: 8px 0; border-bottom: 1px solid var(--ahk-line); }\n  .ahk-table.ahk-f-plan td { min-width: 0; padding: 2px 0; border-bottom: 0; white-space: normal; }\n  .ahk-f-plan td::before { content: attr(data-label) \": \"; font-family: var(--font-body, inherit); color: var(--ahk-quiet); }\n  .ahk-f-unitrow { grid-template-columns: auto minmax(0, 1fr); }\n  .ahk-f-unitrow > .ahk-f-since { grid-column: 2; white-space: normal; }\n}\n";
// src/factory/FactoryTab.tsx
function lm({ client: e, approvals: t = null, place: n, useWords: r, shown: i = !0 }) {
	let a = r(), o = ln(a), { page: s, opened: c, jumps: u, jump: d, open: f, openQa: h } = n, [v, y] = m(!1);
	s === "create" && !v && y(!0);
	let [b, x] = m(!1);
	s === "qa" && !b && x(!0);
	let S = s === "qa-detail" ? o.qa.detailHeading : o.pages[s], C = p(null);
	l(() => {
		u && C.current?.focus({ preventScroll: !0 });
	}, [u]);
	let w = () => d("status");
	return /* @__PURE__ */ _("div", {
		className: "ahk-f-tab",
		"data-testid": "factory-tab",
		children: [
			/* @__PURE__ */ g("style", { children: sm }),
			/* @__PURE__ */ g("style", { children: cm }),
			/* @__PURE__ */ _("details", {
				className: "ahk-f-about",
				"data-testid": "factory-about",
				children: [/* @__PURE__ */ g("summary", { children: o.about }), /* @__PURE__ */ g("p", { children: o.intro })]
			}),
			/* @__PURE__ */ _("div", {
				ref: C,
				tabIndex: -1,
				className: "ahk-f-panel",
				role: "region",
				"aria-label": S,
				"data-testid": "factory-panel",
				children: [
					s === "list" ? /* @__PURE__ */ g(ll, {
						client: e,
						words: o,
						base: a,
						shown: i,
						onOpen: f,
						onCreate: () => d("create"),
						onStatus: w
					}) : null,
					s === "detail" && c ? /* @__PURE__ */ g(sl, {
						client: e,
						approvals: t,
						words: o,
						base: a,
						id: c,
						shown: i,
						onBack: () => d("list"),
						onStatus: w
					}, c) : null,
					v ? /* @__PURE__ */ g("div", {
						hidden: s !== "create",
						children: /* @__PURE__ */ g(ec, {
							client: e,
							words: o,
							base: a,
							shown: i && s === "create",
							onOpen: f,
							onStatus: w
						})
					}) : null,
					b ? /* @__PURE__ */ g("div", {
						hidden: s !== "qa",
						children: /* @__PURE__ */ g(om, {
							client: e,
							words: o,
							base: a,
							shown: i && s === "qa",
							onOpen: h,
							onStatus: w
						})
					}) : null,
					s === "qa-detail" && c ? /* @__PURE__ */ g(em, {
						client: e,
						approvals: t,
						words: o,
						base: a,
						id: c,
						shown: i,
						onBack: () => d("qa"),
						onStatus: w
					}, c) : null,
					s === "settings" ? /* @__PURE__ */ g(ld, {
						client: e,
						words: o,
						base: a,
						shown: i,
						onStatus: w
					}) : null,
					s === "status" ? /* @__PURE__ */ g(tf, {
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
var um = [
	"list",
	"create",
	"qa",
	"settings",
	"status"
], dm = (e) => e === "detail" ? "list" : e === "qa-detail" ? "qa" : e;
function eh() {
	let [e, t] = m({
		page: "list",
		opened: null,
		jumps: 0
	}), n = f(() => ({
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
		})),
		openQa: (e) => t((t) => ({
			page: "qa-detail",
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
var th = "nothing-chosen", nh = {
	missing: "muted",
	unfinished: "warn",
	installed: "ok",
	changed: "warn"
}, rh = (e) => e === "missing" || e === "unfinished";
function ih({ client: e, onInstalled: i }) {
	let a = B(), [o, s] = m(null), [c, u] = m([]), [d, f] = m([]), [v, y] = m(null), [b, x] = m(null), [S, C] = m(!1), [T, E] = m(null), [D, k] = m(0), A = p(null), F = p(null), I = async () => {
		x(null);
		try {
			s(await e.kit());
		} catch (e) {
			x(e ?? /* @__PURE__ */ Error("unknown"));
		}
	};
	l(() => {
		I();
	}, [e]), l(() => {
		let t = !1;
		if (!c.length) y(null);
		else return e.plan(c).then((e) => {
			t || y(e);
		}).catch((e) => {
			t || x(e ?? /* @__PURE__ */ Error("unknown"));
		}), () => {
			t = !0;
		};
	}, [e, c]), l(() => {
		let e = A.current;
		if (!D || !e) return;
		e.scrollTop = 0;
		let t = e.closest(".ahk-dock"), n = document.activeElement;
		(!n || n === document.body || t.contains(n)) && (getComputedStyle(t).position !== "sticky" && e.scrollIntoView?.({ block: "start" }), e.focus({ preventScroll: !0 }));
	}, [D]);
	let L = (e) => {
		E(null), x(null), u(e);
	}, R = (e, t) => L((n) => t ? Array.from(/* @__PURE__ */ new Set([...n, e])) : n.filter((t) => t !== e)), te = () => {
		F.current?.scrollIntoView?.({ block: "start" }), F.current?.focus({ preventScroll: !0 });
	}, z = async () => {
		if (!c.length) x(th);
		else {
			C(!0), x(null);
			try {
				let t = await e.install(c, d.filter((e) => c.includes(e)));
				E(t), u([]), f([]), await I(), i();
			} catch (e) {
				x(e ?? /* @__PURE__ */ Error("unknown"));
			} finally {
				C(!1), k((e) => e + 1);
			}
		}
	}, V = v ?? [], H = new Set(V.map((e) => e.name)), U = c.length > 0 && v !== null && H.size === c.length && c.every((e) => H.has(e)), W = c.length > 0 && !U && !b, G = (e) => e.exists && !d.includes(e.name), K = U ? V.filter(G).length : 0, q = T?.failed ?? [], ne = q.filter((e) => e.other), re = Array.from(new Set(q.filter((e) => !e.other).map((e) => w(e.thrown, a).message))), J = (e) => q.some((t) => !t.stays && o?.find((e) => e.name === t.name)?.state === e), ie = b ? /* @__PURE__ */ g(N, {
		"data-testid": "kit-error",
		children: b === th ? a.kit.nothingChosen : w(b, a).message
	}) : null, Y = T && (T.written.length || T.skipped.length) ? T : null, ae = !!Y?.written.length, X = o ? /* @__PURE__ */ _(P, {
		"data-testid": "kit-dock",
		notice: /* @__PURE__ */ _("div", {
			ref: A,
			className: "ahk-dock-messages",
			"data-testid": "kit-messages",
			...ie || q.length || Y ? {
				tabIndex: 0,
				role: "group",
				"aria-label": a.kit.messages
			} : {},
			children: [
				ie,
				q.length ? /* @__PURE__ */ _(N, {
					"data-testid": "kit-failed",
					children: [
						/* @__PURE__ */ _("p", { children: [
							a.kit.failed,
							": ",
							q.map((e) => e.name).join(", ")
						] }),
						ne.map((e) => /* @__PURE__ */ _("p", { children: [
							/* @__PURE__ */ g("span", {
								className: "ahk-mono",
								children: e.name
							}),
							": ",
							a.kit.twin(e.other ?? "")
						] }, e.name)),
						re.map((e) => /* @__PURE__ */ g("p", { children: e }, e)),
						J("unfinished") ? /* @__PURE__ */ g("p", { children: a.kit.hintUnfinished }) : null,
						J("changed") ? /* @__PURE__ */ g("p", { children: a.kit.hintChanged }) : null
					]
				}) : null,
				Y ? /* @__PURE__ */ _("div", {
					className: "ahk-notice",
					"data-tone": "ok",
					role: "status",
					"data-testid": "kit-result",
					children: [
						/* @__PURE__ */ g("p", { children: a.kit.done }),
						/* @__PURE__ */ _("p", { children: [
							a.kit.written,
							": ",
							Y.written.length ? Y.written.map((e) => e.name).join(", ") : a.detail.none
						] }),
						/* @__PURE__ */ _("p", { children: [
							a.kit.skipped,
							": ",
							Y.skipped.length ? Y.skipped.map((e) => e.name).join(", ") : a.detail.none
						] }),
						ae ? /* @__PURE__ */ g("p", { children: a.kit.afterInstall }) : null
					]
				}) : null
			]
		}),
		children: [
			/* @__PURE__ */ g(n, {
				primary: !0,
				busy: S,
				disabled: !U,
				onClick: () => void z(),
				"data-testid": "kit-install",
				children: S ? a.kit.installing : a.kit.install
			}),
			/* @__PURE__ */ g("span", {
				className: "ahk-dock-count",
				"data-testid": "kit-count",
				children: a.kit.picked(c.length)
			}),
			W ? /* @__PURE__ */ g("span", {
				className: "ahk-note",
				children: a.loading
			}) : null,
			K ? /* @__PURE__ */ g("span", {
				className: "ahk-note",
				"data-testid": "kit-will-skip",
				children: a.kit.skipping(K)
			}) : null,
			c.length ? /* @__PURE__ */ g("button", {
				type: "button",
				className: "ahk-rowbtn",
				onClick: te,
				"data-testid": "kit-see-files",
				children: a.kit.seeFiles
			}) : null
		]
	}) : null;
	return /* @__PURE__ */ g(ee, {
		"data-testid": "kit-panel",
		title: a.kit.heading,
		intro: /* @__PURE__ */ _(h, { children: [/* @__PURE__ */ g("p", { children: a.kit.intro }), /* @__PURE__ */ g("p", {
			"data-testid": "kit-crew-note",
			children: a.kit.crewNote
		})] }),
		actions: o ? /* @__PURE__ */ g(n, {
			onClick: () => L(() => o.filter((e) => rh(e.state)).map((e) => e.name)),
			"data-testid": "kit-select-missing",
			children: o.some((e) => e.state === "unfinished") ? a.kit.selectToInstall : a.kit.selectMissing
		}) : null,
		dock: X,
		children: /* @__PURE__ */ _("div", {
			className: "ahk-card",
			children: [
				o ? null : ie,
				!o && !b ? /* @__PURE__ */ g(j, { children: a.loading }) : null,
				o ? /* @__PURE__ */ _(h, { children: [
					o.some((e) => e.state === "changed") ? /* @__PURE__ */ g("p", {
						className: "ahk-note",
						"data-testid": "kit-changed-why",
						children: a.kit.changedWhy
					}) : null,
					/* @__PURE__ */ _("div", {
						className: "ahk-kitsum",
						"data-testid": "kit-sum",
						children: [/* @__PURE__ */ _("span", { children: [
							a.kit.installed,
							" ",
							/* @__PURE__ */ g("strong", { children: o.filter((e) => !rh(e.state)).length }),
							" / ",
							o.length
						] }), /* @__PURE__ */ g("span", {
							className: "ahk-kitbar",
							"aria-hidden": "true",
							children: o.map((e) => /* @__PURE__ */ g("span", { "data-state": e.state }, e.name))
						})]
					}),
					/* @__PURE__ */ g("div", {
						className: "ahk-kitgrid",
						children: o.map((e) => /* @__PURE__ */ _("div", {
							className: "ahk-kitrow",
							"data-picked": c.includes(e.name) ? "true" : "false",
							"data-state": e.state,
							"data-testid": `kit-row-${e.name}`,
							children: [
								/* @__PURE__ */ _("div", {
									className: "ahk-kithead",
									children: [/* @__PURE__ */ _("label", {
										className: "ahk-kitpick",
										children: [
											/* @__PURE__ */ g("input", {
												type: "checkbox",
												checked: c.includes(e.name),
												onChange: (t) => R(e.name, t.target.checked),
												"aria-label": `${a.kit.select} ${e.name}`,
												"data-testid": `kit-pick-${e.name}`
											}),
											/* @__PURE__ */ g(O, { name: e.name }),
											/* @__PURE__ */ g("span", {
												className: "ahk-kitname",
												children: e.name
											})
										]
									}), /* @__PURE__ */ g(t, {
										variant: nh[e.state],
										"data-testid": `kit-state-${e.name}`,
										children: a.kit[e.state]
									})]
								}),
								/* @__PURE__ */ g("span", {
									className: "ahk-kitabout",
									children: e.description
								}),
								e.tools.length ? /* @__PURE__ */ g("span", {
									className: "ahk-kittools",
									"data-testid": `kit-tools-${e.name}`,
									children: e.tools.map((e) => /* @__PURE__ */ g("span", {
										className: "ahk-chip ahk-mono",
										children: e
									}, e))
								}) : null,
								rh(e.state) ? null : /* @__PURE__ */ _("label", {
									className: "ahk-note",
									children: [
										/* @__PURE__ */ g("input", {
											type: "checkbox",
											checked: d.includes(e.name),
											onChange: (t) => f((n) => t.target.checked ? [...n, e.name] : n.filter((t) => t !== e.name)),
											"data-testid": `kit-overwrite-${e.name}`
										}),
										" ",
										a.kit.overwrite
									]
								}),
								e.state === "unfinished" ? /* @__PURE__ */ g("span", {
									className: "ahk-note",
									"data-testid": `kit-hint-${e.name}`,
									children: a.kit.unfinishedHint
								}) : null,
								e.tools.some((e) => e.startsWith("@")) ? /* @__PURE__ */ g("span", {
									className: "ahk-note",
									"data-testid": `kit-crew-row-note-${e.name}`,
									children: a.kit.crewRowNote
								}) : null
							]
						}, e.name))
					}),
					/* @__PURE__ */ _("div", {
						className: "ahk-plan",
						children: [
							/* @__PURE__ */ g("h3", {
								ref: F,
								tabIndex: -1,
								children: a.kit.preview
							}),
							c.length ? null : /* @__PURE__ */ g(M, {
								small: !0,
								children: a.kit.previewEmpty
							}),
							W ? /* @__PURE__ */ g(j, { children: a.loading }) : null,
							V.map((e) => /* @__PURE__ */ _("details", {
								className: "ahk-planfile",
								"data-testid": `kit-plan-${e.name}`,
								children: [/* @__PURE__ */ _("summary", { children: [
									/* @__PURE__ */ g("span", {
										className: "ahk-mono",
										children: e.path
									}),
									" —",
									" ",
									e.exists ? `${a.kit.exists}: ${G(e) ? a.kit.willSkip : a.kit.overwrite}` : e.unfinished ? a.kit.willFill : a.kit.willWrite
								] }), /* @__PURE__ */ g(r, {
									content: `\`\`\`json
${e.content}
\`\`\``,
									readOnlyCode: !0
								})]
							}, e.name))
						]
					}),
					ae ? null : /* @__PURE__ */ g("p", {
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
}, ah = .52, oh = $.width - $.textX - $.textRight, sh = Math.floor(oh / (13 * ah)), ch = Math.floor(oh / (11 * ah)), lh = "…", uh = 2;
function dh(e) {
	let t = e.codePointAt(0) ?? 0;
	return t < 128 ? /[ijlI.,:;'!| ftr()[\]/\\-]/.test(e) ? 1 : /[mwMW@%&]/.test(e) ? 1.8 : /[A-Z]/.test(e) ? 1.4 : 1.1 : t >= 65377 && t <= 65439 ? 1 : 2;
}
function eg(e) {
	return e.replace(/\s+/g, " ").trim();
}
function tg(e) {
	let t = 0;
	for (let n of eg(e)) t += dh(n);
	return t;
}
function ng(e, t) {
	let n = eg(e);
	if (tg(n) <= t) return n;
	let r = t - uh, i = 0, a = "";
	for (let e of n) {
		let t = dh(e);
		if (i + t > r) break;
		i += t, a += e;
	}
	return a.trimEnd() + lh;
}
function rg(e, t) {
	return Number(t.state === "running") - Number(e.state === "running") || (ig(t.started) ?? -1e400) - (ig(e.started) ?? -1e400) || (e.id < t.id ? -1 : +(e.id > t.id));
}
function ig(e) {
	if (!e) return null;
	let t = Date.parse(e);
	return Number.isNaN(t) ? null : t;
}
function ag(e, t) {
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
function og(e, t) {
	let n = /* @__PURE__ */ new Map(), r = /* @__PURE__ */ new Map(), i = e.filter((t, n) => e.findIndex((e) => e.id === t.id) === n);
	if (!i.length) return {
		width: 0,
		height: 0,
		at: n,
		depth: r
	};
	let a = ag(i, t), o = /* @__PURE__ */ new Map(), s = [];
	for (let e of i) {
		let t = a.get(e.id);
		t === void 0 ? s.push(e) : o.set(t, [...o.get(t) ?? [], e]);
	}
	s.sort(rg);
	for (let e of o.values()) e.sort(rg);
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
var sg = 2e3, cg = 6e3, lg = 700, ug = [
	"running",
	"idle",
	"done"
];
function dg() {
	try {
		return typeof window < "u" && typeof window.matchMedia == "function" && window.matchMedia("(prefers-reduced-motion: reduce)").matches;
	} catch {
		return !1;
	}
}
function e_(e) {
	return e === "running" ? "ok" : e === "done" ? "muted" : "aim";
}
function t_({ state: e, cx: t, cy: n }) {
	return e === "running" ? /* @__PURE__ */ g("circle", {
		className: "ahk-mark",
		"data-mark": "running",
		cx: t,
		cy: n,
		r: 5
	}) : e === "idle" ? /* @__PURE__ */ g("circle", {
		className: "ahk-mark",
		"data-mark": "idle",
		cx: t,
		cy: n,
		r: 4.25
	}) : /* @__PURE__ */ g("path", {
		className: "ahk-mark",
		"data-mark": "done",
		d: `M ${t - 4.5} ${n + .5} L ${t - 1.25} ${n + 3.75} L ${t + 4.75} ${n - 3.5}`
	});
}
function n_({ client: e, project: r, shown: i, pollMs: a = sg, known: o, onOpen: s }) {
	let u = B(), [v, y] = m(null), [b, x] = m(null), [S, C] = m(null), [T, E] = m("recent"), [D] = m(dg), k = p(null), A = p(/* @__PURE__ */ new Map()), P = p(/* @__PURE__ */ new Map()), F = p(null), [, I] = m(0), L = p(null), R = () => typeof document > "u" || document.visibilityState !== "hidden", te = c(async () => {
		try {
			let t = await e.activity(r, k.current, T);
			k.current = t.now;
			let n = Date.now();
			for (let e of t.recent) A.current.set(e.to, n + cg);
			if (F.current) for (let e of t.nodes) F.current.has(e.id) || P.current.set(e.id, n + lg);
			F.current = new Set(t.nodes.map((e) => e.id));
			for (let e of [A.current, P.current]) for (let [t, r] of e) r <= n && e.delete(t);
			y(t), x(null);
		} catch (e) {
			x(e ?? /* @__PURE__ */ Error("unknown"));
		}
	}, [
		e,
		r,
		T
	]);
	l(() => {
		k.current = null, A.current.clear(), P.current.clear(), F.current = null, C(null), y(null);
	}, [r]), l(() => {
		P.current.clear(), F.current = null;
	}, [T]), l(() => {
		if (!i) return;
		let e = !1, t = () => {
			!e && R() && te();
		};
		t();
		let n = a > 0 ? window.setInterval(t, a) : 0, r = () => {
			document.visibilityState === "visible" && t();
		};
		document.addEventListener("visibilitychange", r);
		let o = a > 0 ? window.setInterval(() => I((e) => e + 1), 1e3) : 0;
		return () => {
			e = !0, n && window.clearInterval(n), o && window.clearInterval(o), document.removeEventListener("visibilitychange", r);
		};
	}, [
		i,
		te,
		a
	]), d(() => {
		for (let e of L.current?.querySelectorAll(".ahk-label, .ahk-sublabel") ?? []) e.removeAttribute("textLength"), e.removeAttribute("lengthAdjust"), typeof e.getComputedTextLength == "function" && e.getComputedTextLength() > oh && (e.setAttribute("textLength", String(oh)), e.setAttribute("lengthAdjust", "spacingAndGlyphs"));
	});
	let z = v?.nodes ?? [], V = v?.edges ?? [], U = f(() => og(z, V), [z, V]), W = f(() => new Map(z.map((e) => [e.id, e])), [z]), G = S ? W.get(S) ?? null : null, q = G && s && o?.has(G.agent) ? G.agent : "", ne = Date.now(), re = (e) => !D && (A.current.get(e) ?? 0) > ne, J = (e) => !D && (P.current.get(e) ?? 0) > ne, ie = v?.hidden ?? 0, Y = v?.total ?? z.length, ae = Math.max(1, Math.round((v?.window_seconds ?? 3600) / 60)), X = Math.max(1, Math.round((a > 0 ? a : sg) / 1e3));
	return /* @__PURE__ */ g(ee, {
		title: u.live.heading,
		intro: u.live.intro(X),
		actions: /* @__PURE__ */ _("div", {
			className: "ahk-seg",
			role: "group",
			"aria-label": u.live.showLabel,
			children: [/* @__PURE__ */ g("button", {
				type: "button",
				className: "ahk-segbtn",
				"aria-pressed": T === "recent",
				onClick: () => E("recent"),
				"data-testid": "live-show-recent",
				children: u.live.showRecent
			}), /* @__PURE__ */ g("button", {
				type: "button",
				className: "ahk-segbtn",
				"aria-pressed": T === "all",
				onClick: () => E("all"),
				"data-testid": "live-show-all",
				children: u.live.showAll
			})]
		}),
		children: /* @__PURE__ */ _("div", {
			className: "ahk-card",
			children: [
				b ? /* @__PURE__ */ g(N, { children: w(b, u).message }) : null,
				v ? /* @__PURE__ */ _("div", {
					className: "ahk-stats",
					children: [/* @__PURE__ */ g("ul", {
						className: "ahk-counts",
						"aria-label": u.live.countsLabel,
						"data-testid": "live-counts",
						children: ug.map((e) => {
							let t = v.counts?.[e] ?? 0;
							return /* @__PURE__ */ _("li", {
								className: "ahk-count",
								"data-state": e,
								"data-live": e === "running" && t > 0 ? "true" : void 0,
								"data-testid": `live-count-${e}`,
								children: [
									/* @__PURE__ */ _("span", {
										className: "ahk-count-label",
										children: [/* @__PURE__ */ g("svg", {
											className: "ahk-markicon",
											viewBox: "0 0 14 14",
											width: 14,
											height: 14,
											"aria-hidden": "true",
											children: /* @__PURE__ */ g(t_, {
												state: e,
												cx: 7,
												cy: 7
											})
										}), u.state[e]]
									}),
									" ",
									/* @__PURE__ */ g("strong", { children: t })
								]
							}, e);
						})
					}), /* @__PURE__ */ _("div", {
						className: "ahk-liveline",
						children: [/* @__PURE__ */ _("p", {
							className: "ahk-note",
							"data-testid": "live-scope",
							children: [T === "recent" ? u.live.recentHint(ae) : u.live.allHint(v.limit ?? z.length), ie > 0 ? /* @__PURE__ */ _("span", {
								"data-testid": "live-hidden",
								children: [" ", u.live.hidden(ie)]
							}) : null]
						}), /* @__PURE__ */ g("span", {
							className: "ahk-note",
							"data-testid": "live-updated",
							children: u.live.updatedAt(K(v.now, u))
						})]
					})]
				}) : null,
				!v && !b ? /* @__PURE__ */ g(j, { children: u.loading }) : null,
				/* @__PURE__ */ _("div", {
					className: "ahk-layout",
					children: [/* @__PURE__ */ _("div", {
						className: "ahk-graphcol",
						children: [
							v && z.length === 0 ? /* @__PURE__ */ g(M, {
								"data-testid": "live-empty",
								children: Y === 0 ? u.live.empty : /* @__PURE__ */ _(h, { children: [/* @__PURE__ */ g("p", { children: u.live.emptyRecent }), T === "recent" ? /* @__PURE__ */ g(n, {
									onClick: () => E("all"),
									"data-testid": "live-empty-show-all",
									children: u.live.emptyRecentAction
								}) : null] })
							}) : null,
							z.length > 0 ? /* @__PURE__ */ g("div", {
								className: "ahk-graphwrap",
								role: "group",
								"aria-label": u.live.frameLabel,
								tabIndex: 0,
								"data-testid": "live-frame",
								children: /* @__PURE__ */ _("svg", {
									ref: L,
									className: "ahk-graph",
									width: U.width,
									height: U.height,
									viewBox: `0 0 ${U.width} ${U.height}`,
									role: "group",
									"aria-label": u.live.heading,
									"data-testid": "live-graph",
									"data-reduced-motion": D ? "true" : void 0,
									children: [V.map((e) => {
										let t = U.at.get(e.from), n = U.at.get(e.to);
										return !t || !n ? null : /* @__PURE__ */ g("path", {
											className: re(e.to) ? "ahk-edge ahk-flow" : "ahk-edge",
											"data-live": W.get(e.to)?.state === "running" ? "true" : void 0,
											"data-testid": "live-edge",
											d: function(e, t) {
												let n = e.x + e.width, r = e.y + e.height / 2, i = t.x, a = t.y + t.height / 2, o = Math.max((i - n) / 2, 12);
												return `M ${n} ${r} C ${n + o} ${r}, ${i - o} ${a}, ${i} ${a}`;
											}(t, n)
										}, `${e.from}->${e.to}`);
									}), z.map((e) => {
										let t = U.at.get(e.id);
										if (!t) return null;
										let n = e.agent || e.label || e.id, r = function(e, t) {
											let n = t.kind[e.kind] ?? e.kind;
											return e.kind === "subagent" ? e.task_preview || n : e.label && e.label !== e.agent && e.label !== e.id ? e.label : n;
										}(e, u), i = e.state === "running", a = t.x + $.markX, o = t.y + t.height / 2, s = () => C(e.id);
										return /* @__PURE__ */ _("g", {
											className: J(e.id) ? "ahk-cardg ahk-appear" : "ahk-cardg",
											children: [
												/* @__PURE__ */ g("title", { children: `${n}
${r}` }),
												/* @__PURE__ */ g("rect", {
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
													"aria-label": `${u.live.select(n)}: ${u.kind[e.kind] ?? e.kind}, ${u.state[e.state]}`,
													"aria-current": S === e.id ? "true" : void 0,
													onClick: s,
													onKeyDown: (e) => {
														(e.key === "Enter" || e.key === " ") && (e.preventDefault(), s());
													}
												}),
												i && !D ? /* @__PURE__ */ g("circle", {
													className: "ahk-ring ahk-pulse",
													cx: a,
													cy: o,
													r: 5
												}) : null,
												/* @__PURE__ */ g(t_, {
													state: e.state,
													cx: a,
													cy: o
												}),
												/* @__PURE__ */ g("text", {
													className: "ahk-label",
													x: t.x + $.textX,
													y: t.y + $.labelY,
													children: ng(n, sh)
												}),
												/* @__PURE__ */ g("text", {
													className: "ahk-sublabel",
													x: t.x + $.textX,
													y: t.y + $.sublabelY,
													children: ng(r, ch)
												})
											]
										}, e.id);
									})]
								})
							}) : null,
							/* @__PURE__ */ _("ul", {
								className: "ahk-legend",
								"aria-label": u.live.legend,
								children: [
									ug.map((e) => /* @__PURE__ */ _("li", { children: [/* @__PURE__ */ g("svg", {
										className: "ahk-markicon",
										viewBox: "0 0 14 14",
										width: 14,
										height: 14,
										"aria-hidden": "true",
										children: /* @__PURE__ */ g(t_, {
											state: e,
											cx: 7,
											cy: 7
										})
									}), u.state[e]] }, e)),
									/* @__PURE__ */ g("li", { children: u.live.legendChat }),
									/* @__PURE__ */ g("li", { children: u.live.legendSub }),
									/* @__PURE__ */ g("li", { children: u.live.legendEdge })
								]
							}),
							D ? /* @__PURE__ */ g("p", {
								className: "ahk-note",
								children: u.live.reduced
							}) : null
						]
					}), /* @__PURE__ */ _("aside", {
						className: "ahk-card ahk-inset",
						"aria-live": "polite",
						"data-testid": "live-detail",
						children: [/* @__PURE__ */ _("div", {
							className: "ahk-agenthead",
							children: [
								G?.agent ? /* @__PURE__ */ g(O, { name: G.agent }) : null,
								/* @__PURE__ */ g("h2", { children: u.live.detail }),
								q ? /* @__PURE__ */ _(n, {
									onClick: () => s?.(q),
									"data-testid": "live-open-agent",
									children: [u.live.openAgent, /* @__PURE__ */ g("span", {
										className: "ahk-hidden",
										children: u.live.openAgentOf(q)
									})]
								}) : null
							]
						}), G ? /* @__PURE__ */ g(r_, {
							node: G,
							nodes: z,
							words: u
						}) : /* @__PURE__ */ g("p", {
							className: "ahk-muted",
							children: u.live.pickNode
						})]
					})]
				}),
				/* @__PURE__ */ _("details", {
					className: "ahk-live-tables",
					open: !0,
					hidden: z.length === 0,
					"data-testid": "live-tables",
					children: [/* @__PURE__ */ g("summary", { children: u.live.tableLabel }), /* @__PURE__ */ _("div", {
						className: "ahk-scroll",
						role: "region",
						"aria-label": u.live.tableLabel,
						tabIndex: 0,
						children: [/* @__PURE__ */ _("table", {
							className: "ahk-table ahk-pick",
							"aria-label": u.live.tableLabel,
							"data-testid": "live-table",
							children: [/* @__PURE__ */ g("thead", { children: /* @__PURE__ */ _("tr", { children: [
								/* @__PURE__ */ g("th", {
									scope: "col",
									children: u.list.name
								}),
								/* @__PURE__ */ g("th", {
									scope: "col",
									children: u.live.kind
								}),
								/* @__PURE__ */ g("th", {
									scope: "col",
									children: u.live.agent
								}),
								/* @__PURE__ */ g("th", {
									scope: "col",
									children: u.live.state
								}),
								/* @__PURE__ */ g("th", {
									scope: "col",
									children: u.live.started
								})
							] }) }), /* @__PURE__ */ g("tbody", { children: z.map((e) => /* @__PURE__ */ _("tr", {
								"aria-selected": S === e.id,
								children: [
									/* @__PURE__ */ g("td", { children: /* @__PURE__ */ g("button", {
										type: "button",
										className: "ahk-rowbtn",
										onClick: () => C(e.id),
										"aria-current": S === e.id ? "true" : void 0,
										"data-testid": `live-row-${e.id}`,
										children: e.label
									}) }),
									/* @__PURE__ */ g("td", {
										className: "ahk-nowrap",
										children: u.kind[e.kind] ?? e.kind
									}),
									/* @__PURE__ */ _("td", { children: [e.agent ? /* @__PURE__ */ g(O, {
										name: e.agent,
										size: "small"
									}) : null, e.agent] }),
									/* @__PURE__ */ g("td", {
										className: "ahk-nowrap",
										children: /* @__PURE__ */ g(t, {
											variant: e_(e.state),
											children: u.state[e.state]
										})
									}),
									/* @__PURE__ */ g("td", {
										className: "ahk-nowrap",
										children: H(e.started, u)
									})
								]
							}, e.id)) })]
						}), V.length ? /* @__PURE__ */ _("table", {
							className: "ahk-table",
							"aria-label": u.live.edgesLabel,
							children: [/* @__PURE__ */ g("thead", { children: /* @__PURE__ */ _("tr", { children: [
								/* @__PURE__ */ g("th", {
									scope: "col",
									children: u.live.from
								}),
								/* @__PURE__ */ g("th", {
									scope: "col",
									children: u.live.to
								}),
								/* @__PURE__ */ g("th", {
									scope: "col",
									children: u.live.at
								})
							] }) }), /* @__PURE__ */ g("tbody", { children: V.map((e) => /* @__PURE__ */ _("tr", { children: [
								/* @__PURE__ */ g("td", { children: W.get(e.from)?.label ?? e.from }),
								/* @__PURE__ */ g("td", { children: W.get(e.to)?.label ?? e.to }),
								/* @__PURE__ */ g("td", {
									className: "ahk-nowrap",
									children: H(e.at, u)
								})
							] }, `${e.from}->${e.to}`)) })]
						}) : null]
					})]
				})
			]
		})
	});
}
function r_({ node: e, nodes: n, words: r }) {
	let i = n.filter((t) => t.agent === e.agent && t.state === "running");
	return /* @__PURE__ */ _("dl", {
		className: "ahk-facts",
		children: [
			/* @__PURE__ */ g("dt", {
				className: "ahk-note",
				children: r.list.name
			}),
			/* @__PURE__ */ g("dd", { children: e.label }),
			/* @__PURE__ */ g("dt", {
				className: "ahk-note",
				children: r.live.kind
			}),
			/* @__PURE__ */ g("dd", { children: r.kind[e.kind] ?? e.kind }),
			/* @__PURE__ */ g("dt", {
				className: "ahk-note",
				children: r.live.agent
			}),
			/* @__PURE__ */ g("dd", { children: e.agent || r.detail.none }),
			/* @__PURE__ */ g("dt", {
				className: "ahk-note",
				children: r.live.state
			}),
			/* @__PURE__ */ g("dd", { children: /* @__PURE__ */ g(t, {
				variant: e_(e.state),
				children: r.state[e.state]
			}) }),
			/* @__PURE__ */ g("dt", {
				className: "ahk-note",
				children: r.live.started
			}),
			/* @__PURE__ */ g("dd", { children: H(e.started, r) }),
			/* @__PURE__ */ g("dt", {
				className: "ahk-note",
				children: r.live.updated
			}),
			/* @__PURE__ */ g("dd", { children: H(e.updated, r) }),
			e.project ? /* @__PURE__ */ _(h, { children: [/* @__PURE__ */ g("dt", {
				className: "ahk-note",
				children: r.live.project
			}), /* @__PURE__ */ g("dd", {
				className: "ahk-mono",
				children: e.project
			})] }) : null,
			e.task_preview ? /* @__PURE__ */ _(h, { children: [/* @__PURE__ */ g("dt", {
				className: "ahk-note ahk-wide",
				children: r.live.task
			}), /* @__PURE__ */ g("dd", {
				className: "ahk-wide",
				"data-testid": "live-task",
				children: e.task_preview
			})] }) : null,
			/* @__PURE__ */ g("dt", {
				className: "ahk-note",
				children: r.live.sessions
			}),
			/* @__PURE__ */ g("dd", { children: i.length ? i.map((e) => e.label).join(", ") : r.detail.none })
		]
	});
}
// src/request.ts
var i_ = "https://github.com/Sibakeny/agent-harness-kit/issues/new", a_ = [
	"live",
	"factory",
	"agents",
	"spend",
	"kit"
];
function o_({ words: e, factoryWords: t, view: n, page: r, waiting: i, onView: a, onPage: o }) {
	let s = dm(r);
	return /* @__PURE__ */ g("nav", {
		className: "ahk-nav",
		"aria-label": e.tabsLabel,
		children: /* @__PURE__ */ g("ul", { children: a_.map((r) => {
			let c = r === "factory" && n === "factory";
			return /* @__PURE__ */ _("li", {
				className: c ? "ahk-navopen" : void 0,
				children: [/* @__PURE__ */ _("button", {
					type: "button",
					id: `ahk-nav-${r}`,
					className: "ahk-navitem",
					"aria-current": n === r && !c ? "page" : void 0,
					"data-open": c || void 0,
					onClick: () => a(r),
					"data-testid": `tab-${r}`,
					children: [
						/* @__PURE__ */ g(A, {
							name: r,
							className: "ahk-icon ahk-navicon"
						}),
						/* @__PURE__ */ g("span", {
							className: "ahk-navlabel",
							children: e.tabs[r]
						}),
						r === "factory" && i > 0 ? /* @__PURE__ */ _(h, { children: [" ", /* @__PURE__ */ _("span", {
							className: "ahk-tabcount",
							"data-testid": "tab-factory-waiting",
							children: [i, /* @__PURE__ */ _("span", {
								className: "ahk-hidden",
								children: [" ", e.tabWaiting]
							})]
						})] }) : null
					]
				}), c ? /* @__PURE__ */ _("ul", {
					className: "ahk-navsub",
					"aria-label": t.pagesLabel,
					children: [/* @__PURE__ */ g("li", {
						className: "ahk-navhead",
						"aria-hidden": "true",
						children: e.tabs.factory
					}), um.map((e) => /* @__PURE__ */ g("li", { children: /* @__PURE__ */ g("button", {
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
var s_ = [
	7,
	30,
	90
], c_ = (e) => e.cost + e.estimated;
function l_(e, t) {
	if (c_(e) === 0) return t.spend.noAmount;
	let n = W(c_(e), t);
	return e.estimated > 0 ? t.spend.about(n) : n;
}
function u_(e, t) {
	let n = c_(e) > 0 ? l_(e, t) : "", r = e.credits > 0 ? t.spend.inCredits(G(e.credits, t)) : "";
	return n && r ? t.spend.both(n, r) : n || r || t.spend.noAmount;
}
function d_({ client: e, project: t, shown: r, known: i, onOpen: a }) {
	let o = B(), [s, u] = m(30), [d, f] = m(null), [v, y] = m(null), [b, x] = m(!1), S = p(0), C = c(async () => {
		let n = ++S.current;
		x(!0);
		try {
			let r = await e.spend(t, s);
			if (n !== S.current) return;
			f(r), y(null);
		} catch (e) {
			if (n !== S.current) return;
			f(null), y(e ?? /* @__PURE__ */ Error("unknown"));
		} finally {
			n === S.current && x(!1);
		}
	}, [
		e,
		t,
		s
	]);
	l(() => {
		r && C();
	}, [r, C]);
	let T = d && d.days === s && d.project === t ? d : null, E = T?.total, k = E ? c_(E) > 0 : !1, A = E ? E.credits > 0 : !1, P = T ? T.problems.length > 0 && !T.recorded : !1, F = (e) => {
		let [t, n] = k ? [c_(e), E ? c_(E) : 0] : [e.credits, E?.credits ?? 0];
		return t > 0 && n > 0 ? t / n : null;
	};
	return /* @__PURE__ */ g(ee, {
		"data-testid": "spend-panel",
		title: o.spend.heading,
		intro: o.spend.intro,
		actions: /* @__PURE__ */ _(h, { children: [/* @__PURE__ */ g("div", {
			className: "ahk-seg",
			role: "group",
			"aria-label": o.spend.period,
			children: s_.map((e) => /* @__PURE__ */ g("button", {
				type: "button",
				className: "ahk-segbtn",
				"aria-pressed": s === e,
				onClick: () => u(e),
				"data-testid": `spend-days-${e}`,
				children: o.spend.days(e)
			}, e))
		}), /* @__PURE__ */ g(n, {
			onClick: () => void C(),
			busy: b,
			"data-testid": "spend-reload",
			children: o.reload
		})] }),
		supplement: T ? /* @__PURE__ */ _(h, { children: [
			T.agents.length && T.total.unpriced > 0 ? /* @__PURE__ */ g("p", {
				className: "ahk-note",
				"data-testid": "spend-unpriced",
				children: o.spend.unpricedNote(T.total.unpriced)
			}) : null,
			T.agents.length && A ? /* @__PURE__ */ g("p", {
				className: "ahk-note",
				"data-testid": "spend-credits-note",
				children: o.spend.creditsNote
			}) : null,
			T.elsewhere.turns > 0 ? /* @__PURE__ */ g("p", {
				className: "ahk-note",
				"data-testid": "spend-elsewhere",
				children: o.spend.elsewhere(u_(T.elsewhere, o))
			}) : null,
			/* @__PURE__ */ g("p", {
				className: "ahk-note",
				children: o.spend.source
			}),
			T.problems.length ? /* @__PURE__ */ _("details", {
				open: P,
				"data-testid": "spend-problems",
				children: [/* @__PURE__ */ _("summary", {
					className: "ahk-warn",
					children: [
						o.spend.problems,
						" (",
						T.problems.length,
						")"
					]
				}), /* @__PURE__ */ g("ul", {
					className: "ahk-mono",
					children: T.problems.map((e) => /* @__PURE__ */ _("li", { children: [
						e.name,
						": ",
						e.reason
					] }, e.name))
				})]
			}) : null
		] }) : null,
		children: /* @__PURE__ */ _("div", {
			className: "ahk-card",
			children: [
				v ? /* @__PURE__ */ g(N, { children: w(v, o).message }) : null,
				!T && !v ? /* @__PURE__ */ g(j, { children: o.loading }) : null,
				T && E ? T.agents.length ? /* @__PURE__ */ _(h, { children: [
					/* @__PURE__ */ _("dl", {
						className: "ahk-sums",
						"data-testid": "spend-total",
						children: [
							k || !A ? /* @__PURE__ */ _("div", { children: [/* @__PURE__ */ g("dt", { children: o.spend.dollars }), /* @__PURE__ */ g("dd", { children: l_(E, o) })] }) : null,
							A ? /* @__PURE__ */ _("div", { children: [/* @__PURE__ */ g("dt", { children: o.spend.credits }), /* @__PURE__ */ g("dd", { children: G(E.credits, o) })] }) : null,
							/* @__PURE__ */ _("div", { children: [/* @__PURE__ */ g("dt", { children: o.spend.turns }), /* @__PURE__ */ g("dd", { children: E.turns.toLocaleString(o.locale) })] })
						]
					}),
					E.estimated > 0 ? /* @__PURE__ */ _("div", {
						className: "ahk-note",
						"data-testid": "spend-estimated",
						children: [/* @__PURE__ */ g("p", { children: o.spend.estimatedNote(W(E.estimated, o)) }), /* @__PURE__ */ _("details", {
							className: "ahk-parts",
							children: [/* @__PURE__ */ g("summary", { children: o.spend.estimateHow }), /* @__PURE__ */ g("p", { children: o.spend.estimateWhy })]
						})]
					}) : null,
					/* @__PURE__ */ _("div", {
						className: "ahk-scroll",
						role: "region",
						"aria-label": o.spend.tableLabel,
						tabIndex: 0,
						"data-testid": "spend-scroll",
						children: [/* @__PURE__ */ g("div", {
							className: "ahk-sharebar",
							"aria-hidden": "true",
							"data-testid": "spend-sharebar",
							children: T.agents.map((e) => {
								let t = F(e);
								return t === null ? null : /* @__PURE__ */ g("span", {
									"data-tint": D(e.name),
									style: {
										flexGrow: t,
										flexBasis: 0
									}
								}, e.name);
							})
						}), /* @__PURE__ */ _("table", {
							className: "ahk-table ahk-apart",
							"data-testid": "spend-table",
							children: [/* @__PURE__ */ g("thead", { children: /* @__PURE__ */ _("tr", { children: [
								/* @__PURE__ */ g("th", {
									scope: "col",
									className: "ahk-who",
									children: o.list.name
								}),
								/* @__PURE__ */ g("th", {
									scope: "col",
									children: k && A ? o.spend.shareDollars : o.spend.share
								}),
								k || !A ? /* @__PURE__ */ g("th", {
									scope: "col",
									className: "ahk-num",
									children: o.spend.dollars
								}) : null,
								A ? /* @__PURE__ */ g("th", {
									scope: "col",
									className: "ahk-num",
									children: o.spend.credits
								}) : null,
								/* @__PURE__ */ g("th", {
									scope: "col",
									className: "ahk-num",
									children: o.spend.turns
								}),
								/* @__PURE__ */ g("th", {
									scope: "col",
									className: "ahk-num",
									children: o.spend.perTurn
								}),
								/* @__PURE__ */ g("th", {
									scope: "col",
									className: "ahk-num",
									children: o.spend.tokens
								}),
								/* @__PURE__ */ g("th", {
									scope: "col",
									children: o.list.lastActive
								})
							] }) }), /* @__PURE__ */ g("tbody", { children: T.agents.map((e, t) => /* @__PURE__ */ _("tr", {
								"data-testid": `spend-row-${e.name || "unnamed"}`,
								children: [
									/* @__PURE__ */ _("td", {
										className: "ahk-who",
										children: [
											/* @__PURE__ */ g(O, {
												name: e.name,
												size: "small"
											}),
											e.name && i.has(e.name) ? /* @__PURE__ */ g("button", {
												type: "button",
												className: "ahk-rowbtn",
												onClick: () => a(e.name),
												"data-testid": `spend-open-${e.name}`,
												children: e.name
											}) : /* @__PURE__ */ g("span", {
												title: o.spend.notListed,
												children: e.name || o.spend.unnamed
											}),
											/* @__PURE__ */ _("details", {
												className: "ahk-parts",
												children: [
													/* @__PURE__ */ _("summary", {
														"aria-describedby": i.has(e.name) ? void 0 : `ahk-spend-why-${t}`,
														children: [o.spend.parts, /* @__PURE__ */ g("span", {
															className: "ahk-hidden",
															children: o.spend.partsOf(e.name || o.spend.unnamed)
														})]
													}),
													i.has(e.name) ? null : /* @__PURE__ */ g("p", {
														id: `ahk-spend-why-${t}`,
														className: "ahk-note",
														children: o.spend.notListed
													}),
													/* @__PURE__ */ g(n1, {
														title: o.spend.uses,
														parts: e.uses,
														label: (e) => function(e, t) {
															return Object.hasOwn(t.spend.use, e) ? t.spend.use[e] : e || t.spend.unknown;
														}(e, o),
														words: o
													}),
													/* @__PURE__ */ g(n1, {
														title: o.list.model,
														parts: e.models,
														label: (e) => e || o.spend.unknown,
														words: o
													}),
													e.estimated > 0 ? /* @__PURE__ */ g("p", {
														className: "ahk-note",
														children: o.spend.recorded(W(e.cost, o), W(e.estimated, o))
													}) : null
												]
											})
										]
									}),
									/* @__PURE__ */ g("td", {
										className: "ahk-nowrap",
										"data-tint": D(e.name),
										children: /* @__PURE__ */ g(e1, {
											value: F(e),
											words: o
										})
									}),
									k || !A ? /* @__PURE__ */ g("td", {
										className: "ahk-num",
										children: l_(e, o)
									}) : null,
									A ? /* @__PURE__ */ g("td", {
										className: "ahk-num",
										children: e.credits > 0 ? G(e.credits, o) : o.spend.noAmount
									}) : null,
									/* @__PURE__ */ g("td", {
										className: "ahk-num",
										children: e.turns.toLocaleString(o.locale)
									}),
									/* @__PURE__ */ g("td", {
										className: "ahk-num",
										children: t1(e, o)
									}),
									/* @__PURE__ */ g("td", {
										className: "ahk-num",
										children: function(e, t) {
											return U(e, t, {
												notation: "compact",
												maximumSignificantDigits: 3
											});
										}(e.tokens, o)
									}),
									/* @__PURE__ */ g("td", {
										className: "ahk-nowrap",
										children: H(e.last, o)
									})
								]
							}, e.name)) })]
						})]
					})
				] }) : /* @__PURE__ */ g(M, {
					"data-testid": "spend-empty",
					children: P ? o.spend.unreadable : T.recorded ? [
						t ? o.spend.emptyInProject : o.spend.empty,
						s < 90 ? o.spend.emptyLonger : "",
						t ? o.spend.emptyClear(o.project.clear) : ""
					].filter(Boolean).join(" ") : o.spend.never
				}) : null
			]
		})
	});
}
function e1({ value: e, words: t }) {
	return e === null ? /* @__PURE__ */ g(h, { children: t.spend.noAmount }) : /* @__PURE__ */ _(h, { children: [/* @__PURE__ */ g("span", {
		className: "ahk-meter",
		"aria-hidden": "true",
		children: /* @__PURE__ */ g("span", { style: { width: `${Math.min(100, e * 100)}%` } })
	}), function(e, t) {
		let n = (e) => U(e, t, {
			style: "percent",
			maximumFractionDigits: 0
		});
		return e > 0 && e < .01 ? `< ${n(.01)}` : n(e);
	}(e, t)] });
}
function t1(e, t) {
	let n = e.turns - e.unpriced;
	return n <= 0 || c_(e) > 0 && e.credits > 0 ? t.spend.noAmount : c_(e) > 0 ? l_({
		...e,
		cost: e.cost / n,
		estimated: e.estimated / n
	}, t) : e.credits > 0 ? t.spend.inCredits(G(e.credits / n, t)) : t.spend.noAmount;
}
function n1({ title: e, parts: t, label: n, words: r }) {
	return /* @__PURE__ */ _("dl", {
		className: "ahk-partlist",
		children: [/* @__PURE__ */ g("dt", { children: e }), t.map((e) => /* @__PURE__ */ _("dd", { children: [
			n(e.name),
			": ",
			u_(e, r),
			" · ",
			r.spend.times(e.turns)
		] }, e.name))]
	});
}
// src/surface.ts
var r1 = "var(--text-strong, var(--text))", i1 = {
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
}, a1 = (e, t) => e ? `color-mix(in srgb, ${r1} ${e}%, ${t})` : t, o1 = ({ base: e, ...t }) => Object.entries({
	"--ahk-ground": a1(t.ground, e),
	"--ahk-card": a1(t.card, e),
	"--ahk-inset": a1(t.inset, e),
	"--ahk-line": a1(t.line, e),
	"--ahk-field": "var(--ahk-ground)",
	"--ahk-field-line": a1(t.fieldLine, e),
	"--ahk-quiet": a1(t.quiet, "var(--muted)"),
	"--ahk-good": a1(t.good, "var(--ok, var(--text))"),
	"--ahk-bad": a1(t.bad, "var(--danger)")
}).map(([e, t]) => `${e}: ${t};`).join(" "), s1 = `
.ahk-root { ${o1(i1.light)} }
[data-theme="dark"] .ahk-root { ${o1(i1.dark)} }

.ahk-root { display: flex; flex-direction: column; flex: 1; min-width: 0; min-height: 0; background: var(--ahk-ground); color: var(--text); }
.ahk-root { background-image: radial-gradient(ellipse 70% 180px at 0% 0%, color-mix(in srgb, var(--accent) 9%, transparent), transparent); background-repeat: no-repeat; }
.ahk-root [data-tint="0"] { --agent-tint: var(--accent); }
.ahk-root [data-tint="1"] { --agent-tint: var(--info, var(--accent)); }
.ahk-root [data-tint="2"] { --agent-tint: var(--aim, var(--accent)); }
.ahk-root [data-tint="3"] { --agent-tint: color-mix(in srgb, var(--aim, var(--accent)) 45%, var(--info, var(--accent))); }
.ahk-root [data-tint="4"] { --agent-tint: var(--warn, var(--accent)); }
.ahk-root [data-tint="5"] { --agent-tint: color-mix(in srgb, var(--warn, var(--accent)) 50%, var(--danger)); }
.ahk-icon { flex: none; }
.ahk-frame { container: ahk-frame / inline-size; display: flex; flex-direction: column; flex: 1; min-height: 0; border-top: 1px solid var(--ahk-line); }
.ahk-shell { display: flex; flex: 1; min-height: 0; }
.ahk-nav { flex: 0 0 208px; box-sizing: border-box; padding: 14px 10px; overflow-y: auto; border-right: 1px solid var(--ahk-line); background: var(--ahk-card); color: var(--text); }
.ahk-nav ul { margin: 0; padding: 0; list-style: none; }
.ahk-nav li + li { margin-top: 2px; }
.ahk-nav .ahk-navsub { margin: 4px 0 6px 18px; padding-left: 9px; border-left: 1px solid var(--ahk-line); }
.ahk-navitem { display: flex; align-items: center; gap: 10px; box-sizing: border-box; width: 100%; min-height: 38px; padding: 8px 10px; border: 0; border-radius: 10px; background: transparent; color: var(--text); font: inherit; font-size: 14px; text-align: left; overflow-wrap: anywhere; cursor: pointer; transition: background-color 0.15s ease, color 0.15s ease; }
.ahk-navlabel { flex: 1; min-width: 0; }
.ahk-navicon { flex: none; color: var(--ahk-quiet); transition: color 0.15s ease; }
.ahk-navitem:hover .ahk-navicon { color: var(--text-strong, var(--text)); }
.ahk-navitem[aria-current="page"] .ahk-navicon, .ahk-navitem[data-open="true"] .ahk-navicon { color: var(--accent); }
.ahk-navsub .ahk-navitem { min-height: 32px; padding: 6px 10px; border-radius: 8px; font-size: 13px; }
.ahk-navitem:hover { background: var(--ahk-inset); color: var(--text-strong, var(--text)); }
.ahk-navitem[data-open="true"] { color: var(--text-strong, var(--text)); font-weight: 600; }
.ahk-navitem[aria-current="page"] { background: var(--accent-subtle); color: var(--text-strong, var(--text)); font-weight: 600; box-shadow: inset 0 0 0 1px color-mix(in srgb, var(--accent) 45%, transparent); }
.ahk-navitem:focus-visible { outline: 2px solid var(--accent); outline-offset: -2px; }
.ahk-navhead { display: none; }
.ahk-tabcount { flex: none; display: inline-block; min-width: 20px; padding: 1px 6px; box-sizing: border-box; border: 1px solid var(--accent); border-radius: 999px; background: var(--accent-subtle); color: var(--text-strong, var(--text)); font-size: 11px; font-weight: 700; line-height: 16px; text-align: center; font-variant-numeric: tabular-nums; }
.ahk-page { container: ahk-page / inline-size; flex: 1; min-width: 0; min-height: 0; overflow-y: auto; padding: 12px 24px 40px; color: var(--text); }
.ahk-page input[type="checkbox"], .ahk-page input[type="radio"] { accent-color: var(--accent); }
.ahk-page input[type="text"], .ahk-page input[type="number"], .ahk-page input:not([type]), .ahk-page textarea, .ahk-page select { box-sizing: border-box; padding: 6px 10px; border: 1px solid var(--ahk-field-line); border-radius: 8px; background: var(--ahk-field); color: var(--text); font: inherit; font-size: 13px; line-height: 1.4; }
.ahk-page input[type="text"]:hover, .ahk-page input[type="number"]:hover, .ahk-page textarea:hover, .ahk-page select:hover { border-color: var(--ahk-quiet); }
.ahk-page ::placeholder { color: var(--ahk-quiet); opacity: 1; }
.ahk-page input[type="text"]:focus-visible, .ahk-page input[type="number"]:focus-visible, .ahk-page input:not([type]):focus-visible, .ahk-page textarea:focus-visible, .ahk-page select:focus-visible { outline: 2px solid var(--accent); outline-offset: 1px; border-color: var(--accent); }
.ahk-page label > input[type="text"], .ahk-page label > input[type="number"], .ahk-page label > select { margin-left: 6px; }
.ahk-bar { display: flex; flex-wrap: wrap; align-items: center; gap: 8px 12px; margin-bottom: 12px; }
.ahk-topbar { min-height: 46px; }
.ahk-scope { display: inline-flex; align-items: center; gap: 8px; box-sizing: border-box; min-width: 0; max-width: 100%; padding: 5px 12px 5px 10px; border: 1px solid var(--ahk-line); border-radius: 16px; background: var(--ahk-card); color: var(--ahk-quiet); }
.ahk-scope .ahk-path { min-width: 0; color: inherit; font-family: inherit; font-size: 13px; }
.ahk-scope[data-chosen="true"] { border-color: color-mix(in srgb, var(--accent) 45%, var(--ahk-line)); color: var(--text); }
.ahk-scope[data-chosen="true"] .ahk-icon { color: var(--accent); }
.ahk-scope[data-chosen="true"] .ahk-path { font-family: var(--mono, monospace); font-size: 12px; }
.ahk-grow { flex: 1; min-width: 0; }
.ahk-screen-head { display: flex; flex-wrap: wrap; align-items: flex-start; gap: 8px 16px; margin: 2px 0 14px; }
.ahk-screen-title { flex: 1 1 280px; min-width: 0; }
.ahk-screen-head h2 { margin: 0; font-size: 20px; font-weight: 700; line-height: 1.3; letter-spacing: -0.01em; color: var(--text-strong, var(--text)); overflow-wrap: anywhere; }
.ahk-screen-title p { max-width: 76ch; margin: 4px 0 0; font-size: 13px; line-height: 1.6; color: var(--ahk-quiet); overflow-wrap: anywhere; }
.ahk-screen-actions { display: flex; flex-wrap: wrap; align-items: center; gap: 8px 12px; min-width: 0; max-width: 100%; }
.ahk-screen-actions .ahk-bar { margin: 0; }
.ahk-screen-actions .ahk-failure { box-sizing: border-box; width: 0; min-width: 100%; margin: 8px 0 0; }
.ahk-screen-body > .ahk-card > :first-child { margin-top: 0; }
.ahk-screen-more { margin-top: 12px; }
.ahk-screen-more p { margin: 6px 0; }
.ahk-path { font-family: var(--mono, monospace); font-size: 12px; color: var(--ahk-quiet); overflow-wrap: anywhere; }
.ahk-muted { color: var(--ahk-quiet); font-size: 13px; }
.ahk-note { font-size: 12px; color: var(--ahk-quiet); }
.ahk-request { display: inline-flex; align-items: center; gap: 6px; padding: 5px 12px; border: 1px solid var(--ahk-line); border-radius: 999px; background: var(--ahk-card); color: var(--text); font-size: 13px; text-decoration: none; transition: border-color 0.15s ease, color 0.15s ease; }
.ahk-request:hover { border-color: var(--ahk-quiet); color: var(--text-strong, var(--text)); }
.ahk-request:focus-visible { outline: 2px solid var(--accent); outline-offset: 2px; border-radius: 2px; }
.ahk-ok { color: var(--ahk-good); font-size: 13px; }
.ahk-warn { color: var(--ahk-bad); font-size: 13px; }
.ahk-hidden { position: absolute; width: 1px; height: 1px; overflow: hidden; clip: rect(0 0 0 0); white-space: nowrap; }
.ahk-notice { border: 1px solid var(--ahk-line); border-radius: 10px; padding: 10px 12px; margin: 0 0 12px; font-size: 13px; background: var(--ahk-card); color: var(--text); }
.ahk-card .ahk-notice { background: var(--ahk-inset); }
.ahk-notice[data-tone="error"] { border-color: var(--danger); box-shadow: inset 3px 0 0 var(--danger); }
.ahk-notice[data-tone="warn"] { border-color: var(--warn, var(--danger)); box-shadow: inset 3px 0 0 var(--warn, var(--danger)); }
.ahk-failure { overflow-wrap: anywhere; }
.ahk-card .ahk-failure { margin: 6px 0; }
.ahk-notice[data-tone="ok"] { border-color: var(--ok, var(--border-strong, var(--border))); box-shadow: inset 3px 0 0 var(--ok, var(--border-strong, var(--border))); }
.ahk-card { border: 1px solid var(--ahk-line); border-radius: 12px; padding: 16px 18px; background: var(--ahk-card); color: var(--text); box-shadow: var(--shadow-sm, none); min-width: 0; }
.ahk-card h2, .ahk-card h3 { margin: 0 0 8px; font-size: 15px; color: var(--text-strong, var(--text)); }
.ahk-card h2 { font-weight: 600; }
.ahk-card h3 { font-size: 13px; color: var(--ahk-quiet); font-weight: 500; margin-top: 12px; }
.ahk-card p { margin: 6px 0; font-size: 13px; }
.ahk-empty { display: flex; flex-direction: column; align-items: center; gap: 10px; padding: 24px 16px; border: 1px dashed var(--ahk-line); border-radius: 12px; color: var(--ahk-quiet); font-size: 13px; text-align: center; overflow-wrap: anywhere; }
.ahk-empty[data-size="small"] { align-items: flex-start; padding: 10px 12px; border-radius: 8px; text-align: left; }
.ahk-empty p { margin: 0; }
.ahk-empty-icon { display: grid; place-items: center; width: 40px; height: 40px; border: 1px solid var(--ahk-line); border-radius: 999px; background: var(--ahk-card); color: var(--ahk-quiet); }
.ahk-card .ahk-empty-icon { background: var(--ahk-inset); color: var(--ahk-quiet); }
.ahk-layout { display: grid; grid-template-columns: minmax(0, 3fr) minmax(260px, 2fr); gap: 16px; align-items: start; }
.ahk-agents { grid-template-columns: minmax(0, 3fr) minmax(260px, 1.25fr); }
.ahk-agents > .ahk-card:only-child { grid-column: 1 / -1; }
.ahk-agents:has(> .ahk-agentpane > .ahk-empty) { grid-template-columns: minmax(0, 1fr) minmax(200px, 260px); }
.ahk-agentpane { position: sticky; top: 0; min-width: 0; }
.ahk-agentpane > .ahk-card { box-sizing: border-box; max-height: calc(100vh - 250px); overflow-y: auto; }
.ahk-agentback { position: absolute; width: 1px; height: 1px; overflow: hidden; clip: rect(0 0 0 0); white-space: nowrap; }
.ahk-agentback:focus-within { position: static; width: auto; height: auto; overflow: visible; clip: auto; margin-bottom: 8px; }
.ahk-agenthead { display: flex; flex-wrap: wrap; align-items: center; justify-content: space-between; gap: 8px 12px; min-height: 32px; margin: 0 0 8px; }
.ahk-card .ahk-agenthead h2 { flex: 1 1 160px; min-width: 0; margin: 0; overflow-wrap: anywhere; }
.ahk-card .ahk-agenthead h2:focus-visible { outline: 2px solid var(--accent); outline-offset: 2px; }
.ahk-agents-hint { display: none; }
.ahk-table { border-collapse: collapse; width: 100%; font-size: 13px; }
.ahk-table th, .ahk-table td { text-align: left; padding: 9px 12px 9px 0; border-bottom: 1px solid var(--ahk-line); vertical-align: top; }
.ahk-table th { padding-top: 6px; padding-bottom: 7px; font-weight: 600; color: var(--ahk-quiet); font-size: 11px; letter-spacing: 0.04em; }
.ahk-table tbody td { transition: background-color 0.12s ease; }
.ahk-table tbody tr:not([aria-selected="true"]):not([data-attention="true"]):hover td { background-color: var(--ahk-inset); }
.ahk-table tbody tr:not([aria-selected="true"]):hover .ahk-who { background-image: linear-gradient(var(--ahk-inset), var(--ahk-inset)); }
.ahk-pick th:first-child, .ahk-pick td:first-child { padding-left: 12px; }
.ahk-table tr[aria-selected="true"] td:first-child { box-shadow: inset 3px 0 0 var(--accent); }
.ahk-table tr[aria-selected="true"] td { background: var(--accent-subtle); color: var(--text-strong, var(--text)); }
.ahk-table td, .ahk-card dd { overflow-wrap: anywhere; }
.ahk-table th, .ahk-nowrap { white-space: nowrap; }
.ahk-table td.ahk-nowrap { overflow-wrap: normal; }
/* An agent's name breaks between its words only (after a hyphen), never inside one, so that the table fits its frame beside the open pane where it can. */
.ahk-table td.ahk-name { overflow-wrap: normal; word-break: normal; }
.ahk-named { display: inline-flex; align-items: flex-start; gap: 8px; max-width: 100%; }
.ahk-named .ahk-rowbtn { min-width: 0; overflow-wrap: normal; padding-top: 2px; }
.ahk-scroll { overflow-x: auto; background-image: linear-gradient(to right, var(--ahk-card) 40%, transparent), linear-gradient(to left, var(--ahk-card) 40%, transparent), linear-gradient(to right, color-mix(in srgb, var(--text-strong, var(--text)) 18%, transparent), transparent), linear-gradient(to left, color-mix(in srgb, var(--text-strong, var(--text)) 18%, transparent), transparent); background-position: left center, right center, left center, right center; background-size: 48px 100%, 48px 100%, 16px 100%, 16px 100%; background-repeat: no-repeat; background-attachment: local, local, scroll, scroll; }
.ahk-scroll:focus-visible { outline: 2px solid var(--accent); outline-offset: 2px; }
.ahk-table th.ahk-num, .ahk-table td.ahk-num { text-align: right; padding-right: 16px; white-space: nowrap; overflow-wrap: normal; font-variant-numeric: tabular-nums; }
.ahk-table td.ahk-who { min-width: 168px; }
.ahk-table .ahk-who + th, .ahk-table .ahk-who + td { padding-left: 14px; }
.ahk-table td.ahk-model { min-width: 9ch; }
.ahk-apart { border-collapse: separate; border-spacing: 0; }
.ahk-table .ahk-who { position: sticky; left: 0; z-index: 1; background: linear-gradient(var(--ahk-card), var(--ahk-card)) 0 1px no-repeat; box-shadow: 1px 0 0 var(--ahk-line); }
.ahk-meter { display: inline-block; width: 96px; height: 8px; margin-right: 10px; border-radius: 999px; background: var(--ahk-line); vertical-align: middle; overflow: hidden; }
.ahk-meter > span { display: block; height: 100%; border-radius: 999px; background: var(--agent-tint, var(--accent)); }
.ahk-sums { display: grid; grid-template-columns: repeat(auto-fit, minmax(min(180px, 100%), 1fr)); gap: 10px; margin: 0 0 10px; }
.ahk-sums > div { box-sizing: border-box; min-width: 0; padding: 12px 14px; border: 1px solid var(--ahk-line); border-radius: 12px; background: var(--ahk-inset); color: var(--text); }
.ahk-sums > div:first-child { border-color: color-mix(in srgb, var(--accent) 50%, var(--ahk-line)); background: linear-gradient(135deg, color-mix(in srgb, var(--accent) 12%, var(--ahk-inset)), var(--ahk-inset) 75%); color: var(--text); }
.ahk-sums dt { font-size: 12px; color: var(--text); }
.ahk-sums dd { margin: 2px 0 0; font-size: 26px; line-height: 1.2; font-weight: 700; letter-spacing: -0.02em; color: var(--text-strong, var(--text)); font-variant-numeric: tabular-nums; overflow-wrap: anywhere; }
.ahk-sharebar { position: sticky; left: 0; display: flex; gap: 2px; height: 10px; margin: 8px 0 10px; border-radius: 999px; overflow: hidden; }
.ahk-sharebar > span { min-width: 3px; border-radius: 2px; background: var(--agent-tint, var(--accent)); }
.ahk-parts { margin-top: 2px; font-size: 12px; color: var(--ahk-quiet); }
.ahk-who .ahk-parts { margin-left: 30px; }
.ahk-parts summary { cursor: pointer; }
.ahk-partlist { margin: 4px 0; }
.ahk-partlist dt { font-size: 12px; color: var(--ahk-quiet); }
.ahk-partlist dd { margin: 0 0 0 12px; color: var(--text); }
.ahk-table + .ahk-table { margin-top: 14px; }
.ahk-rowbtn { background: transparent; border: 0; padding: 0; font: inherit; font-weight: 600; color: var(--text-strong, var(--text)); cursor: pointer; text-align: left; text-decoration: underline; text-decoration-color: var(--accent); text-decoration-thickness: 1px; text-underline-offset: 4px; transition: color 0.12s ease; }
.ahk-rowbtn:hover { color: var(--accent); text-decoration-thickness: 2px; }
.ahk-rowbtn:focus-visible { outline: 2px solid var(--accent); outline-offset: 2px; border-radius: 2px; }
.ahk-mono { font-family: var(--mono, monospace); font-size: 12px; overflow-wrap: anywhere; }
.ahk-chip { display: inline-block; box-sizing: border-box; max-width: 100%; padding: 1px 8px; margin: 0 4px 2px 0; border: 1px solid var(--ahk-line); border-radius: 10px; font-size: 11px; line-height: 16px; overflow-wrap: anywhere; background: var(--ahk-inset); color: var(--text); }
.ahk-table .ahk-chip { max-width: none; }
.ahk-table td.ahk-model .ahk-chip { overflow-wrap: normal; }
.ahk-table td.ahk-origin { min-width: 76px; overflow-wrap: normal; word-break: keep-all; }
.ahk-tagcell .ahk-chip { white-space: nowrap; }
.ahk-avatar { --agent-tint: var(--ahk-quiet); display: inline-grid; place-items: center; flex: none; box-sizing: border-box; width: 28px; height: 28px; border: 1px solid color-mix(in srgb, var(--agent-tint) 45%, transparent); border-radius: 9px; background: color-mix(in srgb, var(--agent-tint) 16%, transparent); color: color-mix(in srgb, var(--agent-tint) 50%, var(--text-strong, var(--text))); font-family: var(--font-body, inherit); font-size: 11px; font-weight: 700; line-height: 1; letter-spacing: 0.02em; vertical-align: middle; user-select: none; }
.ahk-avatar::before { content: attr(data-initials); }
.ahk-avatar[data-initials=""]::before { content: "·"; font-size: 16px; }
.ahk-avatar[data-size="small"] { width: 22px; height: 22px; margin: -2px 8px -2px 0; border-radius: 7px; font-size: 9px; }
.ahk-avatar[data-size="large"] { width: 40px; height: 40px; border-radius: 12px; font-size: 14px; }
.ahk-pills { display: flex; flex-wrap: wrap; gap: 6px 8px; margin: 0 0 12px; padding: 0; list-style: none; }
.ahk-pill { display: inline-flex; align-items: center; gap: 6px; padding: 3px 10px 3px 9px; border: 1px solid var(--ahk-line); border-radius: 999px; background: var(--ahk-inset); color: var(--text); font-size: 12px; }
.ahk-pill::before { content: ""; width: 8px; height: 8px; border-radius: 999px; background: var(--ahk-quiet); }
.ahk-pill[data-tone="ok"]::before { background: var(--ok, var(--accent)); }
.ahk-pill[data-tone="warn"]::before { background: var(--warn, var(--ahk-quiet)); }
.ahk-pill[data-tone="err"]::before { background: var(--danger); }
.ahk-pill[data-tone="all"]::before { display: none; }
.ahk-pill strong { color: var(--text-strong, var(--text)); font-size: 13px; font-variant-numeric: tabular-nums; }
.ahk-facts { display: grid; grid-template-columns: fit-content(42%) minmax(0, 1fr); gap: 7px 14px; margin: 10px 0 0; font-size: 13px; }
.ahk-facts dt { padding-top: 1px; }
.ahk-facts dd { min-width: 0; margin: 0; }
.ahk-facts .ahk-wide { grid-column: 1 / -1; }
.ahk-facts dd.ahk-wide { margin-top: -4px; }
.ahk-agentmeta { display: flex; flex-wrap: wrap; align-items: center; gap: 6px; margin: 0 0 8px; }
.ahk-agentmeta .ahk-chip { margin: 0; }
.ahk-chipbtn { border: 0; background: transparent; color: var(--ahk-quiet); font: inherit; font-size: 11px; cursor: pointer; padding: 0 0 0 4px; }
.ahk-chipbtn:hover { color: var(--ahk-bad); }
.ahk-field { display: flex; flex-direction: column; gap: 4px; margin-top: 10px; font-size: 12px; color: var(--ahk-quiet); }
.ahk-page .ahk-field > input, .ahk-page .ahk-field > textarea, .ahk-page .ahk-field > select { width: 100%; padding: 7px 10px; }
.ahk-page label.ahk-field > input, .ahk-page label.ahk-field > select { margin-left: 0; }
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
.ahk-kitsum { display: flex; flex-wrap: wrap; align-items: center; gap: 8px 14px; margin: 0 0 12px; font-size: 13px; }
.ahk-kitsum strong { margin: 0 2px; font-size: 20px; font-weight: 700; letter-spacing: -0.01em; color: var(--text-strong, var(--text)); font-variant-numeric: tabular-nums; }
.ahk-kitbar { display: flex; flex: 1 1 200px; gap: 3px; height: 8px; }
.ahk-kitbar > span { flex: 1; border-radius: 999px; background: var(--ahk-line); }
.ahk-kitbar > span[data-state="installed"] { background: var(--ok, var(--accent)); }
.ahk-kitbar > span[data-state="changed"] { background: var(--warn, var(--ok, var(--accent))); }
.ahk-kitbar > span[data-state="unfinished"] { background: color-mix(in srgb, var(--warn, var(--accent)) 45%, var(--ahk-line)); }
.ahk-kitgrid { display: grid; grid-template-columns: repeat(auto-fill, minmax(min(300px, 100%), 1fr)); gap: 10px; }
.ahk-kitrow { display: flex; flex-direction: column; gap: 6px; box-sizing: border-box; min-width: 0; padding: 12px 14px; border: 1px solid var(--ahk-line); border-radius: 12px; background: var(--ahk-inset); color: var(--text); transition: border-color 0.15s ease, background-color 0.15s ease; }
.ahk-kitrow[data-state="missing"] { border-style: dashed; }
.ahk-kitrow[data-picked="true"] { border-style: solid; border-color: var(--accent); background: var(--accent-subtle); }
.ahk-kithead { display: flex; flex-wrap: wrap; align-items: center; gap: 6px 10px; min-width: 0; }
.ahk-kitpick { display: flex; flex: 1 1 140px; align-items: center; gap: 10px; min-width: 0; cursor: pointer; }
.ahk-kitname { min-width: 0; font-family: var(--mono, monospace); font-size: 13px; font-weight: 600; color: var(--text-strong, var(--text)); overflow-wrap: anywhere; }
.ahk-kitabout { font-size: 12px; line-height: 1.55; color: var(--ahk-quiet); }
.ahk-kittools { display: flex; flex-wrap: wrap; gap: 4px; }
.ahk-kitrow .ahk-chip { margin: 0; background: var(--ahk-card); color: var(--text); }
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
.ahk-stats { margin: 0 0 12px; }
.ahk-counts { display: grid; grid-template-columns: repeat(3, minmax(0, 1fr)); gap: 10px; margin: 0; padding: 0; list-style: none; }
.ahk-count { display: flex; flex-direction: column; gap: 2px; box-sizing: border-box; min-width: 0; padding: 10px 14px; border: 1px solid var(--ahk-line); border-radius: 12px; background: var(--ahk-inset); color: var(--text); font-size: 12px; }
.ahk-count-label { display: inline-flex; align-items: center; gap: 6px; }
.ahk-count strong { font-size: 26px; line-height: 1.2; font-weight: 700; letter-spacing: -0.02em; color: var(--text-strong, var(--text)); font-variant-numeric: tabular-nums; }
.ahk-count[data-live="true"] { border-color: color-mix(in srgb, var(--ok, var(--accent)) 55%, var(--ahk-line)); background: linear-gradient(135deg, color-mix(in srgb, var(--ok, var(--accent)) 12%, var(--ahk-inset)), var(--ahk-inset) 75%); color: var(--text); }
.ahk-liveline { display: flex; flex-wrap: wrap; align-items: baseline; justify-content: space-between; gap: 2px 16px; margin: 8px 0 0; }
.ahk-card .ahk-liveline > p { margin: 0; }
.ahk-markicon { flex: none; overflow: visible; }
.ahk-graphcol { min-width: 0; }
.ahk-graphwrap { position: relative; max-height: 560px; overflow: auto; border: 1px solid var(--ahk-line); border-radius: 12px; background: radial-gradient(circle at 1px 1px, color-mix(in srgb, var(--text-strong, var(--text)) 11%, transparent) 1px, transparent 1.5px) 0 0 / 22px 22px local, var(--ahk-ground); }
.ahk-graphwrap:focus-visible { outline: 2px solid var(--accent); outline-offset: 1px; }
.ahk-graph { display: block; flex: none; max-width: none; }
.ahk-edge { stroke: var(--muted); stroke-opacity: 0.55; stroke-width: 1.5; fill: none; stroke-linecap: round; }
.ahk-edge[data-live="true"] { stroke: var(--ok, var(--accent)); stroke-opacity: 1; stroke-width: 2; }
.ahk-flow { stroke: var(--accent); stroke-opacity: 1; stroke-width: 2.5; stroke-dasharray: 6 8; animation: ahk-flow 0.9s linear infinite; }
.ahk-node { cursor: pointer; fill: var(--ahk-card); stroke: var(--border-strong, var(--border)); stroke-width: 1.25; filter: drop-shadow(0 1px 2px color-mix(in srgb, var(--text-strong, var(--text)) 14%, transparent)); transition: stroke 0.15s ease; }
.ahk-node:hover { stroke: var(--muted); }
.ahk-node[data-state="running"] { stroke: var(--ok, var(--accent)); stroke-width: 1.75; filter: drop-shadow(0 0 7px color-mix(in srgb, var(--ok, var(--accent)) 38%, transparent)); }
.ahk-node[data-state="done"] { fill: color-mix(in srgb, var(--ahk-ground) 50%, var(--ahk-card)); filter: none; }
.ahk-node[data-selected="true"] { stroke: var(--accent); stroke-width: 2.5; filter: drop-shadow(0 0 9px color-mix(in srgb, var(--accent) 45%, transparent)); }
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
@media (prefers-reduced-motion: reduce) { .ahk-pulse, .ahk-flow, .ahk-appear { animation: none; } .ahk-node, .ahk-navitem, .ahk-navicon, .ahk-request, .ahk-rowbtn, .ahk-kitrow, .ahk-table tbody td { transition: none; } }
`, c1 = "\n@container ahk-frame (max-width: 759px) {\n  .ahk-shell { flex-direction: column; }\n  .ahk-nav { flex: none; padding: 6px 12px; border-right: 0; border-bottom: 1px solid var(--ahk-line); }\n  .ahk-nav ul { display: flex; flex-wrap: wrap; align-items: center; gap: 2px; }\n  .ahk-nav li + li { margin-top: 0; }\n  .ahk-nav .ahk-navopen { display: contents; }\n  .ahk-nav .ahk-navsub { order: 1; flex-basis: 100%; box-sizing: border-box; margin: 0; padding: 2px 4px; border-left: 0; border-radius: 8px; background: var(--ahk-inset); color: var(--text); }\n  .ahk-navhead { display: block; padding: 0 4px; font-size: 12px; color: var(--ahk-quiet); }\n  .ahk-nav .ahk-navitem { width: auto; min-height: 36px; padding: 6px 10px; gap: 6px; }\n  .ahk-navsub .ahk-navitem:not([aria-current]):hover { background: var(--ahk-card); color: var(--text-strong, var(--text)); }\n}\n@media (max-height: 479px) {\n  @container ahk-frame (max-width: 759px) { .ahk-nav { max-height: 40%; } }\n}\n@container ahk-page (max-width: 719px) {\n  .ahk-layout, .ahk-agents:has(> .ahk-agentpane > .ahk-empty) { grid-template-columns: minmax(0, 1fr); }\n  .ahk-graphwrap { max-height: min(560px, 50vh); }\n  .ahk-agents[data-show=\"detail\"] > .ahk-card { display: none; }\n  .ahk-agents[data-show=\"list\"] > .ahk-agentpane { display: none; }\n  .ahk-agents-hint { display: inline; flex-basis: 100%; }\n  .ahk-agentpane { position: static; min-height: calc(100vh - 150px); }\n  .ahk-agentpane > .ahk-card { max-height: none; overflow-y: visible; }\n  .ahk-agentback { position: static; width: auto; height: auto; overflow: visible; clip: auto; margin-bottom: 8px; }\n}\n", l1 = "agent-harness-kit:project", u1 = [
	"live",
	"agents",
	"spend"
];
function d1() {
	try {
		return window.localStorage.getItem(l1) ?? "";
	} catch {
		return "";
	}
}
function e0() {
	let t = B(), r = e.useAppApi(), a = f(() => x(r), [r]), o = f(() => oe(r), [r]), [s, u] = m(d1), [h, v] = m(!1), [y, b] = m(""), S = p(null), [C, T] = m("live"), E = eh(), D = eo(o, C === "factory"), O = p(null), [k, M] = m(null), [P, I] = m(null), [L, R] = m(null), [te, z] = m(0), [V, H] = m(""), [U, W] = m(null), G = F("APP_SDK_LEVEL") ?? 0, K = f(() => G >= 23 ? ns(r) : null, [r, G]), q = G >= 7 ? F("ProjectPicker") : void 0, ne = F("useAppInfo")?.()?.version, re = c(async () => {
		I(null);
		try {
			let e = await a.agents(s);
			M(e), H((t) => t || String(e.dormant_days)), R((t) => t ? e.agents.find((e) => e.name === t.name && e.origin === t.origin) ?? null : null);
		} catch (e) {
			I(e ?? /* @__PURE__ */ Error("unknown"));
		}
	}, [a, s]);
	l(() => {
		re();
	}, [re]);
	let J = (e) => {
		e === "factory" && C === "factory" && E.go("list"), T(e), v(!1);
	};
	d(() => {
		O.current && (O.current.scrollTop = 0);
	}, [C, E.page]);
	let Y = (e) => {
		u(e), v(!1), R(null), M(null);
		try {
			e ? window.localStorage.setItem(l1, e) : window.localStorage.removeItem(l1);
		} catch {}
	}, ae = (e) => {
		e.preventDefault(), y.trim() && Y(y.trim());
	}, X = async (e) => {
		e.preventDefault(), W(null);
		let t = Number(V);
		try {
			let e = await a.saveSettings(Number.isInteger(t) ? t : -1);
			H(String(e.dormant_days)), W({ saved: !0 }), await re();
		} catch (e) {
			W({ thrown: e });
		}
	}, Z = f(() => new Set((k?.agents ?? []).map((e) => e.name)), [k]), se = (e) => {
		R(e), z((e) => e + 1);
	}, ce = (e) => {
		let t = k?.agents.find((t) => t.name === e);
		t && (se(t), J("agents"));
	}, le = (e) => {
		if (!L) return;
		let t = {
			...L,
			tags: e
		};
		R(t), M((e) => e && {
			...e,
			agents: e.agents.map((e) => e.name === t.name && e.origin === t.origin ? t : e)
		});
	}, ue = /* @__PURE__ */ _("div", { children: [/* @__PURE__ */ _("form", {
		className: "ahk-bar",
		onSubmit: X,
		"data-testid": "settings-form",
		children: [
			/* @__PURE__ */ _("label", {
				className: "ahk-note",
				title: t.settings.hint,
				children: [
					t.settings.dormantDays,
					" ",
					/* @__PURE__ */ g("input", {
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
			/* @__PURE__ */ g(n, {
				type: "submit",
				"data-testid": "settings-save",
				children: t.settings.save
			}),
			U && "saved" in U ? /* @__PURE__ */ g("span", {
				className: "ahk-note",
				role: "status",
				children: t.settings.saved
			}) : null
		]
	}), U && "thrown" in U ? /* @__PURE__ */ g(N, {
		"data-testid": "settings-error",
		children: w(U.thrown, t).message
	}) : null] });
	return /* @__PURE__ */ _("div", {
		className: "ahk-root",
		children: [
			/* @__PURE__ */ g("style", { children: s1 }),
			/* @__PURE__ */ g("style", { children: c1 }),
			/* @__PURE__ */ g(i, {
				title: t.title,
				subtitle: t.subtitle,
				actions: /* @__PURE__ */ _("a", {
					className: "ahk-request",
					href: function(e) {
						let t = new URLSearchParams({ template: "request.yml" });
						return e && t.set("version", e), `${i_}?${t}`;
					}(ne),
					target: "_blank",
					rel: "noopener noreferrer",
					"data-testid": "request-link",
					children: [
						/* @__PURE__ */ g(A, {
							name: "out",
							size: 14
						}),
						t.request.label,
						/* @__PURE__ */ g("span", {
							className: "ahk-hidden",
							children: t.request.newWindow
						})
					]
				})
			}),
			q && u1.includes(C) ? /* @__PURE__ */ g(q, {
				open: h,
				onOpenChange: v,
				anchorRef: S,
				startPath: s,
				onSelect: Y
			}) : null,
			/* @__PURE__ */ g("div", {
				className: "ahk-frame",
				children: /* @__PURE__ */ _("div", {
					className: "ahk-shell",
					children: [/* @__PURE__ */ g(o_, {
						words: t,
						factoryWords: ln(t),
						view: C,
						page: E.page,
						waiting: D,
						onView: J,
						onPage: E.go
					}), /* @__PURE__ */ _("div", {
						className: "ahk-page",
						ref: O,
						children: [
							C === "factory" ? /* @__PURE__ */ g("p", {
								className: "ahk-bar ahk-note ahk-topbar",
								"data-testid": "factory-bar",
								children: t.factoryBar
							}) : null,
							u1.includes(C) ? /* @__PURE__ */ _("div", {
								className: "ahk-bar ahk-topbar",
								children: [
									/* @__PURE__ */ _("span", {
										className: "ahk-scope",
										"data-chosen": s ? "true" : void 0,
										children: [/* @__PURE__ */ g(A, {
											name: "folder",
											size: 16
										}), /* @__PURE__ */ g("span", {
											className: "ahk-path",
											"data-testid": "project-path",
											children: s || t.project.none
										})]
									}),
									/* @__PURE__ */ g("span", { className: "ahk-grow" }),
									q ? /* @__PURE__ */ g(n, {
										ref: S,
										onClick: () => v(!0),
										"data-testid": "project-pick",
										children: t.project.pick
									}) : /* @__PURE__ */ _("form", {
										className: "ahk-bar",
										onSubmit: ae,
										children: [/* @__PURE__ */ _("label", {
											className: "ahk-note",
											children: [t.project.typed, /* @__PURE__ */ g("input", {
												type: "text",
												value: y,
												onChange: (e) => b(e.target.value),
												"data-testid": "project-input"
											})]
										}), /* @__PURE__ */ g(n, {
											type: "submit",
											children: t.project.open
										})]
									}),
									s ? /* @__PURE__ */ g(n, {
										onClick: () => Y(""),
										"data-testid": "project-clear",
										children: t.project.clear
									}) : null
								]
							}) : null,
							/* @__PURE__ */ g("section", {
								"aria-label": t.tabs.live,
								hidden: C !== "live",
								children: /* @__PURE__ */ g(n_, {
									client: a,
									project: s,
									shown: C === "live",
									known: Z,
									onOpen: ce
								})
							}),
							/* @__PURE__ */ g("section", {
								"aria-label": t.tabs.factory,
								hidden: C !== "factory",
								children: /* @__PURE__ */ g(lm, {
									client: o,
									approvals: K,
									place: E,
									useWords: B,
									shown: C === "factory"
								})
							}),
							/* @__PURE__ */ g("section", {
								"aria-label": t.tabs.agents,
								hidden: C !== "agents",
								children: /* @__PURE__ */ _(ee, {
									title: t.list.heading,
									actions: C === "agents" ? ue : null,
									children: [
										P ? /* @__PURE__ */ _(N, { children: [
											w(P, t).message,
											" ",
											/* @__PURE__ */ g(n, {
												onClick: () => void re(),
												children: t.reload
											})
										] }) : null,
										!k && !P ? /* @__PURE__ */ g(j, { children: t.loading }) : null,
										k ? /* @__PURE__ */ g(ie, {
											client: a,
											inventory: k,
											project: s,
											selected: L,
											opens: te,
											onOpen: se,
											onSaved: () => void re(),
											onTags: le
										}) : null
									]
								})
							}),
							/* @__PURE__ */ g("section", {
								"aria-label": t.tabs.spend,
								hidden: C !== "spend",
								children: /* @__PURE__ */ g(d_, {
									client: a,
									project: s,
									shown: C === "spend",
									known: Z,
									onOpen: ce
								})
							}),
							/* @__PURE__ */ g("section", {
								"aria-label": t.tabs.kit,
								hidden: C !== "kit",
								children: C === "kit" || k ? /* @__PURE__ */ g(ih, {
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
export { e0 as default };
