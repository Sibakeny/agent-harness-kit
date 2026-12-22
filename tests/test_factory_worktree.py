"""The factory's clone and worktrees, on small repositories in a temporary folder. No network."""
from __future__ import annotations

import os
import subprocess
import tempfile
import time
import unittest
from pathlib import Path
from unittest import mock

import backend_path  # noqa: F401

from factory import worktree
from factory.worktree import Worktrees, WorktreeError

REPO = "example-org/example-app"
REQUEST = "req-0123456789ab"
BRANCH = f"factory/{REQUEST}-u1-store"


class WorktreeTests(unittest.TestCase):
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
        self.assertEqual(str(caught.exception), "the repository could not be fetched")
        self.assertIn("gone" if "gone" in caught.exception.note else "origin.git", caught.exception.note)

    def test_a_clone_that_was_cut_off_is_made_again(self):
        half = self.trees.clone.with_name(self.trees.clone.name + ".new")
        half.mkdir(parents=True)
        (half / "partial").write_text("x", encoding="utf-8")
        self.assertTrue((self.trees.refresh() / "README").exists())
        self.assertFalse(half.exists())

    def test_neither_the_token_nor_a_git_variable_of_the_caller_reaches_git(self):
        trees = Worktrees(self.root, REPO, environ={"PATH": "/bin", "GIT_DIR": "/elsewhere", "AHK_FACTORY_GITHUB_TOKEN": "x"})
        self.assertEqual(trees._env, {"PATH": "/bin", "GIT_TERMINAL_PROMPT": "0"})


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

    def test_a_git_that_does_not_come_back_is_ended(self):
        with tempfile.TemporaryDirectory() as folder, mock.patch.object(worktree, "BEAT_SECONDS", 0.05), mock.patch.object(worktree, "GIT_SECONDS", 0.1):
            self.assertEqual(self.trees(folder, "exec sleep 60", lambda: None)._run(Path(folder), ("x",))[0], 124)

    def test_what_git_had_started_ends_with_it(self):
        with tempfile.TemporaryDirectory() as folder, mock.patch.object(worktree, "BEAT_SECONDS", 0.05):
            child = Path(folder) / "child"

            def beat() -> None:
                if child.exists() and child.read_text(encoding="utf-8").strip():
                    raise OSError("the status could not be written")

            trees = self.trees(folder, f'sleep 60 & echo $! > "{child}"; wait', beat)
            with self.assertRaisesRegex(OSError, "status"):
                trees._run(Path(folder), ("x",))
            number = int(child.read_text(encoding="utf-8"))
            for _ in range(200):  # it is dead at once; the system takes its number back a moment later
                try:
                    os.kill(number, 0)
                except ProcessLookupError:
                    return
                time.sleep(0.05)
            self.fail("what git had started still runs")


if __name__ == "__main__":
    unittest.main()
