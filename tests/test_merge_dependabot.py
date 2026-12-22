"""The rules of scripts/merge_dependabot.py, on pull requests shaped like GitHub's REST answers. No network."""
import contextlib
import importlib.util
import io
import json
import os
import unittest
import urllib.error
from pathlib import Path
from unittest import mock

ROOT = Path(__file__).resolve().parent.parent
spec = importlib.util.spec_from_file_location("merge_dependabot", ROOT / "scripts" / "merge_dependabot.py")
md = importlib.util.module_from_spec(spec)
spec.loader.exec_module(md)

REPO = "Sibakeny/agent-harness-kit"
DEPENDABOT = {"login": "dependabot[bot]", "id": md.DEPENDABOT_ID, "type": "Bot"}
GITHUB = {"login": "web-flow", "id": md.GITHUB_COMMITTER_ID}
MESSAGE = """Bump typescript in /ui in the npm group across 1 directory

Bumps the npm group with 1 update in the /ui directory: [typescript](https://github.com/microsoft/TypeScript).


Updates `typescript` from 7.0.2 to 7.1.2
- [Release notes](https://github.com/microsoft/TypeScript/releases)
- [Commits](https://github.com/microsoft/TypeScript/compare/v7.0.2...v7.1.2)

---
updated-dependencies:
- dependency-name: typescript
  dependency-version: 7.1.2
  dependency-type: direct:development
  update-type: version-update:semver-minor
  dependency-group: npm
...

Signed-off-by: dependabot[bot] <support@github.com>
"""


def commit(sha="1ed73c46b835db424528f29f38f24bd98f64b00f", message=MESSAGE, author=DEPENDABOT, committer=GITHUB, verified=True):
    return {"sha": sha, "author": author, "committer": committer,
            "commit": {"message": message, "verification": {"verified": verified, "reason": "valid" if verified else "unsigned"}}}


def updates_message(*entries):
    """A Dependabot commit message whose trailer lists these (name, version, update-type) entries."""
    lines = ["Bump the npm group", "", "---", "updated-dependencies:"]
    for name, version, kind in entries:
        lines += [f"- dependency-name: {name}", f"  dependency-version: {version}", "  dependency-type: direct:production"]
        if kind:
            lines.append(f"  update-type: {kind}")
    lines += ["...", "", "Signed-off-by: dependabot[bot] <support@github.com>"]
    return "\n".join(lines)


def pull(number=10, ref="dependabot/npm_and_yarn/ui/npm-a57df71bf8", user=DEPENDABOT, head_repo=REPO, mergeable=True, draft=False,
         sha="1ed73c46b835db424528f29f38f24bd98f64b00f", base="main", labels=()):
    return {"number": number, "state": "open", "draft": draft, "user": user, "mergeable": mergeable,
            "mergeable_state": "clean" if mergeable else "dirty", "base": {"ref": base},
            "head": {"ref": ref, "sha": sha, "repo": {"full_name": head_repo} if head_repo else None},
            "labels": [{"name": name} for name in labels]}


def checks(*runs):
    return {"total_count": len(runs), "check_runs": [
        {"name": name, "status": status, "conclusion": conclusion, "app": {"slug": "github-actions"}} for name, status, conclusion in runs]}


GREEN = checks(("check (python 3.12)", "completed", "success"), ("check (python 3.14)", "completed", "success"))
NO_STATUS = {"state": "pending", "total_count": 0}  # what GitHub answers for a commit with no commit status at all


def two_pulls():
    """Two green Dependabot pull requests, #10 (typescript) and #11 (vite), as the four tables a FakeGitHub takes."""
    first, second = pull(number=10), pull(number=11, ref="dependabot/npm_and_yarn/ui/vite-7.3.0", sha="2" * 40)
    second_message = updates_message(("vite", "7.3.0", "version-update:semver-minor"))
    shas = (first["head"]["sha"], "2" * 40)
    return [first, second], {10: [commit()], 11: [commit(sha="2" * 40, message=second_message)]}, {s: GREEN for s in shas}, {s: NO_STATUS for s in shas}


def http_error(path, code, message):
    return urllib.error.HTTPError(path, code, "", {}, io.BytesIO(json.dumps({"message": message}).encode()))


