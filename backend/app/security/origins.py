"""Origin normalisation. An allowed origin is `scheme://host[:port]` in lower case, http or https only, with
no path, wildcard or credentials. Matching is an exact string comparison of normalised values."""

import ipaddress
import re
from urllib.parse import urlsplit

MAX_ORIGINS = 20
_DEFAULT_PORTS = {"http": 80, "https": 443}
_LABEL = re.compile(r"^[a-z0-9]([a-z0-9-]{0,61}[a-z0-9])?$")


def normalize_origin(raw: str) -> str | None:
    """Return the normalised origin, or None when `raw` is not a valid origin."""
    if not isinstance(raw, str):
        return None
    value = raw.strip()
    if not value or len(value) > 255 or any(ch in value for ch in "*\\ \t\r\n"):
        return None
    try:
        parts = urlsplit(value)
        port = parts.port
        host = parts.hostname
    except ValueError:
        return None
    scheme = parts.scheme.lower()
    if scheme not in _DEFAULT_PORTS or not host or parts.username is not None or parts.password is not None:
        return None
    # A lone trailing slash is tolerated; any other path, query or fragment is not an origin.
    if parts.path not in ("", "/") or parts.query or parts.fragment or "?" in value or "#" in value:
        return None
    host = _normalize_host(host)
    if host is None or (port is not None and not 1 <= port <= 65535):
        return None
    shown = f"[{host}]" if ":" in host else host
    return f"{scheme}://{shown}" + ("" if port in (None, _DEFAULT_PORTS[scheme]) else f":{port}")


def _normalize_host(host: str) -> str | None:
    host = host.lower().rstrip(".")
    if ":" in host:
        try:
            return str(ipaddress.IPv6Address(host))
        except ValueError:
            return None
    if not host.isascii():
        try:
            host = host.encode("idna").decode("ascii")
        except UnicodeError:
            return None
    labels = host.split(".")
    if len(host) > 253 or not all(_LABEL.match(label) for label in labels):
        return None
    return host
