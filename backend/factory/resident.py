"""The resident process: the one program that moves the factory's requests.

    cd <app>/backend && python3 -m factory.resident --data <app>/data --repo owner/name

It ticks (`Settings.poll_seconds`), and one tick is: the person's actions, what
GitHub says, the runs that ended, the steps code takes itself (open a pull
request, wait for its checks, merge), the stages to start and whether a person
has to let them, the mirror on the issue, the status. Ctrl-C and SIGTERM end it
after the tick it is in.

Everything it decides goes through `machine.apply`, and every step is written
down, done, and written down again. The state file is the record: a process
that dies between two of those finds, at its next start, either a step that was
not done, or the thing it did (a run by the first line of its task, a pull
request by its branch, a comment by its mark), and does nothing twice.

A stage run goes `starting` (written before the start; it may wait there for a
person's approval to start, as long as that takes), `running` (from then on the
stage's clock counts), and one of the endings. A run is never stopped from
here: one that timed out is watched, and while it lives nothing else is started
in its request, so no folder ever has two writers. That holds for a run the
request moved on from too (its text changed, a person cancelled it): it moves
nothing any more, but it has a clock, and the status says that it still lives.
One thing makes two writers: a start nobody answered is given up after a while
and made again, and then the first one comes through after all. Both are
watched, no answer of either is taken, and the stage is done once more when
both have ended.

A request has two folders. The roles write in `requests/<id>/` (`_folder`), so
what is in it is theirs, and it is read, written and removed only where it is
what it says: `_write` and `_clear` here, `handed` in `runner.py`. What the
factory writes itself and goes by later is in `record/requests/<id>/`
(`_kept`), where the roles read and cannot write.

A QA run (`docs/factory.md`, section 17) goes the same way with the same
machinery: `_save`, `_request`, `_apply`, `_folder`, `_kept`, `_left_in` and
everything that follows a stage run take a request or a QA run
(`machine.Tracked`). The roles of a QA run write in `qa/<id>/`, the factory in
`record/qa/<id>/`, and the code they check stands in `worktrees/qa/<id>/`, at
the head and on no branch. A run comes from GitHub (`_qa_triggers`: a pull
request opened for review, the QA label, a new tag) or from the page
(`qa_create`), and goes back to GitHub as one comment and a label on the pull
request, or one comment on the tag's commit (`_mirror_qa`); a run from the page
writes nothing there.

What it writes, all under `<data>/factory/`: in `record/`, which is closed to
agents (`store.RECORD`), the state through its `Store`, with the times of the
last hour's writes to GitHub, so that starting it again and again gets nobody
past the limit, and `lease.lock` and `lease.json`; and per request
`record/requests/<id>/` with the snapshot of the input, the approved copies
(`frozen/`), the change a reviewer reads, the reviewers' reports, the findings a
stage is sent back with, the texts for GitHub, and `mirror.json` (the status
comment's id and what was last written to the issue).
"""
from __future__ import annotations

import argparse
import contextlib
import dataclasses
import errno
import fnmatch
import hashlib
import json
import math
import os
import re
import secrets
import shutil
import signal
import stat
import sys
import time
from collections.abc import Callable, Iterator
from typing import Any
from pathlib import Path

import kit
import store as app_store

from . import briefs, machine, runner
from .cost import unknown_of
from .model import (
    LAUNCHERS,
    QA_LABEL_WORDS,
    QA_STAGE_NAMES,
    QA_STAGES,
    QA_WAIT_REASONS,
    STAGES,
    START_WAYS,
    REQUEST_STATES,
    TERMINAL_QA_STATES,
    TERMINAL_REQUEST_STATES,
    Action,
    Cost,
    Event,
    FactoryState,
    FactoryStatus,
    FrozenInput,
    Malformed,
    Outcome,
    QaRun,
    QaSource,
    QaVerdict,
    QaWait,
    Request,
    RunRef,
    Settings,
    Source,
    StageRun,
    Unit,
    UnitSpec,
    from_json,
    to_json,
)
from .ports import CheckResult, CostOf, GitHubApi, GitHubError, IssueInput, LabelEvent, PullRequestOpening, PullRequestRef, WriteBudget, WriteDeferred, input_hash, qa_comment_mark
from .redact import Redactor, block, literal, seen
from .runner import Busy, Launcher, NotInForm, NotStarted, Unsure
from .store import RECORD, StaleState, Store
from .texts import MAX_BYTES, PLAN_FILES, plan_hash
from .worktree import RECIPE_PATH, NotPlaced, Worktrees, WorktreeError, git_problem, in_place

try:
    import fcntl
except ImportError:  # Windows: `main` says so and ends
    fcntl = None

WAITS = "waits for a person to approve its start"  # a run's note while it does: it stays known after a restart
FOUND = "found by the first line of its task"  # in a run's note while it starts: its id was read off the board, not given as the answer to its start
WAITED = "a person was asked to approve its start"  # its note once it does not any more, until a stopped request goes on and its end is read
UNANSWERED = "the start was not answered"  # a run's note from then on; without it a start was never asked for, as far as is known
LOST = "it was lost while the factory did not run"
NOT_COUNTED = "not counted as a failure"  # said of a run that ended through no fault of its role, on the record and on the issue
# Said once when a process starts the roles another way than the one before it did, by the warning that stays on the page meanwhile.
CHANGED_WAY = {
    "start_way_now_cli": "this time the factory was started without `--start-with app`, and last time with it: Kiro Crew may ask you before each role starts. "
    "To go back, stop it and start it with `--start-with app` at the end",
    "start_way_now_app": "this time the factory was started with `--start-with app`, and last time without it: nobody is asked before a role starts or uses a tool. "
    "To go back, stop it and start it without `--start-with app`",
}
# The warning that stays on the page while the roles are started with the kirocrew command: the reasoning effort of the settings
# and of the kit's defaults reaches a role only through the app's backend (`--start-with app`).
EFFORTS_NOT_PASSED = "role_efforts_not_passed"
START_GRACE = 90  # seconds after a start whose fate is not known before the board's silence counts as "it never started"; more than a start may take
CHECKS_PATIENCE = 4  # stage timeouts that checks which did start may take
PROTECTION_EVERY = 86400
BEAT_EVERY = 30  # seconds inside one tick after which it says again that it lives; the page takes 180 silent ones for the end
PLAN_EXCERPT = 6000
LIVE = ("starting", "running")
TOOLS = ("kirocrew", "gh", "git")  # the programs it calls
Tracked = machine.Tracked  # a request or a QA run: what the steps that follow a stage run take
# The QA stages whose role has no pen: the factory puts their answer under `record/qa/<id>/`, the others write their report themselves.
QA_KEPT = runner.QA_KEPT
QA_DAY = 86400  # a pull request opened for review longer ago starts no QA run: what piled up while the factory stood still does not run at once
QA_TAG_CANDIDATES = 50  # the newest tags, by name, among which the base of a tag's QA run is looked for
GITHUB_COMMENT_LIMIT = 65536  # characters of one comment; a QA report that is longer is cut, the longest part first
PAGE_REPORT_LIMIT = MAX_BYTES  # bytes of `report.md`, what the page can read at once (`texts.MAX_BYTES`): a longer one is cut the same way
QA_REPORT_ATTEMPTS = 3  # times the report of a tag's run is sent to its commit when GitHub answers with an error; then it is given up
NEVER_LIMIT = 2048  # characters of the recipe's `## Never` section a QA task carries
QA_SAID_KEPT = 200  # the newest openings said to start no QA run: each is said once, however often its pull request is touched after
RECIPE_HEADINGS = ("## Start", "## Flows", "## Release", "## Never")  # the fixed form of the recipe; one without a heading counts as none
NO_RECIPE = "the default branch has no .factory/qa.md"  # the word of `target.json` when there is no recipe
MATERIALS_FAILED = "the folder for the role could not be made"  # a QA stage run that failed before its role, as the design names it

# What a person can do before pressing resume, by the reason the factory stopped.
BEFORE_RESUMING = {
    "ci_red_repeatedly": "Read the checks of the pull request. You can add a commit to its branch before you resume.",
    "review_not_ready_twice": "Read the review's findings. When the plan is the problem, cancel and write a new request.",
    "plan_not_ready_twice": "Read the findings on the plan, then make the issue's text clearer.",
    "plan_has_no_units": "Read plan.md: the plan found nothing for the factory to build. When that is right, cancel. To have it planned again, "
    "change the issue's text first, or resume as it is.",
    "verify_failed_repeatedly": "Read the verification report.",
    "run_failed_repeatedly": "Check on the factory's status page that Kiro Crew runs and that the kit is installed.",
    "awaiting_tool_approval": "A role was not given permission to start. This is not the approval of the plan. The factory asked again as often as `start_retries` in its settings allows. "
    "Keep the Kiro Crew dashboard open and resume. The new question appears on the request's page (the app's Factory view), where you can allow it. To refuse, or if there is no button there, answer under Approvals.",
    "unattended_not_possible": "This machine asks a person before a role uses a tool, so the factory cannot run alone on it.",
    "cost_ceiling": "Raise the cost ceiling in the factory's settings: the request goes on by itself in the next round, without a resume. Or cancel.",
    "merge_failed_repeatedly": "Look at the pull request.",
    "branch_behind_repeatedly": "The default branch moved on each time before this pull request could go in. Wait until the other merges are done.",
    "pr_closed_by_person": "Somebody closed the pull request, so the factory left it. When you resume, it goes on with the same work and opens a new one.",
    "model_unavailable": "Run Kiro Crew with the Claude harness, or write the full name of a model your Kiro Crew offers for this role under `role_models` in the factory's settings.",
}
# The same for a QA run, whose cost ceiling is its own setting.
BEFORE_RESUMING_QA = {
    **BEFORE_RESUMING,
    "cost_ceiling": "Raise `qa_cost_ceiling_usd` in the factory's settings: the run goes on by itself in the next round, without a resume. Or cancel it.",
}
# What stopped a QA run, in plain words, for the comment on its pull request: one for every reason a QA run can stop with.
QA_STOPPED = {
    "run_failed_repeatedly": "a role failed again and again",
    "awaiting_tool_approval": "a role was not allowed to start",
    "unattended_not_possible": "this machine asks a person before a role uses a tool, so the roles cannot run alone on it",
    "cost_ceiling": "this QA run reached its cost ceiling",
    "model_unavailable": "Kiro Crew does not take the model a role was to run with",
}


class Later(Exception):
    """This step has to wait for the next tick; nothing changed."""


class KeptBudget(WriteBudget):
    """A `WriteBudget` whose times are written down before each write is sent, so a process that comes after this one never has
    less to count than there was. `keep` raises when it cannot: that write is not counted and not sent."""

    def __init__(self, per_hour: int, keep: Callable[[list[float]], None]):
        super().__init__(per_hour)
        self._keep = keep

    def take(self, now: float) -> bool:
        if self.used(now) < self.per_hour:
            self._keep([*self.times(now), now])
        return super().take(now)


