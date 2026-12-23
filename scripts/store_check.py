#!/usr/bin/env python3
"""What the Kiro Crew App Store's maintainers run on this app, run before asking them.

    python3 scripts/store_check.py [commit]            from GitHub (default: the head of main there)
    python3 scripts/store_check.py --local [commit]    from this folder's git, before the commit is on GitHub
                                                       (default: the commit checked out here)

It clones the store's catalog and this app into a new folder that is deleted at the end, puts the commit in the app's
entry there (for an app the store does not list yet, it adds the entry a first listing asks for), and runs the
catalog's own tests and tools on it. Nothing is pushed, posted or installed.
Exit status 0: every check passed. What needs a person's judgement is printed under "To read".
Needs network, git, and Python 3.12 or later. Not part of scripts/check.sh: it reads other repositories.
"""
import json
import os
import re
import subprocess
import sys
import tempfile
import venv
from pathlib import Path

CATALOG = "https://github.com/kirodotdev/KiroCrewApps.git"
APP = "agent-harness-kit"
# For the entry of a first listing, which the catalog does not have yet: where the app's repository is, and its
# category (one id from the catalog's category-order.json).
HOME = "https://github.com/Sibakeny/agent-harness-kit"
CATEGORY = "developer-tools"
REGISTRY = "catalog/official-registry.json"
ROOT = Path(__file__).resolve().parent.parent
# What an install writes on one machine, and programs already built: neither belongs in the repository.
MACHINE_FILES = {".app_secret", "installed.json", "app-crons.json"}
BUILT = {".so", ".dylib", ".dll", ".exe", ".node", ".wasm", ".pyc", ".whl", ".zip", ".tar", ".gz"}
SUMMARY_LIMIT = 200  # the store shows the description's first sentence, cut here

# Run by the catalog's Python: builds this app's store entry as the catalog's publisher does. With a third argument,
# a clone on this disk stands in for GitHub: the publisher's own readers fetch from the address, where the commit is
# not yet. The size limits, the picture checks and the schema are the publisher's either way.
BAKE = """
import json, sys
from datetime import datetime, timezone
sys.path.insert(0, "tools")
import publish as p
doc = json.load(open(sys.argv[1], encoding="utf-8"))
doc = {"apps": [app for app in doc["apps"] if app["name"] == sys.argv[2]]}
found = p.Findings()
manifest, blob, size, dated = p.fetch_manifest, p.fetch_blob, p.blob_size, p.fetch_commit_date
if len(sys.argv) > 3:
    here = sys.argv[3]
    def manifest(url, commit, subdir=None):
        return json.loads(p.run_git(["show", f"{commit}:app.json"], cwd=here))
    def blob(url, commit, path):
        return p.run_git_bytes(["show", f"{commit}:{path}"], cwd=here)
    def size(url, commit, path):
        return int(p.run_git(["cat-file", "-s", f"{commit}:{path}"], cwd=here))
    def dated(url, commit):
        return datetime.fromtimestamp(int(p.run_git(["show", "-s", "--format=%ct", commit], cwd=here)), timezone.utc)
art = [kind(blob, size) for kind in (p.IconAssets, p.HeroAssets, p.HeroDetailAssets, p.ScreenshotAssets)]
built = p.build_registry(doc, p.resolve_pin, manifest, datetime.now(timezone.utc), found, *art, None,
                         commit_dater=dated)
p.check_schema(built, p.SCHEMA_DIR / "official-registry.schema.json", "published registry", found)
print(json.dumps({"entry": built["apps"][0], "errors": found.errors, "warnings": found.warnings}))
"""

# Run by the catalog's Python, with --local: the store's rule on minKiroCrewVersion, for this app alone. The catalog's
# own run of the rule reads every app's manifest from GitHub, where this commit is not yet.
STABLE = """
import json, sys
sys.path.insert(0, "tools")
import publish as p, validate as v
found = p.Findings()
try:
    releases, why = v.fetch_kiro_crew_releases(), ""
except Exception as exc:
    releases, why = None, f"cannot read the releases of kirodotdev/KiroCrew: {exc}"
stable = v.check_stable_kiro_crew({sys.argv[1]: json.loads(sys.argv[2])}, releases, found, why)
print(json.dumps({"stable": stable, "errors": found.errors}))
"""


def named_files(manifest: dict) -> list[str]:
    """Every file of the repository that app.json names."""
    ui = manifest.get("ui") or {}
    setup = manifest.get("setup") or {}
    files = [manifest.get(key) for key in ("iconPath", "heroImage", "heroImageDark")]
    files += manifest.get("screenshots") or []
    files += manifest.get("screenshotsDark") or []
    files.append((manifest.get("backend") or {}).get("entryPoint"))
    files += manifest.get("agents") or []
    files += [f"{skill}/SKILL.md" for skill in manifest.get("skills") or []]
    files += [setup.get("onInstall"), setup.get("onUninstall")]
    inside_ui = [ui.get("entry")]
    for page in ui.get("pages") or []:
        inside_ui += [page.get("iconUrl"), page.get("entryPoint")]
    return [path for path in files if path] + [f"ui/{path}" for path in inside_ui if path]


