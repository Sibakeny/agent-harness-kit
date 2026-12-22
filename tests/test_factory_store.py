"""The in-memory fake passes the store contract; a store on disk has to pass the same tests."""
import unittest

import backend_path  # noqa: F401
from factory_contract import StoreContract

from factory import store as factory_store


class MemoryStoreTest(StoreContract, unittest.TestCase):
    def make_store(self):
        return factory_store.MemoryStore()


class StoreBaseTest(unittest.TestCase):
    def test_the_base_class_says_what_a_real_store_forgot(self):
        for name in ("load", "inbox", "outcomes"):
            with self.subTest(method=name), self.assertRaises(NotImplementedError):
                getattr(factory_store.Store(), name)()


if __name__ == "__main__":
    unittest.main()
