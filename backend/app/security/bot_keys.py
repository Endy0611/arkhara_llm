"""Publishable bot keys. Only the SHA-256 of a key is stored. Keys carry 256 bits of randomness, so a fast
hash is correct here (there is nothing to brute-force)."""

import hashlib
import hmac
import secrets
from collections.abc import Iterable

KEY_PREFIX = "pk_live_"
KEY_RANDOM_CHARS = 43
DISPLAY_PREFIX_LENGTH = 12


def generate_key() -> str:
    """`pk_live_` plus 43 URL-safe characters (32 random bytes, unpadded base64url)."""
    return KEY_PREFIX + secrets.token_urlsafe(32)


def hash_key(key: str) -> str:
    return hashlib.sha256(key.encode("utf-8")).hexdigest()


def key_prefix(key: str) -> str:
    """The part safe to show in the UI: the first 12 characters."""
    return key[:DISPLAY_PREFIX_LENGTH]


def match_key(provided: str | None, stored: Iterable[tuple[str, str]]) -> str | None:
    """Id of the key whose hash matches `provided`, or None. Every hash is compared in constant time with no
    early exit, so timing does not reveal which (or whether one) matched. `stored` is (key id, hash) pairs."""
    digest = hash_key(provided or "")
    found: str | None = None
    for key_id, key_hash in stored:
        if hmac.compare_digest(digest, key_hash):
            found = key_id
    return found
