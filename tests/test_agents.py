"""Reading agent definitions (FR2.1, FR3.1)."""
import os
import unittest
from unittest import mock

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

    def test_a_projects_agents_folder_that_is_a_link_is_not_followed(self):
        with fixture_home() as home:
            elsewhere = home.parent / "elsewhere"
            elsewhere.mkdir()
            (elsewhere / "secret.json").write_text('{"name": "secret", "prompt": "not for this app"}', encoding="utf-8")
            project = home.parent / "cloned"
            (project / ".kiro").mkdir(parents=True)
            os.symlink(elsewhere, project / ".kiro" / "agents")
            found, problems = agents.load_all(str(project))
            machine, _ = agents.load_all()
        self.assertEqual([d.name for d in found], [d.name for d in machine])  # the machine's own, and nothing more
        linked = [p for p in problems if p["name"] == ".kiro/agents"]
        self.assertEqual(len(linked), 1)
        self.assertIn("symbolic link", linked[0]["reason"])

    def test_markdown_frontmatter_and_body_are_read(self):
        definition = agents.read_definition(FIXTURES / "agents" / "notes.md", "machine")
        self.assertEqual(definition.format, "markdown")
        self.assertEqual(definition.name, "notes")
        self.assertEqual(definition.description, "Keeps meeting notes tidy")
        self.assertEqual(definition.model, "auto")
        self.assertEqual(definition.tools, ["fs_read", "fs_write"])
        self.assertTrue(definition.prompt.startswith("You are a note keeper."))

    def test_a_list_of_bare_words_is_read_as_its_words(self):
        for text in ("[fs_read, grep]", "fs_read, grep", "['fs_read', grep]", '["fs_read", "grep"]'):
            with self.subTest(text=text):
                self.assertEqual(agents.parse_markdown(f"---\ntools: {text}\n---\n")["tools"], ["fs_read", "grep"])
        self.assertEqual(agents.parse_markdown("---\ntools: []\n---\n")["tools"], [])

    def test_the_frontmatter_ends_where_kiro_crew_ends_it(self):
        self.assertEqual(agents.split_markdown("\ufeff--- \nname: x\n---\t\nbody"), ("name: x", "body"))
        with self.assertRaises(agents.DefinitionError):  # an indented `---` closes nothing
            agents.split_markdown("---\nname: x\n  ---\nbody")
        self.assertEqual(agents.split_markdown("  ---\nname: x\n---\n")[0], "")
        self.assertEqual(agents.parse_markdown("\ufeff---\nname: x\n---\nbody"), {"name": "x", "prompt": "body"})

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

    def test_a_spec_nested_deeper_than_64_levels_is_a_problem_and_the_rest_is_listed(self):
        def nested(levels: int) -> str:  # a value that is `levels` lists deep; inside the spec's object it sits one level lower
            return "[" * levels + "]" * levels

        with fixture_home() as home:
            folder = home / "agents"
            (folder / "at-the-limit.json").write_text('{"name": "at-the-limit", "junk": ' + nested(agents.MAX_DEPTH - 1) + "}", encoding="utf-8")
            (folder / "past-it.json").write_text('{"name": "past-it", "junk": ' + nested(agents.MAX_DEPTH) + "}", encoding="utf-8")
            (folder / "far-past-it.json").write_text('{"name": "far-past-it", "junk": ' + nested(100_000) + "}", encoding="utf-8")
            (folder / "past-it.md").write_text("---\nname: past-it-md\ntools: " + nested(agents.MAX_DEPTH) + "\n---\nbody\n", encoding="utf-8")
            found, problems = agents.load_all()
            shown = [definition.summary() for definition in found] + [definition.full() for definition in found]
        self.assertEqual(len(shown), 12)  # the five of the fixtures and the one at the limit, each as a row and whole
        self.assertIn("at-the-limit", [d.name for d in found])
        reasons = {p["name"]: p["reason"] for p in problems}
        self.assertEqual({reasons[name] for name in ("past-it.json", "far-past-it.json", "past-it.md")}, {"nested deeper than 64 levels"})

    def test_a_spec_deeper_than_python_follows_is_a_problem_too(self):
        with fixture_home(), mock.patch("json.loads", side_effect=RecursionError):
            found, problems = agents.load_all()
        self.assertEqual([d.name for d in found], ["notes"])  # the Markdown one, whose values are plain text
        self.assertEqual({p["reason"] for p in problems}, {"nested deeper than 64 levels"})
        with mock.patch("json.loads", side_effect=RecursionError), self.assertRaises(agents.DefinitionError):
            agents.parse_markdown("---\nname: x\ntools: [1]\n---\n")

    def test_a_row_does_not_carry_the_raw_spec(self):
        definition = agents.read_definition(FIXTURES / "agents" / "my-helper.json", "machine")
        self.assertNotIn("raw", definition.full())
        self.assertEqual(set(definition.full()) - set(definition.summary()), {"prompt"})
        definition.full()["tools"].append("changed")  # a copy: the definition keeps its own list
        self.assertNotIn("changed", definition.tools)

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
