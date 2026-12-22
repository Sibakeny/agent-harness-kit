"""The factory's state machine: the happy path, every stop, a restart in the middle, an edit after approval."""
import copy
import dataclasses
import unittest

import backend_path  # noqa: F401
import factory_sample as sample
from factory_sample import HEAD_1, HEAD_2, MERGE_SHA, PLAN_HASH, REPO, SETTINGS, event

from factory import machine, model


class TablesTest(unittest.TestCase):
    def test_every_row_names_known_states_events_guards_and_reasons(self):
        machine.check_tables()

    def test_every_state_that_runs_a_role_has_a_way_out_and_every_stop_has_a_reason(self):
        for state, stages in model.STAGES_OF_STATE.items():
            table = machine.UNIT_TRANSITIONS if model.STAGES[stages[0]]["unit"] else machine.REQUEST_TRANSITIONS
            events = {row.event for row in table if row.state == state}
            self.assertTrue(events, state)
            self.assertIn("run_failed", events, state)
            self.assertIn("run_blocked_on_approval", events, state)
        for row in (*machine.REQUEST_TRANSITIONS, *machine.UNIT_TRANSITIONS):
            if row.to in ("needs_attention", "failed"):
                self.assertIn(row.reason, model.ATTENTION_REASONS, row)

    def test_a_person_can_cancel_from_every_state_but_the_terminal_ones(self):
        states = {row.state for row in machine.REQUEST_TRANSITIONS if row.event == "cancelled"}
        self.assertEqual(states, set(model.REQUEST_STATES) - set(model.TERMINAL_REQUEST_STATES))


class HappyPathTest(unittest.TestCase):
    def test_an_issue_request_goes_from_received_to_done_through_two_units(self):
        request = sample.issue_request()
        self.assertEqual(request.state, "received")
        request = sample.to_approval(request)
        self.assertEqual(request.state, "awaiting_approval")
        self.assertEqual([spec.id for spec in request.plan_units], ["u1", "u2"])
        self.assertEqual(request.plan_hash, PLAN_HASH)
        self.assertEqual(request.units, ())
        request = sample.to_building(request)
        self.assertEqual(request.state, "building")
        self.assertEqual(request.approval.by, "maintainer")
        self.assertEqual(request.frozen.hash, sample.HASH_A)
        self.assertEqual([unit.state for unit in request.units], ["queued", "queued"])
        self.assertEqual(request.units[1].branch, "factory/req-0123456789ab-u2-request-list")
        self.assertEqual(machine.next_unit(request).spec.id, "u1")
        request = sample.unit_to_merged(request, "u1", 101)
        self.assertEqual(request.state, "building")
        self.assertEqual(request.unit("u1").state, "merged")
        self.assertEqual(request.unit("u1").pr.merged_sha, MERGE_SHA)
        self.assertEqual(machine.next_unit(request).spec.id, "u2")
        request = sample.unit_to_merged(request, "u2", 102)
        self.assertEqual(request.state, "done")
        self.assertEqual([e.kind for e in request.events][:5], ["created", "intake_started", "intake_done", "plan_done", "plan_check_ready"])
        self.assertEqual(request.events[-1].kind, "merged")

    def test_a_ui_unit_is_designed_before_it_is_implemented_and_a_code_unit_is_not(self):
        request = sample.to_building(sample.issue_request())
        t = request.updated_at
        started = machine.apply(request, event("unit_started", "factory", t + 1, "u1"), SETTINGS)
        self.assertEqual(started.unit("u1").state, "implementing")
        with self.assertRaises(machine.IllegalTransition):
            machine.apply(started, event("design_done", "role:ahk-design", t + 2, "u1"), SETTINGS)
        request = sample.unit_to_merged(request, "u1", 101)
        started = machine.apply(request, event("unit_started", "factory", request.updated_at + 1, "u2"), SETTINGS)
        self.assertEqual(started.unit("u2").state, "designing")

    def test_stages_due_name_the_roles_to_run_in_each_state(self):
        request = sample.issue_request()
        self.assertEqual(machine.stages_due(request), ())
        request = machine.apply(request, event("intake_started", "factory", sample.T0 + 1), SETTINGS)
        self.assertEqual(machine.stages_due(request), (("intake", None),))
        request = machine.apply(request, event("intake_done", "role:ahk-product", sample.T0 + 2), SETTINGS)
        self.assertEqual(machine.stages_due(request), (("design_plan", None), ("split", None)))
        request = sample.to_building(sample.issue_request())
        self.assertEqual(machine.stages_due(request), ())  # nothing started yet
        request = machine.apply(request, event("unit_started", "factory", request.updated_at + 1, "u1"), SETTINGS)
        self.assertEqual(machine.stages_due(request), (("implement", "u1"),))
        request = machine.apply(request, event("implement_done", "role:ahk-developer", request.updated_at + 1, "u1"), SETTINGS)
        self.assertEqual(machine.stages_due(request), (("verify", "u1"), ("security", "u1")))

    def test_one_unit_moves_at_a_time_and_a_unit_waits_for_what_it_depends_on(self):
        request = sample.to_building(sample.issue_request())
        request = machine.apply(request, event("unit_started", "factory", request.updated_at + 1, "u1"), SETTINGS)
        self.assertIsNone(machine.next_unit(request))
        with self.assertRaises(machine.IllegalTransition):
            machine.apply(request, event("unit_started", "factory", request.updated_at + 1, "u3"), SETTINGS)
        # A plan whose order contradicts its dependencies: u1 depends on u2 and comes first, so nothing starts.
        units = copy.deepcopy(sample.UNITS)
        units[0]["depends_on"], units[1]["depends_on"] = ["u2"], []
        twisted = sample.issue_request()
        t = twisted.updated_at
        for step in (
            event("intake_started", "factory", t + 1),
            event("intake_done", "role:ahk-product", t + 2),
            event("plan_done", "role:ahk-delivery", t + 3, units=units, plan_hash=PLAN_HASH),
            event("plan_check_ready", "factory", t + 4),
            event("approved", "person:maintainer", t + 5, **sample.approval_data(t + 5)),
        ):
            twisted = machine.apply(twisted, step, SETTINGS)
        self.assertIsNone(machine.next_unit(twisted))


