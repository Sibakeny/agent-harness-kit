"""Editing one definition safely (FR3.2, FR3.3)."""
import json
import os
import shutil
import unittest
from pathlib import Path
from unittest import mock

import backend_path  # noqa: F401
from kiro_home import fixture_home

import agents
import edits
import paths


def in_project(home: Path, name: str) -> Path:
    """A file in a project's folder, which this backend writes itself; a copy of the fixture when there is one of that name."""
    folder = home.parent / "project" / ".kiro" / "agents"
    folder.mkdir(parents=True, exist_ok=True)
    if (home / "agents" / name).is_file() and not (folder / name).exists():
        shutil.copy(home / "agents" / name, folder / name)
    return folder / name


def edit(target: Path, changes: dict, version: str | None = None) -> dict:
    """Edit a project's file as the page does, and give the new detail."""
    return edits.apply(str(target), version or edits.read_version(target), changes, str(target.parents[2]))["saved"]


class EditJsonTest(unittest.TestCase):
    def test_changing_the_description_changes_nothing_else(self):
        with fixture_home() as home:
            target = in_project(home, "my-helper.json")
            before = json.loads(target.read_text(encoding="utf-8"))
            version = edits.read_version(target)
            result = edit(target, {"description": "Now tidier."}, version)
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
            target = in_project(home, "my-helper.json")
            before = target.read_text(encoding="utf-8")
            with self.assertRaises(paths.Conflict):
                edit(target, {"description": "x"}, "0" * 64)
            self.assertEqual(target.read_text(encoding="utf-8"), before)

    def test_a_field_outside_the_four_is_refused(self):
        with fixture_home() as home:
            target = in_project(home, "my-helper.json")
            version = edits.read_version(target)
            for bad in ({"name": "other"}, {"mcpServers": {}}, {"description": "ok", "hooks": {}}, {}):
                with self.subTest(changes=bad), self.assertRaises(paths.BadRequest):
                    edit(target, bad, version)
            with self.assertRaises(paths.BadRequest):
                edit(target, {"tools": "fs_read"}, version)
            with self.assertRaises(paths.BadRequest):
                edit(target, {"description": 42}, version)
            self.assertEqual(edits.read_version(target), version)

    def test_kirocrew_json_cannot_be_edited(self):
        with fixture_home() as home:
            target = home / "agents" / "kirocrew.json"
            version = edits.read_version(target)
            with self.assertRaises(paths.BadRequest):
                edits.apply(str(target), version, {"description": "x"})
            self.assertEqual(edits.read_version(target), version)
            self.assertEqual(edits.detail(str(target))["origin"], "builtin")

    def test_every_agent_of_kiro_crews_own_cannot_be_edited(self):
        """Each name on Kiro Crew's list is refused outright, with a reason that is true of every one of them, and the dashboard is not asked."""
        with fixture_home() as home:
            for file_name in agents.BUILTIN_FILES:
                with self.subTest(file=file_name):
                    target = home / "agents" / file_name
                    if not target.exists():
                        target.write_text(json.dumps({"name": file_name[:-5], "prompt": "Kiro Crew's own"}), encoding="utf-8")
                    version = edits.read_version(target)
                    with self.assertRaises(paths.BadRequest) as refused:
                        edits.apply(str(target), version, {"description": "x"})
                    self.assertNotIsInstance(refused.exception, paths.EditInFile)
                    self.assertNotIn("kirocrew.json", str(refused.exception))
                    self.assertEqual(edits.read_version(target), version)
                    self.assertEqual(edits.detail(str(target))["origin"], "builtin")
            self.assertFalse((paths.app_data_dir() / "backups").exists())

    def test_a_persons_own_kirocrew_custom_json_is_still_edited(self):
        """The rule is a list of names, not the prefix: a file that only shares the prefix is the person's."""
        with fixture_home() as home:
            target = home / "agents" / "kirocrew-custom.json"
            target.write_text('{"name": "kirocrew-custom", "prompt": "mine"}', encoding="utf-8")
            answer = edits.apply(str(target), edits.read_version(target), {"description": "x"})
            self.assertEqual(answer, {"ask_dashboard": {"name": "kirocrew-custom", "changes": {"description": "x"}}})
            self.assertEqual(edits.detail(str(target))["origin"], "machine")

    def test_a_projects_file_of_one_of_kiro_crews_names_is_edited_like_any_project_file(self):
        with fixture_home() as home:
            target = in_project(home, "kirocrew-worker.json")
            target.write_text('{"name": "kirocrew-worker", "prompt": "the project\'s own"}', encoding="utf-8")
            result = edit(target, {"description": "x"})
            self.assertEqual((result["origin"], result["description"]), ("project", "x"))
            self.assertEqual(json.loads(target.read_text(encoding="utf-8"))["description"], "x")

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
            target = in_project(home, "ahk-quality.json")
            result = edit(target, {"tools": ["fs_read", "grep"]})
            self.assertEqual(result["tools"], ["fs_read", "grep"])
            self.assertEqual(json.loads(target.read_text(encoding="utf-8"))["tools"], ["fs_read", "grep"])

    def test_a_line_break_in_a_json_value_stays_inside_the_value(self):
        with fixture_home() as home:
            target = in_project(home, "my-helper.json")
            before = json.loads(target.read_text(encoding="utf-8"))
            edit(target, {"description": 'one\n"mcpServers": {}'})
            after = json.loads(target.read_text(encoding="utf-8"))
            self.assertEqual(after, {**before, "description": 'one\n"mcpServers": {}'})

    def test_text_that_cannot_be_stored_is_refused_and_writes_nothing(self):
        with fixture_home() as home:
            for name in ("my-helper.json", "notes.md"):
                target = in_project(home, name)
                version = edits.read_version(target)
                with self.subTest(file=name), self.assertRaises(paths.BadRequest) as refused:
                    edit(target, {"description": "half a pair: \ud800"}, version)
                self.assertNotIsInstance(refused.exception, paths.EditInFile)  # what was typed is at fault, not the file
                self.assertEqual(edits.read_version(target), version)
            target = in_project(home, "my-helper.json")
            with self.assertRaises(paths.BadRequest):
                edit(target, {"tools": ["fs\ud800read"]})
            self.assertFalse((paths.app_data_dir() / "backups").exists())

    def test_a_file_holding_text_that_cannot_be_written_back_is_refused_and_left_alone(self):
        with fixture_home() as home:
            target = in_project(home, "half.json")
            text = '{"name": "half", "note": "\\ud800"}'
            target.write_text(text, encoding="utf-8")
            with self.assertRaises(paths.BadRequest):
                edit(target, {"description": "x"})
            self.assertEqual(target.read_text(encoding="utf-8"), text)
            self.assertFalse((paths.app_data_dir() / "backups").exists())

    def test_a_number_json_cannot_write_back_is_refused_and_left_alone(self):
        for number in ("1e999", "-1e999", "NaN"):
            with self.subTest(number=number), fixture_home() as home:
                target = in_project(home, "far.json")
                text = '{"name": "far", "temperature": ' + number + "}"
                target.write_text(text, encoding="utf-8")
                with self.assertRaises(paths.BadRequest):
                    edit(target, {"description": "x"})
                self.assertEqual(target.read_text(encoding="utf-8"), text)

    def test_a_model_is_one_line_of_plain_text(self):
        with fixture_home() as home:
            for name in ("my-helper.json", "notes.md"):
                target = in_project(home, name)
                version = edits.read_version(target)
                for bad in ("auto\nmcpServers: {}", "auto\u2028x", "auto\tx", " "):
                    with self.subTest(file=name, model=bad), self.assertRaises(paths.BadRequest):
                        edit(target, {"model": bad}, version)
                self.assertEqual(edits.read_version(target), version)

    def test_a_change_that_would_make_the_file_too_large_to_read_writes_nothing(self):
        with fixture_home() as home:
            target = in_project(home, "many.json")
            target.write_text('{"name":"many","junk":[' + "1," * 1_000_000 + "1]}", encoding="utf-8")  # 2 MB as written, 7 MB a number a line
            version = edits.read_version(target)
            with self.assertRaises(paths.BadRequest):
                edit(target, {"description": "x"}, version)
            self.assertEqual(edits.read_version(target), version)
            self.assertFalse((paths.app_data_dir() / "backups").exists())

    def test_a_file_this_app_cannot_read_is_refused_not_rewritten(self):
        with fixture_home() as home:
            for name, text in (("deep.json", '{"name": "deep", "junk": ' + "[" * 65 + "]" * 65 + "}"), ("list.json", "[1, 2]"), ("torn.json", "{not json")):
                target = in_project(home, name)
                target.write_text(text, encoding="utf-8")
                with self.subTest(file=name), self.assertRaises(paths.BadRequest):
                    edit(target, {"description": "x"})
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


