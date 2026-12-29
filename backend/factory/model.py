"""The factory's types and their JSON.

Every type here is a frozen dataclass. `to_json(value)` turns one into plain
JSON data; `from_json(Type, data)` reads it back and is strict: a missing key,
an unknown key, a wrong type or a name outside its set is `Malformed`. The
resident process and the backend both read the state file with it, and the
examples under `tests/fixtures/factory/api/` are checked against these types.

Names (states, stages, roles, event kinds, reasons) are plain strings held to
the tuples below, so a JSON file and the TypeScript copy can carry them as they
are. The transition tables that use them are in `machine.py`.

Identifiers that reach a command line are checked here once, in
`__post_init__`: a request id, a unit id and a branch slug are lowercase
letters, digits and hyphens of a bounded length and nothing else. Issue text
never is an identifier; it travels as a file (`FrozenInput.body_path`).

A QA run (`QaRun`, the design's section 17) is the factory's other work: one
commit, checked by five roles for whether it could be released. It lives in
`FactoryState.qa_runs` beside the requests and shares their `StageRun`,
`Event` and `Attention`.
"""
from __future__ import annotations

import dataclasses
import functools
import math
import re
import types
import typing
from dataclasses import dataclass, field
from typing import Any

SCHEMA_VERSION = 1

# --- names -----------------------------------------------------------------------------------------------------------

REQUEST_STATES = (
    "received",  # recorded; the resident process has not started intake yet
    "intake",  # ahk-product turns the frozen input into requirements
    "planning",  # ahk-architect designs, then ahk-delivery splits the work into units
    "plan_check",  # ahk-product-lead and ahk-architecture-reviewer judge the plan
    "awaiting_approval",  # the one human stop: a person approves the plan
    "building",  # the units run, one pull request each
    "done",  # every unit merged; the final report is out
    "needs_attention",  # the factory stopped and says what a person can do
    "cancelled",  # a person stopped it
)
TERMINAL_REQUEST_STATES = ("done", "cancelled")

# The states of a QA run: one commit, checked by five roles in two phases, then reported. Nothing is pushed, merged or approved.
QA_STATES = (
    "received",  # recorded; there is no worktree yet
    "checking",  # phase 1: ahk-quality, ahk-devsecops and ahk-pipeline-deploy, side by side
    "judging",  # phase 2: ahk-design and ahk-product-lead read what phase 1 wrote and shot
    "reported",  # the report is composed, shown on the page and sent to the pull request or the tag
    "needs_attention",  # the factory stopped and says what a person can do
    "cancelled",  # a person stopped it, or the pull request was closed without a merge
)
TERMINAL_QA_STATES = ("reported", "cancelled")
# Why the resident process did not start a QA stage that was due, in the order it decides (`resident._start`). Written on the run
# (`QaRun.waits`) the moment it decides so, and taken off when the stage starts; the page says each beside the stage.
QA_WAIT_REASONS = (
    "no_github",  # the factory has no GitHub token, so nothing could be finished
    "github_unreachable",  # GitHub did not answer in this round, so the default branch could not be confirmed
    "default_branch_mismatch",  # the settings name another default branch than GitHub does
    "kiro_crew_busy",  # Kiro Crew said it was busy, or a start was not taken, in this round
    "earlier_run_alive",  # a run of this QA run that no longer counts still lives, and nothing starts beside it
    "kiro_crew_unreachable",  # Kiro Crew does not answer, so no start is sent
    "no_place",  # every place under `max_parallel_runs` is taken; the requests' stages come first
    "one_at_a_time",  # another QA run's `qa_function` lives: the product and the browser are one run's at a time
    "retry_pause",  # a start of this stage ended without an answer; each start after the first waits a while longer
    "backend_not_taking",  # the app's backend did not take the start in time (`--start-with app`)
)
# Where one of the five stages of a QA run stands, as the page draws it (`api._board`): nothing yet, due and not started, a run
# that waits for its start or works, a run that finished, or one that failed and is not due again.
QA_STAGE_STATES = ("not_yet", "waiting", "starting", "running", "finished", "failed")

UNIT_STATES = (
    "queued",  # waits for its turn and for the units it depends on
    "designing",  # ahk-design, when the unit has a user interface
    "implementing",  # ahk-developer, in the unit's own worktree
    "verifying",  # ahk-quality runs the checks; ahk-devsecops reads for security
    "fixing",  # ahk-developer, with the findings or the red CI as files
    "preparing_pr",  # ahk-pipeline-deploy takes the default branch in, pushes the branch and writes the pull request text; the factory opens it
    "awaiting_ci",  # code polls the checks of the head
    "reviewing",  # ahk-architecture-reviewer, handed the diff and the test results as files
    "merging",  # code merges, pinned to the head that was green and READY
    "merged",
    "failed",  # the unit stopped; the request is in needs_attention, or was cancelled there
)
TERMINAL_UNIT_STATES = ("merged", "failed")

ROLES = (
    "ahk-product",
    "ahk-design",
    "ahk-delivery",
    "ahk-architect",
    "ahk-devsecops",
    "ahk-developer",
    "ahk-quality",
    "ahk-pipeline-deploy",
    "ahk-product-lead",
    "ahk-architecture-reviewer",
    "ahk-crew",
)

# The reasoning effort a role runs with, as Kiro Crew's `/api/spawn` takes it. Empty is Kiro Crew's own default (`xhigh` in 0.16.1).
EFFORTS = ("low", "medium", "high", "xhigh", "max")
# The kit's default per role, for when the settings name none: `high` for the roles that write, judge or secure code and for the
# coordinator, `medium` for the rest. `kirocrew spawn run` has no flag for it, so it reaches a role only when the app's backend
# starts it (`--start-with app`); the other way, every role runs at Kiro Crew's default.
ROLE_EFFORTS: dict[str, str] = {
    "ahk-product": "medium",
    "ahk-design": "medium",
    "ahk-delivery": "medium",
    "ahk-architect": "high",
    "ahk-devsecops": "high",
    "ahk-developer": "high",
    "ahk-quality": "medium",
    "ahk-pipeline-deploy": "medium",
    "ahk-product-lead": "medium",
    "ahk-architecture-reviewer": "high",
    "ahk-crew": "high",
}

# A stage is one run of one role. `state` is the request, unit or QA state that runs it; `unit` says whether it is a unit's, `qa`
# whether it is a QA run's (then it has no unit, and its state is one of `QA_STATES`).
STAGES: dict[str, dict[str, Any]] = {
    "intake": {"role": "ahk-product", "state": "intake", "unit": False, "qa": False},
    "design_plan": {"role": "ahk-architect", "state": "planning", "unit": False, "qa": False},
    "split": {"role": "ahk-delivery", "state": "planning", "unit": False, "qa": False},
    "plan_check_product": {"role": "ahk-product-lead", "state": "plan_check", "unit": False, "qa": False},
    "plan_check_architecture": {"role": "ahk-architecture-reviewer", "state": "plan_check", "unit": False, "qa": False},
    "design": {"role": "ahk-design", "state": "designing", "unit": True, "qa": False},
    "implement": {"role": "ahk-developer", "state": "implementing", "unit": True, "qa": False},
    "fix": {"role": "ahk-developer", "state": "fixing", "unit": True, "qa": False},
    "verify": {"role": "ahk-quality", "state": "verifying", "unit": True, "qa": False},
    "security": {"role": "ahk-devsecops", "state": "verifying", "unit": True, "qa": False},
    "prepare_pr": {"role": "ahk-pipeline-deploy", "state": "preparing_pr", "unit": True, "qa": False},
    "review": {"role": "ahk-architecture-reviewer", "state": "reviewing", "unit": True, "qa": False},
    # The QA board: phase 1 checks the commit, phase 2 judges from what phase 1 wrote and shot.
    "qa_function": {"role": "ahk-quality", "state": "checking", "unit": False, "qa": True},
    "qa_security": {"role": "ahk-devsecops", "state": "checking", "unit": False, "qa": True},
    "qa_release": {"role": "ahk-pipeline-deploy", "state": "checking", "unit": False, "qa": True},
    "qa_experience": {"role": "ahk-design", "state": "judging", "unit": False, "qa": True},
    "qa_acceptance": {"role": "ahk-product-lead", "state": "judging", "unit": False, "qa": True},
}
QA_STAGES = tuple(name for name, stage in STAGES.items() if stage["qa"])
# The plain name of each QA stage, as the report names it before the id and the role: `Does it work (qa_function, ahk-quality)`.
QA_STAGE_NAMES = {
    "qa_function": "Does it work",
    "qa_security": "Safety",
    "qa_release": "Shape of a release",
    "qa_experience": "The user's eye",
    "qa_acceptance": "The promise",
}
# The stages a state runs, in order. A state not here runs no role: code or a person moves it.
STAGES_OF_STATE: dict[str, tuple[str, ...]] = {}
for _name, _stage in STAGES.items():
    STAGES_OF_STATE.setdefault(_stage["state"], ())
    STAGES_OF_STATE[_stage["state"]] = (*STAGES_OF_STATE[_stage["state"]], _name)
