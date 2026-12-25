"""Addresses the user opens or shares: the game in the browser, the
pairing link, the server's address in the local network."""
import socket
from urllib.parse import urlencode

from ludus.server import interfaces


def local_url(port):
    return f"http://localhost:{port}"


def pairing_url(game_url, port, code):
    """The web app's server settings with a one-time code; the browser
    trades the code for its own API key (server/src/core/pairing.ts)."""
    query = urlencode({"pair": local_url(port), "code": code})
    return f"{game_url.rstrip('/')}/settings/connectivity?{query}"


def lan_address():
    """The address other devices in the room can reach, or "" without one."""
    return interfaces.choose(interfaces.read(), _default_route_address())


def _default_route_address():
    """The source address of the default route, or "" without a route.
    Sends nothing: connecting a UDP socket only picks the route."""
    try:
        with socket.socket(socket.AF_INET, socket.SOCK_DGRAM) as probe:
            probe.connect(("192.0.2.1", 9))
            return probe.getsockname()[0]
    except OSError:
        return ""


def lan_url(port, address=None):
    address = lan_address() if address is None else address
    return f"http://{address}:{port}" if address else ""
