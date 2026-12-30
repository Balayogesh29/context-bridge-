import keyring
from keyring.errors import PasswordDeleteError

KEYRING_SERVICE = "ContextBridge"


def get_api_key(provider_id: str) -> str | None:
    """Retrieve a stored API key from the OS keyring, or None if not set."""
    value = keyring.get_password(KEYRING_SERVICE, provider_id)
    if not value:
        return None
    stripped = value.strip()
    return stripped or None


def has_api_key(provider_id: str) -> bool:
    """Return True if a non-empty API key is saved for the provider."""
    return get_api_key(provider_id) is not None


def save_api_key(provider_id: str, api_key: str) -> None:
    """Save a non-empty API key into the OS keyring."""
    cleaned = api_key.strip()
    if not cleaned:
        raise ValueError("API key cannot be empty")
    keyring.set_password(KEYRING_SERVICE, provider_id, cleaned)


def remove_api_key(provider_id: str) -> bool:
    """Remove a saved API key from the OS keyring. Returns True if one was removed."""
    try:
        keyring.delete_password(KEYRING_SERVICE, provider_id)
        return True
    except PasswordDeleteError:
        return False
