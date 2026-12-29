"""The GitHub port over `gh`, against a stand-in for `gh` that answers in GitHub's shapes and pages. No network.

`SameAsTheFake` runs the tests of `ports.FakeGitHub` on the real class, so the two cannot drift apart.
"""
import itertools
import json
import os
import re
import sys
import tempfile
import unittest
from datetime import datetime, timezone
from pathlib import Path
from unittest import mock
from urllib.parse import parse_qsl, quote, unquote, urlsplit

import backend_path  # noqa: F401
import factory_sample as sample
import test_factory_ports

from factory import github, ports
from factory.github import GitHub
from factory.model import Labels, Malformed
from factory.worktree import without_settings

T0, HEAD_1, HEAD_2, REPO = sample.T0, sample.HEAD_1, sample.HEAD_2, sample.REPO
BRANCH = "factory/req-0123456789ab-u1-request-store"
NASTY = "-t \"quoted\" 'single' $(touch pwned) `id` ; --admin\r\nsecond line 日本語"


def stamp(at):
    return datetime.fromtimestamp(int(at), timezone.utc).strftime("%Y-%m-%dT%H:%M:%SZ")


class Refusal(Exception):
    """What GitHub says no with: (HTTP status, message)."""


class Gh:
    """`gh` with one repository of GitHub behind it: takes the arguments and standard input, answers what `gh` prints."""

    def __init__(self, repo=REPO, login="factory-bot"):
        self.repo, self.login, self.default_branch = repo, login, "main"
        self.calls = []  # (arguments, standard input, environment), every one
        self.issues, self.timelines, self.labels_on, self.comments = {}, {}, {}, {}
        self.accounts = {}  # login -> (type, permission, role name)
        self.repo_labels = []
        self.pulls, self.runs, self.statuses, self.suites = {}, {}, {}, {}
        self.tags, self.commits, self.branches, self.commit_comments = {}, {}, {}, {}  # for the QA reads and the comment on a tag's commit
        self.rules, self.protection = [], Refusal(404, "Branch not protected")
        self.may_administer = True  # or what GitHub says to a token that may not read the protection
        self.merge_queue = False
        self.fine_grained = False  # a fine-grained token: GitHub does not let it call the Checks API
        self.refuse_merge = None  # what `gh pr merge` prints instead of merging
        self.newest = "0" * 40  # the commit the default branch points at
        self.behind = {}  # head -> how many commits of the default branch it does not hold
        self.broken = []  # [(text in the arguments, answer or exception, whether GitHub did the work first)]
        self.next_id = 1

    def new_id(self):
        self.next_id += 1
        return self.next_id - 1

    # --- what a test sets up

    def add_issue(self, number, title="A title", body="A body", **fields):
        self.issues[number] = {
            "number": number, "title": title, "body": body, "state": "open", "html_url": f"https://github.com/{self.repo}/issues/{number}",
            "repository_url": f"https://api.github.com/repos/{self.repo}", "updated_at": stamp(0), **fields,
        }

    def label(self, issue, name, actor, at, kind="User", permission="write", role=None, event="labeled"):
        """One timeline entry; `actor` None is an account that is gone."""
        if actor is not None:
            self.accounts[actor] = (kind, {"maintain": "write", "triage": "read"}.get(permission, permission), role or permission)
        entry = {"id": self.new_id(), "event": event, "created_at": stamp(at), "label": {"name": name, "color": "ededed"},
                 "actor": None if actor is None else {"login": actor, "type": kind}}
        self.timelines.setdefault(issue, []).append(entry)
        on = self.labels_on.setdefault(issue, set())
        on.add(name) if event == "labeled" else on.discard(name)
        self.touch(issue, at)
        return entry["id"]

    def touch(self, number, at):
        """Setting a label or a timeline entry updates the issue, and the pull request it may be."""
        for found in (self.issues, self.pulls):
            if number in found:
                found[number]["updated_at"] = max(found[number]["updated_at"], stamp(at))

    def entry(self, number, event, at, **fields):
        """A timeline entry of a pull request that is no label: `ready_for_review`, `reopened`, `head_ref_force_pushed`, or a
        `committed` one, which GitHub gives without an id or a `created_at` of its own."""
        if event == "committed":
            entry = {"event": "committed", "sha": fields.get("sha", HEAD_2), "author": {"date": stamp(at)}}
        else:
            entry = {"id": self.new_id(), "event": event, "created_at": stamp(at), "actor": {"login": "author", "type": "User"}, **fields}
        self.timelines.setdefault(number, []).append(entry)
        self.touch(number, at)
        return entry.get("id")

    def unlabel(self, issue, name, actor, at):
        self.label(issue, name, actor, at, event="unlabeled")

    def add_pull(self, number, branch=BRANCH, head=HEAD_1, repo=None, state="open", draft=False, base=None, title="A change", body="What changes.",
                 author="author", author_type="User", permission="write", at=0):
        """A pull request; GitHub lists it as an issue too, with a `pull_request` key."""
        self.pulls[number] = {
            "number": number, "html_url": f"https://github.com/{self.repo}/pull/{number}", "state": state, "draft": draft, "merged_at": None,
            "merge_commit_sha": "e" * 40, "head": {"ref": branch, "sha": head, "repo": {"full_name": repo or self.repo, "pushed_at": stamp(at)}},
            "base": {"ref": base or self.default_branch}, "title": title, "body": body, "user": {"login": author, "type": author_type},
            "created_at": stamp(at), "updated_at": stamp(at),
        }
        self.accounts.setdefault(author, (author_type, {"maintain": "write", "triage": "read"}.get(permission, permission), permission))
        self.issues[number] = {
            "number": number, "title": title, "body": body, "state": state, "html_url": self.pulls[number]["html_url"],
            "repository_url": f"https://api.github.com/repos/{self.repo}", "updated_at": stamp(at),
            "pull_request": {"url": f"https://api.github.com/repos/{self.repo}/pulls/{number}"},
        }
        self.timelines.setdefault(number, [])

    def add_tag(self, name, sha, message=""):
        """A tag: annotated when it has a message (a tag object before the commit), lightweight else."""
        self.tags[name] = (sha, message)
        self.commits.setdefault(sha, f"commit {sha[:7]}")

    def add_commit(self, sha, message=""):
        self.commits[sha] = message or f"commit {sha[:7]}"

    def add_run(self, head, name, conclusion="success", suite=1, app="github-actions"):
        """A check run in a suite; `conclusion` None is one that has not finished."""
        run = {"id": self.new_id(), "name": name, "status": "completed" if conclusion else "in_progress", "conclusion": conclusion,
               "head_sha": head, "check_suite": {"id": suite}, "app": {"slug": app}}
        self.runs.setdefault(head, []).append(run)
        mine = [one["conclusion"] for one in self.latest(head) if one["check_suite"]["id"] == suite]
        ended = next((one for one in mine if one not in ("success", "skipped", "neutral", None)), "success" if "success" in mine else mine[0])
        self.add_suite(head, suite, None if None in mine else ended, app, len(mine))

    def add_suite(self, head, suite, conclusion, app="github-actions", count=0):
        self.suites.setdefault(head, {})[suite] = {
            "id": suite, "status": "completed" if conclusion else "queued", "conclusion": conclusion, "app": {"slug": app}, "latest_check_runs_count": count}

    def latest(self, head):
        """GitHub's `filter=latest`: a re-run replaces the run of the same name in the same suite."""
        return list({(run["check_suite"]["id"], run["name"]): run for run in self.runs.get(head, [])}.values())

    def written(self):
        """The calls that change something, as (method or `pr` subcommand, path or number, JSON sent)."""
        found = []
        for args, stdin, _ in self.calls:
            if args[0] == "pr":
                found.append((args[1], args[2], None))
            elif args[args.index("--method") + 1] != "GET" and args[-1] != "graphql":
                found.append((args[args.index("--method") + 1], args[-1].removeprefix(f"repos/{self.repo}/"), json.loads(stdin) if stdin else None))
        return found

    # --- gh

    def __call__(self, args, stdin, env):
        self.calls.append((args, stdin, env))
        line = " ".join(args)
        for index, (text, answer, done_first) in enumerate(self.broken):
            if text in line:
                del self.broken[index]
                if done_first:
                    self.answer(args, stdin)
                if isinstance(answer, Exception):
                    raise answer
                return answer
        try:
            return self.answer(args, stdin)
        except Refusal as error:
            status, message = error.args
            return 1, json.dumps({"message": message, "status": str(status)}).encode(), f"gh: {message} (HTTP {status})\n".encode()

    def answer(self, args, stdin):
        if args[0] == "pr":
            return self.pr_command(args)
        assert args[0] == "api", args
        assert re.fullmatch(r"[A-Za-z0-9/_.~?&=:%+-]+", args[-1]), f"not a path that can be sent: {args[-1]}"
        url = urlsplit(args[-1])
        query = dict(parse_qsl(url.query))
        found = self.rest(args[args.index("--method") + 1], url.path, query, json.loads(stdin) if "--input" in args else None)
        if "--paginate" in args or "per_page" in query:
            key = None if isinstance(found, list) else next(name for name, value in found.items() if isinstance(value, list))
            items, size = found if key is None else found[key], int(query.get("per_page", 30))
            pages = [items[start:start + size] for start in range(0, len(items), size)] or [[]]
            pages = pages if key is None else [{"total_count": len(items), **found, key: page} for page in pages]
            assert ("--slurp" in args) <= ("--paginate" in args), "gh takes --slurp only with --paginate"
            page = int(query.get("page", 1))  # one page asked for by number, as the QA read of the pull requests does
            found = pages if "--slurp" in args else (pages[page - 1] if page <= len(pages) else [])
        return 0, re.sub("[\ud800-\udfff]", lambda half: f"\\u{ord(half[0]):04x}", json.dumps(found, ensure_ascii=False)).encode("utf-8"), b""

    def pr_command(self, args):
        _, command, number, *flags = args
        pull = self.pulls[int(number)]
        assert flags[:2] == ["--repo", self.repo]
        if command == "ready":
            pull["draft"] = False
        elif self.refuse_merge:
            return 1, b"", self.refuse_merge.encode()
        elif flags[4] != pull["head"]["sha"]:
            return 1, b"", b"GraphQL: Head branch was modified. Review and try the merge again. (mergePullRequest)\n"
        else:
            pull.update(merged_at=stamp(T0), merge_commit_sha=f"{int(number):040x}", state="closed")
        return 0, b"", b""

    def rest(self, method, path, query, sent):
        if path == "user":
            return {"login": self.login, "type": "User"}
        if path == "graphql":
            assert (sent["query"], sent["variables"]["number"] in self.pulls) == (github.MERGE_QUEUE, True)
            return {"data": {"repository": {"pullRequest": {"isMergeQueueEnabled": self.merge_queue}}}}
        assert path.startswith(f"repos/{self.repo}"), path
        path = path.removeprefix(f"repos/{self.repo}").lstrip("/")
        for verb, pattern, serve in (
            ("GET", r"", lambda: {"default_branch": self.default_branch}),
            ("GET", r"issues", lambda: self.list_issues(query)),
            ("GET", r"issues/(\d+)", lambda n: self.known(self.issues, n)),
            ("GET", r"issues/(\d+)/timeline", lambda n: self.timelines.get(int(n), [])),
            ("GET", r"issues/(\d+)/labels", lambda n: [{"name": name} for name in sorted(self.labels_on.get(int(n), ()))]),
            ("POST", r"issues/(\d+)/labels", lambda n: self.labels_on.setdefault(int(n), set()).update(sent["labels"])),
            ("DELETE", r"issues/(\d+)/labels/([^/]+)", self.take_label_off),
            ("GET", r"issues/(\d+)/comments", lambda n: self.comments.get(int(n), [])),
            ("POST", r"issues/(\d+)/comments", lambda n: self.add_comment(int(n), self.login, sent["body"])),
            ("GET", r"issues/comments/(\d+)", lambda n: self.edit_comment(int(n))),
            ("PATCH", r"issues/comments/(\d+)", lambda n: self.edit_comment(int(n), sent["body"])),
            ("GET", r"collaborators/([^/]+)/permission", self.permission),
            ("GET", r"labels", lambda: self.repo_labels),
            ("POST", r"labels", lambda: self.repo_labels.append(sent)),
            ("GET", r"actions/runs", lambda: {"workflow_runs": self.workflow_runs(**query)}),
            ("GET", r"actions/runs/(\d+)/jobs", lambda n: {"jobs": self.jobs(int(n), query["filter"])}),
            ("GET", r"commits/(\w+)/check-(?:runs|suites)", self.no_checks_api if self.fine_grained else None),
            ("GET", r"commits/(\w+)/check-runs", lambda sha: {"check_runs": self.latest(sha) if query["filter"] == "latest" else self.runs.get(sha, [])}),
            ("GET", r"commits/(\w+)/status", lambda sha: {"state": "pending", "statuses": self.statuses.get(sha, [])}),
            ("GET", r"commits/(\w+)/check-suites", lambda sha: {"check_suites": list(self.suites.get(sha, {}).values())}),
            ("POST", r"commits/(\w+)/comments", lambda sha: self.comment_on_commit(sha, sent["body"])),
            ("GET", r"commits/([^?]+)", self.commit),
            ("GET", r"git/ref/tags/(.+)", self.tag_ref),
            ("GET", r"git/tags/(\w+)", self.tag_object),
            ("GET", r"pulls", lambda: self.list_pulls(query)),
            ("GET", r"pulls/(\d+)", lambda n: self.known(self.pulls, n)),
            ("POST", r"pulls", lambda: self.open_pull(sent)),
            ("PATCH", r"pulls/(\d+)", lambda n: self.known(self.pulls, n) | {"title": sent["title"], "body": sent["body"]}),
            ("GET", r"rules/branches/([^/]+)", lambda branch: self.rules if unquote(branch) == self.default_branch else []),
            ("GET", r"branches/([^/]+)/protection", self.own_protection),
            ("GET", r"branches/([^/]+)", self.branch),
            ("GET", r"compare/(\w+)\.\.\.(\w+)", self.compare),
        ):
            match = re.fullmatch(pattern, path)
            if verb == method and match and serve:
                return serve(*match.groups())
        raise AssertionError(f"no such call: {method} {path}")

    def no_checks_api(self, _):
        raise Refusal(403, "Resource not accessible by personal access token")

    def workflow_runs(self, head_sha, per_page="100"):
        """The suites of GitHub Actions as its workflow runs: the run of suite 1 is 5001."""
        return [{"id": 5000 + number, "head_sha": head_sha, "status": suite["status"], "conclusion": suite["conclusion"]}
                for number, suite in self.suites.get(head_sha, {}).items() if suite["app"]["slug"] == "github-actions"]

    def jobs(self, run, which):
        assert which == "latest"
        return [{name: value for name, value in one.items() if name not in ("app", "check_suite")}
                for head in self.runs for one in self.latest(head) if one["check_suite"]["id"] == run - 5000]

    def known(self, where, number):
        if int(number) not in where:
            raise Refusal(404, "Not Found")
        return where[int(number)]

    def list_issues(self, query):
        found = [issue for number, issue in self.issues.items() if query["labels"].casefold() in {name.casefold() for name in self.labels_on.get(number, ())}]
        return [issue for issue in found if issue["state"] == query["state"] and issue["updated_at"] >= query.get("since", "")]

    def list_pulls(self, query):
        if "head" not in query:  # the QA read: every open one, the last updated first
            assert (query["state"], query["sort"], query["direction"]) == ("open", "updated", "desc"), query
            return sorted((pull for pull in self.pulls.values() if pull["state"] == "open"), key=lambda pull: pull["updated_at"], reverse=True)
        owner, _, branch = query["head"].partition(":")
        assert owner == self.repo.partition("/")[0]
        return [pull for pull in reversed(self.pulls.values()) if query["state"] in (pull["state"], "all") and pull["head"]["ref"] == branch]

    def commit(self, ref):
        """`commits/<ref>`: a branch, a tag or a sha; GitHub says 422 to a name it knows no commit for."""
        ref = unquote(ref)
        sha = self.branches.get(ref, self.tags.get(ref, (None,))[0] if ref in self.tags else ref)
        if sha not in self.commits:
            raise Refusal(422, f"No commit found for SHA: {ref}")
        return {"sha": sha, "html_url": f"https://github.com/{self.repo}/commit/{sha}", "commit": {"message": self.commits[sha]}}

    def tag_ref(self, name):
        if unquote(name) not in self.tags:
            raise Refusal(404, "Not Found")
        sha, message = self.tags[unquote(name)]
        kind, pointed = ("tag", self.tag_sha(unquote(name))) if message else ("commit", sha)
        return {"ref": f"refs/tags/{unquote(name)}", "object": {"type": kind, "sha": pointed}}

    def tag_sha(self, name):
        """The sha of the tag object of an annotated tag: any forty hex digits that are not the commit's."""
        return f"{sum(map(ord, name)):040x}"

    def tag_object(self, tag_sha):
        for name, (sha, message) in self.tags.items():
            if message and self.tag_sha(name) == tag_sha:
                return {"sha": tag_sha, "tag": name, "message": message, "object": {"type": "commit", "sha": sha}}
        raise Refusal(404, "Not Found")

    def comment_on_commit(self, sha, body):
        comment = {"id": self.new_id(), "user": {"login": self.login}, "body": body}
        self.commit_comments.setdefault(sha, []).append(comment)
        return comment

    def open_pull(self, sent):
        assert sent["base"] == self.default_branch
        if any(pull["base"]["ref"] == sent["base"] for pull in self.list_pulls({"state": "open", "head": f"{self.repo.partition('/')[0]}:{sent['head']}"})):
            raise Refusal(422, "Validation Failed")
        number = 100 + len(self.pulls)
        self.add_pull(number, sent["head"], draft=sent["draft"], base=sent["base"])
        return self.pulls[number]

    def permission(self, login):
        kind, permission, role = self.accounts.get(unquote(login)) or (None, None, None)
        if kind is None:
            raise Refusal(404, f"{unquote(login)} is not a user")
        return {"permission": permission, "role_name": role, "user": {"login": unquote(login), "type": kind}}

    def take_label_off(self, number, name):
        if unquote(name) not in self.labels_on.get(int(number), ()):
            raise Refusal(404, "Label does not exist")
        self.labels_on[int(number)].discard(unquote(name))
        entries = self.timelines.setdefault(int(number), [])  # its entry is of the same second as the last one: the hardest order to read
        entries.append({"id": self.new_id(), "event": "unlabeled", "created_at": max((one.get("created_at", stamp(0)) for one in entries), default=stamp(0)),
                        "label": {"name": unquote(name)}, "actor": {"login": self.login, "type": "User"}})
        return [{"name": one} for one in self.labels_on[int(number)]]

    def add_comment(self, issue, author, body):
        self.comments.setdefault(issue, []).append({
            "id": self.new_id(), "user": author and {"login": author}, "body": body, "issue_url": f"https://api.github.com/repos/{self.repo}/issues/{issue}"})
        return self.comments[issue][-1]

    def edit_comment(self, comment_id, body=None):
        """The comment, with a new body when one is given."""
        for comment in (one for found in self.comments.values() for one in found if one["id"] == comment_id):
            comment["body"] = comment["body"] if body is None else body
            return comment
        raise Refusal(404, "Not Found")

    def branch(self, branch):
        """What GitHub shows of a branch to everyone, as read from public repositories without any rights on them."""
        assert unquote(branch) == self.default_branch
        own = None if isinstance(self.protection, Refusal) else self.protection
        required = (own or {}).get("required_status_checks") or {}
        return {"name": self.default_branch, "commit": {"sha": self.newest}, "protected": own is not None or bool(self.rules), "protection": {
            "enabled": own is not None,
            "required_status_checks": {"enforcement_level": "everyone" if required else "off", "contexts": [], "checks": [], **required}}}

    def compare(self, base, head):
        """`base...head` as GitHub answers it: `ahead_by` is of the head, `behind_by` of the base."""
        assert base == self.newest
        behind = self.behind.get(head, 0)
        return {"status": "diverged" if behind else "ahead", "ahead_by": 1, "behind_by": behind, "total_commits": 1, "commits": [{"sha": head}]}

    def own_protection(self, branch):
        assert unquote(branch) == self.default_branch
        if self.may_administer is not True:
            raise self.may_administer
        if isinstance(self.protection, Refusal):
            raise self.protection
        return self.protection


