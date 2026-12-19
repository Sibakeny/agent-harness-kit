"""Read agent definitions: the JSON and Markdown specs Kiro Crew reads.

A JSON spec is one object. A Markdown spec is YAML-like frontmatter between
`---` lines and a body that is the prompt. Both become a `Definition` with the
same fields, so the rest of the app sees one shape.

Origins:
    builtin   one of Kiro Crew's own agents (`BUILTIN_FILES`: `kirocrew.json`,
              `kirocrew-worker.json` and the rest), which Kiro Crew writes itself (read only)
    machine   any other file under ~/.kiro/agents
    project   a file under <project>/.kiro/agents
    kit       a `machine` file whose name starts with `ahk-` and whose content
              matches this app's kit (set by `kit.apply_origin`, not here)

A file that cannot be read as a spec is reported in `problems`, with its name
and the reason, and the rest of the list is still returned. That covers a
file larger than 4 MB and one nested deeper than 64 levels, which no real spec
is. A project's `.kiro/agents` that is a symbolic link is reported there too,
and not followed.

One folder is read up to 16 MB of definitions and 2,000 of them; what is over
is reported in `problems` and not read. A list keeps the fields it shows and a
digest of each spec, never the parsed spec, so the memory a list takes stops
growing at those limits (a folder filled to them with long lists costs a list
some 300 MB while it is made).

The digest, and every comparison of one spec with another, is of the spec as
`comparable` gives it: without what the dashboard itself writes under
`mcpServers` for Kiro Crew's own two servers when a saved `tools` list names
them, as far as Kiro Crew writes it anew at every session start (how the server
starts, its own environment, the registry mark). A restriction written into
such an entry by hand is read as written, so it still counts.
"""
from __future__ import annotations

import hashlib
import itertools
import json
import os
import re
import stat
import unicodedata
from dataclasses import dataclass, field, fields
from pathlib import Path
from typing import NamedTuple

import paths

# Kiro Crew's own agents: the exact file names Kiro Crew writes into ~/.kiro/agents (the two mate specs go to
# ~/.kiro/mates/agents). Copied from OWNED_KIRO_AGENT_FILES in kiro_crew/agent_files.py of Kiro Crew 0.15.0; this
# app does not import kiro_crew. The dashboard refuses to change any of them (template_read_only, "runtime") and
# `kirocrew setup` writes them anew, so here they are read only. It is a list of whole names, not a prefix: a
# person's own `kirocrew-custom.json` is not on it and stays editable. A file of one of these names in a project's
# .kiro/agents is the project's, not Kiro Crew's (`scan` and `edits.locate` ask only for the machine's folder).
BUILTIN_FILES = (
    "kirocrew.json",
    "kirocrew-lite.json",
    "kirocrew-guest.json",
    "kirocrew-conductor.json",
    "kirocrew-pipeline-conductor.json",
    "kirocrew-ledger-conductor.json",
    "kirocrew-security-conductor.json",
    "kirocrew-worker.json",
    "kirocrew-mate-conductor.json",
    "kirocrew-mate-worker.json",
    "kirocrew-dashboard-author.json",
    "kirocrew-knowledge.json",
    "kirocrew-research.json",
    "kirocrew-team-lead.json",
    "kirocrew-heartbeat.json",
    "kirocrew-dashboard-manager.json",
)
SPEC_SUFFIXES = (".json", ".md")
MARKDOWN_FIELDS = ("name", "description", "model", "tools")
MAX_SPEC_BYTES = 4 * 1024 * 1024
# What one folder is read up to. A real folder holds some dozens of specs of a few kilobytes.
MAX_FOLDER_BYTES = 16 * 1024 * 1024
MAX_FOLDER_SPECS = 2000
MAX_FOLDER_ENTRIES = 20_000
OVER_BYTES = "not read: the definitions in this folder add up to more than 16 MB"
OVER_SPECS = f"this folder holds more than {MAX_FOLDER_SPECS} definitions; the rest are not read"
OVER_ENTRIES = f"this folder holds more than {MAX_FOLDER_ENTRIES} files; the rest are not looked at"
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
    digest: str = ""  # `digest_of` the spec as `comparable` gives it: equal for two specs that are the same agent

    def summary(self) -> dict:
        """What a list shows: everything but the prompt and the digest."""
        data = self.full()
        del data["prompt"]
        return data

    def full(self) -> dict:
        """Every field but the digest. The others are texts, a flag and lists of texts."""
        values = ((f.name, getattr(self, f.name)) for f in fields(self) if f.name != "digest")
        return {name: list(value) if isinstance(value, list) else value for name, value in values}


