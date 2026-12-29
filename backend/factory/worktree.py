"""The factory's own copy of the target repository, and one repository of its own for each unit.

    <data>/factory/record/git/<owner>__<name>.git    the factory's copy: bare, and closed to agents like the rest of `record`
    <data>/factory/record/git/making/                where a folder for a role is made, before it is handed out
    <data>/factory/record/git/made/<request>-<unit>  a mark for each unit's folder the factory handed out
    <data>/factory/checkouts/<owner>__<name>/        the default branch, for the roles that read
    <data>/factory/worktrees/<request id>/<unit id>/ one unit's worktree, on `factory/<request>-<unit>-<slug>`
    <data>/factory/worktrees/qa/<run id>/            one QA run's worktree: HEAD detached at the commit it checks, no branch
    <data>/factory/gone/                             folders of roles that are taken away

One rule holds it together: the factory's git works on a repository in the
closed folder and on no other. A role has a shell, works at the same time, and
can write in its own folder and in the owner's home. So nothing git would act
on is taken from there: no setting, no hook, no `.git` that points elsewhere. A
folder for a role is made whole in the closed folder and moved out in one step,
and from then on no git of this process works on the repository in it. Nothing
is ever moved the other way: a role that still has its folder open would come
into the closed one with it.

What a role leaves is read as data. The name of its last commit is text in one
small file. Its objects are copied over, and git names each one anew by what is
in it. Its files are compared with that commit by the settings of the copy.
What was pushed is asked of GitHub.

`git` runs with an argument list, never through a shell; every id and branch
name is checked before it becomes a path or an argument. Two things here push,
and nothing else does, no role either: `push`, the unit's own branch at the
commit the role that gets the pull request ready left, and `catch_up`, that
branch forward with the default branch merged in. Both go from the factory's
own repositories to the unit's branch alone, and neither is forced.

This is about git. A machine without Kiro Crew's sandbox has no closed folder,
and what else a role can change in the owner's home is not looked at here.
"""
from __future__ import annotations

import contextlib
import os
import re
import secrets
import shutil
import signal
import stat
import subprocess
import tempfile
import time
from collections.abc import Callable, Iterator, Mapping
from pathlib import Path
from typing import IO

from .model import _QA_RUN_ID, _REPO, _REQUEST_ID, _SHA, _UNIT_ID, Malformed, check_qa_target
from .store import RECORD

_BRANCH = re.compile(r"factory/req-[0-9a-f]{12}-u[1-9][0-9]?-[a-z0-9](?:[a-z0-9-]{0,38}[a-z0-9])?\Z")
_DEFAULT_BRANCH = re.compile(r"[A-Za-z0-9][A-Za-z0-9._/-]{0,99}\Z")
_OLD_GIT_FILE = re.compile(r"gitdir: .*/\.git/worktrees/([A-Za-z0-9]{1,20})\n?\Z")  # what `git worktree add` of earlier versions wrote
_BASE = "refs/factory/base"  # the default branch, in the factory's copy; it is the one name there
RECIPE_PATH = ".factory/qa.md"  # the QA recipe, read from the default branch alone (`recipe`)
MAX_RECIPE_BYTES = 64 * 1024
MAX_DIFF_BYTES = 8 * 1024 * 1024  # of a `diff.patch`, a unit's or a QA run's: what is past it is cut at a line, and the last line says how much
QA_FOLDER = "qa"  # under `worktrees`: no request id looks like it
# A submodule has settings of its own, so no git goes into one. The commit graph is a copy of what the commits say, and a changed
# copy would hide a commit. The lists of ignored files and of attributes are said to be empty, or git opens the ones in their usual
# places. A login comes from `gh` alone: the empty helper takes away every one named before it. `gh` gets the owner's home back.
# When git tidies up the factory's copy, it does so before it ends.
_NOTHING_RUNS = (
    "-c", f"core.hooksPath={os.devnull}", "-c", "core.fsmonitor=false", "-c", "submodule.recurse=false", "-c", "core.commitGraph=false",
    "-c", f"core.excludesFile={os.devnull}", "-c", f"core.attributesFile={os.devnull}", "-c", "credential.helper=",
    "-c", 'credential.helper=!HOME="$AHK_OWNERS_HOME" XDG_CONFIG_HOME="$AHK_OWNERS_CONFIG_HOME" gh auth git-credential',
    "-c", "gc.autoDetach=false", "-c", "maintenance.autoDetach=false",
)
_NO_LOGIN = re.compile(r"could not read (?:Username|Password)|Authentication failed for")  # `gh` gave none, half of one, or one that was refused
_REJECTED = re.compile(r"\[rejected\]|non-fast-forward|fetch first|stale info")  # git's words when GitHub's branch holds commits the pushed one does not
_NO_TIDYING = ("-c", "gc.auto=0", "-c", "maintenance.auto=false")  # in a folder that is handed out: nothing may still work there then
OLDEST_GIT = (2, 32)  # the first that knows GIT_CONFIG_GLOBAL; one before it reads the home's settings and does not say so
MAX_SETTINGS_BYTES = 1024 * 1024  # of one file of the owner's git settings, and of their list of ignored files
MAX_BRANCHES_BYTES = 64 * 1024 * 1024  # of the file git packs the names of branches and tags in
GIT_SECONDS = 600
BEAT_SECONDS = 20  # between two calls of `beat` while git works


class WorktreeError(Exception):
    """git did not do what was asked. The message is this module's own words; `note` is what git said, not redacted."""

    def __init__(self, message: str, note: str = ""):
        super().__init__(message)
        self.note = note


class NoSuchBranch(WorktreeError):
    """GitHub has no branch of the name the settings give: no other clone would have it either."""


class NotMerged(WorktreeError):
    """The default branch and the unit's do not go together by themselves."""


class NotPushed(WorktreeError):
    """GitHub did not take the unit's branch: it moved there, or nothing reaches it."""


class NotPlaced(WorktreeError):
    """The merge commit was pushed, and then the folder with it could not be put in the worktree's place: GitHub has the
    commit, the worktree does not."""


