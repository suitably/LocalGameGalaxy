"""The songs page against the stand-in server (needs a display)."""
import gi
import pytest

gi.require_version("Gtk", "4.0")
gi.require_version("Adw", "1")
from gi.repository import Adw, Gdk  # noqa: E402
from test_supervisor import make_supervisor, run_until, spin_until  # noqa: E402

from ludus.server import library_client  # noqa: E402
from ludus.server.supervisor import State  # noqa: E402

pytestmark = pytest.mark.skipif(Gdk.Display.get_default() is None, reason="no display")


@pytest.fixture
def running(tmp_path, monkeypatch):
    monkeypatch.setenv("XDG_CONFIG_HOME", str(tmp_path))
    Adw.init()
    from ludus.window import Window

    supervisor = make_supervisor(tmp_path)
    window = Window(None, supervisor)
    window.present()
    supervisor.start()
    run_until(supervisor, {State.RUNNING, State.FAILED})
    yield window, supervisor
    supervisor.stop_now()
    window.destroy()


def _open(window):
    window._songs.row.emit("activated")
    page = window._navigation.get_visible_page()
    spin_until(lambda: len(page.rows) == 4 and page.separation.hosts is not None)
    return page


def _row(page, song_id):
    return next(row for row in page.rows if row.song.song_id == song_id)


def _labels(row):
    return [button.get_child().get_label() for button in row.buttons]


def test_the_row_counts_the_songs_of_this_phone(running):
    window, supervisor = running
    spin_until(lambda: window._songs.row.get_subtitle() == "3 songs")

    supervisor.stop()
    run_until(supervisor, {State.STOPPED})

    assert not window._songs.row.get_sensitive()
    assert window._songs.row.get_subtitle() == "The server is not running"


def test_the_list_says_the_state_of_each_song_and_searches(running):
    window, _supervisor = running
    page = _open(window)
    spin_until(lambda: _labels(_row(page, "l2")))
    assert _row(page, "l1").state_label.get_label() == "Vocals separated"
    assert _labels(_row(page, "l2")) == ["Separate Vocals on Desktop"]
    assert _labels(_row(page, "l3")) == []  # nothing to send
    assert _labels(_row(page, "r1")) == ["Download to This Device"]
    assert not page.missing.get_visible()

    page.search.set_text("beyonce")
    spin_until(lambda: [row.song.song_id for row in page.rows] == ["l2"])
    page.search.set_text("nothing like it")
    spin_until(lambda: page.empty.get_visible())


def test_a_song_is_sent_for_separation_and_cancelled(running):
    window, _supervisor = running
    page = _open(window)
    spin_until(lambda: _labels(_row(page, "l2")))

    _row(page, "l2").buttons[0].emit("clicked")

    spin_until(lambda: _labels(_row(page, "l2")) == ["Cancel Separation"])
    state = _row(page, "l2").state_label.get_label()
    assert state == "Separating vocals on Desktop – 50 %"
    _row(page, "l2").buttons[0].emit("clicked")
    spin_until(lambda: _row(page, "l2").state_label.get_label() == "Separation cancelled")


def test_a_song_of_another_host_is_downloaded(running):
    window, _supervisor = running
    page = _open(window)

    _row(page, "r1").buttons[0].emit("clicked")

    spin_until(lambda: not _row(page, "r1").buttons)
    assert _row(page, "r1").state_label.get_label() == "On “Desktop”\nDownloading"


def test_the_list_is_read_page_by_page(running, monkeypatch):
    _window, supervisor = running
    monkeypatch.setattr(library_client, "PAGE", 3)
    launch = supervisor.launch

    listed = library_client.all_songs(launch.port, launch.token)

    assert [song.song_id for song in listed] == ["l3", "l1", "l2", "r1"]


def test_a_large_library_builds_its_rows_in_steps(running, monkeypatch):
    from ludus import songs

    window, _supervisor = running
    many = [songs.Song(f"s{n}", f"Song {n:04}", "Band") for n in range(1500)]
    monkeypatch.setattr(library_client, "library", lambda *_: (many, frozenset()))

    window._songs.row.emit("activated")
    page = window._navigation.get_visible_page()
    spin_until(lambda: page.rows)

    assert len(page.rows) == 100 and page.more.get_visible()
    first = page.rows[0]
    page.more.emit("clicked")
    assert len(page.rows) == 200 and page.rows[0] is first
    page.search.set_text("song 1499")
    spin_until(lambda: len(page.rows) == 1)
    assert not page.more.get_visible()
