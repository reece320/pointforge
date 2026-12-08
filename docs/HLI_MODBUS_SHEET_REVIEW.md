# Review: "ALC Modbus Point Addresses for HLI Equipment" (rev. 2016–2023)

**Reviewed:** 2026-12-07. Source file: `ALC_Modbus_Point_Addresses_for_HLI_Equipment1_1.xls` (13 device sheets).
**Method:** each address was checked against (a) the vendor's addressing rule, (b) vendor documentation found in this pass, (c) the ALC address rules in `ALC_MODBUS_ADDRESSING.md`, and (d) the user's live CHWP 1 VSD report.

## Legend
| Mark | Meaning |
|---|---|
| ✅ | **Verified**: matches vendor documentation or live field data |
| 🟢 | **Consistent**: follows the vendor's documented addressing pattern; the specific register wasn't individually found in documentation |
| ⚠️ | **Issue**: wrong, misleading or risky. A correction is given |
| ❓ | **Can't verify**: no vendor documentation available; keep it marked untested |

---

## 1. Summary

| Sheet | Verdict | Main findings |
|---|---|---|
| ABB ACH550 | ✅ Accurate | Matches TN062 and the live job. Control word values hold the RESET bit high (§3.1) |
| ABB ACH580 | 🟢 Mostly accurate | **"VSD Temp" is motor temperature, not drive temperature.** Multipliers assume 50 Hz / 1500 rpm |
| Danfoss HVAC (FC 102) | 🟢 / ⚠️ | Addresses follow Danfoss rules. **Fault uses bit 6 (trip lock) and misses ordinary trips; use bit 3** |
| Danfoss VLT 6000 | 🟢 / ❓ | Parameter×10 pattern is right. Three status points marked untested by the author |
| Schneider iEM3000 | ✅ / ⚠️ | Float registers correct. **"Apparent Energy" is actually the low half of 64-bit Active Energy Import, in Wh** |
| MOXA E1200 (E1210) | ⚠️ | Addresses are **pulse counter values**, not DI on/off status |
| MOXA E1211 | ✅ | Coils 1–16 correct. Sheet title says "E1200" |
| EBM Papst EC fans | ✅ / ⚠️ | Hex→decimal conversion correct. **Speed setpoint scaling (65536) conflicts with actual-speed scaling (64000)** |
| Telemecanique ATV61 | 🟢 / ⚠️ | Analog addresses fit Schneider 0-based logical addressing. **Status/Fault bit addresses look wrong** |
| Optidrive | ❓ / ⚠️ | Title says "Danfoss HVAC VSD"; Status point has hard-coded unit `2` |
| Siemens WZU-485D | ❓ | Internally consistent (no register overlaps); no vendor documentation found |
| Zener MSC-3 (both) | ❓ / ⚠️ | Can't verify. The new version's Fault looks copied from the old version |

**Overall:** most addresses are correct and follow each vendor's rules. There are **six substantive errors** (marked ⚠️ in §3) that would give wrong or misleading values in WebCTRL.

---

## 2. What this sheet adds to the ALC address spec

1. **32-bit word order is a driver setting, not a keyword.** Every sheet refers to an **LGR driver setting "Reverse FLOAT/32 bit Integer" = Yes/No**. This answers most of open question O1:
   - Devices marked **"Yes"**: Siemens WZU, MOXA, Danfoss FC/VLT, Schneider iEM3000. These are all devices that send the **high word first** (Schneider and Danfoss are documented big-endian).
   - **Inference:** ALC's default (No) is **low word first**, and "Reverse = Yes" means high word first. Test T04 still confirms this.
   - **Consequence:** the setting applies to the **whole driver**, so you **can't mix high-word-first and low-word-first 32-bit devices on one controller/port**. New validation rule **V28**.
   - The setting name comes from the **LGR** driver. On OptiFlex/G5 controllers, the equivalent setting and whether it applies per port or per controller need confirming (new open item O5).
