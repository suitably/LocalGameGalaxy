"""The list of the library: each song's separation state and what can be
done about it. Nothing is edited, deleted or played here."""
from gi.repository import Adw, GLib, Gtk, Pango

from ludus import songs
from ludus.i18n import _
from ludus.share_errors import plain
from ludus.share_frame import TOUCH
from ludus.song_row import SongRow

# Rows built at once; a library can hold thousands of songs.
PAGE = 100


class SongsPage(Adw.NavigationPage):
    """`library` is a LibraryWatch, `separation` a SeparationWatch and
    `auto` the window's AutoSession."""

    def __init__(self, library, separation, auto):
        super().__init__(title=_("Songs"))
        self.library = library
        self.separation = separation
        self.auto = auto
        self.rows = []
        self._limit = PAGE
        self._listed = []
        self._filtered_for = None
        self._finished = None
        self._handlers = []
        self._build()
        # Listen only while the page is open.
        self.connect("showing", lambda *_: self._listen())
        self.connect("shown", lambda *_: GLib.idle_add(self._leave_search))
        self.connect("hidden", lambda *_: self._ignore())
        self._listen()

    def _build(self):
        self.search = Gtk.SearchEntry(placeholder_text=_("Search Title or Artist"))
        self.search.connect("search-changed", lambda *_: self._on_search())
        # One line for all songs: what is missing to separate their vocals.
        self.missing = Gtk.Label(
            xalign=0,
            wrap=True,
            wrap_mode=Pango.WrapMode.WORD_CHAR,
            css_classes=["dim-label", "caption"],
        )
        self._list = Gtk.ListBox(
            selection_mode=Gtk.SelectionMode.NONE, css_classes=["boxed-list"]
        )
        self.empty = Gtk.Label(label=_("No song matches"), wrap=True, css_classes=["dim-label"])
        self.more = Gtk.Button(
            label=_("Show More"), halign=Gtk.Align.CENTER, height_request=TOUCH
        )
        self.more.connect("clicked", lambda *_: self._show_more())
        content = Gtk.Box(
            orientation=Gtk.Orientation.VERTICAL,
            spacing=12,
            valign=Gtk.Align.START,
            margin_top=12,
            margin_bottom=12,
            margin_start=12,
            margin_end=12,
        )
        for child in (self.missing, self._list, self.empty, self.more):
            content.append(child)
        self._scrolled = Gtk.ScrolledWindow(
            child=Adw.Clamp(child=content), hscrollbar_policy=Gtk.PolicyType.NEVER
        )
        self.status = Adw.StatusPage(icon_name="audio-x-generic-symbolic")
        self.stack = Gtk.Stack()
        self.stack.add_child(self.status)
        self.stack.add_child(self._scrolled)
        self._toasts = Adw.ToastOverlay(child=self.stack)
        toolbar = Adw.ToolbarView(content=self._toasts)
        toolbar.add_top_bar(Adw.HeaderBar())
        self._search_bar = Adw.Clamp(
            child=self.search, margin_start=12, margin_end=12, margin_bottom=6
        )
        toolbar.add_top_bar(self._search_bar)
        self.set_child(toolbar)

    def _listen(self):
        if not self._handlers:
            self._handlers = [
                (source, source.connect(signal, handler))
                for source, signal, handler in (
                    (self.library, "changed", lambda *_: self.refresh()),
                    (self.library, "failed-action", self._on_failed),
                    (self.separation, "changed", lambda *_: self.refresh()),
                    (self.separation, "failed", self._on_failed),
                    (self.auto, "changed", lambda *_: self.refresh()),
                )
            ]
            self.library.start()
            self.separation.start()
        self.refresh()

    def _ignore(self):
        for source, handler in self._handlers:
            source.disconnect(handler)
        if self._handlers:
            self._handlers = []
            self.library.stop()
            self.separation.stop()

    def _leave_search(self):
        """The search has no focus when the page opens: it would raise the
        phone's keyboard."""
        root = self.get_root()
        if root and isinstance(root.get_focus(), Gtk.Text):
            root.set_focus(None)
        return GLib.SOURCE_REMOVE

    def _on_failed(self, _source, message):
        self._toasts.add_toast(Adw.Toast(title=plain(message), use_markup=False))

    def _on_search(self):
        self._limit = PAGE
        self.refresh()
        self._scrolled.get_vadjustment().set_value(0)

    def _show_more(self):
        self._limit += PAGE
        self.refresh()

    def _context(self):
        status = self.auto.status
        return songs.Context(
            hosts=self.separation.hosts,
            separable=self.library.separable,
            tasks=self.separation.requests,
            queue={item.song_id: item for item in status.items} if status else {},
            running_on=status.running_on if status else "",
            automatic=bool(status and status.enabled),
            download=self.library.download_state,
        )

    def _reload_when_finished(self, context):
        """A song that got its stems or left the queue changed the library."""
        done = {task.song_id for task in context.tasks.values() if task.state == "done"}
        finished = (done, set(context.queue))
        if self._finished is not None and finished != self._finished:
            self.library.reload()
        self._finished = finished

    def refresh(self):
        listed = self.library.songs
        self._search_bar.set_visible(bool(listed))
        if not listed:
            self._show_status(listed)
            return
        context = self._context()
        self._reload_when_finished(context)
        wanted = (listed, self.search.get_text())
        if self._filtered_for is None or (
            self._filtered_for[0] is not wanted[0] or self._filtered_for[1] != wanted[1]
        ):
            self._filtered_for = wanted
            self._listed = songs.search(*wanted)
        self._show_rows(self._listed[: self._limit], context)
        missing = songs.missing_text(listed, context.hosts)
        self.missing.set_label(missing)
        self.missing.set_visible(bool(missing))
        self.empty.set_visible(not self._listed)
        self._list.set_visible(bool(self._listed))
        self.more.set_visible(len(self._listed) > len(self.rows))
        self.stack.set_visible_child(self._scrolled)

    def _show_rows(self, shown, context):
        # Rows are kept while the songs are the same, so scrolling stays put.
        ids = [song.song_id for song in shown]
        if ids != [row.song.song_id for row in self.rows]:
            kept = {row.song.song_id: row for row in self.rows}
            # Appending only keeps the scroll position on "Show More".
            if ids[: len(self.rows)] != list(kept):
                self._list.remove_all()
                self.rows = []
            for song in shown[len(self.rows) :]:
                row = SongRow(song, self._act)
                self.rows.append(row)
                self._list.append(row)
        for row, song in zip(self.rows, shown):
            row.update(song, *songs.describe(song, context))

    def _show_status(self, listed):
        description = ""
        if not self.library.available:
            title = _("Server Not Running")
        elif listed is not None:
            title = _("No Songs")
            description = _("Search and download them in the game.")
        elif self.library.failed:
            title = _("Could Not Read the Songs")
        else:
            title = _("Loading…")
        self.status.set_title(title)
        self.status.set_description(description)
        self.stack.set_visible_child(self.status)

    def _act(self, song, action):
        if action.kind == "separate":
            self.separation.separate(song.song_id, action.host_id)
        elif action.kind == "cancel":
            self.separation.cancel(song.song_id)
        elif action.kind == "retry":
            self.auto.retry(song.song_id)
        elif action.kind == "remove":
            self.auto.remove(song.song_id)
        else:
            self.library.download(song.song_id)