def in_place(path: Path) -> bool:
    """Whether a path is where it says: no symbolic link stands on the way to it, nor in its place. Asked before the
    factory reads, writes or removes anything in a folder a role can write in. A path that is not there yet can be in place."""
    try:
        # Since Python 3.13 `resolve` leaves a link that points at itself as it is, so each step is looked at too.
        return path.resolve() == path and not any(one.is_symlink() for one in (path, *path.parents))
    except (OSError, RuntimeError):  # what it raised before that
        return False


def without_settings(environ: Mapping[str, str]) -> dict[str, str]:
    """An environment in which git reads no settings of the owner's home or of the machine: they can name programs to run, other
    addresses and files to write in, and a role can write in that home. `gh` is started with it, since it may start a git."""
    env = {name: value for name, value in environ.items() if not name.startswith("GIT_")}
    env.pop("AHK_FACTORY_GITHUB_TOKEN", None)
    return {
        **env,
        "GIT_CONFIG_GLOBAL": os.devnull,
        "GIT_CONFIG_NOSYSTEM": "1",
        "GIT_ATTR_NOSYSTEM": "1",
        "GIT_TERMINAL_PROMPT": "0",  # a missing login is an error, not a question nobody sees
        "GIT_ASKPASS": "",  # nor one that a program asks, whichever setting or variable names it
    }


def _environment(environ: Mapping[str, str]) -> dict[str, str]:
    """What every git of the factory is started with. The owner's home is not its `HOME` either: git, and what it fetches with, open
    more there than settings, such as a login in `.netrc`, and would wait for a pipe. In the place of it stands one in which no
    file can be. Where the real one is stands under two names git does not know, for `gh` and `_owners`."""
    env = without_settings(environ)
    env["AHK_OWNERS_HOME"], env["AHK_OWNERS_CONFIG_HOME"] = env.pop("HOME", ""), env.pop("XDG_CONFIG_HOME", "")
    return {**env, "HOME": os.devnull, "LC_ALL": "C"}  # and git's words are the ones `_NO_LOGIN` looks for


def git_problem(environ: Mapping[str, str] | None = None) -> str | None:
    """Why the factory cannot work with the `git` on the PATH, or None."""
    try:
        said = subprocess.run(
            ["git", "version"], env=_environment(os.environ if environ is None else environ), stdin=subprocess.DEVNULL, capture_output=True,
            timeout=60, check=False,
        ).stdout.decode("utf-8", "replace")
    except (OSError, subprocess.TimeoutExpired):
        said = ""
    found = re.match(r"git version (\d{1,4})\.(\d{1,4})", said)
    if found and (int(found[1]), int(found[2])) >= OLDEST_GIT:
        return None
    said = f"is {found[1]}.{found[2]}" if found else "does not say its version"
    return "the factory needs git {}.{} or newer, and the one on this process's PATH {}".format(*OLDEST_GIT, said)


