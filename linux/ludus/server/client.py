"""HTTP calls to the server on this phone. Blocking: call them through
phosh_toolkit.tasks."""
import enum
import http.client
import json
import urllib.error
import urllib.request
from dataclasses import dataclass

from ludus.server import output

# Never through a system proxy: the server is on this device.
_opener = urllib.request.build_opener(urllib.request.ProxyHandler({}))


def _url(port, path):
    return f"http://127.0.0.1:{port}{path}"


def healthy(port, timeout=2):
    """Whether the server answers GET /health with status "ok"."""
    try:
        with _opener.open(_url(port, "/health"), timeout=timeout) as response:
            return json.load(response).get("status") == "ok"
    except (OSError, ValueError, AttributeError):
        return False


class Readiness(enum.Enum):
    WAITING = "waiting"  # no usable answer yet
    READY = "ready"
    FOREIGN = "foreign"  # another program answers on the port


def readiness(port, token, timeout=2):
    """Whether the server of this run answers. /health needs no token, so
    any server on the port passes it; only this run's server knows the
    master token."""
    if not healthy(port, timeout):
        return Readiness.WAITING
    try:
        known = isinstance(_room_listener_state(port, token, timeout), bool)
    except urllib.error.HTTPError as error:
        # 401 is another Nexumia server, 404 one without this route.
        return Readiness.WAITING if error.code >= 500 else Readiness.FOREIGN
    except (OSError, http.client.HTTPException):
        return Readiness.WAITING
    except (ValueError, AttributeError):
        return Readiness.FOREIGN
    return Readiness.READY if known else Readiness.FOREIGN


def _room_listener_state(port, token, timeout):
    """`available` of GET /api/room-listener (master token). The answer
    also holds the listener's host token (controlUrl), which is dropped
    here."""
    request = urllib.request.Request(
        _url(port, "/api/room-listener"), headers={"Authorization": f"Bearer {token}"}
    )
    with _opener.open(request, timeout=timeout) as response:
        return json.load(response).get("available")


def room_listener(port, token, timeout=2):
    """Whether direct party rooms are available. An error counts as not
    available."""
    try:
        return _room_listener_state(port, token, timeout) is True
    except (OSError, ValueError, AttributeError, http.client.HTTPException):
        return False


def pairing_code(port, token, timeout=5):
    """A fresh one-time pairing code (POST /api/pair/code, master token)."""
    request = urllib.request.Request(
        _url(port, "/api/pair/code"),
        data=b"{}",
        method="POST",
        headers={"Authorization": f"Bearer {token}", "Content-Type": "application/json"},
    )
    with _opener.open(request, timeout=timeout) as response:
        code = json.load(response).get("code")
    if not isinstance(code, str) or not code:
        raise ValueError("The server sent no pairing code")
    return code


@dataclass(frozen=True)
class Job:
    """One download of the server. `status` is "pending", "running",
    "done" or "error"; `progress` is 0 to 100. The server's `log` lines
    are deliberately left out: they may hold paths. `song_id` is the song
    a finished download is now ("" without one), `separable` whether it
    still lacks separated vocals."""

    job_id: str
    artist: str
    title: str
    status: str
    progress: float
    error: str
    song_id: str = ""
    separable: bool = False


def download_jobs(port, token, timeout=5):
    """The server's downloads (GET /api/usdb/jobs, master token), oldest
    first. Raises ValueError when the answer is not a list of jobs."""
    request = urllib.request.Request(
        _url(port, "/api/usdb/jobs"), headers={"Authorization": f"Bearer {token}"}
    )
    with _opener.open(request, timeout=timeout) as response:
        body = json.load(response)
    if not isinstance(body, list) or not all(isinstance(item, dict) for item in body):
        raise ValueError("The server sent no list of downloads")
    return [_job(item, token) for item in body]


def _job(item, token):
    def text(key):
        value = item.get(key)
        return value if isinstance(value, str) else ""

    progress = item.get("progress")
    if not isinstance(progress, (int, float)):
        progress = 0
    return Job(
        job_id=text("jobId"),
        artist=text("artist"),
        title=text("title"),
        status=text("status"),
        progress=float(min(100, max(0, progress))),
        error=output.redact(text("error"), token),
        song_id=text("librarySongId"),
        separable=item.get("separable") is True,
    )
