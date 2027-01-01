/** Pure helpers of the "separated versions" section of the library sharing screen. */
import type { StemOffer } from './libraryShareApi';

export const stemOfferName = ({ artist, title }: Pick<StemOffer, 'artist' | 'title'>): string =>
  artist ? `${artist} – ${title}` : title;

/** The offers apart by recording, by name; `sameBytes` is what fetching all of `same` takes. */
export function splitStemOffers(offers: StemOffer[]): {
  same: StemOffer[];
  different: StemOffer[];
  sameBytes: number;
} {
  const sorted = [...offers].sort((a, b) => stemOfferName(a).localeCompare(stemOfferName(b)));
  const same = sorted.filter((o) => o.recording === 'same');
  return {
    same,
    different: sorted.filter((o) => o.recording === 'different'),
    sameBytes: same.reduce((sum, o) => sum + o.bytes, 0),
  };
}
