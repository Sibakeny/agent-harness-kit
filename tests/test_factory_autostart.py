"""The launchd job that starts the resident process at login: what `factory.autostart` writes, and what it asks `launchctl`.

`launchctl` is never the real one here: CI runs on Linux, and a test on a Mac must not touch the person's jobs. `Launchctl`
below answers like it, and remembers what it was asked.
"""
from __future__ import annotations

import io
import os
import plistlib
import sys
import tempfile
import unittest
from pathlib import Path
from unittest import mock

import backend_path  # noqa: F401

from factory import autostart, resident
from factory.autostart import LABEL
from factory.store import RECORD

REPO = "example-org/example-app"
UID = os.getuid()

# What `launchctl print gui/<uid>/<label>` says of a loaded job, shortened; `pid` is there only while the process runs.
PRINTED = """gui/{uid}/{label} = {{
\tactive count = 1
\tpath = {plist}
\ttype = LaunchAgent
\tstate = {state}
\tprogram = /usr/local/bin/python3
{pid}\tlast exit code = {last}
}}
"""


class Launchctl:
    """A `launchctl` of one job: loaded or not, running or not, and what it was asked."""

    def __init__(self, loaded: bool = False, pid: int | None = None, last: str = "(never exited)", bootstrap_fails: str | None = None, rounds: int = 0):
        self.loaded, self.pid, self.last, self.bootstrap_fails, self.rounds = loaded, pid, last, bootstrap_fails, rounds
        self.calls: list[list[str]] = []
        self.plist: str | None = None

    def __call__(self, argv: list[str]) -> tuple[int, str]:
        self.calls.append(argv)
        verb, target = argv[1], argv[2]
        if verb == "print":
            if not self.loaded:
                return 113, f"Could not find service \"{target.rpartition('/')[2]}\" in domain for port\n"
            if self.rounds:  # the process still finishes its round after a bootout
                self.rounds -= 1
                if not self.rounds:
                    self.loaded = False
            pid = f"\tpid = {self.pid}\n" if self.pid else ""
            return 0, PRINTED.format(uid=UID, label=LABEL, plist=self.plist, state="running" if self.pid else "not running", pid=pid, last=self.last)
        if verb == "bootout":
            if not self.loaded:
                return 3, "Boot-out failed: 3: No such process\n"
            if not self.rounds:
                self.loaded = False
            self.pid = None
            return 0, ""
        if verb == "bootstrap":
            if self.bootstrap_fails:
                return 5, self.bootstrap_fails
            if self.loaded:
                return 5, "Bootstrap failed: 5: Input/output error\n"
            self.loaded, self.plist, self.pid = True, argv[3], 4242
            return 0, ""
        raise AssertionError(argv)


class Case(unittest.TestCase):
    def setUp(self):
        self.home = Path(tempfile.mkdtemp(prefix="ahk-autostart-home-"))
        self.data = Path(tempfile.mkdtemp(prefix="ahk-autostart-data-"))
        self.addCleanup(lambda: __import__("shutil").rmtree(self.home, ignore_errors=True))
        self.addCleanup(lambda: __import__("shutil").rmtree(self.data, ignore_errors=True))
        self.tools = Path(tempfile.mkdtemp(prefix="ahk-autostart-tools-"))
        self.addCleanup(lambda: __import__("shutil").rmtree(self.tools, ignore_errors=True))
        for name in resident.TOOLS:
            (self.tools / name).write_text("#!/bin/sh\nexit 0\n", encoding="utf-8")
            (self.tools / name).chmod(0o755)
        self.path = str(self.tools)  # and nowhere else: the machine that runs the tests has a git of its own
        self.environ = {"PATH": self.path, "HOME": str(self.home)}
        self.said: list[str] = []
        self.plist = self.home / "Library" / "LaunchAgents" / f"{LABEL}.plist"

    def main(self, *argv: str, launchctl: Launchctl | None = None, environ: dict | None = None, sleep=None) -> int:
        self.launchctl = Launchctl() if launchctl is None else launchctl
        self.slept: list[float] = []
        return autostart.main(list(argv), run=self.launchctl, environ=self.environ if environ is None else environ, home=self.home, say=self.said.append,
                              sleep=self.slept.append if sleep is None else sleep)

    def install(self, *more: str, **how) -> int:
        return self.main("install", "--data", str(self.data), "--repo", REPO, *more, **how)

    def written(self) -> dict:
        with self.plist.open("rb") as file:
            return plistlib.load(file)


