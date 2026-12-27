/**
 * Songs imported from this device (single folder files, #697): one parser path for every source.
 * A stored song keeps the file as read — MusicXML text, or the raw bytes of a .mid / .gp / .mxl —
 * and opens through `readScoreFile`, like a song from the companion server.
 */
import { readMusicXmlText, readScoreFile, type LoadedScore } from '../stage/loadScore';
import type { StoredSheetMusic, StoredSongFile } from './db';

const SCORE_FILE = /\.(xml|musicxml|mxl|mid|midi|gp)$/i;
const TEXT_SCORE_FILE = /\.(xml|musicxml)$/i;

export const isScoreFileName = (name: string): boolean => SCORE_FILE.test(name);

/** The two rows of an imported song: list entry and content. */
export interface ImportedSong {
  song: StoredSheetMusic;
  file: StoredSongFile;
}

/** Reads a score file into its library rows. Throws when the file is not a readable score. */
export function storedSongFromScore(
  fileName: string,
  data: ArrayBuffer,
  extra: { id: string; folderId?: string; addedAt: number },
): ImportedSong {
  const { song, xml } = readScoreFile(fileName, data);
  const text = TEXT_SCORE_FILE.test(fileName);
  return {
    song: {
      id: extra.id,
      title: song.title,
      artist: song.artist,
      baseBpm: song.tempoMap[0]?.bpm ?? 120,
      fileName,
      folderId: extra.folderId,
      addedAt: extra.addedAt,
    },
    // MusicXML stays readable text; everything else is kept byte for byte
    file: { id: extra.id, ...(text && xml !== null ? { xmlContent: xml } : { scoreData: data }) },
  };
}

/**
 * Opens a stored song. Throws when its content is missing or the score no longer parses.
 * Text rows are MusicXML whatever the file name says (older rows hold the text of an extracted .mxl).
 */
export function loadStoredSong(fileName: string, file: StoredSongFile | undefined): LoadedScore {
  if (file?.scoreData) return readScoreFile(fileName, file.scoreData);
  if (file?.xmlContent === undefined) throw new Error(`"${fileName}" holds no score`);
  return readMusicXmlText(file.xmlContent, fileName);
}
