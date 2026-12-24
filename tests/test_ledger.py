"""The run ledger: runs stay counted after Kiro Crew removes their records (FR2.3, NFR1)."""
import contextlib
import io
import json
import os
import shutil
import threading
import unittest
from pathlib import Path
from urllib.parse import quote

import backend_path  # noqa: F401
from kiro_home import DAY, NOW, PROJECT_A, PROJECT_B, at_most, fixture_home, never_alive
from signing import SECRET
from test_backend import BackendCase, _load_server

import activity
import graph
import inventory
import ledger


def runs_file() -> Path:
    return Path(os.environ["AHK_DATA_DIR"]) / "runs.json"


def rows(project=None, now=NOW):
    return {row["name"]: row for row in inventory.build(project, 30, now, never_alive)["agents"]}


def run(number: int, agent: str = "worker", at: float | None = None) -> activity.Subagent:
    when = float(number) if at is None else at
    return activity.Subagent(
        id=f"run-{number:05d}", agent=agent, parent_key="dashboard_chat-9-9", started=when - 10, updated_at=when,
        running=False, result_complete=True, cwd="/tmp/elsewhere", model="some-model", task_preview="a task that must not be kept",
    )


class SyncTest(unittest.TestCase):
    def test_sync_writes_only_the_five_facts_of_each_run(self):
        with fixture_home() as home:
            self.assertFalse(runs_file().exists())
            self.assertTrue(ledger.sync(NOW, never_alive))
            written = json.loads(runs_file().read_text(encoding="utf-8"))
            task = json.loads((home / "crew" / "subagents" / "aaaa" / "state.json").read_text(encoding="utf-8"))["task"]
            text = runs_file().read_text(encoding="utf-8")
        self.assertEqual(sorted(written), ["older", "runs", "version"])
        self.assertEqual(written["version"], 1)
        self.assertEqual(written["older"], {})
        self.assertEqual(sorted(written["runs"]), ["aaaa", "bbbb"])
        self.assertEqual(written["runs"]["aaaa"], {"agent": "ahk-developer", "at": NOW - 30, "parent": "dashboard_chat-1-100", "cwd": PROJECT_A})
        self.assertEqual(written["runs"]["bbbb"], {"agent": "ghost-agent", "at": NOW - 3000, "parent": "dashboard_chat-1-100", "cwd": PROJECT_A})
        for kept_out in (task, "Review the page", "Summarize the test results", "claude-fable", "resolved_model", "task", "pid"):
            self.assertNotIn(kept_out, text)

    def test_a_second_sync_with_nothing_new_writes_nothing(self):
        with fixture_home():
            self.assertTrue(ledger.sync(NOW, never_alive))
            before = (runs_file().read_bytes(), runs_file().stat().st_mtime_ns)
            self.assertFalse(ledger.sync(NOW + 600, never_alive))
            self.assertEqual((runs_file().read_bytes(), runs_file().stat().st_mtime_ns), before)

    def test_with_no_records_and_no_file_sync_writes_nothing(self):
        with fixture_home() as home:
            shutil.rmtree(home / "crew" / "subagents")
            self.assertFalse(ledger.sync(NOW, never_alive))
            self.assertFalse(runs_file().exists())

    def test_at_only_moves_forward(self):
        data = ledger.empty()
        self.assertTrue(ledger.merge(data, [run(1, at=500.0)]))
        self.assertTrue(ledger.merge(data, [run(1, at=900.0)]))
        self.assertFalse(ledger.merge(data, [run(1, at=700.0)]))  # an older reading changes nothing
        self.assertEqual(data["runs"]["run-00001"]["at"], 900.0)

    def test_a_record_without_an_agent_name_is_not_kept(self):
        data = ledger.empty()
        self.assertFalse(ledger.merge(data, [run(1, agent="")]))
        self.assertEqual(data["runs"], {})


