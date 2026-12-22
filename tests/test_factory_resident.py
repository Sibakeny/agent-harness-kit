"""The resident process, from a label to the last merge, with nothing real behind it.

The store, GitHub and the cost are the fakes of the contract (`MemoryStore`, `FakeGitHub`, `zero_cost`); `kirocrew`
is `Host`, a function that answers like the command does and plays the roles; git is `Trees`, except in the one test
that goes through a real repository in a temporary folder. The clock is a number the tests move.
"""
from __future__ import annotations

import dataclasses
import json
import os
import signal
import subprocess
import tempfile
import unittest
from pathlib import Path
from unittest import mock

import backend_path  # noqa: F401

import kit
from factory import api, resident, runner
from factory.disk_store import DiskStore
from factory.model import STAGES, Action, Cost, Settings, empty_state
from factory.ports import MIRROR_WRITES, STATE_MOVING_WRITES, BranchProtection, FakeGitHub, GitHubError, zero_cost
from factory.redact import Redactor
from factory.store import MemoryStore
from factory.worktree import BEAT_SECONDS, Worktrees, WorktreeError

T0 = 1798000000.0
REPO = "example-org/example-app"
UNITS = [
    {"id": "u1", "title": "TITLE-OF-U1 the store", "kind": "code", "slug": "store", "depends_on": [], "files": ["FILE-OF-U1.py"], "done_when": ["DONE-WHEN-OF-U1"]},
    {"id": "u2", "title": "TITLE-OF-U2 the page", "kind": "ui", "slug": "page", "depends_on": ["u1"], "files": ["FILE-OF-U2.tsx"], "done_when": ["DONE-WHEN-OF-U2"]},
]
WHOLE_WAY = [
    "-/intake/1", "-/design_plan/1", "-/split/1", "-/plan_check_product/1", "-/plan_check_architecture/1",
    "u1/implement/1", "u1/verify/1", "u1/security/1", "u1/prepare_pr/1", "u1/review/1",
    "u2/design/1", "u2/implement/1", "u2/verify/1", "u2/security/1", "u2/prepare_pr/1", "u2/review/1",
]
NO_PEN = ("ahk-product-lead", "ahk-architecture-reviewer", "ahk-devsecops")


class Crash(BaseException):
    """The process dies here. Not an Exception, so nothing in the resident process can catch it."""


class Host:
    """`kirocrew`, as the launcher sees it: `spawn run --async`, `spawn list`, `config get`, and the record folders."""

    def __init__(self, world: World):
        self.world = world
        self.records = world.folder / "subagents"
        self.records.mkdir()
        self.runs: dict[str, dict] = {}
        self.commands: list[list[str]] = []
        self.mode = "auto"
        self.asks_to_start = False
        self.down = False
        self.scripts: dict[str, list] = {}  # "<unit or ->/<stage>" -> what its next runs do instead of their work

    def __call__(self, argv) -> tuple[int, str, str]:
        argv = list(argv)
        self.commands.append(argv)
        if argv[1:3] == ["config", "get"]:
            return 0, f"{self.mode}\n", ""
        if self.down:
            return 1, "", "Error: gateway not running\n"
        if argv[1:3] == ["spawn", "list"]:
            lines = [self._row(run_id, run) for run_id, run in self.runs.items() if run["listed"]]
            return 0, "\n".join(lines or ["No subagents running"]) + "\n", ""
        assert argv[1:4] == ["spawn", "run", "--async"], argv
        self.world.point("before a start")
        run_id = f"{len(self.runs) + 1:016x}"
        self.runs[run_id] = {"role": argv[5], "model": argv[7], "task": argv[8], "state": "waiting" if self.asks_to_start else "running", "why": "", "listed": True}
        if not self.asks_to_start:
            self._record(run_id, "state.json", {"task": argv[8], "pid": os.getpid()})
        self.world.point("after a start")
        return 0, f"Spawned subagent {run_id}: {argv[8]}\n", ""

    @staticmethod
    def _row(run_id: str, run: dict) -> str:
        icon = {"waiting": "🔐", "running": "⏳", "completed": "✅", "failed": "❌", "stopped": "⏹"}[run["state"]]
        note = {"waiting": "  — waiting for spawn approval", "failed": f" (failed: {run['why']})"}.get(run["state"], "")
        return f"  {icon} {run_id}  {run['task'].replace(chr(10), chr(92) + 'x0a')[:60]}{note}"

    def _record(self, run_id: str, name: str, data: dict | str) -> None:
        folder = self.records / run_id
        folder.mkdir(exist_ok=True)
        (folder / name).write_text(data if isinstance(data, str) else json.dumps(data), encoding="utf-8")

    def start_waiting(self) -> None:
        """The person approves every start that waits."""
        for run_id, run in self.runs.items():
            if run["state"] == "waiting":
                run["state"] = "running"
                self._record(run_id, "state.json", {"task": run["task"], "pid": os.getpid()})

    def forget(self, run_id: str) -> None:
        self.runs[run_id]["listed"] = False
        for path in (self.records / run_id).glob("*"):
            path.unlink()

    def fail(self, run_id: str, why: str) -> None:
        self.runs[run_id].update(state="failed", why=why)
        self._record(run_id, "tombstone.json", {"cause": "refused", "detail": why, "outcome": "failed"})

    def complete(self, run_id: str, answer: str) -> None:
        self.runs[run_id]["state"] = "completed"
        self._record(run_id, "result.txt", answer)
        self._record(run_id, "tombstone.json", {"cause": "delivered", "detail": "", "outcome": "completed"})

    def label(self, run_id: str) -> str:
        return self.runs[run_id]["task"].split("\n", 1)[0].removeprefix("Factory run: ").split("/", 1)[1]

    def labels(self) -> list[str]:
        return [self.label(run_id) for run_id in self.runs]

    def last(self) -> str:
        return list(self.runs)[-1]

    def work(self) -> None:
        """Every run that works ends: with what its script says, else with the good outputs of its stage."""
        for run_id, run in self.runs.items():
            if run["state"] != "running" or not run["listed"]:
                continue
            step = self.label(run_id).rsplit("/", 1)[0]
            script = self.scripts.get(step)
            act = script.pop(0) if script else "good"
            if act == "good":
                self.complete(run_id, self.world.play(run_id))
            elif callable(act):
                act(run_id)
            elif act != "hang":
                self.fail(run_id, act)


class Trees:
    """The factory's worktrees without git. It lives in the world, like the disk, and outlasts a resident process."""

    def __init__(self, world: World):
        self.world = world
        self.clone = world.root / "repos/example-org__example-app"
        self.made: list[tuple[str, str]] = []
        self.there: set[tuple[str, str]] = set()
        self.heads: dict[str, str] = {}  # what is pushed
        self.problem: str | None = None

    def refresh(self) -> Path:
        return self.clone

    def fresh(self, request_id: str, unit_id: str, branch: str) -> Path:
        self.world.point("before a worktree")
        self.made.append((unit_id, "after " + " ".join(f"#{number}" for number, pr in self.world.hub.prs.items() if pr.merged_sha)))
        self.there.add((request_id, unit_id))
        self.world.point("after a worktree")
        return self.world.root / "worktrees" / request_id / unit_id

    def existing(self, request_id: str, unit_id: str, branch: str) -> Path:
        if (request_id, unit_id) not in self.there:
            raise WorktreeError("the unit's worktree is not there any more")
        return self.world.root / "worktrees" / request_id / unit_id

    def work_problem(self, request_id: str, unit_id: str, branch: str) -> str | None:
        return self.problem

    def pushed_head(self, branch: str) -> str | None:
        return self.heads.get(branch)

    def diff(self, request_id: str, unit_id: str, head: str | None = None) -> str:
        return "diff --git a/x b/x\n"

    def remove(self, request_id: str, unit_id: str) -> bool:
        self.there.discard((request_id, unit_id))
        return True

    def left(self) -> list[tuple[str, str]]:
        return sorted(self.there)

    def commit(self, request_id: str, unit_id: str, branch: str, stage: str) -> None:
        pass

    def push(self, request_id: str, unit_id: str, branch: str) -> str:
        self.heads[branch] = f"{len(self.world.pushes) + 1:040x}"
        return self.heads[branch]


class Store(MemoryStore):
    """`MemoryStore` with a place to die before and after every write."""

    def __init__(self, world: World, state):
        super().__init__(state)
        self._world = world

    def save(self, state) -> None:
        self._world.point("before a save")
        super().save(state)
        self._world.point("after a save")

    def settle(self, outcome) -> None:
        self._world.point("before a settle")
        super().settle(outcome)
        self._world.point("after a settle")


class Hub(FakeGitHub):
    """`FakeGitHub` with a place to die around every write, and an error it can be told to answer with."""

    world: World
    broken: tuple[str, ...] = ()

    def _write(self, what, target, detail) -> None:
        if what in self.broken:
            raise GitHubError(f"{what}: HTTP 502")
        super()._write(what, target, detail)

    def merge(self, number, head, method):
        result = super().merge(number, head, method)
        if result.result == "merged":
            self.world.trees.merged(number) if hasattr(self.world.trees, "merged") else None
        return result


