/**
 * The one button that takes a turn on: place, place a chip, show the solution, next
 * [ID: GAME-TUNETRACE-TURN-BAR]
 */
import React from 'react';
import CheckIcon from '@mui/icons-material/CheckRounded';
import SkipNextIcon from '@mui/icons-material/SkipNextRounded';
import VisibilityIcon from '@mui/icons-material/VisibilityRounded';
import { useTranslation } from 'react-i18next';
import { StartGameBar } from '../../../components/games/StartGameBar';
import { useGapLabel } from '../hooks/useGapLabel';
import { timelineOf } from '../logic/gaps';
import { upNext } from '../logic/timeline';
import type { Deck, TimelineTurn } from '../logic/types';

interface TurnBarProps {
  turn: TimelineTurn;
  deck: Deck;
  /** The gap tapped so far, by the player on turn or for a veto. */
  gap: number | null;
  /** Somebody is choosing a gap for a chip. */
  isVeto: boolean;
  /** The time left to choose a gap. */
  clock?: React.ReactNode;
  /** "Next song" waits a moment. */
  isResting: boolean;
  onConfirm: () => void;
  onShow: () => void;
  onNext: () => void;
}

/** Every step has its own key: the pressed button is gone with it, so the focus moves to the top. */
export const TurnBar: React.FC<TurnBarProps> = ({
  turn,
  deck,
  gap,
  isVeto,
  clock,
  isResting,
  onConfirm,
  onShow,
  onNext,
}) => {
  const { t } = useTranslation();
  const gapLabel = useGapLabel(timelineOf(turn, turn.playerId));

  if (turn.phase === 'revealed') {
    const players: readonly { id: string; name: string }[] = turn.players;
    const nextId = upNext(turn, deck);
    const name = players.find(({ id }) => id === nextId)?.name;
    const label =
      players.length > 1
        ? t('games.tunetrace.timeline.next_for', { name })
        : t('games.tunetrace.play.next');
    return (
      <StartGameBar
        key="next"
        label={name ? label : t('games.tunetrace.timeline.show_result')}
        icon={name ? <SkipNextIcon /> : <CheckIcon />}
        disabled={isResting}
        onClick={onNext}
      />
    );
  }
  if (turn.phase === 'vetoing' && !isVeto) {
    return (
      <StartGameBar
        key="show"
        label={t('games.tunetrace.play.reveal')}
        icon={<VisibilityIcon />}
        onClick={onShow}
      />
    );
  }
  const isTeam = turn.players.some(({ members }) => members);
  const placeHint = t(`games.tunetrace.timeline.${isTeam ? 'place_hint_team' : 'place_hint'}`);
  const hint = isVeto ? t('games.tunetrace.chips.gap_hint') : placeHint;
  return (
    <StartGameBar
      key={isVeto ? 'veto' : 'place'}
      label={t(isVeto ? 'games.tunetrace.chips.place' : 'games.tunetrace.timeline.place')}
      icon={<CheckIcon />}
      disabled={gap === null}
      hint={
        <>
          {clock}
          {gap === null ? hint : gapLabel(gap)}
        </>
      }
      onClick={onConfirm}
    />
  );
};
