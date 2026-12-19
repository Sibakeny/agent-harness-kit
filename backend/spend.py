"""What each agent cost: Kiro Crew's own per-turn usage rows, added up by agent.

Kiro Crew appends one row per finished turn to
`~/.kiro/crew/usage/tokens/<YYYY-MM-DD>.jsonl` (the day is the machine's own)
and never removes one. A row says which agent answered (`agent`), where
(`slot`, `surface`), with which `model`, the tokens, and what was billed: `cost`
in US dollars on a harness that reports dollars, `credits` on one that bills in
credits. The two are different units and are never added together.

`build(project, days, now)` answers:
    days, since     the window: today and the `days - 1` days before it
    recorded        whether Kiro Crew has written any usage file at all
    total           the same numbers as an agent's, over every agent
    agents          [{name, cost, estimated, credits, turns, unpriced, tokens, last, models, uses}], the most expensive first
    elsewhere       with a project: what cannot be tied to any project (Kiro Crew's own work, a run this app never saw)
    problems        files that could not be read whole

`cost` is only what Kiro Crew wrote down. When a chat or a run is picked up
again, its first turn is written with no amount although it has tokens: Kiro
Crew does not know yet what was billed before. Left out, an agent that is often
continued looks cheaper than it is. So such a turn is given an amount from its
tokens, at the rate the turns with an amount had for the same model and the
same kind of use, and that sum is kept apart in `estimated`. With fewer than
`MIN_PRICED` such turns there is no rate, and the turn is counted in `unpriced`.

A row holds no text of a chat. Nothing is written here; what a closed file adds
up to is kept in memory, and a file is read again only when it changed.
"""
from __future__ import annotations

import json
import threading
from collections.abc import Callable
from dataclasses import dataclass, field, fields
from datetime import date, datetime, timedelta
from pathlib import Path

import activity
import ledger
import paths

DAYS = (7, 30, 90)
DEFAULT_DAYS = 30
MIN_PRICED = 3
MAX_SHARD_BYTES = 64 * 1024 * 1024
MAX_AMOUNT = 1e12  # past it a number in a row is not an amount of anything
MAX_NAME = 128
# What a token of each kind costs next to one of input. These are the ratios of Anthropic's price list (a cache write
# kept for an hour); only the ratios are fixed here, the price itself comes from the rows that have an amount.
WEIGHTS = {"input": 1.0, "output": 5.0, "cache_create": 2.0, "cache_read": 0.1}


@dataclass
class Sum:
    """Added-up rows. `weight` is tokens in units of one input token."""

    turns: int = 0
    cost: float = 0.0
    credits: float = 0.0
    tokens: float = 0.0
    last: float | None = None
    priced_turns: int = 0  # rows with dollars and tokens: these make the rate
    priced_cost: float = 0.0
    priced_weight: float = 0.0
    bare_turns: int = 0  # rows with no amount of either kind
    bare_weight: float = 0.0

    def add(self, other: Sum) -> None:
        for one in fields(self):
            mine, theirs = getattr(self, one.name), getattr(other, one.name)
            if one.name == "last":
                self.last = theirs if mine is None else mine if theirs is None else max(mine, theirs)
            else:
                setattr(self, one.name, mine + theirs)


@dataclass
class Amount:
    """One line of the answer."""

    cost: float = 0.0
    estimated: float = 0.0
    credits: float = 0.0
    turns: int = 0
    unpriced: int = 0
    tokens: float = 0.0
    last: float | None = None
    models: dict[str, Amount] = field(default_factory=dict)
    uses: dict[str, Amount] = field(default_factory=dict)

    def add(self, row: Sum, rate: float | None) -> None:
        self.cost += row.cost
        self.credits += row.credits
        self.turns += row.turns
        self.tokens += row.tokens
        if row.bare_weight > 0 and rate is not None:
            self.estimated += row.bare_weight * rate
        else:
            self.unpriced += row.bare_turns
        if row.last is not None and (self.last is None or row.last > self.last):
            self.last = row.last

    def order(self) -> tuple:
        return (-(self.cost + self.estimated), -self.credits, -self.turns)

    def as_dict(self) -> dict:
        return {
            "cost": round(self.cost, 6),
            "estimated": round(self.estimated, 6),
            "credits": round(self.credits, 6),
            "turns": self.turns,
            "unpriced": self.unpriced,
            "tokens": int(self.tokens),
            "last": activity.iso(self.last),
        }


