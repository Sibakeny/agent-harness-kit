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
and the reason, and the rest of the list is still returned.
"""
from __future__ import annotations

import json
from dataclasses import asdict, dataclass, field
from pathlib import Path

import paths

BUILTIN_FILE = "kirocrew.json"
SPEC_SUFFIXES = (".json", ".md")
MARKDOWN_FIELDS = ("name", "description", "model", "tools")
MAX_SPEC_BYTES = 4 * 1024 * 1024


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
        data = asdict(self)
        del data["raw"]
        del data["prompt"]
        return data

    def full(self) -> dict:
        data = asdict(self)
        del data["raw"]
        return data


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
        raw = _json_object(text)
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
        raw[key.strip()] = _yaml_value(key.strip(), value.strip())
    if body.strip() or "prompt" not in raw:
        raw["prompt"] = body.strip()
    return raw


def split_markdown(text: str) -> tuple[str, str]:
    """The frontmatter text and the body. A file with no frontmatter is all body."""
    lines = text.split("\n")
    if not lines or lines[0].strip() != "---":
        return "", text
    for index in range(1, len(lines)):
        if lines[index].strip() == "---":
            return "\n".join(lines[1:index]), "\n".join(lines[index + 1 :])
    raise DefinitionError("frontmatter is not closed with '---'")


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
        more, more_problems = scan(paths.project_agents_dir(project), "project")
        definitions += more
        problems += more_problems
    return definitions, problems


def _json_object(text: str) -> dict:
    try:
        raw = json.loads(text)
    except (ValueError, RecursionError) as error:
        raise DefinitionError(f"not valid JSON: {_reason(error)}") from None
    if not isinstance(raw, dict):
        raise DefinitionError("the JSON is not an object")
    return raw


def _reason(error: Exception) -> str:
    return "nested too deep" if isinstance(error, RecursionError) else str(error)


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
        return [part.strip() for part in value.split(",") if part.strip()]
    if len(value) >= 2 and value[0] == value[-1] and value[0] in "'\"":
        return value[1:-1]
    return value


def _looks_numeric(value: str) -> bool:
    try:
        float(value)
        return True
    except ValueError:
        return False
