"""The resident process: the one program that moves the factory's requests.

    cd <app>/backend && python3 -m factory.resident --data <app>/data --repo owner/name

It ticks (`Settings.poll_seconds`), and one tick is: the person's actions, what
GitHub says, the runs that ended, the steps code takes itself (open a pull
request, wait for its checks, merge), the stages to start, the mirror on the
issue, the status. Ctrl-C and SIGTERM end it after the tick it is in.

Everything it decides goes through `machine.apply`, and every step is written
down, done, and written down again. The state file is the record: a process
that dies between two of those finds, at its next start, either a step that was
not done, or the thing it did (a run by the first line of its task, a pull
request by its branch, a comment by its mark), and does nothing twice.

A stage run goes `starting` (written before the start; it may wait there for a
person's approval to start, as long as that takes), `running` (from then on the
stage's clock counts), and one of the endings. A run is never stopped from
here: one that timed out is watched, and while it lives nothing else is started
in its request, so no folder ever has two writers.

What it writes, all under `<data>/factory/`: the state through its `Store`;
`lease.lock` and `lease.json`; and per request `requests/<id>/` with the
snapshot of the input, the files the roles leave, the approved copies
(`frozen/`), the findings a stage is sent back with, and `mirror.json` (the
status comment's id and what was last written to the issue).
"""
from __future__ import annotations

import argparse
import dataclasses
import fcntl
import hashlib
import json
import math
import os
import re
import shutil
import signal
import sys
import time
from collections.abc import Callable
from pathlib import Path

import kit
import store as app_store

from . import briefs, machine, runner
from .model import (
    STAGES,
    REQUEST_STATES,
    TERMINAL_REQUEST_STATES,
    Action,
    Event,
    FactoryState,
    FactoryStatus,
    FrozenInput,
    Malformed,
    Outcome,
    Request,
    RunRef,
    Settings,
    Source,
    StageRun,
    Unit,
    from_json,
    to_json,
)
from .ports import CostOf, GitHubApi, GitHubError, IssueInput, LabelEvent, WriteDeferred, input_hash
from .redact import Redactor
from .runner import Launcher, NotInForm, NotStarted, Unsure
from .store import StaleState, Store
from .worktree import Worktrees, WorktreeError

PLAN_FILES = ("requirements.md", "design.md", "design.json", "plan.md", "units.json")
WAITS = "waits for a person to approve its start"  # a run's note while it does: it stays known after a restart
START_GRACE = 90  # seconds after a start whose fate is not known before the board's silence counts as "it never started"
CHECKS_PATIENCE = 4  # stage timeouts that checks which did start may take
PROTECTION_EVERY = 86400
BEAT_EVERY = 30  # seconds inside one tick after which it says again that it lives; the page takes 180 silent ones for the end
PLAN_EXCERPT = 6000
LIVE = ("starting", "running")

# What a person can do before pressing resume, by the reason the factory stopped.
BEFORE_RESUMING = {
    "ci_red_repeatedly": "Read the checks of the pull request. You can add a commit to its branch before you resume.",
    "review_not_ready_twice": "Read the review's findings. When the plan is the problem, cancel and write a new request.",
    "plan_not_ready_twice": "Read the findings on the plan, then make the issue's text clearer.",
    "verify_failed_repeatedly": "Read the verification report.",
    "run_failed_repeatedly": "Check on the factory's status page that Kiro Crew runs and that the kit is installed.",
    "awaiting_tool_approval": "A run waited for an approval nobody gave. Look at Approvals in the Kiro Crew dashboard, then resume.",
    "unattended_not_possible": "This machine asks a person before a role uses a tool, so the factory cannot run alone on it.",
    "cost_ceiling": "Raise the cost ceiling in the factory's settings, or cancel.",
    "merge_failed_repeatedly": "Look at the pull request.",
}