class Case(unittest.TestCase):
    """A `GitHub` over the stand-in, a clock to move, and files to write from."""

    per_hour = 60

    def setUp(self):
        self.now = T0
        self.gh = Gh()
        self.api = GitHub(REPO, per_hour=self.per_hour, clock=lambda: self.now, run=self.gh, environ={})
        folder = tempfile.TemporaryDirectory()
        self.addCleanup(folder.cleanup)
        self.folder = Path(folder.name)

    def file(self, text, name="text.md"):
        path = self.folder / name
        path.write_bytes(text.encode("utf-8"))
        return str(path)


# --- the same behaviour as the fake ----------------------------------------------------------------------------------


class GitHubOnGh(GitHub):
    """`GitHub` with the handles `FakeGitHub` gives its tests, each one turned into GitHub's side of the stand-in."""

    def __init__(self, repo, labels=None, per_hour=60):
        self.now, self.gh = 0.0, Gh(repo)
        self.login = self.gh.login
        super().__init__(repo, labels, per_hour, clock=lambda: self.now, run=self.gh, environ={})

    def add_issue(self, number, title, body):
        self.gh.add_issue(number, title, body)
        return self.issue_input(number)

    edit_issue = add_issue

    def label(self, issue, label, actor, actor_type="User", permission="write", at=None):
        at = self.now if at is None else at
        event_id = self.gh.label(issue, label, actor, at, actor_type, permission)
        return ports.LabelEvent(issue, label, actor, actor_type, permission, at, event_id)

    def unlabel(self, issue, label):
        self.gh.take_label_off(issue, quote(label))

    def set_checks(self, head, result, failed=(), total=0):
        for index in range(total):
            self.gh.add_run(head, failed[index] if index < len(failed) else f"other {index}", "failure" if index < len(failed) else "success")

    def push(self, number, head, backdated=False):
        self.gh.pulls[number]["head"]["sha"] = head
        self.gh.pulls[number]["head"]["repo"]["pushed_at"] = stamp(self.now)
        self.gh.entry(number, "committed", self.now, sha=head)
        if backdated:  # GitHub places the entry by the commit's own date, which the pusher chose: here, before everything else
            self.gh.timelines[number].insert(0, self.gh.timelines[number].pop())

    def close(self, number):
        self.gh.pulls[number]["state"] = "closed"
        if number in self.gh.issues:
            self.gh.issues[number]["state"] = "closed"

    def add_pull_request(self, number, title="A change", body="What changes.", author="author", author_type="User", permission="write",
                         branch="feature", head=HEAD_1, draft=False, at=None, base="main", fork=None):
        self.gh.add_pull(number, branch, head, repo=fork, draft=draft, base=base, title=title, body=body, author=author, author_type=author_type,
                         permission=permission, at=self.now if at is None else at)
        return self.pr(number)

    def ready(self, number, at=None):
        self.gh.pulls[number]["draft"] = False
        return self.gh.entry(number, "ready_for_review", self.now if at is None else at)

    def reopen(self, number, at=None):
        self.gh.pulls[number]["state"] = self.gh.issues[number]["state"] = "open"
        return self.gh.entry(number, "reopened", self.now if at is None else at)

    def force_push(self, number, head):
        self.gh.pulls[number]["head"]["sha"] = head
        self.gh.pulls[number]["head"]["repo"]["pushed_at"] = stamp(self.now)
        self.gh.entry(number, "head_ref_force_pushed", self.now)

    def add_tag(self, name, sha, message=""):
        self.gh.add_tag(name, sha, message)

    def add_branch(self, name, sha):
        self.gh.branches[name] = sha
        self.gh.commits.setdefault(sha, f"commit {sha[:7]}")

    def add_commit(self, sha, message=""):
        self.gh.add_commit(sha, message)

    @property
    def commit_comments(self):
        return {sha: [comment["id"] for comment in found] for sha, found in self.gh.commit_comments.items()}

    def add_comment(self, issue, author, text):
        return self.gh.add_comment(issue, author, text)["id"]

    @property
    def comments(self):
        return {issue: [comment["id"] for comment in found] for issue, found in self.gh.comments.items()}

    @property
    def comment_heads(self):
        return {comment["id"]: comment["body"].split("\n", 1)[0] for found in self.gh.comments.values() for comment in found}

    @property
    def issue_labels(self):
        return self.gh.labels_on

    @property
    def writes(self):
        found = []
        for args, _, _ in self.gh.calls:
            if args[:2] == ["pr", "merge"]:
                found.append(("merge", int(args[2]), " ".join(args[5:])))
            elif "DELETE" in args:
                issue, _, label = args[-1].partition("/issues/")[2].partition("/labels/")
                found.append(("remove_label", int(issue), unquote(label)))
        return found


class SameAsTheFake(test_factory_ports.FakeGitHubTest):
    def setUp(self):
        folder = tempfile.TemporaryDirectory()
        self.addCleanup(folder.cleanup)
        self.addCleanup(os.chdir, os.getcwd())
        os.chdir(folder.name)
        for name in ("pr-title.txt", "pr-body.md", "status.md", "t", "b"):  # the names those tests write from
            Path(name).write_text("text", encoding="utf-8")
        self.gh = GitHubOnGh(sample.REPO, per_hour=3)
        self.gh.now = sample.T0
        self.gh.add_issue(42, "Show each request's cost on the list", "What & why ...")

    def into_another_branch(self, number):
        self.gh.gh.pulls[number]["base"]["ref"] = "old-release"

    def left_behind(self, head):
        self.gh.gh.behind[head] = 1


# --- labels: who set them, and when ----------------------------------------------------------------------------------


