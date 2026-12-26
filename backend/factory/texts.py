"""The whole text of a plan, or of the request itself, for the person who is about to approve it.

The roles keep the plan, and the resident process the rest, as files (`docs/factory.md`, section 6):

    requests/<id>/<PLAN_FILES>             the plan; its hash is `Request.plan_hash`
    record/requests/<id>/input/input.md    the title and body as they were read; their hash is `Request.input.hash`
    record/requests/<id>/frozen/...        the copies taken at the approval
    record/qa/<id>/report.md               a QA run's composed report (`qa_text`)
    record/qa/<id>/pr.md or tag.md         the text of the pull request, or of the tag, the run is of

A text is given out only when it is the one the request records. The files are read, hashed the way the resident
process hashes them, and compared with the hash in the state; a plan that is being written again, or was changed by
hand, is answered as `changed`, without its text. So `RequestText.hash` is always the hash of what the person reads,
and an approval that carries it is an approval of that text.

Only these files are read, under a folder named by an id the state holds. A link anywhere on the way, a pipe or a
folder in a file's place is not opened.
"""
from __future__ import annotations

import errno
import hashlib
import os
import stat
from collections.abc import Mapping
from pathlib import Path

import paths

from .api import Refused, _load, _qa_run, _request
from .model import QA_TEXTS, TEXTS, QaText, Request, RequestText
from .ports import input_hash
from .redact import seen
from .runner import as_data
from .store import RECORD, Store

# Everything an approval is of, in the order the hash takes it. The resident process hashes a plan with `plan_hash` too.
PLAN_FILES = ("requirements.md", "design.md", "design.json", "plan.md", "units.json")
MAX_BYTES = 1024 * 1024  # of all parts of one text together; an issue's body is at most a quarter of it


class _Unreadable(Exception):
    """The files are there and cannot be shown."""


def request_text(store: Store, root: Path, request_id: str, of: str) -> RequestText:
    """The plan or the input of a request, from its folder under `root`, the factory's own folder."""
    if of not in TEXTS:
        raise Refused(400, "bad_request", f"of is {' or '.join(TEXTS)}")
    request = _request(_load(store), request_id)
    taken = request.frozen or request.input
    recorded = request.plan_hash if of == "plan" else taken and taken.hash
    if recorded is None:
        return RequestText(request.id, of, "none", None, {})
    status = "changed"
    kept, roles = Path(RECORD, "requests", request.id), Path("requests", request.id)
    # The copies of the approval first: a role that runs after it could write over the plan. The last place of an input is that of
    # an earlier version, until the resident process has started once and taken it over.
    for folder in (kept / "frozen", *((roles,) if of == "plan" else (kept / "input", roles / "input"))):
        try:
            found = _plan(root, folder) if of == "plan" else _input(root, folder, taken.title)
        except _Unreadable:
            status = "unreadable"
            continue
        if found is not None and found[0] == recorded:
            return RequestText(request.id, of, "recorded", *found)
    return RequestText(request.id, of, status, None, {})


def qa_text(store: Store, root: Path, run_id: str, of: str) -> QaText:
    """The report of a QA run, or the text of the pull request or tag it is of, as the resident process kept it under `root`,
    with the characters a person would not see marked (`redact.seen`). These are the factory's own copies: `recorded`, `none`
    while there is no such file, `unreadable` when it is there and cannot be shown."""
    if of not in QA_TEXTS:
        raise Refused(400, "bad_request", f"of is {' or '.join(QA_TEXTS)}")
    run = _qa_run(_load(store), run_id)
    kept = Path(RECORD, "qa", run.id)
    try:
        if of == "report":
            content = _file(root, kept / "report.md", MAX_BYTES)
            return QaText(run.id, of, "none", {}) if content is None else QaText(run.id, of, "recorded", {"report": seen(_text(content))[0]})
        for name, head in (("pr.md", "\nTitle: "), ("tag.md", "\nTag: ")):
            content = _file(root, kept / name, MAX_BYTES)
            if content is None:
                continue
            _mark, _, rest = _text(content).removeprefix(as_data("")).partition(head)
            first, _, body = rest.partition("\n\n")
            body = body.removesuffix("\n")
            if name == "pr.md":
                return QaText(run.id, of, "recorded", {"title": seen(first)[0], "body": seen(body)[0]})
            return QaText(run.id, of, "recorded", {"message": seen(body)[0]})
    except _Unreadable:
        return QaText(run.id, of, "unreadable", {})
    return QaText(run.id, of, "none", {})


def plan_hash(files: Mapping[str, bytes]) -> str:
    """The hash of a plan: every file's name, length and bytes, so no two plans can be read as one."""
    whole = hashlib.sha256()
    for name in PLAN_FILES:
        whole.update(f"{name}\n{len(files[name])}\n".encode() + files[name])
    return whole.hexdigest()


def _plan(root: Path, folder: Path) -> tuple[str, dict[str, str]] | None:
    files, room = {}, MAX_BYTES
    for name in PLAN_FILES:
        content = _file(root, folder / name, room)
        if content is None:
            return None
        files[name] = content
        room -= len(content)
    return plan_hash(files), {name: _text(content) for name, content in files.items()}


def _input(root: Path, folder: Path, recorded_title: str) -> tuple[str, dict[str, str]] | None:
    """The title and the body out of `input.md`: a line that says the file is data, `Title: <title>`, and the body.

    None too when the title is not the recorded one. The hash is of both in a row and does not say where the title ends,
    so a file cut at another line would have the right hash and show the first line of the body as part of the title."""
    content = _file(root, folder / "input.md", MAX_BYTES)
    if content is None:
        return None
    _mark, _, rest = _text(content).partition("\nTitle: ")
    title, _, body = rest.partition("\n\n")
    body = body.removesuffix("\n")
    if " ".join(title.split()) != recorded_title:  # how the resident process records it
        return None
    return input_hash(title, body), {"title": title, "body": body}


def _text(content: bytes) -> str:
    try:
        return content.decode("utf-8")
    except UnicodeDecodeError:
        raise _Unreadable from None


def _file(root: Path, name: Path, room: int) -> bytes | None:
    """The bytes of one plain file, or None when there is none. `O_NONBLOCK`: opening a pipe would wait for its writer."""
    try:
        path = paths.inside(root, name)  # refuses a link at any step
        opened = os.open(path, os.O_RDONLY | getattr(os, "O_NOFOLLOW", 0) | getattr(os, "O_NONBLOCK", 0))
    except (paths.BadRequest, FileNotFoundError, NotADirectoryError):
        return None
    except OSError as error:
        if error.errno == errno.ELOOP:  # it became a link just now
            return None
        raise _Unreadable from error
    try:
        if not stat.S_ISREG(os.fstat(opened).st_mode):
            return None
        with os.fdopen(opened, "rb", closefd=False) as file:
            content = file.read(room + 1)
    except OSError as error:
        raise _Unreadable from error
    finally:
        os.close(opened)
    if len(content) > room:
        raise _Unreadable
    return content
