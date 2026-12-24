"""A unit that stood still goes on with what the default branch got meanwhile: the roles after a person's `resume` see it.

The world of these tests is the one of `test_factory_resident`, over a real repository in a temporary folder.
"""
from __future__ import annotations

import subprocess
import unittest
from unittest import mock

import backend_path  # noqa: F401
from test_factory_resident import UNITS, GitTrees, World
from test_factory_resident_stops import Case

SCREEN = [{**UNITS[0], "kind": "ui"}]
TOLD = "Before anything else, take in what main got since this unit began."


class OpenTrees(GitTrees):
    """The branch moves on by the hand of the test. Every role that commits has something to commit."""

    def commit(self, request_id: str, unit_id: str, branch: str, stage: str) -> None:
        tree = self.path(request_id, unit_id)
        self.write(tree, "work.txt", f"{stage} {len(self.world.host.runs)}\n")

    def write(self, where, name: str, content: str) -> str:
        (where / name).write_text(content, encoding="utf-8")
        self.git(where, "add", ".")
        self.git(where, "commit", "--quiet", "-m", name)
        return self.git(where, "rev-parse", "HEAD")

    def land(self, name: str, content: str = "x") -> str:
        self.git(self.side, "pull", "--quiet", "origin", "main")
        head = self.write(self.side, name, content)
        self.git(self.side, "push", "--quiet", "origin", "HEAD:main")
        return head

    def holds(self, commit: str, head: str = "HEAD", unit_id: str = "u1") -> bool:
        tree = self.path(self.world.request.id, unit_id)
        return subprocess.run(["git", "-C", str(tree), "merge-base", "--is-ancestor", commit, head], env=self.environ, check=False, capture_output=True).returncode == 0

    def log(self, unit_id: str = "u1") -> list[str]:
        return self.git(self.path(self.world.request.id, unit_id), "log", "--format=%H").split()


class ResumeCase(Case):
    def world(self, units=UNITS[:1], **settings) -> World:
        world = World(self, trees=OpenTrees, units=units, **settings)
        world.ask()
        world.until_state("awaiting_approval")
        world.approve()
        return world

    def stopped_in(self, state: str, broken: str, times: int = 3, **settings) -> World:
        """The unit stands still in this state, for this stage broke too often."""
        world = self.world(**settings)
        world.host.scripts[f"u1/{broken}"] = ["it broke"] * times
        world.until_state("needs_attention")
        self.assertEqual(world.request.units[0].resume_to, state)
        return world

    def too_dear(self, world: World) -> World:
        """The request stands still, and no unit of it failed: the ceiling was reached before the checks of the unit began."""
        world.until(lambda: world.runs("implement"))
        with mock.patch.object(world, "cost_of", lambda request, now: mock.Mock(cost=99.0, estimated=0.0)):
            world.until_state("needs_attention")
        self.assertEqual(world.request.units[0].state, "verifying")
        return world

    def resume(self, world: World, wanted) -> list[tuple[str, bool, bool]]:
        """Press it, and see of each run after it: its label, whether its folder holds `wanted` when it starts, and whether it is told to take it in."""
        seen, play = [], world.play

        def look(run_id: str) -> str:
            seen.append((world.host.label(run_id), world.trees.holds(wanted, unit_id=world.host.label(run_id).split("/")[0]), TOLD in world.host.runs[run_id]["task"]))
            return play(run_id)

        world.play = look
        world.press("resume", world.request.id)
        return seen


