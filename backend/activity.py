"""What Kiro Crew recorded about sessions and subagents, and which of them move now.

Sessions: `~/.kiro/crew/sessions/<kind>_<key>.jsonl`. Only the first line is
read: `{"_type": "metadata", "created_at", "title", "agent", "project",
"turn_in_flight_prompt"?, ...}`. `.lock` files are skipped.

Subagents: `~/.kiro/crew/subagents/<id>/state.json` with `id`, `agent`,
`parent_session` (`dashboard:chat-1-<ts>`), `started`, `updated_at`, `pid`,
`cwd`, `result_complete`, `resolved_model`, `task`. The file is read whole, up
to 1 MB.

A record this app cannot read (not JSON, too large, nested too deep, a number
out of range) is reported in `problems` with its name and the reason, and the
others are still returned. A time that is not a time (see `is_time`) reads as
no time.

"Running":
    a subagent whose result is not complete and whose process is alive, or
    whose `updated_at` is within 120 seconds;
    a chat whose metadata has `turn_in_flight_prompt` and whose file changed
    within 10 minutes.

Times are kept as epoch seconds inside; `iso()` turns one into ISO 8601 UTC
for an answer.
"""
from __future__ import annotations

import json
import os
import re
from collections.abc import Callable
from dataclasses import dataclass
from datetime import datetime, timedelta, timezone
from pathlib import Path

import paths

SUBAGENT_RECENT_SECONDS = 120
CHAT_TURN_SECONDS = 600
TASK_PREVIEW_CHARS = 120
MAX_METADATA_BYTES = 256 * 1024
MAX_STATE_BYTES = 1024 * 1024
# The last second of the year 9999, the latest time a date can say.
MAX_TIME = 253402300799.0
EPOCH = datetime(1970, 1, 1, tzinfo=timezone.utc)
# What one broken record may raise while it is read. It becomes a line in `problems`, never a failed answer.
BROKEN = (OSError, ValueError, RecursionError, OverflowError)
KINDS = (("dashboard_chat-", "chat"), ("subagent_", "subagent"), ("cron_", "cron"))


@dataclass
class Session:
    key: str
    kind: str  # chat | subagent | cron | other
    agent: str
    project: str
    created_at: float | None
    title: str
    in_turn: bool
    updated_at: float
    path: str

    def as_dict(self) -> dict:
        return {
            "key": self.key,
            "kind": self.kind,
            "agent": self.agent,
            "project": self.project,
            "created_at": iso(self.created_at),
            "title": self.title,
            "in_turn": self.in_turn,
            "updated_at": iso(self.updated_at),
        }


@dataclass
class Subagent:
    id: str
    agent: str
    parent_key: str
    started: float | None
    updated_at: float | None
    running: bool
    result_complete: bool
    cwd: str
    model: str
    task_preview: str

    def as_dict(self) -> dict:
        return {
            "id": self.id,
            "agent": self.agent,
            "parent_key": self.parent_key,
            "started": iso(self.started),
            "updated_at": iso(self.updated_at),
            "running": self.running,
            "result_complete": self.result_complete,
            "cwd": self.cwd,
            "model": self.model,
            "task_preview": self.task_preview,
        }


@dataclass
class Activity:
    sessions: list[Session]
    subagents: list[Subagent]
    problems: list[dict]


def is_time(value) -> bool:
    """Whether a number is epoch seconds this app can show: 1970 to the end of the year 9999.

    A record can hold any number: `1e30`, an integer of a thousand digits, NaN.
    Compared, never converted, so none of them raises.
    """
    return isinstance(value, (int, float)) and not isinstance(value, bool) and 0 <= value <= MAX_TIME


def iso(when: float | None) -> str | None:
    """Epoch seconds as ISO 8601 UTC, or None for no time and for a number that is not one."""
    if not is_time(when):
        return None
    return (EPOCH + timedelta(seconds=when)).strftime("%Y-%m-%dT%H:%M:%SZ")


WINDOWS = os.name == "nt"  # there `os.kill(pid, 0)` ends the process instead of asking whether it lives


def pid_alive(pid: int) -> bool:
    """Whether a process with that id exists. A process of another user counts as alive, and so does every id on
    Windows, where the question is not asked: the probe below would end the process there."""
    if not isinstance(pid, int) or isinstance(pid, bool) or pid <= 0:
        return False
    if WINDOWS:
        return True
    try:
        os.kill(pid, 0)
    except ProcessLookupError:
        return False
    except PermissionError:
        return True
    except (OSError, OverflowError):  # OverflowError: a number no process id can be
        return False
    return True


