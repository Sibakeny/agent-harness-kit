"""The factory's clone and worktrees, on small repositories in a temporary folder. No network."""
from __future__ import annotations

import base64
import contextlib
import functools
import hashlib
import http.server
import os
import shutil
import signal
import subprocess
import tempfile
import threading
import time
import unittest
from pathlib import Path
from unittest import mock

import backend_path  # noqa: F401

from factory import worktree
from factory.worktree import NoSuchBranch, Worktrees, WorktreeError, drop, git_problem, in_place

REPO = "example-org/example-app"
REQUEST = "req-0123456789ab"
BRANCH = f"factory/{REQUEST}-u1-store"


class WorktreeCase(unittest.TestCase):
    def setUp(self):
        holder = tempfile.TemporaryDirectory()
        self.addCleanup(holder.cleanup)
        self.folder = Path(holder.name).resolve()
        self.environ = {"PATH": os.environ["PATH"], "HOME": str(self.folder), "GIT_CONFIG_NOSYSTEM": "1"}
        # Not GIT_AUTHOR_NAME and the like: the class drops every GIT_ variable, and its own steps need no author.
        (self.folder / ".gitconfig").write_text("[user]\n\tname = t\n\temail = t@example.invalid\n", encoding="utf-8")
        self.origin, self.side = self.folder / "origin.git", self.folder / "side"
        self.git(self.folder, "init", "--quiet", "--bare", "-b", "main", str(self.origin))
        self.git(self.folder, "clone", "--quiet", str(self.origin), str(self.side))
        self.land("README")
        self.root = self.folder / "factory"
        self.trees = Worktrees(self.root, REPO, remote=str(self.origin), environ=self.environ)

    def git(self, where: Path, *args: str) -> str:
        return subprocess.run(["git", "-C", str(where), *args], env=self.environ, capture_output=True, text=True, check=True).stdout.strip()

    def commit(self, where: Path, name: str) -> str:
        (where / name).write_text(name, encoding="utf-8")
        self.git(where, "add", name)
        self.git(where, "commit", "--quiet", "-m", name)
        return self.git(where, "rev-parse", "HEAD")

    def land(self, name: str) -> str:
        """A commit on the origin's main."""
        head = self.commit(self.side, name)
        self.git(self.side, "push", "--quiet", "origin", "HEAD:main")
        return head


class WorktreeTests(WorktreeCase):
    def test_a_unit_starts_from_the_newest_default_branch_on_its_own_branch(self):
        self.trees.fresh(REQUEST, "u1", BRANCH)
        newest = self.land("later.txt")
        second = self.trees.fresh(REQUEST, "u2", f"factory/{REQUEST}-u2-page")
        self.assertEqual(second, self.root / "worktrees" / REQUEST / "u2")
        self.assertEqual(self.git(second, "rev-parse", "HEAD"), newest)
        self.assertEqual(self.git(second, "symbolic-ref", "--short", "HEAD"), f"factory/{REQUEST}-u2-page")
        self.assertEqual(self.trees.left(), [(REQUEST, "u1"), (REQUEST, "u2")])

    def test_a_plain_push_from_a_worktree_has_nowhere_to_go(self):
        path = self.trees.fresh(REQUEST, "u1", BRANCH)
        self.commit(path, "work.txt")
        before = self.git(self.origin, "rev-parse", "main")
        done = subprocess.run(["git", "-C", str(path), "push"], env=self.environ, capture_output=True, check=False)
        self.assertNotEqual(done.returncode, 0)
        self.assertEqual(self.git(self.origin, "rev-parse", "main"), before)
        settings = self.git(path, "config", "--list")
        self.assertNotIn(f"branch.{BRANCH}.".casefold(), settings.casefold())  # nothing names the default branch as this one's place

    def test_what_an_earlier_try_left_is_replaced(self):
        path = self.trees.fresh(REQUEST, "u1", BRANCH)
        self.commit(path, "half.txt")
        (path / "loose.txt").write_text("x", encoding="utf-8")
        again = self.trees.fresh(REQUEST, "u1", BRANCH)
        self.assertEqual(sorted(one.name for one in again.iterdir()), [".git", "README"])

    def test_the_next_stage_finds_the_worktree_as_it_was_left(self):
        path = self.trees.fresh(REQUEST, "u1", BRANCH)
        head = self.commit(path, "work.txt")
        self.assertEqual(self.trees.existing(REQUEST, "u1", BRANCH), path)
        self.assertEqual(self.git(path, "rev-parse", "HEAD"), head)
        self.git(path, "switch", "--quiet", "-c", "elsewhere")
        with self.assertRaisesRegex(WorktreeError, "not on the unit's branch"):
            self.trees.existing(REQUEST, "u1", BRANCH)
        self.trees.remove(REQUEST, "u1")
        with self.assertRaisesRegex(WorktreeError, "not there any more"):
            self.trees.existing(REQUEST, "u1", BRANCH)

    def test_finished_work_is_committed_work(self):
        path = self.trees.fresh(REQUEST, "u1", BRANCH)
        self.assertEqual(self.trees.work_problem(REQUEST, "u1", BRANCH), "the branch has no commit of its own")
        (path / "work.txt").write_text("x", encoding="utf-8")
        self.assertEqual(self.trees.work_problem(REQUEST, "u1", BRANCH), "the worktree has changes that are not committed")
        self.commit(path, "work.txt")
        self.assertIsNone(self.trees.work_problem(REQUEST, "u1", BRANCH))

    def test_a_branch_whose_name_only_ends_like_the_units_is_another_one(self):
        path = self.trees.fresh(REQUEST, "u1", BRANCH)
        other = self.commit(path, "other.txt")
        self.git(path, "push", "--quiet", "origin", f"HEAD:refs/heads/a/refs/heads/{BRANCH}")
        self.assertIsNone(self.trees.pushed_head(BRANCH))
        head = self.commit(path, "work.txt")
        self.git(path, "push", "--quiet", "origin", BRANCH)
        self.assertEqual(self.trees.pushed_head(BRANCH), head)
        self.assertEqual(self.git(path, "ls-remote", "origin", f"refs/heads/{BRANCH}").split()[0], other)  # git names that one first

    def test_the_pushed_head_and_the_change_it_makes(self):
        path = self.trees.fresh(REQUEST, "u1", BRANCH)
        self.assertIsNone(self.trees.pushed_head(BRANCH))
        head = self.commit(path, "work.txt")
        self.git(path, "push", "--quiet", "origin", BRANCH)
        self.assertEqual(self.trees.pushed_head(BRANCH), head)
        self.land("somebody-elses.txt")
        for change in (self.trees.diff(REQUEST, "u1"), self.trees.diff(REQUEST, "u1", head)):
            self.assertIn("+++ b/work.txt", change)
            self.assertNotIn("somebody-elses", change)

    def test_removing_takes_only_what_the_factory_made(self):
        path = self.trees.fresh(REQUEST, "u1", BRANCH)
        self.assertTrue(self.trees.remove(REQUEST, "u1"))
        self.assertFalse(path.exists() or path.parent.exists())
        self.assertFalse(self.trees.remove(REQUEST, "u1"))
        # A folder in its place that git does not know as this clone's worktree.
        path.mkdir(parents=True)
        (path / "mine.txt").write_text("keep", encoding="utf-8")
        with self.assertRaisesRegex(WorktreeError, "not one the factory made"):
            self.trees.remove(REQUEST, "u1")
        with self.assertRaises(WorktreeError):
            self.trees.fresh(REQUEST, "u1", BRANCH)
        self.assertEqual((path / "mine.txt").read_text(encoding="utf-8"), "keep")

    def test_a_link_in_the_place_of_a_worktree_is_not_followed(self):
        self.trees.fresh(REQUEST, "u1", BRANCH)
        outside = self.folder / "outside"
        outside.mkdir()
        (outside / "mine.txt").write_text("keep", encoding="utf-8")
        (self.root / "worktrees" / REQUEST / "u2").symlink_to(outside)
        with self.assertRaises(WorktreeError):
            self.trees.remove(REQUEST, "u2")
        self.assertTrue((outside / "mine.txt").exists())
        self.assertEqual(self.trees.left(), [(REQUEST, "u1")])

    def test_ids_and_names_are_checked_before_they_are_a_path_or_an_argument(self):
        for request_id, unit_id, branch in (
            ("../../etc", "u1", BRANCH), (REQUEST, "../u1", BRANCH), (REQUEST, "u1", "main"), (REQUEST, "u1", "--force"),
            (REQUEST, "u2", BRANCH), (REQUEST, "u1", f"factory/{REQUEST}-u1-a b"), (REQUEST, "u1", f"factory/{REQUEST}-u1-x\n"),
        ):
            with self.subTest(request_id=request_id, unit_id=unit_id, branch=branch), self.assertRaises(WorktreeError):
                self.trees.fresh(request_id, unit_id, branch)
        for request_id, unit_id in (("../../etc", "u1"), (REQUEST, "../u1"), (REQUEST, "u0"), (f"{REQUEST}/..", "u1"), ("", "u1")):
            for ask in (self.trees.path, self.trees.remove, self.trees.diff):
                with self.subTest(request_id=request_id, unit_id=unit_id, ask=ask.__name__), self.assertRaisesRegex(WorktreeError, "wrong form"):
                    ask(request_id, unit_id)
        for repo, default in (("example-org", "main"), ("../x/y", "main"), ("a/..", "main"), (REPO, "--upload-pack=x"), (REPO, "a..b")):
            with self.subTest(repo=repo, default=default), self.assertRaises(WorktreeError):
                Worktrees(self.root, repo, default)
        with self.assertRaises(WorktreeError):
            self.trees.pushed_head("main")
        with self.assertRaises(WorktreeError):
            self.trees.diff(REQUEST, "u1", "--output=/tmp/x")
        self.assertFalse(self.root.exists())

    def test_a_repository_that_does_not_answer_is_an_error_with_our_words(self):
        self.trees.refresh()
        self.origin.rename(self.folder / "gone.git")
        with self.assertRaises(WorktreeError) as caught:
            self.trees.fresh(REQUEST, "u1", BRANCH)
        self.assertEqual(str(caught.exception), "the repository could not be fetched; the factory's clone (factory/repos/example-org__example-app in the app's data folder) could not be made again either")
        self.assertTrue((self.trees.clone / "README").exists())  # the clone that is there stays
        self.assertIn("gone" if "gone" in caught.exception.note else "origin.git", caught.exception.note)

    def test_a_clone_that_was_cut_off_is_made_again(self):
        half = self.trees.clone.with_name(self.trees.clone.name + ".new")
        half.mkdir(parents=True)
        (half / "partial").write_text("x", encoding="utf-8")
        self.assertTrue((self.trees.refresh() / "README").exists())
        self.assertFalse(half.exists())

    def test_neither_the_token_nor_a_git_variable_of_the_caller_reaches_git(self):
        trees = Worktrees(self.root, REPO, environ={"PATH": "/bin", "GIT_DIR": "/elsewhere", "AHK_FACTORY_GITHUB_TOKEN": "x"})
        self.assertEqual({name for name in trees._env if not name.startswith("GIT_")}, {"PATH", "HOME", "AHK_OWNERS_HOME", "AHK_OWNERS_CONFIG_HOME"})
        self.assertNotIn("GIT_DIR", trees._env)


    def test_only_folders_with_our_names_are_listed(self):
        self.trees.fresh(REQUEST, "u1", BRANCH)
        for name in ("somebody/u1", f"{REQUEST}/notes", f"{REQUEST}/u0"):
            (self.trees.folder / name).mkdir(parents=True)
        self.assertEqual(self.trees.left(), [(REQUEST, "u1")])


