import type { SeparatorJob, Song } from '../../../core/types';

/**
 * Which AI jobs change a song that its owner may want to keep (#2232): every key may separate the
 * vocals of a song that has no stems, everything else needs `allowSongEditing`
 * [ID: SERVER-MELODIQ-AI-JOB-RIGHTS]
 */

export const AI_JOB_DENIED =
  'Permission denied: an AI sync, and separating a song that has stems already, needs the right to change song files';

type SongAudio = Pick<Song, 'audio' | 'originalAudio' | 'instrumentalAudio' | 'vocalsAudio'>;

/** True when a separation would replace stems, or a mix that is not the original recording. */
const hasStems = ({ audio, originalAudio, instrumentalAudio, vocalsAudio }: SongAudio): boolean =>
  Boolean(vocalsAudio || instrumentalAudio || (audio && originalAudio !== audio));

/** True when a job of this type takes the right to edit songs; `song` is null for an unknown one. */
export const needsEditRight = (type: SeparatorJob['type'], song: SongAudio | null): boolean =>
  type === 'full-sync' || (type === 'separate' && song !== null && hasStems(song));
