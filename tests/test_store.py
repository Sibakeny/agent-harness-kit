"""This app's own files: settings, tags, backups (FR2.3, FR3.3, FR3.4)."""
import contextlib
import errno
import io
import json
import os
import stat
import threading
import time
import unittest
from unittest import mock

import backend_path  # noqa: F401
from kiro_home import at_most, fixture_home

import paths
import store


class SettingsTest(unittest.TestCase):
    def test_the_default_is_thirty_days_and_a_saved_value_comes_back(self):
        with fixture_home():
            self.assertEqual(store.settings(), {"dormant_days": 30})
            self.assertEqual(store.save_settings(60), {"dormant_days": 60})
            self.assertEqual(store.settings(), {"dormant_days": 60})
            self.assertEqual(json.loads((paths.app_data_dir() / "settings.json").read_text(encoding="utf-8")), {"dormant_days": 60})

    def test_out_of_range_and_wrong_types_are_refused(self):
        with fixture_home():
            for bad in (0, 3651, -5, "30", 30.5, True, None):
                with self.subTest(value=bad), self.assertRaises(paths.BadRequest):
                    store.save_settings(bad)
            self.assertEqual(store.settings(), {"dormant_days": 30})

    def test_an_unreadable_settings_file_falls_back_to_the_default(self):
        with fixture_home():
            (paths.app_data_dir() / "settings.json").write_text("{nope", encoding="utf-8")
            self.assertEqual(store.settings(), {"dormant_days": 30})
            (paths.app_data_dir() / "settings.json").write_text('{"dormant_days": 99999}', encoding="utf-8")
            self.assertEqual(store.settings(), {"dormant_days": 30})


class TagsTest(unittest.TestCase):
    def test_tags_are_saved_per_agent_and_an_empty_list_removes_them(self):
        with fixture_home():
            self.assertEqual(store.tags(), {})
            store.set_tags("ahk-developer", ["code", " build "])
            self.assertEqual(store.tags(), {"ahk-developer": ["code", "build"]})
            store.set_tags("my-helper", ["chores"])
            self.assertEqual(store.set_tags("ahk-developer", []), {"my-helper": ["chores"]})

    def test_limits_on_tags(self):
        with fixture_home():
            with self.assertRaises(paths.BadRequest):
                store.set_tags("x", ["a" * 33])
            with self.assertRaises(paths.BadRequest):
                store.set_tags("x", [f"t{i}" for i in range(11)])
            with self.assertRaises(paths.BadRequest):
                store.set_tags("x", [""])
            with self.assertRaises(paths.BadRequest):
                store.set_tags("x", "code")
            with self.assertRaises(paths.BadRequest):
                store.set_tags("", ["code"])
            self.assertEqual(store.tags(), {})


class NoFileInItsPlaceTest(unittest.TestCase):
    def test_a_pipe_reads_as_no_file_at_once_and_the_next_save_takes_its_place(self):
        # Opening a pipe waits for its writer: the list of agents reads both files, and would never answer.
        for name, read, save in (
            ("settings.json", store.settings, lambda: store.save_settings(60)),
            ("tags.json", store.tags, lambda: store.set_tags("my-helper", ["chores"])),
        ):
            for linked in (False, True):
                with self.subTest(name, linked=linked), fixture_home() as home, at_most():
                    without = read()
                    place = paths.app_data_dir() / name
                    pipe = home / "pipe" if linked else place
                    os.mkfifo(pipe)
                    if linked:
                        place.symlink_to(pipe)
                    self.assertEqual(read(), without)
                    saved = save()
                    self.assertNotEqual(saved, without)
                    self.assertEqual(read(), saved)


