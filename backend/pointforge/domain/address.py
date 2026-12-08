"""ALC Modbus address engine: canonical points <-> ALC address strings.

Grammar and ranges come from config/alc_datatypes.yaml (see docs/ALC_MODBUS_ADDRESSING.md).
The builder and the parser are written independently so that every generated string can be
parsed back and compared with the canonical point it came from (the round-trip guarantee).
"""
from __future__ import annotations

import ipaddress
import re
from dataclasses import dataclass, field
from functools import lru_cache
from pathlib import Path
from typing import Literal, Optional

import yaml

CONFIG_DIR = Path(__file__).resolve().parents[3] / "config"

Table = Literal["coil", "discrete_input", "input_register", "holding_register"]
DType = Literal["uint16", "int16", "uint32", "int32", "float32", "bit", "coil", "discrete"]


@lru_cache(maxsize=1)
def config() -> dict:
    return yaml.safe_load((CONFIG_DIR / "alc_datatypes.yaml").read_text())


class AddressError(ValueError):
    """An address that ALC cannot use. `rule` is the validation rule id (V14, V20, ...)."""

    def __init__(self, rule: str, message: str):
        super().__init__(f"{rule}: {message}")
        self.rule = rule
        self.message = message


@dataclass(frozen=True)
class CanonicalPoint:
    """Where a value lives on the device, independent of ALC syntax."""

    table: Table
    offset: int  # 0-based PDU address
    dtype: DType
    bit: Optional[int] = None

    @property
    def regs(self) -> int:
        return {"uint32": 2, "int32": 2, "float32": 2}.get(self.dtype, 1 if self.table.endswith("register") else 0)

    @property
    def writable(self) -> bool:
        return self.table in ("coil", "holding_register")


@dataclass(frozen=True)
class Address:
    prefix: str
    point: CanonicalPoint
    unit: str  # digits, or a placeholder such as "{unit}"
    ip: Optional[str] = None  # IPv4, IP index, or placeholder "{ip}"
    keyword: str = ""
    register: str = ""

    @property
    def text(self) -> str:
        return format_address(self)


# ---------------------------------------------------------------- keywords
_DTYPE_TO_KW = {"uint16": "Uint", "int16": "Sint", "uint32": "Uint32", "int32": "Sint32",
                "float32": "Float", "coil": "Do", "discrete": "Di"}


def keyword_for(p: CanonicalPoint) -> str:
    if p.dtype == "bit":
        return f"BIT{p.bit}"
    return _DTYPE_TO_KW[p.dtype]


def _keyword_info(kw: str) -> tuple[str, Optional[int]]:
    """Return (config key, bit) for a keyword typed in any case. BIT00..BIT15 accepted."""
    k = kw.strip().lower()
    m = re.fullmatch(r"bit0?(\d{1,2})", k)
    if m:
        b = int(m.group(1))
        if not 0 <= b <= 15:
            raise AddressError("V21", f"{kw}: bit number must be 0-15")
        return "bit", b
    if k not in config()["keywords"] or k == "bit":
        raise AddressError("V14", f"'{kw}' is not an ALC Modbus keyword (Uint, Sint, Uint32, Sint32, Float, BIT0-BIT15, Do, Di)")
    return k, None


# ---------------------------------------------------------------- registers
def register_text(p: CanonicalPoint) -> str:
    """The register number ALC expects for a canonical point (Modicon, 1-based)."""
    t = config()["tables"][p.table]
    n = p.offset + 1
    if p.table in ("coil", "discrete_input"):
        reg = t["first"] + p.offset
        if not t["first"] <= reg <= t["last"]:
            raise AddressError("V20", f"{p.table} offset {p.offset} is outside ALC range {t['first']}-{t['last']}")
        return str(reg)
    if not 1 <= n <= t["six_digit_max"]:
        raise AddressError("V20", f"register offset {p.offset} is outside 0-{t['six_digit_max'] - 1}")
    if n <= t["five_digit_max"]:
        return f"{t['prefix']}{n:04d}"
    return f"{t['prefix']}{n:05d}"


