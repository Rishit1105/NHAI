"""The one door to a language model. DPR content may only go to a model running on this machine."""
from __future__ import annotations

import os
from urllib.parse import urlparse

import requests

DEFAULT = "http://localhost:11434"
# Apache-2.0 sizes only; qwen2.5:3b is under a research licence
PREFERRED = ("qwen2.5:7b", "qwen2.5:1.5b", "qwen2.5-coder:1.5b")
SUGGEST = "qwen2.5:1.5b"

http = requests.Session()
http.trust_env = False          # a proxy set in the environment would carry the text off this machine


class NotLocal(RuntimeError):
    pass


def is_local(url: str) -> bool:
    return urlparse(url).hostname in ("localhost", "127.0.0.1", "::1")


def base() -> str:
    url = os.environ.get("OLLAMA_URL", DEFAULT).rstrip("/")
    if not is_local(url):
        raise NotLocal("OLLAMA_URL points to another machine. DPR text is only sent to a model on this one.")
    return url


def is_cloud(m: dict) -> bool:
    """Ollama can list hosted models beside local ones; text given to those leaves the machine"""
    return bool(m.get("remote_host") or m.get("remote_model")) or m.get("name", "").endswith("cloud")


def status() -> dict:
    """{ready, model, reason, command}: reason and command say what to do when a model is not ready"""
    try:
        r = http.get(f"{base()}/api/tags", timeout=2, allow_redirects=False)
        r.raise_for_status()
        names = [m["name"] for m in r.json().get("models", []) if not is_cloud(m)]
    except NotLocal as e:
        return {"ready": False, "model": None, "reason": str(e), "command": None}
    except Exception:
        return {"ready": False, "model": None, "reason": "Ollama is not running.", "command": "ollama serve"}
    want = os.environ.get("PRAMAAN_WRITER_MODEL")
    model = next((m for m in ((want,) if want else PREFERRED) if m in names), None)
    if model:
        return {"ready": True, "model": model, "reason": None, "command": None}
    return {"ready": False, "model": None, "reason": "No local writing model is installed.", "command": f"ollama pull {want if want and not want.endswith('cloud') else SUGGEST}"}


def ask(model: str, messages: list[dict], schema: dict, temperature: float = 0.0) -> str:
    r = http.post(f"{base()}/api/chat", timeout=(3, 240), allow_redirects=False, json={
        "model": model, "stream": False, "keep_alive": "5m", "format": schema, "messages": messages,
        "options": {"temperature": temperature, "seed": 7, "num_ctx": 2048, "num_predict": 320}})
    r.raise_for_status()
    return r.json()["message"]["content"]
