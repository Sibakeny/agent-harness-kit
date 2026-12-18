"""Backend checks: start the real server on a free loopback port and call it (NFR1, FR5.1)."""
import contextlib
import importlib.util
import io
import json
import os
import threading
import time
import unittest
import urllib.error
import urllib.request
from pathlib import Path
from urllib.parse import quote

import backend_path  # noqa: F401
from kiro_home import NOW, PROJECT_A, fixture_home, never_alive
from signing import SECRET, gateway_headers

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


class WritingTest(BackendCase):
    def test_an_agent_tool_cannot_write(self):
        for target, data in (
            ("/api/agents/edit", {"path": "x", "version": "y", "changes": {"description": "z"}}),
            ("/api/tags", {"name": "x", "tags": ["y"]}),
            ("/api/kit/install", {"names": ["ahk-product"], "overwrite": []}),
            ("/api/settings", {"dormant_days": 10}),
        ):
            with self.subTest(target=target):
                status, body = self.call("POST", target, data, kind="agent-tool")
                self.assertEqual((status, body["error"]), (403, "person_only"))
                status, body = self.call("POST", target, data, kind=None)
                self.assertEqual(status, 403)

    def test_editing_a_description_changes_the_file(self):
        path = str(self.home / "agents" / "ahk-quality.json")
        _status, shown = self.call("GET", f"/api/agents/detail?path={quote(path)}")
        status, body = self.call("POST", "/api/agents/edit", {"path": path, "version": shown["version"], "changes": {"description": "Edited through the API."}})
        self.assertEqual(status, 200, body)
        self.assertEqual(body["description"], "Edited through the API.")
        self.assertEqual(json.loads(Path(path).read_text(encoding="utf-8"))["description"], "Edited through the API.")
        status, body = self.call("POST", "/api/agents/edit", {"path": path, "version": shown["version"], "changes": {"description": "again"}})
        self.assertEqual((status, body["error"]), (409, "conflict"))
        status, body = self.call("POST", "/api/agents/edit", {"path": path, "version": 5, "changes": {}})
        self.assertEqual(status, 400)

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

    def test_installing_writes_only_what_was_asked(self):
        status, body = self.call("POST", "/api/kit/install", {"names": ["ahk-design", "ahk-quality"], "overwrite": []})
        self.assertEqual(status, 200, body)
        self.assertEqual([w["name"] for w in body["written"]], ["ahk-design"])
        self.assertEqual([s["name"] for s in body["skipped"]], ["ahk-quality"])
        self.assertTrue((self.home / "agents" / "ahk-design.json").is_file())
        status, body = self.call("POST", "/api/kit/install", {"names": "ahk-design"})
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
