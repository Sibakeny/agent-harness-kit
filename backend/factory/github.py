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
import itertools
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

from .model import _REPO, _SHA, MERGE_METHODS, QA_LABEL_WORDS, REQUEST_STATES, Labels, Malformed, _matches, approval_at_or_after, check_qa_target
from .ports import (
    ACTOR_TYPES,
    STALE_AFTER,
    STATUS_COMMENT_MARK,
    BranchProtection,
    CheckResult,
    GitHubApi,
    GitHubError,
    IssueInput,
    LabelEvent,
    MergeResult,
    PullRequestOpening,
    PullRequestRef,
    PullRequestText,
    QaLabel,
    Resolved,
    TagText,
    WriteBudget,
    WriteDeferred,
    _positive,
    input_hash,
    pr_number_of,
    qa_comment_mark,
)
from .worktree import without_settings

TOKEN_VARIABLE = "AHK_FACTORY_GITHUB_TOKEN"
CALL_SECONDS = 60  # one `gh` call, all its pages
MAX_TITLE = 256  # GitHub refuses a longer pull request title
MAX_BODY = 65536  # and a longer body or comment
PASSING = ("success", "skipped", "neutral")  # the ends GitHub lets through a required check; `checks` wants a success among them
CUT = "\n\n(Cut here: the text is longer than GitHub takes.)"
MERGE_QUEUE = (  # only GraphQL says it for rulesets and branch protection alike
    "query($owner: String!, $name: String!, $number: Int!) "
    "{ repository(owner: $owner, name: $name) { pullRequest(number: $number) { isMergeQueueEnabled } } }"
)
NO_PERMISSION = "Resource not accessible by "  # GitHub's words when the token lacks a permission, with "personal access token" or "integration"
# What `gh` prints for the rulesets, and for the protection, of a private repository of a person on the free plan. Read from GitHub in
# December 2026. The answer for an organization's plan has not been seen.
NO_RULESETS = "gh: Upgrade to GitHub Pro or make this repository public to enable this feature. (HTTP 403)"
NOT_PROTECTED = "gh: Branch not protected (HTTP 404)"  # said to someone who may look; anyone else gets 403, or 404 "Not Found"
NOT_SIGNED_IN = 4  # `gh help exit-codes`: the command needs a login
_TOKENS = re.compile(r"\b(?:gh[a-z]_|github_pat_)[A-Za-z0-9_]+")
_HTTP_STATUS = re.compile(r"\(HTTP (\d{3})\)")

Answer = tuple[int, bytes, bytes]  # exit status, standard output, standard error
Runner = Callable[[list[str], bytes, dict[str, str]], Answer]


class _Refused(GitHubError):
    """`gh` ran and said no. `said` is all it said, `status` the HTTP status when it named one, `code` its exit status."""

    def __init__(self, what: str, said: str, status: int | None, code: int):
        super().__init__(f"{what}: {said}")
        self.said = said
        self.status = status
        self.code = code

    @property
    def no_permission(self) -> bool:
        """The token may not do this at all. The rate limit is a 403 too, and says something else."""
        return self.status == 403 and NO_PERMISSION in self.said


class _NoGh(GitHubError):
    """There is no `gh` to start."""


