"""Remembered devices of library sharing (ADR-0015 decision 4): who may
read this phone's library without a code, and which hosts remember this
phone. No GTK here."""
import math
from dataclasses import dataclass


@dataclass(frozen=True)
class Device:
    """One entry of either list. Times are milliseconds since 1970 (0:
    never); `url` is set only for a host that remembers this phone.
    `show_songs`: its songs appear in this phone's library; None where
    there is no such choice (a grant, an older server)."""

    device_id: str
    name: str
    url: str
    created_at: float
    last_used_at: float
    show_songs: bool | None = None


def _number(value):
    if isinstance(value, (int, float)) and math.isfinite(value) and value > 0:
        return value
    return 0


def _text(value):
    return value if isinstance(value, str) else ""


def _parse(body, key):
    items = body.get(key) if isinstance(body, dict) else None
    if not isinstance(items, list):
        raise ValueError("The server sent no list of devices")
    return tuple(
        Device(
            device_id=item["id"],
            name=_text(item.get("name")),
            url=_text(item.get("url")),
            created_at=_number(item.get("createdAt")),
            last_used_at=_number(item.get("lastUsedAt")),
            show_songs=item["showSongs"]
            if isinstance(item.get("showSongs"), bool)
            else None,
        )
        for item in items
        if isinstance(item, dict) and _text(item.get("id"))
    )


def parse_grants(body):
    """GET /api/share/grants: the devices this phone remembers."""
    return _parse(body, "grants")


def parse_hosts(body):
    """GET /api/share/pull/hosts: the hosts that remember this phone."""
    return _parse(body, "hosts")
