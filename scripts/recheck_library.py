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


# ----------------------------------------------------------------------------------------- tier 2
DOCS.update({
    "finder-7m-24-7m-38-meter": [
        ("7M.24 / 7M.38 user manual (Modbus tables)", "https://cdn.findernet.com/app/uploads/manual7M38_EN.pdf"),
        ("7M.24 / 7M.38 Modbus communication protocol (third-party copy)", "https://communityarchive.victronenergy.com/storage/attachments/modbus-7m24-7m38-v2-30062021.pdf"),
    ],
    "rayleigh-ri-d35-1ph-meter": [
        ("RI-D35-100-C installation and operation (Modbus register list, page 2)", "https://cdn.shopify.com/s/files/1/0556/0283/9744/files/OP_RI-D35-100-C_OP663-V01.pdf"),
    ],
    "dwyer-msx-magnesense": [
        ("Series MSX instruction manual (BACnet / Modbus)", "https://assets.dwyeromega.com/manuals-do/MSX_Instruction_Manual_(BACnet_Modbus).pdf"),
    ],
    "siemens-7kt-pac1600": [
        ("7KT multimeter PAC1600 manual 08/2018 (section 6.4 Modbus registers)", "https://assets.new.siemens.com/siemens/assets/api/uuid:4669b2cb-315b-469c-b196-b8720b47e30f/manuale-7kt-multimetri-pac1600.pdf"),
    ],
})

FINDER_SETUP = [
    "Comms: RS485 Modbus RTU on 7M.38.8.400.0212 / .0312. Factory address 33 (non-configured meters), 19200 bit/s default (1200-115200). Function 04 for measurements (3xxxx), 03/06/16 for settings (4xxxx).",
    "Addressing (confirmed): Finder's worked example reads U1 '30107' with start address 0x006B = 107, so the wire address is the number minus 30000 and ALC uses the printed number + 1 (Frequency 32498 -> ALC 32499).",
    "Word order (confirmed): the T_float example 123.45 = 42F6 E666 is high word first -> ALC 'Reverse FLOAT/32 bit Integer' = Yes.",
    "Measurements refresh every 1 s; energy counters every 40 ms. 7M.24 (single phase) has no L2/L3 values.",
]

# RI-D35: register -> (name, units). Read from the rendered table on page 2 of the datasheet.
RID35 = [("Total Active Energy", "kWh"), ("Import Active Energy", "kWh"), ("Export Active Energy", "kWh"),
         ("Total Reactive Energy", "kVArh"), ("Import Reactive Energy", "kVArh"), ("Export Reactive Energy", "kVArh"),
         ("Apparent Energy", "kVAh"), ("Active Power", "kW"), ("Reactive Power", "kVAr"), ("Apparent Power", "kVA"),
         ("Voltage L-N", "V"), ("Current", "A"), ("Power Factor", ""), ("Frequency", "Hz"),
         ("Max Demand Active Power", "kW"), ("Max Demand Reactive Power", "kVAr"), ("Max Demand Apparent Power", "kVA")]
RID35_PAIRING = ("Name-to-address pairing corrected Dec 2026 from the rendered register table (page 2): 30001 Total kWh, 30003 Import kWh, "
                 "30005 Export kWh, 30007-30011 kvarh, 30013 kVAh, 30015-30019 kW/kvar/kVA, 30021 Voltage, 30023 Current, 30025 PF, "
                 "30027 Frequency, 30029-30033 max demand. Earlier versions of this entry had 16 of the 17 names on the wrong register.")

PAC1600_ADDR = ("Addressing: the PAC1600 table is the Lovato DMG table (same addresses, units and 2FF0H command register). Lovato states the "
                "query address = table address - 1, so ALC = 40000 + table address (0002H V L1-N -> 40002). Siemens' own manual does not "
                "say; confirm with V L1-N on first read (if it reads garbage, try 40003).")
