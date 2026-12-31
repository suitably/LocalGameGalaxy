"""The note before the first share or copy: passing recordings on is the
user's responsibility (ADR-0015 decision 4). Asked once; confirming is
remembered, cancelling is not."""
from gi.repository import Adw

from ludus.i18n import N_, _
from ludus.settings_file import load_string, save_string

_SEEN = ("share", "note_seen")
_BODY = N_(
    "Only what you choose is copied. Recordings, videos and song texts are often protected "
    "by copyright. Whether you may pass them on or copy them is your responsibility."
)


def guard(parent, action):
    """`action()` at once when the note was confirmed before, else after it
    is confirmed now."""
    if load_string(*_SEEN) == "1":
        action()
        return
    dialog = Adw.AlertDialog(heading=_("Your Responsibility"), body=_(_BODY))
    dialog.add_response("cancel", _("Cancel"))
    dialog.add_response("understood", _("Understood"))
    dialog.set_response_appearance("understood", Adw.ResponseAppearance.SUGGESTED)
    dialog.set_default_response("cancel")
    dialog.set_close_response("cancel")

    def confirmed(*_args):
        save_string(*_SEEN, "1")
        action()

    dialog.connect("response::understood", confirmed)
    dialog.present(parent)
