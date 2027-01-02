import { strToU8, zipSync } from 'fflate';
import { describe, expect, it } from 'vitest';
import { decodeText } from '../decodeText';
import { parseMidi } from '../midi';
import { readScoreBytes } from '../readScore';
import { REPEAT_SCORE, buildMidi, parseXml, vlq } from './fixtures';

const utf16 = (text: string, littleEndian: boolean) => {
  const bytes = new Uint8Array(2 + text.length * 2);
  const view = new DataView(bytes.buffer);
  view.setUint16(0, 0xfeff, littleEndian);
  for (let i = 0; i < text.length; i++) view.setUint16(2 + i * 2, text.charCodeAt(i), littleEndian);
  return bytes;
};

describe('files that are not UTF-8 (#2605)', () => {
  const score = REPEAT_SCORE.replace('UTF-8', 'UTF-16').replace('Test Song', 'Für Elise');

  it.each([
    ['little endian', true],
    ['big endian', false],
  ])('reads MusicXML saved as UTF-16, %s', (_, littleEndian) => {
    const { song, xml } = readScoreBytes('a.musicxml', utf16(score, littleEndian).buffer, parseXml);
    expect(song.title).toBe('Für Elise');
    // kept and exported as UTF-8, so the text must not claim UTF-16 any more
    expect(xml).toMatch(/^<\?xml version="1.0"\?>/);
  });

  it('reads UTF-16 MusicXML inside an .mxl', () => {
    const mxl = zipSync({ 'score.xml': utf16(score, true) });
    const { song } = readScoreBytes('a.mxl', new Uint8Array(mxl).buffer, parseXml);
    expect(song.title).toBe('Für Elise');
  });

  it('keeps the umlauts of a UTF-8 text with one damaged byte', () => {
    const bytes = new Uint8Array([...strToU8('Die Ärzte, für dich '), 0xfc]);
    expect(decodeText(bytes)).toBe('Die Ärzte, für dich \uFFFD');
  });

  const meta = (type: number, bytes: ArrayLike<number>) => [
    ...vlq(0),
    0xff,
    type,
    ...vlq(bytes.length),
    ...Array.from(bytes),
  ];
  const midi = (name: ArrayLike<number>, lyric: ArrayLike<number>) => {
    const note = [...vlq(0), 0x90, 60, 100, ...vlq(480), 0x80, 60, 0];
    const track = [...meta(3, name), ...meta(5, lyric), ...note];
    return parseMidi(buildMidi(480, [track]), 'a.mid').parts[0];
  };

  it('reads MIDI lyrics and track names in Latin-1', () => {
    const part = midi([0x46, 0x6c, 0xf6, 0x74, 0x65], [0x66, 0xfc, 0x72]);
    expect(part.name).toBe('Flöte');
    expect(part.notes[0].syl).toBe('für');
  });

  it('reads MIDI lyrics and track names in UTF-8', () => {
    const part = midi(strToU8('Flöte'), strToU8('für'));
    expect(part.name).toBe('Flöte');
    expect(part.notes[0].syl).toBe('für');
  });
});
