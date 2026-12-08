# Project Scope: Modbus → ALC Network Point Schedule Builder

**Working name:** PointForge (placeholder)
**Version:** 0.3 (scope only, no code yet)
**Date:** 2026-12-07

### Document set
| Document | Role |
|---|---|
| `PROJECT_SCOPE.md` (this file) | What to build: technician flow, device library, document pipeline, modules, milestones |
| `ALC_MODBUS_ADDRESSING.md` | **Authoritative ALC address rules:** grammar, keywords, ranges, validation rules V14–V29, field test plan, `alc_datatypes.yaml` |
| `HLI_MODBUS_SHEET_REVIEW.md` | Review of the original company Modbus sheet, and corrected register tables |
| `MODBUS_REGISTER_VALIDATION.md` | Validation of the Modbus Devices Register (197 devices) and PM5300 sheet |
| `modbus_register_points_validated.csv`, `modbus_register_device_summary.csv` | **Library seed data:** every point with canonical/corrected ALC address and import status |

### Change log
- **0.3:** Onsite technician flow designed end to end (§3). The existing-device library is defined as a database seeded from the validated, corrected company documentation (§4). The document processing pipeline is specified, including addressing-convention detection and the accuracy guarantees (§5). All ALC addressing questions are resolved for address generation (§6). Commissioning probe points and the diagnosis helper are added (§7). Milestones reordered so the library-driven onsite flow ships first.
- 0.2.1: Modbus Devices Register validated (5,604 addresses ALC-consistent); `modbus1://`/`modbus2://`, TCP IP-by-index and TCP unit ID 255.
- 0.2: ALC addressing spec, driver-wide word order, company sheet review, VSD template, control-word decode, vendor rules, V01–V31.
- 0.1: Initial scope.

---

## 1. Purpose

A web application (usable on a laptop beside EIKON, or on a phone) that gives BMS technicians **accurate, copy-ready ALC Modbus network point addresses** for any device:
- **Existing devices** come straight from a shared library, seeded with the company's validated and corrected Modbus documentation (197 devices at launch).
- **New devices** are added by the technician uploading the manufacturer's Modbus documentation. The app reads it, works out the addressing convention, builds the ALC addresses, checks them, and saves a new library entry.
- **Commissioning:** the app helps check values in WebCTRL, diagnoses wrong readings, and records verified devices so the library gets more reliable with every job.

### Success criteria
| Measure | Target |
|---|---|
| Existing library device → schedule ready to enter in EIKON | **< 2 minutes** |
| New device from a datasheet (20–40 points) → schedule | **< 10 minutes** (today about 1–3 hours) |
| Address syntax errors in exported schedules | **0** (guaranteed by construction, §5.6) |
| Wrong-register errors reaching site | Every address is vendor-rule checked or flagged; ambiguous conventions always get a probe point (§7.1) |
| Wrong reading diagnosed in WebCTRL | Likely cause and fix shown in **< 1 minute** |
| Fixture errors (§14) | All caught automatically |

### Non-goals (v1)
- No direct Modbus communication from the app. **Values are checked in WebCTRL.**
- No EIKON control program or `.equipment` generation, and no direct writes to WebCTRL. Points are entered in EIKON by hand.
- No scaling in microblocks. **Scaling is done in logic.** The app documents it.
- No BACnet integration (spares use an empty `bacnet://` address; BACnet addresses in imported sheets are stored only).

---

## 2. Users, roles and where the app is used

| Role | Uses the app to |
|---|---|
| **Technician** (primary) | Prepare jobs, add devices, enter points in EIKON, commission, report wrong readings |
| **Lead / reviewer** | Approve new or changed library devices, resolve flagged items, own the naming and spares standards |
| **Programmer** | Read the logic notes (scaling, control words, rollover) |

**Usage context.** Most work happens on a **laptop with EIKON open**, often on site with poor or no internet. The rest happens on a **phone** (photo of a nameplate or manual page, checking a value at a device). So:
- **Office prep** (online): add new devices from documentation, prepare jobs.
- **On site** (online or offline): everything for a prepared job works offline. Processing a new document needs a connection (phone hotspot is fine).

---

## 3. The technician journey (onsite flow)

### 3.1 Overview
```
 ① Start job ──► ② Add device ──► ③ Configure instance ──► ④ Select & name points
                     │                                              │
                     ├─ found in library ───────────────────────────┤
                     └─ not found → ⑤ Add new device from docs ─────┘
                                                                    ▼
 ⑨ Close out ◄── ⑧ Commission & verify ◄── ⑦ Enter in EIKON ◄── ⑥ Pre-flight checks
```
Every step saves automatically. A job can be started in the office and finished on site.

### 3.2 Steps

**① Start or open a job**
- Site, location path (e.g. `42 Example St / HVAC / Chillers`), controllers and their Modbus ports (RTU S1/S2 or TCP; baud and parity; word-order setting).
- "Continue job" shows jobs in progress with their stage.

**② Add a device: find it in the library first**
- Search by manufacturer, model, category or keywords ("ACH550", "PM5300", "energy valve"). Results show verification status (`field verified` / `reviewed` / `draft`) and how many times the profile has been used on site.
- **Nameplate photo** (phone): the app reads the manufacturer and model from the photo and suggests library matches.
- **Recent and favourite** devices.
- Not found → **⑤ Add new device**.

