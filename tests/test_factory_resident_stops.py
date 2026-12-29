"""What the resident process does when the ground under a request moves: the default branch goes on or is another one, a person
closes the pull request, Kiro Crew does not take a model or takes nothing just now, or `--repo` names another repository.

The world of these tests is the one of `test_factory_resident`.
"""
from __future__ import annotations

import dataclasses
import subprocess
import sys
import tempfile
import unittest
from pathlib import Path
from unittest import mock

import backend_path  # noqa: F401
from test_factory_resident import REPO, T0, UNITS, WHOLE_WAY, Crash, GitTrees, World

from factory import machine, resident, runner
from factory.disk_store import DiskStore
from factory.model import Cost, empty_state
from factory.ports import STATE_MOVING_WRITES, BranchProtection, GitHubError, zero_cost


class Case(unittest.TestCase):
    def building(self, **settings) -> World:
        world = World(self, **settings)
        world.ask()
        world.until_state("awaiting_approval")
        world.approve()
        return world

    def reviewed(self, **settings) -> World:
        """The first unit's pull request is green, and its review came back READY and is not read yet."""
        world = self.building(**settings)
        world.until(lambda: world.runs("review") and world.host.runs[world.runs("review")[0].ref.id]["state"] == "completed")
        return world

    def until_unit(self, world: World, state: str) -> None:
        world.until(lambda: world.request.units and world.request.units[0].state == state)

    def ticks(self, world: World, number: int = 4) -> None:
        for _ in range(number):
            world.tick()

    def moves(self, world: World) -> list[tuple]:
        return [(what, target) for what, target, _detail in world.hub.writes if what in STATE_MOVING_WRITES]

    def comment(self, world: World) -> str:
        (path,) = [path for path in world.hub.comments[42].values() if path.endswith("status-comment.md")]
        return Path(path).read_text(encoding="utf-8")

    def stopped(self, world: World, reason: str, unit_id: str | None = "u1") -> None:
        world.until_state("needs_attention")
        self.assertEqual((world.request.attention.reason, world.request.attention.unit_id), (reason, unit_id))
        world.tick()
        self.assertIn(resident.BEFORE_RESUMING[reason], self.comment(world))
        started, written = len(world.host.runs), self.moves(world)
        self.ticks(world)
        self.assertEqual((len(world.host.runs), self.moves(world)), (started, written))  # nothing goes on before the person says so


class BehindTests(Case):
    """Only a head that holds the newest commit of the default branch goes in. Here the factory cannot take it in by itself (its merge
    would have conflicts), so a role does; `test_factory_resident.CaughtUpTests` has the other case."""

    def reviewed(self, **settings) -> World:
        world = super().reviewed(**settings)
        world.trees.catches_up = False
        return world

    def test_a_head_the_default_branch_left_behind_is_made_checked_and_reviewed_again(self):
        world = self.reviewed()
        old = world.request.units[0].pr.head
        world.hub.behind.add(old)
        world.tick()
        unit = world.request.units[0]
        self.assertEqual((unit.state, unit.merge_failed_count, unit.stage_failures), ("preparing_pr", 0, 0))
        self.assertEqual(self.moves(world), [("create_pr", None)])  # it was not made ready either
        world.until_state("done")
        first = world.request.units[0]
        self.assertNotEqual(first.pr.head, old)
        self.assertEqual([world.host.labels().count(f"u1/{stage}/2") for stage in ("prepare_pr", "review", "implement", "verify")], [1, 1, 0, 0])
        self.assertEqual([event.data["head"] for event in world.request.events if event.kind == "merged"], [unit.pr.head for unit in world.request.units])
        self.assertEqual((world.kinds().count("branch_behind"), world.kinds().count("merge_failed")), (1, 0))
        self.assertEqual(len(world.hub.prs), 2)  # the same pull request went on
        text = (world.kept / "units/u1/pull-request/body.md").read_text(encoding="utf-8")
        self.assertNotIn(runner.DATA_MARK, text)  # that line is for the reviewer, who read the first one

    def test_the_default_branch_moves_at_the_last_moment(self):
        for moment in ("after the draft was made ready", "while the merge looks at the checks"):
            with self.subTest(moment):
                world = self.reviewed()
                world.until(lambda: ("mark_ready", 100) in self.moves(world))
                head = world.request.units[0].pr.head
                if moment.startswith("after"):
                    world.hub.behind.add(head)
                else:
                    checks = world.hub.checks

                    def looked(asked: str):
                        world.hub.behind.add(head)
                        return checks(asked)

                    world.hub.checks = looked
                world.tick()
                self.assertNotIn(("merge", 100), self.moves(world))
                self.assertEqual((world.request.units[0].state, world.kinds()[-1]), ("preparing_pr", "branch_behind"))
                world.until_state("done")

    def test_a_default_branch_that_never_stands_still_ends_as_a_stop(self):
        world = self.reviewed()
        world.hub.up_to_date = lambda head: False
        self.stopped(world, "branch_behind_repeatedly")
        self.assertEqual(world.kinds().count("branch_behind"), machine.MAX_BRANCH_BEHIND)
        self.assertEqual(sum(run.stage == "prepare_pr" for run in world.request.runs), machine.MAX_BRANCH_BEHIND)
        self.assertEqual((world.request.units[0].merge_failed_count, self.moves(world).count(("merge", 100))), (0, 0))
        self.assertIn("does not hold", world.request.attention.detail)
        del world.hub.up_to_date
        world.press("resume", world.request.id)
        world.until_state("done")

    def test_nothing_is_merged_while_github_does_not_say_where_the_branch_is(self):
        for ready in (False, True):
            with self.subTest(ready=ready):
                world = self.reviewed()
                if ready:
                    world.until(lambda: ("mark_ready", 100) in self.moves(world))
                before = self.moves(world)
                world.hub.up_to_date = mock.Mock(side_effect=GitHubError("HTTP 502"))
                self.ticks(world)
                self.assertEqual((self.moves(world), world.request.units[0].state), (before, "merging"))
                self.assertIn("github_unreachable", world.status.warnings)
                del world.hub.up_to_date
                world.until_state("done")
                self.assertNotIn("branch_behind", world.kinds())


SHOP = "price = 3\n"
# The checks of the repository: every file in it has to run.
CHECK = "import pathlib, runpy\nfor path in sorted(pathlib.Path(__file__).parent.glob('*.py')):\n    if path.name != 'check.py':\n        runpy.run_path(str(path))\n"