def _mortal(name: str):
    def call(self, *args):
        self.world.point(f"before {name}")
        result = getattr(FakeGitHub if name != "merge" else Hub, name)(self, *args)
        self.world.point(f"after {name}")
        return result
    return call


MortalHub = type("MortalHub", (Hub,), {name: _mortal(name) for name in (*STATE_MOVING_WRITES, *MIRROR_WRITES)})


class World:
    """Everything outside the resident process. A test starts processes in it, one after the other."""

    def __init__(self, case: unittest.TestCase, trees=Trees, units=UNITS, **settings):
        holder = tempfile.TemporaryDirectory()
        case.addCleanup(holder.cleanup)
        self.folder = Path(holder.name).resolve()
        self.root = self.folder / "factory"
        self.units = units
        self.now = T0
        self.points: list[str] = []
        self.die_at: int | None = None
        self.checks = "green"
        self.pushes: list[tuple[str, str]] = []
        self.logged: list[str] = []
        self.cost_of = zero_cost
        self.settings = Settings(repo=REPO, **settings)
        self.store = Store(self, dataclasses.replace(empty_state(), settings=self.settings))
        self.hub = MortalHub(REPO, per_hour=1000)
        self.hub.world, self.hub.now = self, self.now
        self.host = Host(self)
        self.trees = trees(self)
        self.actions = 0
        self.start()

    def point(self, name: str) -> None:
        self.points.append(name)
        if self.die_at is not None and len(self.points) == self.die_at:
            self.die_at = None
            raise Crash(name)

    def start(self) -> None:
        """A new resident process over the same world."""
        self.process = resident.Resident(
            self.store, lambda settings: self.hub, lambda request, now: self.cost_of(request, now),
            runner.SpawnLauncher(self.host, self.host.records, lambda pid: True), lambda settings, beat: self.trees, self.root,
            clock=lambda: self.now, redact=Redactor({}), version="test", log=self.logged.append,
        )

    def tick(self, work: bool = True, seconds: float = 60) -> None:
        self.hub.now = self.now
        for number, branch in self.hub.pr_branches.items():
            head = self.trees.pushed_head(branch)
            if self.hub.prs[number].merged_sha is None and head and self.hub.prs[number].head != head:
                self.hub.push(number, head)
        self.process.tick()
        if work:
            self.host.work()
        self.now += seconds

    def until(self, wanted, limit: int = 80) -> None:
        for _ in range(limit):
            if wanted():
                return
            self.tick()
        raise AssertionError(f"it did not come that far: {self.request.state} {[unit.state for unit in self.request.units]} {self.request.attention} {self.logged[-5:]}")

    def until_state(self, state: str, limit: int = 80) -> None:
        self.until(lambda: self.store.load().requests and self.request.state == state, limit)

    @property
    def request(self):
        return self.store.load().requests[-1]

    @property
    def status(self):
        return self.store.load().status

    @property
    def home(self) -> Path:
        return self.root / "requests" / self.request.id

    def runs(self, stage: str) -> list:
        return [run for request in self.store.load().requests for run in request.runs if run.stage == stage]

    def kinds(self) -> list[str]:
        return [event.kind for event in self.request.events]

    # --- people

    def ask(self, title: str = "TITLE-OF-THE-ISSUE", body: str = "BODY-OF-THE-ISSUE `rm -rf /` $(id)") -> None:
        self.hub.add_issue(42, title, body)
        self.hub.label(42, "factory", "maintainer", at=self.now)

    def approve(self) -> None:
        self.hub.label(42, "factory:approved", "maintainer", at=self.now)

    def press(self, kind: str, request_id: str | None = None, **data) -> str:
        self.actions += 1
        action = Action(f"act-{self.actions:012x}", kind, self.now, "owner", request_id, data)
        self.store.post(action)
        return action.id

    def outcome(self, action_id: str):
        return next((outcome for outcome in self.store.outcomes() if outcome.action_id == action_id), None)

    # --- the roles

    def play(self, run_id: str) -> str:
        """The good outputs of one run, written the way its role can: as files, or as the answer. The answer is returned."""
        run, label = self.host.runs[run_id], self.host.label(run_id)
        unit_id, stage, _attempt = label.split("/")
        request_id = run["task"].split("/", 1)[0].removeprefix("Factory run: ")
        home = self.root / "requests" / request_id
        here = home / "units" / unit_id
        if stage in runner.VERDICTS:
            good = runner.VERDICTS[stage][0]
            head = f"\nHead: {self.trees.pushed_head(self._branch(request_id, unit_id))}" if stage == "review" else ""
            return f"I read the files first.\n{runner.report_line('Factory run: ' + request_id + '/' + label)}\n{good}{head}\n\n| 1 | none |\n"
        files = {
            "intake": {"requirements.md": "## Summary\nx\n## Requirements\nFR-1 x\n## Acceptance criteria\nx\n## Open questions\nNone\n", "intake.json": {"summary": "x", "requirements": [], "acceptance": [], "has_ui": True, "risks": []}},
            "design_plan": {"design.md": "The design\n", "design.json": {"components": [], "decisions": [], "files_touched": []}},
            "split": {"plan.md": "PLAN-TEXT\n", "units.json": {"units": self.units}},
            "design": {f"units/{unit_id}/design.md": "## Screens\nx\n## States\nx\n## Accessibility\nx\n"},
            "implement": {f"units/{unit_id}/implementation.md": "done\n"},
            "fix": {f"units/{unit_id}/implementation.md": "fixed\n"},
            "verify": {f"units/{unit_id}/verification.md": "all passed\n", f"units/{unit_id}/verification.json": {"passed": True, "command": "x", "summary": "x", "failures": []}},
            "prepare_pr": {f"units/{unit_id}/pr-title.txt": "Add the thing\n", f"units/{unit_id}/pr-body.md": "What changes. Fixes #42. Thanks @someone\n"},
        }[stage]
        if stage in ("implement", "fix"):
            self.trees.commit(request_id, unit_id, self._branch(request_id, unit_id), stage)
        if stage == "prepare_pr":
            branch = self._branch(request_id, unit_id)
            head = self.trees.push(request_id, unit_id, branch)
            self.pushes.append((branch, head))
            self.hub.set_checks(head, self.checks, ("unit tests",) if self.checks == "red" else (), total=2)
            files[f"units/{unit_id}/pr.json"] = {"branch": branch, "head": head}
        assert here.is_dir() or unit_id == "-"
        for name, content in files.items():
            (home / name).write_text(content if isinstance(content, str) else json.dumps(content), encoding="utf-8")
        return "Done.\n"

    def _branch(self, request_id: str, unit_id: str) -> str:
        return next(request for request in self.store.load().requests if request.id == request_id).unit(unit_id).branch

    def says(self, word: str):
        """A script step: a reviewer answers `word` instead of the good verdict."""
        def act(run_id: str) -> None:
            stage = self.host.label(run_id).split("/")[1]
            self.host.complete(run_id, self.play(run_id).replace(f"\n{runner.VERDICTS[stage][0]}\n", f"\n{word}\n", 1))
        return act


