"""Change one agent definition safely.

    locate(path, project)              the file, if it is under a folder this app may write
    detail(path, project)              the whole definition and its `version`
    apply(path, version, changes, ...) write `description`, `model`, `prompt`, `tools`; nothing else

`version` is the SHA-256 of the file's bytes as last read. A different one
means the file changed underneath the page: Conflict, and nothing is written.

A JSON spec is loaded, the named keys set, and dumped again with the other
keys and their order kept; the result is parsed once more before it replaces
the file, after a backup. A Markdown spec gets `description` and `model` in its
frontmatter and `prompt` as its body. `kirocrew.json` is never written.
"""
from __future__ import annotations

import hashlib
import json
from pathlib import Path

import agents
import paths
import store

EDITABLE = ("description", "model", "prompt", "tools")
LIMITS = {"description": 2000, "model": 200, "prompt": 200_000}
MAX_TOOLS = 200
MAX_TOOL_NAME = 200


def locate(path: str, project: str | None = None) -> tuple[Path, str]:
    """The file and its origin ("machine" or "project"), or BadRequest when it is outside both folders."""
    roots = [(paths.agents_dir(), "machine")]
    if project:
        roots.append((paths.project_agents_dir(project), "project"))
    for root, origin in roots:
        try:
            found = paths.inside(root, path)
        except paths.BadRequest:
            continue
        if found.suffix not in agents.SPEC_SUFFIXES:
            raise paths.BadRequest("only .json and .md definitions can be opened")
        if origin == "machine" and found.name == agents.BUILTIN_FILE:
            origin = "builtin"
        return found, origin
    raise paths.BadRequest("path is outside the agents folders this app may use")


def read_version(path: Path) -> str:
    return hashlib.sha256(path.read_bytes()).hexdigest()


def detail(path: str, project: str | None = None) -> dict:
    found, origin = locate(path, project)
    if not found.is_file():
        raise paths.NotFound("no such definition")
    try:
        definition = agents.read_definition(found, origin)
    except agents.DefinitionError as error:
        raise paths.BadRequest(f"the file is not a definition this app can read: {error}") from None
    return {**definition.full(), "version": read_version(found)}


def apply(path: str, version: str, changes: dict, project: str | None = None) -> dict:
    found, origin = locate(path, project)
    if origin == "builtin":
        raise paths.BadRequest("kirocrew.json is rewritten by Kiro Crew and cannot be edited here")
    if not found.is_file():
        raise paths.NotFound("no such definition")
    _check_changes(changes)
    if not isinstance(version, str) or read_version(found) != version:
        raise paths.Conflict("the file changed since it was read; read it again before saving")
    text = found.read_text(encoding="utf-8")
    new_text = _edited_json(text, changes) if found.suffix == ".json" else _edited_markdown(text, changes)
    # Read it back the way Kiro Crew will, before anything is written.
    _check_readable(found, new_text)
    store.backup(found)
    store.write_atomic(found, new_text)
    return detail(str(found), project)


def _check_changes(changes) -> None:
    if not isinstance(changes, dict) or not changes:
        raise paths.BadRequest("changes is an object with at least one field")
    unknown = sorted(set(changes) - set(EDITABLE))
    if unknown:
        raise paths.BadRequest(f"these fields cannot be edited here: {', '.join(unknown)}")
    for key in ("description", "model", "prompt"):
        if key in changes:
            value = changes[key]
            if not isinstance(value, str) or len(value) > LIMITS[key] or "\x00" in value:
                raise paths.BadRequest(f"{key} is text of at most {LIMITS[key]} characters")
    if "model" in changes and not changes["model"].strip():
        raise paths.BadRequest("model cannot be empty; use 'auto' for no pin")
    if "tools" in changes:
        tools = changes["tools"]
        if not isinstance(tools, list) or len(tools) > MAX_TOOLS:
            raise paths.BadRequest(f"tools is a list of at most {MAX_TOOLS} names")
        for tool in tools:
            if not isinstance(tool, str) or not tool.strip() or len(tool) > MAX_TOOL_NAME or any(c.isspace() for c in tool):
                raise paths.BadRequest("a tool is one name without spaces")


def _edited_json(text: str, changes: dict) -> str:
    try:
        data = json.loads(text)
    except (ValueError, RecursionError):
        raise paths.BadRequest("the file is not valid JSON; fix it by hand first") from None
    if not isinstance(data, dict):
        raise paths.BadRequest("the file is not a JSON object")
    for key, value in changes.items():
        data[key] = value
    return json.dumps(data, indent=2, ensure_ascii=False) + "\n"


def _edited_markdown(text: str, changes: dict) -> str:
    front, body = agents.split_markdown(text)
    if "tools" in changes:
        raise paths.BadRequest("tools of a Markdown definition are edited in the file itself")
    lines = front.split("\n") if front else []
    for key in ("description", "model"):
        if key not in changes:
            continue
        value = json.dumps(changes[key], ensure_ascii=False) if _needs_quotes(changes[key]) else changes[key]
        replaced = False
        for index, line in enumerate(lines):
            if line.split(":", 1)[0].strip() == key and not line.startswith((" ", "\t")):
                lines[index] = f"{key}: {value}"
                replaced = True
                break
        if not replaced:
            lines.append(f"{key}: {value}")
    if "prompt" in changes:
        body = "\n" + changes["prompt"].strip() + "\n"
    front_text = "\n".join(lines)
    return f"---\n{front_text}\n---{body if body.startswith(chr(10)) else chr(10) + body}"


def _needs_quotes(value: str) -> bool:
    return value == "" or value != value.strip() or value[0] in "[{\"'#&*!|>%@`" or ": " in value or value.lower() in ("true", "false", "null", "yes", "no")


def _check_readable(found: Path, new_text: str) -> None:
    if found.suffix == ".json":
        try:
            parsed = json.loads(new_text)
        except ValueError:
            raise paths.BadRequest("the change does not produce valid JSON") from None
        if not isinstance(parsed, dict):
            raise paths.BadRequest("the change does not produce a JSON object")
    else:
        try:
            agents.parse_markdown(new_text)
        except agents.DefinitionError as error:
            raise paths.BadRequest(f"the change does not produce a readable definition: {error}") from None