def load(now: float, alive: Callable[[int], bool] | None = None) -> Activity:
    sessions, problems = read_sessions(now, paths.sessions_dir())
    subagents, more = read_subagents(now, paths.subagents_dir(), alive or pid_alive)
    return Activity(sessions, subagents, problems + more)


def read_sessions(now: float, directory: Path) -> tuple[list[Session], list[dict]]:
    found: list[Session] = []
    problems: list[dict] = []
    if not directory.is_dir():
        return found, problems
    for entry in sorted(directory.iterdir()):
        if entry.suffix != ".jsonl" or not entry.is_file():
            continue  # .lock files, attachment folders, and the like
        try:
            found.append(_session(entry, now))
        except BROKEN as error:
            problems.append({"name": entry.name, "reason": _reason(error)})
    return found, problems


def read_subagents(now: float, directory: Path, alive: Callable[[int], bool]) -> tuple[list[Subagent], list[dict]]:
    found: list[Subagent] = []
    problems: list[dict] = []
    if not directory.is_dir():
        return found, problems
    for entry in sorted(directory.iterdir()):
        state = entry / "state.json"
        if not entry.is_dir() or not state.is_file():
            continue
        try:
            found.append(_subagent(entry.name, state, now, alive))
        except BROKEN as error:
            problems.append({"name": entry.name, "reason": _reason(error)})
    return found, problems


def kind_of(key: str) -> str:
    for prefix, kind in KINDS:
        if key.startswith(prefix):
            return kind
    return "other"


def parent_key(parent_session: str) -> str:
    """`dashboard:chat-1-100` names the session file `dashboard_chat-1-100.jsonl`.

    Kiro Crew writes `_` for every character that is not a letter, a digit, `_`, `-` or `.`.
    """
    return re.sub(r"[^\w\-.]", "_", parent_session) if isinstance(parent_session, str) else ""


def filter_project(activity: Activity, project: str | None) -> Activity:
    """Only what happened in one project: sessions whose `project` is it, subagents whose parent is such a session or whose `cwd` is in it."""
    if not project:
        return activity
    wanted = _folder_text(project)
    sessions = [s for s in activity.sessions if _folder_text(s.project) == wanted]
    keys = {s.key for s in sessions}
    subagents = [
        s for s in activity.subagents if ran_in(s.parent_key, s.cwd, keys, project)
    ]
    return Activity(sessions, subagents, activity.problems)


def ran_in(parent: str, cwd: str, keys: set[str], project: str) -> bool:
    """Whether a run belongs to a project: started by one of its sessions (`keys`), or in its folder or one below."""
    wanted = _folder_text(project)
    return parent in keys or _folder_text(cwd) == wanted or _under(cwd, wanted)


def summarize(activity: Activity, ledger: dict | None = None, project: str | None = None) -> dict[str, dict]:
    """Per agent name: when it last moved, how many runs it has, and whether one moves now.

    `activity` is what is on disk now (already narrowed to `project` when one
    is given). `ledger` is this app's own note of earlier subagent runs (see
    `ledger.py`): a run is counted once, from its record while Kiro Crew keeps
    it and from the ledger afterwards. With a project, ledger runs are narrowed
    by the same rule as records, and the folded `older` counts, which no longer
    say where they ran, are left out. `running` comes from the records alone.
    """
    summary: dict[str, dict] = {}

    def note(name: str, when: float | None, running: bool, count: int = 1) -> None:
        if not name:
            return
        entry = summary.setdefault(name, {"last_active": None, "run_count": 0, "running": False})
        entry["run_count"] += count
        entry["running"] = entry["running"] or running
        if when is not None and (entry["last_active"] is None or when > entry["last_active"]):
            entry["last_active"] = when

    for session in activity.sessions:
        note(session.agent, session.updated_at, session.in_turn)
    for subagent in activity.subagents:
        note(subagent.agent, subagent.updated_at if subagent.updated_at is not None else subagent.started, subagent.running)
    if not ledger:
        return summary
    on_disk = {subagent.id for subagent in activity.subagents}
    keys = {session.key for session in activity.sessions}
    wanted = _folder_text(project) if project else ""
    runs = ledger.get("runs")
    for run_id, run in (runs.items() if isinstance(runs, dict) else ()):
        if run_id in on_disk or not isinstance(run, dict):
            continue
        cwd, parent = _text(run.get("cwd")), _text(run.get("parent"))
        if wanted and not ran_in(parent, cwd, keys, wanted):
            continue
        note(_text(run.get("agent")), _number(run.get("at")), False)
    older = ledger.get("older")
    if not wanted and isinstance(older, dict):
        for name, kept in older.items():
            count = kept.get("run_count") if isinstance(kept, dict) else None
            if isinstance(name, str) and isinstance(count, int) and not isinstance(count, bool) and count > 0:
                note(name, _number(kept.get("last_active")), False, count)
    return summary