# States whose stages run one after the other, in the order above: `split` reads what `design_plan` wrote.
# Every other state with two stages (plan_check, verifying) runs them side by side.
SEQUENTIAL_STATES = ("planning",)

EVENT_KINDS = (
    # request level
    "created",
    "intake_started",
    "intake_done",
    "plan_done",
    "plan_empty",  # the plan lists no unit: nothing to build, and a person decides
    "plan_check_ready",
    "plan_check_not_ready",
    "approved",
    "input_changed",
    "cancelled",
    "cost_ceiling_reached",
    "resumed",
    # a stage run that did not end with a result; request or unit level by `unit_id`. `data.counted` is false in the first two when it
    # ended through no fault of its role (`machine.uncounted`)
    "run_failed",
    "run_timed_out",
    "run_blocked_on_approval",
    "unattended_not_possible",
    "model_unavailable",  # Kiro Crew does not take the name of the role's model
    # unit level
    "unit_started",
    "design_done",
    "implement_done",
    "fix_done",
    "verify_passed",
    "verify_failed",
    "pr_ready",
    "ci_green",
    "ci_red",
    "review_ready",
    "review_not_ready",
    "merged",
    "merge_failed",
    "branch_behind",  # the default branch moved on: the head that was green and READY does not hold its newest commit, and a role takes it in
    "caught_up",  # the same, but the factory merged it in and pushed: `data.head` is the new head, `data.reviewed` the one that was green and READY
    "review_holds",  # the new head changes the default branch exactly as the reviewed one did, so that review stands for it
    "pr_closed_by_person",
    # a QA run; it shares the run endings, `cost_ceiling_reached` and `resumed` above
    "qa_started",
    "checking_done",  # the three reports of phase 1 met their form
    "judging_done",  # the two of phase 2 did: the run is reported
    "qa_cancelled",  # a person, or GitHub: the pull request was closed without a merge
)

# Who caused an event. `person:<login>` for a label event, `person:page` for the dashboard owner's button.
WHO_KINDS = ("person", "factory", "role", "github", "clock")

ATTENTION_REASONS = (
    "ci_red_repeatedly",
    "review_not_ready_twice",
    "plan_not_ready_twice",
    "plan_has_no_units",
    "verify_failed_repeatedly",
    "run_failed_repeatedly",
    "awaiting_tool_approval",
    "unattended_not_possible",
    "cost_ceiling",
    "merge_failed_repeatedly",
    "branch_behind_repeatedly",
    "pr_closed_by_person",
    "model_unavailable",
)
# What a person can do from needs_attention. Every reason allows both; the page says what to do first.
ATTENTION_ACTIONS = ("resume", "cancel")

RUN_STATUSES = ("starting", "running", "finished", "failed", "timed_out", "blocked_on_approval", "lost")
UNIT_KINDS = ("code", "ui", "docs")
SOURCE_KINDS = ("issue", "page")
# Where a QA run comes from: a pull request opened for review, the QA label set on one, a new tag, or the page's form.
QA_SOURCE_KINDS = ("pull_request", "label", "tag", "page")
# The two words a QA report begins and ends with (`runner.VERDICTS`), and the whole run's verdict.
QA_VERDICTS = ("READY", "NOT-READY")
# How far the report of a tag's run got to GitHub (`mirror.json`, `report`): on its way, there, or given up after `QA_REPORT_ATTEMPTS`.
QA_REPORT_STATES = ("sending", "sent", "failed")
APPROVAL_WAYS = ("label", "page")
ACTION_KINDS = ("create", "approve", "resume", "cancel", "settings", "qa_create", "qa_cancel", "qa_resume")
MERGE_METHODS = ("merge", "squash")
TOKEN_SOURCES = ("env", "gh", "none")
START_WAYS = ("cli", "app")  # who starts the roles, as `--start-with` takes it: the kirocrew command, or the app's backend
LAUNCHERS = ("hand", "launchd", "systemd")  # who started the resident process, as `--launched-by` takes it: a person, or a login service
# The short names `FactoryStatus.warnings` carries; the page has words for each (the design document lists them).
WARNINGS = (
    "token_is_owner_login",  # no AHK_FACTORY_GITHUB_TOKEN: running as the owner's gh login
    "default_branch_unprotected",  # no required status check or force pushes allowed on the default branch
    "github_writes_waiting",  # a write that moves the state waits for the hourly write budget
    "gateway_unreachable",  # `kirocrew spawn list` did not answer; the cli way starts no role until it does
    "timed_out_run_still_alive",  # a run recorded as timed out is still listed by the gateway; the factory asks for its stop, or a person stops it
    "timed_out_run_cannot_be_stopped",  # ... and the factory has no way to stop it: the roles are started with the command (cli), which has none
    "runs_waiting_for_start_approval",  # a spawned run waits for the person's start approval on the dashboard
    "inbox_unreadable",  # an action in the inbox cannot be read, so none is taken or posted; `inbox_pending` is the last count known
    "github_unreachable",  # GitHub did not answer, or refused; the next tick tries again
    "request_step_failed",  # a step of one request failed in a way nobody foresaw; the next tick tries again
    "default_branch_mismatch",  # the settings and GitHub name different default branches: no role starts, no pull request is opened or merged
    "kiro_crew_busy",  # Kiro Crew takes no start just now (no free place, starting, closing); the next tick tries again, and it counts as no failure
    "start_way_now_cli",  # this resident process was started without `--start-with app`, and the one before it with that
    "start_way_now_app",  # the other way round
    "role_efforts_not_passed",  # the roles are started with the kirocrew command, which takes no reasoning effort: every role runs at Kiro Crew's default
)
# The short names `Outcome.code` carries, `taken` when the action was done and the others when it was refused. The page
# has words for each (the design document lists them).
OUTCOME_CODES = (
    "taken",
    "unknown_request",
    "terminal",  # the request is done or cancelled
    "not_awaiting_approval",
    "not_needs_attention",  # `resume` of a request that is not stopped
    "plan_changed",  # `approve` carried the hash of another plan than the one the request holds now
    "plan_files_changed",  # `approve` was of the plan the request holds, and its files or the text's are not the ones on record
    "not_the_text_that_was_planned",  # the text changed since intake: the request goes back there
    "duplicate",  # `create`: this action already made its request
    "other_repo",  # `create`: not the repository of the settings
    "not_valid",  # `settings`: a value the settings do not take
    "unknown_qa_run",  # `qa_cancel`, `qa_resume`: no QA run has this id
    "qa_target_not_found",  # `qa_create`: GitHub knows no pull request, tag, branch or commit of that name
    "qa_running",  # `qa_create`: a QA run of the same head is still going
)

# --- identifiers -----------------------------------------------------------------------------------------------------

_REQUEST_ID = re.compile(r"req-[0-9a-f]{12}\Z")
_QA_RUN_ID = re.compile(r"qa-[0-9a-f]{12}\Z")
_UNIT_ID = re.compile(r"u[1-9][0-9]?\Z")
_SLUG = re.compile(r"[a-z0-9](?:[a-z0-9-]{0,38}[a-z0-9])?\Z")
_LABEL = re.compile(r"[A-Za-z0-9][A-Za-z0-9:_ .-]{0,48}\Z")
_SHA = re.compile(r"[0-9a-f]{40}\Z")
_SHA256 = re.compile(r"[0-9a-f]{64}\Z")
_REPO = re.compile(r"[A-Za-z0-9][A-Za-z0-9._-]{0,99}/[A-Za-z0-9][A-Za-z0-9._-]{0,99}\Z")
_SUBAGENT_ID = re.compile(r"[0-9a-f]{16}\Z")
MAX_TEXT = 4096
MAX_MODEL_NAME = 256
# The names `--model` of Kiro Crew 0.16.1 takes: `opus`, `claude-opus-5.5[1m]`, `provider/org/model:tag`, and the ARN of a Bedrock
# model. Every part begins with a letter or a digit, so none is an option, a path or a blank. Kiro Crew takes no colon in a name
# without a `/`; here one is allowed as it always was, or settings that hold one could not be read any more.
_PART = r"[A-Za-z0-9][A-Za-z0-9._-]*"
MODEL_NAME = re.compile(
    rf"(?=.{{1,{MAX_MODEL_NAME}}}\Z)(?:"
    r"[A-Za-z0-9][A-Za-z0-9._:-]*(?:\[[A-Za-z0-9._-]+\])?"
    rf"|{_PART}(?:/{_PART})+(?::{_PART})?"
    r"|arn:aws(?:-[a-z]+)*:bedrock:[a-z]{2,}(?:-[a-z0-9]+)+:(?:[0-9]{12}:(?:application-)?inference-profile|:foundation-model)/"
    rf"{_PART}(?::{_PART}){{0,2}}(?:\[1m\])?"
    r")\Z"
)
MAX_UNITS = 12
# What the page's QA form takes: `#12` or `12` (a pull request), a tag's name, a branch's name, or a commit's 40 digits. Letters,
# digits and `# . _ / -` only; it is checked here, percent-encoded into the API path, and only the sha GitHub answers reaches a
# command line.
MAX_QA_TARGET = 200
_QA_TARGET = re.compile(r"[A-Za-z0-9#._/-]{1,200}\Z")


