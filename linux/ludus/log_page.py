"""The server log page: what the server printed, newest at the bottom.

It opens at the newest line and follows new ones while the end is on
screen; whoever scrolled up to read stays where they are. It keeps as
many lines as the supervisor's log."""
from gi.repository import Adw, GLib, Gtk

from ludus.i18n import _
from ludus.server.supervisor import LOG_LINES

_MARGIN = 12


class LogPage(Adw.NavigationPage):
    def __init__(self, supervisor):
        super().__init__(title=_("Server Log"))
        self._buffer = Gtk.TextBuffer()
        self._buffer.set_text("\n".join(supervisor.log))
        self.view = Gtk.TextView(
            buffer=self._buffer,
            editable=False,
            cursor_visible=False,
            monospace=True,
            wrap_mode=Gtk.WrapMode.WORD_CHAR,
            bottom_margin=_MARGIN,
            left_margin=_MARGIN,
            right_margin=_MARGIN,
        )
        scrolled = Gtk.ScrolledWindow(
            child=self.view, hscrollbar_policy=Gtk.PolicyType.NEVER, margin_top=_MARGIN
        )
        # The space above the text is outside the text view: with a top_margin,
        # GTK moves the text by that much too far for every line dropped above.
        toolbar = Adw.ToolbarView(content=Adw.Bin(child=scrolled, css_classes=["view"]))
        toolbar.add_top_bar(Adw.HeaderBar())
        self.set_child(toolbar)
        self._following = True
        self._scroll_pending = False
        self._adjustment = scrolled.get_vadjustment()
        self._adjustment.connect("changed", self._on_resized)
        self._adjustment.connect("value-changed", self._on_scrolled)
        handler = supervisor.connect("line", self._on_line)
        self.connect("hidden", lambda *_: supervisor.disconnect(handler))

    def _on_line(self, _supervisor, text):
        end = self._buffer.get_end_iter()
        self._buffer.insert(end, ("\n" if self._buffer.get_char_count() else "") + text)
        surplus = self._buffer.get_line_count() - LOG_LINES
        if surplus > 0:
            _found, first_kept = self._buffer.get_iter_at_line(surplus)
            self._buffer.delete(self._buffer.get_start_iter(), first_kept)

    def _on_resized(self, _adjustment):
        # GTK lays out long text in steps and puts its own position back after
        # each, so scroll when it is done; scroll_to_mark() stops too early.
        if self._following and not self._scroll_pending:
            self._scroll_pending = True
            GLib.idle_add(self._scroll_to_end)

    def _scroll_to_end(self):
        self._scroll_pending = False
        self._adjustment.set_value(self._end())
        return GLib.SOURCE_REMOVE

    def _on_scrolled(self, adjustment):
        # Until the pending scroll ran it is the layout that moves the page.
        if not self._scroll_pending:
            self._following = adjustment.get_value() >= self._end() - _MARGIN

    def _end(self):
        return self._adjustment.get_upper() - self._adjustment.get_page_size()
