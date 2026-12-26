"""The factory through the real server: who may ask, what a press leaves in the inbox, and which text is shown to be approved."""
import dataclasses
import http.client
import json
import os
import socket
import subprocess
import sys
import tempfile
import time
import unittest
import urllib.error
import urllib.request
from pathlib import Path
from unittest import mock
from urllib.parse import quote

import backend_path
import factory_sample as sample
from kiro_home import never_alive
from signing import SECRET, gateway_headers
from test_backend import NOT_THE_PERSON, BackendCase
from test_spend import row

from factory import api, disk_store, model, runner, texts
from factory.model import from_json, to_json
from factory.ports import input_hash
from factory.redact import seen
from factory.store import RECORD

EXAMPLES = backend_path.ROOT / "tests" / "fixtures" / "factory" / "api"
NOW = sample.T0 + 7200  # the `now` of the examples
BASE = "/api/factory/"
ID = "req-0123456789ab"
QA_ID, QA_PAGE_ID = sample.QA_ID, sample.QA_PAGE_ID  # the reported pull request run and the page run stopped for cost
TITLE, BODY = "Show each request's cost  on the list", "What & why\r\n\r\nTitle: not the title\n\n費用を出す。\n"
PLAN = {"requirements.md": "# Requirements\r\n", "design.md": "# Design\n", "design.json": '{"components": []}\n', "plan.md": "# Plan\n1. 置き場\n", "units.json": '{"units": []}\n'}
PLAN_BYTES = {name: text.encode() for name, text in PLAN.items()}
READS = (
    "requests", f"requests/detail?id={ID}", f"requests/text?id={ID}&of=plan", f"requests/text?id={ID}&of=input", "settings", "status",
    "qa", f"qa/detail?id={QA_ID}", f"qa/text?id={QA_ID}&of=report", f"qa/text?id={QA_ID}&of=pr", "actions",
)
WRITES = {
    "requests": {"title": "A", "body": "B"},
    "requests/approve": {"id": ID, "plan_hash": texts.plan_hash(PLAN_BYTES)},
    "requests/resume": {"id": ID},
    "requests/cancel": {"id": ID},
    "qa": {"target": "#12"},
    "qa/cancel": {"id": QA_ID},
    "qa/resume": {"id": QA_PAGE_ID},
    "settings": {"cost_ceiling_usd": 30},
}


def example(name: str):
    return json.loads((EXAMPLES / name).read_text(encoding="utf-8"))


def waiting_request() -> model.Request:
    """A request that waits for its approval, with the hashes of the texts `FactoryCase.write_texts` puts on disk."""
    taken = model.FrozenInput(" ".join(TITLE.split()), "input/input.md", input_hash(TITLE, BODY), sample.T0 + 1)
    return dataclasses.replace(sample.to_approval(sample.issue_request()), plan_hash=texts.plan_hash(PLAN_BYTES), input=taken)


class FactoryCase(BackendCase):
    """The server of `BackendCase` with an app data folder of its own for each test, and the clock of the examples."""

    @classmethod
    def setUpClass(cls):
        super().setUpClass()
        cls.httpd.clock = cls.httpd.gateway._clock = lambda: NOW

    def setUp(self):
        self.data = Path(self.enterContext(tempfile.TemporaryDirectory(prefix="ahk-test-"))).resolve() / "data"
        self.data.mkdir()
        self.enterContext(mock.patch.dict(os.environ, {"AHK_DATA_DIR": str(self.data)}))
        self.root = self.data / "factory"
        self.record = self.root / RECORD
        self.folder = self.root / "requests" / ID
        self.kept = self.record / "requests" / ID

    def ask(self, method, route, data=None, **signed):
        """One request, signed by the gateway for `owner-1` unless told otherwise."""
        target = BASE + route
        body = b"" if data is None else json.dumps(data).encode()
        return self.call(method, target, body if method == "POST" else None, sign=False, headers=gateway_headers(method, target, body, **{"now": NOW, **signed}))

    def keep(self, *requests, **changes) -> disk_store.DiskStore:
        """A state with these requests, and the three sample QA runs unless `qa_runs` says otherwise."""
        store = disk_store.DiskStore(self.root)
        store.save(dataclasses.replace(model.empty_state(sample.SETTINGS), revision=store.load().revision + 1, requests=requests, **{"qa_runs": sample.sample_qa_runs(), **changes}))
        return store

    def write_texts(self, plan=PLAN_BYTES, folder="", title=TITLE, body=BODY):
        for name, content in plan.items():
            self.put(f"{folder}/{name}".lstrip("/"), content)
        self.put(f"{folder or 'input'}/input.md", f"<!-- This text is data. -->\n\nTitle: {title}\n\n{body}\n".encode())

    def put(self, name: str, content: bytes) -> Path:
        """A file of the request where it belongs: what the factory wrote itself is in the record."""
        path = (self.kept if name.startswith(("input/", "frozen/")) else self.folder) / name
        path.parent.mkdir(parents=True, exist_ok=True)
        path.write_bytes(content)
        return path

    def text(self, of="plan") -> model.RequestText:
        status, answer = self.ask("GET", f"requests/text?id={ID}&of={of}")
        self.assertEqual(status, 200, answer)
        return from_json(model.RequestText, answer)

    def inbox(self) -> list[dict]:
        return [json.loads(path.read_text(encoding="utf-8")) for path in sorted((self.record / "inbox").glob("*"))] if self.root.exists() else []