class CountingTest(unittest.TestCase):
    def test_a_run_stays_counted_after_kiro_crew_removes_its_record(self):
        """The failure Build and Test found: the agent fell back to "never ran, dormant"."""
        with fixture_home() as home:
            ledger.sync(NOW, never_alive)
            shutil.rmtree(home / "crew" / "subagents" / "aaaa")
            shutil.rmtree(home / "crew" / "subagents" / "bbbb")
            later = NOW + 2 * 3600
            listed = rows(now=later)
            picture = graph.build(None, later, None, never_alive)
        developer, ghost = listed["ahk-developer"], listed["ghost-agent"]
        self.assertEqual((developer["run_count"], developer["dormant"], developer["running"]), (1, False, False))
        self.assertEqual(developer["last_active"], activity.iso(NOW - 30))
        self.assertEqual((ghost["run_count"], ghost["dormant"], ghost["defined"]), (1, False, False))
        self.assertEqual(picture["agents"]["ahk-developer"]["run_count"], 1)
        self.assertFalse(picture["agents"]["ahk-developer"]["running"])

    def test_without_the_ledger_the_same_agent_is_forgotten(self):
        with fixture_home() as home:
            shutil.rmtree(home / "crew" / "subagents" / "aaaa")
            listed = rows()
        self.assertEqual((listed["ahk-developer"]["run_count"], listed["ahk-developer"]["dormant"]), (0, True))

    def test_a_run_is_not_counted_twice_while_its_record_remains(self):
        with fixture_home():
            ledger.sync(NOW, never_alive)
            listed = rows()
        self.assertEqual(listed["ahk-developer"]["run_count"], 1)
        self.assertTrue(listed["ahk-developer"]["running"])  # running still comes from the record
        self.assertEqual(listed["ghost-agent"]["run_count"], 1)

    def test_a_remembered_run_becomes_dormant_once_it_is_old(self):
        with fixture_home() as home:
            ledger.sync(NOW, never_alive)
            shutil.rmtree(home / "crew" / "subagents" / "bbbb")
            listed = rows(now=NOW + 31 * DAY)
        self.assertEqual((listed["ghost-agent"]["run_count"], listed["ghost-agent"]["dormant"]), (1, True))

    def test_a_project_filter_leaves_other_projects_runs_out(self):
        with fixture_home() as home:
            ledger.sync(NOW, never_alive)
            data = ledger.load()
            data["runs"]["cccc"] = {"agent": "inside-a", "at": NOW - 50, "parent": "", "cwd": PROJECT_A + "/packages/ui"}
            data["runs"]["dddd"] = {"agent": "child-of-a", "at": NOW - 50, "parent": "dashboard_chat-1-100", "cwd": "/tmp/unrelated"}
            data["runs"]["eeee"] = {"agent": "inside-b", "at": NOW - 50, "parent": "dashboard_chat-2-200", "cwd": PROJECT_B}
            data["runs"]["ffff"] = {"agent": "near-a", "at": NOW - 50, "parent": "", "cwd": PROJECT_A + "-other"}
            data["older"]["long-ago"] = {"run_count": 7, "last_active": NOW - 90 * DAY}
            runs_file().write_text(json.dumps(data), encoding="utf-8")
            shutil.rmtree(home / "crew" / "subagents")
            in_a, in_b, everywhere = rows(PROJECT_A), rows(PROJECT_B), rows()
        self.assertEqual({"ahk-developer", "ghost-agent", "inside-a", "child-of-a"} - set(in_a), set())
        for name in ("inside-b", "near-a", "long-ago", "my-helper"):
            self.assertNotIn(name, in_a)
        self.assertIn("inside-b", in_b)
        for name in ("ahk-developer", "ghost-agent", "inside-a", "child-of-a", "near-a", "long-ago"):
            self.assertNotIn(name, in_b)
        self.assertEqual(everywhere["long-ago"]["run_count"], 7)  # folded counts show only when no project narrows the list
        self.assertEqual(everywhere["near-a"]["run_count"], 1)


