"""What the page reads of the factory, and how a person's press reaches it.

Functions over a `Store` that answer the types of `model.py`; the server signs, routes and turns them into JSON
(`to_json`). The backend only reads the state. A press becomes an `Action` in the inbox and the resident process
judges it: whether the request still waits for approval, or its plan is still the one the page showed, is not decided
here, because the state may move on before the action is taken. Refused here is what no state could make right: a body
of the wrong form, or a request that does not exist.

Every refusal is `Refused`, with the status, the short code and the message of a `FactoryError`:

    400 bad_request       the body is not of the form the design gives it
    404 not_found         no request, or no QA run, has this id
    409 inbox_full        too many actions wait; the resident process is most likely not running
    500 state_unreadable  the state file is there and cannot be read

A factory that never ran is not an error: the list is empty, and the status has no last tick and is not alive.
A folder that cannot be written, or a file in it that cannot be opened, raises `OSError`, which the server already answers.
"""
from __future__ import annotations

import dataclasses
import json
import math
import secrets
import threading
import time
import unicodedata
from pathlib import Path
from typing import Any

import activity

from . import machine
from .disk_store import UnreadableState
from .model import (
    _LABEL,
    _SHA256,
    ACTION_KINDS,
    QA_LABEL_WORDS,
    QA_REPORT_STATES,
    QA_STAGES,
    REQUEST_STATES,
    Action,
    ActionAccepted,
    ActionList,
    Current,
    FactoryError,
    FactoryState,
    FactoryStatus,
    Malformed,
    QaDetail,
    QaList,
    QaRow,
    QaRun,
    QaStage,
    Request,
    RequestDetail,
    RequestList,
    RequestRow,
    Settings,
    _matches,
    from_json,
    to_json,
)
from .ports import CostOf
from .store import RECORD, Store

MAX_WAITING = 200
# The keys of each body: the ones it needs, and the ones it may have. `settings` carries the fields that change.
BODIES: dict[str, tuple[frozenset[str], frozenset[str]]] = {
    "create": (frozenset({"title", "body"}), frozenset({"repo"})),
    "approve": (frozenset({"id", "plan_hash"}), frozenset()),
    "resume": (frozenset({"id"}), frozenset()),
    "cancel": (frozenset({"id"}), frozenset()),
    "qa_create": (frozenset({"target"}), frozenset()),
    "qa_cancel": (frozenset({"id"}), frozenset()),
    "qa_resume": (frozenset({"id"}), frozenset()),
}
# A resident process that has not ticked for this long, or for three rounds of a slower poll, is taken for dead.
SILENT_SECONDS = 180
# Characters that turn the direction of the text after them: a title with one can read as another title.
_TURNS_TEXT = frozenset("\u061c\u200e\u200f\u202a\u202b\u202c\u202d\u202e\u2066\u2067\u2068\u2069")
# Letters and signs that are drawn as nothing.
_BLANKS = frozenset("\u115f\u1160\u2800\u3164\uffa0")
# Looking for the same press and posting it are one step: a double click arrives as two requests at once.
_POSTING = threading.Lock()


class Refused(Exception):
    """The answer to send instead: an HTTP status and the `FactoryError` to go with it."""

    def __init__(self, status: int, code: str, message: str):
        super().__init__(message)
        self.status, self.code, self.message = status, code, message[:512]

    @property
    def answer(self) -> FactoryError:
        return FactoryError(self.code, self.message)


def list_requests(store: Store, cost_of: CostOf, now: float) -> RequestList:
    state = _load(store)
    return RequestList(
        activity.iso(now),
        tuple(RequestRow(request, cost_of(request, now), _current(request, state.settings)) for request in state.requests),
    )


def detail(store: Store, folder: Path, request_id: str, cost_of: CostOf, now: float) -> RequestDetail:
    """`folder` is the factory's own, which `request.folder` is relative to."""
    state = _load(store)
    request = _request(state, request_id)
    # Without an outcome that cannot be read just now: the buttons are on this page, and it may be another request's.
    outcomes = tuple(outcome for outcome in store.outcomes(skip_unreadable=True) if outcome.request_id == request.id)
    return RequestDetail(activity.iso(now), request, str(folder.absolute() / request.folder), cost_of(request, now), _current(request, state.settings), outcomes)


def list_qa(store: Store, cost_of: CostOf, now: float) -> QaList:
    """Every QA run with its cost and the stages its state runs: the ones that need a person first, then the newest first."""
    state = _load(store)
    runs = sorted(state.qa_runs, key=lambda run: (run.state != "needs_attention", -run.created_at, run.id))
    return QaList(activity.iso(now), tuple(QaRow(run, cost_of(run, now), _stages(run), _board(run)) for run in runs))