2. **The protocol prefix is case-insensitive too:** `MTCPIP://` is used for MOXA.
3. **Modbus TCP with the IP in the address string** (`mtcpip://TYPE/REG/UNIT/IP`) is confirmed as your company's field practice. This settles O3 for LGR-era jobs.
4. **6-digit form for low registers** (`400107` = `40107`) is used in the ACH580 sheet. This supports test T12.
5. **`BITn` bit numbering:** Danfoss bit 11 = Running (a tested entry) means BIT0 is the least significant bit. This supports O2. T07 still confirms it.
6. **`BIT06`** (leading zero) appears in the Danfoss sheet. The app should accept it on import and output `BIT6`.
7. **Placeholders** vary: `XX`, `##`, `XXXXXX`, `192.168.XX.XX`. The library importer maps them to `{unit}` and `{ip}`.
8. **Workaround for 64-bit registers** (Schneider): read the low 32 bits as a 32-bit type. This is valid because ALC doesn't support 64-bit, but the value rolls over (§3.4).
9. **The company-standard VSD point set** (13 points, the same on every VSD sheet) becomes the **VSD equipment template**: Control Word, Speed Control, Current, Energy, Fault, Frequency, Hours, Power, Remote Control, Revs, Status, Temp, Warning. The CHWP 1 job is **missing VSD Hours** (`40114`).

---

## 3. Issues and corrections

### 3.1 ABB ACH550 / ACH580: control word values ⚠️ (design issue, not an address error)
`Stop = 1278 (0x04FE)`, `Start = 1279 (0x04FF)`. Both have **bit 7 (RESET) set**. ABB resets a fault only on a **0→1 transition** of bit 7, so with these values the BMS can never reset a drive fault.
**Recommended:** Start = **1151** (`0x047F`), Stop = **1150** (`0x047E`). To reset, briefly send 1279/1278, then return to 1151/1150. This assumes the ABB Drives profile (ACH550 par. 5305, ACH580 par. 58.25).

### 3.2 ABB ACH580: "VSD Temp" ⚠️
`modbus://UINT/403501/XX` = parameter **35.01 Motor estimated temperature** (°C), not drive temperature.
- If **motor** temperature is wanted, keep the address and rename the point "VSD Motor Temp".
- For **drive** temperature, equivalent to ACH550's `40110`: `modbus://UINT/40511/XX` (05.11 Inverter temperature, **% of fault limit**, 100% = trip). It can't be converted to °C.
- The BACnet section (AV:7) should be checked for the same meaning.

### 3.3 Danfoss FC 102: "VSD Fault" ⚠️
`modbus://BIT06/416030/XX`: status word bit 6 is **Trip lock** (a trip that needs a power cycle). Ordinary trips are **bit 3**. As written, most faults are **missed**.
**Correct:** `modbus://BIT3/416030/XX`. Optionally add `BIT6` as a separate "VSD Trip Lock" point. The VLT 6000 sheet already uses bit 3.

### 3.4 Schneider iEM3000: "Apparent Energy In" ⚠️
`modbus://SINT32/43206/##`: register **3204–3207 is Total Active Energy Import, Int64, in Wh**. Reading 3206–3207 returns the **low 32 bits** of that value.
- Rename to **"Active Energy Import"**, units **Wh** (divide by 1000 in logic for kWh).
- Use **`UINT32`** (`SINT32` goes negative after 2,147 MWh). The value rolls over at 4,295 MWh; add a logic note (V27).

### 3.5 MOXA E1210 ("E1200 Series"): DI0–DI15 ⚠️
`MTCPIP://UINT32/30017…30047/1/IP` are the **counter values** (high/low word pairs from 0x0010). They only count if a channel is set to **Counter mode** in the web UI.
- **For on/off status:** use `MTCPIP://DI/10001…10016/1/IP` (BNI). This is the normal BMS use.
- **For pulse counting** (meters): keep these addresses and rename them "DI*n* Count".
- Check the register map against the MOXA manual for your firmware. MOXA also allows user-defined addressing, which changes these numbers.

### 3.6 EBM Papst: speed setpoint scaling ⚠️
- Addresses are correct: hex→decimal +1 (`D001`→`453250`, `D010`→`353265`, `D119`→`453530`, `D103`→`453508`). ✅
- **Scaling conflict:** actual speed uses **/64000**, but the speed setpoint says "% × 65536 / 100". The ebm-papst set value is normally **0–64000 = 0–100%**, so ×65536 writes about 2.4% too high and **overflows a 16-bit register at 100%** (65536). **Use `% × 640`.** Confirm against the fan's ebm-papst parameter specification.
- **Missing setup step:** `D101` (Set value source) must be **1 (RS-485)**, or Modbus speed writes are ignored. Factory default is 0–10 V. Add it to the device setup checklist.
- The EEPROM warning about `D103` is correct and important. Keep it.