class PlanTest(unittest.TestCase):
    def test_a_not_ready_plan_goes_back_to_planning_once_and_then_stops(self):
        request = sample.issue_request()
        t = request.updated_at
        request = machine.apply(request, event("intake_started", "factory", t + 1), SETTINGS)
        request = machine.apply(request, event("intake_done", "role:ahk-product", t + 2), SETTINGS)
        request = machine.apply(request, event("plan_done", "role:ahk-delivery", t + 3, units=sample.UNITS, plan_hash=PLAN_HASH), SETTINGS)
        request = machine.apply(request, event("plan_check_not_ready", "factory", t + 4), SETTINGS)
        self.assertEqual((request.state, request.plan_not_ready_count), ("planning", 1))
        request = machine.apply(request, event("plan_done", "role:ahk-delivery", t + 5, units=sample.UNITS, plan_hash=PLAN_HASH), SETTINGS)
        request = machine.apply(request, event("plan_check_not_ready", "factory", t + 6), SETTINGS)
        self.assertEqual(request.state, "needs_attention")
        self.assertEqual(request.attention.reason, "plan_not_ready_twice")
        self.assertEqual(request.attention.resume_to, "planning")
        self.assertEqual(request.attention.actions, ("resume", "cancel"))
        resumed = machine.apply(request, event("resumed", "person:page", t + 7), SETTINGS)
        self.assertEqual((resumed.state, resumed.plan_not_ready_count, resumed.attention), ("planning", 0, None))

    def test_the_approval_must_be_of_this_text_and_this_plan(self):
        request = sample.to_approval(sample.issue_request())
        t = request.updated_at
        other_plan = sample.approval_data(t + 1)
        other_plan["approval"]["plan_hash"] = sample.HASH_B
        with self.assertRaises(machine.IllegalTransition):
            machine.apply(request, event("approved", "person:maintainer", t + 1, **other_plan), SETTINGS)
        other_text = sample.approval_data(t + 1)
        other_text["frozen"]["hash"] = sample.HASH_B
        with self.assertRaises(machine.IllegalTransition):
            machine.apply(request, event("approved", "person:maintainer", t + 1, **other_text), SETTINGS)
        with self.assertRaises(machine.IllegalTransition):
            machine.apply(request, event("approved", "person:maintainer", t + 1), SETTINGS)  # no approval at all

    def test_a_role_cannot_approve_and_a_person_cannot_review(self):
        request = sample.to_approval(sample.issue_request())
        t = request.updated_at
        with self.assertRaises(machine.IllegalTransition):
            machine.apply(request, event("approved", "role:ahk-product", t + 1, **sample.approval_data(t + 1)), SETTINGS)
        with self.assertRaises(machine.IllegalTransition):
            machine.apply(request, event("approved", "factory", t + 1, **sample.approval_data(t + 1)), SETTINGS)
        building = machine.apply(request, event("approved", "person:maintainer", t + 1, **sample.approval_data(t + 1)), SETTINGS)
        t = building.updated_at
        for step in (
            event("unit_started", "factory", t + 1, "u1"),
            event("implement_done", "role:ahk-developer", t + 2, "u1"),
            event("verify_passed", "factory", t + 3, "u1"),
            event("pr_ready", "factory", t + 4, "u1", number=101, url=f"https://github.com/{REPO}/pull/101", head=HEAD_1),
            event("ci_green", "github", t + 5, "u1", head=HEAD_1),
        ):
            building = machine.apply(building, step, SETTINGS)
        with self.assertRaises(machine.IllegalTransition):
            machine.apply(building, event("review_ready", "person:maintainer", t + 6, "u1", head=HEAD_1), SETTINGS)
        with self.assertRaises(machine.IllegalTransition):
            machine.apply(building, event("review_ready", "role:ahk-product-lead", t + 6, "u1", head=HEAD_1), SETTINGS)

    def test_a_page_approval_is_recorded_with_its_channel(self):
        request = sample.to_approval(sample.page_request())
        t = request.updated_at
        data = sample.approval_data(t + 1, by="owner-1", via="page", event_id=None)
        approved = machine.apply(request, event("approved", "person:page", t + 1, **data), SETTINGS)
        self.assertEqual((approved.approval.via, approved.approval.by, approved.approval.event_id), ("page", "owner-1", None))


