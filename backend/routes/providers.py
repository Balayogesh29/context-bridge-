from fastapi import APIRouter, Body, HTTPException
from pydantic import BaseModel, Field, field_validator

from key_vault import get_api_key, has_api_key, remove_api_key, save_api_key
from provider_client import (
    ProviderClientError,
    fetch_models,
    test_provider_connection,
)
from providers import ALLOWED_PROVIDERS, PROVIDERS, ProviderSpec

router = APIRouter(prefix="/providers", tags=["providers"])


class SaveKeyRequest(BaseModel):
    api_key: str = Field(min_length=1)

    @field_validator("api_key")
    @classmethod
    def validate_api_key(cls, value: str) -> str:
        cleaned = value.strip()
        if not cleaned:
            raise ValueError("API key cannot be empty")
        return cleaned


class TestConnectionRequest(BaseModel):
    model: str | None = None

    @field_validator("model")
    @classmethod
    def validate_model(cls, value: str | None) -> str | None:
        if value is None:
            return None
        cleaned = value.strip()
        if not cleaned:
            raise ValueError("Model cannot be empty")
        return cleaned


def _get_provider_or_404(provider_id: str) -> ProviderSpec:
    spec = PROVIDERS.get(provider_id)
    if spec is None:
        raise HTTPException(status_code=404, detail=f"Provider '{provider_id}' not found")
    return spec


def _require_saved_key(spec: ProviderSpec) -> str | None:
    if not spec.requires_key:
        return None
    api_key = get_api_key(spec.id)
    if not api_key:
        raise HTTPException(
            status_code=400,
            detail=f"Missing API key for {spec.name}. Save an API key first.",
        )
    return api_key


@router.get("")
def list_providers():
    return [
        {
            "id": spec.id,
            "name": spec.name,
            "base_url": spec.base_url,
            "requires_key": spec.requires_key,
            "has_key": has_api_key(spec.id) if spec.requires_key else False,
        }
        for spec in (PROVIDERS[pid] for pid in ALLOWED_PROVIDERS)
    ]


@router.put("/{provider_id}/key")
def put_provider_key(provider_id: str, body: SaveKeyRequest):
    spec = _get_provider_or_404(provider_id)
    if not spec.requires_key:
        raise HTTPException(
            status_code=400,
            detail=f"{spec.name} runs locally and does not use an API key.",
        )
    save_api_key(spec.id, body.api_key)
    return {"provider": spec.id, "has_key": True}


@router.delete("/{provider_id}/key")
def delete_provider_key(provider_id: str):
    spec = _get_provider_or_404(provider_id)
    if not spec.requires_key:
        raise HTTPException(
            status_code=400,
            detail=f"{spec.name} runs locally and does not use an API key.",
        )
    removed = remove_api_key(spec.id)
    return {"provider": spec.id, "removed": removed, "has_key": False}


@router.get("/{provider_id}/models")
def get_provider_models(provider_id: str):
    spec = _get_provider_or_404(provider_id)
    api_key = _require_saved_key(spec)
    try:
        models = fetch_models(spec, api_key=api_key)
    except ProviderClientError as exc:
        raise HTTPException(status_code=exc.status_code, detail=exc.detail) from exc
    return {"provider": spec.id, "models": models}


@router.post("/{provider_id}/test")
def test_provider(
    provider_id: str,
    body: TestConnectionRequest | None = Body(default=None),
):
    spec = _get_provider_or_404(provider_id)
    api_key = _require_saved_key(spec)
    chosen_model = body.model if body else None
    try:
        tested_model = test_provider_connection(
            spec, api_key=api_key, model=chosen_model
        )
    except ProviderClientError as exc:
        raise HTTPException(status_code=exc.status_code, detail=exc.detail) from exc
    return {
        "provider": spec.id,
        "ok": True,
        "model": tested_model,
        "message": f"Connection to {spec.name} succeeded.",
    }
