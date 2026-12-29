"""The factory's types, their strict JSON, the API examples, the TypeScript copy and the design document stay in step."""
import dataclasses
import json
import re
import unittest
from pathlib import Path

import backend_path  # noqa: F401
import factory_sample as sample

from factory import machine, model
from factory.redact import seen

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

    def test_no_label_the_factory_sets_is_one_a_maintainer_sets(self):
        for name in ("trigger", "approve", "stop"):
            for state in model.REQUEST_STATES:
                for prefix in ("factory:", "bot ", "F"):
                    label = f"{prefix}{state.replace('_', '-')}"
                    for value in (label, label.upper(), label + " "):
                        with self.subTest(name, value=value), self.assertRaisesRegex(model.Malformed, "the labels differ"):
                            model.Labels(**{name: value, "state_prefix": prefix})
        for same in ({"approve": "Factory"}, {"stop": "FACTORY"}, {"approve": "a b", "stop": "A  B"}, {"trigger": "go", "stop": "go "}, {"trigger": "Factory:Stop"}, {"state_prefix": "FACTORY:", "trigger": "factory:done"}):
            with self.subTest(same), self.assertRaisesRegex(model.Malformed, "the labels differ"):
                model.Labels(**same)
        for fine in ({}, {"trigger": "factory:go"}, {"trigger": "done"}, {"trigger": "Done", "state_prefix": "robot:"}, {"approve": "factory:awaiting_approval"}, {"trigger": "factory:done2"}):
            with self.subTest(fine):
                labels = model.Labels(**fine)
                mirrored = {labels.of_state(state) for state in model.REQUEST_STATES}
                self.assertEqual(len(mirrored), len(model.REQUEST_STATES))
                self.assertFalse(mirrored & {labels.trigger, labels.approve, labels.stop})

    def test_no_label_a_maintainer_sets_is_one_the_factory_may_have_set_under_an_earlier_prefix(self):
        """The issues keep the state labels of before a new `state_prefix`, set by the factory after a plan came up. One
        of them renamed to be the approve label would be an approval nobody gave."""
        for name in ("trigger", "approve", "stop"):
            for state in model.REQUEST_STATES:
                for label in (f"factory:{state.replace('_', '-')}", f"FACTORY {state.replace('_', '-')} "):
                    with self.subTest(name, label=label), self.assertRaisesRegex(model.Malformed, "name of a state"):
                        model.Labels(**{name: label, "state_prefix": "robot:"})

    def test_settings_are_bounded(self):
        defaults = model.to_json(model.Settings())
        self.assertEqual((defaults["start_approval_wait_seconds"], defaults["start_retries"]), (600, 3))
        self.assertEqual((defaults["max_parallel_units"], defaults["github_writes_per_hour"]), (2, 120))
        self.assertEqual((defaults["language"], model.LANGUAGES), ("ja", ("ja", "en")))
        for key, bad in (
            ("cost_ceiling_usd", 0), ("stage_retries", 11), ("start_approval_wait_seconds", 59), ("start_retries", 11), ("start_retries", 2.0), ("poll_seconds", 1), ("merge_method", "rebase"), ("repo", "just-a-name"), ("max_parallel_runs", 0),
            ("language", "fr"), ("language", ""), ("language", "JA"), ("language", None),
            ("max_parallel_units", 0), ("max_parallel_units", -1), ("max_parallel_units", "2"), ("max_parallel_units", 2.5), ("max_parallel_units", True), ("max_parallel_units", model.MAX_UNITS + 1), ("github_writes_per_hour", 0),
        ):
            with self.subTest(key=key), self.assertRaises(model.Malformed):
                model.from_json(model.Settings, {**defaults, key: bad})
        with self.assertRaises(model.Malformed):
            model.from_json(model.Settings, {**defaults, "role_models": {"ahk-nobody": "haiku"}})
        for efforts in ({"ahk-nobody": "high"}, {"ahk-developer": "huge"}, {"ahk-developer": ""}, {"ahk-developer": None}):
            with self.subTest(efforts=efforts), self.assertRaises(model.Malformed):
                model.from_json(model.Settings, {**defaults, "role_efforts": efforts})
        with self.assertRaises(model.Malformed):
            model.from_json(model.Settings, {**defaults, "labels": {**defaults["labels"], "approve": "factory"}})
        self.assertEqual(model.Labels().of_state("awaiting_approval"), "factory:awaiting-approval")
        for units in (1, 2, model.MAX_UNITS):
            self.assertEqual(model.from_json(model.Settings, {**defaults, "max_parallel_units": units}).max_parallel_units, units)

    def test_every_role_has_a_default_effort_and_the_settings_name_another(self):
        self.assertEqual(set(model.ROLE_EFFORTS), set(model.ROLES))
        self.assertTrue(set(model.ROLE_EFFORTS.values()) <= set(model.EFFORTS))
        self.assertEqual(model.Settings().effort_of("ahk-developer"), "high")
        self.assertEqual(model.Settings(role_efforts={"ahk-developer": "low"}).effort_of("ahk-developer"), "low")
        self.assertEqual(model.Settings(role_efforts={"ahk-developer": "low"}).effort_of("ahk-product"), "medium")
        run = model.to_json(sample.run("intake", sample.T0, "finished"))
        self.assertEqual(run["effort"], "medium")
        for effort in ("", *model.EFFORTS):  # empty is what a run started by the command has: nothing was passed on
            self.assertEqual(model.from_json(model.StageRun, {**run, "effort": effort}).effort, effort)
        for effort in ("huge", "High", None, 1):
            with self.subTest(effort=effort), self.assertRaises(model.Malformed):
                model.from_json(model.StageRun, {**run, "effort": effort})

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

    def test_a_plan_whose_unit_depends_on_an_unknown_or_a_later_unit_is_refused(self):
        data = model.to_json(sample.to_approval(sample.issue_request()))
        data["plan_units"][1]["depends_on"] = ["u7"]
        with self.assertRaises(model.Malformed):
            model.from_json(model.Request, data)
        data["plan_units"][0]["depends_on"], data["plan_units"][1]["depends_on"] = ["u2"], []
        with self.assertRaises(model.Malformed):
            model.from_json(model.Request, data)  # u1 waits on u2, which comes after it


