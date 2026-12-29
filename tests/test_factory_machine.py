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
            first = model.STAGES[stages[0]]
            table = machine.QA_TRANSITIONS if first["qa"] else machine.UNIT_TRANSITIONS if first["unit"] else machine.REQUEST_TRANSITIONS
            events = {row.event for row in table if row.state == state}
            self.assertTrue(events, state)
            self.assertIn("run_failed", events, state)
            self.assertIn("run_blocked_on_approval", events, state)
        for row in (*machine.REQUEST_TRANSITIONS, *machine.UNIT_TRANSITIONS, *machine.QA_TRANSITIONS):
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
        self.assertEqual([unit.spec.id for unit in machine.next_units(request, SETTINGS)], ["u1"])  # u2 depends on u1: not yet
        request = sample.unit_to_merged(request, "u1", 101)
        self.assertEqual(request.state, "building")
        self.assertEqual(request.unit("u1").state, "merged")
        self.assertEqual(request.unit("u1").pr.merged_sha, MERGE_SHA)
        self.assertEqual([unit.spec.id for unit in machine.next_units(request, SETTINGS)], ["u2"])
        request = sample.unit_to_merged(request, "u2", 102)
        self.assertEqual((request.state, request.state_since), ("done", request.updated_at))  # done since the last merge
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

    def test_stages_of_name_the_roles_of_each_state_for_the_page(self):
        request = sample.issue_request()
        self.assertEqual(machine.stages_of(request), ())
        request = machine.apply(request, event("intake_started", "factory", sample.T0 + 1), SETTINGS)
        self.assertEqual(machine.stages_of(request), (("intake", None),))
        request = machine.apply(request, event("intake_done", "role:ahk-product", sample.T0 + 2), SETTINGS)
        self.assertEqual(machine.stages_of(request), (("design_plan", None), ("split", None)))
        request = sample.to_building(sample.issue_request())
        self.assertEqual(machine.stages_of(request), ())  # nothing started yet
        request = machine.apply(request, event("unit_started", "factory", request.updated_at + 1, "u1"), SETTINGS)
        self.assertEqual(machine.stages_of(request), (("implement", "u1"),))
        request = machine.apply(request, event("implement_done", "role:ahk-developer", request.updated_at + 1, "u1"), SETTINGS)
        self.assertEqual(machine.stages_of(request), (("verify", "u1"), ("security", "u1")))

    def test_the_two_planning_stages_are_due_one_after_the_other_and_the_two_checks_side_by_side(self):
        request = sample.issue_request()
        t = request.updated_at
        request = machine.apply(request, event("intake_started", "factory", t + 1), SETTINGS)
        request = machine.apply(request, event("intake_done", "role:ahk-product", t + 2), SETTINGS)
        self.assertEqual(machine.stages_due(request), (("design_plan", None),))  # not `split` yet: it reads design.md
        running = sample.run("design_plan", t + 3, "running")
        request = dataclasses.replace(request, runs=(running,))
        self.assertEqual(machine.stages_due(request), ())  # one planning stage at a time
        request = dataclasses.replace(request, runs=(dataclasses.replace(running, status="finished", ended_at=t + 4),))
        self.assertEqual(machine.stages_due(request), (("split", None),))
        request = dataclasses.replace(request, runs=(*request.runs, sample.run("split", t + 5, "finished", attempt=1)))
        self.assertEqual(machine.stages_due(request), ())  # both done: the resident applies plan_done next
        request = machine.apply(request, event("plan_done", "role:ahk-delivery", t + 6, units=sample.UNITS, plan_hash=PLAN_HASH), SETTINGS)
        self.assertEqual(machine.stages_due(request), (("plan_check_product", None), ("plan_check_architecture", None)))
        request = dataclasses.replace(request, runs=(*request.runs, sample.run("plan_check_product", t + 7, "running")))
        self.assertEqual(machine.stages_due(request), (("plan_check_architecture", None),))  # the other one still starts
        # NOT-READY sends the request back to planning: the finished design_plan of the first round does not count.
        back = machine.apply(request, event("plan_check_not_ready", "factory", t + 8), SETTINGS)
        self.assertEqual(back.state_since, t + 8)
        self.assertEqual(machine.stages_due(back), (("design_plan", None),))

    def test_a_failed_run_leaves_its_stage_due_again_and_a_live_run_is_never_started_twice(self):
        request = sample.to_building(sample.issue_request())
        request = machine.apply(request, event("unit_started", "factory", request.updated_at + 1, "u1"), SETTINGS)
        t = request.updated_at
        self.assertEqual(machine.stages_due(request), (("implement", "u1"),))
        request = dataclasses.replace(request, runs=(sample.run("implement", t + 1, "failed", unit_id="u1"),))
        request = machine.apply(request, event("run_failed", "factory", t + 2, "u1"), SETTINGS)
        self.assertEqual(machine.stages_due(request), (("implement", "u1"),))  # the retry
        request = dataclasses.replace(request, runs=(*request.runs, sample.run("implement", t + 3, "running", unit_id="u1", attempt=2)))
        self.assertEqual(machine.stages_due(request), ())
        # A run of the same stage finished in an earlier visit of the state does not count: verify runs again after a fix.
        request = dataclasses.replace(request, runs=(sample.run("implement", t + 3, "finished", unit_id="u1", attempt=2),))
        request = machine.apply(request, event("implement_done", "role:ahk-developer", t + 4, "u1"), SETTINGS)
        request = dataclasses.replace(request, runs=(*request.runs, sample.run("verify", t + 5, "finished", unit_id="u1"), sample.run("security", t + 5, "finished", unit_id="u1")))
        self.assertEqual(machine.stages_due(request), ())
        request = machine.apply(request, event("verify_failed", "factory", t + 6, "u1"), SETTINGS)
        request = machine.apply(request, event("fix_done", "role:ahk-developer", t + 7, "u1"), SETTINGS)
        self.assertEqual(request.unit("u1").state_since, t + 7)
        self.assertEqual(machine.stages_due(request), (("verify", "u1"), ("security", "u1")))

    def test_one_unit_moves_at_a_time_and_a_plan_whose_order_contradicts_its_dependencies_is_refused(self):
        request = sample.to_building(sample.issue_request())
        request = machine.apply(request, event("unit_started", "factory", request.updated_at + 1, "u1"), SETTINGS)
        self.assertEqual(machine.next_units(request, SETTINGS), ())  # u2 waits for u1, whatever the setting allows
        with self.assertRaises(machine.IllegalTransition):
            machine.apply(request, event("unit_started", "factory", request.updated_at + 1, "u3"), SETTINGS)
        # u1 depends on u2 and comes first: the plan would wait on itself, so `plan_done` refuses it, visibly.
        planning = sample.issue_request()
        t = planning.updated_at
        planning = machine.apply(planning, event("intake_started", "factory", t + 1), SETTINGS)
        planning = machine.apply(planning, event("intake_done", "role:ahk-product", t + 2), SETTINGS)
        twisted = copy.deepcopy(sample.UNITS)
        twisted[0]["depends_on"], twisted[1]["depends_on"] = ["u2"], []
        with self.assertRaises(machine.IllegalTransition):
            machine.apply(planning, event("plan_done", "role:ahk-delivery", t + 3, units=twisted, plan_hash=PLAN_HASH), SETTINGS)
        cycle = copy.deepcopy(sample.UNITS)
        cycle[0]["depends_on"] = ["u2"]
        with self.assertRaises(machine.IllegalTransition):
            machine.apply(planning, event("plan_done", "role:ahk-delivery", t + 3, units=cycle, plan_hash=PLAN_HASH), SETTINGS)
        # The resident records a refused plan as a split run that did not meet its form: run_failed, retried, then a stop.
        for attempt in range(SETTINGS.stage_retries):
            planning = machine.apply(planning, event("run_failed", "factory", t + 4 + attempt, detail="split: plan refused"), SETTINGS)
            self.assertEqual((planning.state, planning.stage_failures), ("planning", attempt + 1))
        stopped = machine.apply(planning, event("run_failed", "factory", t + 9, detail="split: plan refused"), SETTINGS)
        self.assertEqual((stopped.state, stopped.attention.reason, stopped.attention.resume_to), ("needs_attention", "run_failed_repeatedly", "planning"))


# Three units of which the first two stand on their own and the third needs the second: u1 and u2 may go side by side, u3 waits.
THREE = [
    {**sample.UNITS[0]},
    {"id": "u2", "title": "Docs: the words", "kind": "docs", "slug": "words", "depends_on": [], "files": ["docs/factory.md"], "done_when": ["the words are there"]},
    {**sample.UNITS[1], "id": "u3", "depends_on": ["u2"]},
]
# Three units that stand on their own: as many go side by side as the setting allows.
TRIO = [{**unit, "depends_on": []} for unit in THREE]


def building(units: list, settings: model.Settings = SETTINGS) -> model.Request:
    """A request in `building` with a plan of its own, every unit `queued`."""
    request = sample.issue_request()
    t = request.updated_at
    for step in (
        event("intake_started", "factory", t + 1),
        event("intake_done", "role:ahk-product", t + 300),
        event("plan_done", "role:ahk-delivery", t + 900, units=units, plan_hash=PLAN_HASH),
        event("plan_check_ready", "factory", t + 1200),
    ):
        request = machine.apply(request, step, settings)
    return machine.apply(request, event("approved", "person:maintainer", t + 3600, **sample.approval_data(t + 3600)), settings)


