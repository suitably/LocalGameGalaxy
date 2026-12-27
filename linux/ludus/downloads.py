"""What the server's downloads amount to, for the window. No GTK here."""
from dataclasses import dataclass

from ludus.i18n import _, ngettext


@dataclass(frozen=True)
class Summary:
    """Downloads per status; `title` and `progress` are those of the first
    running one ("" and 0 without one)."""

    pending: int = 0
    running: int = 0
    done: int = 0
    error: int = 0
    title: str = ""
    progress: float = 0


def job_title(job):
    """"Artist – Title", or whichever of the two the job has."""
    return " – ".join(part for part in (job.artist, job.title) if part) or _("Unknown Song")


def summary(jobs):
    counts = {"pending": 0, "running": 0, "done": 0, "error": 0}
    for job in jobs:
        if job.status in counts:
            counts[job.status] += 1
    active = next((job for job in jobs if job.status == "running"), None)
    if active is None:
        return Summary(**counts)
    return Summary(**counts, title=job_title(active), progress=active.progress)


def summary_text(jobs):
    """One row subtitle, e.g. "1 running, 2 waiting"."""
    counts = summary(jobs)
    parts = [
        text.format(count=number)
        for number, text in (
            (counts.running, ngettext("{count} running", "{count} running", counts.running)),
            (counts.pending, ngettext("{count} waiting", "{count} waiting", counts.pending)),
            (counts.error, ngettext("{count} failed", "{count} failed", counts.error)),
            (counts.done, ngettext("{count} done", "{count} done", counts.done)),
        )
        if number
    ]
    return ", ".join(parts) or _("No downloads")
