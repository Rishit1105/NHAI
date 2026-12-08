import socket

import pytest
import requests

from app import chat, privacy


@pytest.fixture
def locked():
    privacy.lock()
    yield
    privacy.unlock()


def test_lock_blocks_names_and_addresses(locked):
    with pytest.raises(privacy.Offline):
        socket.create_connection(("192.0.2.1", 80), timeout=1)
    with pytest.raises(requests.RequestException):
        requests.get("http://example.invalid", timeout=1)
    with socket.socket(socket.AF_INET, socket.SOCK_DGRAM) as s, pytest.raises(privacy.Offline):
        s.sendto(b"x", ("192.0.2.1", 9))


def test_this_machine_stays_reachable(locked):
    with socket.socket() as srv:
        srv.bind(("127.0.0.1", 0))
        srv.listen()
        socket.create_connection(srv.getsockname(), timeout=2).close()


def test_only_the_tile_proxy_is_let_through(locked):
    with privacy.tile_request():
        privacy._check("192.0.2.1")
    with pytest.raises(privacy.Offline):
        privacy._check("192.0.2.1")


def test_badge_follows_the_lock(monkeypatch):
    assert not privacy.status()["sealed"]
    privacy.lock()
    try:
        assert privacy.status()["offline"]
        monkeypatch.setattr(chat, "OLLAMA", "http://192.0.2.1:11434")
        assert not privacy.status()["sealed"]
    finally:
        privacy.unlock()
    assert not privacy.locked()


def test_hosted_chat_model_is_not_used(monkeypatch):
    monkeypatch.setenv("PRAMAAN_CHAT_MODEL", "big-model:cloud")
    assert not chat.pick_model().endswith("cloud")