class ParallelUnitsTest(unittest.TestCase):
    """Units of one request side by side, `max_parallel_units` at most: the queued ones whose dependencies are merged, in id order."""

    def ids(self, units) -> list[str]:
        return [unit.spec.id for unit in units]

    def finish(self, request: model.Request, unit_id: str, number: int, settings: model.Settings = SETTINGS) -> model.Request:
        """A started code unit through the rest of its happy path to `merged`."""
        t = request.updated_at
        for step in (
            event("implement_done", "role:ahk-developer", t + 1, unit_id),
            event("verify_passed", "factory", t + 2, unit_id),
            event("pr_ready", "factory", t + 3, unit_id, number=number, url=f"https://github.com/{REPO}/pull/{number}", head=HEAD_1, draft=True),
            event("ci_green", "github", t + 4, unit_id, head=HEAD_1),
            event("review_ready", "role:ahk-architecture-reviewer", t + 5, unit_id, head=HEAD_1),
            event("merged", "github", t + 6, unit_id, head=HEAD_1, sha=MERGE_SHA),
        ):
            request = machine.apply(request, step, settings)
        return request

    def test_two_units_that_stand_on_their_own_start_together_and_a_dependent_one_waits_for_its_dependency(self):
        request = building(THREE)
        self.assertEqual(SETTINGS.max_parallel_units, 2)
        self.assertEqual(self.ids(machine.next_units(request, SETTINGS)), ["u1", "u2"])  # not u3: u2 is not merged
        t = request.updated_at
        request = machine.apply(request, event("unit_started", "factory", t + 1, "u1"), SETTINGS)
        self.assertEqual(self.ids(machine.next_units(request, SETTINGS)), ["u2"])
        request = machine.apply(request, event("unit_started", "factory", t + 1, "u2"), SETTINGS)
        self.assertEqual((self.ids(machine.units_in_flight(request)), machine.next_units(request, SETTINGS)), (["u1", "u2"], ()))
        self.assertEqual(machine.unit_in_flight(request).spec.id, "u1")
        # The stages of both, unit by unit; each unit's clock is its own.
        self.assertEqual(machine.stages_of(request), (("implement", "u1"), ("implement", "u2")))
        self.assertEqual(machine.stages_due(request), (("implement", "u1"), ("implement", "u2")))
        request = machine.apply(request, event("implement_done", "role:ahk-developer", t + 100, "u1"), SETTINGS)
        busy = dataclasses.replace(request, runs=(sample.run("verify", t + 101, "finished", "u1"), sample.run("implement", t + 2, "running", "u2")))
        self.assertEqual(machine.stages_of(busy), (("verify", "u1"), ("security", "u1"), ("implement", "u2")))
        self.assertEqual(machine.stages_due(busy), (("security", "u1"),))  # verify is done since u1 entered verifying; u2's run is at work
        # u1's merge makes room, but u3 still waits for u2; u2's merge lets it go.
        for step in (
            event("verify_passed", "factory", t + 200, "u1"),
            event("pr_ready", "factory", t + 201, "u1", number=101, url=f"https://github.com/{REPO}/pull/101", head=HEAD_1, draft=True),
            event("ci_green", "github", t + 202, "u1", head=HEAD_1),
            event("review_ready", "role:ahk-architecture-reviewer", t + 203, "u1", head=HEAD_1),
            event("merged", "github", t + 204, "u1", head=HEAD_1, sha=MERGE_SHA),
        ):
            request = machine.apply(request, step, SETTINGS)
        self.assertEqual((request.unit("u1").state, self.ids(machine.units_in_flight(request)), machine.next_units(request, SETTINGS)), ("merged", ["u2"], ()))
        request = self.finish(request, "u2", 102)
        self.assertEqual((self.ids(machine.units_in_flight(request)), self.ids(machine.next_units(request, SETTINGS))), ([], ["u3"]))
        request = sample.unit_to_merged(request, "u3", 103)
        self.assertEqual((request.state, [unit.state for unit in request.units]), ("done", ["merged", "merged", "merged"]))

    def test_with_one_unit_at_a_time_the_order_is_the_one_of_before(self):
        one = dataclasses.replace(SETTINGS, max_parallel_units=1)
        request = building(TRIO, one)
        self.assertEqual(self.ids(machine.next_units(request, one)), ["u1"])
        request = machine.apply(request, event("unit_started", "factory", request.updated_at + 1, "u1"), one)
        self.assertEqual((machine.next_units(request, one), machine.stages_of(request)), ((), (("implement", "u1"),)))
        request = self.finish(request, "u1", 101, one)
        self.assertEqual(self.ids(machine.next_units(request, one)), ["u2"])  # and only once u1 is merged, u3 after u2
        request = sample.unit_to_merged(request, "u2", 102, one)
        self.assertEqual(self.ids(machine.next_units(request, one)), ["u3"])
        self.assertEqual(self.ids(machine.next_units(request, SETTINGS)), ["u3"])  # the setting's room is never more than what is queued

    def test_a_unit_that_stands_still_holds_its_place(self):
        """In flight is every unit that is started and not at an end, whatever it waits for: a person, GitHub, or a role."""
        request = building(TRIO)
        t = request.updated_at
        request = machine.apply(request, event("unit_started", "factory", t + 1, "u1"), SETTINGS)
        request = machine.apply(request, event("unit_started", "factory", t + 1, "u2"), SETTINGS)
        waiting = dataclasses.replace(request, runs=(dataclasses.replace(sample.run("implement", t + 2, "starting", "u1"), note="waits for a person"),))
        self.assertEqual((self.ids(machine.units_in_flight(waiting)), machine.next_units(waiting, SETTINGS)), (["u1", "u2"], ()))
        request = machine.apply(request, event("run_blocked_on_approval", "factory", t + 700, "u1", run="u1:implement:1"), SETTINGS)
        self.assertEqual((request.unit("u1").state, machine.next_units(request, SETTINGS)), ("implementing", ()))
        for kind, who, data in (("implement_done", "role:ahk-developer", {}), ("verify_passed", "factory", {}), ("pr_ready", "factory", dict(number=101, url=f"https://github.com/{REPO}/pull/101", head=HEAD_1, draft=True))):
            request = machine.apply(request, event(kind, who, t + 800, "u1", **data), SETTINGS)
        self.assertEqual((request.unit("u1").state, self.ids(machine.units_in_flight(request)), machine.next_units(request, SETTINGS)), ("awaiting_ci", ["u1", "u2"], ()))
        wide = dataclasses.replace(SETTINGS, max_parallel_units=3)
        self.assertEqual(self.ids(machine.next_units(request, wide)), ["u3"])  # the setting is read where it is applied
        stopped = dataclasses.replace(request, state="needs_attention", attention=model.Attention("cost_ceiling", "", t + 900, None, "building", model.ATTENTION_ACTIONS))
        self.assertEqual(machine.next_units(stopped, wide), ())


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

    def test_the_approval_must_be_of_the_text_the_request_was_planned_from(self):
        """An approval and a frozen copy that agree with each other can still both be of another text."""
        request = sample.to_approval(sample.issue_request())
        t = request.updated_at
        other = sample.approval_data(t + 1, input_hash=sample.HASH_B)
        self.assertEqual(other["approval"]["input_hash"], other["frozen"]["hash"])
        with self.assertRaises(machine.IllegalTransition):
            machine.apply(request, event("approved", "person:maintainer", t + 1, **other), SETTINGS)
        nothing_taken = dataclasses.replace(request, input=None)
        with self.assertRaises(machine.IllegalTransition):
            machine.apply(nothing_taken, event("approved", "person:maintainer", t + 1, **sample.approval_data(t + 1)), SETTINGS)
        self.assertEqual(machine.apply(request, event("approved", "person:maintainer", t + 1, **sample.approval_data(t + 1)), SETTINGS).state, "building")

    def test_an_approval_label_set_before_the_plan_came_up_for_approval_does_not_count(self):
        request = sample.to_approval(sample.issue_request())
        came_up = request.state_since
        self.assertEqual(came_up, request.events[-1].at)  # plan_check_ready
        stale = sample.approval_data(came_up - 1)  # labelled while the earlier plan, or no plan, was up
        with self.assertRaises(machine.IllegalTransition):
            machine.apply(request, event("approved", "person:maintainer", came_up + 60, **stale), SETTINGS)
        fresh = machine.apply(request, event("approved", "person:maintainer", came_up + 60, **sample.approval_data(came_up + 30)), SETTINGS)
        self.assertEqual(fresh.state, "building")
        self.assertTrue(all(unit.state_since == came_up + 60 for unit in fresh.units))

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
        data = sample.approval_data(t + 1, by="owner-1", via="page", event_id=None, input_hash=request.input.hash)
        approved = machine.apply(request, event("approved", "person:page", t + 1, **data), SETTINGS)
        self.assertEqual((approved.approval.via, approved.approval.by, approved.approval.event_id), ("page", "owner-1", None))

    def test_a_page_approval_counts_only_for_the_plan_the_page_showed(self):
        """The resident puts the hash the action carried into `Approval.plan_hash`, never the one the request holds now."""
        request = sample.to_approval(sample.page_request())
        shown = request.plan_hash

        def approve(on, plan_hash, at):
            data = sample.approval_data(at, by="owner-1", via="page", event_id=None, input_hash=on.input.hash)
            data["approval"]["plan_hash"] = plan_hash
            return machine.apply(on, event("approved", "person:page", at, **data), SETTINGS)

        t = request.updated_at
        self.assertEqual(approve(request, shown, t + 1).state, "building")
        with self.assertRaises(machine.IllegalTransition):
            approve(request, sample.HASH_B, t + 1)
        # The text changed while the page was open and another plan came up: the old page's button does not approve it.
        issue = sample.to_approval(sample.issue_request())
        t = issue.updated_at
        remade = sample.with_new_text(issue, t + 1)
        for step in (
            event("intake_done", "role:ahk-product", t + 2),
            event("plan_done", "role:ahk-delivery", t + 3, units=sample.UNITS, plan_hash="d" * 64),
            event("plan_check_ready", "factory", t + 4),
        ):
            remade = machine.apply(remade, step, SETTINGS)
        self.assertEqual((remade.state, remade.plan_hash), ("awaiting_approval", "d" * 64))
        with self.assertRaises(machine.IllegalTransition):
            approve(remade, issue.plan_hash, t + 60)  # later than the new plan, so only the hash tells them apart
        self.assertEqual(approve(remade, "d" * 64, t + 60).state, "building")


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

    def test_a_run_that_waits_for_a_tool_approval_is_started_again_and_stops_at_the_limit(self):
        request, t = self.request, self.t
        request = machine.apply(request, event("ci_red", "github", t + 1, "u1", head=HEAD_1), SETTINGS)
        for attempt in range(1, SETTINGS.start_retries + 1):  # each start that is not allowed is one more try, and no failure of the role
            request = machine.apply(request, event("run_blocked_on_approval", "factory", t + 1 + attempt, "u1", detail="x", run=f"u1:fix:{attempt}"), SETTINGS)
            self.assertEqual((request.state, request.unit("u1").state, request.unit("u1").stage_failures), ("building", "fixing", 0))
        request = machine.apply(request, event("run_blocked_on_approval", "factory", t + 9, "u1", detail="ahk-developer: reaped while awaiting approval", run="u1:fix:4"), SETTINGS)
        self.assertEqual((request.state, request.attention.reason), ("needs_attention", "awaiting_tool_approval"))
        self.assertEqual(request.attention.detail, "ahk-developer: reaped while awaiting approval")
        self.assertEqual(request.unit("u1").resume_to, "fixing")
        resumed = machine.apply(request, event("resumed", "person:page", t + 10), SETTINGS)
        self.assertEqual(resumed.unit("u1").state, "fixing")
        for attempt in range(5, 5 + SETTINGS.start_retries):  # the resume gives the stage a new budget of starts
            resumed = machine.apply(resumed, event("run_blocked_on_approval", "factory", t + 10 + attempt, "u1", detail="x", run=f"u1:fix:{attempt}"), SETTINGS)
            self.assertEqual(resumed.state, "building")

    def test_a_run_that_waits_for_a_tool_approval_stops_at_once_without_start_retries(self):
        request, t = self.request, self.t
        once = dataclasses.replace(SETTINGS, start_retries=0)
        request = machine.apply(request, event("ci_red", "github", t + 1, "u1", head=HEAD_1), once)
        request = machine.apply(request, event("run_blocked_on_approval", "factory", t + 2, "u1", detail="ahk-developer: reaped while awaiting approval", run="u1:fix:1"), once)
        self.assertEqual((request.state, request.attention.reason, request.unit("u1").resume_to), ("needs_attention", "awaiting_tool_approval", "fixing"))

    def test_the_cost_ceiling_is_the_one_stop_the_factory_ends_by_itself(self):
        request, t = self.request, self.t
        stopped = machine.apply(request, event("cost_ceiling_reached", "factory", t + 1, detail="21.50 of 20.00 US dollars are spent", ceiling=20.0), SETTINGS)
        self.assertEqual(stopped.events[-1].data["ceiling"], 20.0)
        resumed = machine.apply(stopped, event("resumed", "factory", t + 2, detail="the cost ceiling was raised"), SETTINGS)
        self.assertEqual((resumed.state, resumed.attention, resumed.unit("u1").state), ("building", None, "awaiting_ci"))
        for other in ("ci_red_repeatedly", "awaiting_tool_approval"):  # every other stop waits for a person
            with self.subTest(other):
                blocked = machine.apply(request, event("ci_red", "github", t + 1, "u1", head=HEAD_1), SETTINGS)  # fixing
                if other == "ci_red_repeatedly":
                    for round_ in range(1, SETTINGS.max_ci_red):
                        for kind, who in (("fix_done", "role:ahk-developer"), ("verify_passed", "factory")):
                            blocked = machine.apply(blocked, event(kind, who, t + 1 + round_, "u1"), SETTINGS)
                        blocked = machine.apply(blocked, event("pr_ready", "factory", t + 1 + round_, "u1", number=101, url=f"https://github.com/{REPO}/pull/101", head=HEAD_1), SETTINGS)
                        blocked = machine.apply(blocked, event("ci_red", "github", t + 1 + round_, "u1", head=HEAD_1), SETTINGS)
                else:
                    blocked = machine.apply(blocked, event("run_blocked_on_approval", "factory", t + 2, "u1", detail="x"), dataclasses.replace(SETTINGS, start_retries=0))
                self.assertEqual((blocked.state, blocked.attention.reason), ("needs_attention", other))
                with self.assertRaises(machine.IllegalTransition):
                    machine.apply(blocked, event("resumed", "factory", t + 20), SETTINGS)
                self.assertEqual(machine.apply(blocked, event("resumed", "person:page", t + 20), SETTINGS).state, "building")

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

    def lost(self, request, stage="fix", unit_id="u1", kind="run_failed", attempt=1):
        """A run of this stage ended through no fault of its role."""
        return machine.apply(request, event(kind, "clock" if kind == "run_timed_out" else "factory", request.updated_at + 1, unit_id, run=f"{unit_id or '-'}:{stage}:{attempt}", counted=False), SETTINGS)

    def test_a_run_that_ended_through_no_fault_of_its_role_is_no_failure_and_has_a_limit_of_its_own(self):
        fixing = machine.apply(self.request, event("ci_red", "github", self.t + 1, "u1", head=HEAD_1), SETTINGS)
        planning = machine.apply(sample.issue_request(), event("intake_started", "factory", sample.T0 + 1), SETTINGS)
        for start, stage, unit_id, state in ((fixing, "fix", "u1", "fixing"), (planning, "intake", None, "intake")):
            with self.subTest(stage):
                request = start
                for attempt in range(1, machine.MAX_UNCOUNTED + 1):
                    request = self.lost(request, stage, unit_id, ("run_failed", "run_timed_out")[attempt % 2], attempt)
                    here = request if unit_id is None else request.unit(unit_id)
                    self.assertEqual((here.state, here.stage_failures, len(machine.uncounted_ends(request, unit_id, f"{unit_id or '-'}:{stage}:9"))), (state, 0, attempt))
                stopped = self.lost(request, stage, unit_id, attempt=machine.MAX_UNCOUNTED + 1)
                self.assertEqual((stopped.state, stopped.attention.reason, stopped.attention.unit_id), ("needs_attention", "run_failed_repeatedly", unit_id))
                resumed = machine.apply(stopped, event("resumed", "person:page", stopped.updated_at + 1), SETTINGS)
                again = self.lost(resumed, stage, unit_id, attempt=machine.MAX_UNCOUNTED + 2)  # it counts from the start
                here = again if unit_id is None else again.unit(unit_id)
                self.assertEqual((here.state, here.stage_failures, len(machine.uncounted_ends(again, unit_id, f"{unit_id or '-'}:{stage}:9"))), (state, 0, 1))

    def test_the_failures_of_a_role_and_the_other_ends_are_counted_apart(self):
        def failed(request, **data):
            return machine.apply(request, event("run_failed", "factory", request.updated_at + 1, "u1", **data), SETTINGS)

        request = machine.apply(self.request, event("ci_red", "github", self.t + 1, "u1", head=HEAD_1), SETTINGS)
        for data in ({"run": "u1:fix:3"}, {"run": "u1:fix:6", "counted": 0}):  # an old record says nothing of it, and only `False` takes a failure away
            request = failed(self.lost(self.lost(request)), **data)
        self.assertEqual((request.state, request.unit("u1").stage_failures), ("building", SETTINGS.stage_retries))
        request = self.lost(request)
        self.assertEqual(request.state, "building")
        self.assertEqual(failed(request, run="u1:fix:8").attention.reason, "run_failed_repeatedly")

    def test_each_stage_and_each_visit_of_a_state_has_its_own_count_of_ends_without_a_fault(self):
        request = sample.to_building(sample.issue_request())
        request = machine.apply(request, event("unit_started", "factory", request.updated_at + 1, "u1"), SETTINGS)
        request = machine.apply(request, event("implement_done", "role:ahk-developer", request.updated_at + 1, "u1"), SETTINGS)
        for attempt in range(1, machine.MAX_UNCOUNTED + 1):  # two side by side are lost together, each time
            request = self.lost(self.lost(request, "verify", attempt=attempt), "security", attempt=attempt)
        self.assertEqual((request.state, request.unit("u1").stage_failures), ("building", 0))
        self.assertEqual(self.lost(request, "security").state, "needs_attention")
        request = machine.apply(request, event("verify_failed", "factory", request.updated_at + 1, "u1"), SETTINGS)
        request = machine.apply(request, event("fix_done", "role:ahk-developer", request.updated_at + 1, "u1"), SETTINGS)
        self.assertEqual(request.unit("u1").state, "verifying")
        self.assertEqual((self.lost(request, "security").state, machine.uncounted_ends(request, "u1", "u1:security:9")), ("building", []))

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

    def to_merging(self, request, head):
        """The pull request of `u1` made ready with this head, green and reviewed."""
        for step in (("pr_ready", "factory", {"number": 101, "url": f"https://github.com/{REPO}/pull/101", "head": head}), ("ci_green", "github", {"head": head}), ("review_ready", "role:ahk-architecture-reviewer", {"head": head})):
            if step[0] == "pr_ready" and request.unit("u1").state == "awaiting_ci":
                continue
            request = machine.apply(request, event(step[0], step[1], request.updated_at + 1, "u1", **step[2]), SETTINGS)
        self.assertEqual(request.unit("u1").state, "merging")
        return request

    def behind(self, request):
        return machine.apply(request, event("branch_behind", "github", request.updated_at + 1, "u1", detail="main moved on"), SETTINGS)

    def test_a_default_branch_that_moved_on_brings_the_checks_and_the_review_again_up_to_its_own_limit(self):
        request = self.request
        for round_ in range(machine.MAX_BRANCH_BEHIND - 1):
            request = self.behind(self.to_merging(request, HEAD_1))
            unit = request.unit("u1")
            self.assertEqual((request.state, unit.state), ("building", "preparing_pr"), round_)
            self.assertEqual((unit.merge_failed_count, unit.stage_failures, unit.ci_red_count, unit.not_ready_count), (0, 0, 0, 0))  # no failure of the unit's
            with self.assertRaises(machine.IllegalTransition):  # what was READY before does not count for the new head
                machine.apply(request, event("merged", "github", request.updated_at + 1, "u1", head=HEAD_1, sha=MERGE_SHA), SETTINGS)
        stopped = self.behind(self.to_merging(request, HEAD_1))
        self.assertEqual((stopped.state, stopped.attention.reason, stopped.attention.unit_id), ("needs_attention", "branch_behind_repeatedly", "u1"))
        self.assertEqual((stopped.unit("u1").state, stopped.unit("u1").resume_to), ("failed", "preparing_pr"))
        resumed = machine.apply(stopped, event("resumed", "person:page", stopped.updated_at + 1), SETTINGS)
        self.assertEqual((resumed.state, resumed.unit("u1").state), ("building", "preparing_pr"))
        again = self.behind(self.to_merging(resumed, HEAD_2))
        self.assertEqual((again.state, again.unit("u1").state), ("building", "preparing_pr"))  # it counts from the start
        merged = machine.apply(self.to_merging(again, HEAD_2), event("merged", "github", again.updated_at + 9, "u1", head=HEAD_2, sha=MERGE_SHA), SETTINGS)
        self.assertEqual(merged.unit("u1").state, "merged")

    def test_behind_and_a_failed_merge_are_counted_apart(self):
        request = self.request
        for _ in range(SETTINGS.max_merge_failed - 1):
            request = machine.apply(self.to_merging(request, HEAD_1), event("merge_failed", "factory", request.updated_at + 9, "u1"), SETTINGS)
        for _ in range(machine.MAX_BRANCH_BEHIND - 1):
            request = self.behind(self.to_merging(request, HEAD_1))
        self.assertEqual((request.state, request.unit("u1").merge_failed_count), ("building", SETTINGS.max_merge_failed - 1))
        request = machine.apply(self.to_merging(request, HEAD_1), event("merge_failed", "factory", request.updated_at + 9, "u1"), SETTINGS)
        self.assertEqual(request.attention.reason, "merge_failed_repeatedly")

    def test_another_units_count_is_not_this_ones(self):
        request = sample.unit_to_merged(dataclasses.replace(sample.to_building(sample.issue_request())), "u1", 101)
        old = tuple(event("branch_behind", "github", request.updated_at, "u1") for _ in range(machine.MAX_BRANCH_BEHIND))
        request = dataclasses.replace(request, events=(*request.events, *old))
        t = request.updated_at
        for kind, who, data in (("unit_started", "factory", {}), ("design_done", "role:ahk-design", {}), ("implement_done", "role:ahk-developer", {}), ("verify_passed", "factory", {}), ("pr_ready", "factory", {"number": 102, "url": f"https://github.com/{REPO}/pull/102", "head": HEAD_2}), ("ci_green", "github", {"head": HEAD_2}), ("review_ready", "role:ahk-architecture-reviewer", {"head": HEAD_2}), ("branch_behind", "github", {})):
            request = machine.apply(request, event(kind, who, t + 1, "u2", **data), SETTINGS)
        self.assertEqual((request.state, request.unit("u2").state), ("building", "preparing_pr"))

    def caught_up(self, request, head, new):
        """The factory merged the default branch into the unit's branch, on top of `head`, and pushed `new`."""
        return machine.apply(request, event("caught_up", "factory", request.updated_at + 1, "u1", head=new, reviewed=head, detail="the factory merged it in"), SETTINGS)

    def test_the_factorys_own_merge_moves_the_head_and_brings_the_checks_again_then_the_review_stands_or_comes_again(self):
        request = self.caught_up(self.to_merging(self.request, HEAD_1), HEAD_1, HEAD_2)
        unit = request.unit("u1")
        self.assertEqual((request.state, unit.state, unit.pr.head, unit.pr.number, unit.pr.draft), ("building", "awaiting_ci", HEAD_2, 101, True))
        self.assertEqual((unit.merge_failed_count, unit.stage_failures, unit.ci_red_count, unit.not_ready_count), (0, 0, 0, 0))  # no failure of the unit's
        with self.assertRaises(machine.IllegalTransition):  # the checks of the head before the merge do not count
            machine.apply(request, event("ci_green", "github", request.updated_at + 1, "u1", head=HEAD_1), SETTINGS)
        green = machine.apply(request, event("ci_green", "github", request.updated_at + 1, "u1", head=HEAD_2), SETTINGS)
        self.assertEqual(green.unit("u1").state, "reviewing")
        for who, head in (("role:ahk-architecture-reviewer", HEAD_2), ("github", HEAD_2), ("person:page", HEAD_2), ("factory", HEAD_1), ("factory", None)):
            with self.subTest(who=who, head=head), self.assertRaises(machine.IllegalTransition):
                machine.apply(green, event("review_holds", who, green.updated_at + 1, "u1", **({"head": head} if head else {})), SETTINGS)
        held = machine.apply(green, event("review_holds", "factory", green.updated_at + 1, "u1", head=HEAD_2), SETTINGS)
        self.assertEqual((held.unit("u1").state, held.unit("u1").not_ready_count, held.unit("u1").pr.head), ("merging", 0, HEAD_2))
        merged = machine.apply(held, event("merged", "github", held.updated_at + 1, "u1", head=HEAD_2, sha=MERGE_SHA), SETTINGS)
        self.assertEqual((merged.unit("u1").state, merged.unit("u1").pr.merged_sha), ("merged", MERGE_SHA))
        with self.assertRaises(machine.IllegalTransition):  # the head before the merge is not merged either
            machine.apply(held, event("merged", "github", held.updated_at + 1, "u1", head=HEAD_1, sha=MERGE_SHA), SETTINGS)
        # Or a reviewer reads the new head, as any other.
        reviewed = machine.apply(green, event("review_ready", "role:ahk-architecture-reviewer", green.updated_at + 1, "u1", head=HEAD_2), SETTINGS)
        self.assertEqual(reviewed.unit("u1").state, "merging")
        for where in (reviewed, request, self.request):  # a review holds in `reviewing` alone
            with self.assertRaises(machine.IllegalTransition):
                machine.apply(where, event("review_holds", "factory", where.updated_at + 1, "u1", head=where.unit("u1").pr.head), SETTINGS)

    def test_caught_up_is_the_factorys_and_names_the_reviewed_head_and_the_new_one(self):
        merging = self.to_merging(self.request, HEAD_1)
        for name, who, data in (
            ("from GitHub", "github", {"head": HEAD_2, "reviewed": HEAD_1}),
            ("from the role that prepares the pull request", "role:ahk-pipeline-deploy", {"head": HEAD_2, "reviewed": HEAD_1}),
            ("from a person", "person:page", {"head": HEAD_2, "reviewed": HEAD_1}),
            ("on top of another head than the reviewed one", "factory", {"head": HEAD_2, "reviewed": HEAD_2}),
            ("without the reviewed head", "factory", {"head": HEAD_2}),
            ("without a new head", "factory", {"reviewed": HEAD_1}),
            ("with the head it had", "factory", {"head": HEAD_1, "reviewed": HEAD_1}),
            ("with a branch name as the head", "factory", {"head": "main", "reviewed": HEAD_1}),
            ("with a number as the head", "factory", {"head": 7, "reviewed": HEAD_1}),
        ):
            with self.subTest(name), self.assertRaises(machine.IllegalTransition):
                machine.apply(merging, event("caught_up", who, merging.updated_at + 1, "u1", **data), SETTINGS)
        self.assertEqual(merging.unit("u1").pr.head, HEAD_1)
        for where in (self.request, machine.apply(self.request, event("ci_green", "github", self.t + 1, "u1", head=HEAD_1), SETTINGS)):  # in `merging` alone
            with self.assertRaises(machine.IllegalTransition):
                machine.apply(where, event("caught_up", "factory", where.updated_at + 1, "u1", head=HEAD_2, reviewed=HEAD_1), SETTINGS)

    def test_the_factorys_merges_and_the_roles_count_together_toward_the_limit(self):
        for first in ("factory", "role"):
            with self.subTest(first=first):
                request, heads = self.request, iter(f"{n:040x}" for n in range(4, 40))
                for round_ in range(machine.MAX_BRANCH_BEHIND - 1):
                    head = request.unit("u1").pr.head
                    request = self.to_merging(request, head)
                    if (round_ % 2 == 0) == (first == "factory"):
                        request = self.caught_up(request, head, next(heads))
                        self.assertEqual(request.unit("u1").state, "awaiting_ci", round_)
                    else:
                        request = self.behind(request)
                        self.assertEqual(request.unit("u1").state, "preparing_pr", round_)
                        request = machine.apply(request, event("pr_ready", "factory", request.updated_at + 1, "u1", number=101, url=f"https://github.com/{REPO}/pull/101", head=next(heads)), SETTINGS)
                    self.assertEqual((request.state, request.unit("u1").merge_failed_count), ("building", 0), round_)
                head, last = request.unit("u1").pr.head, next(heads)
                stopped = self.caught_up(self.to_merging(request, head), head, last) if first == "factory" else self.behind(self.to_merging(request, head))
                self.assertEqual((stopped.state, stopped.attention.reason, stopped.attention.unit_id), ("needs_attention", "branch_behind_repeatedly", "u1"))
                self.assertEqual((stopped.unit("u1").state, stopped.unit("u1").resume_to), ("failed", "preparing_pr"))
                self.assertEqual(stopped.unit("u1").pr.head, last if first == "factory" else head)  # what the factory pushed is the pull request's head
                resumed = machine.apply(stopped, event("resumed", "person:page", stopped.updated_at + 1), SETTINGS)
                self.assertEqual((resumed.state, resumed.unit("u1").state), ("building", "preparing_pr"))
                again = machine.apply(resumed, event("pr_ready", "factory", resumed.updated_at + 1, "u1", number=101, url=f"https://github.com/{REPO}/pull/101", head=next(heads)), SETTINGS)
                head = again.unit("u1").pr.head
                self.assertEqual(self.caught_up(self.to_merging(again, head), head, next(heads)).unit("u1").state, "awaiting_ci")  # it counts from the start

    def test_a_pull_request_a_person_closed_stops_the_unit_wherever_it_is(self):
        walked = [(None, None, None), ("ci_green", "github", "reviewing"), ("review_ready", "role:ahk-architecture-reviewer", "merging")]
        request, seen = self.request, []
        for kind, who, _ in walked:
            if kind:
                request = machine.apply(request, event(kind, who, request.updated_at + 1, "u1", head=HEAD_1), SETTINGS)
            seen.append(request)
        fixing = machine.apply(self.request, event("ci_red", "github", self.t + 1, "u1", head=HEAD_1), SETTINGS)
        verifying = machine.apply(fixing, event("fix_done", "role:ahk-developer", self.t + 2, "u1"), SETTINGS)
        seen += [fixing, verifying, machine.apply(verifying, event("verify_passed", "factory", self.t + 3, "u1"), SETTINGS)]
        states = [one.unit("u1").state for one in seen]
        self.assertEqual(states, ["awaiting_ci", "reviewing", "merging", "fixing", "verifying", "preparing_pr"])
        for state, request in zip(states, seen):
            with self.subTest(state):
                stopped = machine.apply(request, event("pr_closed_by_person", "github", request.updated_at + 1, "u1", detail="#101 was closed"), SETTINGS)
                self.assertEqual((stopped.state, stopped.attention.reason), ("needs_attention", "pr_closed_by_person"))
                resumed = machine.apply(stopped, event("resumed", "person:page", stopped.updated_at + 1), SETTINGS)
                self.assertEqual(resumed.unit("u1").state, state if state in ("fixing", "verifying") else "preparing_pr")

    def test_a_model_kiro_crew_does_not_take_stops_at_once_and_counts_as_no_failure(self):
        stopped = machine.apply(sample.to_building(sample.issue_request()), event("unit_started", "factory", self.t, "u1"), SETTINGS)
        stopped = machine.apply(stopped, event("model_unavailable", "factory", self.t + 1, "u1", detail="ahk-developer: `opus`"), SETTINGS)
        self.assertEqual((stopped.state, stopped.attention.reason, stopped.attention.detail), ("needs_attention", "model_unavailable", "ahk-developer: `opus`"))
        self.assertEqual((stopped.unit("u1").resume_to, stopped.unit("u1").stage_failures), ("implementing", 0))
        intake = machine.apply(sample.issue_request(), event("intake_started", "factory", self.t), SETTINGS)
        stopped = machine.apply(intake, event("model_unavailable", "factory", self.t + 1), SETTINGS)
        self.assertEqual((stopped.state, stopped.resume_to, stopped.stage_failures), ("needs_attention", "intake", 0))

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

    def test_a_result_that_arrives_while_the_request_needs_attention_is_refused_and_taken_after_resume(self):
        request = sample.to_building(sample.issue_request())
        t = request.updated_at
        request = machine.apply(request, event("unit_started", "factory", t + 1, "u1"), SETTINGS)
        stopped = machine.apply(request, event("cost_ceiling_reached", "factory", t + 2, cost=20.5), SETTINGS)
        finished = event("implement_done", "role:ahk-developer", t + 3, "u1")
        with self.assertRaises(machine.IllegalTransition):
            machine.apply(stopped, finished, SETTINGS)  # so the resident collects nothing while needs_attention
        resumed = machine.apply(stopped, event("resumed", "person:page", t + 4), SETTINGS)
        taken = machine.apply(resumed, event("implement_done", "role:ahk-developer", t + 5, "u1"), SETTINGS)
        self.assertEqual(taken.unit("u1").state, "verifying")  # the same run's result, collected the tick after resume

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


