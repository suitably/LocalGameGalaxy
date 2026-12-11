import { useCallback, useContext, useEffect, useMemo } from 'react';
import { storage, STORAGE_KEYS } from '../../../lib/storage';
import { useWebRTC } from '../audio/webRTCContextCore';
import { useClientEngine } from '../phoneClientContext';
import {
  buildSelectableProfiles,
  isParticipating,
  type ParticipantProfile,
} from '../components/queueParticipantTypes';
import { canEditSingers, canToggleSelfSinger, type SingerViewer } from '../logic/singerPermissions';
import type { QueueParticipantProfile } from '../logic/queueRoom';
import { applyPendingToggles, prunePending } from '../logic/singerTarget';
import type { MelodiqParticipant } from '../types';
import { CurrentSingersContext } from './currentSingersContext';
import { addPendingSinger, replacePendingSingers, usePendingSingers } from './singerPendingStore';
import { useQueue } from './useQueue';

const NO_SINGERS: MelodiqParticipant[] = [];

const isClient = new URLSearchParams(window.location.search).get('role') === 'client';

/** The song whose singers are managed: an upcoming queue entry or the one playing now. */
export type SingerTarget = { kind: 'queue'; itemId: string } | { kind: 'current' };

const singerTargetKey = (target: SingerTarget): string =>
  target.kind === 'queue' ? `queue:${target.itemId}` : 'current';

/**
 * The one way to read and change who sings on a song. Wraps the queue requests and the
 * current-song requests (the latter come from `CurrentSingersContext`), applies the viewer's
 * permissions and, on phones, shows own toggles at once until the host confirms or denies them.
 * `withSelectable` also builds the list of everyone who can be added (only the dialog needs it).
 */
export function useSingerTarget(target: SingerTarget, withSelectable = false) {
  const { queue, toggleQueueParticipant, reorderQueueParticipant } = useQueue();
  const current = useContext(CurrentSingersContext);
  const { activePeers } = useWebRTC();
  const { clientRole, clientProfile } = useClientEngine();

  const key = singerTargetKey(target);
  const item = target.kind === 'queue' ? queue.find((q) => q.id === target.itemId) : undefined;
  const hostParticipants: MelodiqParticipant[] =
    (target.kind === 'queue' ? item?.participants : current?.participants) ?? NO_SINGERS;

  const pending = usePendingSingers(key);
  useEffect(() => {
    const kept = prunePending(hostParticipants, pending, Date.now());
    if (kept !== pending) replacePendingSingers(key, kept);
  }, [hostParticipants, pending, key]);
  const participants = applyPendingToggles(hostParticipants, pending);

  const viewer: SingerViewer = {
    isClient,
    role: clientRole,
    deviceId: clientProfile.deviceId,
  };
  const canEditOthers = canEditSingers(viewer, target.kind === 'queue' ? item : 'current');
  const canToggleSelf = canToggleSelfSinger(viewer);
  const selfId = clientProfile.deviceId;
  const isSelfIn = canToggleSelf && isParticipating(participants, { id: selfId, name: '' });

  const selectable: ParticipantProfile[] = useMemo(() => {
    if (!withSelectable) return [];
    if (isClient) return current?.selectable ?? [];
    return buildSelectableProfiles(
      storage.getJson<ParticipantProfile[]>(STORAGE_KEYS.PROFILES, []),
      activePeers,
    );
    // hostParticipants triggers a re-read: profiles have no change event
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [withSelectable, current?.selectable, activePeers, hostParticipants]);

  const itemId = target.kind === 'queue' ? target.itemId : undefined;
  const currentToggle = current?.toggle;
  const currentReorder = current?.reorder;

  const toggle = useCallback(
    (id: string, profile: QueueParticipantProfile) => {
      if (isClient) {
        addPendingSinger(key, {
          id,
          peerId: profile.peerId,
          wantIn: !isParticipating(participants, { id, name: '', peerId: profile.peerId }),
          profile,
          at: Date.now(),
        });
      }
      if (itemId) toggleQueueParticipant(itemId, id, profile);
      else currentToggle?.(id, profile);
    },
    [key, itemId, participants, toggleQueueParticipant, currentToggle],
  );

  const reorder = useCallback(
    (startIndex: number, endIndex: number) => {
      if (itemId) reorderQueueParticipant(itemId, startIndex, endIndex);
      else currentReorder?.(startIndex, endIndex);
    },
    [itemId, reorderQueueParticipant, currentReorder],
  );

  const toggleSelf = useCallback(() => {
    if (canToggleSelf) toggle(selfId, { name: clientProfile.name, hue: clientProfile.hue });
  }, [canToggleSelf, toggle, selfId, clientProfile.name, clientProfile.hue]);

  return {
    participants,
    selectable,
    toggle,
    reorder,
    canEditOthers,
    canToggleSelf,
    isSelfIn,
    toggleSelf,
  };
}
