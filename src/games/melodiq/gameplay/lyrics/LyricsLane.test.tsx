// @vitest-environment happy-dom
import { act } from 'react';
import { createRoot, type Root } from 'react-dom/client';
import { afterEach, beforeEach, describe, expect, it } from 'vitest';
import { ThemeProvider } from '@mui/material/styles';
import { appTheme } from '../../../../lib/theme';
import type { Note } from '../../logic/songVocals';
import { LyricsLane } from './LyricsLane';

/** One note per beat; `-` ends the line. */
const song = (...syllables: string[]) =>
  syllables.map((text, start) => ({
    type: text === '-' ? '-' : ':',
    start,
    duration: 1,
    pitch: 60,
    text,
  })) as Note[];

/*
 * The DOM here has no layout: these tests pin the direction and the inline flow the browser needs
 * to order the text, not the order on the screen.
 */
describe('LyricsLane: direction of the lines', () => {
  let host: HTMLDivElement;
  let root: Root;

  beforeEach(() => {
    host = document.createElement('div');
    document.body.append(host);
    root = createRoot(host);
  });
  afterEach(() => {
    act(() => root.unmount());
    host.remove();
  });

  const show = (notes: Note[], align: 'left' | 'center' | 'right' = 'center') =>
    act(() =>
      root.render(
        <ThemeProvider theme={appTheme}>
          <LyricsLane notes={notes} currentBeat={0} color="#ff4081" bpm={120} align={align} />
        </ThemeProvider>,
      ),
    );
  const lines = () => [...host.querySelectorAll<HTMLElement>('[dir]')];
  const displays = (line: HTMLElement) =>
    new Set([...line.querySelectorAll('span')].map((span) => getComputedStyle(span).display));

  it('runs the active and the next line from right to left for Hebrew', () => {
    show(song('ירו', 'שלים ', 'של ', 'זהב', '-', 'הלי', 'לה'));
    expect(lines().map((l) => [l.dir, l.textContent])).toEqual([
      ['rtl', 'ירושלים של זהב'],
      ['rtl', 'הלילה'],
    ]);
    // Boxes would be ordered by the line alone and cut the joined letters of Arabic
    for (const line of lines()) expect(displays(line)).toEqual(new Set(['inline']));
  });

  it('decides per line and keeps lines without such letters as they were', () => {
    show(song('Hel', 'lo ', 'you', '-', 'حبي', 'بي'));
    expect(lines().map((l) => l.dir)).toEqual(['ltr', 'rtl']);
    expect(displays(lines()[0])).toEqual(new Set(['inline-block']));
  });

  it('keeps the side of a duet lane', () => {
    show(song('של', 'ום'), 'left');
    expect(getComputedStyle(lines()[0]).textAlign).toBe('left');
  });
});
