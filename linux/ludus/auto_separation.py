"""Automatic vocal separation: the setting and the queue the server on
this phone keeps (server/src/plugins/share/auto/). No GTK here."""
from dataclasses import dataclass

from ludus.i18n import N_, _, ngettext
from ludus.share_errors import plain

_BLOCKED = {
    "no_device": N_("First let a computer remember this phone under “Get Songs”"),
    "choose_device": N_("Several devices can separate: choose one"),
    "busy": N_("The other device is busy. Waiting for room"),
    "unreachable": N_("The other device is away. The songs wait"),
    "not_paired": N_(
        "Pair again for the encrypted connection, or confirm the check code on the other device"
    ),
    "not_allowed": N_(
        "The other device does not allow this phone to separate vocals there. "
        "Allow it there under “My devices”"
    ),
    "not_installed": N_("Vocal separation is not installed on the other device"),
    "no_library": N_("The other device has no song folder"),
    "forgotten": N_("The other device no longer remembers this phone"),
    "unsupported": N_("The other device needs an update before it can do this"),
}


@dataclass(frozen=True)
class Item:
    song_id: str
    title: str
    artist: str
    state: str  # "running", "waiting" or "failed"
    error: str


@dataclass(frozen=True)
class Status:
    enabled: bool
    paused: bool
    host_id: str  # "" for the only device that can
    blocked: str
    waiting: int
    running_on: str
    items: tuple


def _text(item, key):
    value = item.get(key) if isinstance(item, dict) else None
    return value if isinstance(value, str) else ""


def parse_status(body):
    items = body.get("items") if isinstance(body, dict) else None
    if not isinstance(items, list):
        raise ValueError("The server sent no separation queue")
    waiting = body.get("waiting")
    return Status(
        body.get("enabled") is True,
        body.get("paused") is True,
        _text(body, "hostId"),
        _text(body, "blocked"),
        waiting if isinstance(waiting, int) else 0,
        _text(body, "runningOn"),
        tuple(
            Item(*(_text(item, key) for key in ("songId", "title", "artist", "state", "error")))
            for item in items
            if _text(item, "songId")
        ),
    )


def parse_backlog(body):
    count = body.get("count") if isinstance(body, dict) else None
    if not isinstance(count, int):
        raise ValueError("The server sent no number of songs")
    return count


def backlog_text(count):
    return ngettext(
        "{count} song has no separated vocals yet. It is sent to your other device, "
        "and so is every new download",
        "{count} songs have no separated vocals yet. They are sent to your other device "
        "one after another, and so is every new download",
        count,
    ).format(count=count)


def summary_text(status):
    """The one line about the queue."""
    parts = [
        ngettext("{count} waiting", "{count} waiting", status.waiting).format(
            count=status.waiting
        )
    ]
    if status.running_on:
        parts.append(_("1 running on {name}").format(name=status.running_on))
    if status.paused:
        parts.append(_("Paused"))
    failed = sum(item.state == "failed" for item in status.items)
    if failed:
        parts.append(ngettext("{count} failed", "{count} failed", failed).format(count=failed))
    return ", ".join(parts)


def blocked_text(status):
    """Why nothing is sent although songs wait; "" otherwise."""
    if status.waiting == 0 or status.blocked not in _BLOCKED:
        return ""
    return _(_BLOCKED[status.blocked])


def item_text(item):
    if item.state == "failed":
        return _("Failed: {error}").format(error=plain(item.error))
    return _("Separating vocals") if item.state == "running" else _("Waiting")
