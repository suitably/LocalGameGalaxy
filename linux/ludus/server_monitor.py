"""Asks the running server one question every few seconds, as long as the
window can be seen."""
import http.client

from gi.repository import GLib, GObject
from phosh_toolkit import tasks

from ludus import demo
from ludus.server.supervisor import State


class ServerMonitor(GObject.Object):
    """`value` is the newest answer, or None before the first one and while
    there is no server to ask; `failed` is true when there is no value
    because the server did not give one.

    Subclasses give `interval`, `fetch(port, token)` and `demo_value()`.

    Signal `changed` after every answer and when polling ends."""

    __gsignals__ = {"changed": (GObject.SignalFlags.RUN_FIRST, None, ())}
    interval = 3

    def __init__(self, window, supervisor):
        super().__init__()
        self._window = window
        self._supervisor = supervisor
        # Demo mode has fixed values and no server to ask.
        self.value = self.demo_value() if demo.active() else None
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
        if not available and (self.value is not None or self.failed):
            self.value, self.failed = None, False
            self.emit("changed")
        if wanted and not self._timer:
            self._timer = GLib.timeout_add_seconds(self.interval, self._tick)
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

    def _fetch(self, port, token):
        """The answer, or None when the server did not give it. Caught here,
        so that a failure every few seconds does not fill the app's log."""
        try:
            return self.fetch(port, token)
        except (OSError, ValueError, TypeError, http.client.HTTPException):
            return None

    def _ask(self):
        if self._asking:
            return
        self._asking = True
        run = self._run

        def answered(value, _error):
            if run != self._run:
                return
            self._asking = False
            # After a failure the last answer stays.
            if value is not None:
                self.value = value
            self.failed = self.value is None
            self.emit("changed")

        launch = self._supervisor.launch
        tasks.run(self._fetch, answered, launch.port, launch.token)
