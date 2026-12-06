"""PRAMAAN Sahayak: a multilingual (English / हिन्दी / Hinglish) assistant for the corridors, parts and DPR review.

Accuracy comes from grounding, not from the model's memory:
  1. the question is parsed for corridor, part code (RW-014, VUP-02 …) and chainage (121+400);
  2. exact live facts are pulled from the twin simulator, the DPR review and the decision-support model;
  3. background knowledge is retrieved from a curated highway-engineering base and the IRC/MoRTH clause library
     (keyword scoring, plus local embeddings from Ollama `nomic-embed-text` when available);
  4. a local LLM (Ollama, `qwen2.5:7b` when installed, else `qwen2.5:3b`) writes the answer in the user's language using only that context.
Everything runs on this machine: no DPR content leaves it. If Ollama is not running, a template answer is built
directly from the facts.
"""
from __future__ import annotations

import json
import math
import os
import re
import threading
from collections import Counter
from typing import Iterator

import requests

from .twin.model import build_model, list_corridors
from .twin.sim import HUB, LAYER_KEYS, fmt

OLLAMA = os.environ.get("OLLAMA_URL", "http://localhost:11434")
PREFERRED = ("qwen2.5:7b", "qwen2.5:3b")


def pick_model() -> str:
    """the env var wins; otherwise the largest preferred model that is installed"""
    if os.environ.get("PRAMAAN_CHAT_MODEL"):
        return os.environ["PRAMAAN_CHAT_MODEL"]
    try:
        names = {m["name"] for m in requests.get(f"{OLLAMA}/api/tags", timeout=2).json().get("models", [])}
        for m in PREFERRED:
            if m in names:
                return m
    except Exception:
        pass
    return PREFERRED[-1]


MODEL = pick_model()
EMBED = os.environ.get("PRAMAAN_EMBED_MODEL", "nomic-embed-text")

# ------------------------------------------------------------------------------------ language
HINGLISH = set("""kya kyu kyun kyon kaise kaisa kaisi kab kitna kitne kitni kahan kaha kaun kaunsa konsa kon hai hain ho hoga hogi hoge tha thi the
batao bataiye btao bata samjhao dikhao chahiye karna karo kar karein kare raha rahi rahe mein me mai main hum aap tum yeh ye woh wo is us iska uska
iski uski ka ki ke ko se par pe aur ya nahi nahin na bhi sirf abhi kal aaj tak liye wala wali wale kaam sadak pul banega banegi khatam pura poora
achha accha theek thik matlab kyunki lekin agar toh to jaldi der dikkat samasya problem wala""".split())
LAYER_LABEL = {"clearing": "Clearing & grubbing", "embankment": "Embankment", "subgrade": "Subgrade", "gsb": "GSB", "wmm": "WMM", "dbm": "DBM", "bc": "BC",
               "drain": "Drains & protection", "furniture": "Markings, barriers & signs"}


def detect_lang(text: str) -> str:
    if re.search(r"[ऀ-ॿ]", text):
        return "hi"
    words = re.findall(r"[a-z]+", text.lower())
    if not words:
        return "en"
    # words that are also common English ("is", "to", "me", "main", "the" …) never decide on their own
    weak = {"is", "to", "me", "main", "mai", "us", "na", "ho", "the", "tha", "thi", "par", "pe", "ya", "wo", "woh", "ye", "yeh", "hum", "aap", "tum", "se", "kal", "bhi", "problem", "wala", "kar", "toh"}
    strong = sum(1 for w in words if w in HINGLISH and w not in weak)
    hits = sum(1 for w in words if w in HINGLISH)
    return "hinglish" if strong >= 2 or (strong >= 1 and hits >= 2) or (strong >= 1 and len(words) <= 3) else "en"


# ------------------------------------------------------------------------------------ parts (server-side mirror of lib/parts.ts)
PREFIX = {"vup": "VUP", "lvup": "LVUP", "pup": "PUP", "major_bridge": "MJB", "minor_bridge": "MNB", "flyover": "FLY", "box_culvert": "BXC", "pipe_culvert": "PC",
          "rob": "ROB", "rub": "RUB", "interchange": "INT"}
ROAD_NAME = {"standard": "Embankment section", "high_embankment": "High embankment", "cutting": "Cutting", "depressed": "Depressed section",
             "builtup": "Built-up section", "service": "With service roads", "rs_approach": "Structure approach", "flyover": "Flyover section"}


def parts_of(cid: str) -> list[dict]:
    sim = HUB.get(cid)
    st = sim.state(detail=True)
    m = sim.m
    iss: dict[str, list] = {}
    for x in st["issues"]:
        iss.setdefault(x["ref"], []).append(x)
    out = []
    for i, (s, sp) in enumerate(zip(m["stretches"], st["stretches"])):
        p = sp["p"]
        prog = sum(p.values()) / len(p)
        cur = next((k for k in LAYER_KEYS if p[k] < 0.999), None)
        crews = [c for c in st["crews"] if c["type"] == "layer" and s["from"] <= c["ch"] < s["to"]]
        out.append({"code": f"RW-{i + 1:03d}", "type": "road", "name": ROAD_NAME.get(s["kind"], "Road section"), "from": s["from"], "to": s["to"], "ch": (s["from"] + s["to"]) / 2,
                    "progress": prog, "stage": LAYER_LABEL.get(cur, cur) if cur else "complete", "layers": p, "eta": sp, "issues": iss.get(s["id"], []), "crews": crews,
                    "kind": s["kind"], "emb_height": s.get("emb_height", 0)})
    count: Counter = Counter()
    many = Counter(s["kind"] for s in m["structures"])
    ss = {x["id"]: x for x in st["structures_state"]}
    for s in sorted(m["structures"], key=lambda s: s["ch"]):
        count[s["kind"]] += 1
        code = f"{PREFIX.get(s['kind'], s['kind'][:3].upper())}-{count[s['kind']]:0{3 if many[s['kind']] > 99 else 2}d}"
        x = ss.get(s["id"], {"p": {}, "overall": 0})
        cur = next((g for g in ("Foundation", "Substructure", "Superstructure", "Finishing") if x["p"].get(g, 0) < 0.999), None)
        half = max(6, s["length"] / 2)
        out.append({"code": code, "type": "structure", "name": s["label"], "from": s["ch"] - half, "to": s["ch"] + half, "ch": s["ch"], "progress": x["overall"],
                    "stage": cur or "complete", "layers": x["p"], "eta": x, "issues": iss.get(s["id"], []), "kind": s["kind"],
                    "crews": [c for c in st["crews"] if c.get("sid") == s["id"]], "spans": s.get("spans"), "length": s.get("length")})
    return out


