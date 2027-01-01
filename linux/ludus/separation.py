"""Vocal separation on another of the user's hosts (ADR-0015 decision 4,
scope "process"): what the server on this phone says about it. No GTK
here."""
from dataclasses import dataclass

from ludus.i18n import N_, _
from ludus.share_errors import plain

_ENDED = ("done", "failed", "cancelled")
_STATES = {
    "sending": N_("Sending the song"),
    "queued": N_("Waiting for its turn"),
    "running": N_("Separating vocals"),
    "fetching": N_("Fetching the stems"),
    "cancelling": N_("Cancelling"),
    "done": N_("Vocals separated"),
    "cancelled": N_("Separation cancelled"),
}
_MISSING = {
    "not_allowed": N_(
        "“{name}” does not allow this phone to separate vocals there. "
        "Allow it there under “My devices”."
    ),
    "not_installed": N_("Vocal separation is not installed on “{name}”."),
    "no_library": N_("“{name}” has no song folder."),
    "unreachable": N_("“{name}” is away."),
    "not_paired": N_(
        "Pair again with “{name}” for the encrypted connection, or confirm the check code there."
    ),
    "forgotten": N_("“{name}” no longer remembers this phone."),
    "unsupported": N_("“{name}” needs an update before it can do this."),
}
_NO_HOST = N_(
    "To separate vocals on a computer, first let it remember this phone "
    "under “Get Songs”."
)


@dataclass(frozen=True)
class Host:
    host_id: str
    name: str
    available: bool
    reason: str


@dataclass(frozen=True)
class Task:
    """One request. `progress` is 0 to 100, of the upload while sending."""

    song_id: str
    host_name: str
    state: str
    unreachable: bool
    progress: float
    error: str
    host_id: str = ""

    @property
    def open(self):
        return self.state not in _ENDED


def _text(item, key):
    value = item.get(key) if isinstance(item, dict) else None
    return value if isinstance(value, str) else ""


def _number(item, key):
    value = item.get(key)
    return value if isinstance(value, (int, float)) else 0


def _list(body, key):
    items = body.get(key) if isinstance(body, dict) else None
    if not isinstance(items, list):
        raise ValueError(f"The server sent no list of {key}")
    return [item for item in items if isinstance(item, dict)]


def parse_hosts(body):
    return [
        Host(
            _text(item, "hostId"),
            _text(item, "name"),
            item.get("available") is True,
            _text(item, "reason"),
        )
        for item in _list(body, "hosts")
    ]


def parse_task(item):
    if not _text(item, "songId") or not _text(item, "state"):
        raise ValueError("The server sent no request")
    progress = _number(item, "progress")
    if item["state"] == "sending":
        total = _number(item, "bytesTotal")
        progress = 100 * _number(item, "bytesDone") / total if total > 0 else 0
    return Task(
        _text(item, "songId"),
        _text(item, "hostName"),
        item["state"],
        item.get("unreachable") is True,
        float(min(100, max(0, progress))),
        _text(item, "error"),
        _text(item, "hostId"),
    )


def parse_tasks(body):
    return [parse_task(item) for item in _list(body, "tasks")]


def task_text(task):
    """One line about a request."""
    if task.state == "failed":
        return _("Separation failed: {error}").format(error=plain(task.error))
    if task.open and task.unreachable:
        return _("“{name}” does not answer. Asking again later").format(name=task.host_name)
    text = _(_STATES.get(task.state, task.state))
    if task.state in ("sending", "running"):
        text = _("{status} – {percent} %").format(status=text, percent=f"{task.progress:.0f}")
    return text


def missing_text(hosts):
    """What is missing when no host takes a request; "" when one does."""
    if any(host.available for host in hosts):
        return ""
    if not hosts:
        return _(_NO_HOST)
    # one that answers says more than one that does not
    host = next((h for h in hosts if h.reason != "unreachable"), hosts[0])
    text = _MISSING.get(host.reason, _MISSING["unreachable"])
    return _(text).format(name=host.name)