**③ Configure the device instance** (one short form, only the questions this profile needs)
- Equipment tag and count, e.g. `CHWP` × 4, which generates CHWP 1–4 with programs `chwp_1_vsd` …
- Port, unit ID (auto-incremented across clones) or IP (TCP; unit ID defaults to 255 for a directly connected device).
- **Variant**: model or firmware, where the profile has variants (e.g. ACH550 vs ACH580; ebm-papst V5 vs V6).
- **Device parameters** the scaling depends on, with defaults pre-filled (e.g. ABB 46.01 = 1500 rpm, 46.02 = 50 Hz). Values still on defaults are marked `VERIFY ON SITE`.
- **Instant port check:** adding this device to the port is checked against the devices already there for word order, baud and parity (V28). Conflicts are shown straight away, with the fix (e.g. "Belimo EV is low-word-first; put it on its own port or gateway").

**④ Select and name points**
- The equipment template pre-ticks the standard points (e.g. the 13-point company VSD set). Search and filter for extras.
- Ref and display names are generated from the naming profile, and the spares block is added automatically.
- Live preview of the program, with point count against the 800-point controller limit.

**⑤ Add a new device from documentation** (§5 explains the pipeline)
- Upload a PDF (text or scanned), photos of manual pages, XLS/XLSX/CSV or DOCX.
- The app extracts the register table, works out the addressing convention, builds and checks the addresses, then shows a **review screen that lists exceptions first**: low-confidence cells, discrepancies and ambiguous conventions, each with one clear question. Everything else can be approved in one action.
- The result is a **draft profile** that can be used on this job straight away and is queued for lead approval into the shared library.

**⑥ Pre-flight checks** (before anything is typed into EIKON)
- All validation rules run (§9). **Errors block export** (an override needs a reason, which is logged). Warnings are listed with fixes.
- **Device and driver setup checklist:** device parameters (e.g. ABB 58.01/58.03 comms, ebm-papst D101 = 1), serial settings, and the port's **32-bit word-order setting** ("Reverse FLOAT/32 bit Integer" = Yes for high-word-first devices).
- **Logic notes** for the programmer: scaling, rollover, control-word values.

**⑦ Enter in EIKON: "entry mode"**
- One card per microblock, in program order: microblock type, display name, ref name and **address**, each with a large **copy** button.
- Keyboard flow for laptop use beside EIKON: `C` copy address, `R` copy ref name, `D` copy display name, `N` next, `P` previous. A progress bar shows points entered.
- Also: table view, printable PDF, and an XLSX export (one program per sheet).

**⑧ Commission and verify** (§7)
- Each device has **probe points** chosen by the app: points whose values are predictable (mains frequency 50 Hz, phase voltage about 230/240 V, a setpoint readable on the device display). Checking them confirms the register offset and word order for the whole device in seconds.
- **"Value looks wrong?"**: type what WebCTRL shows (or upload a Network IO report). The app diagnoses the cause (off by one register, word order swapped, scaling missing, wrong table, not supported) and, if it's device-wide, **re-generates every address for that device in one click**, highlighting what needs re-typing.
- Tick points as verified, or upload the Network IO report to verify them in bulk.

**⑨ Close out**
- As-built points schedule and a commissioning record (what was verified, how and when).
- **Library feedback:** verified points promote the profile towards `field_verified`. Corrections become change requests for lead approval.

### 3.3 Design principles for the flow
1. **The library comes first.** The fastest path, searching and picking a device, is always offered first.
2. **Ask only what matters**, and pre-fill with defaults.
3. **Exceptions first.** Reviews show only what needs a decision; confident items are approved in bulk.
4. **Never type an address.** Copy buttons and keyboard shortcuts everywhere.
5. **Every warning has a fix**, written in plain technician language.
6. **Works offline** for prepared jobs.
7. **Learn from every job.** Verification and corrections flow back into the library.

---

## 4. Device library (existing devices database)

### 4.1 Structure
```
Manufacturer ─► Device family (e.g. "ABB ACx580 drives")
                 ├─ Vendor conventions (addressing base, word order, bit tables, address rules)
                 └─ Profile version (model / firmware / map revision, status, history)
                      ├─ Points (role, canonical register, type, scaling, R/W, notes, per-point status)
                      ├─ Variants (e.g. ACH580 / ACQ580 / ACS580)
                      ├─ Device parameters (e.g. 46.01, defaults)
                      ├─ Setup checklist (device and comms)
                      └─ Evidence (source documents, field verifications)
```
- Points are stored in **canonical form** (table + 0-based offset + type + bit + word order + scaling). The ALC address string is **generated**, never stored as free text. One profile therefore works for RTU, TCP, any port prefix and any unit ID.
- **Verification status** per profile and per point: `draft` → `reviewed` → `field_verified`. Each verification records the technician, site, date, WebCTRL/driver version and the observed value.

