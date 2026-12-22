/**
 * The own board and keyboard during a race round [ID: COMP-WORDLE-RACE-BOARD]
 */
import React from 'react';
import { Box, Typography } from '@mui/material';
import { useTranslation } from 'react-i18next';
import { useRaceInput } from '../../hooks/useRaceInput';
import { wordleEngine } from '../../logic/wordleEngine';
import { RACE_MAX_GUESSES, type RaceView } from '../../logic/wordleRace';
import { WordleBoard } from '../WordleBoard';
import { WordleKeyboard } from '../WordleKeyboard';
import { WordleToast } from '../WordleToast';

interface Props {
  view: RaceView;
  me: NonNullable<RaceView['me']>;
  onGuess: (guess: string) => void;
}

export const RaceBoard: React.FC<Props> = ({ view, me, onGuess }) => {
  const { t } = useTranslation();
  const { input, message, addLetter, removeLetter, submit } = useRaceInput({
    lang: view.lang,
    round: view.round,
    guesses: me.guesses,
    onGuess,
  });
  const solved = me.evaluations.some((row) => row.every((l) => l.status === 'correct'));
  const done = solved || me.guesses.length >= RACE_MAX_GUESSES;

  return (
    <Box sx={{ display: 'flex', flexDirection: 'column', alignItems: 'center' }}>
      {message && <WordleToast message={message} status="playing" />}
      <WordleBoard
        guesses={me.guesses}
        evaluations={me.evaluations}
        currentInput={input}
        isShaking={message !== null}
      />
      {done ? (
        <Typography role="status" fontWeight={700} textAlign="center">
          {t(solved ? 'wordle.room.solved_waiting' : 'wordle.room.out_waiting')}
        </Typography>
      ) : (
        <WordleKeyboard
          onChar={addLetter}
          onDelete={removeLetter}
          onEnter={() => void submit()}
          keyStatuses={wordleEngine.getKeyStatuses(me.evaluations)}
          language={view.lang}
        />
      )}
    </Box>
  );
};