class ShopTrees(GitTrees):
    """A real repository in which two good changes are a bad one together. The roles do what their task texts say."""

    def __init__(self, world: World):
        super().__init__(world)
        for name, content in (("shop.py", SHOP), ("till.py", "from shop import price\n"), ("check.py", CHECK), (".gitignore", "__pycache__/\n")):
            (self.side / name).write_text(content, encoding="utf-8")
        self.git(self.side, "add", ".")
        self.git(self.side, "commit", "--quiet", "-m", "the shop")
        self.git(self.side, "push", "--quiet", "origin", "HEAD:main")
        self.landed: list[bool] = []  # whether the checks of main passed after each merge

    def passes(self, where: Path) -> bool:
        return subprocess.run([sys.executable, "-B", "check.py"], cwd=where, capture_output=True, env=self.environ, timeout=30).returncode == 0

    def commit(self, request_id: str, unit_id: str, branch: str, stage: str) -> None:
        tree = self.path(request_id, unit_id)
        title = next(request.title for request in self.world.store.load().requests if request.id == request_id)
        word = "cost" if title == "RENAME" or "cost" in (tree / "shop.py").read_text(encoding="utf-8") else "price"
        if title == "RENAME":
            (tree / "shop.py").write_text("cost = 3\n", encoding="utf-8")
            for path in tree.glob("t*.py"):
                path.write_text(path.read_text(encoding="utf-8").replace("price", "cost"), encoding="utf-8")
        else:
            (tree / f"{title.lower()}.py").write_text(f"from shop import {word}\n", encoding="utf-8")
        self.git(tree, "add", ".")
        self.git(tree, "commit", "--quiet", "--allow-empty", "-m", f"{title} {stage}")

    def prepared(self, request_id: str, unit_id: str, branch: str) -> str:
        """What the role that gets the pull request ready does in the worktree: takes the default branch in, and leaves the branch
        at the merge, which the factory pushes."""
        tree = self.path(request_id, unit_id)
        self.git(tree, "fetch", "--quiet", "origin")
        self.git(tree, "merge", "--quiet", "-m", "take main in", "origin/main")
        self.checked(request_id, unit_id)
        return super().prepared(request_id, unit_id, branch)

    def checked(self, request_id: str, unit_id: str) -> None:
        self.world.checks = "green" if self.passes(self.path(request_id, unit_id)) else "red"

    def merged(self, number: int) -> None:
        super().merged(number)
        self.landed.append(self.passes(self.side))

    def holds_main(self, head: str, main: str = "main") -> bool:
        return subprocess.run(["git", "-C", str(self.origin), "merge-base", "--is-ancestor", main, head], env=self.environ).returncode == 0


class TogetherTests(Case):
    """Requests side by side, each good by itself: the default branch passes its checks after every merge."""

    def shop(self, *titles: str, at_once: int = 3) -> World:
        world = World(self, trees=ShopTrees, units=UNITS[:1], max_parallel_runs=at_once)
        world.hub.up_to_date = world.trees.holds_main
        for title in titles:
            world.press("create", title=title, body="B")
        world.until(lambda: len(self.all_of(world)) == len(titles) and {one.state for one in self.all_of(world)} == {"awaiting_approval"})
        for request in self.all_of(world):
            world.press("approve", request.id, plan_hash=request.plan_hash)
        return world

    @staticmethod
    def all_of(world: World) -> tuple:
        return world.store.load().requests

    def test_a_rename_and_a_new_use_of_the_old_name(self):
        for titles in (("RENAME", "TICKET"), ("TICKET", "RENAME"), ("RENAME", "TICKET", "TOTAL")):
            with self.subTest(titles):
                world = self.shop(*titles)
                world.until(lambda: {one.state for one in self.all_of(world)} == {"done"}, 200)
                self.assertEqual(world.trees.landed, [True] * len(titles))
                main = world.trees.git(world.trees.origin, "show", "main:shop.py")
                self.assertEqual(main, "cost = 3")
                kinds = [event.kind for one in self.all_of(world) for event in one.events]
                self.assertTrue({"branch_behind", "caught_up"} & set(kinds))  # they did stand side by side
                self.assertNotIn("merge_failed", kinds)

    def test_a_github_that_names_the_commit_before_the_merge_as_the_newest(self):
        """Its answer about the branch is as old as the tick: the second of two that are ready together waits for the next one."""
        for titles in (("TICKET", "RENAME"), ("RENAME", "TICKET", "TOTAL")):
            with self.subTest(titles):
                world = self.shop(*titles, at_once=8)
                named: dict[float, str] = {}
                world.hub.up_to_date = lambda head: world.trees.holds_main(head, named.setdefault(world.now, world.trees.git(world.trees.origin, "rev-parse", "main")))
                merges, together = [], 0
                while {one.state for one in self.all_of(world)} != {"done"}:
                    before = [one.units[0].state for one in self.all_of(world) if one.units]
                    world.tick()
                    merges.append(len(world.trees.landed) - sum(merges))
                    together += merges[-1] == 1 and before.count("merging") > 1
                    self.assertLess(len(merges), 200)
                self.assertEqual((world.trees.landed, max(merges)), ([True] * len(titles), 1))
                self.assertGreater(together, 0)  # there was a second one that could have gone in
                self.assertNotIn("merge_failed", [event.kind for one in self.all_of(world) for event in one.events])

    def test_a_merge_nobody_answered_for_may_have_gone_in(self):
        world = self.shop("RENAME", "TICKET", at_once=8)
        merge, asked = world.hub.merge, []

        def silent(number: int, head: str, method: str):
            asked.append((world.now, number))
            merge(number, head, method)
            raise GitHubError("gh merged it and GitHub does not show it yet")

        world.until(lambda: sum(unit.state == "merging" for one in self.all_of(world) for unit in one.units) == 2 and not any(pr.draft for pr in world.hub.prs.values()))
        world.hub.merge = silent
        world.tick()
        self.assertEqual(len(asked), 1)
        world.hub.merge = merge
        world.until(lambda: {one.state for one in self.all_of(world)} == {"done"}, 200)
        self.assertEqual((set(world.trees.landed), [what for what, _number in self.moves(world)].count("merge")), ({True}, 2))


