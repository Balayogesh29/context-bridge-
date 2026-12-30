from fastapi import APIRouter, HTTPException, Query
from pydantic import BaseModel, Field, field_validator

from database import connect
from memory_store import (
    ALLOWED_MEMORY_STATUSES,
    ALLOWED_PRIVACY_LEVELS,
    DEFAULT_MEMORY_STATUS,
    DEFAULT_PRIVACY_LEVEL,
    fetch_memory_by_id,
    search_memories,
)

router = APIRouter(prefix="/memories", tags=["memories"])


def _validate_privacy(value: str) -> str:
    cleaned = value.strip()
    if cleaned not in ALLOWED_PRIVACY_LEVELS:
        raise ValueError(
            f"privacy_level must be one of: {', '.join(ALLOWED_PRIVACY_LEVELS)}"
        )
    return cleaned


def _validate_status(value: str) -> str:
    cleaned = value.strip()
    if cleaned not in ALLOWED_MEMORY_STATUSES:
        raise ValueError(
            f"status must be one of: {', '.join(ALLOWED_MEMORY_STATUSES)}"
        )
    return cleaned


def _clean_optional_tags(value: str | None) -> str | None:
    if value is None:
        return None
    cleaned = value.strip()
    return cleaned or None


class NewMemory(BaseModel):
    text: str = Field(min_length=1)
    tags: str | None = None
    privacy_level: str = DEFAULT_PRIVACY_LEVEL
    status: str = DEFAULT_MEMORY_STATUS
    source_thread: int | None = None

    @field_validator("text")
    @classmethod
    def validate_text(cls, value: str) -> str:
        cleaned = value.strip()
        if not cleaned:
            raise ValueError("Memory text cannot be empty")
        return cleaned

    @field_validator("tags")
    @classmethod
    def validate_tags(cls, value: str | None) -> str | None:
        return _clean_optional_tags(value)

    @field_validator("privacy_level")
    @classmethod
    def validate_privacy_level(cls, value: str) -> str:
        return _validate_privacy(value)

    @field_validator("status")
    @classmethod
    def validate_status(cls, value: str) -> str:
        return _validate_status(value)


class EditMemory(BaseModel):
    text: str | None = None
    tags: str | None = None
    privacy_level: str | None = None
    status: str | None = None

    @field_validator("text")
    @classmethod
    def validate_text(cls, value: str | None) -> str | None:
        if value is None:
            return None
        cleaned = value.strip()
        if not cleaned:
            raise ValueError("Memory text cannot be empty")
        return cleaned

    @field_validator("tags")
    @classmethod
    def validate_tags(cls, value: str | None) -> str | None:
        return _clean_optional_tags(value)

    @field_validator("privacy_level")
    @classmethod
    def validate_privacy_level(cls, value: str | None) -> str | None:
        if value is None:
            return None
        return _validate_privacy(value)

    @field_validator("status")
    @classmethod
    def validate_status(cls, value: str | None) -> str | None:
        if value is None:
            return None
        return _validate_status(value)


def _get_memory_or_404(conn, memory_id: int) -> dict:
    row = fetch_memory_by_id(conn, memory_id)
    if row is None:
        raise HTTPException(status_code=404, detail="Memory not found")
    return row


def _validate_filter_params(
    status: str | None, privacy_level: str | None
) -> tuple[str | None, str | None]:
    clean_status = None
    if status is not None:
        try:
            clean_status = _validate_status(status)
        except ValueError as exc:
            raise HTTPException(status_code=422, detail=str(exc)) from exc

    clean_privacy = None
    if privacy_level is not None:
        try:
            clean_privacy = _validate_privacy(privacy_level)
        except ValueError as exc:
            raise HTTPException(status_code=422, detail=str(exc)) from exc

    return clean_status, clean_privacy


