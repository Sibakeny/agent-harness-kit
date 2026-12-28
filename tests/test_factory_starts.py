"""The second way to start a role: the resident process asks in a folder, the app's backend starts. Nothing real behind it.

`AppWorld` is the world of the resident tests with that way switched on. Its backend is a `Starter` that looks whenever the
resident process waits, and its Kiro Crew is `Host`. The one part that speaks HTTP (`start_role`) talks to `Gateway`, a server
on this machine that a test starts and that answers what the test says.
"""
from __future__ import annotations

import contextlib
import dataclasses
import hashlib
import hmac
import http.server
import io
import json
import os
import subprocess
import sys
import tempfile
import threading
import time
import unittest
from pathlib import Path
from unittest import mock

import backend_path
from factory_sample import QA_ID, event, issue_request, qa_run, qa_stage_run, qa_stopped_for_cost, qa_to_checking, qa_to_reported, to_approval
from kiro_home import fixture_home
from test_factory_resident import HEAD_A, QA_WAY, REPO, T0, WHOLE_WAY, Crash, World, status_comment

import kit
import server
from factory import machine, resident, runner, starter, starts
from factory.disk_store import DiskStore
from factory.model import ROLE_EFFORTS, STAGES, START_WAYS, Malformed, RunRef, Settings, StageRun, empty_state
from factory.runner import Busy, NotStarted, Unsure
from factory.starter import Refused, Starter, start_role, stop_run
from factory.starts import GOOD_FOR, IN_USE, SILENT, WAIT, AppLauncher, name_of, place
from factory.store import RECORD

SECRET = "SECRET-OF-THE-APP-0123456789"
TOKEN = "TOKEN+OF/THE=APP-0123456789"
RUN_ID = "0123456789abcdef"
REQUEST = "req-0123456789ab"
QA_NAME = f"{QA_ID}.-.qa_function.1"  # the first stage run of the sample QA run, as its files are named
QA_TASK = f"Factory run: {QA_ID}/-/qa_function/1\nCheck the commit."
COPIES = backend_path.ROOT / "agents"


class AppWorld(World):
    """A world whose resident process was started with `--start-with app`, and the app's backend beside it."""

    def __init__(self, case: unittest.TestCase, **settings):
        self.backend = True
        self.begun: list[tuple[str, str, str]] = []
        self.efforts: list[str] = []  # the reasoning effort of each start in `begun`
        self.answers: list = []  # what the next starts do instead of starting: an error to raise
        self.ended: list[str] = []  # the runs the backend was asked to end, in order
        self.stop_answers: list = []  # what the next stops do instead of stopping: an error to raise, or a code to answer
        super().__init__(case, **settings)

    def start(self) -> None:
        if not isinstance(self.store, DiskStore):
            self.store = DiskStore(self.root)
            self.store.save(dataclasses.replace(empty_state(), revision=1, settings=self.settings))
        super().start()
        self.new_backend()

    def launcher(self) -> runner.Launcher:
        return AppLauncher(self.root, self.host, self.host.records, lambda pid: True, lambda: self.now, self.wait)

    def new_backend(self) -> None:
        self.starter = Starter(self.folder, self.begin, lambda: self.now, self.end)

    def begin(self, role: str, model: str, task: str, in_time, effort: str) -> str:
        self.begun.append((role, model, starts.label_of(task)))
        self.efforts.append(effort)
        if self.answers:
            raise self.answers.pop(0)
        return self.host.arrive(["kirocrew", "spawn", "run", "--async", "--agent", role, "--model", model, task])

    def end(self, run_id: str) -> str:
        """`stop_run`, as far as the fake Kiro Crew goes: a run at work is stopped, a start that waits is cancelled."""
        self.ended.append(run_id)
        if self.stop_answers:
            answer = self.stop_answers.pop(0)
            if isinstance(answer, Exception):
                raise answer
            return answer
        return "stopped" if self.host.stop(run_id) else "gone"

    def look(self) -> None:
        if self.backend:
            try:
                self.starter.look()
            except Crash:
                self.new_backend()

    def wait(self, seconds: float) -> None:
        self.now += seconds
        self.look()

    def tick(self, work: bool = True, seconds: float = 60) -> None:
        self.look()
        super().tick(work, seconds)

    @property
    def starts(self) -> Path:
        return self.root / "starts"

    def files(self) -> list[str]:
        return sorted(one for one in os.listdir(self.starts) if one.startswith("req-"))

    def intake(self) -> AppWorld:
        """Asked for, and the first role is the next thing to start."""
        self.ask()
        return self


class DefaultTests(unittest.TestCase):
    def test_without_the_switch_the_command_starts_the_roles_and_nothing_is_written_for_the_backend(self):
        world = World(self)
        disk = DiskStore(world.root)
        disk.save(dataclasses.replace(empty_state(), revision=1, settings=world.settings))
        world.store = disk
        world.start()
        world.ask()
        look = Starter(world.folder, mock.Mock(side_effect=AssertionError), lambda: world.now).look
        world.until(lambda: look() or (disk.load().requests and world.request.state == "awaiting_approval"))
        world.approve()
        world.until(lambda: look() or world.request.state == "done")
        self.assertEqual(world.host.labels(), WHOLE_WAY)
        self.assertEqual(len(world.host.starts()), len(WHOLE_WAY))
        for run, argv in zip(world.request.runs, world.host.starts()):
            self.assertEqual(argv[:8], ["kirocrew", "spawn", "run", "--async", "--agent", run.role, "--model", run.model])
            self.assertEqual(len(argv), 9)
        self.assertFalse(os.path.lexists(world.root / "starts"))

    def test_the_program_takes_the_old_way_unless_it_is_told_otherwise(self):
        there = mock.patch.object(resident.shutil, "which", return_value="/there")  # the machine that runs the tests may have no kirocrew
        with tempfile.TemporaryDirectory() as folder, mock.patch.dict(os.environ), mock.patch("sys.stderr"), there:
            os.environ.pop("KIROCREW_SESSION_KEY", None)
            for more, wanted in (([], "cli"), (["--start-with", "cli"], "cli"), (["--start-with", "app"], "app")):
                with mock.patch.object(resident, "build", side_effect=ValueError) as build:
                    self.assertEqual(resident.main(["--data", folder, "--repo", REPO, *more]), 2)
                self.assertEqual(build.call_args.args[3], wanted)
            with self.assertRaises(SystemExit):
                resident.main(["--data", folder, "--repo", REPO, "--start-with", "both"])

    def test_a_machine_without_the_file_locks_is_told_in_one_line(self):
        start = "import sys; sys.modules['fcntl'] = None; from factory import resident; sys.exit(resident.main(sys.argv[1:]))"
        env = {name: value for name, value in os.environ.items() if name != "KIROCREW_SESSION_KEY"} | {"PYTHONPATH": str(backend_path.ROOT / "backend")}
        for way in ("cli", "app"):
            with self.subTest(way), tempfile.TemporaryDirectory() as folder:
                ended = subprocess.run([sys.executable, "-c", start, "--data", folder, "--repo", REPO, "--start-with", way], env=env, capture_output=True, text=True, timeout=30)
                self.assertEqual((ended.returncode, ended.stdout, os.listdir(folder)), (2, "", []))
                (line,) = ended.stderr.splitlines()
                self.assertIn("cannot start: the factory does not run on this machine", line)

    def test_the_real_parts_are_put_together_for_either_way(self):
        def run_gh(args, stdin, env, folder):
            return 0, b'{"login": "factory-bot"}', b""

        with mock.patch("factory.github.run_gh", run_gh):
            for way, kind in (((), runner.SpawnLauncher), (("cli",), runner.SpawnLauncher), (("app",), AppLauncher)):
                world = World(self)
                process = resident.build(world.root, REPO, world.logged.append, *way)
                self.assertIs(type(process.launcher), kind)
                self.assertEqual(os.path.lexists(world.root / "starts"), kind is AppLauncher)


class SwitchedWorld(AppWorld):
    """A world whose next resident process can be started the other way, over the record of the one before."""

    def __init__(self, case: unittest.TestCase, way: str):
        self.way = way
        super().__init__(case)

    def launcher(self) -> runner.Launcher:
        return super().launcher() if self.way == "app" else World.launcher(self)

    def again(self, way: str) -> None:
        self.way = way
        self.logged.clear()
        self.start()

    @property
    def said(self) -> tuple[str | None, tuple[str, ...]]:
        return self.status.start_with, self.status.warnings

    def warned(self, *more: str) -> tuple[str, ...]:
        """The warnings the status has under this way: the command passes no effort on, so `cli` always says so."""
        return tuple(sorted({*more} | ({"role_efforts_not_passed"} if self.way == "cli" else set())))