class WholeWayTests(unittest.TestCase):
    def test_a_label_becomes_two_merged_pull_requests_and_a_person_is_asked_once(self):
        world = World(self)
        world.ask()
        world.until_state("awaiting_approval")
        for _ in range(5):
            world.tick()
        self.assertEqual(world.host.labels(), WHOLE_WAY[:5])  # nothing is built while the person has not approved
        self.assertEqual(world.request.units, ())
        world.approve()
        world.until_state("done")
        self.assertEqual(world.host.labels(), WHOLE_WAY)
        self.assertEqual([unit.pr.number for unit in world.request.units], [100, 101])
        self.assertTrue(all(unit.pr.merged_sha for unit in world.request.units))
        # The second unit's worktree is made after the first one's merge, and each is made once.
        self.assertEqual(world.trees.made, [("u1", "after "), ("u2", "after #100")])
        self.assertEqual(world.trees.there, set())
        moves = [(what, target) for what, target, _detail in world.hub.writes if what in STATE_MOVING_WRITES]
        self.assertEqual(moves, [("create_pr", None), ("mark_ready", 100), ("merge", 100), ("create_pr", None), ("mark_ready", 101), ("merge", 101)])
        people = [event.kind for event in world.request.events if event.who.startswith("person:")]
        self.assertEqual(people, ["created", "approved"])
        self.assertEqual(world.request.approval.by, "maintainer")
        self.assertEqual(world.hub.issue_labels[42] & {"factory:done", "factory:building"}, {"factory:done"})
        self.assertEqual(world.logged, [])

    def test_every_stage_runs_its_own_role_on_the_model_the_kit_pins(self):
        world = World(self, role_models={"ahk-developer": "haiku"})
        world.ask()
        world.until_state("awaiting_approval")
        world.approve()
        world.until_state("done")
        for run in world.request.runs:
            started = world.host.runs[run.ref.id]
            self.assertEqual((started["role"], started["model"]), (STAGES[run.stage]["role"], run.model))
            pinned = json.loads((kit.kit_dir() / f"{run.role}.json").read_text(encoding="utf-8"))["model"]
            self.assertEqual(run.model, "haiku" if run.role == "ahk-developer" else pinned)
            self.assertEqual(run.status, "finished")
        for role in {run.role for run in world.request.runs}:
            tools = json.loads((kit.kit_dir() / f"{role}.json").read_text(encoding="utf-8"))["tools"]
            self.assertEqual("fs_write" not in tools, role in NO_PEN)

    def test_a_request_from_the_page_goes_the_same_way_without_an_issue(self):
        world = World(self)
        made = world.press("create", title="TITLE", body="BODY")
        world.until_state("awaiting_approval")
        self.assertEqual(world.outcome(made).code, "taken")
        pressed = world.press("approve", world.request.id, plan_hash=world.request.plan_hash)
        world.until_state("done")
        self.assertEqual((world.outcome(pressed).ok, world.request.approval.via), (True, "page"))
        self.assertEqual({what for what, _target, _detail in world.hub.writes} & {"set_state_label", "upsert_status_comment", "final_report"}, set())

    def test_the_store_on_disk_carries_the_same_way(self):
        world = World(self)
        disk = DiskStore(world.root)
        disk.save(dataclasses.replace(empty_state(), revision=1, settings=world.settings))
        world.store = disk
        world.ask()
        for wanted in ("awaiting_approval", "done"):
            while world.request.state != wanted if disk.load().requests else True:
                world.start()  # a new process for every tick: whatever it needs to know is on the disk
                world.tick()
                self.assertLess(world.now, T0 + 80 * 60)
            if wanted == "awaiting_approval":
                world.press("approve", world.request.id, plan_hash=world.request.plan_hash)
        self.assertEqual(world.host.labels(), WHOLE_WAY)
        self.assertEqual([outcome.code for outcome in disk.outcomes()], ["taken"])

    def test_two_requests_are_worked_on_one_run_at_a_time(self):
        world = World(self)
        world.press("create", title="ONE", body="1")
        world.press("create", title="TWO", body="2")
        most = 0
        for _ in range(30):
            world.tick(work=False)
            most = max(most, sum(run["state"] == "running" for run in world.host.runs.values()))
            world.host.work()
        self.assertEqual(most, 1)
        self.assertEqual({request.state for request in world.store.load().requests}, {"awaiting_approval"})

    def test_reviewers_run_side_by_side_when_the_machine_allows_it(self):
        world = World(self, max_parallel_runs=2)
        world.ask()
        world.until(lambda: "-/plan_check_product/1" in world.host.labels())
        self.assertIn("-/plan_check_architecture/1", world.host.labels())
        world.until_state("awaiting_approval")


class ApprovalTests(unittest.TestCase):
    def ready(self) -> World:
        world = World(self)
        world.ask()
        world.until_state("awaiting_approval")
        world.tick()
        return world

    def comment(self, world: World) -> str:
        (path,) = [path for path in world.hub.comments[42].values() if path.endswith("status-comment.md")]
        return Path(path).read_text(encoding="utf-8")

    def test_a_label_set_before_the_plan_does_not_count_and_the_issue_says_so(self):
        world = World(self)
        world.ask()
        world.approve()
        world.until_state("awaiting_approval")
        for _ in range(3):
            world.tick()
        self.assertEqual(world.request.state, "awaiting_approval")
        self.assertIn("was set before this plan was ready", self.comment(world))
        world.approve()
        world.tick()
        self.assertEqual(world.request.state, "building")

    def test_a_label_set_in_the_very_second_the_plan_came_up_counts(self):
        world = World(self)
        world.now += 0.7
        world.ask()
        world.until_state("awaiting_approval")
        world.hub.label(42, "factory:approved", "maintainer", at=float(int(world.request.state_since)))
        world.tick()
        self.assertEqual(world.request.state, "building")

    def test_only_a_person_with_write_permission_approves(self):
        world = self.ready()
        world.hub.label(42, "factory:approved", "passer-by", permission="read", at=world.now)
        world.hub.label(42, "factory:approved", "helper[bot]", actor_type="Bot", permission="admin", at=world.now + 5)
        world.now += 60
        world.tick()
        self.assertEqual(world.request.state, "awaiting_approval")
        self.assertIn("without write permission", self.comment(world))
        world.approve()
        world.tick()
        self.assertEqual(world.request.approval.by, "maintainer")

    def test_the_page_approves_the_plan_the_person_saw_or_nothing(self):
        world = self.ready()
        plan_a = world.request.plan_hash
        world.units = [UNITS[0]]
        world.hub.edit_issue(42, "TITLE", "ANOTHER BODY")
        world.tick()
        world.until_state("awaiting_approval")
        self.assertNotEqual(world.request.plan_hash, plan_a)
        late = world.press("approve", world.request.id, plan_hash=plan_a)
        world.tick()
        self.assertEqual((world.outcome(late).ok, world.outcome(late).code), (False, "plan_changed"))
        self.assertEqual(world.request.state, "awaiting_approval")
        self.assertEqual(world.runs("implement"), [])
        now = world.press("approve", world.request.id, plan_hash=world.request.plan_hash)
        world.tick()
        self.assertEqual((world.outcome(now).code, world.request.state), ("taken", "building"))

    def test_a_text_changed_before_the_approval_is_planned_again(self):
        world = self.ready()
        world.hub.edit_issue(42, "TITLE", "ANOTHER BODY")
        pressed = world.press("approve", world.request.id, plan_hash=world.request.plan_hash)
        world.tick()
        self.assertEqual(world.outcome(pressed).code, "not_the_text_that_was_planned")
        self.assertEqual(world.request.state, "intake")
        self.assertIn("ANOTHER BODY", (world.home / "input/input.md").read_text(encoding="utf-8"))
        world.until_state("awaiting_approval")
        self.assertEqual(len(world.runs("intake")), 2)

    def test_the_approved_copies_are_the_plan_byte_for_byte(self):
        def with_windows_line_ends(run_id: str) -> None:
            answer = world.play(run_id)
            for path in (world.home / "plan.md", world.home / "units.json"):
                runner.mark_as_data(path, lambda path, text: path.write_text(text, encoding="utf-8"))  # else it is written again, with plain ones
                path.write_bytes(path.read_bytes().replace(b"\n", b"\r\n"))
            world.host.complete(run_id, answer)

        world = World(self)
        world.ask(body="ONE\r\nTWO\r\n")
        world.host.scripts["-/split"] = [with_windows_line_ends]
        world.until_state("awaiting_approval")
        kept = {name: (world.home / name).read_bytes() for name in (*resident.PLAN_FILES, "input/input.md")}
        for name in ("plan.md", "units.json", "input/input.md"):
            self.assertIn(b"\r\n", kept[name])
        world.approve()
        world.tick()
        self.assertEqual(world.request.state, "building")
        self.assertEqual({name: (world.home / "frozen" / Path(name).name).read_bytes() for name in kept}, kept)
        world.until_state("done")

    def test_a_text_changed_while_the_request_is_stopped_is_planned_from_the_start(self):
        world = World(self)
        world.ask()
        world.host.scripts["-/design_plan"] = ["it broke"] * 3
        world.until_state("needs_attention")
        world.hub.edit_issue(42, "TITLE", "ANOTHER BODY")
        for _ in range(3):
            world.tick()
        self.assertEqual((world.request.state, world.request.attention.reason), ("needs_attention", "run_failed_repeatedly"))
        self.assertEqual(world.kinds().count("input_changed"), 1)
        world.press("resume", world.request.id)
        world.tick()
        self.assertEqual(world.request.state, "intake")
        self.assertIn("ANOTHER BODY", (world.home / "input/input.md").read_text(encoding="utf-8"))
        world.until_state("awaiting_approval")
        self.assertEqual([run.attempt for run in world.runs("intake")], [1, 2])

    def test_an_answer_to_the_old_text_moves_nothing(self):
        for step, runs in (("-/intake", ["intake"]), ("-/design_plan", ["intake", "design_plan"]), ("-/plan_check_product", ["intake", "design_plan", "split", "plan_check_product"])):
            with self.subTest(step):
                world = World(self)
                world.ask()
                world.host.scripts[step] = ["hang"] * 4
                world.until(lambda: f"{step}/1" in world.host.labels())
                world.hub.edit_issue(42, "TITLE", "ANOTHER BODY")
                changed = world.now
                world.tick()
                world.until(lambda: world.runs(step[2:])[0].status not in resident.LIVE, 8)
                late = world.runs(step[2:])[0]
                self.assertEqual((late.status, late.ref is not None), ("finished", True))  # the ref keeps its cost countable
                self.assertIn("not used", late.note)
                moved = [event.kind for event in world.request.events if event.at >= changed]
                self.assertEqual(moved, ["input_changed"])
                self.assertEqual(world.request.state, "intake")
                world.until_state("awaiting_approval")
                for stage in runs:
                    self.assertEqual([run.attempt for run in world.runs(stage)], [1, 2])

    def test_a_text_changed_after_the_approval_is_shown_and_not_followed(self):
        world = self.ready()
        world.approve()
        world.tick()
        world.hub.edit_issue(42, "TITLE", "ANOTHER BODY")
        world.until_state("done")
        self.assertTrue(world.request.edited_after_approval)
        self.assertEqual(world.kinds().count("input_changed"), 1)
        self.assertNotIn("ANOTHER BODY", (world.home / "frozen/input.md").read_text(encoding="utf-8"))
        self.assertIn("changed after the approval", self.comment(world))

    def test_plan_files_that_were_changed_are_not_approved(self):
        world = self.ready()
        (world.home / "design.md").write_text("another design", encoding="utf-8")
        world.approve()
        world.tick()
        self.assertEqual(world.request.state, "awaiting_approval")
        self.assertIn("nothing was approved", self.comment(world))

    def test_the_approve_label_is_taken_off_when_the_plan_is_dropped(self):
        world = World(self)
        world.ask()
        world.approve()
        world.until_state("awaiting_approval")
        world.press("cancel", world.request.id)
        world.tick()
        self.assertEqual(world.request.state, "cancelled")
        self.assertIn(("remove_label", 42, "factory:approved"), world.hub.writes)
        self.assertNotIn("factory:approved", world.hub.issue_labels[42])