### 4.2 Seed content (validated and corrected company documentation)
| Source | Content | Import status |
|---|---|---|
| Modbus Devices Register (`modbus_register_points_validated.csv`) | 197 device sheets, 5,604 Modbus points, all ALC-syntax-valid | `draft`, keeping the author's confidence (*from vendor doc* 4,093 / *confirm offset on site* 1,085 / *inferred* 244) |
| 13 legacy site tabs (in the register) | Corrections from `HLI_MODBUS_SHEET_REVIEW.md` applied (Danfoss fault bit, ACH580 temp, MOXA status, EBM scaling, Optidrive unit, ATV61 bits, ABB control word) | `reviewed` |
| PM5300 sheet | 33 points; default TCP unit ID corrected to 255 | `draft` |
| ABB TN062 | ACx580 16-/32-bit parameter rule, 550↔580 crossover, setup items | conventions + `reviewed` |
| CHWP 1 VSD Network IO report | Live values for ACH550 points 40102–40106, 40115 and `Di` 10003/04/08/10 | those points `field_verified` |
| Vendor conventions | From the register's setup notes and our reviews (e.g. Schneider 1-based register numbers, Carlo Gavazzi and Janitza 0-based, Siemens PAC offset +1, Danfoss ×10, ABB parameter rules, word order per vendor) | conventions table, used by the pipeline (§5.3) |

**Seed migration rules:**
- Duplicate sheets for the same device become variants of one family (e.g. "EBM Papst EC Fans" + "ebm-papst MODBUS V6" + "Full Map" → one ebm-papst family with V5/V6 variants).
- Points with open errors (Belimo EV V3 overlap, Condair overlaps, string registers) are imported **with the error attached** and can't be exported until resolved.
- Placeholders (`XX`, `##`, IP masks) → `{unit}` / `{ip}`; `BIT00` → `BIT0`; keywords → canonical casing.
- The seed migration is a repeatable script with golden tests (§14.4).

### 4.3 Governance
- Technicians can use `draft` profiles on their own jobs. Shared library changes (new device, correction) become **change requests** with a diff, approved by a lead.
- A correction to a `field_verified` point needs evidence (observed value or document).
- Profiles show "used on N jobs, verified on M".

---

## 5. Document processing pipeline (new devices)

This is how the app turns a technician's upload into accurate ALC addresses.

```
Intake → Identify → Extract → Detect conventions → Normalise → Cross-check → Build addresses → Review → Draft profile
```

### 5.1 Intake and identification
- Accepts PDF (text or image-only), photos, XLS/XLSX/CSV, DOCX. Image-only PDFs are rendered to images.
- Identifies the manufacturer, model and document revision. **If the device is already in the library**, it offers that profile, or a diff against it ("this document is a newer map revision: 4 registers added, 1 moved").

### 5.2 Extraction (the AI only extracts)
- Spreadsheets and text PDFs go through deterministic parsers first. Scanned documents and photos go to a vision model (Claude API) with a strict JSON schema.
- It captures **each row exactly as written** (address text, name, type, units/scaling, R/W, notes, footnotes), **plus document-level evidence**: addressing statements ("addresses are 0-based"), function-code tables, example request frames, word-order statements and section headings ("Input registers").
- Every field carries a confidence value and a source link (page and region), so the review screen can show the original.
- Guidance rows ("no direct equivalent…") are classified as `engineering_decision`.

### 5.3 Addressing-convention detection (the key to accuracy)
For each document, and for each table where they differ, the app decides **with evidence**:

| Decision | Evidence used, strongest first |
|---|---|
| **Number style**: Modicon (40001/400001), plain register number, 0-based address/offset, hex, vendor parameter (01.06, 16-14, D001) | Explicit statement → column header ("Offset", "Address (hex)", "Register") → value patterns (prefix digit, hex letters, "xx.yy") → vendor convention in the library |
| **Base**: 0-based or 1-based | Explicit statement → **worked example frame** (e.g. "30107 → start address 0x006B" ⇒ wire = N) → vendor convention → first register number (0 ⇒ 0-based) |
| **Table** per point (coil, discrete input, input register, holding register) | Function-code column → prefix → section heading → R/W |
| **Data type and width** | Type column → "2 registers"/"32-bit" → spacing of consecutive addresses |
| **32-bit word order** | Explicit statement / example → vendor convention → unknown (flag) |
| **Scaling** | Units/scale column → notes parsed into formulas (incl. parameter- and register-dependent scaling) |

Each decision has a **confidence level**. If evidence conflicts or is missing, the technician gets **one plain question** (e.g. "This manual lists *register 3000* for Current A. Is that the number on the wire (0-based) or a Modicon register (1-based)? Most Schneider meters are 1-based."). If it still isn't certain, the device is marked **"confirm offset on site"**, and a probe point is assigned (§7.1).

### 5.4 Normalisation (deterministic)
Every point is converted to canonical form: `table`, `offset` (0-based PDU), `type`, `bit`, `regs`, `word_order`, `scaling`, `access`. Bitfield words are expanded into binary points using bit tables. Vendor rules (§6.4) calculate addresses from parameter numbers.

