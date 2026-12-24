"""What each agent cost, from Kiro Crew's usage rows (FR6)."""
import json
import os
import unittest
from datetime import datetime, timedelta
from pathlib import Path
from unittest import mock

import backend_path  # noqa: F401
from kiro_home import NOW, PROJECT_A, PROJECT_B, at_most, fixture_home, never_alive

import activity
import ledger
import paths
import spend
import store

TODAY = datetime.fromtimestamp(NOW).date()


def row(agent="helper", **over):
    return {
        "_type": "tokens", "ts": "2026-12-17T10:00:00+00:00", "slot": "chat-1-100", "surface": "dashboard", "agent": agent, "model": "m",
        "input": 0, "output": 0, "cache_create": 0, "cache_read": 0, "cost": 0.0, "credits": 0.0, **over,
    }


def shard(home: Path, rows, days_ago=0, tail="\n"):
    folder = home / "crew" / "usage" / "tokens"
    folder.mkdir(parents=True, exist_ok=True)
    path = folder / f"{TODAY - timedelta(days=days_ago)}.jsonl"
    path.write_text("\n".join(one if isinstance(one, str) else json.dumps(one) for one in rows) + tail, encoding="utf-8")
    return path


def build(project=None, days=7):
    return spend.build(project, days, NOW, never_alive)


def add_session(home: Path, key: str, project: str) -> None:
    """One more chat in the fixture home; `project` may be empty, for a chat opened with no project."""
    meta = {"_type": "metadata", "created_at": "2026-12-17T00:00:00Z", "title": key, "agent": "kirocrew", "project": project}
    path = home / "crew" / "sessions" / f"{key}.jsonl"
    path.write_text(json.dumps(meta) + "\n", encoding="utf-8")
    os.utime(path, (NOW - 60, NOW - 60))


def add_run(home: Path, run_id: str, parent: str, cwd: str) -> None:
    """One more subagent record Kiro Crew still has on disk, finished an hour ago."""
    folder = home / "crew" / "subagents" / run_id
    folder.mkdir()
    state = {"id": run_id, "task": "t", "agent": "worker", "parent_session": parent, "started": NOW - 3700, "updated_at": NOW - 3600, "pid": 0, "cwd": cwd, "result_complete": True}
    (folder / "state.json").write_text(json.dumps(state), encoding="utf-8")


def priced_at(price: float, cache_read_weight: float, agent="a", surface="subagent", **tokens):
    """A row billed exactly at Anthropic's ratios, with `price` dollars per input token and the given cache-read weight."""
    weight = tokens.get("input", 0) + 5 * tokens.get("output", 0) + 2 * tokens.get("cache_create", 0) + cache_read_weight * tokens.get("cache_read", 0)
    return row(agent, surface=surface, cost=price * weight, **tokens)


def by_name(answer):
    return {one["name"]: one for one in answer["agents"]}


class SumsTest(unittest.TestCase):
    def test_rows_are_added_per_agent_and_the_most_expensive_comes_first(self):
        with fixture_home() as home:
            shard(home, [row("cheap", cost=1.0, input=10), row("dear", cost=4.0, output=5), row("dear", cost=3.0, ts="2026-12-17T11:00:00+00:00")])
            answer = build()
        self.assertEqual([one["name"] for one in answer["agents"]], ["dear", "cheap"])
        dear = by_name(answer)["dear"]
        self.assertEqual((dear["cost"], dear["turns"], dear["tokens"], dear["last"]), (7.0, 2, 5, "2026-12-17T11:00:00Z"))
        self.assertEqual((answer["total"]["cost"], answer["total"]["turns"]), (8.0, 3))

    def test_credits_are_never_added_to_dollars(self):
        with fixture_home() as home:
            shard(home, [row("a", cost=2.0), row("a", credits=5.0), row("b", credits=9.0)])
            answer = build()
        self.assertEqual((by_name(answer)["a"]["cost"], by_name(answer)["a"]["credits"]), (2.0, 5.0))
        self.assertEqual((answer["total"]["cost"], answer["total"]["credits"]), (2.0, 14.0))
        self.assertEqual([one["name"] for one in answer["agents"]], ["a", "b"])

    def test_each_agent_is_split_by_model_and_by_use(self):
        with fixture_home() as home:
            shard(home, [row("a", cost=1.0, model="x"), row("a", cost=2.0, model="y", surface="subagent")])
            one = by_name(build())["a"]
        self.assertEqual([(part["name"], part["cost"]) for part in one["models"]], [("y", 2.0), ("x", 1.0)])
        self.assertEqual([(part["name"], part["cost"]) for part in one["uses"]], [("subagent", 2.0), ("dashboard", 1.0)])

    def test_work_that_names_no_agent_is_kept_under_an_empty_name(self):
        with fixture_home() as home:
            shard(home, [row("", cost=1.0, surface="bg:tips")])
            self.assertEqual(build()["agents"][0]["name"], "")


