import fs from 'node:fs';
import os from 'node:os';

/** Linux lists every IPv6 address here with its flags, which `os.networkInterfaces()` omits. */
const IF_INET6 = '/proc/net/if_inet6';
/**
 * Address flags (`linux/if_addr.h`) that rule an address out for an invite link: temporary
 * (privacy address, replaced after a day), duplicate, deprecated, tentative.
 */
const UNUSABLE_FLAGS = 0x01 | 0x08 | 0x20 | 0x40;

/** The canonical text form, as `os.networkInterfaces()` returns it. */
const canonicalIPv6 = (address: string): string =>
  new URL(`http://[${address}]/`).hostname.slice(1, -1);

/** The addresses in the text of `/proc/net/if_inet6` that an invite link must not name. */
function unusableIPv6(table: string): Set<string> {
  const found = new Set<string>();
  for (const line of table.split('\n')) {
    // <32 hex digits> <interface> <prefix length> <scope> <flags> <name>, numbers in hex
    const match = /^([0-9a-f]{32}) +\S+ +\S+ +\S+ +([0-9a-f]+) /i.exec(line);
    if (!match || (parseInt(match[2], 16) & UNUSABLE_FLAGS) === 0) continue;
    found.add(canonicalIPv6((match[1].match(/.{4}/g) ?? []).join(':')));
  }
  return found;
}

/** Only Linux tells temporary addresses apart; elsewhere the table is empty. */
function readIPv6Table(): string {
  try {
    return fs.readFileSync(IF_INET6, 'utf8');
  } catch {
    return '';
  }
}

/**
 * This device's addresses for guests in the same network: IPv4 first, then unique local IPv6
 * (`fc00::/7`), then global IPv6 (`2000::/3`). No link-local IPv6, which needs a zone.
 */
export function lanAddresses(
  interfaces: ReturnType<typeof os.networkInterfaces> = os.networkInterfaces(),
  ipv6Table: string = readIPv6Table(),
): string[] {
  const unusable = unusableIPv6(ipv6Table);
  const ipv4: string[] = [];
  const uniqueLocal: string[] = [];
  const global: string[] = [];
  for (const entry of Object.values(interfaces).flatMap((list) => list ?? [])) {
    if (entry.internal) continue;
    if (entry.family === 'IPv4') {
      ipv4.push(entry.address);
      continue;
    }
    if (unusable.has(entry.address)) continue;
    const first = parseInt(entry.address.split(':')[0] || '0', 16);
    if ((first & 0xfe00) === 0xfc00) uniqueLocal.push(entry.address);
    else if ((first & 0xe000) === 0x2000) global.push(entry.address);
  }
  return [...ipv4, ...uniqueLocal, ...global];
}
