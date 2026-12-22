"""The ports: what the resident process calls on the outside, as code, with the fakes the tests use.

Two ports. `GitHubApi` is what part 2 (`github.py`) implements over `gh` and
part 3 (the resident process) calls; `FakeGitHub` here is the in-memory
double part 3 tests against, so no part writes a fake of its own. `CostOf` is
the one function part 4 (`cost.py`) implements and parts 1 and 3 call;
`zero_cost` stands in for it until then.

Like `Store`, `GitHubApi` is a class with `NotImplementedError` bodies, not a
Protocol, so a real implementation subclasses it and the methods it forgot
fail loudly. The results are frozen dataclasses with the names and sets the
design document uses. Text (issue titles, bodies, comments, pull request text)
never crosses this port as a command-line argument: the methods take paths of
files the caller wrote.

The write budget (`Settings.github_writes_per_hour`) applies to every write.
A write the budget refuses is not made and raises `WriteDeferred`. The caller
tells two kinds apart: a mirror (comment, label) is retried next tick and the
state moves on; a write that moves the state (create a pull request, mark it
ready, merge) waits for the next tick and the state stays where it is. Reads
are not counted.
"""
from __future__ import annotations

import hashlib
from collections.abc import Callable
from dataclasses import dataclass, replace
from typing import Protocol

from .model import _LABEL, _REPO, _SHA, _SHA256, Cost, Labels, Malformed, Request, _matches, _text, _time, approval_at_or_after

ACTOR_TYPES = ("User", "Bot", "Organization", "Mannequin")  # GitHub's `type` of an actor
PERMISSIONS = ("admin", "maintain", "write", "triage", "read", "none")  # `collaborators/{login}/permission`, or none
WRITE_PERMISSIONS = ("admin", "maintain", "write")  # the ones that may set the trigger, approve and stop labels
CHECK_RESULTS = ("green", "red", "pending")
MERGE_RESULTS = ("merged", "not_mergeable", "other_head", "behind")
# Writes that move the state wait for the budget with the state where it is; the others are mirrors that are only late.
STATE_MOVING_WRITES = ("create_pr", "edit_pr", "mark_ready", "merge")
MIRROR_WRITES = ("set_state_label", "remove_label", "ensure_labels", "upsert_status_comment", "final_report")
# The first line of every status comment the factory writes. `upsert_status_comment` always puts it there, and
# `find_status_comment` looks for it under the factory's own login, so a restart finds its comment instead of adding one.
STATUS_COMMENT_MARK = "<!-- agent-harness-kit factory status -->"


class GitHubError(Exception):
    """GitHub or `gh` answered with an error the caller cannot read as a result. The message is redacted by the caller."""


class WriteDeferred(Exception):
    """The hourly write budget is spent: this write was not made. Try again next tick."""


def input_hash(title: str, body: str) -> str:
    """The hash of an issue's text as every part computes it: sha256 of the title, one line break, the body."""
    return hashlib.sha256(f"{title}\n{body}".encode("utf-8")).hexdigest()


@dataclass(frozen=True)
class LabelEvent:
    """One `labeled` event from an issue's timeline, with what the permission rule needs."""

    issue: int
    label: str
    actor: str  # the login
    actor_type: str  # one of ACTOR_TYPES
    permission: str  # the actor's permission on the repository, one of PERMISSIONS
    at: float
    event_id: int

    def __post_init__(self):
        _positive(self.issue, "label_event.issue")
        _matches(self.label, _LABEL, "label_event.label")
        _text(self.actor, "label_event.actor", 128)
        if self.actor_type not in ACTOR_TYPES:
            raise Malformed(f"label_event.actor_type is one of {', '.join(ACTOR_TYPES)}")
        if self.permission not in PERMISSIONS:
            raise Malformed(f"label_event.permission is one of {', '.join(PERMISSIONS)}")
        _time(self.at, "label_event.at")
        _positive(self.event_id, "label_event.event_id")

    @property
    def authorized(self) -> bool:
        """A User with write or more set it. Bots (dependabot included) and lesser permissions are recorded and ignored."""
        return self.actor_type == "User" and self.permission in WRITE_PERMISSIONS


