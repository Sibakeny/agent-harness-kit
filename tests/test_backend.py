"""Backend checks: start the real server on a free loopback port and call it (NFR1, FR5.1)."""
import base64
import contextlib
import http.client
import importlib.util
import io
import json
import os
import socket
import threading
import time
import unittest
import urllib.error
import urllib.request
from pathlib import Path
from unittest import mock
from urllib.parse import quote

import backend_path  # noqa: F401
from kiro_home import NOW, PROJECT_A, fixture_home, never_alive
from signing import SECRET, encode_claim, gateway_headers

ROOT = backend_path.ROOT
MANIFEST = json.loads((ROOT / "app.json").read_text(encoding="utf-8"))


def _load_server():
    spec = importlib.util.spec_from_file_location("agent_harness_kit_server", ROOT / MANIFEST["backend"]["entryPoint"])
    module = importlib.util.module_from_spec(spec)
    spec.loader.exec_module(module)
    return module


class BackendCase(unittest.TestCase):
    """One server for the class, on a fixture home of its own. Its clock stands at NOW."""

    @classmethod
    def setUpClass(cls):
        cls.server_module = _load_server()
        cls.home = cls.enterClassContext(fixture_home(NOW))
        cls.httpd = cls.server_module.Server(("127.0.0.1", 0), secret=SECRET, clock=lambda: NOW, alive=never_alive)
        cls.port = cls.httpd.server_address[1]
        cls.thread = threading.Thread(target=cls.httpd.serve_forever, daemon=True)
        cls.thread.start()

    @classmethod
    def tearDownClass(cls):
        cls.httpd.shutdown()
        cls.httpd.server_close()
        cls.thread.join(timeout=5)

    def call(self, method, target, data=None, *, kind="owner-session", sign=True, headers=None):
        """Send one request the way the gateway forwards it; return (status, JSON)."""
        body = b"" if data is None else (data if isinstance(data, bytes) else json.dumps(data).encode("utf-8"))
        sent = dict(gateway_headers(method, target, body, kind=kind, now=NOW) if sign else {})
        sent.update(headers or {})
        request = urllib.request.Request(f"http://127.0.0.1:{self.port}{target}", data=body if method == "POST" else None, method=method, headers=sent)
        try:
            with urllib.request.urlopen(request, timeout=10) as response:
                return response.status, json.loads(response.read())
        except urllib.error.HTTPError as error:
            with error:
                return error.code, json.loads(error.read())


class BasicsTest(BackendCase):
    def test_listens_on_loopback_only(self):
        self.assertEqual(self.httpd.server_address[0], "127.0.0.1")

    def test_connections_that_come_at_once_all_wait_for_their_turn(self):
        """A page asks for several things at once. This server never accepts, so what connects is what the system lets wait."""
        with self.server_module.Server(("127.0.0.1", 0), secret=SECRET) as busy, contextlib.ExitStack() as opened:
            for _ in range(50):
                opened.enter_context(socket.create_connection(busy.server_address, timeout=2))

    def test_health_answers_without_a_signature(self):
        status, body = self.call("GET", MANIFEST["backend"]["healthCheck"], sign=False)
        self.assertEqual(status, 200)
        self.assertEqual(body["status"], "ok")

    def test_a_signed_get_is_answered(self):
        status, body = self.call("GET", "/api/status")
        self.assertEqual((status, body), (200, {"app": "agent-harness-kit", "version": MANIFEST["version"]}))

    def test_an_unsigned_api_request_is_refused(self):
        status, body = self.call("GET", "/api/status", sign=False)
        self.assertEqual((status, body["error"]), (401, "not_from_gateway"))

    def test_an_unknown_path_is_not_found_as_json(self):
        status, body = self.call("GET", "/api/nothing")
        self.assertEqual((status, body["error"]), (404, "not_found"))
        status, body = self.call("GET", "/elsewhere", sign=False)
        self.assertEqual(status, 404)

    def test_the_wrong_method_is_refused(self):
        status, body = self.call("POST", "/api/agents", {})
        self.assertEqual((status, body["error"]), (405, "method_not_allowed"))

    def test_a_body_that_is_too_large_is_refused(self):
        status, body = self.call("POST", "/api/tags", b"x" * (64 * 1024 + 1))
        self.assertEqual((status, body["error"]), (413, "too_large"))

    def test_a_body_that_is_not_json_is_refused(self):
        status, body = self.call("POST", "/api/settings", b"not json")
        self.assertEqual((status, body["error"]), (400, "bad_request"))