class NextRoleTests(ResumeCase):
    def test_every_role_that_is_handed_the_folder_sees_the_newest_default_branch(self):
        for state, broken, units, before in (
            ("designing", "design", SCREEN, []), ("implementing", "implement", UNITS[:1], []), ("verifying", "verify", UNITS[:1], []),
            ("verifying", "security", UNITS[:1], []), ("preparing_pr", "prepare_pr", UNITS[:1], []), ("fixing", "fix", UNITS[:1], ["u1/security"]),
        ):
            with self.subTest(broken):
                world = self.world(units)
                for step in before:
                    world.host.scripts[step] = [world.says("REQUEST_CHANGES")]
                world.host.scripts[f"u1/{broken}"] = ["it broke"] * 3
                world.until_state("needs_attention")
                self.assertEqual(world.request.units[0].resume_to, state)
                kept = [] if state in ("designing", "implementing") else world.trees.log()[:1]
                newest = world.trees.land("later.txt")
                seen = self.resume(world, newest)
                world.until(lambda: seen)
                self.assertEqual(seen, [(f"u1/{broken}/4", True, False)])
                self.assertTrue(all(world.trees.holds(one) for one in kept))
                world.until_state("done")
                self.assertTrue(all(there and not told for _label, there, told in seen), seen)

    def test_a_unit_that_went_round_too_often_is_fixed_on_the_newest_default_branch(self):
        """The ways to stop that are no broken run: red checks, reviews, and the ceiling, which stops the request and not the unit."""
        def red(world: World) -> None:
            world.checks = "red"

        def not_ready(world: World) -> None:
            world.host.scripts["u1/review"] = [world.says("NOT-READY")] * 2

        for stop, reason, first in ((red, "ci_red_repeatedly", "u1/fix/"), (not_ready, "review_not_ready_twice", "u1/fix/"), (self.too_dear, "cost_ceiling", "u1/verify/1")):
            with self.subTest(reason):
                world = self.world()
                stop(world)
                world.until_state("needs_attention")
                self.assertEqual(world.request.attention.reason, reason)
                world.checks = "green"
                newest = world.trees.land("later.txt")
                pushed = [head for _branch, head in world.pushes]
                seen = self.resume(world, newest)
                world.until_state("done")
                self.assertTrue(seen[0][0].startswith(first), seen)
                self.assertTrue(all(there and not told for _label, there, told in seen), seen)
                self.assertTrue(all(world.trees.git(world.trees.origin, "merge-base", head, "main") == head for head in pushed))  # nothing was rewritten

    def test_a_run_after_the_resume_that_breaks_is_followed_by_one_that_sees_it_too(self):
        world = self.stopped_in("implementing", "implement")
        world.trees.land("later.txt")
        world.host.scripts["u1/implement"] = [lambda run_id: (world.trees.land("latest.txt"), world.host.fail(run_id, "it broke"))]
        world.press("resume", world.request.id)
        world.until(lambda: len(world.runs("implement")) == 5)
        self.assertTrue(world.trees.holds(world.trees.git(world.trees.origin, "rev-parse", "main")))
        world.until_state("done")

    def test_a_role_at_work_keeps_its_folder(self):
        """Two work side by side. Once the first one after the resume has started, its folder is not changed under it."""
        world = self.too_dear(self.world(max_parallel_runs=2))
        world.host.scripts |= {"u1/verify": ["hang"], "u1/security": ["hang"]}
        newest = world.trees.land("later.txt")
        take_in, taken = world.trees.take_in, []

        def once(*args) -> bool:
            taken.append(args)
            answer = take_in(*args)
            world.trees.land(f"while the first one starts {len(taken)}.txt")
            return answer

        world.trees.take_in = once
        world.press("resume", world.request.id)
        world.until(lambda: world.runs("verify") and world.runs("security"))
        self.assertEqual((len(taken), world.trees.holds(newest)), (1, True))

    def test_an_answer_from_before_the_resume_is_used_and_the_role_after_it_sees_the_newest(self):
        world = self.world(max_parallel_runs=2, stage_retries=0)
        world.host.scripts |= {"u1/verify": ["it broke"], "u1/security": ["hang"]}
        world.until_state("needs_attention")
        run_id = world.runs("security")[0].ref.id
        world.host.complete(run_id, world.play(run_id))
        newest = world.trees.land("later.txt")
        seen = self.resume(world, newest)
        world.until_state("done")
        self.assertEqual([label for label, _there, _told in seen][:2], ["u1/verify/2", "u1/prepare_pr/1"])
        self.assertTrue(all(there for _label, there, _told in seen))


