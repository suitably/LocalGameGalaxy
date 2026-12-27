import path from 'node:path';
import type { Song } from '../../../core/types';

/** Body of a separation or AI sync request [ID: SERVER-MELODIQ-SEPARATOR-REQUEST] */
export interface SeparatorJobRequest {
  songId?: string;
  songDir?: string;
  audioFile?: string;
  vocalsFile?: string | null;
  txtFile?: string;
  safeName?: string;
  type?: 'separate' | 'full-sync';
}

type SeparationFiles = Omit<SeparatorJobRequest, 'songId' | 'type'>;

/** File name of a media path or URL of a song. */
const fileName = (media: string): string => path.basename(media.split('?')[0]);

/** The folder and files of a job: what the request names, else those of the indexed song. */
export function separationFiles(req: SeparationFiles, song: Song | null): SeparationFiles {
  if (!song?.txtPath) return req;
  const audio = song.originalAudio || song.audio || song.video;
  return {
    songDir: req.songDir || path.dirname(song.txtPath),
    txtFile: req.txtFile || path.basename(song.txtPath),
    safeName: req.safeName || song.title,
    audioFile: req.audioFile || (audio ? fileName(audio) : undefined),
    vocalsFile: req.vocalsFile || (song.vocalsAudio ? fileName(song.vocalsAudio) : undefined),
  };
}
