"""The tests every factory store passes: the in-memory fake here, the store on disk in its own part.

Mix it into a TestCase and give it `make_store()`:

    class DiskStoreTest(StoreContract, unittest.TestCase):
        def make_store(self):
            return disk_store.DiskStore(some_temporary_folder)

A real store may add tests of its own (file layout, permissions, a reader that sees a half-written file);
it may not change or skip one of these.
"""
from __future__ import annotations

import dataclasses

import backend_path  # noqa: F401
import factory_sample as sample

from factory import store as factory_store
from factory.model import Action, Outcome, empty_state


class StoreContract:
    def make_store(self) -> factory_store.Store:
        raise NotImplementedError

    # --- state ---

    def test_a_new_store_answers_the_empty_state(self):
        store = self.make_store()
        self.assertEqual(store.load(), empty_state())

    def test_save_stores_the_whole_state_and_load_answers_it(self):
        store = self.make_store()
        state = dataclasses.replace(sample.sample_state(), revision=1)
        store.save(state)
        self.assertEqual(store.load(), state)
        self.assertEqual(store.load().requests[0].state, "awaiting_approval")

    def test_save_needs_the_stored_revision_plus_one(self):
        store = self.make_store()
        first = dataclasses.replace(sample.sample_state(), revision=1)
        store.save(first)
        for revision in (0, 1, 3, 12):
            with self.subTest(revision=revision), self.assertRaises(factory_store.StaleState):
                store.save(dataclasses.replace(first, revision=revision))
        self.assertEqual(store.load(), first)
        store.save(dataclasses.replace(first, revision=2, requests=()))
        self.assertEqual(store.load().requests, ())
        self.assertEqual(store.load().revision, 2)

    def test_a_writer_that_did_not_load_the_latest_loses(self):
        store = self.make_store()
        one = dataclasses.replace(store.load(), revision=1, cursor={"by": "one"})
        two = dataclasses.replace(store.load(), revision=1, cursor={"by": "two"})
        store.save(one)
        with self.assertRaises(factory_store.StaleState):
            store.save(two)
        self.assertEqual(store.load().cursor, {"by": "one"})

    # --- actions ---

    def test_posted_actions_wait_in_the_inbox_oldest_first(self):
        store = self.make_store()
        later = Action("act-0000000000cc", "cancel", sample.T0 + 50, "owner-1", "req-0123456789ab", {})
        earlier = Action("act-0000000000bb", "approve", sample.T0 + 40, "owner-1", "req-0123456789ab", {"plan_hash": sample.PLAN_HASH})
        store.post(later)
        store.post(earlier)
        self.assertEqual([action.id for action in store.inbox()], [earlier.id, later.id])
        self.assertEqual(store.outcomes(), [])

    def test_an_action_is_posted_once(self):
        store = self.make_store()
        action = Action("act-0000000000bb", "approve", sample.T0, "owner-1", "req-0123456789ab", {"plan_hash": sample.PLAN_HASH})
        store.post(action)
        with self.assertRaises(factory_store.DuplicateAction):
            store.post(action)
        store.settle(Outcome(action.id, sample.T0 + 1, True, "req-0123456789ab", "taken"))
        with self.assertRaises(factory_store.DuplicateAction):
            store.post(action)
        self.assertEqual(len(store.inbox()), 0)

    def test_settle_moves_an_action_from_the_inbox_to_the_outcomes_newest_first(self):
        store = self.make_store()
        first = Action("act-0000000000bb", "approve", sample.T0, "owner-1", "req-0123456789ab", {"plan_hash": sample.PLAN_HASH})
        second = Action("act-0000000000cc", "settings", sample.T0 + 1, "owner-1", None, {"cost_ceiling_usd": 5})
        store.post(first)
        store.post(second)
        store.settle(Outcome(first.id, sample.T0 + 2, False, "req-0123456789ab", "not_awaiting_approval"))
        self.assertEqual([action.id for action in store.inbox()], [second.id])
        store.settle(Outcome(second.id, sample.T0 + 3, True, None, "taken"))
        self.assertEqual([outcome.action_id for outcome in store.outcomes()], [second.id, first.id])
        self.assertEqual(store.outcomes()[1].code, "not_awaiting_approval")

    def test_settling_an_unknown_action_is_refused(self):
        store = self.make_store()
        with self.assertRaises(factory_store.UnknownAction):
            store.settle(Outcome("act-0000000000ee", sample.T0, True, None, "taken"))

    def test_only_the_newest_outcomes_are_kept(self):
        store = self.make_store()
        for at in range(factory_store.KEEP_OUTCOMES + 5):
            action = Action(f"act-{at:012x}", "settings", sample.T0 + at, "owner-1", None, {})
            store.post(action)
            store.settle(Outcome(action.id, sample.T0 + at, True, None, "taken"))
        kept = store.outcomes()
        self.assertEqual(len(kept), factory_store.KEEP_OUTCOMES)
        self.assertEqual(kept[0].action_id, f"act-{factory_store.KEEP_OUTCOMES + 4:012x}")

    def test_the_state_and_the_inbox_are_kept_apart(self):
        store = self.make_store()
        store.post(Action("act-0000000000bb", "approve", sample.T0, "owner-1", "req-0123456789ab", {"plan_hash": sample.PLAN_HASH}))
        store.save(dataclasses.replace(sample.sample_state(), revision=1))
        self.assertEqual(len(store.inbox()), 1)
        self.assertEqual(store.load().revision, 1)
