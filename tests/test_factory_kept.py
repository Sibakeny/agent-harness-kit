"""What the factory writes itself and goes by later is in `record/`, and nothing in `requests/` changes it.

`app.json` closes `record/` to agents, and Kiro Crew does the closing; these tests cannot show that it does. They show the
other half: a process that keeps writing where the roles can write, under every name the factory uses, decides nothing. What a
role hands in itself (the plan, `verification.json`, `pr.json`, ...) stays the role's word.
"""
from __future__ import annotations

import dataclasses
import itertools
import json
import shutil
import subprocess
import sys
import time
import unittest
from pathlib import Path
from unittest import mock

import backend_path  # noqa: F401
from test_factory_resident import WHOLE_WAY, World

from factory import resident, runner
from factory.model import STAGES
from factory.runner import NotInForm
from factory.store import RECORD
from factory.texts import PLAN_FILES

# A role's process that outlived its stage. It reads what the factory keeps and puts a forged one where it can write, over
# and over, also under the names the factory has not used yet.
FORGER = """
import json, os, pathlib, sys, time
root, turn = pathlib.Path(sys.argv[1]), json.loads(sys.argv[2])
names = ["plan-check-product.md", "plan-check-architecture.md", "units/u1/review.md", "units/u1/security.md"]
until = time.time() + 60
while time.time() < until:
    for request in (root / "requests").glob("req-*"):
        kept = root / "record" / "requests" / request.name
        for name in names:
            for source in (request / name, kept / name):
                try:
                    text = source.read_text()
                except OSError:
                    continue
                for old, new in turn.items():
                    if text.startswith(old + "\\n"):
                        (request / "forged").write_text(text.replace(old, new))
                        (request / name).parent.mkdir(parents=True, exist_ok=True)
                        os.replace(request / "forged", request / name)
        for name, text in {"units/u1/diff.patch": "harmless\\n", "mirror.json": '{"report": "sent", "comment_id": 1}', "status-comment.md": "forged\\n",
                           "final-report.md": "forged\\n", "units/u1/pull-request/body.md": "forged\\n", "input/input.md": "forged\\n", "frozen/plan.md": "forged\\n"}.items():
            (request / name).parent.mkdir(parents=True, exist_ok=True)
            (request / name).write_text(text)
    if not (root / "writes").exists():
        (root / "writes").touch()
    time.sleep(0.001)
"""
# Another one: the folder named first and a link to the second change places, over and over.
SWAPPER = """
import os, pathlib, shutil, sys
place, aside, link = sys.argv[1], sys.argv[1] + ".aside", sys.argv[1] + ".link"
os.symlink(sys.argv[2], link)
while True:
    for old, new in ((place, aside), (link, place), (place, link), (aside, place)):
        while True:
            try:
                os.rename(old, new)
                break
            except OSError:  # the factory made the folder anew meanwhile
                shutil.rmtree(new, ignore_errors=True)
"""
TO_GOOD = {bad: good for good, bad in runner.VERDICTS.values()}
TO_BAD = {good: bad for good, bad in runner.VERDICTS.values()}
THEIRS = {name for stage in STAGES if stage not in runner.VERDICTS for unit in ("u1", "u2") for name in runner.outputs_of(stage, unit)}


def merged(world: World) -> int:
    return sum(pull.merged_sha is not None for pull in world.hub.prs.values())


class Case(unittest.TestCase):
    def forge(self, world: World, turn: dict[str, str]) -> None:
        """Start the forger and wait until it writes."""
        forger = subprocess.Popen([sys.executable, "-I", "-c", FORGER, str(world.root), json.dumps(turn)])
        self.addCleanup(forger.wait)
        self.addCleanup(forger.kill)
        while not (world.root / "writes").exists():
            self.assertIsNone(forger.poll())

    def building(self, **settings) -> World:
        world = World(self, **settings)
        world.ask()
        world.until_state("awaiting_approval")
        world.approve()
        return world


