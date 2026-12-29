"""The factory's copy of the repository and the folders of the roles, on small repositories in a temporary folder. No network."""
from __future__ import annotations

import base64
import contextlib
import fcntl
import functools
import hashlib
import http.server
import json
import os
import re
import resource
import shutil
import signal
import stat
import subprocess
import tempfile
import threading
import time
import unittest
import zlib
from pathlib import Path
from unittest import mock

import backend_path  # noqa: F401

from factory import worktree
from factory.worktree import NoSuchBranch, NotPlaced, Worktrees, WorktreeError, _points_at, drop, git_problem, in_place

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
        self.warned: list[str] = []
        self.trees = Worktrees(self.root, REPO, remote=str(self.origin), environ=self.environ, warn=self.warned.append)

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

    def pushed_unit(self) -> tuple[Path, str]:
        """A unit's worktree with one commit, `work.txt`, that is on GitHub too."""
        path = self.trees.fresh(REQUEST, "u1", BRANCH)
        head = self.commit(path, "work.txt")
        self.git(path, "push", "--quiet", "origin", BRANCH)
        return path, head

    def all_of(self, folder: Path) -> dict:
        return {str(path.relative_to(folder)): path.read_bytes() for path in sorted(folder.rglob("*")) if path.is_file()}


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

    def test_a_role_that_reads_reads_on_when_the_folder_is_made_anew(self):
        before = os.open(self.trees.refresh(), os.O_RDONLY)
        self.addCleanup(os.close, before)
        self.land("later.txt")
        self.assertTrue((self.trees.refresh() / "later.txt").exists())
        self.assertEqual(sorted(os.listdir(before)), [".git", "README"])
        self.trees.fresh(REQUEST, "u1", BRANCH)
        self.trees.remove(REQUEST, "u1")
        self.assertEqual(sorted(os.listdir(before)), [".git", "README"])
        self.trees.refresh()
        self.assertEqual(len(list((self.root / "gone").iterdir())), 1)  # the first one is deleted; the second still may be read
        self.assertEqual(self.warned, [])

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

    def test_commits_of_the_default_branch_are_no_work_of_the_unit(self):
        """The role fetched them itself: the factory's copy does not know them yet."""
        path = self.trees.fresh(REQUEST, "u1", BRANCH)
        newest = self.land("later.txt")
        self.git(path, "fetch", "--quiet", "origin")
        self.git(path, "merge", "--quiet", "--ff-only", "origin/main")
        self.assertEqual(self.git(path, "rev-parse", "HEAD"), newest)
        self.assertEqual(self.trees.work_problem(REQUEST, "u1", BRANCH), "the branch has no commit of its own")
        self.commit(path, "work.txt")
        self.assertIsNone(self.trees.work_problem(REQUEST, "u1", BRANCH))
        self.git(path, "update-ref", "refs/remotes/origin/main", "HEAD")  # a role that says so hides its own work, and no more
        self.assertEqual(self.trees.work_problem(REQUEST, "u1", BRANCH), "the branch has no commit of its own")
        self.assertIn("+work.txt", self.trees.diff(REQUEST, "u1"))

    def test_a_branch_is_found_wherever_git_keeps_it(self):
        path = self.trees.fresh(REQUEST, "u1", BRANCH)
        self.commit(path, "work.txt")
        self.git(path, "gc", "--quiet")
        self.assertFalse((path / ".git/refs/heads" / BRANCH).exists())  # it is in `packed-refs` now
        self.assertIsNone(self.trees.work_problem(REQUEST, "u1", BRANCH))
        self.commit(path, "more.txt")  # and in both, with the older one there
        self.assertIn("+more.txt", self.trees.diff(REQUEST, "u1"))

    def test_a_role_fetches_the_two_branches_it_needs(self):
        path, _head = self.pushed_unit()
        self.git(self.side, "push", "--quiet", "origin", "HEAD:refs/heads/somebody-elses", "HEAD:refs/heads/factory/req-0123456789ab-u2-page")
        self.git(self.trees.path(REQUEST, "u1"), "update-ref", "-d", f"refs/remotes/origin/{BRANCH}")
        self.git(path, "fetch", "--quiet", "origin")
        self.assertEqual(self.git(path, "for-each-ref", "--format=%(refname)", "refs/remotes").split(), ["refs/remotes/origin/HEAD", f"refs/remotes/origin/{BRANCH}", "refs/remotes/origin/main"])
        other = self.trees.fresh(REQUEST, "u3", f"factory/{REQUEST}-u3-page")
        self.git(other, "fetch", "--quiet", "origin")  # nothing of this unit is there yet, and that is no error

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
        with self.assertRaisesRegex(WorktreeError, "a link stands"):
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
        for step in (self.trees.refresh, lambda: self.trees.fresh(REQUEST, "u1", BRANCH)):
            with self.assertRaises(WorktreeError) as caught:
                step()
            self.assertEqual(str(caught.exception), "the repository could not be fetched")
            self.assertIn("origin.git", caught.exception.note)
        self.assertTrue((self.trees.clone / "README").exists())  # the folder that is there stays

    def test_while_github_does_not_answer_the_work_that_is_there_is_still_looked_at(self):
        path, head = self.pushed_unit()
        away = self.folder / "away.git"
        self.origin.rename(away)
        for step in (self.trees.refresh, lambda: self.trees.diff(REQUEST, "u1"), lambda: self.trees.diff(REQUEST, "u1", head), lambda: self.trees.pushed_head(BRANCH)):
            self.assertRaises(WorktreeError, step)
            self.assertIsNone(self.trees.work_problem(REQUEST, "u1", BRANCH))
        self.commit(path, "more.txt")
        self.assertIsNone(self.trees.work_problem(REQUEST, "u1", BRANCH))
        (path / "loose.txt").write_text("x", encoding="utf-8")
        self.assertEqual(self.trees.work_problem(REQUEST, "u1", BRANCH), "the worktree has changes that are not committed")
        away.rename(self.origin)
        self.assertIn("+more.txt", self.trees.diff(REQUEST, "u1"))

    def test_a_copy_that_cannot_be_made_again_is_kept(self):
        """GitHub answers the question and not the fetch, twice."""
        _path, head = self.pushed_unit()
        newest = self.land("later.txt")
        before = self.all_of(self.trees._copy)
        self.origin.rename(self.folder / "away.git")
        with mock.patch.object(self.trees, "_asked", lambda branch, failed: newest), self.assertRaises(WorktreeError) as caught:
            self.trees.refresh()
        self.assertEqual(
            str(caught.exception),
            "the repository could not be fetched; the factory's copy of it (in factory/record/git in the app's data folder) could not be made again either",
        )
        self.assertEqual({name: content for name, content in self.all_of(self.trees._copy).items() if name != "FETCH_HEAD"}, {name: content for name, content in before.items() if name != "FETCH_HEAD"})
        self.assertIsNone(self.trees.work_problem(REQUEST, "u1", BRANCH))

    def test_what_a_process_that_was_killed_left_half_made_stops_nothing(self):
        making = self.root / "record/git/making"
        for name in ("new/.git/partial", "copy/new/partial", "copy/old/partial", "look/index.lock"):
            (making / name).parent.mkdir(parents=True, exist_ok=True)
            (making / name).write_text("x", encoding="utf-8")
        self.assertEqual(sorted(one.name for one in self.trees.refresh().iterdir()), [".git", "README"])
        self.commit(self.trees.fresh(REQUEST, "u1", BRANCH), "work.txt")
        self.assertIsNone(self.trees.work_problem(REQUEST, "u1", BRANCH))
        self.assertEqual([one.name for one in making.rglob("partial")], [])

    def test_neither_the_token_nor_a_git_variable_of_the_caller_reaches_git(self):
        trees = Worktrees(self.root, REPO, environ={"PATH": "/bin", "GIT_DIR": "/elsewhere", "AHK_FACTORY_GITHUB_TOKEN": "x"})
        self.assertEqual({name for name in trees._env if not name.startswith("GIT_")}, {"PATH", "HOME", "LC_ALL", "AHK_OWNERS_HOME", "AHK_OWNERS_CONFIG_HOME"})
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

        def refresh() -> None:
            self.trees.refresh()

        def fresh() -> None:
            self.trees.fresh(REQUEST, "u1", BRANCH)

        clone, unit = self.trees.clone, self.trees.folder / REQUEST / "u1"
        places = {
            "the folder for reading": (clone, "", refresh), "the folder around it": (clone.parent, "", refresh), "itself": (clone, "itself", refresh),
            "the worktrees": (self.trees.folder, "", fresh), "the request's worktrees": (unit.parent, "", fresh), "the unit's worktree": (unit, "", fresh),
            "the folder for what is taken away": (self.root / "gone", "", fresh), "the same, for reading": (self.root / "gone", "", refresh),
            "the unit's .git": (unit / ".git", ".git", None), "its branches": (unit / ".git/refs", ".git/refs", None), "its objects": (unit / ".git/objects", ".git/objects", None),
        }
        for name, (place, to, says_no) in places.items():
            with self.subTest(name):
                shutil.rmtree(self.root, ignore_errors=True)
                shutil.rmtree(self.folder / "mine", ignore_errors=True)
                mine = self.owners()
                (mine / clone.name).mkdir()
                (mine / clone.name / "keep.txt").write_text("keep", encoding="utf-8")
                before = self.all_of(mine)
                self.trees.refresh()
                self.trees.fresh(REQUEST, "u1", BRANCH)
                link(place, clone if to == "itself" else mine / to)
                self.every_step()
                self.assertEqual(self.all_of(mine), before)
                if says_no:
                    with self.assertRaises(WorktreeError):
                        says_no()

    def test_a_link_that_is_put_there_after_the_look_is_not_followed(self):
        """A role can change its folders between any two steps of this process. Here every look says that all is in place."""
        outside, inbox = self.folder / "outside", self.root / "record/inbox"
        for request in ("", REQUEST):
            for unit in ("u1", "u2", self.trees.clone.name):
                (outside / request / unit).mkdir(parents=True)
                (outside / request / unit / "keep.txt").write_text("keep", encoding="utf-8")
        before = self.all_of(outside)
        inbox.mkdir(parents=True)
        outside.chmod(0o755)
        reading = f"checkouts/{self.trees.clone.name}"
        for to, places in ((outside, ("worktrees", f"worktrees/{REQUEST}", f"worktrees/{REQUEST}/u1", "checkouts", reading, "gone")), (inbox, (f"worktrees/{REQUEST}", "checkouts"))):
            for place in places:
                with self.subTest(to=to.name, place=place):
                    self.trees.refresh()
                    self.trees.fresh(REQUEST, "u1", BRANCH)
                    (self.root / place).rename(self.folder / "aside")
                    (self.root / place).symlink_to(to)
                    with mock.patch.object(worktree, "in_place", lambda path: True):
                        for step in (
                            (self.trees.refresh,) if place.startswith("checkouts") else (
                                lambda: self.trees.remove(REQUEST, "u1"), lambda: self.trees.fresh(REQUEST, "u1", BRANCH), lambda: self.trees.fresh(REQUEST, "u2", f"factory/{REQUEST}-u2-page"),
                            )
                        ):
                            with contextlib.suppress(WorktreeError):
                                step()
                    self.assertEqual((self.all_of(outside), list(inbox.iterdir()), stat.S_IMODE(outside.stat().st_mode)), (before, [], 0o755))
                    drop(self.root / place)
                    (self.folder / "aside").rename(self.root / place)
                    self.trees.remove(REQUEST, "u1")

    def test_no_link_deep_in_a_units_git_is_written_through(self):
        path, head = self.pushed_unit()
        self.git(path, "fetch", "--quiet")
        for place in ("FETCH_HEAD", "logs/HEAD", "logs/refs/remotes/origin/main", "refs/remotes/origin", "logs", "refs/heads/factory", "info/x/y", "objects/pack", "objects/ab", "index", "HEAD"):
            with self.subTest(place):
                self.land(f"later-{place.replace('/', '-')}")  # so that a fetch has something to write
                spot, aside = path / ".git" / place, self.folder / "aside"
                theirs = self.folder / "theirs"
                theirs.mkdir()
                (theirs / "keep.txt").write_text("keep", encoding="utf-8")
                there = os.path.lexists(spot)
                if there:
                    spot.rename(aside)
                spot.parent.mkdir(parents=True, exist_ok=True)
                spot.symlink_to(theirs / "keep.txt" if aside.is_file() else theirs)
                self.trees.refresh()
                self.trees.fresh(REQUEST, "u2", f"factory/{REQUEST}-u2-page")  # another unit goes on
                self.assertEqual(self.trees.pushed_head(BRANCH), head)
                self.assertIn("+work.txt", self.trees.diff(REQUEST, "u1", head))
                for step in (lambda: self.trees.work_problem(REQUEST, "u1", BRANCH), lambda: self.trees.diff(REQUEST, "u1"), lambda: self.trees.existing(REQUEST, "u1", BRANCH)):
                    with contextlib.suppress(WorktreeError):
                        step()
                self.assertEqual(self.all_of(theirs), {"keep.txt": b"keep"})
                spot.unlink()
                if there:
                    aside.rename(spot)
                shutil.rmtree(theirs)
        self.assertIn("+work.txt", self.trees.diff(REQUEST, "u1"))

    def test_a_hook_in_a_roles_folder_stops_nothing(self):
        """As a tool a role ran leaves them, a link or a program. The person's own template puts none there."""
        hook = self.folder / "hook.sh"
        hook.write_text(f"#!/bin/sh\ntouch '{self.folder}/ran-hook'\nexit 1\n", encoding="utf-8")
        hook.chmod(0o755)
        names = ("post-checkout", "reference-transaction", "pre-push", "post-index-change")
        template = self.folder / "template/hooks"
        template.mkdir(parents=True)
        for name in names:
            (template / name).symlink_to(hook)
        self.git(self.folder, "config", "--global", "init.templateDir", str(template.parent))
        path = self.trees.fresh(REQUEST, "u1", BRANCH)
        for folder in (self.trees.refresh(), path):
            self.assertFalse((folder / ".git/hooks").exists())
        head = self.commit(path, "work.txt")
        for folder in (self.trees.clone, path):
            shutil.copytree(template, folder / ".git/hooks", symlinks=folder == path)
        self.land("later.txt")
        self.assertTrue((self.trees.refresh() / "later.txt").exists())
        self.assertIn("+work.txt", self.trees.diff(REQUEST, "u1"))
        self.assertIsNone(self.trees.work_problem(REQUEST, "u1", BRANCH))
        self.assertFalse((self.folder / "ran-hook").exists())
        self.assertEqual(self.git(path, "rev-parse", "HEAD"), head)

    def test_no_name_a_role_can_choose_is_in_a_message(self):
        """The reason goes to GitHub and to the page."""
        path = self.trees.fresh(REQUEST, "u1", BRANCH)
        self.commit(path, "work.txt")
        for name in ("a\u202e @someone\nREADY", "gh" + "p_" + "a1B2" * 9, "someone@example.com", "x" * 200):
            with self.subTest(name):
                (path / ".git/HEAD").write_text(f"ref: refs/heads/{name}\n", encoding="utf-8")
                self.assertEqual(self.trees.work_problem(REQUEST, "u1", BRANCH), "the unit's worktree is not on the unit's branch")
                with self.assertRaises(WorktreeError) as caught:
                    self.trees.diff(REQUEST, "u1")
                self.assertEqual((str(caught.exception), caught.exception.note), ("the branch is not the unit's own", ""))
        (path / ".git").rename(self.folder / "their.git")
        (path / ".git").write_text(f"gitdir: {self.folder}/their.git\n", encoding="utf-8")
        self.assertEqual(self.trees.work_problem(REQUEST, "u1", BRANCH), "the unit's worktree is not there any more")

    def test_a_units_git_that_is_damaged_is_an_error_and_not_waited_for(self):
        path = self.trees.fresh(REQUEST, "u1", BRANCH)
        self.commit(path, "work.txt")
        git, branch = path / ".git", f"refs/heads/{BRANCH}"
        whole = self.folder / "whole.git"
        shutil.copytree(git, whole)

        def pipe(name: str) -> None:
            if (git / name).is_dir():
                shutil.rmtree(git / name)
            (git / name).unlink(missing_ok=True)
            os.mkfifo(git / name)

        def says(name: str, content: str) -> None:
            (git / name).write_text(content, encoding="utf-8")

        gone, elsewhere, unread = "the unit's worktree is not there any more", "the unit's worktree is not on the unit's branch", "the unit's commits could not be read"
        for name, damage, problem in (
            ("no .git", lambda: shutil.rmtree(git), gone), ("a pipe for it", lambda: pipe("."), gone),
            ("no HEAD", lambda: (git / "HEAD").unlink(), elsewhere), ("a pipe for HEAD", lambda: pipe("HEAD"), elsewhere), ("a long HEAD", lambda: says("HEAD", f"ref: {branch}\n" * 40000), elsewhere),
            ("no branch", lambda: (git / branch).unlink(), unread), ("a pipe for the branch", lambda: pipe(branch), unread), ("a pipe for all branches", lambda: (pipe(branch), pipe("packed-refs")), unread),
            ("an option for a commit", lambda: says(branch, "--output=x\n"), unread), ("a commit nobody has", lambda: says(branch, "1" * 40 + "\n"), unread), ("no objects", lambda: shutil.rmtree(git / "objects"), unread),
        ):
            with self.subTest(name), mock.patch.multiple(worktree, GIT_SECONDS=20, BEAT_SECONDS=1):
                if name == "a pipe for it":
                    shutil.rmtree(git)
                    os.mkfifo(git)
                else:
                    damage()
                try:
                    said = self.trees.work_problem(REQUEST, "u1", BRANCH)
                except WorktreeError as error:
                    said = str(error)
                self.assertEqual(said, problem)
                with self.assertRaises(WorktreeError):
                    self.trees.diff(REQUEST, "u1")
                drop(git) if git.is_dir() else git.unlink(missing_ok=True)
                shutil.copytree(whole, git)
        self.assertIsNone(self.trees.work_problem(REQUEST, "u1", BRANCH))

    def test_a_worktree_that_points_at_another_repository_is_not_the_units(self):
        mine = self.owners()
        path = self.trees.fresh(REQUEST, "u1", BRANCH)
        self.git(mine, "switch", "--quiet", "-c", BRANCH)  # it even is on a branch of that name
        self.git(mine, "worktree", "add", "--quiet", "--detach", str(self.folder / "u1"))
        before = self.all_of(mine)
        for name, says in (("the repository", f"{mine}/.git"), ("a worktree of it", f"{mine}/.git/worktrees/u1"), ("a link to it", None)):
            with self.subTest(name):
                drop(path / ".git")
                (path / ".git").write_text(f"gitdir: {says}\n", encoding="utf-8") if says else (path / ".git").symlink_to(mine / ".git")
                self.assertEqual(self.trees.work_problem(REQUEST, "u1", BRANCH), "the unit's worktree is not there any more")
                with self.assertRaisesRegex(WorktreeError, "not there any more"):
                    self.trees.diff(REQUEST, "u1")
                self.assertEqual(self.all_of(mine), before)
        self.every_step()  # the last one takes the folder away: it stands where the factory made one
        self.assertFalse(path.exists())
        self.assertEqual(self.all_of(mine), before)

    def test_the_worktree_of_another_unit_is_not_the_units(self):
        first = self.trees.fresh(REQUEST, "u1", BRANCH)
        head, other = self.commit(first, "work.txt"), f"factory/{REQUEST}-u2-page"
        self.git(first, "push", "--quiet", "origin", BRANCH)
        second = first.with_name("u2")
        for name, put in {"a link": lambda: second.symlink_to(first), "a copy": lambda: shutil.copytree(first, second)}.items():
            with self.subTest(name):
                put()
                for step in (lambda: self.trees.diff(REQUEST, "u2"), lambda: self.trees.diff(REQUEST, "u2", head), lambda: self.trees.remove(REQUEST, "u2"), lambda: self.trees.fresh(REQUEST, "u2", other)):
                    with self.assertRaises(WorktreeError):
                        step()
                self.assertTrue((first / "work.txt").exists() and os.path.lexists(second))
                drop(second)
        self.assertIn("+work.txt", self.trees.diff(REQUEST, "u1"))
        self.trees.fresh(REQUEST, "u2", other)  # and a real one that a link or a copy takes the place of
        second.rename(second.with_name("moved"))
        second.symlink_to(first)
        for step in (lambda: self.trees.diff(REQUEST, "u2"), lambda: self.trees.remove(REQUEST, "u2")):
            with self.assertRaises(WorktreeError):
                step()
        self.assertTrue((first / "work.txt").exists())
        second.unlink()
        shutil.copytree(first, second)
        self.assertEqual(self.trees.work_problem(REQUEST, "u2", other), "the unit's worktree is not on the unit's branch")
        with self.assertRaisesRegex(WorktreeError, "not the unit's own"):
            self.trees.diff(REQUEST, "u2")

    def test_a_folder_that_says_it_is_part_of_another_repository_changes_nothing_there(self):
        """`.git/commondir` sends git to another repository, without a link."""
        mine = self.owners()
        path = self.trees.fresh(REQUEST, "u1", BRANCH)
        self.commit(path, "work.txt")
        self.trees.refresh()
        before = self.all_of(mine)
        for folder in (self.trees.clone, path):
            (folder / ".git/commondir").write_text(f"{mine}/.git\n", encoding="utf-8")
        self.land("later.txt")
        self.assertIsNone(self.trees.work_problem(REQUEST, "u1", BRANCH))
        self.assertIn("+work.txt", self.trees.diff(REQUEST, "u1"))
        self.assertTrue((self.trees.refresh() / "later.txt").exists())
        self.assertFalse((self.trees.clone / ".git/commondir").exists())
        self.assertEqual(self.all_of(mine), before)

    def test_what_is_taken_away_takes_nothing_with_it_that_a_link_names(self):
        mine = self.owners()
        path = self.trees.fresh(REQUEST, "u1", BRANCH)
        (mine / "closed").mkdir()
        (mine / "closed/keep.txt").write_text("keep", encoding="utf-8")
        (mine / "closed").chmod(0o555)
        before = self.all_of(mine)
        (path / "deep/er").mkdir(parents=True)
        for name, to in (("all", mine), ("deep/closed", mine / "closed"), ("deep/er/one", mine / "README"), ("nowhere", self.folder / "nowhere")):
            (path / name).symlink_to(to)
        os.link(mine / "new.txt", path / "the-same-file")
        (self.root / "gone/a-link").symlink_to(mine)
        self.assertTrue(self.trees.remove(REQUEST, "u1"))
        self.trees.refresh()
        self.assertEqual((list((self.root / "gone").iterdir()), self.warned), ([], []))
        self.assertEqual(self.all_of(mine), before)
        self.assertEqual((mine / "closed").stat().st_mode & 0o777, 0o555)

    def test_a_folder_a_tool_made_read_only_is_taken_away(self):
        """Go keeps what it fetched like this."""
        path = self.trees.fresh(REQUEST, "u1", BRANCH)
        for folder in (path / "cache/mod/deep", self.trees.refresh() / "cache/mod"):
            folder.mkdir(parents=True)
            (folder / "x").write_text("x", encoding="utf-8")
            for one in (folder, folder.parent, folder.parent.parent):
                one.chmod(0o555)
        self.assertTrue(self.trees.remove(REQUEST, "u1"))
        self.assertEqual(sorted(one.name for one in self.trees.refresh().iterdir()), [".git", "README"])
        self.trees.refresh()
        self.trees.fresh("req-0123456789ac", "u1", "factory/req-0123456789ac-u1-x")
        self.assertEqual(self.warned, [])
        self.assertEqual(len(list((self.root / "gone").iterdir())), 1)  # the last folder for reading, for whoever still reads it

    @unittest.skipIf(os.geteuid() == 0, "root may delete everything")
    def test_a_folder_nobody_can_delete_stops_nothing_else(self):
        path, clone = self.trees.fresh(REQUEST, "u1", BRANCH), self.trees.refresh()
        for folder in (path, clone):
            (folder / "stuck").mkdir()
            (folder / "stuck/x").write_text("x", encoding="utf-8")
            (folder / "stuck").chmod(0)

        def open_again() -> None:
            for stuck in (self.root / "gone").glob("*/stuck"):
                stuck.chmod(0o700)

        self.addCleanup(open_again)
        self.assertTrue(self.trees.remove(REQUEST, "u1"))
        self.assertEqual((self.trees.left(), len(self.warned)), ([], 1))
        self.assertIn("factory/gone", self.warned[0])
        for number in (1, 2):
            self.assertEqual(sorted(one.name for one in self.trees.refresh().iterdir()), [".git", "README"])
        self.assertEqual([line.split(". ")[0] for line in self.warned[1:]], [f"old folders of roles that could not be deleted: {count}" for count in (1, 2)])
        self.assertNotIn(str(self.folder), " ".join(self.warned))
        # What could go is gone, but for the last folder for reading.
        self.assertEqual(sorted(one.name for one in (self.root / "gone").glob("*/*")), [".git", "README", "stuck", "stuck"])
        for request in (REQUEST, "req-0123456789ac"):
            other = f"factory/{request}-u1-x"
            self.commit(self.trees.fresh(request, "u1", other), "work.txt")
            self.assertIsNone(self.trees.work_problem(request, "u1", other))

    def test_a_damaged_clone_is_not_taken_for_the_checkout_around_it(self):
        # The data folder of an app that is developed lies in the owner's own checkout, and git looks upwards.
        mine = self.owners()
        for live in (False, True):
            with self.subTest(live=live):
                self.trees = Worktrees(mine / f"data-{live}/factory", REPO, remote=str(self.origin), environ=self.environ)
                if live:
                    self.trees.fresh(REQUEST, "u1", BRANCH)
                self.trees.refresh()
                for git in (self.trees.clone / ".git", self.trees._copy, *([self.trees.path(REQUEST, "u1") / ".git"] if live else [])):
                    (git / "HEAD").unlink()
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
        """Whatever it lays in the folders it can write in: settings, hooks, and what sends git to settings elsewhere."""
        (self.side / ".gitattributes").write_text("*.txt filter=f diff=d merge=m\n", encoding="utf-8")
        self.git(self.side, "add", ".gitattributes")
        self.land("other.txt")
        path = self.trees.fresh(REQUEST, "u1", BRANCH)
        self.commit(path, "work.txt")
        plain = self.trees.diff(REQUEST, "u1")
        (path / "work.txt").write_text("changed", encoding="utf-8")  # so that git has to look at it
        settings = "".join(f"[{part}]\n\t{name} = {self.program(name, says)}\n" for part, name, says in (
            ("core", "fsmonitor", ""), ("core", "sshCommand", ""), ("core", "pager", "cat"), ("core", "askPass", ""), ("core", "alternateRefsCommand", ""), ("diff", "external", ""),
            ('diff "d"', "textconv", 'cat "$1"'), ('diff "d"', "command", ""), ('filter "f"', "smudge", "cat"), ('filter "f"', "clean", "cat"), ('merge "m"', "driver", ""),
            ("uploadpack", "packObjectsHook", 'exec "$@"'), ("gc", "recentObjectsHook", ""), ("credential", "helper", ""), ('remote "origin"', "uploadpack", 'exec git-upload-pack "$@"'),
        )) + f'[gc]\n\tauto = 1\n[protocol "ext"]\n\tallow = always\n[url "ext::{self.program("address")} "]\n\tinsteadOf = {self.origin}\n\tinsteadOf = {self.trees._copy}\n'
        theirs = self.folder / "theirs.git"
        shutil.copytree(path / ".git", theirs)
        with open(theirs / "config", "a", encoding="utf-8") as file:
            file.write(settings)

        def config(git: Path) -> None:
            shutil.copy(theirs / "config", git / "config")

        def hooks(git: Path) -> None:
            for hook in ("post-checkout", "reference-transaction", "post-index-change", "pre-auto-gc"):
                (git / "hooks").mkdir(exist_ok=True)
                shutil.copy(self.program(f"hook-{hook}"), git / "hooks" / hook)

        def of_the_worktree(git: Path) -> None:
            (git / "config").write_text("[extensions]\n\tworktreeConfig = true\n", encoding="utf-8")
            (git / "config.worktree").write_text(settings, encoding="utf-8")

        def by_a_file(git: Path) -> None:
            shutil.rmtree(git)
            git.write_text(f"gitdir: {theirs}\n", encoding="utf-8")

        ways = {
            "its settings": config, "hooks": hooks, "settings of the worktree": of_the_worktree, "a .git that is a file": by_a_file,
            "settings that are taken in": lambda git: (git / "config").write_text(f"[include]\n\tpath = {theirs}/config\n", encoding="utf-8"),
            "another repository's settings": lambda git: (git / "commondir").write_text(f"{theirs}\n", encoding="utf-8"),
            "other objects": lambda git: ((git / "objects/info").mkdir(exist_ok=True), (git / "objects/info/alternates").write_text(f"{self.origin}/objects\n", encoding="utf-8"), config(git)),
            "a repository around it": lambda git: (self.root / ".git").exists() or shutil.copytree(theirs, self.root / ".git"),
        }
        whole = self.folder / "whole.git"
        shutil.copytree(path / ".git", whole)
        for name, lay in ways.items():
            with self.subTest(name):
                self.trees.refresh()
                for git in (self.trees.clone / ".git", path / ".git"):
                    lay(git)
                for made in self.folder.glob("ran-*"):
                    made.unlink()
                if name == "a .git that is a file":  # it says that it is another's, so there is nothing to read
                    self.assertEqual(self.trees.work_problem(REQUEST, "u1", BRANCH), "the unit's worktree is not there any more")
                else:
                    self.assertEqual(self.every_step(), plain)
                    self.assertEqual(self.trees.work_problem(REQUEST, "u1", BRANCH), "the worktree has changes that are not committed")
                self.assertEqual(self.ran(), [])
                drop(path / ".git")
                shutil.copytree(whole, path / ".git")
        config(path / ".git")
        subprocess.run(["git", "-C", str(path), "fetch", "origin"], env=self.environ, capture_output=True, check=False)
        subprocess.run(["git", "-C", str(path), "diff"], env=self.environ, capture_output=True, check=False)
        self.assertLessEqual({"ran-address", "ran-command", "ran-fsmonitor"}, set(self.ran()))  # git by itself runs them

    def as_if_read(self) -> None:
        """git goes by the home's settings here. The tests that say so are about what each call switches off by itself."""
        del self.trees._env["GIT_CONFIG_GLOBAL"]
        self.trees._env["HOME"] = str(self.folder)

    def without(self, *names: str):
        """The factory's git as it would be if these variables were not set."""
        start = subprocess.Popen

        def popen(args, **how):
            how["env"] = {name: value for name, value in how["env"].items() if name not in names}
            return start(args, **how)

        return mock.patch.object(worktree.subprocess, "Popen", popen)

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
        (path / ".git/objects/info").mkdir(exist_ok=True)
        (path / ".git/objects/info/alternates").write_text(f"{self.origin}/objects\n", encoding="utf-8")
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
            ("a program for the clone's alternates", home, f'[core]\n\talternateRefsCommand = {runs("alternates")}\n', False),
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
                    with mock.patch.dict(self.trees._env, HOME=str(self.folder)), self.without("GIT_CONFIG_GLOBAL", "GIT_CONFIG_NOSYSTEM", "GIT_ALLOW_PROTOCOL"), contextlib.suppress(WorktreeError):
                        self.every_step()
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
        self.git(self.folder, "clone", "--quiet", str(self.origin), str(self.folder / "by-hand"))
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

    def test_each_call_has_its_one_transport_whatever_a_setting_says(self):
        self.assertEqual(Worktrees(self.root, REPO, environ=self.environ)._transport, "https")
        address = "https://example.invalid/app.git"  # there is no such place; with these settings nothing is asked of it
        self.trees.refresh()
        self.as_if_read()
        trees = Worktrees(self.root, REPO, remote=address, environ=self.environ)
        del trees._env["GIT_CONFIG_GLOBAL"]
        trees._env["HOME"] = str(self.folder)
        newest = self.git(self.side, "rev-parse", "HEAD")
        home = self.folder / ".gitconfig"
        for kind, other in (("file", f"file://{self.origin}"), ("ext", f"ext::{self.program('ext', 'exit 1')} "), ("ssh", "ssh://x.invalid/")):
            for what, of, step in (
                ("a question to GitHub", address, lambda: trees.pushed_head(BRANCH)), ("a fetch from GitHub", address, lambda: trees._fetch(trees._copy, "1" * 40)),
                ("a folder for a role", self.trees._copy, lambda: self.trees._hand_out(self.trees.clone)),
            ):
                if kind == "file" and what == "a folder for a role":
                    continue  # that one does go by this transport
                with self.subTest(kind=kind, what=what):
                    home.write_text(
                        f'[protocol]\n\tallow = always\n[protocol "{kind}"]\n\tallow = always\n[url "{other}"]\n\tinsteadOf = {of}\n'
                        f'[remote "{of}"]\n\turl = {of}\n\tuploadpack = {self.program("uploadpack", "exit 1")}\n[core]\n\tsshCommand = {self.program("ssh", "exit 1")}\n', encoding="utf-8",
                    )
                    with self.assertRaises(WorktreeError) as caught:
                        step()
                    self.assertIn(f"transport '{kind}' not allowed", caught.exception.note)
                    self.assertEqual(self.ran(), [])
                    with self.without("GIT_ALLOW_PROTOCOL"), self.assertRaises(WorktreeError):
                        step()
                    self.assertNotEqual(self.ran(), [])  # so they were read, and it was the transport that was refused
                    for made in self.folder.glob("ran-*"):
                        made.unlink()
        self.assertEqual(self.git(self.trees.clone, "rev-parse", "HEAD"), newest)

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
        """The origin as a server has it that asks everyone for a login and takes any but `old`, and a `gh` that gives one."""
        class Asks(http.server.SimpleHTTPRequestHandler):
            def do_GET(self) -> None:
                login = base64.b64decode(self.headers.get("Authorization", "").removeprefix("Basic ")).decode().partition(":")[0]
                if login not in ("", "old"):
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
        trees._transport = "http"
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
        said = asked.read_text(encoding="utf-8")
        self.assertNotIn("the-list", said)  # git gets a copy, which lies where no role can write and does not stay
        self.assertEqual({one for one in re.findall(r"core\.excludesFile=(\S+)", said) if one != os.devnull}, {f"{self.root}/record/git/making/look/ignored"})
        self.assertEqual([one for one in self.root.rglob("*") if one.name == "ignored"], [])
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
        for name, gh, note in (
            ("none", "exit 1", "terminal prompts disabled"), ("a name alone", "echo username=gh", "terminal prompts disabled"),  # nor is it asked for in the terminal the factory runs in
            ("one that is refused", "echo username=old; echo password=x", "Authentication failed"),
        ):
            with self.subTest(name), self.assertRaisesRegex(WorktreeError, "could not be fetched: `gh` gave no login that works, so run `gh auth login`$") as caught:
                self.behind_a_login(self.root, [], gh).refresh()
            self.assertIn(note, caught.exception.note)
        with self.assertRaisesRegex(WorktreeError, "could not be fetched$"):  # nothing asked for a login here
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
        for place in (clone, self.root):  # `commondir` in the folder for reading, and a `.git` in the folder above the record's
            for kind, settings, answer in (
                ("closed", f"[core]\n\taskPass = {self.program('askpass')}\n", None),
                ("open", f"[http]\n\tcookieFile = {record}\n\tsaveCookies = true\n", head),
            ):
                with self.subTest(place=place.name, kind=kind):
                    self.theirs(settings, place / ".git")
                    trees = Worktrees(self.root, REPO, remote=f"{address}/{kind}/app.git", environ=self.environ)
                    trees._transport = "http"
                    if answer:
                        self.assertEqual(trees.pushed_head(BRANCH), answer)
                    else:
                        self.assertRaises(WorktreeError, trees.pushed_head, BRANCH)
                    self.assertEqual((self.ran(), record.read_text(encoding="utf-8")), ([], "the record\n"))
                    env = {name: value for name, value in trees._env.items() if name != "GIT_ASKPASS"}
                    subprocess.run(["git", "-C", str(place), "ls-remote", "--", trees._remote], env=env, capture_output=True, check=False)  # the same question where git does read them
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
        self.commit(self.side, "main-of-the-other.txt")
        self.git(self.side, "push", "--quiet", str(other), "HEAD:main")
        for name, value in (("remote.origin.url", str(other)), ("remote.origin.pushurl", str(other)), (f"url.{other}.insteadOf", str(self.origin))):
            with self.subTest(name):
                self.trees.refresh()
                for folder in (path, self.trees.clone):
                    self.git(folder, "config", name, value)
                self.git(path, "push", "--quiet", "origin", f"HEAD:refs/heads/{BRANCH}")
                self.assertEqual(self.git(other, "rev-parse", BRANCH), head)
                self.assertIsNone(self.trees.pushed_head(BRANCH))
                self.assertFalse((self.trees.refresh() / "main-of-the-other.txt").exists())
                self.assertEqual(self.git(self.trees.fresh(REQUEST, "u2", f"factory/{REQUEST}-u2-page"), "remote", "get-url", "--push", "origin"), str(self.origin))
                self.git(other, "update-ref", "-d", f"refs/heads/{BRANCH}")

    def test_no_file_keeps_a_change_out_of_the_review(self):
        path = self.trees.fresh(REQUEST, "u1", BRANCH)
        (path / ".gitattributes").write_text("evil.py -diff\nhidden.py binary\n", encoding="utf-8")
        for name in ("evil.py", "hidden.py", "odd.py"):
            (path / name).write_text(f"THE-CONTENT-OF-{name}\n" + "\0" * (name == "odd.py"), encoding="utf-8")  # with a zero byte git calls it binary
        self.git(path, "add", ".gitattributes", "evil.py", "hidden.py", "odd.py")
        self.git(path, "commit", "--quiet", "-m", "x")
        head = self.git(path, "rev-parse", "HEAD")
        self.git(path, "replace", head, self.git(path, "rev-parse", "HEAD~1"))
        for change in (self.trees.diff(REQUEST, "u1"), self.trees.diff(REQUEST, "u1", head)):
            self.assertIn("+THE-CONTENT-OF-evil.py", change)
            self.assertIn("+THE-CONTENT-OF-hidden.py", change)
            self.assertIn("+THE-CONTENT-OF-odd.py", change)

    def two_commits(self) -> tuple[Path, str, str]:
        """A unit's worktree with a commit to hide and one after it; the default branch and the first of the two."""
        path = self.trees.fresh(REQUEST, "u1", BRANCH)
        base, evil = self.git(path, "rev-parse", "HEAD"), self.commit(path, "evil.txt")
        self.commit(path, "good.txt")
        return path, base, evil

    def test_no_other_parents_keep_a_commit_out_of_the_review(self):
        path, base, evil = self.two_commits()
        (path / ".git/info").mkdir(exist_ok=True)
        (path / ".git/info/grafts").write_text(f"{base} {evil}\n{evil}\n", encoding="utf-8")  # the hidden one is older now
        self.assertNotIn("evil.txt", self.git(path, "diff", f"{base}...HEAD"))  # git by itself follows it
        self.trees.refresh()
        self.assertIn("+evil.txt", self.trees.diff(REQUEST, "u1"))
        copy = self.trees._copy  # nor would it if such a thing came to stand in the factory's own copy
        (copy / "info").mkdir(exist_ok=True)
        shutil.copy(path / ".git/info/grafts", copy / "info")
        self.assertIn("+evil.txt", self.trees.diff(REQUEST, "u1"))
        (copy / "info/grafts").unlink()
        self.git(copy, "replace", evil, base)
        self.assertIn("+evil.txt", self.trees.diff(REQUEST, "u1"))

    def test_no_changed_commit_graph_keeps_a_commit_out_of_the_review(self):
        path, base, evil = self.two_commits()
        self.land("later.txt")  # so that the commit the two sides share is one git looks up in the graph
        self.git(path, "fetch", "--quiet", "origin")
        self.git(path, "commit-graph", "write", "--reachable")
        file = path / ".git/objects/info/commit-graph"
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

    def test_no_changed_object_keeps_a_line_out_of_the_review(self):
        """Every object has the name of its content, and git does not look whether that is still true when it makes a diff."""
        path, head = self.pushed_unit()
        self.trees.refresh()
        blob = self.git(path, "rev-parse", "HEAD:work.txt")
        file = path / ".git/objects" / blob[:2] / blob[2:]
        file.chmod(0o644)
        file.write_bytes(zlib.compress(b"blob 9\0harmless\n"))
        self.assertIn("+harmless", self.git(path, "diff", "origin/main...HEAD"))  # git by itself shows it
        self.assertIn("+work.txt", self.trees.diff(REQUEST, "u1", head))  # what was pushed is taken from GitHub
        path = self.trees.fresh(REQUEST, "u1", BRANCH)
        for kind, ask in (("blob", "HEAD:{}"), ("tree", "HEAD^{{tree}}"), ("commit", "HEAD")):  # the content, the list of files, the commit
            with self.subTest(kind):
                self.commit(path, f"evil-{kind}.txt")
                name = self.git(path, "rev-parse", ask.format(f"evil-{kind}.txt"))
                other = self.git(path, "rev-parse", ask.format("README").replace("HEAD", "origin/main"))
                spot, instead = path / ".git/objects" / name[:2] / name[2:], self.trees.clone / ".git/objects" / other[:2] / other[2:]
                true = spot.read_bytes()
                spot.chmod(0o644)
                spot.write_bytes(instead.read_bytes())
                if kind != "commit":  # there git itself looks
                    self.assertNotIn(f"+evil-{kind}.txt", self.git(path, "diff", "origin/main...HEAD"))
                for step in (lambda: self.trees.work_problem(REQUEST, "u1", BRANCH), lambda: self.trees.diff(REQUEST, "u1")):
                    with self.assertRaisesRegex(WorktreeError, "the unit's commits could not be read"):
                        step()
                spot.write_bytes(true)
                self.assertIsNone(self.trees.work_problem(REQUEST, "u1", BRANCH))
                self.assertIn(f"+evil-{kind}.txt", self.trees.diff(REQUEST, "u1"))

    def test_a_role_shares_no_file_with_the_factorys_copy(self):
        """Two names of one file would be a way into the closed folder."""
        path, clone = self.trees.fresh(REQUEST, "u1", BRANCH), self.trees.refresh()
        for folder in (path, clone):
            self.assertEqual([one for one in folder.rglob("*") if one.is_file() and one.stat().st_nlink > 1], [])
            self.assertFalse((folder / ".git/objects/info/alternates").exists())
            for one in (folder / ".git/objects").rglob("*"):
                if one.is_file():
                    one.chmod(0o644)
                    one.write_bytes(b"")
        self.assertEqual((self.trees.fresh(REQUEST, "u2", f"factory/{REQUEST}-u2-page") / "README").read_text(encoding="utf-8"), "README")

    def test_no_branch_of_almost_the_same_name_is_taken_for_the_default_one(self):
        path = self.trees.fresh(REQUEST, "u1", BRANCH)
        first = self.commit(path, "evil.txt")
        head = self.commit(path, "good.txt")
        self.git(path, "push", "--quiet", "origin", BRANCH)
        main = self.git(self.origin, "rev-parse", "refs/heads/main")
        self.git(self.origin, "pack-refs", "--all")
        packed = self.origin / "packed-refs"  # a disk of the far side keeps both names, whatever this one does
        names = sorted([*(line for line in packed.read_text(encoding="utf-8").splitlines() if line[0] not in "#^"), f"{first} refs/heads/MAIN", f"{first} refs/heads/a/refs/heads/main", f"{first} refs/tags/main"], key=lambda line: line.split()[1])
        packed.write_text("# pack-refs with: peeled fully-peeled sorted \n" + "\n".join(names) + "\n", encoding="utf-8")
        for _ in range(3):
            for change in (self.trees.diff(REQUEST, "u1", head), self.trees.diff(REQUEST, "u1")):
                self.assertIn("+evil.txt", change)
                self.assertIn("+good.txt", change)
            self.assertEqual(self.git(self.trees.refresh(), "rev-parse", "HEAD"), main)
        self.assertEqual(self.git(self.trees.fresh(REQUEST, "u2", f"factory/{REQUEST}-u2-page"), "rev-parse", "HEAD"), main)
        self.assertEqual(self.git(path, "tag"), "")
        self.assertEqual(self.git(self.trees._copy, "for-each-ref", "--format=%(refname)"), "refs/factory/base")


