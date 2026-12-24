"""This app's own files, under `app_data_dir()`.

    settings.json     {"dormant_days": 30}; 1 to 3650 days
    tags.json         {"<agent name>": ["tag", ...]}; a tag is 1 to 32 characters, at most 10 per agent
    backups/          one generation per file this app replaces, named <stem>.<folder hash>.<utc time><suffix>

A backup is the whole file as it was, so it holds whatever the file held, a key
in an MCP server's settings included. Only the owner can read it, the next
backup of the same file replaces it, and one older than 30 days is removed.

Every write goes to a temporary file in the same folder and then `os.replace`,
so a reader never sees half a file. A file that is replaced keeps its
permissions; a new one is the owner's alone.
"""
from __future__ import annotations

import errno
import hashlib
import json
import os
import re
import stat
import sys
import tempfile
import threading
import time
from datetime import datetime, timezone
from pathlib import Path

import paths

try:
    import fcntl
except ImportError:  # Windows
    fcntl = None

DEFAULT_SETTINGS = {"dormant_days": 30}
MIN_DORMANT_DAYS, MAX_DORMANT_DAYS = 1, 3650
MAX_TAG_LENGTH = 32
MAX_TAGS_PER_AGENT = 10
MAX_AGENT_NAME = 128
MAX_TAGGED_AGENTS = 1000
BACKUP_DAYS = 30
# A file name holds 255 bytes on the disks this runs on; a backup's name adds some 45 to the stem.
MAX_BACKUP_STEM_BYTES = 120
_STAMP = r"[0-9]{8}T[0-9]{12}Z"
# A backup's name: <stem>.<8 hex of its folder>.<utc time><.json or .md>.
_BACKUP_NAME = re.compile(r".+\.[0-9a-f]{8}\." + _STAMP + r"\.(?:json|md)\Z", re.DOTALL)  # a file name may hold a line break
# One backup is made at a time: two made at once for one file would each remove the other's as the older one.
_BACKUP_LOCK = threading.Lock()


def settings() -> dict:
    data = _read_json(paths.app_data_dir() / "settings.json")
    days = data.get("dormant_days") if isinstance(data, dict) else None
    if not _days_ok(days):
        days = DEFAULT_SETTINGS["dormant_days"]
    return {"dormant_days": days}


def save_settings(dormant_days) -> dict:
    if not _days_ok(dormant_days):
        raise paths.BadRequest(f"dormant_days is a whole number from {MIN_DORMANT_DAYS} to {MAX_DORMANT_DAYS}")
    write_json(paths.app_data_dir() / "settings.json", {"dormant_days": dormant_days})
    return {"dormant_days": dormant_days}


def tags() -> dict[str, list[str]]:
    data = _read_json(paths.app_data_dir() / "tags.json")
    if not isinstance(data, dict):
        return {}
    return {name: [t for t in value if isinstance(t, str)] for name, value in data.items() if isinstance(name, str) and isinstance(value, list)}


def set_tags(name: str, new_tags) -> dict[str, list[str]]:
    """Replace one agent's tags. An empty list removes the agent from the file."""
    if not isinstance(name, str) or not name.strip() or len(name) > MAX_AGENT_NAME:
        raise paths.BadRequest("name is the agent's name")
    if not isinstance(new_tags, list) or len(new_tags) > MAX_TAGS_PER_AGENT:
        raise paths.BadRequest(f"tags is a list of at most {MAX_TAGS_PER_AGENT}")
    cleaned = []
    for tag in new_tags:
        if not isinstance(tag, str) or not tag.strip() or len(tag) > MAX_TAG_LENGTH or "\n" in tag:
            raise paths.BadRequest(f"a tag is 1 to {MAX_TAG_LENGTH} characters on one line")
        if tag.strip() not in cleaned:
            cleaned.append(tag.strip())
    current = tags()
    if cleaned:
        if name not in current and len(current) >= MAX_TAGGED_AGENTS:
            raise paths.BadRequest("too many tagged agents")
        current[name] = cleaned
    else:
        current.pop(name, None)
    write_json(paths.app_data_dir() / "tags.json", current)
    return current


def backup(path: Path) -> Path:
    """Copy a file into backups/ before it is replaced; then the older backup of the same file is removed.

    The copy is the file's bytes as they are, and it is made first: when the file cannot be read,
    the backup that was there stays.
    """
    with _BACKUP_LOCK:
        folder = _backups_dir()
        folder.mkdir(parents=True, exist_ok=True)
        _keep_to_owner(folder)
        where = hashlib.sha256(os.fsencode(path.parent.resolve())).hexdigest()[:8]
        prefix = f"{_backup_stem(path.stem)}.{where}."
        stamp = datetime.now(timezone.utc).strftime("%Y%m%dT%H%M%S%fZ")
        target = folder / f"{prefix}{stamp}{path.suffix}"
        write_atomic(target, path.read_bytes())
        # This file's backups and no other's: the time comes right after the prefix. A file named
        # `a.<hash>.x.json` has backups that start like those of `a.json`, and they are left alone.
        mine = re.compile(re.escape(prefix) + _STAMP + re.escape(path.suffix) + r"\Z")
        for old in folder.iterdir():
            if old.name != target.name and mine.match(old.name) and old.is_file():
                old.unlink(missing_ok=True)  # the timer that drops old backups may have taken it just now
        drop_old_backups()
        return target


