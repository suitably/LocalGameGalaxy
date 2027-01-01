import { useTranslation } from 'react-i18next';
import type { DatedSong } from '../logic/types';

/** Names a gap of the timeline by the years around it. */
export function useGapLabel(songs: readonly DatedSong[]) {
  const { t } = useTranslation();
  return (gap: number): string => {
    const before = songs.at(gap - 1)?.year;
    const after = songs.at(gap)?.year;
    if (gap === 0) return t('games.tunetrace.timeline.gap_before', { year: after });
    if (gap >= songs.length) return t('games.tunetrace.timeline.gap_after', { year: before });
    return t('games.tunetrace.timeline.gap_between', { from: before, to: after });
  };
}