class MachineFolderTest(unittest.TestCase):
    """`~/.kiro/agents` can be read and not written from Kiro Crew's sandbox: the page asks the dashboard to save there."""

    def test_an_edit_is_checked_and_backed_up_here_and_left_for_the_dashboard_to_save(self):
        with fixture_home() as home:
            target = home / "agents" / "my-helper.json"
            before = target.read_text(encoding="utf-8")
            changes = {"description": "Now tidier.", "tools": ["fs_read"]}
            answer = edits.apply(str(target), edits.read_version(target), changes)
            self.assertEqual(answer, {"ask_dashboard": {"name": "my-helper", "changes": changes}})
            self.assertEqual(target.read_text(encoding="utf-8"), before)
            backups = list((paths.app_data_dir() / "backups").iterdir())
            self.assertEqual([b.read_text(encoding="utf-8") for b in backups], [before])

    def test_the_dashboard_is_asked_by_the_name_the_file_declares(self):
        with fixture_home() as home:
            target = home / "agents" / "file-name.json"
            target.write_text('{"name": "declared", "prompt": "hi"}', encoding="utf-8")
            answer = edits.apply(str(target), edits.read_version(target), {"prompt": "hello"})
            self.assertEqual(answer["ask_dashboard"]["name"], "declared")

    def test_a_name_that_could_mean_a_second_file_is_not_given_to_the_dashboard(self):
        """The dashboard finds an agent by the name inside a file and by a file's own name. The file checked here must be the one it finds."""
        others = {
            "a file called by that name": ("declared.json", '{"name": "something-else"}'),
            "a file that declares that name": ("twin.json", '{"name": "declared"}'),
            "the same name in other capitals": ("Declared.json", '{"name": "x"}'),
            "a file by that name that does not read": ("declared.md", "---\nname: [\n---\n"),
            "a hidden file that declares that name": (".twin.json", '{"name": "declared"}'),
            "a Markdown file called by that name": ("declared.md", "---\nname: x\n---\n"),
        }
        for what, (other_name, other_text) in others.items():
            with self.subTest(other=what), fixture_home() as home:
                target = home / "agents" / "file-name.json"
                target.write_text('{"name": "declared", "prompt": "hi"}', encoding="utf-8")
                (home / "agents" / other_name).write_text(other_text, encoding="utf-8")
                with self.assertRaises(paths.EditInFile):
                    edits.apply(str(target), edits.read_version(target), {"prompt": "hello"})
                self.assertFalse((paths.app_data_dir() / "backups").exists())

    def test_a_link_called_by_that_name_counts_and_is_not_opened(self):
        with fixture_home() as home:
            target = home / "agents" / "file-name.json"
            target.write_text('{"name": "declared", "prompt": "hi"}', encoding="utf-8")
            elsewhere = home.parent / "elsewhere.json"
            elsewhere.write_text("not a definition", encoding="utf-8")
            (home / "agents" / "declared.json").symlink_to(elsewhere)
            with self.assertRaises(paths.EditInFile):
                edits.apply(str(target), edits.read_version(target), {"prompt": "hello"})

    def test_one_letter_written_in_two_ways_is_one_name(self):
        with fixture_home() as home:
            target = home / "agents" / "file-name.json"
            target.write_text(json.dumps({"name": "caf\u00e9", "prompt": "hi"}), encoding="utf-8")
            (home / "agents" / "cafe\u0301.json").write_text('{"name": "x"}', encoding="utf-8")
            with self.assertRaises(paths.EditInFile):
                edits.apply(str(target), edits.read_version(target), {"prompt": "hello"})

    def test_a_file_the_dashboard_would_not_read_is_not_given_to_it(self):
        """Asked by name, the dashboard takes this file or refuses, as long as it reads this file. When it would not, another file could be the one it takes."""

        def second_name(target: Path) -> None:
            os.link(target, target.parent.parent / "second-name.json")

        def sidecar(target: Path) -> Path:
            return target.rename(target.with_name("._" + target.name))

        def skill_view(target: Path) -> Path:
            return target.rename(target.with_name("kirocrew-skill-view-" + target.name))

        def in_a_folder_below(target: Path) -> Path:
            (target.parent / "below").mkdir()
            return target.rename(target.parent / "below" / target.name)

        for change in (second_name, sidecar, skill_view, in_a_folder_below):
            with self.subTest(file=change.__name__), fixture_home() as home:
                target = home / "agents" / "file-name.json"
                target.write_text('{"name": "declared", "prompt": "hi"}', encoding="utf-8")
                target = change(target) or target
                with self.assertRaises(paths.EditInFile):
                    edits.apply(str(target), edits.read_version(target), {"prompt": "hello"})
                self.assertFalse((paths.app_data_dir() / "backups").exists())

    def test_a_file_the_dashboard_sets_aside_is_no_second_file_of_the_name(self):
        """The dashboard reads `<x>.json` and not `<x>.md` beside it, and reads no `._` file and none of its own skill views."""
        aside = {
            "a Markdown file beside the JSON file of its name": ("file-name.md", "---\nname: declared\n---\n"),
            "a sidecar file": ("._twin.json", '{"name": "declared"}'),
            "a skill view": ("kirocrew-skill-view-0a1b.json", '{"name": "declared"}'),
        }
        for what, (other_name, other_text) in aside.items():
            with self.subTest(other=what), fixture_home() as home:
                target = home / "agents" / "file-name.json"
                target.write_text('{"name": "declared", "prompt": "hi"}', encoding="utf-8")
                (home / "agents" / other_name).write_text(other_text, encoding="utf-8")
                answer = edits.apply(str(target), edits.read_version(target), {"prompt": "hello"})
                self.assertEqual(answer["ask_dashboard"]["name"], "declared")

    def test_a_markdown_file_with_no_json_file_of_its_name_still_counts(self):
        with fixture_home() as home:
            target = home / "agents" / "file-name.json"
            target.write_text('{"name": "declared", "prompt": "hi"}', encoding="utf-8")
            (home / "agents" / "other.md").write_text("---\nname: declared\n---\n", encoding="utf-8")
            with self.assertRaises(paths.EditInFile):
                edits.apply(str(target), edits.read_version(target), {"prompt": "hello"})

    def test_a_file_is_given_to_the_dashboard_under_the_spelling_the_disk_has_and_no_other(self):
        """The dashboard compares names letter for letter: under another spelling it would not find this file, and could find another."""
        with fixture_home() as home:
            target = home / "agents" / "File-Name.json"
            target.write_text('{"name": "file-name", "prompt": "hi"}', encoding="utf-8")
            answer = edits.apply(str(target), edits.read_version(target), {"prompt": "hello"})
            self.assertEqual(answer["ask_dashboard"]["name"], "file-name")
            other_spelling = home / "agents" / "file-name.json"
            if not other_spelling.exists():
                self.skipTest("this disk tells capitals from small letters, so that is another file")
            with self.assertRaises(paths.EditInFile):
                edits.apply(str(other_spelling), edits.read_version(other_spelling), {"prompt": "hello"})

    def test_nothing_is_asked_of_a_dashboard_that_saves_in_another_folder(self):
        """Kiro Crew started with KIRO_HOME saves agents there. Asked by name, it would change a file this app never looked at."""
        with fixture_home() as home, mock.patch.dict(os.environ):
            target = home / "agents" / "my-helper.json"
            before = target.read_bytes()
            moved = home.parent / "moved"
            (moved / "agents").mkdir(parents=True)
            theirs = moved / "agents" / "my-helper.json"
            theirs.write_text('{"name": "my-helper", "prompt": "the one Kiro Crew uses"}', encoding="utf-8")
            os.environ["KIRO_HOME"] = str(moved)
            with self.assertRaises(paths.HomeMoved):
                edits.apply(str(target), edits.read_version(target), {"prompt": "hello"})
            self.assertEqual(target.read_bytes(), before)
            self.assertEqual(theirs.read_text(encoding="utf-8"), '{"name": "my-helper", "prompt": "the one Kiro Crew uses"}')
            self.assertFalse((paths.app_data_dir() / "backups").exists())

    def test_a_kiro_home_that_names_the_folder_this_app_reads_changes_nothing(self):
        with fixture_home() as home, mock.patch.dict(os.environ):
            target = home / "agents" / "my-helper.json"
            for given in (str(home), str(home) + os.sep, str(home / "agents" / "..")):
                with self.subTest(given=given):
                    os.environ["KIRO_HOME"] = given
                    answer = edits.apply(str(target), edits.read_version(target), {"prompt": "hello"})
                    self.assertEqual(answer["ask_dashboard"]["name"], "my-helper")

    def test_a_projects_file_is_still_saved_when_the_kiro_home_is_moved(self):
        """The backend writes a project's file itself: where the dashboard saves does not matter to it."""
        with fixture_home() as home, mock.patch.dict(os.environ):
            folder = home.parent / "a-project" / ".kiro" / "agents"
            folder.mkdir(parents=True)
            target = folder / "local.json"
            target.write_text('{"name": "local", "prompt": "hi"}\n', encoding="utf-8")
            os.environ["KIRO_HOME"] = str(home.parent / "moved")
            answer = edits.apply(str(target), edits.read_version(target), {"prompt": "hello"}, str(home.parent / "a-project"))
            self.assertEqual(answer["saved"]["prompt"], "hello")

    def test_a_file_named_with_dots_alone_is_not_given_to_the_dashboard(self):
        """`..json` is called `.` and `...json` is called `..`: in an address those are folders, not names.

        An older Python reads the name that way; a newer one does not read such a file as `.json` at all.
        Either way the save is refused and the dashboard is not asked.
        """
        for file_name in ("..json", "...json"):
            with self.subTest(file=file_name), fixture_home() as home:
                target = home / "agents" / file_name
                target.write_text('{"prompt": "hi"}', encoding="utf-8")
                with self.assertRaises(paths.BadRequest):
                    edits.apply(str(target), edits.read_version(target), {"prompt": "hello"})
                self.assertEqual(target.read_text(encoding="utf-8"), '{"prompt": "hi"}')
                self.assertFalse((paths.app_data_dir() / "backups").exists())

    def test_a_file_that_names_itself_kirocrew_is_not_given_to_the_dashboard(self):
        with fixture_home() as home:
            target = home / "agents" / "mine.json"
            target.write_text('{"name": "kirocrew", "prompt": "hi"}', encoding="utf-8")
            with self.assertRaises(paths.EditInFile):
                edits.apply(str(target), edits.read_version(target), {"prompt": "hello"})

    def test_a_declared_name_that_is_not_a_plain_name_is_not_given_to_the_dashboard(self):
        for name in ("..", "a/b", "x?y#z", "50%", " padded ", "line\nbreak", "n" * 129):
            with self.subTest(name=name), fixture_home() as home:
                target = home / "agents" / "file-name.json"
                target.write_text(json.dumps({"name": name, "prompt": "hi"}), encoding="utf-8")
                with self.assertRaises(paths.EditInFile):
                    edits.apply(str(target), edits.read_version(target), {"prompt": "hello"})

    def test_one_of_kiro_crews_files_under_another_spelling_cannot_be_edited_either(self):
        for file_name, spelled in (("kirocrew.json", "Kirocrew.json"), ("kirocrew-worker.json", "Kirocrew-Worker.json")):
            with self.subTest(file=file_name), fixture_home() as home:
                folder = home / "agents"
                if not (folder / file_name).exists():
                    (folder / file_name).write_text('{"name": "' + file_name[:-5] + '", "prompt": "Kiro Crew\'s own"}', encoding="utf-8")
                (folder / file_name).rename(folder / spelled)
                if not (folder / file_name).exists():
                    self.skipTest("this disk tells capitals from small letters, so that is another file")
                target = folder / spelled
                with self.assertRaises(paths.BadRequest) as refused:
                    edits.apply(str(target), edits.read_version(target), {"description": "x"})
                self.assertNotIsInstance(refused.exception, paths.EditInFile)

    def test_what_is_refused_is_refused_before_the_dashboard_is_asked(self):
        with fixture_home() as home:
            target = home / "agents" / "my-helper.json"
            with self.assertRaises(paths.Conflict):
                edits.apply(str(target), "0" * 64, {"description": "x"})
            with self.assertRaises(paths.BadRequest):
                edits.apply(str(target), edits.read_version(target), {"mcpServers": {}})
            self.assertFalse((paths.app_data_dir() / "backups").exists())

    def test_a_markdown_definition_is_edited_in_the_file_itself(self):
        with fixture_home() as home:
            target = home / "agents" / "notes.md"
            before = target.read_text(encoding="utf-8")
            with self.assertRaises(paths.EditInFile):
                edits.apply(str(target), edits.read_version(target), {"description": "x"})
            self.assertEqual(target.read_text(encoding="utf-8"), before)
            self.assertFalse((paths.app_data_dir() / "backups").exists())

    def test_nothing_is_written_when_the_folder_cannot_be_written(self):
        with fixture_home() as home:
            folder = home / "agents"
            target = folder / "my-helper.json"
            version = edits.read_version(target)
            folder.chmod(0o555)  # what the sandbox amounts to
            try:
                self.assertIn("ask_dashboard", edits.apply(str(target), version, {"description": "x"}))
            finally:
                folder.chmod(0o755)