### 3.7 Telemecanique ATV61: status bits ⚠️ (moderate confidence)
Analog points fit Schneider's 0-based "logical address" + 1: `43203` = RFR output frequency (0.1 Hz) 🟢, `43205` = LCR motor current (0.1 A) 🟢. Temp `43210` and Power `43212` are likely **% values** (drive thermal state / motor power %), not °C/kW. Check them.
Both **Status** (`BIT2/43241`) and **Fault** (`BIT2/43207`) use bit 2 on unrelated registers, which looks like a copy error. The ATV61 status word **ETA** (logical 3201 → `43202`) follows the CiA402 drive standard:
| Point | Suggested |
|---|---|
| Status (operation enabled) | `modbus://BIT2/43202/XX` |
| Fault | `modbus://BIT3/43202/XX` |
| Warning | `modbus://BIT7/43202/XX` |
| Remote | `modbus://BIT9/43202/XX` |
These are untested suggestions. Verify against the ATV61 communication parameters manual.

### 3.8 Optidrive ⚠️ (documentation errors)
- The sheet title reads **"Danfoss HVAC VSD"** (copy error).
- `VSD Status = modbus://BIT0/40006/2` has the unit ID **hard-coded as 2**. Should be `##`.
- No scaling given. Optidrive frequency and current are usually ×0.1; confirm.

### 3.9 Zener MSC-3 ❓ / ⚠️
- No public register documentation found. Keep everything marked unverified.
- **New version:** every point moved to the `3xxxx`/`1xxxx` ranges, **except Fault** (`BIT6/40061`), which is identical to the old version and marked untested. It's probably copied.
- **Old version:** "Temp: Kelvin, multiply by 0.0015" is unusual (Kelvin also needs −273.15 for °C). Recheck against the drive.
- The note about consecutive-register conflicts is good practice. The app models it as an overlap check (V17).

