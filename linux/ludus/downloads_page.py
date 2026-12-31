"""The downloads page: what the server is downloading. Search and start
stay in the web app."""
from gi.repository import Adw, Gtk, Pango

from ludus import downloads, separation
from ludus.i18n import N_, _
from ludus.separation_box import SeparationBox
from ludus.share_errors import plain

_ORDER = {"running": 0, "pending": 1, "error": 2, "done": 3}
_STATUS = {
    "running": N_("Downloading"),
    "pending": N_("Waiting"),
    "error": N_("Failed"),
    "done": N_("Done"),
}


def _label(**properties):
    return Gtk.Label(
        xalign=0, wrap=True, wrap_mode=Pango.WrapMode.WORD_CHAR, **properties
    )


class JobRow(Adw.PreferencesRow):
    def __init__(self, job, watch):
        super().__init__(activatable=False)
        self.title_label = _label()
        self.status_label = _label(css_classes=["dim-label", "caption"])
        self.progress = Gtk.ProgressBar()
        self.separation = SeparationBox(watch)
        box = Gtk.Box(
            orientation=Gtk.Orientation.VERTICAL,
            spacing=4,
            margin_top=10,
            margin_bottom=10,
            margin_start=12,
            margin_end=12,
        )
        for child in (self.title_label, self.status_label, self.progress, self.separation):
            box.append(child)
        self.set_child(box)
        self.update(job)

    def update(self, job):
        title = downloads.job_title(job)
        status = _(_STATUS.get(job.status, job.status))
        running = job.status == "running"
        if running:
            status = _("{status} – {percent} %").format(
                status=status, percent=f"{job.progress:.0f}"
            )
        elif job.status == "error" and job.error:
            status = _("{status}: {error}").format(status=status, error=job.error)
        self.set_title(title)  # for screen readers and search
        self.title_label.set_label(title)
        self.status_label.set_label(status)
        self.progress.set_fraction(job.progress / 100)
        self.progress.set_visible(running)
        self.separation.update(job)


class DownloadsPage(Adw.NavigationPage):
    def __init__(self, monitor, watch):
        super().__init__(title=_("Downloads"))
        self._monitor = monitor
        self.watch = watch
        self._handler = 0
        self._watch_handlers = ()
        self.rows = {}
        self._list = Gtk.ListBox(
            selection_mode=Gtk.SelectionMode.NONE,
            css_classes=["boxed-list"],
            margin_top=12,
            margin_bottom=12,
            margin_start=12,
            margin_end=12,
            valign=Gtk.Align.START,
        )
        # One line for all songs: what is missing to separate their vocals.
        self.missing = _label(
            css_classes=["dim-label", "caption"],
            margin_top=12,
            margin_start=12,
            margin_end=12,
            visible=False,
        )
        content = Gtk.Box(orientation=Gtk.Orientation.VERTICAL, valign=Gtk.Align.START)
        content.append(self.missing)
        content.append(self._list)
        self._scrolled = Gtk.ScrolledWindow(
            child=Adw.Clamp(child=content), hscrollbar_policy=Gtk.PolicyType.NEVER
        )
        self.status = Adw.StatusPage(icon_name="folder-download-symbolic")
        self._stack = Gtk.Stack()
        self._stack.add_child(self.status)
        self._stack.add_child(self._scrolled)
        self._toasts = Adw.ToastOverlay(child=self._stack)
        toolbar = Adw.ToolbarView(content=self._toasts)
        toolbar.add_top_bar(Adw.HeaderBar())
        self.set_child(toolbar)
        # Listen only while the page is open.
        self.connect("showing", lambda *_: self._listen())
        self.connect("hidden", lambda *_: self._ignore())
        self._listen()

    def _listen(self):
        if not self._handler:
            self._handler = self._monitor.connect("changed", lambda *_: self._refresh())
            self._watch_handlers = (
                self.watch.connect("changed", lambda *_: self._refresh()),
                self.watch.connect("failed", self._on_failed),
            )
            self.watch.start()
        self._refresh()

    def _ignore(self):
        if self._handler:
            self._monitor.disconnect(self._handler)
            self._handler = 0
            for handler in self._watch_handlers:
                self.watch.disconnect(handler)
            self.watch.stop()

    def _on_failed(self, _watch, message):
        self._toasts.add_toast(Adw.Toast(title=plain(message), use_markup=False))

    def _refresh(self):
        jobs = self._monitor.jobs
        if not jobs:
            description = ""
            if not self._monitor.available:
                title = _("Server Not Running")
            elif jobs is not None:
                title = _("No Downloads")
                description = _("Search and start them in the game.")
            elif self._monitor.failed:
                title = _("Could Not Read the Downloads")
            else:
                title = _("Loading…")
            self.status.set_title(title)
            self.status.set_description(description)
            self._stack.set_visible_child(self.status)
            return
        hosts = self.watch.hosts
        wanted = hosts is not None and any(job.separable for job in jobs)
        missing = separation.missing_text(hosts) if wanted else ""
        self.missing.set_label(missing)
        self.missing.set_visible(bool(missing))
        jobs = sorted(jobs, key=lambda job: _ORDER.get(job.status, len(_ORDER)))
        # Rows are kept while the order is the same, so scrolling stays put.
        if [job.job_id for job in jobs] == list(self.rows):
            for job in jobs:
                self.rows[job.job_id].update(job)
        else:
            self._list.remove_all()
            self.rows = {job.job_id: JobRow(job, self.watch) for job in jobs}
            for row in self.rows.values():
                self._list.append(row)
        self._stack.set_visible_child(self._scrolled)
