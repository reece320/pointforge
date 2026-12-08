"""FastAPI service: library, address engine, schedule generation, diagnosis.

Run: uvicorn pointforge.api:app --reload  (from backend/)
The deployed web app runs the TypeScript port of the same engine in the browser; this API serves
the same logic for integrations and as the authoritative reference implementation.
"""
from __future__ import annotations

import json
from functools import lru_cache
from typing import Optional

from fastapi import FastAPI, HTTPException
from pydantic import BaseModel

from .domain import address, conventions, diagnose as dg, schedule
from .library.seed import ROOT, build_library

app = FastAPI(title="PointForge API", version="0.3.0")


@lru_cache(maxsize=1)
def library() -> dict[str, dict]:
    path = ROOT / "frontend" / "public" / "data" / "library.json"
    lib = json.loads(path.read_text()) if path.exists() else build_library()
    return {d["id"]: d for d in lib["devices"]}


@app.get("/api/library")
def list_devices(q: str = "", limit: int = 50):
    ql = q.lower().split()
    out = []
    for d in library().values():
        hay = f"{d['manufacturer']} {d['name']} {d['category']} {d['register_id']}".lower()
        if all(w in hay for w in ql):
            out.append({k: d[k] for k in ("id", "name", "manufacturer", "category", "status", "register_id")}
                       | {"points": len(d["points"])})
    return out[:limit]


@app.get("/api/library/{device_id}")
def get_device(device_id: str):
    d = library().get(device_id)
    if not d:
        raise HTTPException(404, "device not found")
    return d


class BuildReq(BaseModel):
    table: str
    offset: int
    dtype: str
    bit: Optional[int] = None
    unit: str = "{unit}"
    prefix: str = "modbus"
    ip: Optional[str] = None


@app.post("/api/address/build")
def build(req: BuildReq):
    try:
        p = address.CanonicalPoint(req.table, req.offset, req.dtype, req.bit)  # type: ignore[arg-type]
        return {"address": address.round_trip(p, req.unit, req.prefix, req.ip)}
    except address.AddressError as e:
        raise HTTPException(422, {"rule": e.rule, "message": e.message})


@app.get("/api/address/parse")
def parse(text: str):
    try:
        a = address.parse(text)
        return {"canonical": a.text, "prefix": a.prefix, "table": a.point.table, "offset": a.point.offset,
                "dtype": a.point.dtype, "bit": a.point.bit, "unit": a.unit, "ip": a.ip}
    except address.AddressError as e:
        raise HTTPException(422, {"rule": e.rule, "message": e.message})


class ConvertReq(BaseModel):
    raw: str
    style: str
    dtype: str = "uint16"
    table: Optional[str] = None
    bit: Optional[int] = None
    unit: str = "{unit}"
    prefix: str = "modbus"


@app.post("/api/address/convert")
def convert(req: ConvertReq):
    try:
        p = conventions.point(req.raw, req.style, req.dtype, req.table, req.bit)  # type: ignore[arg-type]
        return {"address": address.round_trip(p, req.unit, req.prefix), "offset": p.offset, "table": p.table}
    except (address.AddressError, conventions.ConventionError) as e:
        raise HTTPException(422, str(e))


@app.post("/api/schedule")
def make_schedule(job: schedule.Job):
    programs, issues = schedule.generate(job, library())
    return {"programs": [p.model_dump() for p in programs], "issues": [i.model_dump() for i in issues]}


class DiagReq(BaseModel):
    observed: Optional[float]
    expected: Optional[float] = None
    dtype: str = "uint16"
    error_text: str = ""
    neighbours: dict[str, float] = {}
    mult: Optional[float] = None


@app.post("/api/diagnose")
def diagnose(req: DiagReq):
    return [h.__dict__ for h in dg.diagnose(req.observed, req.expected, req.dtype, error_text=req.error_text,
                                            neighbours=req.neighbours, mult=req.mult)]
