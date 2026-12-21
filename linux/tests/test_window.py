"""The main window reflects the supervisor's state (needs a display)."""
import gi
import pytest

gi.require_version("Gtk", "4.0")
gi.require_version("Adw", "1")
from gi.repository import Adw, Gdk, GLib, GObject  # noqa: E402
from test_supervisor import make_supervisor, run_until  # noqa: E402

from ludus.server import command  # noqa: E402
from ludus.server.supervisor import State, Supervisor  # noqa: E402

pytestmark = pytest.mark.skipif(Gdk.Display.get_default() is None, reason="no display")


def _fail():
    raise command.ServerNotFound("node", "Node.js is not installed")


def test_a_failed_start_shows_the_reason_and_blocks_open_game(tmp_path, monkeypatch):
    monkeypatch.setenv("XDG_CONFIG_HOME", str(tmp_path))
    Adw.init()
    from ludus.window import Window

    supervisor = Supervisor(_fail)
    window = Window(None, supervisor)
    assert not window._open.get_sensitive()
    assert not window._banner.get_revealed()

    supervisor.start()

    assert supervisor.state is State.FAILED
    assert window._banner.get_revealed()
    assert window._banner.get_title() == "Node.js is not installed"
    assert not window._switch.get_active()
    assert not window._open.get_sensitive()


def spin_until(reached, timeout=20):
    context = GLib.MainContext.default()
    end = GLib.get_monotonic_time() + timeout * GLib.USEC_PER_SEC
    while not reached():
        assert GLib.get_monotonic_time() < end, "timed out"
        context.iteration(False)


def test_downloads_show_while_the_server_runs(tmp_path, monkeypatch):
    monkeypatch.setenv("XDG_CONFIG_HOME", str(tmp_path))
    Adw.init()
    from ludus.window import Window

    supervisor = make_supervisor(tmp_path)
    window = Window(None, supervisor)
    row = window._downloads
    assert not row.get_sensitive()
    assert row.get_subtitle() == "The server is not running"
    try:
        window.present()
        supervisor.start()
        run_until(supervisor, {State.RUNNING, State.FAILED})
        spin_until(lambda: row.get_subtitle() == "1 running, 1 waiting")
        assert row.get_sensitive() and window._monitor.polling

        row.emit("activated")
        page = window._navigation.get_visible_page()
        assert page.get_title() == "Downloads"
        first, second = page.rows.values()
        assert first.title_label.get_label() == "Queen – Bohemian Rhapsody"
        assert first.status_label.get_label() == "Downloading – 55 %"
        assert first.progress.get_visible() and not second.progress.get_visible()
        assert second.status_label.get_label() == "Waiting"

        window.set_visible(False)
        assert not window._monitor.polling
        window.present()
        assert window._monitor.polling

        supervisor.stop()
        run_until(supervisor, {State.STOPPED})
        assert not window._monitor.polling
        assert not row.get_sensitive()
        assert row.get_subtitle() == "The server is not running"
        assert page.status.get_title() == "Server Not Running"
    finally:
        supervisor.stop_now()
        window.destroy()


def test_the_downloads_page_says_when_there_are_none():
    Adw.init()
    from ludus.downloads_page import DownloadsPage

    class Monitor(GObject.Object):
        __gsignals__ = {"changed": (GObject.SignalFlags.RUN_FIRST, None, ())}
        jobs, failed, running = [], False, True

    monitor = Monitor()
    page = DownloadsPage(monitor)
    assert page.status.get_title() == "No Downloads"
    assert page.status.get_description() == "Search and start them in the game."

    monitor.jobs, monitor.failed = None, True
    monitor.emit("changed")
    assert page.status.get_title() == "Could Not Read the Downloads"
