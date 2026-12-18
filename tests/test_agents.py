"""Reading agent definitions (FR2.1, FR3.1)."""
import unittest

import backend_path  # noqa: F401
from kiro_home import FIXTURES, fixture_home

import agents


class AgentsTest(unittest.TestCase):
    def test_five_definitions_are_read_with_their_origins(self):
        with fixture_home():
            found, _problems = agents.load_all()
        by_name = {d.name: d for d in found}
        self.assertEqual(sorted(by_name), ["ahk-developer", "ahk-quality", "kirocrew", "my-helper", "notes"])
        self.assertEqual(by_name["my-helper"].origin, "machine")
        self.assertEqual(by_name["kirocrew"].origin, "builtin")
        self.assertEqual(by_name["my-helper"].description, "A helper the person wrote themselves.")
        self.assertEqual(by_name["my-helper"].model, "claude-sonnet")
        self.assertEqual(by_name["my-helper"].tools, ["fs_read", "@kirocrew-core/send_message", "@github"])
        self.assertEqual(by_name["my-helper"].mcp_servers, ["github"])
        self.assertEqual(by_name["my-helper"].skills, ["my-skills/tidy"])

    def test_a_projects_own_definitions_are_read_as_project(self):
        with fixture_home() as home:
            project = home.parent / "project"
            folder = project / ".kiro" / "agents"
            folder.mkdir(parents=True)
            (folder / "local.json").write_text('{"name": "local", "prompt": "hi"}', encoding="utf-8")
            found, _problems = agents.load_all(str(project))
        local = next(d for d in found if d.name == "local")
        self.assertEqual(local.origin, "project")
        self.assertEqual(local.model, "auto")

    def test_markdown_frontmatter_and_body_are_read(self):
        definition = agents.read_definition(FIXTURES / "agents" / "notes.md", "machine")
        self.assertEqual(definition.format, "markdown")
        self.assertEqual(definition.name, "notes")
        self.assertEqual(definition.description, "Keeps meeting notes tidy")
        self.assertEqual(definition.model, "auto")
        self.assertEqual(definition.tools, ["fs_read", "fs_write"])
        self.assertTrue(definition.prompt.startswith("You are a note keeper."))

    def test_the_builtin_kirocrew_spec_is_read_only(self):
        definition = agents.read_definition(FIXTURES / "agents" / "kirocrew.json", "builtin")
        self.assertTrue(definition.readonly)
        self.assertEqual(definition.origin, "builtin")
        self.assertEqual(definition.skills, ["kirocrew/dashboard"])
        self.assertFalse(agents.read_definition(FIXTURES / "agents" / "my-helper.json", "machine").readonly)

    def test_a_broken_file_is_reported_and_the_rest_still_listed(self):
        with fixture_home():
            found, problems = agents.load_all()
        self.assertEqual(len(found), 5)
        self.assertEqual([p["name"] for p in problems], ["broken.json"])
        self.assertIn("JSON", problems[0]["reason"])

    def test_a_json_file_that_is_not_an_object_is_a_problem(self):
        with fixture_home() as home:
            (home / "agents" / "list.json").write_text("[1, 2]", encoding="utf-8")
            (home / "agents" / "open.md").write_text("---\nname: open\n", encoding="utf-8")
            _found, problems = agents.load_all()
        reasons = {p["name"]: p["reason"] for p in problems}
        self.assertIn("not an object", reasons["list.json"])
        self.assertIn("not closed", reasons["open.md"])

    def test_a_name_missing_from_the_spec_is_the_file_name(self):
        with fixture_home() as home:
            (home / "agents" / "nameless.json").write_text('{"prompt": "x"}', encoding="utf-8")
            found, _problems = agents.load_all()
        self.assertIn("nameless", [d.name for d in found])

    def test_a_missing_folder_is_an_empty_list_not_an_error(self):
        found, problems = agents.scan(FIXTURES / "no-such-folder", "machine")
        self.assertEqual((found, problems), ([], []))


if __name__ == "__main__":
    unittest.main()
