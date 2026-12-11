import pytest


@pytest.fixture
def settings(tmp_path, monkeypatch):
    monkeypatch.setenv("XDG_CONFIG_HOME", str(tmp_path))
    from ludus import settings_file

    return settings_file


def test_defaults_without_a_file(settings):
    assert settings.load_string("a", "b", "x") == "x"
    assert settings.load_bool("a", "b") is False


def test_values_survive_and_do_not_overwrite_each_other(settings):
    settings.save_string("library", "music-dir", "/songs")
    settings.save_bool("browser", "paired", True)
    assert settings.load_string("library", "music-dir") == "/songs"
    assert settings.load_bool("browser", "paired") is True


def test_music_dir_defaults_to_the_music_folder(settings):
    from ludus import library

    assert library.music_dir().name == library.FOLDER_NAME
    library.set_music_dir("/songs")
    assert str(library.music_dir()) == "/songs"
