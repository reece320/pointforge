# Validation: Modbus Devices Register (261202_RA) and PM5300 ALC BMS Points

**Date:** 2026-12-07
**Inputs:** `Modbus_Devices_Register_261202_RA.xlsx` (197 device sheets, 5,671 points), `PM5300_ALC_BMS_Modbus_Points.xlsx` (33 points)
**Outputs:**
- `modbus_register_points_validated.csv`: every point with a canonical/corrected ALC address, result, issues and library import status
- `modbus_register_device_summary.csv`: one row per device

---

## 1. Verdict

| Question | Answer |
|---|---|
| **Is the addressing consistent with ALC documentation and specifications?** | **Yes.** All **5,604** Modbus addresses pass the ALC grammar, register-range, keyword/microblock and read-only-table checks (`ALC_MODBUS_ADDRESSING.md` §5). Zero syntax failures. All 33 PM5300 addresses pass and match their own formula. |
| **Are the register numbers right for each device?** | **Mostly, but unproven.** 184 of 197 sheets are marked by the author as *"Researched from vendor documents - NOT yet tested on site"*. The revision log credits the Dec 2026 additions to **"AI research"**. Spot-checks of 8 devices against vendor documentation all matched (§4). That builds confidence, but it isn't verification. |
| **Can it be used?** | **Yes, as the device-library seed**, imported as *researched / untested*, with the corrections in §3 applied. Each device becomes `field_verified` only after it's checked on a live job (WebCTRL value matches the device display). |

## 2. Method
1. Parsed every device sheet (point, address, multiplier, units, R/W, source confidence, notes, setup notes, sources).
2. Ran the ALC rule set on every address: grammar (V23), keyword validity (V14), register range per table (V20), `BITn` range (V21), writes to input registers or discrete inputs (V16), 32-bit overlap (V17), strings and 64-bit (V26/V27), placeholders and hard-coded unit IDs (V29), word-order statement where 32-bit points exist (V07).
3. **Conversion consistency:** checked each ALC register against the manufacturer address quoted in the notes (0-based vs 1-based, hex, prefixed numbers). The 256 automatic flags were reviewed by hand: all were references to other registers or constant values in the notes, or conversions the author had already explained and flagged (Finder, Vertiv). **No conversion errors were found.**
4. Re-checked the 13 legacy site tabs against the earlier review (`HLI_MODBUS_SHEET_REVIEW.md`).
5. Spot-checked selected devices against vendor documentation.

## 3. Issues found