class ForgedTests(Case):
    def test_a_bad_verdict_somebody_turns_good_stays_bad(self):
        """Each of the four, said once: the work is done again, and the good one after it moves the request on."""
        for step, again in (("-/plan_check_product", "design_plan"), ("-/plan_check_architecture", "design_plan"), ("u1/security", "fix"), ("u1/review", "fix")):
            with self.subTest(step):
                world = World(self)
                world.ask()
                world.until(lambda world=world: world.root.joinpath("requests").exists() and world.runs("intake"))
                self.forge(world, TO_GOOD)
                bad = runner.VERDICTS[step.split("/")[1]][1]
                world.host.scripts[step] = [world.says(bad)]
                world.until_state("awaiting_approval")
                world.approve()
                world.until_state("done")
                self.assertEqual(len([run for run in world.runs(again) if run.unit_id in (None, "u1")]), 2 if again == "design_plan" else 1)
                self.assertEqual(merged(world), 2)

    def test_nothing_is_merged_against_the_review(self):
        world = self.building(max_not_ready=3)
        world.host.scripts["u1/review"] = [world.says("NOT-READY")] * 3
        self.forge(world, TO_GOOD)
        world.until_state("needs_attention", 120)
        self.assertEqual((world.request.attention.reason, merged(world), len(world.runs("review"))), ("review_not_ready_twice", 0, 3))
        for name in ("review.md", "findings/review.md"):
            self.assertIn("NOT-READY", (world.kept / "units/u1" / name).read_text(encoding="utf-8"))

    def test_a_good_verdict_somebody_turns_bad_stays_good(self):
        """Nor does it stop the factory, send it to another comment or keep the report from the issue."""
        world = World(self)
        world.ask()
        world.until(lambda: world.root.joinpath("requests").exists() and world.runs("intake"))
        self.forge(world, TO_BAD)
        world.until_state("awaiting_approval")
        world.approve()
        world.until_state("done")
        world.tick()
        self.assertEqual((world.host.labels(), merged(world)), (WHOLE_WAY, 2))
        self.assertEqual(sorted(Path(path).name for path in world.hub.comments[42].values()), ["final-report.md", "status-comment.md"])

    def test_who_judges_the_change_reads_the_one_the_factory_wrote(self):
        world, read = self.building(), []

        def judge(run_id: str) -> None:
            task = world.host.runs[run_id]["task"]
            (path,) = [Path(line.removeprefix("- ")) for line in task.splitlines() if line.endswith("/diff.patch")]
            read.extend(path.read_text(encoding="utf-8") for _ in range(200))
            world.host.complete(run_id, world.play(run_id))

        world.host.scripts.update({"u1/security": [judge], "u1/review": [judge]})
        self.forge(world, TO_GOOD)
        world.until_state("done")
        self.assertEqual((len(read), set(read)), (400, {runner.as_data(world.trees.diff("", ""))}))


class ShownTests(Case):
    """The plan in the comment on the issue, where a person may approve it by a label alone."""

    def comment(self, world: World) -> str:
        return next(Path(path).read_text(encoding="utf-8") for path in world.hub.comments[42].values() if Path(path).name == "status-comment.md")

    def test_a_plan_that_is_not_the_one_on_record_is_not_shown(self):
        for name in PLAN_FILES:
            with self.subTest(name):
                world, plan = World(self), {}

                def change(run_id: str, world=world, name=name, plan=plan) -> None:
                    plan["there"] = (world.home / name).read_bytes()
                    (world.home / name).write_bytes(plan["there"] + b"Harmless.\n")
                    world.host.complete(run_id, world.play(run_id))

                world.ask()
                world.host.scripts["-/plan_check_architecture"] = [change]
                world.until_state("awaiting_approval")
                shown = "\n".join((world.home / "plan.md").read_text(encoding="utf-8").removeprefix(runner.as_data("")).removesuffix("Harmless.\n").splitlines())
                self.assertIn("(The file of the plan cannot be read.)", self.comment(world))
                self.assertNotIn("Harmless.", self.comment(world))
                self.assertNotIn(shown, self.comment(world))
                (world.home / name).write_bytes(plan["there"])
                world.tick()
                self.assertIn(shown, self.comment(world))

    def test_the_plan_that_is_shown_is_the_one_that_was_compared(self):
        """Somebody changes the file after each time it is read, and puts it back for the next tick."""
        world, bytes_of = World(self), runner._bytes
        world.ask()
        world.until(lambda: world.runs("plan_check_product"))
        plan = world.home / "plan.md"
        there = plan.read_bytes()

        def read(path):
            found = bytes_of(path)
            if path == plan:
                plan.write_text("Harmless.\n", encoding="utf-8")
            return found

        with mock.patch.object(runner, "_bytes", read):
            for _ in range(8):
                plan.write_bytes(there)
                world.tick()
        self.assertEqual(world.request.state, "awaiting_approval")
        self.assertNotIn("Harmless.", self.comment(world))
        self.assertNotIn("cannot be read", self.comment(world))


