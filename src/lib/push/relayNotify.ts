/**
 * Hands a turn to the game's push relay and reads what became of it [ID: LIB-PUSH-RELAY-NOTIFY]
 */
import { createLogger } from '../logger';
import { DEFAULT_NTFY_SERVER_URL, getNtfyServerUrl } from './pushSettings';
import type { PushNotificationPayload } from './pushTypes';

const log = createLogger('PushClient');

interface RelayDelivery {
  /** The relay took the message. */
  accepted: boolean;
  /** The relay published it to the target's ntfy topic, so sending it directly would repeat it. */
  onNtfy: boolean;
}

const isRecord = (value: unknown): value is Record<string, unknown> =>
  typeof value === 'object' && value !== null;

const withoutSlash = (url: string) => url.replace(/\/$/, '');

/**
 * Whether the relay's answer says that `topic` got the message on the ntfy server this device uses.
 * In doubt it says no: a message that arrives twice is better than a turn nobody hears of.
 */
function reachedNtfyTopic(answer: unknown, topic: string | undefined): boolean {
  if (!isRecord(answer) || typeof answer.ntfySent !== 'number' || answer.ntfySent <= 0) {
    return false;
  }
  // Relays from before #2607 do not name their server; nearly all use the default one.
  const server =
    typeof answer.ntfyServer === 'string' ? answer.ntfyServer : DEFAULT_NTFY_SERVER_URL;
  if (withoutSlash(server) !== withoutSlash(getNtfyServerUrl())) return false;
  // `ntfySent` also counts the game's own topic, which the target need not listen to.
  if (!Array.isArray(answer.details)) return true;
  return answer.details.some(
    (entry) =>
      isRecord(entry) &&
      entry.channel === 'ntfy' &&
      entry.topic === topic &&
      entry.success === true,
  );
}

export async function notifyThroughRelay(
  relayUrl: string,
  payload: PushNotificationPayload,
): Promise<RelayDelivery> {
  const notifyUrl = relayUrl.includes('/api/push')
    ? `${relayUrl}/notify`
    : `${relayUrl}/api/push/notify`;
  try {
    const res = await fetch(notifyUrl, {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify(payload),
    });
    if (!res.ok) {
      console.warn(`[PushClient] Relay notify failed with status ${res.status}`);
      return { accepted: false, onNtfy: false };
    }
    log.debug('Push notification dispatched via relay');
    const answer: unknown = await res.json().catch(() => null);
    return { accepted: true, onNtfy: reachedNtfyTopic(answer, payload.ntfyTopic) };
  } catch (err) {
    console.warn('[PushClient] Failed to send push via relay:', err);
    return { accepted: false, onNtfy: false };
  }
}
