"""scripts/run_tests.py on small test folders of its own: the counts, the exit status, and whole module outputs."""
import importlib.util
import json
import os
import subprocess
import sys
import tempfile
import unittest
from pathlib import Path

ROOT = Path(__file__).resolve().parent.parent
SCRIPT = ROOT / "scripts" / "run_tests.py"
spec = importlib.util.spec_from_file_location("run_tests", SCRIPT)
run_tests = importlib.util.module_from_spec(spec)
spec.loader.exec_module(run_tests)

GREEN = """
import unittest


class GreenTest(unittest.TestCase):
    def test_one(self):
        print("green says one")

    def test_two(self):
        print("green says two")

    @unittest.skip("not today")
    def test_skipped(self):
        pass
"""
BLUE = """
import unittest


class BlueTest(unittest.TestCase):
    def test_one(self):
        print("blue says one")

    def test_two(self):
        print("blue says two")
"""
RED = """
import unittest


class RedTest(unittest.TestCase):
    def test_fails(self):
        self.assertEqual(1, 2)

    def test_errors(self):
        raise RuntimeError("boom")

    def test_passes(self):
        pass

    @unittest.expectedFailure
    def test_fails_as_expected(self):
        self.assertEqual(1, 2)
"""
DYING = """
import os
import unittest


class DyingTest(unittest.TestCase):
    def test_leaves(self):
        os._exit(3)
"""