class StartWayTests(unittest.TestCase):
    """How the factory was started is on its record, and a start the other way is said."""

    def test_the_status_says_how_this_process_starts_the_roles_and_keeps_it_once_it_ended(self):
        for way in START_WAYS:
            with self.subTest(way):
                world = SwitchedWorld(self, way)
                self.assertIsNone(world.status.start_with)  # nobody has started anything yet
                world.tick()
                self.assertEqual((world.said, world.logged), ((way, world.warned()), []))
                world.process.goodbye()
                self.assertEqual((world.status.alive, world.said), (False, (way, world.warned())))

    def test_a_start_the_other_way_is_one_line_in_the_log_and_a_warning_for_as_long_as_that_process_lives(self):
        for before, now, how in (("app", "cli", "start it with `--start-with app`"), ("cli", "app", "start it without `--start-with app`")):
            with self.subTest(now):
                world = SwitchedWorld(self, before)
                world.tick()
                world.again(now)
                (line,) = world.logged  # said at the start, before the first tick
                self.assertIn(how, line)
                world.host.down = True
                world.tick()
                self.assertEqual(world.status.warnings, world.warned("gateway_unreachable", f"start_way_now_{now}"))
                world.host.down = False  # a warning that passes does not stay with this one
                for _ in range(3):
                    world.tick()
                    self.assertEqual(world.said, (now, world.warned(f"start_way_now_{now}")))
                world.process.goodbye()
                self.assertEqual(world.said, (now, world.warned(f"start_way_now_{now}")))
                self.assertEqual(world.logged, [line])
                world.again(now)  # as it was last: nothing changed
                world.tick()
                self.assertEqual((world.said, world.logged), ((now, world.warned()), []))
                world.again(before)
                world.tick()
                self.assertEqual((world.said, len(world.logged)), ((before, world.warned(f"start_way_now_{before}")), 1))

    def test_a_process_that_is_stopped_before_its_first_tick_has_said_it_too(self):
        world = SwitchedWorld(self, "app")
        world.tick()
        world.again("cli")
        world.process.goodbye()
        self.assertEqual(world.said, ("cli", ("role_efforts_not_passed", "start_way_now_cli")))

    def test_a_long_first_tick_does_not_show_how_the_last_process_was_started(self):
        world = SwitchedWorld(self, "app")
        world.tick()
        world.again("cli")
        world.now += resident.BEAT_EVERY
        world.process.beat()
        self.assertEqual((world.status.alive, world.said), (True, ("cli", ("role_efforts_not_passed", "start_way_now_cli"))))
        world.again("cli")
        world.now += resident.BEAT_EVERY
        world.process.beat()  # the warning on record is the last process's, and so is the change
        self.assertEqual(world.said, ("cli", ("role_efforts_not_passed",)))

    def seen(self, before: str, asked: bool) -> SwitchedWorld:
        """A process that saw how one role started: with a question to a person, or without one."""
        world = SwitchedWorld(self, before)
        world.host.scripts["-/intake"] = ["hang"] * 20
        world.host.asks_to_start = asked
        world.ask()
        world.tick()
        world.tick()
        world.host.start_waiting()
        world.host.asks_to_start = False
        world.tick()
        self.assertEqual((world.request.runs[0].status, world.status.unattended_possible), ("running", not asked))
        world.process.goodbye()
        return world

    def test_whether_it_can_run_alone_is_not_known_after_a_start_the_other_way_until_a_role_starts(self):
        for before, now, asked, slow in (
            ("cli", "app", True, False), ("cli", "app", True, True), ("cli", "app", False, False), ("app", "cli", False, False), ("app", "cli", False, True),
            (None, "app", True, False), (None, "cli", False, True),
        ):
            with self.subTest(before=before, now=now, asked=asked, slow=slow):
                world = self.seen(before or "cli", asked)
                if before is None:  # a record of an earlier version
                    state = world.store.load()
                    world.store.save(dataclasses.replace(state, revision=state.revision + 1, status=dataclasses.replace(state.status, start_with=None)))
                world.again(now)
                if slow:  # it says that it lives before its first tick has ended
                    world.now += resident.BEAT_EVERY
                    world.process.beat()
                    self.assertEqual((world.status.start_with, world.status.unattended_possible), (now, None))
                for _ in range(2):
                    world.tick(work=False)
                    self.assertIsNone(world.status.unattended_possible)
                world.again(now)  # as it was last, and nothing is known yet
                world.tick()
                self.assertIsNone(world.status.unattended_possible)
                world.host.scripts["-/intake"] = []
                world.until_state("planning")
                world.tick()  # the role after that one is seen at work
                world.now += resident.BEAT_EVERY
                world.process.beat()
                self.assertIs(world.status.unattended_possible, True)

    def test_whether_it_can_run_alone_stays_known_when_it_is_started_as_before(self):
        for way in START_WAYS:
            for asked in (False, True) if way == "cli" else (False,):
                with self.subTest(way, asked=asked):
                    world = self.seen(way, asked)
                    world.again(way)
                    world.now += resident.BEAT_EVERY
                    world.process.beat()
                    self.assertIs(world.status.unattended_possible, not asked)
                    world.tick()
                    self.assertIs(world.status.unattended_possible, not asked)

    def test_a_machine_that_asks_before_a_tool_cannot_run_alone_whichever_way_it_is_started(self):
        for before, now in (("cli", "app"), ("app", "cli"), ("cli", "cli")):
            with self.subTest(before=before, now=now):
                world = SwitchedWorld(self, before)
                world.host.mode = "normal"
                world.tick()
                world.again(now)
                world.now += resident.BEAT_EVERY
                world.process.beat()
                self.assertIs(world.status.unattended_possible, False)
                world.tick()
                self.assertIs(world.status.unattended_possible, False)
                world.host.mode = "auto"
                world.tick()
                self.assertIsNone(world.status.unattended_possible)

    def test_a_record_that_does_not_say_or_says_what_nobody_knows_gives_no_warning(self):
        for way in START_WAYS:
            for left in (None, "robot", 7, ["app"], {"way": "app"}):
                with self.subTest(way, left=left):
                    world = SwitchedWorld(self, "app")
                    world.tick()
                    path = world.root / RECORD / "state.json"
                    data = json.loads(path.read_text(encoding="utf-8"))
                    self.assertEqual(data["cursor"].pop("start_with"), "app")
                    if left is not None:
                        data["cursor"]["start_with"] = left
                    path.write_text(json.dumps(data), encoding="utf-8")
                    world.again(way)
                    self.assertIsNone(world.status.start_with)
                    world.tick()
                    self.assertEqual((world.said, world.logged), ((way, world.warned()), []))

    def test_the_real_program_goes_by_the_record_and_leaves_the_repository_out_of_it(self):
        """Also with another repository, which the program puts on the record before it looks at how it was started."""
        with mock.patch("factory.github.run_gh", lambda args, stdin, env, folder: (0, b'{"login": "factory-bot"}', b"")):
            world, said = World(self), []
            for repo, way, lines in ((REPO, "app", 0), (REPO, "app", 0), ("other/place", "cli", 1), ("other/place", "cli", 1), (REPO, "app", 2)):
                resident.build(world.root, repo, said.append, way).goodbye()
                self.assertEqual((DiskStore(world.root).load().status.start_with, len(said)), (way, lines))


class WholeWayTests(unittest.TestCase):
    def test_every_role_is_started_by_the_backend_and_by_no_command(self):
        world = AppWorld(self).intake()
        world.until_state("awaiting_approval")
        world.approve()
        world.until_state("done")
        self.assertEqual(world.host.labels(), WHOLE_WAY)
        self.assertEqual(world.host.starts(), [])
        self.assertEqual(world.begun, [(run.role, run.model, f"Factory run: {world.request.id}/{run.id.replace(':', '/')}") for run in world.request.runs])
        # Each role at the kit's default effort, and the record says which: this way passes it on, so no warning says it does not.
        self.assertEqual(world.efforts, [ROLE_EFFORTS[run.role] for run in world.request.runs])
        self.assertEqual([run.effort for run in world.request.runs], world.efforts)
        self.assertTrue(all(run.status == "finished" for run in world.request.runs))
        self.assertEqual((world.logged, world.status.warnings), ([], ()))
        self.assertNotIn("ahk-factory", (world.root / RECORD / "state.json").read_text(encoding="utf-8"))
        self.assertEqual(world.starts.stat().st_mode & 0o777, 0o700)

    def test_a_qa_run_is_checked_by_the_backends_starts_and_by_no_command(self):
        world = AppWorld(self)
        world.tick()  # the first tick runs nothing of what is open then
        world.hub.set_checks(HEAD_A, "green", total=2)
        world.open_pr()
        world.until_qa("reported")
        self.assertEqual(world.host.labels(), QA_WAY)
        self.assertEqual(world.host.starts(), [])
        self.assertEqual(world.begun, [(run.role, run.model, f"Factory run: {world.qa.id}/{run.id.replace(':', '/')}") for run in world.qa.runs])
        self.assertEqual(world.efforts, [run.effort for run in world.qa.runs])
        self.assertTrue(all(run.status == "finished" for run in world.qa.runs))
        self.assertEqual(world.status.warnings, ())

    def test_a_role_runs_at_the_effort_the_settings_name_and_the_record_says_which(self):
        world = AppWorld(self, role_efforts={"ahk-product": "low"}).intake()
        world.until(lambda: world.begun)
        self.assertEqual((world.efforts, world.request.runs[0].effort), (["low"], "low"))
        world.press("settings", role_efforts={"ahk-architect": "max"})  # from the next start on; a role left out goes by the kit's default
        world.until_state("awaiting_approval")
        by_role = {run.role: run.effort for run in world.request.runs}
        self.assertEqual((by_role["ahk-architect"], by_role["ahk-delivery"], by_role["ahk-product"]), ("max", ROLE_EFFORTS["ahk-delivery"], "low"))
        self.assertEqual(world.efforts, [run.effort for run in world.request.runs])

    def test_an_ask_is_whole_from_the_moment_it_is_there(self):
        world, seen, replace = AppWorld(self).intake(), [], os.replace

        def spy(source, target, **more):
            if str(target).endswith(".ask.json"):
                seen.append((os.path.lexists(target), json.loads(Path(source).read_text(encoding="utf-8"))))
            replace(source, target, **more)

        with mock.patch("os.replace", spy):
            world.until(lambda: world.begun)
        ((there, ask),) = seen
        self.assertFalse(there)
        self.assertEqual(sorted(ask), ["good_until", "model", "reasoning_effort", "role", "task"])
        self.assertEqual((ask["role"], ask["model"], ask["reasoning_effort"]), (*world.begun[0][:2], world.efforts[0]))

    def test_a_start_is_heard_of_at_the_first_look_and_its_clock_is_not_spent(self):
        world = AppWorld(self).intake()
        world.until(lambda: world.begun)
        (run,) = world.request.runs
        self.assertLessEqual(world.now - 60 - run.started_at, 1)


class OnceTests(unittest.TestCase):
    """A label is started once, whoever dies in the middle."""

    def test_a_backend_that_dies_after_it_took_a_start_makes_no_second_one(self):
        for arrived in (True, False):
            with self.subTest(arrived=arrived):
                world = AppWorld(self).intake()
                begin = world.begin

                def dies(role, model, task, in_time, effort):
                    if arrived:
                        begin(role, model, task, in_time, effort)
                    else:
                        world.begun.append((role, model, starts.label_of(task)))
                    world.starter._begin = begin
                    raise Crash

                world.starter._begin = dies
                world.until(lambda: world.begun)
                (run,) = world.request.runs
                self.assertEqual((run.status, run.ref), ("starting", None))
                self.assertTrue(run.note.startswith(resident.UNANSWERED), run.note)
                if arrived:  # the board knows it by its label
                    world.until_state("awaiting_approval")
                    self.assertEqual(world.host.labels(), WHOLE_WAY[:5])
                else:  # given up after its time, and the next one is another run
                    world.until(lambda: len(world.begun) > 1)
                    self.assertEqual([label.rsplit("/", 1)[1] for _role, _model, label in world.begun], ["1", "2"])

    def test_a_second_ask_for_what_was_taken_is_thrown_away(self):
        world = AppWorld(self).intake()
        world.until(lambda: world.begun)
        name = name_of(world.begun[0][2])
        world.starter._store = mock.Mock()
        answer = place(world.starts, name, "answer").read_text(encoding="utf-8")
        for there in (answer, None):
            if there is None:
                place(world.starts, name, "answer").unlink()
            place(world.starts, name, "ask").write_text(place(world.starts, name, "taken").read_text(encoding="utf-8"), encoding="utf-8")
            world.look()
            self.assertEqual(len(world.begun), 1)
            self.assertFalse(place(world.starts, name, "ask").exists())
            self.assertEqual(place(world.starts, name, "answer").exists(), there is not None)

    def test_the_resident_process_does_not_ask_again_for_what_was_taken(self):
        world = AppWorld(self)
        world.look()
        task = f"Factory run: {REQUEST}/-/intake/1\n"
        world.process.launcher.approval_mode()
        place(world.starts, name_of(task.strip()), "taken").write_text("{}", encoding="utf-8")
        with self.assertRaises(Unsure):
            world.process.launcher.start("ahk-product", "sonnet", task)
        self.assertEqual((world.files(), world.now), ([f"{REQUEST}.-.intake.1.taken.json"], T0))  # and nothing is waited for
        place(world.starts, name_of(task.strip()), "answer").write_text(json.dumps({"id": RUN_ID}), encoding="utf-8")
        self.assertEqual(world.process.launcher.start("ahk-product", "sonnet", task), RUN_ID)

    def test_of_two_backends_one_works(self):
        world = AppWorld(self).intake()
        with starter._alone(world.starts) as first:
            self.assertTrue(first)
            world.look()
            self.assertEqual({*os.listdir(world.starts)}, {".lock", "in-use.json"})  # not even a sign of life
        world.until(lambda: world.begun)
        others = [Starter(world.folder, world.begin, lambda: world.now) for _ in range(3)]
        for other in others:
            other.look()
        self.assertEqual(len(world.begun), 1)

    def test_an_ask_is_taken_or_taken_back_and_never_both(self):
        world = AppWorld(self)
        launcher, name = world.process.launcher, f"{REQUEST}.-.intake.1"
        world.look()
        for _ in range(200):
            place(world.starts, name, "ask").write_text("{}", encoding="utf-8")
            gate, back = threading.Barrier(2), []

            def take_back() -> None:
                gate.wait()
                back.append(launcher._take_back(name))

            thread = threading.Thread(target=take_back)
            thread.start()
            gate.wait()
            world.starter._take(name)
            thread.join()
            taken = place(world.starts, name, "taken").exists()
            self.assertEqual(taken, place(world.starts, name, "answer").exists())
            self.assertNotEqual(back, [taken])
            for one in world.files():
                (world.starts / one).unlink()


