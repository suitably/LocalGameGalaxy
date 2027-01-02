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
import { LocalPlayersDialog } from '../../../modules/pass-and-play';
import { useDeckMix } from '../hooks/useDeckMix';
import { useTimelineGame } from '../hooks/useTimelineGame';
import { useTimelineSetup } from '../hooks/useTimelineSetup';
import { dropSavedTimeline, keepSavedTimeline, type SavedTimeline } from '../logic/savedTimeline';
import { hasEmptyTeam } from '../logic/teams';
import { countFresh, MAX_TIMELINE_PLAYERS, songsNeeded } from '../logic/timeline';
import type { Deck, TimelineSide } from '../logic/types';
import { TimelineEnd } from './TimelineEnd';
import { TimelineRoundView } from './TimelineRoundView';
import { TimelineSetup } from './TimelineSetup';

interface TimelineScreenProps {
  /** The playlists the game was opened with; the setup can change them. */
  firstDecks: readonly Deck[];
  /** The game that goes on; without one the setup comes first. */
  saved?: SavedTimeline;
  /** Every playlist of this device, with every correction made since. */
  decks: readonly Deck[];
  onExit: () => void;
}

export const TimelineScreen: React.FC<TimelineScreenProps> = ({
  firstDecks,
  saved,
  decks,
  onExit,
}) => {
  const { t } = useTranslation();
  const { names, setNames, change, options, ...setup } = useTimelineSetup(saved);
  const { teams, decade, rules, pace } = setup;
  const mix = useDeckMix(firstDecks, decks);
  const { chosen, deck } = mix;
  const { game, gameNumber, start, rename, leave, ...play } = useTimelineGame(deck, saved);
  useEffect(() => {
    if (game?.phase === 'finished') dropSavedTimeline();
    else if (game)
      keepSavedTimeline({ turn: game, deckIds: chosen.map(({ id }) => id), names, options });
  }, [game, chosen, names, options]);
  const [dialog, setDialog] = useState<'help' | 'players' | 'restart' | 'leave' | null>(null);
  const closeDialog = () => setDialog(null);
  const phase = game?.phase ?? 'setup';
  const isRunning = phase !== 'setup' && phase !== 'finished';
  useWakeLock(isRunning);
  const drawn = `${gameNumber}-${game?.played.length ?? 0}`;
  useScreenFocus(`${phase}-${drawn}`);

  const startWith = (sides: readonly TimelineSide[]) => {
    // Other players can need more songs than the playlists have or leave a team empty; the setup
    // says so.
    if (hasEmptyTeam(sides) || countFresh(deck) < songsNeeded(sides.length, rules)) leave();
    else start(sides, rules);
  };
  /** Pinned, so that a player who leaves later moves nobody else to another team. */
  const startAgain = () => startWith(decade.follow(teams.replace(names), names));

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
            {...setup}
            mix={mix}
            decks={decks}
            onChange={change}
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
        names={names}
        maxPlayers={MAX_TIMELINE_PLAYERS}
        onRename={(renamed) => {
          setup.lobby.setPlayers((now) =>
            now.map((seat, i) => ({ ...seat, name: renamed[i] ?? seat.name })),
          );
          rename(decade.follow(teams.rename(renamed), renamed, names));
          closeDialog();
        }}
        onApply={(others, before) => {
          setNames(others);
          startWith(decade.follow(teams.replace(others, before), others, before));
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