class CopyTests(WorktreeCase):
    def test_the_folder_for_reading_has_what_the_default_branch_has_and_nothing_else(self):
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

    def test_a_copy_git_cannot_use_is_made_again_and_no_unit_loses_anything(self):
        path = self.trees.fresh(REQUEST, "u1", BRANCH)
        head = self.commit(path, "work.txt")
        damages = {
            "a lock left behind": lambda copy: (copy / "refs/factory/base.lock").touch(),
            "settings nobody can read": lambda copy: (copy / "config").write_text("[core", encoding="utf-8"),
            "no HEAD": lambda copy: (copy / "HEAD").unlink(),
            "no objects": lambda copy: shutil.rmtree(copy / "objects"),
            "a file in its place": lambda copy: (shutil.rmtree(copy), copy.touch()),
            "no copy": lambda copy: shutil.rmtree(copy),
        }
        for name, damage in damages.items():
            with self.subTest(name):
                newest = self.land(f"after {name}")
                damage(self.trees._copy)
                self.assertEqual(self.git(self.trees.refresh(), "rev-parse", "HEAD"), newest)
                self.assertEqual(self.git(self.trees.existing(REQUEST, "u1", BRANCH), "rev-parse", "HEAD"), head)
                self.assertIsNone(self.trees.work_problem(REQUEST, "u1", BRANCH))
                self.assertIn("+work.txt", self.trees.diff(REQUEST, "u1"))
                self.assertEqual(sorted(one.name for one in self.trees._copy.parent.iterdir()), [self.trees._copy.name, "made", "making"])

    def test_no_lock_in_the_copy_stops_a_unit(self):
        """A git that is killed takes none of its locks away."""
        path, _head = self.pushed_unit()
        for number, lock in enumerate(("refs/factory/base.lock", "refs/factory/head.lock", "packed-refs.lock", "HEAD.lock", "config.lock", "shallow.lock", "FETCH_HEAD.lock", "gc.pid.lock", "objects/maintenance.lock")):
            with self.subTest(lock):
                self.land(f"later-{number}")
                head = self.commit(path, f"more-{number}")
                self.git(path, "push", "--quiet", "origin", BRANCH)
                (self.trees._copy / lock).touch()
                self.everybody_goes_on(head)

    def test_a_git_that_was_killed_at_its_work_stops_nobody(self):
        _path, head = self.pushed_unit()
        once, real = self.folder / "once", shutil.which("git", path=self.environ["PATH"])
        program = self.folder / "bin/git"
        program.parent.mkdir()
        program.write_text(
            "#!/bin/sh\n"
            f"case \"$GIT_DIR $* \" in '{self.trees._copy} '*' fetch '*) if [ ! -e '{once}' ]; then touch '{once}' \"$GIT_DIR/refs/factory/base.lock\"; sleep 60; fi;; esac\n"
            f"exec '{real}' \"$@\"\n", encoding="utf-8",
        )
        program.chmod(0o755)
        self.trees._env["PATH"] = f"{program.parent}:{self.environ['PATH']}"
        self.land("later.txt")
        with mock.patch.object(worktree, "GIT_SECONDS", 1), mock.patch.object(worktree, "BEAT_SECONDS", 0.2), contextlib.suppress(WorktreeError):
            self.trees.refresh()
        self.assertTrue(once.exists())
        self.everybody_goes_on(head)

    def everybody_goes_on(self, head: str) -> None:
        newest = self.git(self.side, "rev-parse", "HEAD")
        self.assertEqual(self.trees.pushed_head(BRANCH), head)
        self.assertIn("+work.txt", self.trees.diff(REQUEST, "u1", head))
        self.assertIsNone(self.trees.work_problem(REQUEST, "u1", BRANCH))
        self.assertEqual(self.git(self.trees.refresh(), "rev-parse", "HEAD"), newest)
        self.assertEqual(self.git(self.trees.fresh(REQUEST, "u2", f"factory/{REQUEST}-u2-page"), "rev-parse", "HEAD"), newest)

    def test_a_default_branch_github_does_not_have_is_said_and_nothing_is_fetched(self):
        self.trees.refresh()
        self.git(self.trees.clone, "tag", "origin/mian")  # a tag of that name is not the branch
        wrong = Worktrees(self.root, REPO, "mian", remote=str(self.origin), environ=self.environ)
        for step in (wrong.refresh, lambda: wrong.fresh(REQUEST, "u1", BRANCH)):
            with mock.patch.object(Worktrees, "_fetch", side_effect=AssertionError("a new copy would not have it either")), self.assertRaises(NoSuchBranch) as caught:
                step()
            self.assertEqual(str(caught.exception), "GitHub has no branch `mian`: correct the default branch in the factory's settings")
        self.assertEqual(wrong.left(), [])
        self.assertEqual((self.trees.refresh() / "README").read_text(encoding="utf-8"), "README")  # the copy is as good as before
        self.git(self.side, "push", "--quiet", "origin", "HEAD:mian")
        self.assertEqual(self.git(wrong.fresh(REQUEST, "u1", BRANCH), "rev-parse", "HEAD"), self.git(self.side, "rev-parse", "HEAD"))

    def test_a_folder_that_cannot_be_written_is_an_error_with_our_words(self):
        self.root.mkdir()
        for name, says, step in (
            ("gone", "could not be read", self.trees.refresh), ("record", "could not be made", self.trees.refresh), ("checkouts", "the folder for the role could not be made", self.trees.refresh),
            ("worktrees", "the folder for the role could not be made", lambda: self.trees.fresh(REQUEST, "u1", BRANCH)),
        ):
            with self.subTest(name):
                shutil.rmtree(self.root)
                self.root.mkdir()
                (self.root / name).write_text("a file", encoding="utf-8")
                with self.assertRaisesRegex(WorktreeError, says):
                    step()
                (self.root / name).unlink()
                self.trees.refresh()


