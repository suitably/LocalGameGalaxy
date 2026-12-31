"""The German catalogue holds every marked text and the app shows it."""
import re
import shutil
import subprocess
from pathlib import Path

import pytest

from ludus import i18n
from ludus.downloads import summary_text
from ludus.server.client import Job

ROOT = Path(__file__).resolve().parents[1]
PO = ROOT / "po"

pytestmark = pytest.mark.skipif(shutil.which("msgfmt") is None, reason="gettext not installed")


@pytest.fixture
def german(tmp_path):
    messages = tmp_path / "de" / "LC_MESSAGES"
    messages.mkdir(parents=True)
    subprocess.run(["msgfmt", "-c", "-o", messages / "ludus.mo", PO / "de.po"], check=True)
    i18n.use(str(tmp_path), ["de_DE.UTF-8"])
    yield
    i18n.use(str(tmp_path), ["C"])


def test_every_marked_text_has_a_german_one(tmp_path):
    """Release notes in the metainfo stay English, so they are cut out."""
    metainfo = tmp_path / "app.metainfo.xml"
    source = (ROOT / "data" / "de.nexumia.Ludus.metainfo.xml").read_text()
    metainfo.write_text(re.sub(r"<releases>.*</releases>", "", source, flags=re.S))
    files = [
        str(metainfo) if name.endswith(".metainfo.xml") else name
        for name in (PO / "POTFILES.in").read_text().split()
    ]
    template = tmp_path / "ludus.pot"
    subprocess.run(
        ["xgettext", "--from-code=UTF-8", "--keyword=_", "--keyword=N_",
         "--keyword=ngettext:1,2", "-o", template, *files],
        cwd=ROOT, check=True,
    )
    merged = subprocess.run(
        ["msgcmp", PO / "de.po", template], capture_output=True, text=True
    )
    assert merged.returncode == 0, merged.stderr


def test_every_module_with_texts_is_listed():
    listed = (PO / "POTFILES.in").read_text().split()
    marked = [
        path.relative_to(ROOT).as_posix()
        for path in (ROOT / "ludus").rglob("*.py")
        if path.name != "i18n.py" and re.search(r"\b(_|N_|ngettext)\(", path.read_text())
    ]
    assert not set(marked) - set(listed)


def test_a_translation_keeps_the_placeholders():
    text = (PO / "de.po").read_text()
    for entry in text.split("\n\n")[1:]:
        ids = set(re.findall(r'^msgid(?:_plural)? ".*?(\{\w+\})', entry, re.M))
        for translated in re.findall(r'^msgstr(?:\[\d\])? (".*")$', entry, re.M):
            assert ids <= set(re.findall(r"\{\w+\}", translated)), entry


def test_a_piece_of_music_is_called_song_as_in_the_web_app():
    """The word list both apps follow: docs/tech/i18n-strategy.md §7."""
    translated = re.findall(r'^msgstr(?:\[\d\])? "(.*)"$', (PO / "de.po").read_text(), re.M)
    assert [text for text in translated if re.search(r"\bLied", text)] == []


def test_download_counts_are_translated_with_their_plural(german):
    one = Job("1", "", "", "running", 0, "")
    waiting = Job("2", "", "", "pending", 0, "")
    assert summary_text([one, waiting, waiting]) == "1 läuft, 2 warten"
    assert summary_text([one, one]) == "2 laufen"
    assert summary_text([]) == "Keine Downloads"


def test_the_states_of_a_copied_item_differ_in_german(german):
    from ludus import share

    states = ("pending", "running", "done", "present", "error", "cancelled")
    assert len({share.status_label(state) for state in states}) == len(states)


def test_the_toolkit_follows_the_app_and_english_stays_without_a_catalogue(german, tmp_path):
    from phosh_toolkit.i18n import _ as toolkit_text

    assert toolkit_text("Style") == "Stil"
    i18n.use(str(tmp_path), ["fr_FR.UTF-8"])
    assert toolkit_text("Style") == "Style"
    assert i18n._("Open Game") == "Open Game"
    assert i18n._("") == ""


def test_the_window_shows_german_texts(german, tmp_path, monkeypatch):
    gi = pytest.importorskip("gi")
    gi.require_version("Gtk", "4.0")
    gi.require_version("Adw", "1")
    from gi.repository import Adw, Gdk

    if Gdk.Display.get_default() is None:
        pytest.skip("no display")
    monkeypatch.setenv("XDG_CONFIG_HOME", str(tmp_path))
    Adw.init()
    from ludus.server.command import ServerNotFound
    from ludus.server.supervisor import Supervisor
    from ludus.window import Window

    def fail():
        raise ServerNotFound("node", "Node.js is not installed")

    supervisor = Supervisor(fail)
    window = Window(None, supervisor)
    supervisor.start()

    assert window._open.get_label() == "Spiel öffnen"
    assert window._headline.title == "Angehalten"
    assert window._banner.get_title() == "Der Server konnte nicht starten"
    assert window._downloads.get_subtitle() == "Der Server läuft nicht"


def test_the_restart_question_is_german(german, monkeypatch):
    gi = pytest.importorskip("gi")
    gi.require_version("Adw", "1")
    from gi.repository import Adw

    shown = []
    monkeypatch.setattr(Adw.AlertDialog, "present", lambda dialog, _parent: shown.append(dialog))
    from ludus.restart_dialog import ask_restart

    ask_restart(None, True, lambda: None)

    assert shown[0].get_heading() == "Server jetzt neu starten?"
    assert shown[0].get_body() == (
        "Verbundene Geräte werden kurz getrennt. Laufende Downloads werden abgebrochen."
    )
    assert shown[0].get_response_label("later") == "Später"
