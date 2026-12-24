import { useCallback, useMemo, useState } from 'react';
import { useTranslation } from 'react-i18next';
import { storage, STORAGE_KEYS } from '../../../lib/storage';
import { requestAudioInputs, slotsWithMicrophone } from '../../../modules/audio';
import {
  nextLastSingers,
  readLastSingers,
  withLocalSinger,
  writeLastSingers,
} from '../logic/lastSingers';
import { readSlotList } from '../logic/persistedState';
import type { MelodiqParticipant } from '../types';
import type { MelodiqView } from './useMelodiqNavigation';
import { loadOrCreateProfiles } from './useProfiles';

/** What came of switching this device's microphone on. */
export type MicrophoneResult = 'on' | 'denied' | 'unavailable';

/** How the host gets a singer for the song on stage (#1285); the session asks, this does it. */
export interface SingerSetup {
  /**
   * Asks for the permission, switches a microphone on and lists a singer for it: in the song on
   * stage (`joinNow`), or only from the next song on.
   */
  switchOnMicrophone: (joinNow: boolean) => Promise<MicrophoneResult>;
  /** Shows the invite; `untilSomeoneSings` returns to the song with the first singer. */
  connectPhones: (untilSomeoneSings: boolean) => void;
  /** The invite is on screen, so the session does not ask on top of it. */
  isConnecting: boolean;
  /** The song on stage waits for a phone that sings along. */
  awaitsPhone: boolean;
  returnToSong: () => void;
}

interface UseSingerSetupArgs {
  currentView: string;
  /** A song is on stage, shown or not. */
  hasSong: boolean;
  setCurrentView: (view: MelodiqView) => void;
  updateActiveParticipants: (change: (list: MelodiqParticipant[]) => MelodiqParticipant[]) => void;
}

export function useSingerSetup({
  currentView,
  hasSong,
  setCurrentView,
  updateActiveParticipants,
}: UseSingerSetupArgs): SingerSetup {
  const { t } = useTranslation();
  const isConnecting = currentView === 'Connection';
  const [awaitsPhone, setAwaitsPhone] = useState(false);
  // Left the invite without a singer: the next visit starts afresh
  if (awaitsPhone && !isConnecting) setAwaitsPhone(false);
  /** The invite was opened from the stage: back leads there, not to the library. */
  const [isFromStage, setIsFromStage] = useState(false);
  if (isFromStage && !isConnecting) {
    setIsFromStage(false);
    if (hasSong && currentView === 'Home') setCurrentView('Session');
  }

  const switchOnMicrophone = useCallback(
    async (joinNow: boolean): Promise<MicrophoneResult> => {
      let deviceId: string;
      try {
        deviceId = (await requestAudioInputs()).defaultId;
      } catch (e) {
        console.warn('[Melodiq] Microphone not available:', e);
        return e instanceof DOMException && e.name === 'NotAllowedError' ? 'denied' : 'unavailable';
      }
      const slots = readSlotList(STORAGE_KEYS.MELODIQ_MIC_SLOTS);
      storage.setJson(STORAGE_KEYS.MELODIQ_MIC_SLOTS, slotsWithMicrophone(slots, deviceId));
      const profiles = loadOrCreateProfiles(t);
      // The session reads the microphones again with every new singer list
      if (joinNow) updateActiveParticipants((list) => withLocalSinger(list, profiles));
      else writeLastSingers(nextLastSingers(withLocalSinger(readLastSingers() ?? [], profiles)));
      return 'on';
    },
    [t, updateActiveParticipants],
  );

  const connectPhones = useCallback(
    (untilSomeoneSings: boolean) => {
      setAwaitsPhone(untilSomeoneSings);
      setIsFromStage(currentView === 'Session');
      setCurrentView('Connection');
    },
    [currentView, setCurrentView],
  );

  const returnToSong = useCallback(() => setCurrentView('Session'), [setCurrentView]);

  return useMemo(
    () => ({ switchOnMicrophone, connectPhones, isConnecting, awaitsPhone, returnToSong }),
    [switchOnMicrophone, connectPhones, isConnecting, awaitsPhone, returnToSong],
  );
}