PAC1600_ENERGY = [("Total active energy import (low 32 bits)", 0x1B20, "kWh"), ("Total active energy export (low 32 bits)", 0x1B24, "kWh"),
                  ("Total reactive energy import (low 32 bits)", 0x1B28, "kVArh"), ("Total reactive energy export (low 32 bits)", 0x1B2C, "kVArh"),
                  ("Total apparent energy (low 32 bits)", 0x1B30, "kVAh")]

# ------------------------------------------------------------------------------- tier 2, batch 2
DOCS.update({
    "temperzone-uc8": [("UC8 Modbus RTU communications (issue 5, software 2.0.9)", "https://tez-aus-east-xperience-staging.azurewebsites.net/getmedia/33845b9a-f195-4089-a9cc-80385e2c18c5/UC8_Modbus_Communications_v5_0218.pdf")],
    "temperzone-uc7": [("UC7 Modbus RTU communications (v13)", "https://tez-aus-east-xperience-staging.azurewebsites.net/getmedia/95f55cbd-bcf9-4184-9462-ebf902b39f6a/UC7_Modbus_Communications_v13_0516.pdf")],
    "actronair-icuno-mod": [("ICUNO-MOD installation and commissioning guide (9590-3013)", "https://docs.actronair.com.au/wp-content/uploads/9590-3013-ICUNO-MOD-Installation-and-Comm-Guide.pdf")],
    "actronair-icamib-mod": [("ICAMIB-MOD installation and commissioning guide (9590-3012)", "https://actronair.com.au/wp-content/uploads/2020/12/9590-3012-ICAMIB-MOD-Installation-and-Comm-Guide.pdf")],
    "eh-promag-400-w400-modbus": [
        ("Proline Promag 400 Modbus RS485 description of device parameters (GP01045D)", "https://bdih-download.endress.com/file/005056A5E3831EDC9FD770D7B0E060D2/GP01045DEN_0221-00.pdf"),
        ("Promag 400 register information Modbus RS485 (SD01379D)", "https://bdih-download.endress.com/files/DLA/0600F01300141ED49CFC03323A2DDCF0/SD01379DEN_0114.pdf")],
    "wilo-cif-modbus-rtu": [("Wilo Modbus RTU CIF / IF module - functional description and data points", "https://cms.media.wilo.com/cdndoc/wilo181064/1486059/wilo181064.html")],
    "rosenberg-ba601-ec": [("BA601 Modbus complete instruction guide (V3)", "https://www.rosenberg-gmbh.com/app/uploads/2025/11/BA601-2_V3_Complete-Instruction-Guide.pdf")],
    "lg-pmbusb00a-modbus-gateway": [("LG gateway leaflet with the PMBUSB00A Modbus memory map", "https://www.lg.com/gr/business/download/airsolution/Gateway_Leaflet[20230321_185543277].pdf")],
    "vertiv-coolloop-screw-icom3": [("CoolLoop Chiller Screw communication points list (SL-80340 Rev A)", "https://www.vertiv.com/4aad3b/globalassets/shared/80340-coolloop-chiller-screw-communication-rev-a_10-25.pdf")],
    "aermec-moducontrol-bms": [("Aermec BMS Moducontrol BACnet / Modbus variable list (6205750_03)", "https://aermec.com/download?id=4500")],
})

ICUNO_ADDR = ("Addressing (confirmed): the ICUNO-MOD guide's troubleshooting says that if register 405 (BMS card software version) "
              "reads 0 and 406 reads a value, a plus-one offset must be added to every register. So the guide's numbers are wire "
              "addresses: ALC = 40001 + register (405 -> 40406). All registers are 16-bit holding (U16 / I16).")
EH_ADDR = ("Addressing (confirmed): GP01045D section 6.1.2 maps register 2007 (mass flow) to Modicon 32007, and the scan-list "
           "parameter takes 'the register address (1-based)'. So ALC = 40000 + printed register (FC03 and FC04 read the same data).")
WILO_ADDR = ("Addressing (confirmed): Wilo states 'All register addresses are raw addresses as they are transferred over the trunk' "
             "and its commissioning check reads input register 700 as 30701. So ALC = 40001 / 30001 + the listed address.")

