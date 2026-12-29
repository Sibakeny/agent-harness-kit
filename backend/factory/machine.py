"""The state machine: the transition tables as data and the one pure function that applies an event.

`apply(request, event, settings)` returns a new `Request` and changes nothing it
was given. A pair of state and event with no row, a row whose guard does not
hold, an event from the wrong kind of actor, or a head that is not the pull
request's current head is `IllegalTransition`: the resident process records
such an event as ignored and moves nothing.

Two tables: `REQUEST_TRANSITIONS` for the request's own states and
`UNIT_TRANSITIONS` for a unit's, read only while the request is `building`.
`UNIT_CONSEQUENCES` says what a unit's new state does to the request: `failed`
puts the request in `needs_attention`; `merged` ends the request when it was
the last unit. The limits that turn a failure into `needs_attention` come from
`Settings`, so the same table serves every team.

A third table, `QA_TRANSITIONS`, is a QA run's (`model.QaRun`); `apply_qa`
applies one event to it by the same rules. The helpers that read only what a
request and a QA run have in common (`Tracked`) take either.

Who may cause a transition is part of each row (`who`): a person, the factory's
own code, one named role, GitHub, or the clock. An `approved` event from a
role, or a `review_ready` from a person, is refused: a role's answer can never
stand in for the person's approval, and the other way round.
"""
from __future__ import annotations

import dataclasses
from collections.abc import Callable
from dataclasses import dataclass
from typing import Any, Protocol

from .model import (
    ATTENTION_ACTIONS,
    QA_STAGES,
    QA_STATES,
    REQUEST_STATES,
    SEQUENTIAL_STATES,
    STAGES,
    STAGES_OF_STATE,
    TERMINAL_QA_STATES,
    TERMINAL_REQUEST_STATES,
    TERMINAL_UNIT_STATES,
    UNIT_STATES,
    Approval,
    Attention,
    Event,
    FrozenInput,
    Malformed,
    PullRequest,
    QaRun,
    QaVerdict,
    Request,
    Settings,
    StageRun,
    Unit,
    UnitSpec,
    _SHA,
    approval_at_or_after,
    check_plan_order,
    from_json,
)


class Tracked(Protocol):
    """What a `Request` and a `QaRun` have in common, and all that `stages_of`, `stages_due`, `run_started`, `uncounted_ends`,
    `blocked_starts` and the guards read. Neither is told from the other by its type: a request is the one in `building`, the
    only state with units."""

    @property
    def id(self) -> str: ...

    @property
    def state(self) -> str: ...

    @property
    def state_since(self) -> float: ...

    @property
    def updated_at(self) -> float: ...

    @property
    def runs(self) -> tuple[StageRun, ...]: ...

    @property
    def events(self) -> tuple[Event, ...]: ...

    @property
    def stage_failures(self) -> int: ...

    @property
    def resume_to(self) -> str | None: ...

    @property
    def attention(self) -> Attention | None: ...

SAME = "="  # the state does not change
RESUME = "<"  # back to the state recorded in `resume_to`
# How often the default branch may move on under one unit before a person looks: other pull requests that go in while this one is
# checked and reviewed. Each time costs the checks again, and when the factory could not take it in by itself, a run that does and
# a review. shortcut: a number of the code; it becomes a setting when a team's default branch moves faster than that.
MAX_BRANCH_BEHIND = 5
# The two ways the default branch's moving on is taken in; one limit counts both.
_BEHIND = ("branch_behind", "caught_up")
# How many runs of one stage may end through no fault of their role (`uncounted`) before a person looks. More than the failures a
# team allows by default, for nobody did anything wrong; but each may have cost what a run costs, and what is in the way may stay there.
MAX_UNCOUNTED = 5
WHO_PERSON, WHO_FACTORY, WHO_GITHUB, WHO_CLOCK = "person", "factory", "github", "clock"


class IllegalTransition(Exception):
    """The event does not move this request from where it is."""


@dataclass(frozen=True)
class Transition:
    """One row: in `state`, `event` from `who` takes the request or unit to `to` when `guard` holds.

    `reason` names the attention a `needs_attention` or `failed` row records; `resume` the state a person's
    `resume` goes back to (None: the state the row was in).
    """

    state: str
    event: str
    to: str
    who: str
    guard: str = "always"
    reason: str | None = None
    resume: str | None = None


def _role(name: str) -> str:
    return f"role:{name}"


_REQUEST_STAGE_STATES = ("intake", "planning", "plan_check")
_UNIT_STAGE_STATES = ("designing", "implementing", "fixing", "verifying", "preparing_pr", "reviewing")
# A stage run that ended without a result: the factory saw it fail, or the clock ran out on it.
_RUN_ENDINGS = (("run_failed", WHO_FACTORY), ("run_timed_out", WHO_CLOCK))
# The results of the request-level stages, each read from what every stage of the state wrote.
_STAGE_RESULTS = ("intake_done", "plan_done", "plan_empty", "plan_check_ready", "plan_check_not_ready")

