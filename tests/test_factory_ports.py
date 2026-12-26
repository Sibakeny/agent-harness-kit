"""The GitHub port and its fake: the permission rule, the `since` of an approval, the write budget, merging one head only."""
import json
import unittest

import backend_path  # noqa: F401
import factory_sample as sample

from factory import ports
from factory.model import Labels, Malformed


class PortTest(unittest.TestCase):
    def test_the_port_itself_does_nothing(self):
        api = ports.GitHubApi()
        for call in (lambda: api.trigger_events(0.0), lambda: api.checks(sample.HEAD_1), lambda: api.default_branch_protection(), lambda: api.default_branch(), lambda: api.up_to_date(sample.HEAD_1),
                     lambda: api.pull_request_openings(0.0), lambda: api.qa_label_events(0.0), lambda: api.resolve("main", {}), lambda: api.set_qa_label(7, None)):
            with self.assertRaises(NotImplementedError):
                call()

    def test_the_input_hash_is_the_one_the_design_names(self):
        self.assertEqual(ports.input_hash("Title", "Body"), ports.input_hash("Title", "Body"))
        self.assertNotEqual(ports.input_hash("Title", "Body"), ports.input_hash("Title\nBody", ""))
        with self.assertRaises(Malformed):
            ports.IssueInput(42, "Title", "Body", sample.HASH_A, "", sample.T0)  # a hash that is not of this text

    def test_the_results_hold_to_their_sets(self):
        with self.assertRaises(Malformed):
            ports.LabelEvent(42, "factory", "someone", "Robot", "write", sample.T0, 1)
        with self.assertRaises(Malformed):
            ports.CheckResult(sample.HEAD_1, "yellow", 1, ())
        with self.assertRaises(Malformed):
            ports.MergeResult(101, "merged", None)  # a merge has a sha
        with self.assertRaises(Malformed):
            ports.MergeResult(101, "other_head", sample.MERGE_SHA)
        self.assertTrue(ports.BranchProtection("main", ("check (python 3.12)",), True, sample.T0).protected)
        self.assertFalse(ports.BranchProtection("main", (), True, sample.T0).protected)
        self.assertFalse(ports.BranchProtection("main", ("check",), False, sample.T0).protected)


