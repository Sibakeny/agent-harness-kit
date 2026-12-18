"""Read agent definitions: the JSON and Markdown specs Kiro Crew reads.

A JSON spec is one object. A Markdown spec is YAML-like frontmatter between
`---` lines and a body that is the prompt. Both become a `Definition` with the
same fields, so the rest of the app sees one shape.

Origins:
    builtin   `kirocrew.json`, which Kiro Crew rewrites at every start (read only)
    machine   any other file under ~/.kiro/agents
    project   a file under <project>/.kiro/agents
    kit       a `machine` file whose name starts with `ahk-` and whose content
              matches this app's kit (set by `kit.apply_origin`, not here)

A file that cannot be read as a spec is reported in `problems`, with its name
and the reason, and the rest of the list is still returned. That covers a
file larger than 4 MB and one nested deeper than 64 levels, which no real spec
is. A project's `.kiro/agents` that is a symbolic link is reported there too,
and not followed.
"""
from __future__ import annotations

import json
import re
from dataclasses import dataclass, field, fields
from pathlib import Path

import paths

BUILTIN_FILE = "kirocrew.json"
SPEC_SUFFIXES = (".json", ".md")
MARKDOWN_FIELDS = ("name", "description", "model", "tools")
MAX_SPEC_BYTES = 4 * 1024 * 1024
# A real spec nests a handful of levels (mcpServers > a server > env > a value). Everything that
# later walks a spec (copying, writing it back, comparing) is safe below this depth.
MAX_DEPTH = 64
TOO_DEEP = f"nested deeper than {MAX_DEPTH} levels"
BOM = "\ufeff"
_PLAIN_KEY = re.compile(r"[A-Za-z_][A-Za-z0-9_.-]*\Z")
_QUOTED_TEXT = re.compile(r""""(?:[^"\\]|\\.)*"|'(?:[^']|'')*'""")
_REST = re.compile(r"[ \t]*(?:[ \t]#.*)?\Z")  # nothing, or a comment


class DefinitionError(Exception):
    """The file is not a spec this app can read."""


@dataclass
class Definition:
    name: str
    origin: str
    path: str
    format: str  # "json" | "markdown"
    description: str = ""
    model: str = ""
    prompt: str = ""
    tools: list = field(default_factory=list)
    mcp_servers: list = field(default_factory=list)
    skills: list = field(default_factory=list)
    resources: list = field(default_factory=list)
    readonly: bool = False
    raw: dict = field(default_factory=dict)

    def summary(self) -> dict:
        """What a list shows: everything but the prompt and the raw spec."""
        data = self.full()
        del data["prompt"]
        return data

    def full(self) -> dict:
        """Every field but the raw spec. The others are texts, a flag and lists of texts."""
        values = ((f.name, getattr(self, f.name)) for f in fields(self) if f.name != "raw")
        return {name: list(value) if isinstance(value, list) else value for name, value in values}


def read_definition(path: Path, origin: str) -> Definition:
    """One file as a Definition, or DefinitionError with the reason."""
    try:
        if path.stat().st_size > MAX_SPEC_BYTES:
            raise DefinitionError("the file is larger than 4 MB")
        text = path.read_text(encoding="utf-8")
    except OSError as error:
        raise DefinitionError(error.strerror or "the file could not be read") from error
    except UnicodeDecodeError:
        raise DefinitionError("the file is not UTF-8 text") from None
    if path.suffix == ".json":
        raw = json_object(text)
        fmt = "json"
    elif path.suffix == ".md":
        raw = parse_markdown(text)
        fmt = "markdown"
    else:
        raise DefinitionError("not a .json or .md file")
    name = _text(raw.get("name")) or path.stem
    tools = raw.get("tools")
    if tools == "*":
        tools = ["*"]
    resources = raw.get("resources") if isinstance(raw.get("resources"), list) else []
    skills = [_skill_name(r) for r in resources if isinstance(r, str) and r.startswith("skill://")]
    if isinstance(raw.get("skills"), list):
        skills += [s for s in raw["skills"] if isinstance(s, str)]
    servers = raw.get("mcpServers")
    readonly = origin == "builtin"
    return Definition(
        name=name,
        origin=origin,
        path=str(path),
        format=fmt,
        description=_text(raw.get("description")),
        model=_text(raw.get("model")) or "auto",
        prompt=_text(raw.get("prompt")),
        tools=[t for t in tools if isinstance(t, str)] if isinstance(tools, list) else [],
        mcp_servers=sorted(k for k in servers) if isinstance(servers, dict) else [],
        skills=skills,
        resources=[r for r in resources if isinstance(r, str)],
        readonly=readonly,
        raw=raw,
    )


