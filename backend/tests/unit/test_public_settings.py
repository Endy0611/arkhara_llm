"""RAG Studio settings (validation and defaults)."""

import pytest
from pydantic import ValidationError

from app.config.settings import Settings


def make(**values: object) -> Settings:
    return Settings(_env_file=None, **values)  # type: ignore[arg-type]


def test_defaults() -> None:
    s = make()
    assert s.public_base_url is None and s.public_host is None and s.trust_proxy_headers is False
    assert (s.public_rate_limit_per_minute, s.public_ip_rate_limit_per_minute) == (10, 30)
    assert (s.public_daily_message_cap, s.public_max_concurrent_generations) == (500, 2)
    assert s.bot_conversation_retention_days == 30


def test_values_are_normalised() -> None:
    s = make(
        public_base_url=" https://Bots.Example.com/ ", public_host=" Bots.Example.COM ", trust_proxy_headers="true"
    )
    assert s.public_base_url == "https://Bots.Example.com" and s.public_host == "bots.example.com"
    assert s.trust_proxy_headers is True


def test_blank_values_mean_unset() -> None:
    s = make(public_base_url="", public_host="  ")
    assert s.public_base_url is None and s.public_host is None


@pytest.mark.parametrize("value", ["bots.example.com", "https://bots.example.com/path", "ftp://x.com", "https://"])
def test_bad_public_base_url(value: str) -> None:
    with pytest.raises(ValidationError):
        make(public_base_url=value)


@pytest.mark.parametrize(
    "value", ["https://bots.example.com", "bots.example.com:8443", "bots.example.com/x", "-x.com", "a b"]
)
def test_bad_public_host(value: str) -> None:
    with pytest.raises(ValidationError):
        make(public_host=value)


@pytest.mark.parametrize(
    "field",
    [
        "public_rate_limit_per_minute",
        "public_ip_rate_limit_per_minute",
        "public_daily_message_cap",
        "public_max_concurrent_generations",
    ],
)
def test_limits_must_be_positive(field: str) -> None:
    with pytest.raises(ValidationError):
        make(**{field: 0})


def test_retention_days_accepts_zero_but_not_negative() -> None:
    assert make(bot_conversation_retention_days=0).bot_conversation_retention_days == 0
    with pytest.raises(ValidationError):
        make(bot_conversation_retention_days=-1)
