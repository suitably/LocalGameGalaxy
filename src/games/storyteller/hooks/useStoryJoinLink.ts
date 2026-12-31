/**
 * Opening a shared Storyteller player link [ID: HOOK-STORYTELLER-JOIN-LINK]
 *
 * Imports the story from the link, takes the player's seat on this device and publishes, so
 * the inviting device sees that the player joined. A link that opens no story (cut off, or the
 * story is gone) is reported as `failed` and stays in the address bar; while a story is open, where
 * no setup shows the notice, a toast says it.
 */
import { useCallback, useState } from 'react';
import { useTranslation } from 'react-i18next';
import { useNavigate } from 'react-router-dom';
import { useNotify } from '../../../hooks/notifyContextCore';
import { gameRelayStorage } from '../../../lib/push/gameRelayStorage';
import { replaceOwnEntry } from '../../../lib/webBack';
import { joinSeatFromLink } from '../../../modules/player-management';
import { useGameJoinUrl, type JoinLinkStatus } from '../../../modules/sharing';
import { LocalStoryEngine } from '../logic/engine';
import { storyPublisher } from '../logic/mailboxService';
import type { StoryEntry, StoryGameRecord, StoryGameSnapshot } from '../types';

async function takeSeatHere(snap: StoryGameSnapshot, playerId: string | null, relay?: string) {
  if (!playerId || !joinSeatFromLink(snap.game.players, playerId, relay)) return snap;
  const joined = await LocalStoryEngine.updateGameDetails(snap.game.id, {
    players: (players) => joinSeatFromLink(players, playerId, relay) ?? players,
  });
  // The link may be older than the story: published once the current state was loaded.
  storyPublisher.request(snap.game.id);
  return joined;
}

export function useStoryJoinLink(
  storyOpen: boolean,
  onOpened: (game: StoryGameRecord, entries: StoryEntry[]) => Promise<void>,
) {
  const { t } = useTranslation();
  const navigate = useNavigate();
  const notify = useNotify();
  const [joinStatus, setJoinStatus] = useState<JoinLinkStatus>('idle');

  const open = async (snap: StoryGameSnapshot, params: URLSearchParams) => {
    const relay = params.get('gameRelay') || undefined;
    if (relay) gameRelayStorage.setGameRelay(snap.game.id, relay);
    const joined = await takeSeatHere(snap, params.get('player') || params.get('playerId'), relay);
    await onOpened(joined.game, joined.entries);
    setJoinStatus('idle');
  };

  useGameJoinUrl<StoryGameSnapshot>({
    onSnapshotLoaded: async (snapshot, params) => {
      // Thrown so the hook tries the story of this device next.
      if (!snapshot?.game) throw new Error('No story in the link');
      const imported = await LocalStoryEngine.importSnapshot(snapshot);
      await open(imported, params);
    },
    onDirectGameId: async (gameId, params) => {
      // Without a snapshot the story must already be on this device.
      const snap = await LocalStoryEngine.getGameSnapshot(gameId).catch(() => null);
      if (!snap) {
        if (storyOpen) notify(t('storyteller.joinFailed'), 'warning');
        else setJoinStatus('failed');
        // Thrown so the link stays in the address bar.
        throw new Error('The story of the link is not on this device');
      }
      await open(snap, params);
    },
  });

  /** The player goes on with another story: the failed link is no longer of interest. */
  const dropFailedLink = useCallback(() => {
    if (joinStatus !== 'failed') return;
    setJoinStatus('idle');
    // Through the router: the way back from the settings leads to the location it knows.
    replaceOwnEntry(() => navigate('/games/storyteller', { replace: true }));
  }, [joinStatus, navigate]);

  return { joinStatus, dropFailedLink };
}
