"""The server process: start, readiness, stop, and its state for the UI."""
import enum
import signal
from collections import deque

from gi.repository import Gio, GLib, GObject
from phosh_toolkit import tasks

from ludus.i18n import N_
from ludus.server import client, output
from ludus.server.client import Readiness
from ludus.server.command import ServerNotFound

LOG_LINES = 500
_READY_INTERVAL_MS = 500
# A cold start on the phone loads the plugins and scans the library.
_READY_ATTEMPTS = 120
_KILL_AFTER_MS = 5000
# What the user reads in `error`; the reason is a line in the log.
START_FAILED = N_("The server could not start")
STOPPED_BY_ITSELF = N_("The server stopped unexpectedly")


class State(enum.Enum):
    STOPPED = "stopped"
    STARTING = "starting"
    RUNNING = "running"
    FAILED = "failed"


class Supervisor(GObject.Object):
    """Runs one server. `make_launch()` returns a command.Launch for each
    start (so a changed song folder applies on the next start).
    `error` says in plain words that a run failed; why is in `log`.

    Signals: `changed` after `state` or `error` changed, `line(text)` for
    every log line (already redacted)."""

    __gsignals__ = {
        "changed": (GObject.SignalFlags.RUN_FIRST, None, ()),
        "line": (GObject.SignalFlags.RUN_FIRST, None, (str,)),
    }

    def __init__(self, make_launch):
        super().__init__()
        self._make_launch = make_launch
        self.state = State.STOPPED
        self.error = ""
        self.launch = None
        self.log = deque(maxlen=LOG_LINES)
        self._process = None
        self._stopping = False
        self._restart = False
        self._run = 0  # ignores callbacks of earlier runs

    def start(self):
        if self._process is not None:
            return
        try:
            self.launch = self._make_launch()
            self.launch.cwd.mkdir(parents=True, exist_ok=True)
            launcher = Gio.SubprocessLauncher.new(
                Gio.SubprocessFlags.STDOUT_PIPE | Gio.SubprocessFlags.STDERR_MERGE
            )
            launcher.set_cwd(str(self.launch.cwd))
            for name, value in self.launch.env.items():
                launcher.setenv(name, value, True)
            self._process = launcher.spawnv(self.launch.argv)
        except (GLib.Error, OSError, ServerNotFound) as error:
            self._process = None
            self.note(f"The server could not start: {error}")
            self._set(State.FAILED, START_FAILED)
            return
        self._run += 1
        self._stopping = False
        self._set(State.STARTING, "")
        self._read(self._process.get_stdout_pipe(), self._run)
        self._process.wait_async(None, self._on_exit, self._run)
        self._poll_readiness(self._run, _READY_ATTEMPTS)

    def note(self, text):
        """Add a line of the app itself to the log."""
        self._add_line(f"[Party Games] {text}")

    def _add_line(self, line):
        text = output.redact(line, self.launch.token if self.launch else "")
        self.log.append(text)
        self.emit("line", text)

    def stop(self):
        """Ask the server to end; `changed` follows when it has."""
        self._restart = False
        self._terminate()

    def restart(self):
        if self._process is None:
            self.start()
            return
        self._restart = True
        self._terminate()

    def stop_now(self):
        """End the server without waiting, when the app quits."""
        if self._process is not None:
            self._stopping = True
            self._process.force_exit()

    def _terminate(self):
        if self._process is None:
            return
        self._stopping = True
        self._process.send_signal(signal.SIGTERM)
        GLib.timeout_add(_KILL_AFTER_MS, self._kill, self._run)

    def _kill(self, run):
        if run == self._run and self._process is not None:
            self._process.force_exit()
        return GLib.SOURCE_REMOVE

    def _read(self, stream, run, pending=b""):
        stream.read_bytes_async(4096, GLib.PRIORITY_DEFAULT, None, self._on_read, run, pending)

    def _on_read(self, stream, result, run, pending):
        try:
            chunk = stream.read_bytes_finish(result).get_data()
        except GLib.Error:
            chunk = b""
        # An empty read is the end of the output: the process has exited.
        if chunk:
            *lines, pending = (pending + chunk).split(b"\n")
        else:
            lines, pending = ([pending] if pending else []), b""
        for line in lines:
            self._add_line(line.decode("utf-8", "replace"))
        if chunk:
            self._read(stream, run, pending)

    def _poll_readiness(self, run, attempts_left):
        if run != self._run or self.state is not State.STARTING:
            return

        def answered(readiness, _error):
            if run != self._run or self.state is not State.STARTING:
                return
            if readiness is Readiness.READY:
                self._set(State.RUNNING, "")
            elif readiness is Readiness.FOREIGN:
                self.note(f"Port {self.launch.port} is used by another program")
                self._process.force_exit()
            elif attempts_left <= 1:
                seconds = _READY_ATTEMPTS * _READY_INTERVAL_MS // 1000
                self.note(f"The server did not answer within {seconds} seconds")
                self._process.force_exit()
            else:
                GLib.timeout_add(
                    _READY_INTERVAL_MS, self._poll_again, run, attempts_left - 1
                )

        tasks.run(client.readiness, answered, self.launch.port, self.launch.token)

    def _poll_again(self, run, attempts_left):
        self._poll_readiness(run, attempts_left)
        return GLib.SOURCE_REMOVE

    def _on_exit(self, process, result, run):
        try:
            process.wait_finish(result)
        except GLib.Error:
            pass
        if run != self._run:
            return
        self._process = None
        if self._stopping:
            self._set(State.STOPPED, "")
            if self._restart:
                self._restart = False
                self.start()
            return
        if process.get_if_exited():
            self.note(f"The server ended with exit code {process.get_exit_status()}")
        else:
            self.note(f"The server was ended by signal {process.get_term_sig()}")
        started = self.state is State.RUNNING
        self._set(State.FAILED, STOPPED_BY_ITSELF if started else START_FAILED)

    def _set(self, state, error):
        self.state = state
        self.error = error
        self.emit("changed")