REQUEST_TRANSITIONS: tuple[Transition, ...] = (
    Transition("received", "intake_started", "intake", WHO_FACTORY),
    Transition("intake", "intake_done", "planning", _role("ahk-product")),
    Transition("planning", "plan_done", "plan_check", _role("ahk-delivery")),
    # The plan lists no unit: nothing for the factory to build. A person reads it and cancels, or has it planned again.
    Transition("planning", "plan_empty", "needs_attention", WHO_FACTORY, "always", "plan_has_no_units", "planning"),
    # The factory emits the plan verdict after reading both reviewers' files: READY needs both.
    Transition("plan_check", "plan_check_ready", "awaiting_approval", WHO_FACTORY),
    Transition("plan_check", "plan_check_not_ready", "planning", WHO_FACTORY, "under_not_ready_limit"),
    Transition("plan_check", "plan_check_not_ready", "needs_attention", WHO_FACTORY, "at_not_ready_limit", "plan_not_ready_twice", "planning"),
    Transition("awaiting_approval", "approved", "building", WHO_PERSON),
    # The issue text changed before approval: the plan is stale, so intake starts over on a fresh snapshot.
    *(Transition(state, "input_changed", "intake", WHO_GITHUB) for state in (*_REQUEST_STAGE_STATES, "awaiting_approval")),
    Transition("received", "input_changed", SAME, WHO_GITHUB),
    # After approval the text is frozen: a change is flagged on the request and never followed.
    *(Transition(state, "input_changed", SAME, WHO_GITHUB) for state in ("building", "done", "needs_attention", "cancelled")),
    *(Transition(state, "cost_ceiling_reached", "needs_attention", WHO_FACTORY, "always", "cost_ceiling") for state in (*_REQUEST_STAGE_STATES, "awaiting_approval", "building")),
    *(Transition(state, "cancelled", "cancelled", WHO_PERSON) for state in REQUEST_STATES if state not in TERMINAL_REQUEST_STATES),
    Transition("needs_attention", "resumed", RESUME, WHO_PERSON),
    # The factory itself goes on when the cost ceiling that stopped a request was raised above what is spent.
    Transition("needs_attention", "resumed", RESUME, WHO_FACTORY, "stopped_for_cost"),
    # A request-level stage run that ended without a result.
    *(Transition(state, event, SAME, who, "under_stage_retries") for state in _REQUEST_STAGE_STATES for event, who in _RUN_ENDINGS),
    *(Transition(state, event, "needs_attention", who, "at_stage_retries", "run_failed_repeatedly") for state in _REQUEST_STAGE_STATES for event, who in _RUN_ENDINGS),
    # A start nobody allowed, or that Kiro Crew refused: asked for again, `start_retries` times per stage, then a person looks.
    *(Transition(state, "run_blocked_on_approval", SAME, WHO_FACTORY, "under_start_retries") for state in _REQUEST_STAGE_STATES),
    *(Transition(state, "run_blocked_on_approval", "needs_attention", WHO_FACTORY, "at_start_retries", "awaiting_tool_approval") for state in _REQUEST_STAGE_STATES),
    *(Transition(state, "unattended_not_possible", "needs_attention", WHO_FACTORY, "always", "unattended_not_possible") for state in _REQUEST_STAGE_STATES),
    # The same name is refused every time, so this is not tried again.
    *(Transition(state, "model_unavailable", "needs_attention", WHO_FACTORY, "always", "model_unavailable") for state in _REQUEST_STAGE_STATES),
)

