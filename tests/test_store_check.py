"""The parts of scripts/store_check.py that need no network."""
import importlib.util
import json
import subprocess
import unittest
from pathlib import Path

ROOT = Path(__file__).resolve().parent.parent
spec = importlib.util.spec_from_file_location("store_check", ROOT / "scripts" / "store_check.py")
store_check = importlib.util.module_from_spec(spec)
spec.loader.exec_module(store_check)


class StoreCheckTest(unittest.TestCase):
    def test_every_kind_of_file_a_manifest_names_is_found(self):
        manifest = {
            "iconPath": "assets/icon.png",
            "heroImage": "assets/hero.png",
            "screenshots": ["assets/one.png"],
            "screenshotsDark": ["assets/dark.png"],
            "backend": {"entryPoint": "backend/server.py"},
            "agents": ["agents/one.json"],
            "skills": ["skills/one"],
            "setup": {"onInstall": "setup/in.sh"},
            "ui": {"entry": "dist/index.mjs", "pages": [{"iconUrl": "icon.svg"}, {"label": "no file"}]},
        }
        self.assertEqual(sorted(store_check.named_files(manifest)), [
            "agents/one.json", "assets/dark.png", "assets/hero.png", "assets/icon.png", "assets/one.png", "backend/server.py",
            "setup/in.sh", "skills/one/SKILL.md", "ui/dist/index.mjs", "ui/icon.svg",
        ])

    def test_this_apps_own_files_are_all_there(self):
        manifest = json.loads((ROOT / "app.json").read_text(encoding="utf-8"))
        named = store_check.named_files(manifest)
        self.assertIn("ui/dist/index.mjs", named)
        for path in named:
            self.assertTrue((ROOT / path).is_file(), path)

    def test_files_of_one_machine_and_built_programs_are_told_from_the_rest(self):
        files = ["data/log", "x/.app_secret", "installed.json", "lib/a.so", "backend/data/ok.py", "ui/dist/index.mjs", "app.json"]
        self.assertEqual(store_check.out_of_place(files), ["data/log", "x/.app_secret", "installed.json", "lib/a.so"])

    def test_versions_are_compared_as_numbers(self):
        self.assertGreater(store_check.number("0.1.10"), store_check.number("0.1.9"))

    def test_a_key_that_came_or_went_is_a_change(self):
        self.assertEqual(store_check.changed_keys({"a": 1, "b": 2, "c": 3}, {"a": 1, "b": 4, "d": 5}), ["b", "c", "d"])

    def test_a_failed_run_shows_its_reason_and_not_only_its_last_line(self):
        said = "error: the minimum version is not out yet\nFAILED: 1 error(s)\n"
        failed = store_check.outcome(subprocess.CompletedProcess([], 1, said, ""))
        self.assertIn("not out yet", failed)
        self.assertEqual(store_check.outcome(subprocess.CompletedProcess([], 0, "one\nOK\n", "")), "OK")

    def test_the_command_line_takes_a_commit_and_local_and_nothing_else(self):
        self.assertEqual(store_check.asked_for([]), (False, None))
        self.assertEqual(store_check.asked_for(["abc1234"]), (False, "abc1234"))
        self.assertEqual(store_check.asked_for(["--local"]), (True, None))
        self.assertEqual(store_check.asked_for(["abc1234", "--local"]), (True, "abc1234"))
        self.assertIsNone(store_check.asked_for(["--help"]))
        self.assertIsNone(store_check.asked_for(["one", "two"]))

    def test_a_first_listing_adds_this_apps_entry_and_keeps_the_catalogs_form(self):
        listed = {"name": "other", "source": {"type": "git", "url": "https://example.com/other", "ref": "a" * 40}}
        catalog = json.dumps({"schemaVersion": 1, "apps": [listed]}, indent=2) + "\n"
        after = store_check.with_commit(catalog, None, "b" * 40)
        apps = json.loads(after)["apps"]
        self.assertEqual(apps[0], listed)
        self.assertEqual(apps[1], {
            "name": "agent-harness-kit",
            "source": {"type": "git", "url": store_check.HOME, "ref": "b" * 40},
            "categories": ["developer-tools"],
        })
        self.assertEqual(after, json.dumps(json.loads(after), indent=2) + "\n")

    def test_an_update_moves_this_apps_commit_and_nothing_else(self):
        ours = {"name": "agent-harness-kit", "source": {"type": "git", "url": store_check.HOME, "ref": "a" * 40}}
        other = {"name": "other", "source": {"type": "git", "url": "https://example.com/other", "ref": "c" * 40}}
        catalog = json.dumps({"apps": [other, ours]}, indent=2) + "\n"
        after = json.loads(store_check.with_commit(catalog, ours, "b" * 40))
        self.assertEqual(after["apps"][0], other)
        self.assertEqual(after["apps"][1]["source"]["ref"], "b" * 40)

    def test_the_first_listing_names_the_repository_the_page_links_to(self):
        manifest = json.loads((ROOT / "app.json").read_text(encoding="utf-8"))
        self.assertIn(store_check.HOME, [link["url"] for link in manifest["links"]])


if __name__ == "__main__":
    unittest.main()