class Worktrees:
    """`beat` is called every `BEAT_SECONDS` while git works, so that a long fetch is not taken for a dead process. `warn` gets a line
    of this module's own words when something is left for a person to do and the work goes on."""

    def __init__(
        self, root: Path, repo: str, default_branch: str = "main", remote: str | None = None,
        environ: Mapping[str, str] | None = None, beat: Callable[[], None] = lambda: None, warn: Callable[[str], None] = lambda line: None,
    ):
        if not _REPO.match(repo) or ".." in repo:
            raise WorktreeError("the repository has the form owner/name")
        if not _DEFAULT_BRANCH.match(default_branch) or ".." in default_branch:
            raise WorktreeError("the default branch has no usable name")
        self.root = root.resolve()
        name = repo.replace("/", "__")
        self.clone = self.root / "checkouts" / name
        self.folder = self.root / "worktrees"
        self._closed = self.root / RECORD / "git"
        self._copy, self._making, self._made = self._closed / f"{name}.git", self._closed / "making", self._closed / "made"
        self._before = self.root / "repos" / name / ".git"  # the clone of earlier versions: a worktree they made has its commits there
        self._default = default_branch
        self._beat, self._warn = beat, warn
        self._remote = remote or f"https://github.com/{repo}.git"
        self._transport = "https" if self._remote.startswith("https://") else "file"  # the one way to GitHub
        self._env = {
            **_environment(os.environ if environ is None else environ),
            "GIT_NO_REPLACE_OBJECTS": "1",  # a commit is read as it is, not as `git replace` says
            "GIT_GRAFT_FILE": os.devnull,  # nor with other parents
            "GIT_DEFAULT_REF_FORMAT": "files",  # a branch is a file here, whatever a later git prefers: `_points_at` reads it
        }
        self._rounds = False  # whether `_newest` holds its answer for a round; the resident process asks for rounds, a test does not
        self._newest_head: str | None = None  # the default branch's head as `_newest` fetched it in this round, or None before that

    def new_round(self) -> None:
        """A round begins: the default branch is asked of GitHub once, at the first need, and that head holds for every unit of the
        round. The resident process begins one at every tick, and one more after it merged a pull request in the tick, so that
        nothing after the merge builds on the head before it. Without a round, every call asks anew."""
        self._rounds, self._newest_head = True, None

    def path(self, request_id: str, unit_id: str) -> Path:
        if not _REQUEST_ID.match(request_id) or not _UNIT_ID.match(unit_id):
            raise WorktreeError("a request id or a unit id has a wrong form")
        return self.folder / request_id / unit_id

    def refresh(self) -> Path:
        """The folder for the roles that read: the newest default branch, checked out anew, and nothing else in it. The one before is
        taken away the next time, so a role that is still at work in it reads on."""
        self._newest()
        self._take_away()
        self._hand_out(self.clone)
        return self.clone

    def fresh(self, request_id: str, unit_id: str, branch: str) -> Path:
        """A new worktree on a new branch from the newest default branch. Called before the unit's first role starts;
        what an earlier try that never came that far left in its place is replaced."""
        path = self.path(request_id, unit_id)
        self._check_branch(request_id, unit_id, branch)
        self._newest()
        self.remove(request_id, unit_id)
        try:
            self._mark(path).touch()
        except OSError as error:
            raise WorktreeError("the worktree could not be made", str(error)) from None
        self._hand_out(path, branch)
        return path

    def existing(self, request_id: str, unit_id: str, branch: str) -> Path:
        """The unit's worktree as an earlier stage left it, or WorktreeError when it is not there or on another branch."""
        path = self.path(request_id, unit_id)
        self._check_branch(request_id, unit_id, branch)
        if _text(self._git_of(path)[0] / "HEAD").rstrip("\n") != f"ref: refs/heads/{branch}":
            raise WorktreeError("the unit's worktree is not on the unit's branch")
        return path

    def take_in(self, request_id: str, unit_id: str, branch: str) -> bool:
        """Merge the newest default branch into the unit's, as the role does that gets the pull request ready: on top of what is there,
        never a rebase. True when the unit's branch holds it now, also when it did before and nothing was done. False when that is a
        role's to do, and then the folder stays as it is: there are conflicts, or work in it that the branch does not hold. Called while
        no role works in the folder: a new one takes its place, without the files git ignores."""
        path = self.path(request_id, unit_id)
        self._check_branch(request_id, unit_id, branch)
        if not os.path.lexists(path) and _SHA.match(before := _text(self._mark(path))):
            self._hand_out(path, branch, before)  # a process ended between the two moves in there. The factory's copy has the commits
        self.existing(request_id, unit_id, branch)
        self._newest()
        head = self._bring(path, branch)
        if self._try("merge-base", "--is-ancestor", _BASE, head) is not None:
            return True
        if self._loose(path, head, "the worktree could not be read") or self._more(path, branch, head):
            return False
        try:
            aside, _merged = self._hand_out(path, branch, head, merge=True)
        except NotMerged:
            self._clear()
            return False
        self._take_away(aside)
        return True

    def catch_up(self, request_id: str, unit_id: str, branch: str, head: str) -> str | None:
        """The newest default branch merged into the unit's branch and pushed, so that its pull request's head holds it: the one time
        the factory pushes, and only the unit's own branch, forward. `head` is the commit that was green and READY: the branch has to
        point at it on GitHub and in the worktree, or nothing is done. The answer is the new head, or None when a role has to take
        it in: the folder has work its branch does not hold, the merge has conflicts, or GitHub does not take the push. Then the
        folder stays as it is, as with `take_in`. One window is the exception, `NotPlaced`: the push went through and then the folder
        with the merge commit could not be put in the worktree's place. GitHub's branch is at the merge commit then, while the
        worktree stays at `head`, or is made again there from the mark as after a death between the two moves."""
        path = self.path(request_id, unit_id)
        self._check_branch(request_id, unit_id, branch)
        if not _SHA.match(head):
            raise WorktreeError("the head is not a commit")
        if not os.path.lexists(path) and _SHA.match(before := _text(self._mark(path))):
            self._hand_out(path, branch, before)  # as in `take_in`
        self.existing(request_id, unit_id, branch)
        self._newest()
        if self._bring(path, branch) != head or self.pushed_head(branch) != head:
            return None
        if self._try("merge-base", "--is-ancestor", _BASE, head) is not None:
            return None  # GitHub said the head is behind, and the default branch it gave is in it: nothing to merge, so nothing to push
        if self._loose(path, head, "the worktree could not be read") or self._more(path, branch, head):
            return None
        try:
            aside, merged = self._hand_out(path, branch, head, merge=True, push=True)
        except (NotMerged, NotPushed):
            self._clear()
            return None
        self._take_away(aside)
        return merged

    def push(self, request_id: str, unit_id: str, branch: str, head: str) -> str | None:
        """The unit's branch on GitHub at `head`, the commit the worktree's branch points at, put there by the factory: no role pushes.
        The push goes from the factory's copy to that one branch, forward and never forced; the same head twice changes nothing. The
        answer is None when GitHub's branch points at `head` now, else what a role has to do over, in our own words: `head` is not the
        worktree's commit, or GitHub's branch holds commits that `head` does not, so git left it where it was. Anything else that keeps
        the push from going through is a `WorktreeError`, as with every git of the factory."""
        path = self.path(request_id, unit_id)
        self._check_branch(request_id, unit_id, branch)
        if not _SHA.match(head):
            raise WorktreeError("the head is not a commit")
        self.existing(request_id, unit_id, branch)
        if self._bring(path, branch) != head:
            return "pr.json does not name the commit the worktree's branch points at"
        if self.pushed_head(branch) == head:
            return None
        try:
            self._git(
                *_NO_TIDYING, "push", "--quiet", "--", self._remote, f"{head}:refs/heads/{branch}",
                failed="GitHub did not take the unit's branch", error=NotPushed, transport=self._transport,
            )
        except NotPushed as refused:
            if _REJECTED.search(refused.note):
                return "the branch on GitHub holds commits that the worktree does not: they have to be merged in first"
            raise
        if self.pushed_head(branch) != head:
            raise NotPushed("GitHub did not take the unit's branch", "it does not point the branch at the pushed commit")
        return None

    def work_problem(self, request_id: str, unit_id: str, branch: str) -> str | None:
        """What keeps the unit's worktree from being a finished piece of work, in our own words, or None. It needs no GitHub once the
        factory has its copy."""
        try:
            path = self.existing(request_id, unit_id, branch)
        except WorktreeError as error:
            return str(error)
        head, failed = self._bring(path, branch), "the worktree could not be read"
        if self._loose(path, head, failed):
            return "the worktree has changes that are not committed"
        # The role may have taken in a newer default branch than the factory has seen: those commits are not its own either.
        newer = _points_at(self._git_of(path)[1], f"refs/remotes/origin/{self._default}")
        if self._git("rev-list", "--count", "--ignore-missing", head, f"^{_BASE}", *([f"^{newer}"] if newer else []), failed=failed) == "0":
            return "the branch has no commit of its own"
        return None

    def _loose(self, path: Path, head: str, failed: str) -> bool:
        """Whether the files in a unit's folder are other ones than those of its commit."""
        look = self._empty("look")
        ignored, ends = self._owners()
        try:
            (look / "ignored").write_bytes(ignored)  # git gets a copy, and no path into the owner's home
            # The role's files against its commit. git only reads there; the index it makes for it is its own.
            files = {"GIT_WORK_TREE": str(path), "GIT_INDEX_FILE": str(look / "index")}
            self._git("read-tree", head, failed=failed, env=files)
            owners = "-c", f"core.excludesFile={look / 'ignored'}", "-c", f"core.autocrlf={ends}"
            plain = ("--name-only", "--no-ext-diff", "--no-textconv", "--ignore-submodules=dirty")
            return bool(self._git(*owners, "diff", *plain, head, "--", failed=failed, env=files) or self._git(*owners, "ls-files", "--others", "--exclude-standard", failed=failed, env=files))
        finally:
            drop(look)

    def _more(self, path: Path, branch: str, head: str) -> bool:
        """Whether a unit's folder may have commits that are nowhere else and that its branch does not hold: a stash, another branch, a
        worktree or a repository within it. In a worktree of an earlier version `.git` is a file: those stay in the clone of then."""
        own, (first, _, name) = path / ".git", branch.partition("/")
        if any(os.path.lexists(own / one) for one in ("refs/stash", "modules", "worktrees")):
            return True
        if not (_only(own / "refs/heads", first) and _only(own / "refs/heads" / first, name)):
            return True
        packed = (line.partition(" ")[2] for line in _text(own / "packed-refs", MAX_BRANCHES_BYTES).splitlines())
        if any(one == "refs/stash" or one.startswith("refs/heads/") and one != f"refs/heads/{branch}" for one in packed):
            return True
        return re.search("^160000 ", self._git("ls-tree", "-r", head, failed="the worktree could not be read"), re.MULTILINE) is not None

    def pushed_head(self, branch: str) -> str | None:
        """The commit the branch points at on GitHub now, or None when it was not pushed."""
        if not _BRANCH.match(branch):
            raise WorktreeError("the branch has a wrong form")
        return self._asked(branch, "the pushed branch could not be read")

    def diff(self, request_id: str, unit_id: str, head: str | None = None) -> str:
        """The unit's change against the default branch it started from: of `head`, a pushed commit, or of the worktree's.
        Every changed line is in it: neither `.gitattributes` (`-diff`, a textconv) nor `.gitmodules` can keep one out."""
        path = self.path(request_id, unit_id)
        if head is not None and not _SHA.match(head):
            raise WorktreeError("the head is not a commit")
        store = self._git_of(path)[0]
        self._newest()
        if head is None:
            branch = _text(store / "HEAD").removeprefix("ref: refs/heads/").rstrip("\n")
            self._check_branch(request_id, unit_id, branch)
            head = self._bring(path, branch)
        elif self._try("cat-file", "-e", f"{head}^{{commit}}") is None:
            self._fetch(self._copy, head)  # a commit the copy has under this name is this commit: git names each one by what is in it
        return self._diff(f"{_BASE}...{head}")

    def remove(self, request_id: str, unit_id: str) -> bool:
        """Take the unit's worktree away; True when there was one. What of it cannot be deleted is said, and stops nothing."""
        path = self.path(request_id, unit_id)
        if not in_place(path):
            raise WorktreeError("a link stands in the place of the unit's worktree")
        there = os.path.lexists(path)
        if there and not self._ours(path):
            raise WorktreeError("a folder in the place of a worktree is not one the factory made")
        try:
            if there:
                with _opened(self.root, self.folder.name, request_id) as parent:
                    aside = self._put_aside(unit_id, parent)
                self._take_away(aside)
                with _opened(self.root, self.folder.name) as parent, contextlib.suppress(OSError):
                    os.rmdir(request_id, dir_fd=parent)  # the request's folder, once its last worktree is gone
            self._mark(path).unlink(missing_ok=True)
        except OSError as error:
            raise WorktreeError("the worktree could not be removed", str(error)) from None
        return there

    def left(self) -> list[tuple[str, str]]:
        """The (request id, unit id) pairs that have a folder here."""
        return sorted(
            (request.name, unit.name)
            for request in _folders(self.folder) if _REQUEST_ID.match(request.name)
            for unit in _folders(request) if _UNIT_ID.match(unit.name)
        )

    # --- QA: a folder on one commit, with no branch

    def qa_path(self, run_id: str) -> Path:
        if not _QA_RUN_ID.match(run_id):
            raise WorktreeError("a QA run id has a wrong form")
        return self.folder / QA_FOLDER / run_id

    def fresh_qa(self, run_id: str, head: str, pr_number: int | None = None) -> Path:
        """A worktree for one QA run, HEAD detached at `head`, on no branch: a plain `git push` in it has nowhere to go. The commit is
        taken by its name; the head of a pull request, also a fork's, by GitHub's `refs/pull/<n>/head` when the name alone does not
        give it. Made like a unit's folder: whole in the closed folder, out in one move. What an earlier try left is replaced."""
        path = self.qa_path(run_id)
        if not _SHA.match(head):
            raise WorktreeError("the head is not a commit")
        self._newest()
        self.remove_qa(run_id)
        self._hold(head, pr_number)
        try:
            self._mark(path).touch()
        except OSError as error:
            raise WorktreeError("the worktree could not be made", str(error)) from None
        self._hand_out(path, "", head)
        return path

    def remove_qa(self, run_id: str) -> bool:
        """Take a QA run's worktree away; True when there was one. Like `remove`."""
        path = self.qa_path(run_id)
        if not in_place(path):
            raise WorktreeError("a link stands in the place of the QA run's worktree")
        there = os.path.lexists(path)
        if there and not self._ours(path):
            raise WorktreeError("a folder in the place of a worktree is not one the factory made")
        try:
            if there:
                with _opened(self.root, self.folder.name, QA_FOLDER) as parent:
                    aside = self._put_aside(run_id, parent)
                self._take_away(aside)
            self._mark(path).unlink(missing_ok=True)
        except OSError as error:
            raise WorktreeError("the worktree could not be removed", str(error)) from None
        return there

    def left_qa(self) -> list[str]:
        """The ids of the QA runs that have a folder here."""
        return sorted(run.name for run in _folders(self.folder / QA_FOLDER) if _QA_RUN_ID.match(run.name))

    def merge_base(self, head: str) -> str | None:
        """Where `head` left the default branch as GitHub has it now, in the factory's copy; None when the two share no history."""
        if not _SHA.match(head):
            raise WorktreeError("the head is not a commit")
        self._newest()
        self._hold(head)
        found = self._try("merge-base", _BASE, head)
        return found if found is not None and _SHA.match(found) else None

    def tags(self) -> dict[str, str]:
        """Every tag GitHub has, with the commit it points at: the peeled `^{}` line of an annotated tag, else the line's own. Read of
        GitHub each time; the copy itself takes no tag names (`--no-tags`). A name that could not be a QA target is left out."""
        answer = self._git("ls-remote", "--tags", "--", self._remote, failed="the tags could not be read", git_dir=self._closed / "none", transport=self._transport)
        found: dict[str, str] = {}
        for line in answer.splitlines():
            sha, _, ref = line.partition("	")
            if not ref.startswith("refs/tags/") or not _SHA.match(sha):
                continue
            name, peeled = ref.removeprefix("refs/tags/"), ref.endswith("^{}")
            name = name[:-3] if peeled else name
            try:
                check_qa_target(name)
            except Malformed:
                continue
            if peeled:
                found[name] = sha
            else:
                found.setdefault(name, sha)
        return found

    def tag_base(self, head: str, candidates: Mapping[str, str]) -> tuple[str, str] | None:
        """Of `candidates` (tag name to commit), the one nearest to `head` among those that are its ancestors: (name, commit), or None.
        A tag at `head` itself is no base. Their commits are fetched first, so none is missed for want of its history in the copy;
        one GitHub does not give is passed over."""
        if not _SHA.match(head):
            raise WorktreeError("the head is not a commit")
        self._newest()
        self._hold(head)
        best: tuple[int, str, str] | None = None
        for name, sha in sorted(candidates.items()):
            if sha == head or not _SHA.match(sha):
                continue
            try:
                self._hold(sha)
            except WorktreeError:
                continue
            if self._try("merge-base", "--is-ancestor", sha, head) is None:
                continue
            count = self._try("rev-list", "--count", f"{sha}..{head}")
            if count is None or not count.isdigit():
                continue
            if best is None or int(count) < best[0]:
                best = (int(count), name, sha)
        return None if best is None else (best[1], best[2])

    def qa_diff(self, base: str, head: str) -> str:
        """The change from `base` to `head`, whole, as `diff` reads a unit's."""
        for commit in (base, head):
            if not _SHA.match(commit):
                raise WorktreeError("the base or the head is not a commit")
        return self._diff(f"{base}...{head}")

    def _diff(self, between: str) -> str:
        """`git diff` of `between`, every changed line in it, cut at `MAX_DIFF_BYTES` (`cut_diff`). git writes into a file, so that a
        change of any size takes that much memory and no more."""
        whole = ("--no-color", "--no-ext-diff", "--no-textconv", "--text", "--ignore-submodules=none", "--submodule=short")
        with tempfile.TemporaryFile() as out:
            self._git("diff", *whole, between, "--", failed="the change could not be read", strip=False, into=out)
            out.seek(0)
            return cut_diff(out.read(MAX_DIFF_BYTES + 1), os.fstat(out.fileno()).st_size)

    def qa_commits(self, base: str, head: str) -> str:
        """The commits after `base` up to `head`, one a line: the name and the first line of the message. What roles and people wrote:
        the caller marks it as data."""
        for commit in (base, head):
            if not _SHA.match(commit):
                raise WorktreeError("the base or the head is not a commit")
        return self._git("log", "--format=%H %s", "--no-decorate", f"{base}..{head}", "--", failed="the commits could not be read", strip=False)

    def recipe(self) -> str | None:
        """The default branch's `.factory/qa.md`, as the factory's copy has it now, or None when there is none. Never the checked
        head's: a pull request from outside cannot change what the roles run. WorktreeError when it is larger than 64 KB."""
        self._newest()
        size = self._try("cat-file", "-s", f"{_BASE}:{RECIPE_PATH}")
        if size is None:
            return None
        if not size.isdigit() or int(size) > MAX_RECIPE_BYTES:
            raise WorktreeError(f"the QA recipe `{RECIPE_PATH}` is larger than {MAX_RECIPE_BYTES // 1024} KB")
        return self._git("cat-file", "blob", f"{_BASE}:{RECIPE_PATH}", failed="the QA recipe could not be read", strip=False)

    def _hold(self, commit: str, pr_number: int | None = None) -> None:
        """`commit` in the factory's copy: as it is, else fetched by its name, else by the pull request's ref."""
        if self._try("cat-file", "-e", f"{commit}^{{commit}}") is not None:
            return
        try:
            self._fetch(self._copy, commit)
        except WorktreeError:
            if pr_number is None or not isinstance(pr_number, int) or isinstance(pr_number, bool) or pr_number <= 0:
                raise
            self._fetch(self._copy, f"refs/pull/{pr_number}/head")
        if self._try("cat-file", "-e", f"{commit}^{{commit}}") is None:
            raise WorktreeError("GitHub did not give the commit")

    # --- the factory's copy

    def _newest(self) -> None:
        """The factory's copy, with the default branch as GitHub has it now: asked once a round (`new_round`), since every unit of
        the round builds on the same head. One that git cannot use any more (a lock left by a git that was killed) is made again,
        once. That is done beside it: when GitHub does not answer, the old one stays."""
        if self._rounds and self._newest_head is not None:
            return
        base = self._asked(self._default, "the repository could not be fetched")
        if base is None:
            raise NoSuchBranch(f"GitHub has no branch `{self._default}`: correct the default branch in the factory's settings")
        why = None
        if self._copy.is_dir():
            try:
                self._fetch(self._copy, base, _BASE)
                self._newest_head = base
                return
            except WorktreeError as error:
                why = error
        try:
            new, old = self._empty("copy") / "new", self._making / "copy/old"
            self._git("init", "--quiet", "--bare", "--template=", "--object-format=sha1", failed="the factory's copy of the repository could not be made", git_dir=new)
            self._fetch(new, base, _BASE)
            if os.path.lexists(self._copy):
                os.rename(self._copy, old)
            os.rename(new, self._copy)
            self._empty("copy")
            self._newest_head = base
        except WorktreeError as again:
            if why is None:
                raise
            raise WorktreeError(f"{why}; the factory's copy of it (in factory/record/git in the app's data folder) could not be made again either", again.note or why.note) from None
        except OSError as error:
            raise WorktreeError("the factory's copy of the repository could not be written", str(error)) from None

    def _asked(self, branch: str, failed: str) -> str | None:
        """The commit a branch points at on GitHub now, or None when GitHub has no branch of exactly this name."""
        name = f"refs/heads/{branch}"
        answer = self._git("ls-remote", "--", self._remote, name, failed=failed, git_dir=self._closed / "none", transport=self._transport)
        for line in answer.splitlines():
            head, _, found = line.partition("\t")
            if found == name and _SHA.match(head):  # git also names every branch that only ends like it
                return head
        return None

    def _fetch(self, copy: Path, commit: str, name: str = "") -> None:
        """One commit of GitHub's, under a name of the factory's or under none: a commit that is read at once needs no name, and
        without one there is no lock that a killed git could leave. No branch is taken by the name it has there: on a disk that does
        not tell `MAIN` from `main`, one could stand in the place of the other."""
        self._git(
            "fetch", "--quiet", "--no-tags", "--no-write-fetch-head", "--no-recurse-submodules", "--", self._remote, f"+{commit}:{name}" if name else commit,
            failed="the repository could not be fetched", git_dir=copy, transport=self._transport,
        )

    def _bring(self, path: Path, branch: str) -> str:
        """The last commit of the unit's branch, with all that is new in it, taken into the factory's copy."""
        store, failed = self._git_of(path)[1], "the unit's commits could not be read"
        head = _points_at(store, f"refs/heads/{branch}")
        if head is None:
            raise WorktreeError(failed)
        if self._try("rev-parse", "--verify", "--quiet", f"{_BASE}^{{commit}}") is None:
            self._newest()
        whole = ("rev-list", "--objects", "--quiet", head, f"^{_BASE}")
        if self._try(*whole) is None:
            there = str(store / "objects").replace("\\", "\\\\").replace('"', '\\"')
            with tempfile.TemporaryFile(dir=self._making) as pack:
                self._git("pack-objects", "--quiet", "--revs", "--stdout", failed=failed, env={"GIT_ALTERNATE_OBJECT_DIRECTORIES": f'"{there}"'}, said=f"{head}\n^{_BASE}\n".encode(), into=pack)
                pack.seek(0)
                self._git("index-pack", "--stdin", failed=failed, said=pack)  # it names every object by what is in it,
            self._git(*whole, failed=failed)  # so one with a false name is missing now
        return head

    # --- the folders of the roles

    def _hand_out(self, path: Path, branch: str = "", head: str = "", merge: bool = False, push: bool = False) -> tuple[str | None, str]:
        """A repository of its own in `path`, on `branch` or on none. It is made in the closed folder and moved out whole. The branch
        starts at the default one, or at `head`, a commit in the factory's copy, with the default one merged in when `merge` says
        so, and that pushed when `push` says so. The answer is the name in `factory/gone` of what stood in `path`, and the merge
        commit, or "" when there is none."""
        failed = "the folder for the role could not be made"
        if not in_place(path):
            raise WorktreeError("a link stands in the place of the folder for the role")
        self._clear()
        new, start = self._empty("new"), f"refs/remotes/origin/{self._default}"
        inside = {"failed": failed, "where": new, "git_dir": new / ".git"}
        self._git("init", "--quiet", "--template=", "--object-format=sha1", **inside)
        # A role's `git fetch origin` takes these alone. The star is for git: it is no error when nothing was pushed yet.
        mine = ("-t", f"{branch}*") if branch else ()
        self._git("remote", "add", "-t", self._default, *mine, "origin", self._remote, **inside)
        self._git(*_NO_TIDYING, "fetch", "--quiet", "--no-tags", "--", str(self._copy), f"+{_BASE}:{start}", *([head] if head else []), transport="file", **inside)
        self._git("symbolic-ref", "refs/remotes/origin/HEAD", start, **inside)
        # `--no-track`: a plain `git push` in it has nowhere to go, least of all the default branch.
        self._git("checkout", "--quiet", *(("--no-track", "-b", branch) if branch else ("--detach",)), head or start, **inside)
        merged = ""
        if merge:
            merged = self._merge(start, branch, head, new)
            if push:
                self._push(branch, merged, new)
        try:
            with _opened(self.root, *path.parent.relative_to(self.root).parts) as parent:
                if head:
                    self._mark(path).write_text(head, encoding="utf-8")  # for `take_in`, until the new one is in its place
                aside = self._put_aside(path.name, parent)
                os.rename(new, path.name, dst_dir_fd=parent)
                if head:
                    self._mark(path).write_text("", encoding="utf-8")
                return aside, merged
        except OSError as error:
            if push:  # GitHub has the merge commit by now; the worktree stays at `head`, or is made again there from the mark
                raise NotPlaced("the folder with the merge commit could not be put in the worktree's place", str(error)) from None
            raise WorktreeError(failed, str(error)) from None

    def _clear(self) -> None:
        """Take away what a merge with conflicts, or a process that was killed, left in `making/new`. It has the files of a role's commit,
        and a role can make them so that they cannot be deleted: a folder deeper than the number of files this process may have open.
        So it goes the way of a role's folder, and what stays of it in `factory/gone` stops nobody."""
        if not os.path.lexists(self._making / "new"):
            return
        try:
            with _opened(self.root, *self._making.relative_to(self.root).parts) as parent:
                aside = self._put_aside("new", parent)
        except OSError as error:
            raise WorktreeError("the folder with the factory's record could not be written", str(error)) from None
        self._take_away(aside)

    def _merge(self, start: str, branch: str, head: str, new: Path) -> str:
        """The default branch into the unit's, in a folder that is not handed out yet; the answer is the merge commit. It is by who
        wrote the unit's last one: git knows no name of the owner's here. shortcut: it is not signed; a role has to make it once a
        repository takes signed commits alone."""
        name, _, mail = self._git("log", "-1", "--format=%an%n%ae", head, failed="the unit's commits could not be read").partition("\n")
        by = {f"GIT_{who}_{what}": said for who in ("AUTHOR", "COMMITTER") for what, said in (("NAME", name), ("EMAIL", mail))}
        said = f"Merge {self._default} into {branch}"
        inside = {"where": new, "git_dir": new / ".git"}
        code, _out, err = self._run(*_NO_TIDYING, "merge", "--quiet", "-m", said, start, env=by, **inside)
        if code != 0:
            raise NotMerged("the default branch could not be merged into the unit's", err)
        return self._git("rev-parse", "--verify", "HEAD^{commit}", failed="the unit's commits could not be read", **inside)

    def _push(self, branch: str, commit: str, new: Path) -> None:
        """The unit's branch on GitHub moved forward to `commit`, from a folder that is not handed out yet: the one push of the
        factory's. Nothing is forced: git refuses it when the branch moved there since its head was read, and GitHub's rules hold
        for it as for a role's."""
        self._git(
            *_NO_TIDYING, "push", "--quiet", "--", self._remote, f"{commit}:refs/heads/{branch}",
            failed="GitHub did not take the unit's branch", error=NotPushed, where=new, git_dir=new / ".git", transport=self._transport,
        )

    def _put_aside(self, name: str, parent: int) -> str | None:
        """Move what has this name in an opened folder into `factory/gone`, under a name nobody could foresee, which is the answer."""
        aside = secrets.token_hex(8)
        with contextlib.suppress(OSError):
            os.close(_writable(name, parent))  # a folder is moved only by who may write in it
        with _opened(self.root, "gone") as gone:
            try:
                os.rename(name, aside, src_dir_fd=parent, dst_dir_fd=gone)
            except FileNotFoundError:
                return None
        return aside

    def _take_away(self, name: str | None = None) -> None:
        """Delete one folder that was put aside, or all of them."""
        try:
            with _opened(self.root, "gone") as gone:
                left = [one for one in ([name] if name else os.listdir(gone)) if not _delete(one, gone)]
        except OSError as error:
            raise WorktreeError("the old folders of the roles (factory/gone in the app's data folder) could not be read", str(error)) from None
        if left:
            self._warn(f"old folders of roles that could not be deleted: {len(left)}. They are in factory/gone in the app's data folder; nothing needs them any more")

    def _mark(self, path: Path) -> Path:
        return self._made / f"{path.parent.name}-{path.name}"

    def _ours(self, path: Path) -> bool:
        return in_place(path) and path.is_dir() and (self._mark(path).is_file() or self._before_us(path) is not None)

    def _before_us(self, path: Path) -> Path | None:
        """For a worktree that an earlier version made: the folder with its HEAD, in the clone of then. The two name each other."""
        named = _OLD_GIT_FILE.match(_text(path / ".git"))
        there = self._before / "worktrees" / named[1] if named else None
        return there if there and _text(there / "gitdir").rstrip("\n") == str(path / ".git") else None

    def _git_of(self, path: Path) -> tuple[Path, Path]:
        """Where the unit's HEAD is, and where its branches and objects are. Both are read as files."""
        own = path / ".git"
        if self._ours(path):
            if own.is_dir() and not own.is_symlink():
                return own, own
            if there := self._before_us(path):
                return there, self._before
        raise WorktreeError("the unit's worktree is not there any more")

    @staticmethod
    def _check_branch(request_id: str, unit_id: str, branch: str) -> None:
        if not _BRANCH.match(branch) or not branch.startswith(f"factory/{request_id}-{unit_id}-"):
            raise WorktreeError("the branch is not the unit's own")

    # --- git

    def _owners(self) -> tuple[bytes, str]:
        """The two settings of the owner's that count here, as they do for a role's `git status`: which files to ignore, as the list
        itself, and how lines end. Neither names a program. The two files they can stand in are read here, and git takes the values
        out of the text: nothing in them takes effect. A file they include is not read; out of text git would read it, if it were not
        told. What is not a plain file is not there: a pipe would be waited for."""
        home = Path(self._env["AHK_OWNERS_HOME"] or os.devnull)
        usual = Path(self._env["AHK_OWNERS_CONFIG_HOME"] or home / ".config") / "git"
        ignored, ends = str(usual / "ignore"), ""
        for file in (usual / "config", home / ".gitconfig"):  # the last one counts
            said = _plain_file(file)
            listed = self._try("config", "--file", "-", "--no-includes", "--list", "-z", said=said) if said else None
            for entry in (listed or "").split("\0"):
                name, given, value = entry.partition("\n")
                if name == "core.excludesfile":
                    ignored = value
                elif name == "core.autocrlf":
                    ends = value.lower() if given else "true"
        ignored = os.path.expanduser(f"{home}{ignored[1:]}" if ignored.startswith("~/") else ignored)
        listed = _plain_file(Path(ignored)) if os.path.isabs(ignored) else None
        return listed or b"", ends if ends in ("true", "yes", "on", "1", "input") else "false"

    def _inside(self) -> Path:
        """The closed folder, where every git here starts. A git behind a link in its place would be one a role can reach."""
        if not in_place(self._closed):
            raise WorktreeError("a link stands in the place of the folder with the factory's record")
        try:
            for folder in (self._closed.parent, self._closed, self._making, self._made):
                folder.mkdir(mode=0o700, parents=True, exist_ok=True)
        except OSError as error:
            raise WorktreeError("the folder with the factory's record could not be made", str(error)) from None
        return self._closed

    def _empty(self, name: str) -> Path:
        """An empty folder of this name in `making`, whatever a process that was killed left there."""
        self._inside()
        folder = self._making / name
        try:
            drop(folder)
            folder.mkdir(mode=0o755)
        except OSError as error:
            raise WorktreeError("the folder with the factory's record could not be written", str(error)) from None
        return folder

    def _git(self, *args: str, failed: str, strip: bool = True, error: type[WorktreeError] = WorktreeError, **how) -> str:
        code, out, err = self._run(*args, **how)
        if code != 0:
            raise error(f"{failed}: `gh` gave no login that works, so run `gh auth login`" if _NO_LOGIN.search(err) else failed, err)
        return out.strip() if strip else out

    def _try(self, *args: str, **how) -> str | None:
        code, out, _err = self._run(*args, **how)
        return out.strip() if code == 0 else None

    def _run(
        self, *args: str, where: Path | None = None, git_dir: Path | None = None, transport: str = "", env: Mapping[str, str] | None = None,
        said: bytes | IO[bytes] = b"", into: IO[bytes] | None = None,
    ) -> tuple[int, str, str]:
        """Every git of the factory. It is told which repository to work on and never looks for one, and it may use one transport or
        none, whatever address a setting names.

        `said` is what git reads as its input. It lies in a file: with a pipe, `communicate` of Python 3.12 does not send the rest
        once it was called again after `BEAT_SECONDS`, and git would wait for it."""
        given = {**self._env, "GIT_DIR": str(git_dir or self._copy), "GIT_ALLOW_PROTOCOL": transport, **(env or {})}
        where = where or self._inside()
        try:
            with tempfile.TemporaryFile() if isinstance(said, bytes) and said else contextlib.nullcontext(said or subprocess.DEVNULL) as stdin:
                if isinstance(said, bytes) and said:
                    stdin.write(said)
                    stdin.seek(0)
                git = subprocess.Popen(
                    ["git", *_NOTHING_RUNS, *args], cwd=where, stdin=stdin, stdout=into or subprocess.PIPE, stderr=subprocess.PIPE, text=True,
                    encoding="utf-8", errors="replace", env=given, start_new_session=True,
                )
        except OSError as error:  # no such program, or not allowed; or the folder is not there
            return 127, "", f"git could not be started: {error.strerror or type(error).__name__}"
        until = time.monotonic() + GIT_SECONDS
        try:
            while True:
                try:
                    out, err = git.communicate(timeout=BEAT_SECONDS)
                    return git.returncode, out or "", err
                except subprocess.TimeoutExpired:
                    if time.monotonic() >= until:
                        return 124, "", "git did not come back in time"
                    self._beat()
        finally:
            if git.poll() is None:  # out of time, or `beat` could not write: git and what it started end here
                os.killpg(git.pid, signal.SIGKILL)
                git.communicate()


