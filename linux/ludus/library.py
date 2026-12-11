"""Where the songs live: the chosen folder, by default in the user's
music folder."""
from pathlib import Path

from gi.repository import GLib

from ludus.settings_file import load_string, save_string

_KEY = ("library", "music-dir")
FOLDER_NAME = "Party Games"


def default_dir():
    music = GLib.get_user_special_dir(GLib.UserDirectory.DIRECTORY_MUSIC)
    return Path(music or Path.home() / "Music") / FOLDER_NAME


def music_dir():
    stored = load_string(*_KEY)
    return Path(stored) if stored else default_dir()


def set_music_dir(path):
    save_string(*_KEY, str(path))