class LabelEventTest(Case):
    def setUp(self):
        super().setUp()
        self.gh.add_issue(42)

    def test_the_material_of_the_permission_rule(self):
        for actor, kind, permission, role, expected, authorized in (
            ("owner", "User", "admin", None, "admin", True),
            ("lead", "User", "maintain", None, "maintain", True),
            ("dev", "User", "write", None, "write", True),
            ("dev-custom", "User", "write", "release manager", "write", True),  # a custom role counts as what it is built on
            ("helper", "User", "triage", None, "triage", False),
            ("sly", "User", "read", "admin", "read", False),  # a custom role called admin is not one
            ("reader", "User", "read", None, "read", False),
            ("stranger", "User", "none", "", "none", False),
            ("dependabot[bot]", "Bot", "write", None, "write", False),
            ("imported", "Mannequin", "admin", None, "admin", False),
        ):
            with self.subTest(actor):
                self.gh.timelines.clear()
                self.gh.label(42, "factory", actor, T0 + 1, kind, permission, role)
                [event] = self.api.trigger_events(T0)
                self.assertEqual((event.actor, event.actor_type, event.permission, event.authorized), (actor, kind, expected, authorized))

    def test_an_account_that_is_gone_sets_nothing_off(self):
        self.gh.accounts["ghost"] = ("User", "read", "read")  # GitHub's stand-in for such accounts can read a public repository
        self.gh.add_issue(43)
        self.gh.label(42, "factory", None, T0 + 1)  # GitHub has no actor any more
        self.gh.label(43, "factory", "left", T0 + 2, permission="admin")
        del self.gh.accounts["left"]  # it has a name, and the permission call answers 404
        events = self.api.trigger_events(T0)
        self.assertEqual([(event.actor, event.permission, event.authorized) for event in events], [("ghost", "none", False), ("left", "none", False)])

    def test_a_kind_of_account_this_code_does_not_know_is_not_a_person(self):
        self.gh.label(42, "factory", "agent-7", T0 + 1, "Agent", "admin")
        [event] = self.api.trigger_events(T0)
        self.assertFalse(event.authorized)

    def test_the_permission_is_the_one_held_when_it_is_read(self):
        self.gh.label(42, "factory:approved", "dev", T0 + 1)
        self.assertTrue(self.api.approval_event(42, T0).authorized)
        self.gh.accounts["dev"] = ("User", "read", "read")
        self.assertFalse(self.api.approval_event(42, T0).authorized)

    def test_a_permission_that_cannot_be_read_is_an_error_and_not_a_no(self):
        self.gh.label(42, "factory", "dev", T0 + 1)
        self.gh.broken.append(("/permission", (1, b"{}", b"gh: Must have push access to view collaborator permission. (HTTP 403)"), False))
        with self.assertRaises(ports.GitHubError):
            self.api.trigger_events(T0)

    def test_the_trigger_set_twice_on_one_issue_is_one_event_of_who_set_it_last(self):
        self.gh.label(42, "factory", "dev", T0 + 1)
        self.gh.unlabel(42, "factory", "helper", T0 + 2)
        second = self.gh.label(42, "factory", "helper", T0 + 3, permission="triage")
        [event] = self.api.trigger_events(T0)
        self.assertEqual((event.issue, event.event_id, event.actor, event.authorized), (42, second, "helper", False))
        self.gh.unlabel(42, "factory", "dev", T0 + 4)
        self.assertEqual(self.api.trigger_events(T0), [])
        third = self.gh.label(42, "factory", "dev", T0 + 4)  # the same second
        self.assertEqual([(event.event_id, event.authorized) for event in self.api.trigger_events(T0 + 3)], [(third, True)])
        self.assertEqual(self.api.trigger_events(T0 + 4), [])

    def test_one_second_is_read_in_the_order_it_happened(self):
        for label, read in (("factory", lambda: self.api.trigger_events(T0)[0]), ("factory:approved", lambda: self.api.approval_event(42, T0))):
            with self.subTest(label):
                self.gh.timelines.clear()
                self.gh.label(42, label, "dev", T0 + 1)
                self.gh.unlabel(42, label, "dev", T0 + 1)
                self.gh.label(42, label, "helper", T0 + 1, permission="triage")
                self.gh.timelines[42].reverse()  # whatever order the answer has
                self.assertEqual((read().actor, read().authorized), ("helper", False))

    def test_a_label_that_went_off_without_an_entry_is_of_who_set_it_after(self):
        for label, read in (("factory", lambda: self.api.trigger_events(T0)[0]), ("factory:approved", lambda: self.api.approval_event(42, T0))):
            with self.subTest(label):
                self.gh.label(42, label, "dev", T0 + 1)
                self.gh.label(42, label, "helper", T0 + 9, permission="triage")
                self.assertEqual((read().actor, read().authorized), ("helper", False))

    def test_only_open_issues_that_carry_the_label_are_read(self):
        self.gh.add_issue(43, state="closed")
        self.gh.add_issue(44, pull_request={"url": "..."})
        self.gh.add_issue(45)
        self.gh.add_issue(46)
        for issue in (42, 43, 44, 45):
            self.gh.label(issue, "factory", "dev", T0 + issue)
        self.gh.unlabel(45, "factory", "dev", T0 + 50)
        self.gh.label(46, "日本語 ラベル", "dev", T0 + 1)
        self.assertEqual([event.issue for event in self.api.trigger_events(T0)], [42])
        self.assertIn(f"since={stamp(T0)}", self.gh.calls[0][0][-1])
        self.assertEqual([event.issue for event in self.api.trigger_events(0.0)], [42])

    def test_labels_with_spaces_and_another_case_are_the_same_label(self):
        api = GitHub(REPO, Labels(trigger="start the factory", approve="plan ok", stop="stop it"), run=self.gh, environ={})
        self.gh.label(42, "Start the Factory", "dev", T0 + 1)
        self.gh.label(42, "日本語 ラベル", "dev", T0 + 2)
        self.gh.label(42, "Plan OK", "dev", T0 + 3)
        self.assertEqual([event.label for event in api.trigger_events(T0)], ["start the factory"])
        self.assertIn("&labels=start%20the%20factory&", self.gh.calls[0][0][-1])
        self.assertEqual(api.approval_event(42, T0).label, "plan ok")

    def test_every_page_is_read(self):
        for index in range(230):
            self.gh.label(42, "chatter", "dev", T0 + 1, event="labeled" if index % 2 == 0 else "unlabeled")
        self.gh.label(42, "factory:approved", "dev", T0 + 2)
        self.assertIsNotNone(self.api.approval_event(42, T0))
        for number in range(1000, 1130):
            self.gh.add_issue(number)
            self.gh.label(number, "factory", "dev", T0 + number)
        self.assertEqual(len(self.api.trigger_events(T0)), 130)

    def test_an_approval_taken_off_and_set_again_is_the_newer_one(self):
        self.gh.label(42, "factory:approved", "dev", T0 + 10)
        self.gh.unlabel(42, "factory:approved", "dev", T0 + 20)
        self.assertIsNone(self.api.approval_event(42, T0))  # taken back: nobody approves now
        newer = self.gh.label(42, "factory:approved", "owner", T0 + 30, permission="admin")
        self.assertEqual(self.api.approval_event(42, T0).event_id, newer)
        self.assertEqual(self.api.approval_event(42, T0 + 25).event_id, newer)
        self.assertIsNone(self.api.approval_event(42, T0 + 31))

    def test_someone_without_the_permission_does_not_hide_the_maintainer(self):
        for label, read in (("factory:approved", self.api.approval_event), ("factory:stop", self.api.stop_event)):
            with self.subTest(label):
                self.gh.label(42, label, "helper", T0 + 10, permission="triage")
                self.assertFalse(read(42, T0).authorized)
                self.gh.unlabel(42, label, "dev", T0 + 20)
                self.gh.label(42, label, "dev", T0 + 20)  # the same second: GitHub's order decides
                self.assertTrue(read(42, T0).authorized)

    def test_the_same_second_counts_for_an_approval_and_not_for_a_stop(self):
        self.gh.label(42, "factory:approved", "dev", T0 + 5)
        self.gh.label(42, "factory:stop", "dev", T0 + 5)
        self.assertIsNotNone(self.api.approval_event(42, T0 + 5.9))
        self.assertIsNone(self.api.approval_event(42, T0 + 6))
        self.assertIsNone(self.api.stop_event(42, T0 + 5))
        self.assertIsNotNone(self.api.stop_event(42, T0 + 4.9))


class IssueInputTest(Case):
    def test_the_text_is_what_github_has(self):
        for title, body in (("T", None), ("T", ""), (NASTY, NASTY), ("T", "one\r\ntwo\r\n"), ("題名", "x" * 65536)):
            with self.subTest(body=(body or "")[:10]):
                self.gh.add_issue(42, title, body)
                found = self.api.issue_input(42)
                self.assertEqual((found.title, found.body, found.read_at), (title, body or "", T0))
                self.assertEqual(found.hash, ports.input_hash(title, body or ""))

    def test_what_is_not_an_issue_of_this_repository_is_an_error(self):
        self.gh.add_issue(12, pull_request={"url": "..."})
        self.gh.add_issue(13, repository_url="https://api.github.com/repos/someone/elsewhere")  # moved: GitHub answers from the new place
        self.gh.issues[14] = {"message": "another shape"}
        for number in (12, 13, 14, 15):
            with self.subTest(number), self.assertRaises(ports.GitHubError):
                self.api.issue_input(number)


# --- checks ----------------------------------------------------------------------------------------------------------


# GitHub's own answer for a private repository of a person on the free plan, as read from it, and the line `gh` makes of it. The
# branch's own protection has the same words.
NO_RULESETS = (
    1,
    b'[{"message":"Upgrade to GitHub Pro or make this repository public to enable this feature.",'
    b'"documentation_url":"https://docs.github.com/rest/repos/rules#get-rules-for-a-branch","status":"403"}]',
    b"gh: Upgrade to GitHub Pro or make this repository public to enable this feature. (HTTP 403)\n",
)


# What GitHub says about a branch's protection to a token without administration rights: to a fine-grained one by its documents,
# and to an account that has no rights on a public repository, as read from four of them.
MAY_NOT_ADMINISTER = (Refusal(403, "Resource not accessible by personal access token"), Refusal(404, "Not Found"))


