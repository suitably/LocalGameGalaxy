"""Ludus ("Party Games"): hosts Nexumia on a Phosh phone by running its
companion server (docs/tech/linux-host-app.md in the repository)."""

try:
    from ludus.config import APP_ID, BUILD_LABEL, LOCALEDIR, SERVER_ENTRY
except ImportError:  # run from the source tree, config.py is not built
    APP_ID = "de.nexumia.Ludus"
    BUILD_LABEL = ""
    LOCALEDIR = ""
    SERVER_ENTRY = ""
VERSION = "1.2.0"
# The nightly app is built from every push to main that changes it.
NIGHTLY = APP_ID.endswith(".Devel")
NAME = "Party Games (Nightly)" if NIGHTLY else "Party Games"
# About dialog, e.g. "<version> (main · 8534d2c)" for a nightly build.
VERSION_LABEL = f"{VERSION} ({BUILD_LABEL})" if BUILD_LABEL else VERSION
REPO = "suitably/LocalGameGalaxy"
REPO_URL = f"https://github.com/{REPO}"
# Voluntary support for development (phosh-toolkit docs/support.md).
SUPPORT_URL = "https://liberapay.com/suitably"
USER_AGENT = f"Ludus/{VERSION} (+{REPO_URL})"
# The web app the browser opens; it talks to the server on this phone.
GAME_URL = "https://games.nexumia.de"
