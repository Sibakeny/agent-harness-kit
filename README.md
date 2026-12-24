# agent-harness-kit

A Kiro Crew app that gives a team a ready-made set of agents (a harness) and
shows what the agents on this machine are doing. It installs a kit of eleven
agent definitions, one of them a coordinator you talk to, lists every agent
definition with where it came from and when it
last ran, shows what each agent cost, lets you read and change what each agent
may do, and draws the running
sessions and the subagents they started as a live graph. A second program,
which you start yourself, can take a request to merged pull requests with
those agents: [the factory](#run-the-factory). What the app is for, and
the conditions it has to meet, are in [docs/spec.md](docs/spec.md). The page
is in Japanese and in English and follows the dashboard's language.

<picture>
  <source media="(prefers-color-scheme: dark)" srcset="assets/screenshots/live-dark.png">
  <img alt="The live graph: a chat on the left, the subagents it started on the right, and the one you picked in words" src="assets/screenshots/live-light.png">
</picture>

This picture shows the page in its earlier layout. The one it has now is
described below.

## What it does today

The page has five views: Now, Factory, Agents, Spend and Kit. The nav at the
left leads to them and shows where you are. While Factory is open, the factory's
own pages stand under it, and from every view a number beside it says how many
requests wait for you. Where the app has less than 760 pixels of width, the nav
stands above the content. On Now, Agents and Spend you can pick a project; the
factory and the kit do not go by it.

- **Live graph.** Every session (chat, cron run) and every subagent is one
  card: a state mark, the agent's name, and one quiet second line (a chat's
  title, a subagent's instruction). The picture reads from left to right: a
  parent in one column, what it started in the next, and a curve from the
  parent to each child, so cards never overlap and the text stays inside its
  card. A chat's card has rounded corners, a subagent's has round ends. The
  mark tells the state without colour: a filled dot is running, an open ring
  is idle, a tick is done. A ring pulses around the mark of a running card, a
  new call flows along its curve for six seconds, and a new card fades in.
  By default the picture shows **Recent**: what is running, what changed in the
  last hour, and the parents above those. **All** shows everything. Either way
  a picture has at most 40 cards (running first, then the most recent); the
  page says how many more are not shown, and the counts above the picture are
  of everything. Pick a card to see its agent, folder, state and the task it
  was given, beside the picture or, on a narrow page, under it. "Open
  definition" there leads to the agent on Agents, when it is in that list. The
  page reads Kiro Crew's records again every two seconds while Now is shown, so
  a change is on screen within three. With the OS setting "reduce motion"
  nothing moves and the state is told by the marks and by colour. Under the
  picture the same is given as two tables for screen readers, which you can fold
  away.
- **Inventory.** Every agent definition in `~/.kiro/agents/` and in the picked
  project's `.kiro/agents/` is listed, JSON and Markdown alike, with its
  origin (machine, project, kit, built-in), when it last ran, how many runs the
  records hold, and whether it is running or dormant. An agent name that only
  appears in the records, with no definition file, is listed as "undefined".
  Pick a project to keep only what ran there. Dormant means no run for longer
  than the threshold (30 days by default, changed on Agents).
- **Run ledger.** Kiro Crew removes a finished subagent's record after about an
  hour (seven days after an abnormal end), and the session file that remains
  does not name the agent. So that an agent that ran this morning is not listed
  as "never ran", the backend notes each subagent run in `runs.json` in the
  app's own data folder, at start and every ten minutes: the agent's name, when
  it last moved, the run's ID, the parent session and the folder, and nothing
  else (no task text, prompt, model or result). At most 2,000 runs are kept one
  by one; older ones are folded into a count and a last time per agent. Runs
  from before the app was installed cannot be counted.
- **Spend.** What each agent cost over 7, 30 or 90 days, the most expensive
  first: its share, dollars, credits, how many times it answered, the average
  per answer and the tokens, and a breakdown by model and by what it was used
  for (chats, subagent runs, tidying memory and so on). The numbers are Kiro
  Crew's own usage records, one per answer. Dollars are a guide at API prices,
  not what a flat-rate plan charges; dollars and credits are never added
  together. Kiro Crew may write 0 for the first answer on a conversation it
  loads again: a run picked up, the first answer after a restart, a subagent
  that reuses an earlier conversation. The page works that amount out from the
  tokens, at the rate recorded for the same model and the same kind of use,
  marks it "about", and shows the recorded and the estimated part apart. The
  rate is the median of the recorded rows, so a few odd rows do not move it.
  A cache read costs a different share of the input price by model (0.025,
  0.05 or 0.1) and the rows name models loosely, so that share is chosen from
  the rows too: the one that makes their prices agree best. With fewer than
  three recorded amounts to go by it gives none and says how many answers are
  missing. Pick a project to see what its chats and the runs they started cost;
  a run is placed by its parent chat, or by its folder when that is a real
  folder and not the one Kiro Crew made for the run; what the records do not
  tie to any project is said on a line of its own.
- **Read and edit.** Open an agent to see its description, model, prompt,
  tools, MCP servers, skills and resources. Change the description, model,
  prompt and tool list and save: the file is validated first, a copy of it as
  it was is kept in the app's data folder (one per file, removed after 30
  days), and only the changed fields are rewritten. After the dashboard saves
  an agent, the page reads it again and says so if the description, prompt or
  tools that were saved are not what you asked for (the dashboard may store a
  model under another name, so the model is not compared). A project agent's
  JSON file is written back as 2-space JSON, so a file laid out another way
  (on one line, or with tabs) can change on every line in a git diff, though
  its keys, their order and its values stay as they were. Kiro Crew's own
  agents are read-only here: `kirocrew.json`, `kirocrew-worker.json` and the
  other files Kiro Crew writes into that folder (`backend/agents.py` holds the
  list of names, from Kiro Crew 0.15.0; a name that is not on it, such as your
  own `kirocrew-custom.json`, stays editable, and a file of one of those names
  in a project's `.kiro/agents/` is the project's). So is a Markdown
  definition in `~/.kiro/agents/`: edit that file itself. So is an agent whose
  name does not point at one file: when two files in the folder answer to the
  same name, the page tells you to edit the file. Packages keep agents of
  theirs in that folder too; the dashboard refuses to change those, and the
  page shows its reason. Tags live in the app's data folder, never in the
  definition files, and the list filters by tag.
