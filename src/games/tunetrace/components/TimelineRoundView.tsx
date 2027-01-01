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
  isDecadeEnough,
  positionOf,
  tableAfter,
  timelineOf,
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
import { TogetherScore } from './TogetherScore';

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
  const { song, playerId } = turn;
  const [gap, setGap] = useState<number | null>(null);
  const [correcting, setCorrecting] = useState(false);
  const revealed = turn.phase === 'revealed';
  const verdict = revealed ? verdictOf(turn) : null;
  const position = revealed ? positionOf(turn) : null;
  const isOnlyDecade = revealed && position !== null && position !== turn.gap;
  const gapLabel = useGapLabel(timelineOf(turn, playerId));
  const table = revealed ? tableAfter(turn) : turn;
  const { players } = table;
  const name = players.find(({ id }) => id === playerId)?.name ?? '';
  const nextId = revealed ? upNext(turn, deck) : null;
  const nextName = players.find(({ id }) => id === nextId)?.name;

  const openCorrection = () => {
    onGiveAway();
    setCorrecting(true);
  };
  const verdictText = () => {
    if (isOnlyDecade) return t('games.tunetrace.timeline.right_decade');
    if (table.mode === 'versus' || verdict !== 'wrong')
      return t(`games.tunetrace.timeline.${verdict}`);
    return table.lives
      ? t('games.tunetrace.together.wrong', { count: table.lives })
      : t('games.tunetrace.together.wrong_last');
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
      {!revealed && isDecadeEnough(turn) && (
        <Typography variant="body2" color="text.secondary" align="center">
          {t('games.tunetrace.timeline.decade_turn')}
        </Typography>
      )}
      {/* Above the song: the shared timeline grows too long to look for the lives below it. */}
      {table.mode === 'together' && (
        <TogetherScore songs={table.songs.length} lives={table.lives} />
      )}
      {verdict && <Alert severity={SEVERITY[verdict]}>{verdictText()}</Alert>}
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
        songs={timelineOf(table, playerId)}
        gap={gap}
        onGap={revealed ? undefined : setGap}
        newest={position}
      />
      {table.mode === 'versus' && (
        <TimelineScores players={table.players} target={table.target} currentId={playerId} />
      )}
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
