import { useState, useEffect, useRef } from 'react';
import { type Song } from '../../db';
import { getYouTubeVideoId } from '../youtubeApi';
import { storage, STORAGE_KEYS } from '../../../../lib/storage';
import { createLogger } from '../../../../lib/logger';
import { exactSeekUrl } from '../../../../modules/audio/exactSeek';
import { cleanMediaName, findFolderFile, isInstrumentalName } from '../logic/mediaTargets';
import { sessionFlags, type SessionRole } from '../logic/sessionRole';

const log = createLogger('MelodiqSession');

const getHelperUrl = () => {
  return storage.get(STORAGE_KEYS.HELPER_URL, 'http://localhost:3000').replace(/\/$/, '');
};
const getHelperToken = () => {
  return storage.get(STORAGE_KEYS.HELPER_TOKEN, '');
};

/**
 * Resolves `filename` next to the `path` query parameter of a song's audio URL.
 * Returns undefined when the URL has no `path` parameter; throws on an invalid URL.
 */
function resolveSiblingMediaUrl(audio: string, filename: string): string | undefined {
  let baseAudioUrl = audio;
  if (!baseAudioUrl.startsWith('http') && !baseAudioUrl.startsWith('/')) {
    baseAudioUrl = `${getHelperUrl()}/${baseAudioUrl}`;
  } else if (baseAudioUrl.startsWith('/')) {
    const helperUrl = window.location.origin.includes('3000')
      ? window.location.origin
      : getHelperUrl();
    baseAudioUrl = `${helperUrl}${baseAudioUrl}`;
  }

  const url = new URL(baseAudioUrl);
  const pathParam = url.searchParams.get('path');
  if (!pathParam) return undefined;
  const pathParts = pathParam.split('/');
  pathParts[pathParts.length - 1] = filename;
  url.searchParams.set('path', pathParts.join('/'));
  return url.toString();
}

