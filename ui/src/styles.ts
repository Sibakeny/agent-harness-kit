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
.ahk-table td.ahk-model { min-width: 9ch; }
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
  .ahk-nav .ahk-navsub { order: 1; flex-basis: 100%; box-sizing: border-box; padding: 2px 4px; border-radius: 8px; background: var(--ahk-inset); color: var(--text); }
  .ahk-navhead { display: block; padding: 0 4px; font-size: 12px; color: var(--ahk-quiet); }
  .ahk-nav .ahk-navitem { width: auto; padding: 7px 8px 10px; }
  .ahk-nav .ahk-navitem[aria-current="page"] { padding: 7px 8px; border-left: 0; border-bottom: 3px solid var(--accent); border-radius: 8px 8px 0 0; }
  .ahk-navsub .ahk-navitem:not([aria-current]):hover { background: var(--ahk-card); color: var(--text-strong, var(--text)); }
}
@media (max-height: 479px) {
  @container ahk-frame (max-width: 759px) { .ahk-nav { max-height: 40%; } }
}
@container ahk-page (max-width: 719px) {
  .ahk-layout { grid-template-columns: minmax(0, 1fr); }
  .ahk-graphwrap { max-height: min(560px, 50vh); }
  .ahk-agents[data-show="detail"] > .ahk-card { display: none; }
  .ahk-agents[data-show="list"] > .ahk-agentpane { display: none; }
  .ahk-agents-hint { display: inline; }
  .ahk-agentpane { position: static; min-height: calc(100vh - 150px); }
  .ahk-agentpane > .ahk-card { max-height: none; overflow-y: visible; }
  .ahk-agentback { position: static; width: auto; height: auto; overflow: visible; clip: auto; margin-bottom: 8px; }
}
`
