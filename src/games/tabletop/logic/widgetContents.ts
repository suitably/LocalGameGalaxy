import { parseRoutine, parseTriggers } from './routines';

const idList = (v: unknown): string[] =>
  Array.isArray(v) ? v.filter((id): id is string => typeof id === 'string') : [];

/** The lists and routines the reducers use without a check; whatever does not validate is empty. */
export function sanitizeContents(w: Record<string, unknown>): Record<string, unknown> {
  switch (w.type) {
    case 'holder':
      return { childIds: idList(w.childIds) };
    case 'deck': {
      const cardIds = idList(w.cardIds);
      return { cardIds, cardCount: cardIds.length };
    }
    case 'bag':
      return w.itemIds === undefined ? {} : { itemIds: idList(w.itemIds) };
    case 'button': {
      const routine = parseRoutine(w.routine ?? []);
      const triggers = w.triggers === undefined ? undefined : parseTriggers(w.triggers);
      return {
        routine: routine.ok ? routine.routine : [],
        ...(triggers ? { triggers: triggers.ok ? triggers.triggers : [] } : {}),
      };
    }
    default:
      return {};
  }
}