Key = tuple[str, str, str, str, bool]  # slot, agent, model, surface, whether the rows have no amount but have tokens
_cache: dict[str, tuple[tuple[int, int], dict[Key, Sum], int]] = {}
_lock = threading.Lock()


def build(project: str | None, days: int, now: float, alive: Callable[[int], bool] | None = None) -> dict:
    if days not in DAYS:
        raise paths.BadRequest("days is 7, 30 or 90")
    today = datetime.fromtimestamp(now).date()  # Kiro Crew names a file by the machine's own day
    since = today - timedelta(days=days - 1)
    shards, recorded, problems = _shards(paths.usage_dir(), today - timedelta(days=max(DAYS) - 1), today)
    rates = _rates(shards.values())
    place = _placer(project, now, alive) if project else None
    total, elsewhere, agents = Amount(), Amount(), {}
    for day, rows in shards.items():
        if day < since:
            continue
        for (slot, agent, model, surface, _bare), row in rows.items():
            rate = rates.get((model, surface))
            where = place(slot) if place else True
            if where is None:
                elsewhere.add(row, rate)
            if not where:
                continue
            entry = agents.setdefault(agent, Amount())
            for line in (total, entry, entry.models.setdefault(model, Amount()), entry.uses.setdefault(surface, Amount())):
                line.add(row, rate)
    return {
        "project": project or "",
        "days": days,
        "since": since.isoformat(),
        "now": activity.iso(now),
        "recorded": recorded,
        "total": total.as_dict(),
        "agents": [
            {"name": name, **entry.as_dict(), "models": _parts(entry.models), "uses": _parts(entry.uses)}
            for name, entry in sorted(agents.items(), key=lambda pair: (pair[1].order(), pair[0]))
        ],
        "elsewhere": elsewhere.as_dict(),
        "problems": problems,
    }


def _parts(parts: dict[str, Amount]) -> list[dict]:
    return [{"name": name, **part.as_dict()} for name, part in sorted(parts.items(), key=lambda pair: (pair[1].order(), pair[0]))]


def _rates(shards) -> dict[tuple[str, str], float]:
    """Dollars per unit of weight, per model and kind of use, from every row read that has both dollars and tokens."""
    sums: dict[tuple[str, str], Sum] = {}
    for rows in shards:
        for (_slot, _agent, model, surface, _bare), row in rows.items():
            sums.setdefault((model, surface), Sum()).add(row)
    return {key: one.priced_cost / one.priced_weight for key, one in sums.items() if one.priced_turns >= MIN_PRICED and one.priced_weight > 0}


def _placer(project: str, now: float, alive: Callable[[int], bool] | None) -> Callable[[str], bool | None]:
    """For a row's `slot`: True in this project, False in another one, None when nothing says where it ran."""
    records = activity.load(now, alive)
    inside = activity.filter_project(records, project)
    keys = {session.key for session in inside.sessions}
    placed = {session.key for session in records.sessions if session.project}
    runs = {run.id: run.id in {one.id for one in inside.subagents} for run in records.subagents}
    for run_id, run in ledger.load()["runs"].items():
        if run_id not in runs and (run["parent"] or run["cwd"]):
            runs[run_id] = activity.ran_in(run["parent"], run["cwd"], keys, project)

    def place(slot: str) -> bool | None:
        if slot.startswith("subagent:"):
            return runs.get(slot.removeprefix("subagent:"))
        # A dashboard chat is written without the `dashboard:` its session file is named by.
        for key in (activity.parent_key(slot), activity.parent_key(f"dashboard:{slot}")):
            if key in keys:
                return True
            if key in placed:
                return False
        return None

    return place