class DefaultBranchTests(Case):
    """The branch the roles build on and the one the pull request goes into are the same one, or nothing goes on."""

    def moved(self, world: World, name: str) -> None:
        world.hub.protection = BranchProtection(name, ("check",), True, T0)

    def test_two_names_from_the_start_start_nothing_and_are_both_said(self):
        world = World(self)
        self.moved(world, "trunk")
        world.ask()
        self.ticks(world, 5)
        self.assertEqual((world.host.starts(), self.moves(world), world.request.runs), ([], [], ()))
        self.assertIn("default_branch_mismatch", world.status.warnings)
        self.assertEqual((world.status.github_default_branch, world.store.load().settings.default_branch), ("trunk", "main"))
        said = [line for line in world.logged if "name the default branch `main`, and on GitHub it is `trunk`" in line]
        self.assertEqual(len(said), 1)  # once, not in every tick
        self.assertIn("Nothing is started or merged now: the factory's settings name the default branch `main`, and on GitHub it is `trunk`.", self.comment(world))
        world.press("settings", default_branch="trunk")
        world.until_state("awaiting_approval")
        self.assertNotIn("default_branch_mismatch", world.status.warnings)
        self.assertNotIn("Nothing is started or merged now", self.comment(world))

    def test_a_setting_that_becomes_wrong_stops_what_comes_next(self):
        world = self.building()
        world.until(lambda: world.runs("implement"))
        started = len(world.host.starts())
        world.press("settings", default_branch="no-such-branch")
        self.ticks(world, 5)
        self.assertEqual((len(world.host.starts()), world.request.units[0].state), (started, "verifying"))  # what ran was still taken
        self.assertEqual((world.kinds().count("run_failed"), world.status.github_default_branch), (0, "main"))
        self.assertIn("default_branch_mismatch", world.status.warnings)
        world.press("settings", default_branch="main")
        world.until_state("done")

    def test_no_pull_request_is_opened_into_another_branch(self):
        world = self.building()
        world.until(lambda: world.runs("prepare_pr") and world.host.runs[world.runs("prepare_pr")[0].ref.id]["state"] == "completed")
        self.moved(world, "trunk")
        self.ticks(world)
        self.assertEqual((self.moves(world), world.hub.prs, world.request.units[0].state), ([], {}, "preparing_pr"))
        self.moved(world, "main")
        world.until_state("done")
        self.assertEqual(world.host.labels(), WHOLE_WAY)  # nothing was made twice

    def test_nothing_is_merged_into_another_branch(self):
        for ready in (False, True):
            with self.subTest(ready=ready):
                world = self.reviewed()
                if ready:
                    world.until(lambda: ("mark_ready", 100) in self.moves(world))
                before = self.moves(world)
                self.moved(world, "trunk")
                self.ticks(world)
                self.assertEqual((self.moves(world), world.request.units[0].state, world.request.units[0].merge_failed_count), (before, "merging", 0))
                self.moved(world, "main")
                world.until_state("done")

    def test_the_time_the_names_differed_is_no_failed_merge(self):
        for ready in (False, True):
            for restarted in (False, True):
                with self.subTest(ready=ready, restarted=restarted):
                    world = self.reviewed(stage_timeout_seconds=600)
                    if ready:
                        world.until(lambda: ("mark_ready", 100) in self.moves(world))
                    self.moved(world, "trunk")
                    self.ticks(world, 30)
                    self.moved(world, "main")
                    if restarted:  # and corrected while no process ran
                        world.start()
                    world.until_state("done")
                    self.assertEqual((world.kinds().count("merge_failed"), world.host.labels()), (0, WHOLE_WAY))

    def test_a_merge_that_does_not_go_on_after_the_names_agree_is_still_a_failure(self):
        world = self.reviewed(stage_timeout_seconds=600)
        self.moved(world, "trunk")
        self.ticks(world, 30)
        self.moved(world, "main")
        world.hub.mark_ready = lambda number: None
        self.ticks(world, 9)
        self.assertEqual(world.kinds().count("merge_failed"), 0)
        self.ticks(world, 2)
        self.assertEqual(world.kinds().count("merge_failed"), 1)

    def test_a_pull_request_github_refuses_right_after_the_names_agree_is_asked_for_again(self):
        world = self.building(stage_timeout_seconds=600)
        world.until(lambda: world.runs("prepare_pr") and world.host.runs[world.runs("prepare_pr")[0].ref.id]["state"] == "completed")
        self.moved(world, "trunk")
        self.ticks(world, 30)
        self.moved(world, "main")
        world.hub.broken = ("create_pr",)
        self.ticks(world, 3)
        world.hub.broken = ()
        world.until_state("done")
        self.assertEqual((world.kinds().count("run_failed"), world.host.labels()), (0, WHOLE_WAY))

    def test_a_name_that_changes_between_the_look_and_the_merge(self):
        world = self.reviewed()
        world.until(lambda: ("mark_ready", 100) in self.moves(world))
        with mock.patch.object(world.hub, "default_branch", side_effect=["main", "trunk"]):
            world.tick()
        self.assertNotIn(("merge", 100), self.moves(world))
        world.until_state("done")

    def test_while_github_does_not_name_it_nothing_starts_and_it_is_no_mismatch(self):
        world = World(self)
        world.ask()
        world.hub.default_branch = mock.Mock(side_effect=GitHubError("HTTP 502"))
        self.ticks(world)
        self.assertEqual((world.host.starts(), world.status.github_default_branch), ([], None))
        self.assertIn("github_unreachable", world.status.warnings)
        self.assertNotIn("default_branch_mismatch", world.status.warnings)
        del world.hub.default_branch
        world.until_state("awaiting_approval")
        self.assertEqual(world.status.github_default_branch, "main")

    def test_a_start_nobody_asked_for_yet_waits_too(self):
        """The process died between the record of a run and its start: the next one does not start it on another branch."""
        world = World(self)
        world.ask()
        with mock.patch.object(world.process.launcher, "start", side_effect=Crash), self.assertRaises(Crash):
            world.tick()
        self.assertEqual([run.status for run in world.request.runs], ["starting"])
        self.moved(world, "trunk")
        world.start()
        self.ticks(world)
        self.assertEqual((world.host.starts(), world.request.stage_failures), ([], 0))
        self.moved(world, "main")
        world.until_state("awaiting_approval")


