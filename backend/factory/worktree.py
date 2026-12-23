"""The factory's own clone of the target repository, and one fresh worktree and branch per unit.

    <data>/factory/repos/<owner>__<name>/            the clone; its checkout is the default branch, for reading
    <data>/factory/worktrees/<request id>/<unit id>/ one unit's worktree, on `factory/<request>-<unit>-<slug>`

`git` runs with an argument list, never through a shell; every id and branch
name is checked before it becomes a path or an argument. Nothing here pushes,
and nothing here touches a checkout the factory did not make: the clone and a
worktree are used, written and removed only when no symbolic link stands on
the way to them (`in_place`), and a worktree only when `git worktree list` of
the factory's own clone names it. Before anything is written there git has to
say that it works on this clone's `.git`, so a damaged clone is never taken
for the checkout the data folder may lie in.

The roles that build have a shell and share the clone's `.git`. This process
is not theirs: no hook, no file system monitor and no program out of the
clone's own settings runs in it, and what is fetched comes from the address
this module builds out of the repository's name, whatever `origin` says.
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
from .redact import Redactor

_BRANCH = re.compile(r"factory/req-[0-9a-f]{12}-u[1-9][0-9]?-[a-z0-9](?:[a-z0-9-]{0,38}[a-z0-9])?\Z")
_DEFAULT_BRANCH = re.compile(r"[A-Za-z0-9][A-Za-z0-9._/-]{0,99}\Z")
# The settings `git clone`, `git worktree` and `git push` write themselves. Every other one in the clone's own file is not the
# factory's: a filter, another address (`url.*.insteadOf`), a program for ssh.
_OWN_SETTINGS = re.compile(
    r"core\.(?:repositoryformatversion|filemode|bare|logallrefupdates|ignorecase|precomposeunicode|symlinks)|extensions\.(?:objectformat|refstorage)"
    r"|remote\.origin\.(?:url|fetch)|branch\..*\.(?:remote|merge|rebase)|user\.(?:name|email)",
    re.DOTALL,
)
# A submodule has settings of its own, so no git goes into one. The commit graph is a copy of what the commits say, and a changed
# copy would hide a commit. A login comes from `gh` alone: the empty helper takes away every one named before it.
_NOTHING_RUNS = (
    "-c", f"core.hooksPath={os.devnull}", "-c", "core.fsmonitor=false", "-c", "submodule.recurse=false", "-c", "core.commitGraph=false",
    "-c", f"core.attributesFile={os.devnull}", "-c", "credential.helper=", "-c", "credential.helper=!gh auth git-credential",
)
OLDEST_GIT = (2, 32)  # the first that knows GIT_CONFIG_GLOBAL; one before it reads the home's settings and does not say so
GIT_SECONDS = 600
BEAT_SECONDS = 20  # between two calls of `beat` while git works


class WorktreeError(Exception):
    """git did not do what was asked. The message is this module's own words; `note` is what git said, not redacted."""

    def __init__(self, message: str, note: str = ""):
        super().__init__(message)
        self.note = note


class NoSuchBranch(WorktreeError):
    """GitHub has no branch of the name the settings give: no other clone would have it either."""


def in_place(path: Path) -> bool:
    """Whether a path is where it says: no symbolic link stands on the way to it, nor in its place. Asked before the
    factory reads, writes or removes anything in a folder a role can write in. A path that is not there yet can be in place."""
    try:
        # Since Python 3.13 `resolve` leaves a link that points at itself as it is, so each step is looked at too.
        return path.resolve() == path and not any(one.is_symlink() for one in (path, *path.parents))
    except (OSError, RuntimeError):  # what it raised before that
        return False


