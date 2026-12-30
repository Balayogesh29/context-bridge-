from collections.abc import Sequence

DEFAULT_SYSTEM_PROMPT = (
    "You are ContextBridge, a helpful AI assistant. "
    "Use the conversation history provided to give clear, accurate answers."
)
MAX_HISTORY_MESSAGES = 20
MAX_MEMORIES = 4


def _filter_memories(
    memories: Sequence[str | dict] | None,
    provider: str | None,
) -> list[str]:
    """Keep up to 4 approved memories allowed for the target provider."""
    if not memories:
        return []
    lines: list[str] = []
    for item in memories:
        if isinstance(item, dict):
            if item.get("status") != "approved":
                continue
            privacy = item.get("privacy_level", "private")
            if provider is not None and provider != "ollama" and privacy != "cloud":
                continue
            text = str(item.get("text", "")).strip()
        else:
            text = str(item).strip()
        if text:
            lines.append(text)
            if len(lines) >= MAX_MEMORIES:
                break
    return lines


def build_messages(
    history: Sequence[dict[str, str]],
    new_content: str,
    *,
    system_prompt: str = DEFAULT_SYSTEM_PROMPT,
    memories: Sequence[str | dict] | None = None,
    provider: str | None = None,
) -> list[dict[str, str]]:
    """Build chat messages: system prompt + up to 4 approved memories + last 20 messages + new message."""
    messages: list[dict[str, str]] = [{"role": "system", "content": system_prompt}]

    memory_lines = _filter_memories(memories, provider)
    if memory_lines:
        messages.append(
            {
                "role": "system",
                "content": "Relevant user memories:\n"
                + "\n".join(f"- {line}" for line in memory_lines),
            }
        )

    recent_history = history[-MAX_HISTORY_MESSAGES:]
    for item in recent_history:
        if (
            provider is not None
            and provider != "ollama"
            and item.get("is_private")
        ):
            continue
        messages.append({"role": item["role"], "content": item["content"]})

    messages.append({"role": "user", "content": new_content})
    return messages


def load_recent_messages_with_privacy(
    conn,
    thread_id: int,
    *,
    provider_id: str | None = None,
    limit: int = MAX_HISTORY_MESSAGES,
) -> tuple[list[dict[str, str]], bool]:
    """Load up to `limit` recent messages in chronological order, hiding private ones from cloud providers."""
    include_private = provider_id is None or provider_id == "ollama"
    privacy_filter = "" if include_private else "AND is_private = 0"
    rows = conn.execute(
        f"""
        SELECT role, content, is_private
        FROM (
            SELECT id, role, content, is_private
            FROM messages
            WHERE thread_id = ? {privacy_filter}
            ORDER BY id DESC
            LIMIT ?
        )
        ORDER BY id ASC
        """,
        (thread_id, limit),
    ).fetchall()
    has_private = any(bool(row["is_private"]) for row in rows)
    messages = [{"role": row["role"], "content": row["content"]} for row in rows]
    return messages, has_private


def load_recent_messages(
    conn,
    thread_id: int,
    limit: int = MAX_HISTORY_MESSAGES,
    *,
    provider_id: str | None = None,
) -> list[dict[str, str]]:
    """Load the most recent messages for a thread in chronological order."""
    messages, _ = load_recent_messages_with_privacy(
        conn, thread_id, provider_id=provider_id, limit=limit
    )
    return messages