def parse_register(reg: str, kw_key: str) -> tuple[Table, int]:
    """Interpret the register field of an address for the given keyword."""
    if not reg.isdigit():
        raise AddressError("V23", f"register '{reg}' must be decimal digits")
    tables = config()["tables"]
    v = int(reg)
    if kw_key == "do":
        t = tables["coil"]
        if not t["first"] <= v <= t["last"] or len(reg) > 5:
            raise AddressError("V20", f"Do register {reg}: coils are 1-9999")
        return "coil", v - 1
    if kw_key == "di":
        t = tables["discrete_input"]
        if not t["first"] <= v <= t["last"] or len(reg) != 5:
            raise AddressError("V20", f"Di register {reg}: discrete inputs are 10001-19999")
        return "discrete_input", v - t["first"]
    if len(reg) not in (5, 6) or reg[0] not in "34":
        raise AddressError("V20" if reg[0] not in "34" else "V23",
                           f"register {reg}: use 3xxxx/4xxxx (or 6-digit 3xxxxx/4xxxxx) for {kw_key}")
    table: Table = "input_register" if reg[0] == "3" else "holding_register"
    n = int(reg[1:])
    limit = tables[table]["five_digit_max"] if len(reg) == 5 else tables[table]["six_digit_max"]
    if not 1 <= n <= limit:
        raise AddressError("V20", f"register {reg} is outside the ALC range")
    return table, n - 1


# ---------------------------------------------------------------- build
def build(point: CanonicalPoint, unit: int | str, prefix: str = "modbus", ip: Optional[str] = None) -> str:
    """Build the ALC address string. `unit`/`ip` may be placeholders ('{unit}', '{ip}')."""
    cfg = config()
    if prefix not in cfg["prefixes"]:
        raise AddressError("V23", f"unknown prefix '{prefix}'")
    tables = cfg["keywords"][keyword_for(point).lower() if point.dtype != "bit" else "bit"]["tables"]
    if point.table not in tables:
        raise AddressError("V14", f"{keyword_for(point)} cannot address a {point.table}")
    if point.dtype == "bit" and (point.bit is None or not 0 <= point.bit <= 15):
        raise AddressError("V21", "bit number must be 0-15")
    transport = cfg["prefixes"][prefix]["transport"]
    u = str(unit)
    if u.isdigit():
        lo, hi = cfg["unit_id"][transport]
        if not lo <= int(u) <= hi:
            raise AddressError("V18", f"unit ID {u} outside {lo}-{hi} for {transport.upper()}")
    parts = [keyword_for(point), register_text(point), u]
    if transport == "tcp":
        if ip is None:
            raise AddressError("V19", "Modbus TCP needs an IP address or IP index")
        _check_ip(ip)
        parts.append(ip)
    elif ip:
        raise AddressError("V23", "serial addresses have no IP field")
    return f"{prefix}://" + "/".join(parts)


def _check_ip(ip: str) -> None:
    if re.fullmatch(r"\{ip\}", ip):
        return
    if re.fullmatch(r"\d{1,3}", ip):
        return  # IP Index Table number
    try:
        ipaddress.IPv4Address(ip)
    except ValueError:
        raise AddressError("V19", f"'{ip}' is not an IPv4 address or IP index") from None


# ---------------------------------------------------------------- parse
_RX = re.compile(r"^(?P<prefix>[A-Za-z0-9]+)://(?P<kw>[A-Za-z0-9]+)/(?P<reg>[^/]+)/(?P<unit>[^/]+)(?:/(?P<ip>[^/]+))?$")
_PLACEHOLDER = re.compile(r"^(\{unit\}|\{ip\}|x+|#+|<[^>]*>)$", re.I)