UNIT_TRANSITIONS: tuple[Transition, ...] = (
    Transition("queued", "unit_started", "designing", WHO_FACTORY, "has_ui"),
    Transition("queued", "unit_started", "implementing", WHO_FACTORY, "no_ui"),
    Transition("designing", "design_done", "implementing", _role("ahk-design")),
    Transition("implementing", "implement_done", "verifying", _role("ahk-developer")),
    Transition("fixing", "fix_done", "verifying", _role("ahk-developer")),
    # The factory emits the verdict after reading both files: ahk-quality passed and ahk-devsecops wrote APPROVE.
    Transition("verifying", "verify_passed", "preparing_pr", WHO_FACTORY),
    Transition("verifying", "verify_failed", "fixing", WHO_FACTORY, "under_verify_failed_limit"),
    Transition("verifying", "verify_failed", "failed", WHO_FACTORY, "at_verify_failed_limit", "verify_failed_repeatedly", "fixing"),
    # ahk-pipeline-deploy pushed the branch and wrote the text; the factory opened or updated the pull request.
    Transition("preparing_pr", "pr_ready", "awaiting_ci", WHO_FACTORY),
    Transition("awaiting_ci", "ci_green", "reviewing", WHO_GITHUB, "head_is_current"),
    Transition("awaiting_ci", "ci_red", "fixing", WHO_GITHUB, "under_ci_red_limit"),
    Transition("awaiting_ci", "ci_red", "failed", WHO_GITHUB, "at_ci_red_limit", "ci_red_repeatedly", "fixing"),
    Transition("reviewing", "review_ready", "merging", _role("ahk-architecture-reviewer"), "head_is_current"),
    Transition("reviewing", "review_not_ready", "fixing", _role("ahk-architecture-reviewer"), "under_not_ready_limit"),
    Transition("reviewing", "review_not_ready", "failed", _role("ahk-architecture-reviewer"), "at_not_ready_limit", "review_not_ready_twice", "fixing"),
    Transition("merging", "merged", "merged", WHO_GITHUB),
    Transition("merging", "merge_failed", "preparing_pr", WHO_FACTORY, "under_merge_failed_limit"),
    Transition("merging", "merge_failed", "failed", WHO_FACTORY, "at_merge_failed_limit", "merge_failed_repeatedly", "preparing_pr"),
    # Nobody saw the head together with what the default branch got since. When the factory could merge it in and push, the checks
    # come again, and the review only when the change is not the one that was reviewed; else a role takes it in, and both come again.
    Transition("merging", "caught_up", "awaiting_ci", WHO_FACTORY, "under_behind_limit"),
    Transition("merging", "caught_up", "failed", WHO_FACTORY, "at_behind_limit", "branch_behind_repeatedly", "preparing_pr"),
    Transition("merging", "branch_behind", "preparing_pr", WHO_GITHUB, "under_behind_limit"),
    Transition("merging", "branch_behind", "failed", WHO_GITHUB, "at_behind_limit", "branch_behind_repeatedly", "preparing_pr"),
    Transition("reviewing", "review_holds", "merging", WHO_FACTORY, "head_is_current"),
    # A closed pull request is a person's no. Only a person's `resume` goes on with the unit, and then with a new pull request.
    *(Transition(state, "pr_closed_by_person", "failed", WHO_GITHUB, "always", "pr_closed_by_person") for state in ("fixing", "verifying", "preparing_pr")),
    *(Transition(state, "pr_closed_by_person", "failed", WHO_GITHUB, "always", "pr_closed_by_person", "preparing_pr") for state in ("awaiting_ci", "reviewing", "merging")),
    *(Transition(state, event, SAME, who, "under_stage_retries") for state in _UNIT_STAGE_STATES for event, who in _RUN_ENDINGS),
    *(Transition(state, event, "failed", who, "at_stage_retries", "run_failed_repeatedly") for state in _UNIT_STAGE_STATES for event, who in _RUN_ENDINGS),
    *(Transition(state, "run_blocked_on_approval", SAME, WHO_FACTORY, "under_start_retries") for state in _UNIT_STAGE_STATES),
    *(Transition(state, "run_blocked_on_approval", "failed", WHO_FACTORY, "at_start_retries", "awaiting_tool_approval") for state in _UNIT_STAGE_STATES),
    *(Transition(state, "unattended_not_possible", "failed", WHO_FACTORY, "always", "unattended_not_possible") for state in _UNIT_STAGE_STATES),
    *(Transition(state, "model_unavailable", "failed", WHO_FACTORY, "always", "model_unavailable") for state in _UNIT_STAGE_STATES),
)

# What a unit's new state does to its request.
UNIT_CONSEQUENCES: dict[str, str] = {
    "failed": "needs_attention",  # with the unit's reason
    "merged": "done_when_last",  # `done` when every unit is merged, else the request stays `building`
}

# A QA run's states that run a role: the two phases of the board.
_QA_STAGE_STATES = ("checking", "judging")
_QA_OPEN_STATES = tuple(state for state in QA_STATES if state not in TERMINAL_QA_STATES)
# The events that end a phase, and the stages whose verdicts each carries.
_QA_PHASE_DONE = {"checking_done": "checking", "judging_done": "judging"}

QA_TRANSITIONS: tuple[Transition, ...] = (
    Transition("received", "qa_started", "checking", WHO_FACTORY),
    # The factory emits each one after reading every report of the phase: all of them met their form.
    Transition("checking", "checking_done", "judging", WHO_FACTORY),
    Transition("judging", "judging_done", "reported", WHO_FACTORY),
    *(Transition(state, "cost_ceiling_reached", "needs_attention", WHO_FACTORY, "always", "cost_ceiling") for state in _QA_STAGE_STATES),
    # A person's cancel from the page, and GitHub's: the pull request was closed without a merge. A merged one goes on to its report.
    *(Transition(state, "qa_cancelled", "cancelled", WHO_PERSON) for state in _QA_OPEN_STATES),
    *(Transition(state, "qa_cancelled", "cancelled", WHO_GITHUB, "pr_closed_unmerged") for state in _QA_OPEN_STATES),
    Transition("needs_attention", "resumed", RESUME, WHO_PERSON),
    Transition("needs_attention", "resumed", RESUME, WHO_FACTORY, "stopped_for_cost"),
    *(Transition(state, event, SAME, who, "under_stage_retries") for state in _QA_STAGE_STATES for event, who in _RUN_ENDINGS),
    *(Transition(state, event, "needs_attention", who, "at_stage_retries", "run_failed_repeatedly") for state in _QA_STAGE_STATES for event, who in _RUN_ENDINGS),
    *(Transition(state, "run_blocked_on_approval", SAME, WHO_FACTORY, "under_start_retries") for state in _QA_STAGE_STATES),
    *(Transition(state, "run_blocked_on_approval", "needs_attention", WHO_FACTORY, "at_start_retries", "awaiting_tool_approval") for state in _QA_STAGE_STATES),
    *(Transition(state, "unattended_not_possible", "needs_attention", WHO_FACTORY, "always", "unattended_not_possible") for state in _QA_STAGE_STATES),
    *(Transition(state, "model_unavailable", "needs_attention", WHO_FACTORY, "always", "model_unavailable") for state in _QA_STAGE_STATES),
)

Guard = Callable[[Tracked, Unit | None, Event, Settings], bool]


