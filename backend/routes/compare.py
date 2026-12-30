import asyncio
from collections import OrderedDict
import json
from uuid import uuid4

from fastapi import APIRouter, HTTPException
from fastapi.responses import StreamingResponse
from pydantic import BaseModel, Field, field_validator

from context_builder import build_messages, load_recent_messages_with_privacy
from database import connect
from key_vault import get_api_key
from memory_store import search_memories_for_chat
from provider_client import (
    ProviderClientError,
    async_fetch_models,
    async_stream_chat,
    pick_chat_candidates,
)
from providers import ALLOWED_PROVIDERS, PROVIDERS

router = APIRouter(tags=["compare"])

MAX_PENDING_RUNS = 50
_PENDING_RUNS: OrderedDict[str, dict] = OrderedDict()


def _store_pending_run(run_id: str, data: dict) -> None:
    _PENDING_RUNS[run_id] = data
    _PENDING_RUNS.move_to_end(run_id)
    while len(_PENDING_RUNS) > MAX_PENDING_RUNS:
        _PENDING_RUNS.popitem(last=False)


class AskAllRequest(BaseModel):
    content: str = Field(min_length=1)
    providers: list[str] | None = None
    models: dict[str, str] | None = None

    @field_validator("content")
    @classmethod
    def validate_content(cls, value: str) -> str:
        if not value.strip():
            raise ValueError("Content cannot be empty")
        return value

    @field_validator("providers")
    @classmethod
    def validate_providers(cls, value: list[str] | None) -> list[str] | None:
        if value is None:
            return None
        cleaned: list[str] = []
        seen: set[str] = set()
        for item in value:
            pid = item.strip()
            if pid not in ALLOWED_PROVIDERS:
                raise ValueError(
                    f"Provider must be one of: {', '.join(ALLOWED_PROVIDERS)}"
                )
            if pid not in seen:
                seen.add(pid)
                cleaned.append(pid)
        if not cleaned:
            raise ValueError("At least one provider must be selected")
        return cleaned

    @field_validator("models")
    @classmethod
    def validate_models(cls, value: dict[str, str] | None) -> dict[str, str] | None:
        if value is None:
            return None
        cleaned: dict[str, str] = {}
        for pid, model_name in value.items():
            clean_pid = pid.strip()
            if clean_pid not in ALLOWED_PROVIDERS:
                raise ValueError(
                    f"Provider must be one of: {', '.join(ALLOWED_PROVIDERS)}"
                )
            clean_model = model_name.strip()
            if not clean_model:
                raise ValueError(f"Model for '{clean_pid}' cannot be empty")
            cleaned[clean_pid] = clean_model
        return cleaned


class AlternativeInput(BaseModel):
    provider: str = Field(min_length=1)
    model: str = Field(min_length=1)
    content: str = Field(min_length=1)

    @field_validator("provider")
    @classmethod
    def validate_provider(cls, value: str) -> str:
        pid = value.strip()
        if pid not in ALLOWED_PROVIDERS:
            raise ValueError(
                f"Provider must be one of: {', '.join(ALLOWED_PROVIDERS)}"
            )
        return pid

    @field_validator("model")
    @classmethod
    def validate_model(cls, value: str) -> str:
        cleaned = value.strip()
        if not cleaned:
            raise ValueError("Model cannot be empty")
        return cleaned

    @field_validator("content")
    @classmethod
    def validate_content(cls, value: str) -> str:
        if not value.strip():
            raise ValueError("Content cannot be empty")
        return value