class WindowTest(unittest.TestCase):
    def test_seven_days_are_today_and_the_six_before(self):
        with fixture_home() as home:
            for ago, cost in ((0, 1.0), (6, 10.0), (7, 100.0), (29, 1000.0), (30, 10000.0), (90, 100000.0)):
                shard(home, [row(cost=cost)], ago)
            sums = {days: build(days=days)["total"]["cost"] for days in spend.DAYS}
            self.assertEqual(build()["since"], str(TODAY - timedelta(days=6)))
        self.assertEqual(sums, {7: 11.0, 30: 1111.0, 90: 11111.0})

    def test_another_length_is_refused(self):
        with fixture_home(), self.assertRaises(paths.BadRequest):
            build(days=8)


class EstimateTest(unittest.TestCase):
    def test_a_turn_with_tokens_and_no_amount_is_worked_out_from_the_same_model_and_use(self):
        priced = [row("a", surface="subagent", cost=2.0, output=100, cache_create=200, cache_read=1000) for _ in range(3)]  # weight 1000 each
        with fixture_home() as home:
            shard(home, [*priced, row("b", surface="subagent", input=500)])
            answer = build()
        self.assertAlmostEqual(by_name(answer)["b"]["estimated"], 1.0)
        self.assertEqual((by_name(answer)["b"]["cost"], by_name(answer)["b"]["unpriced"]), (0.0, 0))
        self.assertEqual((answer["total"]["cost"], answer["total"]["estimated"]), (6.0, 1.0))

    def test_the_rate_comes_from_ninety_days_whatever_period_is_shown(self):
        with fixture_home() as home:
            shard(home, [row("a", cost=1.0, input=100)] * 3, 40)
            shard(home, [row("a", input=100)])
            self.assertAlmostEqual(build(days=7)["total"]["estimated"], 1.0)

    def test_without_enough_priced_turns_of_that_model_and_use_it_is_counted_not_guessed(self):
        with fixture_home() as home:
            shard(home, [row("a", cost=1.0, input=100), row("a", cost=1.0, input=100), row("a", input=100), row("a", cost=1.0, input=100, surface="cron")])
            total = build()["total"]
        self.assertEqual((total["estimated"], total["unpriced"], total["turns"]), (0.0, 1, 4))

    def test_rows_priced_at_each_cache_read_weight_give_back_the_exact_price(self):
        """Fable reads a cache at 0.025 of the input price, Opus and Sonnet at 0.05, older models at 0.1; the rows say which."""
        price = 3e-6
        shapes = [dict(input=200, output=50, cache_create=1000, cache_read=20000), dict(input=10, output=300, cache_read=90000), dict(input=5000, output=20, cache_create=300, cache_read=2500), dict(input=50, output=400, cache_create=50, cache_read=0)]
        for weight in spend.CACHE_READ_WEIGHTS:
            with self.subTest(cache_read=weight), fixture_home() as home:
                shard(home, [*(priced_at(price, weight, **shape) for shape in shapes), row("b", surface="subagent", input=100, output=10, cache_read=40000)])
                answer = build()
            self.assertAlmostEqual(by_name(answer)["b"]["estimated"], price * (100 + 50 + weight * 40000), places=9)
            self.assertEqual(by_name(answer)["b"]["unpriced"], 0)

    def test_three_odd_rows_among_many_do_not_move_the_rate(self):
        price = 3e-6
        many = [priced_at(price, 0.05, input=100 + n, output=20, cache_create=500, cache_read=10000 * (n % 4 + 1)) for n in range(20)]
        odd = [row("a", surface="subagent", cost=1.0, input=10), row("a", surface="subagent", cost=0.000001, input=90000, cache_read=90000), row("a", surface="subagent", cost=0.5, output=1)]
        with fixture_home() as home:
            shard(home, [*many, *odd, row("b", surface="subagent", input=1000, cache_read=20000)])
            answer = build()
        self.assertAlmostEqual(by_name(answer)["b"]["estimated"], price * (1000 + 0.05 * 20000), places=9)

    def test_rows_that_read_no_cache_take_the_standard_cache_read_weight(self):
        price = 3e-6
        with fixture_home() as home:
            shard(home, [*(priced_at(price, 0.1, input=100 * n, output=10) for n in range(1, 5)), row("b", surface="subagent", cache_read=10000)])
            answer = build()
        self.assertAlmostEqual(by_name(answer)["b"]["estimated"], price * 0.1 * 10000, places=9)

    def test_a_turn_billed_in_credits_is_not_given_dollars(self):
        with fixture_home() as home:
            shard(home, [*[row("a", cost=1.0, input=100)] * 3, row("a", credits=2.0, input=100), row("a")])
            total = build()["total"]
        self.assertEqual((total["estimated"], total["unpriced"], total["credits"]), (0.0, 1, 2.0))