def run_gh(args: list[str], stdin: bytes, env: dict[str, str], folder: Path | None = None) -> Answer:
    """Start `gh` with these arguments, in this folder: a list, so no shell reads them."""
    try:
        done = subprocess.run(["gh", *args], input=stdin, env=env, cwd=folder, capture_output=True, timeout=CALL_SECONDS, check=False)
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
        given = os.environ if environ is None else environ
        token = given.get(TOKEN_VARIABLE, "").strip()
        env = without_settings(given)  # for a git that `gh` may start; the token is not in it
        self._own_token = bool(token)
        if token:
            env["GH_TOKEN"] = token
        self._secrets = [env[name] for name in ("GH_TOKEN", "GITHUB_TOKEN") if env.get(name)]  # only to blank them in errors
        for name in ("GH_DEBUG", "DEBUG", "GH_REPO", "GH_FORCE_TTY", "CLICOLOR_FORCE"):  # they change what gh prints or where it looks
            env.pop(name, None)
        env.update(GH_HOST="github.com", GH_PROMPT_DISABLED="1", GH_NO_UPDATE_NOTIFIER="1", NO_COLOR="1")
        self._env = env
        # What was read of the repository itself in this round: the default branch's name and the rules of a branch, which every
        # read of a head's checks and every look at a pull request would otherwise ask for again. None while no round is on.
        self._round: dict[Any, Any] | None = None

    def new_round(self) -> None:
        """A tick begins: from here to the next call, the default branch's name and the rules of a branch are read once and hold
        for every call of the round (`checks`, `up_to_date`, `find_pr`, `create_pr`, the protection). `default_branch` itself
        reads anew every time, and `merge` asks it right before the one write that goes into that branch. Without a round, as
        the tests of this class call it, every call reads them anew."""
        self._round = {}

    def _kept(self, key: Any, read: Callable[[], Any]) -> Any:
        """What `read` gives, read once in a round."""
        if self._round is None:
            return read()
        if key not in self._round:
            self._round[key] = read()
        return self._round[key]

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
                self._login = _name(user["login"])
        return self._login

    # --- reads

    def trigger_events(self, since: float) -> list[LabelEvent]:
        """Reads the open issues that carry the trigger label now, then the timeline of each."""
        query = f"state=open&labels={_part(self.labels.trigger)}"
        if since >= 1:  # setting a label updates the issue, so one that was not updated since has no new event
            query += f"&since={datetime.fromtimestamp(math.floor(since), timezone.utc):%Y-%m-%dT%H:%M:%SZ}"
        found: list[LabelEvent] = []
        permissions: dict[str, str] = {}
        for issue in self._list(f"repos/{self.repo}/issues?{query}"):
            with _shape("issues"):
                number, is_pull_request = issue["number"], "pull_request" in issue
            if is_pull_request:  # GitHub lists pull requests as issues
                continue
            event = self._standing_event(number, self.labels.trigger, lambda at: at > since, permissions)
            if event is not None:
                found.append(event)
        return sorted(found, key=lambda event: (event.at, event.event_id))

    def approval_event(self, issue: int, since: float) -> LabelEvent | None:
        return self._standing_event(issue, self.labels.approve, lambda at: approval_at_or_after(at, since), {})

    def stop_event(self, issue: int, since: float) -> LabelEvent | None:
        return self._standing_event(issue, self.labels.stop, lambda at: at > since, {})

    def _standing_event(self, issue: int, label: str, counts: Callable[[float], bool], permissions: dict[str, str]) -> LabelEvent | None:
        """The event that put `label` on the issue as it is now, when that event counts.

        A label that was taken off again says nothing. So whoever puts it back is the one who set it: a maintainer's name
        does not stay on a label someone else set again, and someone without the permission does not hide the maintainer
        who takes the label off and sets it. `permissions` holds what was read of each account in this call.
        """
        _positive(issue, "issue")
        entries = self._label_entries(issue, label)
        # The last entry says who set the label as it is now, also when it went off in between without an entry of its own.
        if not entries or entries[-1]["event"] == "unlabeled" or not counts(_epoch(entries[-1])):
            return None
        return self._label_event(issue, label, entries[-1], permissions)

    def _label_entries(self, issue: int, label: str) -> list[dict[str, Any]]:
        """The `labeled` and `unlabeled` entries of one label on an issue's timeline, oldest first."""
        entries = self._list(f"repos/{self.repo}/issues/{issue}/timeline")
        with _shape("timeline"):
            mine = [
                entry
                for entry in entries
                if entry.get("event") in ("labeled", "unlabeled") and _same((entry.get("label") or {}).get("name"), label)
            ]
            return sorted(mine, key=lambda entry: (_epoch(entry), entry["id"]))  # the id tells entries of the same second apart

    def _label_event(self, issue: int, label: str, entry: dict[str, Any], permissions: dict[str, str]) -> LabelEvent:
        with _shape("timeline"):
            actor = entry.get("actor") or {"login": "ghost", "type": "User"}  # an account that is gone: GitHub shows it as ghost
            login = _name(actor["login"])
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
            answer = self._api("GET", f"repos/{self.repo}/collaborators/{_part(login)}/permission")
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
        """Check runs, commit statuses and check suites of this head. Red when one failed. Green when all of this holds:

        - every check, status and suite ended as success, skipped or neutral, and at least one check or status is a success.
          The suites are read because a job that waits for another (`needs:`) has no check run yet: only its suite shows it;
        - when GitHub Actions has a suite here, one of its own jobs is a success, so that another app's green does not stand
          in for a workflow that was skipped whole. A job of its own without a suite is an answer that is not whole yet;
        - every check the default branch requires is there. Rulesets that cannot be read are an error, never "none required",
          but for a plan that has none.

        A fine-grained token cannot call the Checks API at all, so for a token that may not read the check runs `_from_actions`
        gives GitHub Actions' part of them. The checks of other apps are out of sight there, and so are the ones a job makes
        itself through the Checks API: one that fails does not make the head red, and one that is required keeps it pending.

        shortcut: with no required checks and no suite of GitHub Actions yet, another app's green is all there is to see.
        A required check in the repository's ruleset closes that.
        """
        _matches(head, _SHA, "head")
        commit = f"repos/{self.repo}/commits/{head}"
        found = None
        try:
            runs = self._list(f"{commit}/check-runs?filter=latest", "check_runs")  # `latest`: a re-run replaces the run before it
        except _Refused as error:
            if not error.no_permission:  # the rate limit and the like: the next call tries again
                raise
            runs, found = self._from_actions(head)
        statuses = self._list(f"{commit}/status", "statuses")  # the newest of each context
        suites = self._list(f"{commit}/check-suites", "check_suites") if found is None else found
        with _shape("checks"):
            seen = [(run["name"], run["conclusion"] if run["status"] == "completed" else "pending", _of_actions(run)) for run in runs]
            seen += [(status["context"], status["state"], False) for status in statuses]
            failed = tuple(name[:200] for name, result, _ in seen if result not in ("pending", *PASSING))
            # Every app with access to checks gets a suite; one without a run says nothing, unless it is GitHub Actions'.
            counted = [suite for suite in suites if suite["latest_check_runs_count"] or _of_actions(suite)]
            ended = all(result in PASSING for _, result, _ in seen) and all(suite["conclusion"] in PASSING for suite in counted)
            by_actions = any(_of_actions(suite) for suite in suites)
            whole = by_actions or not any(ours for _, _, ours in seen)
            passed = any(result == "success" and (ours or not by_actions) for _, result, ours in seen)
            names = {name for name, _, _ in seen}
        green = ended and whole and passed and self._branch_rules(self._default())[0] <= names
        with _shape("checks"):
            return CheckResult(head, "red" if failed else "green" if green else "pending", len(seen), failed)

    def _from_actions(self, head: str) -> tuple[list[dict[str, Any]], list[dict[str, Any]]]:
        """(check runs, check suites) of this head as GitHub Actions tells them: each job is a check run of the same name, and
        each workflow run a suite. So `checks` holds them to the same rules.

        A job's name is compared whole with a required check's, a matrix job's and a called workflow's (`caller / called`) too.
        A name that GitHub writes in another way here is not there, and the head stays pending.
        """
        actions = {"slug": "github-actions"}
        jobs: list[dict[str, Any]] = []
        suites: list[dict[str, Any]] = []
        for run in self._list(f"repos/{self.repo}/actions/runs?head_sha={head}", "workflow_runs"):
            with _shape("workflow runs"):
                if run["head_sha"] != head:
                    raise ValueError
                number, ended = int(run["id"]), run["conclusion"] if run["status"] == "completed" else None
            mine = self._list(f"repos/{self.repo}/actions/runs/{number}/jobs?filter=latest", "jobs")
            if not mine and ended == "success":  # a success of no job: the answer is not whole
                ended = None
            jobs += [{**job, "app": actions} for job in mine]
            suites.append({"conclusion": ended, "latest_check_runs_count": len(mine), "app": actions})
        return jobs, suites or [{"conclusion": None, "latest_check_runs_count": 0, "app": actions}]  # no run yet: one that has not ended

    def find_pr(self, branch: str) -> PullRequestRef | None:
        owner, known = self.repo.partition("/")[0], []
        for found in self._list(f"repos/{self.repo}/pulls?state=all&head={_part(f'{owner}:{branch}')}"):
            with _shape("pulls"):
                head = found["head"]
                ours = head["ref"] == branch and _same((head["repo"] or {}).get("full_name"), self.repo)  # not a fork's branch of that name
                if ours and found["base"]["ref"] == self._default():
                    known.append(_pull_request(found))
        return max((one for one in known if one.merged_sha is None), key=lambda one: (not one.closed, one.number), default=None)

    def up_to_date(self, head: str) -> bool:
        """The branch's newest commit is read first and compared by its name: a tag can have the branch's name."""
        _matches(head, _SHA, "head")
        branch = self._default()
        found = self._api("GET", f"repos/{self.repo}/branches/{_part(branch)}")
        with _shape("branch"):
            newest = found["commit"]["sha"]
            _matches(newest, _SHA, "commit.sha")
        compared = self._api("GET", f"repos/{self.repo}/compare/{newest}...{head}?per_page=1")
        with _shape("compare"):
            behind = compared["behind_by"]
            if isinstance(behind, bool) or not isinstance(behind, int) or (behind == 0) != (compared["status"] in ("ahead", "identical")):
                raise TypeError
            return behind == 0

    def pr(self, number: int) -> PullRequestRef:
        return self._pr_and_base(number)[0]

    def _pr_and_base(self, number: int) -> tuple[PullRequestRef, str]:
        _positive(number, "number")
        found = self._api("GET", f"repos/{self.repo}/pulls/{number}")
        with _shape(f"pull request {number}"):
            return _pull_request(found), _name(found["base"]["ref"])

    def find_status_comment(self, issue: int) -> int | None:
        return self._find_marked(issue, STATUS_COMMENT_MARK)

    def _find_marked(self, issue: int, mark: str) -> int | None:
        _positive(issue, "issue")
        login = self._own_login()
        for comment in self._list(f"repos/{self.repo}/issues/{issue}/comments"):  # oldest first
            with _shape("comments"):
                if _marked_by(comment, login, mark):
                    return comment["id"]
        return None

    # --- reads for QA

    def pull_request_openings(self, since: float) -> list[PullRequestOpening]:
        """Page by page, newest update first, until a pull request older than `since` less a second: all behind it are older."""
        found: list[PullRequestOpening] = []
        permissions: dict[str, str] = {}
        for page in itertools.count(1):
            pulls = self._api("GET", f"repos/{self.repo}/pulls?state=open&sort=updated&direction=desc&per_page=100&page={page}")
            with _shape("pulls"):
                if not isinstance(pulls, list):
                    raise TypeError
                updates = [_iso(one["updated_at"]) for one in pulls]
            older = False
            for one, updated in zip(pulls, updates):
                if updated < since - 1:
                    older = True
                    break
                with _shape("pulls"):
                    draft = bool(one["draft"])
                if not draft:
                    found.append(self._opening(one, updated, permissions))
            if older or len(pulls) < 100:
                break
        return sorted(found, key=lambda one: (one.at, one.number))

    def _opening(self, found: dict[str, Any], updated: float, permissions: dict[str, str]) -> PullRequestOpening:
        with _shape("pulls"):
            number, head, branch, url = int(found["number"]), found["head"]["sha"], _name(found["head"]["ref"]), _name(found["html_url"])
            title, created = (found["title"] or "")[:512], _iso(found["created_at"])
            login, kind = _author(found)
        entries = self._list(f"repos/{self.repo}/issues/{number}/timeline")
        with _shape("timeline"):
            openings = [entry for entry in entries if entry.get("event") in ("ready_for_review", "reopened")]
            event, event_id, at = (openings[-1]["event"], int(openings[-1]["id"]), _epoch(openings[-1])) if openings else ("open", None, created)
        permission = self._permission_of(found.get("user"), login, permissions)
        return PullRequestOpening(number, head, branch, url, title, login, kind, permission, event, event_id, at, updated)

    def qa_label_events(self, since: float) -> list[QaLabel]:
        """The open pull requests that carry the QA label, read as the issues they are to GitHub; the timeline of each by position."""
        query = f"state=open&labels={_part(self.labels.qa_trigger)}"
        if since >= 1:
            query += f"&since={datetime.fromtimestamp(math.floor(since), timezone.utc):%Y-%m-%dT%H:%M:%SZ}"
        found: list[QaLabel] = []
        permissions: dict[str, str] = {}
        for issue in self._list(f"repos/{self.repo}/issues?{query}"):
            with _shape("issues"):
                number, is_pull_request = int(issue["number"]), "pull_request" in issue
            if not is_pull_request:
                continue
            entries = self._list(f"repos/{self.repo}/issues/{number}/timeline")
            with _shape("timeline"):
                places = [
                    at for at, entry in enumerate(entries)
                    if entry.get("event") in ("labeled", "unlabeled") and _same((entry.get("label") or {}).get("name"), self.labels.qa_trigger)
                ]
                if not places or entries[places[-1]]["event"] == "unlabeled" or not _epoch(entries[places[-1]]) > since:
                    continue
                stale = any(entry.get("event") in STALE_AFTER for entry in entries[places[-1] + 1:])
            event = self._label_event(number, self.labels.qa_trigger, entries[places[-1]], permissions)
            pull = self._api("GET", f"repos/{self.repo}/pulls/{number}")
            with _shape(f"pull request {number}"):
                if pull["state"] != "open":
                    continue
                # A `committed` entry stands where the commit's own date puts it, and the pusher sets that date. On a fork, whose
                # author may push a backdated commit, the label is stale too once the fork was pushed to after it (the server's time).
                head_repo = pull["head"].get("repo") or {}
                if not _same(head_repo.get("full_name"), self.repo) and head_repo.get("pushed_at") is not None:
                    stale = stale or _iso(head_repo["pushed_at"]) > event.at
                found.append(QaLabel(event, pull["head"]["sha"], _name(pull["html_url"]), (pull["title"] or "")[:512], stale))
        return sorted(found, key=lambda one: (one.event.at, one.event.event_id))

    def pull_request_text(self, number: int) -> PullRequestText:
        _positive(number, "number")
        found = self._api("GET", f"repos/{self.repo}/pulls/{number}")
        with _shape(f"pull request {number}"):
            login, kind = _author(found)
            return PullRequestText(
                number, (found["title"] or "")[:512], (found["body"] or "")[:65536], login, kind, _name(found["base"]["ref"]), found["head"]["sha"],
                _name(found["html_url"]), bool(found["draft"]),
            )

    def tag_text(self, name: str) -> TagText:
        """`git/ref/tags/<name>`, then the tag object of an annotated tag (a tag of a tag included), else the commit's message."""
        check_qa_target(name)
        ref = self._api("GET", f"repos/{self.repo}/git/ref/tags/{_ref_part(name)}")
        with _shape("tag"):
            kind, sha = ref["object"]["type"], _name(ref["object"]["sha"])
        message = ""
        for _ in range(3):
            if kind != "tag":
                break
            tag = self._api("GET", f"repos/{self.repo}/git/tags/{_part(sha)}")
            with _shape("tag"):
                message, kind, sha = message or (tag["message"] or ""), tag["object"]["type"], _name(tag["object"]["sha"])
        if not message:
            commit = self._api("GET", f"repos/{self.repo}/commits/{_part(sha)}")
            with _shape("commit"):
                message = commit["commit"]["message"] or ""
        _matches(sha, _SHA, "the tag's commit")
        return TagText(name, sha, message[:65536], f"https://github.com/{self.repo}/commit/{sha}")

    def resolve(self, target: str, tags: Mapping[str, str]) -> Resolved | None:
        check_qa_target(target)
        number = pr_number_of(target)
        try:
            if number is not None:
                found = self._api("GET", f"repos/{self.repo}/pulls/{number}")
                with _shape(f"pull request {number}"):
                    return Resolved(found["head"]["sha"], number, None, None, _name(found["html_url"]))
            if target in tags:
                return Resolved(tags[target], None, target, None, f"https://github.com/{self.repo}/commit/{tags[target]}")
            found = self._api("GET", f"repos/{self.repo}/commits/{_ref_part(target)}")
            with _shape("commit"):
                return Resolved(found["sha"], None, None, target, _name(found["html_url"]))
        except _Refused as error:
            if error.status in (404, 422):  # no such pull request; no such branch or commit (422: a name GitHub cannot read as one)
                return None
            raise

    def _permission_of(self, user: Any, login: str, permissions: dict[str, str]) -> str:
        if user is None:
            return "none"
        if login not in permissions:
            permissions[login] = self._permission(login)
        return permissions[login]

    def default_branch_protection(self) -> BranchProtection:
        """What the rulesets and the branch's own protection say together.

        shortcut: whether the branch's own protection blocks force pushes takes a token that may read administration. Without
        one it is not known, so a branch protected only that way reads as unprotected: a warning too many, never one too few.
        """
        branch = self._default()
        names, force_push_blocked = self._branch_rules(branch)
        with _shape("protection"):
            return BranchProtection(branch, tuple(sorted(name[:200] for name in names)), force_push_blocked, self._clock())

    def _branch_rules(self, branch: str) -> tuple[set[str], bool]:
        """(the names of the required checks, whether force pushes are blocked).

        Any token that sees the repository may read the rulesets, so a refusal there is an error: "could not read" must not
        pass for "nothing is required". The one exception is `NO_RULESETS`, word for word: that repository cannot have a
        ruleset, so "none" is what is true of it.

        shortcut: GitHub's documents do not give those words. Any others, an organization's plan among them, stay an error
        until someone has read them from GitHub.
        """
        return self._kept(("rules", branch), lambda: self._branch_rules_now(branch))

    def _branch_rules_now(self, branch: str) -> tuple[set[str], bool]:
        names: set[str] = set()
        force_push_blocked = False
        try:
            rules = self._list(f"repos/{self.repo}/rules/branches/{_part(branch)}")
        except _Refused as error:
            if error.said != NO_RULESETS:
                raise
            rules = []
        with _shape("rules"):
            for rule in rules:
                if rule["type"] == "non_fast_forward":
                    force_push_blocked = True
                elif rule["type"] == "required_status_checks":
                    names.update(_name(check["context"]) for check in rule["parameters"]["required_status_checks"])
        own_names, own_block = self._own_protection(branch)
        return names | own_names, force_push_blocked or own_block

    def _own_protection(self, branch: str) -> tuple[set[str], bool]:
        """The same two for the branch's own protection, the older kind.

        The whole of it takes administration rights, which the factory's token should not have. Without them the branch itself
        tells whether it is protected and which checks it requires, and nothing on force pushes, so those count as not blocked.

        A protected branch that shows no `required_status_checks` counts as requiring none: GitHub's documents let it leave
        them out. The head is then judged by the checks that are seen, and GitHub still refuses a merge that lacks one. An
        answer that differs in any other way is an error.
        """
        path = f"repos/{self.repo}/branches/{_part(branch)}"
        try:
            own = self._api("GET", f"{path}/protection")
        except _Refused as error:
            if error.said == NOT_PROTECTED:
                return set(), False
            if not (error.no_permission or error.said == NO_RULESETS or error.status == 404):
                raise
        else:
            with _shape("protection"):
                return _required(own), own["allow_force_pushes"]["enabled"] is False
        found = self._api("GET", path)
        with _shape("branch"):
            if not isinstance(found["protected"], bool):
                raise TypeError
            return _required(found["protection"]) if found["protected"] else set(), False

    def default_branch(self) -> str:
        """Read anew every time; the round keeps the answer for `_default`."""
        found = self._api("GET", f"repos/{self.repo}")
        with _shape("repository"):
            name = _name(found["default_branch"])
        if self._round is not None:
            self._round["default_branch"] = name
        return name

    def _default(self) -> str:
        """The default branch's name as the round read it, for the reads that only need to know which branch to look at."""
        return self._kept("default_branch", self.default_branch)

    def writes_last_hour(self, now: float) -> int:
        return self.budget.used(now)

    # --- writes that move the state

    def create_pr(self, branch: str, title_path: str, body_path: str, draft: bool) -> PullRequestRef:
        """Opens it against the repository's default branch."""
        self._room("create_pr")
        text = {"title": _title(title_path), "body": _body(body_path)}
        made = self._write("create_pr", "POST", f"repos/{self.repo}/pulls", {**text, "head": branch, "base": self._default(), "draft": draft})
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
        """Merges this head into the default branch or nothing; one that is already merged there at this head is `merged`.

        The head has to hold the newest commit of the default branch: the checks and the review saw it on top of that commit, and
        on top of a newer one nobody did. A head that does not is `behind`, and nothing is written.

        A pull request into another branch is `not_mergeable`. So is one into a branch with a merge queue: there `gh` queues
        it, or sets it to merge by itself later, and by then its head may be another.
        """
        if method not in MERGE_METHODS:
            raise Malformed(f"method is one of {', '.join(MERGE_METHODS)}")
        _matches(head, _SHA, "head")
        before, base = self._pr_and_base(number)
        if before.head != head:
            return MergeResult(number, "other_head", None)
        if base != self.default_branch() or before.closed:  # read anew right before the one write that goes into that branch
            return MergeResult(number, "not_mergeable", None)
        if before.merged_sha is not None:
            return MergeResult(number, "merged", before.merged_sha)
        if self._has_merge_queue(number):
            return MergeResult(number, "not_mergeable", None)
        # shortcut: the default branch can move between this look and GitHub's merge. A ruleset that asks for branches to be up to
        # date before merging closes that; GitHub has no merge that names the commit it goes on top of.
        if not self.up_to_date(head):
            return MergeResult(number, "behind", None)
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
        if "Base branch was modified" in refusal:  # another merge came first: GitHub asks to try again, and nothing is wrong here
            raise GitHubError(refusal)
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
            labels.qa_trigger: ("5319e7", "Run the factory's QA on this pull request's head as it is now"),
        }
        for state in REQUEST_STATES:
            wanted.setdefault(labels.of_state(state), ("ededed", "Set by the factory: where the request is"))
        for word in QA_LABEL_WORDS:
            wanted.setdefault(labels.of_qa(word), ("ededed", "Set by the factory: what its QA found"))
        for name, (color, description) in wanted.items():
            if name.casefold() not in known:
                self._write("ensure_labels", "POST", f"repos/{self.repo}/labels", {"name": name, "color": color, "description": description})

    def set_state_label(self, issue: int, label: str) -> None:
        """The labels people set (trigger, approve, stop) stay, also when they start with the prefix."""
        _positive(issue, "issue")
        keep = {name.casefold() for name in (label, *self._people_labels())}
        with _shape("labels"):
            names = [one["name"] for one in self._list(f"repos/{self.repo}/issues/{issue}/labels")]
            old = [name for name in names if name.casefold().startswith(self.labels.state_prefix.casefold()) and name.casefold() not in keep]
        self._room("set_state_label", len(old) + 1)
        for name in old:
            self.remove_label(issue, name)
        self._write("set_state_label", "POST", f"repos/{self.repo}/issues/{issue}/labels", {"labels": [label]})

    def _people_labels(self) -> tuple[str, str, str, str]:
        """The four labels people set, which the factory never takes off."""
        return self.labels.trigger, self.labels.approve, self.labels.stop, self.labels.qa_trigger

    def remove_label(self, issue: int, label: str) -> None:
        _positive(issue, "issue")
        try:
            self._write("remove_label", "DELETE", f"repos/{self.repo}/issues/{issue}/labels/{_part(label)}")
        except _Refused as error:
            if error.status != 404:  # it is not there: nothing to do
                raise

    def upsert_status_comment(self, issue: int, text_path: str, comment_id: int | None) -> int:
        """Reads the comment before it writes: an id that is not the factory's status comment on this issue is never written to."""
        _positive(issue, "issue")
        self._room("upsert_status_comment")
        text = {"body": _body(text_path, f"{STATUS_COMMENT_MARK}\n")}
        if comment_id is not None and not self._is_status_comment(issue, comment_id):
            comment_id = self.find_status_comment(issue)
        if comment_id is None:
            return self._comment("upsert_status_comment", issue, text)
        self._write("upsert_status_comment", "PATCH", f"repos/{self.repo}/issues/comments/{comment_id}", text)
        return comment_id

    def _is_status_comment(self, issue: int, comment_id: int) -> bool:
        return self._is_marked(issue, comment_id, STATUS_COMMENT_MARK)

    def _is_marked(self, issue: int, comment_id: int, mark: str) -> bool:
        _positive(comment_id, "comment_id")
        try:
            comment = self._api("GET", f"repos/{self.repo}/issues/comments/{comment_id}")
        except _Refused as error:
            if error.status == 404:  # someone deleted it
                return False
            raise
        login = self._own_login()
        with _shape("comment"):
            return comment["issue_url"].endswith(f"/issues/{issue}") and _marked_by(comment, login, mark)

    def final_report(self, issue: int, text_path: str) -> int:
        _positive(issue, "issue")
        self._room("final_report")
        return self._comment("final_report", issue, {"body": _body(text_path)})

    # --- mirrors of QA

    def comment_on_commit(self, sha: str, text_path: str) -> int:
        _matches(sha, _SHA, "sha")
        self._room("comment_on_commit")
        made = self._write("comment_on_commit", "POST", f"repos/{self.repo}/commits/{sha}/comments", {"body": _body(text_path)})
        with _shape("the new comment"):
            return int(made["id"])

    def upsert_qa_comment(self, pr: int, run_id: str, text_path: str, comment_id: int | None) -> int:
        """Like `upsert_status_comment`, with this run's mark: an id that is not this run's comment on this pull request is never written to."""
        _positive(pr, "pr")
        mark = qa_comment_mark(run_id)
        self._room("upsert_qa_comment")
        text = {"body": _body(text_path, f"{mark}\n")}
        if comment_id is not None and not self._is_marked(pr, comment_id, mark):
            comment_id = self._find_marked(pr, mark)
        if comment_id is None:
            return self._comment("upsert_qa_comment", pr, text)
        self._write("upsert_qa_comment", "PATCH", f"repos/{self.repo}/issues/comments/{comment_id}", text)
        return comment_id

    def find_qa_comment(self, pr: int, run_id: str) -> int | None:
        return self._find_marked(pr, qa_comment_mark(run_id))

    def set_qa_label(self, pr: int, label: str | None) -> None:
        _positive(pr, "pr")
        keep = {name.casefold() for name in (*self._people_labels(), *([label] if label is not None else []))}
        with _shape("labels"):
            names = [one["name"] for one in self._list(f"repos/{self.repo}/issues/{pr}/labels")]
            old = [name for name in names if name.casefold().startswith(self.labels.qa_prefix.casefold()) and name.casefold() not in keep]
        self._room("set_qa_label", len(old) + (1 if label is not None else 0))
        for name in old:
            self.remove_label(pr, name)
        if label is not None:
            self._write("set_qa_label", "POST", f"repos/{self.repo}/issues/{pr}/labels", {"labels": [label]})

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
        raise _Refused(what, said, int(status[1]) if status else None, code)


