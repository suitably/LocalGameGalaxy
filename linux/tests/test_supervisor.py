"""The supervisor against tests/fake_server.py, on a real GLib main loop."""
import socket
import sys
from pathlib import Path

import pytest
from gi.repository import GLib

from ludus.server import client, command
from ludus.server.supervisor import State, Supervisor

FAKE = Path(__file__).with_name("fake_server.py")


def free_port():
    with socket.socket() as probe:
        probe.bind(("127.0.0.1", 0))
        return probe.getsockname()[1]


def make_supervisor(tmp_path, mode="", env=None):
    def make_launch():
        launch = command.build(
            tmp_path / "data",
            tmp_path / "music",
            port=free_port(),
            environ={"LUDUS_NODE": sys.executable, "LUDUS_SERVER_ENTRY": str(FAKE)},
        )
        launch.env.update(env or {}, FAKE_MODE=mode)
        return launch

    return Supervisor(make_launch)


def run_until(supervisor, wanted, timeout=20, also=lambda: True):
    """Spin the main loop until the supervisor is in one of `wanted` (and
    `also()` holds)."""
    loop = GLib.MainLoop()

    def reached():
        return supervisor.state in wanted and also()

    handler = supervisor.connect("changed", lambda *_: reached() and loop.quit())
    timer = GLib.timeout_add_seconds(timeout, loop.quit)
    if not reached():
        loop.run()
    GLib.source_remove(timer)
    supervisor.disconnect(handler)
    assert reached(), f"timed out in {supervisor.state}: {supervisor.error}"


@pytest.fixture
def supervisor(tmp_path):
    made = []

    def make(mode="", env=None):
        made.append(make_supervisor(tmp_path, mode, env))
        return made[-1]

    yield make
    for one in made:
        one.stop_now()


def test_start_reaches_running_and_serves_pairing_codes(supervisor):
    sup = supervisor()
    sup.start()
    assert sup.state is State.STARTING
    run_until(sup, {State.RUNNING, State.FAILED})
    assert sup.state is State.RUNNING and sup.error == ""
    assert client.pairing_code(sup.launch.port, sup.launch.token) == "c0ffee"


@pytest.mark.parametrize(
    "env, expected",
    [
        ({"FAKE_ROOM_LISTENER": "1"}, {"available": True, "udp_port": 47800}),
        ({}, {"available": False, "udp_port": None}),
    ],
)
def test_room_listener_state(supervisor, env, expected):
    sup = supervisor(env=env)
    sup.start()
    run_until(sup, {State.RUNNING, State.FAILED})
    port, token = sup.launch.port, sup.launch.token
    assert client.room_listener(port, token) == expected
    assert client.room_listener(port, "wrong") == {"available": False, "udp_port": None}


def test_room_listener_without_a_server_is_not_available():
    assert client.room_listener(free_port(), "token") == {"available": False, "udp_port": None}


def test_log_never_holds_the_token(supervisor):
    sup = supervisor()
    sup.start()
    run_until(sup, {State.RUNNING, State.FAILED})
    # The start lines arrive on the main loop after readiness at the latest.
    context = GLib.MainContext.default()
    while context.pending():
        context.iteration(False)
    assert any("Security Token" in line for line in sup.log)
    assert all(sup.launch.token not in line for line in sup.log)


def test_stop_ends_the_process(supervisor):
    sup = supervisor()
    sup.start()
    run_until(sup, {State.RUNNING})
    port = sup.launch.port
    sup.stop()
    run_until(sup, {State.STOPPED})
    assert not client.healthy(port, timeout=1)


def test_restart_uses_a_fresh_launch(supervisor):
    sup = supervisor()
    sup.start()
    run_until(sup, {State.RUNNING})
    first = sup.launch
    sup.restart()
    run_until(sup, {State.RUNNING, State.FAILED}, also=lambda: sup.launch is not first)
    assert sup.state is State.RUNNING
    assert sup.launch.token != first.token


def test_a_crash_is_failed_with_the_last_line(supervisor):
    sup = supervisor("crash")
    sup.start()
    run_until(sup, {State.FAILED})
    assert sup.error == "Error: listen EADDRINUSE"


def test_missing_server_fails_without_a_process(tmp_path):
    def make_launch():
        raise command.ServerNotFound("node", "Node.js is not installed")

    sup = Supervisor(make_launch)
    sup.start()
    assert sup.state is State.FAILED and sup.error == "Node.js is not installed"
