/**
 * pushTypes.ts - Data interfaces for Web Push, ntfy & Game-Scoped Relays
 */

export type NotificationMethod = 'auto' | 'webpush' | 'ntfy' | 'both';

/** `skipped`: nobody to tell (this device itself, no channel), so another try changes nothing. */
export type PushDelivery = 'sent' | 'skipped' | 'failed';

export interface PushNotificationPayload {
  gameId: string;
  senderPlayerId?: string;
  targetPlayerId?: string;
  title: string;
  body: string;
  url?: string;
  icon?: string;
  tag?: string;
  action?: 'draw' | 'guess' | 'turn' | 'game_start';
  ntfyTopic?: string;
  targetRelayUrl?: string;
  /** The target device's subscription with the site's sender (`siteWebPush.ts`). */
  webPush?: StoredPushSubscription;
  /** Channel the target player chose (`notificationMethod` on their seat). */
  targetMethod?: NotificationMethod;
}

export interface StoredPushSubscription {
  endpoint: string;
  keys: {
    p256dh: string;
    auth: string;
  };
}
