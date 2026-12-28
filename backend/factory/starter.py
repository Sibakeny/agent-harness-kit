"""The backend's half of `starts.py`: it does the starts the resident process asks for.

`Starter.look` is one round; the backend makes one every few seconds for as long as it runs (`server.py`). A round does
nothing, and writes nothing, without a fresh `in-use.json`: only a resident process started with `--start-with app` gives
that sign. The folder `starts` says nothing by itself. It stays when a person goes back to `cli`, and Kiro Crew may make it.

An ask is renamed to `taken` before anything else is done with it, and what was taken is never started again, also when
this program ended before it could write the answer. An ask names a run, and the run has to stand in the factory's record as
one that waits for exactly this start. The record is in a folder closed to agents (`store.RECORD`), like the asks: a role
cannot add a start of its own just by writing a file in one of the two.

A stop (`<name>.stop.json`) is taken the same way, and ends the run only when the record has it as one the resident process
gave up on, under the id the stop names.

`start_role` and `stop_run` are the two places that speak to Kiro Crew. Neither the app's secret nor the token made with it is
ever written anywhere: not in an answer, not in an error, not in a line of the log.
"""
from __future__ import annotations

import fcntl
import hashlib
import hmac
import http.client
import json
import os
import re
import sys
import time
from collections.abc import Callable, Iterator, Mapping
from contextlib import contextmanager
from pathlib import Path
from urllib.parse import quote, urlsplit

import store as app_store

from . import runner
from .disk_store import DiskStore, UnreadableState
from .model import EFFORTS, MODEL_NAME, TERMINAL_QA_STATES, TERMINAL_REQUEST_STATES, FactoryState, QaRun, Request, StageRun
from .redact import MASK
from .starts import FOLDER, GIVEN_UP, GOOD_FOR, IN_USE, ROLES_STARTED, UNSURE, age, clear, is_time, label_of, name_of, place
from .worktree import in_place

BEAT = 5.0  # seconds between two signs of life
STARTS_AN_HOUR = 120  # more than eight places at once need; a factory that turns in circles comes to it
MAX_TASK = 50_000  # characters: the longest task Kiro Crew takes
MAX_NOTE = 600
TIDY_EVERY = 600.0
KEEP = 3600.0  # seconds the files of a start that is settled stay
STANDS_STILL = (*TERMINAL_REQUEST_STATES, "needs_attention")  # nothing is started for a request in one of these
QA_STANDS_STILL = (*TERMINAL_QA_STATES, "needs_attention")  # nor for a QA run in one of these

_NAME = r"((?:req|qa)-[0-9a-f]{12}\.(?:-|u[1-9][0-9]?)\.[a-z_]{1,40}\.[1-9][0-9]?)"  # what `starts.name_of` makes, of a request's run or a QA run's
_ASK = re.compile(rf"{_NAME}\.ask\.json\Z")
_STOP = re.compile(rf"{_NAME}\.stop\.json\Z")
_LEFT = re.compile(rf"{_NAME}\.(?:taken|answer|withdrawn|stopping|stopped)\.json\Z")
_RUN_ID = re.compile(r"[0-9a-f]{16}\Z")


class Refused(Exception):
    """No run was started, or none is known: a code of `starts.PASSES` or `starts.REFUSED`, or `UNSURE`, and what Kiro Crew said."""

    def __init__(self, code: str, note: str = ""):
        super().__init__(code)
        self.code, self.note = code, note


# --- what Kiro Crew is asked ------------------------------------------------------------------------------------------


def start_role(role: str, model: str, task: str, in_time: Callable[[], bool], effort: str = "", environ: Mapping[str, str] | None = None) -> str:
    """Start one of the app's own agents and give the id of its run, or raise `Refused`. `in_time` says whether the start still
    counts. It is asked at the last moment, because the token may take long to come.

    How Kiro Crew 0.16.1 is asked, read in its code: the app's secret buys a token of a few minutes, and the token starts one of
    the agents the app brings. No person is asked then, neither for the start nor for a tool the role uses. The names of the
    app's copies of the roles are used here and nowhere else: every record has the names of the kit. `effort` goes with the
    start as `reasoning_effort`, one of `model.EFFORTS` or empty for Kiro Crew's default; the command the other way has no flag
    for it, so this is the one place it reaches a role.
    """
    where, secret, token = _token(os.environ if environ is None else environ)
    if not in_time():
        raise Refused("late")
    ask = {"agent": copy_of(role), "model": model, "reasoning_effort": effort, "task": task, "approval_mode": "auto", "silent": True}
    try:
        status, said = _post(where, f"/api/spawn?token={quote(token, safe='')}", ask, {}, 30)
    except (OSError, http.client.HTTPException) as error:
        raise Refused(UNSURE, type(error).__name__) from None  # it may have come through
    run_id, error = said.get("id"), str(said.get("error") or "")
    for hidden in (secret, token, quote(token, safe="")):
        error = error.replace(hidden, MASK)
    note = error or f"HTTP {status}"
    if status == 200 and isinstance(run_id, str) and _RUN_ID.match(run_id):
        return run_id  # also of a run that waits for a free place: it has its id, and the list shows it
    if status in (429, 503) or said.get("code") == "app_permission_unavailable" or runner.passes_by_itself(error):
        raise Refused("busy", note)
    if status in (401, 403):
        raise Refused("no_permission", note)
    if 400 <= status < 500:
        raise Refused("refused", note)
    raise Refused(UNSURE, note)


