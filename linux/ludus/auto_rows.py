"""The switch "Separate New Songs Automatically" of the main page and the
row under it that tells how the queue stands and opens its list."""
from gi.repository import Adw, Gtk

from ludus import auto_separation
from ludus.auto_page import AutoPage
from ludus.auto_session import AutoSession
from ludus.i18n import _


class AutoRows:
    def __init__(self, window, supervisor, navigation):
        self._window = window
        self._navigation = navigation
        self.session = AutoSession(window, supervisor)
        self.switch = Adw.SwitchRow(
            title=_("Separate New Songs Automatically"), title_lines=0, visible=False
        )
        self._handler = self.switch.connect("notify::active", lambda *_: self._toggled())
        self.row = Adw.ActionRow(
            title=_("Separation Queue"),
            activatable=True,
            use_markup=False,
            subtitle_lines=0,
            visible=False,
        )
        self.row.add_suffix(Gtk.Image(icon_name="go-next-symbolic"))
        self.row.connect("activated", lambda *_: self._open())
        self.rows = (self.switch, self.row)
        self.dialog = None
        self._message = ""
        self.session.connect("changed", lambda *_: self.refresh())
        self.session.watch()  # for as long as the window lives
        self.refresh()

    def refresh(self):
        session = self.session
        status = session.status
        shown = status is not None and bool(session.hosts or status.enabled or status.items)
        self.switch.set_visible(shown)
        self.row.set_visible(shown and (status.enabled or bool(status.items)))
        # The queue page shows failures in its banner; here a toast does.
        if session.error and session.error != self._message:
            self._window.show_toast(session.error)
        self._message = session.error
        if not shown:
            return
        self._set_active(status.enabled)
        self.switch.set_sensitive(not session.busy)
        blocked = auto_separation.blocked_text(status)
        summary = auto_separation.summary_text(status)
        self.row.set_subtitle(f"{summary}\n{blocked}" if blocked else summary)

    def _set_active(self, active):
        self.switch.handler_block(self._handler)
        self.switch.set_active(active)
        self.switch.handler_unblock(self._handler)

    def _toggled(self):
        if not self.switch.get_active():
            self.session.configure(enabled=False)
            return
        # On only after the number of songs was seen.
        self._set_active(False)
        self.session.ask_backlog(self._ask)

    def _ask(self, count):
        self.dialog = Adw.AlertDialog(
            heading=_("Separate New Songs Automatically?"),
            body=auto_separation.backlog_text(count),
        )
        self.dialog.add_response("cancel", _("Cancel"))
        self.dialog.add_response("enable", _("Turn On"))
        self.dialog.set_response_appearance("enable", Adw.ResponseAppearance.SUGGESTED)
        self.dialog.set_close_response("cancel")
        self.dialog.connect(
            "response::enable", lambda *_: self.session.configure(enabled=True)
        )
        self.dialog.present(self._window)

    def _open(self):
        self._navigation().push(AutoPage(self.session))