class ClosedTests(Case):
    """A closed pull request is a no. The factory opens another one only after a person pressed `resume`."""

    def test_closed_in_any_state_it_stops_and_a_resume_opens_a_new_one(self):
        def ci_pending(world: World) -> None:
            world.checks = "pending"
            self.until_unit(world, "awaiting_ci")

        def fixing(world: World) -> None:
            world.checks = "red"
            self.until_unit(world, "fixing")

        def preparing(world: World) -> None:
            self.until_unit(world, "merging")
            world.trees.catches_up = False  # the factory's own merge would have conflicts
            world.hub.behind.add(world.request.units[0].pr.head)
            self.until_unit(world, "preparing_pr")

        for state, walk in (
            ("awaiting_ci", ci_pending), ("reviewing", lambda world: self.until_unit(world, "reviewing")), ("merging", lambda world: self.until_unit(world, "merging")),
            ("fixing", fixing), ("preparing_pr", preparing),
        ):
            with self.subTest(state):
                world = self.building()
                walk(world)
                self.assertEqual(world.request.units[0].state, state)
                world.hub.close(100)
                self.stopped(world, "pr_closed_by_person")
                self.assertIn("pull request 100 was closed", world.request.attention.detail)
                self.assertEqual((list(world.hub.prs), world.request.units[0].merge_failed_count), ([100], 0))
                world.checks = "green"
                world.press("resume", world.request.id)
                world.until_state("done")
                self.assertEqual([unit.pr.number for unit in world.request.units], [101, 102])
                self.assertTrue(world.hub.prs[100].closed)
                self.assertNotIn(100, [target for what, target, _detail in world.hub.writes if what == "merge"])

    def test_one_that_is_closed_in_the_tick_that_would_merge_it(self):
        world = self.reviewed()
        world.until(lambda: ("mark_ready", 100) in self.moves(world))
        checks = world.hub.pr
        seen = []

        def closing(number: int):
            seen.append(number)
            if len(seen) == 2:  # the look of `_see_closed` found it open
                world.hub.close(number)
            return checks(number)

        world.hub.pr = closing
        world.tick()
        del world.hub.pr
        self.assertEqual((world.request.state, world.request.attention.reason), ("needs_attention", "pr_closed_by_person"))
        self.assertNotIn(("merge", 100), self.moves(world))

    def test_one_that_is_closed_in_the_tick_that_would_make_it_ready(self):
        """The review is read and the draft would be made ready: between the one read of the pull request at the start of the tick
        and that step, a person closes it. The step reads the pull request anew before it writes, and stops there."""
        world = self.reviewed()
        advance = world.process._advance

        def closing(request):
            if not world.hub.prs[100].closed:
                world.hub.close(100)  # after the look of `_see_closed` found it open
            return advance(request)

        world.process._advance = closing
        world.tick()
        del world.process._advance
        self.assertEqual((world.request.state, world.request.attention.reason), ("needs_attention", "pr_closed_by_person"))
        self.assertEqual([move for move in self.moves(world) if move in (("mark_ready", 100), ("merge", 100))], [])
        self.assertNotIn("github_unreachable", world.status.warnings)

    def test_the_new_one_closed_too_stops_again(self):
        world = self.building()
        self.until_unit(world, "reviewing")
        for number in (100, 101):
            world.hub.close(number)
            self.stopped(world, "pr_closed_by_person")
            self.assertIn(f"pull request {number} was closed", world.request.attention.detail)
            self.assertEqual(max(world.hub.prs), number)
            world.press("resume", world.request.id)
            world.until(lambda: number + 1 in world.hub.prs)
        world.until_state("done")

    def test_one_that_was_opened_again_goes_on_and_closing_it_again_is_a_new_no(self):
        world = self.building()
        self.until_unit(world, "reviewing")
        world.hub.close(100)
        self.stopped(world, "pr_closed_by_person")
        world.hub.prs[100] = dataclasses.replace(world.hub.prs[100], closed=False)
        world.press("resume", world.request.id)
        self.until_unit(world, "reviewing")
        self.assertEqual(list(world.hub.prs), [100])
        world.hub.close(100)
        self.stopped(world, "pr_closed_by_person")
        self.assertEqual((list(world.hub.prs), world.kinds().count("pr_closed_by_person")), ([100], 2))

    def test_one_that_was_closed_before_the_factory_wrote_it_down(self):
        world = self.building()
        world.until(lambda: world.runs("prepare_pr"))
        world.hub.create_pr(world.request.units[0].branch, "t", "b", True)  # by the process that died then
        world.hub.close(100)
        self.stopped(world, "pr_closed_by_person")
        self.assertEqual(list(world.hub.prs), [100])
        world.press("resume", world.request.id)
        world.until_state("done")
        self.assertEqual([unit.pr.number for unit in world.request.units], [101, 102])

    def test_one_that_was_closed_while_the_request_was_stopped_for_something_else(self):
        world = self.building(cost_ceiling_usd=1)
        world.checks = "red"
        world.until(lambda: world.runs("prepare_pr"))
        world.cost_of = lambda request, now: dataclasses.replace(zero_cost(request, now), cost=2.0)
        world.until_state("needs_attention")
        self.assertEqual((world.request.attention.reason, world.request.units[0].state), ("cost_ceiling", "fixing"))
        world.hub.close(100)
        self.ticks(world)
        self.assertEqual(world.request.attention.reason, "cost_ceiling")  # one stop at a time
        world.cost_of = zero_cost
        world.press("resume", world.request.id)
        world.until(lambda: world.request.attention is not None and world.request.attention.reason == "pr_closed_by_person")
        self.assertEqual(list(world.hub.prs), [100])


class ClosingWordsTests(Case):
    def test_neither_the_title_nor_the_text_closes_an_issue(self):
        for title, wanted in (
            ("Fixes #42: add the thing", "Refs #42: add the thing"), ("closes: #42", "Refs: #42"), ("Resolve example-org/example-app#42 at last", "Refs example-org/example-app#42 at last"),
            ("Add the thing (fix #42)", "Add the thing (Refs #42)"), ("Closed GH-42", "Refs GH-42"), ("Fix the 42nd row", "Fix the 42nd row"), ("Close the dialog", "Close the dialog"),
            ("修正Fixes #42", "修正Refs #42"), ("これは fixes #42 の直し", "これは Refs #42 の直し"),  # a Japanese letter touching the word is no word edge
        ):
            with self.subTest(title):
                world = self.building()

                def named(run_id: str, world=world, title=title) -> None:
                    answer = world.play(run_id)
                    (world.home / "units/u1/pr-title.txt").write_text(title + "\n", encoding="utf-8")
                    world.host.complete(run_id, answer)

                world.host.scripts["u1/prepare_pr"] = [named]
                world.until(lambda: world.hub.prs)
                self.assertEqual((world.kept / "units/u1/pull-request/title.txt").read_text(encoding="utf-8"), wanted + "\n")
                self.assertIn("Refs #42", (world.kept / "units/u1/pull-request/body.md").read_text(encoding="utf-8"))


