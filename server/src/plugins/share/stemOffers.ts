import type { RemoteShare } from './pullClient';
import type { ShareItem } from './manifest';
import { OfferCheck, type OffersState } from './offerCheck';
import { compareStems, stemBytes } from './stemPull';
import { stemCandidates, type StemCandidate } from './stemMatch';
// Paths from `src/`: the client's cross-game lint rule matches `../melodiq/**` by name.
import { getSongCache } from '../../plugins/melodiq/services/scanner';

export interface StemOffer {
  id: string;
  title: string;
  artist: string;
  /** `same`: the stems can be added. `different`: only their whole version can be taken. */
  recording: 'same' | 'different';
  bytes: number;
}

export type StemOffersState = OffersState<StemOffer>;

export type StemOfferCheck = OfferCheck<StemCandidate, StemOffer>;

/** Starts comparing the songs here that have no stems with those the other host has with them. */
export const checkStemOffers = (
  share: RemoteShare,
  manifest: () => Promise<ShareItem[]>,
): StemOfferCheck =>
  new OfferCheck(
    async () => stemCandidates(getSongCache(), await manifest()),
    async (candidate, signal) => {
      const found = await compareStems(share, candidate, signal);
      if (!found) return null;
      const { id, title, artist } = candidate.song;
      const recording = found.same ? 'same' : 'different';
      return { id, title, artist, recording, bytes: stemBytes(found) };
    },
  );

/** The offers for songs that still have no stems here. */
export function stemOffersState(check: StemOfferCheck): StemOffersState {
  const open = new Set(
    getSongCache()
      .filter((s) => !s.hasSeparation)
      .map((s) => s.id),
  );
  return check.state((offer) => open.has(offer.id));
}