class Resident:
    def __init__(
        self,
        store: Store,
        hub: Callable[[Settings], GitHubApi | None],
        cost_of: CostOf,
        launcher: Launcher,
        trees: Callable[[Settings, Callable[[], None]], Worktrees],
        root: Path,
        clock: Callable[[], float] = time.time,
        redact: Redactor | None = None,
        token_source: str = "env",
        version: str = "",
        log: Callable[[str], None] = lambda line: None,
        launched_by: str = "hand",
    ):
        self.store = store
        self.launched_by = launched_by  # who started this process: a person, or a login service that starts it again
        self._hub = hub
        self.cost_of = cost_of
        self.launcher = launcher
        self.root = root.resolve()
        self.clock = clock
        self.redact = redact or redactor(self.root, store.load().settings.repo)
        self.token_source = token_source
        self.version = version
        self._trees = trees
        self._log = log
        self.state: FactoryState = store.load()
        self.github: GitHubApi | None = None
        self._budget: KeptBudget | None = None
        self.now = clock()
        self._board = runner.Board(False, False)
        self._waits_for_gateway = False  # whether the log was told that no role starts while the board cannot be read
        self._mode = ""
        before, now = self.state.status.start_with, launcher.start_with
        self._as_before = before == now  # else what the status says of running alone is about the other way, or about one nobody knows
        self._new_way = set() if before in (None, now) else {f"start_way_now_{now}"}  # for as long as this process lives
        for code in self._new_way:
            self._say(CHANGED_WAY[code])
        # Said in every tick for as long as this process lives: a start the other way, and a way that passes no reasoning effort on.
        self._always = self._new_way | (set() if launcher.takes_effort else {EFFORTS_NOT_PASSED})
        self._warnings: set[str] = set(self._always)
        self._notes: dict[str, set[str]] = {}
        self._known: dict[tuple[str, str], float] = {}  # when a run was last seen on a board, for as long as we live
        self._alone: bool | None = None  # whether the run that started last, or was seen waiting for its start, did without a person
        self._let_start: set[tuple[str, str]] = set()  # the runs a person let start that were seen waiting for a free place after it
        self._pushed: set[tuple[str, str]] = set()  # (request id, unit id) whose head the factory pushed in this tick
        self._collected: set[tuple[str, str | None]] = set()  # (request id, unit id) with a run that ended in this tick
        self._said_waits: set[tuple[str, str]] = set()  # the runs whose wait for a person passed the settings' limit and cannot be taken back
        self._asked_for: set[tuple[str, str]] = set()  # the runs whose start was asked for in this tick
        self._began = self._said_alive = self.now
        # The runs an earlier process left, for as long as this one has not seen them live or started them itself. One that turns out to
        # have ended without a result did so while no factory looked. It is what this process saw for itself, so no role can bring it
        # about by what it writes.
        self._inherited = {(one.id, run.id) for one in (*self.state.requests, *self.state.qa_runs) for run in one.runs if run.status in LIVE}
        self._behind = False  # whether the machine's clock is behind the times on record
        self._protection: tuple[float, bool | None] | None = None
        self._goes_into: str | None = None  # the default branch as GitHub named it last
        self._one_base = False  # whether that is, in this tick, the branch the settings name
        self._busy_wait = "kiro_crew_busy"  # why a start was refused in this tick, as the QA page names it: Kiro Crew itself, or the app's backend (`Busy.wait`)
        self._waited: dict[tuple[str, str], QaWait] = {}  # the wait a stage started in this tick had before, given back when the start is refused for the same reason
        self._said_base: tuple[str, str] | None = None  # the two names the log has
        self._two_bases_at = self.now  # when the two were last seen to differ; before this process nobody knows. Until then nothing could go on
        self._merged = False  # whether a merge went in in this tick, or may have
        self._heard: set[str] = set()  # the requests whose issue was looked at in this tick and has no stop label that counts
        self._asked = False  # whether what a person asked for on the page was read in this tick
        self._undone: set[str | None] = set()  # the requests for which something was read there and could not be done
        self._unread: dict[tuple[str, str], float] = {}  # since when GitHub does not say how the checks of a unit's head stand
        # What GitHub said in this tick of a pull request (`_pr`) and of a head's checks (`_checks_of`): read once, for every step
        # that looks at it. A write to the pull request, or a push to its branch, forgets what was read of it.
        self._read: dict[tuple[str, int | str], PullRequestRef | CheckResult] = {}
        self._trees_now: Worktrees | None = None  # the worktrees of this tick: they fetch the default branch once for all of it
        self._late: set[str] = set()  # the warnings of the tidying after the last tick, for the status of the next one

    # --- the tick ---------------------------------------------------------------------------------------------------

    def tick(self) -> None:
        self.state = self.store.load()
        # The time of what is recorded never goes back, also when the machine's clock does: a run that starts now has to
        # count for the state its request entered before. Only of open requests: with them cancelled, a new process goes by the
        # clock again. `last_tick` is the clock as it is, which the page compares with its own.
        self.now = max(self._time(), *(max(one.updated_at, one.state_since) for one in (*self._open(), *self._open_qa())), 0.0)
        self._said_alive = self.clock()
        behind = self.now - self._said_alive
        if behind >= START_GRACE and not self._behind:
            self._say(
                f"the machine's clock went back: for {behind:.0f} seconds no time-out passes, and a label set in them may not count. "
                "When that is too long: cancel the open requests on the factory's page, start this process again, and ask for them anew"
            )
        self._behind = behind >= START_GRACE
        # A request may stand still for as long. The page's words for this code send a person to the log, which has the reason.
        self._warnings = self._always | self._late | ({"request_step_failed"} if self._behind else set())
        self._busy_wait = "kiro_crew_busy"
        self._waited = {}
        self._late = set()
        self._notes = {}
        self._heard = set()
        self._asked_for = set()
        self._pushed = set()
        self._collected = set()
        self._read = {}
        for request in self.state.requests:
            if _of_before(request) and not self._guard(request.id, lambda: self._take_over(request)):
                self._say(f"{request.id}: nothing is done for it until it is taken over from the earlier version. If this stays, take away "
                          f"the folder {self.root / _in_record(request)}: nothing in it is needed, and its permissions may be in the way")
        self._connect()
        self._inbox()
        self._connect()  # the settings may have changed
        self._trees_now = None  # and with them the repository the worktrees are of
        self._each(self._hear)  # before the board is read: a run whose id is known now is on it
        self._each_qa(self._hear)
        self._board = self.launcher.board()
        self._mode = self.launcher.approval_mode()
        if not self._board.reachable:
            self._warnings.add("gateway_unreachable")
        else:
            self._waits_for_gateway = False  # the next time it cannot be read is said again
        self._one_base = self._merged = False
        if self.github is not None:
            self._guard("the default branch", self._compare_bases)
            self._guard("the trigger label", self._triggers)
            self._qa_triggers()  # each of its three sources in a guard of its own
            self._each(self._listen)
            self._each(self._see_closed)
            self._each_qa(self._see_closed_qa)
        self._each(self._collect)
        self._each_qa(self._collect)
        self._each(self._go_on_for_cost)
        self._each_qa(self._go_on_for_cost)
        self._each(self._advance)
        self._each_qa(self._advance_qa)
        for request in sorted(self._open(), key=lambda one: (one.state != "building", one.created_at)):
            self._guard(request.id, lambda: self._start(self._request(request.id)))
        for run in sorted(self._open_qa(), key=lambda one: one.created_at):  # after every request, oldest first
            self._guard(run.id, lambda: self._start(self._request(run.id)))
        self._guard("the runs that were started", self._see_waits)
        if self.github is not None:
            self._guard("the labels", self._labels)
            self._each(self._mirror)
            self._each_qa(self._mirror_qa)
        self._status(alive=True)

    def tidy(self) -> None:
        """The housekeeping after a tick: the worktrees of merged units and of finished requests are taken away. `run` calls it
        once the tick is over and its status written, in the time the process would otherwise sleep, so that deleting a folder of
        a hundred megabytes holds up no decision and no status. What goes wrong in it is said in the status of the next tick."""
        before = frozenset(self._warnings)
        self._guard("the finished worktrees", self._tidy)
        self._late |= self._warnings - before

    def _connect(self) -> None:
        """GitHub as the settings name it. Its count of writes goes on from the one on record: a new process is no new hour."""
        self.github = self._hub(self.settings) if self.settings.repo else None
        if self.github is not None and self.github.budget is not self._budget:
            self._budget = KeptBudget(self.github.budget.per_hour, self._keep_writes)
            self._budget.restore(self.state.cursor.get("writes", []), self.clock())
            self.github.budget = self._budget

    def _compare_bases(self) -> None:
        """The roles build on and read the change against the branch the settings name; a pull request goes into the one GitHub
        names. While these are two, commits nobody looked at would go in with a merge: then no role starts, no pull request is
        opened and none is merged. The same while GitHub does not say."""
        ours, self._goes_into = self.settings.default_branch, self.github.default_branch()
        self._one_base = ours == self._goes_into
        if not self._one_base:
            self._two_bases_at = self.now
            self._warnings.add("default_branch_mismatch")
            if self._said_base != (ours, self._goes_into):
                self._say(f"nothing is started or merged: {self._two_bases()}")
        self._said_base = (ours, self._goes_into)

    def _two_bases(self) -> str:
        ours, theirs = self.settings.default_branch, self._goes_into
        return f"the factory's settings name the default branch `{ours}`, and on GitHub it is `{theirs}`. Correct the default branch in the factory's settings"

    def _keep_writes(self, times: list[float]) -> None:
        try:
            self._save(cursor={"writes": times})
        except StaleState:
            raise
        except Exception as error:  # noqa: BLE001 - whatever it is, the write was surely not made and waits like any other
            self._warnings.add("request_step_failed")
            self._say(f"a write to GitHub could not be counted, so it is not made: {type(error).__name__}: {error}")
            raise WriteDeferred("not counted") from error

    def beat(self) -> None:
        """Say in the middle of a long tick (a clone, a slow GitHub) that the process lives. Every step calls it first, and
        git's waits do. It is safe between any two saves: it changes the status and nothing else. How this process starts the
        roles is said with it, or a long first tick would show how the last one did."""
        now = self.clock()
        if abs(now - self._said_alive) >= BEAT_EVERY:
            self._said_alive = now
            last = self.state.status
            warnings = tuple(sorted({one for one in last.warnings if one not in CHANGED_WAY and one != EFFORTS_NOT_PASSED} | self._always))
            alone = last.unattended_possible if self._as_before or runner.asks_before_tools(last.approval_mode) else self._alone
            self._save(status=dataclasses.replace(
                last, alive=True, pid=os.getpid(), last_tick=now, start_with=self.launcher.start_with, launched_by=self.launched_by, unattended_possible=alone,
                warnings=warnings,
            ))

    def goodbye(self) -> None:
        """The last word of a process that ends in order."""
        self.state = self.store.load()
        self._status(alive=False)

    def _time(self) -> float:
        """The clock now, in the middle of a tick, and never before the tick began."""
        return max(self.clock(), self.now)

    @property
    def settings(self) -> Settings:
        return self.state.settings

    def _open(self) -> list[Request]:
        return [request for request in self.state.requests if request.state not in TERMINAL_REQUEST_STATES]

    def _request(self, request_id: str) -> Any:
        """The request, or the QA run, with this id as the state has it now."""
        return next(one for one in (*self.state.requests, *self.state.qa_runs) if one.id == request_id)

    def _open_qa(self) -> list[QaRun]:
        return [run for run in self.state.qa_runs if run.state not in TERMINAL_QA_STATES]

    def _each(self, step: Callable[[Request], None]) -> None:
        """One step for every request, each by itself: a request that cannot be moved never keeps the others from it. None for one
        that is not taken over yet: what stands in its folder may be anybody's."""
        for request in self.state.requests:
            if not _of_before(request):
                self._guard(request.id, lambda: step(self._request(request.id)))

    def _each_qa(self, step: Callable[[QaRun], None]) -> None:
        """One step for every QA run, each by itself, as `_each` does for the requests."""
        for run in self.state.qa_runs:
            self._guard(run.id, lambda: step(self._request(run.id)))

    def _guard(self, what: str, step: Callable[[], None]) -> bool:
        """Do one step and keep what goes wrong in it from the others. Whether it was done."""
        self.beat()
        try:
            step()
            return True
        except Later:
            pass
        except WriteDeferred:
            self._warnings.add("github_writes_waiting")
        except GitHubError as error:
            self._warnings.add("github_unreachable")
            self._say(f"{what}: GitHub did not do it: {error}")
        except StaleState:
            raise  # another writer: this tick is over
        except Exception as error:  # noqa: BLE001 - said on the status page and in the log, and tried again next tick
            self._warnings.add("request_step_failed")
            self._say(f"{what}: {type(error).__name__}: {error}")
        return False

    def _say(self, line: str) -> None:
        self._log(self.redact.line(line))

    def _git(self) -> Worktrees:
        """The worktrees of this tick. What they fetch of the default branch holds for the rest of it (`Worktrees.new_round`): the
        units of one tick build on one head, and a merge in the tick asks for it anew (`_merge`)."""
        if self._trees_now is None:
            self._trees_now = self._trees(self.settings, self.beat)
            self._trees_now.new_round()
        return self._trees_now

    # --- the record -------------------------------------------------------------------------------------------------

    def _save(self, request: Tracked | None = None, cursor: dict | None = None, **changes) -> None:
        """The state with one request, or one QA run, put in its place (or added), saved whole."""
        cursor = {**self.state.cursor, **(cursor or {})}
        if isinstance(request, QaRun):
            if any(one.id == request.id for one in self.state.qa_runs):
                changes["qa_runs"] = tuple(request if one.id == request.id else one for one in self.state.qa_runs)
            else:
                changes["qa_runs"] = (*self.state.qa_runs, request)
        elif request is not None:
            before = next((one for one in self.state.requests if one.id == request.id), None)
            if before is None:
                changes["requests"] = (*self.state.requests, request)
            else:
                changes["requests"] = tuple(request if one.id == request.id else one for one in self.state.requests)
                if before.state == "awaiting_approval" and request.state not in ("awaiting_approval", "building") and request.source.kind == "issue":
                    cursor["unlabel"] = sorted({*cursor.get("unlabel", []), request.id})
        state = dataclasses.replace(self.state, revision=self.state.revision + 1, cursor=cursor, **changes)
        self.store.save(state)
        self.state = state

    def _apply(self, request: Tracked, kind: str, who: str, unit_id: str | None = None, **data) -> Any:
        event = Event(self.now, kind, who, unit_id, data)
        if isinstance(request, QaRun):
            return machine.apply_qa(request, event, self.settings)
        return machine.apply(request, event, self.settings)

    def _folder(self, request: Tracked) -> Path:
        """Where the roles leave their files: `requests/<id>`, or `qa/<id>` for a QA run. Any role that runs can change what is in it."""
        folder = self.root / ("qa" if isinstance(request, QaRun) else "requests") / request.id
        if not in_place(folder):
            raise NotInForm(f"{folder.parent.name}/{request.id} is a link, or behind one")
        return folder

    def _kept(self, request: Tracked) -> Path:
        """Where the factory keeps what it wrote itself: in the record, so no role changes it."""
        folder = self.root / _in_record(request)
        if not in_place(folder):
            raise NotInForm(f"{_in_record(request)} is a link, or behind one")
        return folder

    def _left_in(self, request: Tracked, stage: str) -> Path:
        """Where the outputs of a stage are. A report with a verdict is the role's answer, and the factory writes it down; of the QA stages
        only those whose role has no pen (`QA_KEPT`): the others write their report themselves, where the next phase reads it."""
        if STAGES[stage]["qa"]:
            return self._kept(request) if stage in QA_KEPT else self._folder(request)
        return self._kept(request) if stage in runner.VERDICTS else self._folder(request)

    def _take_over(self, request: Request) -> None:
        """Once, for a request of an earlier version, which kept the factory's own files where the roles write. A text whose hash is
        on record is copied when it still is that text. No other file from there is read: a report is missing now, so its stage is
        done again, and findings are gone. Nor is one that stood in the new place before: roles could write there too until then."""
        old, kept = self.root / "requests" / request.id, self._kept(request)
        self._clear(kept)
        if request.state == "done":
            self._write(kept / "mirror.json", json.dumps({"report": "sending"}) + "\n")  # nobody knows whether it was sent: not twice
        try:
            text = runner.handed(old / "input/input.md")
        except NotInForm:
            text = b""
        if _is_the_text(text, request.input):
            self._write(kept / "input/input.md", text)
        self._write(kept / "input/source.json", _source_to_read(request))
        for name, content in (self._approved(request, old) or {}).items():
            self._write(kept / "frozen" / name, content)
        for unit in request.units:
            if unit.pr is not None and "reviewing" in (unit.state, unit.resume_to):  # it got there by green checks of this head
                self._write(kept / f"units/{unit.spec.id}/ci.txt", runner.as_data(f"Checks of {unit.pr.head}: green.\n"))
        frozen = request.frozen and dataclasses.replace(request.frozen, body_path=f"{_in_record(request)}/frozen/input.md")
        taken = dataclasses.replace(request.input, body_path=f"{_in_record(request)}/input/input.md")
        self._save(dataclasses.replace(request, input=taken, frozen=frozen))

    def _write(self, path: Path, content: str | bytes) -> None:
        """A file in one of a request's folders, whole or not at all. A link in its own place is replaced; one on the way to it is
        not followed."""
        with _opened(self.root, path.parent) as at:
            part = f".ahk-{secrets.token_hex(8)}.tmp"
            try:
                with open(part, "xb", opener=lambda name, flags: os.open(name, flags, 0o600, dir_fd=at)) as out:
                    out.write(content.encode() if isinstance(content, str) else content)
                os.replace(part, path.name, src_dir_fd=at, dst_dir_fd=at)
            except BaseException:
                with contextlib.suppress(OSError):
                    os.unlink(part, dir_fd=at)
                raise

    def _clear(self, path: Path) -> None:
        """Take a file or a folder in one of a request's folders away, whatever stands there. The folder it was in is there then."""
        with _opened(self.root, path.parent) as at, contextlib.suppress(FileNotFoundError):
            if stat.S_ISDIR(os.stat(path.name, dir_fd=at, follow_symlinks=False).st_mode):
                shutil.rmtree(path.name, dir_fd=at)
            else:
                os.unlink(path.name, dir_fd=at)

    # --- the person's actions ---------------------------------------------------------------------------------------

    def _inbox(self) -> None:
        self._asked, self._undone = False, set()
        try:
            actions = self.store.inbox()
        except Exception as error:  # noqa: BLE001 - an action that cannot be read may come before the others: none is taken now
            self._warnings.add("inbox_unreadable")
            self._say(f"the inbox: {type(error).__name__}: {error}")
            return
        self._asked = True
        for action in actions:
            if not self._guard(f"action {action.id}", lambda: self._take(action)):
                self._undone.add(action.request_id)

    def _take(self, action: Action) -> None:
        """Do what the person asked, once, and answer what came of it.

        The event an action makes carries the action's id and is saved with the request. A process that died after that
        save finds the action in the inbox again: it is not done a second time, and its answer is the true one. Settings
        make no event; setting the same values again changes nothing.
        """
        def taken(of: Tracked | None) -> Outcome:
            of_qa = isinstance(of, QaRun)
            return Outcome(action.id, self.now, True, None if of_qa or of is None else of.id, "taken", qa_run_id=of.id if of_qa else None)

        def done(request: Tracked | None = None, **changes) -> None:
            self._save(request, **changes)
            self.store.settle(taken(request))

        def refuse(code: str) -> None:
            self.store.settle(Outcome(action.id, self.now, False, action.request_id, code, qa_run_id=action.qa_run_id))

        for known in (*self.state.requests, *self.state.qa_runs):
            for event in known.events:
                if event.data.get("action") == action.id:
                    if event.kind == "input_changed":
                        return refuse("not_the_text_that_was_planned")
                    return self.store.settle(taken(known))
        if action.kind == "settings":
            settings = self._changed_settings(action.data)
            return refuse("not_valid") if settings is None else done(settings=settings)
        if action.kind == "create":
            repo = self.settings.repo
            if not repo or action.data.get("repo", repo) != repo:
                return refuse("other_repo")
            title, body = " ".join(action.data["title"].split()), action.data["body"]  # one line: an empty one would end it in input.md
            source = Source("page", repo, None, "", "page", None)
            try:
                made = self._new_request(f"page:{action.id}", source, title, body, input_hash(title, body), "page", {"action": action.id})
            except (Malformed, UnicodeEncodeError):  # half a surrogate pair, a title that is too long: it would be no better next tick
                return refuse("not_valid")
            return done(made)
        if action.kind == "qa_create":
            return self._qa_create(action, done, refuse)
        if action.kind in ("qa_cancel", "qa_resume"):
            run = next((one for one in self.state.qa_runs if one.id == action.qa_run_id), None)
            if run is None:
                return refuse("unknown_qa_run")
            if run.state in TERMINAL_QA_STATES:
                return refuse("terminal")
            if action.kind == "qa_cancel":
                cancelled = self._cancel_qa(self._apply(run, "qa_cancelled", "person:page", action=action.id))
                return self.store.settle(taken(cancelled))
            if run.state != "needs_attention":
                return refuse("not_needs_attention")
            return done(self._apply(run, "resumed", "person:page", action=action.id))
        request = next((one for one in self.state.requests if one.id == action.request_id), None)
        if request is None:
            return refuse("unknown_request")
        if request.state in TERMINAL_REQUEST_STATES:
            return refuse("terminal")
        if action.kind == "cancel":
            return done(self._apply(request, "cancelled", "person:page", action=action.id))
        if _of_before(request):
            raise Later  # it could not be taken over: the press waits with it
        if action.kind == "resume":
            if request.state != "needs_attention":
                return refuse("not_needs_attention")
            return done(self._apply(request, "resumed", "person:page", action=action.id))
        if request.state != "awaiting_approval":
            return refuse("not_awaiting_approval")
        # The page says which plan the person was looking at. That one is approved or none is, so the page's clock need not fit ours.
        approved = self._approve(request, action.by, "page", max(action.at, request.state_since), None, str(action.data.get("plan_hash") or ""), action=action.id)
        if approved is None:
            return refuse("not_the_text_that_was_planned")
        if approved is request:
            # The page showed the plan on record, so it is the files that changed: approving it once more would be refused too.
            return refuse("plan_files_changed" if action.data.get("plan_hash") == request.plan_hash else "plan_changed")
        return done(approved)

    def _changed_settings(self, data: dict) -> Settings | None:
        """The settings with the fields of an action in them, or None. The repository is not one a page can change."""
        whole = to_json(self.settings)
        if "repo" in data and data["repo"] != self.settings.repo:
            return None
        labels = data.get("labels")
        try:
            settings = from_json(Settings, {**whole, **data, "labels": {**whole["labels"], **labels} if isinstance(labels, dict) else whole["labels"]})
        except (Malformed, TypeError):
            return None
        # The factory sets the state labels itself. One that is also the approve label would approve every plan, and one that
        # is also the trigger would start requests: a person's three labels are never among them. GitHub ignores case.
        names = [
            settings.labels.trigger, settings.labels.approve, settings.labels.stop, settings.labels.qa_trigger,
            *(settings.labels.of_state(state) for state in REQUEST_STATES), *(settings.labels.of_qa(word) for word in QA_LABEL_WORDS),
        ]
        return settings if len({name.casefold() for name in names}) == len(names) else None

    # --- what GitHub says -------------------------------------------------------------------------------------------

    def _triggers(self) -> None:
        """A request for every new trigger label. Events carry whole seconds, so the last second stays in view and what was
        seen of it is remembered. An issue that cannot be read now is tried again and keeps no other issue waiting."""
        since = float(self.state.cursor.get("trigger_since", 0.0))
        seen = dict(self.state.cursor.get("trigger_seen", {}))  # event id, as text -> its time
        unread = False
        for event in self.github.trigger_events(since):
            if str(event.event_id) in seen:
                continue
            made = None
            busy = any(one.source.issue_number == event.issue for one in self._open())
            known = any(one.source.trigger_event_id == event.event_id for one in self.state.requests)  # back on a repository of before
            if known or busy or not event.authorized:
                why = "it made a request before" if known else "a request is open" if busy else "set without write permission"
                self._say(f"issue {event.issue}: the trigger label (event {event.event_id}) starts nothing: {why}")
            else:
                try:
                    read = self.github.issue_input(event.issue)
                    source = Source("issue", self.settings.repo, event.issue, read.url, event.actor, event.event_id)
                    origin = f"issue:{self.settings.repo}:{event.issue}:{event.event_id}"
                    data = {"issue": event.issue, "event_id": event.event_id, "at": event.at}
                    made = self._new_request(origin, source, read.title, read.body, read.hash, event.actor, data)
                except StaleState:
                    raise
                except Exception as error:  # noqa: BLE001 - said, and tried again next tick
                    unread = True
                    self._warnings.add("github_unreachable" if isinstance(error, GitHubError) else "request_step_failed")
                    self._say(f"issue {event.issue}: it could not be taken: {type(error).__name__}: {error}")
                    continue
            if not unread:
                since = max(since, event.at - 1)
            seen = {known: at for known, at in {**seen, str(event.event_id): event.at}.items() if at > since}
            self._save(made, cursor={"trigger_since": since, "trigger_seen": seen})

    def _new_request(self, origin: str, source: Source, title: str, body: str, text_hash: str, by: str, data: dict) -> Request:
        """A `received` request with its input on disk. Its id comes from what caused it, so the same cause makes it once."""
        request_id = f"req-{hashlib.sha256(origin.encode()).hexdigest()[:12]}"
        request = Request(
            id=request_id, source=source, title=" ".join(title.split()), state="received", created_at=self.now, updated_at=self.now,
            folder=f"requests/{request_id}", input=None, plan_units=(), plan_hash=None, approval=None, frozen=None, edited_after_approval=False,
            units=(), runs=(), events=(Event(self.now, "created", f"person:{by}", None, data),), attention=None, plan_not_ready_count=0,
            stage_failures=0, resume_to=None, state_since=self.now,
        )
        self._clear(self._kept(request))  # nothing in there can be of a request that is only made now
        return dataclasses.replace(request, input=self._snapshot(request, title, body, text_hash, "input"))

    def _snapshot(self, request: Request, title: str, body: str, text_hash: str, into: str) -> FrozenInput:
        """The title and body as a file marked as data: `input/` for the plan, `frozen/` for everything after the approval."""
        folder = self._kept(request) / into
        _private(self.root / "requests")
        self._write(folder / "input.md", f"{_INPUT_STARTS}{title}\n\n{body}\n")
        self._write(folder / "source.json", _source_to_read(request))
        return FrozenInput(request.title, f"{_in_record(request)}/{into}/input.md", text_hash, self.now)

    def _listen(self, request: Request) -> None:
        """The stop label, a changed text, and the approval label of one issue."""
        if request.source.kind != "issue" or request.state in TERMINAL_REQUEST_STATES:
            return
        issue = request.source.issue_number
        # Since the label that made the request, not since the tick that read it: a person may have stopped it in between.
        since = next((event.data["at"] for event in request.events if event.kind == "created" and "at" in event.data), request.created_at)
        stop, ignored = self._first_authorized(self.github.stop_event, issue, math.floor(since) - 1)
        if stop is not None:
            self._save(self._apply(request, "cancelled", f"person:{stop.actor}", event_id=stop.event_id))
            return
        self._heard.add(request.id)
        if ignored:
            self._note(request, "stop_without_permission")
        # The label before the text: a text that changes between the two reads is then seen as changed, not approved.
        waiting, event, ignored = request.state == "awaiting_approval", None, False
        if waiting:
            event, ignored = self._first_authorized(self.github.approval_event, issue, request.state_since)
        read = self.github.issue_input(issue)
        if self._follow_the_text(request, read) or not waiting:
            return
        if event is None:
            # The approve label may be there and not count: the status comment says why, so nobody waits for nothing.
            removed_at = self._ledger(request).get("approve_removed_at") or 0.0
            if ignored:
                self._note(request, "approval_without_permission")
            elif self.github.approval_event(issue, removed_at) is not None:
                self._note(request, "approval_too_early")
            return
        approved = self._approve(request, event.actor, "label", event.at, event.event_id, request.plan_hash, read)
        if approved is not None and approved is not request:
            self._save(approved)

    def _see_closed(self, request: Request) -> None:
        """A person closed the pull request of a unit in work: that is a no, and the factory stops there. The first such unit, in id
        order, stops the request; with the request stopped, no other unit's pull request is looked at."""
        if request.state != "building":
            return
        for unit in machine.units_in_flight(request):
            if unit.pr is not None and self._closed(request, self._pr(unit.pr.number)):
                self._save(self._stop_at_closed(request, unit, unit.pr.number))
                return

    @staticmethod
    def _closed(request: Request, found: PullRequestRef | None) -> bool:
        """Whether this pull request is closed and no person pressed `resume` since the factory stopped at it. That answers one
        closing: when it was opened again and the factory took it up again (`pr_ready`), the next closing is a new no."""
        if found is None or not found.closed:
            return False
        stopped = answered = False
        for one in request.events:
            if one.kind == "resumed":
                answered = stopped
            elif one.kind in ("pr_closed_by_person", "pr_ready") and one.data.get("number") == found.number:
                stopped, answered = one.kind == "pr_closed_by_person", False
        return not answered

    def _stop_at_closed(self, request: Request, unit: Unit, number: int) -> Request:
        return self._apply(request, "pr_closed_by_person", "github", unit.spec.id, number=number, detail=f"pull request {number} was closed without a merge")

    @staticmethod
    def _first_authorized(events: Callable, issue: int, since: float) -> tuple[LabelEvent | None, bool]:
        """The first event by someone who may set the label, and whether one by someone who may not came before it."""
        event, ignored = events(issue, since), False
        while event is not None and not event.authorized:
            event, ignored = events(issue, math.floor(event.at) + 1), True
        return event, ignored

    def _note(self, request: Request, what: str) -> None:
        """Something for this tick's status comment."""
        self._notes.setdefault(request.id, set()).add(what)

    def _follow_the_text(self, request: Request, read: IssueInput, **data) -> bool:
        """Compare the issue's text with the one the request works from. True when the request changed."""
        if request.approval is not None:
            if read.hash == request.frozen.hash or request.edited_after_approval:
                return False
            self._save(self._apply(request, "input_changed", "github", hash=read.hash, **data))
            return True
        if request.input is not None and request.input.hash == read.hash:
            if not self._holds_the_text(request):  # a process died between the file and the record
                self._say(f"{request.id}: input.md was not the text on record; it is written again")
                self._snapshot(request, read.title, read.body, read.hash, "input")
            return False
        # A stopped request stays stopped and starts over from intake when it is resumed.
        changed = dataclasses.replace(self._apply(request, "input_changed", "github", hash=read.hash, **data), title=" ".join(read.title.split()))
        self._clear(self._kept(request) / "findings")  # they were about the plan of the old text
        self._save(dataclasses.replace(changed, input=self._snapshot(changed, read.title, read.body, read.hash, "input")))
        return True

    def _holds_the_text(self, request: Request) -> bool:
        try:
            return _is_the_text(runner.handed(self._kept(request) / "input/input.md"), request.input)
        except NotInForm:
            return False

    def _approve(self, request: Request, by: str, via: str, at: float, event_id: int | None, seen: str, read: IssueInput | None = None, **data) -> Request | None:
        """The approved request with its frozen copies on disk. None when the issue's text is not the one that was planned
        (the request is back in intake then); the request itself when the approval is not of the plan it holds, whose hash
        the person saw as `seen`."""
        if request.source.kind == "issue":
            if self.github is None:
                raise Later  # the issue's text is read again at the approval: without GitHub there is none
            read = read or self.github.issue_input(request.source.issue_number)
            if self._follow_the_text(request, read, **data):
                return None
        if seen != request.plan_hash:
            return request
        try:
            kept = self._kept(request)
            plan, text = self._plan(self._folder(request)), runner.handed(kept / "input/input.md")
        except NotInForm:
            plan, text = None, b""
        if plan is None or plan_hash(plan) != request.plan_hash or not _is_the_text(text, request.input):
            self._note(request, "plan_files_changed")
            return request
        for name, content in {**plan, "input.md": text}.items():
            self._write(kept / "frozen" / name, content)  # the bytes that were just hashed, not the files once more
        frozen = dataclasses.replace(request.input, body_path=f"{_in_record(request)}/frozen/input.md", taken_at=self.now)
        approval = {"by": by, "via": via, "at": at, "event_id": event_id, "input_hash": request.input.hash, "plan_hash": seen}
        who = f"person:{by}" if via == "label" else "person:page"
        try:
            return self._apply(request, "approved", who, approval=approval, frozen=to_json(frozen), **data)
        except machine.IllegalTransition as error:
            self._say(f"{request.id}: an approval was not taken: {error}")
            return request

    @staticmethod
    def _plan(folder: Path) -> dict[str, bytes]:
        """The plan's files as they are. `NotInForm` when one is not there."""
        return {name: runner.handed(folder / name) for name in PLAN_FILES}

    def _approved(self, request: Request, folder: Path) -> dict[str, bytes] | None:
        """The approved plan and text as they are in `folder`. None unless they are the ones on record."""
        try:
            files = {**self._plan(folder / "frozen"), "input.md": runner.handed(folder / "frozen/input.md")}
        except NotInForm:
            return None
        same = request.approval is not None and plan_hash(files) == request.approval.plan_hash
        return files if same and _is_the_text(files["input.md"], request.frozen) else None

    # --- the runs ---------------------------------------------------------------------------------------------------

    def _label(self, request: Tracked, run: StageRun) -> str:
        return runner.label(request.id, run.unit_id, run.stage, run.attempt)

    def _look(self, request: Tracked, run: StageRun) -> runner.Look:
        run_id = run.ref.id if run.ref is not None else self._board.find(self._label(request, run))
        if run_id is None:
            look = runner.Look(runner.GONE if self._board.complete else runner.UNKNOWN)
        else:
            look = self._board.of(run_id)
        if look.state != runner.UNKNOWN:
            self._known[(request.id, run.id)] = self.now
        # Only Kiro Crew's own word: right after its restart the folder of a run it lost may still name a process that lives.
        if look.state in (runner.WAITING, runner.QUEUED, runner.RUNNING) and run_id in self._board.listed:
            self._inherited.discard((request.id, run.id))
        return look

    def _unknown_for(self, request: Tracked, run: StageRun) -> float:
        """Seconds since anything was known of a run, counted from this process's own first tick at the earliest."""
        return self.now - max(self._known.get((request.id, run.id), 0.0), self._began, run.started_at)

    @staticmethod
    def _since(request: Tracked, unit_id: str | None) -> float:
        return request.state_since if unit_id is None else request.unit(unit_id).state_since  # a run with a unit is a request's

    def _counts(self, request: Tracked, run: StageRun) -> bool:
        """Whether the run works on the step the request is at: its answer moves the request, its failure counts."""
        return (run.stage, run.unit_id) in machine.stages_of(request) and run.started_at >= self._since(request, run.unit_id)

    def _hear(self, request: Tracked) -> None:
        """The word on starts that were left open in an earlier tick. Without one, the board is asked by the run's label."""
        for run in request.runs:
            if run.status == "starting" and run.ref is None:
                self._begin(self._request(request.id), run, lambda: self.launcher.came_of(self._label(request, run)))

    def _collect(self, request: Tracked) -> None:
        for run in request.runs:  # first: what it finds decides which of the runs below are still followed
            if run.ref is None and run.status in ("failed", "lost", "timed_out"):
                if self._look(request, run).state not in (runner.GONE, runner.UNKNOWN):
                    self._came_late(self._request(request.id), run)
        for run in self._request(request.id).runs:
            if run.status in LIVE:
                self._follow(self._request(request.id), run)
        request = self._request(request.id)
        watched = [run_id for one, run_id in self.state.cursor.get("watch", []) if one == request.id]
        for run in request.runs:
            if run.id in watched:
                look = self._look(request, run)
                if look.state in runner.ALIVE:
                    # Given up, and still there: Kiro Crew is asked to end it, as long as it lives. Where nothing can ask, a person is told.
                    stoppable = self._stop(request, run)
                    if look.state == runner.WAITING:
                        self._warnings.add("runs_waiting_for_start_approval")
                    else:
                        self._warnings.add("timed_out_run_still_alive")
                        if run.ref is not None and not stoppable:
                            self._warnings.add("timed_out_run_cannot_be_stopped")
                elif not self._may_come(run):
                    self._leave(self._request(request.id), run)

    def _came_late(self, request: Request, run: StageRun) -> None:
        """The start of a run was not answered and was given up, and the run came through after all. From here it is watched like
        one that timed out. Whatever was started in its place after it, for the step the request is at, may have worked beside
        it: nobody can say whose work is there, so none of those answers is taken. That is no failure of theirs, and the
        stages are done again once all of them have ended."""
        late = self._with(request, run, ref=RunRef("subagent", self._board.find(self._label(request, run))))
        given_up, why = [run], "its answer was not used: a run that was given up came through and worked beside it"
        place = request if run.unit_id is None else request.unit(run.unit_id)
        for one in request.runs[request.runs.index(run) + 1:]:
            here = STAGES[one.stage]["state"] in (place.state, place.resume_to) and one.started_at >= place.state_since
            if here and one.status in (*LIVE, "finished"):
                note = f"{UNANSWERED}; {why}" if one.note.startswith(UNANSWERED) else why
                there = self._board.find(self._label(request, one))  # it may have come too, while nobody looked
                ref = one.ref or (RunRef("subagent", there) if there else None)
                late = self._with(late, one, ref=ref, status="failed", ended_at=one.ended_at or self.now, note=note)
                given_up.append(one)
        self._save(late, cursor={"watch": self._watching(request, *given_up)})

    def _leave(self, request: Request, run: StageRun) -> None:
        """Watch a run no more. One that was given up, whose start was not answered and which nobody ever saw, is written down as
        any such start is: else late ones could give each other up for an hour."""
        left = {"watch": [one for one in self.state.cursor["watch"] if one != [request.id, run.id]]}
        if run.ref is None and run.note.startswith(UNANSWERED) and self._counts(request, run):
            request = self._without_result(request, run.unit_id, run, f"{UNANSWERED}, and no such run is there", counted=False)
        self._save(request, cursor=left)

    def _may_come(self, run: StageRun) -> bool:
        """Whether a run that is not on the board may only not be there yet: nobody saw it, and its start is a moment ago."""
        return run.ref is None and self.now - run.started_at < START_GRACE

    def _watching(self, request: Tracked, *runs: StageRun) -> list[list[str]]:
        """The runs that are watched, with these."""
        known = self.state.cursor.get("watch", [])
        return [*known, *(one for one in ([request.id, run.id] for run in runs) if one not in known)]

    def _follow(self, request: Request, run: StageRun) -> None:
        """Where one live run stands now, written down; and when it ended, what that means for the request."""
        look = self._look(request, run)
        if run.ref is None and look.state != runner.GONE and look.state != runner.UNKNOWN:
            # Anybody can write that first line, so the id is no proof that the run has the role the factory asked for: in one save with it.
            run = dataclasses.replace(run, ref=RunRef("subagent", self._board.find(self._label(request, run))), note=FOUND)
            request = self._with(request, run)
            self._save(request)
        counts, timeout = self._counts(request, run), self._timeout(request)
        if look.state == runner.ENDED and look.ending == runner.COMPLETED:
            self._keep_answer(request, run)  # at once: the record is gone in an hour, and a stopped request may wait longer
        if look.state == runner.WAITING and run.status == "starting":
            if self.now - run.started_at >= self.settings.start_approval_wait_seconds and self._take_back(request, run, look, counts):
                return
            self._waits(request, run)
            return
        if look.state == runner.QUEUED and run.status == "starting":
            self._warnings.add("kiro_crew_busy")
            if run.note.startswith(WAITS):  # not for a person any more, and the page would still say so
                self._let_start.add((request.id, run.id))
                # The wait for a place is timed from here: how long the person took is not in it. As in `machine.run_started`,
                # a run launched for an older text or visit keeps its time, or its answer would count.
                since = self._since(request, run.unit_id)
                run = dataclasses.replace(run, note=FOUND if run.note.endswith(FOUND) else "", started_at=run.started_at if run.started_at < since else self.now)
                request = self._with(request, run)
                self._save(request)
            # Kiro Crew ends a start that no memory came free for by itself, after 1800 seconds unless it is set otherwise. That is
            # no failure, so its word is waited for a moment longer than a stage may take.
            if self.now - run.started_at >= timeout + START_GRACE:
                self._time_out(request, run, "it waited too long for a free place in Kiro Crew", counts, counted=False)
            return
        not_taken = look.ending == runner.NOT_TAKEN and run.status == "starting"  # one that was seen at work did begin, whatever is said of it
        if not_taken or (look.ending == runner.MODEL_UNAVAILABLE and request.state == "needs_attention"):
            # It never began, and nobody has to look at it: its stage is due again, or will be once a person resumes.
            note = self.redact.line(look.note) or "it never began"
            if not_taken:
                self._warnings.add("kiro_crew_busy")
            if not_taken and counts:
                self._fail(request, run, "Kiro Crew took the start and could not begin the run", note, counted=False)
            else:
                self._save(self._with(request, run, status="failed", ended_at=self.now, note=note))
            return
        if request.state == "needs_attention" and look.state not in runner.ALIVE:
            if run.note.startswith(WAITS):  # it began and ended since, or was refused: there is nothing left to allow, and the issue would still ask for it
                self._save(self._with(request, run, note=_still_found(run, WAITED)))
            return  # its answer is taken when the person resumes
        if run.ref is None and look.state == runner.GONE:
            if self.now - run.started_at < START_GRACE:
                return
            if counts and run.note.startswith(UNANSWERED):
                # Asked for, and nothing came of it. `machine.MAX_UNCOUNTED` brings starts that are never answered to an end.
                self._fail(request, run, f"{UNANSWERED}, and no such run is there", run.note, counted=False)
            elif counts and self._one_base:
                self._spawn(request, run)  # the process died before it asked for the start: nothing was tried yet
            elif counts:
                return
            else:
                self._save(self._with(request, run, status="lost", ended_at=self.now, note="it never started"))
            return
        if look.state == runner.UNKNOWN and run.status == "starting":
            if run.note.startswith(WAITS):
                self._warnings.add("runs_waiting_for_start_approval")  # it did when it was last seen, and a person has all the time there is
            elif self._unknown_for(request, run) >= timeout:
                self._time_out(request, run, "Kiro Crew does not say whether the run started", counts, counted=False)
            return
        if run.status == "starting":
            waited = run.note.startswith((WAITS, WAITED)) or (request.id, run.id) in self._let_start
            if look.ending == runner.NOT_APPROVED or (look.state == runner.GONE and waited and not self._in_form(request, run)):
                self._not_approved(request, run, look, counts)
                return
            if look.state != runner.GONE:
                self._alone = not waited
            # The stage's clock starts now; a run launched for an older text or visit keeps its time and never counts.
            request = machine.run_started(request, run.id, self.now)
            run = dataclasses.replace(next(one for one in request.runs if one.id == run.id), note="")
            request = self._with(request, run)
            self._save(request)
        if look.state in runner.ALIVE:
            if self.now - run.started_at < timeout:
                return
            if (request.id, run.id) not in self._inherited:
                self._time_out(request, run, "it did not end in time", counts)
            elif self.now - self._began >= timeout:  # until then Kiro Crew may be starting too, and its word is waited for
                self._time_out(request, run, "Kiro Crew does not say what became of it while the factory did not run", counts, counted=False)
            return
        if not counts:
            ended = {runner.COMPLETED: "finished"}.get(look.ending, "lost" if look.state == runner.GONE else "failed")
            self._save(self._with(request, run, status=ended, ended_at=self.now, note="its answer was not used: the request had moved on"))
            return
        self._collected.add((request.id, run.unit_id))
        self._ended(request, run, look)

    def _take_back(self, request: Request, run: StageRun, look: runner.Look, counts: bool) -> bool:
        """A start has waited for a person longer than the settings allow. Where Kiro Crew can be asked to take it back, it is, and the
        run ends as one nobody allowed (`run_blocked_on_approval`): the stage is started again, `start_retries` times, before a person
        has to look. Where it cannot (the roles are started with the command), the wait goes on as before, and the log says so once."""
        wait = self.settings.start_approval_wait_seconds
        if not self.launcher.stops_runs:
            if (request.id, run.id) not in self._said_waits:
                self._said_waits.add((request.id, run.id))
                self._say(f"{request.id}: {run.id} has waited more than {wait} seconds for a person to allow its start; the factory has no way to take "
                          "the start back the way the roles are started (cli), so it waits on. Allow or refuse it under Approvals")
            return False
        self._not_approved(request, run, look, counts, f"nobody allowed the start within {wait} seconds, so it was taken back", watch=True)
        self._stop(request, run)  # after the record, as in `_time_out`
        return True

    def _stop(self, request: Tracked, run: StageRun) -> bool:
        """Ask Kiro Crew to end a run the factory gave up on, where the launcher can (`Launcher.stop`). Nothing is asked for a run whose
        id is not known. Asked for in every tick the run is seen alive, which asks Kiro Crew once: the launcher keeps what it asked.
        Asked only once the record has the run as given up: the backend ends a run only when the record says so, and it may read the
        record the moment the ask is there."""
        if run.ref is None:
            return False
        try:
            return self.launcher.stop(run.ref.id, self._label(request, run))
        except (NotStarted, OSError) as error:
            self._say(f"{request.id}: {run.id} could not be asked to stop: {self.redact.line(str(error))}")
            return False

    def _waits(self, request: Request, run: StageRun) -> None:
        """A run was seen waiting for a person to let it start."""
        self._warnings.add("runs_waiting_for_start_approval")
        if not run.note.startswith(WAITS):
            self._alone = False  # from the first sight of it: a start that is refused never comes to the place that says so
            self._save(self._with(request, run, note=_still_found(run, WAITS)))

    def _with(self, request: Tracked, run: StageRun, **changes) -> Any:
        run = dataclasses.replace(run, **changes)
        return dataclasses.replace(request, runs=tuple(run if one.id == run.id else one for one in request.runs))

    def _ended(self, request: Tracked, run: StageRun, look: runner.Look) -> None:
        note = self.redact.line(look.note)
        if look.state == runner.ENDED and look.ending != runner.COMPLETED:
            if look.ending == runner.NOT_APPROVED:
                self._not_approved(request, run, look, True)
                return
            if look.ending == runner.MODEL_UNAVAILABLE:
                self._fail(request, run, f"Kiro Crew does not take the model `{run.model}` that {run.role} was to run with", note, kind="model_unavailable")
                return
            if look.ending in (runner.FAILED, runner.NOT_TAKEN) and (request.id, run.id) in self._inherited:
                self._fail(request, run, LOST, note, status="lost", counted=False)
                return
            why = {
                runner.MODEL_LIMIT: "the model's usage limit was reached; it can go on once the limit is reset or another model is set",
                runner.STOPPED: "a person stopped the run",
            }.get(look.ending, "the run ended with an error")
            self._fail(request, run, why, note)
            return
        try:
            self._check(request, run)
        except NotInForm as problem:
            if look.state == runner.GONE:
                lost = (request.id, run.id) in self._inherited
                self._fail(request, run, LOST if lost else "the run is gone and left no usable output", note, status="lost", counted=not lost)
                return
            answer = self.launcher.answer(run.ref.id) or ""
            if runner.says_model_limit(answer):
                self._fail(request, run, "the model's usage limit was reached; it can go on once the limit is reset or another model is set", note)
                return
            self._fail(request, run, str(problem), note)
            return
        except WorktreeError as error:
            if self.now - max(run.started_at, self._began) < 2 * self._timeout(request):
                raise  # git could not answer: ask again next tick
            self._fail(request, run, str(error), self.redact.line(error.note))
            return
        outputs = runner.outputs_of(run.stage, run.unit_id)
        if STAGES[run.stage]["qa"] and run.stage not in QA_KEPT:
            for name in outputs:  # the role's own report, which the next phase reads as data
                runner.mark_as_data(self._folder(request) / name, self._write)
            outputs = tuple(f"{request.folder}/{name}" for name in outputs)
        elif run.stage in runner.VERDICTS:
            outputs = tuple(f"{_in_record(request)}/{name}" for name in outputs)
        elif run.stage != "prepare_pr":
            for name in outputs:
                runner.mark_as_data(self._folder(request) / name, self._write)
        if isinstance(request, QaRun):
            request = self._with_verdict(request, run.stage)  # on the record from now, not only when the phase closes
        self._save(self._with(request, run, status="finished", ended_at=self.now, outputs=outputs, note=note or "ended with its outputs in form"))

    def _with_verdict(self, run: QaRun, stage: str) -> QaRun:
        """The QA run with the verdict and summary of the report a stage just left in form, in place of the stage's earlier one, so the
        page says READY or NOT-READY while the phase's other stages still run. The phase-close event reads the reports again and
        replaces the phase's entries (`machine._verdicts`)."""
        folder = self._left_in(run, stage)
        try:
            summary = self.redact.line(runner.summary(stage, folder), runner.SUMMARY_LIMIT)
            given = QaVerdict(stage, runner.verdict(stage, folder, None), summary or "(no summary)")
        except NotInForm:
            return run  # `_check` passed, so this does not happen; the phase close reads the report again anyway
        kept = {one.stage: one for one in run.verdicts if one.stage != stage} | {stage: given}
        return dataclasses.replace(run, verdicts=tuple(kept[one] for one in QA_STAGES if one in kept))

    def _keep_answer(self, request: Tracked, run: StageRun) -> None:
        """What a role without a pen answered, as the file its stage leaves."""
        if self._role(run.role)[1]:
            return
        answer = self.launcher.answer(run.ref.id)
        if answer is None:
            return  # kept before, or there is none: the form of the file says which
        report = runner.report_in(answer, self._label(request, run))
        try:
            self._write(self._left_in(request, run.stage) / runner.outputs_of(run.stage, run.unit_id)[0], runner.with_its_verdict(run.stage, report, self.redact(report)))
        except NotInForm:
            return  # said when the form is checked

    def _in_form(self, request: Tracked, run: StageRun) -> bool:
        try:
            self._check(request, run)
        except (NotInForm, WorktreeError):
            return False
        return True

    def _check(self, request: Tracked, run: StageRun) -> None:
        """Raises `NotInForm` unless the run left what its stage asks for: the files, and the work they speak of. A run with a unit is a
        request's, and only then is the request asked for it."""
        folder, unit_id = self._folder(request), run.unit_id
        self._form(request, run)
        if unit_id is None:
            return
        unit, trees = request.unit(unit_id), self._git()
        if run.stage in ("implement", "fix", "prepare_pr"):
            problem = trees.work_problem(request.id, unit_id, unit.branch)
            if problem is not None:
                raise NotInForm(problem)
        if run.stage == "prepare_pr":
            # The factory pushes the branch, at the commit the role named: a role's own push is refused on a machine that keeps
            # agents from publishing. The push is not forced, so it goes wrong only when GitHub's branch holds commits the worktree
            # does not, and taking those in is the role's work to do over.
            named = runner.read_json(folder / f"units/{unit_id}/pr.json")
            if named["branch"] != unit.branch:
                raise NotInForm("pr.json does not name the unit's branch")
            problem = trees.push(request.id, unit_id, unit.branch, named["head"])
            if problem is not None:
                raise NotInForm(problem)

    def _form(self, request: Tracked, run: StageRun) -> None:
        """The part of `_check` that needs the files alone. The unit it reads for a review is a request's."""
        folder = self._left_in(request, run.stage)
        runner.check_form(run.stage, folder, run.unit_id)
        if run.stage == "review" and runner.reviewed_head(folder, run.unit_id) != request.unit(run.unit_id).pr.head:
            raise NotInForm("the review does not name the pull request's head, once, in a line of its own")

    def _fail(self, request: Tracked, run: StageRun, why: str, note: str = "", status: str = "failed", kind: str = "run_failed", counted: bool = True) -> None:
        """The run ended without a result: the run and what it does to the request, in one save."""
        ended = self._with(request, run, status=status, ended_at=self.now, note=(note or why) + ("" if counted else f"; {NOT_COUNTED}"))
        self._save(self._without_result(ended, run.unit_id, run, why, kind, counted=counted))

    def _without_result(self, request: Tracked, unit_id: str | None, run: StageRun, why: str, kind: str = "run_failed", who: str = "factory", counted: bool = True) -> Any:
        """What a run that ended without a result does to its request. Not `counted` is one that ended through no fault of its role:
        the factory did not run when it was lost, or Kiro Crew did not start it. Never go by a word or a file of a role for that."""
        data: dict = {"run": run.id}
        if not counted:
            times = 1 + len(machine.uncounted_ends(request, unit_id, run.id))
            why, data["counted"] = f"{why}; {NOT_COUNTED} ({times} so far, {machine.MAX_UNCOUNTED} are allowed)", False
        return self._apply(request, kind, who, unit_id, detail=f"{run.stage}, attempt {run.attempt}: {why}", **data)

    def _not_approved(self, request: Tracked, run: StageRun, look: runner.Look, counts: bool, why: str = "the approval to start the run was not given", watch: bool = False) -> None:
        """The run never began, and nobody allowed it: refused, run out, gone, or taken back by the factory (`watch`: until Kiro Crew has
        let go of it, nothing starts in its place). `run_blocked_on_approval` starts the stage again, `start_retries` times per stage."""
        ended = self._with(request, run, status="blocked_on_approval", ended_at=self.now, note=self.redact.line(look.note) or why)
        if counts:
            ended = self._apply(ended, "run_blocked_on_approval", "factory", run.unit_id, detail=f"{run.stage}, attempt {run.attempt}: {why}", run=run.id)
        self._save(ended, cursor={"watch": self._watching(request, run)} if watch else None)

    def _time_out(self, request: Tracked, run: StageRun, why: str, counts: bool, counted: bool = True) -> None:
        """Written down, and then Kiro Crew is asked to end it where the launcher can; the roles started with the command cannot be
        stopped, and the status says so. While it lives it is watched, and nothing else starts in its request; its stage is
        started again once it is gone. One that does not count moves nothing: the request went on without it, or was stopped.
        `counted` is that of `_without_result`."""
        if runner.asks_before_tools(self._mode):
            why += f"; the approval mode is {self._mode}, so it may have waited for a person to allow a tool"
        if run.ref is not None:
            why += "; Kiro Crew is asked to end it" if self.launcher.stops_runs else "; the factory cannot end it the way the roles are started"
        ended = self._with(request, run, status="timed_out", ended_at=self.now, note=why)
        if counts:
            ended = self._without_result(ended, run.unit_id, run, why, "run_timed_out", "clock", counted)
        self._save(ended, cursor={"watch": self._watching(request, run)})
        # The record first, the ask after: the backend ends a run only once the record has it as given up, and it may read the record
        # the moment the ask is there. A stop that cannot be written now is said in the log and asked for again in the next tick
        # (`_collect`), for as long as the run is seen alive.
        self._stop(request, run)

    # --- the steps between the stages -------------------------------------------------------------------------------

    def _go_on_for_cost(self, request: Request) -> None:
        """A request that stands still for its cost goes on by itself once a person raised the ceiling above what is spent: nobody
        presses resume. The roles that were at work when it stopped went on meanwhile, and what they cost is in the amount. A ceiling
        that is not above the one the request stopped at changes nothing, whatever the amount does."""
        if request.state != "needs_attention" or request.attention is None or request.attention.reason != "cost_ceiling":
            return
        ceiling = self._ceiling(request)
        stopped_at = next((one.data.get("ceiling") for one in reversed(request.events) if one.kind == "cost_ceiling_reached"), None)
        if isinstance(stopped_at, (int, float)) and not isinstance(stopped_at, bool) and ceiling <= stopped_at:
            return
        cost = self.cost_of(request, self.now)
        if cost.cost + cost.estimated >= ceiling:
            return
        self._save(self._apply(request, "resumed", "factory", detail=f"the cost ceiling was raised to {ceiling:.2f} US dollars, above the {cost.cost + cost.estimated:.2f} spent"))

    def _advance(self, request: Request) -> None:
        """Move a request on as far as it goes without a role: every step is one save, and one tick may take several. A unit that
        does not move when it is looked at is not looked at again in this tick (`resting`): what it waits for is read once a tick,
        as it was when one unit moved at a time."""
        resting: set[str] = set()
        for _ in range(20):
            after = self._step(request, resting)
            if after is None or after is request:
                return
            self._save(after)
            request = after

    def _step(self, request: Request, resting: set[str]) -> Request | None:
        if request.state in TERMINAL_REQUEST_STATES or request.state in ("needs_attention", "awaiting_approval"):
            return None
        if request.state == "received":
            return self._apply(request, "intake_started", "factory")
        if request.state != "building":
            return self._results(request, None)
        following = machine.next_units(request, self.settings)
        if following:  # one per step: the next step sees it in flight and starts the one after, while the setting leaves room
            return self._apply(request, "unit_started", "factory", following[0].spec.id)
        for unit in machine.units_in_flight(request):
            # Each unit on its own, in id order; the first that moves is this step. One that does not move, or cannot be looked at
            # in this tick (`Later`), rests until the next tick and does not keep the others from moving.
            if unit.spec.id in resting:
                continue
            try:
                after = self._unit_step(request, unit)
            except Later:
                after = None
            if after is not None:
                return after
            resting.add(unit.spec.id)
        return None

    def _unit_step(self, request: Request, unit: Unit) -> Request | None:
        if unit.state == "awaiting_ci":
            if (request.id, unit.spec.id) in self._pushed and (request.id, unit.spec.id) in self._collected:
                # A run of the unit ended in this tick, and the factory then pushed a new head for it: the checks of that head are read
                # from the next tick on. The run's clock says this tick, so with the checks green now, its answer would count for
                # the state the unit enters again this tick and be read as one about the new head.
                return None
            return self._checks(request, unit)
        if unit.state == "merging":
            return self._merge(request, unit)
        if unit.state == "reviewing" and ("review", unit.spec.id) in machine.stages_due(request):
            held = self._review_holds(request, unit)
            if held is not None:
                return held
        return self._results(request, unit)

    def _results(self, request: Request, unit: Unit | None) -> Request | None:
        """What the finished stages of the request's state, or of one unit's state, say; None while one of them is due or at work."""
        unit_id = None if unit is None else unit.spec.id
        stages = [pair for pair in machine.stages_of(request) if pair[1] == unit_id]
        due = machine.stages_due(request)
        if any(pair in due for pair in stages) or any(run.status in LIVE and (run.stage, run.unit_id) in stages for run in request.runs):
            return None
        runs = [next(run for run in reversed(request.runs) if (run.stage, run.unit_id) == stage and run.status == "finished") for stage in stages]
        run = runs[-1]
        try:
            for run in runs:
                self._form(request, run)
            return self._result(request, unit)
        except NotInForm as problem:
            # What a finished stage left was changed or taken away since. The stage is done again, and it counts as a failure.
            spoiled = self._with(request, run, status="failed", note=str(problem))
            return self._apply(spoiled, "run_failed", "factory", run.unit_id, detail=f"{run.stage}, attempt {run.attempt}: {problem}", run=run.id)

    def _result(self, request: Request, unit: Unit | None) -> Request:
        """Every stage of the state is done and in form: what they say, as the event that moves the request."""
        folder, kept, stages = self._folder(request), self._kept(request), machine.stages_of(request)
        if request.state == "intake":
            return self._apply(request, "intake_done", "role:ahk-product")
        if request.state == "planning":
            units = runner.read_plan(folder)
            if not units:  # the plan found nothing to build: a person reads plan.md and decides, and no role runs again by itself
                return self._apply(request, "plan_empty", "factory", detail="split: units.json lists no unit, so there is nothing to build; plan.md says why")
            return self._apply(request, "plan_done", "role:ahk-delivery", units=units, plan_hash=plan_hash(self._plan(folder)))
        if request.state == "plan_check":
            verdicts = [runner.verdict(stage, kept, None) for stage, _unit in stages]
            if verdicts == ["READY", "READY"]:
                return self._apply(request, "plan_check_ready", "factory")
            self._findings(kept / "findings", [kept / runner.outputs_of(stage, None)[0] for stage, _unit in stages])
            return self._apply(request, "plan_check_not_ready", "factory", detail="the plan was judged NOT-READY")
        unit_id = unit.spec.id
        home, own = folder / f"units/{unit_id}", kept / f"units/{unit_id}"
        if unit.state == "designing":
            return self._apply(request, "design_done", "role:ahk-design", unit_id)
        if unit.state in ("implementing", "fixing"):
            return self._apply(request, "implement_done" if unit.state == "implementing" else "fix_done", "role:ahk-developer", unit_id)
        if unit.state == "verifying":
            passed = runner.read_json(home / "verification.json")["passed"] is True
            approved = runner.verdict("security", kept, unit_id) == "APPROVE"
            if passed and approved:
                return self._apply(request, "verify_passed", "factory", unit_id)
            self._findings(own / "findings", ([] if passed else [home / "verification.md", home / "verification.json"]) + ([] if approved else [own / "security.md"]))
            what = " and ".join([*([] if passed else ["the checks did not pass"]), *([] if approved else ["the security review asks for changes"])])
            return self._apply(request, "verify_failed", "factory", unit_id, detail=what)
        if unit.state == "preparing_pr":
            return self._open_pr(request, unit)
        if runner.verdict("review", kept, unit_id) == "READY":
            return self._apply(request, "review_ready", "role:ahk-architecture-reviewer", unit_id, head=unit.pr.head)
        self._findings(own / "findings", [own / "review.md"])
        return self._apply(request, "review_not_ready", "role:ahk-architecture-reviewer", unit_id, head=unit.pr.head, detail="the review says NOT-READY")

    def _findings(self, into: Path, files: list[Path]) -> None:
        """The reasons a step is done again, as a folder of files marked as data; those of the round before are gone."""
        self._clear(into)
        for path in files:
            self._write(into / path.name, runner.handed_text(path))
            runner.mark_as_data(into / path.name, self._write)

    def _reach(self) -> GitHubApi:
        if self.github is None:
            raise Later
        return self.github

    def _pr(self, number: int, anew: bool = False) -> PullRequestRef:
        """The pull request as GitHub has it in this tick: one read for `_see_closed` and `_merge` alike. `anew` reads it again
        and keeps that: `_merge` asks so right before it makes the draft ready and right before the merge, the writes this read
        decides."""
        if anew or ("pr", number) not in self._read:
            self._read[("pr", number)] = self._reach().pr(number)
        return self._read[("pr", number)]

    def _checks_of(self, head: str) -> CheckResult:
        """The checks of this head as GitHub has them in this tick: one read, whether `_checks` or `_merge` asks, or both."""
        if ("checks", head) not in self._read:
            self._read[("checks", head)] = self._reach().checks(head)
        return self._read[("checks", head)]

    def _forget(self, number: int) -> None:
        """What was read of the pull request in this tick does not hold any more: it was written to, or its branch was pushed."""
        self._read.pop(("pr", number), None)

    def _open_pr(self, request: Request, unit: Unit) -> Request:
        """The pull request of a pushed branch: opened once, brought up to date after that. One that a person closed is not
        opened again, and takes no other's place, before a person says so with `resume`."""
        if not self._one_base:
            raise Later
        unit_id, home = unit.spec.id, self._folder(request) / f"units/{unit.spec.id}"
        head = runner.read_json(home / "pr.json")["head"]
        run = next(one for one in reversed(request.runs) if one.stage == "prepare_pr" and one.unit_id == unit_id)
        texts = self._kept(request) / f"units/{unit_id}/pull-request"
        title, body = texts / "title.txt", texts / "body.md"
        self._write(title, _no_closing_words(self._public(runner.handed_text(home / "pr-title.txt").strip())) + "\n")
        issue = f"Issue: {request.source.url}\n" if request.source.kind == "issue" else ""
        said = _no_closing_words(self._public(runner.handed_text(home / "pr-body.md").strip()))
        self._write(body, f"{_origin(request.id, 'prepare_pr', run.attempt)}Request: {request.id}\n{issue}\n{said}\n")
        try:
            known = self._reach().find_pr(unit.branch)
            if self._closed(request, known):
                return self._stop_at_closed(request, unit, known.number)
            if known is None or known.closed:
                known = self.github.create_pr(unit.branch, str(title), str(body), True)
            else:
                known = self.github.edit_pr(known.number, str(title), str(body))
        except GitHubError as error:
            if self.now - max(run.ended_at or self.now, request.updated_at, self._two_bases_at) < self.settings.stage_timeout_seconds:
                raise
            self._say(f"{request.id}: {error}")
            return self._apply(request, "run_failed", "factory", unit_id, detail="prepare_pr: GitHub does not take the pull request")
        return self._apply(request, "pr_ready", "factory", unit_id, number=known.number, url=known.url, head=head, draft=known.draft)

    def _checks(self, request: Request, unit: Unit) -> Request | None:
        waited, limit, head = self.now - unit.state_since, self.settings.stage_timeout_seconds, unit.pr.head
        asked = (request.id, head)
        try:
            found = self._checks_of(head)
            self._unread.pop(asked, None)
        except GitHubError as error:
            # As long as a stage may take: a token without the right to read checks would otherwise be asked for ever.
            if self.now - self._unread.setdefault(asked, self.now) < limit:
                raise
            del self._unread[asked]
            self._say(f"{request.id}: {error}")
            found = CheckResult(head, "red", 0, ())
            result, why = "red", "GitHub does not say how the checks stand"
        else:
            result, why = found.result, "a check is red"
        if result == "pending" and found.total == 0 and waited >= limit:
            result, why = "red", "no check ran"
        elif result == "pending" and waited >= CHECKS_PATIENCE * limit:
            result, why = "red", "the checks did not end"
        if result == "pending":
            return None
        own = self._kept(request) / f"units/{unit.spec.id}"
        names = "".join(f"- failed: {name}\n" for name in found.failed)
        self._write(own / "ci.txt", runner.as_data(f"Checks of {found.head}: {result}, {found.total} in all. {why if result == 'red' else ''}\n{names}"))
        if result == "green":
            return self._apply(request, "ci_green", "github", unit.spec.id, head=found.head)
        self._findings(own / "findings", [own / "ci.txt"])
        return self._apply(request, "ci_red", "github", unit.spec.id, head=found.head, detail=why)

    def _merge(self, request: Request, unit: Unit) -> Request | None:
        """Code merges, and only the head that was green and READY, on top of the newest commit of the branch it was made for.
        The state got here by those two; both are looked at again."""
        def refused(why: str) -> Request:
            return self._apply(request, "merge_failed", "factory", unit.spec.id, detail=why)

        def looked_again() -> Request | None:
            """The pull request read anew right before a write to it, as the default branch is: since the one read of the tick, a
            person may have closed it, or pushed to it. The answer is where to stop, or None to go on."""
            nonlocal now
            now = self._pr(number, anew=True)
            if self._closed(request, now):
                return self._stop_at_closed(request, unit, number)
            if now.head != head:
                return refused("the pull request has another head than the one that was green and READY")
            return None

        def behind() -> Request:
            new = self._catch_up(request, unit)
            if new is not None:
                self._pushed.add((request.id, unit.spec.id))
                self._forget(number)  # its head moved
                return self._apply(request, "caught_up", "factory", unit.spec.id, head=new, reviewed=head, detail="the default branch had commits that the pull request did not hold; the factory merged them in")
            return self._apply(request, "branch_behind", "github", unit.spec.id, head=head, detail="the default branch has commits that the pull request does not hold")

        hub, number, head = self._reach(), unit.pr.number, unit.pr.head
        if not self._one_base:
            raise Later
        late = self.now - max(unit.state_since, self._two_bases_at) >= self.settings.stage_timeout_seconds
        unknown = "" if self._asked else "what was asked for on the page could not be read"
        if request.id in self._undone:
            unknown = "what was asked for on the page could not be done"
        if request.source.kind == "issue" and request.id not in self._heard:
            unknown = "the stop label on the issue could not be read"
        if unknown:
            if not late:
                raise Later  # a person may have stopped it: nothing is merged in a tick that could not look, or not do it
            return refused(unknown)
        try:
            if hub.default_branch() != self.settings.default_branch:
                raise Later  # it changed in this tick: the next one says so
            now = self._pr(number)
            if self._closed(request, now):
                return self._stop_at_closed(request, unit, number)
            if now.head != head:
                return refused("the pull request has another head than the one that was green and READY")
            if now.merged_sha is None:
                checks = self._checks_of(head).result
                if checks != "green":
                    return refused("the checks are not green any more") if checks == "red" or late else None
                if now.draft:
                    stopped = looked_again()  # before the write that makes it ready
                    if stopped is not None:
                        return stopped
                if now.draft:  # still, by that read
                    if not hub.up_to_date(head):
                        return behind()
                    if late:
                        return refused("GitHub leaves the pull request a draft")
                    hub.mark_ready(number)
                    self._forget(number)
                    return None  # checks can start when a draft becomes ready: the next tick reads them again, then merges
                if self._merged:
                    return None  # GitHub may still name the commit before that merge as the newest one: the next tick asks again
            # Also of one that is merged already: `merge` says whether this head went into the branch it had to go into.
            stopped = looked_again()  # before the merge
            if stopped is not None:
                return stopped
            before, self._merged = self._merged, True  # also when no answer comes: it may have gone in
            self._git().new_round()  # whatever comes after it in this tick fetches the default branch anew, not the head before the merge
            self._forget(number)
            answer = hub.merge(number, head, self.settings.merge_method)
            self._merged = before or answer.result == "merged"
            if answer.result == "other_head":
                return refused("the head moved before the merge")
            if answer.result == "behind":
                return behind()
            if answer.result != "merged":
                return refused("GitHub says the pull request cannot be merged" if now.merged_sha is None else "the pull request was merged, and not into the default branch")
            sha = answer.sha
        except GitHubError as error:
            if not late:
                raise
            self._say(f"{request.id}: {error}")
            return refused("GitHub does not merge the pull request")
        return self._apply(request, "merged", "github", unit.spec.id, head=head, sha=sha)

    def _catch_up(self, request: Request, unit: Unit) -> str | None:
        """The newest default branch merged into the unit's branch by the factory and pushed, so that the checks run on the new head
        without a role; the answer is that head. None when a role has to take it in, and the branch and its worktree are as they were."""
        what = f"the newest `{self.settings.default_branch}` is not in {unit.spec.id}'s pull request"
        try:
            new = self._git().catch_up(request.id, unit.spec.id, unit.branch, unit.pr.head)
        except NotPlaced as error:
            # The push went through, so the branch on GitHub is at the merge commit while the record keeps the head that was
            # reviewed. The next role finds the worktree at that head, and GitHub's branch ahead of it.
            self._say(f"{request.id}: {what}; the factory merged it in and pushed the merge commit, but {error}: {self.redact.line(error.note)}. "
                      "GitHub's branch is ahead of the record now; a role takes it in")
            return None
        except WorktreeError as error:
            self._say(f"{request.id}: {what}, and the factory could not merge it in: {error}: {self.redact.line(error.note)}. A role takes it in")
            return None
        if new is None:
            self._say(f"{request.id}: {what}, and the factory does not merge it in: the merge has conflicts, GitHub does not take the push, "
                      "or the worktree has work its branch does not hold (changes, a stash, another branch, a submodule). A role takes it in")
        return new

    def _review_holds(self, request: Request, unit: Unit) -> Request | None:
        """The review of the head that was in `merging` stands for the pull request's new head when the factory merged the default
        branch in (`caught_up`), the checks are green on it, and it changes the default branch exactly as the reviewed head did: no
        reviewer reads the same change twice. Read from the record, like the limits; None when a reviewer has to read it."""
        at = max((at for at, one in enumerate(request.events) if one.unit_id == unit.spec.id and one.kind == "caught_up"), default=None)
        if at is None:
            return None
        caught, since = request.events[at], [one.kind for one in request.events[at + 1:] if one.unit_id == unit.spec.id]
        if since != ["ci_green"]:  # then the pull request's head is the catch-up's, by the guard of `ci_green`; after anything else a reviewer reads
            return None
        trees, reviewed = self._git(), caught.data["reviewed"]
        try:
            same = _same_change(trees.diff(request.id, unit.spec.id, reviewed), trees.diff(request.id, unit.spec.id, unit.pr.head))
        except WorktreeError as error:
            self._say(f"{request.id}: the change of {unit.spec.id} could not be compared with the one that was reviewed: {error}: {self.redact.line(error.note)}. A reviewer reads it")
            return None
        if not same:
            self._say(f"{request.id}: {unit.spec.id} changes `{self.settings.default_branch}` otherwise than its reviewed head did. A reviewer reads it")
            return None
        return self._apply(request, "review_holds", "factory", unit.spec.id, head=unit.pr.head, reviewed=reviewed, detail="the change is the one that was reviewed")

    # --- starting a stage -------------------------------------------------------------------------------------------

    def _role(self, role: str) -> tuple[str, bool, bool]:
        """(model, can write files, has a shell), read from the role's own file every time."""
        spec = json.loads((kit.kit_dir() / f"{role}.json").read_text(encoding="utf-8"))
        return self.settings.role_models.get(role) or spec["model"], "fs_write" in spec["tools"], "execute_bash" in spec["tools"]

    def _effort(self, role: str) -> str:
        """The reasoning effort that goes with the start and on the record: the settings' or the kit's default. Empty when the launcher
        cannot pass one on, so the record says what reached Kiro Crew and not what was meant."""
        return self.settings.effort_of(role) if self.launcher.takes_effort else ""

    def _start(self, request: Tracked) -> None:
        """The stages of a request, or of a QA run, that are due: each with its own checks of the places that are free, of the cost and of
        running alone; a QA run under its own limits (`_timeout`, `_ceiling`), and with `qa_function`, which starts the product and drives its
        screens, alive once across all the QA runs."""
        if self.github is None or not self._one_base or _of_before(request):
            # Without GitHub nothing could be finished (the status says there is no token). A QA run writes down why its stages wait: no
            # token, GitHub not answering, or the two names of the default branch. A look at the branch that failed for another reason
            # (`request_step_failed`) is none of these, and leaves what was written before.
            reason = "no_github" if self.github is None else "github_unreachable" if "github_unreachable" in self._warnings else "default_branch_mismatch" if "default_branch_mismatch" in self._warnings else None
            if reason is not None:
                self._wait(request, None, reason)
            return
        if isinstance(request, Request) and request.approval is None and request.input is None:
            return  # without a snapshot there is nothing to read
        for stage, unit_id in machine.stages_due(request):
            if "kiro_crew_busy" in self._warnings:
                self._wait(request, None, self._busy_wait)  # the reason the refused start gave, not the warning's name for it
                return  # it said so in this tick, and would say it again
            request = self._request(request.id)
            if (stage, unit_id) not in machine.stages_due(request):
                return
            if self._blocked(request, unit_id):
                self._wait(request, None, "earlier_run_alive")
                return
            if self.launcher.asks_the_gateway and not self._board.reachable:
                # Right after login, launchd may start the factory before Kiro Crew is up. A start now would be answered by nothing,
                # given up after START_GRACE as one that was never answered, and `machine.MAX_UNCOUNTED` of those would stop the
                # request for nothing. So nothing is started, and nothing counted, while the board cannot be read: the status says
                # `gateway_unreachable` meanwhile, and the stage is due again in the first tick that reads the board. A run that was
                # sent before and whose fate nobody knows is accounted for above (`_blocked`), as it always was.
                if not self._waits_for_gateway:
                    self._say("no role is started while Kiro Crew does not answer: the factory waits for it")
                    self._waits_for_gateway = True
                self._wait(request, None, "kiro_crew_unreachable")
                return
            if self._alive_runs() >= self.settings.max_parallel_runs:
                self._wait(request, None, "no_place")
                return
            cost, ceiling = self.cost_of(request, self.now), self._ceiling(request)
            if cost.cost + cost.estimated >= ceiling:
                self._save(self._apply(request, "cost_ceiling_reached", "factory", detail=f"{cost.cost + cost.estimated:.2f} of {ceiling:.2f} US dollars are spent", ceiling=ceiling))
                return
            if stage == "qa_function" and self._qa_function_lives(request.id):
                self._wait(request, stage, "one_at_a_time")
                continue  # the product's port and the browser are one run's at a time; the other stages of the phase go on
            role = STAGES[stage]["role"]
            model, _can_write, shell = self._role(role)
            if (shell or self.launcher.approves_tools) and runner.asks_before_tools(self._mode):
                uses = "uses a shell" if shell else "would have every tool approved"
                why = f"{stage}: {role} {uses} and the approval mode is {self._mode}"
                self._save(self._apply(request, "unattended_not_possible", "factory", unit_id, detail=why))
                return
            attempt = 1 + max((run.attempt for run in request.runs if (run.stage, run.unit_id) == (stage, unit_id)), default=0)
            run = StageRun(f"{unit_id or '-'}:{stage}:{attempt}", stage, role, model, unit_id, attempt, "starting", None, self.now, None, (), "", effort=self._effort(role))
            lost = machine.uncounted_ends(request, unit_id, run.id)
            if lost and self.now - lost[-1] < (len(lost) - 1) * START_GRACE:
                self._wait(request, stage, "retry_pause")
                continue  # the first is made up for at once; what is in the way of the others may need a person, so each wait is longer
            request = dataclasses.replace(request, runs=(*request.runs, run))
            if isinstance(request, QaRun):  # it waits no more; should the start be refused, `_begin` writes the reason, with the time it had for the same one
                self._waited.update({(request.id, stage): one for one in request.waits if one.stage == stage})
                request = dataclasses.replace(request, waits=tuple(one for one in request.waits if one.stage != stage))
            self._save(request)
            self._spawn(request, run)

    def _timeout(self, request: Tracked) -> int:
        """How long one stage run may take, and how long a run that lives on is waited for: a QA run has its own, for the product its
        `qa_function` starts and drives."""
        return self.settings.qa_stage_timeout_seconds if isinstance(request, QaRun) else self.settings.stage_timeout_seconds

    def _ceiling(self, request: Tracked) -> float:
        """The cost a request, or a QA run, may reach before it stops."""
        return self.settings.qa_cost_ceiling_usd if isinstance(request, QaRun) else self.settings.cost_ceiling_usd

    def _qa_function_lives(self, but: str) -> bool:
        """Whether a `qa_function` run of another QA run is starting or running."""
        return any(one.stage == "qa_function" and one.status in LIVE for run in self.state.qa_runs if run.id != but for one in run.runs)

    def _wait(self, request: Tracked, stage: str | None, reason: str, since: float | None = None) -> None:
        """Write down why a due stage of a QA run (`stage`, or every due stage with None) is not started in this tick, for the QA page
        (`QaRun.waits`, one of `QA_WAIT_REASONS`). Saved only when the reason is new or another: the same one, round after round, keeps
        its first time (`since`, when a caller knows it, else now). A request's stages have no such record yet."""
        if not isinstance(request, QaRun):
            return
        assert reason in QA_WAIT_REASONS, reason
        request = self._request(request.id)
        stages = [stage] if stage is not None else [due for due, _unit in machine.stages_due(request)]
        waits = {one.stage: one for one in request.waits}
        if all(stage in waits and waits[stage].reason == reason for stage in stages):
            return
        for stage in stages:
            if stage not in waits or waits[stage].reason != reason:
                waits[stage] = QaWait(stage, reason, self.now if since is None else since)
        self._save(dataclasses.replace(request, waits=tuple(waits[one] for one in QA_STAGES if one in waits)))

    def _see_waits(self) -> None:
        """Whether a run that was started in this tick waits for a person, written down before the issue and the status are.

        A person may let it start before the next tick, and then nobody would know that it had waited. The board of this tick was
        read before the start, so it is read once more, for this alone. When it cannot be read, or says something else, nothing
        changes: the next tick follows the run as always."""
        started = [
            (request.id, run) for request in (*self.state.requests, *self.state.qa_runs) for run in request.runs
            if (request.id, run.id) in self._asked_for and run.status == "starting" and run.ref is not None
        ]
        if not started:
            return
        board = self.launcher.board()
        for request_id, run in started:
            if board.of(run.ref.id).state == runner.WAITING:
                self._waits(self._request(request_id), run)

    def _spawn(self, request: Request, run: StageRun) -> None:
        """Start a run that is written down already."""
        try:
            task = self._prepare_qa(request, run) if isinstance(request, QaRun) else self._prepare(request, run)
        except (NotStarted, WorktreeError) as error:
            self._fail(request, run, str(error), self.redact.line(error.note))
            return
        except NotInForm as problem:
            self._fail(request, run, str(problem))
            return
        except OSError as error:
            self._fail(request, run, "the folder for the run could not be made ready", self.redact.line(str(error)))
            return
        # The time of the start is that of the command, not of the tick: a clone before it may have taken minutes, and a process
        # that comes after this one waits START_GRACE from here before it starts the run again.
        run = dataclasses.replace(run, started_at=self._time())
        request = self._with(self._request(request.id), run)  # as it is now: the materials of a QA run were written down meanwhile
        self._save(request)
        self._asked_for.add((request.id, run.id))
        self._inherited.discard((request.id, run.id))  # also under an id an earlier process used, this start is its own
        self._begin(request, run, lambda: self.launcher.start(run.role, run.model, task, run.effort))

    def _begin(self, request: Request, run: StageRun, start: Callable[[], str | None]) -> None:
        """Write down what came of a start: of one made now, or of one the launcher has word of only now."""
        try:
            run_id = start()
        except Busy as error:
            # Nothing began, so the run goes off the record again: no attempt, no failure, and the stage is due in the next tick.
            self._warnings.add("kiro_crew_busy")
            self._busy_wait = error.wait  # the stages after this one in the tick wait for the same
            self._save(dataclasses.replace(request, runs=tuple(one for one in request.runs if one.id != run.id)))
            had = self._waited.pop((request.id, run.stage), None)  # a QA run's page says why: Kiro Crew itself, or the app's backend not taking the start
            self._wait(request, run.stage, error.wait, since=had.since if had is not None and had.reason == error.wait else None)
            self._say(f"{request.id}: {run.id} waits for Kiro Crew: {error}")
            return
        except Unsure as error:
            said = self.redact.line(f"{UNANSWERED}: {error.note}" if error.note else UNANSWERED)
            self._save(self._with(request, run, note=said))
            self._say(f"{request.id}: {run.id} may have started; the next ticks look for it ({said})")
            return
        except NotStarted as error:
            if self._counts(request, run):
                self._fail(request, run, str(error), self.redact.line(error.note), counted=False)
            else:
                self._save(self._with(request, run, status="lost", ended_at=self.now, note=self.redact.line(error.note) or str(error)))
            return
        if run_id is not None:
            self._save(self._with(request, run, ref=RunRef("subagent", run_id), note=""))

    def _prepare(self, request: Request, run: StageRun) -> str:
        """The folder of code, the files the stage reads that code makes, a clean place for what it leaves; the task text."""
        folder, kept, trees, unit_id = self._folder(request), self._kept(request), self._git(), run.unit_id
        worktree, branch, head, taken = None, "", "", True
        if unit_id is not None:
            if self._approved(request, kept) is None:
                raise NotStarted("the copies of the approved plan or of the request's text were changed")
            unit = request.unit(unit_id)
            branch, own = unit.branch, kept / f"units/{unit_id}"
            begun = any(one.unit_id == unit_id and one.ref is not None for one in request.runs)
            if begun and self._goes_on(request, run):
                taken = trees.take_in(request.id, unit_id, branch)
                if not taken:
                    self._say(f"{request.id}: the newest `{self.settings.default_branch}` is not in {unit_id} yet: it has conflicts, a submodule, or work its branch does not hold (changes, a stash, another branch). A role takes it in")
            worktree = (trees.existing if begun else trees.fresh)(request.id, unit_id, branch)
            spec = {"notice": runner.DATA_MARK, **to_json(unit.spec)}
            self._write(own / "unit.json", json.dumps(spec, ensure_ascii=False, indent=1) + "\n")
            head = unit.pr.head if run.stage == "review" else ""
            if run.stage in ("security", "review"):
                self._write(own / "diff.patch", runner.as_data(trees.diff(request.id, unit_id, head or None)))
            if run.stage == "review":  # the pull request's text was made from it before, without the mark
                runner.mark_as_data(folder / f"units/{unit_id}/pr-body.md", self._write)
        elif briefs.BRIEFS[run.stage].where == "clone":
            trees.refresh()
        for name in runner.outputs_of(run.stage, unit_id):
            self._clear(self._left_in(request, run.stage) / name)  # what is there after the run is this run's
        can_write = self._role(run.role)[1]
        return briefs.task(run.stage, self._label(request, run), folder, kept, unit_id, can_write, trees.clone, worktree, branch, self.settings.default_branch, head, taken)

    @staticmethod
    def _goes_on(request: Request, run: StageRun) -> bool:
        """Whether this run comes after a person's `resume` of its unit, which may have stood still for days, and before a role that
        commits has done its stage since. Not one of the review: it is about the head on GitHub. Nor one beside a run that is at work
        in the same folder."""
        resumed = max((one.at for one in request.events if one.kind == "resumed"), default=0.0)
        others = [one for one in request.runs if one.unit_id == run.unit_id and one.id != run.id]
        done = any(one.status == "finished" and one.stage in ("implement", "fix", "prepare_pr") and one.started_at >= resumed for one in others)
        return run.stage != "review" and resumed > request.unit(run.unit_id).started_at and not done and not any(one.status in LIVE for one in others)

    def _alive_runs(self) -> int:
        """The places that are taken. A run its request waits for has one from the moment it is written down, also while a
        person decides whether it may start. Any other has one only while it lives and uses the machine, and so has one of a
        request that is not taken over: nobody writes down that it ended."""
        count = 0
        watched = self.state.cursor.get("watch", [])
        for request in (*self.state.requests, *self.state.qa_runs):
            for run in request.runs:
                if run.status in LIVE and self._counts(request, run) and not _of_before(request):
                    count += 1
                elif run.status in LIVE or [request.id, run.id] in watched:
                    count += self._look(request, run).state in (runner.QUEUED, runner.RUNNING, runner.UNKNOWN)
        return count

    def _blocked(self, request: Tracked, unit_id: str | None) -> bool:
        """Whether a run that no longer counts still lives in this request, or may be about to. Nothing starts beside it: it
        could write where the new one writes. When it stays, every stage timeout that passes counts as one more run without
        an answer; while none of them is known to be at work, as one that is no failure."""
        watched = [run_id for one, run_id in self.state.cursor.get("watch", []) if one == request.id]
        others = [run for run in request.runs if run.id in watched or (run.status in LIVE and not self._counts(request, run))]
        looks = [self._look(request, run).state for run in others]
        if not any(state in runner.ALIVE for state in looks):
            return any(self._may_come(run) for run in others)
        if runner.WAITING in looks:
            return True  # a person has it in hand, for as long as they like; the status says so
        if self.now - max(request.updated_at, self._began) >= self._timeout(request):
            if runner.RUNNING in looks:
                self._save(self._apply(request, "run_timed_out", "clock", unit_id, detail="an earlier run is still alive, so nothing was started in its place"))
            else:  # the run may be one of an earlier unit; what waits is this one
                held = runner.QUEUED if runner.QUEUED in looks else runner.UNKNOWN
                why = "it still waits for a free place in Kiro Crew" if held == runner.QUEUED else "Kiro Crew does not say whether it still lives"
                self._save(self._without_result(request, unit_id, others[looks.index(held)], f"{why}, so nothing was started in its place", "run_timed_out", "clock", counted=False))
        return True


    # --- QA runs (docs/factory.md, section 17) ------------------------------------------------------------------------

    def _qa_triggers(self) -> None:
        """New QA runs from GitHub: a pull request opened for review by someone with write permission, the QA label a maintainer set,
        and a new tag. Each source keeps its own cursor, as `_triggers` does, and what was seen and did not run is remembered, so it is
        said once. Each is guarded by itself: GitHub failing the openings does not keep a label or a tag of this tick from running."""
        self._guard("the QA openings", self._qa_openings)
        self._guard("the QA labels", self._qa_labels)
        self._guard("the QA tags", self._qa_tags)

    def _qa_openings(self) -> None:
        """A run for every pull request opened for review since the last look, when its author may run code here. The first look only
        sets the cursor: what is open then does not run, a person asks for it with the label. The pull requests come by the time they
        were last touched, so the cursor moves along that, and an event is remembered until the cursor has passed its pull request."""
        cursor = self.state.cursor
        if "qa_pr_since" not in cursor:
            self._save(cursor={"qa_pr_since": self.now, "qa_pr_from": self.now, "qa_pr_seen": {}, "qa_pr_said": []})
            return
        if not self.settings.qa_on_pull_requests:
            return
        was = since = float(cursor["qa_pr_since"])
        first_look = float(cursor.get("qa_pr_from", since))
        seen = dict(cursor.get("qa_pr_seen", {}))  # "<number>:<event id or open>" -> the pull request's updated_at when it was last seen
        said = saved = list(cursor.get("qa_pr_said", []))  # the keys of the openings said to start no run, newest last: each is said once
        unread = False
        for opening in sorted(self.github.pull_request_openings(since), key=lambda one: (one.updated_at, one.at, one.number)):
            key, made = f"{opening.number}:{opening.origin}", None
            if key not in seen:
                origin = f"qa:{self.settings.repo}:pull:{opening.number}:{opening.origin}"
                why = self._qa_opening_skipped(opening, origin, first_look)
                if why is not None:
                    if key not in said:
                        self._say(f"pull request {opening.number}: its opening (event {opening.origin}) starts no QA run: {why}")
                        said = (said + [key])[-QA_SAID_KEPT:]
                else:
                    source = QaSource("pull_request", self.settings.repo, opening.number, None, None, opening.url, opening.author, opening.event_id, origin)
                    data = {"number": opening.number, "event": opening.event, "at": opening.at}
                    try:
                        made = self._new_qa_run(source, opening.head, opening.title, f"person:{opening.author}", data)
                    except StaleState:
                        raise
                    except Exception as error:  # noqa: BLE001 - said, and tried again next tick
                        unread = True
                        self._warnings.add("github_unreachable" if isinstance(error, GitHubError) else "request_step_failed")
                        self._say(f"pull request {opening.number}: its QA run could not be made: {type(error).__name__}: {error}")
                        continue
            if not unread:
                since = max(since, opening.updated_at - 1)
            before = dict(seen)
            seen = {known: at for known, at in {**seen, key: opening.updated_at}.items() if at >= since - 1}
            if made is not None or since != was or seen != before or said != saved:
                self._save(made, cursor={"qa_pr_since": since, "qa_pr_seen": seen, "qa_pr_said": said})
                was, saved = since, said

    def _qa_opening_skipped(self, opening: PullRequestOpening, origin: str, first_look: float) -> str | None:
        """Why this opening of a pull request starts no QA run, or None. `first_look` is when the factory first read the openings: what
        was open then is not run, however often the pull request is touched after."""
        if not opening.authorized:
            return f"its author has no write permission here, or is not a person; a maintainer sets the label `{self.settings.labels.qa_trigger}` to run QA on it"
        if opening.branch.startswith("factory/") and not self.settings.qa_factory_prs:
            return "its branch is the factory's own, and the setting qa_factory_prs is off"
        if opening.at < first_look - 1:
            return "it was opened for review before the factory first looked; set the label to run QA on it"
        if self.now - opening.at > QA_DAY:
            return "it is older than a day; set the label to run QA on it now"
        if any(one.source.origin == origin for one in self.state.qa_runs):
            return "it made a run before"
        return self._qa_run_exists(opening.number, opening.head)

    def _qa_run_exists(self, number: int, head: str) -> str | None:
        if any(one.source.pr_number == number and one.head == head for one in self.state.qa_runs):
            return f"a QA run of {head[:12]} on this pull request exists"
        return None

    def _qa_labels(self) -> None:
        """A run for every QA label a maintainer set on a pull request, at the head they saw: one whose branch was pushed to since is
        stale and runs nothing. A label by someone without write permission is said in the log alone. The label counts whatever its age."""
        since = float(self.state.cursor.get("qa_label_since", 0.0))
        seen = dict(self.state.cursor.get("qa_label_seen", {}))
        unread, label = False, self.settings.labels.qa_trigger
        for found in self.github.qa_label_events(since):
            event = found.event
            if str(event.event_id) in seen:
                continue
            made, origin = None, f"qa:{self.settings.repo}:label:{event.issue}:{event.event_id}"
            if not event.authorized:
                why = "set without write permission"
            elif found.stale:
                why = "the branch was pushed to after it was set; take it off and set it again to run QA on the head of now"
            elif any(one.source.origin == origin for one in self.state.qa_runs):
                why = "it made a run before"
            else:
                why = self._qa_run_exists(event.issue, found.head)
            if why is not None:
                self._say(f"pull request {event.issue}: the label `{label}` (event {event.event_id}) starts no QA run: {why}")
            else:
                source = QaSource("label", self.settings.repo, event.issue, None, None, found.url, event.actor, event.event_id, origin)
                data = {"number": event.issue, "event_id": event.event_id, "at": event.at}
                try:
                    made = self._new_qa_run(source, found.head, found.title, f"person:{event.actor}", data)
                except StaleState:
                    raise
                except Exception as error:  # noqa: BLE001 - said, and tried again next tick
                    unread = True
                    self._warnings.add("github_unreachable" if isinstance(error, GitHubError) else "request_step_failed")
                    self._say(f"pull request {event.issue}: its QA run could not be made: {type(error).__name__}: {error}")
                    continue
            if not unread:
                since = max(since, event.at - 1)
            seen = {known: at for known, at in {**seen, str(event.event_id): event.at}.items() if at > since}
            self._save(made, cursor={"qa_label_since": since, "qa_label_seen": seen})

    def _qa_tags(self) -> None:
        """A run for every new tag whose name matches the pattern. Tags carry no time, so the first look remembers every name and runs
        none; from then on a name that is not remembered is new. A tag moved to another commit is not seen. An empty pattern reads
        nothing and forgets the names, so that a pattern set again begins with a look that runs nothing."""
        known, pattern = self.state.cursor.get("qa_tags_seen"), self.settings.qa_tag_pattern
        if not pattern:
            if known is not None:
                self._save(cursor={"qa_tags_seen": None})
            return
        tags = self._git().tags()
        if known is None:
            self._save(cursor={"qa_tags_seen": sorted(tags)})
            return
        remembered = set(known)
        for name in sorted(name for name in tags if name not in remembered):
            made = None
            if fnmatch.fnmatchcase(name, pattern):
                origin = f"qa:{self.settings.repo}:tag:{name}"
                if any(one.source.origin == origin for one in self.state.qa_runs):  # the names were lost, not the run: never made anew
                    self._say(f"tag {name}: it made a run before; the name is remembered again")
                    remembered.add(name)
                    self._save(cursor={"qa_tags_seen": sorted(remembered)})
                    continue
                url = f"https://github.com/{self.settings.repo}/commit/{tags[name]}"
                source = QaSource("tag", self.settings.repo, None, name, None, url, "github", None, origin)
                try:
                    made = self._new_qa_run(source, tags[name], name, "github", {"tag": name})
                except StaleState:
                    raise
                except Exception as error:  # noqa: BLE001 - said, and tried again next tick: the name is not remembered yet
                    self._warnings.add("github_unreachable" if isinstance(error, GitHubError) else "request_step_failed")
                    self._say(f"tag {name}: its QA run could not be made: {type(error).__name__}: {error}")
                    continue
            remembered.add(name)
            self._save(made, cursor={"qa_tags_seen": sorted(remembered)})

    def _qa_create(self, action: Action, done: Callable, refuse: Callable) -> None:
        """The page's form: GitHub says what commit the target names, and a `received` run is made of it. Nothing is written to GitHub
        for it, ever. The same head may run again from here, unless a run of it is still going."""
        if self.github is None:
            raise Later  # the target is GitHub's to resolve: the press waits for the connection
        repo, target = self.settings.repo, action.data["target"]
        if not repo:
            return refuse("other_repo")
        found = self.github.resolve(target, self._git().tags())
        if found is None:
            return refuse("qa_target_not_found")
        if any(one.head == found.head and one.state not in TERMINAL_QA_STATES for one in self.state.qa_runs):
            return refuse("qa_running")
        source = QaSource("page", repo, found.pr_number, found.tag, found.ref, found.url, "page", None, f"qa:{repo}:page:{action.id}")
        try:
            made = self._new_qa_run(source, found.head, target, "person:page", {"action": action.id, "target": target})
        except Malformed:
            return refuse("not_valid")
        return done(made)

    def _new_qa_run(self, source: QaSource, head: str, title: str, by: str, data: dict) -> QaRun:
        """A `received` QA run. Its id comes from the origin, so the same cause makes it once; its two folders are made, empty."""
        run_id = f"qa-{hashlib.sha256(source.origin.encode()).hexdigest()[:12]}"
        run = QaRun(
            id=run_id, source=source, head=head, base=None, title=self.redact.line(title, 200) or source.origin.rpartition(":")[2], state="received",
            created_at=self.now, updated_at=self.now, folder=f"qa/{run_id}", recipe=None, runs=(), events=(Event(self.now, "created", by, None, data),),
            verdicts=(), verdict=None, attention=None, stage_failures=0, resume_to=None, state_since=self.now,
        )
        _private(self.root / "qa")
        self._clear(self._kept(run))  # nothing in there can be of a run that is only made now
        self._clear(self._folder(run))
        return run

    def _see_closed_qa(self, run: QaRun) -> None:
        """The pull request of a QA run was closed without a merge: the run is cancelled, and its roles that live are asked to stop. A
        merged one goes on, and its report is put on the merged pull request."""
        if run.source.pr_number is None or run.state in TERMINAL_QA_STATES:
            return
        found = self._pr(run.source.pr_number)
        if not found.closed or found.merged_sha is not None:
            return
        detail = f"pull request {found.number} was closed without a merge"
        self._cancel_qa(self._apply(run, "qa_cancelled", "github", merged=False, number=found.number, detail=detail))

    def _cancel_qa(self, run: QaRun) -> QaRun:
        """A cancelled QA run, written down; then every role of it that lives is asked to stop (`_stop`), and watched until it is gone."""
        live = [one for one in run.runs if one.status in LIVE and one.ref is not None]
        self._save(run, cursor={"watch": self._watching(run, *live)} if live else None)
        for one in live:
            self._stop(run, one)
        return run

    def _advance_qa(self, run: QaRun) -> None:
        """Move a QA run on as far as it goes without a role: `received` to `checking`, and a phase whose reports are all in form to the
        next, with their verdicts. The last one brings the run's verdict and the composed report."""
        if run.state == "received":
            self._save(self._apply(run, "qa_started", "factory"))
            return
        if run.state not in ("checking", "judging"):
            return
        stages, due = machine.stages_of(run), machine.stages_due(run)
        if any(pair in due for pair in stages) or any(one.status in LIVE and (one.stage, None) in stages for one in run.runs):
            return
        verdicts = []
        for stage, _unit in stages:
            last = next(one for one in reversed(run.runs) if one.stage == stage and one.status == "finished")
            try:
                self._form(run, last)
                folder = self._left_in(run, stage)
                summary = self.redact.line(runner.summary(stage, folder), runner.SUMMARY_LIMIT)
                verdicts.append({"stage": stage, "verdict": runner.verdict(stage, folder, None), "summary": summary or "(no summary)"})
            except NotInForm as problem:
                # What a finished stage left was changed or taken away since. The stage is done again, and it counts as a failure.
                spoiled = dataclasses.replace(self._with(run, last, status="failed", note=str(problem)), verdicts=tuple(one for one in run.verdicts if one.stage != stage))
                self._save(self._apply(spoiled, "run_failed", "factory", detail=f"{stage}, attempt {last.attempt}: {problem}", run=last.id))
                return
        after = self._apply(run, "checking_done" if run.state == "checking" else "judging_done", "factory", verdicts=verdicts)
        if after.state == "reported":
            self._write_reports(after)  # before the state says so: a process that dies between the two composes it again
        self._save(after)

    def _no_recipe_line(self, run: QaRun) -> str:
        """The report's word on a run without a recipe, from what `_materials` wrote in `target.json`: the default branch has none,
        or it has one that is too large or lacks one of its headings."""
        try:
            note = runner.read_json(self._kept(run) / "target.json").get("recipe")
        except NotInForm:
            note = None
        if not isinstance(note, str) or note == NO_RECIPE:
            return "The default branch has no QA recipe (`.factory/qa.md`), so no screen was driven."
        return f"The QA recipe of the default branch was not used, so no screen was driven: {note.partition('; it is not used')[0]}."

    def _write_reports(self, run: QaRun) -> None:
        """The report whole for the page, as plain Markdown; and for GitHub, with its escaping, cut to what one comment may hold once
        `upsert_qa_comment` has put the run's mark and a line break before it."""
        kept = self._kept(run)
        self._write(kept / "report.md", self._qa_report(run, PAGE_REPORT_LIMIT, measure=_bytes))
        self._write(kept / "report-github.md", self._qa_report(run, GITHUB_COMMENT_LIMIT - len(qa_comment_mark(run.id)) - 1, for_github=True))

    def _qa_report(self, run: QaRun, limit: int | None = None, for_github: bool = False, measure: Callable[[str], int] = len) -> str:
        """The report of a QA run: what it is of, the whole run's verdict and what it means, the table of the five stages, and every
        report whole in a block of code, redacted and with its hidden characters marked. With `limit`, cut to that many as `measure`
        counts them (characters for GitHub, bytes for the page), the longest first; a cut block says where the whole is. For the page
        it is plain Markdown: the cells as they are, a heading per stage. For GitHub (`for_github`) it has the escaping a comment
        needs: every sign of a cell an entity inside `<code>`, each report folded in `<details>`. A stage is named by its plain name
        first (`QA_STAGE_NAMES`), its id and its role after."""
        lines = [_origin(run.id, "report", 1).rstrip("\n"), "", f"QA of {run.head} {self._qa_target(run)}.", f"Verdict: {run.verdict or 'NOT-READY'}", "", self._verdict_means(run)]
        if run.recipe is False:
            lines += ["", self._no_recipe_line(run)]
        lines += ["", "| Stage | Verdict | Summary |", "|---|---|---|"]
        for stage in QA_STAGES:
            got = run.verdict_of(stage)
            cell = (self._cell if for_github else self._plain_cell)(got.summary) if got else ""
            lines.append(f"| {_qa_stage_title(stage)} | {got.verdict if got else ''} | {cell} |")
        texts = []
        for stage in QA_STAGES:
            name = runner.outputs_of(stage, None)[0]
            try:
                text = runner.handed_text(self._left_in(run, stage) / name).removeprefix(runner.as_data(""))
            except NotInForm:
                text = "(The report of this stage cannot be read.)"
            where = f"{_in_record(run) if stage in QA_KEPT else run.folder}/{name}"  # seen from the factory's folder, as `StageRun.outputs` names it
            texts.append((stage, *self._shown(text), where))

        def whole(room: int | None) -> str:
            made = list(lines)
            for stage, shown, hidden, where in texts:
                title = _qa_stage_title(stage)
                made += ["", f"<details><summary>{title}</summary>", ""] if for_github else ["", f"### {title}", ""]
                if hidden:
                    made.append(f"Characters drawn as nothing or turning the text, and long runs of blanks: {hidden}, each shown as a mark such as `[U+202E]`.")
                    made.append("")
                code, cut = block(shown, room)
                made.append(code)
                if cut:
                    made.append("(Cut here: the rest is on the factory's page.)" if for_github else f"(Cut here: the whole report of this stage is in the factory's folder, `{where}`.)")
                if for_github:
                    made += ["", "</details>"]
            return "\n".join(made) + "\n"

        report = whole(None)
        if limit is None or measure(report) <= limit:
            return report
        sizes = [measure(shown) for _stage, shown, _hidden, _where in texts]
        frame = measure(report) - sum(sizes)
        low, high = 0, max(sizes)
        while low < high:  # the largest size every report may keep, so that the whole fits
            middle = (low + high + 1) // 2
            if sum(min(size, middle) for size in sizes) + frame <= limit:
                low = middle
            else:
                high = middle - 1
        room = low
        while True:
            report = whole(room)
            if measure(report) <= limit or room == 0:
                return report
            room = room * 9 // 10  # the blocks break long lines, which `block` counts another way

    def _verdict_means(self, run: QaRun) -> str:
        """The paragraph under the verdict: what the two words mean, how to have a fix checked, and what the report is not."""
        if run.source.pr_number is not None:
            again = f"After a fix, set the label `{self.settings.labels.qa_trigger}` on the pull request again (take it off first when it is still on) to check the new commit."
        elif run.source.tag is not None and self.settings.qa_tag_pattern:
            # Only while tags start runs: a tag checked from the page with `qa_tag_pattern` empty is checked again from there.
            again = "After a fix, the next tag that fits the factory's pattern is checked by itself; or run QA on a commit from the factory's page."
        else:
            again = "After a fix, run QA on the new commit from the factory's page."
        return ("READY: all five roles found this commit fit to release. NOT-READY: at least one did not; its findings are in its section below. "
                f"{again} This is a report, not a review or an approval.")

    def _qa_target(self, run: QaRun) -> str:
        source = run.source
        if source.pr_number is not None:
            return f"on pull request #{source.pr_number}"
        if source.tag is not None:
            return f"on tag {source.tag}"
        return f"on {source.ref}"

    def _prepare_qa(self, run: QaRun, stage: StageRun) -> str:
        """The worktree at the head, the materials the factory makes once for the run (`_materials`), a clean place for the report; the
        task text, with the recipe's `## Never` as the maintainers wrote it. A worktree or materials that cannot be made fail the run."""
        folder, kept, trees = self._folder(run), self._kept(run), self._git()
        try:
            if run.recipe is None:
                run = self._materials(run)
            worktree = trees.qa_path(run.id)
            if not worktree.is_dir():
                worktree = trees.fresh_qa(run.id, run.head, run.source.pr_number)
        except (WorktreeError, GitHubError) as error:
            said = f"{error}" + (f": {error.note}" if getattr(error, "note", "") else "")
            raise NotStarted(MATERIALS_FAILED, self.redact.line(said)) from error
        for name in runner.outputs_of(stage.stage, None):
            self._clear(self._left_in(run, stage.stage) / name)  # what is there after the run is this run's
        never = self._never_of(kept / "recipe.md") if run.recipe else ""
        can_write = self._role(stage.role)[1]
        return briefs.task(stage.stage, self._label(run, stage), folder, kept, None, can_write, trees.clone, worktree, "", self.settings.default_branch, run.head, True, never)

    def _materials(self, run: QaRun) -> QaRun:
        """Once per run, before its first role: the worktree at the head, and under `record/qa/<id>/` what the roles read and cannot
        change: the target, the pull request's or the tag's text, the change and the commits since the base, the checks of the head,
        and the recipe of the default branch. Every text is marked as data. The run on record then knows its base and whether there
        is a recipe."""
        kept, trees, source = self._kept(run), self._git(), run.source
        trees.fresh_qa(run.id, run.head, source.pr_number)
        if source.pr_number is not None:
            text = self.github.pull_request_text(source.pr_number)
            self._write(kept / "pr.md", f"{_INPUT_STARTS}{' '.join(text.title.split())}\n\n{text.body}\n")
            about = {"notice": runner.DATA_MARK, "number": text.number, "author": text.author, "author_type": text.author_type, "draft": text.draft,
                     "base_ref": text.base_ref, "head": text.head, "url": text.url}
            self._write(kept / "pr.json", json.dumps(about, ensure_ascii=False, indent=1) + "\n")
            base = trees.merge_base(run.head)
        elif source.tag is not None:
            text = self.github.tag_text(source.tag)
            self._write(kept / "tag.md", runner.as_data(f"\nTag: {source.tag}\n\n{text.message}\n"))
            pattern = self.settings.qa_tag_pattern
            candidates = sorted((name, sha) for name, sha in trees.tags().items() if not pattern or fnmatch.fnmatchcase(name, pattern))
            nearest = trees.tag_base(run.head, dict(candidates[-QA_TAG_CANDIDATES:]))
            base = nearest[1] if nearest is not None else None
        else:
            base = trees.merge_base(run.head)
        if base is not None:
            self._write(kept / "diff.patch", runner.as_data(trees.qa_diff(base, run.head)))
            self._write(kept / "commits.txt", runner.as_data(trees.qa_commits(base, run.head)))
        self._write(kept / "ci.txt", runner.as_data(self._checks_to_read(run.head)))
        recipe, recipe_note = None, None
        try:
            recipe = trees.recipe()
        except WorktreeError as error:
            recipe_note = str(error)
        if recipe is not None:
            missing = [name for name in RECIPE_HEADINGS if not any(line.strip() == name for line in recipe.splitlines())]
            if missing:  # the form is fixed (section 17.3): a recipe without it is none
                recipe, recipe_note = None, f"the QA recipe `{RECIPE_PATH}` has no {', '.join(f'`{name}`' for name in missing)} heading"
        if recipe_note is not None:
            recipe_note = self.redact.line(f"{recipe_note}; it is not used, and no screen is driven")
            self._say(f"{run.id}: {recipe_note}")
        if recipe is not None:
            self._write(kept / "recipe.md", runner.as_data(recipe))
        target = {"notice": runner.DATA_MARK, "source": to_json(source), "head": run.head, "base": base, "url": source.url, "read_at": _utc(self.now),
                  "recipe": "recipe.md" if recipe is not None else recipe_note or NO_RECIPE}
        self._write(kept / "target.json", json.dumps(target, ensure_ascii=False, indent=1) + "\n")
        run = dataclasses.replace(run, base=base, recipe=recipe is not None)
        self._save(run)
        return run

    def _checks_to_read(self, head: str) -> str:
        """The checks of the head in one line, as the review's `ci.txt` has them; that they could not be read, when they could not."""
        try:
            checks = self._checks_of(head)
        except GitHubError as error:
            return f"The checks of {head} could not be read: {self.redact.line(str(error))}\n"
        failed = f" Failed: {', '.join(checks.failed)}." if checks.failed else ""
        return f"Checks of {head}: {checks.result}. Checks seen: {checks.total}.{failed}\n"

    def _never_of(self, path: Path) -> str:
        """The `## Never` section of the recipe as the factory kept it: what the maintainers say a QA role never does here. Capped and
        redacted; the one text of a person a task carries as a rule and not as data."""
        try:
            text = runner.handed_text(path).removeprefix(runner.as_data(""))
        except NotInForm:
            return ""
        kept, inside, fenced = [], False, False
        for line in text.splitlines():
            if line.startswith(("```", "~~~")):
                fenced = not fenced  # a `# comment` in a block of code, fenced either way, is no heading
            elif not fenced and _SECTION.match(line):
                inside = line.strip() == "## Never"  # the next section ends it; a `###` below it is part of it
                continue
            if inside:
                kept.append(line)
        return self.redact("\n".join(kept).strip())[:NEVER_LIMIT]

    def _mirror_qa(self, run: QaRun) -> None:
        """The QA run on GitHub: on its pull request one comment (`QA is checking <head>.`, the report at the end) and the label
        `qa:checking`, `qa:ready` or `qa:not-ready`, which the newest run of the pull request owns; on a tag's commit one comment with
        the report, at the end. A run from the page writes nothing. Each only when it changed, as `_mirror` does; the report of a tag is
        written down as sent before it goes, since nothing would find it again."""
        source = run.source
        if source.repo != self.settings.repo or source.kind == "page":
            return
        ledger, folder = self._ledger(run), self._kept(run)

        def note(**changes) -> None:
            ledger.update(changes)
            self._write(folder / "mirror.json", json.dumps(ledger, indent=1) + "\n")

        if source.pr_number is not None:
            pr = source.pr_number
            newest = max((one for one in self.state.qa_runs if one.source.pr_number == pr), key=lambda one: (one.created_at, one.id))
            label = self._qa_label(run)
            if newest.id == run.id and ledger.get("label", "") != (label or ""):
                self.github.set_qa_label(pr, label)
                note(label=label or "")
            if run.state in TERMINAL_QA_STATES and ledger.get("text_state") == run.state:
                return  # its last word is on the pull request, and a run that ended says nothing new: the report is not read again
            if run.state == "reported":
                path = folder / "report-github.md"
                if not path.is_file():
                    self._write_reports(run)
                text = runner.handed_text(path)
            else:
                path, text = folder / "qa-comment.md", self._qa_comment(run)
            digest = hashlib.sha256(text.encode()).hexdigest()
            if ledger.get("text_hash") != digest:
                if run.state != "reported":
                    self._write(path, text)
                known = ledger.get("comment_id") or self.github.find_qa_comment(pr, run.id)
                try:
                    comment_id = self.github.upsert_qa_comment(pr, run.id, str(path), known)
                except GitHubError:
                    note(comment_id=None)  # deleted, perhaps: look for it again next tick
                    raise
                note(comment_id=comment_id, text_hash=digest, text_state=run.state)
            elif ledger.get("text_state") != run.state:
                note(text_state=run.state)
        elif source.tag is not None and run.state == "reported" and ledger.get("report") is None:
            path = folder / "report-github.md"
            if not path.is_file():
                self._write_reports(run)
            attempts = int(ledger.get("report_attempts") or 0) + 1
            note(report="sending")
            try:
                self.github.comment_on_commit(run.head, str(path))
            except WriteDeferred:
                note(report=None)  # this one was surely not made
                raise
            except GitHubError as error:
                # Not made, as far as GitHub says; nothing could find it on the commit if it was. Sent again next tick, up to
                # `QA_REPORT_ATTEMPTS` times in all; then the record says so, once, and the report stays on the factory's page.
                said = self.redact.line(str(error))
                if attempts >= QA_REPORT_ATTEMPTS:
                    note(report="failed", report_attempts=attempts, report_error=said)
                    self._warnings.add("github_unreachable")
                    self._say(f"{run.id}: the report was not put on the commit of tag {source.tag} in {attempts} attempts, and is not sent again: {said}")
                    return
                note(report=None, report_attempts=attempts)
                raise
            note(report="sent")

    def _qa_label(self, run: QaRun) -> str | None:
        """The label of the run's pull request: none once it is cancelled."""
        labels = self.settings.labels
        if run.state == "cancelled":
            return None
        if run.state == "reported":
            return labels.of_qa("ready" if run.verdict == "READY" else "not-ready")
        return labels.of_qa("checking")

    def _qa_comment(self, run: QaRun) -> str:
        """The one comment of a QA run on its pull request, before the report takes its place."""
        lines = [_origin(run.id, "status", 1).rstrip("\n"), ""]
        if run.state == "cancelled":
            lines.append(f"QA of {run.head} was cancelled.")
        elif run.state == "needs_attention" and run.attention is not None:
            reason, label = run.attention.reason, self.settings.labels.of_qa("checking")
            lines.append(f"QA of {run.head} stopped: {QA_STOPPED[reason]}. {self._public(run.attention.detail)}")
            lines.append(f"The person who runs the factory sees this on its QA page and resumes or cancels the check there; the label `{label}` stays on until then.")
            lines.append(BEFORE_RESUMING_QA[reason])
        else:
            lines.append(f"QA is checking {run.head}.")
        return "\n".join(lines) + "\n"

    # --- the issue --------------------------------------------------------------------------------------------------

    def _labels(self) -> None:
        wanted = {**to_json(self.settings.labels), "repo": self.settings.repo}
        if self.state.cursor.get("labels") != wanted:
            self.github.ensure_labels(self.settings.labels)
            self._save(cursor={"labels": wanted})

    def _ledger(self, request: Tracked) -> dict:
        try:
            return runner.read_json(self._kept(request) / "mirror.json")
        except NotInForm:
            return {}

    def _mirror(self, request: Request) -> None:
        """The state on the issue: its label, the one status comment, and at the end the report. Each only when it changed."""
        if request.source.kind != "issue" or request.source.repo != self.settings.repo:
            return  # of a repository this process was pointed at before: the same number is another issue here
        issue, ledger, folder = request.source.issue_number, self._ledger(request), self._kept(request)

        def note(**changes) -> None:
            ledger.update(issue=issue, **changes)
            self._write(folder / "mirror.json", json.dumps(ledger, indent=1) + "\n")

        if request.id in self.state.cursor.get("unlabel", []):
            self.github.remove_label(issue, self.settings.labels.approve)
            note(approve_removed_at=self.now)
            self._save(cursor={"unlabel": [one for one in self.state.cursor["unlabel"] if one != request.id]})
        label = self.settings.labels.of_state(request.state)
        if ledger.get("label") != label:
            self.github.set_state_label(issue, label)
            note(label=label)
        text = self._comment(request)
        digest = hashlib.sha256(text.encode()).hexdigest()
        if ledger.get("text_hash") != digest:
            path = folder / "status-comment.md"
            self._write(path, f"{text}\nlatest {_utc(self.now)}\n")
            known = ledger.get("comment_id") or self.github.find_status_comment(issue)
            try:
                comment_id = self.github.upsert_status_comment(issue, str(path), known)
            except GitHubError:
                note(comment_id=None)  # deleted, perhaps: look for it again next tick
                raise
            note(comment_id=comment_id, text_hash=digest)
        if request.state == "done" and ledger.get("report") is None:
            path = folder / "final-report.md"
            self._write(path, self._report(request))
            # Nothing would find a first report again, so "sending" is written before it and it is sent once: not again
            # after an error that may have come after the write, nor when the process dies right here. The status comment
            # above has the pull requests either way.
            note(report="sending")
            try:
                self.github.final_report(issue, str(path))
            except WriteDeferred:
                note(report=None)  # this one was surely not made
                raise
            note(report="sent")

    def _public(self, text: str) -> str:
        """Text for GitHub: without secrets, without this machine's folders, and calling nobody."""
        return _calling_nobody(self.redact(text))

    def _shown(self, text: str) -> tuple[str, int]:
        """The same for a text a person has to see all of: what would be drawn as nothing is a mark. And how many there are."""
        text, hidden = seen(self.redact(text))
        return _calling_nobody(text), hidden

    def _comment(self, request: Request) -> str:
        notes, labels = self._notes.get(request.id, set()), self.settings.labels
        now = {
            "received": "The factory has the request.",
            "intake": "The factory is turning the request into requirements.",
            "planning": "The factory is designing the change and splitting it into pull requests.",
            "plan_check": "Two reviewers are reading the plan.",
            "awaiting_approval": f"The plan is ready and waits for a person: read it below, then set the label `{labels.approve}` "
            "or approve it on the factory's page. Nothing is built before that.",
            "building": self._building_now(request),
            "done": "Every pull request is merged.",
            "needs_attention": "The factory stopped and waits for a person.",
            "cancelled": "The request was cancelled.",
        }[request.state]
        lines = [_origin(request.id, "status", 1), now, "", f"Status: `{request.state}`"]
        if request.attention is not None:
            where = f" in unit {request.attention.unit_id}" if request.attention.unit_id else ""
            lines.append(f"Why: `{request.attention.reason}`{where}. {self._public(request.attention.detail)}")
            lines += [BEFORE_RESUMING[request.attention.reason], "Resume or cancel on the factory's page."]
        if request.state not in TERMINAL_REQUEST_STATES:
            lines += [self._waiting_to_start(run) for run in request.runs if run.status == "starting" and run.note.startswith(WAITS)]
            if _plan_was_dropped(request):
                lines.append(f"The issue's text changed after an earlier plan was ready, so that plan was dropped for a new one. The label `{labels.approve}` "
                             "counts only when it is set after the new plan is ready: an earlier one does not count, so it has to be set again.")
        lost = [event for event in request.events if machine.uncounted(event)]
        if lost:
            where = f", in unit {lost[-1].unit_id}" if lost[-1].unit_id else ""
            lines.append(f"Runs that ended through no fault of their role: {len(lost)}. The last one{where}: {self._public(lost[-1].data['detail'])}.")
        if "approval_too_early" in notes:
            lines.append(f"The label `{labels.approve}` was set before this plan was ready, so it does not count. Take it off and set it again.")
        if "approval_without_permission" in notes:
            lines.append(f"The label `{labels.approve}` was set by someone without write permission here, so it does not count.")
        if "stop_without_permission" in notes:
            lines.append(f"The label `{labels.stop}` was set by someone without write permission here, so it does not count.")
        if "plan_files_changed" in notes:
            lines.append("The files of the plan or of the request's text are not the ones that were checked any more, so nothing was approved. Cancel the request and start it again.")
        if request.edited_after_approval:
            lines.append("The issue's text changed after the approval. The factory goes on with the text that was approved.")
        if "default_branch_mismatch" in self._warnings and request.state not in TERMINAL_REQUEST_STATES:
            lines.append(self._public(f"Nothing is started or merged now: {self._two_bases()}."))
        if self.state.status.default_branch_protected is False and request.state not in TERMINAL_REQUEST_STATES:
            lines.append(f"The branch `{self.settings.default_branch}` has no required check or allows force pushes. Only the factory's own checks guard it.")
        if request.units:
            lines += ["", "| Unit | What | State | Pull request |", "|---|---|---|---|"]
            lines += [f"| {unit.spec.id} | {self._cell(unit.spec.title)} | {unit.state} | {unit.pr.url if unit.pr else ''} |" for unit in request.units]
        elif request.state == "awaiting_approval":
            lines += self._plan_to_read(request)
        return "\n".join(lines) + "\n"

    def _building_now(self, request: Request) -> str:
        """The one sentence of a request that is being built: with units side by side, which ones are in work now."""
        if self.settings.max_parallel_units == 1:
            return "The plan is approved. The pull requests are made one after the other."
        flying = ", ".join(unit.spec.id for unit in machine.units_in_flight(request)) or "none yet"
        return f"The plan is approved. The pull requests are made up to {self.settings.max_parallel_units} at a time; in work now: {flying}."

    @staticmethod
    def _waiting_to_start(run: StageRun) -> str:
        what = f"`{run.stage}` of unit {run.unit_id}" if run.unit_id else f"`{run.stage}`"
        return (f"Waiting for a person: {what} (`{run.role}`) may not start until somebody allows it under Approvals in the Kiro Crew dashboard. "
                "This is not the approval of the plan.")

    def _plan_to_read(self, request: Request) -> list[str]:
        """The plan for the person who approves it, who may read nothing but this comment. It stands in blocks of code: there
        GitHub draws every character, and no comment, tag, link or picture in it works. It is the plan on record, or none."""
        units, hidden = self._shown("\n\n".join(_unit_to_read(spec) for spec in request.plan_units))
        try:
            files = self._plan(self._folder(request))
            if plan_hash(files) != request.plan_hash:
                raise NotInForm("the plan's files are not the ones on record")
            plan, more = self._shown(runner.decoded(files["plan.md"]).removeprefix(runner.as_data("")))
        except NotInForm:
            plan, more = "(The file of the plan cannot be read.)", 0
        lines = [""]
        if hidden + more:
            lines += ["Characters in this plan that are drawn as nothing or turn the direction of the text, and long runs of blanks: "
                      f"{hidden + more}. Each is shown as a mark, such as `[U+202E]` or `[blank x448]`.", ""]
        whole, cut = block(plan, PLAN_EXCERPT)
        lines += [block(units)[0], "", "<details><summary>The plan</summary>", "", whole, "", "</details>", ""]
        if cut:
            lines += ["(The rest is on the factory's page.)", ""]
        return [*lines, "The requirements and the design behind this plan are on the factory's page."]

    def _cell(self, text: str) -> str:
        return literal(self._shown(text)[0])

    def _plain_cell(self, text: str) -> str:
        """One cell of a table on the factory's page, plain Markdown: redacted, its hidden characters marked, and `|` alone escaped,
        as it would end the cell."""
        return " ".join(self._shown(text)[0].split()).replace("|", "\\|")

    def _report(self, request: Request) -> str:
        lines = [_origin(request.id, "report", 1), "Every pull request of this request is merged.", ""]
        lines += [f"- {unit.spec.id}: {self._cell(unit.spec.title)}: {unit.pr.url}" for unit in request.units]
        lines += ["", f"Runs: {len(request.runs)}. {_cost_to_read(request, self.cost_of(request, self.now))}", ""]
        lines += ["| Stage | Unit | Role | Model | Runs |", "|---|---|---|---|---|"]
        seen: dict[tuple, int] = {}
        for run in request.runs:
            key = (run.stage, run.unit_id or "", run.role, run.model)
            seen[key] = seen.get(key, 0) + 1
        lines += [f"| {stage} | {unit} | {role} | {self._public(model)} | {count} |" for (stage, unit, role, model), count in seen.items()]
        return "\n".join(lines) + "\n"

    # --- housekeeping -----------------------------------------------------------------------------------------------

    def _tidy(self) -> None:
        """Take away the worktrees of merged units and of finished requests, once no run lives in them."""
        if not self.settings.repo:
            return
        trees = self._git()
        watched = self.state.cursor.get("watch", [])
        for request_id, unit_id in trees.left():
            request = next((one for one in self.state.requests if one.id == request_id), None)
            unit = next((one for one in request.units if one.spec.id == unit_id), None) if request else None
            if unit is None or not (unit.state == "merged" or request.state in TERMINAL_REQUEST_STATES):
                continue
            if not any(run.unit_id == unit_id and (run.status in LIVE or [request_id, run.id] in watched) for run in request.runs):
                self._guard(f"the worktree of {request_id} {unit_id}", lambda: trees.remove(request_id, unit_id))
        for run_id in trees.left_qa():
            run = next((one for one in self.state.qa_runs if one.id == run_id), None)
            if run is None or run.state not in TERMINAL_QA_STATES:
                continue  # one that waits for a person keeps its code; one nobody knows is not touched
            if not any(one.status in LIVE or [run_id, one.id] in watched for one in run.runs):
                self._guard(f"the worktree of {run_id}", lambda: trees.remove_qa(run_id))

    def _status(self, alive: bool) -> None:
        try:
            pending = len(self.store.inbox())
        except Exception:  # noqa: BLE001 - said when the inbox was read
            pending = self.state.status.inbox_pending
            self._warnings.add("inbox_unreadable")
        if self.github is not None and alive and (self._protection is None or self.now - self._protection[0] >= PROTECTION_EVERY):
            try:
                self._protection = (self.now, self.github.default_branch_protection().protected)
            except StaleState:
                raise
            except Exception as error:  # noqa: BLE001 - the status is the one thing that is written in every tick
                self._warnings.add("github_unreachable")
                self._say(f"the protection of the default branch: {type(error).__name__}: {error}")
        protected = self._protection[1] if self._protection else None
        if protected is False:
            self._warnings.add("default_branch_unprotected")
        if self.token_source == "gh":
            self._warnings.add("token_is_owner_login")
        writes = {} if self._budget is None else {"writes": self._budget.times(self.clock())}
        self._save(cursor=writes, status=FactoryStatus(
            alive=alive, pid=os.getpid() if alive else None, version=self.version, last_tick=self.clock(), gateway_reachable=self._board.reachable,
            approval_mode=self._mode, start_with=self.launcher.start_with, launched_by=self.launched_by, unattended_possible=self._unattended(),
            token_source=self.token_source,
            github_writes_last_hour=self.github.writes_last_hour(self.clock()) if self.github is not None else 0,
            default_branch_protected=protected, github_default_branch=self._goes_into, warnings=tuple(sorted(self._warnings)), inbox_pending=pending,
        ))

    def _unattended(self) -> bool | None:
        """False while the machine asks a person before a run starts or before a tool; None until the first run started, and again
        when the roles are started another way than before."""
        if runner.asks_before_tools(self._mode) or "runs_waiting_for_start_approval" in self._warnings:
            return False
        if self._alone is not None:
            return self._alone
        before = self.state.status
        # A False from when the machine asked before a tool may have been about the tools alone. It does not any more, so nothing
        # is known before the next run starts.
        return before.unattended_possible if self._as_before and not runner.asks_before_tools(before.approval_mode) else None


