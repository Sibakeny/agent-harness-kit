"""A press or a state that somebody forged where an earlier version kept them brings about nothing: only `record/` counts.

`app.json` closes `record/` to agents, and Kiro Crew does the closing. These tests cannot show that it does. They show the
other half: a file in the old place is nobody's press and no state, and the ways from there into `record/` (an earlier
version's files, its lock, a link, the lines of the README that move the old record) take in nothing by themselves. They do
not speak of the clone and the worktrees, where roles write and the factory runs git (`docs/factory.md` section 11).
"""
from __future__ import annotations

import contextlib
import dataclasses
import fcntl
import io
import json
import os
import re
import shutil
import subprocess
import tempfile
import unittest
from pathlib import Path
from unittest import mock

import backend_path
from factory_sample import SETTINGS
from test_factory_resident import REPO, T0, WHOLE_WAY, World

from factory import resident
from factory.disk_store import DiskStore
from factory.model import Action, Outcome, empty_state, to_json
from factory.store import RECORD

CLOSED = [Path(folder).name for folder in json.loads((backend_path.ROOT / "app.json").read_text(encoding="utf-8"))["agentReadOnlyDirs"]]


def put(path: Path, value) -> None:
    path.parent.mkdir(parents=True, exist_ok=True)
    path.write_text(json.dumps(to_json(value)), encoding="utf-8")


class Kept(World):
    """The world over the store on disk, and somebody who can write files in it."""

    def __init__(self, case: unittest.TestCase):
        super().__init__(case)
        self.store = DiskStore(self.root)
        self.store.save(dataclasses.replace(empty_state(), revision=1, settings=self.settings))
        self.start()

    def forge(self, place: Path, number: int, kind: str, request_id: str | None = None, **data) -> None:
        put(place / "inbox" / f"act-{number:012x}.json", Action(f"act-{number:012x}", kind, self.now, "owner", request_id, data))

    def ticks(self, count: int) -> None:
        for _ in range(count):
            self.tick()

    @property
    def merged(self) -> int:
        return sum(pull.merged_sha is not None for pull in self.hub.prs.values())


class BesideTheRecordTests(unittest.TestCase):
    def test_the_place_beside_the_record_is_open_and_the_record_is_closed(self):
        self.assertIn(RECORD, CLOSED)
        world = Kept(self)
        lease = resident.Lease(world.root)
        self.assertTrue(lease.take())
        self.addCleanup(lease.release)
        lease.beat(world.now)
        world.press("create", title="T", body="B")
        world.until_state("awaiting_approval")
        # What the roles write in is the only thing outside: a file of the record that moves out shows here.
        self.assertEqual(set(os.listdir(world.root)) - set(CLOSED), {"requests"})
        self.assertEqual(set(os.listdir(world.root / RECORD)), {".lock", "inbox", "lease.json", "lease.lock", "requests", "settled", "state.json"})

    def test_a_request_and_an_approval_somebody_left_there_start_no_role_and_merge_nothing(self):
        for place, states, runs, merged in ((".", [], 0, 0), (RECORD, ["done"], len(WHOLE_WAY), 2)):
            # The second round is the same files in the closed folder. There they count: only the closing keeps them out.
            with self.subTest(place):
                world = Kept(self)
                world.forge(world.root / place, 0xA1, "create", title="FORGED", body="B")
                world.ticks(20)
                for request in world.store.load().requests:
                    world.forge(world.root / place, 0xA2, "approve", request.id, plan_hash=request.plan_hash)
                world.ticks(60)
                self.assertEqual([request.state for request in world.store.load().requests], states)
                self.assertEqual((len(world.host.runs), world.merged), (runs, merged))

    def test_no_press_of_any_kind_counts_there_for_a_request_that_waits(self):
        world = Kept(self)
        world.press("create", title="T", body="B")
        world.until_state("awaiting_approval")
        before, runs = world.request, len(world.host.runs)
        for number, kind, request_id, data in (
            (0xB1, "approve", before.id, {"plan_hash": before.plan_hash}), (0xB2, "resume", before.id, {}), (0xB3, "cancel", before.id, {}),
            (0xB4, "settings", None, {"settings": to_json(dataclasses.replace(world.settings, cost_ceiling_usd=999))}), (0xB5, "create", None, {"title": "F", "body": "B"}),
        ):
            world.forge(world.root, number, kind, request_id, **data)
        world.ticks(20)
        self.assertEqual((world.store.load().requests, len(world.host.runs), world.merged), ((before,), runs, 0))
        self.assertEqual(world.store.load().settings, world.settings)

    def test_a_state_somebody_wrote_there_is_not_the_factorys(self):
        for place, more_runs in ((".", False), (RECORD, True)):
            with self.subTest(place):
                world = Kept(self)
                world.press("create", title="T", body="B")
                world.until_state("awaiting_approval")
                runs = len(world.host.runs)
                state = world.store.load()
                forged = dataclasses.replace(state.requests[0], state="intake", state_since=world.now)
                put(world.root / place / "state.json", dataclasses.replace(state, requests=(forged,)))
                world.ticks(5)
                self.assertEqual(len(world.host.runs) > runs, more_runs)
                self.assertEqual(world.request.plan_hash == state.requests[0].plan_hash and world.request.state == "awaiting_approval", not more_runs)

    def test_an_outcome_somebody_wrote_there_swallows_no_press(self):
        for place, state in ((".", "cancelled"), (RECORD, "awaiting_approval")):
            with self.subTest(place):
                world = Kept(self)
                world.press("create", title="T", body="B")
                world.until_state("awaiting_approval")
                pressed = world.press("cancel", world.request.id)
                put(world.root / place / "settled" / f"{pressed}.json", Outcome(pressed, world.now, True, world.request.id, "taken"))
                world.ticks(2)
                self.assertEqual(world.request.state, state)


