import json
import sys
from pathlib import Path

import httpx
import pytest
from fastapi.testclient import TestClient
from keyring.errors import PasswordDeleteError

BACKEND_DIR = Path(__file__).resolve().parent.parent
if str(BACKEND_DIR) not in sys.path:
    sys.path.insert(0, str(BACKEND_DIR))

import database  # noqa: E402
import key_vault  # noqa: E402
import provider_client  # noqa: E402
from main import app  # noqa: E402


class FakeKeyring:
    """In-memory replacement for OS keyring used in tests."""

    def __init__(self) -> None:
        self._store: dict[tuple[str, str], str] = {}

    def get_password(self, service: str, username: str) -> str | None:
        return self._store.get((service, username))

    def set_password(self, service: str, username: str, password: str) -> None:
        self._store[(service, username)] = password

    def delete_password(self, service: str, username: str) -> None:
        key = (service, username)
        if key not in self._store:
            raise PasswordDeleteError("not found")
        del self._store[key]


@pytest.fixture()
def fake_keyring(monkeypatch):
    vault = FakeKeyring()
    monkeypatch.setattr(key_vault, "keyring", vault)
    return vault


@pytest.fixture()
def mock_http(monkeypatch):
    """Install a fake httpx.Client backed by a customizable handler."""
    state = {"handler": None, "requests": []}

    def default_handler(request: httpx.Request) -> httpx.Response:
        raise AssertionError(f"Unexpected HTTP call in test: {request.method} {request.url}")

    state["handler"] = default_handler

    def dispatch(request: httpx.Request) -> httpx.Response:
        state["requests"].append(request)
        return state["handler"](request)

    def fake_create_http_client(timeout: float = 30.0) -> httpx.Client:
        return httpx.Client(transport=httpx.MockTransport(dispatch), timeout=timeout)

    monkeypatch.setattr(provider_client, "create_http_client", fake_create_http_client)
    return state


@pytest.fixture()
def client(tmp_path, monkeypatch, fake_keyring, mock_http):
    test_db = tmp_path / "test_providers.db"
    monkeypatch.setattr(database, "DB_PATH", test_db)
    with TestClient(app) as test_client:
        yield test_client


def test_list_providers_and_base_urls(client):
    res = client.get("/providers")
    assert res.status_code == 200
    items = res.json()

    expected = {
        "gemini": ("https://generativelanguage.googleapis.com/v1beta/openai/", True),
        "groq": ("https://api.groq.com/openai/v1", True),
        "mistral": ("https://api.mistral.ai/v1", True),
        "openrouter": ("https://openrouter.ai/api/v1", True),
        "nvidia": ("https://integrate.api.nvidia.com/v1", True),
        "ollama": ("http://localhost:11434", False),
    }

    assert [item["id"] for item in items] == list(expected.keys())
    assert "openai" not in [item["id"] for item in items]
    for item in items:
        base_url, requires_key = expected[item["id"]]
        assert item["base_url"] == base_url
        assert item["requires_key"] is requires_key
        assert item["has_key"] is False


def test_save_and_remove_key_never_exposes_secret(client, fake_keyring):
    secret = "gsk_super_secret_test_key_12345"

    save_res = client.put("/providers/groq/key", json={"api_key": f"  {secret}  "})
    assert save_res.status_code == 200
    assert save_res.json() == {"provider": "groq", "has_key": True}
    assert secret not in save_res.text

    # Stored in fake keyring only, stripped of whitespace
    assert fake_keyring.get_password(key_vault.KEYRING_SERVICE, "groq") == secret

    # List reflects has_key=True without leaking the secret
    list_res = client.get("/providers")
    assert list_res.status_code == 200
    assert secret not in list_res.text
    groq_entry = next(p for p in list_res.json() if p["id"] == "groq")
    assert groq_entry["has_key"] is True

    # Delete removes the key
    del_res = client.delete("/providers/groq/key")
    assert del_res.status_code == 200
    assert del_res.json() == {"provider": "groq", "removed": True, "has_key": False}
    assert fake_keyring.get_password(key_vault.KEYRING_SERVICE, "groq") is None

    # Deleting again is safe and reports removed=False
    del_again = client.delete("/providers/groq/key")
    assert del_again.status_code == 200
    assert del_again.json() == {"provider": "groq", "removed": False, "has_key": False}


