/**
 * The game with timelines on one device, from the setup to the winner [ID: GAME-TUNETRACE-TIMELINE-SCREEN]
 */
import React, { useEffect, useState } from 'react';
import { useTranslation } from 'react-i18next';
import { ConfirmDialog } from '../../../components/common/ConfirmDialog';
import { GameHelpDialog } from '../../../components/common/GameHelp';
import { playersItem, restartItem } from '../../../components/common/headerItems';
import { howToPlayItem } from '../../../components/common/howToPlayItem';
import { GameLayout } from '../../../components/Layout/GameLayout';
import { SetupLayout } from '../../../components/Layout/SetupLayout';
import { useScreenFocus } from '../../../components/Layout/useScreenFocus';
import { useHeaderLayout } from '../../../context/headerLayoutContextCore';
import { useWakeLock } from '../../../hooks/useWakeLock';
import { defaultPlayerNames } from '../../../lib/defaultPlayerName';
import { STORAGE_KEYS } from '../../../lib/storage';
import { LocalPlayersDialog } from '../../../modules/pass-and-play';
import { useLobbyPlayers } from '../../../modules/player-management';
import { useDecadePlayers } from '../hooks/useDecadePlayers';
import { useDeckMix } from '../hooks/useDeckMix';
import { useTimelineGame } from '../hooks/useTimelineGame';
import { useTimelineTeams } from '../hooks/useTimelineTeams';
import { UNHURRIED, type Pace } from '../logic/pace';
import { hasEmptyTeam } from '../logic/teams';
import { countFresh, DEFAULT_TARGET, MAX_TIMELINE_PLAYERS, songsNeeded } from '../logic/timeline';
import type { Deck, TimelineRules, TimelineSide } from '../logic/types';
import { TimelineEnd } from './TimelineEnd';
import { TimelineRoundView } from './TimelineRoundView';
import { TimelineSetup } from './TimelineSetup';

interface TimelineScreenProps {
  /** The playlist the game was opened with; the setup can add others. */
  firstDeck: Deck;
  /** Every playlist of this device, with every correction made since. */
  decks: readonly Deck[];
  onExit: () => void;
}

export const TimelineScreen: React.FC<TimelineScreenProps> = ({ firstDeck, decks, onExit }) => {
  const { t } = useTranslation();
  const lobby = useLobbyPlayers({
    shared: true,
    storageKey: STORAGE_KEYS.TUNETRACE_PLAYERS,
    defaultPlayers: defaultPlayerNames(2),
    minPlayers: 1,
    maxPlayers: MAX_TIMELINE_PLAYERS,
  });
  const { players: seats, setPlayers } = lobby;
  const decade = useDecadePlayers();
  const [target, setTarget] = useState<number>(DEFAULT_TARGET);
  /** Null for a game without chips. */
  const [startChips, setStartChips] = useState<number | null>(null);
  const [mode, setMode] = useState<TimelineRules['mode']>('versus');
  const [pace, setPace] = useState<Pace>(UNHURRIED);
  const rules: TimelineRules = mode === 'versus' ? { mode, target, startChips } : { mode };
  const mix = useDeckMix(firstDeck, decks);
  const { deck } = mix;
  const { game, gameNumber, start, rename, leave, ...play } = useTimelineGame(deck);
  const [dialog, setDialog] = useState<'help' | 'players' | 'restart' | 'leave' | null>(null);
  const closeDialog = () => setDialog(null);
  const phase = game?.phase ?? 'setup';
  const isRunning = phase !== 'setup' && phase !== 'finished';
  useWakeLock(isRunning);
  const drawn = `${gameNumber}-${game?.played.length ?? 0}`;
  useScreenFocus(`${phase}-${drawn}`);

  const seatNames = seats.map(({ name }) => name);
  const teams = useTimelineTeams(seatNames, mode === 'versus');
  const startWith = (sides: readonly TimelineSide[]) => {
    // Other players can need more songs than the playlists have or leave a team empty; the setup
    // says so.
    if (hasEmptyTeam(sides) || countFresh(deck) < songsNeeded(sides.length, rules)) leave();
    else start(sides, rules);
  };
  /** Pinned, so that a player who leaves later moves nobody else to another team. */
  const startAgain = () => startWith(decade.follow(teams.replace(seatNames), seatNames));

  const { setHomeAction, setMenuItems } = useHeaderLayout();
  useEffect(() => {
    setHomeAction(isRunning ? () => setDialog('leave') : phase === 'finished' ? leave : onExit);
    return () => setHomeAction(null);
  }, [isRunning, phase, leave, onExit, setHomeAction]);
  useEffect(() => {
    setMenuItems([
      ...(isRunning
        ? [
            playersItem(t, () => setDialog('players')),
            restartItem(t('games.tunetrace.timeline.restart'), () => setDialog('restart')),
          ]
        : []),
      howToPlayItem(t, () => setDialog('help'), { showAlways: true }),
    ]);
    return () => setMenuItems([]);
  }, [t, isRunning, setMenuItems]);

  return (
    <>
      {!game && (
        <SetupLayout>
          <TimelineSetup
            mix={mix}
            decks={decks}
            lobby={lobby}
            teams={teams}
            decade={decade}
            rules={rules}
            onMode={setMode}
            onTarget={setTarget}
            onStartChips={setStartChips}
            pace={pace}
            onPace={setPace}
            onStart={startAgain}
          />
        </SetupLayout>
      )}
      {game && (
        <GameLayout maxWidth="sm">
          {game.phase === 'finished' ? (
            <TimelineEnd
              game={game}
              deckId={deck.id}
              onChips={play.chips.add}
              onAgain={startAgain}
              onSetup={leave}
            />
          ) : (
            <TimelineRoundView
              key={drawn}
              turn={game}
              deck={deck}
              decks={decks}
              pace={pace}
              onPlace={play.place}
              onTimeUp={play.timeUp}
              onShow={play.show}
              onSkip={play.skip}
              onNext={play.next}
              onCorrect={play.correct}
              chipPlay={play.chips}
            />
          )}
        </GameLayout>
      )}
      <GameHelpDialog
        i18nKey="games.tunetrace.info"
        open={dialog === 'help'}
        onClose={closeDialog}
      />
      <LocalPlayersDialog
        open={dialog === 'players'}
        names={seatNames}
        maxPlayers={MAX_TIMELINE_PLAYERS}
        onRename={(names) => {
          setPlayers((now) => now.map((seat, i) => ({ ...seat, name: names[i] ?? seat.name })));
          rename(decade.follow(teams.rename(names), names, seatNames));
          closeDialog();
        }}
        onApply={(names, before) => {
          setPlayers((now) => names.map((name) => now.find((p) => p.name === name) ?? { name }));
          startWith(decade.follow(teams.replace(names, before), names, before));
          closeDialog();
        }}
        onClose={closeDialog}
      />
      <ConfirmDialog
        open={dialog === 'restart' || dialog === 'leave'}
        title={t(`games.tunetrace.timeline.${dialog === 'leave' ? 'leave' : 'restart'}_title`)}
        message={t(`games.tunetrace.${game?.mode === 'together' ? 'together' : 'timeline'}.lost`)}
        confirmText={t(`games.tunetrace.timeline.${dialog === 'leave' ? 'leave' : 'restart'}`)}
        confirmColor="error"
        onCancel={closeDialog}
        onConfirm={() => {
          if (dialog === 'leave') leave();
          else startAgain();
          closeDialog();
        }}
      />
    </>
  );
};
