"""The main window reflects the supervisor's state (needs a display)."""
from types import SimpleNamespace

import gi
import pytest

gi.require_version("Gtk", "4.0")
gi.require_version("Adw", "1")
from gi.repository import Adw, Gdk, Gio, GLib  # noqa: E402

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
    assert window._folder.get_subtitle() == "~/Music/Party Games"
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


def _spin_until(reached):
    context = GLib.MainContext.default()
    for _ in range(1000):
        if reached():
            return
        context.iteration(True)
    assert reached()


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
    _spin_until(lambda: window._rooms.get_subtitle() == "On (UDP 47800)")


def test_direct_party_rooms_off_when_the_helper_never_reports(tmp_path, monkeypatch):
    window, _ = _rooms_window(tmp_path, monkeypatch, iter([_OFF] * 10), _HELPER)
    _spin_until(lambda: window._rooms.get_subtitle() == "Off: helper not running")