def test_key_validation_and_unknown_or_ollama_errors(client):
    assert client.put("/providers/groq/key", json={"api_key": "   "}).status_code == 422
    assert client.put("/providers/openai/key", json={"api_key": "sk-123"}).status_code == 404
    assert client.delete("/providers/openai/key").status_code == 404
    assert client.get("/providers/openai/models").status_code == 404
    assert client.post("/providers/openai/test").status_code == 404

    ollama_put = client.put("/providers/ollama/key", json={"api_key": "abc"})
    assert ollama_put.status_code == 400
    assert "ollama" in ollama_put.json()["detail"].lower()

    ollama_del = client.delete("/providers/ollama/key")
    assert ollama_del.status_code == 400


def test_load_models_live_for_cloud_and_ollama(client, mock_http):
    client.put("/providers/gemini/key", json={"api_key": "gem-test-key"})

    def handler(request: httpx.Request) -> httpx.Response:
        if str(request.url) == "https://generativelanguage.googleapis.com/v1beta/openai/models":
            assert request.headers["Authorization"] == "Bearer gem-test-key"
            return httpx.Response(
                200,
                json={"data": [{"id": "gemini-3.8-flash"}, {"id": "gemini-3.8-pro"}]},
            )
        if str(request.url) == "http://localhost:11434/api/tags":
            assert "Authorization" not in request.headers
            return httpx.Response(
                200,
                json={"models": [{"name": "llama3.2:1b"}, {"name": "qwen2.5:1.5b"}]},
            )
        raise AssertionError(f"Unexpected URL: {request.url}")

    mock_http["handler"] = handler

    gem_res = client.get("/providers/gemini/models")
    assert gem_res.status_code == 200
    assert gem_res.json() == {
        "provider": "gemini",
        "models": ["gemini-3.8-flash", "gemini-3.8-pro"],
    }

    ol_res = client.get("/providers/ollama/models")
    assert ol_res.status_code == 200
    assert ol_res.json() == {
        "provider": "ollama",
        "models": ["llama3.2:1b", "qwen2.5:1.5b"],
    }


def test_test_connection_really_checks_key_even_when_models_is_public(client, mock_http):
    client.put("/providers/openrouter/key", json={"api_key": "wrong-key"})

    def handler(request: httpx.Request) -> httpx.Response:
        if request.url.path.endswith("/models"):
            # OpenRouter /models is public and succeeds even with a bad key
            return httpx.Response(
                200,
                json={"data": [{"id": "meta-llama/llama-3.3-70b-instruct:free"}]},
            )
        if request.url.path.endswith("/chat/completions"):
            assert request.headers["Authorization"] == "Bearer wrong-key"
            return httpx.Response(401, json={"error": {"message": "User not found"}})
        raise AssertionError(f"Unexpected URL: {request.url}")

    mock_http["handler"] = handler

    res = client.post("/providers/openrouter/test")
    assert res.status_code == 401
    assert "invalid api key" in res.json()["detail"].lower()
    assert "wrong-key" not in res.text
    assert [r.url.path for r in mock_http["requests"]] == [
        "/api/v1/models",
        "/api/v1/chat/completions",
    ]


def test_test_connection_succeeds_and_picks_chat_model(client, mock_http):
    client.put("/providers/groq/key", json={"api_key": "good-groq-key"})

    def handler(request: httpx.Request) -> httpx.Response:
        if request.url.path.endswith("/models"):
            return httpx.Response(
                200,
                json={
                    "data": [
                        {"id": "whisper-large-v3"},
                        {"id": "openai/gpt-oss-120b"},
                    ]
                },
            )
        if request.url.path.endswith("/chat/completions"):
            payload = json.loads(request.content.decode())
            assert payload["model"] == "openai/gpt-oss-120b"
            assert request.headers["Authorization"] == "Bearer good-groq-key"
            return httpx.Response(
                200,
                json={"choices": [{"message": {"content": "Hi"}}]},
            )
        raise AssertionError(f"Unexpected URL: {request.url}")

    mock_http["handler"] = handler

    res = client.post("/providers/groq/test")
    assert res.status_code == 200
    assert res.json() == {
        "provider": "groq",
        "ok": True,
        "model": "openai/gpt-oss-120b",
        "message": "Connection to Groq succeeded.",
    }