def _session(path: Path, now: float) -> Session:
    with path.open("rb") as handle:
        first = handle.readline(MAX_METADATA_BYTES)
    if not first.strip():
        raise ValueError("the file is empty")
    meta = json.loads(first.decode("utf-8"))
    if not isinstance(meta, dict) or meta.get("_type") != "metadata":
        raise ValueError("the first line is not metadata")
    updated = path.stat().st_mtime
    in_turn = bool(meta.get("turn_in_flight_prompt")) and now - updated <= CHAT_TURN_SECONDS
    return Session(
        key=path.stem,
        kind=kind_of(path.stem),
        agent=_text(meta.get("agent")),
        project=_text(meta.get("project")),
        created_at=_when(meta.get("created_at")),
        title=_text(meta.get("title")),
        in_turn=in_turn,
        updated_at=updated,
        path=str(path),
    )


def _subagent(folder: str, state_path: Path, now: float, alive: Callable[[int], bool]) -> Subagent:
    with state_path.open("rb") as handle:
        raw = handle.read(MAX_STATE_BYTES + 1)
    if len(raw) > MAX_STATE_BYTES:
        raise ValueError("state.json is larger than 1 MB")
    state = json.loads(raw.decode("utf-8"))
    if not isinstance(state, dict):
        raise ValueError("state.json is not an object")
    complete = bool(state.get("result_complete"))
    updated = _when(state.get("updated_at"))
    recent = updated is not None and now - updated <= SUBAGENT_RECENT_SECONDS
    running = not complete and (alive(state.get("pid")) or recent)
    task = _text(state.get("task")).strip()
    return Subagent(
        id=_text(state.get("id")) or folder,
        agent=_text(state.get("agent")),
        parent_key=parent_key(state.get("parent_session", "")),
        started=_when(state.get("started")),
        updated_at=updated,
        running=running,
        result_complete=complete,
        cwd=_text(state.get("cwd")),
        model=_text(state.get("resolved_model")) or _text(state.get("requested_model")),
        task_preview=task[:TASK_PREVIEW_CHARS],
    )


def parse_time(value) -> float | None:
    """An epoch number or an ISO 8601 text as epoch seconds; anything else is None."""
    return _when(value)


def _when(value) -> float | None:
    """A record's time, an epoch number or an ISO 8601 text, as epoch seconds; None when it is not a time."""
    if isinstance(value, str) and value:
        try:
            parsed = datetime.fromisoformat(value.replace("Z", "+00:00"))
        except ValueError:
            return None
        if parsed.tzinfo is None:
            parsed = parsed.replace(tzinfo=timezone.utc)
        value = (parsed - EPOCH).total_seconds()
    return _number(value)


def _number(value) -> float | None:
    """A number that is a time (see `is_time`) as a float; anything else (a text, a flag, nothing) is None."""
    return float(value) if is_time(value) else None


def _text(value) -> str:
    return value if isinstance(value, str) else ""


def _folder_text(path: str) -> str:
    """A folder's path as it is compared here: as text, tidied. Records are matched by what they say, not by the disk."""
    return os.path.normpath(path) if path else ""


def _under(path: str, folder: str) -> bool:
    return bool(path and folder) and _folder_text(path).startswith(folder.rstrip("/") + "/")


def _reason(error: Exception) -> str:
    if isinstance(error, OSError):
        return error.strerror or "the file could not be read"
    if isinstance(error, RecursionError):
        return "nested too deep"
    if isinstance(error, OverflowError):
        return "a number is out of range"
    return str(error)