def status_of(p: dict) -> str:
    if p["progress"] >= 0.999:
        return "complete"
    if any(i["type"] == "stoppage" and i["status"] == "open" for i in p["issues"]):
        return "work stopped"
    if p["progress"] <= 0.001 and not p["crews"]:
        return "not started"
    return "in progress"


# ------------------------------------------------------------------------------------ knowledge base
KB_FILE = os.path.join(os.path.dirname(__file__), "chat_kb.json")


def _load_kb() -> list[dict]:
    docs = []
    try:
        with open(KB_FILE, encoding="utf8") as f:
            docs += json.load(f)
    except Exception:
        pass
    try:
        from .rules.codes import CODES
        for k, v in CODES.items():
            docs.append({"id": f"code:{k}", "title": f"{v['code']} {v['clause']}: {v['title']}", "text": v["text"], "source": f"{v['code']} {v['clause']}"})
    except Exception:
        pass
    return docs


class KB:
    def __init__(self):
        self.docs = _load_kb()
        self.vecs: list[list[float]] | None = None
        self._tok = [self._tokens(d["title"] + " " + d["text"] + " " + " ".join(d.get("tags", []))) for d in self.docs]
        n = len(self.docs) or 1
        df = Counter(t for toks in self._tok for t in set(toks))
        self.idf = {t: math.log(1 + n / c) for t, c in df.items()}
        threading.Thread(target=self._embed_all, daemon=True).start()

    @staticmethod
    def _tokens(s: str) -> list[str]:
        return re.findall(r"[a-z0-9]+|[ऀ-ॿ]+", s.lower())

    def _embed(self, texts: list[str]) -> list[list[float]] | None:
        try:
            r = requests.post(f"{OLLAMA}/api/embed", json={"model": EMBED, "input": texts}, timeout=120)
            r.raise_for_status()
            return r.json()["embeddings"]
        except Exception:
            return None

    def _embed_all(self):
        out = []
        for i in range(0, len(self.docs), 32):
            v = self._embed([f"{d['title']}. {d['text']}" for d in self.docs[i:i + 32]])
            if v is None:
                return
            out += v
        self.vecs = out

    def search(self, q: str, k: int = 4) -> list[dict]:
        deva = bool(re.search("[ऀ-ॿ]", q))
        qt = self._tokens(q + " " + expand_terms(q))
        scores = []
        for i, toks in enumerate(self._tok):
            c = Counter(toks)
            s = sum(self.idf.get(t, 0) * (1 + math.log(c[t])) for t in set(qt) if t in c)
            scores.append(s)
        mx = max(scores) if scores else 1
        if self.vecs and not deva:  # the embedding model is English-only; Devanagari queries rely on the term expansion
            qv = self._embed([q])
            if qv:
                a = qv[0]
                na = math.sqrt(sum(x * x for x in a)) or 1
                for i, v in enumerate(self.vecs):
                    cos = sum(x * y for x, y in zip(a, v)) / (na * (math.sqrt(sum(y * y for y in v)) or 1))
                    scores[i] = 0.65 * (scores[i] / (mx or 1)) + 0.35 * max(0.0, (cos - 0.45) / 0.4)
        order = sorted(range(len(self.docs)), key=lambda i: -scores[i])
        return [self.docs[i] | {"score": round(scores[i], 3)} for i in order[:k] if scores[i] > 0.05]


TERMS = {"गड्ढ": "pothole patch repair", "मरम्मत": "repair maintenance", "सड़क": "road", "मिट्टी": "soil", "काली मिट्टी": "black cotton expansive soil",
         "पुल": "bridge", "बारिश": "rain monsoon weather", "वर्षा": "rain monsoon", "डामर": "bitumen", "बिटुमेन": "bitumen binder", "कंक्रीट": "concrete rigid",
         "लागत": "cost", "देरी": "delay", "सुरक्षा": "safety", "निकासी": "drainage", "नाली": "drain drainage", "परत": "layer", "मोटाई": "thickness",
         "दरार": "crack cracking", "धँस": "rutting settlement", "जमीन": "land acquisition", "भूमि": "land acquisition", "पेड़": "trees forest green",
         "टोल": "toll", "गति": "speed design", "मोड़": "curve radius", "पानी": "water drainage", "जाँच": "test quality", "गुणवत्ता": "quality ncr",
         "kali mitti": "black cotton expansive soil", "mitti": "soil", "gaddha": "pothole", "gaddhe": "pothole", "marammat": "repair", "barish": "rain monsoon",
         "paani": "water drainage", "pul": "bridge", "darar": "crack", "sadak": "road", "toota": "broken damaged", "naali": "drain drainage", "zameen": "land acquisition",
         "fark": "difference", "antar": "difference",
         "फ्लेक्सिबल": "flexible pavement bituminous", "लचीला": "flexible pavement", "रिजिड": "rigid concrete pavement", "रिजिड पेवमेंट": "rigid pavement concrete",
         "पेवमेंट": "pavement", "अंतर": "difference flexible rigid", "फर्क": "difference", "फ़र्क": "difference", "तटबंध": "embankment", "पुलिया": "culvert",
         "जल निकासी": "drainage", "सीमेंट": "cement concrete", "ओवरले": "overlay strengthening", "डिफ्लेक्शन": "deflection benkelman"}


def expand_terms(q: str) -> str:
    ql = q.lower()
    return " ".join(v for k, v in TERMS.items() if k in ql)


_kb: KB | None = None


def kb() -> KB:
    global _kb
    if _kb is None:
        _kb = KB()
    return _kb


# ------------------------------------------------------------------------------------ facts
def find_corridor(text: str, default: str | None) -> str:
    t = text.lower().replace(" ", "")
    best = None
    have = list_corridors()
    ids = {c["id"] for c in have}
    if default and default != "§" and default not in ids:
        default = None  # e.g. NH-753B in a checkout without the sample DPR
    for c in have:
        keys = [c["id"], c.get("ref", "").lower().replace(" ", "").replace("-", "")]
        name = c.get("name", "").lower()
        if any(k and k in t.replace("-", "") for k in keys):
            return c["id"]
        for w in re.findall(r"[a-z]{5,}", name):
            if w in text.lower():
                best = c["id"]
    return best or default or ("nh753b" if "nh753b" in ids or not have else have[0]["id"])