class StartRetriesTest(unittest.TestCase):
    """A start nobody allowed, or that Kiro Crew refused, is asked for again `start_retries` times per stage before a person looks."""

    def blocked(self, request, at: float, run: str, settings=SETTINGS, unit_id: str | None = None):
        return machine.apply(request, event("run_blocked_on_approval", "factory", at, unit_id, detail=f"{run}: not allowed", run=run), settings)

    def test_the_request_stays_where_it_is_until_the_limit_and_the_count_is_the_stages_own(self):
        request = machine.apply(sample.issue_request(), event("intake_started", "factory", sample.T0 + 1), SETTINGS)
        t = request.updated_at
        for attempt in range(1, SETTINGS.start_retries + 1):
            request = self.blocked(request, t + attempt, f"-:intake:{attempt}")
            self.assertEqual((request.state, request.stage_failures, request.attention), ("intake", 0, None))
        stopped = self.blocked(request, t + 9, "-:intake:4")
        self.assertEqual((stopped.state, stopped.attention.reason, stopped.attention.resume_to), ("needs_attention", "awaiting_tool_approval", "intake"))
        self.assertEqual(stopped.attention.detail, "-:intake:4: not allowed")
        resumed = machine.apply(stopped, event("resumed", "person:page", t + 10), SETTINGS)
        self.assertEqual(self.blocked(resumed, t + 11, "-:intake:5").state, "intake")  # a new budget after the resume
        # Two stages of one state: each has its own count.
        checking = sample.to_approval(sample.issue_request())
        checking = dataclasses.replace(checking, state="plan_check", resume_to=None)
        t = checking.updated_at
        for attempt in range(1, SETTINGS.start_retries + 1):
            checking = self.blocked(checking, t + attempt, f"-:plan_check_product:{attempt}")
            checking = self.blocked(checking, t + attempt, f"-:plan_check_architecture:{attempt}")
            self.assertEqual(checking.state, "plan_check")
        self.assertEqual(self.blocked(checking, t + 9, "-:plan_check_product:4").state, "needs_attention")
        # Without retries the first one stops the request, as before.
        first = machine.apply(sample.issue_request(), event("intake_started", "factory", sample.T0 + 1), SETTINGS)
        self.assertEqual(self.blocked(first, first.updated_at + 1, "-:intake:1", dataclasses.replace(SETTINGS, start_retries=0)).state, "needs_attention")

    def test_the_count_is_the_units_own_and_stops_only_that_unit(self):
        building = sample.to_building(sample.issue_request())
        t = building.updated_at
        request = machine.apply(building, event("unit_started", "factory", t + 1, "u1"), SETTINGS)
        for attempt in range(1, SETTINGS.start_retries + 1):
            request = self.blocked(request, t + 1 + attempt, f"u1:implement:{attempt}", unit_id="u1")
            self.assertEqual((request.state, request.unit("u1").state, request.unit("u1").stage_failures), ("building", "implementing", 0))
        self.assertEqual(len(machine.blocked_starts(request, "u1", "u1:implement:4")), SETTINGS.start_retries)
        # Those of one unit are not the other's, nor the request's own.
        self.assertEqual((machine.blocked_starts(request, "u2", "u2:implement:1"), machine.blocked_starts(request, None, "-:intake:1")), ([], []))
        stopped = self.blocked(request, t + 9, "u1:implement:4", unit_id="u1")
        self.assertEqual((stopped.state, stopped.unit("u1").state, stopped.attention.reason, stopped.attention.unit_id), ("needs_attention", "failed", "awaiting_tool_approval", "u1"))
        self.assertEqual(stopped.unit("u2").state, building.unit("u2").state)

    def test_a_blocked_start_is_no_failure_of_the_role(self):
        request = machine.apply(sample.issue_request(), event("intake_started", "factory", sample.T0 + 1), SETTINGS)
        t = request.updated_at
        request = machine.apply(request, event("run_failed", "factory", t + 1, detail="x", run="-:intake:1"), SETTINGS)
        request = self.blocked(request, t + 2, "-:intake:2")
        self.assertEqual((request.state, request.stage_failures), ("intake", 1))
        request = machine.apply(request, event("run_failed", "factory", t + 3, detail="x", run="-:intake:3"), SETTINGS)
        self.assertEqual((request.state, request.stage_failures), ("intake", 2))  # `stage_retries` 2 are not spent by the blocked start


