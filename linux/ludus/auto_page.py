"""The queue of the automatic separation: what runs, what waits and what
failed and why; pause, remove, try again and the device to use."""
from gi.repository import Adw, Gtk

from ludus import auto_separation
from ludus.i18n import _, ngettext
from ludus.share_frame import SessionPage, pill

# A backlog can hold a whole library: the list shows its start.
SHOWN = 30


class AutoPage(SessionPage):
    def __init__(self, session):
        super().__init__(_("Separation Queue"), session)
        self.summary = Adw.PreferencesGroup()
        self.device = Adw.ComboRow(title=_("Device That Separates"), visible=False)
        self._choices = None
        self._handler_id = self.device.connect("notify::selected", lambda *_: self._chosen())
        self.summary.add(self.device)
        self.songs = None
        self.rows = []
        self.buttons_by_song = {}
        self._shown = None
        self.content = Adw.PreferencesPage()
        self.content.add(self.summary)
        self.stack.add_child(self.content)
        self.pause = pill(_("Pause"), self._toggle_pause)
        self.buttons.append(self.pause)
        session.load_devices()
        self.update()

    def _toggle_pause(self):
        self.session.configure(paused=not self.session.status.paused)

    def _chosen(self):
        if self._choices:
            self.session.configure(hostId=self._choices[self.device.get_selected()][0])

    def _refresh(self):
        status = self.session.status
        if status is None:
            self.buttons.set_visible(False)
            self.show_status(_("Loading…"))
            return
        blocked = auto_separation.blocked_text(status)
        summary = auto_separation.summary_text(status)
        self.summary.set_description(f"{summary}\n{blocked}" if blocked else summary)
        self._show_devices(status)
        self._show_songs(status)
        self.pause.set_visible(status.enabled)
        self.pause.set_label(_("Resume") if status.paused else _("Pause"))
        self.pause.set_sensitive(not self.session.busy)
        self.stack.set_visible_child(self.content)

    def _show_devices(self, status):
        devices = self.session.devices
        choices = [(None, _("Automatic"))] + list(devices)
        if status.host_id and status.host_id not in [d[0] for d in devices]:
            choices.append((status.host_id, _("Chosen Device")))
        selected = next(
            (i for i, choice in enumerate(choices) if choice[0] == (status.host_id or None)), 0
        )
        self.device.handler_block(self._handler_id)
        if choices != self._choices:
            self._choices = choices
            self.device.set_model(Gtk.StringList.new([name for _id, name in choices]))
        self.device.set_selected(selected)
        self.device.handler_unblock(self._handler_id)
        self.device.set_visible(len(devices) > 1 or bool(status.host_id))

    def _show_songs(self, status):
        failed = [item for item in status.items if item.state == "failed"]
        others = [item for item in status.items if item.state != "failed"]
        shown = tuple(others[:SHOWN] + failed[:SHOWN])
        more = len(status.items) - len(shown)
        # Rows are kept while the list is the same, so focus stays put.
        if (shown, more) != self._shown:
            self._shown = (shown, more)
            if self.songs:
                self.content.remove(self.songs)
            self.songs = Adw.PreferencesGroup()
            self.rows, self.buttons_by_song = [], {}
            for item in shown:
                self._add_row(item)
            if more > 0:
                text = ngettext("And {count} more", "And {count} more", more)
                self.songs.add(Adw.ActionRow(title=text.format(count=more)))
            self.content.add(self.songs)
        self.songs.set_sensitive(not self.session.busy)

    def _add_row(self, item):
        row = Adw.ActionRow(
            use_markup=False,
            title=f"{item.artist} - {item.title}",
            subtitle=auto_separation.item_text(item),
            title_lines=0,
            subtitle_lines=0,
        )
        buttons = []
        if item.state == "failed":
            buttons.append(self._button("view-refresh-symbolic", _("Try Again"), "retry", item))
        buttons.append(self._button("list-remove-symbolic", _("Remove"), "remove", item))
        for button in buttons:
            row.add_suffix(button)
        self.buttons_by_song[item.song_id] = buttons
        self.songs.add(row)
        self.rows.append(row)

    def _button(self, icon, label, action, item):
        button = Gtk.Button(
            icon_name=icon, tooltip_text=label, valign=Gtk.Align.CENTER, css_classes=["flat"]
        )
        button.update_property([Gtk.AccessibleProperty.LABEL], [label])
        button.connect("clicked", lambda *_: getattr(self.session, action)(item.song_id))
        return button
