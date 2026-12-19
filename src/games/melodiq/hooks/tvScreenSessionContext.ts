import { createContext, useContext } from 'react';
import type { TvScreenSession } from '../logic/tvScreen';

/**
 * The TV page's session (`useTVReceiver`), for the join QR code inside the session view. Null on
 * the host, which reads its own party and storage instead.
 */
export const TvScreenSessionContext = createContext<TvScreenSession | null>(null);

export const useTvScreenSession = (): TvScreenSession | null => useContext(TvScreenSessionContext);