def uncounted(event: Event) -> bool:
    """Whether a run ended without a result and through no fault of its role: it was lost while no factory ran, or Kiro Crew did not
    start it. The resident process says so of what it saw for itself, and of nothing a role wrote or answered."""
    return event.data.get("counted") is False


def uncounted_ends(request: Tracked, unit_id: str | None, run_id: str) -> list[float]:
    """When runs of this run's stage ended so, since the request (or its unit) entered its state and a person last pressed `resume`. Read
    from the record. Each stage has its own count: a stop of the factory takes every run that worked, and that is one time for each."""
    since = request.state_since if unit_id is None else request.unit(unit_id).state_since
    stage = run_id.rpartition(":")[0]
    return [one.at for one in _since_resumed(request) if uncounted(one) and one.at >= since and one.data.get("run", "").rpartition(":")[0] == stage]


def blocked_starts(request: Tracked, unit_id: str | None, run_id: str) -> list[float]:
    """When starts of this run's stage were not allowed or were refused (`run_blocked_on_approval`), since the request (or its unit)
    entered its state and a person last pressed `resume`. Each stage of each unit has its own count, like `uncounted_ends`: the run's
    id names the unit."""
    since = request.state_since if unit_id is None else request.unit(unit_id).state_since
    stage = run_id.rpartition(":")[0]
    return [one.at for one in _since_resumed(request) if one.kind == "run_blocked_on_approval" and one.at >= since and one.data.get("run", "").rpartition(":")[0] == stage]


def _since_resumed(request: Tracked) -> tuple[Event, ...]:
    return request.events[max((at for at, one in enumerate(request.events) if one.kind == "resumed"), default=0):]


def _counter(request: Tracked, unit: Unit | None, event: Event) -> int:
    """The count the event's limit is measured against, before this event is added."""
    if event.kind == "plan_check_not_ready":
        return request.plan_not_ready_count  # a request's alone
    if event.kind in _BEHIND:  # read from the record: how often it was so since a person last pressed `resume`, whoever took it in
        return sum(one.kind in _BEHIND and one.unit_id == event.unit_id for one in _since_resumed(request))
    if uncounted(event):
        return len(uncounted_ends(request, event.unit_id, event.data["run"]))
    if event.kind == "run_blocked_on_approval":
        return len(blocked_starts(request, event.unit_id, event.data.get("run", "")))
    if unit is None:
        return request.stage_failures
    return {
        "review_not_ready": unit.not_ready_count,
        "ci_red": unit.ci_red_count,
        "verify_failed": unit.verify_failed_count,
        "merge_failed": unit.merge_failed_count,
    }.get(event.kind, unit.stage_failures)


def _limit(event: Event, settings: Settings) -> int:
    if uncounted(event):
        return MAX_UNCOUNTED
    return {
        "plan_check_not_ready": settings.max_not_ready,
        "review_not_ready": settings.max_not_ready,
        "ci_red": settings.max_ci_red,
        "verify_failed": settings.max_verify_failed,
        "merge_failed": settings.max_merge_failed,
        "branch_behind": MAX_BRANCH_BEHIND,
        "caught_up": MAX_BRANCH_BEHIND,
        "run_blocked_on_approval": settings.start_retries,
    }.get(event.kind, settings.stage_retries)


def _under(request: Tracked, unit: Unit | None, event: Event, settings: Settings) -> bool:
    """Whether, this event counted, the limit is not yet reached. `stage_retries` and `start_retries` are retries, so 0 means none."""
    count = _counter(request, unit, event) + 1
    limit = _limit(event, settings)
    if event.kind in ("run_failed", "run_timed_out", "run_blocked_on_approval"):
        return count <= limit
    return count < limit


def _stopped_for_cost(request: Tracked, unit: Unit | None, event: Event, settings: Settings) -> bool:
    """Whether the request stands still for its cost: the one stop the factory ends by itself, once the ceiling is raised."""
    return request.attention is not None and request.attention.reason == "cost_ceiling"


def _head_is_current(request: Tracked, unit: Unit | None, event: Event, settings: Settings) -> bool:
    return unit is not None and unit.pr is not None and event.data.get("head") == unit.pr.head


def _pr_closed_unmerged(run: Tracked, unit: Unit | None, event: Event, settings: Settings) -> bool:
    """GitHub's cancel of a QA run: its target is a pull request, and the event says it was closed and not merged."""
    source = getattr(run, "source", None)
    return getattr(source, "pr_number", None) is not None and event.data.get("merged") is False


GUARDS: dict[str, Guard] = {
    "always": lambda request, unit, event, settings: True,
    "has_ui": lambda request, unit, event, settings: unit is not None and unit.spec.kind == "ui",
    "no_ui": lambda request, unit, event, settings: unit is not None and unit.spec.kind != "ui",
    "under_not_ready_limit": _under,
    "at_not_ready_limit": lambda *given: not _under(*given),
    "under_ci_red_limit": _under,
    "at_ci_red_limit": lambda *given: not _under(*given),
    "under_verify_failed_limit": _under,
    "at_verify_failed_limit": lambda *given: not _under(*given),
    "under_merge_failed_limit": _under,
    "at_merge_failed_limit": lambda *given: not _under(*given),
    "under_behind_limit": _under,
    "at_behind_limit": lambda *given: not _under(*given),
    "under_stage_retries": _under,
    "at_stage_retries": lambda *given: not _under(*given),
    "under_start_retries": _under,
    "at_start_retries": lambda *given: not _under(*given),
    "stopped_for_cost": _stopped_for_cost,
    "head_is_current": _head_is_current,
    "pr_closed_unmerged": _pr_closed_unmerged,
}


