"""The "Get Songs from Another Host" page: connect with address and code,
choose from the other host's list, copy with progress and see the result."""
import dataclasses

from gi.repository import Adw, GLib, Gtk

from ludus import share, share_note
from ludus.share_device_rows import DeviceGroup
from ludus.i18n import _, ngettext
from ludus.share_errors import plain
from ludus.share_found_group import FoundGroup
from ludus.share_frame import SessionPage, flat, pill
from ludus.share_items import ItemList
from ludus.share_lyrics_box import LyricsSummary
from ludus.share_stem_groups import StemGroups


def _wrapped(css_class):
    return Gtk.Label(wrap=True, xalign=0, css_classes=[css_class])


class GetPage(SessionPage):
    def __init__(self, session):
        super().__init__(_("Get Songs"), session)
        self._build_connect()
        self._build_list()
        self._build_buttons()
        self.update()

    def _build_connect(self):
        form = Adw.PreferencesGroup(
            description=_(
                "Open “Share My Library” on the other device and enter its address and code here"
            )
        )
        self.address = Adw.EntryRow(title=_("Address, for example 192.168.1.20:3000"))
        self.code = Adw.EntryRow(title=_("Code"))
        for row in (self.address, self.code):
            row.set_input_hints(Gtk.InputHints.NO_SPELLCHECK | Gtk.InputHints.LOWERCASE)
            row.connect("changed", lambda *_: self._refresh_buttons())
            row.connect("entry-activated", lambda *_: self._on_connect())
            form.add(row)
        self.remember = Adw.SwitchRow(
            title=_("Remember This Device"),
            subtitle=_(
                "For your own devices: compare a check code, then connect without a code"
            ),
            title_lines=0,
            subtitle_lines=0,
        )
        form.add(self.remember)
        self._last_copy = Adw.PreferencesGroup(title=_("Last Copy"))
        self._last_summary = _wrapped("body")
        self._last_copy.add(self._last_summary)
        self.connect_view = Adw.PreferencesPage()
        self.found = FoundGroup(self._on_found)
        self.connect_view.add(self.found)
        self.connect_view.add(form)
        self.hosts = DeviceGroup(
            _("Remembered Devices"),
            (
                _("Forget"),
                _("Forget This Device?"),
                _("You then need a new code to connect to “{name}”"),
            ),
            self.session.forget,
            self._on_host,
            confirmed=self.session.confirm_host,
            songs=(_("Show its songs in my library"), self.session.show_songs),
            pair_again=self._on_pair_again,
        )
        self.hosts.set_description(
            _("Tap to connect. If an address has changed, enter the new one above first")
        )
        self.connect_view.add(self.hosts)
        self.connect_view.add(self._last_copy)
        self.stack.add_child(self.connect_view)

    def _build_list(self):
        top = Adw.PreferencesGroup()
        self.source = _wrapped("dim-label")
        self.bar = Gtk.ProgressBar()
        self.summary = _wrapped("body")
        self.search = Gtk.SearchEntry(placeholder_text=_("Search"))
        self.search.connect("search-changed", lambda *_: self._on_search())
        box = Gtk.Box(orientation=Gtk.Orientation.VERTICAL, spacing=12)
        self.lyrics = LyricsSummary(self.session.take_lyrics)
        for child in (self.source, self.bar, self.summary, self.lyrics, self.search):
            box.append(child)
        top.add(box)
        # The check code of a pairing made just now: the list of devices is
        # not on screen while connected.
        self.pairing = Adw.PreferencesGroup(visible=False)
        self.pairing_row = Adw.ActionRow(
            use_markup=False, title_lines=0, subtitle_lines=0, css_classes=["property"]
        )
        self.pairing_row.set_subtitle_selectable(True)
        self.compare_button = Gtk.Button(
            label=_("Compare"), valign=Gtk.Align.CENTER, css_classes=["suggested-action"]
        )
        self.compare_button.connect("clicked", lambda *_: self._compare_waiting())
        self.pairing_row.add_suffix(self.compare_button)
        self.pairing.add(self.pairing_row)
        self.items = ItemList(self.session.toggle, self.session.take_lyrics)
        items = Adw.PreferencesGroup()
        items.add(self.items)
        self.stems = StemGroups(self.session.start_stems)
        offers = Adw.PreferencesGroup()
        offers.add(self.stems)
        self.list_view = Adw.PreferencesPage()
        self.list_view.add(self.pairing)
        self.list_view.add(offers)
        self.list_view.add(top)
        self.list_view.add(items)
        self.stack.add_child(self.list_view)

    def _build_buttons(self):
        self.connect_button = pill(_("Connect"), self._on_connect)
        self.copy_button = pill(_("Copy"), self._on_copy)
        self.cancel_button = pill(_("Cancel Copy"), self.session.cancel, style="")
        self.all_button = flat(_("Select All / None"), self._on_toggle_all)
        self.disconnect_button = flat(_("Disconnect"), self.session.disconnect_source)
        second = Gtk.Box(spacing=6, halign=Gtk.Align.CENTER)
        second.append(self.all_button)
        second.append(self.disconnect_button)
        self._second = second
        for widget in (self.connect_button, self.copy_button, self.cancel_button, second):
            self.buttons.append(widget)

    def _on_connect(self):
        address, code = self.address.get_text().strip(), self.code.get_text().strip()
        if address and code:
            self.session.connect_to(address, code, self.remember.get_active())

    def _on_host(self, host_id):
        host = next((h for h in self.session.hosts if h.device_id == host_id), None)
        if host and host.link == "none":
            self._on_pair_again()
        elif host and host.link == "pending":
            self.hosts.compare(host)
        else:
            self.session.connect_remembered(host_id, self.address.get_text())

    def _on_found(self, address):
        self.address.set_text(address)
        self.code.grab_focus()

    def _on_pair_again(self):
        # a new code with "Remember this device" on the other one
        self.code.grab_focus()

    def _waiting(self):
        return next((h for h in self.session.hosts if h.link == "pending"), None)

    def _compare_waiting(self):
        host = self._waiting()
        if host:
            self.hosts.compare(host)

    def _on_copy(self):
        share_note.guard(self, self.session.start)

    def _on_search(self):
        self.items.reset_limit()
        self.update()

    def _listed(self):
        listed = share.filter_items(self.session.items or (), self.search.get_text())
        # Songs with other lyrics first: in a large library nobody would find them.
        offers = self.session.lyrics.by_key if self.session.lyrics else {}
        return sorted(listed, key=lambda item: item.key not in offers)

    def _on_toggle_all(self):
        self.session.toggle_all(self._listed())

    def _refresh_buttons(self):
        session = self.session
        connected = session.connected
        running = session.running
        ready = bool(self.address.get_text().strip() and self.code.get_text().strip())
        self.connect_button.set_visible(not connected)
        self.connect_button.set_sensitive(ready and not session.busy)
        self.connect_button.set_label(_("Connecting…") if session.busy else _("Connect"))
        chosen, size = session.selection()
        self.copy_button.set_visible(connected and not running)
        self.copy_button.set_sensitive(bool(chosen) and not session.busy)
        if chosen:
            label = ngettext(
                "Copy {count} Item ({size})", "Copy {count} Items ({size})", len(chosen)
            ).format(count=len(chosen), size=GLib.format_size(size))
        else:
            label = _("Copy")
        self.copy_button.set_label(label)
        self.cancel_button.set_visible(connected and running)
        self.cancel_button.set_sensitive(not session.busy)
        self._second.set_visible(connected and not running)
        self.all_button.set_sensitive(bool(self._listed()))
        self.disconnect_button.set_sensitive(not session.busy)

    def _refresh_pairing(self):
        host = self._waiting()
        self.pairing.set_visible(host is not None)
        if host:
            self.pairing_row.set_title(
                _("Compare this check code with the one on “{name}”").format(
                    name=host.name
                )
            )
            self.pairing_row.set_subtitle(host.check)

    def _refresh(self):
        session = self.session
        status = session.status
        self._refresh_buttons()
        if status is None:
            self.buttons.set_visible(False)
            self.show_status("" if session.message else _("Loading…"))
            return
        jobs = status.items
        progress = share.progress(jobs)
        if not status.connected:
            self.found.show_network(session.network)
            self.hosts.show_devices(session.hosts, not session.busy)
            self._last_copy.set_visible(bool(jobs))
            self._last_summary.set_label(share.summary_text(progress.counts))
            self.stack.set_visible_child(self.connect_view)
            return
        if self.code.get_text():
            self.code.set_text("")  # a code works once
        if self.address.get_text():
            self.address.set_text("")  # else it replaced a remembered host's
        self._refresh_pairing()
        # asks once by itself, also while the list of devices is not on screen
        self.hosts.show_devices(session.hosts, not session.busy)
        self.source.set_label(_("Connected to {url}").format(url=status.url))
        started = status.running or progress.finished
        self.bar.set_visible(started)
        self.bar.set_fraction(progress.fraction)
        self.summary.set_visible(started)
        self.summary.set_label(share.summary_text(progress.counts))
        listed = self._listed()
        by_key = {job.key: _with_plain_error(job) for job in jobs}
        idle = not (status.running or session.busy)
        offers = session.lyrics.by_key if session.lyrics else {}
        self.items.show_items(listed, session.selected, by_key, status.running, offers, idle)
        self.lyrics.show_offers(session.lyrics, idle)
        copies = {key: job for key, job in by_key.items() if not job.lyrics}
        self.stems.show_offers(session.stems, copies, idle)
        self.search.set_visible(bool(session.items))
        if session.items is None:
            empty = "" if session.items_error else _("Loading…")
        elif not session.items:
            empty = _("The other device shares nothing")
        elif not listed:
            empty = _("Nothing found")
        else:
            empty = ""
        self.items.empty.set_label(empty)
        self.items.empty.set_visible(bool(empty))
        self.stack.set_visible_child(self.list_view)


def _with_plain_error(job):
    return dataclasses.replace(job, error=plain(job.error)) if job.error else job