class SelectAnswerRequest(BaseModel):
    run_id: str | None = None
    provider: str = Field(min_length=1)
    thread_id: int | None = None
    title: str | None = None
    question: str | None = None
    model: str | None = None
    content: str | None = None
    alternatives: list[AlternativeInput] | None = None
    is_private: bool = False

    @field_validator("provider")
    @classmethod
    def validate_provider(cls, value: str) -> str:
        pid = value.strip()
        if pid not in ALLOWED_PROVIDERS:
            raise ValueError(
                f"Provider must be one of: {', '.join(ALLOWED_PROVIDERS)}"
            )
        return pid

    @field_validator("title")
    @classmethod
    def validate_title(cls, value: str | None) -> str | None:
        if value is None:
            return None
        cleaned = value.strip()
        return cleaned or None

    @field_validator("model")
    @classmethod
    def validate_model(cls, value: str | None) -> str | None:
        if value is None:
            return None
        cleaned = value.strip()
        if not cleaned:
            raise ValueError("Model cannot be empty")
        return cleaned

    @field_validator("question")
    @classmethod
    def validate_question(cls, value: str | None) -> str | None:
        if value is None:
            return None
        if not value.strip():
            raise ValueError("Question cannot be empty")
        return value

    @field_validator("content")
    @classmethod
    def validate_content(cls, value: str | None) -> str | None:
        if value is None:
            return None
        if not value.strip():
            raise ValueError("Content cannot be empty")
        return value


def _format_sse(event: str, data: dict) -> str:
    return f"event: {event}\ndata: {json.dumps(data)}\n\n"


def _build_provider_context(
    thread_id: int | None,
    provider_id: str,
    question: str,
) -> tuple[list[dict[str, str]], list[int], bool]:
    """Build per-provider messages + memory IDs + whether private context was used."""
    if thread_id is None:
        return build_messages([], question, provider=provider_id), [], False

    with connect() as conn:
        history, used_private_history = load_recent_messages_with_privacy(
            conn, thread_id, provider_id=provider_id
        )
        used_memories = search_memories_for_chat(conn, question, provider_id)

    messages = build_messages(
        history,
        question,
        memories=used_memories,
        provider=provider_id,
    )
    memory_ids = [m["id"] for m in used_memories]
    used_private_memory = any(
        m.get("privacy_level") == "private" for m in used_memories
    )
    used_private = (provider_id == "ollama") and (
        used_private_memory or used_private_history
    )
    return messages, memory_ids, used_private


async def _prepare_eligible_providers(
    requested_providers: list[str],
    requested_models: dict[str, str],
) -> tuple[list[tuple[str, str | None, str | None]], dict[str, str]]:
    """Return ([(provider_id, api_key, pre_resolved_model)], skipped_reasons)."""
    eligible: list[tuple[str, str | None, str | None]] = []
    skipped: dict[str, str] = {}

    for pid in requested_providers:
        spec = PROVIDERS[pid]
        if spec.requires_key:
            api_key = get_api_key(pid)
            if not api_key:
                skipped[pid] = "No API key saved"
                continue
            eligible.append((pid, api_key, requested_models.get(pid)))
            continue

        # Ollama: include only if running
        try:
            ollama_models = await async_fetch_models(spec)
        except ProviderClientError as exc:
            skipped[pid] = exc.detail
            continue
        chosen_model = requested_models.get(pid)
        if not chosen_model:
            candidates = pick_chat_candidates(ollama_models, provider_id=pid)
            if not candidates:
                skipped[pid] = "No Ollama models installed"
                continue
            chosen_model = candidates[0]
        eligible.append((pid, None, chosen_model))

    return eligible, skipped