def normalized(raw: dict) -> str:
    """One text per content, whatever the order of the keys."""
    return json.dumps(raw, sort_keys=True, separators=(",", ":"), ensure_ascii=False)


def digest_of(raw: dict) -> str:
    return hashlib.sha256(normalized(comparable(raw)).encode("utf-8", "backslashreplace")).hexdigest()


# Kiro Crew's own two servers (its spawn, memory, learning and scheduling tools). When a saved `tools` list names
# one (`@kirocrew-core`, or one of its tools as `@kirocrew-core/spawn_run`), the dashboard writes an entry for it
# under `mcpServers` itself (Kiro Crew 0.15.0, `control_plane_declarations` in dashboard/handlers/agent_templates.py);
# a spec file never has to carry one. What it writes (agent_materialization/managed_mcp.py, `managed_mcp_spec_entry`):
# `command` and `args`, how the server starts on this machine; `env`, Kiro Crew's own KIROCREW_* variables when the
# install needs them; and `"type": "registry"` on a governed install. Kiro Crew writes those anew at every session
# start (mcp_gateway/rewriter_launch.py:369-372 composes the launch from its install; env.py `sanitize_spec_env`
# drops the KIROCREW_ namespace; acp/session_mcp.py replaces the whole entry), so they say nothing about the agent.
# The other keys of such an entry are read as written and narrow the grant: `timeout`, `disabled` and `disabledTools`
# are carried (rewriter_launch.py `_RESERVED_ENTRY_SPEC_KEYS`), so they, and anything else, are the person's.
CREW_SERVERS = ("kirocrew-core", "kirocrew-cron")
REBUILT_KEYS = ("command", "args")
REGISTRY_MARK = "registry"
CREW_ENV_PREFIX = "KIROCREW_"


def comparable(raw: dict) -> dict:
    """The spec as it is compared with another: without what the dashboard wrote into the placeholders for a `tools` grant.

    Only an entry named exactly one of Kiro Crew's two servers is looked at, and only when `tools` names that server.
    Of such an entry, `command` and `args` are left out whatever they hold, `type` when it is the registry mark, and the
    KIROCREW_* variables of `env`. What is left of the entry is the person's and stays, so a `disabled`, a `timeout`, a
    `disabledTools`, an `autoApprove`, an ordinary variable or an unknown key still counts as a change. The dashboard
    writes every server the `tools` name, so a section that lacks one of them is a person's edit and is kept whole; so
    is every entry under another name. When nothing is left under `mcpServers` the key goes too: a spec that never named
    a server has no such key, and that is what such a file is compared with.
    """
    servers = raw.get("mcpServers")
    tools = raw.get("tools")
    if not isinstance(servers, dict) or not isinstance(tools, list):
        return raw
    granted = {name for name in CREW_SERVERS if any(isinstance(t, str) and (t == f"@{name}" or t.startswith(f"@{name}/")) for t in tools)}
    if not granted or not granted <= set(servers):
        return raw
    kept = {}
    for key, entry in servers.items():
        rest = _persons_part(entry) if key in granted else entry
        if rest:
            kept[key] = rest
    if kept == servers:
        return raw
    out = {key: value for key, value in raw.items() if key != "mcpServers"}
    if kept:
        out["mcpServers"] = kept
    return out


