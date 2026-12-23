"""The store interface, and the in-memory fake every real store has to behave like.

Two programs share the store. The resident process is the only one that
writes the state (`save`); the backend writes the person's actions (`post`)
and reads everything. `tests/factory_contract.py` is the contract: the fake
here passes it, and the store on disk (`disk_store.py`, another part) has to
pass the same tests unchanged.

Rules every store keeps:

- `load` answers the whole state, the last one `save` finished; a store that
  was never written answers `model.empty_state()`.
- `save` takes a state whose `revision` is the stored one plus one and stores
  it whole; any other revision is `StaleState` and nothing changes. So a
  writer always reads, changes, bumps and saves, and a second writer loses.
- `post` keeps an action until `settle` names it; `inbox` lists the unsettled
  ones oldest first. Posting an action whose id is already known is
  `DuplicateAction`, so a page that retries does not ask twice.
- `settle` moves an action out of the inbox with its outcome; `outcomes`
  lists the settled ones newest first, at most `KEEP_OUTCOMES`. An action or
  outcome that is there and cannot be read just now is an `OSError`; with
  `skip_unreadable`, `outcomes` leaves such an outcome out instead.
"""
from __future__ import annotations

import threading

from .model import Action, FactoryState, Outcome, empty_state

KEEP_OUTCOMES = 200

# The folder, in the factory's own, of all that says what a person asked for (the state, the actions, their outcomes and the
# locks) and of what the factory writes itself about a request and goes by later (`requests/<id>/` in it). `app.json` closes it to agents (`agentReadOnlyDirs`), so nothing that a role has to write may go in here.
RECORD = "record"


class StaleState(Exception):
    """The state given to `save` is not the stored revision plus one: someone else saved first, or the caller did not load."""


class DuplicateAction(Exception):
    """An action with this id was posted before."""


class UnknownAction(Exception):
    """`settle` named an action that is not in the inbox."""


class Store:
    """What a store does. A class and not a Protocol, so a real store can subclass it and get `NotImplementedError` for what it forgot."""

    def load(self) -> FactoryState:
        raise NotImplementedError

    def save(self, state: FactoryState) -> None:
        raise NotImplementedError

    def post(self, action: Action) -> None:
        raise NotImplementedError

    def inbox(self) -> list[Action]:
        raise NotImplementedError

    def settle(self, outcome: Outcome) -> None:
        raise NotImplementedError

    def outcomes(self, skip_unreadable: bool = False) -> list[Outcome]:
        raise NotImplementedError


class MemoryStore(Store):
    """The fake: the same rules, in memory. Thread-safe, because the resident process and tests may use threads."""

    def __init__(self, state: FactoryState | None = None):
        self._state = state if state is not None else empty_state()
        self._inbox: dict[str, Action] = {}
        self._outcomes: list[Outcome] = []
        self._lock = threading.Lock()

    def load(self) -> FactoryState:
        with self._lock:
            return self._state

    def save(self, state: FactoryState) -> None:
        with self._lock:
            if state.revision != self._state.revision + 1:
                raise StaleState(f"stored revision is {self._state.revision}; got {state.revision}")
            self._state = state

    def post(self, action: Action) -> None:
        with self._lock:
            if action.id in self._inbox or any(outcome.action_id == action.id for outcome in self._outcomes):
                raise DuplicateAction(action.id)
            self._inbox[action.id] = action

    def inbox(self) -> list[Action]:
        with self._lock:
            return sorted(self._inbox.values(), key=lambda action: (action.at, action.id))

    def settle(self, outcome: Outcome) -> None:
        with self._lock:
            if outcome.action_id not in self._inbox:
                raise UnknownAction(outcome.action_id)
            del self._inbox[outcome.action_id]
            self._outcomes.insert(0, outcome)
            del self._outcomes[KEEP_OUTCOMES:]

    def outcomes(self, skip_unreadable: bool = False) -> list[Outcome]:
        with self._lock:
            return list(self._outcomes)