DOCS.update({
    "optidrive-vsd": [("Invertek AN-ODV-3-038 Optidrive Eco Modbus RTU register map", "https://www.wolfautomation.com/content/invertek-eco-an-odv-3-038-appnote-21.pdf")],
    "carrier-30rqm-pic6-1": [("Carrier 30RQM PIC6.1 controls, start-up, operation and service (30RQM-1SS)", "https://www.shareddocs.com/hvac/docs/1005/Public/0C/30RQM-1SS.pdf")],
    "carrier-23xrv-pic6": [("Carrier 23XRV PIC6 start-up, operation and maintenance (23XRV-1T)", "https://www.shareddocs.com/hvac/docs/1005/Public/08/23XRV-1T.pdf")],
    "edmi-atlas-via-sbs-modbus-duo": [("SBS Modbus Duo quick start guide Rev 3", "https://cdn.shopify.com/s/files/1/0556/0283/9744/files/SBS_Modbus_Duo_-_Quick_Start_Guide_-_Rev_3.pdf")],
    "aermec-pco5-bms": [("Aermec BMS pCO5 serial protocol (5806600_00)", "https://aermec.com/download?id=5523")],
    "janitza-umg-509-pro-512-pro": [("Janitza UMG 512 user manual", "https://www.elmark.com.pl/uploaded/materialy/Janitza/Produkty/UMG%20512/Dokumentacja/Janitza-Manual-UMG512-en.pdf")],
})

OPTI_ADDR = ("Addressing (confirmed): AN-ODV-3-038 numbers holding registers from 1 and notes that some masters treat holding "
             "register 1 as address 0, so ALC = 40000 + printed register (register 6 -> 40006). FC03 / FC06 only.")
OPTI = {n: {"access": "R"} for n in ("VSD Current", "VSD Energy", "VSD Fault", "VSD Frequency", "VSD Hours", "VSD Power",
                                      "VSD Remote Control", "VSD Status")}
for n in ("Analog Input 1", "Analog Input 2"):
    OPTI[n] = {"mult": "0.1", "units": "%", "notes": "1000 = 100.0 % (AN-ODV-3-038). Corrected Dec 2026 from 4096 = 100 %."}
CARRIER_ADDR = ("Addressing (confirmed): the Carrier PIC6 Modbus table gives every register in hex and decimal "
                "({ex}), so the numbers are wire addresses: ALC = 40001 / 30001 + register.")
JANITZA_ADDR = ("Addressing (confirmed for the base): the UMG 512 manual's query example reads address 19000 by sending start "
                "address 0x4A38 (= 19000), so the listed addresses are wire addresses: ALC = 40001 + address. The 190xx "
                "measured-value list itself comes from Janitza's separate Modbus address list.")

DOCS.update({
    "ri-d150-g-c": [("Rayleigh RI-D150 operating instructions and Modbus list (OP3069-V01)", "https://www.rayleigh.com/media/uploads/RI-D150_Operating_Instructions_OP3069-V01_13_12_23.pdf")],
    "rayleigh-ri-d461r-dual": [("METSEEMD461R Modbus register list (MOD013-SE V01, Schneider FAQ000236097)", "https://www.se.com/nz/en/faqs/FAQ000236097")],
    "rayleigh-ri-d380": [("Rayleigh RI-D380 operating instructions and Modbus register (OP1006-V02)", "https://www.rayleigh.com/media/uploads/RI-D380_Operating_Instructions_and_Modbus_Register_OP1006-V02.pdf")],
    "rayleigh-ri-d480": [("Rayleigh RI-D480 Modbus registers (RI-D480-C-COMM-V01)", "https://www.rayleigh.com/media/uploads/RI-D480-C-COMM-V01.pdf")],
    "schneider-cm4000-monitor": [("CM4000 register list 15.020 (Schneider FAQ FA235208)", "https://www.se.com/au/en/faqs/FA235208/")],
})

