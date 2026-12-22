"""The main window reflects the supervisor's state (needs a display)."""
from types import SimpleNamespace

import gi
import pytest

gi.require_version("Gtk", "4.0")
gi.require_version("Adw", "1")
from gi.repository import Adw, Gdk, Gio, GLib, GObject  # noqa: E402
from test_supervisor import make_supervisor, run_until  # noqa: E402

from ludus.server import command  # noqa: E402
from ludus.server.supervisor import State, Supervisor  # noqa: E402

pytestmark = pytest.mark.skipif(Gdk.Display.get_default() is None, reason="no display")


def _fail():
    raise command.ServerNotFound("node", "Node.js is not installed")


def _no_process(*_args):
    raise AssertionError("demo mode started a process")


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
        jobs, failed, available = [], False, True

    monitor = Monitor()
    page = DownloadsPage(monitor)
    assert page.status.get_title() == "No Downloads"
    assert page.status.get_description() == "Search and start them in the game."

    monitor.jobs, monitor.failed = None, True
    monitor.emit("changed")
    assert page.status.get_title() == "Could Not Read the Downloads"


def test_demo_mode_shows_fixed_data_and_starts_no_process(tmp_path, monkeypatch):
    monkeypatch.setenv("XDG_CONFIG_HOME", str(tmp_path))
    monkeypatch.setenv("LUDUS_DEMO", "screenshots")
    monkeypatch.setattr(Gio.SubprocessLauncher, "new", _no_process)
    Adw.init()
    from ludus import demo, library
    from ludus.window import Window

    supervisor = demo.supervisor(_fail)
    window = Window(None, supervisor)
    supervisor.start()
    supervisor.restart()

    assert supervisor.state is State.RUNNING
    assert window._address.get_subtitle() == "http://192.168.1.20:3000"
    assert window._folder.get_subtitle() == "~/Music/Party Games\n24.0\xa0GB free"
    assert window._downloads.get_sensitive()
    assert window._downloads.get_subtitle() == "1 running, 1 waiting, 1 done"
    assert not window._monitor.polling
    assert window._rooms.get_visible()
    assert window._rooms.get_subtitle() == "On (UDP 47800)"
    assert window._open.get_sensitive()
    library.set_music_dir(tmp_path / "elsewhere")
    assert not list(tmp_path.iterdir())


@pytest.mark.parametrize("value", [None, "", "0", "1", "true"])
def test_only_the_exact_value_switches_demo_mode_on(value, monkeypatch):
    from ludus import demo

    if value is None:
        monkeypatch.delenv("LUDUS_DEMO", raising=False)
    else:
        monkeypatch.setenv("LUDUS_DEMO", value)

    assert not demo.active()
    assert type(demo.supervisor(_fail)) is Supervisor


def _rooms_window(tmp_path, monkeypatch, answers, env):
    """A window whose server is "running" and answers from `answers`."""
    monkeypatch.setenv("XDG_CONFIG_HOME", str(tmp_path))
    Adw.init()
    from ludus import window as module

    monkeypatch.setattr(module.client, "room_listener", lambda *_: next(answers))
    monkeypatch.setattr(module.tasks, "run", lambda work, done, *args: done(work(*args), None))
    monkeypatch.setattr(module, "_ROOMS_RETRY_MS", 1)
    supervisor = Supervisor(_fail)
    window = module.Window(None, supervisor)
    assert not window._rooms.get_visible()
    supervisor.launch = SimpleNamespace(port=8080, token="token", env=env)
    supervisor._set(State.RUNNING, "")
    assert window._rooms.get_visible()
    return window, supervisor


_OFF = {"available": False, "udp_port": None}
_ON = {"available": True, "udp_port": 47800}
_HELPER = {"ROOM_LISTENER_BIN": "/usr/bin/nexumia-listener"}


def test_direct_party_rooms_on_and_hidden_when_stopped(tmp_path, monkeypatch):
    window, supervisor = _rooms_window(tmp_path, monkeypatch, iter([_ON]), _HELPER)
    assert window._rooms.get_subtitle() == "On (UDP 47800)"

    supervisor._set(State.STOPPED, "")

    assert not window._rooms.get_visible()


def test_direct_party_rooms_off_without_the_helper(tmp_path, monkeypatch):
    window, _ = _rooms_window(tmp_path, monkeypatch, iter([_OFF]), {})
    assert window._rooms.get_subtitle() == "Off: helper not installed"


def test_direct_party_rooms_waits_for_a_starting_helper(tmp_path, monkeypatch):
    window, _ = _rooms_window(tmp_path, monkeypatch, iter([_OFF, _ON]), _HELPER)
    assert window._rooms.get_subtitle() == "Checking…"
    spin_until(lambda: window._rooms.get_subtitle() == "On (UDP 47800)")


def test_direct_party_rooms_off_when_the_helper_never_reports(tmp_path, monkeypatch):
    window, _ = _rooms_window(tmp_path, monkeypatch, iter([_OFF] * 10), _HELPER)
    spin_until(lambda: window._rooms.get_subtitle() == "Off: helper not running")


def test_a_running_state_without_a_server_process_is_not_polled():
    """A "running" state with no launch: no port and token to ask with."""
    Adw.init()
    from ludus.downloads_monitor import DownloadsMonitor

    supervisor = Supervisor(_fail)
    supervisor.state = State.RUNNING
    window = Adw.Window()
    try:
        window.present()
        monitor = DownloadsMonitor(window, supervisor)
        supervisor.emit("changed")

        assert not monitor.available and not monitor.polling
    finally:
        window.destroy()