class ChecksTest(Case):
    def result(self):
        found = self.api.checks(HEAD_1)
        return found.result, found.total, found.failed

    def test_green_needs_a_success_and_nothing_that_did_not_pass(self):
        for conclusions, expected in (
            ((), ("pending", 0, ())),
            (("success", "success"), ("green", 2, ())),
            (("success", None), ("pending", 2, ())),
            (("success", "skipped"), ("green", 2, ())),
            (("success", "neutral", "skipped"), ("green", 3, ())),
            (("skipped", "skipped"), ("pending", 2, ())),
            (("neutral", "skipped"), ("pending", 2, ())),
            (("success", "skipped", None), ("pending", 3, ())),
            (("failure", "skipped"), ("red", 2, ("check 0",))),
            (("cancelled", "skipped", "success"), ("red", 3, ("check 0",))),
            (("success", "a new kind of end"), ("red", 2, ("check 1",))),
            (("success", "failure"), ("red", 2, ("check 1",))),
            (("failure", None), ("red", 2, ("check 0",))),
            (("success", "cancelled"), ("red", 2, ("check 1",))),
            (("timed_out", "action_required", "startup_failure", "stale"), ("red", 4, ("check 0", "check 1", "check 2", "check 3"))),
        ):
            with self.subTest(conclusions):
                self.gh.runs.clear()
                self.gh.suites.clear()
                for index, conclusion in enumerate(conclusions):
                    self.gh.add_run(HEAD_1, f"check {index}", conclusion)
                self.assertEqual(self.result(), expected)

    def test_a_rerun_replaces_its_run_and_another_suite_of_the_same_name_does_not(self):
        self.gh.add_run(HEAD_1, "check", "failure", suite=1)
        self.gh.add_run(HEAD_1, "check", "success", suite=1)  # run again
        self.assertEqual(self.result(), ("green", 1, ()))
        self.gh.add_run(HEAD_1, "check", "failure", suite=2)  # another workflow with a job of that name
        self.gh.add_run(HEAD_1, "check", "success", suite=3)
        self.assertEqual(self.result(), ("red", 3, ("check",)))

    def test_another_apps_green_does_not_stand_in_for_a_workflow_that_was_skipped(self):
        self.gh.add_run(HEAD_1, "build", "skipped", suite=1)
        self.gh.add_run(HEAD_1, "test", "skipped", suite=1)
        self.gh.add_run(HEAD_1, "preview", "success", suite=2, app="some-app")
        self.assertEqual(self.result(), ("pending", 3, ()))
        self.gh.add_run(HEAD_1, "lint", "success", suite=3)  # a job of GitHub Actions
        self.assertEqual(self.result()[0], "green")

    def test_a_workflow_that_ended_without_one_job_is_still_one_that_did_not_pass(self):
        self.gh.add_suite(HEAD_1, 1, "skipped")
        self.gh.add_run(HEAD_1, "preview", "success", suite=2, app="some-app")
        self.assertEqual(self.result(), ("pending", 1, ()))

    def test_a_commit_status_does_not_stand_in_for_a_workflow_that_was_skipped(self):
        self.gh.add_run(HEAD_1, "test", "skipped")
        self.gh.statuses[HEAD_1] = [{"context": "deploy", "state": "success"}]
        self.assertEqual(self.result(), ("pending", 2, ()))

    def test_a_repository_without_github_actions_goes_by_its_own_checks(self):
        self.gh.statuses[HEAD_1] = [{"context": "deploy", "state": "success"}]
        self.assertEqual(self.result(), ("green", 1, ()))
        self.gh.add_run(HEAD_1, "check", "success", app="some-app")
        self.gh.add_run(HEAD_1, "optional", "skipped", app="some-app")
        self.assertEqual(self.result(), ("green", 3, ()))

    def test_every_required_check_has_to_be_there(self):
        self.gh.default_branch = "release/next"
        self.gh.add_run(HEAD_1, "lint")
        ruleset = {"type": "required_status_checks", "parameters": {"required_status_checks": [{"context": "test (3.12)"}]}}
        own = {"required_status_checks": {"contexts": ["deploy"]}, "allow_force_pushes": {"enabled": False}}
        none = Refusal(404, "Branch not protected")
        for (name, rules, protection), may_administer in itertools.product(
            (("a ruleset", [ruleset], none), ("its own", [], own), ("both", [ruleset], own)), (True, *MAY_NOT_ADMINISTER),
        ):
            with self.subTest(name, may_administer=may_administer):
                self.gh.rules, self.gh.protection, self.gh.may_administer = rules, protection, may_administer
                self.gh.runs[HEAD_1], self.gh.statuses[HEAD_1] = self.gh.runs[HEAD_1][:1], []
                self.assertEqual(self.result(), ("pending", 1, ()))
                self.gh.add_run(HEAD_1, "Test (3.12)", "success", suite=2)  # not that name
                self.assertEqual(self.result()[0], "pending")
                self.gh.add_run(HEAD_1, "test (3.12)", "skipped", suite=3)  # there, and GitHub lets a skipped one through too
                self.gh.statuses[HEAD_1] = [{"context": "deploy", "state": "success"}]
                self.assertEqual(self.result()[0], "green")

    def test_a_refused_protection_is_not_read_as_no_protection(self):
        self.gh.add_run(HEAD_1, "check")
        for said in (
            "Rate Limit Exceeded (HTTP 403)", "API rate limit exceeded for user ID 1. (HTTP 403)", "Forbidden (HTTP 403)",
            "You have triggered an abuse detection mechanism. (HTTP 403)", "Resource protected by organization SAML enforcement. (HTTP 403)",
            "Upgrade to GitHub Team or make this repository public to enable this feature. (HTTP 403)",
            "Resource not accessible by personal access token (HTTP 401)", "Too Many Requests (HTTP 429)", "Bad Gateway (HTTP 502)", "no route to host",
        ):
            for read in (lambda: self.api.checks(HEAD_1), self.api.default_branch_protection):
                self.gh.broken = [("/protection", (1, b"{}", f"gh: {said}".encode()), False)]
                with self.subTest(said), self.assertRaises(ports.GitHubError):
                    read()

    def test_an_empty_protection_is_an_error(self):
        self.gh.add_run(HEAD_1, "check")
        for out in (b"", b"\n", b"null", b"[]", b"{}", b"false", b'"none"', b"{"):
            for read in (lambda: self.api.checks(HEAD_1), self.api.default_branch_protection):
                self.gh.broken = [("/protection", (0, out, b""), False)]
                with self.subTest(out), self.assertRaises(ports.GitHubError):
                    read()

    def test_a_branch_that_does_not_tell_is_an_error(self):
        """The second way to the branch's own protection, for a token without administration rights."""
        self.gh.add_run(HEAD_1, "check")
        off = {"enabled": True, "required_status_checks": {"enforcement_level": "off", "contexts": [], "checks": []}}
        odd = [b"", b"null", b"[]", b"{}", b"{", *(json.dumps(one).encode() for one in (
            {"protection": off}, {"protected": None, "protection": off}, {"protected": "false", "protection": off}, {"protected": 0, "protection": off},
            {"protected": True}, {"protected": True, "protection": None}, {"protected": True, "protection": []},
            *({"protected": True, "protection": {"enabled": True, "required_status_checks": required}}
              for required in ({}, [], "", {"enforcement_level": "everyone"}, {"contexts": None, "checks": None}, {"checks": [{}]}, {"contexts": [7]})),
        ))]
        refused = [(1, b"{}", f"gh: {said}".encode()) for said in (
            "Not Found (HTTP 404)", "Resource not accessible by personal access token (HTTP 403)", "API rate limit exceeded (HTTP 403)",
            "Branch not protected (HTTP 404)", "Bad Gateway (HTTP 502)", "no route to host")]
        for may_not, answer in itertools.product(MAY_NOT_ADMINISTER, [*((0, out, b"") for out in odd), *refused]):
            for read in (lambda: self.api.checks(HEAD_1), self.api.default_branch_protection):
                self.gh.may_administer = True
                self.gh.broken = [
                    ("/protection", (1, b"{}", f"gh: {may_not.args[1]} (HTTP {may_not.args[0]})".encode()), False), (f"{REPO}/branches/main", answer, False)]
                with self.subTest(may_not.args, answer=answer), self.assertRaises(ports.GitHubError):
                    read()
                self.assertEqual(self.gh.broken, [])

    def test_a_branch_that_is_not_protected_requires_nothing(self):
        self.gh.add_run(HEAD_1, "check")
        for shown in ({"protected": False}, {"protected": False, "protection": None}, {"protected": False, "protection": {"enabled": False}}):
            for plan in (False, True):  # a plan without rulesets answers both reads with its one sentence
                self.gh.broken = [("/rules/branches/", NO_RULESETS, False)] if plan else []
                self.gh.broken += [
                    ("/protection", NO_RULESETS if plan else (1, b"{}", b"gh: Not Found (HTTP 404)"), False),
                    (f"{REPO}/branches/main", (0, json.dumps(shown).encode(), b""), False)]
                with self.subTest(shown, plan=plan):
                    self.assertEqual(self.result(), ("green", 1, ()))
                self.assertEqual(self.gh.broken, [])

    def test_a_protected_branch_that_does_not_show_its_checks_is_left_to_github(self):
        self.gh.add_run(HEAD_1, "check")
        self.gh.may_administer = MAY_NOT_ADMINISTER[1]
        for protection in ({"enabled": True}, {"enabled": True, "required_status_checks": None}):
            for read, expected in (
                (lambda: self.result()[0], "green"),
                (self.api.default_branch_protection, ports.BranchProtection("main", (), False, T0)),
            ):
                self.gh.broken = [
                    ("/protection", (1, b"{}", b"gh: Not Found (HTTP 404)"), False),
                    (f"{REPO}/branches/main", (0, json.dumps({"protected": True, "protection": protection}).encode(), b""), False)]
                with self.subTest(protection):
                    self.assertEqual(read(), expected)
                self.assertEqual(self.gh.broken, [])

    def test_a_check_name_of_another_shape_is_an_error(self):
        self.gh.add_run(HEAD_1, "check")
        self.gh.statuses[HEAD_1] = [{"context": ["deploy"], "state": "success"}]
        with self.assertRaises(ports.GitHubError):
            self.api.checks(HEAD_1)

    def test_a_token_that_may_not_read_the_branchs_own_protection_keeps_the_other_conditions(self):
        self.gh.rules = [{"type": "required_status_checks", "parameters": {"required_status_checks": [{"context": "unseen"}]}}]
        self.gh.may_administer = MAY_NOT_ADMINISTER[0]
        self.gh.add_run(HEAD_1, "check")
        self.assertEqual(self.result()[0], "pending")  # the ruleset can be read, and it names a check that is not there
        self.gh.rules = []
        self.assertEqual(self.result()[0], "green")
        self.gh.add_run(HEAD_1, "other", None)
        self.assertEqual(self.result()[0], "pending")
        self.gh.runs[HEAD_1].pop()
        self.gh.add_run(HEAD_1, "check", "skipped")
        self.assertEqual(self.result()[0], "pending")

    def test_rulesets_that_are_refused_are_not_read_as_no_rules(self):
        self.gh.add_run(HEAD_1, "check")
        plan = NO_RULESETS[2].strip()
        for said in (plan + b"\ngh: This API operation needs another scope.", b"gh: Upgrade to GitHub Pro", b"(HTTP 403)"):
            with self.subTest(said), self.assertRaises(ports.GitHubError):
                self.gh.broken = [("/rules/branches/", (1, NO_RULESETS[1], said), False)]
                self.api.checks(HEAD_1)
        for refusal in (
            Refusal(403, "Resource not accessible by personal access token"),
            # Words like the free plan's, and not those: nobody has seen what GitHub says for an organization's plan.
            Refusal(403, "Upgrade to GitHub Team or make this repository public to enable this feature."),
            Refusal(403, "Upgrade to GitHub Pro to enable this feature."),
            Refusal(403, "Upgrade to GitHub Pro or make this repository public to enable this feature"),
            Refusal(403, "upgrade to GitHub Pro or make this repository public to enable this feature."),
            Refusal(403, "Upgrade to GitHub Pro or make this repository public to enable this feature. API rate limit exceeded."),
            Refusal(403, "Sorry. Upgrade to GitHub Pro or make this repository public to enable this feature."),
            Refusal(404, "Upgrade to GitHub Pro or make this repository public to enable this feature."),
            Refusal(403, "API rate limit exceeded for user ID 1."),
            Refusal(403, "Rate Limit Exceeded"),
            Refusal(403, "You have triggered an abuse detection mechanism."),
            Refusal(404, "Not Found"),
        ):
            for read in (lambda: self.api.checks(HEAD_1), self.api.default_branch_protection):
                self.gh.broken = [("/rules/branches/", (1, b"{}", f"gh: {refusal.args[1]} (HTTP {refusal.args[0]})".encode()), False)]
                with self.subTest(refusal.args), self.assertRaises(ports.GitHubError):
                    read()
        self.assertEqual(self.result()[0], "green")  # read again, and nothing is required

    def test_a_plan_without_rulesets_requires_nothing_and_the_rest_still_holds(self):
        for conclusions, statuses, expected in (
            ((), (), ("pending", 0, ())),
            ((), ("success",), ("pending" if self.gh.fine_grained else "green", 1, ())),  # as without a rule anywhere
            (("success", "skipped"), ("success",), ("green", 3, ())),
            (("success", None), (), ("pending", 2, ())),
            (("skipped", "neutral"), (), ("pending", 2, ())),
            (("success", "failure"), (), ("red", 2, ("check 1",))),
            (("success",), ("pending",), ("pending", 2, ())),
            (("success",), ("failure",), ("red", 2, ("status 0",))),
        ):
            with self.subTest(conclusions, statuses=statuses):
                self.gh.runs.clear()
                self.gh.suites.clear()
                for index, conclusion in enumerate(conclusions):
                    self.gh.add_run(HEAD_1, f"check {index}", conclusion)
                self.gh.statuses[HEAD_1] = [{"context": f"status {index}", "state": state} for index, state in enumerate(statuses)]
                self.gh.broken = [("/rules/branches/", NO_RULESETS, False), ("/protection", NO_RULESETS, False)]
                self.assertEqual(self.result(), expected)
                self.assertEqual(self.gh.broken == [], expected[0] == "green")  # only a green asks for the rules

    def test_a_plan_without_rulesets_still_has_its_own_protection_read(self):
        self.gh.add_run(HEAD_1, "check")
        self.gh.protection = {"required_status_checks": {"contexts": ["deploy"]}, "allow_force_pushes": {"enabled": False}}
        self.gh.broken = [("/rules/branches/", NO_RULESETS, False)]
        self.assertEqual(self.result()[0], "pending")
        for said in (b"gh: Bad Gateway (HTTP 502)", b"gh: API rate limit exceeded for user ID 1. (HTTP 403)"):
            with self.subTest(said), self.assertRaises(ports.GitHubError):
                self.gh.broken = [("/rules/branches/", NO_RULESETS, False), ("/protection", (1, b"", said), False)]
                self.api.checks(HEAD_1)

    def test_rules_that_could_not_be_read_this_time_are_an_error(self):
        self.gh.add_run(HEAD_1, "check")
        for said in (b"gh: Server Error (HTTP 502)", b"gh: API rate limit exceeded for user ID 1. (HTTP 403)", b"error connecting to api.github.com"):
            for path in ("/rules/branches/", "/protection"):
                with self.subTest(said, path=path), self.assertRaises(ports.GitHubError):
                    self.gh.broken = [(path, (1, b"", said), False)]
                    self.api.checks(HEAD_1)

    def test_a_job_that_waits_for_another_holds_the_green_back(self):
        self.gh.add_run(HEAD_1, "build", "success")
        self.gh.add_suite(HEAD_1, 1, None, count=1)  # `test` needs `build` and has no check run yet
        self.assertEqual(self.result(), ("pending", 1, ()))
        self.gh.add_suite(HEAD_1, 1, "success", count=1)
        self.gh.add_suite(HEAD_1, 2, None)  # a workflow that has no job yet
        self.assertEqual(self.result()[0], "pending")
        for ended in ("startup_failure", "cancelled", "action_required", "a new kind of end"):
            self.gh.add_suite(HEAD_1, 2, ended)
            self.assertEqual(self.result()[0], "pending", ended)
        self.gh.add_suite(HEAD_1, 2, "skipped")  # a workflow that had nothing to do here
        self.assertEqual(self.result()[0], "green")

    def test_the_suite_of_another_app_that_did_run_holds_it_back(self):
        self.gh.add_run(HEAD_1, "check")
        self.gh.add_run(HEAD_1, "scan", "success", suite=2, app="some-app")
        self.assertEqual(self.result(), ("green", 2, ()))
        for ended in (None, "failure", "cancelled", "a new kind of end"):
            with self.subTest(ended):
                self.gh.add_suite(HEAD_1, 2, ended, app="some-app", count=1)
                self.assertEqual(self.result(), ("pending", 2, ()))

    def test_a_job_without_its_suite_is_an_answer_that_is_not_whole(self):
        self.gh.add_run(HEAD_1, "check")
        self.gh.add_run(HEAD_1, "scan", "success", suite=2, app="some-app")
        for suites in ({}, {2: self.gh.suites[HEAD_1][2]}):
            with self.subTest(list(suites)):
                self.gh.suites[HEAD_1] = suites
                self.assertEqual(self.result(), ("pending", 2, ()))
        self.gh.add_run(HEAD_1, "test", "failure", suite=3)
        self.gh.suites[HEAD_1] = {}
        self.assertEqual(self.result(), ("red", 3, ("test",)))

    def test_an_app_that_never_runs_does_not_hold_it_back(self):
        self.gh.add_run(HEAD_1, "check")
        self.gh.add_suite(HEAD_1, 9, None, app="some-app")
        self.assertEqual(self.result()[0], "green")

    def test_commit_statuses_count_too(self):
        self.gh.add_run(HEAD_1, "check")
        for state, expected in (("success", "green"), ("pending", "pending"), ("failure", "red"), ("error", "red")):
            with self.subTest(state):
                self.gh.statuses[HEAD_1] = [{"context": "deploy", "state": state}]
                self.assertEqual(self.api.checks(HEAD_1).result, expected)

    def test_every_page_is_read_and_a_short_list_is_an_error(self):
        for index in range(150):
            self.gh.add_run(HEAD_1, f"check {index}", "failure" if index == 149 else "skipped" if index else "success")
        self.assertEqual(self.result(), ("red", 150, ("check 149",)))
        self.gh.broken.append(("check-runs", (0, json.dumps([{"total_count": 2, "check_runs": [self.gh.runs[HEAD_1][0]]}]).encode(), b""), False))
        with self.assertRaises(ports.GitHubError):
            self.api.checks(HEAD_1)

    def test_only_a_token_without_the_permission_takes_the_other_way(self):
        self.gh.add_run(HEAD_1, "check")
        asked = lambda: any("/actions/runs" in args[-1] for args, _, _ in self.gh.calls)  # noqa: E731
        for said in (
            "API rate limit exceeded for user ID 1. (HTTP 403)", "You have exceeded a secondary rate limit. (HTTP 403)", "Forbidden (HTTP 403)",
            "Resource protected by organization SAML enforcement. (HTTP 403)", "Bad credentials (HTTP 401)", "Not Found (HTTP 404)",
            "Too Many Requests (HTTP 429)", "Bad Gateway (HTTP 502)", "Resource not accessible by personal access token (HTTP 500)", "no route to host",
        ):
            with self.subTest(said):
                self.gh.calls.clear()
                self.gh.broken = [("/check-runs?", (1, b"", f"gh: {said}".encode()), False)]
                with self.assertRaises(ports.GitHubError):
                    self.api.checks(HEAD_1)
                self.assertFalse(asked())
        self.assertEqual(self.result(), ("green", 1, ()))
        self.assertEqual(asked(), self.gh.fine_grained)

    def test_only_the_head_asked_for_is_read(self):
        self.gh.add_run(HEAD_2, "check")
        self.assertEqual(self.result(), ("pending", 0, ()))
        with self.assertRaises(Malformed):
            self.api.checks("main")


