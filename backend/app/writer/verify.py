"""Checks a drafted paragraph against the finding it was written from.

Every figure, chainage, clause and document reference in the draft must already be in the finding. Further checks catch
drafts whose figures are all real but whose meaning is not: figures swapped between the DPR and the requirement, a
comparison turned round, a denial or a verdict the finding never gave, and any word of substance it does not use.
They narrow what can slip through; they do not prove the sense of a sentence, which is why an officer still reads it.
The check only ever rejects. A rejected draft is replaced by the fixed template, so a false alarm costs style, not truth."""
from __future__ import annotations

import re
from decimal import Decimal

UNITS = {  # unit as written -> (dimension, factor to its base)
    "mm": ("m", "0.001"), "cm": ("m", "0.01"), "m": ("m", "1"), "metre": ("m", "1"), "metres": ("m", "1"), "meter": ("m", "1"), "meters": ("m", "1"),
    "km": ("m", "1000"), "kilometre": ("m", "1000"), "kilometres": ("m", "1000"),
    "km/h": ("kmh", "1"), "kmph": ("kmh", "1"), "m/s³": ("ms3", "1"), "m/s3": ("ms3", "1"),
    "%": ("pct", "1"), "percent": ("pct", "1"), "per cent": ("pct", "1"), "msa": ("msa", "1"),
    "sqm": ("sqm", "1"), "m²": ("sqm", "1"), "m2": ("sqm", "1"), "cum": ("cum", "1"), "m³": ("cum", "1"), "m3": ("cum", "1"),
    "cr": ("inr", "10000000"), "crore": ("inr", "10000000"), "crores": ("inr", "10000000"),
    "lakh": ("inr", "100000"), "lakhs": ("inr", "100000"),
    "hectare": ("ha", "1"), "hectares": ("ha", "1"), "ha": ("ha", "1"), "degrees": ("deg", "1"), "°": ("deg", "1"),
    "kg": ("kg", "1"), "kn": ("kn", "1"), "mt": ("t", "1"), "tonne": ("t", "1"), "tonnes": ("t", "1"), "years": ("yr", "1"), "year": ("yr", "1"),
}
WORDS = {w: n for n, w in enumerate("zero one two three four five six seven eight nine ten eleven twelve thirteen fourteen fifteen sixteen seventeen eighteen nineteen twenty".split())}
_unit = "|".join(sorted(map(re.escape, UNITS), key=len, reverse=True))

CHAINAGE = re.compile(r"(?<![\d+])(\d{1,4})\s?\+\s?(\d{3})(?:\.\d+)?(?!\d)")
CODE = re.compile(r"\b(?:(?i:IRC|MoRTH|AASHTO|ASTM)|IS|BS|EN)\s*[:\-]?\s*(?:(?i:SP)\s*[:\-]?\s*)?\d+[\w\-:()]*(?:-\d{4})?")
CLAUSE = re.compile(r"\b(clauses?|cl\.?|sections?|sec\.?|§|tables?|para(?:graph)?|fig(?:ure)?\.?|appendix|annex(?:ure)?)[\s\-.]*([A-Z]?\d+(?:[.\-]\d+)*[A-Z]?|[IVX]+\b)|§\s*(\d+(?:\.\d+)*)", re.I)
SCHEDULE = re.compile(r"\bschedules?\s*[-']?\s*([A-Z])\b(?!')", re.I)
PAGE = re.compile(r"\b(?:pages?|pg\.?|p\.)\s*(?:no\.?\s*)?(\d+)", re.I)
CELL = re.compile(r"\bcells?\s+([A-Z]{1,2}\d+)\b", re.I)
IDENT = re.compile(r"\b[A-Z][A-Z\d]*(?:[-/][A-Z\d]+)*[-/]\d+[A-Z\d]*\b|\b(?:NH|NE|SH)\s?\d+[A-Z]?\b|\bBill[- ]\d+\b")
NUMBER = re.compile(rf"(?P<cur>₹|Rs\.?|INR)?\s*(?P<sign>(?<![\w\d)–-])[-−])?(?P<n>\d[\d,]*(?:\.\d+)*)(?:\s*(?:-\s*)?(?P<u>{_unit})(?![a-z\d]))?", re.I)
WORD = re.compile(r"\b(" + "|".join(w for w in WORDS if w not in ("zero", "one")) + r")\b", re.I)
VAGUE = re.compile(r"\b(half|double[ds]?|doubling|twice|thrice|triple[ds]?|a third|two-thirds|a quarter|dozens?|hundreds?|thousands?|millions?|billions?)\b", re.I)

