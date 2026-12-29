"""Reading Kiro Crew's session and subagent records (FR2.2)."""
import unittest
from unittest import mock

import backend_path  # noqa: F401
from kiro_home import DAY, NOW, PROJECT_A, PROJECT_B, always_alive, fixture_home, never_alive

import activity


class SessionsTest(unittest.TestCase):
    def test_four_sessions_and_two_parent_child_pairs_are_read(self):
        with fixture_home():
            found = activity.load(NOW, never_alive)
        self.assertEqual([s.key for s in found.sessions], ["dashboard_chat-1-100", "dashboard_chat-2-200", "subagent_aaaa", "subagent_bbbb"])
        self.assertEqual([s.kind for s in found.sessions], ["chat", "chat", "subagent", "subagent"])
        self.assertEqual([(s.id, s.parent_key) for s in found.subagents], [("aaaa", "dashboard_chat-1-100"), ("bbbb", "dashboard_chat-1-100")])
        self.assertEqual(found.problems, [])

    def test_lock_files_are_skipped_and_only_the_first_line_is_read(self):
        with fixture_home():
            found = activity.load(NOW, never_alive)
        chat = found.sessions[0]
        self.assertEqual(chat.agent, "kirocrew")
        self.assertEqual(chat.project, PROJECT_A)
        self.assertEqual(chat.title, "Project A chat")
        self.assertEqual(activity.iso(chat.created_at), "2026-12-17T11:30:00Z")
        self.assertNotIn("dashboard_chat-1-100.jsonl", [s.key for s in found.sessions])

    def test_in_turn_needs_the_prompt_and_a_recent_file(self):
        with fixture_home():
            now_found = activity.load(NOW, never_alive)
            late_found = activity.load(NOW + 20 * 60, never_alive)
        self.assertTrue(now_found.sessions[0].in_turn)
        self.assertFalse(now_found.sessions[1].in_turn)  # no prompt in flight
        self.assertFalse(late_found.sessions[0].in_turn)  # the file is older than ten minutes

    def test_running_is_judged_from_result_pid_and_recency(self):
        with fixture_home():
            recent = activity.load(NOW, never_alive)
            stale = activity.load(NOW + 10 * 60, never_alive)
            alive = activity.load(NOW + 10 * 60, always_alive)
        self.assertEqual([s.running for s in recent.subagents], [True, False])  # aaaa moved 30 s ago; bbbb is complete
        self.assertEqual([s.running for s in stale.subagents], [False, False])  # ten minutes later and no live process
        self.assertEqual([s.running for s in alive.subagents], [True, False])  # a live process keeps it running; a complete one never runs

    def test_subagent_fields_are_read(self):
        with fixture_home():
            found = activity.load(NOW, never_alive)
        aaaa = found.subagents[0]
        self.assertEqual(aaaa.agent, "ahk-developer")
        self.assertEqual(aaaa.cwd, PROJECT_A)
        self.assertEqual(aaaa.model, "claude-fable-5-1")
        self.assertEqual(len(aaaa.task_preview), 120)
        self.assertTrue(aaaa.task_preview.startswith("Review the page"))

    def test_last_active_and_run_count_per_agent(self):
        with fixture_home():
            summary = activity.summarize(activity.load(NOW, never_alive))
        self.assertEqual(summary["kirocrew"]["run_count"], 1)
        self.assertTrue(summary["kirocrew"]["running"])
        self.assertAlmostEqual(summary["kirocrew"]["last_active"], NOW - 60, delta=2)
        self.assertAlmostEqual(summary["my-helper"]["last_active"], NOW - 40 * DAY, delta=2)
        self.assertAlmostEqual(summary["ahk-developer"]["last_active"], NOW - 30, delta=0.01)
        self.assertEqual(summary["ghost-agent"]["run_count"], 1)
        self.assertFalse(summary["ghost-agent"]["running"])

    def test_filtering_by_project_keeps_only_that_projects_records(self):
        with fixture_home():
            found = activity.load(NOW, never_alive)
        only_a = activity.filter_project(found, PROJECT_A)
        self.assertEqual([s.key for s in only_a.sessions], ["dashboard_chat-1-100"])
        self.assertEqual([s.id for s in only_a.subagents], ["aaaa", "bbbb"])
        only_b = activity.filter_project(found, PROJECT_B)
        self.assertEqual([s.key for s in only_b.sessions], ["dashboard_chat-2-200"])
        self.assertEqual(only_b.subagents, [])

    def test_a_broken_record_is_reported_not_fatal(self):
        with fixture_home() as home:
            (home / "crew" / "sessions" / "dashboard_chat-9-900.jsonl").write_text("not json\n", encoding="utf-8")
            (home / "crew" / "subagents" / "cccc").mkdir()
            (home / "crew" / "subagents" / "cccc" / "state.json").write_text("[]", encoding="utf-8")
            found = activity.load(NOW, never_alive)
        self.assertEqual(sorted(p["name"] for p in found.problems), ["cccc", "dashboard_chat-9-900.jsonl"])
        self.assertEqual(len(found.sessions), 4)
        self.assertEqual(len(found.subagents), 2)

    def test_records_no_program_would_write_are_reported_and_the_rest_is_read(self):
        with fixture_home() as home:
            records = home / "crew" / "subagents"
            for name, text in (
                ("far-future", '{"id": "far-future", "agent": "x", "updated_at": 1e30, "started": 1' + "0" * 400 + ', "pid": 1' + "0" * 30 + "}"),
                ("too-deep", "[" * 100_000 + "]" * 100_000),
                ("too-large", '{"task": "' + "a" * activity.MAX_STATE_BYTES + '"}'),
            ):
                (records / name).mkdir()
                (records / name / "state.json").write_text(text, encoding="utf-8")
            (home / "crew" / "sessions" / "dashboard_chat-9-900.jsonl").write_text('{"_type": "metadata", "agent": "x", "created_at": 1e30}\n', encoding="utf-8")
            (home / "crew" / "sessions" / "dashboard_chat-9-901.jsonl").write_text("[" * 100_000 + "\n", encoding="utf-8")
            found = activity.load(NOW, activity.pid_alive)  # the real check of the process id, which gets a number no process has
        reasons = {p["name"]: p["reason"] for p in found.problems}
        # Which reason a deep record gets depends on how deep this Python follows; that it is one problem line does not.
        self.assertIn(reasons["too-deep"], ("nested too deep", "state.json is not an object"))
        self.assertEqual(reasons["too-large"], "state.json is larger than 1 MB")
        self.assertEqual(sorted(reasons), ["dashboard_chat-9-901.jsonl", "too-deep", "too-large"])
        far = next(s for s in found.subagents if s.id == "far-future")
        self.assertEqual((far.started, far.updated_at, far.running), (None, None, False))
        self.assertEqual(far.as_dict()["updated_at"], None)
        chat = next(s for s in found.sessions if s.key == "dashboard_chat-9-900")
        self.assertEqual((chat.created_at, chat.as_dict()["created_at"]), (None, None))
        self.assertEqual(len(found.subagents), 3)
        self.assertEqual(len(found.sessions), 5)

    def test_a_record_deeper_than_python_follows_is_one_problem_line(self):
        with fixture_home(), mock.patch("json.loads", side_effect=RecursionError):
            found = activity.load(NOW, never_alive)
        self.assertEqual((found.sessions, found.subagents), ([], []))
        self.assertEqual({p["reason"] for p in found.problems}, {"nested too deep"})
        self.assertEqual(len(found.problems), 6)  # four sessions and two subagents, each named

    def test_a_number_that_is_not_a_time_reads_as_no_time(self):
        self.assertEqual(activity.iso(0), "1970-01-01T00:00:00Z")
        self.assertEqual(activity.iso(activity.MAX_TIME), "9999-12-31T23:59:59Z")
        for value in (None, 1e30, -1, float("inf"), float("nan"), 10**400, activity.MAX_TIME + 1, True):
            with self.subTest(value=value):
                self.assertIsNone(activity.iso(value))
                self.assertIsNone(activity.parse_time(value))
        for text in ("noon", "", "0001-01-01T00:00:00"):
            with self.subTest(text=text):
                self.assertIsNone(activity.parse_time(text))
        self.assertEqual(activity.parse_time("2026-12-17T12:00:00Z"), NOW)
        self.assertEqual(activity.parse_time(NOW), NOW)

    def test_a_number_no_process_id_can_be_is_not_alive(self):
        self.assertFalse(activity.pid_alive(10**30))

    def test_on_windows_no_process_is_probed_and_every_id_counts_as_alive(self):
        # `os.kill(pid, 0)` ends the process on Windows, so the question is not asked there (the store's review of 0.1.0).
        def never(pid, sig):
            raise AssertionError("os.kill was called")

        with mock.patch.object(activity, "WINDOWS", True), mock.patch.object(activity.os, "kill", never):
            self.assertTrue(activity.pid_alive(4242))
            self.assertFalse(activity.pid_alive(0))
            self.assertFalse(activity.pid_alive(-1))

    def test_kinds_and_parent_keys(self):
        self.assertEqual(activity.kind_of("cron_230dc771_0a8bccdb"), "cron")
        self.assertEqual(activity.kind_of("dashboard_member-mate.memory"), "other")
        self.assertEqual(activity.parent_key("dashboard:chat-1-1797148008"), "dashboard_chat-1-1797148008")
        # Kiro Crew names the file with `_` for every character that is not a letter, a digit, `_`, `-` or `.`.
        self.assertEqual(activity.parent_key("slack:C01/1797.5 x"), "slack_C01_1797.5_x")
        self.assertEqual(activity.parent_key(None), "")


if __name__ == "__main__":
    unittest.main()
