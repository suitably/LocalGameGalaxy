"""The two sharing pages against the stand-in server (needs a display)."""
import gi
import pytest

gi.require_version("Gtk", "4.0")
gi.require_version("Adw", "1")
from gi.repository import Adw, Gdk  # noqa: E402
from test_supervisor import make_supervisor, run_until, spin_until  # noqa: E402

from ludus.server.supervisor import State  # noqa: E402

pytestmark = pytest.mark.skipif(Gdk.Display.get_default() is None, reason="no display")


@pytest.fixture
def running(tmp_path, monkeypatch):
    monkeypatch.setenv("XDG_CONFIG_HOME", str(tmp_path))
    shown = []
    monkeypatch.setattr(Adw.AlertDialog, "present", lambda dialog, _parent: shown.append(dialog))
    Adw.init()
    from ludus.window import Window

    supervisor = make_supervisor(tmp_path)
    window = Window(None, supervisor)
    window.present()
    supervisor.start()
    run_until(supervisor, {State.RUNNING, State.FAILED})
    yield window, supervisor, shown
    supervisor.stop_now()
    window.destroy()


def test_the_rows_work_only_while_the_server_runs(running):
    window, supervisor, _shown = running
    share_row, get_row = window._share.rows
    assert share_row.get_sensitive() and get_row.get_sensitive()

    supervisor.stop()
    run_until(supervisor, {State.STOPPED})

    assert not share_row.get_sensitive() and not get_row.get_sensitive()
    assert get_row.get_subtitle() == "The server is not running"


def test_sharing_asks_once_then_shows_the_code_and_closes(running):
    window, supervisor, shown = running
    window._share.share.emit("activated")
    page = window._navigation.get_visible_page()
    spin_until(lambda: page.stack.get_visible_child() is page.content)
    assert page.open_button.get_visible() and not page.stop_button.get_visible()

    page.open_button.emit("clicked")
    assert shown[0].get_heading() == "Your Responsibility"
    assert not page.session.busy  # nothing before the answer
    shown[0].emit("response::understood", "understood")
    spin_until(lambda: page.code.get_subtitle() == "c0ff ee00 c0ff ee00 c0ff ee00")
    assert page.address.get_subtitle() == "192.168.1.20:3000"
    assert page.code.get_title() == "Code (valid for 10 minutes)"
    assert page.state.get_subtitle() == "Sharing ends in 120 minutes"
    assert page.stop_button.get_visible()

    page.stop_button.emit("clicked")
    spin_until(lambda: page.open_button.get_visible())
    page.open_button.emit("clicked")
    assert len(shown) == 1  # remembered

    supervisor.stop()
    run_until(supervisor, {State.STOPPED})
    assert page.status.get_title() == "Server Not Running"
    assert not page.session.code and not page.session.polling


def test_songs_are_chosen_copied_and_the_result_shown(running):
    window, _supervisor, shown = running
    window._share.get.emit("activated")
    page = window._navigation.get_visible_page()
    spin_until(lambda: page.stack.get_visible_child() is page.connect_view)
    assert not page.connect_button.get_sensitive()

    page.address.set_text("192.168.1.30:3000")
    page.code.set_text("wrong")
    page.connect_button.emit("clicked")
    spin_until(lambda: page.banner.get_revealed())
    assert page.banner.get_title().startswith("The code is wrong")

    page.code.set_text("C0 DE")
    page.connect_button.emit("clicked")
    spin_until(lambda: len(page.items.rows) == 2)
    assert not page.banner.get_revealed()
    assert page.code.get_text() == ""
    first, second = page.items.rows
    assert first.get_title() == "ABBA – Waterloo"
    assert first.get_subtitle() == "Song · 4.0\xa0MB"
    assert second.get_subtitle().endswith("Folder exists")
    assert not page.copy_button.get_sensitive()

    page.all_button.emit("clicked")
    assert page.copy_button.get_label() == "Copy 2 Items (10.0\xa0MB)"
    page.copy_button.emit("clicked")
    shown[0].emit("response::understood", "understood")
    spin_until(lambda: page.cancel_button.get_visible())
    assert window._share.copying and window._share.get.get_subtitle() == "Copying…"

    spin_until(lambda: not window._share.copying)
    assert page.summary.get_label() == "1 copied, 1 failed"
    assert page.items.rows[1].get_subtitle().endswith("“song.mp3” arrived damaged")

    page.disconnect_button.emit("clicked")
    spin_until(lambda: page.stack.get_visible_child() is page.connect_view)


def test_a_device_is_remembered_and_revoked_after_asking(running):
    window, _supervisor, shown = running
    window._share.share.emit("activated")
    page = window._navigation.get_visible_page()
    spin_until(lambda: len(page.devices.rows) == 1)
    assert page.devices.rows[0].get_title() == "Laptop"
    assert page.devices.rows[0].get_subtitle().endswith("Not used yet")

    page.remember.set_active(True)
    page.open_button.emit("clicked")
    shown[0].emit("response::understood", "understood")
    spin_until(lambda: page.session.status and page.session.status.remember)

    page.devices.buttons[0].emit("clicked")
    assert shown[1].get_heading() == "Revoke Access?"
    assert len(page.session.devices) == 1  # nothing before the answer
    shown[1].emit("response::remove", "remove")
    spin_until(lambda: not page.devices.get_visible())


