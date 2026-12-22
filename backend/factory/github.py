"""GitHub for the resident process: `GitHubApi` (`ports.py`) over the `gh` command.

Every call starts `gh` with a list of arguments and no shell. Text people or
roles wrote (titles, bodies, comments) never is an argument: it goes to `gh` as
JSON on standard input. Reads and most writes are `gh api`; marking a pull
request ready and merging it are `gh pr`, the merge always with
`--match-head-commit`.

What GitHub answers is held to the port's types. An answer of another shape, a
`gh` that is missing, not signed in, refused or out of time is a `GitHubError`
with one line and no token in it. A write that broke off may have reached
GitHub: the caller looks with `find_pr` or `find_status_comment` before it
writes again, and `merge` looks by itself.

The token is `AHK_FACTORY_GITHUB_TOKEN` when set, else whatever login the
machine's `gh` has; `token_source()` says which. Needs `gh` 2.48 or newer (`gh api
--slurp`) and the standard library only.
"""
from __future__ import annotations

import contextlib
import json
import math
import os
import re
import subprocess
import time
from collections.abc import Callable, Iterator, Mapping
from datetime import datetime, timezone
from pathlib import Path
from typing import Any
from urllib.parse import quote

from .model import _REPO, _SHA, MERGE_METHODS, REQUEST_STATES, Labels, Malformed, _matches
from .ports import (
    ACTOR_TYPES,
    STATUS_COMMENT_MARK,
    BranchProtection,
    CheckResult,
    GitHubApi,
    GitHubError,
    IssueInput,
    LabelEvent,
    MergeResult,
    PullRequestRef,
    WriteBudget,
    WriteDeferred,
    _positive,
    approval_at_or_after,
    input_hash,
)

TOKEN_VARIABLE = "AHK_FACTORY_GITHUB_TOKEN"
CALL_SECONDS = 60  # one `gh` call, all its pages
MAX_TITLE = 256  # GitHub refuses a longer pull request title
MAX_BODY = 65536  # and a longer body or comment
CUT = "\n\n(Cut here: the text is longer than GitHub takes.)"
MERGE_QUEUE = (  # only GraphQL says it for rulesets and branch protection alike
    "query($owner: String!, $name: String!, $number: Int!) "
    "{ repository(owner: $owner, name: $name) { pullRequest(number: $number) { isMergeQueueEnabled } } }"
)
NOT_SIGNED_IN = 4  # `gh help exit-codes`: the command needs a login
_TOKENS = re.compile(r"\b(?:gh[a-z]_|github_pat_)[A-Za-z0-9_]+")
_HTTP_STATUS = re.compile(r"\(HTTP (\d{3})\)")

Answer = tuple[int, bytes, bytes]  # exit status, standard output, standard error
Runner = Callable[[list[str], bytes, dict[str, str]], Answer]


class _Refused(GitHubError):
    """`gh` ran and said no. `status` is the HTTP status when it named one, `code` its exit status."""

    def __init__(self, message: str, status: int | None, code: int):
        super().__init__(message)
        self.status = status
        self.code = code


class _NoGh(GitHubError):
    """There is no `gh` to start."""


def run_gh(args: list[str], stdin: bytes, env: dict[str, str]) -> Answer:
    """Start `gh` with these arguments: a list, so no shell reads them."""
    try:
        done = subprocess.run(["gh", *args], input=stdin, env=env, capture_output=True, timeout=CALL_SECONDS, check=False)
    except subprocess.TimeoutExpired:
        raise GitHubError(f"gh {args[0]}: no answer in {CALL_SECONDS} seconds") from None
    except OSError as error:
        raise _NoGh(f"gh could not be started: {error.strerror or type(error).__name__}") from None
    return done.returncode, done.stdout, done.stderr


