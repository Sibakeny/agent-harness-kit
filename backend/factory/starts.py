"""The second way to start a role: the resident process asks for it, and the app's backend does it.

    python3 -m factory.resident --data <app>/data --repo owner/name --start-with app

`AppLauncher` stands in for `SpawnLauncher` then. Only the start is another one: how the runs stand, what they
answered and the machine's approval mode are read as before. The backend's half is `starter.py`. The two meet in
`<data>/factory/starts/`, and neither writes there while this way is not in use, whoever made the folder.

    in-use.json         the resident process's sign that it starts roles this way, given with every tick and every start.
                        Without a fresh one the backend writes nothing and starts nothing
    alive.json          the backend's sign of life. When it is old, nothing is asked
    <name>.ask.json     one start the resident process asks for: role, model, reasoning effort, task, and until when it counts
    <name>.taken.json   the same file once the backend took it. What was taken is never started again
    <name>.answer.json  what came of it: the id of the run, or a code of `PASSES` or `REFUSED` with what Kiro Crew said

`<name>` is the label of the run, written so that it can be a file's name. An ask is taken, or taken back, by renaming
it, and only one of the two can succeed. So the resident process knows of every ask it stops waiting for either that
nothing began, or that something may have.

What is in the folder is read as what it is, a file somebody may have put there: a plain file, of a bounded size, with
the form below. No sentence of it is repeated as the factory's own: a reason travels as a code, and what Kiro Crew said as
a note, which the resident process redacts like every other.
"""
from __future__ import annotations

import math
import os
import re
import shutil
import time
from collections.abc import Callable
from dataclasses import dataclass
from pathlib import Path

import store as app_store

from .model import EFFORTS, MODEL_NAME, STAGES
from .runner import Board, Busy, Execute, NotInForm, NotStarted, SpawnLauncher, Unsure, read_json
from .worktree import in_place

FOLDER = "starts"
ROLES_STARTED = tuple(dict.fromkeys(stage["role"] for stage in STAGES.values()))  # the ten that do the stages; `ahk-crew` does none
WAIT = 15.0  # seconds the resident process waits for the word on a start before it takes the ask back
LOOK_EVERY = 0.5
GOOD_FOR = 45.0  # seconds an ask counts. Less than `resident.START_GRACE`, after which the stage may be started once more
SILENT = 30.0  # seconds after which the backend's sign of life is old
IN_USE = 7200.0  # seconds the resident process's sign counts: twice the longest time between two ticks a person can set

# Nothing began, and the reason passes by itself: no failure, and the stage is due again in the next tick.
PASSES = {
    "busy": "Kiro Crew takes no start just now",
    "places": "as many roles work already as the settings allow",
    "hour": "the most starts the app makes in an hour are made",
    "late": "the app's backend came to the start too late",
    "no_answer": "Kiro Crew does not answer the app's backend",
}
# Nothing began, and somebody has to look at it.
REFUSED = {
    "bad_ask": "the app's backend could not use what it was asked to start",
    "no_record": "the app's backend cannot read the factory's record: it and the resident process have to be of the same version",
    "not_on_record": "the factory's record has no such run that waits for its start",
    "no_address": "Kiro Crew did not give the app's backend what it needs to start a role: turn the app off and on",
    "no_token": "Kiro Crew does not take the app's backend for the app: turn the app off and on",
    "no_permission": "Kiro Crew does not let the app start roles: its version may not, or the new permission is not approved on the app's page",
    "refused": "Kiro Crew refused to start the role",
}
UNSURE = "unsure"  # it may have begun

_LABEL = re.compile(r"Factory run: (req-[0-9a-f]{12})/(-|u[1-9][0-9]?)/([a-z_]{1,40})/([1-9][0-9]?)\Z")
_RUN_ID = re.compile(r"[0-9a-f]{16}\Z")


def name_of(label: str) -> str | None:
    """A run's label as the name its files have, such as `req-0123456789ab.u1.implement.2`; None for what is no label."""
    found = _LABEL.match(label)
    return ".".join(found.groups()) if found else None


def label_of(task: str) -> str:
    """The first line of a task: what the run is found by."""
    return task.split("\n", 1)[0]


def place(folder: Path, name: str, what: str) -> Path:
    return folder / f"{name}.{what}.json"


@dataclass(frozen=True)
class Answer:
    run_id: str | None
    code: str = ""
    note: str = ""


