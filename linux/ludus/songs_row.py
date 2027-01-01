"""The row "Songs" of the main window: how many songs are stored here; it
opens the list of the library."""
from gi.repository import Adw, Gtk

from ludus import demo, songs
from ludus.i18n import _
from ludus.separation_watch import SeparationWatch
from ludus.server import library_client
from ludus.server_monitor import ServerMonitor
from ludus.songs_page import SongsPage
from ludus.songs_watch import LibraryWatch


class CountMonitor(ServerMonitor):
    interval = 10

    def fetch(self, port, token):
        return library_client.song_count(port, token)

    def demo_value(self):
        return demo.SONG_COUNT


class SongsRow:
    def __init__(self, window, supervisor, navigation, auto):
        """`auto` is the window's AutoSession: the queue of the server."""
        self._window = window
        self._supervisor = supervisor
        self._navigation = navigation
        self._auto = auto
        self.row = Adw.ActionRow(title=_("Songs"), activatable=True)
        self.row.add_suffix(Gtk.Image(icon_name="go-next-symbolic"))
        self.row.connect("activated", lambda *_: self._open())
        self.monitor = CountMonitor(window, supervisor)
        self.monitor.connect("changed", lambda *_: self.refresh())
        supervisor.connect("changed", lambda *_: self.refresh())
        self.refresh()

    def refresh(self):
        available = self.monitor.available
        if not available:
            text = _("The server is not running")
        elif self.monitor.value is not None:
            text = songs.count_text(self.monitor.value)
        elif self.monitor.failed:
            text = _("Could not read the songs")
        else:
            text = _("Loading…")
        self.row.set_subtitle(text)
        self.row.set_sensitive(available)

    def _open(self):
        if demo.active():
            self._window.show_toast(_("Not available in demo mode"))
            return
        library = LibraryWatch(self._window, self._supervisor)
        separation = SeparationWatch(self._supervisor)
        self._navigation().push(SongsPage(library, separation, self._auto))