def _private(folder: Path) -> None:
    """The factory's folders are the owner's alone: what people wrote in issues is in them."""
    folder.mkdir(parents=True, exist_ok=True)
    folder.chmod(0o700)


@contextlib.contextmanager
def _opened(root: Path, folder: Path) -> Iterator[int]:
    """A folder somewhere in the factory's own, made where it is missing, as a descriptor. Each step is opened from the one before
    and none follows a link, so a role that puts one on the way, at any moment, does not lead the factory to another place."""
    root.mkdir(parents=True, exist_ok=True)
    at = os.open(root, os.O_RDONLY | os.O_DIRECTORY)
    try:
        for step in folder.relative_to(root).parts:
            with contextlib.suppress(FileExistsError):
                os.mkdir(step, 0o700, dir_fd=at)
            try:
                below = os.open(step, os.O_RDONLY | os.O_DIRECTORY | os.O_NOFOLLOW, dir_fd=at)
            except OSError as error:
                if error.errno in (errno.ELOOP, errno.ENOTDIR):
                    raise NotInForm(f"{step}, on the way to {folder.name}, is a link or no folder") from None
                raise
            os.close(at)
            at = below
        yield at
    finally:
        os.close(at)


def _in_record(request: Tracked) -> str:
    """The folder of `Resident._kept`, seen from the factory's own: `record/requests/<id>`, or `record/qa/<id>` for a QA run."""
    return f"{RECORD}/{'qa' if isinstance(request, QaRun) else 'requests'}/{request.id}"