class ChecksByAFineGrainedTokenTest(ChecksTest):
    """Every rule of `ChecksTest` again, for a token that may only read the workflow runs and their jobs. The tests written
    anew here are the ones about other apps, which such a token does not see."""

    def setUp(self):
        super().setUp()
        self.gh.fine_grained = True

    def test_another_apps_green_does_not_stand_in_for_a_workflow_that_was_skipped(self):
        self.gh.add_run(HEAD_1, "build", "skipped", suite=1)
        self.gh.add_run(HEAD_1, "preview", "success", suite=2, app="some-app")
        self.assertEqual(self.result(), ("pending", 1, ()))
        self.gh.add_run(HEAD_1, "lint", "success", suite=3)
        self.assertEqual(self.result(), ("green", 2, ()))

    def test_a_workflow_that_ended_without_one_job_is_still_one_that_did_not_pass(self):
        self.gh.add_run(HEAD_1, "check")
        for ended in ("success", "failure", "startup_failure", "action_required", None):
            with self.subTest(ended):
                self.gh.add_suite(HEAD_1, 2, ended)
                self.assertEqual(self.result(), ("pending", 1, ()))
        self.gh.suites[HEAD_1] = {2: self.gh.suites[HEAD_1][2]}
        for ended in ("skipped", "neutral"):  # alone, and nothing passed
            self.gh.add_suite(HEAD_1, 2, ended)
            self.assertEqual(self.result(), ("pending", 0, ()))

    def test_a_repository_without_github_actions_goes_by_its_own_checks(self):
        """It cannot here: without one workflow run there is nothing to see but the statuses, and they are not all there is."""
        self.gh.statuses[HEAD_1] = [{"context": "deploy", "state": "success"}]
        self.assertEqual(self.result(), ("pending", 1, ()))
        self.gh.add_run(HEAD_1, "check", "success", app="some-app")
        self.assertEqual(self.result(), ("pending", 1, ()))

    def test_the_suite_of_another_app_that_did_run_holds_it_back(self):
        """It is not seen, so only a rule that names its check holds the head back."""
        self.gh.add_run(HEAD_1, "check")
        self.gh.add_run(HEAD_1, "scan", "failure", suite=2, app="some-app")
        self.assertEqual(self.result(), ("green", 1, ()))
        self.gh.rules = [{"type": "required_status_checks", "parameters": {"required_status_checks": [{"context": "scan"}]}}]
        self.assertEqual(self.result(), ("pending", 1, ()))

    def test_a_job_without_its_suite_is_an_answer_that_is_not_whole(self):
        self.gh.add_run(HEAD_1, "check")
        self.gh.suites[HEAD_1] = {}  # no workflow run in the answer: its jobs are not asked for either
        self.assertEqual(self.result(), ("pending", 0, ()))

    def test_a_run_that_was_started_again_has_not_ended(self):
        self.gh.add_run(HEAD_1, "check")
        self.gh.suites[HEAD_1][1]["status"] = "in_progress"  # whatever its conclusion still says
        self.assertEqual(self.result(), ("pending", 1, ()))

    def test_the_name_of_a_job_is_compared_whole(self):
        for required, job, expected in (
            ("check (python 3.12)", "check (python 3.12)", "green"),  # a matrix
            ("check", "check (python 3.12)", "pending"),
            ("check (python 3.12)", "check", "pending"),  # a matrix job that was skipped has no values in its name
            ("ci / test", "ci / test", "green"),  # a job of a called workflow
            ("ci / test", "test", "pending"),
            ("test", "ci / test", "pending"),
            ("ci / test", "CI / test", "pending"),
        ):
            with self.subTest(required, job=job):
                self.gh.runs.clear()
                self.gh.suites.clear()
                self.gh.add_run(HEAD_1, job)
                self.gh.rules = [{"type": "required_status_checks", "parameters": {"required_status_checks": [{"context": required}]}}]
                self.assertEqual(self.result()[0], expected)

    def test_a_read_that_did_not_give_all_of_it_is_an_error(self):
        self.gh.add_run(HEAD_1, "check")
        self.gh.add_run(HEAD_1, "lint", suite=2)
        run, job = self.gh.workflow_runs(HEAD_1)[0], self.gh.jobs(5001, "latest")[0]
        refused = [(1, b"", f"gh: {said}".encode()) for said in (
            "Resource not accessible by personal access token (HTTP 403)", "API rate limit exceeded (HTTP 403)", "Not Found (HTTP 404)",
            "Too Many Requests (HTTP 429)", "Bad Gateway (HTTP 502)", "no route to host")]
        odd = [(0, json.dumps(page).encode(), b"") for page in (None, [None], [{}], [{"total_count": 1}])] + [(0, b"", b""), (0, b"<html>", b"")]
        short = {"/actions/runs?": {"total_count": 2, "workflow_runs": [run]}, "/jobs?": {"total_count": 2, "jobs": [job]}, "/status?": None}
        for path, page in short.items():
            for answer in [*refused, *odd, *([(0, json.dumps([page]).encode(), b"")] if page else [])]:
                with self.subTest(path, answer=answer), self.assertRaises(ports.GitHubError):
                    self.gh.broken = [(path, answer, False)]
                    self.api.checks(HEAD_1)
                self.assertEqual(self.gh.broken, [])
        self.assertEqual(self.result(), ("green", 2, ()))

    def test_a_run_of_another_head_or_of_another_shape_is_an_error(self):
        run = {"id": 5001, "head_sha": HEAD_1, "status": "completed", "conclusion": "success"}
        self.gh.add_run(HEAD_1, "check")
        for odd in ({"head_sha": HEAD_2}, {"head_sha": None}, {"id": None}, {"id": "x"}):
            with self.subTest(odd), self.assertRaises(ports.GitHubError):
                self.gh.broken = [("/actions/runs?", (0, json.dumps([{"total_count": 1, "workflow_runs": [run | odd]}]).encode(), b""), False)]
                self.api.checks(HEAD_1)

    def test_a_github_app_without_the_permission_takes_the_same_way(self):
        self.gh.fine_grained = False
        self.gh.add_run(HEAD_1, "check")
        self.gh.broken = [("/check-runs?", (1, b"", b"gh: Resource not accessible by integration (HTTP 403)"), False)]
        self.assertEqual(self.result(), ("green", 1, ()))
        self.assertTrue(any(f"/actions/runs?head_sha={HEAD_1}" in args[-1] for args, _, _ in self.gh.calls))
        self.assertFalse(any("/check-suites" in args[-1] for args, _, _ in self.gh.calls))


# --- pull requests ---------------------------------------------------------------------------------------------------


class PullRequestTest(Case):
    def test_only_this_repositorys_pull_request_of_that_branch_is_found_and_the_open_one_first(self):
        self.gh.add_pull(7, repo="someone/fork")
        self.gh.add_pull(5, repo="someone/fork", state="closed")
        self.gh.add_pull(6, state="closed")
        self.gh.pulls[6]["merged_at"] = stamp(T0)  # merged is not closed by a person
        self.assertIsNone(self.api.find_pr(BRANCH))
        self.gh.add_pull(8, state="closed")
        self.gh.add_pull(4, state="closed")
        found = self.api.find_pr(BRANCH)
        self.assertEqual((found.number, found.closed, found.merged_sha), (8, True, None))  # the newest of those a person closed
        self.gh.add_pull(9)
        self.assertEqual(self.api.find_pr(BRANCH), ports.PullRequestRef(9, f"https://github.com/{REPO}/pull/9", HEAD_1, False, None))
        self.gh.add_pull(10, branch="-x&state=all")
        self.assertEqual(self.api.find_pr("-x&state=all").number, 10)

    def test_one_into_another_branch_is_not_found_and_not_in_the_way(self):
        self.gh.add_pull(7, base="old-release")
        self.assertIsNone(self.api.find_pr(BRANCH))
        made = self.api.create_pr(BRANCH, self.file("T", "title"), self.file("B"), draft=False)
        self.assertEqual(self.api.find_pr(BRANCH), made)

    def test_a_listing_that_ignores_the_branch_finds_nothing(self):
        self.gh.add_pull(7, branch="another")
        with mock.patch.object(self.gh, "list_pulls", lambda query: list(self.gh.pulls.values())):
            self.assertIsNone(self.api.find_pr(BRANCH))

    def test_the_trial_merge_of_an_open_one_is_not_a_merge(self):
        self.gh.add_pull(7)
        self.assertIsNone(self.api.pr(7).merged_sha)
        with self.assertRaises(ports.GitHubError):
            self.api.pr(8)

    def test_it_opens_against_the_default_branch_whatever_its_name(self):
        self.gh.default_branch = "release/next"
        made = self.api.create_pr(BRANCH, self.file("A title\n", "title"), self.file("The body\r\n"), draft=True)
        self.assertEqual((made.draft, made.head, made.merged_sha), (True, HEAD_1, None))
        [(_, _, sent)] = self.gh.written()
        self.assertEqual(sent, {"title": "A title", "body": "The body\r\n", "head": BRANCH, "base": "release/next", "draft": True})

    def test_a_long_title_or_body_is_cut_to_what_github_takes(self):
        self.api.create_pr(BRANCH, self.file("t" * 300, "title"), self.file("b" * 70000), draft=False)
        [(_, _, sent)] = self.gh.written()
        self.assertEqual((len(sent["title"]), len(sent["body"])), (256, 65536))
        self.assertTrue(sent["title"].endswith("…") and sent["body"].endswith(github.CUT))

    def test_edit_and_ready(self):
        self.gh.add_pull(7, draft=True)
        self.assertEqual(self.api.edit_pr(7, self.file("New", "title"), self.file("Body")).number, 7)
        self.assertFalse(self.api.mark_ready(7).draft)
        self.assertEqual(self.gh.written(), [("PATCH", "pulls/7", {"title": "New", "body": "Body"}), ("ready", "7", None)])


