"""The automatic separation of this phone's server, asked while the window
can be seen, for the two rows of the main page and the queue page."""
from ludus import demo
from ludus.server import share_client
from ludus.share_session import Session, describe


class AutoSession(Session):
    """`status` stays None for a server without the feature; `hosts` are
    the remembered hosts, `devices` pairs of id and name to choose from."""

    interval = 4

    def _reset(self):
        self.status = None
        self.hosts = ()
        self.devices = ()

    def _wanted(self):
        return self.watched and not demo.active()

    def _poll(self):
        if demo.active():
            self._asking = False
            return

        def answered(overview, error):
            self._asking = False
            # An older server has no such route: the rows stay hidden.
            if error is None:
                self.status, self.hosts = overview
                self.emit("changed")

        self._call(share_client.auto_overview, answered)

    def _tick(self):
        self.refresh()  # no remaining time to redraw
        return True

    def configure(self, **change):
        self._change(share_client.auto_configure, change)

    def remove(self, song_id):
        self._change(share_client.auto_remove, song_id)

    def retry(self, song_id):
        self._change(share_client.auto_retry, song_id)

    def ask_backlog(self, answered):
        self._action(share_client.auto_backlog, answered)

    def load_devices(self):
        """The hosts that can separate now; asks each of them."""
        if not self.available or len(self.hosts) < 2:
            self.devices = tuple((host.device_id, host.name) for host in self.hosts)
            return

        def answered(hosts, error):
            if error is None:
                self.devices = tuple((h.host_id, h.name) for h in hosts if h.available)
                self.emit("changed")
            else:
                self.error = describe(error)

        self._call(share_client.separation_hosts, answered)

    def _change(self, function, *args):
        def changed(status):
            self.status = status

        self._action(function, changed, *args)
