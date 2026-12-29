#!/usr/bin/env python3
"""The QA preview: this app's page in a plain browser, outside Kiro Crew, on made-up data.

    python3 qa/preview/serve.py --port 8765

serves, on 127.0.0.1 only:

    /                         index.html, with the app's version and the sample project written in
    /app.mjs                  the committed page, ui/dist/index.mjs, byte for byte
    /host/<file>              React and the stand-in for @kirocrew/app-sdk, built into qa/preview/dist by
                              `npm run qa:build` in ui/; the page's import map leads there
    /theme.css                the dashboard's theme variables, light and dark, and the host components' look
    /apps/agent-harness-kit/api/<path>
                              forwarded to the app's REAL backend, started here in this process, signed the way
                              Kiro Crew's gateway signs (tests/signing.py)
    /api/agents/templates, /api/agents/detail/<name>, /api/approvals
                              the dashboard's own routes the page calls; a small stand-in that writes into the
                              made-up home (so install and edit can be tried) and knows no approvals

The backend reads a temporary home built from tests/fixtures (agents, sessions, subagents) with made-up usage
rows, and a temporary data folder with a factory record made from the examples in tests/fixtures/factory/api and the
QA runs of tests/factory_sample.py, with the reports of the two that were reported. Both are removed when the server stops, unless `--home` names a folder to build them in (then they stay, and the
folder must not exist yet). `--pid-file <path>` writes the process id at start and removes the file at stop. The
machine's own agents folder and records are neither read nor written: AHK_KIRO_HOME and AHK_DATA_DIR are set
before any backend module is imported, and the server refuses to start if they did not take.

Every GET, POST and PATCH passes one gate before anything is answered, signed or written. It refuses, with 403 and the
code `preview_refused`: a `Host` other than 127.0.0.1:<port> and localhost:<port> (a page of another site that points
its own name at this machine), a POST or PATCH whose `Origin` is not one of those two, and an API request whose
`project` is outside the folder built for this run. The backend's own port is no way around it: each run signs with a
new random secret that only the preview and its backend hold.

The clock stands still at the moment of the examples, 2026-12-23T06:26:40Z, so what is running stays running and
every screenshot shows the same times. `?theme=light|dark` and `?lang=en|ja` on the page address choose the look.

Standard library only. Python 3.12 or newer, as the backend.
"""
from __future__ import annotations

import argparse
import dataclasses
import functools
import json
import os
import re
import secrets
import shutil
import signal
import sys
import tempfile
import threading
import urllib.error
import urllib.request
from datetime import datetime, timedelta, timezone
from http.server import BaseHTTPRequestHandler, ThreadingHTTPServer
from pathlib import Path
from typing import NamedTuple
from urllib.parse import parse_qs, urlsplit

HERE = Path(__file__).resolve().parent
ROOT = HERE.parent.parent
TESTS = ROOT / "tests"
FIXTURES = TESTS / "fixtures"
EXAMPLES = FIXTURES / "factory" / "api"
APP = "agent-harness-kit"
PREFIX = f"/apps/{APP}/api"
# The moment the factory examples describe (tests/test_factory_server.py has the same): T0 + 7200.
NOW = 1798000000.0 + 7200
TYPES = {".html": "text/html; charset=utf-8", ".mjs": "text/javascript; charset=utf-8", ".js": "text/javascript; charset=utf-8", ".css": "text/css; charset=utf-8", ".json": "application/json; charset=utf-8", ".map": "application/json"}
# What the dashboard lets the page change in an agent file (backend/kit.py FIELDS, and the edit's four).
AGENT_FIELDS = ("description", "model", "prompt", "tools", "allowedTools")
MAX_BODY_BYTES = 1024 * 1024
MAX_DEPTH = 20  # lists and objects inside each other in a body; the page sends a few
MAX_NAME_BYTES, MAX_PATH_BYTES = 255, 1023  # of one name in a path and of the whole: what macOS opens, and Linux takes no longer name
WRITES = ("POST", "PATCH")
_NAME = re.compile(r"[A-Za-z0-9][A-Za-z0-9._-]{0,99}\Z")
_ID = re.compile(r"[A-Za-z0-9_.-]{1,80}\Z")


