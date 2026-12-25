"""The question before a restart of the server: the phones and TVs of the
party lose it for a moment, and that cannot be undone."""
from gi.repository import Adw

from ludus.i18n import N_, _

_BODY = N_("Connected devices are disconnected for a moment.")
_DOWNLOADS = N_("Running downloads are interrupted.")


def ask_restart(parent, downloading, restart):
    """Ask over `parent`; `restart()` is called only for "Restart Now".
    `downloading` says whether a restart would interrupt a download."""
    body = f"{_(_BODY)} {_(_DOWNLOADS)}" if downloading else _(_BODY)
    dialog = Adw.AlertDialog(heading=_("Restart the Server Now?"), body=body)
    dialog.add_response("later", _("Later"))
    dialog.add_response("restart", _("Restart Now"))
    dialog.set_response_appearance("restart", Adw.ResponseAppearance.SUGGESTED)
    dialog.set_default_response("later")
    dialog.set_close_response("later")
    dialog.connect("response::restart", lambda *_: restart())
    dialog.present(parent)