def _of_before(request: Tracked) -> bool:
    """Whether a request still is as an earlier version left it: `Resident._take_over` has not been able to take it over. Never a QA
    run: no earlier version had them."""
    taken = getattr(request, "input", None)
    return taken is not None and not taken.body_path.startswith(f"{RECORD}/")


_INPUT_STARTS = runner.as_data("\nTitle: ")
_SECTION = re.compile(r"##?\s")  # a Markdown heading of the first or second level: where a section of the QA recipe begins and the one before ends


def _source_to_read(request: Request) -> str:
    source = {"notice": runner.DATA_MARK, "kind": request.source.kind, "repo": request.source.repo, "issue": request.source.issue_number, "url": request.source.url}
    return json.dumps(source, ensure_ascii=False, indent=1) + "\n"


def _is_the_text(content: bytes, taken: FrozenInput) -> bool:
    """Whether `input.md` holds the text on record and nothing else. A line between the mark and the title would be read by
    the roles and shown to nobody."""
    try:
        text = content.decode("utf-8")
    except UnicodeDecodeError:
        return False
    title, _, body = text.removeprefix(_INPUT_STARTS).partition("\n\n")
    whole = text.startswith(_INPUT_STARTS) and body.endswith("\n") and " ".join(title.split()) == taken.title
    return whole and input_hash(title, body.removesuffix("\n")) == taken.hash


