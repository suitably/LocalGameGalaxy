import { useEffect, useRef } from 'react';
import { type Song } from '../../db';
import { getYouTubeVideoId } from '../../../../modules/youtube';
import { createLogger } from '../../../../lib/logger';
import { cleanMediaName, findFolderFile } from '../logic/mediaTargets';
import type { ParsedSongMediaHeaders } from './useVideoSource';

const log = createLogger('MelodiqSession');

interface UseFolderMediaFallbackProps {
  song: Song;
  parsedSong: ParsedSongMediaHeaders | null | undefined;
  setAudioSrc: (src: string | undefined) => void;
  setVideoSrc: (src: string | undefined) => void;
  setNeedsFolderAccess: (needed: boolean) => void;
}

/** Re-selected folder fallback: blob URLs of the picked files and the folder input handler. */
export function useFolderMediaFallback({
  song,
  parsedSong,
  setAudioSrc,
  setVideoSrc,
  setNeedsFolderAccess,
}: UseFolderMediaFallbackProps) {
  // Blob URLs of files picked from a re-selected folder: revoked when replaced and on unmount
  const folderAudioUrlRef = useRef<string | null>(null);
  const folderVideoUrlRef = useRef<string | null>(null);
  const replaceFolderUrl = (ref: { current: string | null }, file: File): string => {
    if (ref.current) URL.revokeObjectURL(ref.current);
    ref.current = URL.createObjectURL(file);
    return ref.current;
  };
  useEffect(
    () => () => {
      for (const ref of [folderAudioUrlRef, folderVideoUrlRef]) {
        if (ref.current) URL.revokeObjectURL(ref.current);
        ref.current = null;
      }
    },
    [],
  );

  const handleFolderInputChange = async (e: React.ChangeEvent<HTMLInputElement>) => {
    const files = e.target.files;
    if (!files || files.length === 0) return;

    const audioFilename = typeof song.audio === 'string' ? cleanMediaName(song.audio) : null;
    const rawVideo = song.video || parsedSong?.headers?.VIDEO;
    const videoFilename =
      typeof rawVideo === 'string' && !getYouTubeVideoId(rawVideo)
        ? cleanMediaName(rawVideo)
        : null;

    if (audioFilename && song.dirPath) {
      const audioFile = findFolderFile(files, song.dirPath, audioFilename);
      const videoFile = videoFilename
        ? findFolderFile(files, song.dirPath, videoFilename)
        : undefined;

      if (audioFile) {
        setAudioSrc(replaceFolderUrl(folderAudioUrlRef, audioFile));
        log.debug('Loaded audio from re-selected folder:', audioFile.name);
      } else {
        console.error('Audio file not found in selected folder:', audioFilename);
      }

      if (videoFile) {
        setVideoSrc(replaceFolderUrl(folderVideoUrlRef, videoFile));
        log.debug('Loaded video from re-selected folder:', videoFile.name);
      }
    }

    setNeedsFolderAccess(false);
    e.target.value = '';
  };

  return handleFolderInputChange;
}