def cut_diff(content: bytes, size: int) -> str:
    """The text of a diff of `size` bytes, of which `content` is the beginning: whole when it is within `MAX_DIFF_BYTES`, else the
    whole lines within them and a last line `(Cut here: <n> bytes more)`. Bytes that are no UTF-8 are read as git prints them."""
    if size <= MAX_DIFF_BYTES and len(content) <= MAX_DIFF_BYTES:
        return content.decode("utf-8", "replace")
    kept = content[:MAX_DIFF_BYTES]
    end = kept.rfind(b"\n")
    kept = kept[:end + 1] if end >= 0 else kept
    return kept.decode("utf-8", "replace") + f"(Cut here: {size - len(kept)} bytes more)\n"


def _plain_file(path: Path, most: int = MAX_SETTINGS_BYTES) -> bytes | None:
    """What a plain file says, or None. A link is followed: people keep their settings elsewhere. `O_NONBLOCK`: opening a pipe would
    wait for its writer."""
    try:
        opened = os.open(path, os.O_RDONLY | os.O_NONBLOCK)
    except OSError:
        return None
    try:
        if not stat.S_ISREG(os.fstat(opened).st_mode):
            return None
        with os.fdopen(opened, "rb", closefd=False) as file:
            content = file.read(most + 1)
    except OSError:
        return None
    finally:
        os.close(opened)
    return content if len(content) <= most else None