@contextlib.contextmanager
def _shape(what: str) -> Iterator[None]:
    """An answer that is not what the port expects is GitHub's error, not a crash of the caller."""
    try:
        yield
    except (KeyError, TypeError, AttributeError, IndexError, ValueError) as error:
        raise GitHubError(f"{what}: GitHub's answer has another shape ({type(error).__name__})") from None


def _required(protection: dict[str, Any]) -> set[str]:
    """The names of the checks a branch's own protection requires. Used inside `_shape`."""
    required = protection.get("required_status_checks")
    if required is None:
        return set()
    contexts, checks = required.get("contexts"), required.get("checks")  # GitHub fills both and is closing down the first
    if contexts is None and checks is None:
        raise KeyError
    return {_name(context) for context in contexts or ()} | {_name(check["context"]) for check in checks or ()}


def _of_actions(found: dict[str, Any]) -> bool:
    """Whether a check run or a suite is GitHub Actions' own."""
    return (found["app"] or {}).get("slug") == "github-actions"


def _marked_by(comment: dict[str, Any], login: str, mark: str = STATUS_COMMENT_MARK) -> bool:
    """Whether a comment is one `login` wrote that begins with `mark`: the status comment, or a QA run's."""
    return _same((comment["user"] or {}).get("login"), login) and (comment["body"] or "").startswith(mark)