class ExamplesTest(unittest.TestCase):
    """Every example under tests/fixtures/factory/api/ reads as its type, strictly, and writes back the same."""

    SHAPES = {
        "requests.json": model.RequestList,
        "request-detail.json": model.RequestDetail,
        "request-text.json": model.RequestText,
        "settings.json": model.Settings,
        "settings.body.json": None,  # a partial Settings: checked in test_settings_and_their_body
        "status.json": model.FactoryStatus,
        "actions.json": model.ActionList,
        "create.body.json": None,  # the data of a `create` action: checked in test_status_actions_and_the_bodies_of_the_buttons
        "approve.body.json": None,  # {id, plan_hash}: checked with the other buttons' bodies
        "resume.body.json": None,
        "cancel.body.json": None,
        "qa-list.json": model.QaList,
        "qa-detail.json": model.QaDetail,
        "qa-text.json": model.QaText,
        "qa-create.body.json": None,  # {target}: checked with the other buttons' bodies
        "qa-cancel.body.json": None,
        "qa-resume.body.json": None,
        "action-accepted.json": model.ActionAccepted,
        "error.json": model.FactoryError,
    }

    def read(self, name: str):
        text = (EXAMPLES / name).read_text(encoding="utf-8")
        self.assertTrue(text.endswith("\n"), name)
        return json.loads(text)

    def test_every_example_file_is_listed_and_every_listed_file_exists(self):
        self.assertEqual(sorted(path.name for path in EXAMPLES.glob("*.json")), sorted(self.SHAPES))

    def test_every_typed_example_reads_as_its_type_strictly_and_writes_back_the_same(self):
        for name, kind in self.SHAPES.items():
            if kind is None:
                continue
            with self.subTest(file=name):
                data = self.read(name)
                value = model.from_json(kind, data)
                self.assertEqual(model.to_json(value), data)

    def test_the_request_list_rows_are_requests_with_their_cost_and_current_stage(self):
        answer = model.from_json(model.RequestList, self.read("requests.json"))
        self.assertRegex(answer.now, r"^\d{4}-\d{2}-\d{2}T\d{2}:\d{2}:\d{2}Z$")
        self.assertGreaterEqual(len(answer.requests), 2)
        for row in answer.requests:
            self.check_current(row.request, row.current)
        self.assertEqual(len({row.request.id for row in answer.requests}), len(answer.requests))  # as in a state file
        for row in answer.requests:  # a plan is made from a text that was taken, and approved with that text
            if row.request.plan_hash is not None:
                self.assertEqual(row.request.input.title, row.request.title)
                self.assertEqual((row.request.frozen or row.request.input).hash, row.request.input.hash)
        states = {row.request.state for row in answer.requests}
        self.assertEqual(states, {"received", "awaiting_approval", "building", "needs_attention", "done"})

    def check_current(self, request: model.Request, current: model.Current) -> None:
        self.assertEqual(current.stages, tuple(stage for stage, _unit in machine.stages_of(request)))
        unit = machine.unit_in_flight(request)
        self.assertEqual(current.unit_id, unit.spec.id if unit else None)
        self.assertEqual(current.unit_ids, tuple(one.spec.id for one in machine.units_in_flight(request)))
        self.assertEqual(current.label, model.Labels().of_state(request.state))

    def test_the_detail_is_one_request_with_its_cost_stages_and_outcomes(self):
        answer = model.from_json(model.RequestDetail, self.read("request-detail.json"))
        self.assertEqual(answer.request.state, "building")
        self.assertTrue(answer.request.runs)
        self.assertTrue(answer.request.approval)
        self.assertGreater(answer.request.state_since, answer.request.created_at)
        self.check_current(answer.request, answer.current)
        self.assertTrue(answer.outcomes)

    def test_the_qa_list_and_detail_are_runs_with_their_cost_stages_and_report(self):
        listed = model.from_json(model.QaList, self.read("qa-list.json"))
        self.assertRegex(listed.now, r"^\d{4}-\d{2}-\d{2}T\d{2}:\d{2}:\d{2}Z$")
        self.assertEqual({row.run.state for row in listed.runs}, {"reported", "checking", "needs_attention"})
        self.assertEqual({row.run.source.kind for row in listed.runs}, {"pull_request", "tag", "page"})
        for row in listed.runs:
            self.assertEqual(row.stages, tuple(stage for stage, _unit in machine.stages_of(row.run)))
            self.assertEqual(row.run.id, sample.qa_id(row.run.source.origin))
        self.assertEqual(listed.runs[0].run.state, "needs_attention")  # the ones that need a person first, then the newest first
        self.assertEqual([row.run.created_at for row in listed.runs[1:]], sorted((row.run.created_at for row in listed.runs[1:]), reverse=True))
        detail = model.from_json(model.QaDetail, self.read("qa-detail.json"))
        self.assertEqual((detail.run.state, detail.run.verdict, detail.has_report, detail.stages), ("reported", "READY", True, ()))
        self.assertEqual((detail.report, detail.report_error), (None, None))  # a pull request's report goes with its comment: nothing to say
        for report, error in (("sending", None), ("sent", None), ("failed", "comment_on_commit: HTTP 502")):
            model.from_json(model.QaDetail, {**self.read("qa-detail.json"), "report": report, "report_error": error})
        for change in ({"report": "lost"}, {"report": ""}, {"report_error": 5}):
            with self.subTest(change=change), self.assertRaises(model.Malformed):
                model.from_json(model.QaDetail, {**self.read("qa-detail.json"), **change})
        self.assertEqual([one.stage for one in detail.run.verdicts], list(model.QA_STAGES))
        self.assertEqual([one.status for one in detail.run.runs], ["finished"] * 5)
        # Where each of the five stages stands, for the marks on the list and the detail: the reported run has five finished stages
        # with their verdicts; the one at work three running and two to come; the stopped one three finished without a verdict yet.
        self.assertEqual([(one.stage, one.state, one.verdict, one.attempt, one.status) for one in detail.board], [(stage, "finished", "READY", 1, "finished") for stage in model.QA_STAGES])
        boards = {row.run.state: [(one.state, one.waiting) for one in row.board] for row in listed.runs}
        self.assertEqual(boards["checking"], [("running", None)] * 3 + [("not_yet", None)] * 2)
        self.assertEqual(boards["needs_attention"], [("finished", None)] * 3 + [("not_yet", None)] * 2)
        for row in listed.runs:
            self.assertEqual([one.stage for one in row.board], list(model.QA_STAGES))
            self.assertEqual(row.run.waits, ())
        for change in ({"board": []}, {"board": model.to_json(detail.board)[1:]}, {"board": [{**model.to_json(detail.board[0]), "waiting": "no_place"}]}):
            with self.subTest(change=change), self.assertRaises(model.Malformed):
                model.from_json(model.QaDetail, {**self.read("qa-detail.json"), **change})
        self.assertTrue(detail.folder_path.endswith(detail.run.folder))
        self.assertTrue(detail.outcomes)
        self.assertEqual({outcome.qa_run_id for outcome in detail.outcomes}, {detail.run.id})
        text = model.from_json(model.QaText, self.read("qa-text.json"))
        self.assertEqual((text.id, text.of, text.status, set(text.parts)), (detail.run.id, "report", "recorded", {"report"}))
        report = text.parts["report"]
        self.assertTrue(report.startswith(f"Written by the Agent Harness Kit software factory.\nRun: {detail.run.id}/report/1\n\nQA of {detail.run.head} on pull request #7.\nVerdict: READY\n\nREADY: all five roles found this commit fit to release. "))
        self.assertIn(" This is a report, not a review or an approval.\n\n| Stage | Verdict | Summary |\n|---|---|---|\n", report)
        for one in detail.run.verdicts:  # the table of the report is the record, as plain Markdown for the page; a stage by its plain name, then its id and role
            title = f"{model.QA_STAGE_NAMES[one.stage]} ({one.stage}, {model.STAGES[one.stage]['role']})"
            self.assertIn(f"| {title} | {one.verdict} | {seen(one.summary)[0]} |", report)
            self.assertIn(f"\n### {title}\n", report)
        self.assertEqual(report.count("\n### "), 5)
        for sign in ("&#", "<code>", "<details>"):
            self.assertNotIn(sign, report)  # GitHub's escaping is in report-github.md alone
        for status in ("unreadable", "none"):
            model.from_json(model.QaText, {**self.read("qa-text.json"), "status": status, "parts": {}})
            with self.subTest(status=status), self.assertRaises(model.Malformed):
                model.from_json(model.QaText, {**self.read("qa-text.json"), "status": status})
        for change in ({"status": "changed", "parts": {}}, {"of": "plan"}, {"id": "req-0123456789ab"}, {"parts": {}}, {"parts": {"report": 1}}):
            with self.subTest(change=change), self.assertRaises(model.Malformed):
                model.from_json(model.QaText, {**self.read("qa-text.json"), **change})

    def test_a_text_is_given_with_the_hash_its_approval_carries_and_only_when_it_is_the_recorded_one(self):
        data = self.read("request-text.json")
        approve = self.read("approve.body.json")
        self.assertEqual((data["id"], data["of"], data["hash"]), (approve["id"], "plan", approve["plan_hash"]))
        for status in ("changed", "unreadable", "none"):
            model.from_json(model.RequestText, {**data, "status": status, "hash": None, "parts": {}})
            with self.subTest(status=status), self.assertRaises(model.Malformed):
                model.from_json(model.RequestText, {**data, "status": status})
        for change in ({"hash": None}, {"parts": {}}, {"hash": None, "parts": {}}, {"hash": "c" * 63}, {"of": "frozen"}, {"status": "ok"}, {"id": "../secret"}, {"parts": {"plan.md": 1}}):
            with self.subTest(change=change), self.assertRaises(model.Malformed):
                model.from_json(model.RequestText, {**data, **change})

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
        # How the roles start and who started the process are names from short lists; a record from before either has none.
        for name, known in (("start_with", model.START_WAYS), ("launched_by", model.LAUNCHERS)):
            model.from_json(model.FactoryStatus, {**self.read("status.json"), name: None})
            for value in known:
                model.from_json(model.FactoryStatus, {**self.read("status.json"), name: value})
            with self.subTest(name), self.assertRaises(model.Malformed):
                model.from_json(model.FactoryStatus, {**self.read("status.json"), name: "cron"})
        actions = model.from_json(model.ActionList, self.read("actions.json"))
        self.assertTrue(actions.pending and actions.settled)
        create = self.read("create.body.json")
        self.assertEqual(set(create), {"title", "body", "repo"})
        model.Action("act-0000000000ff", "create", sample.T0, "owner-1", None, create)  # the backend wraps the body in an action
        approve = self.read("approve.body.json")
        self.assertEqual(set(approve), {"id", "plan_hash"})
        model.Action("act-0000000000ff", "approve", sample.T0, "owner-1", approve["id"], {"plan_hash": approve["plan_hash"]})
        for name in ("resume.body.json", "cancel.body.json"):
            self.assertEqual(set(self.read(name)), {"id"}, name)
            model.Action("act-0000000000ff", name.split(".")[0], sample.T0, "owner-1", self.read(name)["id"], {})
        target = self.read("qa-create.body.json")
        self.assertEqual(set(target), {"target"})
        model.QaBody(**target)
        model.Action("act-0000000000ff", "qa_create", sample.T0, "owner-1", None, target)
        for name in ("qa-cancel.body.json", "qa-resume.body.json"):
            self.assertEqual(set(self.read(name)), {"id"}, name)
            model.Action("act-0000000000ff", name.split(".")[0].replace("-", "_"), sample.T0, "owner-1", None, {}, qa_run_id=self.read(name)["id"])
        accepted = model.from_json(model.ActionAccepted, self.read("action-accepted.json"))
        self.assertEqual(accepted.action.kind, "approve")
        error = model.from_json(model.FactoryError, self.read("error.json"))
        self.assertEqual(error.error, "not_awaiting_approval")

    def test_an_approve_action_carries_the_hash_of_the_plan_the_page_showed(self):
        def action(kind, data):
            return model.Action("act-0000000000ff", kind, sample.T0, "owner-1", "req-0123456789ab", data)

        self.assertEqual(action("approve", {"plan_hash": sample.PLAN_HASH}).data["plan_hash"], sample.PLAN_HASH)
        for data in ({}, {"plan_hash": None}, {"plan_hash": ""}, {"plan_hash": "c" * 63}, {"plan_hash": "C" * 64}, {"plan_hash": "c" * 64 + "\n"}, {"plan_hash": 7}):
            with self.subTest(data=data), self.assertRaises(model.Malformed):
                action("approve", data)
        for kind in ("resume", "cancel"):
            self.assertEqual(action(kind, {}).data, {})  # these two carry nothing, as before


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
        self.assertEqual(consts["START_WAYS"], list(model.START_WAYS))
        self.assertEqual(consts["LAUNCHERS"], list(model.LAUNCHERS))
        self.assertEqual(consts["MERGE_METHODS"], list(model.MERGE_METHODS))
        self.assertEqual(consts["WARNINGS"], list(model.WARNINGS))
        self.assertEqual(consts["OUTCOME_CODES"], list(model.OUTCOME_CODES))
        self.assertEqual(consts["TEXTS"], list(model.TEXTS))
        self.assertEqual(consts["TEXT_STATUSES"], list(model.TEXT_STATUSES))
        self.assertEqual(consts["EFFORTS"], list(model.EFFORTS))
        self.assertEqual(consts["QA_STATES"], list(model.QA_STATES))
        self.assertEqual(consts["QA_SOURCE_KINDS"], list(model.QA_SOURCE_KINDS))
        self.assertEqual(consts["QA_VERDICTS"], list(model.QA_VERDICTS))
        self.assertEqual(consts["QA_TEXTS"], list(model.QA_TEXTS))
        self.assertEqual(consts["QA_REPORT_STATES"], list(model.QA_REPORT_STATES))
        self.assertEqual(consts["QA_WAIT_REASONS"], list(model.QA_WAIT_REASONS))
        self.assertEqual(consts["QA_STAGE_STATES"], list(model.QA_STAGE_STATES))

    def test_the_default_effort_of_every_role_is_the_same_in_the_typescript_file(self):
        text = TYPESCRIPT.read_text(encoding="utf-8")
        block = re.search(r"export const ROLE_EFFORTS: Record<Role, Effort> = \{(.*?)\n\}", text, re.S)
        self.assertIsNotNone(block)
        self.assertEqual(dict(re.findall(r"'([a-z-]+)': '([a-z]+)'", block.group(1))), model.ROLE_EFFORTS)

    def test_every_field_of_every_type_is_in_the_typescript_file(self):
        text = TYPESCRIPT.read_text(encoding="utf-8")
        for kind in (
            model.Settings, model.Labels, model.Source, model.FrozenInput, model.Approval, model.RunRef, model.StageRun, model.UnitSpec, model.PullRequest, model.Unit,
            model.Attention, model.Event, model.Request, model.Action, model.Outcome, model.FactoryStatus, model.Cost,
            model.Current, model.RequestRow, model.RequestList, model.RequestDetail, model.RequestText, model.ActionAccepted, model.ActionList, model.FactoryError,
            model.QaSource, model.QaVerdict, model.QaWait, model.QaRun, model.QaStage, model.QaRow, model.QaList, model.QaDetail, model.QaText,
        ):
            block = re.search(rf"export interface {kind.__name__} \{{(.*?)\n\}}", text, re.S)
            self.assertIsNotNone(block, kind.__name__)
            fields = set(re.findall(r"^\s+(\w+)\??:", block.group(1), re.M))
            self.assertEqual(fields, {one.name for one in dataclasses.fields(kind)}, kind.__name__)

    def test_the_bodies_of_the_buttons_have_their_fields_in_the_typescript_file(self):
        text = TYPESCRIPT.read_text(encoding="utf-8")
        for name, expected in (("ApproveBody", {"id", "plan_hash"}), ("RequestBody", {"id"}), ("QaBody", {"target"})):
            block = re.search(rf"export interface {name} \{{(.*?)\n\}}", text, re.S)
            self.assertIsNotNone(block, name)
            self.assertEqual(set(re.findall(r"^\s+(\w+)\??:", block.group(1), re.M)), expected, name)


