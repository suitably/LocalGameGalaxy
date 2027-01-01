"""Library sharing between two hosts (ADR-0015 decision 4): what this
phone's server answers and what the two pages make of it. No GTK here.
The web app's counterpart is src/lib/companion/libraryShareLogic.ts."""
import math
import unicodedata
from dataclasses import dataclass

from ludus.i18n import N_, _, ngettext

KINDS = ("song", "tabletop")
_KIND_LABELS = {"song": N_("Song"), "tabletop": N_("Tabletop game")}
# The states of one item of a copy job; the last five are end states.
_STATUS_LABELS = {
    "pending": N_("Waiting"),
    "running": N_("Copying"),
    "done": N_("Copied"),
    "present": N_("Already here"),
    "differs": N_("Differs"),
    "error": N_("Failed"),
    "cancelled": N_("Cancelled"),
}
# Lower-case letters that NFKD does not split into a base letter and an
# accent, as in src/lib/utils/searchText.ts; casefold() turns ß into ss.
_UNSPLIT_LETTERS = str.maketrans({"ø": "o", "æ": "ae", "œ": "oe", "ł": "l", "đ": "d"})
_ENDED = ("done", "present", "differs", "error", "cancelled")


@dataclass(frozen=True)
class ShareStatus:
    """This phone's own share. Times are milliseconds since 1970; `address`
    is what the other device enters."""

    active: bool = False
    expires_at: float = 0
    code_pending: bool = False
    peer_name: str = ""
    peer_address: str = ""
    address: str = ""
    remember: bool = False


@dataclass(frozen=True)
class Opened:
    code: str
    code_expires_at: float
    expires_at: float


@dataclass(frozen=True)
class Item:
    """One thing the other host shares."""

    kind: str
    item_id: str
    title: str
    creator: str
    size: int
    folder_exists: bool

    @property
    def key(self):
        return (self.kind, self.item_id)


@dataclass(frozen=True)
class CopyItem:
    """One item of the copy job. `differs` names the files that were left
    out because this phone has them with other content."""

    kind: str
    item_id: str
    title: str
    status: str
    bytes_done: int
    bytes_total: int
    error: str
    differs: tuple = ()
    # This item takes only the song's lyrics.
    lyrics: bool = False

    @property
    def key(self):
        return (self.kind, self.item_id)


@dataclass(frozen=True)
class PullStatus:
    """The connection to another host's share and the copy job."""

    connected: bool = False
    url: str = ""
    running: bool = False
    items: tuple = ()
    # Only in the answer to a connect: not remembered, as another key is
    # already stored for that device.
    clash: bool = False


@dataclass(frozen=True)
class Progress:
    """`fraction` is 0 to 1 by bytes; `counts` are items per status."""

    fraction: float
    counts: dict
    finished: bool


def _object(value):
    if not isinstance(value, dict):
        raise ValueError("The server sent an unreadable answer")
    return value


def _objects(value):
    if not isinstance(value, list):
        raise ValueError("The server sent no list")
    return [_object(item) for item in value]


def _text(body, key):
    value = body.get(key)
    return value if isinstance(value, str) else ""


def _names(body, key):
    value = body.get(key)
    names = value if isinstance(value, list) else []
    return tuple(name for name in names if isinstance(name, str))


def _number(body, key):
    value = body.get(key)
    if isinstance(value, (int, float)) and math.isfinite(value) and value > 0:
        return value
    return 0


def parse_share_status(body):
    body = _object(body)
    if not isinstance(body.get("active"), bool):
        raise ValueError("The server sent no share status")
    peer = body.get("peer") if isinstance(body.get("peer"), dict) else {}
    return ShareStatus(
        active=body["active"],
        expires_at=_number(body, "expiresAt"),
        code_pending=body.get("codePending") is True,
        peer_name=_text(peer, "name"),
        peer_address=_text(peer, "address"),
        address=_text(body, "address"),
        remember=body.get("remember") is True,
    )


def parse_opened(body):
    body = _object(body)
    code = _text(body, "code")
    if not code:
        raise ValueError("The server sent no share code")
    return Opened(code, _number(body, "codeExpiresAt"), _number(body, "expiresAt"))