def out_of_place(files: list[str]) -> list[str]:
    """The files that an install writes, or that are built programs."""
    return [f for f in files if f.startswith("data/") or Path(f).name in MACHINE_FILES or Path(f).suffix in BUILT]


def asked_for(args: list[str]) -> tuple[bool, str | None] | None:
    """Whether --local was given, and the commit. None: not a way to call this."""
    rest = [a for a in args if a != "--local"]
    if len(rest) > 1 or any(a.startswith("-") for a in rest):
        return None
    return "--local" in args, (rest[0] if rest else None)


def first_entry(commit: str) -> dict:
    """What a first listing asks the catalog to add: its two fields and one category. The rest comes from app.json."""
    return {"name": APP, "source": {"type": "git", "url": HOME, "ref": commit}, "categories": [CATEGORY]}


def with_commit(catalog: str, row: dict | None, commit: str) -> str:
    """The catalog's list with the commit in this app's entry: moved there, or the entry added for a first listing."""
    if row:
        return catalog.replace(row["source"]["ref"], commit)
    doc = json.loads(catalog)
    doc["apps"].append(first_entry(commit))
    return json.dumps(doc, indent=2) + "\n"  # the form the catalog's format.py keeps


def number(version: str) -> tuple[int, ...]:
    return tuple(int(part) for part in version.split("."))


def changed_keys(old: dict, new: dict) -> list[str]:
    return sorted(key for key in old.keys() | new.keys() if old.get(key) != new.get(key))


class Report:
    def __init__(self) -> None:
        self.failed = 0

    def check(self, what: str, ok: bool, detail: str = "") -> None:
        self.failed += not ok
        print(f"{'ok  ' if ok else 'FAIL'}  {what}{': ' + detail if detail else ''}", flush=True)


def run(args: list, cwd: Path) -> subprocess.CompletedProcess:
    return subprocess.run([str(a) for a in args], cwd=cwd, capture_output=True, text=True, encoding="utf-8")


def must(args: list, cwd: Path) -> str:
    """The output of a command that the rest cannot go on without."""
    done = run(args, cwd)
    if done.returncode:
        sys.exit(f"stopped: {' '.join(map(str, args))}\n{done.stdout}{done.stderr}")
    return done.stdout


def outcome(done: subprocess.CompletedProcess) -> str:
    """The last line of a run that passed. Of one that failed, the last few: the reason stands above the closing line."""
    lines = (done.stdout + done.stderr).strip().splitlines()
    return "\n        ".join(lines[-8:]) if done.returncode else "".join(lines[-1:])


