from pathlib import Path

import pytest
from fastapi.testclient import TestClient

from app import voice

CLIP = Path(__file__).parent / "data" / "voice_question.webm"     # macOS speech synthesis, made for this test


@pytest.mark.skipif(not voice.available(), reason="faster-whisper or the whisper-base model is not installed")
def test_spoken_question_to_text():
    r = voice.transcribe(CLIP.read_bytes(), "en")
    t = r["text"].lower()
    assert "minimum thickness" in t and "layer" in t and r["model"].endswith("(local)")


def test_bad_recordings():
    with pytest.raises(ValueError):
        voice.transcribe(b"")
    with pytest.raises(ValueError):
        voice.transcribe(b"x", "fr")
    from app.main import app
    c = TestClient(app)
    assert c.get("/api/voice").json()["local"] is True
    if voice.available():
        assert c.post("/api/voice", files={"file": ("a.webm", b"not audio", "audio/webm")}).status_code == 400
