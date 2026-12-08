"""Bills of quantities: every priced item and every stated total, sheet by sheet.

A sheet is a bill if some row near its top names description, unit, quantity, rate and amount columns. Other sheets
(measurement sheets, recaps) are left alone.
"""
from __future__ import annotations

import re

from openpyxl.utils import get_column_letter

COLUMNS = {"desc": r"descr|particular|item of work|name of work", "unit": r"^units?\b", "qty": r"\bqty\b|quantit", "rate": r"\brate\b", "amount": r"amount"}
CODE = r"^(item|s\.?\s*no|sr|sl|boq)"
TOTAL = re.compile(r"^\s*(grand\s+)?total\b|carried (over )?to", re.I)
SUBTOTAL = re.compile(r"^\s*sub[\s-]*total", re.I)
UNITS = {"cum": r"cu\.?\s*m\.?|cum|m3|m³|cubic met(re|er)s?", "sqm": r"sq\.?\s*m\.?|sqm|m2|m²|square met(re|er)s?", "m": r"m|r\.?m\.?t?\.?|l\.?m\.?|running met(re|er)s?|met(re|er)s?",
         "nos": r"no\.?s?\.?|each|numbers?", "t": r"m\.?t\.?|t|tonnes?|tons?", "km": r"kms?", "ha": r"ha|hectares?", "ls": r"l\.?s\.?|lump\s*sum|job"}


def norm_unit(u) -> str | None:
    """'Cu.M' and 'm3' are both 'cum'; a unit we do not know is None"""
    t = str(u or "").strip().lower()
    return next((k for k, rx in UNITS.items() if re.fullmatch(rx, t)), None)


def _num(v) -> float | None:
    return float(v) if isinstance(v, (int, float)) and not isinstance(v, bool) else None


def _header(row) -> dict | None:
    cells = {i: str(c).strip().lower() for i, c in enumerate(row) if c is not None}
    got = {}
    for k, rx in COLUMNS.items():
        i = next((i for i, t in cells.items() if re.search(rx, t) and i not in got.values()), None)
        if i is None:
            return None
        got[k] = i
    got["code"] = next((i for i, t in cells.items() if re.search(CODE, t) and i not in got.values()), None)
    return got


def extract_boq(wb) -> list[dict]:
    """[{"sheet", "no", "items": [...], "total": {"value", "row", "cell"} | None, "unread": cells with errors}]"""
    out = []
    for ws in wb.worksheets:
        cols, items, total, unread = None, [], None, 0
        for ri, row in enumerate(ws.iter_rows(values_only=True), start=1):
            if cols is None:
                if ri > 30:
                    break
                cols = _header(row)
                continue
            at = lambda k: row[cols[k]] if cols.get(k) is not None and cols[k] < len(row) else None    # noqa: E731
            text = next((c for c in row if isinstance(c, str) and len(c.strip()) > 3), "")
            q, rt, am = _num(at("qty")), _num(at("rate")), _num(at("amount"))
            if SUBTOTAL.search(text):
                continue
            if TOTAL.search(text):
                if am is not None:
                    cell = f"{get_column_letter(cols['amount'] + 1)}{ri}"
                    total = {"value": am, "row": ri, "cell": cell}
                continue
            desc = at("desc")
            if not isinstance(desc, str) or not desc.strip() or q is None:
                continue
            if any(isinstance(at(k), str) and str(at(k)).startswith("#") for k in ("qty", "rate", "amount")):
                unread += 1
                continue
            c = lambda k: f"{get_column_letter(cols[k] + 1)}{ri}"    # noqa: E731
            items.append({"code": str(at("code")).strip() if at("code") is not None else None, "desc": re.sub(r"\s+", " ", desc).strip(), "unit": str(at("unit") or "").strip(),
                          "unit_std": norm_unit(at("unit")), "qty": q, "rate": rt, "amount": am, "row": ri,
                          "cells": {k: c(k) for k in COLUMNS}})
        if items:
            m = re.search(r"bill[\s_-]*(?:no\.?\s*)?(\w+)", ws.title, re.I)
            out.append({"sheet": ws.title, "no": m.group(1) if m else None, "items": items, "total": total, "unread": unread,
                        "sum": round(sum(i["amount"] or 0 for i in items), 2)})
    return out
