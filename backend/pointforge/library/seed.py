"""Seed migration: company Modbus documentation -> device library (library.json).

Inputs (all in fixtures/ and docs/):
  - modbus_devices_register_261202.xlsx  : device sheets (notes, setup notes, sources)
  - docs/modbus_register_points_validated.csv : validated + corrected canonical addresses, issues, status
  - pm5300_alc_bms_modbus_points.xlsx    : Schneider PM5300 sheet
Corrections from docs/HLI_MODBUS_SHEET_REVIEW.md are applied here (LEGACY_FIXES), and the CHWP 1 VSD
Network IO report evidence marks the proven ACH550 points field_verified.

Run:  python -m pointforge.library.seed  (writes frontend/public/data/library.json)
"""
from __future__ import annotations

import csv
import json
import re
import sys
from collections import defaultdict
from pathlib import Path
from typing import Any, Optional

import openpyxl

from ..domain.address import AddressError, parse

ROOT = Path(__file__).resolve().parents[3]
FIX = ROOT / "fixtures"
DOCS = ROOT / "docs"
SKIP_SHEETS = {"Device Index", "Point Search", "Device Register", "All Points", "Info", "Modbus Addressing Notes"}

CHWP_EVIDENCE = "Network IO report, 42 Example St / HVAC / Chillers / CHWP 1 VSD Data (unit 4): live values plausible"
ACH550_VERIFIED = {"VSD Revs", "VSD Frequency", "VSD Current", "VSD Power", "VSD Energy", "VSD Status", "VSD Fault",
                   "VSD Warning", "VSD Remote Control"}

ABB_CW_NOTE = ("Company sheet uses Start 1279 / Stop 1278, which hold RESET (bit 7) high so the BMS can't reset a "
               "trip. Library default: Run 1151, Stop 1150, Reset = pulse +128 (1279) then back. Decision O4.")

# (sheet, point) -> changes applied on top of the validated CSV (HLI_MODBUS_SHEET_REVIEW.md §4)
LEGACY_FIXES: dict[tuple[str, Optional[str]], dict[str, Any]] = {
    ("ABB ACH580 VSD", "VSD Temp"): {
        "address": "modbus://Uint/40511/{unit}", "name": "VSD Drive Temp (% of trip)", "units": "%", "mult": "1",
        "note": "Was 403501 (35.01 = motor estimated temperature). Drive temperature is 05.11 (% of trip level).",
        "resolved": True},
    ("MOXA E1200 Series", None): {
        "moxa_di": True,
        "note": "Was Uint32 counter registers (30017+). On/off status is discrete input Di 10001-10016.",
        "resolved": True},
    ("EBM Papst EC Fans", "Speed Control (ANO)"): {
        "mult": "640", "units": "% (0-100) -> 0-64000",
        "note": "Write % x 640 (0-64000), not x65536. Set D101 = 1 (set value source = RS485). V6 open-loop firmware differs: confirm firmware.",
        "resolved": True},
    ("ABB ACH550 VSD", "VSD Control Word"): {"note": ABB_CW_NOTE, "logic": "Run 1151 / Stop 1150 / Reset pulse 1279"},
    ("ABB ACH580 VSD", "VSD Control Word"): {"note": ABB_CW_NOTE, "logic": "Run 1151 / Stop 1150 / Reset pulse 1279"},
    ("Danfoss HVAC VSD", "VSD Fault"): {"note": "Was BIT06 (bit 6 = trip lock only). Ordinary trips are bit 3.", "resolved": True},
    ("Optidrive VSD", "VSD Status"): {"note": "Hard-coded unit 2 replaced with the device unit ID.", "resolved": True},
    ("iEM3000 Series Schneider Meter", "Apparent Energy In (site point)"): {
        "name": "Active Energy Import (Wh, low 32 bits)", "units": "Wh",
        "note": "Low 32 bits of Int64 total active energy import (Wh), not apparent energy. Prefer Float 445100 (kWh).",
        "resolved": True},
}

CONF_MAP = {"Researched - from vendor doc": "vendor_doc", "Researched - confirm offset on site": "confirm_offset",
            "Researched - inferred (low confidence)": "inferred", "Site sheet (legacy) - reviewed": "site_sheet",
            "Site sheet (legacy) - corrected": "site_sheet"}


def slug(s: str) -> str:
    return re.sub(r"[^a-z0-9]+", "-", s.lower()).strip("-")