class PlistTests(Case):
    def test_the_job_starts_the_resident_process_as_install_was_asked(self):
        """The arguments go through as given, the data folder absolute, and the status page is told who started it."""
        for way in ("cli", "app"):
            with self.subTest(way):
                job = autostart.job(Path("data-of-the-app"), REPO, way, self.home, self.environ, python="/opt/python/bin/python3.12")
                found = plistlib.loads(autostart.plist(job))
                data = Path.cwd() / "data-of-the-app"
                self.assertEqual(found["Label"], LABEL)
                self.assertEqual(found["ProgramArguments"], ["/opt/python/bin/python3.12", "-m", "factory.resident", "--data", str(data), "--repo", REPO, "--start-with", way, "--launched-by", "launchd"])
                self.assertEqual(Path(found["WorkingDirectory"]), backend_path.ROOT / "backend")
                self.assertTrue((Path(found["WorkingDirectory"]) / "factory" / "resident.py").is_file())
                self.assertEqual(found["EnvironmentVariables"], {"PATH": self.path})
                self.assertIs(found["RunAtLoad"], True)
                self.assertEqual(found["KeepAlive"], {"SuccessfulExit": False})
                self.assertEqual((found["ThrottleInterval"], found["ExitTimeOut"]), (60, 600))
                self.assertEqual(found["StandardOutPath"], str(data / "factory" / RECORD / "resident.log"))
                self.assertEqual(found["StandardErrorPath"], found["StandardOutPath"])
                self.assertEqual(job.plist, self.plist)
                self.assertEqual(job.log, data / "factory" / RECORD / "resident.log")

    def test_the_job_gets_the_pythons_and_the_shells_path_and_the_kiro_home_but_never_the_token(self):
        environ = {**self.environ, "AHK_KIRO_HOME": "/elsewhere/.kiro", "AHK_FACTORY_GITHUB_TOKEN": "ghp_secret", "KIROCREW_PROXY_SECRET": "s"}
        job = autostart.job(self.data, REPO, "cli", self.home, environ)
        self.assertEqual(job.arguments[0], sys.executable)
        self.assertEqual(job.environment, {"PATH": self.path, "AHK_KIRO_HOME": "/elsewhere/.kiro"})
        self.assertNotIn(b"ghp_secret", autostart.plist(job))
        # An empty one is as good as none.
        self.assertEqual(autostart.job(self.data, REPO, "cli", self.home, {**self.environ, "AHK_KIRO_HOME": ""}).environment, {"PATH": self.path})

    def test_a_plist_on_disk_is_read_back_and_one_that_is_not_a_plist_is_named(self):
        self.assertIsNone(autostart.read(self.plist))
        self.plist.parent.mkdir(parents=True)
        self.plist.write_bytes(autostart.plist(autostart.job(self.data, REPO, "cli", self.home, self.environ)))
        self.assertEqual(autostart.read(self.plist)["Label"], LABEL)
        for content in (b"not a plist", plistlib.dumps(["a", "list"])):
            self.plist.write_bytes(content)
            with self.assertRaises(ValueError):
                autostart.read(self.plist)


