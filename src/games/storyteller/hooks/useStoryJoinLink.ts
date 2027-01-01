/**
 * Opening a shared Storyteller player link [ID: HOOK-STORYTELLER-JOIN-LINK]
 *
 * Imports the story from the link, takes the player's seat on this device and publishes, so
 * the inviting device sees that the player joined. A link that opens no story stays in the address
 * bar, and `joinFailure` says why: it is cut off or the story is gone (`notFound`), or this device
 * cannot store the story or the seat (`notStored`, #2476). While a story is open, where no setup
 * shows the notice, a toast says it.
 */
import { useCallback, useState } from 'react';
import { useTranslation } from 'react-i18next';
import { useNavigate } from 'react-router-dom';
import { useNotify } from '../../../hooks/notifyContextCore';
import { gameRelayStorage } from '../../../lib/push/gameRelayStorage';
import { replaceOwnEntry } from '../../../lib/webBack';
import { joinSeatFromLink } from '../../../modules/player-management';
import { useGameJoinUrl } from '../../../modules/sharing';
import { LocalStoryEngine } from '../logic/engine';
import { storyPublisher } from '../logic/mailboxService';
import type { StoryEntry, StoryGameRecord, StoryGameSnapshot } from '../types';

type JoinFailure = 'notFound' | 'notStored';

/** Checked first, so that an import that fails afterwards can only be the storage. */
const hasStory = (snapshot: StoryGameSnapshot | null) =>
  Boolean(snapshot?.game?.id) && Array.isArray(snapshot?.game.players);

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
  const [failure, setFailure] = useState<JoinFailure | null>(null);
  const failureText = (reason: JoinFailure) =>
    reason === 'notStored' ? t('storyteller.joinNotStored') : t('storyteller.joinFailed');

  const fail = (reason: JoinFailure) => {
    if (storyOpen) notify(failureText(reason), reason === 'notStored' ? 'error' : 'warning');
    else setFailure(reason);
    return 'keepLink' as const;
  };

  /** `load` and the seat read and write the storage; a rejection of either is `notStored`. */
  const open = async (load: () => Promise<StoryGameSnapshot | null>, params: URLSearchParams) => {
    let joined: StoryGameSnapshot;
    try {
      const snap = await load();
      if (!snap) return fail('notFound');
      const relay = params.get('gameRelay') || undefined;
      if (relay) gameRelayStorage.setGameRelay(snap.game.id, relay);
      const playerId = params.get('player') || params.get('playerId');
      joined = await takeSeatHere(snap, playerId, relay);
    } catch (err) {
      console.error('Failed to store the story of the link', err);
      return fail('notStored');
    }
    await onOpened(joined.game, joined.entries);
    setFailure(null);
  };

  useGameJoinUrl<StoryGameSnapshot>({
    onSnapshotLoaded: (snapshot, params) => {
      // Thrown so the hook tries the story of this device next.
      if (!hasStory(snapshot)) throw new Error('No story in the link');
      return open(() => LocalStoryEngine.importSnapshot(snapshot), params);
    },
    // Without a snapshot the story must already be on this device.
    onDirectGameId: (gameId, params) =>
      open(() => LocalStoryEngine.findGameSnapshot(gameId), params),
  });

  /** The player goes on with another story: the failed link is no longer of interest. */
  const dropFailedLink = useCallback(() => {
    if (!failure) return;
    setFailure(null);
    // Through the router: the way back from the settings leads to the location it knows.
    replaceOwnEntry(() => navigate('/games/storyteller', { replace: true }));
  }, [failure, navigate]);

  return { joinFailure: failure && failureText(failure), dropFailedLink };
}