def _environment(environ: Mapping[str, str]) -> dict[str, str]:
    """What every git here is started with. It reads no settings of the owner's home or of the machine: they can name programs to
    run, other addresses and files to write in, and a role can write in that home."""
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
    needed = "the factory needs git {}.{} or newer".format(*OLDEST_GIT)
    return f"{needed}, and the one on this process's PATH is {found[1]}.{found[2]}" if found else f"{needed}, and the one on this process's PATH does not say its version"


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
        self.base = f"refs/remotes/origin/{default_branch}"  # whole: a tag may be called `origin/main`
        self._beat = beat
        self._remote = remote or f"https://github.com/{repo}.git"
        self._where = f"the factory's clone (factory/repos/{self.clone.name} in the app's data folder)"
        self._env = {
            **_environment(os.environ if environ is None else environ),
            "GIT_ALLOW_PROTOCOL": "https" if self._remote.startswith("https://") else "file",  # whatever address a setting puts in its place
            "GIT_CEILING_DIRECTORIES": os.pathsep.join(map(str, (self.root, self.clone.parent, self.folder))),  # no repository above is found
            "GIT_NO_REPLACE_OBJECTS": "1",  # a commit is read as it is, not as `git replace` in the clone says
            "GIT_GRAFT_FILE": os.devnull,  # nor with other parents, as the clone's `info/grafts` says
        }

    def path(self, request_id: str, unit_id: str) -> Path:
        if not _REQUEST_ID.match(request_id) or not _UNIT_ID.match(unit_id):
            raise WorktreeError("a request id or a unit id has a wrong form")
        return self.folder / request_id / unit_id

    def refresh(self) -> Path:
        """The clone, made if it is not there, with the newest default branch checked out for reading and nothing else in it.

        A clone git cannot use any more (a lock left by a git that was killed) is made again, once, when no worktree is
        there: a unit's worktree is part of the clone it was made from.
        """
        self._check_places()
        try:
            if not (self.clone / ".git").is_dir():
                self._clone()
            try:
                self._bring_up_to_date()
            except NoSuchBranch:
                raise
            except WorktreeError as error:
                if self.left():
                    raise WorktreeError(f"{error}; {self._where} is not made again while a unit's worktree uses it", error.note) from None
                try:
                    self._clone()
                    self._bring_up_to_date()
                except WorktreeError as again:
                    raise WorktreeError(f"{error}; {self._where} could not be made again either", again.note or error.note) from None
        except OSError as error:
            raise WorktreeError(f"{self._where} could not be written", str(error)) from None
        return self.clone

    def _clone(self) -> None:
        """A new clone in the place of the old one. It is made beside it first: an old one is better than none."""
        half, old = (self.clone.with_name(self.clone.name + end) for end in (".new", ".old"))
        for path in (half, old):  # what an earlier try left; the names are ours
            drop(path)
        half.parent.mkdir(parents=True, exist_ok=True)
        self._git(half.parent, "clone", "--quiet", "--", self._remote, str(half), failed="the repository could not be cloned")
        if os.path.lexists(self.clone):
            os.replace(self.clone, old)
        os.replace(half, self.clone)
        drop(old)

    def _bring_up_to_date(self) -> None:
        self._own_settings()
        if not self._belongs(self.clone):
            raise WorktreeError("the clone is damaged")
        self._fetch(self.clone)
        if self._try(self.clone, "rev-parse", "--verify", "--quiet", self.base) is None:
            raise NoSuchBranch(f"GitHub has no branch `{self.base.removeprefix('refs/remotes/origin/')}`: correct the default branch in the factory's settings")
        self._git(self.clone, "checkout", "--quiet", "--force", "--detach", self.base, failed="the default branch could not be checked out")
        self._git(self.clone, "clean", "--quiet", "-ffdx", failed="the clone could not be cleaned")

    def _fetch(self, where: Path) -> None:
        self._git(
            where, "fetch", "--quiet", "--prune", "--no-recurse-submodules", "--", self._remote, "+refs/heads/*:refs/remotes/origin/*",
            failed="the repository could not be fetched",
        )

    def _own_settings(self) -> None:
        """Put the clone's own settings back to what the factory's git writes there, before a git that would follow them runs."""
        config = ("config", "--file", str(self.clone / ".git/config"))
        failed = "the settings of the factory's clone could not be read or cleaned"
        listed = self._git(self.clone.parent, *config, "--list", "-z", failed=failed, strip=False)
        found = [entry.partition("\n") for entry in listed.split("\0") if entry]
        for name in sorted({name for name, _, _value in found if not _OWN_SETTINGS.fullmatch(name)}):
            self._git(self.clone.parent, *config, "--unset-all", name, failed=failed)
        if [value for name, _, value in found if name == "remote.origin.url"] != [self._remote]:
            self._git(self.clone.parent, *config, "--replace-all", "remote.origin.url", self._remote, failed=failed)

    def _belongs(self, where: Path) -> bool:
        """Whether git in this folder works on the factory's clone, and on nothing a `.git` there may point at instead."""
        return self._try(where, "rev-parse", "--path-format=absolute", "--git-common-dir") == str(self.clone / ".git")

    def _check_places(self) -> None:
        """Raises `WorktreeError` when a link stands where the factory's clone or its worktrees folder is, or anywhere git
        writes in the clone's `.git`."""
        git = self.clone / ".git"
        if not all(in_place(path) for path in (self.clone, git, self.folder)):
            raise WorktreeError(f"a link stands in the place of {self._where}, of its .git, or of the worktrees folder beside it")
        if link := _link_in(git):
            raise WorktreeError(f"a link stands in the place of a part of {self._where}: {link}")

    def fresh(self, request_id: str, unit_id: str, branch: str) -> Path:
        """A new worktree on a new branch from the newest default branch. Called before the unit's first role starts;
        what an earlier try that never came that far left under the same names is replaced."""
        path = self.path(request_id, unit_id)
        self._check_branch(request_id, unit_id, branch)
        self.refresh()
        if not in_place(path):
            raise WorktreeError("a link stands in the place of the unit's worktree")
        self.remove(request_id, unit_id)
        if self._try(self.clone, "rev-parse", "--verify", "--quiet", f"refs/heads/{branch}") is not None:
            self._git(self.clone, "branch", "--quiet", "-D", branch, failed="the branch of an earlier try could not be replaced")
        path.parent.mkdir(parents=True, exist_ok=True)
        # `--no-track`: a plain `git push` in this worktree has nowhere to go, least of all the default branch.
        self._git(self.clone, "worktree", "add", "--quiet", "--no-track", "-b", branch, "--", str(path), self.base, failed="the worktree could not be made")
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
        if self._git(path, *self._ignore_list(), "status", "--porcelain", "--ignore-submodules=dirty", failed="the worktree could not be read"):
            return "the worktree has changes that are not committed"
        if self._git(path, "rev-list", "--count", f"{self.base}..HEAD", failed="the worktree could not be read") == "0":
            return "the branch has no commit of its own"
        return None

    def _ignore_list(self) -> tuple[str, ...]:
        """The owner's own list of ignored files, as the role's `git status` goes by it. Of the settings that name it only this one
        value is taken, as a path: `config --file` prints it, and nothing else in there takes effect. Without one git looks at its
        usual place in the home by itself."""
        home, named = Path(self._env.get("HOME") or os.devnull), None
        for file in (Path(self._env.get("XDG_CONFIG_HOME") or home / ".config") / "git/config", home / ".gitconfig"):  # the last one counts
            value = self._try(self.clone.parent, "config", "--file", str(file), "--includes", "--get", "core.excludesFile")
            named = named if value is None else value
        return () if named is None else ("-c", f"core.excludesFile={named}")

    def pushed_head(self, branch: str) -> str | None:
        """The commit the branch points at on GitHub now, or None when it was not pushed."""
        if not _BRANCH.match(branch):
            raise WorktreeError("the branch has a wrong form")
        self._check_places()
        self._own_settings()
        answer = self._git(self.clone, "ls-remote", "--", self._remote, f"refs/heads/{branch}", failed="the pushed branch could not be read")
        head = answer.split("\t", 1)[0]
        return head if _SHA.match(head) else None

    def diff(self, request_id: str, unit_id: str, head: str | None = None) -> str:
        """The unit's change against the default branch it started from: of `head`, a pushed commit, or of the worktree's.
        Every changed line is in it: neither `.gitattributes` (`-diff`, a textconv) nor `.gitmodules` can keep one out."""
        path = self.path(request_id, unit_id)
        if head is None:
            head = "HEAD"
        elif not _SHA.match(head):
            raise WorktreeError("the head is not a commit")
        if not self._ours(path):
            raise WorktreeError("the unit's worktree is not there any more")
        self._fetch(path)
        whole = ("--no-color", "--no-ext-diff", "--no-textconv", "--text", "--ignore-submodules=none", "--submodule=short")
        return self._git(path, "diff", *whole, f"{self.base}...{head}", "--", failed="the change could not be read", strip=False)

    def remove(self, request_id: str, unit_id: str) -> bool:
        """Take the unit's worktree away; True when there was one. The branch stays in the clone."""
        path = self.path(request_id, unit_id)
        if not os.path.lexists(path) and in_place(path):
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
        return in_place(path) and path.is_dir() and self._registered(path) and self._belongs(path)

    def _registered(self, path: Path) -> bool:
        if not (self.clone / ".git").is_dir():
            return False
        self._check_places()
        self._own_settings()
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
                ["git", *_NOTHING_RUNS, "-C", str(where), *args], stdout=subprocess.PIPE, stderr=subprocess.PIPE, stdin=subprocess.DEVNULL, text=True,
                encoding="utf-8", errors="replace", env=self._env, start_new_session=True,
            )
        except OSError as error:  # no such program, or not allowed; or the folder is not there
            return 127, "", f"git could not be started: {error.strerror or type(error).__name__}"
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


