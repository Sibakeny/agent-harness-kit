"""The tests as a package, so `python3 -m unittest tests.test_x` works as well as discovery.

Both ways, the tests folder (for the helpers beside the tests) and the backend
folder (for the modules under test) are importable by their plain names.
"""
import sys
from pathlib import Path

_HERE = Path(__file__).resolve().parent
for _folder in (_HERE, _HERE.parent / "backend"):
    if str(_folder) not in sys.path:
        sys.path.insert(0, str(_folder))