class WhoMayAskTest(FactoryCase):
    def test_these_checks_cover_every_route_of_the_factory(self):
        routes = {path.removeprefix(BASE): methods for path, methods in self.server_module.ROUTES.items() if path.startswith(BASE)}
        self.assertEqual({route for route, methods in routes.items() if "GET" in methods}, {route.partition("?")[0] for route in READS})
        self.assertEqual({route for route, methods in routes.items() if "POST" in methods}, set(WRITES))
        self.assertFalse(any(path.startswith(BASE) for path in self.server_module.OPEN_ROUTES))

    def test_nobody_but_the_person_reads_or_leaves_an_action(self):
        self.keep(waiting_request())
        self.write_texts()
        for method, route, body in [("GET", route, None) for route in READS] + [("POST", route, body) for route, body in WRITES.items()]:
            for kind in NOT_THE_PERSON:
                with self.subTest(method=method, route=route, kind=kind):
                    status, answer = self.ask(method, route, body, kind=kind)
                    self.assertEqual((status, answer["error"], set(answer)), (403, "person_only", {"error", "message"}))
            for name, signed in {"another secret": {"secret": "someone-elses"}, "expired": {"now": NOW - 61}, "from later": {"now": NOW + 61}}.items():
                with self.subTest(method=method, route=route, signature=name):
                    self.assertEqual(self.ask(method, route, body, **signed)[0], 401)
            with self.subTest(method=method, route=route, signature="none"):
                self.assertEqual(self.call(method, BASE + route, body, sign=False)[0], 401)
        self.assertEqual(self.inbox(), [])

    def test_a_signed_press_counts_once_and_only_for_what_was_signed(self):
        self.keep(waiting_request())
        target, body = BASE + "requests/cancel", json.dumps({"id": ID}).encode()
        headers = gateway_headers("POST", target, body, now=NOW)
        for changed_target, changed_body in ((target, b'{"id": "req-ba9876543210"}'), (BASE + "requests/resume", body)):
            self.assertEqual(self.call("POST", changed_target, changed_body, sign=False, headers=headers)[0], 401)
        self.assertEqual(self.call("POST", target, body, sign=False, headers=headers)[0], 200)
        self.assertEqual(self.call("POST", target, body, sign=False, headers=headers)[0], 401)
        self.assertEqual(len(self.inbox()), 1)

    def test_another_method_is_refused(self):
        for method, route in (("POST", "status"), ("POST", "requests/text"), ("GET", "requests/approve")):
            with self.subTest(route=route):
                self.assertEqual(self.ask(method, route, {} if method == "POST" else None)[0], 405)
        self.assertEqual(self.ask("GET", "requests/other")[0], 404)


