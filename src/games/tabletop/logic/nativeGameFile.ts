/**
 * Games this app exported itself [ID: LOGIC-TABLETOP-NATIVE-GAME-FILE]
 *
 * "Export as .json" writes a `TabletopGameDefinition`. Read back, it is already in our schema, so
 * it is only validated — never run through the VirtualTabletop/PCIO converter, which would
 * re-layer the stacking order and drop routines.
 */
import type { TabletopGameDefinition } from './types';
import { validateAndSanitizeGame, type RawTabletopGameInput } from './gameValidator';
import { isRecord } from '../../../lib/utils/isRecord';

/** Our own export: `supportedModes`, a `table` and widgets that already carry a `zIndex`. */
export function isNativeGameFile(json: unknown): boolean {
  if (!isRecord(json) || !Array.isArray(json.supportedModes)) return false;
  if (!isRecord(json.table) || !isRecord(json.widgets)) return false;
  return Object.values(json.widgets).every(
    (w) => isRecord(w) && typeof w.type === 'string' && typeof w.zIndex === 'number',
  );
}

/** The game of a native export; the validator empties routines and triggers that do not validate. */
export const parseNativeGameFile = (json: unknown, fallbackName?: string): TabletopGameDefinition =>
  validateAndSanitizeGame(json as RawTabletopGameInput, fallbackName);