class Malformed(ValueError):
    """JSON that is not one of these types, or a value outside its set."""


def _text(value: str, name: str, limit: int = MAX_TEXT) -> None:
    if not isinstance(value, str) or len(value) > limit:
        raise Malformed(f"{name} is text of at most {limit} characters")


def _one_of(value: str, allowed: tuple[str, ...], name: str) -> None:
    if value not in allowed:
        raise Malformed(f"{name} is one of {', '.join(allowed)}")


def _matches(value: str, pattern: re.Pattern[str], name: str) -> None:
    if not isinstance(value, str) or not pattern.match(value):
        raise Malformed(f"{name} has the form {pattern.pattern}")


def _time(value: float, name: str) -> None:
    if isinstance(value, bool) or not isinstance(value, (int, float)) or not 0 <= value < 1e11:
        raise Malformed(f"{name} is epoch seconds")


def check_qa_target(target: Any) -> str:
    """The page's `target` as it may be asked of GitHub, or `Malformed`: the characters above (so no `@`, which would make a revision
    expression), no `..` anywhere, no `/` at either end and no leading `-` (an option)."""
    if not isinstance(target, str) or not _QA_TARGET.match(target):
        raise Malformed(f"target is letters, digits and # . _ / - only, {MAX_QA_TARGET} characters at most")
    if target.startswith(("/", "-")) or target.endswith("/") or ".." in target:
        raise Malformed("target does not begin with / or -, end with /, or hold ..")
    return target


def approval_at_or_after(at: float, since: float) -> bool:
    """Whether an approval given at `at` counts for a plan that came up at `since`. GitHub stamps a label to the second
    and the resident's clock has fractions, so whole seconds are compared and the same second counts. The machine and
    every `GitHubApi.approval_event` ask here."""
    return math.floor(at) >= math.floor(since)


# --- settings --------------------------------------------------------------------------------------------------------


@dataclass(frozen=True)
class Labels:
    """The GitHub labels the factory reads and writes. Keys are fixed; a team renames the values in settings."""

    trigger: str = "factory"  # set by a maintainer: start a request from this issue
    approve: str = "factory:approved"  # set by a maintainer: the plan is approved
    stop: str = "factory:stop"  # set by a maintainer: cancel the request
    state_prefix: str = "factory:"  # the factory mirrors the request state as `<prefix><state with - for _>`
    qa_trigger: str = "factory:qa"  # set by a maintainer on a pull request: run QA on its head as it is now
    qa_prefix: str = "qa:"  # the factory mirrors a QA run on its pull request as `<prefix>checking`, `<prefix>ready`, `<prefix>not-ready`

    def __post_init__(self):
        for name in ("trigger", "approve", "stop", "state_prefix", "qa_trigger", "qa_prefix"):
            _matches(getattr(self, name), _LABEL, f"labels.{name}")
        # GitHub takes `Factory` and `factory` for one label. A state label that is also one a maintainer sets would let
        # the factory give itself that signal, so none of the four has the form of a state label or of a QA label: a prefix
        # and a state's name, or a QA word. With any prefix, not only these: the issues keep the labels that were set under
        # the prefix before.
        names = {" ".join(name.lower().split()) for name in (self.trigger, self.approve, self.stop, self.qa_trigger)}
        if len(names) != 4:
            raise Malformed("the labels differ from each other, in more than upper and lower case")
        for word in (*(state.replace("_", "-") for state in (*REQUEST_STATES, *QA_STATES)), *QA_LABEL_WORDS):
            if any(name.endswith(word) and name != word for name in names):
                raise Malformed(f"the labels differ from the label of every state: the name of a state, such as {word}, may not end one")
        # The two prefixes tell the two kinds of label apart, so neither may begin the other (nor be the other).
        state_prefix, qa_prefix = self.state_prefix.casefold(), self.qa_prefix.casefold()
        if state_prefix.startswith(qa_prefix) or qa_prefix.startswith(state_prefix):
            raise Malformed("labels.qa_prefix and labels.state_prefix differ, and neither begins the other")

    def of_state(self, state: str) -> str:
        """The mirror label of a request state, such as `factory:awaiting-approval`."""
        _one_of(state, REQUEST_STATES, "state")
        return f"{self.state_prefix}{state.replace('_', '-')}"

    def of_qa(self, word: str) -> str:
        """The mirror label of a QA run on its pull request: `qa:checking` while it runs, `qa:ready` or `qa:not-ready` after."""
        _one_of(word, QA_LABEL_WORDS, "qa label")
        return f"{self.qa_prefix}{word}"


# The three words `Labels.of_qa` puts behind `labels.qa_prefix`.
QA_LABEL_WORDS = ("checking", "ready", "not-ready")
# The languages the factory writes in (`Settings.language`): what it posts on GitHub (`wording`), and what it tells the roles to
# write their pull requests, plans and reports in (`briefs.LANGUAGE_LINE`). Japanese is the shipped default.
LANGUAGES = ("ja", "en")


@dataclass(frozen=True)
class Settings:
    """The limits and names a person sets on the settings page. Defaults are the shipped ones."""

    repo: str = ""  # owner/name; empty until set
    default_branch: str = "main"
    merge_method: str = "merge"
    # What the factory writes in: its comments and reports on GitHub, the descriptions of its labels, and what the roles are told to
    # write their pull requests, plans and reports in. Code, labels, states and the verdict words are the same in every language.
    language: str = "ja"
    labels: Labels = field(default_factory=Labels)
    cost_ceiling_usd: float = 20.0  # per request, over every unit and stage run
    stage_timeout_seconds: int = 1800  # per stage run
    stage_retries: int = 2  # runs that ended without a result through a fault of their own, per stage, before needs_attention
    start_approval_wait_seconds: int = 600  # how long a run may wait for a person to allow its start before the factory takes the start back
    start_retries: int = 3  # starts that were not allowed or were refused, per stage, before needs_attention
    # GitHub's own limit is 5000 REST calls an hour; this budget stops a runaway factory, not GitHub. 120 leaves room for the
    # pull requests, labels and comments of several units in flight at once (`max_parallel_units`).
    github_writes_per_hour: int = 120
    max_ci_red: int = 3  # red CI runs per unit before needs_attention
    max_not_ready: int = 2  # NOT-READY verdicts, per unit review and per plan check, before needs_attention
    max_verify_failed: int = 3  # failed verifications per unit before needs_attention
    max_merge_failed: int = 2
    poll_seconds: int = 60
    max_parallel_runs: int = 1  # stage runs at once; the machine's memory sets this
    # Units of one request in flight at once (`machine.units_in_flight`): started and not yet merged, those held for a person
    # included. 1 is one unit at a time, as before; more brings more catch-ups and reviews when the units touch the same files.
    max_parallel_units: int = 2
    role_models: dict[str, str] = field(default_factory=dict)  # a role's model when not the kit's pin
    role_efforts: dict[str, str] = field(default_factory=dict)  # a role's reasoning effort when not the kit's default (`ROLE_EFFORTS`)
    # QA runs. A pull request opened for review by an author with write access starts one; the factory's own branches only when
    # `qa_factory_prs` says so; a new tag whose name matches the pattern (`fnmatch`; empty: no tag starts one).
    qa_on_pull_requests: bool = True
    qa_factory_prs: bool = False
    qa_tag_pattern: str = "v*"
    # Apart from the requests' limits: `qa_function` starts the product and drives its screens, which takes longer than a stage.
    qa_stage_timeout_seconds: int = 3600  # per QA stage run, and how long a run of the same stage that is still alive is waited for
    qa_cost_ceiling_usd: float = 10.0  # per QA run, over its five stages

    def effort_of(self, role: str) -> str:
        """The reasoning effort a role is started with: the one set here, else the kit's default for it."""
        return self.role_efforts.get(role) or ROLE_EFFORTS[role]

    def __post_init__(self):
        if self.repo:
            _matches(self.repo, _REPO, "repo")
        _matches(self.default_branch, re.compile(r"[A-Za-z0-9][A-Za-z0-9._/-]{0,99}\Z"), "default_branch")
        _one_of(self.merge_method, MERGE_METHODS, "merge_method")
        _one_of(self.language, LANGUAGES, "language")
        for name in ("cost_ceiling_usd", "qa_cost_ceiling_usd"):
            value = getattr(self, name)
            if isinstance(value, bool) or not isinstance(value, (int, float)) or not 0 < value <= 100000:
                raise Malformed(f"{name} is a number above 0, up to 100000")
        for name in ("qa_on_pull_requests", "qa_factory_prs"):
            if not isinstance(getattr(self, name), bool):
                raise Malformed(f"{name} is true or false")
        if not isinstance(self.qa_tag_pattern, str) or len(self.qa_tag_pattern) > 64 or not self.qa_tag_pattern.isprintable():
            raise Malformed("qa_tag_pattern is a glob of at most 64 printable characters, or empty")
        for name, low, high in (
            ("stage_timeout_seconds", 60, 86400),
            ("qa_stage_timeout_seconds", 60, 86400),
            ("stage_retries", 0, 10),
            ("start_approval_wait_seconds", 60, 86400),
            ("start_retries", 0, 10),
            ("github_writes_per_hour", 1, 1000),
            ("max_ci_red", 1, 20),
            ("max_not_ready", 1, 20),
            ("max_verify_failed", 1, 20),
            ("max_merge_failed", 1, 20),
            ("poll_seconds", 5, 3600),
            ("max_parallel_runs", 1, 8),
            ("max_parallel_units", 1, MAX_UNITS),
        ):
            value = getattr(self, name)
            if isinstance(value, bool) or not isinstance(value, int) or not low <= value <= high:
                raise Malformed(f"{name} is a whole number from {low} to {high}")
        for role, model in self.role_models.items():
            _one_of(role, ROLES, "role_models key")
            _matches(model, MODEL_NAME, "role_models value")
        for role, effort in self.role_efforts.items():  # a role left out runs at the kit's default; an empty value is not a way to say so
            _one_of(role, ROLES, "role_efforts key")
            _one_of(effort, EFFORTS, "role_efforts value")


