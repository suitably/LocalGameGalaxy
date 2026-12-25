import React, { useMemo, useRef, useState } from 'react';
import { Alert, Box, CircularProgress, IconButton, TextField, Tooltip } from '@mui/material';
import LightbulbRoundedIcon from '@mui/icons-material/LightbulbRounded';
import SendRoundedIcon from '@mui/icons-material/SendRounded';
import { useTranslation } from 'react-i18next';
import { ExcalidrawViewer } from './ExcalidrawViewer';
import { HintWordSlots } from './HintWordSlots';
import { HintLetterChips, type LetterEntry } from './HintLetterChips';
import { normalize } from '../logic/lingo';
import type { GuessArtRound, HintResult } from '../logic/types';
import { useGuessArtHints } from '../hooks/useGuessArtHints';
import { keepPoolLetters, limitToSlots } from '../logic/hintLetters';
import { onHover } from '../../../lib/hover';

interface GuessPanelProps {
  currentRound: GuessArtRound | null;
  onSubmitGuess: (guess: string) => Promise<{ correct: boolean }>;
  onRequestHint: () => Promise<{ hint?: HintResult; exhausted?: boolean }>;
}

export const GuessPanel: React.FC<GuessPanelProps> = ({
  currentRound,
  onSubmitGuess,
  onRequestHint,
}) => {
  const { t } = useTranslation();
  const { guess, setGuess, hintStage, hintLetters } = useGuessArtHints(currentRound);
  const [submitting, setSubmitting] = useState<boolean>(false);
  const [requestingHint, setRequestingHint] = useState<boolean>(false);
  const [feedback, setFeedback] = useState<{
    type: 'error' | 'warning' | 'info';
    text: string;
  } | null>(null);
  // Guesses of this round that were evaluated; a failed submit can be sent again.
  const knownGuessesRef = useRef({ roundId: '', guesses: new Set<string>() });

  const slots = useMemo(
    () => (hintStage > 0 ? (currentRound?.wordMask ?? []) : []),
    [hintStage, currentRound],
  );
  const fitToSlots = (value: string) => (slots.length > 0 ? limitToSlots(value, slots) : value);

  const handleHintClick = async () => {
    if (hintStage >= 2 || requestingHint) return;
    setRequestingHint(true);
    try {
      // The round brings the new hint stage and letters (useGuessArtHints).
      await onRequestHint();
    } catch (err) {
      setFeedback({
        type: 'error',
        text: err instanceof Error ? err.message : t('guessart.hintFailed'),
      });
    } finally {
      setRequestingHint(false);
    }
  };

  const handleLetterChipClick = (entry: LetterEntry) => {
    if (entry.used) return;
    setGuess((prev) => fitToSlots(prev + entry.letter));
  };

  const handleLetterRemove = (index: number) => {
    setGuess(guess.slice(0, index) + guess.slice(index + 1));
  };

  const handleSubmit = async () => {
    const trimmed = guess.trim();
    if (!trimmed) return;

    const norm = normalize(trimmed);
    const roundId = currentRound?.id ?? '';
    if (knownGuessesRef.current.roundId !== roundId) {
      knownGuessesRef.current = { roundId, guesses: new Set() };
    }
    const { guesses } = knownGuessesRef.current;
    if (guesses.has(norm)) {
      setFeedback({
        type: 'warning',
        text: t('guessart.repeatedGuess'),
      });
      return;
    }

    setSubmitting(true);
    setFeedback(null);
    try {
      const result = await onSubmitGuess(trimmed);
      guesses.add(norm);
      if (!result.correct) {
        setFeedback({
          type: 'error',
          text: t('guessart.wrongGuess'),
        });
        // Reset guess input for next attempt
        setGuess('');
      }
    } catch (err) {
      setFeedback({
        type: 'error',
        text: err instanceof Error ? err.message : t('guessart.guessFailed'),
      });
    } finally {
      setSubmitting(false);
    }
  };

  const hintLabel = hintStage >= 2 ? t('guessart.noMoreHints') : t('guessart.getHint');

  return (
    <Box
      sx={{
        flexGrow: 1,
        minHeight: 0,
        display: 'flex',
        flexDirection: 'column',
        height: '100%',
        // Desktop: the input row and the hints stay together instead of spanning the window.
        width: '100%',
        maxWidth: 'md',
        mx: 'auto',
      }}
    >
      <Box sx={{ flexGrow: 1, minHeight: 0, height: '100%', position: 'relative' }}>
        <ExcalidrawViewer data={currentRound?.canvasData} />
      </Box>

      {feedback && (
        <Alert severity={feedback.type} onClose={() => setFeedback(null)} sx={{ my: 1 }}>
          {feedback.text}
        </Alert>
      )}

      {/* Hint Slots */}
      {slots.length > 0 && (
        <HintWordSlots mask={slots} guess={guess} onRemoveLetter={handleLetterRemove} />
      )}

      {/* Hint Letters Pool */}
      {hintStage >= 2 && hintLetters.length > 0 && (
        <HintLetterChips letters={hintLetters} onLetterClick={handleLetterChipClick} />
      )}

      {/* Input Bar */}
      <Box sx={{ display: 'flex', alignItems: 'center', gap: 1.5, pt: 1.5, pb: 1 }}>
        <Tooltip title={hintLabel}>
          <span>
            <IconButton
              color="warning"
              aria-label={hintLabel}
              onClick={handleHintClick}
              disabled={hintStage >= 2 || requestingHint}
              sx={{
                width: 52,
                height: 52,
                bgcolor: 'background.paper',
                border: '1px solid',
                borderColor: 'divider',
              }}
            >
              {requestingHint ? <CircularProgress size={20} /> : <LightbulbRoundedIcon />}
            </IconButton>
          </span>
        </Tooltip>

        <TextField
          fullWidth
          value={guess}
          onChange={(e) => {
            const val = e.target.value;
            let finalVal = val;
            if (hintStage >= 2 && currentRound?.hintLetters) {
              finalVal = keepPoolLetters(val, currentRound.hintLetters);
            }
            setGuess(fitToSlots(finalVal));
          }}
          placeholder={t('guessart.guessPlaceholder')}
          slotProps={{ htmlInput: { 'aria-label': t('guessart.guessPlaceholder') } }}
          onKeyDown={(e) => {
            if (e.key === 'Enter') {
              e.preventDefault();
              handleSubmit();
            }
          }}
          disabled={submitting}
          autoComplete="off"
        />

        <IconButton
          color="primary"
          aria-label={t('guessart.submitGuess')}
          onClick={handleSubmit}
          disabled={submitting || !guess.trim()}
          sx={{
            width: 52,
            height: 52,
            bgcolor: 'primary.main',
            color: 'primary.contrastText',
            ...onHover({ bgcolor: 'primary.dark' }, { bgcolor: 'primary.main' }),
            '&.Mui-disabled': { bgcolor: 'action.disabledBackground', color: 'action.disabled' },
          }}
        >
          {submitting ? <CircularProgress size={22} color="inherit" /> : <SendRoundedIcon />}
        </IconButton>
      </Box>
    </Box>
  );
};