def test_the_remember_switch_is_off_again_after_a_server_restart(running):
    window, supervisor, _shown = running
    window._share.share.emit("activated")
    page = window._navigation.get_visible_page()
    spin_until(lambda: page.stack.get_visible_child() is page.content)
    page.remember.set_active(True)

    supervisor.stop()
    run_until(supervisor, {State.STOPPED})
    supervisor.start()
    run_until(supervisor, {State.RUNNING, State.FAILED})
    spin_until(lambda: page.stack.get_visible_child() is page.content)
    assert not page.remember.get_active() and not page.session.remember


def test_a_remembered_host_connects_without_a_code_and_is_forgotten(running):
    window, _supervisor, shown = running
    window._share.get.emit("activated")
    page = window._navigation.get_visible_page()
    spin_until(lambda: len(page.hosts.rows) == 1)
    switch = page.hosts.switches["h1"]
    assert switch.get_active()
    switch.set_active(False)
    spin_until(lambda: page.session.hosts[0].show_songs is False)
    assert not page.hosts.switches["h1"].get_active()

    page.address.set_text("192.168.1.99")

    page.hosts.rows[0].emit("activated")
    spin_until(lambda: len(page.items.rows) == 2)
    assert page.address.get_text() == ""  # not used for the next host
    page.disconnect_button.emit("clicked")
    spin_until(lambda: page.stack.get_visible_child() is page.connect_view)

    page.hosts.buttons[0].emit("clicked")
    shown[0].emit("response::remove", "remove")
    spin_until(lambda: not page.hosts.get_visible())


def test_a_host_without_a_fingerprint_asks_to_be_paired_again(running):
    from ludus import share_devices

    window, _supervisor, _shown = running
    window._share.get.emit("activated")
    page = window._navigation.get_visible_page()
    spin_until(lambda: len(page.hosts.rows) == 1)
    old = share_devices.Device(
        "h1", "Desktop", "192.168.1.30:47801", 0, 0, "none", away=True
    )

    page.session.hosts = (old,)
    page.hosts.show_devices((old,))

    subtitle = page.hosts.rows[0].get_subtitle()
    assert "Needs pairing again" in subtitle and "Away" in subtitle
    page.hosts.rows[0].emit("activated")
    assert page.session.busy is False  # no attempt to connect


def test_a_host_is_used_only_after_its_check_code_is_confirmed_here(running):
    from ludus import share_devices

    window, _supervisor, shown = running
    window._share.get.emit("activated")
    page = window._navigation.get_visible_page()
    spin_until(lambda: len(page.hosts.rows) == 1)
    assert not page.remember.get_active()  # remembering is a choice
    waiting = share_devices.Device(
        "h1", "Desktop", "192.168.1.30:47801", 0, 0, "pending", "AAAA-BBBB-CCCC"
    )

    page.session.hosts = (waiting,)
    page.hosts.show_devices((waiting,))
    assert shown[0].get_default_response() == "mismatch"
    page.hosts.rows[0].emit("activated")
    assert page.session.busy is False  # no attempt to connect
    assert len(shown) == 2  # asked again instead

    shown[1].emit("response::match", "match")
    spin_until(lambda: not page.session.busy)


def test_a_row_names_the_files_that_were_left_out(running):
    from ludus import share
    from ludus.share_items import ItemRow

    row = ItemRow(share.Item("song", "a", "Halo", "", 10, True), lambda *_: None)
    job = share.CopyItem("song", "a", "", "done", 10, 10, "", ("a & b.txt", "c.mp3"))
    row.update(False, job, False)
    assert row.get_subtitle().endswith("Copied\nKept yours, they differ: a & b.txt, c.mp3")


def test_a_list_that_could_not_be_read_is_asked_for_again(running):
    """The code is used up, so the user could not simply connect again."""
    window, _supervisor, _shown = running
    window._share.get.emit("activated")
    page = window._navigation.get_visible_page()
    spin_until(lambda: page.stack.get_visible_child() is page.connect_view)
    page.address.set_text("flaky:3000")
    page.code.set_text("c0de")
    page.connect_button.emit("clicked")

    spin_until(lambda: page.banner.get_revealed())
    assert page.banner.get_title().startswith("The other device did not answer")
    assert not page.items.empty.get_visible()  # not "shares nothing"

    spin_until(lambda: len(page.items.rows) == 2)
    assert not page.banner.get_revealed()