class StartTests(unittest.TestCase):
    """`main` over the real store. GitHub answers with nothing, and the ticks are left out."""

    def setUp(self):
        self.data = Path(self.enterContext(tempfile.TemporaryDirectory())).resolve()
        self.root = self.data / "factory"
        self.record = self.root / RECORD
        self.ran = self.enterContext(mock.patch.object(resident, "run"))
        self.enterContext(mock.patch("factory.github.run_gh", lambda args, stdin, env, folder: (0, b"[[]]", b"")))
        self.enterContext(mock.patch.object(resident.shutil, "which", return_value="/there"))
        environ = self.enterContext(mock.patch.dict(os.environ))
        environ.pop("KIROCREW_SESSION_KEY", None)

    def start(self) -> tuple[int, list[str]]:
        """The number it ends with, and what it said."""
        with mock.patch("sys.stderr", io.StringIO()) as said:
            code = resident.main(["--data", str(self.data), "--repo", REPO])
        return code, [line.partition(" ")[2] for line in said.getvalue().splitlines()]

    def state(self, place: Path, ceiling: float) -> bytes:
        put(place / "state.json", dataclasses.replace(empty_state(), revision=7, settings=dataclasses.replace(SETTINGS, repo=REPO, cost_ceiling_usd=ceiling)))
        return (place / "state.json").read_bytes()

    def test_a_record_only_where_it_used_to_be_is_not_taken_in(self):
        old = self.state(self.root, 11)
        code, (line,) = self.start()
        self.assertEqual((code, self.ran.called), (2, False))
        self.assertRegex(line, r"\Acannot start: factory/state\.json .* take it away\Z")  # whole, not cut
        self.assertIn(f"\n### {line.split(chr(34))[1]}\n", (backend_path.ROOT / "README.md").read_text(encoding="utf-8"))
        self.assertEqual((self.root / "state.json").read_bytes(), old)
        self.assertEqual(os.listdir(self.record), ["lease.lock"])

    def test_with_both_the_one_in_the_closed_folder_counts_and_a_line_says_so(self):
        old = self.state(self.root, 11)
        self.state(self.record, 22)
        code, said = self.start()
        self.assertEqual((code, said), (0, ["factory/state.json is not read: the record is in factory/record", f"working on {REPO}", "stopped"]))
        process = self.ran.call_args.args[0]
        self.assertEqual(process.store.load().settings.cost_ceiling_usd, 22)
        self.assertEqual((self.root / "state.json").read_bytes(), old)

    def test_a_factory_that_never_ran_starts_and_says_nothing_of_a_move(self):
        self.record.mkdir(parents=True)  # Kiro Crew makes it on Linux: the folder alone is no record
        self.assertEqual(self.start(), (0, [f"working on {REPO}", "stopped"]))
        self.assertEqual(self.start(), (0, [f"working on {REPO}", "stopped"]))
        self.assertFalse((self.root / "state.json").exists())

    def test_a_start_closes_the_factorys_folder_and_the_records_to_other_accounts(self):
        self.addCleanup(os.umask, os.umask(0o022))
        for name, make in {"none there": lambda: None, "open ones": lambda: [folder.chmod(0o755) for folder in (self.root, self.record)]}.items():
            with self.subTest(name):
                make()
                lease = resident.Lease(self.root)  # the first thing a start does there, before the store writes anything
                self.assertTrue(lease.take())
                lease.release()
                self.assertEqual([folder.stat().st_mode & 0o777 for folder in (self.root, self.record)], [0o700, 0o700])

    def test_an_earlier_version_that_still_runs_is_not_joined_by_this_one(self):
        self.state(self.root, 11)
        with open(self.root / "lease.lock", "a", encoding="utf-8") as earlier:  # as the earlier version takes it
            fcntl.flock(earlier, fcntl.LOCK_EX | fcntl.LOCK_NB)
            code, said = self.start()  # and nothing of the record, which that one still writes: the lock is looked at first
            self.assertEqual((code, said), (1, ["another resident process works on this data folder; this one ends"]))
        self.assertFalse(self.ran.called)
        self.assertEqual(self.start()[0], 2)  # it has ended, and this one had let go of its own lock

    def test_an_earlier_version_does_not_join_this_one(self):
        self.root.mkdir()
        old = self.root / "lease.lock"
        old.touch()
        lease = resident.Lease(self.root)
        self.assertTrue(lease.take())
        with open(old, "a", encoding="utf-8") as earlier:
            with self.assertRaises(BlockingIOError):
                fcntl.flock(earlier, fcntl.LOCK_EX | fcntl.LOCK_NB)
            lease.release()
            fcntl.flock(earlier, fcntl.LOCK_EX | fcntl.LOCK_NB)

    def test_what_is_no_lock_in_the_old_place_stops_nothing_and_none_is_made_there(self):
        self.root.mkdir()
        old, elsewhere = self.root / "lease.lock", self.data / "elsewhere"
        for name, make in {"nothing": lambda: None, "a pipe": lambda: os.mkfifo(old), "a link to nowhere": lambda: old.symlink_to(elsewhere), "a folder": old.mkdir}.items():
            with self.subTest(name):
                make()
                there = os.path.lexists(old)
                lease = resident.Lease(self.root)
                self.assertTrue(lease.take())
                lease.release()
                self.assertEqual((os.path.lexists(old), elsewhere.exists()), (there, False))
                with contextlib.suppress(FileNotFoundError):
                    old.rmdir() if old.is_dir() else old.unlink()

    def test_a_link_in_the_place_of_the_record_is_not_followed(self):
        away = self.data / "away"
        self.state(away, 99)
        before = sorted(os.listdir(away))
        self.root.mkdir()
        for target in (away, self.data / "nowhere"):
            with self.subTest(target.name):
                self.record.symlink_to(target)
                code, (line,) = self.start()
                self.assertEqual((code, self.ran.called), (2, False))
                self.assertIn("is a link", line)
                self.record.unlink()
        self.assertEqual((sorted(os.listdir(away)), os.listdir(self.root)), (before, []))

    def test_a_link_in_the_place_of_its_lock_is_said_in_one_line_and_a_pipe_is_not_waited_for(self):
        self.record.mkdir(parents=True)
        lock, elsewhere = self.record / "lease.lock", self.data / "elsewhere"
        lock.symlink_to(elsewhere)
        code, (line,) = self.start()
        self.assertEqual((code, self.ran.called, elsewhere.exists()), (2, False, False))
        self.assertIn("cannot start: the factory's record cannot be written", line)
        lock.unlink()
        os.mkfifo(lock)
        self.assertIn(self.start()[0], (0, 2))  # Linux locks a pipe like a file, macOS locks none

    @unittest.skipIf(os.geteuid() == 0, "needs file permissions that bind")
    def test_where_the_record_cannot_be_written_one_line_says_so(self):
        """What a shell in an agent's sandbox meets when it takes the session's name out of the environment."""
        self.record.mkdir(parents=True)
        self.record.chmod(0o500)
        self.addCleanup(self.record.chmod, 0o700)
        with mock.patch.object(resident, "_private"):  # the sandbox lets it change no permission
            code, (line,) = self.start()
        self.assertEqual((code, self.ran.called), (2, False))
        self.assertIn("cannot start: the factory's record cannot be written (Permission denied)", line)


