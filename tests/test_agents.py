"""Reading agent definitions (FR2.1, FR3.1)."""
import json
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

    def test_a_skill_view_kiro_crew_writes_while_a_chat_runs_is_not_listed(self):
        with fixture_home() as home:
            (home / "agents" / "kirocrew-skill-view-0a1b2c.json").write_text('{"name": "my-helper", "prompt": "a view of a skill"}', encoding="utf-8")
            (home / "agents" / "._my-helper.json").write_bytes(b"\x00\x05\x16\x07 not text")
            found, problems = agents.load_all()
        self.assertEqual(len(found), 5)
        self.assertEqual([p["name"] for p in problems], ["broken.json"])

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

    def test_every_agent_of_kiro_crews_own_is_built_in_and_read_only(self):
        """The names are Kiro Crew 0.16.1's OWNED_KIRO_AGENT_FILES: whole file names, not a prefix."""
        owned = "kirocrew lite guest conductor pipeline-conductor ledger-conductor security-conductor worker mate-conductor mate-worker dashboard-author knowledge research team-lead heartbeat dashboard-manager"
        expected = ["kirocrew.json", *(f"kirocrew-{name}.json" for name in owned.split()[1:])]
        self.assertEqual(sorted(agents.BUILTIN_FILES), sorted(expected))  # written out here too: a typing error in one of the two lists is seen
        with fixture_home() as home:
            for file_name in agents.BUILTIN_FILES:
                (home / "agents" / file_name).write_text(json.dumps({"name": file_name[:-5], "prompt": "Kiro Crew's own"}), encoding="utf-8")
            (home / "agents" / "kirocrew-custom.json").write_text('{"name": "kirocrew-custom", "prompt": "mine"}', encoding="utf-8")
            found, _problems = agents.load_all()
        by_file = {os.path.basename(d.path): d for d in found}
        for file_name in agents.BUILTIN_FILES:
            with self.subTest(file=file_name):
                self.assertEqual(by_file[file_name].origin, "builtin")
                self.assertTrue(by_file[file_name].readonly)
        # A person's own file that shares the prefix is theirs.
        self.assertEqual(by_file["kirocrew-custom.json"].origin, "machine")
        self.assertFalse(by_file["kirocrew-custom.json"].readonly)

    def test_a_projects_file_of_one_of_kiro_crews_names_is_the_projects(self):
        with fixture_home() as home:
            folder = home.parent / "project" / ".kiro" / "agents"
            folder.mkdir(parents=True)
            for file_name in ("kirocrew.json", "kirocrew-worker.json"):
                (folder / file_name).write_text(json.dumps({"name": file_name[:-5], "prompt": "the project's own"}), encoding="utf-8")
            found, _problems = agents.load_all(str(home.parent / "project"))
        theirs = [d for d in found if d.origin == "project"]
        self.assertEqual(sorted(d.name for d in theirs), ["kirocrew", "kirocrew-worker"])
        self.assertFalse(any(d.readonly for d in theirs))
        self.assertEqual(next(d.origin for d in found if d.path.endswith(os.sep + "kiro/agents/kirocrew.json")), "builtin")  # the machine's is still Kiro Crew's

    def test_one_of_kiro_crews_files_under_another_spelling_is_still_kiro_crews_own(self):
        for file_name, spelled in (("kirocrew.json", "Kirocrew.json"), ("kirocrew-worker.json", "Kirocrew-Worker.json")):
            with self.subTest(file=file_name), fixture_home() as home:
                folder = home / "agents"
                if not (folder / file_name).exists():
                    (folder / file_name).write_text(json.dumps({"name": file_name[:-5], "prompt": "Kiro Crew's own"}), encoding="utf-8")
                os.rename(folder / file_name, folder / spelled)
                one_file = (folder / file_name).exists()  # a disk that does not tell capitals from small letters
                found, _problems = agents.load_all()
                origin = next(d.origin for d in found if d.path.endswith(spelled))
                self.assertEqual(origin, "builtin" if one_file else "machine")