class GitHub(GitHubApi):
    """The port over `gh`, for one repository. `clock` and `run` are what the tests replace."""

    def __init__(
        self,
        repo: str,
        labels: Labels | None = None,
        per_hour: int = 60,
        clock: Callable[[], float] = time.time,
        run: Runner = run_gh,
        environ: Mapping[str, str] | None = None,
    ):
        _matches(repo, _REPO, "repo")
        self.repo = repo
        self.labels = labels or Labels()
        self.budget = WriteBudget(per_hour)
        self._clock = clock
        self._run = run
        self._login: str | None = None
        env = dict(os.environ if environ is None else environ)
        token = env.pop(TOKEN_VARIABLE, "").strip()
        self._own_token = bool(token)
        if token:
            env["GH_TOKEN"] = token
        self._secrets = [env[name] for name in ("GH_TOKEN", "GITHUB_TOKEN") if env.get(name)]  # only to blank them in errors
        for name in ("GH_DEBUG", "DEBUG", "GH_REPO", "GH_FORCE_TTY", "CLICOLOR_FORCE"):  # they change what gh prints or where it looks
            env.pop(name, None)
        env.update(GH_HOST="github.com", GH_PROMPT_DISABLED="1", GH_NO_UPDATE_NOTIFIER="1", NO_COLOR="1")
        self._env = env

    # --- who is asking

    def token_source(self) -> str:
        """One of `model.TOKEN_SOURCES`: `env` for the variable, `gh` for the machine's login, `none` for neither.

        It says where the token comes from, not that GitHub takes it: a refused token shows as the error of a read.
        """
        if self._own_token:
            return "env"
        try:
            self._own_login()
        except _NoGh:
            return "none"
        except _Refused as error:
            return "none" if error.code == NOT_SIGNED_IN else "gh"
        except GitHubError:
            pass  # no answer from GitHub this time; gh had a login to try with
        return "gh"

    def _own_login(self) -> str:
        """The login the factory writes as."""
        if self._login is None:
            user = self._api("GET", "user")
            with _shape("user"):
                self._login = str(user["login"])
        return self._login

    # --- reads

    def trigger_events(self, since: float) -> list[LabelEvent]:
        """Reads the open issues that carry the trigger label now, then the timeline of each."""
        query = f"state=open&labels={quote(self.labels.trigger, safe='')}"
        if since >= 1:  # setting a label updates the issue, so one that was not updated since has no new event
            query += f"&since={datetime.fromtimestamp(math.floor(since), timezone.utc):%Y-%m-%dT%H:%M:%SZ}"
        found: list[LabelEvent] = []
        permissions: dict[str, str] = {}
        for issue in self._list(f"repos/{self.repo}/issues?{query}"):
            with _shape("issues"):
                number, is_pull_request = issue["number"], "pull_request" in issue
            if is_pull_request:  # GitHub lists pull requests as issues
                continue
            for entry in self._label_entries(number, self.labels.trigger):
                if entry["event"] == "labeled" and _epoch(entry) > since:
                    found.append(self._label_event(number, self.labels.trigger, entry, permissions))
        return sorted(found, key=lambda event: (event.at, event.event_id))

    def approval_event(self, issue: int, since: float) -> LabelEvent | None:
        return self._standing_event(issue, self.labels.approve, lambda at: approval_at_or_after(at, since))

    def stop_event(self, issue: int, since: float) -> LabelEvent | None:
        return self._standing_event(issue, self.labels.stop, lambda at: at > since)

    def _standing_event(self, issue: int, label: str, counts: Callable[[float], bool]) -> LabelEvent | None:
        """The event that put `label` on the issue as it is now, when that event counts.

        A label that was taken off again says nothing. So a person who puts it back is the one who set it, and a
        label set by someone without the permission does not hide the maintainer who takes it off and sets it again.
        """
        _positive(issue, "issue")
        standing = None
        for entry in self._label_entries(issue, label):
            if entry["event"] == "unlabeled":
                standing = None
            elif standing is None and counts(_epoch(entry)):
                standing = entry
        return None if standing is None else self._label_event(issue, label, standing, {})

    def _label_entries(self, issue: int, label: str) -> list[dict[str, Any]]:
        """The `labeled` and `unlabeled` entries of one label on an issue's timeline, oldest first."""
        entries = self._list(f"repos/{self.repo}/issues/{issue}/timeline")
        with _shape("timeline"):
            mine = [
                entry
                for entry in entries
                if entry.get("event") in ("labeled", "unlabeled") and _same((entry.get("label") or {}).get("name"), label)
            ]
            return sorted(mine, key=_epoch)  # stable: entries of the same second stay in GitHub's order

    def _label_event(self, issue: int, label: str, entry: dict[str, Any], permissions: dict[str, str]) -> LabelEvent:
        with _shape("timeline"):
            actor = entry.get("actor") or {"login": "ghost", "type": "User"}  # an account that is gone: GitHub shows it as ghost
            login = actor["login"]
        if entry.get("actor") is None:
            permission = "none"
        else:
            if login not in permissions:
                permissions[login] = self._permission(login)
            permission = permissions[login]
        with _shape("timeline"):
            kind = actor["type"] if actor["type"] in ACTOR_TYPES else "Bot"  # a type this code does not know is not a person
            return LabelEvent(issue, label, login, kind, permission, _epoch(entry), entry["id"])

    def _permission(self, login: str) -> str:
        """What the account may do on the repository now. GitHub's `permission` decides; `role_name` only tells maintain from
        write and triage from read, so a custom role with a big name gets nothing by it."""
        try:
            answer = self._api("GET", f"repos/{self.repo}/collaborators/{quote(login, safe='')}/permission")
        except _Refused as error:
            if error.status == 404:  # not an account any more
                return "none"
            raise
        with _shape("permission"):
            base, role = answer["permission"], answer.get("role_name")
            if (base, role) in (("write", "maintain"), ("read", "triage")):
                return role
            return base

    def issue_input(self, issue: int) -> IssueInput:
        _positive(issue, "issue")
        found = self._api("GET", f"repos/{self.repo}/issues/{issue}")
        with _shape(f"issue {issue}"):
            if "pull_request" in found:
                raise GitHubError(f"{issue} is a pull request, not an issue")
            if found["number"] != issue or not _same(found["repository_url"].partition("/repos/")[2], self.repo):
                raise GitHubError(f"issue {issue} is not in {self.repo} any more")  # GitHub answers a moved issue from its new place
            title, body = found["title"], found["body"] or ""
            return IssueInput(issue, title, body, input_hash(title, body), found["html_url"], self._clock())

    def checks(self, head: str) -> CheckResult:
        """Check runs, commit statuses and check suites of this head. Green needs every one of them to be a success.

        A skipped or neutral check did not fail and did not pass, so it leaves the head pending. The suites are read
        because a job that waits for another (`needs:`) has no check run yet: only its unfinished suite shows it.
        """
        _matches(head, _SHA, "head")
        commit = f"repos/{self.repo}/commits/{head}"
        runs = self._list(f"{commit}/check-runs?filter=latest", "check_runs")  # `latest`: a re-run replaces the run before it
        statuses = self._list(f"{commit}/status", "statuses")  # the newest of each context
        suites = self._list(f"{commit}/check-suites", "check_suites")
        with _shape("checks"):
            seen = [(run["name"], run["conclusion"] if run["status"] == "completed" else "pending") for run in runs]
            seen += [(status["context"], status["state"]) for status in statuses]
            failed = tuple(name[:200] for name, result in seen if result not in ("success", "pending", "skipped", "neutral"))
            # Every app with access to checks gets a suite; one without a run says nothing, unless it is GitHub Actions'.
            counted = [suite for suite in suites if suite["latest_check_runs_count"] or (suite["app"] or {}).get("slug") == "github-actions"]
            passed = all(result == "success" for _, result in seen) and all(suite["conclusion"] == "success" for suite in counted)
            result = "red" if failed else "green" if seen and passed else "pending"
            return CheckResult(head, result, len(seen), failed)

    def find_pr(self, branch: str) -> PullRequestRef | None:
        owner = self.repo.partition("/")[0]
        for found in self._list(f"repos/{self.repo}/pulls?state=open&head={quote(f'{owner}:{branch}', safe='')}"):
            with _shape("pulls"):
                head = found["head"]
                if head["ref"] == branch and _same((head["repo"] or {}).get("full_name"), self.repo):  # not a fork's branch of that name
                    return _pull_request(found)
        return None

    def pr(self, number: int) -> PullRequestRef:
        _positive(number, "number")
        found = self._api("GET", f"repos/{self.repo}/pulls/{number}")
        with _shape(f"pull request {number}"):
            return _pull_request(found)

    def find_status_comment(self, issue: int) -> int | None:
        _positive(issue, "issue")
        login = self._own_login()
        for comment in self._list(f"repos/{self.repo}/issues/{issue}/comments"):  # oldest first
            with _shape("comments"):
                if _same((comment["user"] or {}).get("login"), login) and (comment["body"] or "").startswith(STATUS_COMMENT_MARK):
                    return comment["id"]
        return None

    def default_branch_protection(self) -> BranchProtection:
        """What the rulesets and the branch's own protection say together.

        shortcut: the branch's own protection needs a token that may read administration. Without it only the rulesets
        count, and a branch protected the other way reads as unprotected: a warning too many, never one too few.
        """
        branch = self._default_branch()
        names: set[str] = set()
        force_push_blocked = False
        rules = self._list(f"repos/{self.repo}/rules/branches/{quote(branch, safe='')}")
        with _shape("rules"):
            for rule in rules:
                if rule["type"] == "non_fast_forward":
                    force_push_blocked = True
                elif rule["type"] == "required_status_checks":
                    names.update(check["context"] for check in rule["parameters"]["required_status_checks"])
        try:
            own = self._api("GET", f"repos/{self.repo}/branches/{quote(branch, safe='')}/protection")
        except _Refused as error:
            if error.status not in (403, 404) or "rate limit" in str(error):  # 404: no protection of its own; 403: this token may not look
                raise
            own = None
        with _shape("protection"):
            if own is not None:
                names.update((own.get("required_status_checks") or {}).get("contexts") or ())
                force_push_blocked = force_push_blocked or not own["allow_force_pushes"]["enabled"]
            return BranchProtection(branch, tuple(sorted(name[:200] for name in names)), force_push_blocked, self._clock())

    def _default_branch(self) -> str:
        found = self._api("GET", f"repos/{self.repo}")
        with _shape("repository"):
            return str(found["default_branch"])

    def writes_last_hour(self, now: float) -> int:
        return self.budget.used(now)

    # --- writes that move the state

    def create_pr(self, branch: str, title_path: str, body_path: str, draft: bool) -> PullRequestRef:
        """Opens it against the repository's default branch."""
        self._room("create_pr")
        text = {"title": _title(title_path), "body": _body(body_path)}
        made = self._write("create_pr", "POST", f"repos/{self.repo}/pulls", {**text, "head": branch, "base": self._default_branch(), "draft": draft})
        with _shape("the new pull request"):
            return _pull_request(made)

    def edit_pr(self, number: int, title_path: str, body_path: str) -> PullRequestRef:
        _positive(number, "number")
        self._room("edit_pr")
        made = self._write("edit_pr", "PATCH", f"repos/{self.repo}/pulls/{number}", {"title": _title(title_path), "body": _body(body_path)})
        with _shape(f"pull request {number}"):
            return _pull_request(made)

    def mark_ready(self, number: int) -> PullRequestRef:
        _positive(number, "number")
        self._take("mark_ready")
        self._gh(["pr", "ready", str(number), "--repo", self.repo])
        return self.pr(number)

    def merge(self, number: int, head: str, method: str) -> MergeResult:
        """Merges this head or nothing; one that is already merged at this head is `merged`.

        A base branch with a merge queue is `not_mergeable`: there `gh` queues the pull request, or sets it to merge by
        itself later, and by then its head may be another.
        """
        if method not in MERGE_METHODS:
            raise Malformed(f"method is one of {', '.join(MERGE_METHODS)}")
        _matches(head, _SHA, "head")
        before = self.pr(number)
        if before.head != head:
            return MergeResult(number, "other_head", None)
        if before.merged_sha is not None:
            return MergeResult(number, "merged", before.merged_sha)
        if self._has_merge_queue(number):
            return MergeResult(number, "not_mergeable", None)
        self._take("merge")
        refusal = ""
        try:
            self._gh(["pr", "merge", str(number), "--repo", self.repo, f"--{method}", "--match-head-commit", head])
        except _Refused as error:
            refusal = str(error)
            about_this_merge = "is not mergeable" in refusal or "(mergePullRequest)" in refusal
            if not about_this_merge or "not accessible" in refusal:  # the network, the login, a permission, the rate limit
                raise
        after = self.pr(number)
        if after.head != head or "Head branch was modified" in refusal:
            return MergeResult(number, "other_head", None)
        if after.merged_sha is not None:
            return MergeResult(number, "merged", after.merged_sha)
        if refusal:
            return MergeResult(number, "not_mergeable", None)
        raise GitHubError(f"pull request {number}: gh merged it and GitHub does not show it yet")  # the next call reads it

    def _has_merge_queue(self, number: int) -> bool:
        owner, _, name = self.repo.partition("/")
        found = self._api("POST", "graphql", {"query": MERGE_QUEUE, "variables": {"owner": owner, "name": name, "number": number}})  # a read
        with _shape("merge queue"):
            return bool(found["data"]["repository"]["pullRequest"]["isMergeQueueEnabled"])

    # --- mirrors

    def ensure_labels(self, labels: Labels) -> None:
        """One write per missing label. When the budget ends in between, the next call goes on with the rest."""
        with _shape("labels"):
            known = {label["name"].casefold() for label in self._list(f"repos/{self.repo}/labels")}  # GitHub ignores case in label names
        wanted = {
            labels.trigger: ("1d76db", "Start a factory request from this issue"),
            labels.approve: ("0e8a16", "Approve the plan the factory made for this issue"),
            labels.stop: ("b60205", "Cancel the factory request of this issue"),
        }
        for state in REQUEST_STATES:
            wanted.setdefault(labels.of_state(state), ("ededed", "Set by the factory: where the request is"))
        for name, (color, description) in wanted.items():
            if name.casefold() not in known:
                self._write("ensure_labels", "POST", f"repos/{self.repo}/labels", {"name": name, "color": color, "description": description})

    def set_state_label(self, issue: int, label: str) -> None:
        """The labels people set (trigger, approve, stop) stay, also when they start with the prefix."""
        _positive(issue, "issue")
        keep = {name.casefold() for name in (label, self.labels.trigger, self.labels.approve, self.labels.stop)}
        with _shape("labels"):
            names = [one["name"] for one in self._list(f"repos/{self.repo}/issues/{issue}/labels")]
            old = [name for name in names if name.casefold().startswith(self.labels.state_prefix.casefold()) and name.casefold() not in keep]
        self._room("set_state_label", len(old) + 1)
        for name in old:
            self.remove_label(issue, name)
        self._write("set_state_label", "POST", f"repos/{self.repo}/issues/{issue}/labels", {"labels": [label]})

    def remove_label(self, issue: int, label: str) -> None:
        _positive(issue, "issue")
        try:
            self._write("remove_label", "DELETE", f"repos/{self.repo}/issues/{issue}/labels/{quote(label, safe='')}")
        except _Refused as error:
            if error.status != 404:  # it is not there: nothing to do
                raise

    def upsert_status_comment(self, issue: int, text_path: str, comment_id: int | None) -> int:
        """When someone deleted the comment, a new one takes its place."""
        _positive(issue, "issue")
        self._room("upsert_status_comment")
        text = {"body": _body(text_path, f"{STATUS_COMMENT_MARK}\n")}
        if comment_id is not None:
            _positive(comment_id, "comment_id")
            try:
                self._write("upsert_status_comment", "PATCH", f"repos/{self.repo}/issues/comments/{comment_id}", text)
                return comment_id
            except _Refused as error:
                if error.status != 404:
                    raise
        return self._comment("upsert_status_comment", issue, text)

    def final_report(self, issue: int, text_path: str) -> int:
        _positive(issue, "issue")
        self._room("final_report")
        return self._comment("final_report", issue, {"body": _body(text_path)})

    def _comment(self, what: str, issue: int, text: dict[str, str]) -> int:
        made = self._write(what, "POST", f"repos/{self.repo}/issues/{issue}/comments", text)
        with _shape("the new comment"):
            return int(made["id"])

    # --- the budget

    def _room(self, what: str, count: int = 1) -> None:
        """Defer before anything is written when `count` writes do not fit. More than an hour ever holds go one by one."""
        if self.budget.used(self._clock()) + min(count, self.budget.per_hour) > self.budget.per_hour:
            raise WriteDeferred(what)

    def _take(self, what: str) -> None:
        if not self.budget.take(self._clock()):
            raise WriteDeferred(what)

    # --- gh

    def _write(self, what: str, method: str, path: str, fields: dict[str, Any] | None = None) -> Any:
        """One write: counted first, so nothing is sent once the budget is spent."""
        self._take(what)
        return self._api(method, path, fields)

    def _api(self, method: str, path: str, fields: dict[str, Any] | None = None, pages: bool = False) -> Any:
        args = ["api", "--method", method, "--header", "X-GitHub-Api-Version: 2022-11-28"]
        if pages:
            args += ["--paginate", "--slurp"]
        if fields is not None:
            args += ["--input", "-"]
        out = self._gh([*args, path], b"" if fields is None else json.dumps(fields).encode("utf-8"))
        try:
            return json.loads(out) if out.strip() else None
        except ValueError:
            raise GitHubError(f"{method} {path}: the answer is not JSON") from None

    def _list(self, path: str, key: str | None = None) -> list[dict[str, Any]]:
        """Every item of every page; `key` names the list when a page is an object that holds one."""
        answer = self._api("GET", f"{path}{'&' if '?' in path else '?'}per_page=100", pages=True)
        with _shape(path.partition("?")[0]):
            items = [item for page in answer for item in (page if key is None else page[key])]
            if not all(isinstance(item, dict) for item in items):
                raise TypeError
            if key is not None and len(items) < max((page["total_count"] for page in answer), default=0):
                raise GitHubError(f"{path.partition('?')[0]}: GitHub gave {len(items)} items and says there are more")
            return items

    def _gh(self, args: list[str], stdin: bytes = b"") -> bytes:
        """What `gh` printed, or the reason it gives as one line without a token."""
        code, out, err = self._run(args, stdin, self._env)
        if code == 0:
            return out
        said = " ".join(err.decode("utf-8", "replace").split())
        status = _HTTP_STATUS.search(said)
        if code == NOT_SIGNED_IN:
            said = "gh is not signed in"
        for secret in self._secrets:
            said = said.replace(secret, "[token]")
        said = _TOKENS.sub("[token]", said)[:300] or f"exit status {code}"
        what = " ".join(args[:3]) if args[0] == "pr" else f"{args[2]} {args[-1]}"
        raise _Refused(f"{what}: {said}", int(status[1]) if status else None, code)


