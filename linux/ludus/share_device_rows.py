"""A list of remembered devices: a row each, with a removal that asks first
(it cannot be undone). Hidden without any device."""
from gi.repository import Adw, GLib, Gtk

from ludus.i18n import _


def _date(milliseconds):
    return GLib.DateTime.new_from_unix_local(int(milliseconds / 1000)).format("%x")


def _details(device):
    parts = [device.url] if device.url else []
    if device.created_at and not device.url:
        parts.append(_("Added {date}").format(date=_date(device.created_at)))
    if device.last_used_at:
        parts.append(_("Last used {date}").format(date=_date(device.last_used_at)))
    else:
        parts.append(_("Not used yet"))
    return " · ".join(parts)


class DeviceGroup(Adw.PreferencesGroup):
    """`removal` is (button label, question, explanation with {name});
    `removed(device_id)` follows a confirmed removal. With `activated`, a
    tap on a row calls `activated(device_id)`."""

    def __init__(self, title, removal, removed, activated=None):
        super().__init__(title=title, visible=False)
        self._removal = removal
        self._removed = removed
        self._activated = activated
        self._devices = ()
        self.rows = []
        self.buttons = []

    def show_devices(self, devices, sensitive=True):
        # Rows are kept while the list is the same, so focus stays put.
        if devices != self._devices:
            self._devices = devices
            for row in self.rows:
                self.remove(row)
            self.rows, self.buttons = [], []
            for device in devices:
                self._add_row(device)
        self.set_visible(bool(devices))
        self.set_sensitive(sensitive)

    def _add_row(self, device):
        row = Adw.ActionRow(
            use_markup=False,
            title=device.name,
            subtitle=_details(device),
            title_lines=0,
            subtitle_lines=0,
        )
        button = Gtk.Button(
            label=self._removal[0], valign=Gtk.Align.CENTER, css_classes=["flat"]
        )
        button.connect("clicked", lambda *_: self._ask(device))
        row.add_suffix(button)
        if self._activated:
            row.set_activatable(True)
            row.connect("activated", lambda *_: self._activated(device.device_id))
        self.add(row)
        self.rows.append(row)
        self.buttons.append(button)

    def _ask(self, device):
        label, question, explanation = self._removal
        dialog = Adw.AlertDialog(
            heading=question, body=explanation.format(name=device.name)
        )
        dialog.add_response("cancel", _("Cancel"))
        dialog.add_response("remove", label)
        dialog.set_response_appearance("remove", Adw.ResponseAppearance.DESTRUCTIVE)
        dialog.set_default_response("cancel")
        dialog.set_close_response("cancel")
        dialog.connect("response::remove", lambda *_: self._removed(device.device_id))
        dialog.present(self)
