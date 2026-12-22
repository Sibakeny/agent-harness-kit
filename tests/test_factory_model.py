"""The factory's types, their strict JSON, the API examples, the TypeScript copy and the design document stay in step."""
import dataclasses
import json
import re
import unittest
from pathlib import Path

import backend_path  # noqa: F401
import factory_sample as sample

from factory import machine, model

ROOT = Path(__file__).resolve().parent.parent
EXAMPLES = ROOT / "tests" / "fixtures" / "factory" / "api"
TYPESCRIPT = ROOT / "ui" / "src" / "factoryTypes.ts"
DESIGN = ROOT / "docs" / "factory.md"


class JsonTest(unittest.TestCase):
    def test_a_state_goes_to_json_and_back_unchanged(self):
        state = sample.sample_state()
        data = model.to_json(state)
        self.assertEqual(json.loads(json.dumps(data)), data)  # plain JSON data, nothing else
        self.assertEqual(model.from_json(model.FactoryState, data), state)

    def test_an_unknown_key_a_missing_key_and_a_wrong_type_are_refused(self):
        data = model.to_json(sample.issue_request())
        with self.assertRaises(model.Malformed):
            model.from_json(model.Request, {**data, "extra": 1})
        without = dict(data)
        del without["title"]
        with self.assertRaises(model.Malformed):
            model.from_json(model.Request, without)
        with self.assertRaises(model.Malformed):
            model.from_json(model.Request, {**data, "created_at": "yesterday"})
        with self.assertRaises(model.Malformed):
            model.from_json(model.Request, {**data, "state": "sleeping"})
        with self.assertRaises(model.Malformed):
            model.from_json(model.Request, {**data, "units": {}})
        with self.assertRaises(model.Malformed):
            model.from_json(model.Request, {**data, "edited_after_approval": "no"})

    def test_identifiers_that_reach_a_command_line_are_held_to_their_form(self):
        for bad in ("Req-0123456789ab", "req-0123456789ab; rm -rf /", "req-0123", "issue 42"):
            with self.subTest(id=bad), self.assertRaises(model.Malformed):
                model.from_json(model.Request, {**model.to_json(sample.issue_request()), "id": bad})
        spec = dict(sample.UNITS[0])
        for bad in ("Request Store", "request_store", "-leading", "a" * 41, "ümlaut", "$(whoami)"):
            with self.subTest(slug=bad), self.assertRaises(model.Malformed):
                model.from_json(model.UnitSpec, {**spec, "slug": bad})
        for bad in ("u0", "unit1", "u100", "U1"):
            with self.subTest(unit=bad), self.assertRaises(model.Malformed):
                model.from_json(model.UnitSpec, {**spec, "id": bad})
        model.from_json(model.UnitSpec, {**spec, "slug": "a"})
        model.from_json(model.UnitSpec, {**spec, "id": "u99"})

    def test_a_stage_run_names_the_role_of_its_stage_and_a_unit_where_the_stage_needs_one(self):
        run = model.to_json(sample.with_runs(sample.issue_request()).runs[0])
        with self.assertRaises(model.Malformed):
            model.from_json(model.StageRun, {**run, "role": "ahk-developer"})
        with self.assertRaises(model.Malformed):
            model.from_json(model.StageRun, {**run, "unit_id": "u1"})
        with self.assertRaises(model.Malformed):
            model.from_json(model.StageRun, {**run, "stage": "implement", "role": "ahk-developer"})  # needs a unit
        with self.assertRaises(model.Malformed):
            model.from_json(model.StageRun, {**run, "id": "wrong"})
        with self.assertRaises(model.Malformed):
            model.from_json(model.StageRun, {**run, "ref": {"kind": "session", "id": "chat-1"}})

    def test_settings_are_bounded(self):
        defaults = model.to_json(model.Settings())
        for key, bad in (("cost_ceiling_usd", 0), ("stage_retries", 11), ("poll_seconds", 1), ("merge_method", "rebase"), ("repo", "just-a-name"), ("max_parallel_runs", 0)):
            with self.subTest(key=key), self.assertRaises(model.Malformed):
                model.from_json(model.Settings, {**defaults, key: bad})
        with self.assertRaises(model.Malformed):
            model.from_json(model.Settings, {**defaults, "role_models": {"ahk-nobody": "haiku"}})
        with self.assertRaises(model.Malformed):
            model.from_json(model.Settings, {**defaults, "labels": {**defaults["labels"], "approve": "factory"}})
        self.assertEqual(model.Labels().of_state("awaiting_approval"), "factory:awaiting-approval")

    def test_an_event_names_who_caused_it(self):
        for who in ("person", "role:ahk-nobody", "factory:x", "someone", "github:1"):
            with self.subTest(who=who), self.assertRaises(model.Malformed):
                model.Event(sample.T0, "created", who, None, {})
        for who in ("person:maintainer", "person:page", "role:ahk-product", "factory", "github", "clock"):
            model.Event(sample.T0, "created", who, None, {})

    def test_a_request_in_needs_attention_carries_its_attention_and_no_other_does(self):
        data = model.to_json(sample.issue_request())
        with self.assertRaises(model.Malformed):
            model.from_json(model.Request, {**data, "state": "needs_attention"})
        stopped = machine.apply(sample.to_approval(sample.issue_request()), sample.event("cost_ceiling_reached", "factory", sample.T0 + 5000), sample.SETTINGS)
        with self.assertRaises(model.Malformed):
            model.from_json(model.Request, {**model.to_json(stopped), "attention": None})

    def test_a_plan_whose_unit_depends_on_an_unknown_unit_is_refused(self):
        data = model.to_json(sample.to_approval(sample.issue_request()))
        data["plan_units"][1]["depends_on"] = ["u7"]
        with self.assertRaises(model.Malformed):
            model.from_json(model.Request, data)


