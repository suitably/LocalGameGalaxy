"""The part of a finished download's row that separates its vocals on
another host: one button per host, or the state of the request."""
from gi.repository import Gtk, Pango

from ludus import separation
from ludus.i18n import _
from ludus.share_frame import TOUCH


def wrapped_button(text, action):
    """A touch-sized button whose text wraps: device names can be long."""
    label = Gtk.Label(label=text, wrap=True, wrap_mode=Pango.WrapMode.WORD_CHAR)
    button = Gtk.Button(child=label, height_request=TOUCH)
    button.connect("clicked", lambda *_: action())
    return button


class SeparationBox(Gtk.Box):
    def __init__(self, watch):
        super().__init__(orientation=Gtk.Orientation.VERTICAL, spacing=4, visible=False)
        self._watch = watch
        self._shown = None
        self.status = Gtk.Label(
            xalign=0,
            wrap=True,
            wrap_mode=Pango.WrapMode.WORD_CHAR,
            css_classes=["caption"],
        )
        self.append(self.status)
        self.buttons = []

    def update(self, job):
        watch = self._watch
        task = watch.requests.get(job.song_id) if job.song_id else None
        running = task is not None and task.open
        hosts = []
        if job.separable and not running:
            hosts = [host for host in watch.hosts or () if host.available]
        self.status.set_label(separation.task_text(task) if task else "")
        self.status.set_visible(task is not None)
        # Buttons are kept while they mean the same, so that a press is not lost.
        cancellable = running and task.state != "cancelling"
        shown = (job.song_id, cancellable, tuple((h.host_id, h.name) for h in hosts))
        if shown != self._shown:
            self._shown = shown
            for button in self.buttons:
                self.remove(button)
            self.buttons = [self._separate_button(job.song_id, host) for host in hosts]
            if cancellable:
                self.buttons.append(
                    wrapped_button(_("Cancel Separation"), lambda: watch.cancel(job.song_id))
                )
            for button in self.buttons:
                self.append(button)
        self.set_visible(task is not None or bool(self.buttons))

    def _separate_button(self, song_id, host):
        text = _("Separate Vocals on {name}").format(name=host.name)
        return wrapped_button(text, lambda: self._watch.separate(song_id, host.host_id))
