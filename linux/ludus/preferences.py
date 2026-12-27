"""Preferences: the style (Follow System, Light, Dark)."""
from gi.repository import Adw
from phosh_toolkit.style import style_row

from ludus.i18n import _
from ludus.settings_file import load_string, save_string

# Group and key of the style in settings.ini.
STYLE_KEY = ("appearance", "style")


class PreferencesDialog(Adw.PreferencesDialog):
    def __init__(self):
        super().__init__(search_enabled=False)
        appearance = Adw.PreferencesGroup(title=_("Appearance"))
        appearance.add(
            style_row(load_string(*STYLE_KEY, "system"), lambda s: save_string(*STYLE_KEY, s))
        )
        page = Adw.PreferencesPage()
        page.add(appearance)
        self.add(page)
