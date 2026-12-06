"""Chainage utilities. Indian highway chainage is written km+metre, e.g. 116+670."""
import re

CH_RE = re.compile(r"(?<![\d.])(\d{1,3})\s*\+\s*(\d{3}(?:\.\d+)?)(?:\s*m)?")


def parse_ch(text) -> float | None:
    """'116+670' -> 116670.0 (metres). Returns None if not a chainage."""
    if text is None:
        return None
    m = CH_RE.search(str(text))
    if not m:
        return None
    return int(m.group(1)) * 1000 + float(m.group(2))


def fmt_ch(m: float | None) -> str:
    if m is None:
        return "—"
    km = int(m // 1000)
    rest = m - km * 1000
    return f"{km}+{rest:03.0f}"


def is_ch(text) -> bool:
    return bool(text) and bool(re.fullmatch(r"\s*\d{1,3}\s*\+\s*\d{3}(\.\d+)?\s*m?\s*", str(text)))


def all_ch(text: str) -> list[float]:
    return [int(a) * 1000 + float(b) for a, b in CH_RE.findall(text or "")]