@router.get("")
def list_memories(
    status: str | None = None,
    privacy_level: str | None = None,
):
    clean_status, clean_privacy = _validate_filter_params(status, privacy_level)
    clauses: list[str] = []
    params: list = []
    if clean_status is not None:
        clauses.append("status = ?")
        params.append(clean_status)
    if clean_privacy is not None:
        clauses.append("privacy_level = ?")
        params.append(clean_privacy)

    where_sql = f"WHERE {' AND '.join(clauses)}" if clauses else ""
    with connect() as conn:
        rows = conn.execute(
            f"SELECT * FROM memories {where_sql} ORDER BY id DESC", params
        ).fetchall()
    return [dict(row) for row in rows]


@router.get("/search")
def search_memory_entries(
    q: str = "",
    status: str | None = None,
    privacy_level: str | None = None,
    limit: int = Query(default=20, ge=1, le=100),
):
    clean_status, clean_privacy = _validate_filter_params(status, privacy_level)
    privacy_levels = (clean_privacy,) if clean_privacy is not None else None
    with connect() as conn:
        return search_memories(
            conn,
            q,
            status=clean_status,
            privacy_levels=privacy_levels,
            limit=limit,
        )


@router.post("", status_code=201)
def create_memory(body: NewMemory):
    with connect() as conn:
        if body.source_thread is not None:
            thread_row = conn.execute(
                "SELECT id FROM threads WHERE id = ?", (body.source_thread,)
            ).fetchone()
            if thread_row is None:
                raise HTTPException(status_code=404, detail="Source thread not found")

        cur = conn.execute(
            """
            INSERT INTO memories (text, tags, privacy_level, status, source_thread)
            VALUES (?, ?, ?, ?, ?)
            """,
            (
                body.text,
                body.tags,
                body.privacy_level,
                body.status,
                body.source_thread,
            ),
        )
        return _get_memory_or_404(conn, cur.lastrowid)


@router.get("/{memory_id}")
def get_memory(memory_id: int):
    with connect() as conn:
        return _get_memory_or_404(conn, memory_id)


@router.patch("/{memory_id}")
def edit_memory(memory_id: int, body: EditMemory):
    updates: list[str] = []
    params: list = []

    if "text" in body.model_fields_set:
        if body.text is None:
            raise HTTPException(status_code=422, detail="Memory text cannot be null")
        updates.append("text = ?")
        params.append(body.text)

    if "tags" in body.model_fields_set:
        updates.append("tags = ?")
        params.append(body.tags)

    if "privacy_level" in body.model_fields_set:
        if body.privacy_level is None:
            raise HTTPException(
                status_code=422, detail="privacy_level cannot be null"
            )
        updates.append("privacy_level = ?")
        params.append(body.privacy_level)

    if "status" in body.model_fields_set:
        if body.status is None:
            raise HTTPException(status_code=422, detail="status cannot be null")
        updates.append("status = ?")
        params.append(body.status)

    if not updates:
        raise HTTPException(status_code=422, detail="No fields provided to update")

    updates.append("updated_at = CURRENT_TIMESTAMP")
    params.append(memory_id)

    with connect() as conn:
        _get_memory_or_404(conn, memory_id)
        conn.execute(
            f"UPDATE memories SET {', '.join(updates)} WHERE id = ?",
            params,
        )
        return _get_memory_or_404(conn, memory_id)


@router.post("/{memory_id}/approve")
def approve_memory(memory_id: int):
    with connect() as conn:
        _get_memory_or_404(conn, memory_id)
        conn.execute(
            """
            UPDATE memories
            SET status = 'approved', updated_at = CURRENT_TIMESTAMP
            WHERE id = ?
            """,
            (memory_id,),
        )
        return _get_memory_or_404(conn, memory_id)


@router.delete("/{memory_id}")
def delete_memory(memory_id: int):
    with connect() as conn:
        _get_memory_or_404(conn, memory_id)
        conn.execute("DELETE FROM memories WHERE id = ?", (memory_id,))
    return {"deleted": True, "id": memory_id}
