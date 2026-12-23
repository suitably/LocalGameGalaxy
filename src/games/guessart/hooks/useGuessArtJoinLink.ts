/**
 * Opening a shared GuessArt player link [ID: HOOK-GUESSART-JOIN-LINK]
 *
 * Imports the game from the link and takes the player's seat on this device, then publishes
 * so the inviting device sees that the player joined. A short link (QR code) carries no game
 * data: the game is then loaded from its retained mailbox snapshot.
 */
import { useState } from 'react';
import { gameRelayStorage } from '../../../lib/push/gameRelayStorage';
import { joinSeatFromLink } from '../../../modules/player-management';
import { useGameJoinUrl } from '../../../modules/sharing';
import { LocalGameEngine } from '../logic/engine';
import { guessArtMailbox } from '../logic/guessArtMailbox';
import { importFromMailbox } from '../logic/joinFromMailbox';
import type { GameSnapshot } from '../logic/types';

const playerParam = (params: URLSearchParams) => params.get('player') || params.get('playerId');
const relayParam = (params: URLSearchParams) =>
  params.get('gameRelay') || params.get('relay') || undefined;

async function takeSeatHere(
  gameId: string,
  playerId: string,
  relay: string | undefined,
  language: string,
) {
  const { game } = await LocalGameEngine.getGameSnapshot(gameId, language);
  if (!joinSeatFromLink(game.players, playerId, relay)) return;
  const snap = await LocalGameEngine.updateGameDetails(
    gameId,
    { players: (players) => joinSeatFromLink(players, playerId, relay) ?? players },
    language,
  );
  // Not awaited: without a reachable broker the publish waits, the join must not.
  guessArtMailbox.publish(gameId, snap).catch(() => {});
}

export type JoinLinkStatus = 'idle' | 'loading' | 'failed';

const hasLocalGame = (gameId: string, language: string) =>
  LocalGameEngine.getGameSnapshot(gameId, language).then(
    () => true,
    () => false,
  );

const mailboxDeps = (language: string) => ({
  subscribe: guessArtMailbox.subscribe.bind(guessArtMailbox),
  importSnapshot: (snapshot: GameSnapshot) => LocalGameEngine.importSnapshot(snapshot, language),
});

export function useGuessArtJoinLink(language: string, onOpened: (gameId: string) => Promise<void>) {
  const [joinStatus, setJoinStatus] = useState<JoinLinkStatus>('idle');
  useGameJoinUrl<GameSnapshot>({
    defaultHashPath: '#/games/guessart',
    onSnapshotLoaded: async (snapshot, params) => {
      if (!snapshot?.game) return;
      const imported = await LocalGameEngine.importSnapshot(snapshot, language);
      const gameId = imported.game.id;
      const relay = relayParam(params);
      if (relay) gameRelayStorage.setGameRelay(gameId, relay);
      const playerId = playerParam(params);
      if (playerId) await takeSeatHere(gameId, playerId, relay, language);
      await onOpened(gameId);
    },
    onDirectGameId: async (gameId, params) => {
      const relay = relayParam(params);
      if (relay) gameRelayStorage.setGameRelay(gameId, relay);
      const playerId = playerParam(params);
      if (playerId && !(await hasLocalGame(gameId, language))) {
        setJoinStatus('loading');
        const loaded = await importFromMailbox(gameId, mailboxDeps(language));
        setJoinStatus(loaded ? 'idle' : 'failed');
        // Thrown so the link stays in the address bar and a reload tries again.
        if (!loaded) throw new Error('Game snapshot not received from the mailbox');
      }
      if (playerId) await takeSeatHere(gameId, playerId, relay, language).catch(() => {});
      await onOpened(gameId);
    },
  });
  return joinStatus;
}