class ReadingTest(BackendCase):
    def test_the_agents_list_comes_with_activity(self):
        status, body = self.call("GET", "/api/agents")
        self.assertEqual(status, 200)
        names = {row["name"]: row for row in body["agents"]}
        self.assertTrue(names["my-helper"]["dormant"])
        self.assertTrue(names["kirocrew"]["running"])
        self.assertFalse(names["ghost-agent"]["defined"])
        self.assertEqual(body["dormant_days"], 30)

    def test_the_agents_list_can_be_narrowed_to_a_project(self):
        status, body = self.call("GET", f"/api/agents?project={quote(PROJECT_A)}")
        self.assertEqual(status, 200)
        self.assertNotIn("my-helper", [row["name"] for row in body["agents"]])
        self.assertEqual([s["key"] for s in body["sessions"]], ["dashboard_chat-1-100"])

    def test_a_project_with_dot_dot_is_refused(self):
        status, body = self.call("GET", f"/api/agents?project={quote('/tmp/../etc')}")
        self.assertEqual((status, body["error"]), (400, "bad_request"))
        status, body = self.call("GET", f"/api/agents?project={quote(str(Path.home()))}")
        self.assertEqual(status, 400)

    def test_a_detail_has_the_prompt_and_a_version(self):
        path = str(self.home / "agents" / "my-helper.json")
        status, body = self.call("GET", f"/api/agents/detail?path={quote(path)}")
        self.assertEqual(status, 200)
        self.assertEqual(body["prompt"], "You help with small chores around the house of code.")
        self.assertEqual(len(body["version"]), 64)
        self.assertEqual(body["mcp_servers"], ["github"])

    def test_a_detail_outside_the_agents_folder_is_refused(self):
        status, body = self.call("GET", f"/api/agents/detail?path={quote(str(self.home / 'crew' / 'subagents' / 'aaaa' / 'state.json'))}")
        self.assertEqual((status, body["error"]), (400, "bad_request"))

    def test_the_activity_picture(self):
        status, body = self.call("GET", f"/api/activity?project={quote(PROJECT_A)}&since={NOW - 600}")
        self.assertEqual(status, 200)
        self.assertEqual(len(body["nodes"]), 3)
        self.assertEqual(len(body["edges"]), 2)
        self.assertEqual([edge["to"] for edge in body["recent"]], ["aaaa"])
        status, body = self.call("GET", "/api/activity?since=yesterday")
        self.assertEqual(status, 400)

    def test_the_picture_shows_recent_by_default_and_all_when_asked(self):
        status, body = self.call("GET", "/api/activity")
        self.assertEqual(status, 200)
        self.assertEqual((body["show"], body["total"], body["hidden"], body["limit"], body["window_seconds"]), ("recent", 4, 1, 40, 3600))
        self.assertEqual(body["counts"], {"running": 2, "idle": 1, "done": 1})
        status, body = self.call("GET", "/api/activity?show=recent")
        self.assertEqual((status, len(body["nodes"])), (200, 3))
        status, body = self.call("GET", "/api/activity?show=all")
        self.assertEqual((status, body["show"], len(body["nodes"]), body["hidden"]), (200, "all", 4, 0))

    def test_a_show_that_is_not_recent_or_all_is_refused(self):
        for bad in ("show=bad", "show=", "show=ALL", "show=all&show=recent", "show=" + "a" * 3000):
            with self.subTest(bad=bad):
                status, body = self.call("GET", f"/api/activity?{bad}")
                self.assertEqual((status, body["error"]), (400, "bad_request"))

    def test_spend_answers_for_a_period_and_a_project_and_refuses_another_period(self):
        status, body = self.call("GET", f"/api/spend?days=7&project={quote(PROJECT_A)}")
        self.assertEqual((status, body["days"], body["project"], body["recorded"]), (200, 7, PROJECT_A, False))
        self.assertEqual(self.call("GET", "/api/spend")[1]["days"], 30)
        for bad in ("days=8", "days=", "days=07", "days=7&days=30", "days=-7", "days=7&project=relative"):
            with self.subTest(query=bad):
                status, body = self.call("GET", f"/api/spend?{bad}")
                self.assertEqual((status, body["error"]), (400, "bad_request"))

    def test_the_kit_status_and_plan(self):
        status, body = self.call("GET", "/api/kit")
        self.assertEqual(status, 200)
        states = {row["name"]: row["state"] for row in body["agents"]}
        self.assertEqual((states["ahk-developer"], states["ahk-quality"], states["ahk-product"]), ("installed", "changed", "missing"))
        status, body = self.call("GET", "/api/kit/plan?names=ahk-product,ahk-quality")
        self.assertEqual(status, 200)
        self.assertEqual([f["name"] for f in body["files"]], ["ahk-product", "ahk-quality"])
        status, body = self.call("GET", "/api/kit/plan?names=ahk-nobody")
        self.assertEqual(status, 400)


