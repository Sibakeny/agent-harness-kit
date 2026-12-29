"""The QA preview (qa/preview/): its server starts on the fixtures and serves the page, the committed bundle, and the
backend's answers through its signed forwarder; it refuses other hosts, other origins and projects outside its own folder;
its browser driver is valid JavaScript. No browser, no network."""
import hashlib
import http.client
import importlib.util
import json
import os
import re
import shutil
import socket
import subprocess
import sys
import tempfile
import threading
import time
import unittest
import urllib.error
import urllib.request
from http.server import ThreadingHTTPServer
from pathlib import Path
from unittest import mock
from urllib.parse import quote

import backend_path  # noqa: F401
import server
from signing import SECRET, gateway_headers

ROOT = Path(__file__).resolve().parent.parent
SERVE = ROOT / "qa" / "preview" / "serve.py"
DRIVER = ROOT / "qa" / "preview" / "browser.mjs"
RECIPE = ROOT / ".factory" / "qa.md"
APP = json.loads((ROOT / "app.json").read_text(encoding="utf-8"))
API = "/apps/agent-harness-kit/api"
# The views the driver takes, in the order of the page's nav; the recipe and qa/preview/README.md name the same ones.
VIEWS = ["now", "factory", "factory-detail", "factory-attention", "factory-create", "factory-qa", "factory-qa-detail", "factory-settings", "factory-status", "agents", "agent-edit", "spend", "kit", "install"]
# The QA runs the made-up record holds (qa/preview/serve.py, from tests/factory_sample.py).
QA_READY, QA_NOT_READY, QA_STOPPED, QA_CHECKING = "qa-e81f4494ea4f", "qa-453ca434311f", "qa-21e6dbf2940d", "qa-040a8f57395a"
# The page run in its first phase with one stage running and two waiting, each for a reason the factory wrote down (docs/factory.md, section 17.15).
QA_WAITING = "qa-f9b2013183b1"


def clean_env() -> dict:
    """The environment for a server of the test: without a home or data folder the test runner may have set."""
    env = {key: value for key, value in os.environ.items() if key not in ("KIRO_HOME", "AHK_KIRO_HOME", "AHK_DATA_DIR")}
    env["PYTHONUNBUFFERED"] = "1"
    return env


def start(*command: str) -> tuple[subprocess.Popen, list[str]]:
    """A preview as a process of its own, so its environment is its own, and the lines it printed up to the ready line."""
    process = subprocess.Popen([sys.executable, *command], stdout=subprocess.PIPE, stderr=subprocess.PIPE, text=True, env=clean_env(), cwd=ROOT)
    lines = [""]
    deadline = time.monotonic() + 30
    while time.monotonic() < deadline and not lines[-1].startswith("ready ") and process.poll() is None:
        lines.append(process.stdout.readline())
    if not lines[-1].startswith("ready "):
        process.kill()
        raise AssertionError(f"the preview did not start: {lines!r}\n{process.communicate()[1]}")
    return process, lines


def stop(process: subprocess.Popen) -> str:
    """Stop it, and give back what it wrote to stderr."""
    process.terminate()
    try:
        return process.communicate(timeout=10)[1]
    except subprocess.TimeoutExpired:
        process.kill()
        return process.communicate()[1]


