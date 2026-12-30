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
from context_builder import MAX_HISTORY_MESSAGES, build_messages  # noqa: E402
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


class _ByteStream(httpx.SyncByteStream):
    def __init__(self, chunks: list[bytes]) -> None:
        self._chunks = chunks

    def __iter__(self):
        yield from self._chunks


def _sse_response(chunks: list[str], status_code: int = 200) -> httpx.Response:
    lines = [
        f"data: {json.dumps({'choices': [{'delta': {'content': chunk}}]})}\n\n".encode()
        for chunk in chunks
    ]
    lines.append(b"data: [DONE]\n\n")
    return httpx.Response(
        status_code,
        headers={"Content-Type": "text/event-stream"},
        stream=_ByteStream(lines),
    )


def _parse_sse_events(raw_text: str) -> list[tuple[str, dict]]:
    events: list[tuple[str, dict]] = []
    current_event = "message"
    for line in raw_text.splitlines():
        if line.startswith("event:"):
            current_event = line[6:].strip()
        elif line.startswith("data:"):
            events.append((current_event, json.loads(line[5:].strip())))
    return events


@pytest.fixture()
def fake_keyring(monkeypatch):
    vault = FakeKeyring()
    monkeypatch.setattr(key_vault, "keyring", vault)
    return vault


@pytest.fixture()
def mock_http(monkeypatch):
    state = {"handler": None, "requests": []}

    def default_handler(request: httpx.Request) -> httpx.Response:
        raise AssertionError(f"Unexpected HTTP call: {request.method} {request.url}")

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
    test_db = tmp_path / "test_chat.db"
    monkeypatch.setattr(database, "DB_PATH", test_db)
    with TestClient(app) as test_client:
        yield test_client


def test_build_messages_limits_to_last_20_and_supports_memories():
    history = [
        {"role": "user" if i % 2 == 0 else "assistant", "content": f"msg-{i}"}
        for i in range(25)
    ]

    built = build_messages(history, "new question")
    assert built[0]["role"] == "system"
    # 1 system + 20 history + 1 new message = 22
    assert len(built) == 1 + MAX_HISTORY_MESSAGES + 1
    assert [m["content"] for m in built[1:-1]] == [f"msg-{i}" for i in range(5, 25)]
    assert built[-1] == {"role": "user", "content": "new question"}

    with_memories = build_messages(
        history[:2],
        "hello",
        memories=["User prefers FastAPI", "Keep answers concise"],
    )
    assert with_memories[0]["role"] == "system"
    assert with_memories[1]["role"] == "system"
    assert "User prefers FastAPI" in with_memories[1]["content"]
    assert with_memories[-1] == {"role": "user", "content": "hello"}


def test_chat_streams_and_saves_only_after_success(client, mock_http):
    secret = "gsk_secret_for_chat_test"
    client.put("/providers/groq/key", json={"api_key": secret})
    thread_id = client.post("/threads", json={"title": "Chat thread"}).json()["id"]

    def handler(request: httpx.Request) -> httpx.Response:
        assert str(request.url) == "https://api.groq.com/openai/v1/chat/completions"
        assert request.headers["Authorization"] == f"Bearer {secret}"
        payload = json.loads(request.content.decode())
        assert payload["stream"] is True
        assert payload["model"] == "openai/gpt-oss-120b"
        assert payload["messages"][0]["role"] == "system"
        assert payload["messages"][-1] == {"role": "user", "content": "Hello Groq"}
        return _sse_response(["Hello", " from", " Groq!"])

    mock_http["handler"] = handler

    res = client.post(
        f"/threads/{thread_id}/chat",
        json={
            "provider": "groq",
            "model": "openai/gpt-oss-120b",
            "content": "Hello Groq",
        },
    )
    assert res.status_code == 200
    assert res.headers["content-type"].startswith("text/event-stream")
    assert secret not in res.text

    events = _parse_sse_events(res.text)
    deltas = [data["delta"] for name, data in events if name == "delta"]
    assert deltas == ["Hello", " from", " Groq!"]

    done_events = [data for name, data in events if name == "done"]
    assert len(done_events) == 1
    assert done_events[0]["assistant_message"]["content"] == "Hello from Groq!"

    saved = client.get(f"/threads/{thread_id}/messages").json()
    assert len(saved) == 2
    assert saved[0]["role"] == "user"
    assert saved[0]["provider"] == "groq"
    assert saved[0]["model"] == "openai/gpt-oss-120b"
    assert saved[0]["content"] == "Hello Groq"
    assert saved[1]["role"] == "assistant"
    assert saved[1]["provider"] == "groq"
    assert saved[1]["model"] == "openai/gpt-oss-120b"
    assert saved[1]["content"] == "Hello from Groq!"


