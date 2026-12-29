import type { Note } from '../../logic/songVocals';

type Syllable = Pick<Note, 'text'>;

/** A letter of a script written from right to left. */
const RTL_LETTER =
  /[\p{Script=Hebrew}\p{Script=Arabic}\p{Script=Syriac}\p{Script=Thaana}\p{Script=Nko}]/u;

/** Direction a lyric line runs in: its first letter decides, whatever the app's language is. */
export function lineDirection(notes: readonly Syllable[]): 'ltr' | 'rtl' {
  for (const { text } of notes) {
    const letter = /\p{L}/u.exec(text);
    if (letter) return RTL_LETTER.test(letter[0]) ? 'rtl' : 'ltr';
  }
  return 'ltr';
}

/**
 * How the syllables of a line are laid out. The browser orders boxes by the line's direction and
 * never looks at the letters inside, so a line with letters written from right to left has to be
 * plain inline text: that also keeps a quote in the other direction in order and Arabic letters
 * joined across syllables.
 */
export function syllableDisplay(notes: readonly Syllable[]): 'inline' | 'inline-block' {
  return notes.some(({ text }) => RTL_LETTER.test(text)) ? 'inline' : 'inline-block';
}
