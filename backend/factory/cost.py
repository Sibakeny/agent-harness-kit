"""What one request cost: the usage rows of its stage runs, found by the slot each run's `ref` names.

`cost_of` is the `CostOf` of `ports.py` (`docs/factory.md`, section 9). It adds
the rows of every run the request ever started: the plan, every unit, retries,
failures and timeouts alike. A slot is matched whole, so another run's rows are
never in it, and a run named twice is added once.

`spend.slots` reads the rows, by the rules of the cost page: dollars and
credits stay apart, a row with tokens and no amount is worked out into
`estimated`, and one that has no rate is counted in `unpriced`. Unlike the cost
page, it reads the days the request ran on, not the last 90. An amount once
shown therefore does not fall because the request grew old. It falls only when
a usage file itself is gone or cannot be read, and then its runs leave
`runs_counted`.

Every run of the request is in exactly one of three groups:
    runs_pending    `starting` or `running`; what it has written so far is in the amount, which is then "so far"
    runs_counted    over, and its rows were found
    the rest        over, and no row was found: `len(request.runs) - runs_counted - runs_pending`
The last group is a run that never started (no `ref`), one stopped before its
first answer, or one whose usage file is gone. Its cost is not known, and a
reader that shows the amount says how many there are.
"""
from __future__ import annotations

import spend

from .model import Cost, Request

LIVE = ("starting", "running")
DAY = 86400.0  # a file is named by the machine's own day, which a change of its time zone moves: one more on each side


def cost_of(request: Request, now: float) -> Cost:
    live = sum(1 for run in request.runs if run.status in LIVE)
    started = [run for run in request.runs if run.ref is not None]
    if not started:
        return Cost(0.0, 0.0, 0.0, 0, 0, 0, live)
    since = min(run.started_at for run in started) - DAY
    until = max(now if run.status in LIVE or run.ended_at is None else run.ended_at for run in started) + DAY
    found = spend.slots({run.ref.slot for run in started}, since, until, now)
    amounts = found.values()
    return Cost(
        cost=round(sum((one.cost for one in amounts), 0.0), 6),
        estimated=round(sum((one.estimated for one in amounts), 0.0), 6),
        credits=round(sum((one.credits for one in amounts), 0.0), 6),
        turns=sum(one.turns for one in amounts),
        unpriced=sum(one.unpriced for one in amounts),
        runs_counted=sum(1 for run in started if run.status not in LIVE and run.ref.slot in found),
        runs_pending=live,
    )
