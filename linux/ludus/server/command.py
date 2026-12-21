"""What to run for the companion server: node, the server's entry file,
its environment and working directory. No GTK, no process handling."""
import os
import secrets
import shutil
from dataclasses import dataclass, field
from pathlib import Path

DEFAULT_PORT = 3000
# The built server next to this app in the repository (server/dist).
_SOURCE_TREE_ENTRY = Path(__file__).resolve().parents[3] / "server" / "dist" / "index.js"


# The room listener (direct party rooms, ADR-0014 path A) built in the
# source tree (listener/).
_LISTENER_NAME = "nexumia-listener"
_SOURCE_TREE_LISTENER = Path(__file__).resolve().parents[3] / "listener" / _LISTENER_NAME


class ServerNotFound(Exception):
    """Node or the built server is missing; `kind` names which."""

    def __init__(self, kind, detail):
        super().__init__(detail)
        self.kind = kind


@dataclass(frozen=True)
class Launch:
    argv: list
    env: dict
    cwd: Path
    port: int
    # Master token of this run. Kept in memory only: the app creates a new
    # one for every start, paired browsers keep their own API keys.
    token: str = field(repr=False)


def find_entry(installed="", environ=None):
    """The server's index.js: $LUDUS_SERVER_ENTRY, the path meson wrote
    into config.py, else server/dist of the source tree."""
    environ = os.environ if environ is None else environ
    candidates = [environ.get("LUDUS_SERVER_ENTRY", ""), installed, str(_SOURCE_TREE_ENTRY)]
    for candidate in candidates:
        if candidate and Path(candidate).is_file():
            return Path(candidate)
    raise ServerNotFound("entry", "The Nexumia server is not installed")


def find_node(environ=None):
    environ = os.environ if environ is None else environ
    node = environ.get("LUDUS_NODE") or shutil.which("node", path=environ.get("PATH"))
    if not node:
        raise ServerNotFound("node", "Node.js is not installed")
    return node


def find_listener(entry, environ=None):
    """The room listener binary, or None: $LUDUS_LISTENER, next to the
    server's entry file, on PATH, else listener/ of the source tree.
    Without it the server runs as before and rooms use the other paths."""
    environ = os.environ if environ is None else environ
    candidates = [
        environ.get("LUDUS_LISTENER", ""),
        str(Path(entry).parent / _LISTENER_NAME),
        shutil.which(_LISTENER_NAME, path=environ.get("PATH")) or "",
        str(_SOURCE_TREE_LISTENER),
    ]
    for candidate in candidates:
        if candidate and Path(candidate).is_file() and os.access(candidate, os.X_OK):
            return Path(candidate)
    return None


def build(data_dir, music_dir, port=DEFAULT_PORT, installed="", environ=None):
    """The launch for one server run. `data_dir` holds the server's
    config.json and state files, `music_dir` the song library."""
    environ = os.environ if environ is None else environ
    data_dir, music_dir = Path(data_dir), Path(music_dir)
    token = secrets.token_urlsafe(32)
    env = {
        "PORT": str(port),
        "SECURITY_TOKEN": token,
        "CONFIG_PATH": str(data_dir / "config.json"),
        "MUSIC_DIR": str(music_dir),
        "MODELS_DIR": str(data_dir / "models"),
        # The app opens the browser itself, when the user asks for it.
        "NO_BROWSER": "true",
        "NODE_ENV": "production",
    }
    entry = find_entry(installed, environ)
    listener = find_listener(entry, environ)
    if listener:
        # The server starts and supervises the listener itself.
        env["ROOM_LISTENER_BIN"] = str(listener)
        env["ROOM_LISTENER_DIR"] = str(data_dir / "room-listener")
    return Launch(
        argv=[find_node(environ), str(entry)],
        env=env,
        cwd=data_dir,
        port=port,
        token=token,
    )
