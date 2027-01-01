import { useCallback } from 'react';
import { useSaveTextFile } from '../../../hooks/useSaveFile';
import type { BarMark, ScoreSong } from '../../../modules/music-score';
import { alignedScoreXml } from './loadScore';

/** Saves the MusicXML on stage with the recording's tempo, once it has bar marks. */
export function useScoreExport(
  song: ScoreSong | null,
  xml: string | null,
  played: BarMark[] | null,
  offset: number,
) {
  const saveText = useSaveTextFile();
  return useCallback(() => {
    if (!song || !xml || !played) return;
    const text = alignedScoreXml(song, xml, played, offset);
    const name = `${song.title || 'score'}.musicxml`;
    void saveText(name, text, 'application/vnd.recordare.musicxml+xml');
  }, [song, xml, played, offset, saveText]);
}