class InstallTests(Case):
    def test_install_writes_the_plist_and_loads_the_job(self):
        self.assertEqual(self.install(), 0)
        self.assertEqual(self.launchctl.calls, [["launchctl", "print", f"gui/{UID}/{LABEL}"], ["launchctl", "bootstrap", f"gui/{UID}", str(self.plist)]])
        found = self.written()
        self.assertEqual(found["ProgramArguments"][3:], ["--data", str(self.data.resolve()), "--repo", REPO, "--start-with", "cli", "--launched-by", "launchd"])
        self.assertEqual(found["EnvironmentVariables"], {"PATH": self.path})
        # The log's folder is there before launchd opens the log, the owner's alone, as the resident process makes it.
        record = self.data.resolve() / "factory" / RECORD
        self.assertTrue(record.is_dir())
        self.assertEqual(os.stat(record).st_mode & 0o777, 0o700)
        self.assertEqual(os.stat(record.parent).st_mode & 0o777, 0o700)
        self.assertFalse((record / "resident.log").exists())  # launchd makes it
        self.assertEqual(self.said[0], f"installed: {LABEL} starts the factory now, at every login, and again a minute after it ended with an error")
        self.assertIn(f"plist: {self.plist}", self.said)
        self.assertIn(f"log: {record / 'resident.log'}", self.said)
        self.assertEqual(self.slept, [])

    def test_install_passes_start_with_app_on(self):
        self.assertEqual(self.install("--start-with", "app"), 0)
        self.assertEqual(self.written()["ProgramArguments"][-4:], ["--start-with", "app", "--launched-by", "launchd"])
        with self.assertRaises(SystemExit), mock.patch("sys.stderr", io.StringIO()):
            self.install("--start-with", "both")

    def test_install_replaces_the_job_that_is_there_once_its_process_has_ended(self):
        self.plist.parent.mkdir(parents=True)
        self.plist.write_bytes(b"<plist/>")  # the loaded job's own file: the unloading is said, and the file is not said a second time
        there = Launchctl(loaded=True, pid=99, rounds=3)
        self.assertEqual(self.install(launchctl=there), 0)
        verbs = [call[1] for call in there.calls]
        self.assertEqual(verbs, ["print", "bootout", "print", "print", "print", "bootstrap"])
        self.assertEqual(self.slept, [1, 1])
        self.assertEqual(there.plist, str(self.plist))
        self.assertIn("the job that was there is unloaded", self.said)
        self.assertEqual([line for line in self.said if line.startswith("replacing")], [])
        self.assertEqual(self.written()["Label"], LABEL)

    def test_install_says_when_it_replaces_a_plist_whose_job_is_not_loaded(self):
        """One of an earlier version, or of a job that was taken out with `bootout`: it is replaced, and the person learns that."""
        self.plist.parent.mkdir(parents=True)
        self.plist.write_bytes(plistlib.dumps({"Label": LABEL, "ProgramArguments": ["/usr/bin/python3", "-m", "factory.resident", "--data", "/elsewhere"]}))
        self.assertEqual(self.install(), 0)
        self.assertEqual(self.said[0], f"replacing {self.plist} (its job was not loaded)")
        self.assertEqual(self.said[1], f"installed: {LABEL} starts the factory now, at every login, and again a minute after it ended with an error")
        self.assertNotIn("the job that was there is unloaded", self.said)
        self.assertEqual([call[1] for call in self.launchctl.calls], ["print", "bootstrap"])
        self.assertEqual(self.written()["ProgramArguments"][3:5], ["--data", str(self.data.resolve())])

    def test_install_refuses_a_data_folder_that_is_not_there_and_makes_nothing(self):
        """A mistyped `--data` would get a data folder of its own, with a factory in it that the app never reads."""
        mistyped = self.data.parent / f"{self.data.name}-mistyped"
        a_file = self.data / "settings.json"
        a_file.write_text("{}", encoding="utf-8")
        for data in (mistyped, a_file):
            with self.subTest(data.name):
                self.said.clear()
                self.assertEqual(self.main("install", "--data", str(data), "--repo", REPO), 2)
                self.assertEqual(self.said, [f"cannot install: {data.resolve()} is no folder; the app's data folder is <app>/data"])
                self.assertEqual(self.launchctl.calls, [])
                self.assertFalse(self.plist.exists())
        self.assertFalse(mistyped.exists())
        self.assertEqual([path.name for path in self.data.iterdir()], ["settings.json"])  # no `factory/` beside the file

    def test_install_gives_up_when_the_old_job_cannot_be_unloaded_or_the_new_one_not_loaded(self):
        stuck = Launchctl(loaded=True, pid=99)
        stuck.__class__ = type("Stuck", (Launchctl,), {"__call__": lambda self, argv: (37, "Boot-out failed: 37: Operation already in progress\n") if argv[1] == "bootout" else Launchctl.__call__(self, argv)})
        self.assertEqual(self.install(launchctl=stuck), 2)
        self.assertFalse(self.plist.exists())
        self.assertIn("cannot install: the job that is there could not be unloaded: Boot-out failed: 37: Operation already in progress", self.said)
        self.said.clear()
        self.assertEqual(self.install(launchctl=Launchctl(bootstrap_fails="Bootstrap failed: 5: Input/output error\n")), 2)
        self.assertTrue(self.plist.exists())  # written: the person can load it by hand
        self.assertIn(f"cannot install: launchctl did not load the job (Bootstrap failed: 5: Input/output error). The plist is written; try `launchctl bootstrap gui/{UID} {self.plist}` again in a moment", self.said)

    def test_install_refuses_a_shell_without_the_tools_and_an_agent_session_and_writes_nothing(self):
        for name in resident.TOOLS:
            (self.tools / name).unlink()
            with self.subTest(name):
                self.said.clear()
                self.assertEqual(self.install(), 2)
                self.assertEqual(self.said, [f"cannot install: not found on this shell's PATH: {name}. The job keeps this PATH, and the factory would end the same way at every start"])
                self.assertEqual(self.launchctl.calls, [])
                self.assertFalse(self.plist.exists())
                self.assertFalse((self.data / "factory").exists())
            (self.tools / name).write_text("#!/bin/sh\nexit 0\n", encoding="utf-8")
            (self.tools / name).chmod(0o755)
        self.said.clear()
        self.assertEqual(self.install(environ={**self.environ, "KIROCREW_SESSION_KEY": "chat-1"}), 2)
        self.assertEqual(self.said, ["run this from a terminal, not from inside an agent session: the job would keep that session's environment"])
        self.assertEqual(self.launchctl.calls, [])
        self.assertFalse(self.plist.exists())

    def test_install_says_that_the_token_stays_out_of_the_job(self):
        self.assertEqual(self.install(environ={**self.environ, "AHK_FACTORY_GITHUB_TOKEN": "ghp_secret"}), 0)
        self.assertEqual(self.said[0], "AHK_FACTORY_GITHUB_TOKEN is set in this shell and is not written into the job: a secret does not go into a plist. The job runs on the gh login")
        self.assertNotIn(b"ghp_secret", self.plist.read_bytes())

    def test_install_refuses_a_link_in_place_of_the_factorys_folders(self):
        elsewhere = Path(tempfile.mkdtemp(prefix="ahk-autostart-elsewhere-"))
        self.addCleanup(lambda: __import__("shutil").rmtree(elsewhere, ignore_errors=True))
        (self.data / "factory").symlink_to(elsewhere)
        self.assertEqual(self.install(), 2)
        self.assertEqual(self.said, [f"cannot install: {self.data.resolve() / 'factory'} is a link, or lies behind one, and the factory writes in the data folder alone"])
        self.assertEqual(self.launchctl.calls, [])
        self.assertFalse(self.plist.exists())

    def test_a_machine_without_launchctl_is_told(self):
        def missing(argv: list[str]) -> tuple[int, str]:
            raise FileNotFoundError(2, "No such file or directory", "launchctl")

        self.assertEqual(self.install(launchctl=missing), 2)
        self.assertEqual(self.said, ["launchctl is not on this machine: this is for macOS. On Linux, set up the systemd service in docs/running-the-factory.md"])
        self.assertFalse(self.plist.exists())