def is_terminal(request: Tracked) -> bool:
    """Whether nothing moves it any more: `done` or `cancelled` for a request, `reported` or `cancelled` for a QA run."""
    return request.state in TERMINAL_REQUEST_STATES or request.state in TERMINAL_QA_STATES


def stages_of(request: Tracked) -> tuple[tuple[str, str | None], ...]:
    """The (stage, unit id) pairs the request's state runs, for the page (`Current.stages`).

    A request-level state names its stages; `building` names the stages of every unit in flight, unit by unit in id
    order. States code or a person moves (received, awaiting_approval, awaiting_ci, merging, the terminal ones) name none.
    A QA run's state (`checking`, `judging`) names the stages of its phase, with no unit.
    """
    if request.state == "building":
        return tuple((stage, unit.spec.id) for unit in units_in_flight(request) for stage in STAGES_OF_STATE.get(unit.state, ()))
    return tuple((stage, None) for stage in STAGES_OF_STATE.get(request.state, ()) if not STAGES[stage]["unit"])


def stages_due(request: Tracked) -> tuple[tuple[str, str | None], ...]:
    """The (stage, unit id) pairs the resident process has to start now, read from `request.runs`.

    A stage of the current state is due until a run of it that started since the state was entered (`state_since`)
    is `finished`; a stage with a run that is `starting` or `running` is never started again, whenever it started.
    In a state of `SEQUENTIAL_STATES` (planning: `split` reads what `design_plan` wrote) the stages come one at a
    time, in `STAGES_OF_STATE` order, and nothing is due while one of them runs. The other states with two stages
    (plan_check, verifying) run them side by side. A failed or timed-out run does not count, so the stage is due
    again, which is the retry the `run_failed` rows allow. While `building`, each unit in flight is read on its own,
    with its own `state_since`, and the pairs come unit by unit in id order: the earlier unit's starts come first.
    """
    if request.state == "building":
        return tuple(pair for unit in units_in_flight(request) for pair in _due(request, unit.state, unit.spec.id, unit.state_since))
    return tuple(_due(request, request.state, None, request.state_since))


def _due(request: Tracked, state: str, unit_id: str | None, since: float) -> list[tuple[str, str | None]]:
    """The stages of one state, of the request or of one unit, that are due now."""
    sequential, due = state in SEQUENTIAL_STATES, []
    for stage in (stage for stage, of_unit in stages_of(request) if of_unit == unit_id):
        runs = [run for run in request.runs if run.stage == stage and run.unit_id == unit_id]
        if any(run.status in ("starting", "running") for run in runs):
            if sequential:
                return []
            continue
        if any(run.status == "finished" and run.started_at >= since for run in runs):
            continue
        due.append((stage, unit_id))
        if sequential:
            break
    return due


def run_started(request: Tracked, run_id: str, at: float) -> Any:
    """The request with a `starting` run now `running`. Its clock starts at `at`, when it really started.

    A run launched before the request (or its unit) entered the state keeps the `started_at` it has. It was launched
    for an older text or visit and only waited for its start approval; with a new `started_at` its answer would count.
    """
    run = next((one for one in request.runs if one.id == run_id), None)
    if run is None or run.status != "starting":
        raise IllegalTransition(f"{run_id} is not a run that is starting")
    since = request.state_since if run.unit_id is None else request.unit(run.unit_id).state_since
    running = dataclasses.replace(run, status="running", started_at=run.started_at if run.started_at < since else at)
    return dataclasses.replace(request, runs=tuple(running if one is run else one for one in request.runs))


def units_in_flight(request: Request) -> tuple[Unit, ...]:
    """The units that are started and not yet at an end, in id order: every unit whose state is neither `queued` nor a terminal one
    (`merged`, `failed`). That is what `Settings.max_parallel_units` counts. A unit that waits for GitHub (`awaiting_ci`, `merging`)
    or for a person (a run that waits for its start approval, a stage that is due while nothing may start) is in flight as much as
    one whose role is at work: its place is taken until it is merged, so nothing slips past the cap while it stands still."""
    return tuple(sorted((unit for unit in request.units if unit.state != "queued" and unit.state not in TERMINAL_UNIT_STATES), key=_by_id))


def unit_in_flight(request: Request) -> Unit | None:
    """The first unit in flight, in id order, or None: `Current.unit_id`, for pages from before there could be several."""
    flying = units_in_flight(request)
    return flying[0] if flying else None


def next_units(request: Request, settings: Settings) -> tuple[Unit, ...]:
    """The units to start now, in id order: the queued ones whose every dependency is merged, as many as `max_parallel_units`
    leaves room for beside the units in flight.

    Empty when the request is not `building`, when nothing is queued, or when as many units are in flight as the setting allows.
    A unit never starts before every unit it depends on is merged, so with `max_parallel_units` 1 the units run one at a time in
    id order, as they always did. Because `plan_done` refuses a plan whose units depend on later ones (`check_plan_order`), every
    dependency of a queued unit is an earlier unit that is merged, in flight or queued behind its own: a plan can never leave the
    request waiting on itself.
    """
    if request.state != "building":
        return ()
    room = settings.max_parallel_units - len(units_in_flight(request))
    if room <= 0:
        return ()
    merged = {unit.spec.id for unit in request.units if unit.state == "merged"}
    ready = [unit for unit in sorted(request.units, key=_by_id) if unit.state == "queued" and set(unit.spec.depends_on) <= merged]
    return tuple(ready[:room])