@dataclass(frozen=True)
class IssueInput:
    """An issue's title and body as read at one moment, with the hash the approval rule compares."""

    issue: int
    title: str
    body: str
    hash: str  # `input_hash(title, body)`
    url: str
    read_at: float

    def __post_init__(self):
        _positive(self.issue, "issue_input.issue")
        _text(self.title, "issue_input.title", 512)
        _text(self.body, "issue_input.body", 65536)
        _matches(self.hash, _SHA256, "issue_input.hash")
        if self.hash != input_hash(self.title, self.body):
            raise Malformed("issue_input.hash is the hash of its title and body")
        _text(self.url, "issue_input.url", 512)
        _time(self.read_at, "issue_input.read_at")


@dataclass(frozen=True)
class CheckResult:
    """The checks of one head, summed up: green when every check passed, red when one failed, else pending."""

    head: str
    result: str  # one of CHECK_RESULTS
    total: int  # checks seen; 0 means none ran yet, which the caller treats as pending until the stage timeout
    failed: tuple[str, ...]  # names of the checks that failed

    def __post_init__(self):
        _matches(self.head, _SHA, "check_result.head")
        if self.result not in CHECK_RESULTS:
            raise Malformed(f"check_result.result is one of {', '.join(CHECK_RESULTS)}")
        _count(self.total, "check_result.total")
        for name in self.failed:
            _text(name, "check_result.failed[]", 200)


@dataclass(frozen=True)
class PullRequestRef:
    """A pull request as GitHub has it now."""

    number: int
    url: str
    head: str
    draft: bool
    merged_sha: str | None  # set once merged
    closed: bool = False  # closed and not merged: the factory closes none, so a person did

    def __post_init__(self):
        _positive(self.number, "pull_request.number")
        _text(self.url, "pull_request.url", 512)
        _matches(self.head, _SHA, "pull_request.head")
        if self.merged_sha is not None:
            _matches(self.merged_sha, _SHA, "pull_request.merged_sha")


@dataclass(frozen=True)
class MergeResult:
    """What `merge` did. `other_head`: the pull request's head is not the one that was green and READY, nothing merged.
    `behind`: the head does not hold the newest commit of the default branch, so nobody saw the two together; nothing merged."""

    number: int
    result: str  # one of MERGE_RESULTS
    sha: str | None  # the merge commit when merged

    def __post_init__(self):
        _positive(self.number, "merge_result.number")
        if self.result not in MERGE_RESULTS:
            raise Malformed(f"merge_result.result is one of {', '.join(MERGE_RESULTS)}")
        if (self.result == "merged") != (self.sha is not None):
            raise Malformed("a merge has a sha, and only a merge does")
        if self.sha is not None:
            _matches(self.sha, _SHA, "merge_result.sha")


@dataclass(frozen=True)
class BranchProtection:
    """What the default branch's rules say. `protected` is the factory's reading: at least one required status check
    and force pushes blocked. The factory never names the check; the owner's ruleset does."""

    branch: str
    required_checks: tuple[str, ...]
    force_push_blocked: bool
    read_at: float

    def __post_init__(self):
        _text(self.branch, "protection.branch", 100)
        for name in self.required_checks:
            _text(name, "protection.required_checks[]", 200)
        _time(self.read_at, "protection.read_at")

    @property
    def protected(self) -> bool:
        return bool(self.required_checks) and self.force_push_blocked


def _or_now(at: float, now: float) -> float:
    try:
        _time(at, "a write's time")
    except Malformed:
        return now
    return min(at, now)


