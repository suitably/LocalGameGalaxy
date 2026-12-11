import { createContext } from 'react';
import type { MelodiqParticipant } from '../types';
import type { ParticipantProfile } from '../components/queueParticipantTypes';
import type { QueueParticipantProfile } from '../logic/queueRoom';

/** The singers of the playing song and how to change them (host: local, phone: via the room). */
export interface CurrentSingers {
  participants?: MelodiqParticipant[] | null;
  /** Phones: who can be added, as the host lists it. */
  selectable?: ParticipantProfile[];
  toggle?: (deviceId: string, profile: QueueParticipantProfile) => void;
  reorder?: (startIndex: number, endIndex: number) => void;
}

export const CurrentSingersContext = createContext<CurrentSingers | null>(null);
