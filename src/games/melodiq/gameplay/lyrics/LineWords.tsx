import React from 'react';
import { Box } from '@mui/material';
import type { Note } from '../../logic/songVocals';
import { syllableDisplay } from '../../../../modules/music-score';
import { groupNotesIntoWords } from '../logic/lyricsFit';

type SyllableDisplay = ReturnType<typeof syllableDisplay>;

interface LineWordsProps {
  notes: Note[];
  /** `display` is what the syllable's element must use, see `syllableDisplay`. */
  renderNote: (note: Note, key: string, display: SyllableDisplay) => React.ReactNode;
}

/** A line's syllables, grouped so wrapping can only happen between words. */
export const LineWords: React.FC<LineWordsProps> = ({ notes, renderNote }) => {
  const display = syllableDisplay(notes);
  return (
    <>
      {groupNotesIntoWords(notes).map((word, wordIndex) => (
        <React.Fragment key={wordIndex}>
          <Box component="span" sx={{ display, whiteSpace: 'nowrap' }}>
            {word.map((note, noteIndex) => renderNote(note, `${wordIndex}-${noteIndex}`, display))}
          </Box>
          <wbr />
        </React.Fragment>
      ))}
    </>
  );
};