class StatusTests(Case):
    def test_status_says_not_installed_not_loaded_running_or_stopped_with_the_last_exit_code(self):
        self.assertEqual(self.main("status"), 1)
        self.assertEqual(self.said[0], f"not installed: there is no {self.plist}")
        self.assertEqual(self.launchctl.calls, [])
        self.assertEqual(self.install(), 0)
        for launchctl, code, line in (
            (Launchctl(), 1, f"not loaded: launchd does not have the job just now. It is loaded at login; `launchctl bootstrap gui/{UID} {self.plist}` loads it now"),
            (Launchctl(loaded=True, pid=4242), 0, "running: pid 4242"),
            (Launchctl(loaded=True, last="2"), 1, "loaded, not running: state not running, last exit code 2. The log says why"),
        ):
            with self.subTest(line):
                self.said.clear()
                self.assertEqual(self.main("status", launchctl=launchctl), code)
                self.assertEqual(self.said[0], f"installed: {self.plist}")
                self.assertEqual(self.said[1], f"starts: {' '.join(self.written()['ProgramArguments'])}")
                self.assertEqual(self.said[2], f"log: {self.data.resolve() / 'factory' / RECORD / 'resident.log'}")
                self.assertEqual(self.said[3], line)
                self.assertEqual(launchctl.calls, [["launchctl", "print", f"gui/{UID}/{LABEL}"]])

    def test_status_names_a_plist_it_cannot_read(self):
        self.plist.parent.mkdir(parents=True)
        self.plist.write_bytes(b"<plist")
        self.assertEqual(self.main("status"), 2)
        self.assertTrue(self.said[0].startswith(f"cannot go on: {self.plist} is not a plist"))


