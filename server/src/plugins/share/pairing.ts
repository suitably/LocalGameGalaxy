import crypto from 'node:crypto';
import { checkCode } from '../../core/hostLink/checkCode';
import { CONFIRM_WITHIN_MS, type LinkStatus } from '../../core/hostLink/entryState';
import type { HostLinkInfo } from '../../core/hostLink/listener';
import {
  FINGERPRINT,
  trustStore,
  type TrustedHost,
  type TrustRole,
  type TrustStore,
} from '../../core/hostLink/trustStore';
import { grantStore, type GrantInfo, type GrantStore } from './grants';

/** What the granting host adds to a grant, so that the other one can pin it. */
export interface LinkOffer {
  fingerprint: string;
  nonce: string;
  /** The granting host's TLS port. */
  port: number;
}

/**
 * Pairing over "My devices" (ADR-0015 decision 4): when a device is remembered, both hosts store
 * each other's fingerprint. The entry stays pending until the user confirms the check code on the
 * granting host. The grant and its fingerprint are one device: they change and go together.
 */
export class HostPairing {
  constructor(
    readonly grants: GrantStore = grantStore,
    private readonly trust: TrustStore = trustStore,
    /** This host's port for paired hosts, null while it is not open. */
    private readonly link: () => HostLinkInfo | null = () => null,
    private readonly now: () => number = Date.now,
  ) {}

  /** This host's fingerprint, when it can be paired at all. */
  ownFingerprint(): string | undefined {
    return this.link()?.fingerprint;
  }

  /** Whether both hosts have the TLS port, so that remembering means something. */
  canPair(theirs: unknown): theirs is string {
    const own = this.ownFingerprint();
    return !!own && typeof theirs === 'string' && FINGERPRINT.test(theirs) && theirs !== own;
  }

  private async pend(
    role: TrustRole,
    ref: string,
    other: { fingerprint: string; name: string; scopes: string[] },
    codeOf: { granter: string; grantee: string; nonce: string },
  ): Promise<void> {
    const check = await checkCode(codeOf);
    const pending = { check, until: this.now() + CONFIRM_WITHIN_MS };
    await this.trust.add({ ...other, role, ref, pending });
  }

  /**
   * Granting side: stores the fingerprint the other host sent with its code. Undefined when
   * either host cannot be paired; the grant then works as before.
   */
  async offer(grant: Omit<GrantInfo, 'createdAt' | 'lastUsedAt'>, theirs: unknown) {
    const link = this.link();
    if (!link || !this.canPair(theirs)) return undefined;
    const own = link.fingerprint;
    const nonce = crypto.randomBytes(16).toString('hex');
    await this.pend(
      'caller',
      grant.id,
      { fingerprint: theirs, name: grant.name, scopes: grant.scopes },
      { granter: own, grantee: theirs, nonce },
    );
    return { fingerprint: own, nonce, port: link.port } satisfies LinkOffer;
  }

  /** Receiving side: pins the granting host; without an offer, an earlier pin goes. */
  async accept(
    host: { id: string; name: string; scopes: string[] },
    offer: LinkOffer | undefined,
  ): Promise<void> {
    const own = this.ownFingerprint();
    if (!own || !offer || offer.fingerprint === own) {
      await this.trust.removeByRef('host', host.id);
      return;
    }
    await this.pend(
      'host',
      host.id,
      { fingerprint: offer.fingerprint, name: host.name, scopes: host.scopes },
      { granter: offer.fingerprint, grantee: own, nonce: offer.nonce },
    );
  }

  /** The state of one device; a lapsed confirmation counts as never paired. */
  status(role: TrustRole, ref: string): LinkStatus {
    // the side that only pins waits for the other one's answer, however late it is read
    const entry: TrustedHost | null | undefined =
      role === 'host'
        ? this.trust.list().find((h) => h.role === role && h.ref === ref)
        : this.trust.byRef(role, ref);
    if (!entry) return { state: 'none' };
    return entry.pending
      ? { state: 'pending', check: entry.pending.check }
      : { state: 'confirmed' };
  }

