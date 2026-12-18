"""The list of agents with their activity (FR2.3, FR2.4, FR2.5)."""
import unittest

import backend_path  # noqa: F401
from kiro_home import NOW, PROJECT_A, PROJECT_B, fixture_home, never_alive

import inventory
import store


def rows(project=None, dormant_days=30, now=NOW):
    return {row["name"]: row for row in inventory.build(project, dormant_days, now, never_alive)["agents"]}


class InventoryTest(unittest.TestCase):
    def test_an_agent_that_moved_only_forty_days_ago_is_dormant_at_thirty_days(self):
        with fixture_home():
            helper = rows()["my-helper"]
        self.assertTrue(helper["dormant"])
        self.assertEqual(helper["run_count"], 1)
        self.assertTrue(helper["last_active"].startswith("2026-11-07T"))
        self.assertFalse(helper["running"])

    def test_at_sixty_days_the_same_agent_is_not_dormant(self):
        with fixture_home():
            helper = rows(dormant_days=60)["my-helper"]
        self.assertFalse(helper["dormant"])

    def test_an_agent_that_never_moved_is_dormant(self):
        with fixture_home():
            listed = rows()
        self.assertTrue(listed["notes"]["dormant"])
        self.assertIsNone(listed["notes"]["last_active"])
        self.assertEqual(listed["notes"]["run_count"], 0)
        self.assertTrue(listed["ahk-quality"]["dormant"])

    def test_a_running_agent_is_running_and_not_dormant(self):
        with fixture_home():
            listed = rows()
        self.assertTrue(listed["kirocrew"]["running"])
        self.assertFalse(listed["kirocrew"]["dormant"])
        self.assertTrue(listed["ahk-developer"]["running"])
        self.assertEqual(listed["ahk-developer"]["origin"], "kit")

    def test_a_name_with_no_definition_is_listed_as_undefined(self):
        with fixture_home():
            ghost = rows()["ghost-agent"]
        self.assertFalse(ghost["defined"])
        self.assertEqual(ghost["origin"], "none")
        self.assertEqual(ghost["run_count"], 1)
        self.assertEqual(ghost["tools"], [])

    def test_filtering_by_project_a_leaves_project_b_out(self):
        with fixture_home():
            answer = inventory.build(PROJECT_A, 30, NOW, never_alive)
        names = {row["name"] for row in answer["agents"]}
        self.assertIn("kirocrew", names)
        self.assertIn("ahk-developer", names)
        self.assertIn("ghost-agent", names)
        self.assertNotIn("my-helper", names)
        self.assertNotIn("notes", names)
        self.assertEqual([s["key"] for s in answer["sessions"]], ["dashboard_chat-1-100"])
        self.assertEqual([s["id"] for s in answer["subagents"]], ["aaaa", "bbbb"])

    def test_filtering_by_project_b_shows_its_one_agent(self):
        with fixture_home():
            answer = inventory.build(PROJECT_B, 30, NOW, never_alive)
        self.assertEqual([row["name"] for row in answer["agents"]], ["my-helper"])
        self.assertEqual([s["key"] for s in answer["sessions"]], ["dashboard_chat-2-200"])

    def test_tags_and_problems_come_with_the_list(self):
        with fixture_home():
            store.set_tags("my-helper", ["chores"])
            answer = inventory.build(None, 30, NOW, never_alive)
        by_name = {row["name"]: row for row in answer["agents"]}
        self.assertEqual(by_name["my-helper"]["tags"], ["chores"])
        self.assertEqual(by_name["notes"]["tags"], [])
        self.assertEqual([p["name"] for p in answer["problems"]], ["broken.json"])
        self.assertEqual(answer["dormant_days"], 30)
        self.assertEqual(answer["now"], "2026-12-17T12:00:00Z")

    def test_running_agents_come_first_then_the_rest_by_name(self):
        with fixture_home():
            listed = [row["name"] for row in inventory.build(None, 30, NOW, never_alive)["agents"]]
        self.assertEqual(listed[:2], ["ahk-developer", "kirocrew"])
        self.assertEqual(listed[2:], sorted(listed[2:], key=lambda n: (n not in ("ghost-agent",), n)))


if __name__ == "__main__":
    unittest.main()