async def _stream_parallel_compare(
    *,
    thread_id: int | None,
    body: AskAllRequest,
):
    if thread_id is not None:
        with connect() as conn:
            row = conn.execute(
                "SELECT id FROM threads WHERE id = ?", (thread_id,)
            ).fetchone()
            if row is None:
                raise HTTPException(status_code=404, detail="Thread not found")

    requested_providers = body.providers or list(ALLOWED_PROVIDERS)
    requested_models = body.models or {}
    eligible, skipped = await _prepare_eligible_providers(
        requested_providers, requested_models
    )

    if not eligible:
        raise HTTPException(
            status_code=400,
            detail="No available providers: save at least one API key or start Ollama.",
        )

    contexts: dict[str, tuple[list[dict[str, str]], list[int], bool]] = {
        pid: _build_provider_context(thread_id, pid, body.content)
        for pid, _, _ in eligible
    }

    async def event_generator():
        queue: asyncio.Queue[tuple[str, dict] | None] = asyncio.Queue()
        results: dict[str, dict] = {}
        failed: dict[str, str] = {}

        for pid, reason in skipped.items():
            yield _format_sse(
                "provider_skipped", {"provider": pid, "reason": reason}
            )

        async def run_one(
            pid: str, api_key: str | None, pre_model: str | None
        ) -> None:
            spec = PROVIDERS[pid]
            messages, memory_ids, used_private = contexts[pid]
            chosen_model = pre_model
            chunks: list[str] = []
            try:
                if not chosen_model:
                    live_models = await async_fetch_models(spec, api_key=api_key)
                    candidates = pick_chat_candidates(live_models, provider_id=pid)
                    if not candidates:
                        raise ProviderClientError(
                            502, f"No models returned by {spec.name}."
                        )
                    chosen_model = candidates[0]

                await queue.put(
                    ("start", {"provider": pid, "model": chosen_model})
                )

                async for delta in async_stream_chat(
                    spec, chosen_model, messages, api_key=api_key
                ):
                    chunks.append(delta)
                    await queue.put(
                        (
                            "delta",
                            {
                                "provider": pid,
                                "model": chosen_model,
                                "delta": delta,
                            },
                        )
                    )

                full_text = "".join(chunks)
                if not full_text.strip():
                    raise ProviderClientError(
                        502, f"{spec.name} returned an empty response."
                    )

                results[pid] = {
                    "provider": pid,
                    "model": chosen_model,
                    "content": full_text,
                    "memory_ids": memory_ids,
                    "is_private": used_private,
                }
                await queue.put(
                    (
                        "provider_done",
                        {
                            "provider": pid,
                            "model": chosen_model,
                            "content": full_text,
                            "memory_ids": memory_ids,
                        },
                    )
                )
            except ProviderClientError as exc:
                failed[pid] = exc.detail
                await queue.put(
                    (
                        "provider_error",
                        {
                            "provider": pid,
                            "model": chosen_model,
                            "status_code": exc.status_code,
                            "detail": exc.detail,
                        },
                    )
                )
            except Exception:
                msg = f"Unexpected error while querying {spec.name}."
                failed[pid] = msg
                await queue.put(
                    (
                        "provider_error",
                        {
                            "provider": pid,
                            "model": chosen_model,
                            "status_code": 502,
                            "detail": msg,
                        },
                    )
                )

        async def run_all_and_signal() -> None:
            tasks = [
                asyncio.create_task(run_one(pid, api_key, pre_model))
                for pid, api_key, pre_model in eligible
            ]
            try:
                await asyncio.gather(*tasks, return_exceptions=True)
            finally:
                await queue.put(None)

        runner = asyncio.create_task(run_all_and_signal())
        try:
            while True:
                item = await queue.get()
                if item is None:
                    break
                ev_name, ev_data = item
                yield _format_sse(ev_name, ev_data)

            run_id = uuid4().hex
            _store_pending_run(
                run_id,
                {
                    "thread_id": thread_id,
                    "question": body.content,
                    "results": results,
                    "failed": failed,
                    "skipped": skipped,
                },
            )
            yield _format_sse(
                "done",
                {
                    "done": True,
                    "run_id": run_id,
                    "thread_id": thread_id,
                    "succeeded": list(results.keys()),
                    "failed": failed,
                    "skipped": skipped,
                },
            )
        finally:
            if not runner.done():
                runner.cancel()

    return StreamingResponse(event_generator(), media_type="text/event-stream")


@router.post("/ask-all")
async def ask_all(body: AskAllRequest):
    return await _stream_parallel_compare(thread_id=None, body=body)


