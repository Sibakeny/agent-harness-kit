"""What one request, or one QA run, cost: the usage rows of its stage runs, found by the slot each run's `ref` names.

`cost_of` is the `CostOf` of `ports.py` (`docs/factory.md`, section 9). It adds
the rows of every run the request ever started: the plan, every unit, retries,
failures and timeouts alike. A slot is matched whole, so another run's rows are
never in it, and a run named twice is added once. `cost_of_runs` does the work
over any runs, so a QA run's five stages are added the same way.

`spend.slots` reads the rows, by the rules of the cost page: dollars and
credits stay apart, a row with tokens and no amount is worked out into
`estimated`, and one that has no rate is counted in `unpriced`. Unlike the cost
page, it reads the days the request ran on, not the last 90, so an amount once
shown does not fall because the request grew old.

Every run of the request is in exactly one of three groups:
    runs_pending    `starting` or `running`; what it has written so far is in the amount, which is then "so far"
    runs_counted    over, its rows were found, and every usage file of the days it ran on was read whole
    the rest        over, and its cost is not known: `unknown_of` counts them
The last group is a run that never started (no `ref`), one with no row (stopped
before its first answer, or its file is gone), and one that ran on a day whose
file cannot be read, has a broken line, or was cut off in its last one. Of the
last kind, the rows that were found are in the amount, which may then be too
low. One loss leaves no mark: a run over several days with one day's file
deleted looks like one that wrote nothing that day.
"""
from __future__ import annotations

from collections.abc import Sequence
from dataclasses import dataclass
from datetime import date
from typing import Any

import spend

from .model import Cost, StageRun

LIVE = ("starting", "running")
DAY = 86400.0  # a file is named by the machine's own day, which a change of its time zone moves: one more on each side


@dataclass(frozen=True)
class Unknown:
    """What a request's `cost + estimated` leaves out. All zero and False: the amount is whole."""

    runs: int  # over, and their cost is not known, or not all of it
    turns: int  # answers with no recorded amount and no way to estimate one
    credits_not_in_ceiling: bool  # something was billed in credits; a ceiling in dollars does not see it, whatever dollars there are beside it


def cost_of(request: Any, now: float) -> Cost:
    """What a request or a QA run (anything with `runs`, `machine.Tracked`) cost so far: `cost_of_runs` of its runs."""
    return cost_of_runs(request.runs, now)


def cost_of_runs(runs: Sequence[StageRun], now: float) -> Cost:
    live = sum(1 for run in runs if run.status in LIVE)
    started = [(run, *_span(run, now)) for run in runs if run.ref is not None]
    if not started:
        return Cost(0.0, 0.0, 0.0, 0, 0, 0, live)
    since = min(begin for _run, begin, _end in started) - DAY
    until = max(end for _run, _begin, end in started) + DAY
    found, doubtful = spend.slots({run.ref.slot for run, _begin, _end in started}, since, until, now)
    counted = 0
    for run, begin, end in started:
        first, last = date.fromtimestamp(begin), date.fromtimestamp(end)
        if run.status not in LIVE and run.ref.slot in found and not any(first <= day <= last for day in doubtful):
            counted += 1
    amounts = found.values()
    return Cost(
        cost=round(sum((one.cost for one in amounts), 0.0), 6),
        estimated=round(sum((one.estimated for one in amounts), 0.0), 6),
        credits=round(sum((one.credits for one in amounts), 0.0), 6),
        turns=sum(one.turns for one in amounts),
        unpriced=sum(one.unpriced for one in amounts),
        runs_counted=counted,
        runs_pending=live,
    )


def unknown_of(request: Any, cost: Cost) -> Unknown:
    """What is not known about the cost of this request, for the warning; `cost` is `cost_of` of the same request.

    The factory does not stop for it. It warns and goes on, and stops when the known amount (`cost + estimated`)
    reaches the ceiling: after the plan is approved nobody is called, and the limits on retries and time bound the rest.
    With `credits_not_in_ceiling` the warning says plainly that the ceiling is in dollars and does not hold the credits.
    """
    return Unknown(
        runs=len(request.runs) - cost.runs_counted - cost.runs_pending,
        turns=cost.unpriced,
        credits_not_in_ceiling=cost.credits > 0,
    )


def _span(run: StageRun, now: float) -> tuple[float, float]:
    """The first and last moment of a run, in that order even when the clock was set back in between."""
    end = now if run.status in LIVE or run.ended_at is None else run.ended_at
    return min(run.started_at, end), max(run.started_at, end)