def parse(text: str, strict: bool = False) -> Address:
    """Parse an ALC Modbus address. Accepts any keyword case and BIT00 forms.

    Placeholders (XX, ##, <IP>, {unit}, {ip}) are normalised to {unit}/{ip} unless `strict`.
    """
    s = text.strip()
    m = _RX.match(s)
    if not m:
        raise AddressError("V23", f"'{text}' does not match prefix://Type/Register/UnitID[/IP]")
    prefix = m["prefix"].lower()
    cfg = config()
    if prefix not in cfg["prefixes"]:
        raise AddressError("V23", f"unknown prefix '{m['prefix']}' (modbus, modbus1, modbus2, mtcpip)")
    kw_key, bit = _keyword_info(m["kw"])
    table, offset = parse_register(m["reg"], kw_key)
    if table not in cfg["keywords"][kw_key]["tables"]:
        raise AddressError("V14", f"{m['kw']} cannot address a {table}")
    dtype = cfg["keywords"][kw_key]["dtype"]
    point = CanonicalPoint(table=table, offset=offset, dtype=dtype, bit=bit)
    if point.regs == 2 and point.offset + 1 > cfg["tables"][table]["six_digit_max"] - 1:
        raise AddressError("V20", "32-bit value would run past the last register")

    transport = cfg["prefixes"][prefix]["transport"]
    unit = m["unit"]
    if _PLACEHOLDER.match(unit):
        if strict:
            raise AddressError("V29", f"placeholder unit ID '{unit}' left in address")
        unit = "{unit}"
    elif not unit.isdigit():
        raise AddressError("V18", f"unit ID '{unit}' must be a number")
    else:
        lo, hi = cfg["unit_id"][transport]
        if not lo <= int(unit) <= hi:
            raise AddressError("V18", f"unit ID {unit} outside {lo}-{hi} for {transport.upper()}")
        unit = str(int(unit))

    ip = m["ip"]
    if transport == "tcp":
        if ip is None:
            raise AddressError("V19", "mtcpip:// needs a 4th field: IPv4 address or IP index")
        if _PLACEHOLDER.match(ip) or re.fullmatch(r"[\dxX]{1,3}(\.[\dxX]{1,3}){3}", ip) and "x" in ip.lower():
            if strict:
                raise AddressError("V29", f"placeholder IP '{ip}' left in address")
            ip = "{ip}"
        else:
            _check_ip(ip)
    elif ip is not None:
        raise AddressError("V23", "serial addresses have no IP field")
    return Address(prefix=prefix, point=point, unit=unit, ip=ip, keyword=keyword_for(point), register=m["reg"])


def format_address(a: Address) -> str:
    return build(a.point, a.unit, a.prefix, a.ip)


def canonicalise(text: str) -> str:
    """Return the canonical spelling of an address (keyword case, BITn, 5/6-digit rule)."""
    return parse(text).text


def round_trip(point: CanonicalPoint, unit: int | str, prefix: str = "modbus", ip: Optional[str] = None) -> str:
    """Build, then parse back and require the same canonical point. Raises on mismatch."""
    s = build(point, unit, prefix, ip)
    back = parse(s)
    if back.point != point or back.prefix != prefix or back.unit != str(unit) or (back.ip or None) != (ip or None):
        raise AddressError("V23", f"round-trip mismatch: {point} -> {s} -> {back.point}")
    return s


def is_bacnet_passthrough(text: str) -> bool:
    return text.strip().lower().startswith(("bacnet://", "exp:"))


@dataclass
class WordSwap:
    """Helpers for 32-bit word order (used by the diagnosis helper)."""

    @staticmethod
    def swap_u32(v: int) -> int:
        v &= 0xFFFFFFFF
        return ((v & 0xFFFF) << 16) | (v >> 16)


__all__ = ["Address", "AddressError", "CanonicalPoint", "build", "parse", "canonicalise", "round_trip",
           "register_text", "keyword_for", "is_bacnet_passthrough", "config"]