class LeftToARoleTests(ResumeCase):
    def test_a_conflict_stays_for_the_role_that_builds_and_is_said(self):
        world = self.world()
        world.host.scripts |= {"u1/security": [world.says("REQUEST_CHANGES")], "u1/fix": ["it broke"] * 3}
        world.until_state("needs_attention")
        before = world.trees.log()
        newest = world.trees.land("work.txt", "theirs\n")
        world.logged.clear()
        seen = self.resume(world, newest)
        world.until(lambda: seen)
        self.assertEqual(seen, [("u1/fix/4", False, True)])
        self.assertEqual(world.trees.log()[1:], before)  # and what the role made now is on top of it
        self.assertIn("the newest `main` is not in u1 yet: it has conflicts, a submodule, or work its branch does not hold (changes, a stash, another branch). A role takes it in", "\n".join(world.logged))

    def test_a_conflict_that_a_role_cannot_solve_waits_for_the_one_that_takes_the_branch_in(self):
        world = self.stopped_in("verifying", "verify")
        newest = world.trees.land("work.txt", "theirs\n")
        seen = self.resume(world, newest)
        world.until(lambda: world.runs("prepare_pr"))
        self.assertEqual({(there, told) for _label, there, told in seen}, {(False, False)})
        self.assertIn("then merge origin/main", world.host.runs[world.runs("prepare_pr")[0].ref.id]["task"])

    def test_work_that_is_not_committed_stays_for_the_next_try(self):
        def half(run_id: str) -> None:
            (world.trees.path(world.request.id, "u1") / "half.txt").write_text("half done", encoding="utf-8")
            world.host.fail(run_id, "it broke")

        world = self.world()
        world.host.scripts["u1/implement"] = ["it broke", "it broke", half]
        world.until_state("needs_attention")
        newest = world.trees.land("later.txt")
        seen = self.resume(world, newest)
        world.until(lambda: seen)
        self.assertEqual(seen, [("u1/implement/4", False, True)])
        self.assertTrue((world.trees.path(world.request.id, "u1") / "half.txt").exists())


class NothingToTakeInTests(ResumeCase):
    def test_a_default_branch_that_stood_still_makes_no_commit_and_no_push(self):
        world = self.stopped_in("verifying", "verify")
        before = world.trees.log()
        folder = world.trees.path(world.request.id, "u1").stat().st_ino
        seen = self.resume(world, "HEAD")
        world.until(lambda: seen)
        self.assertEqual((world.trees.log(), world.trees.path(world.request.id, "u1").stat().st_ino, world.pushes), (before, folder, []))
        world.until_state("done")
        self.assertEqual(len(world.pushes), 1)

    def test_it_is_not_asked_where_no_unit_stood_still(self):
        """A whole way without a stop, a stop before the plan is approved, and the units that begin after a resume."""
        for name in ("no stop", "the plan", "the unit before"):
            with self.subTest(name):
                world = World(self, trees=OpenTrees, max_not_ready=1)
                if name == "the plan":
                    world.host.scripts["-/plan_check_product"] = [world.says("NOT-READY")]
                world.ask()
                if name == "the plan":
                    world.until_state("needs_attention")
                    world.trees.land("later.txt")
                    world.press("resume", world.request.id)
                if name == "the unit before":
                    world.host.scripts["u1/review"] = ["it broke"] * 3
                world.until_state("awaiting_approval")
                world.approve()
                if name == "the unit before":
                    world.until_state("needs_attention")
                    world.press("resume", world.request.id)
                with mock.patch.object(world.trees, "take_in", side_effect=AssertionError) as asked:
                    world.until_state("done", 120)
                asked.assert_not_called()

    def test_once_a_role_has_built_on_it_the_folder_is_as_every_role_leaves_it(self):
        world = self.stopped_in("implementing", "implement")
        newest = world.trees.land("later.txt")
        seen = self.resume(world, newest)
        world.until(lambda: seen)
        after = world.trees.land("after the resume.txt")
        world.until(lambda: len(seen) == 3)
        self.assertEqual((world.trees.holds(newest), world.trees.holds(after)), (True, False))


if __name__ == "__main__":
    unittest.main()
