"""This app's own files, under `app_data_dir()`.

    settings.json     {"dormant_days": 30}; 1 to 3650 days
    tags.json         {"<agent name>": ["tag", ...]}; a tag is 1 to 32 characters, at most 10 per agent
    backups/          one generation per file this app replaces, named <stem>.<folder hash>.<utc time><suffix>

Every write goes to a temporary file in the same folder and then `os.replace`,
so a reader never sees half a file.
"""
from __future__ import annotations

import hashlib
import json
import os
import tempfile
from datetime import datetime, timezone
from pathlib import Path

import paths

DEFAULT_SETTINGS = {"dormant_days": 30}
MIN_DORMANT_DAYS, MAX_DORMANT_DAYS = 1, 3650
MAX_TAG_LENGTH = 32
MAX_TAGS_PER_AGENT = 10
MAX_AGENT_NAME = 128
MAX_TAGGED_AGENTS = 1000


def settings() -> dict:
    data = _read_json(paths.app_data_dir() / "settings.json")
    days = data.get("dormant_days") if isinstance(data, dict) else None
    if not _days_ok(days):
        days = DEFAULT_SETTINGS["dormant_days"]
    return {"dormant_days": days}


def save_settings(dormant_days) -> dict:
    if not _days_ok(dormant_days):
        raise paths.BadRequest(f"dormant_days is a whole number from {MIN_DORMANT_DAYS} to {MAX_DORMANT_DAYS}")
    write_json(paths.app_data_dir() / "settings.json", {"dormant_days": dormant_days})
    return {"dormant_days": dormant_days}


def tags() -> dict[str, list[str]]:
    data = _read_json(paths.app_data_dir() / "tags.json")
    if not isinstance(data, dict):
        return {}
    return {name: [t for t in value if isinstance(t, str)] for name, value in data.items() if isinstance(name, str) and isinstance(value, list)}


def set_tags(name: str, new_tags) -> dict[str, list[str]]:
    """Replace one agent's tags. An empty list removes the agent from the file."""
    if not isinstance(name, str) or not name.strip() or len(name) > MAX_AGENT_NAME:
        raise paths.BadRequest("name is the agent's name")
    if not isinstance(new_tags, list) or len(new_tags) > MAX_TAGS_PER_AGENT:
        raise paths.BadRequest(f"tags is a list of at most {MAX_TAGS_PER_AGENT}")
    cleaned = []
    for tag in new_tags:
        if not isinstance(tag, str) or not tag.strip() or len(tag) > MAX_TAG_LENGTH or "\n" in tag:
            raise paths.BadRequest(f"a tag is 1 to {MAX_TAG_LENGTH} characters on one line")
        if tag.strip() not in cleaned:
            cleaned.append(tag.strip())
    current = tags()
    if cleaned:
        if name not in current and len(current) >= MAX_TAGGED_AGENTS:
            raise paths.BadRequest("too many tagged agents")
        current[name] = cleaned
    else:
        current.pop(name, None)
    write_json(paths.app_data_dir() / "tags.json", current)
    return current


def backup(path: Path) -> Path:
    """Copy a file into backups/ before it is replaced; older backups of the same file are removed."""
    folder = paths.app_data_dir() / "backups"
    folder.mkdir(parents=True, exist_ok=True)
    where = hashlib.sha256(str(path.parent.resolve()).encode("utf-8")).hexdigest()[:8]
    prefix = f"{path.stem}.{where}."
    for old in folder.iterdir():
        if old.is_file() and old.name.startswith(prefix) and old.suffix == path.suffix:
            old.unlink()
    stamp = datetime.now(timezone.utc).strftime("%Y%m%dT%H%M%S%fZ")
    target = folder / f"{prefix}{stamp}{path.suffix}"
    write_atomic(target, path.read_text(encoding="utf-8"))
    return target


def write_json(path: Path, data) -> None:
    text = json.dumps(data, indent=2, ensure_ascii=False) + "\n"
    # Half of a surrogate pair has no UTF-8 bytes: it is written as its JSON escape and reads back the same.
    write_atomic(path, text.encode("utf-8", "backslashreplace").decode("utf-8"))


def write_atomic(path: Path, text: str) -> None:
    path.parent.mkdir(parents=True, exist_ok=True)
    handle, temporary = tempfile.mkstemp(prefix=f".{path.name}.", suffix=".tmp", dir=path.parent)
    try:
        with os.fdopen(handle, "w", encoding="utf-8") as out:
            out.write(text)
        os.replace(temporary, path)
    except BaseException:
        try:
            os.unlink(temporary)
        except OSError:
            pass
        raise


def _read_json(path: Path):
    try:
        return json.loads(path.read_text(encoding="utf-8"))
    except FileNotFoundError:
        return None
    except (OSError, ValueError, RecursionError):
        return None  # an unreadable settings file acts as an absent one; the next save replaces it


def _days_ok(value) -> bool:
    return isinstance(value, int) and not isinstance(value, bool) and MIN_DORMANT_DAYS <= value <= MAX_DORMANT_DAYS
