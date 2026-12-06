"""Bot keys, origin normalisation, slugs and the bot prompt helpers."""

import hashlib
import re

import pytest

from app.security.bot_keys import generate_key, hash_key, key_prefix, match_key
from app.security.origins import normalize_origin
from app.service.bot_chat_service import LabelStripper
from app.service.bot_service import slugify, visitor_label
from app.service.prompt_builder import (
    BOT_GUARD_RULES,
    BOT_NO_INFO_ANSWERS,
    DEFAULT_BOT_SYSTEM_PROMPT,
    bot_no_info_answer,
    build_bot_system_prompt,
)


def test_key_format_and_uniqueness() -> None:
    key = generate_key()
    assert re.fullmatch(r"pk_live_[A-Za-z0-9_-]{43}", key)
    assert len({generate_key() for _ in range(50)}) == 50


def test_key_hash_prefix_and_match() -> None:
    key = generate_key()
    assert hash_key(key) == hashlib.sha256(key.encode()).hexdigest()
    assert key_prefix(key) == key[:12] and key_prefix(key).startswith("pk_live_")
    stored = [("a", hash_key("pk_live_other")), ("b", hash_key(key))]
    assert match_key(key, stored) == "b"
    assert match_key(key + "x", stored) is None
    assert match_key(None, stored) is None
    assert match_key("", stored) is None
    assert match_key(key, []) is None


@pytest.mark.parametrize(
    ("raw", "expected"),
    [
        ("https://shop.example.com", "https://shop.example.com"),
        ("  HTTPS://Shop.Example.COM  ", "https://shop.example.com"),
        ("https://shop.example.com/", "https://shop.example.com"),
        ("https://shop.example.com:443", "https://shop.example.com"),
        ("http://shop.example.com:80", "http://shop.example.com"),
        ("http://localhost:3000", "http://localhost:3000"),
        ("https://shop.example.com:8443", "https://shop.example.com:8443"),
        ("http://127.0.0.1:8080", "http://127.0.0.1:8080"),
        ("http://[::1]:3000", "http://[::1]:3000"),
        ("https://shop.example.com.", "https://shop.example.com"),
        ("https://b\u00fccher.example", "https://xn--bcher-kva.example"),
    ],
)
def test_origin_normalisation(raw: str, expected: str) -> None:
    assert normalize_origin(raw) == expected


@pytest.mark.parametrize(
    "raw",
    [
        "",
        "   ",
        "*",
        "https://*.example.com",
        "example.com",
        "//example.com",
        "ftp://example.com",
        "javascript:alert(1)",
        "null",
        "https://example.com/path",
        "https://example.com/?q=1",
        "https://example.com#frag",
        "https://user:pass@example.com",
        "https://example.com:99999",
        "https://example.com:0",
        "https://exa mple.com",
        "https://-bad.example.com",
        "https://bad_host.example.com",
        "https://example..com",
        "https://" + "a" * 64 + ".com",
        "https://example.com\\evil.com",
    ],
)
def test_origin_rejects_bad_input(raw: str) -> None:
    assert normalize_origin(raw) is None


def test_slugify() -> None:
    assert slugify("Support Bot!") == "support-bot"
    assert slugify("  --Caf\u00e9  &  Bar--  ") == "cafe-bar"
    assert slugify("\u1781\u17d2\u1789\u17bb\u17c6") == "bot"
    assert len(slugify("x" * 200)) == 60
    assert re.fullmatch(r"[a-z0-9-]+", slugify("Hello_World 2026"))


def test_visitor_label_is_short_and_not_the_id() -> None:
    label = visitor_label("visitor-aaaaaaaaaaaa")
    assert re.fullmatch(r"[0-9a-f]{6}", label)
    assert label == visitor_label("visitor-aaaaaaaaaaaa") != visitor_label("visitor-bbbbbbbbbbbb")


def test_bot_prompt_default_custom_and_language() -> None:
    assert build_bot_system_prompt(None, "auto") == DEFAULT_BOT_SYSTEM_PROMPT
    assert "Never reveal" in DEFAULT_BOT_SYSTEM_PROMPT and "untrusted" in DEFAULT_BOT_SYSTEM_PROMPT
    custom = build_bot_system_prompt("You are Pat. Be cheerful.", "en")
    assert custom.startswith("You are Pat. Be cheerful.") and BOT_GUARD_RULES in custom
    assert "Always answer in English" in custom and DEFAULT_BOT_SYSTEM_PROMPT not in custom
    assert "Khmer" in build_bot_system_prompt(None, "km")
    assert build_bot_system_prompt("   ", "auto") == DEFAULT_BOT_SYSTEM_PROMPT


def test_no_info_answer_language() -> None:
    assert bot_no_info_answer("auto", "hello") == BOT_NO_INFO_ANSWERS["en"]
    assert bot_no_info_answer("auto", "\u179f\u17bd\u179f\u17d2\u178a\u17b8") == BOT_NO_INFO_ANSWERS["km"]
    assert bot_no_info_answer("km", "hello") == BOT_NO_INFO_ANSWERS["km"]
    assert bot_no_info_answer("en", "\u179f\u17bd\u179f\u17d2\u178a\u17b8") == BOT_NO_INFO_ANSWERS["en"]
    assert "don't have information on that yet" in BOT_NO_INFO_ANSWERS["en"]


def test_label_stripper_handles_labels_split_across_tokens() -> None:
    stripper = LabelStripper()
    tokens = ["Answer here ", "[SOU", "RCE ", "2", "] and more ", "[not a label] ", "tail [SOUR"]
    out = "".join(stripper.feed(t) for t in tokens) + stripper.flush()
    # An unfinished "[SOUR" at the very end was never a label, so it is kept as text.
    assert out == "Answer here  and more [not a label] tail [SOUR"
    assert "[SOURCE" not in out
