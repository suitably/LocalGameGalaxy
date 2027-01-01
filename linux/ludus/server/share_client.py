"""Library sharing calls to the server on this phone (routes:
server/src/plugins/share/; web client: src/lib/companion/libraryShareApi.ts).
All need the master token. Blocking: call them through phosh_toolkit.tasks."""
import http.client
import json
import urllib.error
from urllib.parse import quote
import urllib.request

from ludus import (
    auto_separation,
    separation,
    share,
    share_devices,
    share_found,
    share_lyrics,
    share_stems,
)
from ludus.server import output
from ludus.server.client import _opener, _url

_TIMEOUT = 5
# The server relays these to the other host, which it gives 15 s each.
_RELAYED_TIMEOUT = 60


class ShareError(Exception):
    """A failed call. The message is the server's text, or "" when this
    phone's server gave no usable answer."""

    # phosh_toolkit.tasks logs a traceback for errors without a `kind`.
    kind = "share"


def _call(port, token, path, body=None, timeout=_TIMEOUT, parse=None, method=None):
    """GET, or POST with `body`, or `method`; the parsed JSON answer."""
    request = urllib.request.Request(
        _url(port, path),
        data=None if body is None else json.dumps(body).encode(),
        method=method or ("GET" if body is None else "POST"),
        headers={"Authorization": f"Bearer {token}", "Content-Type": "application/json"},
    )
    try:
        with _opener.open(request, timeout=timeout) as response:
            return parse(json.load(response))
    except urllib.error.HTTPError as error:
        raise ShareError(_reason(error, token)) from None
    except (OSError, ValueError, http.client.HTTPException):
        raise ShareError("") from None


def _reason(error, token):
    try:
        reason = json.load(error)["error"]
    except (OSError, ValueError, KeyError, TypeError, http.client.HTTPException):
        reason = None
    if not isinstance(reason, str):
        return ""
    return output.redact(reason, token)


def set_announce(port, token, announce):
    """Whether this phone shows up in the other hosts' lists."""
    return _call(
        port,
        token,
        "/api/share/discovery",
        {"announce": announce},
        method="PUT",
        parse=share_found.parse_network,
    )


def _network(port, token):
    """The hosts on this network; none when they cannot be read, which must
    not take the rest of a page with it."""
    try:
        return _call(port, token, "/api/share/discovery", parse=share_found.parse_network)
    except ShareError:
        return share_found.Network()


def share_status(port, token):
    return _call(port, token, "/api/share/status", parse=share.parse_share_status)


def open_share(port, token, remember=False):
    """`remember`: the device that joins keeps its access."""
    return _call(
        port, token, "/api/share/open", {"remember": remember}, parse=share.parse_opened
    )


def give_overview(port, token):
    """The own share, the devices this phone remembers and the network."""
    grants = _call(port, token, "/api/share/grants", parse=share_devices.parse_grants)
    return share_status(port, token), grants, _network(port, token)


def confirm_grant(port, token, grant_id, check):
    """The check code is the same on both devices."""
    return _call(
        port,
        token,
        f"/api/share/grants/{quote(grant_id, safe='')}/confirm",
        {"check": check},
        parse=share_devices.parse_grants,
    )


def revoke_grant(port, token, grant_id):
    return _call(
        port,
        token,
        f"/api/share/grants/{quote(grant_id, safe='')}",
        method="DELETE",
        parse=share_devices.parse_grants,
    )


def take_overview(port, token):
    """The copy side, the hosts that remember this phone and the network."""
    hosts = _call(port, token, "/api/share/pull/hosts", parse=share_devices.parse_hosts)
    return pull_status(port, token), hosts, _network(port, token)


def forget_host(port, token, host_id):
    return _call(
        port,
        token,
        f"/api/share/pull/hosts/{quote(host_id, safe='')}",
        method="DELETE",
        parse=share_devices.parse_hosts,
    )


def show_songs(port, token, host_id, shown):
    """Whether that host's songs appear in this phone's library."""
    return _call(
        port,
        token,
        f"/api/share/pull/hosts/{quote(host_id, safe='')}",
        {"showSongs": shown},
        method="PUT",
        parse=share_devices.parse_hosts,
    )


def connect_remembered(port, token, host_id, address):
    """Without a code; `address` only when the host has a new one, else ""."""
    body = {"hostId": host_id}
    if address:
        body["address"] = address
    return _call(
        port,
        token,
        "/api/share/pull/connect",
        body,
        timeout=_RELAYED_TIMEOUT,
        parse=share.parse_pull_status,
    )


def close_share(port, token):
    # The answer has no address; the next status read brings everything.
    return _call(port, token, "/api/share/close", {}, parse=lambda _body: None)


def pull_status(port, token):
    return _call(port, token, "/api/share/pull/status", parse=share.parse_pull_status)


