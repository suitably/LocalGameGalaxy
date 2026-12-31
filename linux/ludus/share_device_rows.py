"""A list of remembered devices: a row each, with a removal that asks first
(it cannot be undone). Hidden without any device."""
from gi.repository import Adw, GLib, Gtk

from ludus.i18n import _


def _date(milliseconds):
    return GLib.DateTime.new_from_unix_local(int(milliseconds / 1000)).format("%x")


def _link_text(device):
    if device.link == "confirmed":
        return _("Paired for the encrypted connection")
    if device.link == "none":
        return _("Needs pairing again for the encrypted connection")
    if device.link != "pending":
        return ""
    if device.url:  # this phone entered the code; the other device confirms
        return _("Check code {code}: compare it and answer on that device").format(
            code=device.check
        )
    return _("Waiting for the check code")


def _details(device):
    parts = [device.url] if device.url else []
    if device.created_at and not device.url:
        parts.append(_("Added {date}").format(date=_date(device.created_at)))
    if device.last_used_at:
        parts.append(_("Last used {date}").format(date=_date(device.last_used_at)))
    else:
        parts.append(_("Not used yet"))
    if _link_text(device):
        parts.append(_link_text(device))
    return " · ".join(parts)


class DeviceGroup(Adw.PreferencesGroup):
    """`removal` is (button label, question, explanation with {name});
    `removed(device_id)` follows a confirmed removal. With `activated`, a
    tap on a row calls `activated(device_id)`. With `confirmed`, a pending
    pairing asks to compare its check code, once by itself and again from
    its row: `confirmed(device_id, check)` when the codes are the same,
    else `removed`."""

    def __init__(self, title, removal, removed, activated=None, confirmed=None):
        super().__init__(title=title, visible=False)
        self._removal = removal
        self._removed = removed
        self._activated = activated
        self._confirmed = confirmed
        self._shown_checks = set()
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
        if self._confirmed and sensitive:
            for device in devices:
                if device.link == "pending" and device.check not in self._shown_checks:
                    self._compare(device)
                    break  # one question at a time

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
        if self._confirmed and device.link == "pending":
            compare = Gtk.Button(
                label=_("Compare"),
                valign=Gtk.Align.CENTER,
                css_classes=["suggested-action"],
            )
            compare.connect("clicked", lambda *_: self._compare(device))
            row.add_suffix(compare)
        row.add_suffix(button)
        if self._activated:
            row.set_activatable(True)
            row.connect("activated", lambda *_: self._activated(device.device_id))
        self.add(row)
        self.rows.append(row)
        self.buttons.append(button)

    def _compare(self, device):
        self._shown_checks.add(device.check)
        dialog = Adw.AlertDialog(
            heading=_("Compare the Check Code"),
            body=_(
                "“{name}” now shows a check code. Choose “Matches” only if all twelve "
                "characters are the same there"
            ).format(name=device.name),
            extra_child=Gtk.Label(
                label=device.check, wrap=True, css_classes=["title-2", "monospace"]
            ),
        )
        dialog.add_response("match", _("Matches"))
        dialog.add_response("mismatch", _("Does Not Match"))
        dialog.set_response_appearance("mismatch", Adw.ResponseAppearance.SUGGESTED)
        dialog.set_default_response("mismatch")
        # Escape or a swipe leaves the pairing waiting.
        dialog.set_close_response("later")
        dialog.connect(
            "response::match",
            lambda *_: self._confirmed(device.device_id, device.check),
        )
        dialog.connect("response::mismatch", lambda *_: self._removed(device.device_id))
        dialog.present(self)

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