class ModelTests(Case):
    """A model Kiro Crew does not take is refused every time: a person is told at once which name it is and what to do."""

    REFUSED = (  # as Kiro Crew 0.16.1 writes it: the exception's type comes first
        "RuntimeError: model_unavailable: model 'x' is not served to this account on this backend, so the run stopped before its prompt "
        "instead of running on the backend default. Spawn again with a model from the backend's list, or without model."
    )

    def test_a_refused_name_stops_at_once_and_another_name_goes_on(self):
        for step, unit_id, role, state in (("-/intake", None, "ahk-product", "intake"), ("u1/implement", "u1", "ahk-developer", "implementing")):
            with self.subTest(step):
                world = World(self)
                world.host.scripts[step] = [self.REFUSED]
                world.ask()
                if unit_id:
                    world.until_state("awaiting_approval")
                    world.approve()
                self.stopped(world, "model_unavailable", unit_id)
                (run,) = [run for run in world.request.runs if run.role == role]
                self.assertIn(f"`{run.model}` that {role} was to run with", world.request.attention.detail)
                self.assertIn("role_models", resident.BEFORE_RESUMING["model_unavailable"])
                self.assertEqual((run.status, world.kinds().count("run_failed"), world.request.stage_failures), ("failed", 0, 0))
                world.press("settings", role_models={role: "claude-sonnet-5-6"})
                world.press("resume", world.request.id)
                world.until_state("done" if unit_id else "awaiting_approval")
                self.assertEqual([run.model for run in world.request.runs if run.role == role][1], "claude-sonnet-5-6")

    def test_a_long_name_goes_the_whole_way_and_its_account_not_to_github(self):
        account = "1234" * 3
        names = {"ahk-developer": f"arn:aws:bedrock:us-east-1:{account}:application-inference-profile/{'x' * 150}", "ahk-quality": "provider/org/model:tag", "ahk-design": "claude-opus-5.5[1m]"}
        world = self.building(role_models=names)
        world.host.scripts["u1/implement"] = [self.REFUSED]
        self.stopped(world, "model_unavailable")
        said = self.comment(world)
        world.press("resume", world.request.id)
        world.until_state("done")
        for role, name in names.items():
            self.assertEqual({run["model"] for run in world.host.runs.values() if run["role"] == role}, {name})
        report = (world.kept / "final-report.md").read_text(encoding="utf-8")
        for text in (said, self.comment(world), report):
            self.assertNotIn(account, text)
        self.assertIn("application-inference-profile/xxx", said)
        for name in ("provider/org/model:tag", "claude-opus-5.5[1m]"):
            self.assertIn(f"| {name} |", report)

    def test_two_that_are_refused_side_by_side_are_one_stop(self):
        world = World(self, max_parallel_runs=2)
        world.host.scripts.update({"-/plan_check_product": [self.REFUSED], "-/plan_check_architecture": [self.REFUSED]})
        world.ask()
        self.stopped(world, "model_unavailable", None)
        self.assertEqual(world.kinds().count("model_unavailable"), 1)
        self.assertEqual([run.status for run in world.request.runs if run.stage.startswith("plan_check")], ["failed", "failed"])
        world.press("resume", world.request.id)
        world.until_state("awaiting_approval")

    def test_the_spent_allowance_of_a_model_is_still_a_failure_that_is_tried_again(self):
        world = World(self)
        world.host.scripts["-/intake"] = ["You've hit your session limit"]
        world.ask()
        world.until_state("awaiting_approval")
        self.assertEqual((world.kinds().count("run_failed"), world.kinds().count("model_unavailable")), (1, 0))


