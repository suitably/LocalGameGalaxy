"""This device's IPv4 addresses and which one the other devices in the
room can reach."""
import fcntl
import ipaddress
import socket
import struct
from collections import namedtuple
from pathlib import Path

# What an interface leads to, as far as the kernel says.
WIFI = "wifi"  # a Wi-Fi network or the phone's own hotspot
ETHERNET = "ethernet"  # a cable, also USB to a computer
OTHER = "other"  # software only: bridges of containers and Waydroid
REMOTE = "remote"  # not the room: mobile data, VPN tunnels

Interface = namedtuple("Interface", "name kind address")

_SYS = Path("/sys/class/net")
_SIOCGIFADDR = 0x8915
_ARPHRD_ETHER = "1"
_HOME_NETWORKS = [
    ipaddress.ip_network(net) for net in ("10.0.0.0/8", "172.16.0.0/12", "192.168.0.0/16")
]


def choose(interfaces, default=""):
    """The address to show, or "". `default` is the source address of the
    default route: mobile data on a phone that is the hotspot, so it only
    decides between equals and where no Wi-Fi or cable is up."""
    home = [i for i in interfaces if _is_home_address(i.address)]
    # Of two Wi-Fi interfaces, the one that is not the way to the internet
    # is the hotspot the guests joined.
    wifi = sorted(
        (i for i in home if i.kind == WIFI), key=lambda i: i.address == default
    )
    ethernet = sorted(
        (i for i in home if i.kind == ETHERNET), key=lambda i: i.address != default
    )
    for interface in wifi + ethernet:
        return interface.address
    if any(i.address == default and i.kind == REMOTE for i in interfaces):
        return ""
    return default


def read(sys_dir=_SYS):
    """The interfaces that are up and have an IPv4 address, without loopback."""
    try:
        names = [name for _, name in socket.if_nameindex()]
    except OSError:
        return []
    found = []
    for name in names:
        address = _address(name)
        # "unknown": the driver does not report it (many modems).
        up = _text(sys_dir / name / "operstate") in ("up", "unknown", "")
        if address and up and not address.startswith("127."):
            found.append(Interface(name, kind(sys_dir / name), address))
    return found


def kind(folder):
    """The kind of the interface described in `folder` of /sys/class/net."""
    uevent = _text(folder / "uevent").splitlines()
    if "DEVTYPE=wlan" in uevent:
        return WIFI
    # Modems are raw IP or PPP links, or Ethernet marked as wwan; VPN
    # tunnels have no hardware type.
    link = _text(folder / "type")
    if "DEVTYPE=wwan" in uevent or link not in (_ARPHRD_ETHER, ""):
        return REMOTE
    return ETHERNET if (folder / "device").exists() else OTHER


def _is_home_address(address):
    return any(ipaddress.ip_address(address) in net for net in _HOME_NETWORKS)


def _address(name):
    """The interface's first IPv4 address, or ""."""
    request = struct.pack("256s", name.encode()[:15])
    try:
        with socket.socket(socket.AF_INET, socket.SOCK_DGRAM) as sock:
            reply = fcntl.ioctl(sock.fileno(), _SIOCGIFADDR, request)
    except OSError:  # no IPv4 address, or the interface has just gone
        return ""
    return socket.inet_ntoa(reply[20:24])


def _text(path):
    try:
        return path.read_text().strip()
    except OSError:
        return ""
