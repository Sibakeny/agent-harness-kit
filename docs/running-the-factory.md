# Running the factory

Back to the [README](../README.md#run-the-factory).

The README says how to start, ask, approve and stop, and what to know before you
do. Read that first. This document has the details, for the person who runs the
factory. How it works inside, with every state and limit, is in
[factory.md](factory.md), in Japanese.

In the commands, `owner/name` stands for your repository and 12 for the number
of an issue.

## What happens

1. You put the label `factory` on an issue, or send a request from the page.
2. `ahk-product` writes the requirements, `ahk-architect` the design, and
   `ahk-delivery` splits the work into units, one pull request each.
   `ahk-product-lead` and `ahk-architecture-reviewer` judge the plan.
3. The factory stops and waits for you to approve the plan.
4. It takes the units in id order, up to `max_parallel_units` of them at a
   time (2 unless you set it to 1), each on a branch of its own, in a
   repository of its own that has the whole history:
   - `ahk-design` specifies the screen when there is one.
   - `ahk-developer` builds, `ahk-quality` and `ahk-devsecops` check, and
     `ahk-pipeline-deploy` gets the branch ready for a pull request. The
     factory itself pushes the branch; no role does.
   - The factory opens a draft pull request and waits for its checks.
   - `ahk-architecture-reviewer` reviews it, and the factory merges the commit
     that was reviewed.
5. After the last merge it writes a report on the issue. It does not close the
   issue.

**Right before a merge** the factory looks whether the reviewed commit holds the
newest state of the default branch. If it does not, nothing is merged: the
branch is brought up to date, and the checks and the review run again. The fifth
time this happens to one pull request, the request stops as "Needs attention".

**Where a request is** you see in a comment on the issue and in a label such as
`factory:building`. When something keeps failing, takes too long or costs too
much, the request stops as "Needs attention", with the reason and what you can
do. Once that is done, press "Resume" on the request's page.

**Not every lost role is a failure.** One that was lost while the factory did not
run, or that Kiro Crew did not start, is asked for again and not counted as a
failure. The comment on the issue says so. The sixth time this happens to the
same step, the request stops as "Needs attention" all the same.

## The factory's pages

The Factory view shows each request: where it stands, its plan, its pull
requests, what it cost so far, and what waits for you. You can send a request,
approve its plan, allow a role to start, resume or cancel a request, and change
the factory's settings.

The view does none of the work. It reads what the factory's own program wrote
and leaves your presses in a folder for it. As long as that program does not
run, the view says so, and its page "Factory status" gives the command that
starts it.

The page "QA" lists every QA run (see "QA mode" below) with its target, the
commit it is pinned to, its state and its verdict; a row opens the run, with
the verdict and one-line summary of each of the five stages, the whole report,
and the Resume and Cancel buttons when it stopped. "Run QA" beside the heading
takes a pull request number, a tag, a branch or a commit, and says plainly that
the checked code runs under your account. The QA group of the settings page
holds the mode's switches, the tag pattern, its time and cost limits, and its
two labels.

## What a role can do on your machine

The roles run under your account. All of them can read files outside their own
folder, and all but the two reviewers can change files there, with a shell or
with the file-writing tool. A role with a shell could also push with your git
login, and set a label with your `gh` login; no role is asked to push, the
factory pushes a unit's branch itself.

**What is closed to them.** Kiro Crew keeps agents from writing in
`data/factory/record/`, the folder with the factory's record and your presses on
the page, and the factory no longer reads the place where an earlier version
kept them. So a role cannot pass for you just by putting a file in one of these
two places, or by changing one there.

- The closed folder also holds what the factory itself writes about a request
  and goes by later, such as the change a reviewer reads and the reviewer's
  answer. A role cannot change those either. What the roles write themselves,
  such as the result of the checks, any role can change.
- The factory's own `git` works on a copy of the repository in there too, and
  only reads the folders the roles work in. Whatever a role leaves in those,
  that `git` runs no program for it and changes neither the record nor your
  files.

**What is not.** The protection goes no further than that, and other ways
remain.

- Where Kiro Crew runs agents without its sandbox, a role with a shell can still
  write in the closed folder.
- A role that goes wrong can change files in your home folder, such as the
  settings of `gh`, or the programs of this app, and so make the factory run
  something else.
- The instructions of the roles tell them not to stray. Nothing on the machine
  stops them.

**A ruleset on GitHub can keep them from pushing.** On the default branch,
require your CI checks, require branches to be up to date before merging, and
block force pushes. The factory warns when it sees no required check or no block
on force pushes.

GitHub gives a private repository on its free plan no rules at all. The factory
works there too, but then only its own checks guard the default branch, and it
says so on its status page and in its comment on the issue. If you need GitHub's
guard, make the repository public or take a plan that has rulesets.

**What an issue can hide.** GitHub's page does not show everything in an issue's
text, and the roles read what it hides. A comment such as `<!-- ... -->` shows
when you open the issue for editing. Invisible characters do not show there
either: the request's page in the Factory view marks them, and you can read the
text there before you approve the plan.

## Allowing a role to start

By default a person has to approve once each time the factory starts a role. A
request takes more than the ten starts the README names when something has to be
fixed or the default branch has moved on.

- **On the request's page,** read what Kiro Crew asks and press "Allow".
- **Under Approvals in the dashboard** you can answer as well. Go there to
  refuse, and when the request's page shows no button.
- After an update that asks for new permissions, [approve
  them](app.md#what-enabling-the-app-adds) on the app's Details page first.
  Until then there is no button.

The factory waits for the answer, says so on its status page, and never answers
for you. When a start was refused, or nobody answered within two hours, nothing
is lost: "Resume" brings the question again, on the request's page.

**The approval of tools is another one.** Where Kiro Crew is set to ask before
an agent uses a tool, the factory stops a request at the first role that has a
shell. A role before it may already wait for an answer there, because it writes
files. With `--start-with app` it stops before the first role, whatever that
role has. The factory reads that setting and never changes it.

## What it needs, in detail

**Models.** The kit names its models `opus` and `sonnet`, which Claude Code
knows. Kiro's own harnesses, the default one among them, use full names and may
refuse the short ones. The role then ends before it does anything, and the
request stops as "Needs attention". `kirocrew models` lists the full names. An
old `kiro-cli` also reads the model in each agent's own file: update it with
`kiro-cli update`, or change those models on Agents as well. Nobody has tried
that way yet.

**Programs.** `python3`, `git`, `gh` and `kirocrew` have to be on the `PATH` of
your terminal; `command -v kirocrew` says whether the last one is there. When
`git`, `gh` or `kirocrew` is missing there, or `git` is too old, the factory
says so in one line and does not start. The same goes for a data folder with a
`:` in its path.

**The login of `git`.** `git` has to push to `https://github.com/owner/name.git`
without asking for a password; `gh auth setup-git` sets that up. This is for the
roles, whose `git` goes by your settings. The factory's own `git` gets its login
from `gh` alone, and not from `~/.netrc`. It follows no setting from your home
folder or the machine, except which files to ignore and how lines end. Those are
`core.excludesFile` and `core.autocrlf`. The factory looks for them in
`~/.gitconfig` and `~/.config/git/config`, and not in a file that one of these
includes.

**Checks.** Without any check on a pull request nothing is merged: the factory
waits for one, 30 minutes by default, and then counts the pull request as
failed. Checks that did start get four times as long to end.

**The default branch.** While the name under "Default branch" in the settings is
not the one GitHub calls the default, the factory starts no role, opens no pull
request and merges nothing, and its status page shows a warning.

**One factory per data folder.** A second one says so and ends. To give it
another repository, finish or cancel the open requests, stop it, and start it
with the other name.

## Asking, approving and cancelling

**A label too early.** `factory:approved` does not count when it was set before
the plan was there. Take it off, and set it again:

```bash
gh issue edit 12 --repo owner/name --remove-label factory:approved
```

**Asking again for the same issue.** Wait until it has the label
`factory:cancelled` or `factory:done`. Before that the old request may just go
on. Then take off the labels that you set, and set `factory` again:

```bash
for label in factory factory:stop factory:approved; do
  gh issue edit 12 --repo owner/name --remove-label "$label"
done
```

Each label goes by itself, so an error about one that is not on the issue does
no harm.

**When the issue's text changes** before the approval, the plan is made again. A
change after the approval is not followed.

**A request without an issue,** sent with "New request", can be approved only on
the page.

**Reading the plan.** The request's page shows all five files of it, whole. The
comment on the issue holds only the list of units and the beginning of one file,
`plan.md`. In both, what you would not see is written out as a mark: an
invisible character as `[U+202E]`, a long run of blanks as `[blank x448]`. Line
ends and the parts of an emoji get no mark.

**When the plan's files have changed,** the page or the comment says so, and
that plan cannot be approved as it stands: cancel the request and ask again.

**Closing is not cancelling.** Closing the issue does not stop its request.
Closing a pull request does not cancel its request either. The factory does not
open it again: the request stops as "Needs attention", and "Resume" makes a new
pull request, unless you have opened the old one again.

## The language it writes in

The factory writes Japanese unless its settings say otherwise. That covers what
it puts on GitHub itself, which is the comments on an issue and a pull request,
the QA report and the descriptions of the labels it makes from then on (a label
that already exists keeps its description), and what it tells the roles to
write for a person: the pull request's title and body, the commit messages, the
plan and the reports. The setting is "Language it writes in" on the settings
page, Japanese or English, and it counts from the next round. In both languages
the words the factory reads stay as they are: READY and NOT-READY, the headings
of a report, and code, paths, commands and names. The detail a comment quotes
after a reason, such as the amounts spent or a stage's name and attempt, is the
record's own line and stays English in both. The pages of the app follow the
dashboard's language, not this setting.

A factory from before this setting writes Japanese after the update. Choose
English on the settings page to have it write as it did.

## Keep it running

Nobody has run the launchd command or loaded the systemd service for real yet.
The tests run the command against a stand-in for `launchctl`.

### macOS (launchd)

One command sets up a launchd job that starts the factory now, at every login,
and again when it died. Run it in a terminal, from the shell you start the
factory from, with your repository in place of `owner/name`:

```bash
cd ~/.kiro/crew/apps/agent-harness-kit/backend
python3 -m factory.autostart install --data ~/.kiro/crew/apps/agent-harness-kit/data --repo owner/name
```

Add `--start-with app` at the end to
[start the roles through the app](#starting-roles-through-the-app). The job
keeps the `PATH` of that shell, because launchd's own has neither `kirocrew`
nor `git`, `gh` or `node`, and it keeps the `python3` that ran the command. It
also keeps `AHK_KIRO_HOME` when the shell has it. It does not keep
`AHK_FACTORY_GITHUB_TOKEN`: a secret does not go into a plist, so a factory
started this way runs on your `gh` login
(["A token of its own"](#a-token-of-its-own-in-detail) says what that means).

- The job is `~/Library/LaunchAgents/io.github.sibakeny.agent-harness-kit.factory.plist`.
- What the factory says is in `<app>/data/factory/record/resident.log`. Nothing
  trims it; delete it while the factory is stopped when it has grown.
- "Factory status" says "Automatically (launchd)" under "How the factory was
  started".
- When Kiro Crew is not up yet, as right after login, the factory starts no
  role and counts no failure: "Factory status" says Kiro Crew cannot be
  reached, the log says once that it waits, and the roles start once Kiro Crew
  answers.
- `python3 -m factory.autostart status` says whether the job is installed,
  loaded and running, and the last exit code when it is not running.
- `python3 -m factory.autostart uninstall` unloads the job, which ends the
  factory after its round, and deletes the plist. To stop it only until the next
  login or the next `install`:
  `launchctl bootout gui/$(id -u)/io.github.sibakeny.agent-harness-kit.factory`.
- Run `install` again after you changed something (the repository, the way the
  roles start, your `PATH`): it replaces the job, and waits for the old process
  to finish its round first.

Starting it again: launchd starts the factory again when it ended with anything
but 0, at most once a minute, and leaves it alone after a 0.

| How the factory ended | Exit | What launchd does |
|---|---|---|
| Ctrl-C, SIGTERM, `launchctl bootout` | 0 | Nothing. It stays stopped until the next login or `install` |
| Another factory holds the data folder, such as one you started in a terminal | 1 | Tries again every minute, and takes over when the other one ends |
| It cannot start: a tool is missing, the record cannot be read | 2 | Tries again every minute. The log gets one line each time |
| It crashed, or was killed | other | Starts it again, within a minute |

When launchd ends the process (`bootout`, logout, shutdown), the factory gets
ten minutes to finish the round it is in before it is killed.

### Linux (systemd)

Put the start into a file. The file keeps the `PATH` of your terminal, because
systemd does not know it:

```bash
mkdir -p ~/.config/agent-harness-kit
(umask 077 && cat > ~/.config/agent-harness-kit/factory.sh) <<EOF
export PATH="$PATH"
# export AHK_FACTORY_GITHUB_TOKEN="..."  # see "A token of its own"
# export AHK_KIRO_HOME="/other/.kiro"    # only when the app reads that folder too
cd "$HOME/.kiro/crew/apps/agent-harness-kit/backend" || exit 1
exec python3 -m factory.resident --data "$HOME/.kiro/crew/apps/agent-harness-kit/data" --repo owner/name --launched-by systemd
EOF
```

Try it with `sh ~/.config/agent-harness-kit/factory.sh`, and stop it again with
Ctrl-C. `--launched-by systemd` only tells the status page who started it.

The two lines that begin with `#` do nothing until you take that sign away. If
you gave the app other folders with `AHK_KIRO_HOME` or `AHK_DATA_DIR`, the
factory needs the same ones: set the first in this file, and put the second
after `--data`. Otherwise the page and the factory look at different files.

Then the service. It runs while you are logged in:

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

What it says is in `journalctl --user -u agent-harness-kit-factory`.

### After an update of the app

Stop the factory for the update and start it again after it, or the old program
runs on. Leave the launchd job and the systemd service set up: the commands here
only stop them for now, those under ["Stop it"](../README.md#stop-it) are for
good.

1. When no role is running, stop the factory: a role that is cut off while the
   factory runs counts as a failure.

   | Where it runs | Stop it for the update |
   |---|---|
   | A terminal | Ctrl-C |
   | launchd | `launchctl bootout gui/$(id -u)/io.github.sibakeny.agent-harness-kit.factory` |
   | systemd | `systemctl --user stop agent-harness-kit-factory` |

2. Update the app: `kirocrew app update agent-harness-kit`.
3. Open the app's Details on the Library page. If "Approve new permissions" is
   there, press it. With `--start-with app`, no role starts without them.
4. Start the factory the way you started it before:

   | Where it runs | Start it again |
   |---|---|
   | A terminal | The same command as before |
   | launchd | `launchctl bootstrap gui/$(id -u) ~/Library/LaunchAgents/io.github.sibakeny.agent-harness-kit.factory.plist` |
   | systemd | `systemctl --user start agent-harness-kit-factory` |

If the launchd line in step 4 fails, the old one may still be finishing its
round. Wait a moment and run that line again. If the factory does not start and
speaks of `factory/state.json`, first [move its
record](../README.md#move-the-factorys-record-once).

"Factory status" shows the start command with `--start-with app` when the
factory was started that way last. If you start it the other way than before, the
page and the log say so. The first update to this version is the exception: the
page does not know yet how you started the factory, so its command comes without
`--start-with app` and nothing warns you. If you used it before, add it yourself.

Requests that are open go on after an update. If `data/factory/repos/` is there,
an earlier version made it: you can delete it once every request from before the
update is done.

**Before you go back to an earlier version,** finish or cancel the open
requests. It does not know the folders of the units this version began, and a
request with one of those stops as "Needs attention".

## When the old record does not move

This belongs to [Move the factory's record,
once](../README.md#move-the-factorys-record-once).

**The lines say that something is there already.** They moved nothing, because
an agent may have put it there while the folders were still open. That is not
the only reason. In `record/inbox/` it can be a press of your own from after the
update, and in `starts/` something the app or the factory left there when you
used `--start-with app`. Look at what they name, take it away all the same, and
run them again. If it was a press of yours, press again later.

**After the move,** a review that was under way may be done again, which can
count as one failed try, and a role that was sent back to mend something starts
without the findings. If a request then stops as "Needs attention", press
"Resume" and it goes on.

**The factory never ran for you.** Then there is nothing to move. Should it
still say that an earlier version kept its record there, do not move that file.
It is not the factory's: take it away.

## The setting that stops the asking

This belongs to [Let the roles start without
asking](../README.md#let-the-roles-start-without-asking). Kiro Crew's
documentation does not list the setting. We read it in the source of Kiro Crew
0.16.1, and a later version may change it.

**`Unknown key`** means that the setting was never set, which is the same as
`False`. The command that sets it is then refused with the same words. Open Kiro
Crew's settings file in your editor instead:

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

Use this command rather than opening the file yourself: on Linux, Kiro Crew can
hold back a change made past it until you apply it. And do not set `hooks` as a
whole with `kirocrew config set hooks`: that drops everything else in it.

**After you set it,** run the command that reads it again. It now says `True`,
and Kiro Crew goes by it without a restart. If it still says `False`, look for
the same setting in `~/.kiro/crew/config.local.json`: what is there wins.

**To see that it works,** wait until the next role has started. "Unattended
operation" under "Factory status" then says "Possible". Until then it may go on
saying "Not possible", and the notes on the pages stay too.

**Kiro Crew can still ask about a single start,** for example when the harness a
role would run on does not apply the limits in the role's own file.

## Starting roles through the app

This belongs to [Start roles without being
asked](../README.md#start-roles-without-being-asked).

Started with `--start-with app`, the factory does not start a role with the
`kirocrew` command. It asks the app's backend, and the backend asks Kiro Crew in
the app's name. There is no switch for it on the page.

- **The permission.** This way needs `=/api/spawn`. If you installed the app
  with it from the beginning, you approved it when you enabled the app. After an
  update that brought it, press "Approve new permissions" on the app's Details
  page.
- **An earlier version.** If the factory ran here with one, restart Kiro Crew
  and [move its record](../README.md#move-the-factorys-record-once). That is
  needed once.
- **With launchd or systemd,** add `--start-with app` to the end of the last
  line of `~/.config/agent-harness-kit/factory.sh`, and start it as before.
- **The folders behind it.** Kiro Crew closes the folder for the asks,
  `data/factory/starts/`, and the one with the record and your presses,
  `data/factory/record/`, to the agents' file tools and in the sandbox they run
  in. Without that sandbox, a role with a shell can write in both. With it, a
  role still runs under your account, and [what else it can do with
  that](#what-a-role-can-do-on-your-machine) can end in a request or an approval
  that is not yours. That is so without `--start-with app` too, but there, by
  default, you are asked before each start and can see it.
- **The app's own copies of the roles** do the work, such as
  `ahk-factory-developer`. What you change in `ahk-developer` and the other
  roles of the kit does not reach them. "Model per role" and "Effort per role"
  in the factory's settings still count; the effort, with the kit's defaults
  behind it, reaches a role only this way. The Factory view shows the kit's
  names; Spend and Now show the copies under their own.
- **There is a limit.** The backend starts only what the factory's record says
  is due, and at most 120 roles an hour.
- **After a restart of Kiro Crew you may be asked once more,** for a role that
  was waiting for a free place.
- **After you go back,** the backend starts nothing any more, and stops writing
  its sign of life within two hours.

## What stays after you stop it

Stop the factory before you uninstall the app: launchd and systemd would
otherwise keep trying to start a program that is gone.

Started again, the factory goes on where it was. That includes its count of
writes to GitHub, at most 120 an hour by default: a restart does not begin a new
one. A role that was lost meanwhile is started again, which is no failure.

What it made stays until you remove it: its files under `data/factory/` in the
app's folder, its labels, branches and pull requests on GitHub.

The folder of a unit goes once its pull request is merged or its request has
ended. Until then each one takes the room of the whole repository, history
included. A folder that is locked against changes stays. If it is the one in
`data/factory/checkouts/`, no plan can be made for any request until you unlock
it.

With `--start-with app` the factory can start no role while the app is off, but
it still merges.

## A token of its own, in detail

This belongs to [A token of its own](../README.md#a-token-of-its-own). As long
as the factory uses your own `gh` login, its status page says so. The factory
hands the token to `gh` for its work on GitHub, and not to `git`. The factory's
own `git`, which pushes each unit's branch, uses the login you gave `gh`.

| Permission | Access |
|---|---|
| Contents, Pull requests, Issues | Read and write |
| Actions, Commit statuses, Metadata | Read |

GitHub does not let a fine-grained token [call the Checks
API](https://docs.github.com/en/authentication/keeping-your-account-and-data-secure/managing-your-personal-access-tokens#fine-grained-personal-access-tokens-limitations),
so with one the factory reads your CI from the jobs of GitHub Actions and from
commit statuses.

- It does not see the checks of any other app, nor a check that a job adds
  itself, such as a test report. One of those that fails does not stop a merge,
  and one that your default branch requires never counts as green, so nothing is
  merged.
- In a repository that does not use GitHub Actions the checks never turn green
  with such a token.
- It cannot read whether an older branch protection rule blocks force pushes, so
  the warning about the default branch stays until a ruleset blocks them.

If one of the first two is yours, stay with the `gh` login.

Nobody has run the factory with a real fine-grained token yet. GitHub's list of
permissions does not name Workflows for a merge, and nobody has tried it with a
pull request that changes `.github/workflows`.

## QA mode

The factory has a second kind of work. A QA run takes one commit of your
repository and has five of the kit's roles look at it, to say whether it is of
release quality. It is not the review of a unit: it changes no code, pushes
nothing, merges nothing, closes nothing and approves nothing. What comes out is
a report on the QA page and, on GitHub, one comment and a label for a pull
request, one comment for a tag. Nobody is asked anything; the permission to
start a role that Kiro Crew asks for applies as it does to a request.

It is on whenever the factory runs; the settings below narrow it. Each run
starts five roles and stops at `qa_cost_ceiling_usd`, 10 US dollars by default;
the run's cost is on its page. The roles run side by side only when
`max_parallel_runs` allows; at its default of 1 they run one after another,
after the requests' work.

**What starts a run.** Each run is of one target at one commit.

- A pull request is opened (not as a draft), marked ready for review, or
  reopened, and its author is a person with write permission or more. Bots,
  Dependabot among them, start nothing. A new push to the pull request does not
  start a run by itself. The factory's own pull requests (`factory/...`
  branches) are skipped unless the setting `qa_factory_prs` is on. Turn this
  trigger off with `qa_on_pull_requests`.
- Someone with write permission puts the label `factory:qa` on a pull request.
  This runs on the commit the pull request had when the label was put on, also
  when an earlier commit was checked before, and also when the author is an
  outside contributor. A push after the label makes it stale: nothing runs, and
  the log says so; label again. It is
  the only way an outside contributor's pull request is checked: the roles run
  that code under your account, so a maintainer has to ask for it. To run
  again after a push, take the label off and put it back.
- A new tag whose name fits `qa_tag_pattern` (`v*` by default; empty turns it
  off). The first time the factory runs with this on, it only remembers the
  tags that exist.
- The form "Run QA" on the QA page: a pull request number, a tag name, a
  branch or a commit. A run from the page reports to the page only.

On the first tick, pull requests that are already open are only noted, not
checked, and so is one whose opening is older than a day when the factory
reads it. Put the label on the ones you want checked.

**What the roles do.** Three go first, side by side where `max_parallel_runs`
allows it: `ahk-quality` runs the project's
whole check command, starts the product as the recipe says, operates every flow
in a browser and takes a screenshot of each; `ahk-devsecops` reads the tree and
the commits for secrets, audits the dependencies and looks for weakened checks
or changed permissions; `ahk-pipeline-deploy` checks that version, release
notes, docs, manifest and kept build artifacts agree with the change and that
the CI of the commit is green. Then two more read what the first three wrote and
the screenshots: `ahk-design` with a user's eyes (is the next step clear, is
the text legible in both languages, does it respect reduced motion), and
`ahk-product-lead` for whether the commit delivers what the pull request or the
tag promises and whether README, docs and spec agree with what was seen. Each
gives one report whose first and last line is `READY` or `NOT-READY` (two of
the roles have no file-writing tool, so the factory writes their answer down).
The run is `READY` only when all five are.

**The recipe.** The roles learn how to start and operate your product from
`.factory/qa.md` in your repository, read from the default branch, never from
the commit under check, so that a pull request cannot change what the roles
run. It has four headings:

- `## Start`: how to start the product for QA (commands, URL, what to wait
  for, how to stop it), and the command that drives a browser and takes a
  screenshot.
- `## Flows`: numbered; for each, the steps to operate and what must be seen.
- `## Release`: what a release means here: the version file, release notes,
  kept build artifacts, store listing.
- `## Never`: what a QA role must never do on this repository.

The smallest recipe looks like this; one line under each heading is enough to
begin with:

```markdown
## Start
1. `npm start` serves the app at `http://127.0.0.1:3000`; stop it with `kill $(cat /tmp/app.pid)`.

## Flows
1. Open the home page: the heading reads "Orders" and the list has at least one row.

## Release
- `package.json` has a version above the last tag, and `CHANGELOG.md` names it.

## Never
- Never push, never comment on GitHub, never write outside the checkout and `/tmp`.
```

A full one is this repository's own `.factory/qa.md`, with
`qa/preview/README.md` explaining the tools it uses.

Without the file, `ahk-quality` runs the check command, reads the code and says
that no screen was operated.

**What it writes.** For a pull request: one comment when the run starts (`QA is
checking <commit>`), replaced with the report when it ends, and one label,
`qa:checking` while it runs and then `qa:ready` or `qa:not-ready`. For a tag:
one comment on the tagged commit with the report. For a run from the page:
nothing on GitHub. The report has a table with the five verdicts and each
role's file, with secrets taken out. These writes count against the hourly
budget `github_writes_per_hour`. A run stops as "Needs attention" for the same
reasons as a request (a role that keeps failing or runs longer than
`qa_stage_timeout_seconds`, an hour by default, the cost ceiling
`qa_cost_ceiling_usd`, a start that was not allowed), and you resume or cancel
it on the QA page. A pull request that is closed without a merge cancels its
run.

**What it never does.** It does not touch the pull request's branch: the roles
work in a checkout of their own, with no branch to push. It does not fix what
it finds; ask for that as a request. It does not gate the factory's own merges,
and it does not run on pull requests whose author has no write permission
unless a maintainer labels them.

## What it does not do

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
