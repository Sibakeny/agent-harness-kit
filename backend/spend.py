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

`cost` is only what Kiro Crew wrote down. The first turn on a conversation
Kiro Crew loads again is written with tokens and no amount: a run picked up
again, the first answer after a restart, a subagent that reuses an earlier
conversation. Kiro Crew does not know yet what was billed before. Left out, an
agent that is often continued looks cheaper than it is. So such a turn is given
an amount from its tokens, at the rate the turns with an amount had for the same
model and the same kind of use (`_rate` says how the rate is found), and that sum
is kept apart in `estimated`. With fewer than `MIN_PRICED` such turns there is
no rate, and the turn is counted in `unpriced`.

With a project, a row is placed by its `slot`: a chat by its session's project,
a run by `_place_run`, one rule for a run Kiro Crew still has on disk and one
this app's ledger remembers. What nothing places goes to `elsewhere`.

`slots` adds up the rows of the slots it is given, whatever their project: what one factory request cost.

A row holds no text of a chat. Nothing is written here; what a closed file adds
up to is kept in memory, and a file is read again only when it changed.
"""
from __future__ import annotations

import json
import stat
import threading
from collections.abc import Callable, Collection, Iterable
from dataclasses import dataclass, field, fields
from datetime import date, datetime, timedelta
from pathlib import Path
from statistics import median

import activity
import ledger
import paths

DAYS = (7, 30, 90)
DEFAULT_DAYS = 30
MIN_PRICED = 3
MAX_SHARD_BYTES = 64 * 1024 * 1024
MAX_AMOUNT = 1e12  # past it a number in a row is not an amount of anything
MAX_NAME = 128
# What a token of each kind costs next to one of input: the ratios of Anthropic's price list
# (platform.claude.com/docs/en/about-claude/pricing, read 2026-12-19). Input 1, output 5 and a cache write kept for an
# hour 2 hold for every model. A cache read is 0.025 of the input price for Fable 5.1 and 5.2, 0.05 for Opus 5.5 and
# Sonnet 5.5, and 0.1 for the rest. A row names its model loosely ("fable", "fable-5.1-1m", "opus", or nothing), so the
# cache-read weight is not looked up by name: `_rate` chooses it from the priced rows of the same model and use, and the
# price itself comes from those rows too.
WEIGHTS = {"input": 1.0, "output": 5.0, "cache_create": 2.0}
CACHE_READ_WEIGHTS = (0.025, 0.05, 0.1)
# The last part of the folder Kiro Crew makes for a subagent run; such a folder says nothing about a project.
RUN_FOLDER = "subagent_"


# One row with dollars and tokens: its dollars, its weight without cache reads, and its cache-read tokens.
Priced = tuple[float, float, float]


@dataclass
class Sum:
    """Added-up rows. A weight is tokens in units of one input token, cache reads left out (their weight is chosen later)."""

    turns: int = 0
    cost: float = 0.0
    credits: float = 0.0
    tokens: float = 0.0
    last: float | None = None
    priced: list[Priced] = field(default_factory=list)  # the rows that make the rate, kept one by one
    bare_turns: int = 0  # rows with no amount of either kind
    bare_weight: float = 0.0
    bare_cache_read: float = 0.0

    def add(self, other: Sum) -> None:
        for one in fields(self):
            mine, theirs = getattr(self, one.name), getattr(other, one.name)
            if one.name == "last":
                self.last = theirs if mine is None else mine if theirs is None else max(mine, theirs)
            elif one.name == "priced":
                mine.extend(theirs)
            else:
                setattr(self, one.name, mine + theirs)


@dataclass(frozen=True)
class Rate:
    """Dollars per unit of weight for one model and kind of use, with the cache-read weight that fit its rows."""

    per_weight: float
    cache_read: float

    def of(self, weight: float, cache_read: float) -> float:
        return (weight + self.cache_read * cache_read) * self.per_weight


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

    def add(self, row: Sum, rate: Rate | None) -> None:
        self.cost += row.cost
        self.credits += row.credits
        self.turns += row.turns
        self.tokens += row.tokens
        if (row.bare_weight > 0 or row.bare_cache_read > 0) and rate is not None:
            self.estimated += rate.of(row.bare_weight, row.bare_cache_read)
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
_cache: dict[str, tuple[tuple[int, int], dict[Key, Sum], int, bool]] = {}  # by path: which version, and what `_read` said
_rated: dict[date, tuple[list[dict[Key, Sum]], dict[tuple[str, str], Rate]]] = {}  # by the last day; see `_rates_to`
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


def slots(wanted: Collection[str], since: float, until: float, now: float) -> tuple[dict[str, Amount], set[date]]:
    """What the rows of exactly these slots add up to, by slot, over the days from `since` to `until`; and the doubtful days.

    For a caller that knows its runs (`factory/cost.py`). A slot with no row is left out, so the caller can tell
    "nothing found" from "cost nothing". A doubtful day is one whose file could not be read or has a broken line, or is
    over and ends in the middle of one: any slot may have a row there that is not in the sum. The days are the caller's, however long ago. The rate for a row with no
    amount comes from the `max(DAYS)` days that end on the last of those days, or today: for runs of today the same
    rate `build` uses, and for runs long over one that no longer moves.
    """
    first, last = datetime.fromtimestamp(since).date(), datetime.fromtimestamp(until).date()
    today = datetime.fromtimestamp(now).date()
    rated_to = min(last, today)
    rated_from = rated_to - timedelta(days=max(DAYS) - 1)
    unclosed: set[date] = set()
    shards, _recorded, problems = _shards(paths.usage_dir(), min(first, rated_from), last, unclosed)
    rates = _rates_to(rated_to, [rows for day, rows in shards.items() if rated_from <= day <= rated_to])
    found: dict[str, Amount] = {}
    for day, rows in shards.items():
        if day < first:
            continue
        for (slot, _agent, model, surface, _bare), row in rows.items():
            if slot in wanted:
                found.setdefault(slot, Amount()).add(row, rates.get((model, surface)))
    doubtful = {day for one in problems if (day := _day(Path(one["name"]))) is not None and day >= first}
    # Today's last line may be a row being written. Asked here and not where the file is read: today's answer is kept in memory.
    return found, doubtful | {day for day in unclosed if first <= day < today}


def _rates_to(day: date, shards: list[dict[Key, Sum]]) -> dict[tuple[str, str], Rate]:
    """`_rates` of the files up to `day`, worked out again only when one of them changed (`_shards` then gives a new object)."""
    kept = _rated.get(day)
    if kept is None or len(kept[0]) != len(shards) or any(old is not new for old, new in zip(kept[0], shards)):
        kept = _rated[day] = (shards, _rates(shards))
    return kept[1]


def _parts(parts: dict[str, Amount]) -> list[dict]:
    return [{"name": name, **part.as_dict()} for name, part in sorted(parts.items(), key=lambda pair: (pair[1].order(), pair[0]))]


def _rates(shards: Iterable[dict[Key, Sum]]) -> dict[tuple[str, str], Rate]:
    """The rate per model and kind of use, from every row read that has both dollars and tokens; none under MIN_PRICED rows."""
    priced: dict[tuple[str, str], list[Priced]] = {}
    for rows in shards:
        for (_slot, _agent, model, surface, _bare), row in rows.items():
            if row.priced:
                priced.setdefault((model, surface), []).extend(row.priced)
    rates = {}
    for key, rows in priced.items():
        rate = _rate(rows) if len(rows) >= MIN_PRICED else None
        if rate is not None:
            rates[key] = rate
    return rates


def _rate(rows: list[Priced]) -> Rate | None:
    """The rate the priced rows of one model and use agree on, and the cache-read weight they agree on best.

    For each weight a cache read may have, every row gives x = weight / dollars. The weight whose x spread least
    (the median of |x - median(x)|, next to median(x)) is the model's; on a tie the largest wins, which is the
    standard price and the only answer when no row read a cache. The rate is 1 / median(x) for that weight. Medians,
    not sums: a few odd rows (a turn billed under another model, a half-written amount) do not move the rate.
    """
    best: tuple[float, float, float] | None = None  # spread, cache-read weight, median(x)
    for cache_read in CACHE_READ_WEIGHTS:
        x = [(weight + cache_read * reads) / cost for cost, weight, reads in rows]
        middle = median(x)
        if middle <= 0:
            continue
        spread = median(abs(one - middle) for one in x) / middle
        if best is None or round(spread, 9) <= round(best[0], 9):  # the weights come in ascending order: a tie goes to the largest
            best = (spread, cache_read, middle)
    return None if best is None else Rate(1 / best[2], best[1])


def _placer(project: str, now: float, alive: Callable[[int], bool] | None) -> Callable[[str], bool | None]:
    """For a row's `slot`: True in this project, False in another one, None when nothing says where it ran."""
    records = activity.load(now, alive)
    inside = activity.filter_project(records, project)
    keys = {session.key for session in inside.sessions}
    placed = {session.key for session in records.sessions if session.project}
    runs = {run.id: _place_run(run.parent_key, run.cwd, keys, placed, project) for run in records.subagents}
    for run_id, run in ledger.load()["runs"].items():
        if run_id not in runs:
            runs[run_id] = _place_run(run["parent"], run["cwd"], keys, placed, project)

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


