"""Library sharing calls to the server on this phone (routes:
server/src/plugins/share/; web client: src/lib/companion/libraryShareApi.ts).
All need the master token. Blocking: call them through phosh_toolkit.tasks."""
import http.client
import json
import urllib.error
import urllib.request

from ludus import share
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


def _call(port, token, path, body=None, timeout=_TIMEOUT, parse=None):
    """GET, or POST with `body`; the parsed JSON answer."""
    request = urllib.request.Request(
        _url(port, path),
        data=None if body is None else json.dumps(body).encode(),
        method="GET" if body is None else "POST",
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


def share_status(port, token):
    return _call(port, token, "/api/share/status", parse=share.parse_share_status)


def open_share(port, token):
    return _call(port, token, "/api/share/open", {}, parse=share.parse_opened)


def close_share(port, token):
    # The answer has no address; the next status read brings everything.
    return _call(port, token, "/api/share/close", {}, parse=lambda _body: None)


def pull_status(port, token):
    return _call(port, token, "/api/share/pull/status", parse=share.parse_pull_status)


def connect(port, token, address, code):
    return _call(
        port,
        token,
        "/api/share/pull/connect",
        {"address": address, "code": code},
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


def cancel(port, token):
    return _call(port, token, "/api/share/pull/cancel", {}, parse=share.parse_pull_status)


def disconnect(port, token):
    return _call(port, token, "/api/share/pull/disconnect", {}, parse=share.parse_pull_status)