class BackupTest(unittest.TestCase):
    def test_only_one_generation_of_a_backup_is_kept(self):
        with fixture_home() as home:
            target = home / "agents" / "my-helper.json"
            first = store.backup(target)
            self.assertTrue(first.is_file())
            self.assertEqual(first.read_text(encoding="utf-8"), target.read_text(encoding="utf-8"))
            target.write_text('{"name": "my-helper", "prompt": "second"}', encoding="utf-8")
            second = store.backup(target)
            backups = sorted(p.name for p in (paths.app_data_dir() / "backups").iterdir())
            self.assertEqual(len(backups), 1)
            self.assertEqual(backups[0], second.name)
            self.assertIn("second", second.read_text(encoding="utf-8"))
            self.assertTrue(second.name.startswith("my-helper."))
            self.assertTrue(second.name.endswith(".json"))

    def test_backups_of_different_files_live_side_by_side(self):
        with fixture_home() as home:
            store.backup(home / "agents" / "my-helper.json")
            store.backup(home / "agents" / "notes.md")
            names = sorted(p.name for p in (paths.app_data_dir() / "backups").iterdir())
            self.assertEqual(len(names), 2)
            self.assertTrue(any(n.endswith(".md") for n in names))

    def test_a_backup_of_one_file_leaves_alone_the_backup_of_a_file_named_like_it(self):
        with fixture_home() as home:
            target = home / "agents" / "my-helper.json"
            where = store.backup(target).name.split(".")[1]  # the folder's hash in the backup's name
            lookalike = home / "agents" / f"my-helper.{where}.x.json"
            lookalike.write_text('{"name": "lookalike"}', encoding="utf-8")
            kept = store.backup(lookalike)
            store.backup(target)
            self.assertTrue(kept.is_file())
            self.assertEqual(len(list((paths.app_data_dir() / "backups").iterdir())), 2)

    def test_a_backup_older_than_its_days_is_removed_and_a_newer_one_stays(self):
        with fixture_home() as home:
            old = store.backup(home / "agents" / "my-helper.json")
            new = store.backup(home / "agents" / "notes.md")
            long_ago = time.time() - (store.BACKUP_DAYS + 1) * 86400
            os.utime(old, (long_ago, long_ago))
            self.assertEqual(store.drop_old_backups(), 1)
            self.assertEqual([p.name for p in (paths.app_data_dir() / "backups").iterdir()], [new.name])
            self.assertEqual(store.drop_old_backups(), 0)

    def test_dropping_old_backups_where_none_was_ever_made_does_nothing(self):
        with fixture_home():
            self.assertEqual(store.drop_old_backups(), 0)
            self.assertFalse((paths.app_data_dir() / "backups").exists())

    def test_a_file_with_a_very_long_name_is_backed_up_under_a_shorter_one(self):
        with fixture_home() as home:
            for stem in ("a" * 245, "長" * 80):
                with self.subTest(length=len(stem.encode("utf-8"))):
                    target = home / "agents" / f"{stem}.json"
                    target.write_text('{"name": "long"}', encoding="utf-8")
                    made = store.backup(target)
                    self.assertLessEqual(len(made.name.encode("utf-8")), 200)
                    self.assertEqual(made.read_text(encoding="utf-8"), '{"name": "long"}')
                    self.assertEqual(store.backup(target).name.split("~")[0], made.name.split("~")[0])
            self.assertEqual(len(list((paths.app_data_dir() / "backups").iterdir())), 2)

    def test_dropping_old_backups_leaves_what_this_app_did_not_put_there(self):
        with fixture_home() as home:
            old = store.backup(home / "agents" / "my-helper.json")
            folder = old.parent
            where = old.name.split(".")[1]
            others = ["notes.txt", "keep-this-agent.json", f"a.{where}.x.json", f"a.{where}.20200101T000000000000Z.txt"]
            long_ago = time.time() - (store.BACKUP_DAYS + 1) * 86400
            for name in others:
                (folder / name).write_text("mine", encoding="utf-8")
            for entry in folder.iterdir():
                os.utime(entry, (long_ago, long_ago))
            self.assertEqual(store.drop_old_backups(), 1)
            self.assertEqual(sorted(p.name for p in folder.iterdir()), sorted(others))

    def test_a_backups_folder_that_is_a_link_is_not_used(self):
        with fixture_home() as home:
            elsewhere = home.parent / "elsewhere"
            elsewhere.mkdir()
            theirs = elsewhere / "a.0123abcd.20200101T000000000000Z.json"
            theirs.write_text("{}", encoding="utf-8")
            long_ago = time.time() - (store.BACKUP_DAYS + 1) * 86400
            os.utime(theirs, (long_ago, long_ago))
            paths.app_data_dir().mkdir(parents=True, exist_ok=True)
            (paths.app_data_dir() / "backups").symlink_to(elsewhere, target_is_directory=True)
            self.assertEqual(store.drop_old_backups(), 0)
            with self.assertRaises(OSError):
                store.backup(home / "agents" / "my-helper.json")
            self.assertEqual([p.name for p in elsewhere.iterdir()], [theirs.name])

    def test_a_file_that_cannot_be_read_keeps_the_backup_it_had(self):
        with fixture_home() as home:
            target = home / "agents" / "my-helper.json"
            kept = store.backup(target)
            target.unlink()
            with self.assertRaises(OSError):
                store.backup(target)
            self.assertEqual([p.name for p in kept.parent.iterdir()], [kept.name])

    def test_a_backup_is_the_files_bytes_whatever_they_are(self):
        with fixture_home() as home:
            target = home / "agents" / "ahk-odd.json"
            odd = b'\xef\xbb\xbf{"name": "caf\xe9"}\r\n'  # a mark at the start, a letter that is not UTF-8, a Windows line end
            target.write_bytes(odd)
            self.assertEqual(store.backup(target).read_bytes(), odd)

    def test_a_backup_can_be_read_by_its_owner_alone(self):
        with fixture_home() as home:
            made = store.backup(home / "agents" / "my-helper.json")
            self.assertEqual(stat.S_IMODE(made.stat().st_mode) & 0o077, 0)

    @unittest.skipIf(os.name == "nt", "permission bits are POSIX")
    def test_the_backups_folder_is_its_owners_alone_even_when_it_was_made_open(self):
        with fixture_home() as home:
            folder = paths.app_data_dir() / "backups"
            folder.mkdir(parents=True)
            os.chmod(folder, 0o755)
            store.backup(home / "agents" / "my-helper.json")
            self.assertEqual(stat.S_IMODE(folder.stat().st_mode), 0o700)

    @unittest.skipIf(os.name == "nt", "permission bits are POSIX")
    def test_a_backup_is_still_made_where_the_folder_cannot_be_tightened(self):
        """A folder someone else owns, or a disk without permission bits: the copy itself is the owner's alone either way."""
        with fixture_home() as home:
            said = io.StringIO()
            with mock.patch.object(os, "fchmod", side_effect=PermissionError(errno.EPERM, "Operation not permitted")), contextlib.redirect_stderr(said):
                made = store.backup(home / "agents" / "my-helper.json")
            self.assertEqual(made.read_bytes(), (home / "agents" / "my-helper.json").read_bytes())
            self.assertEqual(stat.S_IMODE(made.stat().st_mode) & 0o077, 0)
            self.assertIn("could not be made its owner's alone", said.getvalue())

    def test_backups_of_one_file_made_at_once_leave_one(self):
        """Each backup removes the older ones of its file: two made at once must not remove each other."""
        with fixture_home() as home:
            target = home / "agents" / "my-helper.json"
            failed = []

            def many():
                try:
                    for _ in range(25):
                        store.backup(target)
                except Exception as error:  # noqa: BLE001 - whatever went wrong fails the test below
                    failed.append(error)

            threads = [threading.Thread(target=many) for _ in range(8)]
            for thread in threads:
                thread.start()
            for thread in threads:
                thread.join()
            self.assertEqual(failed, [])
            kept = list((paths.app_data_dir() / "backups").iterdir())
            self.assertEqual(len(kept), 1)
            self.assertEqual(kept[0].read_bytes(), target.read_bytes())

    @unittest.skipIf(os.name == "nt", "a file name cannot hold a line break there")
    def test_a_backup_of_a_file_with_a_line_break_in_its_name_is_removed_in_its_turn_too(self):
        with fixture_home() as home:
            target = home / "agents" / "two\nlines.json"
            target.write_text('{"name": "two-lines"}', encoding="utf-8")
            made = store.backup(target)
            long_ago = time.time() - (store.BACKUP_DAYS + 1) * 86400
            os.utime(made, (long_ago, long_ago))
            self.assertEqual(store.drop_old_backups(), 1)
            self.assertEqual(list(made.parent.iterdir()), [])


