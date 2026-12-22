"""What one request cost: the rows of its own runs and no others, over every day it ran, with nothing left out in silence.

The sample files are `fixtures/crew/usage/tokens/factory/day-<N>.jsonl`, N days before `NOW`. They are in a folder of
their own, where Kiro Crew keeps none, so the fixture home of the other tests still has no usage. All values are made up.
"""
import dataclasses
import json
import os
import unittest
from datetime import timedelta
from pathlib import Path
from unittest import mock

import backend_path  # noqa: F401
import factory_sample as sample
from kiro_home import DAY, NOW, fixture_home, never_alive
from test_spend import TODAY, row, shard

import spend
from factory import model, ports
from factory.cost import Unknown, cost_of, unknown_of
from factory.model import STAGES, Cost, RunRef, StageRun

INTAKE, DESIGN = "46a00056b347de3d", "da72838389eb7e9f"  # the two runs of `sample.with_runs`


def place_samples(home: Path) -> None:
    tokens = home / "crew" / "usage" / "tokens"
    for path in (tokens / "factory").iterdir():
        path.rename(tokens / f"{TODAY - timedelta(days=int(path.stem.removeprefix('day-')))}.jsonl")


def run(number: int, status="finished", stage="implement", unit_id="u1", ago=0.0, ref: str | None = "", ended: float | None = -1.0) -> StageRun:
    """A stage run that started `ago` days before now and took a minute; its ref is the number in hex unless one is given."""
    started = NOW - ago * DAY - 60
    if ended == -1.0:
        ended = None if status in ("starting", "running") else started + 60
    unit_id = unit_id if STAGES[stage]["unit"] else None
    named = None if ref is None else RunRef(id=ref or f"{number:016x}")
    return StageRun(f"{unit_id or '-'}:{stage}:{number}", stage, STAGES[stage]["role"], "opus", unit_id, number, status, named, started, ended, (), "")


def request(*runs: StageRun) -> model.Request:
    return dataclasses.replace(sample.issue_request(NOW - DAY), runs=runs)


def refuse():
    raise PermissionError(1, "Operation not permitted")


def used(number: int | str, **over) -> dict:
    slot = number if isinstance(number, str) else f"subagent:{number:016x}"
    return row("ahk-developer", **{"slot": slot, "surface": "subagent", "model": "opus", **over})


PRICED = [used("chat-9-900", cost=1.0, input=100) for _ in range(3)]  # the rate: 0.01 dollars per input token


class SampleTest(unittest.TestCase):
    def test_only_the_rows_of_the_requests_two_runs_are_added(self):
        """Next to them lie a chat, a cron job, other runs, one whose id only begins the same, and a chat named by the bare id."""
        with fixture_home() as home:
            place_samples(home)
            cost = cost_of(sample.with_runs(sample.issue_request(NOW - DAY)), NOW)
        self.assertEqual(cost, Cost(cost=0.469615, estimated=0.04751, credits=0.0, turns=3, unpriced=0, runs_counted=1, runs_pending=1))

    def test_a_run_billed_in_credits_adds_no_dollars_and_an_amount_of_null_is_worked_out(self):
        with fixture_home() as home:
            place_samples(home)
            cost = cost_of(request(run(1, ref="fedcba9876543210"), run(2, ref="00000000deadbeef")), NOW)
        # Not counted: today's sample file has a broken line, which may be a row of either.
        self.assertEqual(cost, Cost(cost=0.0, estimated=0.007505, credits=3.5, turns=2, unpriced=0, runs_counted=0, runs_pending=0))

    def test_a_request_older_than_the_cost_page_goes_back_keeps_its_amount(self):
        old = request(run(1, ref="feedfacefeedface", ago=120, ended=NOW - 119 * DAY))
        with fixture_home() as home:
            place_samples(home)
            costs = [cost_of(old, NOW + later * DAY) for later in (-119, -30, 0, 400)]
        self.assertEqual({one.cost for one in costs}, {2.0})
        self.assertEqual({(one.turns, one.runs_counted) for one in costs}, {(2, 1)})


