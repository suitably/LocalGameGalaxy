"""The taking side: the connection to another host's share, what it offers,
what is chosen and the copy job."""
from ludus import share
from ludus.i18n import _
from ludus.server import share_client
from ludus.share_session import Session, describe


class TakeSession(Session):
    """`status` is the newest PullStatus or None, `items` the other host's
    manifest (None until read, then asked for again with every poll),
    `selected` the chosen keys, `hosts` those that remember this phone."""

    interval = 1

    def _reset(self):
        self.status = None
        self.items = None
        self.selected = frozenset()
        self.hosts = ()
        self.network = None  # Network, once read
        self.stems = None  # StemOffers of this connection
        self.lyrics = None  # LyricsOffers of this connection
        self._comparing = set()
        self.items_error = ""  # until the manifest is read
        self._loading = False

    def _dropped(self):
        self.items_error = ""
        self._loading = False
        self._comparing = set()

    @property
    def message(self):
        return self.error or self.items_error or self.poll_error

    def _wanted(self):
        # A copy is followed to its end, so a server restart can warn.
        return self.running or self.watched

    @property
    def connected(self):
        return bool(self.status and self.status.connected)

    @property
    def running(self):
        return bool(self.status and self.status.running)

    def connect_to(self, address, code, remember=False):
        self._action(
            share_client.connect,
            self._connected,
            address.strip(),
            share.normalize_code(code),
            remember,
        )

    def confirm_host(self, host_id, check):
        def confirmed(hosts):
            self.hosts = hosts

        self._action(share_client.confirm_host, confirmed, host_id, check)

    def connect_remembered(self, host_id, address):
        self._action(
            share_client.connect_remembered, self._connected, host_id, address.strip()
        )

    def _connected(self, status):
        self.status = status
        self.items = None
        self.stems = self.lyrics = None
        self.selected = frozenset()
        if status.clash:
            self.error = _(
                "Not remembered: another key is already stored for this device. "
                "Forget the old entry first if you trust the new one"
            )
        if status.connected:
            self.load_items()
            self.load_offers()
            self.refresh()  # a new pairing waits for its check code
        else:
            self.refresh()  # the host is away: its row says so

    def forget(self, host_id):
        def forgotten(hosts):
            self.hosts = hosts
            self.refresh()  # `busy` is over by now

        self._action(share_client.forget_host, forgotten, host_id)

    def show_songs(self, host_id, shown):
        def answered(hosts):
            self.hosts = hosts

        self._action(share_client.show_songs, answered, host_id, shown)

    def toggle(self, key, chosen):
        selected = self.selected | {key} if chosen else self.selected - {key}
        if selected != self.selected:
            self.selected = selected
            self.emit("changed")

    def toggle_all(self, listed):
        self.selected = frozenset(share.toggle_all(self.selected, listed))
        self.emit("changed")

    def selection(self):
        return share.selection(self.items or (), self.selected)

    def start(self):
        chosen, _size = self.selection()
        if chosen:
            self._action(share_client.start, self._apply, [item.key for item in chosen])

    def start_stems(self, song_ids, choice):
        if song_ids:
            self._action(share_client.start_stems, self._apply, list(song_ids), choice)

    def take_lyrics(self, song_ids):
        if song_ids:
            self._action(share_client.take_lyrics, self._apply, list(song_ids))

    def load_offers(self, ended=False):
        """Both comparisons: read while they run, and again after a copy."""
        for name, call in (
            ("stems", share_client.stem_offers),
            ("lyrics", share_client.lyrics_offers),
        ):
            state = getattr(self, name)
            if state is None or state.checking or ended:
                self._load_offer(name, call)

    def _load_offer(self, name, call):
        if not self.connected or name in self._comparing:
            return
        self._comparing.add(name)

        def answered(state, error):
            self._comparing.discard(name)
            # After a failure the next poll asks again.
            if error is None:
                setattr(self, name, state)
                self.emit("changed")

        self._call(call, answered)

    def cancel(self):
        self._action(share_client.cancel, self._apply)

    def disconnect_source(self):
        def disconnected(status):
            self.status = status
            self.items = None
            self.stems = self.lyrics = None
            self.selected = frozenset()

        self._action(share_client.disconnect, disconnected)

    def _apply(self, status):
        self.status = status
        # A cancelled job still runs until the server noticed: keep asking.
        self.refresh()

    def load_items(self):
        if not self.connected or self._loading:
            return
        self._loading = True

        def answered(items, error):
            self._loading = False
            if error is None:
                self.items, self.items_error = items, ""
            else:
                # The code is used up: a new connection needs another one,
                # so a passing failure must not end this one.
                self.items_error = describe(error)
            self._update_timer()
            self.emit("changed")

        self._call(share_client.manifest, answered)

    def _poll(self):
        def answered(overview, error):
            self._asking = False
            if error is not None:
                self.poll_error = describe(error)
                self.emit("changed")
                return
            self.poll_error = ""
            status, self.hosts, self.network = overview
            before, self.status = self.status, status
            ended = bool(before and before.running and not status.running)
            if not status.connected:
                self.items_error = ""
                self.items = None
                self.stems = self.lyrics = None
                self.selected = frozenset()
            else:
                if self.items is None or ended:
                    self.load_items()  # also says which folders exist now
                self.load_offers(ended)
            self._update_timer()
            self.emit("changed")

        self._call(share_client.take_overview, answered)
