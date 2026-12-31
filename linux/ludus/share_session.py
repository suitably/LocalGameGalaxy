"""What both sharing pages need of the running server: calls that belong to
one server run, and a poll while somebody can see the answer.

A share and a copy live in the server's memory, so a new run starts empty."""
from gi.repository import GLib, GObject
from phosh_toolkit import tasks

from ludus.server.share_client import ShareError
from ludus.server.supervisor import State
from ludus.share_errors import plain


class Session(GObject.Object):
    """`busy` while an action of the user runs; `message` is the failure to
    show, in plain words. Signal `changed` after anything changed.

    Subclasses give `interval`, `_reset()`, `_wanted()` and `_poll()`."""

    __gsignals__ = {"changed": (GObject.SignalFlags.RUN_FIRST, None, ())}
    interval = 1

    def __init__(self, window, supervisor):
        super().__init__()
        self._window = window
        self._supervisor = supervisor
        self._launch = None
        self._timer = 0
        self._asking = False
        self._watchers = 0
        self._run = 0  # ignores answers of earlier server runs
        self.busy = False
        self.error = ""  # of the last action
        self.poll_error = ""  # until a poll succeeds again
        self._reset()
        supervisor.connect("changed", lambda *_: self._sync())
        for signal in ("map", "unmap", "notify::suspended"):
            window.connect(signal, lambda *_: self._update_timer())
        self._sync()

    @property
    def message(self):
        return self.error or self.poll_error

    @property
    def available(self):
        return self._launch is not None

    @property
    def watched(self):
        """Whether a page shows this session."""
        return self._watchers > 0

    @property
    def polling(self):
        return bool(self._timer)

    def watch(self):
        self._watchers += 1
        self.refresh()
        self._update_timer()

    def unwatch(self):
        self._watchers = max(0, self._watchers - 1)
        self._update_timer()

    def refresh(self):
        """Ask the server now, unless it is being asked."""
        if not self.available or self._asking or self.busy:
            return
        self._asking = True
        self._poll()

    def _sync(self):
        running = self._supervisor.state is State.RUNNING
        launch = self._supervisor.launch if running else None
        if launch is self._launch:
            return
        self._launch = launch
        self._run += 1
        self._asking = self.busy = False
        self.error = self.poll_error = ""
        self._reset()
        self._update_timer()
        if self._watchers:
            self.refresh()
        self.emit("changed")

    def _dropped(self):
        """Calls under way are ignored from now on."""

    def _update_timer(self):
        wanted = (
            self.available
            and self._window.get_mapped()
            and not self._window.is_suspended()
            and self._wanted()
        )
        if wanted and not self._timer:
            self._timer = GLib.timeout_add_seconds(self.interval, self._tick)
        elif not wanted and self._timer:
            GLib.source_remove(self._timer)
            self._timer = 0

    def _tick(self):
        self.refresh()
        self.emit("changed")  # the remaining time moves on
        return GLib.SOURCE_CONTINUE

    def _call(self, function, done, *args):
        """function(port, token, *args) in a worker; done(result, error) on
        the main loop, unless the server run has ended meanwhile."""
        run = self._run

        def answered(result, error):
            if run == self._run:
                done(result, error)

        tasks.run(function, answered, self._launch.port, self._launch.token, *args)

    def _action(self, function, done, *args):
        """An action of the user: one at a time, its failure is shown."""
        if not self.available or self.busy:
            return
        self.busy = True
        self.error = ""
        self._run += 1  # a poll still under way is older than this
        self._asking = False
        self._dropped()

        def answered(result, error):
            self.busy = False
            if error is None:
                done(result)
            else:
                self.error = describe(error)
            self._update_timer()
            self.emit("changed")

        self._call(function, answered, *args)
        self.emit("changed")


def describe(error):
    return plain(str(error) if isinstance(error, ShareError) else "")