class DecideTest(unittest.TestCase):
    def test_a_green_minor_bump_by_dependabot_is_merged(self):
        self.assertEqual(md.decide(pull(), [commit()], GREEN, NO_STATUS, REPO), (True, "typescript 7.1.2 (minor)"))

    def test_a_patch_security_update_is_treated_like_any_small_update(self):
        message = updates_message(("minimatch", "9.0.6", "version-update:semver-patch"))
        ok, why = md.decide(pull(ref="dependabot/npm_and_yarn/ui/minimatch-9.0.6", labels=("security",)), [commit(message=message)], GREEN, NO_STATUS, REPO)
        self.assertEqual((ok, why), (True, "minimatch 9.0.6 (patch)"))

    def test_a_pinned_action_bump_is_merged_whatever_its_version_jump(self):
        message = updates_message(("actions/checkout", "8.0.0", "version-update:semver-major"))
        ok, why = md.decide(pull(ref="dependabot/github_actions/actions-1a2b3c"), [commit(message=message)], GREEN, NO_STATUS, REPO)
        self.assertEqual((ok, why), (True, "pinned-action bump: actions/checkout 8.0.0"))

    def test_a_major_update_stays_open(self):
        message = updates_message(("vite", "9.0.0", "version-update:semver-major"))
        self.assertEqual(md.decide(pull(), [commit(message=message)], GREEN, NO_STATUS, REPO), (False, "major update: vite 9.0.0"))

    def test_a_group_with_one_major_update_stays_open(self):
        message = updates_message(("typescript", "7.1.2", "version-update:semver-minor"), ("vite", "9.0.0", "version-update:semver-major"))
        self.assertEqual(md.decide(pull(), [commit(message=message)], GREEN, NO_STATUS, REPO)[1], "major update: vite 9.0.0")

    def test_an_update_whose_type_is_not_stated_stays_open(self):
        message = updates_message(("typescript", "7.1.2", None))
        self.assertEqual(md.decide(pull(), [commit(message=message)], GREEN, NO_STATUS, REPO), (False, "update type of typescript is unknown"))
        self.assertEqual(md.decide(pull(), [commit(message="Bump something")], GREEN, NO_STATUS, REPO)[1], "the commit message names no updated dependency")

    def test_a_pull_request_someone_else_opened_stays_open(self):
        lookalike = {"login": "dependabot", "id": 1234, "type": "User"}
        self.assertEqual(md.decide(pull(user=lookalike), [commit()], GREEN, NO_STATUS, REPO), (False, "not opened by Dependabot (author dependabot)"))
        bot_with_other_id = {"login": "dependabot[bot]", "id": 1234, "type": "Bot"}
        self.assertFalse(md.decide(pull(user=bot_with_other_id), [commit()], GREEN, NO_STATUS, REPO)[0])
        self.assertFalse(md.decide(pull(user=dict(DEPENDABOT, type="User")), [commit()], GREEN, NO_STATUS, REPO)[0])

    def test_a_pull_request_from_a_fork_or_a_strange_branch_stays_open(self):
        self.assertEqual(md.decide(pull(head_repo="someone/agent-harness-kit"), [commit()], GREEN, NO_STATUS, REPO), (False, "head is in another repository"))
        self.assertFalse(md.decide(pull(head_repo=None), [commit()], GREEN, NO_STATUS, REPO)[0])
        self.assertEqual(md.decide(pull(ref="fix-things"), [commit()], GREEN, NO_STATUS, REPO), (False, "branch fix-things is not a Dependabot branch"))
        self.assertEqual(md.decide(pull(base="release"), [commit()], GREEN, NO_STATUS, REPO), (False, "not against main"))
        self.assertEqual(md.decide(pull(draft=True), [commit()], GREEN, NO_STATUS, REPO), (False, "draft"))

    def test_a_branch_with_anyone_elses_commit_stays_open(self):
        person = {"login": "someone", "id": 42}
        theirs = commit(sha="abcdef0123456789", author=person, committer=person)
        self.assertEqual(md.decide(pull(), [commit(), theirs], GREEN, NO_STATUS, REPO), (False, "commit abcdef0 is not Dependabot's own signed commit"))
        spoofed = commit(sha="abcdef0123456789", author=DEPENDABOT, committer=person, verified=False)
        self.assertFalse(md.decide(pull(), [spoofed], GREEN, NO_STATUS, REPO)[0])
        unsigned = commit(verified=False)
        self.assertFalse(md.decide(pull(), [unsigned], GREEN, NO_STATUS, REPO)[0])
        self.assertEqual(md.decide(pull(), [], GREEN, NO_STATUS, REPO), (False, "no commits"))

    def test_a_red_pending_or_missing_check_stays_open(self):
        pending = checks(("check (python 3.12)", "completed", "success"), ("check (python 3.14)", "in_progress", None))
        self.assertEqual(md.decide(pull(), [commit()], pending, NO_STATUS, REPO), (False, "check 'check (python 3.14)' is still in_progress"))
        red = checks(("check (python 3.12)", "completed", "failure"), ("check (python 3.14)", "completed", "success"))
        self.assertEqual(md.decide(pull(), [commit()], red, NO_STATUS, REPO), (False, "check 'check (python 3.12)' ended failure"))
        self.assertEqual(md.decide(pull(), [commit()], checks(), NO_STATUS, REPO), (False, "no check on the head"))
        other_app = {"total_count": 1, "check_runs": [{"name": "x", "status": "completed", "conclusion": "success", "app": {"slug": "other"}}]}
        self.assertEqual(md.decide(pull(), [commit()], other_app, NO_STATUS, REPO), (False, "no GitHub Actions check on the head"))
        self.assertEqual(md.decide(pull(), [commit()], GREEN, {"state": "failure", "total_count": 1}, REPO), (False, "commit status is failure"))
        self.assertEqual(md.decide(pull(), [commit()], GREEN, {"state": "pending", "total_count": 1}, REPO), (False, "commit status is pending"))

    def test_a_conflict_or_an_unknown_mergeability_stays_open(self):
        self.assertEqual(md.decide(pull(mergeable=False), [commit()], GREEN, NO_STATUS, REPO), (False, "conflicts with main"))
        self.assertEqual(md.decide(pull(mergeable=None), [commit()], GREEN, NO_STATUS, REPO), (False, "GitHub has not said yet whether it merges cleanly"))

    def test_the_trailer_of_a_real_dependabot_commit_is_read(self):
        self.assertEqual(md.parse_updates(MESSAGE), [("typescript", "7.1.2", "version-update:semver-minor")])
        two = updates_message(("a", "1.2.3", "version-update:semver-patch"), ("b", "2.0.0", "version-update:semver-major"))
        self.assertEqual(md.parse_updates(two), [("a", "1.2.3", "version-update:semver-patch"), ("b", "2.0.0", "version-update:semver-major")])
        self.assertEqual(md.parse_updates("no trailer here\nupdated-dependencies: nope"), [])


