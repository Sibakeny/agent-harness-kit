#!/usr/bin/env python3
"""Merge the Dependabot pull requests that need no person, once a day.

    python3 scripts/merge_dependabot.py [--dry-run]

Run by .github/workflows/merge-dependabot.yml. For every open pull request against main it reads
the live state from GitHub and merges only when all of these hold:
- Dependabot opened it from a branch of this repository, and every commit on the branch is
  Dependabot's own commit, signed by GitHub;
- every check on its head has finished green, and at least one of them is a GitHub Actions check;
- it has no conflict with main;
- every update in it is minor or patch, or it bumps a pinned action (branch dependabot/github_actions/).
The merge names the head that was judged, so a head that moves in between is refused by GitHub.
Everything else stays open, and the log names the pull request and the reason. Nothing is posted on
a pull request. After a merge, the check workflow is started on main by hand: a merge made with the
workflow's own token does not start it by itself.

Standard library only. Needs GITHUB_TOKEN and GITHUB_REPOSITORY (owner/name) in the environment.
Exit status 0 when every pull request was judged; 1 when GitHub refused a merge for a reason other
than a moved head, or an API call failed.
"""
import json
import os
import re
import sys
import time
import urllib.error
import urllib.request

API = "https://api.github.com"
BASE = "main"
CHECK_WORKFLOW = "check.yml"
DEPENDABOT_ID = 49699333  # the GitHub account dependabot[bot]
GITHUB_COMMITTER_ID = 19864447  # GitHub's own account (web-flow), the committer that signs Dependabot's commits
ACTIONS_BRANCH = "dependabot/github_actions/"
SMALL_UPDATES = ("version-update:semver-minor", "version-update:semver-patch")
MERGEABLE_TRIES = 6  # GitHub computes mergeability after a change to main; wait this many times 5 seconds
sleep = time.sleep


class GitHub:
    """The few REST calls this needs, with the token from the environment."""

    def __init__(self, token, repo):
        self.repo = repo
        self.headers = {
            "Accept": "application/vnd.github+json",
            "Authorization": f"Bearer {token}",
            "X-GitHub-Api-Version": "2022-11-28",
            "User-Agent": "agent-harness-kit merge_dependabot",
        }

    def call(self, method, path, body=None):
        data = None if body is None else json.dumps(body).encode("utf-8")
        request = urllib.request.Request(f"{API}/repos/{self.repo}{path}", data=data, method=method, headers=self.headers)
        if data is not None:
            request.add_header("Content-Type", "application/json")
        with urllib.request.urlopen(request, timeout=60) as response:
            raw = response.read()
        return json.loads(raw) if raw else None


def parse_updates(message):
    """The dependencies a Dependabot commit message says it updates: [(name, version, update type)].

    Dependabot ends its commit message with a YAML block like
        updated-dependencies:
        - dependency-name: typescript
          dependency-version: 7.1.2
          update-type: version-update:semver-minor
    An entry with no update-type is kept with None so the caller can refuse it.
    """
    updates = []
    current = None
    in_block = False
    for line in message.splitlines():
        if line.strip() == "updated-dependencies:":
            in_block = True
            continue
        if not in_block:
            continue
        if line.strip() == "..." or (line.strip() and not line.startswith((" ", "-"))):
            break
        match = re.match(r"^\s*-?\s*([a-z-]+):\s*(.*?)\s*$", line)
        if not match:
            continue
        key, value = match.groups()
        if line.lstrip().startswith("-"):
            current = {}
            updates.append(current)
        if current is not None:
            current[key] = value
    return [(u.get("dependency-name", "?"), u.get("dependency-version", "?"), u.get("update-type")) for u in updates]