READS = (
    "/api/agents",
    "/api/agents/detail?path=my-helper.json",
    "/api/activity",
    "/api/spend",
    "/api/tags",
    "/api/kit",
    "/api/kit/plan?names=ahk-product",
    "/api/settings",
)
NOT_THE_PERSON = ("agent-tool", "app-token", "none", None)  # None: the request carries no claim of who calls


class CallerTest(BackendCase):
    """Reading is for the person at the dashboard as much as writing is (NFR1)."""

    def test_only_the_person_can_read(self):
        for target in READS:
            for kind in NOT_THE_PERSON:
                with self.subTest(target=target, kind=kind):
                    status, body = self.call("GET", target, kind=kind)
                    self.assertEqual((status, body["error"]), (403, "person_only"))
                    self.assertEqual(set(body), {"error", "message"})  # nothing of the agents or the records
            with self.subTest(target=target, kind="owner-session"):
                status, body = self.call("GET", target)
                self.assertEqual(status, 200, body)

    def test_status_alone_answers_every_caller_kiro_crew_let_in(self):
        for kind in NOT_THE_PERSON:
            with self.subTest(kind=kind):
                status, body = self.call("GET", "/api/status", kind=kind)
                self.assertEqual((status, set(body)), (200, {"app", "version"}))
        self.assertEqual(self.server_module.OPEN_ROUTES, {"/api/status"})

    def test_these_checks_cover_every_route_that_reads(self):
        routes = self.server_module.ROUTES
        reads = {path for path, methods in routes.items() if "GET" in (methods if isinstance(methods, tuple) else (methods,))}
        reads = {path for path in reads if not path.startswith("/api/factory/")}  # tests/test_factory_server.py asks those
        self.assertEqual(reads, {target.split("?")[0] for target in READS} | self.server_module.OPEN_ROUTES)

    def test_callers_that_are_not_the_person_cannot_use_up_the_persons_ids(self):
        """A request uses up its ids for two minutes, and a full record refuses new ones. The person's are counted apart."""
        gateway = self.server_module.proxy_auth.Gateway(SECRET, clock=lambda: NOW, max_ids=4)
        target = "/api/status"

        def ask(kind):
            headers = gateway_headers("GET", target, kind=kind, now=NOW)
            return gateway.forwarded("GET", target, b"", headers), gateway.caller("GET", target, b"", headers)

        self.assertEqual([ask("app-token") for _ in range(2)], [(True, "app-token")] * 2)  # two ids each: the record is full
        for kind in ("app-token", "agent-tool", "none", None):
            with self.subTest(kind=kind):
                self.assertEqual(ask(kind), (False, None))
        self.assertEqual([ask("owner-session") for _ in range(2)], [(True, "owner-session")] * 2)
        self.assertEqual(ask("owner-session"), (False, None))  # the person's own record fills the same way

    def test_a_request_of_the_persons_is_not_the_persons_a_second_time(self):
        gateway = self.server_module.proxy_auth.Gateway(SECRET, clock=lambda: NOW)
        target = "/api/agents"
        headers = gateway_headers("GET", target, kind="owner-session", now=NOW)
        self.assertTrue(gateway.forwarded("GET", target, b"", headers))
        self.assertEqual(gateway.caller("GET", target, b"", headers), "owner-session")
        self.assertFalse(gateway.forwarded("GET", target, b"", headers))
        self.assertIsNone(gateway.caller("GET", target, b"", headers))
        without_claim = {name: value for name, value in headers.items() if name != "X-KiroCrew-Principal"}
        # Sent again with the claim cut off: the id is used up whoever sends it, and the sender is nobody.
        self.assertFalse(gateway.forwarded("GET", target, b"", without_claim))
        self.assertIsNone(gateway.caller("GET", target, b"", without_claim))

    def test_the_kind_and_the_persons_id_come_from_one_signed_claim(self):
        gateway = self.server_module.proxy_auth.Gateway(SECRET, clock=lambda: NOW)
        target = "/api/agents"

        def ask(body=b"", sent_body=None, sent_target=target, **signed):
            headers = gateway_headers("POST", target, body, **{"now": NOW, **signed})
            return gateway.principal("POST", sent_target, body if sent_body is None else sent_body, headers)

        self.assertEqual(ask(owner_id="U-42"), ("owner-session", "U-42"))
        for kind in ("app-token", "agent-tool", "none"):  # someone else has no person's id
            self.assertEqual(ask(kind=kind), (kind, ""))
        window = self.server_module.proxy_auth.WINDOW_SECONDS
        self.assertEqual(ask(now=NOW - window, owner_id="U-1"), ("owner-session", "U-1"))
        refused = {
            "too old": {"now": NOW - window - 1}, "from later": {"now": NOW + window + 1}, "no claim": {"kind": None}, "another secret": {"secret": "someone-elses"}, "a kind nobody knows": {"kind": "owner"},
            "no id": {"owner_id": ""}, "an id that is none": {"owner_id": None}, "an id that is a number": {"owner_id": 7}, "another body": {"body": b"{}", "sent_body": b"{ }"}, "another target": {"sent_target": "/api/kit"},
        }
        for name, given in refused.items():
            with self.subTest(name):
                self.assertIsNone(ask(**given))
        self.assertIsNone(gateway.principal("POST", target, b"", {}))
        for kind in ("app-token", "agent-tool", "none"):  # signed as it should be, but only an owner's session names a person
            with self.subTest(kind, owner="U-42"):
                self.assertIsNone(ask(kind=kind, claim_changes={"ownerId": "U-42"}))
                self.assertIsNone(gateway.caller("GET", target, b"", gateway_headers("GET", target, kind=kind, now=NOW, claim_changes={"ownerId": "U-42"})))

    def test_a_claim_changed_after_signing_names_nobody(self):
        proxy_auth = self.server_module.proxy_auth
        gateway = proxy_auth.Gateway(SECRET, clock=lambda: NOW)
        for changes in ({"ownerId": "U-other"}, {"kind": "app-token"}, {"kind": "app-token", "ownerId": ""}, {"ownerId": ""}):
            headers = gateway_headers("GET", "/api/agents", now=NOW)
            encoded, _, mac = headers["X-KiroCrew-Principal"].rpartition(".")
            claim = json.loads(base64.urlsafe_b64decode(encoded + "=" * (-len(encoded) % 4)))
            with self.subTest(changes):
                self.assertIsNone(gateway.principal("GET", "/api/agents", b"", {**headers, "X-KiroCrew-Principal": f"{encode_claim({**claim, **changes})}.{mac}"}))
                self.assertEqual(gateway.principal("GET", "/api/agents", b"", headers), ("owner-session", "owner-1"))  # a forgery uses up nothing
        missing = {key: value for key, value in claim.items() if key != "ownerId"}
        self.assertIsNone(proxy_auth._claim(encode_claim(missing)))

    def test_a_claim_answers_once_whichever_way_it_is_asked(self):
        gateway = self.server_module.proxy_auth.Gateway(SECRET, clock=lambda: NOW)
        for first in ("caller", "principal"):
            for second in ("caller", "principal"):
                for kind in ("owner-session", "app-token"):
                    with self.subTest(first=first, second=second, kind=kind):
                        headers = gateway_headers("GET", "/api/agents", kind=kind, now=NOW)
                        self.assertIsNotNone(getattr(gateway, first)("GET", "/api/agents", b"", headers))
                        self.assertIsNone(getattr(gateway, second)("GET", "/api/agents", b"", headers))

    def test_an_id_is_used_up_for_every_kind_of_caller(self):
        gateway = self.server_module.proxy_auth.Gateway(SECRET, clock=lambda: NOW)
        target = "/api/status"
        pairs = (("app-token", "owner-session"), ("owner-session", "app-token"), (None, "owner-session"))
        for number, (first, second) in enumerate(pairs):
            with self.subTest(first=first, second=second):
                nonce = f"{number:032x}"
                self.assertTrue(gateway.forwarded("GET", target, b"", gateway_headers("GET", target, kind=first, now=NOW, nonce=nonce)))
                self.assertFalse(gateway.forwarded("GET", target, b"", gateway_headers("GET", target, kind=second, now=NOW, nonce=nonce)))