def stop_run(run_id: str, environ: Mapping[str, str] | None = None) -> str:
    """End one of the app's own runs, or take back a start of one that has not begun, and say what came of it: `stopped`, or `gone`
    when nothing of that id is there to end. `Refused` with a code of `starts.STOP_PASSES` when it may work later, with any other when
    it will not: Kiro Crew lets an app end only the runs the app started.

    How Kiro Crew 0.16.1 is asked, read in its code: `DELETE /api/spawn/<id>` with the token a start uses. It ends a run that works,
    cancels one that waits for a place or for a person, and answers `cancelled: false` for one that ended already.
    """
    environ = os.environ if environ is None else environ
    where, secret, token = _token(environ)
    try:
        status, said = _send(where, "DELETE", f"/api/spawn/{quote(run_id, safe='')}?token={quote(token, safe='')}", None, {}, 30)
    except (OSError, http.client.HTTPException) as error:
        raise Refused(UNSURE, type(error).__name__) from None  # it may have come through; asking again ends the run no more than once
    error, code = str(said.get("error") or ""), said.get("code")
    for hidden in (secret, token, quote(token, safe="")):
        error = error.replace(hidden, MASK)
    note = error or f"HTTP {status}"
    if status == 200 and said.get("ok") is True:
        return "stopped" if said.get("cancelled") is True else "gone"
    if status == 404 and code != "task_scope_denied":
        return "gone"
    if status in (401, 403, 404):
        raise Refused("no_permission", note)
    if status in (409, 429) or status >= 500:
        raise Refused("busy", note)
    if 400 <= status < 500:
        raise Refused("refused", note)
    raise Refused(UNSURE, note)


def _token(environ: Mapping[str, str]) -> tuple[tuple[str, int], str, str]:
    """Where Kiro Crew is, the app's secret, and a token of a few minutes bought with it. Nothing has begun when this raises."""
    app, secret = environ.get("KIROCREW_APP_NAME") or "agent-harness-kit", environ.get("KIROCREW_PROXY_SECRET", "")
    where = _gateway(environ, secret)
    try:
        status, said = _post(where, f"/api/apps/{quote(app, safe='')}/token", {}, {"X-App-Secret": secret}, 10)
    except (OSError, http.client.HTTPException):
        raise Refused("no_answer") from None
    token = said.get("token")
    if status != 200 or not isinstance(token, str) or not token:
        raise Refused("busy" if status == 429 or status >= 500 else "no_token", f"HTTP {status}")
    return where, secret, token


def copy_of(role: str) -> str:
    """The name of the app's own copy of a kit role, in `agents/`: `ahk-factory-developer` of `ahk-developer`."""
    return f"ahk-factory-{role.removeprefix('ahk-')}"


def _gateway(environ: Mapping[str, str], secret: str) -> tuple[str, int]:
    """Host and port of the Kiro Crew that started this backend. It signs its address with the app's secret; the secret goes to
    no other address, and to none outside this machine."""
    origin, proof = environ.get("KIROCREW_GATEWAY_ORIGIN", ""), environ.get("KIROCREW_GATEWAY_ORIGIN_PROOF", "")
    signed = hmac.new(secret.encode(), origin.encode(), hashlib.sha256).hexdigest()
    try:
        parts = urlsplit(origin)
        host, port = parts.hostname, parts.port
    except ValueError:
        raise Refused("no_address") from None
    if not secret or not hmac.compare_digest(proof.encode(), signed.encode()) or parts.scheme != "http" or host not in ("127.0.0.1", "::1") or not port:
        raise Refused("no_address")
    return host, port


def _post(where: tuple[str, int], path: str, body: dict, headers: dict[str, str], seconds: float) -> tuple[int, dict]:
    return _send(where, "POST", path, body, headers, seconds)


