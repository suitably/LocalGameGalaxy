/**
 * The part of the DNS message format that service discovery over multicast DNS needs (RFC 1035,
 * 6762, 6763): PTR, SRV, TXT and A. Everything read here comes from strangers on the network:
 * every offset is checked, and a message that breaks a rule is dropped as a whole.
 */

export const TYPE = { A: 1, PTR: 12, TXT: 16, SRV: 33, ANY: 255 } as const;

export type DnsRecord =
  | { type: 'PTR'; name: string; ttl: number; target: string }
  | { type: 'SRV'; name: string; ttl: number; port: number; target: string }
  | { type: 'TXT'; name: string; ttl: number; entries: string[] }
  | { type: 'A'; name: string; ttl: number; address: string };

interface DnsQuestion {
  name: string;
  type: number;
}

export interface DnsMessage {
  response: boolean;
  questions: DnsQuestion[];
  records: DnsRecord[];
}

/** A packet of more than this is not one of ours. */
const MAX_MESSAGE = 4096;
/** Questions and records together. */
const MAX_ITEMS = 64;
const MAX_NAME = 255;
const MAX_LABEL = 63;
const CLASS_IN = 1;
/** "This replaces what you have", for records only one host owns. */
const CACHE_FLUSH = 0x8000;

class Malformed extends Error {}

function check(ok: boolean): asserts ok {
  if (!ok) throw new Malformed();
}

/** A name at `start` and the offset behind it. A pointer must lead backwards, so none can loop. */
function readName(buf: Buffer, start: number): { name: string; end: number } {
  const labels: string[] = [];
  let at = start;
  let earliest = start;
  let end = -1;
  let length = 0;
  for (;;) {
    check(at < buf.length);
    const size = buf[at];
    if (size === 0) break;
    if ((size & 0xc0) === 0xc0) {
      check(at + 1 < buf.length);
      const to = ((size & 0x3f) << 8) | buf[at + 1];
      check(to < earliest);
      if (end < 0) end = at + 2;
      at = earliest = to;
      continue;
    }
    check(size <= MAX_LABEL && at + 1 + size <= buf.length);
    length += size + 1;
    check(length <= MAX_NAME);
    labels.push(buf.toString('utf8', at + 1, at + 1 + size));
    at += 1 + size;
  }
  return { name: labels.join('.'), end: end < 0 ? at + 1 : end };
}

function readTxt(data: Buffer): string[] {
  const entries: string[] = [];
  for (let at = 0; at < data.length;) {
    const size = data[at];
    check(at + 1 + size <= data.length);
    if (size > 0) entries.push(data.toString('utf8', at + 1, at + 1 + size));
    at += 1 + size;
  }
  return entries;
}

/** The record at `at`, null for a type that is not read here. */
function readRecord(buf: Buffer, at: number): { record: DnsRecord | null; end: number } {
  const { name, end: head } = readName(buf, at);
  check(head + 10 <= buf.length);
  const type = buf.readUInt16BE(head);
  const ttl = buf.readUInt32BE(head + 4);
  const length = buf.readUInt16BE(head + 8);
  const data = head + 10;
  const end = data + length;
  check(end <= buf.length);
  let record: DnsRecord | null = null;
  if (type === TYPE.PTR) {
    record = { type: 'PTR', name, ttl, target: readName(buf, data).name };
  } else if (type === TYPE.TXT) {
    record = { type: 'TXT', name, ttl, entries: readTxt(buf.subarray(data, end)) };
  } else if (type === TYPE.SRV) {
    check(length >= 7);
    const port = buf.readUInt16BE(data + 4);
    record = { type: 'SRV', name, ttl, port, target: readName(buf, data + 6).name };
  } else if (type === TYPE.A) {
    check(length === 4);
    record = { type: 'A', name, ttl, address: [...buf.subarray(data, end)].join('.') };
  }
  return { record, end };
}

/** The message, or null when it is none or too large. */
export function decodeMessage(buf: Buffer): DnsMessage | null {
  if (buf.length < 12 || buf.length > MAX_MESSAGE) return null;
  const questionCount = buf.readUInt16BE(4);
  const recordCount = buf.readUInt16BE(6) + buf.readUInt16BE(8) + buf.readUInt16BE(10);
  if (questionCount + recordCount > MAX_ITEMS) return null;
  try {
    const questions: DnsQuestion[] = [];
    const records: DnsRecord[] = [];
    let at = 12;
    for (let i = 0; i < questionCount; i++) {
      const { name, end } = readName(buf, at);
      check(end + 4 <= buf.length);
      questions.push({ name, type: buf.readUInt16BE(end) });
      at = end + 4;
    }
    for (let i = 0; i < recordCount; i++) {
      const { record, end } = readRecord(buf, at);
      if (record) records.push(record);
      at = end;
    }
    return { response: (buf.readUInt16BE(2) & 0x8000) !== 0, questions, records };
  } catch (e: unknown) {
    if (e instanceof Malformed) return null;
    throw e;
  }
}

const u16 = (...values: number[]): Buffer => {
  const out = Buffer.alloc(values.length * 2);
  values.forEach((v, i) => out.writeUInt16BE(v, i * 2));
  return out;
};

const labelled = (text: string, max: number): Buffer => {
  const bytes = Buffer.from(text, 'utf8');
  if (bytes.length === 0 || bytes.length > max) throw new Error('Not a DNS label.');
  return Buffer.concat([Buffer.from([bytes.length]), bytes]);
};

/** Names are written in full: our messages are small enough without pointers. */
const writeName = (name: string): Buffer =>
  Buffer.concat([...name.split('.').map((l) => labelled(l, MAX_LABEL)), Buffer.from([0])]);

function writeData(record: DnsRecord): Buffer {
  switch (record.type) {
    case 'PTR':
      return writeName(record.target);
    case 'SRV':
      return Buffer.concat([u16(0, 0, record.port), writeName(record.target)]);
    case 'TXT':
      return Buffer.concat(record.entries.map((e) => labelled(e, 255)));
    case 'A':
      return Buffer.from(record.address.split('.').map(Number));
  }
}

export function encodeMessage({ response, questions, records }: DnsMessage): Buffer {
  const parts = [
    // id 0; an answer is also authoritative
    u16(0, response ? 0x8400 : 0, questions.length, records.length, 0, 0),
  ];
  for (const q of questions) parts.push(writeName(q.name), u16(q.type, CLASS_IN));
  for (const record of records) {
    const data = writeData(record);
    const ttl = Buffer.alloc(4);
    ttl.writeUInt32BE(record.ttl);
    const cls = record.type === 'PTR' ? CLASS_IN : CLASS_IN | CACHE_FLUSH;
    parts.push(writeName(record.name), u16(TYPE[record.type], cls), ttl, u16(data.length), data);
  }
  return Buffer.concat(parts);
}
