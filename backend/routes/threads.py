from fastapi import APIRouter, HTTPException
from pydantic import BaseModel, Field, field_validator

from database import connect
from providers import ALLOWED_PROVIDERS

router = APIRouter(prefix="/threads", tags=["threads"])


class NewThread(BaseModel):
    title: str = Field(min_length=1)


class RenameThread(BaseModel):
    title: str = Field(min_length=1)


ALLOWED_ROLES = ("user", "assistant")


class NewMessage(BaseModel):
    role: str = Field(min_length=1)
    provider: str | None = None
    model: str | None = None
    content: str = Field(min_length=1)

    @field_validator("role")
    @classmethod
    def validate_role(cls, value: str) -> str:
        role = value.strip()
        if role not in ALLOWED_ROLES:
            raise ValueError(f"Role must be one of: {', '.join(ALLOWED_ROLES)}")
        return role

    @field_validator("provider")
    @classmethod
    def validate_provider(cls, value: str | None) -> str | None:
        if value is None:
            return None
        provider = value.strip()
        if provider not in ALLOWED_PROVIDERS:
            raise ValueError(
                f"Provider must be one of: {', '.join(ALLOWED_PROVIDERS)}"
            )
        return provider

    @field_validator("model")
    @classmethod
    def validate_model(cls, value: str | None) -> str | None:
        if value is None:
            return None
        model = value.strip()
        if not model:
            raise ValueError("Model cannot be empty")
        return model

    @field_validator("content")
    @classmethod
    def validate_content(cls, value: str) -> str:
        if not value.strip():
            raise ValueError("Content cannot be empty")
        return value


def _get_thread_or_404(conn, thread_id: int) -> dict:
    row = conn.execute("SELECT * FROM threads WHERE id = ?", (thread_id,)).fetchone()
    if row is None:
        raise HTTPException(status_code=404, detail="Thread not found")
    return dict(row)


@router.get("")
def list_threads():
    with connect() as conn:
        rows = conn.execute("SELECT * FROM threads ORDER BY id DESC").fetchall()
    return [dict(row) for row in rows]


@router.post("", status_code=201)
def create_thread(thread: NewThread):
    title = thread.title.strip()
    if not title:
        raise HTTPException(status_code=422, detail="Title cannot be empty")
    with connect() as conn:
        cur = conn.execute("INSERT INTO threads (title) VALUES (?)", (title,))
        row = conn.execute(
            "SELECT * FROM threads WHERE id = ?", (cur.lastrowid,)
        ).fetchone()
    return dict(row)


@router.get("/{thread_id}")
def get_thread(thread_id: int):
    with connect() as conn:
        return _get_thread_or_404(conn, thread_id)


@router.patch("/{thread_id}")
def rename_thread(thread_id: int, body: RenameThread):
    title = body.title.strip()
    if not title:
        raise HTTPException(status_code=422, detail="Title cannot be empty")
    with connect() as conn:
        _get_thread_or_404(conn, thread_id)
        conn.execute("UPDATE threads SET title = ? WHERE id = ?", (title, thread_id))
        row = conn.execute(
            "SELECT * FROM threads WHERE id = ?", (thread_id,)
        ).fetchone()
    return dict(row)


@router.delete("/{thread_id}")
def delete_thread(thread_id: int):
    with connect() as conn:
        _get_thread_or_404(conn, thread_id)
        conn.execute("DELETE FROM threads WHERE id = ?", (thread_id,))
    return {"deleted": True, "id": thread_id}


@router.get("/{thread_id}/messages")
def list_messages(thread_id: int):
    with connect() as conn:
        _get_thread_or_404(conn, thread_id)
        rows = conn.execute(
            "SELECT * FROM messages WHERE thread_id = ? ORDER BY id ASC",
            (thread_id,),
        ).fetchall()
        alt_rows = conn.execute(
            """
            SELECT a.message_id, a.id, a.provider, a.model, a.content, a.created_at
            FROM message_alternatives a
            JOIN messages m ON m.id = a.message_id
            WHERE m.thread_id = ?
            ORDER BY a.id ASC
            """,
            (thread_id,),
        ).fetchall()
    alts_by_msg: dict[int, list[dict]] = {}
    for alt in alt_rows:
        alt_dict = dict(alt)
        msg_id = alt_dict.pop("message_id")
        alts_by_msg.setdefault(msg_id, []).append(alt_dict)

    result = []
    for row in rows:
        msg = dict(row)
        msg["alternatives"] = alts_by_msg.get(msg["id"], [])
        result.append(msg)
    return result


@router.post("/{thread_id}/messages", status_code=201)
def create_message(thread_id: int, message: NewMessage):
    with connect() as conn:
        _get_thread_or_404(conn, thread_id)
        cur = conn.execute(
            """
            INSERT INTO messages (thread_id, role, provider, model, content)
            VALUES (?, ?, ?, ?, ?)
            """,
            (
                thread_id,
                message.role,
                message.provider,
                message.model,
                message.content,
            ),
        )
        row = conn.execute(
            "SELECT * FROM messages WHERE id = ?", (cur.lastrowid,)
        ).fetchone()
    return dict(row)
