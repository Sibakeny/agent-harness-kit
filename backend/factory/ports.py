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
import re
from collections.abc import Callable, Mapping
from dataclasses import dataclass, replace
from typing import Protocol

from .model import _LABEL, _QA_RUN_ID, _REPO, _SHA, _SHA256, Cost, Labels, Malformed, QaRun, Request, _matches, _text, _time, approval_at_or_after, check_qa_target

ACTOR_TYPES = ("User", "Bot", "Organization", "Mannequin")  # GitHub's `type` of an actor
PERMISSIONS = ("admin", "maintain", "write", "triage", "read", "none")  # `collaborators/{login}/permission`, or none
WRITE_PERMISSIONS = ("admin", "maintain", "write")  # the ones that may set the trigger, approve and stop labels
CHECK_RESULTS = ("green", "red", "pending")
MERGE_RESULTS = ("merged", "not_mergeable", "other_head", "behind")
# Writes that move the state wait for the budget with the state where it is; the others are mirrors that are only late.
STATE_MOVING_WRITES = ("create_pr", "edit_pr", "mark_ready", "merge")
MIRROR_WRITES = ("set_state_label", "remove_label", "ensure_labels", "upsert_status_comment", "final_report", "comment_on_commit", "upsert_qa_comment", "set_qa_label")
# The first line of every status comment the factory writes. `upsert_status_comment` always puts it there, and
# `find_status_comment` looks for it under the factory's own login, so a restart finds its comment instead of adding one.
STATUS_COMMENT_MARK = "<!-- agent-harness-kit factory status -->"
# The events that open a pull request for review, for QA's `pull_request` source: made without being a draft, made ready, reopened.
OPENING_EVENTS = ("open", "ready_for_review", "reopened")
# The timeline entries after which a QA label is stale: the maintainer saw other code than the head of now.
STALE_AFTER = ("committed", "head_ref_force_pushed")
_PR_NUMBER = re.compile(r"#?([1-9][0-9]{0,9})\Z")


def qa_comment_mark(run_id: str) -> str:
    """The first line of the QA comment of one run, as `upsert_qa_comment` writes it and `find_qa_comment` looks for it."""
    _matches(run_id, _QA_RUN_ID, "run_id")
    return f"<!-- agent-harness-kit factory qa {run_id} -->"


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
class PullRequestOpening:
    """An open pull request that is not a draft, with the event that last opened it for review: for QA's `pull_request` source."""

    number: int
    head: str  # as read, which is what the QA run is of
    branch: str  # `head.ref`: the factory's own begin with `factory/`
    url: str
    title: str
    author: str  # `user.login`
    author_type: str  # one of ACTOR_TYPES; only a `User` starts a run
    permission: str  # the author's, one of PERMISSIONS
    event: str  # one of OPENING_EVENTS
    event_id: int | None  # the timeline entry's; None for `open`, which has none
    at: float  # when it happened
    updated_at: float  # the pull request's: the reads stop at the first one older than asked

    def __post_init__(self):
        _positive(self.number, "opening.number")
        _matches(self.head, _SHA, "opening.head")
        _text(self.branch, "opening.branch", 256)
        _text(self.url, "opening.url", 512)
        _text(self.title, "opening.title", 512)
        _text(self.author, "opening.author", 128)
        if self.author_type not in ACTOR_TYPES:
            raise Malformed(f"opening.author_type is one of {', '.join(ACTOR_TYPES)}")
        if self.permission not in PERMISSIONS:
            raise Malformed(f"opening.permission is one of {', '.join(PERMISSIONS)}")
        if self.event not in OPENING_EVENTS:
            raise Malformed(f"opening.event is one of {', '.join(OPENING_EVENTS)}")
        if (self.event == "open") != (self.event_id is None):
            raise Malformed("an opening has the id of its timeline entry, but for `open`")
        if self.event_id is not None:
            _positive(self.event_id, "opening.event_id")
        _time(self.at, "opening.at")
        _time(self.updated_at, "opening.updated_at")

    @property
    def authorized(self) -> bool:
        """A User with write or more opened it. The code of anyone else runs only after a maintainer's QA label."""
        return self.author_type == "User" and self.permission in WRITE_PERMISSIONS

    @property
    def origin(self) -> str:
        """The part of a QA run's origin that names this event."""
        return "open" if self.event_id is None else str(self.event_id)