class WriteTest(unittest.TestCase):
    @unittest.skipIf(os.name == "nt", "permission bits are POSIX")
    def test_a_file_that_is_replaced_keeps_its_permissions(self):
        with fixture_home() as home:
            target = home / "agents" / "my-helper.json"
            os.chmod(target, 0o644)
            store.write_atomic(target, '{"name": "my-helper"}\n')
            self.assertEqual(stat.S_IMODE(target.stat().st_mode), 0o644)
            self.assertEqual(target.read_text(encoding="utf-8"), '{"name": "my-helper"}\n')

    def test_a_file_with_a_name_as_long_as_the_disk_allows_is_still_replaced(self):
        with fixture_home() as home:
            target = home / "agents" / ("b" * 250 + ".json")
            target.write_text("{}", encoding="utf-8")
            store.write_atomic(target, '{"name": "long"}\n')
            self.assertEqual(target.read_text(encoding="utf-8"), '{"name": "long"}\n')
            self.assertEqual([p.name for p in target.parent.iterdir() if p.name.endswith(".tmp")], [])

    def test_only_a_write_that_asks_for_it_waits_for_the_disk(self):
        with fixture_home() as home, mock.patch.object(store, "_flush") as flush:
            store.save_settings(12)
            store.set_tags("my-helper", ["one"])
            store.backup(home / "agents" / "my-helper.json")
            store.write_atomic(home / "agents" / "my-helper.json", b"{}")
            flush.assert_not_called()
            for content in ("text \u3042", b"bytes"):
                flush.reset_mock()
                store.write_atomic(home / "agents" / "my-helper.json", content, to_disk=True)
                self.assertEqual(flush.call_count, 2)  # the file, then the folder its name is in

    def test_a_write_to_the_disk_is_the_same_file_and_a_folder_that_cannot_be_flushed_is_no_failure(self):
        with fixture_home() as home:
            target = home / "agents" / "my-helper.json"
            store.write_atomic(target, "one", to_disk=True)  # the real thing, on this disk
            self.assertEqual(target.read_text(encoding="utf-8"), "one")
            real = store._flush

            def not_a_folder(opened):
                if stat.S_ISDIR(os.fstat(opened).st_mode):
                    raise OSError(errno.EINVAL, "Invalid argument")
                real(opened)

            with mock.patch.object(store, "_flush", not_a_folder):
                store.write_atomic(target, "two", to_disk=True)
            self.assertEqual(target.read_text(encoding="utf-8"), "two")

    def test_the_disk_itself_is_asked_where_the_system_tells_the_two_apart(self):
        """macOS: `fsync` alone returns before the disk has it. A disk that does not know the stronger call gets `fsync`."""
        asked = []
        with fixture_home() as home, open(home / "agents" / "my-helper.json", "rb") as opened, mock.patch.object(os, "fsync", lambda _file: asked.append("fsync")):
            for answer, expected in ((None, ["full"]), (OSError(errno.ENOTSUP, "not supported"), ["full", "fsync"])):
                asked.clear()
                fake = mock.Mock(F_FULLFSYNC=51)
                fake.fcntl.side_effect = lambda _file, _what, answer=answer: (asked.append("full"), answer and (_ for _ in ()).throw(answer))
                with mock.patch.object(store, "fcntl", fake):
                    store._flush(opened.fileno())
                self.assertEqual(asked, expected)
            asked.clear()
            with mock.patch.object(store, "fcntl", None):
                store._flush(opened.fileno())
            self.assertEqual(asked, ["fsync"])


if __name__ == "__main__":
    unittest.main()