class Later(Exception):
    """This step has to wait for the next tick; nothing changed."""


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
    ):
        self.store = store
        self._hub = hub
        self.cost_of = cost_of
        self.launcher = launcher
        self.root = root.resolve()
        self.clock = clock
        self.redact = redact or Redactor(os.environ)
        self.token_source = token_source
        self.version = version
        self._trees = trees
        self._log = log
        self.state: FactoryState = store.load()
        self.github: GitHubApi | None = None
        self.now = clock()
        self._board = runner.Board(False, False)
        self._mode = ""
        self._warnings: set[str] = set()
        self._notes: dict[str, set[str]] = {}
        self._known: dict[tuple[str, str], float] = {}  # when a run was last seen on a board, for as long as we live
        self._alone: bool | None = None  # whether the run that started last did so without a person
        self._began = self._said_alive = self.now
        self._protection: tuple[float, bool | None] | None = None

    # --- the tick ---------------------------------------------------------------------------------------------------

    def tick(self) -> None:
        self.state = self.store.load()
        self.now = self._said_alive = self.clock()
        self._warnings = set()
        self._notes = {}
        self.github = self._hub(self.settings) if self.settings.repo else None
        self._inbox()
        self.github = self._hub(self.settings) if self.settings.repo else None  # the settings may have changed
        self._board = self.launcher.board()
        self._mode = self.launcher.approval_mode()
        if not self._board.reachable:
            self._warnings.add("gateway_unreachable")
        if self.github is not None:
            self._guard("the trigger label", self._triggers)
            self._each(self._listen)
        self._each(self._collect)
        self._each(self._advance)
        for request in sorted(self._open(), key=lambda one: (one.state != "building", one.created_at)):
            self._guard(request.id, lambda: self._start(self._request(request.id)))
        if self.github is not None:
            self._guard("the labels", self._labels)
            self._each(self._mirror)
        self._guard("the finished worktrees", self._tidy)
        self._status(alive=True)

    def beat(self) -> None:
        """Say in the middle of a long tick (a clone, a slow GitHub) that the process lives. Every step calls it first, and
        git's waits do. It is safe between any two saves: it changes the status and nothing else."""
        now = self.clock()
        if now - self._said_alive >= BEAT_EVERY:
            self._said_alive = now
            self._save(status=dataclasses.replace(self.state.status, alive=True, pid=os.getpid(), last_tick=now))

    def goodbye(self) -> None:
        """The last word of a process that ends in order."""
        self.state = self.store.load()
        self._status(alive=False)

    @property
    def settings(self) -> Settings:
        return self.state.settings

    def _open(self) -> list[Request]:
        return [request for request in self.state.requests if request.state not in TERMINAL_REQUEST_STATES]

    def _request(self, request_id: str) -> Request:
        return next(request for request in self.state.requests if request.id == request_id)

    def _each(self, step: Callable[[Request], None]) -> None:
        """One step for every request, each by itself: a request that cannot be moved never keeps the others from it."""
        for request in self.state.requests:
            self._guard(request.id, lambda: step(self._request(request.id)))

    def _guard(self, what: str, step: Callable[[], None]) -> None:
        self.beat()
        try:
            step()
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

    def _say(self, line: str) -> None:
        self._log(self.redact.line(line))

    def _git(self) -> Worktrees:
        return self._trees(self.settings, self.beat)

    # --- the record -------------------------------------------------------------------------------------------------

    def _save(self, request: Request | None = None, cursor: dict | None = None, **changes) -> None:
        """The state with one request put in its place (or added), saved whole."""
        cursor = {**self.state.cursor, **(cursor or {})}
        if request is not None:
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

    def _apply(self, request: Request, kind: str, who: str, unit_id: str | None = None, **data) -> Request:
        return machine.apply(request, Event(self.now, kind, who, unit_id, data), self.settings)

    def _folder(self, request: Request) -> Path:
        return self.root / "requests" / request.id

    def _write(self, path: Path, text: str) -> None:
        app_store.write_atomic(path, text)

    # --- the person's actions ---------------------------------------------------------------------------------------

    def _inbox(self) -> None:
        try:
            actions = self.store.inbox()
        except Exception as error:  # noqa: BLE001 - an action that cannot be read may come before the others: none is taken now
            self._warnings.add("inbox_unreadable")
            self._say(f"the inbox: {type(error).__name__}: {error}")
            return
        for action in actions:
            self._guard(f"action {action.id}", lambda: self._take(action))

    def _take(self, action: Action) -> None:
        """Do what the person asked, once, and answer what came of it.

        The event an action makes carries the action's id and is saved with the request. A process that died after that
        save finds the action in the inbox again: it is not done a second time, and its answer is the true one. Settings
        make no event; setting the same values again changes nothing.
        """
        def done(request: Request | None = None, **changes) -> None:
            self._save(request, **changes)
            self.store.settle(Outcome(action.id, self.now, True, request.id if request is not None else None, "taken"))

        def refuse(code: str) -> None:
            self.store.settle(Outcome(action.id, self.now, False, action.request_id, code))

        for known in self.state.requests:
            for event in known.events:
                if event.data.get("action") == action.id:
                    if event.kind == "input_changed":
                        return refuse("not_the_text_that_was_planned")
                    return self.store.settle(Outcome(action.id, self.now, True, known.id, "taken"))
        if action.kind == "settings":
            settings = self._changed_settings(action.data)
            return refuse("not_valid") if settings is None else done(settings=settings)
        if action.kind == "create":
            repo = self.settings.repo
            if not repo or action.data.get("repo", repo) != repo:
                return refuse("other_repo")
            title, body = action.data["title"], action.data["body"]
            source = Source("page", repo, None, "", "page", None)
            return done(self._new_request(f"page:{action.id}", source, title, body, input_hash(title, body), "page", {"action": action.id}))
        request = next((one for one in self.state.requests if one.id == action.request_id), None)
        if request is None:
            return refuse("unknown_request")
        if request.state in TERMINAL_REQUEST_STATES:
            return refuse("terminal")
        if action.kind == "cancel":
            return done(self._apply(request, "cancelled", "person:page", action=action.id))
        if action.kind == "resume":
            if request.state != "needs_attention":
                return refuse("not_needs_attention")
            return done(self._apply(request, "resumed", "person:page", action=action.id))
        if request.state != "awaiting_approval":
            return refuse("not_awaiting_approval")
        # The page says which plan the person was looking at. That one is approved or none is.
        approved = self._approve(request, action.by, "page", action.at, None, str(action.data.get("plan_hash") or ""), action=action.id)
        if approved is None:
            return refuse("not_the_text_that_was_planned")
        return refuse("plan_changed") if approved is request else done(approved)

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
        names = [settings.labels.trigger, settings.labels.approve, settings.labels.stop, *(settings.labels.of_state(state) for state in REQUEST_STATES)]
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
            if busy or not event.authorized:
                why = "a request is open" if busy else "set without write permission"
                self._say(f"issue {event.issue}: the trigger label (event {event.event_id}) starts nothing: {why}")
            else:
                try:
                    read = self.github.issue_input(event.issue)
                except GitHubError as error:
                    unread = True
                    self._warnings.add("github_unreachable")
                    self._say(f"issue {event.issue}: it could not be read: {error}")
                    continue
                source = Source("issue", self.settings.repo, event.issue, read.url, event.actor, event.event_id)
                origin = f"issue:{self.settings.repo}:{event.issue}:{event.event_id}"
                data = {"issue": event.issue, "event_id": event.event_id}
                made = self._new_request(origin, source, read.title, read.body, read.hash, event.actor, data)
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
        return dataclasses.replace(request, input=self._snapshot(request, title, body, text_hash, "input"))

    def _snapshot(self, request: Request, title: str, body: str, text_hash: str, into: str) -> FrozenInput:
        """The title and body as a file marked as data: `input/` for the plan, `frozen/` for everything after the approval."""
        _private(self.root / "requests")
        folder = self._folder(request) / into
        self._write(folder / "input.md", runner.as_data(f"\nTitle: {title}\n\n{body}\n"))
        source = {"notice": runner.DATA_MARK, "kind": request.source.kind, "repo": request.source.repo, "issue": request.source.issue_number, "url": request.source.url}
        self._write(folder / "source.json", json.dumps(source, ensure_ascii=False, indent=1) + "\n")
        return FrozenInput(request.title, f"{into}/input.md", text_hash, self.now)

    def _listen(self, request: Request) -> None:
        """The stop label, a changed text, and the approval label of one issue."""
        if request.source.kind != "issue" or request.state in TERMINAL_REQUEST_STATES:
            return
        issue = request.source.issue_number
        stop, ignored = self._first_authorized(self.github.stop_event, issue, math.floor(request.created_at) - 1)
        if stop is not None:
            self._save(self._apply(request, "cancelled", f"person:{stop.actor}", event_id=stop.event_id))
            return
        if ignored:
            self._note(request, "stop_without_permission")
        read = self.github.issue_input(issue)
        if self._follow_the_text(request, read) or request.state != "awaiting_approval":
            return
        event, ignored = self._first_authorized(self.github.approval_event, issue, request.state_since)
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
            return False
        # A stopped request stays stopped and starts over from intake when it is resumed. `state_since` starts over even
        # from intake to intake: a run that read the old text does not count for the new one.
        changed = dataclasses.replace(self._apply(request, "input_changed", "github", hash=read.hash, **data), title=" ".join(read.title.split()), state_since=self.now)
        shutil.rmtree(self._folder(request) / "findings", ignore_errors=True)  # they were about the plan of the old text
        self._save(dataclasses.replace(changed, input=self._snapshot(changed, read.title, read.body, read.hash, "input")))
        return True

    def _approve(self, request: Request, by: str, via: str, at: float, event_id: int | None, plan_hash: str, read: IssueInput | None = None, **data) -> Request | None:
        """The approved request with its frozen copies on disk. None when the issue's text is not the one that was planned
        (the request is back in intake then); the request itself when the approval is not of the plan it holds."""
        if request.source.kind == "issue" and self.github is not None:
            read = read or self.github.issue_input(request.source.issue_number)
            if self._follow_the_text(request, read, **data):
                return None
        folder = self._folder(request)
        if plan_hash != request.plan_hash:
            return request
        if _plan_hash(folder) != request.plan_hash:
            self._note(request, "plan_files_changed")
            return request
        for name in PLAN_FILES:
            self._write(folder / "frozen" / name, (folder / name).read_text(encoding="utf-8"))
        self._write(folder / "frozen/input.md", (folder / request.input.body_path).read_text(encoding="utf-8"))
        frozen = dataclasses.replace(request.input, body_path="frozen/input.md", taken_at=self.now)
        approval = {"by": by, "via": via, "at": at, "event_id": event_id, "input_hash": request.input.hash, "plan_hash": plan_hash}
        who = f"person:{by}" if via == "label" else "person:page"
        try:
            return self._apply(request, "approved", who, approval=approval, frozen=to_json(frozen), **data)
        except machine.IllegalTransition as error:
            self._say(f"{request.id}: an approval was not taken: {error}")
            return request

    # --- the runs ---------------------------------------------------------------------------------------------------

    def _label(self, request: Request, run: StageRun) -> str:
        return runner.label(request.id, run.unit_id, run.stage, run.attempt)

    def _look(self, request: Request, run: StageRun) -> runner.Look:
        run_id = run.ref.id if run.ref is not None else self._board.find(self._label(request, run))
        if run_id is None:
            look = runner.Look(runner.GONE if self._board.complete else runner.UNKNOWN)
        else:
            look = self._board.of(run_id)
        if look.state != runner.UNKNOWN:
            self._known[(request.id, run.id)] = self.now
        return look

    def _unknown_for(self, request: Request, run: StageRun) -> float:
        """Seconds since anything was known of a run, counted from this process's own first tick at the earliest."""
        return self.now - max(self._known.get((request.id, run.id), 0.0), self._began, run.started_at)

    @staticmethod
    def _since(request: Request, unit_id: str | None) -> float:
        return request.state_since if unit_id is None else request.unit(unit_id).state_since

    def _counts(self, request: Request, run: StageRun) -> bool:
        """Whether the run works on the step the request is at: its answer moves the request, its failure counts."""
        return (run.stage, run.unit_id) in machine.stages_of(request) and run.started_at >= self._since(request, run.unit_id)

    def _collect(self, request: Request) -> None:
        for run in request.runs:
            if run.status in LIVE:
                self._follow(self._request(request.id), run)
        watched = [run_id for one, run_id in self.state.cursor.get("watch", []) if one == request.id]
        for run in request.runs:
            if run.id in watched:
                look = self._look(request, run)
                if look.state == runner.WAITING:
                    self._warnings.add("runs_waiting_for_start_approval")
                elif look.state in runner.ALIVE:
                    self._warnings.add("timed_out_run_still_alive")
                else:
                    self._save(cursor={"watch": [one for one in self.state.cursor["watch"] if one != [request.id, run.id]]})

    def _follow(self, request: Request, run: StageRun) -> None:
        """Where one live run stands now, written down; and when it ended, what that means for the request."""
        look = self._look(request, run)
        if run.ref is None and look.state != runner.GONE and look.state != runner.UNKNOWN:
            run = dataclasses.replace(run, ref=RunRef("subagent", self._board.find(self._label(request, run))))
            request = self._with(request, run)
            self._save(request)
        stopped = request.state == "needs_attention"
        counts = self._counts(request, run)
        if look.state == runner.ENDED and look.ending == runner.COMPLETED:
            self._keep_answer(request, run)  # at once: the record is gone in an hour, and a stopped request may wait longer
        if look.state == runner.WAITING and run.status == "starting":
            self._warnings.add("runs_waiting_for_start_approval")
            if run.note != WAITS:
                self._save(self._with(request, run, note=WAITS))
            return
        if look.state == runner.QUEUED and run.status == "starting":
            return
        if stopped:
            return  # its answer is taken when the person resumes
        if run.ref is None and look.state == runner.GONE:
            if self.now - run.started_at < START_GRACE:
                return
            if not counts:
                self._save(self._with(request, run, status="lost", ended_at=self.now, note="it never started"))
                return
            run = dataclasses.replace(run, started_at=self.now)  # written before the second try, like the first
            request = self._with(request, run)
            self._save(request)
            self._spawn(request, run)
            return
        if look.state == runner.UNKNOWN and run.status == "starting":
            if counts and self._unknown_for(request, run) >= self.settings.stage_timeout_seconds:
                self._time_out(request, run, "Kiro Crew does not say whether the run started")
            return
        if run.status == "starting":
            waited = run.note == WAITS
            if look.ending == runner.NOT_APPROVED or (look.state == runner.GONE and waited and not self._in_form(request, run)):
                self._not_approved(request, run, look, counts)
                return
            if look.state != runner.GONE:
                self._alone = not waited
            # The stage's clock starts now. A run launched for an earlier visit of the state keeps its time and never counts.
            run = dataclasses.replace(run, status="running", note="", started_at=self.now if counts else run.started_at)
            request = self._with(request, run)
            self._save(request)
        if look.state in runner.ALIVE:
            if counts and self.now - run.started_at >= self.settings.stage_timeout_seconds:
                self._time_out(request, run, "it did not end in time")
            return
        if not counts:
            ended = {runner.COMPLETED: "finished"}.get(look.ending, "lost" if look.state == runner.GONE else "failed")
            self._save(self._with(request, run, status=ended, ended_at=self.now, note="its answer was not used: the request had moved on"))
            return
        self._ended(request, run, look)

    def _with(self, request: Request, run: StageRun, **changes) -> Request:
        run = dataclasses.replace(run, **changes)
        return dataclasses.replace(request, runs=tuple(run if one.id == run.id else one for one in request.runs))

    def _ended(self, request: Request, run: StageRun, look: runner.Look) -> None:
        note = self.redact.line(look.note)
        if look.state == runner.ENDED and look.ending != runner.COMPLETED:
            if look.ending == runner.NOT_APPROVED:
                self._not_approved(request, run, look, True)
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
                self._fail(request, run, "the run is gone and left no usable output", note, status="lost")
                return
            answer = self.launcher.answer(run.ref.id) or ""
            if runner.says_model_limit(answer):
                self._fail(request, run, "the model's usage limit was reached; it can go on once the limit is reset or another model is set", note)
                return
            self._fail(request, run, str(problem), note)
            return
        except WorktreeError as error:
            if self.now - run.started_at < 2 * self.settings.stage_timeout_seconds:
                raise  # git could not answer: ask again next tick
            self._fail(request, run, str(error), self.redact.line(error.note))
            return
        folder, outputs = self._folder(request), runner.outputs_of(run.stage, run.unit_id)
        if run.stage not in runner.VERDICTS and run.stage != "prepare_pr":
            for name in outputs:
                runner.mark_as_data(folder / name, self._write)
        self._save(self._with(request, run, status="finished", ended_at=self.now, outputs=outputs, note=note or "ended with its outputs in form"))

    def _keep_answer(self, request: Request, run: StageRun) -> None:
        """What a role without a pen answered, as the file its stage leaves."""
        if self._role(run.role)[1]:
            return
        path = self._folder(request) / runner.outputs_of(run.stage, run.unit_id)[0]
        if not path.exists():
            answer = self.launcher.answer(run.ref.id)
            if answer is not None:
                self._write(path, self.redact(runner.report_in(answer, self._label(request, run))))

    def _in_form(self, request: Request, run: StageRun) -> bool:
        try:
            self._check(request, run)
        except (NotInForm, WorktreeError):
            return False
        return True

    def _check(self, request: Request, run: StageRun) -> None:
        """Raises `NotInForm` unless the run left what its stage asks for: the files, and the work they speak of."""
        folder, unit_id = self._folder(request), run.unit_id
        runner.check_form(run.stage, folder, unit_id)
        if unit_id is None:
            return
        unit, trees = request.unit(unit_id), self._git()
        if run.stage in ("implement", "fix", "prepare_pr"):
            problem = trees.work_problem(request.id, unit_id, unit.branch)
            if problem is not None:
                raise NotInForm(problem)
        if run.stage == "prepare_pr":
            named = runner.read_json(folder / f"units/{unit_id}/pr.json")
            if named["branch"] != unit.branch or trees.pushed_head(unit.branch) != named["head"]:
                raise NotInForm("pr.json does not name the commit the pushed branch points at")
        if run.stage == "review" and runner.reviewed_head(folder, unit_id) != unit.pr.head:
            raise NotInForm("the review does not name the pull request's head")

    def _fail(self, request: Request, run: StageRun, why: str, note: str = "", status: str = "failed") -> None:
        """The run ended without a result: the run and what it does to the request, in one save."""
        ended = self._with(request, run, status=status, ended_at=self.now, note=note or why)
        self._save(self._apply(ended, "run_failed", "factory", run.unit_id, detail=f"{run.stage}, attempt {run.attempt}: {why}", run=run.id))

    def _not_approved(self, request: Request, run: StageRun, look: runner.Look, counts: bool) -> None:
        why = "the approval to start the run was not given"
        ended = self._with(request, run, status="blocked_on_approval", ended_at=self.now, note=self.redact.line(look.note) or why)
        if counts:
            ended = self._apply(ended, "run_blocked_on_approval", "factory", run.unit_id, detail=f"{run.stage}, attempt {run.attempt}: {why}", run=run.id)
        self._save(ended)

    def _time_out(self, request: Request, run: StageRun, why: str) -> None:
        """Written down, not stopped. While it lives it is watched, and nothing else starts in its request."""
        if runner.asks_before_tools(self._mode):
            why += f"; the approval mode is {self._mode}, so it may have waited for a person to allow a tool"
        ended = self._with(request, run, status="timed_out", ended_at=self.now, note=why)
        watch = [*self.state.cursor.get("watch", []), [request.id, run.id]]
        self._save(self._apply(ended, "run_timed_out", "clock", run.unit_id, detail=f"{run.stage}, attempt {run.attempt}: {why}", run=run.id), cursor={"watch": watch})

    # --- the steps between the stages -------------------------------------------------------------------------------

    def _advance(self, request: Request) -> None:
        """Move a request on as far as it goes without a role: every step is one save, and one tick may take several."""
        for _ in range(20):
            after = self._step(request)
            if after is None or after is request:
                return
            self._save(after)
            request = after

    def _step(self, request: Request) -> Request | None:
        if request.state in TERMINAL_REQUEST_STATES or request.state in ("needs_attention", "awaiting_approval"):
            return None
        if request.state == "received":
            return self._apply(request, "intake_started", "factory")
        unit = machine.unit_in_flight(request)
        if request.state == "building":
            if unit is None:
                following = machine.next_unit(request)
                return None if following is None else self._apply(request, "unit_started", "factory", following.spec.id)
            if unit.state == "awaiting_ci":
                return self._checks(request, unit)
            if unit.state == "merging":
                return self._merge(request, unit)
        stages = machine.stages_of(request)
        if machine.stages_due(request) or any(run.status in LIVE and (run.stage, run.unit_id) in stages for run in request.runs):
            return None
        folder = self._folder(request)
        if request.state == "intake":
            return self._apply(request, "intake_done", "role:ahk-product")
        if request.state == "planning":
            return self._apply(request, "plan_done", "role:ahk-delivery", units=runner.read_plan(folder), plan_hash=_plan_hash(folder))
        if request.state == "plan_check":
            verdicts = [runner.verdict(stage, folder, None) for stage, _unit in stages]
            if verdicts == ["READY", "READY"]:
                return self._apply(request, "plan_check_ready", "factory")
            self._findings(folder / "findings", [folder / runner.outputs_of(stage, None)[0] for stage, _unit in stages])
            return self._apply(request, "plan_check_not_ready", "factory", detail="the plan was judged NOT-READY")
        unit_id = unit.spec.id
        home = folder / f"units/{unit_id}"
        if unit.state == "designing":
            return self._apply(request, "design_done", "role:ahk-design", unit_id)
        if unit.state in ("implementing", "fixing"):
            return self._apply(request, "implement_done" if unit.state == "implementing" else "fix_done", "role:ahk-developer", unit_id)
        if unit.state == "verifying":
            passed = runner.read_json(home / "verification.json")["passed"] is True
            approved = runner.verdict("security", folder, unit_id) == "APPROVE"
            if passed and approved:
                return self._apply(request, "verify_passed", "factory", unit_id)
            self._findings(home / "findings", ([] if passed else [home / "verification.md", home / "verification.json"]) + ([] if approved else [home / "security.md"]))
            what = " and ".join([*([] if passed else ["the checks did not pass"]), *([] if approved else ["the security review asks for changes"])])
            return self._apply(request, "verify_failed", "factory", unit_id, detail=what)
        if unit.state == "preparing_pr":
            return self._open_pr(request, unit)
        if runner.verdict("review", folder, unit_id) == "READY":
            return self._apply(request, "review_ready", "role:ahk-architecture-reviewer", unit_id, head=unit.pr.head)
        self._findings(home / "findings", [home / "review.md"])
        return self._apply(request, "review_not_ready", "role:ahk-architecture-reviewer", unit_id, head=unit.pr.head, detail="the review says NOT-READY")

    def _findings(self, into: Path, files: list[Path]) -> None:
        """The reasons a step is done again, as a folder of files marked as data; those of the round before are gone."""
        shutil.rmtree(into, ignore_errors=True)
        for path in files:
            self._write(into / path.name, path.read_text(encoding="utf-8"))
            runner.mark_as_data(into / path.name, self._write)

    def _reach(self) -> GitHubApi:
        if self.github is None:
            raise Later
        return self.github

    def _open_pr(self, request: Request, unit: Unit) -> Request:
        """The pull request of a pushed branch: opened once, brought up to date after that."""
        unit_id, home = unit.spec.id, self._folder(request) / f"units/{unit.spec.id}"
        head = runner.read_json(home / "pr.json")["head"]
        run = next(one for one in reversed(request.runs) if one.stage == "prepare_pr" and one.unit_id == unit_id)
        title, body = home / "pull-request/title.txt", home / "pull-request/body.md"
        self._write(title, self._public((home / "pr-title.txt").read_text(encoding="utf-8").strip()) + "\n")
        issue = f"Issue: {request.source.url}\n" if request.source.kind == "issue" else ""
        said = _no_closing_words(self._public((home / "pr-body.md").read_text(encoding="utf-8").strip()))
        self._write(body, f"{_origin(request.id, 'prepare_pr', run.attempt)}Request: {request.id}\n{issue}\n{said}\n")
        try:
            known = self._reach().find_pr(unit.branch)
            if known is None:
                known = self.github.create_pr(unit.branch, str(title), str(body), True)
            else:
                known = self.github.edit_pr(known.number, str(title), str(body))
        except GitHubError as error:
            if self.now - max(run.ended_at or self.now, request.updated_at) < self.settings.stage_timeout_seconds:
                raise
            self._say(f"{request.id}: {error}")
            return self._apply(request, "run_failed", "factory", unit_id, detail="prepare_pr: GitHub does not take the pull request")
        return self._apply(request, "pr_ready", "factory", unit_id, number=known.number, url=known.url, head=head, draft=known.draft)

    def _checks(self, request: Request, unit: Unit) -> Request | None:
        found = self._reach().checks(unit.pr.head)
        waited, limit = self.now - unit.state_since, self.settings.stage_timeout_seconds
        result, why = found.result, "a check is red"
        if result == "pending" and found.total == 0 and waited >= limit:
            result, why = "red", "no check ran"
        elif result == "pending" and waited >= CHECKS_PATIENCE * limit:
            result, why = "red", "the checks did not end"
        if result == "pending":
            return None
        home = self._folder(request) / f"units/{unit.spec.id}"
        names = "".join(f"- failed: {name}\n" for name in found.failed)
        self._write(home / "ci.txt", runner.as_data(f"Checks of {found.head}: {result}, {found.total} in all. {why if result == 'red' else ''}\n{names}"))
        if result == "green":
            return self._apply(request, "ci_green", "github", unit.spec.id, head=found.head)
        self._findings(home / "findings", [home / "ci.txt"])
        return self._apply(request, "ci_red", "github", unit.spec.id, head=found.head, detail=why)

    def _merge(self, request: Request, unit: Unit) -> Request | None:
        """Code merges, and only the head that was green and READY. The state got here by those two; both are looked at again."""
        def refused(why: str) -> Request:
            return self._apply(request, "merge_failed", "factory", unit.spec.id, detail=why)

        hub, number, head = self._reach(), unit.pr.number, unit.pr.head
        late = self.now - unit.state_since >= self.settings.stage_timeout_seconds
        try:
            now = hub.pr(number)
            if now.head != head:
                return refused("the pull request has another head than the one that was green and READY")
            if now.merged_sha is None:
                checks = hub.checks(head).result
                if checks != "green":
                    return refused("the checks are not green any more") if checks == "red" or late else None
                if now.draft:
                    hub.mark_ready(number)
                answer = hub.merge(number, head, self.settings.merge_method)
                if answer.result != "merged":
                    return refused("the head moved before the merge" if answer.result == "other_head" else "GitHub says the pull request cannot be merged")
                sha = answer.sha
            else:
                sha = now.merged_sha
        except GitHubError as error:
            if not late:
                raise
            self._say(f"{request.id}: {error}")
            return refused("GitHub does not merge the pull request")
        return self._apply(request, "merged", "github", unit.spec.id, head=head, sha=sha)

    # --- starting a stage -------------------------------------------------------------------------------------------

    def _role(self, role: str) -> tuple[str, bool, bool]:
        """(model, can write files, has a shell), read from the role's own file every time."""
        spec = json.loads((kit.kit_dir() / f"{role}.json").read_text(encoding="utf-8"))
        return self.settings.role_models.get(role) or spec["model"], "fs_write" in spec["tools"], "execute_bash" in spec["tools"]

    def _start(self, request: Request) -> None:
        if self.github is None or (request.approval is None and request.input is None):
            return  # without GitHub nothing could be finished (the status says there is no token); without a snapshot there is nothing to read
        for stage, unit_id in machine.stages_due(request):
            request = self._request(request.id)
            if (stage, unit_id) not in machine.stages_due(request) or self._blocked(request, unit_id):
                return
            if self._alive_runs() >= self.settings.max_parallel_runs:
                return
            cost, ceiling = self.cost_of(request, self.now), self.settings.cost_ceiling_usd
            if cost.cost + cost.estimated >= ceiling:
                self._save(self._apply(request, "cost_ceiling_reached", "factory", detail=f"{cost.cost + cost.estimated:.2f} of {ceiling:.2f} US dollars are spent"))
                return
            role = STAGES[stage]["role"]
            model, _can_write, shell = self._role(role)
            if shell and runner.asks_before_tools(self._mode):
                why = f"{stage}: {role} uses a shell and the approval mode is {self._mode}"
                self._save(self._apply(request, "unattended_not_possible", "factory", unit_id, detail=why))
                return
            attempt = 1 + max((run.attempt for run in request.runs if (run.stage, run.unit_id) == (stage, unit_id)), default=0)
            run = StageRun(f"{unit_id or '-'}:{stage}:{attempt}", stage, role, model, unit_id, attempt, "starting", None, self.now, None, (), "")
            request = dataclasses.replace(request, runs=(*request.runs, run))
            self._save(request)
            self._spawn(request, run)

    def _spawn(self, request: Request, run: StageRun) -> None:
        """Start a run that is written down already."""
        try:
            task = self._prepare(request, run)
            run_id = self.launcher.start(run.role, run.model, task)
        except Unsure:
            self._say(f"{request.id}: {run.id} may have started; the next tick looks for it")
            return
        except NotStarted as error:
            self._fail(request, run, str(error), self.redact.line(error.note))
            return
        except WorktreeError as error:
            self._fail(request, run, str(error), self.redact.line(error.note))
            return
        self._save(self._with(request, run, ref=RunRef("subagent", run_id)))

    def _prepare(self, request: Request, run: StageRun) -> str:
        """The folder of code, the files the stage reads that code makes, a clean place for what it leaves; the task text."""
        folder, trees, unit_id = self._folder(request), self._git(), run.unit_id
        worktree, branch, head = None, "", ""
        if unit_id is not None:
            if _plan_hash(folder / "frozen") != request.approval.plan_hash:
                raise NotStarted("the copies of the approved plan were changed")
            unit = request.unit(unit_id)
            branch, home = unit.branch, folder / f"units/{unit_id}"
            begun = any(one.unit_id == unit_id and one.ref is not None for one in request.runs)
            worktree = (trees.existing if begun else trees.fresh)(request.id, unit_id, branch)
            spec = {"notice": runner.DATA_MARK, **to_json(unit.spec)}
            self._write(home / "unit.json", json.dumps(spec, ensure_ascii=False, indent=1) + "\n")
            head = unit.pr.head if run.stage == "review" else ""
            if run.stage in ("security", "review"):
                self._write(home / "diff.patch", runner.as_data(trees.diff(request.id, unit_id, head or None)))
        elif briefs.BRIEFS[run.stage].where == "clone":
            trees.refresh()
        for name in runner.outputs_of(run.stage, unit_id):
            path = folder / name
            path.parent.mkdir(parents=True, exist_ok=True)
            path.unlink(missing_ok=True)  # what is there after the run is this run's
        can_write = self._role(run.role)[1]
        return briefs.task(run.stage, self._label(request, run), folder, unit_id, can_write, trees.clone, worktree, branch, self.settings.default_branch, head)

    def _alive_runs(self) -> int:
        """Runs that use the machine now. One that waits to be started for a request that moved on does not."""
        count = 0
        watched = self.state.cursor.get("watch", [])
        for request in self.state.requests:
            for run in request.runs:
                if run.status in LIVE:
                    count += self._counts(request, run) or self._look(request, run).state != runner.WAITING
                elif [request.id, run.id] in watched:
                    count += self._look(request, run).state in (runner.RUNNING, runner.UNKNOWN)
        return count

    def _blocked(self, request: Request, unit_id: str | None) -> bool:
        """Whether a run that no longer counts still lives in this request. Nothing starts beside it: it could write where
        the new one writes. When it stays, every stage timeout that passes counts as one more run without an answer."""
        watched = [run_id for one, run_id in self.state.cursor.get("watch", []) if one == request.id]
        others = [run for run in request.runs if run.id in watched or (run.status in LIVE and not self._counts(request, run))]
        looks = [self._look(request, run).state for run in others]
        if not any(state in runner.ALIVE for state in looks):
            return False
        if runner.WAITING in looks:
            return True  # a person has it in hand, for as long as they like; the status says so
        if self.now - request.updated_at >= self.settings.stage_timeout_seconds:
            self._save(self._apply(request, "run_timed_out", "clock", unit_id, detail="an earlier run is still alive, so nothing was started in its place"))
        return True

    # --- the issue --------------------------------------------------------------------------------------------------

    def _labels(self) -> None:
        wanted = to_json(self.settings.labels)
        if self.state.cursor.get("labels") != wanted:
            self.github.ensure_labels(self.settings.labels)
            self._save(cursor={"labels": wanted})

    def _ledger(self, request: Request) -> dict:
        try:
            data = json.loads((self._folder(request) / "mirror.json").read_text(encoding="utf-8"))
        except (OSError, ValueError):
            return {}
        return data if isinstance(data, dict) else {}

    def _mirror(self, request: Request) -> None:
        """The state on the issue: its label, the one status comment, and at the end the report. Each only when it changed."""
        if request.source.kind != "issue":
            return
        issue, ledger, folder = request.source.issue_number, self._ledger(request), self._folder(request)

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
        text = self.redact(text)
        for path, shown in ((str(self.root), "<factory>"), (str(Path.home()), "~")):
            text = text.replace(path, shown)
        return re.sub(r"@(?=[A-Za-z0-9])", "@\u200b", text)

    def _comment(self, request: Request) -> str:
        notes, labels = self._notes.get(request.id, set()), self.settings.labels
        now = {
            "received": "The factory has the request.",
            "intake": "The factory is turning the request into requirements.",
            "planning": "The factory is designing the change and splitting it into pull requests.",
            "plan_check": "Two reviewers are reading the plan.",
            "awaiting_approval": f"The plan is ready and waits for a person: read it below, then set the label `{labels.approve}` "
            "or approve it on the factory's page. Nothing is built before that.",
            "building": "The plan is approved. The pull requests are made one after the other.",
            "done": "Every pull request is merged.",
            "needs_attention": "The factory stopped and waits for a person.",
            "cancelled": "The request was cancelled.",
        }[request.state]
        lines = [_origin(request.id, "status", 1), now, "", f"Status: `{request.state}`"]
        if request.attention is not None:
            where = f" in unit {request.attention.unit_id}" if request.attention.unit_id else ""
            lines.append(f"Why: `{request.attention.reason}`{where}. {self._public(request.attention.detail)}")
            lines += [BEFORE_RESUMING[request.attention.reason], "Resume or cancel on the factory's page."]
        if "approval_too_early" in notes:
            lines.append(f"The label `{labels.approve}` was set before this plan was ready, so it does not count. Take it off and set it again.")
        if "approval_without_permission" in notes:
            lines.append(f"The label `{labels.approve}` was set by someone without write permission here, so it does not count.")
        if "stop_without_permission" in notes:
            lines.append(f"The label `{labels.stop}` was set by someone without write permission here, so it does not count.")
        if "plan_files_changed" in notes:
            lines.append("The plan's files are not the ones that were checked any more, so nothing was approved. Cancel the request and start it again.")
        if request.edited_after_approval:
            lines.append("The issue's text changed after the approval. The factory goes on with the text that was approved.")
        if self.state.status.default_branch_protected is False and request.state not in TERMINAL_REQUEST_STATES:
            lines.append(f"The branch `{self.settings.default_branch}` has no required check or allows force pushes. Only the factory's own checks guard it.")
        if request.units:
            lines += ["", "| Unit | What | State | Pull request |", "|---|---|---|---|"]
            lines += [f"| {unit.spec.id} | {self._cell(unit.spec.title)} | {unit.state} | {unit.pr.url if unit.pr else ''} |" for unit in request.units]
        elif request.state == "awaiting_approval":
            lines += ["", "| Unit | What | Done when |", "|---|---|---|"]
            lines += [f"| {spec.id} | {self._cell(spec.title)} | {self._cell('; '.join(spec.done_when))} |" for spec in request.plan_units]
            plan = self._public((self._folder(request) / "plan.md").read_text(encoding="utf-8").removeprefix(runner.as_data("")))
            cut = "" if len(plan) <= PLAN_EXCERPT else "\n\n(The rest is on the factory's page.)"
            lines += ["", "<details><summary>The plan</summary>", "", plan[:PLAN_EXCERPT].replace("</details>", "") + cut, "", "</details>"]
        return "\n".join(lines) + "\n"

    def _cell(self, text: str) -> str:
        return self._public(" ".join(text.split())).replace("|", "\\|")

    def _report(self, request: Request) -> str:
        cost = self.cost_of(request, self.now)
        about = "about " if cost.estimated else ""
        lines = [_origin(request.id, "report", 1), "Every pull request of this request is merged.", ""]
        lines += [f"- {unit.spec.id}: {self._cell(unit.spec.title)}: {unit.pr.url}" for unit in request.units]
        lines += ["", f"Runs: {len(request.runs)}. Cost: {about}{cost.cost + cost.estimated:.2f} US dollars.", ""]
        lines += ["| Stage | Unit | Role | Model | Runs |", "|---|---|---|---|---|"]
        seen: dict[tuple, int] = {}
        for run in request.runs:
            key = (run.stage, run.unit_id or "", run.role, run.model)
            seen[key] = seen.get(key, 0) + 1
        lines += [f"| {stage} | {unit} | {role} | {model} | {count} |" for (stage, unit, role, model), count in seen.items()]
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

    def _status(self, alive: bool) -> None:
        try:
            pending = len(self.store.inbox())
        except Exception:  # noqa: BLE001 - said when the inbox was read
            pending = self.state.status.inbox_pending
            self._warnings.add("inbox_unreadable")
        if self.github is not None and alive and (self._protection is None or self.now - self._protection[0] >= PROTECTION_EVERY):
            try:
                self._protection = (self.now, self.github.default_branch_protection().protected)
            except GitHubError:
                self._warnings.add("github_unreachable")
        protected = self._protection[1] if self._protection else None
        if protected is False:
            self._warnings.add("default_branch_unprotected")
        if self.token_source == "gh":
            self._warnings.add("token_is_owner_login")
        self._save(status=FactoryStatus(
            alive=alive, pid=os.getpid() if alive else None, version=self.version, last_tick=self.now, gateway_reachable=self._board.reachable,
            approval_mode=self._mode, unattended_possible=self._unattended(), token_source=self.token_source,
            github_writes_last_hour=self.github.writes_last_hour(self.now) if self.github is not None else 0,
            default_branch_protected=protected, warnings=tuple(sorted(self._warnings)), inbox_pending=pending,
        ))

    def _unattended(self) -> bool | None:
        """False while the machine asks a person before a run starts or before a tool; None until the first run started."""
        if runner.asks_before_tools(self._mode) or "runs_waiting_for_start_approval" in self._warnings:
            return False
        return self.state.status.unattended_possible if self._alone is None else self._alone


