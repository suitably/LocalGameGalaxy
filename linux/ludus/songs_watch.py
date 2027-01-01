"""The library as the songs page shows it, read again when it changed."""
from gi.repository import GLib, GObject
from phosh_toolkit import tasks

from ludus.server import library_client
from ludus.server.supervisor import State

INTERVAL_SECONDS = 3


class LibraryWatch(GObject.Object):
    """`songs` is None until the list was read; `failed` is true when there
    is none because the server did not give it.

    Signal `changed` after news; `failed-action` with the server's text
    after a download that could not start."""

    __gsignals__ = {
        "changed": (GObject.SignalFlags.RUN_FIRST, None, ()),
        "failed-action": (GObject.SignalFlags.RUN_FIRST, None, (str,)),
    }

    def __init__(self, window, supervisor):
        super().__init__()
        self._window = window
        self._supervisor = supervisor
        self.songs = None
        self.separable = frozenset()
        self.download_state = None
        self.failed = False
        self._timer = 0
        self._launch = None
        self._seen = None  # what the list was read for
        self._loading = False
        self._stale = True
        self._asking = False
        self._handlers = []

    @property
    def available(self):
        supervisor = self._supervisor
        return supervisor.state is State.RUNNING and supervisor.launch is not None

    def start(self):
        if self._timer:
            return
        self._handlers = [self._supervisor.connect("changed", lambda *_: self._tick())]
        self._timer = GLib.timeout_add_seconds(INTERVAL_SECONDS, self._tick)
        self._stale = True
        self._tick()

    def stop(self):
        if self._timer:
            GLib.source_remove(self._timer)
            self._timer = 0
            for handler in self._handlers:
                self._supervisor.disconnect(handler)

    def reload(self):
        """The list changed: read it again."""
        self._stale = True
        self._load()

    def download(self, song_id):
        def done(state, error):
            if error is not None:
                self.emit("failed-action", str(error))
                return
            self.download_state = state
            self.emit("changed")

        self._call(library_client.download, done, song_id)

    def _call(self, function, done, *args):
        """Nothing is done with the answer of an earlier server run."""
        launch = self._launch
        if launch is None:
            return

        def answered(result, error):
            if launch is self._launch:
                done(result, error)

        tasks.run(function, answered, launch.port, launch.token, *args)

    def _tick(self):
        launch = self._supervisor.launch if self.available else None
        if launch is not self._launch:
            self._launch = launch
            self.songs, self.separable, self.download_state = None, frozenset(), None
            self.failed, self._seen = False, None
            self._loading = self._asking = False
            self._stale = True
            self.emit("changed")
        # Nothing is asked while the window cannot be seen.
        if not self._window.is_suspended():
            self._load()
            self._ask()
        return GLib.SOURCE_CONTINUE

    def _ask(self):
        if self._asking or self._launch is None:
            return
        self._asking = True

        def answered(news, error):
            self._asking = False
            if error is not None:
                return
            count, remote = news
            download = remote.download if remote else self.download_state
            seen = (
                count,
                remote.revision if remote else None,
                (download.song_id, download.status) if download else None,
            )
            changed = download != self.download_state
            self.download_state = download
            if self._seen is not None and seen != self._seen:
                self._stale = True
                self._load()
            self._seen = seen
            if changed:
                self.emit("changed")

        self._call(library_client.changes, answered)

    def _load(self):
        if not self._stale or self._loading or self._launch is None:
            return
        self._loading, self._stale = True, False

        def answered(result, error):
            self._loading = False
            if error is None:
                self.songs, self.separable = result
            else:
                self._stale = True  # tried again on the next tick
            self.failed = self.songs is None
            self.emit("changed")
            if error is None:
                self._load()

        self._call(library_client.library, answered)