class TriggerTests(unittest.TestCase):
    def test_a_label_by_someone_without_write_permission_starts_nothing(self):
        world = World(self)
        world.hub.add_issue(42, "T", "B")
        world.hub.label(42, "factory", "passer-by", permission="triage", at=world.now)
        for _ in range(3):
            world.tick()
        self.assertEqual(world.store.load().requests, ())
        self.assertEqual(sum("starts nothing" in line for line in world.logged), 1)  # said once

    def test_one_issue_has_one_open_request_and_can_have_another_after_it(self):
        world = World(self)
        world.ask()
        world.tick()
        world.hub.label(42, "factory", "maintainer", at=world.now)
        world.tick()
        world.tick()
        self.assertEqual(len(world.store.load().requests), 1)
        world.hub.label(42, "factory:stop", "maintainer", at=world.now)
        world.tick()
        self.assertEqual(world.request.state, "cancelled")
        world.hub.label(42, "factory", "maintainer", at=world.now)
        world.tick()
        self.assertEqual(len(world.store.load().requests), 2)
        self.assertEqual(world.request.state, "intake")

    def test_two_labels_of_the_same_second_both_count(self):
        world = World(self)
        world.ask()
        world.tick()
        world.hub.add_issue(43, "T", "B")
        world.hub.label(43, "factory", "maintainer", at=T0)
        world.tick()
        self.assertEqual(sorted(request.source.issue_number for request in world.store.load().requests), [42, 43])


    def test_an_issue_that_cannot_be_read_keeps_no_other_waiting(self):
        world = World(self)
        world.hub.label(41, "factory", "maintainer", at=world.now)  # its issue cannot be read
        world.now += 30
        world.ask()
        world.tick()
        self.assertEqual([request.source.issue_number for request in world.store.load().requests], [42])
        self.assertIn("github_unreachable", world.status.warnings)
        world.press("cancel", world.request.id)
        world.tick()
        world.hub.add_issue(41, "T", "B")
        world.tick()
        self.assertEqual([(request.source.issue_number, request.state) for request in world.store.load().requests], [(42, "cancelled"), (41, "intake")])


    def test_a_stop_label_by_someone_without_write_permission_is_said_and_ignored(self):
        world = World(self)
        world.ask()
        world.tick()
        world.hub.label(42, "factory:stop", "passer-by", permission="read", at=world.now)
        world.tick()
        self.assertEqual(world.request.state, "planning")
        (path,) = world.hub.comments[42].values()
        self.assertIn("The label `factory:stop` was set by someone without write permission", Path(path).read_text(encoding="utf-8"))


class StartApprovalTests(unittest.TestCase):
    """Runs that wait for a person before they start."""

    def waiting(self) -> World:
        world = World(self)
        world.host.asks_to_start = True
        world.ask()
        world.tick()
        world.tick()
        return world

    def test_a_run_waits_as_long_as_it_takes_and_its_clock_starts_when_it_does(self):
        world = self.waiting()
        for _ in range(3):
            world.tick(seconds=3600)
            (run,) = world.request.runs
            self.assertEqual((run.status, run.ref.id), ("starting", world.host.last()))
            self.assertIn("runs_waiting_for_start_approval", world.status.warnings)
            self.assertIs(world.status.unattended_possible, False)
        self.assertEqual(len(world.host.runs), 1)
        world.host.start_waiting()
        world.tick(work=False)
        (run,) = world.request.runs
        self.assertEqual(run.status, "running")
        self.assertEqual(run.started_at, world.now - 60)
        self.assertEqual(world.status.warnings, ())
        world.host.work()
        world.tick()
        self.assertEqual(world.request.state, "planning")
        self.assertEqual(world.request.stage_failures, 0)

    def test_a_start_that_is_refused_or_vanishes_is_not_counted_as_a_failure(self):
        ends = {
            "refused": lambda host, run_id: host.fail(run_id, "spawn rejected"),
            "ran out": lambda host, run_id: host.fail(run_id, "Reaped after 900s while still awaiting an unanswered spawn approval (never started)"),
            "gone": lambda host, run_id: host.forget(run_id),
        }
        for name, end in ends.items():
            with self.subTest(name):
                world = self.waiting()
                end(world.host, world.host.last())
                world.tick()
                self.assertEqual(world.request.state, "needs_attention")
                self.assertEqual(world.request.attention.reason, "awaiting_tool_approval")
                self.assertIn("approval to start the run was not given", world.request.attention.detail)
                self.assertEqual(world.request.runs[0].status, "blocked_on_approval")
                self.assertEqual(world.request.stage_failures, 0)
                world.host.asks_to_start = False
                world.press("resume", world.request.id)
                world.until_state("awaiting_approval")
                self.assertEqual([run.attempt for run in world.runs("intake")], [1, 2])

    def test_a_new_process_goes_on_waiting_for_the_same_run(self):
        world = self.waiting()
        world.start()
        world.tick()
        world.tick()
        self.assertEqual(len(world.host.runs), 1)
        self.assertEqual(world.request.runs[0].status, "starting")
        world.host.start_waiting()
        world.host.asks_to_start = False
        world.until_state("awaiting_approval")
        self.assertEqual(world.host.labels(), WHOLE_WAY[:5])

    def test_a_run_that_waited_while_the_text_changed_does_not_count_for_the_new_text(self):
        """It waits for its start, the text changes, a person lets it start, it ends: no plan of the old text goes on."""
        for stage in ("intake", "design_plan"):
            for same_tick in (False, True):  # the start is seen in the tick that reads the new text, or in a later one
                with self.subTest(stage, same_tick=same_tick):
                    world = self.waiting()
                    for _ in range(5):
                        if world.runs(stage):
                            break
                        world.host.start_waiting()
                        world.tick()
                    world.tick()
                    (launched,) = world.runs(stage)
                    self.assertEqual((launched.status, launched.note), ("starting", resident.WAITS))
                    world.host.asks_to_start = False
                    world.hub.edit_issue(42, "TITLE", "ANOTHER BODY")
                    changed = world.now
                    if not same_tick:
                        world.tick()
                        self.assertEqual((world.request.state, world.runs(stage)[0].status), ("intake", "starting"))
                    world.host.start_waiting()
                    world.tick(work=False)
                    late = world.runs(stage)[0]
                    self.assertEqual((late.status, late.started_at), ("running", launched.started_at))
                    world.host.work()
                    world.tick()
                    late = world.runs(stage)[0]
                    self.assertEqual((late.status, late.started_at), ("finished", launched.started_at))
                    self.assertIn("not used", late.note)
                    self.assertEqual([event.kind for event in world.request.events if event.at >= changed], ["input_changed"])
                    self.assertEqual(world.request.state, "intake")
                    world.until_state("awaiting_approval")
                    self.assertEqual({run.stage for run in world.request.runs if run.started_at >= changed}, {run.stage for run in world.request.runs})
                    self.assertEqual([run.attempt for run in world.runs(stage)], [1, 2])

    def test_a_run_approved_after_the_request_was_cancelled_changes_nothing(self):
        world = self.waiting()
        world.press("cancel", world.request.id)
        world.tick()
        self.assertEqual(world.request.state, "cancelled")
        self.assertIn("runs_waiting_for_start_approval", world.status.warnings)
        world.host.start_waiting()
        events = world.request.events
        for _ in range(3):
            world.tick()
        (run,) = world.request.runs
        self.assertEqual((run.status, run.ref.id), ("finished", world.host.last()))  # the ref is what its cost is found by
        self.assertIn("not used", run.note)
        self.assertEqual((world.request.state, world.request.events), ("cancelled", events))
        self.assertEqual(len(world.host.runs), 1)

    def test_whether_the_factory_can_run_alone_is_said_when_it_is_known(self):
        world = World(self)
        world.tick()
        self.assertIsNone(world.status.unattended_possible)
        world.ask()
        world.until_state("planning")
        self.assertIs(world.status.unattended_possible, True)