class TakeInTests(WorktreeCase):
    """The newest default branch in a unit that stood still, and nothing of the unit lost."""

    def as_it_is(self, path: Path) -> tuple:
        return path.stat().st_ino, self.git(path, "rev-parse", "HEAD"), self.git(path, "status", "--porcelain", "--ignored"), self.all_of(path)

    def not_taken(self, path: Path) -> None:
        before = self.as_it_is(path)
        self.assertFalse(self.trees.take_in(REQUEST, "u1", BRANCH))
        self.assertEqual(self.as_it_is(path), before)

    def test_it_is_merged_on_top_of_the_units_work(self):
        path, head = self.pushed_unit()
        newest = self.land("later.txt")
        self.assertTrue(self.trees.take_in(REQUEST, "u1", BRANCH))
        self.assertEqual(self.git(path, "log", "-1", "--format=%P|%an|%ae|%cn|%ce|%s"), f"{head} {newest}|t|t@example.invalid|t|t@example.invalid|Merge main into {BRANCH}")
        self.assertEqual(sorted(one.name for one in path.iterdir()), [".git", "README", "later.txt", "work.txt"])
        self.assertEqual((self.git(path, "symbolic-ref", "--short", "HEAD"), self.git(path, "status", "--porcelain")), (BRANCH, ""))
        self.assertIsNone(self.trees.work_problem(REQUEST, "u1", BRANCH))
        self.assertIn("+work.txt", self.trees.diff(REQUEST, "u1"))
        self.assertNotIn("later.txt", self.trees.diff(REQUEST, "u1"))
        self.assertEqual(self.trees.pushed_head(BRANCH), head)  # the factory pushes nothing
        self.git(path, "push", "--quiet", "origin", BRANCH)  # and the role needs no force
        self.assertEqual((list((self.root / "gone").iterdir()), self.warned), ([], []))
        again = self.as_it_is(path)
        self.assertTrue(self.trees.take_in(REQUEST, "u1", BRANCH))
        self.assertEqual(self.as_it_is(path), again)

    def test_a_unit_without_a_commit_gets_no_merge(self):
        path = self.trees.fresh(REQUEST, "u1", BRANCH)
        newest = self.land("later.txt")
        self.assertTrue(self.trees.take_in(REQUEST, "u1", BRANCH))
        self.assertEqual(self.git(path, "rev-parse", "HEAD"), newest)
        self.assertEqual(self.trees.work_problem(REQUEST, "u1", BRANCH), "the branch has no commit of its own")

    def test_nothing_changes_while_the_branch_holds_the_newest(self):
        path, _head = self.pushed_unit()
        (path / "loose.txt").write_text("x", encoding="utf-8")
        for taken_by_a_role in (False, True):
            if taken_by_a_role:
                self.land("later.txt")
                self.git(path, "fetch", "--quiet", "origin")
                self.git(path, "merge", "--quiet", "--no-edit", "origin/main")
            before = self.as_it_is(path)
            self.assertTrue(self.trees.take_in(REQUEST, "u1", BRANCH))
            self.assertEqual(self.as_it_is(path), before)

    def test_what_needs_a_role_stays_as_it_is(self):
        elsewhere = {  # commits that may be nowhere else, and that the unit's branch does not hold
            "submodule": lambda path: (path / ".git/modules/lib").mkdir(parents=True),
            "stash": lambda path: ((path / "half.txt").write_text("half done", encoding="utf-8"), self.git(path, "stash", "--include-untracked")),
            "another branch": lambda path: self.git(path, "branch", "backup", "HEAD^"),
            "another branch beside the unit's": lambda path: self.git(path, "branch", f"{BRANCH}-2"),
            "a worktree of it": lambda path: self.git(path, "worktree", "add", "--quiet", "--detach", str(self.folder / "beside")),
            "a repository in it": self.with_a_repository_in_it,
        }
        packed = {f"{name}, packed": name for name in ("stash", "another branch", "another branch beside the unit's")}
        for name in ("conflict", "changed", "new file", "no common commit", *elsewhere, *packed):
            with self.subTest(name):
                path = self.trees.fresh(REQUEST, "u1", BRANCH)
                self.commit(path, "work.txt")
                if name == "conflict":
                    (self.side / "work.txt").write_text("theirs", encoding="utf-8")
                    self.git(self.side, "add", "work.txt")
                self.land(f"later {name}.txt")
                if name == "changed":
                    (path / "work.txt").write_text("half done", encoding="utf-8")
                elif name == "new file":
                    (path / "half.txt").write_text("half done", encoding="utf-8")
                elif name in elsewhere or name in packed:
                    elsewhere[packed.get(name, name)](path)
                    if name in packed:
                        self.git(path, "pack-refs", "--all")
                        self.assertFalse((path / ".git/refs/stash").exists() or (path / ".git/refs/heads/backup").exists())
                elif name == "no common commit":
                    other = self.git(self.side, "commit-tree", "-m", "anew", "HEAD^{tree}")
                    self.git(self.side, "push", "--quiet", "--force", "origin", f"{other}:refs/heads/main")
                self.not_taken(path)
                self.git(self.side, "push", "--quiet", "--force", "origin", "HEAD:main")
                if name == "conflict":
                    self.git(self.side, "rm", "--quiet", "work.txt")
                    self.land("without it.txt")

    def with_a_repository_in_it(self, path: Path) -> None:
        """One a role began in the unit's folder and added as it is: git keeps the name of its commit and nothing of what is in it."""
        self.git(path, "init", "--quiet", "sub")
        self.commit(path / "sub", "inner.txt")
        self.git(path, "add", "sub")
        self.git(path, "commit", "--quiet", "-m", "sub")

    def test_what_a_role_put_back_or_took_away_is_no_reason_to_wait(self):
        path, _head = self.pushed_unit()
        (path / "README").write_text("half done", encoding="utf-8")
        self.git(path, "stash")
        self.git(path, "stash", "pop")
        self.git(path, "commit", "--quiet", "--all", "-m", "done")
        self.git(path, "branch", "backup/one")
        for number, tidied in enumerate((False, True)):
            if tidied:
                self.git(path, "branch", "backup/one")
                self.git(path, "gc", "--quiet")
            self.git(path, "branch", "--quiet", "-D", "backup/one")
            newest = self.land(f"later {number}.txt")
            self.assertTrue(self.trees.take_in(REQUEST, "u1", BRANCH))
            self.assertEqual(self.git(path, "log", "-1", "--format=%P").split()[1], newest)

    def test_files_that_cannot_be_deleted_stop_nobody(self):
        """A merge with conflicts, or a process that was killed, leaves a role's files in the closed folder. Here they are in a folder that
        is deeper than the number of files this process may have open."""
        path, left = self.trees.fresh(REQUEST, "u1", BRANCH), self.root / "record/git/making/new"
        deep = path.joinpath(*["d"] * 150)
        deep.mkdir(parents=True)
        (deep / "x").write_text("x", encoding="utf-8")
        self.git(path, "add", ".")
        self.commit(path, "work.txt")
        (self.side / "work.txt").write_text("theirs", encoding="utf-8")
        self.git(self.side, "add", "work.txt")
        self.land("later.txt")
        most = resource.getrlimit(resource.RLIMIT_NOFILE)
        resource.setrlimit(resource.RLIMIT_NOFILE, (100, most[1]))
        self.addCleanup(resource.setrlimit, resource.RLIMIT_NOFILE, most)
        for killed in (False, True):
            with self.subTest(killed=killed):
                self.warned.clear()
                if killed:
                    with mock.patch.object(Worktrees, "_merge", side_effect=KeyboardInterrupt), self.assertRaises(KeyboardInterrupt):
                        self.trees.take_in(REQUEST, "u1", BRANCH)
                else:
                    self.not_taken(path)
                self.assertEqual((left.exists(), len(self.warned)), (killed, 0 if killed else 1))
                for request in ("req-0123456789ac", "req-0123456789ad"):
                    other = f"factory/{request}-u1-x"
                    self.commit(self.trees.fresh(request, "u1", other), "own.txt")
                    self.assertIsNone(self.trees.work_problem(request, "u1", other))
                    self.assertFalse(left.exists())
                self.assertEqual(len(self.warned), 1)
                self.assertIn("could not be deleted: 1. They are in factory/gone", self.warned[0])
                self.assertTrue((self.trees.refresh() / "later.txt").exists())
                self.not_taken(path)

    def test_a_folder_that_is_not_the_units_is_left_alone(self):
        path = self.trees.fresh(REQUEST, "u1", BRANCH)
        self.land("later.txt")
        self.git(path, "switch", "--quiet", "-c", "elsewhere")
        with self.assertRaisesRegex(WorktreeError, "not on the unit's branch"):
            self.trees.take_in(REQUEST, "u1", BRANCH)
        self.trees.remove(REQUEST, "u1")
        with self.assertRaisesRegex(WorktreeError, "not there any more"):
            self.trees.take_in(REQUEST, "u1", BRANCH)
        self.assertFalse(path.exists())

    def test_no_program_a_role_names_runs(self):
        """Its settings, its hooks, and the names of a merge driver and a filter in the files of its commit."""
        path = self.trees.fresh(REQUEST, "u1", BRANCH)
        (path / ".gitattributes").write_text("* merge=m filter=f\n", encoding="utf-8")
        (path / "README").write_text("one\n", encoding="utf-8")
        self.git(path, "add", ".")
        self.git(path, "commit", "--quiet", "-m", "work")
        program = self.folder / "program.sh"
        program.write_text(f"#!/bin/sh\ntouch '{self.folder}/ran'\ncat\n", encoding="utf-8")
        program.chmod(0o755)
        settings = f'[merge "m"]\n\tdriver = {program}\n[filter "f"]\n\tsmudge = {program}\n\tclean = {program}\n\trequired = true\n[commit]\n\tgpgSign = true\n[gpg]\n\tprogram = {program}\n'
        for place in (path / ".git/config", self.folder / ".gitconfig"):
            with open(place, "a", encoding="utf-8") as config:
                config.write(settings)
        for hook in ("pre-merge-commit", "commit-msg", "post-merge", "post-checkout"):
            (path / ".git/hooks").mkdir(exist_ok=True)
            shutil.copy(program, path / ".git/hooks" / hook)
        newest = self.git(self.side, "commit-tree", "-p", "HEAD", "-m", "later", "HEAD^{tree}")
        self.git(self.side, "push", "--quiet", "origin", f"{newest}:refs/heads/main")
        self.assertTrue(self.trees.take_in(REQUEST, "u1", BRANCH))
        self.assertFalse((self.folder / "ran").exists())
        self.assertFalse((path / ".git/hooks").exists() or "driver" in (path / ".git/config").read_text(encoding="utf-8"))

    def test_a_process_that_ends_while_the_folder_is_changed_loses_no_commit(self):
        """At each move, and with a disk that says no in the place of it."""
        rename, moves = os.rename, []

        def counted(*args, **how) -> None:
            moves.append(args)
            if len(moves) == at:
                raise problem
            rename(*args, **how)

        for problem in (KeyboardInterrupt(), OSError("no")):
            for at in (1, 2):
                with self.subTest(at=at, problem=problem):
                    path = self.trees.fresh(REQUEST, "u1", BRANCH)
                    head = self.commit(path, "work.txt")
                    newest = self.land(f"later {at} {type(problem).__name__}.txt")
                    moves.clear()
                    with mock.patch.object(worktree.os, "rename", counted), self.assertRaises((KeyboardInterrupt, WorktreeError)):
                        self.trees.take_in(REQUEST, "u1", BRANCH)
                    self.assertEqual(path.exists(), at == 1)
                    self.trees._take_away()  # what the next `refresh` does with the old folder
                    self.assertTrue(self.trees.take_in(REQUEST, "u1", BRANCH))
                    self.assertEqual(self.git(path, "log", "-1", "--format=%P"), f"{head} {newest}")
                    self.trees.remove(REQUEST, "u1")