def main() -> int:
    parser = argparse.ArgumentParser(description="Serve the app's page on made-up data, outside Kiro Crew.")
    parser.add_argument("--port", type=int, default=8765, help="the port on 127.0.0.1; 0 picks a free one (default 8765)")
    parser.add_argument("--home", help="build the made-up home and data in this folder (it must not exist yet) and keep them; without it, a temporary folder that is removed at the end")
    parser.add_argument("--pid-file", help="write the server's process id to this file at start and remove it at stop")
    parser.add_argument("--verbose", action="store_true", help="print one line per request")
    args = parser.parse_args()

    if args.home:
        base = Path(args.home).expanduser().absolute()  # not resolve(): the folder is named as given, so /tmp stays /tmp on macOS
        if base.exists():
            print(f"--home {base} exists already; name a folder that does not", file=sys.stderr)
            return 2
        base.mkdir(parents=True)
        keep = True
    else:
        base = Path(tempfile.mkdtemp(prefix="ahk-qa-preview-")).resolve()
        keep = False
    remove = lambda: shutil.rmtree(base, ignore_errors=True)  # noqa: E731

    home, data, project = base / "kiro", base / "data", base / "project-a"
    # Before any backend module is imported: where it reads and writes.
    os.environ["AHK_KIRO_HOME"] = str(home)
    os.environ["AHK_DATA_DIR"] = str(data)
    os.environ.pop("KIRO_HOME", None)
    sys.path[:0] = [str(ROOT / "backend"), str(TESTS)]
    import paths  # noqa: E402
    import server  # noqa: E402
    import signing  # noqa: E402

    if paths.kiro_home() != home or paths.app_data_dir() != data or paths.agents_dir() == Path.home() / ".kiro" / "agents":
        print("the backend did not take the made-up home; refusing to start", file=sys.stderr)
        return 2

    try:
        tracked = build_factory(data)
        build_home(home, project, tracked)
    except Exception:
        remove()
        raise

    secret = secrets.token_hex(32)  # of this run, and said nowhere: the one in tests/signing.py is public
    backend = server.Server(("127.0.0.1", 0), secret=secret, clock=lambda: NOW, alive=lambda _pid: True)
    version = json.loads((ROOT / "app.json").read_text(encoding="utf-8"))["version"]

    class Handler(Preview):
        backend_port = backend.server_address[1]
        agents_dir = home / "agents"
        folder = Path(os.path.realpath(base))
        max_path = paths.MAX_PATH_LENGTH
        page = (HERE / "index.html").read_text(encoding="utf-8").replace("{{VERSION}}", version).replace("{{PROJECT}}", str(project))
        sign = staticmethod(functools.partial(signing.gateway_headers, secret=secret))  # static: from Python 3.14 a partial on a class binds like a method
        verbose = args.verbose

    try:
        front = ThreadingHTTPServer(("127.0.0.1", args.port), Handler)
    except OSError as error:  # the port is taken, or cannot be listened on
        print(f"cannot listen on 127.0.0.1:{args.port}: {error.strerror or error}", file=sys.stderr)
        backend.server_close()
        remove()
        return 2
    front.daemon_threads = True
    threading.Thread(target=backend.serve_forever, name="ahk-backend", daemon=True).start()
    pid_file = Path(args.pid_file).expanduser() if args.pid_file else None
    if pid_file:
        pid_file.parent.mkdir(parents=True, exist_ok=True)
        pid_file.write_text(f"{os.getpid()}\n", encoding="utf-8")

    def stop(*_):
        threading.Thread(target=front.shutdown, daemon=True).start()

    signal.signal(signal.SIGTERM, stop)
    signal.signal(signal.SIGINT, stop)
    print(f"ready http://127.0.0.1:{front.server_address[1]}/ (home {home})", flush=True)
    try:
        front.serve_forever()
    finally:
        front.server_close()
        backend.shutdown()
        backend.server_close()
        if pid_file:
            pid_file.unlink(missing_ok=True)
        if not keep:
            remove()
    return 0


# --- the made-up home


def build_home(home: Path, project: Path, tracked: list) -> None:
    """The fixtures as a Kiro home, its clocks set around NOW, with a project folder beside it and usage rows, among
    them one for every stage run of the factory's requests and QA runs (`tracked`), so each has a cost."""
    from kiro_home import PROJECT_A, PROJECT_B, set_clocks

    shutil.copytree(FIXTURES / "agents", home / "agents")
    shutil.copytree(FIXTURES / "crew", home / "crew")
    set_clocks(home, NOW)
    # The fixtures name two projects under /tmp. The chats and the run of the first point at a folder of our own instead,
    # so that choosing it on the page narrows the views to something.
    (project / ".kiro" / "agents").mkdir(parents=True)
    (project / ".kiro" / "agents" / "review-helper.json").write_text(
        json.dumps({"name": "review-helper", "description": "Reads a pull request of this project and lists what a reviewer should look at first.", "model": "sonnet", "prompt": "You review pull requests of this project. Be brief.", "tools": ["fs_read", "grep", "glob"]}, indent=2) + "\n",
        encoding="utf-8",
    )
    project_b = project.parent / "project-b"
    (project_b / ".kiro" / "agents").mkdir(parents=True)
    swap = {PROJECT_A: str(project), PROJECT_B: str(project_b)}
    sessions = home / "crew" / "sessions"
    for path in sessions.glob("*.jsonl"):
        first, _, rest = path.read_text(encoding="utf-8").partition("\n")
        meta = json.loads(first)
        if meta.get("project") in swap:
            meta["project"] = swap[meta["project"]]
            stat = path.stat()
            path.write_text(json.dumps(meta) + "\n" + rest, encoding="utf-8")
            os.utime(path, (stat.st_atime, stat.st_mtime))  # the clocks set_clocks gave it
    for path in (home / "crew" / "subagents").glob("*/state.json"):
        state = json.loads(path.read_text(encoding="utf-8"))
        if state.get("cwd") in swap:
            state["cwd"] = swap[state["cwd"]]
            path.write_text(json.dumps(state), encoding="utf-8")
    write_usage(home, tracked)


