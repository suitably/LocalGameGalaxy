"""Calls about the song library of the server on this phone. All need the
master token. Blocking: call them through phosh_toolkit.tasks."""
import http.client
import urllib.request

from ludus import songs
from ludus.server.client import _opener, _url
from ludus.server.share_client import _RELAYED_TIMEOUT, _call

# Songs asked for at once. The server answers at most 10000.
PAGE = 500


def song_count(port, token, timeout=5):
    """The songs stored on this phone (the total of GET /api/songs)."""
    request = urllib.request.Request(
        _url(port, "/api/songs?limit=1&txt=0"), headers={"Authorization": f"Bearer {token}"}
    )
    with _opener.open(request, timeout=timeout) as response:
        response.read()
        return int(response.headers["X-Total-Count"])


def all_songs(port, token):
    """Every song, those of other hosts included, page by page."""
    found, page = {}, 1
    while True:
        batch = _call(
            port,
            token,
            f"/api/songs?remote=1&txt=0&limit={PAGE}&page={page}",
            timeout=_RELAYED_TIMEOUT,
            parse=songs.parse_songs,
        )
        # By id: a scan can move a song to the next page meanwhile.
        found.update((song.song_id, song) for song in batch)
        if len(batch) < PAGE:
            return songs.sort_songs(found.values())
        page += 1


def library(port, token):
    """The songs, and the ids of those that can be sent for separation."""
    listed = all_songs(port, token)
    separable = _call(
        port,
        token,
        "/api/share/pull/process/songs",
        timeout=_RELAYED_TIMEOUT,
        parse=songs.parse_separable,
    )
    return listed, separable


def remote_state(port, token):
    """The other hosts' songs and the download; the server asks them."""
    return _call(port, token, "/api/share/remote", timeout=10, parse=songs.parse_remote)


def changes(port, token):
    """What tells whether the list has to be read again: the number of own
    songs and the state of the other hosts. None for what was not answered."""
    try:
        count = song_count(port, token)
    except (OSError, ValueError, TypeError, http.client.HTTPException):
        count = None
    try:
        remote = remote_state(port, token)
    except Exception:  # ShareError: asked again in a moment
        remote = None
    return count, remote


def download(port, token, song_id):
    """"Download to this device" for a song of another host."""
    return _call(
        port,
        token,
        "/api/share/remote/download",
        {"songId": song_id},
        timeout=_RELAYED_TIMEOUT,
        parse=songs.parse_download,
    )
