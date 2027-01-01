import { headerValue, setHeaders } from './ultrastarTxt';

/**
 * The header that says a `.txt` got its timings from the AI sync of a host, and of which one:
 * `#AISYNC:<ISO time> <host name>`. It is part of the file, so it goes where the lyrics go and
 * is gone when they are replaced by others. Players ignore headers they do not know.
 */
export const AI_SYNC_HEADER = 'AISYNC';

export const markAiSynced = (txt: string, device: string, at = new Date()): string =>
  setHeaders(txt, {
    [AI_SYNC_HEADER]: `${at.toISOString()} ${device.replace(/\s+/g, ' ').trim().slice(0, 60)}`,
  });

/** The host that AI-synced this text; undefined when nothing says so. */
export function aiSyncedOn(txt: string): string | undefined {
  const value = headerValue(txt.replace(/^\uFEFF/, ''), AI_SYNC_HEADER);
  const device = value.slice(value.indexOf(' ') + 1).trim();
  return value.includes(' ') && device ? device.slice(0, 60) : undefined;
}