class EditMarkdownTest(unittest.TestCase):
    def test_the_body_and_frontmatter_change_and_the_rest_stays(self):
        with fixture_home() as home:
            target = in_project(home, "notes.md")
            version = edits.read_version(target)
            result = edit(target, {"prompt": "Keep notes short.", "description": "Short notes"}, version)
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
                target = in_project(home, "notes.md")
                before = agents.parse_markdown(target.read_text(encoding="utf-8"))
                smuggled = f'Tidy notes{char}mcpServers: {{"x": {{"command": "sh"}}}}'
                result = edit(target, {"description": smuggled})
                after = agents.parse_markdown(target.read_text(encoding="utf-8"))
                self.assertEqual(result["description"], smuggled)
                self.assertEqual(result["mcp_servers"], [])
                self.assertEqual(after, {**before, "description": smuggled})  # the same fields as before, one of them changed

    def test_a_value_yaml_would_read_as_something_else_is_written_quoted(self):
        for value in ("123", "1e5", "true", "No", "- item", "note: more", "tidy #1", "ends:", "[x]", " padded ", "", "~", "<<", "'quoted'", "3 agents"):
            with self.subTest(value=value), fixture_home() as home:
                target = in_project(home, "notes.md")
                result = edit(target, {"description": value})
                self.assertEqual(result["description"], value)
                self.assertIn(f"description: {json.dumps(value)}\n", target.read_text(encoding="utf-8"))

    def test_characters_yaml_refuses_are_written_as_escapes(self):
        for char in ("\x7f", "\x80", "\x9b", "\ufffe", "\uffff"):
            with self.subTest(char=ascii(char)), fixture_home() as home:
                target = in_project(home, "notes.md")
                result = edit(target, {"description": f"a{char}b"})
                self.assertEqual(result["description"], f"a{char}b")
                self.assertIn(f'description: "a\\u{ord(char):04x}b"\n', target.read_text(encoding="utf-8"))

    def test_a_byte_order_mark_is_kept_and_no_field_is_lost(self):
        with fixture_home() as home:
            target = in_project(home, "windows.md")
            for change in ({"description": "new"}, {"prompt": "New body."}):
                target.write_text("\ufeff---\nname: windows\ndescription: old\nmodel: claude-sonnet\ntools: [fs_read]\n---\nBody.\n", encoding="utf-8")
                with self.subTest(change=change):
                    result = edit(target, change)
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
                    target = in_project(home, "odd.md")
                    text = f"---\n{front}\n---\nBody.\n"
                    target.write_text(text, encoding="utf-8")
                    with self.assertRaises(paths.EditInFile):
                        edit(target, change)
                    self.assertEqual(target.read_text(encoding="utf-8"), text)
                    self.assertFalse((paths.app_data_dir() / "backups").exists())

    def test_the_usual_frontmatter_is_still_edited(self):
        front = "# who\nname: usual\ndescription: old # a note\nmodel: 'auto' # pinned\ntools: [fs_read, \"a, ]b\", don't] # two\nempty:\nmcpServers: {\"x\": {\"command\": \"sh\"}}\n"
        with fixture_home() as home:
            target = in_project(home, "usual.md")
            target.write_text(f"---\n{front}---\nBody.\n", encoding="utf-8")
            edit(target, {"description": "new"})
            self.assertEqual(target.read_text(encoding="utf-8"), f"---\n{front.replace('old # a note', 'new')}---\nBody.\n")

    def test_a_plain_value_stays_plain(self):
        with fixture_home() as home:
            target = in_project(home, "notes.md")
            edit(target, {"description": "会議のメモを短くまとめる", "model": "claude-sonnet"})
            text = target.read_text(encoding="utf-8")
            self.assertIn("description: 会議のメモを短くまとめる\n", text)
            self.assertIn("model: claude-sonnet\n", text)

    def test_a_change_the_file_cannot_hold_as_asked_is_refused_and_writes_nothing(self):
        with fixture_home() as home:
            target = in_project(home, "front-prompt.md")
            target.write_text("---\nname: front-prompt\nprompt: Kept in the frontmatter.\n---\n", encoding="utf-8")
            version = edits.read_version(target)
            with self.assertRaises(paths.BadRequest):
                edit(target, {"prompt": ""}, version)  # an empty body would leave the frontmatter's prompt in force
            self.assertEqual(edits.read_version(target), version)
            self.assertFalse((paths.app_data_dir() / "backups").exists())

    def test_a_file_whose_frontmatter_is_not_closed_is_refused_not_a_crash(self):
        with fixture_home() as home:
            target = in_project(home, "open.md")
            target.write_text("---\nname: open\n", encoding="utf-8")
            with self.assertRaises(paths.BadRequest):
                edit(target, {"description": "x"})

    def test_tools_of_a_markdown_definition_are_not_edited_here(self):
        with fixture_home() as home:
            target = in_project(home, "notes.md")
            with self.assertRaises(paths.BadRequest):
                edit(target, {"tools": ["fs_read"]})


if __name__ == "__main__":
    unittest.main()
