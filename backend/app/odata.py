"""A read-only OData v4 feed of the warehouse, for Power BI's "OData feed" connector (and Excel's).

GET /odata/            service document: the entity sets
GET /odata/$metadata   the model in CSDL XML: one entity type per table, keys where the table has one
GET /odata/<table>     rows as {"@odata.context", "value"}, with $top, $skip, $select and @odata.nextLink paging

Only SELECTs on the warehouse's own tables run, on the read-only connection. Like the rest of PRAMAAN it listens on this
machine; do not expose it beyond the office network without putting sign-in in front of it.
"""
from __future__ import annotations

from xml.sax.saxutils import escape

from . import warehouse

NS = "PRAMAAN"
PAGE = 5000
EDM = {"INTEGER": "Edm.Int64", "REAL": "Edm.Double", "TEXT": "Edm.String"}


def _tables() -> dict[str, dict]:
    warehouse.ensure()
    return {t["name"]: t for t in warehouse.tables()}


def _keys(name: str) -> list[str]:
    with warehouse._ro(warehouse.PATH) as c:
        k = [r[1] for r in sorted(c.execute(f"PRAGMA table_info({name})"), key=lambda r: r[5]) if r[5]]
    return k


def service(base: str) -> dict:
    return {"@odata.context": f"{base}$metadata", "value": [{"name": n, "kind": "EntitySet", "url": n} for n in _tables()]}


def metadata() -> str:
    ts = _tables()
    types, sets = [], []
    for n, t in ts.items():
        keys = _keys(n) or [t["columns"][0]["name"]]          # a table with no key gets its first column, which Power BI needs
        props = "".join(f'<Property Name="{escape(c["name"])}" Type="{EDM.get(c["type"].upper(), "Edm.String")}"'
                        f'{" Nullable=\"false\"" if c["name"] in keys else ""}/>' for c in t["columns"])
        types.append(f'<EntityType Name="{n}"><Key>{"".join(f"<PropertyRef Name=\"{k}\"/>" for k in keys)}</Key>{props}</EntityType>')
        sets.append(f'<EntitySet Name="{n}" EntityType="{NS}.{n}"/>')
    return ('<?xml version="1.0" encoding="utf-8"?><edmx:Edmx Version="4.0" xmlns:edmx="http://docs.oasis-open.org/odata/ns/edmx">'
            f'<edmx:DataServices><Schema Namespace="{NS}" xmlns="http://docs.oasis-open.org/odata/ns/edm">{"".join(types)}'
            f'<EntityContainer Name="Warehouse">{"".join(sets)}</EntityContainer></Schema></edmx:DataServices></edmx:Edmx>')


def rows(name: str, base: str, top: int | None = None, skip: int = 0, select: str | None = None) -> dict:
    ts = _tables()
    if name not in ts:
        raise KeyError(name)
    cols = [c["name"] for c in ts[name]["columns"]]
    want = [s.strip() for s in select.split(",")] if select else cols
    bad = [s for s in want if s not in cols]
    if bad:
        raise ValueError(f"no such column: {', '.join(bad)}")
    n = min(top or PAGE, PAGE)
    with warehouse._ro(warehouse.PATH) as c:
        cur = c.execute(f"SELECT {', '.join(want)} FROM {name} ORDER BY rowid LIMIT ? OFFSET ?", (n + 1, max(0, skip)))
        got = [dict(zip(want, r)) for r in cur]
    out = {"@odata.context": f"{base}$metadata#{name}" + (f"({','.join(want)})" if select else ""), "value": got[:n]}
    if len(got) > n and top is None:
        out["@odata.nextLink"] = f"{base}{name}?$skip={skip + n}" + (f"&$select={select}" if select else "")
    return out
