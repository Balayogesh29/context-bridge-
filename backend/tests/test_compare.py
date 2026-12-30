import asyncio
import json
import sqlite3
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


class _AsyncByteStream(httpx.AsyncByteStream):
    def __init__(self, chunks: list[bytes]) -> None:
        self._chunks = chunks

    async def __aiter__(self):
        for chunk in self._chunks:
            await asyncio.sleep(0)
            yield chunk


def _async_sse_response(chunks: list[str]) -> httpx.Response:
    lines = [
        f"data: {json.dumps({'choices': [{'delta': {'content': chunk}}]})}\n\n".encode()
        for chunk in chunks
    ]
    lines.append(b"data: [DONE]\n\n")
    return httpx.Response(
        200,
        headers={"Content-Type": "text/event-stream"},
        stream=_AsyncByteStream(lines),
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
def mock_async_http(monkeypatch):
    state = {"handler": None, "requests": []}

    async def default_handler(request: httpx.Request) -> httpx.Response:
        raise AssertionError(
            f"Unexpected async HTTP call: {request.method} {request.url}"
        )

    state["handler"] = default_handler

    async def dispatch(request: httpx.Request) -> httpx.Response:
        state["requests"].append(request)
        result = state["handler"](request)
        if asyncio.iscoroutine(result):
            return await result
        return result

    def fake_create_async_http_client(timeout: float = 30.0) -> httpx.AsyncClient:
        return httpx.AsyncClient(
            transport=httpx.MockTransport(dispatch), timeout=timeout
        )

    monkeypatch.setattr(
        provider_client, "create_async_http_client", fake_create_async_http_client
    )
    return state


@pytest.fixture()
def client(tmp_path, monkeypatch, fake_keyring, mock_async_http):
    test_db = tmp_path / "test_compare.db"
    monkeypatch.setattr(database, "DB_PATH", test_db)
    with TestClient(app) as test_client:
        yield test_client


def test_ask_all_uses_saved_keys_and_running_ollama_saves_nothing_until_select(
    client, mock_async_http
):
    client.put("/providers/groq/key", json={"api_key": "groq-key"})
    client.put("/providers/gemini/key", json={"api_key": "gem-key"})
    # mistral, openrouter, nvidia have NO keys saved; ollama IS running

    async def handler(request: httpx.Request) -> httpx.Response:
        url = str(request.url)
        if url == "http://localhost:11434/api/tags":
            return httpx.Response(200, json={"models": [{"name": "llama3.2:1b"}]})
        if url == "https://api.groq.com/openai/v1/models":
            return httpx.Response(200, json={"data": [{"id": "openai/gpt-oss-120b"}]})
        if url == "https://generativelanguage.googleapis.com/v1beta/openai/models":
            return httpx.Response(200, json={"data": [{"id": "gemini-3.8-flash"}]})
        if url == "https://api.groq.com/openai/v1/chat/completions":
            return _async_sse_response(["Groq ", "answer"])
        if url == "https://generativelanguage.googleapis.com/v1beta/openai/chat/completions":
            return _async_sse_response(["Gemini ", "answer"])
        if url == "http://localhost:11434/v1/chat/completions":
            return _async_sse_response(["Ollama ", "answer"])
        raise AssertionError(f"Unexpected URL (should have been skipped): {url}")

    mock_async_http["handler"] = handler

    res = client.post(
        "/ask-all",
        json={"content": "Compare Python frameworks"},
    )
    assert res.status_code == 200
    events = _parse_sse_events(res.text)

    skipped = {d["provider"]: d["reason"] for n, d in events if n == "provider_skipped"}
    assert set(skipped.keys()) == {"mistral", "openrouter", "nvidia"}

    deltas_by_provider: dict[str, list[str]] = {}
    for name, data in events:
        if name == "delta":
            deltas_by_provider.setdefault(data["provider"], []).append(data["delta"])
    assert deltas_by_provider["groq"] == ["Groq ", "answer"]
    assert deltas_by_provider["gemini"] == ["Gemini ", "answer"]
    assert deltas_by_provider["ollama"] == ["Ollama ", "answer"]

    done = [d for n, d in events if n == "done"][0]
    assert set(done["succeeded"]) == {"groq", "gemini", "ollama"}
    run_id = done["run_id"]

    # Nothing saved to threads/messages before select
    assert client.get("/threads").json() == []

    # Select Groq's answer -> creates thread, saves question + Groq answer + 2 alternatives
    sel = client.post(
        "/compare/select",
        json={"run_id": run_id, "provider": "groq"},
    )
    assert sel.status_code == 201
    sel_data = sel.json()
    thread_id = sel_data["thread_id"]
    assert sel_data["user_message"]["content"] == "Compare Python frameworks"
    assert sel_data["assistant_message"]["provider"] == "groq"
    assert sel_data["assistant_message"]["content"] == "Groq answer"
    assert {a["provider"] for a in sel_data["alternatives"]} == {"gemini", "ollama"}

    # Verify persisted via GET /threads/{id}/messages
    msgs = client.get(f"/threads/{thread_id}/messages").json()
    assert len(msgs) == 2
    assert {a["provider"] for a in msgs[1]["alternatives"]} == {"gemini", "ollama"}


def test_ask_all_skips_offline_ollama_and_one_failure_does_not_stop_others(
    client, mock_async_http
):
    client.put("/providers/groq/key", json={"api_key": "groq-key"})
    client.put("/providers/gemini/key", json={"api_key": "gem-key"})

    async def handler(request: httpx.Request) -> httpx.Response:
        url = str(request.url)
        if url == "http://localhost:11434/api/tags":
            raise httpx.ConnectError("Connection refused", request=request)
        if url == "https://api.groq.com/openai/v1/chat/completions":
            return _async_sse_response(["Groq survived"])
        if url == "https://generativelanguage.googleapis.com/v1beta/openai/chat/completions":
            raise httpx.ReadTimeout("Gemini timed out", request=request)
        raise AssertionError(f"Unexpected URL: {url}")

    mock_async_http["handler"] = handler

    res = client.post(
        "/ask-all",
        json={
            "content": "Hello parallel",
            "providers": ["groq", "gemini", "ollama"],
            "models": {
                "groq": "openai/gpt-oss-120b",
                "gemini": "gemini-3.8-flash",
                "ollama": "llama3.2:1b",
            },
        },
    )
    assert res.status_code == 200
    events = _parse_sse_events(res.text)

    done = [d for n, d in events if n == "done"][0]
    assert done["succeeded"] == ["groq"]
    assert "gemini" in done["failed"]
    assert "ollama" in done["skipped"]

    # Selecting failed provider returns 400
    bad_sel = client.post(
        "/compare/select",
        json={"run_id": done["run_id"], "provider": "gemini"},
    )
    assert bad_sel.status_code == 400

    # Selecting succeeded provider saves cleanly with 0 alternatives
    ok_sel = client.post(
        "/compare/select",
        json={"run_id": done["run_id"], "provider": "groq"},
    )
    assert ok_sel.status_code == 201
    assert ok_sel.json()["alternatives"] == []


def test_compare_in_thread_isolates_private_memories_and_private_history(
    client, mock_async_http
):
    client.put("/providers/groq/key", json={"api_key": "groq-key"})
    thread_id = client.post("/threads", json={"title": "Compare privacy"}).json()["id"]

    # Seed a private message turn and a public message turn directly in DB
    with database.connect() as conn:
        conn.execute(
            """
            INSERT INTO messages (thread_id, role, provider, model, content, is_private)
            VALUES (?, 'user', 'ollama', 'llama3.2:1b', 'Private earlier question', 1)
            """,
            (thread_id,),
        )
        conn.execute(
            """
            INSERT INTO messages (thread_id, role, provider, model, content, is_private)
            VALUES (?, 'assistant', 'ollama', 'llama3.2:1b', 'Private earlier reply', 1)
            """,
            (thread_id,),
        )
        conn.execute(
            """
            INSERT INTO messages (thread_id, role, provider, model, content, is_private)
            VALUES (?, 'user', 'groq', 'openai/gpt-oss-120b', 'Public project question', 0)
            """,
            (thread_id,),
        )

    # Create approved private & cloud memories matching "project"
    client.post(
        "/memories",
        json={
            "text": "Private project secret alpha",
            "tags": "project",
            "privacy_level": "private",
            "status": "approved",
        },
    )
    client.post(
        "/memories",
        json={
            "text": "Cloud project uses FastAPI",
            "tags": "project",
            "privacy_level": "cloud",
            "status": "approved",
        },
    )

    captured_bodies = {}

    async def handler(request: httpx.Request) -> httpx.Response:
        url = str(request.url)
        if url == "http://localhost:11434/api/tags":
            return httpx.Response(200, json={"models": [{"name": "llama3.2:1b"}]})
        if url == "https://api.groq.com/openai/v1/chat/completions":
            captured_bodies["groq"] = json.loads(request.content.decode())
            return _async_sse_response(["Groq public response"])
        if url == "http://localhost:11434/v1/chat/completions":
            captured_bodies["ollama"] = json.loads(request.content.decode())
            return _async_sse_response(["Ollama full response"])
        raise AssertionError(f"Unexpected URL: {url}")

    mock_async_http["handler"] = handler

    res = client.post(
        f"/threads/{thread_id}/compare",
        json={
            "content": "Summarize my project",
            "providers": ["groq", "ollama"],
            "models": {"groq": "openai/gpt-oss-120b", "ollama": "llama3.2:1b"},
        },
    )
    assert res.status_code == 200
    events = _parse_sse_events(res.text)
    done = [d for n, d in events if n == "done"][0]

    # Groq received ONLY cloud memory & public history
    groq_text = json.dumps(captured_bodies["groq"]["messages"])
    assert "Cloud project uses FastAPI" in groq_text
    assert "Public project question" in groq_text
    assert "Private project secret alpha" not in groq_text
    assert "Private earlier question" not in groq_text
    assert "Private earlier reply" not in groq_text

    # Ollama received BOTH private & cloud memories + private & public history
    ollama_text = json.dumps(captured_bodies["ollama"]["messages"])
    assert "Cloud project uses FastAPI" in ollama_text
    assert "Private project secret alpha" in ollama_text
    assert "Private earlier question" in ollama_text
    assert "Private earlier reply" in ollama_text
    assert "Public project question" in ollama_text

    # Nothing saved to thread yet (still 3 seed messages)
    assert len(client.get(f"/threads/{thread_id}/messages").json()) == 3

    # Select Ollama (which used private context) -> saved turn is marked is_private=1
    sel = client.post(
        "/compare/select",
        json={"run_id": done["run_id"], "provider": "ollama"},
    )
    assert sel.status_code == 201
    sel_data = sel.json()
    assert sel_data["thread_id"] == thread_id
    assert sel_data["user_message"]["is_private"] == 1
    assert sel_data["assistant_message"]["is_private"] == 1
    assert [a["provider"] for a in sel_data["alternatives"]] == ["groq"]

    assert len(client.get(f"/threads/{thread_id}/messages").json()) == 5


def test_ask_all_and_compare_error_cases(client, mock_async_http):
    # No saved keys and Ollama offline -> 400
    async def offline_handler(request: httpx.Request) -> httpx.Response:
        raise httpx.ConnectError("Connection refused", request=request)

    mock_async_http["handler"] = offline_handler
    no_prov = client.post("/ask-all", json={"content": "Hello"})
    assert no_prov.status_code == 400

    # Missing thread for compare -> 404
    assert (
        client.post("/threads/9999/compare", json={"content": "Hello"}).status_code
        == 404
    )

    # Disallowed provider (openai) or blank content -> 422
    assert (
        client.post(
            "/ask-all", json={"content": "Hi", "providers": ["openai"]}
        ).status_code
        == 422
    )
    assert client.post("/ask-all", json={"content": "   "}).status_code == 422

    # Missing run_id in select -> 404
    assert (
        client.post(
            "/compare/select", json={"run_id": "missing", "provider": "groq"}
        ).status_code
        == 404
    )


def test_legacy_db_upgrades_messages_and_adds_alternatives_safely(
    tmp_path, monkeypatch, fake_keyring, mock_async_http
):
    old_db = tmp_path / "legacy_part4.db"
    monkeypatch.setattr(database, "DB_PATH", old_db)

    conn = sqlite3.connect(old_db)
    try:
        conn.executescript(
            """
            CREATE TABLE threads (
                id INTEGER PRIMARY KEY AUTOINCREMENT,
                title TEXT NOT NULL,
                created_at TEXT NOT NULL DEFAULT CURRENT_TIMESTAMP
            );
            CREATE TABLE messages (
                id INTEGER PRIMARY KEY AUTOINCREMENT,
                thread_id INTEGER NOT NULL REFERENCES threads(id) ON DELETE CASCADE,
                role TEXT NOT NULL,
                provider TEXT,
                model TEXT,
                content TEXT NOT NULL,
                created_at TEXT NOT NULL DEFAULT CURRENT_TIMESTAMP
            );
            CREATE TABLE memories (
                id INTEGER PRIMARY KEY AUTOINCREMENT,
                text TEXT NOT NULL,
                tags TEXT,
                privacy_level TEXT NOT NULL DEFAULT 'private',
                status TEXT NOT NULL DEFAULT 'pending',
                embedding BLOB,
                source_thread INTEGER REFERENCES threads(id) ON DELETE SET NULL,
                updated_at TEXT NOT NULL DEFAULT CURRENT_TIMESTAMP
            );
            INSERT INTO threads (id, title) VALUES (1, 'Existing thread');
            INSERT INTO messages (thread_id, role, provider, model, content)
                VALUES (1, 'user', 'groq', 'llama', 'Old message');
            """
        )
        conn.commit()
    finally:
        conn.close()

    # Run init_db multiple times safely
    database.init_db()
    database.init_db()

    with TestClient(app) as test_client:
        msgs = test_client.get("/threads/1/messages").json()
        assert len(msgs) == 1
        assert msgs[0]["content"] == "Old message"
        assert msgs[0]["is_private"] == 0
        assert msgs[0]["alternatives"] == []