def write_usage(home: Path, tracked: list) -> None:
    """Made-up usage rows over the last 90 days: dollars, credits, turns with tokens and no amount, and the rows of the
    factory's runs, found by the slot each run's `ref` names."""
    folder = home / "crew" / "usage" / "tokens"
    folder.mkdir(parents=True, exist_ok=True)
    days: dict[object, list[dict]] = {}

    def row(at: float, slot: str, surface: str, agent: str, model: str, tokens_in: int, tokens_out: int, cost: float = 0.0, credits: float = 0.0, cache_read: int = 0) -> None:
        when = datetime.fromtimestamp(at, timezone.utc)
        # Named by the machine's own day, as the backend reads them.
        days.setdefault(datetime.fromtimestamp(at).date(), []).append({"_type": "tokens", "ts": when.isoformat(), "slot": slot, "surface": surface, "agent": agent, "model": model, "input": tokens_in, "output": tokens_out, "cache_create": 0, "cache_read": cache_read, "cost": cost, "credits": credits})

    def ago(days_ago: int, hour: int) -> float:
        return NOW - days_ago * 86400 - (NOW % 86400) + hour * 3600 + 300

    # Today: the chat in a turn, the run under it, Kiro Crew's own title writer, and the finished run of a ghost agent.
    for hour, cost in ((1, 0.42), (3, 0.51), (5, 0.38)):
        row(ago(0, hour), "chat-1-100", "dashboard", "kirocrew", "claude-sonnet", 4200, 900, cost, cache_read=12000)
    row(ago(0, 4), "subagent:aaaa", "subagent", "ahk-developer", "claude-fable-5-1", 38000, 6400, 2.46, cache_read=90000)
    row(ago(0, 5), "subagent:aaaa", "subagent", "ahk-developer", "claude-fable-5-1", 21000, 4100, 1.82, cache_read=64000)
    row(ago(0, 2), "subagent:bbbb", "subagent", "ghost-agent", "claude-fable-5-1", 6000, 800, 0.31)
    row(ago(0, 1), "bg:chat_title", "background", "", "claude-sonnet", 300, 20, 0.004)
    # Yesterday: a turn with tokens and no amount (the backend estimates it), and credits for the note keeper.
    row(ago(1, 14), "chat-1-100", "dashboard", "kirocrew", "claude-sonnet", 3900, 700, 0.44)
    row(ago(1, 15), "subagent:aaaa", "subagent", "ahk-developer", "claude-fable-5-1", 17000, 2600, 0.0, cache_read=40000)
    row(ago(1, 16), "chat-3-300", "dashboard", "notes", "claude-sonnet", 2500, 600, credits=12)
    # Earlier in the week and the month: the helper of project B, the note keeper again.
    row(ago(3, 10), "chat-2-200", "dashboard", "my-helper", "claude-sonnet", 8000, 1200, 0.93)
    row(ago(6, 10), "chat-2-200", "dashboard", "my-helper", "claude-sonnet", 5000, 900, 0.61)
    row(ago(12, 10), "chat-3-300", "dashboard", "notes", "claude-sonnet", 2200, 500, credits=9)
    row(ago(25, 10), "chat-1-100", "dashboard", "kirocrew", "claude-sonnet", 6100, 1400, 0.72)
    # Beyond 30 days, inside 90: so the three windows differ.
    row(ago(45, 10), "chat-2-200", "dashboard", "my-helper", "claude-opus", 12000, 3000, 2.1)
    row(ago(80, 10), "chat-1-100", "dashboard", "kirocrew", "claude-sonnet", 7000, 1500, 0.8)
    # The factory's runs: one answer each, priced by the model the run names. The QA run that stopped for its cost has the
    # amount its stop names, 10.42 US dollars, over its three runs.
    for one in tracked:
        priced = [run for run in one.runs if run.ref is not None]
        over_ceiling = getattr(one, "attention", None) is not None and one.attention.reason == "cost_ceiling" and one.folder.startswith("qa/")
        for index, run in enumerate(priced):
            opus = run.model == "opus"
            cost = 1.9 if opus else 0.55
            if over_ceiling:
                cost = 3.48 if index == 0 else 3.47
            row(run.started_at + 40, run.ref.slot, "subagent", run.role, "claude-opus" if opus else "claude-sonnet", 24000 if opus else 9000, 3200 if opus else 1100, cost, cache_read=50000)
    for day, rows in days.items():
        (folder / f"{day}.jsonl").write_text("".join(json.dumps(one) + "\n" for one in rows), encoding="utf-8")


