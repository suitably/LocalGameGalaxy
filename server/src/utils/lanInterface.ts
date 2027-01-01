/**
 * Which of this device's IPv4 addresses the other devices in the room can open (#1808). Same rule as
 * the Linux app's `linux/ludus/server/interfaces.py`, so its address row and the server agree.
 */
import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';

/**
 * What an interface leads to: a Wi-Fi network or the device's own hotspot, a cable, software only
 * (bridges of containers), or not the room at all (mobile data, VPN tunnels).
 */
type InterfaceKind = 'wifi' | 'ethernet' | 'other' | 'remote';

interface LanInterface {
  name: string;
  kind: InterfaceKind;
  address: string;
}

const SYS_CLASS_NET = '/sys/class/net';
const ROUTE_TABLE = '/proc/net/route';
const ARPHRD_ETHER = '1';

const REMOTE_NAME =
  /^(tun|tap|ppp|wg|utun|ipsec|rmnet|ccmni|wwan|pdp_ip|tailscale)|vpn|wireguard|nordlynx/i;
const VIRTUAL_NAME =
  /^(docker|br-[0-9a-f]{12}$|virbr|veth|lxc|waydroid|vboxnet|vmnet|vmenet|bridge\d|zt)|^vEthernet|virtualbox|vmware|hyper-v|zerotier/i;
const WIFI_NAME = /^(wlan|wlp|wlx|wl\d|swlan|ap\d)|wi-?fi|wireless|wlan/i;

/** All that Windows, macOS and Android tell is the name. */
function kindFromName(name: string): InterfaceKind {
  if (REMOTE_NAME.test(name)) return 'remote';
  if (VIRTUAL_NAME.test(name)) return 'other';
  return WIFI_NAME.test(name) ? 'wifi' : 'ethernet';
}

const readText = (file: string): string => {
  try {
    return fs.readFileSync(file, 'utf8').trim();
  } catch {
    return '';
  }
};

/** The kind Linux gives in `/sys/class/net/<name>`; without that folder the name decides. */
function interfaceKind(name: string, sysDir: string): InterfaceKind {
  const folder = path.join(sysDir, name);
  const type = readText(path.join(folder, 'type'));
  if (!type) return kindFromName(name);
  const uevent = readText(path.join(folder, 'uevent')).split('\n');
  if (uevent.includes('DEVTYPE=wlan')) return 'wifi';
  // Modems are raw IP or PPP links, or Ethernet marked as wwan; VPN tunnels have no hardware type.
  if (uevent.includes('DEVTYPE=wwan') || type !== ARPHRD_ETHER) return 'remote';
  return fs.existsSync(path.join(folder, 'device')) ? 'ethernet' : 'other';
}

/** The interface of the default route in the text of `/proc/net/route` (lowest metric first). */
function defaultRouteInterface(table: string): string | null {
  const routes = table
    .split('\n')
    .map((line) => line.trim().split(/\s+/))
    // Iface Destination Gateway Flags RefCnt Use Metric Mask …
    .filter((f) => f.length >= 8 && f[1] === '00000000' && f[7] === '00000000')
    .sort((a, b) => Number(a[6]) - Number(b[6]));
  return routes[0]?.[0] ?? null;
}

/** RFC 1918: an address of a home network or hotspot. */
const isPrivate = (address: string): boolean =>
  /^(10\.|192\.168\.|172\.(1[6-9]|2\d|3[01])\.)/.test(address);

/**
 * The address to show, or null. The default route does not decide alone: on a phone that is the
 * hotspot it is mobile data. `defaultName` is its interface, null when unknown or offline.
 */
function chooseLanAddress(interfaces: LanInterface[], defaultName: string | null): string | null {
  const isDefault = (i: LanInterface): boolean => i.name === defaultName;
  const ofKind = (kind: InterfaceKind) => interfaces.filter((i) => i.kind === kind);
  const wifi = ofKind('wifi').filter((i) => isPrivate(i.address));
  const ethernet = ofKind('ethernet').filter((i) => isPrivate(i.address));
  const choice =
    // Of two Wi-Fi interfaces, the one that is not the way to the internet is the hotspot.
    wifi.find((i) => !isDefault(i)) ??
    wifi[0] ??
    ethernet.find(isDefault) ??
    ethernet[0] ??
    // a public address, or a bridge that carries the LAN
    interfaces.find((i) => isDefault(i) && i.kind !== 'remote') ??
    ofKind('wifi')[0] ??
    ofKind('ethernet')[0] ??
    ofKind('other').find((i) => isPrivate(i.address) && !VIRTUAL_NAME.test(i.name));
  return choice?.address ?? null;
}

/** This device's IPv4 addresses, without loopback. */
const lanInterfaces = (
  interfaces: ReturnType<typeof os.networkInterfaces>,
  sysDir: string,
): LanInterface[] =>
  Object.entries(interfaces).flatMap(([name, entries]) =>
    (entries ?? [])
      .filter((entry) => entry.family === 'IPv4' && !entry.internal)
      .map((entry) => ({ name, kind: interfaceKind(name, sysDir), address: entry.address })),
  );

/**
 * This device's addresses in local networks, for multicast: not mobile data, not a VPN, not the
 * software bridges of containers.
 */
export const localNetworkAddresses = (
  interfaces = os.networkInterfaces(),
  sysDir = SYS_CLASS_NET,
): string[] =>
  lanInterfaces(interfaces, sysDir)
    .filter((i) => i.kind !== 'remote' && !VIRTUAL_NAME.test(i.name))
    .filter((i) => isPrivate(i.address) || i.address.startsWith('169.254.'))
    .map((i) => i.address);

/** `localhost` when no other device can reach this one. Tests pass what the system says. */
export const getLocalIp = (
  interfaces = os.networkInterfaces(),
  sysDir = SYS_CLASS_NET,
  routeTable = ROUTE_TABLE,
): string =>
  chooseLanAddress(
    lanInterfaces(interfaces, sysDir),
    defaultRouteInterface(readText(routeTable)),
  ) ?? 'localhost';
