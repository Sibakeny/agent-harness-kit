# agent-harness-kit

**English** | [日本語](README.ja.md)

Agent Harness Kit is a Kiro Crew app that gives you a ready-made team of eleven
agents and shows what every agent on your machine is doing. You can watch what
runs, see what it cost, and read or change what each agent may do. It also has
an experimental factory, a separate program that takes a request to merged pull
requests; it has not been used for real outside this app's own repository yet.

## What it does

The page is in English and in Japanese and follows the dashboard's language. A
link at the top of it opens the form for
[requests and bug reports](docs/app.md#requests-and-bug-reports) on GitHub.
What the factory writes on GitHub, and the pull requests its roles write, are in
Japanese by default; English is a setting.

The pictures show made-up data.

### Live graph

<picture>
  <source media="(prefers-color-scheme: dark)" srcset="assets/screenshots/live-dark.png">
  <img alt="The live graph: chats on the left, the subagents they started on the right, and the details of the one you picked" src="assets/screenshots/live-light.png">
</picture>

Every chat, scheduled run and subagent is a card, with a line from each one to
what it started. "Recent" shows what is running or changed in the last hour, and
"All" goes further back. A change is on screen within three seconds
([how to read the picture](docs/app.md#the-live-graph)).

### Agents

<picture>
  <source media="(prefers-color-scheme: dark)" srcset="assets/screenshots/agents-dark.png">
  <img alt="The list of agents with status, origin and last run, and what the picked one can do" src="assets/screenshots/agents-light.png">
</picture>

The list has every agent definition on this machine and in the project you pick,
with where it came from and when it last ran. An agent that has not run for 30
days counts as dormant; you can change that number. Runs from before you
installed the app [cannot be counted](docs/app.md#the-run-ledger).

### Read and edit

<picture>
  <source media="(prefers-color-scheme: dark)" srcset="assets/screenshots/edit-dark.png">
  <img alt="The form that changes an agent's description, model, prompt and tools" src="assets/screenshots/edit-light.png">
</picture>

You can change an agent's description, model, prompt and tools. The app checks
the file before it saves and keeps a copy of the old one. Kiro Crew's own agents
and [a few others](docs/app.md#reading-and-editing-an-agent) are read-only here.

### Spend

<picture>
  <source media="(prefers-color-scheme: dark)" srcset="assets/screenshots/spend-dark.png">
  <img alt="What each agent cost over 30 days, the most expensive first" src="assets/screenshots/spend-light.png">
</picture>

See what each agent cost over 7, 30 or 90 days, by model and by what it was used
for. Dollars are a guide at API prices, not what a flat-rate plan charges. An
amount marked "about" is [partly an estimate](docs/app.md#spend).

### Kit

<picture>
  <source media="(prefers-color-scheme: dark)" srcset="assets/screenshots/kit-dark.png">
  <img alt="The kit's agents, each with a box to select it and its install state" src="assets/screenshots/kit-light.png">
</picture>

The kit has eleven agents: a coordinator and
[ten roles](docs/app.md#the-kit) from product and design to testing and
deployment. You see every file before it is written, and one that is there
already is overwritten only when you tick it. No kit agent has a tool approved
in advance.

<picture>
  <source media="(prefers-color-scheme: dark)" srcset="assets/screenshots/install-dark.png">
  <img alt="Every file the install would write, shown before the Install button" src="assets/screenshots/install-light.png">
</picture>

The coordinator is `ahk-crew`: pick it in a new chat's agent selector and tell
it what you need. It hands work to the ten roles and to Kiro Crew's own agents,
and checks what comes back. It is
[the most capable agent of the kit](docs/app.md#the-coordinator), with the
shell, file writing, the web, and Kiro Crew's core and cron tools.

### Factory

<picture>
  <source media="(prefers-color-scheme: dark)" srcset="assets/screenshots/factory-dark.png">
  <img alt="The factory's requests: state, what each needs next, its pull requests and its cost" src="assets/screenshots/factory-light.png">
</picture>

The Factory view shows where each request stands, its plan, its pull requests,
its cost, and what waits for you. There you send, approve, resume and cancel
requests. The work itself needs [a program that you start](#run-the-factory).

The factory also has a QA mode. When a pull request is opened by someone with
write permission, when a maintainer puts the label `factory:qa` on one, or when
a release tag appears, five of the kit's roles check that commit, side by side
when `max_parallel_runs` allows it and one after another at its default of 1:
they run the project's checks, operate its screens as the repository's
`.factory/qa.md` describes, read it for security and release readiness, and say
`READY` or `NOT-READY`.

QA checks out the pull request's code and runs it on your machine with your
rights (its build, its checks, its product and a browser): by itself when the
author has write permission, and for anyone else only after a maintainer sets
`factory:qa`. The result is a comment and a label on the pull request, or a
comment on the tagged commit, and a report on the QA page; QA changes no code
and merges nothing ([details](docs/running-the-factory.md#qa-mode)).

## Install

It needs Kiro Crew 0.16.1 or later.

1. Install the app. From a clone, give its folder in place of the address:

   ```bash
   kirocrew app install https://github.com/Sibakeny/agent-harness-kit
   ```

2. Enable it in the dashboard. On the Library page, open the app's ⋯ menu,
   open Details, and press Enable. Kiro Crew shows what the app may do and asks
   you to trust it: say yes. That trusts this one app, and enables it.

3. Open "Agent Harness Kit" in the dashboard's sidebar.

`kirocrew app enable agent-harness-kit` does the same for an app that is already
trusted. Before that it is refused with `app_execution_denied`.

### What it adds even if you never run the factory

- **Ten agents in your folder.** Copies of the kit's ten roles, shown as
  `ahk-factory-developer` and so on. They are in `~/.kiro/agents/`, each with a
  `.template` file beside it. Only the factory uses them, and only when you
  [let it](#start-roles-without-being-asked). Disabling or uninstalling the app
  takes them away.
- **Three permissions for the factory:** `=/api/spawn`, `=/api/approvals` and
  `/api/approvals/*/approve`. After an update from a version without them, they
  stay off until you approve them on the app's Details page
  ([what each is for](docs/app.md#what-enabling-the-app-adds)).
- **Two folders that are closed to agents,** `data/factory/record/` and
  `data/factory/starts/` in the app's folder. Do not make either, or `data` or
  `data/factory`, a link: Kiro Crew then refuses to start any agent at all.

### After an update

Your settings, tags, backups and the kit's agents stay as they are. When the new
version brings a newer kit, the Kit view shows those agents as changed although
you changed nothing: tick Overwrite and install to bring them in line. A factory
that runs has to be [started anew](#keep-it-running). If the factory's Settings
still show 60 for "GitHub writes per hour", set it to 120, the default since units
are built side by side, or leave it at 60 to keep the old budget.

### Move the factory's record, once

Only for you if the factory ran on this machine with an earlier version of the
app. That version kept its record in `data/factory/state.json`, where agents can
write; it now belongs in `data/factory/record/`, which is closed to them. Until
you have moved it, the factory says so and does not start. In this order:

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

From step 2 to step 4 the Factory view is empty. Nothing is lost, but do not
press anything there until the requests are back. A press that still waited when
you stopped the factory is not taken over: press again. If the lines in step 4
moved nothing, or the factory never ran here and asks for the move, see
[When the old record does not move](docs/running-the-factory.md#when-the-old-record-does-not-move).

### The app runs code on your machine

The app has a backend, a Python program that Kiro Crew starts on your machine.
It listens on `127.0.0.1` only, starts no other program, and has no install
script and no hook. [The factory](#run-the-factory) is not part of it: it runs
outside Kiro Crew's sandbox and does start others.

- **It reads** the agent definitions in `~/.kiro/agents/` and in the picked
  project, and Kiro Crew's records under `~/.kiro/crew/`: the first line of each
  session file (no message of a chat), each subagent's state, and the usage files.
- **It writes when you press a button:** to `~/.kiro/agents/`, to the picked
  project's `.kiro/agents/`, and to its own data folder.
- **It writes by itself** only in its own data folder: a list of which agent ran
  when, and notes for a factory started with `--start-with app`.
- **A backup can hold a key.** Before an edit the app keeps a whole copy of the
  file, a key in an MCP server's settings included. Only you can read the copy,
  and it is removed after 30 days, but not once the app is disabled or
  uninstalled with its data kept: then it stays.
- **It answers only you.** An agent, a cron job or another app that asks the
  backend through Kiro Crew is refused. On a Shared Crew, a teammate signed in
  to your dashboard counts as you. An agent that can write files can still
  write to most of the app's data folder.
- **The three permissions reach further than the factory.** `/api/approvals` and
  `/api/approvals/*/approve` would let the page read and approve every question
  that waits for your yes, whichever chat, agent or job asks. With `/api/spawn`
  it could start any agent as you. Only this app's code limits that: the page
  starts no agent, and your press of its button approves the factory's roles only.

The whole list: [what it reads and writes](docs/app.md#what-it-reads-and-writes)
and [what the page may call](docs/app.md#what-the-page-may-call).

## Run the factory

The factory is a second program, and you start it yourself. As long as you do
not, nothing below happens.

1. You put a label on a GitHub issue, or send a request from the page.
2. The kit's roles write a plan, and the factory waits until you approve it.
3. The roles build the plan one pull request at a time, and test and review each.
   The factory merges it.
4. When the last one is merged, a report appears on the issue.

When something keeps failing, the request stops as "Needs attention" and says
what you can do ([every step](docs/running-the-factory.md#what-happens)).

### Before you start it

- **It has not been used for real outside this app's own repository.** Begin
  with a repository where a wrong merge does no harm.
- **It merges without asking you.** Once you have approved the plan, pull
  requests are merged into your default branch when the checks are green and the
  reviewer role says READY. No person looks at them in between.
- **It works with your rights.** The roles run on your machine as you. All of
  them can read your other files, all but the two reviewers can change them, and
  a role with a shell could push with your git login, though none is asked to:
  the factory itself pushes a unit's branch. Their instructions tell them not
  to stray; nothing on the machine stops them. See
  [what a role can do](docs/running-the-factory.md#what-a-role-can-do-on-your-machine)
  and the ruleset on GitHub that limits it.
- **It costs money.** Each request has a ceiling, 20 US dollars unless you
  change it. The factory looks at it only before it starts a role, so the last
  one can carry the amount past it. Amounts billed in credits are not counted.
- **Agents read the issue's text.** They are told that it is data, which is no
  guarantee: read an issue before you label it, hidden comments included. Only
  the request's page marks invisible characters. What the factory writes back,
  the plan included, is as public as the repository.
- **The factory asks you to approve once, the plan. Kiro Crew asks on top of
  that, at every role start.** A request with one pull request and no screen
  takes at least ten starts. Allow each on the request's page or under
  Approvals, and keep a dashboard page open: with none open a start is refused
  (unless Kiro Crew sends approvals to your Slack), and so is one that nobody
  answers within two hours. The request then waits as "Needs attention" until
  you press "Resume". To be asked less, use
  [a Kiro Crew setting for everything on this machine](#let-the-roles-start-without-asking)
  or [an argument for the factory's roles only](#start-roles-without-being-asked).
- **A role with a shell has to use it without being asked.** Where Kiro Crew is
  set to ask before an agent uses a tool, the factory stops the request at the
  first such role and says so.
- **QA runs the pull request's code.** When someone with write permission opens
  a pull request, or a maintainer sets `factory:qa` on one, the QA roles check
  out that commit and run its build, its checks, its product and a browser on
  your machine, with your rights. For anyone else's pull request nothing runs
  until a maintainer sets the label: read the change before you do.

### What it needs

- macOS or Linux, with Kiro Crew running and this app installed and enabled.
- The whole kit, installed from the app's Kit view.
- Claude Code as Kiro Crew's agent harness (Settings → Agent Harness). On one of
  Kiro's own, write a full name for each role under "Model per role" in the
  factory's settings, such as `claude-opus-5.5`, before the first request.
- `python3` 3.12 or newer, `git` 2.32 or newer, `gh` 2.48 or newer, and
  `kirocrew`, all on the `PATH` of your terminal. The first three are at
  [python.org](https://www.python.org/downloads/),
  [git-scm.com](https://git-scm.com/downloads) and [cli.github.com](https://cli.github.com).
  If `kirocrew` is not there, add `~/.kiro/crew/kirocrew-bin` to the `PATH`.
- `gh` signed in (`gh auth login`) as someone who can write to the repository,
  and `git` able to push over HTTPS without a password (`gh auth setup-git`).
- Checks that run on pull requests, such as a GitHub Actions workflow. Without
  any, nothing is merged.
- A default branch that takes a pull request once its checks are green: no merge
  queue, and no rule that a person must review.
- In the factory's settings, "Default branch" if yours is not `main`, and "Merge
  method" set to `squash` if the repository allows no merge commits.

[Why, and what happens otherwise](docs/running-the-factory.md#what-it-needs-in-detail).

### Start it

In a terminal, not from an agent's chat, with your repository in place of
`owner/name`:

```bash
cd ~/.kiro/crew/apps/agent-harness-kit/backend
python3 -m factory.resident --data ~/.kiro/crew/apps/agent-harness-kit/data --repo owner/name
```

It prints `working on owner/name` and then looks around once a minute. In its
first round it makes its labels in the repository. "Factory status", under
Factory in the menu, shows that it runs, and its warnings.

### Ask, approve, cancel

On the page, open Factory: "New request" sends a request, and the request's own
page has "Approve the plan" and "Cancel the request". On GitHub these are labels.
They count only when a person with write permission sets them. For issue 12, run
only the line you need. The first asks, the second approves the plan, the third
cancels:

```bash
gh issue edit 12 --repo owner/name --add-label factory
gh issue edit 12 --repo owner/name --add-label factory:approved
gh issue edit 12 --repo owner/name --add-label factory:stop
```

Approve once the comment on the issue says that the plan waits for you: a label
that was there before does not count. Read the plan on the request's page first,
because the comment holds only a part of it.

Cancelling leaves the open pull requests and the branches as they are, and does
not stop a role that is running: stop that one in the dashboard. More on
[asking again and on changes](docs/running-the-factory.md#asking-approving-and-cancelling).

### Keep it running

On macOS, one command makes launchd start the factory at every login, and
again when it died. In the terminal you start the factory from, with your
repository in place of `owner/name`:

1. `cd ~/.kiro/crew/apps/agent-harness-kit/backend`
2. `python3 -m factory.autostart install --data ~/.kiro/crew/apps/agent-harness-kit/data --repo owner/name`,
   with `--start-with app` at the end if that is how you start the roles.
3. `python3 -m factory.autostart status` says whether it runs. The log is
   `data/factory/record/resident.log`.

It starts a factory again that died, not one you stopped. When Kiro Crew is not
up yet, as right after login, the factory waits and starts the roles once it
answers. The job keeps the `PATH` of that terminal and not your token: the
factory then runs on your `gh` login. [The details, and Linux with systemd](docs/running-the-factory.md#keep-it-running).
After an update of the app, stop the factory and start it again: until then the
old version runs.

### Let the roles start without asking

This is a setting of Kiro Crew, not of the factory. It covers everything Kiro
Crew runs on this machine: sub-agents started from a chat, from other apps and
from Slack begin without asking too.

**The risk.** The roles read the issue's text, and some have a shell. With this
on, they start with nobody looking. The factory still waits for you to approve
each plan. It never changes this setting, and neither should an agent: change it
yourself.

The setting is `hooks.auto_approve_subagent_spawn`. It is off by default.

1. See what it is now, and write that down:

   ```bash
   kirocrew config get hooks.auto_approve_subagent_spawn
   ```

2. Set it. If step 1 said `Unknown key`, this is refused, and you
   [add it by hand](docs/running-the-factory.md#the-setting-that-stops-the-asking):

   ```bash
   kirocrew config set hooks.auto_approve_subagent_spawn true
   ```

3. Look at the tool approval setting, which is another one:

   ```bash
   kirocrew config get agent.approval_mode
   ```

   Only with `auto` does the factory get past the first role that has a shell.
   `auto` is what Kiro Crew comes with, and it means that agents use their tools
   without asking, the shell included. If you change it, restart Kiro Crew.

To go back, set what you wrote down. If that was `Unknown key` or `False`:

```bash
kirocrew config set hooks.auto_approve_subagent_spawn false
```

If you changed `agent.approval_mode`, set that back too and restart Kiro Crew.
Checked with Kiro Crew 0.16.1. Nobody has taken a request through with this
setting on yet.

### Start roles without being asked

This way covers the factory's roles only, not everything on this machine as
[the setting above](#let-the-roles-start-without-asking) does. The factory then
[starts its roles through the app](docs/running-the-factory.md#starting-roles-through-the-app).
It is off unless you start the factory with `--start-with app`.

- **Nobody is asked before a role starts, nor before it uses a tool**, the shell
  included. The factory still waits for the approval of each plan.
- **A role that goes wrong can drive the factory, and you may not notice.** It
  could make a request or an approval that is not yours, and the factory would
  start more roles and merge what they make. Use this way only with roles and
  issues you trust.
- **It works only where agents need no OK for their tools.** On a machine that
  is set to ask, no role starts at all, and the request says why.
- **The reasoning effort per role reaches the roles only this way.** The kit's
  defaults (high for the architect, the developer, the architecture reviewer,
  the security role and the coordinator, medium for the rest; the coordinator's
  value is only the default for when you start it yourself, as the factory never
  starts it) and "Effort per role" in the factory's
  Settings go with each start. Started with the command, every role runs at
  the effort Kiro Crew is set to, and the status page says so.

So far it has run this way only on this app's own repository. To turn it on:

1. When no role is running, [stop the factory](#stop-it).
2. Update the app: `kirocrew app update agent-harness-kit`. If the factory has
   run here, see if you must [move its record](#move-the-factorys-record-once).
3. Open the app's Details on the Library page. If "Approve new permissions" is
   there, press it: without them Kiro Crew refuses every start.
4. Start the factory with the argument at the end:

   ```bash
   cd ~/.kiro/crew/apps/agent-harness-kit/backend
   python3 -m factory.resident --data ~/.kiro/crew/apps/agent-harness-kit/data --repo owner/name --start-with app
   ```

To go back, stop the factory and start it without `--start-with app`.

### Stop it

**Disabling or uninstalling the app does not stop the factory,** because Kiro
Crew did not start it. It goes on, merges included. Stop it first:

- In a terminal: Ctrl-C. It finishes the round it is in and ends.
- launchd: `python3 -m factory.autostart uninstall`, in the `backend` folder of
  the app. It unloads the job and deletes its plist. To stop it only until the
  next login: `launchctl bootout gui/$(id -u)/io.github.sibakeny.agent-harness-kit.factory`.
- systemd: `systemctl --user disable --now agent-harness-kit-factory`.

Roles that were started already run on, because Kiro Crew runs them. What the
factory made [stays until you remove it](docs/running-the-factory.md#what-stays-after-you-stop-it).

### A token of its own

Without anything else the factory uses the login of `gh`, with all of your
rights. Put a fine-grained token in `AHK_FACTORY_GITHUB_TOKEN` to limit its work
on GitHub to the one repository, and stay signed in to `gh` all the same. See
[its permissions and limits](docs/running-the-factory.md#a-token-of-its-own-in-detail).

## Development

- Page: `ui/src/`. React and `@kirocrew/app-sdk` come from the running dashboard.
- [How it is put together](docs/development.md#how-it-is-put-together): every part
  of the app and its job. The same document has the store and the pictures.
- In Japanese: [docs/spec.md](docs/spec.md), what the app has to do, and
  [docs/factory.md](docs/factory.md), the design of the factory.
- One command says pass or fail:

  ```bash
  bash scripts/check.sh
  ```

## License

MIT. See [LICENSE](LICENSE).

The ten roles are adapted from
[AI-DLC](https://github.com/awslabs/aidlc-workflows), and the factory takes
ideas from Kiro's
[sample manual](https://github.com/kirodotdev-labs/sample-kiro-factory-manual).
Both are MIT-0.