class CancelStoppedTest(unittest.TestCase):
    """A stopped request can be cancelled, whatever stopped it, and what is left reads as a finished record."""

    ONCE = dataclasses.replace(SETTINGS, stage_retries=0, start_retries=0, max_ci_red=1, max_not_ready=1, max_verify_failed=1, max_merge_failed=1)

    def test_a_plan_with_no_unit_stops_at_once_and_a_resume_plans_again(self):
        """A request that asks for no change to the repository: the planner leaves no unit, and no retry would find one. The stop
        is a person's to read; `resume` plans again, from the design on, instead of taking the finished runs for the answer."""
        request = sample.issue_request()
        for kind, who in (("intake_started", "factory"), ("intake_done", "role:ahk-product")):
            request = machine.apply(request, event(kind, who, request.updated_at + 1), SETTINGS)
        stopped = machine.apply(request, event("plan_empty", "factory", request.updated_at + 1, detail="split: units.json lists no unit"), SETTINGS)
        self.assertEqual((stopped.state, stopped.resume_to, stopped.plan_units, stopped.stage_failures), ("needs_attention", "planning", (), 0))
        self.assertEqual((stopped.attention.reason, stopped.attention.detail, stopped.attention.unit_id), ("plan_has_no_units", "split: units.json lists no unit", None))
        self.assertEqual(stopped.state_since, request.state_since)  # the stop is no visit of a new state
        resumed = machine.apply(stopped, event("resumed", "person:page", stopped.updated_at + 5), SETTINGS)
        self.assertEqual((resumed.state, resumed.attention, resumed.state_since), ("planning", None, stopped.updated_at + 5))  # planned anew: the clock starts now
        self.assertEqual(machine.stages_due(resumed), (("design_plan", None),))
        with self.assertRaises(machine.IllegalTransition):  # only the planning says so, and only of this text
            machine.apply(request, event("plan_empty", "role:ahk-delivery", request.updated_at + 1), SETTINGS)

    def stops(self):
        """(name, request in needs_attention) for every reason, at the request's level and in a unit, each reached by its events."""
        pr = {"number": 101, "url": f"https://github.com/{REPO}/pull/101", "head": HEAD_1}
        blocked = (("run_failed", "factory"), ("run_timed_out", "clock"), ("run_blocked_on_approval", "factory"), ("unattended_not_possible", "factory"), ("model_unavailable", "factory"))
        whole = [("intake_started", "factory", {}), ("intake_done", "role:ahk-product", {}), ("plan_done", "role:ahk-delivery", {"units": sample.UNITS, "plan_hash": PLAN_HASH})]
        in_unit = [
            ("unit_started", "factory", {}),
            ("implement_done", "role:ahk-developer", {}),
            ("verify_passed", "factory", {}),
            ("pr_ready", "factory", pr),
            ("ci_green", "github", {"head": HEAD_1}),
            ("review_ready", "role:ahk-architecture-reviewer", {"head": HEAD_1}),
        ]
        paths = [(None, whole[:1], (kind, who, {})) for kind, who in blocked]
        paths += [(None, whole, ("plan_check_not_ready", "factory", {})), (None, whole, ("cost_ceiling_reached", "factory", {"cost": 20.1}))]
        paths += [("u1", in_unit[:1], (kind, who, {})) for kind, who in blocked]
        paths += [
            ("u1", in_unit[:2], ("verify_failed", "factory", {})),
            ("u1", in_unit[:4], ("ci_red", "github", {"head": HEAD_1})),
            ("u1", in_unit[:5], ("review_not_ready", "role:ahk-architecture-reviewer", {"head": HEAD_1})),
            ("u1", in_unit, ("merge_failed", "factory", {})),
        ]
        paths += [("u1", in_unit[:3] + in_unit[3:] * machine.MAX_BRANCH_BEHIND, ("branch_behind", "github", {}))]
        paths += [("u1", in_unit[:steps], ("pr_closed_by_person", "github", {})) for steps in (3, 4, 5, 6)]
        paths += [(None, whole[:2], ("plan_empty", "factory", {"detail": "split: units.json lists no unit"}))]
        for unit_id, steps, stop in paths:
            request = sample.issue_request() if unit_id is None else sample.to_building(sample.issue_request())
            for kind, who, data in (*steps, stop):
                if kind == "pr_ready" and request.unit(unit_id).state == "merging":  # behind, once more
                    request = machine.apply(request, event("branch_behind", "github", request.updated_at + 1, unit_id), self.ONCE)
                request = machine.apply(request, event(kind, who, request.updated_at + 1, unit_id, **data), self.ONCE)
            yield f"{stop[0]} {'of a unit' if unit_id else 'of the request'}", request
        caught = sample.to_building(sample.issue_request())
        for kind, who, data in in_unit:
            caught = machine.apply(caught, event(kind, who, caught.updated_at + 1, "u1", **data), self.ONCE)
        heads = [HEAD_1, *(f"{n:040x}" for n in range(4, 4 + machine.MAX_BRANCH_BEHIND))]
        for before, after in zip(heads, heads[1:]):  # the factory took the default branch in each time, and the review held
            if caught.unit("u1").state == "awaiting_ci":
                caught = machine.apply(caught, event("ci_green", "github", caught.updated_at + 1, "u1", head=before), self.ONCE)
                caught = machine.apply(caught, event("review_holds", "factory", caught.updated_at + 1, "u1", head=before), self.ONCE)
            caught = machine.apply(caught, event("caught_up", "factory", caught.updated_at + 1, "u1", head=after, reviewed=before), self.ONCE)
        yield "caught_up of a unit", caught
        building = machine.apply(sample.to_building(sample.issue_request()), event("unit_started", "factory", sample.T0 + 9000, "u1"), SETTINGS)
        yield "cost_ceiling_reached while a unit works", machine.apply(building, event("cost_ceiling_reached", "factory", sample.T0 + 9001, cost=20.1), SETTINGS)

    def test_a_request_stopped_for_any_reason_can_be_cancelled(self):
        seen = set()
        for name, stopped in self.stops():
            with self.subTest(stop=name):
                self.assertEqual(stopped.state, "needs_attention")
                seen.add(stopped.attention.reason)
                cancelled = machine.apply(stopped, event("cancelled", "person:page", stopped.updated_at + 5), SETTINGS)
                self.assertEqual((cancelled.state, cancelled.attention, cancelled.resume_to), ("cancelled", None, None))
                self.assertEqual(cancelled.state_since, stopped.updated_at + 5)
                self.assertEqual(model.from_json(model.Request, model.to_json(cancelled)), cancelled)
                # The units stay as they were last seen (the one that stopped is `failed`), with nothing left to resume to.
                self.assertEqual([unit.state for unit in cancelled.units], [unit.state for unit in stopped.units])
                self.assertTrue(all(unit.resume_to is None for unit in cancelled.units))
                self.assertEqual(cancelled.events[:-1], stopped.events)  # what stopped it is still in the history
                self.assertEqual((machine.stages_of(cancelled), machine.stages_due(cancelled), machine.next_units(cancelled, SETTINGS)), ((), (), ()))
                with self.assertRaises(machine.IllegalTransition):
                    machine.apply(cancelled, event("resumed", "person:page", cancelled.updated_at + 1), SETTINGS)
        self.assertEqual(seen, set(model.ATTENTION_REASONS))

    def test_a_request_cancelled_after_its_text_changed_during_the_stop_is_cancelled_too(self):
        for name, stopped in self.stops():
            with self.subTest(stop=name):
                changed = machine.apply(stopped, event("input_changed", "github", stopped.updated_at + 1, hash=sample.HASH_B), SETTINGS)
                cancelled = machine.apply(changed, event("cancelled", "person:page", changed.updated_at + 1), SETTINGS)
                self.assertEqual((cancelled.state, cancelled.attention, cancelled.resume_to), ("cancelled", None, None))

    def test_a_text_changed_after_the_cancel_leaves_the_record_as_it_was(self):
        request = sample.to_approval(sample.issue_request())
        cancelled = machine.apply(request, event("cancelled", "person:page", request.updated_at + 1), SETTINGS)
        changed = machine.apply(cancelled, event("input_changed", "github", cancelled.updated_at + 1, hash=sample.HASH_B), SETTINGS)
        self.assertEqual((changed.state, changed.plan_units, changed.plan_hash, changed.state_since), ("cancelled", cancelled.plan_units, PLAN_HASH, cancelled.state_since))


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
        self.assertEqual(machine.stages_due(changed), ())

    def stopped_in(self, state: str):
        """An issue request that stopped before its approval while it was in `state`, with a finished run of that state."""
        request = sample.issue_request()
        t = request.updated_at
        steps = {
            "intake": [event("intake_started", "factory", t + 1)],
            "planning": [event("intake_done", "role:ahk-product", t + 2)],
            "plan_check": [event("plan_done", "role:ahk-delivery", t + 3, units=sample.UNITS, plan_hash=PLAN_HASH)],
            "awaiting_approval": [event("plan_check_ready", "factory", t + 4)],
        }
        for name, some in steps.items():
            for step in some:
                request = machine.apply(request, step, SETTINGS)
            if name == state:
                break
        self.assertEqual(request.state, state)
        request = dataclasses.replace(request, runs=(sample.run("intake", t + 1, "finished"),))
        return machine.apply(request, event("cost_ceiling_reached", "factory", t + 10, cost=20.1), SETTINGS)

    def test_a_change_while_stopped_before_approval_resumes_from_intake_with_the_new_text(self):
        for state in ("intake", "planning", "plan_check", "awaiting_approval"):
            with self.subTest(state=state):
                stopped = self.stopped_in(state)
                self.assertEqual((stopped.state, stopped.resume_to), ("needs_attention", state))
                changed = machine.apply(stopped, event("input_changed", "github", stopped.updated_at + 1, hash=sample.HASH_B), SETTINGS)
                self.assertEqual(changed.state, "needs_attention")  # still a person's to resume
                self.assertEqual((changed.resume_to, changed.attention.resume_to), ("intake", "intake"))
                self.assertEqual((changed.attention.reason, changed.attention.since), (stopped.attention.reason, stopped.attention.since))
                self.assertEqual((changed.input, changed.plan_units, changed.plan_hash), (None, (), None))
                self.assertFalse(changed.edited_after_approval)
                resumed = machine.apply(changed, event("resumed", "person:page", changed.updated_at + 50), SETTINGS)
                self.assertEqual(resumed.state, "intake")
                self.assertEqual(machine.stages_due(resumed), (("intake", None),))  # the intake of the old text does not count
                with self.assertRaises(machine.IllegalTransition):
                    machine.apply(resumed, event("approved", "person:maintainer", resumed.updated_at + 1, **sample.approval_data(resumed.updated_at + 1)), SETTINGS)

    def with_run(self, request, stage, started_at, status, attempt=1):
        """The request with this run recorded, in place of the one with the same id."""
        run = sample.run(stage, started_at, status, attempt=attempt)
        return dataclasses.replace(request, runs=(*(one for one in request.runs if one.id != run.id), run))

    def test_a_change_during_intake_starts_intake_over_and_the_old_runs_answer_does_not_count(self):
        request = sample.issue_request()
        t = request.updated_at
        request = machine.apply(request, event("intake_started", "factory", t + 1), SETTINGS)
        request = machine.apply(request, event("run_failed", "factory", t + 2), SETTINGS)
        request = self.with_run(request, "intake", t + 3, "running")
        changed = machine.apply(request, event("input_changed", "github", t + 10, hash=sample.HASH_B), SETTINGS)
        self.assertEqual((changed.state, changed.state_since, changed.stage_failures), ("intake", t + 10, 0))
        self.assertEqual(machine.stages_due(changed), ())  # the old run is still going: no second one beside it
        with self.assertRaises(machine.IllegalTransition):
            machine.apply(changed, event("intake_done", "role:ahk-product", t + 20), SETTINGS)
        changed = self.with_run(changed, "intake", t + 3, "finished")
        with self.assertRaises(machine.IllegalTransition):
            machine.apply(changed, event("intake_done", "role:ahk-product", t + 20), SETTINGS)
        self.assertEqual(machine.stages_due(changed), (("intake", None),))  # intake of the new text
        again = self.with_run(changed, "intake", t + 21, "finished", attempt=2)
        self.assertEqual(machine.apply(again, event("intake_done", "role:ahk-product", t + 30), SETTINGS).state, "planning")

    def test_a_run_started_in_the_tick_that_entered_the_state_counts(self):
        request = sample.issue_request()
        t = request.updated_at
        request = machine.apply(request, event("intake_started", "factory", t + 1), SETTINGS)
        for started, state in ((t + 1, "planning"), (t + 0.999, None)):
            with self.subTest(started=started - t):
                ended = dataclasses.replace(request, runs=(sample.run("intake", started, "finished"),))
                if state is None:
                    with self.assertRaises(machine.IllegalTransition):
                        machine.apply(ended, event("intake_done", "role:ahk-product", t + 60), SETTINGS)
                else:
                    self.assertEqual(machine.apply(ended, event("intake_done", "role:ahk-product", t + 60), SETTINGS).state, state)

    def test_a_run_of_the_old_text_that_starts_after_the_change_still_does_not_count(self):
        """Launched for the old text, it waited for the person's start approval and was let go after the text changed."""
        request = sample.issue_request()
        t = request.updated_at
        request = machine.apply(request, event("intake_started", "factory", t + 1), SETTINGS)
        waiting = self.with_run(request, "intake", t + 1, "starting")
        started = machine.run_started(waiting, "-:intake:1", t + 500)  # no change: its clock is the real start
        self.assertEqual([(run.status, run.started_at) for run in started.runs], [("running", t + 500)])
        for change, start in ((t + 60, t + 60), (t + 60, t + 90)):  # in the tick that saw the change, and later
            with self.subTest(start=start - t):
                changed = machine.apply(waiting, event("input_changed", "github", change, hash=sample.HASH_B), SETTINGS)
                started = machine.run_started(changed, "-:intake:1", start)
                self.assertEqual([(run.status, run.started_at) for run in started.runs], [("running", t + 1)])
                self.assertEqual(machine.stages_due(started), ())  # alive: not twice at once
                ended = dataclasses.replace(started, runs=(dataclasses.replace(started.runs[0], status="finished", ended_at=t + 120),))
                with self.assertRaises(machine.IllegalTransition):
                    machine.apply(ended, event("intake_done", "role:ahk-product", t + 120), SETTINGS)
                self.assertEqual(machine.stages_due(ended), (("intake", None),))

    def test_a_units_run_from_an_older_visit_keeps_its_start_too_and_only_a_starting_run_starts(self):
        request = sample.to_building(sample.issue_request())
        t = request.updated_at
        request = machine.apply(request, event("unit_started", "factory", t + 10, "u1"), SETTINGS)
        runs = (sample.run("implement", t + 5, "starting", unit_id="u1"), sample.run("implement", t + 10, "starting", unit_id="u1", attempt=2))
        request = dataclasses.replace(request, runs=runs)
        request = machine.run_started(machine.run_started(request, "u1:implement:1", t + 20), "u1:implement:2", t + 20)
        self.assertEqual([run.started_at for run in request.runs], [t + 5, t + 20])
        for run_id in ("u1:implement:1", "u1:implement:9"):  # running already, and unknown
            with self.subTest(run=run_id), self.assertRaises(machine.IllegalTransition):
                machine.run_started(request, run_id, t + 30)

    def test_a_run_of_the_old_text_never_moves_the_request_once_it_is_back_in_the_same_state(self):
        """Text changed during planning or plan_check, with a run going on. It answers after the new text got that far."""
        plan = {"units": sample.UNITS, "plan_hash": PLAN_HASH}
        cases = (
            # state, its stages, the one still running when the text changed, the results it could bring
            ("planning", ("design_plan", "split"), "split", (("plan_done", "role:ahk-delivery", plan),)),
            ("plan_check", ("plan_check_product", "plan_check_architecture"), "plan_check_architecture", (("plan_check_ready", "factory", {}), ("plan_check_not_ready", "factory", {}))),
        )
        for state, stages, slow, results in cases:
            for kind, who, data in results:
                with self.subTest(state=state, result=kind):
                    request = sample.issue_request()
                    t = request.updated_at
                    request = machine.apply(request, event("intake_started", "factory", t + 1), SETTINGS)
                    request = machine.apply(request, event("intake_done", "role:ahk-product", t + 2), SETTINGS)
                    if state == "plan_check":
                        request = machine.apply(request, event("plan_done", "role:ahk-delivery", t + 3, **plan), SETTINGS)
                    for stage in stages:
                        request = self.with_run(request, stage, t + 4, "running" if stage == slow else "finished")
                    request = machine.apply(request, event("input_changed", "github", t + 10, hash=sample.HASH_B), SETTINGS)
                    self.assertEqual((request.state, machine.stages_due(request)), ("intake", (("intake", None),)))
                    with self.assertRaises(machine.IllegalTransition):
                        machine.apply(request, event(kind, who, t + 11, **data), SETTINGS)  # while intake reads the new text
                    request = self.with_run(request, "intake", t + 12, "finished")
                    request = machine.apply(request, event("intake_done", "role:ahk-product", t + 13), SETTINGS)
                    if state == "plan_check":
                        for stage in ("design_plan", "split"):
                            request = self.with_run(request, stage, t + 14, "finished")
                        request = machine.apply(request, event("plan_done", "role:ahk-delivery", t + 15, **plan), SETTINGS)
                    self.assertEqual(request.state, state)
                    first = next(stage for stage in stages if stage != slow)
                    request = self.with_run(request, first, t + 16, "finished", attempt=2)  # only the slow one is still the old text's
                    request = self.with_run(request, slow, t + 4, "finished")
                    with self.assertRaises(machine.IllegalTransition):
                        machine.apply(request, event(kind, who, t + 17, **data), SETTINGS)
                    self.assertEqual(machine.stages_due(request), ((slow, None),))
                    request = self.with_run(request, slow, t + 18, "finished", attempt=2)
                    self.assertNotEqual(machine.apply(request, event(kind, who, t + 19, **data), SETTINGS).state, state)

    def test_a_change_after_a_twice_refused_plan_resumes_from_intake_and_without_a_change_from_planning(self):
        request = sample.issue_request()
        t = request.updated_at
        request = machine.apply(request, event("intake_started", "factory", t + 1), SETTINGS)
        request = machine.apply(request, event("intake_done", "role:ahk-product", t + 2), SETTINGS)
        for round_ in range(SETTINGS.max_not_ready):
            request = machine.apply(request, event("plan_done", "role:ahk-delivery", t + 3 + round_ * 2, units=sample.UNITS, plan_hash=PLAN_HASH), SETTINGS)
            request = machine.apply(request, event("plan_check_not_ready", "factory", t + 4 + round_ * 2), SETTINGS)
        self.assertEqual((request.attention.reason, request.resume_to), ("plan_not_ready_twice", "planning"))
        changed = request
        for again in range(2):  # the person saves the issue twice before resuming
            changed = machine.apply(changed, event("input_changed", "github", t + 20 + again, hash=sample.HASH_B), SETTINGS)
        self.assertEqual(machine.apply(changed, event("resumed", "person:page", t + 30), SETTINGS).state, "intake")
        self.assertEqual(machine.apply(request, event("resumed", "person:page", t + 30), SETTINGS).state, "planning")

    def test_a_change_while_stopped_after_approval_is_only_flagged(self):
        request = sample.to_building(sample.issue_request())
        stopped = machine.apply(request, event("cost_ceiling_reached", "factory", request.updated_at + 1, cost=20.1), SETTINGS)
        changed = machine.apply(stopped, event("input_changed", "github", stopped.updated_at + 1, hash=sample.HASH_B), SETTINGS)
        self.assertEqual((changed.state, changed.resume_to, changed.attention.resume_to), ("needs_attention", "building", "building"))
        self.assertTrue(changed.edited_after_approval)
        self.assertEqual((changed.plan_units, changed.frozen, changed.state_since), (stopped.plan_units, stopped.frozen, stopped.state_since))
        self.assertEqual(machine.apply(changed, event("resumed", "person:page", changed.updated_at + 1), SETTINGS).state, "building")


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


