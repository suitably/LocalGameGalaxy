import { DRUM_PERCUSSION_LANE } from '../../../../modules/music-score';
import { drumKeyOf, TOM_KEYS } from './drumLanes';

/** What the keys of this keyboard write, by `KeyboardEvent.code` (a `KeyboardLayoutMap`). */
export interface KeyboardLayout {
  get(code: string): string | undefined;
}

/** Keys that write something else on a German keyboard, for browsers that do not tell the layout. */
const US_KEYS: Record<string, string> = { Semicolon: ';', Quote: "'" };
const GERMAN_KEYS: Record<string, string> = { Semicolon: 'Ö', Quote: 'Ä' };

/**
 * What is printed on the drum key `code`: as the keyboard layout says, else as on the usual keyboard
 * of the app language (#2438).
 */
export function drumKeyLabel(
  code: string,
  language: string,
  layout: KeyboardLayout | null,
): string {
  const written = layout?.get(code);
  if (written) return written.toUpperCase();
  const keys = language.startsWith('de') ? GERMAN_KEYS : US_KEYS;
  return keys[code] ?? code.replace(/^Key/, '');
}

/** The key names in the help line `keys_drums`. */
export function drumHelpKeys(label: (code: string) => string) {
  const of = (lane: number) => label(drumKeyOf(lane, []) ?? '');
  return {
    cymbal: of(0),
    hihat: of(1),
    snare: of(2),
    toms: TOM_KEYS.map(label).join(' '),
    percussion: of(DRUM_PERCUSSION_LANE),
  };
}