def redactor(root: Path, repo: str) -> Redactor:
    """What takes the secrets, the folders and the account of this machine out of all the factory says."""
    return Redactor(os.environ, ((str(root), "<factory>"), (str(Path.home()), "~")), keep=repo)


def _qa_stage_title(stage: str) -> str:
    """How the report names a QA stage: its plain name, then its id and its role, `Does it work (qa_function, ahk-quality)`."""
    return f"{QA_STAGE_NAMES[stage]} ({stage}, {STAGES[stage]['role']})"


def _bytes(text: str) -> int:
    """How many bytes a text is on disk: what the page's limit counts (`texts.MAX_BYTES`)."""
    return len(text.encode("utf-8"))


def _origin(request_id: str, stage: str, attempt: int) -> str:
    """The two lines every text of the factory on GitHub starts with, and an empty one."""
    return f"Written by the Agent Harness Kit software factory.\nRun: {request_id}/{stage}/{attempt}\n\n"


def _still_found(run: StageRun, note: str) -> str:
    """This note, with the mark of a run that is known only by the first line of its task when the run has it: it stays while the run starts."""
    return f"{note}; {FOUND}" if run.note.endswith(FOUND) else note


def _plan_was_dropped(request: Request) -> bool:
    """Whether the text changed after a plan was ready and no plan was approved since: whoever approved that one has to do it again."""
    kinds = [event.kind for event in request.events]
    return request.approval is None and "plan_check_ready" in kinds and "input_changed" in kinds[kinds.index("plan_check_ready"):]