# RI-D150: printed register for each corrected point (doc rows 30064-30068 are the DG energies)
D150_FIX = {"Max Demand Active Power": 30070, "Max Demand Reactive Power": 30072, "Max Demand Apparent Power": 30074,
            "Total Import Active Energy": 30088, "Total Export Active Energy": 30090,
            "Total Import Reactive Energy": 30104, "Total Export Reactive Energy": 30106}
D461R_SETUP = ("Register list confirmed (Dec 2026) against the METSEEMD461R Modbus register list MOD013-SE V01 attached to "
               "Schneider FAQ000236097: identical to the RI-D460 layout (CT2 block 30016-30072 first, CT1 block 30074-30130).")
CM4000_SCALE = ("Scaling: integer values use scale groups read from the meter: Scale A (phase amps) register 3209, B (neutral amps) "
                "3210, D (3-phase volts) 3212, F (power) 3214 - each a power of 10 (ALC 43210, 43211, 43213, 43215). Read them once at "
                "commissioning and set mult = 10^value on the matching points.")
CM4000_ENERGY = ("Energy: Mod10 format, 4 registers each 0..9999 (Wh / VArh); the register list states 'first register is least "
                 "significant': E = R4*1e12 + R3*1e8 + R2*1e4 + R1. Real In 1700, Reactive In 1704, Real Out 1708, Reactive Out 1712, "
                 "Real total 1716, Reactive total 1720, Apparent 1724. Mapped as 4 UINT points with mult to kWh; sum in ALC logic.")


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


def checked(dev: dict, doc: str, why: str = "the document does not say whether its numbers count from 0 or 1") -> int:
    """Numbers and names match the document, but the 0/1 base is still open: keep 'confirm_offset'."""
    line = f"Register numbers and names checked against {doc} ({CHECKED}); {why}"
    for p in dev["points"]:
        p["evidence"] = [e for e in p["evidence"] if not e.startswith("Register numbers and names checked")] + [line]
    return len(dev["points"])


