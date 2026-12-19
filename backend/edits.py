"""Change one agent definition safely.

    locate(path, project)              the file, if it is under a folder this app may write
    detail(path, project)              the whole definition and its `version`
    apply(path, version, changes, ...) change `description`, `model`, `prompt`, `tools`; nothing else

Who writes depends on the folder. A project's file is written here. The
machine's own `~/.kiro/agents` can be read and not written from the sandbox Kiro
Crew runs this backend in; the dashboard saves there. For such a file `apply`
makes every check and the backup, and answers what the page is to ask the
dashboard for (`edit` in ui/src/api.ts). The dashboard saves JSON definitions
only, so a Markdown one in that folder is refused. The dashboard finds an agent
by the name inside its file and by the file's own name; when the name could mean
a second file in the folder, the edit is refused, so that the file checked and
backed up here is the file the dashboard changes. The page reads the file again
after the dashboard saved, and says so when it does not hold what was asked.

`version` is the SHA-256 of the file's bytes as last read. A different one
means the file changed underneath the page: Conflict, and nothing is written.

A JSON spec is loaded, the named keys set, and dumped again with the other
keys and their order kept. A Markdown spec gets `description` and `model` in its
frontmatter and `prompt` as its body; a value that plain YAML would read as
something else, or that holds a line break, is written quoted on one line. A
Markdown spec whose frontmatter is not one field a line (YAML allows more) is
refused: replacing a line there could change another field.
Either way the result is read back first: it must hold exactly what was asked,
and nothing else may differ from the file as it was. Only then is the file
backed up and replaced. Kiro Crew's own definitions (`agents.BUILTIN_FILES`,
`kirocrew.json` and `kirocrew-worker.json` among them) are never written.

A JSON spec is written back as 2-space JSON with a newline at the end. A file
laid out another way (on one line, with tabs) keeps its keys, their order and
its values, and still changes on every line in a git diff.
"""
from __future__ import annotations

import hashlib
import json
import re
from pathlib import Path

import agents
import paths
import store

EDITABLE = ("description", "model", "prompt", "tools")
LIMITS = {"description": 2000, "model": 200, "prompt": 200_000}
MAX_TOOLS = 200
MAX_TOOL_NAME = 200
MAX_AGENT_NAME = 128
# Every character `str.splitlines` ends a line at. Inside a frontmatter value one of them would
# start a new `key: value` line, so such a value is never written plain.
LINE_BREAKS = "\n\r\x0b\x0c\x1c\x1d\x1e\x85\u2028\u2029"
YAML_LEADERS = "[]{},\"'#&*!|><%@`-?:=~+."
# Characters a YAML reader refuses to see in a file at all; JSON would leave them as they are.
YAML_REFUSED = re.compile("[\x7f-\x9f\ufffe\uffff]")
YAML_WORDS = ("true", "false", "null", "yes", "no", "on", "off", "y", "n")


def locate(path: str, project: str | None = None) -> tuple[Path, str]:
    """The file and its origin ("machine" or "project"), or BadRequest when it is outside both folders."""
    roots = [(paths.agents_dir(), "machine")]
    linked = None
    if project:
        try:
            roots.append((paths.project_agents_dir(project), "project"))
        except paths.LinkedFolder as error:
            linked = error  # that folder is no root; a file under the machine's folder still opens
    for root, origin in roots:
        try:
            found = paths.inside(root, path)
        except paths.BadRequest:
            continue
        if found.suffix not in agents.SPEC_SUFFIXES:
            raise paths.BadRequest("only .json and .md definitions can be opened")
        if origin == "machine" and agents.is_builtin(found):
            origin = "builtin"
        return found, origin
    raise linked or paths.BadRequest("path is outside the agents folders this app may use")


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
    """`{"saved": <the new detail>}` for a project's file, `{"ask_dashboard": {"name", "changes"}}` for the machine's."""
    found, origin = locate(path, project)
    if origin == "builtin":
        raise paths.BadRequest("this is one of Kiro Crew's own agents, which Kiro Crew writes itself; it cannot be edited here")
    if not found.is_file():
        raise paths.NotFound("no such definition")
    _check_changes(changes)
    if not isinstance(version, str) or read_version(found) != version:
        raise paths.Conflict("the file changed since it was read; read it again before saving")
    if origin == "machine" and found.suffix != ".json":
        raise paths.EditInFile("a Markdown definition in the machine's agents folder is edited in the file itself")
    text = found.read_text(encoding="utf-8")
    try:
        new_text = _edited_json(text, changes) if found.suffix == ".json" else _edited_markdown(text, changes)
    except agents.DefinitionError as error:
        raise paths.EditInFile(f"the file is not a definition this app can read: {error}") from None
    # Read it back the way Kiro Crew will, before anything is written.
    _check_result(found, text, new_text, changes)
    if origin == "machine":
        paths.check_dashboard_saves_here()
        name = _dashboard_name(found)
        store.backup(found)
        return {"ask_dashboard": {"name": name, "changes": changes}}
    store.backup(found)
    store.write_atomic(found, new_text)
    return {"saved": detail(str(found), project)}


