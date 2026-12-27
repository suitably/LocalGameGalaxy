"""The application: actions, the server's lifetime, the window."""
import logging
import signal
from pathlib import Path

import gi

gi.require_version("Gtk", "4.0")
gi.require_version("Adw", "1")
from gi.repository import Adw, Gdk, Gio, GLib, Gtk  # noqa: E402
from phosh_toolkit import feedback, http, style  # noqa: E402
from phosh_toolkit.settings import app_dir  # noqa: E402

from ludus import (  # noqa: E402
    APP_ID,
    NAME,
    NIGHTLY,
    REPO,
    REPO_URL,
    SERVER_ENTRY,
    SUPPORT_URL,
    USER_AGENT,
    VERSION_LABEL,
    demo,
    library,
)
from ludus.i18n import _  # noqa: E402
from ludus.preferences import STYLE_KEY, PreferencesDialog  # noqa: E402
from ludus.server import command  # noqa: E402
from ludus.settings_file import load_string  # noqa: E402
from ludus.window import Window  # noqa: E402


def make_launch():
    music = library.music_dir()
    music.mkdir(parents=True, exist_ok=True)
    return command.build(app_dir("data", APP_ID), music, installed=SERVER_ENTRY)


class Application(Adw.Application):
    def __init__(self):
        super().__init__(application_id=APP_ID, flags=Gio.ApplicationFlags.DEFAULT_FLAGS)
        self.supervisor = demo.supervisor(make_launch)
        for name, handler in (
            ("about", self._on_about),
            ("preferences", lambda *_: PreferencesDialog().present(self.props.active_window)),
            ("server-log", lambda *_: self._on_server_log()),
            ("quit", lambda *_: self.quit()),
        ):
            action = Gio.SimpleAction.new(name, None)
            action.connect("activate", handler)
            self.add_action(action)
        # app.report-problem: issue through the user's token or GitHub's
        # form (phosh-toolkit docs/feedback.md).
        feedback.install(
            self,
            repo=REPO,
            app_name=NAME,
            version=VERSION_LABEL,
            client=http.Client(USER_AGENT),
        )
        # Ended from outside (session logout, kill): quit through the main
        # loop, so do_shutdown stops the server instead of orphaning it.
        for number in (signal.SIGTERM, signal.SIGINT, signal.SIGHUP):
            GLib.unix_signal_add(GLib.PRIORITY_DEFAULT, number, self._on_signal)
        self.set_accels_for_action("app.quit", ["<Control>q"])
        self.set_accels_for_action("app.preferences", ["<Control>comma"])
        self.set_accels_for_action("app.server-log", ["<Control>l"])

    def do_startup(self):
        Adw.Application.do_startup(self)
        css = Gtk.CssProvider()
        css.load_from_path(str(Path(__file__).with_name("style.css")))
        Gtk.StyleContext.add_provider_for_display(
            Gdk.Display.get_default(), css, Gtk.STYLE_PROVIDER_PRIORITY_APPLICATION
        )
        style.apply(load_string(*STYLE_KEY, "system"))
        # Running from the source tree: the icon is not installed.
        icons = Path(__file__).resolve().parent.parent / "data" / "icons"
        if icons.is_dir():
            Gtk.IconTheme.get_for_display(Gdk.Display.get_default()).add_search_path(str(icons))

    def do_activate(self):
        window = self.props.active_window
        if window is None:
            window = Window(self, self.supervisor)
            if NIGHTLY:
                # libadwaita's striped header bar for development builds.
                window.add_css_class("devel")
            # The app is the host: the server runs while it is open.
            self.supervisor.start()
        window.present()

    def do_shutdown(self):
        self.supervisor.stop_now()
        Adw.Application.do_shutdown(self)

    def _on_server_log(self):
        if self.props.active_window is not None:
            self.props.active_window.show_log()

    def _on_signal(self):
        self.quit()
        return GLib.SOURCE_REMOVE

    def _on_about(self, *_args):
        dialog = Adw.AboutDialog(
            application_name=NAME,
            application_icon=APP_ID,
            version=VERSION_LABEL,
            developer_name="suitably",
            website=REPO_URL,
            issue_url=feedback.issue_url(REPO, VERSION_LABEL),
            license_type=Gtk.License.AGPL_3_0,
            comments=_("Host Nexumia party games and karaoke from this phone."),
        )
        dialog.add_link(_("Support Development"), SUPPORT_URL)
        dialog.present(self.props.active_window)


def main(argv):
    logging.basicConfig(level=logging.INFO)
    return Application().run(argv)