def read_register_sheets(path: Path) -> list[dict]:
    """Parse the device sheets of the Modbus Devices Register workbook."""
    wb = openpyxl.load_workbook(path, data_only=True, read_only=True)
    devs = []
    for ws in wb.worksheets:
        if ws.title in SKIP_SHEETS:
            continue
        rows = [[("" if v is None else str(v).strip()) for v in r] for r in ws.iter_rows(values_only=True)]
        d = {"sheet": ws.title, "title": rows[0][0] if rows else "", "meta": "", "status": "", "points": [],
             "setup": [], "sources": []}
        section, mode = None, "pre"
        for i, r in enumerate(rows):
            if not r:
                continue
            if i == 1:
                d["meta"] = r[0]
            if i == 3 and len(r) > 1:
                d["status"] = r[1]
            if r[0] == "#" and len(r) > 2 and r[1] == "Point":
                mode = "pts"
                continue
            if r[0].startswith("SETUP NOTES"):
                mode = "setup"
                continue
            if r[0] in ("SOURCES", "DOWNLOAD LINKS"):
                mode = r[0]
                continue
            if mode == "pts":
                if r[0] == "" and len(r) > 2 and r[1] and not r[2]:
                    section = r[1]
                    continue
                if len(r) > 2 and (r[1] or r[2]):
                    p = dict(zip(["n", "point", "addr", "mult", "units", "rw", "conf", "notes"], (r + [""] * 8)[:8]))
                    p["section"] = section
                    d["points"].append(p)
            elif mode == "setup" and len(r) > 1 and (r[1] or r[0]):
                d["setup"].append(r[1] or r[0])
            elif mode == "SOURCES" and len(r) > 1 and r[1]:
                d["sources"].append(r[1])
        devs.append(d)
    return devs


_WO_HIGH = re.compile(r"(reverse[^=.;]{0,45}=\s*'?yes|set to 'yes'|high word first|high[- ]order (?:word|register) first|"
                      r"msw first|most significant (?:word|register) first|msw at lower|hi register first|"
                      r"upper 16 bits in the lowest|big-endian|big endian|msr first)")
_WO_LOW = re.compile(r"(reverse[^=.;]{0,45}=\s*'?no\b|low word first|low-word-first|lsw first|lsw at lower|"
                     r"least-significant 16 bits[^.]{0,40}lower|float reverse word|low-order word first|cdab)")
_WO_TENTATIVE = re.compile(r"(not stated|verify|test |tbc|assume|most likely|normally|start with|check)")


def word_order(setup: list[str], has_32bit: bool) -> dict:
    if not has_32bit:
        return {"value": "n/a", "confidence": "high", "evidence": "No 32-bit points"}
    sentences = [s for line in setup for s in re.split(r"(?<=[.;])\s+", line)]
    rel = [s for s in sentences if re.search(r"word|reverse|endian|lsw|msw|msr|cdab", s, re.I)]
    text = " ".join(rel).lower()
    hi, lo = _WO_HIGH.search(text), _WO_LOW.search(text)
    explicit = re.search(r"reverse[^=.;]{0,45}=\s*'?(yes|no)\b", text)
    if explicit:
        value = "high_first" if explicit.group(1) == "yes" else "low_first"
    elif hi and not lo:
        value = "high_first"
    elif lo and not hi:
        value = "low_first"
    elif hi and lo:
        value = "high_first" if hi.start() < lo.start() else "low_first"
    else:
        return {"value": "unknown", "confidence": "low", "evidence": (rel[0] if rel else "Word order not stated")[:300]}
    conf = "low" if _WO_TENTATIVE.search(text) else "high"
    return {"value": value, "confidence": conf, "evidence": " ".join(rel)[:400]}


def _access(rw: str, table: str) -> str:
    rw = rw.strip().upper().replace(" ", "")
    if rw in ("R", "RO"):
        return "R"
    if rw in ("W", "WO"):
        return "W"
    if rw in ("R/W", "RW"):
        return "RW"
    return "RW" if table in ("coil", "holding_register") else "R"


def _issues(text: str) -> list[dict]:
    out = []
    for part in [x.strip() for x in text.split(" | ") if x.strip()]:
        m = re.match(r"(ERROR|WARNING|INFO)\s*(V\d+)?:?\s*(.*)", part)
        if m:
            out.append({"sev": m.group(1).lower(), "rule": m.group(2) or "REVIEW", "msg": m.group(3).strip()})
    return out