# --- the request and its parts ---------------------------------------------------------------------------------------


@dataclass(frozen=True)
class Source:
    """Where a request came from: an issue a maintainer labelled, or the page."""

    kind: str
    repo: str
    issue_number: int | None
    url: str
    created_by: str  # the GitHub login that set the label, or `page` for the dashboard owner
    trigger_event_id: int | None  # the id of the `labeled` timeline event; None for the page

    def __post_init__(self):
        _one_of(self.kind, SOURCE_KINDS, "source.kind")
        _matches(self.repo, _REPO, "source.repo")
        _text(self.url, "source.url", 512)
        _text(self.created_by, "source.created_by", 128)
        if (self.kind == "issue") != (self.issue_number is not None):
            raise Malformed("an issue source has an issue number; a page source has none")


@dataclass(frozen=True)
class FrozenInput:
    """The title and body as they were at one moment, kept as a file and a hash. Stages read only this."""

    title: str
    body_path: str  # named like `StageRun.outputs`; the file is marked as data, not instructions
    hash: str  # sha256 of title, a line break, and the body
    taken_at: float

    def __post_init__(self):
        _text(self.title, "input.title", 512)
        _text(self.body_path, "input.body_path", 256)
        _matches(self.hash, _SHA256, "input.hash")
        _time(self.taken_at, "input.taken_at")


@dataclass(frozen=True)
class Approval:
    """The one human approval: who, when, through which channel, and the hashes of what was approved."""

    by: str
    via: str
    at: float
    event_id: int | None  # the `labeled` timeline event for a label approval; None for the page
    input_hash: str
    plan_hash: str  # sha256 of the plan files as they were

    def __post_init__(self):
        _text(self.by, "approval.by", 128)
        _one_of(self.via, APPROVAL_WAYS, "approval.via")
        _time(self.at, "approval.at")
        _matches(self.input_hash, _SHA256, "approval.input_hash")
        _matches(self.plan_hash, _SHA256, "approval.plan_hash")


@dataclass(frozen=True)
class RunRef:
    """How a stage run's answer and cost rows are found again: the subagent id `kirocrew spawn run` printed."""

    kind: str = "subagent"
    id: str = ""

    def __post_init__(self):
        _one_of(self.kind, ("subagent",), "ref.kind")
        _matches(self.id, _SUBAGENT_ID, "ref.id")

    @property
    def slot(self) -> str:
        """The `slot` of this run's rows in the usage files."""
        return f"subagent:{self.id}"


@dataclass(frozen=True)
class StageRun:
    """One start of one role for one stage. Written before the spawn (`starting`), given its `ref` right after.

    `starting` with a `ref` is a run the person has not let start yet (the start approval on the dashboard). When it
    really starts it becomes `running` and `started_at` is set to that moment, which is what the timeout counts from. A
    run launched before the request (or unit) entered its state keeps the `started_at` it has: moving it would make an
    answer about an older text count for the new one. `machine.run_started` does both. When a person let it start and it
    has to wait for a free place first, `started_at` is set in the same way to when that wait was seen.
    """

    id: str  # `<unit or ->:<stage>:<attempt>`
    stage: str
    role: str
    model: str
    unit_id: str | None
    attempt: int
    status: str
    ref: RunRef | None
    started_at: float
    ended_at: float | None
    # The files the run left, relative to the request's folder. One that starts with `record/` was written by the factory itself,
    # from the role's answer, and is relative to the factory's folder.
    outputs: tuple[str, ...]
    note: str  # one redacted line on how it ended; never the task text
    # The reasoning effort passed on at the start. Empty when the way the roles are started passes none (`Launcher.takes_effort`), and in a
    # record from before any was passed: the role ran at Kiro Crew's default then.
    effort: str = ""

    def __post_init__(self):
        _one_of(self.stage, tuple(STAGES), "run.stage")
        _one_of(self.role, ROLES, "run.role")
        if STAGES[self.stage]["role"] != self.role:
            raise Malformed(f"stage {self.stage} is run by {STAGES[self.stage]['role']}")
        _text(self.model, "run.model", MAX_MODEL_NAME)
        _one_of(self.effort, ("", *EFFORTS), "run.effort")
        if self.unit_id is not None:
            _matches(self.unit_id, _UNIT_ID, "run.unit_id")
        if STAGES[self.stage]["unit"] != (self.unit_id is not None):
            raise Malformed(f"stage {self.stage} {'needs' if STAGES[self.stage]['unit'] else 'has no'} unit")
        if isinstance(self.attempt, bool) or not isinstance(self.attempt, int) or not 1 <= self.attempt <= 99:
            raise Malformed("run.attempt is 1 to 99")
        _one_of(self.status, RUN_STATUSES, "run.status")
        if self.id != f"{self.unit_id or '-'}:{self.stage}:{self.attempt}":
            raise Malformed("run.id is <unit or ->:<stage>:<attempt>")
        _time(self.started_at, "run.started_at")
        if self.ended_at is not None:
            _time(self.ended_at, "run.ended_at")
        for path in self.outputs:
            _text(path, "run.outputs[]", 256)
        _text(self.note, "run.note", 512)


@dataclass(frozen=True)
class UnitSpec:
    """One pull request's worth of work, as the plan names it. Frozen at approval."""

    id: str
    title: str
    kind: str
    slug: str  # the branch is factory/<request id>-<unit id>-<slug>; letters, digits and hyphens only
    depends_on: tuple[str, ...]
    files: tuple[str, ...]  # the files the unit owns, as the plan says
    done_when: tuple[str, ...]  # checkable statements

    def __post_init__(self):
        _matches(self.id, _UNIT_ID, "unit.id")
        _text(self.title, "unit.title", 200)
        _one_of(self.kind, UNIT_KINDS, "unit.kind")
        _matches(self.slug, _SLUG, "unit.slug")
        for other in self.depends_on:
            _matches(other, _UNIT_ID, "unit.depends_on[]")
            if other == self.id:
                raise Malformed("a unit does not depend on itself")
        for path in self.files:
            _text(path, "unit.files[]", 256)
        for line in self.done_when:
            _text(line, "unit.done_when[]", 512)


