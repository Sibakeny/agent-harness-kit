"""The store on disk: `Store` over the files the resident process and the backend share.

In `record/` in the factory's folder (`<app data>/factory/`, `docs/factory.md` section 8):

    state.json              the whole `FactoryState`; the resident process alone writes it
    inbox/<action id>.json  one `Action` per file, until it is settled
    settled/<action id>.json its `Outcome`; the newest `KEEP_OUTCOMES` stay
    .lock                   held for the moment of a write; an empty file

In the file, the status's `start_with` and `launched_by` stand in the cursor (`_start_way_to_cursor` says why).

(`requests/` beside them is the resident process's own, see `resident.py`.)

Who put an action there is not checked. `record/` is closed to agents by `agentReadOnlyDirs` in `app.json`, and that is
all that keeps a role from posting one. What lies beside `record/`, where earlier versions kept these files and where
roles can write, is not read.

Every file is written beside its place and renamed into it (`store.write_atomic`), so a reader sees
the version before or the version after, never a part, and reads take no lock. A write holds the
lock: two writers with the same revision, or two posts of one id, cannot both succeed. The system
drops the lock when a program dies. What is written is on the disk before it takes its place, so this
holds for a machine that loses power as well.

`settle` writes the outcome first and removes the action after. A crash in between leaves both, and
an action with an outcome is not in the inbox: it is neither given out again nor is its outcome lost.

A state file that is there and cannot be read is `UnreadableState`, for `save` too: it is never taken
for a factory that has not started, and never written over. A file in `inbox/` or `settled/` that is
not one of ours, or is damaged, or was written by a newer version of the app, is passed over and left
where it is, so an action an older resident process does not know waits for the newer one. A file that
is there and cannot be opened just now is none of these: that is an `OSError` with the file's name.
"""
from __future__ import annotations

import errno
import json
import os
import re
import stat
import sys
import threading
import time
from collections.abc import Iterator
from contextlib import contextmanager
from pathlib import Path
from typing import Any

import store as app_files

from .model import LAUNCHERS, SCHEMA_VERSION, START_WAYS, Action, FactoryState, Labels, Malformed, Outcome, Settings, empty_state, from_json, to_json
from .store import KEEP_OUTCOMES, RECORD, DuplicateAction, StaleState, Store, UnknownAction

try:
    import fcntl
except ImportError:  # Windows: writers in one program still wait for each other, two programs do not
    fcntl = None

# The longest action a page can send: 64 KB of text, each character up to six bytes once written as JSON.
MAX_ACTION_BYTES = 512 * 1024
_ACTION_FILE = re.compile(r"(act-[0-9a-f]{12})\.json\Z")
# The settings that came after the first records were written, read with their defaults from `Settings` when a file has no value for
# them. For the first two that is what a factory without them did. `max_parallel_units` and the default of `github_writes_per_hour`
# came together: a file from before them gets 2 units side by side and 120 writes an hour, the shipped defaults, so that an installed
# factory speeds up with the update; a file that names a value, 60 writes an hour say, keeps it. A file from before `language` gets
# Japanese, the shipped default, as a new factory does.
_LATER_SETTINGS = tuple((name, getattr(Settings(), name)) for name in (
    "start_approval_wait_seconds", "start_retries", "max_parallel_units", "github_writes_per_hour",
    "qa_on_pull_requests", "qa_factory_prs", "qa_tag_pattern", "qa_stage_timeout_seconds", "qa_cost_ceiling_usd", "language",
))
# The labels of the QA mode, which a file from before it does not name: the shipped defaults, as with the settings.
_LATER_LABELS = tuple((name, getattr(Labels(), name)) for name in ("qa_trigger", "qa_prefix"))
_THREADS = threading.Lock()


class UnreadableState(Exception):
    """The state file is there and cannot be read: damaged, no permission, or written by another version of the app."""


