"""Vocal separation on another host: the texts, and the buttons of a
finished download against the stand-in server."""
from types import SimpleNamespace

import pytest
from gi.repository import Adw, GLib, GObject

from ludus import separation
from ludus.server.client import Job

HOST = separation.Host("h1", "Desktop", True, "")


def task(state, **values):
    body = {"songId": "s", "hostName": "Desktop", "state": state, **values}
    return separation.parse_task(body)


def test_a_request_is_told_in_one_line():
    sending = task("sending", bytesDone=1, bytesTotal=4)
    assert separation.task_text(sending) == "Sending the song – 25 %"
    assert separation.task_text(task("running", progress=50)) == "Separating vocals – 50 %"
    assert separation.task_text(task("done")) == "Vocals separated"
    lost = task("running", unreachable=True)
    assert lost.open
    assert separation.task_text(lost) == "“Desktop” does not answer. Asking again later"
    failed = task("failed", error="This song already has separated vocals.")
    assert separation.task_text(failed) == (
        "Separation failed: This song already has separated vocals"
    )


def test_what_is_missing():
    assert separation.missing_text([HOST]) == ""
    assert "Get Songs" in separation.missing_text([])
    hosts = [
        separation.Host("a", "Old", False, "unreachable"),
        separation.Host("b", "Desktop", False, "not_installed"),
    ]
    assert separation.missing_text(hosts) == (
        "Vocal separation is not installed on “Desktop”."
    )


@pytest.mark.parametrize("body", [None, {}, {"tasks": 1}])
def test_an_answer_that_is_not_one_is_refused(body):
    with pytest.raises(ValueError):
        separation.parse_tasks(body)


def spin_until(check, seconds=10):
    context = GLib.MainContext.default()
    end = GLib.get_monotonic_time() + seconds * 1_000_000
    while not check():
        assert GLib.get_monotonic_time() < end, "timed out"
        context.iteration(False)


def test_a_finished_download_can_be_separated_and_cancelled(monkeypatch):
    Adw.init()
    from ludus.downloads_page import DownloadsPage
    from ludus.separation_watch import SeparationWatch
    from ludus.server import share_client

    import fake_share

    share = fake_share.Share()

    def call(_port, _token, path, body=None, parse=None, method=None, **_):
        status, answer = share.handle(path, body if method != "DELETE" else None)
        assert status == 200
        return parse(answer)

    monkeypatch.setattr(share_client, "_call", call)

    class Monitor(GObject.Object):
        __gsignals__ = {"changed": (GObject.SignalFlags.RUN_FIRST, None, ())}
        jobs = [
            Job("1", "ABBA", "Waterloo", "done", 100, "", "s1", True),
            Job("2", "Queen", "Jazz", "done", 100, "", "s2", False),
        ]
        failed, available = False, True

    supervisor = SimpleNamespace(launch=SimpleNamespace(port=1, token="t"))
    page = DownloadsPage(Monitor(), SeparationWatch(supervisor))
    box = page.rows["1"].separation
    spin_until(lambda: box.buttons)
    assert [b.get_child().get_label() for b in box.buttons] == ["Separate Vocals on Desktop"]
    assert not page.rows["2"].separation.get_visible()
    assert not page.missing.get_visible()

    box.buttons[0].emit("clicked")
    spin_until(lambda: box.status.get_label() == "Separating vocals – 50 %")
    assert [b.get_child().get_label() for b in box.buttons] == ["Cancel Separation"]

    box.buttons[0].emit("clicked")
    spin_until(lambda: box.status.get_label() == "Separation cancelled")
    page.watch.stop()