class TimeTests(unittest.TestCase):
    def test_the_times_fit_into_each_other(self):
        self.assertLess(WAIT, GOOD_FOR)
        self.assertLess(GOOD_FOR + 10 + 30, resident.START_GRACE)  # and the two calls a start makes at the last moment
        self.assertLess(starter.BEAT + server.STARTS_SECONDS, SILENT / 2)

    def test_an_ask_counts_until_its_time_and_not_in_it(self):
        for left, begins in ((GOOD_FOR, True), (0.001, True), (0, False), (-0.001, False), (-3600, False), (GOOD_FOR + 2, False), (86400, False)):
            with self.subTest(left=left):
                desk = Desk(self)
                desk.ask(good_until=desk.now + left)
                self.assertEqual(desk.look(), {"id": RUN_ID} if begins else {"code": "late", "note": ""})
                self.assertEqual(len(desk.begun), int(begins))

    def test_the_time_is_looked_at_again_when_the_token_has_come(self):
        gateway, post = Gateway(self), starter._post
        for took, wanted in ((GOOD_FOR - 1, {"id": RUN_ID}), (GOOD_FOR, {"code": "late", "note": ""})):
            with self.subTest(took=took):
                desk = Desk(self)

                def slow(where, path, *more):
                    said = post(where, path, *more)
                    desk.now += took if path.endswith("/token") else 0
                    return said

                gateway.asked = []
                desk.starter._begin = lambda *ask: start_role(*ask, environ=gateway.environ())
                desk.ask()
                with mock.patch.object(starter, "_post", slow):
                    self.assertEqual(desk.look(), wanted)
                self.assertEqual(len(gateway.asked), 2 if "id" in wanted else 1)

    def test_a_backend_that_does_not_come_is_not_waited_for_long_and_finds_nothing_when_it_does(self):
        world = AppWorld(self).intake()
        world.look()
        world.backend, before = False, world.now
        world.tick(seconds=0)
        self.assertLessEqual(world.now - before, WAIT)
        self.assertEqual((world.request.runs, world.files()), ((), []))
        self.assertIn("kiro_crew_busy", world.status.warnings)
        self.assertEqual(world.request.stage_failures, 0)
        world.backend = True
        world.look()
        self.assertEqual(world.begun, [])

    def test_an_ask_a_dead_process_left_is_taken_back_and_asked_for_again(self):
        for later, begun in ((5, 0), (GOOD_FOR + 5, 0)):
            with self.subTest(later=later):
                world = AppWorld(self).intake()
                world.look()
                wait, world.process.launcher._sleep = world.wait, mock.Mock(side_effect=Crash)
                with self.assertRaises(Crash):
                    for _ in range(3):
                        world.tick()
                (run,) = world.request.runs
                self.assertEqual(world.files(), [f"{world.request.id}.-.intake.1.ask.json"])
                world.now += later
                if later > GOOD_FOR:
                    world.look()  # the backend comes first, and too late
                    self.assertEqual(world.files(), [f"{world.request.id}.-.intake.1.{what}.json" for what in ("answer", "taken")])
                self.assertEqual(len(world.begun), begun)
                world.start()
                self.assertEqual(world.process.launcher._sleep, wait)
                world.until_state("awaiting_approval")
                self.assertEqual(world.host.labels(), WHOLE_WAY[:5])
                self.assertEqual((world.request.runs[0].id, world.request.stage_failures), (run.id, 0))

    def test_what_was_stopped_or_came_to_the_ceiling_is_not_started(self):
        ends = {
            "cancelled": event("cancelled", "person:owner", T0 + 20),
            "ceiling": event("cost_ceiling_reached", "factory", T0 + 20, detail="x"),
        }
        for name, end in ends.items():
            with self.subTest(name):
                desk = Desk(self)
                desk.write(request=machine.apply(desk.request, end, desk.settings))
                desk.ask()
                self.assertEqual(desk.look()["code"], "not_on_record")
                self.assertEqual(desk.begun, [])

    def test_a_clock_that_went_back_starts_nothing_and_the_next_ask_works(self):
        desk = Desk(self)
        desk.ask(good_until=desk.now + GOOD_FOR)
        desk.now -= 7200
        desk.use()
        self.assertEqual(desk.look()["code"], "late")
        world = AppWorld(self).intake()
        world.look()
        world.now -= 7200  # the sign of life is from the future now, and is given anew
        world.until(lambda: world.begun)


class TakeBackTests(unittest.TestCase):
    def slow(self) -> tuple[AppWorld, str]:
        """The backend took the ask and says nothing while the resident process waits."""
        world = AppWorld(self).intake()
        world.look()

        def wait(seconds: float) -> None:
            world.now += seconds
            for one in world.files():
                if one.endswith(".ask.json"):
                    os.rename(world.starts / one, world.starts / one.replace(".ask.", ".taken."))

        world.process.launcher._sleep, world.backend = wait, False
        world.until(lambda: world.store.load().requests and world.request.runs)
        return world, f"{world.request.id}.-.intake.1"

    def answer(self, world: AppWorld, name: str, said: object) -> None:
        place(world.starts, name, "answer").write_text(json.dumps(said), encoding="utf-8")

    def test_a_start_that_was_taken_may_have_begun(self):
        world, name = self.slow()
        (run,) = world.request.runs
        self.assertEqual((run.status, run.ref), ("starting", None))
        self.assertTrue(run.note.startswith(resident.UNANSWERED))
        self.assertEqual(world.files(), [f"{name}.taken.json"])

    def test_the_id_that_comes_later_is_read_before_the_board(self):
        world, name = self.slow()
        run_id = world.host.arrive(["", "", "", "", "", "ahk-product", "", "sonnet", "a text that has no label"])
        self.answer(world, name, {"id": run_id})
        world.tick(work=False)
        (run,) = world.request.runs
        self.assertEqual((run.status, run.ref, run.note), ("running", RunRef("subagent", run_id), ""))

    def test_a_run_that_begins_after_the_board_was_read_is_not_taken_for_one_that_is_gone(self):
        world, name = self.slow()
        board, begun = world.process.launcher.board, []

        def then_it_begins():
            seen = board()
            if not begun:
                begun.append(world.host.arrive(["", "", "", "", "", "ahk-product", "", "sonnet", "a text that has no label"]))
                self.answer(world, name, {"id": begun[0]})
            return seen

        world.process.launcher.board = then_it_begins
        for status in ("starting", "running"):
            world.tick(work=False, seconds=1)
            self.assertEqual([run.status for run in world.request.runs], [status])

    def test_the_board_finds_it_when_no_id_comes(self):
        world, name = self.slow()
        run_id = world.host.arrive(["", "", "", "", "", "ahk-product", "", "sonnet", f"Factory run: {world.request.id}/-/intake/1\n"])
        world.tick(work=False)
        (run,) = world.request.runs
        self.assertEqual((run.status, run.ref), ("running", RunRef("subagent", run_id)))

    def test_a_refusal_that_comes_later_is_told_with_its_reason_and_without_our_folders(self):
        world, name = self.slow()
        self.answer(world, name, {"code": "refused", "note": f"no agent in {world.root}/x"})
        world.tick(work=False)
        run = world.request.runs[0]
        self.assertEqual((run.status, run.note), ("failed", f"no agent in <factory>/x; {resident.NOT_COUNTED}"))
        self.assertEqual((world.request.stage_failures, world.uncounted()), (0, ["-:intake:1"]))
        self.assertIn(starts.REFUSED["refused"], world.request.events[-1].data["detail"])

    def test_a_refusal_for_a_request_that_was_stopped_moves_nothing(self):
        world, name = self.slow()
        self.answer(world, name, {"code": "no_permission", "note": ""})
        world.press("cancel", world.request.id)
        world.tick(work=False)
        self.assertEqual((world.request.state, world.request.stage_failures), ("cancelled", 0))
        self.assertEqual((world.request.runs[0].status, world.request.runs[0].note), ("lost", starts.REFUSED["no_permission"]))

    def test_a_reason_that_passes_and_comes_later_is_no_failure(self):
        world, name = self.slow()
        self.answer(world, name, {"code": "busy", "note": "HTTP 429"})
        world.tick(work=False)
        self.assertEqual((world.request.runs, world.request.stage_failures), ((), 0))
        self.assertIn("kiro_crew_busy", world.status.warnings)
        world.backend, world.process.launcher._sleep = True, world.wait
        world.until(lambda: world.begun)
        self.assertEqual(world.request.runs[0].id, "-:intake:1")

    def test_what_is_no_answer_is_none(self):
        broken = [{}, [], "x", {"id": "no id"}, {"id": 7}, {"id": RUN_ID + "0"}, {"code": "made up", "note": "x"}, {"code": ["busy"]}, {"code": "unsure", "note": 7}]
        world, name = self.slow()
        for said in broken:
            with self.subTest(said=said):
                self.answer(world, name, said)
                world.tick(work=False, seconds=0)
                (run,) = world.request.runs
                self.assertEqual((run.status, run.ref), ("starting", None))


class BusyTests(unittest.TestCase):
    def test_a_reason_that_passes_costs_no_attempt_and_no_time(self):
        for code in starts.PASSES:
            with self.subTest(code):
                world = AppWorld(self).intake()
                world.answers = [Refused(code, "HTTP 429"), Refused(code)]
                world.until(lambda: world.begun)
                self.assertEqual((world.request.runs, world.request.stage_failures, len(world.begun)), ((), 0, 1))
                self.assertIn("kiro_crew_busy", world.status.warnings)
                self.assertIn(starts.PASSES[code], world.logged[-1])
                self.assertLess(world.now - T0, 2 * 60 + 2)
                world.until_state("awaiting_approval")
                self.assertEqual(world.host.labels(), WHOLE_WAY[:5])
                self.assertEqual({run.attempt for run in world.request.runs}, {1})

    def test_a_kiro_crew_that_is_slow_with_the_token_costs_no_attempt(self):
        gateway, post = Gateway(self), starter._post
        for name, trouble in (("no answer in time", TimeoutError), ("the line breaks", ConnectionResetError), ("nobody there", Refused("no_answer")), ("broken inside", (502, {}))):
            with self.subTest(name):
                world, tokens = AppWorld(self).intake(), []

                def slow(where, path, *more):
                    if path.endswith("/token"):
                        tokens.append(path)
                        if len(tokens) <= 4:
                            if isinstance(trouble, tuple):
                                return trouble
                            raise trouble
                    return post(where, path, *more)

                def begin(*ask):
                    start_role(*ask, environ=gateway.environ())
                    return world.begin(*ask)

                world.starter._begin = begin
                with mock.patch.object(starter, "_post", slow):
                    for asked in range(1, 5):  # more often than a stage may fail
                        world.tick()
                        self.assertEqual((len(tokens), world.request.runs, world.request.stage_failures), (asked, (), 0))
                        self.assertIn("kiro_crew_busy", world.status.warnings)
                    world.until(lambda: world.begun)
                self.assertEqual((world.request.state, world.request.runs[0].id), ("intake", "-:intake:1"))

    def test_without_a_fresh_sign_of_life_nothing_is_asked(self):
        signs = {
            "none": None, "old": T0 - SILENT - 1, "from the future": T0 + SILENT + 1, "no number": "now", "a truth": True,
            "no time": float("nan"), "too large": 10**400,
        }
        for name, at in signs.items():
            with self.subTest(name):
                world = AppWorld(self)
                if at is not None:
                    (world.starts / "alive.json").write_text(json.dumps({"at": at}), encoding="utf-8")
                world.process.launcher.approval_mode()
                with self.assertRaisesRegex(Busy, "no sign of life"):
                    world.process.launcher.start("ahk-product", "sonnet", f"Factory run: {REQUEST}/-/intake/1\n")
                self.assertEqual((world.files(), world.now), ([], T0))
        world = AppWorld(self)
        (world.starts / "alive.json").write_text(json.dumps({"at": T0 - SILENT}), encoding="utf-8")
        world.process.launcher.approval_mode()
        with self.assertRaisesRegex(Busy, "in time"):  # asked, and nobody came
            world.backend = False
            world.process.launcher.start("ahk-product", "sonnet", f"Factory run: {REQUEST}/-/intake/1\n")

    def test_the_places_and_the_hour_are_counted_by_the_backend_too(self):
        desk = Desk(self)
        other = machine.apply(dataclasses.replace(issue_request(), id="req-00000000000b"), event("intake_started", "factory", T0 + 1), desk.settings)
        still = {
            "at work": (other, "places"),
            "waits for a person": (machine.apply(other, event("cost_ceiling_reached", "factory", T0 + 2, detail="x"), desk.settings), None),
            "stopped": (machine.apply(other, event("cancelled", "person:owner", T0 + 2), desk.settings), None),
        }
        working = StageRun("-:intake:1", "intake", "ahk-product", "sonnet", None, 1, "running", RunRef("subagent", "b" * 16), T0, None, (), "")
        for name, (request, code) in still.items():
            with self.subTest(name):
                desk = Desk(self, max_parallel_runs=1)
                desk.write(more=(dataclasses.replace(request, runs=(working,)),))
                desk.ask()
                self.assertEqual(desk.look().get("code"), code)
        for age, code in ((3599, "hour"), (3600, None)):
            with self.subTest(age=age):
                desk = Desk(self)
                ended = dataclasses.replace(working, status="finished", started_at=desk.now - age)
                runs = tuple(dataclasses.replace(ended, id=f"-:intake:{one}", attempt=one) for one in range(1, 61))
                more = tuple(dataclasses.replace(still["stopped"][0], id=f"req-00000000000{one}", runs=runs) for one in "ab")
                desk.write(more=more)
                desk.ask()
                self.assertEqual(desk.look().get("code"), code)