def qa_detail(store: Store, folder: Path, run_id: str, cost_of: CostOf, now: float) -> QaDetail:
    """One QA run whole. `folder` is the factory's own, which `run.folder` is relative to; the report is on disk once the
    resident process composed it (`record/qa/<id>/report.md`), which `GET /api/factory/qa/text?of=report` shows."""
    state = _load(store)
    run = _qa_run(state, run_id)
    outcomes = tuple(outcome for outcome in store.outcomes(skip_unreadable=True) if outcome.qa_run_id == run.id)
    kept = folder.absolute() / RECORD / "qa" / run.id
    report, report_error = _report_state(kept / "mirror.json")
    return QaDetail(activity.iso(now), run, str(folder.absolute() / run.folder), cost_of(run, now), _stages(run), (kept / "report.md").is_file(), outcomes, report, report_error, _board(run))


def settings(store: Store) -> Settings:
    return _load(store).settings


def status(store: Store, now: float | None = None) -> FactoryStatus:
    """What the resident process last wrote, with the two things it cannot say once it is gone: that it is, and how
    many actions wait for it. A last tick far ahead of the clock is as silent as one far behind: the clock was set back,
    and a process that runs writes the new time with its next tick.

    An inbox that cannot be read is a warning here and no failure: this is the page a person looks for the reason on."""
    state = _load(store)
    last = state.status
    silent = max(SILENT_SECONDS, 3 * state.settings.poll_seconds)
    alive = last.alive and last.last_tick is not None and abs((time.time() if now is None else now) - last.last_tick) <= silent
    pending, warnings = last.inbox_pending, last.warnings
    try:
        pending = len(store.inbox())
    except OSError:
        if "inbox_unreadable" not in warnings:  # the resident process may have met it too
            warnings += ("inbox_unreadable",)
    return dataclasses.replace(last, alive=alive, inbox_pending=pending, warnings=warnings)


def actions(store: Store) -> ActionList:
    # The inbox first: an action settled between the two reads is then in both, and never in neither.
    pending, settled = store.inbox(), store.outcomes()
    done = {outcome.action_id for outcome in settled}
    return ActionList(tuple(action for action in pending if action.id not in done), tuple(settled))


def post_action(store: Store, kind: str, by: str, body: Any) -> ActionAccepted:
    """Put what `by`, the owner of the signed session, pressed into the inbox.

    A press that is already waiting word for word is answered with the action that waits, so a double click or a page
    that asks again does not ask for the work twice. Settings are not looked up like that: they are set and not added
    to, and the last of A, B, A has to stay the last. The inbox is read in the order of `at`, so each action is later
    than every one that waits, also when the clock was set back in between. An approval is not earlier than the moment its
    request came to wait for one either: the machine takes an older one for an approval of an earlier plan. Which plan
    is approved is said by `plan_hash` alone.
    """
    if not isinstance(by, str) or not by:
        raise Refused(400, "bad_request", "an action names the signed-in person")
    try:
        request_id, qa_run_id, data = _read_body(store, kind, body)
        with _POSTING:
            waiting = store.inbox()
            for known in waiting if kind != "settings" else ():
                if (known.kind, known.by, known.request_id, known.qa_run_id, known.data) == (kind, by, request_id, qa_run_id, data):
                    return ActionAccepted(known)
            if len(waiting) >= MAX_WAITING:
                raise Refused(409, "inbox_full", "too many actions wait for the factory")
            at = max([time.time()] + [math.nextafter(known.at, math.inf) for known in waiting])
            if kind == "approve":
                at = max(at, _request(_load(store), request_id).state_since)
            action = Action(f"act-{secrets.token_hex(6)}", kind, at, by, request_id, data, qa_run_id=qa_run_id)
            store.post(action)
    except Malformed as error:
        raise Refused(400, "bad_request", str(error)) from None
    return ActionAccepted(action)


def _read_body(store: Store, kind: str, body: Any) -> tuple[str | None, str | None, dict[str, Any]]:
    """The request, or the QA run, a body names, and the action's data; `Malformed` when it has not the form of its kind."""
    if kind not in ACTION_KINDS:
        raise Malformed(f"an action is one of {', '.join(ACTION_KINDS)}")
    if not isinstance(body, dict):
        raise Malformed("the body is an object")
    try:
        json.dumps(body, ensure_ascii=False).encode("utf-8")
    except UnicodeEncodeError:  # half of a surrogate pair: the resident process could not write it to a file
        raise Malformed("the body holds text that has no UTF-8 form") from None
    if kind == "settings":
        _check_settings(_load(store).settings, body)
        return None, None, body
    needed, allowed = BODIES[kind]
    if not needed <= set(body) <= needed | allowed:
        raise Malformed(f"the body of {kind} has {', '.join(sorted(needed))}" + (f", and may have {', '.join(sorted(allowed))}" if allowed else ""))
    if kind == "create":
        _check_title(body["title"])
        return None, None, body
    if kind == "qa_create":
        return None, None, body  # `Action` checks the target
    data = {key: value for key, value in body.items() if key != "id"}
    if kind in ("qa_cancel", "qa_resume"):
        return None, _qa_run(_load(store), body["id"]).id, data
    if kind == "approve":
        # The plan the page showed. It is passed on as it came and never filled in from the state: the resident process
        # compares it with the plan the request holds by then, and an approval of another plan does not count.
        _matches(data["plan_hash"], _SHA256, "approve.plan_hash")
    return _request(_load(store), body["id"]).id, None, data