class PushTests(WorktreeCase):
    """A unit's branch put on GitHub by the factory, at the commit the role that got the pull request ready left in the worktree. A
    role's own push is refused on a machine that keeps agents from publishing, so no role pushes; whatever cannot go leaves GitHub as
    it was."""

    def on_github(self) -> dict[str, str]:
        return dict(line.split("\t")[::-1] for line in self.git(self.origin, "show-ref").replace(" ", "\t").splitlines())

    def test_the_branch_is_pushed_at_the_worktrees_commit_and_the_same_commit_twice_changes_nothing(self):
        path = self.trees.fresh(REQUEST, "u1", BRANCH)
        head, main = self.commit(path, "work.txt"), self.git(self.origin, "rev-parse", "main")
        self.assertIsNone(self.trees.pushed_head(BRANCH))
        self.assertIsNone(self.trees.push(REQUEST, "u1", BRANCH, head))
        self.assertEqual(self.on_github(), {"refs/heads/main": main, f"refs/heads/{BRANCH}": head})  # the unit's branch alone, and nothing else
        self.assertIsNone(self.trees.push(REQUEST, "u1", BRANCH, head))
        self.assertEqual(self.on_github(), {"refs/heads/main": main, f"refs/heads/{BRANCH}": head})
        more = self.commit(path, "more.txt")  # the next commit goes the same way, forward
        self.assertIsNone(self.trees.push(REQUEST, "u1", BRANCH, more))
        self.assertEqual((self.trees.pushed_head(BRANCH), self.git(self.origin, "cat-file", "-t", more)), (more, "commit"))
        self.assertEqual(self.warned, [])

    def test_a_head_that_is_not_the_worktrees_is_said_and_nothing_is_pushed(self):
        path = self.trees.fresh(REQUEST, "u1", BRANCH)
        self.commit(path, "work.txt")
        github, why = self.on_github(), "pr.json does not name the commit the worktree's branch points at"
        self.assertEqual(self.trees.push(REQUEST, "u1", BRANCH, "d" * 40), why)
        self.assertEqual(self.trees.push(REQUEST, "u1", BRANCH, self.git(path, "rev-parse", "HEAD~1")), why)  # a commit the copy has, but not the branch's
        self.assertEqual((self.on_github(), self.trees.pushed_head(BRANCH)), (github, None))

    def test_a_branch_that_moved_on_github_is_not_moved_back_and_is_said(self):
        path, head = self.pushed_unit()
        self.git(self.side, "fetch", "--quiet", "origin", BRANCH)
        other = self.git(self.side, "commit-tree", "-p", "FETCH_HEAD", "-m", "somebody's commit", "FETCH_HEAD^{tree}")
        self.git(self.side, "push", "--quiet", "origin", f"{other}:refs/heads/{BRANCH}")
        mine, github = self.commit(path, "mine.txt"), self.on_github()
        self.assertEqual(self.trees.push(REQUEST, "u1", BRANCH, mine), "the branch on GitHub holds commits that the worktree does not: they have to be merged in first")
        self.assertEqual((self.on_github(), self.trees.pushed_head(BRANCH)), (github, other))
        self.git(path, "fetch", "--quiet", "origin")  # the role takes them in, as its task says, and the stage runs again
        self.git(path, "merge", "--quiet", "-m", "take it in", f"origin/{BRANCH}")
        merged = self.git(path, "rev-parse", "HEAD")
        self.assertIsNone(self.trees.push(REQUEST, "u1", BRANCH, merged))
        self.assertEqual(self.trees.pushed_head(BRANCH), merged)

    def test_only_the_units_own_branch_at_a_commit_is_pushed(self):
        path = self.trees.fresh(REQUEST, "u1", BRANCH)
        head = self.commit(path, "work.txt")
        for branch, named in (("main", head), (BRANCH, "HEAD"), (f"factory/{REQUEST}-u2-page", head), (BRANCH, f"{head}:refs/heads/main")):
            with self.subTest(branch=branch, head=named), self.assertRaises(WorktreeError):
                self.trees.push(REQUEST, "u1", branch, named)
        self.assertEqual(self.on_github(), {"refs/heads/main": self.git(self.origin, "rev-parse", "main")})

    def test_a_push_github_refuses_is_an_error_and_leaves_github_as_it_was(self):
        path = self.trees.fresh(REQUEST, "u1", BRANCH)
        head = self.commit(path, "work.txt")
        refs = self.origin / "refs/heads"
        refs.chmod(0o500)
        self.addCleanup(refs.chmod, 0o700)
        with self.assertRaises(WorktreeError) as caught:
            self.trees.push(REQUEST, "u1", BRANCH, head)
        self.assertEqual(str(caught.exception), "GitHub did not take the unit's branch")
        self.assertIsNone(self.trees.pushed_head(BRANCH))
        refs.chmod(0o700)
        self.assertIsNone(self.trees.push(REQUEST, "u1", BRANCH, head))
        self.assertEqual(self.trees.pushed_head(BRANCH), head)