def find_part(text: str, parts: list[dict], ctx_part: str | None) -> dict | None:
    m = re.search(r"\b(RW|VUP|LVUP|PUP|MJB|MNB|FLY|BXC|PC|ROB|RUB|INT)\s*-?\s*(\d{1,3})\b", text, re.I)
    if m:
        pre, n = m.group(1).upper(), int(m.group(2))
        for p in parts:
            a, b = p["code"].split("-")
            if a == pre and int(b) == n:
                return p
    m = re.search(r"\b(\d{2,3})\s*\+\s*(\d{3})\b", text)
    if m:
        ch = int(m.group(1)) * 1000 + int(m.group(2))
        hits = [p for p in parts if p["from"] <= ch <= p["to"]]
        hits.sort(key=lambda p: (p["type"] != "structure", p["to"] - p["from"]))
        if hits:
            return hits[0]
    if ctx_part and (re.search(r"\b(this|is|iss|ye|yeh|isme|ismein|here|yahan|इस|यह)\b", text.lower())
                     or not re.search(r"corridor|highway|all|sabhi|saare|overall|कॉरिडोर|राजमार्ग", text.lower())):
        return next((p for p in parts if p["code"] == ctx_part), None)
    return None


def part_facts(p: dict) -> str:
    e = p["eta"]
    lines = [f"PART {p['code']} ({p['name']}), chainage {fmt(p['from'])} to {fmt(p['to'])}.",
             f"Status: {status_of(p)}. Work done: {p['progress'] * 100:.0f}%. Current activity: {p['stage']}."]
    if p["progress"] < 0.999 and e.get("eta"):
        lines.append(f"Expected completion: {e['eta']} (in about {e['eta_days']:.0f} days). Planned completion: {e['planned']}. Delay against plan: {e['delay_days']} days.")
    if p["type"] == "road":
        lines.append("Layer progress: " + ", ".join(f"{LAYER_LABEL[k]} {v * 100:.0f}%" for k, v in p["layers"].items()) + ".")
    else:
        lines.append("Stage progress: " + ", ".join(f"{k} {v * 100:.0f}%" for k, v in p["layers"].items()) + (f". Spans: {p['spans']}, length {p['length']} m." if p.get("spans") else "."))
    for i in p["issues"]:
        lines.append(f"ISSUE ({i['status']}, {i['type']}, {i['category']}, {i['layer']}): {i['title']}. Since {i['since']}, impact {i['impact_days']} days" + (f", expected to clear {i['clears']}." if i.get("clears") else "."))
    if p["crews"]:
        lines.append("Crews on site: " + "; ".join(f"{c['crew']} ({c['workers']} workers; {', '.join(c['machines'])})" for c in p["crews"]) + ".")
    elif p["progress"] < 0.999:
        lines.append("No crew deployed on this part right now.")
    return "\n".join(lines)


def corridor_facts(cid: str, parts: list[dict]) -> str:
    sim = HUB.get(cid)
    st = sim.state(detail=True)
    meta = next((c for c in list_corridors() if c["id"] == cid), {})
    stopped = [p for p in parts if status_of(p) == "work stopped"]
    delayed = [p for p in parts if p["progress"] < 0.999 and p["eta"].get("delay_days", 0) > 14]
    active = [p for p in parts if status_of(p) == "in progress"]
    lines = [f"CORRIDOR {meta.get('name', cid)} ({meta.get('ref', '')}, {meta.get('state', '')}, {meta.get('lanes', '')}). Data is a simulated AI-MC feed.",
             f"As of {st['date']} (day {st['day']:.0f} of {st['programme_days']}): physical progress {st['physical'] * 100:.1f}% against planned {st['planned'] * 100:.1f}%; road {st['road'] * 100:.1f}%, structures {st['structures'] * 100:.1f}%.",
             f"Scheduled completion: {st['completion']}. Weather: {st['weather']}. Workers on site {st['workers_on_site']}, machines {st['machines_on_site']}, active fronts {st['active_fronts']}.",
             f"Parts: {len(parts)} total; {sum(1 for p in parts if p['progress'] >= 0.999)} complete, {len(active)} in progress, {len(stopped)} with work stopped, {len(delayed)} delayed by more than 14 days.",
             f"Open issues: {st['issues_open']}."]
    for p in stopped[:6]:
        i = next(i for i in p["issues"] if i["status"] == "open" and i["type"] == "stoppage")
        lines.append(f"STOPPED {p['code']} ({p['name']}, {fmt(p['from'])}): {i['title']} (since {i['since']}, clears {i.get('clears', '?')}).")
    for p in sorted(delayed, key=lambda p: -p["eta"]["delay_days"])[:5]:
        lines.append(f"DELAYED {p['code']}: {p['eta']['delay_days']} days behind, now at {p['stage']}, expected {p['eta']['eta']}.")
    for p in [p for p in parts if any(i['type'] == 'ncr' for i in p['issues'])][:4]:
        i = next(i for i in p["issues"] if i["type"] == "ncr")
        lines.append(f"QUALITY {p['code']}: {i['title']}.")
    return "\n".join(lines)


def portfolio_facts() -> str:
    rows = HUB.portfolio()
    return "ALL CORRIDORS (simulated feed): " + "; ".join(f"{r['name']} ({r['id']}): {r['physical'] * 100:.0f}% done vs {r['planned'] * 100:.0f}% planned, {r.get('issues_open', 0)} open issues" for r in rows) + "."


def review_facts(text: str) -> str:
    try:
        from .main import get_review  # late import, avoids a cycle
        r = get_review()
    except Exception:
        return ""
    s = r["summary"]
    obs = r["observations"]
    t = text.lower()
    rank = {"Critical": 0, "Major": 1, "Minor": 2, "Advisory": 3}
    stop = {"what", "which", "show", "there", "their", "about", "findings", "finding", "review", "issues", "issue", "sabse", "bade", "badi", "kya", "hain",
            "main", "biggest", "major", "critical", "problems", "problem", "mein", "this", "that", "with", "from"}
    words = [w for w in re.findall(r"[a-z]{4,}", t) if w not in stop]
    def score(o):
        hay = (o["title"] + " " + o["rule_title"] + " " + o.get("area", "")).lower()
        return (-sum(w in hay for w in words), rank.get(o["severity_final"], 4))
    pick = sorted(obs, key=score)[:6] if words else sorted(obs, key=lambda o: rank.get(o["severity_final"], 4))[:6]
    lines = [f"DPR REVIEW of NH-753B (machine-generated, awaiting officer test-check): {s['checks']} checks, {s['passed']} passed; findings by severity {s['by_severity']}; by area {s['by_area']}; {s['documents']} documents, {s['pages']} pages."]
    for o in pick:
        lines.append(f"FINDING {o['id']} [{o['severity_final']}] {o['title']} (rule {o['rule_id']}, chainage {fmt(o['ch_from']) if o['ch_from'] is not None else 'n/a'}): {o['observation'][:260]}")
    return "\n".join(lines)


