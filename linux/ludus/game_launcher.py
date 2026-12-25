"""Open the game in the browser through a one-time pairing link. The web
app pairs by itself with a server on this device and skips the link when
the browser already holds a key the server accepts, so the app does not
need to remember which browser it paired."""
from gi.repository import Gtk
from phosh_toolkit import tasks

from ludus import GAME_URL
from ludus.i18n import _
from ludus.server import client, links


def open_game(window, launch, failed):
    """Open the web app for the running server `launch`; `failed(text)`
    is called when the link could not be made or opened."""

    def launched(launcher, result):
        try:
            launcher.launch_finish(result)
        except Exception as error:  # GLib.Error: no browser, cancelled
            failed(_("Could not open the browser: {error}").format(error=error))

    def got_code(code, error):
        if error is not None:
            failed(_("The server gave no pairing link"))
            return
        uri = links.pairing_url(GAME_URL, launch.port, code)
        Gtk.UriLauncher.new(uri).launch(window, None, launched)

    tasks.run(client.pairing_code, got_code, launch.port, launch.token)