class AppLauncher(SpawnLauncher):
    start_with = "app"
    approves_tools = True
    takes_effort = True  # `/api/spawn` takes `reasoning_effort`; the ask carries it to the backend

    def __init__(
        self, root: Path, run: Execute | None = None, records: Path | None = None, alive: Callable[[int], bool] | None = None,
        clock: Callable[[], float] = time.time, sleep: Callable[[float], None] = time.sleep,
    ):
        super().__init__(run, records, alive)
        self._starts = root.resolve() / FOLDER
        self._clock, self._sleep = clock, sleep
        self._mode = ""
        try:
            self._say_in_use()  # now, not at the first start: the backend gives its sign of life once it sees this one
        except NotStarted:
            pass  # said when a role is to start

    def board(self) -> Board:
        try:
            self._say_in_use()  # here, because the board is read once in every tick
        except NotStarted:
            pass  # said when a role is to start
        return super().board()

    def approval_mode(self) -> str:
        self._mode = super().approval_mode()
        return self._mode

    def start(self, role: str, model: str, task: str, effort: str = "") -> str:
        name = name_of(label_of(task))
        if name is None or role not in ROLES_STARTED or not MODEL_NAME.match(model) or effort not in ("", *EFFORTS):
            raise NotStarted("the role, the model or the effort has no usable name")
        if self._mode != "auto":  # a run started this way has every tool approved, whatever the machine is set to
            raise Busy("the approval mode of this machine could not be read, or is not auto any more")
        self._say_in_use()
        answer = self._answer(name)
        if answer is not None and answer.code in PASSES:  # of the try before this one, and nothing began then
            clear(place(self._starts, name, "taken"))
            clear(place(self._starts, name, "answer"))
            answer = None
        if answer is None:
            if os.path.lexists(place(self._starts, name, "taken")):
                raise Unsure("the app's backend took this start before")
            answer = self._ask(name, role, model, task, effort)
        return self._outcome(answer)

    def came_of(self, label: str) -> str | None:
        name = name_of(label)
        if name is None or not in_place(self._starts):
            return None
        answer = self._answer(name)
        if answer is None and self._take_back(name):
            raise Busy("the process that asked for the start ended before it was made")
        return None if answer is None or answer.code == UNSURE else self._outcome(answer)

    def _say_in_use(self) -> None:
        if not in_place(self._starts):
            raise NotStarted(f"the folder `{FOLDER}` for the starts is a link, or behind one")
        try:
            self._starts.mkdir(mode=0o700, parents=True, exist_ok=True)
            app_store.write_json(self._starts / "in-use.json", {"at": self._clock()})
        except OSError as error:
            raise NotStarted(f"the folder `{FOLDER}` for the starts could not be made or written in", error.strerror or "") from None

    def _ask(self, name: str, role: str, model: str, task: str, effort: str) -> Answer:
        if not self._backend_lives():
            raise Busy("the app's backend gives no sign of life: Kiro Crew does not run, or the app is turned off or is an older version")
        try:
            # Written beside its place and renamed into it, so the backend never sees half an ask.
            app_store.write_json(
                place(self._starts, name, "ask"), {"role": role, "model": model, "reasoning_effort": effort, "task": task, "good_until": self._clock() + GOOD_FOR},
            )
        except OSError as error:
            raise NotStarted("the start could not be written down for the app's backend", error.strerror or "") from None
        for _ in range(round(WAIT / LOOK_EVERY)):
            answer = self._answer(name)
            if answer is not None:
                return answer
            self._sleep(LOOK_EVERY)
        if self._take_back(name):
            raise Busy("the app's backend did not take the start in time")
        answer = self._answer(name)  # it may have come in the last moment
        if answer is None:
            raise Unsure("the app's backend took the start and has not said yet what came of it")
        return answer

    def _take_back(self, name: str) -> bool:
        """Whether an ask was still there and is not any more: then nothing began, and nothing will."""
        back = place(self._starts, name, "withdrawn")
        try:
            os.rename(place(self._starts, name, "ask"), back)
        except OSError:  # the backend was first, or there is none
            return False
        clear(back)
        return True

    def _backend_lives(self) -> bool:
        return abs(age(self._starts / "alive.json", self._clock())) <= SILENT  # one from the future is as good as none: the clock went back

    def _answer(self, name: str) -> Answer | None:
        """What the backend wrote back. What has not the form of an answer is none: the board says then whether the run is there."""
        try:
            data = read_json(place(self._starts, name, "answer"))
        except NotInForm:
            return None
        run_id, code, note = data.get("id"), data.get("code"), data.get("note")
        if isinstance(run_id, str) and _RUN_ID.match(run_id):
            return Answer(run_id)
        if isinstance(code, str) and (code in PASSES or code in REFUSED or code == UNSURE):
            return Answer(None, code, note if isinstance(note, str) else "")
        return None

    @staticmethod
    def _outcome(answer: Answer) -> str:
        if answer.run_id is not None:
            return answer.run_id
        if answer.code in PASSES:
            raise Busy(": ".join(filter(None, (PASSES[answer.code], answer.note))))
        if answer.code in REFUSED:
            raise NotStarted(REFUSED[answer.code], answer.note)
        raise Unsure(answer.note)


def age(sign: Path, now: float) -> float:
    """The seconds since `alive.json` or `in-use.json` was given: less than none for one from the future, endless for none."""
    try:
        at = read_json(sign).get("at")
    except NotInForm:
        return math.inf
    return now - at if is_time(at) else math.inf


def clear(path: Path) -> None:
    """Empty one of the folder's places, whatever somebody put there."""
    if path.is_dir() and not path.is_symlink():
        shutil.rmtree(path)
    else:
        path.unlink(missing_ok=True)


def is_time(value: object) -> bool:
    return isinstance(value, (int, float)) and not isinstance(value, bool) and 0 <= value < 1e12
