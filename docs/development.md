# Working on Agent Harness Kit

Back to the [README](../README.md).

For people who change this app or publish a version of it. What the app is for,
and the conditions it has to meet, are in [spec.md](spec.md); the design of the
factory, with every state and limit, is in [factory.md](factory.md). Both are in
Japanese.

## How it is put together

| Part | Where | Job |
|---|---|---|
| Page | `ui/src/` | React. `api.ts` holds every call the page makes, with the two that have the dashboard save an agent. Built to `ui/dist/index.mjs`, which is committed: Kiro Crew loads that file. `App.tsx` puts the views together, `SideNav.tsx` is the nav, and `Screen.tsx` the shape the views share. `LiveGraph.tsx` and `layout.ts` (the picture and where its cards go), `AgentsPanel.tsx` (`AgentList.tsx` and `AgentDetail.tsx`), `SpendPanel.tsx`, `KitPanel.tsx`; the factory's pages are in `factory/`, with their own `api.ts` and `words.ts`. Every sentence is in the two `words.ts`, in a Japanese and an English table of the same shape; the page uses the dashboard's language (`activeLocale()`), or the browser's on an older dashboard, and is drawn again when the language is switched. |
| Backend | `backend/server.py` | Listens on `127.0.0.1` only. Kiro Crew forwards `/apps/agent-harness-kit/api/<path>` to it as `/api/<path>`. Bodies over 64 KB are refused; every failure is a JSON answer: a method the app does not use (405), a malformed length (400), and a request the HTTP library itself turns away. None of them repeats what was sent. |
| Paths | `backend/paths.py` | The folders the app may read and write, and the check that a requested path stays inside them (no `..`, no symlink out). The home folder and its parents are refused as a project, by whatever spelling they are reached (other capitals, another path to the same folder). A project whose agents folder is the machine's own `~/.kiro/agents` is refused as well, so the backend never writes there. A project whose `.kiro` or `.kiro/agents` is itself a symbolic link is not followed: a project that came from somewhere else could point it at any folder. |
| Definitions | `backend/agents.py` | Reads JSON and Markdown agent definitions into one shape and records what could not be read, with the reason. A file over 4 MB or nested deeper than 64 levels is such a file; the rest of the list still shows. From one folder it reads at most 16 MB and 2,000 definitions, and looks at no more than 20,000 files of any kind; what is past that is listed as not read. It keeps a digest of each file, not the file. |
| Records | `backend/activity.py` | Reads the first line of each `~/.kiro/crew/sessions/*.jsonl` (at most 256 KB of it) and each `~/.kiro/crew/subagents/*/state.json` (whole, at most 1 MB), decides what is running, and counts runs per agent. No session file is read past its first line, so no message of a chat is read. A record that cannot be read, or holds a number that is not a time, is listed as a problem or shown without that time; the others still show. |
| Inventory and graph | `backend/inventory.py`, `backend/graph.py` | Join definitions and records into the list and the graph; filter by project. The graph answers what is recent (or everything, with `show=all`), at most 40 nodes, with the totals of what it left out. |
| Run ledger | `backend/ledger.py` | `runs.json` under the app's data folder: which agent ran as which subagent, kept after Kiro Crew removes the record. Written by a timer in `server.py` (at start and every 600 seconds), never by a request. |
| Spend | `backend/spend.py` | Adds up `~/.kiro/crew/usage/tokens/<day>.jsonl` per agent, model and use. It reads the files named exactly by a day (`2026-12-19.jsonl`) of the last 90 days (each at most 64 MB), again only when one changed, and writes nothing. A line that is not a row is counted and reported; the others still count. What has such a name and is no file, such as a pipe, is reported and not read. |
| Edits | `backend/edits.py` | Changes description, model, prompt and tools in a project's definition file; for one in `~/.kiro/agents` it makes the same checks and the backup, and the page has the dashboard save it. The dashboard finds an agent by name, so the edit is refused when the name is not a plain one, when another entry in the folder answers to it (a hidden file and a link count), or when the file is one the dashboard would not read by that name (a link, one file under two names, a file in a folder below, a file the disk spells another way than it was asked for: the dashboard compares names letter for letter). After the save the page reads the agent again and reports a difference. There is a version check so a stale page cannot overwrite a newer file (409). Before anything is written the result is read back: it must be the file as it was plus exactly what was asked. A value with a line break in a Markdown definition is written quoted on one line, so it cannot become a second field. A Markdown definition whose frontmatter is not one field a line (YAML allows more) is shown but not edited here. |
| Kit | `backend/kit.py`, `kit/agents/` | The eleven specs, their install state, the preview plan, and what to ask the dashboard to save. A kit agent that is there already is handed to the dashboard only when its name means that one file; otherwise it is reported and left as it is. The state is judged on the file without what the dashboard writes into the two `mcpServers` entries for `@kirocrew-core` and `@kirocrew-cron` and Kiro Crew rebuilds at every session start (`agents.comparable`); a restriction written there by hand still counts. |
| App data | `backend/store.py` | `settings.json`, `tags.json` and `backups/` under the app's data folder; atomic writes that keep the replaced file's permissions. A backup is the whole file as it was, so it holds whatever the definition held, a key in an MCP server's settings included. It can be read by you alone, and the app makes the `backups` folder yours alone as well (where the system does not allow that, the copy is still made and is still yours alone); the next backup of the same file replaces it, and it is removed after 30 days, while the app is enabled ([more on that](app.md#what-it-reads-and-writes)). Backups are made one at a time, so two saves at once do not remove each other's copy. Only files named the way the app names a backup are removed; a `backups` folder that is a link is not used. |
| Factory, the page's side | `backend/factory/api.py`, `disk_store.py`, `texts.py` | Answers `/api/factory/...` from the files the factory wrote under `data/factory/`. A press on the page becomes one file in `data/factory/record/inbox/`, which the factory takes and settles; a press never changes a request, calls GitHub or starts an agent by itself. A plan is shown only when it matches the hash that was recorded for it, and an approval names that hash. |
| Factory, the second program | `backend/factory/resident.py` and the rest of `backend/factory/` | The program you start with `python3 -m factory.resident`. `machine.py` holds every state and what may follow it, `runner.py` starts the roles, `worktree.py` keeps the clone and the worktrees, `github.py` is the only part that writes to GitHub. The design is [factory.md](factory.md), in Japanese. |
| Factory, starts by the app | `backend/factory/starts.py`, `starter.py`, `agents/` | Used only when you start the factory with `--start-with app`. The factory leaves an ask in `data/factory/starts/`; the backend compares it with the factory's own record, asks Kiro Crew to start the role, and writes back the run's ID or why there is none. `agents/` holds the ten copies of the kit's roles that are started this way. They differ from the kit in name and description only, which `tests/test_factory_starts.py` checks. |
| Caller check | `backend/proxy_auth.py` | Accepts only requests Kiro Crew signed. Every route but `/api/status` (the app's name and version) also needs the person's own dashboard session, to read as much as to write: an agent, a cron job or another app can neither read the agents and records through the app nor edit or install. |

The page gets `@kirocrew/app-sdk` and React from the dashboard at run time; they
are not installed from npm.

## Environment variables

Two exist, for tests and for trying the app against other records:

| Variable | Without it | What it sets |
|---|---|---|
| `AHK_KIRO_HOME` | `~/.kiro` | The folder the app reads agents and records from |
| `AHK_DATA_DIR` | `<app>/data` | The app's own data folder |

The factory's own program reads the first as well and takes the data folder as
`--data`: give it the same two. How the app deals with Kiro's own `KIRO_HOME` is
in [What it reads and writes](app.md#what-it-reads-and-writes).

## Check

One command says pass or fail:

```bash
bash scripts/check.sh
```

It builds the page first, then type-checks and tests it while the Python
tests run; the Python tests write to the terminal as they go, and the page's
checks are printed after them. When `kirocrew` is on the `PATH`, it also
validates the specs in `kit/agents/`, `agents/` and `dev-agents/`. The Python
tests run through `python3 scripts/run_tests.py`: the modules under `tests/`
in processes of their own, a long module cut into pieces, as many processes at
once as the machine has CPUs (up to 8; `TEST_WORKERS=<n>` sets the number). A
line says when each process starts, its output is printed whole once it ends,
and the failures, errors and skips are listed at the end. `TEST_WORKERS=1`
runs them one after another with `python3 -m unittest discover -s tests`, as
before.

CI runs the same command on Ubuntu, with Python 3.12 (the one Kiro Crew ships
for app backends) and 3.14. There it also fails when the committed `ui/dist`
differs from what the build produces, so a change to the page must come with a
rebuilt `ui/dist`. CI has no macOS job: run the command yourself on a Mac when a
change touches paths or processes.

Some tests read the README. They look for its headings, for a few sentences on
the approvals, for the versions of `git` and `gh`, and they run the lines that
move the factory's record. The app's pages and error messages name those
headings too, so change a heading only together with them.

## Dependabot

Dependabot's pull requests are merged without a person once a day, at 04:00
Japan time, by `.github/workflows/merge-dependabot.yml`. It merges only one that

- Dependabot alone wrote,
- has checks that are all green and no conflict with `main`,
- is a minor or patch update, or a bump of a pinned action.

A major update, a red or missing check, a conflict, or a branch with anyone
else's commit keeps it open, and the run's log says why. When GitHub refuses a
merge or a call fails, that pull request stays open, the others are still
judged, and the run ends red with the reason in its log.

The rules are in `scripts/merge_dependabot.py`, tested by
`tests/test_merge_dependabot.py`. From the Actions tab you can run it by hand
with dry run on to see what it would do. Dependabot proposes a release a week
after it came out (`cooldown` in `.github/dependabot.yml`), security updates
excepted.

## The review agents

`dev-agents/` holds the specs of the three review agents used while this app is
worked on: one for the code, one for the page as a person meets it, and one for
a new version as the App Store's maintainers meet it. They have the shell, to
run the checks, and no file-writing tool; their prompts tell them not to change
files.

They are not part of the app: `app.json` lists the ten copies in `agents/`, no
other agent and no skill. The kit's agents are installed only from the page,
when you press install.

## What a clone has that the installed app does not

Five parts of a clone are for the people who work on the app. The installed
app never reads or runs them:

- `qa/preview/`: the page in a plain browser on made-up data, for pictures and for the factory's QA role.
- `.factory/qa.md`: the recipe the factory's QA mode follows when it checks this repository.
- `dev-agents/`: the three review agents above.
- `tests/`: the Python tests and their fixtures.
- `scripts/`: the check, the test runner, the store check, the icon, the Dependabot merge.

## The App Store

The App Store installs the one commit its
[catalog](https://github.com/kirodotdev/KiroCrewApps) names, so a new version
reaches people only once a pull request there moves that commit. Before opening
one, run what the catalog's maintainers run. This looks at the head of `main` on
GitHub:

```bash
python3 scripts/store_check.py
```

And this at the commit checked out here, before it is on GitHub:

```bash
python3 scripts/store_check.py --local
```

It clones the catalog and this repository into a temporary folder, runs the
catalog's own tests and tools on the commit, and lists what a person still has
to read. For an app the catalog does not list yet, it adds the entry a first
listing asks for, and prints it. It posts nothing.

The record of each version, in Japanese, is in [`docs/releases/`](releases/): what
was checked, the text of the pull request, and the steps that publish it.

## Pictures

All of them are under `assets/`. `app.json` lists what the App Store shows.

| File | Used by | What it is |
|---|---|---|
| `icon.svg`, `icon.png` | Store | The icon: three nodes and two lines on a dark rounded square. The PNG is 512 by 512, written by `python3 scripts/make_icon.py 512` with the standard library alone. |
| `hero-light.svg`, `hero-dark.svg`, and a `.png` of each | Store | The picture on store cards: the live graph as shapes, with no words. One drawing in the two themes' colours. `app.json` names the PNGs, the SVGs drawn at 1600 by 900: the store's catalog takes no SVG. |
| `screenshots/live-*.png`, `agents-*.png`, `spend-*.png`, `edit-*.png`, `kit-*.png`, `install-*.png` | Store and README | Six pictures, each in light and in dark, 1200 wide: the live graph, an agent's capabilities, what each agent cost, the edit form, the kit, and the files an install would write. |
| `screenshots/factory-light.png`, `factory-dark.png` | README only | The factory's list of requests, 1200 by 860. |
| `screenshots/factory-qa-light.png`, `factory-qa-dark.png`, `factory-qa-detail-light.png`, `factory-qa-detail-dark.png` | README only | The QA page: the list of QA runs, and the run of pull request #7 that was reported READY, with its report. Taken from the QA preview's made-up record with `browser.mjs shots --views factory-qa,factory-qa-detail` (below); not in the store's list, and not under `assets/` until the README shows them. |

**The six** show the page as it is now, drawn from the committed
`ui/dist/index.mjs` with made-up answers and never from a running app. Take all
twelve again in one go, so that they agree with each other.

The committed way to open the page outside Kiro Crew is the QA preview under
[`qa/preview/`](../qa/preview/README.md): `serve.py` serves the committed
`ui/dist/index.mjs` as it is, with React and a stand-in for the SDK built by
`npm run qa:build` and a theme sheet of its own, in front of the app's real
backend on the test fixtures; `browser.mjs shots` drives a headless Chromium and
takes every view in light and dark (fourteen views, the two of the QA page among
them: `factory-qa` and `factory-qa-detail`), and `browser.mjs eval` reads
something off the page. It leans on nothing inside Kiro Crew and on no network. It is also the
base of the QA recipe, `.factory/qa.md`. Its pictures show the fixtures' data
and the system's fonts. The store pictures were taken with richer data and the
dashboard's own fonts, so the record of how stays below. `browser.mjs` covers
the browser side of it, and the sizes, the presses and the checks still hold;
the server side needs the answers below in place of the backend's, which the
committed server does not give yet.

*The server.* It listens on `127.0.0.1` only and serves one HTML page, the
committed `ui/dist/index.mjs`, `fakeBackend` from `ui/test/sample.ts` (Node's
`stripTypeScriptTypes` makes it plain JavaScript), and the dashboard's own files
from `kiro_crew/static/dist` of an installed Kiro Crew (0.16.1 at first, 0.17.0 on
2026-12-28; the folder is under `KiroCrew.app/Contents/Resources/backend-dist/`,
and `index.html` does not name the `shared-modules` file, so find it in
`assets/`). The HTML page

1. has the stylesheets and the import map of the dashboard's `index.html`, and
   none of its scripts,
2. puts the app into a box 100vh high, `display: flex; flex-direction: column`,
   so that the menu's ground reaches the lower edge,
3. sets `mc-lang` to `en` in `localStorage`, then imports
   `assets/shared-modules-*.js`. That fills `window.__kirocrew_modules` with the
   dashboard's React, SDK and components, which the import map leads to. The
   dashboard's own start comes with it and has no place on this page. With
   0.16.1 it only made React say once that a container was missing. With 0.17.0
   it goes further: it asks the dashboard's own routes (a 404 for each is
   harmless), writes its colour theme `kiro-light` over `data-theme`, and puts
   a notification region and an overlay root into the body, whose guide pill
   says "not found" once its fetch has failed. Right before each picture, set
   `data-theme` back to `light` and take everything but `#root` out of the body,
4. replaces two parts of `@kirocrew/app-sdk` there: `useAppApi` answers from
   `fakeBackend`, with the data below given by path, and `useAppInfo` says the
   app's name and version. `ProjectPicker` stays the real one, closed,
5. imports the app and draws it into the box with the `createRoot` of the
   dashboard's React,
6. has the rule
   `*, *::before, *::after { animation: none !important; transition: none !important }`.
   Do not ask for reduced motion instead: the live graph then says under the
   picture that motion is off.

*The browser.* Chrome without a window, a profile used once, `--hide-scrollbars`,
the language `en-US` and the time zone UTC. The window is 1350 wide at scale 8/9,
which makes a PNG exactly 1200 wide; at 1200 and scale 1 the menu leaves the live
graph too little room. If a PNG is not 1200 wide, change the scale and never the
picture. Started from an agent's shell, Chrome hung without `--no-sandbox`. Open
nothing but this page with it.

*What to press.* Load the page anew for each row. A name in the second column is a
`data-testid`. The height is that of the window, a multiple of 9.

| Picture | Press, in this order | Ready when | Height, PNG |
|---|---|---|---|
| `live` | `tab-live`, then the card `[aria-label="Select ahk-developer: Subagent, Running"]` | `live-detail` says "Implement the CSV export" | 972, 864 |
| `agents` | `tab-agents`, `agent-open-ahk-developer` | `agent-detail` shows the start of the prompt | 1089, 968 |
| `spend` | `tab-spend`, the `summary` in `spend-row-ahk-developer` | `spend-table` is there and the breakdown is open | 1098, 976 |
| `edit` | `tab-agents`, `agent-open-ahk-developer`, `agent-edit` | `agent-form` is there | 1080, 960 |
| `kit` | `tab-kit`, `kit-select-missing` | `kit-plan-ahk-quality` is there, `kit-install` can be pressed | 1008, 896 |
| `install` | `tab-kit`, `kit-select-missing`, `kit-see-files` | as for `kit` | 972, 864 |

The card is an SVG shape without `click()`: send it a `click` event that bubbles.
Wait for each thing to be there before you press it. For every picture wait also
until the text of `tab-factory-waiting` starts with 2 (words for a screen reader
follow it), which comes later than the page, and until the fonts are in
(`document.fonts.ready`).

*Right before each picture:*

1. Scroll `.ahk-page` to its top, except for `install`. With 0.17.0, first put
   `data-theme` back to `light` and take the dashboard's own elements out of the
   body (step 3 above), and again before the dark one.
2. Take the focus off (`document.activeElement.blur()`), set `scrollLeft` of every
   `input` to 0 (the form opens with its first field scrolled to the end), and
   move the mouse to the lower left corner.
3. Collect the words on the page: `document.body.innerText`, the values of the
   visible inputs, text areas and selects, and the text in the SVG.
4. Take the light one, change only `data-theme` on `<html>`, and take the dark
   one. The words of the two must be the same.

*The data.* `now` is `2026-12-23T18:10:20Z` in every answer, no project is chosen
(`project` is empty), `problems` is empty, and a file is at
`/Users/sam/.kiro/agents/<name>.json`. Times below are UTC, in December 2026
unless they say otherwise. The paths are those under
`/apps/agent-harness-kit/api`.

`/activity`: `show` is `recent`, `window_seconds` 3600, `limit` 40, `total` 15,
`hidden` 6, `recent` and `agents` empty, and `counts` has 3 running, 5 idle, 7
done. Every folder is `/work/demo-shop`. There are two chats, A and B, and an edge
from each to what it started, at the time that one started. The text is the `label` of a
chat and the `task_preview` of a subagent, whose `label` is its agent. `updated`
is 18:10 for what is running and two minutes after the start for the rest. Seven
subagents are the most the picture has room for.

| Started by | Agent | State | Started on the 23rd | Text |
|---|---|---|---|---|
| nothing: chat A | `ahk-crew` | running | 17:54 | Add CSV export to the reports page |
| A | `ahk-quality` | running | 18:04 | Write and run tests against the export. |
| A | `ahk-developer` | running | 18:03 | Implement the CSV export endpoint and its tests. |
| A | `ahk-architecture-reviewer` | done | 17:59 | Review the design for hidden dependencies. |
| A | `ahk-architect` | done | 17:57 | Design the export module and its contract. |
| A | `ahk-product` | done | 17:55 | Turn the request into requirements. |
| nothing: chat B | `kirocrew` | idle | 17:20 | Fix the flaky login test |
| B | `ahk-quality` | done | 17:30 | Run the login test 50 times and report. |
| B | `ahk-developer` | done | 17:22 | Find why the login test fails on CI. |

`/agents`: `dormant_days` is 30, `sessions` and `subagents` are empty, and the
rows are in this order. The kit's eleven have the description, model and tools of
`kit/agents/*.json`, the ten copies those of `agents/*.json`. The other four are
`sonnet` with a one-line description.

| Agent | Origin | State | Runs | Last active | Tags |
|---|---|---|---|---|---|
| `ahk-crew` | `kit` | running | 3 | 23rd, 18:10 | |
| `ahk-developer` | `kit` | running | 2 | 23rd, 18:10 | build |
| `ahk-quality` | `kit` | running | 2 | 23rd, 18:10 | build, review |
| `ahk-architect` | `kit` | idle | 1 | 23rd, 17:59 | |
| `ahk-architecture-reviewer` | `kit` | idle | 1 | 23rd, 18:01 | review |
| `ahk-delivery` | `kit` | idle | 1 | 23rd, 13:10 | |
| `ahk-design` | `kit` | idle | 1 | 21st, 15:30 | |
| `ahk-devsecops` | `kit` | idle | 1 | 20th, 11:00 | |
| `ahk-pipeline-deploy` | `kit` | idle | 1 | 23rd, 14:10 | |
| `ahk-product` | `kit` | idle | 1 | 23rd, 17:56 | |
| `ahk-product-lead` | `kit` | idle | 1 | 22nd, 09:40 | review |
| `data-checker` | `machine` | idle | 1 | 11th, 18:10 | |
| `docs-writer` | `machine` | idle | 1 | 19th, 18:10 | docs |
| `kirocrew` | `builtin`, read-only | idle | 1 | 23rd, 17:48 | |
| the ten `ahk-factory-*`, by name | `machine` | dormant | 0 | never | |
| `release-notes` | `machine` | dormant | 0 | never | |

`/agents/detail`: `ahk-developer` as `kit/agents/ahk-developer.json` has it,
`format` `json`, not read-only.

`/spend`: `days` is 30, `since` `2026-11-24`, `recorded` true, `unpriced` 0
everywhere, and `elsewhere` is all zeros. `total` is the sum of the rows. Each row
has one entry in `models` and one in `uses`, with the row's own amounts. `last` is
"Last active" above, and the 23rd, 18:00 for the row without a name.

| Agent | `cost` | `estimated` | `credits` | `turns` | `tokens` | Model | Use |
|---|---|---|---|---|---|---|---|
| `ahk-developer` | 144.00 | 48.00 | 0 | 80 | 10200000 | `opus` | `subagent` |
| `ahk-crew` | 136.00 | 42.00 | 0 | 180 | 9480000 | `opus` | `dashboard` |
| `ahk-quality` | 80.00 | 40.00 | 0 | 80 | 6390000 | `sonnet` | `subagent` |
| `kirocrew` | 59.40 | 0 | 0 | 180 | 3160000 | `sonnet` | `dashboard` |
| `ahk-architect` | 38.00 | 0 | 0 | 20 | 2020000 | `opus` | `subagent` |
| an empty name | 0.32 | 0 | 0 | 80 | 42500 | `sonnet` | `bg:chat_title` |
| `docs-writer` | 0 | 0 | 14 | 40 | 21200 | `sonnet` | `subagent` |

`/kit` and `/kit/plan`: the eleven files of `kit/agents/`, by file name, each with
its name, description and tools, the state `missing`, `exists` false, and the
file's own text as `content`.

`/factory/requests` and `/factory/status`: those of the two pictures of the
factory, steps 2 and 3 below. They give the 2 in the menu. The page also asks
`/factory/qa` for that number and the dashboard's `/api/approvals`; it copes
when they throw, and an empty list for each (`{now, runs: []}` and `[]`) keeps
the console quiet.

*Afterwards* look at all twelve, and check that

- the menu has the factory in it, the kit's agents have no model `auto`, and
  nothing says "Loading…" or shows an empty frame or a red notice,
- these are whole inside the window, above the bar at the lower edge where there
  is one: the counts, all nine cards and the legend (`live`), the kit's eleven
  rows and one dormant row (`agents`), all seven rows and the notes under them
  (`spend`), the form down to Save and Cancel (`edit`), six rows (`kit`), the
  eleven files (`install`). If not, make the window higher by 9 at a time, the
  same for light and dark,
- no table or graph is wider than its frame,
- the words collected have no mail address, no key, no folder but `/Users/sam`,
  and no name of a person, a machine or a private repository,
- each file is 1200 wide, at most 1 MiB, and has no `tEXt`, `iTXt`, `zTXt`, `tIME`
  or `eXIf` chunk.

If one of the twelve fails, commit none of them.

**The two of the factory** have a window and a scale of their own, in step 5. To
take them again:

1. Serve the committed `ui/dist/index.mjs` from a small server on `127.0.0.1`,
   with the styles, fonts and components of an installed Kiro Crew, read from
   its own files (0.16.1, then 0.17.0 with the two steps above for its start).
   The server used for these is not kept here;
   `qa/preview/serve.py` does the same today with a theme sheet and SDK stand-in
   of its own and the backend's answers. Ask no running app for anything.
2. Answer the page's calls with `fakeBackend` in `ui/test/sample.ts` and the
   examples in `tests/fixtures/factory/api/`: `requests.json`, `status.json`,
   and an empty list of actions.
3. Leave out the request in the state `received`, and give the other four titles
   that fit in two lines and numbers of their own:

   | State | Title | Issue | Pull requests |
   |---|---|---|---|
   | `needs_attention` | Add a dark theme to the invoice page | #37 | #95 |
   | `awaiting_approval` | Let a customer pick a delivery date | #45 | none |
   | `building` | Export the order list as CSV | #42 | #101 |
   | `done` | Show the stock count on the product page | #31 | #88, #89 |

4. Set the language to English and the time zone to UTC, and press "Factory" in
   the menu.
5. Use Chrome without a window, 1200 by 860 at scale 1, with a profile used
   once. It needed `--no-sandbox`; open nothing but this page with it. Between
   the two pictures change only `data-theme` on `<html>`.
6. Look for mail addresses, folders of a machine and keys in the words on the
   page, and keep each file under 1 MB.

## The two READMEs

`README.md` is in English. The app's pages, its error messages and the tests
name its headings. `README.ja.md` says the same in Japanese, for people who read
only that one. Change the English one first, and the Japanese one in the same
pull request. Neither is longer than 450 lines.

**What is the same in both.** No test compares them, so check it by hand:

1. The headings: how many there are, their levels and their order.
2. The lines in the code blocks. A comment may be translated.
3. The pictures: each `src` and `srcset`, in the same order.
4. In each section, how many numbered steps, bullets and table rows there are.
5. In each section, the versions, amounts, times and counts, such as 0.16.1,
   2.32, 20 US dollars, two hours and ten starts.

The first command compares 1 and 4, the second 3, the third 2. Each prints
nothing when the two agree:

```bash
diff <(grep -oE '^ *(#+|-|[0-9]+[.]|[|]) ' README.md) <(grep -oE '^ *(#+|-|[0-9]+[.]|[|]) ' README.ja.md)
diff <(grep -oE '(src|srcset)="[^"]+"' README.md) <(grep -oE '(src|srcset)="[^"]+"' README.ja.md)
diff <(awk '/^ *```/ { c = !c; next } c' README.md) <(awk '/^ *```/ { c = !c; next } c' README.ja.md)
```

For 5, read the two side by side, section by section. The Japanese need not be
word for word, but no fact or step may be missing, and no warning may be weaker
than in English.

**How the Japanese one is written.**

- A paragraph or a list item is one line, with at most 300 characters to read.
  GitHub shows a line break as a space, which leaves a gap inside a Japanese
  sentence.
- `Run the factory`, every heading under it, and
  `Move the factory's record, once` have the English name in parentheses,
  because the app sends people there by that name. A link to such a heading is
  `#工場を動かす-run-the-factory`.
- The words are those of the Japanese tables in `ui/src/words.ts` and
  `ui/src/factory/words.ts`. A button has its English name beside it the first
  time.
- A link to one of this repository's documents in English is followed by `(英語)`.
  A link to another site is not.
