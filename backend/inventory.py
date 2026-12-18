"""The list of agents: every definition, joined with what the records say about it.

`build(project, dormant_days, now)` answers, per agent:
    name, origin, path, format, description, model, tools, mcp_servers, skills,
    readonly, defined, last_active, run_count, running, dormant, tags

`dormant` is true when the agent never moved, or moved more than `dormant_days`
ago. A name that appears in the records with no definition is listed with
`defined: false`. With a project, only the agents seen in that project's
records (and the project's own definitions) are listed, and that project's
sessions come with them.

Runs whose record Kiro Crew already removed are counted from this app's run
ledger (`ledger.py`). Building the list only reads the ledger; it never writes it.
"""
from __future__ import annotations

from collections.abc import Callable

import activity
import agents
import kit
import ledger
import store

DAY_SECONDS = 86400.0


def build(project: str | None, dormant_days: int, now: float, alive: Callable[[int], bool] | None = None) -> dict:
    definitions, problems = agents.load_all(project)
    kit.apply_origin(definitions)
    records = activity.filter_project(activity.load(now, alive), project)
    summary = activity.summarize(records, ledger.load(), project)
    tags = store.tags()
    rows = []
    seen: set[str] = set()
    for definition in definitions:
        if project and definition.origin != "project" and definition.name not in summary:
            continue
        seen.add(definition.name)
        rows.append(_row(definition.summary(), True, summary.get(definition.name), dormant_days, now, tags))
    for name in sorted(set(summary) - seen):
        bare = {"name": name, "origin": "none", "path": "", "format": "", "description": "", "model": "", "tools": [], "mcp_servers": [], "skills": [], "resources": [], "readonly": True}
        rows.append(_row(bare, False, summary[name], dormant_days, now, tags))
    rows.sort(key=lambda row: (not row["running"], row["dormant"], row["name"]))
    return {
        "project": project or "",
        "dormant_days": dormant_days,
        "now": activity.iso(now),
        "agents": rows,
        "sessions": [s.as_dict() for s in records.sessions],
        "subagents": [s.as_dict() for s in records.subagents],
        "problems": problems + records.problems,
    }


def _row(base: dict, defined: bool, seen: dict | None, dormant_days: int, now: float, tags: dict) -> dict:
    last = seen["last_active"] if seen else None
    return {
        **base,
        "defined": defined,
        "last_active": activity.iso(last),
        "run_count": seen["run_count"] if seen else 0,
        "running": bool(seen and seen["running"]),
        "dormant": last is None or now - last > dormant_days * DAY_SECONDS,
        "tags": list(tags.get(base["name"], [])),
    }
