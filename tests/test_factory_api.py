"""What the page gets from the factory: the examples under tests/fixtures/factory/api/, answered from a store.

Each example is taken apart into a state, outcomes and costs, and the functions have to put it together again.
"""
import dataclasses
import errno
import json
import os
import tempfile
import threading
import time
import unittest
from pathlib import Path
from unittest import mock

import backend_path
import factory_sample as sample
import proxy_auth
from signing import SECRET, gateway_headers

from factory import api, disk_store, machine, model
from factory import store as factory_store
from factory.model import from_json, to_json
from factory.ports import zero_cost

EXAMPLES = backend_path.ROOT / "tests" / "fixtures" / "factory" / "api"
NOW = sample.T0 + 7200  # the `now` of the examples
PLAN_B = "d" * 64
FOLDER = Path("/data/agent-harness-kit/factory")  # the factory's own, as the example has it


def example(name: str):
    return json.loads((EXAMPLES / name).read_text(encoding="utf-8"))


def unreadable(part: str):
    """Every file with `part` in its path fails to open, as one of another owner does."""
    read = Path.read_bytes

    def fail(path):
        if part in str(path):
            raise PermissionError(errno.EACCES, "Permission denied", str(path))
        return read(path)

    return mock.patch.object(Path, "read_bytes", fail)


def store_with(*requests: model.Request, settings: model.Settings = sample.SETTINGS, qa_runs: tuple[model.QaRun, ...] = ()) -> factory_store.MemoryStore:
    return factory_store.MemoryStore(dataclasses.replace(model.empty_state(settings), revision=1, requests=requests, qa_runs=qa_runs))


class Refusals(unittest.TestCase):
    def refused(self, status: int, code: str, call, *given) -> api.Refused:
        with self.assertRaises(api.Refused) as caught:
            call(*given)
        self.assertEqual((caught.exception.status, caught.exception.code), (status, code), caught.exception.message)
        from_json(model.FactoryError, to_json(caught.exception.answer))
        return caught.exception


