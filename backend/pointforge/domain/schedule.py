"""Job -> EIKON points schedule: names, microblocks, ALC addresses, spares and validation issues.

The frontend has a TypeScript port of this module (frontend/src/engine/schedule.ts); both are tested
against the same fixtures.
"""
from __future__ import annotations

import re
from functools import lru_cache
from typing import Literal, Optional

import yaml
from pydantic import BaseModel, Field

from . import naming
from .address import CONFIG_DIR, AddressError, CanonicalPoint, config, round_trip

Severity = Literal["error", "warning", "info"]
WRITE_WORDS = re.compile(r"(setpoint|set point|\bsp\b|command|\bcmd\b|control|enable|start|stop|reset|demand|"
                         r"reference|\bref\b|override|speed ref|write|set value|on/off|run request)", re.I)


class Issue(BaseModel):
    sev: Severity
    rule: str
    msg: str
    point: Optional[str] = None


class Port(BaseModel):
    id: str
    name: str = "Port"
    kind: Literal["rtu", "tcp"] = "rtu"
    prefix: Literal["modbus", "modbus1", "modbus2", "mtcpip"] = "modbus"
    word_order_setting: Literal["high_first", "low_first", "unset"] = "unset"


class Controller(BaseModel):
    id: str
    name: str = "Controller"
    model: str = "OptiFlex"
    ports: list[Port] = Field(default_factory=list)


class PointChoice(BaseModel):
    point_id: str
    direction: Optional[Literal["in", "out"]] = None
    display: Optional[str] = None
    ref: Optional[str] = None


class Instance(BaseModel):
    id: str
    device_id: str
    controller_id: str
    port_id: str
    tag: str
    n: int
    type: str
    unit: Optional[int] = None
    ip: Optional[str] = None
    points: list[PointChoice] = Field(default_factory=list)
    offset_shift: int = 0  # applied by the diagnosis helper ("apply to device")
    verified: dict[str, str] = Field(default_factory=dict)  # point_id -> observed value / note


class Job(BaseModel):
    id: str
    site: str
    location: list[str] = Field(default_factory=list)
    controllers: list[Controller] = Field(default_factory=list)
    instances: list[Instance] = Field(default_factory=list)


class GeneratedPoint(BaseModel):
    point_id: Optional[str]
    microblock: str
    display: str
    ref: str
    address: str
    units: str = ""
    logic: str = ""
    status: str = ""
    issues: list[Issue] = Field(default_factory=list)


class Program(BaseModel):
    instance_id: str
    ref: str
    display: str
    location: str
    device: str
    points: list[GeneratedPoint]
    issues: list[Issue]
    probes: list[dict] = Field(default_factory=list)


@lru_cache(maxsize=1)
def spares() -> list[dict]:
    return yaml.safe_load((CONFIG_DIR / "spares.yaml").read_text())


def default_direction(p: dict) -> str:
    writable = p["table"] in ("coil", "holding_register")
    if not writable or p["access"] == "R":
        return "in"
    if p["access"] == "W":
        return "out"
    return "out" if WRITE_WORDS.search(p["name"]) else "in"


def microblock(p: dict, direction: str) -> str:
    analog = p["dtype"] in ("uint16", "int16", "uint32", "int32", "float32")
    return ("AN" if analog else "BN") + ("O" if direction == "out" else "I")


def logic_note(p: dict) -> str:
    parts = []
    m = (p.get("mult") or "").strip()
    if m and m not in ("1", "1.0"):
        try:
            f = float(m)
            parts.append(f"Divide by {1 / f:g}" if f < 1 and abs(1 / f - round(1 / f)) < 1e-9 else f"Multiply by {m}")
        except ValueError:
            parts.append(f"Scale: {m}")
    if p.get("units"):
        parts.append(f"-> {p['units']}")
    if p.get("logic"):
        parts.append(p["logic"])
    if any(i["rule"] == "V27" for i in p.get("issues", [])):
        parts.append("Counter rollover: handle wrap in logic")
    return " ".join(parts)


PROBE_RULES = [
    (re.compile(r"\bfreq", re.I), "Mains frequency", (49.5, 50.5), "Hz"),
    (re.compile(r"(voltage|volts|\bv\b).*(l-?n|a-?n|ph(ase)?|l1(?!-)|\ba\b)|v ?l1-?n|v ?an\b", re.I), "Phase voltage", (215, 255), "V"),
    (re.compile(r"(voltage|volts).*(l-?l|a-?b|l1-?l2)|v ?l1-?l2|v ?ab\b", re.I), "Line voltage", (380, 430), "V"),
]


DRIVE_RX = re.compile(r"vsd|vfd|drive|inverter|soft ?start", re.I)
SUPPLY_RX = re.compile(r"mains|supply|input|line side|grid|network|incoming", re.I)
KEYPAD_RX = re.compile(r"freq|speed|rpm", re.I)