class BusyTests(Case):
    """Kiro Crew takes nothing just now: no failure, no attempt, and the next tick asks again."""

    MEMORY = "never started: waiting for memory (not enough memory freed up in time); retry once memory frees up"
    STORE = "spawn refused: task store unavailable (database is locked)"
    SAID = ("capacity reached (4 subagents running)", "subagents not available", "spawn refused: gateway admission is closed", "The durable work queue is unavailable.", MEMORY, STORE)

    def test_a_start_that_is_not_taken_just_now_is_asked_for_again(self):
        for said in self.SAID:
            with self.subTest(said):
                world = World(self)
                world.ask()
                world.host.unanswered = (1, "", f"Error: {said}\n")
                self.ticks(world, 10)  # more often than any limit
                self.assertEqual((world.request.state, world.request.stage_failures, world.request.runs), ("intake", 0, ()))
                self.assertIn("kiro_crew_busy", world.status.warnings)
                self.assertEqual(len(world.host.starts()), 10)
                world.host.unanswered = None
                world.until_state("awaiting_approval")
                self.assertEqual(world.host.labels(), WHOLE_WAY[:5])  # the first attempt of each
                self.assertNotIn("kiro_crew_busy", world.status.warnings)

    def test_one_no_is_enough_for_a_tick(self):
        world = World(self, max_parallel_runs=3)
        for title in ("ONE", "TWO", "THREE"):
            world.press("create", title=title, body="B")
        world.host.unanswered = (1, "", "Error: capacity reached (4 subagents running)\n")
        world.tick()
        self.assertEqual(len(world.host.starts()), 1)

    def test_a_unit_waits_in_the_same_way(self):
        world = self.building()
        world.until(lambda: world.runs("implement"))
        world.host.unanswered = (1, "", "Error: subagents not available\n")
        self.ticks(world, 8)
        self.assertEqual((world.request.units[0].state, world.request.units[0].stage_failures), ("verifying", 0))
        world.host.unanswered = None
        world.until_state("done")
        self.assertEqual(world.host.labels(), WHOLE_WAY)

    def test_a_start_that_was_taken_and_never_began_is_no_failure(self):
        for said in ("spawn rejected: the gateway closed admission before the run began", self.MEMORY, self.STORE):
            for where in ("-/intake", "u1/verify"):
                with self.subTest(said, where=where):
                    world = World(self)
                    world.host.scripts[where] = [said] * 5
                    world.ask()
                    warned = []
                    for _ in range(80):
                        if world.store.load().requests and world.request.state == "awaiting_approval":
                            world.approve()
                        world.tick()
                        warned.append("kiro_crew_busy" in world.status.warnings)
                        if world.request.state == "done":
                            break
                    self.assertEqual((world.request.state, len(world.uncounted()), world.kinds().count("run_failed"), world.kinds().count("run_blocked_on_approval")), ("done", 5, 5, 0))
                    self.assertEqual([run.status for run in world.runs(where.partition("/")[2]) if run.unit_id in (None, "u1")], ["failed"] * 5 + ["finished"])
                    self.assertEqual(sum(warned), 5)

    def test_a_run_that_worked_and_quotes_a_refusal_when_it_fails_is_a_failure(self):
        for said in (*self.SAID, "spawn rejected: the gateway closed admission", "spawn rejected", "model_unavailable: model 'opus' is not served"):
            with self.subTest(said):
                world = World(self)
                world.host.scripts["-/intake"] = [f"Agent error: {said}"] * 30
                world.ask()
                self.stopped(world, "run_failed_repeatedly", None)
                self.assertEqual((len(world.runs("intake")), world.kinds().count("run_failed")), (3, 3))

    def test_a_start_that_waits_for_memory_is_ended_by_kiro_crew_and_not_by_the_factory(self):
        world = World(self)
        world.host.queues = True
        world.ask()
        world.tick()
        first, asked = world.host.last(), world.now - 60
        while world.now < asked + 1800:  # as long as Kiro Crew waits, unless it is set otherwise
            world.tick()
            self.assertIn("kiro_crew_busy", world.status.warnings)
        world.tick()  # a tick can come between the end of that time and the moment Kiro Crew looks
        self.assertEqual((world.request.runs[0].status, len(world.host.runs)), ("starting", 1))
        world.host.fail(first, self.MEMORY)
        world.host.queues = False
        world.until_state("awaiting_approval")
        self.assertEqual((world.uncounted(), world.kinds().count("run_failed"), world.kinds().count("run_timed_out")), (["-:intake:1"], 1, 0))

    def test_a_start_a_person_allowed_that_then_waits_for_a_place_does_not_wait_for_the_person(self):
        world = World(self)
        world.host.asks_to_start = True
        world.ask()
        world.tick()

        def saves() -> int:
            before = world.points.count("before a save")
            world.tick()
            return world.points.count("before a save") - before

        saves()
        usual = saves()  # of a tick in which nothing changes
        self.assertEqual((world.request.runs[0].status, world.request.runs[0].note), ("starting", resident.WAITS))
        self.assertIn("runs_waiting_for_start_approval", world.status.warnings)
        self.assertIn("may not start until", self.comment(world))
        world.host.runs[world.host.last()]["state"] = "queued"
        written = len(world.hub.writes)
        # Two saves more in the first tick, and none after it. One is the run, which waits for a place now and not for a person. The
        # other is the time of one write to GitHub, saved before it is sent: the line on the wait goes off the status comment.
        self.assertEqual([saves() for _ in range(4)], [usual + 2, usual, usual, usual])
        self.assertEqual([what for what, _target, _detail in world.hub.writes[written:]], ["upsert_status_comment"])
        self.assertNotIn("may not start until", self.comment(world))
        self.assertEqual((world.request.runs[0].status, world.request.runs[0].note), ("starting", ""))
        self.assertNotIn("runs_waiting_for_start_approval", world.status.warnings)
        world.host.runs[world.host.last()]["state"] = "running"
        world.tick(work=False)
        self.assertEqual(world.request.runs[0].status, "running")
        self.assertIs(world.status.unattended_possible, False)  # it did not start without a person

    def let_start_after(self, minutes: int) -> World:
        """A person lets the first run start after so long, and Kiro Crew has no free place for it."""
        world = World(self)
        world.host.asks_to_start = True
        world.ask()
        self.ticks(world, minutes)
        self.assertEqual((world.request.runs[0].status, world.request.runs[0].note), ("starting", resident.WAITS))
        world.host.asks_to_start = False
        world.host.runs[world.host.last()]["state"] = "queued"
        return world

    def given_up_after(self, world: World, since: float, seconds: float) -> None:
        """The first run is still waited for a second before that time, and given up at it."""
        world.now = since + seconds - 1
        world.tick(work=False, seconds=1)
        self.assertNotIn("run_timed_out", world.kinds())
        self.assertIn(world.request.runs[0].status, ("starting", "running"))
        world.tick(work=False)
        self.assertEqual((world.request.runs[0].status, world.kinds().count("run_timed_out")), ("timed_out", 1))

    def test_the_time_a_person_took_is_not_in_the_wait_for_a_free_place(self):
        for restarted in ("never", "before the wait for a place is seen", "after it"):
            with self.subTest(restarted=restarted):
                world = self.let_start_after(40)
                if restarted.startswith("before"):
                    world.start()
                seen = world.now
                world.tick()
                if restarted.startswith("after"):
                    world.start()
                self.assertEqual(world.request.runs[0].status, "starting")
                self.given_up_after(world, seen, 1800 + resident.START_GRACE)
                self.assertIn("free place", world.request.runs[0].note)

    def test_a_start_that_waited_for_a_place_from_the_first_is_timed_from_when_it_was_asked_for(self):
        for restarted in (False, True):
            with self.subTest(restarted=restarted):
                world = World(self)
                world.host.queues = True
                world.ask()
                world.tick()
                asked = world.request.runs[0].started_at
                self.ticks(world, 10)
                if restarted:
                    world.start()
                self.given_up_after(world, asked, 1800 + resident.START_GRACE)

    def test_the_clock_of_a_stage_starts_when_it_runs_also_after_both_waits(self):
        world = self.let_start_after(40)
        self.ticks(world, 20)
        world.host.runs[world.host.last()]["state"] = "running"
        seen = world.now
        world.tick(work=False)
        self.assertEqual((world.request.runs[0].status, world.request.runs[0].started_at), ("running", seen))
        self.given_up_after(world, seen, 1800)

    def test_a_run_for_an_older_text_does_not_count_for_the_new_one_after_it_waited_for_a_place(self):
        world = self.let_start_after(5)
        asked = world.request.runs[0].started_at
        world.hub.edit_issue(42, "TITLE", "ANOTHER BODY")
        self.ticks(world, 3)
        self.assertEqual((world.request.runs[0].status, world.request.runs[0].started_at), ("starting", asked))
        world.host.runs[world.host.last()]["state"] = "running"
        self.ticks(world, 2)
        self.assertEqual((world.request.runs[0].status, world.request.runs[0].started_at), ("finished", asked))
        self.assertIn("not used", world.request.runs[0].note)
        world.until_state("awaiting_approval")
        self.assertEqual([run.attempt for run in world.runs("intake")], [1, 2])

    def test_a_start_that_is_never_ended_is_given_up(self):
        world = World(self)
        world.host.queues = True
        world.ask()
        self.ticks(world, 33)
        self.assertEqual(world.request.runs[0].status, "timed_out")
        self.assertIn("free place", world.request.runs[0].note)

    def test_every_other_refusal_stops_the_request_after_a_while(self):
        world = World(self)
        world.ask()
        world.host.unanswered = (1, "", "Error: unknown agent 'ahk-product'\n")
        self.stopped(world, "run_failed_repeatedly", None)
        self.assertEqual(world.uncounted(), [f"-:intake:{attempt}" for attempt in range(1, 7)])
        self.assertNotIn("kiro_crew_busy", world.status.warnings)