### 5.5 Cross-checks
- **Vendor rules:** recalculate from parameter numbers (ABB, Danfoss, ebm-papst…). A mismatch is a *datasheet discrepancy* (V03), which caught 3 errors in ABB's TN062.
- **Structure:** 32-bit points spaced by 2, no overlaps (V17), monotonic sequences, duplicates (V01).
- **Family comparison:** compare with library profiles of the same vendor or family. If a known map has Current A at 3000 and the new document shares 90% of it, a different offset on one point is flagged.
- **Semantics:** name vs register meaning, e.g. "Temp" on a current register, or "Fault" on a trip-lock bit (V10).
- **ALC compatibility:** keyword vs table vs microblock, ranges, strings, 64-bit (V14–V26).

### 5.6 Address generation (accuracy by construction)
- The ALC string is **built** from canonical point + device instance + port, using the grammar in `alc_datatypes.yaml`: prefix (`modbus`/`modbus1`/`modbus2`/`mtcpip`), keyword, register (5-digit if ≤ 9999, else 6-digit), unit ID, IP or IP index.
- **Round-trip guarantee:** every generated string is parsed back by the independent ALC parser, and must reproduce the same canonical point. A mismatch is a build failure, never an export. **This makes address syntax errors impossible**; what's left to verify is whether the device's documentation was right.

### 5.7 Review and save
- The review screen lists exceptions first, then a single "approve remaining" action.
- The result is a draft profile available on this job immediately, and a change request for the shared library.

---

## 6. ALC addressing rules: resolution status

Full detail is in `ALC_MODBUS_ADDRESSING.md`. **Every question that affects the address string is resolved.** The remaining items are driver settings or commissioning checks, which the app handles in the setup checklist and the probe points.

### 6.1 Address format
```
Serial:          modbus://<Type>/<Register>/<UnitID>
Serial, by port: modbus1://… | modbus2://…              (port S1 / S2, drv_fwex controllers)
TCP/IP:          mtcpip://<Type>/<Register>/<UnitID>/<IPv4 | IP index>
```
| Keyword | Data | Regs | Ranges | Microblocks |
|---|---|---|---|---|
| `Uint` / `Sint` | 16-bit unsigned / signed | 1 | 3xxxx/4xxxx (5-digit ≤ 9999, else 6-digit up to 465535) | ANI; ANO (holding only) |
| `Uint32` / `Sint32` / `Float` | 32-bit | 2 (address the lower) | same | ANI; ANO (holding only) |
| `BIT0`–`BIT15` | one bit, BIT0 = LSB | 1 | same | BNI; BNO (holding only) |
| `Do` | coil | – | 1–9999 | BNI, BNO |
| `Di` | discrete input | – | 10001–19999 | BNI |

### 6.2 Resolution table
| Question | Answer | Basis |
|---|---|---|
| Grammar, keywords, prefix | As above; case-insensitive input, canonical output | Live job + ALC/Carrier docs + company field sheets |
| Register numbering | Modicon, **1-based** | Live job (40104 = parameter 0104) |
| 6-digit registers | Accepted, 400001–465535 / 300001–365535 | ALC docs + field sheets (`400107`, `416140`) |
| Coils / discrete inputs | `Do` 1–9999 plain; `Di` 10001–19999 | ALC/Carrier docs + field sheets (MOXA `DO/1`; ABB `Di`) |
| `BITn` numbering | 0–15, **BIT0 = LSB** | ALC docs + field practice (Danfoss BIT11 = Running) |
| `Sint`, `Uint32`, `Sint32`, `Float` | Valid | ALC cut sheet + field sheets (Siemens WZU, Schneider, Zener) |
| 32-bit word order | **Driver-wide setting** "Reverse FLOAT/32 bit Integer": **Yes = high word first**, No = low word first | Field practice (Schneider, Danfoss, MOXA, Siemens = Yes), ABB FSCA 51.11 LOHI = No, register notes |
| Modbus TCP | IP in the address (or IP index); port 502; unit 255/0 = device itself | Field practice (MOXA) + Carrier docs |
| Unsupported | 64-bit, strings; coils > 9999, DIs > 19999 | ALC cut sheet / docs |
| Limits | 800 points per OptiFlex; 60 TCP connections; ref name ≤ 40 chars | ALC docs |

### 6.3 Not affecting the address string (handled by checklist or commissioning)
| Item | How the app handles it |
|---|---|
| Name and scope of the word-order setting on OptiFlex/G5 (LGR calls it "Reverse FLOAT/32 bit Integer") | The checklist states the requirement ("32-bit word order: high word first (Reverse = Yes)"). The probe point confirms it. Wording is configurable once seen on an OptiFlex driver page |
| Whether `modbus1://`/`modbus2://` apply to your ALC controllers | Default output is `modbus://` (proven on site). The port prefix is an export-profile option |
| FC06 vs FC16 for single-register writes | Not part of the address. A device note where a device rejects one |
| Optional formal proof tests T04/T07 | Kept in the self-test export; not required |

