"""Vendor addressing conventions: turn the number a manufacturer documents into a canonical point.

Every function returns a 0-based PDU offset in a given table, so the ALC string is always produced by
address.build(). Examples are in PROJECT_SCOPE.md §6.4 and are unit-tested.
"""
from __future__ import annotations

import re
from dataclasses import dataclass, field
from typing import Literal, Optional

from .address import CanonicalPoint, Table

NumberStyle = Literal[
    "modicon",        # 30001 / 40001 / 300001 / 400001 style, ALC = number as written
    "modicon_wire",   # Modicon-looking number where the doc says the wire address = number - prefix (Finder)
    "register1",      # plain register number, 1-based (Schneider PowerLogic 3060 -> 43060)
    "offset0",        # plain 0-based address / offset (Carlo Gavazzi, Siemens PAC, Systemair)
    "hex0",           # hexadecimal 0-based address (ebm-papst D001, MOXA 0x0010)
    "abb_param16",    # ABB parameter gg.ii -> 40000 + 100*g + i
    "abb_param32",    # ABB ACx580 32-bit parameter gg.ii -> 420000 + 200*g + 2*i
    "danfoss_param",  # Danfoss parameter gg-ii -> parameter * 10 (holding), 1-based
]

STYLES: dict[str, str] = {
    "modicon": "Modicon register (30001/40001 or 6-digit) - used as written",
    "modicon_wire": "Modicon-looking number, but the document's example frame shows wire address = number (add 1)",
    "register1": "Register number, 1-based (register 1 = wire address 0)",
    "offset0": "Address/offset, 0-based (wire address)",
    "hex0": "Hexadecimal 0-based address",
    "abb_param16": "ABB parameter gg.ii (16-bit: 40000 + 100*group + index)",
    "abb_param32": "ABB parameter gg.ii (32-bit ACx580: 420000 + 200*group + 2*index)",
    "danfoss_param": "Danfoss parameter gg-ii (register = parameter number x 10)",
}


class ConventionError(ValueError):
    pass


def _int(raw: str) -> int:
    s = raw.strip().replace(" ", "")
    if re.fullmatch(r"\d+", s):
        return int(s)
    raise ConventionError(f"'{raw}' is not a decimal number")


def _hex(raw: str) -> int:
    s = raw.strip().lower().replace(" ", "")
    s = s[2:] if s.startswith("0x") else s
    s = s[:-1] if s.endswith("h") else s
    if not re.fullmatch(r"[0-9a-f]+", s):
        raise ConventionError(f"'{raw}' is not a hexadecimal address")
    return int(s, 16)


def _param(raw: str) -> tuple[int, int]:
    m = re.fullmatch(r"\s*[Pp]?\s*(\d{1,3})\s*[.\-]\s*(\d{1,3})\s*", raw)
    if not m:
        raise ConventionError(f"'{raw}' is not a parameter number (gg.ii or gg-ii)")
    return int(m.group(1)), int(m.group(2))


def to_offset(raw: str, style: NumberStyle, table: Optional[Table] = None) -> tuple[Table, int]:
    """Return (table, 0-based offset) for a documented address in the given style.

    `table` is required for styles that do not carry the table in the number.
    """
    if style == "modicon":
        n = _int(raw)
        s = str(n)
        if len(s) in (5, 6) and s[0] in "34":
            t: Table = "input_register" if s[0] == "3" else "holding_register"
            return t, int(s[1:]) - 1
        if len(s) == 5 and s[0] == "1":
            return "discrete_input", n - 10001
        if 1 <= n <= 9999 and table == "coil":
            return "coil", n - 1
        if len(s) == 5 and s[0] == "0":
            return "coil", n - 1
        raise ConventionError(f"{raw} is not a Modicon-style number")
    if style == "modicon_wire":
        n = _int(raw)
        s = str(n)
        if len(s) == 5 and s[0] in "1234":
            t = {"1": "discrete_input", "2": "discrete_input", "3": "input_register", "4": "holding_register"}[s[0]]
            return t, int(s[1:])
        raise ConventionError(f"{raw} is not a Modicon-style number")
    if style == "abb_param16":
        g, i = _param(raw)
        return "holding_register", 100 * g + i - 1
    if style == "abb_param32":
        g, i = _param(raw)
        return "holding_register", 20000 + 200 * g + 2 * i - 1
    if style == "danfoss_param":
        g, i = _param(raw)
        return "holding_register", (g * 100 + i) * 10 - 1
    if table is None:
        raise ConventionError(f"style {style} needs a table (coil, discrete_input, input_register, holding_register)")
    if style == "register1":
        n = _int(raw)
        if n < 1:
            raise ConventionError("1-based register numbers start at 1")
        return table, n - 1
    if style == "offset0":
        return table, _int(raw)
    if style == "hex0":
        return table, _hex(raw)
    raise ConventionError(f"unknown style {style}")


def point(raw: str, style: NumberStyle, dtype: str, table: Optional[Table] = None, bit: Optional[int] = None) -> CanonicalPoint:
    t, off = to_offset(raw, style, table)
    if dtype in ("coil", "discrete"):
        t = "coil" if dtype == "coil" else "discrete_input"
    return CanonicalPoint(table=t, offset=off, dtype=dtype, bit=bit)  # type: ignore[arg-type]


# ABB Drives profile helpers (status bit n -> Di 10001+n, control bit n -> Do n+1)
def abb_status_bit(n: int) -> CanonicalPoint:
    return CanonicalPoint("discrete_input", n, "discrete")


