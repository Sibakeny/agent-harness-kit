"""Runs that ended without a result and through no fault of their role: lost while no factory ran, or never started by Kiro Crew.
They are no failures, they are made again, and too many of them still stop the request. Every other end counts.

The world of these tests is the one of `test_factory_resident`.
"""
from __future__ import annotations

import dataclasses
import json
import unittest
from unittest import mock

import backend_path  # noqa: F401
from test_factory_resident import Crash, World
from test_factory_resident_stops import Case
from test_factory_starts import AppWorld

from factory import machine, resident
from factory.disk_store import DiskStore
from factory.worktree import WorktreeError

RESTARTED, CANCELLED = "ended: gateway_restart", "cancelled"
REFUSED = (1, "", "Error: unknown agent 'ahk-product'\n")
# The two places where two runs work side by side: the checks of the plan, and the first ones of a unit.
STEPS = {None: ("plan_check_product", "plan_check_architecture"), "u1": ("verify", "security")}


class LostCase(Case):
    def at_work(self, unit_id: str | None, **settings) -> World:
        """Both runs of the step work, and the factory wrote down that they do."""
        world = World(self, **{"max_parallel_runs": 2, **settings})
        for stage in STEPS[unit_id]:
            world.host.scripts[f"{unit_id or '-'}/{stage}"] = ["hang"]
        world.ask()
        if unit_id:
            world.until_state("awaiting_approval")
            world.approve()
        world.until(lambda: all(world.runs(stage) for stage in STEPS[unit_id]))
        world.tick(work=False)
        self.assertEqual([run.status for run in self.both(world, unit_id)], ["running"] * 2)
        return world

    def one(self, **settings) -> World:
        """The first run of a request works."""
        world = World(self, **settings)
        world.host.scripts["-/intake"] = ["hang"]
        world.ask()
        world.tick()
        world.tick(work=False)
        self.assertEqual(world.request.runs[0].status, "running")
        return world

    def both(self, world: World, unit_id: str | None, attempt: int = 1) -> list:
        return [run for stage in STEPS[unit_id] for run in world.runs(stage) if (run.unit_id, run.attempt) == (unit_id, attempt)]

    def failures(self, world: World) -> int:
        return world.request.stage_failures + sum(unit.stage_failures for unit in world.request.units)

    def details(self, world: World) -> list[str]:
        return [event.data["detail"] for event in world.request.events if event.kind in ("run_failed", "run_timed_out")]

    def goes_on(self, world: World) -> None:
        world.until_state("awaiting_approval")
        world.approve()
        world.until_state("done")


