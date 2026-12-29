# QA preview

The app's page in a plain browser, outside Kiro Crew, on made-up data. For looking at the page while you work on it, for screenshots, and for the QA role of the factory, which follows `.factory/qa.md`.

What runs: the committed page `ui/dist/index.mjs`, byte for byte, with React and a small stand-in for `@kirocrew/app-sdk` in front of the app's real backend (`backend/server.py`), started in the same process on a temporary home built from `tests/fixtures/`. Requests from the page are signed the way Kiro Crew's gateway signs them and forwarded, so the backend runs exactly as it does inside Kiro Crew.

## Start

Once, in `ui/`: `npm ci`, `npm run build` (the page), `npm run qa:build` (React and the stand-in, written to `qa/preview/dist/`, which git ignores). Then, from the repository root:

```bash
python3 qa/preview/serve.py --port 8765
```

It prints `ready http://127.0.0.1:8765/ (home <folder>)` within a few seconds. Open that address in a browser. `?theme=light` or `?theme=dark` picks the theme, `?lang=en` or `?lang=ja` the language, and `?sdk=6` plays an older dashboard (no project picker, no approval buttons). Stop it with Ctrl-C or `kill <pid>`; the made-up home is removed. A port that is taken is refused on one line with exit 2.

- `--home <new folder>` builds the home there and keeps it, for a look at what the page wrote; the folder must not exist yet. Without it the home goes to the system's temporary folder, which in a Kiro Crew shell lies under `~/.kiro/crew/scratch`; give `--home` a folder elsewhere, such as `/tmp/ahk-qa/home`, when that matters.
- `--pid-file <path>` writes the process id at start and removes the file at stop, so a later run can find and stop a server that was left behind.
- `--port 0` picks a free port, which the ready line names.

## Pictures

`browser.mjs` drives a headless Chromium over its debugging port. It needs Node 22 or newer and no npm package. It takes the browser from `AHK_QA_BROWSER`, else Playwright's cached chromium headless shell under `~/Library/Caches/ms-playwright` or `~/.cache/ms-playwright`, else Google Chrome, Chromium or Microsoft Edge where they are usually installed. `node qa/preview/browser.mjs which` prints its choice; with none found it says so and exits 2.

```bash
node qa/preview/browser.mjs shots http://127.0.0.1:8765 /tmp/shots
node qa/preview/browser.mjs shots http://127.0.0.1:8765 /tmp/shots-ja --lang ja
node qa/preview/browser.mjs shots http://127.0.0.1:8765 /tmp/shots-narrow --width 720 --height 1000 --views now,agents
node qa/preview/browser.mjs eval http://127.0.0.1:8765/ "document.querySelector('h1').textContent"
```

`shots` opens every view from a fresh page, takes it in light and then in dark, and writes `<view>-light.png` and `<view>-dark.png` into the folder. The views: `now`, `factory`, `factory-detail` (the request awaiting approval), `factory-attention` (the stopped one), `factory-create`, `factory-qa` (the list of QA runs), `factory-qa-detail` (the run that was reported READY, with its report), `factory-settings`, `factory-status`, `agents`, `agent-edit`, `spend`, `kit`, `install`. Page errors, console errors, failed loads, a view that could not be reached, and words that differ between light and dark go into `errors.txt` in the same folder, which is empty when there was nothing; the exit code is 1 when it is not. `--width`, `--height` and `--scale` set the window; `--views` takes a comma-separated list.

`eval` opens the address, waits until the page is drawn, evaluates the JavaScript (a promise is awaited) and prints the value; a failed expression is one line on stderr and exit 1. `--shot <file.png>` writes a picture of the page as it is after the expression ran. `--profile <dir>` (for `shots` too) uses and keeps that browser profile, so the page's storage carries over from one call to the next; without it every call gets a fresh profile in the system's temporary folder, removed afterwards.

On the page, `window.__ahkPreview` has helpers for an expression: `q(id)` (the element with that `data-testid`), `click(id)`, `type(id, text)` (types as a person would; a plain `.value =` does nothing to a React field), `until(id)` (waits up to 15 seconds for the element; given a function, until it returns something true), `setLocale('ja')`, `setTheme('dark')`, `locale()`.

`browser.mjs` can also be imported: `import { open, findBrowser } from './browser.mjs'`; the commands run only when the file is the program.

Pictures stand still: the driver turns animations off on the page before each one. The fonts are the system's, not the dashboard's web fonts, so letters differ a little from the store pictures.

## What is made up

- The clock stands at 2026-12-23T06:26:40Z, the moment of the factory examples, in the backend and in every answer. What is running stays running.
- The home: the agents and records of `tests/fixtures/` (agents `ahk-developer`, `kirocrew`, `ahk-quality`, `my-helper`, `notes`, an unreadable `broken.json`; one chat in a turn, one old one; a running subagent and a finished one of an agent with no definition) with their clocks set around that moment, two project folders beside the home, and usage rows over the last 90 days: dollars, credits for `notes`, a turn with tokens and no amount.
- The factory record: the five requests of `tests/fixtures/factory/api/requests.json` (building, awaiting approval, needs attention, received, done), with plan and input texts whose hashes they record, runs with a cost, a resident process that reports alive, and one settled action. Five QA runs, built with `tests/factory_sample.py` so each is a state the factory can reach: pull request #7 reported READY (`qa-e81f4494ea4f`, with its report and the pull request's text on record), tag `v0.3.0` reported NOT-READY on its release stage (`qa-453ca434311f`, with its report and the tag's message), the branch `feature/cost-column` asked for on the page and stopped for its cost (`qa-21e6dbf2940d`), pull request #12 asked for by the label, in its first phase with two stages done, each with its verdict on record, and one running (`qa-040a8f57395a`), and the branch `fix/stage-timeout` asked for on the page, in its first phase with one stage running and two waiting, one for the other run's screen check and one for a place, each with the reason the factory wrote down (`qa-f9b2013183b1`). No resident process runs: a press puts an action in the inbox, and there it stays.
- The dashboard: `/api/agents/templates` and `/api/agents/detail/<name>` write into the made-up home, so Install and Save work and change what the page shows afterwards; take the kit pictures before pressing Install, or start the server again. `/api/approvals` is an empty list. The project picker is a text field.
- The theme: the dashboard's two default themes as a stylesheet of this folder, not the dashboard's own files, and none of its other themes.

## What it never touches

- The machine's own agents folder `~/.kiro/agents`, Kiro Crew's records under `~/.kiro/crew/` (sessions, subagents, usage) and the app's data folder: the backend is pointed at the made-up home before it is imported, and the server refuses to start if that did not take.
- The app's data folder, the repository's files, GitHub, Kiro Crew's API, the network. The only outside call is `npm ci`, once.
- The browser opens nothing but the addresses it is given, in a profile made in the system's temporary folder and removed at the end.
- The preview answers only as `127.0.0.1:<port>` and `localhost:<port>`. It refuses another host name, a write from another origin, and a `project` outside the folder built for this run; a project the browser remembers from an earlier run is refused too, so press Clear.

`tests/test_qa_preview.py` starts the server on the fixtures in CI and checks that the page, the committed bundle and the forwarded backend answer; it needs no browser.
