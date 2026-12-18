"""Reading Kiro Crew's session and subagent records (FR2.2)."""
import unittest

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

    def test_kinds_and_parent_keys(self):
        self.assertEqual(activity.kind_of("cron_230dc771_0a8bccdb"), "cron")
        self.assertEqual(activity.kind_of("dashboard_member-mate.memory"), "other")
        self.assertEqual(activity.parent_key("dashboard:chat-1-1797148008"), "dashboard_chat-1-1797148008")
        self.assertEqual(activity.parent_key(None), "")


if __name__ == "__main__":
    unittest.main()