@dataclass(frozen=True)
class QaLabel:
    """The QA label as it stands on an open pull request: who set it, the head now, and whether the head moved since."""

    event: LabelEvent  # `issue` is the pull request's number
    head: str
    url: str
    title: str
    stale: bool  # a commit or a force push stands after the label on the timeline, or the fork was pushed to after it: other code than `head`

    def __post_init__(self):
        _matches(self.head, _SHA, "qa_label.head")
        _text(self.url, "qa_label.url", 512)
        _text(self.title, "qa_label.title", 512)


@dataclass(frozen=True)
class PullRequestText:
    """A pull request's text and who wrote it, for the files a QA run is handed."""

    number: int
    title: str
    body: str
    author: str
    author_type: str
    base_ref: str
    head: str
    url: str
    draft: bool

    def __post_init__(self):
        _positive(self.number, "pr_text.number")
        _text(self.title, "pr_text.title", 512)
        _text(self.body, "pr_text.body", 65536)
        _text(self.author, "pr_text.author", 128)
        if self.author_type not in ACTOR_TYPES:
            raise Malformed(f"pr_text.author_type is one of {', '.join(ACTOR_TYPES)}")
        _text(self.base_ref, "pr_text.base_ref", 256)
        _matches(self.head, _SHA, "pr_text.head")
        _text(self.url, "pr_text.url", 512)


@dataclass(frozen=True)
class TagText:
    """A tag's message, for the file a QA run of a tag is handed. A lightweight tag has none: its commit's message stands in."""

    name: str
    sha: str  # the commit the tag points at, peeled
    message: str
    url: str  # the commit's page

    def __post_init__(self):
        check_qa_target(self.name)
        _matches(self.sha, _SHA, "tag_text.sha")
        _text(self.message, "tag_text.message", 65536)
        _text(self.url, "tag_text.url", 512)


@dataclass(frozen=True)
class Resolved:
    """What a page's target names, as GitHub has it now: the commit, and which kind of name it was."""

    head: str
    pr_number: int | None
    tag: str | None
    ref: str | None  # a branch or a commit, as given
    url: str

    def __post_init__(self):
        _matches(self.head, _SHA, "resolved.head")
        if sum(value is not None for value in (self.pr_number, self.tag, self.ref)) != 1:
            raise Malformed("a target resolves to one of a pull request, a tag, or a branch or commit")
        if self.pr_number is not None:
            _positive(self.pr_number, "resolved.pr_number")
        _text(self.url, "resolved.url", 512)


