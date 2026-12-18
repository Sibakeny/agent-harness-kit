"""Editing one definition safely (FR3.2, FR3.3)."""
import json
import unittest

import backend_path  # noqa: F401
from kiro_home import fixture_home

import edits
import paths


class EditJsonTest(unittest.TestCase):
    def test_changing_the_description_changes_nothing_else(self):
        with fixture_home() as home:
            target = home / "agents" / "my-helper.json"
            before = json.loads(target.read_text(encoding="utf-8"))
            version = edits.read_version(target)
            result = edits.apply(str(target), version, {"description": "Now tidier."})
            after = json.loads(target.read_text(encoding="utf-8"))
            self.assertEqual(after["description"], "Now tidier.")
            self.assertEqual(result["description"], "Now tidier.")
            self.assertNotEqual(result["version"], version)
            for key in before:
                if key != "description":
                    self.assertEqual(after[key], before[key], key)
            self.assertEqual(list(after), list(before))  # the order of the keys is kept
            backups = list((paths.app_data_dir() / "backups").iterdir())
            self.assertEqual(len(backups), 1)
            self.assertEqual(json.loads(backups[0].read_text(encoding="utf-8")), before)

    def test_a_stale_version_is_a_conflict_and_writes_nothing(self):
        with fixture_home() as home:
            target = home / "agents" / "my-helper.json"
            before = target.read_text(encoding="utf-8")
            with self.assertRaises(paths.Conflict):
                edits.apply(str(target), "0" * 64, {"description": "x"})
            self.assertEqual(target.read_text(encoding="utf-8"), before)

    def test_a_field_outside_the_four_is_refused(self):
        with fixture_home() as home:
            target = home / "agents" / "my-helper.json"
            version = edits.read_version(target)
            for bad in ({"name": "other"}, {"mcpServers": {}}, {"description": "ok", "hooks": {}}, {}):
                with self.subTest(changes=bad), self.assertRaises(paths.BadRequest):
                    edits.apply(str(target), version, bad)
            with self.assertRaises(paths.BadRequest):
                edits.apply(str(target), version, {"tools": "fs_read"})
            with self.assertRaises(paths.BadRequest):
                edits.apply(str(target), version, {"description": 42})
            self.assertEqual(edits.read_version(target), version)

    def test_kirocrew_json_cannot_be_edited(self):
        with fixture_home() as home:
            target = home / "agents" / "kirocrew.json"
            version = edits.read_version(target)
            with self.assertRaises(paths.BadRequest):
                edits.apply(str(target), version, {"description": "x"})
            self.assertEqual(edits.read_version(target), version)
            self.assertEqual(edits.detail(str(target))["origin"], "builtin")

    def test_a_path_outside_the_agents_folders_is_refused(self):
        with fixture_home() as home:
            outside = home.parent / "elsewhere.json"
            outside.write_text('{"name": "x"}', encoding="utf-8")
            with self.assertRaises(paths.BadRequest):
                edits.apply(str(outside), edits.read_version(outside), {"description": "x"})
            with self.assertRaises(paths.BadRequest):
                edits.detail("../elsewhere.json")
            with self.assertRaises(paths.BadRequest):
                edits.detail(str(home / "agents" / "passwd.txt"))

    def test_tools_are_replaced_as_a_list(self):
        with fixture_home() as home:
            target = home / "agents" / "ahk-quality.json"
            result = edits.apply(str(target), edits.read_version(target), {"tools": ["fs_read", "grep"]})
            self.assertEqual(result["tools"], ["fs_read", "grep"])
            self.assertEqual(json.loads(target.read_text(encoding="utf-8"))["tools"], ["fs_read", "grep"])

    def test_a_project_definition_is_reached_through_the_project(self):
        with fixture_home() as home:
            project = home.parent / "project"
            folder = project / ".kiro" / "agents"
            folder.mkdir(parents=True)
            target = folder / "local.json"
            target.write_text('{"name": "local", "prompt": "hi"}\n', encoding="utf-8")
            with self.assertRaises(paths.BadRequest):
                edits.detail(str(target))  # without the project it is outside every root
            shown = edits.detail(str(target), str(project))
            self.assertEqual(shown["origin"], "project")
            edits.apply(str(target), shown["version"], {"model": "claude-sonnet"}, str(project))
            self.assertEqual(json.loads(target.read_text(encoding="utf-8"))["model"], "claude-sonnet")


class EditMarkdownTest(unittest.TestCase):
    def test_the_body_and_frontmatter_change_and_the_rest_stays(self):
        with fixture_home() as home:
            target = home / "agents" / "notes.md"
            version = edits.read_version(target)
            result = edits.apply(str(target), version, {"prompt": "Keep notes short.", "description": "Short notes"})
            text = target.read_text(encoding="utf-8")
            self.assertEqual(result["prompt"], "Keep notes short.")
            self.assertEqual(result["description"], "Short notes")
            self.assertIn("tools: fs_read, fs_write", text)
            self.assertIn("name: notes", text)
            self.assertTrue(text.startswith("---\n"))
            self.assertTrue(text.rstrip().endswith("Keep notes short."))

    def test_tools_of_a_markdown_definition_are_not_edited_here(self):
        with fixture_home() as home:
            target = home / "agents" / "notes.md"
            with self.assertRaises(paths.BadRequest):
                edits.apply(str(target), edits.read_version(target), {"tools": ["fs_read"]})


if __name__ == "__main__":
    unittest.main()