def parse_manifest(body):
    """The items of GET /api/share/pull/manifest; unknown kinds are left out."""
    return tuple(
        Item(
            kind=item["kind"],
            item_id=_text(item, "id"),
            title=_text(item, "title"),
            creator=_text(item, "creator"),
            size=int(_number(item, "bytes")),
            folder_exists=item.get("folderExists") is True,
        )
        for item in _objects(_object(body).get("items"))
        if item.get("kind") in KINDS and _text(item, "id")
    )


def parse_pull_status(body):
    body = _object(body)
    if not isinstance(body.get("connected"), bool):
        raise ValueError("The server sent no copy status")
    source = body.get("source") if isinstance(body.get("source"), dict) else {}
    return PullStatus(
        connected=body["connected"],
        url=_text(source, "url"),
        running=body.get("running") is True,
        clash=body.get("clash") is True,
        items=tuple(
            CopyItem(
                kind=_text(item, "kind"),
                item_id=_text(item, "id"),
                title=_text(item, "title"),
                status=_text(item, "status"),
                bytes_done=int(_number(item, "bytesDone")),
                bytes_total=int(_number(item, "bytesTotal")),
                error=_text(item, "error"),
                differs=_names(item, "differs"),
                lyrics=item.get("lyrics") is True,
            )
            for item in _objects(body.get("items"))
        ),
    )


def group_code(code):
    """The one-time code in groups of four, easier to read aloud and type."""
    return " ".join(code[start : start + 4] for start in range(0, len(code), 4))


def normalize_code(typed):
    return "".join(typed.split()).lower()


def minutes_left(expires_at, now):
    """Whole minutes until `expires_at` (both in milliseconds), never
    negative."""
    return max(0, math.ceil((expires_at - now) / 60_000))


def is_own_device_only(address):
    """Whether the server found no local network: it then names itself."""
    host = address.rsplit(":", 1)[0]
    return host in ("", "localhost") or host.startswith("127.")


def item_name(item):
    """"Creator – Title", as far as known."""
    return " – ".join(part for part in (item.creator, item.title) if part) or _("Unknown Song")


def kind_label(kind):
    return _(_KIND_LABELS.get(kind, kind))


def status_label(status):
    return _(_STATUS_LABELS.get(status, status))


def _fold(text):
    """Lower case without accents and letters like ø, so "royksopp" finds
    "Røyksopp"."""
    decomposed = unicodedata.normalize("NFKD", text.casefold())
    base = "".join(char for char in decomposed if not unicodedata.combining(char))
    return base.translate(_UNSPLIT_LETTERS)


def filter_items(items, query):
    """Items whose title or creator has every word of `query`."""
    words = _fold(query).split()
    return [
        item
        for item in items
        if all(word in _fold(f"{item.title} {item.creator}") for word in words)
    ]


def toggle_all(selected, listed):
    """Choose every listed item, or none when all are chosen already."""
    keys = {item.key for item in listed}
    return selected - keys if keys and keys <= selected else selected | keys


def selection(items, selected):
    """The chosen items the manifest still lists, and their total size."""
    chosen = [item for item in items if item.key in selected]
    return chosen, sum(item.size for item in chosen)


def progress(items):
    """Over a copy job; an item that ended counts as complete."""
    counts = dict.fromkeys(_STATUS_LABELS, 0)
    done = total = 0
    for item in items:
        if item.status in counts:
            counts[item.status] += 1
        total += item.bytes_total
        ended = item.status in _ENDED
        done += item.bytes_total if ended else min(item.bytes_done, item.bytes_total)
    finished = bool(items) and all(item.status in _ENDED for item in items)
    fraction = 1.0 if finished else done / total if total else 0.0
    return Progress(fraction, counts, finished)


def summary_text(counts):
    """What became of the job, e.g. "2 copied, 1 failed"."""
    open_ = counts["pending"] + counts["running"]
    parts = [
        text.format(count=number)
        for number, text in (
            (counts["done"], ngettext("{count} copied", "{count} copied", counts["done"])),
            (
                counts["present"],
                ngettext("{count} already here", "{count} already here", counts["present"]),
            ),
            (
                counts["differs"],
                ngettext("{count} different", "{count} different", counts["differs"]),
            ),
            (counts["error"], ngettext("{count} failed", "{count} failed", counts["error"])),
            (
                counts["cancelled"],
                ngettext("{count} cancelled", "{count} cancelled", counts["cancelled"]),
            ),
            (open_, ngettext("{count} to go", "{count} to go", open_)),
        )
        if number
    ]
    return ", ".join(parts)