### 3.10 Siemens WZU-485D ❓
Register layout is consistent (32-bit values at 40005/40007/40015 don't overlap 16-bit values). The fixed even-parity note is valuable. Suggestion: **Temp Difference** as `SINT`, since it can go negative with reverse flow.

### 3.11 General
- Mixed casing (`UINT`, `Uint`, `DI`) and placeholders (`XX`, `##`): harmless in ALC, normalized by the app.
- **No scaling column** on most sheets. The ACH580 sheet's "Multiplier" column is the right model and should be on every sheet.
- **The "Untested" marking** should be applied consistently and carried into the app as `verification_status`.

---

## 4. Verified register reference (cleaned, for the device library)

### ABB ACH550 (ABB Drives profile, 16-bit) ✅
| Point | Address | Scale | Units |
|---|---|---|---|
| VSD Control Word | `modbus://Uint/40001/{u}` | – | Run 1151 / Stop 1150 / Reset pulse +128 |
| VSD Speed Control | `modbus://Uint/40002/{u}` | 0–20000 = 0–100% | – |
| VSD Revs | `modbus://Uint/40102/{u}` | 1 | rpm |
| VSD Frequency | `modbus://Uint/40103/{u}` | 0.1 | Hz |
| VSD Current | `modbus://Uint/40104/{u}` | 0.1 | A |
| VSD Power | `modbus://Uint/40106/{u}` | 0.1 | kW |
| VSD Temp | `modbus://Uint/40110/{u}` | 0.1 | °C (drive) |
| VSD Hours | `modbus://Uint/40114/{u}` | 1 | h |
| VSD Energy | `modbus://Uint/40115/{u}` | 1 | kWh (16-bit, rolls over) |
| VSD Status | `modbus://Di/10003/{u}` | – | RDY_REF (bit 2) |
| VSD Fault | `modbus://Di/10004/{u}` | – | TRIPPED (bit 3) |
| VSD Warning | `modbus://Di/10008/{u}` | – | ALARM (bit 7) |
| VSD Remote Control | `modbus://Di/10010/{u}` | – | REMOTE (bit 9) |

### ABB ACH580 (16-bit) 🟢
| Point | Address | Scale | Units / dependency |
|---|---|---|---|
| VSD Revs | `modbus://Uint/40101/{u}` | 46.01 / 20000 (0.075 at 1500 rpm) | rpm |
| VSD Frequency | `modbus://Uint/40106/{u}` | 46.02 / 20000 (0.0025 at 50 Hz) | Hz |
| VSD Current | `modbus://Uint/40107/{u}` | per 46.05 (1, 0.1 or 0.01) | A |
| VSD Power | `modbus://Uint/40114/{u}` | 0.1 | kW |
| VSD Energy | `modbus://Uint/40120/{u}` | 0.1 | kWh |
| VSD Hours | `modbus://Uint/40503/{u}` | 1 | h |
| VSD Drive Temp | `modbus://Uint/40511/{u}` | 1 | % of trip limit |
| VSD Motor Temp | `modbus://Uint/403501/{u}` | 1 | °C (estimated) |
| Status / Fault / Warning / Remote | `Di` 10003 / 10004 / 10008 / 10010 | – | as ACH550 |

### Danfoss FC 102 (register = parameter × 10; driver Reverse = Yes) 🟢
| Point | Address | Notes |
|---|---|---|
| Control Word | `modbus://Uint/42810/{u}` | Start 1148 (0x047C) / Stop 1084 (0x043C) |
| Speed Control | `modbus://Uint/42811/{u}` | 0–16384 = 0–100% |
| Current | `modbus://Uint32/416140/{u}` | 16-14; check the conversion index (typically ×0.01 A) |
| Frequency | `modbus://Uint/416130/{u}` | 16-13 (×0.1 Hz) |
| Power | `modbus://Uint32/416100/{u}` | 16-10, kW (check the conversion index) |
| Revs | `modbus://Uint32/416170/{u}` | 16-17, rpm |
| Temp | `modbus://Uint/416340/{u}` | 16-34 heatsink °C |
| Hours | `modbus://Uint32/415010/{u}` | 15-01 |
| Energy | `modbus://Uint32/415020/{u}` | 15-02 kWh |
| Status (running) | `modbus://BIT11/416030/{u}` | ✅ bit 11 |
| **Fault (trip)** | `modbus://BIT3/416030/{u}` | ✅ bit 3 (**corrected**) |
| Warning | `modbus://BIT7/416030/{u}` | ✅ bit 7 |
| Remote / bus control | `modbus://BIT9/416030/{u}` | bit 9; label differs by manual |

### Schneider iEM3000 (driver Reverse = Yes) ✅ / 🟢
Floats: Current L1/L2/L3 `43000/43002/43004` (A), Volts L1-L2/L2-L3/L3-L1 `43020/43022/43024` (V), Active power `43060` (kW ✅), Apparent power `43076` (kVA), PF `43084`, Frequency `43110` (Hz).
**Active Energy Import (low 32 bits):** `modbus://Uint32/43206/{u}`, Wh ✅ (corrected label and type).

---

## 5. Sources
- User's WebCTRL Network IO report, CHWP 1 VSD (live values)
- [ABB TN062](https://library.e.abb.com/public/bcf106976d444604a93646d66c32bbca/Technical_Note_062_Modbus_registers_for_550_to_580_series_conversion.pdf), [ACH550 EFB manual](https://library.e.abb.com/public/25ba8ab3f04e2266c12572e9004ffafe/EN_ACH550_EFB_D.pdf)
- [ACS580 firmware manual: 35.01 / 05.11](https://www.manualslib.com/manual/1636864/Abb-Acs580.html?page=266)
- [Danfoss status word bit definitions (FC profile)](https://files.danfoss.com/test/Drives/MG92D102.pdf), [Danfoss MG90U102](https://files.danfoss.com/test/Drives/doc_MG90U102.pdf)
- [Schneider iEM3100/3200/3300 manual: energy registers](https://www.productinfo.schneider-electric.com/iem3100_iem3200_iem3300/iem3100_iem3200_iem3300-series_user-manual/iEM3100_iEM3200_iEM3300%20series_User%20Manual/English/BM_iEM3100_iEM3200_iEM3300SeriesUserManual_0000351220.ditamap/$/C_EnergyEnergyByTariffAndInputMetering_0000357812_MOTIF), [iEM3000 register map (Aggsoft)](https://aggsoft.com/serial-data-logger/tutorials/modbus-data-logging/schneider-electric-iem3000.htm)
- [ebm-papst MODBUS checklist](https://ebmpapst.com/content/dam/ebm-papst/media/information/MODBUS_Checklist_-_Troubleshooting_guide_for_MODBUS_control.pdf): D001, D010, D119, D101, D103
- [MOXA ioLogik E1200 manual](https://www.elvac.eu/files/shop/moxa/manual/ioLogik_E1200_Series_Users_Manual_v11_ELVAC15.pdf), [MOXA E1210](https://www.moxa.com/product/ioLogik_E1210.htm)
