// The factory pages' own look, on top of the page's `STYLES`: the stepper that
// says where a request or a unit is, the list's columns, the attention box, the
// history that folds, the groups of a form with the bar at its lower edge.
// Every colour is a theme variable or one of the `--ahk-*` made from them in
// `surface.ts`, and every background is set with its text colour, as the page's
// own styles do. Motion is one pulse on the step a role
// is at work on, switched off by the reduced-motion media query; the marks of
// a QA run's stages have none, only numbers that change as the list is read.

export const FACTORY_STYLES = `
.ahk-f-about { margin: 0 0 12px; font-size: 13px; color: var(--ahk-quiet); }
.ahk-f-about > summary { width: fit-content; padding: 4px 0; cursor: pointer; }
.ahk-f-about > summary:hover { color: var(--text-strong, var(--text)); }
.ahk-f-about > summary:focus-visible { outline: 2px solid var(--accent); outline-offset: 2px; border-radius: 2px; }
.ahk-f-about > p { margin: 8px 0 0; }
.ahk-f-head { display: flex; flex-wrap: wrap; align-items: center; gap: 8px 16px; margin: 0 0 12px; }
.ahk-f-head h2 { margin: 0; font-size: 15px; color: var(--text-strong, var(--text)); }
.ahk-f-head > .ahk-grow { flex-basis: 240px; }
.ahk-f-stack { display: grid; gap: 16px; }
.ahk-f-unitrow { display: grid; grid-template-columns: auto minmax(0, 1fr) auto; gap: 4px 12px; align-items: start; margin-bottom: 8px; }
.ahk-f-unitrow:last-child { margin-bottom: 0; }
.ahk-f-two { display: grid; grid-template-columns: repeat(auto-fit, minmax(min(280px, 100%), 1fr)); gap: 16px; align-items: start; }
.ahk-f-two > * { min-width: 0; }
.ahk-f-title { font-weight: 600; color: var(--text-strong, var(--text)); overflow-wrap: anywhere; display: -webkit-box; -webkit-line-clamp: 2; -webkit-box-orient: vertical; overflow: hidden; }
.ahk-f-sub { font-size: 12px; color: var(--ahk-quiet); }
.ahk-f-link { color: var(--accent); text-decoration: underline; text-underline-offset: 3px; overflow-wrap: anywhere; }
.ahk-f-link:hover { color: var(--text-strong, var(--text)); }
.ahk-f-link:focus-visible { outline: 2px solid var(--accent); outline-offset: 2px; border-radius: 2px; }
.ahk-f-state { display: inline-block; padding: 2px 10px; border-radius: 999px; border: 1px solid var(--ahk-line); font-size: 12px; font-weight: 500; white-space: nowrap; background: var(--ahk-inset); color: var(--text); }
.ahk-f-state[data-tone="ok"] { border-color: var(--ok, var(--border-strong, var(--border))); color: var(--ahk-good); }
.ahk-f-state[data-tone="warn"] { border-color: var(--danger); color: var(--ahk-bad); background: color-mix(in srgb, var(--danger) 10%, var(--ahk-inset)); }
.ahk-f-state[data-tone="aim"] { border-color: var(--accent); color: var(--text-strong, var(--text)); background: var(--accent-subtle); }
.ahk-f-state[data-tone="muted"] { color: var(--ahk-quiet); }
.ahk-f-state[data-tone="unknown"] { border-style: dashed; color: var(--ahk-quiet); font-family: var(--mono, monospace); }
.ahk-f-steps { display: flex; align-items: center; gap: 0; margin: 0; padding: 0; list-style: none; }
.ahk-f-steps[data-size="large"] { flex-wrap: wrap; row-gap: 6px; }
.ahk-f-steps li { position: relative; display: flex; align-items: center; }
.ahk-f-steps li + li::before { content: ""; display: block; width: 8px; height: 2px; background: var(--ahk-line); }
.ahk-f-steps li[data-done="true"] + li::before { background: var(--ok, var(--accent)); }
.ahk-f-step { display: block; width: 10px; height: 10px; border-radius: 999px; border: 2px solid var(--border-strong, var(--border)); background: var(--ahk-card); box-sizing: border-box; }
.ahk-f-steps[data-size="large"] .ahk-f-step { width: 14px; height: 14px; }
.ahk-f-steps[data-size="large"] li + li::before { width: 28px; }
li[data-done="true"] > .ahk-f-step { border-color: var(--ok, var(--accent)); background: var(--ok, var(--accent)); }
li[data-current="true"] > .ahk-f-step { border-color: var(--accent); background: var(--accent); box-shadow: 0 0 0 3px var(--accent-subtle); }
li[data-moving="true"] > .ahk-f-step { animation: ahk-f-pulse 1.8s ease-out infinite; }
li[data-idle="true"] > .ahk-f-step { border-color: var(--border-strong, var(--border)); background: var(--ahk-card); box-shadow: none; }
li[data-failed="true"] > .ahk-f-step { border-color: var(--danger); background: var(--danger); }
li[data-off="true"] > .ahk-f-step { border-color: var(--muted); background: var(--muted); }
.ahk-f-nowline { display: flex; flex-wrap: wrap; gap: 2px 16px; margin: 6px 0; }
.ahk-f-nowline:empty { display: none; }
.ahk-card .ahk-f-nowline > p { margin: 0; }
.ahk-card .ahk-f-lead { margin: 0; }
.ahk-f-tab .ahk-f-startnote { margin-top: 12px; }
.ahk-f-stepname { margin-left: 6px; font-size: 12px; color: var(--ahk-quiet); white-space: nowrap; }
li[data-current="true"] > .ahk-f-stepname { color: var(--text-strong, var(--text)); font-weight: 600; }
.ahk-f-unit { display: flex; align-items: center; gap: 8px; margin: 2px 0; font-size: 12px; white-space: nowrap; }
.ahk-f-unit .ahk-mono { min-width: 22px; }
.ahk-f-unit .ahk-f-steps { min-width: 154px; }
.ahk-table td.ahk-f-cell-title { min-width: 140px; }
.ahk-table td.ahk-f-cell-now { min-width: 180px; max-width: 280px; }
.ahk-f-why { margin-top: 4px; }
.ahk-card .ahk-f-turns { margin: 0 0 10px; font-size: 14px; font-weight: 600; color: var(--text-strong, var(--text)); }
.ahk-f-turn { display: inline-block; padding: 1px 6px; border: 1px solid var(--accent); border-radius: 3px; background: var(--accent-subtle); color: var(--text-strong, var(--text)); font-size: 12px; font-weight: 700; white-space: nowrap; }
.ahk-table td.ahk-f-cell-text { min-width: 140px; }
.ahk-table td.ahk-f-cell-name { overflow-wrap: normal; }
.ahk-table td.ahk-f-cell-files { min-width: 190px; }
.ahk-table td.ahk-f-cell-cost { min-width: 106px; }
.ahk-table td.ahk-f-cell-cost .ahk-note { white-space: normal; max-width: 150px; margin-left: auto; text-wrap: balance; word-break: keep-all; overflow-wrap: anywhere; }
.ahk-f-list th:first-child, .ahk-f-list td:first-child { padding-left: 10px; }
.ahk-f-row[data-attention="true"] td { background: color-mix(in srgb, var(--danger) 7%, var(--ahk-card)); color: var(--text); }
.ahk-f-row[data-attention="true"] td:first-child { box-shadow: inset 3px 0 0 var(--danger); }
.ahk-f-row[data-approval="true"] td:first-child { box-shadow: inset 3px 0 0 var(--accent); }
.ahk-f-attention { border: 1px solid var(--danger); border-radius: 12px; padding: 14px 16px; background: color-mix(in srgb, var(--danger) 8%, var(--ahk-card)); color: var(--text); }
.ahk-f-attention h3 { margin: 0 0 6px; font-size: 14px; color: var(--ahk-bad); font-weight: 600; }
.ahk-f-attention > .ahk-foot + p { margin-top: 12px; }
.ahk-f-approve { margin-top: 12px; border: 1px solid var(--accent); border-radius: 12px; padding: 14px 16px; background: var(--accent-subtle); color: var(--text); }
.ahk-f-approve h3 { margin: 0 0 6px; font-size: 14px; color: var(--text-strong, var(--text)); font-weight: 600; }
.ahk-f-approve:focus { outline: 2px solid var(--accent); outline-offset: 2px; }
.ahk-f-planhead { margin: 18px 0 4px; padding-top: 14px; border-top: 1px solid var(--ahk-line); }
.ahk-f-tab .ahk-pre.ahk-f-text { max-height: min(60vh, 460px); white-space: break-spaces; }
.ahk-f-text:focus-visible, .ahk-f-says:focus-visible { outline: 2px solid var(--accent); outline-offset: 2px; }
.ahk-f-start { position: relative; }
.ahk-f-start:focus { outline: none; }
.ahk-f-start .ahk-f-approve .ahk-note, .ahk-f-start .ahk-f-approve dt { color: var(--text); }
.ahk-f-start > .ahk-notice, .ahk-f-approve > .ahk-notice, .ahk-f-says > .ahk-notice { margin: 12px 0 0; }
.ahk-f-says { border-radius: 8px; }
.ahk-f-whole { margin-top: 12px; }
.ahk-f-whole > summary { cursor: pointer; font-size: 13px; color: var(--text); }
.ahk-f-whole > summary + * { margin-top: 8px; }
.ahk-f-history > summary { box-sizing: border-box; min-height: 32px; padding: 5px 0; cursor: pointer; font-size: 15px; color: var(--text-strong, var(--text)); }
.ahk-f-history > summary:focus-visible { outline: 2px solid var(--accent); outline-offset: 2px; border-radius: 2px; }
.ahk-f-history h2 { margin: 12px 0 8px; font-size: 14px; }
.ahk-f-history .ahk-f-two { margin-top: 8px; }
.ahk-f-before { margin: 0 0 12px; border: 1px solid var(--ahk-line); border-radius: 12px; padding: 12px 16px; background: var(--ahk-inset); color: var(--text); font-size: 13px; }
.ahk-f-before > summary { cursor: pointer; font-size: 14px; font-weight: 600; color: var(--text-strong, var(--text)); }
.ahk-f-points { margin: 4px 0; padding-left: 20px; list-style: disc; font-size: 13px; }
.ahk-f-points li { margin: 2px 0; }
.ahk-f-ask { margin-top: 4px; font-size: 12px; font-weight: 600; color: var(--text-strong, var(--text)); }
.ahk-page .ahk-f-fixed { font-size: 13px; color: var(--text); }
.ahk-f-wait { margin-top: 12px; border: 1px dashed var(--accent); border-radius: 12px; padding: 12px 16px; background: var(--ahk-inset); color: var(--text); }
.ahk-f-wait h3 { margin: 0 0 4px; font-size: 13px; color: var(--text-strong, var(--text)); }
.ahk-f-wait[data-dead="true"] { border: 1px solid var(--danger); }
.ahk-f-wait[data-dead="true"] h3, .ahk-f-tab .ahk-warn { color: var(--ahk-bad); }
.ahk-f-facts { display: grid; grid-template-columns: fit-content(45%) minmax(0, 1fr); gap: 4px 16px; margin: 8px 0; font-size: 13px; }
.ahk-f-facts dt { color: var(--ahk-quiet); font-size: 12px; }
.ahk-f-facts dd { margin: 0; overflow-wrap: anywhere; color: var(--text); }
.ahk-f-timeline { margin: 0; padding: 0; list-style: none; border-left: 2px solid var(--ahk-line); }
.ahk-f-timeline li { position: relative; padding: 2px 0 8px 14px; font-size: 13px; }
.ahk-f-timeline li::before { content: ""; position: absolute; left: -6px; top: 8px; width: 10px; height: 10px; border-radius: 999px; background: var(--ahk-card); border: 2px solid var(--border-strong, var(--border)); box-sizing: border-box; }
.ahk-f-timeline li[data-tone="warn"]::before { border-color: var(--danger); background: var(--danger); }
.ahk-f-timeline li[data-tone="ok"]::before { border-color: var(--ok, var(--accent)); background: var(--ok, var(--accent)); }
.ahk-f-group ~ .ahk-f-group { margin-top: 20px; padding-top: 16px; border-top: 1px solid var(--ahk-line); }
.ahk-f-group > h3 { margin: 0 0 4px; font-size: 14px; font-weight: 600; color: var(--text-strong, var(--text)); overflow-wrap: anywhere; }
.ahk-f-group + .ahk-f-before { margin-top: 12px; }
.ahk-f-tab .ahk-card:focus-visible { outline: 2px solid var(--accent); outline-offset: 2px; }
.ahk-f-tab .ahk-card[tabindex] { scroll-margin-top: 12px; }
.ahk-f-tab .ahk-card > .ahk-dock { margin: 16px -18px -16px; padding: 10px 18px; border-radius: 0 0 11px 11px; }
.ahk-f-form { display: grid; grid-template-columns: repeat(auto-fit, minmax(min(240px, 100%), 1fr)); gap: 4px 20px; }
.ahk-f-form .ahk-field { margin-top: 8px; }
.ahk-f-tab .ahk-field > input[type="text"], .ahk-f-tab .ahk-field > input[type="number"] { margin-left: 0; }
.ahk-f-tab .ahk-scroll { position: relative; }
.ahk-f-tab .ahk-mono, .ahk-f-tab strong { unicode-bidi: isolate; }
.ahk-f-stopped { display: flex; flex-wrap: wrap; align-items: center; gap: 8px 16px; margin: 0 0 12px; }
.ahk-f-panel:focus { outline: none; }
.ahk-card .ahk-f-big { font-size: 22px; font-weight: 700; letter-spacing: -0.01em; color: var(--text-strong, var(--text)); }
.ahk-card .ahk-f-big[data-tone="warn"] { color: var(--ahk-bad); }
.ahk-card .ahk-f-big[data-tone="ok"] { color: var(--ahk-good); }
.ahk-card .ahk-f-qa-heading { margin: 0 0 8px; font-size: 15px; font-weight: 600; color: var(--text-strong, var(--text)); }
.ahk-f-qa-title { font-weight: 400; }
.ahk-f-tab .ahk-f-qa-owner { margin: 12px 0 0; }
.ahk-f-check { flex-direction: row; align-items: center; gap: 8px; font-size: 13px; color: var(--text); }
.ahk-page .ahk-f-check > input[type="checkbox"] { width: auto; margin: 0; accent-color: var(--accent); }
.ahk-table td.ahk-f-cell-summary { min-width: 220px; white-space: normal; }
.ahk-table.ahk-f-qa-stages td.ahk-f-cell-now { min-width: 130px; }
.ahk-table.ahk-f-qa-stages td.ahk-f-cell-when { min-width: 104px; white-space: normal; overflow-wrap: normal; }
.ahk-table.ahk-f-qa-stages td.ahk-f-cell-summary { min-width: 160px; }
.ahk-table.ahk-f-qa-stages .ahk-f-why { white-space: normal; }
.ahk-table.ahk-f-qa-list td.ahk-f-cell-title { min-width: 250px; }
.ahk-f-marks { display: flex; flex-wrap: wrap; gap: 2px 10px; margin: 6px 0 0; padding: 0; list-style: none; font-size: 12px; line-height: 18px; color: var(--ahk-quiet); }
.ahk-f-marks li { display: inline-flex; align-items: center; gap: 4px; white-space: nowrap; }
.ahk-f-mark-glyph { display: inline-block; min-width: 12px; text-align: center; font-weight: 700; color: var(--ahk-quiet); }
.ahk-f-mark-says { padding: 0 5px; border-radius: 999px; border: 1px solid var(--ahk-line); background: var(--ahk-inset); color: var(--text); }
.ahk-f-marks li[data-state="not_yet"] { color: var(--ahk-quiet); }
.ahk-f-marks li[data-state="waiting"] { color: var(--text); }
.ahk-f-marks li[data-state="waiting"] > .ahk-f-mark-says { border-style: dashed; background: var(--ahk-card); color: var(--ahk-quiet); }
.ahk-f-marks li[data-state="starting"], .ahk-f-marks li[data-state="running"] { color: var(--text-strong, var(--text)); font-weight: 600; }
.ahk-f-marks li[data-state="starting"] > .ahk-f-mark-glyph, .ahk-f-marks li[data-state="running"] > .ahk-f-mark-glyph { color: var(--accent); }
.ahk-f-marks li[data-state="running"] > .ahk-f-mark-says { border-color: var(--accent); background: var(--accent-subtle); color: var(--text-strong, var(--text)); }
.ahk-f-marks li[data-state="finished"] { color: var(--text); }
.ahk-f-marks li[data-state="finished"] > .ahk-f-mark-glyph { color: var(--ahk-good); }
.ahk-f-marks li[data-state="finished"][data-verdict="READY"] > .ahk-f-mark-says { border-color: var(--ok, var(--border-strong, var(--border))); color: var(--ahk-good); }
.ahk-f-marks li[data-state="finished"][data-verdict="NOT-READY"] > .ahk-f-mark-glyph, .ahk-f-marks li[data-state="failed"] > .ahk-f-mark-glyph { color: var(--ahk-bad); }
.ahk-f-marks li[data-state="finished"][data-verdict="NOT-READY"] > .ahk-f-mark-says, .ahk-f-marks li[data-state="failed"] > .ahk-f-mark-says { border-color: var(--danger); color: var(--ahk-bad); background: color-mix(in srgb, var(--danger) 10%, var(--ahk-inset)); }
.ahk-f-moved { margin-top: 4px; }
.ahk-card .ahk-f-pulse { margin: 0; }
.ahk-f-tab .ahk-f-pulse[data-alive="false"] { font-weight: 600; }
.ahk-f-now { margin: 8px 0; padding: 10px 14px; border: 1px solid var(--ahk-line); border-radius: 10px; background: var(--ahk-inset); color: var(--text); font-size: 13px; }
.ahk-f-now h3 { margin: 0 0 4px; font-size: 13px; font-weight: 600; color: var(--text-strong, var(--text)); }
.ahk-f-now p { margin: 4px 0 0; }
.ahk-f-now ul { margin: 2px 0 0; padding-left: 20px; }
.ahk-f-now li { margin: 2px 0; }
@keyframes ahk-f-pulse { 0% { box-shadow: 0 0 0 3px var(--accent-subtle); } 50% { box-shadow: 0 0 0 6px var(--accent-subtle); } 100% { box-shadow: 0 0 0 3px var(--accent-subtle); } }
@media (prefers-reduced-motion: reduce) { li[data-moving="true"] > .ahk-f-step { animation: none; } }
`

