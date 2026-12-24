"""A copy of the fixtures as a Kiro home folder, with its clocks set around one `now`.

The fixtures under `tests/fixtures/` hold fixed dates. A test that cares about
"recent" or "40 days ago" gets a fresh copy whose file times and `updated_at`
values are written relative to the `now` it chooses, so nothing in the
repository is touched and the checkout time does not matter.
"""
from __future__ import annotations

import json
import os
import shutil
import signal
import tempfile
from contextlib import contextmanager
from pathlib import Path

FIXTURES = Path(__file__).resolve().parent / "fixtures"
DAY = 86400.0

# The moment every fixture clock is set around: 2026-12-17T12:00:00Z.
NOW = 1797508800.0

PROJECT_A = "/tmp/project-a"
PROJECT_B = "/tmp/project-b"


@contextmanager
def fixture_home(now: float = NOW):
    """Yield a temporary Kiro home built from the fixtures, with AHK_KIRO_HOME and AHK_DATA_DIR pointing at it."""
    with tempfile.TemporaryDirectory(prefix="ahk-test-") as made:
        home = Path(made).resolve() / "kiro"
        shutil.copytree(FIXTURES / "agents", home / "agents")
        shutil.copytree(FIXTURES / "crew", home / "crew")
        data = Path(made).resolve() / "data"
        data.mkdir()
        set_clocks(home, now)
        before = {key: os.environ.get(key) for key in ("AHK_KIRO_HOME", "AHK_DATA_DIR", "KIRO_HOME")}
        os.environ["AHK_KIRO_HOME"] = str(home)
        os.environ["AHK_DATA_DIR"] = str(data)
        os.environ.pop("KIRO_HOME", None)  # whatever the machine running the tests has; a test that wants one sets it
        try:
            yield home
        finally:
            for key, value in before.items():
                if value is None:
                    os.environ.pop(key, None)
                else:
                    os.environ[key] = value


@contextmanager
def at_most(seconds: float = 5):
    """Fail when what runs inside takes longer, instead of waiting for ever as on a pipe nobody writes to.

    It is an AssertionError: the code under test takes a TimeoutError, which is an OSError, for a file it cannot read.
    """
    def late(*_):
        raise AssertionError(f"still waiting after {seconds} seconds")

    before = signal.signal(signal.SIGALRM, late)
    signal.setitimer(signal.ITIMER_REAL, seconds)
    try:
        yield
    finally:
        signal.setitimer(signal.ITIMER_REAL, 0)
        signal.signal(signal.SIGALRM, before)


def set_clocks(home: Path, now: float) -> None:
    """Chat A is in a turn right now; chat B last moved 40 days ago; subagent aaaa runs now; bbbb finished an hour ago."""
    sessions = home / "crew" / "sessions"
    os.utime(sessions / "dashboard_chat-1-100.jsonl", (now - 60, now - 60))
    os.utime(sessions / "dashboard_chat-2-200.jsonl", (now - 40 * DAY, now - 40 * DAY))
    os.utime(sessions / "subagent_aaaa.jsonl", (now - 30, now - 30))
    os.utime(sessions / "subagent_bbbb.jsonl", (now - 3000, now - 3000))
    _rewrite_state(home / "crew" / "subagents" / "aaaa" / "state.json", started=now - 100, updated_at=now - 30)
    _rewrite_state(home / "crew" / "subagents" / "bbbb" / "state.json", started=now - 3600, updated_at=now - 3000)


def _rewrite_state(path: Path, **fields: float) -> None:
    state = json.loads(path.read_text(encoding="utf-8"))
    state.update(fields)
    path.write_text(json.dumps(state), encoding="utf-8")


def never_alive(_pid: int) -> bool:
    return False


def always_alive(_pid: int) -> bool:
    return True