def _calling_nobody(text: str) -> str:
    return re.sub(r"@(?=[A-Za-z0-9])", "@\u200b", text)


def _unit_to_read(spec: UnitSpec) -> str:
    """One unit of the plan with everything its roles are handed of it."""
    def line(text: str) -> str:
        return text.replace("\n", " ")  # and nothing else: `seen` marks the rest

    after = f"\n    after: {', '.join(spec.depends_on)}" if spec.depends_on else ""
    files = "".join(f"\n    - {line(path)}" for path in spec.files) or " none named"
    done = "".join(f"\n    - {line(one)}" for one in spec.done_when) or " nothing named"
    return f"{spec.id} ({spec.kind}): {line(spec.title)}{after}\n  files:{files}\n  done when:{done}"


def _cost_to_read(request: Request, cost: Cost) -> str:
    """What a request cost, in the words of the factory's page (`costText` and `costNotes` in `ui/src/factory/parts.tsx`). An
    amount that is not known is said to be that, and never shown as 0.00."""
    def amount(value: float, unit: str, about: str = "") -> str:
        return f"less than 0.01 {unit}" if value < 0.01 else f"{about}{value:.2f} {unit}"

    unknown, dollars, amounts, missing = unknown_of(request, cost), cost.cost + cost.estimated, [], []
    if dollars > 0:
        amounts.append(amount(dollars, "US dollars", "about " if cost.estimated else ""))
    if cost.credits > 0:
        amounts.append(amount(cost.credits, "credits"))
    if cost.runs_pending:
        missing.append(f"{_many(cost.runs_pending, 'run is', 'runs are')} still going")
    if unknown.runs:
        missing.append(f"the cost of {_many(unknown.runs, 'run', 'runs')} is not known")
    if unknown.turns:
        missing.append(f"{_many(unknown.turns, 'answer has', 'answers have')} no known amount")
    known = " and ".join(amounts) or "no amount is on record"
    if missing and amounts and "less than" not in known:
        known = f"at least {known}"
    ceiling = " Credits do not count toward the cost ceiling." if unknown.credits_not_in_ceiling else ""
    return f"Cost: {'; '.join([known, *missing])}.{ceiling}"