class ReadingTest(Refusals):
    def test_every_row_of_the_example_list_comes_out_of_a_store_as_it_is(self):
        rows = example("requests.json")["requests"]
        self.assertEqual(len(rows), 5)
        costs = {row["request"]["id"]: from_json(model.Cost, row["cost"]) for row in rows}
        answer = api.list_requests(store_with(*(from_json(model.Request, row["request"]) for row in rows)), lambda request, now: costs[request.id], NOW)
        self.assertEqual(to_json(answer), example("requests.json"))

    def test_the_list_holds_every_request_and_asks_the_cost_of_each(self):
        requests = (sample.to_building(sample.issue_request()), sample.page_request())
        asked = []
        answer = api.list_requests(store_with(*requests), lambda request, now: asked.append((request.id, now)) or zero_cost(request, now), NOW)
        self.assertEqual(tuple(row.request for row in answer.requests), requests)
        self.assertEqual(asked, [(request.id, NOW) for request in requests])

    def test_current_names_the_stages_and_the_unit_at_work(self):
        building = machine.apply(sample.to_building(sample.issue_request()), sample.event("unit_started", "factory", NOW, "u1"), sample.SETTINGS)
        verifying = machine.apply(building, sample.event("implement_done", "role:ahk-developer", NOW, "u1"), sample.SETTINGS)
        renamed = dataclasses.replace(sample.SETTINGS, labels=model.Labels(state_prefix="robot:"))
        for request, expected in ((building, model.Current(("implement",), "u1", ("u1",), "robot:building")), (verifying, model.Current(("verify", "security"), "u1", ("u1",), "robot:building")), (sample.page_request(), model.Current((), None, (), "robot:received"))):
            self.assertEqual(api.detail(store_with(request, settings=renamed), FOLDER, request.id, zero_cost, NOW).current, expected)

    def test_the_example_detail_comes_out_of_a_store_as_it_is(self):
        expected = example("request-detail.json")
        store = store_with(from_json(model.Request, expected["request"]))
        mine = from_json(model.Outcome, expected["outcomes"][0])
        for outcome in (mine, model.Outcome("act-0000000000f1", NOW, True, "req-ba9876543210", "taken"), model.Outcome("act-0000000000f2", NOW, True, None, "taken")):
            kind = "settings" if outcome.request_id is None else "cancel"
            store.post(model.Action(outcome.action_id, kind, outcome.at, "owner-1", outcome.request_id, {}))
            store.settle(outcome)
        self.assertEqual(to_json(api.detail(store, FOLDER, expected["request"]["id"], lambda request, now: from_json(model.Cost, expected["cost"]), NOW)), expected)

    def test_the_example_qa_list_and_detail_come_out_of_a_store_as_they_are(self):
        expected = example("qa-detail.json")
        store = store_with(qa_runs=sample.sample_qa_runs())
        for outcome in reversed(sample.sample_actions()[1]):
            store.post(sample.action_for(outcome))
            store.settle(outcome)
        detail = api.qa_detail(store, FOLDER, sample.QA_ID, lambda run, now: from_json(model.Cost, expected["cost"]), NOW)
        self.assertFalse(detail.has_report)  # nothing under FOLDER
        self.assertEqual(to_json(dataclasses.replace(detail, has_report=True)), expected)
        made = tempfile.TemporaryDirectory(prefix="ahk-test-")
        self.addCleanup(made.cleanup)
        folder = Path(made.name) / "factory"
        (folder / factory_store.RECORD / "qa" / sample.QA_ID).mkdir(parents=True)
        (folder / factory_store.RECORD / "qa" / sample.QA_ID / "report.md").write_text("READY\n", encoding="utf-8")
        self.assertTrue(api.qa_detail(store, folder, sample.QA_ID, zero_cost, NOW).has_report)
        self.assertEqual(api.qa_detail(store, folder, sample.QA_ID, zero_cost, NOW).folder_path, str(folder.absolute() / "qa" / sample.QA_ID))
        # How far the report got to GitHub, from the resident process's mirror.json: said as it is, or not at all.
        self.assertEqual((detail.report, detail.report_error), (None, None))  # no mirror.json at all
        mirror = folder / factory_store.RECORD / "qa" / sample.QA_ID / "mirror.json"
        for written, expected in (
            ('{"report": "sending"}', ("sending", None)),
            ('{"report": "sent"}', ("sent", None)),
            ('{"report": "failed", "report_attempts": 3, "report_error": "comment_on_commit: HTTP 502"}', ("failed", "comment_on_commit: HTTP 502")),
            ('{"report": "failed"}', ("failed", None)),
            ('{"report": "sent", "report_error": "stale"}', ("sent", None)),  # an error goes with `failed` alone
            ('{"report": null, "report_attempts": 1}', (None, None)),
            ('{"comment_id": 12, "label": "qa:ready"}', (None, None)),  # a pull request's ledger says nothing of a report
            ('{"report": "lost"}', (None, None)),
            ("not json", (None, None)),
            ("[]", (None, None)),
        ):
            with self.subTest(written=written):
                mirror.write_text(written, encoding="utf-8")
                answer = api.qa_detail(store, folder, sample.QA_ID, zero_cost, NOW)
                self.assertEqual((answer.report, answer.report_error), expected)
        listed = api.list_qa(store, zero_cost, NOW)
        self.assertEqual([to_json(dataclasses.replace(row, cost=None)) for row in listed.runs], [{**row, "cost": None} for row in example("qa-list.json")["runs"]])
        for run_id in ("qa-ffffffffffff", sample.issue_request().id, "../x", None, [], 5):
            with self.subTest(run_id=run_id):
                self.refused(404, "not_found", api.qa_detail, store, FOLDER, run_id, zero_cost, NOW)

    def test_the_board_says_where_each_stage_stands_and_why_a_due_one_waits(self):
        """Read from the record alone (docs/factory.md, section 17.15): the stages of the state that have no finished run are
        waiting, with the reason the resident process wrote down if it did; a live run is starting or running; a finished one
        is finished, with its verdict once the phase closed; a run that failed and is not due again is failed; the rest not yet."""
        def board(run):
            return [(one.state, one.verdict, one.attempt, one.status, one.waiting, one.waiting_since) for one in api.list_qa(store_with(qa_runs=(run,)), zero_cost, NOW).runs[0].board]

        received = sample.qa_run()
        self.assertEqual(board(received), [("not_yet", None, 0, None, None, None)] * 5)
        # The first phase due and nothing started: waiting, without a reason until the resident process writes one.
        checking = machine.apply_qa(received, sample.event("qa_started", "factory", NOW - 600), sample.SETTINGS)
        self.assertEqual(board(checking), [("waiting", None, 0, None, None, None)] * 3 + [("not_yet", None, 0, None, None, None)] * 2)
        waits = (model.QaWait("qa_function", "one_at_a_time", NOW - 540), model.QaWait("qa_release", "no_place", NOW - 540))
        self.assertEqual(board(dataclasses.replace(checking, waits=waits))[:3], [("waiting", None, 0, None, "one_at_a_time", NOW - 540), ("waiting", None, 0, None, None, None), ("waiting", None, 0, None, "no_place", NOW - 540)])
        # Two finished with their verdicts on record, one running; a reason written for a stage that is not due any more is not shown.
        half = sample.qa_half_done(dataclasses.replace(received, waits=(model.QaWait("qa_security", "no_place", NOW - 1300),)), NOW)
        self.assertEqual(board(half), [("running", None, 1, "running", None, None), ("finished", "READY", 1, "finished", None, None), ("finished", "READY", 1, "finished", None, None), ("not_yet", None, 0, None, None, None), ("not_yet", None, 0, None, None, None)])
        self.assertEqual([(one.started_at, one.ended_at) for one in api.list_qa(store_with(qa_runs=(half,)), zero_cost, NOW).runs[0].board[:3]], [(NOW - 540, None), (NOW - 1260, NOW - 960), (NOW - 1200, NOW - 900)])
        # A stage done again shows no verdict beside its redo, whatever the record still holds of the run before.
        redo = dataclasses.replace(half, runs=half.runs[:2] + (sample.qa_stage_run(half, "qa_release", NOW - 600, "failed", attempt=2),))
        self.assertEqual(board(redo)[2], ("waiting", None, 2, "failed", None, None))
        # A run that waits for its start approval is starting; a phase closed gives its verdicts and makes the next phase due.
        starting = dataclasses.replace(checking, runs=(sample.qa_stage_run(checking, "qa_function", NOW - 100, "starting"),))
        self.assertEqual(board(starting)[0], ("starting", None, 1, "starting", None, None))
        judging = sample.qa_to_reported(received)
        judging = dataclasses.replace(judging, state="judging", verdict=None, verdicts=judging.verdicts[:3], runs=judging.runs[:3], events=judging.events[:-1], state_since=judging.runs[0].ended_at + 1)
        self.assertEqual(board(judging), [("finished", "READY", 1, "finished", None, None)] * 3 + [("waiting", None, 0, None, None, None)] * 2)
        # A stage that failed while the run went on is due again, so it waits; once the run stopped it is failed; a stop for cost
        # leaves the finished stages finished and the others not yet.
        failed = sample.qa_stage_run(checking, "qa_function", NOW - 300, "failed")
        again = machine.apply_qa(dataclasses.replace(checking, runs=(failed,)), sample.event("run_failed", "factory", NOW - 200, run=failed.id, detail="it broke"), sample.SETTINGS)
        self.assertEqual(board(again)[0], ("waiting", None, 1, "failed", None, None))
        stopped = again
        for at in (NOW - 150, NOW - 100):
            stopped = machine.apply_qa(stopped, sample.event("run_failed", "factory", at, run=failed.id, detail="it broke"), sample.SETTINGS)
        self.assertEqual((stopped.state, board(stopped)[0]), ("needs_attention", ("failed", None, 1, "failed", None, None)))
        self.assertEqual(board(sample.qa_stopped_for_cost(received)), [("finished", "READY", 1, "finished", None, None)] * 3 + [("not_yet", None, 0, None, None, None)] * 2)
        self.assertEqual(board(sample.qa_to_reported(received)), [("finished", "READY", 1, "finished", None, None)] * 5)
        self.assertEqual(board(sample.qa_to_reported(received, not_ready=("qa_release",)))[2], ("finished", "NOT-READY", 1, "finished", None, None))

    def test_the_detail_names_the_folder_of_the_request_as_a_whole_path(self):
        request = sample.issue_request()
        for given in (FOLDER, Path("factory")):  # a relative one is made whole too
            answer = api.detail(store_with(request), given, request.id, zero_cost, NOW)
            self.assertEqual(answer.folder_path, str(given.absolute() / "requests" / request.id))
            self.assertTrue(Path(answer.folder_path).is_absolute())

    def test_a_request_that_is_not_there(self):
        for request_id in ("req-ffffffffffff", "", "../state", None, ["req-0123456789ab"], {}):
            with self.subTest(request_id):
                self.refused(404, "not_found", api.detail, store_with(sample.issue_request()), FOLDER, request_id, zero_cost, NOW)

    def test_settings_status_and_actions_are_the_examples(self):
        store = factory_store.MemoryStore(sample.sample_state())
        pending, settled = sample.sample_actions()
        for outcome in reversed(settled):
            store.post(sample.action_for(outcome))
            store.settle(outcome)
        for action in pending:
            store.post(from_json(model.Action, to_json(action)))
        self.assertEqual(to_json(api.settings(store)), example("settings.json"))
        self.assertEqual(to_json(api.status(store, sample.T0 + 1330)), example("status.json"))
        self.assertEqual(to_json(api.actions(store)), {"pending": [to_json(action) for action in pending], "settled": example("actions.json")["settled"]})

    def test_the_status_says_when_the_resident_process_went_silent(self):
        store = factory_store.MemoryStore(sample.sample_state())  # it wrote alive=True, last ticked at T0 + 1300, and died
        self.assertTrue(api.status(store, sample.T0 + 1300 + api.SILENT_SECONDS).alive)
        self.assertFalse(api.status(store, sample.T0 + 1301 + api.SILENT_SECONDS).alive)
        slow = dataclasses.replace(sample.sample_state(), settings=dataclasses.replace(sample.SETTINGS, poll_seconds=600))
        self.assertTrue(api.status(factory_store.MemoryStore(slow), sample.T0 + 1300 + 1700).alive)

    def test_a_clock_that_was_set_back_does_not_bring_a_dead_process_to_life(self):
        ticked = sample.T0 + 1300
        for now, alive in ((ticked - 3600, False), (ticked - api.SILENT_SECONDS - 1, False), (ticked - api.SILENT_SECONDS, True), (ticked - 1, True), (ticked, True), (0, False)):
            with self.subTest(ago=ticked - now):
                self.assertEqual(api.status(factory_store.MemoryStore(sample.sample_state()), now).alive, alive)

    def test_an_action_settled_between_the_two_reads_is_shown_once_as_settled(self):
        store = store_with(sample.issue_request())
        action = api.post_action(store, "cancel", "owner-1", {"id": "req-0123456789ab"}).action
        waiting = store.inbox()
        store.settle(model.Outcome(action.id, NOW, True, action.request_id, "taken"))
        store.inbox = lambda: waiting  # as it was read a moment before
        answer = api.actions(store)
        self.assertEqual((answer.pending, [outcome.action_id for outcome in answer.settled]), ((), [action.id]))