class EveryRunTest(unittest.TestCase):
    def test_the_plan_every_unit_retries_failures_and_timeouts_are_all_in_the_sum(self):
        runs = [
            run(1, stage="intake"), run(2, stage="design_plan"), run(3, stage="split"),
            run(4, "failed"), run(5, "timed_out"), run(6), run(7, unit_id="u2"), run(8, "lost", unit_id="u2"), run(9, "blocked_on_approval", unit_id="u2"),
        ]
        with fixture_home() as home:
            shard(home, [used(number, cost=float(2 ** number)) for number in range(1, 12)])  # 10 and 11 are other requests'
            cost = cost_of(request(*runs), NOW)
        self.assertEqual((cost.cost, cost.turns, cost.runs_counted, cost.runs_pending), (float(2 ** 10 - 2), 9, 9, 0))

    def test_runs_and_turns_of_different_days_and_months_are_added_once_each(self):
        runs = [run(1, ago=20, ended=NOW - 18 * DAY), run(2, ago=3), run(3)]  # 27 November to 17 December
        with fixture_home() as home:
            for ago, number, amount in ((20, 1, 1.0), (19, 1, 2.0), (18, 1, 4.0), (3, 2, 8.0), (0, 3, 16.0), (0, 3, 32.0), (10, 99, 1000.0)):
                path = home / "crew" / "usage" / "tokens" / f"{TODAY - timedelta(days=ago)}.jsonl"
                before = path.read_text().splitlines() if path.exists() else []
                shard(home, [*before, used(number, cost=amount)], ago)
            asked = [cost_of(request(*runs), NOW) for _ in range(3)]
        self.assertEqual({(one.cost, one.turns, one.runs_counted) for one in asked}, {(63.0, 6, 3)})

    def test_a_request_that_waited_longer_than_ninety_days_has_its_first_runs_too(self):
        with fixture_home() as home:
            shard(home, [used(1, cost=1.0)], 200)
            shard(home, [used(2, cost=2.0)])
            cost = cost_of(request(run(1, ago=200), run(2)), NOW)
        self.assertEqual((cost.cost, cost.runs_counted), (3.0, 2))

    def test_two_stage_runs_that_name_the_same_run_do_not_double_it(self):
        with fixture_home() as home:
            shard(home, [used(1, cost=1.5)])
            cost = cost_of(request(run(1), run(2, ref=f"{1:016x}")), NOW)
        self.assertEqual((cost.cost, cost.turns), (1.5, 1))

    def test_a_row_in_the_file_of_the_day_before_or_after_is_found(self):
        """The machine's time zone may have been another one when the row was written."""
        with fixture_home() as home:
            shard(home, [used(1, cost=1.0)], 11)
            shard(home, [used(1, cost=2.0)], 9)
            self.assertEqual(cost_of(request(run(1, ago=10)), NOW).cost, 3.0)


    def test_a_run_whose_clock_went_back_is_still_found(self):
        runs = (run(1, ended=NOW - 10 * DAY), run(2, "running", ago=-10))  # over before it began; begins in ten days
        with fixture_home() as home:
            shard(home, [used(1, cost=1.0), used(2, cost=2.0)])
            alone = [cost_of(request(one), NOW) for one in runs]
        self.assertEqual([(one.cost, one.runs_counted, one.runs_pending) for one in alone], [(1.0, 1, 0), (2.0, 0, 1)])


class LiveAndMissingTest(unittest.TestCase):
    def test_a_live_run_is_pending_and_what_it_wrote_so_far_is_in_the_amount(self):
        with fixture_home() as home:
            shard(home, [used(1, cost=1.0), used(2, cost=2.0)])
            cost = cost_of(request(run(1), run(2, "running"), run(3, "running"), run(4, "starting", ref=None)), NOW)
        self.assertEqual((cost.cost, cost.runs_counted, cost.runs_pending), (3.0, 1, 3))

    def test_a_run_that_is_over_without_a_row_is_in_neither_count(self):
        runs = (run(1), run(2, "timed_out"), run(3, "failed", ref=None), run(4, "running"))
        with fixture_home() as home:
            shard(home, [used(1, cost=1.0)])
            cost = cost_of(request(*runs), NOW)
        self.assertEqual((cost.cost, cost.runs_counted, cost.runs_pending), (1.0, 1, 1))
        self.assertEqual(len(runs) - cost.runs_counted - cost.runs_pending, 2)

    def test_a_request_with_no_run_yet_costs_nothing_and_reads_nothing(self):
        with fixture_home(), mock.patch.object(spend, "slots") as slots:
            self.assertEqual(cost_of(request(), NOW), Cost(0.0, 0.0, 0.0, 0, 0, 0, 0))
            self.assertEqual(cost_of(request(run(1, "starting", ref=None)), NOW), Cost(0.0, 0.0, 0.0, 0, 0, 0, 1))
        slots.assert_not_called()

    def test_no_usage_folder_or_an_unreadable_file_leaves_the_runs_uncounted(self):
        with fixture_home() as home:
            self.assertEqual(cost_of(request(run(1)), NOW), Cost(0.0, 0.0, 0.0, 0, 0, 0, 0))
            shard(home, [used(1, cost=1.0)])
            with mock.patch.object(spend, "_read", side_effect=PermissionError(1, "Operation not permitted")):
                self.assertEqual(cost_of(request(run(1)), NOW).runs_counted, 0)
            self.assertEqual(cost_of(request(run(1)), NOW).cost, 1.0)