class OddRequestsTest(BackendCase):
    """A request no page sends still gets this app's JSON answer, and no trace on the error output."""

    def send(self, method, target, headers):
        connection = http.client.HTTPConnection("127.0.0.1", self.port, timeout=10)
        try:
            connection.putrequest(method, target)
            for name, value in headers.items():
                connection.putheader(name, value)
            connection.endheaders()
            response = connection.getresponse()
            return response.status, response.getheader("Content-Type"), response.read()
        finally:
            connection.close()

    def test_a_method_this_app_has_no_use_for_is_refused_as_json(self):
        for method in ("PUT", "PATCH", "DELETE", "OPTIONS"):
            with self.subTest(method=method):
                status, kind, body = self.send(method, "/api/agents", {"Content-Length": "0"})
                self.assertEqual((status, kind), (405, "application/json; charset=utf-8"))
                self.assertEqual(json.loads(body)["error"], "method_not_allowed")
        status, kind, _body = self.send("HEAD", "/api/agents", {})
        self.assertEqual((status, kind), (405, "application/json; charset=utf-8"))

    def raw(self, request: bytes) -> tuple[str, bytes, bytes]:
        """Send bytes as they are; the status line, the headers and the body that come back."""
        with socket.create_connection(("127.0.0.1", self.port), timeout=10) as connection:
            connection.sendall(request)
            answer = b""
            while chunk := connection.recv(65536):
                answer += chunk
        head, _, body = answer.partition(b"\r\n\r\n")
        status, _, headers = head.partition(b"\r\n")
        return status.decode("ascii"), headers, body

    def test_what_the_library_itself_refuses_is_json_too_and_repeats_nothing_of_the_request(self):
        many_headers = b"GET /api/status HTTP/1.1\r\n" + b"".join(b"X-%d: <script>\r\n" % n for n in range(150)) + b"\r\n"
        cases = {
            "a method with no name here": (b"TRACE /api/agents HTTP/1.1\r\nHost: x\r\n\r\n", "405", "method_not_allowed"),
            "a method nobody has": (b"<script>BREW /api/agents HTTP/1.1\r\nHost: x\r\n\r\n", "405", "method_not_allowed"),
            "a version that does not exist": (b"GET /api/status HTTP/9.9\r\n\r\n", "505", "bad_request"),
            "a request line that is not one": (b"GET /a /<script> b c\r\n\r\n", "400", "bad_request"),
            "more headers than are read": (many_headers, "431", "bad_request"),
        }
        for what, (request, code, error) in cases.items():
            with self.subTest(request=what):
                status, headers, body = self.raw(request)
                self.assertIn(f" {code} ", status)
                self.assertIn(b"Content-Type: application/json; charset=utf-8", headers)
                self.assertEqual(json.loads(body)["error"], error)
                self.assertNotIn(b"script", body)

    def test_an_answer_to_head_has_no_body(self):
        status, headers, body = self.raw(b"HEAD /api/agents HTTP/1.1\r\nHost: x\r\n\r\n")
        self.assertIn(" 405 ", status)
        self.assertIn(b"Content-Type: application/json", headers)
        self.assertEqual(body, b"")

    def test_a_project_named_with_half_a_character_is_a_bad_request(self):
        errors = io.StringIO()
        with contextlib.redirect_stderr(errors):
            asked = {"path": "x.json", "version": "v", "changes": {"prompt": "p"}, "project": "/tmp/\ud800"}
            status, answer = self.call("POST", "/api/agents/edit", asked)
        self.assertEqual((status, answer["error"]), (400, "bad_request"))
        self.assertEqual(errors.getvalue(), "")

    def test_a_content_length_of_thousands_of_digits_is_a_bad_request(self):
        errors = io.StringIO()
        with contextlib.redirect_stderr(errors):
            for length in ("9" * 5000, "9" * 13, "-1", "1e3", ""):
                with self.subTest(length=length[:16]):
                    status, _kind, body = self.send("POST", "/api/kit/prepare", {"Content-Length": length})
                    self.assertEqual((status, json.loads(body)["error"]), (400, "bad_request"))
        self.assertEqual(errors.getvalue(), "")


