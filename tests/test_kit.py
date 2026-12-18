"""What an install would write, and what the dashboard is asked to save (FR1.3, FR1.4, FR1.6)."""
import json
import os
import unittest
from unittest import mock

import backend_path  # noqa: F401
from kiro_home import fixture_home

import agents
import edits
import inventory
import kit
import paths

# What the dashboard (Kiro Crew 0.15.0, `control_plane_declarations`) writes under `mcpServers` when a saved tools
# list names one of Kiro Crew's own servers: how to start that server on this machine. The path is the install's.
PLACEHOLDERS = {
    "kirocrew-core": {"command": "/opt/kirocrew/bin/kirocrew", "args": ["mcp-core"]},
    "kirocrew-cron": {"command": "/opt/kirocrew/bin/kirocrew", "args": ["mcp-cron"]},
}


def as_the_dashboard_saves(name: str, fields: dict) -> dict:
    """A new agent as the dashboard makes it, then the fields the page sends, then the servers the dashboard declares."""
    made = {"name": name, "description": "", "prompt": "", "tools": ["fs_read"], "allowedTools": ["fs_read"], **fields}
    declared = {server: dict(entry) for server, entry in PLACEHOLDERS.items() if f"@{server}" in fields["tools"]}
    return {**made, "mcpServers": declared} if declared else made


class PlanTest(unittest.TestCase):
    def test_the_plan_lists_eleven_files_under_the_agents_folder_without_writing(self):
        with fixture_home() as home:
            before = sorted(p.name for p in (home / "agents").iterdir())
            rows = kit.plan([spec["name"] for spec in kit.kit_specs()])
            after = sorted(p.name for p in (home / "agents").iterdir())
        self.assertEqual(len(rows), 11)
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
                    (home / "agents" / f"{name}.json").write_text(json.dumps(as_the_dashboard_saves(name, file["fields"])), encoding="utf-8")
            self.assertEqual({row["state"] for row in kit.status()}, {"installed"})
            self.assertIn("mcpServers", json.loads((home / "agents" / "ahk-crew.json").read_text(encoding="utf-8")))  # the coordinator's file did get them

    def test_what_the_dashboard_saves_reads_back_as_what_the_page_asked(self):
        """After an install the page reads each file again and compares these three: a file saved as asked must pass."""
        with fixture_home() as home:
            for name in [spec["name"] for spec in kit.kit_specs()]:
                (file,) = kit.prepare([name], [name])["files"]
                (home / "agents" / f"{name}.json").write_text(json.dumps(as_the_dashboard_saves(name, file["fields"])), encoding="utf-8")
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
            self.assertEqual(len(kit.status()), 11)  # reading still answers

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