def parse_markdown(text: str) -> dict:
    """Frontmatter as a dict in the JSON shape, plus the body as `prompt`."""
    front, body = split_markdown(text)
    raw: dict = {}
    for line in front.splitlines():
        if not line.strip() or line.lstrip().startswith("#"):
            continue
        key, sep, value = line.partition(":")
        if not sep or not key.strip() or key.startswith((" ", "\t")):
            raise DefinitionError(f"frontmatter line is not 'key: value': {line.strip()[:60]}")
        try:
            raw[key.strip()] = _yaml_value(key.strip(), value.strip())
        except RecursionError:
            raise DefinitionError(TOO_DEEP) from None
    if not _shallow(raw):
        raise DefinitionError(TOO_DEEP)
    if body.strip() or "prompt" not in raw:
        raw["prompt"] = body.strip()
    return raw


def split_markdown(text: str) -> tuple[str, str]:
    """The frontmatter text and the body. A file with no frontmatter is all body.

    A fence is `---` at the start of a line with nothing but blanks after it,
    so the frontmatter ends where Kiro Crew ends it: an indented `---` is text.
    A byte order mark before the first fence is skipped.
    """
    lines = text.removeprefix(BOM).split("\n")
    if not _is_fence(lines[0]):
        return "", text
    for index in range(1, len(lines)):
        if _is_fence(lines[index]):
            return "\n".join(lines[1:index]), "\n".join(lines[index + 1 :])
    raise DefinitionError("frontmatter is not closed with '---'")


def _is_fence(line: str) -> bool:
    return line.rstrip(" \t\r") == "---"


def one_field_a_line(front: str) -> bool:
    """Whether every line of a frontmatter is a comment, blank, or one whole `key: value`.

    Only then does this app's line-by-line reading agree with a YAML reader
    about where each field ends, so that one line can be replaced without
    touching another field. A value that goes on over several lines, a mapping
    on one line, an anchor and the like are fine YAML, but not for this.
    """
    for line in front.split("\n"):
        if line.strip(" ") == "" or line.startswith("#"):  # a line of tabs is not blank to a YAML reader
            continue
        key, colon, value = line.partition(":")
        if not colon or not _PLAIN_KEY.match(key) or value[:1] not in ("", " ", "\t") or len(line.splitlines()) != 1:
            return False
        if not _whole_value(value.strip(" \t")):
            return False
    return True


def _whole_value(value: str) -> bool:
    """Whether a frontmatter value ends on its own line, as YAML reads it."""
    if value == "" or value[0] == "#":
        return True
    if value[0] in "\"'":
        quoted = _QUOTED_TEXT.match(value)
        return bool(quoted and _REST.match(value, quoted.end()))
    if value[0] in "[{":
        return _closed_list(value)
    return value[0] not in "|>&*!%@`"


def _closed_list(value: str) -> bool:
    """Whether a value that opens with `[` or `{` closes every bracket, with at most a comment after it."""
    open_brackets: list[str] = []
    before = ""  # the last character that is not a blank: a quote opens a text only after a bracket, a comma or a colon
    at = 0
    while at < len(value):
        char = value[at]
        if char in "\"'" and before in "[{,:":
            quoted = _QUOTED_TEXT.match(value, at)
            if not quoted:
                return False
            at, before = quoted.end(), char
            continue
        if char == "#" and value[at - 1] in " \t":
            return False
        if char in "[{":
            open_brackets.append("]" if char == "[" else "}")
        elif char in "]}":
            if open_brackets.pop() != char:
                return False
            if not open_brackets:
                return bool(_REST.match(value, at + 1))
        if char not in " \t":
            before = char
        at += 1
    return False


