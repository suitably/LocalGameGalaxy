"""The list of what the other host shares: a check box per item, its size
and, during a copy, its state."""
from gi.repository import Adw, GLib, Gtk

from ludus import share, share_lyrics, share_note
from ludus.i18n import _
from ludus.share_frame import TOUCH

# Rows built at once; a large library has thousands of songs.
PAGE = 100


class ItemRow(Adw.ActionRow):
    def __init__(self, item, toggled, take=None):
        super().__init__(use_markup=False, title_lines=2, subtitle_lines=0)
        self.item = item
        self.check = Gtk.CheckButton(valign=Gtk.Align.CENTER)
        self._handler = self.check.connect(
            "toggled", lambda button: toggled(item.key, button.get_active())
        )
        self.add_prefix(self.check)
        self.set_activatable_widget(self.check)
        self.set_title(share.item_name(item))
        self.take_button = Gtk.Button(
            label=_("Take Lyrics"), valign=Gtk.Align.CENTER, visible=False, css_classes=["flat"]
        )
        self.take_button.update_property(
            [Gtk.AccessibleProperty.LABEL],
            [_("Take their lyrics for {name}").format(name=share.item_name(item))],
        )
        self.take_button.connect(
            "clicked",
            lambda button: share_note.guard(button.get_root(), lambda: take([item.item_id])),
        )
        self.add_suffix(self.take_button)

    def update(self, chosen, job, running, offer=None, sensitive=True):
        """`offer` is a LyricsOffer when the other host's lyrics differ."""
        self.take_button.set_visible(offer is not None)
        self.take_button.set_sensitive(sensitive)
        self.check.handler_block(self._handler)
        self.check.set_active(chosen)
        self.check.handler_unblock(self._handler)
        self.set_sensitive(not running)
        parts = [share.kind_label(self.item.kind), GLib.format_size(self.item.size)]
        if job:
            parts.append(share.status_label(job.status))
        elif self.item.folder_exists:
            parts.append(_("Folder exists"))
        text = " · ".join(parts)
        if job and job.error:
            text += "\n" + job.error
        elif job and job.differs:
            names = ", ".join(job.differs)
            text += "\n" + _("Kept yours, they differ: {files}").format(files=names)
        if offer:
            text += "\n" + share_lyrics.details(offer)
        self.set_subtitle(text)


class ItemList(Gtk.Box):
    """`toggled(key, chosen)` is called for the user's own clicks only,
    `take(ids)` once the user asked for the other host's lyrics."""

    def __init__(self, toggled, take):
        super().__init__(orientation=Gtk.Orientation.VERTICAL, spacing=12)
        self._toggled = toggled
        self._take = take
        self._limit = PAGE
        self._shown = []
        self.rows = []
        self._list = Gtk.ListBox(
            selection_mode=Gtk.SelectionMode.NONE, css_classes=["boxed-list"]
        )
        self.empty = Gtk.Label(wrap=True, css_classes=["dim-label"])
        self.more = Gtk.Button(
            label=_("Show More"), halign=Gtk.Align.CENTER, height_request=TOUCH
        )
        self.more.connect("clicked", lambda *_: self._show_more())
        for child in (self._list, self.empty, self.more):
            self.append(child)
        self._last = None

    def show_items(self, listed, selected, jobs, running, offers, sensitive):
        """`listed` after the search; `jobs` maps keys to CopyItem, `offers`
        to LyricsOffer."""
        self._last = (listed, selected, jobs, running, offers, sensitive)
        shown = listed[: self._limit]
        # Rows are kept while the items are the same, so scrolling stays put.
        if shown != self._shown:
            self._shown = shown
            self._list.remove_all()
            self.rows = [ItemRow(item, self._toggled, self._take) for item in shown]
            for row in self.rows:
                self._list.append(row)
        for row in self.rows:
            key = row.item.key
            row.update(key in selected, jobs.get(key), running, offers.get(key), sensitive)
        self._list.set_visible(bool(shown))
        self.more.set_visible(len(listed) > len(shown))

    def reset_limit(self):
        self._limit = PAGE

    def _show_more(self):
        self._limit += PAGE
        self.show_items(*self._last)