def decide(pull, commits, check_runs, status, repo, base=BASE):
    """Whether a pull request is merged now: (True, what it updates) or (False, why it stays open).

    pull, commits, check_runs and status are the REST objects for the pull request, its commits,
    the check runs on its head, and the combined commit status of its head, all read just before.
    """
    user = pull.get("user") or {}
    if user.get("id") != DEPENDABOT_ID or user.get("type") != "Bot":
        return False, f"not opened by Dependabot (author {user.get('login', '?')})"
    if pull.get("draft"):
        return False, "draft"
    if (pull.get("base") or {}).get("ref") != base:
        return False, f"not against {base}"
    head = pull.get("head") or {}
    if ((head.get("repo") or {}).get("full_name") or "").lower() != repo.lower():
        return False, "head is in another repository"
    ref = head.get("ref") or ""
    if not ref.startswith("dependabot/"):
        return False, f"branch {ref} is not a Dependabot branch"
    if not commits:
        return False, "no commits"
    for commit in commits:
        author = commit.get("author") or {}
        committer = commit.get("committer") or {}
        verification = (commit.get("commit") or {}).get("verification") or {}
        if (
            author.get("id") != DEPENDABOT_ID
            or committer.get("id") != GITHUB_COMMITTER_ID
            or verification.get("verified") is not True
        ):
            return False, f"commit {commit.get('sha', '?')[:7]} is not Dependabot's own signed commit"

    if pull.get("mergeable") is None:
        return False, "GitHub has not said yet whether it merges cleanly"
    if pull.get("mergeable") is False:
        return False, "conflicts with main"

    runs = check_runs.get("check_runs") or []
    if not runs:
        return False, "no check on the head"
    for run in runs:
        if run.get("status") != "completed":
            return False, f"check '{run.get('name')}' is still {run.get('status')}"
        if run.get("conclusion") != "success":
            return False, f"check '{run.get('name')}' ended {run.get('conclusion')}"
    if not any((run.get("app") or {}).get("slug") == "github-actions" for run in runs):
        return False, "no GitHub Actions check on the head"
    if status.get("total_count", 0) and status.get("state") != "success":
        return False, f"commit status is {status.get('state')}"

    updates = []
    for commit in commits:
        updates.extend(parse_updates((commit.get("commit") or {}).get("message") or ""))
    if ref.startswith(ACTIONS_BRANCH):
        names = ", ".join(f"{name} {version}" for name, version, _ in updates) or "pinned actions"
        return True, f"pinned-action bump: {names}"
    if not updates:
        return False, "the commit message names no updated dependency"
    for name, version, kind in updates:
        if kind is None:
            return False, f"update type of {name} is unknown"
        if kind not in SMALL_UPDATES:
            return False, f"{kind.rsplit('-', 1)[-1]} update: {name} {version}"
    return True, ", ".join(f"{name} {version} ({kind.rsplit('-', 1)[-1]})" for name, version, kind in updates)


def fetch_pull(github, number):
    """The pull request as GitHub has it now, waiting a little while GitHub works out mergeability."""
    for attempt in range(MERGEABLE_TRIES):
        pull = github.call("GET", f"/pulls/{number}")
        if pull.get("mergeable") is not None or pull.get("state") != "open":
            return pull
        if attempt + 1 < MERGEABLE_TRIES:
            sleep(5)
    return pull


def merge(github, pull):
    """Merge one pull request at the head that was judged. Returns (merged, message)."""
    number, sha = pull["number"], pull["head"]["sha"]
    try:
        result = github.call("PUT", f"/pulls/{number}/merge", {"sha": sha, "merge_method": "merge"})
    except urllib.error.HTTPError as error:
        detail = error.read().decode("utf-8", "replace")
        try:
            detail = json.loads(detail).get("message", detail)
        except ValueError:
            pass
        if error.code == 409:
            return False, f"skip: head moved after it was judged ({detail})"
        return False, f"error: GitHub refused the merge ({error.code} {detail})"
    return True, f"merged as {(result or {}).get('sha', '?')[:7]}"


def run(github, dry_run, log=print):
    """Judge every open pull request against main, oldest first. Returns the number of failures."""
    pulls = github.call("GET", f"/pulls?state=open&base={BASE}&per_page=100&sort=created&direction=asc") or []
    if not pulls:
        log("no open pull request")
        return 0
    failures = 0
    merged_any = False
    for listed in pulls:
        number = listed["number"]
        pull = fetch_pull(github, number)  # read again: an earlier merge in this run may have changed it
        if pull.get("state") != "open":
            log(f"#{number} skip: no longer open")
            continue
        sha = pull["head"]["sha"]
        commits = github.call("GET", f"/pulls/{number}/commits?per_page=100") or []
        if len(commits) >= 100:
            log(f"#{number} skip: too many commits to check")
            continue
        check_runs = github.call("GET", f"/commits/{sha}/check-runs?per_page=100") or {}
        status = github.call("GET", f"/commits/{sha}/status") or {}
        ok, reason = decide(pull, commits, check_runs, status, github.repo)
        if not ok:
            log(f"#{number} skip: {reason}")
            continue
        if dry_run:
            log(f"#{number} would merge ({reason}) at head {sha[:7]}")
            continue
        merged, message = merge(github, pull)
        log(f"#{number} {message}" if merged is False else f"#{number} merge ({reason}) at head {sha[:7]}: {message}")
        if merged:
            merged_any = True
        elif message.startswith("error"):
            failures += 1
    if merged_any:
        try:
            github.call("POST", f"/actions/workflows/{CHECK_WORKFLOW}/dispatches", {"ref": BASE})
            log(f"started {CHECK_WORKFLOW} on {BASE} for the merged result")
        except urllib.error.HTTPError as error:
            log(f"error: could not start {CHECK_WORKFLOW} on {BASE} ({error.code})")
            failures += 1
    return failures


def main(argv):
    dry_run = "--dry-run" in argv
    token = os.environ.get("GITHUB_TOKEN")
    repo = os.environ.get("GITHUB_REPOSITORY")
    if not token or not repo:
        print("GITHUB_TOKEN and GITHUB_REPOSITORY must be set", file=sys.stderr)
        return 2
    if dry_run:
        print("dry run: nothing is merged")
    try:
        failures = run(GitHub(token, repo), dry_run)
    except urllib.error.HTTPError as error:
        print(f"error: GitHub answered {error.code} for {error.url}", file=sys.stderr)
        return 1
    return 1 if failures else 0


if __name__ == "__main__":
    sys.exit(main(sys.argv[1:]))
