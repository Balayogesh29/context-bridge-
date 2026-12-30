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
import memory_store  # noqa: E402
import provider_client  # noqa: E402
from context_builder import MAX_MEMORIES, build_messages  # noqa: E402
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


def _sse_response(text: str) -> httpx.Response:
    lines = [
        f"data: {json.dumps({'choices': [{'delta': {'content': text}}]})}\n\n".encode(),
        b"data: [DONE]\n\n",
    ]
    return httpx.Response(
        200,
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
    test_db = tmp_path / "test_memories.db"
    monkeypatch.setattr(database, "DB_PATH", test_db)
    with TestClient(app) as test_client:
        yield test_client


def test_memory_crud_validation_and_404s(client):
    # Create with default privacy_level='private' and status='pending'
    created = client.post(
        "/memories",
        json={"text": "User prefers FastAPI backend", "tags": "backend, python"},
    )
    assert created.status_code == 201
    mem = created.json()
    assert mem["text"] == "User prefers FastAPI backend"
    assert mem["tags"] == "backend, python"
    assert mem["privacy_level"] == "private"
    assert mem["status"] == "pending"

    # List & get
    listed = client.get("/memories")
    assert listed.status_code == 200
    assert len(listed.json()) == 1

    fetched = client.get(f"/memories/{mem['id']}")
    assert fetched.status_code == 200
    assert fetched.json()["id"] == mem["id"]

    # Approve
    approved = client.post(f"/memories/{mem['id']}/approve")
    assert approved.status_code == 200
    assert approved.json()["status"] == "approved"

    # Edit privacy_level to 'cloud' and update text
    edited = client.patch(
        f"/memories/{mem['id']}",
        json={"text": "User builds FastAPI with SQLite", "privacy_level": "cloud"},
    )
    assert edited.status_code == 200
    assert edited.json()["text"] == "User builds FastAPI with SQLite"
    assert edited.json()["privacy_level"] == "cloud"

    # Validation rejections (422)
    assert client.post("/memories", json={"text": "   "}).status_code == 422
    assert (
        client.post(
            "/memories",
            json={"text": "Valid", "privacy_level": "public"},
        ).status_code
        == 422
    )
    assert (
        client.patch(f"/memories/{mem['id']}", json={"text": "   "}).status_code == 422
    )
    assert (
        client.patch(
            f"/memories/{mem['id']}", json={"privacy_level": "redacted"}
        ).status_code
        == 422
    )

    # 404s for missing memory
    assert client.get("/memories/9999").status_code == 404
    assert client.patch("/memories/9999", json={"text": "Nope"}).status_code == 404
    assert client.post("/memories/9999/approve").status_code == 404
    assert client.delete("/memories/9999").status_code == 404

    # Delete
    deleted = client.delete(f"/memories/{mem['id']}")
    assert deleted.status_code == 200
    assert deleted.json() == {"deleted": True, "id": mem["id"]}
    assert client.get(f"/memories/{mem['id']}").status_code == 404


def test_edit_and_delete_update_fts5_search(client):
    mem = client.post(
        "/memories",
        json={"text": "Uses PostgreSQL database", "tags": "postgres, sql"},
    ).json()
    mem_id = mem["id"]

    # Search matches initial text and tags
    assert [m["id"] for m in client.get("/memories/search?q=PostgreSQL").json()] == [
        mem_id
    ]
    assert [m["id"] for m in client.get("/memories/search?q=postgres").json()] == [
        mem_id
    ]

    # Edit text & tags -> old keyword stops matching, new keyword matches
    client.patch(
        f"/memories/{mem_id}",
        json={"text": "Uses SQLite FTS5 locally", "tags": "sqlite, search"},
    )
    assert client.get("/memories/search?q=PostgreSQL").json() == []
    assert client.get("/memories/search?q=postgres").json() == []
    assert [m["id"] for m in client.get("/memories/search?q=SQLite").json()] == [mem_id]
    assert [m["id"] for m in client.get("/memories/search?q=search").json()] == [mem_id]

    # Delete -> removed from search index
    client.delete(f"/memories/{mem_id}")
    assert client.get("/memories/search?q=SQLite").json() == []


def test_fts5_search_safe_for_symbols_quotes_hyphens_and_non_english(client):
    m1 = client.post(
        "/memories",
        json={"text": "SQLite-based storage for user's app", "tags": "sqlite"},
    ).json()
    m2 = client.post(
        "/memories",
        json={"text": "नमस्ते दुनिया café résumé", "tags": "hindi, french"},
    ).json()
    m3 = client.post(
        "/memories",
        json={"text": "日本語 テスト 環境", "tags": "jp"},
    ).json()

    # Quotes, hyphens, ?, operators AND/OR/NOT, asterisks
    res_sym = client.get(
        "/memories/search",
        params={"q": 'user\'s "SQLite-based" app? (AND OR NOT) * :'},
    )
    assert res_sym.status_code == 200
    assert [m["id"] for m in res_sym.json()] == [m1["id"]]

    # Symbols only -> empty list without error
    res_only_sym = client.get("/memories/search", params={"q": '??? --- "***"'})
    assert res_only_sym.status_code == 200
    assert res_only_sym.json() == []

    # Non-English queries
    assert [
        m["id"]
        for m in client.get("/memories/search", params={"q": '"नमस्ते"?'}).json()
    ] == [m2["id"]]
    assert [
        m["id"] for m in client.get("/memories/search", params={"q": "café!"}).json()
    ] == [m2["id"]]
    assert [
        m["id"]
        for m in client.get("/memories/search", params={"q": "日本語？"}).json()
    ] == [m3["id"]]


def test_private_pending_and_max4_memory_rules_in_chat(client, mock_http):
    client.put("/providers/groq/key", json={"api_key": "groq-test-key"})
    thread_id = client.post("/threads", json={"title": "Privacy & Memory"}).json()[
        "id"
    ]

    # Private approved memory -> ONLY ollama, NEVER groq
    private_mem = client.post(
        "/memories",
        json={
            "text": "Private secret project codename is Phoenix",
            "tags": "project, codename",
            "privacy_level": "private",
            "status": "approved",
        },
    ).json()

    # Cloud approved memory -> both groq and ollama
    cloud_mem = client.post(
        "/memories",
        json={
            "text": "Cloud safe project language is Python",
            "tags": "project, python",
            "privacy_level": "cloud",
            "status": "approved",
        },
    ).json()

    # Pending cloud memory -> NEVER sent until approved
    pending_mem = client.post(
        "/memories",
        json={
            "text": "Pending project note should stay hidden",
            "tags": "project",
            "privacy_level": "cloud",
            "status": "pending",
        },
    ).json()

    sent_payloads = []

    def handler(request: httpx.Request) -> httpx.Response:
        body = json.loads(request.content.decode())
        sent_payloads.append((str(request.url), body))
        return _sse_response("Answer received.")

    mock_http["handler"] = handler

    # 1. Chat with Groq -> receives ONLY cloud approved memory
    r_groq = client.post(
        f"/threads/{thread_id}/chat",
        json={
            "provider": "groq",
            "model": "openai/gpt-oss-120b",
            "content": "Tell me about my project?",
        },
    )
    assert r_groq.status_code == 200
    groq_done = [d for n, d in _parse_sse_events(r_groq.text) if n == "done"][0]
    assert groq_done["memory_ids"] == [cloud_mem["id"]]

    groq_messages_text = json.dumps(sent_payloads[0][1]["messages"])
    assert cloud_mem["text"] in groq_messages_text
    assert private_mem["text"] not in groq_messages_text
    assert pending_mem["text"] not in groq_messages_text

    # 2. Chat with Ollama -> receives BOTH private & cloud approved memories, NOT pending
    r_ollama = client.post(
        f"/threads/{thread_id}/chat",
        json={
            "provider": "ollama",
            "model": "llama3.2:1b",
            "content": "Tell me about my project locally?",
        },
    )
    assert r_ollama.status_code == 200
    ollama_done = [d for n, d in _parse_sse_events(r_ollama.text) if n == "done"][0]
    assert set(ollama_done["memory_ids"]) == {private_mem["id"], cloud_mem["id"]}

    ollama_messages_text = json.dumps(sent_payloads[1][1]["messages"])
    assert private_mem["text"] in ollama_messages_text
    assert cloud_mem["text"] in ollama_messages_text
    assert pending_mem["text"] not in ollama_messages_text

    # 3. Max 4 memories limit
    for i in range(5):
        client.post(
            "/memories",
            json={
                "text": f"Extra project fact {i}",
                "tags": "project",
                "privacy_level": "cloud",
                "status": "approved",
            },
        )
    r_cap = client.post(
        f"/threads/{thread_id}/chat",
        json={
            "provider": "groq",
            "model": "openai/gpt-oss-120b",
            "content": "Summarize all project facts",
        },
    )
    assert r_cap.status_code == 200
    cap_done = [d for n, d in _parse_sse_events(r_cap.text) if n == "done"][0]
    assert len(cap_done["memory_ids"]) == MAX_MEMORIES == 4

    # Direct build_messages() defense-in-depth check
    built = build_messages(
        [],
        "hi",
        memories=[private_mem, cloud_mem, pending_mem],
        provider="groq",
    )
    built_text = json.dumps(built)
    assert cloud_mem["text"] in built_text
    assert private_mem["text"] not in built_text
    assert pending_mem["text"] not in built_text


def test_search_error_never_breaks_chat(client, mock_http, monkeypatch):
    thread_id = client.post("/threads", json={"title": "Resilient chat"}).json()["id"]

    def broken_search(*args, **kwargs):
        raise sqlite3.OperationalError("simulated FTS failure")

    # Even if FTS raises inside search_memories when suppress_errors=False,
    # search_memories_for_chat catches sqlite3.Error safely.
    monkeypatch.setattr(memory_store, "build_safe_fts_query", lambda q: 'BAD"SYNTAX')

    mock_http["handler"] = lambda req: _sse_response("Chat still works!")
    res = client.post(
        f"/threads/{thread_id}/chat",
        json={"provider": "ollama", "model": "llama3.2:1b", "content": "Hello?"},
    )
    assert res.status_code == 200
    done = [d for n, d in _parse_sse_events(res.text) if n == "done"][0]
    assert done["memory_ids"] == []
    assert done["assistant_message"]["content"] == "Chat still works!"


def test_old_database_upgrades_safely_and_indexes_existing_memories(
    tmp_path, monkeypatch, fake_keyring, mock_http
):
    old_db = tmp_path / "legacy_contextbridge.db"
    monkeypatch.setattr(database, "DB_PATH", old_db)

    # Create a legacy Part 1 database (no 'status' column, no 'memories_fts' table)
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
                embedding BLOB,
                source_thread INTEGER REFERENCES threads(id) ON DELETE SET NULL,
                updated_at TEXT NOT NULL DEFAULT CURRENT_TIMESTAMP
            );
            INSERT INTO threads (id, title) VALUES (1, 'Legacy thread');
            INSERT INTO messages (thread_id, role, provider, model, content)
                VALUES (1, 'user', 'groq', 'llama', 'Legacy hello');
            INSERT INTO memories (id, text, tags, privacy_level)
                VALUES (10, 'Legacy memory about FastAPI', 'legacy, fastapi', 'cloud');
            """
        )
        conn.commit()
    finally:
        conn.close()

    # Run init_db multiple times (simulating restarts/repeated migrations)
    database.init_db()
    database.init_db()

    with TestClient(app) as test_client:
        # Existing thread and message preserved
        assert test_client.get("/threads/1").json()["title"] == "Legacy thread"
        assert test_client.get("/threads/1/messages").json()[0]["content"] == "Legacy hello"

        # Existing memory preserved with default status='pending' and indexed in FTS5
        legacy_mem = test_client.get("/memories/10").json()
        assert legacy_mem["text"] == "Legacy memory about FastAPI"
        assert legacy_mem["status"] == "pending"

        hits = test_client.get("/memories/search?q=FastAPI").json()
        assert [h["id"] for h in hits] == [10]

        # Approve and verify edit/delete still sync cleanly after migration
        assert test_client.post("/memories/10/approve").json()["status"] == "approved"
        test_client.patch("/memories/10", json={"text": "Updated legacy FastAPI note"})
        assert [
            h["id"] for h in test_client.get("/memories/search?q=Updated").json()
        ] == [10]


def test_ollama_private_memory_turn_never_leaks_to_cloud_history(client, mock_http):
    client.put("/providers/groq/key", json={"api_key": "groq-test-key"})
    thread_id = client.post("/threads", json={"title": "Private history guard"}).json()[
        "id"
    ]

    # Approved private memory
    client.post(
        "/memories",
        json={
            "text": "My bank PIN is 998877",
            "tags": "bank, pin",
            "privacy_level": "private",
            "status": "approved",
        },
    )

    sent_payloads = []

    def handler(request: httpx.Request) -> httpx.Response:
        body = json.loads(request.content.decode())
        sent_payloads.append((str(request.url), body))
        if "localhost:11434" in str(request.url):
            return _sse_response("Your bank PIN 998877 is stored locally.")
        return _sse_response("Cloud reply without private history.")

    mock_http["handler"] = handler

    # Turn 1 (Ollama): uses private memory -> both question and reply must be marked private
    r1 = client.post(
        f"/threads/{thread_id}/chat",
        json={
            "provider": "ollama",
            "model": "llama3.2:1b",
            "content": "What is my bank PIN?",
        },
    )
    assert r1.status_code == 200

    # Turn 2 (Cloud Groq) in the SAME thread: must NOT see Turn 1 question OR Ollama reply OR memory
    r2 = client.post(
        f"/threads/{thread_id}/chat",
        json={
            "provider": "groq",
            "model": "openai/gpt-oss-120b",
            "content": "What did I ask earlier about my bank PIN?",
        },
    )
    assert r2.status_code == 200

    groq_messages_text = json.dumps(sent_payloads[1][1]["messages"])
    assert "998877" not in groq_messages_text
    assert "What is my bank PIN?" not in groq_messages_text
    assert "Your bank PIN 998877 is stored locally." not in groq_messages_text

    # Turn 3 (Ollama again) in the SAME thread: DOES still receive Turn 1 history
    r3 = client.post(
        f"/threads/{thread_id}/chat",
        json={
            "provider": "ollama",
            "model": "llama3.2:1b",
            "content": "Repeat my earlier question.",
        },
    )
    assert r3.status_code == 200
    ollama_turn3_text = json.dumps(sent_payloads[2][1]["messages"])
    assert "What is my bank PIN?" in ollama_turn3_text
    assert "Your bank PIN 998877 is stored locally." in ollama_turn3_text
