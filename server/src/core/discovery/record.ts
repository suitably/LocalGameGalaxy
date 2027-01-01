/**
 * What a host says about itself on the local network, and what is believed of what others say
 * (ADR-0015 decision 4, amendment "discovery"). A record only tells where to look: it grants
 * nothing, and its name and fingerprint are claims until the TLS connection proves the key.
 */
import { FINGERPRINT } from '../hostLink/trustStore';
import { TYPE, type DnsMessage, type DnsRecord } from './dnsMessage';

const SERVICE_TYPE = '_nexumia-host._tcp.local';
const VERSION = '1';
export const MAX_NAME_CHARS = 60;
/** Seconds a record is believed, whatever longer time it asks for. */
export const MAX_TTL = 150;

/** What a host announces. */
export interface Announcement {
  fingerprint: string;
  name: string;
  linkPort: number;
  plainPort: number;
}

/** A record as received; `ttl` 0 says the host is leaving. */
export type FoundRecord = Announcement & { ttl: number };

/** Control, format and unassigned characters, line separators, and what a path or HTML reads. */
const BAD_NAME = /[\p{C}\p{Zl}\p{Zp}<>\\/]/u;

/** The name as it may be shown, or null. */
export function checkName(value: string): string | null {
  const name = value.trim();
  if (!name || [...name].length > MAX_NAME_CHARS || BAD_NAME.test(name)) return null;
  // bytes that were no UTF-8
  return name.includes('\uFFFD') ? null : name;
}

const port = (value: string | undefined): number | null => {
  if (!value || !/^[1-9]\d{0,4}$/.test(value)) return null;
  return Number(value) < 65536 ? Number(value) : null;
};

/** The TXT entries of one instance, or null when any field is missing or not as announced. */
function parseEntries(entries: string[]): Announcement | null {
  if (entries.length > 16) return null;
  const fields = new Map<string, string>();
  for (const entry of entries) {
    const at = entry.indexOf('=');
    const key = entry.slice(0, Math.max(at, 0));
    // the first of a key counts (RFC 6763 §6.4); unknown keys are ignored
    if (at > 0 && !fields.has(key)) fields.set(key, entry.slice(at + 1));
  }
  const fingerprint = fields.get('fp') ?? '';
  const name = checkName(fields.get('n') ?? '');
  const linkPort = port(fields.get('lp'));
  const plainPort = port(fields.get('pp'));
  if (fields.get('v') !== VERSION || !FINGERPRINT.test(fingerprint)) return null;
  return name && linkPort && plainPort ? { fingerprint, name, linkPort, plainPort } : null;
}

/** The hosts an answer speaks of; anything that is not one of them is ignored. */
export function foundRecords(message: DnsMessage): FoundRecord[] {
  if (!message.response) return [];
  const suffix = `.${SERVICE_TYPE}`;
  return message.records.flatMap((record) => {
    if (record.type !== 'TXT' || !record.name.toLowerCase().endsWith(suffix)) return [];
    const host = parseEntries(record.entries);
    return host ? [{ ...host, ttl: Math.min(record.ttl, MAX_TTL) }] : [];
  });
}

/** Whether a question asks for hosts like this one. */
export const asksForHosts = (message: DnsMessage): boolean =>
  !message.response &&
  message.questions.some(
    (q) => q.name.toLowerCase() === SERVICE_TYPE && (q.type === TYPE.PTR || q.type === TYPE.ANY),
  );

export const hostQuery = (): DnsMessage => ({
  response: false,
  questions: [{ name: SERVICE_TYPE, type: TYPE.PTR }],
  records: [],
});

/** The answer for this host; `ttl` 0 takes it back. */
export function announcement(self: Announcement, addresses: string[], ttl: number): DnsMessage {
  const short = self.fingerprint.slice(0, 16);
  const instance = `nexumia-${short}.${SERVICE_TYPE}`;
  const target = `nexumia-${short}.local`;
  const records: DnsRecord[] = [
    { type: 'PTR', name: SERVICE_TYPE, ttl, target: instance },
    { type: 'SRV', name: instance, ttl, port: self.linkPort, target },
    {
      type: 'TXT',
      name: instance,
      ttl,
      entries: [
        `v=${VERSION}`,
        `fp=${self.fingerprint}`,
        `lp=${self.linkPort}`,
        `pp=${self.plainPort}`,
        `n=${self.name}`,
      ],
    },
    ...addresses.map((address): DnsRecord => ({ type: 'A', name: target, ttl, address })),
  ];
  return { response: true, questions: [], records };
}