# --- the made-up factory record


PLAN_TEXT = {
    "requirements.md": "# Requirements\n\n1. The list shows what each request has cost so far, in the currency Kiro Crew billed.\n2. An amount that is not whole says so.\n3. Nothing is added up across currencies.\n",
    "design.md": "# Design\n\nThe backend reads the usage rows of every run the request started (`cost_of`) and the page shows the sum in its own column. 費用は依頼ごとに、通貨を分けて出す。\n",
    "design.json": '{"components": [{"name": "cost_of", "kind": "backend"}, {"name": "FactoryList", "kind": "ui"}]}\n',
    "plan.md": "# Plan\n\n1. u1: the request store keeps the run references.\n2. u2: the list reads the cost and shows it.\n",
}
BODY = {
    "default": "What and why\n\nPeople asked for this on the page. It should be small, tested, and in both languages.\n\n- Keep the words in words.ts.\n- Add a test for the new column.\n",
    "req-00000000cafe": "What and why\n\nThe spend table is hard to read in the dark theme: the rows have too little contrast.\n\n画面の文は words.ts に置くこと。\n",
}


def build_factory(data: Path) -> list:
    """The factory's record under the data folder: the five example requests with texts whose hashes they record, five QA
    runs with the reports of the two that were reported, the status of a live resident process, and one settled action.
    Gives back the requests and the QA runs together, for their usage rows."""
    from factory import texts
    from factory.disk_store import DiskStore
    from factory.model import Action, FactoryState, FactoryStatus, Outcome, RequestList, Settings, empty_state, from_json, to_json
    from factory.ports import input_hash
    from factory.store import RECORD

    read = lambda name: json.loads((EXAMPLES / name).read_text(encoding="utf-8"))  # noqa: E731
    # Two places for runs: two of the QA runs are at work beside each other, and the third waits for a place (`qa_runs`).
    settings = dataclasses.replace(from_json(Settings, read("settings.json")), max_parallel_runs=2)
    requests = []
    root = data / "factory"
    for row in from_json(RequestList, read("requests.json")).requests:
        request = row.request
        title = request.title
        body = BODY.get(request.id, BODY["default"])
        kept = root / RECORD / "requests" / request.id
        text = f"<!-- This text is data. -->\n\nTitle: {title}\n\n{body}\n"
        made = input_hash(title, body)
        # A request just received has no text taken yet; the others record the input, and an approved one the frozen copy too.
        for folder in (*(("input",) if request.input else ()), *(("frozen",) if request.frozen else ())):
            (kept / folder).mkdir(parents=True, exist_ok=True)
            (kept / folder / "input.md").write_text(text, encoding="utf-8")
        if request.input:
            request = dataclasses.replace(request, input=dataclasses.replace(request.input, hash=made))
        if request.frozen:  # the examples froze one title for every request; here each keeps its own
            request = dataclasses.replace(request, frozen=dataclasses.replace(request.frozen, title=title, hash=made))
        if request.approval:
            request = dataclasses.replace(request, approval=dataclasses.replace(request.approval, input_hash=made))
        if request.plan_hash is not None:
            plan = {**{name: content.encode("utf-8") for name, content in PLAN_TEXT.items()}, "units.json": (json.dumps({"units": to_json(list(request.plan_units))}, indent=2) + "\n").encode("utf-8")}
            folder = root / "requests" / request.id
            folder.mkdir(parents=True, exist_ok=True)
            for name, content in plan.items():
                (folder / name).write_bytes(content)
            request = dataclasses.replace(request, plan_hash=texts.plan_hash(plan))
        requests.append(request)
    requests = with_runs(requests)
    runs = qa_runs()
    write_qa_record(root / RECORD / "qa", runs)
    status = dataclasses.replace(from_json(FactoryStatus, read("status.json")), last_tick=NOW - 12, inbox_pending=0)
    base = empty_state(settings)
    store = DiskStore(root)
    store.save(FactoryState(version=base.version, revision=store.load().revision + 1, settings=settings, requests=tuple(requests), status=status, cursor={"issues_since": "2026-12-23T04:26:40Z", "last_event_id": 9001}, qa_runs=runs))
    # The page request was asked for on the page and taken by the resident process: one settled action to show.
    store.post(Action("act-0000000000aa", "create", NOW - 7190, "owner-1", None, {"title": "Rename the dormant setting", "body": "What and why\n\nThe word is unclear."}))
    store.settle(Outcome("act-0000000000aa", NOW - 7180, True, "req-ba9876543210", "taken"))
    return [*requests, *runs]


