"""Manifest checks: app.json must match the files on disk and what the App Store asks of a listing (FR5.1, FR5.3)."""
import json
import re
import struct
import unittest
from pathlib import Path

import backend_path  # noqa: F401 - the backend's modules
from factory.starts import FOLDER
from factory.store import RECORD

ROOT = Path(__file__).resolve().parent.parent
MANIFEST = json.loads((ROOT / "app.json").read_text(encoding="utf-8"))
NAME = MANIFEST["name"]
L10N_LIMITS = {"displayName": 120, "description": 1000, "pageLabel": 60}
L10N_HIGHLIGHT_LIMIT = 300  # Kiro Crew drops the whole language when one highlight is longer (`apps/manifest_l10n.py`)
FACTORY_ROLES = (
    "product", "design", "delivery", "architect", "devsecops", "developer", "quality", "pipeline-deploy", "product-lead", "architecture-reviewer",
)
# The catalog's own limits (kirodotdev/KiroCrewApps, tools/publish.py): past them a picture is left out of the store.
ICON_MAX_BYTES = 256 * 1024
ART_MAX_BYTES = 1024 * 1024
SCREENSHOT_MAX_COUNT = 8


def _store_art() -> list[str]:
    """The hero pictures and screenshots app.json names."""
    return [MANIFEST["heroImage"], MANIFEST["heroImageDark"], *MANIFEST["screenshots"], *MANIFEST["screenshotsDark"]]


def _stays_inside(rel: str) -> bool:
    path = Path(rel)
    return not path.is_absolute() and ".." not in path.parts


def _png(rel: str) -> tuple[int, int]:
    data = (ROOT / rel).read_bytes()
    if data[:8] != b"\x89PNG\r\n\x1a\n" or data[12:16] != b"IHDR":
        raise AssertionError(f"{rel} is not a PNG")
    width, height, _depth, _colour = struct.unpack(">IIBB", data[16:26])
    return width, height