def _by_id(unit: Unit) -> int:
    return int(unit.spec.id[1:])


def apply(request: Request, event: Event, settings: Settings) -> Request:
    """The request after `event`, or IllegalTransition. Pure: the given request is not changed."""
    unit = None
    if event.unit_id is not None:
        try:
            unit = request.unit(event.unit_id)
        except Malformed as error:
            raise IllegalTransition(str(error)) from None
    if unit is not None:
        if request.state != "building":
            raise IllegalTransition(f"unit event {event.kind} while the request is {request.state}")
        row = _row(UNIT_TRANSITIONS, unit.state, request, unit, event, settings)
        return _apply_unit(request, unit, row, event)
    row = _row(REQUEST_TRANSITIONS, request.state, request, None, event, settings)
    return _apply_request(request, row, event)


def _row(table: tuple[Transition, ...], state: str, request: Tracked, unit: Unit | None, event: Event, settings: Settings) -> Transition:
    candidates = [row for row in table if row.state == state and row.event == event.kind]
    if not candidates:
        raise IllegalTransition(f"no transition from {state} on {event.kind}")
    for row in candidates:
        if not _same_actor(row.who, event.who):
            continue
        if GUARDS[row.guard](request, unit, event, settings):
            return row
    if not any(_same_actor(row.who, event.who) for row in candidates):
        raise IllegalTransition(f"{event.kind} in {state} is not caused by {event.who}")
    raise IllegalTransition(f"{event.kind} in {state}: no guard holds")


def _same_actor(expected: str, actual: str) -> bool:
    """`role:ahk-x` needs that role; `person` accepts any `person:<login>`; the others match by kind."""
    if expected.startswith("role:"):
        return actual == expected
    return actual.split(":", 1)[0] == expected


def _apply_request(request: Request, row: Transition, event: Event) -> Request:
    changes: dict = {"updated_at": event.at, "events": (*request.events, event)}
    to = row.to
    if to == RESUME:
        if request.resume_to is None:
            raise IllegalTransition("nothing to resume to")
        to = request.resume_to
        changes.update(attention=None, resume_to=None, plan_not_ready_count=0, stage_failures=0)
        if request.attention is not None and request.attention.unit_id is not None:
            changes["units"] = tuple(_resumed(unit) if unit.spec.id == request.attention.unit_id else unit for unit in request.units)
        if request.attention is not None and request.attention.reason == "plan_has_no_units":
            # An empty plan is planned again, from the design on: the clock of `planning` starts now, so the runs that made
            # the empty plan do not count as this visit's. (The run that wrote it ended the moment the request stopped.)
            changes["state_since"] = event.at
    elif to == SAME:
        to = request.state
        if event.kind in ("run_failed", "run_timed_out") and not uncounted(event):
            changes["stage_failures"] = request.stage_failures + 1
    if event.kind == "input_changed":
        if request.approval is not None:
            changes["edited_after_approval"] = True
        elif request.state != "cancelled":
            # A fresh start on the new text, also when the state stays the same (a change during intake): the clock
            # starts now, so no run made from the old text counts, and neither do its failures.
            changes.update(input=None, plan_units=(), plan_hash=None, plan_not_ready_count=0, stage_failures=0, state_since=event.at)
            if request.state == "needs_attention":  # stopped before the approval: `resume` starts over from intake
                changes["resume_to"] = "intake"
                if request.attention is not None:
                    changes["attention"] = dataclasses.replace(request.attention, resume_to="intake")
    if event.kind in _STAGE_RESULTS:
        for stage, unit_id in stages_of(request):
            started = [run.started_at for run in request.runs if run.stage == stage and run.unit_id == unit_id]
            if started and max(started) < request.state_since:
                # The text changed while the run worked: its answer is about the old text.
                raise IllegalTransition(f"{event.kind} from a run of {stage} that started before the request entered {request.state}")
    if event.kind == "plan_done":
        try:
            changes["plan_units"] = tuple(from_json(UnitSpec, spec, "plan_done.units[]") for spec in event.data.get("units", []))
            changes["plan_hash"] = event.data["plan_hash"]
            check_plan_order(changes["plan_units"])
        except (KeyError, Malformed) as error:
            # The resident process records a refused plan as a run that did not meet its form: `run_failed`.
            raise IllegalTransition(f"plan_done carries no usable plan: {error}") from None
        if not changes["plan_units"]:
            raise IllegalTransition("plan_done with no unit")
    if event.kind == "plan_check_not_ready":
        changes["plan_not_ready_count"] = request.plan_not_ready_count + 1
    if event.kind == "approved":
        if not request.plan_units:
            raise IllegalTransition("approved without a plan")
        try:
            approval = from_json(Approval, event.data["approval"], "approved.approval")
            frozen = from_json(FrozenInput, event.data["frozen"], "approved.frozen")
        except (KeyError, Malformed) as error:
            raise IllegalTransition(f"approved carries no approval: {error}") from None
        if approval.input_hash != frozen.hash or approval.plan_hash != request.plan_hash:
            raise IllegalTransition("the approval is of another text or another plan than this request holds")
        if request.input is None or approval.input_hash != request.input.hash:
            raise IllegalTransition("the approval is of another text than the one the plan was made from")
        if not approval_at_or_after(approval.at, request.state_since):
            # A label set before this plan came up for approval approved an earlier plan, or nothing: it does not count.
            raise IllegalTransition("the approval is older than the plan it would approve")
        changes.update(
            approval=approval,
            frozen=frozen,
            units=tuple(
                Unit(spec, "queued", f"factory/{request.id}-{spec.id}-{spec.slug}", None, 0, 0, 0, 0, 0, None, event.at, None, None)
                for spec in request.plan_units
            ),
        )
    if to == "cancelled":
        # Nothing to resume to any more. The units stay as they were last seen: the one that stopped is still `failed`.
        changes.update(attention=None, resume_to=None, units=tuple(dataclasses.replace(unit, resume_to=None) for unit in request.units))
    if to == "needs_attention" and request.state != "needs_attention":  # a text changed while stopped is not a new stop
        changes["attention"] = Attention(row.reason or "run_failed_repeatedly", _detail(event), event.at, None, row.resume or request.state, ATTENTION_ACTIONS)
        changes["resume_to"] = row.resume or request.state
    if to != request.state:
        changes.setdefault("stage_failures", 0)
        if to == "needs_attention":
            # A stop is not a visit of a new state: a request that comes back to the same state keeps its clock, so the
            # stages that had finished before the stop are not run again (`Attention.since` says when it stopped). A stop
            # that resumes elsewhere (plan_not_ready_twice: plan_check -> planning) starts that state's clock now. An
            # empty plan (plan_has_no_units) is the one stop whose `resume` restarts the clock of the same state, above.
            if (row.resume or request.state) != request.state:
                changes["state_since"] = event.at
        elif row.to != RESUME:
            changes["state_since"] = event.at
    return dataclasses.replace(request, state=to, **changes)