class NoFactoryTest(Refusals):
    """A factory that never ran, and one whose state cannot be read, are two answers."""

    def setUp(self):
        made = tempfile.TemporaryDirectory(prefix="ahk-test-")
        self.addCleanup(made.cleanup)
        self.store = disk_store.DiskStore(Path(made.name).resolve() / "factory")
        self.folder = self.store.folder

    def test_a_factory_that_never_ran_answers_every_page(self):
        self.assertEqual(api.list_requests(self.store, zero_cost, NOW).requests, ())
        status = api.status(self.store)
        self.assertEqual((status.alive, status.pid, status.last_tick, status.inbox_pending), (False, None, None, 0))
        self.assertEqual(api.settings(self.store), model.Settings())
        self.assertEqual(api.actions(self.store), model.ActionList((), ()))
        self.refused(404, "not_found", api.post_action, self.store, "cancel", "owner-1", {"id": "req-0123456789ab"})
        self.assertFalse(self.folder.exists())
        api.post_action(self.store, "create", "owner-1", example("create.body.json"))  # it waits for the first start
        self.assertEqual(api.status(self.store).inbox_pending, 1)

    def test_an_action_that_cannot_be_opened_just_now_is_not_asked_for_twice(self):
        body = example("create.body.json")
        api.post_action(self.store, "create", "owner-1", body)
        for call in (lambda: api.post_action(self.store, "create", "owner-1", body), lambda: api.actions(self.store)):
            with mock.patch.object(Path, "read_bytes", side_effect=OSError(errno.EMFILE, "Too many open files")), self.assertRaisesRegex(OSError, "inbox/act-[0-9a-f]{12}.json cannot be read"):
                call()
        api.post_action(self.store, "create", "owner-1", body)
        self.assertEqual(len(os.listdir(self.folder / "inbox")), 1)

    def test_the_status_answers_with_a_warning_when_the_inbox_cannot_be_read(self):
        api.post_action(self.store, "create", "owner-1", example("create.body.json"))
        with unreadable("/inbox/"):  # before the first start, too
            status = api.status(self.store)
        self.assertEqual((status.inbox_pending, status.warnings), (0, ("inbox_unreadable",)))
        ran = dataclasses.replace(sample.sample_state(), revision=1)
        listed = os.listdir
        no_list = mock.patch.object(os, "listdir", lambda path: (_ for _ in ()).throw(OSError(errno.EMFILE, "Too many open files")) if str(path).endswith("/inbox") else listed(path))
        for revision, (known, expected) in enumerate((((), ("inbox_unreadable",)), (("gateway_unreachable",), ("gateway_unreachable", "inbox_unreadable")), (("inbox_unreadable", "gateway_unreachable"),) * 2), 1):
            last = dataclasses.replace(ran.status, warnings=known, inbox_pending=5)
            self.store.save(dataclasses.replace(ran, revision=revision, status=last))
            for broken in (unreadable("/inbox/"), no_list):
                with self.subTest(known=known), broken:
                    status = api.status(self.store, sample.T0 + 1330)
                    self.assertEqual(status, dataclasses.replace(last, alive=True, inbox_pending=5, warnings=expected))
                    self.assertEqual(from_json(model.FactoryStatus, to_json(status)), status)
                    self.assertLessEqual(set(status.warnings), set(model.WARNINGS))
                    for refused in (lambda: api.actions(self.store), lambda: api.post_action(self.store, "create", "owner-1", example("create.body.json"))):
                        self.assertRaises(OSError, refused)
            self.assertEqual((api.status(self.store).inbox_pending, api.status(self.store).warnings), (1, known))  # read again: counted again

    def test_a_requests_page_shows_the_outcomes_that_can_be_read(self):
        request = sample.to_approval(sample.issue_request())
        self.store.save(dataclasses.replace(model.empty_state(sample.SETTINGS), revision=1, requests=(request,)))
        ids = []
        for kind, body in (("cancel", {"id": request.id}), ("settings", {"cost_ceiling_usd": 30}), ("resume", {"id": request.id})):
            action = api.post_action(self.store, kind, "owner-1", body).action
            self.store.settle(model.Outcome(action.id, NOW, False, action.request_id, "not_needs_attention"))
            ids.append(action.id)

        def shown() -> list[str]:
            return [outcome.action_id for outcome in api.detail(self.store, FOLDER, request.id, zero_cost, NOW).outcomes]

        self.assertEqual(shown(), [ids[2], ids[0]])
        for part, expected in ((ids[1], [ids[2], ids[0]]), (ids[0], [ids[2]]), ("/settled/", [])):  # another's, one of its own, all
            with self.subTest(part), unreadable(part):
                self.assertEqual(shown(), expected)
                with self.assertRaisesRegex(OSError, "settled/act-[0-9a-f]{12}.json cannot be read"):
                    api.actions(self.store)
                action = api.post_action(self.store, "approve", "owner-1", {"id": request.id, "plan_hash": sample.PLAN_HASH}).action  # and its buttons work
                self.assertIn(action, self.store.inbox())
        self.store.outcomes = mock.Mock(side_effect=AssertionError("a state nobody can read is no page"))
        (self.folder / "state.json").write_text("{")
        self.refused(500, "state_unreadable", api.detail, self.store, FOLDER, request.id, zero_cost, NOW)

    def test_a_state_that_cannot_be_read_says_so_and_a_new_request_still_gets_in(self):
        self.folder.mkdir(parents=True)
        (self.folder / "state.json").write_text('{"version": 1, "rev')
        for call in (lambda: api.list_requests(self.store, zero_cost, NOW), lambda: api.detail(self.store, FOLDER, "req-0123456789ab", zero_cost, NOW), lambda: api.settings(self.store), lambda: api.status(self.store)):
            self.refused(500, "state_unreadable", call)
        api.post_action(self.store, "create", "owner-1", example("create.body.json"))
        self.assertEqual(len(api.actions(self.store).pending), 1)