def drop_old_backups(now: float | None = None) -> int:
    """Remove the backups made more than BACKUP_DAYS ago; how many went. A backup is not kept for good.

    Only a file named the way `backup` names one goes: whatever else was put in the folder stays.
    """
    oldest = (time.time() if now is None else now) - BACKUP_DAYS * 86400
    gone = 0
    try:
        entries = list(_backups_dir().iterdir())
    except OSError:  # no backup was ever made, or the folder is not this app's own
        return 0
    for entry in entries:
        try:
            if _BACKUP_NAME.match(entry.name) and not entry.is_symlink() and entry.is_file() and entry.stat().st_mtime < oldest:
                entry.unlink()
                gone += 1
        except OSError:
            continue  # the next round tries again
    return gone


def _keep_to_owner(folder: Path) -> None:
    """Make the backups folder its owner's alone (0700): the copies are 0600 already, this hides their names too.

    It acts on the folder itself: one a link was put in place of is refused, as `_backups_dir` refuses it.
    Where the system does not allow the change (a folder someone else owns, a disk without permission
    bits), the backup is still made and a line says so in the backend's output.
    """
    if not hasattr(os, "O_NOFOLLOW") or not hasattr(os, "O_DIRECTORY") or not hasattr(os, "fchmod"):
        return  # Windows: these permission bits are not its own
    try:
        opened = os.open(folder, os.O_RDONLY | os.O_DIRECTORY | os.O_NOFOLLOW)
    except OSError as error:
        if error.errno in (errno.ELOOP, errno.ENOTDIR):
            raise OSError(errno.ELOOP, "the app's backups folder is a link; nothing is kept there") from None
        return  # not readable: listing it fails below, with its own reason
    try:
        if stat.S_IMODE(os.fstat(opened).st_mode) != 0o700:
            os.fchmod(opened, 0o700)
    except OSError as error:
        print(f"agent-harness-kit: the backups folder could not be made its owner's alone ({error.strerror}). Each copy in it can still be read by its owner alone.", file=sys.stderr, flush=True)
    finally:
        os.close(opened)


def _backups_dir() -> Path:
    """backups/ under the app's data folder. A link put in its place is not followed: OSError says so."""
    folder = paths.app_data_dir() / "backups"
    if folder.is_symlink():
        raise OSError(errno.ELOOP, "the app's backups folder is a link; nothing is kept there")
    return folder


def _backup_stem(stem: str) -> str:
    """The stem as it goes into a backup's name: itself, or a long one cut short with a hash of the whole."""
    whole = stem.encode("utf-8", "surrogateescape")
    if len(whole) <= MAX_BACKUP_STEM_BYTES:
        return stem
    kept = whole[:80].decode("utf-8", "ignore")
    return f"{kept}~{hashlib.sha256(whole).hexdigest()[:12]}"


def write_json(path: Path, data) -> None:
    text = json.dumps(data, indent=2, ensure_ascii=False) + "\n"
    # Half of a surrogate pair has no UTF-8 bytes: it is written as its JSON escape and reads back the same.
    write_atomic(path, text.encode("utf-8", "backslashreplace").decode("utf-8"))


def write_atomic(path: Path, content: str | bytes, to_disk: bool = False) -> None:
    """Write text (as UTF-8) or bytes to a temporary file beside `path`, then put it in its place.

    With `to_disk` the content is on the disk before it takes the place, so a machine that loses power
    keeps the version before or the version after. That costs some milliseconds, so it is asked for.
    """
    path.parent.mkdir(parents=True, exist_ok=True)
    try:
        mode = stat.S_IMODE(path.stat().st_mode)  # a file that is replaced stays as readable as it was
    except OSError:
        mode = None  # a new file is the owner's alone, as `mkstemp` makes it
    # The temporary name does not carry the file's own: a long file name would not fit twice.
    handle, temporary = tempfile.mkstemp(prefix=".ahk-", suffix=".tmp", dir=path.parent)
    try:
        with (os.fdopen(handle, "wb") if isinstance(content, bytes) else os.fdopen(handle, "w", encoding="utf-8")) as out:
            out.write(content)
            if to_disk:
                out.flush()
                _flush(out.fileno())
        if mode is not None:
            os.chmod(temporary, mode)
        os.replace(temporary, path)
        if to_disk:
            _flush_folder(path.parent)
    except BaseException:
        try:
            os.unlink(temporary)
        except OSError:
            pass
        raise


def _flush(opened: int) -> None:
    """Have the disk itself hold what was written. On macOS `fsync` only hands it to the disk, which may keep it in memory."""
    if hasattr(fcntl, "F_FULLFSYNC"):
        try:
            fcntl.fcntl(opened, fcntl.F_FULLFSYNC)
            return
        except OSError:  # a disk that does not know it, such as a network one
            pass
    os.fsync(opened)


def _flush_folder(folder: Path) -> None:
    """Have the disk hold the new name too. The file is in place already: where a folder cannot be flushed (Windows,
    some network disks) a power cut can bring the version before back, whole, and that is no reason to report a failure."""
    try:
        opened = os.open(folder, os.O_RDONLY)
    except OSError:
        return
    try:
        _flush(opened)
    except OSError:
        pass
    finally:
        os.close(opened)


def _read_json(path: Path):
    try:
        return json.loads(paths.read_plain(path).decode("utf-8"))
    except FileNotFoundError:
        return None
    except (OSError, ValueError, RecursionError):
        return None  # an unreadable settings file acts as an absent one; the next save replaces it


def _days_ok(value) -> bool:
    return isinstance(value, int) and not isinstance(value, bool) and MIN_DORMANT_DAYS <= value <= MAX_DORMANT_DAYS
