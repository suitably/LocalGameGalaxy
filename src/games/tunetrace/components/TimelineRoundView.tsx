/**
 * One turn with a timeline: hear the song, choose its gap, see the solution
 * [ID: GAME-TUNETRACE-TIMELINE-ROUND]
 */
import React, { useState } from 'react';
import { Alert, Box, Button, Stack, Typography } from '@mui/material';
import SkipNextIcon from '@mui/icons-material/SkipNextRounded';
import { useTranslation } from 'react-i18next';
import type { ChipPlay } from '../hooks/useChips';
import { useTurnLimit } from '../hooks/useTurnLimit';
import { useVerdictText } from '../hooks/useVerdictText';
import { gapMarks } from '../logic/gapMarks';
import { isDecadeEnough, timelineOf, verdictOf, type Verdict } from '../logic/gaps';
import type { Pace } from '../logic/pace';
import { tableAfter } from '../logic/timeline';
import type { Deck, Song, TimelineTurn } from '../logic/types';
import { ChipActions } from './ChipActions';
import { ChipList } from './ChipList';
import { CorrectionDialog } from './CorrectionDialog';
import { SolutionCard } from './SolutionCard';
import { SongPlayer } from './SongPlayer';
import { TimelineScores } from './TimelineScores';
import { TimelineView } from './TimelineView';
import { TogetherScore } from './TogetherScore';
import { TurnBar } from './TurnBar';
import { TurnClock } from './TurnClock';

interface TimelineRoundViewProps {
  turn: TimelineTurn;
  deck: Deck;
  decks: readonly Deck[];
  pace: Pace;
  onPlace: (gap: number) => void;
  /** The time to choose a gap ran out. */
  onTimeUp: () => void;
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
  pace,
  onPlace,
  onTimeUp,
  onShow,
  onSkip,
  onNext,
  onCorrect,
  chipPlay,
}) => {
  const { t } = useTranslation();
  const { song, playerId } = turn;
  const [gap, setGap] = useState<number | null>(null);
  const [vetoerId, setVetoerId] = useState<string | null>(null);
  const [correcting, setCorrecting] = useState(false);
  const limit = useTurnLimit(pace.turnSeconds, onTimeUp);
  const revealed = turn.phase === 'revealed';
  const verdict = revealed ? verdictOf(turn) : null;
  const table = revealed ? tableAfter(turn) : turn;
  const { players } = table;
  const current = players.find(({ id }) => id === playerId);
  const members = current?.members;
  /** As they are now: `table` already has the chips of the next turn. */
  const chips = turn.mode === 'versus' ? turn.chips : null;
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
      <Box sx={{ textAlign: 'center', overflowWrap: 'anywhere' }}>
        <Typography variant="h5" component="h2">
          {players.length > 1
            ? t('games.tunetrace.timeline.turn', { name: current?.name })
            : t('games.tunetrace.play.question')}
        </Typography>
        {members && <Typography color="text.secondary">{members.join(', ')}</Typography>}
        {turn.phase === 'placing' && isDecadeEnough(turn, playerId) && (
          <Typography variant="body2" color="text.secondary">
            {t(`games.tunetrace.timeline.${members ? 'decade_turn_team' : 'decade_turn'}`)}
          </Typography>
        )}
      </Box>
      {/* Above the song: the shared timeline grows too long to look for the lives below it. */}
      {table.mode === 'together' && (
        <TogetherScore songs={table.songs.length} lives={table.lives} />
      )}
      {verdict && <Alert severity={SEVERITY[verdict]}>{verdictText}</Alert>}
      {turn.mode === 'versus' && chips && (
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
          clipSeconds={pace.clipSeconds}
          onStatus={limit.followSong}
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
        onGap={isChoosing ? setGap : undefined}
        marks={marks}
        newest={verdict === 'right' ? song.youtubeId : null}
      />
      {table.mode === 'versus' &&
        (chips ? (
          <ChipList
            players={table.players}
            held={chips.held}
            onChips={chipPlay.add}
            target={table.target}
            currentId={playerId}
          />
        ) : (
          <TimelineScores players={table.players} target={table.target} currentId={playerId} />
        ))}
      <TurnBar
        turn={turn}
        deck={deck}
        gap={gap}
        isVeto={vetoerId !== null}
        clock={
          turn.phase === 'placing' &&
          pace.turnSeconds > 0 && (
            <TurnClock seconds={pace.turnSeconds} endsAt={limit.endsAt} onTimeUp={limit.timeUp} />
          )
        }
        isResting={limit.isResting}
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
