"""The hosts this phone's server heard of on the local network (ADR-0015
decision 4). Names and addresses are what strangers announce: shown as plain
text, never trusted. No GTK here."""
from dataclasses import dataclass

_MAX_HOSTS = 40
_MAX_TEXT = 60


@dataclass(frozen=True)
class FoundHost:
    """`address` is what is typed to connect with a code."""

    name: str
    address: str
    paired: bool


@dataclass(frozen=True)
class Network:
    """`available`: the server listens. `can_announce`: it has something to
    announce, and `announce` is the owner's switch."""

    available: bool = False
    can_announce: bool = False
    announce: bool = False
    hosts: tuple = ()


def _shown(value):
    """A short printable text, else ""."""
    ok = isinstance(value, str) and value.isprintable() and len(value) <= _MAX_TEXT
    return value if ok else ""


def parse_network(body):
    """GET or PUT /api/share/discovery."""
    hosts = body.get("hosts") if isinstance(body, dict) else None
    if not isinstance(hosts, list):
        raise ValueError("The server sent no list of hosts")
    found = (
        FoundHost(_shown(h.get("name")), _shown(h.get("address")), h.get("paired") is True)
        for h in hosts[:_MAX_HOSTS]
        if isinstance(h, dict)
    )
    return Network(
        available=body.get("available") is True,
        can_announce=body.get("canAnnounce") is True,
        announce=body.get("announce") is True,
        hosts=tuple(h for h in found if h.name and h.address),
    )
