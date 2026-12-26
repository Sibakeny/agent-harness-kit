"""Backend for Agent Harness Kit, a Kiro Crew app.

Kiro Crew starts this from the manifest's backend section and reaches it through
its own proxy: a page asks for `/apps/agent-harness-kit/api/<path>` and the
gateway forwards it here as `/api/<path>`, signed.

    GET  /health                  for Kiro Crew's health check; no signature
    GET  /api/status              the app and its version
    GET  /api/agents              ?project=<folder>: every agent, with its activity
    GET  /api/agents/detail       ?path=<file>[&project=<folder>]: one definition, whole, with its version
    POST /api/agents/edit         {path, version, changes[, project]}: change description, model, prompt or tools
    GET  /api/tags                the tags this app keeps
    POST /api/tags                {name, tags}: replace one agent's tags
    GET  /api/activity            ?project=<folder>&since=<iso or epoch>&show=<recent|all>: the live picture
    GET  /api/spend               ?days=<7|30|90>[&project=<folder>]: what each agent cost
    GET  /api/kit                 the kit's eleven agents and their state here
    GET  /api/kit/plan            ?names=<a,b,c>: what installing those would write
    POST /api/kit/prepare         {names, overwrite}: what the page then asks the dashboard to save
    GET  /api/settings            {dormant_days}
    POST /api/settings            {dormant_days}

    The software factory (`docs/factory.md`, section 12; the answers are the types of `factory/model.py`):
    GET  /api/factory/requests          every request, with its cost and what is at work
    POST /api/factory/requests          {title, body[, repo]}: ask for a new one
    GET  /api/factory/requests/detail   ?id=<request>: one request, whole
    GET  /api/factory/requests/text     ?id=<request>&of=<plan|input>: the full text, checked against its recorded hash
    POST /api/factory/requests/approve  {id, plan_hash}: approve the plan the page was showing
    POST /api/factory/requests/resume   {id}
    POST /api/factory/requests/cancel   {id}
    GET  /api/factory/settings          the factory's settings
    POST /api/factory/settings          the fields that change
    GET  /api/factory/status            whether the resident process runs, and what it warns of
    GET  /api/factory/actions           the person's presses: waiting, and settled
    GET  /api/factory/qa                every QA run, with its cost and the stages at work (section 17)
    POST /api/factory/qa                {target}: run QA on a pull request, a tag, a branch or a commit
    GET  /api/factory/qa/detail         ?id=<run>: one QA run, whole
    GET  /api/factory/qa/text           ?id=<run>&of=<report|pr>: the report, or the pull request's or tag's text
    POST /api/factory/qa/cancel         {id}
    POST /api/factory/qa/resume         {id}

Every `/api/` request must carry the gateway's signature. Every route but
`/api/status` also needs the person's own dashboard session, to read as much
as to write: an agent, a cron or another app gets nothing through this backend.
The backend reads only `~/.kiro/agents`, a chosen project's `.kiro/agents`, and
Kiro Crew's own records. It writes an agent file of a chosen project when the
person saves an edit to it, and its own data folder. A file in `~/.kiro/agents`
is saved by the dashboard, which the page asks: Kiro Crew does not let an app's
backend write there.

One thing is written without the person asking: the run ledger (`ledger.py`),
a note in the app's own data folder of which agent ran as which subagent. A
timer writes it at start and every ten minutes, because Kiro Crew removes a
finished subagent's record after about an hour. No request writes it.

And one thing is done without a request: the starts the factory's resident
process asks for in the app's data folder (`factory/starter.py`), when a person
started it with `--start-with app`. Without that nothing is written, and
nothing is looked at but the sign that process gives (`starts/in-use.json`).
"""
from __future__ import annotations

import json
import os
import sys
import threading
import time
import traceback
from http import HTTPStatus
from http.server import BaseHTTPRequestHandler, ThreadingHTTPServer
from pathlib import Path
from urllib.parse import parse_qs, urlsplit

sys.path.insert(0, str(Path(__file__).resolve().parent))

import activity  # noqa: E402
import edits  # noqa: E402
import graph  # noqa: E402
import inventory  # noqa: E402
import kit  # noqa: E402
import ledger  # noqa: E402
import paths  # noqa: E402
import proxy_auth  # noqa: E402
import spend  # noqa: E402
import store  # noqa: E402

