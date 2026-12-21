"""The main window: server state, song folder and the Open Game button."""
from gi.repository import Adw, Gdk, Gio, Gtk

from ludus import NAME, demo, game_launcher, library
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
        log_row.connect("activated", lambda *_: self.show_log())
        server = Adw.PreferencesGroup(
            title="Server",
            description="Games in the browser use the server on this phone for songs and files.",
        )
        for row in (self._switch, self._address, log_row):
            server.add(row)

        self._folder = Adw.ActionRow(title="Song Folder", activatable=True)
        self._folder.add_suffix(Gtk.Image(icon_name="folder-open-symbolic"))
        self._folder.connect("activated", self._on_choose_folder)
        songs = Adw.PreferencesGroup(title="Songs")
        songs.add(self._folder)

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
        folder = demo.SONG_FOLDER if demo.active() else str(library.music_dir())
        self._folder.set_subtitle(folder)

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
            self._refresh()
            # The server reads its folders at start.
            if self._supervisor.state in (State.STARTING, State.RUNNING):
                self._supervisor.restart()

        dialog.select_folder(self, None, chosen)
