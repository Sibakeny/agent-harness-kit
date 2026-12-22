"""The launcher over `kirocrew spawn`, the form of a role's outputs, and the redaction of what a machine said."""
from __future__ import annotations

import json
import re
import subprocess
import tempfile
import time
import unittest
from pathlib import Path
from unittest import mock

import backend_path  # noqa: F401

from factory import runner
from factory.model import STAGES
from factory.redact import MASK, Redactor, without_paths
from factory.runner import (
    COMPLETED, ENDED, FAILED, GONE, MODEL_LIMIT, NOT_APPROVED, QUEUED, RUNNING, STOPPED, UNKNOWN, WAITING,
    Look, NotInForm, NotStarted, SpawnLauncher, Unsure,
)

A, B, C = "1b5a1d8769d3601c", "2" * 16, "3" * 16
LABEL = "Factory run: req-0123456789ab/-/plan_check_product/1"
# As Kiro Crew 0.16.1 printed it for a run that waits for its start approval.
WAITS = f"  🔐 {A}  {LABEL}\\x0aRepl  — waiting for spawn approval\n"


class Commands:
    """`kirocrew` as a table of answers; it remembers how it was called."""

    def __init__(self, answers: dict[str, tuple[int, str, str]]):
        self.answers = answers
        self.calls: list[list[str]] = []

    def __call__(self, argv):
        self.calls.append(list(argv))
        return self.answers.get(" ".join(argv[1:3]), (0, "", ""))


class LauncherCase(unittest.TestCase):
    def setUp(self):
        holder = tempfile.TemporaryDirectory()
        self.addCleanup(holder.cleanup)
        self.records = Path(holder.name)

    def launcher(self, alive: bool = True, **answers) -> SpawnLauncher:
        self.commands = Commands({name.replace("_", " "): answer for name, answer in answers.items()})
        return SpawnLauncher(self.commands, self.records, lambda pid: alive)

    def record(self, run_id: str, **files) -> None:
        folder = self.records / run_id
        folder.mkdir()
        for name, content in files.items():
            (folder / f"{name}.json").write_text(json.dumps(content), encoding="utf-8")


class StartTests(LauncherCase):
    def test_a_start_is_a_list_of_arguments_with_the_role_and_the_model_named(self):
        launcher = self.launcher(spawn_run=(0, f"Spawned subagent {A}: {LABEL}\nmore\n", "Cannot restrict\n"))
        self.assertEqual(launcher.start("ahk-product-lead", "haiku", f"{LABEL}\n$(id)"), A)
        self.assertEqual(self.commands.calls, [["kirocrew", "spawn", "run", "--async", "--agent", "ahk-product-lead", "--model", "haiku", f"{LABEL}\n$(id)"]])

    def test_a_name_that_is_not_one_never_reaches_the_command(self):
        launcher = self.launcher()
        for role, model in (("ahk-nobody", "haiku"), ("ahk-product", "--help"), ("ahk-product", "a b"), ("ahk-product", "")):
            with self.subTest(role=role, model=model), self.assertRaises(NotStarted):
                launcher.start(role, model, LABEL)
        self.assertEqual(self.commands.calls, [])

    def test_what_did_not_start_and_what_may_have(self):
        cases = {
            (127, "", ""): NotStarted,
            (1, "", "Error: gateway not running\n"): NotStarted,
            (1, "", "Error: unknown agent\n"): NotStarted,
            (124, "", ""): Unsure,  # it did not come back in time
            (1, "", ""): Unsure,
            (1, "", "Error: lost connection to the gateway\n"): Unsure,
            (1, "", "Error: 503\n"): Unsure,
            (0, "something else\n", ""): Unsure,
        }
        for answer, kind in cases.items():
            with self.subTest(answer), self.assertRaises(kind):
                self.launcher(spawn_run=answer).start("ahk-product", "haiku", LABEL)

    def test_the_command_runs_without_a_shell_and_without_the_github_token(self):
        with mock.patch.object(subprocess, "run", return_value=mock.Mock(returncode=0, stdout="", stderr="")) as started:
            runner.execute({"PATH": "/bin", "AHK_FACTORY_GITHUB_TOKEN": "x"})(["kirocrew", "spawn", "list"])
        (argv,), options = started.call_args
        self.assertEqual(argv, ["kirocrew", "spawn", "list"])
        self.assertNotIn("shell", options)
        self.assertEqual(options["env"], {"PATH": "/bin", "PYTHONUTF8": "1"})
        self.assertTrue(options["start_new_session"])
        self.assertEqual(runner.execute({"PATH": ""})(["no-such-program-anywhere"])[0], 127)