def _apply_unit(request: Request, unit: Unit, row: Transition, event: Event) -> Request:
    changes: dict = {}
    to = row.to
    if to == SAME:
        to = unit.state
        # A start that was not allowed is no fault of the role either: `blocked_starts` counts it, against `start_retries`.
        changes["stage_failures"] = unit.stage_failures + (0 if uncounted(event) or event.kind == "run_blocked_on_approval" else 1)
    else:
        changes["stage_failures"] = 0
    counters = {"ci_red": "ci_red_count", "review_not_ready": "not_ready_count", "verify_failed": "verify_failed_count", "merge_failed": "merge_failed_count"}
    if event.kind in counters:
        changes[counters[event.kind]] = getattr(unit, counters[event.kind]) + 1
    if event.kind == "unit_started":
        changes["started_at"] = event.at
    if event.kind == "pr_ready":
        try:
            changes["pr"] = PullRequest(event.data["number"], event.data["url"], event.data["head"], bool(event.data.get("draft", True)), None)
        except (KeyError, Malformed) as error:
            raise IllegalTransition(f"pr_ready carries no pull request: {error}") from None
    if event.kind == "caught_up":
        # The pull request's head is the merge commit now, on GitHub too; the checks and the review are pinned to it from here on.
        if unit.pr is None or event.data.get("reviewed") != unit.pr.head:
            raise IllegalTransition("caught_up for another head than the one that was green and READY")
        head = event.data.get("head")
        if not isinstance(head, str) or not _SHA.match(head) or head == unit.pr.head:
            raise IllegalTransition("caught_up carries no new head")
        changes["pr"] = dataclasses.replace(unit.pr, head=head)
    if event.kind == "merged":
        if unit.pr is None or event.data.get("head") != unit.pr.head:
            raise IllegalTransition("merged for another head than the one that was green and READY")
        changes["pr"] = dataclasses.replace(unit.pr, merged_sha=event.data.get("sha", unit.pr.head), draft=False)
        changes["finished_at"] = event.at
    if to == "failed":
        changes["resume_to"] = row.resume or unit.state
        changes["finished_at"] = event.at
    if to != unit.state:
        # Like the request's: `failed` keeps the clock when `resume` brings the unit back to this same state, so the
        # half of `verifying` that had finished is not run again; a unit that resumes elsewhere starts afresh there.
        if to != "failed":
            changes["state_since"] = event.at
        elif (row.resume or unit.state) != unit.state:
            changes["state_since"] = event.at
    new_unit = dataclasses.replace(unit, state=to, **changes)
    units = tuple(new_unit if one.spec.id == unit.spec.id else one for one in request.units)
    request_changes: dict = {"units": units, "updated_at": event.at, "events": (*request.events, event)}
    consequence = UNIT_CONSEQUENCES.get(to)
    state = request.state
    if consequence == "needs_attention":
        state = "needs_attention"
        request_changes["attention"] = Attention(row.reason or "run_failed_repeatedly", _detail(event), event.at, unit.spec.id, "building", ATTENTION_ACTIONS)
        request_changes["resume_to"] = "building"
    elif consequence == "done_when_last" and all(one.state == "merged" for one in units):
        state = "done"
        request_changes["state_since"] = event.at
    return dataclasses.replace(request, state=state, **request_changes)


