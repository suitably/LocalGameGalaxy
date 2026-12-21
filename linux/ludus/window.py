"""The main window: server state, songs and the Open Game button."""
from gi.repository import Adw, Gdk, Gio, GLib, Gtk

from ludus import NAME, downloads, game_launcher, library
from ludus.downloads_monitor import DownloadsMonitor
from ludus.downloads_page import DownloadsPage
from ludus.log_page import LogPage
from ludus.server import links
from ludus.server.supervisor import State

_STATUS = {
    State.STOPPED: "Stopped",
    State.STARTING: "Starting…",
    State.RUNNING: "Running",
    State.FAILED: "Stopped after an error",
}


class Window(Adw.ApplicationWindow):
    def __init__(self, app, supervisor):
        super().__init__(application=app, title=NAME)
        self.set_default_size(360, 720)
        self.set_size_request(360, 294)
        self._supervisor = supervisor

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
        log_row = Adw.ActionRow(title="Server Log", activatable=True)
        log_row.add_suffix(Gtk.Image(icon_name="go-next-symbolic"))
        log_row.connect("activated", lambda *_: self._navigation.push(LogPage(supervisor)))
        server = Adw.PreferencesGroup(
            title="Server",
            description="Games in the browser use the server on this phone for songs and files.",
        )
        for row in (self._switch, self._address, log_row):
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

    def _refresh(self):
        supervisor = self._supervisor
        state = supervisor.state
        running = state is State.RUNNING
        self._switch.handler_block(self._switch_handler)
        self._switch.set_active(state in (State.STARTING, State.RUNNING))
        self._switch.handler_unblock(self._switch_handler)
        self._switch.set_subtitle(_STATUS[state])
        address = links.lan_url(supervisor.launch.port) if running else ""
        self._address.set_subtitle(address)
        self._address.set_visible(bool(address))
        self._open.set_sensitive(running)
        self._banner.set_title(supervisor.error)
        self._banner.set_revealed(state is State.FAILED)
        self._refresh_songs()

    def _refresh_songs(self):
        folder = library.music_dir()
        free = library.free_space(folder)
        space = "" if free is None else f"\n{GLib.format_size(free)} free"
        self._folder.set_subtitle(f"{folder}{space}")
        running = self._supervisor.state is State.RUNNING
        if not running:
            text = "The server is not running"
        elif self._monitor.jobs is not None:
            text = downloads.summary_text(self._monitor.jobs)
        elif self._monitor.failed:
            text = "Could not read the downloads"
        else:
            text = "Loading…"
        self._downloads.set_subtitle(text)
        self._downloads.set_sensitive(running)

    def _on_show_downloads(self, *_):
        self._navigation.push(DownloadsPage(self._monitor))

    def _on_switch(self, row, _pspec):
        if row.get_active():
            self._supervisor.start()
        else:
            self._supervisor.stop()

    def _on_copy_address(self, *_):
        Gdk.Display.get_default().get_clipboard().set(self._address.get_subtitle())
        self.show_toast("Address copied")

    def _on_open_game(self, *_):
        game_launcher.open_game(self, self._supervisor.launch, self.show_toast)

    def _on_choose_folder(self, *_):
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