def advisor_facts(cid: str, part: dict | None) -> str:
    from .advisor import AdvisorIn, advise, defaults
    d = defaults(cid, {"emb_height": part.get("emb_height"), "kind": part.get("kind"), "progress": part["progress"]} if part and part["type"] == "road" else None)
    r = advise(AdvisorIn(**d))
    dec = r["decision"]
    lines = [f"ADVISOR (decision-support model, indicative) for {part['code'] if part else cid}: {dec['headline']}. Confidence {dec['confidence']}.",
             "Reasons: " + " ".join(dec["reasons"])]
    for mtl in r["materials"]:
        lines.append(f"MATERIAL {mtl['item']}: {mtl['choice']} because {mtl['why']} ({mtl['clause']})")
    if r.get("design"):
        lines.append("Layers: " + ", ".join(f"{l['layer']} {l['mm']} mm" for l in r["design"]["layers"]) + ".")
    lines.append(f"Forecast: {r['prediction']['note']}")
    return "\n".join(lines)


WANTS = {
    "advisor": r"material|bitumen|binder|recommend|suggest|repair|overlay|maintenance|reconstruct|design|thickness|kaunsa|konsa|which mix|pmb|vg-?\d|सामग्री|मरम्मत|सुझाव",
    "review": r"dpr|finding|observation|review|rule|critical|major|clause|compliance|deviation|गलती|कमी",
    "issues": r"issue|problem|stopp|stopped|halt|delay|late|behind|ncr|quality|dikkat|samasya|ruk|rukа|der|देरी|समस्या|रुका",
    "portfolio": r"all (corridors|highways)|every corridor|portfolio|which (highways|corridors)|kaunsi (highways|sadak)|kis highway|sabhi|saare|sare|सभी|किन राजमार्ग",
}


def gather(question: str, ctx: dict) -> tuple[str, list[dict], dict]:
    cid = find_corridor(question, ctx.get("cid"))
    explicit_c = find_corridor(question, "§") != "§"
    parts = parts_of(cid)
    q = question.lower()
    explicit_p = find_part(question, parts, None)
    topic_issue = bool(re.search(TOPIC_Q, q)) and bool(re.search(GENERIC_ISSUE, q)) and not re.search(SITE_WORD, q) \
        and not re.search(re.sub(r"\|?(issue|problem|समस्या)", "", STATUS_STRONG), q)
    knowledge_only = (bool(re.search(EXPLAIN_Q, q)) and not re.search(STATUS_STRONG, q) or topic_issue) \
        and not explicit_p and not explicit_c and not re.search(WANTS["review"], q)
    review_q = bool(re.search(WANTS["review"], q)) and not explicit_p and not explicit_c
    site = not knowledge_only and not review_q and bool(explicit_p or explicit_c or re.search(STATUS_Q, q) or re.search(WANTS["issues"], q) or re.search(WANTS["advisor"], q))
    part = explicit_p or (find_part(question, parts, ctx.get("pid")) if site else None)
    blocks, sources = [], []
    if part:
        blocks.append(part_facts(part))
        sources.append({"type": "part", "label": part["code"], "cid": cid, "pid": part["code"]})
    if site and (not part or re.search(WANTS["issues"], q) or re.search(r"corridor|highway|overall|total|कॉरिडोर|हाईवे|राजमार्ग", q)):
        blocks.append(corridor_facts(cid, parts))
        sources.append({"type": "corridor", "label": cid.upper(), "cid": cid})
    if re.search(WANTS["portfolio"], q):
        blocks.append(portfolio_facts())
    if re.search(WANTS["review"], q):
        rf = review_facts(question)
        if rf:
            blocks.append(rf)
            sources.append({"type": "review", "label": "DPR review"})
    if site and re.search(WANTS["advisor"], q):
        blocks.append(advisor_facts(cid, part))
        sources.append({"type": "advisor", "label": "Advisor", "cid": cid, "pid": part["code"] if part else None})
    hits = kb().search(question, 2 if not site else 3)
    for h in hits:
        sources.append({"type": "kb", "label": h.get("source") or h["title"][:40]})
    knowledge = "\n".join(f"- {h['title']}: {h['text']}" for h in hits)
    return "\n\n".join(blocks), sources, {"cid": cid, "part": part, "parts": parts, "knowledge": knowledge, "hits": hits, "site": site, "knowledge_only": knowledge_only}


# ------------------------------------------------------------------------------------ direct answers
# Status, finish-date and issue questions are answered by composing sentences straight from the feed, in the user's
# language, so codes, percentages and dates are exact. The language model handles explanations and knowledge.
MONTHS = ["Jan", "Feb", "Mar", "Apr", "May", "Jun", "Jul", "Aug", "Sep", "Oct", "Nov", "Dec"]
TOPIC_Q = (r"soil|mitti|मिट्टी|pavement|पेवमेंट|bitumen|डामर|बिटुमेन|concrete|कंक्रीट|cement|सीमेंट|embankment|तटबंध|culvert|पुलिया|drain|नाली|निकासी|"
           r"layer|परत|material|सामग्री|pmb|\bgsb\b|\bwmm\b|\bdbm\b|\bbc\b|geosynthetic|geogrid|overlay|pothole|gaddh|गड्ढ|crack|darar|दरार|rutting|monsoon|barish|बारिश|"
           r"fly ash|recycl|whitetopping|retaining wall|bearing|expansion joint|camber|superelevation|crash barrier|subgrade|cbr")
GENERIC_ISSUE = r"\b(problem|problems|issue|issues|dikkat|dikkate|samasya|challenge|challenges|risk|risks)\b|समस्या|दिक्कत|चुनौती"
SITE_WORD = r"\bthis (road|part|corridor|project|stretch|site)\b|\bis (road|part|corridor|project|site)\b|\byahan\b|\byaha\b|\bhere\b|यहाँ|यहां|इस (सड़क|हिस्से|प्रोजेक्ट|कॉरिडोर)"
STATUS_Q = (r"status|progress|kab\b|kab tak|when (will|is|does|would)\b.*(finish|complet|done|ready|open)|finish|complet|eta|how much|kitna|kitne|haal|kya chal|ruk|stopp|stopped|halt|delay|late|behind|"
            r"issue|problem|dikkat|samasya|open|kaam|स्थिति|कब|पूरा|रुका|देरी|समस्या|प्रगति|काम")