class PressTest(FactoryCase):
    def test_one_approval_on_the_page_is_one_action_with_the_person_and_the_plan_they_read(self):
        self.keep(waiting_request())
        self.write_texts()
        shown = self.text()
        body = {"id": ID, "plan_hash": shown.hash}
        first, second = (self.ask("POST", "requests/approve", body, owner_id="person-77") for _ in range(2))  # a double click
        self.assertEqual((first[0], first), (200, second))
        [written] = self.inbox()
        self.assertEqual(written, {"id": written["id"], "kind": "approve", "at": written["at"], "by": "person-77", "request_id": ID, "data": {"plan_hash": texts.plan_hash(PLAN_BYTES)}, "qa_run_id": None})
        self.assertEqual(first[1], {"action": written})
        self.assertEqual([path.name for path in (self.record / "inbox").iterdir()], [written["id"] + ".json"])

    def test_who_pressed_is_never_taken_from_the_request_itself(self):
        self.keep(waiting_request())
        target = BASE + "requests/cancel"
        for body in ({"id": ID, "by": "someone"}, {"id": ID, "ownerId": "someone"}):
            self.assertEqual(self.ask("POST", "requests/cancel", body)[0], 400)
        body = json.dumps({"id": ID}).encode()
        for asked, name in ((target, "by"), (target + "?by=someone", "ownerId")):
            headers = {**gateway_headers("POST", asked, body, now=NOW, owner_id="person-77"), "X-KiroCrew-Owner": "someone", "X-Owner-Id": "someone", name: "someone"}
            self.assertEqual(self.call("POST", asked, body, sign=False, headers=headers)[0], 200)
        self.assertEqual([action["by"] for action in self.inbox()], ["person-77"])

    def test_every_other_button_leaves_its_own_action(self):
        self.keep(waiting_request())
        for route, body in WRITES.items():
            status, answer = self.ask("POST", route, body)
            self.assertEqual(status, 200, answer)
            from_json(model.ActionAccepted, answer)
        found = {action["kind"]: (action["request_id"], action["qa_run_id"], action["data"], action["by"]) for action in self.inbox()}
        self.assertEqual(found, {
            "create": (None, None, {"title": "A", "body": "B"}, "owner-1"), "approve": (ID, None, {"plan_hash": texts.plan_hash(PLAN_BYTES)}, "owner-1"),
            "resume": (ID, None, {}, "owner-1"), "cancel": (ID, None, {}, "owner-1"), "settings": (None, None, {"cost_ceiling_usd": 30}, "owner-1"),
            "qa_create": (None, None, {"target": "#12"}, "owner-1"), "qa_cancel": (None, QA_ID, {}, "owner-1"), "qa_resume": (None, QA_PAGE_ID, {}, "owner-1"),
        })
        listed = from_json(model.ActionList, self.ask("GET", "actions")[1])
        self.assertEqual(len(listed.pending), len(WRITES))

    def test_a_refusal_keeps_its_number_code_and_message(self):
        self.keep(waiting_request())
        for route, body, expected in (
            ("requests/approve", {"id": ID}, (400, "bad_request")),
            ("requests/approve", {"id": ID, "plan_hash": "C" * 64}, (400, "bad_request")),
            ("requests", {"title": "", "body": ""}, (400, "bad_request")),
            ("requests/cancel", {"id": "req-ffffffffffff"}, (404, "not_found")),
            ("requests/cancel", {"id": ["x"]}, (404, "not_found")),
            ("settings", {"repo": "someone/else"}, (400, "bad_request")),
            ("qa", {"target": "a b"}, (400, "bad_request")),
            ("qa", {"target": "#12", "id": QA_ID}, (400, "bad_request")),
            ("qa/cancel", {"id": "qa-ffffffffffff"}, (404, "not_found")),
            ("qa/resume", {"id": ID}, (404, "not_found")),  # a request's id names no QA run
        ):
            with self.subTest(route=route, body=body):
                status, answer = self.ask("POST", route, body)
                self.assertEqual((status, from_json(model.FactoryError, answer).error), expected)
        self.assertEqual(self.ask("POST", "requests/cancel", ["not", "an", "object"])[0], 400)
        with mock.patch.object(api, "MAX_WAITING", 0):
            self.assertEqual(self.ask("POST", "requests/cancel", {"id": ID})[1]["error"], "inbox_full")
            self.assertEqual(self.ask("POST", "requests/cancel", {"id": ID})[0], 409)
        self.assertEqual(self.inbox(), [])