def _check_title(title: Any) -> None:
    """One line a person can read. The body is a text of its own and may have what it likes."""
    if not isinstance(title, str):
        raise Malformed("create.title is text")
    if any(unicodedata.category(letter) in ("Cc", "Zl", "Zp") or letter in _TURNS_TEXT for letter in title):
        raise Malformed("create.title is one line, without control characters or marks that turn the direction of text; type it again if it was pasted")
    if not any(_is_seen(letter) for letter in title):
        raise Malformed("create.title has text a person can see")


def _is_seen(letter: str) -> bool:
    """Whether the character draws something of its own. Letters, digits, punctuation and signs do, and so does an emoji
    this Python is too old to know."""
    return (unicodedata.category(letter)[0] in "LNPS" and letter not in _BLANKS) or 0x1F000 <= ord(letter) < 0x20000


def _check_settings(current: Settings, changes: dict[str, Any]) -> None:
    if "repo" in changes:
        raise Malformed("repo is not changed from the page")
    after = from_json(Settings, {**to_json(current), **changes}, "settings")
    for state in REQUEST_STATES:  # a longer prefix makes a label neither GitHub nor `Current` takes
        _matches(after.labels.of_state(state), _LABEL, "labels.state_prefix with a state's name")
    for word in QA_LABEL_WORDS:
        _matches(after.labels.of_qa(word), _LABEL, "labels.qa_prefix with a QA word")


def _load(store: Store) -> FactoryState:
    try:
        return store.load()
    except UnreadableState as error:
        raise Refused(500, "state_unreadable", str(error)) from error


def _request(state: FactoryState, request_id: Any) -> Request:
    for request in state.requests:
        if request.id == request_id:
            return request
    raise Refused(404, "not_found", "no request has this id")


def _qa_run(state: FactoryState, run_id: Any) -> QaRun:
    for run in state.qa_runs:
        if run.id == run_id:
            return run
    raise Refused(404, "not_found", "no QA run has this id")


def _stages(run: QaRun) -> tuple[str, ...]:
    return tuple(stage for stage, _unit in machine.stages_of(run))


def _board(run: QaRun) -> tuple[QaStage, ...]:
    """Where each of the five stages stands, read from the record alone: a live run is `starting` or `running`; a stage whose last
    run finished, with a verdict on record or since the run entered its state, is `finished`; a stage the state runs and nothing finished
    yet is `waiting`, with the reason the resident process wrote down, if it did; a stage whose last run ended otherwise and that is
    not due again (the run stopped, or is over) is `failed`; the rest is `not_yet`."""
    due = {stage for stage, _unit in machine.stages_due(run)}
    waits = {one.stage: one for one in run.waits}
    board = []
    for stage in QA_STAGES:
        runs = [one for one in run.runs if one.stage == stage]
        last = runs[-1] if runs else None
        verdict = run.verdict_of(stage) if last is not None and last.status == "finished" else None  # none beside a redo of the stage
        if last is not None and last.status in ("starting", "running"):
            state = last.status
        elif verdict is not None or (last is not None and last.status == "finished" and last.started_at >= run.state_since):
            state = "finished"
        elif stage in due:
            state = "waiting"
        elif last is not None and last.status != "finished":
            state = "failed"
        else:
            state = "not_yet"
        wait = waits.get(stage) if state == "waiting" else None
        board.append(QaStage(
            stage, state, verdict.verdict if verdict else None, last.attempt if last else 0, last.status if last else None,
            last.started_at if last else None, last.ended_at if last else None, wait.reason if wait else None, wait.since if wait else None,
        ))
    return tuple(board)


def _report_state(path: Path) -> tuple[str | None, str | None]:
    """How far the report of a tag's run got to GitHub, from the resident process's `mirror.json`: its `report` when it is one of
    `QA_REPORT_STATES`, and the redacted `report_error` with `failed`. Nothing when the file is missing, unreadable or says
    something else: the page shows the report itself either way."""
    try:
        ledger = json.loads(path.read_text(encoding="utf-8"))
    except (OSError, ValueError):
        return None, None
    if not isinstance(ledger, dict) or ledger.get("report") not in QA_REPORT_STATES:
        return None, None
    error = ledger.get("report_error")
    return ledger["report"], error if ledger["report"] == "failed" and isinstance(error, str) and error else None


def _current(request: Request, of: Settings) -> Current:
    flying = machine.units_in_flight(request)
    return Current(tuple(stage for stage, _unit in machine.stages_of(request)), flying[0].spec.id if flying else None, tuple(unit.spec.id for unit in flying), of.labels.of_state(request.state))