class LinkedProjectTest(BackendCase):
    """A project whose `.kiro/agents` is a link to another folder is not followed (NFR1)."""

    def test_the_list_leaves_it_out_and_says_so_and_its_files_are_not_opened(self):
        elsewhere = self.home.parent / "elsewhere"
        elsewhere.mkdir()
        secret = elsewhere / "secret.json"
        secret.write_text('{"name": "secret", "prompt": "not for this app"}\n', encoding="utf-8")
        project = self.home.parent / "cloned"
        (project / ".kiro").mkdir(parents=True)
        os.symlink(elsewhere, project / ".kiro" / "agents")
        status, body = self.call("GET", f"/api/agents?project={quote(str(project))}")
        self.assertEqual(status, 200, body)
        self.assertNotIn("secret", [row["name"] for row in body["agents"]])
        self.assertEqual([p["name"] for p in body["problems"] if "symbolic link" in p["reason"]], [".kiro/agents"])
        path = str(project / ".kiro" / "agents" / "secret.json")
        status, body = self.call("GET", f"/api/agents/detail?path={quote(path)}&project={quote(str(project))}")
        self.assertEqual((status, body["error"]), (400, "bad_request"))
        self.assertNotIn("not for this app", json.dumps(body))
        status, body = self.call("POST", "/api/agents/edit", {"path": path, "version": "0" * 64, "changes": {"description": "x"}, "project": str(project)})
        self.assertEqual((status, body["error"]), (400, "bad_request"))
        self.assertEqual(secret.read_text(encoding="utf-8"), '{"name": "secret", "prompt": "not for this app"}\n')
        # The machine's own agents stay usable while that project is the one picked.
        status, body = self.call("GET", f"/api/agents/detail?path=my-helper.json&project={quote(str(project))}")
        self.assertEqual((status, body["name"]), (200, "my-helper"))
        status, body = self.call("GET", f"/api/activity?project={quote(str(project))}")
        self.assertEqual(status, 200, body)