def _place_run(parent: str, cwd: str, keys: set[str], placed: set[str], project: str) -> bool | None:
    """Where a run belongs, by the one rule for a run on disk and one in the ledger.

    True when `activity.ran_in` says it ran in the project (its parent is one of the project's sessions, or its
    folder is the project's or one below). False when its parent's session has a project, which is then another one,
    or when its folder is neither empty nor one Kiro Crew made for a run (the last part starts with `subagent_`): a
    real folder elsewhere is another project's. Otherwise None: nothing says where it ran, and it is counted in
    `elsewhere`. On a real machine every run's folder is Kiro Crew's own, so the parent decides.
    """
    if activity.ran_in(parent, cwd, keys, project):
        return True
    if parent in placed:
        return False
    if cwd and not Path(cwd).name.startswith(RUN_FOLDER):
        return False
    return None


def _shards(directory: Path, first: date, last: date, unclosed: set[date] | None = None) -> tuple[dict[date, dict[Key, Sum]], bool, list[dict]]:
    """The files of those days, added up; whether there is any usage file; and what could not be read.

    `unclosed`, when given, gets the days whose last line has no end; that is no problem of a file still written to.
    """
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
                found_there = entry.stat()
                if not stat.S_ISREG(found_there.st_mode):  # opening a pipe would wait for its writer, and the factory with it
                    raise ValueError("not a file")
                stamp = (found_there.st_mtime_ns, found_there.st_size)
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
            if kept[3] and unclosed is not None:
                unclosed.add(day)
        listed = {str(entry) for entry in entries}
        for gone in [key for key in _cache if key not in listed]:
            del _cache[gone]
    return found, recorded, problems