def _send(where: tuple[str, int], method: str, path: str, body: dict | None, headers: dict[str, str], seconds: float) -> tuple[int, dict]:
    """One request. No redirect is followed and no proxy is used. `Refused` when there was nobody to send it to."""
    link = http.client.HTTPConnection(*where, timeout=seconds)
    try:
        try:
            link.connect()
        except OSError:
            raise Refused("no_answer") from None
        link.request(method, path, None if body is None else json.dumps(body).encode(), {"Content-Type": "application/json", **headers})
        answer = link.getresponse()
        try:
            said = json.loads(answer.read(256 * 1024))
        except (ValueError, RecursionError):
            said = None
        return answer.status, said if isinstance(said, dict) else {}
    finally:
        link.close()


# --- the round --------------------------------------------------------------------------------------------------------


class Starter:
    def __init__(
        self, data: Path, begin: Callable[[str, str, str, Callable[[], bool], str], str] = start_role, clock: Callable[[], float] = time.time,
        end: Callable[[str], str] = stop_run,
    ):
        root = data.resolve() / "factory"
        self._folder = root / FOLDER
        self._store = DiskStore(root)
        self._begin, self._end = begin, end
        self._clock = clock
        self._signed = self._tidied = float("-inf")

    def look(self) -> None:
        if not in_place(self._folder) or not 0 <= age(self._folder / "in-use.json", self._clock()) <= IN_USE:
            return
        with _alone(self._folder) as alone:
            if not alone:
                return  # another backend of this app does it, and gives the sign of life
            self._sign()
            names = sorted(os.listdir(self._folder))
            for name in (found[1] for one in names if (found := _ASK.match(one))):
                try:
                    self._take(name)
                except Exception as error:  # noqa: BLE001 - one that cannot be handled keeps no other from its start
                    print(f"agent-harness-kit: a start could not be handled ({type(error).__name__})", file=sys.stderr, flush=True)
                self._sign()
            for name in (found[1] for one in names if (found := _STOP.match(one))):
                try:
                    self._take_stop(name)
                except Exception as error:  # noqa: BLE001
                    print(f"agent-harness-kit: a stop could not be handled ({type(error).__name__})", file=sys.stderr, flush=True)
                self._sign()
            if abs(self._clock() - self._tidied) >= TIDY_EVERY:
                self._tidied = self._clock()
                self._tidy()

    def _sign(self) -> None:
        now = self._clock()
        if abs(now - self._signed) >= BEAT:
            app_store.write_json(self._folder / "alive.json", {"at": now})
            self._signed = now

    def _take(self, name: str) -> None:
        ask, taken = place(self._folder, name, "ask"), place(self._folder, name, "taken")
        if os.path.lexists(taken):
            clear(ask)  # this run was taken before: its one start is made, or may be, and its answer is the first one's
            return
        try:
            os.rename(ask, taken)
        except FileNotFoundError:
            return  # taken back in this very moment
        clear(place(self._folder, name, "answer"))  # what stands there is no answer, or the start would not be asked for
        try:
            answer = {"id": self._start(name, taken)}
        except Refused as why:
            answer = {"code": why.code, "note": why.note[:MAX_NOTE]}
        except Exception as error:  # noqa: BLE001 - whatever it is, nobody can say that nothing began
            answer = {"code": UNSURE, "note": type(error).__name__}
        app_store.write_json(place(self._folder, name, "answer"), answer)

    def _start(self, name: str, taken: Path) -> str:
        """Look at everything an ask says, then start it. Nothing here waits: what has to wait is asked for again."""
        try:
            ask = runner.read_json(taken)
        except runner.NotInForm:
            raise Refused("bad_ask") from None
        role, model, task, good_until = (ask.get(key) for key in ("role", "model", "task", "good_until"))
        effort = ask.get("reasoning_effort", "")  # an ask of a resident process from before it was passed on names none: Kiro Crew's default
        if not all(isinstance(one, str) for one in (role, model, task, effort)) or not is_time(good_until) or len(task) > MAX_TASK:
            raise Refused("bad_ask")
        if role not in ROLES_STARTED or not MODEL_NAME.match(model) or effort not in ("", *EFFORTS) or name_of(label_of(task)) != name:
            raise Refused("bad_ask")

        def in_time() -> bool:  # not past, and no further ahead than an ask can be: then the clock went back
            return 0 < good_until - self._clock() <= GOOD_FOR + 1

        if not in_time():
            raise Refused("late")
        try:
            state = self._store.load()
        except UnreadableState:
            raise Refused("no_record") from None
        request, run = _unstarted(state).get(name, (None, None))
        if run is None or _stands_still(request) or (run.role, run.model, run.effort) != (role, model, effort):
            raise Refused("not_on_record")  # also an ask that would give a role more effort than the record says
        if _at_work(state) >= state.settings.max_parallel_runs:
            raise Refused("places")
        if sum(one.started_at > self._clock() - 3600 for each in _tracked(state) for one in each.runs if one is not run) >= STARTS_AN_HOUR:
            raise Refused("hour")
        return self._begin(role, model, task, in_time, effort)

    def _take_stop(self, name: str) -> None:
        """End the run a stop names, once the record is seen to have it as one that was given up, and write what came of it."""
        stop, stopping = place(self._folder, name, "stop"), place(self._folder, name, "stopping")
        try:
            os.rename(stop, stopping)
        except FileNotFoundError:
            return  # taken in this very moment
        clear(place(self._folder, name, "stopped"))
        run_id = ""
        try:
            run_id = self._given_up(name, stopping)
            answer = {"id": run_id, "code": self._end(run_id), "note": ""}
        except Refused as why:
            answer = {"id": run_id, "code": why.code, "note": why.note[:MAX_NOTE]}
        except Exception as error:  # noqa: BLE001 - whatever it is, nobody can say that the run was not ended
            answer = {"id": run_id, "code": UNSURE, "note": type(error).__name__}
        app_store.write_json(place(self._folder, name, "stopped"), {**answer, "at": self._clock()})
        clear(stopping)

    def _given_up(self, name: str, stopping: Path) -> str:
        """The id a stop names, when the record has that run, under that id, as one the resident process gave up on."""
        try:
            asked = runner.read_json(stopping)
        except runner.NotInForm:
            raise Refused("bad_ask") from None
        run_id = asked.get("id")
        if not isinstance(run_id, str) or not _RUN_ID.match(run_id):
            raise Refused("bad_ask")
        try:
            state = self._store.load()
        except UnreadableState:
            raise Refused("no_record") from None
        given_up = {
            name_of(runner.label(request.id, run.unit_id, run.stage, run.attempt)): run
            for request in _tracked(state) for run in request.runs if run.ref is not None and _given_up_on(request, run)
        }
        run = given_up.get(name)
        if run is None or run.ref.id != run_id:
            raise Refused("not_on_record")
        return run_id

    def _tidy(self) -> None:
        """Take away the files of starts that are settled, and of stops. Those of a run that still waits for its id stay, however old."""
        try:
            unstarted = _unstarted(self._store.load())
        except UnreadableState:
            return
        for one in os.listdir(self._folder):
            found = _LEFT.match(one)
            if found and found[1] not in unstarted and self._clock() - os.lstat(self._folder / one).st_mtime > KEEP:
                clear(self._folder / one)