class PreviewServerTest(unittest.TestCase):
    """One server for the class, on port 0."""

    @classmethod
    def setUpClass(cls):
        cls.scratch = Path(tempfile.mkdtemp(prefix="ahk-qa-test-"))
        cls.pid_file = cls.scratch / "serve.pid"
        cls.process, lines = start(str(SERVE), "--port", "0", "--pid-file", str(cls.pid_file))
        cls.base = lines[-1].split()[1].rstrip("/")
        cls.home = Path(lines[-1].split("(home ", 1)[1].rsplit(")", 1)[0])

    @classmethod
    def tearDownClass(cls):
        stop(cls.process)
        cls.pid_file_after = cls.pid_file.exists()
        shutil.rmtree(cls.scratch, ignore_errors=True)
        if cls.pid_file_after:
            raise AssertionError("the pid file was not removed at stop")

    def test_the_pid_file_names_the_server_while_it_runs(self):
        self.assertEqual(self.pid_file.read_text(encoding="utf-8").strip(), str(self.process.pid))

    def test_a_taken_port_is_refused_on_one_line_and_leaves_no_home(self):
        port = int(self.base.rsplit(":", 1)[1])
        home = self.scratch / "second-home"
        done = subprocess.run([sys.executable, str(SERVE), "--port", str(port), "--home", str(home)], capture_output=True, text=True, env=clean_env(), cwd=ROOT, timeout=60)
        self.assertEqual(done.returncode, 2, done.stderr)
        self.assertEqual(len(done.stderr.strip().splitlines()), 1, done.stderr)
        self.assertIn(f"cannot listen on 127.0.0.1:{port}", done.stderr)
        self.assertFalse(home.exists())

    def get(self, path, method="GET", data=None):
        request = urllib.request.Request(self.base + path, data=data, method=method, headers={"Content-Type": "application/json"} if data else {})
        try:
            with urllib.request.urlopen(request, timeout=10) as answer:
                return answer.status, answer.headers.get("Content-Type", ""), answer.read()
        except urllib.error.HTTPError as error:
            with error:
                return error.code, error.headers.get("Content-Type", ""), error.read()

    def test_the_page_is_html_with_the_import_map_and_the_version(self):
        status, kind, body = self.get("/")
        self.assertEqual((status, kind), (200, "text/html; charset=utf-8"))
        text = body.decode("utf-8")
        self.assertIn("<!doctype html>", text.lower())
        self.assertIn('"@kirocrew/app-sdk": "/host/sdk.mjs"', text)
        self.assertIn(f'data-app-version="{APP["version"]}"', text)
        self.assertNotIn("{{", text)

    def test_the_committed_page_module_is_served_as_it_is(self):
        status, kind, body = self.get("/app.mjs")
        self.assertEqual((status, kind), (200, "text/javascript; charset=utf-8"))
        self.assertEqual(body, (ROOT / "ui" / "dist" / "index.mjs").read_bytes())

    def test_the_theme_and_the_host_folder_answer(self):
        status, kind, _body = self.get("/theme.css")
        self.assertEqual((status, kind), (200, "text/css; charset=utf-8"))
        # The host modules are built, or not: either a module or the one line that says how to build them. Never a traversal.
        status, _kind, body = self.get("/host/react.mjs")
        self.assertIn(status, (200, 404))
        if status == 404:
            self.assertIn(b"npm run qa:build", body)
        for outside in ("/host/../serve.py", "/host/%2e%2e/serve.py", "/host/.hidden"):
            self.assertEqual(self.get(outside)[0], 404, outside)

    def test_the_backend_answers_through_the_forwarder(self):
        status, kind, body = self.get(f"{API}/status")
        self.assertEqual(status, 200, body)
        self.assertTrue(kind.startswith("application/json"))
        self.assertEqual(json.loads(body), {"app": "agent-harness-kit", "version": APP["version"]})

        status, _kind, body = self.get(f"{API}/agents")
        self.assertEqual(status, 200, body)
        inventory = json.loads(body)
        names = {row["name"] for row in inventory["agents"]}
        self.assertTrue({"ahk-developer", "kirocrew", "my-helper", "notes"} <= names, names)
        self.assertEqual([problem["name"] for problem in inventory["problems"]], ["broken.json"])

        status, _kind, body = self.get(f"{API}/factory/requests")
        self.assertEqual(status, 200, body)
        states = {row["request"]["state"] for row in json.loads(body)["requests"]}
        self.assertEqual(states, {"received", "awaiting_approval", "building", "needs_attention", "done"})

        status, _kind, body = self.get(f"{API}/factory/requests/text?id=req-0123456789ac&of=plan")
        self.assertEqual((status, json.loads(body)["status"]), (200, "recorded"), body)

    def test_the_qa_runs_are_on_record_with_their_reports_and_texts(self):
        status, _kind, body = self.get(f"{API}/factory/qa")
        self.assertEqual(status, 200, body)
        rows = {row["run"]["id"]: row for row in json.loads(body)["runs"]}
        self.assertEqual(list(rows), [QA_STOPPED, QA_WAITING, QA_CHECKING, QA_NOT_READY, QA_READY])  # the one that needs a person first, then the newest
        self.assertEqual({run_id: (row["run"]["source"]["kind"], row["run"]["state"], row["run"]["verdict"]) for run_id, row in rows.items()}, {
            QA_READY: ("pull_request", "reported", "READY"),
            QA_NOT_READY: ("tag", "reported", "NOT-READY"),
            QA_STOPPED: ("page", "needs_attention", None),
            QA_CHECKING: ("label", "checking", None),
            QA_WAITING: ("page", "checking", None),
        })
        # Where each stage stands, for the marks on the list: two done and one running on the label run; one running and two waiting, with
        # the reason the factory wrote down, on the page run.
        board = lambda run_id: [(one["stage"], one["state"], one["waiting"]) for one in rows[run_id]["board"]]
        self.assertEqual(board(QA_CHECKING), [("qa_function", "running", None), ("qa_security", "finished", None), ("qa_release", "finished", None), ("qa_experience", "not_yet", None), ("qa_acceptance", "not_yet", None)])
        self.assertEqual(board(QA_WAITING), [("qa_function", "waiting", "one_at_a_time"), ("qa_security", "running", None), ("qa_release", "waiting", "no_place"), ("qa_experience", "not_yet", None), ("qa_acceptance", "not_yet", None)])
        self.assertEqual([one["state"] for one in rows[QA_READY]["board"]], ["finished"] * 5)
        self.assertEqual([(one["stage"], one["reason"]) for one in rows[QA_WAITING]["run"]["waits"]], [("qa_function", "one_at_a_time"), ("qa_release", "no_place")])
        self.assertEqual(rows[QA_STOPPED]["run"]["attention"]["reason"], "cost_ceiling")
        self.assertEqual(rows[QA_STOPPED]["cost"]["cost"], 10.42)  # the amount its stop names, from the usage rows
        self.assertEqual([one["verdict"] for one in rows[QA_NOT_READY]["run"]["verdicts"]], ["READY", "READY", "NOT-READY", "READY", "READY"])
        # Every run's stage runs have usage rows of their own: no two runs share a cost.
        slots = [one["ref"]["id"] for row in rows.values() for one in row["run"]["runs"] if one["ref"]]
        self.assertEqual(len(slots), len(set(slots)))

        for run_id, has_report in ((QA_READY, True), (QA_NOT_READY, True), (QA_STOPPED, False), (QA_CHECKING, False), (QA_WAITING, False)):
            status, _kind, body = self.get(f"{API}/factory/qa/detail?id={run_id}")
            self.assertEqual(status, 200, body)
            self.assertEqual(json.loads(body)["has_report"], has_report, run_id)
        status, _kind, body = self.get(f"{API}/factory/qa/text?id={QA_READY}&of=report")
        report = json.loads(body)
        self.assertEqual((status, report["status"]), (200, "recorded"), body)
        self.assertIn("Verdict: READY", report["parts"]["report"])
        self.assertIn("qa_acceptance", report["parts"]["report"])
        # In the form the resident process composes: the verdict's meaning, then a stage by its plain name, its id and its role.
        self.assertIn("This is a report, not a review or an approval.\n\n| Stage | Verdict | Summary |\n", report["parts"]["report"])
        self.assertIn("| Does it work (qa_function, ahk-quality) | READY |", report["parts"]["report"])
        self.assertIn("\n### The promise (qa_acceptance, ahk-product-lead)\n", report["parts"]["report"])
        status, _kind, body = self.get(f"{API}/factory/qa/text?id={QA_NOT_READY}&of=report")
        self.assertIn("Verdict: NOT-READY", json.loads(body)["parts"]["report"])
        self.assertIn("| Shape of a release (qa_release, ahk-pipeline-deploy) | NOT-READY | The release notes do not name the new setting. |", json.loads(body)["parts"]["report"])
        status, _kind, body = self.get(f"{API}/factory/qa/text?id={QA_READY}&of=pr")
        self.assertEqual((status, json.loads(body)["status"], json.loads(body)["parts"]["title"]), (200, "recorded", "Show the cost of each request on the list"), body)
        status, _kind, body = self.get(f"{API}/factory/qa/text?id={QA_NOT_READY}&of=pr")
        self.assertEqual((status, json.loads(body)["status"], list(json.loads(body)["parts"])), (200, "recorded", ["message"]), body)
        status, _kind, body = self.get(f"{API}/factory/qa/text?id={QA_STOPPED}&of=report")
        self.assertEqual((status, json.loads(body)["status"]), (200, "none"), body)

    def test_the_made_up_home_is_not_the_real_one_and_the_stand_in_writes_only_there(self):
        real = Path.home() / ".kiro"
        self.assertNotEqual(self.home.resolve(), real.resolve())
        self.assertNotEqual((self.home / "agents").resolve(), (real / "agents").resolve())
        status, _kind, body = self.get("/api/agents/detail/my-helper", "PATCH", json.dumps({"description": "changed in the test"}).encode())
        self.assertEqual(status, 200, body)
        written = json.loads((self.home / "agents" / "my-helper.json").read_text(encoding="utf-8"))
        self.assertEqual(written["description"], "changed in the test")
        status, _kind, body = self.get("/api/agents/detail/nobody-here", "PATCH", b"{}")
        self.assertEqual(status, 404, body)
        status, _kind, body = self.get("/api/approvals")
        self.assertEqual((status, json.loads(body)), (200, []))