class BrokenRecordsTest(BackendCase):
    """A record no program would write must not take the page down (NFR1)."""

    @classmethod
    def setUpClass(cls):
        super().setUpClass()
        records = cls.home / "crew" / "subagents"
        for name, text in (
            ("far-future", '{"id": "far-future", "agent": "ghost-agent", "updated_at": 1e30, "started": 1' + "0" * 400 + "}"),
            ("too-deep", "[" * 100_000 + "]" * 100_000),
            ("too-large", '{"task": "' + "a" * (1024 * 1024) + '"}'),
        ):
            (records / name).mkdir()
            (records / name / "state.json").write_text(text, encoding="utf-8")
        (cls.home / "crew" / "sessions" / "dashboard_chat-9-900.jsonl").write_text('{"_type": "metadata", "agent": "ghost-agent", "created_at": 1e30}\n', encoding="utf-8")
        deep = "[" * 100_000 + "]" * 100_000
        (cls.home / "agents" / "deep.json").write_text('{"name": "deep", "prompt": "p", "junk": ' + deep + "}", encoding="utf-8")
        (cls.home / "agents" / "deep.md").write_text("---\nname: deep-md\ntools: " + deep + "\n---\nbody\n", encoding="utf-8")

    def test_the_list_and_the_picture_still_answer(self):
        for target in ("/api/agents", "/api/activity", "/api/activity?show=all"):
            with self.subTest(target=target):
                status, body = self.call("GET", target)
                self.assertEqual(status, 200, body)
        _status, body = self.call("GET", "/api/agents")
        reasons = {p["name"]: p["reason"] for p in body["problems"]}
        self.assertIn(reasons["too-deep"], ("nested too deep", "state.json is not an object"))  # by how deep this Python follows
        self.assertEqual(reasons["too-large"], "state.json is larger than 1 MB")
        far = next(s for s in body["subagents"] if s["id"] == "far-future")
        self.assertEqual((far["started"], far["updated_at"]), (None, None))
        self.assertEqual((reasons["deep.json"], reasons["deep.md"]), ("nested deeper than 64 levels",) * 2)
        self.assertNotIn("deep", [row["name"] for row in body["agents"]])
        for name in ("deep.json", "deep.md"):
            status, body = self.call("GET", f"/api/agents/detail?path={name}")
            self.assertEqual((status, body["error"]), (400, "bad_request"))


class HalfEmojiTest(BackendCase):
    """A text cut inside an emoji leaves half of a surrogate pair, which UTF-8 cannot carry. The answer still comes."""

    def test_the_list_the_picture_and_the_tags_still_answer(self):
        (self.home / "crew" / "sessions" / "dashboard_chat-8-800.jsonl").write_text('{"_type": "metadata", "agent": "my-helper", "title": "Plan \\ud83d"}\n', encoding="ascii")
        (self.home / "agents" / "half.json").write_text('{"name": "half", "description": "cut \\ud83d"}', encoding="ascii")
        for target in ("/api/agents", "/api/activity?show=all", "/api/agents/detail?path=half.json"):
            with self.subTest(target=target):
                status, body = self.call("GET", target)
                self.assertEqual(status, 200, body)
                self.assertIn("\\ud83d", json.dumps(body))
        for _round in range(2):  # written, and then read back and written again
            status, body = self.call("POST", "/api/tags", {"name": "half", "tags": ["\ud83d"]})
            self.assertEqual((status, body["tags"]["half"]), (200, ["\ud83d"]))