def drop(path: Path) -> None:
    """Take a folder of ours away, or the link or file in its place. The caller has looked at the way to it (`in_place`)."""
    if path.is_symlink() or path.is_file():
        path.unlink()
    elif path.exists():
        shutil.rmtree(path)


def _link_in(git: Path) -> str:
    """The name of a symbolic link in a `.git`, from there on, or "". Of `objects` only its own folders are looked at: what is
    in them has the name of its content and is never written twice. Nothing in a folder of hooks is: git writes none there
    and the factory's runs none, and a person's template may put links there. A role's git may work there now, so a file can be
    gone when we come to it."""
    left = [git]
    while left:
        folder = left.pop()
        try:
            with os.scandir(folder) as entries:
                for entry in entries:
                    if not entry.is_symlink() and not entry.is_dir(follow_symlinks=False):
                        continue
                    name = Path(entry.path).relative_to(git.parent)
                    if entry.is_symlink():
                        # A role can have named it: as one short word that is no secret, no address and no person's name to call.
                        return re.sub(r"[^\w./-]", "?", Redactor({}).line(str(name), 100), flags=re.ASCII)
                    submodule = name.parts[1] == "modules" or name.parts[1] == "worktrees" and name.parts[3:4] == ("modules",)
                    hooks = entry.name == "hooks" and (folder == git or submodule)
                    if folder != git / "objects" and not hooks:
                        left.append(Path(entry.path))
        except (FileNotFoundError, NotADirectoryError):
            pass
        except OSError as error:
            raise WorktreeError("a folder of the factory's clone could not be read", str(error)) from None
    return ""


def _folders(folder: Path) -> list[Path]:
    try:
        return [entry for entry in folder.iterdir() if entry.is_dir() and not entry.is_symlink()]
    except OSError:
        return []