def test_clear_errors_for_missing_key_wrong_key_timeout_429_and_ollama_offline(
    client, mock_http
):
    # 1. Missing key
    missing_models = client.get("/providers/groq/models")
    assert missing_models.status_code == 400
    assert "missing api key" in missing_models.json()["detail"].lower()

    missing_test = client.post("/providers/groq/test")
    assert missing_test.status_code == 400
    assert "missing api key" in missing_test.json()["detail"].lower()

    # 2. Wrong key (400 API key invalid from Gemini-like endpoint)
    client.put("/providers/gemini/key", json={"api_key": "bad-gem-key"})

    def bad_key_handler(request: httpx.Request) -> httpx.Response:
        return httpx.Response(
            400,
            json={"error": {"message": "API key not valid. Please pass a valid API key."}},
        )

    mock_http["handler"] = bad_key_handler
    wrong_res = client.post("/providers/gemini/test")
    assert wrong_res.status_code == 401
    assert "invalid api key" in wrong_res.json()["detail"].lower()

    # 3. Rate limit (429)
    client.put("/providers/mistral/key", json={"api_key": "mistral-key"})

    def rate_limit_handler(request: httpx.Request) -> httpx.Response:
        return httpx.Response(429, json={"error": {"message": "Too many requests"}})

    mock_http["handler"] = rate_limit_handler
    rl_res = client.get("/providers/mistral/models")
    assert rl_res.status_code == 429
    assert "429" in rl_res.json()["detail"]

    # 4. Timeout
    def timeout_handler(request: httpx.Request) -> httpx.Response:
        raise httpx.ReadTimeout("timed out", request=request)

    mock_http["handler"] = timeout_handler
    to_res = client.post("/providers/mistral/test")
    assert to_res.status_code == 504
    assert "timed out" in to_res.json()["detail"].lower()

    # 5. Ollama not running
    def ollama_offline_handler(request: httpx.Request) -> httpx.Response:
        raise httpx.ConnectError("Connection refused", request=request)

    mock_http["handler"] = ollama_offline_handler
    ol_models = client.get("/providers/ollama/models")
    assert ol_models.status_code == 503
    assert "ollama is not running" in ol_models.json()["detail"].lower()

    ol_test = client.post("/providers/ollama/test")
    assert ol_test.status_code == 503
    assert "ollama is not running" in ol_test.json()["detail"].lower()


def test_ollama_test_connection_succeeds_when_running(client, mock_http):
    def handler(request: httpx.Request) -> httpx.Response:
        assert str(request.url) == "http://localhost:11434/api/tags"
        return httpx.Response(200, json={"models": [{"name": "llama3.2:1b"}]})

    mock_http["handler"] = handler
    res = client.post("/providers/ollama/test")
    assert res.status_code == 200
    assert res.json() == {
        "provider": "ollama",
        "ok": True,
        "model": "llama3.2:1b",
        "message": "Connection to Ollama succeeded.",
    }


def test_pick_chat_candidates_skips_voice_speech_embedding_and_prefers_groq_oss():
    models = [
        "playai-tts",
        "whisper-large-v3",
        "text-embedding-004",
        "allam-2-7b",
        "openai/gpt-oss-120b",
    ]
    assert provider_client.pick_chat_candidates(models, provider_id="groq") == [
        "openai/gpt-oss-120b",
        "allam-2-7b",
    ]
    assert provider_client.pick_chat_candidates(models, provider_id="gemini") == [
        "allam-2-7b",
        "openai/gpt-oss-120b",
    ]
