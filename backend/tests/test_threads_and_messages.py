import sys
from pathlib import Path

import pytest
from fastapi.testclient import TestClient

# Ensure backend/ is importable when running pytest from repo root or backend/
BACKEND_DIR = Path(__file__).resolve().parent.parent
if str(BACKEND_DIR) not in sys.path:
    sys.path.insert(0, str(BACKEND_DIR))

import database  # noqa: E402
from main import app  # noqa: E402


@pytest.fixture()
def client(tmp_path, monkeypatch):
    test_db = tmp_path / "test_contextbridge.db"
    monkeypatch.setattr(database, "DB_PATH", test_db)
    with TestClient(app) as test_client:
        yield test_client


def test_health(client):
    res = client.get("/health")
    assert res.status_code == 200
    assert res.json() == {"status": "ok"}


def test_create_get_and_list_threads(client):
    created = client.post("/threads", json={"title": "First chat"})
    assert created.status_code == 201
    thread = created.json()
    assert thread["title"] == "First chat"
    assert isinstance(thread["id"], int)

    listed = client.get("/threads")
    assert listed.status_code == 200
    assert len(listed.json()) == 1
    assert listed.json()[0]["id"] == thread["id"]

    fetched = client.get(f"/threads/{thread['id']}")
    assert fetched.status_code == 200
    assert fetched.json()["title"] == "First chat"


def test_rename_thread(client):
    thread_id = client.post("/threads", json={"title": "Old title"}).json()["id"]
    res = client.patch(f"/threads/{thread_id}", json={"title": "New title"})
    assert res.status_code == 200
    assert res.json()["title"] == "New title"

    fetched = client.get(f"/threads/{thread_id}")
    assert fetched.status_code == 200
    assert fetched.json()["title"] == "New title"


def test_save_and_load_messages(client):
    thread_id = client.post("/threads", json={"title": "LLM chat"}).json()["id"]

    m1 = client.post(
        f"/threads/{thread_id}/messages",
        json={
            "role": "user",
            "provider": "groq",
            "model": "llama-3.3-70b-versatile",
            "content": "Hello!",
        },
    )
    assert m1.status_code == 201
    assert m1.json()["role"] == "user"
    assert m1.json()["provider"] == "groq"
    assert m1.json()["model"] == "llama-3.3-70b-versatile"
    assert m1.json()["content"] == "Hello!"

    m2 = client.post(
        f"/threads/{thread_id}/messages",
        json={
            "role": "assistant",
            "provider": "groq",
            "model": "llama-3.3-70b-versatile",
            "content": "Hi there!",
        },
    )
    assert m2.status_code == 201

    res = client.get(f"/threads/{thread_id}/messages")
    assert res.status_code == 200
    msgs = res.json()
    assert len(msgs) == 2
    assert [m["content"] for m in msgs] == ["Hello!", "Hi there!"]
    assert [m["role"] for m in msgs] == ["user", "assistant"]


def test_delete_thread_cascades_messages(client):
    thread_id = client.post("/threads", json={"title": "Temp chat"}).json()["id"]
    client.post(
        f"/threads/{thread_id}/messages",
        json={"role": "user", "content": "Will be deleted"},
    )
    client.post(
        f"/threads/{thread_id}/messages",
        json={"role": "assistant", "content": "Also deleted"},
    )

    with database.connect() as conn:
        before_count = conn.execute(
            "SELECT COUNT(*) FROM messages WHERE thread_id = ?", (thread_id,)
        ).fetchone()[0]
    assert before_count == 2

    deleted = client.delete(f"/threads/{thread_id}")
    assert deleted.status_code == 200
    assert deleted.json() == {"deleted": True, "id": thread_id}

    with database.connect() as conn:
        after_count = conn.execute(
            "SELECT COUNT(*) FROM messages WHERE thread_id = ?", (thread_id,)
        ).fetchone()[0]
    assert after_count == 0

    assert client.get(f"/threads/{thread_id}").status_code == 404
    assert client.get(f"/threads/{thread_id}/messages").status_code == 404


def test_missing_thread_returns_404(client):
    assert client.get("/threads/9999").status_code == 404
    assert client.patch("/threads/9999", json={"title": "Nope"}).status_code == 404
    assert client.delete("/threads/9999").status_code == 404
    assert client.get("/threads/9999/messages").status_code == 404
    assert (
        client.post(
            "/threads/9999/messages",
            json={"role": "user", "content": "Hello"},
        ).status_code
        == 404
    )


def test_blank_title_rejected(client):
    assert client.post("/threads", json={"title": "   "}).status_code == 422
    thread_id = client.post("/threads", json={"title": "Valid"}).json()["id"]
    assert client.patch(f"/threads/{thread_id}", json={"title": "   "}).status_code == 422


@pytest.mark.parametrize(
    "payload",
    [
        {"role": "user", "content": ""},
        {"role": "user", "content": "   "},
        {"role": "", "content": "Hello"},
        {"role": "   ", "content": "Hello"},
        {"role": "system", "content": "Hello"},
        {"role": "hacker", "content": "Hello"},
        {"role": "user", "provider": "openai", "content": "Hello"},
        {"role": "user", "provider": "OpenAI", "content": "Hello"},
        {"role": "user", "provider": "", "content": "Hello"},
        {"role": "user", "provider": "   ", "content": "Hello"},
        {"role": "user", "provider": "anthropic", "content": "Hello"},
        {"role": "user", "model": "", "content": "Hello"},
        {"role": "user", "model": "   ", "content": "Hello"},
    ],
)
def test_invalid_messages_rejected(client, payload):
    thread_id = client.post("/threads", json={"title": "Validation"}).json()["id"]
    res = client.post(f"/threads/{thread_id}/messages", json=payload)
    assert res.status_code == 422


@pytest.mark.parametrize(
    "provider",
    ["gemini", "groq", "mistral", "openrouter", "nvidia", "ollama"],
)
def test_allowed_providers_accepted(client, provider):
    thread_id = client.post("/threads", json={"title": "Providers"}).json()["id"]
    res = client.post(
        f"/threads/{thread_id}/messages",
        json={
            "role": "assistant",
            "provider": provider,
            "model": "test-model",
            "content": "Response",
        },
    )
    assert res.status_code == 201
    assert res.json()["provider"] == provider


def test_messages_survive_server_restart(tmp_path, monkeypatch):
    db_file = tmp_path / "restart_test.db"
    monkeypatch.setattr(database, "DB_PATH", db_file)

    with TestClient(app) as client1:
        created = client1.post("/threads", json={"title": "Persistent chat"})
        assert created.status_code == 201
        thread_id = created.json()["id"]

        m1 = client1.post(
            f"/threads/{thread_id}/messages",
            json={
                "role": "user",
                "provider": "gemini",
                "model": "gemini-2.5-flash",
                "content": "Remember this",
            },
        )
        assert m1.status_code == 201

    with TestClient(app) as client2:
        thread_res = client2.get(f"/threads/{thread_id}")
        assert thread_res.status_code == 200
        assert thread_res.json()["title"] == "Persistent chat"

        msgs_res = client2.get(f"/threads/{thread_id}/messages")
        assert msgs_res.status_code == 200
        msgs = msgs_res.json()
        assert len(msgs) == 1
        assert msgs[0]["content"] == "Remember this"
        assert msgs[0]["provider"] == "gemini"
        assert msgs[0]["model"] == "gemini-2.5-flash"