def _persons_part(entry):
    """What a placeholder entry holds beyond what the dashboard wrote and Kiro Crew rebuilds; `{}` when nothing."""
    if not isinstance(entry, dict):
        return entry
    rest = {key: value for key, value in entry.items() if key not in REBUILT_KEYS}
    if rest.get("type") == REGISTRY_MARK:
        del rest["type"]
    env = rest.get("env")
    if isinstance(env, dict):
        env = {key: value for key, value in env.items() if not (isinstance(key, str) and key.startswith(CREW_ENV_PREFIX))}
        if env:
            rest["env"] = env
        else:
            del rest["env"]
    return rest


def is_builtin(path: Path) -> bool:
    """Whether a file in the machine's folder is one of Kiro Crew's own (`BUILTIN_FILES`), by any spelling of its name.

    A disk that does not tell capitals from small letters opens the same file as `Kirocrew.json` or `Kirocrew-Worker.json`.
    """
    if path.name in BUILTIN_FILES:
        return True
    folded = path.name.casefold()
    if folded not in BUILTIN_FILES:
        return False
    try:
        return os.path.samefile(path, path.with_name(folded))
    except OSError:
        return False


# File names the dashboard does not take for an agent: macOS's sidecar of another file, and its own view of a skill.
NOT_AGENT_FILES = ("._", "kirocrew-skill-view-")


class Doubt(NamedTuple):
    """Why a file is not handed to the dashboard by name. `other` is the second file's name, for a twin."""

    kind: str  # "twin" or "unread"
    message: str
    other: str = ""


def answers_alone(path: Path, name: str) -> Doubt | None:
    """Why the dashboard, asked for `name`, could take another file than `path`; None when it can only take this one.

    The dashboard is asked by name. It looks at every `.json` and `.md` entry right in the machine's
    folder, hidden ones and links too, reads those it can, and takes the one that declares the name
    or is called by it; when two do, it refuses. So this file has to be one the dashboard reads and
    finds under that name: then the answer is this file or a refusal, never another file. The
    dashboard compares names letter for letter, so the file has to be on the disk under exactly the
    file name given here (a disk that does not tell capitals apart opens `Agent.json` as
    `agent.json` too), and it has to be called by the name or declare it, letter for letter. An
    entry that answers to the same name
    is still found here first, to say which one. One this app does not open (a link, a file over
    4 MB, what is past 16 MB in all) is told by its file name alone. The dashboard opens more than
    that (a link's target, a file up to 50 MB, a second folder of its own): where it finds a second
    answer this app did not, it refuses, so the difference ends in its refusal and never in another file.
    What the dashboard leaves out is left out here too: `._` files, its own skill views, and a
    `.md` file that has a `.json` file of the same name beside it.

    The answer is a `Doubt`: `twin` for another entry of the same name, with that entry's file name,
    and `unread` for a file the dashboard would not read.
    """
    try:
        status = path.lstat()
    except OSError as error:
        return Doubt("unread", error.strerror or "the file could not be read")
    if not stat.S_ISREG(status.st_mode) or status.st_nlink != 1 or path.suffix != ".json" or path.name.startswith(NOT_AGENT_FILES):
        return Doubt("unread", "the dashboard does not read this file as an agent")
    folder = path.parent
    if not paths.same_folder(folder, paths.agents_dir()):
        return Doubt("unread", "the file is not right in the machine's agents folder")
    try:
        raw = json_object(spec_text(path))
    except DefinitionError as error:
        # A file the dashboard cannot read is not the one it finds: asked by this name, it would take another or none.
        return Doubt("unread", f"the file does not read as an agent: {error}")
    if name != path.stem and raw.get("name") != name:
        return Doubt("unread", "the file is not called by that name and does not declare it")
    try:
        with os.scandir(folder) as listing:
            names = [entry.name for entry in itertools.islice(listing, MAX_FOLDER_ENTRIES + 1)]
    except OSError as error:
        return Doubt("unread", error.strerror or "the folder could not be listed")
    if len(names) > MAX_FOLDER_ENTRIES:
        return Doubt("unread", OVER_ENTRIES)
    listed = set(names)
    if path.name not in listed:
        # Opened under another spelling than the disk's: the dashboard, which compares letter for letter,
        # would not find this file by that name, and could find another.
        return Doubt("unread", "the file is spelled another way on the disk")
    wanted = _folded(name)
    read_bytes = 0
    for other in sorted(names):
        entry = folder / other
        if entry.suffix not in SPEC_SUFFIXES or other == path.name or other.startswith(NOT_AGENT_FILES):
            continue
        if entry.suffix == ".md" and (f"{entry.stem}.json" in listed or entry.with_suffix(".json").exists()):
            continue  # the dashboard reads the `.json` of that name and sets this one aside
        if _folded(entry.stem) == wanted:
            return Doubt("twin", f"{other} answers to the same name", other)
        try:
            status = entry.lstat()
        except OSError:
            continue
        if not stat.S_ISREG(status.st_mode) or status.st_size > MAX_SPEC_BYTES or read_bytes + status.st_size > MAX_FOLDER_BYTES:
            continue  # not opened here: told by its file name alone
        read_bytes += status.st_size
        try:
            declared = read_definition(entry, "machine").name
        except DefinitionError:
            continue
        if _folded(declared) == wanted:
            return Doubt("twin", f"{other} answers to the same name", other)
    return None


