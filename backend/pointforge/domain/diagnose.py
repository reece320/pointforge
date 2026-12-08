"""'Value looks wrong?' diagnosis helper (PROJECT_SCOPE §7.2).

Given what WebCTRL shows for a point and what was expected, rank the likely causes and the fix.
"""
from __future__ import annotations

import math
import struct
from dataclasses import dataclass, field
from typing import Optional


@dataclass
class Hypothesis:
    cause: str
    score: float
    explanation: str
    fix: str
    device_wide: bool = False
    action: Optional[dict] = None


def swap_u32(v: int) -> int:
    v &= 0xFFFFFFFF
    return ((v & 0xFFFF) << 16) | (v >> 16)


def swap_float(f: float) -> float:
    (bits,) = struct.unpack(">I", struct.pack(">f", f))
    (out,) = struct.unpack(">f", struct.pack(">I", swap_u32(bits)))
    return out


def _close(a: float, b: float, tol: float = 0.15) -> bool:
    if b == 0:
        return abs(a) < 1e-6
    return abs(a - b) / abs(b) <= tol


def diagnose(observed: float | None, expected: float | None, dtype: str, *, error_text: str = "",
             neighbours: dict[str, float] | None = None, mult: float | None = None) -> list[Hypothesis]:
    """Return hypotheses, best first.

    observed: raw value WebCTRL shows (before logic scaling); expected: what the device display shows,
    in the same engineering units as `mult` produces (or raw if mult is None); neighbours: expected values
    of nearby points (name -> value) used to detect an off-by-one register.
    """
    hs: list[Hypothesis] = []
    et = error_text.lower()
    if et:
        if any(k in et for k in ("illegal data address", "exception 2", "invalid address", "no such")):
            hs.append(Hypothesis("Wrong register / table", 0.9,
                                 "The device rejected the register: it doesn't exist in that table.",
                                 "Check 3xxxx (input) vs 4xxxx (holding), and whether the document numbers from 0 or 1."))
        if any(k in et for k in ("timeout", "no response", "communication", "comm fail")):
            hs.append(Hypothesis("No communication", 0.9, "No reply from the device.",
                                 "Check unit ID, baud/parity, wiring polarity, termination, and (TCP) IP and unit 255.",
                                 device_wide=True))
    if observed is None or (isinstance(observed, float) and math.isnan(observed)):
        hs.append(Hypothesis("Not available", 0.6, "The device returns 'not available' (NaN).",
                             "The value may not be supported by this model or option: check the device."))
        return sorted(hs, key=lambda h: -h.score)

    if dtype in ("uint16", "int16") and observed in (65535, -1, 32767, -32768, 32768):
        hs.append(Hypothesis("Not available marker", 0.7, f"{observed:g} is a common 'not available' value.",
                             "The device has no valid value for this point: check the option/sensor is fitted."))
    if dtype in ("uint32", "int32") and observed in (0xFFFFFFFF, 0x7FFFFFFF, 0x80000000):
        hs.append(Hypothesis("Not available marker", 0.7, f"{observed:g} is a common 'not available' value.",
                             "The device has no valid value for this point."))

    if expected is not None:
        raw_expected = expected / mult if mult else expected
        # Word order
        if dtype in ("uint32", "int32") and float(observed).is_integer():
            sw = swap_u32(int(observed))
            if dtype == "int32" and sw >= 2**31:
                sw -= 2**32
            if _close(sw, raw_expected, 0.05) and not _close(observed, raw_expected, 0.05):
                hs.append(Hypothesis("32-bit word order swapped", 0.95,
                                     f"Swapping the two words of {observed:g} gives {sw:g}, which matches.",
                                     "Change the driver's 'Reverse FLOAT/32 bit Integer' setting for this port, "
                                     "or move the device to a port with the other word order.",
                                     device_wide=True, action={"type": "word_order"}))
        if dtype == "float32":
            sw = swap_float(float(observed))
            if math.isfinite(sw) and _close(sw, raw_expected, 0.05) and not _close(observed, raw_expected, 0.05):
                hs.append(Hypothesis("32-bit word order swapped", 0.95,
                                     f"Reading {observed:g} with the words swapped gives {sw:g}, which matches.",
                                     "Change the driver's 'Reverse FLOAT/32 bit Integer' setting for this port.",
                                     device_wide=True, action={"type": "word_order"}))
            elif abs(observed) > 1e15 or (observed != 0 and abs(observed) < 1e-15):
                hs.append(Hypothesis("Off by one register (float)", 0.75,
                                     "A float read one register out of step gives huge or tiny garbage values.",
                                     "Shift every register of this device by 1 and re-check.",
                                     device_wide=True, action={"type": "offset", "candidates": [-1, 1]}))
        # Scaling
        if raw_expected and observed and not _close(observed, raw_expected, 0.05):
            ratio = observed / raw_expected
            for n in range(-4, 5):
                if n and _close(ratio, 10.0 ** n, 0.05):
                    hs.append(Hypothesis("Scaling", 0.85,
                                         f"The value is {10 ** n:g} x what was expected.",
                                         f"Apply a factor of {10.0 ** -n:g} in logic (check the scaling column)."))
                    break
        # Off by one: matches a neighbour's expected value
        for name, val in (neighbours or {}).items():
            if _close(observed, val / mult if mult else val, 0.03):
                hs.append(Hypothesis("Off by one register / wrong point", 0.8,
                                     f"The value matches '{name}', not this point.",
                                     "The document's numbering base may be wrong: shift the device by one register "
                                     "and check again, or fix this point's register.",
                                     device_wide=True, action={"type": "offset", "candidates": [-1, 1]}))
                break
        if _close(observed, raw_expected, 0.05):
            hs.append(Hypothesis("Value is correct", 0.99, "The reading matches the expected value.",
                                 "Mark the point verified.", action={"type": "verify"}))
    if not hs:
        hs.append(Hypothesis("Unclear", 0.2, "No single cause explains the reading.",
                             "Check the point against the device display, try the probe points, and compare "
                             "Uint at N and N+1 to see which register holds the value."))
    return sorted(hs, key=lambda h: -h.score)
