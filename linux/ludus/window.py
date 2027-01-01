"""The main window: server state, songs and the Open Game button."""
from gi.repository import Adw, Gdk, Gio, GLib, Gtk
from phosh_toolkit import network, tasks

from ludus import NAME, demo, downloads, game_launcher, library
from ludus.auto_rows import AutoRows
from ludus.downloads_monitor import DownloadsMonitor
from ludus.downloads_page import DownloadsPage
from ludus.headline import Headline
from ludus.i18n import N_, _
from ludus.log_page import LogPage
from ludus.restart_dialog import ask_restart
from ludus.separation_watch import SeparationWatch
from ludus.server import client, links
from ludus.server.supervisor import State
from ludus.share_rows import ShareRows
from ludus.songs_row import SongsRow

_ROOMS_ON = N_("Friends on this Wi-Fi join with one scan")
_ROOMS_OFF = N_("Not available on this system")
# The server answers /health before its room listener helper has reported.
_ROOMS_RETRY_MS = 1000
_ROOMS_ATTEMPTS = 10


class Window(Adw.ApplicationWindow):
    def __init__(self, app, supervisor):
        super().__init__(application=app, title=NAME)
        self.set_default_size(360, 720)
        self.set_size_request(360, 294)
        self._supervisor = supervisor
        self._rooms_launch = None  # the server run whose rooms were asked for

        self._headline = Headline()
        headline = Adw.PreferencesGroup()
        headline.add(self._headline)

        self._switch = Adw.SwitchRow(title=_("Run Host"))
        self._switch_handler = self._switch.connect("notify::active", self._on_switch)
        self._address = Adw.ActionRow(
            title=_("Address for Other Devices"), subtitle_selectable=True, visible=False
        )
        copy = Gtk.Button(
            icon_name="edit-copy-symbolic",
            tooltip_text=_("Copy Address"),
            valign=Gtk.Align.CENTER,
            css_classes=["flat"],
        )
        copy.update_property([Gtk.AccessibleProperty.LABEL], [_("Copy Address")])
        copy.connect("clicked", self._on_copy_address)
        self._address.add_suffix(copy)
        self._rooms = Adw.ActionRow(title=_("Direct Party Rooms"), visible=False)
        server = Adw.PreferencesGroup(
            title=_("Host"),
            description=_("Games in the browser use this phone as their host for songs and "
                          "files."),
        )
        for row in (self._switch, self._address, self._rooms):
            server.add(row)

        # No markup: a folder name may hold "&".
        self._folder = Adw.ActionRow(title=_("Song Folder"), activatable=True, use_markup=False)
        self._folder.add_suffix(Gtk.Image(icon_name="folder-open-symbolic"))
        self._folder.connect("activated", self._on_choose_folder)
        self._downloads = Adw.ActionRow(title=_("Downloads"), activatable=True)
        self._downloads.add_suffix(Gtk.Image(icon_name="go-next-symbolic"))
        self._downloads.connect("activated", self._on_show_downloads)
        songs = Adw.PreferencesGroup(title=_("Songs"))
        self._share = ShareRows(self, supervisor, lambda: self._navigation)
        self._auto = AutoRows(self, supervisor, lambda: self._navigation)
        self._songs = SongsRow(self, supervisor, lambda: self._navigation, self._auto.session)
        library_rows = (self._songs.row, self._folder, self._downloads)
        for row in (*library_rows, *self._share.rows, *self._auto.rows):
            songs.add(row)

        log_row = Adw.ActionRow(title=_("Server Log"), activatable=True)
        log_row.add_suffix(Gtk.Image(icon_name="go-next-symbolic"))
        log_row.connect("activated", lambda *_: self.show_log())
        log = Adw.PreferencesGroup()
        log.add(log_row)

        page = Adw.PreferencesPage()
        for group in (headline, server, songs, log):
            page.add(group)

        self._open = Gtk.Button(
            label=_("Open Game"),
            halign=Gtk.Align.CENTER,
            css_classes=["pill", "suggested-action"],
            margin_top=12,
            margin_bottom=12,
        )
        self._open.connect("clicked", self._on_open_game)

        menu = Gio.Menu()
        menu.append(_("Preferences"), "app.preferences")
        menu.append(_("Report a Problem…"), "app.report-problem")
        menu.append(_("About Party Games"), "app.about")
        header = Adw.HeaderBar()
        header.pack_end(
            Gtk.MenuButton(
                icon_name="open-menu-symbolic", menu_model=menu, tooltip_text=_("Main Menu")
            )
        )
        self._banner = Adw.Banner(button_label=_("Start Again"))
        self._banner.connect("button-clicked", lambda *_: supervisor.start())

        toolbar = Adw.ToolbarView(content=page)
        toolbar.add_top_bar(header)
        toolbar.add_top_bar(self._banner)
        toolbar.add_bottom_bar(self._open)
        self._navigation = Adw.NavigationView()
        self._navigation.add(Adw.NavigationPage(title=NAME, child=toolbar))
        self._toasts = Adw.ToastOverlay(child=self._navigation)
        self.set_content(self._toasts)

        self._monitor = DownloadsMonitor(self, supervisor)
        self._monitor.connect("changed", lambda *_: self._refresh_songs())
        supervisor.connect("changed", lambda *_: self._refresh())
        self._network = network.Watcher()
        self._network.connect("changed", lambda *_: self._refresh_address())
        # A new address in the same network may send no signal.
        self.connect("notify::is-active", lambda *_: self._refresh_address())
        self._refresh()

    def show_toast(self, text):
        self._toasts.add_toast(Adw.Toast(title=text))

    def show_log(self):
        if not isinstance(self._navigation.get_visible_page(), LogPage):
            self._navigation.push(LogPage(self._supervisor))

    def _refresh(self):
        supervisor = self._supervisor
        state = supervisor.state
        running = state is State.RUNNING
        self._switch.handler_block(self._switch_handler)
        self._switch.set_active(state in (State.STARTING, State.RUNNING))
        self._switch.handler_unblock(self._switch_handler)
        self._headline.show_state(state)
        self._refresh_address()
        self._open.set_sensitive(running)
        self._banner.set_title(_(supervisor.error))
        self._banner.set_revealed(state is State.FAILED)
        self._refresh_songs()
        self._refresh_rooms(running)

    def _refresh_address(self):
        if self._supervisor.state is not State.RUNNING:
            address = ""
        elif demo.active():
            address = demo.ADDRESS
        else:
            address = links.lan_url(self._supervisor.launch.port)
        self._address.set_subtitle(address)
        self._address.set_visible(bool(address))

    def _refresh_songs(self):
        if demo.active():
            folder, free = demo.SONG_FOLDER, demo.FREE_SPACE
        else:
            folder = library.music_dir()
            free = library.free_space(folder)
        space = ""
        if free is not None:
            space = "\n" + _("{size} free").format(size=GLib.format_size(free))
        pending = ""
        if self._folder_waits_for_restart():
            pending = "\n" + _("Used after the next start")
        self._folder.set_subtitle(f"{folder}{space}{pending}")
        available = self._monitor.available
        if not available:
            text = _("The host is not running")
        elif self._monitor.jobs is not None:
            text = downloads.summary_text(self._monitor.jobs)
        elif self._monitor.failed:
            text = _("Could not read the downloads")
        else:
            text = _("Loading…")
        self._downloads.set_subtitle(text)
        self._downloads.set_sensitive(available)

    def _on_show_downloads(self, *_args):
        watch = SeparationWatch(self._supervisor)
        self._navigation.push(DownloadsPage(self._monitor, watch))

    def _refresh_rooms(self, running):
        """Ask the server once per run whether direct party rooms work."""
        if demo.active():  # no server to ask
            self._rooms.set_subtitle(_(_ROOMS_ON))
            self._rooms.set_visible(True)
            return
        launch = self._supervisor.launch if running else None
        if launch is self._rooms_launch:
            return
        self._rooms_launch = launch
        self._rooms.set_visible(launch is not None)
        if launch is not None:
            self._rooms.set_subtitle(_("Checking…"))
            self._ask_rooms(launch, _ROOMS_ATTEMPTS)

    def _ask_rooms(self, launch, attempts_left):
        if launch is not self._rooms_launch:  # stopped or restarted meanwhile
            return GLib.SOURCE_REMOVE
        # Set by command.build when it found the helper.
        installed = "ROOM_LISTENER_BIN" in launch.env

        def answered(available, _error):
            if launch is not self._rooms_launch:
                return
            if available:  # the server logs the port itself
                self._rooms.set_subtitle(_(_ROOMS_ON))
            elif installed and attempts_left > 1:
                GLib.timeout_add(_ROOMS_RETRY_MS, self._ask_rooms, launch, attempts_left - 1)
            else:
                self._rooms.set_subtitle(_(_ROOMS_OFF))
                reason = "is not running" if installed else "is not installed"
                self._supervisor.note(f"No direct party rooms: the room listener {reason}")

        tasks.run(client.room_listener, answered, launch.port, launch.token)
        return GLib.SOURCE_REMOVE

    def _on_switch(self, row, _pspec):
        if row.get_active():
            self._supervisor.start()
        else:
            self._supervisor.stop()

    def _on_copy_address(self, *_args):
        Gdk.Display.get_default().get_clipboard().set(self._address.get_subtitle())
        self.show_toast(_("Address copied"))

    def _on_open_game(self, *_args):
        if demo.active():
            self.show_toast(_("Not available in demo mode"))
            return
        game_launcher.open_game(self, self._supervisor.launch, self.show_toast)

    def _on_choose_folder(self, *_args):
        if demo.active():
            self.show_toast(_("Not available in demo mode"))
            return
        dialog = Gtk.FileDialog(title=_("Song Folder"), modal=True)
        current = library.music_dir()
        if current.is_dir():
            dialog.set_initial_folder(Gio.File.new_for_path(str(current)))

        def chosen(dialog, result):
            try:
                folder = dialog.select_folder_finish(result)
            except Exception:  # GLib.Error: dismissed
                return
            self._use_folder(folder.get_path())

        dialog.select_folder(self, None, chosen)

    def _use_folder(self, path):
        if not path or path == str(library.music_dir()):
            return
        library.set_music_dir(path)
        self._refresh_songs()
        if self._folder_waits_for_restart():
            jobs = self._monitor.jobs or ()
            downloading = self._share.copying or any(job.status == "running" for job in jobs)
            ask_restart(self, downloading, self._restart_server)

    def _folder_waits_for_restart(self):
        """The server reads its folders at start: whether the one that is
        starting or running still uses another folder than the chosen one."""
        supervisor = self._supervisor
        if supervisor.state not in (State.STARTING, State.RUNNING) or supervisor.launch is None:
            return False
        used = supervisor.launch.env.get("MUSIC_DIR")
        return used is not None and used != str(library.music_dir())

    def _restart_server(self):
        # It may have been stopped while the question was open.
        if self._supervisor.state in (State.STARTING, State.RUNNING):
            self._supervisor.restart()