def confirm_host(port, token, host_id, check):
    """The check code is the same on both devices: only now is the host used."""
    return _call(
        port,
        token,
        f"/api/share/pull/hosts/{quote(host_id, safe='')}/confirm",
        {"check": check},
        parse=share_devices.parse_hosts,
    )


def connect(port, token, address, code, remember=False):
    """`remember`: this user wants the other device as a paired host."""
    return _call(
        port,
        token,
        "/api/share/pull/connect",
        {"address": address, "code": code, "remember": remember},
        timeout=_RELAYED_TIMEOUT,
        parse=share.parse_pull_status,
    )


def manifest(port, token):
    return _call(
        port,
        token,
        "/api/share/pull/manifest",
        timeout=_RELAYED_TIMEOUT,
        parse=share.parse_manifest,
    )


def start(port, token, keys):
    """Copy the items of `keys`, pairs of kind and id."""
    return _call(
        port,
        token,
        "/api/share/pull/start",
        {"items": [{"kind": kind, "id": item_id} for kind, item_id in keys]},
        timeout=_RELAYED_TIMEOUT,
        parse=share.parse_pull_status,
    )


def stem_offers(port, token):
    """The songs on this phone whose separated tracks the other host has."""
    return _call(
        port,
        token,
        "/api/share/pull/stems",
        timeout=_RELAYED_TIMEOUT,
        parse=share_stems.parse_stem_offers,
    )


def start_stems(port, token, song_ids, choice):
    """Fetch the separated tracks of songs this phone has; `choice` is "add",
    or "replace" to take the other host's recording with them."""
    items = [{"kind": "song", "id": song_id, "stems": choice} for song_id in song_ids]
    return _call(
        port,
        token,
        "/api/share/pull/start",
        {"items": items},
        timeout=_RELAYED_TIMEOUT,
        parse=share.parse_pull_status,
    )


def lyrics_offers(port, token):
    """The songs on this phone whose lyrics are other ones on the other host."""
    return _call(
        port,
        token,
        "/api/share/pull/lyrics",
        timeout=_RELAYED_TIMEOUT,
        parse=share_lyrics.parse_lyrics_offers,
    )


def take_lyrics(port, token, song_ids):
    """Take the other host's lyrics for songs this phone has."""
    items = [{"kind": "song", "id": song_id, "lyrics": True} for song_id in song_ids]
    return _call(
        port,
        token,
        "/api/share/pull/start",
        {"items": items},
        timeout=_RELAYED_TIMEOUT,
        parse=share.parse_pull_status,
    )


def cancel(port, token):
    return _call(port, token, "/api/share/pull/cancel", {}, parse=share.parse_pull_status)


def disconnect(port, token):
    return _call(port, token, "/api/share/pull/disconnect", {}, parse=share.parse_pull_status)


_PROCESS = "/api/share/pull/process"


def separation_hosts(port, token):
    """Which remembered hosts can separate vocals for this phone. The
    server asks each of them."""
    return _call(
        port,
        token,
        f"{_PROCESS}/hosts",
        timeout=_RELAYED_TIMEOUT,
        parse=separation.parse_hosts,
    )


def separation_tasks(port, token):
    return _call(port, token, _PROCESS, parse=separation.parse_tasks)


def separate(port, token, song_id, host_id):
    return _call(
        port,
        token,
        _PROCESS,
        {"songId": song_id, "hostId": host_id},
        parse=separation.parse_task,
    )


def cancel_separation(port, token, song_id):
    return _call(
        port,
        token,
        f"{_PROCESS}/{quote(song_id, safe='')}",
        method="DELETE",
        parse=separation.parse_task,
    )


_AUTO = "/api/share/pull/auto"


def _auto(port, token, path="", body=None, method=None):
    return _call(
        port,
        token,
        f"{_AUTO}{path}",
        body,
        timeout=_RELAYED_TIMEOUT,
        parse=auto_separation.parse_status,
        method=method,
    )


def auto_overview(port, token):
    """The queue and the hosts that remember this phone."""
    hosts = _call(port, token, "/api/share/pull/hosts", parse=share_devices.parse_hosts)
    return _auto(port, token), hosts


def auto_backlog(port, token):
    """How many songs turning the setting on would queue."""
    return _call(
        port,
        token,
        f"{_AUTO}/backlog",
        timeout=_RELAYED_TIMEOUT,
        parse=auto_separation.parse_backlog,
    )


def auto_configure(port, token, change):
    """`change`: any of enabled, paused and hostId."""
    return _auto(port, token, body=change, method="PUT")


def auto_remove(port, token, song_id):
    return _auto(port, token, f"/items/{quote(song_id, safe='')}", method="DELETE")


def auto_retry(port, token, song_id):
    return _auto(port, token, f"/items/{quote(song_id, safe='')}/retry", body={})