UP = re.compile(r"\b(exceed\w*|above|over(?!lap|all)|more|greater|higher|longer|wider|thicker|steeper|larger|excess\w*|overstat\w*)\b|(?<![\w≥])>(?!=)", re.I)
DOWN = re.compile(r"\b(below|under(?!pass|taken|take|\s+the\s+(?:agreement|contract|clause|schedule|code|standard))|less|lower|shorter|narrower|thinner|smaller|fewer|deficien\w*|inadequate|insufficient|falls? short|shortfall|short|understat\w*)\b|(?<!\w)<(?!=)", re.I)
NEEDS_MORE = re.compile(r"≥|at least|minimum|thinner|needs?\b|short\b", re.I)
CLEARS = re.compile(r"\b(compl(?:ies|iant|ying)|in order|satisf(?:ies|actory|ied)|acceptable|adequate|no (?:further )?action|no (?:discrepancy|deviation)|meets|approved|waived?|conforms?)\b", re.I)
HAS = r"\b(?:provides?|provided|proposes?|proposed|shows?|designed for|given as|currently|existing|actual|DPR (?:states|gives|has|value)|only)"
NEEDS = r"\b(?:minimum(?: of)?|requir\w+|needs?|at least|not less than|mandat\w+|prescrib\w+|stipulat\w+|limit(?:ing)?(?: of)?)"

WRONG_VOICE = re.compile(r"\bconsultants? (?:has |have )?(?:found|finds|observed|observes|identified|identifies|noted|notes|detected)\b", re.I)
SAME = re.compile(r"(?<![\d.+])(\d[\d,]*(?:\.\d+)?)(?![\d+])[^.;]{0,50}?\b(?:below|above|exceeds?|less than|more than|greater than|lower than|differs?)\b[^.;\d]{0,40}(\d[\d,]*(?:\.\d+)?)(?![\d+])", re.I)

DENIES = re.compile(r"\b(?:no|not|none|never|without|cannot|nor|neither)\b", re.I)
DISAGREES = re.compile(r"\b(?:does|do|did|is|are) not (?:match|agree|tally|meet|comply|satisfy|equal|consistent|reconcile|correspond|in compliance)", re.I)
GAP = re.compile(r"\b(?:differ(?:s|ence|ences|ing)?|discrepancy|gap|excess|shortfall)\b(?: \w+){0,3}? (?:by|of|is)\s*(?:about\s*)?(?:₹|Rs\.?)?\s*[+−-]?(\d[\d,]*(?:\.\d+)?)", re.I)
QUALIFIER = ("absolute", "desirable", "ruling", "limiting", r"stated?s?", "billed", "actual", "required")

# words a memo is written with, which say nothing about the road
MEMO = set("""a an the this that these those it its they them their there which who whose what where when while whereas although though as at by for from in into of on onto off to with within between
and or but so also both either each all any same other than then thus hence therefore however if be is are was were been being has have had having do does did shall should will would may must can
no not none without only about against per up out after before again against across along over under above below during via
accordingly further furthermore said above-mentioned following respectively regarding concerning according accordance
observe observed noted found seen given giving listed shown shows show states stated state gives provides provided indicates indicated mentions specified specifies described
match matches agree agrees differ differs difference differing discrepancy discrepancies inconsistent inconsistency consistent consistency variance mismatch equal equals
require requires required requirement requirements comply complies compliance meet meets checked against value values figure figures number amount
see refer page pages sheet cell
dpr document documents report consultant nhai authority project please kindly ensure reviewed review result results resulting leads
metre metres meter meters kilometre kilometres kilometer kilometers square cubic percent crore lakh rupees
insufficient inadequate less lower more greater higher exceed exceeds exceeding short shorter located location instead""".split())

