"""Start the resident process at login, and again when it dies: a launchd job on macOS.

    cd <app>/backend && python3 -m factory.autostart install --data <app>/data --repo owner/name [--start-with app]
    python3 -m factory.autostart status
    python3 -m factory.autostart uninstall

`install` writes `~/Library/LaunchAgents/<LABEL>.plist` and loads it with `launchctl bootstrap gui/<uid>`, in place of
the one that is there; a plist that is there is replaced, and that is said. `--data` must be a folder that exists: `install`
makes `factory/` and `factory/record/` inside it, as the resident process does, and nothing else. The job runs `python3 -m factory.resident` with the `--data`, `--repo` and `--start-with` that
`install` was given, and `--launched-by launchd`, so that the status page says who started the factory. It runs with
the `python3` that ran `install` and with the `PATH` of the shell that did: launchd's own has neither `kirocrew` nor
`git`, `gh` or `node`. `AHK_KIRO_HOME` goes with it when the shell has it. `AHK_FACTORY_GITHUB_TOKEN` does not: a
secret is not written into a plist, and the job runs on the `gh` login unless the person puts the token somewhere else.
What the process says goes to `<data>/factory/record/resident.log`, in the folder that is closed to agents.

KeepAlive with `SuccessfulExit: false`: launchd starts the process again a minute after it ended with anything but 0,
and leaves it alone after a 0. The resident process ends with 0 when Ctrl-C or SIGTERM stopped it, so a person's stop
stays stopped until the next login or the next `install`; with 1 when another process holds the lease, so the job tries
again every minute and takes over when that one ends; with 2 when it cannot start at all, so the log gets one line a
minute until the reason is gone (`status` shows the last exit code). A process that dies, or is killed, is started again.
When launchd ends the process (`bootout`, logout), it gets `EXIT_TIMEOUT` seconds to finish the round it is in.

`status` reads the plist and asks `launchctl print` whether the job is loaded and running. `uninstall` unloads the job,
which ends the process after its round, and deletes the plist. The three are for the person who owns the Mac, in a
terminal: nothing in the app runs them.
"""
from __future__ import annotations

import argparse
import os
import plistlib
import re
import shutil
import subprocess
import sys
import time
from collections.abc import Callable, Mapping
from dataclasses import dataclass
from pathlib import Path
from xml.parsers.expat import ExpatError

from . import runner
from .model import START_WAYS
from .resident import TOOLS
from .store import RECORD
from .worktree import in_place

LABEL = "io.github.sibakeny.agent-harness-kit.factory"
LOG = "resident.log"  # in `record/`, where no role writes
THROTTLE = 60  # seconds launchd waits before it starts the process again
EXIT_TIMEOUT = 600  # seconds launchd gives the process to finish its round when it ends it, before it kills it
GONE_WITHIN = EXIT_TIMEOUT + 30  # how long `install` waits for the job it replaces to be gone
CARRIED = ("AHK_KIRO_HOME",)  # the shell's variables the job gets, besides PATH; never a secret
TOKEN = "AHK_FACTORY_GITHUB_TOKEN"
Run = Callable[[list[str]], tuple[int, str]]  # `launchctl`: the exit status, and what it printed on both streams
Say = Callable[[str], None]


@dataclass(frozen=True)
class Job:
    """One launchd job that starts the resident process for one data folder."""

    label: str
    plist: Path  # ~/Library/LaunchAgents/<label>.plist
    data: Path  # the data folder, absolute
    log: Path
    arguments: tuple[str, ...]  # the program and its arguments
    working_directory: Path  # `<app>/backend`, where `factory` is a package
    environment: dict[str, str]  # PATH, and what `CARRIED` names of the shell's


def job(data: Path, repo: str, start_with: str, home: Path, environ: Mapping[str, str], python: str = sys.executable, label: str = LABEL) -> Job:
    """The job as `install` writes it: the resident process with these arguments, the Python that runs this, and the shell's PATH."""
    data = data.expanduser().resolve()
    arguments = (python, "-m", "factory.resident", "--data", str(data), "--repo", repo, "--start-with", start_with, "--launched-by", "launchd")
    environment = {"PATH": environ.get("PATH", "")} | {name: environ[name] for name in CARRIED if environ.get(name)}
    return Job(label, home / "Library" / "LaunchAgents" / f"{label}.plist", data, data / "factory" / RECORD / LOG, arguments, Path(__file__).resolve().parents[1], environment)