def drop(path: Path) -> None:
    """Take a folder of ours away, or the link or file in its place. The caller has looked at the way to it (`in_place`)."""
    if path.is_symlink() or path.is_file():
        path.unlink()
    elif path.exists():
        shutil.rmtree(path)


def _text(path: Path, most: int = MAX_SETTINGS_BYTES) -> str:
    """What a plain file a role could have written says, or "" when there is none."""
    return (_plain_file(path, most) or b"").decode("utf-8", "replace")


def _points_at(store: Path, name: str) -> str | None:
    """The commit a branch in a role's `.git` points at. It has a file of its own until `git gc` writes many into one."""
    said = _text(store / name)
    if not said:
        listed = (line.partition(" ") for line in _text(store / "packed-refs", MAX_BRANCHES_BYTES).splitlines())
        said = next((commit for commit, _, found in listed if found == name), "")
    said = said.strip()
    return said if _SHA.match(said) else None


def _only(folder: Path, name: str) -> bool:
    """Whether a folder has nothing in it but what has this name. True also when there is no such folder."""
    try:
        return set(os.listdir(folder)) <= {name}
    except (FileNotFoundError, NotADirectoryError):
        return True
    except OSError:
        return False


@contextlib.contextmanager
def _opened(root: Path, *steps: str) -> Iterator[int]:
    """A folder below `root`, made where it is not there, and opened step by step: a link on the way is an error, also one that a
    role puts there in this moment."""
    how = os.O_RDONLY | os.O_DIRECTORY | os.O_NOFOLLOW
    at = os.open(root, how)
    try:
        for step in steps:
            with contextlib.suppress(FileExistsError):
                os.mkdir(step, dir_fd=at)
            inner = os.open(step, how, dir_fd=at)
            os.close(at)
            at = inner
        yield at
    finally:
        os.close(at)


def _writable(name: str, parent: int) -> int:
    """The folder of this name in an opened one, opened, with the right to write in it given back: some tools take it from what they
    keep. By its number and never by its path, where a link could stand by then."""
    folder = os.open(name, os.O_RDONLY | os.O_DIRECTORY | os.O_NOFOLLOW, dir_fd=parent)
    try:
        os.fchmod(folder, 0o700)
    except OSError:
        os.close(folder)
        raise
    return folder


def _delete(name: str, parent: int) -> bool:
    """Take away what has this name in an opened folder, and never what a link names. Whether nothing of it is left: what cannot be
    taken away stays, and the rest goes."""
    try:
        os.unlink(name, dir_fd=parent)
        return True
    except FileNotFoundError:
        return True
    except OSError:
        pass  # a folder, or a file nobody may take away
    try:
        folder = _writable(name, parent)
        try:
            for one in os.listdir(folder):
                _delete(one, folder)
        finally:
            os.close(folder)
        os.rmdir(name, dir_fd=parent)
    except (OSError, RecursionError):
        return False
    return True


def _folders(folder: Path) -> list[Path]:
    try:
        return [entry for entry in folder.iterdir() if entry.is_dir() and not entry.is_symlink()]
    except OSError:
        return []
