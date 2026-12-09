"""Speech to text on this machine, for asking questions by voice in English or Hindi.

faster-whisper (MIT) running OpenAI's Whisper "base" weights (MIT), converted by Systran. The weights sit in
data/models/whisper-base; nothing is downloaded at run time and no audio leaves the machine. Fetch them once with
    python -c "from huggingface_hub import snapshot_download as s; s('Systran/faster-whisper-base', local_dir='data/models/whisper-base')"
"""
from __future__ import annotations

import io
import threading
import time

from .config import DATA

MODEL_DIR = DATA / "models" / "whisper-base"
MAX_BYTES = 8_000_000            # about 4 minutes of browser audio
_model = None
_lock = threading.Lock()


def available() -> bool:
    try:
        import faster_whisper  # noqa: F401
    except ImportError:
        return False
    return (MODEL_DIR / "model.bin").exists()


def _load():
    global _model
    with _lock:
        if _model is None:
            from faster_whisper import WhisperModel
            _model = WhisperModel(str(MODEL_DIR), device="cpu", compute_type="int8", local_files_only=True)
    return _model


def decode(audio: bytes):
    """any browser recording (webm/opus, ogg, mp4, wav) to 16 kHz mono float32"""
    import av
    import numpy as np
    out = []
    with av.open(io.BytesIO(audio), mode="r") as c:
        rs = av.AudioResampler(format="s16", layout="mono", rate=16000)
        for frame in c.decode(audio=0):
            for f in rs.resample(frame):
                out.append(f.to_ndarray().reshape(-1))
        for f in rs.resample(None):
            out.append(f.to_ndarray().reshape(-1))
    if not out:
        raise ValueError("The recording has no sound.")
    return np.concatenate(out).astype(np.float32) / 32768.0


def transcribe(audio: bytes, lang: str | None = None) -> dict:
    """text from a recording; lang is 'en', 'hi' or None to let the model decide"""
    if not audio:
        raise ValueError("The recording is empty.")
    if len(audio) > MAX_BYTES:
        raise ValueError("The recording is too long. Keep a question under a few minutes.")
    if lang not in (None, "en", "hi"):
        raise ValueError("lang is en or hi")
    t = time.time()
    segs, info = _load().transcribe(decode(audio), language=lang, beam_size=1, vad_filter=True, condition_on_previous_text=False)
    text = " ".join(s.text.strip() for s in segs).strip()
    return {"text": text, "language": info.language, "language_probability": round(info.language_probability, 3),
            "seconds": round(info.duration, 1), "took": round(time.time() - t, 2), "model": "whisper-base (local)"}
