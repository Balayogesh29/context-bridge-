from dataclasses import dataclass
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


@dataclass(frozen=True)
class ProviderSpec:
    """Configuration metadata for a supported LLM provider."""

    id: ProviderId
    name: str
    base_url: str
    chat_base_url: str
    requires_key: bool
    models_path: str


PROVIDERS: dict[str, ProviderSpec] = {
    "gemini": ProviderSpec(
        id="gemini",
        name="Gemini",
        base_url="https://generativelanguage.googleapis.com/v1beta/openai/",
        chat_base_url="https://generativelanguage.googleapis.com/v1beta/openai/",
        requires_key=True,
        models_path="/models",
    ),
    "groq": ProviderSpec(
        id="groq",
        name="Groq",
        base_url="https://api.groq.com/openai/v1",
        chat_base_url="https://api.groq.com/openai/v1",
        requires_key=True,
        models_path="/models",
    ),
    "mistral": ProviderSpec(
        id="mistral",
        name="Mistral",
        base_url="https://api.mistral.ai/v1",
        chat_base_url="https://api.mistral.ai/v1",
        requires_key=True,
        models_path="/models",
    ),
    "openrouter": ProviderSpec(
        id="openrouter",
        name="OpenRouter",
        base_url="https://openrouter.ai/api/v1",
        chat_base_url="https://openrouter.ai/api/v1",
        requires_key=True,
        models_path="/models",
    ),
    "nvidia": ProviderSpec(
        id="nvidia",
        name="NVIDIA NIM",
        base_url="https://integrate.api.nvidia.com/v1",
        chat_base_url="https://integrate.api.nvidia.com/v1",
        requires_key=True,
        models_path="/models",
    ),
    "ollama": ProviderSpec(
        id="ollama",
        name="Ollama",
        base_url="http://localhost:11434",
        chat_base_url="http://localhost:11434/v1",
        requires_key=False,
        models_path="/api/tags",
    ),
}


def get_provider_spec(provider_id: str) -> ProviderSpec | None:
    """Return the provider configuration for a given ID, or None if unknown."""
    return PROVIDERS.get(provider_id)