class LostOverAStopTests(LostCase):
    ENDS = {
        "Kiro Crew started again": lambda host, run_id: host.fail(run_id, RESTARTED),
        "cut off with the app": lambda host, run_id: host.fail(run_id, CANCELLED),
        "its record is gone": lambda host, run_id: host.forget(run_id),
        "it says that it never began": lambda host, run_id: host.fail(run_id, "spawn refused: gateway admission is closed"),
    }

    def test_two_side_by_side_are_no_failure_and_are_made_again(self):
        for unit_id in STEPS:
            for name, end in self.ENDS.items():
                with self.subTest(name, unit_id=unit_id):
                    world = self.at_work(unit_id)
                    lost = self.both(world, unit_id)
                    for run in lost:
                        end(world.host, run.ref.id)
                    world.start()
                    world.tick(work=False)
                    self.assertEqual((world.uncounted(), self.failures(world)), ([run.id for run in lost], 0))
                    self.assertEqual([run.status for run in self.both(world, unit_id)], ["lost"] * 2)
                    for run, said in zip(self.both(world, unit_id), self.details(world), strict=True):
                        self.assertTrue(run.note.endswith("; not counted as a failure"), run.note)
                        self.assertEqual(said, f"{run.stage}, attempt 1: it was lost while the factory did not run; not counted as a failure (1 so far, 5 are allowed)")
                    self.assertEqual(len(self.both(world, unit_id, 2)), 2)  # asked for again in the same tick
                    if unit_id:
                        world.until_state("done")
                    else:
                        self.goes_on(world)
                    self.assertEqual(len(world.uncounted()), 2)

    def test_the_same_ends_count_while_the_factory_runs(self):
        for unit_id in STEPS:
            for name, end in self.ENDS.items():
                with self.subTest(name, unit_id=unit_id):
                    world = self.at_work(unit_id)
                    for run in self.both(world, unit_id):
                        end(world.host, run.ref.id)
                    world.tick(work=False)
                    self.assertEqual((world.uncounted(), self.failures(world)), ([], 2))

    def test_one_that_was_seen_at_work_after_the_start_counts(self):
        for name, end in self.ENDS.items():
            with self.subTest(name):
                world = self.one()
                world.start()
                world.tick(work=False)
                end(world.host, world.host.last())
                world.tick(work=False)
                self.assertEqual((world.uncounted(), self.failures(world)), ([], 1))

    def test_one_this_process_started_itself_counts_also_under_an_id_that_was_there_before(self):
        """The process before had only written the run down, or its ask was taken back. The role fails before it is seen at work."""
        for name, end in self.ENDS.items():
            if name == "it says that it never began":  # so it is no failure, whoever asked for it
                continue
            with self.subTest(name):
                world = World(self)
                world.host.scripts["-/intake"] = [lambda run_id, end=end, world=world: end(world.host, run_id)]
                world.ask()
                with mock.patch.object(world.host, "arrive", side_effect=Crash("before the start")), self.assertRaises(Crash):
                    world.tick()
                self.assertEqual([(run.id, run.status, run.ref) for run in world.request.runs], [("-:intake:1", "starting", None)])
                world.start()
                world.until(lambda: world.host.runs)
                self.assertEqual((world.host.labels(), world.request.runs[0].id), (["-/intake/1"], "-:intake:1"))
                world.tick(work=False)
                self.assertEqual((world.uncounted(), self.failures(world)), ([], 1))

    def test_one_that_is_asked_for_anew_after_the_ask_before_was_taken_back_counts(self):
        """With `--start-with app` that ask still lies there after the restart. Nothing began, so its id is used again."""
        world = AppWorld(self)
        world.host.scripts["-/intake"] = ["it broke"]
        world.backend = False
        world.ask()
        (world.starts / "alive.json").write_text(json.dumps({"at": world.now}), encoding="utf-8")
        with mock.patch.object(world.process.launcher, "_sleep", side_effect=Crash("while it waits")), self.assertRaises(Crash):
            world.tick()
        self.assertEqual(([run.id for run in world.request.runs], len(world.files())), (["-:intake:1"], 1))
        world.start()
        world.tick()
        self.assertEqual((world.request.runs, world.files(), world.begun), ((), [], []))  # taken back, and off the record
        world.backend = True
        world.until(lambda: world.host.runs)
        self.assertEqual(world.request.runs[0].id, "-:intake:1")
        world.tick(work=False)
        self.assertEqual((world.uncounted(), self.failures(world)), ([], 1))

    def test_one_the_backend_started_while_no_factory_ran_and_that_was_lost_is_no_failure(self):
        """With `--start-with app` the ask outlives the process that made it. The next one hears of the start and of the loss together."""
        for name, end in self.ENDS.items():
            with self.subTest(name):
                world = AppWorld(self)
                world.host.scripts["-/intake"] = ["hang"]
                world.backend = False
                world.ask()
                (world.starts / "alive.json").write_text(json.dumps({"at": world.now}), encoding="utf-8")
                with mock.patch.object(world.process.launcher, "_sleep", side_effect=Crash("while it waits")), self.assertRaises(Crash):
                    world.tick()
                world.backend = True
                world.look()
                self.assertEqual([(run.id, run.status, run.ref) for run in world.request.runs], [("-:intake:1", "starting", None)])
                end(world.host, world.host.last())
                world.start()
                world.tick(work=False)
                self.assertEqual((world.uncounted(), self.failures(world)), (["-:intake:1"], 0))
                self.goes_on(world)

    def test_an_answer_that_was_there_before_the_start_is_taken(self):
        for unit_id in STEPS:
            with self.subTest(unit_id=unit_id):
                world = self.at_work(unit_id)
                for run in self.both(world, unit_id):
                    world.host.complete(run.ref.id, world.play(run.ref.id))
                world.start()
                world.tick(work=False)
                self.assertEqual([run.status for run in self.both(world, unit_id)], ["finished"] * 2)
                self.assertEqual((world.uncounted(), self.failures(world), self.both(world, unit_id, 2)), ([], 0, []))

    def test_work_that_is_whole_is_taken_also_when_the_record_of_the_run_is_gone(self):
        world = self.one()
        world.play(world.host.last())
        world.host.forget(world.host.last())
        world.start()
        world.until_state("awaiting_approval")
        self.assertEqual((world.uncounted(), len(world.runs("intake"))), ([], 1))

    def test_what_a_role_did_wrong_while_the_factory_stood_still_counts(self):
        def stop(host, run_id: str) -> None:
            host.runs[run_id]["state"] = "stopped"

        for name, end in {
            "the wrong form": lambda host, run_id: host.complete(run_id, "I could not do it."),
            "no answer": lambda host, run_id: host.complete(run_id, ""),
            "the words of the factory": lambda host, run_id: host.complete(run_id, f"{resident.LOST}; {resident.NOT_COUNTED}\n{{\"counted\": false}}"),
            "a spent allowance": lambda host, run_id: host.fail(run_id, "You've hit your session limit"),
            "a person stopped it": stop,
        }.items():
            with self.subTest(name):
                world = self.one()
                end(world.host, world.host.last())
                world.start()
                world.tick(work=False)
                self.assertEqual((world.uncounted(), self.failures(world)), ([], 1))

    def test_no_word_and_no_file_of_a_role_makes_its_failure_one_that_does_not_count(self):
        """Its own words for the end, and files of the factory's kind where a role can write."""
        for said in (f"{resident.LOST}; {resident.NOT_COUNTED}", RESTARTED, CANCELLED, "it was lost: spawn refused: gateway admission is closed"):
            with self.subTest(said):
                world = self.one()
                for name in ("lease.json", "status.json", "lost.json"):
                    (world.home / name).write_text('{"counted": false, "heartbeat": 0}', encoding="utf-8")
                world.host.fail(world.host.last(), said)
                world.tick(work=False)
                self.assertEqual((world.uncounted(), self.failures(world)), ([], 1))

    def test_both_kinds_together_are_counted_apart(self):
        """What happened: one run was cut off with the app, and the start that made up for it was refused in the same tick."""
        world = self.one(stage_retries=1)
        world.host.fail(world.host.last(), "it broke")
        world.host.scripts["-/intake"] = ["hang"]
        world.tick()
        world.tick(work=False)
        self.assertEqual((self.failures(world), world.runs("intake")[1].status), (1, "running"))
        world.host.fail(world.host.last(), CANCELLED)
        world.start()
        world.host.unanswered = REFUSED
        world.tick(work=False)
        self.assertEqual((world.request.state, self.failures(world), world.uncounted()), ("intake", 1, ["-:intake:2", "-:intake:3"]))
        world.host.unanswered = None
        world.host.scripts["-/intake"] = ["it broke"]
        world.until_state("needs_attention")  # the second failure of the role is one too many, as it was before
        self.assertEqual((world.request.attention.reason, len(world.uncounted())), ("run_failed_repeatedly", 2))
        self.assertNotIn(resident.NOT_COUNTED, world.request.attention.detail)

    def test_a_record_from_before_reads_as_it_did(self):
        """Its events do not say whether they counted: they did. The new process adds no key to the state beside the event's own."""
        world = self.one()
        world.host.fail(world.host.last(), CANCELLED)
        world.host.scripts["-/intake"] = ["hang"]
        world.tick()
        world.tick(work=False)
        (failed,) = [event for event in world.request.events if event.kind == "run_failed"]
        self.assertNotIn("counted", failed.data)
        disk = DiskStore(world.root)
        disk.save(dataclasses.replace(world.store.load(), revision=1))
        world.store = disk
        world.host.fail(world.host.last(), RESTARTED)
        world.start()
        world.tick(work=False)
        self.assertEqual((self.failures(world), world.uncounted()), (1, ["-:intake:2"]))
        self.goes_on(world)

    def test_a_request_that_was_cancelled_meanwhile_stays_as_it_is(self):
        world = self.at_work("u1")
        world.press("cancel", world.request.id)
        world.tick(work=False)
        for run in self.both(world, "u1"):
            world.host.fail(run.ref.id, RESTARTED)
        world.start()
        for _ in range(3):
            world.tick(work=False)
        self.assertEqual((world.request.state, world.uncounted(), self.details(world)), ("cancelled", [], []))
        self.assertEqual([run.status for run in self.both(world, "u1")], ["failed"] * 2)
        self.assertEqual(self.both(world, "u1", 2), [])

    def test_one_lost_while_the_request_was_stopped_is_no_failure_after_the_resume(self):
        """Its end is read only then, by a process that has run for a while."""
        world = self.at_work("u1", stage_retries=0)
        verify, security = self.both(world, "u1")
        world.host.fail(verify.ref.id, "it broke")
        world.tick(work=False)
        self.assertEqual(world.request.state, "needs_attention")
        world.host.fail(security.ref.id, RESTARTED)
        world.start()
        for _ in range(3):
            world.tick(work=False)
        self.assertEqual((world.request.state, world.uncounted()), ("needs_attention", []))
        world.press("resume", world.request.id)
        world.tick(work=False)
        self.assertEqual((world.request.state, world.uncounted(), self.failures(world)), ("building", ["u1:security:1"], 0))
        world.until_state("done")