class UnitStopsTest(unittest.TestCase):
    """Each failure path of decision 5 ends in needs_attention with its reason, and resume puts the unit back."""

    def setUp(self):
        self.request = sample.to_building(sample.issue_request())
        t = self.request.updated_at
        for step in (
            event("unit_started", "factory", t + 1, "u1"),
            event("implement_done", "role:ahk-developer", t + 2, "u1"),
            event("verify_passed", "factory", t + 3, "u1"),
            event("pr_ready", "factory", t + 4, "u1", number=101, url=f"https://github.com/{REPO}/pull/101", head=HEAD_1),
        ):
            self.request = machine.apply(self.request, step, SETTINGS)
        self.t = self.request.updated_at

    def test_repeated_red_ci_stops_the_request_after_the_limit(self):
        request, t = self.request, self.t
        for round_ in range(SETTINGS.max_ci_red - 1):
            request = machine.apply(request, event("ci_red", "github", t + 1, "u1", head=HEAD_1), SETTINGS)
            self.assertEqual((request.unit("u1").state, request.unit("u1").ci_red_count), ("fixing", round_ + 1))
            request = machine.apply(request, event("fix_done", "role:ahk-developer", t + 2, "u1"), SETTINGS)
            request = machine.apply(request, event("verify_passed", "factory", t + 3, "u1"), SETTINGS)
            request = machine.apply(request, event("pr_ready", "factory", t + 4, "u1", number=101, url=f"https://github.com/{REPO}/pull/101", head=HEAD_2), SETTINGS)
            self.assertEqual(request.unit("u1").pr.head, HEAD_2)
        request = machine.apply(request, event("ci_red", "github", t + 5, "u1", head=HEAD_2), SETTINGS)
        self.assertEqual(request.state, "needs_attention")
        self.assertEqual(request.unit("u1").state, "failed")
        self.assertEqual(request.attention.reason, "ci_red_repeatedly")
        self.assertEqual(request.attention.unit_id, "u1")
        self.assertEqual(request.unit("u1").resume_to, "fixing")
        resumed = machine.apply(request, event("resumed", "person:page", t + 6), SETTINGS)
        self.assertEqual((resumed.state, resumed.unit("u1").state, resumed.unit("u1").ci_red_count), ("building", "fixing", 0))
        self.assertIsNone(resumed.attention)

    def test_a_second_not_ready_review_stops_the_request(self):
        request, t = self.request, self.t
        request = machine.apply(request, event("ci_green", "github", t + 1, "u1", head=HEAD_1), SETTINGS)
        request = machine.apply(request, event("review_not_ready", "role:ahk-architecture-reviewer", t + 2, "u1", head=HEAD_1), SETTINGS)
        self.assertEqual(request.unit("u1").state, "fixing")
        for step in (
            event("fix_done", "role:ahk-developer", t + 3, "u1"),
            event("verify_passed", "factory", t + 4, "u1"),
            event("pr_ready", "factory", t + 5, "u1", number=101, url=f"https://github.com/{REPO}/pull/101", head=HEAD_2),
            event("ci_green", "github", t + 6, "u1", head=HEAD_2),
        ):
            request = machine.apply(request, step, SETTINGS)
        request = machine.apply(request, event("review_not_ready", "role:ahk-architecture-reviewer", t + 7, "u1", head=HEAD_2), SETTINGS)
        self.assertEqual((request.state, request.attention.reason), ("needs_attention", "review_not_ready_twice"))

    def test_a_run_that_waits_for_a_tool_approval_stops_at_once(self):
        request, t = self.request, self.t
        request = machine.apply(request, event("ci_red", "github", t + 1, "u1", head=HEAD_1), SETTINGS)
        request = machine.apply(request, event("run_blocked_on_approval", "factory", t + 2, "u1", detail="ahk-developer: reaped while awaiting approval"), SETTINGS)
        self.assertEqual((request.state, request.attention.reason), ("needs_attention", "awaiting_tool_approval"))
        self.assertEqual(request.attention.detail, "ahk-developer: reaped while awaiting approval")
        self.assertEqual(request.unit("u1").resume_to, "fixing")
        resumed = machine.apply(request, event("resumed", "person:page", t + 3), SETTINGS)
        self.assertEqual(resumed.unit("u1").state, "fixing")

    def test_the_cost_ceiling_stops_the_request_and_resume_goes_back_to_where_it_was(self):
        request, t = self.request, self.t
        stopped = machine.apply(request, event("cost_ceiling_reached", "factory", t + 1, cost=21.5), SETTINGS)
        self.assertEqual((stopped.state, stopped.attention.reason, stopped.attention.resume_to), ("needs_attention", "cost_ceiling", "building"))
        self.assertEqual(stopped.unit("u1").state, "awaiting_ci")  # the unit is left where it was
        resumed = machine.apply(stopped, event("resumed", "person:page", t + 2), SETTINGS)
        self.assertEqual((resumed.state, resumed.unit("u1").state), ("building", "awaiting_ci"))
        before = sample.to_approval(sample.issue_request())
        stopped = machine.apply(before, event("cost_ceiling_reached", "factory", before.updated_at + 1), SETTINGS)
        self.assertEqual(stopped.attention.resume_to, "awaiting_approval")

    def test_a_run_that_fails_is_retried_up_to_the_limit_then_stops(self):
        request, t = self.request, self.t
        request = machine.apply(request, event("ci_red", "github", t + 1, "u1", head=HEAD_1), SETTINGS)
        for attempt in range(SETTINGS.stage_retries):
            request = machine.apply(request, event("run_failed", "factory", t + 2, "u1"), SETTINGS)
            self.assertEqual((request.unit("u1").state, request.unit("u1").stage_failures), ("fixing", attempt + 1))
        request = machine.apply(request, event("run_timed_out", "clock", t + 3, "u1"), SETTINGS)
        self.assertEqual((request.state, request.attention.reason), ("needs_attention", "run_failed_repeatedly"))
        self.assertEqual(request.unit("u1").resume_to, "fixing")

    def test_a_check_or_a_verdict_for_another_head_moves_nothing(self):
        request, t = self.request, self.t
        with self.assertRaises(machine.IllegalTransition):
            machine.apply(request, event("ci_green", "github", t + 1, "u1", head=HEAD_2), SETTINGS)
        request = machine.apply(request, event("ci_green", "github", t + 1, "u1", head=HEAD_1), SETTINGS)
        with self.assertRaises(machine.IllegalTransition):
            machine.apply(request, event("review_ready", "role:ahk-architecture-reviewer", t + 2, "u1", head=HEAD_2), SETTINGS)
        request = machine.apply(request, event("review_ready", "role:ahk-architecture-reviewer", t + 2, "u1", head=HEAD_1), SETTINGS)
        self.assertEqual(request.unit("u1").state, "merging")
        with self.assertRaises(machine.IllegalTransition):
            machine.apply(request, event("merged", "github", t + 3, "u1", head=HEAD_2, sha=MERGE_SHA), SETTINGS)

    def test_a_failed_merge_goes_back_to_preparing_the_pull_request_then_stops(self):
        request, t = self.request, self.t
        request = machine.apply(request, event("ci_green", "github", t + 1, "u1", head=HEAD_1), SETTINGS)
        request = machine.apply(request, event("review_ready", "role:ahk-architecture-reviewer", t + 2, "u1", head=HEAD_1), SETTINGS)
        request = machine.apply(request, event("merge_failed", "factory", t + 3, "u1", detail="not mergeable: behind main"), SETTINGS)
        self.assertEqual(request.unit("u1").state, "preparing_pr")
        for step in (
            event("pr_ready", "factory", t + 4, "u1", number=101, url=f"https://github.com/{REPO}/pull/101", head=HEAD_2),
            event("ci_green", "github", t + 5, "u1", head=HEAD_2),
            event("review_ready", "role:ahk-architecture-reviewer", t + 6, "u1", head=HEAD_2),
            event("merge_failed", "factory", t + 7, "u1"),
        ):
            request = machine.apply(request, step, SETTINGS)
        self.assertEqual((request.state, request.attention.reason), ("needs_attention", "merge_failed_repeatedly"))

    def test_a_failed_verification_goes_to_fixing_and_the_limit_stops_it(self):
        request = sample.to_building(sample.issue_request())
        t = request.updated_at
        request = machine.apply(request, event("unit_started", "factory", t + 1, "u1"), SETTINGS)
        request = machine.apply(request, event("implement_done", "role:ahk-developer", t + 2, "u1"), SETTINGS)
        for round_ in range(SETTINGS.max_verify_failed - 1):
            request = machine.apply(request, event("verify_failed", "factory", t + 3, "u1", detail="2 tests failed"), SETTINGS)
            self.assertEqual(request.unit("u1").state, "fixing")
            request = machine.apply(request, event("fix_done", "role:ahk-developer", t + 4, "u1"), SETTINGS)
        request = machine.apply(request, event("verify_failed", "factory", t + 5, "u1"), SETTINGS)
        self.assertEqual((request.state, request.attention.reason), ("needs_attention", "verify_failed_repeatedly"))

    def test_unattended_running_not_possible_stops_the_request(self):
        request = sample.to_building(sample.issue_request())
        request = machine.apply(request, event("unit_started", "factory", request.updated_at + 1, "u1"), SETTINGS)
        stopped = machine.apply(request, event("unattended_not_possible", "factory", request.updated_at + 2, "u1"), SETTINGS)
        self.assertEqual(stopped.attention.reason, "unattended_not_possible")
        self.assertEqual(stopped.unit("u1").resume_to, "implementing")

    def test_cancel_ends_the_request_and_nothing_follows(self):
        request = machine.apply(self.request, event("cancelled", "person:maintainer", self.t + 1), SETTINGS)
        self.assertEqual(request.state, "cancelled")
        for step in (
            event("ci_green", "github", self.t + 2, "u1", head=HEAD_1),
            event("resumed", "person:page", self.t + 2),
            event("cancelled", "person:page", self.t + 2),
        ):
            with self.subTest(event=step.kind), self.assertRaises(machine.IllegalTransition):
                machine.apply(request, step, SETTINGS)
        done = sample.to_done(sample.issue_request())
        with self.assertRaises(machine.IllegalTransition):
            machine.apply(done, event("cancelled", "person:page", done.updated_at + 1), SETTINGS)