class DoubtfulDayTest(unittest.TestCase):
    """A usage file that cannot be read, or has a broken line, may hold rows of every run of that day."""

    def test_a_run_over_two_days_is_not_counted_while_one_of_them_cannot_be_read(self):
        both, today = run(1, ago=1, ended=NOW), run(2)
        with fixture_home() as home:
            hidden = shard(home, [used(1, cost=30.0)], 1)
            shard(home, [used(1, cost=1.0), used(2, cost=2.0)])
            with mock.patch.object(spend, "_read", side_effect=lambda path, read=spend._read: refuse() if path == hidden else read(path)):
                cost = cost_of(request(both, today), NOW)
            back = cost_of(request(both, today), NOW)
        self.assertEqual((cost.cost, cost.runs_counted, unknown_of(request(both, today), cost).runs), (3.0, 1, 1))
        self.assertEqual((back.cost, back.runs_counted, unknown_of(request(both, today), back).runs), (33.0, 2, 0))

    def test_a_broken_line_leaves_every_finished_run_of_that_day_uncounted_and_adds_the_rest(self):
        runs = (run(1), run(2, ago=5), run(3, "running"))
        with fixture_home() as home:
            shard(home, [json.dumps(used(1, cost=30.0))[:-9], used(1, cost=3.0), used(3, cost=1.0)])
            shard(home, [used(2, cost=5.0)], 5)
            cost = cost_of(request(*runs), NOW)
        self.assertEqual((cost.cost, cost.runs_counted, cost.runs_pending), (9.0, 1, 1))

    def test_the_row_being_written_now_is_no_broken_line(self):
        with fixture_home() as home:
            shard(home, [used(1, cost=1.0), json.dumps(used(1, cost=5.0))[:60]], tail="")
            cost = cost_of(request(run(1)), NOW)
        self.assertEqual((cost.cost, cost.runs_counted), (1.0, 1))

    def test_a_last_line_without_its_end_is_broken_once_its_day_is_over(self):
        """Nobody writes to yesterday's file any more: its last line is no row being written, but one that was cut off."""
        runs = (run(1, ago=1, ended=NOW), run(2, ago=3), run(3))
        whole = json.dumps(used(1, cost=30.0))
        for tail in (whole[:60], whole):  # cut in the middle, and only the line end missing
            with self.subTest(tail=len(tail)), fixture_home() as home:
                shard(home, [used(1, cost=2.0), tail], 1, tail="")
                shard(home, [used(2, cost=5.0)], 3)
                shard(home, [used(1, cost=1.0), used(3, cost=4.0)])
                cost, page = cost_of(request(*runs), NOW), spend.build(None, 7, NOW, never_alive)
                self.assertEqual((cost.cost, cost.runs_counted, unknown_of(request(*runs), cost).runs), (12.0, 2, 1))
                self.assertEqual((page["total"]["cost"], page["problems"]), (12.0, []))  # the cost page says what it said

    def test_a_row_being_written_today_is_a_broken_one_tomorrow_though_the_file_did_not_change(self):
        with fixture_home() as home:
            shard(home, [used(1, cost=1.0), json.dumps(used(1, cost=5.0))[:60]], tail="")
            with mock.patch.object(spend, "_read", wraps=spend._read) as read:
                counted = [cost_of(request(run(1)), NOW + later * DAY).runs_counted for later in (0, 1, 30, 0)]
        self.assertEqual((counted, read.call_count), ([1, 0, 0, 1], 1))

    def test_a_broken_line_of_a_day_the_run_did_not_run_on_changes_nothing(self):
        with fixture_home() as home:
            for ago in (0, 1, 3, 4, 40):
                shard(home, ["{oops"], ago)
            shard(home, [used(1, cost=1.0)], 2)
            self.assertEqual(cost_of(request(run(1, ago=2)), NOW).runs_counted, 1)

    def test_the_cost_page_says_the_same_as_before(self):
        with fixture_home() as home:
            path = shard(home, ["{oops", *PRICED, used(1, input=10)])
            before = json.dumps(spend.build(None, 90, NOW, never_alive))
            cost_of(request(run(1)), NOW)
            after = spend.build(None, 90, NOW, never_alive)
        self.assertEqual(json.dumps(after), before)
        self.assertEqual(after["problems"], [{"name": path.name, "reason": "1 lines could not be read"}])


