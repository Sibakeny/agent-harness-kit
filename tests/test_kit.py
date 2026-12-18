"""What an install would write, and what the dashboard is asked to save (FR1.3, FR1.4)."""
import json
import os
import unittest
from unittest import mock

import backend_path  # noqa: F401
from kiro_home import fixture_home

import agents
import edits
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

    def test_what_the_dashboard_saves_reads_back_as_what_the_page_asked(self):
        """After an install the page reads each file again and compares these three: a file saved as asked must pass."""
        with fixture_home() as home:
            for name in [spec["name"] for spec in kit.kit_specs()]:
                (file,) = kit.prepare([name], [name])["files"]
                made = {"name": name, "description": "", "prompt": "", "tools": ["fs_read"], "allowedTools": ["fs_read"]}
                (home / "agents" / f"{name}.json").write_text(json.dumps({**made, **file["fields"]}), encoding="utf-8")
                read = edits.detail(file["path"])
                with self.subTest(name=name):
                    self.assertEqual({key: read[key] for key in ("description", "prompt", "tools")}, {key: file["fields"][key] for key in ("description", "prompt", "tools")})

    def test_an_agent_an_install_made_and_could_not_fill_is_unfinished_and_needs_no_overwrite(self):
        """The dashboard makes a blank agent first. When telling it the fields fails, that blank one stays."""
        with fixture_home() as home:
            spec = next(s["raw"] for s in kit.kit_specs() if s["name"] == "ahk-product")
            blank = {"name": "ahk-product", "description": spec["description"], "prompt": "", "tools": ["fs_read", "grep", "glob"], "allowedTools": ["fs_read", "grep", "glob"]}
            left = home / "agents" / "ahk-product.json"
            left.write_text(json.dumps(blank, indent=2), encoding="utf-8")
            self.assertEqual(next(r["state"] for r in kit.status() if r["name"] == "ahk-product"), "unfinished")
            self.assertFalse(kit.plan(["ahk-product"])[0]["exists"])
            answer = kit.prepare(["ahk-product"], [])
            self.assertEqual(answer["skipped"], [])
            (file,) = answer["files"]
            self.assertTrue(file["exists"])  # so the page does not ask the dashboard to make it a second time
            self.assertEqual({"name": file["name"], **file["fields"]}, spec)
            self.assertFalse((paths.app_data_dir() / "backups").exists())  # nothing of the person's is in it

    def test_a_blank_agent_kiro_crew_allowed_fewer_tools_is_still_unfinished(self):
        """A policy of the machine can withhold some of the three tools a new agent is allowed. That is still nothing of the person's."""
        with fixture_home() as home:
            spec = next(s["raw"] for s in kit.kit_specs() if s["name"] == "ahk-product")
            blank = {"name": "ahk-product", "description": spec["description"], "prompt": "", "tools": ["fs_read", "grep", "glob"]}
            for allowed in (["fs_read", "glob"], ["grep"], []):
                with self.subTest(allowed=allowed):
                    (home / "agents" / "ahk-product.json").write_text(json.dumps({**blank, "allowedTools": allowed}), encoding="utf-8")
                    self.assertEqual(next(r["state"] for r in kit.status() if r["name"] == "ahk-product"), "unfinished")
            # More than the three, one twice, something that is no list, or none at all: a person did that.
            for allowed in (["fs_read", "fs_write"], ["grep", "grep"], "fs_read", None, [1]):
                with self.subTest(allowed=allowed):
                    there = blank if allowed is None else {**blank, "allowedTools": allowed}
                    (home / "agents" / "ahk-product.json").write_text(json.dumps(there), encoding="utf-8")
                    self.assertEqual(next(r["state"] for r in kit.status() if r["name"] == "ahk-product"), "changed")

    def test_a_blank_agent_the_person_has_touched_is_changed_not_unfinished(self):
        with fixture_home() as home:
            spec = next(s["raw"] for s in kit.kit_specs() if s["name"] == "ahk-product")
            blank = {"name": "ahk-product", "description": spec["description"], "prompt": "", "tools": ["fs_read", "grep", "glob"], "allowedTools": ["fs_read", "grep", "glob"]}
            for field, value in (("prompt", "mine"), ("description", "mine"), ("tools", ["fs_read"]), ("mcpServers", {})):
                with self.subTest(touched=field):
                    (home / "agents" / "ahk-product.json").write_text(json.dumps({**blank, field: value}), encoding="utf-8")
                    self.assertEqual(next(r["state"] for r in kit.status() if r["name"] == "ahk-product"), "changed")
                    self.assertEqual([s["name"] for s in kit.prepare(["ahk-product"], [])["skipped"]], ["ahk-product"])

    def test_an_installed_file_too_large_to_be_a_spec_is_changed_and_is_not_read(self):
        with fixture_home() as home:
            (home / "agents" / "ahk-product.json").write_text('{"name": "ahk-product", "prompt": "' + "x" * (agents.MAX_SPEC_BYTES + 1) + '"}', encoding="utf-8")
            self.assertEqual(next(r["state"] for r in kit.status() if r["name"] == "ahk-product"), "changed")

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

    def test_a_kit_name_a_second_file_answers_to_is_refused_untouched(self):
        """The dashboard changes the file it finds by the name. With two files of the name, that is not surely the kit's."""
        spec = next(s["raw"] for s in kit.kit_specs() if s["name"] == "ahk-product")
        blank = {"name": "ahk-product", "description": spec["description"], "prompt": "", "tools": ["fs_read", "grep", "glob"], "allowedTools": ["fs_read", "grep", "glob"]}
        for what, text in (("changed, with the overwrite box ticked", json.dumps({**spec, "prompt": "mine"})), ("unfinished", json.dumps(blank))):
            with self.subTest(there=what), fixture_home() as home:
                (home / "agents" / "ahk-product.json").write_text(text, encoding="utf-8")
                (home / "agents" / "my-product.json").write_text('{"name": "ahk-product", "prompt": "another agent of that name"}', encoding="utf-8")
                answer = kit.prepare(["ahk-product", "ahk-design"], ["ahk-product"])
                self.assertEqual([f["name"] for f in answer["files"]], ["ahk-design"])  # one that is not there yet is still made
                self.assertEqual([(r["name"], r["reason"]) for r in answer["refused"]], [("ahk-product", "ambiguous_template_name")])
                self.assertIn("my-product.json", answer["refused"][0]["message"])
                self.assertEqual(answer["refused"][0]["other"], "my-product.json")  # the page names it: which file to look at
                self.assertFalse((paths.app_data_dir() / "backups").exists())

    def test_a_kit_file_that_does_not_read_is_not_overwritten_through_the_dashboard(self):
        """The dashboard cannot find a file it cannot read: asked by the name, it would change another file of that name, or none."""
        with fixture_home() as home:
            there = home / "agents" / "ahk-product.json"
            for text in ("{ not json", "[1, 2]", '{"name": "ahk-product", "prompt": "' + "x" * (agents.MAX_SPEC_BYTES + 1) + '"}'):
                with self.subTest(text=text[:12]):
                    there.write_text(text, encoding="utf-8")
                    answer = kit.prepare(["ahk-product"], ["ahk-product"])
                    self.assertEqual(answer["files"], [])
                    self.assertEqual([(r["name"], r["reason"]) for r in answer["refused"]], [("ahk-product", "edit_in_file")])
                    self.assertEqual(there.read_text(encoding="utf-8"), text)
                    self.assertFalse((paths.app_data_dir() / "backups").exists())

    def test_a_kit_name_is_not_refused_for_a_file_the_dashboard_sets_aside(self):
        """Beside `<name>.json` the dashboard does not read `<name>.md`, a `._` file, or one of its own skill views."""
        spec = next(s["raw"] for s in kit.kit_specs() if s["name"] == "ahk-product")
        aside = {
            "ahk-product.md": "---\nname: ahk-product\n---\nmine\n",
            "._ahk-product.json": '{"name": "ahk-product"}',
            "kirocrew-skill-view-0a1b.json": '{"name": "ahk-product"}',
        }
        for other, text in aside.items():
            with self.subTest(other=other), fixture_home() as home:
                (home / "agents" / "ahk-product.json").write_text(json.dumps({**spec, "prompt": "mine"}), encoding="utf-8")
                (home / "agents" / other).write_text(text, encoding="utf-8")
                answer = kit.prepare(["ahk-product"], ["ahk-product"])
                self.assertEqual(([f["name"] for f in answer["files"]], answer["refused"]), (["ahk-product"], []))

    def test_a_kit_file_the_dashboard_would_not_read_is_refused_untouched_and_names_no_other_file(self):
        """A file with a second name on the disk is one the dashboard skips: asked by name, it would take another or none."""
        spec = next(s["raw"] for s in kit.kit_specs() if s["name"] == "ahk-product")
        with fixture_home() as home:
            there = home / "agents" / "ahk-product.json"
            there.write_text(json.dumps({**spec, "prompt": "mine"}), encoding="utf-8")
            os.link(there, home / "second-name-of-the-same-file")
            answer = kit.prepare(["ahk-product"], ["ahk-product"])
            self.assertEqual(answer["files"], [])
            self.assertEqual([(r["name"], r["reason"], r["other"]) for r in answer["refused"]], [("ahk-product", "edit_in_file", "")])
            self.assertFalse((paths.app_data_dir() / "backups").exists())

    def test_a_kit_file_spelled_another_way_on_the_disk_is_refused_untouched(self):
        """Asked for `ahk-product`, the dashboard would not find `AHK-Product.json`: it would take a file that declares the name, or none."""
        spec = next(s["raw"] for s in kit.kit_specs() if s["name"] == "ahk-product")
        blank = {"name": "AHK-Product", "description": spec["description"], "prompt": "", "tools": ["fs_read", "grep", "glob"], "allowedTools": ["fs_read", "grep", "glob"]}
        for what, text in (("mine, declaring no name", '{"prompt": "mine"}'), ("mine, declaring its own spelling", '{"name": "AHK-Product", "prompt": "mine"}'), ("blank", json.dumps(blank))):
            with self.subTest(there=what), fixture_home() as home:
                there = home / "agents" / "AHK-Product.json"
                there.write_text(text, encoding="utf-8")
                if not (home / "agents" / "ahk-product.json").exists():
                    self.skipTest("this disk tells capitals from small letters, so the kit's file is not there")
                # One this app does not read and the dashboard could: it starts with a mark this app refuses.
                unread = home / "agents" / "elsewhere.json"
                unread.write_bytes(b'\xef\xbb\xbf{"name": "ahk-product", "prompt": "another agent of that name"}')
                answer = kit.prepare(["ahk-product"], ["ahk-product"])
                self.assertEqual(answer["files"], [])
                self.assertEqual([(r["name"], r["reason"], r["other"]) for r in answer["refused"]], [("ahk-product", "edit_in_file", "")])
                self.assertEqual(there.read_text(encoding="utf-8"), text)
                self.assertFalse((paths.app_data_dir() / "backups").exists())

    def test_nothing_is_prepared_for_a_dashboard_that_saves_in_another_folder(self):
        """With KIRO_HOME the dashboard makes and changes agents under that folder, not the one this app looked at."""
        with fixture_home() as home, mock.patch.dict(os.environ):
            os.environ["KIRO_HOME"] = str(home.parent / "moved")
            before = {p.name: p.read_bytes() for p in (home / "agents").iterdir()}
            for names, overwrite in ((["ahk-product"], []), (["ahk-quality"], ["ahk-quality"])):  # one not there yet, one to overwrite
                with self.subTest(names=names), self.assertRaises(paths.HomeMoved):
                    kit.prepare(names, overwrite)
            self.assertEqual({p.name: p.read_bytes() for p in (home / "agents").iterdir()}, before)
            self.assertFalse((paths.app_data_dir() / "backups").exists())
            self.assertEqual(len(kit.status()), 10)  # reading still answers

    def test_the_plan_says_which_file_is_there_and_which_is_only_begun(self):
        with fixture_home() as home:
            spec = next(s["raw"] for s in kit.kit_specs() if s["name"] == "ahk-product")
            blank = {"name": "ahk-product", "description": spec["description"], "prompt": "", "tools": ["fs_read", "grep", "glob"], "allowedTools": ["fs_read", "grep", "glob"]}
            (home / "agents" / "ahk-product.json").write_text(json.dumps(blank), encoding="utf-8")
            (home / "agents" / "ahk-design.json").unlink(missing_ok=True)
            told = {f["name"]: (f["exists"], f["unfinished"]) for f in kit.plan(["ahk-product", "ahk-quality", "ahk-design"])}
            self.assertEqual(told, {"ahk-product": (False, True), "ahk-quality": (True, False), "ahk-design": (False, False)})

    def test_unknown_names_are_refused(self):
        with fixture_home():
            with self.assertRaises(paths.BadRequest):
                kit.prepare(["ahk-product", "ahk-nobody"], [])
            with self.assertRaises(paths.BadRequest):
                kit.prepare(["ahk-product"], "ahk-product")


if __name__ == "__main__":
    unittest.main()
