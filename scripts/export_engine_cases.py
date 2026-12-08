"""Export parity fixtures: the Python engine's answers, which the TypeScript engine must reproduce.

Run from repo root: python scripts/export_engine_cases.py  -> shared/engine_cases.json
"""
import csv, json, math, sys
from pathlib import Path
ROOT = Path(__file__).resolve().parents[1]
sys.path.insert(0, str(ROOT / "backend"))
from pointforge.domain import address, conventions, diagnose, schedule  # noqa: E402
from pointforge.library.build import load_base  # noqa: E402

inputs = set()
REGISTER = ROOT / "docs" / "modbus_register_points_validated.csv"   # private: only where the company documents are
if REGISTER.exists():
    for r in csv.DictReader(open(REGISTER)):
        for k in ("ALC address (as supplied)", "ALC address (canonical / corrected)"):
            if r[k]:
                inputs.add(r[k])
else:  # public checkout: keep the address inputs already recorded
    inputs |= {c["in"] for c in json.loads((ROOT / "shared" / "engine_cases.json").read_text())["parse"]}
inputs |= {"modbus://Do/40001/1", "modbus://Di/30001/1", "modbus://Uint/10001/1", "modbus://BIT16/40001/1", "modbus://Real/40001/1",
           "modbus://Uint/40001/248", "modbus://Uint/40001/0", "mtcpip://Uint/40001/1", "mtcpip://Uint/40001/1/300.1.1.1",
           "modbus://Uint/40001/1/10.0.0.1", "modbus://Uint/4000A/1", "modbus://Uint/465536/1", "modbus://Uint/40000/1",
           "modbus://Float/465535/1", "foo://Uint/40001/1", "mtcpip://Uint/40001/255/10.0.0.1", "mtcpip://Uint/40001/0/17",
           "modbus2://bit00/300001/9", "MODBUS1://FLOAT/49999/247", "modbus://Uint/410000/1", "modbus://Do/9999/1", "modbus://Do/10000/1",
           "modbus://Di/19999/1", "modbus://Di/20000/1", "mtcpip://Uint/40001/1/01.2.3.4", "modbus://Sint32/365534/1"}
parse_cases = []
for s in sorted(inputs):
    try:
        a = address.parse(s)
        parse_cases.append({"in": s, "ok": True, "canonical": a.text, "table": a.point.table, "offset": a.point.offset,
                            "dtype": a.point.dtype, "bit": a.point.bit})
    except address.AddressError as e:
        parse_cases.append({"in": s, "ok": False, "rule": e.rule})

conv_cases = []
for raw, style, dtype, table in [("01.06", "abb_param16", "uint16", None), ("01.06", "abb_param32", "int32", None),
                                 ("16-14", "danfoss_param", "uint32", None), ("3060", "register1", "float32", "holding_register"),
                                 ("3204", "offset0", "uint16", "holding_register"), ("D001", "hex0", "uint16", "holding_register"),
                                 ("D010", "hex0", "uint16", "input_register"), ("0x0010", "hex0", "uint16", "input_register"),
                                 ("1", "offset0", "float32", "holding_register"), ("19000", "offset0", "float32", "holding_register"),
                                 ("30107", "modicon_wire", "uint16", None), ("40104", "modicon", "uint16", None),
                                 ("0220", "offset0", "discrete", "discrete_input"), ("0", "offset0", "coil", "coil")]:
    p = conventions.point(raw, style, dtype, table)
    conv_cases.append({"raw": raw, "style": style, "dtype": dtype, "table": table, "address": address.build(p, 1)})

detect_cases = []
for samples, kw in [(["30107", "30109"], {"statements": "Example: to read 30107 the start address 0x006B is sent"}),
                    (["0", "2", "4"], {"statements": "All Modbus addresses start at 0"}), (["3000", "3002"], {"vendor": "Schneider Electric"}),
                    (["0000h", "0002h", "000Ah"], {"vendor": "Carlo Gavazzi"}), (["01.06", "01.07"], {}), (["16-14", "16-30"], {}),
                    (["40001", "40002", "30005"], {}), (["12", "14"], {}), (["0", "1"], {"header": "Offset"})]:
    d = conventions.detect(samples, **kw)
    detect_cases.append({"samples": samples, "opts": kw, "style": d.style, "confidence": d.confidence})

diag_cases = []
for obs, exp, dt, kw in [(770048000, 11750, "uint32", {}), (diagnose.swap_float(50.0), 50.0, "float32", {}), (500, 50.0, "uint16", {}),
                         (231.0, 50.0, "float32", {"neighbours": {"Voltage L1-N": 231.0}}), (50.02, 50.0, "float32", {}),
                         (None, None, "uint16", {"error_text": "Modbus exception 2: illegal data address"}), (65535, 20, "uint16", {}),
                         (1.2e-38, 230.0, "float32", {}), (4.0, 400.0, "uint16", {"mult": 0.1})]:
    h = diagnose.diagnose(obs, exp, dt, **{("error_text" if k == "error_text" else k): v for k, v in kw.items()})
    diag_cases.append({"observed": obs, "expected": exp, "dtype": dt, "opts": kw, "top": h[0].cause})

lib = {d["id"]: d for d in load_base()["devices"]}
ach = next(d for d in lib.values() if d["name"] == "ABB ACH550 VSD")
job = schedule.Job(id="j", site="42 Example St", location=["HVAC", "Chillers"],
                   controllers=[schedule.Controller(id="c1", name="OF-1", ports=[schedule.Port(id="s1", name="S1")])],
                   instances=[schedule.Instance(id="i1", device_id=ach["id"], controller_id="c1", port_id="s1", tag="CHWP", n=1,
                                                type="VSD", unit=4, points=[schedule.PointChoice(point_id=p["id"]) for p in ach["points"]])])
progs, _ = schedule.generate(job, lib)
golden = {"device_id": ach["id"], "ref": progs[0].ref, "display": progs[0].display, "location": progs[0].location,
          "points": [[g.microblock, g.display, g.ref, g.address] for g in progs[0].points]}

out = {"parse": parse_cases, "convert": conv_cases, "detect": detect_cases, "diagnose": diag_cases, "schedule_ach550": golden}
(ROOT / "shared" / "engine_cases.json").write_text(json.dumps(out, indent=1))
print(len(parse_cases), "parse cases;", sum(not c["ok"] for c in parse_cases), "rejections")