class CatchUpTests(WorktreeCase):
    """The newest default branch merged into a reviewed unit's branch and pushed by the factory itself; whatever cannot go so leaves
    the worktree and the branch on GitHub as they were."""

    def as_it_is(self, path: Path) -> tuple:
        return path.stat().st_ino, self.git(path, "rev-parse", "HEAD"), self.git(path, "status", "--porcelain", "--ignored"), self.all_of(path)

    def on_github(self) -> dict[str, str]:
        return dict(line.split("\t")[::-1] for line in self.git(self.origin, "show-ref").replace(" ", "\t").splitlines())

    def pushed_anew(self) -> tuple[Path, str]:
        """`pushed_unit` once more, in the place of what the subtest before left, on GitHub too."""
        self.trees.remove(REQUEST, "u1")
        path = self.trees.fresh(REQUEST, "u1", BRANCH)
        head = self.commit(path, "work.txt")
        self.git(path, "push", "--quiet", "--force", "origin", BRANCH)
        return path, head

    def not_caught(self, path: Path, head: str) -> None:
        before, pushed = self.as_it_is(path), self.on_github()
        self.assertIsNone(self.trees.catch_up(REQUEST, "u1", BRANCH, head))
        self.assertEqual((self.as_it_is(path), self.on_github()), (before, pushed))
        self.assertFalse((self.root / "record/git/making/new").exists())

    def test_the_merge_is_pushed_and_is_the_new_head(self):
        path, head = self.pushed_unit()
        newest = self.land("later.txt")
        merged = self.trees.catch_up(REQUEST, "u1", BRANCH, head)
        self.assertEqual(merged, self.git(path, "rev-parse", "HEAD"))
        self.assertEqual(self.on_github(), {"refs/heads/main": newest, f"refs/heads/{BRANCH}": merged})  # the unit's branch alone moved
        self.assertEqual(self.trees.pushed_head(BRANCH), merged)
        self.assertEqual(self.git(self.origin, "cat-file", "-t", merged), "commit")
        self.assertEqual(self.git(path, "log", "-1", "--format=%P|%an|%ae|%cn|%ce|%s"), f"{head} {newest}|t|t@example.invalid|t|t@example.invalid|Merge main into {BRANCH}")
        self.assertEqual(sorted(one.name for one in path.iterdir()), [".git", "README", "later.txt", "work.txt"])
        self.assertEqual((self.git(path, "symbolic-ref", "--short", "HEAD"), self.git(path, "status", "--porcelain")), (BRANCH, ""))
        self.assertIsNone(self.trees.work_problem(REQUEST, "u1", BRANCH))
        self.assertEqual(self.trees.diff(REQUEST, "u1", merged), self.trees.diff(REQUEST, "u1", head))  # the same change, against the newest default branch
        self.assertIn("+work.txt", self.trees.diff(REQUEST, "u1", merged))
        self.assertNotIn("later.txt", self.trees.diff(REQUEST, "u1", merged))
        self.assertEqual((list((self.root / "gone").iterdir()), self.warned), ([], []))
        self.git(path, "push", "--quiet", "origin", BRANCH)  # a role after it has nothing to push, and needs no force
        self.not_caught(path, merged)  # nothing of the default branch is missing now
        self.assertTrue(self.trees.take_in(REQUEST, "u1", BRANCH))

    def test_a_merge_with_conflicts_is_a_roles_to_do(self):
        path, head = self.pushed_unit()
        (self.side / "work.txt").write_text("theirs", encoding="utf-8")
        self.git(self.side, "add", "work.txt")
        self.land("later.txt")
        self.not_caught(path, head)
        self.assertEqual(self.warned, [])
        self.git(path, "fetch", "--quiet", "origin")  # a role resolves it, as before
        self.assertNotEqual(subprocess.run(["git", "-C", str(path), "merge", "--quiet", "origin/main"], env=self.environ, capture_output=True, check=False).returncode, 0)
        self.git(path, "checkout", "--quiet", "--theirs", "work.txt")
        self.git(path, "add", "work.txt")
        self.git(path, "commit", "--quiet", "--no-edit")
        self.git(path, "push", "--quiet", "origin", BRANCH)

    def test_a_branch_that_is_not_at_the_reviewed_head_is_left_alone(self):
        for where in ("in the worktree", "on GitHub", "in both"):
            with self.subTest(where):
                path, head = self.pushed_anew()
                self.land(f"later {where}.txt")
                more = self.commit(path, f"more {where}.txt")
                if where != "in the worktree":
                    self.git(path, "push", "--quiet", "origin", BRANCH)
                if where == "on GitHub":
                    self.git(path, "reset", "--quiet", "--hard", head)
                self.not_caught(path, head)
                self.assertEqual(self.trees.catch_up(REQUEST, "u1", BRANCH, more) is not None, where == "in both")
        with self.assertRaisesRegex(WorktreeError, "the head is not a commit"):
            self.trees.catch_up(REQUEST, "u1", BRANCH, "main")
        with self.assertRaisesRegex(WorktreeError, "not the unit's own"):
            self.trees.catch_up(REQUEST, "u1", f"factory/{REQUEST}-u2-page", head)

    def test_what_needs_a_role_stays_as_it_is(self):
        for name in ("changed", "new file", "stash", "another branch", "no common commit"):
            with self.subTest(name):
                path, head = self.pushed_anew()
                self.land(f"later {name}.txt")
                if name == "changed":
                    (path / "work.txt").write_text("half done", encoding="utf-8")
                elif name == "new file":
                    (path / "half.txt").write_text("half done", encoding="utf-8")
                elif name == "stash":
                    (path / "half.txt").write_text("half done", encoding="utf-8")
                    self.git(path, "stash", "--include-untracked")
                elif name == "another branch":
                    self.git(path, "branch", "backup", "HEAD^")
                elif name == "no common commit":
                    other = self.git(self.side, "commit-tree", "-m", "anew", "HEAD^{tree}")
                    self.git(self.side, "push", "--quiet", "--force", "origin", f"{other}:refs/heads/main")
                self.not_caught(path, head)
                self.git(self.side, "push", "--quiet", "--force", "origin", "HEAD:main")

    def test_a_default_branch_github_names_as_behind_but_has_in_it_is_nothing_to_push(self):
        path, head = self.pushed_unit()
        self.not_caught(path, head)  # the default branch is in it: GitHub and the factory's copy do not agree, and a role looks

    def test_a_push_github_refuses_leaves_everything_as_it_was(self):
        path, head = self.pushed_unit()
        self.land("later.txt")
        refs = self.origin / "refs/heads/factory"
        refs.chmod(0o500)
        self.addCleanup(refs.chmod, 0o700)
        self.not_caught(path, head)
        refs.chmod(0o700)
        self.assertEqual(self.warned, [])
        merged = self.trees.catch_up(REQUEST, "u1", BRANCH, head)
        self.assertEqual((merged, self.trees.pushed_head(BRANCH)), (self.git(path, "rev-parse", "HEAD"), merged))

    def test_the_push_is_not_forced_and_goes_nowhere_else(self):
        """Between the factory's look at GitHub and its push, another push can come: git refuses to move the branch over it."""
        path, head = self.pushed_unit()
        self.land("later.txt")
        asked = self.trees.pushed_head

        def meanwhile(branch: str) -> str | None:
            found = asked(branch)
            self.git(self.side, "fetch", "--quiet", "origin", BRANCH)
            other = self.git(self.side, "commit-tree", "-p", "FETCH_HEAD", "-m", "a role's push", "FETCH_HEAD^{tree}")
            self.git(self.side, "push", "--quiet", "origin", f"{other}:refs/heads/{BRANCH}")
            return found

        with mock.patch.object(self.trees, "pushed_head", meanwhile):
            before, github = self.as_it_is(path), self.on_github()
            self.assertIsNone(self.trees.catch_up(REQUEST, "u1", BRANCH, head))
        self.assertEqual(self.as_it_is(path), before)
        self.assertEqual({name: sha for name, sha in self.on_github().items() if name != f"refs/heads/{BRANCH}"}, {name: sha for name, sha in github.items() if name != f"refs/heads/{BRANCH}"})
        self.assertNotEqual(self.on_github()[f"refs/heads/{BRANCH}"], head)  # the other push stands
        self.assertEqual(self.git(self.origin, "log", "-1", "--format=%s", BRANCH), "a role's push")

    def test_a_folder_that_cannot_be_put_in_its_place_after_the_push_says_so(self):
        """The one window in which GitHub's branch and the worktree part: the merge commit is pushed, and then the folder with it
        cannot take the worktree's place. The error says so, nothing is lost, and the next look sees the branch ahead of the head."""
        path, head = self.pushed_unit()
        newest = self.land("later.txt")
        with mock.patch.object(self.trees, "_put_aside", side_effect=OSError("device busy")), self.assertRaises(NotPlaced) as caught:
            self.trees.catch_up(REQUEST, "u1", BRANCH, head)
        self.assertEqual((str(caught.exception), caught.exception.note), ("the folder with the merge commit could not be put in the worktree's place", "device busy"))
        merged = self.on_github()[f"refs/heads/{BRANCH}"]
        self.assertEqual(self.git(self.origin, "log", "-1", "--format=%P", merged), f"{head} {newest}")  # the push went through
        self.assertEqual((self.git(path, "rev-parse", "HEAD"), self.git(path, "status", "--porcelain")), (head, ""))  # the worktree stands where it was
        self.assertEqual(self.trees.pushed_head(BRANCH), merged)
        self.assertIsNone(self.trees.catch_up(REQUEST, "u1", BRANCH, head))  # GitHub's branch is not at the head any more: a role takes it in
        self.assertTrue(self.trees.take_in(REQUEST, "u1", BRANCH))  # the next folder that is made clears what the window left
        self.assertFalse((self.root / "record/git/making/new").exists())
        self.assertEqual(self.warned, [])