STATUS_STRONG = r"status|progress|kab tak|when (will|is|does|would)\b.*(finish|complet|done|ready|open)|finish|complet|eta|delay|late|behind|stopp|halt|ruk|issue|problem|स्थिति|कब|पूरा|रुका|देरी|समस्या|प्रगति"
EXPLAIN_Q = r"\bwhat is\b|\bwhat are\b|\bwhen should\b|\bwhy (is|are|do|does|should)\b|\bdifference\b|\bfark\b|\bantar\b|\bexplain|\bmeaning|\bdefine|\bkya hota|\bkya hai .*(code|irc)|\bhow (to|do|does)|\bkaise\b|मतलब|क्या होता|कैसे"


def dfmt(iso: str | None) -> str:
    if not iso:
        return "?"
    y, m, d = iso.split("-")
    return f"{int(d)} {MONTHS[int(m) - 1]} {y}"


def dur(days: float, lang: str) -> str:
    d = max(0.0, float(days))
    if d < 45:
        n, u = round(d), {"en": "days", "hinglish": "din", "hi": "दिन"}
    elif d < 550:
        n, u = round(d / 30.4), {"en": "months", "hinglish": "mahine", "hi": "महीने"}
    else:
        n, u = round(d / 365, 1), {"en": "years", "hinglish": "saal", "hi": "साल"}
    return f"{n} {u[lang]}"


def compose_part(p: dict, lang: str) -> str:
    st, e, pc = status_of(p), p["eta"], round(p["progress"] * 100)
    code, name, rng = p["code"], p["name"], f"{fmt(p['from'])} to {fmt(p['to'])}"
    stop = next((i for i in p["issues"] if i["type"] == "stoppage" and i["status"] == "open"), None)
    ncrs = [i for i in p["issues"] if i["type"] == "ncr" and i["status"] == "open"]
    delay = int(e.get("delay_days") or 0)
    eta, planned, left = dfmt(e.get("eta")), dfmt(e.get("planned")), dur(e.get("eta_days") or 0, lang)
    crews = sum(c["workers"] for c in p["crews"])
    L: list[str] = []
    if lang == "hinglish":
        if st == "complete":
            L.append(f"**{code}** ({name}, {rng}) ka kaam poora ho chuka hai: saari layers complete hain.")
        else:
            if stop:
                L.append(f"**{code}** ({name}) pe kaam ruka hua hai: {stop['title']} ({dfmt(stop['since'])} se)." + (f" {dfmt(stop.get('clears'))} tak clear hone ki ummeed hai." if stop.get("clears") else ""))
                L.append(f"Abhi tak {pc}% kaam hua hai, {p['stage']} stage pe.")
            elif st == "not started":
                L.append(f"**{code}** ({name}, {rng}) ka kaam abhi shuru nahi hua hai." + (f" Shuru hone ki tareekh {dfmt(e.get('start'))} hai." if e.get("start") else ""))
            else:
                L.append(f"**{code}** ({name}) ka {pc}% kaam ho gaya hai, abhi **{p['stage']}** chal raha hai" + (f" ({crews} workers site pe)." if crews else "."))
            L.append(f"Poora hone ka anumaan **{eta}** hai (lagbhag {left} mein). " + (f"Ye plan ({planned}) se **{delay} din peeche** hai." if delay > 0 else "Ye plan ke hisaab se chal raha hai."))
        for i in ncrs:
            L.append(f"Quality NCR open: {i['title']}.")
        L.append("_(Simulated AI-MC feed)_")
    elif lang == "hi":
        if st == "complete":
            L.append(f"**{code}** ({name}, {rng}) का काम पूरा हो चुका है: सभी परतें पूरी हैं।")
        else:
            if stop:
                L.append(f"**{code}** ({name}) पर काम रुका हुआ है: {stop['title']} ({dfmt(stop['since'])} से)।" + (f" {dfmt(stop.get('clears'))} तक हल होने की उम्मीद है।" if stop.get("clears") else ""))
                L.append(f"अब तक {pc}% काम हुआ है, {p['stage']} चरण पर।")
            elif st == "not started":
                L.append(f"**{code}** ({name}, {rng}) का काम अभी शुरू नहीं हुआ है।" + (f" शुरू होने की तारीख {dfmt(e.get('start'))} है।" if e.get("start") else ""))
            else:
                L.append(f"**{code}** ({name}) का {pc}% काम हो गया है, अभी **{p['stage']}** चल रहा है" + (f" (साइट पर {crews} कर्मी)।" if crews else "।"))
            L.append(f"पूरा होने का अनुमान **{eta}** है (लगभग {left} में)। " + (f"यह योजना ({planned}) से **{delay} दिन पीछे** है।" if delay > 0 else "यह योजना के अनुसार चल रहा है।"))
        for i in ncrs:
            L.append(f"गुणवत्ता NCR खुला है: {i['title']}।")
        L.append("_(सिम्युलेटेड AI-MC फ़ीड)_")
    else:
        if st == "complete":
            L.append(f"**{code}** ({name}, {rng}) is complete: every layer is done.")
        else:
            if stop:
                L.append(f"Work on **{code}** ({name}) is stopped: {stop['title']} (since {dfmt(stop['since'])})." + (f" Expected to clear by {dfmt(stop.get('clears'))}." if stop.get("clears") else ""))
                L.append(f"It is {pc}% done, at the {p['stage']} stage.")
            elif st == "not started":
                L.append(f"**{code}** ({name}, {rng}) has not started yet." + (f" Planned start {dfmt(e.get('start'))}." if e.get("start") else ""))
            else:
                L.append(f"**{code}** ({name}) is {pc}% done; **{p['stage']}** is under way" + (f" with {crews} workers on site." if crews else "."))
            L.append(f"Expected completion **{eta}** (in about {left}). " + (f"That is **{delay} days behind** the plan ({planned})." if delay > 0 else "That is on plan."))
        for i in ncrs:
            L.append(f"Open quality NCR: {i['title']}.")
        L.append("_(Simulated AI-MC feed)_")
    return "\n".join(L)


