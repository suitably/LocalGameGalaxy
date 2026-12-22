import { useState, useEffect, useRef } from 'react';
import { type Song } from '../../db';
import { createLogger } from '../../../../lib/logger';
import { exactSeekUrl } from '../../../../modules/audio/exactSeek';
import { isInstrumentalName } from '../logic/mediaTargets';
import { resolveSiblingMediaUrl, withHelperToken } from '../logic/mediaUrls';
import { sessionFlags, type SessionRole } from '../logic/sessionRole';
import { getHelperBaseUrl, getHelperToken } from '../../../../lib/companion/companionSettings';
import { useFolderMediaFallback } from './useFolderMediaFallback';
import { useVideoSource, type ParsedSongMediaHeaders } from './useVideoSource';

const log = createLogger('MelodiqSession');

/** The parsed-song header fields the loaders read. */
type LoadersParsedSong = ParsedSongMediaHeaders & {
  headers?: { VOCALS?: string; INSTRUMENTAL?: string; MP3?: string; ORIGINAL?: string };
};

export function useMediaLoaders(
  song: Song,
  parsedSong: LoadersParsedSong | null | undefined,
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
        const resolved = resolveSiblingMediaUrl(
          song.audio,
          fallbackHeaderFilename,
          getHelperBaseUrl(),
          window.location.origin,
        );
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
          return withHelperToken(`${getHelperBaseUrl()}${targetStr}`, getHelperToken());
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

  useVideoSource({ song, parsedSong, isClient, setVideoSrc });

  const handleFolderInputChange = useFolderMediaFallback({
    song,
    parsedSong,
    setAudioSrc,
    setVideoSrc,
    setNeedsFolderAccess,
  });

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