class FakeGitHubTest(unittest.TestCase):
    def setUp(self):
        self.gh = ports.FakeGitHub(sample.REPO, per_hour=3)
        self.gh.now = sample.T0
        self.gh.add_issue(42, "Show each request's cost on the list", "What & why ...")

    def test_only_a_user_with_write_or_more_may_trigger_approve_or_stop(self):
        for issue in (43, 44, 45):
            self.gh.add_issue(issue, "Another", "issue")
        self.gh.label(42, "factory", "maintainer", "User", "write", sample.T0 + 1)
        self.gh.label(43, "factory", "passer-by", "User", "read", sample.T0 + 2)
        self.gh.label(44, "factory", "dependabot[bot]", "Bot", "write", sample.T0 + 3)
        self.gh.label(45, "factory", "owner", "User", "admin", sample.T0 + 4)
        events = self.gh.trigger_events(sample.T0)
        self.assertEqual([event.actor for event in events], ["maintainer", "passer-by", "dependabot[bot]", "owner"])  # every event is read
        self.assertEqual([event.authorized for event in events], [True, False, False, True])  # the rule says which count
        self.assertEqual(self.gh.trigger_events(sample.T0 + 3), [events[3]])  # `since` is exclusive

    def test_the_oldest_trigger_comes_first_whatever_its_issue(self):
        self.gh.add_issue(43, "Another", "issue")
        later = self.gh.label(42, "factory", "maintainer", at=sample.T0 + 5)
        earlier = self.gh.label(43, "factory", "maintainer", at=sample.T0 + 3)
        self.assertEqual(self.gh.trigger_events(sample.T0), [earlier, later])

    def test_a_trigger_is_of_who_set_the_label_as_it_is_now(self):
        self.gh.label(42, "factory", "maintainer", at=sample.T0 + 1)
        self.gh.unlabel(42, "factory")
        self.assertEqual(self.gh.trigger_events(sample.T0), [])  # taken back: nothing starts
        again = self.gh.label(42, "factory", "helper", permission="triage", at=sample.T0 + 3)
        self.assertEqual(self.gh.trigger_events(sample.T0), [again])  # not the maintainer's any more
        self.assertFalse(again.authorized)
        self.gh.unlabel(42, "factory")
        back = self.gh.label(42, "factory", "maintainer", at=sample.T0 + 5)
        self.assertEqual(self.gh.trigger_events(sample.T0 + 1), [back])
        self.assertEqual(self.gh.trigger_events(sample.T0 + 5), [])

    def test_an_approval_and_a_stop_are_of_who_set_the_label_as_it_is_now(self):
        for issue, label, read in ((43, "factory:approved", self.gh.approval_event), (44, "factory:stop", self.gh.stop_event)):
            for step in (0, 1):  # all in one second, and a second apart
                with self.subTest(label, step=step):
                    self.gh.add_issue(issue + 10 * step, "Another", "issue")
                    first = self.gh.label(issue + 10 * step, label, "maintainer", at=sample.T0 + 1)
                    self.assertEqual(read(issue + 10 * step, sample.T0), first)
                    self.gh.unlabel(issue + 10 * step, label)
                    self.assertIsNone(read(issue + 10 * step, sample.T0))  # taken back
                    helper = self.gh.label(issue + 10 * step, label, "helper", permission="triage", at=sample.T0 + 1 + step)
                    self.assertEqual(read(issue + 10 * step, sample.T0), helper)  # not the maintainer's any more
                    self.assertFalse(helper.authorized)
                    self.gh.unlabel(issue + 10 * step, label)
                    again = self.gh.label(issue + 10 * step, label, "maintainer", at=sample.T0 + 1 + 2 * step)
                    self.assertEqual(read(issue + 10 * step, sample.T0), again)  # and the helper does not stand in the way
                    self.assertTrue(again.authorized)
                    self.gh.label(issue + 10 * step, "a label of another use", "helper", at=sample.T0 + 5)
                    self.assertEqual(read(issue + 10 * step, sample.T0), again)
                    self.assertIsNone(read(issue + 10 * step, sample.T0 + 9))
                    # `since` itself counts for an approval, and not for a stop.
                    self.assertEqual(read(issue + 10 * step, again.at), again if label == "factory:approved" else None)

    def test_a_label_the_factory_took_off_says_nothing_any_more(self):
        self.gh.label(42, "factory:approved", "maintainer", at=sample.T0 + 1)
        self.gh.remove_label(42, "factory:approved")
        self.assertIsNone(self.gh.approval_event(42, sample.T0))

    def test_an_approval_counts_only_after_the_plan_came_up_for_approval(self):
        self.gh.label(42, "factory:approved", "maintainer", at=sample.T0 + 100)  # on the earlier plan
        came_up = sample.T0 + 200  # plan_check_ready of the new plan: the request's state_since
        self.assertIsNone(self.gh.approval_event(42, came_up))
        fresh = self.gh.label(42, "factory:approved", "maintainer", at=came_up + 50)
        self.assertEqual(self.gh.approval_event(42, came_up), fresh)
        # Whole seconds: GitHub stamps the label to the second, the resident's clock has fractions.
        same_second = self.gh.label(43, "factory:approved", "maintainer", at=sample.T0 + 300)
        self.assertEqual(self.gh.approval_event(43, sample.T0 + 300.7), same_second)
        self.assertEqual(self.gh.approval_event(43, sample.T0 + 300), same_second)
        self.assertIsNone(self.gh.approval_event(43, sample.T0 + 301))
        self.assertIsNone(self.gh.approval_event(43, sample.T0 + 301.2))
        self.gh.remove_label(42, "factory:approved")  # what the resident does when a request leaves awaiting_approval unapproved
        self.assertNotIn("factory:approved", self.gh.issue_labels[42])
        self.assertEqual(self.gh.writes[-1], ("remove_label", 42, "factory:approved"))

    def test_the_issue_text_comes_with_the_hash_the_approval_rule_compares(self):
        before = self.gh.issue_input(42)
        self.assertEqual(before.hash, ports.input_hash(before.title, before.body))
        after = self.gh.edit_issue(42, before.title, "What & why ... and more")
        self.assertNotEqual(before.hash, after.hash)
        with self.assertRaises(ports.GitHubError):
            self.gh.issue_input(43)

    def test_checks_are_pending_until_they_ran(self):
        self.assertEqual(self.gh.checks(sample.HEAD_1), ports.CheckResult(sample.HEAD_1, "pending", 0, ()))
        self.gh.set_checks(sample.HEAD_1, "red", ("check (python 3.12)",), total=2)
        self.assertEqual(self.gh.checks(sample.HEAD_1).failed, ("check (python 3.12)",))

    def test_a_pull_request_is_found_before_it_is_opened_again_and_merges_at_one_head_only(self):
        branch = "factory/req-0123456789ab-u1-request-store"
        self.assertIsNone(self.gh.find_pr(branch))
        opened = self.gh.create_pr(branch, "pr-title.txt", "pr-body.md", draft=True)
        self.assertEqual(self.gh.find_pr(branch), opened)  # a restart reads this instead of opening a second one
        self.gh.push(opened.number, sample.HEAD_1)
        other = self.gh.merge(opened.number, sample.HEAD_2, "merge")
        self.assertEqual(other.result, "other_head")
        self.assertIsNone(self.gh.pr(opened.number).merged_sha)
        merged = self.gh.merge(opened.number, sample.HEAD_1, "merge")
        self.assertEqual(merged.result, "merged")
        self.assertEqual(self.gh.pr(opened.number).merged_sha, merged.sha)
        self.assertIn(f"--match-head-commit {sample.HEAD_1}", self.gh.writes[-1][2])
        self.assertIsNone(self.gh.find_pr(branch))  # merged: no longer the open one

    def test_one_that_is_merged_already_is_merged_without_a_write(self):
        opened = self.gh.create_pr("factory/req-0123456789ab-u1-request-store", "pr-title.txt", "pr-body.md", draft=False)
        self.gh.push(opened.number, sample.HEAD_1)
        merged = self.gh.merge(opened.number, sample.HEAD_1, "merge")
        writes = list(self.gh.writes)
        self.assertEqual(self.gh.merge(opened.number, sample.HEAD_1, "merge"), merged)  # a restart after the merge asks again
        self.assertEqual(self.gh.merge(opened.number, sample.HEAD_2, "merge").result, "other_head")
        self.assertEqual((self.gh.writes, self.gh.writes_last_hour(sample.T0)), (writes, 2))
        self.assertTrue(self.gh.budget.take(sample.T0))
        self.assertEqual(self.gh.merge(opened.number, sample.HEAD_1, "squash"), merged)  # also with the budget spent

    def left_behind(self, head):
        self.gh.behind.add(head)

    def test_a_head_without_the_newest_commit_of_the_default_branch_is_not_merged(self):
        opened = self.gh.create_pr("factory/req-0123456789ab-u1-request-store", "pr-title.txt", "pr-body.md", draft=False)
        self.gh.push(opened.number, sample.HEAD_1)
        self.assertTrue(self.gh.up_to_date(sample.HEAD_1))
        self.left_behind(sample.HEAD_1)  # another pull request was merged since
        self.assertFalse(self.gh.up_to_date(sample.HEAD_1))
        writes = list(self.gh.writes)
        self.assertEqual(self.gh.merge(opened.number, sample.HEAD_1, "merge"), ports.MergeResult(opened.number, "behind", None))
        self.assertEqual((self.gh.writes, self.gh.writes_last_hour(sample.T0)), (writes, 1))
        self.gh.push(opened.number, sample.HEAD_2)  # it took the default branch in
        merged = self.gh.merge(opened.number, sample.HEAD_2, "merge")
        self.assertEqual(merged.result, "merged")
        self.left_behind(sample.HEAD_2)  # a merged one is merged, whatever came after it
        self.assertEqual(self.gh.merge(opened.number, sample.HEAD_2, "merge"), merged)

    def test_a_pull_request_a_person_closed_is_found_as_closed_and_not_merged(self):
        branch = "factory/req-0123456789ab-u1-request-store"
        first = self.gh.create_pr(branch, "pr-title.txt", "pr-body.md", draft=False)
        self.gh.push(first.number, sample.HEAD_1)
        self.assertFalse(self.gh.find_pr(branch).closed)
        self.gh.close(first.number)
        self.assertTrue(self.gh.pr(first.number).closed)
        self.assertEqual(self.gh.find_pr(branch), self.gh.pr(first.number))
        self.assertEqual(self.gh.merge(first.number, sample.HEAD_1, "merge"), ports.MergeResult(first.number, "not_mergeable", None))
        second = self.gh.create_pr(branch, "pr-title.txt", "pr-body.md", draft=False)  # what a person's resume leads to
        self.assertEqual(self.gh.find_pr(branch).number, second.number)  # the open one comes before the closed one
        self.gh.close(second.number)
        self.assertEqual(self.gh.find_pr(branch).number, second.number)  # and of two closed ones the newest

    def into_another_branch(self, number):
        self.gh.merge_answers[number] = "not_mergeable"

    def test_one_that_goes_or_went_into_another_branch_is_not_merged(self):
        for merged_before in (False, True):
            with self.subTest(merged_before=merged_before):
                opened = self.gh.create_pr(f"factory/req-0123456789ab-u{int(merged_before)}-request-store", "pr-title.txt", "pr-body.md", draft=False)
                self.gh.push(opened.number, sample.HEAD_1)
                if merged_before:
                    self.gh.merge(opened.number, sample.HEAD_1, "merge")
                self.into_another_branch(opened.number)
                writes = list(self.gh.writes)
                self.assertEqual(self.gh.merge(opened.number, sample.HEAD_1, "merge"), ports.MergeResult(opened.number, "not_mergeable", None))
                self.assertEqual(self.gh.writes, writes)

    def test_the_write_budget_defers_every_write_and_reads_are_free(self):
        for _ in range(3):
            self.gh.set_state_label(42, "factory:planning")
        with self.assertRaises(ports.WriteDeferred):
            self.gh.upsert_status_comment(42, "status.md", None)  # a mirror: late, the state moves on
        with self.assertRaises(ports.WriteDeferred):
            self.gh.create_pr("factory/req-0123456789ab-u1-request-store", "t", "b", True)  # moves the state: it waits
        self.assertEqual(self.gh.writes_last_hour(sample.T0), 3)
        self.assertEqual(self.gh.checks(sample.HEAD_1).result, "pending")  # a read, not counted
        self.gh.now = sample.T0 + 3601
        self.assertEqual(self.gh.writes_last_hour(self.gh.now), 0)
        self.assertEqual(self.gh.upsert_status_comment(42, "status.md", None), 1)

    def test_the_status_comment_is_found_by_its_mark_and_the_factory_login_only(self):
        self.assertIsNone(self.gh.find_status_comment(42))
        self.gh.add_comment(42, "passer-by", f"{ports.STATUS_COMMENT_MARK}\nlooks like the factory but is not")
        self.assertIsNone(self.gh.find_status_comment(42))  # another login: not ours, whatever it starts with
        self.gh.add_comment(42, self.gh.login, "a plain remark without the mark")
        self.assertIsNone(self.gh.find_status_comment(42))
        comment_id = self.gh.upsert_status_comment(42, "status.md", None)
        self.assertEqual(self.gh.find_status_comment(42), comment_id)
        self.assertTrue(self.gh.comment_heads[comment_id].startswith(ports.STATUS_COMMENT_MARK))  # upsert always writes the mark
        self.assertEqual(self.gh.upsert_status_comment(42, "status.md", comment_id), comment_id)  # replaced, not added
        self.assertEqual(self.gh.find_status_comment(42), comment_id)
        self.assertIsNone(self.gh.find_status_comment(43))

    def test_only_the_factorys_status_comment_on_that_issue_is_ever_replaced(self):
        self.gh.add_issue(43, "Another", "issue")
        self.gh.budget.per_hour = 20
        theirs = self.gh.add_comment(42, "passer-by", f"{ports.STATUS_COMMENT_MARK}\na person's words")
        plain = self.gh.add_comment(42, self.gh.login, "the final report")
        elsewhere = self.gh.upsert_status_comment(43, "status.md", None)
        made = self.gh.upsert_status_comment(42, "status.md", theirs)  # there is none yet: it makes one
        self.assertNotIn(made, (theirs, plain, elsewhere))
        for wrong in (theirs, plain, elsewhere, 999):
            self.assertEqual(self.gh.upsert_status_comment(42, "status.md", wrong), made)  # it finds its own
        self.assertEqual(self.gh.comment_heads[plain], "the final report")
        self.assertEqual(sorted(self.gh.comments[42]), [theirs, plain, made])

    def test_the_state_label_replaces_the_other_state_labels_and_leaves_the_rest(self):
        self.gh.label(42, "factory", "maintainer")
        self.gh.set_state_label(42, "factory:planning")
        self.gh.set_state_label(42, "factory:awaiting-approval")
        self.assertEqual(self.gh.issue_labels[42], {"factory", "factory:awaiting-approval"})

    def test_the_budget_is_bounded_like_the_setting(self):
        with self.assertRaises(Malformed):
            ports.WriteBudget(0)
        budget = ports.WriteBudget(2)
        self.assertEqual([budget.take(sample.T0), budget.take(sample.T0 + 1), budget.take(sample.T0 + 2)], [True, True, False])
        self.assertTrue(budget.take(sample.T0 + 3601))  # the first one fell out of the hour

    def test_the_count_survives_a_restart(self):
        before = ports.WriteBudget(3)
        for at in (0, 1000.5, 3599):
            before.take(sample.T0 + at)
        now = sample.T0 + 3601
        kept = json.loads(json.dumps(before.times(now)))  # it goes through a JSON file
        self.assertEqual(kept, [sample.T0 + 1000.5, sample.T0 + 3599])
        kept_as_given = list(kept)
        after = ports.WriteBudget(3)
        after.restore(kept, now)
        self.assertEqual([after.used(now), after.take(now), after.take(now)], [2, True, False])
        self.assertEqual(kept, kept_as_given)  # the caller's list is not the budget's
        after.times(now).clear()
        self.assertEqual(after.used(now), 3)

    def test_a_time_that_cannot_be_read_counts_as_a_write_made_now(self):
        for bad in ("1", None, True, -1, float("nan"), float("inf"), -float("inf"), 1e300, 10**400, [], {}):
            with self.subTest(repr(bad)[:20]):
                budget = ports.WriteBudget(3)
                budget.restore([sample.T0 - 10, bad, sample.T0 - 20], sample.T0)
                self.assertEqual((budget.used(sample.T0), budget.take(sample.T0)), (3, False))  # and the good ones stay
                self.assertEqual((budget.used(sample.T0 + 3599), budget.used(sample.T0 + 3600)), (1, 0))

    def test_a_list_that_cannot_be_read_counts_as_a_full_hour(self):
        for bad in (None, 7, "", "[]", {}, {"0": sample.T0}, True):
            with self.subTest(bad):
                budget = ports.WriteBudget(3)
                budget.restore(bad, sample.T0)
                self.assertEqual((budget.used(sample.T0), budget.take(sample.T0)), (3, False))
                self.assertEqual((budget.used(sample.T0 + 3599), budget.used(sample.T0 + 3600)), (3, 0))

    def test_what_is_restored_takes_the_place_of_what_was_counted(self):
        budget = ports.WriteBudget(2)
        budget.take(sample.T0)
        budget.restore([sample.T0 - 9000, sample.T0 + 90000], sample.T0)  # out of the hour, and after the clock was set back
        self.assertEqual((budget.used(sample.T0), budget.used(sample.T0 + 3601)), (1, 0))
        budget.restore([sample.T0] * 5, sample.T0)  # more than fit: the setting was lowered in between
        self.assertEqual((budget.used(sample.T0), budget.take(sample.T0)), (5, False))
        budget.restore([], sample.T0)
        self.assertEqual(budget.used(sample.T0), 0)

    # --- the reads and writes of QA

    QA_RUN = "qa-0123456789ab"

    def test_an_opening_is_the_last_ready_or_reopened_entry_else_the_making(self):
        self.gh.now = sample.T0 + 1
        self.gh.add_pull_request(7, author="dev")
        self.gh.add_pull_request(8, author="dev", draft=True, head=sample.HEAD_2)
        [found] = self.gh.pull_request_openings(sample.T0)
        self.assertEqual((found.number, found.head, found.event, found.event_id, found.at, found.origin), (7, sample.HEAD_1, "open", None, sample.T0 + 1, "open"))
        self.assertEqual((found.title, found.author, found.author_type, found.permission, found.authorized), ("A change", "dev", "User", "write", True))
        ready = self.gh.ready(8, sample.T0 + 5)
        reopened = self.gh.reopen(7, sample.T0 + 9)
        found = self.gh.pull_request_openings(sample.T0)
        self.assertEqual([(one.number, one.event, one.event_id, one.at) for one in found], [(8, "ready_for_review", ready, sample.T0 + 5), (7, "reopened", reopened, sample.T0 + 9)])
        self.assertEqual([one.origin for one in found], [str(ready), str(reopened)])
        self.assertEqual(self.gh.pull_request_openings(sample.T0 + 100), [])  # neither was updated since
        self.gh.label(8, "factory:qa", "maintainer", at=sample.T0 + 200)  # a label updates the pull request: it is read again, as the same event
        self.assertEqual([(one.number, one.event_id) for one in self.gh.pull_request_openings(sample.T0 + 100)], [(8, ready)])
        self.gh.close(7)
        self.assertEqual([one.number for one in self.gh.pull_request_openings(sample.T0)], [8])

    def test_only_a_user_with_write_or_more_opened_a_pull_request_with_authority(self):
        for number, author, kind, permission in ((7, "dev", "User", "write"), (8, "passer-by", "User", "read"), (9, "dependabot[bot]", "Bot", "write"), (10, "owner", "User", "admin")):
            self.gh.add_pull_request(number, author=author, author_type=kind, permission=permission, head=f"{number:040x}")
        found = self.gh.pull_request_openings(sample.T0)
        self.assertEqual([(one.author, one.authorized) for one in found], [("dev", True), ("passer-by", False), ("dependabot[bot]", False), ("owner", True)])

    def test_a_qa_label_is_stale_after_a_commit_or_a_force_push_by_position_not_by_time(self):
        self.gh.add_pull_request(7, author="dev")
        self.gh.add_pull_request(8, author="dev", head=sample.HEAD_2)
        self.assertEqual(self.gh.qa_label_events(sample.T0), [])
        self.gh.now = sample.T0 + 2
        self.gh.label(7, "factory:qa", "maintainer", at=sample.T0 + 2)
        self.gh.label(8, "factory:qa", "passer-by", "User", "read", at=sample.T0 + 1)
        found = self.gh.qa_label_events(sample.T0)
        self.assertEqual([(one.event.issue, one.event.actor, one.event.authorized, one.head, one.stale) for one in found],
                         [(8, "passer-by", False, sample.HEAD_2, False), (7, "maintainer", True, sample.HEAD_1, False)])  # every event is read, oldest first
        self.assertEqual(self.gh.qa_label_events(sample.T0 + 2), [])  # `since` is exclusive
        self.gh.push(7, sample.HEAD_2)  # a commit after the label, in the same second: the maintainer saw other code
        [_, found] = self.gh.qa_label_events(sample.T0)
        self.assertEqual((found.head, found.stale), (sample.HEAD_2, True))
        self.gh.label(7, "factory:qa", "maintainer", at=sample.T0 + 2)  # set again, still in the same second: after the commit by position
        [_, found] = self.gh.qa_label_events(sample.T0)
        self.assertEqual((found.head, found.stale, found.event.actor), (sample.HEAD_2, False, "maintainer"))
        self.gh.force_push(7, sample.HEAD_1)
        self.assertTrue(self.gh.qa_label_events(sample.T0)[1].stale)
        self.gh.unlabel(7, "factory:qa")
        self.assertEqual([one.event.issue for one in self.gh.qa_label_events(sample.T0)], [8])
        self.gh.close(8)
        self.assertEqual(self.gh.qa_label_events(sample.T0), [])

    def test_a_label_on_a_pull_request_from_a_fork_is_stale_after_any_push_to_the_fork(self):
        """A `committed` entry stands where the commit's own date puts it, and the pusher sets that date: on a fork, the time of the
        push itself counts too. In this repository only people with write push, and the position alone decides."""
        head_3 = "3" * 40
        self.gh.now = sample.T0 + 1
        self.gh.add_pull_request(7, author="outsider", permission="read", fork="outsider/agent-harness-kit")
        self.gh.add_pull_request(8, author="dev", head=sample.HEAD_2)
        self.gh.now = sample.T0 + 5
        self.gh.label(7, "factory:qa", "maintainer")
        self.gh.label(8, "factory:qa", "maintainer")
        found = {one.event.issue: one for one in self.gh.qa_label_events(sample.T0)}
        self.assertEqual((found[7].stale, found[8].stale), (False, False))  # pushed before the label: fresh
        self.gh.now = sample.T0 + 9
        self.gh.push(7, head_3, backdated=True)  # a commit dated before the label: by position it stands before the label
        self.gh.push(8, head_3, backdated=True)
        found = {one.event.issue: one for one in self.gh.qa_label_events(sample.T0)}
        self.assertEqual((found[7].head, found[7].stale), (head_3, True))  # the fork was pushed to after the label: stale all the same
        self.assertEqual((found[8].head, found[8].stale), (head_3, False))  # here the position alone counts
        self.gh.now = sample.T0 + 12
        self.gh.label(7, "factory:qa", "maintainer")  # set again, after the push: the maintainer saw the head of now
        found = {one.event.issue: one for one in self.gh.qa_label_events(sample.T0)}
        self.assertEqual((found[7].head, found[7].stale), (head_3, False))

    def test_the_text_of_a_pull_request_and_of_a_tag(self):
        self.gh.add_pull_request(7, "Add QA", "What & why.\n\n- a list", author="dev", branch="qa-mode", base="release")
        text = self.gh.pull_request_text(7)
        self.assertEqual((text.number, text.title, text.body, text.author, text.author_type, text.base_ref, text.head, text.draft),
                         (7, "Add QA", "What & why.\n\n- a list", "dev", "User", "release", sample.HEAD_1, False))
        with self.assertRaises(ports.GitHubError):
            self.gh.pull_request_text(8)
        self.gh.add_tag("v1.2.0", sample.HEAD_1, "Release 1.2.0\n\nWhat is new.")
        self.gh.add_commit(sample.HEAD_2, "Fix the thing")
        self.gh.add_tag("v1.2.1", sample.HEAD_2)  # lightweight: the commit's message stands in
        annotated, light = self.gh.tag_text("v1.2.0"), self.gh.tag_text("v1.2.1")
        self.assertEqual((annotated.sha, annotated.message, annotated.url), (sample.HEAD_1, "Release 1.2.0\n\nWhat is new.", f"https://github.com/{sample.REPO}/commit/{sample.HEAD_1}"))
        self.assertEqual((light.sha, light.message), (sample.HEAD_2, "Fix the thing"))
        with self.assertRaises(ports.GitHubError):
            self.gh.tag_text("v9.9.9")

    def test_a_target_resolves_to_a_pull_request_a_tag_a_ref_or_nothing(self):
        self.gh.add_pull_request(7, author="dev")
        self.gh.add_branch("main", sample.HEAD_2)
        self.gh.add_commit(sample.MERGE_SHA)
        tags = {"v1.2.0": sample.HEAD_2}
        url = f"https://github.com/{sample.REPO}"
        self.assertEqual(self.gh.resolve("#7", tags), ports.Resolved(sample.HEAD_1, 7, None, None, f"{url}/pull/7"))
        self.assertEqual(self.gh.resolve("7", tags), self.gh.resolve("#7", tags))
        self.assertEqual(self.gh.resolve("v1.2.0", tags), ports.Resolved(sample.HEAD_2, None, "v1.2.0", None, f"{url}/commit/{sample.HEAD_2}"))
        self.assertEqual(self.gh.resolve("main", tags), ports.Resolved(sample.HEAD_2, None, None, "main", f"{url}/commit/{sample.HEAD_2}"))
        self.assertEqual(self.gh.resolve(sample.MERGE_SHA, tags), ports.Resolved(sample.MERGE_SHA, None, None, sample.MERGE_SHA, f"{url}/commit/{sample.MERGE_SHA}"))
        for nothing in ("#8", "8", "v1.2.0", "release", "f" * 40):
            self.assertIsNone(self.gh.resolve(nothing, {}), nothing)
        for bad in ("", "a b", "-x", "/main", "main/", "a..b", "x@{1}", "v" * 201):
            with self.assertRaises(Malformed):
                self.gh.resolve(bad, tags)

    def test_the_qa_comment_is_of_one_run_and_only_the_factorys_own_is_ever_replaced(self):
        self.gh.budget.per_hour = 20
        self.gh.add_pull_request(7, author="dev")
        mark = ports.qa_comment_mark(self.QA_RUN)
        self.assertEqual(mark, f"<!-- agent-harness-kit factory qa {self.QA_RUN} -->")
        self.assertIsNone(self.gh.find_qa_comment(7, self.QA_RUN))
        theirs = self.gh.add_comment(7, "passer-by", f"{mark}\nlooks like the factory but is not")
        plain = self.gh.add_comment(7, self.gh.login, "a plain remark")
        status = self.gh.upsert_status_comment(7, "status.md", None)
        other = self.gh.upsert_qa_comment(7, "qa-ffffffffffff", "status.md", None)  # another run on the same pull request
        self.assertIsNone(self.gh.find_qa_comment(7, self.QA_RUN))
        made = self.gh.upsert_qa_comment(7, self.QA_RUN, "status.md", theirs)  # none of this run's yet: it makes one
        self.assertNotIn(made, (theirs, plain, status, other))
        self.assertTrue(self.gh.comment_heads[made].startswith(mark))
        self.assertEqual(self.gh.find_qa_comment(7, self.QA_RUN), made)
        for wrong in (theirs, plain, status, other, 999):
            self.assertEqual(self.gh.upsert_qa_comment(7, self.QA_RUN, "status.md", wrong), made)  # it finds its own
        self.assertEqual(self.gh.upsert_qa_comment(7, self.QA_RUN, "status.md", made), made)
        self.assertEqual(self.gh.comment_heads[plain], "a plain remark")
        self.assertEqual(self.gh.find_qa_comment(7, "qa-ffffffffffff"), other)
        self.assertEqual(self.gh.find_status_comment(7), status)
        self.assertEqual(sorted(self.gh.comments[7]), [theirs, plain, status, other, made])

    def test_the_qa_label_replaces_the_other_qa_labels_and_none_takes_them_off(self):
        gh = type(self.gh)(sample.REPO, Labels(qa_trigger="qa:go"), 20)  # the trigger begins with the prefix: a person's label, it stays
        gh.now = sample.T0
        gh.add_pull_request(7, author="dev")
        gh.label(7, "qa:go", "maintainer")
        gh.label(7, "factory", "maintainer")
        gh.set_qa_label(7, "qa:checking")
        self.assertEqual(gh.issue_labels[7], {"qa:go", "factory", "qa:checking"})
        gh.set_qa_label(7, "qa:ready")
        self.assertEqual(gh.issue_labels[7], {"qa:go", "factory", "qa:ready"})
        gh.set_qa_label(7, None)
        self.assertEqual(gh.issue_labels[7], {"qa:go", "factory"})
        gh.set_qa_label(7, None)  # nothing to take off: no write
        self.assertEqual(gh.writes_last_hour(sample.T0), 4)

    def test_a_comment_on_a_commit_is_one_write_in_the_budget(self):
        self.gh.add_commit(sample.HEAD_1)
        made = self.gh.comment_on_commit(sample.HEAD_1, "status.md")
        self.assertEqual(self.gh.commit_comments[sample.HEAD_1], [made])
        self.assertEqual(self.gh.writes_last_hour(sample.T0), 1)
        second = self.gh.comment_on_commit(sample.HEAD_1, "status.md")
        self.assertEqual(self.gh.commit_comments[sample.HEAD_1], [made, second])
        self.gh.comment_on_commit(sample.HEAD_1, "status.md")
        with self.assertRaises(ports.WriteDeferred):
            self.gh.comment_on_commit(sample.HEAD_1, "status.md")
        with self.assertRaises(Malformed):
            self.gh.comment_on_commit("main", "status.md")

    def test_the_labels_the_fake_reads_are_the_settings(self):
        gh = ports.FakeGitHub(sample.REPO, Labels(trigger="bot:go", approve="bot:ok", stop="bot:stop", state_prefix="bot:"))
        gh.now = sample.T0
        gh.label(42, "bot:go", "maintainer")
        gh.label(42, "factory", "maintainer")  # not this team's trigger
        self.assertEqual(len(gh.trigger_events(0.0)), 1)
        self.assertEqual(len(gh.trigger_events(gh.now)), 0)


class CostOfTest(unittest.TestCase):
    def test_the_stand_in_counts_nothing_and_leaves_live_runs_pending(self):
        request = sample.with_runs(sample.issue_request())
        cost = ports.zero_cost(request, sample.T0 + 400)
        self.assertEqual((cost.cost, cost.estimated, cost.runs_counted, cost.runs_pending), (0.0, 0.0, 0, 1))

    def test_a_cost_reader_has_the_signature_the_protocol_names(self):
        reader: ports.CostOf = ports.zero_cost
        self.assertEqual(reader(sample.issue_request(), sample.T0).turns, 0)


if __name__ == "__main__":
    unittest.main()