def abb_control_bit(n: int) -> CanonicalPoint:
    return CanonicalPoint("coil", n, "coil")


@dataclass
class Decision:
    style: NumberStyle
    confidence: Literal["high", "medium", "low"]
    reasons: list[str] = field(default_factory=list)
    question: Optional[str] = None


_VENDOR_DEFAULTS: dict[str, tuple[NumberStyle, str]] = {
    "schneider": ("register1", "Schneider PowerLogic register numbers are 1-based"),
    "carlo gavazzi": ("offset0", "Carlo Gavazzi documents 0-based addresses"),
    "janitza": ("offset0", "Janitza documents 0-based addresses"),
    "siemens": ("offset0", "Siemens PAC documents 0-based offsets"),
    "ebm": ("hex0", "ebm-papst documents hex 0-based addresses (D001)"),
    "moxa": ("hex0", "MOXA documents 0-based hex addresses"),
    "danfoss": ("danfoss_param", "Danfoss register = parameter x 10"),
    "abb": ("abb_param16", "ABB drives map parameters gg.ii to 40000 + 100*g + i"),
}


def detect(samples: list[str], *, header: str = "", statements: str = "", vendor: str = "") -> Decision:
    """Decide the numbering style of a document's address column, with evidence.

    samples: address cells as written; header: the column heading; statements: document text about
    addressing (e.g. "addresses are 0-based", example frames); vendor: manufacturer name.
    """
    h = header.lower()
    st = statements.lower()
    vals = [s.strip() for s in samples if s and s.strip()]
    reasons: list[str] = []

    # 1. Worked example frames: "30107 -> start address 0x006B" (Finder) means wire = number - prefix
    m = re.search(r"\b([34]\d{4})\b[^.\n]{0,60}?(?:start(?:ing)? address|address field|pdu address)[^.\n]{0,20}?(0x[0-9a-f]+|\d+)", st)
    if m:
        n, wire = int(m.group(1)), m.group(2)
        w = int(wire, 16) if wire.startswith("0x") else int(wire)
        if w == n % 10000:
            return Decision("modicon_wire", "high", [f"example frame: {n} is sent as address {wire} (wire = number)"])
        if w == n % 10000 - 1:
            return Decision("modicon", "high", [f"example frame: {n} is sent as address {wire} (standard Modicon)"])

    # 2. Explicit statements
    if re.search(r"(0-based|zero-based|start(?:s)? (?:at|from|with) 0\b|first (?:register|address) is 0)", st):
        reasons.append("document states addresses are 0-based")
        style: NumberStyle = "hex0" if vals and all(re.fullmatch(r"(0x)?[0-9a-fA-F]+h?", v) and re.search(r"[a-fA-Fx]", v) for v in vals) else "offset0"
        return Decision(style, "high", reasons)
    if re.search(r"(1-based|one-based|start(?:s)? (?:at|from|with) 1\b|register 1 = address 0)", st):
        return Decision("register1", "high", ["document states register numbers are 1-based"])

    # 3. Value patterns
    if vals and all(re.fullmatch(r"[Pp]?\d{1,3}\.\d{1,3}", v) for v in vals):
        return Decision("abb_param16", "medium", ["values look like ABB parameters gg.ii"],
                        "Are these 16-bit (ACH550 / 58.33=1) or 32-bit (ACx580, 58.33=0) parameter registers?")
    if vals and all(re.fullmatch(r"\d{1,2}-\d{1,2}", v) for v in vals):
        return Decision("danfoss_param", "high", ["values look like Danfoss parameters gg-ii"])
    if vals and all(re.fullmatch(r"(0x)?[0-9a-fA-F]+h?", v) for v in vals) and any(re.search(r"[a-fA-Fx]", v) for v in vals):
        return Decision("hex0", "medium", ["values contain hex digits"], "Hex addresses are normally 0-based. Confirm?")
    if vals and all(re.fullmatch(r"[34]\d{4,5}", v) for v in vals):
        return Decision("modicon", "high", ["values are Modicon 3xxxx/4xxxx numbers"])

    # 4. Column headers
    if re.search(r"offset|pdu|protocol address|address \(hex\)|addr\.? ?\(0", h):
        return Decision("offset0", "medium", [f"column header '{header}' suggests a 0-based address"])
    if re.search(r"register", h) and vals and min(_safe_int(v) for v in vals) >= 1:
        reasons.append(f"column header '{header}'")

    # 5. Vendor convention from the library
    v = vendor.lower()
    for key, (style, why) in _VENDOR_DEFAULTS.items():
        if key in v:
            return Decision(style, "medium", reasons + [why + " (library convention)"],
                            f"The document doesn't say how it numbers registers. Use the {vendor} convention ({STYLES[style]})?")

    # 6. First register 0 => 0-based
    nums = [_safe_int(x) for x in vals]
    if nums and min(nums) == 0:
        return Decision("offset0", "medium", reasons + ["lowest address is 0, so the numbering is 0-based"])
    return Decision("register1", "low", reasons + ["no evidence; assumed 1-based register numbers"],
                    "Is the documented number the wire address (0-based) or a register number (1-based)?")


def _safe_int(v: str) -> int:
    try:
        return int(v)
    except ValueError:
        return 10**9


__all__ = ["NumberStyle", "STYLES", "to_offset", "point", "detect", "Decision", "abb_status_bit", "abb_control_bit",
           "ConventionError"]