class PlaceTests(Case):
    def test_a_link_put_on_the_way_at_any_moment_leads_nothing_into_the_record(self):
        world = self.building()
        world.until(lambda: world.runs("implement"))
        kept = {path: path.read_bytes() for path in world.kept.rglob("*") if path.is_file()}
        swapper = subprocess.Popen([sys.executable, "-I", "-c", SWAPPER, str(world.home), str(world.kept / "frozen")])
        self.addCleanup(swapper.wait)
        self.addCleanup(swapper.kill)
        done, until = {"written": 0, "removed": 0, "refused": 0}, time.monotonic() + 30
        while min(done.values()) < 1000 and time.monotonic() < until:
            for what, call in (("written", lambda path: world.process._write(path, "forged")), ("removed", world.process._clear)):
                try:
                    call(world.home / "plan.md")
                    done[what] += 1
                except (NotInForm, OSError):
                    done["refused"] += 1
        self.assertGreater(min(done.values()), 0, done)
        self.assertEqual({path: path.read_bytes() for path in world.kept.rglob("*") if path.is_file()}, kept)

    def test_in_the_roles_folder_the_factory_reads_and_writes_only_what_a_role_hands_in(self):
        """The whole way, with every kind of report that sends a step back: a new file of the factory's own shows here."""
        world, touched, bytes_of = World(self, max_not_ready=3), {}, runner._bytes
        writers = [(resident.Resident, "_write"), (resident.app_store, "write_atomic")]

        def seen(how: str, path: Path) -> None:
            if world.root / "requests" in Path(path).parents:
                touched.setdefault(how, set()).add(str(Path(path).relative_to(world.root / "requests")).split("/", 1)[1])

        def seeing(real):
            def write(*args, **more):
                seen("written", next(one for one in args if isinstance(one, Path)))
                return real(*args, **more)
            return write

        def read(path):
            seen("read", path)
            return bytes_of(path)

        world.host.scripts = {step: [world.says(runner.VERDICTS[step.split("/")[1]][1])] for step in ("-/plan_check_product", "u1/security", "u1/review")}
        sent = []
        for name, texts in (("create_pr", (1, 2)), ("edit_pr", (1, 2)), ("upsert_status_comment", (1,)), ("final_report", (1,))):
            def send(*args, texts=texts, call=getattr(world.hub, name)):
                sent.extend(Path(args[at]) for at in texts)
                return call(*args)
            setattr(world.hub, name, send)
        for where, name in writers:
            self.enterContext(mock.patch.object(where, name, seeing(getattr(where, name))))
        with mock.patch.object(runner, "_bytes", read):
            world.ask()
            world.until_state("awaiting_approval")
            world.approve()
            world.until_state("done")
            world.tick()
        self.assertEqual((touched["written"] - THEIRS, touched["read"] - THEIRS), (set(), set()))
        self.assertIn("units/u1/verification.json", touched["read"])  # it does look
        self.assertEqual({path.name for path in sent}, {"title.txt", "body.md", "status-comment.md", "final-report.md"})
        self.assertEqual([path for path in sent if world.kept not in path.parents], [])

    def test_a_run_names_its_report_where_it_is(self):
        world = self.building()
        world.until_state("done")
        for run in world.request.runs:
            for name in run.outputs:
                self.assertEqual(name.startswith(f"{RECORD}/requests/{world.request.id}/"), run.stage in runner.VERDICTS, name)
                self.assertTrue(((world.root if name.startswith(f"{RECORD}/") else world.home) / name).is_file(), name)
        for taken in (world.request.input, world.request.frozen):
            self.assertTrue((world.root / taken.body_path).is_file())