# words a memo may capitalise without the finding having used them
PLAIN = set("""the a an it this that these those as in at on of for to from by with and or but however therefore hence accordingly further also please kindly
dpr boq nhai morth irc tcs gad ssd consultant consultants concessionaire authority contractor engineer officer project director observation action compliance report
detailed design drawing drawings schedule annexure clause table section cost estimate sheet cell page item chainage km cr crore lakh rs inr msa row bill rfi no pkg""".split())


def _num(s: str) -> Decimal:
    return Decimal(s.replace(",", "")).normalize()


def _key(s: str) -> str:
    return re.sub(r"[^a-z0-9.]", "", s.lower()).strip(".")


CL_KIND = {"cl": "clause", "clause": "clause", "clauses": "clause", "section": "clause", "sections": "clause", "sec": "clause", "§": "clause",
           "para": "clause", "paragraph": "clause", "table": "table", "tables": "table", "fig": "figure", "figure": "figure"}


def claims(text: str) -> list[dict]:
    """every checkable thing said in a text, as {kind, text, key}. A stretch is claimed once, by its most specific kind"""
    out: list[dict] = []
    rest = text

    def take(rx, kind, key):
        nonlocal rest
        for m in list(rx.finditer(rest)):
            out.append({"kind": kind, "text": m.group(0).strip(" .,;"), "key": key(m), "at": m.start()})
            rest = rest[:m.start()] + "\x00" * len(m.group(0)) + rest[m.end():]

    take(CHAINAGE, "chainage", lambda m: int(m[1]) * 1000 + int(m[2]))
    take(CODE, "code", lambda m: _key(m[0]))
    take(PAGE, "page", lambda m: int(m[1]))
    take(CELL, "cell", lambda m: m[1].upper())
    take(CLAUSE, "clause", lambda m: (CL_KIND.get((m[1] or "§").lower().rstrip("."), "annex"), (m[2] or m[3]).lower()))
    take(SCHEDULE, "schedule", lambda m: m[1].upper())
    take(IDENT, "reference", lambda m: _key(m[0]))

    def number(m):
        u = (m["u"] or "").lower()
        s = m["n"].rstrip(",")
        if s.count(".") > 1:
            return ("ref", s)
        v = _num(s)
        if u in UNITS:
            dim, f = UNITS[u]
            v = (v * Decimal(f)).normalize()
        else:
            dim = "inr" if m["cur"] else None
        # a grade written +3.60% and one written 3.6% agree; a minus sign is part of the figure
        return (dim, -v if m["sign"] else v)

    take(NUMBER, "figure", number)
    take(WORD, "figure", lambda m: (None, Decimal(WORDS[m[1].lower()])))
    take(VAGUE, "figure", lambda m: ("word", m[1].lower()))
    return sorted(out, key=lambda c: c["at"])


def known(o: dict) -> dict:
    """what the finding says: the words a draft may use, and the claims it may make"""
    req = o.get("requirement") or {}
    said = " \n ".join(str(x) for x in (o.get("title"), o.get("observation"), o.get("action"), req.get("code"), req.get("clause"), req.get("title"), req.get("text")) if x)
    values = " \n ".join(str(o[k]) for k in ("extracted", "expected") if o.get(k) is not None)
    places = " \n ".join(" ".join(str(e.get(k) or "") for k in ("doc_title", "table", "sheet")) for e in o.get("evidence", []))
    place_ids = [c for c in claims(places) if c["kind"] != "figure"]          # 'Bill-7' names a sheet; its 7 is not a figure of the finding
    cl = claims(f"{said} \n {values}") + place_ids
    k = {kind: {c["key"] for c in cl if c["kind"] == kind} for kind in ("chainage", "code", "clause", "schedule", "reference", "figure", "page", "cell")}
    k["chainage"] |= {round(o[x]) for x in ("ch_from", "ch_to") if o.get(x) is not None}
    k["page"] |= {e["page"] for e in o.get("evidence", []) if e.get("page")}
    for e in o.get("evidence", []):
        k["cell"] |= {c.strip().upper() for c in str(e.get("cell") or "").split(",") if c.strip()}
    k["said"], k["text"] = said, f"{said} {values} {places}"
    return k


