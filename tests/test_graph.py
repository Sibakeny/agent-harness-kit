"""The live picture of sessions and subagents (FR4.1, FR4.2, NFR2)."""
import json
import os
import unittest

import backend_path  # noqa: F401
from kiro_home import DAY, NOW, PROJECT_A, fixture_home, never_alive

import graph
import paths


def add_session(home, key, *, age, agent="kirocrew", title="", project=PROJECT_A, in_turn=False, now=NOW):
    """One more session file in the fixture home, last changed `age` seconds before `now`."""
    meta = {"_type": "metadata", "created_at": "2026-12-01T00:00:00Z", "title": title or key, "agent": agent, "project": project}
    if in_turn:
        meta["turn_in_flight_prompt"] = "go on"
    path = home / "crew" / "sessions" / f"{key}.jsonl"
    path.write_text(json.dumps(meta) + "\n", encoding="utf-8")
    os.utime(path, (now - age, now - age))


def add_subagent(home, run_id, *, parent, age, done=True, agent="worker", cwd=PROJECT_A, now=NOW, **more):
    """One more subagent record, started 60 s before it last changed `age` seconds before `now`."""
    folder = home / "crew" / "subagents" / run_id
    folder.mkdir()
    state = {"id": run_id, "task": f"task of {run_id}", "agent": agent, "parent_session": parent, "started": now - age - 60, "updated_at": now - age, "pid": 0, "cwd": cwd, "result_complete": done, **more}
    (folder / "state.json").write_text(json.dumps(state), encoding="utf-8")


class GraphTest(unittest.TestCase):
    def test_one_parent_two_children_one_running(self):
        with fixture_home():
            picture = graph.build(PROJECT_A, NOW, None, never_alive)
        self.assertEqual(len(picture["nodes"]), 3)
        self.assertEqual(len(picture["edges"]), 2)
        states = {node["id"]: node["state"] for node in picture["nodes"]}
        self.assertEqual(states, {"dashboard_chat-1-100": "running", "aaaa": "running", "bbbb": "done"})
        self.assertEqual(sum(1 for node in picture["nodes"] if node["kind"] == "subagent" and node["state"] == "running"), 1)
        self.assertEqual({edge["from"] for edge in picture["edges"]}, {"dashboard_chat-1-100"})
        self.assertEqual(sorted(edge["to"] for edge in picture["edges"]), ["aaaa", "bbbb"])

    def test_nodes_carry_what_the_detail_pane_shows(self):
        with fixture_home():
            picture = graph.build(PROJECT_A, NOW, None, never_alive)
        by_id = {node["id"]: node for node in picture["nodes"]}
        self.assertEqual(by_id["dashboard_chat-1-100"]["kind"], "chat")
        self.assertEqual(by_id["dashboard_chat-1-100"]["label"], "Project A chat")
        self.assertEqual(by_id["dashboard_chat-1-100"]["agent"], "kirocrew")
        self.assertEqual(by_id["aaaa"]["label"], "ahk-developer")
        self.assertTrue(by_id["aaaa"]["task_preview"].startswith("Review the page"))
        self.assertEqual(by_id["aaaa"]["started"], "2026-12-17T11:58:20Z")
        self.assertEqual(picture["agents"]["ahk-developer"]["running"], True)
        self.assertEqual(picture["agents"]["ghost-agent"]["run_count"], 1)

    def test_only_edges_newer_than_since_are_recent(self):
        with fixture_home():
            none = graph.build(PROJECT_A, NOW, None, never_alive)["recent"]
            some = graph.build(PROJECT_A, NOW, NOW - 600, never_alive)["recent"]
            every = graph.build(PROJECT_A, NOW, NOW - 2 * 86400, never_alive)["recent"]
        self.assertEqual(none, [])
        self.assertEqual([edge["to"] for edge in some], ["aaaa"])  # aaaa started 100 s ago; bbbb an hour ago
        self.assertEqual(sorted(edge["to"] for edge in every), ["aaaa", "bbbb"])

    def test_without_a_project_every_chat_is_a_node_and_subagent_sessions_are_not_doubled(self):
        with fixture_home():
            picture = graph.build(None, NOW, None, never_alive, "all")
        kinds = sorted(node["kind"] for node in picture["nodes"])
        self.assertEqual(kinds, ["chat", "chat", "subagent", "subagent"])
        self.assertEqual(len(picture["edges"]), 2)
        self.assertEqual((picture["show"], picture["total"], picture["hidden"]), ("all", 4, 0))

    def test_an_edge_whose_parent_is_not_in_the_picture_is_left_out(self):
        with fixture_home() as home:
            (home / "crew" / "sessions" / "dashboard_chat-1-100.jsonl").unlink()
            picture = graph.build(None, NOW, None, never_alive, "all")
        self.assertEqual(picture["edges"], [])
        self.assertEqual(sorted(node["kind"] for node in picture["nodes"]), ["chat", "subagent", "subagent"])