def set_setup(dev: dict, prefix: str, text: str) -> None:
    dev["setup"] = [text if s.startswith(prefix) else s for s in dev["setup"]]
    if text not in dev["setup"]:
        dev["setup"].append(text)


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

    # ---- tier 2
    d = devs["finder-7m-24-7m-38-meter"]
    counts[d["id"]] = confirm(d, "the Finder 7M Modbus table")
    d["setup"] = FINDER_SETUP
    d["word_order"] = {"value": "high_first", "confidence": "high", "evidence": FINDER_SETUP[2]}

    d = devs["rayleigh-ri-d35-1ph-meter"]
    for p, (name, units) in zip(d["points"], RID35):
        printed = 30001 + p["offset"] - 1
        p["name"], p["units"] = name, units
        p["notes"] = (f"Printed {printed} / 0x{p['offset']:02X}. ALC uses the hex column (wire {p['offset']}) -> {printed + 1}; "
                      f"if reads are garbage try printed {printed}.")
    d["setup"] = [RID35_PAIRING if s.startswith("Name-to-address pairing") else s for s in d["setup"]]
    if RID35_PAIRING not in d["setup"]:
        d["setup"].append(RID35_PAIRING)

    d = devs["dwyer-msx-magnesense"]
    counts[d["id"]] = confirm(d, "the Dwyer MSX instruction manual")
    d["setup"] = [("Addressing: the manual numbers registers from 1 (byte-order ranges 1-2000, 2001-4000 ...; 'Coil 1' = zero "
                   "calibration), so ALC = 30000 / 40000 + the printed start address (Pa float, start 5 -> 30005). Function 04 for the "
                   "measurement table, 03/06/16 for the configuration table.") if s.startswith("Addressing:") else s for s in d["setup"]]

    d = devs["siemens-7kt-pac1600"]
    pts = d["points"]
    if not any(p["name"].startswith("Total active energy import") for p in pts):
        for p in pts:  # one-time shift to Lovato's 'table address - 1' (idempotent: only before the energy rows exist)
            p["offset"] -= 1
            rebuild(p)
        for name, addr, units in PAC1600_ENERGY:
            p = dict(pts[0], section="ENERGY", id=f"p{len(pts) + 1}", name=name, offset=addr + 2 - 1, dtype="uint32", mult="0.01", units=units,
                     notes=(f"Doc address {addr:04X}H, 4-word unsigned long-long in {units}/100. This reads the low 32 bits "
                            f"(table {addr + 2:04X}H); it rolls over at about 42,949,672 {units}."),
                     issues=[{"sev": "info", "rule": "V27", "msg": "64-bit source read as 32-bit (low/high half) - check rollover/half"}],
                     evidence=[], confidence="confirm_offset", status="draft")
            rebuild(p)
            pts.append(p)
    d["setup"] = [PAC1600_ADDR if s.startswith("Addressing:") else s for s in d["setup"]]
    d["setup"] = [("Energy: counters are 4-word unsigned long-long (kWh/100) at 1B20H (import), 1B24H (export), 1B28H/1B2CH (kvarh), "
                   "1B30H (kVAh); mapped as their low 32 bits.") if s.startswith("ENERGY") else s for s in d["setup"]]
    for p in pts:
        line = "Name, unit and format checked against the Siemens 7KT PAC1600 manual 08/2018 (Dec 2026); offset follows Lovato"
        p["evidence"] = [e for e in p["evidence"] if not e.startswith("Name, unit and format checked")] + [line]

    # ---- tier 2, batch 2
    for i, doc in (("temperzone-uc8", "the Temperzone UC8 Modbus manual"), ("temperzone-uc7", "the Temperzone UC7 Modbus manual"),
                   ("lg-pmbusb00a-modbus-gateway", "the LG PMBUSB00A memory map"),
                   ("vertiv-coolloop-screw-icom3", "the Vertiv CoolLoop points list SL-80340"),
                   ("aermec-moducontrol-bms", "the Aermec Moducontrol variable list 6205750_03"),
                   ("actronair-icamib-mod", "the ActronAir ICAMIB-MOD guide")):
        counts[i] = checked(devs[i], doc)
    d = devs["actronair-icamib-mod"]
    for p in d["points"]:
        if p["name"] == "Zone 1 Damper Opening":
            p["mult"] = "1"
            p["notes"] = "Reg 5701. The guide gives the unit as 1 % (header '(%)'); if it reads 10x too high, use 0.1."
    d = devs["rosenberg-ba601-ec"]
    counts[d["id"]] = checked(d, "the Rosenberg BA601 guide V3",
                              "the guide prints each register with its hex wire address (41 / 0x29), so ALC = 40001 + register, "
                              "but its function-code table lists 01/05 (coil functions) for 16-bit registers - confirm FC03/FC06 on site")

    d = devs["actronair-icuno-mod"]
    counts[d["id"]] = confirm(d, "the ActronAir ICUNO-MOD guide 9590-3013 Ver. 15")
    set_setup(d, "Addressing", ICUNO_ADDR)
    for p in d["points"]:
        p["notes"] = p["notes"].replace(" (wire address assumed = doc number)", "")

    d = devs["eh-promag-400-w400-modbus"]
    counts[d["id"]] = confirm(d, "E+H GP01045D", only={p["name"] for p in d["points"]} - {"Volume Flow", "Mass Flow", "Diagnostic Number (P53 compat)"})
    set_setup(d, "Addressing", EH_ADDR)

    d = devs["wilo-cif-modbus-rtu"]
    for p in d["points"]:
        if p["name"] == "Setpoint Signal Source" and p["offset"] != 415:
            p["offset"] = 415
            p["access"] = "R"
            p["notes"] = ("Holding 415 (active value). 1 IF-Module (bus), 2 0-10 V, 3 2-10 V, 4 0-20 mA, 5 4-20 mA, 6 internal, "
                          "7 EXT 1, 8 EXT 2. Corrected Dec 2026: 401 is 'duty point preset'; the writable preset is 404.")
            rebuild(p)
        if p["name"] == "Speed (main pump)" and p["dtype"] != "uint16":
            p["dtype"] = "uint16"
            rebuild(p)
    counts[d["id"]] = confirm(d, "the Wilo Modbus RTU data point list")
    set_setup(d, "Addressing", WILO_ADDR)

    # ---- tier 2, batch 3
    d = devs["optidrive-vsd"]
    counts[d["id"]] = confirm(d, "the Invertek AN-ODV-3-038 Modbus register map", OPTI)
    set_setup(d, "Addressing", OPTI_ADDR)
    for i, doc, ex in (("carrier-30rqm-pic6-1", "the Carrier 30RQM-1SS Modbus table", "0x9C4C = 40012, 0x7530 = 30000"),
                       ("carrier-23xrv-pic6", "the Carrier 23XRV-1T Modbus table", "0x01EA = 490, 0x003B = 59")):
        counts[i] = confirm(devs[i], doc)
        set_setup(devs[i], "Addressing", CARRIER_ADDR.format(ex=ex))
    counts["edmi-atlas-via-sbs-modbus-duo"] = checked(devs["edmi-atlas-via-sbs-modbus-duo"], "the SBS Modbus Duo quick start guide Rev 3")
    counts["aermec-pco5-bms"] = checked(devs["aermec-pco5-bms"], "the Aermec BMS pCO5 protocol 5806600_00")
    set_setup(devs["janitza-umg-509-pro-512-pro"], "Addressing", JANITZA_ADDR)

    # ---- tier 3 (inferred points), batch 1
    d = devs["ri-d150-g-c"]
    for p in d["points"]:
        reg = D150_FIX.get(p["name"])
        if reg is not None and p["offset"] != reg - 30000:
            p["offset"] = reg - 30000
            rebuild(p)
        if p["confidence"] == "inferred":
            hx = f"0x{p['offset']:02X}"
            p["notes"] = f"Printed {30000 + p['offset']} / {hx}; float, 2 regs." + (
                " The doc prints all three MAINS rows as 'Total Net kVAh (MAINS)'; order follows the DG rows (kWh, kVArh, kVAh)."
                if p["offset"] in (58, 60, 62) else "") + (" Corrected Dec 2026 (was 6-14 registers low)." if p["name"] in D150_FIX else "")
    counts[d["id"]] = confirm(d, "the Rayleigh RI-D150 Modbus register list OP3069-V01",
                              only={p["name"] for p in d["points"] if p["confidence"] == "inferred"})

    d = devs["rayleigh-ri-d461r-dual"]
    for p in d["points"]:
        p["notes"] = p["notes"].replace("RI-D460 map (RI-D460-C-COMM-V01). Confirm against the METSEEMD461R register PDF before relying on it.",
                                        "Matches METSEEMD461R list MOD013-SE V01.")
    d["setup"] = [D461R_SETUP if x.startswith(("NOT VERIFIED", "Register list confirmed")) else x for x in d["setup"]]
    counts[d["id"]] = confirm(d, "the METSEEMD461R Modbus register list MOD013-SE V01")

    for i, doc in (("rayleigh-ri-d380", "the Rayleigh RI-D380 Modbus register OP1006-V02"),
                   ("rayleigh-ri-d480", "the Rayleigh RI-D480-C-COMM-V01 register list")):
        d = devs[i]
        counts[i] = confirm(d, doc, only={p["name"] for p in d["points"] if p["confidence"] == "inferred"})

    d = devs["schneider-cm4000-monitor"]
    counts[d["id"]] = confirm(d, "the CM4000 register list 15.020",
                              only={p["name"] for p in d["points"] if "energy" in p["name"].lower()})
    set_setup(d, "Scaling", CM4000_SCALE)
    set_setup(d, "Energy", CM4000_ENERGY)

    for i in DOCS:
        add_docs(devs[i])
    public_copy(lib)
    BASE.write_text(json.dumps(lib, separators=(",", ":")))
    for i, n in counts.items():
        print(f"{i}: {n} points confirmed")


if __name__ == "__main__":
    main()
