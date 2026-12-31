from types import SimpleNamespace
"""The main window reflects the supervisor's state (needs a display)."""
from types import SimpleNamespace

import gi
import pytest

gi.require_version("Gtk", "4.0")
gi.require_version("Adw", "1")
from gi.repository import Adw, Gdk, Gio, GObject  # noqa: E402
from test_supervisor import make_supervisor, run_until, spin_until  # noqa: E402

from ludus.server import command  # noqa: E402
from ludus.server.client import Job  # noqa: E402
from ludus.server.supervisor import State, Supervisor  # noqa: E402

pytestmark = pytest.mark.skipif(Gdk.Display.get_default() is None, reason="no display")


_ROOMS_ON = "Friends on this Wi-Fi join with one scan"
_ROOMS_OFF = "Not available on this system"


def _fail():
    raise command.ServerNotFound("node", "Node.js is not installed")


def _no_process(*_args):
    raise AssertionError("demo mode started a process")


def test_a_failed_start_says_so_in_plain_words_and_blocks_open_game(tmp_path, monkeypatch):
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
    assert window._banner.get_title() == "The server could not start"
    assert window._headline.title == "Stopped"
    assert window._headline.line == "The server log says why"
    assert "Node.js is not installed" in supervisor.log[-1]
    assert not window._switch.get_active()
    assert not window._open.get_sensitive()


@pytest.mark.parametrize(
    "state, title",
    [
        (State.STOPPED, "Stopped"),
        (State.STARTING, "Starting…"),
        (State.RUNNING, "Ready to Play"),
        (State.FAILED, "Stopped"),
    ],
)
def test_the_headline_says_whether_friends_can_play(state, title):
    Adw.init()
    from ludus.headline import Headline

    headline = Headline()
    headline.show_state(state)
    assert headline.title == title
    assert headline.line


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
    from ludus.separation_watch import SeparationWatch

    class Monitor(GObject.Object):
        __gsignals__ = {"changed": (GObject.SignalFlags.RUN_FIRST, None, ())}
        jobs, failed, available = [], False, True

    monitor = Monitor()
    page = DownloadsPage(monitor, SeparationWatch(SimpleNamespace(launch=None)))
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
    assert window._headline.title == "Ready to Play"
    assert window._rooms.get_visible()
    assert window._rooms.get_subtitle() == _ROOMS_ON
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


_HELPER = {"ROOM_LISTENER_BIN": "/usr/bin/nexumia-listener"}


def test_direct_party_rooms_on_and_hidden_when_stopped(tmp_path, monkeypatch):
    window, supervisor = _rooms_window(tmp_path, monkeypatch, iter([True]), _HELPER)
    assert window._rooms.get_subtitle() == _ROOMS_ON
    assert not supervisor.log

    supervisor._set(State.STOPPED, "")

    assert not window._rooms.get_visible()


def test_direct_party_rooms_off_without_the_helper(tmp_path, monkeypatch):
    window, supervisor = _rooms_window(tmp_path, monkeypatch, iter([False]), {})
    assert window._rooms.get_subtitle() == _ROOMS_OFF
    assert list(supervisor.log) == [
        "[Party Games] No direct party rooms: the room listener is not installed"
    ]


def test_direct_party_rooms_waits_for_a_starting_helper(tmp_path, monkeypatch):
    window, _ = _rooms_window(tmp_path, monkeypatch, iter([False, True]), _HELPER)
    assert window._rooms.get_subtitle() == "Checking…"
    spin_until(lambda: window._rooms.get_subtitle() == _ROOMS_ON)


def test_direct_party_rooms_off_when_the_helper_never_reports(tmp_path, monkeypatch):
    window, supervisor = _rooms_window(tmp_path, monkeypatch, iter([False] * 10), _HELPER)
    spin_until(lambda: window._rooms.get_subtitle() == _ROOMS_OFF)
    assert list(supervisor.log) == [
        "[Party Games] No direct party rooms: the room listener is not running"
    ]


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


def _address_window(tmp_path, monkeypatch, address):
    """A window whose server runs while the device has `address[0]`."""
    from ludus.server import links

    monkeypatch.setattr(links, "lan_address", lambda: address[0])
    window, supervisor = _rooms_window(tmp_path, monkeypatch, iter([True] * 3), _HELPER)
    return window, supervisor