class RecentTest(unittest.TestCase):
    """What the picture leaves out so that it stays readable (Build and Test, problem 1)."""

    def test_the_default_shows_what_moves_and_what_changed_within_the_hour(self):
        with fixture_home():
            picture = graph.build(None, NOW, None, never_alive)
        # Chat B last moved 40 days ago and has no child: it is counted, not drawn.
        self.assertEqual(sorted(node["id"] for node in picture["nodes"]), ["aaaa", "bbbb", "dashboard_chat-1-100"])
        self.assertEqual((picture["show"], picture["total"], picture["hidden"]), ("recent", 4, 1))
        self.assertEqual((picture["limit"], picture["window_seconds"]), (40, 3600))
        self.assertEqual(picture["counts"], {"running": 2, "idle": 1, "done": 1})  # over all four, drawn or not
        self.assertEqual(picture["total"], len(picture["nodes"]) + picture["hidden"])

    def test_what_finished_two_hours_ago_is_hidden_from_recent_and_shown_in_all(self):
        with fixture_home() as home:
            add_subagent(home, "old1", parent="dashboard:chat-1-100", age=7200)
            recent = graph.build(PROJECT_A, NOW, None, never_alive)
            every = graph.build(PROJECT_A, NOW, None, never_alive, "all")
        self.assertNotIn("old1", [node["id"] for node in recent["nodes"]])
        self.assertNotIn("old1", [edge["to"] for edge in recent["edges"]])
        self.assertEqual((recent["total"], recent["hidden"]), (4, 1))
        self.assertIn("old1", [node["id"] for node in every["nodes"]])
        self.assertIn({"from": "dashboard_chat-1-100", "to": "old1", "at": "2026-12-17T09:59:00Z"}, every["edges"])
        self.assertEqual((every["total"], every["hidden"]), (4, 0))
        self.assertEqual(recent["counts"], every["counts"])

    def test_the_parent_of_a_running_child_is_shown_however_old_it_is(self):
        with fixture_home() as home:
            chat = home / "crew" / "sessions" / "dashboard_chat-1-100.jsonl"
            os.utime(chat, (NOW - 40 * DAY, NOW - 40 * DAY))
            (home / "crew" / "subagents" / "bbbb" / "state.json").unlink()
            picture = graph.build(None, NOW, None, never_alive)
        states = {node["id"]: node["state"] for node in picture["nodes"]}
        self.assertEqual(states, {"dashboard_chat-1-100": "idle", "aaaa": "running"})
        self.assertEqual(picture["edges"], [{"from": "dashboard_chat-1-100", "to": "aaaa", "at": "2026-12-17T11:58:20Z"}])
        self.assertEqual(picture["hidden"], 1)  # chat B

    def test_nothing_recent_gives_an_empty_picture_that_says_how_much_is_hidden(self):
        with fixture_home():
            later = NOW + 3 * DAY
            picture = graph.build(None, later, None, never_alive)
        self.assertEqual((picture["nodes"], picture["edges"], picture["recent"]), ([], [], []))
        self.assertEqual((picture["total"], picture["hidden"]), (4, 4))
        self.assertEqual(picture["counts"], {"running": 0, "idle": 3, "done": 1})

    def test_a_thousand_records_give_at_most_forty_nodes_and_every_running_one(self):
        with fixture_home() as home:
            for n in range(600):
                add_session(home, f"dashboard_chat-9-{n:04d}", age=5 * DAY + n)
            for n in range(397):
                add_subagent(home, f"s{n:04d}", parent=f"dashboard:chat-9-{n % 600:04d}", age=2 * DAY + n)
            add_session(home, "dashboard_chat-8-1", age=3 * DAY)  # an old chat whose child runs now
            for n in range(3):
                add_subagent(home, f"live{n}", parent="dashboard:chat-8-1", age=10, done=False)
            for show in ("recent", "all"):
                with self.subTest(show=show):
                    picture = graph.build(None, NOW, None, never_alive, show)
                    ids = [node["id"] for node in picture["nodes"]]
                    self.assertLessEqual(len(ids), 40)
                    self.assertEqual(picture["total"], 1005)  # 601 chats + 400 subagents + the fixture's 4
                    self.assertEqual(picture["hidden"], 1005 - len(ids))
                    for must in ("live0", "live1", "live2", "aaaa", "dashboard_chat-1-100", "dashboard_chat-8-1"):
                        self.assertIn(must, ids)
                    self.assertEqual(picture["counts"]["running"], 5)
                    shown = set(ids)
                    self.assertTrue(all(edge["from"] in shown and edge["to"] in shown for edge in picture["edges"]))
                    self.assertEqual(len(ids), 40 if show == "all" else 7)

    def test_more_running_nodes_than_the_limit_fill_the_picture_with_running_ones(self):
        with fixture_home() as home:
            for n in range(60):
                add_subagent(home, f"busy{n:02d}", parent="dashboard:chat-1-100", age=n % 7, done=False)
            picture = graph.build(None, NOW, None, never_alive)
        self.assertEqual(len(picture["nodes"]), 40)
        self.assertEqual({node["state"] for node in picture["nodes"]}, {"running"})
        self.assertEqual(picture["counts"]["running"], 62)

    def test_a_grandchild_edge_starts_at_the_parent_subagent(self):
        with fixture_home() as home:
            add_subagent(home, "cccc", parent="subagent:aaaa", age=20, done=False)
            add_subagent(home, "dddd", parent="subagent_cccc", age=15)  # the same thing, already spelled as a file name
            picture = graph.build(None, NOW, None, never_alive)
        edges = {(edge["from"], edge["to"]) for edge in picture["edges"]}
        self.assertEqual(edges, {("dashboard_chat-1-100", "aaaa"), ("dashboard_chat-1-100", "bbbb"), ("aaaa", "cccc"), ("cccc", "dddd")})
        self.assertEqual(sorted(node["kind"] for node in picture["nodes"]), ["chat", "subagent", "subagent", "subagent", "subagent"])

    def test_an_old_chain_is_shown_whole_above_a_running_grandchild(self):
        with fixture_home() as home:
            add_session(home, "dashboard_chat-7-1", age=9 * DAY)
            add_subagent(home, "mid", parent="dashboard:chat-7-1", age=8 * DAY)
            add_subagent(home, "leaf", parent="subagent:mid", age=5, done=False)
            picture = graph.build(None, NOW, None, never_alive)
        ids = {node["id"] for node in picture["nodes"]}
        self.assertTrue({"dashboard_chat-7-1", "mid", "leaf"} <= ids)
        self.assertIn({"from": "mid", "to": "leaf", "at": "2026-12-17T11:58:55Z"}, picture["edges"])

    def test_parents_of_an_unknown_shape_never_break_the_picture(self):
        with fixture_home() as home:
            add_subagent(home, "loop1", parent="subagent:loop2", age=5)
            add_subagent(home, "loop2", parent="subagent:loop1", age=5)  # two records that name each other
            add_subagent(home, "self1", parent="subagent:self1", age=5)
            add_subagent(home, "lost1", parent="subagent:nobody", age=5)
            for n, odd in enumerate((None, 7, ["dashboard:chat-1-100"], {"key": "x"}, "", "::::")):
                add_subagent(home, f"odd{n}", parent=odd, age=5)
            picture = graph.build(None, NOW, None, never_alive)
        ids = {node["id"] for node in picture["nodes"]}
        self.assertTrue({"loop1", "loop2", "self1", "lost1", "odd0", "odd1", "odd2", "odd3", "odd4", "odd5"} <= ids)
        edges = {(edge["from"], edge["to"]) for edge in picture["edges"]}
        self.assertEqual(edges, {("dashboard_chat-1-100", "aaaa"), ("dashboard_chat-1-100", "bbbb"), ("loop2", "loop1"), ("loop1", "loop2")})
        self.assertEqual(picture["problems"], [])

    def test_a_show_that_is_neither_recent_nor_all_is_refused(self):
        with fixture_home():
            for bad in ("bad", "", "ALL", None, 1):
                with self.subTest(bad=bad), self.assertRaises(paths.BadRequest):
                    graph.build(None, NOW, None, never_alive, bad)


if __name__ == "__main__":
    unittest.main()
