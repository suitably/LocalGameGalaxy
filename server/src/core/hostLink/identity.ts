import crypto from 'node:crypto';
import fs from 'node:fs';
import path from 'node:path';
import { writeConfigFile } from '../configFile';
import { keyFingerprint, selfSignedCertificate } from './certificate';

/** This host's lasting identity: a key pair and a certificate for it, as PEM. */
export interface HostIdentity {
  key: string;
  cert: string;
  fingerprint: string;
}

const FILE = 'host-link-identity.json';
const DAY_MS = 24 * 60 * 60 * 1000;
const LIFETIME_DAYS = 825;
/** A certificate with less than this left is replaced at start. */
const RENEW_WITHIN_DAYS = 365;

const parseStored = (file: string): { key: crypto.KeyObject; cert: unknown } | null => {
  let text: string;
  try {
    text = fs.readFileSync(file, 'utf-8');
  } catch (e: unknown) {
    if ((e as NodeJS.ErrnoException).code === 'ENOENT') return null;
    throw e;
  }
  try {
    const stored = JSON.parse(text) as { key?: unknown; cert?: unknown };
    if (typeof stored.key !== 'string') throw new Error();
    return { key: crypto.createPrivateKey(stored.key), cert: stored.cert };
  } catch {
    // Never quote the file or the parser: it holds the private key. And never replace it: a new
    // key would end every pairing.
    throw new Error(
      `${file} cannot be used and was not changed. Delete it to give this host a new identity.`,
    );
  }
};

const stillGood = (cert: unknown, key: crypto.KeyObject, now: number): cert is string => {
  if (typeof cert !== 'string') return false;
  try {
    const parsed = new crypto.X509Certificate(cert);
    return (
      parsed.checkPrivateKey(key) &&
      Date.parse(parsed.validFrom) <= now &&
      Date.parse(parsed.validTo) - now > RENEW_WITHIN_DAYS * DAY_MS
    );
  } catch {
    return false;
  }
};

/**
 * Reads the identity in `dir`, creating it on the first start. The certificate is renewed with the
 * same key before it expires, so the fingerprint, and with it every pairing, stays.
 */
export function loadHostIdentity(dir: string, now: number = Date.now()): HostIdentity {
  const file = path.join(dir, FILE);
  const stored = parseStored(file);
  const key = stored?.key ?? crypto.generateKeyPairSync('ec', { namedCurve: 'P-256' }).privateKey;
  const pem = key.export({ type: 'pkcs8', format: 'pem' }).toString();
  let cert: string;
  if (stored && stillGood(stored.cert, key, now)) {
    cert = stored.cert;
  } else {
    cert = selfSignedCertificate(key, {
      notBefore: new Date(now - DAY_MS),
      notAfter: new Date(now + LIFETIME_DAYS * DAY_MS),
    });
    writeConfigFile(file, `${JSON.stringify({ key: pem, cert }, null, 2)}\n`);
  }
  // also for a file that was copied here with wider rights
  try {
    fs.chmodSync(file, 0o600);
  } catch {
    // a file system without rights (a read-only or foreign mount)
  }
  return { key: pem, cert, fingerprint: keyFingerprint(crypto.createPublicKey(key)) };
}