class ProjectTest(unittest.TestCase):
    def test_a_project_holds_its_chats_and_the_runs_they_started(self):
        rows = [
            row("kirocrew", cost=1.0), row("my-helper", cost=2.0, slot="chat-2-200"),
            row("ahk-developer", cost=4.0, slot="subagent:aaaa", surface="subagent"), row("kirocrew-lite", cost=8.0, slot="_consolidate", surface="bg:consolidation"),
        ]
        with fixture_home() as home:
            shard(home, rows)
            a, b, everything = build(PROJECT_A), build(PROJECT_B), build()
        self.assertEqual({one["name"] for one in a["agents"]}, {"kirocrew", "ahk-developer"})
        self.assertEqual((a["total"]["cost"], a["elsewhere"]["cost"]), (5.0, 8.0))
        self.assertEqual((b["total"]["cost"], b["elsewhere"]["cost"]), (2.0, 8.0))
        self.assertEqual((everything["total"]["cost"], everything["elsewhere"]["turns"]), (15.0, 0))

    def test_a_run_whose_parent_chat_has_no_project_is_counted_in_elsewhere(self):
        """Its folder is the one Kiro Crew made for the run, so only the parent could say where it ran, and the parent says nothing."""
        with fixture_home() as home:
            add_session(home, "dashboard_chat-3-300", project="")
            add_run(home, "cccc", parent="dashboard:chat-3-300", cwd="/tmp/runs/subagent_cccc")
            add_run(home, "dddd", parent="", cwd="")
            shard(home, [row("x", cost=1.0, slot="subagent:cccc", surface="subagent"), row("x", cost=2.0, slot="subagent:dddd", surface="subagent"), row("x", cost=4.0, slot="subagent:aaaa", surface="subagent")])
            answer = build(PROJECT_A)
        self.assertEqual((answer["total"]["cost"], answer["elsewhere"]["cost"]), (4.0, 3.0))

    def test_a_run_in_another_folder_or_under_another_projects_chat_is_another_projects(self):
        with fixture_home() as home:
            add_run(home, "eeee", parent="", cwd=PROJECT_B)
            add_run(home, "ffff", parent="dashboard:chat-2-200", cwd="/tmp/runs/subagent_ffff")
            shard(home, [row("x", cost=1.0, slot="subagent:eeee", surface="subagent"), row("x", cost=2.0, slot="subagent:ffff", surface="subagent")])
            a, b = build(PROJECT_A), build(PROJECT_B)
        self.assertEqual((a["total"]["cost"], a["elsewhere"]["cost"]), (0.0, 0.0))
        self.assertEqual((b["total"]["cost"], b["elsewhere"]["cost"]), (3.0, 0.0))

    def test_the_ledger_and_the_disk_place_a_run_by_the_same_rule(self):
        with fixture_home() as home:
            kept = ledger.empty()
            kept["runs"]["gone"] = {"agent": "x", "at": NOW, "parent": "dashboard_chat-3-300", "cwd": "/tmp/runs/subagent_gone"}
            store.write_json(ledger.path(), kept)
            add_session(home, "dashboard_chat-3-300", project="")
            add_run(home, "here", parent="dashboard:chat-3-300", cwd="/tmp/runs/subagent_here")
            shard(home, [row("x", cost=1.0, slot="subagent:gone", surface="subagent"), row("x", cost=2.0, slot="subagent:here", surface="subagent")])
            answer = build(PROJECT_A)
        self.assertEqual((answer["total"]["cost"], answer["elsewhere"]["cost"]), (0.0, 3.0))

    def test_a_run_kiro_crew_forgot_is_placed_by_the_ledger(self):
        with fixture_home() as home:
            kept = ledger.empty()
            kept["runs"]["gone"] = {"agent": "x", "at": NOW, "parent": "dashboard_chat-1-100", "cwd": ""}
            kept["runs"]["other"] = {"agent": "x", "at": NOW, "parent": "", "cwd": PROJECT_B}
            store.write_json(ledger.path(), kept)
            shard(home, [row("x", cost=float(n), slot=f"subagent:{run}") for n, run in ((1, "gone"), (2, "other"), (4, "never-seen"))])
            answer = build(PROJECT_A)
        self.assertEqual((answer["total"]["cost"], answer["elsewhere"]["cost"]), (1.0, 4.0))