APP_NAME = os.environ.get("KIROCREW_APP_NAME", "agent-harness-kit")
VERSION = json.loads((Path(__file__).resolve().parent.parent / "app.json").read_text(encoding="utf-8"))["version"]
MAX_BODY_BYTES = 64 * 1024
MAX_QUERY_VALUE = 2048
LEDGER_SECONDS = 600.0
STARTS_SECONDS = 2.0
ROUTES = {
    "/api/status": "GET",
    "/api/agents": "GET",
    "/api/agents/detail": "GET",
    "/api/agents/edit": "POST",
    "/api/tags": ("GET", "POST"),
    "/api/activity": "GET",
    "/api/spend": "GET",
    "/api/kit": "GET",
    "/api/kit/plan": "GET",
    "/api/kit/prepare": "POST",
    "/api/settings": ("GET", "POST"),
    "/api/factory/requests": ("GET", "POST"),
    "/api/factory/requests/detail": "GET",
    "/api/factory/requests/text": "GET",
    "/api/factory/requests/approve": "POST",
    "/api/factory/requests/resume": "POST",
    "/api/factory/requests/cancel": "POST",
    "/api/factory/settings": ("GET", "POST"),
    "/api/factory/status": "GET",
    "/api/factory/actions": "GET",
    "/api/factory/qa": ("GET", "POST"),
    "/api/factory/qa/detail": "GET",
    "/api/factory/qa/text": "GET",
    "/api/factory/qa/cancel": "POST",
    "/api/factory/qa/resume": "POST",
}
FACTORY = "/api/factory/"
# What any caller Kiro Crew lets in may ask. Every other route is for the person at the dashboard
# alone: the answers hold agent prompts, chat titles, the start of tasks and folder names.
OPEN_ROUTES = frozenset({"/api/status"})


class Refused(Exception):
    """The answer to send instead of doing what was asked."""

    def __init__(self, status: int, code: str, message: str):
        super().__init__(message)
        self.status, self.code, self.message = status, code, message