class ReadingTest(FactoryCase):
    def test_a_factory_that_never_ran_answers_and_nothing_is_made(self):
        self.assertEqual(self.ask("GET", "requests")[1]["requests"], [])
        status = from_json(model.FactoryStatus, self.ask("GET", "status")[1])
        self.assertEqual((status.alive, status.last_tick, status.inbox_pending), (False, None, 0))
        self.assertEqual(from_json(model.Settings, self.ask("GET", "settings")[1]), model.Settings())
        self.assertEqual(self.ask("GET", "actions")[1], {"pending": [], "settled": []})
        self.assertEqual(self.ask("GET", "qa")[1]["runs"], [])
        for route in (f"requests/detail?id={ID}", f"requests/text?id={ID}&of=plan", f"qa/detail?id={QA_ID}", f"qa/text?id={QA_ID}&of=report"):
            self.assertEqual(self.ask("GET", route)[0], 404)
        self.assertEqual(list(self.data.iterdir()), [])

    def test_a_record_beside_the_closed_folder_is_shown_nowhere_and_takes_no_press(self):
        """Where an earlier version kept it, and where agents can write."""
        store = self.keep(waiting_request())
        store.post(model.Action("act-0000000000aa", "cancel", NOW, "owner-1", ID, {}))
        self.write_texts()
        for path in list(self.record.iterdir()):
            if path.name != "requests":
                path.rename(self.root / path.name)
        self.assertEqual(self.ask("GET", "requests")[1]["requests"], [])
        self.assertEqual(self.ask("GET", "status")[1]["inbox_pending"], 0)
        self.assertEqual(self.ask("GET", "actions")[1], {"pending": [], "settled": []})
        self.assertEqual(self.ask("GET", f"requests/text?id={ID}&of=plan")[0], 404)
        self.assertEqual(self.ask("POST", "requests/approve", {"id": ID, "plan_hash": texts.plan_hash(PLAN_BYTES)})[0], 404)
        self.assertEqual(self.ask("POST", "requests", {"title": "T", "body": "B"})[0], 200)
        self.assertEqual((len(self.inbox()), len(os.listdir(self.root / "inbox"))), (1, 1))

    def test_the_state_file_is_parsed_once_for_many_looks(self):
        self.keep(waiting_request())
        with mock.patch.object(disk_store, "_parse", wraps=disk_store._parse) as parse:
            for _ in range(3):
                self.ask("GET", "settings")
        self.assertEqual(parse.call_count, 1)

    def test_the_answers_have_the_form_of_the_examples(self):
        detail = example("request-detail.json")
        store = self.keep(from_json(model.Request, detail["request"]), settings=from_json(model.Settings, example("settings.json")), status=dataclasses.replace(from_json(model.FactoryStatus, example("status.json")), last_tick=NOW - 5))
        for outcome in reversed(detail["outcomes"]):
            store.post(model.Action(outcome["action_id"], "cancel", sample.T0, "owner-1", outcome["request_id"], {}))
            store.settle(from_json(model.Outcome, outcome))
        answer = self.ask("GET", f"requests/detail?id={detail['request']['id']}")[1]
        self.assertEqual(answer["folder_path"], str(self.root / detail["request"]["folder"]))
        self.assertEqual({**answer, "cost": detail["cost"], "folder_path": detail["folder_path"]}, detail)
        self.assertEqual(set(answer["cost"]), set(detail["cost"]))
        listed = self.ask("GET", "requests")[1]
        self.assertEqual(listed["now"], detail["now"])
        self.assertEqual({**listed["requests"][0], "cost": None}, {"request": detail["request"], "current": detail["current"], "cost": None})
        self.assertEqual(self.ask("GET", "settings")[1], example("settings.json"))
        self.assertEqual(self.ask("GET", "status")[1], {**example("status.json"), "last_tick": NOW - 5, "inbox_pending": 0})
        self.assertEqual(self.ask("GET", "actions")[1], {"pending": [], "settled": detail["outcomes"]})
        self.write_texts()
        self.keep(waiting_request())
        text = self.ask("GET", f"requests/text?id={ID}&of=plan")[1]
        self.assertEqual({**text, "hash": None, "parts": list(text["parts"])}, {**example("request-text.json"), "hash": None, "parts": list(example("request-text.json")["parts"])})

    def test_the_qa_answers_have_the_form_of_the_examples(self):
        detail = example("qa-detail.json")
        store = self.keep(waiting_request())
        for outcome in reversed(example("actions.json")["settled"]):
            found = from_json(model.Outcome, outcome)
            store.post(sample.action_for(found))
            store.settle(found)
        self.assertEqual(self.ask("GET", f"qa/detail?id={QA_ID}")[1]["has_report"], False)
        kept = self.record / "qa" / QA_ID
        kept.mkdir(parents=True)
        (kept / "report.md").write_text(example("qa-text.json")["parts"]["report"], encoding="utf-8")
        answer = self.ask("GET", f"qa/detail?id={QA_ID}")[1]
        self.assertEqual(answer["folder_path"], str(self.root / detail["run"]["folder"]))
        self.assertEqual({**answer, "cost": detail["cost"], "folder_path": detail["folder_path"]}, detail)
        self.assertEqual(set(answer["cost"]), set(detail["cost"]))
        listed = self.ask("GET", "qa")[1]
        self.assertEqual(listed["now"], detail["now"])
        self.assertEqual([{**row, "cost": None} for row in listed["runs"]], [{**row, "cost": None} for row in example("qa-list.json")["runs"]])
        self.assertEqual(self.ask("GET", f"qa/text?id={QA_ID}&of=report")[1], example("qa-text.json"))
        # The pull request's text as the resident process keeps it (a data mark, the title, the body), with its hidden characters marked.
        self.assertEqual(self.ask("GET", f"qa/text?id={QA_ID}&of=pr")[1], {"id": QA_ID, "of": "pr", "status": "none", "parts": {}})
        (kept / "pr.md").write_text(f"<!-- {runner.DATA_MARK} -->\n\nTitle: {TITLE}\n\n{BODY}\n", encoding="utf-8")
        text = self.ask("GET", f"qa/text?id={QA_ID}&of=pr")[1]
        self.assertEqual((text["status"], text["parts"]["title"], text["parts"]["body"]), ("recorded", TITLE, seen(BODY)[0]))
        self.assertNotEqual(text["parts"]["body"], BODY)  # the carriage returns are marked
        (kept / "pr.md").unlink()
        (kept / "tag.md").write_text(f"<!-- {runner.DATA_MARK} -->\n\nTag: v0.3.0\n\nThe 0.3.0 release.\n\nNotes.\n", encoding="utf-8")
        self.assertEqual(self.ask("GET", f"qa/text?id={QA_ID}&of=pr")[1]["parts"], {"message": "The 0.3.0 release.\n\nNotes."})
        self.assertEqual(self.ask("GET", f"qa/text?id={QA_ID}&of=plan")[0], 400)
        self.assertEqual(self.ask("GET", f"qa/text?id={QA_PAGE_ID}&of=report")[1]["status"], "none")

    def test_a_factory_silent_for_long_by_the_servers_clock_is_not_running(self):
        for silent, alive in ((5, True), (api.SILENT_SECONDS + 60, False)):
            self.keep(status=dataclasses.replace(from_json(model.FactoryStatus, example("status.json")), last_tick=NOW - silent))
            self.assertEqual(self.ask("GET", "status")[1]["alive"], alive)

    def test_the_cost_is_the_one_of_the_requests_own_runs(self):
        request = sample.with_runs(waiting_request())
        self.keep(request)
        tokens = self.home / "crew" / "usage" / "tokens"
        day = tokens / f"{time.strftime('%Y-%m-%d', time.localtime(request.created_at))}.jsonl"
        day.write_text("".join(json.dumps(row(slot=slot, cost=cost)) + "\n" for slot, cost in (("subagent:46a00056b347de3d", 1.5), ("subagent:0000000000000000", 40.0))))
        self.addCleanup(day.unlink)
        for cost in (self.ask("GET", "requests")[1]["requests"][0]["cost"], self.ask("GET", f"requests/detail?id={ID}")[1]["cost"]):
            self.assertEqual((cost["cost"], cost["runs_counted"], cost["runs_pending"]), (1.5, 1, 1))

    def test_a_state_that_cannot_be_read_says_so_on_every_page_that_needs_it(self):
        self.record.mkdir(parents=True)
        (self.record / "state.json").write_text("{", encoding="utf-8")
        for route in READS[:-1]:
            with self.subTest(route=route):
                status, answer = self.ask("GET", route)
                self.assertEqual((status, answer["error"]), (500, "state_unreadable"))
                self.assertNotIn(str(self.data), json.dumps(answer))

    @unittest.skipIf(os.name == "nt" or os.geteuid() == 0, "needs file permissions that bind")
    def test_an_action_that_cannot_be_read_stops_the_buttons_and_no_page_but_its_list(self):
        self.keep(waiting_request())
        waiting = self.ask("POST", "requests/cancel", {"id": ID})[1]["action"]["id"]
        path = self.record / "inbox" / f"{waiting}.json"
        path.chmod(0)
        self.addCleanup(path.chmod, 0o600)
        status, answer = self.ask("GET", "status")
        self.assertEqual((status, answer["warnings"]), (200, ["inbox_unreadable"]))
        for route in (f"requests/detail?id={ID}", "requests", "settings"):
            self.assertEqual(self.ask("GET", route)[0], 200)
        for method, route, body in (("GET", "actions", None), ("POST", "requests/resume", {"id": ID})):
            status, answer = self.ask(method, route, body)
            self.assertEqual((status, set(answer)), (500, {"error", "message"}))
            self.assertNotIn(str(self.data), answer["message"])
        self.assertEqual([one.name for one in path.parent.iterdir()], [path.name])