class Desk:
    """One run that waits for its start in the record, and a backend. A test changes one thing and looks."""

    def __init__(self, case: unittest.TestCase, **settings):
        holder = tempfile.TemporaryDirectory()
        case.addCleanup(holder.cleanup)
        self.data = Path(holder.name).resolve()
        self.folder = self.data / "factory" / "starts"
        self.folder.mkdir(parents=True)
        self.now = T0 + 10
        self.begun: list[tuple[str, str, str]] = []
        self.efforts: list[str] = []  # the reasoning effort of each start in `begun`
        self.settings = Settings(repo=REPO, **settings)
        self.request = machine.apply(issue_request(), event("intake_started", "factory", T0 + 1), self.settings)
        self.run = StageRun("-:intake:1", "intake", "ahk-product", "sonnet", None, 1, "starting", None, T0 + 9, None, (), "", "medium")
        self.name = f"{REQUEST}.-.intake.1"
        self.starter = Starter(self.data, self.begin, lambda: self.now)
        self.write()
        self.use()

    def use(self) -> None:
        """The resident process's sign, given now."""
        (self.folder / "in-use.json").write_text(json.dumps({"at": self.now}), encoding="utf-8")

    def begin(self, role: str, model: str, task: str, in_time, effort: str) -> str:
        self.begun.append((role, model, task))
        self.efforts.append(effort)
        return RUN_ID

    def write(self, request=None, more=(), qa_runs=(), **changes) -> None:
        store = DiskStore(self.data / "factory")
        request = dataclasses.replace(request or self.request, runs=(dataclasses.replace(self.run, **changes),))
        store.save(dataclasses.replace(empty_state(), revision=store.load().revision + 1, settings=self.settings, requests=(request, *more), qa_runs=tuple(qa_runs)))

    def qa(self, status: str = "starting", run=None, **changes) -> StageRun:
        """A QA run in the record beside the request: the sample's in `checking`, or `run`, with one `qa_function` stage run."""
        run = qa_to_checking(qa_run(), self.settings) if run is None else run
        stage = dataclasses.replace(qa_stage_run(run, "qa_function", T0 + 9, status), **changes)
        self.write(qa_runs=(dataclasses.replace(run, runs=(stage,)),))
        return stage

    def ask_qa(self, **changes) -> None:
        self.ask(QA_NAME, role="ahk-quality", reasoning_effort=ROLE_EFFORTS["ahk-quality"], task=QA_TASK, **changes)

    def ask(self, name: str | None = None, **changes) -> None:
        ask = {"role": "ahk-product", "model": "sonnet", "reasoning_effort": "medium", "task": f"Factory run: {REQUEST}/-/intake/1\nRead the request.", "good_until": self.now + GOOD_FOR, **changes}
        self.put(json.dumps(ask), name)

    def put(self, text: str, name: str | None = None) -> None:
        place(self.folder, name or self.name, "ask").write_text(text, encoding="utf-8")

    def look(self, name: str | None = None) -> dict:
        self.starter.look()
        return json.loads(place(self.folder, name or self.name, "answer").read_text(encoding="utf-8"))


class InUseTests(unittest.TestCase):
    """The folder may be there for somebody who does not use this way. Then the backend leaves it as it is."""

    def test_without_a_fresh_sign_of_use_nothing_is_written_and_nothing_starts(self):
        signs = {
            "none": None, "old": -IN_USE - 1, "from the future": 1, "no number": "now", "no time": float("nan"), "too large": 10**400,
        }
        for name, at in signs.items():
            with self.subTest(name):
                desk = Desk(self)
                desk.ask()
                sign = desk.folder / "in-use.json"
                sign.unlink()
                if at is not None:
                    sign.write_text(json.dumps({"at": desk.now + at if isinstance(at, (int, float)) and at != 10**400 else at}), encoding="utf-8")
                before = {path.name: path.read_bytes() for path in desk.folder.iterdir()}
                for _ in range(3):
                    desk.starter.look()
                self.assertEqual({path.name: path.read_bytes() for path in desk.folder.iterdir()}, before)
                self.assertEqual(desk.begun, [])

    def test_what_stands_in_the_place_of_the_sign_is_none(self):
        makes = {
            "a folder": Path.mkdir, "a pipe": os.mkfifo, "not JSON": lambda path: path.write_text("{", encoding="utf-8"),
            "a link to a good one": lambda path: (path.with_name("real.json").write_text(json.dumps({"at": T0 + 10}), encoding="utf-8"), path.symlink_to(path.with_name("real.json"))),
        }
        for name, make in makes.items():
            with self.subTest(name):
                desk = Desk(self)
                desk.ask()
                (desk.folder / "in-use.json").unlink()
                make(desk.folder / "in-use.json")
                desk.starter.look()
                self.assertEqual(desk.begun, [])
                self.assertFalse((desk.folder / "alive.json").exists() or (desk.folder / ".lock").exists())

    def test_the_sign_counts_for_longer_than_a_person_can_let_the_factory_rest(self):
        with self.assertRaises(Malformed):
            Settings(repo=REPO, poll_seconds=int(IN_USE / 2) + 1)
        Settings(repo=REPO, poll_seconds=int(IN_USE / 2))
        desk = Desk(self)
        desk.now += IN_USE
        desk.ask()
        self.assertEqual(desk.look(), {"id": RUN_ID})

    def test_the_resident_process_gives_it_with_every_tick_and_every_start(self):
        world = AppWorld(self)
        sign = world.starts / "in-use.json"

        def given() -> float:
            return json.loads(sign.read_text(encoding="utf-8"))["at"]

        self.assertEqual(given(), T0)
        for _ in range(3):
            world.tick(seconds=3600)
            self.assertEqual(given(), world.now - 3600)
        world.now += 100
        with contextlib.suppress(Busy):
            world.process.launcher.start("ahk-product", "sonnet", f"Factory run: {REQUEST}/-/intake/1\n")
        self.assertGreaterEqual(given(), world.now - WAIT)

    def test_a_sign_that_cannot_be_given_ends_no_tick_and_is_said_when_a_role_is_to_start(self):
        world = AppWorld(self).intake()
        (world.starts / "in-use.json").unlink()
        (world.starts / "in-use.json").mkdir()
        world.tick()
        self.assertEqual((world.request.stage_failures, world.uncounted()), (0, ["-:intake:1"]))
        self.assertIn("could not be made or written in", world.request.events[-1].data["detail"])

    def test_after_going_back_to_the_command_the_backend_stops_by_itself(self):
        world = AppWorld(self).intake()
        world.until(lambda: world.begun)
        world.process.launcher = runner.SpawnLauncher(world.host, world.host.records, lambda pid: True)
        world.now += IN_USE
        world.look()
        before = {path.name: path.read_bytes() for path in world.starts.iterdir()}
        world.until_state("awaiting_approval")
        self.assertEqual({path.name: path.read_bytes() for path in world.starts.iterdir()}, before)
        self.assertEqual((len(world.begun), len(world.host.starts())), (1, 4))


class RecordTests(unittest.TestCase):
    def test_what_the_record_has_is_started(self):
        desk = Desk(self)
        desk.ask()
        self.assertEqual(desk.look(), {"id": RUN_ID})
        self.assertEqual(desk.begun, [("ahk-product", "sonnet", f"Factory run: {REQUEST}/-/intake/1\nRead the request.")])
        self.assertEqual(desk.efforts, ["medium"])

    def test_an_ask_that_names_no_effort_is_one_for_kiro_crews_default(self):
        """As a resident process from before the effort was passed on writes it; the record from then names none either."""
        desk = Desk(self)
        desk.write(effort="")
        ask = {"role": "ahk-product", "model": "sonnet", "task": f"Factory run: {REQUEST}/-/intake/1\nRead the request.", "good_until": desk.now + GOOD_FOR}
        desk.put(json.dumps(ask))
        self.assertEqual((desk.look(), desk.efforts), ({"id": RUN_ID}, [""]))

    def test_what_the_record_does_not_have_is_not(self):
        records = {
            "it runs already": {"status": "running", "ref": RunRef("subagent", RUN_ID)},
            "it has its id": {"ref": RunRef("subagent", RUN_ID)},
            "it was given up": {"status": "lost", "ended_at": T0 + 9},
            "another model": {"model": "opus"},
            "another effort": {"effort": "high"},
            "no effort": {"effort": ""},
            "another attempt": {"id": "-:intake:2", "attempt": 2},
            "another stage": {"id": "-:design_plan:1", "stage": "design_plan", "role": "ahk-architect"},
        }
        for name, changes in records.items():
            with self.subTest(name):
                desk = Desk(self)
                desk.write(**changes)
                desk.ask()
                self.assertEqual((desk.look()["code"], desk.begun), ("not_on_record", []))

    def test_what_an_ask_says_is_looked_at(self):
        task = f"Factory run: {REQUEST}/-/intake/1"
        asks = {
            "a role that does no stage": ({"role": "ahk-crew"}, "bad_ask"),
            "the copy of a role": ({"role": "ahk-factory-product"}, "bad_ask"),
            "no role": ({"role": None}, "bad_ask"),
            "another role": ({"role": "ahk-developer"}, "not_on_record"),
            "a model that is an option": ({"model": "--trust-all"}, "bad_ask"),
            "no model": ({"model": ""}, "bad_ask"),
            "another model": ({"model": "opus"}, "not_on_record"),
            "an effort nobody has": ({"reasoning_effort": "huge"}, "bad_ask"),
            "a number for an effort": ({"reasoning_effort": 3}, "bad_ask"),
            "an effort with more in it": ({"reasoning_effort": "high "}, "bad_ask"),
            "another effort": ({"reasoning_effort": "max"}, "not_on_record"),
            "Kiro Crew's default for an effort": ({"reasoning_effort": ""}, "not_on_record"),
            "another label": ({"task": task.replace("/1", "/2")}, "bad_ask"),
            "the label further down": ({"task": f"First this\n{task}"}, "bad_ask"),
            "more in the line of the label": ({"task": f"{task} and more"}, "bad_ask"),
            "no task": ({"task": ""}, "bad_ask"),
            "a list for a task": ({"task": [task]}, "bad_ask"),
            "a task that is too long": ({"task": f"{task}\n{'x' * starter.MAX_TASK}"}, "bad_ask"),
            "no time": ({"good_until": None}, "bad_ask"),
            "a truth for a time": ({"good_until": True}, "bad_ask"),
            "a time that is no number": ({"good_until": float("nan")}, "bad_ask"),
            "a time without an end": ({"good_until": float("inf")}, "bad_ask"),
            "a number no clock has": ({"good_until": 10**400}, "bad_ask"),
        }
        for name, (changes, code) in asks.items():
            with self.subTest(name):
                desk = Desk(self)
                desk.ask(**changes)
                self.assertEqual((desk.look()["code"], desk.begun), (code, []))

    def test_a_record_that_cannot_be_read_starts_nothing(self):
        for text in ("", "{", json.dumps({"version": 99})):
            with self.subTest(text=text):
                desk = Desk(self)
                (desk.data / "factory" / RECORD / "state.json").write_text(text, encoding="utf-8")
                desk.ask()
                self.assertEqual((desk.look()["code"], desk.begun), ("no_record", []))
        desk = Desk(self)
        (desk.data / "factory" / RECORD / "state.json").unlink()
        desk.ask()
        self.assertEqual((desk.look()["code"], desk.begun), ("not_on_record", []))

    def test_a_record_beside_the_closed_folder_starts_nothing(self):
        desk = Desk(self)
        (desk.data / "factory" / RECORD / "state.json").rename(desk.data / "factory" / "state.json")
        desk.ask()
        self.assertEqual((desk.look()["code"], desk.begun), ("not_on_record", []))

    def test_every_label_the_factory_makes_has_a_name_and_nothing_else_has(self):
        for request_id in (REQUEST, QA_ID):
            for unit in (None, "u1", "u99"):
                for stage in STAGES:
                    for attempt in (1, 99):
                        name = name_of(runner.label(request_id, unit, stage, attempt))
                        self.assertRegex(name, r"\A[a-z0-9_.-]+\Z")
                        self.assertTrue(starter._ASK.match(f"{name}.ask.json"), name)
                        self.assertTrue(starter._STOP.match(f"{name}.stop.json"), name)
                        self.assertTrue(starter._LEFT.match(f"{name}.taken.json"), name)
        good = f"Factory run: {REQUEST}/-/intake/1"
        for bad in ("", good[1:], good + "\n", good + "00", good.replace("/-/", "/../"), good.replace("intake", "in/take"), good.replace("req-", "REQ-"), good.replace("req-", "rq-"), good.replace("/1", "/0")):
            self.assertIsNone(name_of(bad), bad)


