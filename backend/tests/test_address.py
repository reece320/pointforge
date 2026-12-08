import csv
import pytest
from pointforge.domain.address import AddressError, CanonicalPoint as P, build, parse, canonicalise, round_trip
from pointforge.library.seed import DOCS

@pytest.mark.parametrize("text,canon,table,offset,dtype,bit", [
    ("modbus://UINT/40104/4", "modbus://Uint/40104/4", "holding_register", 103, "uint16", None),
    ("modbus://uint/400104/4", "modbus://Uint/40104/4", "holding_register", 103, "uint16", None),  # 6-digit low register
    ("modbus://SINT32/416140/1", "modbus://Sint32/416140/1", "holding_register", 16139, "int32", None),
    ("modbus://FLOAT/445100/1", "modbus://Float/445100/1", "holding_register", 45099, "float32", None),
    ("modbus://BIT06/416030/2", "modbus://BIT6/416030/2", "holding_register", 16029, "bit", 6),
    ("modbus://bit15/30001/2", "modbus://BIT15/30001/2", "input_register", 0, "bit", 15),
    ("modbus://DI/10004/4", "modbus://Di/10004/4", "discrete_input", 3, "discrete", None),
    ("modbus://DO/1/4", "modbus://Do/1/4", "coil", 0, "coil", None),
    ("MTCPIP://UINT/400128/3/17", "mtcpip://Uint/40128/3/17", "holding_register", 127, "uint16", None),
    ("mtcpip://Float/403000/255/10.1.2.3", "mtcpip://Float/43000/255/10.1.2.3", "holding_register", 2999, "float32", None),
    ("modbus1://Uint32/30001/12", "modbus1://Uint32/30001/12", "input_register", 0, "uint32", None),
    ("modbus://Uint/465535/1", "modbus://Uint/465535/1", "holding_register", 65534, "uint16", None),
    ("modbus://Uint/40001/XX", "modbus://Uint/40001/{unit}", "holding_register", 0, "uint16", None),
    ("mtcpip://Uint/40001/1/192.168.XX.XX", "mtcpip://Uint/40001/1/{ip}", "holding_register", 0, "uint16", None),
])
def test_parse_and_canonicalise(text, canon, table, offset, dtype, bit):
    a = parse(text)
    assert (a.point.table, a.point.offset, a.point.dtype, a.point.bit) == (table, offset, dtype, bit)
    assert canonicalise(text) == canon

@pytest.mark.parametrize("text,rule", [
    ("modbus://Do/40001/1", "V20"), ("modbus://Di/30001/1", "V20"), ("modbus://Uint/10001/1", "V20"),
    ("modbus://BIT16/40001/1", "V21"), ("modbus://Real/40001/1", "V14"), ("modbus://Uint/40001/248", "V18"),
    ("modbus://Uint/40001/0", "V18"), ("mtcpip://Uint/40001/1", "V19"), ("mtcpip://Uint/40001/1/300.1.1.1", "V19"),
    ("modbus://Uint/40001/1/10.0.0.1", "V23"), ("modbus://Uint/4000A/1", "V23"), ("modbus://Uint/465536/1", "V20"),
    ("modbus://Uint/40000/1", "V20"), ("modbus://Float/465535/1", "V20"), ("foo://Uint/40001/1", "V23"),
])
def test_rejects(text, rule):
    with pytest.raises(AddressError) as e:
        parse(text)
    assert e.value.rule == rule

def test_tcp_unit_255_and_zero():
    assert parse("mtcpip://Uint/40001/255/10.0.0.1").unit == "255"
    assert parse("mtcpip://Uint/40001/0/10.0.0.1").unit == "0"

def test_strict_placeholders():
    with pytest.raises(AddressError) as e:
        parse("modbus://Uint/40001/XX", strict=True)
    assert e.value.rule == "V29"

def test_build_rules():
    assert build(P("holding_register", 9998, "uint16"), 1) == "modbus://Uint/49999/1"
    assert build(P("holding_register", 9999, "uint16"), 1) == "modbus://Uint/410000/1"
    assert build(P("coil", 9998, "coil"), 1) == "modbus://Do/9999/1"
    with pytest.raises(AddressError):
        build(P("coil", 9999, "coil"), 1)
    with pytest.raises(AddressError):
        build(P("input_register", 0, "coil"), 1)
    with pytest.raises(AddressError):
        build(P("holding_register", 0, "uint16"), 1, "mtcpip")

def test_round_trip_every_library_point(lib):
    n = 0
    for d in lib["devices"]:
        for p in d["points"]:
            cp = P(p["table"], p["offset"], p["dtype"], p["bit"])
            round_trip(cp, 1, "modbus")
            round_trip(cp, 7, "modbus2")
            round_trip(cp, 255, "mtcpip", "10.20.30.40")
            round_trip(cp, 3, "mtcpip", "17")
            n += 1
    assert n == 5815

@pytest.mark.skipif(not (DOCS / "modbus_register_points_validated.csv").exists(),
                    reason="company register (private) not in this checkout")
def test_register_csv_golden():
    """Every supplied address in the register canonicalises to the validated CSV (where not corrected)."""
    rows = list(csv.DictReader(open(DOCS / "modbus_register_points_validated.csv")))
    checked = 0
    for r in rows:
        canon = r["ALC address (canonical / corrected)"]
        sup = r["ALC address (as supplied)"]
        if not canon or r["Library import status"] == "Site sheet (legacy) - corrected":
            continue
        assert canonicalise(sup).replace("{ip}", "{ip}") == canonicalise(canon), (sup, canon)
        checked += 1
    assert checked > 5500