class DiskStore(Store):
    """The store in `root`, the factory's own folder. Its files are in `folder`, the record's. Both folders are made by
    the first write, not by a read."""

    def __init__(self, root: Path | str):
        self.root = Path(root)
        self.folder = self.root / RECORD
        self._read_state: tuple[tuple[int, int, int], FactoryState] | None = None  # the state file last read, and which one it was
        self._said_open = False  # that the folder cannot be closed to others is said once, not with every write

    # --- state

    def load(self) -> FactoryState:
        return self._load(self._read_state)

    def _load(self, known: tuple[tuple[int, int, int], FactoryState] | None) -> FactoryState:
        path = self.folder / "state.json"
        try:
            self._no_link()
            found = _plain_file(path)
            which = (found.st_mtime_ns, found.st_size, found.st_ino)
            if known is not None and known[0] == which:
                return known[1]
            data = _parse(path.read_bytes())
            if isinstance(data, dict) and data.get("version") != SCHEMA_VERSION:
                raise Malformed(f"it was written as version {str(data.get('version'))[:20]}, and this app reads version {SCHEMA_VERSION}")
            if isinstance(data, dict) and isinstance(data.get("status"), dict):
                data["status"].setdefault("github_default_branch", None)  # a file from before the status had it is still a good one
                _start_way_from_cursor(data)
            _efforts_filled_in(data)
            if isinstance(data, dict) and isinstance(data.get("settings"), dict):
                for name, value in _LATER_SETTINGS:  # a file from before a setting was there has its default, which is what it ran with
                    data["settings"].setdefault(name, value)
                if isinstance(data["settings"].get("labels"), dict):
                    for name, value in _LATER_LABELS:
                        data["settings"]["labels"].setdefault(name, value)
            if isinstance(data, dict):
                data.setdefault("qa_runs", [])  # a file from before the QA mode has no QA runs
                for run in data["qa_runs"] if isinstance(data["qa_runs"], list) else ():
                    if isinstance(run, dict):
                        run.setdefault("waits", [])  # a file from before the reasons a stage waits were written down has none
            state = from_json(FactoryState, data)
        except FileNotFoundError:
            return empty_state()
        except OSError as error:
            raise UnreadableState(f"the factory's state file cannot be opened: {error.strerror}") from error
        except Malformed as error:
            raise UnreadableState(f"the factory's state file cannot be read: {error}") from error
        self._read_state = (which, state)
        return state

    def save(self, state: FactoryState) -> None:
        content = _written(state)
        with self._locked():
            # Read again whatever is remembered: an older file with the same time, size and number would let this one
            # be written over a newer state.
            stored = self._load(None).revision
            if state.revision != stored + 1:
                raise StaleState(f"stored revision is {stored}; got {state.revision}")
            app_files.write_atomic(self.folder / "state.json", content, to_disk=True)

    # --- actions

    def post(self, action: Action) -> None:
        content = _written(action)
        if len(content) > MAX_ACTION_BYTES:
            raise Malformed(f"an action is at most {MAX_ACTION_BYTES} bytes")
        with self._locked():
            waiting = self._subfolder("inbox") / f"{action.id}.json"
            if _is_there(waiting) or _is_there(self._subfolder("settled") / waiting.name):
                raise DuplicateAction(action.id)
            app_files.write_atomic(waiting, content, to_disk=True)

    def inbox(self) -> list[Action]:
        folder = self._subfolder("inbox")
        waiting = _ids(folder)
        settled = set(_ids(self._subfolder("settled")))
        found = [_read_action(folder, action_id) for action_id in waiting if action_id not in settled]
        return sorted((action for action in found if action is not None), key=lambda action: (action.at, action.id))

    def settle(self, outcome: Outcome) -> None:
        content = _written(outcome)
        with self._locked():
            inbox, settled = self._subfolder("inbox"), self._subfolder("settled")
            target = settled / f"{outcome.action_id}.json"
            if _is_there(target) or _read_action(inbox, outcome.action_id) is None:
                raise UnknownAction(outcome.action_id)
            before = _by_age(settled)
            app_files.write_atomic(target, content, to_disk=True)
            # The file's time is the order of settling: later than every other, whatever the clock did meanwhile.
            settled_at = max(time.time_ns(), before[0][0] + 1 if before else 0)
            os.utime(target, ns=(settled_at, settled_at))
            # Every settled action leaves the inbox, one a crash left there included, and only then are old outcomes
            # dropped: the other way round, an action whose outcome is gone would be given out again.
            for action_id in set(_ids(inbox)) & set(_ids(settled)):
                (inbox / f"{action_id}.json").unlink(missing_ok=True)
            for _settled_at, action_id in before[KEEP_OUTCOMES - 1 :]:
                (settled / f"{action_id}.json").unlink(missing_ok=True)

    def outcomes(self, skip_unreadable: bool = False) -> list[Outcome]:
        skipped = OSError if skip_unreadable else FileNotFoundError
        found = []
        try:
            folder = self._subfolder("settled")
            for _settled_at, action_id in _by_age(folder, skipped):
                try:
                    found.append(_read_one(folder, action_id, Outcome))
                except skipped:
                    continue
        except skipped:  # the folder itself
            return []
        return [outcome for outcome in found if outcome is not None][:KEEP_OUTCOMES]

    # --- the folder

    def _subfolder(self, name: str) -> Path:
        """`inbox` or `settled`. A link put in its place is not followed, like the app's backups folder."""
        self._no_link()
        folder = self.folder / name
        if folder.is_symlink():
            raise OSError(errno.ELOOP, f"the factory's {name} folder is a link, which this app does not follow")
        return folder

    def _no_link(self) -> None:
        """Whoever puts a link in the place of the folder would choose what is read as the record."""
        if self.root.is_symlink() or self.folder.is_symlink():
            raise OSError(errno.ELOOP, "the factory's folder is a link, which this app does not follow")

    @contextmanager
    def _locked(self) -> Iterator[None]:
        """One writer at a time, over every program that uses this folder. Makes the folder when it is not there."""
        for folder in (self.root, self.folder):  # one by one: `parents` would make the first with the usual permissions
            folder.mkdir(mode=0o700, parents=True, exist_ok=True)
            self._close_to_others(folder)
        with _THREADS:
            held = os.open(self.folder / ".lock", os.O_RDWR | os.O_CREAT | getattr(os, "O_NOFOLLOW", 0), 0o600)
            try:
                if fcntl is not None:
                    fcntl.flock(held, fcntl.LOCK_EX)
                yield
            finally:
                os.close(held)  # and with it the lock

    def _close_to_others(self, folder: Path) -> None:
        """Take a folder from everyone but its owner, whoever made it first: the roles' files under `requests/` are
        as readable as each role left them. Where the system does not allow that, the write goes on and a line says so."""
        found = os.lstat(folder)
        if stat.S_ISLNK(found.st_mode):
            raise OSError(errno.ELOOP, "the factory's folder is a link, which this app does not follow")
        if not stat.S_IMODE(found.st_mode) & 0o077 or fcntl is None:  # Windows: these permission bits are not its own
            return
        try:
            folder.chmod(stat.S_IMODE(found.st_mode) & 0o700)
        except OSError as error:
            if not self._said_open:
                print(f"agent-harness-kit: the factory's folder could not be made its owner's alone ({error.strerror}).", file=sys.stderr, flush=True)
            self._said_open = True


