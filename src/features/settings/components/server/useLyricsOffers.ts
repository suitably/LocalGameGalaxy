import { libraryShareApi, type LyricsOffers } from '../../../../lib/companion/libraryShareApi';
import { useOffers } from './useOffers';

const readLyricsOffers = () => libraryShareApi.lyricsOffers();

/** The songs here whose lyrics are other ones on the connected server, same recording. */
export const useLyricsOffers = (copying: boolean): LyricsOffers | null =>
  useOffers(readLyricsOffers, copying);