def is_drive(device: dict) -> bool:
    return bool(DRIVE_RX.search(f"{device.get('category', '')} {device.get('name', '')}"))


def choose_probes(device: dict, selected: list[dict]) -> list[dict]:
    """Pick 1-3 points with predictable values that confirm offset and word order (§7.1).

    On a drive, frequency and voltage follow the motor, so they are only predictable
    when the point is on the supply side; otherwise compare with the drive keypad.
    """
    pool = [p for p in selected if p["dtype"] in ("uint16", "int16", "uint32", "int32", "float32")] or selected
    drive = is_drive(device)
    has32 = any(p["dtype"] in ("uint32", "int32", "float32") for p in pool)
    out: list[dict] = []
    for rx, label, rng, units in PROBE_RULES:
        cands = [p for p in pool if rx.search(p["name"]) and (not drive or SUPPLY_RX.search(p["name"]))]
        if has32:
            cands.sort(key=lambda p: p["dtype"] not in ("uint32", "int32", "float32"))
        if cands:
            p = cands[0]
            out.append({"point_id": p["id"], "kind": label, "expected": rng, "units": units})
        if len(out) >= 2:
            break
    if not out and pool:
        readable = [q for q in pool if q["access"] != "W"] or pool
        if drive:
            p = next((q for q in readable if KEYPAD_RX.search(q["name"])), readable[0])
            out.append({"point_id": p["id"], "kind": "Compare with the drive keypad", "expected": None,
                        "units": p.get("units", "")})
        else:
            p = readable[0]
            out.append({"point_id": p["id"], "kind": "Compare with the device display", "expected": None,
                        "units": p.get("units", "")})
    return out