# The status's names that stand in the cursor on disk, each with the values this version knows.
IN_CURSOR = {"start_with": START_WAYS, "launched_by": LAUNCHERS}


def _start_way_to_cursor(data: dict) -> None:
    """In the file, `status.start_with` and `status.launched_by` stand in the cursor. Versions from before them refuse a status
    with a name they do not know, and with it the whole record; a name more in the cursor they keep and pass over."""
    for name in IN_CURSOR:
        value = data["status"].pop(name)
        if value is not None:
            data["cursor"][name] = value


def _start_way_from_cursor(data: dict) -> None:
    """The other way round. A value this version does not know is none: it is no reason to refuse the record."""
    cursor = data.get("cursor")
    for name, known in IN_CURSOR.items():
        value = cursor.pop(name, None) if isinstance(cursor, dict) else None
        data["status"][name] = value if value in known else None


def _efforts_filled_in(data: Any) -> None:
    """A file from before the reasoning effort was passed on has no `role_efforts` in its settings and no `effort` in its runs. Both
    are read as empty, which is what they were: every role ran at Kiro Crew's default. Anything else about the file is left to
    `from_json`."""
    if not isinstance(data, dict):
        return
    if isinstance(data.get("settings"), dict):
        data["settings"].setdefault("role_efforts", {})
    for request in data.get("requests") if isinstance(data.get("requests"), list) else ():
        if isinstance(request, dict) and isinstance(request.get("runs"), list):
            for run in request["runs"]:
                if isinstance(run, dict):
                    run.setdefault("effort", "")


