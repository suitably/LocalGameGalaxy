import { libraryShareApi, type StemOffers } from '../../../../lib/companion/libraryShareApi';
import { useOffers } from './useOffers';

const readStemOffers = () => libraryShareApi.stemOffers();

/** The songs here whose separated tracks the connected server has. */
export const useStemOffers = (copying: boolean): StemOffers | null =>
  useOffers(readStemOffers, copying);
