"""The headline of the main page: whether friends can play now, as an
icon, a `title-1` heading and one dimmed line (phosh-toolkit
docs/design.md, P1)."""
from gi.repository import Gtk

from ludus.i18n import N_, _
from ludus.server.supervisor import State

# State -> icon, its style class, heading, line.
_LOOKS = {
    State.RUNNING: (
        "object-select-symbolic",
        "success",
        N_("Ready to Play"),
        N_("Open the game and invite your friends"),
    ),
    State.STARTING: (
        "media-playback-start-symbolic",
        "dim-label",
        N_("Starting…"),
        N_("This can take a moment"),
    ),
    State.STOPPED: (
        "media-playback-stop-symbolic",
        "dim-label",
        N_("Stopped"),
        N_("Run the server to play"),
    ),
    State.FAILED: (
        "dialog-warning-symbolic",
        "warning",
        N_("Stopped"),
        N_("The server log says why"),
    ),
}


class Headline(Gtk.Box):
    def __init__(self):
        super().__init__(orientation=Gtk.Orientation.VERTICAL, spacing=6)
        self._icon = Gtk.Image(
            pixel_size=48, accessible_role=Gtk.AccessibleRole.PRESENTATION
        )
        self.title = Gtk.Label(
            wrap=True,
            justify=Gtk.Justification.CENTER,
            accessible_role=Gtk.AccessibleRole.HEADING,
            css_classes=["title-1"],
        )
        self.line = Gtk.Label(
            wrap=True, justify=Gtk.Justification.CENTER, css_classes=["dim-label"]
        )
        for widget in (self._icon, self.title, self.line):
            self.append(widget)

    def show_state(self, state):
        icon, css_class, title, line = _LOOKS[state]
        self._icon.set_from_icon_name(icon)
        self._icon.set_css_classes([css_class])
        self.title.set_label(_(title))
        self.line.set_label(_(line))
