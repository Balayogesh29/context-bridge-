import json

from fastapi import APIRouter, HTTPException
from fastapi.responses import StreamingResponse
from pydantic import BaseModel, Field, field_validator

from context_builder import build_messages, load_recent_messages_with_privacy
from database import connect
from key_vault import get_api_key
from memory_store import search_memories_for_chat
from provider_client import ProviderClientError, open_chat_stream
from providers import ALLOWED_PROVIDERS, PROVIDERS, ProviderSpec

router = APIRouter(prefix="/threads", tags=["chat"])


class ChatRequest(BaseModel):
    provider: str = Field(min_length=1)
    model: str = Field(min_length=1)
    content: str = Field(min_length=1)

    @field_validator("provider")
    @classmethod
    def validate_provider(cls, value: str) -> str:
        provider = value.strip()
        if provider not in ALLOWED_PROVIDERS:
            raise ValueError(
                f"Provider must be one of: {', '.join(ALLOWED_PROVIDERS)}"
            )
        return provider

    @field_validator("model")
    @classmethod
    def validate_model(cls, value: str) -> str:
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


def _require_key_for_chat(spec: ProviderSpec) -> str | None:
    if not spec.requires_key:
        return None
    api_key = get_api_key(spec.id)
    if not api_key:
        raise HTTPException(
            status_code=400,
            detail=f"Missing API key for {spec.name}. Save an API key first.",
        )
    return api_key


def _format_sse(event: str, data: dict) -> str:
    return f"event: {event}\ndata: {json.dumps(data)}\n\n"


def _save_chat_turn(
    thread_id: int,
    provider_id: str,
    model: str,
    user_content: str,
    assistant_content: str,
    *,
    is_private: bool = False,
) -> tuple[dict, dict]:
    privacy_flag = 1 if is_private else 0
    with connect() as conn:
        thread_row = conn.execute(
            "SELECT id FROM threads WHERE id = ?", (thread_id,)
        ).fetchone()
        if thread_row is None:
            raise HTTPException(status_code=404, detail="Thread not found")

        user_cur = conn.execute(
            """
            INSERT INTO messages (thread_id, role, provider, model, content, is_private)
            VALUES (?, ?, ?, ?, ?, ?)
            """,
            (thread_id, "user", provider_id, model, user_content, privacy_flag),
        )
        assistant_cur = conn.execute(
            """
            INSERT INTO messages (thread_id, role, provider, model, content, is_private)
            VALUES (?, ?, ?, ?, ?, ?)
            """,
            (thread_id, "assistant", provider_id, model, assistant_content, privacy_flag),
        )
        user_row = conn.execute(
            "SELECT * FROM messages WHERE id = ?", (user_cur.lastrowid,)
        ).fetchone()
        assistant_row = conn.execute(
            "SELECT * FROM messages WHERE id = ?", (assistant_cur.lastrowid,)
        ).fetchone()
    return dict(user_row), dict(assistant_row)


@router.post("/{thread_id}/chat")
def chat_in_thread(thread_id: int, body: ChatRequest):
    spec = PROVIDERS[body.provider]
    api_key = _require_key_for_chat(spec)

    with connect() as conn:
        thread_row = conn.execute(
            "SELECT id FROM threads WHERE id = ?", (thread_id,)
        ).fetchone()
        if thread_row is None:
            raise HTTPException(status_code=404, detail="Thread not found")
        history, used_private_history = load_recent_messages_with_privacy(
            conn, thread_id, provider_id=spec.id
        )
        used_memories = search_memories_for_chat(conn, body.content, spec.id)

    messages = build_messages(
        history,
        body.content,
        memories=used_memories,
        provider=spec.id,
    )
    used_memory_ids = [m["id"] for m in used_memories]
    used_private_memory = any(
        m.get("privacy_level") == "private" for m in used_memories
    )
    turn_is_private = (spec.id == "ollama") and (
        used_private_memory or used_private_history
    )

    try:
        stream = open_chat_stream(
            spec,
            body.model,
            messages,
            api_key=api_key,
        )
    except ProviderClientError as exc:
        raise HTTPException(status_code=exc.status_code, detail=exc.detail) from exc

    def event_generator():
        chunks: list[str] = []
        try:
            for delta in stream.iter_deltas():
                chunks.append(delta)
                yield _format_sse("delta", {"delta": delta})

            full_reply = "".join(chunks)
            if not full_reply.strip():
                yield _format_sse(
                    "error",
                    {"detail": f"{spec.name} returned an empty response."},
                )
                return

            user_msg, assistant_msg = _save_chat_turn(
                thread_id,
                spec.id,
                body.model,
                body.content,
                full_reply,
                is_private=turn_is_private,
            )
            yield _format_sse(
                "done",
                {
                    "done": True,
                    "thread_id": thread_id,
                    "provider": spec.id,
                    "model": body.model,
                    "memory_ids": used_memory_ids,
                    "user_message": user_msg,
                    "assistant_message": assistant_msg,
                },
            )
        except ProviderClientError as exc:
            yield _format_sse("error", {"detail": exc.detail})
        except HTTPException as exc:
            yield _format_sse("error", {"detail": str(exc.detail)})
        finally:
            stream.close()

    return StreamingResponse(event_generator(), media_type="text/event-stream")
