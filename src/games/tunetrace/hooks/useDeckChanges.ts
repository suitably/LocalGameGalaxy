import { useMemo } from 'react';
import { useLiveQuery } from 'dexie-react-hooks';
import { changesOf, sentNumbers } from '../logic/changes';
import { loadOwnChanges } from '../logic/library';
import type { Deck, OwnChanges } from '../logic/types';

const NONE: OwnChanges = { corrections: [], added: [], removals: [] };

/** What the user changed in the deck, and the cards whose change was submitted. */
export function useDeckChanges(deck: Deck) {
  const own = useLiveQuery(() => loadOwnChanges(deck.id).catch(() => NONE), [deck.id], NONE);
  return useMemo(() => {
    const changes = changesOf(deck, own);
    return { changes, sent: sentNumbers(deck, changes) };
  }, [deck, own]);
}