def with_runs(requests: list) -> list:
    """Only the building example records its stage runs. The others that are past intake get copies of as many of them as
    their state has been through, each with a run id of its own, so every request has a cost on the list."""
    from factory.model import RunRef

    recorded = next((request.runs for request in requests if request.runs), ())
    # How far each state has come: the five stages up to the plan check, then the unit's stages.
    stages = {"awaiting_approval": 5, "needs_attention": 7, "done": len(recorded)}
    out = []
    for index, request in enumerate(requests):
        if not request.runs and request.state in stages:
            runs = tuple(
                dataclasses.replace(run, ref=RunRef("subagent", f"{index:02x}{run.ref.id[2:]}"), started_at=run.started_at + 7200 * index, ended_at=None if run.ended_at is None else run.ended_at + 7200 * index)
                for run in recorded[: stages[request.state]]
                if run.ref is not None
            )
            request = dataclasses.replace(request, runs=runs)
        out.append(request)
    return out


def qa_runs() -> tuple:
    """Five QA runs, each a state the machine can reach (tests/factory_sample.py): the pull request run reported READY, the
    tag run reported NOT-READY on its release stage, the page's run of a branch stopped for its cost, a run a maintainer's label
    asked for, in its first phase for a while (two stages finished, `qa_function` running for nine minutes), and the page's run of
    another branch, asked for last, whose `qa_security` runs while its `qa_function` waits for the label run's and its `qa_release`
    for a place (the settings give two). Each run's stage runs get subagent ids of their own, so each has a cost of its own."""
    import factory_sample as sample
    from factory.model import Event, QaSource, RunRef

    origin = f"qa:{sample.REPO}:label:12:9105"
    label = dataclasses.replace(
        sample.qa_run(sample.T0 + 1800),
        id=sample.qa_id(origin),
        source=QaSource("label", sample.REPO, 12, None, None, f"https://github.com/{sample.REPO}/pull/12", "maintainer", 9105, origin),
        head="9" * 40,
        title="Rename the dormant setting on the agents page",
        folder=f"qa/{sample.qa_id(origin)}",
        events=(Event(sample.T0 + 1800, "created", "person:maintainer", None, {"number": 12, "event_id": 9105, "at": "2026-12-23T04:56:40Z"}),),
    )
    origin = f"qa:{sample.REPO}:page:act-0000000000e3"
    waiting = dataclasses.replace(
        sample.qa_run(NOW - 400),
        id=sample.qa_id(origin),
        source=QaSource("page", sample.REPO, None, None, "fix/stage-timeout", f"https://github.com/{sample.REPO}/commit/{'a' * 40}", "page", None, origin),
        head="a" * 40,
        title="fix/stage-timeout",
        folder=f"qa/{sample.qa_id(origin)}",
        events=(Event(NOW - 400, "created", "person:page", None, {"action": "act-0000000000e3", "head": "a" * 40}),),
    )
    made = (
        sample.qa_to_reported(sample.qa_run()),
        sample.qa_to_reported(sample.qa_tag_run(), not_ready=("qa_release",)),
        sample.qa_stopped_for_cost(sample.qa_page_run()),
        sample.qa_half_done(label, NOW),
        sample.qa_waiting(waiting, NOW),
    )
    return tuple(
        dataclasses.replace(run, runs=tuple(dataclasses.replace(one, ref=RunRef("subagent", f"{0xa0 + index:02x}{one.ref.id[2:]}")) if one.ref is not None else one for one in run.runs))
        for index, run in enumerate(made)
    )


def write_qa_record(folder: Path, runs: tuple) -> None:
    """What the resident process keeps under `record/qa/<run id>/` and the page reads: the composed report of a reported run,
    and the text of its pull request or tag, each marked as data (`texts.qa_text` reads them back)."""
    from factory import runner

    for run in runs:
        kept = folder / run.id
        source = run.source
        kept.mkdir(parents=True, exist_ok=True)
        if source.pr_number is not None:
            (kept / "pr.md").write_text(runner.as_data(f"\nTitle: {run.title}\n\nWhat and why\n\nThe list shows what each request has cost so far, in the currency Kiro Crew billed. Nothing is added up across currencies.\n"), encoding="utf-8")
        elif source.tag is not None:
            (kept / "tag.md").write_text(runner.as_data(f"\nTag: {source.tag}\n\nRelease {source.tag}: the cost column, the QA page, and the fixes of the final reviews.\n"), encoding="utf-8")
        if run.state == "reported":
            (kept / "report.md").write_text(report_text(run), encoding="utf-8")