def test_a_share_opened_elsewhere_does_not_show_the_old_code(running):
    from ludus.server import share_client

    window, supervisor, _shown = running
    window._share.share.emit("activated")
    page = window._navigation.get_visible_page()
    page.session.open()
    spin_until(lambda: page.session.code)

    share_client.open_share(supervisor.launch.port, supervisor.launch.token)
    page.session.refresh()

    spin_until(lambda: not page.session.code)
    assert not page.enter.get_visible()
    assert page.state.get_title() == "Waiting for the other device"


def test_a_pairing_asks_for_the_check_code_and_defaults_to_no(running):
    from ludus import share_devices

    window, _supervisor, shown = running
    window._share.share.emit("activated")
    page = window._navigation.get_visible_page()
    spin_until(lambda: len(page.devices.rows) == 1)
    waiting = share_devices.Device(
        "g1", "Laptop", "", 0, 0, "pending", "AAAA-BBBB-CCCC"
    )

    page.devices.show_devices((waiting,))
    assert shown[0].get_heading() == "Compare the Check Code"
    assert shown[0].get_extra_child().get_label() == "AAAA-BBBB-CCCC"
    assert shown[0].get_default_response() == "mismatch"
    assert page.devices.rows[0].get_subtitle().endswith("Waiting for the check code")
    page.devices.show_devices((waiting,))
    assert len(shown) == 1  # asked once by itself

    shown[0].emit("response::match", "match")
    spin_until(lambda: not page.session.busy and len(page.session.devices) == 1)


def test_separated_versions_are_listed_apart_and_fetched_on_request(running):
    window, _supervisor, shown = running
    window._share.get.emit("activated")
    page = window._navigation.get_visible_page()
    spin_until(lambda: page.stack.get_visible_child() is page.connect_view)
    page.address.set_text("192.168.1.30:3000")
    page.code.set_text("c0de")
    page.connect_button.emit("clicked")

    spin_until(lambda: page.stems.get_visible())
    assert page.stems.heading.get_label() == "Separated Versions of Songs You Have (2)"
    assert [row.get_title() for row in page.stems.same.rows] == ["ABBA – Waterloo"]
    assert [row.get_title() for row in page.stems.different.rows] == ["Beyoncé – Halo"]
    assert page.stems.all_button.get_label() == "Add to 1 Song (1.0\xa0MB)"
    assert not page.session.running  # nothing is fetched unasked

    page.stems.different.buttons[0].emit("clicked")
    assert shown[0].get_heading() == "Take Their Version?"
    assert not page.session.busy
    shown[0].emit("response::take", "take")
    assert shown[1].get_heading() == "Your Responsibility"
    shown[1].emit("response::understood", "understood")
    spin_until(lambda: window._share.copying)
    assert not page.stems.all_button.get_sensitive()

    spin_until(lambda: not window._share.copying)
    spin_until(lambda: page.stems.all_button.get_sensitive())
    page.stems.all_button.emit("clicked")
    spin_until(lambda: window._share.copying)


def test_a_host_on_the_network_fills_in_its_address(running):
    window, _supervisor, _shown = running
    window._share.get.emit("activated")
    page = window._navigation.get_visible_page()
    spin_until(lambda: page.found.rows)
    row = page.found.rows[0]
    # what a stranger announces is text, not markup
    assert row.get_title() == "<b>Desktop</b>" and not row.get_use_markup()
    assert row.get_subtitle() == "192.168.1.30:3000 · Paired"

    row.emit("activated")

    assert page.address.get_text() == "192.168.1.30:3000"


def test_the_announcement_can_be_turned_off(running):
    window, _supervisor, _shown = running
    window._share.share.emit("activated")
    page = window._navigation.get_visible_page()
    spin_until(lambda: page.announce.get_active())

    page.announce.set_active(False)
    spin_until(lambda: not page.session.busy and not page.session.network.announce)

    assert not page.announce.get_active()


def test_their_lyrics_are_taken_only_on_request(running):
    window, _supervisor, shown = running
    window._share.get.emit("activated")
    page = window._navigation.get_visible_page()
    spin_until(lambda: page.stack.get_visible_child() is page.connect_view)
    page.address.set_text("lyrics.local:3000")
    page.code.set_text("c0de")
    page.connect_button.emit("clicked")

    spin_until(lambda: page.lyrics.all_button.get_visible() and page.items.rows)
    row = page.items.rows[0]
    assert row.item.item_id == "s1" and row.take_button.get_visible()
    assert "AI-synced on Desktop" in row.get_subtitle()
    assert not any(other.take_button.get_visible() for other in page.items.rows[1:])
    assert page.lyrics.all_button.get_child().get_label() == "Take AI-Synced Lyrics for 1 Song"
    assert not page.session.running  # nothing is taken unasked

    row.take_button.emit("clicked")
    shown[0].emit("response::understood", "understood")
    spin_until(lambda: window._share.copying)
    assert not page.lyrics.all_button.get_sensitive()
    spin_until(lambda: not window._share.copying)
    spin_until(lambda: page.lyrics.all_button.get_sensitive())
    page.lyrics.all_button.emit("clicked")
    spin_until(lambda: window._share.copying)