class NoWordTests(LostCase):
    """The factory is back, and Kiro Crew does not say yet, or never, what became of a run."""

    def test_a_run_that_still_lives_after_its_time_is_timed_out_and_counts(self):
        world = self.one()
        world.now += 3600
        world.start()
        world.tick(work=False)
        self.assertEqual((world.request.runs[0].status, world.uncounted(), self.failures(world)), ("timed_out", [], 1))

    def test_kiro_crew_that_is_not_back_yet_is_waited_for_also_after_the_time_of_the_run(self):
        for name, end, wanted in (
            ("the answer is there", lambda world, run_id: world.host.complete(run_id, world.play(run_id)), ("finished", [])),
            ("it was lost", lambda world, run_id: world.host.fail(run_id, RESTARTED), ("lost", ["-:intake:1"])),
        ):
            with self.subTest(name):
                world = self.one()
                world.now += 3600
                world.host.down = True
                world.host._record(world.host.last(), "state.json", {"task": world.host.runs[world.host.last()]["task"]})  # no process in it
                world.start()
                for _ in range(5):
                    world.tick(work=False)
                self.assertEqual((world.request.runs[0].status, self.details(world)), ("running", []))
                end(world, world.host.last())
                world.host.down = False
                world.tick(work=False)
                self.assertEqual((world.request.runs[0].status, world.uncounted(), self.failures(world)), (*wanted, 0))

    def test_silence_for_as_long_as_a_stage_may_take_gives_the_run_up_and_is_no_failure(self):
        world = self.one(stage_timeout_seconds=600)
        world.host.down = True
        world.host._record(world.host.last(), "state.json", {"task": world.host.runs[world.host.last()]["task"]})
        world.now += 3600
        world.start()
        for _ in range(10):
            world.tick(work=False)
            self.assertEqual(world.request.runs[0].status, "running")
        world.tick(work=False)
        self.assertEqual((world.request.runs[0].status, world.uncounted(), self.failures(world)), ("timed_out", ["-:intake:1"], 0))

    def test_the_process_a_folder_still_names_is_not_the_word_of_kiro_crew(self):
        """Right after its restart Kiro Crew does not list the runs it lost, and has not yet written down that they ended."""
        world = self.one()
        world.host.runs[world.host.last()]["listed"] = False
        world.start()
        world.tick(work=False)
        self.assertEqual(world.request.runs[0].status, "running")
        world.host.fail(world.host.last(), RESTARTED)
        world.tick(work=False)
        self.assertEqual((world.uncounted(), self.failures(world)), (["-:intake:1"], 0))

    def test_what_waits_beside_a_run_nobody_can_speak_for_does_not_count_and_one_that_lives_does(self):
        for silent in (True, False):
            with self.subTest(silent=silent):
                world = self.one(stage_timeout_seconds=600)
                world.now += 600
                world.tick(work=False)
                self.assertEqual((world.request.runs[0].status, self.failures(world)), ("timed_out", 1))
                world.host.down = silent
                if silent:
                    world.host._record(world.host.last(), "state.json", {"task": world.host.runs[world.host.last()]["task"]})
                world.now += 600
                world.tick(work=False)
                self.assertEqual((world.uncounted(), self.failures(world)), (["-:intake:1"], 1) if silent else ([], 2))

    def test_what_waits_for_a_start_that_has_no_place_yet_does_not_count(self):
        """Neither the start that waited too long, nor each time its stage waits for it after that."""
        world = World(self, stage_timeout_seconds=600)
        world.host.queues = True
        world.ask()
        for _ in range(23):
            world.tick(work=False)
        self.assertEqual((world.request.runs[0].status, world.uncounted(), self.failures(world)), ("timed_out", ["-:intake:1"] * 2, 0))
        self.assertIn("intake, attempt 1: it still waits for a free place in Kiro Crew, so nothing was started in its place; not counted", self.details(world)[-1])
        world.host.queues = False
        world.host.fail(world.host.last(), "never started: waiting for memory (x)")
        self.goes_on(world)

    def test_a_run_of_the_unit_before_that_nobody_can_speak_for_holds_up_the_next_one(self):
        world = self.building(stage_timeout_seconds=600)
        world.host.unanswered = (1, "", "Error: gateway on port 5476 is up but busy; the spawn may have started\n")
        world.until(lambda: any("/u1/implement/1\n" in argv[8] for argv in world.host.starts()))
        late = next(argv for argv in world.host.starts() if "/u1/implement/1\n" in argv[8])
        world.now += resident.START_GRACE
        world.host.unanswered = None
        world.until(lambda: any(run.unit_id == "u2" for run in world.request.runs))
        world.host.scripts["u1/implement"] = ["hang"]
        run_id = world.host.arrive(late)
        world.tick()
        world.host.down = True
        world.host._record(run_id, "state.json", {"task": late[8]})
        before = len(world.uncounted())
        for _ in range(12):
            world.tick(work=False)
        self.assertNotIn("request_step_failed", world.status.warnings)
        self.assertEqual((world.uncounted()[before:], self.failures(world)), (["u1:implement:1"], 0))
        self.assertEqual(world.request.events[-1].unit_id, "u2")

    def test_the_time_the_factory_stood_still_uses_up_no_patience(self):
        world = self.one(stage_timeout_seconds=600)
        world.now += 600
        world.tick(work=False)
        world.now += 3600
        world.start()
        world.tick(work=False)
        self.assertEqual(self.failures(world), 1)  # the late run lives, and has the time of a stage from now on
        world.now += 600
        world.tick(work=False)
        self.assertEqual(self.failures(world), 2)

    def test_git_that_cannot_answer_right_after_the_start_is_asked_again(self):
        world = self.building(stage_timeout_seconds=600)
        world.host.scripts["u1/implement"] = ["hang"]
        world.until(lambda: world.runs("implement"))
        world.tick(work=False)
        world.host.work()
        world.trees.work_problem = lambda *_args: (_ for _ in ()).throw(WorktreeError("git did not answer"))
        world.now += 7200
        world.start()
        self.ticks(world, 3)
        self.assertEqual((world.runs("implement")[0].status, self.failures(world)), ("running", 0))
        world.now += 1200
        world.tick()
        self.assertEqual((world.runs("implement")[0].status, self.failures(world)), ("failed", 1))