def compose_corridor(cid: str, parts: list[dict], lang: str) -> str:
    st = HUB.get(cid).state(detail=True)
    meta = next((c for c in list_corridors() if c["id"] == cid), {})
    ref = meta.get("ref") or cid.upper()
    stopped = [p for p in parts if status_of(p) == "work stopped"]
    delayed = sorted([p for p in parts if p["progress"] < 0.999 and (p["eta"].get("delay_days") or 0) > 14], key=lambda p: -p["eta"]["delay_days"])
    ncr = [p for p in parts if any(i["type"] == "ncr" and i["status"] == "open" for i in p["issues"])]
    ph, pl, done = st["physical"] * 100, st["planned"] * 100, sum(1 for p in parts if p["progress"] >= 0.999)
    def why(p):
        return next(i for i in p["issues"] if i["type"] == "stoppage" and i["status"] == "open")["title"]
    L: list[str] = []
    if lang == "hinglish":
        L.append(f"**{ref}** ({meta.get('name', '')}): {ph:.1f}% kaam hua hai, plan {pl:.1f}% tha. Scheduled completion **{dfmt(st['completion'])}**.")
        L.append(f"{len(parts)} parts mein se {done} complete, {len(stopped)} pe kaam ruka hua, {len(delayed)} parts 14 din se zyada late. Open issues: **{st['issues_open']}**.")
        if stopped:
            L.append("Kaam ruka hua:")
            L += [f"- [{p['code']}](/part/{cid}/{p['code']}) ({fmt(p['from'])}): {why(p)}" for p in stopped[:5]]
        if delayed:
            L.append("Sabse zyada delay: " + ", ".join(f"[{p['code']}](/part/{cid}/{p['code']}) ({p['eta']['delay_days']} din)" for p in delayed[:4]) + ".")
        if ncr:
            L.append("Quality NCR: " + ", ".join(f"[{p['code']}](/part/{cid}/{p['code']})" for p in ncr[:4]) + ".")
        L.append("_(Simulated AI-MC feed)_")
    elif lang == "hi":
        L.append(f"**{ref}** ({meta.get('name', '')}): {ph:.1f}% काम हुआ है, योजना {pl:.1f}% की थी। निर्धारित पूर्णता **{dfmt(st['completion'])}**।")
        L.append(f"{len(parts)} हिस्सों में से {done} पूरे, {len(stopped)} पर काम रुका, {len(delayed)} हिस्से 14 दिन से अधिक देरी में। खुली समस्याएँ: **{st['issues_open']}**।")
        if stopped:
            L.append("काम रुका हुआ:")
            L += [f"- [{p['code']}](/part/{cid}/{p['code']}) ({fmt(p['from'])}): {why(p)}" for p in stopped[:5]]
        if delayed:
            L.append("सबसे अधिक देरी: " + ", ".join(f"[{p['code']}](/part/{cid}/{p['code']}) ({p['eta']['delay_days']} दिन)" for p in delayed[:4]) + "।")
        if ncr:
            L.append("गुणवत्ता NCR: " + ", ".join(f"[{p['code']}](/part/{cid}/{p['code']})" for p in ncr[:4]) + "।")
        L.append("_(सिम्युलेटेड AI-MC फ़ीड)_")
    else:
        L.append(f"**{ref}** ({meta.get('name', '')}) is {ph:.1f}% built against {pl:.1f}% planned. Scheduled completion **{dfmt(st['completion'])}**.")
        L.append(f"Of {len(parts)} parts, {done} are complete, {len(stopped)} have work stopped and {len(delayed)} are more than 14 days late. Open issues: **{st['issues_open']}**.")
        if stopped:
            L.append("Work stopped:")
            L += [f"- [{p['code']}](/part/{cid}/{p['code']}) ({fmt(p['from'])}): {why(p)}" for p in stopped[:5]]
        if delayed:
            L.append("Furthest behind: " + ", ".join(f"[{p['code']}](/part/{cid}/{p['code']}) ({p['eta']['delay_days']} days)" for p in delayed[:4]) + ".")
        if ncr:
            L.append("Open quality NCRs: " + ", ".join(f"[{p['code']}](/part/{cid}/{p['code']})" for p in ncr[:4]) + ".")
        L.append("_(Simulated AI-MC feed)_")
    return "\n".join(L)


def compose_portfolio(lang: str) -> str:
    rows = []
    for c in list_corridors():
        ps = parts_of(c["id"])
        stopped = [f"[{p['code']}](/part/{c['id']}/{p['code']})" for p in ps if status_of(p) == "work stopped"]
        st = HUB.get(c["id"]).state(detail=False)
        rows.append((c, st, stopped))
    rows.sort(key=lambda r: -len(r[2]))
    head = {"en": "Across all corridors (simulated feed):", "hinglish": "Saare corridors ka haal (simulated feed):", "hi": "सभी कॉरिडोर की स्थिति (सिम्युलेटेड फ़ीड):"}[lang]
    word = {"en": ("built", "work stopped at", "no stoppage"), "hinglish": ("kaam hua", "kaam ruka:", "koi rukawat nahi"), "hi": ("काम हुआ", "काम रुका:", "कोई रुकावट नहीं")}[lang]
    L = [head]
    for c, st, stopped in rows:
        L.append(f"- **{c.get('ref', c['id'])}** {c.get('name', '')}: {st['physical'] * 100:.0f}% {word[0]}; " + (f"{word[1]} {', '.join(stopped[:4])}" + (f" +{len(stopped) - 4}" if len(stopped) > 4 else "") if stopped else word[2]))
    return "\n".join(L)


def compose_advisor(cid: str, part: dict | None, lang: str) -> str:
    from .advisor import AdvisorIn, advise, defaults
    d = defaults(cid, {"emb_height": part.get("emb_height"), "kind": part.get("kind"), "progress": part["progress"]} if part and part["type"] == "road" else None)
    r = advise(AdvisorIn(**d))
    dec, where = r["decision"], (part["code"] if part else (next((c.get("ref") for c in list_corridors() if c["id"] == cid), cid)))
    head = {"en": f"Advisor recommendation for **{where}**:", "hinglish": f"**{where}** ke liye Advisor ki salah:", "hi": f"**{where}** के लिए सलाहकार की सिफ़ारिश:"}[lang]
    why = {"en": "Materials and why:", "hinglish": "Materials aur kyun:", "hi": "सामग्री और कारण:"}[lang]
    tail = {"en": "Indicative, from the corridor's climate and traffic. Open the Advisor to change soil, traffic or condition inputs.",
            "hinglish": "Ye corridor ke climate aur traffic se nikala gaya indicative result hai. Soil, traffic ya condition badalne ke liye Advisor kholiye.",
            "hi": "यह कॉरिडोर की जलवायु और यातायात पर आधारित सांकेतिक परिणाम है। मिट्टी, यातायात या स्थिति बदलने के लिए सलाहकार खोलें।"}[lang]
    L = [head, f"**{dec['headline']}**"]
    L += [f"- {x}" for x in dec["reasons"][:3]]
    L.append(why)
    L += [f"- **{m['item']}: {m['choice']}**. {m['why']} ({m['clause']})" for m in r["materials"][:5]]
    L.append(f"_{tail}_")
    return "\n".join(L)


