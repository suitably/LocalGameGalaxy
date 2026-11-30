import React, { useCallback, useState, type ReactNode } from 'react';
import {
  BackgroundPlayerContext,
  BackgroundPlayerRegisterContext,
  nextBackgroundPlayer,
  type BackgroundPlayer,
  type RegisterBackgroundPlayer,
} from './backgroundPlayerCore';

/** Holds the background player slot; the register function is stable, so registering games do not re-render. */
export const BackgroundPlayerProvider: React.FC<{ children: ReactNode }> = ({ children }) => {
  const [player, setPlayer] = useState<BackgroundPlayer | null>(null);
  const register = useCallback<RegisterBackgroundPlayer>(
    (id, next) => setPlayer((current) => nextBackgroundPlayer(current, id, next)),
    [],
  );

  return (
    <BackgroundPlayerRegisterContext.Provider value={register}>
      <BackgroundPlayerContext.Provider value={player}>{children}</BackgroundPlayerContext.Provider>
    </BackgroundPlayerRegisterContext.Provider>
  );
};