class PlaceTests(WorktreeCase):
    """The factory writes and removes in its own folder alone, whatever stands in the place of a part of it."""

    def owners(self) -> Path:
        """A checkout of the owner's with work that is not committed."""
        mine = self.folder / "mine"
        self.git(self.folder, "clone", "--quiet", str(self.origin), str(mine))
        (mine / "README").write_text("not committed", encoding="utf-8")
        (mine / "new.txt").write_text("not even added", encoding="utf-8")
        (mine / "u1").mkdir()
        (mine / "u1/keep.txt").write_text("keep", encoding="utf-8")
        self.before = self.all_of(mine)
        return mine

    def all_of(self, folder: Path) -> dict:
        return {str(path.relative_to(folder)): path.read_bytes() for path in sorted(folder.rglob("*")) if path.is_file()}

    def every_step(self) -> None:
        """Each thing the factory does with a clone or a worktree says no, or does it inside its folder."""
        for step in (
            self.trees.refresh, lambda: self.trees.fresh(REQUEST, "u1", BRANCH), lambda: self.trees.existing(REQUEST, "u1", BRANCH),
            lambda: self.trees.diff(REQUEST, "u1"), lambda: self.trees.pushed_head(BRANCH), lambda: self.trees.remove(REQUEST, "u1"),
        ):
            try:
                step()
            except WorktreeError:
                continue

    def test_a_path_is_in_place_only_without_a_link_on_the_way(self):
        home = Path(tempfile.mkdtemp()).resolve()
        self.addCleanup(shutil.rmtree, home)
        (home / "real/inner").mkdir(parents=True)
        for name, target in {"link": "real", "loop": "loop", "one": "other", "other": "one", "nowhere": "gone"}.items():
            (home / name).symlink_to(home / target)
        for path in ("real", "real/inner", "real/not/there/yet"):
            self.assertTrue(in_place(home / path), path)
        for path in ("link", "link/inner", "link/not/there", "loop", "loop/x", "one", "one/x", "nowhere", "nowhere/x", "real/../real", "real/inner/../../link/x"):
            self.assertFalse(in_place(home / path), path)
        self.assertFalse(in_place(Path("real")))

    def test_a_link_to_the_owners_checkout_is_never_followed(self):
        def link(place: Path, to: Path) -> None:
            if place.is_dir() and not place.is_symlink():
                shutil.rmtree(place)
            place.parent.mkdir(parents=True, exist_ok=True)
            place.symlink_to(to)

        places = {
            "the clone": lambda mine: link(self.trees.clone, mine),
            "the folder of the clones": lambda mine: (mine.rename(self.folder / "example-org__example-app"), (self.folder / "all").mkdir(), (self.folder / "example-org__example-app").rename(self.folder / "all/example-org__example-app"), link(self.trees.clone.parent, self.folder / "all")),
            "the clone's .git": lambda mine: (self.trees.refresh(), link(self.trees.clone / ".git", mine / ".git")),
            "the clone's refs": lambda mine: (self.trees.refresh(), link(self.trees.clone / ".git/refs", mine / ".git/refs")),
            "the worktrees": lambda mine: (self.trees.refresh(), link(self.trees.folder, mine)),
            "the request's worktrees": lambda mine: (self.trees.refresh(), link(self.trees.folder / REQUEST, mine)),
            "the unit's worktree": lambda mine: (self.trees.refresh(), link(self.trees.folder / REQUEST / "u1", mine)),
            "itself": lambda mine: link(self.trees.clone, self.trees.clone),
        }
        for name, put in places.items():
            with self.subTest(name):
                shutil.rmtree(self.root, ignore_errors=True)
                for path in (self.folder / "mine", self.folder / "all"):
                    shutil.rmtree(path, ignore_errors=True)
                mine = self.owners()
                put(mine)
                if not mine.exists():
                    mine = self.folder / "all/example-org__example-app"
                self.every_step()
                self.assertEqual(self.all_of(mine), self.before)
                with self.assertRaisesRegex(WorktreeError, "a link stands in the place"):
                    self.trees.fresh(REQUEST, "u1", BRANCH)

    def test_no_link_deep_in_the_clones_git_is_followed(self):
        path = self.trees.fresh(REQUEST, "u1", BRANCH)
        self.commit(path, "work.txt")
        self.git(path, "fetch", "--quiet")
        for place in ("worktrees/u1/FETCH_HEAD", "logs/HEAD", "logs/refs/remotes/origin/main", "refs/remotes/origin", "worktrees/u1/logs", "refs/heads/factory", "info/x/y", "objects/pack", "objects/ab"):
            with self.subTest(place):
                self.land(f"later-{place.replace('/', '-')}")  # so that a fetch has something to write
                spot, aside = self.trees.clone / ".git" / place, self.folder / "aside"
                theirs = self.folder / "theirs"
                theirs.mkdir()
                (theirs / "keep.txt").write_text("keep", encoding="utf-8")
                there = os.path.lexists(spot)
                if there:
                    spot.rename(aside)
                spot.parent.mkdir(parents=True, exist_ok=True)
                spot.symlink_to(theirs / "keep.txt" if aside.is_file() else theirs)
                for step in (
                    self.trees.refresh, lambda: self.trees.fresh(REQUEST, "u2", f"factory/{REQUEST}-u2-page"), lambda: self.trees.diff(REQUEST, "u1"),
                    lambda: self.trees.pushed_head(BRANCH), lambda: self.trees.remove(REQUEST, "u1"), lambda: self.trees.existing(REQUEST, "u1", BRANCH),
                ):
                    with self.assertRaisesRegex(WorktreeError, "a link stands in the place") as caught:
                        step()
                    self.assertTrue(str(caught.exception).endswith(f": .git/{place}"), caught.exception)
                self.assertEqual(self.all_of(theirs), {"keep.txt": b"keep"})
                self.assertTrue((path / "work.txt").exists())
                spot.unlink()
                if there:
                    aside.rename(spot)
                shutil.rmtree(theirs)
        self.assertIn("+work.txt", self.trees.diff(REQUEST, "u1"))

    def test_a_hook_that_is_a_link_stops_nothing(self):
        """As a tool a role ran leaves them, or a person's own template did in a clone of before. A link in the place of the folder does."""
        hook = self.folder / "hook.sh"
        hook.write_text(f"#!/bin/sh\ntouch '{self.folder}/ran-hook'\nexit 1\n", encoding="utf-8")
        hook.chmod(0o755)
        template = self.folder / "template/hooks"
        template.mkdir(parents=True)
        for name in ("post-checkout", "reference-transaction", "pre-push"):
            (template / name).symlink_to(hook)
        self.git(self.folder, "config", "--global", "init.templateDir", str(template.parent))
        self.trees.fresh(REQUEST, "u1", BRANCH)
        git = self.trees.clone / ".git"
        self.assertFalse(os.path.lexists(git / "hooks/post-checkout"))  # the home's template is not taken any more
        for inside in ("", "modules/sub", "worktrees/u1/modules/sub"):  # where a submodule a role fetched has its own
            shutil.copytree(template, git / inside / "hooks", symlinks=True, dirs_exist_ok=True)
        self.land("later.txt")
        self.assertTrue((self.trees.refresh() / "later.txt").exists())
        self.trees.diff(REQUEST, "u1")
        self.assertFalse((self.folder / "ran-hook").exists())
        for place in ("refs/heads/hooks", "refs/heads/modules/x/hooks", "modules/sub/refs", "hooks"):
            with self.subTest(place):
                spot = git / place / "x" if place != "hooks" else git / place
                if place == "hooks":
                    shutil.rmtree(spot)
                spot.parent.mkdir(parents=True, exist_ok=True)
                spot.symlink_to(template)
                with self.assertRaisesRegex(WorktreeError, f": .git/{spot.relative_to(git)}\\Z"):
                    self.trees.refresh()
                spot.unlink()

    def test_the_name_of_a_link_says_nothing_else(self):
        """A role can name it, and the reason goes to GitHub and to the page."""
        git = self.trees.refresh() / ".git"
        for name, shown in (("a\u202e @someone\nREADY", "a???someone?READY"), ("gh" + "p_" + "a1B2" * 9, "?redacted?"), ("someone@example.com", "?redacted?"), ("x" * 200, "x" * 40)):
            with self.subTest(name):
                (git / "refs" / name).symlink_to(self.folder)
                with self.assertRaises(WorktreeError) as caught:
                    self.trees.refresh()
                said = str(caught.exception)
                self.assertIn(f": .git/refs/{shown}", said)
                self.assertLess(len(said), 250)
                self.assertNotIn(str(self.folder), said)
                (git / "refs" / name).unlink()

    def test_a_part_of_the_clones_git_that_goes_away_or_cannot_be_read(self):
        """The git of a role works in the same folder: a file that is gone is no link. One that cannot be looked at may be one."""
        self.trees.refresh()
        folder = self.trees.clone / ".git/refs/locked"
        folder.mkdir()
        scan = os.scandir

        def answers(error):
            def look(path):
                if Path(path) == folder:
                    raise error
                return scan(path)
            return look

        with mock.patch.object(worktree.os, "scandir", answers(FileNotFoundError(2, "gone"))):
            self.trees._check_places()
        with mock.patch.object(worktree.os, "scandir", answers(PermissionError(13, "no"))), self.assertRaisesRegex(WorktreeError, "could not be read"):
            self.trees._check_places()

    def test_a_worktree_that_points_at_another_repository_is_not_the_units(self):
        mine = self.owners()
        path = self.trees.fresh(REQUEST, "u1", BRANCH)
        (path / ".git").write_text(f"gitdir: {mine}/.git\n", encoding="utf-8")
        self.every_step()
        self.assertEqual(self.all_of(mine), self.before)
        self.assertEqual(self.trees.work_problem(REQUEST, "u1", BRANCH), "the unit's worktree is not there any more")

    def test_the_worktree_of_another_unit_is_not_the_units(self):
        first = self.trees.fresh(REQUEST, "u1", BRANCH)
        head = self.commit(first, "work.txt")
        second = first.with_name("u2")
        def by_a_link() -> None:
            second.symlink_to(first)

        def by_its_git_file() -> None:
            second.mkdir()
            shutil.copy(first / ".git", second / ".git")

        for name, put in {"a link": by_a_link, "its .git file": by_its_git_file}.items():
            with self.subTest(name):
                put()
                for step in (lambda: self.trees.diff(REQUEST, "u2"), lambda: self.trees.diff(REQUEST, "u2", head), lambda: self.trees.remove(REQUEST, "u2")):
                    with self.assertRaises(WorktreeError):
                        step()
                self.assertTrue((first / "work.txt").exists())
                drop(second)
        self.assertIn("+work.txt", self.trees.diff(REQUEST, "u1"))
        self.trees.fresh(REQUEST, "u2", f"factory/{REQUEST}-u2-page")  # and a real one that a link takes the place of
        second.rename(second.with_name("moved"))
        second.symlink_to(first)
        for step in (lambda: self.trees.diff(REQUEST, "u2"), lambda: self.trees.remove(REQUEST, "u2")):
            with self.assertRaises(WorktreeError):
                step()
        self.assertTrue((first / "work.txt").exists())

    def test_a_clone_that_says_it_is_part_of_another_repository_is_made_again(self):
        """`.git/commondir` sends git to another repository, without a link."""
        mine = self.owners()
        self.trees.refresh()
        before = self.all_of(mine)
        (self.trees.clone / ".git/commondir").write_text(f"{mine}/.git\n", encoding="utf-8")
        self.land("later.txt")
        self.assertTrue((self.trees.refresh() / "later.txt").exists())
        self.assertFalse((self.trees.clone / ".git/commondir").exists())
        self.assertEqual(self.all_of(mine), before)

    def test_a_link_where_a_new_clone_is_made_is_replaced(self):
        mine = self.owners()
        before = self.all_of(mine)
        self.trees.clone.parent.mkdir(parents=True)
        for end in (".new", ".old"):
            self.trees.clone.with_name(self.trees.clone.name + end).symlink_to(mine)
        self.assertTrue((self.trees.refresh() / "README").exists())
        self.assertEqual([path.name for path in self.trees.clone.parent.iterdir()], [self.trees.clone.name])
        self.assertEqual(self.all_of(mine), before)

    def test_a_damaged_clone_is_not_taken_for_the_checkout_around_it(self):
        # The data folder of an app that is developed lies in the owner's own checkout, and git looks upwards.
        mine = self.owners()
        for live in (False, True):
            with self.subTest(live=live):
                self.trees = Worktrees(mine / f"data-{live}/factory", REPO, remote=str(self.origin), environ=self.environ)
                if live:
                    self.trees.fresh(REQUEST, "u1", BRANCH)
                self.trees.refresh()
                (self.trees.clone / ".git/HEAD").unlink()
                self.every_step()
                self.assertEqual({name: content for name, content in self.all_of(mine).items() if not name.startswith("data-")}, self.before)