def compose_review(question: str, lang: str) -> str | None:
    try:
        from .main import get_review
        r = get_review()
    except Exception:
        return None
    s, obs = r["summary"], r["observations"]
    if not s.get("checks"):
        return {"en": "The DPR review has not run on this computer: the sample DPR is not present. Place it under `dpr-samples/extracted/` and restart the backend.",
                "hinglish": "Is computer pe DPR review nahi chala: sample DPR maujood nahi hai. Use `dpr-samples/extracted/` mein rakhkar backend restart karein.",
                "hi": "इस कंप्यूटर पर DPR review नहीं चला: सैंपल DPR मौजूद नहीं है। उसे `dpr-samples/extracted/` में रखकर backend फिर से चालू करें।"}[lang]
    rank = {"Critical": 0, "Major": 1, "Minor": 2, "Advisory": 3}
    t = question.lower()
    area = next((a for a, k in (("technical", r"technical|geometr|pavement|radius|curve|design"), ("cost", r"cost|boq|estimate|rate|kharcha|लागत"),
                                  ("schedule", r"schedule|chainage|tcs|slip|service road"), ("completeness", r"complete|missing|document|annex|गायब")) if re.search(k, t)), None)
    pick = sorted([o for o in obs if not area or o.get("area") == area], key=lambda o: rank.get(o["severity_final"], 4))[:5]
    sev = s["by_severity"]
    head = {"en": f"The DPR review ran {s['checks']} checks across {s['documents']} documents: **{sev.get('Critical', 0)} critical**, {sev.get('Major', 0)} major, {sev.get('Minor', 0)} minor and {sev.get('Advisory', 0)} advisory findings" + (f" (showing {area})" if area else "") + ". The most serious:",
            "hinglish": f"DPR review mein {s['documents']} documents pe {s['checks']} checks chale: **{sev.get('Critical', 0)} critical**, {sev.get('Major', 0)} major, {sev.get('Minor', 0)} minor aur {sev.get('Advisory', 0)} advisory findings" + (f" ({area})" if area else "") + ". Sabse gambhir:",
            "hi": f"डीपीआर समीक्षा में {s['documents']} दस्तावेज़ों पर {s['checks']} जाँचें हुईं: **{sev.get('Critical', 0)} गंभीर**, {sev.get('Major', 0)} बड़ी, {sev.get('Minor', 0)} छोटी और {sev.get('Advisory', 0)} सलाह-स्तर की कमियाँ" + (f" ({area})" if area else "") + "। सबसे गंभीर:"}[lang]
    L = [head] + [f"- **{o['severity_final']}** · {o['title']}" + (f" ({fmt(o['ch_from'])})" if o.get("ch_from") is not None and fmt(o['ch_from']) not in o['title'] else "") + f". Rule {o['rule_id']}." for o in pick]
    L.append({"en": "_Machine findings, awaiting the officer's test-check. Open Observations to accept or reject each one._",
              "hinglish": "_Ye machine findings hain, officer ka test-check baaki hai. Har finding accept/reject karne ke liye Observations kholiye._",
              "hi": "_ये मशीन द्वारा पाई गई कमियाँ हैं, अधिकारी की जाँच बाकी है। हर कमी स्वीकार/अस्वीकार करने के लिए Observations खोलें।_"}[lang])
    return "\n".join(L)


def direct(question: str, lang: str, ctx_info: dict) -> str | None:
    q = question.lower()
    if re.search(WANTS["review"], q) and not re.search(r"\bwhat is (a|an)\b|\bwhat does .* mean|\bmeaning\b|\bdefine\b|kya hota|मतलब", q):
        return compose_review(question, lang)
    if ctx_info.get("knowledge_only"):
        return None
    if re.search(WANTS["advisor"], q) and not re.search(EXPLAIN_Q, q):
        return compose_advisor(ctx_info["cid"], ctx_info.get("part"), lang)
    if not re.search(STATUS_Q, q):
        return None
    if re.search(WANTS["portfolio"], q):
        return compose_portfolio(lang)
    if ctx_info.get("part"):
        return compose_part(ctx_info["part"], lang)
    return compose_corridor(ctx_info["cid"], ctx_info["parts"], lang)


# ------------------------------------------------------------------------------------ answer
LANG_RULE = {
    "en": "Answer in clear English.",
    "hi": "उत्तर केवल हिन्दी (देवनागरी) में दें। तकनीकी शब्द जैसे BC, DBM, WMM, IRC अंग्रेज़ी में रख सकते हैं।",
    "hinglish": "Answer in Hinglish: Hindi written in Roman script mixed naturally with English technical words, exactly like the user writes (style only: 'Is layer ko achhi tarah compact karna zaroori hai, warna rutting aa sakti hai.'). Never use Devanagari script in a Hinglish answer. Never copy this style example as content.",
}


def system_prompt(lang: str) -> str:
    return ("You are PRAMAAN Sahayak, the assistant of the PRAMAAN DPR appraisal and highway digital-twin tool for NHAI engineers. "
            "Use ONLY the FACTS and KNOWLEDGE given in the user message. Copy numbers, dates, codes and chainages exactly. "
            "If the answer is not in them, say you do not have that information and suggest where in PRAMAAN to look. Never invent data. "
            "Progress and site data are a simulated AI-MC feed; say so when giving site status. "
            "Answer the QUESTION directly in 2 to 5 short sentences, based on the most relevant KNOWLEDGE entry; keep its numbers and clause references exactly. Do not list unrelated facts and do not repeat yourself. "
            + LANG_RULE[lang])