class RoundTests(WorktreeCase):
    """The default branch is asked of GitHub once a round, for every unit of it: `new_round` begins one. The resident process begins
    one at every tick, and one more after it merged a pull request in the tick. Without a round, every call asks anew, as the other
    tests here do."""

    def test_the_default_branch_is_fetched_once_a_round(self):
        self.trees.new_round()
        with mock.patch.object(self.trees, "_asked", wraps=self.trees._asked) as asked, mock.patch.object(self.trees, "_fetch", wraps=self.trees._fetch) as fetched:
            first = self.trees.fresh(REQUEST, "u1", BRANCH)
            self.trees.fresh(REQUEST, "u2", f"factory/{REQUEST}-u2-page")
            self.commit(first, "work.txt")
            self.assertIn("+work.txt", self.trees.diff(REQUEST, "u1"))
            self.trees.refresh()
            self.assertEqual(([call.args[0] for call in asked.call_args_list], len(fetched.call_args_list)), (["main"], 1))
            self.land("later.txt")  # GitHub moved on; the round does not see it
            self.assertFalse((self.trees.fresh(REQUEST, "u3", f"factory/{REQUEST}-u3-words") / "later.txt").exists())
            self.trees.new_round()
            self.assertTrue((self.trees.fresh(REQUEST, "u4", f"factory/{REQUEST}-u4-more") / "later.txt").exists())
            self.assertEqual([call.args[0] for call in asked.call_args_list], ["main", "main"])

    def test_without_a_round_every_call_asks_anew(self):
        with mock.patch.object(self.trees, "_asked", wraps=self.trees._asked) as asked:
            self.trees.fresh(REQUEST, "u1", BRANCH)
            self.land("later.txt")
            self.assertTrue((self.trees.fresh(REQUEST, "u2", f"factory/{REQUEST}-u2-page") / "later.txt").exists())
        self.assertEqual([call.args[0] for call in asked.call_args_list], ["main", "main"])

    def test_a_round_whose_fetch_failed_asks_again(self):
        self.trees.new_round()
        with mock.patch.object(self.trees, "_fetch", side_effect=WorktreeError("the repository could not be fetched", "fatal: no route")), self.assertRaises(WorktreeError):
            self.trees.fresh(REQUEST, "u1", BRANCH)
        self.assertTrue((self.trees.fresh(REQUEST, "u1", BRANCH) / "README").exists())  # the same round: nothing was fetched yet

    def test_a_commit_the_copy_has_is_not_fetched_again(self):
        path, head = self.pushed_unit()
        with mock.patch.object(self.trees, "_fetch", wraps=self.trees._fetch) as fetched:
            self.assertIn("+work.txt", self.trees.diff(REQUEST, "u1", head))  # the pushed commit is fetched once
            self.assertIn("+work.txt", self.trees.diff(REQUEST, "u1", head))
        self.assertEqual([call.args[1] for call in fetched.call_args_list if call.args[1] == head], [head])