class MoveTests(unittest.TestCase):
    """The lines the README gives to move the old record, run as they stand there, in a made-up home."""

    LINES = re.search(r"^ *```bash\n((?:(?!```).)*mv state\.json.*?)^ *```$", (backend_path.ROOT / "README.md").read_text(encoding="utf-8"), re.S | re.M)[1]
    SHELLS = [shell for shell in ("bash", "zsh", "dash") if shutil.which(shell)]

    def setUp(self):
        self.home = Path(self.enterContext(tempfile.TemporaryDirectory())).resolve()
        self.root = self.home / ".kiro/crew/apps/agent-harness-kit/data/factory"
        self.record = self.root / RECORD
        self.old = self.root / "state.json"

    def fresh(self) -> None:
        shutil.rmtree(self.root, ignore_errors=True)
        self.root.mkdir(parents=True)
        self.old.write_text("OLD", encoding="utf-8")

    def move(self, shell: str) -> tuple[bool, str]:
        done = subprocess.run([shell, "-c", self.LINES], env={"HOME": str(self.home), "PATH": "/usr/bin:/bin"}, capture_output=True, text=True, timeout=30, check=False)
        return done.returncode == 0, done.stdout + done.stderr

    def test_the_record_is_moved_and_is_the_one_the_store_reads(self):
        for shell in self.SHELLS:
            for name, make in {
                "nothing else": lambda: None,
                "a start that was refused, and Kiro Crew's empty folders": lambda: [(self.root / "starts").mkdir(), self.record.mkdir(), (self.record / "lease.lock").touch(), (self.record / ".lock").touch()],
                "what the earlier version left": lambda: [(self.root / "inbox").mkdir(), (self.root / "settled").mkdir(), (self.root / "lease.lock").touch(), (self.root / "requests").mkdir()],
            }.items():
                with self.subTest(name, shell=shell):
                    self.fresh()
                    make()
                    put(self.old, dataclasses.replace(empty_state(), revision=3))
                    moved, said = self.move(shell)
                    self.assertTrue(moved, said)
                    self.assertFalse(self.old.exists())
                    self.assertEqual(DiskStore(self.root).load().revision, 3)
                    self.assertFalse(self.move(shell)[0])  # a second time there is nothing to move, and nothing is lost
                    self.assertEqual(DiskStore(self.root).load().revision, 3)

    def test_nothing_is_moved_when_something_was_put_there_first(self):
        away = self.home / "away"
        away.mkdir()
        starts = self.root / "starts"
        plants = {
            "a state": lambda: put(self.record / "state.json", "PLANTED"),
            "a press": lambda: put(self.record / "inbox/act-0000000000aa.json", "PLANTED"),
            "an empty inbox": lambda: (self.record / "inbox").mkdir(parents=True),
            "an outcome": lambda: put(self.record / "settled/act-0000000000aa.json", "PLANTED"),
            "a folder for the state": lambda: (self.record / "state.json").mkdir(parents=True),
            "a link for the state": lambda: [self.record.mkdir(), (self.record / "state.json").symlink_to(away / "x")],
            "a link for the lock": lambda: [self.record.mkdir(), (self.record / "lease.lock").symlink_to(away / "x")],
            "a folder with a lock's name": lambda: (self.record / ".lock").mkdir(parents=True),
            "a link for the folder": lambda: self.record.symlink_to(away),
            "a link to nowhere for the folder": lambda: self.record.symlink_to(self.home / "nowhere"),
            "a file for the folder": lambda: self.record.write_text("x"),
            "an answer to a start": lambda: put(starts / "req-0123456789ab.-.intake.1.answer.json", "PLANTED"),
            "a link for the starts": lambda: starts.symlink_to(away),
        }
        for shell in self.SHELLS:
            for name, plant in plants.items():
                with self.subTest(name, shell=shell):
                    self.fresh()
                    plant()
                    moved, said = self.move(shell)
                    self.assertFalse(moved, said)
                    self.assertTrue(said.strip())
                    self.assertEqual((self.old.read_text(encoding="utf-8"), os.listdir(away)), ("OLD", []))

    def test_an_old_record_that_is_no_file_of_its_own_is_not_moved(self):
        """A link, or a second name for the same file, would leave a way into the closed folder."""
        mine = self.home / "mine.json"
        for shell in self.SHELLS:
            for name, make in {"a link": lambda: [mine.write_text("X"), self.old.unlink(), self.old.symlink_to(mine)], "a second name": lambda: os.link(self.old, mine), "none": self.old.unlink}.items():
                with self.subTest(name, shell=shell):
                    self.fresh()
                    make()
                    moved, said = self.move(shell)
                    self.assertFalse(moved, said)
                    self.assertFalse((self.record / "state.json").exists())
                    mine.unlink(missing_ok=True)


if __name__ == "__main__":
    unittest.main()