# Runs serve.py as the command line does, and says two things it keeps to itself: the port of each server it binds (the
# backend's is named nowhere) and the 32-byte tokens it makes (the run's secret).
LAUNCHER = """
import http.server, runpy, secrets, sys
bind, token_hex = http.server.HTTPServer.server_bind, secrets.token_hex
def server_bind(self):
    bind(self)
    print("bound", type(self).__name__, self.server_address[1], flush=True)
def made(size=None):
    token = token_hex(size)
    if size == 32:
        print("secret", token, flush=True)
    return token
http.server.HTTPServer.server_bind, secrets.token_hex = server_bind, made
sys.argv = sys.argv[1:]
runpy.run_path(sys.argv[0], run_name="__main__")
"""
_spec = importlib.util.spec_from_file_location("ahk_qa_serve", SERVE)
serve = importlib.util.module_from_spec(_spec)
_spec.loader.exec_module(serve)
NOW = serve.NOW
MARKER = "the prompt of a real project"
TEMPLATES, HELPER = "/api/agents/templates", "/api/agents/detail/my-helper"


class PreviewGateTest(unittest.TestCase):
    """What the preview refuses, and what it still takes. Its folder is reached through a symbolic link, as /tmp is on macOS:

        <scratch>/link -> real          real/home       the folder of the run (--home <scratch>/link/home)
        <scratch>/outside               real/home-2     two projects that are not the preview's, each with one definition
        real/home/way-out -> outside
    """

    @classmethod
    def setUpClass(cls):
        cls.scratch = Path(tempfile.mkdtemp(prefix="ahk-qa-gate-")).resolve()
        cls.addClassCleanup(shutil.rmtree, cls.scratch, ignore_errors=True)
        cls.real, cls.outside = cls.scratch / "real" / "home", cls.scratch / "outside"
        cls.real.parent.mkdir()
        (cls.scratch / "link").symlink_to(cls.real.parent, target_is_directory=True)
        cls.linked = cls.scratch / "link" / "home"
        cls.definition = cls.outside / ".kiro" / "agents" / "real-agent.json"
        cls.definition.parent.mkdir(parents=True)
        cls.definition.write_text(json.dumps({"name": "real-agent", "description": MARKER, "prompt": MARKER, "tools": []}), encoding="utf-8")
        shutil.copytree(cls.outside, cls.real.parent / "home-2")
        cls.process, cls.lines = start("-c", LAUNCHER, str(SERVE), "--port", "0", "--home", str(cls.linked))
        cls.addClassCleanup(stop, cls.process)
        said = [line.split() for line in cls.lines]
        cls.ports = {words[1]: int(words[2]) for words in said if words[:1] == ["bound"]}
        cls.secrets = [words[1] for words in said if words[:1] == ["secret"]]
        cls.port = cls.ports["ThreadingHTTPServer"]
        cls.own = (f"127.0.0.1:{cls.port}", f"localhost:{cls.port}")
        (cls.real / "way-out").symlink_to(cls.outside, target_is_directory=True)

    def ask(self, method, path, data=None, *, hosts=None, origins=(), headers=(), port=None):
        """One request with exactly these `Host` and `Origin` headers (`hosts` None: the preview's own name, once)."""
        body = data if data is None or isinstance(data, bytes) else json.dumps(data).encode("utf-8")
        connection = http.client.HTTPConnection("127.0.0.1", port or self.port, timeout=20)
        try:
            connection.putrequest(method, path, skip_host=True, skip_accept_encoding=True)
            sent = [*(("Host", host) for host in (self.own[:1] if hosts is None else hosts)), *(("Origin", origin) for origin in origins), *headers]
            if body is not None:
                sent.append(("Content-Length", str(len(body))))
            for name, value in sent:
                connection.putheader(name, value)
            connection.endheaders(body)
            answer = connection.getresponse()
            return answer.status, answer.read()
        finally:
            connection.close()

    def agents(self, project):
        return f"{API}/agents?project={quote(str(project), safe='')}"

    def assertRefused(self, answer, what):
        """Refused by the preview itself: the backend has no such code."""
        status, body = answer
        self.assertEqual(status, 403, (what, body))
        self.assertEqual(json.loads(body)["error"], "preview_refused", what)
        self.assertNotIn(MARKER.encode(), body, what)

    def assertTaken(self, answer, what):
        self.assertEqual(answer[0], 200, (what, answer[1]))
        return answer[1]

    def files(self):
        """Every file of the run and of the two projects beside it, with its bytes."""
        return {path: path.read_bytes() for folder in (self.scratch / "real", self.outside) for path in folder.rglob("*") if path.is_file()}

    def assertUnchanged(self, before):
        after = self.files()
        self.assertEqual([str(path) for path in sorted({*before, *after}) if before.get(path) != after.get(path)], [])

    def writes(self, name):
        return (("POST", f"{API}/tags", {"name": "my-helper", "tags": [name]}), ("POST", TEMPLATES, {"name": name}), ("PATCH", HELPER, {"description": name}))

    def test_another_host_is_refused_on_every_route(self):
        before = self.files()
        routes = (("GET", "/", None), ("GET", "/app.mjs", None), ("GET", "/api/approvals", None), ("GET", f"{API}/agents", None), *self.writes("by-host"))
        other = self.port % 65535 + 1
        for hosts in (["evil.test"], [f"evil.test:{self.port}"], ["127.0.0.1"], ["localhost"], [f"127.0.0.1:{other}"], [""], [], [self.own[0], "evil.test"], [self.own[0]] * 2):
            for method, path, data in routes:
                with self.subTest(hosts=hosts, method=method, path=path):
                    self.assertRefused(self.ask(method, path, data, hosts=hosts), hosts)
        self.assertUnchanged(before)

    def test_both_own_names_are_answered(self):
        for host in self.own:
            for path in ("/", "/app.mjs", f"{API}/agents"):
                self.assertTaken(self.ask("GET", path, hosts=[host]), (host, path))

    def test_a_write_from_another_origin_is_refused_and_changes_nothing(self):
        before = self.files()
        own = f"http://{self.own[0]}"
        for origins in (["http://evil.test"], ["null"], [""], [f"http://127.0.0.1:{self.port % 65535 + 1}"], ["http://127.0.0.1"], [f"https://{self.own[0]}"], [own, "http://evil.test"]):
            for method, path, data in self.writes("by-origin"):
                with self.subTest(origins=origins, method=method, path=path):
                    self.assertRefused(self.ask(method, path, data, origins=origins), origins)
        self.assertUnchanged(before)

    def test_a_write_from_the_preview_itself_or_without_an_origin_is_taken(self):
        for index, origins in enumerate(([f"http://{self.own[0]}"], [f"http://{self.own[1]}"], [])):
            name = f"allowed-{index}"
            for method, path, data in self.writes(name):
                self.assertTaken(self.ask(method, path, data, origins=origins), (origins, path))
            self.assertEqual(json.loads((self.real / "data" / "tags.json").read_text(encoding="utf-8"))["my-helper"], [name])
            self.assertTrue((self.real / "kiro" / "agents" / f"{name}.json").is_file())
            self.assertEqual(json.loads((self.real / "kiro" / "agents" / "my-helper.json").read_text(encoding="utf-8"))["description"], name)

    def test_nothing_of_a_project_outside_the_folder_is_read(self):
        project = quote(str(self.outside), safe="")
        for asked in (f"agents?project={project}", f"agents/detail?path={quote(str(self.definition), safe='')}&project={project}", f"activity?project={project}&show=all", f"spend?project={project}"):
            self.assertRefused(self.ask("GET", f"{API}/{asked}"), asked)

    def test_no_other_spelling_of_an_outside_project_gets_through(self):
        outside, sample = quote(str(self.outside), safe=""), quote(str(self.linked / "project-a"), safe="")
        for path in (
            f"{API}/agents?%70roject={outside}",
            f"{API}/agents?project={sample}&project={outside}",
            f"{API}/agents?project=&project={outside}",
            self.agents(f"{self.linked}/project-a/../../../outside"),
            self.agents(self.linked / "way-out"),
            self.agents(self.linked.parent / "home-2"),  # its name starts with the folder's name
            self.agents(self.linked.parent),
            self.agents("project-a"),  # not absolute: read from wherever the preview was started
        ):
            self.assertRefused(self.ask("GET", path), path)
        for name in (b'"project"', b'"\\u0070roject"'):
            body = b'{"path": "x", "version": "x", "changes": {}, ' + name + b": " + json.dumps(str(self.outside)).encode() + b"}"
            self.assertRefused(self.ask("POST", f"{API}/agents/edit", body), body)
        self.assertRefused(self.ask("POST", f"{API}/agents/edit?project={outside}", b"not JSON"), "in the query of a write")

    def edit(self, definition, project):
        version = hashlib.sha256(definition.read_bytes()).hexdigest()
        return self.ask("POST", f"{API}/agents/edit", {"path": str(definition), "version": version, "changes": {"prompt": "changed"}, "project": str(project)})

    def test_an_outside_definition_is_not_changed_and_one_of_the_sample_project_is(self):
        before = self.definition.read_bytes()
        self.assertRefused(self.edit(self.definition, self.outside), "edit")
        self.assertEqual(self.definition.read_bytes(), before)
        sample = self.linked / "project-a" / ".kiro" / "agents" / "review-helper.json"
        self.assertTaken(self.edit(sample, self.linked / "project-a"), "edit")
        self.assertEqual(json.loads(sample.read_text(encoding="utf-8"))["prompt"], "changed")

    def test_no_project_an_empty_one_and_the_sample_project_are_answered(self):
        longest = self.linked / ("n" * 255)  # a folder that is not there, with the longest name one can have
        for path in (f"{API}/agents", f"{API}/agents?project=", self.agents(self.real / "project-a"), self.agents(self.linked), self.agents(longest)):
            self.assertTaken(self.ask("GET", path), path)
        listed = json.loads(self.assertTaken(self.ask("GET", self.agents(self.linked / "project-a")), "linked"))
        self.assertIn("review-helper", {row["name"] for row in listed["agents"]})

    def raw(self, line):
        """The status of a request line http.client would not send."""
        with socket.create_connection(("127.0.0.1", self.port), timeout=20) as connection:
            connection.sendall(line + f"\r\nHost: {self.own[0]}\r\n\r\n".encode())
            with connection.makefile("rb") as answer:
                return int(answer.readline().split()[1])

    def test_what_cannot_be_processed_is_a_bad_request_and_the_server_goes_on(self):
        before = self.files()
        # A change stays at 3,000 levels: written out by a preview without a limit that is 18 MB, and 100,000 would be 20 GB.
        deep = lambda levels: b'{"name": "deep", "tools": ' + b"[" * levels + b"]" * levels + b"}"  # noqa: E731
        asked = {
            "a NUL byte": ("GET", f"{API}/agents?project=%00", None),
            "a NUL byte in a body": ("POST", f"{API}/tags", {"project": "/tmp/\0"}),
            "too long": ("GET", f"{API}/agents?project=/{'a' * 1024}", None),
            "a number": ("POST", f"{API}/tags", {"project": 7}),
            "half a surrogate pair as a project": ("POST", f"{API}/tags", {"project": "/\ud800"}),
            "not JSON": ("POST", f"{API}/tags", b"\xff"),
            "very deep, to the backend": ("POST", f"{API}/tags", deep(100_000)),
            "deep, a new agent": ("POST", TEMPLATES, deep(3_000)),
            "deep, a change": ("PATCH", HELPER, deep(3_000)),
            "one level too deep": ("PATCH", HELPER, deep(20)),
            "an empty change": ("PATCH", HELPER, b""),
            "half a surrogate pair in a change": ("PATCH", HELPER, {"description": "\ud800"}),
            "half a surrogate pair in a new agent": ("POST", TEMPLATES, {"name": "half", "description": "\ud800"}),
            "not a number in a change": ("PATCH", HELPER, {"description": float("nan")}),
            "a number read as infinity": ("PATCH", HELPER, b'{"description": 1e999}'),
        }
        for what, (method, path, data) in asked.items():
            with self.subTest(what):
                status, body = self.ask(method, path, data)
                self.assertEqual(status, 400, body)
                self.assertTaken(self.ask("GET", f"{API}/agents"), f"after {what}")
        for length, status in (("\u00b2", 400), ("-1", 400), ("1" * 13, 400), (str(1024 * 1024 + 1), 413)):
            with self.subTest(length=length):
                self.assertEqual(self.ask("POST", TEMPLATES, headers=[("Content-Length", length)])[0], status)
                self.assertRefused(self.ask("POST", TEMPLATES, headers=[("Content-Length", length)], hosts=["evil.test"]), length)
        self.assertEqual(self.raw(f"GET {API}/agents?project=".encode() + b"\0 HTTP/1.1"), 400)
        self.assertTaken(self.ask("GET", f"{API}/agents"), "after all of them")
        self.assertUnchanged(before)

    def test_a_project_or_a_path_no_file_can_have_is_a_bad_request(self):
        """The backend asks the system for it, and in Python 3.12 that raises for a path that is too long: a 500 answer."""
        sample = self.linked / "project-a"
        good, long = sample / ".kiro" / "agents" / "review-helper.json", "n" * 300
        filled = lambda root, size, end="": (str(root) + "/bb" * 400)[: size - len(end) - 1] + "b" + end  # noqa: E731
        detail = lambda path, project: ("GET", f"{API}/agents/detail?path={quote(str(path), safe='')}&project={quote(str(project), safe='')}", None)  # noqa: E731
        edit = lambda path, project: ("POST", f"{API}/agents/edit", {"path": str(path), "version": "x", "changes": {"prompt": "x"}, "project": str(project)})  # noqa: E731
        asked = {}
        # Too long in one name, in the bytes of one name, and only as a whole, once the backend has put /.kiro/agents after it.
        for what, project in (("one name", sample / long), ("bytes", sample / ("\u3042" * 86)), ("whole", filled(sample, 1020))):
            for route in ("agents?", "activity?show=all&", "spend?"):
                asked[f"project, {what}, {route}"] = ("GET", f"{API}/{route}project={quote(str(project), safe='')}", None)
            asked[f"project, {what}, detail"], asked[f"project, {what}, edit"] = detail(good, project), edit(good, project)
        for what, path in (("one name", good.with_name(f"{long}.json")), ("one name, relative", f"{long}.json"), ("whole", filled(good.parent, 1024, ".json")), ("whole, relative", "b/" * 490 + "c.json"), ("half of a surrogate pair", "\udc80.json"), ("a megabyte", "b/" * 500_000)):
            for project in ("", sample):
                asked[f"path, {what}, edit, project {project}"] = edit(path, project)
                if len(str(path)) < 2000 and what != "half of a surrogate pair":  # neither can be in an address
                    asked[f"path, {what}, detail, project {project}"] = detail(path, project)
        before = self.files()
        for what, (method, path, data) in asked.items():
            with self.subTest(what):
                status, body = self.ask(method, path, data)
                self.assertEqual((status, json.loads(body)["error"]), (400, "bad_request"), body)
                self.assertIn("no file can have this", json.loads(body)["message"])  # said by the preview: the backend was not asked
        self.assertEqual(self.ask(*detail(filled(good.parent, 1023, ".json"), sample))[0], 404)  # one byte less can be looked for
        self.assertTaken(self.ask("GET", f"{API}/agents"), "after all of them")
        self.assertUnchanged(before)
        self.assertRefused(self.ask("GET", self.agents(self.outside / long)), "outside comes first")

    def test_a_request_without_a_version_is_refused_and_gets_an_answer(self):
        with socket.create_connection(("127.0.0.1", self.port), timeout=20) as connection:
            connection.sendall(b"GET /\r\n")  # HTTP/0.9: no headers, so no Host, and an answer without a status line
            connection.shutdown(socket.SHUT_WR)
            with connection.makefile("rb") as answer:
                self.assertEqual(json.loads(answer.read())["error"], "preview_refused")

    def test_the_backends_own_port_does_not_take_the_secret_of_the_repository(self):
        asked = lambda port: self.ask("GET", "/api/status", headers=gateway_headers("GET", "/api/status", now=NOW).items(), port=port)[0]  # noqa: E731
        self.assertEqual(asked(self.ports["Server"]), 401)
        # The same request is good where that secret is the one in use, so it is the secret that was refused.
        other = server.Server(("127.0.0.1", 0), secret=SECRET, clock=lambda: NOW)
        thread = threading.Thread(target=other.serve_forever, daemon=True)
        thread.start()
        try:
            self.assertEqual(asked(other.server_address[1]), 200)
        finally:
            other.shutdown()
            other.server_close()
            thread.join(timeout=10)

    def test_the_secret_of_the_run_is_neither_printed_nor_stored(self):
        self.assertEqual(len(self.secrets), 1)
        secret = self.secrets[0]
        signed = gateway_headers("GET", "/api/status", secret=secret, now=NOW)
        self.assertEqual(self.ask("GET", "/api/status", headers=signed.items(), port=self.ports["Server"])[0], 200)  # it is the one in use
        self.assertNotIn(secret, "".join(line for line in self.lines if not line.startswith("secret ")))
        self.assertNotIn(secret.encode(), self.assertTaken(self.ask("GET", "/"), "/"))
        self.assertEqual([path for path, content in self.files().items() if secret.encode() in content], [])