class RunTestsTest(unittest.TestCase):
    def run_on(self, modules: dict, workers: str):
        """Run the script on a project folder holding only these test modules, with TEST_WORKERS set to workers."""
        folder = tempfile.TemporaryDirectory(prefix="ahk-test-")
        self.addCleanup(folder.cleanup)
        tests = Path(folder.name) / "tests"
        tests.mkdir()
        for name, text in modules.items():
            (tests / f"test_{name}.py").write_text(text, encoding="utf-8")
        env = {"PATH": os.environ["PATH"], "TEST_WORKERS": workers, "PYTHONDONTWRITEBYTECODE": "1"}
        done = subprocess.run([sys.executable, str(SCRIPT)], cwd=folder.name, env=env, capture_output=True, text=True, timeout=120)
        return done.returncode, done.stdout, done.stderr

    def test_failures_errors_and_skips_are_counted_and_named_and_the_status_is_1(self):
        code, out, err = self.run_on({"green": GREEN, "red": RED}, workers="2")
        self.assertEqual(code, 1, out + err)
        self.assertIn("\nRan 7 tests in ", out)
        self.assertIn("(2 modules in 2 pieces on 2 processes)", out)
        self.assertIn("\nFAILED (failures=1, errors=1, skipped=1, expected failures=1)\n", out)  # unittest's own order
        self.assertIn("\nFAIL: test_red.RedTest.test_fails\n", out)
        self.assertIn("\nERROR: test_red.RedTest.test_errors\n", out)
        self.assertIn("\nskipped: test_green.GreenTest.test_skipped: not today\n", out)
        self.assertIn("RuntimeError: boom", out)  # the module's own output, with the traceback, is there too

    def test_all_green_is_ok_and_the_status_is_0(self):
        code, out, err = self.run_on({"green": GREEN}, workers="2")
        self.assertEqual(code, 0, out + err)
        self.assertIn("\nRan 3 tests in ", out)
        self.assertIn("\nOK (skipped=1)\n", out)
        self.assertNotIn("FAIL", out)
        self.assertEqual(err, "")
        self.assertEqual(out.count("== started tests/test_green.py\n"), 1)  # once, when the process starts
        self.assertLess(out.index("== started tests/test_green.py\n"), out.index("== tests/test_green.py ("))

    def test_each_modules_output_is_printed_whole_under_its_own_heading(self):
        code, out, _ = self.run_on({"green": GREEN, "blue": BLUE}, workers="2")
        self.assertEqual(code, 0, out)
        blocks = ("\n" + out).split("\n== tests/test_")
        self.assertEqual(len(blocks), 3, out)  # a lead (empty), then one block per module
        for block in blocks[1:]:
            name = block.split(".py", 1)[0]
            said = [line[line.index(name + " says"):] for line in block.splitlines() if " says " in line]
            self.assertEqual(said, [f"{name} says one", f"{name} says two"], block)
            self.assertRegex(block.splitlines()[0], rf"^{name}\.py \(\d+\.\ds, exit 0\)$")  # the heading: time and exit status

    def test_one_process_runs_the_plain_unittest_command(self):
        code, out, err = self.run_on({"green": GREEN, "red": RED}, workers="1")
        self.assertEqual(code, 1, out + err)
        self.assertIn("Ran 7 tests in ", err)  # unittest's own report, on stderr, and no heading of this script's
        self.assertIn("FAILED (failures=1, errors=1, skipped=1, expected failures=1)", err)
        self.assertNotIn("== ", out + err)
        self.assertNotIn("processes", out + err)
        code, out, err = self.run_on({"green": GREEN}, workers="1")
        self.assertEqual(code, 0, out + err)

    def test_a_module_whose_process_dies_is_an_error_even_with_every_other_test_green(self):
        code, out, _ = self.run_on({"green": GREEN, "dying": DYING}, workers="2")
        self.assertEqual(code, 1, out)
        self.assertIn("\nRan 3 tests in ", out)  # the dying module reported nothing
        self.assertIn("\nFAILED (errors=1, skipped=1)\n", out)
        self.assertIn("\nERROR: tests/test_dying.py: its process ended with exit 3 before its tests reported\n", out)

    def test_a_long_module_runs_in_pieces_and_every_test_runs_once(self):
        six = "\n".join(f"    def test_{word}(self):\n        print('six says {word}')\n" for word in ("a", "b", "c", "d", "e", "f"))
        long = "import unittest\n\n\nclass SixTest(unittest.TestCase):\n" + six + "\n# " + "x" * (2 * run_tests.PIECE_BYTES) + "\n"
        code, out, err = self.run_on({"six": long}, workers="2")
        self.assertEqual(code, 0, out + err)
        self.assertIn("(1 modules in 3 pieces on 2 processes)", out)
        for piece in (1, 2, 3):
            self.assertRegex("\n" + out, rf"\n== tests/test_six\.py \[{piece}/3\] \(\d+\.\ds, exit 0\)\n")
            # Each piece says that it started, right away, before anything of its output: a run that hangs shows where.
            self.assertLess(out.index(f"== started tests/test_six.py [{piece}/3]\n"), out.index(f"== tests/test_six.py [{piece}/3] ("))
        self.assertEqual(out.count("== started "), 3)
        # Two processes start at once, so two pieces say so before the first of them is done.
        self.assertEqual(out[:out.index("\n== tests/test_six.py [")].count("== started "), 2, out)
        self.assertEqual(sorted(line for line in out.splitlines() if "says" in line), [f"test_{w} (test_six.SixTest.test_{w}) ... six says {w}" for w in "abcdef"])
        self.assertIn("\nRan 6 tests in ", out)

    def test_one_piece_of_a_module_is_every_nth_test_from_the_nth_on(self):
        folder = tempfile.TemporaryDirectory(prefix="ahk-test-")
        self.addCleanup(folder.cleanup)
        module, result = Path(folder.name) / "test_red.py", Path(folder.name) / "result.json"
        module.write_text(RED, encoding="utf-8")
        every = ["test_red.RedTest.test_errors", "test_red.RedTest.test_fails", "test_red.RedTest.test_fails_as_expected", "test_red.RedTest.test_passes"]
        for piece, pieces, ids, code in ((1, 3, [every[1]], 1), (0, 3, [every[0], every[3]], 1), (2, 3, [every[2]], 0), (0, 1, every, 1)):
            with self.subTest(piece=piece, pieces=pieces):
                done = subprocess.run([sys.executable, str(SCRIPT), "--one", str(module), str(piece), str(pieces), str(result)], capture_output=True, text=True, timeout=60)
                counts = json.loads(result.read_text(encoding="utf-8"))
                self.assertEqual((done.returncode, counts["ran"]), (code, len(ids)), done.stderr)
                ran = sorted(line.split("(")[1].split(")")[0] for line in done.stderr.splitlines() if line.startswith("test_") and " ... " in line)
                self.assertEqual(ran, ids, done.stderr)
                self.assertEqual(counts["expected_failures"], sum(1 for one in ids if one.endswith("as_expected")))

    def test_a_folder_without_test_modules_is_a_failure(self):
        code, out, err = self.run_on({}, workers="2")
        self.assertEqual(code, 1)
        self.assertIn("no test_*.py under tests/", err)

    def test_the_number_of_processes_comes_from_the_machine_or_TEST_WORKERS(self):
        self.assertEqual(run_tests.worker_count({}), max(1, min(os.cpu_count() or 1, 8)))
        self.assertEqual(run_tests.worker_count({"TEST_WORKERS": "3"}), 3)
        self.assertEqual(run_tests.worker_count({"TEST_WORKERS": "12"}), 12)  # more than 8 when asked for
        for bad in ("0", "-1", "x", "", "2.5", " 2"):
            with self.subTest(bad=bad), self.assertRaises(SystemExit):
                run_tests.worker_count({"TEST_WORKERS": bad})

    def test_a_bad_TEST_WORKERS_stops_the_run_before_any_test(self):
        code, out, err = self.run_on({"red": RED}, workers="0")
        self.assertEqual(code, 1)
        self.assertIn("TEST_WORKERS must be a whole number of 1 or more, not '0'", err)
        self.assertNotIn("Ran ", out + err)

    def test_the_serial_command_is_the_one_the_script_replaced(self):
        self.assertEqual(run_tests.SERIAL[1:], ["-m", "unittest", "discover", "-s", "tests", "-p", "test_*.py", "-v"])


if __name__ == "__main__":
    unittest.main()
