/**
 * Question round on the archivist's device: timer, answer buttons, peek at the word [ID: GAME-WHISPERWORD-QUESTIONS]
 */
import React, { useState } from 'react';
import { Box, Button, Paper, Stack, Typography } from '@mui/material';
import PauseIcon from '@mui/icons-material/PauseRounded';
import PlayArrowIcon from '@mui/icons-material/PlayArrowRounded';
import CelebrationIcon from '@mui/icons-material/CelebrationRounded';
import { useTranslation } from 'react-i18next';
import { scoreText } from '../../../lib/themeTokens';
import type { Answer, AnswerCounts } from '../logic/types';
import { ANSWER_BUDGET, answersGiven } from '../logic/whisperword';
import { usePausableCountdown, type CountdownClock } from '../../../hooks/usePausableCountdown';
import { formatClock } from '../../../lib/utils/formatClock';

interface QuestionViewProps {
  archivistName: string;
  word: string;
  timerSeconds: number;
  /** Where the clock stands, e.g. after a reload. */
  clock: CountdownClock;
  onClock: (clock: CountdownClock) => void;
  answers: AnswerCounts;
  onAnswer: (answer: Answer) => void;
  onSolved: () => void;
  onTimeUp: () => void;
}

const ANSWERS: ReadonlyArray<{ id: Answer; color: 'success' | 'error' | 'warning' }> = [
  { id: 'yes', color: 'success' },
  { id: 'no', color: 'error' },
  { id: 'maybe', color: 'warning' },
];

export const QuestionView: React.FC<QuestionViewProps> = ({
  archivistName,
  word,
  timerSeconds,
  clock,
  onClock,
  answers,
  onAnswer,
  onSolved,
  onTimeUp,
}) => {
  const { t } = useTranslation();
  const timer = usePausableCountdown(timerSeconds, onTimeUp, { from: clock, onClock });
  const [wordShown, setWordShown] = useState(false);

  return (
    <Paper variant="outlined" sx={{ maxWidth: 'sm', mx: 'auto', p: 3, borderRadius: 3 }}>
      <Stack spacing={2.5} alignItems="center" textAlign="center">
        <Typography color="text.secondary">
          {t('games.whisperword.questions.hint', { name: archivistName })}
        </Typography>
        <Typography
          variant="h2"
          sx={{ ...scoreText, color: timer.left < 30 ? 'error.main' : 'text.primary' }}
        >
          {formatClock(timer.left)}
        </Typography>
        <Typography>
          {t('games.whisperword.questions.answers_left', {
            count: ANSWER_BUDGET - answersGiven(answers),
          })}
        </Typography>
        <Box sx={{ display: 'grid', gridTemplateColumns: 'repeat(3, 1fr)', gap: 1, width: '100%' }}>
          {ANSWERS.map(({ id, color }) => (
            <Button
              key={id}
              variant="contained"
              color={color}
              disabled={timer.paused}
              onClick={() => onAnswer(id)}
              sx={{ py: 2, flexDirection: 'column', textTransform: 'none' }}
            >
              <Typography variant="h6" component="span">
                {t(`games.whisperword.questions.${id}`)}
              </Typography>
              <Typography component="span" sx={scoreText}>
                {answers[id]}
              </Typography>
            </Button>
          ))}
        </Box>
        <Button
          variant="contained"
          size="large"
          fullWidth
          startIcon={<CelebrationIcon />}
          onClick={onSolved}
        >
          {t('games.whisperword.questions.solved')}
        </Button>
        <Stack direction="row" spacing={1}>
          <Button
            startIcon={timer.paused ? <PlayArrowIcon /> : <PauseIcon />}
            onClick={timer.togglePaused}
          >
            {t(
              timer.paused
                ? 'games.whisperword.questions.resume'
                : 'games.whisperword.questions.pause',
            )}
          </Button>
          <Button onClick={() => setWordShown((s) => !s)}>
            {wordShown ? word : t('games.whisperword.questions.peek')}
          </Button>
        </Stack>
      </Stack>
    </Paper>
  );
};
