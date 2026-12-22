"""The factory's own clone of the target repository, and one fresh worktree and branch per unit.

    <data>/factory/repos/<owner>__<name>/            the clone; its checkout is the default branch, for reading
    <data>/factory/worktrees/<request id>/<unit id>/ one unit's worktree, on `factory/<request>-<unit>-<slug>`

`git` runs with an argument list, never through a shell; every id and branch
name is checked before it becomes a path or an argument. Nothing here pushes,
and nothing here touches a checkout the factory did not make: a worktree is
removed only when its path is the one this module builds, inside the worktrees
folder, no symbolic link on the way, and `git worktree list` of the factory's
own clone names it.
"""
from __future__ import annotations

import os
import re
import shutil
import signal
import subprocess
import time
from collections.abc import Callable, Mapping
from pathlib import Path

from .model import _REPO, _REQUEST_ID, _SHA, _UNIT_ID

_BRANCH = re.compile(r"factory/req-[0-9a-f]{12}-u[1-9][0-9]?-[a-z0-9](?:[a-z0-9-]{0,38}[a-z0-9])?\Z")
_DEFAULT_BRANCH = re.compile(r"[A-Za-z0-9][A-Za-z0-9._/-]{0,99}\Z")
GIT_SECONDS = 600
BEAT_SECONDS = 20  # between two calls of `beat` while git works


class WorktreeError(Exception):
    """git did not do what was asked. The message is this module's own words; `note` is what git said, not redacted."""

    def __init__(self, message: str, note: str = ""):
        super().__init__(message)
        self.note = note


