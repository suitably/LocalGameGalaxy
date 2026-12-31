/**
 * The certificate a phone connects with in a party [ID: LIB-WEBRTC-PARTY-CERTIFICATE] (#2214)
 *
 * A browser normally makes a new certificate for each connection. This one is kept per party code,
 * so the host knows the phone again by it (`logic/deviceSecrets.ts`). Its private key never leaves
 * the browser, and unlike `crypto.subtle` it also exists on plain-HTTP LAN pages.
 */
import Dexie, { type EntityTable } from 'dexie';
import { createLogger } from '../logger';
import { certificateIn } from './logic/connectionCertificate';

const log = createLogger('PartyCertificate');

export interface PartyCertificate {
  certificate: RTCCertificate;
  /** As `certificateIn` reads it from this phone's offers. */
  fingerprint: string;
}

interface StoredCertificate {
  partyId: string;
  certificate: RTCCertificate;
  usedAt: number;
}

const DAY_MS = 24 * 60 * 60 * 1000;
/** The longest a browser allows; without `expires` it is 30 days. */
const LIFETIME_MS = 365 * DAY_MS;
/** Parties a phone keeps its certificate for; the one longest not visited goes first. */
export const MAX_PARTY_CERTIFICATES = 50;
/** A browser whose storage does not answer must not keep the phone from joining. */
export const CERTIFICATE_TIMEOUT_MS = 3000;

/**
 * Dexie copies rows field by field for its cache and in `update`. Of a certificate that leaves an
 * empty object no connection takes, so: no cache, and only whole rows are written.
 */
const db = new Dexie('lgg_party_certificates', { cache: 'disabled' }) as Dexie & {
  certificates: EntityTable<StoredCertificate, 'partyId'>;
};
db.version(1).stores({ certificates: 'partyId, usedAt' });

/**
 * Read from an offer: not every browser has `getFingerprints`, and a certificate that no connection
 * takes fails here, where the secret can still stand in for it.
 */
async function fingerprintOf(certificate: RTCCertificate): Promise<string> {
  const connection = new RTCPeerConnection({ certificates: [certificate] });
  try {
    connection.createDataChannel('');
    const fingerprint = certificateIn((await connection.createOffer()).sdp);
    if (!fingerprint) throw new Error('The offer names no certificate');
    return fingerprint;
  } finally {
    connection.close();
  }
}

/** The stored certificate while it is valid for another day, noted as used. */
async function readStored(partyId: string): Promise<RTCCertificate | undefined> {
  const stored = await db.certificates.get(partyId);
  if (!stored || stored.certificate.expires < Date.now() + DAY_MS) return undefined;
  await db.certificates.put({ ...stored, usedAt: Date.now() });
  return stored.certificate;
}

async function loadCertificate(partyId: string): Promise<RTCCertificate> {
  const known = await readStored(partyId);
  if (known) return known;
  const algorithm = { name: 'ECDSA', namedCurve: 'P-256', expires: LIFETIME_MS };
  const certificate = await RTCPeerConnection.generateCertificate(algorithm);
  return db.transaction('rw', db.certificates, async () => {
    const other = await readStored(partyId); // another tab, or a second call, was faster
    if (other) return other;
    await db.certificates.put({ partyId, certificate, usedAt: Date.now() });
    const surplus = (await db.certificates.count()) - MAX_PARTY_CERTIFICATES;
    if (surplus > 0) await db.certificates.orderBy('usedAt').limit(surplus).delete();
    return certificate;
  });
}

async function loadWithFingerprint(partyId: string): Promise<PartyCertificate> {
  const certificate = await loadCertificate(partyId);
  return { certificate, fingerprint: await fingerprintOf(certificate) };
}

/** This browser's certificate for `partyId`, made on first use; `null` where it cannot be kept. */
export async function partyCertificate(partyId: string): Promise<PartyCertificate | null> {
  let timer: ReturnType<typeof setTimeout> | undefined;
  const timeout = new Promise<never>((_, reject) => {
    timer = setTimeout(() => reject(new Error('Storage timed out')), CERTIFICATE_TIMEOUT_MS);
  });
  try {
    return await Promise.race([loadWithFingerprint(partyId), timeout]);
  } catch (e) {
    log.warn('No lasting certificate, the phone proves itself with its secret:', e);
    return null;
  } finally {
    clearTimeout(timer);
  }
}