def test_switch_provider_in_same_thread_carries_history(client, mock_http):
    client.put("/providers/groq/key", json={"api_key": "groq-key"})
    client.put("/providers/gemini/key", json={"api_key": "gem-key"})
    thread_id = client.post("/threads", json={"title": "Switch test"}).json()["id"]

    captured_payloads = []

    def handler(request: httpx.Request) -> httpx.Response:
        captured_payloads.append(
            (str(request.url), dict(request.headers), json.loads(request.content.decode()))
        )
        if "api.groq.com" in str(request.url):
            return _sse_response(["My project uses SQLite."])
        if "generativelanguage.googleapis.com" in str(request.url):
            return _sse_response(["Got it, continuing with SQLite."])
        if "localhost:11434" in str(request.url):
            return _sse_response(["Running locally with SQLite context."])
        raise AssertionError(f"Unexpected URL: {request.url}")

    mock_http["handler"] = handler

    # Turn 1: Groq
    r1 = client.post(
        f"/threads/{thread_id}/chat",
        json={
            "provider": "groq",
            "model": "openai/gpt-oss-120b",
            "content": "Remember I use SQLite.",
        },
    )
    assert r1.status_code == 200

    # Turn 2: Switch to Gemini in the same thread
    r2 = client.post(
        f"/threads/{thread_id}/chat",
        json={
            "provider": "gemini",
            "model": "gemini-3.8-flash",
            "content": "What database do I use?",
        },
    )
    assert r2.status_code == 200

    # Turn 3: Switch to Ollama (/v1 endpoint + small num_ctx)
    r3 = client.post(
        f"/threads/{thread_id}/chat",
        json={
            "provider": "ollama",
            "model": "llama3.2:1b",
            "content": "Confirm locally.",
        },
    )
    assert r3.status_code == 200

    assert len(captured_payloads) == 3

    # Verify Turn 2 sent Turn 1 history to Gemini only
    gem_url, _, gem_body = captured_payloads[1]
    assert (
        gem_url
        == "https://generativelanguage.googleapis.com/v1beta/openai/chat/completions"
    )
    assert gem_body["messages"][1:] == [
        {"role": "user", "content": "Remember I use SQLite."},
        {"role": "assistant", "content": "My project uses SQLite."},
        {"role": "user", "content": "What database do I use?"},
    ]

    # Verify Turn 3 sent full history to Ollama /v1 with small num_ctx and no auth header
    ol_url, ol_headers, ol_body = captured_payloads[2]
    assert ol_url == "http://localhost:11434/v1/chat/completions"
    assert "authorization" not in {k.lower() for k in ol_headers}
    assert ol_body["options"] == {"num_ctx": 2048}
    assert len(ol_body["messages"]) == 6  # 1 system + 4 history + 1 new user

    # Verify all 6 messages saved with respective providers
    saved = client.get(f"/threads/{thread_id}/messages").json()
    assert [m["provider"] for m in saved] == [
        "groq",
        "groq",
        "gemini",
        "gemini",
        "ollama",
        "ollama",
    ]


def test_ollama_retries_without_options_if_num_ctx_unsupported(client, mock_http):
    thread_id = client.post("/threads", json={"title": "Ollama fallback"}).json()["id"]
    calls = []

    def handler(request: httpx.Request) -> httpx.Response:
        body = json.loads(request.content.decode())
        calls.append(body)
        if "options" in body:
            return httpx.Response(
                400, json={"error": {"message": "unsupported field: options.num_ctx"}}
            )
        return _sse_response(["OK without options"])

    mock_http["handler"] = handler

    res = client.post(
        f"/threads/{thread_id}/chat",
        json={"provider": "ollama", "model": "llama3.2:1b", "content": "Hi"},
    )
    assert res.status_code == 200
    assert len(calls) == 2
    assert "options" in calls[0]
    assert "options" not in calls[1]
    assert len(client.get(f"/threads/{thread_id}/messages").json()) == 2