class FakeGitHub:
    """Answers the REST calls run() makes from a table; records writes. fail maps (method, path) to the error that call raises."""

    def __init__(self, pulls, commits, check_runs, statuses, fail=None):
        self.repo = REPO
        self.pulls = {p["number"]: p for p in pulls}
        self.commits, self.check_runs, self.statuses = commits, check_runs, statuses
        self.fail = fail or {}
        self.writes = []

    def call(self, method, path, body=None):
        if method != "GET":
            self.writes.append((method, path, body))
        if (method, path) in self.fail:
            raise self.fail[(method, path)]
        if method == "GET" and path.startswith("/pulls?"):
            return [p for p in self.pulls.values() if p["state"] == "open"]
        if method == "GET" and path.startswith("/pulls/") and path.endswith("/commits?per_page=100"):
            return self.commits[int(path.split("/")[2])]
        if method == "GET" and path.startswith("/pulls/"):
            return self.pulls[int(path.split("/")[2])]
        if method == "GET" and path.startswith("/commits/"):
            sha = path.split("/")[2]
            return self.check_runs[sha] if path.endswith("check-runs?per_page=100") else self.statuses[sha]
        if method == "PUT":
            number = int(path.split("/")[2])
            self.pulls[number]["state"] = "closed"
            # The other open pull request now conflicts with main, as a second npm bump touching ui/dist would.
            for other in self.pulls.values():
                if other["state"] == "open":
                    other["mergeable"] = False
            return {"sha": "feedfacefeedface", "merged": True}
        return None