class UninstallTests(Case):
    def test_uninstall_unloads_the_job_and_deletes_the_plist(self):
        self.assertEqual(self.install(), 0)
        self.said.clear()
        self.assertEqual(self.main("uninstall", launchctl=Launchctl(loaded=True, pid=4242)), 0)
        self.assertEqual(self.launchctl.calls, [["launchctl", "bootout", f"gui/{UID}/{LABEL}"]])
        self.assertFalse(self.plist.exists())
        self.assertEqual(self.said, ["unloaded: the factory process ends after the round it is in, and is not started again", f"deleted: {self.plist}"])
        # The data folder and its log are not the job's: they stay.
        self.assertTrue((self.data.resolve() / "factory" / RECORD).is_dir())

    def test_uninstall_with_nothing_loaded_still_deletes_a_plist_and_says_when_there_was_nothing(self):
        self.plist.parent.mkdir(parents=True)
        self.plist.write_bytes(b"<plist/>")  # whatever is there goes: it is not read
        self.assertEqual(self.main("uninstall"), 0)
        self.assertEqual(self.said, ["launchd had no job to unload (Boot-out failed: 3: No such process)", f"deleted: {self.plist}"])
        self.said.clear()
        self.assertEqual(self.main("uninstall"), 1)
        self.assertEqual(self.said, ["launchd had no job to unload (Boot-out failed: 3: No such process)", f"there was no {self.plist}"])

    def test_status_and_uninstall_take_no_arguments(self):
        for verb in ("status", "uninstall"):
            with self.assertRaises(SystemExit), mock.patch("sys.stderr", io.StringIO()):
                self.main(verb, "--data", str(self.data))


class ResidentTests(unittest.TestCase):
    def test_the_resident_process_takes_who_started_it_and_writes_it_into_the_status(self):
        there = mock.patch.object(resident.shutil, "which", return_value="/there")  # the machine that runs the tests may have no kirocrew
        with tempfile.TemporaryDirectory() as folder, mock.patch.dict(os.environ), mock.patch("sys.stderr"), there:
            os.environ.pop("KIROCREW_SESSION_KEY", None)
            for more, wanted in (([], "hand"), (["--launched-by", "hand"], "hand"), (["--launched-by", "launchd"], "launchd"), (["--launched-by", "systemd"], "systemd")):
                with mock.patch.object(resident, "build", side_effect=ValueError) as build:
                    self.assertEqual(resident.main(["--data", folder, "--repo", REPO, *more]), 2)
                self.assertEqual((build.call_args.args[3:], build.call_args.kwargs), (("cli", wanted), {}))
            with self.assertRaises(SystemExit), mock.patch("sys.stderr", io.StringIO()):
                resident.main(["--data", folder, "--repo", REPO, "--launched-by", "cron"])

    def test_who_started_it_stands_in_the_status_from_the_first_sign_of_life_on(self):
        from test_factory_resident import World

        for who in ("hand", "launchd"):
            with self.subTest(who):
                world = World(self)
                world.process = resident.Resident(
                    world.store, lambda settings: world.hub, lambda request, now: world.cost_of(request, now), world.launcher(), lambda settings, beat: world.trees, world.root,
                    clock=lambda: world.now, redact=world.redactor({}), version="test", log=world.logged.append, launched_by=who,
                )
                self.assertIsNone(world.status.launched_by)
                world.now += resident.BEAT_EVERY  # a sign of life comes after that long inside one round
                world.process.beat()
                self.assertEqual(world.status.launched_by, who)
                world.tick()
                self.assertEqual((world.status.launched_by, world.status.alive), (who, True))
                world.process.goodbye()
                self.assertEqual((world.status.launched_by, world.status.alive), (who, False))

    def test_the_real_parts_are_told_who_started_it(self):
        from test_factory_resident import World

        def run_gh(args, stdin, env, folder):
            return 0, b'{"login": "factory-bot"}', b""

        with mock.patch("factory.github.run_gh", run_gh):
            world = World(self)
            self.assertEqual(resident.build(world.root, REPO, world.logged.append).launched_by, "hand")
            self.assertEqual(resident.build(world.root, REPO, world.logged.append, "cli", "launchd").launched_by, "launchd")


if __name__ == "__main__":
    unittest.main()