class ExamplesTest(unittest.TestCase):
    """Every example under tests/fixtures/factory/api/ reads as its type, strictly, and writes back the same."""

    SHAPES = {
        "requests.json": ("list", model.Request),
        "request-detail.json": ("detail", model.Request),
        "settings.json": ("settings", model.Settings),
        "settings.body.json": ("settings_body", None),
        "status.json": ("status", model.FactoryStatus),
        "actions.json": ("actions", None),
        "create.body.json": ("create_body", None),
        "approve.body.json": ("request_body", None),
        "resume.body.json": ("request_body", None),
        "cancel.body.json": ("request_body", None),
        "action-accepted.json": ("action_accepted", model.Action),
        "error.json": ("error", None),
    }

    def read(self, name: str):
        text = (EXAMPLES / name).read_text(encoding="utf-8")
        self.assertTrue(text.endswith("\n"), name)
        return json.loads(text)

    def test_every_example_file_is_listed_and_every_listed_file_exists(self):
        self.assertEqual(sorted(path.name for path in EXAMPLES.glob("*.json")), sorted(self.SHAPES))

    def test_the_request_list_rows_are_requests_with_their_cost_and_current_stage(self):
        data = self.read("requests.json")
        self.assertEqual(set(data), {"now", "requests"})
        self.assertGreaterEqual(len(data["requests"]), 2)
        for row in data["requests"]:
            self.assertEqual(set(row), {"request", "cost", "current"})
            request = model.from_json(model.Request, row["request"])
            self.assertEqual(model.to_json(request), row["request"])
            model.from_json(model.Cost, row["cost"])
            self.check_current(request, row["current"])
        states = {row["request"]["state"] for row in data["requests"]}
        self.assertIn("awaiting_approval", states)
        self.assertIn("needs_attention", states)

    def check_current(self, request: model.Request, current: dict) -> None:
        self.assertEqual(set(current), {"stages", "unit_id", "label"})
        self.assertEqual(current["stages"], [stage for stage, _unit in machine.stages_due(request)])
        unit = machine.unit_in_flight(request)
        self.assertEqual(current["unit_id"], unit.spec.id if unit else None)
        self.assertEqual(current["label"], model.Labels().of_state(request.state))

    def test_the_detail_is_one_request_with_its_cost_stages_and_outcomes(self):
        data = self.read("request-detail.json")
        self.assertEqual(set(data), {"now", "request", "cost", "current", "outcomes"})
        request = model.from_json(model.Request, data["request"])
        self.assertEqual(model.to_json(request), data["request"])
        self.assertEqual(request.state, "building")
        self.assertTrue(request.runs)
        self.assertTrue(request.approval)
        model.from_json(model.Cost, data["cost"])
        self.check_current(request, data["current"])
        for outcome in data["outcomes"]:
            model.from_json(model.Outcome, outcome)

    def test_settings_and_their_body(self):
        settings = model.from_json(model.Settings, self.read("settings.json"))
        self.assertEqual(settings.repo, sample.REPO)
        body = self.read("settings.body.json")
        self.assertTrue(set(body) <= set(model.to_json(model.Settings())))  # a body carries the fields that change
        self.assertNotIn("repo", body)
        model.from_json(model.Settings, {**model.to_json(settings), **body})

    def test_status_actions_and_the_bodies_of_the_buttons(self):
        status = model.from_json(model.FactoryStatus, self.read("status.json"))
        self.assertTrue(status.alive)
        actions = self.read("actions.json")
        self.assertEqual(set(actions), {"pending", "settled"})
        for action in actions["pending"]:
            model.from_json(model.Action, action)
        for outcome in actions["settled"]:
            model.from_json(model.Outcome, outcome)
        create = self.read("create.body.json")
        self.assertEqual(set(create), {"title", "body", "repo"})
        model.Action("act-0000000000ff", "create", sample.T0, "owner-1", None, create)  # the backend wraps the body in an action
        for name in ("approve.body.json", "resume.body.json", "cancel.body.json"):
            self.assertEqual(set(self.read(name)), {"id"}, name)
            model.Action("act-0000000000ff", name.split(".")[0], sample.T0, "owner-1", self.read(name)["id"], {})
        accepted = self.read("action-accepted.json")
        self.assertEqual(set(accepted), {"action"})
        model.from_json(model.Action, accepted["action"])
        error = self.read("error.json")
        self.assertEqual(set(error), {"error", "message"})