### 6.4 Vendor address rules (library conventions)
| Vendor | Rule | Example |
|---|---|---|
| ABB ACH550 / ACx580 (16-bit) | `40000 + group×100 + index` | 01.06 → `40106` |
| ABB ACx580 (32-bit, 58.33 = 0) | `420000 + 200×group + 2×index` | 01.06 → `420212` |
| ABB (ABB Drives profile) | status bit *n* → `Di 10001+n`; control bit *n* → `Do n+1` | TRIPPED → `10004` |
| Danfoss FC / VLT 6000 | parameter × 10 | 16-14 → `416140` |
| Schneider PowerLogic (iEM/PM) | register number as listed, 1-based | 3060 → `43060` |
| Schneider ATV61 | logical address + 1 | 3204 → `43205` |
| ebm-papst | hex + 1 | `D001` → `453250` |
| MOXA ioLogik | 0-based hex + 1 | `0x0010` → `30017` |
| Siemens PAC | offset + 1 | offset 1 → `40002` |
| Carlo Gavazzi, Janitza | 0-based address + 1 | 19000 → `419001` |

More come from the register's setup notes during seed migration.

---

## 7. Commissioning and verification

### 7.1 Probe points
For each device instance the app picks 1–3 **probe points** with predictable values. Checking them confirms the device's offset and word order:
| Probe type | Expected | Detects |
|---|---|---|
| Mains frequency | 50 Hz (project locale) | offset (neighbours read V or A), word order (floats) |
| Phase / line voltage | 230–240 V / 400–415 V | offset, word order, scaling |
| Value shown on the device display | as read by the tech | offset, scaling |
| Status matching the device's local state | Running / Stopped | bit numbering, wrong word |
The app prefers 32-bit probes for devices with 32-bit points, because they expose word-order errors.

### 7.2 Diagnosis helper ("value looks wrong?")
Input: the value seen in WebCTRL (and its error text, if any). The app tests these hypotheses against the device profile:
| Hypothesis | Test |
|---|---|
| Scaling missing / wrong | observed ÷ expected ≈ 10ⁿ, or matches a parameter-based factor |
| Word order swapped | reinterpret the observed value with words swapped → plausible (e.g. 11750 ↔ 770,048,000) |
| Off by ±1 register | observed matches the expected value of the neighbouring register or point; floats read as garbage |
| Wrong table | WebCTRL error text (illegal data address / exception) on an otherwise valid register |
| Not available / unsupported | 65535, 0x8000, NaN, vendor "invalid" markers |
| Wrong point meaning | value matches another point's register (e.g. Temp = Current) |