def main(argv: list[str]) -> int:
    asked = asked_for(argv[1:])
    if asked is None:
        print(__doc__)
        return 2
    local, commit = asked
    report = Report()
    with tempfile.TemporaryDirectory(prefix="store-check-") as made:
        work = Path(made)
        catalog, app = work / "catalog", work / "app"
        must(["git", "clone", "-q", "--depth", "1", CATALOG, catalog], work)
        registry = catalog / REGISTRY
        before = registry.read_text(encoding="utf-8")
        row = next((a for a in json.loads(before)["apps"] if a["name"] == APP), None)
        # Not listed yet: a first listing, with nothing in the store to compare with.
        url, old = (row["source"]["url"], row["source"]["ref"]) if row else (HOME, None)
        # Read from another repository: an address and a commit, and nothing git could take for something else.
        if not url.startswith("https://") or (old is not None and not re.fullmatch(r"[0-9a-f]{40}", old)):
            sys.exit(f"stopped: the catalog's entry is not an https address and a commit: {url} {old}")

        if local:
            # What is committed in this folder: the commit is not on GitHub yet.
            commit = must(["git", "rev-parse", "--verify", f"{commit or 'HEAD'}^{{commit}}"], ROOT).strip()
            must(["git", "clone", "-q", ROOT, app], work)
        else:
            # From GitHub and not from this folder: the store installs what is there.
            must(["git", "clone", "-q", url, app], work)
        new = must(["git", "rev-parse", "--verify", f"{commit or 'origin/main'}^{{commit}}"], app).strip()
        must(["git", "checkout", "-q", new], app)
        print(f"{APP}: {old[:7] if old else 'not listed yet'} -> {new[:7]}{' (from this folder)' if local else ''}\n")
        on_main = run(["git", "merge-base", "--is-ancestor", new, "origin/main"], app).returncode == 0
        report.check("the commit is on main", on_main)
        now = json.loads((app / "app.json").read_text(encoding="utf-8"))
        was: dict = {}
        if old:
            follows = run(["git", "merge-base", "--is-ancestor", old, new], app).returncode == 0
            report.check("it comes after the commit the store has now", follows and old != new)
            was = json.loads(must(["git", "show", f"{old}:app.json"], app))
            report.check("the version goes up", number(now["version"]) > number(was["version"]), f"{was['version']} -> {now['version']}")
        tracked = must(["git", "ls-files", "-z"], app).split("\0")[:-1]
        named = named_files(now)
        missing = sorted(set(named) - set(tracked))
        report.check("every file app.json names is committed", not missing, ", ".join(missing) or f"{len(named)} files")
        ignored = [f for f in named if run(["git", "check-ignore", "-q", "--no-index", f], app).returncode == 0]
        report.check("none of them is in .gitignore", not ignored, ", ".join(ignored))
        strays = out_of_place(tracked)
        report.check("no built program and no file of one machine", not strays, ", ".join(strays))
        first = now["description"].split(". ")[0]
        report.check(f"the description's first sentence fits {SUMMARY_LIMIT} characters", len(first) < SUMMARY_LIMIT, str(len(first)))

        registry.write_text(with_commit(before, row, new), encoding="utf-8")
        (work / "base.json").write_text(before, encoding="utf-8")
        venv.create(work / "venv", with_pip=True)
        python = work / "venv" / ("Scripts" if os.name == "nt" else "bin") / "python"
        must([python, "-m", "pip", "install", "-q", "-r", "tools/requirements.txt", "pytest"], catalog)
        online = [] if local else ["--stable-kiro-crew"]
        for what, args in (
            ("the catalog's tests", ["-m", "pytest", "tests/", "-q"]),
            (" ".join(["validate.py", *online]), ["tools/validate.py", *online]),
            ("format.py --check", ["tools/format.py", "--check"]),
        ):
            done = run([python, *args], catalog)
            about_us = [line for line in done.stdout.splitlines() if "warning" in line and APP in line]
            report.check(what, done.returncode == 0 and not about_us, "; ".join(about_us) or outcome(done))
        if local:
            floor = now.get("minKiroCrewVersion")
            done = run([python, "-c", STABLE, APP, json.dumps(floor)], catalog)
            if done.returncode:
                report.check("a stable Kiro Crew meets minKiroCrewVersion", False, outcome(done))
            else:
                said = json.loads(done.stdout.splitlines()[-1])
                newest = ".".join(map(str, said["stable"] or []))
                detail = "; ".join(said["errors"]) or f"asks for {floor}, {newest} is out"
                report.check("a stable Kiro Crew meets minKiroCrewVersion", not said["errors"], detail)
        touched = json.loads(must([python, "tools/changed_entries.py", "--base", work / "base.json", "--head", registry], catalog))
        report.check("no other app's entry changes", [t["name"] for t in touched] == [APP])
        done = run([python, "-c", BAKE, registry, APP, *([app] if local else [])], catalog)
        if done.returncode:
            report.check("the store entry builds", False, outcome(done))
        else:
            built = json.loads(done.stdout.splitlines()[-1])
            said = built["errors"] + built["warnings"]
            report.check("the store entry builds with no error and no warning", not said, "; ".join(said))
            entry = built["entry"]
            shots = len(entry.get("screenshotRefs") or [])
            art = f"icon {'iconRef' in entry}, hero {'heroRef' in entry}, {shots} screenshots"
            whole = "iconRef" in entry and "heroRef" in entry and shots == len(now.get("screenshots") or [])
            report.check("the icon, the hero and every screenshot are in it", whole, art)

        print("\nTo read (no program can judge these):")
        tags = must(["git", "tag", "--points-at", new], app).split()
        print(f"- tag on the commit: {', '.join(tags) or 'none'}")
        asks = ("permissions", "backend", "setup", "dependencies", "minKiroCrewVersion")
        if old:
            print(f"- app.json changed in: {', '.join(changed_keys(was, now))}")
            for key in asks:
                print(f"  {key}: {'CHANGED' if was.get(key) != now.get(key) else 'same'}")
            print(f"- the catalog's note, which must still be true: {row.get('note')}")
            print(f"- the changes: {url.removesuffix('.git')}/compare/{old[:7]}...{new[:7]}")
            print(must(["git", "diff", "--stat", f"{old}..{new}"], app))
        else:
            print("- a first listing: the maintainers read the whole app. What app.json asks of Kiro Crew:")
            for key in asks:
                print(f"  {key}: {json.dumps(now[key]) if key in now else 'not set'}")
            print(f"- the entry to ask the catalog for: {json.dumps(first_entry(new))}")
    if local:
        print("Checked from this folder. Run it again without --local once the commit is on GitHub.")
    print(f"{report.failed} check(s) failed" if report.failed else "every check passed")
    return 1 if report.failed else 0


if __name__ == "__main__":
    raise SystemExit(main(sys.argv))
