"""The kit: ten agent definitions this app ships, and how they get into ~/.kiro/agents.

Kiro Crew runs an app's backend in a sandbox where ~/.kiro/agents can be read and
not written. The dashboard is what saves an agent there. So this module says what
to save, and the page asks the dashboard to save it, as the person who pressed
Install (`install` in ui/src/api.ts).

    kit_specs()                 the ten, by name
    status()                    per agent: missing | installed | changed
    is_kit_copy(name, raw)      whether an installed spec is one of ours, unchanged
    apply_origin(definitions)   mark such definitions with origin "kit"
    plan(names)                 what installing those would write, without writing
    prepare(names, overwrite)   what the page asks the dashboard to save; a file that is there is
                                skipped unless named in `overwrite`, and backed up when it is named
"""
from __future__ import annotations

import json
from pathlib import Path

import agents
import paths
import store

MISSING, INSTALLED, CHANGED = "missing", "installed", "changed"
KIT_PREFIX = "ahk-"
ALLOWED_TOOLS = {"fs_read", "fs_write", "execute_bash", "grep", "glob"}
MAX_NAMES = 50
# What the dashboard's agent editor saves, and so all a kit agent has besides its name.
FIELDS = ("description", "model", "prompt", "tools", "allowedTools")


def kit_dir() -> Path:
    return Path(__file__).resolve().parent.parent / "kit" / "agents"


def kit_specs() -> list[dict]:
    """Each: name, file, content (the text as shipped), raw (parsed), normalized (for comparing)."""
    specs = []
    for path in sorted(kit_dir().glob("*.json")):
        content = path.read_text(encoding="utf-8")
        raw = json.loads(content)
        specs.append({"name": raw["name"], "file": path.name, "content": content, "raw": raw, "normalized": normalize(raw)})
    return sorted(specs, key=lambda spec: spec["name"])


def normalize(raw: dict) -> str:
    return json.dumps(raw, sort_keys=True, separators=(",", ":"), ensure_ascii=False)


def status(installed_dir: Path | None = None) -> list[dict]:
    """How each kit agent stands on this machine."""
    target = installed_dir or paths.agents_dir()
    rows = []
    for spec in kit_specs():
        path = target / spec["file"]
        state = MISSING
        if path.is_file():
            state = INSTALLED if _unchanged(path, spec) else CHANGED
        rows.append({"name": spec["name"], "description": spec["raw"].get("description", ""), "state": state, "path": str(path), "tools": spec["raw"].get("tools", [])})
    return rows


def is_kit_copy(name: str, raw: dict) -> bool:
    if not name.startswith(KIT_PREFIX):
        return False
    return any(spec["name"] == name and spec["normalized"] == normalize(raw) for spec in kit_specs())


def apply_origin(definitions: list[agents.Definition]) -> None:
    """A machine definition that is one of ours, unchanged, is shown as from the kit."""
    specs = {spec["name"]: spec["normalized"] for spec in kit_specs()}
    for definition in definitions:
        if definition.origin == "machine" and definition.name in specs and specs[definition.name] == normalize(definition.raw):
            definition.origin = "kit"


def plan(names: list[str]) -> list[dict]:
    """What installing those would write: path, content, and whether a file is there already. Nothing is written."""
    chosen = _chosen(names)
    target = paths.agents_dir()
    return [
        {"name": spec["name"], "path": str(target / spec["file"]), "content": spec["content"], "exists": (target / spec["file"]).is_file()}
        for spec in chosen
    ]


def prepare(names: list[str], overwrite: list[str]) -> dict:
    """The named kit agents as the dashboard is asked to save them.

    One that is there already is in `files` only when named in `overwrite`, and is backed up here first.
    """
    chosen = _chosen(names)
    if not isinstance(overwrite, list) or not all(isinstance(n, str) for n in overwrite) or len(overwrite) > MAX_NAMES:
        raise paths.BadRequest("overwrite is a list of agent names")
    target = paths.agents_dir()
    files, skipped = [], []
    for spec in chosen:
        path = target / spec["file"]
        exists = path.is_file()
        if exists:
            if spec["name"] not in overwrite:
                skipped.append({"name": spec["name"], "path": str(path), "reason": "exists"})
                continue
            store.backup(path)
        files.append({"name": spec["name"], "path": str(path), "exists": exists, "fields": {key: spec["raw"][key] for key in FIELDS}})
    return {"files": files, "skipped": skipped}


def _chosen(names: list[str]) -> list[dict]:
    if not isinstance(names, list) or not names or len(names) > MAX_NAMES or not all(isinstance(n, str) for n in names):
        raise paths.BadRequest("names is a non-empty list of kit agent names")
    specs = {spec["name"]: spec for spec in kit_specs()}
    unknown = sorted(set(names) - set(specs))
    if unknown:
        raise paths.BadRequest(f"not in the kit: {', '.join(unknown)}")
    return [specs[name] for name in sorted(set(names))]


def _unchanged(path: Path, spec: dict) -> bool:
    try:
        return normalize(json.loads(path.read_text(encoding="utf-8"))) == spec["normalized"]
    except (OSError, ValueError, RecursionError, TypeError):
        return False
