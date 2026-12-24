# The app in detail

Back to the [README](../README.md).

What each view shows and how it gets there, and everything the app reads, writes
and calls. The factory has a document of its own: [Running the
factory](running-the-factory.md).

## The page

The page has five views: Now, Factory, Agents, Spend and Kit. The menu at the
left leads to them and shows where you are. While Factory is open, the factory's
own pages stand under it, and from every view a number beside it says how many
requests wait for you. Where the app has less than 760 pixels of width, the menu
stands above the content.

On Now, Agents and Spend you can pick a project. The factory and the kit do not
go by it.

## The live graph

Every session (chat, cron run) and every subagent is one card: a state mark, the
agent's name, and one quiet second line (a chat's title, a subagent's
instruction). The picture reads from left to right: a parent in one column, what
it started in the next, and a curve from the parent to each child, so cards
never overlap and the text stays inside its card.

- **Shapes.** A chat's card has rounded corners, a subagent's has round ends.
- **State, without colour.** A filled dot is running, an open ring is idle, a
  tick is done.
- **Movement.** A ring pulses around the mark of a running card, a new call
  flows along its curve for six seconds, and a new card fades in. With the OS
  setting "reduce motion" nothing moves and the state is told by the marks and
  by colour.
- **Recent and All.** By default the picture shows Recent: what is running, what
  changed in the last hour, and the parents above those. All shows everything.
- **At most 40 cards** either way, running first, then the most recent. The page
  says how many more are not shown, and the counts above the picture are of
  everything.
- **One card in words.** Pick a card to see its agent, folder, state and the
  task it was given, beside the picture or, on a narrow page, under it. "Open
  definition" there leads to the agent on Agents, when it is in that list.
- **How fresh it is.** The page reads Kiro Crew's records again every two
  seconds while Now is shown, so a change is on screen within three.
- **For screen readers** the same is given under the picture as two tables,
  which you can fold away.

## The list of agents

Every agent definition in `~/.kiro/agents/` and in the picked project's
`.kiro/agents/` is listed, JSON and Markdown alike, with its origin (machine,
project, kit, built-in), when it last ran, how many runs the records hold, and
whether it is running or dormant.

- **Undefined.** An agent name that only appears in the records, with no
  definition file, is listed as "undefined".
- **By project.** Pick a project to keep only what ran there.
- **Dormant** means no run for longer than the threshold: 30 days by default,
  changed on Agents.

## The run ledger

Kiro Crew removes a finished subagent's record after about an hour (seven days
after an abnormal end), and the session file that remains does not name the
agent. So that an agent that ran this morning is not listed as "never ran", the
app keeps a list of its own, `runs.json` in its data folder.

- It is written when the backend starts and every ten minutes after, never
  because somebody reads the page.
- Per subagent run it holds the agent's name, when it last moved, the run's ID,
  the parent session and the folder, and nothing else: no task text, prompt,
  model or result.
- At most 2,000 runs are kept one by one. Older ones are folded into a count and
  a last time per agent.
- Runs from before the app was installed cannot be counted.

## Spend

What each agent cost over 7, 30 or 90 days, the most expensive first: its share,
dollars, credits, how many times it answered, the average per answer and the
tokens, and a breakdown by model and by what it was used for (chats, subagent
runs, tidying memory and so on). The numbers are Kiro Crew's own usage records,
one per answer.

**Dollars and credits.** Dollars are a guide at API prices, not what a flat-rate
plan charges. Dollars and credits are never added together.

**Amounts marked "about".** Kiro Crew may write 0 for the first answer on a
conversation it loads again: a run picked up, the first answer after a restart,
a subagent that reuses an earlier conversation. The page works that amount out
from the tokens, at the rate recorded for the same model and the same kind of
use, marks it "about", and shows the recorded and the estimated part apart.

- The rate is the median of the recorded rows, so a few odd rows do not move it.
- A cache read costs a different share of the input price by model (0.025, 0.05
  or 0.1) and the rows name models loosely. So that share is chosen from the
  rows too: the one that makes their prices agree best.
