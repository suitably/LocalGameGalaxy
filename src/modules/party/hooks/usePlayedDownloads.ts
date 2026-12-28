import { useSyncExternalStore } from 'react';
import { playedDownloads, subscribePlayedDownloads } from '../logic/playedTonightDownloads';

/** The downloads started from "played tonight", by the id of the item. */
export const usePlayedDownloads = () =>
  useSyncExternalStore(subscribePlayedDownloads, playedDownloads);
