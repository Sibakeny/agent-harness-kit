"""What an install would write, and what the dashboard is asked to save (FR1.3, FR1.4)."""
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


class PrepareTest(unittest.TestCase):
    """What the page asks the dashboard to save. Nothing is written into the agents folder here."""

    def test_a_missing_agent_is_given_with_every_field_the_kit_has(self):
        with fixture_home() as home:
            before = sorted(p.name for p in (home / "agents").iterdir())
            answer = kit.prepare(["ahk-product"], [])
            self.assertEqual(sorted(p.name for p in (home / "agents").iterdir()), before)
            self.assertEqual(answer["skipped"], [])
            (file,) = answer["files"]
            self.assertEqual((file["name"], file["exists"]), ("ahk-product", False))
            self.assertTrue(file["path"].endswith("/agents/ahk-product.json"))
            shipped = next(spec["raw"] for spec in kit.kit_specs() if spec["name"] == "ahk-product")
            self.assertEqual({"name": file["name"], **file["fields"]}, shipped)

    def test_what_the_dashboard_saves_counts_as_installed(self):
        with fixture_home() as home:
            for name in [spec["name"] for spec in kit.kit_specs()]:
                for file in kit.prepare([name], [name])["files"]:
                    # A new agent as the dashboard makes it, then the fields the page sends.
                    made = {"name": name, "description": "", "prompt": "", "tools": ["fs_read"], "allowedTools": ["fs_read"]}
                    (home / "agents" / f"{name}.json").write_text(json.dumps({**made, **file["fields"]}), encoding="utf-8")
            self.assertEqual({row["state"] for row in kit.status()}, {"installed"})

    def test_an_existing_file_is_skipped_unless_named_for_overwrite(self):
        with fixture_home():
            answer = kit.prepare(["ahk-quality"], [])
            self.assertEqual([s["name"] for s in answer["skipped"]], ["ahk-quality"])
            self.assertEqual(answer["files"], [])
            self.assertFalse((paths.app_data_dir() / "backups").exists())

    def test_an_overwrite_backs_the_old_file_up_first(self):
        with fixture_home() as home:
            changed = home / "agents" / "ahk-quality.json"
            before = changed.read_text(encoding="utf-8")
            answer = kit.prepare(["ahk-quality"], ["ahk-quality"])
            self.assertEqual([(f["name"], f["exists"]) for f in answer["files"]], [("ahk-quality", True)])
            self.assertEqual(changed.read_text(encoding="utf-8"), before)
            backups = list((paths.app_data_dir() / "backups").iterdir())
            self.assertEqual([b.read_text(encoding="utf-8") for b in backups], [before])

    def test_unknown_names_are_refused(self):
        with fixture_home():
            with self.assertRaises(paths.BadRequest):
                kit.prepare(["ahk-product", "ahk-nobody"], [])
            with self.assertRaises(paths.BadRequest):
                kit.prepare(["ahk-product"], "ahk-product")


if __name__ == "__main__":
    unittest.main()
