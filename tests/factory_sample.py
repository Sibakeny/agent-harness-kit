"""Sample requests and events for the factory tests, and the walk that makes the API examples.

Everything here goes through `machine.apply`, so a sample is always a state the machine can reach.
Times are fixed so the examples under `tests/fixtures/factory/api/` do not change between runs.
"""
from __future__ import annotations

import dataclasses
import hashlib

import backend_path  # noqa: F401

from factory import machine
from factory.model import QA_STAGES, ROLE_EFFORTS, STAGES, Action, Event, FactoryState, FrozenInput, Outcome, QaRun, QaSource, QaVerdict, QaWait, Request, Settings, Source, StageRun, RunRef, empty_state

T0 = 1798000000.0  # 2026-12-23T04:26:40Z
HASH_A = "a" * 64
HASH_B = "b" * 64
PLAN_HASH = "c" * 64
HEAD_1 = "1" * 40
HEAD_2 = "2" * 40
MERGE_SHA = "3" * 40
REPO = "example-org/example-app"
TITLE = "Show each request's cost on the list"
# The QA samples: the head of a maintainer's pull request and its merge base, a tag's commit and the tag before it, a branch's head.
QA_HEAD = "4" * 40
QA_BASE = "5" * 40
QA_TAG_HEAD = "6" * 40
QA_TAG_BASE = "7" * 40
QA_PAGE_HEAD = "8" * 40
QA_ORIGIN = f"qa:{REPO}:pull:7:open"
QA_TAG_ORIGIN = f"qa:{REPO}:tag:v0.3.0"
QA_PAGE_ORIGIN = f"qa:{REPO}:page:act-0000000000e1"

SETTINGS = Settings(repo=REPO)  # the shipped defaults, the language among them: the API's example (`fixtures/factory/api/settings.json`) is this

UNITS = [
    {"id": "u1", "title": "Backend: the request store", "kind": "code", "slug": "request-store", "depends_on": [], "files": ["backend/factory/disk_store.py"], "done_when": ["tests/test_factory_disk_store.py passes"]},
    {"id": "u2", "title": "Page: the request list", "kind": "ui", "slug": "request-list", "depends_on": ["u1"], "files": ["ui/src/factory/FactoryList.tsx"], "done_when": ["ui/test/FactoryList.test.tsx passes"]},
]


def issue_request(at: float = T0) -> Request:
    """A request a maintainer's label made, as the resident process records it: `received`, with its `created` event."""
    return Request(
        id="req-0123456789ab",
        source=Source("issue", REPO, 42, f"https://github.com/{REPO}/issues/42", "maintainer", 9001),
        title=TITLE,
        state="received",
        created_at=at,
        updated_at=at,
        folder="requests/req-0123456789ab",
        input=frozen_input(at),
        plan_units=(),
        plan_hash=None,
        approval=None,
        frozen=None,
        edited_after_approval=False,
        units=(),
        runs=(),
        events=(Event(at, "created", "person:maintainer", None, {"issue": 42, "event_id": 9001}),),
        attention=None,
        plan_not_ready_count=0,
        stage_failures=0,
        resume_to=None,
        state_since=at,
    )


def page_request(at: float = T0 + 10) -> Request:
    return Request(
        id="req-ba9876543210",
        source=Source("page", REPO, None, "", "page", None),
        title="Rename the dormant setting",
        state="received",
        created_at=at,
        updated_at=at,
        folder="requests/req-ba9876543210",
        input=FrozenInput("Rename the dormant setting", "input/input.md", HASH_B, at),
        plan_units=(),
        plan_hash=None,
        approval=None,
        frozen=None,
        edited_after_approval=False,
        units=(),
        runs=(),
        events=(Event(at, "created", "person:page", None, {"action": "act-0000000000aa"}),),
        attention=None,
        plan_not_ready_count=0,
        stage_failures=0,
        resume_to=None,
        state_since=at,
    )


def event(kind: str, who: str, at: float, unit_id: str | None = None, **data) -> Event:
    return Event(at, kind, who, unit_id, data)