class RunTest(unittest.TestCase):
    def setUp(self):
        md.sleep = lambda seconds: None

    def test_nothing_open_is_said_and_nothing_is_written(self):
        github = FakeGitHub([], {}, {}, {})
        lines = []
        self.assertEqual(md.run(github, dry_run=False, log=lines.append), 0)
        self.assertEqual(lines, ["no open pull request"])
        self.assertEqual(github.writes, [])

    def test_a_dry_run_only_says_what_it_would_merge(self):
        github = FakeGitHub([pull()], {10: [commit()]}, {pull()["head"]["sha"]: GREEN}, {pull()["head"]["sha"]: NO_STATUS})
        lines = []
        self.assertEqual(md.run(github, dry_run=True, log=lines.append), 0)
        self.assertEqual(lines, ["#10 would merge (typescript 7.1.2 (minor)) at head 1ed73c4"])
        self.assertEqual(github.writes, [])

    def test_a_merge_names_the_judged_head_and_then_starts_the_check_on_main(self):
        sha = pull()["head"]["sha"]
        github = FakeGitHub([pull()], {10: [commit()]}, {sha: GREEN}, {sha: NO_STATUS})
        lines = []
        self.assertEqual(md.run(github, dry_run=False, log=lines.append), 0)
        self.assertEqual(github.writes, [
            ("PUT", "/pulls/10/merge", {"sha": sha, "merge_method": "merge"}),
            ("POST", "/actions/workflows/check.yml/dispatches", {"ref": "main"}),
        ])
        self.assertEqual(lines, ["#10 merge (typescript 7.1.2 (minor)) at head 1ed73c4: merged as feedfac", "started check.yml on main for the merged result"])

    def test_the_second_of_two_is_read_again_after_the_first_merges_and_a_new_conflict_keeps_it_open(self):
        github = FakeGitHub(*two_pulls())
        lines = []
        self.assertEqual(md.run(github, dry_run=False, log=lines.append), 0)
        self.assertEqual([w[1] for w in github.writes], ["/pulls/10/merge", "/actions/workflows/check.yml/dispatches"])
        self.assertEqual(lines[1], "#11 skip: conflicts with main")

    def test_a_head_that_moved_between_the_read_and_the_merge_is_a_skip_not_a_failure(self):
        sha = pull()["head"]["sha"]
        moved = http_error("/pulls/10/merge", 409, "Head branch was modified. Review and try the merge again.")
        github = FakeGitHub([pull()], {10: [commit()]}, {sha: GREEN}, {sha: NO_STATUS}, fail={("PUT", "/pulls/10/merge"): moved})
        lines = []
        self.assertEqual(md.run(github, dry_run=False, log=lines.append), 0)
        self.assertEqual(lines, ["#10 skip: head moved after it was judged (409 Head branch was modified. Review and try the merge again.)"])
        self.assertEqual([w[0] for w in github.writes], ["PUT"])

    def test_a_merge_github_refuses_for_another_reason_ends_the_run_red_but_the_next_is_still_judged(self):
        refused = http_error("/pulls/10/merge", 405, "Pull Request is not mergeable")
        github = FakeGitHub(*two_pulls(), fail={("PUT", "/pulls/10/merge"): refused})
        lines = []
        self.assertEqual(md.run(github, dry_run=False, log=lines.append), 1)
        self.assertEqual(lines, [
            "#10 error: GitHub refused the merge (405 Pull Request is not mergeable)",
            "#11 merge (vite 7.3.0 (minor)) at head 2222222: merged as feedfac",
            "started check.yml on main for the merged result",
        ])
        self.assertEqual([w[1] for w in github.writes], ["/pulls/10/merge", "/pulls/11/merge", "/actions/workflows/check.yml/dispatches"])

    def test_an_error_while_reading_one_pull_request_leaves_it_open_and_the_next_is_still_judged(self):
        github = FakeGitHub(*two_pulls(), fail={("GET", "/pulls/10"): http_error("/pulls/10", 502, "Bad gateway")})
        lines = []
        self.assertEqual(md.run(github, dry_run=False, log=lines.append), 1)
        self.assertEqual(lines, [
            "#10 error: 502 Bad gateway",
            "#11 merge (vite 7.3.0 (minor)) at head 2222222: merged as feedfac",
            "started check.yml on main for the merged result",
        ])
        self.assertEqual([w[1] for w in github.writes], ["/pulls/11/merge", "/actions/workflows/check.yml/dispatches"])

    def test_the_check_is_started_on_main_even_when_a_read_after_the_merge_fails(self):
        github = FakeGitHub(*two_pulls(), fail={("GET", "/pulls/11/commits?per_page=100"): urllib.error.URLError("timed out")})
        lines = []
        self.assertEqual(md.run(github, dry_run=False, log=lines.append), 1)
        self.assertEqual(lines, [
            "#10 merge (typescript 7.1.2 (minor)) at head 1ed73c4: merged as feedfac",
            "#11 error: no answer from GitHub (timed out)",
            "started check.yml on main for the merged result",
        ])
        self.assertEqual([w[1] for w in github.writes], ["/pulls/10/merge", "/actions/workflows/check.yml/dispatches"])

    def test_even_a_fault_nobody_expected_after_a_merge_does_not_lose_the_check_on_main(self):
        github = FakeGitHub(*two_pulls(), fail={("GET", "/pulls/11"): RuntimeError("boom")})
        lines = []
        with self.assertRaises(RuntimeError):
            md.run(github, dry_run=False, log=lines.append)
        self.assertEqual([w[1] for w in github.writes], ["/pulls/10/merge", "/actions/workflows/check.yml/dispatches"])

    def test_a_check_that_could_not_be_started_ends_the_run_red(self):
        sha = pull()["head"]["sha"]
        refused = http_error("/actions/workflows/check.yml/dispatches", 403, "Resource not accessible by integration")
        github = FakeGitHub([pull()], {10: [commit()]}, {sha: GREEN}, {sha: NO_STATUS}, fail={("POST", "/actions/workflows/check.yml/dispatches"): refused})
        lines = []
        self.assertEqual(md.run(github, dry_run=False, log=lines.append), 1)
        self.assertEqual(lines[1], "error: could not start check.yml on main (403 Resource not accessible by integration)")

    def test_a_skipped_pull_request_is_named_with_its_reason_and_nothing_is_written(self):
        sha = pull()["head"]["sha"]
        pending = checks(("check (python 3.12)", "queued", None))
        github = FakeGitHub([pull()], {10: [commit()]}, {sha: pending}, {sha: NO_STATUS})
        lines = []
        self.assertEqual(md.run(github, dry_run=False, log=lines.append), 0)
        self.assertEqual(lines, ["#10 skip: check 'check (python 3.12)' is still queued"])
        self.assertEqual(github.writes, [])


