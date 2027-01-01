"""Above the list of the other host's items: how the comparison of lyrics
stands, and one button for all that are AI-synced there."""
from gi.repository import Gtk

from ludus import share_lyrics, share_note
from ludus.i18n import _, ngettext
from ludus.share_frame import TOUCH


class LyricsSummary(Gtk.Box):
    """`take(ids)` is called once the user asked for it."""

    def __init__(self, take):
        super().__init__(orientation=Gtk.Orientation.VERTICAL, spacing=12, visible=False)
        self._take = take
        self._ids = []
        self.note = Gtk.Label(wrap=True, xalign=0, css_classes=["dim-label"])
        self.all_button = Gtk.Button(halign=Gtk.Align.CENTER, css_classes=["pill"])
        self.all_button.set_size_request(-1, TOUCH)
        self.all_button.connect("clicked", lambda *_: self._ask())
        self.append(self.note)
        self.append(self.all_button)

    def show_offers(self, state, sensitive):
        """`state` is a LyricsOffers or None."""
        found = state.offers if state else ()
        checking = bool(state and state.checking)
        failed = state.failed if state else 0
        self.set_visible(bool(found or checking or failed))
        notes = []
        if checking:
            notes.append(
                _("Comparing lyrics: {checked} of {total}…").format(
                    checked=state.checked, total=state.total
                )
            )
        if failed:
            notes.append(
                ngettext(
                    "{count} song could not be compared",
                    "{count} songs could not be compared",
                    failed,
                ).format(count=failed)
            )
        if found:
            notes.append(
                _(
                    "Some songs you have are sung to other lyrics there. Yours stay unless "
                    "you take theirs. Your separated tracks stay, and a copy of each "
                    "replaced file is kept next to it"
                )
            )
        self.note.set_label("\n".join(notes))
        self._ids = [offer.song_id for offer in share_lyrics.ai_synced_only(found)]
        self.all_button.set_visible(bool(self._ids))
        self.all_button.set_sensitive(sensitive)
        # A long label would widen the phone's page.
        label = Gtk.Label(
            wrap=True,
            justify=Gtk.Justification.CENTER,
            label=ngettext(
                "Take AI-Synced Lyrics for {count} Song",
                "Take AI-Synced Lyrics for {count} Songs",
                len(self._ids),
            ).format(count=len(self._ids)),
        )
        self.all_button.set_child(label)

    def _ask(self):
        ids = self._ids
        share_note.guard(self, lambda: self._take(ids))