def approval_data(at: float, by: str = "maintainer", via: str = "label", event_id: int | None = 9002, input_hash: str = HASH_A) -> dict:
    return {
        "approval": {"by": by, "via": via, "at": at, "event_id": event_id, "input_hash": input_hash, "plan_hash": PLAN_HASH},
        "frozen": {"title": TITLE, "body_path": "frozen/input.md", "hash": input_hash, "taken_at": at},
    }


def to_approval(request: Request, settings: Settings = SETTINGS) -> Request:
    """The request walked up to `awaiting_approval`; one that is past `received` is given back as it is."""
    if request.state != "received":
        return request
    t = request.updated_at
    steps = [
        event("intake_started", "factory", t + 1),
        event("intake_done", "role:ahk-product", t + 300),
        event("plan_done", "role:ahk-delivery", t + 900, units=UNITS, plan_hash=PLAN_HASH),
        event("plan_check_ready", "factory", t + 1200),
    ]
    for step in steps:
        request = machine.apply(request, step, settings)
    return request


def with_new_text(request: Request, at: float) -> Request:
    """The request after its issue was edited before the approval: back at intake, with the new text taken."""
    changed = machine.apply(request, event("input_changed", "github", at, hash=HASH_B), SETTINGS)
    return dataclasses.replace(changed, input=dataclasses.replace(frozen_input(at), hash=HASH_B))


def to_building(request: Request, settings: Settings = SETTINGS) -> Request:
    request = to_approval(request, settings)
    t = request.updated_at
    return machine.apply(request, event("approved", "person:maintainer", t + 3600, **approval_data(t + 3600)), settings)


def unit_to_merged(request: Request, unit_id: str, number: int, settings: Settings = SETTINGS) -> Request:
    """One unit through its whole happy path: start, (design,) implement, verify, pull request, CI, review, merge."""
    t = request.updated_at
    unit = request.unit(unit_id)
    steps = [event("unit_started", "factory", t + 1, unit_id)]
    if unit.spec.kind == "ui":
        steps.append(event("design_done", "role:ahk-design", t + 400, unit_id))
    steps += [
        event("implement_done", "role:ahk-developer", t + 1800, unit_id),
        event("verify_passed", "factory", t + 2400, unit_id),
        event("pr_ready", "factory", t + 2700, unit_id, number=number, url=f"https://github.com/{REPO}/pull/{number}", head=HEAD_1, draft=True),
        event("ci_green", "github", t + 3000, unit_id, head=HEAD_1),
        event("review_ready", "role:ahk-architecture-reviewer", t + 3300, unit_id, head=HEAD_1),
        event("merged", "github", t + 3400, unit_id, head=HEAD_1, sha=MERGE_SHA),
    ]
    for step in steps:
        request = machine.apply(request, step, settings)
    return request


def to_done(request: Request, settings: Settings = SETTINGS) -> Request:
    request = to_building(request, settings)
    request = unit_to_merged(request, "u1", 101, settings)
    return unit_to_merged(request, "u2", 102, settings)


def run(stage: str, started_at: float, status: str, unit_id: str | None = None, attempt: int = 1, effort: str | None = None) -> StageRun:
    """One stage run as the resident process records it, with the role its stage names, started with the kit's default effort
    (as through the app's backend) unless `effort` says otherwise."""
    from factory.model import STAGES

    ended = None if status in ("starting", "running") else started_at + 60
    ref = None if status == "starting" else RunRef("subagent", f"{attempt:016x}")
    role = STAGES[stage]["role"]
    return StageRun(f"{unit_id or '-'}:{stage}:{attempt}", stage, role, "sonnet", unit_id, attempt, status, ref, started_at, ended, (), "", ROLE_EFFORTS[role] if effort is None else effort)


def with_runs(request: Request) -> Request:
    """The request with two stage runs recorded, one finished and one running, as the resident process writes them."""
    runs = (
        StageRun("-:intake:1", "intake", "ahk-product", "sonnet", None, 1, "finished", RunRef("subagent", "46a00056b347de3d"), request.created_at + 1, request.created_at + 300, ("requirements.md", "intake.json"), "exit 0", "medium"),
        StageRun("-:design_plan:1", "design_plan", "ahk-architect", "opus", None, 1, "running", RunRef("subagent", "da72838389eb7e9f"), request.created_at + 301, None, (), "", "high"),
    )
    return Request(**{**request.__dict__, "runs": runs})


