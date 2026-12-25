"""The downloads page: what the server is downloading. Search and start
stay in the web app."""
from gi.repository import Adw, Gtk, Pango

from ludus import downloads
from ludus.i18n import N_, _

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
    def __init__(self, job):
        super().__init__(activatable=False)
        self.title_label = _label()
        self.status_label = _label(css_classes=["dim-label", "caption"])
        self.progress = Gtk.ProgressBar()
        box = Gtk.Box(
            orientation=Gtk.Orientation.VERTICAL,
            spacing=4,
            margin_top=10,
            margin_bottom=10,
            margin_start=12,
            margin_end=12,
        )
        for child in (self.title_label, self.status_label, self.progress):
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


class DownloadsPage(Adw.NavigationPage):
    def __init__(self, monitor):
        super().__init__(title=_("Downloads"))
        self._monitor = monitor
        self._handler = 0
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
        self._scrolled = Gtk.ScrolledWindow(
            child=Adw.Clamp(child=self._list), hscrollbar_policy=Gtk.PolicyType.NEVER
        )
        self.status = Adw.StatusPage(icon_name="folder-download-symbolic")
        self._stack = Gtk.Stack()
        self._stack.add_child(self.status)
        self._stack.add_child(self._scrolled)
        toolbar = Adw.ToolbarView(content=self._stack)
        toolbar.add_top_bar(Adw.HeaderBar())
        self.set_child(toolbar)
        # Listen only while the page is open.
        self.connect("showing", lambda *_: self._listen())
        self.connect("hidden", lambda *_: self._ignore())
        self._listen()

    def _listen(self):
        if not self._handler:
            self._handler = self._monitor.connect("changed", lambda *_: self._refresh())
        self._refresh()

    def _ignore(self):
        if self._handler:
            self._monitor.disconnect(self._handler)
            self._handler = 0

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
        jobs = sorted(jobs, key=lambda job: _ORDER.get(job.status, len(_ORDER)))
        # Rows are kept while the order is the same, so scrolling stays put.
        if [job.job_id for job in jobs] == list(self.rows):
            for job in jobs:
                self.rows[job.job_id].update(job)
        else:
            self._list.remove_all()
            self.rows = {job.job_id: JobRow(job) for job in jobs}
            for row in self.rows.values():
                self._list.append(row)
        self._stack.set_visible_child(self._scrolled)
