"""Where the songs live: the chosen folder, by default in the user's
music folder."""
import shutil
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


def free_space(path):
    """Bytes free for the folder `path`, None when it does not exist."""
    try:
        return shutil.disk_usage(path).free if Path(path).is_dir() else None
    except OSError:
        return None


def set_music_dir(path):
    save_string(*_KEY, str(path))