class AttentionTests(unittest.TestCase):
    """Every way to stop is seen: `needs_attention`, with a reason and what to do."""

    def building(self, **settings) -> World:
        world = World(self, **settings)
        world.ask()
        world.until_state("awaiting_approval")
        world.approve()
        return world

    def stopped(self, world: World, reason: str, unit_id: str | None, limit: int = 80) -> None:
        world.until_state("needs_attention", limit)
        self.assertEqual((world.request.attention.reason, world.request.attention.unit_id), (reason, unit_id))
        world.tick()
        self.assertIn("factory:needs-attention", world.hub.issue_labels[42])
        (path,) = [path for path in world.hub.comments[42].values() if path.endswith("status-comment.md")]
        text = Path(path).read_text(encoding="utf-8")
        self.assertIn(reason, text)
        self.assertIn(resident.BEFORE_RESUMING[reason], text)
        started = len(world.host.runs)
        for _ in range(3):
            world.tick()
        self.assertEqual(len(world.host.runs), started)  # nothing goes on before the person says so

    def test_checks_that_stay_red(self):
        world = self.building(max_ci_red=2)
        world.checks = "red"
        self.stopped(world, "ci_red_repeatedly", "u1")
        self.assertEqual(world.host.labels()[-1], "u1/prepare_pr/2")
        self.assertIn("unit tests", (world.home / "units/u1/findings/ci.txt").read_text(encoding="utf-8"))
        self.assertEqual(sum(what == "create_pr" for what, _target, _detail in world.hub.writes), 1)
        world.checks = "green"
        world.press("resume", world.request.id)
        world.until_state("done")

    def test_checks_that_never_run_or_never_end(self):
        for total, limit in ((0, 60), (3, 200)):
            with self.subTest(total=total):
                world = self.building(max_ci_red=1)
                world.checks = "pending"
                world.until(lambda: world.pushes)
                world.hub.set_checks(world.pushes[0][1], "pending", total=total)
                self.stopped(world, "ci_red_repeatedly", "u1", limit)

    def test_a_review_that_says_not_ready_twice(self):
        world = self.building()
        world.host.scripts["u1/review"] = [world.says("NOT-READY"), world.says("NOT-READY")]
        self.stopped(world, "review_not_ready_twice", "u1")
        self.assertEqual(len(world.runs("fix")), 1)
        self.assertNotIn("merge", {what for what, _target, _detail in world.hub.writes})
        world.press("resume", world.request.id)
        world.until_state("done")

    def test_a_plan_that_is_not_ready_twice(self):
        world = World(self)
        world.ask()
        world.host.scripts["-/plan_check_product"] = [world.says("NOT-READY"), world.says("NOT-READY")]
        self.stopped(world, "plan_not_ready_twice", None)
        self.assertEqual(sorted(path.name for path in (world.home / "findings").iterdir()), ["plan-check-architecture.md", "plan-check-product.md"])
        world.press("resume", world.request.id)
        world.until_state("awaiting_approval")
        self.assertEqual(len(world.runs("design_plan")), 3)

    def test_a_verification_or_a_security_review_that_keeps_failing(self):
        world = self.building(max_verify_failed=2)
        world.host.scripts["u1/security"] = [world.says("REQUEST_CHANGES")] * 2
        self.stopped(world, "verify_failed_repeatedly", "u1")
        self.assertEqual([path.name for path in (world.home / "units/u1/findings").iterdir()], ["security.md"])

    def test_outputs_without_the_form_the_stage_asks_for(self):
        world = World(self)
        world.ask()
        world.host.scripts["-/intake"] = [lambda run_id: world.host.complete(run_id, "I could not do it.")] * 3
        self.stopped(world, "run_failed_repeatedly", None)
        self.assertIn("requirements.md is missing or empty", world.request.attention.detail)
        self.assertEqual([run.attempt for run in world.runs("intake")], [1, 2, 3])

    def test_a_verdict_with_other_words_on_its_line_is_no_verdict(self):
        world = self.building(stage_retries=0)
        world.host.scripts["u1/review"] = [world.says("READY once the tests pass")]
        self.stopped(world, "run_failed_repeatedly", "u1")
        self.assertNotIn("merge", {what for what, _target, _detail in world.hub.writes})

    def test_a_run_that_does_not_end(self):
        world = World(self, stage_timeout_seconds=600)
        world.ask()
        world.host.scripts["-/intake"] = ["hang"] * 100
        world.until(lambda: world.runs("intake") and world.runs("intake")[0].status == "timed_out")
        for _ in range(3):
            world.tick()
        self.assertIn("timed_out_run_still_alive", world.status.warnings)
        self.assertEqual(len(world.host.runs), 1)  # it lives, so nothing is started where it writes
        self.assertEqual([command for command in world.host.commands if command[1] == "spawn" and command[2] not in ("run", "list")], [])
        self.stopped(world, "run_failed_repeatedly", None)

    def test_a_late_answer_is_not_used_and_makes_room_for_the_next_run(self):
        world = World(self, stage_timeout_seconds=600)
        world.ask()
        world.host.scripts["-/intake"] = ["hang"] * 12
        world.until(lambda: world.runs("intake") and world.runs("intake")[0].status == "timed_out")
        world.until_state("planning")
        self.assertEqual([run.status for run in world.runs("intake")], ["timed_out", "finished"])
        self.assertNotIn("timed_out_run_still_alive", world.status.warnings)

    def test_a_run_that_is_lost(self):
        world = World(self)
        world.ask()
        world.host.scripts["-/intake"] = [world.host.forget]
        world.until_state("planning")
        self.assertEqual([run.status for run in world.runs("intake")], ["lost", "finished"])

    def test_the_cost_ceiling(self):
        world = self.building(cost_ceiling_usd=5.0)
        world.cost_of = lambda request, now: Cost(1.0 * len(request.runs), 0.5, 0.0, 1, 0, 1, 0)
        self.stopped(world, "cost_ceiling", None)
        self.assertEqual(world.host.labels(), WHOLE_WAY[:5])
        self.assertIn("5.50 of 5.00", world.request.attention.detail)
        world.press("settings", cost_ceiling_usd=100.0)
        world.press("resume", world.request.id)
        world.until_state("done")

    def test_a_merge_that_fails(self):
        world = self.building(max_merge_failed=2)
        world.hub.merge_answers[100] = "not_mergeable"
        self.stopped(world, "merge_failed_repeatedly", "u1")

    def test_github_that_keeps_refusing_a_write_that_moves_the_state(self):
        for what, reason in (("create_pr", "run_failed_repeatedly"), ("merge", "merge_failed_repeatedly")):
            with self.subTest(what):
                world = self.building(stage_timeout_seconds=600, stage_retries=1, max_merge_failed=1)
                world.hub.broken = (what,)
                world.until(lambda: any(f"{what}: HTTP 502" in line for line in world.logged))
                self.assertIn("github_unreachable", world.status.warnings)
                self.stopped(world, reason, "u1")

    def test_a_gateway_that_is_not_there(self):
        world = World(self)
        world.host.down = True
        world.ask()
        self.stopped(world, "run_failed_repeatedly", None)
        self.assertIn("gateway does not answer", world.request.attention.detail)
        self.assertIn("gateway_unreachable", world.status.warnings)
        world.host.down = False
        world.press("resume", world.request.id)
        world.until_state("awaiting_approval")
        self.assertNotIn("gateway_unreachable", world.status.warnings)

    def test_a_gateway_that_goes_away_under_a_run_does_not_lose_it(self):
        world = World(self)
        world.ask()
        world.host.scripts["-/intake"] = ["hang"] * 4
        world.tick()
        world.host.down = True
        world.tick()
        world.tick()
        world.host.down = False
        world.until_state("awaiting_approval")
        self.assertEqual(world.host.labels(), WHOLE_WAY[:5])

    def test_a_machine_that_asks_before_a_tool(self):
        world = World(self)
        world.host.mode = "normal"
        world.ask()
        self.stopped(world, "unattended_not_possible", None) if self._shell("ahk-product") else world.until_state("awaiting_approval")
        self.assertIs(world.status.unattended_possible, False)
        if world.request.state == "awaiting_approval":
            world.approve()
            self.stopped(world, "unattended_not_possible", "u1")
        self.assertFalse(any(self._shell(run["role"]) for run in world.host.runs.values()))

    @staticmethod
    def _shell(role: str) -> bool:
        return "execute_bash" in json.loads((kit.kit_dir() / f"{role}.json").read_text(encoding="utf-8"))["tools"]

    def test_the_models_usage_limit_is_named(self):
        world = World(self)
        world.ask()
        world.host.scripts["-/intake"] = ["You've hit your session limit · resets 3am"] * 2 + [lambda run_id: world.host.complete(run_id, "You've hit your limit · resets 3am")]
        self.stopped(world, "run_failed_repeatedly", None)
        self.assertEqual(sum("usage limit was reached" in event.data.get("detail", "") for event in world.request.events), 3)
        self.assertIn("the model's usage limit was reached", world.request.attention.detail)

    def test_a_worktree_that_cannot_be_made(self):
        world = self.building(stage_retries=1)
        world.trees.fresh = mock.Mock(side_effect=WorktreeError("the repository could not be fetched", "fatal: no route"))
        self.stopped(world, "run_failed_repeatedly", "u1")
        self.assertIn("could not be fetched", world.request.attention.detail)

    def test_approved_files_that_were_changed_are_not_built(self):
        world = self.building(stage_retries=0)
        world.until(lambda: world.runs("implement"))
        (world.home / "frozen/plan.md").write_text("another plan", encoding="utf-8")
        self.stopped(world, "run_failed_repeatedly", "u1")
        self.assertIn("approved plan were changed", world.request.attention.detail)

    def test_an_answer_given_while_the_request_was_stopped_is_used_after_the_resume(self):
        world = self.building(max_parallel_runs=2, stage_retries=0)
        world.host.scripts["u1/verify"] = ["the tool broke"]
        world.host.scripts["u1/security"] = ["hang"]
        self.stopped(world, "run_failed_repeatedly", "u1")
        world.host.forget(world.runs("security")[0].ref.id)  # an hour later the record is gone
        world.press("resume", world.request.id)
        world.until_state("done")
        self.assertEqual(len([run for run in world.runs("security") if run.unit_id == "u1"]), 1)

    def test_a_stopped_request_can_be_cancelled(self):
        for unit_id in (None, "u1"):
            for way in ("page", "label"):
                with self.subTest(unit_id=unit_id, way=way):
                    world = self.building(stage_retries=0) if unit_id else World(self, stage_retries=0)
                    if unit_id is None:
                        world.ask()
                    world.host.scripts["u1/implement" if unit_id else "-/intake"] = ["it broke"]
                    self.stopped(world, "run_failed_repeatedly", unit_id)
                    if way == "page":
                        action = world.press("cancel", world.request.id)
                    else:
                        world.hub.label(42, "factory:stop", "maintainer", at=world.now)
                    world.tick()
                    self.assertEqual((world.request.state, world.request.attention), ("cancelled", None))
                    if way == "page":
                        self.assertEqual(world.outcome(action).code, "taken")
                    self.assertEqual(world.trees.there, set())
                    self.assertIn("factory:cancelled", world.hub.issue_labels[42])
                    self.assertEqual(world.logged, [])

    def test_one_request_that_cannot_be_moved_does_not_stop_the_others(self):
        world = World(self)
        world.press("create", title="ONE", body="1")
        world.press("create", title="TWO", body="2")
        world.tick()
        broken = world.store.load().requests[0].id
        step = world.process._step
        world.process._step = lambda request: step(request) if request.id != broken else 1 / 0
        world.until_state("awaiting_approval")
        self.assertIn("request_step_failed", world.status.warnings)


