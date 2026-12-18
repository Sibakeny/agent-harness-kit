"""The live picture: sessions and subagents as nodes, spawns as edges.

`build(project, now, since, alive, show)` answers:
    nodes    [{id, kind: chat|subagent|cron|other, label, agent, state: running|idle|done, started, updated, project, task_preview}]
    edges    [{from: <the parent's node id>, to: <subagent id>, at: <child's start>}]
    recent   the edges whose `at` is after `since` (the page animates those)
    agents   {name: {running, last_active, run_count}}
    now      the time the picture was taken
    show     "recent" or "all": which nodes were asked for
    total    how many nodes there are before anything is left out
    hidden   how many of them are not in `nodes`
    limit    the most nodes one picture carries (`MAX_NODES`)
    window_seconds   how recent "recent" is (`WINDOW_SECONDS`)
    counts   {running, idle, done} over all `total` nodes

`show="recent"` (the default) is what moves now, what last changed within the
window, and the parents above those, so a running child is never drawn
without the chat that started it. `show="all"` is everything. Either way a
picture has at most `MAX_NODES` nodes: running ones first, then the most
recently changed, each with as many of its ancestors as still fit. A machine
with a thousand old sessions therefore still gets a picture a person can read.

A subagent's own session file (`subagent_<id>.jsonl`) is not a node of its
own: its `state.json` stands for it. A subagent started by another subagent
names that one as `subagent:<id>`; its edge then starts at the parent
subagent's node. An edge is listed only when both of its ends are in `nodes`.

Building the picture only reads; the run ledger is read for `agents` and
never written here.
"""
from __future__ import annotations

from collections.abc import Callable

import activity
import ledger
import paths

MAX_NODES = 40
WINDOW_SECONDS = 3600
SHOWS = ("recent", "all")
SUBAGENT_PARENT_PREFIX = "subagent_"


def build(project: str | None, now: float, since: float | None = None, alive: Callable[[int], bool] | None = None, show: str = "recent") -> dict:
    if show not in SHOWS:
        raise paths.BadRequest("show is 'recent' or 'all'")
    records = activity.filter_project(activity.load(now, alive), project)
    nodes: list[dict] = []
    moved: dict[str, float] = {}  # node id -> when it last changed, for "recent" and for the order of choosing
    for session in records.sessions:
        if session.kind == "subagent" or session.key in moved:
            continue
        moved[session.key] = session.updated_at
        nodes.append(
            {
                "id": session.key,
                "kind": session.kind,
                "label": session.title or session.key,
                "agent": session.agent,
                "state": "running" if session.in_turn else "idle",
                "started": activity.iso(session.created_at),
                "updated": activity.iso(session.updated_at),
                "project": session.project,
                "task_preview": "",
            }
        )
    subagents = []
    for subagent in records.subagents:
        if subagent.id in moved:
            continue  # two records under one id: the first stands
        subagents.append(subagent)
        last = subagent.updated_at if subagent.updated_at is not None else subagent.started
        moved[subagent.id] = last if last is not None else 0.0
        nodes.append(
            {
                "id": subagent.id,
                "kind": "subagent",
                "label": subagent.agent or subagent.id,
                "agent": subagent.agent,
                "state": "running" if subagent.running else ("done" if subagent.result_complete else "idle"),
                "started": activity.iso(subagent.started),
                "updated": activity.iso(subagent.updated_at),
                "project": subagent.cwd,
                "task_preview": subagent.task_preview,
            }
        )

    parent_of: dict[str, str] = {}
    for subagent in subagents:
        parent = _parent_node(subagent.parent_key, moved)
        if parent is not None and parent != subagent.id:
            parent_of[subagent.id] = parent

    counts = {"running": 0, "idle": 0, "done": 0}
    for node in nodes:
        counts[node["state"]] += 1

    shown = _choose(nodes, moved, parent_of, now, show)
    kept = [node for node in nodes if node["id"] in shown]
    edges = [
        {"from": parent_of[s.id], "to": s.id, "at": activity.iso(s.started)}
        for s in subagents
        if s.id in shown and parent_of.get(s.id) in shown
    ]
    starts = {s.id: s.started for s in subagents}
    recent = [edge for edge in edges if since is not None and starts.get(edge["to"]) is not None and starts[edge["to"]] > since]
    summary = {
        name: {"running": seen["running"], "last_active": activity.iso(seen["last_active"]), "run_count": seen["run_count"]}
        for name, seen in activity.summarize(records, ledger.load(), project).items()
    }
    return {
        "project": project or "",
        "now": activity.iso(now),
        "show": show,
        "total": len(nodes),
        "hidden": len(nodes) - len(kept),
        "limit": MAX_NODES,
        "window_seconds": WINDOW_SECONDS,
        "counts": counts,
        "nodes": kept,
        "edges": edges,
        "recent": recent,
        "agents": summary,
        "problems": records.problems,
    }


def _parent_node(parent_key: str, known: dict[str, float]) -> str | None:
    """The node a `parent_session` names: a session, or the subagent behind `subagent:<id>`. None when it is not there."""
    if not parent_key:
        return None
    if parent_key in known:
        return parent_key
    if parent_key.startswith(SUBAGENT_PARENT_PREFIX) and parent_key[len(SUBAGENT_PARENT_PREFIX):] in known:
        return parent_key[len(SUBAGENT_PARENT_PREFIX):]
    return None


def _choose(nodes: list[dict], moved: dict[str, float], parent_of: dict[str, str], now: float, show: str) -> set[str]:
    """The ids of at most MAX_NODES nodes: running first, then the latest, each with the ancestors that still fit."""
    running = {node["id"] for node in nodes if node["state"] == "running"}
    if show == "all":
        wanted = [node["id"] for node in nodes]
    else:
        wanted = [node["id"] for node in nodes if node["id"] in running or now - moved[node["id"]] <= WINDOW_SECONDS]
    wanted.sort(key=lambda node_id: (node_id not in running, -moved[node_id], node_id))
    shown: set[str] = set()
    # Running nodes still waiting for a place; an ancestor never takes the last places from them.
    waiting = sum(1 for node_id in wanted if node_id in running)
    for node_id in wanted:
        if node_id in running:
            waiting -= 1
        if node_id in shown:
            continue
        if len(shown) >= MAX_NODES:
            break
        shown.add(node_id)
        seen = {node_id}
        above = parent_of.get(node_id)
        while above is not None and above not in seen:  # `seen` ends a loop of records that name each other
            seen.add(above)
            if above not in shown:
                still_waiting = waiting - (1 if above in running and _after(above, node_id, wanted) else 0)
                if len(shown) + max(still_waiting, 0) >= MAX_NODES:
                    break
                shown.add(above)
            above = parent_of.get(above)
    return shown


def _after(candidate: str, current: str, order: list[str]) -> bool:
    """Whether `candidate` comes later than `current` in the order of choosing."""
    return order.index(candidate) > order.index(current)
