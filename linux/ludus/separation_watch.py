"""Which hosts can separate vocals and how the requests stand, asked while
the downloads page is shown."""
from gi.repository import GLib, GObject
from phosh_toolkit import tasks

from ludus import demo
from ludus.server import share_client

INTERVAL_SECONDS = 3
# Asking the hosts reaches out into the network: less often.
_HOSTS_EVERY = 10


class SeparationWatch(GObject.Object):
    """`hosts` and `requests` (by song id) are None and {} until answered;
    `hosts` stays None for a server without this feature.

    Signal `changed` after every answer; `failed` with the server's text
    after an action that did not work."""

    __gsignals__ = {
        "changed": (GObject.SignalFlags.RUN_FIRST, None, ()),
        "failed": (GObject.SignalFlags.RUN_FIRST, None, (str,)),
    }

    def __init__(self, supervisor):
        super().__init__()
        self._supervisor = supervisor
        self.hosts = None
        self.requests = {}
        self._timer = 0
        self._ticks = 0

    def start(self):
        if not self._timer and not demo.active():
            self._ticks = 0
            self._timer = GLib.timeout_add_seconds(INTERVAL_SECONDS, self._tick)
            self._tick()

    def stop(self):
        if self._timer:
            GLib.source_remove(self._timer)
            self._timer = 0

    def separate(self, song_id, host_id):
        self._act(share_client.separate, song_id, host_id)

    def cancel(self, song_id):
        self._act(share_client.cancel_separation, song_id)

    def _call(self, function, done, *args):
        launch = self._supervisor.launch
        if launch is not None:
            tasks.run(function, done, launch.port, launch.token, *args)

    def _tick(self):
        if self._ticks % _HOSTS_EVERY == 0:
            self._call(share_client.separation_hosts, self._got_hosts)
        self._ticks += 1
        self._call(share_client.separation_tasks, self._got_tasks)
        return GLib.SOURCE_CONTINUE

    def _got_hosts(self, hosts, error):
        if error is None:
            self.hosts = hosts
            self.emit("changed")

    def _got_tasks(self, requests, error):
        if error is None:
            self.requests = {task.song_id: task for task in requests}
            self.emit("changed")

    def _act(self, function, *args):
        def done(task, error):
            if error is not None:
                self.emit("failed", str(error))
                return
            self.requests[task.song_id] = task
            self.emit("changed")

        self._call(function, done, *args)
