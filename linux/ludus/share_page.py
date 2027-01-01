"""The "Share My Library" page: open a share, show what the other device
enters and how long it lasts, and end it."""
from gi.repository import Adw, Gtk

from ludus import share, share_note
from ludus.share_device_rows import DeviceGroup
from ludus.i18n import _, ngettext
from ludus.share_frame import SessionPage, flat, pill


def _value_row(title):
    return Adw.ActionRow(
        title=title, subtitle_selectable=True, use_markup=False, css_classes=["property"]
    )


class SharePage(SessionPage):
    def __init__(self, session):
        super().__init__(_("Share My Library"), session)

        intro = Adw.PreferencesGroup(
            description=_(
                "Opens the library of this phone for one other device in the same network, "
                "read-only and for two hours"
            )
        )
        self.enter = Adw.PreferencesGroup(
            description=_(
                "Enter this on the other device under “Get Songs from Another Host” "
                "or, in the web app, “Copy from another device”"
            )
        )
        self.address = _value_row(_("Address"))
        self.code = _value_row(_("Code"))
        self.enter.add(self.address)
        self.enter.add(self.code)
        self.state = Adw.ActionRow(use_markup=False, title_lines=0, subtitle_lines=0)
        state = Adw.PreferencesGroup()
        state.add(self.state)
        self._state_group = state
        self.remember = Adw.SwitchRow(
            title=_("Remember This Device"),
            subtitle_lines=0,
            active=session.remember,
        )
        self.remember.connect("notify::active", lambda *_: self._on_remember())
        intro.add(self.remember)
        self.announce = Adw.SwitchRow(
            title=_("Show This Phone on the Network"),
            subtitle=_(
                "Other hosts see its name and address. This gives nobody access"
            ),
            title_lines=0,
            subtitle_lines=0,
        )
        self.announce.connect("notify::active", lambda *_: self._on_announce())
        self._network_group = Adw.PreferencesGroup(visible=False)
        self._network_group.add(self.announce)
        self.devices = DeviceGroup(
            _("My Devices"),
            (
                _("Revoke"),
                _("Revoke Access?"),
                _("“{name}” can no longer read this library without a new code"),
            ),
            session.revoke,
            confirmed=session.confirm,
        )
        self.content = Adw.PreferencesPage()
        for group in (intro, self.enter, state, self._network_group, self.devices):
            self.content.add(group)
        self.stack.add_child(self.content)

        self.open_button = pill(_("Share with One Device"), self._on_open)
        self.new_button = flat(_("New Code"), self._on_open)
        self.stop_button = pill(_("Stop Sharing"), session.close, style="")
        self.new_button.set_tooltip_text(_("Ends the current share"))
        for button in (self.open_button, self.stop_button, self.new_button):
            self.buttons.append(button)
        self.update()

    def _on_remember(self):
        self.session.remember = self.remember.get_active()
        self.update()

    def _on_announce(self):
        network = self.session.network
        if network and self.announce.get_active() != network.announce:
            self.session.set_announce(self.announce.get_active())

    def _refresh_announce(self):
        network = self.session.network
        shown = bool(network and network.available and network.can_announce)
        self._network_group.set_visible(shown)
        # A switch that is being changed keeps its place until the answer.
        if shown and not self.session.busy:
            self.announce.set_active(network.announce)
        self.announce.set_sensitive(not self.session.busy)

    def _on_open(self):
        share_note.guard(self, self.session.open)

    def _refresh(self):
        session = self.session
        status = session.status
        if status is None:
            self.buttons.set_visible(False)
            self.show_status("" if session.message else _("Loading…"))
            return
        active = status.active
        self.remember.set_active(session.remember)  # off again after a server restart
        if active and status.remember != session.remember:
            note = _("Applies from the next code")
        else:
            note = _("For your own devices: later without a code, until you revoke it")
        self.remember.set_subtitle(note)
        self.devices.show_devices(session.devices, not session.busy)
        self._refresh_announce()
        code = session.code
        self.enter.set_visible(bool(code))
        if code:
            own_only = share.is_own_device_only(status.address)
            self.address.set_subtitle(
                _("This phone is not in a local network") if own_only else status.address
            )
            minutes = session.code_minutes()
            self.code.set_title(
                ngettext(
                    "Code (valid for {count} minute)",
                    "Code (valid for {count} minutes)",
                    minutes,
                ).format(count=minutes)
            )
            self.code.set_subtitle(share.group_code(code))

        self._state_group.set_visible(active)
        if active:
            minutes = session.minutes()
            ends = ngettext(
                "Sharing ends in {count} minute",
                "Sharing ends in {count} minutes",
                minutes,
            ).format(count=minutes)
            if status.peer_name:
                title = _("{name} ({address}) is connected").format(
                    name=status.peer_name, address=status.peer_address
                )
            elif status.code_pending:
                title = _("Waiting for the other device")
            else:
                title = _("The code has expired. Create a new code if no device has joined")
            self.state.set_title(title)
            self.state.set_subtitle(ends)

        self.open_button.set_visible(not active)
        self.stop_button.set_visible(active)
        self.new_button.set_visible(active)
        for button in (self.open_button, self.stop_button, self.new_button):
            button.set_sensitive(not session.busy)
        self.stack.set_visible_child(self.content)