class Handler(BaseHTTPRequestHandler):
    server_version = "agent-harness-kit"
    timeout = 30

    def do_GET(self):
        self._answer("GET")

    def do_POST(self):
        self._answer("POST")

    def _no_such_method(self):
        """Every other method gets the same JSON answer as a wrong method on a route, not the library's HTML page."""
        self._json(405, {"error": "method_not_allowed", "message": "method not allowed"})

    do_HEAD = do_PUT = do_PATCH = do_DELETE = do_OPTIONS = _no_such_method

    def send_error(self, code, message=None, explain=None):
        """What the library itself refuses (a method it has no name for, a request line too long) is JSON too.

        Its own page is HTML and repeats what was sent; this answer holds the status and nothing of the request.
        """
        self.close_connection = True
        if self.request_version == "HTTP/0.9":  # the request was not read as far as its version; the answer still has a status and headers
            self.request_version = "HTTP/1.0"
        if code == HTTPStatus.NOT_IMPLEMENTED:  # a method without a `do_` here: the same answer as the others
            return self._no_such_method()
        try:
            phrase = HTTPStatus(code).phrase
        except ValueError:
            phrase = "error"
        self._json(code, {"error": "bad_request" if code < 500 or code == HTTPStatus.HTTP_VERSION_NOT_SUPPORTED else "server_error", "message": phrase.lower()})

    def _answer(self, method: str) -> None:
        try:
            self._json(200, self._handle(method))
        except Refused as refused:
            self._json(refused.status, {"error": refused.code, "message": refused.message})
        except paths.EditInFile as error:
            self._json(400, {"error": "edit_in_file", "message": str(error)})
        except paths.HomeMoved as error:
            self._json(409, {"error": "kiro_home_moved", "message": str(error)})
        except paths.BadRequest as error:
            self._json(400, {"error": "bad_request", "message": str(error)})
        except paths.NotFound as error:
            self._json(404, {"error": "not_found", "message": str(error)})
        except paths.Conflict as error:
            self._json(409, {"error": "conflict", "message": str(error)})
        except OSError as error:
            self._json(500, {"error": "file_error", "message": error.strerror or "the file could not be read or written"})
        except Exception:  # anything unforeseen still gets an answer, never a dropped connection
            traceback.print_exc()  # and leaves a trace where Kiro Crew keeps the backend's output
            self._json(500, {"error": "server_error", "message": "the backend could not answer this request"})

    def _handle(self, method: str) -> dict:
        url = urlsplit(self.path)
        if url.path == "/health":
            return {"status": "ok", "app": APP_NAME}
        if not url.path.startswith("/api/"):
            raise Refused(404, "not_found", "not found")
        body = self._body()
        gateway: proxy_auth.Gateway = self.server.gateway
        if not gateway.forwarded(method, self.path, body, self.headers):
            raise Refused(401, "not_from_gateway", "this backend answers only requests Kiro Crew forwards")
        if url.path not in ROUTES:
            raise Refused(404, "not_found", "not found")
        allowed = ROUTES[url.path]
        if method != allowed and method not in allowed:
            raise Refused(405, "method_not_allowed", "method not allowed")
        person = ""
        if url.path not in OPEN_ROUTES:
            caller = gateway.principal(method, self.path, body, self.headers)
            if caller is None or caller.kind != proxy_auth.OWNER_SESSION:
                raise Refused(403, "person_only", "only the person at the dashboard can do this")
            person = caller.owner_id
        query = parse_qs(url.query, keep_blank_values=True)
        now = self.server.clock()

        if url.path == "/api/status":
            return {"app": APP_NAME, "version": VERSION}
        if url.path == "/api/agents":
            project = _project(query)
            return inventory.build(project, store.settings()["dormant_days"], now, self.server.alive)
        if url.path == "/api/agents/detail":
            return edits.detail(_one(query, "path"), _project(query))
        if url.path == "/api/agents/edit":
            data = _object(body)
            path, version, changes = data.get("path"), data.get("version"), data.get("changes")
            if not isinstance(path, str) or not path or not isinstance(version, str) or not isinstance(changes, dict):
                raise Refused(400, "bad_request", "path and version are text; changes is an object")
            return edits.apply(path, version, changes, _project_field(data))
        if url.path == "/api/tags":
            if method == "GET":
                return {"tags": store.tags()}
            data = _object(body)
            return {"tags": store.set_tags(data.get("name"), data.get("tags"))}
        if url.path == "/api/activity":
            return graph.build(_project(query), now, _since(query), self.server.alive, _show(query))
        if url.path == "/api/spend":
            return spend.build(_project(query), _days(query), now, self.server.alive)
        if url.path == "/api/kit":
            return {"agents": kit.status()}
        if url.path == "/api/kit/plan":
            names = [name for name in _one(query, "names").split(",") if name]
            return {"files": kit.plan(names)}
        if url.path == "/api/kit/prepare":
            data = _object(body)
            return kit.prepare(data.get("names"), data.get("overwrite", []))
        if url.path == "/api/settings":
            if method == "GET":
                return store.settings()
            return store.save_settings(_object(body).get("dormant_days"))
        if url.path.startswith(FACTORY):
            return self.server.factory(method, url.path.removeprefix(FACTORY), query, body, person, now)
        raise Refused(404, "not_found", "not found")

    def _body(self) -> bytes:
        length = self.headers.get("Content-Length")
        if length is None:
            return b""
        if not (length.isascii() and length.isdigit()) or len(length) > 12:  # a number of thousands of digits is not read as one
            raise Refused(400, "bad_request", "bad Content-Length")
        if int(length) > MAX_BODY_BYTES:
            raise Refused(413, "too_large", "the request is too large")
        return self.rfile.read(int(length))

    def _json(self, status: int, data: dict) -> None:
        # A record can hold half of a surrogate pair (a title cut inside an emoji). UTF-8 has no bytes for it;
        # it leaves as the JSON escape it came as.
        payload = json.dumps(data, ensure_ascii=False).encode("utf-8", "backslashreplace")
        self.send_response(status)
        self.send_header("Content-Type", "application/json; charset=utf-8")
        self.send_header("Content-Length", str(len(payload)))
        self.send_header("Cache-Control", "no-store")
        self.send_header("X-Content-Type-Options", "nosniff")
        self.end_headers()
        if self.command != "HEAD":  # an answer to HEAD has the headers of the answer and no body
            self.wfile.write(payload)

    def log_message(self, *args):
        pass