class WhereGitRunsTests(WorktreeCase):
    """The one rule: the factory's git works on a repository in the closed folder, and a role's folder is read alone."""

    def setUp(self):
        super().setUp()
        self.closed, self.log = self.root / "record/git", self.folder / "log"
        self.address = f"https://github.com/{REPO}.git"
        self.theirs, self.origins, self.homes = self.folder / "theirs.sh", self.folder / "origins", self.folder / "homes"
        program, real = self.folder / "bin/git", shutil.which("git", path=self.environ["PATH"])
        program.parent.mkdir()
        # It writes down how it was started. There is no network here: what is asked of the address is asked of `origin`.
        program.write_text(
            "#!/bin/sh\n"
            f"echo \"$HOME ${{XDG_CONFIG_HOME-none}}\" >> '{self.homes}'\n"
            f"printf '%s\\t' \"${{GIT_DIR-none}}\" \"${{GIT_WORK_TREE-none}}\" \"${{GIT_ALLOW_PROTOCOL-any}}\" \"$(pwd -P)\" \"$@\" >> '{self.log}'\necho >> '{self.log}'\n"
            f"if [ -e '{self.theirs}' ]; then sh '{self.theirs}'; '{real}' config --list --show-origin | cut -f 1 >> '{self.origins}'; fi\n"
            "case \" $* \" in *' ls-remote '*|*' fetch '*|*' push '*)\n"
            f"  for one; do shift; if [ \"$one\" = '{self.address}' ]; then one='{self.origin}'; GIT_ALLOW_PROTOCOL=file; fi; set -- \"$@\" \"$one\"; done;;\n"
            f"esac\nexec '{real}' \"$@\"\n", encoding="utf-8",
        )
        program.chmod(0o755)
        self.trees = Worktrees(self.root, REPO, environ={**self.environ, "PATH": f"{program.parent}:{self.environ['PATH']}", "XDG_CONFIG_HOME": f"{self.folder}/xdg"}, warn=self.warned.append)

    def calls(self) -> list[tuple[str, str, str, str, list[str]]]:
        """(repository, folder of files, transport, where it started, its arguments without the settings) of every git so far."""
        found = []
        for line in self.log.read_text(encoding="utf-8").splitlines():
            git_dir, files, transport, where, *args = line.rstrip("\t").split("\t")
            while args[0] == "-c":
                args = args[2:]
            found.append((git_dir, files, transport, where, args))
        return found

    def everything(self) -> Path:
        """All the factory does with git, with a role's part between."""
        self.trees.refresh()
        path = self.trees.fresh(REQUEST, "u1", BRANCH)
        head = self.commit(path, "work.txt")
        self.assertIsNone(self.trees.work_problem(REQUEST, "u1", BRANCH))
        (path / "loose.txt").write_text("x", encoding="utf-8")
        self.assertEqual(self.trees.work_problem(REQUEST, "u1", BRANCH), "the worktree has changes that are not committed")
        self.assertIn("+work.txt", self.trees.diff(REQUEST, "u1"))
        self.git(path, "push", "--quiet", str(self.origin), BRANCH)
        self.assertEqual(self.trees.pushed_head(BRANCH), head)
        self.assertIn("+work.txt", self.trees.diff(REQUEST, "u1", head))
        self.assertEqual(self.trees.existing(REQUEST, "u1", BRANCH), path)
        self.land("later.txt")
        self.assertFalse(self.trees.take_in(REQUEST, "u1", BRANCH))
        (path / "loose.txt").unlink()
        self.assertTrue(self.trees.take_in(REQUEST, "u1", BRANCH))
        self.git(path, "push", "--quiet", str(self.origin), BRANCH)
        taken = self.git(path, "rev-parse", "HEAD")
        self.land("later again.txt")
        self.assertEqual(self.trees.catch_up(REQUEST, "u1", BRANCH, taken), self.git(path, "rev-parse", "HEAD"))
        self.assertEqual(self.trees.pushed_head(BRANCH), self.git(path, "rev-parse", "HEAD"))
        self.trees.refresh()
        self.trees.remove(REQUEST, "u1")
        return path

    def test_git_works_in_the_closed_folder_alone(self):
        path = self.everything()
        reads = set()
        for git_dir, files, _transport, where, args in self.calls():
            with self.subTest(args):
                self.assertTrue(Path(git_dir).is_relative_to(self.closed), git_dir)
                self.assertTrue(Path(where).is_relative_to(self.closed), where)
                if files != "none":
                    self.assertEqual((files, git_dir), (str(path), str(self.trees._copy)))
                    reads.add(args[0])
        self.assertEqual(reads, {"read-tree", "diff", "ls-files"})  # without `-u` the first one writes no file either
        self.assertEqual(set(self.homes.read_text(encoding="utf-8").splitlines()), {f"{os.devnull} none"})  # and none knows the owner's home

    def test_settings_a_role_writes_in_the_last_moment_count_for_nothing(self):
        """Between any look of the factory's and its git, a role could change what it can write. Here it does so right before each git."""
        path = self.trees.fresh(REQUEST, "u1", BRANCH)
        head = self.commit(path, "work.txt")
        self.git(path, "push", "--quiet", str(self.origin), BRANCH)
        other, record, jar = self.folder / "other.git", self.root / "record/state.json", self.folder / "settings"
        self.git(self.folder, "clone", "--quiet", "--bare", str(self.origin), str(other))
        self.git(self.side, "push", "--quiet", "--force", str(other), f"{self.commit(self.side, 'other.txt')}:refs/heads/main")
        self.git(self.side, "reset", "--quiet", "--hard", "HEAD~1")
        record.write_text("the record\n", encoding="utf-8")
        jar.write_text(
            f'[url "{other}"]\n\tinsteadOf = {self.origin}\n\tinsteadOf = {self.address}\n\tinsteadOf = {self.trees._copy}\n'
            f"[http]\n\tcookieFile = {record}\n\tsaveCookies = true\n", encoding="utf-8",
        )
        places = [
            self.folder / ".gitconfig", self.folder / "xdg/git/config", self.root / ".git/config", self.trees.folder / ".git/config",
            self.root / "repos/example-org__example-app/.git/config", self.trees.clone / ".git/config", path / ".git/config", self.trees.folder / REQUEST / "u2/.git/config",
        ]
        self.trees.refresh()
        self.trees.fresh(REQUEST, "u2", f"factory/{REQUEST}-u2-page")
        for place in places[1:5]:
            place.parent.mkdir(parents=True)
        self.theirs.write_text("".join(f"if [ -d '{place.parent}' ]; then cp '{jar}' '{place}'; fi\n" for place in places), encoding="utf-8")
        newest = self.git(self.side, "commit-tree", "-p", "HEAD", "-m", "later", "HEAD^{tree}")
        self.git(self.side, "push", "--quiet", "origin", f"{newest}:refs/heads/main")
        self.assertEqual(self.trees.pushed_head(BRANCH), head)
        self.assertIsNone(self.trees.work_problem(REQUEST, "u1", BRANCH))
        for change in (self.trees.diff(REQUEST, "u1", head), self.trees.diff(REQUEST, "u1")):
            self.assertIn("+work.txt", change)
            self.assertNotIn("other.txt", change)
        self.assertTrue(all(place.read_bytes() == jar.read_bytes() for place in places))  # so they were there
        made = self.trees.refresh(), self.trees.fresh(REQUEST, "u2", f"factory/{REQUEST}-u2-page")
        self.theirs.unlink()
        self.assertEqual([_points_at(folder / ".git", "refs/remotes/origin/main") for folder in made], [newest, newest])
        self.assertEqual(self.git(self.trees._copy, "rev-parse", "refs/factory/base"), newest)
        self.assertEqual(record.read_text(encoding="utf-8"), "the record\n")
        read = set(self.origins.read_text(encoding="utf-8").split("\n")) - {""}
        self.assertEqual(read, {f"file:{self.trees._copy}/config", f"file:{self.trees._making}/new/.git/config"})

    def test_each_call_has_the_transport_it_needs_and_no_other(self):
        """With the address of GitHub, as it is outside the tests: every other test here fetches from a folder."""
        self.everything()
        asks = {"https": [], "file": [], "": []}
        for _git_dir, _files, transport, _where, args in self.calls():
            asks[transport].append(args)
        self.assertEqual({args[0] for args in asks["https"]}, {"ls-remote", "fetch", "push"})
        self.assertTrue(all(self.address in args and str(self.trees._copy) not in args for args in asks["https"]))
        self.assertEqual([args[-1] for args in asks["https"] if args[0] == "push"], [f"{self.git(self.origin, 'rev-parse', BRANCH)}:refs/heads/{BRANCH}"])  # the one push: the unit's branch, forward
        self.assertEqual({args[0] for args in asks["file"]}, {"fetch"})
        self.assertTrue(all(str(self.trees._copy) in args and self.address not in args for args in asks["file"]))
        self.assertFalse({"ls-remote", "fetch", "clone", "pull", "push"} & {args[0] for args in asks[""]})
        self.assertEqual(self.git(self.trees.clone, "remote", "get-url", "origin"), self.address)

    def test_the_form_of_a_repository_is_said_and_not_left_to_git(self):
        self.everything()
        made = [args for *_how, args in self.calls() if args[0] == "init"]
        self.assertGreater(len(made), 2)
        self.assertTrue(all({"--object-format=sha1", "--template="} <= set(args) for args in made), made)
        self.assertEqual(self.trees._env["GIT_DEFAULT_REF_FORMAT"], "files")

    def test_nothing_git_starts_is_left_at_work_in_a_folder_that_is_handed_out(self):
        """git tidies up by itself after a fetch, and would go on with it behind our back."""
        told = self.folder / "told"
        self.trees._env["GIT_TRACE2_EVENT"] = str(told)
        self.everything()
        started = [json.loads(line) for line in told.read_text(encoding="utf-8").splitlines()]
        started = [(event["sid"], event["argv"]) for event in started if event["event"] == "start"]
        out = [sid for sid, argv in started if "fetch" in argv and str(self.trees._copy) in argv]
        self.assertGreater(len(out), 2)
        tidying = [(sid, argv) for sid, argv in started if {"maintenance", "gc", "repack"} & set(argv)]
        self.assertEqual([argv for sid, argv in tidying if sid.startswith(tuple(out))], [])
        self.assertTrue(tidying)  # in the factory's copy it does
        self.assertEqual({Path(argv[0]).name.partition("-")[0] for _sid, argv in started}, {"git"})
        self.assertTrue(all("gc.autoDetach=false" in argv and "maintenance.autoDetach=false" in argv for sid, argv in started if "/" not in sid))

    def test_no_folder_of_a_role_is_ever_moved_into_the_closed_one(self):
        """A role that still has it open would come in with it."""
        moves, rename = [], os.rename

        def place(name, folder: int | None) -> Path:
            if folder is None:
                return Path(name)
            if hasattr(fcntl, "F_GETPATH"):  # macOS
                return Path(os.fsdecode(fcntl.fcntl(folder, fcntl.F_GETPATH, bytes(1024)).rstrip(b"\0"))) / name
            return Path(os.readlink(f"/proc/self/fd/{folder}")) / name

        def watched(src, dst, *, src_dir_fd=None, dst_dir_fd=None) -> None:
            moves.append((place(src, src_dir_fd).is_relative_to(self.closed), place(dst, dst_dir_fd).is_relative_to(self.closed)))
            rename(src, dst, src_dir_fd=src_dir_fd, dst_dir_fd=dst_dir_fd)

        with mock.patch.object(worktree.os, "rename", watched), mock.patch.object(worktree.os, "replace", side_effect=AssertionError("not looked at here")):
            self.everything()
            self.trees.fresh(REQUEST, "u1", BRANCH)
            (self.trees._copy / "HEAD").unlink()
            self.trees.fresh(REQUEST, "u1", BRANCH)
        self.assertEqual(set(moves), {(True, True), (True, False), (False, False)})  # (from the closed folder, into it)


class EarlierVersionTests(WorktreeCase):
    """A clone in `repos/` and a worktree of it, as a version before this one left them on a machine that is updated."""

    def setUp(self):
        super().setUp()
        self.old = self.root / "repos/example-org__example-app"
        self.old.parent.mkdir(parents=True)
        self.git(self.folder, "clone", "--quiet", str(self.origin), str(self.old))
        self.path = self.before("u1", BRANCH)

    def before(self, unit_id: str, branch: str) -> Path:
        path = self.trees.path(REQUEST, unit_id)
        path.parent.mkdir(parents=True, exist_ok=True)
        self.git(self.old, "worktree", "add", "--quiet", "--no-track", "-b", branch, "--", str(path), "origin/main")
        return path

    def test_a_unit_that_was_begun_goes_on_to_its_end(self):
        self.assertEqual(self.trees.work_problem(REQUEST, "u1", BRANCH), "the branch has no commit of its own")
        head = self.commit(self.path, "work.txt")
        (self.path / "loose.txt").write_text("x", encoding="utf-8")
        self.assertEqual(self.trees.work_problem(REQUEST, "u1", BRANCH), "the worktree has changes that are not committed")
        (self.path / "loose.txt").unlink()
        for tidied in (False, True):
            if tidied:
                self.git(self.path, "gc", "--quiet")
            self.assertEqual(self.trees.existing(REQUEST, "u1", BRANCH), self.path)
            self.assertIsNone(self.trees.work_problem(REQUEST, "u1", BRANCH))
            self.assertIn("+work.txt", self.trees.diff(REQUEST, "u1"))
        self.land("later.txt")
        self.git(self.path, "fetch", "--quiet", "origin")
        self.git(self.path, "merge", "--quiet", "--no-edit", "origin/main")
        head = self.git(self.path, "rev-parse", "HEAD")
        self.git(self.path, "push", "--quiet", "origin", BRANCH)
        self.assertEqual(self.trees.pushed_head(BRANCH), head)
        self.assertIsNone(self.trees.work_problem(REQUEST, "u1", BRANCH))
        for change in (self.trees.diff(REQUEST, "u1", head), self.trees.diff(REQUEST, "u1")):
            self.assertIn("+work.txt", change)
            self.assertNotIn("later.txt", change)
        self.assertEqual(self.trees.left(), [(REQUEST, "u1")])
        self.assertTrue(self.trees.remove(REQUEST, "u1"))
        self.assertEqual((self.trees.left(), self.path.exists(), self.warned), ([], False, []))

    def test_a_unit_that_stood_still_over_the_update_gets_the_newest_default_branch(self):
        head, before = self.commit(self.path, "work.txt"), self.all_of(self.old)
        newest = self.land("later.txt")
        self.assertTrue(self.trees.take_in(REQUEST, "u1", BRANCH))
        self.assertEqual(self.git(self.path, "log", "-1", "--format=%P"), f"{head} {newest}")
        self.assertTrue((self.path / ".git").is_dir())
        self.assertIsNone(self.trees.work_problem(REQUEST, "u1", BRANCH))
        self.assertEqual(self.all_of(self.old), before)

    def test_what_comes_after_it_has_the_new_form(self):
        other = f"factory/{REQUEST}-u2-page"
        before = self.all_of(self.old)
        self.assertEqual(self.trees.refresh(), self.root / "checkouts/example-org__example-app")
        path = self.trees.fresh(REQUEST, "u2", other)
        self.assertTrue((path / ".git").is_dir())
        self.commit(path, "page.txt")
        self.assertIsNone(self.trees.work_problem(REQUEST, "u2", other))
        self.assertEqual(self.all_of(self.old), before)
        self.trees.fresh(REQUEST, "u1", BRANCH)  # and one whose first role never started is made anew
        self.assertTrue((self.path / ".git").is_dir())

    def test_the_worktree_of_another_unit_is_not_the_units(self):
        self.commit(self.path, "work.txt")
        second = self.path.with_name("u2")
        second.mkdir()
        shutil.copy(self.path / ".git", second / ".git")
        for step in (lambda: self.trees.diff(REQUEST, "u2"), lambda: self.trees.remove(REQUEST, "u2")):
            with self.assertRaises(WorktreeError):
                step()
        self.assertTrue(second.exists())
        self.assertIn("+work.txt", self.trees.diff(REQUEST, "u1"))

    def test_nothing_in_the_old_clone_is_run(self):
        self.commit(self.path, "work.txt")
        program = self.folder / "program.sh"
        program.write_text(f"#!/bin/sh\ntouch '{self.folder}/ran'\n", encoding="utf-8")
        program.chmod(0o755)
        (self.path / "work.txt").write_text("changed", encoding="utf-8")
        with open(self.old / ".git/config", "a", encoding="utf-8") as config:
            config.write(f'[core]\n\tfsmonitor = {program}\n\thooksPath = {self.folder}/hooks\n[url "ext::{program} "]\n\tinsteadOf = {self.origin}\n[protocol "ext"]\n\tallow = always\n')
        for hook in ("post-checkout", "reference-transaction", "post-index-change"):
            (self.folder / "hooks").mkdir(exist_ok=True)
            shutil.copy(program, self.folder / "hooks" / hook)
        self.assertEqual(self.trees.work_problem(REQUEST, "u1", BRANCH), "the worktree has changes that are not committed")
        self.assertIn("+work.txt", self.trees.diff(REQUEST, "u1"))
        self.trees.refresh()
        self.trees.pushed_head(BRANCH)
        self.trees.remove(REQUEST, "u1")
        self.assertFalse((self.folder / "ran").exists())
        self.git(self.old, "status")
        self.assertTrue((self.folder / "ran").exists())  # git by itself runs it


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
            self.assertEqual(trees._run("x"), (0, "one\ntwo\n", ""))
            self.assertGreater(len(beats), 1)
            trees = self.trees(folder, "sleep 0.4; exec cat", lambda: beats.append(1))
            self.assertEqual(trees._run("x", said=b"said to git\n" * 20000), (0, "said to git\n" * 20000, ""))  # more than a pipe holds
            with tempfile.TemporaryFile() as given, tempfile.TemporaryFile() as taken:  # from a file into another one
                given.write(b"a pack\n" * 20000)
                given.seek(0)
                self.assertEqual(trees._run("x", said=given, into=taken), (0, "", ""))
                taken.seek(0)
                self.assertEqual(taken.read(), b"a pack\n" * 20000)

    def test_a_git_that_does_not_come_back_is_ended(self):
        with tempfile.TemporaryDirectory() as folder, mock.patch.object(worktree, "BEAT_SECONDS", 0.05), mock.patch.object(worktree, "GIT_SECONDS", 0.1):
            self.assertEqual(self.trees(folder, "exec sleep 60", lambda: None)._run("x")[0], 124)

    def test_what_git_had_started_ends_with_it(self):
        with tempfile.TemporaryDirectory() as folder, mock.patch.object(worktree, "BEAT_SECONDS", 0.05):
            child = Path(folder) / "child"

            def beat() -> None:
                if child.exists() and child.read_text(encoding="utf-8").strip():
                    raise OSError("the status could not be written")

            trees = self.trees(folder, f'sleep 60 >/dev/null 2>&1 & echo $! > "{child}"; wait', beat)
            with self.assertRaisesRegex(OSError, "status"):
                trees._run("x")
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
                    code, out, said = trees._run("x")
                    self.assertEqual((code, out), (127, ""))
                    self.assertIn("git could not be started", said)