def check_plan_order(specs: tuple[UnitSpec, ...]) -> None:
    """A plan's units depend only on units that come before them (a smaller id), so the first queued unit always has
    its dependencies merged already and a plan can never wait on itself. Cycles and backward dependencies are refused."""
    ids = [spec.id for spec in specs]
    if len(set(ids)) != len(ids):
        raise Malformed("unit ids are unique")
    for spec in specs:
        for other in spec.depends_on:
            if other not in ids:
                raise Malformed(f"unit {spec.id} depends on {other}, which is not in the plan")
            if int(other[1:]) >= int(spec.id[1:]):
                raise Malformed(f"unit {spec.id} depends on {other}, which does not come before it")


@dataclass(frozen=True)
class PullRequest:
    number: int
    url: str
    head: str  # the head sha the factory last saw
    draft: bool
    merged_sha: str | None

    def __post_init__(self):
        if isinstance(self.number, bool) or not isinstance(self.number, int) or self.number <= 0:
            raise Malformed("pr.number is a positive whole number")
        _text(self.url, "pr.url", 512)
        _matches(self.head, _SHA, "pr.head")
        if self.merged_sha is not None:
            _matches(self.merged_sha, _SHA, "pr.merged_sha")


@dataclass(frozen=True)
class Unit:
    spec: UnitSpec
    state: str
    branch: str
    pr: PullRequest | None
    ci_red_count: int
    not_ready_count: int
    verify_failed_count: int
    merge_failed_count: int
    stage_failures: int  # runs of the current state that ended without a result, but for the `machine.uncounted` ones; reset when the state changes
    resume_to: str | None  # the state to go back to from `failed`
    state_since: float  # when the unit entered its state; a stage run counts for this state only from then on
    started_at: float | None
    finished_at: float | None

    def __post_init__(self):
        _one_of(self.state, UNIT_STATES, "unit.state")
        _text(self.branch, "unit.branch", 200)
        _time(self.state_since, "unit.state_since")
        for name in ("ci_red_count", "not_ready_count", "verify_failed_count", "merge_failed_count", "stage_failures"):
            value = getattr(self, name)
            if isinstance(value, bool) or not isinstance(value, int) or value < 0:
                raise Malformed(f"unit.{name} is a count")
        if self.resume_to is not None:
            _one_of(self.resume_to, UNIT_STATES, "unit.resume_to")
        for name in ("started_at", "finished_at"):
            if getattr(self, name) is not None:
                _time(getattr(self, name), f"unit.{name}")


@dataclass(frozen=True)
class Attention:
    """Why the factory stopped on a request, and what a person can do."""

    reason: str
    detail: str  # one redacted line
    since: float
    unit_id: str | None  # never set on a QA run's
    resume_to: str  # the request state, or the QA state, `resume` returns to; whose it is, the owner (`Request`, `QaRun`) checks
    actions: tuple[str, ...]

    def __post_init__(self):
        _one_of(self.reason, ATTENTION_REASONS, "attention.reason")
        _text(self.detail, "attention.detail", 512)
        _time(self.since, "attention.since")
        if self.unit_id is not None:
            _matches(self.unit_id, _UNIT_ID, "attention.unit_id")
        _one_of(self.resume_to, (*REQUEST_STATES, *(state for state in QA_STATES if state not in REQUEST_STATES)), "attention.resume_to")
        for action in self.actions:
            _one_of(action, ATTENTION_ACTIONS, "attention.actions[]")


@dataclass(frozen=True)
class Event:
    """What happened, when, and who caused it. `data` is small JSON (ids, hashes, counts), never issue text."""

    at: float
    kind: str
    who: str  # `person:<login>`, `person:page`, `factory`, `role:<name>`, `github`, `clock`
    unit_id: str | None
    data: dict[str, Any]

    def __post_init__(self):
        _time(self.at, "event.at")
        _one_of(self.kind, EVENT_KINDS, "event.kind")
        _text(self.who, "event.who", 160)
        head, _, rest = self.who.partition(":")
        _one_of(head, WHO_KINDS, "event.who")
        if head == "role" and rest not in ROLES:
            raise Malformed("event.who role:<name> names a kit role")
        if head == "person" and not rest:
            raise Malformed("event.who person:<login> names who")
        if head in ("factory", "github", "clock") and rest:
            raise Malformed(f"event.who {head} stands alone")
        if self.unit_id is not None:
            _matches(self.unit_id, _UNIT_ID, "event.unit_id")
        if not isinstance(self.data, dict) or len(repr(self.data)) > MAX_TEXT:
            raise Malformed("event.data is a small object")


@dataclass(frozen=True)
class Request:
    """One request, with its units, stage runs and events. The aggregate `machine.apply` moves."""

    id: str
    source: Source
    title: str  # the title as last read, for the list; stages read `frozen` or `input`
    state: str
    created_at: float
    updated_at: float
    folder: str  # the request's folder, relative to the factory's data folder
    input: FrozenInput | None  # the snapshot intake was run on
    plan_units: tuple[UnitSpec, ...]  # what ahk-delivery proposed; becomes `units` at approval
    plan_hash: str | None
    approval: Approval | None
    frozen: FrozenInput | None  # the snapshot taken at approval; the one later stages read
    edited_after_approval: bool  # the issue text changed after approval: flagged, never followed
    units: tuple[Unit, ...]
    runs: tuple[StageRun, ...]
    events: tuple[Event, ...]
    attention: Attention | None
    plan_not_ready_count: int
    stage_failures: int  # like a unit's, for the request-level states
    resume_to: str | None  # the state `needs_attention` came from
    # When the request entered its state; a stage run counts only from then on. `apply` sets it on a change of state (not
    # on a stop and a resume to the same state) and when the text changes before the approval, whatever the state.
    state_since: float

    def __post_init__(self):
        _matches(self.id, _REQUEST_ID, "request.id")
        _text(self.title, "request.title", 512)
        _one_of(self.state, REQUEST_STATES, "request.state")
        _time(self.created_at, "request.created_at")
        _time(self.updated_at, "request.updated_at")
        _time(self.state_since, "request.state_since")
        _text(self.folder, "request.folder", 256)
        if len(self.plan_units) > MAX_UNITS or len(self.units) > MAX_UNITS:
            raise Malformed(f"at most {MAX_UNITS} units")
        check_plan_order(self.plan_units)
        check_plan_order(tuple(unit.spec for unit in self.units))
        if self.plan_hash is not None:
            _matches(self.plan_hash, _SHA256, "request.plan_hash")
        if (self.state == "needs_attention") != (self.attention is not None):
            raise Malformed("needs_attention and attention go together")
        if self.attention is not None:
            _one_of(self.attention.resume_to, REQUEST_STATES, "request.attention.resume_to")
        for name in ("plan_not_ready_count", "stage_failures"):
            value = getattr(self, name)
            if isinstance(value, bool) or not isinstance(value, int) or value < 0:
                raise Malformed(f"request.{name} is a count")
        if self.resume_to is not None:
            _one_of(self.resume_to, REQUEST_STATES, "request.resume_to")

    def unit(self, unit_id: str) -> Unit:
        for unit in self.units:
            if unit.spec.id == unit_id:
                return unit
        raise Malformed(f"no unit {unit_id} in request {self.id}")


# --- a QA run and its parts ------------------------------------------------------------------------------------------


@dataclass(frozen=True)
class QaSource:
    """What a QA run is of and what started it: a pull request opened for review, the QA label on one, a new tag, or the
    page's form. Exactly one of `pr_number`, `tag` and `ref` names the target."""

    kind: str
    repo: str
    pr_number: int | None  # the pull request, for `pull_request` and `label`, and for a page target that named one
    tag: str | None  # the tag's name, for `tag` and for a page target that named one
    ref: str | None  # the branch or commit a page target named, as given
    url: str  # the pull request's, or the commit's on GitHub
    created_by: str  # the author (`pull_request`), the maintainer who set the label (`label`), `github` for a tag, `page` for the form
    trigger_event_id: int | None  # the timeline event (`label`; `pull_request` when it was made ready or reopened); None otherwise
    # `qa:<repo>:pull:<n>:<event id or open>`, `qa:<repo>:label:<n>:<event id>`, `qa:<repo>:tag:<name>` or `qa:<repo>:page:<action id>`.
    # The run's id is made from it, so the same origin makes one run only.
    origin: str

    def __post_init__(self):
        _one_of(self.kind, QA_SOURCE_KINDS, "source.kind")
        _matches(self.repo, _REPO, "source.repo")
        if self.pr_number is not None and (isinstance(self.pr_number, bool) or not isinstance(self.pr_number, int) or self.pr_number <= 0):
            raise Malformed("source.pr_number is a positive whole number")
        for name in ("tag", "ref"):
            if getattr(self, name) is not None:
                check_qa_target(getattr(self, name))
        if sum(value is not None for value in (self.pr_number, self.tag, self.ref)) != 1:
            raise Malformed("a QA source names one target: a pull request, a tag, or a branch or commit")
        if (self.kind in ("pull_request", "label") and self.pr_number is None) or (self.kind == "tag" and self.tag is None):
            raise Malformed(f"a {self.kind} source names a {'tag' if self.kind == 'tag' else 'pull request'}")
        _text(self.url, "source.url", 512)
        _text(self.created_by, "source.created_by", 128)
        if self.trigger_event_id is not None and (isinstance(self.trigger_event_id, bool) or not isinstance(self.trigger_event_id, int)):
            raise Malformed("source.trigger_event_id is a whole number")
        _text(self.origin, "source.origin", 512)
        if not self.origin.startswith(f"qa:{self.repo}:"):
            raise Malformed("source.origin begins with qa:<repo>:")