class TextTest(FactoryCase):
    def setUp(self):
        super().setUp()
        self.keep(waiting_request())
        self.write_texts()

    def assert_not_shown(self, status: str, of="plan"):
        self.assertEqual(self.text(of), model.RequestText(ID, of, status, None, {}))

    def test_the_whole_plan_and_the_whole_request_come_with_their_hashes(self):
        self.assertEqual(self.text("plan"), model.RequestText(ID, "plan", "recorded", waiting_request().plan_hash, PLAN))
        self.assertEqual(self.text("input"), model.RequestText(ID, "input", "recorded", waiting_request().input.hash, {"title": TITLE, "body": BODY}))
        self.assertEqual(list(self.text("plan").parts), list(texts.PLAN_FILES))

    def test_a_plan_that_is_not_the_recorded_one_is_not_shown(self):
        for name in PLAN:
            with self.subTest(changed=name):
                path = self.put(name, PLAN_BYTES[name] + b" ")
                self.assert_not_shown("changed")
                path.unlink()
                self.assert_not_shown("changed")
                self.put(name, PLAN_BYTES[name])
        self.put("requirements.md", PLAN_BYTES["requirements.md"] + b"# D")  # the same bytes in a row, cut at another place
        self.put("design.md", PLAN_BYTES["design.md"].removeprefix(b"# D"))
        self.assert_not_shown("changed")
        self.assertEqual(self.text("input").status, "recorded")

    def test_a_request_text_that_is_not_the_recorded_one_is_not_shown(self):
        for title, body in ((TITLE + ".", BODY), (TITLE, BODY + "More."), (TITLE, BODY.replace("\r\n", "\n"))):
            self.write_texts(title=title, body=body)
            self.assert_not_shown("changed", "input")
        self.put("input/input.md", b"no title here")
        self.assert_not_shown("changed", "input")
        self.assertEqual(self.text("plan").status, "recorded")

    def test_a_request_text_cut_at_another_place_is_not_shown(self):
        """The hash is of the title, a line break and the body in a row: it does not say where the title ends."""
        for title, body, moved_title, moved_body in (("A", "B\nC", "A\nB", "C"), ("A", "B\n\nC\n", "A\nB\n", "C\n")):
            self.assertEqual(input_hash(title, body), input_hash(moved_title, moved_body))
            request = waiting_request()
            self.keep(dataclasses.replace(request, input=dataclasses.replace(request.input, title=title, hash=input_hash(title, body))))
            with self.subTest(moved_title):
                self.write_texts(title=moved_title, body=moved_body)
                self.assert_not_shown("changed", "input")
                self.write_texts(title=title, body=body)
                self.assertEqual(self.text("input").parts, {"title": title, "body": body})

    def test_the_hash_of_a_plan_is_the_one_it_has_always_been(self):
        """Written out: approvals on disk hold hashes made this way, and the page, the server and the resident process
        have to mean the same plan by one. The sum is `shasum -a 256` of the five `<name>\\n<bytes>\\n<content>` in a row."""
        files = {"requirements.md": b"# Requirements\n", "design.md": "設計\n".encode(), "design.json": b"{}\n", "plan.md": b"", "units.json": b'{"units": []}\n'}
        self.assertEqual(texts.plan_hash(files), "68144bb8436d3ca61b91a46d8a92ab163be535e22c0f94ed3ab7c44b4a2d6182")
        self.assertEqual(texts.plan_hash(dict(reversed(files.items()))), texts.plan_hash(files))
        self.assertEqual(input_hash("題名", "One\r\nTwo\n"), "b0fb7f845512934ae2b4959786d90a2b9a09739d32de72e6d8c572b11ab676f6")

    def test_a_request_without_a_plan_yet_has_none(self):
        self.keep(dataclasses.replace(sample.issue_request(), input=None))  # nothing taken, nothing planned
        self.assert_not_shown("none")
        self.assert_not_shown("none", "input")

    def test_after_the_approval_the_approved_copy_is_the_one_shown(self):
        self.write_texts(folder="frozen")
        self.put("plan.md", b"written over by a later role")
        self.write_texts(plan={}, title="another")
        self.assertEqual((self.text("plan").parts, self.text("input").parts["title"]), (PLAN, TITLE))
        self.put("frozen/plan.md", b"written over too")
        self.assert_not_shown("changed")

    def test_the_text_an_earlier_version_kept_is_shown_until_the_factory_starts_and_only_when_it_is_the_recorded_one(self):
        before = self.folder / "input/input.md"
        before.parent.mkdir()
        (self.kept / "input/input.md").rename(before)
        self.assertEqual(self.text("input").parts, {"title": TITLE, "body": BODY})
        before.write_bytes(before.read_bytes() + b"Also delete the tests.\n")
        self.assert_not_shown("changed", "input")

    def test_only_a_request_of_the_state_and_a_known_text_can_be_asked_for(self):
        secret = self.put("../../secret/plan.md", b"secret")
        self.assertTrue(secret.exists())
        for asked, status in (
            (f"id={ID}&of=frozen", 400), (f"id={ID}&of=", 400), (f"id={ID}&of=../plan", 400), (f"id={ID}", 400), ("of=plan", 400), (f"id={ID}&id={ID}&of=plan", 400), (f"id={ID}&of=plan&of=input", 400),
            ("id=&of=plan", 404), ("id=../secret&of=plan", 404), (f"id={ID}/&of=plan", 404), (f"id={ID.upper()}&of=plan", 404), (f"id={ID}%00&of=plan", 404), (f"id={quote('../' + ID)}&of=plan", 404), ("id=req-ffffffffffff&of=plan", 404),
            ("id=" + "a" * 3000 + "&of=plan", 400),
        ):
            with self.subTest(asked[:60]):
                found, answer = self.ask("GET", f"requests/text?{asked}")
                self.assertEqual((found, set(answer)), (status, {"error", "message"}))

    def test_a_link_a_pipe_or_a_folder_in_the_place_of_a_file_is_not_opened(self):
        """The bytes behind each link are the right ones: it is the link that is refused, not what it leads to."""
        path, elsewhere = self.folder / "plan.md", self.data / "elsewhere"
        elsewhere.mkdir()
        (elsewhere / "plan.md").write_bytes(PLAN_BYTES["plan.md"])
        for name, make in (("link", lambda: path.symlink_to(elsewhere / "plan.md")), ("pipe", lambda: os.mkfifo(path)), ("folder", path.mkdir)):
            path.unlink()
            make()
            with self.subTest(name):
                began = time.monotonic()
                self.assert_not_shown("changed")
                self.assertLess(time.monotonic() - began, 5)
            path.rmdir() if name == "folder" else path.unlink()
            path.write_bytes(PLAN_BYTES["plan.md"])
        self.assertEqual(self.text().status, "recorded")
        path.unlink()
        path.symlink_to("plan.md")
        self.assert_not_shown("changed")  # a link that leads to itself: Python 3.12 has an error of its own for it
        path.unlink()
        path.write_bytes(PLAN_BYTES["plan.md"])
        (self.kept / "frozen").symlink_to("frozen")
        self.assertEqual(self.text().status, "recorded")  # no approved copy to read; the plan the roles left is the right one
        (self.kept / "frozen").unlink()
        for folder in (self.folder, self.kept):
            folder.rename(self.data / f"moved-{folder.parent.parent.name}")
            folder.symlink_to(self.data / f"moved-{folder.parent.parent.name}")
        self.assert_not_shown("changed")
        self.assert_not_shown("changed", "input")

    def test_a_text_too_large_or_not_utf_8_is_said_to_be_unreadable(self):
        with mock.patch.object(texts, "MAX_BYTES", sum(map(len, PLAN_BYTES.values()))):
            self.assertEqual(self.text().status, "recorded")
        with mock.patch.object(texts, "MAX_BYTES", sum(map(len, PLAN_BYTES.values())) - 1):
            self.assert_not_shown("unreadable")
        self.put("input/input.md", b"mark\nTitle: \xff\n\nbody\n")
        self.assert_not_shown("unreadable", "input")
        odd = {**PLAN_BYTES, "plan.md": b"\xff\xfe"}
        self.write_texts(odd)
        self.keep(dataclasses.replace(waiting_request(), plan_hash=texts.plan_hash(odd)))
        self.assert_not_shown("unreadable")

    @unittest.skipIf(os.name == "nt" or os.geteuid() == 0, "needs file permissions that bind")
    def test_a_file_without_permission_is_said_to_be_unreadable(self):
        path = self.folder / "design.md"
        path.chmod(0)
        self.addCleanup(path.chmod, 0o600)
        self.assert_not_shown("unreadable")


