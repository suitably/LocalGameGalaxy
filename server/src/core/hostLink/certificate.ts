import crypto from 'node:crypto';

/**
 * A minimal self-signed X.509 certificate for an EC P-256 key, written in DER. Node can make keys
 * and signatures but no certificates, and this is all the host link needs: no authority, no names
 * to check, the other side looks only at the public key (ADR-0015 decision 4).
 */

const tlv = (tag: number, ...parts: Buffer[]): Buffer => {
  const body = Buffer.concat(parts);
  const length: number[] = [];
  for (let n = body.length; n > 0; n >>= 8) length.unshift(n & 0xff);
  const head = body.length < 0x80 ? [tag, body.length] : [tag, 0x80 | length.length, ...length];
  return Buffer.concat([Buffer.from(head), body]);
};

const sequence = (...parts: Buffer[]): Buffer => tlv(0x30, ...parts);
const bitString = (bytes: Buffer): Buffer => tlv(0x03, Buffer.from([0]), bytes);
const oid = (hex: string): Buffer => tlv(0x06, Buffer.from(hex, 'hex'));

/** UTCTime up to 2049, GeneralizedTime from 2050 on (RFC 5280 §4.1.2.5). */
const time = (date: Date): Buffer => {
  const text = `${date.toISOString().slice(0, 19).replace(/[-:T]/g, '')}Z`;
  return date.getUTCFullYear() < 2050
    ? tlv(0x17, Buffer.from(text.slice(2)))
    : tlv(0x18, Buffer.from(text));
};

const ECDSA_SHA256 = sequence(oid('2a8648ce3d040302'));
/** `CN=nexumia-host`; nobody checks the name. */
const NAME = sequence(tlv(0x31, sequence(oid('550403'), tlv(0x0c, Buffer.from('nexumia-host')))));
/** Extension basicConstraints, critical: this certificate signs no others. */
const EXTENSIONS = tlv(
  0xa3,
  sequence(sequence(oid('551d13'), tlv(0x01, Buffer.from([0xff])), tlv(0x04, sequence()))),
);

export interface Validity {
  notBefore: Date;
  notAfter: Date;
}

/** The certificate in PEM, signed with its own key. */
export function selfSignedCertificate(
  privateKey: crypto.KeyObject,
  { notBefore, notAfter }: Validity,
): string {
  const serial = crypto.randomBytes(16);
  serial[0] = (serial[0] & 0x3f) | 0x40; // positive, without a leading zero byte
  const body = sequence(
    tlv(0xa0, tlv(0x02, Buffer.from([2]))), // version 3
    tlv(0x02, serial),
    ECDSA_SHA256,
    NAME,
    sequence(time(notBefore), time(notAfter)),
    NAME,
    crypto.createPublicKey(privateKey).export({ type: 'spki', format: 'der' }),
    EXTENSIONS,
  );
  const signature = crypto.sign('sha256', body, privateKey);
  const der = sequence(body, ECDSA_SHA256, bitString(signature));
  const lines = der.toString('base64').match(/.{1,64}/g) ?? [];
  return `-----BEGIN CERTIFICATE-----\n${lines.join('\n')}\n-----END CERTIFICATE-----\n`;
}

/** SHA-256 over the public key (SPKI) in hex: the same for every certificate of one key. */
export const keyFingerprint = (publicKey: crypto.KeyObject): string =>
  crypto
    .createHash('sha256')
    .update(publicKey.export({ type: 'spki', format: 'der' }))
    .digest('hex');
