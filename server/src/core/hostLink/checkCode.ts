import crypto from 'node:crypto';
import { promisify } from 'node:util';

/**
 * The check code two hosts show after exchanging fingerprints (ADR-0015 decision 4): the same
 * idea and form as the device code of player devices (`src/modules/party/logic/deviceCode.ts`),
 * twelve letters, 60 bits of a slow hash. Each host computes it from its own fingerprint and the
 * one it received, so a swapped fingerprint shows as two different codes.
 */
/** No 0/O and 1/I: the code is read out loud. */
const LETTERS = '23456789ABCDEFGHJKLMNPQRSTUVWXYZ';
const CODE_LENGTH = 12;
const ITERATIONS = 300_000;

const pbkdf2 = promisify(crypto.pbkdf2);

export interface CheckCodeInput {
  /** Fingerprint of the host that gives the grant. */
  granter: string;
  /** Fingerprint of the host that receives it. */
  grantee: string;
  /**
   * Random value the granting host makes for this pairing. Both fingerprints are public and
   * lasting: without it, somebody in the middle could search for two keys with equal codes
   * ahead of time. With it, they have to commit to a key before they learn what it goes into.
   */
  nonce: string;
}

export async function checkCode({ granter, grantee, nonce }: CheckCodeInput): Promise<string> {
  const salt = JSON.stringify(['nexumia-host-check', nonce]);
  const hash = await pbkdf2(JSON.stringify([granter, grantee]), salt, ITERATIONS, 16, 'sha256');
  // 256 is a multiple of 32, so every letter is equally likely.
  const letters = [...hash].slice(0, CODE_LENGTH).map((b) => LETTERS[b % 32]);
  return letters.join('').replace(/(.{4})(?=.)/g, '$1-');
}