class HostModulesTest(unittest.TestCase):
    def test_a_name_too_long_for_a_file_is_not_found_where_the_modules_are_built(self):
        """On a folder of the test's own in place of qa/preview/dist, which CI does not build: without it nothing is found anyway."""
        with tempfile.TemporaryDirectory(prefix="ahk-qa-host-") as folder:
            (Path(folder) / "dist").mkdir()
            (Path(folder) / "dist" / "react.mjs").write_text("export {}\n", encoding="utf-8")
            with mock.patch.object(serve, "HERE", Path(folder)), ThreadingHTTPServer(("127.0.0.1", 0), serve.Preview) as front:
                thread = threading.Thread(target=front.serve_forever, daemon=True)
                thread.start()
                try:
                    for name, expected in (("react.mjs", 200), ("n" * 300, 404), ("n" * 300 + ".mjs", 404), ("react.mjs", 200)):
                        connection = http.client.HTTPConnection("127.0.0.1", front.server_address[1], timeout=20)
                        try:
                            connection.request("GET", f"/host/{name}")
                            self.assertEqual(connection.getresponse().status, expected, name)
                        finally:
                            connection.close()
                finally:
                    front.shutdown()
                    thread.join(timeout=10)


class DriverTest(unittest.TestCase):
    def test_the_driver_takes_every_view_the_recipe_and_the_readme_name_in_the_order_of_the_nav(self):
        text = DRIVER.read_text(encoding="utf-8")
        block = text.split("const VIEWS = {", 1)[1].split("\n}\n", 1)[0]
        self.assertEqual(re.findall(r"^  '?([a-z-]+)'?: \[", block, re.M), VIEWS)
        self.assertIn(f"const READY = '{QA_READY}'", text)
        listed = ", ".join(f"`{view}`" for view in VIEWS)
        self.assertIn(listed, RECIPE.read_text(encoding="utf-8"))
        self.assertIn("`factory-qa` (the list of QA runs), `factory-qa-detail`", (ROOT / "qa" / "preview" / "README.md").read_text(encoding="utf-8"))

    def test_the_recipe_says_who_reads_it_and_keeps_its_four_parts(self):
        text = RECIPE.read_text(encoding="utf-8")
        self.assertLess(len(text.encode("utf-8")), 64 * 1024)
        self.assertEqual(re.findall(r"^## (.*)$", text, re.M), ["Start", "Flows", "Release", "Never"])
        first = text.split("\n\n")[1]
        self.assertIn("the factory's QA mode", first)
        self.assertIn("default branch", first)
        self.assertIn("installed app never reads or runs it", first)
        self.assertIn("Twenty-eight pictures", text)  # fourteen views, light and dark
        for run_id in (QA_READY, QA_NOT_READY, QA_STOPPED, QA_CHECKING, QA_WAITING):
            self.assertIn(run_id, text)

    def test_the_browser_driver_is_valid_javascript(self):
        node = shutil.which("node")
        if not node:
            self.skipTest("node is not on the PATH")
        done = subprocess.run([node, "--check", str(DRIVER)], capture_output=True, text=True, timeout=60)
        self.assertEqual(done.returncode, 0, done.stderr)


if __name__ == "__main__":
    unittest.main()