export function useMediaLoaders(
  song: Song,
  parsedSong: any,
  role: SessionRole,
  audioPlaybackMode: 'separated' | 'original' = 'separated',
) {
  const { isClient } = sessionFlags(role);
  const [audioSrc, setAudioSrc] = useState<string | undefined>();
  const [videoSrc, setVideoSrc] = useState<string | undefined>();
  const [vocalsSrc, setVocalsSrc] = useState<string | undefined>();
  const [needsFolderAccess, setNeedsFolderAccess] = useState(false);
  const [videoError, setVideoError] = useState<string | null>(null);
  // Clear the video error on song change: reset during render, not in an effect (#846)
  const [videoErrorSongId, setVideoErrorSongId] = useState(song.id);
  if (videoErrorSongId !== song.id) {
    setVideoErrorSongId(song.id);
    setVideoError(null);
  }

  // Ref for hidden folder input (Firefox compatible)
  const folderInputRef = useRef<HTMLInputElement>(null);

  const hasSeparation = Boolean(
    song.hasSeparation ||
    song.vocalsAudio ||
    parsedSong?.headers?.VOCALS ||
    (typeof song.audio === 'string' && isInstrumentalName(song.audio)),
  );

  // Helper to resolve an audio/video target (Blob, string, FileSystemHandle, or relative file)
  const resolveMediaTargetUrl = async (
    mediaTarget?: string | Blob | FileSystemFileHandle,
    fallbackHeaderFilename?: string,
  ): Promise<string | undefined> => {
    if (!mediaTarget && !fallbackHeaderFilename) return undefined;

    if (mediaTarget instanceof Blob) {
      return URL.createObjectURL(mediaTarget);
    }

    if (mediaTarget && typeof mediaTarget !== 'string') {
      try {
        // @ts-ignore
        const file = await mediaTarget.getFile();
        return URL.createObjectURL(file);
      } catch {
        return undefined;
      }
    }

    let targetStr = typeof mediaTarget === 'string' ? mediaTarget : '';

    // If no direct target string but fallback header filename provided, resolve against base song.audio
    if (!targetStr && fallbackHeaderFilename && typeof song.audio === 'string') {
      try {
        const resolved = resolveSiblingMediaUrl(song.audio, fallbackHeaderFilename);
        if (resolved) targetStr = resolved;
      } catch {
        targetStr = fallbackHeaderFilename;
      }
    }

    if (targetStr) {
      if (
        targetStr.startsWith('http://') ||
        targetStr.startsWith('https://') ||
        targetStr.startsWith('blob:') ||
        targetStr.startsWith('/')
      ) {
        if (targetStr.startsWith('/') && !window.location.origin.includes('3000')) {
          const helperUrl = getHelperUrl();
          let finalUrl = targetStr.startsWith('http') ? targetStr : `${helperUrl}${targetStr}`;

          if (finalUrl.includes('/media') && !finalUrl.includes('token=')) {
            const token = getHelperToken();
            if (token) {
              finalUrl += (finalUrl.includes('?') ? '&' : '?') + `token=${token}`;
            }
          }
          return finalUrl;
        }
        return targetStr;
      }
    }
    return undefined;
  };

  // Audio & Vocals Loader
  useEffect(() => {
    let activeAudioUrl: string | undefined;
    let activeVocalsUrl: string | undefined;
    let exactAudioUrl: string | null = null;
    let mounted = true;

    const loadMediaTracks = async () => {
      if (isClient) return;

      const isSeparatedMode = audioPlaybackMode === 'separated' && hasSeparation;

      try {
        if (isSeparatedMode) {
          // 1. Load Instrumental as primary audio track
          const instrumentalTarget =
            song.instrumentalAudio ||
            (typeof song.audio === 'string' && isInstrumentalName(song.audio)
              ? song.audio
              : undefined);
          const instrumentalHeader = parsedSong?.headers?.INSTRUMENTAL || parsedSong?.headers?.MP3;
          activeAudioUrl = await resolveMediaTargetUrl(
            instrumentalTarget || song.audio,
            instrumentalHeader,
          );

          // 2. Load Vocals as secondary track
          const vocalsTarget = song.vocalsAudio;
          const vocalsHeader = parsedSong?.headers?.VOCALS;
          activeVocalsUrl = await resolveMediaTargetUrl(vocalsTarget, vocalsHeader);
        } else {
          // Original Audio Mode: load untouched original mix, no secondary vocal track
          const originalTarget =
            song.originalAudio ||
            (typeof song.audio === 'string' && !isInstrumentalName(song.audio)
              ? song.audio
              : undefined);
          const originalHeader = parsedSong?.headers?.ORIGINAL || parsedSong?.headers?.MP3;
          activeAudioUrl = await resolveMediaTargetUrl(
            originalTarget || song.audio,
            originalHeader,
          );
          activeVocalsUrl = undefined;
        }

        if (!activeAudioUrl && song.audio) {
          // Fallback to default audio
          activeAudioUrl = await resolveMediaTargetUrl(song.audio);
        }
        // The song clock must seek exactly (skips, mode switches): a VBR MP3 plays as WAV
        exactAudioUrl = activeAudioUrl
          ? await exactSeekUrl(activeAudioUrl).catch(() => null)
          : null;
      } catch (e) {
        if ((e as Error).name === 'NotAllowedError') {
          log.debug('Audio permission not granted yet');
          if (mounted) setNeedsFolderAccess(true);
        } else {
          console.error('Failed to load audio tracks', e);
        }
      }

      if (mounted) {
        setAudioSrc(exactAudioUrl ?? activeAudioUrl);
        setVocalsSrc(activeVocalsUrl);
      } else if (exactAudioUrl) {
        // decoded after the cleanup ran
        URL.revokeObjectURL(exactAudioUrl);
      }
    };

    loadMediaTracks();

    return () => {
      mounted = false;
      if (activeAudioUrl && activeAudioUrl.startsWith('blob:')) {
        URL.revokeObjectURL(activeAudioUrl);
      }
      if (activeVocalsUrl && activeVocalsUrl.startsWith('blob:')) {
        URL.revokeObjectURL(activeVocalsUrl);
      }
      if (exactAudioUrl) URL.revokeObjectURL(exactAudioUrl);
    };
  }, [
    song.audio,
    song.originalAudio,
    song.instrumentalAudio,
    song.vocalsAudio,
    song.id,
    isClient,
    audioPlaybackMode,
    hasSeparation,
    parsedSong,
  ]);

  // Video Loader
  useEffect(() => {
    let activeUrl: string | undefined;
    let mounted = true;

    const loadVideo = async () => {
      const targetVideo = song.video || parsedSong?.headers?.VIDEO;
      if (!targetVideo || isClient) return;

      let cleanVideo: string | Blob | FileSystemFileHandle = targetVideo;
      if (typeof targetVideo === 'string') {
        cleanVideo = cleanMediaName(targetVideo);

        if (cleanVideo.includes('/media') && cleanVideo.includes('path=http')) {
          try {
            const parsed = new URL(cleanVideo, window.location.origin);
            const rawPath = parsed.searchParams.get('path');
            if (rawPath && (rawPath.startsWith('http://') || rawPath.startsWith('https://'))) {
              cleanVideo = rawPath;
            }
          } catch {
            // ignore URL parse errors
          }
        }

        const ytId = getYouTubeVideoId(cleanVideo);
        if (ytId) {
          if (mounted) setVideoSrc(`https://www.youtube.com/watch?v=${ytId}`);
          return;
        }
      }

      try {
        let fileOrBlob: Blob | File | null = null;
        let fileName: string = '';

        if (cleanVideo instanceof Blob) {
          fileOrBlob = cleanVideo;
          if (cleanVideo instanceof File) {
            fileName = cleanVideo.name;
          }
        } else if (typeof cleanVideo === 'string') {
          if (
            cleanVideo.startsWith('http') ||
            cleanVideo.startsWith('/') ||
            cleanVideo.startsWith('blob:')
          ) {
            if (cleanVideo.startsWith('/') && !window.location.origin.includes('3000')) {
              const helperUrl = getHelperUrl();
              let finalUrl = `${helperUrl}${cleanVideo}`;
              if (finalUrl.includes('/media') && !finalUrl.includes('token=')) {
                const token = getHelperToken();
                if (token) {
                  finalUrl += (finalUrl.includes('?') ? '&' : '?') + `token=${token}`;
                }
              }
              activeUrl = finalUrl;
            } else {
              activeUrl = cleanVideo;
            }
          } else if (
            typeof song.audio === 'string' &&
            (song.audio.startsWith('http') || song.audio.startsWith('/'))
          ) {
            // Resolve relative video filename against song.audio URL (same as vocals loader)
            try {
              activeUrl = resolveSiblingMediaUrl(song.audio, cleanVideo) ?? cleanVideo;
            } catch {
              activeUrl = cleanVideo;
            }
          } else {
            console.warn('Video file cache miss:', cleanVideo);
          }
        } else {
          // @ts-ignore
          const fileHandle = await cleanVideo.getFile();
          fileOrBlob = fileHandle;
          fileName = fileHandle.name;
        }

        if (fileOrBlob) {
          let blobToUrl = fileOrBlob;
          const type = fileOrBlob.type;
          const name = fileName.toLowerCase();
          const isFirefox = navigator.userAgent.toLowerCase().indexOf('firefox') > -1;

          if (name.endsWith('.avi') || type.includes('avi') || type === 'video/x-msvideo') {
            if (isFirefox) {
              console.warn(
                '[Melodiq] Firefox detected: Skipping AVI-as-MP4 hack to prevent browser crash. Video may not play.',
              );
            } else {
              log.debug(
                'Attempting to force-load AVI file by masking as MP4:',
                name,
                'Type:',
                type,
              );
              blobToUrl = new Blob([fileOrBlob], { type: 'video/mp4' });
            }
          }
          activeUrl = URL.createObjectURL(blobToUrl);
        }
      } catch (e) {
        if ((e as Error).name !== 'NotAllowedError') {
          console.error('Failed to load video', e);
        }
      }
      if (mounted) setVideoSrc(activeUrl);
    };
    loadVideo();

    return () => {
      mounted = false;
      if (activeUrl && activeUrl.startsWith('blob:')) {
        URL.revokeObjectURL(activeUrl);
        log.debug('Revoked video URL');
      }
    };
  }, [song.video, song.audio, song.id, isClient, parsedSong?.headers?.VIDEO]);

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

  return {
    audioSrc,
    videoSrc,
    vocalsSrc,
    hasSeparation,
    needsFolderAccess,
    videoError,
    setVideoError,
    folderInputRef,
    handleFolderInputChange,
  };
}
