import { parseMusicXml } from '../musicXml';
import { parseXml } from './fixtures';

export const note = (step: string, duration: number, extra = '') =>
  `<note><pitch><step>${step}</step><octave>4</octave></pitch><duration>${duration}</duration><voice>1</voice>${extra}</note>`;
export const lyric = (n: number, txt: string, syllabic = 'single') =>
  `<lyric number="${n}"><syllabic>${syllabic}</syllabic><text>${txt}</text></lyric>`;
export const sound = (attrs: string) => `<direction><sound ${attrs}/></direction>`;
export const FORWARD = '<barline location="left"><repeat direction="forward"/></barline>';
export const BACKWARD = '<barline location="right"><repeat direction="backward"/></barline>';
export const WHOLE = note('C', 4);

/** One-part 4/4 score; the first bar carries the attributes. */
export function score(measures: string[], divisions = 1): string {
  const body = measures
    .map((m, i) => {
      const attrs =
        i === 0
          ? `<attributes><divisions>${divisions}</divisions><time><beats>4</beats><beat-type>4</beat-type></time></attributes>`
          : '';
      return `<measure number="${i + 1}">${attrs}${m}</measure>`;
    })
    .join('');
  return `<?xml version="1.0"?><score-partwise version="3.1"><part-list><score-part id="P1"><part-name>Voice</part-name></score-part></part-list><part id="P1">${body}</part></score-partwise>`;
}
export const parse = (measures: string[]) =>
  parseMusicXml(score(measures), 'nav.musicxml', parseXml);
