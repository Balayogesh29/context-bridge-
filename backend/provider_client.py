import httpx

from providers import ProviderSpec

DEFAULT_TIMEOUT_SECONDS = 30.0
NON_CHAT_MODEL_KEYWORDS = (
    "embed",
    "whisper",
    "tts",
    "dall-e",
    "imagen",
    "moderation",
    "rerank",
    "audio",
    "realtime",
    "guard",
)
KEY_ERROR_HINTS = (
    "api key",
    "api_key",
    "apikey",
    "invalid key",
    "invalid_api_key",
    "api_key_invalid",
    "incorrect api key",
    "unauthorized",
    "authentication",
)


class ProviderClientError(Exception):
    """Error raised when communicating with an upstream LLM provider."""

    def __init__(self, status_code: int, detail: str) -> None:
        super().__init__(detail)
        self.status_code = status_code
        self.detail = detail


def create_http_client(timeout: float = DEFAULT_TIMEOUT_SECONDS) -> httpx.Client:
    """Create an HTTP client for provider API calls."""
    return httpx.Client(timeout=timeout)


def _build_url(base_url: str, path: str) -> str:
    return f"{base_url.rstrip('/')}/{path.lstrip('/')}"


def _build_headers(api_key: str | None) -> dict[str, str]:
    if not api_key:
        return {}
    return {"Authorization": f"Bearer {api_key}"}


def _is_key_error_response(response: httpx.Response) -> bool:
    body_lower = response.text.lower()
    return any(hint in body_lower for hint in KEY_ERROR_HINTS)


def _raise_for_response(provider: ProviderSpec, response: httpx.Response) -> None:
    status = response.status_code
    if status < 400:
        return
    if status in (401, 403):
        raise ProviderClientError(
            401,
            f"Invalid API key for {provider.name}. Check your key and try again.",
        )
    if status == 429:
        raise ProviderClientError(
            429,
            f"Rate limit reached (429) for {provider.name}. Wait a moment and try again.",
        )
    if status == 400:
        if _is_key_error_response(response):
            raise ProviderClientError(
                401,
                f"Invalid API key for {provider.name}. Check your key and try again.",
            )
        raise ProviderClientError(
            400,
            f"{provider.name} rejected the request (400).",
        )
    raise ProviderClientError(
        502,
        f"{provider.name} returned an unexpected error ({status}).",
    )


def _request_json(
    provider: ProviderSpec,
    method: str,
    path: str,
    api_key: str | None = None,
    json_body: dict | None = None,
) -> dict:
    url = _build_url(provider.base_url, path)
    headers = _build_headers(api_key)
    try:
        with create_http_client() as client:
            response = client.request(
                method,
                url,
                headers=headers,
                json=json_body,
            )
    except httpx.TimeoutException as exc:
        raise ProviderClientError(
            504,
            f"Request to {provider.name} timed out. Check your connection and try again.",
        ) from exc
    except httpx.ConnectError as exc:
        if provider.id == "ollama":
            raise ProviderClientError(
                503,
                f"Ollama is not running at {provider.base_url}. Start Ollama and try again.",
            ) from exc
        raise ProviderClientError(
            503,
            f"Could not connect to {provider.name}. Check your internet connection and try again.",
        ) from exc
    except httpx.RequestError as exc:
        raise ProviderClientError(
            503,
            f"Network error while contacting {provider.name}.",
        ) from exc

    _raise_for_response(provider, response)
    try:
        data = response.json()
    except ValueError as exc:
        raise ProviderClientError(
            502,
            f"{provider.name} returned invalid JSON.",
        ) from exc
    if not isinstance(data, dict):
        raise ProviderClientError(
            502,
            f"{provider.name} returned an unexpected response format.",
        )
    return data


def _extract_model_ids(provider: ProviderSpec, data: dict) -> list[str]:
    if provider.id == "ollama":
        raw_items = data.get("models", [])
        candidates = [
            item.get("name") or item.get("model")
            for item in raw_items
            if isinstance(item, dict)
        ]
    else:
        raw_items = data.get("data", [])
        candidates = [
            item.get("id")
            for item in raw_items
            if isinstance(item, dict)
        ]

    seen: set[str] = set()
    models: list[str] = []
    for item in candidates:
        if isinstance(item, str):
            cleaned = item.strip()
            if cleaned and cleaned not in seen:
                seen.add(cleaned)
                models.append(cleaned)
    return models


def fetch_models(provider: ProviderSpec, api_key: str | None = None) -> list[str]:
    """Fetch available model IDs live from the provider's models endpoint."""
    data = _request_json(provider, "GET", provider.models_path, api_key=api_key)
    return _extract_model_ids(provider, data)


def pick_chat_candidates(
    models: list[str], preferred_model: str | None = None
) -> list[str]:
    """Choose up to 3 candidate model IDs for verifying a cloud API key."""
    if preferred_model and preferred_model.strip():
        return [preferred_model.strip()]
    chat_like = [
        m
        for m in models
        if not any(keyword in m.lower() for keyword in NON_CHAT_MODEL_KEYWORDS)
    ]
    pool = chat_like or models
    return pool[:3]


def test_provider_connection(
    provider: ProviderSpec,
    api_key: str | None = None,
    model: str | None = None,
) -> str | None:
    """Verify provider connectivity and API key validity."""
    models = fetch_models(provider, api_key=api_key)
    if not provider.requires_key:
        return models[0] if models else None

    candidates = pick_chat_candidates(models, model)
    if not candidates:
        raise ProviderClientError(
            502,
            f"No models returned by {provider.name} to verify the API key.",
        )

    last_error: ProviderClientError | None = None
    for candidate in candidates:
        try:
            _request_json(
                provider,
                "POST",
                "/chat/completions",
                api_key=api_key,
                json_body={
                    "model": candidate,
                    "messages": [{"role": "user", "content": "hi"}],
                    "max_tokens": 1,
                },
            )
            return candidate
        except ProviderClientError as exc:
            if exc.status_code in (401, 429, 503, 504):
                raise
            last_error = exc

    assert last_error is not None
    raise last_error
