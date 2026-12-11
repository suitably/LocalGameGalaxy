import type { QueueItem } from '../hooks/useQueue';
import { canEditQueueItem, isQueueManager } from './queueRoom';

/** Who is looking at the queue: the host (not a client) or a phone with its role and device id. */
export interface SingerViewer {
  isClient: boolean;
  role?: string;
  deviceId?: string;
}

/**
 * May this viewer manage other people on a song? Mirrors the host's checks: queue entries via
 * `canEditQueueItem`, the playing song via `isQueueManager`. The host itself may always.
 */
export function canEditSingers(viewer: SingerViewer, target: 'current' | QueueItem | undefined) {
  if (!viewer.isClient) return true;
  if (target === 'current') return isQueueManager(viewer.role);
  return !!viewer.deviceId && canEditQueueItem(viewer.role, target, viewer.deviceId);
}

/** Phones may add themselves to or remove themselves from any song; the host accepts it. */
export const canToggleSelfSinger = (viewer: SingerViewer): boolean =>
  viewer.isClient && !!viewer.deviceId;

/** Removing an entry takes the same permission as editing it. */
export const canRemoveQueueItem = (viewer: SingerViewer, item: QueueItem): boolean =>
  canEditSingers(viewer, item);

/** Reordering and clearing the queue only works on the host (phones have no such request). */
export const canArrangeQueue = (viewer: SingerViewer): boolean => !viewer.isClient;
