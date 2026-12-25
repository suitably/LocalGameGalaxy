"""The question before a restart of the server: the phones and TVs of the
party lose it for a moment, and that cannot be undone."""
from gi.repository import Adw

_BODY = "Connected devices are disconnected for a moment."
_DOWNLOADS = "Running downloads are interrupted."


def ask_restart(parent, downloading, restart):
    """Ask over `parent`; `restart()` is called only for "Restart Now".
    `downloading` says whether a restart would interrupt a download."""
    body = f"{_BODY} {_DOWNLOADS}" if downloading else _BODY
    dialog = Adw.AlertDialog(heading="Restart the Server Now?", body=body)
    dialog.add_response("later", "Later")
    dialog.add_response("restart", "Restart Now")
    dialog.set_response_appearance("restart", Adw.ResponseAppearance.SUGGESTED)
    dialog.set_default_response("later")
    dialog.set_close_response("later")
    dialog.connect("response::restart", lambda *_: restart())
    dialog.present(parent)
