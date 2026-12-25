"""The headline of the main page: whether friends can play now. The widget
is phosh-toolkit's (docs/design.md, P1); the server states with their
looks and texts are here."""
from phosh_toolkit import headline

from ludus.server.supervisor import State

# State -> icon, its style class, heading, line.
_LOOKS = {
    State.RUNNING: (
        "object-select-symbolic", "success", "Ready to Play", "Open the game and invite your friends"
    ),
    State.STARTING: (
        "media-playback-start-symbolic", "dim-label", "Starting…", "This can take a moment"
    ),
    State.STOPPED: (
        "media-playback-stop-symbolic", "dim-label", "Stopped", "Run the server to play"
    ),
    State.FAILED: (
        "dialog-warning-symbolic", "warning", "Stopped", "The server log says why"
    ),
}


class Headline(headline.Headline):
    def __init__(self):
        super().__init__(icon_size=48)

    def show_state(self, state):
        self.set_state(*_LOOKS[state])