def test_the_address_follows_the_network_while_the_server_runs(tmp_path, monkeypatch):
    address = [""]
    window, _ = _address_window(tmp_path, monkeypatch, address)
    row = window._address
    assert not row.get_visible()

    address[0] = "192.168.1.7"  # the Wi-Fi connects
    Gio.NetworkMonitor.get_default().emit("network-changed", True)
    spin_until(row.get_visible)
    assert row.get_subtitle() == "http://192.168.1.7:8080"

    address[0] = "10.0.0.4"  # another Wi-Fi
    window._network.emit("changed")
    assert row.get_visible()
    assert row.get_subtitle() == "http://10.0.0.4:8080"

    address[0] = ""  # flight mode
    window._network.emit("changed")
    assert not row.get_visible()


def test_the_address_is_read_again_when_the_window_becomes_active(tmp_path, monkeypatch):
    """A new address in the same network need not send a network signal."""
    address = ["192.168.1.7"]
    window, _ = _address_window(tmp_path, monkeypatch, address)
    assert window._address.get_subtitle() == "http://192.168.1.7:8080"

    address[0] = "192.168.1.8"
    window.notify("is-active")

    assert window._address.get_subtitle() == "http://192.168.1.8:8080"


def test_a_network_change_shows_no_address_while_the_server_is_stopped(tmp_path, monkeypatch):
    window, supervisor = _address_window(tmp_path, monkeypatch, ["192.168.1.7"])
    supervisor._set(State.STOPPED, "")

    window._network.emit("changed")

    assert not window._address.get_visible()


def _folder_window(tmp_path, monkeypatch):
    """A running server on the old song folder; `restarts` records restarts."""
    from ludus import library

    window, supervisor = _rooms_window(tmp_path, monkeypatch, iter([True] * 3), _HELPER)
    library.set_music_dir(tmp_path / "old")
    supervisor.launch.env["MUSIC_DIR"] = str(tmp_path / "old")
    restarts = []
    monkeypatch.setattr(supervisor, "restart", lambda: restarts.append(True))
    window.present()
    return window, supervisor, restarts


def test_a_new_folder_restarts_the_running_server_only_after_asking(tmp_path, monkeypatch):
    window, _, restarts = _folder_window(tmp_path, monkeypatch)
    try:
        window._use_folder(str(tmp_path / "new"))

        dialog = window.get_visible_dialog()
        assert dialog.get_heading() == "Restart the Server Now?"
        assert "download" not in dialog.get_body()
        assert not restarts

        dialog.emit("response::restart", "restart")
        assert restarts == [True]
    finally:
        window.destroy()


def test_later_keeps_the_server_and_says_when_the_folder_applies(tmp_path, monkeypatch):
    window, supervisor, restarts = _folder_window(tmp_path, monkeypatch)
    try:
        window._monitor.jobs = [Job("1", "Queen", "Bohemian Rhapsody", "running", 5, "")]
        window._use_folder(str(tmp_path / "new"))
        dialog = window.get_visible_dialog()
        assert "Running downloads are interrupted." in dialog.get_body()

        dialog.emit("response::later", "later")

        assert not restarts
        assert window._folder.get_subtitle().endswith("Used after the next start")
        supervisor._set(State.STOPPED, "")
        assert "next start" not in window._folder.get_subtitle()
    finally:
        window.destroy()


def test_no_restart_when_the_server_stopped_while_the_question_was_open(tmp_path, monkeypatch):
    window, supervisor, restarts = _folder_window(tmp_path, monkeypatch)
    try:
        window._use_folder(str(tmp_path / "new"))
        dialog = window.get_visible_dialog()
        supervisor._set(State.STOPPED, "")

        dialog.emit("response::restart", "restart")

        assert not restarts
    finally:
        window.destroy()


@pytest.mark.parametrize("state, folder", [(State.STOPPED, "new"), (State.RUNNING, "old")])
def test_no_question_when_no_server_needs_a_restart(state, folder, tmp_path, monkeypatch):
    from ludus import library

    window, supervisor, restarts = _folder_window(tmp_path, monkeypatch)
    try:
        supervisor._set(state, "")
        # Choosing the running server's folder again after "Later".
        library.set_music_dir(tmp_path / "other")

        window._use_folder(str(tmp_path / folder))

        assert window.get_visible_dialog() is None
        assert not restarts
        assert "next start" not in window._folder.get_subtitle()
    finally:
        window.destroy()
