"""The main window: server state, songs and the Open Game button."""
from gi.repository import Adw, Gdk, Gio, GLib, Gtk
from phosh_toolkit import tasks

from ludus import NAME, demo, downloads, game_launcher, library
from ludus.downloads_monitor import DownloadsMonitor
from ludus.downloads_page import DownloadsPage
from ludus.log_page import LogPage
from ludus.server import client, links
from ludus.server.supervisor import State

_STATUS = {
    State.STOPPED: "Stopped",
    State.STARTING: "Starting…",
    State.RUNNING: "Running",
    State.FAILED: "Stopped after an error",
}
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

        self._switch = Adw.SwitchRow(title="Run Server")
        self._switch_handler = self._switch.connect("notify::active", self._on_switch)
        self._address = Adw.ActionRow(
            title="Address for Other Devices", subtitle_selectable=True, visible=False
        )
        copy = Gtk.Button(
            icon_name="edit-copy-symbolic",
            tooltip_text="Copy Address",
            valign=Gtk.Align.CENTER,
            css_classes=["flat"],
        )
        copy.update_property([Gtk.AccessibleProperty.LABEL], ["Copy Address"])
        copy.connect("clicked", self._on_copy_address)
        self._address.add_suffix(copy)
        self._rooms = Adw.ActionRow(title="Direct Party Rooms", visible=False)
        log_row = Adw.ActionRow(title="Server Log", activatable=True)
        log_row.add_suffix(Gtk.Image(icon_name="go-next-symbolic"))
        log_row.connect("activated", lambda *_: self.show_log())
        server = Adw.PreferencesGroup(
            title="Server",
            description="Games in the browser use the server on this phone for songs and files.",
        )
        for row in (self._switch, self._address, self._rooms, log_row):
            server.add(row)

        # No markup: a folder name may hold "&".
        self._folder = Adw.ActionRow(title="Song Folder", activatable=True, use_markup=False)
        self._folder.add_suffix(Gtk.Image(icon_name="folder-open-symbolic"))
        self._folder.connect("activated", self._on_choose_folder)
        self._downloads = Adw.ActionRow(title="Downloads", activatable=True)
        self._downloads.add_suffix(Gtk.Image(icon_name="go-next-symbolic"))
        self._downloads.connect("activated", self._on_show_downloads)
        songs = Adw.PreferencesGroup(title="Songs")
        for row in (self._folder, self._downloads):
            songs.add(row)

        page = Adw.PreferencesPage()
        page.add(server)
        page.add(songs)

        self._open = Gtk.Button(
            label="Open Game",
            halign=Gtk.Align.CENTER,
            css_classes=["pill", "suggested-action"],
            margin_top=12,
            margin_bottom=12,
        )
        self._open.connect("clicked", self._on_open_game)

        menu = Gio.Menu()
        menu.append("Preferences", "app.preferences")
        menu.append("Report a Problem…", "app.report-problem")
        menu.append("About Party Games", "app.about")
        header = Adw.HeaderBar()
        header.pack_end(
            Gtk.MenuButton(
                icon_name="open-menu-symbolic", menu_model=menu, tooltip_text="Main Menu"
            )
        )
        self._banner = Adw.Banner(button_label="Start Again")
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
        self._switch.set_subtitle(_STATUS[state])
        if not running:
            address = ""
        elif demo.active():
            address = demo.ADDRESS
        else:
            address = links.lan_url(supervisor.launch.port)
        self._address.set_subtitle(address)
        self._address.set_visible(bool(address))
        self._open.set_sensitive(running)
        self._banner.set_title(supervisor.error)
        self._banner.set_revealed(state is State.FAILED)
        self._refresh_songs()
        self._refresh_rooms(running)

    def _refresh_songs(self):
        if demo.active():
            folder, free = demo.SONG_FOLDER, demo.FREE_SPACE
        else:
            folder = library.music_dir()
            free = library.free_space(folder)
        space = "" if free is None else f"\n{GLib.format_size(free)} free"
        self._folder.set_subtitle(f"{folder}{space}")
        available = self._monitor.available
        if not available:
            text = "The server is not running"
        elif self._monitor.jobs is not None:
            text = downloads.summary_text(self._monitor.jobs)
        elif self._monitor.failed:
            text = "Could not read the downloads"
        else:
            text = "Loading…"
        self._downloads.set_subtitle(text)
        self._downloads.set_sensitive(available)

    def _on_show_downloads(self, *_):
        self._navigation.push(DownloadsPage(self._monitor))

    def _refresh_rooms(self, running):
        """Ask the server once per run whether direct party rooms work."""
        if demo.active():  # no server to ask
            self._rooms.set_subtitle(demo.ROOMS)
            self._rooms.set_visible(True)
            return
        launch = self._supervisor.launch if running else None
        if launch is self._rooms_launch:
            return
        self._rooms_launch = launch
        self._rooms.set_visible(launch is not None)
        if launch is not None:
            self._rooms.set_subtitle("Checking…")
            self._ask_rooms(launch, _ROOMS_ATTEMPTS)

    def _ask_rooms(self, launch, attempts_left):
        if launch is not self._rooms_launch:  # stopped or restarted meanwhile
            return GLib.SOURCE_REMOVE
        # Set by command.build when it found the helper.
        installed = "ROOM_LISTENER_BIN" in launch.env

        def answered(rooms, _error):
            if launch is not self._rooms_launch:
                return
            if rooms and rooms["available"]:
                port = rooms["udp_port"]
                self._rooms.set_subtitle(f"On (UDP {port})" if port else "On")
            elif not installed:
                self._rooms.set_subtitle("Off: helper not installed")
            elif attempts_left > 1:
                GLib.timeout_add(_ROOMS_RETRY_MS, self._ask_rooms, launch, attempts_left - 1)
            else:
                self._rooms.set_subtitle("Off: helper not running")

        tasks.run(client.room_listener, answered, launch.port, launch.token)
        return GLib.SOURCE_REMOVE

    def _on_switch(self, row, _pspec):
        if row.get_active():
            self._supervisor.start()
        else:
            self._supervisor.stop()

    def _on_copy_address(self, *_):
        Gdk.Display.get_default().get_clipboard().set(self._address.get_subtitle())
        self.show_toast("Address copied")

    def _on_open_game(self, *_):
        if demo.active():
            self.show_toast("Not available in demo mode")
            return
        game_launcher.open_game(self, self._supervisor.launch, self.show_toast)

    def _on_choose_folder(self, *_):
        if demo.active():
            self.show_toast("Not available in demo mode")
            return
        dialog = Gtk.FileDialog(title="Song Folder", modal=True)
        current = library.music_dir()
        if current.is_dir():
            dialog.set_initial_folder(Gio.File.new_for_path(str(current)))

        def chosen(dialog, result):
            try:
                folder = dialog.select_folder_finish(result)
            except Exception:  # GLib.Error: dismissed
                return
            path = folder.get_path()
            if not path or path == str(library.music_dir()):
                return
            library.set_music_dir(path)
            self._refresh_songs()
            # The server reads its folders at start.
            if self._supervisor.state in (State.STARTING, State.RUNNING):
                self._supervisor.restart()

        dialog.select_folder(self, None, chosen)
