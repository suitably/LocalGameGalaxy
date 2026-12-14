import { useEffect } from 'react';
import { registerDirectVolume } from '../../logic/playbackActions';

interface UseSessionVolumeSyncProps {
  audioRef: React.RefObject<HTMLAudioElement | null>;
  vocalsRef: React.RefObject<HTMLAudioElement | null>;
  muteAudio: boolean;
  songVolume: number;
  masterVolume: number;
  vocalsVolume: number;
}

/** Dynamic volume sync: the settings, plus direct volume changes from the remote. */
export function useSessionVolumeSync({
  audioRef,
  vocalsRef,
  muteAudio,
  songVolume,
  masterVolume,
  vocalsVolume,
}: UseSessionVolumeSyncProps) {
  useEffect(() => {
    if (audioRef.current) {
      audioRef.current.volume = muteAudio ? 0 : songVolume * masterVolume;
    }
    if (vocalsRef.current) {
      vocalsRef.current.volume = muteAudio ? 0 : vocalsVolume * masterVolume;
    }

    return registerDirectVolume((detail) => {
      if (!detail) return;
      const effectiveMaster =
        detail.masterVolume !== undefined ? detail.masterVolume : masterVolume;
      const effectiveSong = detail.songVolume !== undefined ? detail.songVolume : songVolume;
      const effectiveVocals =
        detail.vocalsVolume !== undefined ? detail.vocalsVolume : vocalsVolume;

      if (
        audioRef.current &&
        (detail.songVolume !== undefined || detail.masterVolume !== undefined)
      ) {
        audioRef.current.volume = muteAudio
          ? 0
          : Math.max(0, Math.min(1, effectiveSong * effectiveMaster));
      }
      if (
        vocalsRef.current &&
        (detail.vocalsVolume !== undefined || detail.masterVolume !== undefined)
      ) {
        vocalsRef.current.volume = muteAudio
          ? 0
          : Math.max(0, Math.min(1, effectiveVocals * effectiveMaster));
      }
    });
  }, [muteAudio, songVolume, masterVolume, vocalsVolume, audioRef, vocalsRef]);
}
