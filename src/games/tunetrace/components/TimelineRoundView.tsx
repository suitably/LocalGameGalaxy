/**
 * One turn with a timeline: hear the song, choose its gap, see the solution
 * [ID: GAME-TUNETRACE-TIMELINE-ROUND]
 */
import React, { useState } from 'react';
import { Alert, Button, Stack, Typography } from '@mui/material';
import CheckIcon from '@mui/icons-material/CheckRounded';
import SkipNextIcon from '@mui/icons-material/SkipNextRounded';
import { useTranslation } from 'react-i18next';
import { StartGameBar } from '../../../components/games/StartGameBar';
import { useGapLabel } from '../hooks/useGapLabel';
import {
  playerOfTurn,
  playersAfter,
  positionOf,
  songsOfTurn,
  upNext,
  verdictOf,
  type Verdict,
} from '../logic/timeline';
import type { Deck, PlacingTurn, RevealedTurn, Song } from '../logic/types';
import { CorrectionDialog } from './CorrectionDialog';
import { SolutionCard } from './SolutionCard';
import { SongPlayer } from './SongPlayer';
import { TimelineScores } from './TimelineScores';
import { TimelineView } from './TimelineView';

interface TimelineRoundViewProps {
  turn: PlacingTurn | RevealedTurn;
  deck: Deck;
  decks: readonly Deck[];
  onPlace: (gap: number) => void;
  /** Shows the solution without a choice; the song does not count. */
  onGiveAway: () => void;
  onSkip: () => void;
  onNext: () => void;
  /** Keeps the corrected song, or with null what the list says. */
  onCorrect: (song: Song | null) => Promise<void>;
}

const SEVERITY: Record<Verdict, 'success' | 'error' | 'info'> = {
  right: 'success',
  wrong: 'error',
  void: 'info',
};

/** Give it a `key` per song drawn, so that the choice starts anew. */
export const TimelineRoundView: React.FC<TimelineRoundViewProps> = ({
  turn,
  deck,
  decks,
  onPlace,
  onGiveAway,
  onSkip,
  onNext,
  onCorrect,
}) => {
  const { t } = useTranslation();
  const { song, playerId, target } = turn;
  const [gap, setGap] = useState<number | null>(null);
  const [correcting, setCorrecting] = useState(false);
  const revealed = turn.phase === 'revealed';
  const verdict = revealed ? verdictOf(turn) : null;
  const position = revealed ? positionOf(turn) : null;
  const isOnlyDecade = revealed && position !== null && position !== turn.gap;
  const before = songsOfTurn(turn);
  const gapLabel = useGapLabel(before);
  const players = revealed ? playersAfter(turn) : turn.players;
  const name = players.find(({ id }) => id === playerId)?.name ?? '';
  const nextId = revealed ? upNext(turn, deck) : null;
  const nextName = players.find(({ id }) => id === nextId)?.name;

  const openCorrection = () => {
    onGiveAway();
    setCorrecting(true);
  };
  const nextLabel = () => {
    if (!nextName) return t('games.tunetrace.timeline.show_result');
    return players.length > 1
      ? t('games.tunetrace.timeline.next_for', { name: nextName })
      : t('games.tunetrace.play.next');
  };

  return (
    <Stack spacing={2} sx={{ py: 2 }}>
      <Typography variant="h5" component="h2" align="center" sx={{ overflowWrap: 'anywhere' }}>
        {players.length > 1
          ? t('games.tunetrace.timeline.turn', { name })
          : t('games.tunetrace.play.question')}
      </Typography>
      {!revealed && playerOfTurn(turn)?.decadeIsEnough && (
        <Typography variant="body2" color="text.secondary" align="center">
          {t('games.tunetrace.timeline.decade_turn')}
        </Typography>
      )}
      {verdict && (
        <Alert severity={SEVERITY[verdict]}>
          {t(`games.tunetrace.timeline.${isOnlyDecade ? 'right_decade' : verdict}`)}
        </Alert>
      )}
      {/* Silent while another video is tried in the dialog. */}
      {!correcting && (
        <SongPlayer
          key={song.youtubeId}
          song={song}
          decks={decks}
          revealed={revealed}
          onCorrect={openCorrection}
          fallback={
            !revealed && (
              <Button variant="outlined" startIcon={<SkipNextIcon />} onClick={onSkip}>
                {t('games.tunetrace.timeline.skip')}
              </Button>
            )
          }
        />
      )}
      {revealed && <SolutionCard song={song} />}
      {revealed && (
        <Button size="small" onClick={openCorrection}>
          {t('games.tunetrace.correct.title')}
        </Button>
      )}
      <TimelineView
        songs={players.find(({ id }) => id === playerId)?.songs ?? []}
        gap={gap}
        onGap={revealed ? undefined : setGap}
        newest={position}
      />
      <TimelineScores players={players} target={target} currentId={playerId} />
      {/* Two keys: the pressed button is gone with the solution, so the focus moves to the top. */}
      {revealed ? (
        <StartGameBar
          key="next"
          label={nextLabel()}
          icon={nextName ? <SkipNextIcon /> : <CheckIcon />}
          onClick={onNext}
        />
      ) : (
        <StartGameBar
          key="place"
          label={t('games.tunetrace.timeline.place')}
          icon={<CheckIcon />}
          disabled={gap === null}
          hint={gap === null ? t('games.tunetrace.timeline.place_hint') : gapLabel(gap)}
          onClick={() => gap !== null && onPlace(gap)}
        />
      )}
      {correcting && (
        <CorrectionDialog
          song={song}
          decks={decks}
          onSave={onCorrect}
          onClose={() => setCorrecting(false)}
        />
      )}
    </Stack>
  );
};