/**
 * What changes where the content is narrow: the list's first columns get narrower, the names of a request's steps go, and
 * the plan's table is stacked. A style element of its own that comes after `FACTORY_STYLES`, as the page has it
 * (`NARROW_STYLES` of `../styles.ts`).
 */
export const FACTORY_NARROW_STYLES = `
@container ahk-page (max-width: 767px) {
  .ahk-table.ahk-f-qa-list td.ahk-f-cell-title { min-width: 180px; }
  .ahk-f-qa-stages, .ahk-f-qa-stages tbody, .ahk-f-qa-stages tr, .ahk-f-qa-stages td { display: block; }
  .ahk-f-qa-stages thead { display: none; }
  .ahk-f-qa-stages tr { padding: 8px 0; border-bottom: 1px solid var(--ahk-line); }
  .ahk-table.ahk-f-qa-stages td { min-width: 0; padding: 2px 0; border-bottom: 0; white-space: normal; }
  .ahk-f-qa-stages td::before { content: attr(data-label) ": "; font-family: var(--font-body, inherit); color: var(--ahk-quiet); }
}
@container ahk-page (max-width: 639px) {
  .ahk-table td.ahk-f-cell-title { min-width: 120px; }
  .ahk-table td.ahk-f-cell-now { min-width: 150px; }
  .ahk-f-headline > .ahk-grow { flex-basis: 100%; order: 1; }
  .ahk-f-steps[data-size="large"] .ahk-f-stepname { display: none; }
  .ahk-f-steps[data-size="large"] li + li::before { width: 7px; }
  .ahk-f-plan, .ahk-f-plan tbody, .ahk-f-plan tr, .ahk-f-plan td { display: block; }
  .ahk-f-plan thead { display: none; }
  .ahk-f-plan tr { padding: 8px 0; border-bottom: 1px solid var(--ahk-line); }
  .ahk-table.ahk-f-plan td { min-width: 0; padding: 2px 0; border-bottom: 0; white-space: normal; }
  .ahk-f-plan td::before { content: attr(data-label) ": "; font-family: var(--font-body, inherit); color: var(--ahk-quiet); }
  .ahk-f-unitrow { grid-template-columns: auto minmax(0, 1fr); }
  .ahk-f-unitrow > .ahk-f-since { grid-column: 2; white-space: normal; }
}
`