class BoardTests(LauncherCase):
    def test_the_list_as_it_was_printed(self):
        board = self.launcher(spawn_list=(0, WAITS, "")).board()
        self.assertEqual((board.reachable, board.complete, board.of(A).state, board.find(LABEL)), (True, True, WAITING, A))

    def test_every_icon(self):
        for icon, text, state, ending in (
            ("⏳", "x", RUNNING, None), ("🕒", "x", QUEUED, None), ("🕒", "x (resuming)", RUNNING, None), ("✅", "x", ENDED, COMPLETED),
            ("⏹️", "x", ENDED, STOPPED), ("❌", "x (failed: spawn rejected)", ENDED, NOT_APPROVED), ("❌", "x (failed: broke)", ENDED, FAILED),
            ("❌", "x (failed: You've hit your session limit)", ENDED, MODEL_LIMIT), ("🦄", "x", UNKNOWN, None),
        ):
            with self.subTest(icon=icon, text=text):
                look = self.launcher(spawn_list=(0, f"  {icon} {B}  {text}\n", "")).board().of(B)
                self.assertEqual((look.state, look.ending), (state, ending))

    def test_a_run_that_is_not_there_is_gone_only_when_the_list_was_understood(self):
        self.assertEqual(self.launcher(spawn_list=(0, "No subagents running\n", "")).board().of(C).state, GONE)
        self.assertEqual(self.launcher(spawn_list=(0, f"{WAITS}a new kind of line\n", "")).board().of(C).state, UNKNOWN)
        down = self.launcher(spawn_list=(1, "", "Error: gateway not running")).board()
        self.assertEqual((down.reachable, down.of(C).state), (False, UNKNOWN))

    def test_the_label_is_whole_in_what_the_list_shows(self):
        for stage, one in STAGES.items():
            label = runner.label("req-0123456789ab", "u12" if one["unit"] else None, stage, 99)
            shown = f"{label}\\x0aRead"[:60]
            board = self.launcher(spawn_list=(0, f"  ⏳ {A}  {shown}\n", "")).board()
            self.assertEqual(board.find(label), A, shown)

    def test_attempt_1_is_not_found_as_attempt_12(self):
        row = f"  ⏳ {A}  {LABEL}2\\x0aRepl\n"
        self.assertIsNone(self.launcher(spawn_list=(0, row, "")).board().find(LABEL))

    def test_the_record_speaks_once_the_list_forgot(self):
        task = f"{LABEL}\nmore"
        cases = {
            "completed": ({"state": {"task": task}, "tombstone": {"cause": "delivered", "outcome": "completed"}}, True, (ENDED, COMPLETED)),
            "refused": ({"tombstone": {"task": task, "cause": "refused", "detail": "Reaped after 900s while still awaiting an unanswered spawn approval (never started)"}}, True, (ENDED, NOT_APPROVED)),
            "restart": ({"state": {"task": task}, "tombstone": {"cause": "gateway_restart", "detail": ""}}, True, (ENDED, FAILED)),
            "stopped": ({"state": {"task": task}, "tombstone": {"cause": "x", "outcome": "stopped"}}, True, (ENDED, STOPPED)),
            "runs": ({"state": {"task": task, "pid": 5}}, True, (RUNNING, None)),
            "died": ({"state": {"task": task, "pid": 5}}, False, (ENDED, FAILED)),
            "unclear": ({"state": {"task": task}}, True, (UNKNOWN, None)),
        }
        for name, (files, alive, wanted) in cases.items():
            with self.subTest(name), tempfile.TemporaryDirectory() as folder:
                self.records = Path(folder)
                self.record(B, **files)
                board = self.launcher(alive, spawn_list=(0, "No subagents running\n", "")).board()
                self.assertEqual((board.of(B).state, board.of(B).ending), wanted)
                self.assertEqual(board.find(LABEL), B)

    def test_a_damaged_record_is_no_record(self):
        (self.records / B).mkdir()
        (self.records / B / "state.json").write_text("{", encoding="utf-8")
        (self.records / "not-an-id").mkdir()
        self.assertEqual(self.launcher(spawn_list=(0, "", "")).board().runs, {})

    def test_an_answer_is_a_plain_file_of_a_run(self):
        self.record(B)
        (self.records / B / "result.txt").write_text("the answer", encoding="utf-8")
        launcher = self.launcher()
        self.assertEqual(launcher.answer(B), "the answer")
        self.assertIsNone(launcher.answer(C))
        self.assertIsNone(launcher.answer("../" + B))
        (self.records / C).mkdir()
        (self.records / C / "result.txt").symlink_to(self.records / B / "result.txt")
        self.assertIsNone(launcher.answer(C))

    def test_the_approval_mode_is_read_and_a_strange_answer_is_not_known(self):
        self.assertEqual(self.launcher(config_get=(0, "auto\n", "")).approval_mode(), "auto")
        self.assertEqual(self.launcher(config_get=(1, "", "x")).approval_mode(), "")
        self.assertEqual([runner.asks_before_tools(mode) for mode in ("auto", "normal", "")], [False, True, False])

    def test_the_usage_limit_is_told_from_an_answer_about_limits(self):
        for text in ("You've hit your session limit · resets 3am", "Claude usage limit reached", "The limit has been reached", "5-hour limit hit"):
            with self.subTest(text):
                self.assertTrue(runner.says_model_limit(text))
        self.assertFalse(runner.says_model_limit("the rate limiter is tested"))
        self.assertFalse(runner.says_model_limit("a long review " * 200 + "usage limit reached"))


