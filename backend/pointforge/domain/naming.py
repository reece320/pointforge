"""Naming profile: program and point ref/display names (PROJECT_SCOPE §3.4 v0.2 defaults, config/naming.yaml)."""
from __future__ import annotations

import re
from functools import lru_cache

import yaml

from .address import CONFIG_DIR

REF_RX = re.compile(r"^[a-z_-][a-z0-9_-]{0,39}$")


@lru_cache(maxsize=1)
def profile() -> dict:
    return yaml.safe_load((CONFIG_DIR / "naming.yaml").read_text())


def snake(text: str, abbreviate: bool = True) -> str:
    s = text.lower().replace("%", " pct ").replace("&", " and ").replace("+", " plus ")
    words = re.findall(r"[a-z0-9]+", s)
    if abbreviate:
        ab = profile()["abbreviations"]
        words = [ab.get(w, w) for w in words]
    out = "_".join(words)
    if out and out[0].isdigit():
        out = "n" + out
    return out


def ref_name(base: str, direction: str) -> str:
    """Point ref name: lowercase snake, _in/_out suffix, <= 40 chars, no leading digit."""
    p = profile()
    suffix = p["point_ref_suffix"][direction]
    core = snake(base)
    for s in ("_in", "_out"):
        if core.endswith(s):
            core = core[: -len(s)]
    room = p["ref_max"] - len(suffix)
    return core[:room].rstrip("_") + suffix


def display_name(base: str, direction: str) -> str:
    p = profile()
    suffix = p["point_display_suffix"][direction]
    clean = base.replace('"', "'").strip()
    clean = re.sub(r"\s*\((ANO|ANI|BNO|BNI)\)\s*$", "", clean)
    if re.search(r"\b(In|Out)$", clean):
        return clean
    return clean + suffix


def program_ref(tag: str, n: int, typ: str) -> str:
    r = profile()["program_ref"].format(tag=snake(tag, False), n=n, type=snake(typ, False))
    return r[:40]


def program_display(tag: str, n: int, typ: str) -> str:
    return profile()["program_display"].format(TAG=tag.upper(), n=n, TYPE=typ.upper()).replace('"', "'")


def ref_problems(ref: str) -> list[str]:
    out = []
    if len(ref) > 40:
        out.append("longer than 40 characters")
    if ref[:1].isdigit():
        out.append("starts with a digit")
    if ref != ref.lower():
        out.append("contains uppercase")
    if re.search(r"[^a-z0-9_-]", ref.lower()):
        out.append("contains characters other than a-z 0-9 _ -")
    return out


def unique(refs: list[str]) -> list[str]:
    seen: dict[str, int] = {}
    out = []
    for r in refs:
        if r in seen:
            seen[r] += 1
            suffix = f"_{seen[r]}"
            for s in ("_in", "_out"):
                if r.endswith(s):
                    r = (r[: -len(s)][: 40 - len(s) - len(suffix)] + suffix + s)
                    break
            else:
                r = r[: 40 - len(suffix)] + suffix
        else:
            seen[r] = 1
        out.append(r)
    return out