class BrokenTest(unittest.TestCase):
    def test_no_usage_folder_is_no_record_and_no_problem(self):
        with fixture_home():
            answer = build()
        self.assertEqual((answer["recorded"], answer["agents"], answer["problems"]), (False, [], []))

    def test_a_folder_that_cannot_be_listed_is_said(self):
        with fixture_home(), mock.patch.object(Path, "iterdir", side_effect=PermissionError(1, "Operation not permitted")):
            _shards, recorded, problems = spend._shards(paths.usage_dir(), TODAY, TODAY)
        self.assertEqual((recorded, problems), (False, [{"name": "usage/tokens", "reason": "Operation not permitted"}]))

    def test_broken_lines_are_counted_and_the_rest_is_added(self):
        with fixture_home() as home:
            path = shard(home, ["{oops", "[1]", "[" * 100000, "", json.dumps({"_type": "other", "cost": 9}), row(cost=1.0)])
            answer = build()
        self.assertEqual(answer["total"]["cost"], 1.0)
        self.assertEqual(answer["problems"], [{"name": path.name, "reason": "3 lines could not be read"}])

    def test_the_row_being_written_now_is_left_for_the_next_read(self):
        with fixture_home() as home:
            shard(home, [row(cost=1.0), json.dumps(row(cost=5.0))[:40]], tail="")
            answer = build()
        self.assertEqual((answer["total"]["cost"], answer["problems"]), (1.0, []))

    def test_numbers_that_are_no_amount_count_as_nothing(self):
        bad = ["NaN", "Infinity", "-5", "true", '"7"', "null", "[1]", "1" + "0" * 400]
        lines = [json.dumps(row(cost=0)).replace('"cost": 0', f'"cost": {one}') for one in bad]
        with fixture_home() as home:
            shard(home, [*lines, json.dumps({"_type": "tokens", "agent": 5, "ts": 1e30, "cost": 2})])
            answer = build()
        self.assertEqual((answer["total"]["cost"], answer["total"]["turns"], answer["problems"]), (2.0, len(bad) + 1, []))
        json.dumps(answer, allow_nan=False)

    def test_files_of_other_names_are_not_read(self):
        with fixture_home() as home:
            folder = shard(home, [row(cost=1.0)]).parent
            (folder / "notes.jsonl").write_text(json.dumps(row(cost=50.0)) + "\n")
            (folder / f"{TODAY}.txt").write_text("x")
            self.assertEqual(build()["total"]["cost"], 1.0)

    def test_a_pipe_or_a_folder_in_a_files_place_is_said_and_never_read(self):
        # Opening a pipe waits for its writer. The factory reads these files before it starts a role, and would stand still.
        with fixture_home() as home:
            shard(home, [row(cost=1.0)])
            folder = home / "crew" / "usage" / "tokens"
            pipe, inner = folder / f"{TODAY - timedelta(days=1)}.jsonl", folder / f"{TODAY - timedelta(days=2)}.jsonl"
            os.mkfifo(pipe)
            inner.mkdir()
            linked = folder / f"{TODAY - timedelta(days=3)}.jsonl"
            linked.symlink_to(pipe)
            with at_most():
                answer = build()
        self.assertEqual(answer["total"]["cost"], 1.0)
        self.assertEqual(answer["problems"], [{"name": one.name, "reason": "not a file"} for one in (linked, inner, pipe)])

    def test_a_pipe_that_takes_a_files_place_after_it_was_looked_at_is_not_waited_for(self):
        with fixture_home() as home:
            shard(home, [row(cost=1.0)], 1)
            path = shard(home, [row(cost=2.0)])
            read = spend._read

            def swapped(entry):
                if entry.name == path.name:
                    entry.unlink()
                    os.mkfifo(entry)
                return read(entry)

            with at_most(), mock.patch.object(spend, "_read", swapped):
                answer = build()
        self.assertEqual((answer["total"]["cost"], answer["problems"]), (1.0, [{"name": path.name, "reason": "not a file"}]))

    def test_only_a_file_named_exactly_by_the_iso_date_is_read(self):
        """`2026-12-7.jsonl` is not a file Kiro Crew writes; read as a day, it would take the place of `2026-12-07.jsonl`."""
        with fixture_home() as home:
            folder = shard(home, [row(cost=1.0)], 10).parent  # 2026-12-07
            day = TODAY - timedelta(days=10)
            for loose in (f"{day.year}-{day.month}-{day.day}.jsonl", f"{day:%Y%m%d}.jsonl", f"{day:%Y-%m-%d}T00.jsonl"):
                (folder / loose).write_text(json.dumps(row(cost=50.0)) + "\n")
            answer = build(days=30)
        self.assertEqual((answer["total"]["cost"], answer["problems"]), (1.0, []))