class Factory:
    """The factory's routes, over the state and the actions in `<app data>/factory/record`, and the texts beside it.

    Its modules are read at the first call: an app whose person has no factory starts as fast as it did without them.
    One of these is kept for the whole process, because the store remembers the state file it read last.
    """

    def __init__(self):
        self._store = None

    def __call__(self, method: str, route: str, query: dict[str, list[str]], body: bytes, person: str, now: float) -> dict:
        """The answer to one signed request of `person`, the `ownerId` of the signature: nothing the request says itself."""
        from factory import api, texts
        from factory.cost import cost_of
        from factory.disk_store import DiskStore
        from factory.model import to_json

        folder = paths.app_data_dir() / "factory"
        if self._store is None or self._store.root != folder:
            self._store = DiskStore(folder)
        kept = self._store
        try:
            if method == "POST":
                kind = {"requests": "create", "qa": "qa_create", "qa/cancel": "qa_cancel", "qa/resume": "qa_resume"}.get(route, route.rpartition("/")[2])  # approve, resume, cancel, settings
                answer = api.post_action(kept, kind, person, _object(body))
            elif route == "requests":
                answer = api.list_requests(kept, cost_of, now)
            elif route == "requests/detail":
                answer = api.detail(kept, folder, _one(query, "id"), cost_of, now)
            elif route == "requests/text":
                answer = texts.request_text(kept, folder, _one(query, "id"), _one(query, "of"))
            elif route == "qa":
                answer = api.list_qa(kept, cost_of, now)
            elif route == "qa/detail":
                answer = api.qa_detail(kept, folder, _one(query, "id"), cost_of, now)
            elif route == "qa/text":
                answer = texts.qa_text(kept, folder, _one(query, "id"), _one(query, "of"))
            elif route == "settings":
                answer = api.settings(kept)
            elif route == "status":
                answer = api.status(kept, now)
            else:
                answer = api.actions(kept)
        except api.Refused as refused:
            raise Refused(refused.status, refused.code, refused.message) from None
        return to_json(answer)


def _one(query: dict[str, list[str]], name: str) -> str:
    values = query.get(name, [])
    if len(values) != 1 or len(values[0]) > MAX_QUERY_VALUE:
        raise Refused(400, "bad_request", f"give one {name}")
    return values[0]


def _project(query: dict[str, list[str]]) -> str | None:
    """The project named in the query, checked, or None when none or an empty one is named."""
    values = query.get("project", [])
    if not values or values == [""]:
        return None
    project = _one(query, "project")
    paths.project_dir(project)
    return project


def _project_field(data: dict) -> str | None:
    project = data.get("project")
    if project is None or project == "":
        return None
    if not isinstance(project, str):
        raise Refused(400, "bad_request", "project is text")
    paths.project_dir(project)
    return project


def _since(query: dict[str, list[str]]) -> float | None:
    values = query.get("since", [])
    if not values or values == [""]:
        return None
    text = _one(query, "since")
    try:
        return float(text)
    except ValueError:
        pass
    when = activity.parse_time(text)
    if when is None:
        raise Refused(400, "bad_request", "since is an ISO 8601 time or epoch seconds")
    return when


def _show(query: dict[str, list[str]]) -> str:
    """Which nodes the picture carries: `recent` when nothing is asked, else exactly `recent` or `all`."""
    if "show" not in query:
        return "recent"
    show = _one(query, "show")
    if show not in graph.SHOWS:
        raise Refused(400, "bad_request", "show is 'recent' or 'all'")
    return show


def _days(query: dict[str, list[str]]) -> int:
    """How many days of spend are asked for: one of `spend.DAYS`, or the default when nothing is asked."""
    if "days" not in query:
        return spend.DEFAULT_DAYS
    text = _one(query, "days")
    if text not in {str(days) for days in spend.DAYS}:
        raise Refused(400, "bad_request", "days is 7, 30 or 90")
    return int(text)


def _object(body: bytes) -> dict:
    try:
        data = json.loads(body.decode("utf-8"))
    except (ValueError, RecursionError):  # nested deeper than this Python follows: not read either
        raise Refused(400, "bad_request", "the request is not JSON") from None
    if not isinstance(data, dict):
        raise Refused(400, "bad_request", "the request is not a JSON object")
    return data


