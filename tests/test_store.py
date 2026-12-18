"""This app's own files: settings, tags, backups (FR2.3, FR3.3, FR3.4)."""
import json
import unittest

import backend_path  # noqa: F401
from kiro_home import fixture_home

import paths
import store


class SettingsTest(unittest.TestCase):
    def test_the_default_is_thirty_days_and_a_saved_value_comes_back(self):
        with fixture_home():
            self.assertEqual(store.settings(), {"dormant_days": 30})
            self.assertEqual(store.save_settings(60), {"dormant_days": 60})
            self.assertEqual(store.settings(), {"dormant_days": 60})
            self.assertEqual(json.loads((paths.app_data_dir() / "settings.json").read_text(encoding="utf-8")), {"dormant_days": 60})

    def test_out_of_range_and_wrong_types_are_refused(self):
        with fixture_home():
            for bad in (0, 3651, -5, "30", 30.5, True, None):
                with self.subTest(value=bad), self.assertRaises(paths.BadRequest):
                    store.save_settings(bad)
            self.assertEqual(store.settings(), {"dormant_days": 30})

    def test_an_unreadable_settings_file_falls_back_to_the_default(self):
        with fixture_home():
            (paths.app_data_dir() / "settings.json").write_text("{nope", encoding="utf-8")
            self.assertEqual(store.settings(), {"dormant_days": 30})
            (paths.app_data_dir() / "settings.json").write_text('{"dormant_days": 99999}', encoding="utf-8")
            self.assertEqual(store.settings(), {"dormant_days": 30})


class TagsTest(unittest.TestCase):
    def test_tags_are_saved_per_agent_and_an_empty_list_removes_them(self):
        with fixture_home():
            self.assertEqual(store.tags(), {})
            store.set_tags("ahk-developer", ["code", " build "])
            self.assertEqual(store.tags(), {"ahk-developer": ["code", "build"]})
            store.set_tags("my-helper", ["chores"])
            self.assertEqual(store.set_tags("ahk-developer", []), {"my-helper": ["chores"]})

    def test_limits_on_tags(self):
        with fixture_home():
            with self.assertRaises(paths.BadRequest):
                store.set_tags("x", ["a" * 33])
            with self.assertRaises(paths.BadRequest):
                store.set_tags("x", [f"t{i}" for i in range(11)])
            with self.assertRaises(paths.BadRequest):
                store.set_tags("x", [""])
            with self.assertRaises(paths.BadRequest):
                store.set_tags("x", "code")
            with self.assertRaises(paths.BadRequest):
                store.set_tags("", ["code"])
            self.assertEqual(store.tags(), {})


class BackupTest(unittest.TestCase):
    def test_only_one_generation_of_a_backup_is_kept(self):
        with fixture_home() as home:
            target = home / "agents" / "my-helper.json"
            first = store.backup(target)
            self.assertTrue(first.is_file())
            self.assertEqual(first.read_text(encoding="utf-8"), target.read_text(encoding="utf-8"))
            target.write_text('{"name": "my-helper", "prompt": "second"}', encoding="utf-8")
            second = store.backup(target)
            backups = sorted(p.name for p in (paths.app_data_dir() / "backups").iterdir())
            self.assertEqual(len(backups), 1)
            self.assertEqual(backups[0], second.name)
            self.assertIn("second", second.read_text(encoding="utf-8"))
            self.assertTrue(second.name.startswith("my-helper."))
            self.assertTrue(second.name.endswith(".json"))

    def test_backups_of_different_files_live_side_by_side(self):
        with fixture_home() as home:
            store.backup(home / "agents" / "my-helper.json")
            store.backup(home / "agents" / "notes.md")
            names = sorted(p.name for p in (paths.app_data_dir() / "backups").iterdir())
            self.assertEqual(len(names), 2)
            self.assertTrue(any(n.endswith(".md") for n in names))


if __name__ == "__main__":
    unittest.main()
