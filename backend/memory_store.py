from collections.abc import Sequence
import sqlite3
import unicodedata

ALLOWED_PRIVACY_LEVELS = ("private", "cloud")
ALLOWED_MEMORY_STATUSES = ("pending", "approved")
DEFAULT_PRIVACY_LEVEL = "private"
DEFAULT_MEMORY_STATUS = "pending"
MAX_QUERY_TOKENS = 32
MAX_CHAT_MEMORIES = 4


def _tokenize_query(text: str) -> list[str]:
    """Split text into Unicode word/number tokens while dropping symbols and punctuation."""
    tokens: list[str] = []
    seen: set[str] = set()
    buf: list[str] = []

    def flush() -> None:
        if not buf:
            return
        token = "".join(buf)
        buf.clear()
        lowered = token.lower()
        if lowered not in seen:
            seen.add(lowered)
            tokens.append(token)

    for ch in text:
        if unicodedata.category(ch)[0] in ("L", "N", "M"):
            buf.append(ch)
        else:
            flush()
            if len(tokens) >= MAX_QUERY_TOKENS:
                break
    flush()
    return tokens[:MAX_QUERY_TOKENS]


def build_safe_fts_query(query: str) -> str | None:
    """Convert raw user text into a safe FTS5 MATCH expression, or None if no tokens."""
    tokens = _tokenize_query(query)
    if not tokens:
        return None
    quoted = ['"' + token.replace('"', '""') + '"' for token in tokens]
    return " OR ".join(quoted)


def fetch_memory_by_id(conn: sqlite3.Connection, memory_id: int) -> dict | None:
    """Fetch a single memory row by ID, or None if missing."""
    row = conn.execute("SELECT * FROM memories WHERE id = ?", (memory_id,)).fetchone()
    return dict(row) if row is not None else None


def search_memories(
    conn: sqlite3.Connection,
    query: str,
    *,
    status: str | None = None,
    privacy_levels: Sequence[str] | None = None,
    limit: int = 20,
    suppress_errors: bool = False,
) -> list[dict]:
    """Search memories via FTS5 with safe tokenization and parameterized filters."""
    fts_query = build_safe_fts_query(query)
    if not fts_query:
        return []

    clauses = ["memories_fts MATCH ?"]
    params: list = [fts_query]

    if status is not None:
        clauses.append("m.status = ?")
        params.append(status)

    if privacy_levels is not None:
        if not privacy_levels:
            return []
        placeholders = ", ".join("?" for _ in privacy_levels)
        clauses.append(f"m.privacy_level IN ({placeholders})")
        params.extend(privacy_levels)

    params.append(limit)
    sql = f"""
        SELECT m.*
        FROM memories_fts f
        JOIN memories m ON m.id = f.rowid
        WHERE {' AND '.join(clauses)}
        ORDER BY bm25(memories_fts) ASC, m.id DESC
        LIMIT ?
    """
    try:
        rows = conn.execute(sql, params).fetchall()
    except sqlite3.Error:
        if suppress_errors:
            return []
        raise
    return [dict(row) for row in rows]


def search_memories_for_chat(
    conn: sqlite3.Connection,
    query: str,
    provider_id: str,
    limit: int = MAX_CHAT_MEMORIES,
) -> list[dict]:
    """Retrieve approved memories permitted for the target provider, failing open to []."""
    allowed_privacy = (
        ("private", "cloud") if provider_id == "ollama" else ("cloud",)
    )
    return search_memories(
        conn,
        query,
        status="approved",
        privacy_levels=allowed_privacy,
        limit=limit,
        suppress_errors=True,
    )