class InputChangeTest(unittest.TestCase):
    def test_a_change_before_approval_sends_the_request_back_to_intake(self):
        request = sample.to_approval(sample.issue_request())
        changed = machine.apply(request, event("input_changed", "github", request.updated_at + 1, hash=sample.HASH_B), SETTINGS)
        self.assertEqual(changed.state, "intake")
        self.assertEqual((changed.plan_units, changed.plan_hash, changed.input), ((), None, None))
        self.assertFalse(changed.edited_after_approval)
        with self.assertRaises(machine.IllegalTransition):
            machine.apply(changed, event("approved", "person:maintainer", changed.updated_at + 1, **sample.approval_data(changed.updated_at + 1)), SETTINGS)

    def test_a_change_after_approval_is_flagged_and_never_followed(self):
        request = sample.to_building(sample.issue_request())
        request = sample.unit_to_merged(request, "u1", 101)
        changed = machine.apply(request, event("input_changed", "github", request.updated_at + 1, hash=sample.HASH_B), SETTINGS)
        self.assertEqual(changed.state, "building")
        self.assertTrue(changed.edited_after_approval)
        self.assertEqual(changed.frozen.hash, sample.HASH_A)  # the frozen copy stands
        self.assertEqual(changed.plan_units, request.plan_units)
        finished = sample.unit_to_merged(changed, "u2", 102)
        self.assertEqual((finished.state, finished.edited_after_approval), ("done", True))
        again = machine.apply(finished, event("input_changed", "github", finished.updated_at + 1, hash=sample.HASH_A), SETTINGS)
        self.assertEqual(again.state, "done")

    def test_a_change_while_received_changes_nothing_yet(self):
        request = sample.issue_request()
        changed = machine.apply(request, event("input_changed", "github", request.updated_at + 1), SETTINGS)
        self.assertEqual((changed.state, changed.edited_after_approval), ("received", False))