@contextlib.contextmanager
def _shape(what: str) -> Iterator[None]:
    """An answer that is not what the port expects is GitHub's error, not a crash of the caller."""
    try:
        yield
    except (KeyError, TypeError, AttributeError, IndexError, ValueError) as error:
        raise GitHubError(f"{what}: GitHub's answer has another shape ({type(error).__name__})") from None


def _pull_request(found: dict[str, Any]) -> PullRequestRef:
    merged_sha = None
    if found["merged_at"]:  # an open one has a `merge_commit_sha` too: GitHub's trial merge
        merged_sha = found["merge_commit_sha"]
        _matches(merged_sha, _SHA, "merge_commit_sha")
    return PullRequestRef(found["number"], found["html_url"], found["head"]["sha"], bool(found["draft"]), merged_sha)


def _epoch(entry: dict[str, Any]) -> float:
    with _shape("timeline"):
        return datetime.fromisoformat(entry["created_at"]).timestamp()


def _same(one: str | None, other: str) -> bool:
    """GitHub ignores case in repository names, logins and label names."""
    return isinstance(one, str) and one.casefold() == other.casefold()


def _text_of(path: str) -> str:
    return Path(path).read_bytes().decode("utf-8", "replace")  # bytes: line breaks go out as they are in the file


def _title(path: str) -> str:
    """A title file as one line: GitHub's titles have no line breaks."""
    title = " ".join(_text_of(path).split())
    return title if len(title) <= MAX_TITLE else f"{title[: MAX_TITLE - 1]}…"


def _body(path: str, first: str = "") -> str:
    body = first + _text_of(path)
    return body if len(body) <= MAX_BODY else body[: MAX_BODY - len(CUT)] + CUT