def plist(job: Job) -> bytes:
    """The plist, as launchd reads it."""
    return plistlib.dumps(
        {
            "Label": job.label,
            "ProgramArguments": list(job.arguments),
            "WorkingDirectory": str(job.working_directory),
            "EnvironmentVariables": job.environment,
            "RunAtLoad": True,
            "KeepAlive": {"SuccessfulExit": False},
            "ThrottleInterval": THROTTLE,
            "ExitTimeOut": EXIT_TIMEOUT,
            "StandardOutPath": str(job.log),
            "StandardErrorPath": str(job.log),
        },
        sort_keys=False,
    )


def read(path: Path) -> dict | None:
    """What the plist on disk says, as a dict; None when there is none. One that is not a plist is `ValueError`."""
    try:
        with path.open("rb") as file:
            found = plistlib.load(file)
    except FileNotFoundError:
        return None
    except (ExpatError, plistlib.InvalidFileException) as error:
        raise ValueError(f"{path} is not a plist: {error}") from None
    if not isinstance(found, dict):
        raise ValueError(f"{path} is not a plist of a job")
    return found


def install(job: Job, run: Run, say: Say, uid: int, sleep: Callable[[float], None] = time.sleep) -> int:
    """Write the plist and load the job, in place of the one that is there. 0, or 2 with the reason said."""
    domain = f"gui/{uid}"
    if not job.data.is_dir():  # a mistyped `--data` would get a data folder of its own, with a factory in it that the app never reads
        say(f"cannot install: {job.data} is no folder; the app's data folder is <app>/data")
        return 2
    for folder in (job.data / "factory", job.log.parent):
        if not in_place(folder):
            say(f"cannot install: {folder} is a link, or lies behind one, and the factory writes in the data folder alone")
            return 2
    there = job.plist.exists()  # of an earlier version, or of a job that was taken out with `bootout`: it is replaced, and that is said
    if run(["launchctl", "print", f"{domain}/{job.label}"])[0] == 0:
        code, said = run(["launchctl", "bootout", f"{domain}/{job.label}"])
        if code != 0:
            say(f"cannot install: the job that is there could not be unloaded: {said.strip()}")
            return 2
        # The process gets its round to finish, and the job is gone only then; a bootstrap before that fails.
        for _ in range(GONE_WITHIN):
            if run(["launchctl", "print", f"{domain}/{job.label}"])[0] != 0:
                break
            sleep(1)
        say("the job that was there is unloaded")
    elif there:
        say(f"replacing {job.plist} (its job was not loaded)")
    for folder in (job.data / "factory", job.log.parent):  # the log's folder, before launchd opens the log; as the resident process makes them
        folder.mkdir(mode=0o700, parents=True, exist_ok=True)
    job.plist.parent.mkdir(parents=True, exist_ok=True)
    job.plist.write_bytes(plist(job))
    code, said = run(["launchctl", "bootstrap", domain, str(job.plist)])
    if code != 0:
        say(f"cannot install: launchctl did not load the job ({said.strip()}). The plist is written; try `launchctl bootstrap {domain} {job.plist}` again in a moment")
        return 2
    say(f"installed: {job.label} starts the factory now, at every login, and again a minute after it ended with an error")
    say(f"starts: {' '.join(job.arguments)}")
    say(f"plist: {job.plist}")
    say(f"log: {job.log}")
    say("`python3 -m factory.autostart status` says how it stands, `uninstall` takes it out again")
    return 0


