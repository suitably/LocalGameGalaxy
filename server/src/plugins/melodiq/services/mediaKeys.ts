import crypto from 'node:crypto';

/** How long a media key opens `/media`; longer than any song, also one that is paused for a while. */
const MEDIA_KEY_TTL_MS = 4 * 60 * 60 * 1000;

/**
 * Keys that open only `GET /media` (#2159), for a device that plays a song but must not use the
 * server, such as a TV of a Melodiq party. In memory only: a restart ends them all.
 */
class MediaKeyStore {
  /** Key → when it ends, and the API key it was made with (null: the master token). */
  private readonly keys = new Map<string, { expiresAt: number; apiKeyId: string | null }>();

  issue(apiKeyId: string | null): { key: string; expiresAt: number } {
    for (const [key, { expiresAt }] of this.keys) {
      if (expiresAt <= Date.now()) this.keys.delete(key);
    }
    const key = `media_${crypto.randomBytes(24).toString('hex')}`;
    const expiresAt = Date.now() + MEDIA_KEY_TTL_MS;
    this.keys.set(key, { expiresAt, apiKeyId });
    return { key, expiresAt };
  }

  /** Whether `key` still opens media; it ends with the API key it was made with. */
  accepts(key: string, isApiKey: (id: string) => boolean): boolean {
    const entry = this.keys.get(key);
    if (!entry || entry.expiresAt <= Date.now()) return false;
    return entry.apiKeyId === null || isApiKey(entry.apiKeyId);
  }
}

export const mediaKeys = new MediaKeyStore();