### 3.1 Legacy site tabs: earlier errors still present ⚠️
The 13 "Existing ALC site sheet" tabs are **unchanged copies** of the original HLI sheet. Only the iEM3000 tab was improved (correct label note, plus the Float32 energy block at 45100, which is **verified** against Schneider's manual). Still to fix:

| Tab | Point | Fix |
|---|---|---|
| Danfoss HVAC VSD | VSD Fault `BIT06/416030` | `BIT3/416030` (bit 6 = trip lock only) |
| ABB ACH580 VSD | VSD Temp `403501` | 35.01 = motor temp. Drive temp = `40511` (% of trip). Rename or re-address |
| ABB ACH550 / ACH580 | Control Word 1279/1278 | 1151 run / 1150 stop / pulse bit 7 to reset. **The register's own ABB FSCA-01 sheet already states 1150/1151 and "reset = rising edge"**, so the register contradicts itself |
| MOXA E1200 | DI0–DI15 `UINT32/30017…` | These are counters. Status = `Di 10001–10016` |
| EBM Papst EC Fans | Speed Control ×65536 | Use % × 640 (0–64000). Set D101 = 1. (The new *ebm-papst MODBUS V6* sheet describes ×65536 for open-loop mode on V6 firmware. Confirm which firmware a site has.) |
| Telemecanique ATV61 | Status / Fault bits | Suggested `BIT2/BIT3` of `43202` (ETA), untested |
| Optidrive | VSD Status `/2` | Unit `{unit}` |

### 3.2 New sheets: real issues
| Sheet | Issue | Rule | Action |
|---|---|---|---|
| Belimo Energy Valve V3 | "Setpoint Flow" `UINT32/40014` overlaps "Analog Setpoint" `UINT/40015` | V17 | One of them is wrong. Check the Belimo register list before use |
| Condair RS EL GS | GS Actual Capacity `FLOAT/31201` overlaps `31202`; GS Next Service `FLOAT/31212` overlaps `31213` | V17 | The author already noted the manual overlaps. Confirm on site |
| Dwyer GSTC, Dwyer MSX, E+E EE160/EE210, GDA 4288 (9 points) | ASCII string registers read as `UINT` | V26 | ALC can't read strings. Drop them (informational only) |
| Vertiv Liebert UPS, Zener MSC-3 (×2) | 32-bit points, but no word order stated | V07 | Determine word order on first site |
| 55 points (ABB B21/D11, Lovato, Schneider, SATEC…) | Low 32 bits of a 64-bit counter | V27 | Correct technique. Add the rollover note (already in most notes) |

### 3.3 Things to know (not errors)
- **1,085 points** are marked by the author *"Check +/-1 offset"*, and **244** *"Inferred"*. These are imported with that status, and the first site visit confirms the offset with one known value.
- **213 points use two-digit bit numbers** (`BIT00`–`BIT15`). ALC documentation shows `BITn`. The legacy Danfoss tab's `BIT06` suggests the leading zero is tolerated, but the app exports the canonical `BIT0`–`BIT15` to be safe.
- **Word order is stated per device and is consistent with the ALC rule:** "Reverse FLOAT/32 bit Integer" = **Yes** for high-word-first devices and **No** for low-word-first devices (Belimo EV, Carlo Gavazzi EM24, ABB FSCA 51.11 = LOHI). The register also advises keeping low-word-first devices on their own trunk, which is the same as rule V28.
- **Bits in a high-word-first 32-bit status register:** bits 0–15 are in the **second** register (N+1) (APC sheet). Correct, and added to the spec.

## 4. Spot-checks against vendor documentation

| Device | Checked | Result |
|---|---|---|
| Schneider iEM3000 | Float32 energy 45100 (kWh), Int64 3204 (Wh), power 3060 | ✅ match |
| Schneider PM5300 (separate file) | 3000-block floats, energy 2700 block, PF 3192 note | 🟢 consistent with the Schneider PowerLogic common map (register list FA234017 not opened) |
| Eastron SDM630 | V 30001/3/5, I 30007/9/11, P 30013…, total W 30053, high word first | ✅ match |
| Carlo Gavazzi EM24 | 0-based → 30001+, INT32 **low word first**, scaling | ✅ match |
| Siemens PAC3200 | offset +1 (V L1-N = 40002), big-endian, energy only as Double | ✅ match |
| Danfoss FC (legacy + notes) | parameter × 10, status bits | ✅ match (except the legacy BIT06 error) |
| ABB FSCA-01 | Enhanced profile map, 400000 + 100×group + index, 51.11 word order | ✅ consistent with ABB rules already verified |
| Finder 7M / Vertiv CoolLoop | conversion convention | ✅ internally consistent with each manual's stated convention (both flagged "Check +/-1" by the author) |

## 5. New ALC address facts from these files

| Fact | Source | Confidence | Spec change |
|---|---|---|---|
| **Port-specific serial prefix** `modbus1://`, `modbus2://` (port S1/S2) alongside `modbus://` | PM5300 notes; Carrier i-Vu XT Modbus Integration Guide (drv_fwex) | DOCUMENTED (Carrier sibling platform) | Grammar: `modbus[12]?://` |
| **TCP IP by index**: the last field can be an IP Index Table number (e.g. `mtcpip://UINT/400128/3/17`) | PM5300 notes; Carrier i-Vu XT guide | DOCUMENTED | Grammar: IPv4 **or** integer index |
| **TCP unit ID 255 (or 0)** addresses the device itself; 1–247 addresses a serial device behind a gateway | PM5300 notes | Vendor-typical | Unit-ID rule for TCP: 0–255 |
| 6-digit form used throughout for low registers (`403000`) | PM5300 | Consistent with ALC ranges | none |

**PM5300 note:** the sheet's default unit ID is **1**, but its own note says **255 (or 0)** for a meter connected directly over TCP. Set 255 for a directly connected meter, unless the meter's comms setup says otherwise.

## 6. Library import policy (applied in the CSV)

| Status in CSV | Count | App status |
|---|---|---|
| Researched - from vendor doc | 4,093 | `draft` (source: vendor doc) |
| Researched - confirm offset on site | 1,085 | `draft` + V-flag "confirm offset" |
| Researched - inferred (low confidence) | 244 | `draft` + low-confidence flag |
| Site sheet (legacy) - reviewed | 172 | `reviewed` |
| Site sheet (legacy) - corrected | 23 | `reviewed` with correction applied |
| No address (TBC / formula / reference) | 54 | not imported as points |

A point only becomes `field_verified` when a technician confirms the value in WebCTRL on a live site.

## 7. Sources
- [Carrier i-Vu XT Modbus Integration Guide (11-808-695-01)](https://www.siglers.com/media/mageworx/downloads/attachment/file/11-808-695-01.pdf): `modbus#://` port form, IP-by-index, `mtcpip://UINT/400128/3/…`
- [i-Vu XT BACnet Link installation guide (drv_fwex)](https://www.shareddocs.com/hvac/docs/1000/Public/07/11-808-612-01.pdf)
- [Schneider iEM3100/3200/3300 manual: energy registers](https://www.productinfo.schneider-electric.com/iem3100_iem3200_iem3300/iem3100_iem3200_iem3300-series_user-manual/iEM3100_iEM3200_iEM3300%20series_User%20Manual/English/BM_iEM3100_iEM3200_iEM3300SeriesUserManual_0000351220.ditamap/$/C_EnergyEnergyByTariffAndInputMetering_0000357812_MOTIF): 45100 Float32 kWh, 3204 Int64 Wh
- [Schneider community: 45100 addressing](https://community.se.com/t5/Metering-Power-Quality/Too-long-register-response-time-with-Total-Active-Energy-Import/td-p/460379)
- [Schneider FAQ FA234017: PM5100/PM5300 register list](https://www.se.com/au/en/faqs/FA234017)
- Earlier sources in `ALC_MODBUS_ADDRESSING.md` and `HLI_MODBUS_SHEET_REVIEW.md`
