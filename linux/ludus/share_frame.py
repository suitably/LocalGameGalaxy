"""The frame of both sharing pages: header, a banner for failures, the
content and the buttons within thumb reach at the bottom. The session is
watched only while the page is shown."""
from gi.repository import Adw, GLib, Gtk

from ludus.i18n import _


# Lowest touch target (phosh-toolkit docs/adaptive-libadwaita.md, rule 11).
TOUCH = 44


def pill(label, clicked, style="suggested-action"):
    button = Gtk.Button(label=label, halign=Gtk.Align.CENTER, css_classes=["pill"])
    if style:
        button.add_css_class(style)
    button.connect("clicked", lambda *_: clicked())
    return button


def flat(label, clicked):
    button = Gtk.Button(label=label, css_classes=["flat"], height_request=TOUCH)
    button.connect("clicked", lambda *_: clicked())
    return button


class SessionPage(Adw.NavigationPage):
    """Subclasses add their views to `stack`, their buttons to `buttons`
    and give `_refresh()`."""

    def __init__(self, title, session):
        super().__init__(title=title)
        self.session = session
        self._handler = 0
        self.banner = Adw.Banner()
        if self.banner.find_property("use-markup"):
            self.banner.set_use_markup(False)  # file names may hold "&"
        self.stack = Gtk.Stack(vhomogeneous=False)
        self.status = Adw.StatusPage(icon_name="network-workgroup-symbolic")
        self.stack.add_child(self.status)
        self.buttons = Gtk.Box(
            orientation=Gtk.Orientation.VERTICAL,
            spacing=6,
            margin_top=12,
            margin_bottom=12,
            margin_start=12,
            margin_end=12,
        )
        toolbar = Adw.ToolbarView(content=self.stack)
        toolbar.add_top_bar(Adw.HeaderBar())
        toolbar.add_top_bar(self.banner)
        toolbar.add_bottom_bar(self.buttons)
        self.set_child(toolbar)
        # Listen only while the page is open.
        self.connect("showing", lambda *_: self._listen())
        self.connect("shown", lambda *_: GLib.idle_add(self._leave_entries))
        self.connect("hidden", lambda *_: self._ignore())

    def _listen(self):
        if not self._handler:
            self._handler = self.session.connect("changed", lambda *_: self.update())
            self.session.watch()
        self.update()

    def _ignore(self):
        if self._handler:
            self.session.disconnect(self._handler)
            self._handler = 0
            self.session.unwatch()

    def update(self):
        self.banner.set_title(self.session.message)
        self.banner.set_revealed(bool(self.session.message))
        available = self.session.available
        self.buttons.set_visible(available)
        if not available:
            self.show_status(_("Server Not Running"))
        else:
            self._refresh()

    def show_status(self, title):
        self.status.set_title(title)
        self.stack.set_visible_child(self.status)

    def _leave_entries(self):
        """No text field has the focus when a page opens: it would raise the
        phone's keyboard."""
        root = self.get_root()
        if root and isinstance(root.get_focus(), Gtk.Text):
            root.set_focus(None)
        return GLib.SOURCE_REMOVE