class QaRecordTests(unittest.TestCase):
    """A QA run's stage runs are started, counted and stopped like a request's: the backend reads both from the record."""

    def test_a_qa_stage_the_record_has_is_started(self):
        desk = Desk(self)
        desk.qa()
        desk.ask_qa()
        self.assertEqual(desk.look(QA_NAME), {"id": RUN_ID})
        self.assertEqual((desk.begun, desk.efforts), ([("ahk-quality", "sonnet", QA_TASK)], [ROLE_EFFORTS["ahk-quality"]]))

    def test_a_qa_stage_the_record_does_not_have_is_not(self):
        records = {
            "no QA run": lambda desk: desk.write(),
            "it runs already": lambda desk: desk.qa("running"),
            "it has its id": lambda desk: desk.qa(ref=RunRef("subagent", RUN_ID)),
            "another model": lambda desk: desk.qa(model="opus"),
            "another attempt": lambda desk: desk.qa(id="-:qa_function:2", attempt=2),
            "the run was cancelled": lambda desk: desk.qa(run=dataclasses.replace(qa_to_checking(qa_run(), desk.settings), state="cancelled")),
            "the run was reported": lambda desk: desk.qa(run=qa_to_reported(qa_run(), settings=desk.settings)),
            "the run waits for a person": lambda desk: desk.qa(run=qa_stopped_for_cost(qa_run(), desk.settings)),
        }
        for name, record in records.items():
            with self.subTest(name):
                desk = Desk(self)
                record(desk)
                desk.ask_qa()
                self.assertEqual((desk.look(QA_NAME)["code"], desk.begun), ("not_on_record", []))

    def test_a_qa_stage_at_work_takes_a_place(self):
        desk = Desk(self, max_parallel_runs=1)
        desk.qa("running")
        desk.ask()
        self.assertEqual((desk.look()["code"], desk.begun), ("places", []))
        desk = Desk(self, max_parallel_runs=1)
        desk.qa("running", run=dataclasses.replace(qa_to_checking(qa_run(), desk.settings), state="cancelled"))
        desk.ask()
        self.assertEqual(desk.look(), {"id": RUN_ID})  # a run of a QA run that stands still may be over without the record saying so

    def test_a_qa_stage_that_was_given_up_is_ended_under_its_id(self):
        desk = Desk(self)
        ended: list[str] = []
        desk.starter = Starter(desk.data, desk.begin, lambda: desk.now, lambda run_id: (ended.append(run_id), "stopped")[1])
        desk.qa("timed_out", ref=RunRef("subagent", RUN_ID))
        place(desk.folder, QA_NAME, "stop").write_text(json.dumps({"id": RUN_ID, "at": desk.now}), encoding="utf-8")
        desk.starter.look()
        self.assertEqual(json.loads(place(desk.folder, QA_NAME, "stopped").read_text(encoding="utf-8")), {"id": RUN_ID, "code": "stopped", "note": "", "at": desk.now})
        self.assertEqual(ended, [RUN_ID])

    def test_the_files_of_a_settled_qa_start_go_with_time_and_those_of_one_that_waits_stay(self):
        for waits in (False, True):
            with self.subTest(waits=waits):
                desk = Desk(self)
                if waits:
                    desk.qa()
                for what in ("taken", "answer", "withdrawn"):
                    place(desk.folder, QA_NAME, what).write_text("{}", encoding="utf-8")
                    os.utime(place(desk.folder, QA_NAME, what), (desk.now - starter.KEEP - 60, desk.now - starter.KEEP - 60))
                desk.starter.look()
                left = sorted(one for one in os.listdir(desk.folder) if one.startswith("qa-"))
                self.assertEqual(left, [f"{QA_NAME}.{what}.json" for what in ("answer", "taken", "withdrawn")] if waits else [])

    def test_the_roles_of_a_cancelled_qa_run_are_ended_and_of_no_other(self):
        cancelled = lambda desk: dataclasses.replace(qa_to_checking(qa_run(), desk.settings), state="cancelled")  # noqa: E731
        records = {
            "a running role of a cancelled run": (lambda desk: desk.qa("running", run=cancelled(desk), ref=RunRef("subagent", RUN_ID)), "stopped"),
            "a starting role of a cancelled run": (lambda desk: desk.qa("starting", run=cancelled(desk), ref=RunRef("subagent", RUN_ID)), "stopped"),
            "a role that timed out": (lambda desk: desk.qa("timed_out", ref=RunRef("subagent", RUN_ID)), "stopped"),
            "a running role of a run that goes on": (lambda desk: desk.qa("running", ref=RunRef("subagent", RUN_ID)), "not_on_record"),
            "a finished role of a cancelled run": (lambda desk: desk.qa("finished", run=cancelled(desk), ref=RunRef("subagent", RUN_ID)), "not_on_record"),
            "a running role of a cancelled run, under another id": (lambda desk: desk.qa("running", run=cancelled(desk), ref=RunRef("subagent", "fedcba9876543210")), "not_on_record"),
        }
        for name, (record, code) in records.items():
            with self.subTest(name):
                desk = Desk(self)
                ended: list[str] = []
                desk.starter = Starter(desk.data, desk.begin, lambda: desk.now, lambda run_id: (ended.append(run_id), "stopped")[1])
                record(desk)
                place(desk.folder, QA_NAME, "stop").write_text(json.dumps({"id": RUN_ID, "at": desk.now}), encoding="utf-8")
                desk.starter.look()
                said = json.loads(place(desk.folder, QA_NAME, "stopped").read_text(encoding="utf-8"))
                self.assertEqual((said["code"], ended), (code, [RUN_ID] if code == "stopped" else []))


class ModeTests(unittest.TestCase):
    def test_no_role_starts_while_the_machine_asks_before_a_tool(self):
        for mode in ("ask", "manual", "auto-edit"):
            with self.subTest(mode):
                world = AppWorld(self)
                world.host.mode = mode
                world.ask()
                world.until_state("needs_attention")
                self.assertEqual(world.request.attention.reason, "unattended_not_possible")
                self.assertIn("would have every tool approved", world.request.attention.detail)
                self.assertIn(mode, world.request.attention.detail)
                self.assertEqual((world.begun, world.files(), world.host.starts()), ([], [], []))

    def test_the_old_way_starts_a_role_without_a_shell_then_as_before(self):
        world = World(self)
        world.host.mode = "ask"
        world.ask()
        world.until(lambda: world.host.starts())
        self.assertEqual(world.request.state, "intake")

    def test_a_mode_that_cannot_be_read_waits(self):
        world = AppWorld(self).intake()
        world.host.mode = "?"
        for _ in range(4):
            world.tick()
        self.assertEqual((world.request.runs, world.request.stage_failures, world.begun, world.files()), ((), 0, [], []))
        world.host.mode = "auto"
        world.until(lambda: world.begun)


class FolderTests(unittest.TestCase):
    """The folder is one a role may come to write in: whatever is there, nothing starts and nothing breaks."""

    def test_an_ask_that_is_no_ask_is_refused(self):
        def link(path: Path) -> None:
            real = path.parent.parent / "real.json"
            real.write_text(json.dumps({"role": "ahk-product", "model": "sonnet", "task": f"Factory run: {REQUEST}/-/intake/1", "good_until": T0 + 50}), encoding="utf-8")
            path.symlink_to(real)

        def folder(path: Path) -> None:
            path.mkdir()
            (path / "x").write_text("x", encoding="utf-8")

        kinds = {
            "empty": lambda path: path.write_text("", encoding="utf-8"),
            "half": lambda path: path.write_text('{"role": "ahk-pro', encoding="utf-8"),
            "a list": lambda path: path.write_text("[]", encoding="utf-8"),
            "no text": lambda path: path.write_bytes(b"\xff\xfe\x00"),
            "half a pair": lambda path: path.write_text('{"role": "\\ud800"}', encoding="utf-8"),
            "deep": lambda path: path.write_text('{"a":' * 100000 + "1" + "}" * 100000, encoding="utf-8"),
            "too large": lambda path: path.write_text(json.dumps({"task": "x" * 5_000_000}), encoding="utf-8"),
            "a link": link,
            "a link to nothing": lambda path: path.symlink_to(path.parent / "nothing"),
            "a folder": folder,
            "a pipe": os.mkfifo,
        }
        for name, make in kinds.items():
            for twice in (False, True):  # once in the place of an ask, and once for a run that was taken before
                with self.subTest(name, twice=twice):
                    desk = Desk(self)
                    ask = place(desk.folder, desk.name, "ask")
                    make(ask)
                    if twice:
                        place(desk.folder, desk.name, "taken").write_text("{}", encoding="utf-8")
                        desk.starter.look()
                        self.assertFalse(place(desk.folder, desk.name, "answer").exists())
                    else:
                        self.assertEqual(desk.look()["code"], "bad_ask")
                    self.assertFalse(os.path.lexists(ask))
                    self.assertEqual(desk.begun, [])

    def test_a_name_that_is_none_of_ours_is_left_alone(self):
        desk = Desk(self)
        names = ["x.ask.json", f"{REQUEST}.ask.json", f"{QA_ID}.ask.json", f"{REQUEST}.-.intake.1.ask.json.bak", f"{REQUEST}.-.intake.0.ask.json", f"{REQUEST}.-.intake.1.ask.json\n", "ä.ask.json"]
        for name in names:
            (desk.folder / name).write_text("{}", encoding="utf-8")
        desk.starter.look()
        self.assertEqual({*os.listdir(desk.folder)} - {".lock", "alive.json", "in-use.json"}, {*names})
        self.assertEqual(desk.begun, [])

    def test_something_in_the_place_of_the_answer_is_no_answer(self):
        desk = Desk(self)
        place(desk.folder, desk.name, "answer").mkdir()
        desk.ask()
        self.assertEqual(desk.look(), {"id": RUN_ID})

    def test_a_folder_that_is_a_link_is_not_used_by_either_side(self):
        for there in ("starts", "factory"):
            with self.subTest(there):
                desk = Desk(self)
                desk.ask()
                link = desk.folder if there == "starts" else desk.folder.parent
                os.rename(link, desk.data / "elsewhere")
                link.symlink_to(desk.data / "elsewhere")
                desk.starter.look()
                self.assertEqual(desk.begun, [])
                self.assertFalse((desk.folder / "alive.json").exists())
        launcher = AppLauncher(desk.data / "factory", lambda argv: (0, "auto\n", ""), clock=lambda: desk.now, sleep=mock.Mock(side_effect=AssertionError))
        launcher.approval_mode()
        (desk.data / "elsewhere/starts").rename(desk.data / "other")
        (desk.data / "elsewhere/starts").symlink_to(desk.data / "other")
        with self.assertRaisesRegex(NotStarted, "is a link"):
            launcher.start("ahk-product", "sonnet", f"Factory run: {REQUEST}/-/intake/1\n")
        self.assertIsNone(launcher.came_of(f"Factory run: {REQUEST}/-/intake/1"))

    def test_an_effort_that_is_not_one_of_the_five_is_refused_before_anything_is_written(self):
        desk = Desk(self)
        launcher = AppLauncher(desk.data / "factory", lambda argv: (0, "auto\n", ""), clock=lambda: desk.now, sleep=mock.Mock(side_effect=AssertionError))
        launcher.approval_mode()
        for effort in ("huge", "High", "medium "):
            with self.subTest(effort), self.assertRaisesRegex(NotStarted, "the effort has no usable name"):
                launcher.start("ahk-product", "sonnet", f"Factory run: {REQUEST}/-/intake/1\n", effort)
        self.assertEqual([path.name for path in desk.folder.glob("*.ask.json")], [])  # no ask went out for any of them

    def test_one_that_breaks_keeps_no_other_from_its_start(self):
        desk, take, said = Desk(self), Starter._take, io.StringIO()
        desk.put("{}", "req-000000000000.-.intake.1")
        desk.ask()

        def breaks(self, name: str) -> None:
            if name.startswith("req-000000000000"):
                raise OSError("SAID-BY-THE-SYSTEM")
            take(self, name)

        with mock.patch.object(Starter, "_take", breaks), contextlib.redirect_stderr(said):
            self.assertEqual(desk.look(), {"id": RUN_ID})
        self.assertIn("OSError", said.getvalue())
        self.assertNotIn("SAID-BY", said.getvalue())

    def test_what_nobody_can_name_may_have_begun(self):
        desk = Desk(self)
        desk.starter._begin = mock.Mock(side_effect=ValueError(SECRET))
        desk.ask()
        self.assertEqual(desk.look(), {"code": "unsure", "note": "ValueError"})

    def test_the_files_of_settled_starts_go_and_those_of_open_ones_stay(self):
        desk = Desk(self)
        old, new = "req-00000000000a.u1.fix.2", "req-00000000000b.u1.fix.2"
        for name in (desk.name, old, new):
            for what in ("taken", "answer", "withdrawn"):
                place(desk.folder, name, what).write_text("{}", encoding="utf-8")
                age = 60 if name == new else starter.KEEP + 60
                os.utime(place(desk.folder, name, what), (desk.now - age, desk.now - age))
        desk.starter.look()
        self.assertEqual({one.rsplit(".", 2)[0] for one in os.listdir(desk.folder) if one.startswith("req-")}, {desk.name, new})
        self.assertEqual(sum(one.startswith("req-") for one in os.listdir(desk.folder)), 6)