- With fewer than three recorded amounts to go by, the page gives no estimate
  and says how many answers are missing.

**By project.** Pick a project to see what its chats and the runs they started
cost. A run is placed by its parent chat, or by its folder when that is a real
folder and not the one Kiro Crew made for the run. What the records do not tie
to any project is said on a line of its own.

## Reading and editing an agent

Open an agent to see its description, model, prompt, tools, MCP servers, skills
and resources. You can change the description, the model, the prompt and the
tool list.

**What a save does**

1. The file is validated first.
2. A copy of it as it was is kept in the app's data folder, one per file,
   removed after 30 days ([where copies can stay
   longer](#copies-of-what-you-changed)).
3. Only the changed fields are rewritten.
4. After the dashboard saves an agent, the page reads it again and says so if
   the description, prompt or tools that were saved are not what you asked for.
   The dashboard may store a model under another name, so the model is not
   compared.

A project agent's JSON file is written back as 2-space JSON. A file laid out
another way (on one line, or with tabs) can change on every line in a git diff,
though its keys, their order and its values stay as they were.

**What is read-only here**

- Kiro Crew's own agents: `kirocrew.json`, `kirocrew-worker.json` and the other
  files Kiro Crew writes into `~/.kiro/agents/`. The list of names is in
  `backend/agents.py`, from Kiro Crew 0.15.0. A name that is not on it, such as
  your own `kirocrew-custom.json`, stays editable, and a file of one of those
  names in a project's `.kiro/agents/` is the project's.
- A Markdown definition in `~/.kiro/agents/`: edit that file itself.
- An agent whose name does not point at one file. When two files in the folder
  answer to the same name, the page tells you to edit the file.
- Agents that packages keep in that folder: the dashboard refuses to change
  those, and the page shows its reason.

**Tags** live in the app's data folder, never in the definition files. The list
filters by tag.

## The kit

Eleven agents. One is the coordinator, `ahk-crew`, the agent you talk to
([below](#the-coordinator)). Ten are roles adapted from the expert personas of
[AI-DLC](https://github.com/awslabs/aidlc-workflows) 2.11.3 (MIT-0) for Kiro
Crew:

| Agent | Model it names | Can change files |
|---|---|---|
| `ahk-crew` | `opus` | Yes, and has the shell |
| `ahk-product` | `sonnet` | Yes |
| `ahk-design` | `sonnet` | Yes |
| `ahk-delivery` | `sonnet` | Yes |
| `ahk-architect` | `opus` | Yes |
| `ahk-devsecops` | `opus` | No file-writing tool, but has the shell |
| `ahk-developer` | `opus` | Yes, and has the shell |
| `ahk-quality` | `sonnet` | Yes, and has the shell |
| `ahk-pipeline-deploy` | `opus` | Yes, and has the shell |
| `ahk-product-lead` | `sonnet` | No: it reviews |
| `ahk-architecture-reviewer` | `opus` | No: it reviews |

AI-DLC has fourteen. Its AWS platform, compliance and operations agents and its
workflow composer are left out, and what only works inside an AI-DLC workflow
(stages, gates, its own commands) is taken out of the ten.

- **The two reviewers can only read.** They have no file-writing tool and no
  shell.
- **`ahk-devsecops` has the shell to run scanners.** A shell can change files,
  so its prompt tells it not to; nothing else stops it.
- **No kit agent has a tool approved in advance.**
- **Models.** Each definition names its model by the generic name in the table.
  Change it on Agents, or pass `model` on a single `spawn_run` to raise one run.

### Installing it

The page shows each agent as missing, unfinished, installed, or changed (its
file is not what this version's kit holds). It previews every file it would
write, and writes only when you press install. A file that already exists is
overwritten only when you tick it, and the old file is backed up first.
Overwriting puts back what the kit defines; MCP servers and skills you added to
that agent stay. An install writes nothing outside `~/.kiro/agents/`, except the
copy of a file it overwrites.

- **Unfinished.** An install is two steps: the dashboard makes an empty agent
  and then fills it in. If the second step fails, what is left is that empty
  agent, with no prompt and the dashboard's three reading tools (`fs_read`,
  `grep`, `glob`) approved, or fewer where a policy of the machine withholds
  some. The page shows it as unfinished, and installing again fills it in.
- **Not overwritten from the page:** a kit file that is there and does not read
  as an agent, because the dashboard could not find it by its name, and one the
  disk spells another way (`AHK-Product.json`).
- **Checked afterwards.** After the dashboard saves, the page reads each file
  again and counts it as written only when it holds what the kit defines.
  Otherwise it says so and tells you to look in the folder.

## The coordinator

`ahk-crew` talks with you, makes changes of a few lines, joins the results and
checks them.

**To talk to it,** pick `ahk-crew` in a new chat's agent selector. To make it
the default for new chats, open Customize → Custom agents and pick it in "New
sessions use" (this writes `agent.default_agent`).

**How it hands out work**

- Product work goes to the roles even when it could do the work itself: code to
  `ahk-developer`, a new screen or an icon to `ahk-design`, a new part to
  `ahk-architect`, the review of a change to `ahk-architecture-reviewer`.
- Your word goes first: name an agent for a job, or tell it to do the job
  itself.
- It says who does what before it starts, and tells you when an agent waits for
  your approval.
- Besides the ten roles it hands work, by name, to Kiro Crew's own agents:
  `kirocrew-worker`, `kirocrew-conductor`, `kirocrew-team-lead`,
  `kirocrew-pipeline-conductor` and `kirocrew-security-conductor`.
- Asked about a request of the factory, it reads the factory's file and tells
  you. Its prompt says never to approve a plan for you.

**What its prompt tells it**

- What to hand each role and in what order.
- When each of Kiro Crew's agents fits, that the rest of them are Kiro Crew's
  internal machinery, and that `kirocrew-ledger-conductor` is a deprecated
  alias.
- That the two reviewers write nothing, and a role never reviews its own work.
- How a brief is written: what, which files, the mark of done.
- That every result is checked before it is reported.
- What to do when the spawn tool refuses a name: pick from the names it answers
  with, or do the work itself, and say so.

**What it can do.** It is the most capable agent in the kit. It has the shell
and file writing, reads the web (`web_fetch`, `web_search`), and names Kiro
Crew's own two servers whole:

- `@kirocrew-core` is more than spawning, memory and learning. It also offers
  the browser, AWS access, messaging and notifications, artifacts and their
  deployment, knowledge documents, workflows and hooks.
- `@kirocrew-cron` makes scheduled jobs that can run any agent.

Like every kit agent it has no tool approved in advance, so where the
dashboard's approval mode asks, every spawn, cron and core call asks.

**What it takes from Kiro Crew's own `kirocrew` agent:** the memory and lessons
Kiro Crew gives every agent, the core and cron servers, the web tools, and the
agents it can hand work to.

**What does not reach it**

- The servers `kirocrew-guide`, `kirocrew-mate` and (where computer use is on)
  `kirocrew-computer`.
- The built-in tools `code`, `introspect`, `session`, `report` and
  `tool_search`.
- The tools `kirocrew` has approved in advance.
- The hook of `kirocrew` that writes every shell command to an audit log.
- Skills. None is bound: a skill's key is not known to be the same on every
  machine, and Kiro Crew's conducting skills assume the work ledger.
- Conducting through the work ledger. `kirocrew-work` and `kirocrew-dashboard`
  are servers Kiro Crew assigns by hand; an install cannot add them.

**Steering files** depend on the harness. On Kiro CLI, kiro-cli reads
`~/.kiro/steering` and the project's `.kiro/steering` itself, so they reach
`ahk-crew`. On Claude Code, Codex, OpenCode and Pi, Kiro Crew loads them for its
default agent only, so they do not.

**Its two entries under `mcpServers`.** The kit file holds tool names only, no
`mcpServers` and no path of a machine. When the dashboard saves that tool list
it writes an entry for each of the two servers itself: how the server starts on
this machine, Kiro Crew's own `KIROCREW_*` environment when the install needs
it, and a registry mark on a governed install. Kiro Crew writes each of those
anew at every session start, so the page leaves exactly those out when it judges
installed or changed. A restriction written into such an entry by hand
(`disabled`, `disabledTools`, `timeout`) is read as written by kiro-cli and
counts as a change. So does any other key there, any other server, one of the
two entries missing, and any field you changed.

## Requests and bug reports

A link at the top of the page, in every view and before a project is picked,
opens this repository's request form on GitHub in a new window, with the app's
version filled in when the dashboard says it. The app sends nothing itself: you
post the issue with your own GitHub account. The address carries the version and
nothing else, no project path, agent name or error text, because an issue there
is public.

## What enabling the app adds

**Ten agents in your folder.** Kiro Crew puts copies of the kit's ten roles into
`~/.kiro/agents/`, as `agent-harness-kit--ahk-factory-<role>.json` with a
`.template` file beside each. They show up among your agents as
`ahk-factory-developer` and so on. Only the factory uses them, and only when you
[let it](../README.md#start-roles-without-being-asked). In a chat, use the kit's
own roles. Kiro Crew renews the copies when the app is updated, and takes them
away when you disable or uninstall it.

**Three permissions for the factory**

| Permission | What it is for |
|---|---|
| `=/api/spawn` | The app may ask Kiro Crew to start those ten agents |
| `=/api/approvals` | A request's page may show what Kiro Crew asks before it starts a role |
| `/api/approvals/*/approve` | That page may send your yes |

They reach further than that: see [What the page may
call](#what-the-page-may-call).

When you update from a version without one of the three, Kiro Crew leaves it off
until you approve it on the app's Details page, and the rest of the app works
without it. Kiro Crew's automatic updates pass over a version that asks for a
new permission: update the app yourself.

**Two folders that are closed to agents:** `data/factory/record/` and
`data/factory/starts/` in the app's folder. Do not make either of them, or
`data` or `data/factory`, a link, to another disk for example: by its code, Kiro
Crew then refuses to start agents, and not only this app's. It closes the two in
the app's own data folder only. Data that you keep elsewhere, with
`AHK_DATA_DIR`, stays open to agents.

## What it reads and writes

The app has a backend, `backend/server.py`: a Python program (standard library
only) that Kiro Crew starts on your machine. It listens on `127.0.0.1` only,
starts no other program, and has no install script and no hook. This chapter is
about the backend and the page. The factory is a second program, which only you
start: [Running the factory](running-the-factory.md) says what it does. Of the
two programs, Kiro Crew's trust prompt and its app sandbox cover the backend
only. The factory runs outside both, like any program you start in a terminal,
and it does start others: `gh`, `git` and `kirocrew`, and through that the
agents. Unless you start it with `--start-with app`, the backend has no agent
started.

**What it reads**

- `~/.kiro/agents/` and the picked project's `.kiro/agents/`.
- The first line of each file under `~/.kiro/crew/sessions/`, so no message of a
  chat.
- Each `state.json` under `~/.kiro/crew/subagents/`.
- The usage files under `~/.kiro/crew/usage/tokens/`: agent, model, tokens and
  amount per answer, no chat text.

**What it writes when you press a button**

- `~/.kiro/agents/` and the picked project's `.kiro/agents/`.
- Its own data folder: tags, the dormancy threshold, one backup per edited file,
  and what you pressed in the Factory view.

Kiro Crew runs the backend in a sandbox where `~/.kiro/agents/` can be read and
not written. So agents there are saved by the dashboard, which the page asks
when you press the button.

**What it writes without anyone pressing anything.** Two things, both inside the
app's own data folder. Reading the page never writes them.

- [The run ledger](#the-run-ledger), when the backend starts and every ten
  minutes after.
- Notes in `data/factory/starts/`, only while you use the factory with
  `--start-with app`: a sign of life every few seconds, and what came of each
  start the factory asked for. The factory leaves a mark there that says it
  works this way. Without the mark, or two hours after the last one, the backend
  writes nothing there. On Linux Kiro Crew makes the folder for everybody, to
  keep agents from writing there. It stays empty unless you use it.

**Links and moved folders**

- A project's `.kiro` or `.kiro/agents` that is a symbolic link is neither read
  nor written. The page says so in its list of unreadable files.
- If you moved Kiro's folders with `KIRO_HOME` or `KIROCREW_HOME`, this version
  does not follow them: it reads `~/.kiro`. A Kiro Crew started with `KIRO_HOME`
  saves agents under that folder, so there the app refuses to save or install an
  agent of the machine and says why: the dashboard would change a file the app
  has not looked at. A project's agents can still be edited.

### Copies of what you changed

A backup is a whole copy of the definition as it was. If the definition holds a
key, in an MCP server's settings for one, the copy holds it too. The copy can be
read by you alone and is removed after 30 days; the next backup of the same file
replaces it.

That removal runs only while the app is enabled: the backend does it when it
starts, every ten minutes after, and each time it makes a new backup. After the
app is disabled, or uninstalled with its data kept, the copies stay in the
`backups` folder in the app's data folder.

### Who can see it

What the app reads, it shows to you alone. Apart from its name and version, the
backend answers only a request Kiro Crew let in on your own dashboard session.
Kiro Crew counts a Shared Crew teammate on your dashboard as one.

An agent, a cron job or another app that reaches the backend through Kiro Crew
gets `403`: it cannot read your agents' prompts, chat titles or tasks through
this app, and it cannot change anything through it. The files are another
matter: an agent with a tool that writes files can write to the app's data
folder itself, all but `data/factory/record/` and `data/factory/starts/`.

## What the page may call

The page may call its own backend and seven addresses of the dashboard. An
eighth one is for the backend.

**`/api/agents/templates` and `/api/agents/detail`** make an agent in
`~/.kiro/agents/` and change one. The page calls them only when you press
install or save. The permission for the second address covers everything under
it: there the dashboard (Kiro Crew 0.15.0) would also delete an agent, copy one,
publish one, reset one, and add an MCP server to one or remove it. The page asks
for none of those. The reach of `/api/agents/detail` is the page's, as the
owner: with the app's own token, the App Store's maintainer could read agent
definitions there, and every write tried with it was refused (403 `owner_only`).

**`/api/browse-dirs`, `/api/recent-projects` and `/api/favorite-projects`** are
what the dashboard's own project picker uses to list folders, make a new folder,
and show and star projects. The page calls them only through that picker, when
you press the button that opens it.

**`/api/approvals`** lists what waits for a person's yes on this Kiro Crew, and
**`/api/approvals/<id>/approve`** says yes to one of them. A request's page
reads the list every five seconds while a role of that request is about to
start, and says yes only when you press the button under the question it shows.
It goes out as yours, as if you had pressed it under Approvals.

- **The two permissions are not limited to the factory.** Kiro Crew would let
  the page read every question on that list, and say yes to it, whichever chat,
  agent or scheduled job asks. What limits it is this app's code.
- One file makes the two calls (`ui/src/factory/approvals.ts`). It drops every
  question that is not about a run of the open request, keeps none and sends
  none anywhere. The button appears only when there is exactly one question with
  the run's id, and the first line of its task and its role agree with the
  factory's record. Tests hold it to that.
- Sometimes Kiro Crew's answer to a start gets lost, and the factory knows the
  run only by that first line, which anybody can write. Such a run gets no
  button, and you answer under Approvals. Its note on the request's page says
  so: `found by the first line of its task`.
- The page has no permission to refuse.
- Neither the backend nor the factory uses these addresses, and Kiro Crew shows
  the backend an empty list.

**`/api/spawn`**, this one address and nothing under it, starts an agent. The
backend calls it for a factory that was started with `--start-with app`, and
Kiro Crew lets it start only the agents this app brings. The permission is open
to the page's code too, and a start from there would count as yours, for any
agent. The page has no such call, and a test keeps it that way.

**Trust.** Kiro Crew runs no code of a third-party app until you trust the app.
Trusting this one app is enough. The setting "Trust every third-party app"
(Settings → Security → Third-party apps, `agent.apps_allow_third_party`) admits
it as well, and every other app with it; this app does not need it.
