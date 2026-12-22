import { useSearchParams } from 'react-router-dom';

/** The party room code of a Melodiq page (`room` on the host, `party` on a phone), from its route. */
export const usePartyRoomParam = (name: 'room' | 'party'): string | null =>
  useSearchParams()[0].get(name)?.toUpperCase().trim() || null;