def pr_number_of(target: str) -> int | None:
    """The pull request a target names, `#12` or `12`, else None."""
    found = _PR_NUMBER.match(target)
    return int(found[1]) if found else None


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

    # --- reads for QA

    def pull_request_openings(self, since: float) -> list[PullRequestOpening]:
        """Every open pull request that is not a draft and was updated at or after `since` less a second, with the event that
        last opened it for review: the last `ready_for_review` or `reopened` entry on its timeline, by position, else its making
        (`open`). The author's type and permission are read once per login. Oldest event first."""
        raise NotImplementedError

    def qa_label_events(self, since: float) -> list[QaLabel]:
        """For every open pull request that carries the QA label now, the `labeled` entry that put it there when that was after
        `since`, as with the trigger label; with the head of now, and `stale` when a `committed` or `head_ref_force_pushed` entry
        stands after that `labeled` entry on the timeline, by position: the person who set it saw other code."""
        raise NotImplementedError

    def pull_request_text(self, number: int) -> PullRequestText:
        raise NotImplementedError

    def tag_text(self, name: str) -> TagText:
        """The tag's message and commit; `GitHubError` when there is no such tag."""
        raise NotImplementedError

    def resolve(self, target: str, tags: Mapping[str, str]) -> Resolved | None:
        """The commit a page's target names: `pulls/<n>` for `#12` or `12`, else the tag of that name in `tags` (what the factory's
        copy listed), else `commits/<ref>` for a branch or a commit. None when GitHub knows none of these. The target was checked
        (`check_qa_target`) and is percent-encoded into the path."""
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

    def ensure_labels(self, labels: Labels, language: str = "en") -> None:
        """Create the trigger, approve, stop and state labels that the repository lacks, described in `language` (`wording`)."""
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

    # --- mirrors of QA: a comment and labels on the pull request, or one comment on a tag's commit. Nothing else, ever.

    def comment_on_commit(self, sha: str, text_path: str) -> int:
        """One comment on a commit (a tag's), with the file at `text_path` as its body; answers the comment's id."""
        raise NotImplementedError

    def upsert_qa_comment(self, pr: int, run_id: str, text_path: str, comment_id: int | None) -> int:
        """Replace the QA comment `comment_id` of this run, or create it when None; answers the comment's id. The body written is
        `qa_comment_mark(run_id)`, a line break, then the file at `text_path`. Like `upsert_status_comment`, only the factory's own
        comment with this run's mark on this pull request is ever replaced: for any other id it looks with `find_qa_comment`."""
        raise NotImplementedError

    def find_qa_comment(self, pr: int, run_id: str) -> int | None:
        """The id of the first comment by the factory's own login on the pull request that starts with this run's mark, or None."""
        raise NotImplementedError

    def set_qa_label(self, pr: int, label: str | None) -> None:
        """Put `label` on the pull request and take every other `qa_prefix` label off it; None takes them off and puts none.
        The labels people set (trigger, approve, stop, QA trigger) stay, whatever they begin with."""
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
        # For QA: what a pull request says and who wrote it, its timeline by position, the tags, branches and commits GitHub knows.
        self.pr_texts: dict[int, PullRequestText] = {}
        self.pr_permissions: dict[int, str] = {}
        self.pr_times: dict[int, tuple[float, float]] = {}  # number -> (created_at, updated_at)
        self.timeline: dict[int, list[tuple[str, int | None, float]]] = {}  # number -> [(entry kind, entry id, at)] in order
        self.pr_forks: dict[int, str | None] = {}  # number -> the head repository, when the pull request comes from a fork
        self.pr_pushed: dict[int, float] = {}  # number -> when the head repository was last pushed to, as the server saw it
        self.tags: dict[str, tuple[str, str]] = {}  # name -> (commit, message)
        self.branches: dict[str, str] = {}
        self.commits: dict[str, str] = {}  # sha -> message
        self.commit_comments: dict[str, list[int]] = {}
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
        self._entry(issue, "labeled", event.event_id, event.at)
        return event

    def add_pull_request(
        self, number: int, title: str = "A change", body: str = "What changes.", author: str = "author", author_type: str = "User",
        permission: str = "write", branch: str = "feature", head: str = "1" * 40, draft: bool = False, at: float | None = None, base: str = "main",
        fork: str | None = None,
    ) -> PullRequestRef:
        """A pull request someone opened, for the QA reads. `fork`: the head repository, when it is not this one."""
        at = self.now if at is None else at
        self.prs[number] = PullRequestRef(number, f"https://github.com/{self.repo}/pull/{number}", head, draft, None)
        self.pr_branches[number] = branch
        self.pr_texts[number] = PullRequestText(number, title, body, author, author_type, base, head, self.prs[number].url, draft)
        self.pr_permissions[number] = permission
        self.pr_times[number] = (at, at)
        self.pr_forks[number] = fork
        self.pr_pushed[number] = at
        self.issue_labels.setdefault(number, set())
        self.timeline.setdefault(number, [])
        return self.prs[number]

    def ready(self, number: int, at: float | None = None) -> int:
        """The author marks the draft ready for review: a `ready_for_review` entry."""
        self.prs[number] = replace(self.prs[number], draft=False)
        self.pr_texts[number] = replace(self.pr_texts[number], draft=False)
        return self._entry(number, "ready_for_review", None, self.now if at is None else at)

    def reopen(self, number: int, at: float | None = None) -> int:
        self.prs[number] = replace(self.prs[number], closed=False)
        return self._entry(number, "reopened", None, self.now if at is None else at)

    def force_push(self, number: int, head: str) -> None:
        """The branch is rewritten: a `head_ref_force_pushed` entry, where `push` leaves a `committed` one."""
        self.prs[number] = replace(self.prs[number], head=head, merged_sha=None)
        self.pr_texts[number] = replace(self.pr_texts[number], head=head)
        self.pr_pushed[number] = self.now
        self._entry(number, "head_ref_force_pushed", None, self.now)

    def add_tag(self, name: str, sha: str, message: str = "") -> None:
        self.tags[name] = (sha, message)
        self.commits.setdefault(sha, message or f"commit {sha[:7]}")

    def add_branch(self, name: str, sha: str) -> None:
        self.branches[name] = sha
        self.commits.setdefault(sha, f"commit {sha[:7]}")

    def add_commit(self, sha: str, message: str = "") -> None:
        self.commits[sha] = message or f"commit {sha[:7]}"

    def _entry(self, number: int, kind: str, entry_id: int | None, at: float) -> int:
        """One entry on a pull request's timeline, in the order of the calls; GitHub's order is the one that counts for `stale`."""
        if entry_id is None:
            entry_id = self._next_event
            self._next_event += 1
        self.timeline.setdefault(number, []).append((kind, entry_id, at))
        if number in self.pr_times:
            self.pr_times[number] = (self.pr_times[number][0], max(self.pr_times[number][1], at))
        return entry_id

    def unlabel(self, issue: int, label: str) -> None:
        """Someone takes a label off (not a write of the factory's)."""
        self.issue_labels.setdefault(issue, set()).discard(label)

    def set_checks(self, head: str, result: str, failed: tuple[str, ...] = (), total: int | None = None) -> None:
        self.check_results[head] = CheckResult(head, result, len(failed) if total is None else total, failed)

    def push(self, number: int, head: str, backdated: bool = False) -> None:
        """A new head on the pull request's branch. `backdated`: the commit's own date, which the pusher chose, is older than all the
        timeline holds, so GitHub places its `committed` entry first; the push itself is now."""
        self.prs[number] = replace(self.prs[number], head=head, merged_sha=None)
        if number in self.pr_texts:
            self.pr_texts[number] = replace(self.pr_texts[number], head=head)
        self.pr_pushed[number] = self.now
        if not backdated:
            self._entry(number, "committed", None, self.now)
            return
        entries = self.timeline.setdefault(number, [])
        entries.insert(0, ("committed", None, min([at for _kind, _entry_id, at in entries] + [self.now]) - 1))
        if number in self.pr_times:
            self.pr_times[number] = (self.pr_times[number][0], max(self.pr_times[number][1], self.now))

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

    # --- reads for QA

    def pull_request_openings(self, since: float) -> list[PullRequestOpening]:
        found = []
        for number, pr in self.prs.items():
            if number not in self.pr_texts or pr.closed or pr.merged_sha is not None or pr.draft:
                continue
            created_at, updated_at = self.pr_times[number]
            if updated_at < since - 1:
                continue
            text = self.pr_texts[number]
            openings = [(kind, entry_id, at) for kind, entry_id, at in self.timeline.get(number, []) if kind in ("ready_for_review", "reopened")]
            kind, entry_id, at = openings[-1] if openings else ("open", None, created_at)
            found.append(PullRequestOpening(number, pr.head, self.pr_branches[number], pr.url, text.title, text.author, text.author_type,
                                            self.pr_permissions[number], kind, entry_id, at, updated_at))
        return sorted(found, key=lambda one: (one.at, one.number))

    def qa_label_events(self, since: float) -> list[QaLabel]:
        found = []
        for number, pr in self.prs.items():
            if pr.closed or pr.merged_sha is not None:
                continue
            event = self._standing_event(number, self.labels.qa_trigger, lambda at: at > since)
            if event is None:
                continue
            entries = self.timeline.get(number, [])
            place = next((at for at, (kind, entry_id, _when) in enumerate(entries) if kind == "labeled" and entry_id == event.event_id), -1)
            stale = any(kind in STALE_AFTER for kind, _entry_id, _when in entries[place + 1:])
            if self.pr_forks.get(number) is not None and self.pr_pushed.get(number, 0.0) > event.at:
                stale = True  # the fork was pushed to after the label, whatever the dates of its commits say
            text = self.pr_texts.get(number)
            found.append(QaLabel(event, pr.head, pr.url, text.title if text else "", stale))
        return sorted(found, key=lambda one: (one.event.at, one.event.event_id))

    def pull_request_text(self, number: int) -> PullRequestText:
        if number not in self.pr_texts:
            raise GitHubError(f"no pull request {number}")
        return self.pr_texts[number]

    def tag_text(self, name: str) -> TagText:
        if name not in self.tags:
            raise GitHubError(f"no tag {name}")
        sha, message = self.tags[name]
        return TagText(name, sha, message or self.commits.get(sha, ""), f"https://github.com/{self.repo}/commit/{sha}")

    def resolve(self, target: str, tags: Mapping[str, str]) -> Resolved | None:
        check_qa_target(target)
        number = pr_number_of(target)
        if number is not None:
            return Resolved(self.prs[number].head, number, None, None, self.prs[number].url) if number in self.prs else None
        if target in tags:
            return Resolved(tags[target], None, target, None, f"https://github.com/{self.repo}/commit/{tags[target]}")
        sha = self.branches.get(target, target if target in self.commits else None)
        return None if sha is None else Resolved(sha, None, None, target, f"https://github.com/{self.repo}/commit/{sha}")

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
        self.prs[number] = replace(self.prs[number], draft=False)  # and closed stays closed, as GitHub keeps it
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

    def ensure_labels(self, labels: Labels, language: str = "en") -> None:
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

    # --- mirrors of QA

    def comment_on_commit(self, sha: str, text_path: str) -> int:
        _matches(sha, _SHA, "sha")
        self._write("comment_on_commit", None, f"{sha} {text_path}")
        comment_id = self._next_comment
        self._next_comment += 1
        self.commit_comments.setdefault(sha, []).append(comment_id)
        self.comment_authors[comment_id] = self.login
        return comment_id

    def upsert_qa_comment(self, pr: int, run_id: str, text_path: str, comment_id: int | None) -> int:
        mark = qa_comment_mark(run_id)
        self._write("upsert_qa_comment", pr, text_path)
        if comment_id is not None and not self._is_qa_comment(pr, comment_id, mark):
            comment_id = self.find_qa_comment(pr, run_id)
        if comment_id is None:
            comment_id = self._next_comment
            self._next_comment += 1
        self.comments.setdefault(pr, {})[comment_id] = text_path
        self.comment_authors[comment_id] = self.login
        self.comment_heads[comment_id] = mark
        return comment_id

    def find_qa_comment(self, pr: int, run_id: str) -> int | None:
        mark = qa_comment_mark(run_id)
        return next((comment_id for comment_id in sorted(self.comments.get(pr, {})) if self._is_qa_comment(pr, comment_id, mark)), None)

    def _is_qa_comment(self, pr: int, comment_id: int, mark: str) -> bool:
        mine = comment_id in self.comments.get(pr, {}) and self.comment_authors.get(comment_id) == self.login
        return mine and self.comment_heads.get(comment_id, "").startswith(mark)

    def set_qa_label(self, pr: int, label: str | None) -> None:
        self._write("set_qa_label", pr, label or "")
        current = self.issue_labels.setdefault(pr, set())
        people = {one.casefold() for one in (self.labels.trigger, self.labels.approve, self.labels.stop, self.labels.qa_trigger)}
        current.difference_update({one for one in current if one.casefold().startswith(self.labels.qa_prefix.casefold()) and one.casefold() not in people})
        if label is not None:
            current.add(label)


class CostOf(Protocol):
    """What part 4 implements: a request's, or a QA run's, cost so far, from the usage rows of its runs' `ref.slot`, as of `now`."""

    def __call__(self, request: Request | QaRun, now: float) -> Cost: ...


def zero_cost(request: Request | QaRun, now: float) -> Cost:
    """The stand-in until part 4 lands: nothing counted, every live run pending."""
    pending = sum(1 for run in request.runs if run.status in ("starting", "running"))
    return Cost(0.0, 0.0, 0.0, 0, 0, 0, pending)


def _positive(value: int, name: str) -> None:
    if isinstance(value, bool) or not isinstance(value, int) or value <= 0:
        raise Malformed(f"{name} is a positive whole number")


def _count(value: int, name: str) -> None:
    if isinstance(value, bool) or not isinstance(value, int) or value < 0:
        raise Malformed(f"{name} is a count")
