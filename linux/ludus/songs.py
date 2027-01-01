"""The songs of the library: what the server on this phone says about them,
and what can be done with each one. No GTK here."""
from dataclasses import dataclass

from ludus import auto_separation, separation, share
from ludus.i18n import _, ngettext
from ludus.share_errors import plain

_DOWNLOADING = ("pending", "running")


@dataclass(frozen=True)
class Song:
    """`origin_id` and `origin` are set for a song that is only listed here
    and stored on another host."""

    song_id: str
    title: str
    artist: str
    separated: bool = False
    origin_id: str = ""
    origin: str = ""

    @property
    def creator(self):
        """The name share.filter_items searches besides the title."""
        return self.artist


@dataclass(frozen=True)
class Download:
    """The newest "Download to this device" of the server."""

    song_id: str
    status: str
    error: str


@dataclass(frozen=True)
class Remote:
    """`revision` grows when the songs of the other hosts changed."""

    revision: int
    download: Download | None


@dataclass(frozen=True)
class Action:
    """`kind` is "separate", "cancel", "retry", "remove" or "download"."""

    kind: str
    label: str
    host_id: str = ""
    enabled: bool = True


@dataclass(frozen=True)
class Context:
    """What is known besides the song itself. `hosts` is None until the
    server answered, `separable` holds the ids that can be sent."""

    hosts: list | None = None
    separable: frozenset = frozenset()
    tasks: dict | None = None  # separation.Task by song id
    queue: dict | None = None  # auto_separation.Item by song id
    running_on: str = ""
    automatic: bool = False
    download: Download | None = None


def _text(item, key):
    value = item.get(key) if isinstance(item, dict) else None
    return value if isinstance(value, str) else ""


def parse_songs(body):
    """A page of GET /api/songs. The media links are left out on purpose:
    they carry the token."""
    if not isinstance(body, list):
        raise ValueError("The server sent no list of songs")
    return [
        Song(
            _text(item, "id"),
            _text(item, "title"),
            _text(item, "artist"),
            item.get("hasSeparation") is True,
            _text(item.get("origin"), "hostId"),
            _text(item.get("origin"), "name"),
        )
        for item in body
        if _text(item, "id")
    ]


def parse_separable(body):
    ids = body.get("songIds") if isinstance(body, dict) else None
    if not isinstance(ids, list):
        raise ValueError("The server sent no list of songs to separate")
    return frozenset(song_id for song_id in ids if isinstance(song_id, str))


def parse_download(item):
    if not _text(item, "id"):
        return None
    return Download(_text(item, "id"), _text(item, "status"), _text(item, "error"))


def parse_remote(body):
    if not isinstance(body, dict) or not isinstance(body.get("revision"), int):
        raise ValueError("The server sent no state of the other hosts")
    return Remote(body["revision"], parse_download(body.get("download")))


def sort_songs(songs):
    return sorted(songs, key=lambda song: (share._fold(song.artist), share._fold(song.title)))


def search(songs, query):
    """Songs whose title or artist has every word of `query`."""
    return share.filter_items(songs, query) if query.strip() else list(songs)


def count_text(count):
    return ngettext("{count} song", "{count} songs", count).format(count=count)


def describe(song, context):
    """The state line of a song and the actions it offers."""
    if song.origin_id:
        return _remote(song, context.download)
    task = (context.tasks or {}).get(song.song_id)
    item = (context.queue or {}).get(song.song_id)
    if task and task.open:
        return _task_text(task), _stop(task, item)
    if song.separated:
        return _("Vocals separated"), []
    available = [host for host in context.hosts or () if host.available]
    can_send = song.song_id in context.separable
    if item:
        return _queued(item, task, context, available if can_send else [])
    separate = [_separate(host) for host in available] if can_send else []
    if task and task.state == "failed":
        return separation.task_text(task), _again(task, available if can_send else [])
    if task and task.state == "cancelled":
        return separation.task_text(task), separate
    return _("Not separated"), separate


def _remote(song, download):
    text = _("On “{name}”").format(name=song.origin)
    busy = download is not None and download.status in _DOWNLOADING
    if download is not None and download.song_id == song.song_id:
        if busy:
            return text + "\n" + _("Downloading"), []
        if download.status == "error":
            text += "\n" + _("Download failed: {error}").format(error=plain(download.error))
    # The server copies one song at a time.
    return text, [Action("download", _("Download to This Device"), enabled=not busy)]


def _task_text(task):
    if task.state == "running" and not task.unreachable:
        return _("Separating vocals on {name} – {percent} %").format(
            name=task.host_name, percent=f"{task.progress:.0f}"
        )
    return separation.task_text(task)


def _separate(host):
    text = _("Separate Vocals on {name}").format(name=host.name)
    return Action("separate", text, host.host_id)


def _stop(task, item):
    if item:  # the queue sent it: taking it out cancels the request too
        return [Action("remove", _("Remove from Queue"))]
    if task.state == "cancelling":
        return []
    return [Action("cancel", _("Cancel Separation"))]


def _again(task, available):
    """"Try Again" on the host that failed, else on another one."""
    if not available:
        return []
    ids = [host.host_id for host in available]
    host_id = task.host_id if task.host_id in ids else ids[0]
    return [Action("separate", _("Try Again"), host_id)]


def _queued(item, task, context, available):
    remove = Action("remove", _("Remove from Queue"))
    if item.state == "failed":
        again = []
        if available and context.automatic:
            again = [Action("retry", _("Try Again"))]
        elif available:  # the queue sends nothing while it is off
            host_id = task.host_id if task else ""
            ids = [host.host_id for host in available]
            again = [Action("separate", _("Try Again"), host_id if host_id in ids else ids[0])]
        return auto_separation.item_text(item), [*again, remove]
    if item.state == "running" and context.running_on:
        text = _("Separating vocals on {name}").format(name=context.running_on)
        return text, [remove]
    if item.state == "running":
        return _("Separating vocals"), [remove]
    return _("Waiting in the queue"), [remove]


def missing_text(songs, hosts):
    """One line about why no song can be separated; "" when one can, when
    nothing lacks stems or while the hosts are not known."""
    if hosts is None:
        return ""
    if not any(not song.separated and not song.origin_id for song in songs):
        return ""
    return separation.missing_text(hosts)
