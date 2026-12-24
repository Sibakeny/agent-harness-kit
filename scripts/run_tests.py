#!/usr/bin/env python3
"""Run the Python tests, several at a time.

    python3 scripts/run_tests.py          from the project folder, as scripts/check.sh runs it

The test modules under tests/ (test_*.py) run in processes of their own, as many at once as the machine has CPUs, up
to 8; TEST_WORKERS=<n> sets the number. A long module is cut into pieces, each a process of its own, so that no one
module keeps every other process waiting at the end. One line says when each process starts, so that a run that hangs
still shows where; its output is printed whole once it has finished, so the lines of two never mix; and the end names
every failure, error and skip with the number of tests run. Exit
status 1 when a test failed or a process could not report, 0 otherwise.

TEST_WORKERS=1 runs the one command this replaced, `python3 -m unittest discover -s tests -p 'test_*.py' -v`, as it is.
"""
import json
import os
import subprocess
import sys
import tempfile
import threading
import time
import unittest
from concurrent.futures import ThreadPoolExecutor
from pathlib import Path

TESTS = Path("tests")
PATTERN = "test_*.py"
MOST_WORKERS = 8
# About this much test code per process. Whole, the longest modules here take minutes each and the rest seconds; a
# process costs a fraction of a second to start, so cutting a long module into pieces is cheap and evens the work out.
PIECE_BYTES = 30_000
SERIAL = [sys.executable, "-m", "unittest", "discover", "-s", str(TESTS), "-p", PATTERN, "-v"]


def worker_count(environ=os.environ) -> int:
    """How many processes run at once: TEST_WORKERS, else the CPUs of this machine, up to MOST_WORKERS."""
    asked = environ.get("TEST_WORKERS")
    if asked is None:
        return max(1, min(os.cpu_count() or 1, MOST_WORKERS))
    if not asked.isdecimal() or int(asked) < 1:
        raise SystemExit(f"TEST_WORKERS must be a whole number of 1 or more, not {asked!r}")
    return int(asked)


def pieces_of(module: Path) -> int:
    return max(1, -(-module.stat().st_size // PIECE_BYTES))


def tests_in(suite) -> list:
    """The tests of a suite in the loader's order, out of its nested suites."""
    return [test for part in suite for test in (tests_in(part) if isinstance(part, unittest.TestSuite) else [part])]


def run_one(module: Path, piece: int, pieces: int, result_file: Path) -> int:
    """One process: run a module's tests, or every `pieces`th of them from the `piece`th on, as `python3 -m unittest
    discover -v` would, and write the counts to result_file."""
    found = tests_in(unittest.defaultTestLoader.discover(str(module.parent), pattern=module.name))
    suite = unittest.TestSuite(test for index, test in enumerate(found) if index % pieces == piece)
    # `python3 -m unittest` turns on the default warnings filter unless the interpreter was given -W; so does this.
    result = unittest.TextTestRunner(verbosity=2, warnings=None if sys.warnoptions else "default").run(suite)
    result_file.write_text(json.dumps({
        "ran": result.testsRun,
        "failures": [test.id() for test, _ in result.failures],
        "errors": [test.id() for test, _ in result.errors],
        "unexpected_successes": [test.id() for test in result.unexpectedSuccesses],
        "skipped": [[test.id(), reason] for test, reason in result.skipped],
        "expected_failures": len(result.expectedFailures),
    }), encoding="utf-8")
    return 0 if result.wasSuccessful() else 1


def main(environ=os.environ) -> int:
    workers = worker_count(environ)
    if workers == 1:
        return subprocess.run(SERIAL).returncode
    modules = sorted(TESTS.glob(PATTERN))
    if not modules:
        print(f"no {PATTERN} under {TESTS}/ in {Path.cwd()}", file=sys.stderr)
        return 1
    # The biggest pieces first: one that started last would keep every other process waiting at the end.
    jobs = [(module, piece, pieces_of(module)) for module in modules for piece in range(pieces_of(module))]
    jobs.sort(key=lambda job: job[0].stat().st_size / job[2], reverse=True)
    started = time.monotonic()
    printing = threading.Lock()
    this_file = str(Path(__file__).resolve())

    def run(job):
        module, piece, pieces = job
        name = str(module) if pieces == 1 else f"{module} [{piece + 1}/{pieces}]"
        with printing:
            print(f"== started {name}", flush=True)
        with tempfile.TemporaryDirectory(prefix="run-tests-") as scratch:
            result_file = Path(scratch) / "result.json"
            with (Path(scratch) / "output.log").open("w+b") as log:
                began = time.monotonic()
                # -u: what a test prints lands next to the test it came from, as on a terminal, not at the end of the log.
                process = subprocess.run([sys.executable, "-u", this_file, "--one", str(module), str(piece), str(pieces), str(result_file)],
                                         stdout=log, stderr=subprocess.STDOUT)
                took = time.monotonic() - began
                log.seek(0)
                output = log.read().decode("utf-8", "replace")
            counts = json.loads(result_file.read_text(encoding="utf-8")) if result_file.is_file() else None
        with printing:
            print(f"== {name} ({took:.1f}s, exit {process.returncode})")
            sys.stdout.write(output if output.endswith("\n") or not output else output + "\n")
            sys.stdout.flush()
        return name, process.returncode, counts

    with ThreadPoolExecutor(max_workers=workers) as pool:
        outcomes = list(pool.map(run, jobs))

    reported = [counts for _, _, counts in outcomes if counts is not None]
    failures = [name for counts in reported for name in counts["failures"]]
    errors = [name for counts in reported for name in counts["errors"]]
    unexpected = [name for counts in reported for name in counts["unexpected_successes"]]
    skipped = [(name, reason) for counts in reported for name, reason in counts["skipped"]]
    expected = sum(counts["expected_failures"] for counts in reported)
    # A process that ended before its tests reported, or with a failing status that its counts do not explain.
    broken = [(name, code, counts) for name, code, counts in outcomes
              if counts is None or (code != 0 and not (counts["failures"] or counts["errors"] or counts["unexpected_successes"]))]
    print()
    print(f"Ran {sum(counts['ran'] for counts in reported)} tests in {time.monotonic() - started:.3f}s "
          f"({len(modules)} modules in {len(jobs)} pieces on {workers} processes)")
    print()
    problems = bool(failures or errors or unexpected or broken)
    # The counts in unittest's own order, and only those that are not zero, as unittest prints them.
    counted = (("failures", len(failures)), ("errors", len(errors) + len(broken)), ("skipped", len(skipped)),
               ("expected failures", expected), ("unexpected successes", len(unexpected)))
    told = ", ".join(f"{name}={count}" for name, count in counted if count)
    print(("FAILED" if problems else "OK") + (f" ({told})" if told else ""))
    for name in failures:
        print(f"FAIL: {name}")
    for name in errors:
        print(f"ERROR: {name}")
    for name in unexpected:
        print(f"UNEXPECTED SUCCESS: {name}")
    for name, code, counts in broken:
        print(f"ERROR: {name}: its process ended with exit {code}" + ("" if counts else " before its tests reported"))
    for name, reason in skipped:
        print(f"skipped: {name}: {reason}")
    return 1 if problems else 0


if __name__ == "__main__":
    if sys.argv[1:2] == ["--one"] and len(sys.argv) == 6:  # how main() runs one piece; not for people
        sys.exit(run_one(Path(sys.argv[2]), int(sys.argv[3]), int(sys.argv[4]), Path(sys.argv[5])))
    if len(sys.argv) > 1:
        print(__doc__, file=sys.stderr)
        sys.exit(2)
    sys.exit(main())