def _folded(name: str) -> str:
    """A name as it is compared: capitals and small letters alike, and one letter written in two ways alike."""
    return unicodedata.normalize("NFC", name).casefold()


def spec_text(path: Path) -> str:
    """The file's text when it is at most 4 MB of UTF-8, or DefinitionError with the reason."""
    try:
        if path.stat().st_size > MAX_SPEC_BYTES:
            raise DefinitionError("the file is larger than 4 MB")
        return path.read_text(encoding="utf-8")
    except OSError as error:
        raise DefinitionError(error.strerror or "the file could not be read") from error
    except UnicodeDecodeError:
        raise DefinitionError("the file is not UTF-8 text") from None


def read_definition(path: Path, origin: str) -> Definition:
    """One file as a Definition, or DefinitionError with the reason."""
    text = spec_text(path)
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
        digest=digest_of(raw),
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
        with os.scandir(directory) as listing:  # no more names are held than are looked at
            names = [entry.name for entry in itertools.islice(listing, MAX_FOLDER_ENTRIES + 1)]
    except OSError as error:
        return found, [{"name": str(directory), "reason": error.strerror or "the folder could not be listed"}]
    if len(names) > MAX_FOLDER_ENTRIES:
        problems.append({"name": str(directory), "path": str(directory), "reason": OVER_ENTRIES})
    over = False
    read_bytes = 0
    specs = 0
    for entry in sorted(directory / name for name in names[:MAX_FOLDER_ENTRIES]):
        if entry.suffix not in SPEC_SUFFIXES or entry.name.startswith((".", *NOT_AGENT_FILES)) or not entry.is_file() or entry.is_symlink():
            continue  # hidden, or a skill view Kiro Crew writes while a chat runs: not an agent, and not in its own list
        specs += 1
        if specs > MAX_FOLDER_SPECS:
            over = True
            break
        try:
            size = entry.stat().st_size
        except OSError:
            size = 0  # reading it says why
        if size <= MAX_SPEC_BYTES:  # a larger one is refused unread, and costs nothing
            if read_bytes + size > MAX_FOLDER_BYTES:
                problems.append({"name": entry.name, "path": str(entry), "reason": OVER_BYTES})
                continue
            read_bytes += size
        kind = "builtin" if origin == "machine" and is_builtin(entry) else origin
        try:
            found.append(read_definition(entry, kind))
        except DefinitionError as error:
            problems.append({"name": entry.name, "path": str(entry), "reason": str(error)})
    if over:
        problems.append({"name": str(directory), "path": str(directory), "reason": OVER_SPECS})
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
    """Whether nothing in the value is nested deeper than MAX_DEPTH.

    Walked with one iterator per level, not by calling itself: what it holds grows with the depth,
    which is bounded here, and not with how many items a level has.
    """
    levels = [iter((value,))]
    while levels:
        for item in levels[-1]:
            if isinstance(item, (dict, list)):
                if len(levels) > MAX_DEPTH:  # an item drawn from level n is nested n deep
                    return False
                levels.append(iter(item.values() if isinstance(item, dict) else item))
                break
        else:
            levels.pop()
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