class Gateway(http.server.ThreadingHTTPServer):
    """Kiro Crew, as far as a start needs it: it gives a token for the secret and answers a start as the test says."""

    daemon_threads = True

    def __init__(self, case: unittest.TestCase):
        super().__init__(("127.0.0.1", 0), GatewayHandler)
        self.asked: list[tuple[str, dict, dict]] = []
        self.token: tuple[int, object] = (200, {"token": TOKEN, "expires_in": 300})
        self.start: tuple[int, object] | None = (200, {"id": RUN_ID, "status": "spawned"})
        self.stop: tuple[int, object] | None = (200, {"ok": True, "cancelled": True})
        thread = threading.Thread(target=self.serve_forever, args=(0.01,), daemon=True)
        thread.start()
        case.addCleanup(thread.join)
        case.addCleanup(self.server_close)
        case.addCleanup(self.shutdown)

    def environ(self, origin: str | None = None, secret: str = SECRET) -> dict[str, str]:
        origin = f"http://127.0.0.1:{self.server_port}" if origin is None else origin
        proof = hmac.new(secret.encode(), origin.encode(), hashlib.sha256).hexdigest()
        return {"KIROCREW_PROXY_SECRET": secret, "KIROCREW_GATEWAY_ORIGIN": origin, "KIROCREW_GATEWAY_ORIGIN_PROOF": proof}


class GatewayHandler(http.server.BaseHTTPRequestHandler):
    def do_POST(self) -> None:
        body = json.loads(self.rfile.read(int(self.headers["Content-Length"])))
        self._answer(body, self.server.token if self.path.endswith("/token") else self.server.start)

    def do_DELETE(self) -> None:
        self._answer({"method": "DELETE"}, self.server.stop)

    def _answer(self, body: dict, answer: tuple[int, object] | None) -> None:
        self.server.asked.append((self.path, dict(self.headers), body))
        if answer is None:  # the line breaks after the request came through
            self.close_connection = True
            return
        status, said = answer
        text = said if isinstance(said, bytes) else json.dumps(said).encode()
        self.send_response(status)
        if status in (301, 307):
            self.send_header("Location", "/elsewhere")
        self.send_header("Content-Length", str(len(text)))
        self.end_headers()
        self.wfile.write(text)

    do_GET = do_POST

    def log_message(self, *_args) -> None:
        pass


class KiroCrewTests(unittest.TestCase):
    def refused(self, gateway: Gateway, environ: dict | None = None) -> Refused:
        with self.assertRaises(Refused) as caught:
            start_role("ahk-developer", "opus", "TASK", lambda: True, environ=gateway.environ() if environ is None else environ)
        return caught.exception

    def test_a_start_is_asked_for_as_the_app_with_every_tool_approved_and_silent(self):
        gateway = Gateway(self)
        self.assertEqual(start_role("ahk-developer", "opus", "TASK", lambda: True, "high", gateway.environ()), RUN_ID)
        (token_path, headers, _body), (path, start_headers, body) = gateway.asked
        self.assertEqual((token_path, headers["X-App-Secret"]), ("/api/apps/agent-harness-kit/token", SECRET))
        self.assertEqual(path, "/api/spawn?token=TOKEN%2BOF%2FTHE%3DAPP-0123456789")
        self.assertEqual(body, {"agent": "ahk-factory-developer", "model": "opus", "reasoning_effort": "high", "task": "TASK", "approval_mode": "auto", "silent": True})
        self.assertNotIn(SECRET, str(start_headers))
        gateway.asked = []
        self.assertEqual(start_role("ahk-developer", "opus", "TASK", lambda: True, environ=gateway.environ()), RUN_ID)
        self.assertEqual(gateway.asked[1][2]["reasoning_effort"], "")  # none named: Kiro Crew's default, said as Kiro Crew takes it

    def test_every_answer_has_its_word(self):
        ours = "spawn refused: gateway admission is closed"
        answers = [
            (200, {"id": RUN_ID, "status": "queued"}, None),
            (200, {"id": "no id"}, "unsure"), (200, b"not json", "unsure"), (200, [], "unsure"), (200, b"\xff", "unsure"),
            (429, {"error": "capacity reached"}, "busy"), (503, {"error": "subagents not available"}, "busy"), (503, b"", "busy"),
            (400, {"error": ours}, "busy"), (403, {"error": "x", "code": "app_permission_unavailable"}, "busy"),
            (400, {"error": "no such agent", "code": "agent_not_found"}, "refused"), (404, {}, "refused"), (409, {"error": "stopped"}, "refused"),
            (401, {}, "no_permission"), (403, {"error": "x", "code": "app_disabled"}, "no_permission"),
            (403, {"error": "x", "code": "app_permission_not_declared"}, "no_permission"), (403, {"error": "x", "code": "app_permission_not_approved"}, "no_permission"),
            (403, {"error": {"a": ["b"]}, "code": ["x"]}, "no_permission"),
            (307, {}, "unsure"), (500, {"error": "x"}, "unsure"), (502, b"<html>", "unsure"),
        ]
        gateway = Gateway(self)
        for status, said, code in answers:
            with self.subTest(status=status, said=said):
                gateway.asked, gateway.start = [], (status, said)
                if code is None:
                    self.assertEqual(start_role("ahk-developer", "opus", "TASK", lambda: True, environ=gateway.environ()), RUN_ID)
                else:
                    self.assertEqual(self.refused(gateway).code, code)
                self.assertEqual(len(gateway.asked), 2)  # no redirect is followed, nothing is tried twice
        gateway.start = None
        self.assertEqual(self.refused(gateway).code, "unsure")

    def test_without_a_token_nothing_is_started(self):
        gateway = Gateway(self)
        for status, said, code in ((403, {"error": "x"}, "no_token"), (404, {}, "no_token"), (200, {}, "no_token"), (200, {"token": 7}, "no_token"), (200, {"token": ""}, "no_token"), (307, {}, "no_token"), (429, {}, "busy"), (500, {}, "busy"), (502, b"<html>", "busy"), (503, {}, "busy"), (401, {}, "no_token")):
            with self.subTest(status=status, said=said):
                gateway.asked, gateway.token = [], (status, said)
                self.assertEqual(self.refused(gateway).code, code)
                self.assertEqual(len(gateway.asked), 1)
        gateway.token = None
        self.assertEqual(self.refused(gateway).code, "no_answer")

    def test_the_secret_goes_to_no_address_but_the_signed_one_on_this_machine(self):
        gateway = Gateway(self)
        good = gateway.environ()
        port = gateway.server_port
        environs = [
            {}, {**good, "KIROCREW_PROXY_SECRET": ""}, {**good, "KIROCREW_GATEWAY_ORIGIN_PROOF": ""}, {**good, "KIROCREW_GATEWAY_ORIGIN_PROOF": "ä"},
            {**good, "KIROCREW_GATEWAY_ORIGIN": f"http://127.0.0.1:{port}/"}, gateway.environ(secret=""),
            *(gateway.environ(origin) for origin in ("", "http://127.0.0.1", f"https://127.0.0.1:{port}", f"http://example.org:{port}", f"http://localhost.example.org:{port}", "http://127.0.0.1:x", "http://[", f"http://127.0.0.1@example.org:{port}")),
        ]
        for environ in environs:
            with self.subTest(environ.get("KIROCREW_GATEWAY_ORIGIN")):
                self.assertEqual(self.refused(gateway, environ).code, "no_address")
        self.assertEqual(gateway.asked, [])

    def test_nobody_there_is_no_start(self):
        gateway = Gateway(self)
        environ = gateway.environ()
        with mock.patch("http.client.HTTPConnection.connect", side_effect=ConnectionRefusedError):
            self.assertEqual(self.refused(gateway, environ).code, "no_answer")

    def test_each_reason_reaches_the_run_and_no_command_takes_over(self):
        gateway = Gateway(self)
        for answer, wanted in (((403, {"error": "not declared", "code": "app_permission_not_declared"}), "no_permission"), ((400, {"error": "no such agent"}), "refused")):
            with self.subTest(wanted):
                gateway.start = answer
                world = AppWorld(self).intake()
                world.starter._begin = lambda *ask: start_role(*ask, environ=gateway.environ())
                world.until(lambda: world.store.load().requests and world.uncounted())
                run = world.request.runs[0]
                self.assertEqual((run.status, run.note), ("failed", f"{answer[1]['error']}; {resident.NOT_COUNTED}"))
                self.assertEqual(world.request.stage_failures, 0)
                self.assertIn(starts.REFUSED[wanted], world.request.events[-1].data["detail"])
                self.assertEqual(world.host.starts(), [])

    def test_the_secret_and_the_token_are_nowhere(self):
        gateway = Gateway(self)
        marks = (SECRET, TOKEN, "TOKEN%2BOF%2FTHE%3DAPP-0123456789", "?token=")
        echo = f"bad request: /api/spawn?token={TOKEN} by {SECRET}, as TOKEN%2BOF%2FTHE%3DAPP-0123456789".replace("?token=", " ")
        world, said = AppWorld(self).intake(), io.StringIO()
        world.starter._begin = lambda *ask: start_role(*ask, environ=gateway.environ())
        with contextlib.redirect_stderr(said), contextlib.redirect_stdout(said):
            for answer in ((400, {"error": echo}), (429, {"error": echo}), (500, {"error": echo}), (403, {"error": echo}), None):
                gateway.start = answer
                error = self.refused(gateway)
                for mark in marks:
                    self.assertNotIn(mark, f"{error!r} {error.note} {error.__cause__!r}")
                self.assertTrue(error.__suppress_context__ or error.__context__ is None)
                for _ in range(3):
                    world.tick()
        self.assertTrue(any("bad request" in run.note for run in world.request.runs))
        written = [path for path in world.folder.rglob("*") if path.is_file()]
        self.assertTrue(any(path.name.endswith(".answer.json") for path in written))
        for text in (said.getvalue(), "\n".join(world.logged), repr(world.store.load()), *(path.read_text(encoding="utf-8", errors="replace") for path in written)):
            for mark in marks:
                self.assertNotIn(mark, text)