def _figure_ok(key, pool) -> bool:
    dim, v = key
    if dim in ("ref", "word"):
        return key in pool
    same = {d for d, x in pool if x == v and d not in ("ref", "word")}
    if not same:
        return False
    # the finding may hold a bare value ('40.0'), but once it gives that value a unit, the draft must use that unit
    named = same - {None}
    if dim is None:
        return True
    return dim in named if named else True


def _raw(key_text: str):
    m = re.search(r"\d[\d,]*(?:\.\d+)?", key_text)
    return _num(m[0]) if m else None


def verify(text: str, o: dict) -> dict:
    """{ok, checked:[{text, kind}], problems:[{text, why}]}"""
    k = known(o)
    checked, problems = [], []
    for c in claims(text):
        kind, key = c["kind"], c["key"]
        if kind == "figure":
            good = _figure_ok(key, k["figure"])
            if good and key[0] and key not in k["figure"]:    # matched a bare number: the unit is the draft's own
                good = any(d == key[0] for d, _ in k["figure"]) and not _scaled_elsewhere(c["text"], k["text"])
            if not good and key[0] not in ("ref", "word"):   # '40 mm' where the finding holds a bare 40
                good = (None, _raw(c["text"])) in k["figure"] and not re.search(r"cr|lakh", c["text"], re.I) and not _scaled_elsewhere(c["text"], k["text"])
        elif kind == "code":
            # the edition may be left off: IRC:SP:84 for IRC:SP:84-2019, but not IRC:SP:8
            good = any(key == x or re.fullmatch(re.escape(key) + r"(19|20)\d\d", x) for x in k["code"])
        else:
            good = key in k[kind]
        if good:
            checked.append({"text": c["text"], "kind": kind})
        else:
            problems.append({"text": c["text"], "why": {"figure": "this figure is not in the finding", "chainage": "this chainage is not in the finding"}.get(kind, "this reference is not in the finding")})

    problems += _meaning(text, o, k)
    return {"ok": not problems, "checked": checked, "problems": problems}


def _scaled_elsewhere(claim: str, source: str) -> bool:
    """the finding writes this same number with another unit, so '40 mm' must not pass for its '40 m'"""
    n = _raw(claim)
    for m in NUMBER.finditer(source):
        if m["u"] and m["n"].count(".") < 2 and _num(m["n"].rstrip(",")) == n:
            got = NUMBER.search(claim)
            return not (got and got["u"] and UNITS[got["u"].lower()] == UNITS[m["u"].lower()])
    return False


def _meaning(text: str, o: dict, k: dict) -> list[dict]:
    out = []
    src = k["said"]
    for rx, other, word in ((UP, DOWN, "higher"), (DOWN, UP, "lower")):
        m = rx.search(text)
        if m and not rx.search(src) and not (rx is DOWN and NEEDS_MORE.search(f"{src} {o.get('expected')}")) and not (rx is UP and re.search(r"≤|at most|maximum", f"{src} {o.get('expected')}")):
            out.append({"text": m.group(0), "why": f"the finding does not say anything is {word}"})
    m = CLEARS.search(text)
    if m and not CLEARS.search(src):
        # 'does not comply' says what the finding says
        before = text[max(0, m.start() - 24):m.start()].lower()
        if not re.search(r"\b(not|non|fails? to|in)[\s-]*(?:\w+\s)?$", before):
            out.append({"text": m.group(0), "why": "the finding does not clear anything"})
    m = re.search(r"\bthe facts\b", text, re.I)
    if m:
        out.append({"text": m.group(0), "why": "this talks about the instructions, not the road"})
    if len(DENIES.findall(DISAGREES.sub(" ", text))) > len(DENIES.findall(src)):
        out.append({"text": DENIES.search(DISAGREES.sub(" ", text)).group(0), "why": "the finding does not deny this"})
    gaps = {_num(x[1].rstrip(",")) for x in GAP.finditer(src)}
    for m in GAP.finditer(text):
        if _num(m[1].rstrip(",")) not in gaps:
            out.append({"text": m.group(0), "why": "the finding does not give this as the difference"})
    out += _qualified(text, src) + _new_words(text, k["text"] + " " + str(o.get("area") or ""))
    m = WRONG_VOICE.search(text)
    if m:
        out.append({"text": m.group(0), "why": "the finding is the review's, not the Consultant's"})
    for m in SAME.finditer(text):
        if _num(m[1].rstrip(",")) == _num(m[2].rstrip(",")):
            out.append({"text": m.group(0), "why": "this compares a figure with itself"})
    have, need = o.get("extracted"), o.get("expected")
    a, b = (_raw(str(x)) if x is not None else None for x in (have, need))
    if a is not None and b is not None and a != b:
        num = r"[^.;]{0,24}?(?<![\d.,])"
        for v, lead, why in ((b, HAS, "this is the required value, given as the DPR's"), (a, NEEDS, "this is the DPR's value, given as the requirement")):
            for m in re.finditer(lead + num + r"(\d[\d,]*(?:\.\d+)?)", text, re.I):
                if _num(m[1].rstrip(",")) == v and not any(_num(s[1].rstrip(",")) == v for s in re.finditer(lead + num + r"(\d[\d,]*(?:\.\d+)?)", src, re.I)):
                    out.append({"text": m.group(0), "why": why})
    vocab = set(re.findall(r"[a-z]+", k["text"].lower())) | PLAIN
    for m in re.finditer(r"(?<=[a-z,;:)\d] )[A-Z][A-Za-z]{2,}", text):
        w = m.group(0).lower()
        if w not in vocab and w.rstrip("s") not in vocab:
            out.append({"text": m.group(0), "why": "this name is not in the finding"})
    return out