def qa_id(origin: str) -> str:
    """A QA run's id, as the resident process makes it from the origin of the run: the same cause makes one run only."""
    return f"qa-{hashlib.sha256(origin.encode()).hexdigest()[:12]}"


QA_ID, QA_TAG_ID, QA_PAGE_ID = qa_id(QA_ORIGIN), qa_id(QA_TAG_ORIGIN), qa_id(QA_PAGE_ORIGIN)
# What each stage's report said on its second line, in the samples.
QA_SUMMARIES = {
    "qa_function": "All checks pass; the three flows of the recipe were driven and passed.",
    "qa_security": "No secret in the tree or in the commits; the audit is clean; no permission changed.",
    "qa_release": "Version, release notes and the built files agree with the change; the checks of the head are green.",
    "qa_experience": "The new column reads well in both languages; the next step is clear on every screen.",
    "qa_acceptance": "The pull request keeps what it promises; the README and the docs agree with what was seen.",
}
# What a stage says when it is the one that stops the release: a role's free text, as its summary line reads.
QA_NOT_READY_SUMMARIES = {
    "qa_function": "The second flow of the recipe fails: the form does not take a title with a quote in it.",
    "qa_security": "A token is in the tree.",
    "qa_release": "The release notes do not name the new setting.",
    "qa_experience": "The new column has no unit beside it, and the next step is not clear on the narrow screen.",
    "qa_acceptance": "The pull request promises a cost on every row, and the done request shows none.",
}


def qa_run(at: float = T0 + 100) -> QaRun:
    """A QA run of a maintainer's pull request, as the resident process records it when the pull request is opened for review:
    `received`, with its `created` event and no worktree yet."""
    return QaRun(
        id=QA_ID,
        source=QaSource("pull_request", REPO, 7, None, None, f"https://github.com/{REPO}/pull/7", "maintainer", None, QA_ORIGIN),
        head=QA_HEAD,
        base=None,
        title="Show the cost of each request on the list",
        state="received",
        created_at=at,
        updated_at=at,
        folder=f"qa/{QA_ID}",
        recipe=None,
        runs=(),
        events=(Event(at, "created", "github", None, {"pull_request": 7, "head": QA_HEAD}),),
        verdicts=(),
        verdict=None,
        attention=None,
        stage_failures=0,
        resume_to=None,
        state_since=at,
    )


def qa_tag_run(at: float = T0 + 200) -> QaRun:
    """A QA run of a new tag: `received`."""
    return dataclasses.replace(
        qa_run(at),
        id=QA_TAG_ID,
        source=QaSource("tag", REPO, None, "v0.3.0", None, f"https://github.com/{REPO}/commit/{QA_TAG_HEAD}", "github", None, QA_TAG_ORIGIN),
        head=QA_TAG_HEAD,
        title="v0.3.0",
        folder=f"qa/{QA_TAG_ID}",
        events=(Event(at, "created", "github", None, {"tag": "v0.3.0", "head": QA_TAG_HEAD}),),
    )


def qa_page_run(at: float = T0 + 120) -> QaRun:
    """A QA run the page asked for, of a branch: `received`."""
    return dataclasses.replace(
        qa_run(at),
        id=QA_PAGE_ID,
        source=QaSource("page", REPO, None, None, "feature/cost-column", f"https://github.com/{REPO}/commit/{QA_PAGE_HEAD}", "page", None, QA_PAGE_ORIGIN),
        head=QA_PAGE_HEAD,
        title="feature/cost-column",
        folder=f"qa/{QA_PAGE_ID}",
        events=(Event(at, "created", "person:page", None, {"action": "act-0000000000e1", "head": QA_PAGE_HEAD}),),
    )