@dataclass(frozen=True)
class QaVerdict:
    """What one stage's report said: its verdict and its second line."""

    stage: str
    verdict: str
    summary: str  # the report's second line, cut to 200 characters

    def __post_init__(self):
        _one_of(self.stage, QA_STAGES, "verdict.stage")
        _one_of(self.verdict, QA_VERDICTS, "verdict.verdict")
        _text(self.summary, "verdict.summary", 200)


@dataclass(frozen=True)
class QaWait:
    """Why a due stage of a QA run was not started, written by the resident process when it decides so and taken off when the
    stage starts. `since` is when the reason was first written; the same reason in the next rounds leaves it as it is."""

    stage: str
    reason: str
    since: float

    def __post_init__(self):
        _one_of(self.stage, QA_STAGES, "wait.stage")
        _one_of(self.reason, QA_WAIT_REASONS, "wait.reason")
        _time(self.since, "wait.since")


@dataclass(frozen=True)
class QaRun:
    """One QA run: one target, one head, five stage runs in two phases, and a report. `machine.apply_qa` moves it.

    Pinned to `head`: a push to the pull request after it changes nothing here; a new head is a new run, which a person asks
    for with the QA label. Shares `StageRun`, `Event` and `Attention` with the requests, and the fields `machine.Tracked` names.
    """

    id: str  # `qa-<12 hex>`, the sha256 of `source.origin`
    source: QaSource
    head: str  # the commit that is checked
    base: str | None  # what the diff is against: the merge base with the default branch, or the nearest earlier tag; None without one
    title: str  # one redacted line for the list: the pull request's title as read, the tag's name, or the page's target
    state: str
    created_at: float
    updated_at: float
    folder: str  # `qa/<run id>`, where the roles write, relative to the factory's data folder; the factory's own files are under `record/qa/<run id>/`
    recipe: bool | None  # whether the default branch had `.factory/qa.md` when the worktree was made; None before that
    runs: tuple[StageRun, ...]
    events: tuple[Event, ...]
    verdicts: tuple[QaVerdict, ...]  # one per stage whose last run left its report in form, in board order: written as the run ends, replaced as the phase closes
    verdict: str | None  # the whole run's: READY only when all five are; set when the run is reported
    attention: Attention | None
    stage_failures: int  # like a request's
    resume_to: str | None  # the QA state `needs_attention` came from
    state_since: float  # when the run entered its state; a stage run counts only from then on
    waits: tuple[QaWait, ...] = ()  # why each due stage is not started yet, one per stage; a file from before them is read with none

    def __post_init__(self):
        _matches(self.id, _QA_RUN_ID, "qa.id")
        _matches(self.head, _SHA, "qa.head")
        if self.base is not None:
            _matches(self.base, _SHA, "qa.base")
        _text(self.title, "qa.title", 512)
        _one_of(self.state, QA_STATES, "qa.state")
        _time(self.created_at, "qa.created_at")
        _time(self.updated_at, "qa.updated_at")
        _time(self.state_since, "qa.state_since")
        _text(self.folder, "qa.folder", 256)
        if self.recipe is not None and not isinstance(self.recipe, bool):
            raise Malformed("qa.recipe is true, false or null")
        for run in self.runs:
            if not STAGES[run.stage]["qa"]:
                raise Malformed(f"qa.runs[] are of the QA stages, not {run.stage}")
        for event in self.events:
            if event.unit_id is not None:
                raise Malformed("qa.events[] name no unit")
        stages = [one.stage for one in self.verdicts]
        if len(set(stages)) != len(stages):
            raise Malformed("qa.verdicts holds one verdict per stage")
        if self.verdict is not None:
            _one_of(self.verdict, QA_VERDICTS, "qa.verdict")
        if (self.state == "needs_attention") != (self.attention is not None):
            raise Malformed("needs_attention and attention go together")
        if self.attention is not None:
            _one_of(self.attention.resume_to, QA_STATES, "qa.attention.resume_to")
            if self.attention.unit_id is not None:
                raise Malformed("qa.attention names no unit")
        if isinstance(self.stage_failures, bool) or not isinstance(self.stage_failures, int) or self.stage_failures < 0:
            raise Malformed("qa.stage_failures is a count")
        if self.resume_to is not None:
            _one_of(self.resume_to, QA_STATES, "qa.resume_to")
        waiting = [one.stage for one in self.waits]
        if len(set(waiting)) != len(waiting):
            raise Malformed("qa.waits holds one reason per stage")

    def verdict_of(self, stage: str) -> QaVerdict | None:
        for one in self.verdicts:
            if one.stage == stage:
                return one
        return None


# --- the person's actions and the factory's status -------------------------------------------------------------------


@dataclass(frozen=True)
class Action:
    """One thing the person asked for on the page, written by the backend as a file the resident process picks up."""

    id: str  # `act-<12 hex>`
    kind: str
    at: float
    by: str  # the dashboard owner's id from the signed principal
    request_id: str | None  # None for `create`, `settings` and the QA kinds
    # `create`: title, body, repo; `settings`: the fields that change; `approve`: plan_hash, of the plan the page was
    # showing; `resume` and `cancel`: {}; `qa_create`: target; `qa_cancel` and `qa_resume`: {}
    data: dict[str, Any]
    qa_run_id: str | None = None  # for `qa_cancel` and `qa_resume`; never together with `request_id`

    def __post_init__(self):
        _matches(self.id, re.compile(r"act-[0-9a-f]{12}\Z"), "action.id")
        _one_of(self.kind, ACTION_KINDS, "action.kind")
        _time(self.at, "action.at")
        _text(self.by, "action.by", 128)
        if self.request_id is not None:
            _matches(self.request_id, _REQUEST_ID, "action.request_id")
        if self.qa_run_id is not None:
            _matches(self.qa_run_id, _QA_RUN_ID, "action.qa_run_id")
        if (self.kind in ("approve", "resume", "cancel")) != (self.request_id is not None):
            raise Malformed("approve, resume and cancel name a request; the other kinds do not")
        if (self.kind in ("qa_cancel", "qa_resume")) != (self.qa_run_id is not None):
            raise Malformed("qa_cancel and qa_resume name a QA run; the other kinds do not")
        if not isinstance(self.data, dict):
            raise Malformed("action.data is an object")
        if self.kind == "qa_create":
            if set(self.data) != {"target"}:
                raise Malformed("qa_create.data is {target}")
            check_qa_target(self.data["target"])
        if self.kind == "create":
            for key in ("title", "body"):
                _text(self.data.get(key), f"create.{key}", 512 if key == "title" else 65536)
            if not self.data["title"].strip():
                raise Malformed("create.title is not empty")
            if "repo" in self.data:
                _matches(self.data["repo"], _REPO, "create.repo")
        if self.kind == "approve":
            _matches(self.data.get("plan_hash"), _SHA256, "approve.plan_hash")


@dataclass(frozen=True)
class Outcome:
    """What became of an action, written by the resident process for the page to show."""

    action_id: str
    at: float
    ok: bool
    request_id: str | None
    code: str  # a short name from `OUTCOME_CODES`, which the page has words for
    qa_run_id: str | None = None  # the QA run the action was of, or `qa_create` made; never together with `request_id`

    def __post_init__(self):
        _matches(self.action_id, re.compile(r"act-[0-9a-f]{12}\Z"), "outcome.action_id")
        _time(self.at, "outcome.at")
        if self.request_id is not None:
            _matches(self.request_id, _REQUEST_ID, "outcome.request_id")
        if self.qa_run_id is not None:
            _matches(self.qa_run_id, _QA_RUN_ID, "outcome.qa_run_id")
        if self.request_id is not None and self.qa_run_id is not None:
            raise Malformed("an outcome is of a request or of a QA run, not both")
        _matches(self.code, re.compile(r"[a-z][a-z0-9_]{0,63}\Z"), "outcome.code")


