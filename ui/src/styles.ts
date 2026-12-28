// The app's own look. Every colour is a variable of the dashboard's theme, so
// the page reads well in light and dark; nothing is written as a hex value.
// Motion lives in three keyframes (a running card's ring, a new call, a new
// card) and is switched off by the reduced-motion media query as well as by
// the code that chooses the classes.
//
// No rule here takes a background from the theme. The page's ground, a card and
// what lies inside a card are the `--ahk-*` colours of `surface.ts`, which stay
// apart in every theme. A surface never lies on its own colour: inside a card
// it is `--ahk-inset`, and inside that it is the card's colour again.
//
// The dashboard's CSS reset takes the border and the background off every
// input. The page therefore gives its own text inputs, number inputs, text
// areas and selects a border and a background, wherever they stand.
//
// The bar at the lower edge (`.ahk-dock`) reaches over the page's own padding,
// 24px at the sides and 40px below: `sticky` counts from inside that padding,
// and the cards would show under a bar that stopped there.
//
// What the bar has to say (`.ahk-dock-messages`) grows to 40vh and then scrolls
// by itself. While it says something, the page keeps that much more free below
// what Tab goes to, or that would lie under the bar. Nothing is kept free while
// the focus is in the bar: the browser would move the list to make room for a
// button that is in sight already.
//
// The detail of an agent (`.ahk-agentpane`) stays beside the list and scrolls
// by itself. 250px is what stands above it before the page is scrolled: the
// dashboard's header, the page's own and the bars. On a narrow page it is at
// least as tall as the page, so that it can be brought to the top of the page
// while its text is still being read.
//
// There the picture takes no more than half of the window's height: what was
// chosen in it comes under it, and its heading should be in sight.

import { SURFACES } from './surface'

export const STYLES = `${SURFACES}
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
.ahk-named .ahk-avatar { margin: 0; }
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
`

/**
 * What changes with the width the app has, not the browser: the dashboard's own menu takes its share. The nav goes above
 * the content, in rows that wrap, and what stands side by side is stacked. A style element of its own that comes after
 * `STYLES`: jsdom, which the tests read `STYLES` with, knows no container.
 */
export const NARROW_STYLES = `
@container ahk-frame (max-width: 759px) {
  .ahk-shell { flex-direction: column; }
  .ahk-nav { flex: none; padding: 6px 12px; border-right: 0; border-bottom: 1px solid var(--ahk-line); }
  .ahk-nav ul { display: flex; flex-wrap: wrap; align-items: center; gap: 2px; }
  .ahk-nav li + li { margin-top: 0; }
  .ahk-nav .ahk-navopen { display: contents; }
  .ahk-nav .ahk-navsub { order: 1; flex-basis: 100%; box-sizing: border-box; margin: 0; padding: 2px 4px; border-left: 0; border-radius: 8px; background: var(--ahk-inset); color: var(--text); }
  .ahk-navhead { display: block; padding: 0 4px; font-size: 12px; color: var(--ahk-quiet); }
  .ahk-nav .ahk-navitem { width: auto; min-height: 36px; padding: 6px 10px; gap: 6px; }
  .ahk-navsub .ahk-navitem:not([aria-current]):hover { background: var(--ahk-card); color: var(--text-strong, var(--text)); }
}
@media (max-height: 479px) {
  @container ahk-frame (max-width: 759px) { .ahk-nav { max-height: 40%; } }
}
@container ahk-page (max-width: 719px) {
  .ahk-layout, .ahk-agents:has(> .ahk-agentpane > .ahk-empty) { grid-template-columns: minmax(0, 1fr); }
  .ahk-graphwrap { max-height: min(560px, 50vh); }
  .ahk-agents[data-show="detail"] > .ahk-card { display: none; }
  .ahk-agents[data-show="list"] > .ahk-agentpane { display: none; }
  .ahk-agents-hint { display: inline; flex-basis: 100%; }
  .ahk-agentpane { position: static; min-height: calc(100vh - 150px); }
  .ahk-agentpane > .ahk-card { max-height: none; overflow-y: visible; }
  .ahk-agentback { position: static; width: auto; height: auto; overflow: visible; clip: auto; margin-bottom: 8px; }
}
`
