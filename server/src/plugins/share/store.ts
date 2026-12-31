import crypto from 'node:crypto';
import { safeEqual } from '../../core/auth';
import { PairingStore, type PairingStoreOptions } from '../../core/pairing';
import { normalizeAddress } from './lan';

/** How long an opened share lasts, from opening it (the one-time code has its own, shorter TTL). */
const SHARE_TTL_MS = 2 * 60 * 60 * 1000;

export interface ShareStoreOptions extends Omit<PairingStoreOptions, 'ttlMs'> {
  /** Lifetime of the one-time code (default: the pairing code's 10 minutes). */
  codeTtlMs?: number;
  /** Lifetime of the share itself. */
  shareTtlMs?: number;
}

export interface ShareOpened {
  code: string;
  codeExpiresAt: number;
  expiresAt: number;
}

export interface ShareStatus {
  active: boolean;
  /** When the share ends, whether or not a device joined; null without a share. */
  expiresAt: number | null;
  /** A code is waiting to be redeemed (no device joined yet). */
  codePending: boolean;
  /** The device that redeems the code will be remembered ("My devices"). */
  remember: boolean;
  /** The one device that redeemed the code. */
  peer: { name: string; address: string; since: number } | null;
}

interface Share {
  expiresAt: number;
  codeExpiresAt: number;
  remember: boolean;
  peer: { token: string; name: string; address: string; since: number; grantId?: string } | null;
}

export type ShareRedeemResult =
  | { ok: true; token: string; expiresAt: number; remember: boolean }
  | { ok: false; reason: 'invalid' | 'rate_limited' };

/** A remembered device that is connected: its token works like a share token. */
interface Session {
  token: string;
  address: string;
  expiresAt: number;
}

/**
 * The library share of this server (ADR-0015 decision 4), in memory only: at most one share,
 * for one device. The owner opens it and gets a one-time code; the device that redeems the code
 * gets a share token, valid only from its address and only until the share expires. The token
 * is not an API key: `requireAuth` does not know it, so it opens nothing but the share routes.
 * A remembered device gets such a token without a code (`openSession`), one per grant.
 */
export class ShareStore {
  private share: Share | null = null;
  private readonly sessions = new Map<string, Session>();
  private readonly codes: PairingStore;
  private readonly shareTtlMs: number;
  private readonly now: () => number;

  constructor(options: ShareStoreOptions = {}) {
    const { codeTtlMs, shareTtlMs, ...rest } = options;
    this.codes = new PairingStore({ ...rest, ttlMs: codeTtlMs });
    this.shareTtlMs = shareTtlMs ?? SHARE_TTL_MS;
    this.now = options.now ?? Date.now;
  }

  /** Opens a share and replaces any earlier one (its code and its device's token end). */
  open(remember = false): ShareOpened {
    const { code, expiresAt: codeExpiresAt } = this.codes.issue();
    const expiresAt = this.now() + this.shareTtlMs;
    this.share = {
      expiresAt,
      codeExpiresAt: Math.min(codeExpiresAt, expiresAt),
      remember,
      peer: null,
    };
    return { code, codeExpiresAt: this.share.codeExpiresAt, expiresAt };
  }

  close(): void {
    this.share = null;
    // the pending code ends with the share
    this.codes.issue();
  }

  private live(): Share | null {
    if (this.share && this.share.expiresAt <= this.now()) this.share = null;
    return this.share;
  }

  redeem(code: string, address: string, name: string): ShareRedeemResult {
    const clientId = normalizeAddress(address);
    const share = this.live();
    // without an open share every code is wrong; still counted, so codes cannot be probed
    const result = this.codes.redeem(share && !share.peer ? code : '', clientId);
    if (result !== 'ok' || !share) {
      return { ok: false, reason: result === 'rate_limited' ? 'rate_limited' : 'invalid' };
    }
    const token = crypto.randomBytes(32).toString('hex');
    share.peer = { token, name, address: clientId, since: this.now() };
    return { ok: true, token, expiresAt: share.expiresAt, remember: share.remember };
  }

  /**
   * A token for the remembered device of `grantId`. The device connects for several things at once
   * (a copy, separations, the question who can separate), so while its session lives it gets the
   * same token again; from another address a new one, which ends the old.
   */
  openSession(grantId: string, address: string): { token: string; expiresAt: number } {
    const expiresAt = this.now() + this.shareTtlMs;
    const from = normalizeAddress(address);
    const open = this.sessions.get(grantId);
    const token =
      open && open.address === from && open.expiresAt > this.now()
        ? open.token
        : crypto.randomBytes(32).toString('hex');
    this.sessions.set(grantId, { token, address: from, expiresAt });
    return { token, expiresAt };
  }

  /** The device that redeemed the code now holds this grant. */
  notePeerGrant(grantId: string): void {
    if (this.share?.peer) this.share.peer.grantId = grantId;
  }

  /** Ends what the grant's device has open: its session, and the share it joined by code. */
  closeSession(grantId: string): void {
    this.sessions.delete(grantId);
    if (this.share?.peer?.grantId === grantId) this.close();
  }

  /**
   * The grant whose session `token` is, from this address. Each use moves its end, so that a long
   * copy is not cut off; revoking the grant ends it at once.
   */
  sessionGrant(token: string | null, address: string): string | null {
    if (!token) return null;
    for (const [grantId, session] of this.sessions) {
      if (session.expiresAt <= this.now()) this.sessions.delete(grantId);
      else if (safeEqual(token, session.token)) {
        if (normalizeAddress(address) !== session.address) return null;
        session.expiresAt = this.now() + this.shareTtlMs;
        return grantId;
      }
    }
    return null;
  }

  /** True when `token` is the live share's token and the request comes from its device. */
  allows(token: string | null, address: string): boolean {
    const peer = this.live()?.peer;
    if (!peer || !token) return false;
    return safeEqual(token, peer.token) && normalizeAddress(address) === peer.address;
  }

  status(): ShareStatus {
    const share = this.live();
    if (!share) {
      return { active: false, expiresAt: null, codePending: false, remember: false, peer: null };
    }
    const { peer } = share;
    return {
      active: true,
      expiresAt: share.expiresAt,
      codePending: !peer && share.codeExpiresAt > this.now(),
      remember: share.remember,
      peer: peer ? { name: peer.name, address: peer.address, since: peer.since } : null,
    };
  }
}

export const shareStore = new ShareStore();