class WriteBudget:
    """At most `per_hour` writes in any sliding hour. `take(now)` records one and answers True, or answers False and
    records nothing when the hour is full. Reads never go through it.

    The count lives in memory. A process that keeps `times` with its state and gives them to `restore` when it starts
    does not begin a new hour by starting again."""

    def __init__(self, per_hour: int):
        if isinstance(per_hour, bool) or not isinstance(per_hour, int) or per_hour < 1:
            raise Malformed("per_hour is a whole number above 0")
        self.per_hour = per_hour
        self._times: list[float] = []

    def times(self, now: float) -> list[float]:
        """When the writes of the last hour were made, as plain numbers for a JSON file."""
        self._times = [at for at in self._times if at > now - 3600]
        return list(self._times)

    def restore(self, times: list[float], now: float) -> None:
        """Take these as the writes made so far, in place of what was counted. It never refuses and never counts less than
        it was given, because what cannot be read may be a write: a time that is no time, or one later than `now` (the
        clock was set back), counts as made now, and anything but a list counts as a full hour made now. Either way it is
        out of the count in an hour."""
        self._times = [_or_now(at, now) for at in times] if isinstance(times, list) else [now] * self.per_hour

    def used(self, now: float) -> int:
        return len(self.times(now))

    def take(self, now: float) -> bool:
        if self.used(now) >= self.per_hour:
            return False
        self._times.append(now)
        return True


class GitHubApi:
    """What the resident process asks of GitHub. Reads first, then writes. Every write may raise `WriteDeferred`."""

    # --- reads: not counted against the budget

    def trigger_events(self, since: float) -> list[LabelEvent]:
        """For every open issue that carries the trigger label now, the `labeled` event that put it there, when that was
        after `since`: authorized or not, oldest first. A label that was taken off starts nothing, and one that was put
        back is the event of who put it back, not of who set it before."""
        raise NotImplementedError

    def approval_event(self, issue: int, since: float) -> LabelEvent | None:
        """The `labeled` event that put the approve label on `issue` as it is now, when that was at or after `since` by whole
        seconds, or None. As with the trigger, a label that was taken off approves nothing, and one that was put back is
        the event of who put it back.

        `since` is the request's `state_since` while it is `awaiting_approval`: a label set before this plan came up
        for approval approved an earlier plan, or nothing, and does not count. GitHub stamps the event to the second
        and the resident's clock has fractions, so the rule is `floor(at) >= floor(since)`: the same second counts.
        The state machine checks the same, and `approval_at_or_after` is the one place both read it from.
        """
        raise NotImplementedError

    def stop_event(self, issue: int, since: float) -> LabelEvent | None:
        """The `labeled` event that put the stop label on `issue` as it is now, when that was after `since`, or None."""
        raise NotImplementedError

    def issue_input(self, issue: int) -> IssueInput:
        raise NotImplementedError

    def checks(self, head: str) -> CheckResult:
        raise NotImplementedError

    def default_branch(self) -> str:
        """The name of the branch pull requests go into and are merged into, as GitHub has it now."""
        raise NotImplementedError

    def up_to_date(self, head: str) -> bool:
        """Whether `head` holds the commit the default branch points at now."""
        raise NotImplementedError

    def find_pr(self, branch: str) -> PullRequestRef | None:
        """The open pull request from `branch` into the default branch, else the newest one that was closed without a merge
        (`closed`), else None. Read before `create_pr`, so a restart never opens a second one and a person's no is seen."""
        raise NotImplementedError

    def pr(self, number: int) -> PullRequestRef:
        raise NotImplementedError

    def find_status_comment(self, issue: int) -> int | None:
        """The id of the status comment on `issue`: the first comment by the factory's own login whose body starts with
        `STATUS_COMMENT_MARK`, or None. Read after a restart, before the first `upsert_status_comment` of a request,
        so the factory never adds a second status comment. A comment by anyone else is not it, whatever it says."""
        raise NotImplementedError

    def default_branch_protection(self) -> BranchProtection:
        raise NotImplementedError

    def writes_last_hour(self, now: float) -> int:
        raise NotImplementedError

    # --- writes that move the state: on WriteDeferred the caller leaves the state where it is and tries next tick

    def create_pr(self, branch: str, title_path: str, body_path: str, draft: bool) -> PullRequestRef:
        """`gh pr create --head <branch> --title "$(cat title_path)" --body-file <body_path> [--draft]`."""
        raise NotImplementedError

    def edit_pr(self, number: int, title_path: str, body_path: str) -> PullRequestRef:
        raise NotImplementedError

    def mark_ready(self, number: int) -> PullRequestRef:
        raise NotImplementedError

    def merge(self, number: int, head: str, method: str) -> MergeResult:
        """`gh pr merge <number> --<method> --match-head-commit <head>`: merges this head into the default branch or nothing,
        and only when the head is `up_to_date`. One that is already merged at this head is `merged`, without a write."""
        raise NotImplementedError

    # --- mirrors: on WriteDeferred the caller moves the state on and writes the mirror next tick

    def ensure_labels(self, labels: Labels) -> None:
        """Create the trigger, approve, stop and state labels that the repository lacks."""
        raise NotImplementedError

    def set_state_label(self, issue: int, label: str) -> None:
        """Put `label` on the issue and take every other `state_prefix` label off it."""
        raise NotImplementedError

    def remove_label(self, issue: int, label: str) -> None:
        """Take `label` off the issue; nothing happens when it is not there. Used for the approve label when a request
        leaves `awaiting_approval` by anything but `approved`."""
        raise NotImplementedError

    def upsert_status_comment(self, issue: int, text_path: str, comment_id: int | None) -> int:
        """Replace the status comment `comment_id`, or create it when None; answers the comment's id. The body written
        is `STATUS_COMMENT_MARK`, a line break, then the file at `text_path`, whatever the file starts with.

        Only the factory's own status comment on this issue is ever replaced. For any other id (deleted, someone else's,
        another issue's) it looks with `find_status_comment` and replaces that one, or creates it when there is none."""
        raise NotImplementedError

    def final_report(self, issue: int, text_path: str) -> int:
        raise NotImplementedError


