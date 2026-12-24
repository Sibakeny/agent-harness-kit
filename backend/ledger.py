"""The run ledger: which agent ran as which subagent, kept after Kiro Crew forgets.

Kiro Crew removes a delivered subagent's record folder after about an hour
(seven days after an abnormal end), and the session file that stays behind
does not carry the agent's name. Without a note of its own this app would say
"never ran" about an agent that ran this morning. So it keeps one small file
in its own data folder:

    runs.json  {"version": 1,
                "runs":  {"<subagent id>": {"agent", "at", "parent", "cwd"}},
                "older": {"<agent name>": {"run_count", "last_active"}}}

`at` is when the run last moved (epoch seconds), `parent` the key of the
session that started it, `cwd` its folder. The task text, the prompt, the
model and the result are never written here.

Only `sync` writes, and only when something changed. The backend's timer
calls it at start and every ten minutes; answering a request never does.

At most `MAX_RUNS` runs are kept one by one. Past that, the oldest runs whose
record Kiro Crew already removed are folded into `older`: only a count and the
last time per agent remain. A run whose record is still on disk is never
folded, so it cannot be counted once from the record and once from `older`.
"""
from __future__ import annotations

import json
from collections.abc import Callable, Iterable

import activity
import paths
import store

FILE_NAME = "runs.json"
VERSION = 1
MAX_RUNS = 2000
MAX_ID = 128
MAX_NAME = 128
MAX_PARENT = 256
MAX_CWD = paths.MAX_PATH_LENGTH
MAX_COUNT = 10**9  # more runs than any machine makes; past it the number is not a count


def path():
    return paths.app_data_dir() / FILE_NAME


def empty() -> dict:
    return {"version": VERSION, "runs": {}, "older": {}}


def load() -> dict:
    """The ledger as it stands on disk. A missing or unreadable file is an empty ledger."""
    return _read()[0]


def merge(data: dict, subagents: Iterable[activity.Subagent]) -> bool:
    """Note every record in `data`; say whether `data` changed.

    A run is keyed by its id, so reading the same record again changes
    nothing. `at` only ever moves forward.
    """
    changed = False
    runs, older = data["runs"], data["older"]
    on_disk: set[str] = set()
    for subagent in subagents:
        entry = _entry(subagent)
        if entry is None:
            continue
        on_disk.add(subagent.id)
        before = runs.get(subagent.id)
        if before is not None:
            entry["at"] = _later(before.get("at"), entry["at"])
        if before != entry:
            runs[subagent.id] = entry
            changed = True
    extra = len(runs) - MAX_RUNS
    if extra > 0:
        gone = sorted((key for key in runs if key not in on_disk), key=lambda key: (runs[key]["at"] or 0.0, key))
        for key in gone[:extra]:
            run = runs.pop(key)
            kept = older.setdefault(run["agent"], {"run_count": 0, "last_active": None})
            kept["run_count"] += 1
            kept["last_active"] = _later(kept["last_active"], run["at"])
            changed = True
    return changed


def sync(now: float, alive: Callable[[int], bool] | None = None) -> bool:
    """Read Kiro Crew's subagent records into the ledger; write it when it changed. Says whether it wrote."""
    data, sound = _read()
    subagents, _problems = activity.read_subagents(now, paths.subagents_dir(), alive or activity.pid_alive)
    changed = merge(data, subagents)
    if not changed and sound:
        return False
    store.write_json(path(), data)
    return True


def _read() -> tuple[dict, bool]:
    """The ledger, and whether the file on disk was sound (an absent file is sound)."""
    try:
        raw = json.loads(paths.read_plain(path()).decode("utf-8"))
    except FileNotFoundError:
        return empty(), True
    except (OSError, ValueError, RecursionError):
        return empty(), False  # treated as empty; the next sync writes a sound file over it
    if not isinstance(raw, dict) or not isinstance(raw.get("runs"), dict) or not isinstance(raw.get("older", {}), dict):
        return empty(), False
    data = empty()
    sound = raw.get("version") == VERSION and "older" in raw
    for key, run in raw["runs"].items():
        cleaned = _clean_run(key, run)
        if cleaned is None:
            sound = False
        else:
            data["runs"][key] = cleaned
    for name, kept in raw.get("older", {}).items():
        cleaned = _clean_older(name, kept)
        if cleaned is None:
            sound = False
        else:
            data["older"][name] = cleaned
    return data, sound


def _entry(subagent: activity.Subagent) -> dict | None:
    """What the ledger keeps of one record, or None for a record it cannot key or name."""
    if not subagent.id or len(subagent.id) > MAX_ID or not subagent.agent or len(subagent.agent) > MAX_NAME:
        return None
    return {
        "agent": subagent.agent,
        "at": subagent.updated_at if subagent.updated_at is not None else subagent.started,
        "parent": subagent.parent_key[:MAX_PARENT],
        "cwd": subagent.cwd[:MAX_CWD],
    }


def _clean_run(key, run) -> dict | None:
    if not isinstance(key, str) or not key or len(key) > MAX_ID or not isinstance(run, dict):
        return None
    agent, at, parent, cwd = run.get("agent"), run.get("at"), run.get("parent", ""), run.get("cwd", "")
    if not isinstance(agent, str) or not agent or len(agent) > MAX_NAME:
        return None
    if not (at is None or _number(at)) or not isinstance(parent, str) or not isinstance(cwd, str):
        return None
    return {"agent": agent, "at": None if at is None else float(at), "parent": parent[:MAX_PARENT], "cwd": cwd[:MAX_CWD]}


def _clean_older(name, kept) -> dict | None:
    if not isinstance(name, str) or not name or len(name) > MAX_NAME or not isinstance(kept, dict):
        return None
    count, last = kept.get("run_count"), kept.get("last_active")
    if not isinstance(count, int) or isinstance(count, bool) or not 0 <= count <= MAX_COUNT or not (last is None or _number(last)):
        return None
    return {"run_count": count, "last_active": None if last is None else float(last)}


def _number(value) -> bool:
    return activity.is_time(value)


def _later(a: float | None, b: float | None) -> float | None:
    if a is None:
        return b
    if b is None:
        return a
    return max(a, b)