class UnknownTest(unittest.TestCase):
    def test_what_is_known_whole_has_nothing_unknown(self):
        with fixture_home() as home:
            shard(home, [used(1, cost=1.0), used(1, cost=2.0)])
            asked = request(run(1), run(2, "running"), run(3, "starting", ref=None))
            self.assertEqual(unknown_of(asked, cost_of(asked, NOW)), Unknown(runs=0, turns=0, credits_not_in_ceiling=False))
        self.assertEqual(unknown_of(request(), Cost(0.0, 0.0, 0.0, 0, 0, 0, 0)), Unknown(0, 0, False))

    def test_runs_over_without_a_row_and_turns_without_a_rate_are_counted(self):
        asked = request(run(1), run(2, "timed_out"), run(3, "failed", ref=None), run(4, "running"))
        with fixture_home() as home:
            self.assertEqual(unknown_of(asked, cost_of(asked, NOW)), Unknown(runs=3, turns=0, credits_not_in_ceiling=False))  # no usage folder
            shard(home, [used(1, input=100), used(1, input=100), used(4, input=5)])
            self.assertEqual(unknown_of(asked, cost_of(asked, NOW)), Unknown(runs=2, turns=3, credits_not_in_ceiling=False))

    def test_credits_are_said_to_be_outside_the_ceiling_also_beside_dollars(self):
        asked = request(run(1))
        with fixture_home() as home:
            for beside in ([], [used(1, cost=1.0)], [*PRICED, used(1, input=1)]):  # nothing else, a recorded dollar, an estimate
                shard(home, [*beside, used(1, credits=500.0, input=100)])
                self.assertEqual(unknown_of(asked, cost_of(asked, NOW)), Unknown(runs=0, turns=0, credits_not_in_ceiling=True))