class FolderLimitsTest(unittest.TestCase):
    """What a list costs does not grow with what a folder was filled with."""

    def folder(self, home):
        made = home.parent / "project" / ".kiro" / "agents"
        made.mkdir(parents=True)
        return made

    def test_a_list_keeps_a_digest_of_each_spec_and_not_the_spec(self):
        with fixture_home():
            found, _problems = agents.load_all()
        for definition in found:
            self.assertFalse(hasattr(definition, "raw"))
            self.assertRegex(definition.digest, r"\A[0-9a-f]{64}\Z")
            self.assertNotIn("digest", definition.summary())
            self.assertNotIn("digest", definition.full())
        self.assertEqual(agents.digest_of({"a": 1, "b": [2]}), agents.digest_of({"b": [2], "a": 1}))
        self.assertNotEqual(agents.digest_of({"a": 1}), agents.digest_of({"a": 2}))

    def test_what_is_over_the_folders_bytes_is_reported_and_a_small_file_after_it_is_still_read(self):
        with fixture_home() as home, mock.patch.object(agents, "MAX_FOLDER_BYTES", 600):
            folder = self.folder(home)
            (folder / "a-large.json").write_text(json.dumps({"name": "large", "prompt": "x" * 400}), encoding="utf-8")
            (folder / "b-large.json").write_text(json.dumps({"name": "second", "prompt": "x" * 400}), encoding="utf-8")
            (folder / "c-small.json").write_text('{"name": "small"}', encoding="utf-8")
            found, problems = agents.scan(folder, "project")
        self.assertEqual(sorted(d.name for d in found), ["large", "small"])
        self.assertEqual([(p["name"], p["reason"]) for p in problems], [("b-large.json", agents.OVER_BYTES)])

    def test_what_is_over_the_folders_count_is_not_read_and_one_line_says_so(self):
        with fixture_home() as home, mock.patch.object(agents, "MAX_FOLDER_SPECS", 3):
            folder = self.folder(home)
            for index in range(5):
                (folder / f"n{index}.json").write_text(json.dumps({"name": f"n{index}"}), encoding="utf-8")
            found, problems = agents.scan(folder, "project")
        self.assertEqual([d.name for d in found], ["n0", "n1", "n2"])
        self.assertEqual([p["reason"] for p in problems], [agents.OVER_SPECS])

    def test_a_folder_of_more_files_than_are_looked_at_says_so(self):
        with fixture_home() as home, mock.patch.object(agents, "MAX_FOLDER_ENTRIES", 4):
            folder = self.folder(home)
            for index in range(6):
                (folder / f"n{index}.txt").write_text("not a definition", encoding="utf-8")
            found, problems = agents.scan(folder, "project")
        self.assertEqual(found, [])
        self.assertEqual([p["reason"] for p in problems], [agents.OVER_ENTRIES])

    def test_depth_is_counted_the_same_for_lists_and_objects_however_wide_a_level_is(self):
        def chain(levels, wrap):
            value = wrap(None)
            for _ in range(levels - 1):
                value = wrap(value)
            return value

        for wrap in (lambda inner: [] if inner is None else [inner], lambda inner: {} if inner is None else {"k": inner}):
            self.assertTrue(agents._shallow(chain(agents.MAX_DEPTH, wrap)))
            self.assertFalse(agents._shallow(chain(agents.MAX_DEPTH + 1, wrap)))
        self.assertTrue(agents._shallow({"wide": [[] for _ in range(50_000)], "after": {"k": [1, "two", None]}}))
        self.assertFalse(agents._shallow({"wide": [[] for _ in range(1000)], "after": chain(agents.MAX_DEPTH, lambda inner: [] if inner is None else [inner])}))


class AnswersAloneTest(unittest.TestCase):
    """What `answers_alone` asks of the file itself, before it looks for a second file of the name."""

    def test_a_file_answers_to_its_file_name_and_to_the_name_it_declares_and_to_no_other(self):
        with fixture_home() as home:
            target = home / "agents" / "file-name.json"
            target.write_text('{"name": "declared"}', encoding="utf-8")
            self.assertIsNone(agents.answers_alone(target, "file-name"))
            self.assertIsNone(agents.answers_alone(target, "declared"))
            for name in ("File-Name", "Declared", "declared ", "another", ""):
                with self.subTest(name=name):
                    doubt = agents.answers_alone(target, name)
                    self.assertEqual((doubt.kind, doubt.other), ("unread", ""))

    def test_a_file_asked_for_under_another_spelling_than_the_disks_is_not_given(self):
        """A disk that does not tell capitals apart opens `Agent.json` as `agent.json`; the dashboard, comparing letter for letter, would not."""
        with fixture_home() as home:
            (home / "agents" / "Agent.json").write_text('{"prompt": "hi"}', encoding="utf-8")
            self.assertIsNone(agents.answers_alone(home / "agents" / "Agent.json", "Agent"))
            other_spelling = home / "agents" / "agent.json"
            if not other_spelling.exists():
                self.skipTest("this disk tells capitals from small letters, so that is another file")
            doubt = agents.answers_alone(other_spelling, "agent")
            self.assertEqual((doubt.kind, doubt.other), ("unread", ""))


if __name__ == "__main__":
    unittest.main()
