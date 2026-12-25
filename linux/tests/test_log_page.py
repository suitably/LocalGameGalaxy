"""The server log page shows the newest line and follows it (needs a display)."""
import gi
import pytest

gi.require_version("Gtk", "4.0")
gi.require_version("Adw", "1")
from gi.repository import Adw, Gdk, GLib  # noqa: E402
from test_supervisor import spin_until  # noqa: E402

from ludus.server.supervisor import LOG_LINES, Supervisor  # noqa: E402

pytestmark = pytest.mark.skipif(Gdk.Display.get_default() is None, reason="no display")


def _settle(milliseconds=150):
    """Let GTK draw a few frames, lay out all the text and scroll.

    On a busy machine that takes longer than any fixed time. The layout and
    the page's scroll are idle callbacks of a higher priority, so one of the
    lowest priority runs only when none of them is left."""
    done = []
    GLib.timeout_add(milliseconds, lambda: done.append("frames"))
    spin_until(lambda: done)
    GLib.idle_add(lambda: done.append("idle"), priority=GLib.PRIORITY_LOW)
    spin_until(lambda: "idle" in done)


def _shown_lines(page):
    """The first and the last line on screen, as text."""
    visible = page.view.get_visible_rect()
    lines = []
    for y in (visible.y, visible.y + visible.height - 1):
        start, _top = page.view.get_line_at_y(y)
        end = start.copy()
        if not end.ends_line():
            end.forward_to_line_end()
        lines.append(page.view.get_buffer().get_text(start, end, False))
    return lines


@pytest.fixture
def supervisor():
    return Supervisor(None)


@pytest.fixture
def open_page(supervisor):
    Adw.init()
    from ludus.log_page import LogPage

    windows = []

    def show():
        page = LogPage(supervisor)
        navigation = Adw.NavigationView()
        navigation.add(Adw.NavigationPage(title="Main", child=Adw.Bin()))
        window = Adw.Window(content=navigation, default_width=360, default_height=720)
        windows.append(window)
        window.present()
        navigation.push(page)
        spin_until(page.get_mapped)
        _settle(500)  # the push animation
        return page

    yield show
    for window in windows:
        window.destroy()


def _fill(supervisor, count=LOG_LINES):
    # Every third line wraps at phone width.
    for number in range(count):
        supervisor.note(f"line {number}" + " with a long tail of words" * (number % 3 == 0) * 4)


def test_the_page_opens_at_the_newest_line(supervisor, open_page):
    _fill(supervisor)
    supervisor.note("Node.js is not installed")
    page = open_page()
    assert _shown_lines(page)[1] == "[Party Games] Node.js is not installed"


def test_new_lines_are_followed_at_the_end(supervisor, open_page):
    _fill(supervisor)
    page = open_page()
    for number in range(3):
        supervisor.note(f"single {number}")
        _settle()
        assert _shown_lines(page)[1] == f"[Party Games] single {number}"
    _fill(supervisor, 80)  # many lines before the next frame
    supervisor.note("last of many")
    _settle()
    assert _shown_lines(page)[1] == "[Party Games] last of many"


def test_the_end_stays_on_screen_when_the_page_gets_smaller(supervisor, open_page):
    _fill(supervisor)
    page = open_page()
    height = page.view.get_height()
    page.get_root().set_default_size(360, 400)
    spin_until(lambda: page.view.get_height() < height)
    _settle()
    assert _shown_lines(page)[1] == f"[Party Games] line {LOG_LINES - 1}"


def test_a_short_log_is_followed_once_it_fills_the_page(supervisor, open_page):
    page = open_page()
    for number in range(60):
        supervisor.note(f"line {number}")
        _settle(20)
    _settle()
    assert _shown_lines(page)[1] == "[Party Games] line 59"


def test_new_lines_leave_a_reader_of_earlier_lines_in_place(supervisor, open_page):
    _fill(supervisor)
    page = open_page()
    adjustment = page.view.get_vadjustment()
    adjustment.set_value(adjustment.get_upper() / 2)
    _settle()
    before = _shown_lines(page)
    for number in range(30):  # the log is full: each one drops the oldest
        supervisor.note(f"new {number}")
        _settle(20)
    _settle()
    assert _shown_lines(page) == before

    adjustment.set_value(adjustment.get_upper())  # back at the end
    _settle()
    supervisor.note("followed again")
    _settle()
    assert _shown_lines(page)[1] == "[Party Games] followed again"


def test_the_page_keeps_as_many_lines_as_the_log(supervisor, open_page):
    _fill(supervisor, 10)
    page = open_page()
    _fill(supervisor, LOG_LINES + 40)
    buffer = page.view.get_buffer()
    text = buffer.get_text(*buffer.get_bounds(), False)
    assert text.split("\n") == list(supervisor.log)
    assert len(supervisor.log) == LOG_LINES