def _private(folder: Path) -> None:
    """The factory's folders are the owner's alone: what people wrote in issues is in them."""
    folder.mkdir(parents=True, exist_ok=True)
    folder.chmod(0o700)


def _plan_hash(folder: Path) -> str:
    """The hash of the plan files as they are, names and bytes."""
    whole = hashlib.sha256()
    for name in PLAN_FILES:
        data = (folder / name).read_bytes()
        whole.update(f"{name}\n{len(data)}\n".encode() + data)
    return whole.hexdigest()


def _origin(request_id: str, stage: str, attempt: int) -> str:
    """The two lines every text of the factory on GitHub starts with, and an empty one."""
    return f"Written by the Agent Harness Kit software factory.\nRun: {request_id}/{stage}/{attempt}\n\n"


_CLOSING = re.compile(r"(?i)\b(?:fix(?:e[sd])?|close[sd]?|resolve[sd]?)(:?\s+)(?=(?:[\w.-]+/[\w.-]+)?#\d|https?://\S+/issues/\d|GH-\d)")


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
        self._handle = None

    def take(self) -> bool:
        _private(self._root)
        handle = open(self._root / "lease.lock", "a", encoding="utf-8")
        try:
            fcntl.flock(handle, fcntl.LOCK_EX | fcntl.LOCK_NB)
        except OSError:
            handle.close()
            return False
        self._handle = handle
        return True

    def beat(self, now: float) -> None:
        app_store.write_atomic(self._root / "lease.json", json.dumps({"pid": os.getpid(), "heartbeat": now}) + "\n")

    def release(self) -> None:
        if self._handle is not None:
            self._handle.close()
            self._handle = None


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
    """Tick until `stop` is asked for. The tick that runs then is finished first."""
    while not stop.asked:
        lease.beat(resident.clock())
        try:
            resident.tick()
        except Exception as error:  # noqa: BLE001 - a tick that cannot even read the state is tried again, and said
            log(resident.redact.line(f"this tick ended early: {type(error).__name__}: {error}"))
        stop.wait(resident.settings.poll_seconds)
    resident.goodbye()