class OtherRepoTests(Case):
    """`--repo` names another repository: how far the labels of the first were read says nothing about it."""

    OTHER = "example-org/another-app"

    def build(self, state, repo: str):
        holder = tempfile.TemporaryDirectory()
        self.addCleanup(holder.cleanup)
        root = Path(holder.name).resolve() / "factory"
        store = DiskStore(root)
        store.save(dataclasses.replace(state, revision=1))
        with mock.patch("factory.github.run_gh", lambda args, stdin, env, folder: (0, b"[[]]", b"")):
            resident.build(root, repo, lambda line: None)
        return store.load()

    def test_the_marks_of_the_labels_go_and_the_rest_of_the_record_stays(self):
        cursor = {"trigger_since": T0 + 500, "trigger_seen": {"9001": T0 + 500}, "writes": [T0 + 1], "status_comments": {"x": 1}}
        state = dataclasses.replace(empty_state(), revision=1, cursor=cursor)
        state = dataclasses.replace(state, settings=dataclasses.replace(state.settings, repo=REPO, cost_ceiling_usd=33))
        same = self.build(state, REPO)
        self.assertEqual((same.cursor, same.revision), (cursor, 1))
        other = self.build(state, self.OTHER)
        self.assertEqual(other.cursor, {"writes": [T0 + 1], "status_comments": {"x": 1}})
        self.assertEqual((other.settings.repo, other.settings.cost_ceiling_usd), (self.OTHER, 33))

    def test_a_label_that_was_there_long_before_starts_a_request(self):
        world = World(self)
        world.ask()
        world.until_state("awaiting_approval")
        world.press("cancel", world.request.id)
        world.tick()
        self.assertGreaterEqual(world.store.load().cursor["trigger_since"], T0 - 1)
        first = world.request
        world.hub.unlabel(42, "factory")
        world.hub.add_issue(7, "OLD ISSUE", "B")
        world.hub.label(7, "factory", "maintainer", at=T0 - 90000)  # as in a repository whose label is older than this factory
        self.ticks(world)
        self.assertEqual(len(world.store.load().requests), 1)
        world.store.save(self.moved(world.store.load()))
        world.start()
        world.tick()
        self.assertEqual([request.source.issue_number for request in world.store.load().requests], [42, 7])
        self.assertEqual(world.store.load().requests[0], first)

    def moved(self, state):
        """What `build` makes of the state for another repository, with the name of this one, which the fake GitHub has."""
        built = self.build(state, self.OTHER)
        return dataclasses.replace(built, revision=state.revision + 1, settings=dataclasses.replace(built.settings, repo=REPO))

    def test_back_on_the_first_repository_an_old_label_makes_no_second_request(self):
        world = World(self)
        world.ask()
        world.until_state("awaiting_approval")
        world.press("cancel", world.request.id)
        world.tick()
        self.assertIn("factory", world.hub.issue_labels[42])  # its label is still there
        world.store.save(self.moved(world.store.load()))
        world.start()
        self.ticks(world)
        self.assertEqual(len(world.store.load().requests), 1)
        self.assertEqual(sum("it made a request before" in line for line in world.logged), 1)
        world.hub.unlabel(42, "factory")
        world.hub.label(42, "factory", "maintainer", at=world.now)
        world.tick()
        self.assertEqual(len(world.store.load().requests), 2)  # a new label is a new request


if __name__ == "__main__":
    unittest.main()