def generate(job: Job, library: dict[str, dict]) -> tuple[list[Program], list[Issue]]:
    """Generate every program of the job, with per-point and job-level issues."""
    programs: list[Program] = []
    job_issues: list[Issue] = []
    ports = {p.id: (c, p) for c in job.controllers for p in c.ports}
    per_controller_points: dict[str, int] = {}
    per_controller_ips: dict[str, set] = {}
    port_orders: dict[str, dict[str, list[str]]] = {}

    for inst in job.instances:
        dev = library.get(inst.device_id)
        if dev is None:
            job_issues.append(Issue(sev="error", rule="LIB", msg=f"{inst.tag} {inst.n}: device {inst.device_id} not in library"))
            continue
        ctrl, port = ports[inst.port_id]
        pts = {p["id"]: p for p in dev["points"]}
        prog_ref = naming.program_ref(inst.tag, inst.n, inst.type)
        prog_disp = naming.program_display(inst.tag, inst.n, inst.type)
        location = " / ".join([job.site, *job.location, prog_disp])
        gen: list[GeneratedPoint] = []
        issues: list[Issue] = []
        selected = [pts[c.point_id] for c in inst.points if c.point_id in pts]

        unit: str = str(inst.unit) if inst.unit is not None else "{unit}"
        if port.kind == "tcp" and inst.ip:
            per_controller_ips.setdefault(ctrl.id, set()).add(inst.ip)

        for c in inst.points:
            p = pts.get(c.point_id)
            if p is None:
                issues.append(Issue(sev="error", rule="LIB", msg=f"point {c.point_id} no longer in profile"))
                continue
            direction = c.direction or default_direction(p)
            off = p["offset"] + (inst.offset_shift if p["table"].endswith("register") else 0)
            cp = CanonicalPoint(table=p["table"], offset=off, dtype=p["dtype"], bit=p["bit"])
            pi: list[Issue] = []
            u = str(p["fixed_unit"]) if p.get("fixed_unit") is not None and inst.unit is None else unit
            try:
                addr = round_trip(cp, u, port.prefix, (inst.ip or "{ip}") if port.kind == "tcp" else None)
            except AddressError as e:
                addr = ""
                pi.append(Issue(sev="error", rule=e.rule, msg=e.message))
            if "{unit}" in addr or "{ip}" in addr:
                pi.append(Issue(sev="error", rule="V29", msg="Enter the unit ID" + (" and IP" if "{ip}" in addr else "")))
            if direction == "out" and not cp.writable:
                pi.append(Issue(sev="error", rule="V16", msg=f"{p['table'].replace('_', ' ')} is read-only: use an input microblock"))
            if direction == "out" and p["access"] == "R":
                pi.append(Issue(sev="error", rule="V05", msg="Point is read-only in the device documentation"))
            if p["dtype"] == "bit" and direction == "out":
                pi.append(Issue(sev="warning", rule="BITW", msg="Writing one bit rewrites the whole register"))
            for li in p.get("issues", []):
                sev = "error" if p.get("blocked") and li["sev"] == "error" else li["sev"]
                pi.append(Issue(sev=sev, rule=li["rule"], msg=li["msg"]))
            if p["confidence"] in ("confirm_offset", "inferred") and p["status"] != "field_verified" and c.point_id not in inst.verified:
                pi.append(Issue(sev="warning", rule="V32", msg="Offset not yet confirmed on site: check the probe point"))
            disp = c.display or naming.display_name(p["name"], direction)
            gen.append(GeneratedPoint(point_id=p["id"], microblock=microblock(p, direction), display=disp,
                                      ref=c.ref or naming.ref_name(p["name"], direction), address=addr,
                                      units=p.get("units", ""), logic=logic_note(p), status=p["status"], issues=pi))

        # spares
        for s in spares():
            for i in range(1, s["count"] + 1):
                gen.append(GeneratedPoint(point_id=None, microblock=s["microblock"], display=s["display"].format(i=i),
                                          ref=s["ref"].format(i=i), address="bacnet://", status="spare"))

        # unique refs + ref rules
        for g, r in zip(gen, naming.unique([g.ref for g in gen])):
            if r != g.ref:
                g.issues.append(Issue(sev="info", rule="V04", msg=f"Ref name made unique: {r}"))
                g.ref = r
            for prob in naming.ref_problems(g.ref):
                g.issues.append(Issue(sev="error", rule="V25", msg=f"Ref name {prob}"))

        # V01 duplicates and V17 overlaps
        seen: dict[str, str] = {}
        spans: list[tuple[str, int, int, str, str]] = []
        for g, c in zip(gen, inst.points):
            p = pts.get(c.point_id)
            if not p or not g.address:
                continue
            key = f"{p['table']}|{p['offset']}|{p['dtype']}|{p['bit']}"
            if key in seen:
                g.issues.append(Issue(sev="error", rule="V01", msg=f"Same register and type as {seen[key]}"))
            else:
                seen[key] = g.display
            if p["table"].endswith("register"):
                n = 2 if p["dtype"] in ("uint32", "int32", "float32") else 1
                spans.append((p["table"], p["offset"], p["offset"] + n, p["dtype"], g.display))
        for t, a0, a1, dt, name in spans:
            if a1 - a0 == 2:
                for t2, b0, b1, dt2, name2 in spans:
                    if t2 == t and b0 == a0 + 1 and name2 != name:
                        next(g for g in gen if g.display == name).issues.append(
                            Issue(sev="error", rule="V17", msg=f"32-bit value overlaps {name2} (register {b0 + 1})"))

        # word order
        has32 = any(p["dtype"] in ("uint32", "int32", "float32") for p in selected)
        wo = dev["word_order"]
        if has32:
            if wo["value"] == "unknown":
                issues.append(Issue(sev="warning", rule="V07", msg="32-bit word order unknown: check a 32-bit probe point"))
            else:
                port_orders.setdefault(port.id, {}).setdefault(wo["value"], []).append(prog_disp)
                if port.word_order_setting != "unset" and port.word_order_setting != wo["value"]:
                    issues.append(Issue(sev="error", rule="V28",
                                        msg=f"Device is {wo['value'].replace('_', ' ')} but {port.name} is set {port.word_order_setting.replace('_', ' ')}"))
        if any(p["dtype"] in ("uint16", "uint32") and re.search(r"(kwh|energy|hours|count)", p["name"], re.I)
               and p["dtype"] == "uint16" for p in selected):
            issues.append(Issue(sev="info", rule="V27", msg="16-bit counter(s) roll over at 65535: handle in logic"))

        per_controller_points[ctrl.id] = per_controller_points.get(ctrl.id, 0) + len(selected)
        programs.append(Program(instance_id=inst.id, ref=prog_ref, display=prog_disp, location=location,
                                device=dev["name"], points=gen, issues=issues,
                                probes=choose_probes(dev, selected)))

    for port_id, orders in port_orders.items():
        if len(orders) > 1:
            ctrl, port = ports[port_id]
            desc = "; ".join(f"{k.replace('_', ' ')}: {', '.join(v)}" for k, v in orders.items())
            job_issues.append(Issue(sev="error", rule="V28",
                                    msg=f"{ctrl.name} {port.name} mixes 32-bit word orders ({desc}). The setting "
                                        f"'{config()['word_order']['setting_name']}' applies to the whole driver: "
                                        "move one group to another port or gateway."))
    lim = config()["limits"]
    for cid, n in per_controller_points.items():
        if n > lim["points_per_controller"]:
            job_issues.append(Issue(sev="error", rule="V24", msg=f"{n} Modbus points on one controller (limit {lim['points_per_controller']})"))
    for cid, ips in per_controller_ips.items():
        if len(ips) > lim["tcp_connections"]:
            job_issues.append(Issue(sev="error", rule="V19", msg=f"{len(ips)} TCP devices on one controller (limit {lim['tcp_connections']})"))
    return programs, job_issues
