# Build status

*PointForge build 2 · 8 December 2026 · against Project Scope v0.3*

## What runs today

**Build 2 adds the installable app.** The same code now runs as an offline web app hosted on GitHub Pages at https://reece320.github.io/pointforge/ (see `docs/DEPLOY.md`). There, jobs are saved on each device. Library updates travel as an updates file that a lead commits to `library_updates/`. The claude.ai artifact version still works from the same build.


The app runs in the browser as a private claude.ai artifact. The address engine, validation, schedule generation and diagnosis all run locally in TypeScript. The Python backend (FastAPI) has the same engine, and both are tested against shared fixtures. Data is stored as follows:

- **Jobs** are private to each user.
- **Field verifications, devices added by technicians and change requests** are shared with everyone who uses the app.
- **The seeded device library** (203 devices, 5,820 points) ships with the app.

## Milestones

| # | Milestone | State | Notes |
|---|---|---|---|
| M0 | Foundations | **Done** (no CI yet) | Repository layout, YAML config (`alc_datatypes`, `naming`, `spares`, VSD template), Pydantic models. No CI pipeline or Docker image yet |
| M1 | Address engine & rules | **Done** | Canonical model, build/parse with round-trip, 8 vendor numbering styles, naming profile, 18 of the 32 validation rules |
| M2 | Library seed | **Done** | 203 devices (197 register devices plus PM5300), corrections applied, CHWP evidence marks 9 ACH550 points field-verified, 12 points blocked |
| M3 | Onsite flow from library | **Done** | Jobs, controllers and ports, cloning with unit IDs counting up, VSD template, pre-flight, setup checklist, entry mode with C/R/D/N/P keys, XLSX/CSV export |
| M4 | Commissioning & audit | **Partly done** | Probe points, diagnosis helper, offset shift, word-order swap, verification records, as-built XLSX. **Network IO report audit (M12) is not built** |
| M5 | New-device pipeline | **Done (first version)** | PDF/photo/XLSX/CSV intake; AI extraction (text, or page images for scans); paste-a-table route; convention detection with evidence and override; exceptions-first review; drafts saved to the shared library |
| M6 | Offline & pilot | **Mostly done** | TS engine parity is proven. **Offline installable app done** (tested: loads, builds a schedule and exports with no network). No sign-in: the repository and app are public. Nameplate photo search is not built |

## Tests

| Suite | Count | Covers |
|---|---|---|
| Python (`backend/tests`) | **81 pass** | Every library point round-trips on 4 transports, register CSV golden, ACH550 reference job (`chwp_1_vsd`: 40104 current, 40110 temperature, Di 10004 fault), V28 Belimo + Eastron conflict, offset shift, probes, drive probes, diagnosis cases, updates-file merge |
| TypeScript parity (`frontend/tests`) | **16 pass** | 5,224 parse cases (35 expected rejections), convert, detect and diagnose cases, ACH550 schedule golden, all checked against the Python output |
| Browser smoke test | Pass | Every page, plus a full job (ACH550 → pre-flight → entry → commission), with no console errors; the same job again with the network off |

## Validation rules implemented

V01, V04, V05, V07, V14, V16, V17, V18, V19, V20, V21, V23, V24, V25, V27, V28, V29, V32.

Not yet: V02, V03, V06, V08–V13 (these need variant data or live values; V12 and V13 belong with the audit), V15, V22 (auto-fix casing), V26, V30, V31.

## Deviations from the scope

1. **Offline works in the installed app only.** The claude.ai version can't run a service worker. In the installed app, jobs live on each device and are not shared live; shared data needs a database (Stage 2).
2. **AI extraction works only in the claude.ai version.** The installed app uses "Paste a table". In the claude.ai version, AI extraction uses Claude through the artifact platform. This settles open item O9 for now, because datasheets go only to Claude under the user's account. Get IT to confirm before using it with confidential documents.
3. **Change requests do not patch seeded devices automatically.** A lead resolves them. Edits go into a technician-added copy of the device.
4. **DOCX intake is not supported.** Save Word documents as PDF first.
5. **Family comparison cross-check (§5.5)** is not built. The review shows per-table decisions, word order, rejected rows and exceptions.

## Next steps

1. Network IO report audit (M12): parse the report PDF, decode values, suggest models, verify in bulk.
2. Remaining validation rules, starting with V02, V22, V26 and V31.
3. Meter template (O7) and project locale settings (O10: 50 Hz, 230/400 V defaults are hard-coded now).
4. CI and a Docker image for the Python backend if it is to be hosted.
5. Pilot with 2–3 technicians. Collect the entry-mode column order (O8) and controller hardware (O1).

## Library recheck progress (Dec 2026)

`scripts/recheck_library.py` holds every recheck rule; it is idempotent. Run it from the repo root after
`curate_library.py`, then rebuild with `python -m pointforge.library.build` (from `backend/`).

Confidence counts now: vendor_doc 4717, confirm_offset 875, inferred 155, site_sheet 73 (5,820 points).

- **Tier 1 (site_sheet points): done.** Still open, with no manufacturer document available: ABB ACH580/ACS580, Zener
  MSC-3 (both maps), Altivar 61, Siemens WZU-485D, VLT 6000 (7 points).
- **Tier 2 (confirm_offset points): done.** Devices where the numbers and names match but the document never says whether
  it counts from 0 or 1 keep confirm_offset plus a "checked" evidence line. Blocked: Phoenix EMpro, Onicon, Socomec,
  Bacharach, Intesis MH, Fujitsu. Only on manual-sharing sites: York, E3Point, Drager, Dwyer GSTC, WZU, some Rayleigh
  models, Daikin EWAD, Systemair, Infinitum.
- **Tier 3 (inferred points): in progress, batch 1 done.**
  - Confirmed: RI-D150 (7 points moved to the right registers), RI-D461R (all 61, against Schneider's METSEEMD461R
    list), RI-D380/D480 (3 each), CM4000 energy (12) plus its scale-group registers.
  - Next to check:
    - Janitza 190xx list (needs the UMG 512 Modbus address list).
    - Schneider PM2100 (8) and PM8000 (3): register lists are on download.se.com, which the user declined to add.
    - Eastron SDM72D-M config (6): manual on docs.vekto.nl, also declined.
    - Siemens PAC4200 float energy units (7).
    - Socomec E23/E24, P44 and Digiware (behind Cloudflare).
    - RI-D440R: no own list exists; it stays inferred.
  - Inferred on purpose (leave as is):
    - 64-bit low halves on ABB B23 and PowerTag.
    - iC7 example mappings.
    - Vaisala error bits taken from the GMW90.
    - PM700 scale factors, Toshiba FA04, ZA i25.