def qa_stage_run(run: QaRun, stage: str, started_at: float, status: str, attempt: int = 1) -> StageRun:
    """One stage run of a QA run as the resident process records it. A finished one names its report: the role's own under the
    run's folder, or the factory's copy under `record/qa/<run id>/` for the two roles without a pen (`runner.QA_KEPT`)."""
    from factory.runner import QA_KEPT

    ended = None if status in ("starting", "running") else started_at + 300
    ref = None if status == "starting" else RunRef("subagent", f"{attempt:08x}{QA_STAGES.index(stage) + 1:08x}")
    role = STAGES[stage]["role"]
    name = f"{stage.replace('_', '-')}.md"
    outputs = () if status != "finished" else ((f"record/qa/{run.id}/{name}",) if stage in QA_KEPT else (f"{run.folder}/{name}",))
    return StageRun(f"-:{stage}:{attempt}", stage, role, "sonnet", None, attempt, status, ref, started_at, ended, outputs, "", ROLE_EFFORTS[role])


def qa_verdicts(stages: tuple[str, ...], not_ready: tuple[str, ...] = ()) -> list[dict]:
    """The `verdicts` a phase-done event carries, one per stage of the phase: READY but for the stages named `not_ready`."""
    return [
        {"stage": stage, "verdict": "NOT-READY" if stage in not_ready else "READY", "summary": (QA_NOT_READY_SUMMARIES if stage in not_ready else QA_SUMMARIES)[stage]}
        for stage in stages
    ]


def qa_to_checking(run: QaRun, settings: Settings = SETTINGS) -> QaRun:
    """The run started: `checking`, with the materials made (a base, a recipe) and its three stage runs of the first phase going."""
    if run.state != "received":
        return run
    t = run.updated_at
    run = machine.apply_qa(run, event("qa_started", "factory", t + 1), settings)
    base = QA_TAG_BASE if run.source.kind == "tag" else QA_BASE
    return dataclasses.replace(run, base=base, recipe=True, runs=tuple(qa_stage_run(run, stage, t + 2, "running") for stage in QA_STAGES[:3]))


def qa_to_reported(run: QaRun, not_ready: tuple[str, ...] = (), settings: Settings = SETTINGS) -> QaRun:
    """The run through both phases to `reported`: five finished stage runs, five verdicts and the whole run's."""
    run = qa_to_checking(run, settings)
    t = run.state_since
    first = tuple(dataclasses.replace(one, status="finished", ended_at=t + 301, outputs=qa_stage_run(run, one.stage, one.started_at, "finished").outputs) for one in run.runs)
    run = dataclasses.replace(run, runs=first)
    run = machine.apply_qa(run, event("checking_done", "factory", t + 302, verdicts=qa_verdicts(QA_STAGES[:3], not_ready)), settings)
    second = tuple(qa_stage_run(run, stage, t + 303, "finished") for stage in QA_STAGES[3:])
    run = dataclasses.replace(run, runs=(*first, *second))
    return machine.apply_qa(run, event("judging_done", "factory", t + 604, verdicts=qa_verdicts(QA_STAGES[3:], not_ready)), settings)


def qa_half_done(run: QaRun, now: float, settings: Settings = SETTINGS) -> QaRun:
    """The run in its first phase for a while, as the record has it at `now`: `qa_security` and `qa_release` finished (twenty-one and
    twenty minutes before `now`, five minutes each), `qa_function` still running since nine minutes before `now`. The first run of
    the phase; the two finished stages have their verdicts on record (READY, written as each run ended), the run itself none yet,
    since the phase closes only when the three are in."""
    run = qa_to_checking(run, settings)
    assert now - 1260 >= run.state_since, "the runs count for the state only from when it was entered"
    runs = (qa_stage_run(run, "qa_function", now - 540, "running"), qa_stage_run(run, "qa_security", now - 1260, "finished"), qa_stage_run(run, "qa_release", now - 1200, "finished"))
    verdicts = tuple(QaVerdict(**one) for one in qa_verdicts(("qa_security", "qa_release")))
    return dataclasses.replace(run, runs=runs, verdicts=verdicts, updated_at=now - 540)