class StopsAndResumesTests(Case):
    """The factory ends what it gave up on where it can, asks again for a start nobody allowed, and goes on by itself when the cost
    ceiling is raised. The roles are started with the command here, which has no stop; `test_factory_starts` has the other way."""

    def cost_by_runs(self, world: World) -> None:
        world.cost_of = lambda request, now: Cost(1.0 * len(request.runs), 0.5, 0.0, 1, 0, 1, 0)

    def test_a_run_that_timed_out_cannot_be_stopped_from_the_command_and_the_status_says_so(self):
        world = World(self, stage_timeout_seconds=600)
        world.ask()
        world.host.scripts["-/intake"] = ["hang"] * 30
        world.until(lambda: world.runs("intake") and world.runs("intake")[0].status == "timed_out")
        hung = world.runs("intake")[0]
        self.assertIn("the factory cannot end it the way the roles are started", hung.note)
        for _ in range(3):
            world.tick()
            self.assertLessEqual({"timed_out_run_still_alive", "timed_out_run_cannot_be_stopped"}, set(world.status.warnings))
            self.assertEqual(len(world.runs("intake")), 1)  # nothing starts beside it
        self.assertEqual(world.host.stopped, [])
        world.host.scripts["-/intake"] = []
        world.host.complete(hung.ref.id, "late")
        world.tick()
        self.assertNotIn("timed_out_run_cannot_be_stopped", world.status.warnings)
        world.until_state("awaiting_approval")
        self.assertEqual([run.status for run in world.runs("intake")], ["timed_out", "finished"])

    def test_a_start_that_waits_for_a_person_longer_than_allowed_waits_on_from_the_command_and_the_log_says_so_once(self):
        world = World(self, start_approval_wait_seconds=300)
        world.host.asks_to_start = True
        world.ask()
        self.ticks(world, 9)
        (run,) = world.request.runs
        self.assertEqual((run.status, run.note), ("starting", resident.WAITS))
        self.assertIn("runs_waiting_for_start_approval", world.status.warnings)
        self.assertEqual(len([line for line in world.logged if "has waited more than 300 seconds" in line]), 1)
        self.assertEqual((world.host.stopped, world.kinds().count("run_blocked_on_approval")), ([], 0))
        world.host.start_waiting()
        world.host.asks_to_start = False
        world.until_state("awaiting_approval")
        self.assertEqual([run.attempt for run in world.runs("intake")], [1])

    def test_a_start_that_is_refused_is_asked_for_again_and_the_request_stops_at_the_limit(self):
        world = World(self)
        world.host.asks_to_start = True
        world.ask()
        for attempt in range(1, 5):
            world.until(lambda: len(world.runs("intake")) == attempt and world.runs("intake")[-1].ref is not None, 5)
            world.host.fail(world.runs("intake")[-1].ref.id, "spawn rejected")
            world.tick()
            self.assertEqual(world.runs("intake")[attempt - 1].status, "blocked_on_approval")
            if attempt <= 3:
                self.assertEqual((world.request.state, world.request.stage_failures, world.kinds().count("run_blocked_on_approval")), ("intake", 0, attempt))
        self.assertEqual((world.request.state, world.request.attention.reason), ("needs_attention", "awaiting_tool_approval"))
        self.assertEqual([run.attempt for run in world.runs("intake")], [1, 2, 3, 4])
        self.assertIn("asked again as often as `start_retries`", self.comment(world))
        self.assertNotIn("run_failed", world.kinds())
        self.ticks(world, 3)  # the cost is under the ceiling, which is no reason to go on from this stop: only a person resumes it
        self.assertEqual((world.request.state, world.kinds().count("resumed"), "request_step_failed" in world.status.warnings), ("needs_attention", 0, False))
        world.host.asks_to_start = False
        world.press("resume", world.request.id)
        world.until_state("awaiting_approval")
        self.assertEqual([run.attempt for run in world.runs("intake")], [1, 2, 3, 4, 5])

    def test_a_refused_start_of_a_unit_is_asked_for_again_too(self):
        world = self.building(start_retries=1)
        world.until(lambda: world.runs("implement") and world.runs("implement")[-1].ref is not None, 5)
        world.host.fail(world.runs("implement")[-1].ref.id, "spawn rejected")
        world.tick()
        self.assertEqual((world.request.state, world.request.units[0].state, world.request.units[0].stage_failures), ("building", "implementing", 0))
        self.assertEqual([run.status for run in world.runs("implement")], ["blocked_on_approval", "starting"])
        world.host.fail(world.runs("implement")[-1].ref.id, "spawn rejected")
        world.tick()
        self.assertEqual((world.request.state, world.request.attention.reason, world.request.attention.unit_id), ("needs_attention", "awaiting_tool_approval", "u1"))
        world.press("resume", world.request.id)
        world.until_state("done")
        self.assertEqual([run.attempt for run in world.runs("implement") if run.unit_id == "u1"], [1, 2, 3])

    def test_at_the_cost_ceiling_the_roles_at_work_finish_and_a_raised_ceiling_goes_on_without_a_resume(self):
        world = self.building(cost_ceiling_usd=7.0, max_parallel_runs=2)
        self.cost_by_runs(world)
        world.until_state("needs_attention")
        self.assertEqual((world.request.attention.reason, world.request.attention.detail), ("cost_ceiling", "7.50 of 7.00 US dollars are spent"))
        self.assertEqual(world.request.events[-1].data["ceiling"], 7.0)
        (verify,) = world.runs("verify")  # started in the tick the ceiling was reached, with `security` the one start too many
        self.assertEqual((world.host.runs[verify.ref.id]["state"], world.host.stopped), ("completed", []))  # it went on and ended, unasked
        self.assertEqual(world.runs("security"), [])  # the role that was not started yet stays unstarted
        self.ticks(world)
        self.assertEqual(world.request.state, "needs_attention")
        self.assertNotIn(world.runs("verify")[0].status, ("failed", "timed_out", "lost"))  # its answer is kept for the resume
        self.assertIn(resident.BEFORE_RESUMING["cost_ceiling"], self.comment(world))
        world.press("settings", cost_ceiling_usd=100.0)
        world.tick()
        self.assertEqual(world.request.state, "building")
        resumed = [event for event in world.request.events if event.kind == "resumed"]
        self.assertEqual([(event.who, event.data["detail"]) for event in resumed], [("factory", "the cost ceiling was raised to 100.00 US dollars, above the 7.50 spent")])
        world.until_state("done")
        self.assertEqual([(run.stage, run.attempt) for run in world.runs("verify") + world.runs("security") if run.unit_id == "u1"], [("verify", 1), ("security", 1)])
        self.assertEqual([outcome.code for outcome in world.store.outcomes()], ["taken"])  # the settings; nobody pressed resume

    def test_a_ceiling_that_is_not_above_the_old_one_or_what_is_spent_keeps_the_request_stopped(self):
        world = self.building(cost_ceiling_usd=5.0)
        self.cost_by_runs(world)
        self.stopped(world, "cost_ceiling", None)
        world.cost_of = lambda request, now: Cost(1.0, 0.0, 0.0, 1, 0, 1, 0)  # less is counted now, under the same ceiling
        self.ticks(world, 3)
        self.assertEqual(world.request.state, "needs_attention")
        self.cost_by_runs(world)
        world.press("settings", cost_ceiling_usd=4.0)  # lower
        self.ticks(world, 2)
        world.press("settings", cost_ceiling_usd=5.5)  # higher, and not above the 5.50 spent
        self.ticks(world, 2)
        self.assertEqual((world.request.state, world.kinds().count("resumed")), ("needs_attention", 0))
        world.press("settings", cost_ceiling_usd=6.0)  # above both: it goes on, and stops again at the new ceiling
        world.until(lambda: world.kinds().count("cost_ceiling_reached") == 2)
        self.assertEqual((world.request.state, world.kinds().count("resumed"), world.request.events[-1].data["ceiling"]), ("needs_attention", 1, 6.0))
        world.press("settings", cost_ceiling_usd=100.0)
        world.until_state("done")

    def test_a_record_from_before_the_ceiling_was_written_down_goes_on_by_the_amount_alone(self):
        world = self.building(cost_ceiling_usd=5.0)
        self.cost_by_runs(world)
        self.stopped(world, "cost_ceiling", None)
        state = world.store.load()
        request = state.requests[-1]
        events = tuple(dataclasses.replace(one, data={"detail": one.data["detail"]}) if one.kind == "cost_ceiling_reached" else one for one in request.events)
        world.store.save(dataclasses.replace(state, revision=state.revision + 1, requests=(dataclasses.replace(request, events=events),)))
        self.ticks(world, 2)
        self.assertEqual(world.request.state, "needs_attention")
        world.press("settings", cost_ceiling_usd=100.0)
        world.until_state("done")
        self.assertEqual([event.who for event in world.request.events if event.kind == "resumed"], ["factory"])