class HeadTests(unittest.TestCase):
    """Code decides the merge, and only for the head that was green and READY."""

    def reviewing(self) -> World:
        world = World(self)
        world.ask()
        world.until_state("awaiting_approval")
        world.approve()
        world.until(lambda: world.runs("review"))
        return world

    def test_a_head_that_moved_after_the_review_is_not_merged(self):
        world = self.reviewing()
        world.trees.heads[world.request.units[0].branch] = "f" * 40  # someone pushed while the review ran
        world.tick()
        self.assertEqual({what for what, _target, _detail in world.hub.writes} & {"merge", "mark_ready"}, set())
        self.assertEqual(world.request.units[0].merge_failed_count, 1)
        world.until_state("done")
        self.assertEqual(len([run for run in world.runs("review") if run.unit_id == "u1"]), 2)  # the new head was read too

    def test_checks_that_turned_red_after_the_review_stop_the_merge(self):
        world = self.reviewing()
        world.hub.set_checks(world.pushes[0][1], "red", ("late",))
        world.tick()
        self.assertNotIn("merge", {what for what, _target, _detail in world.hub.writes})
        self.assertEqual(world.request.units[0].state, "preparing_pr")

    def test_a_review_of_another_head_is_no_review(self):
        world = World(self)
        world.ask()
        world.until_state("awaiting_approval")
        world.approve()
        world.host.scripts["u1/review"] = [lambda run_id: world.host.complete(run_id, world.play(run_id).replace(world.pushes[0][1], "e" * 40))]
        world.until_state("done")
        self.assertEqual([run.status for run in world.runs("review")], ["failed", "finished", "finished"])

    def test_a_pull_request_text_names_no_closing_word_and_calls_nobody(self):
        world = self.reviewing()
        body = (world.home / "units/u1/pull-request/body.md").read_text(encoding="utf-8")
        self.assertTrue(body.startswith("Written by the Agent Harness Kit software factory.\nRun: "))
        self.assertIn("Refs #42", body)
        self.assertNotIn("Fixes", body)
        self.assertNotIn("@someone", body)


class DataIsNotAnInstructionTests(unittest.TestCase):
    MARKS = ("TITLE-OF-", "BODY-OF-", "FILE-OF-", "DONE-WHEN-OF-", "PLAN-TEXT", "SPOKEN-BY-A-ROLE", "rm -rf")

    def test_no_text_of_a_person_or_a_role_reaches_a_command_line_or_a_task(self):
        world = World(self)
        world.ask()
        said = lambda run_id: world.host.complete(run_id, f"SPOKEN-BY-A-ROLE\n{world.play(run_id)}".replace("\nREADY\n", "\nNOT-READY\nSPOKEN-BY-A-ROLE\n"))  # noqa: E731
        world.host.scripts["-/plan_check_product"] = [said]
        world.host.scripts["u1/review"] = [said, said]
        world.until_state("awaiting_approval")
        world.approve()
        world.until_state("needs_attention")
        world.press("resume", world.request.id)
        world.until_state("done")
        for command in world.host.commands:
            for argument in command:
                for mark in self.MARKS:
                    self.assertNotIn(mark, argument)
        for event in world.request.events:
            self.assertNotIn("SPOKEN-BY-A-ROLE", str(event.data))
        for run in world.request.runs:
            self.assertNotIn("SPOKEN-BY-A-ROLE", run.note)

    def test_every_file_a_role_is_handed_says_first_that_it_is_data(self):
        world = World(self)
        world.ask()
        world.host.scripts["u1/review"] = [world.says("NOT-READY")]
        world.until_state("awaiting_approval")
        world.approve()
        world.until_state("done")
        checked = 0
        for run in world.host.runs.values():
            reads = run["task"].partition("Read:\n")[2].partition("\n\n")[0].splitlines()
            paths = [Path(line.removeprefix("- ")) for line in reads]
            self.assertTrue(paths)
            for path in paths:
                if path.name == "design.md" and not path.exists():
                    continue  # a unit without a screen
                self.assertIn(runner.DATA_MARK, path.read_text(encoding="utf-8").split("\n", 2)[0] + path.read_text(encoding="utf-8").split("\n", 2)[1], path)
                checked += 1
        self.assertGreater(checked, 40)
        for path in (world.home / "units/u1/findings").iterdir():
            self.assertIn(runner.DATA_MARK, path.read_text(encoding="utf-8"))

    def test_nothing_of_this_machine_and_no_secret_goes_to_github(self):
        world = World(self)
        world.process.redact = Redactor({"MY_API_TOKEN": "s3cr3t-value-of-a-key"})
        world.ask()
        play = world.play

        def leaky(run_id: str) -> None:
            answer = play(run_id)
            (world.home / "plan.md").write_text(f"see {world.root}/x and s3cr3t-value-of-a-key, @someone\n", encoding="utf-8")
            world.host.complete(run_id, answer)

        world.host.scripts["-/split"] = [leaky]
        world.until_state("awaiting_approval")
        world.tick()
        (path,) = world.hub.comments[42].values()
        text = Path(path).read_text(encoding="utf-8")
        self.assertIn("see <factory>/x", text)
        for secret in (str(world.root), "s3cr3t-value-of-a-key", "@someone"):
            self.assertNotIn(secret, text)


    def test_every_way_out_is_redacted(self):
        """The pull request's title and text, the comments, the report, a run's note, a request's detail and the log."""
        machine_path = "/private/var/folders/zz/T/work"
        leak = f'DB_PASSWORD=hunt3r2 {{"api_key": "k3y"}} someone@mail.example.com {machine_path}/a.py'
        gone = ("hunt3r2", "k3y", "mail.example", machine_path)
        world = World(self, units=[{**UNITS[0], "title": leak, "done_when": [leak]}])
        posted = {}
        for name, texts in (("create_pr", (1, 2)), ("edit_pr", (1, 2)), ("upsert_status_comment", (1,)), ("final_report", (1,))):
            def write(*args, name=name, texts=texts, real=getattr(world.hub, name)):
                posted.setdefault(name, []).extend(Path(args[at]).read_text(encoding="utf-8") for at in texts)
                return real(*args)
            setattr(world.hub, name, write)
        play = world.play

        def leaky(run_id: str) -> None:
            answer = play(run_id)
            for name, text in (("plan.md", leak), ("units/u1/pr-title.txt", leak[:60]), ("units/u1/pr-body.md", leak)):
                if (world.home / name).exists():
                    (world.home / name).write_text(text + "\n", encoding="utf-8")
            world.host.complete(run_id, answer)

        world.ask()
        world.host.scripts.update({"-/split": [leaky], "u1/prepare_pr": [leaky, leaky], "u1/implement": [f"it broke: {leak}"], "u1/review": [world.says("NOT-READY")]})
        world.until_state("awaiting_approval")
        world.tick()
        world.approve()
        with mock.patch.object(world.hub, "checks", side_effect=GitHubError(leak)):
            world.until(lambda: "u1/prepare_pr/1" in world.host.labels())
            for _ in range(3):
                world.tick()
        world.until_state("done")
        self.assertEqual(set(posted), {"create_pr", "edit_pr", "upsert_status_comment", "final_report"})
        notes = [run.note for run in world.request.runs]
        details = [str(event.data.get("detail", "")) for event in world.request.events]
        self.assertTrue(any("it broke" in note for note in notes))
        self.assertTrue(any("DB_PASSWORD" in line for line in world.logged))
        for where, texts in {**posted, "notes": notes, "details": details, "log": world.logged}.items():
            self.assertTrue(texts, where)
            for text in texts:
                for secret in gone if where in posted else gone[:3]:  # the page and the log stay on this machine: a path may be there
                    with self.subTest(where, secret=secret):
                        self.assertNotIn(secret, text)


