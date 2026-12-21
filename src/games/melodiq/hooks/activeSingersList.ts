import type { MelodiqParticipant } from '../types';

type List = MelodiqParticipant[] | null;
type ActiveListSetter = (value: List | ((prev: List) => List)) => void;

/**
 * The playing song's singers kept in a ref that is written synchronously, so a change made right
 * after a `set` builds on the new list instead of a stale render value.
 */
export function createActiveSingersList(
  initial: List,
  publish: (next: List) => void,
  persist: (next: MelodiqParticipant[]) => void,
  fallback: () => MelodiqParticipant[],
) {
  const ref = { current: initial };
  const set: ActiveListSetter = (value) => {
    const next = typeof value === 'function' ? value(ref.current) : value;
    ref.current = next;
    publish(next);
  };
  const update = (change: (list: MelodiqParticipant[]) => MelodiqParticipant[]) => {
    const next = change(ref.current ?? fallback());
    ref.current = next;
    persist(next);
    publish(next);
  };
  return { ref, set, update };
}