@dataclass(frozen=True)
class FactoryStatus:
    """What the resident process last said about itself, for the status page."""

    alive: bool  # a resident process holds the lease and ticked lately
    pid: int | None
    version: str
    last_tick: float | None
    gateway_reachable: bool | None  # `kirocrew spawn list` answered; None before the first try
    approval_mode: str  # `agent.approval_mode` as read: the tool approvals after a run started; the factory never changes it
    start_with: str | None  # one of `START_WAYS`: how the resident process that wrote this starts the roles. None in a record from before it said so
    launched_by: str | None  # one of `LAUNCHERS`: who started the resident process that wrote this. None in a record from before it said so
    unattended_possible: bool | None  # None while unknown; False once a run waited for its start approval or the tool mode asks
    token_source: str  # where the GitHub token came from
    github_writes_last_hour: int
    default_branch_protected: bool | None  # a required check on the default branch was found
    github_default_branch: str | None  # as GitHub named it last; `Settings.default_branch` has to be the same. None before the first answer
    warnings: tuple[str, ...]  # short codes from `WARNINGS`, which the page has words for
    inbox_pending: int

    def __post_init__(self):
        if self.pid is not None and (isinstance(self.pid, bool) or not isinstance(self.pid, int) or self.pid <= 0):
            raise Malformed("status.pid is a process id")
        _text(self.version, "status.version", 64)
        if self.last_tick is not None:
            _time(self.last_tick, "status.last_tick")
        _text(self.approval_mode, "status.approval_mode", 64)
        if self.start_with is not None:
            _one_of(self.start_with, START_WAYS, "status.start_with")
        if self.launched_by is not None:
            _one_of(self.launched_by, LAUNCHERS, "status.launched_by")
        if self.github_default_branch is not None:
            _text(self.github_default_branch, "status.github_default_branch", 255)
        _one_of(self.token_source, TOKEN_SOURCES, "status.token_source")
        if isinstance(self.github_writes_last_hour, bool) or not isinstance(self.github_writes_last_hour, int) or self.github_writes_last_hour < 0:
            raise Malformed("status.github_writes_last_hour is a count")
        for code in self.warnings:
            _matches(code, re.compile(r"[a-z][a-z0-9_]{0,63}\Z"), "status.warnings[]")
        if isinstance(self.inbox_pending, bool) or not isinstance(self.inbox_pending, int) or self.inbox_pending < 0:
            raise Malformed("status.inbox_pending is a count")


@dataclass(frozen=True)
class Cost:
    """What a request's stage runs cost so far, in the units `backend/spend.py` keeps apart."""

    cost: float  # US dollars Kiro Crew wrote down
    estimated: float  # dollars worked out from tokens for rows written with no amount
    credits: float
    turns: int
    unpriced: int
    runs_counted: int  # runs that are over, whose rows were found and whose days' usage files were all read whole
    runs_pending: int  # runs that are not over: what they have written so far is in the amount

    def __post_init__(self):
        for name in ("cost", "estimated", "credits"):
            value = getattr(self, name)
            if isinstance(value, bool) or not isinstance(value, (int, float)) or value < 0:
                raise Malformed(f"cost.{name} is an amount")
        for name in ("turns", "unpriced", "runs_counted", "runs_pending"):
            value = getattr(self, name)
            if isinstance(value, bool) or not isinstance(value, int) or value < 0:
                raise Malformed(f"cost.{name} is a count")


# --- the answers of the factory routes --------------------------------------------------------------------------------
# `backend/factory/api.py` (part 1) builds these; the page (part 5) reads them. `now` is ISO 8601 UTC like the other routes.


@dataclass(frozen=True)
class Current:
    """What the factory is doing on a request right now: the stages of its state, the units in flight, the mirror label."""

    stages: tuple[str, ...]  # `machine.stages_of(request)`, stage names only
    unit_id: str | None  # the first of `unit_ids`, for pages from before there could be several
    unit_ids: tuple[str, ...]  # `machine.units_in_flight(request)`, in id order
    label: str  # `Labels.of_state(request.state)`

    def __post_init__(self):
        for stage in self.stages:
            _one_of(stage, tuple(STAGES), "current.stages[]")
        if self.unit_id is not None:
            _matches(self.unit_id, _UNIT_ID, "current.unit_id")
        for unit_id in self.unit_ids:
            _matches(unit_id, _UNIT_ID, "current.unit_ids[]")
        if self.unit_id != (self.unit_ids[0] if self.unit_ids else None):
            raise Malformed("current.unit_id is the first of current.unit_ids")
        _matches(self.label, _LABEL, "current.label")


@dataclass(frozen=True)
class RequestRow:
    """One line of the request list."""

    request: Request
    cost: Cost
    current: Current


@dataclass(frozen=True)
class RequestList:
    """GET /api/factory/requests"""

    now: str
    requests: tuple[RequestRow, ...]


@dataclass(frozen=True)
class RequestDetail:
    """GET /api/factory/requests/detail?id="""

    now: str
    request: Request
    folder_path: str  # where `request.folder` is on this machine; see `StageRun.outputs`
    cost: Cost
    current: Current
    outcomes: tuple[Outcome, ...]  # of the person's actions on this request, newest first


TEXTS = ("plan", "input")  # what a `RequestText` can be of
TEXT_STATUSES = (
    "recorded",  # `parts` is the text the request records: it was checked against the recorded hash
    "changed",  # what is on disk is another text than the recorded one, or a part of it is missing; it is not shown
    "unreadable",  # too large, not UTF-8, or not to be opened; it is not shown
    "none",  # the request has no such text yet
)


@dataclass(frozen=True)
class RequestText:
    """GET /api/factory/requests/text?id=&of=: the whole plan a person approves, or the text the request was made with."""

    id: str
    of: str
    status: str
    hash: str | None  # of the text in `parts`, None without one; of a plan, it is the `plan_hash` its approval carries
    parts: dict[str, str]  # a plan: its files by name, in reading order; an input: `title` and `body`; {} unless `recorded`

    def __post_init__(self):
        _matches(self.id, _REQUEST_ID, "text.id")
        _one_of(self.of, TEXTS, "text.of")
        _one_of(self.status, TEXT_STATUSES, "text.status")
        if self.hash is not None:
            _matches(self.hash, _SHA256, "text.hash")
        if not (self.status == "recorded") == (self.hash is not None) == bool(self.parts):
            raise Malformed("a text has its hash and its parts when it is the recorded one, and neither otherwise")


@dataclass(frozen=True)
class QaStage:
    """One of the five stages of a QA run as the page shows it (`api._board`): where it stands, its verdict once its report met its
    form, its last run's attempt, status and times, and for a due stage the resident process did not start, why and since when."""

    stage: str
    state: str
    verdict: str | None
    attempt: int  # how many runs of the stage are on record; 0 before the first
    status: str | None  # the last run's `StageRun.status`, None before the first
    started_at: float | None  # of the last run
    ended_at: float | None
    waiting: str | None  # one of QA_WAIT_REASONS while `state` is `waiting` and the resident process wrote one; None otherwise
    waiting_since: float | None

    def __post_init__(self):
        _one_of(self.stage, QA_STAGES, "stage.stage")
        _one_of(self.state, QA_STAGE_STATES, "stage.state")
        if self.verdict is not None:
            _one_of(self.verdict, QA_VERDICTS, "stage.verdict")
        if isinstance(self.attempt, bool) or not isinstance(self.attempt, int) or self.attempt < 0:
            raise Malformed("stage.attempt is a count")
        if self.status is not None:
            _one_of(self.status, RUN_STATUSES, "stage.status")
        if (self.attempt == 0) != (self.status is None) or (self.status is None) != (self.started_at is None):
            raise Malformed("a stage has its last run's status and start from its first run on, and neither before")
        if self.started_at is not None:
            _time(self.started_at, "stage.started_at")
        if self.ended_at is not None:
            _time(self.ended_at, "stage.ended_at")
        if self.waiting is not None:
            _one_of(self.waiting, QA_WAIT_REASONS, "stage.waiting")
        if (self.waiting is None) != (self.waiting_since is None):
            raise Malformed("a reason to wait comes with its time, and neither otherwise")
        if self.waiting is not None and self.state != "waiting":
            raise Malformed("only a waiting stage has a reason to wait")
        if self.waiting_since is not None:
            _time(self.waiting_since, "stage.waiting_since")