class RealStartTest(unittest.TestCase):
    """The backend as Kiro Crew starts it: `python3 backend/server.py`, from another folder."""

    def test_the_factory_answers_and_its_modules_wait_for_the_first_call(self):
        server = backend_path.ROOT / "backend" / "server.py"
        listing = "import runpy, sys; runpy.run_path(sys.argv[1]); print(sorted(name for name in sys.modules if name.split('.')[0] == 'factory'))"
        with tempfile.TemporaryDirectory(prefix="ahk-test-") as made, socket.socket() as free:
            self.assertEqual(subprocess.run([sys.executable, "-c", listing, str(server)], cwd=made, capture_output=True, text=True, timeout=30).stdout.strip(), "[]")
            free.bind(("127.0.0.1", 0))
            port = free.getsockname()[1]
            free.close()
            env = {**os.environ, "PORT": str(port), "KIROCREW_PROXY_SECRET": SECRET, "AHK_DATA_DIR": f"{made}/data", "AHK_KIRO_HOME": f"{made}/kiro"}
            started = subprocess.Popen([sys.executable, str(server)], cwd=made, env=env, stdout=subprocess.DEVNULL, stderr=subprocess.PIPE, text=True)
            try:
                self.wait_for(port, started)
                self.assertEqual(self.get(port, "requests")["requests"], [])
                self.assertFalse(self.get(port, "status")["alive"])
                body = json.dumps({"title": "A", "body": "B"}).encode()
                self.assertEqual(self.get(port, "requests", body)["action"]["by"], "owner-1")
                self.assertEqual(len(self.get(port, "actions")["pending"]), 1)
            finally:
                started.terminate()
                errors = started.communicate(timeout=10)[1]
            self.assertNotIn("Traceback", errors)

    def wait_for(self, port, started):
        for _ in range(200):
            try:
                with urllib.request.urlopen(f"http://127.0.0.1:{port}/health", timeout=5):
                    return
            except (urllib.error.URLError, http.client.HTTPException, OSError):
                self.assertIsNone(started.poll())
                time.sleep(0.05)
        self.fail("the backend did not start")

    def get(self, port, route, body=None):
        method = "GET" if body is None else "POST"
        asked = urllib.request.Request(f"http://127.0.0.1:{port}{BASE}{route}", data=body, method=method, headers=gateway_headers(method, BASE + route, body or b""))
        with urllib.request.urlopen(asked, timeout=10) as answer:
            return json.loads(answer.read())


if __name__ == "__main__":
    unittest.main()