class WritingTest(BackendCase):
    def test_an_agent_tool_cannot_write(self):
        for target, data in (
            ("/api/agents/edit", {"path": "x", "version": "y", "changes": {"description": "z"}}),
            ("/api/tags", {"name": "x", "tags": ["y"]}),
            ("/api/kit/prepare", {"names": ["ahk-product"], "overwrite": []}),
            ("/api/settings", {"dormant_days": 10}),
        ):
            for kind in NOT_THE_PERSON:
                with self.subTest(target=target, kind=kind):
                    status, body = self.call("POST", target, data, kind=kind)
                    self.assertEqual((status, body["error"]), (403, "person_only"))

    def test_editing_a_projects_agent_changes_the_file(self):
        project = self.home.parent / "edited-project"
        folder = project / ".kiro" / "agents"
        folder.mkdir(parents=True)
        path = str(folder / "local.json")
        Path(path).write_text('{"name": "local", "description": "old"}', encoding="utf-8")
        _status, shown = self.call("GET", f"/api/agents/detail?path={quote(path)}&project={quote(str(project))}")
        edit = {"path": path, "project": str(project), "version": shown["version"], "changes": {"description": "Edited through the API."}}
        status, body = self.call("POST", "/api/agents/edit", edit)
        self.assertEqual(status, 200, body)
        self.assertEqual(body["saved"]["description"], "Edited through the API.")
        self.assertEqual(json.loads(Path(path).read_text(encoding="utf-8"))["description"], "Edited through the API.")
        status, body = self.call("POST", "/api/agents/edit", edit)
        self.assertEqual((status, body["error"]), (409, "conflict"))

    def test_editing_an_agent_of_the_machine_is_left_for_the_dashboard(self):
        path = str(self.home / "agents" / "ahk-quality.json")
        before = Path(path).read_text(encoding="utf-8")
        _status, shown = self.call("GET", f"/api/agents/detail?path={quote(path)}")
        status, body = self.call("POST", "/api/agents/edit", {"path": path, "version": shown["version"], "changes": {"description": "new"}})
        self.assertEqual((status, body), (200, {"ask_dashboard": {"name": "ahk-quality", "changes": {"description": "new"}}}))
        self.assertEqual(Path(path).read_text(encoding="utf-8"), before)
        status, body = self.call("POST", "/api/agents/edit", {"path": path, "version": 5, "changes": {}})
        self.assertEqual(status, 400)

    def test_a_file_this_app_does_not_rewrite_gets_its_own_answer(self):
        target = self.home / "agents" / "flow.md"
        target.write_text("---\n{name: flow, description: old}\n---\nBody.\n", encoding="utf-8")
        status, shown = self.call("GET", "/api/agents/detail?path=flow.md")
        self.assertEqual(status, 200, shown)
        status, body = self.call("POST", "/api/agents/edit", {"path": "flow.md", "version": shown["version"], "changes": {"description": "new"}})
        self.assertEqual((status, body["error"]), (400, "edit_in_file"))
        target.unlink()

    def test_tags_and_settings_round_trip(self):
        status, body = self.call("POST", "/api/tags", {"name": "my-helper", "tags": ["chores", "home"]})
        self.assertEqual((status, body), (200, {"tags": {"my-helper": ["chores", "home"]}}))
        status, body = self.call("GET", "/api/tags")
        self.assertEqual(body["tags"]["my-helper"], ["chores", "home"])
        status, body = self.call("POST", "/api/settings", {"dormant_days": 45})
        self.assertEqual((status, body), (200, {"dormant_days": 45}))
        status, body = self.call("GET", "/api/settings")
        self.assertEqual(body, {"dormant_days": 45})
        status, body = self.call("POST", "/api/settings", {"dormant_days": 0})
        self.assertEqual(status, 400)
        self.call("POST", "/api/settings", {"dormant_days": 30})

    def test_a_moved_kiro_home_is_answered_with_its_own_reason_and_nothing_is_written(self):
        target = self.home / "agents" / "my-helper.json"
        before = target.read_bytes()
        with mock.patch.dict(os.environ, {"KIRO_HOME": str(self.home.parent / "moved")}):
            status, body = self.call("POST", "/api/kit/prepare", {"names": ["ahk-design"], "overwrite": []})
            self.assertEqual((status, body["error"]), (409, "kiro_home_moved"))
            status, body = self.call("GET", "/api/agents/detail?path=" + quote(str(target), safe=""))
            self.assertEqual(status, 200, body)
            status, body = self.call("POST", "/api/agents/edit", {"path": str(target), "version": body["version"], "changes": {"prompt": "hello"}})
            self.assertEqual((status, body["error"]), (409, "kiro_home_moved"))
        self.assertEqual(target.read_bytes(), before)
        self.assertFalse((Path(os.environ["AHK_DATA_DIR"]) / "backups").exists())

    def test_preparing_an_install_names_only_what_was_asked_and_writes_no_agent(self):
        status, body = self.call("POST", "/api/kit/prepare", {"names": ["ahk-design", "ahk-quality"], "overwrite": []})
        self.assertEqual(status, 200, body)
        self.assertEqual([f["name"] for f in body["files"]], ["ahk-design"])
        self.assertEqual([s["name"] for s in body["skipped"]], ["ahk-quality"])
        self.assertFalse((self.home / "agents" / "ahk-design.json").exists())
        status, body = self.call("POST", "/api/kit/prepare", {"names": "ahk-design"})
        self.assertEqual(status, 400)