class MergeTest(Case):
    def setUp(self):
        super().setUp()
        self.gh.add_pull(7)

    def test_every_merge_names_the_head_it_is_for(self):
        for number, method in ((7, "merge"), (8, "squash")):
            self.gh.add_pull(number)
            merged = self.api.merge(number, HEAD_1, method)
            self.assertEqual((merged.result, merged.sha), ("merged", f"{number:040x}"))
            sent = [args for args, _, _ in self.gh.calls if args[:2] == ["pr", "merge"]][-1]
            self.assertEqual(sent, ["pr", "merge", str(number), "--repo", REPO, f"--{method}", "--match-head-commit", HEAD_1])

    def test_a_head_that_moved_merges_nothing(self):
        self.assertEqual(self.api.merge(7, HEAD_2, "merge").result, "other_head")
        self.assertEqual((self.gh.written(), self.api.writes_last_hour(T0)), ([], 0))

    def test_one_into_another_branch_is_not_merged(self):
        self.gh.add_pull(8, base="old-release")
        self.assertEqual(self.api.merge(8, HEAD_1, "merge"), ports.MergeResult(8, "not_mergeable", None))
        self.gh.pulls[8].update(merged_at=stamp(T0), state="closed")  # a person merged it there: it is not in the default branch
        self.assertEqual(self.api.merge(8, HEAD_1, "merge"), ports.MergeResult(8, "not_mergeable", None))
        self.assertEqual((self.gh.written(), self.api.writes_last_hour(T0)), ([], 0))
        self.gh.default_branch = "old-release"
        self.assertEqual(self.api.merge(8, HEAD_1, "merge").result, "merged")

    def test_a_base_that_moved_is_tried_again_and_not_counted_against_the_pull_request(self):
        self.gh.broken.append(("pr merge", (1, b"", b"GraphQL: Base branch was modified. Review and try the merge again. (mergePullRequest)"), False))
        with self.assertRaises(ports.GitHubError):
            self.api.merge(7, HEAD_1, "merge")
        self.assertEqual(self.api.merge(7, HEAD_1, "merge").result, "merged")

    def test_a_base_that_moved_does_not_hide_what_happened_meanwhile(self):
        pushed = {"head": {"ref": BRANCH, "sha": HEAD_2, "repo": {"full_name": REPO}}}
        for change, expected in (({"merged_at": stamp(T0)}, "merged"), (pushed, "other_head")):
            with self.subTest(expected):
                self.gh.add_pull(7)
                self.assertEqual(self.merge_while(change, b"GraphQL: Base branch was modified. (mergePullRequest)").result, expected)

    def test_a_merge_at_another_head_meanwhile_is_not_this_one(self):
        change = {"merged_at": stamp(T0), "head": {"ref": BRANCH, "sha": HEAD_2, "repo": {"full_name": REPO}}}
        self.assertEqual(self.merge_while(change), ports.MergeResult(7, "other_head", None))  # `gh` says it was already merged

    def merge_while(self, change, refusal=b""):
        """`merge` with someone changing the pull request just before `gh pr merge` runs."""
        def run(args, stdin, env):
            if args[:2] == ["pr", "merge"]:
                self.gh.pulls[7].update(change)
                return 1 if refusal else 0, b"", refusal
            return self.gh(args, stdin, env)

        return GitHub(REPO, run=run, environ={}).merge(7, HEAD_1, "merge")

    def test_a_head_that_moves_between_the_read_and_the_merge_merges_nothing(self):
        for shown in (HEAD_1, HEAD_2):  # GitHub's next read may still show the old head
            with self.subTest(shown):
                self.gh.pulls[7]["head"]["sha"] = HEAD_1
                refusal = (1, b"", b"GraphQL: Head branch was modified. Review and try the merge again. (mergePullRequest)")

                def moved(args, stdin, env, shown=shown):
                    if args[:2] == ["pr", "merge"]:
                        self.gh.pulls[7]["head"]["sha"] = shown
                        return refusal
                    return self.gh(args, stdin, env)

                api = GitHub(REPO, run=moved, environ={})
                self.assertEqual(api.merge(7, HEAD_1, "merge"), ports.MergeResult(7, "other_head", None))

    def test_what_it_goes_on_top_of_is_looked_at_right_before_the_write(self):
        newest = "9" * 40

        def moved(args, stdin, env):  # another pull request is merged while this one is being read
            answer = self.gh(args, stdin, env)
            if args[-1] == "graphql":
                self.gh.newest, self.gh.behind = newest, {HEAD_1: 1}
            return answer

        api = GitHub(REPO, run=moved, environ={})
        self.assertTrue(api.up_to_date(HEAD_1))
        self.assertEqual(api.merge(7, HEAD_1, "merge"), ports.MergeResult(7, "behind", None))
        self.assertEqual(self.gh.written(), [])
        self.assertTrue(any(f"compare/{newest}...{HEAD_1}" in args[-1] for args, _, _ in self.gh.calls))  # by the commit, not by the name

    def test_a_comparison_that_cannot_be_read_merges_nothing(self):
        for path, answer in (
            ("/compare/", (1, b"", b"gh: Not Found (HTTP 404)")),
            ("/compare/", (0, b"{}", b"")),
            ("/compare/", (0, b'{"status": "ahead", "behind_by": 1}', b"")),  # the two do not go together
            ("/compare/", (0, b'{"status": "diverged", "behind_by": 0}', b"")),
            ("/compare/", (0, b'{"status": "ahead", "behind_by": "0"}', b"")),
            ("/compare/", (0, b'{"status": "ahead", "behind_by": false}', b"")),
            ("/branches/", (1, b"", b"gh: Not Found (HTTP 404)")),
            ("/branches/", (0, b'{"commit": {"sha": "main"}}', b"")),
        ):
            with self.subTest(path=path, answer=answer), self.assertRaises(ports.GitHubError):
                self.gh.broken = [(path, answer, False)]
                self.api.merge(7, HEAD_1, "merge")
            self.assertEqual((self.gh.written(), self.api.writes_last_hour(T0)), ([], 0))
        self.assertEqual(self.api.merge(7, HEAD_1, "merge").result, "merged")

    def test_a_default_branch_with_a_slash_in_its_name_is_compared_too(self):
        self.gh.default_branch = "release/next"
        self.gh.add_pull(8)
        self.assertTrue(self.api.up_to_date(HEAD_1))
        self.assertEqual(self.api.merge(8, HEAD_1, "merge").result, "merged")
        with self.assertRaises(Malformed):
            self.api.up_to_date("release/next")

    def test_what_github_does_not_merge(self):
        for said in (
            f"X Pull request {REPO}#7 is not mergeable: the base branch policy prohibits the merge.\nTo have the pull request merged ...",
            f"X Pull request {REPO}#7 is not mergeable: the merge commit cannot be cleanly created.",
            "GraphQL: Pull Request is still a draft (mergePullRequest)",
        ):
            with self.subTest(said):
                self.gh.refuse_merge = said
                self.assertEqual(self.api.merge(7, HEAD_1, "merge"), ports.MergeResult(7, "not_mergeable", None))

    def test_a_failure_that_says_nothing_about_the_merge_is_an_error(self):
        for said in (
            "error connecting to api.github.com",
            "GraphQL: API rate limit exceeded for user ID 1.",
            "GraphQL: Resource not accessible by personal access token (mergePullRequest)",
            "HTTP 502: Bad Gateway (https://api.github.com/graphql)",
        ):
            with self.subTest(said), self.assertRaises(ports.GitHubError):
                self.gh.refuse_merge = said
                self.api.merge(7, HEAD_1, "merge")

    def test_a_branch_with_a_merge_queue_is_left_alone(self):
        self.gh.merge_queue = True  # `gh pr merge` would queue it, or merge whatever head is there later
        self.assertEqual(self.api.merge(7, HEAD_1, "merge"), ports.MergeResult(7, "not_mergeable", None))
        self.assertEqual(self.gh.written(), [])

    def test_a_merge_whose_answer_was_lost_is_found_the_next_time(self):
        self.gh.broken.append(("pr merge", ports.GitHubError("no answer"), True))
        with self.assertRaises(ports.GitHubError):
            self.api.merge(7, HEAD_1, "merge")
        self.assertEqual(self.api.merge(7, HEAD_1, "merge").result, "merged")
        self.assertEqual(len(self.gh.written()), 1)  # merged once
        self.assertEqual(self.api.merge(7, HEAD_2, "merge").result, "other_head")

    def test_a_merge_github_does_not_show_yet_is_not_a_refusal(self):
        self.gh.broken.append(("pr merge", (0, b"", b""), False))
        with self.assertRaises(ports.GitHubError):
            self.api.merge(7, HEAD_1, "merge")

    def test_the_method_and_the_head_are_checked_first(self):
        for head, method in ((HEAD_1, "rebase"), (HEAD_1, "admin"), ("main", "merge"), ("", "merge")):
            with self.subTest(head=head, method=method), self.assertRaises(Malformed):
                self.api.merge(7, head, method)
        self.assertEqual(self.gh.calls, [])


# --- comments and labels ---------------------------------------------------------------------------------------------


class FindAfterABreakTest(Case):
    """A write whose answer was lost is found again instead of made twice."""

    def test_a_pull_request(self):
        self.gh.broken.append(("--input - repos", ports.GitHubError("no answer"), True))
        self.assertIsNone(self.api.find_pr(BRANCH))
        with self.assertRaises(ports.GitHubError):
            self.api.create_pr(BRANCH, self.file("T", "title"), self.file("B"), draft=False)
        self.assertEqual(self.api.find_pr(BRANCH).number, 100)
        self.assertEqual(len(self.gh.pulls), 1)

    def test_the_status_comment(self):
        self.gh.add_comment(42, "passer-by", f"{ports.STATUS_COMMENT_MARK}\nlooks like it")
        self.gh.add_comment(42, None, f"{ports.STATUS_COMMENT_MARK}\nfrom an account that is gone")
        self.gh.add_comment(42, "factory-bot", f"a remark that quotes {ports.STATUS_COMMENT_MARK}")
        for _ in range(120):
            self.gh.add_comment(42, "passer-by", "chatter")
        self.assertIsNone(self.api.find_status_comment(42))
        self.gh.broken.append(("--input - repos", ports.GitHubError("no answer"), True))
        with self.assertRaises(ports.GitHubError):
            self.api.upsert_status_comment(42, self.file("Status: planning"), None)
        found = self.api.find_status_comment(42)
        last = self.gh.comments[42][-1]
        self.assertEqual((last["id"], last["user"], last["body"]), (found, {"login": "factory-bot"}, f"{ports.STATUS_COMMENT_MARK}\nStatus: planning"))
        self.assertEqual(self.api.upsert_status_comment(42, self.file("Status: building"), found), found)
        self.assertEqual(self.gh.comments[42][-1]["body"], f"{ports.STATUS_COMMENT_MARK}\nStatus: building")
        self.api.final_report(42, self.file("All merged."))
        self.assertEqual(self.api.find_status_comment(42), found)


class CommentTest(Case):
    def test_a_status_comment_someone_deleted_is_made_again(self):
        made = self.api.upsert_status_comment(42, self.file("one"), 999)
        self.assertEqual([comment["id"] for comment in self.gh.comments[42]], [made])

    def test_an_id_that_is_not_the_status_comment_writes_over_nobody(self):
        mark = ports.STATUS_COMMENT_MARK
        others = [
            self.gh.add_comment(42, "passer-by", "a person's words"),
            self.gh.add_comment(42, "passer-by", f"{mark}\na person who copied the mark"),
            self.gh.add_comment(42, None, f"{mark}\nan account that is gone"),
            self.gh.add_comment(42, "factory-bot", "the final report"),
            self.gh.add_comment(7, "factory-bot", f"{mark}\nthe status of another issue"),
            self.gh.add_comment(142, "factory-bot", f"{mark}\nthe status of issue 142"),
        ]
        before = [comment["body"] for comment in others]
        made = self.api.upsert_status_comment(42, self.file("one"), others[0]["id"])  # none of its own yet: it makes one
        for other in others:
            self.assertEqual(self.api.upsert_status_comment(42, self.file("two"), other["id"]), made)
        self.assertEqual([comment["body"] for comment in others], before)
        self.assertEqual([(comment["id"], comment["body"]) for comment in self.gh.comments[42][4:]], [(made, f"{mark}\ntwo")])
        self.assertEqual(self.api.writes_last_hour(T0), 1 + len(others))

    def test_a_status_comment_that_could_not_be_read_or_replaced_is_not_made_again(self):
        made = self.api.upsert_status_comment(42, self.file("one"), None)
        for call in ("GET", "PATCH"):
            with self.subTest(call), self.assertRaises(ports.GitHubError):
                self.gh.broken = [(f"--method {call}", (1, b"", b"gh: Bad Gateway (HTTP 502)"), False)]
                self.api.upsert_status_comment(42, self.file("two"), made)
            self.assertEqual([comment["body"] for comment in self.gh.comments[42]], [f"{ports.STATUS_COMMENT_MARK}\none"])

    def test_a_comment_this_token_may_not_read_is_not_taken_for_deleted(self):
        made = self.api.upsert_status_comment(42, self.file("one"), None)
        written = len(self.gh.written())
        for said in (b"gh: Resource not accessible by personal access token (HTTP 403)", b"gh: Gone (HTTP 410)", b"gh: Too Many Requests (HTTP 429)"):
            with self.subTest(said), self.assertRaises(ports.GitHubError):
                self.gh.broken = [("--method GET", (1, b"", said), False)]
                self.api.upsert_status_comment(42, self.file("two"), made)
            self.assertEqual((len(self.gh.written()), self.api.writes_last_hour(T0)), (written, 1))

    def test_a_long_text_keeps_the_mark_and_says_it_was_cut(self):
        self.api.upsert_status_comment(42, self.file("x" * 70000), None)
        body = self.gh.comments[42][0]["body"]
        self.assertEqual(len(body), 65536)
        self.assertTrue(body.startswith(ports.STATUS_COMMENT_MARK) and body.endswith(github.CUT))