def _bind(text: str) -> dict[str, set]:
    """which figures each qualifier sits beside: {'absolute': {250}, 'desirable': {400}}"""
    out: dict[str, set] = {}
    for q in QUALIFIER:
        for rx in (rf"\b{q}\b((?:(?!\bbut\b|\band\b|\bwhile\b)[^.;,\d]){{0,26}}?)(\d[\d,]*(?:\.\d+)?)(?!\+)", rf"(?<!\+)(\d[\d,]*(?:\.\d+)?)([^.;,\d]{{0,6}}?)\b{q}\b"):
            for m in re.finditer(rx, text, re.I):
                n = next(g for g in (m[1], m[2]) if g and g[0].isdigit())
                out.setdefault(q, set()).add(_num(n.rstrip(",")))
    return out


def _qualified(text: str, src: str) -> list[dict]:
    """'the absolute minimum of 400 m' when the finding calls 250 m the absolute minimum"""
    had = _bind(src)
    return [{"text": f"{q.replace("d?s?", "d")} {v:f}", "why": f"the finding uses '{q.replace("d?s?", "d")}' of another figure"}
            for q, vs in _bind(text).items() if q in had for v in vs if v not in had[q]]


def _stem(w: str) -> str:
    w = re.sub(r"(?:ations?|ings?|ied|ies|ed|es|s|e|ly)$", "", w) if len(w) > 4 else w
    return w[:6]


def _new_words(text: str, source: str) -> list[dict]:
    """the draft may rearrange the finding's words, not bring its own"""
    known_ = {_stem(w) for w in re.findall(r"[a-z]{2,}", source.lower())} | {_stem(w) for w in MEMO | PLAIN}
    new = dict.fromkeys(w for w in re.findall(r"[a-z]{3,}", text.lower()) if _stem(w) not in known_)
    return [{"text": w, "why": "the finding does not use this word"} for w in new]


def verify_action(text: str, o: dict) -> dict:
    """an instruction is held tighter: only the words and figures of the action the rule asks for"""
    act = str(o.get("action") or "")
    v = verify(text, {"action": act, "evidence": [], "requirement": {}})
    new = _left_out(text, act)
    return {**v, "ok": v["ok"] and not new, "problems": v["problems"] + new}


def _left_out(text: str, act: str) -> list[dict]:
    got = {_stem(w) for w in re.findall(r"[a-z]{4,}", text.lower())}
    lost = [w for w in dict.fromkeys(re.findall(r"[a-z]{4,}", act.lower())) if _stem(w) not in got]
    return [{"text": ", ".join(lost[:4]), "why": "this part of the action is missing"}] if len(lost) > max(1, len(act.split()) // 5) else []