If a cause applies to the whole device (offset or word order), **"Apply to device" re-generates all its addresses** (or changes the port's word-order instruction), lists the microblocks to re-type, and records the finding against the profile.

### 7.3 Network IO report audit
Upload a WebCTRL Network IO report (PDF). The app parses the points, addresses and live values (rejoining wrapped text), matches them to the job or library profile, runs all checks, decodes control/status words, suggests the model, and **bulk-verifies** points with plausible values. It also audits jobs not created in the app (Workflow C).

---

## 8. Functional modules

| Module | Scope | Acceptance criteria |
|---|---|---|
| **M1 Ingestion** | PDF (text/image), photos, XLS (incl. broken defined names), XLSX, CSV, DOCX | TN062, Network IO report, HLI XLS, register XLSX and PM5300 all ingest |
| **M2 Extraction** | Deterministic parsers + vision LLM; row capture as written; document-level evidence; confidence + source | TN062 Tables 1–2 fully extracted, footnotes attached, guidance rows classified |
| **M3 Convention detection** | §5.3 decisions with evidence and confidence; single-question prompts | Finder (worked example ⇒ wire = N), Vertiv (4xxxx-for-all ⇒ per-FC mapping), Schneider (1-based) and Carlo Gavazzi (0-based) all decided correctly from their documents |
| **M4 Normalisation & vendor rules** | Canonical points; parameter/hex/offset conversion; bitfield expansion | 100% branch coverage of address and scaling functions; TN062 discrepancies detected |
| **M5 Address builder & parser** | Grammar from `alc_datatypes.yaml`; round-trip guarantee; Python and TypeScript (offline) implementations tested against the same fixtures | 5,604 register addresses round-trip; Python and TS agree on every fixture |
| **M6 Validation engine** | V01–V32 (§9) | Every §14 detection fires |
| **M7 Device library** | Families, versions, variants, conventions, status, evidence, change requests, diff | Seed migration reproduces `modbus_register_points_validated.csv` with corrections applied |
| **M8 Job & instance** | Jobs, controllers, ports, instances, cloning, parameters, port-conflict check | CHWP 1–4 cloned with unit IDs 4–7 in one step; Belimo EV on a high-word-first port → V28 |
| **M9 Templates & naming** | Equipment templates (VSD 13-point standard first), naming profile, spares block | ACH550 + VSD template reproduces the reference job (normalised) plus VSD Hours |
| **M10 Entry mode & exports** | Card and table views, copy buttons, shortcuts, XLSX/PDF schedule, logic notes, setup checklist, expected values, self-test | Tech enters a 13-point VSD + spares using only copy/shortcut actions |
| **M11 Commissioning** | Probe points, diagnosis helper, apply-to-device, verification records | Observed 770,048,000 on a kWh probe ⇒ "word order"; observed V on a frequency probe ⇒ "offset −1" |
| **M12 Audit** | Network IO report parser, decode, model suggestion, bulk verify | All §14.2 detections |
| **M13 Offline PWA** | Cache library subset, jobs and exports; queue changes for sync | A prepared job is completed in flight mode and syncs afterwards |

---

## 9. Validation rules

| ID | Rule | Severity |
|---|---|---|
| V01 | Duplicate register + unit + type within a program | error |
| V02 | 32-bit point overlaps a register used by another point | error |
| V03 | Address does not match the vendor address rule (datasheet discrepancy) | error |
| V04 | Ref/display name convention violations | warning/info |
| V05 | Writable point mapped as input, or read-only point as output | error |
| V06 | Keyword not field-verified in config | warning |
| V07 | 32-bit word order of the device unknown | warning |
| V08 | Scaling relies on a default device parameter | warning |
| V09 | Point unavailable for the selected variant | error |
| V10 | Name vs register meaning mismatch | error |
| V11 | Same address or binding listed twice on one point | warning |
| V12 | Live value outside the expected range (audit/commissioning) | warning |
| V13 | Two points with identical live values on the same register | error |
| V14–V16 | Keyword vs table; keyword vs microblock; write to read-only table | error |
| V17 | 32-bit type at N while N+1 is used by another point | error |
| V18 | Unit ID out of range (1–247 serial; 0–255 TCP) | error |
| V19 | Invalid IPv4/IP index; more than 60 TCP devices per controller | error |
| V20 | Register outside documented ranges | error |
| V21 | `BITn` outside 0–15 | error |
| V22 | Non-canonical casing / keyword typo / `BIT00` | info, auto-fix |
| V23 | String fails the ALC grammar (round-trip failure) | error |
| V24 | More than 800 Modbus points on one controller | error |
| V25 | Ref name > 40 chars, leading digit, uppercase, space, illegal character | error |
| V26 | 64-bit, string or ASCII data requested | error |
| V27 | Counter rollover (16-bit, or low 32 bits of 64-bit) | info |
| V28 | Conflicting word order or serial settings on one port/driver | error |
| V29 | Placeholder left, or hard-coded unit ID/IP | error |
| V30 | Template completeness (standard point missing) | info |
| V31 | Control word holds an edge-triggered bit (e.g. RESET) high | warning |
| V32 | Profile point still `draft` with "confirm offset" and no probe verified on this job | warning |

---

## 10. Architecture

| Layer | Choice | Reason |
|---|---|---|
| Frontend | React + TypeScript + Vite **PWA** (IndexedDB cache, service worker), AG Grid, TanStack Query | Laptop beside EIKON, phone on site, offline jobs |
| Backend | Python 3.12, FastAPI, Pydantic v2 | PDF, OCR and Excel libraries; schemas shared with the LLM output |
| Extraction | `pymupdf`, `pdfplumber`, `openpyxl`, `xlrd` (name parsing disabled) / LibreOffice headless, Claude vision API, `pytesseract` fallback | Mixed document quality |
| Address engine | Python (server, authoritative) + TypeScript port (offline); both driven by `alc_datatypes.yaml` and tested against the same fixtures | Offline address generation must match the server exactly |
| DB | PostgreSQL (SQLite for dev/tests), SQLAlchemy 2, Alembic | Shared library, jobs, audit trail |
| Auth | Company login with technician / lead roles (SSO later) | Library governance |
| Deploy | Docker Compose (web + api + db) | Internal server or cloud (O9) |

### Engineering principles
1. **Pure, deterministic domain core** (conventions, normalisation, rules, address build/parse, diagnosis). No I/O and no LLM calls, so it is fully unit-tested.
2. **The AI extracts; it never decides.** Every AI field is schema-validated, carries confidence and source, and passes through the deterministic engine.
3. **Canonical storage, generated strings.** Addresses are never stored as free text in profiles.
4. **Configuration over code:** ALC datatypes and grammar, vendor conventions, templates, naming, spares, bit tables (YAML, versioned).
5. **Every fact carries its confidence and evidence.**
6. **Fixture-driven development** (§14).

### Repository layout
```
/backend/app
  api/                 # routers: jobs, library, ingest, review, export, audit, commissioning
  domain/
    models.py          # Pydantic models (§11)
    conventions.py     # §5.3 convention detection
    normalise.py       # canonical conversion, vendor rules, bitfields
    address.py         # ALC build/parse, round-trip
    scaling.py         # formulas, rollover
    bitwords.py        # control/status bit tables, decode
    diagnose.py        # §7.2 hypotheses
    probes.py          # §7.1 probe selection
    naming.py
    rules/             # V01..V32
  ingest/  extract/  library/ (seed_migration.py, change_requests.py)  audit/  export/
  config/  alc_datatypes.yaml  vendors/*.yaml  templates/*.yaml  naming_default.yaml  spares.yaml
/frontend/src
  pages/ Jobs, JobDetail, AddDevice, Configure, Points, Preflight, EntryMode, Commission, Library, Review, Audit, Settings
  address-engine/      # TS port of address.py + validator, generated from YAML
  offline/             # IndexedDB, sync queue
/fixtures              # see §14
/docs                  # this document set
```

---

## 11. Core data model (sketch)

```python
class VendorConvention:   # per manufacturer/family, with evidence
    number_style: Literal["modicon","register","offset0","hex","parameter"]
    base: Literal[0,1]; word_order: Literal["high_first","low_first","n/a","unknown"]
    address_rules: list[str]; bit_tables: dict[str, BitTable]

class ProfileVersion:     # one device map revision
    family_id: UUID; model: str; firmware: str | None; map_revision: str | None
    variants: list[str]; protocol: list[Literal["rtu","tcp"]]
    parameters: dict[str, DeviceParam]; setup_checklist: list[str]
    required_serial: SerialRequirement | None
    status: Literal["draft","reviewed","field_verified"]; evidence: list[Evidence]

class CanonicalPoint:
    role: str | None            # template role, e.g. "vsd.fault"
    name: str; table: Literal["coil","discrete_input","input_register","holding_register"]
    offset: int                 # 0-based PDU
    type: Literal["uint16","int16","uint32","int32","float32","bit"]; bit: int | None
    access: Literal["R","RW","W"]; scaling: Scaling; units: str | None
    expected_range: tuple[float,float] | None; probe_class: str | None
    variants: list[str] | None; status: str; source: SourceRef | None; notes: str

class Job:  site: str; location_path: list[str]; controllers: list[Controller]
class Controller:  model: str; ports: list[Port]
class Port:  kind: Literal["rtu","tcp"]; prefix: Literal["modbus","modbus1","modbus2","mtcpip"]
             baud: int | None; parity: str | None; stop_bits: int | None
             word_order_setting: Literal["high_first","low_first","unset"]
class DeviceInstance:
    job_id: UUID; profile_version_id: UUID; variant: str | None
    tag: str; index: int; program_ref: str; program_display: str
    port_id: UUID; unit_id: int; ip: str | None; ip_index: int | None
    parameter_values: dict[str, float]; selected_points: list[UUID]
class GeneratedPoint:      # computed, never hand-edited
    instance_id: UUID; point_id: UUID; microblock: str; ref_name: str; display_name: str
    address: str; logic_note: str; issues: list[Issue]
class Verification:  instance_id: UUID; point_id: UUID; observed: str; result: str
                     method: Literal["probe","manual","network_io_report"]; by: str; at: datetime
class ChangeRequest:  profile_version_id: UUID; diff: dict; evidence: list[Evidence]; status: str
```

---

## 12. Milestones

| # | Milestone | Contents | Definition of done |
|---|---|---|---|
| **M0** | Foundations | Repo, CI, Docker, models, YAML config | CI green; empty app runs |
| **M1** | Address engine & rules | Canonical model, address build/parse with round-trip, vendor rules, V01–V32, naming | All register addresses round-trip; golden ACH550 schedule matches |
| **M2** | Library seed | Seed migration (register + corrections + PM5300 + TN062 + CHWP evidence), families/variants, search | 197 devices searchable; corrections applied; §14.3–14.4 detections |
| **M3** | **Onsite flow from library** | Jobs, ports, instances, cloning, templates, pre-flight, setup checklist, **entry mode**, exports | Steps ①–④ and ⑥–⑦ in under 2 minutes for an ACH550 |
| **M4** | Commissioning & audit | Probe points, diagnosis helper, apply-to-device, verification records, Network IO audit | §14.2 detections; diagnosis AC (module M11) |
| **M5** | New-device pipeline | Ingestion, extraction, convention detection, review (exceptions first), draft profiles, change requests | TN062 → reviewed draft in under 10 minutes; module M3 AC for Finder/Vertiv/Schneider/CG |
| **M6** | Offline & pilot | PWA offline, TS address engine parity, nameplate photo search, auth roles, polish | Prepared job completed offline; pilot with 2–3 technicians |

**Ordering:** the library-driven onsite flow (milestone M3) ships before the AI pipeline (milestone M5). With 197 seeded devices, most jobs can use the app from day one.

---

## 13. Open items

| # | Item | Impact | Owner |
|---|---|---|---|
| O1 | Controller hardware on current jobs (LGR / OptiFlex / G5) | Checklist wording; 800-point limit | User |
| O2 | OptiFlex driver page: wording of the word-order setting; per port or per controller | Checklist wording and V28 scope (not addresses) | First OptiFlex job |
| O3 | Whether `modbus1://`/`modbus2://` apply to your ALC controllers | Optional prefix (default `modbus://` is proven) | First OptiFlex job |
| O4 | Company decision: ABB control word 1151/1150 + reset pulse | Library defaults | Engineering lead |
| O5 | Fix the register's source sheets, or let the app library supersede them | Source of truth | Register owner |
| O6 | Field verification backlog (184 researched devices; 1,085 "confirm offset" points) | Profile status | Ongoing, via probe points |
| O7 | Templates beyond VSD (meter, EC fan, chiller, boiler, AHU, VRF gateway) | Pre-selection | Leads |
| O8 | Schedule column order to match the EIKON microblock dialog | Entry mode layout | Technician feedback |
| O9 | Hosting, and approval to send datasheets to an external AI API | Pipeline (milestone M5) | IT / management |
| O10 | Project locale defaults (50 Hz, 230/400 V, °C) | Probe expectations | Settings |

---

## 14. Test fixtures and expected detections

### 14.1 ABB Technical Note 062 (`fixtures/abb_tn062_550_to_580.pdf`)
Image-only PDF, 8 pages, crossover tables, footnotes ¹²³.
- **V03:** Table 2 Drive status word 1 (P06.16) listed `420832`, calculated `421232`; Last fault (P04.11) listed `420882`, calculated `420822`.
- **V10:** Table 2 Run time → `421006` labelled "HVAC status word" (= P05.03 Hours run). Source label: 550 side 40412/40413 off by one.
- **`engineering_decision`:** 40303, 40304; 40305–40309 go to the setup checklist (04.41–04.71).
- **Parameter-dependent scaling:** 40101/40102 (46.01), 40106 (46.02), 40107 (46.05). **V07** on all 32-bit points.

### 14.2 Network IO report, CHWP 1 VSD (`fixtures/alc_network_io_chwp1_vsd.pdf`)
42 Example St / HVAC / Chillers / CHWP 1 VSD Data, unit 4, ACH550.
| Must detect | Rule |
|---|---|
| VSD Temp In on `40104` (motor current), same value as VSD Current In. Should be `40110` | V01, V10, V13 |
| Control Word 1279 (`0x04FF`): RESET bit held high | V31 |
| Status DIs 10003/04/08/10 = ABB status bits 2/3/7/9: correct | audit pass → `field_verified` |
| VSD Hours missing from the VSD set | V30 |
| VSD kWHR duplicate address entry; Vsd Speed In duplicate binding | V11 |
| kWh 16-bit rollover | V27 |
| `DI`/`Di` casing; ref names missing `_in`/`_out`; display casing | V22, V04 |
| Model suggestion: ACH550 (500 → 50.0 Hz) | audit info |

### 14.3 Original company sheet (`fixtures/hli_modbus_point_addresses.xls`)
Legacy XLS with broken defined names.
| Must detect | Rule |
|---|---|
| ABB 1279/1278 control word | V31 |
| ACH580 VSD Temp `403501` = motor temp | V10 |
| Danfoss Fault `BIT06` (trip lock) instead of `BIT3`; `BIT06` format | V10, V22 |
| iEM3000 "Apparent Energy" = low 32 bits of Int64 Active Energy (Wh) | V10, V27 |
| MOXA DI0–15 = counters | V10 |
| EBM setpoint ×65536 vs 0–64000; missing D101 = 1 | scaling check, checklist |
| ATV61 Status/Fault bits inconsistent with ETA | V10 (warning) |
| Optidrive hard-coded unit `2` | V29 |
| Placeholders, casing | V22, V29 |

### 14.4 Modbus Devices Register and PM5300 (`fixtures/modbus_devices_register_261202.xlsx`, `fixtures/pm5300_alc_bms_modbus_points.xlsx`)
- **Must pass:** 5,604/5,604 and 33/33 addresses on grammar and range, with round-trip.
- **Must detect:** all §14.3 items in the 13 legacy tabs; Belimo EV V3 `40014`/`40015` overlap (V17); Condair `31201`/`31212` overlaps (V17); 9 string points (V26); Vertiv Liebert UPS + Zener ×2 word order unknown (V07); 55 low-32-of-64 reads (V27); 213 `BIT00` normalisations (V22); PM5300 default unit 1 on direct TCP (warning); ABB control-word contradiction between the site tabs and the FSCA-01 sheet (V31).
- **Must not flag** as errors: notes that mention other registers or constants.
- **Seed migration golden output:** `modbus_register_points_validated.csv` (canonical/corrected addresses and statuses).

### 14.5 Convention-detection cases (from the register's documented conventions)
| Device | Document says | Correct decision |
|---|---|---|
| Finder 7M | "30107 → start address 0x006B" | Modicon-style number with wire = N; ALC = N + 1 within 3xxxx |
| Vertiv CoolLoop | 4xxxx numbers for every function code | Map per FC: FC04 49201 → `39201`, FC02 → `1xxxx`; flag "confirm offset" |
| Schneider PM5300 / iEM3000 | register 3000 | 1-based → `43000` / `403000` |
| Carlo Gavazzi EM24 | 0-based address 0x0000 | `30001`; low word first |
| Siemens PAC3200 | offset 1 | `40002`; high word first |
| ebm-papst | `D001` | `453250` |

---

## 15. Risks

| Risk | Mitigation |
|---|---|
| Wrong vendor documentation or AI-researched maps in the library | `draft` status with source confidence; vendor-rule and family cross-checks; probe points; `field_verified` only from live evidence |
| AI extraction errors | Schema validation, confidence, source preview, exceptions-first review, deterministic checks |
| Ambiguous addressing conventions | Evidence-ranked detection, single-question prompts, "confirm offset" with mandatory probe (V32) |
| Driver-wide word-order conflicts | V28 at the moment a device is added to a port |
| No internet on site | PWA offline for prepared jobs; TS address engine with parity tests |
| Library drift and unreviewed edits | Change requests with diff and evidence; lead approval |
| Techs skipping checks | Errors block export; overrides logged; V32 reminder until probes are verified |
| Scope creep (direct EIKON/WebCTRL integration, BACnet) | Non-goals for v1; revisit after the pilot |