class AmountTest(unittest.TestCase):
    def test_the_estimate_is_the_one_the_cost_page_gives(self):
        rows = [used(1, cost=2.0, output=100, cache_read=1000), used(2, cost=1.0, input=300), used(3, cost=4.0, input=900, cache_create=50), used(1, input=700, cache_read=5000), used(2, model="other", input=9)]
        with fixture_home() as home:
            shard(home, rows)
            cost, page = cost_of(request(run(1), run(2), run(3)), NOW), spend.build(None, 90, NOW, never_alive)["total"]
        self.assertGreater(cost.estimated, 0)
        self.assertEqual((cost.cost, cost.estimated, cost.turns, cost.unpriced), (page["cost"], page["estimated"], page["turns"], page["unpriced"]))

    def test_the_estimate_of_a_finished_request_stays_when_its_model_is_no_longer_used(self):
        done = request(run(1, ago=5))
        with fixture_home() as home:
            shard(home, [*PRICED, used(1, input=200)], 5)
            first = cost_of(done, NOW)
            shard(home, [used("chat-9-900", cost=50.0, input=100) for _ in range(9)])  # the price went up since
            later = [cost_of(done, NOW), cost_of(done, NOW + 200 * DAY)]
        self.assertEqual(first.estimated, 2.0)
        self.assertEqual(later, [first, first])

    def test_a_row_with_no_rate_is_unpriced_and_the_run_still_counted(self):
        with fixture_home() as home:
            shard(home, [*PRICED, used(1, input=200, model="new"), used(1), used(1, cost=1.0)])
            cost = cost_of(request(run(1)), NOW)
        self.assertEqual((cost.cost, cost.estimated, cost.turns, cost.unpriced, cost.runs_counted), (1.0, 0.0, 3, 2, 1))

    def test_what_is_no_amount_is_treated_like_a_row_without_one(self):
        lines = [json.dumps(used(1, input=100, cost="@")).replace('"@"', bad) for bad in ("null", "-3", '"7"', "true", "NaN", "[1]")]
        without = {key: value for key, value in used(1, input=100).items() if key != "cost"}
        with fixture_home() as home:
            shard(home, [*PRICED, *lines, without, "{oops", "[]", json.dumps(used(1, cost=9.0))[:60]])
            cost = cost_of(request(run(1)), NOW)
        self.assertEqual((cost.cost, cost.estimated, cost.turns, cost.unpriced), (0.0, 7.0, 7, 0))
        json.dumps(model.to_json(cost), allow_nan=False)

    def test_many_small_amounts_reach_the_ceiling_they_add_up_to(self):
        settings = model.Settings(repo=sample.REPO, cost_ceiling_usd=20.0)
        with fixture_home() as home:
            shard(home, [used(1, cost=0.1) for _ in range(199)])
            under = cost_of(request(run(1)), NOW)
            shard(home, [*PRICED, *[used(1, cost=0.1) for _ in range(199)], used(1, input=10)])
            reached = cost_of(request(run(1)), NOW)
        self.assertLess(under.cost + under.estimated, settings.cost_ceiling_usd)
        self.assertEqual((reached.cost, reached.estimated), (19.9, 0.1))
        self.assertGreaterEqual(reached.cost + reached.estimated, settings.cost_ceiling_usd)


class SlotTest(unittest.TestCase):
    def test_a_slot_is_matched_whole(self):
        mine = f"subagent:{1:016x}"
        with fixture_home() as home:
            shard(home, [used(slot, cost=5.0) for slot in (mine + "0", mine[:-1], mine.upper(), mine.removeprefix("subagent:"), "chat:" + mine, " " + mine, "")])
            self.assertEqual(spend.slots({mine}, NOW, NOW, NOW), ({}, set()))
            self.assertEqual(cost_of(request(run(1)), NOW).runs_counted, 0)

    def test_only_the_days_asked_for_are_added(self):
        with fixture_home() as home:
            for ago in range(4):
                shard(home, [used(1, cost=float(10 ** ago))], ago)
            found, _doubtful = spend.slots({f"subagent:{1:016x}"}, NOW - 2 * DAY, NOW - DAY, NOW)
        self.assertEqual([one.cost for one in found.values()], [110.0])


class ReadOnceTest(unittest.TestCase):
    def test_a_list_read_again_reads_no_file_and_works_out_no_rate_until_one_changes(self):
        asked = [request(run(number, ago=number % 3)) for number in range(1, 7)]
        with fixture_home() as home:
            for ago in range(3):
                shard(home, [*PRICED, *(used(number, input=100) for number in range(1, 7) if number % 3 == ago)], ago)
            first = [cost_of(one, NOW) for one in asked]
            with mock.patch.object(spend, "_read", wraps=spend._read) as read, mock.patch.object(spend, "_rates", wraps=spend._rates) as rates:
                self.assertEqual([cost_of(one, NOW) for one in asked], first)
                self.assertEqual((read.call_count, rates.call_count), (0, 0))
                path = home / "crew" / "usage" / "tokens" / f"{TODAY}.jsonl"
                with path.open("a") as handle:
                    handle.write(json.dumps(used(3, cost=4.0)) + "\n")
                os.utime(path, (NOW, NOW))
                again = [cost_of(one, NOW) for one in asked]
                self.assertEqual([call.args[0].name for call in read.call_args_list], [path.name])
                self.assertEqual(rates.call_count, 1)
        self.assertEqual([one.cost for one in again], [0.0, 0.0, 4.0, 0.0, 0.0, 0.0])

    def test_it_is_the_cost_reader_the_port_names(self):
        reader: ports.CostOf = cost_of
        self.assertIsInstance(reader(request(), NOW), Cost)


if __name__ == "__main__":
    unittest.main()