def _tracked(state: FactoryState) -> tuple[Request | QaRun, ...]:
    """The requests and the QA runs: a start, a stop or a place may be of either."""
    return (*state.requests, *state.qa_runs)


def _stands_still(one: Request | QaRun) -> bool:
    """Whether nothing is started for this request or QA run: it is over, or it waits for a person."""
    return one.state in (QA_STANDS_STILL if isinstance(one, QaRun) else STANDS_STILL)


def _given_up_on(one: Request | QaRun, run: StageRun) -> bool:
    """Whether the record has this run as one the resident process gave up on: it timed out or waited too long for a person, or it
    was still starting or running when its QA run was cancelled (`resident._cancel_qa` asks to end those)."""
    return run.status in GIVEN_UP or (isinstance(one, QaRun) and one.state == "cancelled" and run.status in ("starting", "running"))


def _unstarted(state: FactoryState) -> dict[str | None, tuple[Request | QaRun, StageRun]]:
    """The runs of the requests and of the QA runs that are written down and have no id yet, by the names of their files."""
    return {
        name_of(runner.label(request.id, run.unit_id, run.stage, run.attempt)): (request, run)
        for request in _tracked(state) for run in request.runs if run.status == "starting" and run.ref is None
    }


def _at_work(state: FactoryState) -> int:
    """The runs that surely work now. Never more than the resident process counts itself, or a start it has a place for would
    wait for ever: a run of a request that stands still may be over without the record saying so."""
    return sum(run.status == "running" for request in _tracked(state) if not _stands_still(request) for run in request.runs)


@contextmanager
def _alone(folder: Path) -> Iterator[bool]:
    """Whether this is the one backend that does the starts now. The lock is the kernel's and goes with the process."""
    held = os.open(folder / ".lock", os.O_RDWR | os.O_CREAT | os.O_NOFOLLOW, 0o600)
    try:
        try:
            fcntl.flock(held, fcntl.LOCK_EX | fcntl.LOCK_NB)
        except OSError:
            yield False
        else:
            yield True
    finally:
        os.close(held)
