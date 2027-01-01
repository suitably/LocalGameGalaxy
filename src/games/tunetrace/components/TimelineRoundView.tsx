/**
 * One turn with a timeline: hear the song, choose its gap, see the solution
 * [ID: GAME-TUNETRACE-TIMELINE-ROUND]
 */
import React, { useState } from 'react';
import { Alert, Button, Stack, Typography } from '@mui/material';
import SkipNextIcon from '@mui/icons-material/SkipNextRounded';
import { useTranslation } from 'react-i18next';
import type { ChipPlay } from '../hooks/useChips';
import { useVerdictText } from '../hooks/useVerdictText';
import { gapMarks } from '../logic/gapMarks';
import { verdictOf, type Verdict } from '../logic/gaps';
import { playersAfter } from '../logic/timeline';
import type { Deck, Song, TimelineTurn } from '../logic/types';
import { ChipActions } from './ChipActions';
import { ChipList } from './ChipList';
import { CorrectionDialog } from './CorrectionDialog';
import { SolutionCard } from './SolutionCard';
import { SongPlayer } from './SongPlayer';
import { TimelineScores } from './TimelineScores';
import { TimelineView } from './TimelineView';
import { TurnBar } from './TurnBar';

interface TimelineRoundViewProps {
  turn: TimelineTurn;
  deck: Deck;
  decks: readonly Deck[];
  onPlace: (gap: number) => void;
  /** Shows the solution; without a choice before, the song does not count. */
  onShow: () => void;
  onSkip: () => void;
  onNext: () => void;
  /** Keeps the corrected song, or with null what the list says. */
  onCorrect: (song: Song | null) => Promise<void>;
  chipPlay: ChipPlay;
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
  onShow,
  onSkip,
  onNext,
  onCorrect,
  chipPlay,
}) => {
  const { t } = useTranslation();
  const { song, playerId, target, chips } = turn;
  const [gap, setGap] = useState<number | null>(null);
  const [vetoerId, setVetoerId] = useState<string | null>(null);
  const [correcting, setCorrecting] = useState(false);
  const revealed = turn.phase === 'revealed';
  const verdict = revealed ? verdictOf(turn) : null;
  const players = revealed ? playersAfter(turn) : turn.players;
  const name = players.find(({ id }) => id === playerId)?.name ?? '';
  const verdictText = useVerdictText(turn);
  const marks = gapMarks(turn, chipPlay.takeBack);
  const isChoosing = turn.phase === 'placing' || (turn.phase === 'vetoing' && vetoerId !== null);

  const confirm = () => {
    if (gap === null) return;
    if (vetoerId === null) onPlace(gap);
    else chipPlay.veto(vetoerId, gap);
    setVetoerId(null);
    setGap(null);
  };
  const openCorrection = () => {
    onShow();
    setCorrecting(true);
  };

  return (
    <Stack spacing={2} sx={{ py: 2 }}>
      <Typography variant="h5" component="h2" align="center" sx={{ overflowWrap: 'anywhere' }}>
        {players.length > 1
          ? t('games.tunetrace.timeline.turn', { name })
          : t('games.tunetrace.play.question')}
      </Typography>
      {verdict && <Alert severity={SEVERITY[verdict]}>{verdictText}</Alert>}
      {chips && (
        <ChipActions
          turn={turn}
          chips={chips}
          chipPlay={chipPlay}
          vetoerId={vetoerId}
          onVetoer={(id) => {
            setVetoerId(id);
            setGap(null);
          }}
          onTaken={() => setGap(null)}
        />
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
        onGap={isChoosing ? setGap : undefined}
        marks={marks}
        newest={verdict === 'right' ? song.youtubeId : null}
      />
      {chips ? (
        <ChipList
          players={players}
          held={chips.held}
          onChips={chipPlay.add}
          target={target}
          currentId={playerId}
        />
      ) : (
        <TimelineScores players={players} target={target} currentId={playerId} />
      )}
      <TurnBar
        turn={turn}
        deck={deck}
        gap={gap}
        isVeto={vetoerId !== null}
        onConfirm={confirm}
        onShow={onShow}
        onNext={onNext}
      />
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