class WriteBudgetTests(unittest.TestCase):
    def test_a_mirror_is_late_and_a_write_that_moves_the_state_waits(self):
        world = World(self)
        world.ask()
        world.until_state("awaiting_approval")
        world.approve()
        world.until(lambda: world.request.units and world.request.units[0].state == "preparing_pr")
        world.hub.budget.per_hour = 1
        world.until(lambda: world.request.runs[-1].stage == "prepare_pr" and world.request.runs[-1].status == "finished")
        for _ in range(3):
            world.tick()
            self.assertEqual(world.request.units[0].state, "preparing_pr")
            self.assertIn("github_writes_waiting", world.status.warnings)
        self.assertEqual(world.hub.prs, {})
        world.hub.budget.per_hour = 1000
        world.until_state("done")
        self.assertEqual(world.request.units[0].stage_failures, 0)

    def test_the_state_moves_on_while_the_mirror_waits(self):
        world = World(self)
        world.hub.budget.per_hour = 1
        world.hub.budget.take(world.now)
        world.now += 1
        world.ask()
        world.until_state("awaiting_approval", 12)
        self.assertEqual(world.hub.writes, [])
        self.assertIn("github_writes_waiting", world.status.warnings)
        world.hub.budget.per_hour = 1000
        world.tick()
        self.assertIn("factory:awaiting-approval", world.hub.issue_labels[42])
        self.assertEqual(len(world.hub.comments[42]), 1)

    def test_a_default_branch_without_a_guard_is_said_on_the_page_and_the_issue(self):
        world = World(self)
        world.hub.protection = BranchProtection("main", (), False, 0.0)
        world.ask()
        world.until_state("awaiting_approval")
        self.assertEqual((world.status.default_branch_protected, world.status.warnings), (False, ("default_branch_unprotected",)))
        (path,) = world.hub.comments[42].values()
        self.assertIn("has no required check", Path(path).read_text(encoding="utf-8"))

    def test_an_unchanged_state_writes_nothing(self):
        world = World(self)
        world.ask()
        world.until_state("awaiting_approval")
        world.tick()
        before = list(world.hub.writes)
        for _ in range(5):
            world.tick()
        self.assertEqual(world.hub.writes, before)


    def test_the_report_is_written_once_or_when_that_is_not_sure_not_at_all(self):
        world = World(self)
        world.ask()
        world.until_state("awaiting_approval")
        world.approve()
        world.hub.broken = ("final_report",)
        world.until_state("done")
        world.hub.broken = ()
        for _ in range(3):
            world.tick()
        self.assertEqual(sum("final_report" in line for line in world.logged), 1)
        (path,) = world.hub.comments[42].values()  # the status comment, with both pull requests
        text = Path(path).read_text(encoding="utf-8")
        self.assertIn("/pull/100", text)
        self.assertIn("/pull/101", text)


class ActionTests(unittest.TestCase):
    def test_an_action_that_does_not_fit_says_why(self):
        world = World(self)
        world.ask()
        world.tick()
        request = world.request.id
        asked = {
            world.press("resume", request): "not_needs_attention",
            world.press("approve", request, plan_hash="0" * 64): "not_awaiting_approval",
            world.press("cancel", "req-ffffffffffff"): "unknown_request",
            world.press("settings", poll_seconds=1): "not_valid",
            world.press("settings", repo="other-org/other"): "not_valid",
            world.press("create", title="T", body="B", repo="other-org/other"): "other_repo",
            world.press("cancel", request): "taken",
            world.press("cancel", request): "terminal",
        }
        world.tick()
        self.assertEqual({action: world.outcome(action).code for action in asked}, asked)
        self.assertEqual(world.store.inbox(), [])

    def test_no_label_a_person_sets_is_one_the_factory_sets(self):
        # The factory would approve its own plans, or start a request at the end of every other.
        world = World(self)
        asked = [
            world.press("settings", labels={"approve": "factory:awaiting-approval"}),
            world.press("settings", labels={"trigger": "Factory:Done"}),
            world.press("settings", labels={"approve": "Factory"}),
        ]
        world.tick()
        self.assertEqual([world.outcome(action).code for action in asked], ["not_valid"] * 3)
        self.assertEqual(world.store.load().settings, world.settings)

    def test_an_inbox_that_cannot_be_read_is_said_and_read_again(self):
        world = World(self)
        world.ask()
        world.tick()
        action = world.press("cancel", world.request.id)
        inbox = world.store.inbox
        world.store.inbox = mock.Mock(side_effect=PermissionError("one file"))
        for _ in range(2):
            world.tick()
            self.assertIn("inbox_unreadable", world.status.warnings)
            self.assertIsNone(world.outcome(action))
        self.assertTrue(any(line.startswith("the inbox: ") for line in world.logged))
        world.store.inbox = inbox
        world.tick()
        self.assertEqual((world.outcome(action).code, world.request.state), ("taken", "cancelled"))
        self.assertNotIn("inbox_unreadable", world.status.warnings)

    def test_settings_change_the_fields_they_name(self):
        world = World(self)
        world.press("settings", poll_seconds=30, labels={"trigger": "build-it"})
        world.tick()
        settings = world.store.load().settings
        self.assertEqual((settings.poll_seconds, settings.labels.trigger, settings.labels.stop, settings.repo), (30, "build-it", "factory:stop", REPO))


class CrashTests(unittest.TestCase):
    """The process dies before and after every save, settle, GitHub write, start and worktree, one place at a time. The next
    process goes on from there and does nothing twice."""

    def walk(self, world: World, die_at: int | None) -> None:
        """One request from the label to the end, by the page's approval, with one death on the way."""
        world.die_at = die_at
        world.ask()
        pressed = None
        for _ in range(80):
            state = world.store.load()
            if state.requests:
                if state.requests[-1].state == "awaiting_approval" and pressed is None:
                    pressed = world.press("approve", state.requests[-1].id, plan_hash=state.requests[-1].plan_hash)
                if state.requests[-1].state == "done" and world.die_at is None and not world.store.inbox():
                    break
            try:
                world.tick()
            except Crash:
                world.now += 60
                world.start()
        for _ in range(3):
            world.tick()
        self.pressed = pressed

    # Every place, in four tests: together they take a while, and four processes can share them.
    def test_a_death_at_any_write_does_nothing_twice_places_1_5_9(self):
        self.die_everywhere(0)

    def test_a_death_at_any_write_does_nothing_twice_places_2_6_10(self):
        self.die_everywhere(1)

    def test_a_death_at_any_write_does_nothing_twice_places_3_7_11(self):
        self.die_everywhere(2)

    def test_a_death_at_any_write_does_nothing_twice_places_4_8_12(self):
        self.die_everywhere(3)

    def die_everywhere(self, part: int) -> None:
        straight = World(self)
        self.walk(straight, None)
        self.assertEqual(straight.host.labels(), WHOLE_WAY)
        places = list(straight.points)
        self.assertGreater(len(places), 200)
        for at, place in list(enumerate(places, 1))[part::4]:
            with self.subTest(at=at, place=place):
                world = World(self)
                self.walk(world, at)
                self.assertEqual(world.request.state, "done")
                self.assertEqual(world.host.labels(), WHOLE_WAY)
                self.assertEqual({run.status for run in world.request.runs}, {"finished"})
                writes = [(what, target) for what, target, _detail in world.hub.writes]
                self.assertEqual(sum(what == "create_pr" for what, _target in writes), 2)
                self.assertEqual([number for what, number in writes if what == "merge"], [100, 101])
                comments = [Path(path).name for path in world.hub.comments[42].values()]
                self.assertEqual(comments.count("status-comment.md"), 1)
                # The report is written at most once: a death between "sending" and the write leaves it out, and only that one.
                self.assertEqual(comments.count("final-report.md"), 0 if place == "before final_report" else 1)
                self.assertEqual(world.kinds(), straight.kinds())
                outcome = world.outcome(self.pressed)
                self.assertEqual((outcome.ok, outcome.code), (True, "taken"))
                self.assertEqual(world.trees.there, set())

    def test_an_action_answers_the_truth_wherever_the_process_died(self):
        def stopped(world: World) -> str:
            world.host.scripts["-/design_plan"] = ["it broke"] * 3
            world.until_state("needs_attention")
            return world.press("resume", world.request.id)

        def ready(world: World) -> str:
            world.until_state("awaiting_approval")
            return world.press("approve", world.request.id, plan_hash=world.request.plan_hash)

        def changed(world: World) -> str:
            action = ready(world)
            world.hub.edit_issue(42, "TITLE", "ANOTHER BODY")
            return action

        def running(world: World) -> str:
            world.tick()
            return world.press("cancel", world.request.id)

        cases = {
            "create": (lambda world: world.press("create", title="T", body="B"), "taken", "created", 2),
            "approve": (ready, "taken", "approved", 1),
            "approve of a changed text": (changed, "not_the_text_that_was_planned", "input_changed", 1),
            "resume": (stopped, "taken", "resumed", 1),
            "cancel": (running, "taken", "cancelled", 1),
            "settings": (lambda world: world.press("settings", poll_seconds=30), "taken", None, 0),
        }
        for name, (prepare, code, kind, times) in cases.items():
            for at in range(1, 13):
                with self.subTest(name, at=at):
                    world = World(self)
                    world.ask()
                    world.tick()
                    action = prepare(world)
                    world.die_at = len(world.points) + at
                    try:
                        world.tick()
                    except Crash:
                        world.now += 60
                        world.start()
                    world.die_at = None
                    world.tick()
                    self.assertEqual(world.outcome(action).code, code)
                    events = [event.kind for request in world.store.load().requests for event in request.events]
                    self.assertEqual(events.count(kind), times)
                    if name == "settings":
                        self.assertEqual(world.store.load().settings.poll_seconds, 30)


