"""Asks the running server for its downloads every few seconds, as long as
the window can be seen."""
import http.client

from gi.repository import GLib, GObject
from phosh_toolkit import tasks

from ludus import demo
from ludus.server import client
from ludus.server.supervisor import State

INTERVAL_SECONDS = 3


def _fetch(port, token):
    """The jobs, or None when the server did not give them. Caught here, so
    that a failure every few seconds does not fill the app's log."""
    try:
        return client.download_jobs(port, token)
    except (OSError, ValueError, http.client.HTTPException):
        return None


class DownloadsMonitor(GObject.Object):
    """`jobs` is the newest list, or None before the first answer and while
    there is no server to ask; `failed` is true when there is no list
    because the server did not give one.

    Signal `changed` after every answer and when polling ends."""

    __gsignals__ = {"changed": (GObject.SignalFlags.RUN_FIRST, None, ())}

    def __init__(self, window, supervisor):
        super().__init__()
        self._window = window
        self._supervisor = supervisor
        # Demo mode has fixed downloads and no server to ask.
        self.jobs = list(demo.JOBS) if demo.active() else None
        self.failed = False
        self._timer = 0
        self._asking = False
        self._run = 0  # ignores answers to questions of earlier runs
        for signal in ("map", "unmap", "notify::suspended"):
            window.connect(signal, lambda *_: self._update())
        supervisor.connect("changed", lambda *_: self._update())
        self._update()

    @property
    def available(self):
        """Whether there is a server to ask: running, and started by us
        (without a `launch` there is no port and token)."""
        supervisor = self._supervisor
        if demo.active():
            return True
        return supervisor.state is State.RUNNING and supervisor.launch is not None

    @property
    def polling(self):
        return bool(self._timer)

    def _update(self):
        if demo.active():
            return
        available = self.available
        wanted = available and self._window.get_mapped() and not self._window.is_suspended()
        if not available and (self.jobs is not None or self.failed):
            self.jobs, self.failed = None, False
            self.emit("changed")
        if wanted and not self._timer:
            self._timer = GLib.timeout_add_seconds(INTERVAL_SECONDS, self._tick)
            self._ask()
        elif not wanted and self._timer:
            GLib.source_remove(self._timer)
            self._timer = 0
            self._run += 1
            self._asking = False
            self.emit("changed")

    def _tick(self):
        self._ask()
        return GLib.SOURCE_CONTINUE

    def _ask(self):
        if self._asking:
            return
        self._asking = True
        run = self._run

        def answered(jobs, _error):
            if run != self._run:
                return
            self._asking = False
            # After a failure the last list stays.
            if jobs is not None:
                self.jobs = jobs
            self.failed = self.jobs is None
            self.emit("changed")

        launch = self._supervisor.launch
        tasks.run(_fetch, answered, launch.port, launch.token)
