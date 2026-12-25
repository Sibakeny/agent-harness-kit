"""Where this app may read and write, and the checks that keep a path inside.

Roots (all under the Kiro home, `~/.kiro` unless `AHK_KIRO_HOME` says otherwise; a home Kiro Crew
was told to keep elsewhere with `KIRO_HOME` is not followed, and nothing is saved through the
dashboard then: `check_dashboard_saves_here`):

    agents_dir()            ~/.kiro/agents            definitions (read only: the dashboard saves there)
    project_agents_dir(p)   <project>/.kiro/agents    a project's own definitions
    sessions_dir()          ~/.kiro/crew/sessions     chat and cron records (read only)
    subagents_dir()         ~/.kiro/crew/subagents    subagent records (read only)
    usage_dir()             ~/.kiro/crew/usage/tokens what each turn was billed (read only)
    app_data_dir()          <app>/data                this app's own files (settings, tags, backups)

Every path a request names goes through `inside(root, path)` before it is
opened: `..`, a path outside the root, and a symbolic link under the root are
all refused with `BadRequest`. A project whose `.kiro` or `.kiro/agents` is
itself a symbolic link is refused as well (`LinkedFolder`): a project that
came from somewhere else could point that link at any folder of the machine.
"""
from __future__ import annotations

import errno
import os
import stat
from pathlib import Path

MAX_PATH_LENGTH = 1024


class BadRequest(Exception):
    """The request asked for something this app does not do."""


class EditInFile(BadRequest):
    """The file is written in a way this app does not change; the person edits the file itself."""


class LinkedFolder(BadRequest):
    """A project's `.kiro/agents` is not a folder of its own: a symbolic link, or the machine's own folder by another path."""


class HomeMoved(BadRequest):
    """The dashboard saves agents in another folder than the one this app reads; the app asks it for nothing."""


class NotFound(Exception):
    """What the request named is not there."""


class Conflict(Exception):
    """The file changed since the request last read it."""


def kiro_home() -> Path:
    given = os.environ.get("AHK_KIRO_HOME", "").strip()
    return Path(given).expanduser() if given else Path.home() / ".kiro"


def agents_dir() -> Path:
    return kiro_home() / "agents"


def check_dashboard_saves_here() -> None:
    """HomeMoved when the dashboard would save an agent in another folder than `agents_dir()`.

    Kiro Crew started with `KIRO_HOME` keeps its agents under that folder, and hands the variable to an
    app's backend. This app reads `~/.kiro/agents` (it does not follow a moved home). Asked to save by
    name there, the dashboard would change a file this app has neither looked at nor backed up, so
    nothing is asked. A `KIRO_HOME` that names the folder this app reads changes nothing.
    """
    given = os.environ.get("KIRO_HOME", "").strip()
    if not given:
        return
    theirs = Path(given).expanduser() / "agents"
    mine = agents_dir()
    if same_folder(theirs, mine) or theirs.resolve() == mine.resolve():  # the second: neither is there yet
        return
    raise HomeMoved("Kiro Crew keeps its agents in another folder here (KIRO_HOME); this app does not save there")


def sessions_dir() -> Path:
    return kiro_home() / "crew" / "sessions"


def subagents_dir() -> Path:
    return kiro_home() / "crew" / "subagents"


def usage_dir() -> Path:
    return kiro_home() / "crew" / "usage" / "tokens"


def app_data_dir() -> Path:
    given = os.environ.get("AHK_DATA_DIR", "").strip()
    return Path(given).expanduser() if given else Path(__file__).resolve().parent.parent / "data"


def project_dir(project: str) -> Path:
    """The project folder a request names: an absolute path that is not the home folder or above it."""
    if not isinstance(project, str) or not project or len(project) > MAX_PATH_LENGTH or "\x00" in project or not _writable_text(project):
        raise BadRequest("project is an absolute path of at most 1024 characters")
    path = Path(project)
    if not path.is_absolute() or ".." in path.parts:
        raise BadRequest("project is an absolute path without '..'")
    home = _real(Path.home())
    resolved = _real(path)
    # Compared as folders too, not only as texts: `/USERS/me` on a disk that does not tell capitals
    # from small letters, or the same disk under a second mount point, is the home folder all the same.
    if resolved == home or resolved in home.parents or any(same_folder(path, above) for above in (home, *home.parents)):
        raise BadRequest("the home folder and the folders above it cannot be a project")
    return path


def same_folder(one: Path, other: Path) -> bool:
    """Whether two paths open the same folder or file, however each is spelled."""
    try:
        return os.path.samefile(one, other)
    except OSError:  # one of them is not there
        return False


def project_agents_dir(project: str) -> Path:
    """`<project>/.kiro/agents`, or LinkedFolder when that is not a folder of the project's own.

    That is when `.kiro` or `agents` there is a symbolic link, and when the folder is the machine's
    own agents folder reached by another path: this app does not write that folder.
    """
    kiro = project_dir(project) / ".kiro"
    folder = kiro / "agents"
    if kiro.is_symlink() or folder.is_symlink():
        raise LinkedFolder("the project's .kiro/agents is a symbolic link, which this app does not follow")
    if same_folder(folder, agents_dir()):
        raise LinkedFolder("the project's .kiro/agents is this machine's own agents folder, which is listed without a project")
    return folder


def _real(path: Path) -> Path:
    """The path with its links followed. `Path.resolve` of Python 3.12 raises a RuntimeError for a link that leads to
    itself; this leaves such a link in the path, as later versions do, for the checks here to find."""
    return Path(os.path.realpath(path))


def _writable_text(text: str) -> bool:
    """Whether the text has UTF-8 bytes. Half of a surrogate pair has none, and no folder is called by it."""
    try:
        text.encode("utf-8")
    except UnicodeEncodeError:
        return False
    return True


def inside(root: Path, path: str | Path) -> Path:
    """`path` as a file under `root`, or BadRequest. Relative paths are taken from the root."""
    text = str(path)
    if not text or len(text) > MAX_PATH_LENGTH or "\x00" in text:
        raise BadRequest("path is a file name of at most 1024 characters")
    candidate = Path(text)
    if ".." in candidate.parts:
        raise BadRequest("path may not contain '..'")
    if not candidate.is_absolute():
        candidate = root / candidate
    root_resolved = _real(root)
    try:
        relative = _real(candidate).relative_to(root_resolved)
    except ValueError:
        raise BadRequest("path is outside the folder this app may use") from None
    # Nothing under the root may be a link: a link could point anywhere.
    walk = root_resolved
    for part in relative.parts:
        walk = walk / part
        if walk.is_symlink():
            raise BadRequest("path goes through a symbolic link")
    if candidate.is_symlink():
        raise BadRequest("path is a symbolic link")
    return root_resolved / relative


def read_plain(path: Path, most: int = -1) -> bytes:
    """The bytes of a plain file, or of the plain file a link leads to, at most `most` of them; OSError for anything else.

    Opening a pipe waits for its writer, and none may ever come. So the file is opened without waiting, and it is what
    was opened that is looked at: a pipe that took the file's place a moment ago is not waited for either.
    """
    with open(path, "rb", opener=lambda name, flags: os.open(name, flags | getattr(os, "O_NONBLOCK", 0))) as file:
        if not stat.S_ISREG(os.fstat(file.fileno()).st_mode):
            raise OSError(errno.EINVAL, "not a file")
        return file.read(most)
