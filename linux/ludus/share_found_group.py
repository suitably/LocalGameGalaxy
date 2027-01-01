"""The "Hosts on This Network" list above the address field. Hidden while
the server does not look."""
from gi.repository import Adw, Gtk

from ludus.i18n import _


class FoundGroup(Adw.PreferencesGroup):
    """`picked(address)` follows a tap on a row."""

    def __init__(self, picked):
        super().__init__(title=_("Hosts on This Network"), visible=False)
        self._picked = picked
        self._hosts = None
        self.rows = []

    def show_network(self, network):
        self.set_visible(bool(network and network.available))
        # Rows are kept while the list is the same, so focus stays put.
        if not network or network.hosts == self._hosts:
            return
        self._hosts = network.hosts
        for row in self.rows:
            self.remove(row)
        self.rows = [self._row(host) for host in network.hosts]
        for row in self.rows:
            self.add(row)
        self.set_description(
            _("Tap one to fill in its address. Over a VPN, type the address")
            if network.hosts
            else _("None found yet. You can also type the address")
        )

    def _row(self, host):
        details = [host.address]
        if host.paired:
            details.append(_("Paired"))
        row = Adw.ActionRow(
            use_markup=False,
            title=host.name,
            subtitle=" · ".join(details),
            title_lines=0,
            subtitle_lines=0,
            activatable=True,
        )
        row.add_suffix(Gtk.Image(icon_name="go-next-symbolic"))
        row.connect("activated", lambda *_: self._picked(host.address))
        return row