class FoldingTest(unittest.TestCase):
    def test_past_two_thousand_the_oldest_gone_runs_fold_and_the_total_stays(self):
        self.assertEqual(ledger.MAX_RUNS, 2000)
        data = ledger.empty()
        everyone = [run(n, agent=f"worker-{n % 3}") for n in range(1, 2006)]
        self.assertTrue(ledger.merge(data, everyone))
        self.assertEqual((len(data["runs"]), data["older"]), (2005, {}))  # records still on disk are never folded
        self.assertTrue(ledger.merge(data, []))  # Kiro Crew removed them all
        self.assertEqual(len(data["runs"]), 2000)
        self.assertEqual(sorted(set(f"run-{n:05d}" for n in range(1, 2006)) - set(data["runs"])), [f"run-{n:05d}" for n in range(1, 6)])
        self.assertEqual(sum(kept["run_count"] for kept in data["older"].values()), 5)
        self.assertEqual(data["older"]["worker-1"], {"run_count": 2, "last_active": 4.0})  # runs 1 and 4
        nothing_on_disk = activity.Activity([], [], [])
        counted = activity.summarize(nothing_on_disk, data)
        self.assertEqual(sum(seen["run_count"] for seen in counted.values()), 2005)
        self.assertEqual(counted["worker-0"]["last_active"], 2004.0)
        self.assertFalse(ledger.merge(data, []))  # and nothing more to fold

    def test_a_folded_run_is_not_counted_again(self):
        data = ledger.empty()
        ledger.merge(data, [run(n) for n in range(1, 2003)])
        ledger.merge(data, [])
        self.assertEqual(data["older"]["worker"]["run_count"], 2)
        counted = activity.summarize(activity.Activity([], [], []), data, "/tmp/elsewhere")
        self.assertEqual(counted["worker"]["run_count"], 2000)  # with a project, only the runs that still say where they ran


class BrokenFileTest(unittest.TestCase):
    def test_a_broken_file_reads_as_empty_and_the_next_sync_mends_it(self):
        with fixture_home():
            for broken in ("{not json", "[]", '{"version": 1, "runs": []}', ""):
                with self.subTest(broken=broken):
                    runs_file().write_text(broken, encoding="utf-8")
                    self.assertEqual(ledger.load(), ledger.empty())
                    self.assertEqual(rows()["ahk-developer"]["run_count"], 1)  # the list still answers
                    self.assertTrue(ledger.sync(NOW, never_alive))
                    mended = json.loads(runs_file().read_text(encoding="utf-8"))
                    self.assertEqual(sorted(mended["runs"]), ["aaaa", "bbbb"])

    def test_a_pipe_in_its_place_reads_as_empty_at_once_and_the_next_sync_mends_it(self):
        # Opening a pipe waits for its writer: the list and the graph would never answer, and the timer would stand still.
        for linked in (False, True):
            with self.subTest(linked=linked), fixture_home() as home, at_most():
                pipe = home / "pipe" if linked else runs_file()
                os.mkfifo(pipe)
                if linked:
                    runs_file().symlink_to(pipe)
                self.assertEqual(ledger.load(), ledger.empty())
                self.assertEqual(rows()["ahk-developer"]["run_count"], 1)  # the list still answers
                self.assertTrue(ledger.sync(NOW, never_alive))
                self.assertEqual(sorted(ledger.load()["runs"]), ["aaaa", "bbbb"])
                self.assertFalse(ledger.sync(NOW, never_alive))

    def test_one_bad_entry_is_dropped_and_the_rest_is_kept(self):
        with fixture_home() as home:
            shutil.rmtree(home / "crew" / "subagents")
            runs_file().write_text(json.dumps({"version": 1, "older": {"x": {"run_count": "many"}}, "runs": {
                "good": {"agent": "keeper", "at": NOW - 5, "parent": "p", "cwd": "/w"},
                "no-agent": {"at": NOW}, "bad-time": {"agent": "a", "at": "noon"}, "not-an-object": 3,
            }}), encoding="utf-8")
            self.assertEqual(ledger.load(), {"version": 1, "runs": {"good": {"agent": "keeper", "at": NOW - 5, "parent": "p", "cwd": "/w"}}, "older": {}})
            self.assertTrue(ledger.sync(NOW, never_alive))  # nothing new, but the file is rewritten sound
            self.assertEqual(sorted(json.loads(runs_file().read_text(encoding="utf-8"))["runs"]), ["good"])
            self.assertFalse(ledger.sync(NOW, never_alive))

    def test_a_count_no_machine_reaches_is_dropped_like_any_bad_entry(self):
        with fixture_home():
            runs_file().write_text('{"version": 1, "runs": {}, "older": {"ahk-developer": {"run_count": ' + "9" * 4300 + '}, "keeper": {"run_count": 3}}}', encoding="utf-8")
            self.assertEqual(ledger.load()["older"], {"keeper": {"run_count": 3, "last_active": None}})
            json.dumps(rows())  # a sum with that number could not be written as JSON

    def test_an_agent_name_cut_inside_an_emoji_does_not_stop_the_ledger(self):
        with fixture_home() as home:
            (home / "crew" / "subagents" / "cut").mkdir()
            (home / "crew" / "subagents" / "cut" / "state.json").write_text('{"id": "cut", "agent": "worker\\ud83d", "updated_at": 5}', encoding="ascii")
            self.assertTrue(ledger.sync(NOW, never_alive))
            self.assertEqual(ledger.load()["runs"]["cut"]["agent"], "worker\ud83d")
            self.assertFalse(ledger.sync(NOW, never_alive))

    def test_a_time_no_clock_can_say_is_dropped_like_any_bad_entry(self):
        with fixture_home() as home:
            shutil.rmtree(home / "crew" / "subagents")
            runs_file().write_text(
                '{"version": 1, "older": {"x": {"run_count": 2, "last_active": 1e30}}, "runs": {'
                '"good": {"agent": "keeper", "at": 5, "parent": "p", "cwd": "/w"}, '
                '"far": {"agent": "a", "at": 1e30}, "huge": {"agent": "a", "at": 1' + "0" * 400 + "}}}",
                encoding="utf-8",
            )
            self.assertEqual(ledger.load(), {"version": 1, "runs": {"good": {"agent": "keeper", "at": 5.0, "parent": "p", "cwd": "/w"}}, "older": {}})
            self.assertEqual(rows()["keeper"]["run_count"], 1)  # the list still answers
            self.assertTrue(ledger.sync(NOW, never_alive))


