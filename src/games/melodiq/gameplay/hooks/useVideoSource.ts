import { useEffect } from 'react';
import { type Song } from '../../db';
import { getYouTubeVideoId } from '../../../../modules/youtube';
import { createLogger } from '../../../../lib/logger';
import { cleanMediaName } from '../logic/mediaTargets';
import { isAviMedia, resolveSiblingMediaUrl, withHelperToken } from '../logic/mediaUrls';
import { getHelperBaseUrl, getHelperToken } from '../../../../lib/companion/companionSettings';

const log = createLogger('MelodiqSession');

/** The parsed-song fields the media loaders read. */
export interface ParsedSongMediaHeaders {
  headers?: { VIDEO?: string };
}

interface UseVideoSourceProps {
  song: Song;
  parsedSong: ParsedSongMediaHeaders | null | undefined;
  isClient: boolean;
  setVideoSrc: (src: string | undefined) => void;
}

/** Loads the video source (YouTube id, companion-server URL, blob) of the current song. */
export function useVideoSource({ song, parsedSong, isClient, setVideoSrc }: UseVideoSourceProps) {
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
              activeUrl = withHelperToken(`${getHelperBaseUrl()}${cleanVideo}`, getHelperToken());
            } else {
              activeUrl = cleanVideo;
            }
          } else if (
            typeof song.audio === 'string' &&
            (song.audio.startsWith('http') || song.audio.startsWith('/'))
          ) {
            // Resolve relative video filename against song.audio URL (same as vocals loader)
            try {
              activeUrl =
                resolveSiblingMediaUrl(
                  song.audio,
                  cleanVideo,
                  getHelperBaseUrl(),
                  window.location.origin,
                ) ?? cleanVideo;
            } catch {
              activeUrl = cleanVideo;
            }
          } else {
            console.warn('Video file cache miss:', cleanVideo);
          }
        } else {
          // Anything else stored as a video is a file handle
          const fileHandle = await (cleanVideo as unknown as FileSystemFileHandle).getFile();
          fileOrBlob = fileHandle;
          fileName = fileHandle.name;
        }

        if (fileOrBlob) {
          let blobToUrl = fileOrBlob;
          const type = fileOrBlob.type;
          const name = fileName.toLowerCase();
          const isFirefox = navigator.userAgent.toLowerCase().indexOf('firefox') > -1;

          if (isAviMedia(name, type)) {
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
  }, [song.video, song.audio, song.id, isClient, parsedSong?.headers?.VIDEO, setVideoSrc]);
}