def fallback(lang: str, facts: str, extra: dict) -> str:
    if facts:
        head = {"en": "Here is what the twin shows (simulated feed):", "hinglish": "Twin ke hisaab se (simulated feed):", "hi": "डिजिटल ट्विन के अनुसार (सिम्युलेटेड फ़ीड):"}[lang]
        return head + "\n" + "\n".join("• " + l for l in facts.split("\n")[:8] if l.strip())
    if extra["hits"]:
        h = extra["hits"][0]
        head = {"en": "From the knowledge base:", "hinglish": "Knowledge base se:", "hi": "ज्ञान आधार से:"}[lang]
        return f"{head}\n{h['title']}: {h['text']}"
    return {"en": "I don't have information on that yet.", "hinglish": "Iske baare mein abhi mere paas jaankari nahi hai.", "hi": "इसके बारे में अभी मेरे पास जानकारी नहीं है।"}[lang]


GLOSS = {"kya": "what", "kyun": "why", "kyon": "why", "kaise": "how", "kaisa": "how", "kab": "when", "kahan": "where", "kaun": "who", "kaunsa": "which", "konsa": "which",
         "kaunsi": "which", "kitna": "how much", "kitne": "how many", "fark": "difference", "antar": "difference", "mein": "in", "me": "in", "aur": "and", "ya": "or",
         "hai": "is", "hain": "are", "hota": "happens", "hoti": "happens", "hote": "happen", "banate": "build", "banana": "build", "banaye": "build", "lagta": "is needed",
         "chahiye": "should", "sahi": "right", "rahega": "will be", "ke": "of", "ka": "of", "ki": "of", "liye": "for", "pe": "on", "par": "on", "se": "from", "tak": "until",
         "kaam": "work", "sadak": "road", "mitti": "soil", "paani": "water", "barish": "rain", "garmi": "heat", "zyada": "more", "kam": "less", "accha": "good",
         "kharab": "bad", "toota": "broken", "gaddha": "pothole", "gaddhe": "potholes", "matlab": "meaning", "batao": "tell", "bataiye": "tell", "samjhao": "explain",
         "nahi": "not", "kyu": "why", "jab": "when", "agar": "if", "toh": "then", "bhi": "also", "sabse": "most", "bada": "big", "bade": "big", "naya": "new", "purana": "old"}


def gloss(q: str) -> str:
    return " ".join(GLOSS.get(w.lower(), w) for w in re.findall(r"[\w:+.-]+|[?]", q))


def answer(messages: list[dict], ctx: dict) -> Iterator[dict]:
    question = messages[-1]["content"].strip()
    lang = ctx.get("lang") or detect_lang(question)
    facts, sources, extra = gather(question, ctx)
    d = direct(question, lang, extra)
    if d:
        sources = [x for x in sources if x["type"] != "kb"]
        if re.search(WANTS["portfolio"], question.lower()):
            sources = [x for x in sources if x["type"] != "corridor"]
    yield {"type": "meta", "lang": lang, "sources": sources, "model": MODEL}
    if d:
        for chunk in re.findall(r"\S+\s*", d):
            yield {"type": "token", "t": chunk}
        yield {"type": "note", "t": "Answered straight from the live data."}
        yield {"type": "done"}
        return
    meaning = f"\nQUESTION MEANING (word-by-word English gloss): {gloss(question)}" if lang == "hinglish" else ""
    # local models up to 7B write unreliable Hindi prose, so Hindi explanations are given in English
    hi_en = lang == "hi" and (extra.get("knowledge_only") or not facts)
    if hi_en:
        yield {"type": "token", "t": "संदर्भ के अनुसार उत्तर (अंग्रेज़ी में):\n"}
    tail = {"en": "Reply in English.", "hinglish": "Reply in Hinglish: Hindi words in Roman (English) letters, no Devanagari.", "hi": "उत्तर सरल हिन्दी (देवनागरी) में दें।"}[lang]
    if hi_en:
        meaning = f"\nQUESTION MEANING (English keywords): {expand_terms(question)}"
        tail = "Write the whole answer in English (Latin script) only. Do not write any Hindi or Devanagari."
    if extra.get("knowledge_only") or not facts:
        user = f"REFERENCE:\n{extra['knowledge'] or '(none)'}\n\nQUESTION: {question}{meaning}\n\nAnswer the question using the REFERENCE. {tail}"
    else:
        user = f"FACTS (live, exact):\n{facts}\n\nREFERENCE:\n{extra['knowledge'] or '(none)'}\n\nQUESTION: {question}{meaning}\n\n{tail}"
    history = [{"role": m["role"], "content": m["content"][:600]} for m in messages[-7:-1] if m["role"] in ("user", "assistant")]
    try:
        r = requests.post(f"{OLLAMA}/api/chat", stream=True, timeout=(3, 300), json={
            "model": MODEL, "stream": True, "keep_alive": "30m",
            "options": {"temperature": 0.2, "num_ctx": 4096, "num_predict": 300, "repeat_penalty": 1.15},
            "messages": [{"role": "system", "content": system_prompt("en" if hi_en else lang) + (" The user writes in Hindi but this answer must be in English only." if hi_en else "")}, *history, {"role": "user", "content": user}],
        })
        r.raise_for_status()
        for line in r.iter_lines():
            if not line:
                continue
            d = json.loads(line)
            t = d.get("message", {}).get("content", "")
            if t:
                yield {"type": "token", "t": t}
            if d.get("done"):
                break
        if hi_en:
            yield {"type": "note", "t": "The local model cannot yet write reliable Hindi explanations, so this one is in English. Site, status and review answers are always in Hindi."}
    except Exception:
        yield {"type": "token", "t": fallback(lang, facts, extra)}
        yield {"type": "note", "t": "Local model not reachable; answered directly from the data."}
    yield {"type": "done"}


def warm():
    """load the model and the index in the background so the first question is quick"""
    def go():
        kb()
        try:
            requests.post(f"{OLLAMA}/api/generate", json={"model": MODEL, "prompt": "ok", "keep_alive": "30m", "options": {"num_predict": 1}}, timeout=120)
        except Exception:
            pass
    threading.Thread(target=go, daemon=True).start()


def health() -> dict:
    try:
        tags = requests.get(f"{OLLAMA}/api/tags", timeout=2).json()
        names = [m["name"] for m in tags.get("models", [])]
        return {"llm": MODEL in names or any(n.startswith(MODEL) for n in names), "model": MODEL, "embeddings": bool(kb().vecs), "docs": len(kb().docs)}
    except Exception:
        return {"llm": False, "model": MODEL, "embeddings": False, "docs": len(kb().docs)}
