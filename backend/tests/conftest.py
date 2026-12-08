import json, sys
from pathlib import Path
import pytest
sys.path.insert(0, str(Path(__file__).resolve().parents[1]))
from pointforge.library.build import load_base

@pytest.fixture(scope="session")
def lib():
    return load_base()

@pytest.fixture(scope="session")
def libmap(lib):
    return {d["id"]: d for d in lib["devices"]}