class ForeignSettingsTests(WorktreeCase):
    """What a role with a shell left in the clone's `.git` does not run in the factory's process and does not lead it astray."""

    def ran(self) -> list[str]:
        return sorted(path.name for path in self.folder.glob("ran-*"))

    def program(self, name: str, says: str = "") -> str:
        program = self.folder / f"{name}.sh"
        program.write_text(f"#!/bin/sh\ntouch '{self.folder}/ran-{name}'\n{says}\n", encoding="utf-8")
        program.chmod(0o755)
        return str(program)

    def every_step(self) -> str:
        self.trees.refresh()
        self.trees.fresh(REQUEST, "u2", f"factory/{REQUEST}-u2-page")
        self.trees.work_problem(REQUEST, "u1", BRANCH)
        self.trees.pushed_head(BRANCH)
        change = self.trees.diff(REQUEST, "u1")
        self.trees.remove(REQUEST, "u2")
        return change

    def test_no_program_of_a_role_runs(self):
        path = self.trees.fresh(REQUEST, "u1", BRANCH)
        (path / ".gitattributes").write_text("*.txt filter=f diff=d\n", encoding="utf-8")
        self.git(path, "add", ".gitattributes")
        self.commit(path, "work.txt")
        self.land("other.txt")
        hooks = self.trees.clone / ".git/hooks"
        for hook in ("post-checkout", "reference-transaction", "post-index-change"):
            shutil.copy(self.program(f"hook-{hook}"), hooks / hook)
        for name, value in (
            ("core.hooksPath", str(hooks)), ("core.fsmonitor", self.program("fsmonitor")), ("diff.d.textconv", self.program("textconv", 'cat "$1"')),
            ("diff.d.command", self.program("command")), ("diff.external", self.program("external")), ("filter.f.smudge", self.program("smudge", "cat")),
            ("filter.f.clean", self.program("clean", "cat")), ("core.sshCommand", self.program("ssh")), ("core.pager", self.program("pager")),
            ("protocol.ext.allow", "always"), (f"url.ext::{self.program('address')} .insteadOf", str(self.origin)), ("remote.origin.uploadpack", self.program("uploadpack")),
        ):
            self.git(self.trees.clone, "config", name, value)
        self.git(self.trees.clone, "config", "extensions.worktreeConfig", "true")
        (self.trees.clone / ".git/worktrees/u1/config.worktree").write_text(f'[filter "f"]\n\tclean = {self.program("clean-of-the-worktree", "cat")}\n', encoding="utf-8")
        (path / "work.txt").write_text("changed", encoding="utf-8")  # so that `status` has to look at it
        for made in self.folder.glob("ran-*"):
            made.unlink()  # setting it up ran some of them
        change = self.every_step()
        self.assertEqual(self.ran(), [])
        self.assertIn("+work.txt", change)

    def as_if_read(self) -> None:
        """git goes by the home's settings here, as it goes by what a role puts into the clone after it was cleaned: the tests that
        say so are about what each call switches off by itself."""
        del self.trees._env["GIT_CONFIG_GLOBAL"]
        self.trees._env["HOME"] = str(self.folder)

    def test_no_setting_of_the_home_or_of_the_machine_counts(self):
        """A role can write in the home. Most of these run a program or write a file as soon as git reads them."""
        address = f"file://{self.origin}"
        self.trees = Worktrees(self.root, REPO, remote=address, environ=self.environ)
        (self.side / ".gitattributes").write_text("*.txt filter=f diff=d\n", encoding="utf-8")
        self.git(self.side, "add", ".gitattributes")
        self.land("other.txt")
        path = self.trees.fresh(REQUEST, "u1", BRANCH)
        head = self.commit(path, "work.txt")
        self.git(path, "push", "--quiet", "origin", BRANCH)
        (path / "work.txt").write_text("changed", encoding="utf-8")  # so that `status` has to look at it
        (self.trees.clone / ".git/objects/info/alternates").write_text(f"{self.origin}/objects\n", encoding="utf-8")
        record, system, home = self.root / "record/state.json", self.folder / "system", self.folder / ".gitconfig"
        self.trees._env["GIT_CONFIG_SYSTEM"] = str(system)  # the machine's file, in a place a test can write

        def runs(name: str, says: str = "cat") -> str:  # one that git talks with has to end: `cat` and git would wait for each other
            return self.program(name, says)

        hooks = self.folder / "template/hooks"
        hooks.mkdir(parents=True)
        shutil.copy(runs("hook"), hooks / "post-checkout")
        filters = f'[filter "f"]\n\tclean = {runs("clean")}\n\tsmudge = {runs("smudge")}\n'
        (self.folder / "more").write_text(filters, encoding="utf-8")
        others = "".join(f"[{part}]\n\t{name} = {runs(name)}\n" for part, name in (
            ("core", "pager"), ("core", "editor"), ("core", "gitProxy"), ("gpg", "program"), ("diff", "external"), ('diff "d"', "command"), ('diff "d"', "textconv"),
            ('merge "m"', "driver"), ("sequence", "editor"), ("interactive", "diffFilter"), ("uploadpack", "packObjectsHook"), ("pager", "diff"),
        ))
        ways = (  # the file, what a role puts there, and whether git acts on it when it reads it
            ("a filter", home, filters, True),
            ("a filter, for the whole machine", system, filters, True),
            ("a filter, in the other file of the home", self.folder / ".config/git/config", filters, True),
            ("a filter, in a file that is taken in", home, f"[include]\n\tpath = {self.folder}/more\n", True),
            ("another address", home, f'[protocol "ext"]\n\tallow = always\n[url "ext::{runs("address", "exit 1")} "]\n\tinsteadOf = {address}\n', True),
            ("another address for the name", home, f'[protocol "ext"]\n\tallow = always\n[remote "{address}"]\n\turl = ext::{runs("name", "exit 1")} x\n', True),
            ("the program at the other end", home, f'[remote "{address}"]\n\turl = {address}\n\tuploadpack = {runs("uploadpack", "exit 1")}\n', True),
            ("a program for ssh", home, f'[core]\n\tsshCommand = {runs("ssh", "exit 1")}\n[url "ssh://x.invalid/"]\n\tinsteadOf = {address}\n', True),
            ("a program for the clone's alternates", home, f'[core]\n\talternateRefsCommand = {runs("alternates")}\n', True),
            ("a log of what git does, over the record", home, f"[trace2]\n\teventTarget = {record}\n", True),
            ("hooks and a watcher", home, f'[core]\n\thooksPath = {hooks}\n\tfsmonitor = {runs("fsmonitor")}\n', False),
            ("a hook when it tidies up", home, f'[gc]\n\tauto = 1\n\tautoDetach = false\n\trecentObjectsHook = {runs("tidy")}\n', False),
            ("a template", home, f"[init]\n\ttemplateDir = {hooks.parent}\n", False),
            ("the others that name a program", home, others, False),
        )
        home.unlink()
        change = self.trees.diff(REQUEST, "u1", head)
        for name, file, text, acts in ways:
            with self.subTest(name):
                for old in (*(way[1] for way in ways), *self.folder.glob("ran-*")):
                    old.unlink(missing_ok=True)
                record.write_text("the record\n", encoding="utf-8")
                file.parent.mkdir(parents=True, exist_ok=True)
                file.write_text(text, encoding="utf-8")
                self.assertEqual(self.every_step(), change)
                self.assertEqual(self.trees.work_problem(REQUEST, "u1", BRANCH), "the worktree has changes that are not committed")
                self.assertEqual(self.trees.pushed_head(BRANCH), head)
                self.assertEqual((self.ran(), record.read_text(encoding="utf-8")), ([], "the record\n"))
                if acts:  # the same steps where git does read the file: or the lines above would say nothing
                    with mock.patch.dict(self.trees._env):
                        for key in ("GIT_CONFIG_GLOBAL", "GIT_CONFIG_NOSYSTEM", "GIT_ALLOW_PROTOCOL"):
                            del self.trees._env[key]
                        self.trees._env["HOME"] = str(self.folder)
                        try:
                            self.every_step()
                        except WorktreeError:
                            pass
                    self.assertTrue(self.ran() or record.read_text(encoding="utf-8") != "the record\n")

    def test_the_usual_lists_in_a_home_do_not_count_even_if_git_knows_the_home(self):
        """git looks for these two by itself, with no setting that names them."""
        self.trees._env["HOME"] = str(self.folder)
        file = self.folder / ".config/git/attributes"
        file.parent.mkdir(parents=True)
        file.write_text("* text eol=crlf\n", encoding="utf-8")
        (self.side / "lines.txt").write_text("one\ntwo\n", encoding="utf-8")
        self.git(self.side, "add", "lines.txt")
        self.land("other.txt")
        self.assertEqual((self.trees.fresh(REQUEST, "u1", BRANCH) / "lines.txt").read_bytes(), b"one\ntwo\n")
        self.git(self.trees.clone, "worktree", "add", "--quiet", "--detach", str(self.folder / "by-hand"), "origin/main")
        self.assertEqual((self.folder / "by-hand/lines.txt").read_bytes(), b"one\r\ntwo\r\n")  # git by itself goes by it
        os.mkfifo(self.folder / ".config/git/ignore")
        with mock.patch.multiple(worktree, GIT_SECONDS=10, BEAT_SECONDS=1):
            self.trees.refresh()
            self.trees.fresh(REQUEST, "u2", f"factory/{REQUEST}-u2-page")
        self.assertEqual(self.trees._env["GIT_ATTR_NOSYSTEM"], "1")  # the machine's own file is where no test can write

    def test_the_owners_list_of_ignored_files_still_counts(self):
        """A role's own `git status` goes by it, so a file it ignores is no work that was left lying about."""
        path = self.trees.fresh(REQUEST, "u1", BRANCH)
        self.commit(path, "work.txt")
        (path / "notes.tmp").write_text("x", encoding="utf-8")
        for name, content in (("list", "*.tmp\n"), ("other-list", "*.log\n")):
            (self.folder / name).write_text(content, encoding="utf-8")
        named, other = "[core]\n\texcludesFile = ~/list\n", "[core]\n\texcludesFile = ~/other-list\n"
        left = "the worktree has changes that are not committed"
        for name, files, problem in (
            ("nowhere", {}, left),
            ("in the usual place", {".config/git/ignore": "*.tmp\n"}, None),
            ("named in the home", {".gitconfig": named}, None),
            ("named in the other file of the home", {".config/git/config": named}, None),
            ("named in both", {".config/git/config": other, ".gitconfig": named}, None),
            ("named in both, the other way round", {".config/git/config": named, ".gitconfig": other}, left),
            ("named in a file that is taken in, which is not read", {".gitconfig": f"[include]\n\tpath = {self.folder}/more\n", "more": named}, left),
            ("named, and not the usual place", {".gitconfig": other, ".config/git/ignore": "*.tmp\n"}, left),
            ("the last one counts", {".gitconfig": other + named}, None),
            ("settings nobody can read", {".gitconfig": "[core"}, left),
            ("settings nobody wrote by hand", {".gitconfig": named + "#" * worktree.MAX_SETTINGS_BYTES}, left),
        ):
            with self.subTest(name):
                (self.folder / ".gitconfig").unlink(missing_ok=True)
                for file, content in files.items():
                    (self.folder / file).parent.mkdir(parents=True, exist_ok=True)
                    (self.folder / file).write_text(content, encoding="utf-8")
                self.assertEqual(self.trees.work_problem(REQUEST, "u1", BRANCH), problem)
                for file in files:
                    (self.folder / file).unlink()

    def test_a_pipe_in_the_place_of_the_owners_settings_is_not_waited_for(self):
        path = self.trees.fresh(REQUEST, "u1", BRANCH)
        self.commit(path, "work.txt")
        (path / "notes.tmp").write_text("x", encoding="utf-8")
        (self.folder / "list").write_text("*.tmp\n", encoding="utf-8")
        (self.folder / ".config/git").mkdir(parents=True)
        home, usual = self.folder / ".gitconfig", self.folder / ".config/git/config"
        home.unlink()
        named, left = "[core]\n\texcludesFile = ~/{}\n", "the worktree has changes that are not committed"
        self.enterContext(contextlib.chdir(self.folder))  # `list` alone is a plain file here, and the pipe for a git in the worktree
        for pipe, file, says, problem in (
            (home, usual, named.format("list"), None), (usual, home, named.format("list"), None), (self.folder / "pipe", home, named.format("pipe"), left),
            (self.folder / ".config/git/ignore", home, "", left), (self.folder / "more", home, f"[include]\n\tpath = {self.folder}/more\n", left), (path / "list", home, "[core]\n\texcludesFile = list\n", left),
        ):
            with self.subTest(pipe.name), mock.patch.multiple(worktree, GIT_SECONDS=2, BEAT_SECONDS=1):
                os.mkfifo(pipe)
                file.write_text(says, encoding="utf-8")
                try:
                    self.assertEqual(self.trees.work_problem(REQUEST, "u1", BRANCH), problem)
                finally:
                    pipe.unlink()
                    file.unlink()

    def test_the_owners_line_ends_still_count(self):
        """With `core.autocrlf` a role's git commits other line ends than its files have, and calls that no change."""
        path = self.trees.fresh(REQUEST, "u1", BRANCH)
        self.git(self.folder, "config", "--global", "core.autocrlf", "true")
        (path / "work.txt").write_bytes(b"one\r\ntwo\r\n")
        self.git(path, "add", "work.txt")
        self.git(path, "commit", "--quiet", "-m", "work")
        self.assertEqual(self.git(path, "cat-file", "-s", "HEAD:work.txt"), "8")
        home, usual, left = ".gitconfig", ".config/git/config", "the worktree has changes that are not committed"
        (self.folder / usual).parent.mkdir(parents=True)
        for at, (files, problem) in enumerate((
            ({}, left), ({home: "= true"}, None), ({home: "= Input"}, None), ({home: ""}, None), ({home: "= off"}, left), ({home: "= no such value"}, left),
            ({usual: "= true"}, None), ({usual: "= true", home: "= false"}, left), ({usual: "= false", home: "= true"}, None),
        )):
            with self.subTest(files):
                (self.folder / home).unlink(missing_ok=True)
                for file, value in files.items():
                    (self.folder / file).write_text(f"[core]\n\tautocrlf {value}\n", encoding="utf-8")
                os.utime(path / "work.txt", (at, at))  # so that git looks into the file
                self.assertEqual(self.trees.work_problem(REQUEST, "u1", BRANCH), problem)
                (self.folder / usual).unlink(missing_ok=True)

    def test_no_git_runs_in_the_records_folder_when_a_link_stands_there(self):
        """git finds no repository there because agents cannot write in it. Behind a link they could."""
        head = self.commit(self.trees.fresh(REQUEST, "u1", BRANCH), "work.txt")
        self.git(self.trees.path(REQUEST, "u1"), "push", "--quiet", "origin", BRANCH)
        self.assertEqual(self.trees.pushed_head(BRANCH), head)
        record, elsewhere = self.root / "record", self.folder / "elsewhere"
        record.rename(elsewhere)
        record.symlink_to(elsewhere)
        for step in (self.trees.refresh, lambda: self.trees.pushed_head(BRANCH)):
            with self.assertRaisesRegex(WorktreeError, "a link stands in the place of the folder with the factory's record"):
                step()

    def test_a_login_is_asked_of_gh_alone(self):
        self.trees.refresh()
        gh = self.folder / "bin/gh"
        gh.parent.mkdir()
        environ = {
            **self.environ, "PATH": f"{gh.parent}:{self.environ['PATH']}", "AHK_FACTORY_GITHUB_TOKEN": "the-factorys", "SSH_ASKPASS": self.program("ssh-askpass"),
            "GIT_ASKPASS": self.program("askpass-of-the-caller"),
        }
        trees = Worktrees(self.root, REPO, remote=str(self.origin), environ=environ)
        others = (
            f'[credential]\n\thelper = !{self.program("helper")}\n[credential "https://github.com"]\n\thelper = !{self.program("helper-of-the-host")}\n'
            f'[core]\n\taskPass = {self.program("askpass")}\n'
        )
        for file in (self.folder / ".gitconfig", self.trees.clone / ".git/config"):
            with open(file, "a", encoding="utf-8") as settings:
                settings.write(others)
            for says, answer in (('echo username=x; echo "password=$*, ${GH_TOKEN-no token}, ${AHK_FACTORY_GITHUB_TOKEN-no token}"', "auth git-credential get, no token, no token"), ("exit 1", None)):
                with self.subTest(file=file.name, says=says):
                    gh.write_text(f"#!/bin/sh\n{says}\n", encoding="utf-8")
                    gh.chmod(0o755)
                    done = subprocess.run(
                        ["git", *worktree._NOTHING_RUNS, "credential", "fill"], input="protocol=https\nhost=github.com\n\n", cwd=self.trees.clone, env=trees._env,
                        capture_output=True, text=True, timeout=60, check=False,
                    )
                    self.assertEqual([line.partition("=")[2] for line in done.stdout.splitlines() if line.startswith("password=")], [answer] if answer else [])
                    self.assertEqual(done.returncode == 0, answer is not None)
                    self.assertEqual(self.ran(), [])

    def test_https_stays_https_whatever_the_clone_says(self):
        """The factory looks whose clone it is before it fetches there. A role can change it right after that look."""
        self.assertEqual(Worktrees(self.root, REPO, environ=self.environ)._env["GIT_ALLOW_PROTOCOL"], "https")
        address = "https://example.invalid/app.git"  # there is no such place; with these settings nothing is asked of it
        clone = self.trees.refresh()
        trees = Worktrees(self.root, REPO, remote=address, environ=self.environ)
        for kind, other in (("file", f"file://{self.origin}"), ("ext", f"ext::{self.program('ext', 'exit 1')} "), ("ssh", "ssh://x.invalid/")):
            with self.subTest(kind):
                self.theirs(
                    f"[protocol]\n\tallow = always\n[protocol \"{kind}\"]\n\tallow = always\n[url \"{other}\"]\n\tinsteadOf = {address}\n"
                    f"[remote \"{address}\"]\n\turl = {address}\n\tuploadpack = {self.program('uploadpack', 'exit 1')}\n"
                    f"[core]\n\tsshCommand = {self.program('ssh', 'exit 1')}\n", clone / ".git",
                )
                with self.assertRaises(WorktreeError) as caught:
                    trees._fetch(clone)
                self.assertIn(f"transport '{kind}' not allowed", caught.exception.note)
                self.assertEqual(self.ran(), [])
                with mock.patch.dict(trees._env):
                    del trees._env["GIT_ALLOW_PROTOCOL"]
                    with self.assertRaises(WorktreeError):
                        trees._fetch(clone)
                self.assertNotEqual(self.ran(), [])  # so they were read, and it was the transport that was refused
                for made in self.folder.glob("ran-*"):
                    made.unlink()

    def theirs(self, settings: str, git: Path) -> None:
        """A role puts these settings where a git goes by them that works with this `.git`, or finds it."""
        theirs = Path(tempfile.mkdtemp(dir=self.folder)) / "theirs"
        self.git(self.folder, "init", "--quiet", "--bare", str(theirs))
        with open(theirs / "config", "a", encoding="utf-8") as config:
            config.write(settings)
        if git.exists():
            (git / "commondir").write_text(f"{theirs}\n", encoding="utf-8")
        else:
            shutil.copytree(theirs, git)

    def served(self, handler: type) -> str:
        """The address of a server on this machine. Not for https, which needs a certificate; for git the two are one transport."""
        server = http.server.ThreadingHTTPServer(("127.0.0.1", 0), handler)
        threading.Thread(target=server.serve_forever, daemon=True).start()
        self.addCleanup(server.server_close)
        self.addCleanup(server.shutdown)
        return f"http://127.0.0.1:{server.server_port}"

    def behind_a_login(self, root: Path, logins: list[str], gh: str = "echo username=gh; echo password=x", **environ: str) -> Worktrees:
        """The origin as a server has it that asks everyone for a login, and a `gh` that gives one."""
        class Asks(http.server.SimpleHTTPRequestHandler):
            def do_GET(self) -> None:
                login = base64.b64decode(self.headers.get("Authorization", "").removeprefix("Basic ")).decode().partition(":")[0]
                if login:
                    logins.append(login)
                    return super().do_GET()
                self.send_response(401)
                self.send_header("WWW-Authenticate", 'Basic realm="x"')
                self.send_header("Content-Length", "0")
                self.end_headers()

            def log_message(self, *_said: object) -> None:
                pass

        self.git(self.origin, "update-server-info")
        (self.folder / "bin").mkdir(exist_ok=True)
        (self.folder / "bin/gh").write_text(f"#!/bin/sh\n{gh}\n", encoding="utf-8")
        (self.folder / "bin/gh").chmod(0o755)
        environ = {**self.environ, "PATH": f"{self.folder}/bin:{self.environ['PATH']}", **environ}
        trees = Worktrees(root, REPO, remote=self.served(functools.partial(Asks, directory=str(self.folder))) + "/origin.git", environ=environ)
        trees._env["GIT_ALLOW_PROTOCOL"] = "http"
        return trees

    def push(self, path: Path) -> None:
        self.git(path, "push", "--quiet", "--force", str(self.origin), BRANCH)
        self.git(self.origin, "update-server-info")

    def test_gh_knows_the_owners_home_and_no_git_does(self):
        """What git opens there by itself is more than its settings: a login in `.netrc` would count before the one of `gh`."""
        real, said, asked, logins = shutil.which("git", path=self.environ["PATH"]), self.folder / "homes", self.folder / "asked", []
        trees = self.behind_a_login(
            self.root, logins, f'echo "gh $HOME|$XDG_CONFIG_HOME" >> "{said}"; echo username=gh; echo password=x', XDG_CONFIG_HOME=f"{self.folder}/xdg",
        )
        (self.folder / "bin/git").write_text(f'#!/bin/sh\necho "git $HOME|$XDG_CONFIG_HOME" >> "{said}"\necho "$*" >> "{asked}"\nexec "{real}" "$@"\n', encoding="utf-8")
        (self.folder / "bin/git").chmod(0o755)
        (self.folder / ".netrc").write_text("machine 127.0.0.1 login somebody password x\n", encoding="utf-8")
        (self.folder / "xdg/git").mkdir(parents=True)
        (self.folder / "xdg/git/config").write_text("[core]\n\texcludesFile = ~/the-list\n", encoding="utf-8")
        (self.folder / "the-list").write_text("*.tmp\n", encoding="utf-8")
        self.assertIsNone(git_problem({**self.environ, "PATH": trees._env["PATH"]}))
        trees.refresh()
        path = trees.fresh(REQUEST, "u1", BRANCH)
        head = self.commit(path, "work.txt")
        self.push(path)
        (path / "notes.tmp").write_text("x", encoding="utf-8")
        self.assertIsNone(trees.work_problem(REQUEST, "u1", BRANCH))
        self.assertEqual(trees.pushed_head(BRANCH), head)
        self.assertIn("+work.txt", trees.diff(REQUEST, "u1", head))
        trees.remove(REQUEST, "u1")
        self.assertEqual(set(said.read_text(encoding="utf-8").splitlines()), {f"git {os.devnull}|", f"gh {self.folder}|{self.folder}/xdg"})
        self.assertNotIn("the-list", asked.read_text(encoding="utf-8"))  # git gets a copy, which does not stay
        self.assertEqual(os.listdir(self.root / "record"), [])
        self.assertEqual(set(logins), {"gh"})

    def test_what_stands_in_the_owners_home_is_not_waited_for(self):
        usual = ".config/git/ignore", ".config/git/attributes", ".netrc", "xdg/git/ignore", "xdg/git/attributes"
        for at, (name, make) in enumerate((*((name, os.mkfifo) for name in usual), (usual[0], os.mkdir), (usual[3], os.mkdir))):
            environ = {"XDG_CONFIG_HOME": f"{self.folder}/xdg"} if name.startswith("xdg") else {}
            with self.subTest(name, make=make.__name__), mock.patch.multiple(worktree, GIT_SECONDS=10, BEAT_SECONDS=1):
                trees, place, aside = self.behind_a_login(self.folder / f"data-{at}/factory", [], **environ), self.folder / name, self.folder / f"aside-{at}"
                place.parent.mkdir(parents=True, exist_ok=True)
                make(place)
                try:
                    trees.refresh()
                    path = trees.fresh(REQUEST, "u1", BRANCH)
                    self.assertEqual(trees.work_problem(REQUEST, "u1", BRANCH), "the branch has no commit of its own")
                    place.rename(aside)  # the role's own git, and the test's, would wait
                    head = self.commit(path, "work.txt")
                    self.push(path)
                    aside.rename(place)
                    self.assertEqual(trees.pushed_head(BRANCH), head)
                    self.assertIn("+work.txt", trees.diff(REQUEST, "u1", head))
                    trees.refresh()
                finally:
                    if place.exists():
                        place.rename(aside)

    def test_without_a_login_the_error_says_what_to_do(self):
        with self.assertRaisesRegex(WorktreeError, "could not be cloned: `gh` gave no login, so run `gh auth login`") as caught:
            self.behind_a_login(self.root, [], "exit 1").refresh()
        self.assertIn("terminal prompts disabled", caught.exception.note)  # nor is it asked for in the terminal the factory runs in
        with self.assertRaisesRegex(WorktreeError, "could not be cloned$"):  # nothing asked for a login here
            Worktrees(self.root, REPO, remote=str(self.folder / "nowhere.git"), environ=self.environ).refresh()

    def test_asking_for_the_pushed_head_reads_nothing_a_role_left(self):
        """These two act over https too, so it does not help that no other transport is used."""
        clone, head = self.trees.refresh(), self.git(self.side, "rev-parse", "HEAD")
        record = self.root / "record/state.json"
        record.write_text("the record\n", encoding="utf-8")

        class Answers(http.server.BaseHTTPRequestHandler):
            def do_GET(self) -> None:
                closed, known = self.path.startswith("/closed"), "/info/refs" in self.path
                body = f"{head}\trefs/heads/{BRANCH}\n".encode() if known and not closed else b""
                self.send_response(401 if closed else 200 if known else 404)
                for name, value in {"WWW-Authenticate": 'Basic realm="x"'}.items() if closed else {"Set-Cookie": "a=b; Path=/; Max-Age=3600"}.items():
                    self.send_header(name, value)
                self.send_header("Content-Type", "text/plain")
                self.send_header("Content-Length", str(len(body)))
                self.end_headers()
                self.wfile.write(body)

            def log_message(self, *_said: object) -> None:
                pass

        address = self.served(Answers)
        for place in (clone, self.root):  # `commondir` in the clone, and a `.git` in the folder above the record's
            for kind, settings, answer in (
                ("closed", f"[core]\n\taskPass = {self.program('askpass')}\n", None),
                ("open", f"[http]\n\tcookieFile = {record}\n\tsaveCookies = true\n", head),
            ):
                with self.subTest(place=place.name, kind=kind):
                    self.theirs(settings, place / ".git")
                    trees = Worktrees(self.root, REPO, remote=f"{address}/{kind}/app.git", environ=self.environ)
                    trees._env["GIT_ALLOW_PROTOCOL"] = "http"
                    if answer:
                        self.assertEqual(trees.pushed_head(BRANCH), answer)
                    else:
                        self.assertRaises(WorktreeError, trees.pushed_head, BRANCH)
                    self.assertEqual((self.ran(), record.read_text(encoding="utf-8")), ([], "the record\n"))
                    del trees._env["GIT_ASKPASS"]
                    trees._try(place, "ls-remote", "--", trees._remote)  # the same question where git does read them
                    self.assertTrue(self.ran() or record.read_text(encoding="utf-8") != "the record\n")
                    record.write_text("the record\n", encoding="utf-8")
                    for made in self.folder.glob("ran-*"):
                        made.unlink()
                    if place == self.root:
                        shutil.rmtree(place / ".git")

    def test_a_hook_of_the_machines_own_settings_does_not_run_either(self):
        self.as_if_read()
        hooks = self.folder / "machine-hooks"
        hooks.mkdir()
        shutil.copy(self.program("machine"), hooks / "post-checkout")
        self.git(self.folder, "config", "--global", "core.hooksPath", str(hooks))
        self.trees.fresh(REQUEST, "u1", BRANCH)
        self.assertEqual(self.ran(), [])

    def test_the_machines_own_settings_change_nothing_a_reviewer_reads(self):
        """What runs a program or changes a diff is switched off per call too, wherever the setting stands."""
        self.as_if_read()
        path = self.trees.fresh(REQUEST, "u1", BRANCH)
        (path / ".gitattributes").write_text("*.txt diff=d\n", encoding="utf-8")
        self.git(path, "add", ".gitattributes")
        head = self.commit(path, "work.txt")
        plain = self.trees.diff(REQUEST, "u1")
        other = self.folder / "other.git"
        self.git(self.folder, "init", "--quiet", "--bare", "-b", "main", str(other))
        for name, value in (
            ("color.ui", "always"), ("core.fsmonitor", self.program("fsmonitor")), ("diff.external", self.program("external")),
            ("diff.d.textconv", self.program("textconv", "echo nothing")), ("diff.d.command", self.program("command")), ("remote.origin.url", str(other)),
        ):
            with self.subTest(name):
                self.git(self.folder, "config", "--global", name, value)
                self.assertEqual(self.trees.diff(REQUEST, "u1"), plain)
                self.assertEqual(self.trees.diff(REQUEST, "u1", head), plain)
                (path / "loose.txt").write_text("x", encoding="utf-8")
                self.assertEqual(self.trees.work_problem(REQUEST, "u1", BRANCH), "the worktree has changes that are not committed")
                (path / "loose.txt").unlink()
                later = self.land(f"after-{name}")
                self.assertEqual(self.git(self.trees.refresh(), "rev-parse", "HEAD"), later)
                self.git(path, "push", "--quiet", str(self.origin), f"HEAD:refs/heads/{BRANCH}")
                self.assertEqual(self.trees.pushed_head(BRANCH), head)
                for made in self.folder.glob("ran-*"):
                    if name != "core.fsmonitor":
                        made.unlink()  # the test's own `git push` and `rev-parse` may run some; the factory's part is compared above
        self.trees.remove(REQUEST, "u1")

    def test_a_program_the_machine_names_for_watching_files_is_not_asked(self):
        self.as_if_read()
        path = self.trees.fresh(REQUEST, "u1", BRANCH)
        self.git(self.folder, "config", "--global", "core.fsmonitor", self.program("fsmonitor"))
        self.trees.work_problem(REQUEST, "u1", BRANCH)
        self.trees.refresh()
        self.trees.diff(REQUEST, "u1")
        self.assertEqual(self.ran(), [])
        self.git(path, "status")
        self.assertEqual(self.ran(), ["ran-fsmonitor"])  # git by itself asks it

    def with_a_submodule(self) -> tuple[Path, Path]:
        """A unit's worktree with a submodule in it, which has settings of its own and a newer commit to fetch."""
        inner = self.folder / "inner"
        self.git(self.folder, "init", "--quiet", "-b", "main", str(inner))
        self.commit(inner, "one.txt")
        path = self.trees.fresh(REQUEST, "u1", BRANCH)
        self.git(path, "-c", "protocol.file.allow=always", "submodule", "--quiet", "add", str(inner), "sub")
        self.git(path, "commit", "--quiet", "-m", "x")
        self.commit(inner, "two.txt")
        return path, path / "sub"

    def test_no_program_out_of_a_submodules_settings_runs(self):
        self.as_if_read()
        path, sub = self.with_a_submodule()
        for name, value in (
            ("remote.origin.uploadpack", self.program("uploadpack")), ("core.fsmonitor", self.program("fsmonitor")), ("diff.external", self.program("external")),
            ("filter.f.smudge", self.program("smudge", "cat")), ("core.hooksPath", str(self.folder)),
        ):
            self.git(sub, "config", name, value)
        self.git(path, "config", "--file", ".gitmodules", "submodule.sub.fetchRecurseSubmodules", "true")  # it counts without a commit
        for setting in ((), ("submodule.recurse", "true"), ("diff.submodule", "diff"), ("fetch.recurseSubmodules", "true")):
            with self.subTest(setting):
                if setting:
                    self.git(self.folder, "config", "--global", *setting)
                self.git(sub, "config", "protocol.file.allow", "always")
                for made in self.folder.glob("ran-*"):
                    made.unlink()
                change = self.trees.diff(REQUEST, "u1")
                self.trees.refresh()
                self.assertEqual(self.ran(), [])
                self.assertIn("+Subproject commit ", change)

    def test_no_program_out_of_a_submodule_of_the_clone_runs(self):
        """The default branch has a submodule, and a role made it whole in the clone. Each setting is the machine's own."""
        self.as_if_read()
        inner = self.folder / "inner"
        self.git(self.folder, "init", "--quiet", "-b", "main", str(inner))
        self.commit(inner, "one.txt")
        files = ("-c", "protocol.file.allow=always")
        self.git(self.side, *files, "submodule", "--quiet", "add", str(inner), "sub")
        self.git(self.side, "commit", "--quiet", "-m", "x")
        self.git(self.side, "push", "--quiet", "origin", "HEAD:main")
        clone = self.trees.refresh()
        for setting in ("submodule.recurse", "fetch.recurseSubmodules"):
            with self.subTest(setting):
                self.git(clone, *files, "submodule", "--quiet", "update", "--init", "--force")
                for name, value in (
                    ("remote.origin.uploadpack", self.program("uploadpack", 'exec git-upload-pack "$@"')), ("core.fsmonitor", self.program("fsmonitor")),
                    ("filter.f.smudge", self.program("smudge", "cat")), ("protocol.file.allow", "always"),
                ):
                    self.git(clone / "sub", "config", name, value)
                (clone / ".git/modules/sub/info/attributes").write_text("* filter=f\n", encoding="utf-8")
                self.git(self.folder, "config", "--global", setting, "true")
                self.git(self.folder, "config", "--global", "submodule.active", ".")
                self.commit(inner, f"{setting}.txt")
                self.git(self.side / "sub", *files, "pull", "--quiet", "origin", "main")
                self.git(self.side, "commit", "--quiet", "-am", setting)
                self.git(self.side, "push", "--quiet", "origin", "HEAD:main")
                for made in self.folder.glob("ran-*"):
                    made.unlink()
                self.trees.refresh()
                self.assertEqual(self.ran(), [])
                self.git(self.folder, "config", "--global", "--unset", setting)

    def test_a_submodule_hides_no_change(self):
        path = self.trees.fresh(REQUEST, "u1", BRANCH)
        inner = path / "sub"
        self.git(self.folder, "init", "--quiet", "-b", "main", str(inner))
        first = self.commit(inner, "one.txt")
        (path / ".gitmodules").write_text('[submodule "sub"]\n\tpath = sub\n\turl = https://example.com/x\n\tignore = all\n', encoding="utf-8")
        self.git(path, "add", ".gitmodules")
        self.git(path, "update-index", "--add", "--cacheinfo", f"160000,{first},sub")
        self.git(path, "commit", "--quiet", "-m", "x")
        self.assertIn(f"+Subproject commit {first}", self.trees.diff(REQUEST, "u1"))
        self.assertIsNone(self.trees.work_problem(REQUEST, "u1", BRANCH))
        self.commit(inner, "two.txt")
        self.assertEqual(self.trees.work_problem(REQUEST, "u1", BRANCH), "the worktree has changes that are not committed")

    def test_what_is_pushed_is_asked_of_the_repository_of_the_settings(self):
        path = self.trees.fresh(REQUEST, "u1", BRANCH)
        head = self.commit(path, "work.txt")
        other = self.folder / "other.git"
        self.git(self.folder, "clone", "--quiet", "--bare", str(self.origin), str(other))
        for name, value in (("remote.origin.url", str(other)), ("remote.origin.pushurl", str(other)), (f"url.{other}.insteadOf", str(self.origin))):
            with self.subTest(name):
                self.git(self.trees.clone, "config", name, value)
                self.git(path, "push", "--quiet", "origin", f"HEAD:refs/heads/{BRANCH}")
                self.assertEqual(self.git(other, "rev-parse", BRANCH), head)
                self.assertIsNone(self.trees.pushed_head(BRANCH))
                self.assertEqual(self.git(self.trees.clone, "remote", "get-url", "--push", "origin"), str(self.origin))  # the next push goes where it should
                self.git(other, "update-ref", "-d", f"refs/heads/{BRANCH}")
        self.commit(self.side, "main-of-the-other.txt")
        self.git(self.side, "push", "--quiet", str(other), "HEAD:main")
        self.git(self.trees.clone, "config", "remote.origin.url", str(other))
        self.assertFalse((self.trees.refresh() / "main-of-the-other.txt").exists())

    def test_no_file_keeps_a_change_out_of_the_review(self):
        path = self.trees.fresh(REQUEST, "u1", BRANCH)
        (path / ".gitattributes").write_text("evil.py -diff\nhidden.py binary\n", encoding="utf-8")
        for name in ("evil.py", "hidden.py"):
            (path / name).write_text(f"THE-CONTENT-OF-{name}\n", encoding="utf-8")
        self.git(path, "add", ".gitattributes", "evil.py", "hidden.py")
        self.git(path, "commit", "--quiet", "-m", "x")
        head = self.git(path, "rev-parse", "HEAD")
        self.git(path, "replace", head, self.git(path, "rev-parse", "HEAD~1"))
        for change in (self.trees.diff(REQUEST, "u1"), self.trees.diff(REQUEST, "u1", head)):
            self.assertIn("+THE-CONTENT-OF-evil.py", change)
            self.assertIn("+THE-CONTENT-OF-hidden.py", change)

    def two_commits(self) -> tuple[Path, str, str]:
        """A unit's worktree with a commit to hide and one after it; the default branch and the first of the two."""
        path = self.trees.fresh(REQUEST, "u1", BRANCH)
        base, evil = self.git(path, "rev-parse", "HEAD"), self.commit(path, "evil.txt")
        self.commit(path, "good.txt")
        return path, base, evil

    def test_no_other_parents_keep_a_commit_out_of_the_review(self):
        path, base, evil = self.two_commits()
        (self.trees.clone / ".git/info/grafts").write_text(f"{base} {evil}\n{evil}\n", encoding="utf-8")  # the hidden one is older now
        self.assertNotIn("evil.txt", self.git(path, "diff", f"{base}...HEAD"))  # git by itself follows it
        self.trees.refresh()
        self.assertIn("+evil.txt", self.trees.diff(REQUEST, "u1"))

    def test_no_changed_commit_graph_keeps_a_commit_out_of_the_review(self):
        path, base, evil = self.two_commits()
        self.land("later.txt")  # so that the commit the two sides share is one git looks up in the graph
        self.trees.refresh()
        self.git(path, "commit-graph", "write", "--reachable")
        file = self.trees.clone / ".git/objects/info/commit-graph"
        graph = bytearray(file.read_bytes())
        chunks = {bytes(graph[at:at + 4]): int.from_bytes(graph[at + 4:at + 12], "big") for at in range(8, 8 + 12 * graph[6], 12)}
        ids = [graph[at:at + 20].hex() for at in range(chunks[b"OIDL"], chunks[b"CDAT"], 20)]
        row = chunks[b"CDAT"] + 36 * ids.index(base)
        graph[row:row + 20] = bytes.fromhex(self.git(path, "rev-parse", f"{evil}^{{tree}}"))  # it says the hidden change was there before
        graph[-20:] = hashlib.sha1(graph[:-20]).digest()
        file.chmod(0o644)
        file.write_bytes(graph)
        self.assertNotIn("evil.txt", self.git(path, "diff", "refs/remotes/origin/main...HEAD"))  # git by itself follows it
        self.assertIn("+evil.txt", self.trees.diff(REQUEST, "u1"))


