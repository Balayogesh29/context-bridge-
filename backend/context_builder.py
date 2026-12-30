from collections.abc import Sequence

DEFAULT_SYSTEM_PROMPT = (
    "You are ContextBridge, a helpful AI assistant. "
    "Use the conversation history provided to give clear, accurate answers."
)
MAX_HISTORY_MESSAGES = 20


def build_messages(
    history: Sequence[dict[str, str]],
    new_content: str,
    *,
    system_prompt: str = DEFAULT_SYSTEM_PROMPT,
    memories: Sequence[str] | None = None,
) -> list[dict[str, str]]:
    """Build chat messages: system prompt (+ Part 4 memories) + last 20 messages + new message."""
    messages: list[dict[str, str]] = [{"role": "system", "content": system_prompt}]

    # Part 4 hook: inject approved memories into the prompt context here.
    if memories:
        memory_lines = [m.strip() for m in memories if m and m.strip()]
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
        messages.append({"role": item["role"], "content": item["content"]})

    messages.append({"role": "user", "content": new_content})
    return messages


def load_recent_messages(
    conn, thread_id: int, limit: int = MAX_HISTORY_MESSAGES
) -> list[dict[str, str]]:
    """Load the most recent messages for a thread in chronological order."""
    rows = conn.execute(
        """
        SELECT role, content
        FROM (
            SELECT id, role, content
            FROM messages
            WHERE thread_id = ?
            ORDER BY id DESC
            LIMIT ?
        )
        ORDER BY id ASC
        """,
        (thread_id, limit),
    ).fetchall()
    return [{"role": row["role"], "content": row["content"]} for row in rows]
