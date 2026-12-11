"""HTTP calls to the server on this phone. Blocking: call them through
phosh_toolkit.tasks."""
import json
import urllib.error
import urllib.request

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
