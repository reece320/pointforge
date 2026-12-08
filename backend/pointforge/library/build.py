"""Build the app's device library: the committed base library plus technicians' updates files.

  library/base.json        the company library, already cleaned for publication (written by seed.py
                           on a machine that has the private company documents)
  library_updates/*.json   site findings committed by leads
  -> frontend/public/data/library.json   (generated, not committed)

Run: python -m pointforge.library.build
"""
from __future__ import annotations

import json
import re
import sys
from pathlib import Path

ROOT = Path(__file__).resolve().parents[3]
BASE = ROOT / "library" / "base.json"
OUT = ROOT / "frontend" / "public" / "data" / "library.json"


def load_base() -> dict:
    return json.loads(BASE.read_text(encoding="utf-8"))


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


# Wording that refers to the company's existing documentation (its register and site sheets),
# rewritten so the published library talks about library entries instead. Manufacturer datasheets stay.
_REWORD: list[tuple[str, str]] = [
    (r"Network IO report, [^:]*\(unit (\d+)\): live values plausible", r"Live values checked on site (unit \1)"),
    (r"Company sheet uses (.*?), which hold", r"Avoid \1: they hold"),
    (r"\s*Decision O\d+\.", ""),
    (r"\s*\(?per (?:this )?batch convention\)?", ""),
    (r"\s*-\s*same as the site sheet", ""),
    (r"\bthe existing ALC sheet\b", "the library entry"),
    (r"\b(?:the )?existing ALC sheets?\s+'", "the library entry '"),
    (r"\bexisting ALC sheet\b", "library entry"),
    (r"\b(?:the )?existing (sheets?\s+)?'", "the library entry '"),
    (r"\bexisting ([\w/ .+-]+?) sheets\b", r"\1 entries"),
    (r"\bexisting ([\w/ .+-]+?) sheet\b", r"\1 entry"),
    (r"(?<!data )(?<!Data' )(?<!configuration )\bsheets\b", "entries"),
    (r"(?<!data )(?<!Data' )(?<!configuration )\bsheet\b", "entry"),
    (r"(?<!data )(?<!Data' )(?<!configuration )\bSheet\b", "Entry"),
    (r"\s*Matches ALC site entry(?: address)?[.;]?", ""),
    (r"\bALC site entry had\b", "previously"),
    (r"\bwas missing on the site entry\b", "is required"),
    (r"\bExisting ALC site entry\b", "This library entry was"),
    (r"\bALC site entry\b", "earlier entry"),
    (r"\s*\(as the site entry\)", ""),
    (r"\s*\(WZU-485D site entry\)", ""),
    (r"\bsite entry\b", "earlier entry"),
    (r"\bExisting ALC entry\b", "The library entry"),
    (r"\bthe existing ALC ('[^']+') entry\b", r"the library entry \1"),
    (r"(library entry '[^']+') entry\b", r"\1"),
    (r"'\s+entry\b", "' entry"),
    (r"  +", " "),
]


def _reword(text: str) -> str:
    for pat, rep in _REWORD:
        text = re.sub(pat, rep, text)
    return text.strip()


def public_copy(lib: dict) -> None:
    """The app's library.json is served publicly: keep the register data, drop where it came from.

    Removes source document names and any mention of the company's existing documentation
    (register, site sheets). Engineering notes, corrections and word-order reasoning stay,
    reworded, because technicians need them on site. Safe to run more than once.
    """
    lib.pop("generated_from", None)
    for d in lib["devices"]:
        d["source"] = ""
        d["sources"] = []
        # setup notes that open by naming the source document: keep only the engineering after it
        setup = []
        for line in d.get("setup", []):
            if re.match(r"\s*(?:(?:map|address format|register map|data)\s+)?source\b", line, re.I):
                parts = re.split(r"\.\s+(?=[A-Z('])", line, maxsplit=1)
                line = parts[1].strip() if len(parts) > 1 else ""
            if line:
                setup.append(line)
        d["setup"] = [_reword(x) for x in setup]
        # no mention of the company's existing documentation
        d["sheet_status"] = ""
        d["legacy_site_sheet"] = False
        d["title"] = _reword(d.get("title", ""))
        d["word_order"]["evidence"] = _reword(d["word_order"].get("evidence", ""))
        for p in d["points"]:
            for f in ("notes", "logic"):
                if p.get(f):
                    p[f] = _reword(p[f])
            p["evidence"] = [_reword(e) for e in p.get("evidence", [])]
            for i in p.get("issues", []):
                i["msg"] = _reword(i["msg"])


def build() -> dict:
    lib = load_base()
    files = list(UPDATES_DIR.glob("*.json")) if UPDATES_DIR.is_dir() else []
    if files:
        s = apply_updates(lib, files)
        print(f"Updates: {s['files']} files, {s['devices']} devices, {s['verifications']} verifications"
              + (f", {s['unmatched']} not matched" if s["unmatched"] else ""))
        for c in s["changes"]:
            print(f"  Change request (not applied): {c}")
    public_copy(lib)
    return lib


def main(argv: list[str]) -> None:
    out = Path(argv[1]) if len(argv) > 1 else OUT
    lib = build()
    out.parent.mkdir(parents=True, exist_ok=True)
    out.write_text(json.dumps(lib, separators=(",", ":")))
    n = sum(len(d["points"]) for d in lib["devices"])
    print(f"{len(lib['devices'])} devices, {n} points -> {out}")


if __name__ == "__main__":
    main(sys.argv)
