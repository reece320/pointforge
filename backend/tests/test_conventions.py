import pytest
from pointforge.domain.address import build, round_trip
from pointforge.domain.conventions import point, detect, abb_status_bit, abb_control_bit

@pytest.mark.parametrize("raw,style,dtype,table,expect", [
    ("01.06", "abb_param16", "uint16", None, "modbus://Uint/40106/1"),
    ("01.06", "abb_param32", "int32", None, "modbus://Sint32/420212/1"),
    ("16-14", "danfoss_param", "uint32", None, "modbus://Uint32/416140/1"),
    ("3060", "register1", "float32", "holding_register", "modbus://Float/43060/1"),
    ("3204", "offset0", "uint16", "holding_register", "modbus://Uint/43205/1"),   # ATV61 logical + 1
    ("D001", "hex0", "uint16", "holding_register", "modbus://Uint/453250/1"),     # ebm-papst
    ("D010", "hex0", "uint16", "input_register", "modbus://Uint/353265/1"),
    ("0x0010", "hex0", "uint16", "input_register", "modbus://Uint/30017/1"),      # MOXA
    ("1", "offset0", "float32", "holding_register", "modbus://Float/40002/1"),    # Siemens PAC
    ("19000", "offset0", "float32", "holding_register", "modbus://Float/419001/1"),  # Janitza / CG
    ("30107", "modicon_wire", "uint16", None, "modbus://Uint/30108/1"),          # Finder
    ("40104", "modicon", "uint16", None, "modbus://Uint/40104/1"),
])
def test_vendor_rules(raw, style, dtype, table, expect):
    assert round_trip(point(raw, style, dtype, table), 1) == expect

def test_abb_bits():
    assert build(abb_status_bit(3), 4) == "modbus://Di/10004/4"
    assert build(abb_control_bit(7), 4) == "modbus://Do/8/4"

def test_detect_finder_example_frame():
    d = detect(["30107", "30109"], statements="Example: to read 30107 the start address 0x006B is sent")
    assert d.style == "modicon_wire" and d.confidence == "high"

def test_detect_zero_based_statement():
    assert detect(["0", "2", "4"], statements="All Modbus addresses start at 0").style == "offset0"

def test_detect_schneider_vendor():
    d = detect(["3000", "3002"], vendor="Schneider Electric")
    assert d.style == "register1" and d.question

def test_detect_carlo_gavazzi_hex():
    assert detect(["0000h", "0002h", "000Ah"], vendor="Carlo Gavazzi").style == "hex0"

def test_detect_abb_params():
    assert detect(["01.06", "01.07"]).style == "abb_param16"

def test_detect_danfoss_params():
    assert detect(["16-14", "16-30"]).style == "danfoss_param"

def test_detect_modicon():
    assert detect(["40001", "40002", "30005"]).style == "modicon"

def test_detect_no_evidence_asks():
    d = detect(["12", "14"])
    assert d.confidence == "low" and d.question
