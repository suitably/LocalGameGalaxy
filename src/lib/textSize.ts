/**
 * Larger type for this device [ID: LIB-TEXT-SIZE]
 *
 * One global setting with three steps. It scales the root font size, so every `rem` size (the
 * whole MUI type scale) grows with it, on top of the browser's own font setting.
 */
import { STORAGE_KEYS, storage } from './storage';

export type TextSize = 'standard' | 'large' | 'xlarge';

export const TEXT_SIZES: readonly TextSize[] = ['standard', 'large', 'xlarge'];

const SCALE: Record<TextSize, number> = { standard: 1, large: 1.15, xlarge: 1.3 };

export function parseTextSize(raw: string | null | undefined): TextSize {
  return TEXT_SIZES.includes(raw as TextSize) ? (raw as TextSize) : 'standard';
}

export function loadTextSize(): TextSize {
  return parseTextSize(storage.get(STORAGE_KEYS.TEXT_SIZE));
}

/** The factor for sizes that are computed in pixels (playing cards). */
export function currentTextScale(): number {
  return SCALE[loadTextSize()];
}

export function applyTextSize(size: TextSize): void {
  // A percentage keeps the font size the user set in the browser as the base.
  document.documentElement.style.fontSize = size === 'standard' ? '' : `${SCALE[size] * 100}%`;
}

export function saveTextSize(size: TextSize): void {
  storage.set(STORAGE_KEYS.TEXT_SIZE, size);
  applyTextSize(size);
}
