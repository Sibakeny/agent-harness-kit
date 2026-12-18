"""Where this app may read and write, and the checks that keep a path inside.

Roots (all under the Kiro home, `~/.kiro` unless `AHK_KIRO_HOME` says otherwise):

    agents_dir()            ~/.kiro/agents            definitions (read only: the dashboard saves there)
    project_agents_dir(p)   <project>/.kiro/agents    a project's own definitions
    sessions_dir()          ~/.kiro/crew/sessions     chat and cron records (read only)
    subagents_dir()         ~/.kiro/crew/subagents    subagent records (read only)
    app_data_dir()          <app>/data                this app's own files (settings, tags, backups)

Every path a request names goes through `inside(root, path)` before it is
opened: `..`, a path outside the root, and a symbolic link under the root are
all refused with `BadRequest`. A project whose `.kiro` or `.kiro/agents` is
itself a symbolic link is refused as well (`LinkedFolder`): a project that
came from somewhere else could point that link at any folder of the machine.
"""
from __future__ import annotations

import os
from pathlib import Path

MAX_PATH_LENGTH = 1024


class BadRequest(Exception):
    """The request asked for something this app does not do."""


class EditInFile(BadRequest):
    """The file is written in a way this app does not change; the person edits the file itself."""


class LinkedFolder(BadRequest):
    """A folder a project brings is a symbolic link, so it could be any folder of the machine."""


class NotFound(Exception):
    """What the request named is not there."""


class Conflict(Exception):
    """The file changed since the request last read it."""


def kiro_home() -> Path:
    given = os.environ.get("AHK_KIRO_HOME", "").strip()
    return Path(given).expanduser() if given else Path.home() / ".kiro"


def agents_dir() -> Path:
    return kiro_home() / "agents"


def sessions_dir() -> Path:
    return kiro_home() / "crew" / "sessions"


def subagents_dir() -> Path:
    return kiro_home() / "crew" / "subagents"


def app_data_dir() -> Path:
    given = os.environ.get("AHK_DATA_DIR", "").strip()
    return Path(given).expanduser() if given else Path(__file__).resolve().parent.parent / "data"


def project_dir(project: str) -> Path:
    """The project folder a request names: an absolute path that is not the home folder or above it."""
    if not isinstance(project, str) or not project or len(project) > MAX_PATH_LENGTH or "\x00" in project:
        raise BadRequest("project is an absolute path of at most 1024 characters")
    path = Path(project)
    if not path.is_absolute() or ".." in path.parts:
        raise BadRequest("project is an absolute path without '..'")
    home = Path.home().resolve()
    resolved = path.resolve()
    if resolved == home or resolved in home.parents:
        raise BadRequest("the home folder and the folders above it cannot be a project")
    return path


def project_agents_dir(project: str) -> Path:
    """`<project>/.kiro/agents`, or LinkedFolder when `.kiro` or `agents` there is a symbolic link."""
    kiro = project_dir(project) / ".kiro"
    folder = kiro / "agents"
    if kiro.is_symlink() or folder.is_symlink():
        raise LinkedFolder("the project's .kiro/agents is a symbolic link, which this app does not follow")
    return folder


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
    root_resolved = root.resolve()
    try:
        relative = candidate.resolve(strict=False).relative_to(root_resolved)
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