- **Kit.** Eleven agents. One is the coordinator, `ahk-crew`, the agent you
  talk to (below). Ten are roles adapted from the expert personas of
  [AI-DLC](https://github.com/awslabs/aidlc-workflows) 2.11.3 (MIT-0), for
  Kiro Crew:
  `ahk-product`, `ahk-design`, `ahk-delivery`, `ahk-architect`,
  `ahk-devsecops`, `ahk-developer`, `ahk-quality`, `ahk-pipeline-deploy`,
  `ahk-product-lead`, `ahk-architecture-reviewer`. AI-DLC has fourteen; its
  AWS platform, compliance and operations agents and its workflow composer
  are left out, and what only works inside an AI-DLC workflow (stages, gates,
  its own commands) is taken out of the ten. The two reviewers can only
  read: they have no file-writing tool and no shell. `ahk-devsecops` has no
  file-writing tool either, but it has the shell, to run scanners. A shell can
  change files, so its prompt tells it not to; nothing else stops it. The page
  shows each as missing, unfinished, installed, or changed (its file is not
  what this version's kit holds), previews every file it would write, and
  writes only when you press install; a file that already exists is overwritten
  only when you tick it.
  Overwriting puts back what the kit defines; MCP servers and skills you added
  to that agent stay. No kit agent has a tool approved in advance. Each
  definition pins a model by its generic name: `opus` for the coordinator,
  the developer, the architect, both security and architecture reviewers
  and the deploy role, `sonnet` for product, design, delivery, quality and
  the product-lead reviewer. `auto` had run every role on the provider's
  top tier, the slowest. Change a pin on Agents, or pass `model`
  on a single `spawn_run` to raise one run. An install
  is two steps, the dashboard makes an empty agent and then fills it in; if
  the second step fails, what is left is that empty agent, with no prompt and
  the dashboard's three reading tools (`fs_read`, `grep`, `glob`) approved
  (fewer, where a policy of the machine withholds some).
  The page shows it as unfinished, and installing again fills it in. A kit
  file that is there and does not read as an agent is not overwritten from
  the page: the dashboard could not find it by its name. Neither is one the
  disk spells another way (`AHK-Product.json`). After the dashboard saves,
  the page reads each file again and counts it as written only when it holds
  what the kit defines; otherwise it says so and tells you to look in the
  folder. Nothing is written outside `~/.kiro/agents/`.
- **Coordinator.** `ahk-crew` talks with you, makes changes of a few lines,
  joins the results and checks them. Product work goes to the roles even when
  it could do the work itself: code to `ahk-developer`, a new screen or an
  icon to `ahk-design`, a new part to `ahk-architect`, the review of a change
  to `ahk-architecture-reviewer`. Your word goes first: name an agent for a
  job, or tell it to do the job itself. It says who does what before it
  starts, and tells you when an agent waits for your approval. Asked about a
  request of the factory, it reads the factory's file and tells you; its prompt
  says never to approve a plan for you. It hands work, by
  name, to the ten roles and to Kiro Crew's own agents: `kirocrew-worker`,
  `kirocrew-conductor`, `kirocrew-team-lead`, `kirocrew-pipeline-conductor`
  and `kirocrew-security-conductor`. Its prompt says what to hand each role
  and in what order, when each of Kiro Crew's agents fits and that the rest
  of them are Kiro Crew's internal machinery (and `kirocrew-ledger-conductor`
  a deprecated alias), that the two reviewers write nothing and a role never
  reviews its own work, how a brief is written (what, which files, the mark of
  done), that every result is checked before it is reported, and what to do
  when the spawn tool refuses a name: pick from the names it answers with, or
  do the work itself, and say so. It is the most capable agent in the kit: it
  has the shell and file writing, reads the web (`web_fetch`, `web_search`),
  and names Kiro Crew's own two servers whole, `@kirocrew-core` and
  `@kirocrew-cron`. The core server is more than spawning, memory and
  learning: on this machine it also offers the browser, AWS access, messaging
  and notifications, artifacts and their deployment, knowledge documents,
  workflows and hooks. The cron server makes scheduled jobs that can run any
  agent. Like every kit agent it has no tool approved in advance, so where
  the dashboard's approval mode asks, every spawn, cron and core call asks.
  The kit file holds tool names only, no `mcpServers` and no path of a
  machine. When the dashboard saves that tool list it writes an entry for
  each of the two servers under `mcpServers` itself: how the server starts on
  this machine, Kiro Crew's own `KIROCREW_*` environment when the install
  needs it, and a registry mark on a governed install. Kiro Crew writes each
  of those anew at every session start, so the page leaves exactly those out
  when it judges installed or changed. A restriction written into such an
  entry by hand (`disabled`, `disabledTools`, `timeout`) is read as written
  by kiro-cli and counts as a change, as does any other key there, any other
  server, one of the two entries missing, and any field you changed. What
  `ahk-crew` inherits from Kiro Crew's own `kirocrew` agent: the memory and
  lessons Kiro Crew gives every agent, the core and cron servers, the web
  tools, and the agents it can hand work to. What does not reach it: the
  `kirocrew-guide`, `kirocrew-mate` and (where computer use is on)
  `kirocrew-computer` servers; the built-in tools `code`, `introspect`,
  `session`, `report` and `tool_search`; the tools `kirocrew` has approved in
  advance; its hook that writes every shell command to an audit log; skills
  (none is bound: a skill's key is not known to be the same on every machine,
  and Kiro Crew's conducting skills assume the work ledger); and conducting
  through the work ledger (`kirocrew-work` and `kirocrew-dashboard` are
  servers Kiro Crew assigns by hand; an install cannot add them). Steering
  files depend on the harness: on Kiro CLI, kiro-cli reads `~/.kiro/steering`
  and the project's `.kiro/steering` itself, so they reach `ahk-crew`; on
  Claude Code, Codex, OpenCode and Pi, Kiro Crew loads them for its default
  agent only, so they do not. To talk to it, pick `ahk-crew` in a new chat's
  agent selector. To make it the default for new chats, open Customize →
  Custom agents and pick it in "New sessions use" (this writes
  `agent.default_agent`).
- **Factory.** This view shows each request of the factory: where it stands, its
  plan, its pull requests, what it cost so far, and what waits for you. You can
  send a request, approve its plan, resume or cancel it, and change the
  factory's settings. The view does none of the work: it reads what the
  factory's own program wrote and leaves your presses in a folder for it. As
  long as that program does not run, the view says so, and its page "Factory
  status" gives the command that starts it. See
  [Run the factory](#run-the-factory).
- **Requests to us.** A link at the top of the page, in every view and before a
  project is picked, opens this repository's request form on GitHub in a new
  window, with the app's version filled in when the dashboard says it. The app
  sends nothing itself: you post the issue with your own GitHub account. The
  address carries the version and nothing else, no project path, agent name or
  error text, because an issue there is public.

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
| Spend | `backend/spend.py` | Adds up `~/.kiro/crew/usage/tokens/<day>.jsonl` per agent, model and use. It reads the files named exactly by a day (`2026-12-19.jsonl`) of the last 90 days (each at most 64 MB), again only when one changed, and writes nothing. A line that is not a row is counted and reported; the others still count. |
| Edits | `backend/edits.py` | Changes description, model, prompt and tools in a project's definition file; for one in `~/.kiro/agents` it makes the same checks and the backup, and the page has the dashboard save it. The dashboard finds an agent by name, so the edit is refused when the name is not a plain one, when another entry in the folder answers to it (a hidden file and a link count), or when the file is one the dashboard would not read by that name (a link, one file under two names, a file in a folder below, a file the disk spells another way than it was asked for: the dashboard compares names letter for letter). After the save the page reads the agent again and reports a difference. There is a version check so a stale page cannot overwrite a newer file (409). Before anything is written the result is read back: it must be the file as it was plus exactly what was asked. A value with a line break in a Markdown definition is written quoted on one line, so it cannot become a second field. A Markdown definition whose frontmatter is not one field a line (YAML allows more) is shown but not edited here. |
| Kit | `backend/kit.py`, `kit/agents/` | The eleven specs, their install state, the preview plan, and what to ask the dashboard to save. A kit agent that is there already is handed to the dashboard only when its name means that one file; otherwise it is reported and left as it is. The state is judged on the file without what the dashboard writes into the two `mcpServers` entries for `@kirocrew-core` and `@kirocrew-cron` and Kiro Crew rebuilds at every session start (`agents.comparable`); a restriction written there by hand still counts. |
| App data | `backend/store.py` | `settings.json`, `tags.json` and `backups/` under the app's data folder; atomic writes that keep the replaced file's permissions. A backup is the whole file as it was, so it holds whatever the definition held, a key in an MCP server's settings included. It can be read by you alone, and the app makes the `backups` folder yours alone as well (where the system does not allow that, the copy is still made and is still yours alone); the next backup of the same file replaces it, and it is removed after 30 days, while the app is enabled (see below). Backups are made one at a time, so two saves at once do not remove each other's copy. Only files named the way the app names a backup are removed; a `backups` folder that is a link is not used. |
| Factory, the page's side | `backend/factory/api.py`, `disk_store.py`, `texts.py` | Answers `/api/factory/...` from the files the factory wrote under `data/factory/`. A press on the page becomes one file in `data/factory/record/inbox/`, which the factory takes and settles; a press never changes a request, calls GitHub or starts an agent by itself. A plan is shown only when it matches the hash that was recorded for it, and an approval names that hash. |
| Factory, the second program | `backend/factory/resident.py` and the rest of `backend/factory/` | The program you start with `python3 -m factory.resident`. `machine.py` holds every state and what may follow it, `runner.py` starts the roles, `worktree.py` keeps the clone and the worktrees, `github.py` is the only part that writes to GitHub. The design is [docs/factory.md](docs/factory.md). |
| Factory, starts by the app | `backend/factory/starts.py`, `starter.py`, `agents/` | Used only when you start the factory with `--start-with app`. The factory leaves an ask in `data/factory/starts/`; the backend compares it with the factory's own record, asks Kiro Crew to start the role, and writes back the run's ID or why there is none. `agents/` holds the ten copies of the kit's roles that are started this way. They differ from the kit in name and description only, which `tests/test_factory_starts.py` checks. |
| Caller check | `backend/proxy_auth.py` | Accepts only requests Kiro Crew signed. Every route but `/api/status` (the app's name and version) also needs the person's own dashboard session, to read as much as to write: an agent, a cron job or another app can neither read the agents and records through the app nor edit or install. |

The page gets `@kirocrew/app-sdk` and React from the dashboard at run time; they are not installed from npm.

Two environment variables exist for tests and for trying the app against other
records: `AHK_KIRO_HOME` (default `~/.kiro`) and `AHK_DATA_DIR` (default
`<app>/data`). The factory's own program reads the first as well and takes the
data folder as `--data`; give it the same two. The app reads `~/.kiro`: if you moved Kiro's folders with
`KIRO_HOME` or `KIROCREW_HOME`, this version does not follow them. A Kiro
Crew started with `KIRO_HOME` saves agents under that folder, so there the
app refuses to save or install an agent of the machine and says why: the
dashboard would change a file the app has not looked at. A project's agents
can still be edited.

## Check

One command says pass or fail. CI runs the same one on Ubuntu with Python
3.12 and 3.14 (3.12 is the Python Kiro Crew ships for app backends), one
job per Python. There is no macOS job: GitHub's macOS runners queued for
minutes and were sometimes never acquired, and nothing under test is
OS-specific. Run the command yourself on a Mac when a change touches paths
or processes.

```bash
bash scripts/check.sh
```

It type-checks, tests and builds the page, runs the Python tests
(`python3 -m unittest discover -s tests`), and, when `kirocrew` is on the
`PATH`, validates the specs in `kit/agents/`, `agents/` and `dev-agents/`.
On CI it also fails when the committed `ui/dist` differs from what the build
produces, so a change to the page must come with a rebuilt `ui/dist`.

Dependabot's pull requests are merged without a person once a day, at 04:00
Japan time, by `.github/workflows/merge-dependabot.yml`: only one that
Dependabot alone wrote, whose checks are all green, that has no conflict with
`main`, and that is a minor or patch update or a pinned-action bump. A major
update, a red or missing check, a conflict, or a branch with anyone else's
commit keeps it open, and the run's log says why. When GitHub refuses a
merge or a call fails, that pull request stays open, the others are still
judged, and the run ends red with the reason in its log. The rules are in
`scripts/merge_dependabot.py`, tested by `tests/test_merge_dependabot.py`;
from the Actions tab you can run it by hand with dry run on to see what it
would do. Dependabot proposes a release a week after it came out (`cooldown`
in `.github/dependabot.yml`), security updates excepted.

`dev-agents/` holds the specs of the three review agents used while this app is
worked on: code, the page as a person meets it, and a new version as the App
Store's maintainers meet it. They have the shell, to run the checks, and no
file-writing tool; their prompts tell them not to change files. They are not
part of the app: `app.json` lists the ten copies in `agents/`, no other agent
and no skill. The kit's agents are installed only from the page, when you press
install.

The App Store installs the one commit its
[catalog](https://github.com/kirodotdev/KiroCrewApps) names, so a new version
reaches people only once a pull request there moves that commit. Before opening
one, run what the catalog's maintainers run:

```bash
python3 scripts/store_check.py            # the head of main on GitHub
python3 scripts/store_check.py --local    # the commit checked out here, before it is on GitHub
```

It clones the catalog and this repository into a temporary folder, runs the
catalog's own tests and tools on the commit, and lists what a person still has
to read. For an app the catalog does not list yet, it adds the entry a first
listing asks for, and prints it. It posts nothing.

## Install

It needs Kiro Crew 0.16.1 or later.

1. Install the app:

   ```bash
   kirocrew app install https://github.com/Sibakeny/agent-harness-kit
   ```

   From a clone, give the folder in place of the address:
   `kirocrew app install /path/to/agent-harness-kit`.

2. Enable it in the dashboard. On the Library page, open the app's ⋯ menu,
   open Details, and press Enable. Kiro Crew shows what the app may do and asks
   you to trust it: say yes. That trusts this one app, and enables it.

3. Open "Agent Harness Kit" in the dashboard's sidebar.

In a terminal, `kirocrew app enable agent-harness-kit` enables an app that is
already trusted. Before that it is refused with `app_execution_denied`.

### What it adds even if you never run the factory

- **Ten agents in your folder.** When the app is enabled, Kiro Crew puts copies
  of the kit's ten roles into `~/.kiro/agents/`, as
  `agent-harness-kit--ahk-factory-<role>.json` with a `.template` file beside
  each. They show up among your agents as `ahk-factory-developer` and so on.
  Only the factory uses them, and only when you
  [let it](#start-roles-without-being-asked). In a chat, use the kit's own
  roles. Kiro Crew takes the copies away when you disable or uninstall the app.
- **Three more permissions.** With `=/api/spawn` the app may ask Kiro Crew to
  start those ten agents. With `=/api/approvals` and `/api/approvals/*/approve`
  a request's page may show what Kiro Crew asks before it starts a role, and
  send your yes. They reach further than that: see
  [the addresses the page may call](#what-the-page-may-call). When you update
  from a version without one of the three, Kiro Crew leaves it off until you
  approve it on the app's Details page, and the rest of the app works without
  it. Kiro Crew's automatic updates pass over a version that asks for a new
  permission: update the app yourself.
- **Two folders that are closed to agents**, `data/factory/record/` and
  `data/factory/starts/` in the app's folder. Do not make either of them, or
  `data` or `data/factory`, a link, to another disk for example: by its code,
  Kiro Crew then refuses to start agents, and not only this app's. It closes
  the two in the app's own data folder only: data that you keep elsewhere, with
  `AHK_DATA_DIR`, stays open to agents.

### After an update

Your settings, tags and backups stay, and so do the kit's agents in your folder:
an update of the app does not touch them. When the new version brings a newer
kit, the Kit view shows those agents as changed although you changed nothing.
Tick Overwrite and install to bring them in line; the old file is backed up
first. The ten copies for the factory are Kiro Crew's to renew, not yours. A
factory that runs has to be [started anew](#keep-it-running).

### Move the factory's record, once

Only for you if the factory ran on this machine with an earlier version of the
app. That version kept its record in `data/factory/state.json`, where agents can
write. The record now has a folder of its own, `data/factory/record/`, which
Kiro Crew closes to agents. The factory does not move the old one by itself, and
until you have moved it, it says so in one line and does not start. In this
order:

1. When no role is running, [stop the factory](#stop-it). Do that before you
   update: the new page no longer reaches a factory of the earlier version.
2. Update the app: `kirocrew app update agent-harness-kit`. If the update asks
   for new permissions, approve them now if you want to allow the start of a role
   on its request's page, or want the factory to
   [start roles without asking you](#start-roles-without-being-asked): open the
   app's Details on the Library page and press "Approve new permissions".
3. Restart Kiro Crew: `kirocrew restart`. An agent that was already running can
   write in the new folders until then.
4. Move the record. In a terminal, not from an agent's chat, all of these lines
   at once:

   ```bash
   (
     cd ~/.kiro/crew/apps/agent-harness-kit/data/factory && mkdir -p -m 700 record starts || exit 1
     there=$(find record starts ! \( -type d \( -path record -o -path starts \) \) ! \( -type f \( -name .lock -o -name lease.lock \) \)) || exit 1
     if [ -n "$there" ]; then
       echo "Nothing was moved. This is there already:"; echo "$there"; exit 1
     fi
     if [ -z "$(find state.json -type f -links 1)" ]; then
       echo "Nothing was moved. There is no state.json here that is a file of its own."; exit 1
     fi
     mv state.json record/state.json && echo "The record was moved."
   )
   ```

5. Open the Factory view and look at your requests before you start anything.
   They should stand as you left them, the approved plans above all: until now
   agents could write that file.
6. Start the factory [as before](#keep-it-running), or
   [with `--start-with app`](#start-roles-without-being-asked).
7. In the Kit view, install `ahk-crew` again with Overwrite. The old one looks
   for the record in the old place.

From step 2 to step 4 the Factory view is empty, as if the factory had never run.
Nothing is lost. Do not press anything there until the requests are back. A
press that still waited when you stopped the factory is not taken over: press
again.

A review that was under way may be done again, which counts as one failed try,
and a role that was sent back to mend something starts without the findings. If
a request then stops as "Needs attention", press "Resume" and it goes on.

When the lines in step 4 say that something is there already, they moved
nothing, because an agent may have put it there while the folders were still
open. That is not the only reason. In `record/inbox/` it can be a press of your
own from after the update, and in `starts/` something the app or the factory
left there when you used `--start-with app`. Look at what they name, take it
away all the same, and run them again. If it was a press of yours, press again
later.

If the factory never ran for you, there is nothing to move. Should it still say
that an earlier version kept its record there, do not move that file. It is not
the factory's: take it away.

### The app runs code on your machine

The app has a backend, `backend/server.py`: a Python program (standard library
only) that Kiro Crew starts on your machine. It listens on `127.0.0.1` only,
starts no other program, and has no install script and no hook. The factory is
a second program in the same folder. Neither Kiro Crew nor the app starts it:
it runs only when you start it yourself, and it does start others (`gh`, `git`
and `kirocrew`, and through that the agents). If you start it with
`--start-with app`, the backend asks Kiro Crew to start the factory's agents
([what that changes](#start-roles-without-being-asked)); otherwise the backend
has no agent started. What follows here is about the
backend and the page; [Run the factory](#run-the-factory) says what the second
program does. Of the two programs, Kiro Crew's trust prompt and its app sandbox
cover the backend only. The factory runs outside both, like any program you
start in a terminal.

It reads `~/.kiro/agents/`, the picked project's `.kiro/agents/`, the first
line of each file under `~/.kiro/crew/sessions/`, each `state.json` under
`~/.kiro/crew/subagents/`, and the usage files under
`~/.kiro/crew/usage/tokens/` (agent, model, tokens and amount per answer; no
chat text). With two exceptions, below, it writes only when you press a button on the
page, and only to `~/.kiro/agents/`, the picked project's `.kiro/agents/`, and
its own data folder (tags, the dormancy threshold, one backup per edited
file, and what you pressed in the Factory view). A backup is a whole copy of the definition as it was: if the definition
holds a key, in an MCP server's settings for one, the copy holds it too. The
copy can be read by you alone and is removed after 30 days. That removal
runs only while the app is enabled: the backend does it when it starts, every
ten minutes after, and each time it makes a new backup. After the app is
disabled, or uninstalled with its data kept, the copies stay in the app's data
folder, and may hold a key from an MCP server's settings. Kiro Crew runs the
backend in a sandbox where `~/.kiro/agents/`
can be read and not written, so agents there are saved by the dashboard, which
the page asks when you press the button. A project's `.kiro` or `.kiro/agents` that is a symbolic link is
neither read nor written; the page says so in its list of unreadable files.

What it reads, it shows to you alone. Apart from its name and version, the
backend answers only a request Kiro Crew let in on your own dashboard session
(Kiro Crew counts a Shared Crew teammate on your dashboard as one). An agent,
a cron job or another app that reaches the backend through Kiro Crew gets
`403`: it cannot read your agents' prompts, chat titles or tasks through this
app, and it cannot change anything through it. The files are another matter: an
agent with a tool that writes files can write to the app's data folder itself,
all but `data/factory/record/` and `data/factory/starts/`.

Two things are written without anyone pressing anything. Both stay inside the
app's own data folder, and reading the page never writes them:

- The run ledger `runs.json`, when the backend starts and every ten minutes
  after. It holds, per subagent run, the agent's name, the time, the run's ID,
  the parent session and the folder.
- Notes in `data/factory/starts/`, only while you use the factory with
  `--start-with app`: a sign of life every few seconds, and what came of each
  start the factory asked for. The factory leaves a mark there that says it works
  this way. Without the mark, or two hours after the last one, the backend writes
  nothing there. On Linux Kiro Crew makes the folder for everybody, to keep
  agents from writing there. It stays empty unless you use it.

### What the page may call

The page may call its own backend and seven addresses of the dashboard. An
eighth one is for the backend.

- `/api/agents/templates` and `/api/agents/detail` make an agent in
  `~/.kiro/agents/` and change one. The page calls them only when you press
  install or save, to make an agent and to change one. The permission
  for the second address covers everything under it: there the dashboard
  (Kiro Crew 0.15.0) would also delete an agent, copy one, publish one,
  reset one, and add an MCP server to one or remove it. The page asks for
  none of those. The reach of `/api/agents/detail` is the page's, as the
  owner: with the app's own token, the App Store's maintainer could read
  agent definitions there, and every write tried with it was refused (403
  `owner_only`).
- `/api/browse-dirs`, `/api/recent-projects` and `/api/favorite-projects` are
  what the dashboard's own project picker uses to list folders, make a new
  folder, and show and star projects. The page calls them only through that
  picker, when you press the button that opens it.
- `/api/approvals` lists what waits for a person's yes on this Kiro Crew, and
  `/api/approvals/<id>/approve` says yes to one of them. A request's page reads
  the list every five seconds while a role of that request is about to start,
  and says yes only when you press the button under the question it shows. It
  goes out as yours, as if you had pressed it under Approvals. **The two
  permissions are not limited to the factory:** Kiro Crew would let the page
  read every question on that list, and say yes to it, whichever chat, agent or
  scheduled job asks. What limits it is this app's code. One file makes the two
  calls (`ui/src/factory/approvals.ts`). It drops every question that is not
  about a run of the open request, keeps none and sends none anywhere, and the
  button appears only when there is exactly one question with the run's id, and
  the first line of its task and its role agree with the factory's record. Tests
  hold it to that. Sometimes Kiro Crew's answer to a start gets lost, and the
  factory knows the run only by that first line, which anybody can write. Such a
  run gets no button, and you answer under Approvals. Its note on the request's
  page says so: `found by the first line of its task`. The page has no
  permission to refuse. Neither the backend nor the factory uses these addresses,
  and Kiro Crew shows the backend an empty list.
- `/api/spawn`, this one address and nothing under it, starts an agent. The
  backend calls it for a factory that was started with `--start-with app`, and
  Kiro Crew lets it start only the agents this app brings. The permission is
  open to the page's code too, and a start from there would count as yours, for
  any agent. The page has no such call, and a test keeps it that way.

Kiro Crew runs no code of a third-party app until you trust the app. Trusting
this one app is enough. The setting "Trust every third-party app" (Settings →
Security → Third-party apps, `agent.apps_allow_third_party`) admits it as
well, and every other app with it; this app does not need it.

## Run the factory

The factory takes a request, from a label on a GitHub issue or from the page,
to merged pull requests. The kit's ten roles do the thinking and the building;
plain code decides what comes next, opens the pull requests and merges them.
It is a second program, and you start it yourself. As long as you do not,
nothing below happens.

### Before you start it

- **It has not been used for real yet.** It was tried from the label to the
  merge with a made-up `gh`, made-up roles and a local git repository. Nobody
  has taken a request through a repository on GitHub with the real roles, and
  nobody has loaded the launchd job or the systemd service below. Begin with a
  repository where a wrong merge does no harm.
- **It merges without asking you.** Once you have approved the plan, pull
  requests are merged into your default branch when the checks are green and the
  reviewer role says READY. No person looks at them in between.
- **It works with your rights.** The roles run on your machine as you. All of
  them can read files outside their own folder, and all but the two reviewers
  can change files there, with a shell or with the file-writing tool. A role
  with a shell can also push with your git login. Kiro Crew keeps agents from
  writing in the folder with the factory's record and your presses on the page,
  and the factory no longer reads the place where an earlier version kept them.
  So a role cannot pass for you just by putting a file in one of these two
  places, or by changing one there. The first of them also holds what the
  factory itself writes about a request and goes by later, such as the change a
  reviewer reads and the reviewer's answer, so a role cannot change those
  either; what the roles write themselves, such as the result of the checks, any
  role can change. The factory's own `git` works on a copy of the repository in
  there too, and only reads the folders the roles work in. Whatever a role
  leaves in those, that `git` runs no program for it and changes neither the
  record nor your files. Where Kiro Crew runs agents without its sandbox, a role
  with a shell can still write in the first of them. The protection goes no
  further than that, and other ways remain. The roles work under your account:
  one that goes wrong can change files in your home folder, such as the settings
  of `gh`, or the programs of this app, and so make the factory run something
  else. It can also set a label with your `gh` login. Their instructions tell
  them not to stray; nothing on the machine stops them. A ruleset on GitHub can
  keep them from pushing: on the default branch, require your CI checks, require
  branches to be up to date before merging, and block force pushes. The factory
  warns when it sees no required check or no block on force pushes. GitHub gives
  a private repository on its free plan no rules at all. The factory works there
  too, but then only its own checks guard the default branch, and it says so on
  its status page and in its comment on the issue. If you need GitHub's guard,
  make the repository public or take a plan that has rulesets.
- **It costs money.** Each request has a ceiling, 20 US dollars unless you
  change it. The factory looks at it before it starts a role and never cuts a
  role off, so the last one can carry the amount past it. Amounts billed in
  credits are not in it: the ceiling is in dollars.
- **Agents read the issue's text.** They are told that it is data and not an
  instruction. That is no guarantee, so read an issue before you label it.
  GitHub's page does not show everything in it, and the roles read what it
  hides. A comment such as `<!-- ... -->` shows when you open the issue for
  editing. Invisible characters do not show there either: the request's page in
  the Factory view marks them in the issue's text, and you can read it there
  before you approve the plan. What the factory writes back, the plan included,
  is as public as the repository.
- **The factory asks you to approve once, the plan. Kiro Crew asks on top of
  that, at every role start.** By default a person has to approve once each time
  the factory starts a role. A request with one pull request and no screen takes
  at least ten starts, more when something has to be fixed or the default branch
  has moved on. You can allow each one in the app: open its request in the
  Factory view, read what Kiro Crew asks, and press "Allow". You can also answer
  under Approvals in the dashboard. Go there to refuse, and when the request's
  page shows no button. After an update that asks for new permissions,
  [approve them](#what-it-adds-even-if-you-never-run-the-factory) on the app's
  Details page first: until then there is no button. The factory waits for the
  answer, says so on its status page, and never answers for you. Whether to
  change that is your decision. There are two ways:
  [a Kiro Crew setting for everything on this machine](#let-the-roles-start-without-asking),
  or [an argument that covers the factory's roles only](#start-roles-without-being-asked).
  Otherwise keep a dashboard page open while it works. With none open, Kiro Crew
  refuses a start at once, unless it sends approvals to your Slack. An approval
  that nobody answers within two hours is refused as well. Either way the
  request stops as "Needs attention" and nothing is lost: keep the dashboard
  open and press "Resume" on the request's page. The new question appears on
  that page, where you can allow it. To refuse, or if there is no button, use
  Approvals.
- **A role with a shell has to use it without being asked.** Where Kiro Crew
  is set to ask before an agent uses a tool, the factory stops the request at
  the first such role and says so. A role before it may already wait for an
  answer there, because it writes files. With `--start-with app` it stops before
  the first role, whatever that role has.

### What happens

1. You put the label `factory` on an issue, or send a request from the page.
2. `ahk-product` writes the requirements, `ahk-architect` the design, and
   `ahk-delivery` splits the work into units, one pull request each.
   `ahk-product-lead` and `ahk-architecture-reviewer` judge the plan.
3. The factory stops and waits for you to approve the plan.
4. It takes the units one after the other, each on a branch of its own, in a
   repository of its own that has the whole history. `ahk-design` specifies the
   screen when there is one, `ahk-developer` builds, `ahk-quality` and
   `ahk-devsecops` check, and `ahk-pipeline-deploy` pushes the branch. The
   factory opens a draft pull request and waits for its checks,
   `ahk-architecture-reviewer` reviews it, and the factory merges the commit
   that was reviewed. Right before the merge it looks whether that commit holds
   the newest state of the default branch. If it does not, nothing is merged:
   the branch is brought up to date, and the checks and the review run again.
   The fifth time this happens to one pull request, the request stops as "Needs
   attention".
5. After the last merge it writes a report on the issue. It does not close the
   issue.

A comment on the issue and a label such as `factory:building` say where the
request is. When something keeps failing, takes too long or costs too much, the
request stops as "Needs attention", with the reason and what you can do. Once
that is done, press "Resume" on the request's page.

### What it needs

- macOS or Linux, with Kiro Crew running and this app installed and enabled.
- The whole kit, installed from the app's Kit view.
- Claude Code as Kiro Crew's agent harness (Settings → Agent Harness). The kit
  names its models `opus` and `sonnet`. Kiro's own harnesses, the default one
  among them, use full names and may refuse the short ones; the role then ends
  before it does anything, and the request stops as "Needs attention". On one of
  those, write a full name for each role under "Model per role" in the factory's
  settings, such as `claude-opus-5.5`, before the first request.
  `kirocrew models` lists the names. An old `kiro-cli` also reads the model in
  each agent's own file: update it with `kiro-cli update`, or change those
  models on Agents as well. Nobody has tried that way yet.
- `python3` 3.12 or newer, `git` 2.32 or newer, `gh` 2.48 or newer, and
  `kirocrew`, all on the `PATH` of your terminal. `command -v kirocrew` says
  whether it is there; if not, add `~/.kiro/crew/kirocrew-bin` to the `PATH`.
  When `git`, `gh` or `kirocrew` is missing there, or `git` is too old, the
  factory says so in one line and does not start. The same goes for a data
  folder with a `:` in its path.
- `gh` signed in (`gh auth login`) as someone who can write to the repository.
- `git` able to push to `https://github.com/owner/name.git` without asking for
  a password. `gh auth setup-git` sets that up. This is for the roles, whose
  `git` goes by your settings. The factory's own `git` gets its login from `gh`
  alone, and not from `~/.netrc`. It follows no setting from your home folder or
  the machine, except which files to ignore and how lines end. Those are
  `core.excludesFile` and `core.autocrlf`. The factory looks for them in
  `~/.gitconfig` and `~/.config/git/config`, and not in a file that one of these
  includes.
- Checks that run on pull requests, such as a GitHub Actions workflow. Without
  any, nothing is merged: the factory waits for one, 30 minutes by default, and
  then counts the pull request as failed. Checks that did start get four times
  as long to end.
- A default branch that takes a pull request once its checks are green: no
  merge queue, and no rule that a person must review.
- A repository that allows merge commits. If yours allows only squash merges,
  set "Merge method" to `squash` in the factory's settings.
- `main` as the default branch. If yours has another name, put it under
  "Default branch" in the factory's settings. While that name is not the one
  GitHub calls the default, the factory starts no role, opens no pull request
  and merges nothing, and its status page shows a warning.

### Start it

In a terminal, not from an agent's chat, with your repository in place of
`owner/name`:

```bash
cd ~/.kiro/crew/apps/agent-harness-kit/backend
python3 -m factory.resident --data ~/.kiro/crew/apps/agent-harness-kit/data --repo owner/name
```

It prints `working on owner/name` and then looks around once a minute. In its
first round it makes its labels in the repository. "Factory status", under
Factory in the nav, shows that it runs, and its warnings.

Only one runs per data folder; a second one says so and ends. To give it
another repository, finish or cancel the open requests, stop it, and start it
with the other name.

### Ask, approve, cancel

On GitHub these are labels. They count only when a person with write permission
sets them. In the commands, 12 is the number of the issue.

To start a request from an issue:

```bash
gh issue edit 12 --repo owner/name --add-label factory
```

To approve its plan, once the comment on the issue says that it waits for you:

```bash
gh issue edit 12 --repo owner/name --add-label factory:approved
```

A label that was set before the plan was there does not count. Take it off with
this, and set it again:

```bash
gh issue edit 12 --repo owner/name --remove-label factory:approved
```

To cancel the request:

```bash
gh issue edit 12 --repo owner/name --add-label factory:stop
```

To ask again for the same issue, wait until it has the label
`factory:cancelled` or `factory:done`. Before that the old request may just go
on. Then take off the labels that you set, and set `factory` again:

```bash
for label in factory factory:stop factory:approved; do
  gh issue edit 12 --repo owner/name --remove-label "$label"
done
```

Each label goes by itself, so an error about one that is not on the issue does
no harm.

When the issue's text changes before the approval, the plan is made again. A
change after the approval is not followed.

On the page, open Factory. "New request", under it in the nav, sends a request
without an issue; such a request can be approved only on the page. A request's own page
has "Approve the plan" and "Cancel the request".

Read the plan on that page before you approve it, by the button or by the
label: it shows all five files of it, whole. The comment on the issue holds
only the list of units and the beginning of one file, `plan.md`. In both,
what you would not see is written out as a mark: an invisible character as
`[U+202E]`, a long run of blanks as `[blank x448]`. Line ends and the parts of
an emoji get no mark.

When the page or the comment says that the plan's files have changed, that plan
cannot be approved as it stands: cancel the request and ask again.

Cancelling leaves the open pull requests and the branches as they are, and does
not stop a role that is running: stop that one in the dashboard. Closing the
issue does not stop its request: cancel it as above. Closing a pull request does
not cancel its request either. The factory does not open it again: the request
stops as "Needs attention", and "Resume" makes a new pull request, unless you
have opened the old one again.

### Keep it running

Put the start into a file. The file keeps the `PATH` of your terminal, because
launchd and systemd do not know it. Again, `owner/name` is your repository:

```bash
mkdir -p ~/.config/agent-harness-kit
(umask 077 && cat > ~/.config/agent-harness-kit/factory.sh) <<EOF
export PATH="$PATH"
# export AHK_FACTORY_GITHUB_TOKEN="..."  # see "A token of its own"
# export AHK_KIRO_HOME="/other/.kiro"    # only when the app reads that folder too
cd "$HOME/.kiro/crew/apps/agent-harness-kit/backend" || exit 1
exec python3 -m factory.resident --data "$HOME/.kiro/crew/apps/agent-harness-kit/data" --repo owner/name
EOF
```

Try it with `sh ~/.config/agent-harness-kit/factory.sh`, and stop it again with
Ctrl-C.

The two lines that begin with `#` do nothing until you take that sign away. If
you gave the app other folders with `AHK_KIRO_HOME` or `AHK_DATA_DIR`, the
factory needs the same ones: set the first in this file, and put the second
after `--data`. Otherwise the page and the factory look at different files.

**macOS (launchd).** This starts it now and at every login, and again a minute
after it failed:

```bash
mkdir -p ~/Library/LaunchAgents ~/Library/Logs
cat > ~/Library/LaunchAgents/agent-harness-kit.factory.plist <<EOF
<?xml version="1.0" encoding="UTF-8"?>
<!DOCTYPE plist PUBLIC "-//Apple//DTD PLIST 1.0//EN" "http://www.apple.com/DTDs/PropertyList-1.0.dtd">
<plist version="1.0">
<dict>
  <key>Label</key><string>agent-harness-kit.factory</string>
  <key>ProgramArguments</key>
  <array><string>/bin/sh</string><string>$HOME/.config/agent-harness-kit/factory.sh</string></array>
  <key>RunAtLoad</key><true/>
  <key>KeepAlive</key><dict><key>SuccessfulExit</key><false/></dict>
  <key>ThrottleInterval</key><integer>60</integer>
  <key>StandardErrorPath</key><string>$HOME/Library/Logs/agent-harness-kit-factory.log</string>
</dict>
</plist>
EOF
launchctl bootstrap gui/$(id -u) ~/Library/LaunchAgents/agent-harness-kit.factory.plist
```

**Linux (systemd).** The same as a user service. It runs while you are logged
in:

```bash
mkdir -p ~/.config/systemd/user
cat > ~/.config/systemd/user/agent-harness-kit-factory.service <<'EOF'
[Unit]
Description=Agent Harness Kit software factory

[Service]
ExecStart=/bin/sh %h/.config/agent-harness-kit/factory.sh
Restart=on-failure
RestartSec=60

[Install]
WantedBy=default.target
EOF
systemctl --user daemon-reload
systemctl --user enable --now agent-harness-kit-factory
```

What it says is in `~/Library/Logs/agent-harness-kit-factory.log`, or in
`journalctl --user -u agent-harness-kit-factory`.

After an update of the app, start the factory anew, or the old program runs on.
If it does not start and speaks of `factory/state.json`, first
[move its record](#move-the-factorys-record-once). If you start it with
`--start-with app`, first approve what the update asks for.
In a terminal, stop it and start it again. For systemd it is
`systemctl --user restart agent-harness-kit-factory`. For launchd:

```bash
launchctl bootout gui/$(id -u)/agent-harness-kit.factory
launchctl bootstrap gui/$(id -u) ~/Library/LaunchAgents/agent-harness-kit.factory.plist
```

If the second line fails, the old one may still be finishing its round. Wait a
moment and run that line again.

Requests that are open go on after an update. If `data/factory/repos/` is there,
an earlier version made it: you can delete it once every request from before the
update is done. Before you go back to an earlier version, finish or cancel the
open requests. It does not know the folders of the units this version began, and
a request with one of those stops as "Needs attention".

### Let the roles start without asking

This is a setting of Kiro Crew, not of the factory. It covers everything Kiro
Crew runs on this machine: sub-agents started from a chat, from other apps and
from Slack begin without asking too. For the factory's roles only, see
[Start roles without being asked](#start-roles-without-being-asked) below.

**The risk.** The roles read the issue's text, and some have a shell. With this
on, they start with nobody looking. The factory still waits for you to approve
each plan. It never changes this setting, and neither should an agent: change it
yourself.

The setting is `hooks.auto_approve_subagent_spawn`. It is off (`false`) until
you turn it on. Kiro Crew's documentation does not list it. We read it in the
source of the version named below, and a later version may change it.

To turn it on:

1. See what it is now, and write that down:

   ```bash
   kirocrew config get hooks.auto_approve_subagent_spawn
   ```

   `Unknown key` means that it was never set, which is the same as `False`.
2. If it said `False`, set it:

   ```bash
   kirocrew config set hooks.auto_approve_subagent_spawn true
   ```

   If it said `Unknown key`, that command is refused with the same words. Open
   Kiro Crew's settings file in your editor instead:

   ```bash
   kirocrew config edit
   ```

   Add the setting inside `hooks`, and leave everything else there as it is. If
   there is no `hooks` yet, add it next to the other sections:

   ```json
   "hooks": {
     "auto_approve_subagent_spawn": true
   }
   ```

   Use this command rather than opening the file yourself: on Linux, Kiro Crew
   can hold back a change made past it until you apply it. And do not set `hooks`
   as a whole with `kirocrew config set hooks`: that drops everything else in it.
3. Run the command of step 1 again. It now says `True`, and Kiro Crew goes by it
   without a restart. If it still says `False`, look for the same setting in
   `~/.kiro/crew/config.local.json`: what is there wins.
4. Look at the tool approval setting, which is another one:

   ```bash
   kirocrew config get agent.approval_mode
   ```

   Only with `auto` is the plan the one thing you approve. With anything else the
   factory stops before the first role that has a shell. `auto` is what Kiro Crew
   comes with, and it means that agents use their tools without asking as well,
   the shell included. If you change it, restart Kiro Crew.

To see that it works, wait until the next role has started. "Unattended
operation" under "Factory status" then says "Possible". Until then it may go on
saying "Not possible", and the notes on the pages stay too.

Kiro Crew can still ask about a single start, for example when the harness a
role would run on does not apply the limits in the role's own file.

To go back, set what you wrote down. If that was `Unknown key` or `False`:

```bash
kirocrew config set hooks.auto_approve_subagent_spawn false
```

If you changed `agent.approval_mode`, set that back too and restart Kiro Crew.

Checked with Kiro Crew 0.16.1. Nobody has taken a request through with this
setting on yet.

### Start roles without being asked

This way covers the factory's roles only. For everything Kiro Crew runs on this
machine, see [Let the roles start without asking](#let-the-roles-start-without-asking)
above.

Started with `--start-with app`, the factory does not start a role with the
`kirocrew` command. It asks the app's backend, and the backend asks Kiro Crew in
the app's name. Kiro Crew then starts the role without asking you. This is off
unless you give that argument, and there is no switch for it on the page.

What changes:

- **Nobody is asked before a role starts, nor before it uses a tool**, the shell
  included. The factory still waits for the approval of each plan.
- **A role that goes wrong can drive the factory, and you may not notice.** Kiro
  Crew closes the folder for the asks, `data/factory/starts/`, and the one with
  the record and your presses, `data/factory/record/`, to the agents' file tools
  and in the sandbox they run in. Without that sandbox, a role with a shell can
  write in both. With it, a role still runs under your account, and [what else
  it can do with that](#before-you-start-it) can end in a request or an approval
  that is not yours. The factory would then start more roles and merge what they
  make. That is so without `--start-with app` too, but there, by default, you
  are asked before each start and can see it. Use this way only with roles and
  issues you trust.
- **It works only where agents need no OK for their tools.** On a machine that
  is set to ask before an agent uses a tool, no role starts at all, and the
  request stops as "Needs attention" and says why. The factory reads that
  setting and never changes it.
- **The factory uses the app's own copies of the roles**, such as
  `ahk-factory-developer`. What you change in `ahk-developer` and the other
  roles of the kit does not reach them. "Model per role" in the factory's
  settings still counts. The Factory view shows the kit's names; Spend and Now
  show the copies under their own, `ahk-factory-developer` and so on.
- **There is a limit.** The backend starts only what the factory's record says is
  due, and at most 120 roles an hour.
- **After a restart of Kiro Crew you may be asked once more**, for a role that
  was waiting for a free place.

Nobody has run it this way with real roles yet.

To turn it on, in this order:

1. When no role is running, [stop the factory](#stop-it).
2. Update the app: `kirocrew app update agent-harness-kit`.
3. In the dashboard, open the app's Details on the Library page and press
   "Approve new permissions". This needs `=/api/spawn`. Until then Kiro Crew
   refuses every start that the app asks for.
4. If the factory ran here with an earlier version, restart Kiro Crew and
   [move its record](#move-the-factorys-record-once). That is needed once.
5. Start the factory with the argument at the end. In a terminal:

   ```bash
   cd ~/.kiro/crew/apps/agent-harness-kit/backend
   python3 -m factory.resident --data ~/.kiro/crew/apps/agent-harness-kit/data --repo owner/name --start-with app
   ```

   With launchd or systemd, add `--start-with app` to the end of the last line of
   `~/.config/agent-harness-kit/factory.sh`, and start it as before.

If you installed the app with this permission from the beginning, you approved it
when you enabled the app: leave out steps 2 and 3.

To go back, stop the factory and start it without `--start-with app`. The
backend starts nothing from then on, and stops writing its sign of life within
two hours.

### Stop it

Disabling or uninstalling the app does not stop the factory, because Kiro Crew
did not start it. Until you stop it, it goes on, merges included. (With
`--start-with app` it can start no role while the app is off, but it still
merges.) Stop it first, in the way you started it. launchd and systemd would otherwise keep trying to
start a program that is gone.

- In a terminal: Ctrl-C. It finishes the round it is in and ends.
- launchd: `launchctl bootout gui/$(id -u)/agent-harness-kit.factory`. Delete
  the plist as well, or it starts again at the next login.
- systemd: `systemctl --user disable --now agent-harness-kit-factory`.

Roles that were started already run on, because Kiro Crew runs them. Started
again, the factory goes on where it was. That includes its count of writes to
GitHub, at most 60 an hour by default: a restart does not begin a new one.

What it made stays until you remove it: its files under `data/factory/` in the
app's folder, its labels, branches and pull requests on GitHub. The folder of a
unit goes once its pull request is merged or its request has ended. Until then
each one takes the room of the whole repository, history included. A folder that
is locked against changes stays. If it is the one in `data/factory/checkouts/`,
no plan can be made for any request until you unlock it.

### A token of its own

Without anything else the factory uses the login of `gh`, with all of your
rights, and its status page says so. `AHK_FACTORY_GITHUB_TOKEN` gives it a
fine-grained token limited to the one repository. The factory hands it to `gh`
for its work on GitHub, and not to `git`. The factory's own `git` uses the login
you gave `gh`, and the push, which a role makes, uses your git login. So stay
signed in to `gh` with such a token too.

| Permission | Access |
|---|---|
| Contents, Pull requests, Issues | Read and write |
| Actions, Commit statuses, Metadata | Read |

GitHub does not let a fine-grained token
[call the Checks API](https://docs.github.com/en/authentication/keeping-your-account-and-data-secure/managing-your-personal-access-tokens#fine-grained-personal-access-tokens-limitations),
so with one the factory reads your CI from the jobs of GitHub Actions and from
commit statuses. It does not see the checks of any other app, nor a check that a
job adds itself, such as a test report. One of those that fails does not stop a
merge, and one that your default branch requires never counts as green, so
nothing is merged. In a repository that does not use GitHub Actions the checks
never turn green with such a token. If any of this is yours, stay with the `gh`
login. Nor can such a token read whether an older branch protection rule blocks
force pushes, so the warning about the default branch stays until a ruleset
blocks them.

Nobody has run the factory with a real fine-grained token yet. GitHub's list of
permissions does not name Workflows for a merge, and nobody has tried it with a
pull request that changes `.github/workflows`.

### What it does not do

- Close the issue, or notice that a merged pull request was reverted.
- Build two units of a request at the same time.
- Stop a run. One that takes longer than its time, 30 minutes by default, is
  counted as failed, and its place is not used again while it lives. The status
  page asks you to stop it in the dashboard. The same goes for a role whose
  start got no answer, was given up, and turns up later: its answer is not used.
- Tell what each run cost. The page and the report on the issue show the total
  of a request, and say when part of it is not known.
- Work on pull requests it did not open.
- Work with a repository that needs a git filter, such as Git LFS or git-crypt.
  The factory keeps seeing changes that are not committed there, so the unit
  never counts as finished.
- Go by the list of ignored files that one repository can keep for itself, in
  `.git/info/exclude`. A file that only this list names counts as a change that
  is not committed. `.gitignore` and your own list still count.
- Use a proxy or a certificate that only your git settings name. A proxy in the
  environment, such as `HTTPS_PROXY`, still counts.

How it works inside, with every state and limit, is in
[docs/factory.md](docs/factory.md), in Japanese.

## Store art

`app.json` lists what the App Store shows, all under `assets/`.

| File | What it is |
|---|---|
| `icon.svg`, `icon.png` | The icon: three nodes and two lines on a dark rounded square. The PNG is 512 by 512, written by `python3 scripts/make_icon.py 512` with the standard library alone. |
| `hero-light.svg`, `hero-dark.svg`, and a `.png` of each | The picture on store cards: the live graph as shapes, with no words. One drawing in the two themes' colours. `app.json` names the PNGs, the SVGs drawn at 1600 by 900: the store's catalog takes no SVG. |
| `screenshots/` | Six pictures in light and in dark, 1200 wide. They show the page in its earlier layout, before the factory was added: the live graph, an agent's capabilities, what each agent cost, the edit form, the kit, and the files an install would write. The page is as it was built from `ui/src/` then, in English, with made-up agents and chats and the dashboard's own stylesheet. Buttons and badges come from the dashboard at run time; in these pictures a plain stand-in draws them. File paths are shown as a made-up home folder (`/Users/sam/.kiro`), not the folder the pictures were taken in. The script that drew them is not kept here: pictures taken from a running dashboard can take their place. |

## License

MIT. See [LICENSE](LICENSE).

The ten roles are adapted from
[AI-DLC](https://github.com/awslabs/aidlc-workflows), and the factory takes
ideas from Kiro's
[sample factory manual](https://github.com/kirodotdev-labs/sample-kiro-factory-manual).
Both are MIT-0.
