"""The store on disk: the contract every store passes, then what only files can get wrong.

Damaged and foreign files, a program that dies in the middle of a write, and two programs at once. The last two run
real processes, because one process cannot show that a rename or a lock holds between two.
"""
import contextlib
import dataclasses
import errno
import io
import json
import os
import signal
import stat
import subprocess
import sys
import tempfile
import time
import unittest
from pathlib import Path
from unittest import mock

import backend_path
import factory_sample as sample
from factory_contract import StoreContract

from factory import disk_store
from factory import store as factory_store
from factory.model import Action, Malformed, Outcome, QaWait, empty_state

OTHER_PROGRAM = """
import dataclasses, sys, time
sys.path[:0] = sys.argv[1:3]
import factory_sample as sample
from factory import disk_store, store
from factory.model import Action, Outcome

store_, job, count = disk_store.DiskStore(sys.argv[3]), sys.argv[4], int(sys.argv[5])
wins = 0
if job == "save":  # every revision once, each with its own cursor and number of requests
    requests = sample.sample_state().requests
    for revision in range(store_.load().revision + 1, count + 1):
        store_.save(dataclasses.replace(sample.sample_state(), revision=revision, cursor={"n": revision}, requests=requests[: revision % 3]))
elif job == "race":  # saves on top of whatever it reads, against another program doing the same
    while (state := store_.load()).revision < count:
        try:
            store_.save(dataclasses.replace(state, revision=state.revision + 1))
            wins += 1
        except store.StaleState:
            pass
elif job == "post":
    for n in range(count):
        try:
            store_.post(Action(f"act-{n:012x}", "settings", sample.T0 + n, "owner-1", None, {}))
            wins += 1
        except store.DuplicateAction:
            pass
elif job == "settle":
    while wins < count:
        for action in store_.inbox():
            store_.settle(Outcome(action.id, action.at, True, None, "taken"))
            wins += 1
print(wins)
"""


def approve(number: int = 0xBB, at: float = sample.T0) -> Action:
    return Action(f"act-{number:012x}", "approve", at, "owner-1", "req-0123456789ab", {"plan_hash": sample.PLAN_HASH})


def taken(action: Action, at: float = sample.T0 + 1) -> Outcome:
    return Outcome(action.id, at, True, action.request_id, "taken")


class Folder(unittest.TestCase):
    def setUp(self):
        made = tempfile.TemporaryDirectory(prefix="ahk-test-")
        self.addCleanup(made.cleanup)
        self.root = Path(made.name).resolve() / "data" / "factory"
        self.folder = self.root / factory_store.RECORD
        self.store = disk_store.DiskStore(self.root)
        # Waiting for the disk takes some milliseconds each time; ToDiskTest and the other programs below do wait.
        quick = mock.patch.object(disk_store.app_files, "_flush")
        self.flushed = quick.start()
        self.addCleanup(quick.stop)

    def again(self) -> disk_store.DiskStore:
        """The same folder after a restart: nothing remembered."""
        return disk_store.DiskStore(self.root)

    def put(self, name: str, content: str | bytes) -> Path:
        path = self.folder / name
        path.parent.mkdir(parents=True, exist_ok=True)
        path.write_bytes(content if isinstance(content, bytes) else content.encode("utf-8"))
        return path


class DiskStoreTest(StoreContract, Folder):
    def make_store(self):
        return self.store