def status(path: Path, label: str, run: Run, say: Say, uid: int) -> int:
    """Whether the job is installed, loaded and running, and where its log is. 0 while the process runs, 1 otherwise."""
    found = read(path)
    if found is None:
        say(f"not installed: there is no {path}")
        say("to install: cd <app>/backend && python3 -m factory.autostart install --data <app>/data --repo owner/name")
        return 1
    say(f"installed: {path}")
    say(f"starts: {' '.join(str(one) for one in found.get('ProgramArguments', ()))}")
    say(f"log: {found.get('StandardErrorPath', '(none)')}")
    code, said = run(["launchctl", "print", f"gui/{uid}/{label}"])
    if code != 0:
        say(f"not loaded: launchd does not have the job just now. It is loaded at login; `launchctl bootstrap gui/{uid} {path}` loads it now")
        return 1
    pid = re.search(r"^\s*pid = (\d+)", said, re.MULTILINE)
    state = re.search(r"^\s*state = (.+?)\s*$", said, re.MULTILINE)
    last = re.search(r"^\s*last exit code = (.+?)\s*$", said, re.MULTILINE)
    if pid:
        say(f"running: pid {pid.group(1)}")
        return 0
    say(f"loaded, not running: state {state.group(1) if state else 'unknown'}, last exit code {last.group(1) if last else 'unknown'}. The log says why")
    return 1


def uninstall(path: Path, label: str, run: Run, say: Say, uid: int) -> int:
    """Unload the job, which ends the process after its round, and delete the plist. 0, or 1 when there was nothing."""
    code, said = run(["launchctl", "bootout", f"gui/{uid}/{label}"])
    if code == 0:
        say("unloaded: the factory process ends after the round it is in, and is not started again")
    else:
        say(f"launchd had no job to unload ({said.strip() or 'no reason given'})")
    try:
        path.unlink()
    except FileNotFoundError:
        say(f"there was no {path}")
        return 0 if code == 0 else 1
    say(f"deleted: {path}")
    return 0


def _launchctl(argv: list[str]) -> tuple[int, str]:
    ended = subprocess.run(argv, capture_output=True, text=True, timeout=120, check=False)
    return ended.returncode, ended.stdout + ended.stderr


def main(argv: list[str] | None = None, run: Run | None = None, environ: Mapping[str, str] | None = None, home: Path | None = None, say: Say = print,
         sleep: Callable[[float], None] = time.sleep) -> int:
    parser = argparse.ArgumentParser(prog="python3 -m factory.autostart", description="Start the software factory's resident process at login, with launchd (macOS).")
    verbs = parser.add_subparsers(dest="verb", required=True)
    one = verbs.add_parser("install", help="write the launchd job and load it, in place of the one that is there")
    one.add_argument("--data", required=True, type=Path, help="the app's data folder, such as <app>/data")
    one.add_argument("--repo", required=True, help="the GitHub repository the factory works on: owner/name")
    one.add_argument("--start-with", choices=START_WAYS, default="cli", help="who starts the roles: the kirocrew command (cli, the default), or the app's backend")
    verbs.add_parser("status", help="whether the job is installed, loaded and running, and where its log is")
    verbs.add_parser("uninstall", help="unload the job, which ends the process after its round, and delete the plist")
    args = parser.parse_args(argv)
    environ = os.environ if environ is None else environ
    home = Path.home() if home is None else home
    run = _launchctl if run is None else run
    path, uid = home / "Library" / "LaunchAgents" / f"{LABEL}.plist", os.getuid()
    try:
        if args.verb == "status":
            return status(path, LABEL, run, say, uid)
        if args.verb == "uninstall":
            return uninstall(path, LABEL, run, say, uid)
        if runner.inside_a_session(environ):
            say("run this from a terminal, not from inside an agent session: the job would keep that session's environment")
            return 2
        missing = [name for name in TOOLS if shutil.which(name, path=environ.get("PATH", "")) is None]
        if missing:
            say(f"cannot install: not found on this shell's PATH: {', '.join(missing)}. The job keeps this PATH, and the factory would end the same way at every start")
            return 2
        if environ.get(TOKEN):
            say(f"{TOKEN} is set in this shell and is not written into the job: a secret does not go into a plist. The job runs on the gh login")
        return install(job(args.data, args.repo, args.start_with, home, environ), run, say, uid, sleep)
    except FileNotFoundError as error:
        if error.filename == "launchctl" or "launchctl" in str(error):
            say("launchctl is not on this machine: this is for macOS. On Linux, set up the systemd service in docs/running-the-factory.md")
            return 2
        raise
    except ValueError as error:
        say(f"cannot go on: {error}")
        return 2


if __name__ == "__main__":
    sys.exit(main())