class Server(ThreadingHTTPServer):
    """The listener, with the address-reuse flag bound to the platform.

    ``HTTPServer`` hardcodes ``allow_reuse_address = 1``. On POSIX that only
    waives TIME_WAIT, but on Windows ``SO_REUSEADDR`` also lets a socket bind a
    port that already has a LIVE listener, so a second copy of this backend
    would start successfully and the two would split incoming requests.
    Kiro Crew decides a port collision happened by seeing the child die on its
    initial bind, so that bind has to be allowed to fail.
    """

    allow_reuse_address = not sys.platform.startswith("win")
    daemon_threads = True
    request_queue_size = 128  # connections that may wait to be accepted; with the default of 5, a page that asks for much at once loses some

    def __init__(self, address, handler=Handler, *, secret: str = "", clock=time.time, alive=None, ledger_every: float | None = None, starts_every: float | None = None):
        """`ledger_every`: seconds between two writes of the run ledger; None (the default) starts no timer. `starts_every`: the same
        for looking after the starts the factory asks for."""
        if ledger_every is not None and (isinstance(ledger_every, bool) or not isinstance(ledger_every, (int, float)) or not ledger_every > 0):
            raise ValueError("ledger_every is a positive number of seconds, or None")
        super().__init__(address, handler)
        # Without a secret nothing can be signed, so every /api/ request is refused.
        self.gateway = proxy_auth.Gateway(secret, clock)
        self.clock = clock
        self.alive = alive or activity.pid_alive
        self.factory = Factory()
        self._ledger_stop = threading.Event()
        self.ledger_thread: threading.Thread | None = None
        if ledger_every is not None:
            self.ledger_thread = threading.Thread(target=self._keep_ledger, args=(float(ledger_every),), name="ahk-ledger", daemon=True)
            self.ledger_thread.start()
        self.starts_thread: threading.Thread | None = None
        if starts_every is not None:
            self.starts_thread = threading.Thread(target=self._keep_starts, args=(float(starts_every),), name="ahk-starts", daemon=True)
            self.starts_thread.start()

    def _keep_ledger(self, every: float) -> None:
        """Write the run ledger now, then every `every` seconds, until the server closes. Backups past their days go in the same round."""
        while not self._ledger_stop.is_set():
            try:
                store.drop_old_backups()
                ledger.sync(self.clock(), self.alive)
            except Exception as error:  # a full disk or a locked file must not end the timer: the next round tries again
                # Only the kind of failure is printed; never a path's content, a task or a name from the records.
                print(f"{APP_NAME}: the run ledger was not written ({type(error).__name__}); trying again in {every:g} s", file=sys.stderr, flush=True)
            if self._ledger_stop.wait(every):
                return

    def _keep_starts(self, every: float) -> None:
        """Do the starts the factory's resident process asks for, one round every `every` seconds, until the server closes."""
        starter, said = None, ""
        while not self._ledger_stop.wait(every):
            try:
                data = paths.app_data_dir()
                if starter is None and os.path.lexists(data / "factory" / "starts" / "in-use.json"):  # nobody else reads the factory's modules
                    from factory.starter import Starter
                    starter = Starter(data)
                if starter is not None:
                    starter.look()
                said = ""
            except Exception as error:  # noqa: BLE001 - whatever is in that folder must not end the rounds
                if said != type(error).__name__:  # once, not every round; and never what an error says
                    said = type(error).__name__
                    print(f"{APP_NAME}: the starts of the factory could not be looked at ({said})", file=sys.stderr, flush=True)

    def server_close(self) -> None:
        self._ledger_stop.set()
        for thread in (self.ledger_thread, self.starts_thread):
            if thread is not None and thread is not threading.current_thread():
                thread.join(timeout=5)
        super().server_close()


def main() -> None:
    port = int(os.environ.get("PORT", 9100))
    print(f"{APP_NAME} backend on port {port}")
    httpd = Server(("127.0.0.1", port), secret=os.environ.get("KIROCREW_PROXY_SECRET", ""), ledger_every=LEDGER_SECONDS, starts_every=STARTS_SECONDS)
    try:
        httpd.serve_forever()
    finally:
        httpd.server_close()


if __name__ == "__main__":
    main()