def build_library() -> dict:
    sheets = {d["sheet"]: d for d in read_register_sheets(FIX / "modbus_devices_register_261202.xlsx")}
    rows_by_sheet: dict[str, list[dict]] = defaultdict(list)
    with open(DOCS / "modbus_register_points_validated.csv", newline="") as f:
        for r in csv.DictReader(f):
            rows_by_sheet[r["Device sheet"]].append(r)

    devices = []
    for sheet, rows in rows_by_sheet.items():
        sh = sheets[sheet]
        if len(sh["points"]) != len(rows):
            raise RuntimeError(f"{sheet}: workbook has {len(sh['points'])} points, CSV has {len(rows)}")
        legacy = sh["status"].startswith("Existing")
        meta = [m.strip() for m in sh["meta"].split("·")]
        rid, cat, man, proto = (meta + ["", "", "", ""])[:4]
        points = []
        for i, (r, src) in enumerate(zip(rows, sh["points"])):
            assert r["Point"] == src["point"], (sheet, r["Point"], src["point"])
            canon = r["ALC address (canonical / corrected)"]
            if not canon:
                continue  # BACnet reference, formula or TBC row: not a Modbus point
            fix = LEGACY_FIXES.get((sheet, r["Point"])) or LEGACY_FIXES.get((sheet, None)) or {}
            name = fix.get("name", r["Point"])
            if fix.get("address"):
                canon = fix["address"]
            if fix.get("moxa_di"):
                n = int(re.sub(r"\D", "", r["Point"]))
                canon = f"mtcpip://Di/{10001 + n}/1/{{ip}}"
            a = parse(canon)
            issues = _issues(r["Issues"])
            if fix.get("resolved"):
                issues = [dict(x, sev="info", msg="Corrected: " + x["msg"]) if x["sev"] in ("error", "warning") else x
                          for x in issues]
            blocked = any(x["sev"] == "error" for x in issues)
            notes = src["notes"]
            if fix.get("note"):
                notes = (fix["note"] + " " + notes).strip()
            conf = CONF_MAP.get(r["Library import status"], "vendor_doc")
            status = "reviewed" if legacy else "draft"
            evidence = []
            if sheet == "ABB ACH550 VSD" and r["Point"] in ACH550_VERIFIED:
                status = "field_verified"
                evidence.append(CHWP_EVIDENCE)
            points.append({
                "id": f"p{i + 1}", "name": name, "section": r["Section"] or None,
                "table": a.point.table, "offset": a.point.offset, "dtype": a.point.dtype, "bit": a.point.bit,
                "transport": "tcp" if a.prefix == "mtcpip" else "rtu",
                "fixed_unit": None if a.unit == "{unit}" else int(a.unit),
                "access": _access(r["R/W"], a.point.table),
                "mult": fix.get("mult", r["Multiplier"]) or "", "units": fix.get("units", r["Units"]) or "",
                "notes": notes, "logic": fix.get("logic", ""), "confidence": conf, "status": status,
                "issues": issues, "blocked": blocked, "evidence": evidence,
                "supplied": r["ALC address (as supplied)"],
            })
        has32 = any(p["dtype"] in ("uint32", "int32", "float32") for p in points)
        devices.append({
            "id": slug(sheet), "register_id": rid, "name": sheet, "title": sh["title"], "category": cat,
            "manufacturer": man, "protocol": proto, "source": "Modbus Devices Register 261202_RA",
            "status": "reviewed" if legacy else "draft", "legacy_site_sheet": legacy,
            "sheet_status": sh["status"], "word_order": word_order(sh["setup"], has32),
            "setup": [s for s in sh["setup"] if s], "sources": [s for s in sh["sources"] if s], "points": points,
        })
    devices.append(pm5300())
    devices.sort(key=lambda d: (d["manufacturer"].lower(), d["name"].lower()))
    return {"version": 1, "generated_from": ["modbus_devices_register_261202.xlsx", "modbus_register_points_validated.csv",
                                             "pm5300_alc_bms_modbus_points.xlsx"], "devices": devices}


def pm5300() -> dict:
    wb = openpyxl.load_workbook(FIX / "pm5300_alc_bms_modbus_points.xlsx", data_only=True)
    ws = wb["BMS Points"]
    rows = list(ws.iter_rows(values_only=True))
    hdr = next(i for i, r in enumerate(rows) if r and r[0] == "Point")
    points = []
    for i, r in enumerate(rows[hdr + 1:]):
        if not r or not r[0] or not r[3]:
            continue
        point, reg, alc_reg, addr, mb, dt, nregs, units, catg, acc, notes = (list(r) + [None] * 11)[:11]
        a = parse(str(addr))
        points.append({
            "id": f"p{i + 1}", "name": str(point), "section": catg, "table": a.point.table, "offset": a.point.offset,
            "dtype": a.point.dtype, "bit": a.point.bit, "transport": "tcp", "fixed_unit": None,
            "access": _access(str(acc or ""), a.point.table), "mult": "", "units": units or "",
            "notes": f"Schneider register {reg}. " + (notes or ""), "logic": "", "confidence": "vendor_doc",
            "status": "draft", "issues": [], "blocked": False, "evidence": [], "supplied": str(addr)})
    setup = [f"{r[0]}: {r[1]}" for r in wb["ALC Setup Notes"].iter_rows(min_row=2, values_only=True) if r and r[0]]
    setup.insert(0, "Unit ID: 255 (or 0) for a meter connected directly over TCP; 1-247 for a serial meter behind a "
                    "gateway. (The sheet's default of 1 is corrected.)")
    return {"id": "schneider-pm5300-alc-sheet", "register_id": "PM5300", "name": "Schneider PM5100/PM5300 (ALC sheet)",
            "title": "Schneider PowerLogic PM5100/PM5300 - ALC BMS points", "category": "Electrical Meter",
            "manufacturer": "Schneider Electric", "protocol": "TCP / RTU", "source": "PM5300_ALC_BMS_Modbus_Points.xlsx",
            "status": "draft", "legacy_site_sheet": False, "sheet_status": "Untested company sheet",
            "word_order": {"value": "high_first", "confidence": "high", "evidence": "Float word order: high word first (big-endian)."},
            "setup": setup, "sources": ["PM51xx_PM53xx_PMC_Register_List_v2011_v2021_R01.xls"], "points": points,
            "default_tcp_unit": 255}