class ManifestTest(unittest.TestCase):
    def test_required_fields_are_there(self):
        for key in ("name", "version", "displayName", "description", "author", "license", "minKiroCrewVersion", "iconPath", "tags", "permissions", "backend", "ui", "l10n"):
            self.assertIn(key, MANIFEST)
        self.assertEqual(NAME, "agent-harness-kit")
        self.assertRegex(NAME, r"^[a-z0-9]+(-[a-z0-9]+)*$")
        self.assertRegex(MANIFEST["version"], r"^\d+\.\d+\.\d+$")
        self.assertRegex(MANIFEST["minKiroCrewVersion"], r"^\d+\.\d+\.\d+$")
        self.assertEqual(MANIFEST["license"], "MIT")
        self.assertTrue((ROOT / "LICENSE").is_file())

    def test_the_app_may_call_its_own_backend_the_project_pickers_what_saves_an_agent_what_starts_a_role_and_what_allows_a_start(self):
        # The dashboard draws its project picker inside an app only when the app may call all of these;
        # without one of them the person sees "this app cannot show the project picker" instead of folders.
        picker = ["/api/browse-dirs", "/api/recent-projects", "/api/favorite-projects"]
        self.assertIn("ProjectPicker", (ROOT / "ui" / "src" / "App.tsx").read_text(encoding="utf-8"))
        # Kiro Crew's sandbox keeps the backend from writing ~/.kiro/agents; the page asks the dashboard, at these two.
        save = ["/api/agents/templates", "/api/agents/detail"]
        client = (ROOT / "ui" / "src" / "api.ts").read_text(encoding="utf-8")
        for address in save:
            self.assertIn(f"'{address}'", client)
        # The backend starts a role of the factory there. The `=` is Kiro Crew's mark for this address and nothing under it.
        start = ["=/api/spawn"]
        # The page reads what waits for a person's yes, and sends that yes for a start of the factory's own. Without the `=` the
        # first would reach everything under it, the address that refuses included.
        allow = ["=/api/approvals", "/api/approvals/*/approve"]
        # A permission is shown to the person when they trust the app: add another here on purpose only.
        self.assertEqual(MANIFEST["permissions"]["api"], [f"/apps/{NAME}/api", *picker, *save, *start, *allow])
        self.assertEqual(set(MANIFEST["permissions"]), {"api"})

    def test_the_page_starts_no_agent(self):
        # A permission is open to the page's code too, and what the page asks for counts as asked by the person.
        sources = [path for path in (ROOT / "ui" / "src").rglob("*") if path.is_file()]
        self.assertGreater(len(sources), 10)
        for path in sources:
            self.assertNotIn("api/spawn", path.read_text(encoding="utf-8"), path.name)

    def test_one_file_of_the_page_reaches_the_approvals_and_nothing_else_does(self):
        # These permissions reach every question that waits on the machine. What keeps the app to the factory's is in that file.
        def holds(path: Path) -> bool:
            return "api/approvals" in path.read_text(encoding="utf-8")

        page = [path for path in (ROOT / "ui" / "src").rglob("*") if path.is_file()]
        self.assertEqual([path.name for path in page if holds(path)], ["approvals.ts"])
        backend = list((ROOT / "backend").rglob("*.py"))
        self.assertGreater(len(backend), 10)
        self.assertEqual([path.name for path in backend if holds(path)], [])
        client = (ROOT / "ui" / "src" / "factory" / "approvals.ts").read_text(encoding="utf-8")
        self.assertNotIn("reject", client)
        # One place sends the yes: the handler of the button.
        calls = [(path.name, line.strip()) for path in page if path.suffix in (".ts", ".tsx") for line in path.read_text(encoding="utf-8").splitlines() if ".allow(" in line]
        self.assertEqual(calls, [("StartApprovals.tsx", "await approvals.allow(question, names.current.get(instance)!)")])

    def test_the_backend_is_told_who_is_calling(self):
        self.assertIs(MANIFEST["backend"]["signedPrincipal"], True)
        self.assertEqual(MANIFEST["backend"]["healthCheck"], "/health")
        self.assertEqual(MANIFEST["backend"]["port"], "auto")

    def test_the_files_the_manifest_names_exist_inside_the_app(self):
        for rel in (MANIFEST["iconPath"], MANIFEST["backend"]["entryPoint"], *_store_art()):
            with self.subTest(path=rel):
                self.assertTrue(_stays_inside(rel), rel)
                self.assertTrue((ROOT / rel).is_file(), rel)
        bundle = ROOT / "ui" / MANIFEST["ui"]["entry"]
        self.assertTrue(_stays_inside(MANIFEST["ui"]["entry"]))
        self.assertTrue(bundle.is_file(), f"{bundle} is missing: run `npm run build` in ui/")

    def test_the_icon_is_a_square_png(self):
        width, height = _png(MANIFEST["iconPath"])
        self.assertEqual(width, height)
        self.assertEqual(width, 512)  # what the catalog's publishing guide asks for
        self.assertLessEqual((ROOT / MANIFEST["iconPath"]).stat().st_size, ICON_MAX_BYTES)
        self.assertTrue((ROOT / "assets" / "icon.svg").is_file())

    def test_the_hero_is_a_16_by_9_png_in_both_themes(self):
        for key in ("heroImage", "heroImageDark"):
            with self.subTest(key=key):
                rel = MANIFEST[key]
                self.assertEqual(_png(rel), (1600, 900))
                self.assertLessEqual((ROOT / rel).stat().st_size, ART_MAX_BYTES)
                self.assertTrue((ROOT / rel).with_suffix(".svg").is_file(), "the drawing the PNG was made from")

    def test_every_screenshot_has_a_light_and_a_dark_picture(self):
        light, dark = MANIFEST["screenshots"], MANIFEST["screenshotsDark"]
        self.assertTrue(1 <= len(light) <= SCREENSHOT_MAX_COUNT)
        self.assertEqual([p.replace("-light.png", "") for p in light], [p.replace("-dark.png", "") for p in dark])
        for rel in (*light, *dark):
            with self.subTest(path=rel):
                self.assertEqual(_png(rel)[0], 1200)
                self.assertLessEqual((ROOT / rel).stat().st_size, ART_MAX_BYTES)

    def test_ui_pages_live_under_the_app_route(self):
        pages = MANIFEST["ui"]["pages"]
        self.assertEqual(len(pages), 1)
        self.assertEqual(pages[0]["route"], f"/apps/{NAME}")
        self.assertEqual(pages[0]["label"], MANIFEST["displayName"])
        self.assertTrue(pages[0]["icon"])

    def test_the_app_brings_the_ten_roles_of_the_factory_and_no_other_agent_no_skill_no_setup_script(self):
        # Kiro Crew puts these into the agents folder of everybody who enables the app: add another here on purpose only.
        self.assertEqual(MANIFEST["agents"], [f"agents/ahk-factory-{role}.json" for role in FACTORY_ROLES])
        self.assertEqual(sorted(MANIFEST["agents"]), sorted(f"agents/{path.name}" for path in (ROOT / "agents").glob("*.json")))
        for rel in MANIFEST["agents"]:
            with self.subTest(path=rel):
                self.assertTrue(_stays_inside(rel))
                self.assertEqual(json.loads((ROOT / rel).read_text(encoding="utf-8"))["name"], Path(rel).stem)
        for key in ("skills", "setup", "hooks", "crons"):
            self.assertNotIn(key, MANIFEST)

    def test_no_agent_may_write_the_record_nor_where_the_starts_are_asked_for(self):
        # The folders the code uses: another name here would close nothing.
        self.assertEqual(MANIFEST["agentReadOnlyDirs"], [f"factory/{RECORD}", f"factory/{FOLDER}"])
        self.assertEqual((RECORD, FOLDER), ("record", "starts"))
        # Read in 0.16.1. An older Kiro Crew may pass over the line without a word, and the folder would stand open.
        self.assertGreaterEqual(tuple(map(int, MANIFEST["minKiroCrewVersion"].split("."))), (0, 16, 1))

    def test_the_japanese_listing_is_there_and_within_limits(self):
        ja = MANIFEST["l10n"]["ja"]
        for key, limit in L10N_LIMITS.items():
            self.assertIn(key, ja)
            self.assertTrue(ja[key])
            self.assertLessEqual(len(ja[key]), limit)
        self.assertTrue(re.search(r"[\u3040-\u30ff\u4e00-\u9fff]", ja["description"]), "the Japanese description is in Japanese")
        self.assertEqual(len(ja["highlights"]), len(MANIFEST["highlights"]))
        for line in ja["highlights"]:
            self.assertLessEqual(len(line), L10N_HIGHLIGHT_LIMIT, line[:40])

    def test_highlights_are_a_handful_of_plain_sentences(self):
        self.assertGreaterEqual(len(MANIFEST["highlights"]), 5)
        self.assertLessEqual(len(MANIFEST["highlights"]), 6)
        for line in MANIFEST["highlights"] + MANIFEST["l10n"]["ja"]["highlights"]:
            self.assertNotIn("<", line)
            self.assertNotIn("`", line)

    def test_the_descriptions_first_sentence_fits_the_store_card(self):
        self.assertLess(len(MANIFEST["description"].split(". ")[0]), 200)
        self.assertIn("developer-tools", MANIFEST["tags"])

    def test_the_kit_agents_are_valid_specs(self):
        for path in sorted((ROOT / "kit" / "agents").glob("*.json")):
            spec = json.loads(path.read_text(encoding="utf-8"))
            self.assertEqual(spec["name"], path.stem)
        self.assertEqual(len(list((ROOT / "kit" / "agents").glob("*.json"))), 11)

    def test_dev_agents_are_named_specs_without_a_file_writing_tool(self):
        files = sorted((ROOT / "dev-agents").glob("*.json"))
        self.assertEqual(len(files), 3)
        for path in files:
            spec = json.loads(path.read_text(encoding="utf-8"))
            self.assertEqual(spec["name"], path.stem)
            self.assertTrue(spec["name"].startswith(f"{NAME}-"))
            self.assertNotIn("fs_write", spec["tools"])

    def test_links_are_https_and_few(self):
        links = MANIFEST.get("links", [])
        self.assertLessEqual(len(links), 3)
        for link in links:
            self.assertTrue(link["url"].startswith("https://"), link)
            self.assertTrue(link["label"])

    def test_the_request_link_opens_a_form_that_is_in_the_repository(self):
        forms = [re.search(r"[?&]template=([\w.-]+)", link["url"]) for link in MANIFEST.get("links", [])]
        names = [found.group(1) for found in forms if found]
        self.assertEqual(names, ["request.yml"])
        self.assertTrue((ROOT / ".github" / "ISSUE_TEMPLATE" / names[0]).is_file())


if __name__ == "__main__":
    unittest.main()