def _day(entry: Path) -> date | None:
    """The day a usage file is named by, for a name that is exactly `YYYY-MM-DD.jsonl`; None for any other file.

    Kiro Crew writes no other name. A looser reading would take `2026-1-5.jsonl` for the day's file and let it
    stand in for `2026-01-05.jsonl` in `found`.
    """
    if entry.suffix != ".jsonl":
        return None
    try:
        day = date.fromisoformat(entry.stem)
    except ValueError:
        return None
    return day if day.isoformat() == entry.stem else None


def _read(path: Path) -> tuple[dict[Key, Sum], int, bool]:
    """One file's rows added up, how many lines were not a row, and whether the last line has no end."""
    with path.open("rb") as handle:
        raw = handle.read(MAX_SHARD_BYTES + 1)
    if len(raw) > MAX_SHARD_BYTES:
        raise ValueError("the file is larger than 64 MB")
    lines = raw.split(b"\n")
    unclosed = bool(lines.pop().strip())  # what follows the last line end: nothing, or a row Kiro Crew is writing at this moment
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
    return sums, broken, unclosed


def _row(row: dict) -> tuple[Key, Sum]:
    cost, credits = _amount(row.get("cost")), _amount(row.get("credits"))
    counts = {kind: _amount(row.get(kind)) for kind in WEIGHTS}
    reads = _amount(row.get("cache_read"))
    weight = sum(counts[kind] * WEIGHTS[kind] for kind in WEIGHTS)
    has_tokens = weight > 0 or reads > 0
    one = Sum(turns=1, cost=cost, credits=credits, tokens=sum(counts.values()) + reads, last=activity.parse_time(row.get("ts")))
    if cost > 0 and has_tokens:
        one.priced.append((cost, weight, reads))
    bare = cost == 0 and credits == 0
    if bare:
        one.bare_turns, one.bare_weight, one.bare_cache_read = 1, weight, reads
    return (_name(row.get("slot")), _name(row.get("agent")), _name(row.get("model")), _name(row.get("surface")), bare and has_tokens), one


def _amount(value) -> float:
    """A number of a row, or 0 for what is not one. Compared before it is converted: a row can hold a number no float holds."""
    if isinstance(value, (int, float)) and not isinstance(value, bool) and 0 <= value <= MAX_AMOUNT:
        return float(value)
    return 0.0


def _name(value) -> str:
    return value[:MAX_NAME] if isinstance(value, str) else ""