def report_text(run) -> str:
    """A reported run's report in the form the resident process composes it (`_qa_report` in backend/factory/resident.py):
    what it is of, the whole run's verdict and what it means, the table of the five stages, and each stage's report in a block of
    code. A stage is named as the report names it: its plain name from the model, then its id and its role."""
    import factory_sample as sample
    from factory.model import QA_STAGE_NAMES, STAGES

    settings = sample.SETTINGS
    source = run.source
    target = f"on pull request #{source.pr_number}" if source.pr_number is not None else f"on tag {source.tag}" if source.tag is not None else f"on {source.ref}"
    if source.pr_number is not None:
        again = f"After a fix, set the label `{settings.labels.qa_trigger}` on the pull request again (take it off first when it is still on) to check the new commit."
    elif source.tag is not None and settings.qa_tag_pattern:
        again = "After a fix, the next tag that fits the factory's pattern is checked by itself; or run QA on a commit from the factory's page."
    else:
        again = "After a fix, run QA on the new commit from the factory's page."
    means = f"READY: all five roles found this commit fit to release. NOT-READY: at least one did not; its findings are in its section below. {again} This is a report, not a review or an approval."
    title = {stage: f"{QA_STAGE_NAMES[stage]} ({stage}, {STAGES[stage]['role']})" for stage in QA_STAGE_NAMES}
    lines = ["Written by the Agent Harness Kit software factory.", f"Run: {run.id}/report/1", "", f"QA of {run.head} {target}.", f"Verdict: {run.verdict}", "", means, "", "| Stage | Verdict | Summary |", "|---|---|---|"]
    lines += [f"| {title[one.stage]} | {one.verdict} | {one.summary} |" for one in run.verdicts]
    for one in run.verdicts:
        finding = "| - | - | - | No finding. | - |" if one.verdict == "READY" else f"| 1 | Major | The change | {one.summary} | Fix it before the release. |"
        lines += ["", f"### {title[one.stage]}", "", "```", one.verdict, one.summary, "", "| # | Severity | Where | What | To do |", "|---|---|---|---|---|", finding, "", one.verdict, "```"]
    return "\n".join(lines) + "\n"


# --- the server in front


class Refusal(NamedTuple):
    """The answer to a request that goes no further."""

    status: int
    code: str
    message: str


def read_json(body: bytes) -> object:
    """The JSON of a body, or ValueError, also for one nested deeper than MAX_DEPTH. The limit is counted here because Python's
    own depends on the version: 3.14 follows 100,000 levels, and a file indented that deep takes gigabytes."""
    try:
        data = json.loads(body.decode("utf-8"))
    except RecursionError:
        raise ValueError("nested too deep") from None
    level = [data]
    for _ in range(MAX_DEPTH):
        level = [inner for one in level if isinstance(one, (dict, list)) for inner in (one.values() if isinstance(one, dict) else one)]
    if any(isinstance(one, (dict, list)) for one in level):
        raise ValueError("nested too deep")
    return data


def cannot_open(path: str) -> bool:
    """Whether no file can have this path, as it is written or with its links followed: a name in it or the whole is too long,
    or it is text without bytes. Judged by the text and not by asking the system, where Python 3.12 raises for such a path and
    later versions say that nothing is there."""

    def too_long(text: str) -> bool:
        written = text.encode("utf-8")
        return len(written) > MAX_PATH_BYTES or any(len(name) > MAX_NAME_BYTES for name in written.split(b"/"))

    try:
        return too_long(path) or too_long(os.path.realpath(path))
    except (OSError, ValueError):  # a NUL byte, or half of a surrogate pair
        return True