class PostingTest(Refusals):
    def setUp(self):
        self.request = sample.to_approval(sample.issue_request())
        self.store = store_with(self.request, sample.page_request(), qa_runs=sample.sample_qa_runs())

    def post(self, kind: str, body, by: str = "owner-1") -> model.Action:
        answer = api.post_action(self.store, kind, by, body)
        self.assertEqual(from_json(model.ActionAccepted, to_json(answer)), answer)
        return answer.action

    def test_each_button_puts_its_action_in_the_inbox_with_who_pressed_it_and_when(self):
        approve = {**example("approve.body.json"), "plan_hash": sample.PLAN_HASH}
        for kind, body, request_id, qa_run_id, data in (
            ("create", example("create.body.json"), None, None, example("create.body.json")),
            ("approve", approve, self.request.id, None, {"plan_hash": sample.PLAN_HASH}),
            ("resume", example("resume.body.json"), self.request.id, None, {}),
            ("cancel", example("cancel.body.json"), self.request.id, None, {}),
            ("settings", example("settings.body.json"), None, None, example("settings.body.json")),
            ("qa_create", example("qa-create.body.json"), None, None, example("qa-create.body.json")),
            ("qa_cancel", example("qa-cancel.body.json"), None, sample.QA_ID, {}),
            ("qa_resume", example("qa-resume.body.json"), None, sample.QA_PAGE_ID, {}),
        ):
            with self.subTest(kind):
                with mock.patch.object(api.time, "time", return_value=NOW):
                    action = self.post(kind, body, "owner-7")
                self.assertEqual((action.kind, action.by, action.request_id, action.qa_run_id, action.data), (kind, "owner-7", request_id, qa_run_id, data))
                self.assertAlmostEqual(action.at, NOW, places=3)
                self.assertIn(action, self.store.inbox())
        self.assertEqual(set(to_json(api.ActionAccepted(action))["action"]), set(example("action-accepted.json")["action"]))

    def test_an_approval_carries_the_plan_the_page_showed_and_counts_for_no_other(self):
        t = self.request.updated_at
        # The page shows `self.request`; meanwhile the issue is edited and another plan comes up.
        now = sample.with_new_text(self.request, t + 1)
        for step in (sample.event("intake_done", "role:ahk-product", t + 2), sample.event("plan_done", "role:ahk-delivery", t + 3, units=sample.UNITS[:1], plan_hash=PLAN_B), sample.event("plan_check_ready", "factory", t + 4)):
            now = machine.apply(now, step, sample.SETTINGS)
        self.store = store_with(now)

        def outcome_of(shown: str) -> str:
            action = self.post("approve", {"id": now.id, "plan_hash": shown})
            self.assertEqual(action.data, {"plan_hash": shown})
            data = sample.approval_data(t + 5, by=action.by, via="page", event_id=None, input_hash=now.input.hash)
            data["approval"]["plan_hash"] = action.data["plan_hash"]
            return machine.apply(now, sample.event("approved", "person:page", t + 5, **data), sample.SETTINGS).state

        with self.assertRaises(machine.IllegalTransition):
            outcome_of(sample.PLAN_HASH)
        self.assertEqual(outcome_of(PLAN_B), "building")

    def test_an_approval_counts_after_the_clock_was_set_back_and_still_only_for_its_plan(self):
        shown = self.request
        t = shown.updated_at
        changed = sample.with_new_text(shown, t + 1)  # the same request with another plan by now
        for step in (sample.event("intake_done", "role:ahk-product", t + 2), sample.event("plan_done", "role:ahk-delivery", t + 3, units=sample.UNITS[:1], plan_hash=PLAN_B), sample.event("plan_check_ready", "factory", t + 4)):
            changed = machine.apply(changed, step, sample.SETTINGS)

        def approve(holds: model.Request, plan_hash: str, now: float) -> tuple[model.Action, model.Request]:
            self.store = store_with(holds)
            with mock.patch.object(api.time, "time", return_value=now):
                self.post("create", example("create.body.json"))  # one that waits already
                action = self.post("approve", {"id": holds.id, "plan_hash": plan_hash})
            self.assertEqual([one.kind for one in self.store.inbox()], ["create", "approve"])
            data = sample.approval_data(action.at, by=action.by, via="page", event_id=None, input_hash=holds.input.hash)
            data["approval"]["plan_hash"] = action.data["plan_hash"]
            return action, machine.apply(holds, sample.event("approved", "person:page", now, **data), sample.SETTINGS)

        for back in (2, 600, 365 * 86400):
            with self.subTest(back=back):
                action, after = approve(shown, sample.PLAN_HASH, shown.state_since - back)
                self.assertEqual((action.at, after.state, after.approval.at), (shown.state_since, "building", shown.state_since))
                self.assertEqual(approve(changed, PLAN_B, changed.state_since - back)[1].state, "building")
                for holds, plan_hash in ((changed, sample.PLAN_HASH), (shown, PLAN_B)):  # the plan before, and one that never was
                    with self.assertRaisesRegex(machine.IllegalTransition, "another plan than this request holds"):
                        approve(holds, plan_hash, holds.state_since - back)
        self.assertAlmostEqual(approve(shown, sample.PLAN_HASH, shown.state_since + 30)[0].at, shown.state_since + 30, places=3)  # a clock that is right is kept

    def test_only_an_approval_is_moved_to_the_time_its_request_came_up(self):
        early = self.request.state_since - 600
        for kind in ("resume", "cancel", "settings", "create", "approve"):
            with self.subTest(kind), mock.patch.object(api.time, "time", return_value=early):
                self.store = store_with(self.request)
                body = {**example(f"{kind}.body.json"), "plan_hash": sample.PLAN_HASH} if kind == "approve" else example(f"{kind}.body.json")
                self.assertEqual(self.post(kind, body).at, self.request.state_since if kind == "approve" else early)

    def test_an_approval_that_names_no_plan_is_refused_and_not_filled_in(self):
        for body in ({}, {"plan_hash": None}, {"plan_hash": ""}, {"plan_hash": "C" * 64}, {"plan_hash": "c" * 63}, {"plan_hash": "c" * 64 + "\n"}, {"plan_hash": 5}, {"plan_hash": [sample.PLAN_HASH]}):
            with self.subTest(body):
                self.refused(400, "bad_request", api.post_action, self.store, "approve", "owner-1", {"id": self.request.id, **body})
        self.assertEqual(self.store.inbox(), [])

    def test_a_body_of_another_form_is_refused_and_nothing_is_posted(self):
        create = example("create.body.json")
        for kind, body in (
            ("create", {**create, "title": "  "}), ("create", {**create, "title": 1}), ("create", {**create, "title": "t" * 513}), ("create", {**create, "body": "b" * 65537}),
            ("create", {**create, "repo": "../x"}), ("create", {**create, "by": "someone"}), ("create", {"title": "t"}), ("create", {**create, "body": "half \ud800"}), ("create", None), ("create", []),
            ("resume", {"id": self.request.id, "plan_hash": sample.PLAN_HASH}), ("cancel", {}), ("cancel", self.request.id),
            ("settings", {"repo": "someone/else"}), ("settings", {"unknown": 1}), ("settings", {"stage_retries": 99}), ("settings", {"cost_ceiling_usd": float("nan")}), ("settings", {"cost_ceiling_usd": "20"}),
            ("settings", {"labels": {"trigger": "x"}}), ("settings", {"labels": {**to_json(model.Labels()), "approve": "factory:awaiting-approval"}}), ("settings", {"labels": {**to_json(model.Labels()), "stop": "Factory"}}), ("settings", {"labels": {**to_json(model.Labels()), "state_prefix": "p" * 49}}), ("settings", {"role_models": {"nobody": "opus"}}),
            ("settings", {"role_efforts": {"ahk-developer": "huge"}}), ("settings", {"role_efforts": {"nobody": "high"}}), ("settings", {"role_efforts": {"ahk-developer": ""}}),
            ("settings", {"max_parallel_units": 0}), ("settings", {"max_parallel_units": -1}), ("settings", {"max_parallel_units": "2"}), ("settings", {"max_parallel_units": 2.5}), ("settings", {"max_parallel_units": 13}),
            ("merge", {"id": self.request.id}), ("", {}), (None, {}),
            ("qa_create", {}), ("qa_create", {"target": "a b"}), ("qa_create", {"target": "-x"}), ("qa_create", {"target": "a/../b"}), ("qa_create", {"target": "v1@{1}"}), ("qa_create", {"target": "#12", "id": sample.QA_ID}),
            ("qa_create", {"target": 12}), ("qa_create", {"target": "t" * 201}), ("qa_cancel", {}), ("qa_cancel", {"id": sample.QA_ID, "plan_hash": sample.PLAN_HASH}), ("qa_resume", {"target": "#12"}),
        ):
            with self.subTest(kind=kind, body=str(body)[:60]):
                self.refused(400, "bad_request", api.post_action, self.store, kind, "owner-1", body)
        for by in ("", None, 7, "o" * 129):
            with self.subTest(by=str(by)[:5]):
                self.refused(400, "bad_request", api.post_action, self.store, "cancel", by, {"id": self.request.id})
        self.assertEqual(self.store.inbox(), [])

    def test_a_qa_run_that_does_not_exist_is_refused(self):
        for run_id in ("qa-ffffffffffff", self.request.id, "../x", None, [], 5, sample.QA_ID.upper()):
            for kind in ("qa_cancel", "qa_resume"):
                with self.subTest(kind=kind, run_id=run_id):
                    self.refused(404, "not_found", api.post_action, self.store, kind, "owner-1", {"id": run_id})
        self.assertEqual(self.store.inbox(), [])
        self.assertEqual(self.post("qa_cancel", {"id": sample.QA_ID}).qa_run_id, sample.QA_ID)

    def test_a_request_that_does_not_exist_is_refused(self):
        for request_id in ("req-ffffffffffff", "../x", None, [], 5):
            with self.subTest(request_id):
                self.refused(404, "not_found", api.post_action, self.store, "cancel", "owner-1", {"id": request_id})
        self.assertEqual(self.store.inbox(), [])

    def test_whether_the_state_allows_it_is_left_to_the_resident_process(self):
        self.assertEqual(self.post("approve", {"id": "req-ba9876543210", "plan_hash": PLAN_B}).kind, "approve")  # `received`: no plan yet
        self.assertEqual(self.post("resume", {"id": self.request.id}).kind, "resume")  # it is not stopped

    def test_the_same_press_twice_waits_once(self):
        body = {"id": self.request.id, "plan_hash": sample.PLAN_HASH}
        first = self.post("approve", body)
        self.assertEqual(self.post("approve", body), first)
        self.assertNotEqual(self.post("approve", {**body, "plan_hash": PLAN_B}), first)
        self.store.settle(model.Outcome(first.id, NOW, False, first.request_id, "not_awaiting_approval"))
        self.assertNotEqual(self.post("approve", body), first)  # once answered, asking again is a new press

    def test_a_double_click_that_arrives_as_two_requests_at_once_waits_once(self):
        made = tempfile.TemporaryDirectory(prefix="ahk-test-")
        self.addCleanup(made.cleanup)
        for store in (self.store, disk_store.DiskStore(Path(made.name) / "factory")):
            with self.subTest(type(store).__name__):
                self.store, read, write = store, store.inbox, store.post

                def slow_inbox(read=read):
                    found = read()
                    time.sleep(0.02)  # long enough for the other request to look as well, were it let in
                    return found

                def slow_post(action, write=write):
                    time.sleep(0.02)  # and here, were it let in before this one is written
                    write(action)

                store.inbox, store.post = slow_inbox, slow_post
                presses = [threading.Thread(target=self.post, args=("create", example("create.body.json"))) for _ in range(4)]
                for press in presses:
                    press.start()
                for press in presses:
                    press.join()
                self.assertEqual([action.kind for action in read()], ["create"])

    def test_settings_a_factory_has_already_are_saved_as_they_are(self):
        """The page sends what it was given, whole or in part, also when no label was renamed."""
        renamed = model.Labels(trigger="ai", approve="ai-ok", stop="ai-stop", state_prefix="ai:")
        for name, labels in (("the shipped ones", model.Labels()), ("renamed ones", renamed)):
            for settings in (dataclasses.replace(sample.SETTINGS, labels=labels), model.Settings(labels=labels)):
                with self.subTest(name, repo=settings.repo):
                    self.store = store_with(settings=settings)
                    whole = {key: value for key, value in to_json(api.settings(self.store)).items() if key != "repo"}
                    for changes in (whole, {"labels": whole["labels"]}, {"cost_ceiling_usd": 30}, example("settings.body.json")):
                        self.assertEqual(self.post("settings", changes).data, changes)

    def test_of_settings_set_back_and_forth_the_last_stays_the_last(self):
        for value in (30, 20, 30):
            self.post("settings", {"cost_ceiling_usd": value})
        self.assertEqual([action.data["cost_ceiling_usd"] for action in sorted(self.store.inbox(), key=lambda action: action.at)], [30, 20, 30])

    def test_the_last_press_is_the_last_whatever_the_clock_does(self):
        made = tempfile.TemporaryDirectory(prefix="ahk-test-")
        self.addCleanup(made.cleanup)
        for store in (self.store, disk_store.DiskStore(Path(made.name) / "factory")):
            self.store = store
            waiting = len(store.inbox())
            clock = [NOW, NOW - 10, NOW - 10, NOW - 86400, NOW + 5, NOW + 5]  # set back, standing still, set back far, on again
            for value, now in enumerate(clock, 1):
                with mock.patch.object(api.time, "time", return_value=now):
                    self.post("settings", {"cost_ceiling_usd": value})
            found = store.inbox()[waiting:]
            self.assertEqual([action.data["cost_ceiling_usd"] for action in found], [1, 2, 3, 4, 5, 6])
            self.assertEqual(len({action.at for action in found}), 6)
            self.assertTrue(all(action.at - NOW < 5.001 for action in found))  # later by the smallest step, not by a second

    def test_of_presses_at_once_none_shares_its_time(self):
        with mock.patch.object(api.time, "time", return_value=NOW):
            presses = [threading.Thread(target=self.post, args=("settings", {"cost_ceiling_usd": value})) for value in range(1, 21)]
            for press in presses:
                press.start()
            for press in presses:
                press.join()
        self.assertEqual(len({action.at for action in self.store.inbox()}), 20)

    def test_a_title_is_one_line_a_person_can_see(self):
        create = example("create.body.json")
        no = {
            "line break": "one\ntwo", "return": "one\rtwo", "at the end": "one\n", "tab": "one\ttwo", "NUL": "a\x00b", "ESC": "\x1b[31mred", "DEL": "a\x7f", "NEL": "a\x85b", "line separator": "a\u2028b", "paragraph": "a\u2029b",
            "turned": "safe \u202egnp.exe", "embedded": "a\u202ab\u202c", "isolate": "a\u2067b\u2069", "mark": "a\u200fb", "arabic mark": "a\u061cb",
            "zero width": "\u200b\u200d\u2060\ufeff", "soft hyphen": "\u00ad", "selectors": "\ufe0f\ufe0e", "filler": "\u3164\uffa0", "braille blank": "\u2800 \u2800", "wide space": "\u3000\u00a0", "accent alone": "\u0301", "tags": "\U000e0041\U000e0042", "private": "\ue000",
        }
        for name, title in no.items():
            with self.subTest(name):
                self.refused(400, "bad_request", api.post_action, self.store, "create", "owner-1", {**create, "title": title})
        self.assertEqual(self.store.inbox(), [])
        # A pasted title can carry a mark nobody sees: the refusal says what helps.
        self.assertIn("type it again if it was pasted", self.refused(400, "bad_request", api.post_action, self.store, "create", "owner-1", {**create, "title": no["mark"]}).message)
        yes = (
            "承認の画面を直す", "全角　スペースと「かぎ」", "が\u3099", "🏭", "👩\u200d💻 の名前", "❤\ufe0f", "👍🏽", "🏴\U000e0067\U000e0062\U000e0065\U000e006e\U000e0067\U000e007f", "1\ufe0f\u20e3", "🇯🇵",
            "\U0001fae9", "\U0001faea",  # emoji of 2024 and 2025: one or both are unknown to Python 3.12
            "Zażółć", "مرحبا", "שלום", "हिन्दी", "e\u0301", "$", "...", "a\u200bb", " padded ",
        )
        for title in yes:
            with self.subTest(title):
                self.assertEqual(self.post("create", {**create, "title": title}).data["title"], title)
        body = "## One\n\tand two\r\n"  # the body is a text and not a line
        self.assertEqual(self.post("create", {**create, "body": body}).data["body"], body)

    def test_an_action_is_by_the_person_the_gateway_signed_for(self):
        """From the headers of a forwarded request to the inbox, as the server is to do it."""
        gateway = proxy_auth.Gateway(SECRET, clock=lambda: NOW)
        target, body = "/api/factory/requests/cancel", json.dumps({"id": self.request.id}).encode()
        headers = gateway_headers("POST", target, body, now=NOW, owner_id="U-42")
        self.assertTrue(gateway.forwarded("POST", target, body, headers))
        who = gateway.principal("POST", target, body, headers)
        self.assertEqual(who.kind, proxy_auth.OWNER_SESSION)
        self.assertEqual(self.post("cancel", json.loads(body), who.owner_id).by, "U-42")

    def test_the_inbox_of_a_factory_that_does_not_run_does_not_grow_for_ever(self):
        for number in range(api.MAX_WAITING):
            self.store.post(model.Action(f"act-{number:012x}", "settings", sample.T0 + number, "owner-1", None, {}))
        self.refused(409, "inbox_full", api.post_action, self.store, "cancel", "owner-1", {"id": self.request.id})


if __name__ == "__main__":
    unittest.main()
