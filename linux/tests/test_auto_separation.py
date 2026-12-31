"""Automatic separation: the texts, and the rows and the queue page against
the stand-in server."""
from types import SimpleNamespace

import pytest

from ludus import auto_separation
from ludus.server.supervisor import State
from gi.repository import Adw, GObject


def status(**values):
    return auto_separation.parse_status({"items": [], **values})


def test_the_queue_is_told_in_one_line():
    failed = {"songId": "s", "title": "T", "artist": "A", "state": "failed", "error": "no"}
    queue = status(waiting=3, runningOn="Desktop", items=[failed])
    assert auto_separation.summary_text(queue) == "3 waiting, 1 running on Desktop, 1 failed"
    assert auto_separation.summary_text(status(paused=True)) == "0 waiting, Paused"
    assert auto_separation.item_text(queue.items[0]) == "Failed: no"


def test_why_nothing_is_sent_is_only_said_while_songs_wait():
    assert "cannot be reached" in auto_separation.blocked_text(
        status(waiting=1, blocked="unreachable")
    )
    assert auto_separation.blocked_text(status(blocked="unreachable")) == ""


@pytest.mark.parametrize("body", [None, {}, {"items": 1}])
def test_an_answer_that_is_not_one_is_refused(body):
    with pytest.raises(ValueError):
        auto_separation.parse_status(body)


def test_turning_on_asks_with_the_number_and_the_list_steers(monkeypatch):
    Adw.init()
    import fake_share
    from ludus import auto_rows, share_session
    from ludus.auto_page import AutoPage
    from ludus.server import share_client

    share = fake_share.Share()

    def call(_port, _token, path, body=None, parse=None, **options):
        sent = body if body is not None or options.get("method") != "DELETE" else None
        return parse(share.handle(path, sent)[1])

    monkeypatch.setattr(share_client, "_call", call)
    monkeypatch.setattr(share_session.tasks, "run", lambda work, done, *args: done(work(*args), None))
    monkeypatch.setattr(auto_rows.Adw.AlertDialog, "present", lambda *_: None)

    class Supervisor(GObject.Object):
        __gsignals__ = {"changed": (GObject.SignalFlags.RUN_FIRST, None, ())}
        state = State.RUNNING
        launch = SimpleNamespace(port=1, token="t")

    window = Adw.ApplicationWindow()
    rows = auto_rows.AutoRows(window, Supervisor(), lambda: None)
    assert rows.switch.get_visible()
    assert not rows.row.get_visible()

    rows.switch.set_active(True)
    assert not rows.switch.get_active()
    assert rows.dialog.get_body().startswith("2 songs have no separated vocals")
    assert not share.auto["enabled"]
    rows.dialog.emit("response::enable", "enable")
    assert rows.switch.get_active()
    assert rows.row.get_subtitle() == "1 waiting, 1 failed"

    page = AutoPage(rows.session)
    page.emit("showing")
    assert [row.get_title() for row in page.rows] == ["ABBA - Waterloo", "Beyoncé - Halo"]
    page.pause.emit("clicked")
    assert share.auto["paused"]
    assert page.pause.get_label() == "Resume"
    page.buttons_by_song["a2"][0].emit("clicked")  # try again
    assert [item["state"] for item in share.auto["items"]] == ["waiting", "waiting"]
    page.buttons_by_song["a1"][0].emit("clicked")  # remove
    assert [item["songId"] for item in share.auto["items"]] == ["a2"]

    rows.switch.set_active(False)
    assert share.auto["enabled"] is False
    window.destroy()