class FormTests(unittest.TestCase):
    def setUp(self):
        holder = tempfile.TemporaryDirectory()
        self.addCleanup(holder.cleanup)
        self.folder = Path(holder.name)
        (self.folder / "units/u1").mkdir(parents=True)

    def put(self, name: str, content) -> None:
        (self.folder / name).write_text(content if isinstance(content, str) else json.dumps(content), encoding="utf-8")

    def refused(self, stage: str, why: str, unit_id: str | None = "u1") -> None:
        with self.assertRaises(NotInForm) as caught:
            runner.check_form(stage, self.folder, unit_id)
        self.assertIn(why, str(caught.exception))

    @staticmethod
    def unit(number: int, **changes) -> dict:
        return {"id": f"u{number}", "title": "t", "kind": "code", "slug": f"s{number}", "depends_on": [], "files": ["a"], "done_when": ["b"], **changes}

    def test_a_plan(self):
        self.put("plan.md", "x")
        for units, why in (
            ([], "1 to 12 units"),
            ([self.unit(n) for n in range(1, 14)], "1 to 12 units"),
            ([self.unit(1, kind="magic")], "form of a unit"),
            ([self.unit(1, slug="a; rm -rf /")], "form of a unit"),
            ([self.unit(1, extra=1)], "form of a unit"),
            (["u1"], "form of a unit"),
            ([self.unit(1, depends_on=["u2"]), self.unit(2)], "does not come before"),
            ([self.unit(n, title="t" * 190, done_when=["d" * 300]) for n in range(1, 11)], "longer than one event holds"),
        ):
            with self.subTest(why=why, units=len(units)):
                self.put("units.json", {"units": units})
                self.refused("split", why, None)
        self.put("units.json", {"units": [self.unit(1), self.unit(2, depends_on=["u1"])]})
        runner.check_form("split", self.folder, None)

    def test_a_verdict_stands_alone_on_the_first_line(self):
        for text in ("READY if fixed", "The plan is READY", "NOT READY", "ready", ""):
            with self.subTest(text):
                self.put("plan-check-product.md", f"{text}\n\nmore")
                self.refused("plan_check_product", "plan-check-product.md", None)
        for text, word in (("READY", "READY"), ("**NOT-READY**", "NOT-READY"), ("## READY", "READY"), (f"<!-- {runner.DATA_MARK} -->\nREADY", "READY")):
            with self.subTest(text):
                self.put("plan-check-product.md", f"{text}\n\nmore")
                self.assertEqual(runner.verdict("plan_check_product", self.folder, None), word)

    def test_a_missing_heading_key_or_file(self):
        self.refused("design", "units/u1/design.md is missing or empty")
        self.put("units/u1/design.md", "## Screens\nx\n## States\nx\n")
        self.refused("design", "no heading ## Accessibility")
        self.put("units/u1/verification.md", "x")
        self.put("units/u1/verification.json", "not json")
        self.refused("verify", "verification.json is not a JSON object")
        self.put("units/u1/verification.json", {"passed": "true", "command": "x", "summary": "x", "failures": []})
        self.refused("verify", "no passed of the kind")

    def test_what_a_pull_request_needs(self):
        self.put("units/u1/pr-body.md", "x")
        self.put("units/u1/pr.json", {"branch": "b", "head": "HEAD"})
        self.put("units/u1/pr-title.txt", "one\ntwo")
        self.refused("prepare_pr", "one line")
        self.put("units/u1/pr-title.txt", "one")
        self.refused("prepare_pr", "no commit as its head")

    def test_a_complaint_never_quotes_a_role(self):
        self.put("plan-check-product.md", "SPOKEN\n")
        self.put("units/u1/verification.md", "x")
        self.put("units/u1/verification.json", {"SPOKEN": 1})
        for stage in ("plan_check_product", "verify"):
            with self.assertRaises(NotInForm) as caught:
                runner.check_form(stage, self.folder, "u1")
            self.assertNotIn("SPOKEN", str(caught.exception))

    def test_the_report_is_what_follows_its_own_line(self):
        line = runner.report_line(LABEL)
        self.assertEqual(runner.report_in(f"I look around.\nREADY?\n{line}\nNOT-READY\nx\n", LABEL), "NOT-READY\nx\n")
        self.assertEqual(runner.report_in(f"**{line}**\nREADY", LABEL), "READY\n")
        self.assertEqual(runner.report_in("READY\nx", LABEL), "READY\nx\n")  # it left the line out: the form decides

    def test_marking_as_data_once_and_for_all(self):
        write = lambda path, text: path.write_text(text, encoding="utf-8")  # noqa: E731
        for name, content in (("a.md", "text\n"), ("b.json", '{"x": 1, "notice": "mine"}')):
            self.put(name, content)
            runner.mark_as_data(self.folder / name, write)
            once = (self.folder / name).read_text(encoding="utf-8")
            runner.mark_as_data(self.folder / name, write)
            self.assertEqual((self.folder / name).read_text(encoding="utf-8"), once)
            self.assertIn(runner.DATA_MARK, once.split("\n", 2)[0] + once.split("\n", 2)[1])
        self.assertEqual(json.loads(once), {"notice": runner.DATA_MARK, "x": 1})
        runner.mark_as_data(self.folder / "missing.md", write)
        self.assertFalse((self.folder / "missing.md").exists())