class StateFileTest(Folder):
    def test_reading_a_factory_that_never_ran_makes_no_folder(self):
        self.assertEqual((self.store.load(), self.store.inbox(), self.store.outcomes()), (empty_state(), [], []))
        self.assertFalse(self.folder.exists())

    def test_a_state_file_that_cannot_be_read_is_not_a_factory_that_never_ran(self):
        self.store.save(dataclasses.replace(sample.sample_state(), revision=1))
        whole = (self.folder / "state.json").read_bytes()
        newer = json.dumps({**json.loads(whole), "version": 2, "new": 1})
        cases = {"empty": b"", "cut short": whole[: len(whole) // 2], "not JSON": b"hello", "not text": b"\xff\xfe\x00", "a list": b"[]", "null": b"null",
                 "NaN": whole.replace(b'"last_event_id": 9001', b'"last_event_id": NaN'), "very deep": b"[" * 200000, "newer": newer, "a key too few": b'{"version": 1}'}
        for name, content in cases.items():
            with self.subTest(name):
                self.put("state.json", content)
                for store in (self.store, self.again()):
                    with self.assertRaises(disk_store.UnreadableState):
                        store.load()
                with self.assertRaises(disk_store.UnreadableState):  # and nobody writes a new state over the one to rescue
                    self.store.save(dataclasses.replace(empty_state(), revision=1))
                self.assertEqual((self.folder / "state.json").read_bytes(), content if isinstance(content, bytes) else content.encode())
        with self.assertRaisesRegex(disk_store.UnreadableState, "version 2, and this app reads version 1"):
            self.put("state.json", newer)
            self.store.load()

    def test_a_state_from_before_the_start_settings_were_there_is_read_with_their_defaults(self):
        self.store.save(dataclasses.replace(sample.sample_state(), revision=1))
        data = json.loads((self.folder / "state.json").read_bytes())
        for name in ("start_approval_wait_seconds", "start_retries"):
            data["settings"].pop(name)
        self.put("state.json", json.dumps(data))
        state = self.again().load()
        self.assertEqual((state.settings.start_approval_wait_seconds, state.settings.start_retries), (600, 3))
        self.assertEqual(state.requests, sample.sample_state().requests)
        store = self.again()
        store.save(dataclasses.replace(store.load(), revision=2))
        self.assertEqual(json.loads((self.folder / "state.json").read_bytes())["settings"]["start_retries"], 3)
        for broken in ({**data, "settings": {**data["settings"], "start_retries": "3"}}, {**data, "settings": {**data["settings"], "start_approval_wait_seconds": 59}}):
            self.put("state.json", json.dumps(broken))
            with self.assertRaises(disk_store.UnreadableState):
                self.again().load()

    def test_a_state_from_before_units_went_side_by_side_is_read_with_the_new_defaults_and_keeps_what_it_names(self):
        """No `max_parallel_units`, no `github_writes_per_hour`: 2 and 120, the shipped defaults. A value that is there stays."""
        self.store.save(dataclasses.replace(sample.sample_state(), revision=1))
        data = json.loads((self.folder / "state.json").read_bytes())
        self.assertEqual((data["settings"].pop("max_parallel_units"), data["settings"].pop("github_writes_per_hour")), (2, 120))
        self.put("state.json", json.dumps(data))
        state = self.again().load()
        self.assertEqual((state.settings.max_parallel_units, state.settings.github_writes_per_hour), (2, 120))
        self.assertEqual(state.requests, sample.sample_state().requests)
        store = self.again()
        store.save(dataclasses.replace(store.load(), revision=2))
        written = json.loads((self.folder / "state.json").read_bytes())["settings"]
        self.assertEqual((written["max_parallel_units"], written["github_writes_per_hour"]), (2, 120))
        for kept in ({"github_writes_per_hour": 60}, {"max_parallel_units": 1}, {"max_parallel_units": 1, "github_writes_per_hour": 60}):
            with self.subTest(kept=kept):
                self.put("state.json", json.dumps({**data, "settings": {**data["settings"], **kept}}))
                settings = self.again().load().settings
                self.assertEqual((settings.max_parallel_units, settings.github_writes_per_hour), (kept.get("max_parallel_units", 2), kept.get("github_writes_per_hour", 120)))
        for broken in ({"max_parallel_units": "2"}, {"max_parallel_units": 0}, {"max_parallel_units": 2.5}, {"github_writes_per_hour": 0}):
            with self.subTest(broken=broken):
                self.put("state.json", json.dumps({**data, "settings": {**data["settings"], **broken}}))
                with self.assertRaises(disk_store.UnreadableState):
                    self.again().load()

    def test_a_state_from_before_the_language_setting_is_read_with_japanese_and_a_value_that_is_there_stays(self):
        """No `language`: the shipped default, Japanese. `en` stays `en`. Anything else is not read."""
        self.store.save(dataclasses.replace(sample.sample_state(), revision=1))
        data = json.loads((self.folder / "state.json").read_bytes())
        self.assertEqual(data["settings"].pop("language"), "ja")
        self.put("state.json", json.dumps(data))
        state = self.again().load()
        self.assertEqual(state.settings.language, "ja")
        self.assertEqual(state.requests, sample.sample_state().requests)
        store = self.again()
        store.save(dataclasses.replace(store.load(), revision=2))
        self.assertEqual(json.loads((self.folder / "state.json").read_bytes())["settings"]["language"], "ja")
        self.put("state.json", json.dumps({**data, "settings": {**data["settings"], "language": "en"}}))
        self.assertEqual(self.again().load().settings.language, "en")
        for broken in ("fr", "", 1, None):
            with self.subTest(broken=broken):
                self.put("state.json", json.dumps({**data, "settings": {**data["settings"], "language": broken}}))
                with self.assertRaises(disk_store.UnreadableState):
                    self.again().load()

    def test_a_state_from_before_the_qa_mode_is_read_with_no_qa_runs_and_the_shipped_qa_settings(self):
        """No `qa_runs`, no `qa_*` setting, no `labels.qa_trigger` or `labels.qa_prefix`: empty and the shipped defaults. A value that is there stays."""
        self.store.save(dataclasses.replace(sample.sample_state(), revision=1))
        data = json.loads((self.folder / "state.json").read_bytes())
        self.assertEqual(len(data.pop("qa_runs")), 3)
        qa_settings = ("qa_on_pull_requests", "qa_factory_prs", "qa_tag_pattern", "qa_stage_timeout_seconds", "qa_cost_ceiling_usd")
        self.assertEqual([data["settings"].pop(name) for name in qa_settings], [True, False, "v*", 3600, 10.0])
        self.assertEqual([data["settings"]["labels"].pop(name) for name in ("qa_trigger", "qa_prefix")], ["factory:qa", "qa:"])
        self.put("state.json", json.dumps(data))
        state = self.again().load()
        self.assertEqual(state.qa_runs, ())
        self.assertEqual([getattr(state.settings, name) for name in qa_settings], [True, False, "v*", 3600, 10.0])
        self.assertEqual((state.settings.labels.qa_trigger, state.settings.labels.qa_prefix), ("factory:qa", "qa:"))
        self.assertEqual(state.requests, sample.sample_state().requests)
        store = self.again()
        store.save(dataclasses.replace(store.load(), revision=2))
        written = json.loads((self.folder / "state.json").read_bytes())
        self.assertEqual((written["qa_runs"], written["settings"]["qa_tag_pattern"], written["settings"]["labels"]["qa_prefix"]), ([], "v*", "qa:"))
        kept = {**data, "settings": {**data["settings"], "qa_tag_pattern": "release-*", "labels": {**data["settings"]["labels"], "qa_prefix": "check:"}}}
        self.put("state.json", json.dumps(kept))
        settings = self.again().load().settings
        self.assertEqual((settings.qa_tag_pattern, settings.labels.qa_prefix, settings.qa_on_pull_requests), ("release-*", "check:", True))
        for broken in ({**data, "settings": {**data["settings"], "qa_tag_pattern": 1}}, {**data, "settings": {**data["settings"], "labels": {**data["settings"]["labels"], "qa_prefix": "factory:"}}}, {**data, "qa_runs": {}}):
            self.put("state.json", json.dumps(broken))
            with self.assertRaises(disk_store.UnreadableState):
                self.again().load()

    def test_a_state_from_before_the_reasons_a_stage_waits_were_written_is_read_with_none(self):
        """No `waits` on a QA run: none. One that is there is read, and one that is not of its form is refused."""
        self.store.save(dataclasses.replace(sample.sample_state(), revision=1))
        data = json.loads((self.folder / "state.json").read_bytes())
        self.assertEqual([run.pop("waits") for run in data["qa_runs"]], [[], [], []])
        self.put("state.json", json.dumps(data))
        state = self.again().load()
        self.assertEqual([run.waits for run in state.qa_runs], [(), (), ()])
        self.assertEqual(state.qa_runs, sample.sample_state().qa_runs)
        wait = {"stage": "qa_function", "reason": "one_at_a_time", "since": sample.T0 + 500}
        kept = {**data, "qa_runs": [{**data["qa_runs"][0], "waits": [wait]}, *data["qa_runs"][1:]]}
        self.put("state.json", json.dumps(kept))
        self.assertEqual(self.again().load().qa_runs[0].waits, (QaWait("qa_function", "one_at_a_time", sample.T0 + 500),))
        for broken in ([{**wait, "reason": "tired"}], [{**wait, "stage": "intake"}], [wait, wait], {}):
            self.put("state.json", json.dumps({**data, "qa_runs": [{**data["qa_runs"][0], "waits": broken}, *data["qa_runs"][1:]]}))
            with self.subTest(broken=broken), self.assertRaises(disk_store.UnreadableState):
                self.again().load()

    def test_an_action_and_an_outcome_from_before_the_qa_mode_name_no_qa_run(self):
        self.store.post(approve(5))
        path = self.folder / "inbox" / f"{approve(5).id}.json"
        data = json.loads(path.read_bytes())
        self.assertIsNone(data.pop("qa_run_id"))
        path.write_bytes(json.dumps(data).encode())
        self.assertEqual(self.again().inbox(), [approve(5)])
        self.store.settle(taken(approve(5)))
        path = self.folder / "settled" / f"{approve(5).id}.json"
        data = json.loads(path.read_bytes())
        self.assertIsNone(data.pop("qa_run_id"))
        path.write_bytes(json.dumps(data).encode())
        self.assertEqual(self.again().outcomes(), [taken(approve(5))])

    def test_a_state_from_before_the_status_named_githubs_default_branch_is_read(self):
        self.store.save(dataclasses.replace(sample.sample_state(), revision=1))
        data = json.loads((self.folder / "state.json").read_bytes())
        self.assertEqual(data["status"].pop("github_default_branch"), "main")
        self.put("state.json", json.dumps(data))
        state = self.again().load()
        self.assertIsNone(state.status.github_default_branch)
        self.assertEqual(state.requests, sample.sample_state().requests)
        store = self.again()
        store.save(dataclasses.replace(store.load(), revision=2))
        self.assertIn("github_default_branch", json.loads((self.folder / "state.json").read_bytes())["status"])
        for broken in ({**data, "status": None}, {**data, "status": []}, {**data, "status": {**data["status"], "github_default_branch": 1}}):
            self.put("state.json", json.dumps(broken))
            with self.assertRaises(disk_store.UnreadableState):
                self.again().load()

    def test_a_state_from_before_the_effort_was_passed_on_is_read(self):
        """Its settings have no `role_efforts` and its runs no `effort`. Both read as empty, which is what they were: every role ran
        at Kiro Crew's default. The next save writes them."""
        state = sample.sample_state()
        state = dataclasses.replace(state, revision=1, requests=(sample.with_runs(state.requests[0]), state.requests[1]))
        self.store.save(state)
        data = json.loads((self.folder / "state.json").read_bytes())
        self.assertEqual(data["settings"].pop("role_efforts"), {})
        self.assertEqual([run.pop("effort") for request in data["requests"] for run in request["runs"]], ["medium", "high"])
        self.put("state.json", json.dumps(data))
        read = self.again().load()
        self.assertEqual(read.settings, state.settings)
        self.assertEqual([run.effort for request in read.requests for run in request.runs], ["", ""])
        self.assertEqual(dataclasses.replace(read.requests[0], runs=state.requests[0].runs), state.requests[0])
        store = self.again()
        store.save(dataclasses.replace(store.load(), revision=2))
        written = json.loads((self.folder / "state.json").read_bytes())
        self.assertEqual((written["settings"]["role_efforts"], [run["effort"] for run in written["requests"][0]["runs"]]), ({}, ["", ""]))
        for broken in ({**data, "settings": []}, {**data, "requests": {}}, {**data, "requests": [{**data["requests"][0], "runs": [1]}]}):
            self.put("state.json", json.dumps(broken))
            with self.assertRaises(disk_store.UnreadableState):
                self.again().load()

    def test_how_the_factory_was_started_stands_where_earlier_versions_pass_over_it(self):
        """They refuse a status with a name they do not know, and with it the whole record."""
        known = {"alive", "pid", "version", "last_tick", "gateway_reachable", "approval_mode", "unattended_possible", "token_source", "github_writes_last_hour",
                 "default_branch_protected", "github_default_branch", "warnings", "inbox_pending"}
        state = sample.sample_state()
        for at, (way, who) in enumerate((("app", "launchd"), ("cli", "hand"), (None, "systemd"), ("cli", None), (None, None)), 1):
            store = self.again()
            store.save(dataclasses.replace(state, revision=at, status=dataclasses.replace(state.status, start_with=way, launched_by=who)))
            data = json.loads((self.folder / "state.json").read_bytes())
            self.assertEqual(set(data["status"]), known)
            self.assertEqual(data["cursor"], state.cursor | ({"start_with": way} if way else {}) | ({"launched_by": who} if who else {}))
            read = self.again().load()
            self.assertEqual((read.status.start_with, read.status.launched_by, read.cursor), (way, who, state.cursor))
        # A value a later version may write is none here, and no reason to refuse the record.
        self.put("state.json", json.dumps({**data, "cursor": {**state.cursor, "start_with": "other", "launched_by": "cron"}}))
        read = self.again().load()
        self.assertEqual((read.status.start_with, read.status.launched_by, read.cursor), (None, None, state.cursor))
        self.put("state.json", json.dumps({**data, "cursor": None}))
        with self.assertRaises(disk_store.UnreadableState):
            self.again().load()

    def test_a_link_a_folder_or_a_pipe_in_place_of_the_state_is_not_read(self):
        elsewhere = self.put("elsewhere.json", json.dumps({"version": 1}))
        state = self.folder / "state.json"
        for name, make in {"link": lambda: state.symlink_to(elsewhere), "dangling link": lambda: state.symlink_to("nowhere"), "pipe": lambda: os.mkfifo(state)}.items():
            with self.subTest(name):
                make()
                with self.assertRaises(disk_store.UnreadableState):
                    self.store.load()
                state.unlink()
        state.mkdir()
        with self.assertRaises(disk_store.UnreadableState):
            self.store.load()

    def test_a_state_that_could_not_be_read_back_is_not_saved(self):
        first = dataclasses.replace(sample.sample_state(), revision=1)
        self.store.save(first)
        request = first.requests[0]
        for name, bad in {
            "text where a number goes": dataclasses.replace(first, revision=2, requests=(dataclasses.replace(request, source=dataclasses.replace(request.source, trigger_event_id="9001")),)),
            "not a number": dataclasses.replace(first, revision=2, cursor={"since": float("nan")}),
            "not JSON": dataclasses.replace(first, revision=2, cursor={"since": object()}),
        }.items():
            with self.subTest(name), self.assertRaises(Malformed):
                self.store.save(bad)
            self.assertEqual(self.again().load(), first)

    def test_text_of_every_kind_comes_back_the_same(self):
        request = dataclasses.replace(sample.issue_request(), title="承認 🏭 \ud800 \u2028 \x00 \"quoted\" \\ </script>")
        self.store.save(dataclasses.replace(empty_state(), revision=1, requests=(request,)))
        self.assertEqual(self.again().load().requests[0].title, request.title)

    def test_a_write_that_fails_leaves_the_state_before_it_and_no_other_file(self):
        first = dataclasses.replace(sample.sample_state(), revision=1)
        self.store.save(first)
        with mock.patch.object(disk_store.app_files.os, "replace", side_effect=OSError("disk full")), self.assertRaises(OSError):
            self.store.save(dataclasses.replace(first, revision=2))
        self.assertEqual(self.again().load(), first)
        self.assertEqual(sorted(path.name for path in self.folder.iterdir()), [".lock", "state.json"])

    def test_the_files_are_their_owners_alone(self):
        self.store.save(dataclasses.replace(sample.sample_state(), revision=1))
        self.store.post(approve())
        for path in (self.folder / "state.json", self.folder / "inbox" / "act-0000000000bb.json"):
            self.assertEqual(path.stat().st_mode & 0o077, 0, path.name)
        self.assertEqual(self.folder.stat().st_mode & 0o077, 0)

    def test_an_unchanged_file_is_read_once_and_a_changed_one_again(self):
        self.store.save(dataclasses.replace(sample.sample_state(), revision=1))
        reader = self.again()
        with mock.patch.object(disk_store, "from_json", wraps=disk_store.from_json) as read:
            self.assertIs(reader.load(), reader.load())
            self.assertEqual(read.call_count, 1)
        self.store.save(dataclasses.replace(sample.sample_state(), revision=2))
        self.assertEqual(reader.load().revision, 2)

    @unittest.skipIf(not hasattr(os, "geteuid") or os.geteuid() == 0, "root reads and writes everywhere")
    def test_a_folder_that_may_not_be_written_or_a_file_that_may_not_be_read_says_so(self):
        first = dataclasses.replace(sample.sample_state(), revision=1)
        self.store.save(first)
        self.store.post(approve())
        inbox = self.folder / "inbox"
        for folder in (self.folder, inbox):
            folder.chmod(0o500)
            self.addCleanup(folder.chmod, 0o700)
        with self.assertRaises(OSError):
            self.store.post(approve(0xCC))
        with self.assertRaises(OSError):
            self.store.save(dataclasses.replace(first, revision=2))
        self.assertEqual((self.again().load(), self.again().inbox()), (first, [approve()]))  # reading needs no write
        (self.folder / "state.json").chmod(0o000)
        with self.assertRaises(disk_store.UnreadableState):
            self.again().load()


    @unittest.skipIf(os.name == "nt", "permission bits are POSIX")
    def test_a_folder_someone_made_first_is_closed_to_others_by_the_next_write(self):
        first = dataclasses.replace(sample.sample_state(), revision=1)
        writes = (lambda: self.store.save(first), lambda: self.store.post(approve()), lambda: self.store.settle(taken(approve())))
        for write, mode, after in zip(writes, (0o755, 0o777, 0o710), (0o700, 0o700, 0o700), strict=True):
            with self.subTest(oct(mode)):
                self.folder.mkdir(parents=True, exist_ok=True)
                self.folder.chmod(mode)
                write()
                self.assertEqual(self.folder.stat().st_mode & 0o777, after)
        self.folder.chmod(0o755)
        self.store.load(), self.store.inbox(), self.store.outcomes()
        self.assertEqual(self.folder.stat().st_mode & 0o777, 0o755)  # a read changes nothing

    @unittest.skipIf(os.name == "nt", "permission bits are POSIX")
    def test_the_first_write_makes_both_folders_its_owners_alone(self):
        """A press on the page may come before the factory ever ran, and the roles' files will be in the outer one."""
        self.addCleanup(os.umask, os.umask(0o022))
        self.store.post(approve())
        self.assertEqual([folder.stat().st_mode & 0o777 for folder in (self.root, self.folder)], [0o700, 0o700])
        self.root.chmod(0o755)
        self.store.settle(taken(approve()))
        self.assertEqual(self.root.stat().st_mode & 0o777, 0o700)

    @unittest.skipIf(os.name == "nt", "permission bits are POSIX")
    def test_where_the_folder_cannot_be_closed_the_write_goes_on_and_says_so_once(self):
        self.folder.mkdir(parents=True)
        self.folder.chmod(0o755)
        said = io.StringIO()
        with mock.patch.object(Path, "chmod", side_effect=PermissionError(errno.EPERM, "Operation not permitted")), contextlib.redirect_stderr(said):
            self.store.post(approve(1))
            self.store.post(approve(2))
        self.assertEqual(len(self.store.inbox()), 2)
        self.assertEqual(said.getvalue().count("could not be made its owner's alone"), 1)

    def test_a_link_in_place_of_the_factorys_folder_or_the_records_is_not_followed(self):
        for name, link in (("factory", self.root), ("record", self.folder)):
            with self.subTest(name):
                away = self.root.parent / f"away-{name}"
                theirs = disk_store.DiskStore(away)
                theirs.save(dataclasses.replace(sample.sample_state(), revision=1))
                theirs.post(approve())
                link.parent.mkdir(parents=True, exist_ok=True)
                link.symlink_to(away if link == self.root else theirs.folder)
                before = sorted((str(path), path.stat().st_mtime_ns) for path in away.rglob("*"))
                away.chmod(0o755), theirs.folder.chmod(0o755)
                with self.assertRaisesRegex(disk_store.UnreadableState, "is a link"):
                    self.store.load()
                for refused in (self.store.inbox, self.store.outcomes, lambda: self.store.post(approve(2)), lambda: self.store.settle(taken(approve())), lambda: self.store.save(dataclasses.replace(sample.sample_state(), revision=2))):
                    with self.assertRaisesRegex(OSError, "is a link"):
                        refused()
                self.assertEqual(sorted((str(path), path.stat().st_mtime_ns) for path in away.rglob("*")), before)
                self.assertEqual((away.stat().st_mode & 0o777, theirs.folder.stat().st_mode & 0o777), (0o755, 0o755))
                link.unlink()

    def test_a_save_looks_at_the_file_and_not_at_what_it_remembers(self):
        """Another state file with the same time, size and number, as a disk that uses numbers again can give."""
        self.store.save(dataclasses.replace(empty_state(), revision=1))
        self.store.load()
        path = self.folder / "state.json"
        found = path.stat()
        path.write_bytes(path.read_bytes().replace(b'"revision": 1', b'"revision": 7'))  # another writer's, in the same file
        os.utime(path, ns=(found.st_atime_ns, found.st_mtime_ns))
        self.assertEqual((path.stat().st_mtime_ns, path.stat().st_size, path.stat().st_ino), (found.st_mtime_ns, found.st_size, found.st_ino))
        with self.assertRaises(factory_store.StaleState):
            self.store.save(dataclasses.replace(empty_state(), revision=2))
        self.store.save(dataclasses.replace(empty_state(), revision=8))
        self.assertEqual(self.again().load().revision, 8)


class CannotOpenTest(Folder):
    """A file that is there and cannot be opened just now is not a file that is not there."""

    def setUp(self):
        super().setUp()
        self.store.post(approve(1))
        self.store.post(approve(2))
        self.store.settle(taken(approve(2)))

    def failing(self, what: str, part: str, code: int):
        """`Path.read_bytes`, `os.lstat` or `os.listdir` failing for the paths that end with `part`."""
        holder, name = (Path, what) if what == "read_bytes" else (os, what)
        real = getattr(holder, name)

        def fail(path, *rest, **named):
            if str(path).endswith(part):
                raise OSError(code, os.strerror(code), str(path))
            return real(path, *rest, **named)

        return mock.patch.object(holder, name, fail)

    def test_too_many_open_files_or_a_disk_error_is_said_with_the_files_name(self):
        for code in (errno.EMFILE, errno.EIO, errno.EACCES):
            for what in ("read_bytes", "lstat"):
                with self.subTest(what, code=errno.errorcode[code]), self.failing(what, "inbox/act-000000000001.json", code):
                    for call in (self.store.inbox, lambda: self.store.settle(taken(approve(1)))):
                        with self.assertRaises(OSError) as caught:
                            call()
                        self.assertEqual((caught.exception.errno, caught.exception.strerror), (code, f"the factory's inbox/act-000000000001.json cannot be read: {os.strerror(code)}"))
                        self.assertNotIn(str(self.root), str(caught.exception))
        self.assertEqual(self.store.inbox(), [approve(1)])  # and nothing was lost by it

    def test_an_outcome_and_the_folders_say_so_too(self):
        cases = (
            ("read_bytes", "settled/act-000000000002.json", self.store.outcomes),
            ("lstat", "settled/act-000000000002.json", self.store.outcomes),
            ("listdir", "/inbox", self.store.inbox),
            ("listdir", "/settled", self.store.inbox),
            ("lstat", "settled/act-000000000002.json", lambda: self.store.post(approve(2))),  # it cannot tell that this one was settled,
            ("lstat", "settled/act-000000000002.json", lambda: self.store.settle(taken(approve(2)))),  # here neither
        )
        for what, part, call in cases:
            with self.subTest(what, part=part), self.failing(what, part, errno.EMFILE), self.assertRaisesRegex(OSError, "the factory's .*(inbox|settled).* cannot be read: Too many open files"):
                call()

    def test_outcomes_without_the_unreadable_ones_are_the_others_in_their_order(self):
        for number in (3, 4):
            self.store.post(approve(number))
            self.store.settle(taken(approve(number)))
        everything = self.store.outcomes()
        self.assertEqual(self.store.outcomes(skip_unreadable=True), everything)
        for what in ("read_bytes", "lstat"):
            with self.subTest(what), self.failing(what, "settled/act-000000000003.json", errno.EACCES):
                self.assertEqual(self.store.outcomes(skip_unreadable=True), [everything[0], everything[2]])
                with self.assertRaises(PermissionError):
                    self.store.outcomes()
        with self.failing("listdir", "/settled", errno.EACCES):
            self.assertEqual(self.store.outcomes(skip_unreadable=True), [])

    @unittest.skipIf(not hasattr(os, "geteuid") or os.geteuid() == 0, "root reads everywhere")
    def test_nothing_is_settled_while_the_age_of_an_outcome_cannot_be_read(self):
        """The new outcome's place in the order and the ones to drop come from those ages: none is passed over here."""
        self.store.post(approve(3))
        with self.failing("lstat", f"settled/{approve(2).id}.json", errno.EIO), self.assertRaisesRegex(OSError, f"settled/{approve(2).id}.json"):
            self.store.settle(taken(approve(3)))
        store = self.again()
        self.assertEqual((store.inbox(), store.outcomes()), ([approve(1), approve(3)], [taken(approve(2))]))

    def test_one_action_nobody_may_read_does_not_vanish_from_the_count(self):
        path = self.folder / "inbox" / "act-000000000001.json"
        path.chmod(0o000)
        with self.assertRaisesRegex(PermissionError, "inbox/act-000000000001.json cannot be read"):
            self.store.inbox()
        path.unlink()
        self.assertEqual(self.store.inbox(), [])  # one that is gone is gone


class ToDiskTest(Folder):
    """No test can cut the power. These hold the order that keeps a whole file: the content to the disk, then the name."""

    def setUp(self):
        super().setUp()
        self.steps = []
        replace = os.replace

        def flush(opened: int) -> None:
            found = os.fstat(opened)
            self.steps.append("folder" if stat.S_ISDIR(found.st_mode) else ("content", found.st_size))

        self.flushed.side_effect = flush
        renamed = mock.patch.object(disk_store.app_files.os, "replace", lambda old, new: (replace(old, new), self.steps.append(Path(new).name)))
        renamed.start()
        self.addCleanup(renamed.stop)

    def test_every_write_of_the_store_is_on_the_disk_before_it_takes_its_place(self):
        action = approve()
        for write, path in (
            (lambda: self.store.save(dataclasses.replace(sample.sample_state(), revision=1)), "state.json"),
            (lambda: self.store.post(action), f"inbox/{action.id}.json"),
            (lambda: self.store.settle(taken(action)), f"settled/{action.id}.json"),
        ):
            with self.subTest(path):
                self.steps.clear()
                write()
                size = (self.folder / path).stat().st_size
                self.assertEqual(self.steps, [("content", size), Path(path).name, "folder"])

    def test_content_the_disk_did_not_take_replaces_nothing(self):
        first = dataclasses.replace(sample.sample_state(), revision=1)
        self.store.save(first)
        self.flushed.side_effect = OSError(errno.EIO, "Input/output error")
        with self.assertRaises(OSError):
            self.store.save(dataclasses.replace(first, revision=2))
        self.assertEqual(self.again().load(), first)
        self.assertEqual(sorted(path.name for path in self.folder.iterdir()), [".lock", "state.json"])


class ActionFilesTest(Folder):
    def test_one_file_per_action_named_by_its_id(self):
        action = approve()
        self.store.post(action)
        self.assertEqual(json.loads((self.folder / "inbox" / "act-0000000000bb.json").read_text())["data"], {"plan_hash": sample.PLAN_HASH})
        self.store.settle(taken(action))
        self.assertEqual(list((self.folder / "inbox").iterdir()), [])
        self.assertEqual([path.name for path in (self.folder / "settled").iterdir()], ["act-0000000000bb.json"])

    def test_files_that_are_not_ours_are_passed_over_and_left_where_they_are(self):
        good = approve()
        self.store.post(good)
        text = (self.folder / "inbox" / "act-0000000000bb.json").read_text()
        create = json.dumps({"id": "act-0000000000c5", "kind": "create", "at": 1, "by": "o", "request_id": None, "data": {"title": "t", "body": "x" * 65537}})
        strange = {
            "act-0000000000c1.json": text[:40],  # half a file
            "act-0000000000c2.json": "",
            "act-0000000000c3.json": text.replace("0000bb", "0000c3").replace('"approve"', '"explode"'),  # a kind this version does not know
            "act-0000000000c4.json": text,  # the id of another file
            "act-0000000000c5.json": create,  # a body over the limit
            "act-0000000000c6.json": "x" * (disk_store.MAX_ACTION_BYTES + 1),
            "act-0000000000c7.json": text.replace("act-0000000000bb", "../../state"),
            "act-0000000000c8.json": "[1, 2]",
            ".ahk-abc.tmp": text,  # another program is writing this moment
            "notes.txt": "hello",
            "act-0000000000BB.json.bak": text,
        }
        for name, content in strange.items():
            self.put(f"inbox/{name}", content)
        secret = self.put("elsewhere/secret.json", text.replace("0000bb", "0000d1"))
        (self.folder / "inbox" / "act-0000000000d1.json").symlink_to(secret)
        os.mkfifo(self.folder / "inbox" / "act-0000000000d2.json")
        (self.folder / "inbox" / "act-0000000000d3.json").mkdir()
        self.assertEqual(self.store.inbox(), [good])
        for action_id in ("act-0000000000c1", "act-0000000000c3", "act-0000000000d1"):
            with self.subTest(action_id), self.assertRaises(factory_store.UnknownAction):
                self.store.settle(Outcome(action_id, sample.T0, True, None, "taken"))
        self.store.settle(taken(good))
        self.assertEqual(len(list((self.folder / "inbox").iterdir())), len(strange) + 3)

    def test_a_damaged_outcome_does_not_hide_the_others_nor_bring_its_action_back(self):
        one, two = approve(1), approve(2)
        for action in (one, two):
            self.store.post(action)
            self.store.settle(taken(action))
        self.put("settled/act-000000000001.json", "{")
        self.put("inbox/act-000000000001.json", json.dumps(disk_store.to_json(one)))  # and its action was still there
        self.assertEqual([outcome.action_id for outcome in self.store.outcomes()], [two.id])
        self.assertEqual(self.store.inbox(), [])
        with self.assertRaises(factory_store.DuplicateAction):
            self.store.post(one)

    def test_an_id_that_is_a_path_reaches_no_file(self):
        for bad in ("../act-0000000000bb", "act-0000000000bb/../../x", "act-0000000000bb\n", "", "/etc/passwd"):
            with self.subTest(bad), self.assertRaises(Malformed):
                self.store.settle(Outcome(bad, sample.T0, True, None, "taken"))
        self.assertFalse(self.folder.exists())

    def test_a_link_in_place_of_the_inbox_or_the_settled_folder_is_not_followed(self):
        away = self.folder.parent / "away"
        away.mkdir(parents=True)
        self.folder.mkdir()
        for name in ("inbox", "settled"):
            with self.subTest(name):
                (self.folder / name).symlink_to(away)
                with self.assertRaises(OSError):
                    self.store.post(approve())
                self.assertEqual(list(away.iterdir()), [])
                (self.folder / name).unlink()

    def test_the_longest_text_a_page_can_send_is_kept_and_longer_data_is_refused(self):
        action = Action("act-0000000000bb", "create", sample.T0, "owner-1", None, {"title": "t", "body": "\x01" * 65536, "repo": sample.REPO})
        self.store.post(action)
        self.assertEqual(self.store.inbox(), [action])
        with self.assertRaises(Malformed):
            self.store.post(Action("act-0000000000cc", "settings", sample.T0, "owner-1", None, {"x": "y" * disk_store.MAX_ACTION_BYTES}))
        self.assertEqual(self.store.inbox(), [action])


class SettleTest(Folder):
    def test_a_crash_after_the_outcome_neither_repeats_the_action_nor_loses_the_outcome(self):
        action = approve()
        self.store.post(action)
        with mock.patch.object(disk_store.os, "utime", side_effect=KeyboardInterrupt), self.assertRaises(KeyboardInterrupt):
            self.store.settle(taken(action))
        self.assertTrue((self.folder / "inbox" / f"{action.id}.json").exists())  # the crash left it
        store = self.again()
        self.assertEqual((store.inbox(), store.outcomes()), ([], [taken(action)]))
        with self.assertRaises(factory_store.UnknownAction):
            store.settle(Outcome(action.id, sample.T0 + 9, False, action.request_id, "not_awaiting_approval"))
        with self.assertRaises(factory_store.DuplicateAction):
            store.post(action)
        self.assertEqual(store.outcomes(), [taken(action)])
        # Its outcome is dropped as an old one some day; the action must not come back then.
        for number in range(1000, 1000 + factory_store.KEEP_OUTCOMES):
            store.post(approve(number))
            store.settle(taken(approve(number)))
        self.assertNotIn(action.id, [outcome.action_id for outcome in store.outcomes()])
        self.assertEqual(store.inbox(), [])

    def test_a_crash_before_the_outcome_leaves_the_action_waiting(self):
        action = approve()
        self.store.post(action)
        with mock.patch.object(disk_store.app_files.os, "replace", side_effect=KeyboardInterrupt), self.assertRaises(KeyboardInterrupt):
            self.store.settle(taken(action))
        store = self.again()
        self.assertEqual((store.inbox(), store.outcomes()), ([action], []))
        store.settle(taken(action))
        self.assertEqual((store.inbox(), store.outcomes()), ([], [taken(action)]))

    def test_the_order_is_the_order_of_settling_whatever_the_clock_says(self):
        for number, at in ((1, sample.T0 + 500), (2, sample.T0), (3, sample.T0)):  # the clock went back, then stood still
            self.store.post(approve(number))
            with mock.patch.object(disk_store.time, "time_ns", return_value=int(at * 1e9)):
                self.store.settle(taken(approve(number), at))
        self.assertEqual([outcome.action_id[-1] for outcome in self.again().outcomes()], ["3", "2", "1"])

    def test_the_settled_folder_holds_the_newest_two_hundred_files(self):
        for number in range(factory_store.KEEP_OUTCOMES + 7):
            self.store.post(approve(number))
            self.store.settle(taken(approve(number)))
        self.assertEqual(len(list((self.folder / "settled").iterdir())), factory_store.KEEP_OUTCOMES)


class TwoProgramsTest(Folder):
    def start(self, job: str, count: int) -> subprocess.Popen:
        command = [sys.executable, "-I", "-c", OTHER_PROGRAM, str(backend_path.ROOT / "tests"), str(backend_path.BACKEND), str(self.root), job, str(count)]
        program = subprocess.Popen(command, stdout=subprocess.PIPE, text=True)
        self.addCleanup(program.stdout.close)
        self.addCleanup(program.wait)
        self.addCleanup(program.kill)
        return program

    def won(self, program: subprocess.Popen) -> int:
        said, _ = program.communicate(timeout=60)
        self.assertEqual(program.returncode, 0)
        return int(said)

    def test_a_reader_beside_a_writer_only_sees_whole_versions_in_order(self):
        writer, last, seen = self.start("save", 120), 0, set()
        until = time.monotonic() + 60
        while last < 120 and time.monotonic() < until:
            state = self.store.load()
            self.assertGreaterEqual(state.revision, last)
            if state.revision:
                self.assertEqual((state.cursor, len(state.requests)), ({"n": state.revision}, state.revision % 3))
            last = state.revision
            seen.add(last)
        self.won(writer)
        self.assertEqual(last, 120)
        self.assertGreater(len(seen), 3)  # it did read while the other wrote

    def test_of_two_writers_with_one_revision_one_wins(self):
        self.assertEqual(sum(self.won(program) for program in [self.start("race", 60), self.start("race", 60)]), 60)
        self.assertEqual(self.store.load().revision, 60)

    def test_two_programs_posting_the_same_ids_post_each_once_and_none_is_lost_while_a_third_settles(self):
        programs = [self.start("post", 80), self.start("post", 80), self.start("settle", 80)]
        self.assertEqual([self.won(programs[0]) + self.won(programs[1]), self.won(programs[2])], [80, 80])
        self.assertEqual((self.store.inbox(), len({outcome.action_id for outcome in self.store.outcomes()})), ([], 80))

    @unittest.skipUnless(hasattr(signal, "SIGKILL"), "no SIGKILL here")
    def test_a_writer_killed_at_any_moment_leaves_a_whole_state_and_no_lock(self):
        for wait in (0.0, 0.01, 0.03):
            before = self.again().load().revision
            writer = self.start("save", 100000)
            until = time.monotonic() + 30
            while self.again().load().revision == before and time.monotonic() < until:
                pass
            time.sleep(wait)
            writer.send_signal(signal.SIGKILL)
            writer.wait()
            state = self.again().load()
            self.assertGreater(state.revision, before)
            self.assertEqual(state.cursor, {"n": state.revision})
            self.store.save(dataclasses.replace(state, revision=state.revision + 1, cursor={"n": state.revision + 1}))


if __name__ == "__main__":
    unittest.main()