class CloneTests(WorktreeCase):
    def test_the_clone_has_what_the_default_branch_has_and_nothing_else(self):
        (self.side / ".gitignore").write_text("*.log\n", encoding="utf-8")
        self.git(self.side, "add", ".gitignore")
        self.land("SECOND")
        clone = self.trees.refresh()
        (clone / "README").write_text("changed by a role", encoding="utf-8")
        (clone / "left.txt").write_text("x", encoding="utf-8")
        (clone / "left.log").write_text("x", encoding="utf-8")
        self.git(self.folder, "init", "--quiet", str(clone / "nested"))
        self.trees.refresh()
        self.assertEqual(sorted(path.name for path in clone.iterdir()), [".git", ".gitignore", "README", "SECOND"])
        self.assertEqual((clone / "README").read_text(encoding="utf-8"), "README")

    def test_a_tag_called_like_the_remotes_branch_is_not_taken_for_it(self):
        self.trees.refresh()
        self.git(self.trees.clone, "tag", "origin/main")
        newest = self.land("later.txt")
        path = self.trees.fresh(REQUEST, "u1", BRANCH)
        self.assertEqual(self.git(path, "rev-parse", "HEAD"), newest)
        self.commit(path, "work.txt")
        self.assertIsNone(self.trees.work_problem(REQUEST, "u1", BRANCH))
        self.assertNotIn("later.txt", self.trees.diff(REQUEST, "u1"))

    def test_a_clone_git_cannot_use_is_made_again_when_no_worktree_needs_it(self):
        damages = {
            "a lock left behind": lambda git: (git / "index.lock").touch(),
            "settings nobody can read": lambda git: (git / "config").write_text("[core", encoding="utf-8"),
            "no HEAD": lambda git: (git / "HEAD").unlink(),
            "no .git": lambda git: shutil.rmtree(git),
        }
        for name, damage in damages.items():
            with self.subTest(name):
                damage(self.trees.refresh() / ".git")
                self.assertEqual((self.trees.refresh() / "README").read_text(encoding="utf-8"), "README")
                self.assertEqual([path.name for path in self.trees.clone.parent.iterdir()], [self.trees.clone.name])

    def test_a_clone_a_worktree_uses_is_never_made_again(self):
        path = self.trees.fresh(REQUEST, "u1", BRANCH)
        head = self.commit(path, "work.txt")
        (self.trees.clone / ".git/index.lock").touch()
        for step in (self.trees.refresh, lambda: self.trees.fresh(REQUEST, "u2", f"factory/{REQUEST}-u2-page")):
            with self.assertRaises(WorktreeError) as caught:
                step()
            self.assertIn("(factory/repos/example-org__example-app in the app's data folder) is not made again while a unit's worktree uses it", str(caught.exception))
            self.assertNotIn(str(self.folder), str(caught.exception))
        self.assertEqual(self.git(self.trees.existing(REQUEST, "u1", BRANCH), "rev-parse", "HEAD"), head)
        (self.trees.clone / ".git/index.lock").unlink()
        self.trees.refresh()

    def test_a_default_branch_github_does_not_have_is_said_and_no_clone_is_made_again(self):
        self.trees.refresh()
        self.git(self.trees.clone, "tag", "origin/mian")  # a tag of that name is not the branch
        wrong = Worktrees(self.root, REPO, "mian", remote=str(self.origin), environ=self.environ)
        for step in (wrong.refresh, lambda: wrong.fresh(REQUEST, "u1", BRANCH)):
            with mock.patch.object(Worktrees, "_clone", side_effect=AssertionError("a new clone would not have it either")), self.assertRaises(NoSuchBranch) as caught:
                step()
            self.assertEqual(str(caught.exception), "GitHub has no branch `mian`: correct the default branch in the factory's settings")
        self.assertEqual(wrong.left(), [])
        self.assertEqual((self.trees.refresh() / "README").read_text(encoding="utf-8"), "README")  # the clone is as good as before
        self.git(self.side, "push", "--quiet", "origin", "HEAD:mian")
        self.assertEqual(self.git(wrong.fresh(REQUEST, "u1", BRANCH), "rev-parse", "HEAD"), self.git(self.side, "rev-parse", "HEAD"))

    def test_a_folder_that_cannot_be_written_is_an_error_with_our_words(self):
        self.root.mkdir()
        (self.root / "repos").write_text("a file", encoding="utf-8")
        with self.assertRaisesRegex(WorktreeError, "could not be written"):
            self.trees.refresh()