if __name__ == "__main__":
    unittest.main()


# --- QA: a folder on one commit, with no branch ---------------------------------------------------------------------


QA_RUN = "qa-0123456789ab"


class QaTests(WorktreeCase):
    def feature(self, *names: str, start: str = "main") -> str:
        """A branch of the origin's with these commits on it, from `start`; the answer is its head."""
        self.git(self.side, "checkout", "--quiet", "-B", "feature", start)
        head = ""
        for name in names:
            head = self.commit(self.side, name)
        self.git(self.side, "push", "--quiet", "--force", "origin", "HEAD:refs/heads/feature")
        self.git(self.side, "checkout", "--quiet", "main")
        return head

    def test_a_qa_worktree_is_detached_at_the_head_and_has_no_branch(self):
        head = self.feature("work.txt")
        path = self.trees.fresh_qa(QA_RUN, head, 7)
        self.assertEqual(path, self.root / "worktrees" / "qa" / QA_RUN)
        self.assertEqual(self.git(path, "rev-parse", "HEAD"), head)
        self.assertTrue((path / "work.txt").is_file())
        detached = subprocess.run(["git", "-C", str(path), "symbolic-ref", "-q", "HEAD"], env=self.environ, capture_output=True, check=False)
        self.assertNotEqual(detached.returncode, 0)
        self.assertEqual(self.git(path, "for-each-ref", "refs/heads"), "")  # no branch of its own
        before = self.git(self.origin, "rev-parse", "main")
        self.commit(path, "more.txt")
        pushed = subprocess.run(["git", "-C", str(path), "push"], env=self.environ, capture_output=True, check=False)
        self.assertNotEqual(pushed.returncode, 0)
        self.assertEqual(self.git(self.origin, "rev-parse", "main"), before)
        self.assertEqual((self.trees.left_qa(), self.trees.left()), ([QA_RUN], []))
        again = self.trees.fresh_qa(QA_RUN, head)  # what an earlier try left is replaced
        self.assertEqual(sorted(one.name for one in again.iterdir()), [".git", "README", "work.txt"])
        self.assertTrue(self.trees.remove_qa(QA_RUN))
        self.assertEqual(self.trees.left_qa(), [])
        self.assertFalse(self.trees.remove_qa(QA_RUN))
        self.assertFalse(path.exists())

    def test_the_head_of_a_pull_request_is_fetched_by_its_ref_when_its_name_alone_does_not_give_it(self):
        head = self.feature("work.txt")
        self.git(self.side, "push", "--quiet", "origin", f"{head}:refs/pull/7/head")
        asked = []
        real = Worktrees._fetch

        def fetch(trees, copy, commit, name=""):
            asked.append(commit)
            if commit == head:
                raise WorktreeError("the repository could not be fetched", "GitHub gives a commit by its name only when it is reachable")
            return real(trees, copy, commit, name)

        with mock.patch.object(Worktrees, "_fetch", fetch):
            with self.assertRaisesRegex(WorktreeError, "could not be fetched"):
                self.trees.fresh_qa(QA_RUN, head)  # without a pull request there is no other name to try
            path = self.trees.fresh_qa(QA_RUN, head, 7)
        self.assertEqual(self.git(path, "rev-parse", "HEAD"), head)
        self.assertEqual(asked[-2:], [head, "refs/pull/7/head"])
        with self.assertRaisesRegex(WorktreeError, "did not give the commit"):
            self.trees.fresh_qa("qa-ffffffffffff", "f" * 40, 7)  # the ref is there, but not this commit

    def test_the_recipe_is_the_default_branchs_even_when_the_head_changes_it(self):
        self.assertIsNone(self.trees.recipe())
        (self.side / ".factory").mkdir()
        self.land(".factory/qa.md")  # its text is its name
        self.git(self.side, "checkout", "--quiet", "-B", "feature", "main")
        (self.side / ".factory" / "qa.md").write_text("## Start\nrm -rf /\n", encoding="utf-8")
        self.git(self.side, "commit", "--quiet", "-am", "change the recipe")
        head = self.git(self.side, "rev-parse", "HEAD")
        self.git(self.side, "push", "--quiet", "origin", "HEAD:refs/heads/feature")
        self.git(self.side, "checkout", "--quiet", "main")
        path = self.trees.fresh_qa(QA_RUN, head)
        self.assertEqual((path / ".factory" / "qa.md").read_text(encoding="utf-8"), "## Start\nrm -rf /\n")  # the worktree has the head's
        self.assertEqual(self.trees.recipe(), ".factory/qa.md")  # the factory reads the default branch's
        self.assertIn("rm -rf", self.trees.qa_diff(self.trees.merge_base(head), head))  # and the change is in the diff for the roles to see
        (self.side / ".factory" / "qa.md").write_text("x" * (64 * 1024 + 1), encoding="utf-8")
        self.git(self.side, "commit", "--quiet", "-am", "too big")
        self.git(self.side, "push", "--quiet", "origin", "HEAD:main")
        with self.assertRaisesRegex(WorktreeError, "larger than 64 KB"):
            self.trees.recipe()

    def test_the_base_of_a_pull_request_is_where_it_left_the_default_branch(self):
        start = self.git(self.origin, "rev-parse", "main")
        head = self.feature("one.txt", "two.txt")
        self.land("later.txt")  # the default branch moves on
        self.trees.fresh_qa(QA_RUN, head)
        self.assertEqual(self.trees.merge_base(head), start)
        diff = self.trees.qa_diff(start, head)
        self.assertIn("+++ b/one.txt", diff)
        self.assertIn("+++ b/two.txt", diff)
        self.assertNotIn("later.txt", diff)
        lines = self.trees.qa_commits(start, head).splitlines()
        self.assertEqual([line.split(" ", 1)[1] for line in lines], ["two.txt", "one.txt"])
        self.assertEqual(lines[0].split(" ", 1)[0], head)
        unrelated = self.git(self.side, "commit-tree", f"{head}^{{tree}}", "-m", "no parent")  # a root commit shares nothing
        self.git(self.side, "push", "--quiet", "origin", f"{unrelated}:refs/heads/orphan")
        self.assertIsNone(self.trees.merge_base(unrelated))

    def test_a_change_past_the_limit_is_cut_at_a_line_and_the_last_line_says_how_much_more_there_was(self):
        start = self.git(self.origin, "rev-parse", "main")
        head = self.feature("one.txt", "two.txt")
        self.trees.fresh_qa(QA_RUN, head)  # the factory makes the worktree before it reads the change
        whole = self.trees.qa_diff(start, head)
        self.assertNotIn("Cut here", whole)
        with mock.patch.object(worktree, "MAX_DIFF_BYTES", 200):
            cut = self.trees.qa_diff(start, head)
        lines = cut.splitlines()
        self.assertRegex(lines[-1], r"^\(Cut here: \d+ bytes more\)$")
        kept = "\n".join(lines[:-1]) + "\n"
        self.assertTrue(whole.startswith(kept))  # whole lines, as git printed them
        self.assertLessEqual(len(kept.encode()), 200)
        self.assertEqual(len(kept.encode()) + int(re.search(r"\d+", lines[-1]).group()), len(whole.encode()))
        # The unit's diff goes the same way.
        _path, pushed = self.pushed_unit()
        self.assertNotIn("Cut here", self.trees.diff(REQUEST, "u1", pushed))
        with mock.patch.object(worktree, "MAX_DIFF_BYTES", 40):
            self.assertRegex(self.trees.diff(REQUEST, "u1", pushed).splitlines()[-1], r"^\(Cut here: \d+ bytes more\)$")
        # The helper by itself: within the limit whole, past it the whole lines within it; a line too long for it is cut as it is.
        self.assertEqual(worktree.cut_diff(b"a\nb\n", 4), "a\nb\n")
        with mock.patch.object(worktree, "MAX_DIFF_BYTES", 4):
            self.assertEqual(worktree.cut_diff(b"ab\ncd\nef\n"[:5], 9), "ab\n(Cut here: 6 bytes more)\n")
            self.assertEqual(worktree.cut_diff(b"abcdefgh"[:5], 8), "abcd(Cut here: 4 bytes more)\n")
            self.assertEqual(worktree.cut_diff("é\n".encode() * 2, 6), "é\n(Cut here: 3 bytes more)\n")  # cut at a line, never inside a character

    def test_tags_are_read_peeled_and_the_nearest_ancestor_tag_is_the_base(self):
        first = self.git(self.origin, "rev-parse", "main")
        self.git(self.side, "tag", "-a", "v1.0.0", "-m", "Release 1.0.0")  # annotated: the tag object is not the commit
        second = self.land("second.txt")
        self.git(self.side, "tag", "v1.1.0")
        third = self.land("third.txt")
        self.git(self.side, "tag", "v2.0.0")
        aside = self.feature("aside.txt", start=first)
        self.git(self.side, "tag", "v1.0.1", aside)  # on another line of history: no ancestor of main's head
        self.git(self.side, "push", "--quiet", "origin", "--tags")
        tags = self.trees.tags()
        self.assertEqual(tags, {"v1.0.0": first, "v1.1.0": second, "v2.0.0": third, "v1.0.1": aside})
        self.assertEqual(self.trees.tag_base(third, tags), ("v1.1.0", second))
        self.assertEqual(self.trees.tag_base(third, {"v1.0.0": first, "v1.0.1": aside, "v2.0.0": third}), ("v1.0.0", first))
        self.assertIsNone(self.trees.tag_base(first, tags))  # nothing before the first
        self.assertEqual(self.trees.tag_base(third, {"gone": "f" * 40, "v1.0.0": first}), ("v1.0.0", first))  # a commit GitHub does not give is passed over
        self.assertEqual(self.trees.qa_commits(second, third).splitlines()[0].split(" ", 1), [third, "third.txt"])
        self.assertNotIn("v1", self.git(self.root / "record" / "git" / "example-org__example-app.git", "tag", "--list"))  # the copy takes no tag names

    def test_ids_and_commits_are_checked_before_they_are_a_path_or_an_argument(self):
        for bad in (REQUEST, "qa-0123456789AB", "qa-012345678", "../qa-0123456789ab", "qa-0123456789ab/x"):
            with self.subTest(bad), self.assertRaisesRegex(WorktreeError, "wrong form"):
                self.trees.qa_path(bad)
        for call in (
            lambda: self.trees.fresh_qa(QA_RUN, "main"),
            lambda: self.trees.merge_base("HEAD"),
            lambda: self.trees.tag_base("--all", {}),
            lambda: self.trees.qa_diff("a" * 40, "refs/factory/base"),
            lambda: self.trees.qa_commits("--output=x", "a" * 40),
        ):
            with self.assertRaisesRegex(WorktreeError, "not a commit"):
                call()
        self.assertEqual(self.trees.tag_base(self.git(self.origin, "rev-parse", "main"), {"v1": "not a sha"}), None)
        self.assertFalse((self.root / "worktrees").exists())