class CacheTest(unittest.TestCase):
    def test_a_file_is_read_again_only_when_it_changed(self):
        with fixture_home() as home:
            shard(home, [row(cost=1.0)], 1)
            path = shard(home, [row(cost=2.0)])
            self.assertEqual(build()["total"]["cost"], 3.0)
            with mock.patch.object(spend, "_read", wraps=spend._read) as read:
                self.assertEqual(build()["total"]["cost"], 3.0)
                self.assertEqual(read.call_count, 0)
                with path.open("a") as handle:
                    handle.write(json.dumps(row(cost=4.0)) + "\n")
                os.utime(path, (NOW, NOW))
                self.assertEqual(build()["total"]["cost"], 7.0)
                self.assertEqual([call.args[0].name for call in read.call_args_list], [path.name])
                path.unlink()
                self.assertEqual(build()["total"]["cost"], 1.0)

    def test_asking_twice_does_not_add_twice(self):
        with fixture_home() as home:
            shard(home, [row("a", cost=1.0), row("a", cost=1.0, slot="chat-2-200")])
            self.assertEqual([build(project)["total"]["cost"] for project in (None, PROJECT_A, None, PROJECT_B, None)], [2.0, 1.0, 2.0, 1.0, 2.0])


class RanInTest(unittest.TestCase):
    def test_a_run_belongs_by_its_parent_or_by_its_folder(self):
        self.assertTrue(activity.ran_in("k", "", {"k"}, PROJECT_A))
        self.assertTrue(activity.ran_in("", PROJECT_A + "/sub", set(), PROJECT_A))
        self.assertFalse(activity.ran_in("", PROJECT_A + "-two", set(), PROJECT_A))


if __name__ == "__main__":
    unittest.main()