class ReadsNeverWriteTest(BackendCase):
    """NFR1 as amended: only the timer writes the ledger; a GET never does."""

    def test_reading_the_list_and_the_picture_does_not_create_the_ledger(self):
        self.assertFalse(runs_file().exists())
        for target in ("/api/agents", f"/api/agents?project={quote(PROJECT_A)}", "/api/activity", "/api/activity?show=all"):
            status, _body = self.call("GET", target)
            self.assertEqual(status, 200)
        self.assertFalse(runs_file().exists())
        self.assertEqual(list(Path(os.environ["AHK_DATA_DIR"]).iterdir()), [])
        self.assertIsNone(self.httpd.ledger_thread)  # a server built without `ledger_every` has no timer
        self.assertNotIn("ahk-ledger", [thread.name for thread in threading.enumerate()])

    def test_reading_does_not_change_a_ledger_that_exists(self):
        ledger.sync(NOW, never_alive)
        self.addCleanup(lambda: runs_file().unlink(missing_ok=True))
        before = (runs_file().read_bytes(), runs_file().stat().st_mtime_ns)
        shutil.copytree(self.home / "crew" / "subagents" / "aaaa", self.home / "crew" / "subagents" / "zzzz")  # something a sync would note
        self.addCleanup(shutil.rmtree, self.home / "crew" / "subagents" / "zzzz")
        for target in ("/api/agents", "/api/activity"):
            status, _body = self.call("GET", target)
            self.assertEqual(status, 200)
        self.assertEqual((runs_file().read_bytes(), runs_file().stat().st_mtime_ns), before)


class MainTest(unittest.TestCase):
    def test_the_real_backend_starts_with_a_ten_minute_ledger(self):
        module = _load_server()
        self.assertEqual(module.LEDGER_SECONDS, 600)
        made = []

        class Recorder:
            def __init__(self, address, **given):
                made.append((address, given))

            def serve_forever(self):
                pass

            def server_close(self):
                made.append("closed")

        real, module.Server = module.Server, Recorder
        try:
            with contextlib.redirect_stdout(io.StringIO()) as said:
                module.main()
        finally:
            module.Server = real
        self.assertEqual(made[0][0][0], "127.0.0.1")
        self.assertEqual(made[0][1]["ledger_every"], 600)
        self.assertEqual(made[1], "closed")
        self.assertIn("backend on port", said.getvalue())
        self.assertEqual(SECRET, "test-secret-not-a-real-one")  # main() reads the real secret from the environment, never from code


if __name__ == "__main__":
    unittest.main()