def _many(count: int, one: str, more: str) -> str:
    return f"{count} {one if count == 1 else more}"


_CLOSING = re.compile(r"(?i)\b(?:fix(?:e[sd])?|close[sd]?|resolve[sd]?)(:?\s+)(?=(?:[\w.-]+/[\w.-]+)?#\d|https?://\S+/issues/\d|GH-\d)")


_HUNK = re.compile(r"^@@ -\d+(?:,\d+)? \+\d+(?:,\d+)? @@")


def _same_change(one: str, other: str) -> bool:
    """Whether two patches against the default branch change it alike: the same files, the same lines taken out and put in, and the
    same lines around them. Where in a file a hunk stands, and which blobs it is between, differ once the default branch moved on
    above the change; anything else that differs is for a reviewer to read."""
    def bare(patch: str) -> list[str]:
        return [_HUNK.sub("@@", line) for line in patch.splitlines() if not line.startswith("index ")]
    return bare(one) == bare(other)


def _no_closing_words(text: str) -> str:
    """`Fixes #42` in a pull request closes the issue at the first of several merges. The number stays, the word goes."""
    return _CLOSING.sub(r"Refs\1", text)


def _utc(at: float) -> str:
    return time.strftime("%Y-%m-%dT%H:%M:%SZ", time.gmtime(at))