def apply_qa(run: QaRun, event: Event, settings: Settings) -> QaRun:
    """The QA run after `event`, or IllegalTransition. Pure, like `apply`, and by the same rules: `state_since` moves on a change
    of state and not on a stop that resumes to the same state; a resume sets the counts back to 0; `checking_done` and
    `judging_done` carry the verdicts of their phase as `data.verdicts`, `[{stage, verdict, summary}]`, read from every report
    of the phase, and the second sets the whole run's verdict: READY only when all five are."""
    if event.unit_id is not None:
        raise IllegalTransition("a QA run has no unit")
    row = _row(QA_TRANSITIONS, run.state, run, None, event, settings)
    changes: dict = {"updated_at": event.at, "events": (*run.events, event)}
    to = row.to
    if to == RESUME:
        if run.resume_to is None:
            raise IllegalTransition("nothing to resume to")
        to = run.resume_to
        changes.update(attention=None, resume_to=None, stage_failures=0)
    elif to == SAME:
        to = run.state
        if event.kind in ("run_failed", "run_timed_out") and not uncounted(event):
            changes["stage_failures"] = run.stage_failures + 1
    if event.kind in _QA_PHASE_DONE:
        for stage, _unit in stages_of(run):
            started = [one.started_at for one in run.runs if one.stage == stage]
            if started and max(started) < run.state_since:
                raise IllegalTransition(f"{event.kind} from a run of {stage} that started before the run entered {run.state}")
        changes["verdicts"] = _verdicts(run, event)
        if event.kind == "judging_done":
            if {one.stage for one in changes["verdicts"]} != set(QA_STAGES):
                raise IllegalTransition("judging_done before every stage has its verdict")
            changes["verdict"] = "READY" if all(one.verdict == "READY" for one in changes["verdicts"]) else "NOT-READY"
    if to == "cancelled":
        changes.update(attention=None, resume_to=None)
    if to != run.state:
        changes["waits"] = ()  # the reasons its due stages waited are of the state it leaves: a stop, an end, or a phase that closed (section 17.15)
    if to == "needs_attention" and run.state != "needs_attention":
        changes["attention"] = Attention(row.reason or "run_failed_repeatedly", _detail(event), event.at, None, row.resume or run.state, ATTENTION_ACTIONS)
        changes["resume_to"] = row.resume or run.state
    if to != run.state:
        changes.setdefault("stage_failures", 0)
        if to == "needs_attention":
            if (row.resume or run.state) != run.state:
                changes["state_since"] = event.at
        elif row.to != RESUME:
            changes["state_since"] = event.at
    return dataclasses.replace(run, state=to, **changes)


def _verdicts(run: QaRun, event: Event) -> tuple[QaVerdict, ...]:
    """The run's verdicts with those the event carries, one per stage of the phase it ends, in board order."""
    phase = _QA_PHASE_DONE[event.kind]
    try:
        given = {one.stage: one for one in (from_json(QaVerdict, data, f"{event.kind}.verdicts[]") for data in event.data.get("verdicts", []))}
    except (TypeError, Malformed) as error:
        raise IllegalTransition(f"{event.kind} carries no verdicts: {error}") from None
    if set(given) != set(STAGES_OF_STATE[phase]):
        raise IllegalTransition(f"{event.kind} carries the verdicts of {', '.join(STAGES_OF_STATE[phase])} and no other")
    kept = {one.stage: one for one in run.verdicts if one.stage not in given}
    return tuple((kept | given)[stage] for stage in QA_STAGES if stage in kept or stage in given)


def _resumed(unit: Unit) -> Unit:
    """The unit as `resume` puts it back: in its resume state, with a fresh budget of failures. Its `state_since` was
    settled when it failed: kept for the same state, restarted for another."""
    if unit.state != "failed" or unit.resume_to is None:
        return unit
    return dataclasses.replace(
        unit,
        state=unit.resume_to,
        resume_to=None,
        finished_at=None,
        ci_red_count=0,
        not_ready_count=0,
        verify_failed_count=0,
        merge_failed_count=0,
        stage_failures=0,
    )


def _detail(event: Event) -> str:
    """One short line from an event's data for the attention record: ids and counts, never text from an issue."""
    detail = event.data.get("detail", "")
    return detail if isinstance(detail, str) and len(detail) <= 512 else ""


def check_tables() -> None:
    """Every row names known states, events, guards and reasons; tested, and run by whoever renders the tables."""
    from .model import ATTENTION_REASONS, EVENT_KINDS

    for table, states in ((REQUEST_TRANSITIONS, REQUEST_STATES), (UNIT_TRANSITIONS, UNIT_STATES), (QA_TRANSITIONS, QA_STATES)):
        for row in table:
            if row.state not in states or (row.to not in states and row.to not in (SAME, RESUME)):
                raise Malformed(f"row {row} names an unknown state")
            if row.event not in EVENT_KINDS or row.guard not in GUARDS:
                raise Malformed(f"row {row} names an unknown event or guard")
            if row.reason is not None and row.reason not in ATTENTION_REASONS:
                raise Malformed(f"row {row} names an unknown reason")
            if row.resume is not None and row.resume not in states:
                raise Malformed(f"row {row} resumes to an unknown state")
            if (row.to in ("needs_attention", "failed")) != (row.reason is not None):
                raise Malformed(f"row {row}: a stop names its reason, and only a stop does")
