"""One song of the library: title, artist, state and its actions."""
from gi.repository import Adw, Gtk, Pango

from ludus.separation_box import wrapped_button


def _label(**properties):
    return Gtk.Label(
        xalign=0, wrap=True, wrap_mode=Pango.WrapMode.WORD_CHAR, **properties
    )


class SongRow(Adw.PreferencesRow):
    """`act(song, action)` is called for a pressed button."""

    def __init__(self, song, act):
        super().__init__(activatable=False)
        self.song = song
        self._act = act
        self._shown = None
        self.title_label = _label()
        self.artist_label = _label(css_classes=["dim-label", "caption"])
        self.state_label = _label(css_classes=["caption"])
        self.buttons = []
        self._box = Gtk.Box(
            orientation=Gtk.Orientation.VERTICAL,
            spacing=4,
            margin_top=10,
            margin_bottom=10,
            margin_start=12,
            margin_end=12,
        )
        for child in (self.title_label, self.artist_label, self.state_label):
            self._box.append(child)
        self.set_child(self._box)

    def update(self, song, text, actions):
        self.song = song
        self.set_title(song.title)  # for screen readers and search
        self.title_label.set_label(song.title)
        self.artist_label.set_label(song.artist)
        self.state_label.set_label(text)
        # Buttons are kept while they mean the same, so that a press is not lost.
        if actions == self._shown:
            return
        self._shown = actions
        for button in self.buttons:
            self._box.remove(button)
        self.buttons = [self._button(action) for action in actions]
        for button in self.buttons:
            self._box.append(button)

    def _button(self, action):
        button = wrapped_button(action.label, lambda: self._act(self.song, action))
        button.set_sensitive(action.enabled)
        return button
