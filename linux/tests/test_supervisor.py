"""The supervisor against tests/fake_server.py, on a real GLib main loop."""
import signal
import socket
import sys
from pathlib import Path

import pytest
from gi.repository import GLib

from ludus.server import client, command
from ludus.server import supervisor as module
from ludus.server.supervisor import State, Supervisor

FAKE = Path(__file__).with_name("fake_server.py")


def free_port():
    with socket.socket() as probe:
        probe.bind(("127.0.0.1", 0))
        return probe.getsockname()[1]


def make_supervisor(tmp_path, mode="", env=None, port=None):
    def make_launch():
        launch = command.build(
            tmp_path / "data",
            tmp_path / "music",
            port=port or free_port(),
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


def spin_until(reached, timeout=20):
    context = GLib.MainContext.default()
    end = GLib.get_monotonic_time() + timeout * GLib.USEC_PER_SEC
    while not reached():
        assert GLib.get_monotonic_time() < end, "timed out"
        context.iteration(False)


@pytest.fixture
def supervisor(tmp_path):
    made = []

    def make(mode="", env=None, port=None):
        made.append(make_supervisor(tmp_path, mode, env, port))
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
        ({"FAKE_ROOM_LISTENER": "1"}, True),
        ({}, False),
    ],
)
def test_room_listener_state(supervisor, env, expected):
    sup = supervisor(env=env)
    sup.start()
    run_until(sup, {State.RUNNING, State.FAILED})
    port, token = sup.launch.port, sup.launch.token
    assert client.room_listener(port, token) is expected
    assert client.room_listener(port, "wrong") is False


def test_room_listener_without_a_server_is_not_available():
    assert client.room_listener(free_port(), "token") is False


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


def test_a_crash_at_the_start_could_not_start(supervisor):
    sup = supervisor("crash")
    sup.start()
    run_until(sup, {State.FAILED})
    assert sup.error == "The server could not start"
    assert "[Party Games] The server ended with exit code 1" in sup.log
    spin_until(lambda: "Error: listen EADDRINUSE" in sup.log)


def test_a_server_that_ends_later_stopped_unexpectedly(supervisor):
    sup = supervisor()
    sup.start()
    run_until(sup, {State.RUNNING, State.FAILED})
    assert sup.state is State.RUNNING
    sup._process.send_signal(signal.SIGKILL)
    run_until(sup, {State.FAILED})
    assert sup.error == "The server stopped unexpectedly"
    assert sup.log[-1] == "[Party Games] The server was ended by signal 9"


def test_another_server_on_the_port_is_not_ready(supervisor):
    other = supervisor()
    other.start()
    run_until(other, {State.RUNNING, State.FAILED})
    port = other.launch.port

    # "hang": the answer comes from the other server for sure, and the app
    # has to end its own process itself.
    sup = supervisor("hang", port=port)
    states = []
    sup.connect("changed", lambda *_: states.append(sup.state))
    sup.start()
    run_until(sup, {State.RUNNING, State.FAILED})
    assert states == [State.STARTING, State.FAILED]
    assert sup.error == "The server could not start"
    assert f"[Party Games] Port {port} is used by another program" in sup.log
    assert other.state is State.RUNNING and client.healthy(port)


def test_a_server_that_never_answers_could_not_start(supervisor, monkeypatch):
    monkeypatch.setattr(module, "_READY_ATTEMPTS", 2)
    monkeypatch.setattr(client, "healthy", lambda _port: False)
    sup = supervisor()
    sup.start()
    run_until(sup, {State.FAILED})
    assert sup.error == "The server could not start"
    assert "[Party Games] The server did not answer within 1 seconds" in sup.log


def test_a_program_that_cannot_run_leaves_the_reason_in_the_log(tmp_path):
    launch = command.Launch([str(tmp_path / "node")], {}, tmp_path, 1, "token")
    sup = Supervisor(lambda: launch)
    lines = []
    sup.connect("line", lambda _sup, text: lines.append(text))
    sup.start()
    assert sup.state is State.FAILED and sup.error == "The server could not start"
    assert lines == list(sup.log) and len(lines) == 1
    assert "Failed to execute child process" in lines[0]


def test_missing_server_fails_without_a_process(tmp_path):
    def make_launch():
        raise command.ServerNotFound("node", "Node.js is not installed")

    sup = Supervisor(make_launch)
    sup.start()
    assert sup.state is State.FAILED and sup.error == "The server could not start"
    assert list(sup.log) == ["[Party Games] The server could not start: Node.js is not installed"]