class ResumeTest(unittest.TestCase):
    """A stop and a resume to the same state keep what had finished: only the stages that were left are due again."""

    def planning_with_design_done(self):
        request = sample.issue_request()
        t = request.updated_at
        request = machine.apply(request, event("intake_started", "factory", t + 1), SETTINGS)
        request = machine.apply(request, event("intake_done", "role:ahk-product", t + 2), SETTINGS)
        return dataclasses.replace(request, runs=(sample.run("design_plan", t + 3, "finished"),)), t

    def test_a_request_stop_in_the_same_state_keeps_the_finished_stage(self):
        request, t = self.planning_with_design_done()
        self.assertEqual(machine.stages_due(request), (("split", None),))
        entered = request.state_since
        for attempt in range(SETTINGS.stage_retries + 1):
            request = machine.apply(request, event("run_failed", "factory", t + 10 + attempt, detail="split: no units.json"), SETTINGS)
        self.assertEqual((request.state, request.attention.resume_to), ("needs_attention", "planning"))
        self.assertEqual(request.attention.since, t + 10 + SETTINGS.stage_retries)  # the page still says since when
        resumed = machine.apply(request, event("resumed", "person:page", t + 100), SETTINGS)
        self.assertEqual(resumed.state_since, entered)  # back in the same state: its clock did not restart
        self.assertEqual(machine.stages_due(resumed), (("split", None),))  # design_plan is not run again

    def test_two_stops_in_a_row_still_keep_the_finished_stage(self):
        request, t = self.planning_with_design_done()
        for round_ in range(2):
            for attempt in range(SETTINGS.stage_retries + 1):
                request = machine.apply(request, event("run_failed", "factory", t + 10 + round_ * 10 + attempt), SETTINGS)
            request = machine.apply(request, event("resumed", "person:page", t + 15 + round_ * 10), SETTINGS)
        self.assertEqual(machine.stages_due(request), (("split", None),))

    def test_a_stop_in_a_side_by_side_state_keeps_the_half_that_had_finished(self):
        request = sample.issue_request()
        t = request.updated_at
        for step in (
            event("intake_started", "factory", t + 1),
            event("intake_done", "role:ahk-product", t + 2),
            event("plan_done", "role:ahk-delivery", t + 3, units=sample.UNITS, plan_hash=PLAN_HASH),
        ):
            request = machine.apply(request, step, SETTINGS)
        request = dataclasses.replace(request, runs=(sample.run("plan_check_product", t + 4, "finished"),))
        stopped = machine.apply(request, event("cost_ceiling_reached", "factory", t + 5, cost=20.1), SETTINGS)
        resumed = machine.apply(stopped, event("resumed", "person:page", t + 6), SETTINGS)
        self.assertEqual(machine.stages_due(resumed), (("plan_check_architecture", None),))

    def verifying_with_verify_done(self):
        request = sample.to_building(sample.issue_request())
        t = request.updated_at
        request = machine.apply(request, event("unit_started", "factory", t + 1, "u1"), SETTINGS)
        request = machine.apply(request, event("implement_done", "role:ahk-developer", t + 2, "u1"), SETTINGS)
        return dataclasses.replace(request, runs=(sample.run("verify", t + 3, "finished", unit_id="u1"),)), t

    def test_a_unit_stop_in_the_same_state_keeps_the_finished_half(self):
        request, t = self.verifying_with_verify_done()
        self.assertEqual(machine.stages_due(request), (("security", "u1"),))
        for attempt in range(SETTINGS.stage_retries + 1):
            request = machine.apply(request, event("run_failed", "factory", t + 10 + attempt, "u1"), SETTINGS)
        self.assertEqual((request.unit("u1").state, request.unit("u1").resume_to), ("failed", "verifying"))
        resumed = machine.apply(request, event("resumed", "person:page", t + 20), SETTINGS)
        self.assertEqual(resumed.unit("u1").state, "verifying")
        self.assertEqual(machine.stages_due(resumed), (("security", "u1"),))

    def test_a_request_stop_while_building_leaves_the_unit_where_it_was_with_its_finished_half(self):
        request, t = self.verifying_with_verify_done()
        stopped = machine.apply(request, event("cost_ceiling_reached", "factory", t + 10, cost=20.1), SETTINGS)
        resumed = machine.apply(stopped, event("resumed", "person:page", t + 20), SETTINGS)
        self.assertEqual(machine.stages_due(resumed), (("security", "u1"),))

    def test_a_resume_to_another_state_starts_that_state_afresh(self):
        request = sample.issue_request()
        t = request.updated_at
        request = machine.apply(request, event("intake_started", "factory", t + 1), SETTINGS)
        request = machine.apply(request, event("intake_done", "role:ahk-product", t + 2), SETTINGS)
        for round_ in range(SETTINGS.max_not_ready):
            request = dataclasses.replace(request, runs=(*request.runs, sample.run("design_plan", t + 10 + round_ * 10, "finished", attempt=round_ + 1)))
            request = machine.apply(request, event("plan_done", "role:ahk-delivery", t + 12 + round_ * 10, units=sample.UNITS, plan_hash=PLAN_HASH), SETTINGS)
            request = machine.apply(request, event("plan_check_not_ready", "factory", t + 14 + round_ * 10), SETTINGS)
        self.assertEqual((request.state, request.attention.resume_to), ("needs_attention", "planning"))  # from plan_check
        resumed = machine.apply(request, event("resumed", "person:page", t + 50), SETTINGS)
        self.assertEqual(resumed.state, "planning")
        self.assertGreaterEqual(resumed.state_since, t + 24)  # not the first visit's clock
        self.assertEqual(machine.stages_due(resumed), (("design_plan", None),))  # the plan is made again from the findings

    def test_a_failed_unit_that_resumes_elsewhere_starts_that_state_afresh_too(self):
        request = sample.to_building(sample.issue_request())
        t = request.updated_at
        request = machine.apply(request, event("unit_started", "factory", t + 1, "u1"), SETTINGS)
        request = machine.apply(request, event("implement_done", "role:ahk-developer", t + 2, "u1"), SETTINGS)
        for round_ in range(SETTINGS.max_verify_failed):
            request = dataclasses.replace(request, runs=(*request.runs, sample.run("verify", t + 10 + round_ * 10, "finished", unit_id="u1", attempt=round_ + 1)))
            request = machine.apply(request, event("verify_failed", "factory", t + 11 + round_ * 10, "u1"), SETTINGS)
            if request.state == "building":
                request = machine.apply(request, event("fix_done", "role:ahk-developer", t + 12 + round_ * 10, "u1"), SETTINGS)
        self.assertEqual((request.state, request.unit("u1").resume_to), ("needs_attention", "fixing"))
        self.assertEqual(request.unit("u1").state_since, request.attention.since)  # not the clock of `verifying`
        resumed = machine.apply(request, event("resumed", "person:page", t + 50), SETTINGS)
        self.assertEqual(machine.stages_due(resumed), (("fix", "u1"),))

    def test_an_approval_given_during_a_stop_in_awaiting_approval_counts_and_an_older_one_still_does_not(self):
        request = sample.to_approval(sample.issue_request())
        came_up = request.state_since
        stopped = machine.apply(request, event("cost_ceiling_reached", "factory", came_up + 10, cost=20.1), SETTINGS)
        resumed = machine.apply(stopped, event("resumed", "person:page", came_up + 100), SETTINGS)
        self.assertEqual(resumed.state_since, came_up)  # the same plan is still the one up for approval
        during = machine.apply(resumed, event("approved", "person:maintainer", came_up + 101, **sample.approval_data(came_up + 50)), SETTINGS)
        self.assertEqual(during.state, "building")
        with self.assertRaises(machine.IllegalTransition):
            machine.apply(resumed, event("approved", "person:maintainer", came_up + 101, **sample.approval_data(came_up - 5)), SETTINGS)


