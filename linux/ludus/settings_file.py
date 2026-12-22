"""The app's own settings: one key file in the config directory."""
from gi.repository import GLib
from phosh_toolkit.settings import app_dir

from ludus import APP_ID, demo


def _path():
    return app_dir("config", APP_ID) / "settings.ini"


def _load():
    keys = GLib.KeyFile()
    try:
        keys.load_from_file(str(_path()), GLib.KeyFileFlags.NONE)
    except GLib.Error:
        pass  # no file yet, or unreadable: defaults
    return keys


def load_string(group, key, default=""):
    try:
        return _load().get_string(group, key)
    except GLib.Error:
        return default


def load_bool(group, key, default=False):
    try:
        return _load().get_boolean(group, key)
    except GLib.Error:
        return default


def _save(change):
    if demo.active():
        return  # the screenshots must not change the user's settings
    keys = _load()
    change(keys)
    _path().parent.mkdir(parents=True, exist_ok=True)
    keys.save_to_file(str(_path()))


def save_string(group, key, value):
    _save(lambda keys: keys.set_string(group, key, value))


def save_bool(group, key, value):
    _save(lambda keys: keys.set_boolean(group, key, value))