@dataclass(frozen=True)
class QaRow:
    """One line of the QA list: the run, what it cost, the stages its state runs now, and where each of the five stands."""

    run: QaRun
    cost: Cost
    stages: tuple[str, ...]  # `machine.stages_of(run)`, stage names only
    board: tuple[QaStage, ...]  # the five stages in board order (`api._board`)

    def __post_init__(self):
        for stage in self.stages:
            _one_of(stage, QA_STAGES, "row.stages[]")
        _board(self.board, "row.board")


@dataclass(frozen=True)
class QaList:
    """GET /api/factory/qa"""

    now: str
    runs: tuple[QaRow, ...]


@dataclass(frozen=True)
class QaDetail:
    """GET /api/factory/qa/detail?id="""

    now: str
    run: QaRun
    folder_path: str  # where `run.folder` is on this machine
    cost: Cost
    stages: tuple[str, ...]  # as in `QaRow`
    has_report: bool  # the composed report is on disk: `GET /api/factory/qa/text?of=report` has it
    outcomes: tuple[Outcome, ...]  # of the person's actions on this run, newest first
    report: str | None  # `mirror.json`'s `report`: one of QA_REPORT_STATES while the report of a tag's run is sent, or null
    report_error: str | None  # with `failed`: what GitHub answered the last time, redacted
    board: tuple[QaStage, ...]  # as in `QaRow`

    def __post_init__(self):
        for stage in self.stages:
            _one_of(stage, QA_STAGES, "detail.stages[]")
        if self.report is not None:
            _one_of(self.report, QA_REPORT_STATES, "detail.report")
        if self.report_error is not None:
            _text(self.report_error, "detail.report_error")
        _board(self.board, "detail.board")


def _board(board: tuple[QaStage, ...], where: str) -> None:
    """The five stages, each once, in board order."""
    if tuple(one.stage for one in board) != QA_STAGES:
        raise Malformed(f"{where} has the five QA stages in board order")


QA_TEXTS = ("report", "pr")  # what a `QaText` can be of: the composed report, or the pull request's title and body (a tag's message)


@dataclass(frozen=True)
class QaText:
    """GET /api/factory/qa/text?id=&of=: the whole report, or the text of the pull request or tag the run is of, as the factory
    kept it, with its hidden characters marked."""

    id: str
    of: str
    status: str  # `recorded`, `unreadable` or `none`, never `changed`: these are the factory's own copies, compared with nothing
    parts: dict[str, str]  # a report: `report`; a pull request: `title` and `body`; a tag: `message`; {} unless `recorded`

    def __post_init__(self):
        _matches(self.id, _QA_RUN_ID, "text.id")
        _one_of(self.of, QA_TEXTS, "text.of")
        _one_of(self.status, ("recorded", "unreadable", "none"), "text.status")
        if (self.status == "recorded") != bool(self.parts):
            raise Malformed("a text has its parts when it is recorded, and none otherwise")


@dataclass(frozen=True)
class QaBody:
    """POST /api/factory/qa: the body. `target` as `check_qa_target` takes it."""

    target: str

    def __post_init__(self):
        check_qa_target(self.target)


@dataclass(frozen=True)
class ActionAccepted:
    """The answer to every POST that posts an action: the action as the inbox holds it. The outcome comes later."""

    action: Action


@dataclass(frozen=True)
class ActionList:
    """GET /api/factory/actions"""

    pending: tuple[Action, ...]
    settled: tuple[Outcome, ...]


@dataclass(frozen=True)
class FactoryError:
    """Every refusal, like the other routes: a short code the page has words for, and a message."""

    error: str
    message: str

    def __post_init__(self):
        _matches(self.error, re.compile(r"[a-z][a-z0-9_]{0,63}\Z"), "error.error")
        _text(self.message, "error.message", 512)


@dataclass(frozen=True)
class FactoryState:
    """The whole state file. The resident process writes it whole; everyone else reads it."""

    version: int
    revision: int  # grows by one with every save; a save with another revision is refused
    settings: Settings
    requests: tuple[Request, ...]
    status: FactoryStatus
    cursor: dict[str, Any]  # where the GitHub poll got to (times, event ids), the resident process's own
    qa_runs: tuple[QaRun, ...] = ()  # the QA runs; a file from before them is read with none (`disk_store`)

    def __post_init__(self):
        if self.version != SCHEMA_VERSION:
            raise Malformed(f"version is {SCHEMA_VERSION}")
        if isinstance(self.revision, bool) or not isinstance(self.revision, int) or self.revision < 0:
            raise Malformed("revision is a count")
        ids = [request.id for request in self.requests]
        if len(set(ids)) != len(ids):
            raise Malformed("request ids are unique")
        qa_ids = [run.id for run in self.qa_runs]
        if len(set(qa_ids)) != len(qa_ids):
            raise Malformed("QA run ids are unique")
        if not isinstance(self.cursor, dict):
            raise Malformed("cursor is an object")


# --- JSON -----------------------------------------------------------------------------------------------------------


def to_json(value: Any) -> Any:
    """A dataclass, tuple, dict or scalar as plain JSON data."""
    if dataclasses.is_dataclass(value) and not isinstance(value, type):
        return {one.name: to_json(getattr(value, one.name)) for one in dataclasses.fields(value)}
    if isinstance(value, (list, tuple)):
        return [to_json(item) for item in value]
    if isinstance(value, dict):
        return {str(key): to_json(item) for key, item in value.items()}
    if value is None or isinstance(value, (str, int, float, bool)):
        return value
    raise Malformed(f"{type(value).__name__} has no JSON")


@functools.cache
def _hints(kind: type) -> dict[str, Any]:
    """The fields of a dataclass and their types. Worked out once: a state of 50 requests holds some 1,800 objects of
    20 types, and working it out for each of them was most of the time a read took."""
    hints = typing.get_type_hints(kind)
    return {one.name: hints[one.name] for one in dataclasses.fields(kind)}


def from_json(kind: Any, data: Any, where: str = "") -> Any:
    """`data` read as `kind`, strictly: every key once, no key more, every value of its type."""
    where = where or getattr(kind, "__name__", str(kind))
    if dataclasses.is_dataclass(kind):
        if not isinstance(data, dict):
            raise Malformed(f"{where} is an object")
        hints = _hints(kind)
        extra = set(data) - set(hints)
        missing = [name for name in hints if name not in data]
        if extra or missing:
            raise Malformed(f"{where}: keys {sorted(extra)} unknown, {missing} missing")
        return kind(**{name: from_json(hints[name], data[name], f"{where}.{name}") for name in hints})
    origin, args = typing.get_origin(kind), typing.get_args(kind)
    if origin in (types.UnionType, typing.Union):
        if data is None and type(None) in args:
            return None
        inner = [arg for arg in args if arg is not type(None)]
        if len(inner) != 1:
            raise Malformed(f"{where}: unsupported union")
        return from_json(inner[0], data, where)
    if origin is tuple:
        if not isinstance(data, list):
            raise Malformed(f"{where} is a list")
        return tuple(from_json(args[0], item, f"{where}[{at}]") for at, item in enumerate(data))
    if origin is dict:
        if not isinstance(data, dict):
            raise Malformed(f"{where} is an object")
        return {from_json(args[0], key, f"{where} key"): from_json(args[1], item, f"{where}.{key}") for key, item in data.items()}
    if kind is Any:
        return data
    if kind is float:
        if isinstance(data, bool) or not isinstance(data, (int, float)):
            raise Malformed(f"{where} is a number")
        return float(data)
    if kind is int:
        if isinstance(data, bool) or not isinstance(data, int):
            raise Malformed(f"{where} is a whole number")
        return data
    if kind is bool:
        if not isinstance(data, bool):
            raise Malformed(f"{where} is true or false")
        return data
    if kind is str:
        if not isinstance(data, str):
            raise Malformed(f"{where} is text")
        return data
    raise Malformed(f"{where}: unsupported type {kind}")


def empty_state(settings: Settings | None = None) -> FactoryState:
    """The state file before any request: the given or default settings, no request, a status nobody wrote yet."""
    return FactoryState(
        version=SCHEMA_VERSION,
        revision=0,
        settings=settings or Settings(),
        requests=(),
        status=FactoryStatus(
            alive=False,
            pid=None,
            version="",
            last_tick=None,
            gateway_reachable=None,
            approval_mode="",
            start_with=None,
            launched_by=None,
            unattended_possible=None,
            token_source="none",
            github_writes_last_hour=0,
            default_branch_protected=None,
            github_default_branch=None,
            warnings=(),
            inbox_pending=0,
        ),
        cursor={},
        qa_runs=(),
    )