class LedgerTimerTest(unittest.TestCase):
    """The one write nobody asks for: the run ledger, on a timer (NFR1 as amended)."""

    def setUp(self):
        self.server_module = _load_server()
        self.home = self.enterContext(fixture_home(NOW))
        self.runs = Path(os.environ["AHK_DATA_DIR"]) / "runs.json"

    def _wait(self, condition, seconds=5.0):
        deadline = time.monotonic() + seconds
        while time.monotonic() < deadline:
            if condition():
                return True
            time.sleep(0.01)
        return condition()

    def test_a_server_with_a_ledger_interval_writes_once_at_start_and_stops_on_close(self):
        httpd = self.server_module.Server(("127.0.0.1", 0), secret=SECRET, clock=lambda: NOW, alive=never_alive, ledger_every=3600)
        try:
            self.assertTrue(self._wait(self.runs.is_file), "the ledger was not written at start")
            self.assertTrue(self._wait(lambda: sorted(json.loads(self.runs.read_text(encoding="utf-8"))["runs"]) == ["aaaa", "bbbb"]))
            thread = httpd.ledger_thread
            self.assertTrue(thread.is_alive())
            self.assertTrue(thread.daemon)
            first = self.runs.stat().st_mtime_ns
            time.sleep(0.1)
            self.assertEqual(self.runs.stat().st_mtime_ns, first)  # one write at start; the next is an hour away
        finally:
            httpd.server_close()
        self.assertFalse(thread.is_alive())

    def test_the_timer_writes_again_when_a_new_run_appears(self):
        httpd = self.server_module.Server(("127.0.0.1", 0), secret=SECRET, clock=lambda: NOW, alive=never_alive, ledger_every=0.05)
        try:
            self.assertTrue(self._wait(self.runs.is_file))
            state = json.loads((self.home / "crew" / "subagents" / "bbbb" / "state.json").read_text(encoding="utf-8"))
            (self.home / "crew" / "subagents" / "cccc").mkdir()
            (self.home / "crew" / "subagents" / "cccc" / "state.json").write_text(json.dumps({**state, "id": "cccc", "agent": "ahk-quality"}), encoding="utf-8")
            self.assertTrue(self._wait(lambda: "cccc" in json.loads(self.runs.read_text(encoding="utf-8"))["runs"]))
        finally:
            httpd.server_close()
        self.assertFalse(httpd.ledger_thread.is_alive())

    def test_a_failed_write_says_one_line_without_contents_and_the_timer_goes_on(self):
        blocked = Path(os.environ["AHK_DATA_DIR"]) / "not-a-folder"
        blocked.write_text("a file where the data folder should be", encoding="utf-8")
        os.environ["AHK_DATA_DIR"] = str(blocked)  # fixture_home restores it
        said = io.StringIO()
        with contextlib.redirect_stderr(said):
            httpd = self.server_module.Server(("127.0.0.1", 0), secret=SECRET, clock=lambda: NOW, alive=never_alive, ledger_every=0.05)
            try:
                self.assertTrue(self._wait(lambda: said.getvalue().count("\n") >= 2), "the timer stopped after its first failure")
                self.assertTrue(httpd.ledger_thread.is_alive())
            finally:
                httpd.server_close()
        lines = said.getvalue().splitlines()
        self.assertTrue(all(line.startswith("agent-harness-kit: the run ledger was not written (") for line in lines), lines)
        for kept_out in ("Review the page", "ahk-developer", "ghost-agent", "Traceback", str(blocked)):
            self.assertNotIn(kept_out, said.getvalue())

    def test_a_server_without_an_interval_starts_no_timer_and_a_bad_interval_is_refused(self):
        httpd = self.server_module.Server(("127.0.0.1", 0), secret=SECRET, clock=lambda: NOW, alive=never_alive)
        try:
            self.assertIsNone(httpd.ledger_thread)
            time.sleep(0.05)
            self.assertFalse(self.runs.exists())
        finally:
            httpd.server_close()
        for bad in (0, -1, True, "600"):
            with self.subTest(bad=bad), self.assertRaises(ValueError):
                self.server_module.Server(("127.0.0.1", 0), secret=SECRET, ledger_every=bad)


if __name__ == "__main__":
    unittest.main()