class LabelWriteTest(Case):
    def test_only_the_missing_labels_are_made(self):
        self.gh.repo_labels = [{"name": f"other {index}"} for index in range(120)] + [{"name": "Factory"}, {"name": "factory:done"}]
        self.api.ensure_labels(Labels())
        made = [label["name"] for label in self.gh.repo_labels[122:]]
        self.assertEqual(made[:2], ["factory:approved", "factory:stop"])
        self.assertIn("factory:awaiting-approval", made)
        self.assertNotIn("factory:done", made)
        before = self.api.writes_last_hour(T0)
        self.api.ensure_labels(Labels())
        self.assertEqual(self.api.writes_last_hour(T0), before)

    def test_labels_are_described_in_the_language_of_the_settings(self):
        self.api.ensure_labels(Labels(), "ja")
        described = {label["name"]: label["description"] for label in self.gh.repo_labels}
        self.assertEqual(described["factory"], "この issue から工場の依頼を始める")
        self.assertEqual(described["factory:qa"], "この PR の今の head に工場の QA を走らせる")
        self.assertEqual(described["factory:building"], "工場が付ける: 依頼の今の状態")
        self.assertEqual(described["qa:ready"], "工場が付ける: QA の結果")
        self.gh.repo_labels = []
        self.api.ensure_labels(Labels())  # English when nothing is said, as the tests of the resident read it
        described = {label["name"]: label["description"] for label in self.gh.repo_labels}
        self.assertEqual(described["factory"], "Start a factory request from this issue")
        self.assertEqual(described["qa:ready"], "Set by the factory: what its QA found")

    def test_labels_people_set_stay_also_under_the_prefix(self):
        api = GitHub(REPO, Labels(trigger="bot:go", approve="bot:ok", stop="bot:stop", state_prefix="bot:"), run=self.gh, environ={})
        self.gh.labels_on[42] = {"bot:go", "bot:ok", "bot:stop", "Bot:Planning", "bot:古い 状態", "bug", "日本語"}
        api.set_state_label(42, "bot:building")
        self.assertEqual(self.gh.labels_on[42], {"bot:go", "bot:ok", "bot:stop", "bot:building", "bug", "日本語"})

    def test_a_label_name_is_one_part_of_the_path(self):
        self.gh.labels_on[42] = {"plan ok", "a/b?c#d&e"}
        self.api.remove_label(42, "plan ok")
        self.assertEqual(self.gh.calls[-1][0][-1], f"repos/{REPO}/issues/42/labels/plan%20ok")
        self.api.remove_label(42, "a/b?c#d&e")
        self.assertEqual(self.gh.labels_on[42], set())

    def test_taking_off_a_label_that_is_not_there_is_nothing(self):
        self.api.remove_label(42, "factory:approved")
        self.gh.broken.append(("DELETE", (1, b"", b"gh: Server Error (HTTP 500)"), False))
        with self.assertRaises(ports.GitHubError):
            self.api.remove_label(42, "factory:approved")


# --- the budget ------------------------------------------------------------------------------------------------------


class BudgetTest(Case):
    per_hour = 2

    def test_a_spent_budget_sends_nothing(self):
        self.gh.add_pull(7)
        self.gh.labels_on[42] = {"factory:planning"}
        for _ in range(2):
            self.api.final_report(42, self.file("text"))
        sent = self.gh.written()
        path = self.file("text")
        for name, write in {
            "create_pr": lambda: self.api.create_pr(BRANCH, path, path, True),
            "edit_pr": lambda: self.api.edit_pr(7, path, path),
            "mark_ready": lambda: self.api.mark_ready(7),
            "merge": lambda: self.api.merge(7, HEAD_1, "merge"),
            "set_state_label": lambda: self.api.set_state_label(42, "factory:building"),
            "remove_label": lambda: self.api.remove_label(42, "factory:planning"),
            "ensure_labels": lambda: self.api.ensure_labels(Labels()),
            "upsert_status_comment": lambda: self.api.upsert_status_comment(42, path, None),
            "final_report": lambda: self.api.final_report(42, path),
            "comment_on_commit": lambda: self.api.comment_on_commit(HEAD_1, path),
            "upsert_qa_comment": lambda: self.api.upsert_qa_comment(7, "qa-0123456789ab", path, None),
            "set_qa_label": lambda: self.api.set_qa_label(7, "qa:checking"),
        }.items():
            with self.subTest(name), self.assertRaises(ports.WriteDeferred):
                write()
        self.assertEqual(self.gh.written(), sent)
        self.assertEqual(set(ports.STATE_MOVING_WRITES + ports.MIRROR_WRITES), {"create_pr", "edit_pr", "mark_ready", "merge", "set_state_label", "remove_label", "ensure_labels", "upsert_status_comment", "final_report",
                                                                                "comment_on_commit", "upsert_qa_comment", "set_qa_label"})
        self.assertEqual(self.api.checks(HEAD_1).result, "pending")  # reads go on
        self.now += 3601
        self.assertEqual(self.api.merge(7, HEAD_1, "merge").result, "merged")

    def test_a_state_label_is_changed_whole_or_not_at_all(self):
        self.gh.labels_on[42] = {"factory:planning"}
        self.api.final_report(42, self.file("text"))  # one write left, and the change needs two
        with self.assertRaises(ports.WriteDeferred):
            self.api.set_state_label(42, "factory:building")
        self.assertEqual(self.gh.labels_on[42], {"factory:planning"})
        self.now += 3601
        self.api.set_state_label(42, "factory:building")
        self.assertEqual((self.gh.labels_on[42], self.api.writes_last_hour(self.now)), ({"factory:building"}, 2))

    def test_what_needs_more_than_an_hour_holds_goes_on_the_next_hour(self):
        self.gh.labels_on[42] = {"factory:planning", "factory:done", "factory:building"}
        with self.assertRaises(ports.WriteDeferred):
            self.api.set_state_label(42, "factory:cancelled")  # three to take off and one to set
        self.assertEqual(self.api.writes_last_hour(self.now), 2)
        self.now += 3601
        self.api.set_state_label(42, "factory:cancelled")
        self.assertEqual(self.gh.labels_on[42], {"factory:cancelled"})
        hours = 0
        while True:
            self.now += 3601
            hours += 1
            try:
                self.api.ensure_labels(Labels())
                break
            except ports.WriteDeferred:
                self.assertEqual(len(self.gh.repo_labels), hours * 2)
        self.assertEqual(len(self.gh.repo_labels), 16)  # three a person sets, nine states, the QA trigger and its three words
        self.assertEqual({label["name"] for label in self.gh.repo_labels} & {"factory:qa", "qa:checking", "qa:ready", "qa:not-ready"}, {"factory:qa", "qa:checking", "qa:ready", "qa:not-ready"})


# --- branch rules ----------------------------------------------------------------------------------------------------


class ProtectionTest(Case):
    CHECKS = {"type": "required_status_checks", "parameters": {"required_status_checks": [{"context": "check (python 3.12)"}, {"context": "check (python 3.14)"}]}}
    NO_FORCE = {"type": "non_fast_forward"}

    def own(self, contexts, force):
        return {"required_status_checks": {"contexts": contexts} if contexts else None, "allow_force_pushes": {"enabled": force}}

    def test_the_rules_and_the_branchs_own_protection_count_together(self):
        none = Refusal(404, "Branch not protected")
        both = ("check (python 3.12)", "check (python 3.14)")
        for name, rules, own, checks, blocked in (
            ("nothing", [], none, (), False),
            ("a ruleset", [self.CHECKS, self.NO_FORCE], none, both, True),
            ("a ruleset without the force push rule", [self.CHECKS, {"type": "deletion"}], none, both, False),
            ("its own", [], self.own(["build"], False), ("build",), True),
            ("its own, force pushes allowed", [], self.own(["build"], True), ("build",), False),
            ("its own without checks", [], self.own([], False), (), True),
            ("both", [self.CHECKS], self.own(["build", "check (python 3.12)"], False), ("build", *both), True),
            ("its own, with no word on force pushes", [], {"required_status_checks": None, "allow_force_pushes": {"enabled": None}}, (), False),
        ):
            for branch in ("main", "release/next"):
                with self.subTest(name, branch=branch):
                    self.gh.rules, self.gh.protection, self.gh.default_branch = rules, own, branch
                    self.assertEqual(self.api.default_branch_protection(), ports.BranchProtection(branch, checks, blocked, T0))

    def test_a_token_without_administration_rights_sees_the_checks_and_not_the_force_pushes(self):
        """The two real shapes: a branch with its own protection, and one that only a ruleset protects."""
        for may_not in MAY_NOT_ADMINISTER:
            for name, rules, own, checks, blocked in (
                ("nothing", [], Refusal(404, "Branch not protected"), (), False),
                ("its own", [], self.own(["build"], False), ("build",), False),
                ("its own without checks", [], self.own([], False), (), False),
                ("a ruleset", [self.CHECKS, self.NO_FORCE], Refusal(404, "Branch not protected"), ("check (python 3.12)", "check (python 3.14)"), True),
                ("both", [self.NO_FORCE], self.own(["build"], False), ("build",), True),
            ):
                for branch in ("main", "release/next"):
                    with self.subTest(name, may_not=may_not.args, branch=branch):
                        self.gh.rules, self.gh.protection, self.gh.default_branch, self.gh.may_administer = rules, own, branch, may_not
                        self.assertEqual(self.api.default_branch_protection(), ports.BranchProtection(branch, checks, blocked, T0))

    def test_what_github_shows_of_a_protected_branch_to_anyone(self):
        """As read from a public repository without any rights on it, cut short."""
        shown = {"name": "main", "protected": True, "protection": {"enabled": True, "required_status_checks": {
            "checks": [{"app_id": 15368, "context": "lint"}, {"app_id": None, "context": "build (ubuntu-latest)"}],
            "contexts": ["lint", "build (ubuntu-latest)"], "enforcement_level": "non_admins"}}}
        self.gh.broken = [
            ("/protection", (1, b"{}", b"gh: Not Found (HTTP 404)"), False), (f"{REPO}/branches/main", (0, json.dumps(shown).encode(), b""), False)]
        self.assertEqual(self.api.default_branch_protection().required_checks, ("build (ubuntu-latest)", "lint"))

    def test_a_plan_without_rulesets_reads_as_unprotected(self):
        self.gh.broken = [("/rules/branches/", NO_RULESETS, False), ("/protection", NO_RULESETS, False)]
        found = self.api.default_branch_protection()
        self.assertEqual(found, ports.BranchProtection("main", (), False, T0))
        self.assertFalse(found.protected)  # so the warning shows

    def test_a_required_check_is_read_from_either_list(self):
        for name, required, expected in (
            ("the new list alone", {"checks": [{"context": "build", "app_id": 15368}, {"context": "lint", "app_id": None}]}, ("build", "lint")),
            ("both, as GitHub answers now", {"contexts": ["build"], "checks": [{"context": "build", "app_id": 15368}]}, ("build",)),
            ("a name in one of them only", {"contexts": ["build"], "checks": [{"context": "lint", "app_id": None}]}, ("build", "lint")),
            ("one of them null", {"contexts": None, "checks": [{"context": "lint", "app_id": None}]}, ("lint",)),
            ("none named", {"strict": True, "contexts": [], "checks": []}, ()),
        ):
            with self.subTest(name):
                self.gh.protection = {"required_status_checks": required, "allow_force_pushes": {"enabled": False}}
                self.assertEqual(self.api.default_branch_protection().required_checks, expected)
        self.gh.add_run(HEAD_1, "build")
        for required in ({}, {"strict": True}, {"contexts": None, "checks": None}, [], "", {"checks": [{}]}, {"checks": {"context": "build"}}):
            self.gh.protection = {"required_status_checks": required, "allow_force_pushes": {"enabled": False}}
            for read in (self.api.default_branch_protection, lambda: self.api.checks(HEAD_1)):
                with self.subTest(required), self.assertRaises(ports.GitHubError):  # not "none required"
                    read()

    def test_an_error_is_not_read_as_unprotected(self):
        for refusal in (Refusal(500, "Server Error"), Refusal(403, "API rate limit exceeded for user ID 1.")):
            self.gh.protection = refusal
            with self.subTest(refusal), self.assertRaises(ports.GitHubError):
                self.api.default_branch_protection()