class QaTargetTest(unittest.TestCase):
    """The page's `target` is checked before GitHub is asked anything with it (`docs/factory.md`, section 17.1)."""

    def test_a_target_is_letters_digits_and_four_signs_without_a_dot_dot_or_an_option(self):
        for good in ("#12", "12", "v1.2.3", "feature/x-y_z.1", "a" * 40, "a" * 200):
            self.assertEqual(model.check_qa_target(good), good)
        for bad in ("", "a b", "-x", "/x", "x/", "a..b", "..", "v1..v2", "x@{1}", "HEAD@", "a" * 201, 12, None):
            with self.subTest(bad=bad), self.assertRaises(model.Malformed):
                model.check_qa_target(bad)


class DesignDocumentTest(unittest.TestCase):
    """docs/factory.md names every state, stage, event kind, label and reason the code has, so the two cannot drift silently."""

    def test_every_name_in_the_code_is_in_the_document(self):
        text = DESIGN.read_text(encoding="utf-8")
        for group in (model.REQUEST_STATES, model.UNIT_STATES, tuple(model.STAGES), model.EVENT_KINDS, model.ATTENTION_REASONS, model.ROLES, model.WARNINGS, model.OUTCOME_CODES, model.QA_STATES, model.QA_SOURCE_KINDS, model.QA_WAIT_REASONS, model.QA_STAGE_STATES):
            for name in group:
                self.assertIn(f"`{name}`", text, name)
        labels = model.Labels()
        for label in (labels.trigger, labels.approve, labels.stop, labels.qa_trigger):
            self.assertIn(f"`{label}`", text, label)
        self.assertIn("593e65e42ef515b439b1bab525af6ae4f058f38e", text)  # the Manual's commit

    def test_the_document_has_every_roles_model_and_default_effort_in_one_table(self):
        text = DESIGN.read_text(encoding="utf-8")
        for role in model.ROLES:
            pinned = json.loads((ROOT / "kit" / "agents" / f"{role}.json").read_text(encoding="utf-8"))["model"]
            line = f"| `{role}` | `{pinned}` | `{model.ROLE_EFFORTS[role]}` |"
            self.assertIn(line, text, line)

    def test_every_transition_row_is_in_the_document(self):
        text = DESIGN.read_text(encoding="utf-8")
        for row in (*machine.REQUEST_TRANSITIONS, *machine.UNIT_TRANSITIONS, *machine.QA_TRANSITIONS):
            to = {machine.SAME: "（同じ）", machine.RESUME: "（戻る）"}.get(row.to, f"`{row.to}`")
            line = f"| `{row.state}` | `{row.event}` | {to} |"
            self.assertIn(line, text, line)

    def test_every_moment_a_person_is_asked_is_in_one_table_with_when_and_how_often(self):
        text = DESIGN.read_text(encoding="utf-8")
        section = re.search(r"^### 4\.1 .*?(?=^##+ )", text, re.MULTILINE | re.DOTALL).group()
        head, _ruler, *rows = [[cell.strip() for cell in line.strip("|").split("|")] for line in section.splitlines() if line.startswith("|")]
        self.assertEqual(head[:4], ["場面", "出す側", "条件", "回数"])
        self.assertEqual({row[0]: row[1] for row in rows}, {
            "計画の承認": "工場",
            "承認前の本文変更による作り直し": "工場",
            "早すぎる・権限の無い承認ラベルの付け直し": "工場",
            "計画ファイルの改変": "工場",
            "開始の許可": "Kiro Crew",
            "道具の許可": "Kiro Crew",
            "要注意からの再開": "工場",
        })
        for row in rows:
            with self.subTest(row[0]):
                self.assertEqual((len(row), all(row)), (len(head), True))  # no cell is empty
                self.assertRegex(row[3], "回|まで")

    def test_what_says_that_one_approval_is_enough_says_that_the_starts_are_another_matter(self):
        said = {DESIGN: ("人に求める承認は計画の 1 回だけ", "人の承認は 1 回（計画）", "計画の承認の 1 回だけ"), ROOT / "docs" / "spec.md": ("計画を 1 回承認するだけ",)}
        for path, phrases in said.items():
            lines = path.read_text(encoding="utf-8").splitlines()
            for phrase in phrases:
                with self.subTest(phrase):
                    (line,) = [line for line in lines if phrase in line]
                    self.assertRegex(line, "開始の許可.*別|別に.*開始の許可")
                    self.assertIn("§4.1", line)


if __name__ == "__main__":
    unittest.main()
