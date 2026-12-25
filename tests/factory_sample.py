"""Sample requests and events for the factory tests, and the walk that makes the API examples.

Everything here goes through `machine.apply`, so a sample is always a state the machine can reach.
Times are fixed so the examples under `tests/fixtures/factory/api/` do not change between runs.
"""
from __future__ import annotations

import dataclasses

import backend_path  # noqa: F401

from factory import machine
from factory.model import ROLE_EFFORTS, Action, Event, FactoryState, FrozenInput, Outcome, Request, Settings, Source, StageRun, RunRef, empty_state

T0 = 1798000000.0  # 2026-12-23T04:26:40Z
HASH_A = "a" * 64
HASH_B = "b" * 64
PLAN_HASH = "c" * 64
HEAD_1 = "1" * 40
HEAD_2 = "2" * 40
MERGE_SHA = "3" * 40
REPO = "example-org/example-app"
TITLE = "Show each request's cost on the list"

SETTINGS = Settings(repo=REPO)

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


def sample_state() -> FactoryState:
    """A state file with one request awaiting approval, one page request received, and a live resident process."""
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
    return FactoryState(version=base.version, revision=12, settings=SETTINGS, requests=(waiting, page), status=status, cursor={"issues_since": "2026-12-23T04:26:40Z", "last_event_id": 9001})


def sample_actions() -> tuple[list[Action], list[Outcome]]:
    pending = [Action("act-0000000000bb", "approve", T0 + 1500, "owner-1", "req-0123456789ab", {"plan_hash": PLAN_HASH})]
    settled = [Outcome("act-0000000000aa", T0 + 20, True, "req-ba9876543210", "taken")]
    return pending, settled


def frozen_input(at: float = T0 + 1) -> FrozenInput:
    """The text the request is planned from, as the resident process records it with the request."""
    return FrozenInput(TITLE, "input/input.md", HASH_A, at)