# --- gh itself -------------------------------------------------------------------------------------------------------


class NoTextInArgumentsTest(Case):
    def test_what_people_and_roles_wrote_goes_through_standard_input(self):
        self.gh.add_issue(42, NASTY, NASTY)
        self.gh.add_pull(7)
        self.api.issue_input(42)
        self.api.create_pr("-B", self.file(NASTY, "title"), self.file(NASTY), draft=True)
        self.api.edit_pr(7, self.file(NASTY, "title"), self.file(NASTY))
        self.api.upsert_status_comment(42, self.file(NASTY), None)
        self.api.final_report(42, self.file(NASTY))
        self.gh.pulls[7].update(title=NASTY, body=NASTY)  # what the author of a pull request wrote
        self.gh.add_tag("v1.0.0", HEAD_1, NASTY)
        self.gh.add_commit(HEAD_2, NASTY)
        self.api.pull_request_text(7)
        self.api.pull_request_openings(0.0)
        self.api.tag_text("v1.0.0")
        self.api.resolve("7", {})
        self.api.resolve(HEAD_2, {})
        self.api.upsert_qa_comment(7, "qa-0123456789ab", self.file(NASTY), None)
        self.api.comment_on_commit(HEAD_1, self.file(NASTY))
        options = {"--method", "--header", "--paginate", "--slurp", "--input"}
        for args, _, _ in self.gh.calls:
            self.assertFalse([one for one in args if "touch" in one or "quoted" in one or "日本語" in one], args)
            self.assertLessEqual({one for one in args if one.startswith("-") and one != "-"}, options)
        titles = [sent["title"] for _, _, sent in self.gh.written() if "title" in sent]
        self.assertEqual(titles, [" ".join(NASTY.split())] * 2)


class FailureTest(Case):
    def test_every_way_gh_fails_is_a_github_error_without_the_token(self):
        secret = "ghp_" + "a1B2" * 9
        for name, answer in {
            "not signed in": (4, b"", b"To get started with GitHub CLI, please run:  gh auth login"),
            "no network": (1, b"", b"error connecting to api.github.com"),
            "403": (1, b"{}", b"gh: Resource not accessible by personal access token (HTTP 403)"),
            "404": (1, b"{}", b"gh: Not Found (HTTP 404)"),
            "422": (1, b"{}", b"gh: Validation Failed (HTTP 422)"),
            "rate limit": (1, b"{}", b"gh: API rate limit exceeded for user ID 1. (HTTP 403)"),
            "secrets": (1, b"", f"bad token {secret} in own-token-value github_pat_11AAAA_bbbb".encode()),
            "silent": (1, b"", b""),
            "not JSON": (0, b"<html>", b""),
            "not text": (0, b"\xff\xfe", b""),
            "nothing": (0, b"", b""),
            "another shape": (0, b"[1, 2]", b""),
            "out of time": ports.GitHubError("gh api: no answer in 60 seconds"),
        }.items():
            for read in (lambda: self.api.issue_input(42), lambda: self.api.checks(HEAD_1), lambda: self.api.trigger_events(T0), lambda: self.api.pr(7), lambda: self.api.default_branch_protection()):
                with self.subTest(name), self.assertRaises(ports.GitHubError) as raised:
                    self.api = GitHub(REPO, run=lambda *given: self.fail_with(answer), environ={github.TOKEN_VARIABLE: "own-token-value"})
                    read()
                self.assertNotIn(secret, str(raised.exception))
                self.assertNotIn("own-token-value", str(raised.exception))
                self.assertNotIn("github_pat_", str(raised.exception))
                self.assertLess(len(str(raised.exception)), 600)

    @staticmethod
    def fail_with(answer):
        if isinstance(answer, Exception):
            raise answer
        return answer


class OddAnswerTest(Case):
    """Names that are not text, or text that cannot be sent, are GitHub's error and not a crash."""

    ODD = (None, 7, True, "", [], {}, "\ud800")

    def test_a_login(self):
        self.gh.add_issue(42)
        self.gh.label(42, "factory", "dev", T0 + 1)
        for odd in self.ODD:
            with self.subTest(repr(odd)), self.assertRaises(ports.GitHubError):
                self.gh.timelines[42][0]["actor"]["login"] = odd
                self.api.trigger_events(T0)

    def test_the_default_branch(self):
        self.gh.add_run(HEAD_1, "check")
        for odd in self.ODD:
            self.gh.default_branch = odd
            for read in (self.api.default_branch_protection, lambda: self.api.checks(HEAD_1)):
                with self.subTest(repr(odd)), self.assertRaises(ports.GitHubError):
                    read()

    def test_the_factorys_own_login(self):
        for odd in self.ODD[:-1]:
            with self.subTest(repr(odd)), self.assertRaises(ports.GitHubError):
                self.gh.login = odd
                self.api.find_status_comment(42)

    def test_the_name_of_a_required_check(self):
        for odd in self.ODD[:-1]:
            ruleset = [{"type": "required_status_checks", "parameters": {"required_status_checks": [{"context": odd}]}}]
            for name, rules, required in (
                ("a ruleset", ruleset, None), ("contexts", [], {"contexts": [odd]}), ("checks", [], {"checks": [{"context": odd}]}),
            ):
                self.gh.rules, self.gh.protection = rules, {"required_status_checks": required, "allow_force_pushes": {"enabled": False}}
                with self.subTest(repr(odd), where=name), self.assertRaises(ports.GitHubError):
                    self.api.default_branch_protection()


class TokenTest(Case):
    def test_the_factorys_own_token_goes_to_gh_and_the_source_is_said(self):
        api = GitHub(REPO, run=self.gh, environ={github.TOKEN_VARIABLE: "own", "GH_TOKEN": "other", "HOME": "/h", "GH_DEBUG": "api", "GH_REPO": "a/b", "GH_HOST": "example.com"})
        self.assertEqual((api.token_source(), self.gh.calls), ("env", []))
        self.gh.add_pull(7)
        api.pr(7)
        env = self.gh.calls[0][2]
        self.assertEqual((env["GH_TOKEN"], env["HOME"], env["GH_HOST"], env["GH_PROMPT_DISABLED"]), ("own", "/h", "github.com", "1"))
        self.assertFalse({github.TOKEN_VARIABLE, "GH_DEBUG", "GH_REPO"} & set(env))

    def test_a_git_that_gh_starts_reads_no_settings_of_the_home(self):
        api = GitHub(REPO, run=self.gh, environ={"HOME": "/h", "XDG_CONFIG_HOME": "/x", "GIT_DIR": "/elsewhere", "GIT_CONFIG_GLOBAL": "/h/.gitconfig"})
        self.gh.add_pull(7)
        api.pr(7)
        given = {name: value for name, value in self.gh.calls[0][2].items() if name.startswith("GIT_")}
        self.assertEqual(given, {name: value for name, value in without_settings({}).items() if name.startswith("GIT_")})
        self.assertEqual((given["GIT_CONFIG_GLOBAL"], given["GIT_CONFIG_NOSYSTEM"]), (os.devnull, "1"))
        rest = {name: value for name, value in self.gh.calls[0][2].items() if name not in given}
        self.assertEqual({name: rest.get(name) for name in ("HOME", "XDG_CONFIG_HOME")}, {"HOME": "/h", "XDG_CONFIG_HOME": "/x"})  # `gh` has its own login there

    def test_without_it_the_machines_login_is_used_when_there_is_one(self):
        for name, answer, expected in (
            ("signed in", None, "gh"),
            ("signed in, no network", (1, b"", b"error connecting to api.github.com"), "gh"),
            ("not signed in", (4, b"", b"To get started ..."), "none"),
        ):
            with self.subTest(name):
                self.gh.broken = [("user", answer, False)] if answer else []
                api = GitHub(REPO, run=self.gh, environ={github.TOKEN_VARIABLE: " "})
                self.assertEqual(api.token_source(), expected)
                self.assertNotIn("GH_TOKEN", self.gh.calls[-1][2])


class RealProcessTest(unittest.TestCase):
    """`run_gh` with a small program called `gh` on the PATH."""

    def setUp(self):
        folder = tempfile.TemporaryDirectory()
        self.addCleanup(folder.cleanup)
        self.folder = Path(folder.name)
        path = mock.patch.dict(os.environ, {"PATH": folder.name})
        path.start()
        self.addCleanup(path.stop)

    def program(self, body):
        gh = self.folder / "gh"
        gh.write_text(f"#!{sys.executable} -I\nimport json, os, sys, time\n{body}\n", encoding="utf-8")
        gh.chmod(0o755)

    def test_arguments_and_input_arrive_as_they_are_and_no_shell_runs(self):
        self.program("print(json.dumps([sys.argv[1:], sys.stdin.buffer.read().decode(), os.environ.get('GH_TOKEN')]))")
        given = ["api", f"$(touch {self.folder}/pwned)", "; exit 3", "--title=-x", "日本語"]
        code, out, _ = github.run_gh(given, NASTY.encode(), {**os.environ, "GH_TOKEN": "own"})
        self.assertEqual((code, json.loads(out)), (0, [given, NASTY, "own"]))
        self.assertFalse((self.folder / "pwned").exists())

    def test_it_starts_in_the_folder_it_is_given(self):
        self.program("print(os.getcwd())")
        folder = self.folder.resolve()
        self.assertEqual(github.run_gh(["api"], b"", dict(os.environ), folder)[1].decode().strip(), str(folder))
        with self.assertRaisesRegex(ports.GitHubError, "could not be started"):
            github.run_gh(["api"], b"", dict(os.environ), folder / "gone")

    def test_a_program_that_is_not_there(self):
        api = GitHub(REPO)
        with self.assertRaises(ports.GitHubError):
            api.pr(7)
        with mock.patch.dict(os.environ):
            os.environ.pop(github.TOKEN_VARIABLE, None)
            self.assertEqual(GitHub(REPO).token_source(), "none")

    def test_a_program_that_does_not_answer(self):
        self.program("time.sleep(30)")
        with mock.patch.object(github, "CALL_SECONDS", 0.5), self.assertRaisesRegex(ports.GitHubError, "no answer"):
            GitHub(REPO).pr(7)


class RoundTest(Case):
    """One tick is one round (`new_round`): the default branch's name and the rules of a branch are read once and hold for every
    call of the round. `default_branch` itself reads anew every time, and the merge asks it right before its one write. Without
    a round, as the other tests here call the class, every call reads anew."""

    def read(self, path: str) -> int:
        return sum(args[-1] == f"repos/{REPO}{path}" for args, _stdin, _env in self.gh.calls if args[:1] == ["api"])

    def test_the_name_and_the_rules_are_read_once_a_round(self):
        self.gh.add_run(HEAD_1, "check")
        self.gh.add_run(HEAD_2, "check")
        self.gh.add_pull(7)
        self.api.new_round()
        self.api.default_branch()  # the resident compares the bases first
        self.api.checks(HEAD_1)
        self.api.checks(HEAD_2)
        self.api.up_to_date(HEAD_1)
        self.api.find_pr(BRANCH)
        self.api.default_branch_protection()
        rules = "/rules/branches/main?per_page=100"
        self.assertEqual((self.read(""), self.read(rules), self.read("/branches/main/protection")), (1, 1, 1))
        self.api.new_round()
        self.api.checks(HEAD_1)
        self.assertEqual((self.read(""), self.read(rules), self.read("/branches/main/protection")), (2, 2, 2))

    def test_without_a_round_every_call_reads_anew(self):
        self.gh.add_run(HEAD_1, "check")
        self.api.checks(HEAD_1)
        self.api.checks(HEAD_1)
        self.assertEqual((self.read(""), self.read("/rules/branches/main?per_page=100")), (2, 2))

    def test_the_name_itself_is_read_anew_and_the_round_takes_it(self):
        self.api.new_round()
        self.assertEqual(self.api.default_branch(), "main")
        self.gh.default_branch = "release/next"
        self.assertEqual(self.api.default_branch(), "release/next")
        self.assertEqual(self.api.default_branch_protection().branch, "release/next")  # what the round holds now
        self.assertEqual(self.read(""), 2)

    def test_the_merge_reads_the_name_anew_right_before_it_writes(self):
        self.gh.add_pull(7)
        self.gh.add_run(HEAD_1, "check")  # with a run, `checks` comes as far as the name
        self.api.new_round()
        self.api.checks(HEAD_1)  # the round holds `main`
        self.gh.default_branch = "release/next"  # renamed meanwhile: the pull request goes into another branch now
        self.assertEqual(self.api.merge(7, HEAD_1, "merge").result, "not_mergeable")
        self.assertEqual(self.gh.written(), [])
        self.assertEqual(self.read(""), 2)  # the round's read, and the merge's own


if __name__ == "__main__":
    unittest.main()