# --- the process ------------------------------------------------------------------------------------------------------


class Lease:
    """One resident process per data folder. The lock is the kernel's and goes with the process, however it ends;
    `lease.json` beside it is for people and the page."""

    def __init__(self, root: Path):
        self._root = root
        self._folder = root / RECORD
        self._held: list[int] = []

    def take(self) -> bool:
        """False when another process has it; an `OSError` when the folder cannot be written in."""
        _private(self._root)
        _private(self._folder)
        if not self._lock(self._folder / "lease.lock", os.O_RDWR | os.O_CREAT):
            return False
        try:
            # An earlier version, which may still run, holds this one. Agents can write there: it is taken when it is a
            # file that is there, and is not made.
            free = self._lock(self._root / "lease.lock", os.O_RDONLY)
        except OSError:
            free = True
        if not free:
            self.release()
        return free

    def _lock(self, path: Path, how: int) -> bool:
        handle = os.open(path, how | os.O_NOFOLLOW | os.O_NONBLOCK, 0o600)  # a pipe in its place would be waited for
        try:
            fcntl.flock(handle, fcntl.LOCK_EX | fcntl.LOCK_NB)
        except OSError as error:
            os.close(handle)
            if isinstance(error, BlockingIOError):
                return False
            raise
        self._held.append(handle)
        return True

    def beat(self, now: float) -> None:
        app_store.write_atomic(self._folder / "lease.json", json.dumps({"pid": os.getpid(), "heartbeat": now}) + "\n")

    def release(self) -> None:
        while self._held:
            os.close(self._held.pop())


class Stop:
    """Set by a signal, looked at between two ticks. A flag and short sleeps: a handler may run at any moment, also while
    the main thread holds the lock of a `threading.Event`."""

    def __init__(self):
        self.asked = False

    def __call__(self, *_signal) -> None:
        self.asked = True

    def wait(self, seconds: float) -> None:
        until = time.monotonic() + seconds
        while not self.asked and (rest := until - time.monotonic()) > 0:
            time.sleep(min(rest, 0.5))


def run(resident: Resident, lease: Lease, stop: Stop, log: Callable[[str], None]) -> None:
    """Tick until `stop` is asked for. The tick that runs then is finished first. The housekeeping comes after each tick and is
    taken off the sleep that follows it, so that the next tick comes no later for it."""
    while not stop.asked:
        try:
            lease.beat(resident.clock())
            resident.tick()
        except Exception as error:  # noqa: BLE001 - a tick that cannot even read the state is tried again, and said
            log(resident.redact.line(f"this tick ended early: {type(error).__name__}: {error}"))
        ended = resident.clock()
        try:
            resident.tidy()
        except Exception as error:  # noqa: BLE001 - the same
            log(resident.redact.line(f"the tidying after this tick ended early: {type(error).__name__}: {error}"))
        stop.wait(resident.settings.poll_seconds - min(max(resident.clock() - ended, 0.0), resident.settings.poll_seconds))
    resident.goodbye()


def build(root: Path, repo: str, log: Callable[[str], None], start_with: str = "cli", launched_by: str = "hand") -> Resident:
    """The resident process over the real parts. They are imported here, so this module and its tests need none of them."""
    from .cost import cost_of
    from .disk_store import DiskStore
    from .github import GitHub, run_gh
    from .starts import AppLauncher

    def gh(args: list[str], stdin: bytes, env: dict[str, str]) -> tuple[int, bytes, bytes]:
        """`gh`, with a sign of life before each call: one step of a merge makes ten, and each may take its time. It starts in the
        folder of the record, which is closed to agents, and a git it may start looks for a repository in no folder above."""
        if process is not None:
            process.beat()
        return run_gh(args, stdin, {**env, "GIT_CEILING_DIRECTORIES": str(root)}, store.folder)

    process: Resident | None = None
    store = DiskStore(root)
    if os.path.lexists(root / "state.json"):  # where earlier versions kept the record, and where agents can write
        if not os.path.lexists(store.folder / "state.json"):
            raise ValueError(
                "factory/state.json is where an earlier version kept its record. If the factory ran here before, move it as the README says under "
                "\"Move the factory's record, once\". If it never did, that file is not the factory's: take it away"
            )
        log("factory/state.json is not read: the record is in factory/record")
    state = store.load()
    if state.settings.repo != repo:
        if any(request.state not in TERMINAL_REQUEST_STATES for request in state.requests):
            raise ValueError(f"requests of {state.settings.repo} are still open in this data folder; finish or cancel them first")
        # How far the trigger labels were read is about the repository of before. The rest of the cursor is not: the count of writes
        # and the runs that are watched.
        cursor = {name: value for name, value in state.cursor.items() if name not in ("trigger_since", "trigger_seen")}
        state = dataclasses.replace(state, revision=state.revision + 1, cursor=cursor, settings=dataclasses.replace(state.settings, repo=repo))
        store.save(state)
    github = GitHub(repo, state.settings.labels, state.settings.github_writes_per_hour, run=gh)
    source = github.token_source()

    def hub(settings: Settings) -> GitHubApi | None:
        if source == "none":
            return None
        github.labels, github.budget.per_hour = settings.labels, settings.github_writes_per_hour
        github.new_round()  # a new tick: the default branch's name and the rules of a branch are read once for all of it
        return github

    version = json.loads((Path(__file__).resolve().parents[2] / "app.json").read_text(encoding="utf-8"))["version"]
    process = Resident(
        store, hub, cost_of, AppLauncher(root) if start_with == "app" else runner.SpawnLauncher(), lambda settings, beat: Worktrees(root, settings.repo, settings.default_branch, beat=beat, warn=log),
        root, token_source=source, version=version, log=log, launched_by=launched_by,
    )
    return process


def main(argv: list[str] | None = None) -> int:
    parser = argparse.ArgumentParser(prog="python3 -m factory.resident", description="The software factory's resident process.")
    parser.add_argument("--data", required=True, type=Path, help="the app's data folder, such as <app>/data")
    parser.add_argument("--repo", required=True, help="the GitHub repository the factory works on: owner/name")
    parser.add_argument("--start-with", choices=START_WAYS, default="cli", help="who starts the roles: the kirocrew command (cli, the default), or the app's backend")
    parser.add_argument(
        "--launched-by", choices=LAUNCHERS, default="hand",
        help="who started this process, for the status page: a person (hand, the default), or a login service (launchd, systemd) that `factory.autostart` set up",
    )
    args = parser.parse_args(argv)

    def log(line: str) -> None:
        print(f"{_utc(time.time())} {line}", file=sys.stderr, flush=True)

    if runner.inside_a_session():
        log("start this from a terminal or a login service, not from inside an agent session")
        return 2
    if fcntl is None:
        log("cannot start: the factory does not run on this machine, which has no `fcntl` file locks. macOS and Linux have them")
        return 2
    missing = [name for name in TOOLS if shutil.which(name) is None]
    if missing:
        log(f"cannot start: not found on this process's PATH: {', '.join(missing)}")
        return 2
    if problem := git_problem():
        log(f"cannot start: {problem}")
        return 2
    root = args.data.expanduser().resolve() / "factory"
    if os.pathsep in str(root):  # it stands between two folders in the list of those above which git looks for no repository
        log(f"cannot start: the path of the data folder has a `{os.pathsep}` in it, and git cannot be kept in such a folder. Use another one")
        return 2
    if not in_place(root / RECORD):
        log("the folder `factory` in the data folder, or `record` in it, is a link, and the factory writes in the data folder alone; this one ends")
        return 2
    lease, stop = Lease(root), Stop()
    try:
        free = lease.take()
    except OSError as error:
        log(f"cannot start: the factory's record cannot be written ({error.strerror}). Start this from a terminal or a login service, not from an agent's shell")
        return 2
    if not free:
        log("another resident process works on this data folder; this one ends")
        return 1
    before = {name: signal.signal(name, stop) for name in (signal.SIGINT, signal.SIGTERM)}
    try:
        try:
            resident = build(root, args.repo, log, args.start_with, args.launched_by)
        except Exception as error:  # noqa: BLE001 - every reason not to start is said in one line
            log(f"cannot start: {redactor(root, args.repo).line(str(error))}")
            return 2
        log(f"working on {args.repo}")
        run(resident, lease, stop, log)
        log("stopped")
        return 0
    finally:
        lease.release()
        for name, handler in before.items():
            signal.signal(name, handler)


if __name__ == "__main__":
    sys.exit(main())
