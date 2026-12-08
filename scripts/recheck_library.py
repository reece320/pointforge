"""Library recheck, December 2026 (phase 2): the oldest device maps checked against manufacturer documents.

Run from the repository root after curate_library.py:  python scripts/recheck_library.py
Edits library/base.json in place and is idempotent (safe to run twice).

For each device below, every register address was compared with the manufacturer's document. Points that
match are marked confidence 'vendor_doc' with a dated evidence line; scaling, data types and notes come from
the same document. Anything the document does not settle is left as it was and flagged in the notes.
"""
from __future__ import annotations

import json
import sys
from pathlib import Path

ROOT = Path(__file__).resolve().parents[1]
sys.path.insert(0, str(ROOT / "backend"))

from pointforge.domain import address as A  # noqa: E402
from pointforge.domain.address import CanonicalPoint  # noqa: E402
from pointforge.library.build import BASE, public_copy  # noqa: E402

CHECKED = "Dec 2026"

# id -> [(label, url)] documents used for the check (shown first in 'Datasheet & downloads')
DOCS: dict[str, list[tuple[str, str]]] = {
    "abb-ach550-vsd": [
        ("ACH550 embedded fieldbus (EFB) Modbus manual", "https://library.e.abb.com/public/25ba8ab3f04e2266c12572e9004ffafe/EN_ACH550_EFB_D.pdf"),
        ("ACS550 user manual (actual signal group 01 resolutions)", "https://library.e.abb.com/public/f27ad79f4a929f98c1257362003dfcb2/EN_ACS550_02_U2_UM_C_A4_LowScreenRes.pdf"),
    ],
    "danfoss-hvac-vsd": [
        ("VLT HVAC Drive FC 102 programming guide (parameter lists and conversion indexes)", "https://assets.danfoss.com/documents/435027/AU430028034214en-001901.pdf"),
    ],
    "danfoss-vlt-6000-vsd": [
        ("VLT 2800 / 6000 / 8000 Modbus RTU instructions", "https://assets.danfoss.com/documents/273298/AQ361180227123en-000201.pdf"),
    ],
    "iem3000-series-schneider-meter": [
        ("iEM3100 / iEM3200 / iEM3300 user manual DOCA0005EN-14 (Modbus registers)", "https://docs.rs-online.com/8423/A700000014066047.pdf"),
    ],
    "moxa-e1200-series": [
        ("ioLogik E1200 series user manual (Modbus address tables)", "https://pct.wiki.uib.no/images/2/29/Moxa-iologik-e1200-series-manual-v15.10.pdf"),
    ],
    "moxa-e1211-series": [
        ("ioLogik E1200 series user manual (Modbus address tables)", "https://pct.wiki.uib.no/images/2/29/Moxa-iologik-e1200-series-manual-v15.10.pdf"),
    ],
    "ebm-papst-ec-fans": [
        ("MODBUS checklist - troubleshooting guide for MODBUS control", "https://ebmpapst.com/content/dam/ebm-papst/media/information/MODBUS_Checklist_-_Troubleshooting_guide_for_MODBUS_control.pdf"),
    ],
}

# id -> {point name: dict of field updates}. 'access' R for measured values the drive will not accept writes to.
ACH550 = {
    "VSD Control Word": dict(notes_add="Register 40001 = control word (ABB DRV profile, 5305 = 0 or 2)."),
    "VSD Speed Control": dict(notes_add="Register 40002 = reference 1; 0-20000 = 0-100 % of the scaling in 1104/1105."),
    "VSD Revs": dict(access="R", mult="1", units="rpm", notes_add="Parameter 0102 SPEED, 1 rpm."),
    "VSD Frequency": dict(access="R", mult="0.1", units="Hz", notes_add="Parameter 0103 OUTPUT FREQ, 0.1 Hz per count."),
    "VSD Current": dict(access="R", mult="0.1", units="A", notes_add="Parameter 0104 CURRENT, 0.1 A per count."),
    "VSD Power": dict(access="R", mult="0.1", units="kW", notes_add="Parameter 0106 POWER, 0.1 kW per count."),
    "VSD Temp": dict(access="R", mult="0.1", units="°C", notes_add="Parameter 0110 DRIVE TEMP, 0.1 °C per count."),
    "VSD Hours": dict(access="R", mult="1", units="h", notes_add="Parameter 0114 RUN TIME (R), 0-9999 h, then rolls over to 0."),
    "VSD Energy": dict(access="R", mult="1", units="kWh", notes_add="Parameter 0115 KWH COUNTER (R), 0-9999 kWh, then rolls over to 0. For a total, also read 0141-0143 (MWh) or trend the rollover."),
    "VSD Status": dict(notes_add="Status word bit 2 RDY_REF (running, following the reference)."),
    "VSD Fault": dict(notes_add="Status word bit 3 TRIPPED."),
    "VSD Warning": dict(notes_add="Status word bit 7 ALARM."),
    "VSD Remote Control": dict(notes_add="Status word bit 9 REMOTE (1 = external control location)."),
}

