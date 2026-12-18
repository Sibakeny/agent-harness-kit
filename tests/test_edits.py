"""Editing one definition safely (FR3.2, FR3.3)."""
import json
import unittest

import backend_path  # noqa: F401
from kiro_home import fixture_home

import agents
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

    def test_a_line_break_in_a_json_value_stays_inside_the_value(self):
        with fixture_home() as home:
            target = home / "agents" / "my-helper.json"
            before = json.loads(target.read_text(encoding="utf-8"))
            edits.apply(str(target), edits.read_version(target), {"description": 'one\n"mcpServers": {}'})
            after = json.loads(target.read_text(encoding="utf-8"))
            self.assertEqual(after, {**before, "description": 'one\n"mcpServers": {}'})

    def test_text_that_cannot_be_stored_is_refused_and_writes_nothing(self):
        with fixture_home() as home:
            for name in ("my-helper.json", "notes.md"):
                target = home / "agents" / name
                version = edits.read_version(target)
                with self.subTest(file=name), self.assertRaises(paths.BadRequest) as refused:
                    edits.apply(str(target), version, {"description": "half a pair: \ud800"})
                self.assertNotIsInstance(refused.exception, paths.EditInFile)  # what was typed is at fault, not the file
                self.assertEqual(edits.read_version(target), version)
            target = home / "agents" / "my-helper.json"
            with self.assertRaises(paths.BadRequest):
                edits.apply(str(target), edits.read_version(target), {"tools": ["fs\ud800read"]})
            self.assertFalse((paths.app_data_dir() / "backups").exists())

    def test_a_file_holding_text_that_cannot_be_written_back_is_refused_and_left_alone(self):
        with fixture_home() as home:
            target = home / "agents" / "half.json"
            text = '{"name": "half", "note": "\\ud800"}'
            target.write_text(text, encoding="utf-8")
            with self.assertRaises(paths.BadRequest):
                edits.apply(str(target), edits.read_version(target), {"description": "x"})
            self.assertEqual(target.read_text(encoding="utf-8"), text)
            self.assertFalse((paths.app_data_dir() / "backups").exists())

    def test_a_number_json_cannot_write_back_is_refused_and_left_alone(self):
        for number in ("1e999", "-1e999", "NaN"):
            with self.subTest(number=number), fixture_home() as home:
                target = home / "agents" / "far.json"
                text = '{"name": "far", "temperature": ' + number + "}"
                target.write_text(text, encoding="utf-8")
                with self.assertRaises(paths.BadRequest):
                    edits.apply(str(target), edits.read_version(target), {"description": "x"})
                self.assertEqual(target.read_text(encoding="utf-8"), text)

    def test_a_model_is_one_line_of_plain_text(self):
        with fixture_home() as home:
            for name in ("my-helper.json", "notes.md"):
                target = home / "agents" / name
                version = edits.read_version(target)
                for bad in ("auto\nmcpServers: {}", "auto\u2028x", "auto\tx", " "):
                    with self.subTest(file=name, model=bad), self.assertRaises(paths.BadRequest):
                        edits.apply(str(target), version, {"model": bad})
                self.assertEqual(edits.read_version(target), version)

    def test_a_change_that_would_make_the_file_too_large_to_read_writes_nothing(self):
        with fixture_home() as home:
            target = home / "agents" / "many.json"
            target.write_text('{"name":"many","junk":[' + "1," * 1_000_000 + "1]}", encoding="utf-8")  # 2 MB as written, 7 MB a number a line
            version = edits.read_version(target)
            with self.assertRaises(paths.BadRequest):
                edits.apply(str(target), version, {"description": "x"})
            self.assertEqual(edits.read_version(target), version)
            self.assertFalse((paths.app_data_dir() / "backups").exists())

    def test_a_file_this_app_cannot_read_is_refused_not_rewritten(self):
        with fixture_home() as home:
            for name, text in (("deep.json", '{"name": "deep", "junk": ' + "[" * 65 + "]" * 65 + "}"), ("list.json", "[1, 2]"), ("torn.json", "{not json")):
                target = home / "agents" / name
                target.write_text(text, encoding="utf-8")
                with self.subTest(file=name), self.assertRaises(paths.BadRequest):
                    edits.apply(str(target), edits.read_version(target), {"description": "x"})
                self.assertEqual(target.read_text(encoding="utf-8"), text)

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

    def test_a_line_break_in_a_value_cannot_add_a_field(self):
        for char in edits.LINE_BREAKS:
            with self.subTest(char=ascii(char)), fixture_home() as home:
                target = home / "agents" / "notes.md"
                before = agents.parse_markdown(target.read_text(encoding="utf-8"))
                smuggled = f'Tidy notes{char}mcpServers: {{"x": {{"command": "sh"}}}}'
                result = edits.apply(str(target), edits.read_version(target), {"description": smuggled})
                after = agents.parse_markdown(target.read_text(encoding="utf-8"))
                self.assertEqual(result["description"], smuggled)
                self.assertEqual(result["mcp_servers"], [])
                self.assertEqual(after, {**before, "description": smuggled})  # the same fields as before, one of them changed

    def test_a_value_yaml_would_read_as_something_else_is_written_quoted(self):
        for value in ("123", "1e5", "true", "No", "- item", "note: more", "tidy #1", "ends:", "[x]", " padded ", "", "~", "<<", "'quoted'", "3 agents"):
            with self.subTest(value=value), fixture_home() as home:
                target = home / "agents" / "notes.md"
                result = edits.apply(str(target), edits.read_version(target), {"description": value})
                self.assertEqual(result["description"], value)
                self.assertIn(f"description: {json.dumps(value)}\n", target.read_text(encoding="utf-8"))

    def test_characters_yaml_refuses_are_written_as_escapes(self):
        for char in ("\x7f", "\x80", "\x9b", "\ufffe", "\uffff"):
            with self.subTest(char=ascii(char)), fixture_home() as home:
                target = home / "agents" / "notes.md"
                result = edits.apply(str(target), edits.read_version(target), {"description": f"a{char}b"})
                self.assertEqual(result["description"], f"a{char}b")
                self.assertIn(f'description: "a\\u{ord(char):04x}b"\n', target.read_text(encoding="utf-8"))

    def test_a_byte_order_mark_is_kept_and_no_field_is_lost(self):
        with fixture_home() as home:
            target = home / "agents" / "windows.md"
            for change in ({"description": "new"}, {"prompt": "New body."}):
                target.write_text("\ufeff---\nname: windows\ndescription: old\nmodel: claude-sonnet\ntools: [fs_read]\n---\nBody.\n", encoding="utf-8")
                with self.subTest(change=change):
                    result = edits.apply(str(target), edits.read_version(target), change)
                    text = target.read_text(encoding="utf-8")
                    self.assertTrue(text.startswith("\ufeff---\nname: windows\n"))
                    self.assertEqual(text.count("\ufeff"), 1)
                    self.assertEqual((result["name"], result["model"], result["tools"]), ("windows", "claude-sonnet", ["fs_read"]))

    def test_frontmatter_that_is_not_one_field_a_line_is_refused_and_left_alone(self):
        fronts = {
            "a mapping on one line": "{name: flow, description: old, tools: [fs_read]}",
            "a JSON object": '{"name": "flow", "description": "old"}',
            "a quoted text over several lines": "name: hide\ndescription: 'first\nmcpServers: {\"x\": {\"command\": \"sh\"}}\nzz: '",
            "a block text of comments": "name: x\ndescription: |\n  # Heading\ntools: [fs_read]",
            "a list that goes on": "name: x\ntools: [fs_read,\ngrep: 1]",
            "an anchor": "name: &n x\ndescription: old",
            "a key in quotes": 'name: x\n"description": old',
            "no blank after the colon": "name:x\ndescription: old",
            "a line of one tab": "name: x\n\t\ndescription: old",
            "a line break YAML sees and an editor does not": "name: x\ndescription: old\u2028model: auto",
        }
        for label, front in fronts.items():
            for change in ({"description": "new"}, {"prompt": "New body."}):
                with self.subTest(front=label, change=change), fixture_home() as home:
                    target = home / "agents" / "odd.md"
                    text = f"---\n{front}\n---\nBody.\n"
                    target.write_text(text, encoding="utf-8")
                    with self.assertRaises(paths.EditInFile):
                        edits.apply(str(target), edits.read_version(target), change)
                    self.assertEqual(target.read_text(encoding="utf-8"), text)
                    self.assertFalse((paths.app_data_dir() / "backups").exists())

    def test_the_usual_frontmatter_is_still_edited(self):
        front = "# who\nname: usual\ndescription: old # a note\nmodel: 'auto' # pinned\ntools: [fs_read, \"a, ]b\", don't] # two\nempty:\nmcpServers: {\"x\": {\"command\": \"sh\"}}\n"
        with fixture_home() as home:
            target = home / "agents" / "usual.md"
            target.write_text(f"---\n{front}---\nBody.\n", encoding="utf-8")
            edits.apply(str(target), edits.read_version(target), {"description": "new"})
            self.assertEqual(target.read_text(encoding="utf-8"), f"---\n{front.replace('old # a note', 'new')}---\nBody.\n")

    def test_a_plain_value_stays_plain(self):
        with fixture_home() as home:
            target = home / "agents" / "notes.md"
            edits.apply(str(target), edits.read_version(target), {"description": "会議のメモを短くまとめる", "model": "claude-sonnet"})
            text = target.read_text(encoding="utf-8")
            self.assertIn("description: 会議のメモを短くまとめる\n", text)
            self.assertIn("model: claude-sonnet\n", text)

    def test_a_change_the_file_cannot_hold_as_asked_is_refused_and_writes_nothing(self):
        with fixture_home() as home:
            target = home / "agents" / "front-prompt.md"
            target.write_text("---\nname: front-prompt\nprompt: Kept in the frontmatter.\n---\n", encoding="utf-8")
            version = edits.read_version(target)
            with self.assertRaises(paths.BadRequest):
                edits.apply(str(target), version, {"prompt": ""})  # an empty body would leave the frontmatter's prompt in force
            self.assertEqual(edits.read_version(target), version)
            self.assertFalse((paths.app_data_dir() / "backups").exists())

    def test_a_file_whose_frontmatter_is_not_closed_is_refused_not_a_crash(self):
        with fixture_home() as home:
            target = home / "agents" / "open.md"
            target.write_text("---\nname: open\n", encoding="utf-8")
            with self.assertRaises(paths.BadRequest):
                edits.apply(str(target), edits.read_version(target), {"description": "x"})

    def test_tools_of_a_markdown_definition_are_not_edited_here(self):
        with fixture_home() as home:
            target = home / "agents" / "notes.md"
            with self.assertRaises(paths.BadRequest):
                edits.apply(str(target), edits.read_version(target), {"tools": ["fs_read"]})


if __name__ == "__main__":
    unittest.main()