def scan(directory: Path, origin: str) -> tuple[list[Definition], list[dict]]:
    """Every spec in one folder, and the files that could not be read."""
    found: list[Definition] = []
    problems: list[dict] = []
    if not directory.is_dir():
        return found, problems
    try:
        entries = sorted(directory.iterdir())
    except OSError as error:
        return found, [{"name": str(directory), "reason": error.strerror or "the folder could not be listed"}]
    for entry in entries:
        if entry.suffix not in SPEC_SUFFIXES or entry.name.startswith(".") or not entry.is_file() or entry.is_symlink():
            continue
        kind = "builtin" if origin == "machine" and entry.name == BUILTIN_FILE else origin
        try:
            found.append(read_definition(entry, kind))
        except DefinitionError as error:
            problems.append({"name": entry.name, "path": str(entry), "reason": str(error)})
    return found, problems


def load_all(project: str | None = None) -> tuple[list[Definition], list[dict]]:
    """The machine's definitions and, with a project, that project's as well."""
    definitions, problems = scan(paths.agents_dir(), "machine")
    if project:
        try:
            more, more_problems = scan(paths.project_agents_dir(project), "project")
        except paths.LinkedFolder as error:  # not followed; the machine's definitions are still returned
            more, more_problems = [], [{"name": ".kiro/agents", "path": str(Path(project) / ".kiro" / "agents"), "reason": str(error)}]
        definitions += more
        problems += more_problems
    return definitions, problems


def json_object(text: str) -> dict:
    """The text as one JSON object nested no deeper than MAX_DEPTH, or DefinitionError with the reason."""
    try:
        raw = json.loads(text)
    except RecursionError:  # deeper than this Python follows; a newer Python reads it, and the check below refuses it
        raise DefinitionError(TOO_DEEP) from None
    except ValueError as error:
        raise DefinitionError(f"not valid JSON: {error}") from None
    if not isinstance(raw, dict):
        raise DefinitionError("the JSON is not an object")
    if not _shallow(raw):
        raise DefinitionError(TOO_DEEP)
    return raw


def _shallow(value) -> bool:
    """Whether nothing in the value is nested deeper than MAX_DEPTH. Walked with a list, not by calling itself."""
    waiting = [(value, 1)]
    while waiting:
        item, depth = waiting.pop()
        if not isinstance(item, (dict, list)):
            continue
        if depth > MAX_DEPTH:
            return False
        waiting.extend((child, depth + 1) for child in (item.values() if isinstance(item, dict) else item))
    return True


def _text(value) -> str:
    return value if isinstance(value, str) else ""


def _skill_name(uri: str) -> str:
    return uri.removeprefix("skill://")


def _yaml_value(key: str, value: str):
    """A frontmatter value in its JSON shape: JSON where it parses, else a comma list for `tools`, else text."""
    if value == "":
        return ""
    if value[0] in "[{\"" or value in ("true", "false", "null") or _looks_numeric(value):
        try:
            return json.loads(value)
        except ValueError:
            pass
    if key in ("tools", "allowedTools", "resources", "skills"):
        if value[0] == "[" and value[-1] == "]":  # a YAML list of bare words, which is not JSON
            value = value[1:-1]
        parts = (part.strip() for part in value.split(","))
        return [part[1:-1] if len(part) >= 2 and part[0] == part[-1] and part[0] in "'\"" else part for part in parts if part]
    if len(value) >= 2 and value[0] == value[-1] and value[0] in "'\"":
        return value[1:-1]
    return value


def _looks_numeric(value: str) -> bool:
    try:
        float(value)
        return True
    except ValueError:
        return False
