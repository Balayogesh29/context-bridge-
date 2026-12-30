from collections.abc import AsyncIterator, Iterator
import json

import httpx

from providers import ProviderSpec

DEFAULT_TIMEOUT_SECONDS = 30.0
OLLAMA_NUM_CTX = 2048
NON_CHAT_MODEL_KEYWORDS = (
    "embed",
    "whisper",
    "tts",
    "speech",
    "voice",
    "transcrib",
    "playai",
    "orpheus",
    "voxtral",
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
MODEL_ERROR_HINTS = (
    "model_not_found",
    "model not found",
    "does not exist",
    "unknown model",
    "no such model",
    "invalid model",
    "is not found",
)


class ProviderClientError(Exception):
    """Error raised when communicating with an upstream LLM provider."""

    def __init__(self, status_code: int, detail: str) -> None:
        super().__init__(detail)
        self.status_code = status_code
        self.detail = detail


def create_http_client(timeout: float = DEFAULT_TIMEOUT_SECONDS) -> httpx.Client:
    """Create a sync HTTP client for provider API calls."""
    return httpx.Client(timeout=timeout)


def create_async_http_client(
    timeout: float = DEFAULT_TIMEOUT_SECONDS,
) -> httpx.AsyncClient:
    """Create an async HTTP client for parallel provider API calls."""
    return httpx.AsyncClient(timeout=timeout)


def _build_url(base_url: str, path: str) -> str:
    return f"{base_url.rstrip('/')}/{path.lstrip('/')}"


def _build_headers(api_key: str | None) -> dict[str, str]:
    if not api_key:
        return {}
    return {"Authorization": f"Bearer {api_key}"}


def _read_body_lower(response: httpx.Response) -> str:
    try:
        raw = response.read()
    except Exception:
        return ""
    return raw.decode("utf-8", errors="replace").lower()


async def _aread_body_lower(response: httpx.Response) -> str:
    try:
        raw = await response.aread()
    except Exception:
        return ""
    return raw.decode("utf-8", errors="replace").lower()


def _is_key_error_text(body_lower: str) -> bool:
    return any(hint in body_lower for hint in KEY_ERROR_HINTS)


def _is_model_error_text(body_lower: str) -> bool:
    return any(hint in body_lower for hint in MODEL_ERROR_HINTS)


def _should_retry_ollama_without_options(
    provider: ProviderSpec, status: int, body_lower: str
) -> bool:
    return (
        provider.id == "ollama"
        and status == 400
        and ("options" in body_lower or "num_ctx" in body_lower)
        and not _is_model_error_text(body_lower)
    )


def _raise_for_status_and_body(
    provider: ProviderSpec,
    status: int,
    body_lower: str,
    model: str | None = None,
) -> None:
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
    if status == 404:
        if model:
            raise ProviderClientError(
                404,
                f"Model '{model}' was not found on {provider.name}.",
            )
        raise ProviderClientError(
            404,
            f"{provider.name} resource not found (404).",
        )
    if status == 400:
        if _is_key_error_text(body_lower):
            raise ProviderClientError(
                401,
                f"Invalid API key for {provider.name}. Check your key and try again.",
            )
        if model and _is_model_error_text(body_lower):
            raise ProviderClientError(
                404,
                f"Model '{model}' was not found on {provider.name}.",
            )
        raise ProviderClientError(
            400,
            f"{provider.name} rejected the request (400).",
        )
    raise ProviderClientError(
        502,
        f"{provider.name} returned an unexpected error ({status}).",
    )


def _raise_for_response(
    provider: ProviderSpec,
    response: httpx.Response,
    model: str | None = None,
) -> None:
    if response.status_code < 400:
        return
    body_lower = _read_body_lower(response)
    _raise_for_status_and_body(provider, response.status_code, body_lower, model=model)


async def _araise_for_response(
    provider: ProviderSpec,
    response: httpx.Response,
    model: str | None = None,
) -> None:
    if response.status_code < 400:
        return
    body_lower = await _aread_body_lower(response)
    _raise_for_status_and_body(provider, response.status_code, body_lower, model=model)


def _map_transport_error(
    provider: ProviderSpec, exc: httpx.RequestError
) -> ProviderClientError:
    if isinstance(exc, httpx.TimeoutException):
        return ProviderClientError(
            504,
            f"Request to {provider.name} timed out. Check your connection and try again.",
        )
    if isinstance(exc, httpx.ConnectError):
        if provider.id == "ollama":
            return ProviderClientError(
                503,
                f"Ollama is not running at {provider.base_url}. Start Ollama and try again.",
            )
        return ProviderClientError(
            503,
            f"Could not connect to {provider.name}. Check your internet connection and try again.",
        )
    return ProviderClientError(
        503,
        f"Network error while contacting {provider.name}.",
    )


def _parse_json_dict(provider: ProviderSpec, response: httpx.Response) -> dict:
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


def _request_json(
    provider: ProviderSpec,
    method: str,
    path: str,
    api_key: str | None = None,
    json_body: dict | None = None,
    base_url: str | None = None,
) -> dict:
    url = _build_url(base_url or provider.base_url, path)
    headers = _build_headers(api_key)
    try:
        with create_http_client() as client:
            response = client.request(
                method,
                url,
                headers=headers,
                json=json_body,
            )
    except httpx.RequestError as exc:
        raise _map_transport_error(provider, exc) from exc

    _raise_for_response(provider, response)
    return _parse_json_dict(provider, response)


async def _arequest_json(
    provider: ProviderSpec,
    method: str,
    path: str,
    api_key: str | None = None,
    json_body: dict | None = None,
    base_url: str | None = None,
) -> dict:
    url = _build_url(base_url or provider.base_url, path)
    headers = _build_headers(api_key)
    try:
        async with create_async_http_client() as client:
            response = await client.request(
                method,
                url,
                headers=headers,
                json=json_body,
            )
    except httpx.RequestError as exc:
        raise _map_transport_error(provider, exc) from exc

    await _araise_for_response(provider, response)
    return _parse_json_dict(provider, response)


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


async def async_fetch_models(
    provider: ProviderSpec, api_key: str | None = None
) -> list[str]:
    """Async variant of fetch_models for parallel provider workflows."""
    data = await _arequest_json(provider, "GET", provider.models_path, api_key=api_key)
    return _extract_model_ids(provider, data)


def pick_chat_candidates(
    models: list[str],
    preferred_model: str | None = None,
    *,
    provider_id: str | None = None,
) -> list[str]:
    """Choose up to 3 candidate model IDs for verifying or running a chat provider."""
    if preferred_model and preferred_model.strip():
        return [preferred_model.strip()]
    chat_like = [
        m
        for m in models
        if not any(keyword in m.lower() for keyword in NON_CHAT_MODEL_KEYWORDS)
    ]
    pool = list(chat_like or models)
    if provider_id == "groq" and "openai/gpt-oss-120b" in pool:
        pool.remove("openai/gpt-oss-120b")
        pool.insert(0, "openai/gpt-oss-120b")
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

    candidates = pick_chat_candidates(models, model, provider_id=provider.id)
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
                base_url=provider.chat_base_url,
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


def _build_chat_payload(
    provider: ProviderSpec,
    model: str,
    messages: list[dict[str, str]],
    *,
    include_ollama_options: bool = True,
) -> dict:
    payload: dict = {
        "model": model,
        "messages": messages,
        "stream": True,
    }
    if provider.id == "ollama" and include_ollama_options:
        payload["options"] = {"num_ctx": OLLAMA_NUM_CTX}
    return payload


def _parse_sse_line(
    line: str, provider: ProviderSpec, model: str
) -> tuple[str | None, bool]:
    """Parse one SSE line, returning (delta_text, is_done)."""
    if not line or line.startswith(":") or not line.startswith("data:"):
        return None, False
    payload_text = line[5:].strip()
    if not payload_text:
        return None, False
    if payload_text == "[DONE]":
        return None, True
    try:
        chunk = json.loads(payload_text)
    except ValueError:
        return None, False
    if not isinstance(chunk, dict):
        return None, False
    if chunk.get("error"):
        err = chunk["error"]
        err_code = err.get("code") if isinstance(err, dict) else None
        status = err_code if isinstance(err_code, int) and err_code >= 400 else 502
        err_msg = (
            err.get("message", "") if isinstance(err, dict) else str(err)
        ).lower()
        _raise_for_status_and_body(provider, status, err_msg, model=model)
    choices = chunk.get("choices") or []
    if not choices or not isinstance(choices[0], dict):
        return None, False
    delta = choices[0].get("delta") or {}
    if not isinstance(delta, dict):
        return None, False
    text = delta.get("content")
    if isinstance(text, str) and text:
        return text, False
    return None, False


class ChatStream:
    """Manages an active OpenAI-compatible SSE stream and its HTTP lifecycle."""

    def __init__(
        self,
        client: httpx.Client,
        stream_cm,
        response: httpx.Response,
        provider: ProviderSpec,
        model: str,
    ) -> None:
        self._client = client
        self._stream_cm = stream_cm
        self._response = response
        self._provider = provider
        self._model = model
        self._closed = False

    def close(self) -> None:
        if self._closed:
            return
        self._closed = True
        try:
            self._stream_cm.__exit__(None, None, None)
        finally:
            self._client.close()

    def iter_deltas(self) -> Iterator[str]:
        """Yield text chunks from an OpenAI-compatible SSE response stream."""
        try:
            for line in self._response.iter_lines():
                text, is_done = _parse_sse_line(line, self._provider, self._model)
                if is_done:
                    break
                if text is not None:
                    yield text
        except httpx.RequestError as exc:
            raise _map_transport_error(self._provider, exc) from exc
        finally:
            self.close()


def _enter_chat_stream(
    client: httpx.Client,
    url: str,
    headers: dict[str, str],
    payload: dict,
    provider: ProviderSpec,
):
    stream_cm = client.stream("POST", url, headers=headers, json=payload)
    try:
        response = stream_cm.__enter__()
    except httpx.RequestError as exc:
        raise _map_transport_error(provider, exc) from exc
    except Exception:
        stream_cm.__exit__(None, None, None)
        raise
    return stream_cm, response


def open_chat_stream(
    provider: ProviderSpec,
    model: str,
    messages: list[dict[str, str]],
    api_key: str | None = None,
) -> ChatStream:
    """Open an OpenAI-compatible SSE chat completion stream for any provider."""
    url = _build_url(provider.chat_base_url, "/chat/completions")
    headers = _build_headers(api_key)
    payload = _build_chat_payload(provider, model, messages)

    client = create_http_client()
    stream_cm = None
    try:
        stream_cm, response = _enter_chat_stream(
            client, url, headers, payload, provider
        )
        if response.status_code == 400 and provider.id == "ollama":
            body_lower = _read_body_lower(response)
            if _should_retry_ollama_without_options(
                provider, response.status_code, body_lower
            ):
                stream_cm.__exit__(None, None, None)
                stream_cm = None
                payload = _build_chat_payload(
                    provider, model, messages, include_ollama_options=False
                )
                stream_cm, response = _enter_chat_stream(
                    client, url, headers, payload, provider
                )

        _raise_for_response(provider, response, model=model)
        return ChatStream(client, stream_cm, response, provider, model)
    except Exception:
        if stream_cm is not None:
            stream_cm.__exit__(None, None, None)
        client.close()
        raise


async def async_stream_chat(
    provider: ProviderSpec,
    model: str,
    messages: list[dict[str, str]],
    api_key: str | None = None,
) -> AsyncIterator[str]:
    """Async generator yielding SSE deltas from an OpenAI-compatible chat stream."""
    url = _build_url(provider.chat_base_url, "/chat/completions")
    headers = _build_headers(api_key)
    payload = _build_chat_payload(provider, model, messages)

    try:
        async with create_async_http_client() as client:
            async with client.stream(
                "POST", url, headers=headers, json=payload
            ) as response:
                if response.status_code == 400 and provider.id == "ollama":
                    body_lower = await _aread_body_lower(response)
                    if _should_retry_ollama_without_options(
                        provider, response.status_code, body_lower
                    ):
                        retry_payload = _build_chat_payload(
                            provider, model, messages, include_ollama_options=False
                        )
                        async with client.stream(
                            "POST", url, headers=headers, json=retry_payload
                        ) as retry_resp:
                            await _araise_for_response(
                                provider, retry_resp, model=model
                            )
                            async for line in retry_resp.aiter_lines():
                                text, is_done = _parse_sse_line(
                                    line, provider, model
                                )
                                if is_done:
                                    break
                                if text is not None:
                                    yield text
                            return

                await _araise_for_response(provider, response, model=model)
                async for line in response.aiter_lines():
                    text, is_done = _parse_sse_line(line, provider, model)
                    if is_done:
                        break
                    if text is not None:
                        yield text
    except httpx.RequestError as exc:
        raise _map_transport_error(provider, exc) from exc
