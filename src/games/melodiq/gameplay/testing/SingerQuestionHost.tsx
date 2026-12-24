import { useCallback, useState } from 'react';
import { useSingerSetup } from '../../hooks/useSingerSetup';
import type { MelodiqParticipant } from '../../types';
import { MelodiqSession } from '../MelodiqSession';
import { NEW_SINGER, PHONE, seen, song } from './singerQuestionFixtures';

/** The real session with the host's view and singer list, as `MelodiqGame` wires them. */
export function SingerQuestionHost() {
  const [hasSong, setHasSong] = useState(true);
  const [view, setView] = useState('Session');
  const [singers, setSingers] = useState(NEW_SINGER);
  const update = useCallback(
    (change: (list: MelodiqParticipant[]) => MelodiqParticipant[]) => setSingers(change),
    [],
  );
  const singerSetup = useSingerSetup({
    currentView: view,
    hasSong,
    setCurrentView: setView,
    updateActiveParticipants: update,
  });
  Object.assign(seen, {
    view,
    singers,
    phoneSings: () => update((list) => [...list, PHONE]),
    leaveInvite: () => setView('Home'),
    endSong: () => {
      setHasSong(false);
      setView('Home');
    },
  });
  return (
    <MelodiqSession
      song={song}
      onExit={() => {}}
      activeSessionOverride={singers}
      singerSetup={singerSetup}
    />
  );
}
