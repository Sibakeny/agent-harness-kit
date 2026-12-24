"""The roots this app may use, and the checks that keep a path inside them (NFR1)."""
import os
import tempfile
import unittest
from pathlib import Path
from unittest import mock

import backend_path  # noqa: F401
from kiro_home import at_most

import paths


class InsideTest(unittest.TestCase):
    def setUp(self):
        self.made = tempfile.TemporaryDirectory(prefix="ahk-paths-")
        self.addCleanup(self.made.cleanup)
        self.root = Path(self.made.name).resolve() / "agents"
        self.root.mkdir()
        (self.root / "one.json").write_text("{}", encoding="utf-8")
        self.outside = Path(self.made.name).resolve() / "elsewhere"
        self.outside.mkdir()
        (self.outside / "secret.json").write_text("{}", encoding="utf-8")

    def test_a_file_under_the_root_passes_by_relative_and_by_absolute_path(self):
        self.assertEqual(paths.inside(self.root, "one.json"), self.root / "one.json")
        self.assertEqual(paths.inside(self.root, str(self.root / "one.json")), self.root / "one.json")

    def test_dot_dot_is_refused(self):
        with self.assertRaises(paths.BadRequest):
            paths.inside(self.root, "../elsewhere/secret.json")
        with self.assertRaises(paths.BadRequest):
            paths.inside(self.root, str(self.root / ".." / "elsewhere" / "secret.json"))

    def test_an_absolute_path_outside_the_root_is_refused(self):
        with self.assertRaises(paths.BadRequest):
            paths.inside(self.root, str(self.outside / "secret.json"))

    def test_a_symbolic_link_under_the_root_is_refused(self):
        link = self.root / "link.json"
        os.symlink(self.outside / "secret.json", link)
        with self.assertRaises(paths.BadRequest):
            paths.inside(self.root, "link.json")
        folder_link = self.root / "sub"
        os.symlink(self.outside, folder_link)
        with self.assertRaises(paths.BadRequest):
            paths.inside(self.root, "sub/secret.json")

    def test_a_link_that_leads_to_itself_is_refused(self):
        """Python 3.12 fails to follow one with a RuntimeError, which is no refusal."""
        (self.root / "loop.json").symlink_to("loop.json")
        (self.root / "there").symlink_to("back")
        (self.root / "back").symlink_to("there")
        for name in ("loop.json", "there/one.json", str(self.root / "loop.json")):
            with self.subTest(name), self.assertRaises(paths.BadRequest):
                paths.inside(self.root, name)

    def test_an_empty_or_overlong_path_is_refused(self):
        with self.assertRaises(paths.BadRequest):
            paths.inside(self.root, "")
        with self.assertRaises(paths.BadRequest):
            paths.inside(self.root, "a" * 2000)


class ProjectTest(unittest.TestCase):
    def test_the_home_folder_and_its_parents_are_refused(self):
        home = Path.home()
        with self.assertRaises(paths.BadRequest):
            paths.project_dir(str(home))
        with self.assertRaises(paths.BadRequest):
            paths.project_dir(str(home.parent))
        with self.assertRaises(paths.BadRequest):
            paths.project_dir("/")

    def test_the_home_folder_by_another_spelling_is_refused_too(self):
        """`/USERS/me`, or the same disk under a second mount point: another text, the same folder."""
        home = Path.home().resolve()
        other_spelling = "/another/spelling/of/home"
        with mock.patch.object(paths, "same_folder", lambda one, other: str(one) == other_spelling and other == home):
            with self.assertRaises(paths.BadRequest):
                paths.project_dir(other_spelling)
        capitals = str(home).upper()
        if capitals != str(home) and Path(capitals).exists():  # this disk does not tell capitals from small letters
            with self.assertRaises(paths.BadRequest):
                paths.project_dir(capitals)

    def test_a_project_whose_agents_folder_is_the_machines_own_is_not_a_project_folder(self):
        with tempfile.TemporaryDirectory(prefix="ahk-paths-") as made:
            base = Path(made).resolve()
            (base / ".kiro" / "agents").mkdir(parents=True)
            with mock.patch.dict(os.environ, {"AHK_KIRO_HOME": str(base / ".kiro")}):
                with self.assertRaises(paths.LinkedFolder):
                    paths.project_agents_dir(str(base))
                other = base / "other"
                (other / ".kiro" / "agents").mkdir(parents=True)
                self.assertEqual(paths.project_agents_dir(str(other)), other / ".kiro" / "agents")

    def test_two_spellings_of_one_folder_are_the_same_folder_and_a_missing_one_is_none(self):
        with tempfile.TemporaryDirectory(prefix="ahk-paths-") as made:
            base = Path(made).resolve()
            (base / "real").mkdir()
            os.symlink(base / "real", base / "alias")
            self.assertTrue(paths.same_folder(base / "real", base / "alias"))
            self.assertFalse(paths.same_folder(base / "real", base))
            self.assertFalse(paths.same_folder(base / "real", base / "missing"))

    def test_a_relative_project_or_one_with_dot_dot_is_refused(self):
        with self.assertRaises(paths.BadRequest):
            paths.project_dir("work/project")
        with self.assertRaises(paths.BadRequest):
            paths.project_dir("/tmp/../etc")
        with self.assertRaises(paths.BadRequest):
            paths.project_dir("")

    def test_a_project_named_with_half_a_character_is_refused(self):
        with self.assertRaises(paths.BadRequest):
            paths.project_dir("/tmp/\ud800")

    def test_a_project_that_is_a_link_to_itself_is_a_folder_that_is_not_there(self):
        with tempfile.TemporaryDirectory(prefix="ahk-paths-") as made:
            loop = Path(made).resolve() / "loop"
            loop.symlink_to("loop")
            for project in (loop, loop / "inner", loop.with_name("missing")):
                with self.subTest(project.name):
                    folder = paths.project_agents_dir(str(project))
                    self.assertEqual((folder, folder.exists()), (project / ".kiro" / "agents", False))

    def test_a_project_folder_passes_and_names_its_agents_folder(self):
        self.assertEqual(paths.project_agents_dir("/tmp/project-a"), Path("/tmp/project-a/.kiro/agents"))

    def test_a_project_whose_kiro_or_agents_folder_is_a_link_is_refused(self):
        with tempfile.TemporaryDirectory(prefix="ahk-paths-") as made:
            base = Path(made).resolve()
            elsewhere = base / "elsewhere"
            (elsewhere / "agents").mkdir(parents=True)
            linked_kiro = base / "linked-kiro"
            linked_kiro.mkdir()
            os.symlink(elsewhere, linked_kiro / ".kiro")
            linked_agents = base / "linked-agents"
            (linked_agents / ".kiro").mkdir(parents=True)
            os.symlink(elsewhere / "agents", linked_agents / ".kiro" / "agents")
            dangling = base / "dangling"
            dangling.mkdir()
            os.symlink(base / "nowhere", dangling / ".kiro")
            for project in (linked_kiro, linked_agents, dangling):
                with self.subTest(project=project.name), self.assertRaises(paths.LinkedFolder):
                    paths.project_agents_dir(str(project))
            plain = base / "plain"
            (plain / ".kiro" / "agents").mkdir(parents=True)
            self.assertEqual(paths.project_agents_dir(str(plain)), plain / ".kiro" / "agents")
        self.assertTrue(issubclass(paths.LinkedFolder, paths.BadRequest))  # a request that names such a file is a bad request