class Preview(BaseHTTPRequestHandler):
    """The page, its host files, the forwarder, and the stand-in for the dashboard's own routes, all behind one gate (`answer`)."""

    server_version = "ahk-qa-preview"
    backend_port: int
    agents_dir: Path
    folder: Path  # what was built for this run, its links followed: the only place a project may be
    max_path: int
    page: str
    sign: object
    verbose = False

    def log_message(self, format, *args):  # noqa: A002
        if self.verbose:
            super().log_message(format, *args)

    def do_GET(self):
        self.answer(self.get)

    def do_POST(self):
        self.answer(self.post)

    def do_PATCH(self):
        self.answer(self.patch)

    # --- the gate

    def answer(self, route) -> None:
        """Every request comes through here, and a route has its body only from here, so none is reached around the checks."""
        body, unread = self.body()  # read before anything is refused, so that the caller sees the answer and not a reset connection
        refusal = self.stranger() or unread or self.unfit(body)
        if refusal:
            return self.json(refusal.status, {"error": refusal.code, "message": refusal.message})
        route(body)

    def stranger(self) -> Refusal | None:
        """Who is asking: the preview's own page, or a program that names the preview as it is."""
        port = self.server.server_address[1]  # the one really listened on, also with --port 0
        own = (f"127.0.0.1:{port}", f"localhost:{port}")
        # HTTP/0.9 has no headers; Python 3.14 then gives a plain dict, without `get_all`.
        hosts = [] if self.request_version == "HTTP/0.9" else self.headers.get_all("Host", [])
        if len(hosts) != 1 or hosts[0] not in own:
            return Refusal(403, "preview_refused", f"this preview answers only as {own[0]} or {own[1]}; open http://{own[0]}/")
        origins = self.headers.get_all("Origin", [])
        if self.command in WRITES and origins and (len(origins) != 1 or origins[0] not in [f"http://{host}" for host in own]):
            return Refusal(403, "preview_refused", f"this preview takes a change only from its own page; open http://{own[0]}/")
        return None

    def unfit(self, body: bytes) -> Refusal | None:
        """What the backend is asked for. The query and the body are read here as the backend reads them (`_handle` and
        `_object` in backend/server.py), so that it finds no `project` or `path` that was not looked at here."""
        if not self.path.startswith(PREFIX + "/"):
            return None
        target = self.target()
        if not all("!" <= letter <= "~" for letter in target):  # cannot be sent on as it is
            return Refusal(400, "bad_request", "the address has a character that has to be percent-encoded")
        query = parse_qs(urlsplit(target).query, keep_blank_values=True)
        refusal = self.misnamed(query.get("project", []), query.get("path", []))
        if refusal or self.command not in WRITES:
            return refusal
        try:
            data = read_json(body)
        except ValueError:  # refused here, not left to the backend: it might follow a body this could not
            return Refusal(400, "bad_request", "the request is not JSON, or is nested too deep")
        return self.misnamed([data.get("project")], [data.get("path")]) if isinstance(data, dict) else None

    def misnamed(self, projects: list, files: list) -> Refusal | None:
        """The refusal of what one part of a request names: a `project` outside the folder of this run, or a `project` or `path`
        that no file can have. The backend looks for a `path` in the agents folder of the home and in the project's."""
        for project in projects:
            refusal = self.outside(project)
            if refusal:
                return refusal
        folders = [os.path.join(project, ".kiro", "agents") for project in projects if project]
        roots = [str(self.agents_dir), *folders[:1]]  # a second project is refused by the backend before it opens anything
        if any(map(cannot_open, folders)) or any(cannot_open(os.path.join(root, file)) for root in roots for file in files if isinstance(file, str)):
            return Refusal(400, "bad_request", "no file can have this project or path: it, or one name in it, is too long, or it has a character no name can hold")
        return None

    def outside(self, project: object) -> Refusal | None:
        """The refusal of a project that is not in the folder built for this run. The value itself is never changed: the
        backend finds a project's records by the path as it is written."""
        if project is None or project == "":
            return None
        if not isinstance(project, str) or len(project) > self.max_path or "\x00" in project:
            return Refusal(400, "bad_request", f"project is an absolute path of at most {self.max_path} characters")
        try:
            real = Path(os.path.realpath(project))
        except (OSError, ValueError):  # half of a surrogate pair, for one, is in no path
            return Refusal(400, "bad_request", "project is not a path this machine can read")
        if not real.is_relative_to(self.folder):
            return Refusal(403, "preview_refused", "this folder is outside the one this preview built; choose the sample project, or press Clear")
        return None

    # --- the routes

    def get(self, body: bytes) -> None:
        path = self.path.split("?", 1)[0]
        if path.startswith(PREFIX + "/"):
            return self.forward("GET", body)
        if path == "/":
            return self.send(200, self.page.encode("utf-8"), TYPES[".html"])
        if path == "/app.mjs":
            return self.file(ROOT / "ui" / "dist" / "index.mjs")
        if path == "/theme.css":
            return self.file(HERE / "theme.css")
        if path.startswith("/host/"):
            name = path[len("/host/") :]
            if "/" in name or not name or name.startswith("."):
                return self.send(404, b"not found\n", "text/plain")
            built = HERE / "dist" / name
            if not os.path.isfile(built):  # not built.is_file(), which in Python 3.12 raises for a name that is too long
                return self.send(404, b"the host modules are not built: run `npm run qa:build` in ui/\n", "text/plain")
            return self.file(built)
        if path == "/favicon.ico":
            return self.send(204, b"", "image/x-icon")
        if path == "/api/approvals":  # the dashboard's: the preview has no questions to answer
            return self.json(200, [])
        return self.send(404, b"not found\n", "text/plain")

    def post(self, body: bytes) -> None:
        path = self.path.split("?", 1)[0]
        if path.startswith(PREFIX + "/"):
            return self.forward("POST", body)
        if path == "/api/agents/templates":
            return self.new_agent(self.body_json(body))
        return self.json(404, {"error": "the preview has no dashboard for this route", "code": "not_found"})

    def patch(self, body: bytes) -> None:
        path = self.path.split("?", 1)[0]
        if path.startswith("/api/agents/detail/"):
            return self.change_agent(path[len("/api/agents/detail/") :], self.body_json(body))
        return self.json(404, {"error": "the preview has no dashboard for this route", "code": "not_found"})

    # --- the app's backend, through a signed forward

    def target(self) -> str:
        """What the backend is asked, as the gateway forwards it: /apps/<app>/api/<path> becomes /api/<path>."""
        return "/api" + self.path[len(PREFIX) :]

    def forward(self, method: str, body: bytes) -> None:
        target = self.target()
        headers = dict(self.sign(method, target, body, now=NOW))
        if method == "POST":
            headers["Content-Type"] = "application/json"
        request = urllib.request.Request(f"http://127.0.0.1:{self.backend_port}{target}", data=body if method == "POST" else None, method=method, headers=headers)
        try:
            with urllib.request.urlopen(request, timeout=30) as answer:
                self.send(answer.status, answer.read(), answer.headers.get("Content-Type", TYPES[".json"]))
        except urllib.error.HTTPError as error:
            with error:
                self.send(error.code, error.read(), error.headers.get("Content-Type", TYPES[".json"]))
        except OSError:
            self.json(502, {"error": "backend_unreachable", "message": "the preview could not reach the backend it started"})

    # --- the dashboard's own routes: what Kiro Crew would write into ~/.kiro/agents, written into the made-up home

    def new_agent(self, data: dict | None) -> None:
        name = data.get("name") if isinstance(data, dict) else None
        if not isinstance(name, str) or not _NAME.match(name) or ".." in name:
            return self.json(400, {"error": "the name is not one the dashboard takes", "code": "bad_request"})
        path = self.agents_dir / f"{name}.json"
        if path.exists():
            return self.json(409, {"error": "an agent of this name exists", "code": "name_taken"})
        description = data.get("description") if isinstance(data.get("description"), str) else ""
        content = self.agent_file({"name": name, "description": description, "prompt": "", "tools": []})
        if content is None:
            return self.json(400, {"error": "that was not accepted", "code": "bad_request"})
        path.write_bytes(content)
        self.json(200, {"ok": True, "name": name})

    def change_agent(self, name: str, data: dict | None) -> None:
        if not _NAME.match(name) or ".." in name or not isinstance(data, dict):
            return self.json(400, {"error": "that was not accepted", "code": "bad_request"})
        path = self.agents_dir / f"{name}.json"
        if not path.is_file():
            return self.json(404, {"error": "no agent of this name", "code": "not_found"})
        try:
            current = json.loads(path.read_text(encoding="utf-8"))
        except ValueError:
            return self.json(409, {"error": "the file cannot be read as an agent", "code": "agent_changed"})
        if not isinstance(current, dict):
            return self.json(409, {"error": "the file cannot be read as an agent", "code": "agent_changed"})
        for key in AGENT_FIELDS:
            if key in data:
                current[key] = data[key]
        content = self.agent_file(current)
        if content is None:
            return self.json(400, {"error": "that was not accepted", "code": "bad_request"})
        path.write_bytes(content)
        self.json(200, {"ok": True})

    @staticmethod
    def agent_file(definition: dict) -> bytes | None:
        """The bytes of a definition's file, or None for one that has none: nested too deep to be written out, with half of a
        surrogate pair in a text, or with a number JSON has no word for (NaN, or 1e999, which is read as infinity). Made whole
        before the file is opened, so a refused write leaves the file as it was."""
        try:
            return (json.dumps(definition, indent=2, ensure_ascii=False, allow_nan=False) + "\n").encode("utf-8")
        except (ValueError, RecursionError):
            return None

    # --- plumbing

    def body(self) -> tuple[bytes, Refusal | None]:
        """The request's body; or none of it, and the refusal of a length that is not taken."""
        length = self.headers.get("Content-Length") or "0"
        if not (length.isascii() and length.isdigit()) or len(length) > 12:  # as in backend/server.py
            unread = Refusal(400, "bad_request", "bad Content-Length")
        elif int(length) > MAX_BODY_BYTES:
            unread = Refusal(413, "too_large", "the request is too large")
        else:
            return self.rfile.read(int(length)), None
        self.close_connection = True  # what is left could not be taken for the next request
        return b"", unread

    @staticmethod
    def body_json(body: bytes) -> dict | None:
        try:
            data = read_json(body)
        except ValueError:
            return None
        return data if isinstance(data, dict) else None

    def file(self, path: Path) -> None:
        if not path.is_file():
            return self.send(404, b"not found\n", "text/plain")
        self.send(200, path.read_bytes(), TYPES.get(path.suffix, "application/octet-stream"))

    def json(self, status: int, data: object) -> None:
        self.send(status, json.dumps(data, ensure_ascii=False).encode("utf-8"), TYPES[".json"])

    def send(self, status: int, payload: bytes, content_type: str) -> None:
        self.send_response(status)
        self.send_header("Content-Type", content_type)
        self.send_header("Content-Length", str(len(payload)))
        self.send_header("Cache-Control", "no-store")
        self.end_headers()
        if payload:
            self.wfile.write(payload)


if __name__ == "__main__":
    sys.exit(main())