class ProcessTests(unittest.TestCase):
    def test_one_process_per_data_folder(self):
        world = World(self)
        first, second = resident.Lease(world.root), resident.Lease(world.root)
        self.assertTrue(first.take())
        self.assertFalse(second.take())
        with mock.patch.dict(os.environ, clear=False) as environ, mock.patch("sys.stderr"):
            environ.pop("KIROCREW_SESSION_KEY", None)
            self.assertEqual(resident.main(["--data", str(world.folder), "--repo", REPO]), 1)
        first.beat(5.0)
        self.assertEqual(json.loads((world.root / "lease.json").read_text(encoding="utf-8")), {"pid": os.getpid(), "heartbeat": 5.0})
        first.release()
        self.assertTrue(second.take())
        second.release()

    def test_a_signal_ends_it_after_the_tick_it_is_in(self):
        for name in (signal.SIGINT, signal.SIGTERM):
            with self.subTest(name):
                world = World(self)
                world.ask()
                tick, ticks = world.process.tick, []

                def interrupted() -> None:
                    os.kill(os.getpid(), name)
                    tick()
                    ticks.append(world.request.state)

                world.process.tick = interrupted
                before = signal.getsignal(name)
                with mock.patch.dict(os.environ, clear=False) as environ, mock.patch("sys.stderr"), mock.patch.object(resident, "build", lambda *_: world.process):
                    environ.pop("KIROCREW_SESSION_KEY", None)
                    self.assertEqual(resident.main(["--data", str(world.folder), "--repo", REPO]), 0)
                self.assertEqual(ticks, ["intake"])
                self.assertEqual((world.status.alive, world.status.pid), (False, None))
                self.assertIs(signal.getsignal(name), before)
                after = resident.Lease(world.root)
                self.assertTrue(after.take())
                after.release()

    def test_it_does_not_start_inside_an_agent_session(self):
        with mock.patch.dict(os.environ, {"KIROCREW_SESSION_KEY": "chat-1"}), mock.patch("sys.stderr"), tempfile.TemporaryDirectory() as folder:
            self.assertEqual(resident.main(["--data", folder, "--repo", REPO]), 2)
            self.assertEqual(os.listdir(folder), [])

    def test_a_tick_that_breaks_is_said_and_the_next_one_comes(self):
        world, stop, said = World(self), resident.Stop(), []
        ticks = iter([OSError("no space"), None])

        def tick() -> None:
            problem = next(ticks)
            if problem is not None:
                raise problem
            stop()

        world.process.tick = tick
        world.process.state = dataclasses.replace(world.process.state, settings=Settings(poll_seconds=5))
        lease = resident.Lease(world.root)
        self.assertTrue(lease.take())
        with mock.patch.object(resident.time, "sleep"), mock.patch.object(resident.time, "monotonic", side_effect=[0, 0, 9, 9, 99]):
            resident.run(world.process, lease, stop, said.append)
        lease.release()
        self.assertEqual(said, ["this tick ended early: OSError: no space"])

    def test_a_long_step_says_on_the_way_that_the_process_lives(self):
        world = World(self)
        world.ask()
        handed, alive = [], []
        world.process._trees = lambda settings, beat: handed.append(beat) or world.trees

        def clone() -> Path:
            for _ in range(30):  # ten minutes in one tick
                world.now += BEAT_SECONDS
                handed[-1]()  # as git's wait does
                alive.append(api.status(world.store, world.now).alive)  # what the page shows, by `last_tick`
            return world.trees.clone

        world.trees.refresh = clone
        world.until_state("awaiting_approval")
        self.assertGreaterEqual(len(alive), 30)
        self.assertEqual(set(alive), {True})
        self.assertGreater(30 * BEAT_SECONDS, api.SILENT_SECONDS)  # without a word on the way it would be shown as stopped
        self.assertEqual(world.host.labels(), WHOLE_WAY[:5])

    def test_the_folders_are_the_owners_alone(self):
        world = World(self)
        world.root.mkdir(mode=0o755)
        lease = resident.Lease(world.root)
        self.assertTrue(lease.take())
        lease.release()
        world.press("create", title="T", body="B")
        world.tick()
        for folder in (world.root, world.root / "requests"):
            self.assertEqual(folder.stat().st_mode & 0o777, 0o700)

    def test_without_a_token_nothing_is_started_and_the_status_says_so(self):
        world = World(self)
        world.process = resident.Resident(world.store, lambda settings: None, zero_cost, runner.SpawnLauncher(world.host, world.host.records), lambda settings, beat: world.trees, world.root, clock=lambda: world.now, token_source="none")
        world.press("create", title="T", body="B")
        world.process.tick()
        self.assertEqual((world.status.token_source, world.request.state, world.host.runs), ("none", "intake", {}))


class RealGitTests(unittest.TestCase):
    """The same way through a real repository: two folders on this disk, no network."""

    def test_the_second_unit_starts_from_the_first_ones_merge(self):
        world = World(self, trees=GitTrees)
        world.ask()
        world.until_state("awaiting_approval")
        world.approve()
        world.until_state("done")
        self.assertEqual(world.host.labels(), WHOLE_WAY)
        self.assertEqual(world.trees.seen, {"u1": ["README"], "u2": ["README", "u1.txt"]})
        self.assertEqual(sorted(world.trees.git(world.trees.origin, "ls-tree", "--name-only", "main").splitlines()), ["README", "u1.txt", "u2.txt"])
        self.assertEqual(world.trees.left(), [])


class GitTrees(Worktrees):
    def __init__(self, world: World):
        self.world = world
        self.origin = world.folder / "origin.git"
        self.side = world.folder / "side"
        self.seen: dict[str, list[str]] = {}
        env = {"PATH": os.environ["PATH"], "HOME": str(world.folder), "GIT_CONFIG_NOSYSTEM": "1"}
        for who in ("AUTHOR", "COMMITTER"):
            env |= {f"GIT_{who}_NAME": "t", f"GIT_{who}_EMAIL": "t@example.invalid"}
        self.environ = env
        self.git(world.folder, "init", "--quiet", "--bare", "-b", "main", str(self.origin))
        self.git(world.folder, "clone", "--quiet", str(self.origin), str(self.side))
        (self.side / "README").write_text("x", encoding="utf-8")
        self.git(self.side, "add", "README")
        self.git(self.side, "commit", "--quiet", "-m", "start")
        self.git(self.side, "push", "--quiet", "origin", "HEAD:main")
        super().__init__(world.root, REPO, remote=str(self.origin), environ=env)

    def git(self, where: Path, *args: str) -> str:
        return subprocess.run(["git", "-C", str(where), *args], env=self.environ, capture_output=True, text=True, check=True).stdout.strip()

    def commit(self, request_id: str, unit_id: str, branch: str, stage: str) -> None:
        tree = self.path(request_id, unit_id)
        self.seen[unit_id] = sorted(path.name for path in tree.iterdir() if path.name != ".git")
        (tree / f"{unit_id}.txt").write_text("x", encoding="utf-8")
        self.git(tree, "add", f"{unit_id}.txt")
        self.git(tree, "commit", "--quiet", "-m", unit_id)

    def push(self, request_id: str, unit_id: str, branch: str) -> str:
        tree = self.path(request_id, unit_id)
        self.git(tree, "push", "--quiet", "origin", branch)
        return self.git(tree, "rev-parse", "HEAD")

    def merged(self, number: int) -> None:
        self.git(self.side, "pull", "--quiet", "origin", "main")
        self.git(self.side, "fetch", "--quiet", "origin", self.world.hub.pr_branches[number])
        self.git(self.side, "merge", "--quiet", "--no-ff", "-m", "merge", "FETCH_HEAD")
        self.git(self.side, "push", "--quiet", "origin", "HEAD:main")


if __name__ == "__main__":
    unittest.main()