class RootsTest(unittest.TestCase):
    def test_the_kiro_home_follows_the_environment(self):
        before = os.environ.get("AHK_KIRO_HOME")
        os.environ["AHK_KIRO_HOME"] = "/tmp/other-kiro"
        try:
            self.assertEqual(paths.agents_dir(), Path("/tmp/other-kiro/agents"))
            self.assertEqual(paths.sessions_dir(), Path("/tmp/other-kiro/crew/sessions"))
            self.assertEqual(paths.subagents_dir(), Path("/tmp/other-kiro/crew/subagents"))
        finally:
            if before is None:
                os.environ.pop("AHK_KIRO_HOME", None)
            else:
                os.environ["AHK_KIRO_HOME"] = before

    def test_the_data_folder_is_the_apps_own_by_default(self):
        before = os.environ.pop("AHK_DATA_DIR", None)
        try:
            self.assertEqual(paths.app_data_dir(), backend_path.ROOT / "data")
        finally:
            if before is not None:
                os.environ["AHK_DATA_DIR"] = before


class ReadPlainTest(unittest.TestCase):
    def setUp(self):
        made = tempfile.TemporaryDirectory(prefix="ahk-paths-")
        self.addCleanup(made.cleanup)
        self.folder = Path(made.name)
        self.file = self.folder / "file"
        self.file.write_bytes(b"one\r\ntwo")

    def test_a_file_and_a_link_to_one_are_read_whole_or_as_far_as_asked(self):
        link = self.folder / "link"
        link.symlink_to(self.file)
        for path in (self.file, link):
            self.assertEqual((paths.read_plain(path), paths.read_plain(path, 3)), (b"one\r\ntwo", b"one"))
        self.file.write_bytes(b"")
        self.assertEqual(paths.read_plain(link), b"")

    def test_what_is_no_file_is_an_error_at_once(self):
        pipe = self.folder / "pipe"
        os.mkfifo(pipe)
        for name, target in {"a pipe": pipe, "a folder": self.folder, "a device": "/dev/null"}.items():
            link = self.folder / f"link to {name}"
            link.symlink_to(target)
            for path in (Path(target), link):
                with self.subTest(path.name), at_most(), self.assertRaises(OSError) as raised:
                    paths.read_plain(path)
                self.assertNotIsInstance(raised.exception, FileNotFoundError)  # which says that nothing is there

    def test_nothing_there_and_a_link_to_nothing_are_not_found(self):
        gone = self.folder / "gone"
        (self.folder / "link").symlink_to(gone)
        for path in (gone, self.folder / "link"):
            with self.subTest(path.name), self.assertRaises(FileNotFoundError):
                paths.read_plain(path)

    def test_a_pipe_that_takes_the_files_place_just_before_it_is_opened_is_not_waited_for(self):
        opened = os.open

        def swapped(path, flags):
            self.file.unlink()
            os.mkfifo(self.file)
            return opened(path, flags)

        with at_most(), mock.patch.object(os, "open", swapped), self.assertRaisesRegex(OSError, "not a file"):
            paths.read_plain(self.file)


if __name__ == "__main__":
    unittest.main()