def test_mid_stream_error_does_not_save_partial_messages(client, mock_http):
    client.put("/providers/groq/key", json={"api_key": "groq-key"})
    thread_id = client.post("/threads", json={"title": "Stream failure"}).json()["id"]

    def handler(request: httpx.Request) -> httpx.Response:
        chunks = [
            f"data: {json.dumps({'choices': [{'delta': {'content': 'Partial'}}]})}\n\n".encode(),
            f"data: {json.dumps({'error': {'message': 'Rate limit', 'code': 429}})}\n\n".encode(),
        ]
        return httpx.Response(
            200,
            headers={"Content-Type": "text/event-stream"},
            stream=_ByteStream(chunks),
        )

    mock_http["handler"] = handler

    res = client.post(
        f"/threads/{thread_id}/chat",
        json={
            "provider": "groq",
            "model": "openai/gpt-oss-120b",
            "content": "Will fail",
        },
    )
    assert res.status_code == 200
    events = _parse_sse_events(res.text)
    assert any(name == "error" for name, _ in events)
    assert not any(name == "done" for name, _ in events)

    # Neither user message nor partial reply should be saved
    assert client.get(f"/threads/{thread_id}/messages").json() == []


def test_chat_clear_errors(client, mock_http):
    # 1. Missing thread
    missing_thread = client.post(
        "/threads/9999/chat",
        json={"provider": "ollama", "model": "llama3.2:1b", "content": "Hi"},
    )
    assert missing_thread.status_code == 404
    assert "thread not found" in missing_thread.json()["detail"].lower()

    thread_id = client.post("/threads", json={"title": "Errors"}).json()["id"]

    # 2. Validation errors (openai rejected, blank model/content rejected)
    assert (
        client.post(
            f"/threads/{thread_id}/chat",
            json={"provider": "openai", "model": "gpt-4o", "content": "Hi"},
        ).status_code
        == 422
    )
    assert (
        client.post(
            f"/threads/{thread_id}/chat",
            json={"provider": "ollama", "model": "   ", "content": "Hi"},
        ).status_code
        == 422
    )
    assert (
        client.post(
            f"/threads/{thread_id}/chat",
            json={"provider": "ollama", "model": "llama3.2:1b", "content": "   "},
        ).status_code
        == 422
    )

    # 3. Missing key
    missing_key = client.post(
        f"/threads/{thread_id}/chat",
        json={
            "provider": "groq",
            "model": "openai/gpt-oss-120b",
            "content": "Hi",
        },
    )
    assert missing_key.status_code == 400
    assert "missing api key" in missing_key.json()["detail"].lower()

    # Save a dummy key for remaining cloud tests
    secret = "bad-secret-key-xyz"
    client.put("/providers/groq/key", json={"api_key": secret})

    # 4. Wrong key (401) - secret must never appear in error
    mock_http["handler"] = lambda req: httpx.Response(
        401, json={"error": {"message": "Invalid API Key"}}
    )
    wrong_key = client.post(
        f"/threads/{thread_id}/chat",
        json={"provider": "groq", "model": "openai/gpt-oss-120b", "content": "Hi"},
    )
    assert wrong_key.status_code == 401
    assert "invalid api key" in wrong_key.json()["detail"].lower()
    assert secret not in wrong_key.text

    # 5. Model not found (404)
    mock_http["handler"] = lambda req: httpx.Response(
        404, json={"error": {"message": "The model `missing-model` does not exist"}}
    )
    bad_model = client.post(
        f"/threads/{thread_id}/chat",
        json={"provider": "groq", "model": "missing-model", "content": "Hi"},
    )
    assert bad_model.status_code == 404
    assert "missing-model" in bad_model.json()["detail"]

    # 6. Rate limit (429)
    mock_http["handler"] = lambda req: httpx.Response(
        429, json={"error": {"message": "Rate limit exceeded"}}
    )
    rate_limit = client.post(
        f"/threads/{thread_id}/chat",
        json={"provider": "groq", "model": "openai/gpt-oss-120b", "content": "Hi"},
    )
    assert rate_limit.status_code == 429
    assert "429" in rate_limit.json()["detail"]

    # 7. Timeout (504)
    def raise_timeout(req: httpx.Request):
        raise httpx.ReadTimeout("timed out", request=req)

    mock_http["handler"] = raise_timeout
    timeout_res = client.post(
        f"/threads/{thread_id}/chat",
        json={"provider": "groq", "model": "openai/gpt-oss-120b", "content": "Hi"},
    )
    assert timeout_res.status_code == 504
    assert "timed out" in timeout_res.json()["detail"].lower()

    # 8. Ollama not running (503)
    def raise_connect(req: httpx.Request):
        raise httpx.ConnectError("Connection refused", request=req)

    mock_http["handler"] = raise_connect
    ollama_off = client.post(
        f"/threads/{thread_id}/chat",
        json={"provider": "ollama", "model": "llama3.2:1b", "content": "Hi"},
    )
    assert ollama_off.status_code == 503
    assert "ollama is not running" in ollama_off.json()["detail"].lower()

    # None of the failed requests saved messages
    assert client.get(f"/threads/{thread_id}/messages").json() == []