def _author(found: dict[str, Any]) -> tuple[str, str]:
    """A pull request's author and the kind of account, as `_label_event` reads an actor. Used inside `_shape`."""
    user = found.get("user") or {"login": "ghost", "type": "User"}
    return _name(user["login"]), user["type"] if user["type"] in ACTOR_TYPES else "Bot"


def _ref_part(text: str) -> str:
    """A tag or branch name as a path: its slashes stay, GitHub reads `git/ref/tags/release/1.0` and `commits/feature/x` as one ref."""
    with _shape("a name"):
        return quote(text, safe="/")


def _iso(stamp: Any) -> float:
    """A time GitHub wrote, as epoch seconds. Used inside `_shape`: a text that is no time is an answer of another shape."""
    return datetime.fromisoformat(_name(stamp)).timestamp()


def _name(value: Any) -> str:
    """A name GitHub gave. Used inside `_shape`: anything but text is an answer of another shape."""
    if not isinstance(value, str) or not value:
        raise TypeError
    return value


def _part(text: str) -> str:
    """Text as one part of a path or one value of a query."""
    with _shape("a name"):
        return quote(text, safe="")


def _pull_request(found: dict[str, Any]) -> PullRequestRef:
    merged_sha = None
    if found["merged_at"]:  # an open one has a `merge_commit_sha` too: GitHub's trial merge
        merged_sha = found["merge_commit_sha"]
        _matches(merged_sha, _SHA, "merge_commit_sha")
    closed = {"open": False, "closed": merged_sha is None}[found["state"]]
    return PullRequestRef(found["number"], found["html_url"], found["head"]["sha"], bool(found["draft"]), merged_sha, closed)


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