def qa_waiting(run: QaRun, now: float, settings: Settings = SETTINGS) -> QaRun:
    """The run in its first phase while another QA run's `qa_function` lives and the two places of `max_parallel_runs` are taken,
    as the resident process records it (docs/factory.md, section 17.15): `qa_security` running since three minutes before `now`,
    `qa_function` waiting for the other run's to end, `qa_release` waiting for a place, both since the same round."""
    run = qa_to_checking(run, settings)
    assert now - 180 >= run.state_since
    return dataclasses.replace(
        run, runs=(qa_stage_run(run, "qa_security", now - 180, "running"),), waits=(QaWait("qa_function", "one_at_a_time", now - 180), QaWait("qa_release", "no_place", now - 180)), updated_at=now - 180,
    )


def qa_stopped_for_cost(run: QaRun, settings: Settings = SETTINGS) -> QaRun:
    """The run stopped in its first phase: the ceiling of `qa_cost_ceiling_usd` was reached, and a person has to raise it or cancel.
    The three stages had ended, READY each, with their verdicts on record; the stop came before the phase closed."""
    run = qa_to_checking(run, settings)
    t = run.state_since
    ceiling = settings.qa_cost_ceiling_usd
    runs = tuple(dataclasses.replace(one, status="finished", ended_at=t + 301, outputs=qa_stage_run(run, one.stage, one.started_at, "finished").outputs) for one in run.runs)
    run = dataclasses.replace(run, runs=runs, verdicts=tuple(QaVerdict(**one) for one in qa_verdicts(QA_STAGES[:3])))
    return machine.apply_qa(run, event("cost_ceiling_reached", "factory", t + 400, detail=f"{ceiling + 0.42:.2f} of {ceiling:.2f} US dollars are spent", ceiling=ceiling), settings)


def sample_qa_runs() -> tuple[QaRun, ...]:
    """The QA runs of the state file: a reported pull request run, a tag run at work, and a page run stopped for cost."""
    return (qa_to_reported(qa_run()), qa_to_checking(qa_tag_run()), qa_stopped_for_cost(qa_page_run()))


def action_for(outcome: Outcome) -> Action:
    """An action the outcome can be of, for a store that has to hold the action before its outcome."""
    if outcome.qa_run_id is not None:
        return Action(outcome.action_id, "qa_cancel", outcome.at, "owner-1", None, {}, qa_run_id=outcome.qa_run_id)
    if outcome.request_id is None:
        return Action(outcome.action_id, "settings", outcome.at, "owner-1", None, {})
    return Action(outcome.action_id, "cancel", outcome.at, "owner-1", outcome.request_id, {})


def sample_state() -> FactoryState:
    """A state file with one request awaiting approval, one page request received, three QA runs, and a live resident process."""
    waiting = to_approval(issue_request())
    page = page_request()
    base = empty_state(SETTINGS)
    status = base.status.__class__(
        alive=True,
        pid=48213,
        version="0.3.0",
        last_tick=T0 + 1300,
        gateway_reachable=True,
        approval_mode="auto",
        start_with="cli",
        launched_by="hand",
        unattended_possible=True,
        token_source="env",
        github_writes_last_hour=7,
        default_branch_protected=True,
        github_default_branch="main",
        warnings=(),
        inbox_pending=1,
    )
    return FactoryState(
        version=base.version, revision=12, settings=SETTINGS, requests=(waiting, page), status=status,
        cursor={"issues_since": "2026-12-23T04:26:40Z", "last_event_id": 9001}, qa_runs=sample_qa_runs(),
    )


def sample_actions() -> tuple[list[Action], list[Outcome]]:
    pending = [Action("act-0000000000bb", "approve", T0 + 1500, "owner-1", "req-0123456789ab", {"plan_hash": PLAN_HASH})]
    settled = [
        Outcome("act-0000000000e2", T0 + 1200, False, None, "not_needs_attention", qa_run_id=QA_ID),  # `qa_resume` of a run that was not stopped
        Outcome("act-0000000000e1", T0 + 120, True, None, "taken", qa_run_id=QA_PAGE_ID),  # the `qa_create` that made the page run
        Outcome("act-0000000000aa", T0 + 20, True, "req-ba9876543210", "taken"),
    ]
    return pending, settled


def frozen_input(at: float = T0 + 1) -> FrozenInput:
    """The text the request is planned from, as the resident process records it with the request."""
    return FrozenInput(TITLE, "input/input.md", HASH_A, at)