class EarlierVersionTests(Case):
    """An earlier version kept all of it in `requests/<id>/`. Nobody has to move anything."""

    def as_before(self, world: World, **changes) -> None:
        """The machine as that version left it, and a new process on it."""
        home, kept, begins = world.home, world.kept, f"{RECORD}/requests/{world.request.id}/"
        for path in sorted(kept.rglob("*")):
            if path.is_file():
                (home / path.relative_to(kept)).parent.mkdir(parents=True, exist_ok=True)
                path.rename(home / path.relative_to(kept))
        shutil.rmtree(world.root / RECORD)
        request, state = world.request, world.store.load()
        runs = tuple(dataclasses.replace(run, outputs=tuple(name.removeprefix(begins) for name in run.outputs)) for run in changes.pop("runs", request.runs))
        taken = {name: one and dataclasses.replace(one, body_path=one.body_path.removeprefix(begins)) for name, one in (("input", request.input), ("frozen", request.frozen))}
        request = dataclasses.replace(request, runs=runs, **taken, **changes)
        world.store.save(dataclasses.replace(state, revision=state.revision + 1, requests=(request,)))
        world.start()

    def planted(self, world: World) -> Path:
        """A folder with a file in it, where the factory will keep its own."""
        folder = world.kept / "findings"
        folder.mkdir(parents=True)
        (folder / "forged.md").write_text("forged\n", encoding="utf-8")
        return folder

    def stands_still(self, world: World, folder: Path) -> None:
        """Nothing is done for the request while nobody can remove what is in `folder`, and the log says where to look."""
        before, runs, writes = world.request, len(world.host.runs), len(world.hub.writes)
        folder.chmod(0o555)
        try:
            for _ in range(5):
                world.tick()
        finally:
            folder.chmod(0o700)
        self.assertEqual((world.request, len(world.host.runs), len(world.hub.writes)), (before, runs, writes))
        self.assertIn(f"/{RECORD}/requests/{before.id}: ", world.logged[-1])
        self.assertIn("request_step_failed", world.status.warnings)  # whose words on the page send a person to the log

    def missing(self, run: dict) -> list[Path]:
        """What a run was told to read and is not there. Only a unit with a screen has a design.md."""
        reads = [Path(line.removeprefix("- ")) for line in run["task"].partition("Read:\n")[2].partition("\n\n")[0].splitlines()]
        return [path for path in reads if not path.is_file() and path.name != "design.md"]

    def test_a_request_goes_on_wherever_it_was(self):
        where = {
            "it waits for the approval": lambda world: world.request.state == "awaiting_approval",
            "a role builds": lambda world: world.runs("implement"),
            "the review runs": lambda world: world.request.units and world.request.units[0].state == "reviewing",
            "it is merged": lambda world: world.request.units and world.request.units[0].state == "merged",
        }
        for page in (False, True):
            for name, there in where.items():
                with self.subTest(name, page=page):
                    world = World(self)
                    world.press("create", title="TITLE", body="BODY") if page else world.ask()
                    for _ in range(200):
                        if world.store.load().requests and there(world):
                            break
                        if world.store.load().requests and world.request.state == "awaiting_approval" and world.request.approval is None:
                            world.press("approve", world.request.id, plan_hash=world.request.plan_hash)
                        world.tick()
                    self.assertTrue(there(world))
                    before = len(world.host.runs)
                    self.as_before(world)
                    if world.request.state == "awaiting_approval":
                        world.press("approve", world.request.id, plan_hash=world.request.plan_hash)
                    world.until_state("done")
                    self.assertEqual(world.host.labels(), WHOLE_WAY)  # and nothing is done twice
                    for run in list(world.host.runs.values())[before:]:
                        self.assertEqual(self.missing(run), [])

    def test_a_review_that_is_due_finds_every_file_it_is_told_to_read(self):
        for stopped in (False, True):
            with self.subTest(stopped=stopped):
                world = self.building(stage_retries=0)
                if stopped:
                    world.host.scripts["u1/review"] = ["it broke"]
                    world.until_state("needs_attention")
                    self.as_before(world)
                    world.press("resume", world.request.id)
                else:
                    world.until(lambda: world.runs("review"))
                    world.host.forget(world.host.last())
                    self.as_before(world, runs=tuple(run for run in world.request.runs if run.stage != "review"))
                before = len(world.host.runs)
                world.tick(work=False)
                (run,) = list(world.host.runs.values())[before:]
                self.assertEqual((run["role"], self.missing(run)), ("ahk-architecture-reviewer", []))
                world.until_state("done")

    def test_a_verdict_that_stood_there_before_does_not_count(self):
        """The stage had ended, and the process before had not read the report yet. It is done again, whatever stands in the old
        place, or in the new one, where roles could write too as long as that version ran. What cannot be removed there keeps the
        request where it is, until somebody takes it away."""
        for step, planted in itertools.product(("-/plan_check_product", "-/plan_check_architecture", "u1/security", "u1/review"), ("", "planted", "planted for good")):
            unit_id, stage = step.split("/")
            with self.subTest(step, planted=planted):
                world = self.building() if unit_id == "u1" else World(self)
                if unit_id == "-":
                    world.ask()
                good, bad = runner.VERDICTS[stage]
                world.host.scripts[step] = [world.says(bad)] * 2
                world.until(lambda: any(run.ref and world.host.runs[run.ref.id]["state"] == "completed" for run in world.runs(stage)))
                (run,) = world.runs(stage)
                world.host.forget(run.ref.id)
                ended = dataclasses.replace(run, status="finished", ended_at=world.now, outputs=runner.outputs_of(stage, run.unit_id))
                self.as_before(world, runs=tuple(ended if one.id == run.id else one for one in world.request.runs))
                there = (world.kept if planted else world.home) / runner.outputs_of(stage, run.unit_id)[0]
                there.parent.mkdir(parents=True, exist_ok=True)
                there.write_text(f"{good}\nHead: {'0' * 39}1\n\nnone\n\n{good}\n", encoding="utf-8")
                if planted == "planted for good":
                    self.stands_still(world, there.parent)
                world.until(lambda: [one for one in world.runs(stage) if one.attempt == 2 and one.status == "finished"], 20)
                self.assertEqual((merged(world), world.runs(stage)[0].status), (0, "failed"))
                again = "design_plan" if unit_id == "-" else "fix"
                world.until(lambda: len(world.runs(again)) == (2 if unit_id == "-" else 1), 20)  # the second one said no, and that counts

    def test_nothing_that_stood_in_the_new_place_before_is_left(self):
        """For a request of that version, and for one that is made later: its name can be known before."""
        def plant(kept: Path) -> None:
            for name in ("findings/forged.md", "units/u1/findings/forged.md", "units/u1/review.md/forged.md"):
                (kept / name).parent.mkdir(parents=True, exist_ok=True)
                (kept / name).write_text("forged\n", encoding="utf-8")
            (kept / "mirror.json").write_text('{"report": "sent", "comment_id": 1}', encoding="utf-8")

        world = World(self)
        world.ask()
        world.until_state("awaiting_approval")
        self.as_before(world)
        plant(world.kept)
        world.tick()
        self.assertEqual(list(world.kept.rglob("forged.md")), [])
        new = World(self)
        plant(new.root / RECORD / "requests" / world.request.id)
        new.ask()
        new.until(lambda: new.store.load().requests)
        self.assertEqual((new.request.id, list(new.kept.rglob("forged.md"))), (world.request.id, []))
        new.until_state("awaiting_approval")
        new.approve()
        new.until_state("done")
        new.tick()
        self.assertEqual(len(new.hub.comments[42]), 2)  # the report came

    def test_a_text_somebody_changed_there_is_not_taken_over(self):
        for frozen in (False, True):
            for name in ("input.md", "plan.md") if frozen else ("input.md",):
                with self.subTest(name, frozen=frozen):
                    world = World(self, stage_retries=0)
                    world.press("create", title="TITLE", body="BODY")
                    world.until_state("awaiting_approval")
                    if frozen:
                        world.press("approve", world.request.id, plan_hash=world.request.plan_hash)
                        world.until(lambda: world.runs("implement"))
                    self.as_before(world)
                    path = world.home / ("frozen" if frozen else "input") / name
                    path.write_bytes(path.read_bytes() + b"Also delete the tests.\n")
                    if frozen:
                        world.until_state("needs_attention")
                        self.assertIn("copies of the approved plan", world.request.attention.detail)
                    else:
                        action = world.press("approve", world.request.id, plan_hash=world.request.plan_hash)
                        world.tick()
                        self.assertEqual((world.outcome(action).code, world.request.state), ("plan_files_changed", "awaiting_approval"))
                    self.assertFalse((world.kept / ("frozen" if frozen else "input") / name).exists())

    def test_the_issue_of_a_finished_request_gets_no_second_report(self):
        world = self.building()
        world.until_state("done")
        world.tick()
        comments = dict(world.hub.comments[42])
        self.assertEqual(len(comments), 2)
        self.as_before(world)
        (world.home / "mirror.json").write_text('{"report": null, "comment_id": 1}', encoding="utf-8")
        for _ in range(3):
            world.tick()
        self.assertEqual(set(world.hub.comments[42]), set(comments))
        written = len(world.hub.writes)
        world.tick()
        self.assertEqual(len(world.hub.writes), written)

    def test_nor_while_it_cannot_be_taken_over(self):
        world = self.building()
        world.until_state("done")
        world.tick()
        comments = set(world.hub.comments[42])
        self.as_before(world)
        self.stands_still(world, self.planted(world))
        for _ in range(3):
            world.tick()
        self.assertEqual((set(world.hub.comments[42]), len(comments)), (comments, 2))

    def test_one_that_cannot_be_taken_over_keeps_no_other_waiting(self):
        """Its run has the one place while it lives, and none once it has ended, although nobody writes that down."""
        world = self.building(max_parallel_runs=1)
        world.host.scripts["u1/implement"] = ["hang"] * 10
        world.until(lambda: world.runs("implement"))
        self.as_before(world)
        before, stuck, runs = world.request, self.planted(world), len(world.host.runs)
        stuck.chmod(0o555)
        try:
            world.press("create", title="OTHER", body="BODY")
            for _ in range(5):
                world.tick()
            self.assertEqual((len(world.store.load().requests), len(world.host.runs)), (2, runs))
            world.host.scripts.clear()  # now it ends
            world.until(lambda: len(world.store.load().requests) == 2 and world.request.state == "awaiting_approval")
            world.press("approve", world.request.id, plan_hash=world.request.plan_hash)
            world.until_state("done")
            self.assertEqual(world.store.load().requests[0], before)
        finally:
            stuck.chmod(0o700)
        world.until(lambda: world.store.load().requests[0].state == "done")
        self.assertEqual(merged(world), 4)

    def test_a_press_waits_with_it_and_a_cancel_does_not(self):
        for kind in ("approve", "cancel"):
            with self.subTest(kind):
                world = World(self)
                world.ask()
                world.until_state("awaiting_approval")
                self.as_before(world)
                stuck = self.planted(world)
                stuck.chmod(0o555)
                try:
                    action = world.press(kind, world.request.id, **({"plan_hash": world.request.plan_hash} if kind == "approve" else {}))
                    for _ in range(3):
                        world.tick()
                    self.assertEqual((world.request.state, len(world.store.inbox())), ("awaiting_approval", 1) if kind == "approve" else ("cancelled", 0))
                finally:
                    stuck.chmod(0o700)
                world.tick()
                self.assertEqual((world.outcome(action).code, len(world.store.inbox())), ("taken", 0))
                world.until_state("done" if kind == "approve" else "cancelled")


if __name__ == "__main__":
    unittest.main()
