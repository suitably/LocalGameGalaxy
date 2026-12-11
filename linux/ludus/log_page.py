"""The server log page: what the server printed, newest at the bottom."""
from gi.repository import Adw, Gtk


class LogPage(Adw.NavigationPage):
    def __init__(self, supervisor):
        super().__init__(title="Server Log")
        self._buffer = Gtk.TextBuffer()
        self._buffer.set_text("\n".join(supervisor.log))
        view = Gtk.TextView(
            buffer=self._buffer,
            editable=False,
            cursor_visible=False,
            monospace=True,
            wrap_mode=Gtk.WrapMode.WORD_CHAR,
            top_margin=12,
            bottom_margin=12,
            left_margin=12,
            right_margin=12,
        )
        self._scrolled = Gtk.ScrolledWindow(child=view, hscrollbar_policy=Gtk.PolicyType.NEVER)
        toolbar = Adw.ToolbarView(content=self._scrolled)
        toolbar.add_top_bar(Adw.HeaderBar())
        self.set_child(toolbar)
        handler = supervisor.connect("line", self._on_line)
        self.connect("hidden", lambda *_: supervisor.disconnect(handler))

    def _on_line(self, _supervisor, text):
        end = self._buffer.get_end_iter()
        self._buffer.insert(end, ("\n" if self._buffer.get_char_count() else "") + text)
        adjustment = self._scrolled.get_vadjustment()
        adjustment.set_value(adjustment.get_upper())