class ApprovalSecondsTest(unittest.TestCase):
    """GitHub keeps times to the second, so the approval and the plan's arrival are compared by whole seconds."""

    def test_the_same_second_counts_one_second_earlier_does_not(self):
        request = sample.to_approval(sample.issue_request())
        came_up = request.state_since
        self.assertEqual(came_up, int(came_up))
        for at, accepted in ((came_up, True), (came_up + 1, True), (came_up - 1, False), (came_up + 0.9, True), (came_up - 0.1, False)):
            with self.subTest(at=at - came_up):
                data = sample.approval_data(at)
                if accepted:
                    self.assertEqual(machine.apply(request, event("approved", "person:maintainer", came_up + 60, **data), SETTINGS).state, "building")
                else:
                    with self.assertRaises(machine.IllegalTransition):
                        machine.apply(request, event("approved", "person:maintainer", came_up + 60, **data), SETTINGS)

    def test_a_plan_that_came_up_at_a_fraction_of_a_second_accepts_a_label_stamped_at_that_second(self):
        request = sample.to_approval(sample.issue_request())
        came_up = request.state_since + 0.7  # the resident's clock has fractions; GitHub's label time is the whole second
        request = dataclasses.replace(request, state_since=came_up)
        accepted = machine.apply(request, event("approved", "person:maintainer", came_up + 60, **sample.approval_data(int(came_up))), SETTINGS)
        self.assertEqual(accepted.state, "building")
        with self.assertRaises(machine.IllegalTransition):
            machine.apply(request, event("approved", "person:maintainer", came_up + 60, **sample.approval_data(int(came_up) - 1)), SETTINGS)