class MainTest(unittest.TestCase):
    """The exit status the workflow sees: 0 only when nothing went wrong."""

    def run_main(self, github, *argv, env=None):
        if env is None:
            env = {"GITHUB_TOKEN": "token", "GITHUB_REPOSITORY": REPO}
        md.sleep = lambda seconds: None
        out, err = io.StringIO(), io.StringIO()
        with mock.patch.dict(os.environ, env, clear=True), mock.patch.object(md, "GitHub", lambda token, repo: github), \
                contextlib.redirect_stdout(out), contextlib.redirect_stderr(err):
            code = md.main(list(argv))
        return code, out.getvalue(), err.getvalue()

    def test_a_clean_run_exits_0(self):
        code, out, err = self.run_main(FakeGitHub(*two_pulls()))
        self.assertEqual((code, err), (0, ""))
        self.assertIn("#10 merge", out)

    def test_a_dry_run_exits_0_and_says_so(self):
        code, out, _ = self.run_main(FakeGitHub(*two_pulls()), "--dry-run")
        self.assertEqual(code, 0)
        self.assertEqual(out.splitlines()[0], "dry run: nothing is merged")

    def test_a_run_with_one_refused_merge_exits_1(self):
        refused = http_error("/pulls/10/merge", 405, "Pull Request is not mergeable")
        code, out, _ = self.run_main(FakeGitHub(*two_pulls(), fail={("PUT", "/pulls/10/merge"): refused}))
        self.assertEqual(code, 1)
        self.assertIn("#11 merge", out)

    def test_a_run_that_cannot_even_list_the_pull_requests_exits_1_with_the_reason(self):
        listing = "/pulls?state=open&base=main&per_page=100&sort=created&direction=asc"
        code, _, err = self.run_main(FakeGitHub([], {}, {}, {}, fail={("GET", listing): urllib.error.URLError("no route to host")}))
        self.assertEqual((code, err.strip()), (1, "error: no answer from GitHub (no route to host)"))

    def test_missing_token_or_repository_exits_2(self):
        code, _, err = self.run_main(FakeGitHub([], {}, {}, {}), env={"GITHUB_REPOSITORY": REPO})
        self.assertEqual(code, 2)
        self.assertIn("GITHUB_TOKEN", err)


if __name__ == "__main__":
    unittest.main()