ORDINARY = """def read(token: str, secret: bytes | None = None, password: Optional[str] = None) -> str:
token: string | null
password?: string;
token = get_token()
token = self.token
token = os.environ["GITHUB_TOKEN"]
client(token=token, password=settings.db_password)
class TokenError(Exception):
if (token === undefined) {
if token == other:
const { token, secret } = props
secret: Secret, authToken: accessToken,
max_tokens: 4096, MAX_TOKENS=32_000, total_tokens = 1,234,567
The token: it is read once and never written.
Secrets: none are read. Passwords: they stay where they are.
Authorization: only the owner may do this.
Basic authentication works as before, and the secretary: Smith
the `--token` flag is read; pass --token to the command
tokenizer=bert-base-uncased
token_source: environment
"token_url": "https://auth.example.com/oauth/token"
GITHUB_TOKEN=$GITHUB_TOKEN, TOKEN=${TOKEN}, TOKEN=${TOKEN:-}
docker run -u 1000:1000 img
tokens: [1, 2, 3], secrets: (see below)
GITHUB_TOKEN: ${{ secrets.GITHUB_TOKEN }}
PASSWORD=<your password>
Authorization: Bearer <token>
f"Bearer {token}"
password: "string"
password=
OTHER=value-1
credentials: "same-origin"
https://github.com/owner/name/pull/21 and owner/name#21, https://example.com/a?page=2&tab=files
git clone git@github.com:owner/name.git, ssh://git@github.com/owner/name.git
commit 510729b35e92da9f1fec2cbc3bbf37749c2879c1 of owner/name
actions/checkout@v4, react@18.2.0-rc.next, @types/node@20.1.0, @app.route("/x")
Head: 510729b35e92da9f1fec2cbc3bbf37749c2879c1
| token | what it is for |
\u30d1\u30b9\u30ef\u30fc\u30c9: \u753b\u9762\u306b\u51fa\u3055\u306a\u3044"""