def _shards(directory: Path, first: date, last: date) -> tuple[dict[date, dict[Key, Sum]], bool, list[dict]]:
    """The files of those days, added up; whether there is any usage file; and what could not be read."""
    problems: list[dict] = []
    try:
        entries = sorted(directory.iterdir())
    except FileNotFoundError:
        return {}, False, problems
    except OSError as error:
        return {}, False, [{"name": "usage/tokens", "reason": error.strerror or "the folder could not be read"}]
    found: dict[date, dict[Key, Sum]] = {}
    recorded = False
    with _lock:
        for entry in entries:
            day = _day(entry)
            if day is None:
                continue
            recorded = True
            if not first <= day <= last:
                continue
            try:
                stat = entry.stat()
                stamp = (stat.st_mtime_ns, stat.st_size)
                kept = _cache.get(str(entry))
                if kept is None or kept[0] != stamp:
                    kept = (stamp, *_read(entry))
                    _cache[str(entry)] = kept
            except (OSError, ValueError) as error:
                problems.append({"name": entry.name, "reason": (error.strerror if isinstance(error, OSError) else str(error)) or "the file could not be read"})
                continue
            found[day] = kept[1]
            if kept[2]:
                problems.append({"name": entry.name, "reason": f"{kept[2]} lines could not be read"})
        listed = {str(entry) for entry in entries}
        for gone in [key for key in _cache if key not in listed]:
            del _cache[gone]
    return found, recorded, problems


def _day(entry: Path) -> date | None:
    if entry.suffix != ".jsonl":
        return None
    try:
        return datetime.strptime(entry.stem, "%Y-%m-%d").date()
    except ValueError:
        return None


def _read(path: Path) -> tuple[dict[Key, Sum], int]:
    """One file's rows added up, and how many lines were not a row."""
    with path.open("rb") as handle:
        raw = handle.read(MAX_SHARD_BYTES + 1)
    if len(raw) > MAX_SHARD_BYTES:
        raise ValueError("the file is larger than 64 MB")
    lines = raw.split(b"\n")
    lines.pop()  # what follows the last line end: nothing, or a row Kiro Crew is writing at this moment
    sums: dict[Key, Sum] = {}
    broken = 0
    for line in lines:
        if not line.strip():
            continue
        try:
            row = json.loads(line)
        except (ValueError, RecursionError):
            broken += 1
            continue
        if not isinstance(row, dict):
            broken += 1
            continue
        if row.get("_type") == "tokens":
            key, one = _row(row)
            sums.setdefault(key, Sum()).add(one)
    return sums, broken


def _row(row: dict) -> tuple[Key, Sum]:
    cost, credits = _amount(row.get("cost")), _amount(row.get("credits"))
    counts = {kind: _amount(row.get(kind)) for kind in WEIGHTS}
    weight = sum(counts[kind] * WEIGHTS[kind] for kind in WEIGHTS)
    one = Sum(turns=1, cost=cost, credits=credits, tokens=sum(counts.values()), last=activity.parse_time(row.get("ts")))
    if cost > 0 and weight > 0:
        one.priced_turns, one.priced_cost, one.priced_weight = 1, cost, weight
    bare = cost == 0 and credits == 0
    if bare:
        one.bare_turns, one.bare_weight = 1, weight
    return (_name(row.get("slot")), _name(row.get("agent")), _name(row.get("model")), _name(row.get("surface")), bare and weight > 0), one


def _amount(value) -> float:
    """A number of a row, or 0 for what is not one. Compared before it is converted: a row can hold a number no float holds."""
    if isinstance(value, (int, float)) and not isinstance(value, bool) and 0 <= value <= MAX_AMOUNT:
        return float(value)
    return 0.0


def _name(value) -> str:
    return value[:MAX_NAME] if isinstance(value, str) else ""
