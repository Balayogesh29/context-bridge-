from typing import Literal

ALLOWED_PROVIDERS: tuple[str, ...] = (
    "gemini",
    "groq",
    "mistral",
    "openrouter",
    "nvidia",
    "ollama",
)

ProviderId = Literal[
    "gemini",
    "groq",
    "mistral",
    "openrouter",
    "nvidia",
    "ollama",
]
