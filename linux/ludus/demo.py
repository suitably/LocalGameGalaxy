"""Demo mode for the screenshots of a release (release.toml): a fixed
address, song folder and downloads, and a server that is shown as running but never
started. Nothing is written (settings_file) and there is no token or
pairing code. Only the exact value of LUDUS_DEMO switches it on."""
import os

from ludus.server.client import Job
from ludus.server.supervisor import State, Supervisor

ENV = "LUDUS_DEMO"
_VALUE = "screenshots"

ADDRESS = "http://192.168.1.20:3000"
SONG_FOLDER = "~/Music/Party Games"
ROOMS = "On (UDP 47800)"
FREE_SPACE = 24_000_000_000
JOBS = (
    Job("1", "Queen", "Bohemian Rhapsody", "running", 55, ""),
    Job("2", "ABBA", "Waterloo", "pending", 0, ""),
    Job("3", "a-ha", "Take On Me", "done", 100, ""),
)
# Short enough not to wrap on the phone.
_LOG = (
    "🚀 NEXUMIA SERVER RUNNING (HONO)",
    "📍 Local URL: http://localhost:3000",
    f"🌐 Network: {ADDRESS}",
    "[RoomListener] ready on UDP 47800",
)


def active():
    return os.environ.get(ENV) == _VALUE


class DemoSupervisor(Supervisor):
    """Running from the start; starting and stopping do nothing."""

    def __init__(self):
        super().__init__(make_launch=None)
        self.state = State.RUNNING
        self.log.extend(_LOG)

    def start(self):
        pass

    def stop(self):
        pass

    def restart(self):
        pass


def supervisor(make_launch):
    """The app's supervisor: the real one, or the demo one."""
    return DemoSupervisor() if active() else Supervisor(make_launch)