class CopyTests(unittest.TestCase):
    def test_the_copies_are_the_roles_of_the_kit_under_another_name(self):
        self.assertEqual(len(starts.ROLES_STARTED), 10)
        self.assertNotIn("ahk-crew", starts.ROLES_STARTED)
        self.assertEqual({path.name for path in COPIES.iterdir()}, {f"{starter.copy_of(role)}.json" for role in starts.ROLES_STARTED})
        for role in starts.ROLES_STARTED:
            with self.subTest(role):
                ours = json.loads((kit.kit_dir() / f"{role}.json").read_text(encoding="utf-8"))
                copy = json.loads((COPIES / f"{starter.copy_of(role)}.json").read_text(encoding="utf-8"))
                self.assertEqual(copy.pop("name"), starter.copy_of(role))
                self.assertIn("Factory-only copy of", copy.pop("description"))
                del ours["name"], ours["description"]
                self.assertEqual(copy, ours, f"the kit's {role} changed: change its copy in agents/ the same way")


class ServerTests(unittest.TestCase):
    """The backend's thread. Kiro Crew's variables are taken away, so what it is asked to start ends at `no_address`."""

    def setUp(self):
        self.enterContext(fixture_home())
        self.enterContext(mock.patch.dict(os.environ))
        for name in [name for name in os.environ if name.startswith("KIROCREW_")]:
            del os.environ[name]
        self.factory = Path(os.environ["AHK_DATA_DIR"]) / "factory"

    def serve(self, **more) -> server.Server:
        httpd = server.Server(("127.0.0.1", 0), secret="x", **more)
        self.addCleanup(httpd.server_close)
        return httpd

    def wait(self, condition) -> bool:
        end = time.monotonic() + 10
        while time.monotonic() < end and not condition():
            time.sleep(0.01)
        return condition()

    def test_nothing_is_looked_at_without_the_folder(self):
        httpd = self.serve(starts_every=0.01)
        time.sleep(0.1)
        self.assertTrue(httpd.starts_thread.is_alive())
        self.assertFalse(self.factory.exists())
        (self.factory / "starts").mkdir(parents=True)  # as Kiro Crew may make it, for somebody who has no factory
        time.sleep(0.1)
        self.assertEqual(os.listdir(self.factory / "starts"), [])
        self.assertIsNone(self.serve().starts_thread)

    def test_the_thread_does_what_is_asked_whatever_else_is_in_the_folder(self):
        said = io.StringIO()
        with contextlib.redirect_stderr(said):
            httpd = self.serve(starts_every=0.01)
            folder = self.factory / "starts"
            folder.mkdir(parents=True)
            (folder / ".lock").mkdir()  # the round itself breaks
            (folder / "in-use.json").write_text(json.dumps({"at": time.time()}), encoding="utf-8")
            self.assertTrue(self.wait(lambda: said.getvalue()))
            time.sleep(0.1)
            (folder / ".lock").rmdir()
            os.mkfifo(folder / f"{REQUEST}.-.intake.1.ask.json")
            (folder / f"{REQUEST}.-.intake.2.ask.json").write_text("{", encoding="utf-8")
            run = StageRun("-:intake:3", "intake", "ahk-product", "sonnet", None, 3, "starting", None, T0, None, (), "")
            request = dataclasses.replace(machine.apply(issue_request(), event("intake_started", "factory", T0 + 1), Settings(repo=REPO)), runs=(run,))
            DiskStore(self.factory).save(dataclasses.replace(empty_state(), revision=1, settings=Settings(repo=REPO), requests=(request,)))
            ask = {"role": "ahk-product", "model": "sonnet", "task": f"Factory run: {REQUEST}/-/intake/3", "good_until": time.time() + 30}
            (folder / "ask.tmp").write_text(json.dumps(ask), encoding="utf-8")
            os.rename(folder / "ask.tmp", folder / f"{REQUEST}.-.intake.3.ask.json")
            codes = {"1": "bad_ask", "2": "bad_ask", "3": "no_address"}
            for attempt, code in codes.items():
                answer = folder / f"{REQUEST}.-.intake.{attempt}.answer.json"
                self.assertTrue(self.wait(answer.exists), attempt)
                self.assertEqual(json.loads(answer.read_text(encoding="utf-8"))["code"], code)
            self.assertTrue(httpd.starts_thread.is_alive())
            httpd.server_close()
        self.assertFalse(httpd.starts_thread.is_alive())
        self.assertEqual(said.getvalue().count("\n"), 1, said.getvalue())  # said once, not every round


if __name__ == "__main__":
    unittest.main()


class AtOnceWorld(AppWorld):
    """A world whose backend looks the moment the resident process asks for a stop. The real one looks every two seconds, so it may
    read the record right then: what it finds has to say already that the run was given up."""

    def launcher(self) -> runner.Launcher:
        world = self

        class Launcher(AppLauncher):
            def stop(self, run_id: str, label: str) -> bool:
                asked = super().stop(run_id, label)
                world.look()
                return asked

        return Launcher(self.root, self.host, self.host.records, lambda pid: True, lambda: self.now, self.wait)


class StopTests(unittest.TestCase):
    """A run the factory gave up on is ended through the backend: one that timed out, and a start nobody allowed in time."""

    def test_a_run_that_timed_out_is_stopped_and_its_stage_starts_again_without_its_late_answer(self):
        world = AppWorld(self, stage_timeout_seconds=600)
        world.ask()
        world.host.scripts["-/intake"] = ["hang"] * 30
        world.until(lambda: world.runs("intake") and world.runs("intake")[0].status == "timed_out")
        hung = world.runs("intake")[0]
        name = name_of(f"Factory run: {world.request.id}/-/intake/1")
        self.assertIn("Kiro Crew is asked to end it", hung.note)
        self.assertIn("timed_out_run_still_alive", world.status.warnings)
        self.assertNotIn("timed_out_run_cannot_be_stopped", world.status.warnings)
        self.assertEqual(json.loads(place(world.starts, name, "stop").read_text(encoding="utf-8"))["id"], hung.ref.id)
        self.assertEqual((world.ended, world.host.runs[hung.ref.id]["state"]), ([], "running"))  # the backend has not looked yet
        world.host.scripts["-/intake"] = []
        world.tick()  # the backend takes the stop before this tick: the run is ended, and the stage is asked for again
        self.assertEqual((world.ended, world.host.stopped, world.host.runs[hung.ref.id]["state"]), ([hung.ref.id], [hung.ref.id], "stopped"))
        self.assertEqual(json.loads(place(world.starts, name, "stopped").read_text(encoding="utf-8"))["code"], "stopped")
        self.assertEqual([run.status for run in world.runs("intake")], ["timed_out", "starting"])
        self.assertNotIn("timed_out_run_still_alive", world.status.warnings)
        world.host.complete(hung.ref.id, "a late answer of the stopped run")  # it is nobody's: the stage has another run
        world.until_state("awaiting_approval")
        self.assertEqual([(run.attempt, run.status) for run in world.runs("intake")], [(1, "timed_out"), (2, "finished")])
        self.assertEqual(world.ended, [hung.ref.id])  # asked once

    def test_a_stop_the_backend_cannot_make_for_a_reason_that_passes_is_asked_for_again_and_one_refused_for_good_is_told(self):
        for answer, again, warned in ((Refused("busy", "capacity"), True, False), (RuntimeError("x"), True, False), (Refused("no_permission", "not yours"), False, True)):
            with self.subTest(answer=answer):
                world = AppWorld(self, stage_timeout_seconds=600)
                world.ask()
                world.host.scripts["-/intake"] = ["hang"] * 60
                world.stop_answers = [answer]
                world.until(lambda: world.runs("intake") and world.runs("intake")[0].status == "timed_out")
                hung = world.runs("intake")[0]
                name = name_of(f"Factory run: {world.request.id}/-/intake/1")
                world.tick()
                said = json.loads(place(world.starts, name, "stopped").read_text(encoding="utf-8"))
                self.assertEqual((said["code"], world.ended), ("busy" if isinstance(answer, Refused) and answer.code == "busy" else "unsure" if isinstance(answer, RuntimeError) else "no_permission", [hung.ref.id]))
                self.assertNotIn("x", said["note"]) if isinstance(answer, RuntimeError) else None
                self.assertEqual("timed_out_run_cannot_be_stopped" in world.status.warnings, warned)
                for _ in range(3):  # STOP_AGAIN is 120 seconds: two ticks and a look
                    world.tick()
                self.assertEqual(len(world.ended), 2 if again else 1)
                self.assertEqual(world.host.runs[hung.ref.id]["state"], "stopped" if again else "running")

    def test_a_start_nobody_allows_in_time_is_taken_back_and_asked_for_again_until_the_limit(self):
        world = AppWorld(self, start_approval_wait_seconds=300)
        world.host.asks_to_start = True
        world.ask()
        for attempt in range(1, 5):
            world.until(lambda: len(world.runs("intake")) == attempt and world.runs("intake")[-1].ref is not None, 8)
            run = world.runs("intake")[-1]
            self.assertEqual((run.status, run.note), ("starting", resident.WAITS))
            self.assertIn("Waiting for a person: `intake`", status_comment(world))
            world.until(lambda: world.runs("intake")[attempt - 1].status == "blocked_on_approval", 8)
            given_up = world.runs("intake")[attempt - 1]
            self.assertTrue(300 <= given_up.ended_at - given_up.started_at < 420, given_up)
            self.assertIn("nobody allowed the start within 300 seconds, so it was taken back", given_up.note)
            self.assertEqual((len(world.ended), len(world.runs("intake"))), (attempt - 1, attempt))  # nothing starts in its place before Kiro Crew let go of it
            world.tick()  # the backend takes the stop before this tick
            self.assertEqual(world.ended[-1], run.ref.id)
            self.assertFalse(world.host.runs[run.ref.id]["listed"])  # the ask is gone from Kiro Crew
        self.assertEqual((world.request.state, world.request.attention.reason), ("needs_attention", "awaiting_tool_approval"))
        self.assertEqual((world.kinds().count("run_blocked_on_approval"), world.request.stage_failures), (4, 0))
        comment = status_comment(world)
        for said in ("`awaiting_tool_approval`", "asked again as often as `start_retries`", "This is not the approval of the plan."):
            self.assertIn(said, comment)
        self.assertNotIn("Waiting for a person", comment)
        self.assertNotIn("runs_waiting_for_start_approval", world.status.warnings)
        world.host.asks_to_start = False
        world.press("resume", world.request.id)
        world.until_state("awaiting_approval")
        self.assertEqual([run.attempt for run in world.runs("intake")], [1, 2, 3, 4, 5])

    def test_a_start_that_is_allowed_before_the_limit_is_not_taken_back(self):
        world = AppWorld(self, start_approval_wait_seconds=300)
        world.host.asks_to_start = True
        world.ask()
        for _ in range(4):
            world.tick()
        world.host.start_waiting()
        world.host.asks_to_start = False
        world.until_state("awaiting_approval")
        self.assertEqual((world.ended, [run.attempt for run in world.runs("intake")]), ([], [1]))

    def test_the_record_has_the_run_as_given_up_before_the_backend_is_asked_to_end_it(self):
        """Asked the other way round, a backend that looks at once finds the run still at work on the record and answers
        `not_on_record`, a no that stands: the run is never ended, and the status says it cannot be stopped."""
        world = AtOnceWorld(self, stage_timeout_seconds=600)
        world.ask()
        world.host.scripts["-/intake"] = ["hang"] * 30
        world.until(lambda: world.runs("intake") and world.runs("intake")[0].status == "timed_out")
        hung = world.runs("intake")[0]
        name = name_of(f"Factory run: {world.request.id}/-/intake/1")
        self.assertIn("Kiro Crew is asked to end it", hung.note)
        self.assertEqual((world.ended, world.host.runs[hung.ref.id]["state"]), ([hung.ref.id], "stopped"))  # ended in the tick that gave it up
        self.assertEqual(json.loads(place(world.starts, name, "stopped").read_text(encoding="utf-8"))["code"], "stopped")
        world.host.scripts["-/intake"] = []
        world.tick()
        self.assertNotIn("timed_out_run_cannot_be_stopped", world.status.warnings)
        self.assertEqual([run.status for run in world.runs("intake")], ["timed_out", "starting"])
        # The same for a start nobody allowed in time.
        world = AtOnceWorld(self, start_approval_wait_seconds=300)
        world.host.asks_to_start = True
        world.ask()
        world.until(lambda: world.runs("intake") and world.runs("intake")[0].status == "blocked_on_approval", 8)
        taken = world.runs("intake")[0]
        self.assertEqual((world.ended, world.host.runs[taken.ref.id]["listed"]), ([taken.ref.id], False))
        world.tick()
        self.assertEqual([run.status for run in world.runs("intake")], ["blocked_on_approval", "starting"])