@router.post("/threads/{thread_id}/compare")
async def compare_in_thread(thread_id: int, body: AskAllRequest):
    return await _stream_parallel_compare(thread_id=thread_id, body=body)


@router.post("/compare/select", status_code=201)
def select_answer(body: SelectAnswerRequest):
    if body.run_id is not None:
        pending = _PENDING_RUNS.get(body.run_id)
        if pending is None:
            raise HTTPException(
                status_code=404, detail="Compare run not found or expired"
            )
        chosen = pending["results"].get(body.provider)
        if chosen is None:
            fail_reason = pending["failed"].get(body.provider) or pending["skipped"].get(
                body.provider
            )
            detail = (
                f"No successful answer from '{body.provider}'"
                + (f": {fail_reason}" if fail_reason else "")
            )
            raise HTTPException(status_code=400, detail=detail)

        question = pending["question"]
        chosen_model = chosen["model"]
        chosen_content = chosen["content"]
        is_private = bool(chosen["is_private"])
        target_thread_id = (
            body.thread_id if body.thread_id is not None else pending["thread_id"]
        )
        alternatives = [
            {
                "provider": pid,
                "model": ans["model"],
                "content": ans["content"],
            }
            for pid, ans in pending["results"].items()
            if pid != body.provider
        ]
    else:
        if not body.question or not body.model or not body.content:
            raise HTTPException(
                status_code=422,
                detail="Provide either run_id, or question, model, and content.",
            )
        question = body.question
        chosen_model = body.model
        chosen_content = body.content
        is_private = body.is_private
        target_thread_id = body.thread_id
        alternatives = [
            {
                "provider": alt.provider,
                "model": alt.model,
                "content": alt.content,
            }
            for alt in (body.alternatives or [])
            if alt.provider != body.provider
        ]

    privacy_flag = 1 if is_private else 0
    with connect() as conn:
        if target_thread_id is None:
            default_title = body.title or question.strip()[:60] or "New chat"
            thread_cur = conn.execute(
                "INSERT INTO threads (title) VALUES (?)", (default_title,)
            )
            target_thread_id = thread_cur.lastrowid
        else:
            row = conn.execute(
                "SELECT id FROM threads WHERE id = ?", (target_thread_id,)
            ).fetchone()
            if row is None:
                raise HTTPException(status_code=404, detail="Thread not found")

        user_cur = conn.execute(
            """
            INSERT INTO messages (thread_id, role, provider, model, content, is_private)
            VALUES (?, ?, ?, ?, ?, ?)
            """,
            (
                target_thread_id,
                "user",
                body.provider,
                chosen_model,
                question,
                privacy_flag,
            ),
        )
        assistant_cur = conn.execute(
            """
            INSERT INTO messages (thread_id, role, provider, model, content, is_private)
            VALUES (?, ?, ?, ?, ?, ?)
            """,
            (
                target_thread_id,
                "assistant",
                body.provider,
                chosen_model,
                chosen_content,
                privacy_flag,
            ),
        )
        assistant_id = assistant_cur.lastrowid

        for alt in alternatives:
            conn.execute(
                """
                INSERT INTO message_alternatives (message_id, provider, model, content)
                VALUES (?, ?, ?, ?)
                """,
                (assistant_id, alt["provider"], alt["model"], alt["content"]),
            )

        user_row = conn.execute(
            "SELECT * FROM messages WHERE id = ?", (user_cur.lastrowid,)
        ).fetchone()
        assistant_row = conn.execute(
            "SELECT * FROM messages WHERE id = ?", (assistant_id,)
        ).fetchone()
        alt_rows = conn.execute(
            "SELECT * FROM message_alternatives WHERE message_id = ? ORDER BY id ASC",
            (assistant_id,),
        ).fetchall()

    if body.run_id is not None:
        _PENDING_RUNS.pop(body.run_id, None)

    return {
        "thread_id": target_thread_id,
        "user_message": dict(user_row),
        "assistant_message": dict(assistant_row),
        "alternatives": [dict(r) for r in alt_rows],
    }