def _filled(shape: str, secret: str) -> str:
    """The shape with every `S` that stands alone replaced."""
    return re.sub(r"(?<![A-Za-z])S(?![A-Za-z])", lambda _found: secret, shape)


class RedactTests(unittest.TestCase):
    def test_secrets_do_not_get_through(self):
        redact = Redactor({"SOME_API_KEY": "abcd-efgh-ijkl", "HOME": "/home/someone", "SHORT_TOKEN": "abc"})
        for text in ("x abcd-efgh-ijkl y", "ghp_" + "a" * 36, "github_pat_" + "a" * 40, "Authorization: Bearer abcdefghijklmnop", "https://user:pass1234@example.invalid/x"):
            with self.subTest(text):
                self.assertIn(MASK, redact(text))
        self.assertNotIn("abcd-efgh-ijkl", redact("x abcd-efgh-ijkl y"))
        self.assertEqual(redact("nothing here, abc, /home/someone"), "nothing here, abc, /home/someone")

    def test_a_value_after_a_secret_name_does_not_get_through(self):
        """`S` stands for the secret. It is short, long, plain or full of signs, and nothing of it may be left."""
        shapes = (
            "AWS_SECRET_ACCESS_KEY=S", "GITHUB_TOKEN=S", "export X_PASSWORD=S", "export X_PASSWORD='S'", "docker run -e DB_PASSWORD=S img", "DB_PWD=S",
            '"password": "S"', "'api_key': 'S'", '{"db": {"password":"S","port":5432}}', '{\\"password\\": \\"S\\"}', '"pwd": "S"', "client_secret: S", "clientSecret: 'S',",
            "password: S", "Password : S", "  password: S # for tests", "**Password:** S", "`API_KEY`: `S`", "password: S is what it says", "JWT_SECRET: S\nnext: 1",
            "Authorization: token S", "authorization: Bearer S", '"Authorization": "Basic S"', "curl -H 'Authorization: token S' https://example.com", 'headers["Authorization"] = "token S"', "X-Api-Key: S",
            "https://example.com/a?token=S&page=2", "https://example.com/a?page=2&access_token=S", "https://user:S@example.com/x", "//registry.npmjs.org/:_authToken=S",
            "--token S", "--password S --user bob", "--api-key=S", '--password "S"',
            "password:\n  S\n", "Password:\n\nS\n", "passwords:\n  - S\n", "password: |\n  S\n  S\nnext: 1", 'token = \\\n  "S"', 'SECRET="S\nS\nS"', "TOKEN=S\\\nS",
            'password: str = "S"', "api_key: Optional[str] = 'S'", 'os.environ["GITHUB_TOKEN"] = "S"', "token => 'S'", 'if token == "S":', 'password = """S"""', "token=None,password=S",
            "TOKEN=${TOKEN:-S}", '"passwords": ["S", "S"]', "curl -u bob:S https://example.com", "<password>S</password>", "\u30d1\u30b9\u30ef\u30fc\u30c9: S\u3067\u3059", 'password: "S',
        )
        redact = Redactor({})
        for shape in shapes:
            for secret in ("hunt3r2", "x9", "wJalrXUt/K7MDENG+bPx", "P@ssw0rd-9", "0123456789abcdef" * 300):
                if "://" in shape and "@" in secret:
                    continue  # it would be written %40 there
                with self.subTest(shape, secret=secret[:20]):
                    text = redact(_filled(shape, secret))
                    self.assertNotIn(secret, text)
                    self.assertIn(MASK, text)
        for text, secret in (("PASSWORD=hunter", "hunter"), ("password: correcthorse", "correcthorse"), ("password = 'correct horse battery'", "horse"), ("PASSWORD=ab,cd12;ef", "cd12"), ('password="ab\\"cd12"', "cd12")):
            with self.subTest(text):
                self.assertNotIn(secret, redact(text))
        self.assertEqual(redact("a?token=abc123&page=2, then password: 'x1', then more"), f"a?token={MASK}&page=2, then password: '{MASK}', then more")

    def test_an_e_mail_address_does_not_get_through(self):
        redact = Redactor({})
        for text in ("someone.real+x@mail.example.com", "Someone <someone@example.co.jp>", "mailto:someone@example.io?subject=x", "someone%40example.com", "\u5b9b\u5148someone@example.com\u3002"):
            with self.subTest(text):
                self.assertNotIn("example", redact(text))

    def test_ordinary_text_and_code_stay_as_they_are(self):
        redact, text = Redactor({}), ORDINARY
        for line in text.split("\n"):
            with self.subTest(line):
                self.assertEqual(redact(line), line)
        self.assertEqual(redact(text), text)
        self.assertEqual(redact(redact("password=hunt3r2")), redact("password=hunt3r2"))

    def test_folders_of_this_machine_are_named_by_what_they_are(self):
        known = (("/private/var/x/factory", "<factory>"), ("/Users/someone", "~"))
        for text, wanted in (
            ("/private/var/x/factory/requests/r", "<factory>/requests/r"), ("(/Users/someone/work/a.py:12)", "(~/work/a.py:12)"), ("/Users/someone-else/x", "~/x"), ("file:///Users/someone/x", "file://~/x"),
            ("/private/var/folders/fc/f_mk/T/tmp.x/a.py:3: E1", "<path>:3: E1"), ("see `/var/folders/fc/f_mk/T/x`.", "see `<path>`."), ("/private/tmp/a-1/b", "<path>"),
            ("/tmp/a/-Users-someone-work-kit/b", "/tmp/a/<path>/b"), ("/home/other/work/x.py", "~/work/x.py"), ("C:\\Users\\other\\x", "~\\x"), ("/Volumes/Work/x", "<path>"),
        ):
            with self.subTest(text):
                self.assertEqual(without_paths(text, known), wanted)
        for text in ("https://example.com/Users/alice/x", "GET /home/settings", "/tmp/out.txt", "/usr/bin/env python3", "my-home-page", "src/Users/list.tsx", "GET /private/reports", "/Users/{id}"):
            with self.subTest(text):
                self.assertEqual(without_paths(text, known), text)

    def test_a_long_text_made_to_be_slow_ends_soon(self):
        redact = Redactor({})
        pieces = (
            "a", "a.", "x@", "a@a.", "%40", "-", "--token ", "eyJ-", "eyJ", "://", "x://a", "-----BEGIN ", "\\", 'token=\\"', "token", "token=", "token: ", "token:\n", "token: |\n x\n", 'token="', "token='\"", 'token="x\n',
            "token='''", "token=None,", "token" + " " * 50, "token: str ", "x-token-", "password: a ", "?a", "?token=", "<token>", "bearer ", "/private/var/", "-Users-", "/home/a", "\n", " ", "9",
        )
        for piece in pieces:
            for lead in ("", 'token="'):
                with self.subTest(piece, lead=lead):
                    text = lead + piece * (60_000 // len(piece))
                    before = time.process_time()
                    without_paths(redact(text), ())
                    self.assertLess(time.process_time() - before, 3)  # it takes a tenth of a second; a pattern that goes back over it takes minutes

    def test_a_line_is_one_line_and_is_redacted_before_it_is_cut(self):
        redact = Redactor({"SOME_API_KEY": "abcd-efgh-ijkl"})
        line = redact.line("a\nb\x00\t" + "x" * 290 + "abcd-efgh-ijkl")
        self.assertLessEqual(len(line), 300)
        self.assertNotIn("\n", line)
        self.assertNotIn("abcd", line)


if __name__ == "__main__":
    unittest.main()