def build(root: Path, repo: str, log: Callable[[str], None]) -> Resident:
    """The resident process over the real parts. They are imported here, so this module and its tests need none of them."""
    from .cost import cost_of
    from .disk_store import DiskStore
    from .github import GitHub

    store = DiskStore(root)
    state = store.load()
    if state.settings.repo != repo:
        if any(request.state not in TERMINAL_REQUEST_STATES for request in state.requests):
            raise ValueError(f"requests of {state.settings.repo} are still open in this data folder; finish or cancel them first")
        state = dataclasses.replace(state, revision=state.revision + 1, settings=dataclasses.replace(state.settings, repo=repo))
        store.save(state)
    github = GitHub(repo, state.settings.labels, state.settings.github_writes_per_hour)
    source = github.token_source()

    def hub(settings: Settings) -> GitHubApi | None:
        if source == "none":
            return None
        github.labels, github.budget.per_hour = settings.labels, settings.github_writes_per_hour
        return github

    version = json.loads((Path(__file__).resolve().parents[2] / "app.json").read_text(encoding="utf-8"))["version"]
    return Resident(
        store, hub, cost_of, runner.SpawnLauncher(), lambda settings, beat: Worktrees(root, settings.repo, settings.default_branch, beat=beat),
        root, token_source=source, version=version, log=log,
    )


def main(argv: list[str] | None = None) -> int:
    parser = argparse.ArgumentParser(prog="python3 -m factory.resident", description="The software factory's resident process.")
    parser.add_argument("--data", required=True, type=Path, help="the app's data folder, such as <app>/data")
    parser.add_argument("--repo", required=True, help="the GitHub repository the factory works on: owner/name")
    args = parser.parse_args(argv)

    def log(line: str) -> None:
        print(f"{_utc(time.time())} {line}", file=sys.stderr, flush=True)

    if runner.inside_a_session():
        log("start this from a terminal or a login service, not from inside an agent session")
        return 2
    root = args.data.expanduser().resolve() / "factory"
    lease, stop = Lease(root), Stop()
    if not lease.take():
        log("another resident process works on this data folder; this one ends")
        return 1
    before = {name: signal.signal(name, stop) for name in (signal.SIGINT, signal.SIGTERM)}
    try:
        try:
            resident = build(root, args.repo, log)
        except Exception as error:  # noqa: BLE001 - every reason not to start is said in one line
            log(f"cannot start: {Redactor(os.environ).line(str(error))}")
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