FC102 = {
    "VSD Control Word": dict(notes_add="Parameter-to-register rule: register = parameter number x 10, sent as register - 1. Control word = 2810 (offset 2809)."),
    "VSD Speed Control": dict(notes_add="Bus reference register 2811 (offset 2810): 0-16384 (4000 hex) = 0-100 %."),
    "VSD Current": dict(dtype="int32", access="R", mult="0.01", units="A", notes_add="Parameter 16-14 Motor current: Int32, conversion index -2 (0.01 A)."),
    "VSD Energy": dict(access="R", mult="1", units="kWh", notes_add="Parameter 15-02 kWh counter: Uint32, kWh."),
    "VSD Hours": dict(access="R", mult="1", units="h", notes_add="Parameter 15-01 Running hours: Uint32, h."),
    "VSD Power": dict(dtype="int32", access="R", notes_add="Parameter 16-10 Power [kW]: Int32 per the programming guide. Check the conversion index for your firmware before you set a multiplier."),
    "VSD Frequency": dict(access="R", mult="0.1", units="Hz", notes_add="Parameter 16-13 Frequency: Uint16, conversion index -1 (0.1 Hz)."),
    "VSD Revs": dict(dtype="int32", access="R", mult="1", units="rpm", notes_add="Parameter 16-17 Speed [RPM]: Int32, rpm."),
    "VSD Temp": dict(access="R", mult="1", units="°C", notes_add="Parameter 16-34 Heatsink temp.: Uint8 in the register, °C."),
    "VSD Status": dict(access="R", notes_add="Parameter 16-03 Status word bit 11 = running."),
    "VSD Fault": dict(access="R"),
    "VSD Warning": dict(access="R", notes_add="Status word bit 7 = warning."),
    "VSD Remote Control": dict(access="R", notes_add="Status word bit 9 = bus control possible (not in local / hand)."),
}

VLT6000_NOTE = ("Rule confirmed in the Danfoss VLT 2800/6000/8000 Modbus RTU instructions: register = parameter number x 10, "
                "sent as register - 1. Confirm the parameter number of each readout against the drive's own parameter list.")
VLT6000 = {
    "VSD Status": dict(access="R", notes_add="Status word bit 11 = running (confirmed)."),
    "VSD Fault": dict(access="R", notes_add="Status word bit 3 = trip (confirmed). Bit 6 = trip lock."),
    "VSD Warning": dict(access="R", notes_add="Status word bit 7 = warning (confirmed)."),
}

MOXA_SETUP = [
    "Modbus TCP device (port 502). Firmware: update before you start; values may not hold on power loss on old firmware.",
    "Set the channel modes (DI / counter, DO / pulse) in the web interface first. See the MOXA user manual.",
]

EBM_SETUP = [
    "Comms default: 19200 baud, 8E1, address 1.",
    "D101 (set value source) must be 1 = RS485 before the fan follows the bus speed set value (D001).",
    "D103 (storing set value) must be 0, or every set value write goes to EEPROM and wears it out.",
    "After writing EEPROM parameters (D100 and above), write D000 = 2 (parameter reset) to activate them. The EEPROM takes about 100,000 writes, so never write these in a loop.",
    "Actual speed (rpm) = D010 / 64000 x D119 (max speed).",
]