UPDATES_DIR = ROOT / "library_updates"


def apply_updates(lib: dict, files: list[Path]) -> dict:
    """Fold technicians' updates files (exported from the app, committed by a lead) into the library.

    Devices are added, or replace a device with the same id. Verifications mark points
    field-verified with their site evidence. Change requests are listed for the lead,
    never applied automatically. Returns a summary.
    """
    by_id = {d["id"]: d for d in lib["devices"]}
    summary = {"files": 0, "devices": 0, "verifications": 0, "unmatched": 0, "changes": []}
    for f in sorted(files):
        data = json.loads(f.read_text(encoding="utf-8"))
        if data.get("format") != "pointforge-updates":
            raise ValueError(f"{f.name}: not a PointForge updates file")
        summary["files"] += 1
        who = data.get("from") or f.stem
        for dev in data.get("devices", []):
            dev = {k: v for k, v in dev.items() if k not in ("custom", "kind")}
            dev.setdefault("sources", []).append(f"Added on site ({who}, {f.name})")
            if dev["id"] in by_id:
                lib["devices"] = [d for d in lib["devices"] if d["id"] != dev["id"]]
            lib["devices"].append(dev)
            by_id[dev["id"]] = dev
            summary["devices"] += 1
        for v in data.get("verifications", []):
            dev = by_id.get(v["device_id"])
            pt = next((p for p in dev["points"] if p["id"] == v["point_id"]), None) if dev else None
            if not pt:
                summary["unmatched"] += 1
                continue
            pt["status"] = "field_verified"
            note = f"Verified on site {v.get('count', 1)}x (last: {v.get('last_site', '?')}, {str(v.get('last_at', ''))[:10]}, observed {v.get('observed', '')})"
            if note not in pt.setdefault("evidence", []):
                pt["evidence"].append(note)
            summary["verifications"] += 1
        for c in data.get("changes", []):
            summary["changes"].append(f"{c.get('device_name')} / {c.get('point_name')}: {c.get('text')} ({c.get('evidence', '')})")
    return summary


def public_copy(lib: dict) -> None:
    """The app's library.json is served publicly: keep the register data, drop where it came from.

    Removes each device's source document names. Engineering notes, corrections and word-order
    reasoning stay, because technicians need them on site.
    """
    lib.pop("generated_from", None)
    for d in lib["devices"]:
        d["source"] = ""
        d["sources"] = []
        # setup notes that open by naming the source document: keep only the engineering after it
        setup = []
        for line in d.get("setup", []):
            if line.lower().startswith("source"):
                parts = re.split(r"\.\s+(?=[A-Z('])", line, maxsplit=1)
                line = parts[1].strip() if len(parts) > 1 else ""
            if line:
                setup.append(line)
        d["setup"] = setup


def main(argv: list[str]) -> None:
    out = Path(argv[1]) if len(argv) > 1 else ROOT / "frontend" / "public" / "data" / "library.json"
    lib = build_library()
    files = list(UPDATES_DIR.glob("*.json")) if UPDATES_DIR.is_dir() else []
    if files:
        s = apply_updates(lib, files)
        print(f"Updates: {s['files']} files, {s['devices']} devices, {s['verifications']} verifications"
              + (f", {s['unmatched']} not matched" if s["unmatched"] else ""))
        for c in s["changes"]:
            print(f"  Change request (not applied): {c}")
    public_copy(lib)
    out.parent.mkdir(parents=True, exist_ok=True)
    out.write_text(json.dumps(lib, separators=(",", ":")))
    n = sum(len(d["points"]) for d in lib["devices"])
    print(f"{len(lib['devices'])} devices, {n} points -> {out}")


if __name__ == "__main__":
    main(sys.argv)
