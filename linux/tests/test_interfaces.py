"""Which address the app shows to the other devices in the room."""
import pytest

from ludus.server import interfaces, links
from ludus.server.interfaces import ETHERNET, OTHER, REMOTE, WIFI, Interface, choose

HOTSPOT = Interface("wlan0", WIFI, "10.42.0.1")
HOME_WIFI = Interface("wlan0", WIFI, "192.168.1.7")
CABLE = Interface("eth0", ETHERNET, "192.168.1.9")
CARRIER = Interface("rmnet_data0", REMOTE, "100.72.3.4")
# Many carriers hand out addresses that look like a home network's.
CARRIER_PRIVATE = Interface("rmnet_data0", REMOTE, "10.120.3.4")
WAYDROID = Interface("waydroid0", OTHER, "192.168.240.1")


@pytest.mark.parametrize(
    "found, default, shown",
    [
        pytest.param([HOTSPOT], "", "10.42.0.1", id="hotspot only"),
        pytest.param([CARRIER, HOTSPOT], CARRIER.address, "10.42.0.1", id="hotspot, mobile data"),
        pytest.param(
            [CARRIER_PRIVATE, HOTSPOT],
            CARRIER_PRIVATE.address,
            "10.42.0.1",
            id="hotspot, mobile data with a private address",
        ),
        pytest.param([CARRIER, HOME_WIFI], CARRIER.address, "192.168.1.7", id="Wi-Fi, mobile data"),
        pytest.param([HOME_WIFI], HOME_WIFI.address, "192.168.1.7", id="Wi-Fi"),
        pytest.param(
            [HOME_WIFI, Interface("ap0", WIFI, "10.42.0.1")],
            HOME_WIFI.address,
            "10.42.0.1",
            id="hotspot next to a Wi-Fi",
        ),
        pytest.param(
            [Interface("usb0", ETHERNET, "172.16.42.1"), CABLE],
            CABLE.address,
            "192.168.1.9",
            id="two cables: the one with the default route",
        ),
        pytest.param([WAYDROID, HOME_WIFI], HOME_WIFI.address, "192.168.1.7", id="Waydroid"),
        pytest.param([WAYDROID], "", "", id="offline with Waydroid"),
        pytest.param([CARRIER], CARRIER.address, "", id="mobile data only"),
        pytest.param([], "", "", id="offline"),
        pytest.param(
            [Interface("wlan0", WIFI, "141.20.1.7")], "141.20.1.7", "141.20.1.7", id="public Wi-Fi address"
        ),
        pytest.param(
            [Interface("br0", OTHER, "192.168.1.9")], "192.168.1.9", "192.168.1.9", id="bridged desktop"
        ),
        pytest.param([], "192.168.1.7", "192.168.1.7", id="interfaces not readable"),
    ],
)
def test_the_address_guests_can_reach(found, default, shown):
    assert choose(found, default) == shown


@pytest.mark.parametrize(
    "files, device, kind",
    [
        ({"type": "1", "uevent": "DEVTYPE=wlan\nINTERFACE=wlan0"}, True, WIFI),
        ({"type": "1", "uevent": "INTERFACE=eth0"}, True, ETHERNET),
        ({"type": "1", "uevent": "DEVTYPE=bridge\nINTERFACE=waydroid0"}, False, OTHER),
        ({"type": "1", "uevent": "DEVTYPE=wwan\nINTERFACE=wwan0"}, True, REMOTE),
        ({"type": "519", "uevent": "INTERFACE=rmnet_data0"}, False, REMOTE),
        ({"type": "65534", "uevent": "INTERFACE=tun0"}, False, REMOTE),
        ({}, False, OTHER),
    ],
)
def test_the_kind_comes_from_sysfs(tmp_path, files, device, kind):
    for name, text in files.items():
        (tmp_path / name).write_text(text + "\n")
    if device:
        (tmp_path / "device").mkdir()
    assert interfaces.kind(tmp_path) == kind


def _fake_system(tmp_path, monkeypatch, states):
    """Wi-Fi interfaces with these operstates and the addresses 10.0.0.<n>."""
    addresses = {}
    for number, (name, state) in enumerate(states.items(), 1):
        folder = tmp_path / name
        folder.mkdir()
        (folder / "operstate").write_text(state + "\n")
        (folder / "uevent").write_text("DEVTYPE=wlan\n")
        addresses[name] = f"10.0.0.{number}"
    monkeypatch.setattr(interfaces.socket, "if_nameindex", lambda: list(enumerate(addresses, 1)))
    monkeypatch.setattr(interfaces, "_address", addresses.get)


def test_an_interface_that_is_down_is_left_out(tmp_path, monkeypatch):
    _fake_system(tmp_path, monkeypatch, {"wlan0": "down", "wlan1": "up", "wlan2": "unknown"})
    assert [i.name for i in interfaces.read(tmp_path)] == ["wlan1", "wlan2"]


def test_the_real_interfaces_have_no_loopback():
    assert all(not i.address.startswith("127.") for i in interfaces.read())


def test_the_hotspot_wins_over_the_default_route(monkeypatch):
    monkeypatch.setattr(interfaces, "read", lambda: [CARRIER, HOTSPOT])
    monkeypatch.setattr(links, "_default_route_address", lambda: CARRIER.address)
    assert links.lan_url(3000) == "http://10.42.0.1:3000"
