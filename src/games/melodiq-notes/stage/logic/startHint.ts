import type { StageInstrument } from './instruments';

/** The i18n key under `games.melodiq_notes.stage` that says how to play, with its count. */
export interface StartHint {
  key: string;
  count?: number;
}

/**
 * How the highlighted player plays on this device, for the start card: with the computer keys, or
 * on a touch device with the instrument drawn on the screen.
 */
export function startHint(
  instrument: Pick<StageInstrument, 'kind' | 'view'> | null,
  computerKeys: boolean,
): StartHint {
  // no local player: everyone plays on their own device
  if (!instrument) return { key: 'keys_remote' };
  const { kind, view } = instrument;
  if (!computerKeys) return { key: `touch_${view}` };
  if (view === 'keys') return { key: 'keys_keyboard' };
  if (view === 'strings') return { key: 'keys_strings', count: kind === 'guitar' ? 6 : 4 };
  return { key: `keys_${view}` };
}
