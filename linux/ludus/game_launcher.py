"""Open the game in the browser: the first time through a one-time
pairing link, so the browser gets its own API key for the server."""
from gi.repository import Gtk
from phosh_toolkit import tasks

from ludus import GAME_URL
from ludus.server import client, links
from ludus.settings_file import load_bool, save_bool

_PAIRED_KEY = ("browser", "paired")


def is_paired():
    return load_bool(*_PAIRED_KEY)


def forget_pairing():
    save_bool(*_PAIRED_KEY, False)


def open_game(window, launch, failed):
    """Open the web app for the running server `launch`; `failed(text)`
    is called when the link could not be made or opened."""

    def launch_uri(uri, then=None):
        def launched(launcher, result):
            try:
                launcher.launch_finish(result)
            except Exception as error:  # GLib.Error: no browser, cancelled
                failed(f"Could not open the browser: {error}")
                return
            if then:
                then()

        Gtk.UriLauncher.new(uri).launch(window, None, launched)

    if is_paired():
        launch_uri(GAME_URL)
        return

    def got_code(code, error):
        if error is not None:
            failed("The server gave no pairing link")
            return
        launch_uri(
            links.pairing_url(GAME_URL, launch.port, code),
            lambda: save_bool(*_PAIRED_KEY, True),
        )

    tasks.run(client.pairing_code, got_code, launch.port, launch.token)
