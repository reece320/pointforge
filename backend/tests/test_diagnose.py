import math
from pointforge.domain.diagnose import diagnose, swap_float

def test_word_swap_u32():
    h = diagnose(770048000, 11750, "uint32")
    assert h[0].cause == "32-bit word order swapped" and h[0].device_wide

def test_word_swap_float():
    bad = swap_float(50.0)
    assert diagnose(bad, 50.0, "float32")[0].cause == "32-bit word order swapped"

def test_scaling():
    assert diagnose(500, 50.0, "uint16")[0].cause == "Scaling"

def test_off_by_one_neighbour():
    h = diagnose(231.0, 50.0, "float32", neighbours={"Voltage L1-N": 231.0})
    assert h[0].cause == "Off by one register / wrong point"

def test_correct():
    assert diagnose(50.02, 50.0, "float32")[0].cause == "Value is correct"

def test_illegal_address():
    assert diagnose(None, None, "uint16", error_text="Modbus exception 2: illegal data address")[0].cause == "Wrong register / table"

def test_nan():
    assert diagnose(math.nan, 50, "float32")[0].cause == "Not available"