  /**
   * "My devices": the grants with the state of their fingerprint. No state while this host has no
   * port for paired hosts: pairing again would not help.
   */
  devices() {
    const available = !!this.ownFingerprint();
    return this.grants.list().map((grant) => {
      const used = this.trust.byRef('caller', grant.id)?.lastUsedAt ?? null;
      return {
        ...grant,
        lastUsedAt: used === null ? grant.lastUsedAt : Math.max(used, grant.lastUsedAt ?? 0),
        link: available ? this.status('caller', grant.id) : undefined,
      };
    });
  }

  private callerEntry(grantId: string): TrustedHost | undefined {
    return this.trust.list().find((h) => h.role === 'caller' && h.ref === grantId);
  }

  /**
   * The user saw the same code on both devices; null when that code no longer waits. Only now does
   * the new grant replace the device's earlier one: with the same key, the owner's choice of rights
   * goes over to it. Answers the replaced grants.
   */
  async confirm(grantId: string, check: string): Promise<string[] | null> {
    if (!(await this.trust.confirm('caller', grantId, check))) return null;
    const own = this.callerEntry(grantId)?.fingerprint;
    // also a grant this key holds under another id, e.g. after its device lost its id
    const sameKey = this.trust
      .list()
      .filter((h) => h.role === 'caller' && h.fingerprint === own && h.ref !== grantId);
    const older = [
      ...new Set([...this.grants.siblings(grantId), ...sameKey.flatMap((h) => h.ref ?? [])]),
    ];
    for (const id of older) {
      if (own && this.callerEntry(id)?.fingerprint === own) {
        for (const scope of this.grants.get(id)?.scopes ?? []) {
          await this.setScope(grantId, scope, true);
        }
      }
      await this.revoke(id);
    }
    return older;
  }

  /** Drops earlier attempts of the same device that nobody confirmed. */
  async dropUnconfirmed(grantId: string): Promise<void> {
    for (const id of this.grants.siblings(grantId)) {
      if (this.callerEntry(id)?.pending) await this.revoke(id);
    }
  }

  /**
   * Receiving side: whether a grant of this host would take the place of one that is pinned to
   * another key, be it under the same id or the same key under another id.
   */
  clashes(hostId: string, fingerprint: string): boolean {
    return this.trust
      .list()
      .some((h) => h.role === 'host' && (h.ref === hostId) !== (h.fingerprint === fingerprint));
  }

  /** Receiving side: whether this very host and key are already paired. */
  confirmedHost(hostId: string, fingerprint: string): boolean {
    return this.trust
      .list()
      .some(
        (h) => h.role === 'host' && h.ref === hostId && h.fingerprint === fingerprint && !h.pending,
      );
  }

  /** Receiving side: the user saw the same code. False when that code no longer waits. */
  confirmHost(hostId: string, check: string): Promise<boolean> {
    return this.trust.confirm('host', hostId, check);
  }

  /** Changes the scope on the grant and on the fingerprint; false without such a device. */
  async setScope(grantId: string, scope: string, allowed: boolean): Promise<boolean> {
    const grant = this.grants.get(grantId);
    if (!grant) return false;
    const others = grant.scopes.filter((s) => s !== scope);
    await this.trust.setScopes('caller', grantId, allowed ? [...others, scope] : others);
    return this.grants.setScope(grantId, scope, allowed);
  }

  /** Removes the fingerprint first: a failure then leaves the device listed, not half trusted. */
  async revoke(grantId: string): Promise<boolean> {
    await this.trust.removeByRef('caller', grantId);
    return this.grants.revoke(grantId);
  }

  async forgetHost(hostId: string): Promise<void> {
    await this.trust.removeByRef('host', hostId);
  }
}
