"""The kit: eleven agent definitions this app ships, and how they get into ~/.kiro/agents.

Kiro Crew runs an app's backend in a sandbox where ~/.kiro/agents can be read and
not written. The dashboard is what saves an agent there. So this module says what
to save, and the page asks the dashboard to save it, as the person who pressed
Install (`install` in ui/src/api.ts).

    kit_specs()                 the eleven, by name
    status()                    per agent: missing | unfinished | installed | changed
    is_kit_copy(name, raw)      whether an installed spec is one of ours, unchanged
    apply_origin(definitions)   mark such definitions with origin "kit"
    plan(names)                 what installing those would write, without writing
    prepare(names, overwrite)   what the page asks the dashboard to save; a file that is there is
                                skipped unless named in `overwrite`, and backed up when it is named

Saving a new agent takes the dashboard two steps: it makes a blank one, then it
is told the fields. When the second step fails, the blank one stays: no prompt,
and the dashboard's own three reading tools approved. That is `unfinished`.
Installing it again needs no `overwrite`: there is nothing of the person's in it.

A kit file holds tool names only. The coordinator, `ahk-crew`, names Kiro Crew's
own two servers in `tools` (`@kirocrew-core`, `@kirocrew-cron`); the dashboard
writes their `mcpServers` entries itself when it saves that list, and a file is
compared with the kit without what the dashboard wrote there and Kiro Crew
rebuilds at every session start (`agents.comparable`), so the install reads as
`installed` and not `changed`. A restriction written into such an entry, any
other server, or any field the person changed, counts as it does for every
other kit agent.
"""
from __future__ import annotations

import json
from pathlib import Path

import agents
import paths
import store

MISSING, UNFINISHED, INSTALLED, CHANGED = "missing", "unfinished", "installed", "changed"
# What the dashboard gives an agent it has just made (`_blank_spec` in Kiro Crew), before any field is set.
BLANK_TOOLS = ["fs_read", "grep", "glob"]
KIT_PREFIX = "ahk-"
# The five tool names a role may have; the web tools and Kiro Crew's own two servers, which only the coordinator names.
ALLOWED_TOOLS = {"fs_read", "fs_write", "execute_bash", "grep", "glob", "web_fetch", "web_search", *(f"@{server}" for server in agents.CREW_SERVERS)}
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
    """One text per agent: the spec without the dashboard's own placeholders, whatever the order of the keys."""
    return agents.normalized(agents.comparable(raw))


def status(installed_dir: Path | None = None) -> list[dict]:
    """How each kit agent stands on this machine."""
    target = installed_dir or paths.agents_dir()
    rows = []
    for spec in kit_specs():
        path = target / spec["file"]
        state = MISSING
        if path.is_file():
            state = _state(path, spec)
        rows.append({"name": spec["name"], "description": spec["raw"].get("description", ""), "state": state, "path": str(path), "tools": spec["raw"].get("tools", [])})
    return rows


def is_kit_copy(name: str, raw: dict) -> bool:
    if not name.startswith(KIT_PREFIX):
        return False
    return any(spec["name"] == name and spec["normalized"] == normalize(raw) for spec in kit_specs())


def apply_origin(definitions: list[agents.Definition]) -> None:
    """A machine definition that is one of ours, unchanged, is shown as from the kit."""
    specs = {spec["name"]: agents.digest_of(spec["raw"]) for spec in kit_specs()}
    for definition in definitions:
        if definition.origin == "machine" and specs.get(definition.name) == definition.digest:
            definition.origin = "kit"


def plan(names: list[str]) -> list[dict]:
    """What installing those would write: path, content, and whether a file is there already. Nothing is written.

    One an earlier install left unfinished does not count as there: installing fills it in, and
    `unfinished` says so.
    """
    chosen = _chosen(names)
    target = paths.agents_dir()
    files = []
    for spec in chosen:
        path = target / spec["file"]
        state = _state(path, spec) if path.is_file() else MISSING
        files.append({"name": spec["name"], "path": str(path), "content": spec["content"], "exists": state in (INSTALLED, CHANGED), "unfinished": state == UNFINISHED})
    return files


def prepare(names: list[str], overwrite: list[str]) -> dict:
    """The named kit agents as the dashboard is asked to save them.

    One that is there already is in `files` only when named in `overwrite`, and is backed up here first.
    One an earlier install left unfinished is in `files` without being named: it holds nothing to keep.
    One that is there and whose name could mean another file to the dashboard is in `refused`, untouched.
    """
    chosen = _chosen(names)
    if not isinstance(overwrite, list) or not all(isinstance(n, str) for n in overwrite) or len(overwrite) > MAX_NAMES:
        raise paths.BadRequest("overwrite is a list of agent names")
    paths.check_dashboard_saves_here()  # a new agent too: the dashboard would make it in its own folder
    target = paths.agents_dir()
    files, skipped, refused = [], [], []
    for spec in chosen:
        path = target / spec["file"]
        exists = path.is_file()
        kept = exists and _state(path, spec) != UNFINISHED
        if kept and spec["name"] not in overwrite:
            skipped.append({"name": spec["name"], "path": str(path), "reason": "exists"})
            continue
        if exists:
            # The dashboard changes a file it finds by name: that has to be this file and no other.
            doubt = agents.answers_alone(path, spec["name"])
            if doubt:
                reason = "ambiguous_template_name" if doubt.kind == "twin" else "edit_in_file"
                refused.append({"name": spec["name"], "path": str(path), "reason": reason, "message": doubt.message, "other": doubt.other})
                continue
        if kept:
            store.backup(path)
        files.append({"name": spec["name"], "path": str(path), "exists": exists, "fields": {key: spec["raw"][key] for key in FIELDS}})
    return {"files": files, "skipped": skipped, "refused": refused}


def _chosen(names: list[str]) -> list[dict]:
    if not isinstance(names, list) or not names or len(names) > MAX_NAMES or not all(isinstance(n, str) for n in names):
        raise paths.BadRequest("names is a non-empty list of kit agent names")
    specs = {spec["name"]: spec for spec in kit_specs()}
    unknown = sorted(set(names) - set(specs))
    if unknown:
        raise paths.BadRequest(f"not in the kit: {', '.join(unknown)}")
    return [specs[name] for name in sorted(set(names))]


def _state(path: Path, spec: dict) -> str:
    """How a file that is there stands against the kit's spec of that name. One that cannot be read is `changed`."""
    try:
        raw = agents.json_object(agents.spec_text(path))
    except agents.DefinitionError:
        return CHANGED
    if normalize(raw) == spec["normalized"]:
        return INSTALLED
    blank = {"name": spec["name"], "description": spec["raw"]["description"], "prompt": "", "tools": BLANK_TOOLS}
    # Kiro Crew allows a new agent the three tools it mounts, or fewer where a policy of the machine withholds some.
    allowed = raw.get("allowedTools")
    withheld = isinstance(allowed, list) and all(isinstance(tool, str) for tool in allowed) and len(set(allowed)) == len(allowed) and set(allowed) <= set(BLANK_TOOLS)
    return UNFINISHED if withheld and {key: value for key, value in raw.items() if key != "allowedTools"} == blank else CHANGED