class Worktrees:
    """`beat` is called every `BEAT_SECONDS` while git works, so that a long clone is not taken for a dead process."""

    def __init__(
        self, root: Path, repo: str, default_branch: str = "main", remote: str | None = None,
        environ: Mapping[str, str] | None = None, beat: Callable[[], None] = lambda: None,
    ):
        if not _REPO.match(repo) or ".." in repo:
            raise WorktreeError("the repository has the form owner/name")
        if not _DEFAULT_BRANCH.match(default_branch) or ".." in default_branch:
            raise WorktreeError("the default branch has no usable name")
        self.root = root.resolve()
        self.clone = self.root / "repos" / repo.replace("/", "__")
        self.folder = self.root / "worktrees"
        self.base = f"origin/{default_branch}"
        self._beat = beat
        self._remote = remote or f"https://github.com/{repo}.git"
        env = {name: value for name, value in (os.environ if environ is None else environ).items() if not name.startswith("GIT_")}
        env.pop("AHK_FACTORY_GITHUB_TOKEN", None)
        self._env = {**env, "GIT_TERMINAL_PROMPT": "0"}  # a missing login is an error, not a question nobody sees

    def path(self, request_id: str, unit_id: str) -> Path:
        if not _REQUEST_ID.match(request_id) or not _UNIT_ID.match(unit_id):
            raise WorktreeError("a request id or a unit id has a wrong form")
        return self.folder / request_id / unit_id

    def refresh(self) -> Path:
        """The clone, made if it is not there, with the newest default branch checked out for reading."""
        if not (self.clone / ".git").is_dir():
            half = self.clone.with_name(self.clone.name + ".new")
            shutil.rmtree(half, ignore_errors=True)  # a clone that was cut off; the name is ours
            half.parent.mkdir(parents=True, exist_ok=True)
            self._git(half.parent, "clone", "--quiet", "--", self._remote, str(half), failed="the repository could not be cloned")
            os.replace(half, self.clone)
        self._git(self.clone, "fetch", "--quiet", "--prune", "origin", failed="the repository could not be fetched")
        self._git(self.clone, "checkout", "--quiet", "--force", "--detach", self.base, failed="the default branch could not be checked out")
        return self.clone

    def fresh(self, request_id: str, unit_id: str, branch: str) -> Path:
        """A new worktree on a new branch from the newest default branch. Called before the unit's first role starts;
        what an earlier try that never came that far left under the same names is replaced."""
        path = self.path(request_id, unit_id)
        self._check_branch(request_id, unit_id, branch)
        self.refresh()
        self.remove(request_id, unit_id)
        if self._try(self.clone, "rev-parse", "--verify", "--quiet", f"refs/heads/{branch}") is not None:
            self._git(self.clone, "branch", "--quiet", "-D", branch, failed="the branch of an earlier try could not be replaced")
        path.parent.mkdir(parents=True, exist_ok=True)
        # `--no-track`: a plain `git push` in this worktree has nowhere to go, least of all the default branch.
        self._git(self.clone, "worktree", "add", "--quiet", "--no-track", "-b", branch, str(path), self.base, failed="the worktree could not be made")
        return path

    def existing(self, request_id: str, unit_id: str, branch: str) -> Path:
        """The unit's worktree as an earlier stage left it, or WorktreeError when it is not there or on another branch."""
        path = self.path(request_id, unit_id)
        self._check_branch(request_id, unit_id, branch)
        if not self._ours(path):
            raise WorktreeError("the unit's worktree is not there any more")
        if self._try(path, "symbolic-ref", "--short", "HEAD") != branch:
            raise WorktreeError("the unit's worktree is not on the unit's branch")
        return path

    def work_problem(self, request_id: str, unit_id: str, branch: str) -> str | None:
        """What keeps the unit's worktree from being a finished piece of work, in our own words, or None."""
        try:
            path = self.existing(request_id, unit_id, branch)
        except WorktreeError as error:
            return str(error)
        if self._git(path, "status", "--porcelain", failed="the worktree could not be read"):
            return "the worktree has changes that are not committed"
        if self._git(path, "rev-list", "--count", f"{self.base}..HEAD", failed="the worktree could not be read") == "0":
            return "the branch has no commit of its own"
        return None

    def pushed_head(self, branch: str) -> str | None:
        """The commit the branch points at on GitHub now, or None when it was not pushed."""
        if not _BRANCH.match(branch):
            raise WorktreeError("the branch has a wrong form")
        answer = self._git(self.clone, "ls-remote", "origin", f"refs/heads/{branch}", failed="the pushed branch could not be read")
        head = answer.split("\t", 1)[0]
        return head if _SHA.match(head) else None

    def diff(self, request_id: str, unit_id: str, head: str | None = None) -> str:
        """The unit's change against the default branch it started from: of `head`, a pushed commit, or of the worktree's."""
        path = self.path(request_id, unit_id)
        if head is None:
            head = "HEAD"
        elif not _SHA.match(head):
            raise WorktreeError("the head is not a commit")
        self._git(path, "fetch", "--quiet", "origin", failed="the repository could not be fetched")
        return self._git(path, "diff", "--no-color", "--no-ext-diff", f"{self.base}...{head}", "--", failed="the change could not be read", strip=False)

    def remove(self, request_id: str, unit_id: str) -> bool:
        """Take the unit's worktree away; True when there was one. The branch stays in the clone."""
        path = self.path(request_id, unit_id)
        if not os.path.lexists(path):
            if self._registered(path):
                self._git(self.clone, "worktree", "prune", failed="a removed worktree could not be forgotten")
            return False
        if not self._ours(path):
            raise WorktreeError("a folder in the place of a worktree is not one the factory made")
        self._git(self.clone, "worktree", "remove", "--force", "--force", str(path), failed="the worktree could not be removed")
        try:
            path.parent.rmdir()  # the request's folder, once its last worktree is gone
        except OSError:
            pass
        return True

    def left(self) -> list[tuple[str, str]]:
        """The (request id, unit id) pairs that have a folder here."""
        return sorted(
            (request.name, unit.name)
            for request in _folders(self.folder) if _REQUEST_ID.match(request.name)
            for unit in _folders(request) if _UNIT_ID.match(unit.name)
        )

    def _ours(self, path: Path) -> bool:
        inside = not path.is_symlink() and not path.parent.is_symlink() and path.resolve() == path and path.is_relative_to(self.folder)
        return inside and path.is_dir() and self._registered(path)

    def _registered(self, path: Path) -> bool:
        if not (self.clone / ".git").is_dir():
            return False
        listed = self._git(self.clone, "worktree", "list", "--porcelain", failed="the worktrees could not be listed").splitlines()
        return f"worktree {path}" in listed

    @staticmethod
    def _check_branch(request_id: str, unit_id: str, branch: str) -> None:
        if not _BRANCH.match(branch) or not branch.startswith(f"factory/{request_id}-{unit_id}-"):
            raise WorktreeError("the branch is not the unit's own")

    def _git(self, where: Path, *args: str, failed: str, strip: bool = True) -> str:
        code, out, err = self._run(where, args)
        if code != 0:
            raise WorktreeError(failed, err)
        return out.strip() if strip else out

    def _try(self, where: Path, *args: str) -> str | None:
        code, out, _err = self._run(where, args)
        return out.strip() if code == 0 else None

    def _run(self, where: Path, args: tuple[str, ...]) -> tuple[int, str, str]:
        try:
            git = subprocess.Popen(
                ["git", "-C", str(where), *args], stdout=subprocess.PIPE, stderr=subprocess.PIPE, stdin=subprocess.DEVNULL, text=True,
                encoding="utf-8", errors="replace", env=self._env, start_new_session=True,
            )
        except FileNotFoundError:
            return 127, "", "git is not on PATH"
        until = time.monotonic() + GIT_SECONDS
        try:
            while True:
                try:
                    out, err = git.communicate(timeout=BEAT_SECONDS)
                    return git.returncode, out, err
                except subprocess.TimeoutExpired:
                    if time.monotonic() >= until:
                        return 124, "", "git did not come back in time"
                    self._beat()
        finally:
            if git.poll() is None:  # out of time, or `beat` could not write: git and what it started end here
                os.killpg(git.pid, signal.SIGKILL)
                git.communicate()


def _folders(folder: Path) -> list[Path]:
    try:
        return [entry for entry in folder.iterdir() if entry.is_dir() and not entry.is_symlink()]
    except OSError:
        return []