class NotStartedTests(LostCase):
    """Kiro Crew does not take a start. Each next one is asked for a little later, and a person hears of it in the end."""

    def until_it_stops(self, world: World) -> None:
        for _ in range(200):  # twice as long as the waits take together
            if world.store.load().requests and world.request.state == "needs_attention":
                return
            world.tick(seconds=10)
        self.fail(f"nobody was asked after {len(world.request.runs)} starts")

    def test_the_waits_grow_and_the_sixth_asks_a_person(self):
        world = World(self)
        world.ask()
        world.host.unanswered = REFUSED
        self.until_it_stops(world)
        at = [run.started_at for run in world.request.runs]
        self.assertEqual([round(after - before, -1) for before, after in zip(at, at[1:])], [10, 90, 180, 270, 360])
        self.assertEqual((world.request.attention.reason, self.failures(world), len(world.uncounted())), ("run_failed_repeatedly", 0, machine.MAX_UNCOUNTED + 1))
        self.assertIn("not counted as a failure (6 so far, 5 are allowed)", world.request.attention.detail)
        for number in (6, 12):  # a person who resumes too early is asked again after as many
            self.assertEqual(len(world.request.runs), number)
            world.press("resume", world.request.id)
            world.tick(seconds=10)
            self.assertEqual((world.request.state, len(world.request.runs)), ("intake", number + 1))  # at once
            if number == 6:
                self.until_it_stops(world)
        world.host.unanswered = None
        self.goes_on(world)

    def test_a_start_for_an_older_text_that_never_began_is_no_event_of_the_new_one(self):
        world = World(self)
        world.host.queues = True
        world.ask()
        world.tick(work=False)
        world.hub.edit_issue(42, "TITLE", "ANOTHER BODY")
        world.tick(work=False)
        world.host.fail(world.host.last(), "never started: waiting for memory (x)")
        world.host.queues = False
        world.until_state("awaiting_approval")
        self.assertEqual((world.request.runs[0].status, world.uncounted(), self.details(world)), ("failed", [], []))

    def test_a_run_lost_right_after_the_resume_is_the_first_again(self):
        world = World(self)
        world.ask()
        world.host.unanswered = REFUSED
        world.until_state("needs_attention")
        world.host.unanswered = None
        world.host.scripts["-/intake"] = ["hang"]
        world.press("resume", world.request.id)
        world.tick()
        world.host.fail(world.host.last(), RESTARTED)
        world.start()
        world.tick(work=False)
        self.assertIn("(1 so far, 5 are allowed)", self.details(world)[-1])
        self.assertEqual((world.request.state, self.failures(world), world.runs("intake")[-1].attempt), ("intake", 0, 8))

    def test_a_stage_that_waits_does_not_hold_up_the_one_beside_it(self):
        world = self.at_work("u1")
        verify, security = self.both(world, "u1")
        world.host.fail(verify.ref.id, RESTARTED)
        world.host.unanswered = REFUSED
        world.start()
        world.tick(work=False, seconds=5)
        self.assertEqual(world.uncounted(), ["u1:verify:1", "u1:verify:2"])
        world.host.unanswered = None
        world.host.fail(security.ref.id, "it broke")
        world.tick(work=False, seconds=5)
        self.assertEqual((world.host.labels()[-1], len(world.runs("verify"))), ("u1/security/2", 2))

    def test_the_issue_says_how_many_and_why_the_last_one(self):
        world = self.at_work("u1")
        self.assertNotIn("through no fault", self.comment(world))
        for run in self.both(world, "u1"):
            world.host.fail(run.ref.id, RESTARTED)
        world.start()
        world.tick(work=False)
        world.tick(work=False)
        self.assertIn("Runs that ended through no fault of their role: 2. The last one, in unit u1: security, attempt 1: it was lost while the factory did not run; "
                      "not counted as a failure (1 so far, 5 are allowed).", self.comment(world))

    def test_a_process_that_dies_at_any_point_while_it_writes_a_loss_down_counts_nothing_and_asks_for_no_run_twice(self):
        def lost() -> World:
            world = self.at_work(None)
            for run in self.both(world, None):
                world.host.fail(run.ref.id, RESTARTED)
            world.start()
            world.points.clear()
            return world

        world = lost()
        world.tick(work=False)
        for at in range(1, len(world.points) + 1):
            with self.subTest(at=at, point=world.points[at - 1]):
                again = lost()
                again.die_at = at
                with self.assertRaises(Crash):
                    again.tick(work=False)
                again.start()
                again.until_state("awaiting_approval")
                self.assertEqual((self.failures(again), sorted(set(again.uncounted()))[:2]), (0, ["-:plan_check_architecture:1", "-:plan_check_product:1"]))
                self.assertEqual(len(again.host.labels()), len(set(again.host.labels())))


if __name__ == "__main__":
    unittest.main()