class CoordinatorInstallTest(unittest.TestCase):
    """The coordinator's file after the dashboard saved it (FR1.6).

    Its tools name Kiro Crew's two servers, so the dashboard writes an entry for each under `mcpServers`: how the
    server starts here, Kiro Crew's own environment when the install needs it, the registry mark on a governed
    install. Kiro Crew writes those anew at every session start, so they are left out of the comparison. Anything else
    in such an entry is read as written and narrows what the agent can do, so it counts, as does everything else in
    the file. Each case here is one way such a file can stand on a machine.
    """

    def setUp(self):
        self.spec = next(s["raw"] for s in kit.kit_specs() if s["name"] == "ahk-crew")

    def state_of(self, home, raw):
        (home / "agents" / "ahk-crew.json").write_text(json.dumps(raw), encoding="utf-8")
        return next(r["state"] for r in kit.status() if r["name"] == "ahk-crew")

    def test_the_kit_file_as_it_is_and_with_the_two_placeholders_the_dashboard_adds_are_both_installed(self):
        with fixture_home() as home:
            self.assertEqual(self.state_of(home, self.spec), "installed")
            saved = {**self.spec, "mcpServers": PLACEHOLDERS}
            self.assertEqual(self.state_of(home, saved), "installed")
            self.assertTrue(kit.is_kit_copy("ahk-crew", saved))
            # Installing it again would lose nothing of the person's, and nothing of the person's is in it: skipped.
            self.assertEqual([s["name"] for s in kit.prepare(["ahk-crew"], [])["skipped"]], ["ahk-crew"])
            # The agents list shows it as from the kit, like any other installed kit agent.
            listed = {row["name"]: row for row in inventory.build(None, 30, 0, lambda _pid: False)["agents"]}
            self.assertEqual(listed["ahk-crew"]["origin"], "kit")
            self.assertEqual(listed["ahk-crew"]["mcp_servers"], ["kirocrew-core", "kirocrew-cron"])  # still shown as what the file holds

    def test_what_the_dashboard_writes_differently_on_another_machine_is_still_installed(self):
        """Another install writes another launch; one under a moved data home or a central policy writes its own
        KIROCREW_* variables; a governed one adds the registry mark. Kiro Crew writes each anew at every session start."""
        with fixture_home() as home:
            another_launch = {name: {"command": "/Applications/Somewhere/kirocrew", "args": ["--quiet", entry["args"][0]]} for name, entry in PLACEHOLDERS.items()}
            marked = {name: {**entry, "type": "registry"} for name, entry in PLACEHOLDERS.items()}
            with_env = {name: {**entry, "env": {"KIROCREW_HOME": "/somewhere", "KIROCREW_POLICY_CACHE_ONLY": "1"}} for name, entry in PLACEHOLDERS.items()}
            bare = {name: {} for name in PLACEHOLDERS}  # nothing in it beyond what Kiro Crew rebuilds: nothing of the person's
            for shape in (another_launch, marked, with_env, bare):
                with self.subTest(shape=shape):
                    self.assertEqual(self.state_of(home, {**self.spec, "mcpServers": shape}), "installed")

    def test_a_restriction_written_into_a_placeholder_is_a_change(self):
        """`timeout`, `disabled` and `disabledTools` are read as written by kiro-cli; `autoApprove` and an unknown key are
        nobody's placeholder; an ordinary variable reaches the server; another `type` is not the registry mark."""
        with fixture_home() as home:
            for touched in (
                {"disabled": True},
                {"disabledTools": ["spawn_run"]},
                {"timeout": 5},
                {"autoApprove": ["spawn_run"]},
                {"somethingElse": 1},
                {"type": "stdio"},
                {"env": {"KIROCREW_HOME": "/somewhere", "FOO": "bar"}},
            ):
                with self.subTest(touched=touched):
                    servers = {**PLACEHOLDERS, "kirocrew-core": {**PLACEHOLDERS["kirocrew-core"], **touched}}
                    self.assertEqual(self.state_of(home, {**self.spec, "mcpServers": servers}), "changed")
            self.assertEqual(self.state_of(home, {**self.spec, "mcpServers": {**PLACEHOLDERS, "kirocrew-cron": "broken"}}), "changed")

    def test_a_server_the_person_added_or_removed_beside_the_placeholders_is_a_change(self):
        with fixture_home() as home:
            theirs = {**PLACEHOLDERS, "github": {"command": "npx", "args": ["-y", "@modelcontextprotocol/server-github"]}}
            self.assertEqual(self.state_of(home, {**self.spec, "mcpServers": theirs}), "changed")
            self.assertEqual(self.state_of(home, {**self.spec, "mcpServers": {"github": theirs["github"]}}), "changed")
            # The dashboard writes every server the tools name; one of the two alone, or none, was not written by an install.
            self.assertEqual(self.state_of(home, {**self.spec, "mcpServers": {"kirocrew-core": PLACEHOLDERS["kirocrew-core"]}}), "changed")
            self.assertEqual(self.state_of(home, {**self.spec, "mcpServers": {}}), "changed")

    def test_a_tool_the_person_removed_or_a_text_they_changed_is_a_change_with_the_placeholders_there(self):
        with fixture_home() as home:
            fewer = [tool for tool in self.spec["tools"] if tool != "@kirocrew-cron"]
            self.assertEqual(self.state_of(home, {**self.spec, "tools": fewer, "mcpServers": PLACEHOLDERS}), "changed")
            self.assertEqual(self.state_of(home, {**self.spec, "prompt": "mine", "mcpServers": PLACEHOLDERS}), "changed")
            self.assertEqual(self.state_of(home, {**self.spec, "allowedTools": ["fs_read"], "mcpServers": PLACEHOLDERS}), "changed")

    def test_the_same_entries_on_an_agent_whose_tools_do_not_name_the_servers_are_a_change(self):
        """For the other ten nothing is left out: a server there is the person's, as it was before the coordinator existed."""
        with fixture_home() as home:
            developer = next(s["raw"] for s in kit.kit_specs() if s["name"] == "ahk-developer")
            (home / "agents" / "ahk-developer.json").write_text(json.dumps({**developer, "mcpServers": PLACEHOLDERS}), encoding="utf-8")
            self.assertEqual(next(r["state"] for r in kit.status() if r["name"] == "ahk-developer"), "changed")
            self.assertFalse(kit.is_kit_copy("ahk-developer", {**developer, "mcpServers": PLACEHOLDERS}))

    def test_comparable_leaves_out_exactly_what_the_dashboard_wrote_and_nothing_else(self):
        tools = ["fs_read", "@kirocrew-core/spawn_run", "@kirocrew-cron"]
        raw = {"name": "x", "tools": tools, "mcpServers": {**PLACEHOLDERS, "mine": {"command": "m"}}}
        self.assertEqual(agents.comparable(raw), {"name": "x", "tools": tools, "mcpServers": {"mine": {"command": "m"}}})
        self.assertEqual(agents.comparable({"name": "x", "tools": tools, "mcpServers": PLACEHOLDERS}), {"name": "x", "tools": tools})
        written = {name: {**entry, "type": "registry", "env": {"KIROCREW_HOME": "/h"}} for name, entry in PLACEHOLDERS.items()}
        self.assertEqual(agents.comparable({"name": "x", "tools": tools, "mcpServers": written}), {"name": "x", "tools": tools})
        # A restriction stays, and only it.
        narrowed = {**PLACEHOLDERS, "kirocrew-core": {**PLACEHOLDERS["kirocrew-core"], "disabled": True}}
        self.assertEqual(agents.comparable({"name": "x", "tools": tools, "mcpServers": narrowed}), {"name": "x", "tools": tools, "mcpServers": {"kirocrew-core": {"disabled": True}}})
        # `*` grants no declaration, a tools list that names neither leaves the section as it is, one of the two alone is kept
        # whole, and a malformed section is kept.
        for tools in (["*"], ["fs_read"], ["kirocrew-core"], "fs_read"):
            raw = {"name": "x", "tools": tools, "mcpServers": PLACEHOLDERS}
            self.assertIs(agents.comparable(raw), raw)
        raw = {"name": "x", "tools": ["@kirocrew-core", "@kirocrew-cron"], "mcpServers": {"kirocrew-core": PLACEHOLDERS["kirocrew-core"]}}
        self.assertIs(agents.comparable(raw), raw)
        raw = {"name": "x", "tools": ["@kirocrew-core"], "mcpServers": "broken"}
        self.assertIs(agents.comparable(raw), raw)
        self.assertEqual(agents.digest_of({"name": "x", "tools": ["@kirocrew-core"], "mcpServers": {"kirocrew-core": {}}}), agents.digest_of({"name": "x", "tools": ["@kirocrew-core"]}))
