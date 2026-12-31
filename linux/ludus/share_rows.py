"""The two rows of the main page that lead to library sharing, and the
state behind their pages. Both work only while this phone's server runs."""
from gi.repository import Adw, Gtk

from ludus import demo
from ludus.get_page import GetPage
from ludus.i18n import _
from ludus.share_give import GiveSession
from ludus.share_page import SharePage
from ludus.share_take import TakeSession


class ShareRows:
    def __init__(self, window, supervisor, navigation):
        self._window = window
        self._navigation = navigation
        self.give = GiveSession(window, supervisor)
        self.take = TakeSession(window, supervisor)
        self.share = _row(_("Share My Library"), lambda: self._push(SharePage, self.give))
        self.get = _row(
            _("Get Songs from Another Host"), lambda: self._push(GetPage, self.take)
        )
        self.rows = (self.share, self.get)
        supervisor.connect("changed", lambda *_: self.refresh())
        self.take.connect("changed", lambda *_: self.refresh())
        self.refresh()

    @property
    def copying(self):
        """Whether a copy would be interrupted by a server restart."""
        return self.take.running

    def refresh(self):
        available = self.give.available or demo.active()
        for row in self.rows:
            row.set_sensitive(available)
        if not available:
            subtitle = _("The server is not running")
        else:
            subtitle = _("With one other device in the same network")
        self.share.set_subtitle(subtitle)
        if available and self.copying:
            subtitle = _("Copying…")
        self.get.set_subtitle(subtitle)

    def _push(self, page, session):
        if demo.active():
            self._window.show_toast(_("Not available in demo mode"))
            return
        self._navigation().push(page(session))


def _row(title, activated):
    row = Adw.ActionRow(title=title, activatable=True)
    row.add_suffix(Gtk.Image(icon_name="go-next-symbolic"))
    row.connect("activated", lambda *_: activated())
    return row