def rebuild(p: dict) -> None:
    cp = CanonicalPoint(p["table"], p["offset"], p["dtype"], p["bit"])
    text = A.build(cp, "XX", prefix="mtcpip" if p["transport"] == "tcp" else "modbus")
    A.round_trip(cp, 1)
    p["supplied"] = text


def confirm(dev: dict, doc: str, updates: dict | None = None, only: set[str] | None = None) -> int:
    n = 0
    line = f"Address checked against {doc} ({CHECKED})"
    for p in dev["points"]:
        if only is not None and p["name"] not in only:
            continue
        u = dict((updates or {}).get(p["name"], {}))
        add = u.pop("notes_add", "")
        p.update(u)
        if add and add not in p["notes"]:
            p["notes"] = (p["notes"] + " " + add).strip() if p["notes"] else add
        if "dtype" in u:
            rebuild(p)
        p["confidence"] = "vendor_doc"
        p["evidence"] = [e for e in p["evidence"] if not e.startswith("Address checked against")] + [line]
        n += 1
    return n


def add_docs(dev: dict) -> None:
    mine = [{"label": lbl, "url": url, "kind": "document"} for lbl, url in DOCS.get(dev["id"], [])]
    urls = {d["url"] for d in mine}
    dev["docs"] = mine + [d for d in dev.get("docs", []) if d["url"] not in urls]


def main() -> None:
    lib = json.loads(BASE.read_text(encoding="utf-8"))
    devs = {d["id"]: d for d in lib["devices"]}
    counts: dict[str, int] = {}

    d = devs["abb-ach550-vsd"]
    counts[d["id"]] = confirm(d, "the ABB ACH550 EFB manual", ACH550)
    d["setup"] = [s for s in d["setup"] if not s.startswith("Reverse FLOAT")] + [
        "No 32-bit points, so the word-order setting does not matter.",
        "Profile: these addresses assume the ABB DRV profile (5305 = 0 or 2). With the DCU profile (5305 = 1) the status bits differ.",
        "Registers 40101+ map to parameter numbers (40000 + parameter): e.g. 40104 = 0104 CURRENT.",
    ] if not any(s.startswith("Profile:") for s in d["setup"]) else d["setup"]

    d = devs["danfoss-hvac-vsd"]
    counts[d["id"]] = confirm(d, "the Danfoss FC 102 programming guide", FC102)

    d = devs["danfoss-vlt-6000-vsd"]
    counts[d["id"]] = confirm(d, "the Danfoss VLT 6000 Modbus RTU instructions", VLT6000, only=set(VLT6000))
    for p in d["points"]:
        if p["name"] not in VLT6000:
            p["access"] = "R"
            if VLT6000_NOTE not in p["notes"]:
                p["notes"] = (p["notes"] + " " + VLT6000_NOTE).strip()
    if VLT6000_NOTE not in d["setup"]:
        d["setup"].append(VLT6000_NOTE)

    for i in ("moxa-e1200-series", "moxa-e1211-series"):
        d = devs[i]
        counts[i] = confirm(d, "the MOXA ioLogik E1200 user manual")
        d["setup"] = MOXA_SETUP + ["Discrete inputs 10001-10016 (DI0-DI15)." if i.endswith("e1200-series") else "Coils 00001-00016 (DO0-DO15)."]

    d = devs["ebm-papst-ec-fans"]
    counts[d["id"]] = confirm(d, "the ebm-papst MODBUS checklist")
    head = d["setup"][0]
    d["setup"] = [head] + EBM_SETUP + [s for s in d["setup"][1:] if s not in EBM_SETUP and s != "Notes: No S/S"] + ["No start/stop point: the fan runs when the set value is above zero."]
    d["setup"] = list(dict.fromkeys(d["setup"]))

    d = devs["iem3000-series-schneider-meter"]
    counts[d["id"]] = confirm(d, "Schneider DOCA0005EN-14")

    for i in DOCS:
        add_docs(devs[i])
    public_copy(lib)
    BASE.write_text(json.dumps(lib, separators=(",", ":")))
    for i, n in counts.items():
        print(f"{i}: {n} points confirmed")


if __name__ == "__main__":
    main()
