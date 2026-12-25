"""The app's texts in the system's language: gettext, domain "ludus",
catalogues in po/. English without a catalogue, also when the app runs
from the source tree, where none is compiled. No GTK here.

The server log stays English: it is what the server prints, and it goes
into problem reports."""
import gettext

from phosh_toolkit import i18n as toolkit_i18n

from ludus import LOCALEDIR

DOMAIN = "ludus"
_texts = gettext.NullTranslations()


def use(localedir, languages=None):
    """Load the catalogue of `languages` (None: $LANGUAGE, $LC_ALL,
    $LC_MESSAGES, $LANG) from `localedir`, and show the toolkit's own
    texts in the same language."""
    global _texts
    _texts = gettext.translation(DOMAIN, localedir or None, languages, fallback=True)
    toolkit_i18n.use(_texts.info().get("language", ""))


def _(text):
    # gettext answers "" with the catalogue's header.
    return _texts.gettext(text) if text else ""


def ngettext(one, many, number):
    return _texts.ngettext(one, many, number)


def N_(text):
    """Marks a module constant for the catalogues; _() translates it where
    it is shown."""
    return text


use(LOCALEDIR)