class StopDeskTests(unittest.TestCase):
    """The backend ends a run only when the record has it, under that id, as one the resident process gave up on."""

    def desk(self, status: str = "timed_out", ref: str | None = RUN_ID, answers: list | None = None) -> Desk:
        desk = Desk(self)
        desk.ended, desk.answers = [], answers or []

        def end(run_id: str) -> str:
            desk.ended.append(run_id)
            if desk.answers:
                answer = desk.answers.pop(0)
                if isinstance(answer, Exception):
                    raise answer
                return answer
            return "stopped"

        desk.starter = Starter(desk.data, desk.begin, lambda: desk.now, end)
        desk.write(status=status, ref=RunRef("subagent", ref) if ref else None)
        return desk

    def stop(self, desk: Desk, run_id: str = RUN_ID, text: str | None = None) -> dict:
        place(desk.folder, desk.name, "stop").write_text(json.dumps({"id": run_id, "at": desk.now}) if text is None else text, encoding="utf-8")
        desk.starter.look()
        self.assertFalse(place(desk.folder, desk.name, "stop").exists() or place(desk.folder, desk.name, "stopping").exists())
        return json.loads(place(desk.folder, desk.name, "stopped").read_text(encoding="utf-8"))

    def test_a_run_that_was_given_up_is_ended_under_its_id(self):
        for status in starts.GIVEN_UP:
            with self.subTest(status):
                desk = self.desk(status)
                self.assertEqual(self.stop(desk), {"id": RUN_ID, "code": "stopped", "note": "", "at": desk.now})
                self.assertEqual(desk.ended, [RUN_ID])

    def test_nothing_else_is_ended(self):
        for name, desk, run_id in (
            ("a run at work", self.desk("running"), RUN_ID),
            ("a run that waits for its start", self.desk("starting"), RUN_ID),
            ("another id", self.desk(), "fedcba9876543210"),
            ("a run without an id", self.desk(ref=None), RUN_ID),
        ):
            with self.subTest(name):
                self.assertEqual((self.stop(desk, run_id)["code"], desk.ended), ("not_on_record", []))

    def test_a_stop_that_is_no_stop_is_refused(self):
        for text in ("{", json.dumps({"id": "no id"}), json.dumps({"id": 7}), json.dumps([RUN_ID]), ""):
            with self.subTest(text=text):
                desk = self.desk()
                self.assertEqual((self.stop(desk, text=text)["code"], desk.ended), ("bad_ask", []))
        desk = self.desk()
        (desk.data / "factory" / RECORD / "state.json").write_text("{", encoding="utf-8")
        self.assertEqual((self.stop(desk)["code"], desk.ended), ("no_record", []))

    def test_what_kiro_crew_answers_is_written_back_and_a_secret_is_not(self):
        for answer, code, note in ((Refused("busy", f"capacity {SECRET}"), "busy", f"capacity {SECRET}"), (Refused("no_permission", "x" * 1000), "no_permission", "x" * starter.MAX_NOTE), (ValueError(SECRET), "unsure", "ValueError"), ("gone", "gone", "")):
            with self.subTest(code):
                desk = self.desk(answers=[answer])
                said = self.stop(desk)
                self.assertEqual((said["code"], said["note"], desk.ended), (code, note, [RUN_ID]))  # a note is what Kiro Crew said, masked by `stop_run` itself

    def test_the_files_of_stops_go_with_time(self):
        desk = self.desk()
        for what in ("stopping", "stopped"):
            place(desk.folder, desk.name, what).write_text("{}", encoding="utf-8")
            os.utime(place(desk.folder, desk.name, what), (desk.now - starter.KEEP - 60, desk.now - starter.KEEP - 60))
        desk.starter.look()
        self.assertEqual([one for one in os.listdir(desk.folder) if one.startswith("req-")], [])


class StopAskTests(unittest.TestCase):
    """The resident process's half: one stop file, asked again only after `STOP_AGAIN`, and a no for good is False."""

    LABEL = f"Factory run: {REQUEST}/-/intake/1"
    NAME = f"{REQUEST}.-.intake.1"

    def launcher(self) -> tuple[AppLauncher, Path, list[float]]:
        holder = tempfile.TemporaryDirectory()
        self.addCleanup(holder.cleanup)
        root, now = Path(holder.name).resolve(), [T0]
        return AppLauncher(root, mock.Mock(), root / "subagents", lambda pid: True, lambda: now[0], lambda seconds: None), root / "starts", now

    def answered(self, folder: Path, code: str, at: float) -> None:
        place(folder, self.NAME, "stopped").write_text(json.dumps({"id": RUN_ID, "code": code, "note": "", "at": at}), encoding="utf-8")

    def test_a_stop_is_written_once(self):
        launcher, folder, now = self.launcher()
        self.assertTrue(launcher.stop(RUN_ID, self.LABEL))
        written = place(folder, self.NAME, "stop").read_text(encoding="utf-8")
        self.assertEqual(json.loads(written), {"id": RUN_ID, "at": T0})
        now[0] += 3600
        self.assertTrue(launcher.stop(RUN_ID, self.LABEL))
        self.assertEqual(place(folder, self.NAME, "stop").read_text(encoding="utf-8"), written)
        self.assertEqual(sorted(one for one in os.listdir(folder) if one.startswith("req-")), [f"{self.NAME}.stop.json"])

    def test_what_the_backend_answered_decides(self):
        for code, wanted in (("stopped", True), ("gone", True), ("busy", True), ("no_answer", True), ("unsure", True), ("no_permission", False), ("not_on_record", False), ("refused", False), ("bad_ask", False)):
            with self.subTest(code):
                launcher, folder, now = self.launcher()
                self.answered(folder, code, T0)
                self.assertEqual(launcher.stop(RUN_ID, self.LABEL), wanted)
                self.assertFalse(place(folder, self.NAME, "stop").exists())  # nothing is asked for again yet
                now[0] += starts.STOP_AGAIN
                self.assertEqual(launcher.stop(RUN_ID, self.LABEL), code in starts.STOP_PASSES or code in starts.STOPPED)
                self.assertEqual(place(folder, self.NAME, "stop").exists(), code in starts.STOP_PASSES)  # a reason that passes is asked again; a stop is a stop
                self.assertEqual(place(folder, self.NAME, "stopped").exists(), code not in starts.STOP_PASSES)

    def test_a_stop_the_backend_took_and_did_not_answer_is_asked_for_again_after_a_while(self):
        launcher, folder, now = self.launcher()
        self.assertTrue(launcher.stop(RUN_ID, self.LABEL))
        os.rename(place(folder, self.NAME, "stop"), place(folder, self.NAME, "stopping"))
        now[0] += starts.STOP_AGAIN - 1
        self.assertTrue(launcher.stop(RUN_ID, self.LABEL))
        self.assertFalse(place(folder, self.NAME, "stop").exists())
        now[0] += 1
        self.assertTrue(launcher.stop(RUN_ID, self.LABEL))
        self.assertTrue(place(folder, self.NAME, "stop").exists())
        self.assertFalse(place(folder, self.NAME, "stopping").exists())

    def test_what_is_no_stop_is_not_written(self):
        launcher, folder, _now = self.launcher()
        self.assertFalse(launcher.stop(RUN_ID, "not a label"))
        self.assertFalse(launcher.stop("no id", self.LABEL))
        self.assertEqual([one for one in os.listdir(folder) if one.startswith("req-")], [])
        place(folder, self.NAME, "stopped").write_text("not json", encoding="utf-8")
        self.assertTrue(launcher.stop(RUN_ID, self.LABEL))  # what is no answer is none
        self.assertTrue(place(folder, self.NAME, "stop").exists())
        launcher._starts.chmod(0o500)
        self.addCleanup(launcher._starts.chmod, 0o700)
        with self.assertRaises(NotStarted):
            launcher.stop("fedcba9876543210", f"Factory run: {REQUEST}/-/intake/2")


class StopRunTests(unittest.TestCase):
    """`stop_run` against Kiro Crew: a DELETE of the run with the app's token, and a word for every answer."""

    def refused(self, gateway: Gateway) -> Refused:
        with self.assertRaises(Refused) as caught:
            stop_run(RUN_ID, gateway.environ())
        return caught.exception

    def test_a_stop_is_a_delete_of_the_run_with_the_apps_token(self):
        gateway = Gateway(self)
        self.assertEqual(stop_run(RUN_ID, gateway.environ()), "stopped")
        (token_path, headers, _body), (path, stop_headers, body) = gateway.asked
        self.assertEqual((token_path, headers["X-App-Secret"]), ("/api/apps/agent-harness-kit/token", SECRET))
        self.assertEqual((path, body), (f"/api/spawn/{RUN_ID}?token=TOKEN%2BOF%2FTHE%3DAPP-0123456789", {"method": "DELETE"}))
        self.assertNotIn(SECRET, str(stop_headers))

    def test_every_answer_has_its_word(self):
        answers = [
            (200, {"ok": True, "cancelled": True, "queued": True}, "stopped"), (200, {"ok": True, "cancelled": False}, "gone"), (200, {"ok": True, "cancelled": False, "dismissed": True}, "gone"),
            (404, {"error": "not found"}, "gone"), (404, {"error": "not found", "code": "not_found"}, "gone"),
            (404, {"error": "not found", "code": "task_scope_denied"}, "no_permission"), (403, {"error": "x", "code": "app_token_forbidden"}, "no_permission"), (401, {}, "no_permission"),
            (409, {"error": "completion delivery is still pending", "code": "completion_delivery_pending"}, "busy"), (429, {}, "busy"), (503, {"error": "subagents not available"}, "busy"), (502, b"<html>", "busy"),
            (400, {"error": "invalid"}, "refused"),
            (200, {"ok": False}, "unsure"), (200, b"not json", "unsure"), (307, {}, "unsure"),
        ]
        gateway = Gateway(self)
        for status, said, code in answers:
            with self.subTest(status=status, said=said):
                gateway.asked, gateway.stop = [], (status, said)
                if code in starts.STOPPED:
                    self.assertEqual(stop_run(RUN_ID, gateway.environ()), code)
                else:
                    self.assertEqual(self.refused(gateway).code, code)
                self.assertEqual(len(gateway.asked), 2)  # no redirect is followed, nothing is tried twice
        gateway.stop = None
        self.assertEqual(self.refused(gateway).code, "unsure")
        gateway.asked, gateway.token = [], (403, {})
        self.assertEqual((self.refused(gateway).code, len(gateway.asked)), ("no_token", 1))
        gateway.token = None
        self.assertEqual(self.refused(gateway).code, "no_answer")

    def test_the_secret_and_the_token_are_in_no_word_of_it(self):
        gateway = Gateway(self)
        echo = f"bad request: /api/spawn/{RUN_ID}?token={TOKEN} by {SECRET}, as TOKEN%2BOF%2FTHE%3DAPP-0123456789"
        for answer in ((400, {"error": echo}), (403, {"error": echo}), (503, {"error": echo}), None):
            gateway.stop = answer
            error = self.refused(gateway)
            for mark in (SECRET, TOKEN, "TOKEN%2BOF%2FTHE%3DAPP-0123456789"):
                self.assertNotIn(mark, f"{error!r} {error.note} {error.__cause__!r}")
            self.assertTrue(error.__suppress_context__ or error.__context__ is None)
        for environ in ({}, {**gateway.environ(), "KIROCREW_GATEWAY_ORIGIN": "http://example.org:1"}):
            with self.assertRaises(Refused) as caught:
                stop_run(RUN_ID, environ)
            self.assertEqual(caught.exception.code, "no_address")