class TypeScriptTest(unittest.TestCase):
    """The names in ui/src/factoryTypes.ts are the names here: the page and the backend cannot drift apart."""

    def consts(self) -> dict[str, list[str]]:
        text = TYPESCRIPT.read_text(encoding="utf-8")
        found = {}
        for name, body in re.findall(r"export const ([A-Z_]+) = \[([^\]]*)\] as const", text):
            found[name] = re.findall(r"'([^']+)'", body)
        return found

    def test_the_name_lists_match(self):
        consts = self.consts()
        self.assertEqual(consts["REQUEST_STATES"], list(model.REQUEST_STATES))
        self.assertEqual(consts["UNIT_STATES"], list(model.UNIT_STATES))
        self.assertEqual(consts["STAGES"], list(model.STAGES))
        self.assertEqual(consts["ROLES"], list(model.ROLES))
        self.assertEqual(consts["EVENT_KINDS"], list(model.EVENT_KINDS))
        self.assertEqual(consts["ATTENTION_REASONS"], list(model.ATTENTION_REASONS))
        self.assertEqual(consts["ATTENTION_ACTIONS"], list(model.ATTENTION_ACTIONS))
        self.assertEqual(consts["RUN_STATUSES"], list(model.RUN_STATUSES))
        self.assertEqual(consts["UNIT_KINDS"], list(model.UNIT_KINDS))
        self.assertEqual(consts["ACTION_KINDS"], list(model.ACTION_KINDS))
        self.assertEqual(consts["TOKEN_SOURCES"], list(model.TOKEN_SOURCES))
        self.assertEqual(consts["MERGE_METHODS"], list(model.MERGE_METHODS))

    def test_every_field_of_every_type_is_in_the_typescript_file(self):
        text = TYPESCRIPT.read_text(encoding="utf-8")
        for kind in (model.Settings, model.Labels, model.Source, model.FrozenInput, model.Approval, model.RunRef, model.StageRun, model.UnitSpec, model.PullRequest, model.Unit, model.Attention, model.Event, model.Request, model.Action, model.Outcome, model.FactoryStatus, model.Cost):
            block = re.search(rf"export interface {kind.__name__} \{{(.*?)\n\}}", text, re.S)
            self.assertIsNotNone(block, kind.__name__)
            fields = set(re.findall(r"^\s+(\w+)\??:", block.group(1), re.M))
            self.assertEqual(fields, {one.name for one in dataclasses.fields(kind)}, kind.__name__)


class DesignDocumentTest(unittest.TestCase):
    """docs/factory.md names every state, stage, event kind, label and reason the code has, so the two cannot drift silently."""

    def test_every_name_in_the_code_is_in_the_document(self):
        text = DESIGN.read_text(encoding="utf-8")
        for group in (model.REQUEST_STATES, model.UNIT_STATES, tuple(model.STAGES), model.EVENT_KINDS, model.ATTENTION_REASONS, model.ROLES):
            for name in group:
                self.assertIn(f"`{name}`", text, name)
        labels = model.Labels()
        for label in (labels.trigger, labels.approve, labels.stop):
            self.assertIn(f"`{label}`", text, label)
        self.assertIn("593e65e42ef515b439b1bab525af6ae4f058f38e", text)  # the Manual's commit

    def test_every_transition_row_is_in_the_document(self):
        text = DESIGN.read_text(encoding="utf-8")
        for row in (*machine.REQUEST_TRANSITIONS, *machine.UNIT_TRANSITIONS):
            to = {machine.SAME: "（同じ）", machine.RESUME: "（戻る）"}.get(row.to, f"`{row.to}`")
            line = f"| `{row.state}` | `{row.event}` | {to} |"
            self.assertIn(line, text, line)


if __name__ == "__main__":
    unittest.main()