class FakeGitHub(GitHubApi):
    """The in-memory double: the same port over dicts the test fills. Writes are listed in `writes` as (what, issue or
    number, detail) so a test can say what was written, and in what order. The budget is real."""

    def __init__(self, repo: str, labels: Labels | None = None, per_hour: int = 60, protection: BranchProtection | None = None, login: str = "factory-bot"):
        _matches(repo, _REPO, "repo")
        self.repo = repo
        self.labels = labels or Labels()
        self.login = login  # the GitHub login the factory writes as; `find_status_comment` looks under it
        self.budget = WriteBudget(per_hour)
        self.now = 0.0  # the clock the fake stamps writes with; a test sets it
        self.issues: dict[int, IssueInput] = {}
        self.issue_labels: dict[int, set[str]] = {}
        self.label_events: list[LabelEvent] = []
        self.prs: dict[int, PullRequestRef] = {}
        self.pr_branches: dict[int, str] = {}
        self.check_results: dict[str, CheckResult] = {}
        self.merge_answers: dict[int, str] = {}  # what `merge` answers for a number when not `merged`
        self.behind: set[str] = set()  # the heads that do not hold the newest commit of the default branch
        self.comments: dict[int, dict[int, str]] = {}  # issue -> comment id -> the text's path (or the text a test added)
        self.comment_authors: dict[int, str] = {}  # comment id -> login
        self.comment_heads: dict[int, str] = {}  # comment id -> the first line of the body as written
        self.protection = protection or BranchProtection("main", ("check",), True, 0.0)
        self.writes: list[tuple[str, int | None, str]] = []
        self._next_pr = 100
        self._next_comment = 1
        self._next_event = 1

    # --- what a test sets up

    def add_issue(self, number: int, title: str, body: str) -> IssueInput:
        found = IssueInput(number, title, body, input_hash(title, body), f"https://github.com/{self.repo}/issues/{number}", self.now)
        self.issues[number] = found
        self.issue_labels.setdefault(number, set())
        return found

    def edit_issue(self, number: int, title: str, body: str) -> IssueInput:
        return self.add_issue(number, title, body)

    def label(self, issue: int, label: str, actor: str, actor_type: str = "User", permission: str = "write", at: float | None = None) -> LabelEvent:
        """Someone sets a label: the timeline event the reads answer, and the label on the issue."""
        event = LabelEvent(issue, label, actor, actor_type, permission, self.now if at is None else at, self._next_event)
        self._next_event += 1
        self.label_events.append(event)
        self.issue_labels.setdefault(issue, set()).add(label)
        return event

    def unlabel(self, issue: int, label: str) -> None:
        """Someone takes a label off (not a write of the factory's)."""
        self.issue_labels.setdefault(issue, set()).discard(label)

    def set_checks(self, head: str, result: str, failed: tuple[str, ...] = (), total: int | None = None) -> None:
        self.check_results[head] = CheckResult(head, result, len(failed) if total is None else total, failed)

    def push(self, number: int, head: str) -> None:
        """A new head on the pull request's branch."""
        self.prs[number] = replace(self.prs[number], head=head, merged_sha=None)

    def close(self, number: int) -> None:
        """A person closes the pull request."""
        self.prs[number] = replace(self.prs[number], closed=True)

    def add_comment(self, issue: int, author: str, text: str) -> int:
        """A comment someone wrote on the issue, for `find_status_comment` to read past (not a write of the factory's)."""
        comment_id = self._next_comment
        self._next_comment += 1
        self.comments.setdefault(issue, {})[comment_id] = text
        self.comment_authors[comment_id] = author
        self.comment_heads[comment_id] = text.split("\n", 1)[0]
        return comment_id

    # --- reads

    def trigger_events(self, since: float) -> list[LabelEvent]:
        standing = [self._standing_event(issue, self.labels.trigger, lambda at: at > since) for issue in self.issue_labels]
        return sorted((event for event in standing if event is not None), key=lambda event: (event.at, event.event_id))

    def approval_event(self, issue: int, since: float) -> LabelEvent | None:
        return self._standing_event(issue, self.labels.approve, lambda at: approval_at_or_after(at, since))

    def stop_event(self, issue: int, since: float) -> LabelEvent | None:
        return self._standing_event(issue, self.labels.stop, lambda at: at > since)

    def _standing_event(self, issue: int, label: str, counts: Callable[[float], bool]) -> LabelEvent | None:
        """The event that put `label` on the issue as it is now, when that event counts. GitHub has no event for a label that
        is there already, so it is the last one."""
        events = [event for event in self.label_events if (event.issue, event.label) == (issue, label)]
        if not events or label not in self.issue_labels.get(issue, ()):
            return None
        last = max(events, key=lambda event: (event.at, event.event_id))
        return last if counts(last.at) else None

    def issue_input(self, issue: int) -> IssueInput:
        if issue not in self.issues:
            raise GitHubError(f"no issue {issue}")
        return self.issues[issue]

    def checks(self, head: str) -> CheckResult:
        return self.check_results.get(head, CheckResult(head, "pending", 0, ()))

    def default_branch(self) -> str:
        return self.protection.branch

    def up_to_date(self, head: str) -> bool:
        return head not in self.behind

    def find_pr(self, branch: str) -> PullRequestRef | None:
        found = [self.prs[number] for number, known in self.pr_branches.items() if known == branch and self.prs[number].merged_sha is None]
        return max(found, key=lambda one: (not one.closed, one.number), default=None)

    def pr(self, number: int) -> PullRequestRef:
        if number not in self.prs:
            raise GitHubError(f"no pull request {number}")
        return self.prs[number]

    def find_status_comment(self, issue: int) -> int | None:
        return next((comment_id for comment_id in sorted(self.comments.get(issue, {})) if self._is_status_comment(issue, comment_id)), None)

    def _is_status_comment(self, issue: int, comment_id: int) -> bool:
        mine = comment_id in self.comments.get(issue, {}) and self.comment_authors.get(comment_id) == self.login
        return mine and self.comment_heads.get(comment_id, "").startswith(STATUS_COMMENT_MARK)

    def default_branch_protection(self) -> BranchProtection:
        return self.protection

    def writes_last_hour(self, now: float) -> int:
        return self.budget.used(now)

    # --- writes

    def _write(self, what: str, target: int | None, detail: str) -> None:
        if not self.budget.take(self.now):
            raise WriteDeferred(what)
        self.writes.append((what, target, detail))

    def create_pr(self, branch: str, title_path: str, body_path: str, draft: bool) -> PullRequestRef:
        self._write("create_pr", None, branch)
        number = self._next_pr
        self._next_pr += 1
        self.prs[number] = PullRequestRef(number, f"https://github.com/{self.repo}/pull/{number}", "0" * 40, draft, None)
        self.pr_branches[number] = branch
        return self.prs[number]

    def edit_pr(self, number: int, title_path: str, body_path: str) -> PullRequestRef:
        self._write("edit_pr", number, body_path)
        return self.pr(number)

    def mark_ready(self, number: int) -> PullRequestRef:
        self._write("mark_ready", number, "")
        self.prs[number] = PullRequestRef(number, self.prs[number].url, self.prs[number].head, False, self.prs[number].merged_sha)
        return self.prs[number]

    def merge(self, number: int, head: str, method: str) -> MergeResult:
        if method not in ("merge", "squash"):
            raise Malformed("method is merge or squash")
        current = self.pr(number)
        if current.head != head:
            return MergeResult(number, "other_head", None)
        if self.merge_answers.get(number) == "not_mergeable" or current.closed:  # also of one that is merged: it went into another branch
            return MergeResult(number, "not_mergeable", None)
        if current.merged_sha is not None:  # nothing to write, so nothing to count
            return MergeResult(number, "merged", current.merged_sha)
        if not self.up_to_date(head):
            return MergeResult(number, "behind", None)
        self._write("merge", number, f"--{method} --match-head-commit {head}")
        sha = hashlib.sha1(f"{number}:{head}".encode()).hexdigest()
        self.prs[number] = PullRequestRef(number, current.url, current.head, False, sha)
        return MergeResult(number, "merged", sha)

    def ensure_labels(self, labels: Labels) -> None:
        self._write("ensure_labels", None, labels.trigger)

    def set_state_label(self, issue: int, label: str) -> None:
        self._write("set_state_label", issue, label)
        current = self.issue_labels.setdefault(issue, set())
        current.difference_update({one for one in current if one.startswith(self.labels.state_prefix) and one not in (self.labels.approve, self.labels.stop)})
        current.add(label)

    def remove_label(self, issue: int, label: str) -> None:
        self._write("remove_label", issue, label)
        self.issue_labels.setdefault(issue, set()).discard(label)

    def upsert_status_comment(self, issue: int, text_path: str, comment_id: int | None) -> int:
        self._write("upsert_status_comment", issue, text_path)
        if comment_id is not None and not self._is_status_comment(issue, comment_id):
            comment_id = self.find_status_comment(issue)
        if comment_id is None:
            comment_id = self._next_comment
            self._next_comment += 1
        self.comments.setdefault(issue, {})[comment_id] = text_path
        self.comment_authors[comment_id] = self.login
        self.comment_heads[comment_id] = STATUS_COMMENT_MARK  # the real one writes the mark, a line break, then the file
        return comment_id

    def final_report(self, issue: int, text_path: str) -> int:
        self._write("final_report", issue, text_path)
        comment_id = self._next_comment
        self._next_comment += 1
        self.comments.setdefault(issue, {})[comment_id] = text_path
        self.comment_authors[comment_id] = self.login
        self.comment_heads[comment_id] = ""  # not a status comment: `find_status_comment` passes it by
        return comment_id


class CostOf(Protocol):
    """What part 4 implements: a request's cost so far, from the usage rows of its runs' `ref.slot`, as of `now`."""

    def __call__(self, request: Request, now: float) -> Cost: ...


def zero_cost(request: Request, now: float) -> Cost:
    """The stand-in until part 4 lands: nothing counted, every live run pending."""
    pending = sum(1 for run in request.runs if run.status in ("starting", "running"))
    return Cost(0.0, 0.0, 0.0, 0, 0, 0, pending)


def _positive(value: int, name: str) -> None:
    if isinstance(value, bool) or not isinstance(value, int) or value <= 0:
        raise Malformed(f"{name} is a positive whole number")


def _count(value: int, name: str) -> None:
    if isinstance(value, bool) or not isinstance(value, int) or value < 0:
        raise Malformed(f"{name} is a count")
