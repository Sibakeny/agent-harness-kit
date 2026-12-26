"""The QA preview (qa/preview/): its server starts on the fixtures and serves the page, the committed bundle, and the
backend's answers through its signed forwarder; its browser driver is valid JavaScript. No browser, no network."""
import json
import os
import re
import shutil
import subprocess
import sys
import tempfile
import time
import unittest
import urllib.error
import urllib.request
from pathlib import Path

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


def clean_env() -> dict:
    """The environment for a server of the test: without a home or data folder the test runner may have set."""
    env = {key: value for key, value in os.environ.items() if key not in ("KIRO_HOME", "AHK_KIRO_HOME", "AHK_DATA_DIR")}
    env["PYTHONUNBUFFERED"] = "1"
    return env


class PreviewServerTest(unittest.TestCase):
    """One server for the class, on port 0, as a process of its own so its environment is its own."""

    @classmethod
    def setUpClass(cls):
        cls.scratch = Path(tempfile.mkdtemp(prefix="ahk-qa-test-"))
        cls.pid_file = cls.scratch / "serve.pid"
        cls.process = subprocess.Popen([sys.executable, str(SERVE), "--port", "0", "--pid-file", str(cls.pid_file)], stdout=subprocess.PIPE, stderr=subprocess.PIPE, text=True, env=clean_env(), cwd=ROOT)
        line = ""
        deadline = time.monotonic() + 30
        while time.monotonic() < deadline and not line.startswith("ready ") and cls.process.poll() is None:
            line = cls.process.stdout.readline()
        if not line.startswith("ready "):
            cls.process.kill()
            raise AssertionError(f"the preview did not start: {line!r}\n{cls.process.stderr.read()}")
        cls.base = line.split()[1].rstrip("/")
        cls.home = Path(line.split("(home ", 1)[1].rsplit(")", 1)[0])

    @classmethod
    def tearDownClass(cls):
        cls.process.terminate()
        try:
            cls.process.wait(timeout=10)
        except subprocess.TimeoutExpired:
            cls.process.kill()
            cls.process.wait()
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
        self.assertEqual(list(rows), [QA_STOPPED, QA_CHECKING, QA_NOT_READY, QA_READY])  # the one that needs a person first, then the newest
        self.assertEqual({run_id: (row["run"]["source"]["kind"], row["run"]["state"], row["run"]["verdict"]) for run_id, row in rows.items()}, {
            QA_READY: ("pull_request", "reported", "READY"),
            QA_NOT_READY: ("tag", "reported", "NOT-READY"),
            QA_STOPPED: ("page", "needs_attention", None),
            QA_CHECKING: ("label", "checking", None),
        })
        self.assertEqual(rows[QA_STOPPED]["run"]["attention"]["reason"], "cost_ceiling")
        self.assertEqual(rows[QA_STOPPED]["cost"]["cost"], 10.42)  # the amount its stop names, from the usage rows
        self.assertEqual([one["verdict"] for one in rows[QA_NOT_READY]["run"]["verdicts"]], ["READY", "READY", "NOT-READY", "READY", "READY"])
        # Every run's stage runs have usage rows of their own: no two runs share a cost.
        slots = [one["ref"]["id"] for row in rows.values() for one in row["run"]["runs"] if one["ref"]]
        self.assertEqual(len(slots), len(set(slots)))

        for run_id, has_report in ((QA_READY, True), (QA_NOT_READY, True), (QA_STOPPED, False), (QA_CHECKING, False)):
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
        for run_id in (QA_READY, QA_NOT_READY, QA_STOPPED, QA_CHECKING):
            self.assertIn(run_id, text)

    def test_the_browser_driver_is_valid_javascript(self):
        node = shutil.which("node")
        if not node:
            self.skipTest("node is not on the PATH")
        done = subprocess.run([node, "--check", str(DRIVER)], capture_output=True, text=True, timeout=60)
        self.assertEqual(done.returncode, 0, done.stderr)


if __name__ == "__main__":
    unittest.main()