def _dashboard_name(found: Path) -> str:
    """The name the dashboard is asked to change, or EditInFile when it could mean another file than this one.

    The dashboard finds the file by that name (`agents.answers_alone` says how).
    """
    name = agents.read_definition(found, "machine").name
    plain = name == name.strip() and name not in (".", "..") and len(name) <= MAX_AGENT_NAME and name.isprintable() and not set(name) & set("/\\?#%")
    # `..json` is called `.`: in an address that is a folder, not a name.
    if name in (".", "..") or (name != found.stem and not plain):
        raise paths.EditInFile("the name of this agent cannot be used to ask the dashboard; edit the file itself")
    doubt = agents.answers_alone(found, name)
    if doubt:
        raise paths.EditInFile(f"{doubt.message}; edit the file itself")
    return name


def _check_changes(changes) -> None:
    if not isinstance(changes, dict) or not changes:
        raise paths.BadRequest("changes is an object with at least one field")
    unknown = sorted(set(changes) - set(EDITABLE))
    if unknown:
        raise paths.BadRequest(f"these fields cannot be edited here: {', '.join(unknown)}")
    for key in ("description", "model", "prompt"):
        if key in changes:
            value = changes[key]
            if not isinstance(value, str) or len(value) > LIMITS[key] or "\x00" in value or not _storable(value):
                raise paths.BadRequest(f"{key} is text of at most {LIMITS[key]} characters")
    if "model" in changes:
        if not changes["model"].strip():
            raise paths.BadRequest("model cannot be empty; use 'auto' for no pin")
        if not changes["model"].isprintable():
            raise paths.BadRequest("model is one line of plain text")
    if "tools" in changes:
        tools = changes["tools"]
        if not isinstance(tools, list) or len(tools) > MAX_TOOLS:
            raise paths.BadRequest(f"tools is a list of at most {MAX_TOOLS} names")
        for tool in tools:
            if not isinstance(tool, str) or not tool.strip() or len(tool) > MAX_TOOL_NAME or not tool.isprintable() or " " in tool or not _storable(tool):
                raise paths.BadRequest("a tool is one name without spaces")


def _edited_json(text: str, changes: dict) -> str:
    data = agents.json_object(text)
    for key, value in changes.items():
        data[key] = value
    try:
        return json.dumps(data, indent=2, ensure_ascii=False, allow_nan=False) + "\n"
    except ValueError:  # NaN, or a number like 1e999, which would be written back as `Infinity`
        raise paths.EditInFile("the file holds a number JSON cannot write back; edit the file itself") from None


def _edited_markdown(text: str, changes: dict) -> str:
    front, body = agents.split_markdown(text)
    if "tools" in changes:
        raise paths.BadRequest("tools of a Markdown definition are edited in the file itself")
    if not agents.one_field_a_line(front):
        raise paths.EditInFile("the part between the '---' lines is not one field a line; edit the file itself")
    mark = agents.BOM if text.startswith(agents.BOM) else ""
    body = body.removeprefix(agents.BOM)
    lines = front.split("\n") if front else []
    for key in ("description", "model"):
        if key not in changes:
            continue
        value = _quoted(changes[key]) if _needs_quotes(key, changes[key]) else changes[key]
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
    return f"{mark}---\n{front_text}\n---{body if body.startswith(chr(10)) else chr(10) + body}"


def _needs_quotes(key: str, value: str) -> bool:
    """Whether a frontmatter value is written quoted: when YAML, or this app's own reader, would not read the plain text back as itself."""
    if value == "" or value != value.strip() or not value.isprintable():  # a line break and every other control character is not printable
        return True
    if value[0] in YAML_LEADERS or value[0].isdigit() or ": " in value or " #" in value or value.endswith(":") or value.lower() in YAML_WORDS:
        return True
    return agents.parse_markdown(f"---\n{key}: {value}\n---\n").get(key) != value


def _quoted(value: str) -> str:
    """The value as one double-quoted scalar on one line, which JSON and YAML both read back as the same text."""
    quoted = json.dumps(value, ensure_ascii=False)
    for char in LINE_BREAKS:  # JSON has escaped the control characters among these; the other three are escaped here
        quoted = quoted.replace(char, f"\\u{ord(char):04x}")
    return YAML_REFUSED.sub(lambda found: f"\\u{ord(found.group()):04x}", quoted)


def _storable(value: str) -> bool:
    """Whether the text can be written as UTF-8. A lone surrogate, which a JSON request can carry, cannot."""
    try:
        value.encode("utf-8")
    except UnicodeEncodeError:
        return False
    return True


def _check_result(found: Path, text: str, new_text: str, changes: dict) -> None:
    """Refuse a result that, read back, is not the file as it was plus exactly what was asked."""
    try:
        size = len(new_text.encode("utf-8"))
    except UnicodeEncodeError:  # half of a surrogate pair, written in the file as a JSON escape
        raise paths.EditInFile("the file holds text that cannot be written back as UTF-8; edit the file itself") from None
    if size > agents.MAX_SPEC_BYTES:
        raise paths.EditInFile("the change makes the file larger than 4 MB, which this app does not read")
    markdown = found.suffix != ".json"
    read = agents.parse_markdown if markdown else agents.json_object
    try:
        before, after = read(text), read(new_text)
    except agents.DefinitionError as error:
        raise paths.EditInFile(f"the change does not produce a readable definition: {error}") from None
    asked = {key: value.strip() if markdown and key == "prompt" else value for key, value in changes.items()}
    if _canonical(after) != _canonical({**before, **asked}):
        raise paths.EditInFile("the change cannot be written to this file as asked; edit the file itself")


def _canonical(fields: dict) -> str:
    """One text per content, whatever the order of the keys (and equal for a NaN, which is not equal to itself)."""
    return json.dumps(fields, sort_keys=True)
