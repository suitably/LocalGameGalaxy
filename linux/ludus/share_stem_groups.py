"""The section "Separated Versions of Songs You Have" of the "Get Songs"
page: one row per song with its action, one button for all with the same
recording. Another recording is listed apart and taken after a question."""
from gi.repository import Adw, GLib, Gtk

from ludus import share, share_note, share_stems
from ludus.i18n import _, ngettext
from ludus.share_frame import TOUCH

# Rows built at once in each of the two lists.
PAGE = 50


class OfferList(Adw.PreferencesGroup):
    """`picked(offer)` is called for a tap on a row's button."""

    def __init__(self, title, description, action, picked):
        super().__init__(title=title, description=description, visible=False)
        self._action = action
        self._picked = picked
        self._limit = PAGE
        self._shown = []
        self._last = None
        self.rows = []
        self.buttons = []
        self.more = Gtk.Button(
            label=_("Show More"), halign=Gtk.Align.CENTER, height_request=TOUCH, margin_top=12
        )
        self.more.connect("clicked", lambda *_: self._show_more())
        self.add(self.more)

    def show_offers(self, offers, jobs, sensitive):
        self._last = (offers, jobs, sensitive)
        shown = offers[: self._limit]
        # Rows are kept while the songs are the same, so scrolling stays put.
        if shown != self._shown:
            self._shown = shown
            self.remove(self.more)
            for row in self.rows:
                self.remove(row)
            self.rows, self.buttons = [], []
            for offer in shown:
                self._add_row(offer)
            self.add(self.more)
        for offer, row, button in zip(self._shown, self.rows, self.buttons):
            row.set_subtitle(_details(offer, jobs.get(offer.key)))
            button.set_sensitive(sensitive)
        self.more.set_visible(len(offers) > len(shown))
        self.set_visible(bool(offers))

    def _add_row(self, offer):
        row = Adw.ActionRow(use_markup=False, title=offer.name, title_lines=0, subtitle_lines=0)
        button = Gtk.Button(label=self._action, valign=Gtk.Align.CENTER, css_classes=["flat"])
        button.connect("clicked", lambda *_: self._picked(offer))
        row.add_suffix(button)
        self.add(row)
        self.rows.append(row)
        self.buttons.append(button)

    def _show_more(self):
        self._limit += PAGE
        self.show_offers(*self._last)


def _details(offer, job):
    parts = [GLib.format_size(offer.size)]
    if job:
        parts.append(share.status_label(job.status))
    text = " · ".join(parts)
    return text + "\n" + job.error if job and job.error else text


class StemGroups(Gtk.Box):
    """`fetch(ids, choice)` is called once the user asked for it; `choice` is
    "add" or "replace"."""

    def __init__(self, fetch):
        super().__init__(orientation=Gtk.Orientation.VERTICAL, spacing=12, visible=False)
        self._fetch = fetch
        self._same_ids = []
        self.heading = Gtk.Label(wrap=True, xalign=0, css_classes=["title-4"])
        self.note = Gtk.Label(wrap=True, xalign=0, css_classes=["dim-label"])
        self.same = OfferList(
            "",
            _("Made from your recording. Only the separated vocals and instrumental are added"),
            _("Add"),
            lambda offer: self._ask_note([offer.song_id], "add"),
        )
        self.all_button = Gtk.Button(
            halign=Gtk.Align.CENTER, height_request=TOUCH, css_classes=["pill"]
        )
        self.all_button.connect("clicked", lambda *_: self._ask_note(self._same_ids, "add"))
        self.different = OfferList(
            _("Different Recording"),
            _(
                "The other device has another recording of these songs. "
                "You can take their version instead of yours"
            ),
            _("Take Theirs"),
            self._ask_take,
        )
        for child in (self.heading, self.note, self.same, self.all_button, self.different):
            self.append(child)

    def show_offers(self, state, jobs, sensitive):
        """`state` is a StemOffers or None; `jobs` maps keys to CopyItem."""
        found = state.offers if state else ()
        checking = bool(state and state.checking)
        failed = state.failed if state else 0
        self.set_visible(bool(found or checking or failed))
        if not self.get_visible():
            return
        self.heading.set_label(
            _("Separated Versions of Songs You Have ({count})").format(count=len(found))
        )
        notes = []
        if checking:
            notes.append(
                _("Comparing your songs: {checked} of {total}…").format(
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
        self.note.set_label("\n".join(notes))
        self.note.set_visible(bool(notes))
        same, different = share_stems.split(found)
        self._same_ids = [offer.song_id for offer in same]
        self.same.show_offers(same, jobs, sensitive)
        self.different.show_offers(different, jobs, sensitive)
        self.all_button.set_visible(bool(same))
        self.all_button.set_sensitive(sensitive)
        self.all_button.set_label(
            ngettext(
                "Add to {count} Song ({size})", "Add to All {count} Songs ({size})", len(same)
            ).format(count=len(same), size=GLib.format_size(sum(o.size for o in same)))
        )

    def _ask_note(self, ids, choice):
        share_note.guard(self, lambda: self._fetch(ids, choice))

    def _ask_take(self, offer):
        dialog = Adw.AlertDialog(
            heading=_("Take Their Version?"),
            body=_(
                "“{name}”: your recording and its lyrics timing are replaced by theirs, and the "
                "separated tracks are added. Your recording is deleted from this phone. Scores, "
                "favourites and playlists stay"
            ).format(name=offer.name),
        )
        dialog.add_response("cancel", _("Cancel"))
        dialog.add_response("take", _("Take Theirs"))
        dialog.set_response_appearance("take", Adw.ResponseAppearance.DESTRUCTIVE)
        dialog.set_default_response("cancel")
        dialog.set_close_response("cancel")
        dialog.connect(
            "response::take", lambda *_: self._ask_note([offer.song_id], "replace")
        )
        dialog.present(self)