def _written(value: Any) -> bytes:
    """The value as the bytes of its file, read back once: what a store could not read again is `Malformed` here, before
    it replaces anything."""
    try:
        data = to_json(value)
        if isinstance(value, FactoryState):
            _start_way_to_cursor(data)
        text = json.dumps(data, indent=2, ensure_ascii=False, allow_nan=False) + "\n"
    except (ValueError, RecursionError) as error:
        raise Malformed(f"{type(value).__name__} has no JSON: {error}") from None
    # Half of a surrogate pair has no UTF-8 bytes: it is written as its JSON escape, as `store.write_json` does.
    content = text.encode("utf-8", "backslashreplace")
    again = _parse(content)
    if isinstance(value, FactoryState):
        _start_way_from_cursor(again)
    from_json(type(value), again)
    return content


def _parse(content: bytes) -> Any:
    try:
        return json.loads(content.decode("utf-8"), parse_constant=_not_json)
    except (ValueError, RecursionError) as error:
        raise Malformed(f"not JSON: {error}") from None


def _not_json(word: str) -> None:
    raise Malformed(f"{word} is not JSON")  # NaN and Infinity, which a page cannot read back


def _plain_file(path: Path) -> os.stat_result:
    """The file's own record. A link, a folder or a pipe in its place is `Malformed`: a link could lead anywhere, and
    opening a pipe waits for ever."""
    found = os.lstat(path)
    if not stat.S_ISREG(found.st_mode):
        raise Malformed("it is not a plain file")
    return found


@contextmanager
def _named(name: str) -> Iterator[None]:
    """A failed read names what could not be read, without the folder it is in. A file that is not there stays that."""
    try:
        yield
    except FileNotFoundError:
        raise
    except OSError as error:
        raise OSError(error.errno, f"the factory's {name} cannot be read: {error.strerror}") from error


def _is_there(path: Path) -> bool:
    """Whether the name is taken, by a file or by a link to nowhere. `os.path.lexists` says no when it cannot tell."""
    try:
        with _named(f"{path.parent.name}/{path.name}"):
            os.lstat(path)
    except FileNotFoundError:
        return False
    return True


def _ids(folder: Path) -> list[str]:
    """The action ids the folder has a file for. Anything else in it, a write's temporary file included, is not ours."""
    try:
        with _named(f"{folder.name} folder"):
            names = os.listdir(folder)
    except FileNotFoundError:
        return []
    return [match[1] for name in names if (match := _ACTION_FILE.match(name))]


def _by_age(folder: Path, skipped: type[OSError] = FileNotFoundError) -> list[tuple[int, str]]:
    """The settled files as (time settled, action id), newest first, without those that fail with `skipped`."""
    found = []
    for action_id in _ids(folder):
        try:
            with _named(f"{folder.name}/{action_id}.json"):
                found.append((os.lstat(folder / f"{action_id}.json").st_mtime_ns, action_id))
        except skipped:  # always one that was dropped as an old one just now
            continue
    return sorted(found, reverse=True)


def _read_one(folder: Path, action_id: str, kind: type) -> Any:
    """One action or outcome, or None for a file that is gone, damaged, too large or not that action's.

    A file that cannot be opened just now (too many open files, no permission) is an `OSError` and not None: taken for
    nothing, an action would look as if nobody had asked, and be asked for twice.
    """
    path = folder / f"{action_id}.json"
    try:
        with _named(f"{folder.name}/{path.name}"):
            if _plain_file(path).st_size > MAX_ACTION_BYTES:
                return None
            content = path.read_bytes()
        data = _parse(content)
        if isinstance(data, dict):
            data.setdefault("qa_run_id", None)  # a file from before the QA mode names no QA run
        found = from_json(kind, data)
    except (FileNotFoundError, Malformed):
        return None
    return found if (found.id if kind is Action else found.action_id) == action_id else None


def _read_action(folder: Path, action_id: str) -> Action | None:
    return _read_one(folder, action_id, Action)