if __name__ == "__main__":
    unittest.main()


class QaRunTest(unittest.TestCase):
    """A QA run: one head, five stage runs in two phases, one report. No unit, no approval, no merge."""

    def test_a_pull_request_run_goes_from_received_to_reported_through_two_phases(self):
        run = sample.qa_run()
        self.assertEqual((run.state, machine.stages_of(run), machine.stages_due(run)), ("received", (), ()))
        run = machine.apply_qa(run, event("qa_started", "factory", run.created_at + 1), SETTINGS)
        self.assertEqual((run.state, run.state_since), ("checking", run.created_at + 1))
        self.assertEqual(machine.stages_of(run), (("qa_function", None), ("qa_security", None), ("qa_release", None)))
        self.assertEqual(machine.stages_due(run), machine.stages_of(run))  # the three side by side, nothing started yet
        checking = sample.qa_to_checking(sample.qa_run())
        self.assertEqual(machine.stages_due(checking), ())  # a live run of each
        self.assertEqual([one.unit_id for one in checking.runs], [None] * 3)
        run = sample.qa_to_reported(sample.qa_run())
        self.assertEqual((run.state, run.verdict, run.state_since, run.attention, run.resume_to), ("reported", "READY", run.updated_at, None, None))
        self.assertEqual([one.stage for one in run.verdicts], list(model.QA_STAGES))
        self.assertEqual([one.kind for one in run.events], ["created", "qa_started", "checking_done", "judging_done"])
        self.assertEqual(machine.stages_of(run), ())
        self.assertEqual(len(run.runs), 5)
        with self.assertRaises(machine.IllegalTransition):  # a unit's event is no QA run's
            machine.apply_qa(sample.qa_run(), event("qa_started", "factory", run.created_at + 1, "u1"), SETTINGS)
        with self.assertRaises(machine.IllegalTransition):
            machine.apply_qa(sample.qa_run(), event("unit_started", "factory", run.created_at + 1), SETTINGS)

    def test_the_reasons_its_stages_wait_go_with_a_change_of_state(self):
        """`QaRun.waits` (docs/factory.md, section 17.15) is of the stages due in the state the run is in: a cancel, a stop for a person
        and a phase that closes take every entry with them; an event that leaves the state as it is leaves them."""
        checking = sample.qa_to_checking(sample.qa_page_run())
        now = checking.state_since + 600
        run = sample.qa_waiting(sample.qa_page_run(), now)
        self.assertEqual([one.stage for one in run.waits], ["qa_function", "qa_release"])
        cancelled = machine.apply_qa(run, event("qa_cancelled", "person:page", now + 1), SETTINGS)
        self.assertEqual((cancelled.state, cancelled.waits), ("cancelled", ()))
        stopped = machine.apply_qa(run, event("cost_ceiling_reached", "factory", now + 1, detail="10.42 of 10.00 US dollars are spent", ceiling=10.0), SETTINGS)
        self.assertEqual((stopped.state, stopped.waits), ("needs_attention", ()))
        resumed = machine.apply_qa(stopped, event("resumed", "person:page", now + 2), SETTINGS)
        self.assertEqual((resumed.state, resumed.waits), ("checking", ()))
        going = dataclasses.replace(sample.qa_to_checking(sample.qa_page_run()), waits=run.waits)
        judging = machine.apply_qa(going, event("checking_done", "factory", now + 1, verdicts=sample.qa_verdicts(model.QA_STAGES[:3])), SETTINGS)
        self.assertEqual((judging.state, judging.waits), ("judging", ()))

    def test_the_whole_verdict_is_ready_only_when_all_five_are(self):
        self.assertEqual(sample.qa_to_reported(sample.qa_run()).verdict, "READY")
        for stage in model.QA_STAGES:
            with self.subTest(stage):
                run = sample.qa_to_reported(sample.qa_run(), not_ready=(stage,))
                self.assertEqual(run.verdict, "NOT-READY")
                self.assertEqual([one.verdict for one in run.verdicts if one.stage == stage], ["NOT-READY"])
                self.assertEqual([one.verdict for one in run.verdicts if one.stage != stage], ["READY"] * 4)
        self.assertEqual(sample.qa_to_reported(sample.qa_run(), not_ready=model.QA_STAGES).verdict, "NOT-READY")
        self.assertIsNone(sample.qa_to_checking(sample.qa_run()).verdict)  # none before the report

    def test_a_phase_ends_with_the_verdicts_of_its_own_stages_from_runs_of_this_visit_and_in_no_other_way(self):
        run = sample.qa_to_checking(sample.qa_run())
        t = run.state_since
        first = sample.qa_verdicts(model.QA_STAGES[:3])

        def done(kind, verdicts, who="factory", of=run):
            return machine.apply_qa(of, event(kind, who, t + 10, verdicts=verdicts), SETTINGS)

        judging = done("checking_done", first)
        self.assertEqual((judging.state, [one.stage for one in judging.verdicts]), ("judging", list(model.QA_STAGES[:3])))
        for bad in (
            first[:2], sample.qa_verdicts(model.QA_STAGES), sample.qa_verdicts(model.QA_STAGES[3:]), [{**first[0], "verdict": "APPROVE"}, *first[1:]],
            [{**first[0], "summary": "x" * 201}, *first[1:]], [{**first[0], "stage": "review"}, *first[1:]], [first[0], first[0], first[2]], [{**first[0], "extra": 1}, *first[1:]], None, "READY", [],
        ):
            with self.subTest(bad=str(bad)[:60]), self.assertRaises(machine.IllegalTransition):
                done("checking_done", bad)
        with self.assertRaises(machine.IllegalTransition):  # the factory reads the reports; no role says so
            done("checking_done", first, who="role:ahk-quality")
        with self.assertRaises(machine.IllegalTransition):  # not in judging
            done("judging_done", sample.qa_verdicts(model.QA_STAGES[3:]))
        early = dataclasses.replace(run, runs=(sample.qa_stage_run(run, "qa_function", t - 5, "finished"), *run.runs[1:]))
        with self.assertRaises(machine.IllegalTransition):  # a run of the phase that started before this visit of the state
            done("checking_done", first, of=early)
        with self.assertRaises(machine.IllegalTransition):  # the second phase carries its own two verdicts only
            done("judging_done", sample.qa_verdicts(model.QA_STAGES), of=judging)
        kept = dataclasses.replace(judging, verdicts=judging.verdicts[:2])
        with self.assertRaises(machine.IllegalTransition):  # the whole needs all five
            done("judging_done", sample.qa_verdicts(model.QA_STAGES[3:]), of=kept)
        reported = done("judging_done", sample.qa_verdicts(model.QA_STAGES[3:], not_ready=("qa_acceptance",)), of=judging)
        self.assertEqual((reported.state, reported.verdict), ("reported", "NOT-READY"))

    def test_a_person_cancels_a_run_from_every_state_but_the_terminal_ones_and_github_when_the_pull_request_closed_unmerged(self):
        by_person = {row.state for row in machine.QA_TRANSITIONS if row.event == "qa_cancelled" and row.who == machine.WHO_PERSON}
        self.assertEqual(by_person, set(model.QA_STATES) - set(model.TERMINAL_QA_STATES))
        self.assertEqual(by_person, {row.state for row in machine.QA_TRANSITIONS if row.event == "qa_cancelled" and row.who == machine.WHO_GITHUB})
        for make in (sample.qa_run, lambda: sample.qa_to_checking(sample.qa_run()), lambda: sample.qa_stopped_for_cost(sample.qa_run())):
            run = make()
            t = run.updated_at
            cancelled = machine.apply_qa(run, event("qa_cancelled", "person:page", t + 1), SETTINGS)
            self.assertEqual((cancelled.state, cancelled.attention, cancelled.resume_to, cancelled.state_since), ("cancelled", None, None, t + 1))
            self.assertEqual(machine.apply_qa(run, event("qa_cancelled", "github", t + 1, merged=False, number=7), SETTINGS).state, "cancelled")
            with self.assertRaises(machine.IllegalTransition):  # a merged pull request goes on to its report
                machine.apply_qa(run, event("qa_cancelled", "github", t + 1, merged=True, number=7), SETTINGS)
            with self.assertRaises(machine.IllegalTransition):
                machine.apply_qa(run, event("qa_cancelled", "github", t + 1, number=7), SETTINGS)
            with self.assertRaises(machine.IllegalTransition):
                machine.apply_qa(run, event("qa_cancelled", "role:ahk-quality", t + 1), SETTINGS)
        for run in (sample.qa_to_checking(sample.qa_tag_run()), sample.qa_stopped_for_cost(sample.qa_page_run())):  # no pull request to close
            with self.assertRaises(machine.IllegalTransition):
                machine.apply_qa(run, event("qa_cancelled", "github", run.updated_at + 1, merged=False), SETTINGS)
            self.assertEqual(machine.apply_qa(run, event("qa_cancelled", "person:owner", run.updated_at + 1), SETTINGS).state, "cancelled")
        for run in (sample.qa_to_reported(sample.qa_run()), cancelled):
            with self.assertRaises(machine.IllegalTransition):
                machine.apply_qa(run, event("qa_cancelled", "person:page", run.updated_at + 1), SETTINGS)

    def test_a_failed_run_is_retried_up_to_the_limit_then_the_run_stops_and_resume_returns_with_a_fresh_count(self):
        run = sample.qa_to_checking(sample.qa_run())
        t = run.state_since
        for n in range(1, SETTINGS.stage_retries + 1):
            run = machine.apply_qa(run, event("run_failed", "factory", t + n, run=f"-:qa_function:{n}"), SETTINGS)
            self.assertEqual((run.state, run.stage_failures, run.state_since), ("checking", n, t))
        stopped = machine.apply_qa(run, event("run_timed_out", "clock", t + 10, run="-:qa_function:3", detail="qa_function timed out"), SETTINGS)
        self.assertEqual((stopped.state, stopped.attention.reason, stopped.attention.detail), ("needs_attention", "run_failed_repeatedly", "qa_function timed out"))
        self.assertEqual((stopped.resume_to, stopped.attention.resume_to, stopped.attention.unit_id, stopped.attention.actions), ("checking", "checking", None, ("resume", "cancel")))
        self.assertEqual(stopped.state_since, t)  # a stop that resumes to the same state keeps the time
        with self.assertRaises(machine.IllegalTransition):  # a result while it waits for a person
            machine.apply_qa(stopped, event("checking_done", "factory", t + 11, verdicts=sample.qa_verdicts(model.QA_STAGES[:3])), SETTINGS)
        with self.assertRaises(machine.IllegalTransition):  # the factory resumes only a stop for cost
            machine.apply_qa(stopped, event("resumed", "factory", t + 20), SETTINGS)
        back = machine.apply_qa(stopped, event("resumed", "person:page", t + 20), SETTINGS)
        self.assertEqual((back.state, back.stage_failures, back.attention, back.resume_to), ("checking", 0, None, None))
        uncounted = machine.apply_qa(back, event("run_failed", "factory", t + 21, run="-:qa_release:2", counted=False), SETTINGS)
        self.assertEqual((uncounted.state, uncounted.stage_failures), ("checking", 0))  # an end through no fault of the role

    def test_the_cost_ceiling_stops_the_run_and_a_raised_ceiling_lets_the_factory_resume_it(self):
        run = sample.qa_stopped_for_cost(sample.qa_page_run())
        self.assertEqual((run.state, run.attention.reason, run.resume_to, run.events[-1].data["ceiling"]), ("needs_attention", "cost_ceiling", "checking", 10.0))
        self.assertEqual(run.attention.detail, "10.42 of 10.00 US dollars are spent")
        self.assertEqual(machine.apply_qa(run, event("resumed", "factory", run.updated_at + 1, detail="the cost ceiling was raised"), SETTINGS).state, "checking")
        self.assertEqual(machine.apply_qa(run, event("resumed", "person:page", run.updated_at + 1), SETTINGS).state, "checking")
        with self.assertRaises(machine.IllegalTransition):
            machine.apply_qa(sample.qa_run(), event("cost_ceiling_reached", "factory", run.updated_at + 1), SETTINGS)  # nothing runs in `received`