class RestartTest(unittest.TestCase):
    """The resident process keeps the request on disk after every event; after a restart it reads the same request back."""

    def test_the_saved_request_read_back_is_the_request_and_the_walk_goes_on_from_it(self):
        request = sample.to_building(sample.issue_request())
        request = machine.apply(request, event("unit_started", "factory", request.updated_at + 1, "u1"), SETTINGS)
        request = sample.with_runs(request)  # a stage run is recorded as running: the spawn happened, the result is not in yet
        saved = model.to_json(request)
        read = model.from_json(model.Request, saved)
        self.assertEqual(read, request)
        self.assertEqual(read.runs[1].status, "running")
        self.assertEqual(read.runs[1].ref.slot, "subagent:da72838389eb7e9f")
        self.assertEqual(machine.stages_due(read), (("implement", "u1"),))
        finished = sample.unit_to_merged(machine.apply(read, event("implement_done", "role:ahk-developer", read.updated_at + 1, "u1"), SETTINGS), "u2", 102)
        self.assertEqual(finished.state, "building")  # u1 still needs its checks and merge

    def test_replaying_the_events_of_a_finished_request_reaches_the_same_state(self):
        done = sample.to_done(sample.issue_request())
        request = dataclasses.replace(sample.issue_request(), events=done.events[:1])
        for step in done.events[1:]:
            request = machine.apply(request, step, SETTINGS)
        self.assertEqual(request, done)

    def test_the_same_event_applied_twice_is_refused_the_second_time(self):
        request = sample.to_approval(sample.issue_request())
        approved = event("approved", "person:maintainer", request.updated_at + 1, **sample.approval_data(request.updated_at + 1))
        once = machine.apply(request, approved, SETTINGS)
        with self.assertRaises(machine.IllegalTransition):
            machine.apply(once, approved, SETTINGS)

    def test_apply_leaves_the_given_request_as_it_was(self):
        request = sample.to_approval(sample.issue_request())
        before = model.to_json(request)
        machine.apply(request, event("approved", "person:maintainer", request.updated_at + 1, **sample.approval_data(request.updated_at + 1)), SETTINGS)
        self.assertEqual(model.to_json(request), before)


if __name__ == "__main__":
    unittest.main()
