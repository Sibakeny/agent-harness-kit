"""Installing the kit (FR1.3, FR1.4)."""
import json
import unittest

import backend_path  # noqa: F401
from kiro_home import fixture_home

import kit
import paths


class PlanTest(unittest.TestCase):
    def test_the_plan_lists_ten_files_under_the_agents_folder_without_writing(self):
        with fixture_home() as home:
            before = sorted(p.name for p in (home / "agents").iterdir())
            rows = kit.plan([spec["name"] for spec in kit.kit_specs()])
            after = sorted(p.name for p in (home / "agents").iterdir())
        self.assertEqual(len(rows), 10)
        self.assertEqual(before, after)
        by_name = {row["name"]: row for row in rows}
        self.assertTrue(by_name["ahk-developer"]["exists"])
        self.assertFalse(by_name["ahk-product"]["exists"])
        self.assertTrue(by_name["ahk-product"]["path"].endswith("/agents/ahk-product.json"))
        self.assertEqual(json.loads(by_name["ahk-product"]["content"])["name"], "ahk-product")

    def test_a_name_not_in_the_kit_is_refused(self):
        with fixture_home():
            with self.assertRaises(paths.BadRequest):
                kit.plan(["ahk-product", "not-ours"])
            with self.assertRaises(paths.BadRequest):
                kit.plan([])
            with self.assertRaises(paths.BadRequest):
                kit.plan("ahk-product")


class InstallTest(unittest.TestCase):
    def test_a_missing_agent_is_written(self):
        with fixture_home() as home:
            result = kit.install(["ahk-product"], [])
            written = home / "agents" / "ahk-product.json"
            self.assertTrue(written.is_file())
            self.assertEqual(json.loads(written.read_text(encoding="utf-8"))["name"], "ahk-product")
            self.assertEqual([w["name"] for w in result["written"]], ["ahk-product"])
            self.assertEqual(result["skipped"], [])
            self.assertEqual(kit.status(home / "agents")[7]["state"], "installed")

    def test_an_existing_file_is_skipped_unless_named_for_overwrite(self):
        with fixture_home() as home:
            changed = home / "agents" / "ahk-quality.json"
            before = changed.read_text(encoding="utf-8")
            result = kit.install(["ahk-quality"], [])
            self.assertEqual(changed.read_text(encoding="utf-8"), before)
            self.assertEqual([s["name"] for s in result["skipped"]], ["ahk-quality"])
            self.assertEqual(result["written"], [])
            self.assertFalse((paths.app_data_dir() / "backups").exists())

    def test_an_overwrite_backs_the_old_file_up_first(self):
        with fixture_home() as home:
            changed = home / "agents" / "ahk-quality.json"
            before = changed.read_text(encoding="utf-8")
            result = kit.install(["ahk-quality"], ["ahk-quality"])
            self.assertEqual([w["name"] for w in result["written"]], ["ahk-quality"])
            self.assertNotEqual(changed.read_text(encoding="utf-8"), before)
            backups = list((paths.app_data_dir() / "backups").iterdir())
            self.assertEqual(len(backups), 1)
            self.assertEqual(backups[0].read_text(encoding="utf-8"), before)

    def test_unknown_names_write_nothing(self):
        with fixture_home() as home:
            before = sorted(p.name for p in (home / "agents").iterdir())
            with self.assertRaises(paths.BadRequest):
                kit.install(["ahk-product", "ahk-nobody"], [])
            with self.assertRaises(paths.BadRequest):
                kit.install(["ahk-product"], "ahk-product")
            self.assertEqual(sorted(p.name for p in (home / "agents").iterdir()), before)


if __name__ == "__main__":
    unittest.main()
