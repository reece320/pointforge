import json, sys
from pathlib import Path
import pytest
sys.path.insert(0, str(Path(__file__).resolve().parents[1]))
from pointforge.library.seed import build_library

@pytest.fixture(scope="session")
def lib():
    return build_library()

@pytest.fixture(scope="session")
def libmap(lib):
    return {d["id"]: d for d in lib["devices"]}