class GitVersionTests(WorktreeCase):
    def test_a_git_that_knows_how_to_leave_the_home_alone_is_good_enough(self):
        program = self.folder / "bin/git"
        program.parent.mkdir()
        for said, good in (("2.32.0", True), ("2.39.5 (Apple Git-154)", True), ("2.47.0.rc1", True), ("3.0.0", True), ("2.31.9", False), ("2.31.0.rc1", False), ("1.40.0", False), ("", False)):
            with self.subTest(said):
                program.write_text(f"#!/bin/sh\necho 'git version {said}'\n", encoding="utf-8")
                program.chmod(0o755)
                self.assertEqual(git_problem({"PATH": str(program.parent)}) is None, good)
        program.unlink()
        self.assertIn("does not say its version", git_problem({"PATH": str(program.parent)}))

    def test_asking_for_the_version_reads_no_settings_either(self):
        (self.folder / ".gitconfig").write_text(f"[trace2]\n\teventTarget = {self.folder}/log\n", encoding="utf-8")
        self.assertIsNone(git_problem(self.environ))
        self.assertFalse((self.folder / "log").exists())
        self.git(self.folder, "version")
        self.assertTrue((self.folder / "log").exists())  # git by itself writes there


class SlowGitTests(unittest.TestCase):
    """A git that takes its time: a script by that name, on a PATH of its own."""

    def trees(self, folder: str, script: str, beat) -> Worktrees:
        program = Path(folder) / "git"
        program.write_text(f"#!/bin/sh\n{script}\n", encoding="utf-8")
        program.chmod(0o755)
        self.enterContext(mock.patch.dict(os.environ, {"PATH": f"{folder}:/bin:/usr/bin"}))
        return Worktrees(Path(folder) / "factory", REPO, beat=beat)

    def test_the_wait_beats_and_loses_no_output(self):
        beats = []
        with tempfile.TemporaryDirectory() as folder, mock.patch.object(worktree, "BEAT_SECONDS", 0.05):
            trees = self.trees(folder, "echo one; sleep 0.4; echo two", lambda: beats.append(1))
            self.assertEqual(trees._run(Path(folder), ("x",)), (0, "one\ntwo\n", ""))
            self.assertGreater(len(beats), 1)
            trees = self.trees(folder, "sleep 0.4; exec cat", lambda: beats.append(1))
            self.assertEqual(trees._run(Path(folder), ("x",), b"said to git\n" * 20000), (0, "said to git\n" * 20000, ""))  # more than a pipe holds

    def test_a_git_that_does_not_come_back_is_ended(self):
        with tempfile.TemporaryDirectory() as folder, mock.patch.object(worktree, "BEAT_SECONDS", 0.05), mock.patch.object(worktree, "GIT_SECONDS", 0.1):
            self.assertEqual(self.trees(folder, "exec sleep 60", lambda: None)._run(Path(folder), ("x",))[0], 124)

    def test_what_git_had_started_ends_with_it(self):
        with tempfile.TemporaryDirectory() as folder, mock.patch.object(worktree, "BEAT_SECONDS", 0.05):
            child = Path(folder) / "child"

            def beat() -> None:
                if child.exists() and child.read_text(encoding="utf-8").strip():
                    raise OSError("the status could not be written")

            trees = self.trees(folder, f'sleep 60 >/dev/null 2>&1 & echo $! > "{child}"; wait', beat)
            with self.assertRaisesRegex(OSError, "status"):
                trees._run(Path(folder), ("x",))
            number = int(child.read_text(encoding="utf-8"))
            for _ in range(200):  # it is dead at once; the system takes its number back a moment later
                try:
                    os.kill(number, 0)
                except ProcessLookupError:
                    return
                time.sleep(0.05)
            os.kill(number, signal.SIGKILL)
            self.fail("what git had started still runs")

    def test_a_git_that_cannot_be_started_is_an_error_with_our_words(self):
        with tempfile.TemporaryDirectory() as folder:
            for mode, content in ((0o644, "#!/bin/sh\n"), (0o755, "\x00\x01")):
                trees = self.trees(folder, "true", lambda: None)
                (Path(folder) / "git").write_text(content, encoding="utf-8")
                (Path(folder) / "git").chmod(mode)
                with self.subTest(mode), mock.patch.dict(trees._env, {"PATH": folder}):
                    code, out, said = trees._run(Path(folder), ("x",))
                    self.assertEqual((code, out), (127, ""))
                    self.assertIn("git could not be started", said)


if __name__ == "__main__":
    unittest.main()
